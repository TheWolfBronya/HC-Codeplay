/**
 * 11_TestRunner.gs
 * Self-contained automated verification suite for 66 test cases (TC-01..TC-66).
 * Uses in-memory fixture catalogs loaded from Master (or deterministic mocks) so
 * running runAllTests() NEVER mutates production student records.
 */
 
function runAllTests() {
  const oldCat = loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_OLD);
  const newCat = loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_NEW);
  const prereqs = loadPrereqRules_();
  const aliases = loadAliasMap_();
  const OLD = APP_CONFIG.CURRICULUM_IDS.OLD;
  const NEW = APP_CONFIG.CURRICULUM_IDS.NEW;
 
  const results = [];
  function assertTest(id, name, fn) {
    try {
      const detail = fn();
      results.push({ id: id, name: name, status: 'PASS', detail: detail || 'OK' });
    } catch (e) {
      results.push({ id: id, name: name, status: 'FAIL', detail: e.message });
    }
  }
  function expect(cond, msg) { if (!cond) throw new Error(msg); }
 
  function mkGrade(code, units, raw, num, status, passed, attempt) {
    return {
      grade_record_key: 'T|' + code + '|A' + (attempt || 1),
      course_code: code, units_snapshot: units, raw_grade_value: raw,
      numeric_grade: num, status_code: status, is_passed: passed, attempt_no: attempt || 1
    };
  }
 
  // --- TC-01 to TC-04: Auth & Curriculum Tab Isolation ---
  assertTest('TC-01', 'Domain suffix rejects external Gmail', function () {
    const ok = 'student@gmail.com'.endsWith('@' + APP_CONFIG.ALLOWED_DOMAIN);
    expect(!ok, 'External domain must fail closed');
  });
  assertTest('TC-02', 'Institutional @kld.edu.ph passes domain regex', function () {
    const ok = 'juan.delacruz@kld.edu.ph'.endsWith('@' + APP_CONFIG.ALLOWED_DOMAIN);
    expect(ok, 'Valid domain rejected');
  });
  assertTest('TC-03', 'Curriculum tab routing isolation check', function () {
    expect(getCurriculumTabs_(OLD).gradesTab === 'GRADES_OLD_2023', 'Old tab wrong');
    expect(getCurriculumTabs_(NEW).gradesTab === 'GRADES_NEW_2025', 'New tab wrong');
    let threw = false;
    try { getCurriculumTabs_('SPOOF_TAB'); } catch (e) { threw = true; }
    expect(threw, 'Unknown curriculum_id must throw');
  });
  assertTest('TC-04', 'Old->New catalog row & unit-sum integrity', function () {
    let oldU = 0, newU = 0;
    oldCat.forEach(function (c) { oldU += Number(c.lec_units) + Number(c.lab_units); });
    newCat.forEach(function (c) { newU += Number(c.lec_units) + Number(c.lab_units); });
    expect(oldCat.size === 51 && oldU === 133, 'Old mismatch: ' + oldCat.size + '/' + oldU);
    expect(newCat.size === 46 && newU === 136, 'New mismatch: ' + newCat.size + '/' + newU);
    return 'OLD=51(133u), NEW=46(136u)';
  });
 
  // --- TC-05 to TC-08: Rule (a) GWA ---
  assertTest('TC-05', 'GWA 2.25 exact boundary passes', function () {
    const r = evaluateGWA([mkGrade('GEC003',3,'2.00',2.0,'NUMERIC',true),
                           mkGrade('GEC004',3,'2.50',2.5,'NUMERIC',true)], newCat);
    expect(r.gwa === 2.25 && r.status === 'PASS', 'Got ' + r.gwa + ' ' + r.status);
  });
  assertTest('TC-06', 'GWA 2.26 fails PH scale', function () {
    const r = evaluateGWA([mkGrade('GEC003',3,'2.26',2.26,'NUMERIC',true)], newCat);
    expect(r.status === 'FAIL', 'Expected FAIL');
  });
  assertTest('TC-07', 'NSTP excluded, INC/DRP excluded', function () {
    const r = evaluateGWA([
      mkGrade('GEC003',3,'1.75',1.75,'NUMERIC',true),
      mkGrade('NSTP001C/R',3,'5.00',5.0,'NUMERIC',false),
      mkGrade('GEC001',3,'INC','','INC',false),
      mkGrade('GEC002',3,'DRP','','DRP',false)
    ], newCat, { excludeNstp: true });
    expect(r.gwa === 1.75 && r.totalWeightedUnits === 3, 'Got ' + JSON.stringify(r));
  });
  assertTest('TC-08', 'GWA retake policy ALL_ATTEMPTS vs LATEST_ONLY', function () {
    const rows = [
      mkGrade('BPSY101',3,'5.00',5.0,'NUMERIC',false,1),
      mkGrade('BPSY101',3,'2.00',2.0,'NUMERIC',true,2)
    ];
    const allR = evaluateGWA(rows, newCat, { retakePolicy: 'ALL_ATTEMPTS' });
    const latR = evaluateGWA(rows, newCat, { retakePolicy: 'LATEST_ONLY' });
    expect(allR.gwa === 3.5 && latR.gwa === 2.0, 'All=' + allR.gwa + ' Lat=' + latR.gwa);
  });
 
  // --- TC-09 to TC-12: Rules (b) & (c) Fundamental / Board ---
  assertTest('TC-09', 'Fundamental failure (BPSY101) fails strict', function () {
    const r = evaluateCriticalCourses([mkGrade('BPSY101',3,'5.00',5.0,'NUMERIC',false)], newCat);
    expect(r.strictStatus === 'FAIL' && !r.fundamentalPassed, 'Expected FAIL');
  });
  assertTest('TC-10', 'Remediated fundamental keeps strict FAIL, progression PASS', function () {
    const r = evaluateCriticalCourses([
      mkGrade('BPSY101',3,'5.00',5.0,'NUMERIC',false,1),
      mkGrade('BPSY101',3,'2.00',2.0,'NUMERIC',true,2)
    ], newCat);
    expect(r.strictStatus === 'FAIL' && r.progressionStatus === 'PASS', JSON.stringify(r));
  });
  assertTest('TC-11', 'Board course failure (PPSY106 Abnormal) flags FAIL', function () {
    const r = evaluateCriticalCourses([mkGrade('PPSY106',3,'5.00',5.0,'NUMERIC',false)], newCat);
    expect(r.strictStatus === 'FAIL' && !r.boardPassed, 'Expected board FAIL');
  });
  assertTest('TC-12', 'Old Psych Assessment lab (PSY 3104) flagged as board', function () {
    const r = evaluateCriticalCourses([mkGrade('PSY 3104',3,'5.00',5.0,'NUMERIC',false)], oldCat);
    expect(r.strictStatus === 'FAIL' && !r.boardPassed, 'PSY 3104 board fail missed');
  });
 
  // --- TC-13 to TC-16: Rule (d) Prereqs, Coreqs, Senior Standing ---
  assertTest('TC-13', 'Old slash prereq PSY 1200/L blocks if lab missing', function () {
    const e = evaluateCourseEligibility('PSY 2200', OLD, new Set(['PSY 1200']),
                                        new Set(), new Set(), oldCat, prereqs);
    expect(!e.eligible && e.missingPrereqs.indexOf('PSY 1200L') !== -1, 'Lab not checked');
  });
  assertTest('TC-14', 'New coreq CHEM104A warns if CHEM104B absent', function () {
    const e = evaluateCourseEligibility('CHEM104A', NEW, new Set(),
                                        new Set(), new Set(), newCat, prereqs);
    expect(e.missingCoreqs.indexOf('CHEM104B') !== -1, 'Coreq missed');
  });
  assertTest('TC-15', 'Senior Standing blocks EPSY107 w/ 1 psych backlog', function () {
    const allY13 = new Set();
    newCat.forEach(function (c) {
      if (Number(c.year_level) <= 3 && c.course_code !== 'PPSY111') {
        allY13.add(c.course_code === 'EPSY101-6' ? 'EPSY102' : c.course_code);
      }
    });
    const e = evaluateCourseEligibility('EPSY107', NEW, allY13, new Set(), new Set(),
                                        newCat, prereqs);
    expect(!e.eligible, 'Psych backlog must block senior standing');
  });
  assertTest('TC-16', 'Senior Standing allows 1 GE backlog + EPSY102 regex', function () {
    const allY13 = new Set();
    newCat.forEach(function (c) {
      if (Number(c.year_level) <= 3 && c.course_code !== 'GEE009') {
        allY13.add(c.course_code === 'EPSY101-6' ? 'EPSY102' : c.course_code);
      }
    });
    const e = evaluateCourseEligibility('EPSY107', NEW, allY13, new Set(), new Set(),
                                        newCat, prereqs);
    expect(e.eligible, 'Expected eligible with 1 GE backlog');
  });
 
  // --- TC-17 to TC-24: Old->New Petition Engine ---
  assertTest('TC-17', 'Exact match PSY 2202 -> PPSY106 (no petition)', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PSY 2202'), newCat, aliases);
    expect(!r.petitionRequired && r.matchedNewCode === 'PPSY106', JSON.stringify(r));
  });
  assertTest('TC-18', 'Alias RZL 1000 -> RZL001 (no petition)', function () {
    const r = evaluateOldToNewPetition(oldCat.get('RZL 1000'), newCat, aliases);
    expect(!r.petitionRequired && r.matchedNewCode === 'RZL001', JSON.stringify(r));
  });
  assertTest('TC-19', 'Alias PSY 3200 -> PPSY112 (no petition)', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PSY 3200'), newCat, aliases);
    expect(!r.petitionRequired && r.matchedNewCode === 'PPSY112', JSON.stringify(r));
  });
  assertTest('TC-20', 'PE 1101 Heath typo fixed -> PE001', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PE 1101'), newCat, aliases);
    expect(!r.petitionRequired && r.matchedNewCode === 'PE001', JSON.stringify(r));
  });
  assertTest('TC-21', 'PE 2204 (Sports) NOT falsely matched to PE004D (Dance)', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PE 2204'), newCat, aliases);
    expect(r.petitionRequired, 'Must flag petition, got ' + JSON.stringify(r));
  });
  assertTest('TC-22', 'PSY 4101 (Clinical) flags NOT_IN_NEW_CURRICULUM', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PSY 4101'), newCat, aliases);
    expect(r.petitionRequired && r.reasonCode === 'NOT_IN_NEW_CURRICULUM', JSON.stringify(r));
  });
  assertTest('TC-23', 'PSY 1200L triggers LEC_LAB_MERGE_RISK bypass', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PSY 1200L'), newCat, aliases);
    expect(r.petitionRequired && r.reasonCode === 'LEC_LAB_MERGE_RISK', JSON.stringify(r));
  });
  assertTest('TC-24', 'PSY 3104 (Lab sans L suffix) triggers LEC_LAB_MERGE_RISK', function () {
    const r = evaluateOldToNewPetition(oldCat.get('PSY 3104'), newCat, aliases);
    expect(r.petitionRequired && r.reasonCode === 'LEC_LAB_MERGE_RISK', JSON.stringify(r));
  });
 
  // --- TC-25 to TC-28: Unit Caps, Overload & Year Extension ---
  assertTest('TC-25', 'Y1S1 blocks 25u (hard cap 24, no overload)', function () {
    const v = validateTermLoad(1, 1, [{ course_code: 'X', units: 25 }]);
    expect(!v.allowed && v.effectiveMax === 24, JSON.stringify(v));
  });
  assertTest('TC-26', 'Y4S1 allows 12u (6 base + 6 overload)', function () {
    const v = validateTermLoad(4, 1, [{ course_code: 'X', units: 12 }]);
    expect(v.allowed && v.overloadUnitsUsed === 6, JSON.stringify(v));
  });
  assertTest('TC-27', 'Y4S1 blocks 13u (exceeds hard max 12)', function () {
    const v = validateTermLoad(4, 1, [{ course_code: 'X', units: 13 }]);
    expect(!v.allowed, JSON.stringify(v));
  });
  assertTest('TC-28', 'Old Curriculum 4th Year (26u) extends cleanly to Y5S1', function () {
    const passed = [];
    oldCat.forEach(function (c) {
      if (Number(c.year_level) <= 3) {
        passed.push(mkGrade(c.course_code, c.total_units, '1.75', 1.75, 'NUMERIC', true));
      }
    });
    const plan = generateStudyPlan(
      { curriculum_version: OLD }, passed, oldCat, newCat, prereqs, aliases, 4, 1
    );
    expect(plan.planner_status === 'COMPLETE_EXTENDED', plan.planner_status);
    expect(plan.is_extended_plan === true && plan.extension_years_added === 1, 'Ext flag');
    expect(plan.terms.every(function (t) { return t.total_units <= 12; }), 'Cap breached');
    return plan.terms.map(function (t) { return t.term_label + ':' + t.total_units + 'u'; }).join(', ');
  });
 
  // --- TC-29 to TC-32: OCR Hygiene, Cross-Validation & Retention ---
  assertTest('TC-29', 'Greek homoglyph normalization (BIO117B)', function () {
    const s = sanitizeOcrText_('\u0392\u0399\u039F117B');
    expect(s === 'BIO117B', 'Got ' + s);
  });
  assertTest('TC-30', 'Header identity detects student ID & surname', function () {
    const id = verifyOcrHeaderIdentity_('Student No: 2024-00192  DELA CRUZ, JUAN',
                                        { student_id: '2024-00192', surname: 'DELA CRUZ' });
    expect(id.idMatched && id.surnameMatched, JSON.stringify(id));
  });
  assertTest('TC-31', 'OCR cross-validator detects GRADE_MISMATCH accurately', function () {
    const enc = [{ term_code: '2025-2026-S1', course_code: 'BPSY101', raw_grade_value: '1.50' }];
    const ocr = [{ term_code: '2025-2026-S1', course_code: 'BPSY101',
                   raw_grade_value: '2.75', confidence: 'HIGH' }];
    const d = crossValidateEncodedVsOcr_(enc, ocr, newCat);
    expect(d.mismatchCount === 1 && d.exactMatchCount === 0, JSON.stringify(d));
  });
  assertTest('TC-32', 'SHA-256 hex digest produces 64 lowercase hex chars', function () {
    const h = computeSha256Hex_(Utilities.newBlob('KLD-COG-TEST').getBytes());
    expect(/^[a-f0-9]{64}$/.test(h), 'Bad SHA-256: ' + h);
  });
 
  // --- TC-33 onward: Reviewed templates, generation and clean print views ---
  assertTest('TC-33','Every source and target row is covered once by the crosswalk',function () {
    const sources = CURRICULUM_CROSSWALK.reduce(function (a,m) { return a.concat(m.old_codes); },[]);
    const targets = CURRICULUM_CROSSWALK.map(function (m) { return m.new_code; }).filter(Boolean);
    expect(sources.length === 51 && new Set(sources).size === 51,'Old mapping coverage');
    expect(targets.length === 46 && new Set(targets).size === 46,'New mapping coverage');
  });
  assertTest('TC-34','Both catalogs match all eight source component totals',function () {
    assertTemplateCatalog_(OLD,oldCat); assertTemplateCatalog_(NEW,newCat);
  });
  assertTest('TC-35','Prospectus preserves PDF order instead of alphabetical code order',function () {
    const m = buildProspectusTemplate_({curriculum_version:OLD},[],oldCat);
    expect(m.terms[0].rows.map(function (r) { return r.course_code; }).join(',') ===
      'GEC 1000,GEC 5000,GEC 4000,GEC 8000,GEE 1000,PE 1101','Old source order lost');
  });
  assertTest('TC-36','Full prospectuses preserve 133/136 units and separate LEC/LAB totals',function () {
    [OLD,NEW].forEach(function (id) {
      const m=buildProspectusTemplate_({curriculum_version:id},[],id===OLD?oldCat:newCat);
      const total=m.summary.reduce(function (n,r) { return n+r.first+r.second+r.mid; },0);
      expect(total===(id===OLD?133:136),'Wrong prospectus total');
    });
  });
  assertTest('TC-37','Printed old numeric anomaly is preserved without a silent swap',function () {
    expect(oldCat.get('PSY 3104').lec_units===3 && oldCat.get('PSY 3104').lab_units===0,'Assessment lab changed');
    expect(oldCat.get('PSY 3201').lec_units===0 && oldCat.get('PSY 3201').lab_units===2,'I/O changed');
  });
  assertTest('TC-38','New prerequisite display retains PEE text while logic uses PE001',function () {
    expect(newCat.get('PE002').raw_prereq_text==='PEE001','Printed text lost');
    const e=evaluateCourseEligibility('PE002',NEW,new Set(['PE001']),new Set(),new Set(),newCat,prereqs);
    expect(e.eligible,'Canonical PE prerequisite failed');
  });
  assertTest('TC-39','Mapped retake uses the new target title and four numeric components',function () {
    const grades=[];
    oldCat.forEach(function (c) {
      const failed=c.course_code==='RZL 1000';
      grades.push(mkGrade(c.course_code,c.total_units,failed?'5.00':'1.75',failed?5:1.75,'NUMERIC',!failed));
    });
    const p=generateStudyPlan({curriculum_version:OLD},grades,oldCat,newCat,prereqs,aliases,4,1);
    const r=p.terms[0].items[0];
    expect(r.planned_course_code==='RZL001' && r.course_title==='Life and Works of Rizal','Stale old title');
    expect(r.lec_units===3 && r.lab_units===0 && r.lec_contact_hrs===3 && r.lab_contact_hrs===0,'Missing components');
  });
  assertTest('TC-40','Merged and changed requirements are held for review',function () {
    ['PSY 1200','PSY 1200L','PE 2103','PE 2204','PSY 3201'].forEach(function (code) {
      expect(evaluateOldToNewPetition(oldCat.get(code),newCat,aliases).petitionRequired,'Auto-mapped '+code);
    });
  });
  assertTest('TC-41','Study-plan totals use planned work and extension labels',function () {
    const c=newCat.get('GEC003');
    const item=Object.assign({},c,{planned_course_code:c.course_code,target_year_level:5,
      target_semester:1,units:3,template_curriculum_id:NEW});
    const m=buildStudyPlanTemplate_({curriculum_version:NEW},{planner_status:'COMPLETE_EXTENDED'},
      [item],oldCat,newCat);
    expect(m.summary[0].first===3 && m.terms[0].components[0]===3,'Wrong remaining-work total');
    expect(templateHeading_(5,1).indexOf('EXTENSION')!==-1,'Missing extension heading');
  });
  assertTest('TC-42','Renderer keeps grouped headers, blank signatures, notes and escaped text',function () {
    const m=buildProspectusTemplate_({curriculum_version:NEW,surname:'<script>',student_id:'X'},[],newCat);
    const html=renderCurriculumTemplate_(m,{kld:'data:image/png;base64,AA==',bp:'data:image/png;base64,AA=='});
    expect(html.indexOf('CREDIT<br>UNIT')!==-1 && html.indexOf('CONTACT<br>HRS')!==-1,'Header hierarchy');
    expect(html.indexOf('&lt;script&gt;')!==-1 && html.indexOf('<script>')===-1,'HTML not escaped');
    expect(html.indexOf('at least two settings')!==-1 && html.indexOf('SUMMARY')!==-1,'Missing source footer');
  });
  assertTest('TC-43','Rounding to two decimals occurs before GWA comparison',function () {
    const r=evaluateGWA([mkGrade('GEC003',3,'2.25111',2.25111,'NUMERIC',true)],newCat);
    expect(r.gwa===2.25 && r.status==='PASS','2.25111 should round to 2.25');
  });
  assertTest('TC-44','Catalog totals mismatch fails before generating a document',function () {
    const changed=new Map(newCat);
    changed.set('GEC003',Object.assign({},changed.get('GEC003'),{lec_units:9}));
    let failed=false;
    try { buildProspectusTemplate_({curriculum_version:NEW},[],changed); } catch(e) { failed=true; }
    expect(failed,'Corrupt totals were accepted');
  });
  assertTest('TC-45','New-only requirements have no invented old equivalents',function () {
    const m=CURRICULUM_CROSSWALK.filter(function (x) { return x.mode==='NEW_ONLY'; });
    expect(m.length===6 && m.every(function (x) { return x.old_codes.length===0; }),'New-only mapping');
  });
  assertTest('TC-46','Failed or passed courses never disappear from a full prospectus',function () {
    const progress=buildProspectusRows_(newCat,[mkGrade('BPSY101',3,'1.25',1.25,'NUMERIC',true)],prereqs,[],NEW);
    const m=buildProspectusTemplate_({curriculum_version:NEW},progress,newCat);
    expect(m.terms.reduce(function (n,t) { return n+t.rows.length; },0)===46,'Course filtered out');
    expect(m.terms[0].rows[8].progress.course_status==='PASSED','Grade progress lost');
  });

  // --- TC-47 to TC-66: In-project PDF storage and failure handling ---
  // These cases use in-memory fixtures only; no Drive or Properties writes occur.
  function expectAssetError(fn, prefix) {
    try { fn(); } catch (e) {
      expect(String(e.message).indexOf(prefix + ':') === 0, 'Unexpected error: ' + e.message);
      return;
    }
    throw new Error('Expected ' + prefix + ' but no error was raised');
  }
  function assetCopy(changes) { return Object.assign({}, OLD_CURRICULUM_PDF, changes || {}); }
  function assetFixture(bytes, mime) {
    return {fileName:'fixture.bin', mimeType:mime, byteLength:bytes.length,
      sha256:computeSha256Hex_(bytes), base64Chunks:[Utilities.base64Encode(bytes)]};
  }
  assertTest('TC-47','Old project PDF reconstructs the exact reviewed bytes',function () {
    const blob=getProjectCurriculumPdf_(OLD), bytes=blob.getBytes();
    expect(blob.getContentType()==='application/pdf' && blob.getName()===getTemplateSpec_(OLD).sourceFile,'Old blob metadata');
    expect(bytes.length===168502 && computeSha256Hex_(bytes)===getTemplateSpec_(OLD).sha256,'Old bytes changed');
  });
  assertTest('TC-48','New project PDF reconstructs the exact reviewed bytes',function () {
    const blob=getProjectCurriculumPdf_(NEW), bytes=blob.getBytes();
    expect(blob.getContentType()==='application/pdf' && blob.getName()===getTemplateSpec_(NEW).sourceFile,'New blob metadata');
    expect(bytes.length===191772 && computeSha256Hex_(bytes)===getTemplateSpec_(NEW).sha256,'New bytes changed');
  });
  assertTest('TC-49','File IDs, URLs and unknown curriculum versions are rejected',function () {
    ['https://example.invalid/curriculum.pdf','DRIVE_FILE_ID','',null,{}].forEach(function (id) {
      expectAssetError(function () { getProjectCurriculumPdf_(id); },'CURRICULUM_VERSION_INVALID');
    });
  });
  assertTest('TC-50','Missing asset object produces an actionable error',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(null,'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_MISSING');
  });
  assertTest('TC-51','Malformed base64 is rejected before decoding',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(assetCopy({base64Chunks:['@@@@']}),'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_BASE64');
  });
  assertTest('TC-52','Missing chunks fail the decoded byte-length check',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(assetCopy({base64Chunks:['JVBERi0xLjQ=']}),'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_LENGTH');
  });
  assertTest('TC-53','A renamed text file is rejected as a PDF',function () {
    const a=assetFixture([72,101,108,108,111],'application/pdf');
    expectAssetError(function () { decodeEmbeddedAsset_(a,'fixture','application/pdf'); },'CURRICULUM_PDF_HEADER');
  });
  assertTest('TC-54','A truncated PDF without its EOF marker is rejected',function () {
    const a=assetFixture([37,80,68,70,45,49,46,52,10],'application/pdf');
    expectAssetError(function () { decodeEmbeddedAsset_(a,'fixture','application/pdf'); },'CURRICULUM_PDF_EOF');
  });
  assertTest('TC-55','Changed PDF body bytes fail the integrity checksum',function () {
    const bytes=getProjectCurriculumPdf_(OLD).getBytes();
    bytes[100]=(bytes[100]+1)%128;
    const a=assetCopy({base64Chunks:[Utilities.base64Encode(bytes)]});
    expectAssetError(function () { decodeEmbeddedAsset_(a,'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_DIGEST');
  });
  assertTest('TC-56','Wrong PDF MIME metadata is rejected',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(assetCopy({mimeType:'text/plain'}),'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_METADATA');
  });
  assertTest('TC-57','PDF metadata must match the reviewed version and manifest',function () {
    [{sha256:'0'.repeat(64)},{fileName:'other.pdf'},{curriculumVersion:NEW}].forEach(function (change) {
      expectAssetError(function () { assertEmbeddedPdfManifest_(assetCopy(change),OLD,getTemplateSpec_(OLD)); },'CURRICULUM_ASSET_MANIFEST_MISMATCH');
    });
  });
  assertTest('TC-58','Both source logos become embedded image data URLs',function () {
    const b=getCurriculumTemplateBranding_();
    expect(b.kld.indexOf('data:image/jpeg;base64,')===0 && b.bp.indexOf('data:image/png;base64,')===0,'Logo data URI missing');
  });
  assertTest('TC-59','Validation reports metadata without disclosing PDF payloads',function () {
    const r=getEmbeddedCurriculumReport_();
    expect(r.storage==='APPS_SCRIPT_PROJECT_SOURCE' && r.pdfs.length===2 && r.logosValidated,'Bad report');
    expect(JSON.stringify(r).indexOf('base64Chunks')===-1,'Binary payload leaked');
  });
  assertTest('TC-60','An empty chunk collection fails clearly',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(assetCopy({base64Chunks:[]}),'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_BASE64');
  });
  assertTest('TC-61','Non-string asset chunks are rejected',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(assetCopy({base64Chunks:[42]}),'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_BASE64');
  });
  assertTest('TC-62','Oversized declared assets fail the application guard',function () {
    expectAssetError(function () { decodeEmbeddedAsset_(assetCopy({byteLength:2097153}),'PDF_OLD','application/pdf'); },'CURRICULUM_ASSET_SIZE');
  });
  assertTest('TC-63','Noncanonical base64 padding bits are rejected',function () {
    const a=assetCopy({byteLength:1,base64Chunks:['AB==']});
    expectAssetError(function () { decodeEmbeddedAsset_(a,'fixture','application/pdf'); },'CURRICULUM_ASSET_BASE64');
  });
  assertTest('TC-64','A modified returned blob cannot corrupt the execution cache',function () {
    const bytes=getProjectCurriculumPdf_(OLD).getBytes(); bytes[0]=0;
    expect(computeSha256Hex_(getProjectCurriculumPdf_(OLD).getBytes())===getTemplateSpec_(OLD).sha256,'Cached source was mutated');
  });
  assertTest('TC-65','Unknown embedded asset keys are rejected',function () {
    expectAssetError(function () { getEmbeddedAssetDefinition_('UNLISTED'); },'CURRICULUM_ASSET_KEY_INVALID');
  });
  assertTest('TC-66','Malformed image bytes cannot be used as a source logo',function () {
    const a=assetFixture([1,2,3,4,5,6,7,8],'image/png');
    expectAssetError(function () { decodeEmbeddedAsset_(a,'fixture','image/png'); },'CURRICULUM_LOGO_SIGNATURE');
  });

  const passedCount = results.filter(function (r) { return r.status === 'PASS'; }).length;
  Logger.log('=== TEST SUITE SUMMARY: ' + passedCount + ' / ' + results.length + ' PASSED ===');
  results.forEach(function (r) {
    Logger.log('[' + r.status + '] ' + r.id + ' - ' + r.name + ' :: ' + r.detail);
  });
  return { passed: passedCount, total: results.length, results: results };
}

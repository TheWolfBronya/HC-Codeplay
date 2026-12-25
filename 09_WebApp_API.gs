/**
 * 09_WebApp_API.gs
 * HTTP entrypoints (doGet, doPost) and all secured google.script.run RPC APIs
 * for Students, Instructors, Program Chair, Associate Dean, Dean, and SYS_ADMIN.
 */
 
function doGet(e) {
  try {
    const auth = assertAuthorizedRequest_(null, e && e.parameter ? e.parameter.id_token : '');
    const tpl = HtmlService.createTemplateFromFile('Index');
    tpl.USER_EMAIL = auth.email;
    tpl.USER_ROLE = auth.role;
    tpl.ALLOWED_DOMAIN = APP_CONFIG.ALLOWED_DOMAIN;
    return tpl.evaluate()
      .setTitle('KLD BS Psychology — Enrollment & Advising System')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  } catch (err) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:Arial,sans-serif;max-width:520px;margin:80px auto;' +
      'padding:28px;border:1px solid #cbd5e1;border-radius:10px;">' +
      '<h2 style="color:#991b1b;margin-top:0;">Access Restricted</h2>' +
      '<p>' + escapeHtml_(err.message) + '</p>' +
      '<p style="font-size:13px;color:#475569;">Please switch to your institutional ' +
      '<strong>@' + APP_CONFIG.ALLOWED_DOMAIN + '</strong> Google account and reload.</p></div>'
    ).setTitle('Access Restricted');
  }
}
 
/**
 * Optional JSON POST gateway (for automated integrations or GIS OAuth clients).
 */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = String(body.action || '');
    const tok = body.oauthIdToken || '';
    let result;
    if (action === 'bootstrap') result = apiGetSessionBootstrap(tok);
    else if (action === 'saveProfile') result = apiSaveStudentProfile(body.payload, tok);
    else if (action === 'submitOcr') result = apiSubmitGradeBatchForOcr(body.payload, tok);
    else if (action === 'storageHealth') result = apiGetStorageHealth(tok);
    else throw new Error('HTTP_400: Unsupported POST action: ' + action);
 
    return ContentService.createTextOutput(JSON.stringify({ ok: true, data: result }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
 
function escapeHtml_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
 
function apiGetSessionBootstrap(oauthIdToken) {
  const auth = assertAuthorizedRequest_(null, oauthIdToken);
  const student = getStudentByEmail_(auth.email);
  const oldCatalog = Array.from(loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_OLD).values())
    .map(function (c) {
      return {
        code: c.course_code, title: c.course_title,
        yr: Number(c.year_level), sem: Number(c.semester),
        units: Number(c.lec_units) + Number(c.lab_units)
      };
    });
  const newCatalog = Array.from(loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_NEW).values())
    .map(function (c) {
      return {
        code: c.course_code, title: c.course_title,
        yr: Number(c.year_level), sem: Number(c.semester),
        units: Number(c.lec_units) + Number(c.lab_units),
        regex: c.code_pattern_regex || ''
      };
    });
 
  return {
    user: auth,
    studentProfile: student,
    catalogs: {
      OLD_AY2023_2024: oldCatalog,
      NEW_AY2025_2026: newCatalog
    },
    unitCaps: APP_CONFIG.UNIT_CAPS,
    gwaThreshold: getLiveConfig_().GWA_THRESHOLD
  };
}
 
function apiSaveStudentProfile(payload, oauthIdToken) {
  const auth = assertAuthorizedRequest_(null, oauthIdToken);
  const saved = upsertStudentProfile_(auth.email, payload || {});
  logAuditSafe_(auth.email, auth.role, 'PROFILE_SAVE', 'STUDENTS', saved.student_id,
                { curriculum: saved.curriculum_version });
  return saved;
}
 
function apiSubmitGradeBatchForOcr(payload, oauthIdToken) {
  const auth = assertAuthorizedRequest_(null, oauthIdToken);
  const student = getStudentByEmail_(auth.email);
  if (!student) throw new Error('HTTP_400: Complete student profile before uploading COG.');
  return processOcrAndCrossValidate(
    student,
    payload.curriculum_version,
    payload.source_mode,
    payload.base64_or_text,
    payload.mime_type || 'image/jpeg',
    payload.entries || [],
    auth.email
  );
}
 
function apiConfirmOrCorrectStaging(payload, oauthIdToken) {
  const auth = assertAuthorizedRequest_(null, oauthIdToken);
  const student = getStudentByEmail_(auth.email);
  if (!student) throw new Error('HTTP_404: Student profile not found.');
  return commitValidatedBatch_(
    student, payload.ocr_batch_id, payload.action, payload.entries || [], auth
  );
}
 
function apiGetProspectusAndPlan(studentIdOptional, oauthIdToken) {
  const auth = assertAuthorizedRequest_(null, oauthIdToken);
  const student = studentIdOptional
    ? getStudentById_(studentIdOptional)
    : getStudentByEmail_(auth.email);
  if (!student) return { status: 'NO_PROFILE' };
  assertCanViewStudent_(auth, student);
 
  const tabs = getCurriculumTabs_(student.curriculum_version);
  const catalog = loadCatalogMap_(tabs.catalogTab);
  const prereqs = loadPrereqRules_();
  const grades = getStudentGrades_(student);
  const petitions = getStudentPetitions_(student.student_id);
  const prospectus = buildProspectusRows_(catalog, grades, prereqs, petitions,
                                          student.curriculum_version);
 
  const spSh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.STUDY_PLANS);
  const activePlan = rowsToObjects_(spSh).find(function (p) {
    return String(p.student_id) === String(student.student_id) && p.is_active === true;
  }) || null;
 
  let planItems = [];
  if (activePlan) {
    const itSh = getGradeWorkbook_(student).getSheetByName(APP_CONFIG.TABS.PLAN_ITEMS);
    planItems = rowsToObjects_(itSh).filter(function (i) {
      return String(i.plan_id) === String(activePlan.plan_id);
    });
  }
  // Both outputs use the reviewed PDF manifests and the same table renderer.
  const oldCatalog = loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_OLD);
  const newCatalog = loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_NEW);
  const studyModel = buildStudyPlanTemplate_(student, activePlan, planItems, oldCatalog, newCatalog);
  const prospectusModel = buildProspectusTemplate_(student, prospectus, catalog);
  const branding = getCurriculumTemplateBranding_();
  return {
    student: student,
    studyPlanHtml: renderCurriculumTemplate_(studyModel, branding),
    prospectusHtml: renderCurriculumTemplate_(prospectusModel, branding),
    prospectus: prospectus,
    activePlan: activePlan,
    planItems: planItems,
    petitions: petitions
  };
}
 
function apiListAdvisees(oauthIdToken) {
  const auth = assertAuthorizedRequest_([
    APP_CONFIG.ROLES.INSTRUCTOR, APP_CONFIG.ROLES.PROGRAM_CHAIR,
    APP_CONFIG.ROLES.ASSOCIATE_DEAN, APP_CONFIG.ROLES.DEAN,
    APP_CONFIG.ROLES.SYS_ADMIN
  ], oauthIdToken);
 
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.STUDENTS);
  const all = rowsToObjects_(sh);
  if (auth.role === APP_CONFIG.ROLES.INSTRUCTOR) {
    const scopes = String(auth.assignedScope || '').split(',').map(function (s) {
      return s.trim().toUpperCase();
    });
    return all.filter(function (s) {
      return String(s.adviser_email).toLowerCase() === auth.email ||
             scopes.indexOf('ALL') !== -1 ||
             scopes.indexOf(String(s.entry_academic_year).toUpperCase()) !== -1;
    });
  }
  return all;
}
 
function apiEndorsePetition(petitionId, note, oauthIdToken) {
  const auth = assertAuthorizedRequest_([
    APP_CONFIG.ROLES.INSTRUCTOR, APP_CONFIG.ROLES.PROGRAM_CHAIR,
    APP_CONFIG.ROLES.SYS_ADMIN
  ], oauthIdToken);
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.PETITIONS);
  const pet = rowsToObjects_(sh).find(function (p) { return String(p.petition_id) === petitionId; });
  if (!pet) throw new Error('HTTP_404: Petition not found.');
 
  sh.getRange(pet._rowIndex, 11).setValue('ADVISER_ENDORSED');
  sh.getRange(pet._rowIndex, 18).setValue(String(note || 'Endorsed by adviser.'));
  logAudit_(auth.email, auth.role, 'PETITION_ENDORSED', 'PETITIONS', petitionId, { note: note });
  return { petitionId: petitionId, status: 'ADVISER_ENDORSED' };
}
 
function apiDecidePetition(payload, oauthIdToken) {
  const auth = assertAuthorizedRequest_([
    APP_CONFIG.ROLES.PROGRAM_CHAIR, APP_CONFIG.ROLES.ASSOCIATE_DEAN,
    APP_CONFIG.ROLES.DEAN, APP_CONFIG.ROLES.SYS_ADMIN
  ], oauthIdToken);
 
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.PETITIONS);
  const pet = rowsToObjects_(sh).find(function (p) {
    return String(p.petition_id) === String(payload.petition_id);
  });
  if (!pet) throw new Error('HTTP_404: Petition not found.');
 
  const status = String(payload.status || '');
  const allowed = ['APPROVED_SUBSTITUTION', 'APPROVED_SPECIAL_OFFERING',
                   'DENIED', 'CLEARED', 'CHAIR_REVIEW'];
  if (allowed.indexOf(status) === -1) throw new Error('HTTP_400: Invalid petition status.');
 
  if (status.indexOf('APPROVED_') === 0 && !String(payload.approval_doc_ref || '').trim()) {
    throw new Error('HTTP_400: Memo/approval_doc_ref is required when approving a petition.');
  }
 
  sh.getRange(pet._rowIndex, 11).setValue(status);
  if (payload.resolution_type) sh.getRange(pet._rowIndex, 12).setValue(payload.resolution_type);
  if (payload.resolved_target_course_code) {
    sh.getRange(pet._rowIndex, 13).setValue(payload.resolved_target_course_code);
  }
  sh.getRange(pet._rowIndex, 14).setValue(auth.email);
  if (payload.approval_doc_ref) sh.getRange(pet._rowIndex, 15).setValue(payload.approval_doc_ref);
  if (status === 'CLEARED') sh.getRange(pet._rowIndex, 17).setValue(new Date().toISOString());
  if (payload.notes) sh.getRange(pet._rowIndex, 18).setValue(payload.notes);
 
  logAudit_(auth.email, auth.role, 'PETITION_DECIDED', 'PETITIONS', pet.petition_id, payload);
 
  // Sync student summary petition count
  const student = getStudentById_(pet.student_id);
  if (student) {
    const activeCount = getStudentPetitions_(student.student_id).filter(function (p) {
      return ['CLEARED', 'DENIED'].indexOf(String(p.status)) === -1;
    }).length;
    updateStudentSummaryFields_(student.student_id, {
      petition_flag_active: activeCount > 0,
      active_petition_count: activeCount
    });
  }
  return { petitionId: pet.petition_id, status: status };
}
 
function apiOverrideValidatedGrade(payload, oauthIdToken) {
  const auth = assertAuthorizedRequest_([
    APP_CONFIG.ROLES.PROGRAM_CHAIR, APP_CONFIG.ROLES.ASSOCIATE_DEAN,
    APP_CONFIG.ROLES.DEAN, APP_CONFIG.ROLES.SYS_ADMIN
  ], oauthIdToken);
  const student = getStudentById_(payload.student_id);
  if (!student) throw new Error('HTTP_404: Student not found.');
  const res = writeValidatedGrades_(
    student, student.curriculum_version, [payload.entry], auth.email, auth.role
  );
  logAudit_(auth.email, auth.role, 'GRADE_OVERRIDE', 'GRADES', student.student_id,
            { course: payload.entry.course_code, grade: payload.entry.raw_grade_value,
              reason: payload.reason || '' });
  const evalRes = evaluateFullStudentStatus(student, auth.email);
  return { writeResult: res, evaluation: evalRes };
}
 
function apiGetAdminDashboard(oauthIdToken) {
  assertAuthorizedRequest_([
    APP_CONFIG.ROLES.PROGRAM_CHAIR, APP_CONFIG.ROLES.ASSOCIATE_DEAN,
    APP_CONFIG.ROLES.DEAN, APP_CONFIG.ROLES.SYS_ADMIN
  ], oauthIdToken);
  const master = getMasterSpreadsheet_();
  const students = rowsToObjects_(master.getSheetByName(APP_CONFIG.TABS.STUDENTS));
  const petitions = rowsToObjects_(master.getSheetByName(APP_CONFIG.TABS.PETITIONS));
  const openPets = petitions.filter(function (p) {
    return ['CLEARED', 'DENIED'].indexOf(String(p.status)) === -1;
  });
  return {
    totalStudents: students.length,
    oldCurriculumCount: students.filter(function (s) {
      return s.curriculum_version === APP_CONFIG.CURRICULUM_IDS.OLD;
    }).length,
    newCurriculumCount: students.filter(function (s) {
      return s.curriculum_version === APP_CONFIG.CURRICULUM_IDS.NEW;
    }).length,
    gwaFailCount: students.filter(function (s) { return s.gwa_rule_status === 'FAIL'; }).length,
    openPetitionCount: openPets.length,
    openPetitions: openPets.slice(0, 100),
    storageHealth: getStorageHealthReport_()
  };
}
 
function apiGetStorageHealth(oauthIdToken) {
  assertAuthorizedRequest_([
    APP_CONFIG.ROLES.PROGRAM_CHAIR, APP_CONFIG.ROLES.DEAN, APP_CONFIG.ROLES.SYS_ADMIN
  ], oauthIdToken);
  return getStorageHealthReport_();
}

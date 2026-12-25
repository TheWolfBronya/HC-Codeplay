/**
 * 13_ProspectusTemplates.gs
 * Full prospectus generation, shared PDF-template renderer and embedded source validation.
 */
function buildProspectusTemplate_(student, progressRows, catalog) {
  const curriculumId = student.curriculum_version;
  assertEmbeddedCurriculumSource_(curriculumId);
  assertTemplateCatalog_(curriculumId, catalog);
  const progress = new Map();
  (progressRows || []).forEach(function (r) { progress.set(r.course_code, r); });
  // Keep every prescribed row, including passed courses, in the PDF's exact order.
  const terms = getTemplateSpec_(curriculumId).terms.map(function (t) {
    const rows = t.codes.map(function (code) {
      const row = templateRow_(catalog.get(code));
      row.progress = progress.get(code) || {};
      return row;
    });
    return {year:t.year, semester:t.semester, rows:rows, components:templateComponents_(rows)};
  });
  const model = templateModel_(student, 'PROSPECTUS', terms);
  const sum = model.summary.reduce(function (s,r) { return s+r.first+r.second+r.mid; }, 0);
  if (sum !== model.spec.totalUnits) throw new Error('PROSPECTUS_UNIT_TOTAL');
  return model;
}

function renderCurriculumTemplate_(model, branding) {
  const esc = escapeHtml_;
  const spec = model.spec;
  const isNew = spec.showStatus;
  const h = [];
  h.push('<article class="curriculum-sheet ' + (isNew ? 'is-new' : 'is-old') + '">');
  // Header content and the two logos come from the supplied curriculum templates.
  h.push('<div class="sheet-head"><img class="logo-left" alt="KLD seal" src="' +
    esc(branding.kld) + '"><img class="logo-right" alt="Bagong Pilipinas" src="' +
    esc(branding.bp) + '">');
  h.push('<div class="institution">KOLEHIYO NG LUNGSOD NG DASMARIÑAS</div>');
  h.push('<div>Brgy. Burol Main, City of Dasmariñas, Cavite, Philippines 4114</div>');
  h.push('<div class="website">www.kld.edu.ph</div>');
  h.push('<div class="program">BACHELOR OF SCIENCE IN PSYCHOLOGY</div>');
  h.push('<div>EFFECTIVE Academic Year ' + esc(spec.academicYear) + '</div>');
  h.push('<div>Reference: CMO No. 34, s. 2017: Policies, Standards, and Guidelines for BS Psychology</div>');
  h.push('<div>Certificate of Program Compliance No. 001, series 2024 dated January 5, 2024</div></div>');
  h.push('<div class="identity"><div><b>NAME</b> ' + esc(model.name) + '<br><b>' +
    esc(spec.studentNumberLabel) + '</b> ' + esc(model.studentNumber) + '</div>');
  if (isNew) h.push('<div><b>STATUS</b> ' + esc(model.academicStatus) + '</div>');
  h.push('</div>');
  if (model.notice) h.push('<p class="plan-notice">' + esc(model.notice) + '</p>');
  h.push('<div class="green-rule"></div><table class="curriculum-grid">');
  h.push('<colgroup><col class="code-col"><col class="title-col">');
  h.push('<col class="num-col"><col class="num-col"><col class="num-col"><col class="num-col">');
  h.push('<col class="prereq-col"><col class="signature-col"></colgroup>');
  h.push('<thead><tr><th rowspan="2">COURSE<br>CODE</th><th rowspan="2">COURSE TITLE</th>');
  h.push('<th colspan="2">CREDIT<br>UNIT</th><th colspan="2">CONTACT<br>HRS</th>');
  h.push('<th rowspan="2">PRE-REQUISITE<br>(CO-REQUISITE)</th>');
  h.push('<th rowspan="2" class="signature">SIGNATURE</th></tr>');
  h.push('<tr><th>LEC</th><th>LAB</th><th>LEC</th><th>LAB</th></tr></thead>');
  model.terms.forEach(function (t) {
    // One row group per semester keeps the band with the first course on a page.
    h.push('<tbody><tr class="term-band"><td colspan="8">' +
      esc(templateHeading_(t.year,t.semester)) + '</td></tr>');
    t.rows.forEach(function (r) {
      h.push('<tr><td>' + esc(r.course_code) + '</td><td>' + esc(r.course_title) + '</td>');
      ['lec_units','lab_units','lec_contact_hrs','lab_contact_hrs'].forEach(function (key) {
        h.push('<td class="numeric">' + esc(r[key]) + '</td>');
      });
      // Parentheses identify co-requisites; slash text and printed PEE references are retained.
      h.push('<td>' + esc(r.raw_prereq_text) + '</td><td></td></tr>');
    });
    h.push('<tr class="term-total"><td colspan="2">TOTAL</td>');
    t.components.forEach(function (n) { h.push('<td class="numeric">' + esc(n) + '</td>'); });
    h.push('<td></td><td></td></tr></tbody>');
  });
  h.push('</table><div class="sheet-bottom"><div class="sheet-notes">');
  if (isNew) {
    h.push('<div>Notes:</div><p>1. Senior Standing is when the student completes all the psychology courses ' +
      '(basic, required, professional, and elective) from First-Year to Third-Year levels and, for instance, ' +
      'with only one non-psychology back course.</p>');
    h.push('<p>2. The Practicum is an elective course which will be taken in the First Semester of Fourth-Year level. ' +
      'The minimum number of hours is 400 for at least two settings (clinical setting-required and ' +
      'industrial/educational setting; or all three settings).</p>');
  }
  h.push('</div><div class="summary-wrap"><div class="summary-title">SUMMARY</div>');
  h.push('<table class="curriculum-summary"><thead><tr><th>1st<br>Sem</th><th>2nd<br>Sem</th>');
  h.push('<th>Mid-Yr</th><th>' + esc(spec.totalLabel) + '</th><th>Year Level</th></tr></thead><tbody>');
  const totals = [0,0,0,0];
  const yearNames = ['First Year','Second Year','Third Year','Fourth Year'];
  model.summary.forEach(function (r) {
    const nums = [r.first,r.second,r.mid,r.first+r.second+r.mid];
    h.push('<tr>');
    nums.forEach(function (n,i) { totals[i]+=n; h.push('<td>' + esc(n) + '</td>'); });
    h.push('<td>' + esc(yearNames[r.year-1] || ('Year ' + r.year + ' (Extension)')) + '</td></tr>');
  });
  h.push('<tr class="summary-total">');
  totals.forEach(function (n) { h.push('<td>' + esc(n) + '</td>'); });
  h.push('<td>TOTAL</td></tr></tbody></table></div></div>');
  if (isNew) {
    // These are the printed curriculum attribution names, not individual plan approvals.
    h.push('<div class="curriculum-attribution"><div>Prepared by:<p><b>DIANNE E. AGANA</b><br>' +
      'Program Chair, Psychology</p></div><div>Concurred:<p><b>JET MARTINE S. GERONIMO</b><br>Dean</p></div></div>');
  }
  if (model.remarks.length) {
    h.push('<div class="advising-remarks"><b>Advising remarks</b>');
    model.remarks.forEach(function (r) { h.push('<p>' + esc(r) + '</p>'); });
    h.push('</div>');
  }
  h.push('</article>');
  return h.join('');
}

// Compatibility entrypoint: validates embedded PDFs/logos; no file IDs are required.
function configureCurriculumTemplates() {
  return validateEmbeddedCurriculumAssets();
}

function getCurriculumTemplateBranding_() {
  return loadEmbeddedTemplateBranding_();
}

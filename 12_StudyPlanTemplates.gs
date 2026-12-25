/**
 * 12_StudyPlanTemplates.gs
 * Reviewed manifests from the two supplied PDFs, explicit crosswalk, and study plans.
 * The original PDF bytes live in modules 14/15; no runtime OCR or PDF layout inference.
 */
const CURRICULUM_TEMPLATE_SPEC = Object.freeze({
  "OLD_AY2023_2024": {
    "sourceFile": "IBS Old Curriculum AY2023 2024.pdf",
    "sourcePages": [
      1,
      2,
      3
    ],
    "sha256": "a917851b0ccaf273ea2fff5e6a9a9b3d6469dea86bb2108214f74c65cc185505",
    "academicYear": "2023-2024",
    "studentNumberLabel": "STUDENT NUMBER",
    "showStatus": false,
    "totalLabel": "Total",
    "totalUnits": 133,
    "courseCount": 51,
    "terms": [
      {
        "year": 1,
        "semester": 1,
        "codes": [
          "GEC 1000",
          "GEC 5000",
          "GEC 4000",
          "GEC 8000",
          "GEE 1000",
          "PE 1101"
        ],
        "components": [
          17,
          0,
          17,
          0
        ]
      },
      {
        "year": 1,
        "semester": 2,
        "codes": [
          "GEC 7000",
          "GEC 2000",
          "GEC 3000",
          "PSY 0101",
          "NS 0600",
          "NS 0600L",
          "PE 1202"
        ],
        "components": [
          17,
          1,
          17,
          3
        ]
      },
      {
        "year": 2,
        "semester": 1,
        "codes": [
          "PSY 3101",
          "PSY 1200",
          "PSY 1200L",
          "PSY 2201",
          "GEE 2000",
          "GEC 6000",
          "PE 2103",
          "NSTP 1101"
        ],
        "components": [
          20,
          2,
          20,
          6
        ]
      },
      {
        "year": 2,
        "semester": 2,
        "codes": [
          "PSY 2101",
          "PSY 2200",
          "PSY 2200L",
          "PSY 2203",
          "NS 0700",
          "NS 0700L",
          "PE 2204",
          "NSTP 1202"
        ],
        "components": [
          17,
          3,
          17,
          9
        ]
      },
      {
        "year": 3,
        "semester": 1,
        "codes": [
          "PSY 2202",
          "PSY 3102",
          "PSY 3102L",
          "PSY 3202",
          "NS 0200",
          "NS 0200L"
        ],
        "components": [
          12,
          3,
          12,
          9
        ]
      },
      {
        "year": 3,
        "semester": 2,
        "codes": [
          "PSY 3103",
          "PSY 3104",
          "PSY 3201",
          "PSY 4102",
          "NS 0800",
          "NS 0800L"
        ],
        "components": [
          12,
          3,
          12,
          9
        ]
      },
      {
        "year": 4,
        "semester": 1,
        "codes": [
          "PSY 3200",
          "PSY 4101",
          "RZL 1000",
          "GEE 5000",
          "PSY 4104",
          "NS 0900",
          "NS 0900L"
        ],
        "components": [
          18,
          1,
          18,
          3
        ]
      },
      {
        "year": 4,
        "semester": 2,
        "codes": [
          "PSY 4100",
          "PSYE 4200",
          "PSYE 4300"
        ],
        "components": [
          7,
          0,
          7,
          0
        ]
      }
    ]
  },
  "NEW_AY2025_2026": {
    "sourceFile": "IBS New Curriculum AY2025 2026.pdf",
    "sourcePages": [
      1
    ],
    "sha256": "e01fd8e4778a0126bca16748afcce400a45be3484e7c65ef6c533f66cda39ef0",
    "academicYear": "2025-2026",
    "studentNumberLabel": "STUDENT NO.",
    "showStatus": true,
    "totalLabel": "T",
    "totalUnits": 136,
    "courseCount": 46,
    "terms": [
      {
        "year": 1,
        "semester": 1,
        "codes": [
          "GEC003",
          "GEC004",
          "GEC006",
          "GEC008",
          "GEE005",
          "PE001",
          "NSTP001C/R",
          "REGAL100",
          "BPSY101"
        ],
        "components": [
          24,
          0,
          24,
          0
        ]
      },
      {
        "year": 1,
        "semester": 2,
        "codes": [
          "GEC001",
          "GEC002",
          "GEC005",
          "GEC007",
          "GEE008",
          "PE002",
          "NSTP002C/R",
          "BPSY102"
        ],
        "components": [
          23,
          2,
          23,
          6
        ]
      },
      {
        "year": 2,
        "semester": 1,
        "codes": [
          "GEE009",
          "PE003M",
          "PPSY101",
          "PPSY102",
          "PPSY103",
          "PPSY104",
          "CHEM104A",
          "CHEM104B"
        ],
        "components": [
          20,
          4,
          20,
          12
        ]
      },
      {
        "year": 2,
        "semester": 2,
        "codes": [
          "RZL001",
          "PE004D",
          "PPSY105",
          "PPSY106",
          "PPSY107",
          "BIO117A",
          "BIO117B"
        ],
        "components": [
          17,
          4,
          17,
          12
        ]
      },
      {
        "year": 3,
        "semester": 1,
        "codes": [
          "PPSY108",
          "PPSY109",
          "PPSY110",
          "BIO120A",
          "BIO120B"
        ],
        "components": [
          12,
          4,
          12,
          12
        ]
      },
      {
        "year": 3,
        "semester": 2,
        "codes": [
          "PPSY111",
          "PPSY112",
          "EPSY101-6",
          "BPHY102A",
          "BPHY102B"
        ],
        "components": [
          12,
          2,
          12,
          6
        ]
      },
      {
        "year": 4,
        "semester": 1,
        "codes": [
          "PPSY113",
          "EPSY107"
        ],
        "components": [
          6,
          0,
          6,
          0
        ]
      },
      {
        "year": 4,
        "semester": 2,
        "codes": [
          "MPSY105",
          "MPSY106"
        ],
        "components": [
          6,
          0,
          6,
          0
        ]
      }
    ]
  }
});

// CARRY is structural correspondence under the existing retake workflow.
// MERGE_REVIEW, CHANGE_REVIEW and NO_TARGET never grant transfer credit automatically.
const CURRICULUM_CROSSWALK = Object.freeze([
  {"old_codes":["GEC 1000"],"new_code":"GEC008","mode":"CARRY","note":""},
  {"old_codes":["GEC 5000"],"new_code":"GEC003","mode":"CARRY","note":""},
  {"old_codes":["GEC 4000"],"new_code":"GEC004","mode":"CARRY","note":""},
  {"old_codes":["GEC 8000"],"new_code":"GEC006","mode":"CARRY","note":""},
  {"old_codes":["GEE 1000"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":["PE 1101"],"new_code":"PE001","mode":"CARRY","note":""},
  {"old_codes":["GEC 7000"],"new_code":"GEC005","mode":"CARRY","note":""},
  {"old_codes":["GEC 2000"],"new_code":"GEC002","mode":"CARRY","note":""},
  {"old_codes":["GEC 3000"],"new_code":"GEC001","mode":"CARRY","note":""},
  {"old_codes":["PSY 0101"],"new_code":"BPSY101","mode":"CARRY","note":""},
  {"old_codes":["NS 0600"],"new_code":"BIO117A","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["NS 0600L"],"new_code":"BIO117B","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["PE 1202"],"new_code":"PE002","mode":"CARRY","note":""},
  {"old_codes":["PSY 3101"],"new_code":"PPSY102","mode":"CARRY","note":""},
  {"old_codes":["PSY 1200","PSY 1200L"],"new_code":"BPSY102","mode":"MERGE_REVIEW","note":"Two old rows become one new row; no automatic credit/merge."},
  {"old_codes":["PSY 2201"],"new_code":"PPSY101","mode":"CARRY","note":""},
  {"old_codes":["GEE 2000"],"new_code":"GEE008","mode":"CARRY","note":""},
  {"old_codes":["GEC 6000"],"new_code":"GEC007","mode":"CARRY","note":""},
  {"old_codes":["PE 2103"],"new_code":"PE003M","mode":"CHANGE_REVIEW","note":"Dance and recreation becomes Martial Arts."},
  {"old_codes":["NSTP 1101"],"new_code":"NSTP001C/R","mode":"CARRY","note":""},
  {"old_codes":["PSY 2101"],"new_code":"PPSY104","mode":"CARRY","note":""},
  {"old_codes":["PSY 2200","PSY 2200L"],"new_code":"PPSY103","mode":"MERGE_REVIEW","note":"Two old rows become one new row; no automatic credit/merge."},
  {"old_codes":["PSY 2203"],"new_code":"PPSY107","mode":"CARRY","note":""},
  {"old_codes":["NS 0700"],"new_code":"CHEM104A","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["NS 0700L"],"new_code":"CHEM104B","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["PE 2204"],"new_code":"PE004D","mode":"CHANGE_REVIEW","note":"Sports becomes Dance; no automatic equivalence."},
  {"old_codes":["NSTP 1202"],"new_code":"NSTP002C/R","mode":"CARRY","note":""},
  {"old_codes":["PSY 2202"],"new_code":"PPSY106","mode":"CARRY","note":""},
  {"old_codes":["PSY 3102","PSY 3102L"],"new_code":"PPSY108","mode":"MERGE_REVIEW","note":"Two old rows become one new row; no automatic credit/merge."},
  {"old_codes":["PSY 3202"],"new_code":"PPSY110","mode":"CARRY","note":""},
  {"old_codes":["NS 0200"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":["NS 0200L"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":["PSY 3103","PSY 3104"],"new_code":"PPSY105","mode":"MERGE_REVIEW","note":"Two old rows become one new row; no automatic credit/merge."},
  {"old_codes":["PSY 3201"],"new_code":"PPSY109","mode":"CHANGE_REVIEW","note":"Printed old 0/2 units become new 3/0; chair review."},
  {"old_codes":["PSY 4102"],"new_code":"PPSY111","mode":"CARRY","note":""},
  {"old_codes":["NS 0800"],"new_code":"BIO120A","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["NS 0800L"],"new_code":"BIO120B","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["PSY 3200"],"new_code":"PPSY112","mode":"CARRY","note":""},
  {"old_codes":["PSY 4101"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":["RZL 1000"],"new_code":"RZL001","mode":"CARRY","note":""},
  {"old_codes":["GEE 5000"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":["PSY 4104"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":["NS 0900"],"new_code":"BPHY102A","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["NS 0900L"],"new_code":"BPHY102B","mode":"CHANGE_REVIEW","note":"New paired science requirements; laboratory units and corequisites change."},
  {"old_codes":["PSY 4100"],"new_code":"PPSY113","mode":"CARRY","note":""},
  {"old_codes":["PSYE 4200"],"new_code":"EPSY107","mode":"CARRY","note":""},
  {"old_codes":["PSYE 4300"],"new_code":"","mode":"NO_TARGET","note":"No direct course row in the new curriculum."},
  {"old_codes":[],"new_code":"GEE005","mode":"NEW_ONLY","note":"New requirement; do not infer an old-course substitution."},
  {"old_codes":[],"new_code":"REGAL100","mode":"NEW_ONLY","note":"New requirement; do not infer an old-course substitution."},
  {"old_codes":[],"new_code":"GEE009","mode":"NEW_ONLY","note":"New requirement; do not infer an old-course substitution."},
  {"old_codes":[],"new_code":"EPSY101-6","mode":"NEW_ONLY","note":"New requirement; do not infer an old-course substitution."},
  {"old_codes":[],"new_code":"MPSY105","mode":"NEW_ONLY","note":"New requirement; do not infer an old-course substitution."},
  {"old_codes":[],"new_code":"MPSY106","mode":"NEW_ONLY","note":"New requirement; do not infer an old-course substitution."}
]);

function getTemplateSpec_(curriculumId) {
  const spec = CURRICULUM_TEMPLATE_SPEC[curriculumId];
  if (!spec) throw new Error('UNKNOWN_TEMPLATE: ' + curriculumId);
  return spec;
}

function templateOrderMap_(curriculumId) {
  const out = new Map();
  getTemplateSpec_(curriculumId).terms.forEach(function (t) {
    t.codes.forEach(function (code) { out.set(code, out.size); });
  });
  return out;
}

function templateComponents_(rows) {
  return ['lec_units', 'lab_units', 'lec_contact_hrs', 'lab_contact_hrs'].map(function (key) {
    return rows.reduce(function (sum, r) {
      const n = Number(r[key]);
      if (r[key] === '' || r[key] === undefined || !Number.isFinite(n) || n < 0) {
        throw new Error('TEMPLATE_NUMERIC_FIELD: ' + r.course_code + '/' + key);
      }
      return sum + n;
    }, 0);
  });
}

function assertTemplateCatalog_(curriculumId, catalog) {
  const spec = getTemplateSpec_(curriculumId);
  if (catalog.size !== spec.courseCount) throw new Error('TEMPLATE_COURSE_COUNT: ' + curriculumId);
  spec.terms.forEach(function (t) {
    const rows = t.codes.map(function (code) {
      const c = catalog.get(code);
      if (!c || Number(c.year_level) !== t.year || Number(c.semester) !== t.semester) {
        throw new Error('TEMPLATE_PLACEMENT: ' + code);
      }
      return c;
    });
    if (JSON.stringify(templateComponents_(rows)) !== JSON.stringify(t.components)) {
      throw new Error('TEMPLATE_TOTALS: Y' + t.year + 'S' + t.semester);
    }
  });
}

function templateHeading_(year, semester) {
  const years = ['FIRST', 'SECOND', 'THIRD', 'FOURTH'];
  const y = years[year - 1] || ('YEAR ' + year);
  return y + (year <= 4 ? ' YEAR' : '') + ' - ' +
    (semester === 1 ? 'FIRST' : 'SECOND') + ' SEMESTER' +
    (year > 4 ? ' (EXTENSION)' : '');
}

function templateRow_(c) {
  return {
    course_code: c.course_code, course_title: c.course_title,
    lec_units: Number(c.lec_units), lab_units: Number(c.lab_units),
    lec_contact_hrs: Number(c.lec_contact_hrs), lab_contact_hrs: Number(c.lab_contact_hrs),
    raw_prereq_text: String(c.raw_prereq_text || ''), signature: ''
  };
}

function templateSummary_(terms) {
  const byYear = new Map();
  terms.forEach(function (t) {
    if (!byYear.has(t.year)) byYear.set(t.year, {year:t.year, first:0, second:0, mid:0});
    const row = byYear.get(t.year);
    row[t.semester === 1 ? 'first' : 'second'] += t.components[0] + t.components[1];
  });
  return Array.from(byYear.values()).sort(function (a,b) { return a.year-b.year; });
}

function templateModel_(student, kind, terms) {
  return {
    kind:kind, spec:getTemplateSpec_(student.curriculum_version), terms:terms,
    name:String(student.surname || '') + (student.first_name ? ', ' + student.first_name : '') +
      (student.middle_name ? ' ' + student.middle_name : ''),
    studentNumber:String(student.student_id || ''),
    // Neither PDF defines STATUS; leave it blank until an administrative source supplies it.
    academicStatus:String(student.academic_status || ''), summary:templateSummary_(terms),
    remarks:[]
  };
}

function buildStudyPlanTemplate_(student, activePlan, items, oldCatalog, newCatalog) {
  assertEmbeddedCurriculumSources_(); // Validate immutable source versions before printing.
  const curriculumId = student.curriculum_version;
  const sourceCatalog = curriculumId === APP_CONFIG.CURRICULUM_IDS.OLD ? oldCatalog : newCatalog;
  assertTemplateCatalog_(curriculumId, sourceCatalog);
  const order = templateOrderMap_(curriculumId);
  const terms = new Map();
  const remarks = [];
  (items || []).forEach(function (it) {
    const sourceCode = it.source_failed_code || it.planned_course_code;
    if (!order.has(sourceCode)) throw new Error('PLAN_SOURCE_NOT_IN_TEMPLATE: ' + sourceCode);
    const targetId = it.template_curriculum_id ||
      (sourceCatalog.has(it.planned_course_code) ? curriculumId : APP_CONFIG.CURRICULUM_IDS.NEW);
    const targetCatalog = targetId === APP_CONFIG.CURRICULUM_IDS.OLD ? oldCatalog : newCatalog;
    const course = targetCatalog.get(it.planned_course_code);
    if (!course) throw new Error('PLAN_TARGET_NOT_IN_TEMPLATE: ' + it.planned_course_code);
    const row = templateRow_(course);
    // New plans retain numeric snapshots; older plans are checked before enrichment.
    if (it.lec_units !== undefined && it.lec_units !== '') {
      ['lec_units','lab_units','lec_contact_hrs','lab_contact_hrs'].forEach(function (key) {
        row[key] = Number(it[key]);
      });
      row.course_title = it.course_title;
      row.raw_prereq_text = it.raw_prereq_text || '';
    }
    if (row.lec_units + row.lab_units !== Number(it.units)) {
      throw new Error('STALE_PLAN_REGENERATE: ' + it.planned_course_code);
    }
    if (sourceCode !== it.planned_course_code) {
      const mapping = CURRICULUM_CROSSWALK.find(function (m) {
        return m.old_codes.indexOf(sourceCode) !== -1 && m.new_code === it.planned_course_code;
      });
      if (!mapping || mapping.mode !== 'CARRY') throw new Error('PLAN_TRANSITION_REVIEW: ' + sourceCode);
      remarks.push(sourceCode + ' → ' + row.course_code + ': reviewed retake target.');
    }
    if (it.requires_petition === true) remarks.push(sourceCode + ': petition review required; proposed slot only.');
    const year = Number(it.target_year_level), semester = Number(it.target_semester);
    if (!Number.isInteger(year) || year < 1 || (semester !== 1 && semester !== 2)) {
      throw new Error('PLAN_INVALID_TERM');
    }
    const key = year + ':' + semester;
    if (!terms.has(key)) terms.set(key, {year:year, semester:semester, rows:[]});
    row.order = order.get(sourceCode);
    terms.get(key).rows.push(row);
  });
  const ordered = Array.from(terms.values()).sort(function (a,b) {
    return a.year-b.year || a.semester-b.semester;
  });
  ordered.forEach(function (t) {
    t.rows.sort(function (a,b) { return a.order-b.order; });
    t.components = templateComponents_(t.rows);
    const check = validateTermLoad(t.year, t.semester, t.rows.map(function (r) {
      return {units:r.lec_units+r.lab_units};
    }));
    if (!check.allowed) throw new Error('PLAN_CAP_REVALIDATION: ' + check.reason);
  });
  const model = templateModel_(student, 'STUDY PLAN', ordered);
  model.remarks = remarks;
  model.notice = 'PROPOSED STUDY PLAN — subject to advising, course availability and petition approval.';
  if (!activePlan) model.notice += ' No generated plan is available yet.';
  else model.notice += ' Planner status: ' + activePlan.planner_status + '.';
  return model;
}

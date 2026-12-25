/**
 * 04_DataAccess.gs
 * Cohort-sharded Sheets storage, CacheService catalog loaders, LockService-safe
 * CRUD, strict server-side curriculum tab isolation, petition ledger, study plan
 * storage (max 1 active + 2 archived), and prospectus view refresh.
 */
 
function rowsToObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const obj = {};
    for (let j = 0; j < headers.length; j++) obj[headers[j]] = data[i][j];
    obj._rowIndex = i + 1;
    out.push(obj);
  }
  return out;
}
 
/**
 * Creates or returns a cohort grade shard workbook (e.g., PSYCH_GRADES_AY2025_2026).
 */
function createCohortShard_(entryAcademicYear) {
  const props = PropertiesService.getScriptProperties();
  const shardsFolderId = props.getProperty(APP_CONFIG.PROPS.SHARDS_FOLDER_ID);
  const folder = DriveApp.getFolderById(shardsFolderId);
  const cleanYear = String(entryAcademicYear || APP_CONFIG.SHARD_DEFAULT_COHORT)
    .replace(/[^A-Za-z0-9]/g, '_');
  const name = 'PSYCH_GRADES_' + cleanYear;
 
  const existing = folder.getFilesByName(name);
  if (existing.hasNext()) {
    return SpreadsheetApp.openById(existing.next().getId());
  }
 
  const ss = SpreadsheetApp.create(name);
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  ensureSheetWithSchema_(ss, APP_CONFIG.TABS.GRADES_OLD, SHEET_SCHEMAS.GRADES_OLD_2023);
  ensureSheetWithSchema_(ss, APP_CONFIG.TABS.GRADES_NEW, SHEET_SCHEMAS.GRADES_NEW_2025);
  ensureSheetWithSchema_(ss, APP_CONFIG.TABS.PLAN_ITEMS, SHEET_SCHEMAS.STUDY_PLAN_ITEMS);
  const def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  return ss;
}
 
function getGradeWorkbook_(studentRecord) {
  if (studentRecord && studentRecord.shard_file_id) {
    return SpreadsheetApp.openById(String(studentRecord.shard_file_id));
  }
  return getMasterSpreadsheet_();
}
 
/**
 * Loads curriculum catalog as a Map keyed by course_code (cached 6 hours).
 */
function loadCatalogMap_(tabName) {
  const cacheKey = 'CAT_' + tabName;
  const cached = CacheService.getScriptCache().get(cacheKey);
  let rows;
  if (cached) {
    rows = JSON.parse(cached);
  } else {
    const sh = getMasterSpreadsheet_().getSheetByName(tabName);
    rows = rowsToObjects_(sh).map(function (o) { delete o._rowIndex; return o; });
    cachePutSafe_(cacheKey, rows, 21600);
  }
  const map = new Map();
  rows.forEach(function (obj) { map.set(String(obj.course_code), obj); });
  return map;
}
 
function loadPrereqRules_() {
  const cacheKey = 'PREREQ_RULES_ALL';
  const cached = CacheService.getScriptCache().get(cacheKey);
  if (cached) return JSON.parse(cached);
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.PREREQUISITES);
  const rows = rowsToObjects_(sh).map(function (o) { delete o._rowIndex; return o; });
  cachePutSafe_(cacheKey, rows, 21600);
  return rows;
}
 
function loadAliasMap_() {
  const cacheKey = 'ALIASES_MAP_ALL';
  const cached = CacheService.getScriptCache().get(cacheKey);
  let arr;
  if (cached) {
    arr = JSON.parse(cached);
  } else {
    const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.ALIASES);
    arr = rowsToObjects_(sh).map(function (o) {
      return [String(o.old_normalized_pattern).trim(), String(o.new_course_code).trim()];
    });
    cachePutSafe_(cacheKey, arr, 21600);
  }
  return new Map(arr);
}
 
function getStudentByEmail_(emailLower) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.STUDENTS);
  const all = rowsToObjects_(sh);
  for (let i = 0; i < all.length; i++) {
    if (String(all[i].email || '').trim().toLowerCase() === emailLower) return all[i];
  }
  return null;
}
 
function getStudentById_(studentId) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.STUDENTS);
  const all = rowsToObjects_(sh);
  for (let i = 0; i < all.length; i++) {
    if (String(all[i].student_id || '').trim() === String(studentId).trim()) return all[i];
  }
  return null;
}
 
/**
 * Creates or updates student onboarding profile. Locks curriculum once validated.
 */
function upsertStudentProfile_(authEmail, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const curriculumId = String(payload.curriculum_version || '').trim();
    getCurriculumTabs_(curriculumId); // validates enum
    const studentId = String(payload.student_id || '').trim();
    if (!/^[A-Za-z0-9\-]{5,24}$/.test(studentId)) {
      throw new Error('HTTP_400: Invalid student number format.');
    }
 
    const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.STUDENTS);
    const existing = getStudentByEmail_(authEmail);
    const idCollision = getStudentById_(studentId);
    if (idCollision && (!existing || idCollision.email.toLowerCase() !== authEmail)) {
      throw new Error('HTTP_409: Student number already registered to another email.');
    }
 
    const nowIso = new Date().toISOString();
    const entryAY = String(payload.entry_academic_year || APP_CONFIG.SHARD_DEFAULT_COHORT).trim();
 
    if (existing) {
      if (existing.curriculum_locked === true && existing.curriculum_version !== curriculumId) {
        throw new Error('HTTP_403: Curriculum is locked after validation. Contact Program Chair.');
      }
      const row = existing._rowIndex;
      const updated = [
        existing.curriculum_locked ? existing.student_id : studentId,
        authEmail,
        String(payload.surname || existing.surname).trim().toUpperCase(),
        String(payload.first_name || existing.first_name).trim(),
        String(payload.middle_name || '').trim(),
        existing.curriculum_locked ? existing.curriculum_version : curriculumId,
        existing.curriculum_locked === true,
        entryAY,
        Number(payload.current_year_level || existing.current_year_level || 1),
        Number(payload.current_semester || existing.current_semester || 1),
        String(payload.adviser_email || existing.adviser_email || '').trim().toLowerCase(),
        existing.onboarding_status || 'PROFILE_ONLY',
        existing.shard_file_id,
        existing.latest_gwa,
        existing.gwa_rule_status || 'NOT_EVALUATED',
        existing.critical_course_status || 'NOT_EVALUATED',
        existing.petition_flag_active === true,
        Number(existing.active_petition_count || 0),
        existing.senior_standing_met === true,
        existing.last_validated_at || '',
        nowIso
      ];
      sh.getRange(row, 1, 1, updated.length).setValues([updated]);
      return getStudentByEmail_(authEmail);
    }
 
    const shard = createCohortShard_(entryAY);
    const newRow = [
      studentId, authEmail,
      String(payload.surname || '').trim().toUpperCase(),
      String(payload.first_name || '').trim(),
      String(payload.middle_name || '').trim(),
      curriculumId, false, entryAY,
      Number(payload.current_year_level || 1),
      Number(payload.current_semester || 1),
      String(payload.adviser_email || '').trim().toLowerCase(),
      'PROFILE_ONLY', shard.getId(), '', 'NOT_EVALUATED',
      'NOT_EVALUATED', false, 0, false, '', nowIso
    ];
    sh.getRange(sh.getLastRow() + 1, 1, 1, newRow.length).setValues([newRow]);
    return getStudentByEmail_(authEmail);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
 
function getStudentGrades_(studentRecord) {
  const tabs = getCurriculumTabs_(studentRecord.curriculum_version);
  const sh = getGradeWorkbook_(studentRecord).getSheetByName(tabs.gradesTab);
  return rowsToObjects_(sh).filter(function (r) {
    return String(r.student_id) === String(studentRecord.student_id);
  });
}
 
function updateStudentSummaryFields_(studentId, patchObj) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.STUDENTS);
  const rec = getStudentById_(studentId);
  if (!rec) return;
  const headers = SHEET_SCHEMAS.STUDENTS;
  const rowVals = headers.map(function (h) {
    return patchObj.hasOwnProperty(h) ? patchObj[h] : rec[h];
  });
  rowVals[headers.indexOf('updated_at')] = new Date().toISOString();
  sh.getRange(rec._rowIndex, 1, 1, rowVals.length).setValues([rowVals]);
}
 
/**
 * STRICT CURRICULUM-ISOLATED GRADE WRITER.
 * Rejects any mismatched curriculum_id (tab-spoof defense) and derives
 * authoritative course units from catalog (never trusts client units).
 */
function writeValidatedGrades_(studentRecord, submittedCurriculumId,
                               entries, actorEmail, actorRole) {
  if (submittedCurriculumId !== studentRecord.curriculum_version) {
    logAudit_(actorEmail, actorRole, 'TAB_SPOOF_BLOCKED', 'STUDENTS',
              studentRecord.student_id, {
                expected: studentRecord.curriculum_version,
                submitted: submittedCurriculumId
              });
    throw new Error('HTTP_403: Curriculum version mismatch. Write blocked.');
  }
 
  const cfg = getLiveConfig_();
  const tabs = getCurriculumTabs_(studentRecord.curriculum_version);
  const catalog = loadCatalogMap_(tabs.catalogTab);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
 
  try {
    const sh = getGradeWorkbook_(studentRecord).getSheetByName(tabs.gradesTab);
    if (!sh) throw new Error('Target grade tab missing: ' + tabs.gradesTab);
 
    const existing = sh.getDataRange().getValues();
    const keyToRow = new Map();
    for (let i = 1; i < existing.length; i++) {
      keyToRow.set(String(existing[i][0]), i + 1);
    }
 
    const nowIso = new Date().toISOString();
    const toAppend = [];
    let updatedCount = 0;
 
    for (let j = 0; j < entries.length; j++) {
      const e = entries[j];
      const courseDef = resolveCourseByCodeOrPattern_(catalog, e.course_code);
      if (!courseDef) {
        throw new Error('HTTP_400: Course ' + e.course_code +
                        ' does not belong to ' + studentRecord.curriculum_version);
      }
 
      const attemptNo = Math.max(1, Number(e.attempt_no || 1));
      const key = [studentRecord.student_id, e.term_code, e.course_code, 'A' + attemptNo].join('|');
      const rawVal = String(e.raw_grade_value).trim().toUpperCase();
      const isNum = /^\d+(\.\d+)?$/.test(rawVal);
      const numericVal = isNum ? Number(rawVal) : '';
      const statusCode = isNum ? 'NUMERIC' : rawVal;
      const isPassed = (statusCode === 'NUMERIC' && numericVal <= cfg.MIN_PASSING_GRADE) ||
                       statusCode === 'CREDITED';
      const valStatus = e.validation_status || 'VALIDATED';
 
      const row = [
        key,
        studentRecord.student_id,
        studentRecord.curriculum_version,
        e.term_code,
        e.academic_year,
        Number(e.term_num),
        e.course_code,
        courseDef.course_title,
        Number(courseDef.lec_units) + Number(courseDef.lab_units),
        attemptNo,
        rawVal,
        numericVal,
        statusCode,
        isPassed,
        valStatus,
        String(e.ocr_batch_id || ''),
        actorEmail,
        nowIso,
        true
      ];
 
      if (keyToRow.has(key)) {
        const rIdx = keyToRow.get(key);
        const isLocked = existing[rIdx - 1][18] === true;
        if (isLocked && actorRole === APP_CONFIG.ROLES.STUDENT) continue;
        sh.getRange(rIdx, 1, 1, row.length).setValues([row]);
        updatedCount++;
      } else {
        toAppend.push(row);
      }
    }
 
    if (toAppend.length > 0) {
      sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, toAppend[0].length)
        .setValues(toAppend);
    }
 
    logAudit_(actorEmail, actorRole, 'GRADE_COMMIT', tabs.gradesTab,
              studentRecord.student_id,
              { appended: toAppend.length, updated: updatedCount, tab: tabs.gradesTab });
    return { targetTab: tabs.gradesTab, insertedCount: toAppend.length, updatedCount: updatedCount };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
 
/**
 * Inserts new OPEN petition flags without duplicating active rows for same course.
 */
function upsertPetitions_(studentId, flags, actorEmail) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.PETITIONS);
  const existing = rowsToObjects_(sh).filter(function (p) {
    return String(p.student_id) === String(studentId) &&
           ['CLEARED', 'DENIED'].indexOf(String(p.status)) === -1;
  });
  const activeByCode = new Map();
  existing.forEach(function (p) { activeByCode.set(String(p.old_course_code), p); });
 
  const nowIso = new Date().toISOString();
  const created = [];
  flags.forEach(function (f) {
    if (activeByCode.has(f.old_course_code)) return;
    const pid = 'PET-' + nowIso.slice(0, 4) + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    sh.appendRow([
      pid, studentId, APP_CONFIG.CURRICULUM_IDS.OLD,
      f.old_course_code, f.old_course_title, Number(f.old_course_units),
      f.failed_grade_record_key || '', f.reason_code,
      f.best_candidate_new_code || '',
      f.similarity_score === null ? '' : Number(f.similarity_score),
      'OPEN', 'NONE', '', '', '', nowIso, '', f.advice || ''
    ]);
    created.push(pid);
    logAuditSafe_(actorEmail, 'SYSTEM', 'PETITION_FLAG', 'PETITIONS', pid,
                  { student_id: studentId, course: f.old_course_code, reason: f.reason_code });
  });
  return created;
}
 
function getStudentPetitions_(studentId) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.PETITIONS);
  return rowsToObjects_(sh).filter(function (p) {
    return String(p.student_id) === String(studentId);
  });
}
 
/**
 * Persists a generated study plan and prunes old archived plans (> MAX_STUDY_PLANS_PER_STUDENT).
 */
function saveStudyPlan_(studentRecord, planResult, gwaRes, critRes, petitionFlagActive) {
  const master = getMasterSpreadsheet_();
  const spSh = master.getSheetByName(APP_CONFIG.TABS.STUDY_PLANS);
  const shard = getGradeWorkbook_(studentRecord);
  const itSh = ensureSheetWithSchema_(shard, APP_CONFIG.TABS.PLAN_ITEMS,
    SHEET_SCHEMAS.STUDY_PLAN_ITEMS);
 
  const studentPlans = rowsToObjects_(spSh).filter(function (p) {
    return String(p.student_id) === String(studentRecord.student_id);
  });
 
  // Deactivate previous active plans
  let maxVer = 0;
  studentPlans.forEach(function (p) {
    maxVer = Math.max(maxVer, Number(p.plan_version || 0));
    if (p.is_active === true) {
      spSh.getRange(p._rowIndex, 5).setValue(false);
    }
  });
 
  const planId = 'PLN-' + studentRecord.student_id + '-V' + (maxVer + 1);
  const terms = planResult.terms || [];
  const totalPlannedUnits = terms.reduce(function (s, t) { return s + Number(t.total_units || 0); }, 0);
  const gradTerm = terms.length > 0 ? terms[terms.length - 1].term_label : 'COMPLETED';
  const nowIso = new Date().toISOString();
 
  spSh.appendRow([
    planId, studentRecord.student_id, studentRecord.curriculum_version, maxVer + 1,
    true, nowIso, gwaRes.gwa === null ? '' : gwaRes.gwa, gwaRes.status,
    critRes.strictStatus, petitionFlagActive, totalPlannedUnits, gradTerm,
    planResult.is_extended_plan, planResult.extension_years_added, planResult.planner_status
  ]);
 
  // Write STUDY_PLAN_ITEMS to cohort shard
  const itemRows = [];
  terms.forEach(function (t) {
    t.items.forEach(function (it, idx) {
      itemRows.push([
        planId + '-' + t.term_label + '-' + (idx + 1),
        planId, studentRecord.student_id, t.year_level, t.semester, t.term_label,
        it.planned_course_code, it.source_failed_code || '', it.course_title,
        Number(it.units), it.is_overload_slot === true, Number(it.overload_units_in_term || 0),
        it.requires_petition === true, it.petition_id || '', it.slot_type,
        it.is_extension_term === true,
        it.template_curriculum_id, it.template_order, it.lec_units, it.lab_units,
        it.lec_contact_hrs, it.lab_contact_hrs, it.raw_prereq_text
      ]);
    });
  });
  if (itemRows.length > 0) {
    itSh.getRange(itSh.getLastRow() + 1, 1, itemRows.length, itemRows[0].length)
        .setValues(itemRows);
  }
 
  // Prune excess archived plans (retain 1 active + 2 archived)
  const keepMax = APP_CONFIG.MAX_STUDY_PLANS_PER_STUDENT;
  const refreshed = rowsToObjects_(spSh).filter(function (p) {
    return String(p.student_id) === String(studentRecord.student_id);
  }).sort(function (a, b) { return Number(b.plan_version) - Number(a.plan_version); });
 
  if (refreshed.length > keepMax) {
    const dropIds = new Set();
    const dropRows = [];
    for (let k = keepMax; k < refreshed.length; k++) {
      dropIds.add(String(refreshed[k].plan_id));
      dropRows.push(refreshed[k]._rowIndex);
    }
    dropRows.sort(function (a, b) { return b - a; }).forEach(function (r) {
      spSh.deleteRow(r);
    });
    // Remove corresponding STUDY_PLAN_ITEMS rows bottom-up
    const allItems = rowsToObjects_(itSh);
    for (let m = allItems.length - 1; m >= 0; m--) {
      if (dropIds.has(String(allItems[m].plan_id))) {
        itSh.deleteRow(allItems[m]._rowIndex);
      }
    }
  }
  return planId;
}
 
/**
 * Refreshes a student's read-model rows in PROSPECTUS_OLD_2023 or PROSPECTUS_NEW_2025.
 */
function refreshProspectusTab_(studentRecord, prospectusRows) {
  const tabs = getCurriculumTabs_(studentRecord.curriculum_version);
  const sh = getMasterSpreadsheet_().getSheetByName(tabs.prospectusTab);
  if (!sh) return;
 
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = sh.getDataRange().getValues();
    const keep = [existing[0]];
    for (let i = 1; i < existing.length; i++) {
      if (String(existing[i][0]) !== String(studentRecord.student_id)) {
        keep.push(existing[i]);
      }
    }
    prospectusRows.forEach(function (p) {
      keep.push([
        studentRecord.student_id, p.course_code, p.course_title, p.year_level,
        p.semester, p.total_units, p.attempts, p.latest_grade, p.course_status,
        p.prereq_status, p.petition_status, p.remarks
      ]);
    });
    sh.clearContents();
    sh.getRange(1, 1, keep.length, keep[0].length).setValues(keep);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/**
 * 05_RulesEngine.gs
 * Core academic rule engine:
 *   Rule (a) GWA evaluation (configurable scale direction, NSTP/PE, retake policy)
 *   Rule (b) Fundamental courses failure check
 *   Rule (c) Board courses failure check
 *   Rule (d) Prerequisite / Corequisite / Senior Standing gating (incl. EPSY101-6 regex)
 *   Reviewed PDF crosswalk drives known Old -> New retake and petition decisions.
 *   Normalization helpers remain available for OCR text handling.
 */
 
function satisfiesCodeOrPattern_(codeSet, requiredCode, catalogMap) {
  if (codeSet.has(requiredCode)) return true;
  const def = catalogMap.get(requiredCode);
  if (def && def.code_pattern_regex) {
    const rx = new RegExp(def.code_pattern_regex);
    for (const c of codeSet.values()) {
      if (rx.test(c)) return true;
    }
  }
  return false;
}
 
function resolveCourseByCodeOrPattern_(catalogMap, code) {
  if (catalogMap.has(code)) return catalogMap.get(code);
  for (const def of catalogMap.values()) {
    if (def.code_pattern_regex && new RegExp(def.code_pattern_regex).test(code)) {
      return def;
    }
  }
  return null;
}
 
/**
 * Rule (a): General Weighted Average (GWA) evaluator.
 */
function evaluateGWA(gradeRows, courseMap, options) {
  const live = getLiveConfig_();
  const cfg = Object.assign({
    threshold: live.GWA_THRESHOLD,
    direction: live.GWA_DIRECTION,
    excludeNstp: live.EXCLUDE_NSTP_FROM_GWA,
    excludePe: live.EXCLUDE_PE_FROM_GWA,
    retakePolicy: live.GWA_RETAKE_POLICY
  }, options || {});
 
  const selected = applyGwaRetakePolicy_(gradeRows, cfg.retakePolicy, cfg.direction);
  let weightedSum = 0;
  let totalUnits = 0;
  const excludedRows = [];
 
  for (let i = 0; i < selected.length; i++) {
    const row = selected[i];
    const course = resolveCourseByCodeOrPattern_(courseMap, row.course_code);
    const cat = course ? String(course.course_category) : '';
 
    if (cfg.excludeNstp && cat === 'NSTP') {
      excludedRows.push({ key: row.grade_record_key, reason: 'EXCLUDED_NSTP' });
      continue;
    }
    if (cfg.excludePe && cat === 'PE') {
      excludedRows.push({ key: row.grade_record_key, reason: 'EXCLUDED_PE' });
      continue;
    }
    if (row.status_code !== 'NUMERIC' || row.numeric_grade === '' ||
        isNaN(Number(row.numeric_grade))) {
      excludedRows.push({ key: row.grade_record_key, reason: 'NON_NUMERIC_' + row.status_code });
      continue;
    }
    const units = Number(row.units_snapshot ||
                         (course ? (Number(course.lec_units) + Number(course.lab_units)) : 0));
    if (units <= 0) continue;
 
    weightedSum += Number(row.numeric_grade) * units;
    totalUnits += units;
  }
 
  if (totalUnits === 0) {
    return {
      gwa: null, totalWeightedUnits: 0, excludedRows: excludedRows,
      status: 'NOT_EVALUATED', threshold: cfg.threshold, direction: cfg.direction
    };
  }
 
  const gwa = Math.round((weightedSum / totalUnits + Number.EPSILON) * 100) / 100;
  const passed = (cfg.direction === 'LOWER_IS_BETTER')
    ? (gwa <= cfg.threshold)
    : (gwa >= cfg.threshold);
 
  return {
    gwa: gwa,
    totalWeightedUnits: totalUnits,
    excludedRows: excludedRows,
    status: passed ? 'PASS' : 'FAIL',
    threshold: cfg.threshold,
    direction: cfg.direction
  };
}
 
function applyGwaRetakePolicy_(gradeRows, policy, direction) {
  if (policy === 'ALL_ATTEMPTS') return gradeRows.slice();
  const byCourse = new Map();
  for (let i = 0; i < gradeRows.length; i++) {
    const r = gradeRows[i];
    const k = String(r.course_code);
    if (!byCourse.has(k)) { byCourse.set(k, r); continue; }
    const prev = byCourse.get(k);
    if (policy === 'LATEST_ONLY' && Number(r.attempt_no) > Number(prev.attempt_no)) {
      byCourse.set(k, r);
    } else if (policy === 'BEST_ATTEMPT' && r.status_code === 'NUMERIC') {
      if (prev.status_code !== 'NUMERIC') {
        byCourse.set(k, r);
      } else {
        const better = (direction === 'LOWER_IS_BETTER')
          ? Number(r.numeric_grade) < Number(prev.numeric_grade)
          : Number(r.numeric_grade) > Number(prev.numeric_grade);
        if (better) byCourse.set(k, r);
      }
    }
  }
  return Array.from(byCourse.values());
}
 
/**
 * Rules (b) & (c): Fundamental and Board course failure checks.
 * Returns BOTH strictStatus (any historical failure) and progressionStatus
 * (unresolved failures only) so Chair/Dean rules can differentiate probation vs block.
 */
function evaluateCriticalCourses(gradeRows, courseMap, minPassGrade) {
  const minPass = (minPassGrade !== undefined) ? Number(minPassGrade) : APP_CONFIG.MIN_PASSING_GRADE;
  const grouped = new Map();
  gradeRows.forEach(function (r) {
    const k = String(r.course_code);
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k).push(r);
  });
 
  const historicalFailures = [];
  const unresolvedFailures = [];
 
  grouped.forEach(function (attempts, code) {
    const course = resolveCourseByCodeOrPattern_(courseMap, code);
    if (!course) return;
    const isFund = course.is_fundamental === true;
    const isBoard = course.is_board_course === true;
    if (!isFund && !isBoard) return;
 
    const category = isFund ? 'FUNDAMENTAL' : 'BOARD';
    const anyFail = attempts.some(function (a) {
      return (a.status_code === 'NUMERIC' && Number(a.numeric_grade) > minPass) ||
             a.status_code === 'FA' || a.status_code === 'UD';
    });
    const everPassed = attempts.some(function (a) { return a.is_passed === true; });
 
    if (anyFail) {
      historicalFailures.push({
        course_code: code, course_title: course.course_title,
        category: category, remediated: everPassed
      });
      if (!everPassed) {
        unresolvedFailures.push({
          course_code: code, course_title: course.course_title, category: category
        });
      }
    }
  });
 
  return {
    strictStatus: historicalFailures.length === 0 ? 'PASS' : 'FAIL',
    progressionStatus: unresolvedFailures.length === 0 ? 'PASS' : 'FAIL',
    fundamentalPassed: !historicalFailures.some(function (f) { return f.category === 'FUNDAMENTAL'; }),
    boardPassed: !historicalFailures.some(function (f) { return f.category === 'BOARD'; }),
    historicalFailures: historicalFailures,
    unresolvedFailures: unresolvedFailures
  };
}
 
/**
 * Rule (d): Evaluates prerequisites, corequisites, and Senior Standing.
 */
function evaluateCourseEligibility(courseCode, curriculumId, passedSet, priorPlannedSet,
                                   sameTermPlannedSet, courseMap, prereqRules) {
  const completed = new Set(passedSet);
  priorPlannedSet.forEach(function (c) { completed.add(c); });
  const withSameTerm = new Set(completed);
  sameTermPlannedSet.forEach(function (c) { withSameTerm.add(c); });
 
  const applicable = prereqRules.filter(function (r) {
    return r.curriculum_id === curriculumId && r.target_course_code === courseCode;
  });
 
  const missingPrereqs = [];
  const missingCoreqs = [];
  let seniorDetail = null;
 
  for (let i = 0; i < applicable.length; i++) {
    const rule = applicable[i];
    if (rule.rule_type === 'PREREQ_COURSE') {
      if (!satisfiesCodeOrPattern_(completed, rule.required_course_code, courseMap)) {
        missingPrereqs.push(rule.required_course_code);
      }
    } else if (rule.rule_type === 'COREQ_COURSE') {
      if (!satisfiesCodeOrPattern_(withSameTerm, rule.required_course_code, courseMap)) {
        missingCoreqs.push(rule.required_course_code);
      }
    } else if (rule.rule_type === 'SENIOR_STANDING') {
      seniorDetail = checkSeniorStanding_(completed, courseMap);
      if (!seniorDetail.met) missingPrereqs.push('SENIOR_STANDING');
    }
  }
 
  return {
    eligible: missingPrereqs.length === 0,
    missingPrereqs: missingPrereqs,
    missingCoreqs: missingCoreqs,
    seniorStandingDetail: seniorDetail
  };
}
 
function checkSeniorStanding_(completedSet, courseMap) {
  const psychBack = [];
  const nonPsychBack = [];
  courseMap.forEach(function (c) {
    if (Number(c.year_level) <= 3 && c.active_flag !== false) {
      if (!satisfiesCodeOrPattern_(completedSet, c.course_code, courseMap)) {
        if (c.is_psychology_course === true) psychBack.push(c.course_code);
        else nonPsychBack.push(c.course_code);
      }
    }
  });
  return {
    met: (psychBack.length === 0 && nonPsychBack.length <= 1),
    psychBack: psychBack,
    nonPsychBack: nonPsychBack
  };
}
 
/**
 * Sanitizes Unicode homoglyphs, punctuation, spelling typos, Roman numerals, & articles.
 */
function normalizeCourseTitle_(rawTitle) {
  let s = String(rawTitle || '').normalize('NFKC');
  s = s.replace(/\u0392/g, 'B').replace(/\u0399/g, 'I').replace(/\u039F/g, 'O');
  s = s.toLowerCase();
  s = s.replace(/\([^)]*\)/g, ' ');           // Strip (400 hrs), (PATHFit 1), etc.
  s = s.replace(/&/g, ' and ');
  s = s.replace(/[\/\-:,.'"]/g, ' ');
  s = s.replace(/\bheath\b/g, 'health');       // Fix PDF typo
  s = s.replace(/\bpilipino\b/g, 'filipino');
  s = s.replace(/\bnstp\b/g, 'national service training program');
  s = s.replace(/\biii\b/g, '3').replace(/\bii\b/g, '2')
       .replace(/\biv\b/g, '4').replace(/\bi\b/g, '1');
  s = s.replace(/\b(?:a|an|the)\b/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
 
function hasLecLabIndicator_(course) {
  const title = String(course.course_title || '');
  const code = String(course.course_code || '').trim();
  const rx = /(\(\s*lec(?:ture)?\s*\)|\(\s*lab(?:oratory)?\s*\)|\blab\)|\blec\)|[-–]\s*(?:lec(?:ture)?|lab(?:oratory)?)\b|\b(?:lec(?:ture)?|lab(?:oratory)?)\s*$)/i;
  return rx.test(title) || /\dL$/i.test(code) || course.has_lec_lab_pair === true;
}
 
function levenshteinSimilarity_(a, b) {
  if (a === b) return 1.0;
  if (!a.length || !b.length) return 0.0;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return 1 - (prev[b.length] / Math.max(a.length, b.length));
}
 
function distinctiveTokenJaccard_(normA, normB) {
  const generic = new Set(APP_CONFIG.GENERIC_TITLE_TOKENS);
  const setA = new Set(normA.split(' ').filter(function (t) { return t && !generic.has(t); }));
  const setB = new Set(normB.split(' ').filter(function (t) { return t && !generic.has(t); }));
  if (setA.size === 0 && setB.size === 0) return 1.0;
  if (setA.size === 0 || setB.size === 0) return 0.0;
  let inter = 0;
  setA.forEach(function (t) { if (setB.has(t)) inter++; });
  return inter / (setA.size + setB.size - inter);
}
 
/**
 * Evaluates whether a FAILED Old Curriculum course exists in New Curriculum.
 * Dual-metric (Levenshtein + Distinctive-Token Jaccard) prevents false auto-matches
 * such as PE 2204 (Sports) -> PE004D (Dance) or PSY 4101 (Clinical) -> PPSY110 (Social).
 */
function evaluateOldToNewPetition(failedOldCourse, newCatalogMap, aliasMap) {
  // The reviewed crosswalk, rather than fuzzy title similarity, chooses a target.
  const m = CURRICULUM_CROSSWALK.find(function (x) {
    return x.old_codes.indexOf(failedOldCourse.course_code) !== -1;
  });
  if (!m) throw new Error('TEMPLATE_MAPPING_MISSING: ' + failedOldCourse.course_code);
  const target = m.new_code ? newCatalogMap.get(m.new_code) : null;
  if (m.new_code && !target) throw new Error('TEMPLATE_TARGET_MISSING: ' + m.new_code);
  const accepted = m.mode === 'CARRY';
  const lecLab = hasLecLabIndicator_(failedOldCourse);
  return {
    petitionRequired: !accepted,
    reasonCode: accepted ? 'REVIEWED_TEMPLATE_CARRYOVER'
      : (lecLab ? 'LEC_LAB_MERGE_RISK'
        : (m.mode === 'NO_TARGET' ? 'NOT_IN_NEW_CURRICULUM' : 'TEMPLATE_CHANGE_REVIEW')),
    matchedNewCode: target ? target.course_code : null,
    similarity: null,
    jaccard: null,
    recommendedCourseCode: accepted ? target.course_code : failedOldCourse.course_code,
    recommendedUnits: accepted
      ? Number(target.lec_units) + Number(target.lab_units)
      : Number(failedOldCourse.lec_units) + Number(failedOldCourse.lab_units),
    advice: accepted ? 'Reviewed template carryover to ' + target.course_code
      : (m.note || 'Review curriculum change before approving a substitution.')
  };
}

/**
 * Full pipeline helper: evaluates GWA, critical courses, auto-clears passed petitions,
 * generates study plan, refreshes prospectus tab, and updates STUDENTS summary.
 */
function evaluateFullStudentStatus(studentRecord, actorEmail) {
  const tabs = getCurriculumTabs_(studentRecord.curriculum_version);
  const catalog = loadCatalogMap_(tabs.catalogTab);
  const newCatalog = loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_NEW);
  const prereqs = loadPrereqRules_();
  const aliases = loadAliasMap_();
  const grades = getStudentGrades_(studentRecord);
 
  // Auto-clear any active petition whose target (or old) course now shows is_passed = true
  autoClearPassedPetitions_(studentRecord.student_id, grades, actorEmail);
 
  const gwaRes = evaluateGWA(grades, catalog);
  const critRes = evaluateCriticalCourses(grades, catalog);
 
  const startYear = Number(studentRecord.current_year_level || 1);
  const nextSem = Number(studentRecord.current_semester || 1) === 1 ? 2 : 1;
  const startYrAdj = nextSem === 1 ? startYear + 1 : startYear;
 
  const planRes = generateStudyPlan(
    studentRecord, grades, catalog, newCatalog, prereqs, aliases, startYrAdj, nextSem
  );
 
  // Persist any new petition flags triggered by Old->New check
  if (planRes.petition_flags_generated.length > 0) {
    upsertPetitions_(studentRecord.student_id, planRes.petition_flags_generated, actorEmail);
  }
 
  const allPetitions = getStudentPetitions_(studentRecord.student_id);
  const activePets = allPetitions.filter(function (p) {
    return ['CLEARED', 'DENIED'].indexOf(String(p.status)) === -1;
  });
 
  // Compute Senior Standing on passed set (for New Curriculum summary)
  const passedSet = new Set();
  grades.forEach(function (g) { if (g.is_passed === true) passedSet.add(String(g.course_code)); });
  const seniorRes = checkSeniorStanding_(passedSet, catalog);
 
  const planId = saveStudyPlan_(studentRecord, planRes, gwaRes, critRes, activePets.length > 0);
  const prospectus = buildProspectusRows_(catalog, grades, prereqs, allPetitions,
                                          studentRecord.curriculum_version);
  refreshProspectusTab_(studentRecord, prospectus);
 
  updateStudentSummaryFields_(studentRecord.student_id, {
    curriculum_locked: true,
    onboarding_status: 'VALIDATED',
    latest_gwa: gwaRes.gwa === null ? '' : gwaRes.gwa,
    gwa_rule_status: gwaRes.status,
    critical_course_status: critRes.strictStatus,
    petition_flag_active: activePets.length > 0,
    active_petition_count: activePets.length,
    senior_standing_met: seniorRes.met,
    last_validated_at: new Date().toISOString()
  });
 
  logAuditSafe_(actorEmail, 'SYSTEM', 'PLAN_GENERATED', 'STUDY_PLANS', planId,
                { extended: planRes.is_extended_plan, activePetitions: activePets.length });
 
  return {
    planId: planId, gwa: gwaRes, criticalCourses: critRes,
    seniorStanding: seniorRes, activePetitions: activePets,
    studyPlan: planRes, prospectus: prospectus
  };
}
 
function autoClearPassedPetitions_(studentId, grades, actorEmail) {
  const passedSet = new Set();
  grades.forEach(function (g) { if (g.is_passed === true) passedSet.add(String(g.course_code)); });
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.PETITIONS);
  const pets = getStudentPetitions_(studentId);
  const nowIso = new Date().toISOString();
 
  pets.forEach(function (p) {
    if (['CLEARED', 'DENIED'].indexOf(String(p.status)) !== -1) return;
    const target = String(p.resolved_target_course_code || '').trim();
    const oldCode = String(p.old_course_code || '').trim();
    if ((target && passedSet.has(target)) || passedSet.has(oldCode)) {
      sh.getRange(p._rowIndex, 11).setValue('CLEARED');
      sh.getRange(p._rowIndex, 12).setValue('RETAKE_PASSED');
      sh.getRange(p._rowIndex, 17).setValue(nowIso);
      logAuditSafe_(actorEmail, 'SYSTEM', 'PETITION_CLEARED', 'PETITIONS', p.petition_id,
                    { student_id: studentId, passedCourse: target || oldCode });
    }
  });
}
 
function buildProspectusRows_(catalog, grades, prereqs, petitions, curriculumId) {
  const byCourse = new Map();
  const passedSet = new Set();
  grades.forEach(function (g) {
    const code = String(g.course_code);
    if (!byCourse.has(code)) byCourse.set(code, []);
    byCourse.get(code).push(g);
    if (g.is_passed === true) passedSet.add(code);
  });
  const petByOld = new Map();
  petitions.forEach(function (p) {
    if (['CLEARED', 'DENIED'].indexOf(String(p.status)) === -1) {
      petByOld.set(String(p.old_course_code), p.status);
    }
  });
 
  const rows = [];
  catalog.forEach(function (c) {
    // Match exact or EPSY regex
    let attempts = byCourse.get(c.course_code) || [];
    if (attempts.length === 0 && c.code_pattern_regex) {
      const rx = new RegExp(c.code_pattern_regex);
      byCourse.forEach(function (arr, k) {
        if (rx.test(k)) attempts = attempts.concat(arr);
      });
    }
    attempts.sort(function (a, b) { return Number(a.attempt_no) - Number(b.attempt_no); });
    const latest = attempts.length > 0 ? attempts[attempts.length - 1] : null;
    const passed = attempts.some(function (a) { return a.is_passed === true; });
    const elig = evaluateCourseEligibility(
      c.course_code, curriculumId, passedSet, new Set(), new Set(), catalog, prereqs
    );
    const status = passed ? 'PASSED'
                 : (latest ? (latest.status_code === 'NUMERIC' ? 'FAILED' : latest.status_code)
                           : 'NOT_TAKEN');
    rows.push({
      course_code: c.course_code,
      course_title: c.course_title,
      year_level: Number(c.year_level),
      semester: Number(c.semester),
      total_units: Number(c.lec_units) + Number(c.lab_units),
      lec_units: Number(c.lec_units), lab_units: Number(c.lab_units),
      lec_contact_hrs: Number(c.lec_contact_hrs), lab_contact_hrs: Number(c.lab_contact_hrs),
      raw_prereq_text: String(c.raw_prereq_text || ''),
      attempts: attempts.length,
      latest_grade: latest ? String(latest.raw_grade_value) : '',
      course_status: status,
      prereq_status: !elig.eligible ? ('BLOCKED: ' + elig.missingPrereqs.join(', '))
        : (elig.missingCoreqs.length ? 'COREQUISITE: ' + elig.missingCoreqs.join(', ') : 'ELIGIBLE'),
      petition_status: petByOld.get(c.course_code) || 'NONE',
      remarks: c.is_fundamental ? 'FUNDAMENTAL' : (c.is_board_course ? 'BOARD' : '')
    });
  });
 
  const order = templateOrderMap_(curriculumId);
  rows.sort(function (a, b) { return order.get(a.course_code) - order.get(b.course_code); });
  return rows;
}

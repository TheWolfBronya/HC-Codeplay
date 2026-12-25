/**
 * 06_Scheduler.gs
 * Hard unit-load validator (never exceeds caps), 4th-year+ overload (+6 max -> 12),
 * DAG out-degree prerequisite scheduler, corequisite atomic bundling,
 * petition-slot unit accounting, and automatic year-extension fallback (Y5+).
 */
 
/**
 * Validates whether a proposed course list respects semester hard caps.
 *
 * @param {number} yearLevel - 1, 2, 3, 4, or >=5 (extension years use Year 4 caps)
 * @param {number} semester  - 1 or 2
 * @param {Array<{course_code:string, units:number}>} proposedCourses
 * @return {Object} Validation result with exact overload metadata
 */
function validateTermLoad(yearLevel, semester, proposedCourses) {
  const cfg = getLiveConfig_();
  const yrKey = Math.min(Math.max(Number(yearLevel), 1), 4);
  const semObj = APP_CONFIG.UNIT_CAPS[yrKey];
  if (!semObj || (semester !== 1 && semester !== 2)) {
    throw new Error('HTTP_400: Invalid yearLevel/semester: Y' + yearLevel + 'S' + semester);
  }
  const baseCap = semObj[semester];
  const maxOverload = Number(yearLevel) >= 4 ? Number(cfg.MAX_OVERLOAD_YEAR_4) : 0;
  const effectiveMax = baseCap + maxOverload;
 
  const totalUnits = (proposedCourses || []).reduce(function (sum, c) {
    return sum + Number(c.units || 0);
  }, 0);
 
  if (totalUnits > effectiveMax) {
    return {
      allowed: false,
      baseCap: baseCap,
      maxOverload: maxOverload,
      effectiveMax: effectiveMax,
      totalUnits: totalUnits,
      overloadUnitsUsed: Math.max(0, totalUnits - baseCap),
      reason: 'EXCEEDS_HARD_CAP_' + effectiveMax +
              '_REQUESTED_' + totalUnits + '_Y' + yearLevel + 'S' + semester
    };
  }
  return {
    allowed: true,
    baseCap: baseCap,
    maxOverload: maxOverload,
    effectiveMax: effectiveMax,
    totalUnits: totalUnits,
    overloadUnitsUsed: Math.max(0, totalUnits - baseCap),
    reason: totalUnits > baseCap ? 'WITHIN_OVERLOAD_ALLOWANCE' : 'WITHIN_BASE_CAP'
  };
}
 
/**
 * Generates an advising study plan across remaining terms until all courses
 * are placed or MAX_EXTENSION_YEARS is exhausted.
 *
 * Tie-break priority:
 *   1. Prerequisite out-degree descending (unlocks downstream majors first)
 *   2. Original curriculum year_level ascending
 *   3. Original curriculum semester ascending
 *   4. Psychology major/basic before non-psychology GE/NS courses
 *   5. Units descending, then course_code ascending
 */
function generateStudyPlan(studentRecord, gradeRows, currCatalogMap, newCatalogMap,
                           prereqRules, aliasMap, startYear, startSem) {
  assertEmbeddedCurriculumSources_(); // Both source versions are required for old-to-new retakes.
  // Validate the reviewed source order and all four numeric component totals.
  assertTemplateCatalog_(studentRecord.curriculum_version, currCatalogMap);
  const templateOrder = templateOrderMap_(studentRecord.curriculum_version);
  const cfg = getLiveConfig_();
  const isOld = (studentRecord.curriculum_version === APP_CONFIG.CURRICULUM_IDS.OLD);
  const maxExt = Number(cfg.MAX_EXTENSION_YEARS || APP_CONFIG.MAX_EXTENSION_YEARS);
 
  const passedSet = new Set();
  const failedLatestMap = new Map();
  const gradeByCourse = new Map();
 
  gradeRows.forEach(function (g) {
    const code = String(g.course_code);
    if (!gradeByCourse.has(code)) gradeByCourse.set(code, []);
    gradeByCourse.get(code).push(g);
    if (g.is_passed === true) passedSet.add(code);
  });
 
  // Identify unresolved failures (failed at least once and never passed later)
  gradeByCourse.forEach(function (attempts, code) {
    const everPassed = attempts.some(function (a) { return a.is_passed === true; });
    if (everPassed) return;
    attempts.sort(function (a, b) { return Number(b.attempt_no) - Number(a.attempt_no); });
    const latest = attempts[0];
    const failed = (latest.status_code === 'NUMERIC' &&
                    Number(latest.numeric_grade) > Number(cfg.MIN_PASSING_GRADE)) ||
                   latest.status_code === 'FA' || latest.status_code === 'UD';
    if (failed) failedLatestMap.set(code, latest);
  });
 
  // Build remaining work queue + auto-evaluate Old->New petition triggers
  const remaining = new Map();
  const petitionFlags = [];
 
  currCatalogMap.forEach(function (course, code) {
    if (satisfiesCodeOrPattern_(passedSet, code, currCatalogMap)) return;
    const isFailed = failedLatestMap.has(code);
    const baseUnits = Number(course.total_units ||
                      (Number(course.lec_units) + Number(course.lab_units)));
    const entry = {
      sourceCode: code,
      displayCourse: course,
      templateCurriculum: studentRecord.curriculum_version,
      plannedCode: code,
      title: course.course_title,
      units: baseUnits,
      origYear: Number(course.year_level),
      origSem: Number(course.semester),
      isPsych: course.is_psychology_course === true,
      pairGroupId: String(course.pair_group_id || ''),
      slotType: isFailed ? 'RETAKE_SAME_CURRICULUM' : 'REGULAR',
      requiresPetition: false,
      petitionReason: ''
    };
 
    if (isOld && isFailed) {
      const evalRes = evaluateOldToNewPetition(course, newCatalogMap, aliasMap);
      entry.plannedCode = evalRes.recommendedCourseCode;
      entry.units = evalRes.recommendedUnits;
      if (!evalRes.petitionRequired) {
        // A changed code always carries the target title, units, hours and prerequisites.
        entry.displayCourse = newCatalogMap.get(evalRes.recommendedCourseCode);
        entry.templateCurriculum = APP_CONFIG.CURRICULUM_IDS.NEW;
        entry.title = entry.displayCourse.course_title;
      }
      entry.requiresPetition = evalRes.petitionRequired;
      entry.petitionReason = evalRes.reasonCode;
      entry.slotType = evalRes.petitionRequired ? 'PETITION_SLOT' : 'RETAKE_EQUIVALENT';
 
      if (evalRes.petitionRequired) {
        const failRow = failedLatestMap.get(code);
        petitionFlags.push({
          old_course_code: code,
          old_course_title: course.course_title,
          old_course_units: baseUnits,
          failed_grade_record_key: failRow ? String(failRow.grade_record_key) : '',
          reason_code: evalRes.reasonCode,
          best_candidate_new_code: evalRes.matchedNewCode || '',
          similarity_score: evalRes.similarity,
          advice: evalRes.advice
        });
      }
    }
    remaining.set(code, entry);
  });
 
  // Resolve cross-curriculum prerequisite identities only through clear carryovers.
  function forTarget(set) {
    const mapped = new Set(set);
    CURRICULUM_CROSSWALK.forEach(function (m) {
      if (m.mode === 'CARRY' && m.old_codes.some(function (c) { return set.has(c); })) {
        mapped.add(m.new_code);
      }
    });
    return mapped;
  }
  function itemEligibility(item, prior, same) {
    const strictNew = item.templateCurriculum === APP_CONFIG.CURRICULUM_IDS.NEW && isOld &&
      cfg.TRANSITION_PREREQ_MODE === 'STRICT_NEW';
    return evaluateCourseEligibility(
      strictNew ? item.plannedCode : item.sourceCode,
      strictNew ? APP_CONFIG.CURRICULUM_IDS.NEW : studentRecord.curriculum_version,
      strictNew ? forTarget(passedSet) : passedSet,
      strictNew ? forTarget(prior) : prior, strictNew ? forTarget(same) : same,
      strictNew ? newCatalogMap : currCatalogMap, prereqRules
    );
  }

  // Compute DAG prerequisite out-degree for critical-path scheduling priority
  const outDegree = new Map();
  prereqRules.forEach(function (r) {
    if (r.curriculum_id === studentRecord.curriculum_version &&
        r.rule_type === 'PREREQ_COURSE' && r.required_course_code) {
      outDegree.set(r.required_course_code, (outDegree.get(r.required_course_code) || 0) + 1);
    }
  });
 
  const priorPlannedSet = new Set();
  const terms = [];
  let yr = Math.max(1, Number(startYear || 1));
  let sem = Number(startSem) === 2 ? 2 : 1;
  const maxYear = 4 + maxExt;
 
  while (remaining.size > 0 && yr <= maxYear) {
    const capKey = Math.min(yr, 4);
    const baseCap = APP_CONFIG.UNIT_CAPS[capKey][sem];
    const maxOverload = yr >= 4 ? Number(cfg.MAX_OVERLOAD_YEAR_4) : 0;
    const hardMax = baseCap + maxOverload;
    const isExtTerm = yr > 4;
 
    const termItems = [];
    const sameTermSet = new Set();
    let termUsed = 0;
 
    // Sort remaining courses deterministically
    const candidates = Array.from(remaining.values()).sort(function (a, b) {
      const degDiff = (outDegree.get(b.sourceCode) || 0) - (outDegree.get(a.sourceCode) || 0);
      if (degDiff !== 0) return degDiff;
      if (a.origYear !== b.origYear) return a.origYear - b.origYear;
      if (a.origSem !== b.origSem) return a.origSem - b.origSem;
      if (a.isPsych !== b.isPsych) return a.isPsych ? -1 : 1;
      if (b.units !== a.units) return b.units - a.units;
      return templateOrder.get(a.sourceCode) - templateOrder.get(b.sourceCode);
    });
 
    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      if (!remaining.has(item.sourceCode)) continue;
 
      const elig = itemEligibility(item, priorPlannedSet, sameTermSet);
      if (!elig.eligible) continue;
 
      // Bundle active corequisite pair members atomically (e.g., NS 0900 + NS 0900L)
      let bundle = [item];
      if (item.pairGroupId) {
        const mates = [];
        remaining.forEach(function (other) {
          if (other.pairGroupId === item.pairGroupId && other.sourceCode !== item.sourceCode) {
            mates.push(other);
          }
        });
        const matesOk = mates.every(function (m) {
          const mElig = itemEligibility(m, priorPlannedSet, sameTermSet);
          return mElig.eligible;
        });
        if (!matesOk) continue;
        bundle = [item].concat(mates);
      }
 
      const bundleUnits = bundle.reduce(function (s, b) { return s + b.units; }, 0);
      if (termUsed + bundleUnits <= hardMax) {
        bundle.forEach(function (b) {
          const beforeUsed = termUsed;
          termUsed += b.units;
          const crossesOverload = termUsed > baseCap;
          const ovlPortion = Math.max(0, termUsed - Math.max(baseCap, beforeUsed));
 
          termItems.push({
            planned_course_code: b.plannedCode,
            source_failed_code: b.slotType === 'REGULAR' ? '' : b.sourceCode,
            course_title: b.title,
            units: b.units,
            template_curriculum_id: b.templateCurriculum,
            template_order: templateOrder.get(b.sourceCode),
            lec_units: Number(b.displayCourse.lec_units),
            lab_units: Number(b.displayCourse.lab_units),
            lec_contact_hrs: Number(b.displayCourse.lec_contact_hrs),
            lab_contact_hrs: Number(b.displayCourse.lab_contact_hrs),
            raw_prereq_text: String(b.displayCourse.raw_prereq_text || ''),
            is_overload_slot: crossesOverload,
            overload_units_in_term: ovlPortion,
            requires_petition: b.requiresPetition,
            petition_reason: b.petitionReason,
            slot_type: b.slotType,
            is_extension_term: isExtTerm
          });
          sameTermSet.add(b.sourceCode);
          remaining.delete(b.sourceCode);
        });
      }
    }
 
    if (termItems.length === 0) {
      return {
        terms: terms,
        unscheduled_courses: Array.from(remaining.values()),
        petition_flags_generated: petitionFlags,
        is_extended_plan: yr > 4,
        extension_years_added: Math.max(0, yr - 4),
        planner_status: 'BLOCKED_PREREQ_OR_CAP'
      };
    }
 
    // Display uses template row order even if scheduling priority differs.
    termItems.sort(function (a, b) { return a.template_order - b.template_order; });
    terms.push({
      year_level: yr,
      semester: sem,
      term_label: 'Y' + yr + 'S' + sem + (isExtTerm ? '_EXT' : ''),
      base_cap: baseCap,
      max_cap_with_overload: hardMax,
      total_units: termUsed,
      overload_units_used: Math.max(0, termUsed - baseCap),
      is_extension_term: isExtTerm,
      items: termItems
    });
 
    sameTermSet.forEach(function (c) { priorPlannedSet.add(c); });
    if (sem === 1) sem = 2; else { sem = 1; yr++; }
  }
 
  const lastTerm = terms.length > 0 ? terms[terms.length - 1] : null;
  const isExt = lastTerm ? lastTerm.year_level > 4 : false;
  const extYears = lastTerm ? Math.max(0, lastTerm.year_level - 4) : 0;
 
  return {
    terms: terms,
    unscheduled_courses: Array.from(remaining.values()),
    petition_flags_generated: petitionFlags,
    is_extended_plan: isExt,
    extension_years_added: extYears,
    planner_status: remaining.size > 0
      ? 'EXCEEDS_MAX_EXTENSION'
      : (isExt ? 'COMPLETE_EXTENDED' : 'COMPLETE')
  };
}

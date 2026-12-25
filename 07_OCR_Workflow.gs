/**
 * 07_OCR_Workflow.gs
 * Dual-mode OCR & field-by-field cross-validation pipeline:
 *   Mode A: IMAGE_UPLOAD / MOBILE_CAMERA via Drive API v3 OCR conversion
 *           (strict permanent deletion via Drive.Files['delete'] inside finally{})
 *   Mode B: LENS_PASTE text bridge (zero Drive temp file created!)
 *
 * Includes SHA-256 hash auditing, NFKC + homoglyph cleaning, header identity check,
 * course-code regex parsing for Old & New curricula, OCR_STAGING diff writer,
 * commitValidatedBatch_, and escalation to manual Adviser/Chair review.
 */
 
const OCR_CODE_REGEX_ = /\b((?:GEC|GEE|PSY|PSYE|BPSY|PPSY|EPSY|MPSY|NS|CHEM|BIO|BPHY|PE|PEE|RZL|NSTP|REGAL)\s?\d{3,4}[A-Z]?L?(?:\/R)?)\b/i;
const OCR_GRADE_REGEX_ = /\b(1\.00|1\.25|1\.50|1\.75|2\.00|2\.25|2\.50|2\.75|3\.00|4\.00|5\.00|INC|DRP|FA|UD|W|P|CREDITED)\b/i;
 
/**
 * Main OCR & cross-validation handler.
 * @param {Object} studentRecord
 * @param {string} submittedCurriculumId
 * @param {string} sourceMode - 'IMAGE_UPLOAD' | 'MOBILE_CAMERA' | 'LENS_PASTE'
 * @param {string} base64OrText - Base64 JPEG/PNG (Mode A) or pasted text (Mode B)
 * @param {string} mimeType - e.g., 'image/jpeg' (Mode A only)
 * @param {Array<Object>} encodedEntries - Student self-encoded grade rows
 * @param {string} actorEmail
 */
function processOcrAndCrossValidate(studentRecord, submittedCurriculumId, sourceMode,
                                    base64OrText, mimeType, encodedEntries, actorEmail) {
  if (submittedCurriculumId !== studentRecord.curriculum_version) {
    throw new Error('HTTP_403: Curriculum version mismatch.');
  }
  const tabs = getCurriculumTabs_(studentRecord.curriculum_version);
  const catalog = loadCatalogMap_(tabs.catalogTab);
  const batchId = 'OCR-' + Utilities.getUuid().slice(0, 10).toUpperCase();
  const tempFolderId = PropertiesService.getScriptProperties()
    .getProperty(APP_CONFIG.PROPS.TEMP_OCR_FOLDER_ID);
 
  let tempDocId = null;
  let tempDeleted = false;
  let deletedAt = '';
  let imageHash = '';
  let rawOcrText = '';
 
  try {
    if (sourceMode === 'LENS_PASTE') {
      rawOcrText = String(base64OrText || '').trim();
      imageHash = computeSha256Hex_(Utilities.newBlob(rawOcrText, 'text/plain').getBytes());
      tempDeleted = true; // No Drive file created
    } else {
      const cleanB64 = String(base64OrText || '').replace(/^data:[^;]+;base64,/, '');
      const rawBytes = Utilities.base64Decode(cleanB64);
      if (rawBytes.length > APP_CONFIG.MAX_OCR_IMAGE_BYTES) {
        throw new Error('HTTP_413: Uploaded image exceeds 5 MB limit.');
      }
      imageHash = computeSha256Hex_(rawBytes);
      const ext = mimeType === 'image/png' ? 'png' : 'jpg';
      const blob = Utilities.newBlob(rawBytes, mimeType || 'image/jpeg',
                                     'tmp_' + batchId + '.' + ext);
 
      // Drive API v3 OCR conversion into temporary Google Doc inside 02_TEMP_OCR_INBOX
      const resource = {
        name: 'tmp_ocr_' + batchId,
        mimeType: 'application/vnd.google-apps.document',
        parents: tempFolderId ? [tempFolderId] : []
      };
      const converted = Drive.Files.create(resource, blob, {
        ocrLanguage: 'en',
        fields: 'id,name'
      });
      tempDocId = converted.id;
      rawOcrText = DocumentApp.openById(tempDocId).getBody().getText();
    }
  } finally {
    // CRITICAL: Permanently delete temp Google Doc (bypasses 30-day Trash quota!)
    if (tempDocId) {
      try {
        Drive.Files['delete'](tempDocId);
        tempDeleted = true;
        deletedAt = new Date().toISOString();
      } catch (delErr) {
        Logger.log('WARN: Failed to hard-delete temp OCR doc ' + tempDocId + ': ' + delErr.message);
      }
    }
  }
 
  // Hygiene & structured parsing
  const sanitized = sanitizeOcrText_(rawOcrText);
  const identity = verifyOcrHeaderIdentity_(sanitized, studentRecord);
  const ocrParsed = parseOcrTranscriptLines_(sanitized, catalog, studentRecord.curriculum_version);
  const diff = crossValidateEncodedVsOcr_(encodedEntries || [], ocrParsed, catalog);
 
  // Determine batch status
  let batchStatus = 'VALIDATED';
  if (!identity.idMatched && !identity.surnameMatched) {
    batchStatus = 'IDENTITY_MISMATCH';
  } else if (ocrParsed.length === 0) {
    batchStatus = 'UNREADABLE';
  } else if (diff.mismatchCount > 0 || diff.missingInOcr > 0 || diff.extraInOcr > 0) {
    batchStatus = 'MISMATCH_FOUND';
  }
 
  // Write compact staging rows (48h TTL)
  const master = getMasterSpreadsheet_();
  const stageSh = master.getSheetByName(APP_CONFIG.TABS.OCR_STAGING);
  const nowIso = new Date().toISOString();
  const stageRows = diff.items.map(function (it, i) {
    return [
      batchId + '-' + (i + 1), batchId, studentRecord.student_id,
      studentRecord.curriculum_version, it.term_code || '', it.course_code,
      it.encoded_grade || '', it.ocr_extracted_grade || '', it.match_status,
      it.field_confidence || 'MED', 'PENDING', nowIso
    ];
  });
  if (stageRows.length > 0) {
    stageSh.getRange(stageSh.getLastRow() + 1, 1, stageRows.length, stageRows[0].length)
           .setValues(stageRows);
  }
 
  // Write permanent compact digest audit row (NO image bytes!)
  const digestJson = JSON.stringify({
    identity: identity,
    parsedCount: ocrParsed.length,
    sampleCodes: ocrParsed.slice(0, 15).map(function (r) {
      return r.course_code + ':' + r.raw_grade_value;
    })
  }).slice(0, APP_CONFIG.MAX_OCR_DIGEST_CHARS);
 
  master.getSheetByName(APP_CONFIG.TABS.OCR_LOG).appendRow([
    batchId, studentRecord.student_id, studentRecord.curriculum_version,
    sourceMode, imageHash, tempDeleted, deletedAt,
    (encodedEntries || []).length, ocrParsed.length,
    diff.exactMatchCount, diff.mismatchCount,
    digestJson, batchStatus, nowIso
  ]);
 
  logAuditSafe_(actorEmail, APP_CONFIG.ROLES.STUDENT, 'OCR_BATCH', 'OCR_VALIDATION_LOG',
                batchId, { mode: sourceMode, status: batchStatus, tempDeleted: tempDeleted });
 
  return {
    ocrBatchId: batchId,
    batchStatus: batchStatus,
    identityCheck: identity,
    tempDriveFileDeleted: tempDeleted,
    summary: {
      encodedCount: (encodedEntries || []).length,
      ocrCount: ocrParsed.length,
      exactMatchCount: diff.exactMatchCount,
      mismatchCount: diff.mismatchCount,
      missingInOcr: diff.missingInOcr,
      extraInOcr: diff.extraInOcr
    },
    diffs: diff.items
  };
}
 
function computeSha256Hex_(bytes) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  return digest.map(function (b) {
    return ('0' + (b & 0xFF).toString(16)).slice(-2);
  }).join('');
}
 
function sanitizeOcrText_(text) {
  return String(text || '').normalize('NFKC')
    .replace(/\u0392/g, 'B')   // Greek Beta -> B
    .replace(/\u0399/g, 'I')   // Greek Iota -> I
    .replace(/\u039F/g, 'O')   // Greek Omicron -> O
    .replace(/\r/g, '\n');
}
 
function verifyOcrHeaderIdentity_(text, studentRecord) {
  const idDigits = String(studentRecord.student_id || '').replace(/\D/g, '');
  const textDigits = text.replace(/\D/g, '');
  const idMatched = idDigits.length >= 4 && textDigits.indexOf(idDigits) !== -1;
 
  const surname = String(studentRecord.surname || '').trim().toUpperCase();
  const surnameMatched = surname.length >= 2 &&
    text.toUpperCase().indexOf(surname) !== -1;
 
  return { idMatched: idMatched, surnameMatched: surnameMatched };
}
 
function parseOcrTranscriptLines_(sanitizedText, catalogMap, curriculumId) {
  const lines = sanitizedText.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
  const parsed = [];
  const seen = new Set();
 
  let currentAY = APP_CONFIG.SHARD_DEFAULT_COHORT;
  let currentSem = 1;
 
  lines.forEach(function (line) {
    // Detect term header lines (e.g., "AY 2024-2025 1st Semester")
    const ayMatch = line.match(/(?:AY\s*)?(20\d{2})\s*[-–]\s*(20\d{2})/i);
    if (ayMatch) currentAY = ayMatch[1] + '-' + ayMatch[2];
    if (/\b2nd\s*sem|\bsecond\s*sem/i.test(line)) currentSem = 2;
    else if (/\b1st\s*sem|\bfirst\s*sem/i.test(line)) currentSem = 1;
 
    const codeMatch = line.match(OCR_CODE_REGEX_);
    const gradeMatch = line.match(OCR_GRADE_REGEX_);
    if (!codeMatch || !gradeMatch) return;
 
    let rawCode = codeMatch[1].toUpperCase().replace(/\s+/g, ' ').trim();
    // OCR digit/letter typo fixes matching known PDF anomalies
    rawCode = rawCode.replace(/^PEE(\d)/, 'PE$1')
                     .replace(/^CHEM1048$/, 'CHEM104B');
 
    // Normalize spacing to match catalog key (Old has space; New has no space)
    const canonical = findCatalogCanonicalCode_(rawCode, catalogMap);
    if (!canonical) return;
 
    const termCode = currentAY + '-S' + currentSem;
    const dedupeKey = termCode + '|' + canonical;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
 
    parsed.push({
      term_code: termCode,
      academic_year: currentAY,
      term_num: currentSem,
      course_code: canonical,
      raw_grade_value: gradeMatch[1].toUpperCase(),
      confidence: 'HIGH'
    });
  });
 
  return parsed;
}
 
function findCatalogCanonicalCode_(rawCode, catalogMap) {
  if (catalogMap.has(rawCode)) return rawCode;
  const compact = rawCode.replace(/\s+/g, '');
  if (catalogMap.has(compact)) return compact;
  for (const key of catalogMap.keys()) {
    if (key.replace(/\s+/g, '').toUpperCase() === compact) return key;
  }
  const def = resolveCourseByCodeOrPattern_(catalogMap, compact);
  return def ? compact : null;
}
 
function crossValidateEncodedVsOcr_(encodedEntries, ocrParsed, catalogMap) {
  const encMap = new Map();
  encodedEntries.forEach(function (e) {
    const canon = findCatalogCanonicalCode_(String(e.course_code).toUpperCase(), catalogMap) ||
                  String(e.course_code).toUpperCase();
    encMap.set(canon, {
      term_code: e.term_code,
      academic_year: e.academic_year,
      term_num: e.term_num,
      course_code: canon,
      raw_grade_value: normalizeGradeToken_(e.raw_grade_value),
      attempt_no: e.attempt_no || 1
    });
  });
 
  const ocrMap = new Map();
  ocrParsed.forEach(function (o) {
    ocrMap.set(o.course_code, {
      term_code: o.term_code,
      course_code: o.course_code,
      raw_grade_value: normalizeGradeToken_(o.raw_grade_value),
      confidence: o.confidence
    });
  });
 
  const items = [];
  let exactMatchCount = 0, mismatchCount = 0, missingInOcr = 0, extraInOcr = 0;
 
  encMap.forEach(function (enc, code) {
    if (!ocrMap.has(code)) {
      missingInOcr++;
      items.push({
        term_code: enc.term_code, course_code: code,
        encoded_grade: enc.raw_grade_value, ocr_extracted_grade: '',
        match_status: 'MISSING_IN_OCR', field_confidence: 'LOW'
      });
    } else {
      const o = ocrMap.get(code);
      if (enc.raw_grade_value === o.raw_grade_value) {
        exactMatchCount++;
        items.push({
          term_code: enc.term_code, course_code: code,
          encoded_grade: enc.raw_grade_value, ocr_extracted_grade: o.raw_grade_value,
          match_status: 'MATCH', field_confidence: o.confidence
        });
      } else {
        mismatchCount++;
        items.push({
          term_code: enc.term_code, course_code: code,
          encoded_grade: enc.raw_grade_value, ocr_extracted_grade: o.raw_grade_value,
          match_status: 'GRADE_MISMATCH', field_confidence: o.confidence
        });
      }
    }
  });
 
  ocrMap.forEach(function (o, code) {
    if (!encMap.has(code)) {
      extraInOcr++;
      items.push({
        term_code: o.term_code, course_code: code,
        encoded_grade: '', ocr_extracted_grade: o.raw_grade_value,
        match_status: 'EXTRA_IN_OCR', field_confidence: o.confidence
      });
    }
  });
 
  return {
    items: items, exactMatchCount: exactMatchCount,
    mismatchCount: mismatchCount, missingInOcr: missingInOcr, extraInOcr: extraInOcr
  };
}
 
function normalizeGradeToken_(val) {
  const s = String(val || '').trim().toUpperCase();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s).toFixed(2);
  return s;
}
 
/**
 * Commits an OCR-validated batch after verifying zero unresolved discrepancies
 * (or accepting an explicit manual review escalation).
 */
function commitValidatedBatch_(studentRecord, ocrBatchId, action, entries, auth) {
  const master = getMasterSpreadsheet_();
  const logSh = master.getSheetByName(APP_CONFIG.TABS.OCR_LOG);
  const logs = rowsToObjects_(logSh);
  const batch = logs.find(function (l) {
    return String(l.ocr_batch_id) === String(ocrBatchId) &&
           String(l.student_id) === String(studentRecord.student_id);
  });
  if (!batch) throw new Error('HTTP_404: OCR batch not found.');
 
  if (action === 'ESCALATE_REVIEW') {
    logSh.getRange(batch._rowIndex, 13).setValue('ESCALATED_MANUAL_REVIEW');
    const pendingEntries = entries.map(function (e) {
      return Object.assign({}, e, {
        validation_status: 'PENDING_REVIEW', ocr_batch_id: ocrBatchId
      });
    });
    writeValidatedGrades_(studentRecord, studentRecord.curriculum_version,
                          pendingEntries, auth.email, auth.role);
    logAudit_(auth.email, auth.role, 'OCR_ESCALATED', 'OCR_VALIDATION_LOG', ocrBatchId, {});
    return { status: 'ESCALATED_MANUAL_REVIEW', studentId: studentRecord.student_id };
  }
 
  if (action !== 'CONFIRM_MATCH' && action !== 'ACCEPT_OCR') {
    throw new Error('HTTP_400: Unknown confirmation action: ' + action);
  }
  if (action === 'CONFIRM_MATCH' && String(batch.batch_status) !== 'VALIDATED') {
    throw new Error('HTTP_409: Batch has mismatches. Resolve, re-upload, or escalate.');
  }
 
  // Stamp ocr_batch_id & VALIDATED status before writing strictly to curriculum tab
  const cleanEntries = entries.map(function (e) {
    return Object.assign({}, e, {
      validation_status: 'VALIDATED', ocr_batch_id: ocrBatchId
    });
  });
 
  const writeRes = writeValidatedGrades_(
    studentRecord, studentRecord.curriculum_version, cleanEntries, auth.email, auth.role
  );
  logSh.getRange(batch._rowIndex, 13).setValue('COMMITTED');
 
  const evalRes = evaluateFullStudentStatus(studentRecord, auth.email);
  return { status: 'COMMITTED', writeResult: writeRes, evaluation: evalRes };
}

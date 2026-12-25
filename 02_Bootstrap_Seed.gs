/**
 * 02_Bootstrap_Seed.gs
 * One-click installer creating the Drive folder tree, PSYCH_ADVISING_MASTER workbook,
 * all 14 master tabs, initial cohort shards, exact schemas, validations, protection,
 * full KLD curriculum seed data (51 Old + 46 New courses), prerequisites, aliases,
 * and scheduled daily maintenance triggers.
 *
 * Execute initializeSystem() ONCE after all fourteen files are saved.
 * Re-running is idempotent: skips existing tabs/rows if MASTER_SPREADSHEET_ID is set.
 */
 
const SHEET_SCHEMAS = Object.freeze({
  CONFIG: [
    'config_key', 'config_value', 'value_type', 'description', 'updated_by', 'updated_at'
  ],
  RBAC_USERS: [
    'email', 'role', 'employee_or_student_id', 'full_name',
    'assigned_section_or_cohort', 'is_active', 'granted_by', 'granted_at', 'notes'
  ],
  STUDENTS: [
    'student_id', 'email', 'surname', 'first_name', 'middle_name',
    'curriculum_version', 'curriculum_locked', 'entry_academic_year',
    'current_year_level', 'current_semester', 'adviser_email',
    'onboarding_status', 'shard_file_id', 'latest_gwa', 'gwa_rule_status',
    'critical_course_status', 'petition_flag_active', 'active_petition_count',
    'senior_standing_met', 'last_validated_at', 'updated_at'
  ],
  CURRICULUM_OLD_2023: [
    'curriculum_id', 'course_code', 'course_title', 'normalized_title',
    'year_level', 'semester', 'lec_units', 'lab_units', 'total_units',
    'lec_contact_hrs', 'lab_contact_hrs', 'raw_prereq_text', 'course_category',
    'is_psychology_course', 'is_fundamental', 'is_board_course', 'is_elective',
    'has_lec_lab_pair', 'pair_group_id', 'active_flag'
  ],
  CURRICULUM_NEW_2025: [
    'curriculum_id', 'course_code', 'course_title', 'normalized_title',
    'year_level', 'semester', 'lec_units', 'lab_units', 'total_units',
    'lec_contact_hrs', 'lab_contact_hrs', 'raw_prereq_text', 'course_category',
    'is_psychology_course', 'is_fundamental', 'is_board_course', 'is_elective',
    'is_merged_lec_lab', 'has_lec_lab_pair', 'pair_group_id',
    'code_pattern_regex', 'active_flag'
  ],
  GRADES_OLD_2023: [
    'grade_record_key', 'student_id', 'curriculum_id', 'term_code', 'academic_year',
    'term_num', 'course_code', 'course_title_snapshot', 'units_snapshot', 'attempt_no',
    'raw_grade_value', 'numeric_grade', 'status_code', 'is_passed', 'validation_status',
    'ocr_batch_id', 'encoded_by', 'validated_at', 'locked_flag'
  ],
  GRADES_NEW_2025: [
    'grade_record_key', 'student_id', 'curriculum_id', 'term_code', 'academic_year',
    'term_num', 'course_code', 'course_title_snapshot', 'units_snapshot', 'attempt_no',
    'raw_grade_value', 'numeric_grade', 'status_code', 'is_passed', 'validation_status',
    'ocr_batch_id', 'encoded_by', 'validated_at', 'locked_flag'
  ],
  PREREQUISITES: [
    'prereq_rule_id', 'curriculum_id', 'target_course_code', 'rule_group',
    'rule_type', 'required_course_code', 'min_grade_note', 'notes'
  ],
  CURRICULUM_ALIASES: [
    'alias_id', 'old_course_code', 'old_normalized_pattern', 'new_course_code',
    'match_type', 'approved_by', 'effective_date'
  ],
  PETITIONS: [
    'petition_id', 'student_id', 'old_curriculum_id', 'old_course_code',
    'old_course_title', 'old_course_units', 'failed_grade_record_key',
    'reason_code', 'best_candidate_new_code', 'similarity_score', 'status',
    'resolution_type', 'resolved_target_course_code', 'approved_by',
    'approval_doc_ref', 'flagged_at', 'cleared_at', 'notes'
  ],
  STUDY_PLANS: [
    'plan_id', 'student_id', 'curriculum_id', 'plan_version', 'is_active',
    'generated_at', 'gwa_at_generation', 'gwa_status', 'critical_status',
    'petition_flag_snapshot', 'total_planned_units', 'projected_graduation_term',
    'is_extended_plan', 'extension_years_added', 'planner_status'
  ],
  STUDY_PLAN_ITEMS: [
    'plan_item_id', 'plan_id', 'student_id', 'target_year_level', 'target_semester',
    'term_label', 'planned_course_code', 'source_failed_code', 'course_title',
    'units', 'is_overload_slot', 'overload_units_in_term', 'requires_petition',
    'petition_id', 'slot_type', 'is_extension_term',
    'template_curriculum_id', 'template_order', 'lec_units', 'lab_units',
    'lec_contact_hrs', 'lab_contact_hrs', 'raw_prereq_text'
  ],
  OCR_VALIDATION_LOG: [
    'ocr_batch_id', 'student_id', 'curriculum_id', 'source_mode', 'image_sha256',
    'temp_drive_file_deleted', 'deleted_at', 'total_encoded_rows', 'total_ocr_rows',
    'exact_match_count', 'mismatch_count', 'ocr_raw_digest_json', 'batch_status',
    'submitted_at'
  ],
  OCR_STAGING: [
    'staging_id', 'ocr_batch_id', 'student_id', 'curriculum_id', 'term_code',
    'course_code', 'encoded_grade', 'ocr_extracted_grade', 'match_status',
    'field_confidence', 'student_action', 'created_at'
  ],
  AUDIT_LOG: [
    'audit_id', 'timestamp', 'actor_email', 'actor_role', 'action_type',
    'target_entity', 'target_id', 'details_json'
  ],
  PROSPECTUS_OLD_2023: [
    'student_id', 'course_code', 'course_title', 'year_level', 'semester',
    'total_units', 'attempts', 'latest_grade', 'course_status',
    'prereq_status', 'petition_status', 'remarks'
  ],
  PROSPECTUS_NEW_2025: [
    'student_id', 'course_code', 'course_title', 'year_level', 'semester',
    'total_units', 'attempts', 'latest_grade', 'course_status',
    'prereq_status', 'petition_status', 'remarks'
  ]
});
 
/**
 * Main one-click bootstrap entrypoint. Run manually once by SYS_ADMIN.
 */
function initializeSystem() {
  // Fail before creating folders or Sheets when an asset/module is incomplete.
  if (typeof getEmbeddedCurriculumReport_ !== 'function') {
    throw new Error('PROJECT_MODULE_MISSING: save 17_CurriculumAssetStore.gs before initialization.');
  }
  getEmbeddedCurriculumReport_();
  const props = PropertiesService.getScriptProperties();
  const adminEmail = (Session.getEffectiveUser().getEmail() || 'sysadmin@kld.edu.ph').toLowerCase();
  const nowIso = new Date().toISOString();
 
  // 1. Create folder hierarchy
  const rootFolder = getOrCreateFolder_(DriveApp.getRootFolder(), APP_CONFIG.SYSTEM_ROOT_FOLDER);
  const fMaster  = getOrCreateFolder_(rootFolder, '00_MASTER');
  const fShards  = getOrCreateFolder_(rootFolder, '01_COHORT_SHARDS');
  const fTempOcr = getOrCreateFolder_(rootFolder, '02_TEMP_OCR_INBOX');
  const fBackups = getOrCreateFolder_(rootFolder, '03_BACKUPS');
  const fMemos   = getOrCreateFolder_(rootFolder, '04_MEMOS');
 
  props.setProperties({
    [APP_CONFIG.PROPS.ROOT_FOLDER_ID]: rootFolder.getId(),
    [APP_CONFIG.PROPS.SHARDS_FOLDER_ID]: fShards.getId(),
    [APP_CONFIG.PROPS.TEMP_OCR_FOLDER_ID]: fTempOcr.getId(),
    [APP_CONFIG.PROPS.BACKUPS_FOLDER_ID]: fBackups.getId(),
    [APP_CONFIG.PROPS.MEMOS_FOLDER_ID]: fMemos.getId()
  });
 
  // 2. Create or open Master Workbook
  let masterId = props.getProperty(APP_CONFIG.PROPS.MASTER_SHEET_ID);
  let master;
  if (masterId) {
    master = SpreadsheetApp.openById(masterId);
  } else {
    master = SpreadsheetApp.create(APP_CONFIG.MASTER_BOOK_NAME);
    masterId = master.getId();
    DriveApp.getFileById(masterId).moveTo(fMaster);
    props.setProperty(APP_CONFIG.PROPS.MASTER_SHEET_ID, masterId);
  }
 
  // 3. Provision all 14 Master tabs with exact Row 1 headers & styling
  const masterTabs = [
    'CONFIG', 'RBAC_USERS', 'STUDENTS',
    'CURRICULUM_OLD_2023', 'CURRICULUM_NEW_2025',
    'PREREQUISITES', 'CURRICULUM_ALIASES', 'PETITIONS',
    'STUDY_PLANS', 'OCR_VALIDATION_LOG', 'OCR_STAGING',
    'AUDIT_LOG', 'PROSPECTUS_OLD_2023', 'PROSPECTUS_NEW_2025'
  ];
  masterTabs.forEach(function (tabName) {
    ensureSheetWithSchema_(master, tabName, SHEET_SCHEMAS[tabName]);
  });
 
  // Remove default empty "Sheet1" if present
  const defSheet = master.getSheetByName('Sheet1');
  if (defSheet && master.getSheets().length > 1) master.deleteSheet(defSheet);
 
  // 4. Seed CONFIG, RBAC_USERS (installer as SYS_ADMIN), Curricula, Prereqs, Aliases
  seedConfigTab_(master, adminEmail, nowIso);
  seedInitialRbac_(master, adminEmail, nowIso);
  seedOldCurriculum_(master);
  seedNewCurriculum_(master);
  seedPrerequisites_(master);
  seedAliases_(master, adminEmail, nowIso);
  applyMasterValidations_(master);
 
  // 5. Create initial Cohort Shards for Old & New cohorts
  const shardOld = createCohortShard_('AY2023-2024');
  const shardNew = createCohortShard_('AY2025-2026');
 
  // 6. Install daily maintenance triggers (idempotent)
  installMaintenanceTriggers_();
  clearSystemCaches_();
 
  const summary = {
    status: 'INITIALIZED',
    masterSpreadsheetId: masterId,
    masterUrl: master.getUrl(),
    shardAY2023_2024: shardOld.getId(),
    shardAY2025_2026: shardNew.getId(),
    tempOcrFolderId: fTempOcr.getId(),
    installedBy: adminEmail,
    timestamp: nowIso
  };
  Logger.log(JSON.stringify(summary, null, 2));
  return summary;
}
 
function getOrCreateFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
 
function ensureSheetWithSchema_(ss, tabName, headers) {
  let sh = ss.getSheetByName(tabName);
  if (!sh) sh = ss.insertSheet(tabName);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    const hdr = sh.getRange(1, 1, 1, headers.length);
    hdr.setBackground('#1B365D')
       .setFontColor('#FFFFFF')
       .setFontWeight('bold')
       .setFontFamily('Arial')
       .setFontSize(9)
       .setWrap(true);
    sh.setFrozenRows(1);
    sh.setColumnWidths(1, headers.length, 135);
    // Keep ID/code/term columns as plain text (@) to preserve leading zeros
    sh.getRange(2, 1, Math.min(1000, sh.getMaxRows()-1), Math.min(4, headers.length))
      .setNumberFormat('@');
  }
  const existingHeaders = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  existingHeaders.forEach(function (h, i) {
    if (headers[i] !== h) throw new Error('SCHEMA_CONFLICT: ' + tabName);
  });
  if (existingHeaders.length < headers.length) {
    sh.getRange(1, existingHeaders.length + 1, 1,
      headers.length - existingHeaders.length)
      .setValues([headers.slice(existingHeaders.length)]);
  }
  return sh;
}
 
function seedConfigTab_(ss, actor, nowIso) {
  const sh = ss.getSheetByName('CONFIG');
  if (sh.getLastRow() > 1) return;
  const routingJson = JSON.stringify(APP_CONFIG.CURRICULUM_TABS);
  const rows = [
    ['ALLOWED_DOMAIN', 'kld.edu.ph', 'STRING', 'Institutional Google Workspace domain', actor, nowIso],
    ['GWA_THRESHOLD', 2.25, 'NUMBER', 'Minimum GWA threshold (PH scale)', actor, nowIso],
    ['GWA_DIRECTION', 'LOWER_IS_BETTER', 'STRING', 'LOWER_IS_BETTER or HIGHER_IS_BETTER', actor, nowIso],
    ['MIN_PASSING_GRADE', 3.00, 'NUMBER', 'Minimum numeric passing grade', actor, nowIso],
    ['FAILING_GRADE', 5.00, 'NUMBER', 'Standard failing numeric grade', actor, nowIso],
    ['EXCLUDE_NSTP_FROM_GWA', true, 'BOOLEAN', 'Exclude NSTP units from GWA', actor, nowIso],
    ['EXCLUDE_PE_FROM_GWA', false, 'BOOLEAN', 'Exclude PATHFit/PE units from GWA', actor, nowIso],
    ['GWA_RETAKE_POLICY', 'ALL_ATTEMPTS', 'STRING', 'ALL_ATTEMPTS|LATEST_ONLY|BEST_ATTEMPT', actor, nowIso],
    ['TRANSITION_PREREQ_MODE', 'STRICT_NEW', 'STRING', 'STRICT_NEW|OLD_PREREQ_RULES', actor, nowIso],
    ['OCR_FUZZY_MATCH_AUTO', 0.85, 'NUMBER', 'Auto-equivalence Levenshtein floor', actor, nowIso],
    ['OCR_FUZZY_MATCH_REVIEW', 0.70, 'NUMBER', 'Ambiguous review Levenshtein floor', actor, nowIso],
    ['OCR_PROVIDER', 'DRIVE_OCR_V3', 'STRING', 'DRIVE_OCR_V3 or CLOUD_VISION_REST', actor, nowIso],
    ['IMAGE_RETENTION_POLICY', 'DISCARD_AFTER_OCR', 'STRING', 'Delete source after OCR', actor, nowIso],
    ['MAX_OVERLOAD_YEAR_4', 6, 'NUMBER', 'Max overload units in 4th year+', actor, nowIso],
    ['MAX_EXTENSION_YEARS', 3, 'NUMBER', 'Max auto extension years beyond Y4', actor, nowIso],
    ['CURRICULUM_ROUTING_JSON', routingJson, 'JSON', 'Strict curriculum tab map', actor, nowIso]
  ];
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
 
function seedInitialRbac_(ss, adminEmail, nowIso) {
  const sh = ss.getSheetByName('RBAC_USERS');
  if (sh.getLastRow() > 1) return;
  const rows = [
    [adminEmail, 'SYS_ADMIN', 'EMP-0001', 'System Administrator', 'ALL', true, adminEmail, nowIso, 'Installer seed']
  ];
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
 
function applyMasterValidations_(ss) {
  const stSh = ss.getSheetByName('STUDENTS');
  const cvRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['OLD_AY2023_2024', 'NEW_AY2025_2026'], true)
    .setAllowInvalid(false).build();
  stSh.getRange('F2:F2000').setDataValidation(cvRule);
 
  const rbacSh = ss.getSheetByName('RBAC_USERS');
  const roleRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['STUDENT','INSTRUCTOR','PROGRAM_CHAIR','ASSOCIATE_DEAN','DEAN','SYS_ADMIN'], true)
    .setAllowInvalid(false).build();
  rbacSh.getRange('B2:B500').setDataValidation(roleRule);
}
 
/**
 * Seeds ALL 51 courses from IBS Old Curriculum AY2023-2024 (133 total units).
 * Preserve printed titles and numeric cells; normalize matching/rules separately.
 */
function seedOldCurriculum_(ss) {
  const sh = ss.getSheetByName(APP_CONFIG.TABS.CURRICULUM_OLD);
  if (sh.getLastRow() > 1) return;
  // Values below preserve the reviewed PDF, including printed anomalies.
  const raw = [
    ["GEC 1000","Understanding the Self",1,1,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["GEC 5000","Mathematics in Modern World",1,1,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["GEC 4000","Purposive Communication",1,1,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["GEC 8000","Science, Technology and Society",1,1,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["GEE 1000","Living in the IT Era",1,1,3,0,3,0,"","GEE",false,false,false,false,false,""],
    ["PE 1101","Physical Activities Toward Heath and Fitness: (PATHFit 1) Movement Competency Training",1,1,2,0,2,0,"","PE",false,false,false,false,false,""],
    ["GEC 7000","Readings in the Philippine History",1,2,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["GEC 2000","Ethics",1,2,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["GEC 3000","Art Appreciation",1,2,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["PSY 0101","Introduction to Psychology",1,2,3,0,3,0,"","PSY_BASIC",true,true,false,false,false,""],
    ["NS 0600","Neuro- Anatomy (Lec)",1,2,3,0,3,0,"","NS",false,false,false,false,true,"OLD_NEURO"],
    ["NS 0600L","Neuro-Anatomy (Lab)",1,2,0,1,0,3,"","NS",false,false,false,false,true,"OLD_NEURO"],
    ["PE 1202","Physical Activities Toward Heath and Fitness: (PATHFit 2) Exercise-based Fitness Activities",1,2,2,0,2,0,"","PE",false,false,false,false,false,""],
    ["PSY 3101","Physiological/Biological Psychology",2,1,3,0,3,0,"","PSY_MAJOR",true,false,false,false,false,""],
    ["PSY 1200","Psychological Statistics (Lec)",2,1,3,0,3,0,"","PSY_BASIC",true,true,false,false,true,"OLD_STAT"],
    ["PSY 1200L","Psychological Statistics(Lab)",2,1,0,2,0,6,"","PSY_BASIC",true,true,false,false,true,"OLD_STAT"],
    ["PSY 2201","Developmental Psychology",2,1,3,0,3,0,"","PSY_MAJOR",true,false,true,false,false,""],
    ["GEE 2000","Entrepreneurial Mind",2,1,3,0,3,0,"","GEE",false,false,false,false,false,""],
    ["GEC 6000","The Contemporary World",2,1,3,0,3,0,"","GEC",false,false,false,false,false,""],
    ["PE 2103","Physical Activities Toward Heath and Fitness: (PATHFit 3) Dance and Recreation Activities",2,1,2,0,2,0,"","PE",false,false,false,false,false,""],
    ["NSTP 1101","NSTP 1",2,1,3,0,3,0,"","NSTP",false,false,false,false,false,""],
    ["PSY 2101","Theories of Personality",2,2,3,0,3,0,"PSY 0101","PSY_MAJOR",true,false,false,false,false,""],
    ["PSY 2200","Experimental Psychology (Lec)",2,2,3,0,3,0,"PSY 1200/L","PSY_MAJOR",true,false,false,false,true,"OLD_EXPT"],
    ["PSY 2200L","Experimental Psychology (Lab)",2,2,0,2,0,6,"PSY 1200/L","PSY_MAJOR",true,false,false,false,true,"OLD_EXPT"],
    ["PSY 2203","Cognitive Psychology",2,2,3,0,3,0,"PSY 3101","PSY_MAJOR",true,false,false,false,false,""],
    ["NS 0700","Organic Chemistry (Lec)",2,2,3,0,3,0,"","NS",false,false,false,false,true,"OLD_ORGCHEM"],
    ["NS 0700L","Organic Chemistry Lab)",2,2,0,1,0,3,"","NS",false,false,false,false,true,"OLD_ORGCHEM"],
    ["PE 2204","Physical Activities Toward Heath and Fitness: (PATHFit 4) Sports",2,2,2,0,2,0,"","PE",false,false,false,false,false,""],
    ["NSTP 1202","NSTP 2",2,2,3,0,3,0,"NSTP 1","NSTP",false,false,false,false,false,""],
    ["PSY 2202","Abnormal Psychology",3,1,3,0,3,0,"PSY 2101","PSY_MAJOR",true,false,true,false,false,""],
    ["PSY 3102","Field Methods in Psychology (Lec)",3,1,3,0,3,0,"PSY 2200/L","PSY_MAJOR",true,false,false,false,true,"OLD_FIELD"],
    ["PSY 3102L","Field Methods in Psychology (Lab)",3,1,0,2,0,6,"PSY 2200/L","PSY_MAJOR",true,false,false,false,true,"OLD_FIELD"],
    ["PSY 3202","Social Psychology",3,1,3,0,3,0,"PSY 2200/L","PSY_MAJOR",true,false,false,false,false,""],
    ["NS 0200","Biochemistry (Lec)",3,1,3,0,3,0,"NS 0700/L","NS",false,false,false,false,true,"OLD_BIOCHEM"],
    ["NS 0200L","Biochemistry (Lab)",3,1,0,1,0,3,"NS 0700/L","NS",false,false,false,false,true,"OLD_BIOCHEM"],
    ["PSY 3103","Psychological Assessment (Lec)",3,2,3,0,3,0,"PSY 2101","PSY_MAJOR",true,false,true,false,true,"OLD_ASSESS"],
    ["PSY 3104","Psychological Assessment (Lab)",3,2,3,0,3,0,"PSY 2101","PSY_MAJOR",true,false,true,false,true,"OLD_ASSESS"],
    ["PSY 3201","Industrial/Organizational Psychology",3,2,0,2,0,6,"","PSY_MAJOR",true,false,true,false,false,""],
    ["PSY 4102","Sikolohiyang Filipino",3,2,3,0,3,0,"","PSY_MAJOR",true,false,false,false,false,""],
    ["NS 0800","Genetics (Lec)",3,2,3,0,3,0,"","NS",false,false,false,false,true,"OLD_GENETICS"],
    ["NS 0800L","Genetics (Lab)",3,2,0,1,0,3,"","NS",false,false,false,false,true,"OLD_GENETICS"],
    ["PSY 3200","Research in Psychology I",4,1,3,0,3,0,"PSY 2200/L","PSY_MAJOR",true,false,false,false,false,""],
    ["PSY 4101","Clinical Psychology",4,1,3,0,3,0,"PSY 2202","PSY_MAJOR",true,false,false,false,false,""],
    ["RZL 1000","Kursong Rizal",4,1,3,0,3,0,"","RZL",false,false,false,false,false,""],
    ["GEE 5000","People and the Earth's Ecosystem",4,1,3,0,3,0,"","GEE",false,false,false,false,false,""],
    ["PSY 4104","Educational Psychology",4,1,3,0,3,0,"","PSY_MAJOR",true,false,false,false,false,""],
    ["NS 0900","Biophysics (Lec)",4,1,3,0,3,0,"","NS",false,false,false,false,true,"OLD_BIOPHYS"],
    ["NS 0900L","Biophysics (Lab)",4,1,0,1,0,3,"","NS",false,false,false,false,true,"OLD_BIOPHYS"],
    ["PSY 4100","Research in Psychology II",4,2,3,0,3,0,"PSY 3200","PSY_MAJOR",true,false,false,false,false,""],
    ["PSYE 4200","Practicum in Psychology (400 hrs)",4,2,3,0,3,0,"","PSY_ELECTIVE",true,false,false,true,false,""],
    ["PSYE 4300","Integrative Studies in Psychology",4,2,1,0,1,0,"","PSY_ELECTIVE",true,false,false,true,false,""]
  ];
 
  const rows = raw.map(function (c, i) {
    const r = i + 2;
    return [
      APP_CONFIG.CURRICULUM_IDS.OLD, c[0], c[1], normalizeCourseTitle_(c[1]),
      c[2], c[3], c[4], c[5], '=G' + r + '+H' + r, c[6], c[7], c[8],
      c[9], c[10], c[11], c[12], c[13], c[14], c[15], true
    ];
  });
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
 
/**
 * Seeds ALL 46 courses from IBS New Curriculum AY2025-2026 (136 total units).
 * Keep printed PEE001/PEE002 text; PREREQUISITES uses canonical PE001/PE002.
 */
function seedNewCurriculum_(ss) {
  const sh = ss.getSheetByName(APP_CONFIG.TABS.CURRICULUM_NEW);
  if (sh.getLastRow() > 1) return;
  // Values below preserve the reviewed PDF, including printed anomalies.
  const raw = [
    ["GEC003","Mathematics in the Modern World",1,1,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEC004","Purposive Communication",1,1,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEC006","Science, Technology, and Society",1,1,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEC008","Understanding the Self",1,1,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEE005","Gender and Society",1,1,3,0,3,0,"","GEE",false,false,false,false,false,false,"",""],
    ["PE001","Physical Activities Toward Health and Fitness 1 (PATHFit 1): Movement Competency Training",1,1,2,0,2,0,"","PE",false,false,false,false,false,false,"",""],
    ["NSTP001C/R","National Service Training Program 1 (CWTS 1 / ROTC 1)",1,1,3,0,3,0,"","NSTP",false,false,false,false,false,false,"",""],
    ["REGAL100","On Becoming Regals",1,1,1,0,1,0,"","GEE",false,false,false,false,false,false,"",""],
    ["BPSY101","Introduction to Psychology",1,1,3,0,3,0,"","PSY_BASIC",true,true,false,false,false,false,"",""],
    ["GEC001","Art Appreciation",1,2,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEC002","Ethics",1,2,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEC005","Readings in Philippine History",1,2,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEC007","The Contemporary World",1,2,3,0,3,0,"","GEC",false,false,false,false,false,false,"",""],
    ["GEE008","The Entrepreneurial Mind",1,2,3,0,3,0,"","GEE",false,false,false,false,false,false,"",""],
    ["PE002","Physical Activities Toward Health and Fitness 2 (PATHFit 2): Exercise-based Fitness Activities",1,2,2,0,2,0,"PEE001","PE",false,false,false,false,false,false,"",""],
    ["NSTP002C/R","National Service Training Program 2 (CWTS 2 / ROTC 2)",1,2,3,0,3,0,"NSTP001C/R","NSTP",false,false,false,false,false,false,"",""],
    ["BPSY102","Psychological Statistics",1,2,3,2,3,6,"BPSY101","PSY_BASIC",true,true,false,false,true,false,"",""],
    ["GEE009","Great Books",2,1,3,0,3,0,"","GEE",false,false,false,false,false,false,"",""],
    ["PE003M","Physical Activities Toward Health and Fitness 3 (PATHFit 3): Martial Arts",2,1,2,0,2,0,"PEE001, PEE002","PE",false,false,false,false,false,false,"",""],
    ["PPSY101","Developmental Psychology",2,1,3,0,3,0,"BPSY101","PSY_MAJOR",true,false,true,false,false,false,"",""],
    ["PPSY102","Physiological/Biological Psychology",2,1,3,0,3,0,"","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["PPSY103","Experimental Psychology",2,1,3,2,3,6,"BPSY102","PSY_MAJOR",true,false,false,false,true,false,"",""],
    ["PPSY104","Theories of Personality",2,1,3,0,3,0,"","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["CHEM104A","Inorganic & Organic Chemistry-Lecture",2,1,3,0,3,0,"(CHEM104B)","NS",false,false,false,false,false,true,"NEW_CHEM",""],
    ["CHEM104B","Inorganic & Organic Chemistry-Laboratory",2,1,0,2,0,6,"(CHEM104A)","NS",false,false,false,false,false,true,"NEW_CHEM",""],
    ["RZL001","Life and Works of Rizal",2,2,3,0,3,0,"","RZL",false,false,false,false,false,false,"",""],
    ["PE004D","Physical Activities Toward Health and Fitness 4 (PATHFit 4): Dance",2,2,2,0,2,0,"PEE001, PEE002","PE",false,false,false,false,false,false,"",""],
    ["PPSY105","Psychological Assessment",2,2,3,2,3,6,"PPSY103, PPSY104","PSY_MAJOR",true,false,true,false,true,false,"",""],
    ["PPSY106","Abnormal Psychology",2,2,3,0,3,0,"PPSY102, PPSY104","PSY_MAJOR",true,false,true,false,false,false,"",""],
    ["PPSY107","Cognitive Psychology",2,2,3,0,3,0,"","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["BIO117A","Neuroanatomy-Lecture",2,2,3,0,3,0,"(BIO117B)","NS",false,false,false,false,false,true,"NEW_NEURO",""],
    ["BIO117B","Neuroanatomy-Laboratory",2,2,0,2,0,6,"(BIO117A)","NS",false,false,false,false,false,true,"NEW_NEURO",""],
    ["PPSY108","Field Methods in Psychology",3,1,3,2,3,6,"PPSY103, PPSY105","PSY_MAJOR",true,false,false,false,true,false,"",""],
    ["PPSY109","Industrial/Organizational Psychology",3,1,3,0,3,0,"PPSY105","PSY_MAJOR",true,false,true,false,false,false,"",""],
    ["PPSY110","Social Psychology",3,1,3,0,3,0,"PPSY103, PPSY104","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["BIO120A","Genetics -Lecture",3,1,3,0,3,0,"(BIO120B)","NS",false,false,false,false,false,true,"NEW_GENETICS",""],
    ["BIO120B","Genetics-Laboratory",3,1,0,2,0,6,"(BIO120A)","NS",false,false,false,false,false,true,"NEW_GENETICS",""],
    ["PPSY111","Sikolohiyang Filipino",3,2,3,0,3,0,"PPSY104","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["PPSY112","Research in Psychology I",3,2,3,0,3,0,"PPSY103, PPSY108","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["EPSY101-6","Psychology Elective Course 1",3,2,3,0,3,0,"","PSY_ELECTIVE",true,false,false,true,false,false,"","^EPSY10[1-6]$"],
    ["BPHY102A","Biophysics (Lecture)",3,2,3,0,3,0,"(BPHY102B)","NS",false,false,false,false,false,true,"NEW_BIOPHYS",""],
    ["BPHY102B","Biophysics (Laboratory)",3,2,0,2,0,6,"(BPHY102A)","NS",false,false,false,false,false,true,"NEW_BIOPHYS",""],
    ["PPSY113","Research in Psychology II",4,1,3,0,3,0,"PPSY112","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["EPSY107","Practicum in Psychology",4,1,3,0,3,0,"Senior Standing","PSY_ELECTIVE",true,false,false,true,false,false,"",""],
    ["MPSY105","Course Audit in Psychology I",4,2,3,0,3,0,"Senior Standing","PSY_MAJOR",true,false,false,false,false,false,"",""],
    ["MPSY106","Course Audit in Psychology II",4,2,3,0,3,0,"Senior Standing","PSY_MAJOR",true,false,false,false,false,false,"",""]
  ];
 
  const rows = raw.map(function (c, i) {
    const r = i + 2;
    return [
      APP_CONFIG.CURRICULUM_IDS.NEW, c[0], c[1], normalizeCourseTitle_(c[1]),
      c[2], c[3], c[4], c[5], '=G' + r + '+H' + r, c[6], c[7], c[8],
      c[9], c[10], c[11], c[12], c[13], c[14], c[15], c[16], c[17], true
    ];
  });
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
 
function seedPrerequisites_(ss) {
  const sh = ss.getSheetByName(APP_CONFIG.TABS.PREREQUISITES);
  if (sh.getLastRow() > 1) return;
  const OLD = APP_CONFIG.CURRICULUM_IDS.OLD;
  const NEW = APP_CONFIG.CURRICULUM_IDS.NEW;
 
  const rules = [
    // Old Curriculum expanded slash rules
    ['OLD_PR_01',OLD,'PSY 2101',1,'PREREQ_COURSE','PSY 0101','PASS',''],
    ['OLD_PR_02',OLD,'PSY 2200',1,'PREREQ_COURSE','PSY 1200','PASS','Expands PSY 1200/L'],
    ['OLD_PR_03',OLD,'PSY 2200',1,'PREREQ_COURSE','PSY 1200L','PASS','Expands PSY 1200/L'],
    ['OLD_PR_04',OLD,'PSY 2200L',1,'PREREQ_COURSE','PSY 1200','PASS','Expands PSY 1200/L'],
    ['OLD_PR_05',OLD,'PSY 2200L',1,'PREREQ_COURSE','PSY 1200L','PASS','Expands PSY 1200/L'],
    ['OLD_PR_06',OLD,'PSY 2203',1,'PREREQ_COURSE','PSY 3101','PASS',''],
    ['OLD_PR_07',OLD,'NSTP 1202',1,'PREREQ_COURSE','NSTP 1101','PASS','From NSTP 1'],
    ['OLD_PR_08',OLD,'PSY 2202',1,'PREREQ_COURSE','PSY 2101','PASS',''],
    ['OLD_PR_09',OLD,'PSY 3102',1,'PREREQ_COURSE','PSY 2200','PASS','Expands PSY 2200/L'],
    ['OLD_PR_10',OLD,'PSY 3102',1,'PREREQ_COURSE','PSY 2200L','PASS','Expands PSY 2200/L'],
    ['OLD_PR_11',OLD,'PSY 3102L',1,'PREREQ_COURSE','PSY 2200','PASS','Expands PSY 2200/L'],
    ['OLD_PR_12',OLD,'PSY 3102L',1,'PREREQ_COURSE','PSY 2200L','PASS','Expands PSY 2200/L'],
    ['OLD_PR_13',OLD,'PSY 3202',1,'PREREQ_COURSE','PSY 2200','PASS','Expands PSY 2200/L'],
    ['OLD_PR_14',OLD,'PSY 3202',1,'PREREQ_COURSE','PSY 2200L','PASS','Expands PSY 2200/L'],
    ['OLD_PR_15',OLD,'NS 0200',1,'PREREQ_COURSE','NS 0700','PASS','Expands NS 0700/L'],
    ['OLD_PR_16',OLD,'NS 0200',1,'PREREQ_COURSE','NS 0700L','PASS','Expands NS 0700/L'],
    ['OLD_PR_17',OLD,'NS 0200L',1,'PREREQ_COURSE','NS 0700','PASS','Expands NS 0700/L'],
    ['OLD_PR_18',OLD,'NS 0200L',1,'PREREQ_COURSE','NS 0700L','PASS','Expands NS 0700/L'],
    ['OLD_PR_19',OLD,'PSY 3103',1,'PREREQ_COURSE','PSY 2101','PASS',''],
    ['OLD_PR_20',OLD,'PSY 3104',1,'PREREQ_COURSE','PSY 2101','PASS','Lab sans L suffix'],
    ['OLD_PR_21',OLD,'PSY 3200',1,'PREREQ_COURSE','PSY 2200','PASS','Expands PSY 2200/L'],
    ['OLD_PR_22',OLD,'PSY 3200',1,'PREREQ_COURSE','PSY 2200L','PASS','Expands PSY 2200/L'],
    ['OLD_PR_23',OLD,'PSY 4101',1,'PREREQ_COURSE','PSY 2202','PASS',''],
    ['OLD_PR_24',OLD,'PSY 4100',1,'PREREQ_COURSE','PSY 3200','PASS',''],
 
    // New Curriculum rules (PDF typos sanitized)
    ['NEW_PR_01',NEW,'PE002',1,'PREREQ_COURSE','PE001','PASS','Typo PEE001->PE001'],
    ['NEW_PR_02',NEW,'NSTP002C/R',1,'PREREQ_COURSE','NSTP001C/R','PASS',''],
    ['NEW_PR_03',NEW,'BPSY102',1,'PREREQ_COURSE','BPSY101','PASS',''],
    ['NEW_PR_04',NEW,'PE003M',1,'PREREQ_COURSE','PE001','PASS','Typo PEE001->PE001'],
    ['NEW_PR_05',NEW,'PE003M',1,'PREREQ_COURSE','PE002','PASS','Typo PEE002->PE002'],
    ['NEW_PR_06',NEW,'PPSY101',1,'PREREQ_COURSE','BPSY101','PASS',''],
    ['NEW_PR_07',NEW,'PPSY103',1,'PREREQ_COURSE','BPSY102','PASS',''],
    ['NEW_PR_08',NEW,'CHEM104A',1,'COREQ_COURSE','CHEM104B','COREQ','Typo CHEM1048->B'],
    ['NEW_PR_09',NEW,'CHEM104B',1,'COREQ_COURSE','CHEM104A','COREQ',''],
    ['NEW_PR_10',NEW,'PE004D',1,'PREREQ_COURSE','PE001','PASS','Typo PEE001->PE001'],
    ['NEW_PR_11',NEW,'PE004D',1,'PREREQ_COURSE','PE002','PASS','Typo PEE002->PE002'],
    ['NEW_PR_12',NEW,'PPSY105',1,'PREREQ_COURSE','PPSY103','PASS',''],
    ['NEW_PR_13',NEW,'PPSY105',1,'PREREQ_COURSE','PPSY104','PASS',''],
    ['NEW_PR_14',NEW,'PPSY106',1,'PREREQ_COURSE','PPSY102','PASS',''],
    ['NEW_PR_15',NEW,'PPSY106',1,'PREREQ_COURSE','PPSY104','PASS',''],
    ['NEW_PR_16',NEW,'BIO117A',1,'COREQ_COURSE','BIO117B','COREQ','Greek homoglyph fix'],
    ['NEW_PR_17',NEW,'BIO117B',1,'COREQ_COURSE','BIO117A','COREQ',''],
    ['NEW_PR_18',NEW,'PPSY108',1,'PREREQ_COURSE','PPSY103','PASS',''],
    ['NEW_PR_19',NEW,'PPSY108',1,'PREREQ_COURSE','PPSY105','PASS',''],
    ['NEW_PR_20',NEW,'PPSY109',1,'PREREQ_COURSE','PPSY105','PASS','I/O requires Assess'],
    ['NEW_PR_21',NEW,'PPSY110',1,'PREREQ_COURSE','PPSY103','PASS',''],
    ['NEW_PR_22',NEW,'PPSY110',1,'PREREQ_COURSE','PPSY104','PASS',''],
    ['NEW_PR_23',NEW,'BIO120A',1,'COREQ_COURSE','BIO120B','COREQ',''],
    ['NEW_PR_24',NEW,'BIO120B',1,'COREQ_COURSE','BIO120A','COREQ',''],
    ['NEW_PR_25',NEW,'PPSY111',1,'PREREQ_COURSE','PPSY104','PASS',''],
    ['NEW_PR_26',NEW,'PPSY112',1,'PREREQ_COURSE','PPSY103','PASS',''],
    ['NEW_PR_27',NEW,'PPSY112',1,'PREREQ_COURSE','PPSY108','PASS',''],
    ['NEW_PR_28',NEW,'BPHY102A',1,'COREQ_COURSE','BPHY102B','COREQ',''],
    ['NEW_PR_29',NEW,'BPHY102B',1,'COREQ_COURSE','BPHY102A','COREQ',''],
    ['NEW_PR_30',NEW,'PPSY113',1,'PREREQ_COURSE','PPSY112','PASS',''],
    ['NEW_PR_31',NEW,'EPSY107',1,'SENIOR_STANDING','','PASS','All 1Y-3Y psy, <=1 GE'],
    ['NEW_PR_32',NEW,'MPSY105',1,'SENIOR_STANDING','','PASS','All 1Y-3Y psy, <=1 GE'],
    ['NEW_PR_33',NEW,'MPSY106',1,'SENIOR_STANDING','','PASS','All 1Y-3Y psy, <=1 GE']
  ];
  sh.getRange(2, 1, rules.length, rules[0].length).setValues(rules);
}
 
function seedAliases_(ss, actor, nowIso) {
  const sh = ss.getSheetByName(APP_CONFIG.TABS.ALIASES);
  if (sh.getLastRow() > 1) return;
  const eff = nowIso.slice(0, 10);
  const rows = [
    ['AL_001','RZL 1000','kursong rizal','RZL001','EXACT_SYNONYM',actor,eff],
    ['AL_002','PSY 3200','research in psychology','PPSY112','NUMBERING_VARIANT',actor,eff],
    ['AL_003','NSTP 1101','national service training program 1','NSTP001C/R','EXACT_SYNONYM',actor,eff],
    ['AL_004','NSTP 1202','national service training program 2','NSTP002C/R','EXACT_SYNONYM',actor,eff]
  ];
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
 
/**
 * Installs idempotent daily maintenance triggers for Drive hygiene and backups.
 */
function installMaintenanceTriggers_() {
  const targets = [
    { fn: 'purgeOrphanedTempOcrFiles_', everyHours: 2 },
    { fn: 'purgeExpiredOcrStaging_',    hour: 2 },
    { fn: 'nightlyBackupSnapshot_',     hour: 3 }
  ];
  const existing = ScriptApp.getProjectTriggers().map(function (t) {
    return t.getHandlerFunction();
  });
 
  targets.forEach(function (cfg) {
    if (existing.indexOf(cfg.fn) !== -1) return;
    if (cfg.everyHours) {
      ScriptApp.newTrigger(cfg.fn).timeBased().everyHours(cfg.everyHours).create();
    } else {
      ScriptApp.newTrigger(cfg.fn).timeBased().atHour(cfg.hour).everyDays(1).create();
    }
  });
}

// Run once when upgrading an existing installation, after reviewing the PDF mapping.
function upgradeReviewedCurriculumTemplates() {
  const auth = assertAuthorizedRequest_([APP_CONFIG.ROLES.SYS_ADMIN], '');
  getEmbeddedCurriculumReport_(); // Validate reference bytes before backing up/reseeding.
  const ss = getMasterSpreadsheet_();
  const names = [APP_CONFIG.TABS.CURRICULUM_OLD, APP_CONFIG.TABS.CURRICULUM_NEW];
  const backup = {};
  names.forEach(function (name) { backup[name] = ss.getSheetByName(name).getDataRange().getValues(); });
  const folder = DriveApp.getFolderById(PropertiesService.getScriptProperties()
    .getProperty(APP_CONFIG.PROPS.BACKUPS_FOLDER_ID));
  // Save the reference catalogs before reseeding; student and grade tabs stay intact.
  folder.createFile('curriculum-before-template-upgrade-' + Date.now() + '.json',
    JSON.stringify(backup), MimeType.PLAIN_TEXT);
  names.forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow()-1, sh.getLastColumn()).clearContent();
  });
  seedOldCurriculum_(ss);
  seedNewCurriculum_(ss);
  clearSystemCaches_();
  logAudit_(auth.email, auth.role, 'TEMPLATE_CATALOG_UPGRADE', 'CURRICULUM',
    'PDF_REVIEW_V2', {referenceBackupSaved:true});
  return {status:'REFERENCE_CATALOGS_UPDATED', regenerateExistingPlans:true};
}

/**
 * 01_Config.gs
 * Central constants, tab routing table, dynamic CONFIG loader, and Sheet accessors.
 * Runtime: Google Apps Script V8 | Institution: Kolehiyo ng Lungsod ng Dasmarinas
 */
 
const APP_CONFIG = Object.freeze({
  ALLOWED_DOMAIN: 'kld.edu.ph',
  SYSTEM_ROOT_FOLDER: 'PSYCH_ADVISING_SYSTEM',
  MASTER_BOOK_NAME: 'PSYCH_ADVISING_MASTER',
 
  // PropertiesService keys populated automatically by initializeSystem()
  PROPS: Object.freeze({
    MASTER_SHEET_ID: 'MASTER_SPREADSHEET_ID',
    ROOT_FOLDER_ID: 'ROOT_FOLDER_ID',
    SHARDS_FOLDER_ID: 'SHARDS_FOLDER_ID',
    TEMP_OCR_FOLDER_ID: 'TEMP_OCR_FOLDER_ID',
    BACKUPS_FOLDER_ID: 'BACKUPS_FOLDER_ID',
    MEMOS_FOLDER_ID: 'MEMOS_FOLDER_ID',
    GIS_CLIENT_ID: 'GIS_OAUTH_CLIENT_ID',
    CLOUD_VISION_KEY: 'CLOUD_VISION_API_KEY'
  }),
 
  // Default academic rules (overridable live via CONFIG tab)
  GWA_THRESHOLD: 2.25,
  GWA_DIRECTION: 'LOWER_IS_BETTER',   // PH scale: 1.00 best, 3.00 pass, 5.00 fail
  MIN_PASSING_GRADE: 3.00,
  FAILING_GRADE: 5.00,
  EXCLUDE_NSTP_FROM_GWA: true,
  EXCLUDE_PE_FROM_GWA: false,
  GWA_RETAKE_POLICY: 'ALL_ATTEMPTS',  // ALL_ATTEMPTS | LATEST_ONLY | BEST_ATTEMPT
  TRANSITION_PREREQ_MODE: 'STRICT_NEW', // STRICT_NEW | OLD_PREREQ_RULES
 
  // OCR & old-to-new matching thresholds
  OCR_AUTO_MATCH_LEV: 0.85,
  OCR_AUTO_MATCH_JAC: 0.50,
  OCR_REVIEW_LEV: 0.70,
  OCR_REVIEW_JAC: 0.25,
  OCR_REVIEW_ALT_JAC: 0.50,
  OCR_REVIEW_ALT_LEV: 0.60,
  OCR_PROVIDER: 'DRIVE_OCR_V3',       // DRIVE_OCR_V3 | CLOUD_VISION_REST
  IMAGE_RETENTION_POLICY: 'DISCARD_AFTER_OCR',
  MAX_OCR_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB client upload limit
  MAX_OCR_DIGEST_CHARS: 1500,
  STAGING_TTL_HOURS: 48,
  TEMP_OCR_TTL_HOURS: 2,
  BACKUP_RETENTION_DAYS: 30,
  MAX_STUDY_PLANS_PER_STUDENT: 3,     // 1 ACTIVE + 2 ARCHIVED
  MAX_OVERLOAD_YEAR_4: 6,
  MAX_EXTENSION_YEARS: 3,
 
  // Tab identifiers
  TABS: Object.freeze({
    CONFIG: 'CONFIG',
    RBAC: 'RBAC_USERS',
    STUDENTS: 'STUDENTS',
    CURRICULUM_OLD: 'CURRICULUM_OLD_2023',
    CURRICULUM_NEW: 'CURRICULUM_NEW_2025',
    PREREQUISITES: 'PREREQUISITES',
    ALIASES: 'CURRICULUM_ALIASES',
    PETITIONS: 'PETITIONS',
    STUDY_PLANS: 'STUDY_PLANS',
    OCR_LOG: 'OCR_VALIDATION_LOG',
    OCR_STAGING: 'OCR_STAGING',
    AUDIT: 'AUDIT_LOG',
    PROSPECTUS_OLD: 'PROSPECTUS_OLD_2023',
    PROSPECTUS_NEW: 'PROSPECTUS_NEW_2025',
    GRADES_OLD: 'GRADES_OLD_2023',
    GRADES_NEW: 'GRADES_NEW_2025',
    PLAN_ITEMS: 'STUDY_PLAN_ITEMS'
  }),
 
  CURRICULUM_IDS: Object.freeze({
    OLD: 'OLD_AY2023_2024',
    NEW: 'NEW_AY2025_2026'
  }),
 
  CURRICULUM_TABS: Object.freeze({
    OLD_AY2023_2024: Object.freeze({
      catalogTab: 'CURRICULUM_OLD_2023',
      gradesTab: 'GRADES_OLD_2023',
      prospectusTab: 'PROSPECTUS_OLD_2023'
    }),
    NEW_AY2025_2026: Object.freeze({
      catalogTab: 'CURRICULUM_NEW_2025',
      gradesTab: 'GRADES_NEW_2025',
      prospectusTab: 'PROSPECTUS_NEW_2025'
    })
  }),
 
  // Hard unit-load caps (never exceeded)
  UNIT_CAPS: Object.freeze({
    1: Object.freeze({ 1: 24, 2: 25 }),
    2: Object.freeze({ 1: 24, 2: 21 }),
    3: Object.freeze({ 1: 16, 2: 14 }),
    4: Object.freeze({ 1: 6,  2: 6  })
  }),
 
  ROLES: Object.freeze({
    STUDENT: 'STUDENT',
    INSTRUCTOR: 'INSTRUCTOR',
    PROGRAM_CHAIR: 'PROGRAM_CHAIR',
    ASSOCIATE_DEAN: 'ASSOCIATE_DEAN',
    DEAN: 'DEAN',
    SYS_ADMIN: 'SYS_ADMIN'
  }),
 
  // Generic words excluded from distinctive-token Jaccard overlap
  GENERIC_TITLE_TOKENS: Object.freeze([
    'a', 'an', 'the', 'in', 'of', 'to', 'and', 'for', 'on', 'at', 'with', 'by', 's',
    'psychology', 'psychological', 'psych', 'physical', 'activities', 'activity',
    'toward', 'towards', 'health', 'fitness', 'course', 'studies', '1', '2', '3', '4'
  ]),
 
  SHARD_DEFAULT_COHORT: 'AY2025-2026'
});
 
/**
 * Returns the Master Control Workbook Spreadsheet object.
 */
function getMasterSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(APP_CONFIG.PROPS.MASTER_SHEET_ID);
  if (!id) {
    throw new Error('CONFIG_ERROR: MASTER_SPREADSHEET_ID missing. Run initializeSystem() first.');
  }
  return SpreadsheetApp.openById(id);
}
 
/**
 * Loads live CONFIG tab overrides, cached for 15 minutes in CacheService.
 * Falls back gracefully to APP_CONFIG defaults if a key is missing.
 */
function getLiveConfig_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('LIVE_CONFIG_V1');
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* regenerate */ }
  }
 
  const cfg = {
    ALLOWED_DOMAIN: APP_CONFIG.ALLOWED_DOMAIN,
    GWA_THRESHOLD: APP_CONFIG.GWA_THRESHOLD,
    GWA_DIRECTION: APP_CONFIG.GWA_DIRECTION,
    MIN_PASSING_GRADE: APP_CONFIG.MIN_PASSING_GRADE,
    FAILING_GRADE: APP_CONFIG.FAILING_GRADE,
    EXCLUDE_NSTP_FROM_GWA: APP_CONFIG.EXCLUDE_NSTP_FROM_GWA,
    EXCLUDE_PE_FROM_GWA: APP_CONFIG.EXCLUDE_PE_FROM_GWA,
    GWA_RETAKE_POLICY: APP_CONFIG.GWA_RETAKE_POLICY,
    TRANSITION_PREREQ_MODE: APP_CONFIG.TRANSITION_PREREQ_MODE,
    OCR_FUZZY_MATCH_AUTO: APP_CONFIG.OCR_AUTO_MATCH_LEV,
    OCR_FUZZY_MATCH_REVIEW: APP_CONFIG.OCR_REVIEW_LEV,
    OCR_PROVIDER: APP_CONFIG.OCR_PROVIDER,
    IMAGE_RETENTION_POLICY: APP_CONFIG.IMAGE_RETENTION_POLICY,
    MAX_OVERLOAD_YEAR_4: APP_CONFIG.MAX_OVERLOAD_YEAR_4,
    MAX_EXTENSION_YEARS: APP_CONFIG.MAX_EXTENSION_YEARS
  };
 
  try {
    const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.CONFIG);
    if (sh && sh.getLastRow() > 1) {
      const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
      for (let i = 0; i < rows.length; i++) {
        const key = String(rows[i][0] || '').trim();
        const raw = rows[i][1];
        const typ = String(rows[i][2] || 'STRING').trim().toUpperCase();
        if (!key) continue;
        if (typ === 'NUMBER') cfg[key] = Number(raw);
        else if (typ === 'BOOLEAN') cfg[key] = (raw === true || String(raw).toUpperCase() === 'TRUE');
        else if (typ === 'JSON') {
          try { cfg[key] = JSON.parse(String(raw)); } catch (e) { cfg[key] = raw; }
        } else {
          cfg[key] = String(raw).trim();
        }
      }
    }
  } catch (err) {
    Logger.log('getLiveConfig_ fallback to defaults: ' + err.message);
  }
 
  cachePutSafe_('LIVE_CONFIG_V1', cfg, 900);
  return cfg;
}
 
/**
 * Resolves strict tab routing object from curriculum_id; throws on unknown ID.
 */
function getCurriculumTabs_(curriculumId) {
  const routing = APP_CONFIG.CURRICULUM_TABS[curriculumId];
  if (!routing) {
    throw new Error('HTTP_400: Invalid curriculum_id: ' + curriculumId);
  }
  return routing;
}
 
/**
 * Safe CacheService writer guarding against the 100 KB per-key limit.
 */
function cachePutSafe_(key, valueObj, ttlSec) {
  try {
    const json = JSON.stringify(valueObj);
    if (json.length <= 95000) {
      CacheService.getScriptCache().put(key, json, Math.min(ttlSec || 21600, 21600));
    }
  } catch (err) {
    Logger.log('cachePutSafe_ skipped for ' + key + ': ' + err.message);
  }
}
 
/**
 * Invalidates cached reference catalogs and live CONFIG (call after admin edits).
 */
function clearSystemCaches_() {
  CacheService.getScriptCache().removeAll([
    'LIVE_CONFIG_V1',
    'CAT_' + APP_CONFIG.TABS.CURRICULUM_OLD,
    'CAT_' + APP_CONFIG.TABS.CURRICULUM_NEW,
    'PREREQ_RULES_ALL',
    'ALIASES_MAP_ALL'
  ]);
}

/**
 * 03_Auth_RBAC.gs
 * Server-side institutional domain restriction on EVERY HTTP & RPC request,
 * optional GIS OAuth 2.0 ID token fallback, RBAC lookup, scope checks, & AUDIT_LOG.
 */
 
/**
 * Verifies institutional @kld.edu.ph domain + active role privileges.
 * Fails closed (throws HTTP_403) if email is blank, external, or unauthorized.
 *
 * @param {string[]} allowedRoles - Empty/null allows any verified domain user.
 * @param {string=} oauthIdToken  - Optional GIS OAuth ID token fallback.
 * @return {{email:string, role:string, assignedScope:string, fullName:string}}
 */
function assertAuthorizedRequest_(allowedRoles, oauthIdToken) {
  const cfg = getLiveConfig_();
  const domain = String(cfg.ALLOWED_DOMAIN || APP_CONFIG.ALLOWED_DOMAIN).toLowerCase();
  let email = '';
  let authSource = 'SESSION';
 
  try {
    email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  } catch (err) {
    email = '';
  }
 
  // Defense-in-depth fallback: verify Google Identity Services ID Token if supplied
  if (!email && oauthIdToken) {
    email = verifyGisIdToken_(oauthIdToken, domain);
    authSource = 'GIS_OAUTH';
  }
 
  if (!email || !email.endsWith('@' + domain)) {
    logAuditSafe_('SYSTEM', 'UNKNOWN', 'AUTH_DENIED', 'ENDPOINT',
                  email || 'BLANK_EMAIL', { reason: 'DOMAIN_MISMATCH', src: authSource });
    throw new Error('HTTP_403: Sign in with an institutional @' + domain + ' account.');
  }
 
  const rec = lookupRbacUser_(email);
  const role = rec ? rec.role : APP_CONFIG.ROLES.STUDENT;
 
  if (rec && !rec.is_active) {
    logAuditSafe_(email, role, 'AUTH_DENIED', 'RBAC_USERS', email, { reason: 'INACTIVE' });
    throw new Error('HTTP_403: Account deactivated by administrator.');
  }
 
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 &&
      allowedRoles.indexOf(role) === -1) {
    logAuditSafe_(email, role, 'AUTH_DENIED', 'RBAC_ROLE_CHECK', email,
                  { required: allowedRoles });
    throw new Error('HTTP_403: Insufficient role privileges for this action.');
  }
 
  return {
    email: email,
    role: role,
    assignedScope: rec ? rec.assigned_section_or_cohort : email,
    fullName: rec ? rec.full_name : email.split('@')[0],
    authSource: authSource
  };
}
 
/**
 * Verifies a GIS OAuth 2.0 ID token against Google's tokeninfo endpoint.
 */
function verifyGisIdToken_(idToken, expectedDomain) {
  const clientId = PropertiesService.getScriptProperties()
    .getProperty(APP_CONFIG.PROPS.GIS_CLIENT_ID) || '';
  const url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' +
              encodeURIComponent(String(idToken));
  const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) return '';
 
  const payload = JSON.parse(resp.getContentText());
  const verified = String(payload.email_verified) === 'true';
  const hd = String(payload.hd || '').toLowerCase();
  const audOk = !clientId || payload.aud === clientId;
  const nowSec = Math.floor(Date.now() / 1000);
  const expOk = Number(payload.exp || 0) > nowSec;
 
  if (!verified || !audOk || !expOk || hd !== expectedDomain) {
    return '';
  }
  return String(payload.email || '').trim().toLowerCase();
}
 
/**
 * Looks up elevated RBAC user record. Students not listed default to STUDENT.
 */
function lookupRbacUser_(emailLower) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.RBAC);
  if (!sh || sh.getLastRow() < 2) return null;
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === emailLower) {
      return {
        email: emailLower,
        role: String(rows[i][1] || 'STUDENT').trim().toUpperCase(),
        employee_or_student_id: String(rows[i][2] || ''),
        full_name: String(rows[i][3] || ''),
        assigned_section_or_cohort: String(rows[i][4] || ''),
        is_active: rows[i][5] === true || String(rows[i][5]).toUpperCase() === 'TRUE'
      };
    }
  }
  return null;
}
 
/**
 * Checks whether caller may view a given student profile under RBAC scope.
 */
function assertCanViewStudent_(auth, studentRecord) {
  if (!studentRecord) throw new Error('HTTP_404: Student profile not found.');
  const deptWide = [
    APP_CONFIG.ROLES.PROGRAM_CHAIR,
    APP_CONFIG.ROLES.ASSOCIATE_DEAN,
    APP_CONFIG.ROLES.DEAN,
    APP_CONFIG.ROLES.SYS_ADMIN
  ];
  if (deptWide.indexOf(auth.role) !== -1) return true;
 
  if (auth.role === APP_CONFIG.ROLES.STUDENT) {
    if (studentRecord.email.toLowerCase() !== auth.email) {
      logAuditSafe_(auth.email, auth.role, 'AUTH_DENIED', 'STUDENTS',
                    studentRecord.student_id, { reason: 'CROSS_STUDENT_READ' });
      throw new Error('HTTP_403: Students may view only their own profile.');
    }
    return true;
  }
 
  if (auth.role === APP_CONFIG.ROLES.INSTRUCTOR) {
    const isAdviser = String(studentRecord.adviser_email || '').toLowerCase() === auth.email;
    const scopes = String(auth.assignedScope || '').split(',').map(function (s) {
      return s.trim().toUpperCase();
    });
    const inCohort = scopes.indexOf('ALL') !== -1 ||
                     scopes.indexOf(String(studentRecord.entry_academic_year).toUpperCase()) !== -1;
    if (isAdviser || inCohort) return true;
    throw new Error('HTTP_403: Student is outside your assigned advising scope.');
  }
 
  throw new Error('HTTP_403: Access denied.');
}
 
/**
 * Append-only AUDIT_LOG writer (details truncated to 500 chars for quota hygiene).
 */
function logAudit_(actorEmail, role, actionType, entity, targetId, detailsObj) {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.AUDIT);
  const detailsStr = detailsObj ? JSON.stringify(detailsObj).slice(0, 500) : '{}';
  sh.appendRow([
    'AUD-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    new Date().toISOString(),
    String(actorEmail || 'SYSTEM'),
    String(role || 'UNKNOWN'),
    String(actionType),
    String(entity),
    String(targetId),
    detailsStr
  ]);
}
 
function logAuditSafe_(actorEmail, role, actionType, entity, targetId, detailsObj) {
  try { logAudit_(actorEmail, role, actionType, entity, targetId, detailsObj); }
  catch (e) { Logger.log('logAuditSafe_ suppressed: ' + e.message); }
}

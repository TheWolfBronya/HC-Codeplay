/**
 * 08_Maintenance_Triggers.gs
 * Scheduled background hygiene jobs keeping Drive storage well below 20 GB
 * and spreadsheet cell counts well below Google Sheets' 10M-cell limit.
 */
 
/**
 * Runs every 2 hours: scans 02_TEMP_OCR_INBOX for orphaned files > 2 hours old
 * and permanently deletes them via Drive API v3 (skipping Trash!).
 */
function purgeOrphanedTempOcrFiles_() {
  const folderId = PropertiesService.getScriptProperties()
    .getProperty(APP_CONFIG.PROPS.TEMP_OCR_FOLDER_ID);
  if (!folderId) return 0;
 
  const cutoffMs = Date.now() - (APP_CONFIG.TEMP_OCR_TTL_HOURS * 3600 * 1000);
  const query = "'" + folderId + "' in parents and trashed = false";
  let deleted = 0;
 
  try {
    const res = Drive.Files.list({
      q: query, fields: 'files(id,name,createdTime)', pageSize: 100
    });
    const files = res.files || [];
    files.forEach(function (f) {
      const createdMs = new Date(f.createdTime).getTime();
      if (createdMs < cutoffMs) {
        try {
          Drive.Files['delete'](f.id);
          deleted++;
        } catch (err) {
          Logger.log('Orphan delete failed ' + f.id + ': ' + err.message);
        }
      }
    });
  } catch (listErr) {
    Logger.log('purgeOrphanedTempOcrFiles_ error: ' + listErr.message);
  }
  if (deleted > 0) {
    logAuditSafe_('SYSTEM', 'SYS_ADMIN', 'TEMP_OCR_PURGE', '02_TEMP_OCR_INBOX',
                  folderId, { deletedFiles: deleted });
  }
  return deleted;
}
 
/**
 * Runs daily at 02:00 Asia/Manila: removes OCR_STAGING rows > 48 hours old.
 */
function purgeExpiredOcrStaging_() {
  const sh = getMasterSpreadsheet_().getSheetByName(APP_CONFIG.TABS.OCR_STAGING);
  if (!sh || sh.getLastRow() < 2) return 0;
 
  const cutoffMs = Date.now() - (APP_CONFIG.STAGING_TTL_HOURS * 3600 * 1000);
  const data = sh.getDataRange().getValues();
  const keep = [data[0]];
  let removed = 0;
 
  for (let i = 1; i < data.length; i++) {
    const ts = new Date(data[i][11]).getTime();
    if (!isNaN(ts) && ts < cutoffMs) {
      removed++;
    } else {
      keep.push(data[i]);
    }
  }
  if (removed > 0) {
    sh.clearContents();
    sh.getRange(1, 1, keep.length, keep[0].length).setValues(keep);
  }
  return removed;
}
 
/**
 * Runs daily at 03:00 Asia/Manila: exports gzipped JSON snapshot of MASTER workbook
 * to 03_BACKUPS and prunes snapshots older than BACKUP_RETENTION_DAYS (30 days).
 */
function nightlyBackupSnapshot_() {
  const backupFolderId = PropertiesService.getScriptProperties()
    .getProperty(APP_CONFIG.PROPS.BACKUPS_FOLDER_ID);
  if (!backupFolderId) return null;
 
  const master = getMasterSpreadsheet_();
  const snapshot = { exportedAt: new Date().toISOString(), tabs: {} };
  const skipTabs = ['OCR_STAGING', 'PROSPECTUS_OLD_2023', 'PROSPECTUS_NEW_2025'];
 
  master.getSheets().forEach(function (sh) {
    const name = sh.getName();
    if (skipTabs.indexOf(name) !== -1) return;
    if (sh.getLastRow() > 0) {
      snapshot.tabs[name] = sh.getDataRange().getValues();
    }
  });
 
  const stamp = Utilities.formatDate(new Date(), 'Asia/Manila', 'yyyyMMdd_HHmm');
  const fname = 'master_backup_' + stamp + '.json.gz';
  const jsonBlob = Utilities.newBlob(JSON.stringify(snapshot), 'application/json',
                                     'master_backup_' + stamp + '.json');
  const gzBlob = Utilities.gzip(jsonBlob, fname);
  const folder = DriveApp.getFolderById(backupFolderId);
  const created = folder.createFile(gzBlob);
 
  // Rolling 30-day retention (permanent delete old backups)
  const cutoffMs = Date.now() - (APP_CONFIG.BACKUP_RETENTION_DAYS * 86400 * 1000);
  const files = folder.getFiles();
  let pruned = 0;
  while (files.hasNext()) {
    const f = files.next();
    if (f.getDateCreated().getTime() < cutoffMs) {
      try { Drive.Files['delete'](f.getId()); pruned++; } catch (e) {}
    }
  }
 
  logAuditSafe_('SYSTEM', 'SYS_ADMIN', 'NIGHTLY_BACKUP', '03_BACKUPS',
                created.getId(), { file: fname, bytes: created.getSize(), pruned: pruned });
  return { fileId: created.getId(), bytes: created.getSize(), pruned: pruned };
}
 
/**
 * Returns live Drive quota usage and cell count metrics against Sheets' 10M limit.
 */
function getStorageHealthReport_() {
  const about = Drive.About.get({ fields: 'storageQuota' });
  const q = about.storageQuota || {};
  const limitBytes = Number(q.limit || (20 * 1024 * 1024 * 1024));
  const usedBytes = Number(q.usage || 0);
  const trashBytes = Number(q.usageInDriveTrash || 0);
  const pct = limitBytes > 0 ? Math.round((usedBytes / limitBytes) * 10000) / 100 : 0;
 
  const master = getMasterSpreadsheet_();
  let totalMasterCells = 0;
  const tabMetrics = master.getSheets().map(function (sh) {
    const cells = sh.getMaxRows() * sh.getMaxColumns();
    totalMasterCells += cells;
    return {
      tab: sh.getName(),
      usedRows: sh.getLastRow(),
      allocatedCells: cells
    };
  });
 
  const status = pct >= 85 ? 'CRITICAL_ARCHIVE_NOW'
               : (pct >= 70 ? 'WARNING_APPROACHING_LIMIT' : 'HEALTHY');
 
  return {
    status: status,
    driveUsedMB: Math.round(usedBytes / (1024 * 1024) * 10) / 10,
    driveLimitMB: Math.round(limitBytes / (1024 * 1024) * 10) / 10,
    driveTrashMB: Math.round(trashBytes / (1024 * 1024) * 10) / 10,
    drivePercentUsed: pct,
    masterAllocatedCells: totalMasterCells,
    masterSheetsCellLimit: 10000000,
    tabMetrics: tabMetrics,
    checkedAt: new Date().toISOString()
  };
}

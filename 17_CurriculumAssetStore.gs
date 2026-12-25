/**
 * 17_CurriculumAssetStore.gs
 * Reads only immutable constants in files 14, 15 and 16. No Drive or URL loader.
 * PDFs are reference originals; reviewed manifests/catalogs still drive advising.
 * Cached bytes live only in this execution, never in Properties or CacheService.
 */
const EMBEDDED_CURRICULUM_MAX_BYTES_ = 2 * 1024 * 1024;
const EMBEDDED_CURRICULUM_BYTES_ = Object.create(null);

function embeddedAssetError_(code, label, action) {
  throw new Error(code + ': ' + label + '. ' + action);
}

function getEmbeddedAssetDefinition_(key) {
  let asset;
  let moduleName;
  switch (key) {
    case 'PDF_OLD':
      moduleName = '14_CurriculumPdf_Old.gs';
      asset = typeof OLD_CURRICULUM_PDF === 'undefined' ? null : OLD_CURRICULUM_PDF;
      break;
    case 'PDF_NEW':
      moduleName = '15_CurriculumPdf_New.gs';
      asset = typeof NEW_CURRICULUM_PDF === 'undefined' ? null : NEW_CURRICULUM_PDF;
      break;
    case 'LOGO_KLD':
      moduleName = '16_CurriculumLogoAssets.gs';
      asset = typeof KLD_CURRICULUM_LOGO === 'undefined' ? null : KLD_CURRICULUM_LOGO;
      break;
    case 'LOGO_BP':
      moduleName = '16_CurriculumLogoAssets.gs';
      asset = typeof BP_CURRICULUM_LOGO === 'undefined' ? null : BP_CURRICULUM_LOGO;
      break;
    default:
      embeddedAssetError_('CURRICULUM_ASSET_KEY_INVALID', String(key), 'Use a defined project asset key.');
  }
  if (!asset) {
    embeddedAssetError_('CURRICULUM_ASSET_MISSING', key, 'Save the complete ' + moduleName + ' module.');
  }
  return asset;
}

function decodeEmbeddedAsset_(asset, label, expectedMime) {
  // Validate before decoding, and never include binary data in an error or log.
  if (!asset || typeof asset !== 'object' || Array.isArray(asset)) {
    embeddedAssetError_('CURRICULUM_ASSET_MISSING', label, 'Restore the generated asset object.');
  }
  if (typeof asset.fileName !== 'string' || !asset.fileName.trim() ||
      /[\\/\x00-\x1f]/.test(asset.fileName) || asset.mimeType !== expectedMime ||
      !/^[a-f0-9]{64}$/.test(String(asset.sha256))) {
    embeddedAssetError_('CURRICULUM_ASSET_METADATA', label, 'Regenerate the filename, MIME type and SHA-256 metadata.');
  }
  if (!Number.isInteger(asset.byteLength) || asset.byteLength <= 0 ||
      asset.byteLength > EMBEDDED_CURRICULUM_MAX_BYTES_) {
    embeddedAssetError_('CURRICULUM_ASSET_SIZE', label, 'Use a complete asset of 1..2097152 bytes.');
  }
  if (!Array.isArray(asset.base64Chunks) || asset.base64Chunks.length === 0 ||
      !asset.base64Chunks.every(function (s) { return typeof s === 'string' && s.length > 0; })) {
    embeddedAssetError_('CURRICULUM_ASSET_BASE64', label, 'Restore every nonempty base64 string chunk.');
  }
  const encoded = asset.base64Chunks.join('');
  if (encoded.length > 4 * Math.ceil(EMBEDDED_CURRICULUM_MAX_BYTES_ / 3) ||
      encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    embeddedAssetError_('CURRICULUM_ASSET_BASE64', label, 'Regenerate standard base64 without spaces or data-URL prefixes.');
  }
  let bytes;
  try {
    bytes = Utilities.base64Decode(encoded);
  } catch (err) {
    embeddedAssetError_('CURRICULUM_ASSET_BASE64', label, 'Base64 decoding failed; regenerate the asset module.');
  }
  if (bytes.length !== asset.byteLength) {
    embeddedAssetError_('CURRICULUM_ASSET_LENGTH', label, 'Decoded length differs from metadata; restore all chunks.');
  }
  if (Utilities.base64Encode(bytes) !== encoded) {
    embeddedAssetError_('CURRICULUM_ASSET_BASE64', label, 'Use canonical standard base64 with correct padding.');
  }
  function unsigned(i) { return (bytes[i] + 256) % 256; }
  function ascii(from, to) {
    return bytes.slice(from, to).map(function (n) {
      return String.fromCharCode((n + 256) % 256);
    }).join('');
  }
  // These structural checks plus the reviewed digest identify the exact PDF bytes.
  if (expectedMime === 'application/pdf') {
    if (!/^%PDF-[12]\.[0-9]/.test(ascii(0, 8))) {
      embeddedAssetError_('CURRICULUM_PDF_HEADER', label, 'The decoded file must begin with a valid %PDF- version header.');
    }
    if (!/%%EOF[\x00\x09\x0a\x0c\x0d\x20]*$/.test(ascii(Math.max(0, bytes.length - 1024), bytes.length))) {
      embeddedAssetError_('CURRICULUM_PDF_EOF', label, 'The PDF is truncated or lacks its final %%EOF marker.');
    }
  } else if (expectedMime === 'image/png') {
    const signature = [137,80,78,71,13,10,26,10];
    if (!signature.every(function (n, i) { return unsigned(i) === n; })) {
      embeddedAssetError_('CURRICULUM_LOGO_SIGNATURE', label, 'Restore a valid PNG logo.');
    }
  } else if (expectedMime === 'image/jpeg') {
    if (unsigned(0) !== 255 || unsigned(1) !== 216 || unsigned(2) !== 255 ||
        unsigned(bytes.length-2) !== 255 || unsigned(bytes.length-1) !== 217) {
      embeddedAssetError_('CURRICULUM_LOGO_SIGNATURE', label, 'Restore a complete JPEG logo.');
    }
  }
  // Shared pure helper in 07_OCR_Workflow.gs; this does not invoke OCR or Drive.
  if (computeSha256Hex_(bytes) !== asset.sha256) {
    embeddedAssetError_('CURRICULUM_ASSET_DIGEST', label, 'Bytes differ from their reviewed checksum; regenerate and review the module.');
  }
  return bytes;
}

function getEmbeddedAssetBytes_(key, expectedMime) {
  if (getEmbeddedAssetDefinition_(key).mimeType !== expectedMime) {
    embeddedAssetError_('CURRICULUM_ASSET_METADATA', key, 'Use the declared MIME type for this project asset.');
  }
  if (!EMBEDDED_CURRICULUM_BYTES_[key]) {
    EMBEDDED_CURRICULUM_BYTES_[key] = decodeEmbeddedAsset_(
      getEmbeddedAssetDefinition_(key), key, expectedMime);
  }
  // A caller cannot change the cached source through a returned byte array.
  return EMBEDDED_CURRICULUM_BYTES_[key].slice();
}

function embeddedPdfKey_(curriculumId) {
  if (curriculumId === APP_CONFIG.CURRICULUM_IDS.OLD) return 'PDF_OLD';
  if (curriculumId === APP_CONFIG.CURRICULUM_IDS.NEW) return 'PDF_NEW';
  embeddedAssetError_('CURRICULUM_VERSION_INVALID', String(curriculumId),
    'Use OLD_AY2023_2024 or NEW_AY2025_2026; file IDs and URLs are not accepted.');
}

function assertEmbeddedPdfManifest_(asset, curriculumId, spec) {
  // A regenerated PDF cannot be used with an outdated reviewed curriculum mapping.
  if (!asset || asset.curriculumVersion !== curriculumId || asset.fileName !== spec.sourceFile ||
      asset.sha256 !== spec.sha256) {
    embeddedAssetError_('CURRICULUM_ASSET_MANIFEST_MISMATCH', String(curriculumId),
      'Review the PDF, catalog, crosswalk and CURRICULUM_TEMPLATE_SPEC together.');
  }
}

function assertEmbeddedCurriculumSource_(curriculumId) {
  const key = embeddedPdfKey_(curriculumId);
  const asset = getEmbeddedAssetDefinition_(key);
  const spec = getTemplateSpec_(curriculumId);
  assertEmbeddedPdfManifest_(asset, curriculumId, spec);
  getEmbeddedAssetBytes_(key, 'application/pdf');
  return asset;
}

function assertEmbeddedCurriculumSources_() {
  return [APP_CONFIG.CURRICULUM_IDS.OLD, APP_CONFIG.CURRICULUM_IDS.NEW]
    .map(assertEmbeddedCurriculumSource_);
}

function getProjectCurriculumPdf_(curriculumId) {
  const asset = assertEmbeddedCurriculumSource_(curriculumId);
  return Utilities.newBlob(getEmbeddedAssetBytes_(embeddedPdfKey_(curriculumId),
    'application/pdf'), 'application/pdf', asset.fileName);
}

function loadEmbeddedTemplateBranding_() {
  assertEmbeddedCurriculumSources_();
  function dataUri(key, mime) {
    return 'data:' + mime + ';base64,' + Utilities.base64Encode(getEmbeddedAssetBytes_(key, mime));
  }
  return {kld:dataUri('LOGO_KLD', 'image/jpeg'), bp:dataUri('LOGO_BP', 'image/png')};
}

function getEmbeddedCurriculumReport_() {
  const pdfs = assertEmbeddedCurriculumSources_();
  loadEmbeddedTemplateBranding_();
  // Return metadata only; source PDF payloads are never sent by a student RPC.
  return {status:'TEMPLATES_EMBEDDED', storage:'APPS_SCRIPT_PROJECT_SOURCE',
    sourceFiles:pdfs.map(function (a) { return a.fileName; }),
    pdfs:pdfs.map(function (a) {
      return {curriculumVersion:a.curriculumVersion, byteLength:a.byteLength, sha256:a.sha256};
    }), logosValidated:true};
}

// Run from the editor as SYS_ADMIN after saving all eighteen project files.
function validateEmbeddedCurriculumAssets() {
  assertAuthorizedRequest_([APP_CONFIG.ROLES.SYS_ADMIN], '');
  return getEmbeddedCurriculumReport_();
}

// Optional migration cleanup: validate first; delete only obsolete template keys.
// It neither deletes Drive files nor changes data-storage/OAuth/OCR properties.
function removeLegacyCurriculumTemplateProperties() {
  validateEmbeddedCurriculumAssets();
  const keys = ['CURRICULUM_OLD_PDF_ID','CURRICULUM_NEW_PDF_ID',
    'TEMPLATE_KLD_LOGO_ID','TEMPLATE_BP_LOGO_ID','CURRICULUM_TEMPLATE_BINDING_V2'];
  const props = PropertiesService.getScriptProperties();
  keys.forEach(function (key) { props.deleteProperty(key); });
  return {status:'LEGACY_TEMPLATE_PROPERTIES_REMOVED', removedKeys:keys};
}

# KLD BS Psychology: in-project curriculum PDFs

The complete revised project is in `src/`, organized by file. Both uploaded PDFs and both source logos are embedded in `.gs` constants, with all payloads included. No curriculum PDF or logo is read from Drive, a URL, Script Properties, or an unknown path. The actual PDF originals reconstruct byte for byte: old 168,502 bytes (3 pages), new 191,772 bytes (1 page).

Apps Script project files support server-side JavaScript, HTML, and the JSON manifest, rather than raw PDF attachments. This project therefore encodes the binary originals as standard base64 in supported server-side source files. `Utilities.base64Decode()` and `Utilities.newBlob()` reconstruct an in-memory PDF Blob. See [Google's project file types](https://developers.google.com/apps-script/api/reference/rest/v1/File) and [Utilities API](https://developers.google.com/apps-script/reference/utilities/utilities).

## Complete source, by file

| File | Change or retained responsibility |
| --- | --- |
| `appsscript.json` | Retained: V8, domain deployment, existing Drive/Docs/Sheets/external-request scopes. These remain necessary for operational data and sign-in. |
| `01_Config.gs` | Retained: application settings, routing, unit caps, properties for operational storage. |
| `02_Bootstrap_Seed.gs` | Validates all embedded assets before initialization creates any folder/Sheet; validates before reference-catalog upgrade writes. |
| `03_Auth_RBAC.gs` | Retained: authorization and Google token verification. |
| `04_DataAccess.gs` | Retained: grade/plan shards, locking and storage. |
| `05_RulesEngine.gs` | Retained: academic rules, reviewed crosswalk and two-decimal GWA behavior. |
| `06_Scheduler.gs` | Validates both embedded PDF versions before scheduling old-to-new retakes. |
| `07_OCR_Workflow.gs` | Retained: student COG OCR and temporary file deletion. Its pure SHA-256 helper is reused for asset integrity; the helper does not call OCR or Drive. |
| `08_Maintenance_Triggers.gs` | Retained: operational backups, OCR cleanup and quota checks. |
| `09_WebApp_API.gs` | Retained: authenticated API still calls `getCurriculumTemplateBranding_()`; its compatible function name now resolves local assets. |
| `Index.html` | Retained: mobile UI and selected-document printing. Create an HTML file named **Index** in the Apps Script editor. |
| `11_TestRunner.gs` | Expands the original 46 cases to 66 with corruption, missing data, wrong version, signatures, size and source-integrity cases. Does not mutate student records. |
| `12_StudyPlanTemplates.gs` | Retains the exhaustive old/new mapping and layout manifest; validates embedded originals before building a study-plan model. |
| `13_ProspectusTemplates.gs` | Validates the selected PDF before prospectus generation; replaces both Drive-based functions with embedded loaders. `configureCurriculumTemplates()` remains as a compatible validation entrypoint. |
| `14_CurriculumPdf_Old.gs` | New generated constant `OLD_CURRICULUM_PDF`: exact old PDF, metadata and immutable base64 chunks. |
| `15_CurriculumPdf_New.gs` | New generated constant `NEW_CURRICULUM_PDF`: exact new PDF, metadata and immutable base64 chunks. |
| `16_CurriculumLogoAssets.gs` | New generated constants `KLD_CURRICULUM_LOGO` and `BP_CURRICULUM_LOGO`. Eliminates print-time logo reads from Drive. |
| `17_CurriculumAssetStore.gs` | New validated decoder, private PDF Blob accessor, image data URLs, per-execution byte cache, admin validation and optional legacy-property cleanup. |

`tools/` contains local maintenance utilities; `tests/run_local.cjs` is the offline fixture runner. Do not paste these local Python/Node utilities into Apps Script. The complete source contains 18 Apps Script project files; save all of them before running initialization. There are no placeholder PDF payloads.

## Reference audit: previous behavior and movement effects

| Previous reference | How it worked | What moving/replacing files affected |
| --- | --- | --- |
| `13_ProspectusTemplates.gs`, `configureCurriculumTemplates()`: `CURRICULUM_OLD_PDF_ID`, `CURRICULUM_NEW_PDF_ID` | Read Script Properties, loaded each file with `DriveApp.getFileById(id).getBlob().getBytes()`, checked its digest against `CURRICULUM_TEMPLATE_SPEC`. | Moving the same Drive file between folders kept its ID. New copies, changed IDs, deleted files or revoked access broke configuration. |
| Same function: `TEMPLATE_KLD_LOGO_ID`, `TEMPLATE_BP_LOGO_ID` | Loaded private image Blobs from Drive and checked PNG/JPEG MIME. | Absent or inaccessible image IDs broke configuration. |
| Same function: `CURRICULUM_TEMPLATE_BINDING_V2` | Persisted the two PDF IDs and checked hashes in Script Properties. | The JSON became stale if sources changed; it did not follow a new copy's ID. |
| `getCurriculumTemplateBranding_()` | Read binding JSON, compared stored hashes, and reread both logos from Drive for every print response. | Lost logo access broke printing. It did **not** reread PDF bytes, so a deleted PDF could escape detection after earlier setup. |
| `12_StudyPlanTemplates.gs`: `sourceFile`, `sourcePages`, `sha256` | Identified the reviewed files; these values were metadata, not loaders or URLs. | A Drive move did not alter the already transcribed course/layout data. |
| `09_WebApp_API.gs`: `apiGetProspectusAndPlan()` | Called the branding loader for the study plan and prospectus. | Missing binding or inaccessible logos stopped the response. Its call signature is preserved. |
| `02_Bootstrap_Seed.gs`, `05_RulesEngine.gs`, `06_Scheduler.gs`, `12_StudyPlanTemplates.gs`, `13_ProspectusTemplates.gs` | Generated documents from reviewed catalogs/crosswalks; no PDF parser ran at runtime. | Moving the originals did not update course data. Updated PDF content still needs an explicit mapping review. |

The audit found **no curriculum-PDF folder lookup or URL fetch**. Remaining Drive calls are in `02` (system folders, workbook placement and reference-catalog backup), `04` (cohort shards), `07` (temporary student OCR documents) and `08` (cleanup, backups and quota). The sole `UrlFetchApp.fetch` call, in `03`, validates Google ID tokens. Advanced Drive calls in `07`/`08`, GIS sign-in resources and the manifest's scopes remain in use. None loads a curriculum PDF or logo.

## Storage and error handling

The two PDF constants each contain `fileName`, `mimeType`, `byteLength`, `sha256`, `curriculumVersion` and `base64Chunks`. The image constants use the same binary metadata without a curriculum version. Runtime reads accept only the two registered curriculum IDs; a Drive ID or URL is rejected.

The loader checks asset existence, metadata, chunk types, base64 alphabet/padding/canonical form, decoded length, PDF header/end marker or image signature, and SHA-256. Each PDF's name/version/hash must also match the reviewed manifest. The 2 MiB per-asset limit is an **application guard**, not a stated Google platform quota. Syntax errors in a `.gs` file still need correction in the editor before any runtime validator can run.

Error prefixes identify the action: `CURRICULUM_ASSET_MISSING`, `CURRICULUM_ASSET_METADATA`, `CURRICULUM_ASSET_SIZE`, `CURRICULUM_ASSET_BASE64`, `CURRICULUM_ASSET_LENGTH`, `CURRICULUM_PDF_HEADER`, `CURRICULUM_PDF_EOF`, `CURRICULUM_LOGO_SIGNATURE`, `CURRICULUM_ASSET_DIGEST`, `CURRICULUM_ASSET_MANIFEST_MISMATCH`, or `CURRICULUM_VERSION_INVALID`. Errors name the affected asset without logging its payload.

Decoded bytes are cached only within one execution and returned as copies. No asset is stored in Script Properties or CacheService. Source PDFs are accessed by private `getProjectCurriculumPdf_(curriculumId)` and are not added to a student RPC response. Print output receives the two image data URLs.

## Update the PDFs later

1. Export the current originals locally if needed: `node tools/export_embedded_pdfs.cjs ./exported-curricula`.
2. Review the replacement PDF and update the relevant source name/hash, course catalog, term totals and crosswalk in `02`/`12`. For a new academic-year version, also review routing, schemas and migration; this tool does not create a new degree version automatically.
3. Regenerate the two PDF modules locally, using the exact intended filenames:

```bash
python3 tools/generate_assets.py --old "path/IBS Old Curriculum AY2023 2024.pdf" --new "path/IBS New Curriculum AY2025 2026.pdf" --out src
```

Omitting both logo flags preserves `16_CurriculumLogoAssets.gs`. To replace both source logos as well, add `--kld-logo "path/template-kld-seal.jpeg" --bp-logo "path/template-bagong-pilipinas.png"`. The first build needs both logos. Keep the generated metadata and every chunk together; do not edit base64 manually. The generator never changes `17_CurriculumAssetStore.gs` or academic rules.

4. Update the source-specific expectations in TC-47/TC-48 when the reviewed byte lengths or version changes. Re-run the local checks and Apps Script validation, save the updated modules, and deploy a new reviewed project version.

Updating only a PDF module deliberately fails with `CURRICULUM_ASSET_MANIFEST_MISMATCH` until its reviewed mapping agrees. The PDF remains a reference original; base64 encoding does not parse or automatically synchronize academic requirements.

## Summary of changes and side effects

- Replaced the setup-time PDF Drive reads and saved binding with validated source constants. Preserved both existing template entrypoint names for their callers.
- Embedded both logos, removing the remaining template-print dependency on Drive permissions. Data-storage and OAuth/OCR dependencies are retained.
- Added validation before initialization, catalog upgrade, scheduling and document generation. Missing/corrupt assets fail before relevant writes or rendering.
- Added private Blob access, execution-local caching, clear errors, source-manifest checks, reproducible local generators/exporter, and 20 additional fixture cases.
- Added optional admin-only `removeLegacyCurriculumTemplateProperties()`. It validates first and deletes only the five obsolete template keys; it never deletes Drive files or changes operational properties.
- Project source grows to approximately 833 KB, including the embedded payloads. The assets now travel with project source/deployed versions and are visible to project editors. Curriculum layout, all 97 source rows, unit caps, GWA rounding and student-data storage remain as previously reviewed.

## Testing checklist before deployment

- [ ] Save all 18 `src/` files; create the HTML file as **Index**. Confirm the V8 manifest, existing Drive advanced service and deployment settings.
- [ ] Run `node tests/run_local.cjs`: expect **66/66 fixture cases and 8 integration checks**. The checked-in results were produced with Drive/network methods blocked; no live Google service was used.
- [ ] Run the PDF exporter and open both outputs. Confirm old/new hashes against `asset-manifest.json`; the supplied assets were also compared byte for byte with the uploaded PDFs.
- [ ] For a new installation, run `initializeSystem()` once. For the already reviewed installation, retain operational properties and data. Use the reference-catalog upgrade only if those catalogs still need the earlier reviewed correction.
- [ ] As SYS_ADMIN, run `validateEmbeddedCurriculumAssets()`; expect `TEMPLATES_EMBEDDED`, two PDF metadata records and `logosValidated: true`. The old `configureCurriculumTemplates()` call is still valid.
- [ ] Run `runAllTests()` in Apps Script after initialization; expect **66 / 66 PASSED**. This is distinct from the offline service mocks.
- [ ] In a test project copy, remove/truncate one asset and confirm a named validation error before initialization writes. Restore the complete module afterward.
- [ ] Ignore the obsolete Drive IDs, or run `removeLegacyCurriculumTemplateProperties()` after successful validation. Confirm master/shard/OAuth/OCR properties are retained. No old Drive file is deleted by this refactor.
- [ ] Print both complete prospectuses (133/136 units) and a study plan to US Legal. Check logos, source order, semester totals, notes, blank signatures, extension terms, mapped retakes and selected-document printing.
- [ ] Pilot student/instructor/admin access, grade saves, OCR cleanup and backups. Deploy a new version only after the live Google Workspace checks pass.

Local verification passed: 66 fixture cases, 8 integration checks, source parsing and exact PDF byte reconstruction. Live Apps Script authorization, Google service writes and browser/printer behavior have not been executed in this refactor.

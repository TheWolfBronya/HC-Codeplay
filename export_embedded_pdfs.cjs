#!/usr/bin/env node
// Export the two source PDFs locally to verify or inspect the embedded originals.
// Run only against your trusted project checkout; vm evaluates its asset modules.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const src = path.resolve(__dirname, '../src');
const out = path.resolve(process.argv[2] || './exported-curricula');
const context = vm.createContext({});
for (const name of ['14_CurriculumPdf_Old.gs','15_CurriculumPdf_New.gs']) {
  vm.runInContext(fs.readFileSync(path.join(src, name), 'utf8'), context, {filename:name});
}
fs.mkdirSync(out, {recursive:true});
for (const name of ['OLD_CURRICULUM_PDF','NEW_CURRICULUM_PDF']) {
  const a = vm.runInContext(name, context);
  const bytes = Buffer.from(a.base64Chunks.join(''), 'base64');
  const digest = crypto.createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== a.byteLength || digest !== a.sha256 || path.basename(a.fileName) !== a.fileName) {
    throw new Error('ASSET_EXPORT_VALIDATION: ' + name);
  }
  fs.writeFileSync(path.join(out, a.fileName), bytes);
  process.stdout.write(name + ': ' + bytes.length + ' bytes; SHA-256 ' + digest + '\n');
}

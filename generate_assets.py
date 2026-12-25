#!/usr/bin/env python3
"""Regenerate in-project assets from local, reviewed PDFs and source logos.

Run locally, never as an Apps Script file. This tool uses no network or Drive API.
It changes only the three generated asset modules; it never changes academic rules.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path

CHUNK_WIDTH = 104
MAX_ASSET_BYTES = 2 * 1024 * 1024  # Application guard, not a Google platform quota.


def asset(name, path, mime, curriculum_version=None):
    data = path.read_bytes()
    if not 0 < len(data) <= MAX_ASSET_BYTES:
        raise ValueError(f'{path.name}: asset must contain 1..{MAX_ASSET_BYTES} bytes')
    if mime == 'application/pdf':
        if not data.startswith(b'%PDF-') or not data.rstrip().endswith(b'%%EOF'):
            raise ValueError(f'{path.name}: missing PDF header or end marker')
    elif mime == 'image/png' and not data.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError(f'{path.name}: invalid PNG signature')
    elif mime == 'image/jpeg' and not (data.startswith(b'\xff\xd8\xff') and data.endswith(b'\xff\xd9')):
        raise ValueError(f'{path.name}: invalid JPEG signature')
    meta = {
        'fileName': path.name,
        'mimeType': mime,
        'byteLength': len(data),
        'sha256': hashlib.sha256(data).hexdigest(),
    }
    if curriculum_version:
        meta['curriculumVersion'] = curriculum_version
    encoded = base64.b64encode(data).decode('ascii')
    lines = [f'const {name} = Object.freeze({{']
    lines += [f'  {key}: {json.dumps(value, ensure_ascii=True)},' for key, value in meta.items()]
    lines += ['  base64Chunks: Object.freeze([']
    lines += ["    '" + encoded[i:i + CHUNK_WIDTH] + "'," for i in range(0, len(encoded), CHUNK_WIDTH)]
    lines += ['  ])', '});', '']
    return '\n'.join(lines), meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--old', type=Path, required=True)
    parser.add_argument('--new', type=Path, required=True)
    parser.add_argument('--kld-logo', type=Path, help='JPEG; omit both logo flags to preserve the existing logo module')
    parser.add_argument('--bp-logo', type=Path, help='PNG; supply together with --kld-logo')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    header = ('/**\n * GENERATED ASSET: complete binary bytes encoded as standard base64.\n'
              ' * Keep the metadata and all chunks together; do not edit the chunks by hand.\n'
              ' * Update with tools/generate_assets.py using local, institutionally reviewed files.\n'
              ' * Update the reviewed manifest/catalog/crosswalk separately if PDF content changes.\n'
              ' * This module performs no Drive, URL, or Script Properties reads.\n */\n')
    definitions = [
        ('14_CurriculumPdf_Old.gs', 'OLD_CURRICULUM_PDF', args.old, 'application/pdf', 'OLD_AY2023_2024'),
        ('15_CurriculumPdf_New.gs', 'NEW_CURRICULUM_PDF', args.new, 'application/pdf', 'NEW_AY2025_2026'),
    ]
    if bool(args.kld_logo) != bool(args.bp_logo):
        parser.error('Supply both logo flags, or omit both to preserve the current logos.')
    if args.kld_logo and args.bp_logo:
        definitions += [
            ('16_CurriculumLogoAssets.gs', 'KLD_CURRICULUM_LOGO', args.kld_logo, 'image/jpeg', None),
            ('16_CurriculumLogoAssets.gs', 'BP_CURRICULUM_LOGO', args.bp_logo, 'image/png', None),
        ]
    elif not (args.out / '16_CurriculumLogoAssets.gs').exists():
        parser.error('The first build needs --kld-logo and --bp-logo; no logo module exists to preserve.')
    modules = {}
    report = []
    for file_name, constant, source, mime, version in definitions:
        content, metadata = asset(constant, source, mime, version)
        modules.setdefault(file_name, header)
        modules[file_name] += '\n' + content
        report.append({'constant': constant, **metadata})
    for file_name, content in modules.items():
        (args.out / file_name).write_text(content, encoding='utf-8', newline='\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

// Deterministic ASCII PDF 1.4, including byte offsets, an embedded grayscale raster or selectable text.
type FixtureOptions = { rotation?: 90 | 180 | 270; actions?: boolean; raster?: [number, number]; study?: boolean; unnumberedCover?: boolean };
export function syntheticPdf(lines: readonly string[], scan = false, options: FixtureOptions = {}) {
  const objects: string[] = [];
  const add = (value: string) => objects.push(value);
  const action = options.actions ? ' /OpenAction << /S /JavaScript /JS (app.alert\\(123\\)) >>' : '';
  const labelRules = options.unnumberedCover ? '0 << >> 1 << /S /r >>' : options.study ? '0 << /S /r >>' : '';
  add('<< /Type /Catalog /Pages 2 0 R' + action + (labelRules ? ' /PageLabels << /Nums [' + labelRules + '] >>' : '') + ' >>');
  add('<< /Type /Pages /Count ' + lines.length + ' /Kids [' + lines.map((_, i) => (4 + i * 2) + ' 0 R').join(' ') + '] >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const [i, line] of lines.entries()) {
    const rotate = options.study && i === 1 ? ' /Rotate 90' : options.rotation ? ' /Rotate ' + options.rotation : '';
    const link = options.actions ? ' /Annots [<< /Type /Annot /Subtype /Link /Rect [32 470 250 508] /A << /S /URI /URI (https://offline.invalid/synthetic) >> >>]' : '';
    add('<< /Type /Page /Parent 2 0 R' + rotate + link + (options.study ? ' /CropBox [12 18 404 530]' : '') + ' /MediaBox [0 0 420 550] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (5 + i * 2) + ' 0 R >>');
    const safe = line.split('\n').map(part => part.replace(/[^\x20-\x7e]/g, ' ').replace(/([()\\])/g, '\\$1')).join(') Tj 0 -24 Td (');
    let raster = '';
    if (options.raster) {
      const [width, height] = options.raster;
      const pixels = Buffer.alloc(Math.ceil(width / 8) * height, 0x55);
      raster = 'q 160 0 0 100 42 400 cm BI /W ' + width + ' /H ' + height + ' /CS /G /BPC 1 /F [/AHx /Fl] ID\n' + deflateSync(pixels).toString('hex') + '>\nEI Q';
    }
    const stream = raster || (scan ? 'q 160 0 0 100 42 400 cm BI /W 4 /H 4 /CS /G /BPC 8 /F /AHx ID\n2020808080B0B04040408080A0A0D0D0>\nEI Q' :
      'BT /F1 16 Tf 32 485 Td (' + safe + ') Tj ET');
    add('<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + '\nendstream');
  }
  let output = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, i) => { offsets.push(output.length); output += (i + 1) + ' 0 obj\n' + object + '\nendobj\n'; });
  const xref = output.length;
  output += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' + offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(output + 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n', 'ascii');
}
export function seedLibraryReview(samples: string) {
  const dir = join(samples, 'pdf-library'); mkdirSync(dir, { mode: 0o700 });
  const original = syntheticPdf(['Tidal field observations', 'Estuary census at low tide']);
  for (const [name, bytes] of [
    ['01 Field observations.pdf', original], ['02 Same observations.pdf', original],
    ['05 Annotation study.pdf', syntheticPdf(['Wetland survey\nSame tide marker\nFirst line continues\nacross the reed bed.', 'Same tide marker\nSecond station.'], false, { study: true })],
    ['03 Scanned plate.pdf', syntheticPdf([''], true)], ['04 Damaged file.pdf', Buffer.from('%PDF-1.4\nunreadable synthetic sample')],
  ] as const) writeFileSync(join(dir, name), bytes, { flag: 'wx', mode: 0o600 });
  return dir;
}

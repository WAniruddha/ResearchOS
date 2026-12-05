import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Deterministic ASCII PDF 1.4, including byte offsets, an embedded grayscale raster or selectable text.
export function syntheticPdf(lines:readonly string[],scan=false) {
  const objects:string[]=[];
  const add=(value:string)=>objects.push(value);
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('<< /Type /Pages /Count '+lines.length+' /Kids ['+lines.map((_,i)=>(4+i*2)+' 0 R').join(' ')+'] >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const [i,line] of lines.entries()) {
    add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 550] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(5+i*2)+' 0 R >>');
    const safe=line.replace(/[^\x20-\x7e]/g,' ').replace(/([()\\])/g,'\\$1');
    const stream=scan ? 'q 160 0 0 100 42 400 cm BI /W 4 /H 4 /CS /G /BPC 8 /F /AHx ID\n2020808080B0B04040408080A0A0D0D0>\nEI Q' :
      'BT /F1 16 Tf 32 485 Td ('+safe+') Tj ET';
    add('<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream');
  }
  let output='%PDF-1.4\n';const offsets=[0];
  objects.forEach((object,i)=>{offsets.push(output.length);output+=(i+1)+' 0 obj\n'+object+'\nendobj\n';});
  const xref=output.length;
  output+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('');
  return Buffer.from(output+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n','ascii');
}
export function seedLibraryReview(samples:string) {
  const dir=join(samples,'pdf-library');mkdirSync(dir,{mode:0o700});
  const original=syntheticPdf(['Tidal field observations','Estuary census at low tide']);
  for (const [name,bytes] of [
    ['01 Field observations.pdf',original],['02 Same observations.pdf',original],
    ['03 Scanned plate.pdf',syntheticPdf([''],true)],['04 Damaged file.pdf',Buffer.from('%PDF-1.4\nunreadable synthetic sample')],
  ] as const) writeFileSync(join(dir,name),bytes,{flag:'wx',mode:0o600});
  return dir;
}

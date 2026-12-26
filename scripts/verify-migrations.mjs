// Owner-supplied Project B fingerprints from project-b-recovery.sql.
// Each digest covers PostgreSQL JSONB array text, not the raw SQL file.
export const manifest = [
  ['20261225103108','mentora_staging_baseline',312133,'a75bebef0b7548a1821d492e6ed36b402e4396f73413fd67eeef4f03f23030b1'],
  ['20261225103129','mentora_staging_portal_contract',9759,'7c0ea5ba774e831c016a507802a4dade285be1e89b175be95dc390f9913973d7'],
  ['20261225103252','mentora_staging_upload_limit',1369,'341baebab2d4c2d69ed3b4ae66b3026eb67898b0d5d8a5b9024399396a120f28'],
  ['20261225103424','mentora_staging_column_grants',228,'7862a6f9df9382ae4ee8fe3751a856b124803eb2c5d210c46d01866434a67ae4'],
];

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

// All exported fields use a restricted alphabet, with optional CSV quotes.
export async function verify(csv, expected = manifest) {
  check(csv.length < 5000000, 'Unexpected export size');
  const lines = csv.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  const fields = line => line.split(',').map(x => x.replace(/^"([a-z0-9_]+)"$/, '$1'));
  check(fields(lines.shift()).join(',') === 'version,name,part,parts,payload_hex', 'Wrong CSV header');
  const groups = new Map();
  for (const line of lines) {
    const row = fields(line);
    const [version, name, part, parts, hex] = row;
    check(row.length === 5 && expected.some(([v,n]) => v===version && n===name), 'Unexpected migration');
    check(/^[1-9]\d{0,2}$/.test(part) && /^[1-9]\d{0,2}$/.test(parts) && +part <= +parts, 'Invalid part number');
    check(/^[0-9a-f]+$/.test(hex) && hex.length%2===0 && hex.length<=8192 &&
      (part===parts || hex.length===8192), 'Invalid or truncated part');
    if (!groups.has(version)) groups.set(version, Array(+parts).fill(null));
    const group = groups.get(version);
    check(group.length===+parts && group[part-1]===null, 'Duplicate or inconsistent parts');
    group[part-1] = hex;
  }
  const files = [];
  for (const [version,name,size,hash] of expected) {
    const parts = groups.get(version);
    check(parts && !parts.includes(null), 'Missing data for '+name);
    const bytes = Uint8Array.from(parts.join('').match(/../g), pair => parseInt(pair,16));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    check(Array.from(digest,b => b.toString(16).padStart(2,'0')).join('')===hash, 'Checksum mismatch for '+name);
    const body = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    check(Array.isArray(body) && body.length===1 && typeof body[0]==='string' &&
      new TextEncoder().encode(body[0]).length===size, 'Unexpected SQL size or shape');
    files.push({filename:version+'_'+name+'.sql', sql:body[0]});
  }
  return files;
}

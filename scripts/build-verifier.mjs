// node scripts/build-verifier.mjs > /private/path/check-project-b.html
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('./verify-migrations.mjs',import.meta.url),'utf8');
console.log(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Project B · Migration verification</title>
<style>
body{margin:6vh auto;padding:0 5%;max-width:800px;color:#142a39;background:#f5f8fa;font:17px/1.5 system-ui}
h1{line-height:1.15}strong,a{color:#076558}section,input{background:white;border:1px solid #c9d7df;padding:1rem;border-radius:10px;margin:.6rem 0;overflow-wrap:anywhere}
input{box-sizing:border-box;width:100%}summary{cursor:pointer}pre{overflow:auto;max-height:55vh;font-size:14px}
</style>
<strong>MENTORA / M1 / PROJECT B</strong><h1>Verify the four migration files</h1>
<p>Choose the original CSV from Project B. This page runs locally. It never uploads or executes SQL.</p>
<input aria-label="Migration export CSV" type="file" accept=".csv">
<p role="status">Waiting for a file.</p><main></main>
<p>Inspect the SQL for private data and credentials before sharing. A checksum match confirms the stored bytes only. Replay requires a separate isolated database.</p>
<script>
${source.replace(/^export /gm,'')}
const input = document.querySelector('input');
const statusLine = document.querySelector('[role=status]');
const results = document.querySelector('main');
const urls = [];
input.onchange = async () => {
  results.replaceChildren();
  for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  const file = input.files[0];
  if (!file) { statusLine.textContent='Waiting for a file.'; return; }
  input.disabled=true;
  try {
    check(file.size < 5000000, 'Unexpected file size');
    const files = await verify(await file.text());
    for (const item of files) {
      const block=document.createElement('section');
      const a=document.createElement('a');
      a.textContent='Save '+item.filename;
      a.download=item.filename;
      a.href=URL.createObjectURL(new Blob([item.sql],{type:'text/plain'}));
      urls.push(a.href);
      const details=document.createElement('details');
      const label=document.createElement('summary');
      label.textContent='Review SQL locally';
      const pre=document.createElement('pre');
      pre.textContent=item.sql;
      details.append(label,pre);
      block.append(a,details);
      results.append(block);
    }
    statusLine.textContent='Verified all four checksums and SQL byte counts.';
  } catch (e) {
    results.replaceChildren();
    statusLine.textContent='Verification stopped. '+e.message;
  } finally { input.disabled=false; }
};
</script></html>`);

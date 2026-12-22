import { writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileFile, preflight } from './compiler.mjs';
import { CONTENT_VERSION } from '../src/versions.js';

export { compileFile, preflight };

export function finalizeCompiled(compiled, contentVersion = CONTENT_VERSION) {
  return { ...compiled, contentVersion };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = process.argv[2] || resolve(fileURLToPath(new URL('../content/flowers.story', import.meta.url)));
  const out = process.argv[3];
  const compiled = finalizeCompiled(await compileFile(source));
  const check = preflight(compiled);
  if (!check.ok) {
    console.error(JSON.stringify(check, null, 2));
    process.exit(1);
  }
  if (out) {
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify(compiled, null, 2));
    console.log('Compiled', out, JSON.stringify({ nodes: compiled.nodes.length, contentVersion: compiled.contentVersion }));
  } else {
    console.log(JSON.stringify(compiled, null, 2));
  }
}

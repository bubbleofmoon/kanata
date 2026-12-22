import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileFile, preflight } from './compiler.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = process.argv[2] || resolve(fileURLToPath(new URL('../content/flowers.story', import.meta.url)));
  const compiled = await compileFile(source);
  const result = preflight(compiled);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
export { compileFile, preflight };

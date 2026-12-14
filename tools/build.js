import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Windows checkouts may use CRLF. The release is byte-identical on both.
const read = name => readFileSync(name, 'utf8').replaceAll('\r\n', '\n')
const bundle = await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true,
  loader: { '.webp': 'dataurl' }, target: 'es2022', write: false
})
const notices = ['NOTICE','LICENSE','THREE-LICENSE.txt'].map(read).join('\n')
const html = read('index.html')
  .replace('/* styles */', () => read('src/main.css'))
  .replace('<!-- licenses -->', () => notices.replaceAll('&','&amp;').replaceAll('<','&lt;'))
  .replace('/* bundle */', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
mkdirSync('dist', {recursive:true})
writeFileSync('dist/index.html', html)
console.log('Built standalone page · ' + (Buffer.byteLength(html)/1e6).toFixed(2) + ' MB')

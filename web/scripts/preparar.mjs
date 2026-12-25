// Copia para public/ os arquivos que o site hospeda junto: OCR, apoio do leitor de PDF e grades e endereços do IBGE.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lerZonas } from './zonas.mjs';

const web = path.dirname(path.dirname(fileURLToPath(import.meta.url))), nm = path.join(web, 'node_modules'), pub = path.join(web, 'public');
const versao = p => JSON.parse(fs.readFileSync(path.join(nm, p, 'package.json'), 'utf8')).version, grades = path.join(path.dirname(web), 'dados/grades'), zon = path.join(path.dirname(web), 'dados/zoneamento'), ends = path.join(path.dirname(web), 'dados/enderecos');
const marca = JSON.stringify([fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').length, ...['tesseract.js', 'pdfjs-dist', '@tesseract.js-data/por'].map(versao), ...[grades, zon, ends].flatMap(d => fs.readdirSync(d).map(f => [f, fs.statSync(path.join(d, f)).mtimeMs]))]), arq = path.join(web, 'node_modules/.apoio');
if (fs.existsSync(pub) && fs.existsSync(arq) && fs.readFileSync(arq, 'utf8') === marca) { console.log('Arquivos de apoio em dia.'); process.exit(0); }
const cp = (a, b) => { const t = path.join(pub, b); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.cpSync(a, t, { recursive: true }); };
cp(path.join(nm, 'tesseract.js/dist/worker.min.js'), 'bib/ocr/worker.min.js');
const core = [path.join(nm, 'tesseract.js/node_modules/tesseract.js-core'), path.join(nm, 'tesseract.js-core')].find(p => fs.existsSync(path.join(p, 'tesseract-core-relaxedsimd-lstm.wasm.js')));
if (!core) throw new Error('Núcleo do OCR compatível não encontrado.');
for (const t of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) cp(path.join(core, `tesseract-core-${t}.wasm.js`), `bib/ocr/tesseract-core-${t}.wasm.js`);
cp(path.join(nm, '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz'), 'bib/ocr/por.traineddata.gz');
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cp(path.join(nm, 'pdfjs-dist', d), 'bib/pdf/' + d);
for (const f of fs.readdirSync(grades)) if (/\.gsb$/i.test(f)) cp(path.join(grades, f), 'grades/' + f);
fs.writeFileSync(path.join(pub, 'zonas.json'), JSON.stringify(lerZonas(zon)));
cp(path.join(ends, 'enderecos.json'), 'enderecos.json');
fs.writeFileSync(arq, marca);
console.log('Arquivos de apoio copiados.');

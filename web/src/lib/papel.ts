/* Papel timbrado dos documentos: cores, logomarca, cabeçalho e rodapé. Sem interface. */
import type { Entrada } from './arquivos';
export const SITE = { nome: 'Conferência Geo REURB', url: 'jnnvld.github.io/conferencia-geo-reurb' }, AZUL = '12394A', VERDE = '1C6B45', GELO = 'F1F6F3';
export interface Imagem { w: number; h: number; jpg: string }
/** Texto seguro para XML. */
export const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
/** Imagem JPEG guardada na conta, com o tamanho lido do próprio arquivo; null se não der para usar. */
export function lerJpeg(url: string): Imagem | null {
  const jpg = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url)?.[1]; if (!jpg) return null;
  try { const b = bytes(jpg); for (let i = 2; i + 9 < b.length && b[i] === 0xff;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const h = b[i + 5] << 8 | b[i + 6], w = b[i + 7] << 8 | b[i + 8]; return w && h ? { w, h, jpg } : null; } i += 2 + (b[i + 2] << 8 | b[i + 3]); } } catch { /* base64 inválido */ }
  return null;
}
let logo: Imagem | null = null;
/** Logomarca da conta aberta: sai no alto dos memoriais. */
export const usarLogo = (url = '') => { logo = lerJpeg(url); };
export const logoDoResponsavel = () => logo;

const run = (t: string, o: string) => '<w:r><w:rPr>' + o + '</w:rPr><w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>', EMU = 36000;
/** Desenho da imagem "rId1" do cabeçalho, no maior tamanho que cabe em 62 x 15 mm. */
function figura(i: Imagem) { const k = Math.min(62 / i.w, 15 / i.h), cx = Math.round(i.w * k * EMU), cy = Math.round(i.h * k * EMU), ext = 'cx="' + cx + '" cy="' + cy + '"'; return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ' + ext + '/><wp:docPr id="1" name="Logomarca" descr="Logomarca"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logomarca.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ' + ext + '/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'; }
/** Logomarca à esquerda, título à direita e a faixa em duas cores. */
export function cabecalho(W: number, img: Imagem | null, titulo: string, sub: string): string {
  const a = Math.round(W * .4), zero = '<w:spacing w:before="0" w:after="0"/>', cel = (w: number, c: string, o = '') => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + o + '</w:tcPr>' + c + '</w:tc>', tab = (w: number[], c: string) => '<w:tbl><w:tblPr><w:tblW w:w="' + W + '" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + w.map(x => '<w:gridCol w:w="' + x + '"/>').join('') + '</w:tblGrid>' + c + '</w:tbl>', fio = '<w:p><w:pPr>' + '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>', dir = '<w:pPr>' + zero + '<w:jc w:val="right"/></w:pPr>';
  const v = '<w:vAlign w:val="center"/>', b = Math.round(W * .28), cor = (f: string) => '<w:shd w:val="clear" w:color="auto" w:fill="' + f + '"/>';
  return tab([a, W - a], '<w:tr>' + cel(a, '<w:p><w:pPr>' + zero + '</w:pPr>' + (img ? figura(img) : '') + '</w:p>', v) + cel(W - a, '<w:p>' + dir + run(titulo, '<w:b/><w:color w:val="' + AZUL + '"/><w:sz w:val="24"/>') + '</w:p>' + (sub ? '<w:p>' + dir + run(sub, '<w:color w:val="526158"/><w:sz w:val="16"/>') + '</w:p>' : ''), v) + '</w:tr>') + '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="160" w:lineRule="exact"/></w:pPr></w:p>'
    + tab([b, W - b], '<w:tr><w:trPr><w:trHeight w:val="50" w:hRule="exact"/></w:trPr>' + cel(b, fio, cor('1F8A67')) + cel(W - b, fio, cor(AZUL)) + '</w:tr>') + '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="200" w:lineRule="exact"/></w:pPr></w:p>';
}
export function rodape(W: number, texto: string): string {
  const o = '<w:color w:val="526158"/><w:sz w:val="15"/>', campo = (c: string) => '<w:fldSimple w:instr=" ' + c + ' ">' + run('1', o) + '</w:fldSimple>';
  return '<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="5" w:color="CFD9D3"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="' + W + '"/></w:tabs><w:spacing w:before="0" w:after="0"/></w:pPr>' + run(texto, o) + '<w:r><w:tab/></w:r>' + run('Página ', o) + campo('PAGE') + run(' de ', o) + campo('NUMPAGES') + '</w:p>';
}
/** Arquivos que formam um .docx com este corpo, cabeçalho e rodapé. */
export function pacoteDocx(corpo: string, o: { cab: string; rod: string; logo: Imagem | null; largura: number; deitado?: boolean }): Entrada[] {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', OF = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', R = 'xmlns:r="' + OF + '"', CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', rels = (l: [string, string][]) => X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + l.map(([t, a], i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + OF + '/' + t + '" Target="' + a + '"/>').join('') + '</Relationships>';
  const [pw, ph] = o.deitado ? [16838, 11906] : [11906, 16838], lado = Math.round((pw - o.largura) / 2);
  return [{ name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>' + [['document', 'document.main'], ['styles', 'styles'], ['header1', 'header'], ['footer1', 'footer']].map(([a, t]) => '<Override PartName="/word/' + a + '.xml" ContentType="' + CT + t + '+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: rels([['officeDocument', 'word/document.xml']]) },
    { name: 'word/_rels/document.xml.rels', data: rels([['styles', 'styles.xml'], ['header', 'header1.xml'], ['footer', 'footer1.xml']]) },
    { name: 'word/styles.xml', data: X + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>' },
    { name: 'word/header1.xml', data: X + '<w:hdr ' + W + ' ' + R + ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' + o.cab + '</w:hdr>' },
    { name: 'word/footer1.xml', data: X + '<w:ftr ' + W + '>' + o.rod + '</w:ftr>' },
    ...(o.logo ? [{ name: 'word/_rels/header1.xml.rels', data: rels([['image', 'media/logomarca.jpg']]) }, { name: 'word/media/logomarca.jpg', data: bytes(o.logo.jpg) }] : []),
    { name: 'word/document.xml', data: X + '<w:document ' + W + ' ' + R + '><w:body>' + corpo + '<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="' + pw + '" w:h="' + ph + '"' + (o.deitado ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="850" w:right="' + lado + '" w:bottom="1000" w:left="' + lado + '" w:header="560" w:footer="480" w:gutter="0"/></w:sectPr></w:body></w:document>' }];
}

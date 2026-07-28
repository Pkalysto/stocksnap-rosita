import { strToU8, zipSync } from 'fflate';
import type { ProductRow } from './extractor';
import type { InventoryMovement } from './inventory';

export type SageRetailSettings = {
  priceLine: number;
  decimalSeparator: ',' | '.';
  defaultFamily: string;
};

const csvCell = (value: string | number) => {
  const text = String(value ?? '');
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function buildSageRetailCsv(rows: ProductRow[], settings: SageRetailSettings): string {
  const grouped = new Map<string, ProductRow>();

  for (const row of rows) {
    const reference = row.referencia.trim();
    if (!reference) throw new Error(`O produto “${row.designacao}” não tem referência Sage (ItemID).`);
    if (/[\r\n]/.test(reference)) throw new Error(`A referência “${reference}” contém caracteres inválidos.`);
    const key = reference.toLocaleLowerCase('pt-PT');
    const existing = grouped.get(key);
    grouped.set(key, existing
      ? { ...existing, quantidade: existing.quantidade + row.quantidade, precoUnitario: row.precoUnitario }
      : { ...row, referencia: reference });
  }

  const headers = ['ItemID', 'Description', 'ShortDescription', 'FamilyHint', 'Brand', 'Size', 'Color', 'Quantity', 'TaxIncludedPrice', 'PriceLine', 'Comments'];
  const data = [...grouped.values()].map((row) => [
    row.referencia,
    row.designacao,
    row.designacao.slice(0, 40),
    settings.defaultFamily.trim() || row.categoria,
    row.marca,
    row.tamanho,
    row.cor,
    row.quantidade,
    row.precoUnitario.toFixed(2).replace('.', settings.decimalSeparator),
    settings.priceLine,
    row.observacoes
  ].map(csvCell).join(';'));

  return [headers.join(';'), ...data].join('\r\n');
}

const xmlEscape = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const columnName = (index: number) => {
  let value = index + 1;
  let name = '';
  while (value > 0) {
    value -= 1;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }
  return name;
};

function worksheetXml(headers: string[], rows: (string | number)[][], widths: number[]): string {
  const allRows: (string | number)[][] = [headers, ...rows];
  const sheetRows = allRows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === 'number' && Number.isFinite(value)) {
        return `<c r="${ref}" s="${rowIndex === 0 ? 1 : 2}"><v>${value}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr" s="${rowIndex === 0 ? 1 : 2}"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}"${rowIndex === 0 ? ' ht="22" customHeight="1"' : ''}>${cells}</row>`;
  }).join('');
  const cols = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  const end = `${columnName(headers.length - 1)}${allRows.length}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${cols}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${end}"/></worksheet>`;
}

type WorkbookSheet = {
  name: string;
  headers: string[];
  rows: (string | number)[][];
  widths: number[];
};

const workbookStyles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Arial"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B61C9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE1E5EB"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function buildWorkbookXlsx(sheets: WorkbookSheet[]): Uint8Array {
  const worksheetTypes = sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  const workbookSheets = sheets.map((sheet, index) => `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('');
  const worksheetRelationships = sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('');
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${worksheetTypes}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${worksheetRelationships}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(workbookStyles)
  };
  sheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(worksheetXml(sheet.headers, sheet.rows, sheet.widths));
  });
  return zipSync(files, { level: 6 });
}

export type WeasyCatalogSettings = {
  categoryPath: string;
  publicationStatus: 'Rascunho' | 'Publicado';
  imageExtension: 'webp' | 'jpg' | 'png';
};

const productKey = (row: ProductRow) => (row.modelo.trim() || row.referencia.trim())
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '-')
  .replace(/(^-|-$)/g, '')
  .toUpperCase();

export function buildWeasyCatalogXlsx(rows: ProductRow[], settings: WeasyCatalogSettings): Uint8Array {
  const products = new Map<string, ProductRow>();
  const variations = new Map<string, ProductRow>();

  for (const row of rows) {
    const reference = row.referencia.trim();
    if (!reference) throw new Error(`O produto “${row.designacao}” não tem referência/SKU para a Weasy.`);
    const key = productKey(row);
    if (!key) throw new Error(`O produto “${row.designacao}” não tem modelo ou referência válida.`);
    if (!products.has(key)) products.set(key, { ...row, referencia: reference });
    const variationKey = reference.toLocaleLowerCase('pt-PT');
    const existing = variations.get(variationKey);
    variations.set(variationKey, existing
      ? { ...existing, quantidade: existing.quantidade + row.quantidade, precoUnitario: row.precoUnitario }
      : { ...row, referencia: reference });
  }

  const productRows = [...products.entries()].map(([key, row]) => [
    key,
    row.designacao,
    row.observacoes,
    settings.categoryPath.trim() || row.categoria,
    row.marca,
    row.modelo,
    row.precoUnitario,
    settings.publicationStatus
  ]);
  const variationRows = [...variations.values()].map((row) => {
    const imageBase = row.referencia.replace(/\.[^.]+$/, '');
    return [
      productKey(row),
      row.referencia,
      row.tamanho,
      row.cor,
      row.quantidade,
      row.precoUnitario,
      `${imageBase}.${settings.imageExtension}`,
      `${imageBase}_1.${settings.imageExtension}`,
      `${imageBase}_2.${settings.imageExtension}`,
      `${imageBase}_3.${settings.imageExtension}`
    ];
  });

  return buildWorkbookXlsx([
    {
      name: 'Produtos',
      headers: ['Chave do produto', 'Designação', 'Descrição', 'Categoria', 'Marca', 'Modelo', 'PVP com IVA', 'Estado'],
      rows: productRows,
      widths: [20, 38, 48, 28, 18, 20, 14, 14]
    },
    {
      name: 'Variacoes',
      headers: ['Chave do produto', 'Referência / SKU', 'Tamanho PT/EU', 'Cor', 'Stock', 'PVP com IVA', 'Imagem 1', 'Imagem 2', 'Imagem 3', 'Imagem 4'],
      rows: variationRows,
      widths: [20, 22, 16, 18, 10, 14, 26, 26, 26, 26]
    }
  ]);
}

export function buildInventoryXlsx(products: ProductRow[], movements: InventoryMovement[]): Uint8Array {
  const productHeaders = ['Referência', 'Designação', 'Categoria', 'Marca', 'Modelo', 'Tamanho', 'Cor', 'Quantidade', 'Preço unitário', 'Valor total', 'Confiança', 'Observações'];
  const productRows = products.map((row) => [
    row.referencia, row.designacao, row.categoria, row.marca, row.modelo, row.tamanho, row.cor,
    row.quantidade, row.precoUnitario, row.quantidade * row.precoUnitario, row.confianca, row.observacoes
  ]);
  const movementHeaders = ['ID', 'Tipo', 'Data', 'Produtos', 'Unidades', 'Valor'];
  const movementRows = movements.map((movement) => [
    movement.id, movement.type, movement.createdAt, movement.productCount, movement.units, movement.value
  ]);

  return buildWorkbookXlsx([
    { name: 'Produtos', headers: productHeaders, rows: productRows, widths: [18, 34, 18, 16, 18, 10, 16, 12, 14, 14, 12, 42] },
    { name: 'Movimentos', headers: movementHeaders, rows: movementRows, widths: [24, 12, 24, 12, 12, 14] }
  ]);
}

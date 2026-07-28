export type ProductRow = {
  id: string;
  referencia: string;
  designacao: string;
  categoria: string;
  marca: string;
  modelo: string;
  tamanho: string;
  cor: string;
  quantidade: number;
  precoUnitario: number;
  confianca: number;
  observacoes: string;
};

export type DemoScenario = 'prateleira-retalho' | 'bolsas' | 'blusas-verao' | 'caixa-beppi' | 'texto-livre';

const COLORS = ['azul', 'castanho', 'preto', 'bege', 'branco', 'cinza', 'verde', 'rosa', 'bordô', 'bordeaux', 'taupe', 'camel'];
const BRANDS = ['BEPPI', 'CAMPORT', 'JOMA', 'FIT-INS', 'PUMA', 'NIKE'];
const GENERAL_RETAIL_BRANDS = ['ASEVI', 'FINISH', 'FLOTA', 'FLORO', 'NEUTREX', 'ORO', 'SANI CENTRO', 'SANYTOL'];

const titleCase = (value: string) => value.trim().replace(/\s+/g, ' ').replace(/\p{L}+/gu, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
const money = (value: string) => Number(value.replace('€', '').replace(',', '.').trim());
const makeId = (seed: string, index: number) => `${seed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${index + 1}`;

function baseRow(partial: Partial<ProductRow>, index = 0): ProductRow {
  const designacao = partial.designacao ?? 'Produto sem designação';
  return {
    id: partial.id ?? makeId(designacao, index),
    referencia: partial.referencia ?? '',
    designacao,
    categoria: partial.categoria ?? '',
    marca: partial.marca ?? '',
    modelo: partial.modelo ?? '',
    tamanho: partial.tamanho ?? '',
    cor: partial.cor ?? '',
    quantidade: partial.quantidade ?? 1,
    precoUnitario: partial.precoUnitario ?? 0,
    confianca: partial.confianca ?? 0.72,
    observacoes: partial.observacoes ?? ''
  };
}

export function createManualProduct(id: string): ProductRow {
  return baseRow({
    id,
    designacao: 'Novo produto',
    quantidade: 1,
    precoUnitario: 0,
    confianca: 0,
    observacoes: 'Produto criado manualmente; preencher e confirmar.'
  });
}

export function createOcrReviewProduct(text: string): ProductRow {
  const normalized = normalizeOcrText(text);
  const firstLine = normalized.split('\n').find(Boolean) ?? 'Produto por rever';
  return baseRow({
    id: `ocr-review-${Date.now()}`,
    designacao: firstLine.slice(0, 120),
    categoria: 'Por classificar',
    quantidade: 1,
    precoUnitario: 0,
    confianca: 0.25,
    observacoes: `OCR sem estrutura suficiente; rever todos os campos. Texto lido: ${normalized.slice(0, 300)}`
  });
}

export function normalizeOcrText(text: string): string {
  return text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line
      .replace(/\s+/g, ' ')
      .replace(/\bEUR\b/gi, '€')
      .replace(/\s+€/g, ' €')
      .trim())
    .filter(Boolean)
    .join('\n');
}

export function parseRositaLines(text: string): ProductRow[] {
  const normalized = normalizeOcrText(text).split('\n').map((line) => line.trim()).filter(Boolean);
  const rows: ProductRow[] = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const line = normalized[i];
    const listMatch = line.match(/^(\d+)\s+(.+?)\s+a\s+([0-9]+[,.][0-9]{1,2})\s*€?$/i);
    if (listMatch) {
      rows.push(baseRow({
        designacao: titleCase(listMatch[2]),
        categoria: 'Vestuário',
        quantidade: Number(listMatch[1]),
        precoUnitario: money(listMatch[3]),
        confianca: 0.82,
        observacoes: 'Linha curta tipo “10 pijamas a 12,50”.'
      }, rows.length));
      continue;
    }

    const nextLine = normalized[i + 1] ?? '';
    const priceMatch = nextLine.match(/^([0-9]+[,.][0-9]{2})\s*€$/);
    if (!priceMatch) {
      const sameLinePrice = line.match(/^(.+?)\s+([0-9]+[,.][0-9]{2})\s*€?$/);
      const productText = sameLinePrice?.[1] ?? line;
      const retailBrand = GENERAL_RETAIL_BRANDS.find((brandName) => productText.toUpperCase().includes(brandName));
      if (retailBrand) {
        rows.push(baseRow({
          designacao: titleCase(productText),
          categoria: 'Limpeza',
          marca: retailBrand,
          quantidade: 1,
          precoUnitario: sameLinePrice ? money(sameLinePrice[2]) : 0,
          confianca: sameLinePrice ? 0.68 : 0.58,
          observacoes: 'Produto reconhecido por OCR numa prateleira; confirmar designação, quantidade e preço.'
        }, rows.length));
      }
      continue;
    }

    const tokens = line.split(/\s+/);
    const category = tokens[0] ?? '';
    const size = tokens.find((token) => /^\d{2}$/.test(token)) ?? '';
    const ref = tokens.find((token) => /\d{4,}[-/]?\d*/.test(token) && token !== size) ?? '';
    const colorRaw = COLORS.find((color) => line.toLowerCase().includes(color));
    const brand = BRANDS.find((brandName) => line.toUpperCase().includes(brandName));
    const wordsToRemove = new Set([category.toLowerCase(), size, ref.toLowerCase(), ...(colorRaw ? [colorRaw] : [])]);
    const cleaned = tokens
      .filter((token) => !wordsToRemove.has(token.toLowerCase()))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    rows.push(baseRow({
      referencia: ref,
      designacao: `${category} ${cleaned}`.trim(),
      categoria: category,
      marca: brand ?? '',
      modelo: cleaned.replace(brand ?? '', '').trim(),
      tamanho: size,
      cor: colorRaw ? titleCase(colorRaw) : '',
      quantidade: 1,
      precoUnitario: money(priceMatch[1]),
      confianca: 0.88,
      observacoes: 'Extraído de nome de produto no estilo rosita.pt.'
    }, rows.length));
    i += 1;
  }

  return rows;
}

export function extractInventoryRows(text: string): ProductRow[] {
  const normalized = normalizeOcrText(text);
  if (!normalized) return [];
  const rows = parseRositaLines(normalized);
  return rows.length ? rows : [createOcrReviewProduct(normalized)];
}

export function buildDemoProducts(scenario: DemoScenario): ProductRow[] {
  if (scenario === 'bolsas') {
    return [
      baseRow({ referencia: 'ROS-BAG-CAMEL-01', designacao: 'Mala tiracolo acolchoada', categoria: 'Mala', marca: 'Rosita', modelo: 'Acolchoada verão', cor: 'Camel', quantidade: 1, precoUnitario: 24.9, confianca: 0.64, observacoes: 'Foto sem etiqueta/preço; campos estimados para demo.' }),
      baseRow({ referencia: 'ROS-BAG-VERDE-01', designacao: 'Mala tiracolo acolchoada', categoria: 'Mala', marca: 'Rosita', modelo: 'Acolchoada verão', cor: 'Verde seco', quantidade: 1, precoUnitario: 24.9, confianca: 0.64, observacoes: 'Foto de produto; preço precisa confirmação.' }),
      baseRow({ referencia: 'ROS-BAG-BEGE-01', designacao: 'Mala tiracolo com bolso frontal', categoria: 'Mala', marca: 'Rosita', modelo: 'Bolso frontal', cor: 'Bege', quantidade: 1, precoUnitario: 24.9, confianca: 0.64, observacoes: 'Foto de produto; sem OCR visível.' })
    ];
  }

  if (scenario === 'blusas-verao') {
    return [
      baseRow({ referencia: 'ROS-TOP-BORDO', designacao: 'Top acetinado decote drapeado', categoria: 'Vestuário', marca: 'Rosita', modelo: 'Verão', tamanho: 'Único', cor: 'Bordô', quantidade: 1, precoUnitario: 14.9, confianca: 0.68, observacoes: 'Extraído de imagem de rede social; preço demo.' }),
      baseRow({ referencia: 'ROS-TOP-AZUL', designacao: 'Top acetinado decote drapeado', categoria: 'Vestuário', marca: 'Rosita', modelo: 'Verão', tamanho: 'Único', cor: 'Azul', quantidade: 1, precoUnitario: 14.9, confianca: 0.68, observacoes: 'Produto semelhante em cor diferente.' }),
      baseRow({ referencia: 'ROS-TOP-CASTANHO', designacao: 'Top acetinado decote drapeado', categoria: 'Vestuário', marca: 'Rosita', modelo: 'Verão', tamanho: 'Único', cor: 'Castanho', quantidade: 1, precoUnitario: 14.9, confianca: 0.68, observacoes: 'Produto semelhante em cor diferente.' })
    ];
  }

  if (scenario === 'caixa-beppi') {
    return [
      baseRow({ referencia: 'JX-25-320', designacao: 'Sandália bebé Beppi rosa', categoria: 'Sandália', marca: 'BEPPI', modelo: 'JX 25-320', tamanho: '25', cor: 'Rosa', quantidade: 3, precoUnitario: 29.9, confianca: 0.76, observacoes: 'Texto visível na caixa: “JX 25-320”. Quantidade estimada por pares visíveis.' }),
      baseRow({ referencia: 'JX-25-320-V', designacao: 'Sandália bebé Beppi verde/rosa', categoria: 'Sandália', marca: 'BEPPI', modelo: 'JX 25-320', tamanho: '25', cor: 'Verde/Rosa', quantidade: 1, precoUnitario: 29.9, confianca: 0.62, observacoes: 'Cor inferida visualmente; confirmar etiqueta.' }),
      baseRow({ referencia: 'JX-25-320-R', designacao: 'Sandália bebé Beppi rosa claro', categoria: 'Sandália', marca: 'BEPPI', modelo: 'JX 25-320', tamanho: '25', cor: 'Rosa claro', quantidade: 1, precoUnitario: 29.9, confianca: 0.62, observacoes: 'Foto de vídeo com texto parcial.' })
    ];
  }

  return [];
}

export function exportRowsToCsv(rows: ProductRow[]): string {
  const headers = ['Referência', 'Designação', 'Categoria', 'Marca', 'Tamanho', 'Cor', 'Quantidade', 'Preço unitário', 'Preço total', 'Confiança', 'Observações'];
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const escapeIfNeeded = (value: string | number) => {
    const text = String(value);
    return /[;"\n]/.test(text) ? escape(text) : text;
  };
  const body = rows.map((row) => [
    row.referencia,
    row.designacao,
    row.categoria,
    row.marca,
    row.tamanho,
    row.cor,
    row.quantidade,
    row.precoUnitario.toFixed(2).replace('.', ','),
    (row.precoUnitario * row.quantidade).toFixed(2).replace('.', ','),
    `${Math.round(row.confianca * 100)}%`,
    row.observacoes
  ].map(escapeIfNeeded).join(';'));

  return [headers.join(';'), ...body].join('\n');
}

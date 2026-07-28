import { describe, expect, it } from 'vitest';
import { buildDemoProducts, createManualProduct, createOcrReviewProduct, exportRowsToCsv, extractInventoryRows, normalizeOcrText, parseRositaLines } from './extractor';

describe('normalizeOcrText', () => {
  it('cleans noisy OCR spacing and euro symbols before parsing', () => {
    expect(normalizeOcrText('  Desportivo   40  FIT-INS BEPPI AZUL 2221540-40\r\n 36,99 EUR  ')).toBe('Desportivo 40 FIT-INS BEPPI AZUL 2221540-40\n36,99 €');
  });
});

describe('parseRositaLines', () => {
  it('extracts Rosita-style footwear name, size, brand, reference and price', () => {
    const rows = parseRositaLines('Desportivo 40 FIT-INS BEPPI AZUL 2221540-40\n36.99€');

    expect(rows).toEqual([
      expect.objectContaining({
        referencia: '2221540-40',
        designacao: 'Desportivo FIT-INS BEPPI',
        categoria: 'Desportivo',
        marca: 'BEPPI',
        tamanho: '40',
        cor: 'Azul',
        quantidade: 1,
        precoUnitario: 36.99,
        confianca: 0.88
      })
    ]);
  });

  it('extracts quantity and price from short clothing list lines', () => {
    const rows = parseRositaLines('10 pijamas a 12,50\n10 calças a 18,00');

    expect(rows.map((row) => ({ designacao: row.designacao, quantidade: row.quantidade, precoUnitario: row.precoUnitario }))).toEqual([
      { designacao: 'Pijamas', quantidade: 10, precoUnitario: 12.5 },
      { designacao: 'Calças', quantidade: 10, precoUnitario: 18 }
    ]);
  });

  it('keeps recognised general-retail products even when shelf OCR misses their prices', () => {
    const rows = parseRositaLines([
      'FLOTA ACTIVE PLUS',
      'ASEVI DESINFECTANTE MULTIUSOS',
      'SANYTOL LIMPADOR DESINFECTANTE'
    ].join('\n'));

    expect(rows.map((row) => ({
      designacao: row.designacao,
      categoria: row.categoria,
      marca: row.marca,
      precoUnitario: row.precoUnitario,
      confianca: row.confianca
    }))).toEqual([
      { designacao: 'Flota Active Plus', categoria: 'Limpeza', marca: 'FLOTA', precoUnitario: 0, confianca: 0.58 },
      { designacao: 'Asevi Desinfectante Multiusos', categoria: 'Limpeza', marca: 'ASEVI', precoUnitario: 0, confianca: 0.58 },
      { designacao: 'Sanytol Limpador Desinfectante', categoria: 'Limpeza', marca: 'SANYTOL', precoUnitario: 0, confianca: 0.58 }
    ]);
  });

  it('extracts a shelf product and price when OCR keeps them on the same line', () => {
    const rows = parseRositaLines('FLOTA ACTIVE PLUS 2,15 €');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      designacao: 'Flota Active Plus',
      categoria: 'Limpeza',
      marca: 'FLOTA',
      quantidade: 1,
      precoUnitario: 2.15,
      confianca: 0.68
    });
  });

  it('never discards non-empty OCR text when no structured pattern matches', () => {
    const rows = extractInventoryRows('Rótulo desfocado mas parcialmente legível');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ categoria: 'Por classificar', confianca: 0.25 });
  });
});

describe('buildDemoProducts', () => {
  it('returns stock rows for the Beppi box scenario', () => {
    const rows = buildDemoProducts('caixa-beppi');

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ marca: 'BEPPI', categoria: 'Sandália', quantidade: 3 });
  });
});

describe('createManualProduct', () => {
  it('creates a safe editable draft with a unique id and manual-review confidence', () => {
    const row = createManualProduct('manual-42');

    expect(row).toMatchObject({
      id: 'manual-42',
      designacao: 'Novo produto',
      quantidade: 1,
      precoUnitario: 0,
      confianca: 0,
      observacoes: 'Produto criado manualmente; preencher e confirmar.'
    });
  });

  it('creates an editable low-confidence row when OCR text has no supported product pattern', () => {
    const row = createOcrReviewProduct('Rótulo parcialmente legível\ntexto adicional');

    expect(row).toMatchObject({
      designacao: 'Rótulo parcialmente legível',
      categoria: 'Por classificar',
      quantidade: 1,
      precoUnitario: 0,
      confianca: 0.25
    });
    expect(row.observacoes).toContain('OCR sem estrutura suficiente');
  });
});

describe('exportRowsToCsv', () => {
  it('exports stock rows in Portuguese CSV format', () => {
    const csv = exportRowsToCsv(buildDemoProducts('blusas-verao').slice(0, 1));

    expect(csv).toContain('Referência;Designação;Categoria;Marca;Tamanho;Cor;Quantidade;Preço unitário;Preço total;Confiança;Observações');
    expect(csv).toContain('Top acetinado decote drapeado;Vestuário');
  });
});

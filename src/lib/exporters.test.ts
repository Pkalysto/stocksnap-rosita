import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildDemoProducts } from './extractor';
import { buildInventoryXlsx, buildSageRetailCsv, buildWeasyCatalogXlsx } from './exporters';
import { confirmInventoryBatch } from './inventory';

describe('buildSageRetailCsv', () => {
  it('exports Sage Loja/Retail article fields and consolidates duplicate references', () => {
    const original = buildDemoProducts('caixa-beppi')[0];
    const duplicate = { ...original, id: 'duplicate', quantidade: 2 };

    const text = buildSageRetailCsv([original, duplicate], {
      priceLine: 1,
      decimalSeparator: ',',
      defaultFamily: 'CALCADO'
    });

    expect(text).toContain('ItemID;Description;ShortDescription;FamilyHint;Brand;Size;Color;Quantity;TaxIncludedPrice;PriceLine;Comments');
    expect(text).toContain('JX-25-320;Sandália bebé Beppi rosa;Sandália bebé Beppi rosa;CALCADO;BEPPI;25;Rosa;5;29,90;1;');
  });

  it('rejects rows without the ItemID required by Sage Retail', () => {
    const row = { ...buildDemoProducts('bolsas')[0], referencia: '' };
    expect(() => buildSageRetailCsv([row], { priceLine: 1, decimalSeparator: '.', defaultFamily: '' })).toThrow('referência');
  });
});

describe('buildInventoryXlsx', () => {
  it('creates a valid OOXML workbook with Produtos and Movimentos worksheets', () => {
    const rows = buildDemoProducts('blusas-verao').slice(0, 1);
    const { movement } = confirmInventoryBatch([], rows, 'movement-1', '2026-07-27T16:00:00.000Z');

    const file = buildInventoryXlsx(rows, [movement]);
    const entries = unzipSync(file);
    const workbook = strFromU8(entries['xl/workbook.xml']);
    const products = strFromU8(entries['xl/worksheets/sheet1.xml']);
    const movements = strFromU8(entries['xl/worksheets/sheet2.xml']);

    expect(workbook).toContain('name="Produtos"');
    expect(workbook).toContain('name="Movimentos"');
    expect(products).toContain('ROS-TOP-BORDO');
    expect(products).toContain('Top acetinado decote drapeado');
    expect(movements).toContain('movement-1');
    expect(file[0]).toBe(0x50);
    expect(file[1]).toBe(0x4b);
  });
});

describe('buildWeasyCatalogXlsx', () => {
  it('groups one product model and exports one row per size and color variation', () => {
    const rows = buildDemoProducts('caixa-beppi').slice(0, 2);

    const file = buildWeasyCatalogXlsx(rows, {
      categoryPath: 'Criança > Sandálias',
      publicationStatus: 'Rascunho',
      imageExtension: 'webp'
    });
    const entries = unzipSync(file);
    const workbook = strFromU8(entries['xl/workbook.xml']);
    const products = strFromU8(entries['xl/worksheets/sheet1.xml']);
    const variations = strFromU8(entries['xl/worksheets/sheet2.xml']);

    expect(workbook).toContain('name="Produtos"');
    expect(workbook).toContain('name="Variacoes"');
    expect(products.match(/<row /g)).toHaveLength(2);
    expect(products).toContain('JX-25-320');
    expect(products).toContain('Criança &gt; Sandálias');
    expect(products).toContain('Rascunho');
    expect(variations).toContain('Tamanho PT/EU');
    expect(variations).toContain('JX-25-320-V');
    expect(variations).toContain('Verde/Rosa');
    expect(variations).toContain('JX-25-320.webp');
    expect(variations).toContain('JX-25-320-V_3.webp');
    expect(file[0]).toBe(0x50);
    expect(file[1]).toBe(0x4b);
  });
});

import { describe, expect, it } from 'vitest';
import { buildDemoProducts } from './extractor';
import { confirmInventoryBatch, createEmptyInventory, loadInventory, saveInventory, type StorageLike } from './inventory';

function memoryStorage(initial?: string): StorageLike {
  let value = initial ?? null;
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; }
  };
}

describe('inventory persistence', () => {
  it('returns an empty versioned inventory when storage is missing or corrupt', () => {
    expect(loadInventory(memoryStorage())).toEqual(createEmptyInventory());
    expect(loadInventory(memoryStorage('{broken'))).toEqual(createEmptyInventory());
  });

  it('round-trips draft rows, catalog and movements', () => {
    const storage = memoryStorage();
    const draftRows = buildDemoProducts('bolsas');
    const state = { ...createEmptyInventory(), draftRows };

    expect(saveInventory(storage, state)).toBe(true);

    expect(loadInventory(storage)).toEqual(state);
  });

  it('reports a storage write failure without crashing the app', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => { throw new Error('Quota exceeded'); }
    };

    expect(saveInventory(storage, createEmptyInventory())).toBe(false);
  });
});

describe('confirmInventoryBatch', () => {
  it('adds quantities to matching references and records an auditable entry movement', () => {
    const first = buildDemoProducts('caixa-beppi')[0];
    const incoming = { ...first, id: 'incoming', quantidade: 2, precoUnitario: 31.5 };

    const result = confirmInventoryBatch([first], [incoming], 'movement-1', '2026-07-27T16:00:00.000Z');

    expect(result.catalog).toHaveLength(1);
    expect(result.catalog[0]).toMatchObject({ referencia: first.referencia, quantidade: 5, precoUnitario: 31.5 });
    expect(result.movement).toMatchObject({
      id: 'movement-1',
      type: 'entrada',
      createdAt: '2026-07-27T16:00:00.000Z',
      productCount: 1,
      units: 2,
      value: 63
    });
    expect(result.movement.rows).toEqual([incoming]);
  });
});

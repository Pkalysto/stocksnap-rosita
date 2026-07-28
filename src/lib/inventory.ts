import type { ProductRow } from './extractor';

export const INVENTORY_STORAGE_KEY = 'stocksnap-rosita.inventory.v1';

export type InventoryMovement = {
  id: string;
  type: 'entrada';
  createdAt: string;
  productCount: number;
  units: number;
  value: number;
  rows: ProductRow[];
};

export type InventoryState = {
  version: 1;
  draftRows: ProductRow[];
  catalog: ProductRow[];
  movements: InventoryMovement[];
};

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function createEmptyInventory(): InventoryState {
  return { version: 1, draftRows: [], catalog: [], movements: [] };
}

function isInventoryState(value: unknown): value is InventoryState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<InventoryState>;
  return candidate.version === 1
    && Array.isArray(candidate.draftRows)
    && Array.isArray(candidate.catalog)
    && Array.isArray(candidate.movements);
}

export function loadInventory(storage: StorageLike): InventoryState {
  try {
    const raw = storage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return createEmptyInventory();
    const parsed: unknown = JSON.parse(raw);
    return isInventoryState(parsed) ? parsed : createEmptyInventory();
  } catch {
    return createEmptyInventory();
  }
}

export function saveInventory(storage: StorageLike, state: InventoryState): boolean {
  try {
    storage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function confirmInventoryBatch(
  currentCatalog: ProductRow[],
  rows: ProductRow[],
  movementId: string,
  createdAt: string
): { catalog: ProductRow[]; movement: InventoryMovement } {
  const catalog = currentCatalog.map((row) => ({ ...row }));

  for (const incoming of rows) {
    const key = incoming.referencia.trim();
    const matchIndex = catalog.findIndex((row) => key
      ? row.referencia.trim().toLowerCase() === key.toLowerCase()
      : row.id === incoming.id);

    if (matchIndex >= 0) {
      catalog[matchIndex] = {
        ...catalog[matchIndex],
        ...incoming,
        id: catalog[matchIndex].id,
        quantidade: catalog[matchIndex].quantidade + incoming.quantidade
      };
    } else {
      catalog.push({ ...incoming });
    }
  }

  const movementRows = rows.map((row) => ({ ...row }));
  const movement: InventoryMovement = {
    id: movementId,
    type: 'entrada',
    createdAt,
    productCount: movementRows.length,
    units: movementRows.reduce((sum, row) => sum + row.quantidade, 0),
    value: movementRows.reduce((sum, row) => sum + row.quantidade * row.precoUnitario, 0),
    rows: movementRows
  };

  return { catalog, movement };
}

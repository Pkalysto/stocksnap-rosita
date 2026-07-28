import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

describe('Weasy Gold website export', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
        clear: () => values.clear(),
        key: (index: number) => [...values.keys()][index] ?? null,
        get length() { return values.size; }
      }
    });
    document.body.innerHTML = '<div id="root"></div>';
  });

  it('opens the rosita.pt export dialog from the product actions', async () => {
    await act(async () => { await import('./main'); });

    expect(screen.getByText('Modelo')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de conteúdo' }), { target: { value: 'caixa-beppi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Analisar texto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar variante de Sandália bebé Beppi rosa' }));
    expect(screen.getAllByDisplayValue('JX 25-320')).toHaveLength(4);

    const siteButton = await screen.findByRole('button', { name: 'Site' });
    fireEvent.click(siteButton);

    const dialog = await screen.findByRole('dialog', { name: 'Exportar para rosita.pt' });
    expect(within(dialog).getByText('Weasy Gold · Produtos com variações')).toBeTruthy();
    expect(within(dialog).getByText('Tamanho PT/EU')).toBeTruthy();
    expect(within(dialog).getByText('Cor')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar definições do site' }));
    fireEvent.click(screen.getByRole('link', { name: 'Definições' }));

    const settingsDialog = await screen.findByRole('dialog', { name: 'Definições' });
    expect(within(settingsDialog).getByRole('textbox', { name: 'Serviço de IA na nuvem (URL do proxy — opcional)' })).toBeTruthy();
    expect(within(settingsDialog).getByText('Demonstração segura para o cliente')).toBeTruthy();
    expect(within(settingsDialog).getByText('Carregar ficheiro-base Weasy')).toBeTruthy();
    expect(within(settingsDialog).getByRole('button', { name: 'Usar modelo de demonstração' })).toBeTruthy();
  });
});

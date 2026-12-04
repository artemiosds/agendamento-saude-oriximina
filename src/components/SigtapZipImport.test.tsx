import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SigtapZipImport from './SigtapZipImport';

const database = vi.hoisted(() => ({ from: vi.fn(() => { throw Error('No imports or writes during listing'); }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: database }));
beforeEach(() => {
  localStorage.clear(); database.from.mockClear();
  vi.stubGlobal('indexedDB', undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('exibe competências conhecidas em 403 e reaproveita o cache sem iniciar importação', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403 });
  vi.stubGlobal('fetch', fetchMock);
  const view = render(createElement(SigtapZipImport));
  await waitFor(() => expect(screen.getByRole('combobox')).toHaveTextContent('Novembro/2026'));
  expect(screen.getByRole('button', { name: 'Baixar do GitHub e Importar' })).toBeEnabled();
  expect(screen.queryByText(/Não foi possível carregar a lista/)).not.toBeInTheDocument();
  expect(screen.queryByText('(0.0 MB)')).not.toBeInTheDocument();
  view.unmount();
  render(createElement(SigtapZipImport));
  await waitFor(() => expect(screen.getByRole('combobox')).toHaveTextContent('Novembro/2026'));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(database.from).not.toHaveBeenCalled();
});

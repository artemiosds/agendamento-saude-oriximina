import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PatientProfessionCarenessNotice } from './PatientProfessionCarenessNotice';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
afterEach(cleanup);
describe('aviso de carência na fila', () => {
  it('mostra a liberação da especialidade e unidade corretas', async () => {
    rpc.mockResolvedValue({ data: [
      { profession: 'Fisioterapia', source_unit_id: 'unit', scope: 'unidade', discharge_date: '2026-12-16', release_date: '2027-03-16' },
      { profession: 'Psicologia', source_unit_id: 'unit', scope: 'unidade', discharge_date: '2026-12-16', release_date: '2027-04-16' },
      { profession: 'Fisioterapia', source_unit_id: 'other', scope: 'unidade', discharge_date: '2026-12-16', release_date: '2027-05-16' },
    ], error: null });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PatientProfessionCarenessNotice patientId="patient" unitId="unit" specialty="Fisioterapia" compact /></QueryClientProvider>);
    expect(await screen.findByRole('status')).toHaveTextContent('liberado a partir de 16/03/2027');
    expect(screen.queryByText(/Psicologia/)).not.toBeInTheDocument();
    expect(screen.queryByText(/16\/05\/2027/)).not.toBeInTheDocument();
  });
  it('uma falha não é apresentada como ausência de carência', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Falha' } });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PatientProfessionCarenessNotice patientId="patient" unitId="unit" compact /></QueryClientProvider>);
    expect(await screen.findByRole('status')).toHaveTextContent('Carência não consultada');
  });
});

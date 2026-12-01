import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isChunkLoadError } from './chunkLoadRecovery';

describe('chunk load recovery', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it.each([
    'Failed to fetch dynamically imported module: /assets/faltasUtils-old.js',
    'Failed to fetch',
    'Loading chunk 42 failed',
    'Loading CSS chunk 42 failed',
    'Importing a module script failed.',
  ])('reconhece o formato de falha já tratado pelo sistema: %s', message => {
    expect(isChunkLoadError(new Error(message))).toBe(true);
  });

  it.each(['permission denied', 'Paciente bloqueado por faltas injustificadas', 'capacidade_esgotada'])('preserva erros de negócio: %s', message => {
    expect(isChunkLoadError({ message })).toBe(false);
  });

  function mockReload() {
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ reload } as unknown as Location);
    return reload;
  }

  it('recarrega uma vez, limita eventos repetidos e permite nova tentativa após 15 segundos', async () => {
    const reload = mockReload();
    const { maybeReloadOnce } = await import('./chunkLoadRecovery');
    expect(maybeReloadOnce()).toBe(true);
    expect(maybeReloadOnce()).toBe(false);
    vi.advanceTimersByTime(15_000);
    expect(maybeReloadOnce()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(maybeReloadOnce()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('aguarda 1200ms no modal sem criar outra recarga pelo handler global', async () => {
    const reload = mockReload();
    const { maybeReloadOnce } = await import('./chunkLoadRecovery');
    expect(maybeReloadOnce(1200)).toBe(true);
    expect(maybeReloadOnce()).toBe(false);
    vi.advanceTimersByTime(1199);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('mantém o limite após um novo carregamento do módulo', async () => {
    const reload = mockReload();
    const first = await import('./chunkLoadRecovery');
    first.maybeReloadOnce();
    vi.resetModules();
    const second = await import('./chunkLoadRecovery');
    expect(second.maybeReloadOnce()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('recupera e impede timers duplicados mesmo quando o armazenamento está indisponível', async () => {
    const reload = mockReload();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage blocked'); });
    const { maybeReloadOnce } = await import('./chunkLoadRecovery');
    expect(maybeReloadOnce(1200)).toBe(true);
    expect(maybeReloadOnce(1200)).toBe(false);
    vi.advanceTimersByTime(1200);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

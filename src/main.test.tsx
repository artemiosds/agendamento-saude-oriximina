import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { maybeReloadOnce } from '@/lib/chunkLoadRecovery';

vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: vi.fn() }) }));
vi.mock('./App.tsx', () => ({ default: () => null }));
vi.mock('@/components/ErrorBoundary', () => ({ ErrorBoundary: () => null }));
vi.mock('@/lib/phoneNormalizationMigration', () => ({ runPhoneNormalizationMigration: vi.fn() }));
vi.mock('@/lib/chunkLoadRecovery', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/chunkLoadRecovery')>(),
  maybeReloadOnce: vi.fn(() => true),
}));

describe('recuperação global dos módulos do Vite', () => {
  const listeners: Array<[string, EventListenerOrEventListenerObject]> = [];
  beforeAll(async () => {
    const register = vi.spyOn(window, 'addEventListener');
    await import('./main');
    for (const [name, listener] of register.mock.calls) {
      if (['vite:preloadError', 'unhandledrejection', 'error'].includes(name)) listeners.push([name, listener]);
    }
    register.mockRestore();
  });
  beforeEach(() => {
    vi.mocked(maybeReloadOnce).mockClear().mockReturnValue(true);
  });
  afterAll(() => {
    for (const [name, listener] of listeners) window.removeEventListener(name, listener);
  });

  it('captura o preloadError antes dos catches locais e inicia a recuperação', () => {
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    expect(maybeReloadOnce).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('preserva a rejeição original quando não pode iniciar outra recarga', () => {
    vi.mocked(maybeReloadOnce).mockReturnValue(false);
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('continua recuperando rejeições não capturadas', () => {
    const event = new Event('unhandledrejection', { cancelable: true });
    Object.defineProperty(event, 'reason', { value: new Error('Failed to fetch dynamically imported module: /assets/old.js') });
    window.dispatchEvent(event);
    expect(maybeReloadOnce).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('continua recuperando erros globais de chunk sem interceptar erros de negócio', () => {
    const ordinary = new ErrorEvent('error', { message: 'Paciente bloqueado por faltas injustificadas', cancelable: true });
    window.dispatchEvent(ordinary);
    expect(maybeReloadOnce).not.toHaveBeenCalled();
    expect(ordinary.defaultPrevented).toBe(false);
    const chunk = new ErrorEvent('error', { message: 'Loading chunk 42 failed', cancelable: true });
    window.dispatchEvent(chunk);
    expect(maybeReloadOnce).toHaveBeenCalledTimes(1);
    expect(chunk.defaultPrevented).toBe(true);
  });
});

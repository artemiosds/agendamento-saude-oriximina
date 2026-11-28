import { afterEach, describe, expect, it, vi } from 'vitest';
import { carregarVozPainel, escolherVozPainel, textoChamadaPainel, instrucaoDestinoPainel } from './painelVoice';

const voice = (name: string, lang = 'pt-BR', isDefault = false) => ({ name, lang, default: isDefault } as SpeechSynthesisVoice);
afterEach(() => vi.useRealTimers());
describe('voz do painel', () => {
  it('prioriza voz natural brasileira e Google antes da voz básica do sistema', () => {
    const basic = voice('Microsoft Maria', 'pt-BR', true);
    const google = voice('Google português do Brasil');
    const natural = voice('Microsoft Francisca Online (Natural)');
    expect(escolherVozPainel([basic, google])).toBe(google);
    expect(escolherVozPainel([basic, google, natural])).toBe(natural);
    expect(escolherVozPainel([voice('Natural', 'pt-PT'), basic])).toBe(basic);
    expect(escolherVozPainel([voice('English', 'en-US')])).toBeUndefined();
  });
  it('aguarda a lista assíncrona do Chrome sem substituir outros listeners', async () => {
    vi.useFakeTimers();
    const target = new EventTarget();
    let voices: SpeechSynthesisVoice[] = [];
    const other = vi.fn(); target.addEventListener('voiceschanged', other);
    const synth = Object.assign(target, { getVoices: () => voices }) as unknown as SpeechSynthesis;
    const pending = carregarVozPainel(synth, new AbortController().signal);
    voices = [voice('Google português do Brasil')]; target.dispatchEvent(new Event('voiceschanged'));
    expect(await pending).toBe(voices[0]); expect(other).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('limita espera e libera listeners ao cancelar uma chamada', async () => {
    vi.useFakeTimers();
    const target = new EventTarget();
    const synth = Object.assign(target, { getVoices: () => [] }) as unknown as SpeechSynthesis;
    const pending = carregarVozPainel(synth, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(1200); expect(await pending).toBeUndefined();
    const controller = new AbortController();
    const cancelled = carregarVozPainel(synth, controller.signal);
    const assertion = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort(); await assertion; expect(vi.getTimerCount()).toBe(0);
  });
  it.each([
    ['TRIAGEM', 'à triagem'],
    ['triagem 2', 'à triagem 2'],
    ['CONSULTÓRIO 2', 'ao consultório 2'],
    ['Consultório 4', 'ao Consultório 4'],
    ['CONSULTORIO 6', 'ao consultorio 6'],
    ['SALA 3', 'à sala 3'],
    ['RECEPÇÃO', 'à recepção'],
    ['RECEPCAO', 'à recepcao'],
    ['FARMÁCIA', 'à farmácia'],
    ['ENFERMAGEM', 'à enfermagem'],
    ['AVALIAÇÃO DE ENFERMAGEM', 'à avaliação de enfermagem'],
    ['GUICHÊ 1', 'ao guichê 1'],
    ['LABORATÓRIO', 'ao laboratório'],
    ['À TRIAGEM', 'à triagem'],
    ['AO CONSULTÓRIO 2', 'ao consultório 2'],
    ['A SALA 3', 'à sala 3'],
    ['OS CONSULTÓRIOS', 'aos consultórios'],
    ['SALAS 1 E 2', 'às salas 1 e 2'],
    ['CER II', 'ao local indicado: cer ii'],
    ['  TRIAGEM   1  ', 'à triagem 1'],
    ['Salada de testes', 'ao local indicado: Salada de testes'],
  ])('locução correta e sem duplicação para %s', (local,expected) => {
    expect(textoChamadaPainel('  JOÃO   DA SILVA  ', local)).toBe('joão da silva, dirija-se '+expected+'.');
  });
  it('compartilha a concordância com o texto visual sem alterar o local recebido',()=>{
    expect(instrucaoDestinoPainel('TRIAGEM')).toEqual({prefixo:'Dirija-se à',destino:'TRIAGEM'});
    expect(instrucaoDestinoPainel('CONSULTÓRIO 2')).toEqual({prefixo:'Dirija-se ao',destino:'CONSULTÓRIO 2'});
    expect(instrucaoDestinoPainel('À TRIAGEM')).toEqual({prefixo:'Dirija-se à',destino:'TRIAGEM'});
  });
});

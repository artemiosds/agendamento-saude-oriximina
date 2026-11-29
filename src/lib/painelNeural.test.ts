import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:vi.fn()}}}));
import {anunciarMp3ComFallback} from './painelNeural';
import {PainelMp3Player} from './painelMp3';
const signal=new AbortController().signal;
const request=vi.fn(async()=>new ArrayBuffer(128));
const player=()=>({sayNeural:vi.fn(async()=>{}),say:vi.fn(async()=>{}),playBell:vi.fn(async()=>{})});
describe('reserva neural somente MP3',()=>{
 it('mantém local sem sessão, sem qualquer chamada externa',async()=>{const p=player();const native=vi.fn();expect(await anunciarMp3ComFallback(p as unknown as PainelMp3Player,'teste',signal,null,native,true)).toBe('local');expect(p.sayNeural).not.toHaveBeenCalled();expect(p.say).toHaveBeenCalledOnce();expect(native).not.toHaveBeenCalled();});
 it('usa neural quando disponível, sem síntese nativa',async()=>{const p=player();const native=vi.fn();expect(await anunciarMp3ComFallback(p as unknown as PainelMp3Player,'teste',signal,request,native,true)).toBe('neural');expect(p.say).not.toHaveBeenCalled();expect(native).not.toHaveBeenCalled();});
 it('rede indisponível usa a voz nativa e, sem voz, preserva MP3 local',async()=>{const p=player();p.sayNeural.mockRejectedValue(new Error('timeout'));const native=vi.fn(async()=>{});expect(await anunciarMp3ComFallback(p as unknown as PainelMp3Player,'teste',signal,request,native,true)).toBe('navegador');expect(native).toHaveBeenCalledOnce();expect(p.say).not.toHaveBeenCalled();expect(await anunciarMp3ComFallback(p as unknown as PainelMp3Player,'teste',signal,request,native,false)).toBe('local');expect(p.say).toHaveBeenCalledOnce();});
 it('não inicia reserva se a chamada foi cancelada',async()=>{const p=player();p.sayNeural.mockRejectedValue(new DOMException('cancelado','AbortError'));const native=vi.fn();await expect(anunciarMp3ComFallback(p as unknown as PainelMp3Player,'teste',signal,request,native,true)).rejects.toMatchObject({name:'AbortError'});expect(native).not.toHaveBeenCalled();expect(p.say).not.toHaveBeenCalled();});
});
class AudioStub extends EventTarget{src='';muted=true;volume=0;preload='';play=vi.fn(async()=>{});pause=vi.fn();load=vi.fn();removeAttribute=vi.fn(()=>{this.src='';});}
describe('limite de síntese neural',()=>{
 beforeEach(()=>vi.useFakeTimers());afterEach(()=>vi.useRealTimers());
 it('cancela a requisição em 3 segundos mesmo sem resposta e não inicia áudio',async()=>{
  const a=new AudioStub(),p=new PainelMp3Player(a as unknown as HTMLAudioElement);let upstream:AbortSignal|undefined;
  const job=p.sayNeural('teste',signal,(_t,s)=>{upstream=s;return new Promise(()=>{});});
  const check=expect(job).rejects.toThrow('Tempo limite neural');await vi.advanceTimersByTimeAsync(3000);await check;expect(upstream?.aborted).toBe(true);expect(a.play).not.toHaveBeenCalled();p.dispose();expect(vi.getTimerCount()).toBe(0);
 });
});

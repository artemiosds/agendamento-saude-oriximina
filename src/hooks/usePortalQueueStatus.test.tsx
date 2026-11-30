import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {usePortalQueueStatus} from './usePortalQueueStatus';
const f=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),remove:vi.fn(),warning:vi.fn(),subscriptions:[] as any[],receive:null as null|((payload:any)=>void)}));
vi.mock('sonner',()=>({toast:{warning:f.warning}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:(...args:any[])=>f.rpc(...args),from:f.from,removeChannel:f.remove,channel:()=>{const channel:any={on:(_event:any,filter:any,callback:any)=>{f.subscriptions.push(filter);f.receive=callback;return channel;},subscribe:()=>channel};return channel;}}}));
const row={id:'f1',paciente_id:'p1',unidade_id:'u1',posicao:13004,posicao_real:4,total_aguardando:29,status:'aguardando',hora_chegada:'08:00',setor:'Recepção',profissional_id:''};
beforeEach(()=>{vi.clearAllMocks();f.subscriptions=[];f.receive=null;f.rpc.mockResolvedValue({data:[row],error:null});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});
it('usa somente a RPC para posição e mantém os dois eventos restritos ao paciente',async()=>{
 const {result}=renderHook(()=>usePortalQueueStatus('p1',true));
 await waitFor(()=>expect(result.current.rows[0]?.posicao_real).toBe(4));
 expect(f.rpc).toHaveBeenCalledWith('get_portal_queue_status');expect(f.from).not.toHaveBeenCalled();
 expect(f.subscriptions).toHaveLength(2);expect(f.subscriptions.every(s=>s.filter==='paciente_id=eq.p1')).toBe(true);
 expect(result.current.rows[0]).not.toHaveProperty('posicao');
});
it('limpa a identidade anterior e ignora resposta atrasada depois da troca de paciente',async()=>{
 let finish!:(value:any)=>void;f.rpc.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const {result,rerender}=renderHook(({id})=>usePortalQueueStatus(id,true),{initialProps:{id:'p1'}});
 rerender({id:'p2'});await waitFor(()=>expect(result.current.loading).toBe(false));
 await act(async()=>finish({data:[row],error:null}));
 expect(result.current.rows).toEqual([]);
});
it('nega carregamento sem permissão e encerra a inscrição ao revogar',async()=>{
 const {result,rerender}=renderHook(({enabled})=>usePortalQueueStatus('p1',enabled),{initialProps:{enabled:false}});
 expect(f.rpc).not.toHaveBeenCalled();rerender({enabled:true});await waitFor(()=>expect(result.current.rows).toHaveLength(1));
 rerender({enabled:false});expect(result.current.rows).toEqual([]);expect(f.remove).toHaveBeenCalledTimes(1);
});
it('reconcilia por foco e descarta o ordinal anterior se a conexão falhar',async()=>{
 const {result}=renderHook(()=>usePortalQueueStatus('p1',true));await waitFor(()=>expect(result.current.rows).toHaveLength(1));
 f.rpc.mockResolvedValueOnce({data:null,error:new Error('offline')});act(()=>window.dispatchEvent(new Event('focus')));
 await waitFor(()=>expect(result.current.error).toBe(true));expect(result.current.rows[0].posicao_real).toBeNull();
 f.rpc.mockResolvedValueOnce({data:[{...row,posicao_real:3,total_aguardando:28}],error:null});act(()=>window.dispatchEvent(new Event('online')));
 await waitFor(()=>expect(result.current.rows[0].posicao_real).toBe(3));expect(result.current.error).toBe(false);
});
it('notifica a chamada uma única vez e mantém em atendimento visível sem posição de espera',async()=>{
 const {result}=renderHook(()=>usePortalQueueStatus('p1',true));await waitFor(()=>expect(result.current.rows).toHaveLength(1));
 f.rpc.mockResolvedValue({data:[{...row,status:'chamado'}],error:null});
 act(()=>f.receive?.({new:{...row,status:'chamado'}}));await waitFor(()=>expect(result.current.rows[0].status).toBe('chamado'));
 act(()=>f.receive?.({new:{...row,status:'chamado'}}));await waitFor(()=>expect(f.rpc).toHaveBeenCalledTimes(3));
 expect(f.warning).toHaveBeenCalledTimes(1);
 f.rpc.mockResolvedValue({data:[{...row,status:'em_atendimento',posicao_real:null,total_aguardando:28}],error:null});
 act(()=>f.receive?.({new:{...row,status:'em_atendimento'}}));await waitFor(()=>expect(result.current.rows[0].status).toBe('em_atendimento'));
 expect(result.current.rows[0].posicao_real).toBeNull();
});

it('recalcula após 15 segundos e suspende consultas periódicas com a página oculta',async()=>{
 vi.useFakeTimers();
 const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
 const {result}=renderHook(()=>usePortalQueueStatus('p1',true));await act(async()=>{});
 expect(result.current.rows[0].posicao_real).toBe(4);
 f.rpc.mockResolvedValue({data:[{...row,posicao_real:3,total_aguardando:28}],error:null});
 await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});expect(result.current.rows[0].posicao_real).toBe(3);
 const calls=f.rpc.mock.calls.length;visibility.mockReturnValue('hidden');
 await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});expect(f.rpc).toHaveBeenCalledTimes(calls);
});
it('resposta antiga não desfaz a chamada recebida durante uma consulta em andamento',async()=>{
 const {result}=renderHook(()=>usePortalQueueStatus('p1',true));await waitFor(()=>expect(result.current.rows).toHaveLength(1));
 let finish!:(value:any)=>void;f.rpc.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 act(()=>window.dispatchEvent(new Event('focus')));
 f.rpc.mockResolvedValue({data:[{...row,status:'chamado',posicao_real:1}],error:null});
 act(()=>f.receive?.({new:{...row,status:'chamado'}}));
 expect(result.current.rows[0].status).toBe('chamado');expect(result.current.rows[0].posicao_real).toBeNull();
 await act(async()=>finish({data:[row],error:null}));
 await waitFor(()=>expect(result.current.rows[0].posicao_real).toBe(1));expect(result.current.rows[0].status).toBe('chamado');
 expect(f.warning).toHaveBeenCalledTimes(1);
});
it('ignora eventos de outro paciente e fecha a inscrição ao desmontar',async()=>{
 const {result,unmount}=renderHook(()=>usePortalQueueStatus('p1',true));await waitFor(()=>expect(result.current.rows).toHaveLength(1));
 const calls=f.rpc.mock.calls.length;act(()=>f.receive?.({new:{...row,paciente_id:'foreign',status:'chamado'}}));
 expect(f.rpc).toHaveBeenCalledTimes(calls);expect(f.warning).not.toHaveBeenCalled();
 unmount();expect(f.remove).toHaveBeenCalledTimes(1);f.receive?.({new:{...row,status:'chamado'}});expect(f.rpc).toHaveBeenCalledTimes(calls);
});

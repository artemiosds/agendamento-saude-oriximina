import { supabase } from '@/integrations/supabase/client';
import type { PainelMp3Player } from './painelMp3';

/** Never call from the native mode or from an unauthenticated TV. */
export async function requestPainelNeural(text:string, unidadeId:string, authUserId:string, signal:AbortSignal):Promise<ArrayBuffer>{
  if(signal.aborted)throw new DOMException('Áudio cancelado','AbortError');
  const {data,error}=await supabase.auth.getSession();
  if(signal.aborted)throw new DOMException('Áudio cancelado','AbortError');
  if(error||!data.session?.access_token||data.session.user.id!==authUserId)throw new Error('Sessão neural indisponível');
  const url=import.meta.env.VITE_SUPABASE_URL;
  const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const response=await fetch(url.replace(/\/+$/,'')+'/functions/v1/painel-voice-tts',{
    method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:key,'Content-Type':'application/json'},
    body:JSON.stringify({text,unidadeId}),signal,cache:'no-store',
  });
  if(!response.ok||!/^audio\/mpeg(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw new Error('Voz neural indisponível');
  const max=512000;
  const length=Number(response.headers.get('content-length')||0);
  if(length>max)throw new Error('Áudio excedeu o limite');
  // Bound the stream before building a Blob. Older TV browsers may not expose getReader.
  if(!response.body?.getReader){const bytes=await response.arrayBuffer();if(bytes.byteLength>max)throw new Error('Áudio excedeu o limite');return bytes;}
  const reader=response.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;if(signal.aborted)throw new DOMException('Áudio cancelado','AbortError');total+=value.length;if(total>max)throw new Error('Áudio excedeu o limite');chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes.buffer;
  }finally{try{void reader.cancel().catch(()=>{});}catch{/* closed stream */}reader.releaseLock();}
}
type NeuralRequest=(text:string,signal:AbortSignal)=>Promise<ArrayBuffer>;
/** A single call; only the MP3 branch invokes this. Browser fallback does not change saved preference.
 * The offline worker stays available on TVs without usable Web Speech or a staff session. */
export async function anunciarMp3ComFallback(player:PainelMp3Player,text:string,signal:AbortSignal,request:NeuralRequest|null,native:(text:string,signal:AbortSignal)=>Promise<void>,nativeAvailable:boolean):Promise<'neural'|'navegador'|'local'>{
  if(signal.aborted)throw new DOMException('Áudio cancelado','AbortError');
  if(!request){await player.say(text,signal);return 'local';}
  try{await player.sayNeural(text,signal,request);return 'neural';}
  catch(error){if(signal.aborted||(error as Error)?.name==='AbortError')throw error;}
  if(nativeAvailable){
    try{await player.playBell(signal);await native(text,signal);return 'navegador';}
    catch(error){if(signal.aborted||(error as Error)?.name==='AbortError')throw error;}
  }
  await player.say(text,signal);return 'local';
}

type Dependencies={env:(name:string)=>string|undefined;fetcher:typeof fetch;now?:()=>number};
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const json=(code:number,error:string)=>new Response(JSON.stringify({error}),{status:code,headers:{...headers,"Content-Type":"application/json"}});
export function sanitizePainelText(value:unknown):string|null{
  if(typeof value!=="string")return null;
  const text=value.replace(/[\p{Cc}\p{Cf}]/gu," ").replace(/\s+/g," ").trim();
  if(!text||text.length>200)return null;
  // Only the existing call phrase or the fixed test, not an arbitrary paid TTS proxy.
  if(text==="Teste de voz do painel de chamadas.")return text;
  return /^[\p{L}\p{M}\p{N} .'’-]{1,150}, dirija-se (?:ao|à|aos|às) [\p{L}\p{M}\p{N} .'’():/ºª–-]{1,140}\.$/iu.test(text)?text:null;
}
export function createPainelVoiceHandler({env,fetcher,now=Date.now}:Dependencies){
  const windows=new Map<string,{start:number;count:number}>();
  const allow=(key:string,max:number)=>{
    const time=now();const previous=windows.get(key);
    if(!previous||time-previous.start>=60000){
      for(const [id,w] of windows)if(time-w.start>=60000)windows.delete(id);
      if(windows.size>=1000&&!windows.has(key))return false;
      windows.set(key,{start:time,count:1});return true;
    }
    if(previous.count>=max)return false;previous.count++;return true;
  };
  return async(req:Request):Promise<Response>=>{
    if(req.method==="OPTIONS")return new Response(null,{headers});
    if(req.method!=="POST")return json(405,"method_not_allowed");
    const token=req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if(!token)return json(401,"unauthorized");
    // Explicit operator opt-in before any name is transmitted to a third party.
    const providerKey=env("PAINEL_OPENAI_API_KEY");
    if(env("PAINEL_NEURAL_ENABLED")!=="true"||!providerKey)return json(503,"neural_disabled");
    const url=env("SUPABASE_URL")?.replace(/\/+$/,""),service=env("SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!service)return json(503,"configuration_error");
    let body:Record<string,unknown>;
    try{
      if(Number(req.headers.get("content-length")||0)>2048)return json(413,"payload_too_large");
      const reader=req.body?.getReader();if(!reader)return json(400,"invalid_body");
      const chunks:Uint8Array[]=[];let size=0;
      try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>2048)return json(413,"payload_too_large");chunks.push(r.value);}}finally{try{void reader.cancel().catch(()=>{});}catch{/* closed */}reader.releaseLock();}
      const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
      body=JSON.parse(new TextDecoder().decode(bytes));if(!body||typeof body!=="object"||Array.isArray(body))return json(400,"invalid_body");
    }catch{return json(400,"invalid_body");}
    const text=sanitizePainelText(body.text);
    if(!text)return json(400,"invalid_text");
    if(body.unidadeId!=null&&(typeof body.unidadeId!=="string"||! /^[a-zA-Z0-9_-]{1,100}$/.test(body.unidadeId)))return json(400,"invalid_unit");
    const controller=new AbortController();const abort=()=>controller.abort();
    req.signal.addEventListener("abort",abort,{once:true});if(req.signal.aborted)abort();
    const timer=setTimeout(abort,2600);let streaming=false;
    try{
      const auth=await fetcher(url+"/auth/v1/user",{headers:{apikey:service,Authorization:"Bearer "+token},signal:controller.signal});
      if(!auth.ok)return json(401,"unauthorized");
      const user=await auth.json();if(typeof user.id!=="string"||user.is_anonymous)return json(401,"unauthorized");
      const endpoint=new URL(url+"/rest/v1/funcionarios");endpoint.searchParams.set("select","id,usuario,role,unidade_id,ativo");endpoint.searchParams.set("auth_user_id","eq."+user.id);endpoint.searchParams.set("ativo","eq.true");endpoint.searchParams.set("limit","2");
      const staff=await fetcher(endpoint,{headers:{apikey:service,Authorization:"Bearer "+service},signal:controller.signal});
      if(!staff.ok)return json(403,"forbidden");
      const rows=await staff.json();if(!Array.isArray(rows)||rows.length!==1||rows[0].ativo!==true)return json(403,"forbidden");
      const actor=rows[0];const unit=body.unidadeId||actor.unidade_id;
      if(!unit||!(actor.unidade_id===unit||(actor.usuario==="admin.sms"&&actor.role==="master")))return json(403,"forbidden");
      // Per-isolate rate protection; provider project budget remains necessary.
      if(!allow("global",120)||!allow("staff:"+actor.id,40))return json(429,"rate_limit");
      const response=await fetcher("https://api.openai.com/v1/audio/speech",{method:"POST",headers:{Authorization:"Bearer "+providerKey,"Content-Type":"application/json"},body:JSON.stringify({model:"gpt-4o-mini-tts",voice:"nova",input:text,response_format:"mp3",instructions:"Fale exclusivamente o texto fornecido, em português brasileiro, com voz feminina, clara, calma, institucional e natural. Respeite os nomes, as pausas e o destino. Não acrescente palavras."}),signal:controller.signal});
      if(!response.ok||!response.body||!/^audio\/(?:mpeg|mp3)(?:\s*;|$)/i.test(response.headers.get("content-type")||""))return json(502,"provider_unavailable");
      // Transfer the bounded stream; keep timeout/cancellation active until consumed.
      const reader=response.body.getReader();let total=0;
      const cleanup=()=>{clearTimeout(timer);req.signal.removeEventListener("abort",abort);};
      const stream=new ReadableStream<Uint8Array>({
        async pull(out){try{const r=await reader.read();if(r.done){cleanup();out.close();return;}total+=r.value.length;if(total>512000)throw Error("audio_limit");out.enqueue(r.value);}catch(e){controller.abort();cleanup();out.error(e);}},
        cancel(){controller.abort();cleanup();return reader.cancel().catch(()=>{});},
      });
      // Do not clear the upstream timeout on the streaming return.
      streaming=true;return new Response(stream,{headers:{...headers,"Content-Type":"audio/mpeg"}});
    }catch{return json(503,"neural_unavailable");}
    finally{
      // Keep timer until stream completion only for successful response.
      // All unsuccessful requests are bounded by the same timer.
      if(!streaming){controller.abort();clearTimeout(timer);req.signal.removeEventListener("abort",abort);}
    }
  };
}

import {createPainelVoiceHandler,sanitizePainelText} from "./handler.ts";
function assert(ok:unknown,message="assertion failed"){if(!ok)throw Error(message);}
const phrase="joão exemplo, dirija-se à triagem.";
const env=(k:string)=>({PAINEL_NEURAL_ENABLED:"true",PAINEL_OPENAI_API_KEY:"test-key",SUPABASE_URL:"https://db.example",SUPABASE_SERVICE_ROLE_KEY:"test-service"} as Record<string,string>)[k];
const req=(body:unknown,token="test-user")=>new Request("https://edge.example",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
Deno.test("sanitiza, limita e recusa frase arbitrária",()=>{assert(sanitizePainelText(phrase)===phrase);assert(sanitizePainelText("Teste de voz do painel de chamadas.")!==null);assert(sanitizePainelText("x".repeat(201))===null);assert(sanitizePainelText("texto arbitrário")===null);});
Deno.test("desativado não consulta nem transmite dados",async()=>{let calls=0;const handler=createPainelVoiceHandler({env:()=>undefined,fetcher:(()=>{calls++;throw Error("unexpected");}) as typeof fetch});assert((await handler(req({text:phrase,unidadeId:"u1"}))).status===503);assert(calls===0);});
Deno.test("nega unidade diferente; transmite apenas texto necessário e retorna áudio privado",async()=>{
 let external=0;const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const u=String(input);
  if(u.includes("/auth/v1/user"))return Response.json({id:"uid"});
  if(u.includes("/rest/v1/funcionarios"))return Response.json([{id:"actor",usuario:"recepcao",role:"recepcao",unidade_id:"u1",ativo:true}]);
  external++;const body=JSON.parse(String(init?.body));assert(body.input===phrase);assert(body.voice==="nova");assert(!("unidadeId" in body));return new Response(new Uint8Array(128),{headers:{"Content-Type":"audio/mpeg"}});
 }) as typeof fetch;
 const handler=createPainelVoiceHandler({env,fetcher});
 assert((await handler(req({text:phrase,unidadeId:"u2"}))).status===403);assert(external===0);
 const result=await handler(req({text:phrase,unidadeId:"u1"}));assert(result.ok);assert(result.headers.get("Content-Type")==="audio/mpeg");assert(result.headers.get("Cache-Control")?.includes("no-store"));assert((await result.arrayBuffer()).byteLength===128);assert(external===1);
});

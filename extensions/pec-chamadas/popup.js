import {BRIDGE_PATH,TOKEN_RE,webPage} from './protocol.js';
const $=id=>document.getElementById(id);
const buttons=[ $('app'),$('pec'),$('stop') ];
async function state(){
  const s=await chrome.runtime.sendMessage({type:'get-state'});
  $('state').textContent=(s.app?'Sistema vinculado':'Sistema não vinculado')+' • '+(s.pec?'PEC ativado':'PEC não ativado');
}
let tab;
async function configure(type){
  const page=webPage(tab?.url);
  const token=$('token').value.trim();
  if(!page || (type==='pair-app' && (page.protocol!=='https:'||page.pathname!==BRIDGE_PATH||!TOKEN_RE.test(token)))) {
    $('status').textContent='Abra a tela /integracao-pec do sistema e informe o código válido.';return;
  }
  if(type==='pair-pec' && page.pathname===BRIDGE_PATH){$('status').textContent='Abra a lista de atendimentos do PEC.';return;}
  const granted=await chrome.permissions.request({origins:[page.protocol+'//'+page.hostname+'/*']});
  if(!granted){$('status').textContent='Permissão não concedida.';return;}
  const result=await chrome.runtime.sendMessage({type,tabId:tab.id,page:{origin:page.origin,pathname:page.pathname},...(type==='pair-app'?{token}:{})});
  $('token').value='';
  $('status').textContent=result.status==='ok'?'Configuração concluída.':'Não foi possível vincular. Confira a sessão e o código.';
}
async function run(task){
  buttons.forEach(b=>b.disabled=true);
  $('status').textContent='';
  try{await task();await state();}catch{$('status').textContent='Falha de comunicação. Tente novamente.';}
  finally{buttons.forEach(b=>b.disabled=false);}
}
$('app').onclick=()=>run(()=>configure('pair-app'));
$('pec').onclick=()=>run(()=>configure('pair-pec'));
$('stop').onclick=()=>run(async()=>{await chrome.runtime.sendMessage({type:'disconnect'});$('token').value='';$('status').textContent='Desconectado.';});
buttons.forEach(b=>b.disabled=true);
Promise.all([state(),chrome.tabs.query({active:true,currentWindow:true}).then(t=>{tab=t[0];})]).catch(()=>{$('status').textContent='Não foi possível verificar a conexão.';}).finally(()=>buttons.forEach(b=>b.disabled=false));

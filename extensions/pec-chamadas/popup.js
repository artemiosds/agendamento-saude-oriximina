import {BRIDGE_PATH,TOKEN_RE,webPage} from './protocol.js';
const $=id=>document.getElementById(id);
const buttons=[ $('app'),$('pec'),$('stop') ];
let confirmedRoom='',available=false,running=false;
function controls(){
  buttons.forEach(b=>b.disabled=running);
  $('room').disabled=running||!available;
  $('save-room').disabled=running||!available||!$('room').value||$('room').value===confirmedRoom;
}
function renderRooms(result){
  const room=$('room');
  room.replaceChildren(new Option('Selecione a sala',''));
  available=false;confirmedRoom='';
  if(result?.status==='ready'){
    result.rooms.forEach(r=>room.add(new Option(r.nome,r.id)));
    confirmedRoom=result.roomId;room.value=confirmedRoom;available=result.rooms.length>0;
    $('unit').textContent=result.unitName;
    $('destination-status').textContent=confirmedRoom?'Destino confirmado: '+room.selectedOptions[0].textContent:
      available?'Selecione e confirme o consultório antes da chamada.':'Nenhuma sala ativa nesta unidade.';
  }else{
    $('unit').textContent='';
    $('destination-status').textContent='Não foi possível consultar as salas. Confira a autorização e a versão publicada do sistema.';
  }
  controls();
}
async function state(){
  const s=await chrome.runtime.sendMessage({type:'get-state'});
  $('state').textContent=(s.app?'Sistema vinculado':'Sistema não vinculado')+' • '+(s.pec?'PEC ativado':'PEC não ativado');
  $('destinations').hidden=!s.app;
  if(s.app) renderRooms(await chrome.runtime.sendMessage({type:'rooms'}));
  else renderRooms(null);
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
  running=true;controls();
  $('status').textContent='';
  try{await task();await state();}catch{$('status').textContent='Falha de comunicação. Tente novamente.';}
  finally{running=false;controls();}
}
$('room').onchange=controls;
$('save-room').onclick=()=>run(async()=>{
  const roomId=$('room').value;
  const result=await chrome.runtime.sendMessage({type:'select-room',roomId});
  $('status').textContent=result.status==='ready'&&result.roomId===roomId?'Consultório atualizado.':'Não foi possível alterar o destino. Confira a sessão.';
});
$('app').onclick=()=>run(()=>configure('pair-app'));
$('pec').onclick=()=>run(()=>configure('pair-pec'));
$('stop').onclick=()=>run(async()=>{await chrome.runtime.sendMessage({type:'disconnect'});$('token').value='';$('status').textContent='Desconectado.';});
running=true;controls();
Promise.all([state(),chrome.tabs.query({active:true,currentWindow:true}).then(t=>{tab=t[0];})]).catch(()=>{$('status').textContent='Não foi possível verificar a conexão.';}).finally(()=>{running=false;controls();});


import { BRIDGE_PATH, BRIDGE_CHANNEL, TOKEN_RE, webPage, validName, samePage, validStatus } from './protocol.js';
const storage = chrome.storage.session;
const read = async () => (await storage.get('pairing')).pairing || {};
let busy = false;
async function inject(tabId) {
  await chrome.scripting.executeScript({target:{tabId},files:['content.js']});
}
async function connect(message, sender) {
  // Configuration requests come only from our own popup, never from a web content script.
  if (sender.tab || sender.url !== chrome.runtime.getURL('popup.html')) return {status:'bloqueado'};
  const current = await read();
  if (message.type === 'disconnect') {
    await storage.remove('pairing');
    if (current.pec) await chrome.tabs.sendMessage(current.pec.tabId,{type:'pec-stop'}).catch(()=>{});
    return {status:'ok'};
  }
  const tab = await chrome.tabs.get(message.tabId);
  const u = webPage(tab.url);
  if (!u || !samePage(tab.url, message.page)) return {status:'bloqueado'};
  const scope = {tabId:tab.id,origin:u.origin,pathname:u.pathname};
  if (message.type === 'pair-app') {
    if (u.protocol !== 'https:' || u.pathname !== BRIDGE_PATH || !TOKEN_RE.test(message.token)) return {status:'bloqueado'};
    const app = {...scope,token:message.token};
    if (await relay(app,{type:'ping'}) !== 'ready') return {status:'desconectado'};
    await storage.set({pairing:{...current,app}});
  } else if (message.type === 'pair-pec') {
    if (!current.app || scope.origin === current.app.origin || scope.pathname === BRIDGE_PATH) return {status:'bloqueado'};
    if (await relay(current.app,{type:'ping'}) !== 'ready') return {status:'desconectado'};
    if (current.pec) await chrome.tabs.sendMessage(current.pec.tabId,{type:'pec-stop'}).catch(()=>{});
    await storage.set({pairing:{...current,pec:scope}});
    try { await inject(tab.id); } catch { await storage.set({pairing:{app:current.app}}); return {status:'erro'}; }
  }
  return {status:'ok'};
}
async function relay(app, request) {
  try {
    const tab = await chrome.tabs.get(app.tabId);
    if (!samePage(tab.url,app)) return 'desconectado';
    const response = await chrome.scripting.executeScript({
      target:{tabId:app.tabId},
      func:(origin,pathname,channel,token,request)=>{
        if (location.origin!==origin || location.pathname!==pathname) return 'desconectado';
        const id=crypto.randomUUID();
        return new Promise(resolve=>{
          const finish=status=>{clearTimeout(timer);window.removeEventListener('message',onMessage);resolve(status);};
          const onMessage=e=>{
            if(e.source===window && e.origin===origin && e.data?.channel===channel &&
              e.data?.direction==='response' && e.data?.id===id) finish(e.data.status);
          };
          const timer=setTimeout(()=>finish('nao_confirmada'),16000);
          window.addEventListener('message',onMessage);
          window.postMessage({channel,direction:'request',id,token,...request},origin);
        });
      },args:[app.origin,app.pathname,BRIDGE_CHANNEL,app.token,request]
    });
    return response[0]?.result;
  } catch { return 'desconectado'; }
}
async function handle(message,sender) {
  if (!sender.tab) {
    if (message.type==='get-state' && sender.url===chrome.runtime.getURL('popup.html')) {
      const pair=await read();return {app:!!pair.app,pec:!!pair.pec};
    }
    if (['pair-app','pair-pec','disconnect'].includes(message.type)) return connect(message,sender);
    return {status:'bloqueado'};
  }
  if (message.type!=='pec-call' || sender.frameId!==0 || !validName(message.name)) return {status:'bloqueado'};
  const {app,pec}=await read();
  if (!app || !pec || sender.tab.id!==pec.tabId || !samePage(sender.url,pec)) return {status:'desconectado'};
  if (busy) return {status:'ocupado'};
  busy=true;
  try {
    const status=await relay(app,{type:'call',name:message.name.trim()});
    return {status:validStatus(status)?status:'nao_confirmada'};
  } finally {busy=false;}
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(!message || typeof message.type!=='string') return false;
  handle(message,sender).then(respond,()=>respond({status:'erro'}));return true;
});
chrome.tabs.onUpdated.addListener(async (id,change,tab)=>{
  if (!change.url && change.status!=='complete') return;
  const {pec}=await read();
  if(pec?.tabId!==id) return;
  if (samePage(tab.url,pec) && change.status==='complete') await inject(id).catch(()=>{});
  else if(!samePage(tab.url,pec)) await chrome.tabs.sendMessage(id,{type:'pec-stop'}).catch(()=>{});
});
chrome.tabs.onRemoved.addListener(async id=>{
  const pair=await read();
  if(pair.app?.tabId===id) {
    await storage.remove('pairing');
    if(pair.pec) await chrome.tabs.sendMessage(pair.pec.tabId,{type:'pec-stop'}).catch(()=>{});
  } else if(pair.pec?.tabId===id) await storage.set({pairing:{app:pair.app}});
});

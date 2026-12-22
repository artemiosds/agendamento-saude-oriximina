(()=>{
  // Isolated world; no access to credentials, cookies, internal APIs or clinical fields.
  if(globalThis.__oriximinaPecStop) globalThis.__oriximinaPecStop();
  const initial=location.origin+location.pathname;
  const labels=new Set(['paciente','nome do paciente','cidadao','nome do cidadao']);
  const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const validName=s=>typeof s==='string'&&s.length>=2&&s.length<=150&&/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]*$/u.test(s)&&/\p{L}/u.test(s.slice(1));
  const buttons=new Map();
  let timer,stopped=false,busy=false;
  function nameOf(cell){
    // Only the identified name cell, never the whole row. Reject ambiguous or mixed fields.
    const parts=[];
    const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode, parent=node.parentElement;
      if(!parent||parent.closest('[data-oriximina-call],button,[role=button],input,select,textarea,[hidden],[aria-hidden=true]'))continue;
      let visible=true;
      for(let el=parent;el&&cell.contains(el);el=el.parentElement){
        const css=getComputedStyle(el);
        if(css.display==='none'||css.visibility!=='visible'||!el.getClientRects().length){visible=false;break;}
      }
      if(visible)parts.push(node.textContent||'');
    }
    const value=parts.join(' ').replace(/\s+/g,' ').trim();
    return validName(value)?value:'';
  }
  function scan(){
    if(stopped)return;
    if(location.origin+location.pathname!==initial){stop();return;}
    const live=new Set();
    for(const table of document.querySelectorAll('table,[role=table],[role=grid]')){
      const rows=Array.from(table.querySelectorAll('tr,[role=row]')).filter(r=>r.closest('table,[role=table],[role=grid]')===table);
      const headers=rows.filter(r=>r.querySelector('th,[role=columnheader]'));
      if(headers.length!==1)continue;
      const head=Array.from(headers[0].children);
      const indices=head.map((c,i)=>labels.has(normal(c.textContent||''))?i:-1).filter(i=>i>=0);
      if(indices.length!==1||head.some(c=>Number(c.getAttribute('colspan')||1)!==1))continue;
      for(const row of rows){
        if(headers.includes(row)||!row.getClientRects().length)continue;
        const cells=Array.from(row.children);
        if(cells.length!==head.length||cells.some(c=>Number(c.getAttribute('colspan')||1)!==1))continue;
        const cell=cells[indices[0]];
        if(!cell?.matches('td,[role=cell],[role=gridcell]')||!nameOf(cell))continue;
        live.add(cell);
        if(buttons.get(cell)?.isConnected)continue;
        const button=document.createElement('button');
        button.type='button';button.dataset.oriximinaCall='1';
        button.textContent='Chamar na TV';
        button.style.cssText='margin:4px 6px;padding:5px 10px;border-radius:5px;border:1px solid #126b70;background:#126b70;color:#fff;font:600 12px system-ui;cursor:pointer';
        button.addEventListener('click',async e=>{
          e.preventDefault();e.stopPropagation();
          if(!e.isTrusted||busy||stopped||!cell.isConnected||location.origin+location.pathname!==initial)return;
          const name=nameOf(cell);
          if(!name||!confirm('Chamar na TV: '+name+'?'))return;
          busy=true;button.disabled=true;button.textContent='Chamando…';
          try{
            const r=await chrome.runtime.sendMessage({type:'pec-call',name});
            const labels={recebida:'Recebida pela TV',recebida_sem_audio:'Recebida, sem áudio',ocupado:'Fila ocupada',nao_confirmada:'Sem confirmação',desconectado:'Vínculo desconectado',sem_destino:'Selecione o consultório na extensão',bloqueado:'Chamada bloqueada',erro:'Falha no envio'};
            button.textContent=labels[r?.status]||'Sem confirmação';
          }catch{button.textContent='Falha de conexão';}
          finally{busy=false;button.disabled=false;setTimeout(()=>{if(button.isConnected)button.textContent='Chamar na TV';},5000);}
        });
        cell.append(button);buttons.set(cell,button);
      }
    }
    for(const [cell,button] of buttons)if(!live.has(cell)){button.remove();buttons.delete(cell);}
  }
  const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(scan,180);});
  function stop(){stopped=true;clearTimeout(timer);observer.disconnect();for(const button of buttons.values())button.remove();buttons.clear();chrome.runtime.onMessage.removeListener(onMessage);delete globalThis.__oriximinaPecStop;}
  const onMessage=message=>{if(message.type==='pec-stop')stop();};
  globalThis.__oriximinaPecStop=stop;
  chrome.runtime.onMessage.addListener(onMessage);
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true});scan();
})();


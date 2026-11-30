/** Presentation preferences only. Always pass in already authorized items. */
export const sidebarRole=(role:string)=>({gestão:'gestao',gestor:'gestao',coordenacao:'coordenador',recepção:'recepcao',triagem:'tecnico'} as Record<string,string>)[role]||role;
const paths=(...names:string[])=>names.map(n=>'/painel/'+n);
const primary:Record<string,string[]> = {
 profissional:paths('agenda','prontuario','atendimentos','tratamentos'),
 recepcao:paths('agenda','fila','pacientes'),
 tecnico:paths('triagem','historico-triagem','pacientes','agenda'),
 tecnico_enfermagem:paths('enfermagem','triagem','agenda'),
 enfermagem:paths('enfermagem','triagem','agenda'),
 master:paths('cockpit-ao-vivo','disponibilidade'),
 gestao:paths('cockpit-ao-vivo','disponibilidade','agenda'),
 coordenador:paths('cockpit-ao-vivo','disponibilidade','agenda'),
};
const suggested:Record<string,string[]> = {
 profissional:paths('tratamentos','prontuario','atendimentos','agenda','fila'),
 recepcao:paths('fila','pacientes','agenda','exames'),
 tecnico:paths('historico-triagem','pacientes','triagem','agenda'),
 tecnico_enfermagem:paths('triagem','historico-triagem','pacientes','enfermagem'),
 enfermagem:paths('triagem','historico-triagem','pacientes','enfermagem'),
};
const orders:Record<string,string[]> = {
 profissional:['principal','clinica','recepcao','producao','gestao','administracao'],
 recepcao:['principal','recepcao','clinica','gestao','producao','administracao'],
 tecnico:['principal','clinica','recepcao','gestao','producao','administracao'],
 tecnico_enfermagem:['principal','clinica','recepcao','gestao','producao','administracao'],
 enfermagem:['principal','clinica','recepcao','gestao','producao','administracao'],
 master:['principal','gestao','administracao','recepcao','clinica','producao'],
 gestao:['principal','gestao','administracao','recepcao','clinica','producao'],
 coordenador:['principal','gestao','administracao','recepcao','clinica','producao'],
};
export function orderSidebarGroups<T extends {id:string}>(groups:readonly T[],role:string):T[]{
 const order=orders[sidebarRole(role)]||[];
 const rank=(id:string)=>{const i=order.indexOf(id);return i<0?order.length:i;};
 return [...groups].sort((a,b)=>rank(a.id)-rank(b.id));
}
export function primarySidebarItem<T extends {to:string}>(items:readonly T[],role:string):T|undefined{
 const prefs=primary[sidebarRole(role)]||[];
 for(const path of prefs){const item=items.find(i=>i.to===path);if(item)return item;}
 return undefined;
}
export function suggestSidebarFavorites<T extends {to:string;search?:string}>(items:readonly T[],fallback:readonly T[],role:string):string[]{
 const prefs=suggested[sidebarRole(role)];
 const workflowFallback=fallback.filter(i=>i.to!=='/painel/meu-prontuario');
 if(!prefs)return workflowFallback.slice(0,3).map(i=>i.to+(i.search||''));
 return [...new Set([...prefs.flatMap(path=>items.filter(i=>i.to===path).map(i=>i.to+(i.search||''))),...workflowFallback.map(i=>i.to+(i.search||''))])].slice(0,3);
}
const aliases:Record<string,string>={
 '/painel/agenda':'minha agenda do dia aptos consultas agendamento',
 '/painel/meu-prontuario':'configuração personalização modelo estrutura blocos impressão carimbo assinatura prontuário',
 '/painel/prontuario':'ficha clínica prontuário eletrônico evolução SOAP',
 '/painel/triagem':'acolhimento classificação de risco Manchester',
 '/painel/enfermagem':'avaliação enfermagem enfermeiro',
 '/painel/tratamentos':'sessões ciclos fisioterapia terapia',
 '/painel/fila':'regulação encaixe lista de espera',
 '/painel/bpa-exportar':'faturamento produção SUS BPA-I',
 '/painel/procedimentos-sigtap':'procedimentos exames tabela SUS',
 '/painel/disponibilidade':'Escala dos Profissionais Grade de atendimento',
 '/painel/configuracoes-avancadas':'Monitoramento do Sistema Banco de Dados Storage Desempenho',
};
const norm=(s:string)=>s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
export function sidebarMatches(item:{to:string;label:string;alternateTo?:string[]},group:string,term:string){
 const value=norm([item.label,group,aliases[item.to]||'',...(item.alternateTo||[]).map(p=>aliases[p]||'')].join(' '));
 return norm(term).split(/\s+/).every(word=>value.includes(word));
}
export function readSidebarPreferences<T>(key:string,valid:(value:unknown)=>value is T):Record<string,T>{
 try{const parsed:unknown=JSON.parse(localStorage.getItem(key)||'{}');if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {};
 return Object.fromEntries(Object.entries(parsed).filter(([,v])=>valid(v))) as Record<string,T>;}catch{return {};}
}

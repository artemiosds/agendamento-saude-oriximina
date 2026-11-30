import {describe,it,expect} from 'vitest';
import {orderSidebarGroups,primarySidebarItem,suggestSidebarFavorites,sidebarMatches} from './sidebarWorkflow';
describe('organização apenas de destinos previamente autorizados',()=>{
 const items=[{to:'/painel/pacientes'},{to:'/painel/auditoria'},{to:'/painel/agenda'}];
 it('ordena sem perder grupos, inclusive delegados e grupos novos',()=>{const groups=['administracao','recepcao','clinica','principal','futuro'].map(id=>({id}));const ordered=orderSidebarGroups(groups,'profissional');expect(ordered.map(g=>g.id)).toEqual(['principal','clinica','recepcao','administracao','futuro']);expect(groups[0].id).toBe('administracao');});
 it('não inventa permissões ao sugerir atalhos',()=>{expect(primarySidebarItem(items,'profissional')?.to).toBe('/painel/agenda');expect(primarySidebarItem(items.filter(i=>i.to!=='/painel/agenda'),'profissional')).toBeUndefined();expect(suggestSidebarFavorites(items,items,'profissional').every(p=>items.some(i=>i.to===p))).toBe(true);});
 it('busca sinônimos e acentos, sem modificar o destino',()=>{expect(sidebarMatches({to:'/painel/triagem',label:'Triagem'},'Atendimento Clínico','classificacao manchester')).toBe(true);expect(sidebarMatches({to:'/painel/disponibilidade',label:'Disponibilidade e Escalas'},'Gestão','escala dos profissionais')).toBe(true);});
});

it('não sugere configuração pessoal como atalho assistencial automático',()=>{const items=[{to:'/painel/meu-prontuario'},{to:'/painel/prontuario'}];expect(primarySidebarItem(items,'profissional')?.to).toBe('/painel/prontuario');expect(suggestSidebarFavorites(items,items,'profissional')).toEqual(['/painel/prontuario']);expect(suggestSidebarFavorites(items,items,'gestao')).toEqual(['/painel/prontuario']);});

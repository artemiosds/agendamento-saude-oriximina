import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UnidadesSalas from './UnidadesSalas';

const fixture=vi.hoisted(()=>({
  editable:true, rpc:vi.fn(),
  units:[{id:'u1',nome:'Unidade de Reabilitação',nomeExibicao:'CER II',ativo:true,telefone:'Contato cadastrado',whatsapp:'',endereco:''},{id:'u2',nome:'Unidade fora do escopo',ativo:true}],
  rooms:[{id:'r1',nome:'Consultório 1',unidadeId:'u1',ativo:true},{id:'r2',nome:'Consultório 2',unidadeId:'u1',ativo:true},{id:'r3',nome:'Sala fora do escopo',unidadeId:'u2',ativo:true}],
}));
vi.mock('@/contexts/OperacionalContext',()=>({useOperacional:()=>({unidades:fixture.units,salas:fixture.rooms})}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'master',role:'master',unidadeId:'u1',usuario:'master.local'}})}));
vi.mock('@/hooks/useUnidadeFilter',()=>({useUnidadeFilter:()=>({isGlobalAdmin:false,userUnidadeId:'u1'})}));
vi.mock('@/contexts/PermissionsContext',()=>({usePermissions:()=>({loading:false,can:(_module:string,action:string)=>action==='can_view'||fixture.editable})}));
vi.mock('@/hooks/useCustomFields',()=>({useCustomFields:()=>({resolved:{fields:[]}})}));
vi.mock('@tanstack/react-query',()=>({
  useQueryClient:()=>({getQueryCache:()=>({subscribe:()=>()=>{}}),getQueryState:()=>({status:'success'}),invalidateQueries:vi.fn()}),
  useQuery:()=>({data:[],isSuccess:true,isError:false,refetch:vi.fn()}),
}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:fixture.rpc,from:()=>({select:()=>({in:async()=>({data:[{id:'u1',custom_data:{cnes:'1234567'}}],error:null})})})}}));
afterEach(cleanup);
beforeEach(()=>{fixture.editable=true;fixture.rpc.mockClear();});
const mount=()=>render(<MemoryRouter><UnidadesSalas/></MemoryRouter>);
describe('Unidades e salas: organização visual preserva os acessos',()=>{
  it('destaca a unidade autorizada e mantém a busca e a alternância cards/lista sem gravar',async()=>{
    mount();
    await screen.findByRole('region',{name:'Identificação da unidade'});
    expect(screen.queryByText('Unidade fora do escopo')).not.toBeInTheDocument();
    expect(screen.queryByText('Sala fora do escopo')).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Cards'})).toHaveAttribute('aria-pressed','true');
    fireEvent.change(screen.getByRole('textbox',{name:'Buscar sala, unidade ou exame'}),{target:{value:'Consultório 2'}});
    expect(screen.queryByRole('button',{name:'Consultório 1'})).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Consultório 2'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Lista'}));
    expect(screen.getByRole('button',{name:'Lista'})).toHaveAttribute('aria-pressed','true');
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
  it('mantém os destinos de equipe/horários e reúne as ações de TV',async()=>{
    mount();
    expect(screen.getByRole('link',{name:'Equipe'})).toHaveAttribute('href','/painel/funcionarios?unidade=u1');
    expect(screen.getByRole('link',{name:'Horários'})).toHaveAttribute('href','/painel/disponibilidade?unidade=u1');
    await waitFor(()=>expect(screen.getByRole('button',{name:'Painel TV'})).toBeEnabled());
    fireEvent.click(screen.getByRole('button',{name:'Painel TV'}));
    expect(screen.getByRole('button',{name:'Abrir Painel TV'})).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Copiar link da TV'})).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Configurar vídeos'})).toBeInTheDocument();
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
  it('mantém edição e cadastro ocultos para quem só pode consultar',async()=>{
    fixture.editable=false;mount();
    await screen.findByRole('region',{name:'Identificação da unidade'});
    expect(screen.getByRole('button',{name:'Ver perfil'})).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Editar unidade'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Nova Sala'})).not.toBeInTheDocument();
    await waitFor(()=>expect(screen.getByRole('button',{name:'Painel TV'})).toBeEnabled());
    fireEvent.click(screen.getByRole('button',{name:'Painel TV'}));
    expect(screen.queryByRole('button',{name:'Configurar vídeos'})).not.toBeInTheDocument();
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
});

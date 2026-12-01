import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PainelLayout from './PainelLayout';

const account = vi.hoisted(() => ({
  role: 'master',
  loading:false,
  appointments:[] as any[],
  dates:new Set<string>(),
  snapshotScope:'',
  global: true,
  allowed: new Set<string>(),
  licenses: {} as Record<string, boolean>,
  logout: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'staff-1', nome: 'Conta de teste', role: account.role, unidadeId: 'cer',ativo:true,profissao:'Profissão teste',tipoConselho:'CRM',numeroConselho:'123',ufConselho:'PA' },
    logout: account.logout,
    isGlobalAdmin: account.global,
  }),
}));
vi.mock('@/contexts/OperacionalContext', () => ({
  useOperacional: () => ({ unidades: [{ id: 'cer', nome: 'CER II' }] }),
}));
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({ loading: account.loading, can: (module: string) => account.allowed.has(module) }),
}));
vi.mock('@/contexts/AgendamentosContext',()=>({useAgendamentos:()=>({agendamentos:account.appointments,completeAgendaDates:account.dates,completeAgendaDatesScope:account.snapshotScope})}));
vi.mock('@/hooks/useBrand', () => ({
  useBrand: () => ({ logoUrl: '/logo.png', titulo: 'SMS Oriximiná', subtitulo: 'Secretaria Municipal de Saúde' }),
}));
vi.mock('@/hooks/useLicense', () => ({
  useLicense: () => ({ license: account.licenses, loading: false, source: 'local', status: 'valid' }),
}));
vi.mock('@/components/QuickSearch', () => ({ default: () => null }));
vi.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/components/WhatsappPausedBanner', () => ({ default: () => null }));

function mount(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/painel" element={<PainelLayout />}>
          <Route path="*" element={<Link to="/painel/prontuario?pacienteId=teste">Abrir prontuário pelo atalho</Link>} />
        </Route>
        <Route path="/login" element={<p>Sessão encerrada</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return within(screen.getByRole('navigation', { name: 'Menu principal' }));
}

async function openAccountMenu() {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Menu do usuário: Conta de teste' }), { key: 'Enter' });
  return within(await screen.findByRole('menu', { name: 'Menu do usuário: Conta de teste' }));
}

async function closeAccountMenu() {
  fireEvent.keyDown(screen.getByRole('menu', { name: 'Menu do usuário: Conta de teste' }), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu', { name: 'Menu do usuário: Conta de teste' })).toBeNull());
}

beforeEach(() => {
  localStorage.clear();
  account.role = 'master';
  account.global = true;
  account.allowed = new Set();
  account.licenses = {};
  account.loading=false;account.appointments=[];account.dates=new Set();account.snapshotScope='';
  account.logout.mockReset();
});
afterEach(cleanup);

describe('jornadas do menu lateral', () => {
  it('abre Escalas e Rotina Operacional no Dashboard e exibe um único acesso à Disponibilidade', async () => {
    const menu = mount('/painel');
    expect((await openAccountMenu()).getByText('Master Global')).toBeInTheDocument();
    await closeAccountMenu();
    expect(menu.getByRole('button', { name: 'Escalas e Rotina Operacional' })).toHaveAttribute('aria-expanded', 'true');
    expect(menu.getByRole('button', { name: 'Atendimento Clínico' })).toHaveAttribute('aria-expanded', 'false');
    const availability = within(document.getElementById('menu-grupo-gestao')!).getByRole('link', { name: 'Disponibilidade e Escalas' });
    expect(availability).toHaveAttribute('href', '/painel/disponibilidade');
    expect(menu.queryByRole('link', { name: 'Escala dos Profissionais' })).toBeNull();
    fireEvent.click(availability);
    expect(availability).toHaveAttribute('aria-current', 'page');
  });

  it('destaca Disponibilidade quando o link direto da escala é aberto', () => {
    const menu = mount('/painel/disponibilidade?aba=escala');
    expect(menu.getByRole('button', { name: 'Escalas e Rotina Operacional' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(document.getElementById('menu-grupo-gestao')!).getByRole('link', { name: 'Disponibilidade e Escalas' })).toHaveAttribute('aria-current', 'page');
    expect(menu.queryByRole('link', { name: 'Escala dos Profissionais' })).toBeNull();
  });

  it('localiza Disponibilidade ao buscar Escala dos Profissionais', () => {
    const menu = mount('/painel');
    fireEvent.change(menu.getByRole('searchbox', { name: 'Localizar módulo' }), { target: { value: 'Escala dos Profissionais' } });
    expect(menu.getByRole('link', { name: 'Disponibilidade e Escalas' })).toHaveAttribute('href', '/painel/disponibilidade');
    expect(menu.queryByRole('link', { name: 'Escala dos Profissionais' })).toBeNull();
  });

  it('preserva favoritos antigos da escala sem duplicar Disponibilidade', () => {
    const key = JSON.stringify(['staff-1', 'master', 'cer', true]);
    localStorage.setItem('sidebar-quick-access-v1', JSON.stringify({[key]: ['/painel/disponibilidade?aba=escala', '/painel/disponibilidade']}));
    const menu = mount('/painel/disponibilidade?aba=escala');
    const quick = within(menu.getByRole('region', { name: 'Acesso rápido' }));
    expect(quick.getAllByRole('link', { name: 'Disponibilidade e Escalas' })).toHaveLength(1);
    expect(quick.queryByRole('link', { name: 'Escala dos Profissionais' })).toBeNull();
    expect(quick.getByRole('link', { name: 'Disponibilidade e Escalas' })).toHaveAttribute('aria-current', 'page');
  });

  it('abre o grupo da rota atual e reabre um grupo recolhido ao chegar por outro atalho', async () => {
    account.global = false;
    const menu = mount('/painel/prontuario');
    const clinical = menu.getByRole('button', { name: 'Atendimento Clínico' });
    expect((await openAccountMenu()).getByText('Master de unidade')).toBeInTheDocument();
    await closeAccountMenu();
    expect(menu.getByRole('link', { name: 'Prontuários' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(clinical);
    expect(clinical).toHaveAttribute('aria-expanded', 'false');
    expect(menu.queryByRole('link', { name: 'Prontuários' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Abrir prontuário pelo atalho' }));
    expect(clinical).toHaveAttribute('aria-expanded', 'true');
    expect(menu.getByRole('link', { name: 'Prontuários' })).toHaveAttribute('aria-current', 'page');
  });

  it('mostra somente os grupos com páginas liberadas por permissão e licença', () => {
    account.global = false;
    account.role = 'recepcao';
    account.allowed = new Set(['agenda', 'pacientes', 'fila']);
    account.licenses = { regulacao: false };
    const menu = mount('/painel');
    expect(menu.getByRole('button', { name: 'Recepção e Fluxo do Paciente' })).toHaveAttribute('aria-expanded', 'true');
    const reception=within(document.getElementById('menu-grupo-recepcao')!);
    expect(reception.getByRole('link', { name: 'Agenda Diária' })).toHaveAttribute('href', '/painel/agenda');
    expect(reception.getByRole('link', { name: 'Pacientes' })).toBeInTheDocument();
    expect(menu.queryByRole('link', { name: 'Fila de Espera' })).toBeNull();
    expect(menu.queryByRole('button', { name: 'Escalas e Rotina Operacional' })).toBeNull();
    expect(menu.queryByRole('button', { name: 'Atendimento Clínico' })).toBeNull();
  });
});

it('separa administração, preserva favorito antigo da auditoria e mantém o atalho contextual',()=>{
 const key=JSON.stringify(['staff-1','master','cer',true]);
 localStorage.setItem('sidebar-quick-access-v1',JSON.stringify({[key]:['/painel/auditoria']}));
 const menu=mount('/painel/auditoria');
 expect(menu.getByRole('button',{name:'Administração e Estrutura'})).toHaveAttribute('aria-expanded','true');
 expect(within(menu.getByRole('region',{name:'Acesso rápido'})).getByRole('link',{name:'Permissões & Auditoria'})).toHaveAttribute('href','/painel/permissoes');
 fireEvent.change(menu.getByRole('searchbox',{name:'Localizar módulo'}),{target:{value:'auditoria'}});
 expect(menu.getAllByRole('link',{name:'Permissões & Auditoria'}).length).toBeGreaterThan(0);
});
it('preserva auditoria delegada sem conceder permissões ou configurações de master',()=>{
 account.global=false;account.role='gestao';account.allowed=new Set(['logs_auditoria']);
 const menu=mount('/painel/auditoria');
 expect(within(document.getElementById('menu-grupo-administracao')!).getByRole('link',{name:'Auditoria'})).toHaveAttribute('href','/painel/auditoria');
 expect(menu.queryByRole('link',{name:'Permissões & Auditoria'})).toBeNull();
 expect(menu.queryByRole('link',{name:'Configurações do Sistema'})).toBeNull();
});

it('profissional prioriza agenda e mantém módulos administrativos individualmente liberados',async()=>{
 account.global=false;account.role='profissional';account.allowed=new Set(['agenda','prontuario','bpa_exportar','logs_auditoria','usuarios']);
 const menu=mount('/painel');
 const hero=within(menu.getByRole('region',{name:'Atalho principal'}));
 expect(hero.getByRole('link',{name:/Minha Agenda do Dia/})).toHaveAttribute('href','/painel/agenda');
 expect(menu.getByRole('button',{name:'Faturamento e Produção SUS'})).toBeInTheDocument();
 fireEvent.click(menu.getByRole('button',{name:'Administração e Estrutura'}));
 expect(menu.getByRole('link',{name:'Auditoria'})).toBeInTheDocument();
 expect(menu.getByRole('link',{name:'Funcionários e CBO'})).toBeInTheDocument();
 expect(menu.queryByRole('link',{name:'Acessos ao Portal'})).toBeNull();
 expect(menu.queryByRole('link',{name:'Permissões & Auditoria'})).toBeNull();
 expect(within(document.getElementById('menu-grupo-clinica')!).getByRole('link',{name:'Avaliação Multiprofissional'})).toBeInTheDocument();
 const accountMenu=await openAccountMenu();
 expect(accountMenu.getByText('CRM 123 PA')).toBeInTheDocument();
 expect(accountMenu.getByRole('menuitem',{name:'Sair do sistema'})).toBeInTheDocument();
});
it('não sugere atalho sem acesso ou licença e busca apenas páginas liberadas',()=>{
 account.global=false;account.role='recepcao';account.allowed=new Set(['pacientes','logs_auditoria']);
 const menu=mount('/painel');expect(within(menu.getByRole('region',{name:'Atalho principal'})).getByRole('link',{name:/Pacientes/})).toHaveAttribute('href','/painel/pacientes');
 fireEvent.change(menu.getByRole('searchbox'),{target:{value:'minha agenda'}});
 expect(menu.queryByRole('link',{name:/Agenda/})).toBeNull();
 expect(menu.getByText(/Nenhum módulo encontrado/)).toBeInTheDocument();
 fireEvent.change(menu.getByRole('searchbox'),{target:{value:'auditoria'}});
 expect(menu.getByRole('link',{name:'Auditoria'})).toHaveAttribute('href','/painel/auditoria');
});
it('modo compacto é reversível, por identidade, e não altera a rota selecionada',()=>{
 account.global=false;account.role='profissional';account.allowed=new Set(['agenda']);
 const menu=mount('/painel/agenda');
 fireEvent.click(screen.getByRole('button',{name:'Recolher menu lateral'}));
 expect(document.getElementById('painel-sidebar')).toHaveAttribute('data-compact','true');
 expect(JSON.parse(localStorage.getItem('sidebar-compact-v1')||'{}')[JSON.stringify(['staff-1','profissional','cer',false])]).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Expandir menu lateral'}));
 expect(document.getElementById('painel-sidebar')).toHaveAttribute('data-compact','false');
 expect(within(menu.getByRole('region',{name:'Atalho principal'})).getByRole('link',{name:/Minha Agenda do Dia/})).toHaveAttribute('aria-current','page');
});
it('não mostra atalho nem favoritos durante revalidação de permissões',()=>{
 account.global=false;account.role='profissional';account.allowed=new Set(['agenda','bpa_exportar']);account.loading=true;
 const menu=mount('/painel');expect(menu.queryByRole('region',{name:'Atalho principal'})).toBeNull();expect(menu.queryByRole('region',{name:'Acesso rápido'})).toBeNull();expect(menu.queryByRole('link',{name:'Agenda Diária'})).toBeNull();
});

it('Meu Prontuário é configuração em Administração, mantém acesso individual e Prontuários clínico',()=>{
 account.global=false;account.role='profissional';account.allowed=new Set(['prontuario']);
 const menu=mount('/painel/meu-prontuario');
 expect(menu.getByRole('button',{name:'Administração e Estrutura'})).toHaveAttribute('aria-expanded','true');
 const admin=within(document.getElementById('menu-grupo-administracao')!);
 expect(admin.getByRole('link',{name:'Meu Prontuário'})).toHaveAttribute('href','/painel/meu-prontuario');
 expect(admin.getByRole('link',{name:'Meu Prontuário'})).toHaveAttribute('aria-current','page');
 expect(admin.queryByRole('link',{name:'Configurações do Sistema'})).toBeNull();
 fireEvent.click(menu.getByRole('button',{name:'Atendimento Clínico'}));
 const clinical=within(document.getElementById('menu-grupo-clinica')!);
 expect(clinical.getByRole('link',{name:'Prontuários'})).toHaveAttribute('href','/painel/prontuario');
 expect(clinical.queryByRole('link',{name:'Meu Prontuário'})).toBeNull();
 expect(within(menu.getByRole('region',{name:'Acesso rápido'})).queryByRole('link',{name:'Meu Prontuário'})).toBeNull();
});
it('preserva favorito explícito de Meu Prontuário e busca na nova seção',()=>{
 account.global=false;account.role='profissional';account.allowed=new Set(['prontuario']);
 localStorage.setItem('sidebar-quick-access-v1',JSON.stringify({[JSON.stringify(['staff-1','profissional','cer',false])]:['/painel/meu-prontuario']}));
 const menu=mount('/painel');
 expect(within(menu.getByRole('region',{name:'Acesso rápido'})).getByRole('link',{name:'Meu Prontuário'})).toHaveAttribute('href','/painel/meu-prontuario');
 fireEvent.change(menu.getByRole('searchbox'),{target:{value:'personalização prontuário'}});
 expect(within(document.getElementById('menu-grupo-administracao')!).getByRole('link',{name:'Meu Prontuário'})).toHaveAttribute('href','/painel/meu-prontuario');
});
it.each(['master','profissional'])('não amplia visibilidade de Meu Prontuário para %s sem acesso aplicável',(role)=>{
 account.role=role;account.global=role==='master';account.allowed=new Set();
 const menu=mount('/painel');
 fireEvent.change(menu.getByRole('searchbox'),{target:{value:'Meu Prontuário'}});
 expect(menu.queryByRole('link',{name:'Meu Prontuário'})).toBeNull();
});

it('mantém a conta no cabeçalho com a lateral recolhida, sem sair ao abrir ou pressionar Escape', async () => {
 account.global=false;account.role='profissional';account.allowed=new Set(['agenda']);
 mount('/painel/agenda');
 const sidebar=document.getElementById('painel-sidebar')!;
 const trigger=screen.getByRole('button',{name:'Menu do usuário: Conta de teste'});
 expect(sidebar.contains(trigger)).toBe(false);
 expect(within(sidebar).queryByText('Conta de teste')).toBeNull();
 expect(screen.queryByText('Sair do sistema')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Recolher menu lateral'}));
 const accountMenu=await openAccountMenu();
 expect(accountMenu.getByText('Profissional de Saúde')).toBeInTheDocument();
 expect(accountMenu.getByText('Profissão teste')).toBeInTheDocument();
 expect(accountMenu.getByText('CRM 123 PA')).toBeInTheDocument();
 expect(accountMenu.getByText('CER II')).toBeInTheDocument();
 expect(account.logout).not.toHaveBeenCalled();
 await closeAccountMenu();
 await waitFor(()=>expect(trigger).toHaveFocus());
 expect(account.logout).not.toHaveBeenCalled();
 expect(screen.getByRole('link',{name:'Abrir prontuário pelo atalho'})).toBeInTheDocument();
});

it('executa a mesma saída uma única vez pelo menu do usuário e volta ao login', async () => {
 mount('/painel');
 const accountMenu=await openAccountMenu();
 fireEvent.click(accountMenu.getByRole('menuitem',{name:'Sair do sistema'}));
 expect(account.logout).toHaveBeenCalledTimes(1);
 expect(await screen.findByText('Sessão encerrada')).toBeInTheDocument();
 expect(screen.queryByRole('menu',{name:'Menu do usuário: Conta de teste'})).toBeNull();
});

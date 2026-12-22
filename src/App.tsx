import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

import { DomainProviders } from "@/contexts/DomainProviders";
import { PermissionsProvider, usePermissions, ModuleName } from "@/contexts/PermissionsContext";
import { ThemeProvider } from "@/components/ThemeProvider";
import { operationalAccess, MONITORING_DESTINATION } from "@/lib/operationalNavigation";
import React, { Suspense } from "react";

// Helper: retry dynamic import with exponential backoff, then force full reload to bust stale chunks
function lazyRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await factory();
    } catch (err: any) {
      const message = String(err?.message || err || '');
      const isChunkError =
        message.includes('dynamically imported module') ||
        message.includes('Failed to fetch') ||
        message.includes('Loading chunk') ||
        message.includes('Loading CSS chunk') ||
        message.includes('Importing a module script failed');

      if (isChunkError) {
        // Try once more after a short delay (transient network issue)
        try {
          await new Promise((r) => setTimeout(r, 800));
          return await factory();
        } catch {
          // Still failing → stale deploy. Hard reload once to fetch new chunks.
          const key = 'chunk_reload_ts';
          const last = sessionStorage.getItem(key);
          const now = Date.now();
          if (!last || now - Number(last) > 15_000) {
            sessionStorage.setItem(key, String(now));
            // Hard reload bypassing cache
            window.location.reload();
            // Return a never-resolving promise to keep Suspense pending until reload kicks in
            return new Promise(() => {}) as never;
          }
        }
      }
      throw err;
    }
  });
}

// Eagerly loaded
import Home from "./pages/Home";
import Login from "./pages/Login";
import OAuthConsent from "./pages/OAuthConsent";

// Lazy loaded with retry
const AgendarOnline               = lazyRetry(() => import("./pages/AgendarOnline"));
const PortalPaciente              = lazyRetry(() => import("./pages/PortalPaciente"));
const PainelTV                    = lazyRetry(() => import("./pages/PainelTV"));
const PecIntegration              = lazyRetry(() => import("./pages/PecIntegration"));
const PainelLayout                = lazyRetry(() => import("./components/PainelLayout"));
const Dashboard                   = lazyRetry(() => import("./pages/painel/Dashboard"));
const Agenda                      = lazyRetry(() => import("./pages/painel/Agenda"));
const AgendaExames                 = lazyRetry(() => import("./pages/painel/AgendaExames"));
const FilaEspera                  = lazyRetry(() => import("./pages/painel/FilaEspera"));
const Pacientes                   = lazyRetry(() => import("./pages/painel/Pacientes"));
const Atendimentos                = lazyRetry(() => import("./pages/painel/Atendimentos"));
const CockpitUnidade = lazyRetry(() => import("./pages/painel/CockpitUnidade"));
const Relatorios                  = lazyRetry(() => import("./pages/painel/Relatorios"));
const Funcionarios                = lazyRetry(() => import("./pages/painel/Funcionarios"));
const PortalAcessos               = lazyRetry(() => import("./pages/painel/PortalAcessos"));
const UnidadesSalas               = lazyRetry(() => import("./pages/painel/UnidadesSalas"));
const Disponibilidade             = lazyRetry(() => import("./pages/painel/Disponibilidade"));
const Configuracoes               = lazyRetry(() => import("./pages/painel/Configuracoes"));
const Prontuario                  = lazyRetry(() => import("./pages/painel/Prontuario"));
const Auditoria                   = lazyRetry(() => import("./pages/painel/Auditoria"));
const Triagem                     = lazyRetry(() => import("./pages/painel/Triagem"));
const Bloqueios                   = lazyRetry(() => import("./pages/painel/Bloqueios"));
const Tratamentos                 = lazyRetry(() => import("./pages/painel/Tratamentos"));

const AvaliacaoEnfermagem         = lazyRetry(() => import("./pages/painel/AvaliacaoEnfermagem"));
const AvaliacaoMultiprofissional  = lazyRetry(() => import("./pages/painel/AvaliacaoMultiprofissional"));
const PTSPage                     = lazyRetry(() => import("./pages/painel/PTS"));
const Permissoes                  = lazyRetry(() => import("./pages/painel/Permissoes"));
const HistoricoTriagem            = lazyRetry(() => import("./pages/painel/HistoricoTriagem"));
const RelatorioAlta               = lazyRetry(() => import("./pages/painel/RelatorioAlta"));
const Encaminhamentos             = lazyRetry(() => import("./pages/painel/Encaminhamentos"));
const ConfiguracoesAvancadas      = lazyRetry(() => import("./pages/painel/ConfiguracoesAvancadas"));
const MeuProntuario               = lazyRetry(() => import("./pages/painel/MeuProntuario"));

const AtualizacaoCadastral         = lazyRetry(() => import("./pages/painel/AtualizacaoCadastral"));
const Faltosos                    = lazyRetry(() => import("./pages/painel/Faltosos"));
const PainelChamadasConfig        = lazyRetry(() => import("./pages/painel/PainelChamadasConfig"));
const BpaExportar                  = lazyRetry(() => import("./pages/painel/BpaExportar"));
const ConsultaSigtap               = lazyRetry(() => import("./pages/painel/ConsultaSigtap"));

const LoginExterno                = lazyRetry(() => import("./pages/LoginExterno"));
const AgendamentoExterno          = lazyRetry(() => import("./pages/AgendamentoExterno"));
const NotFound                    = lazyRetry(() => import("./pages/NotFound"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // PERF: 2min staleTime — many lists (pacientes, funcionários, configs) are stable.
      // Mutations explicitly invalidate via useInvalidation, so freshness is preserved.
      staleTime: 1000 * 60 * 2,
      gcTime: 1000 * 60 * 10,
      refetchOnWindowFocus: false,
      // After network drop, refetch when reconnecting to avoid stale data
      refetchOnReconnect: true,
      retry: 1,
      // Keep previous data visible while refetching to avoid loading flicker on mobile
      placeholderData: (previousData: unknown) => previousData,
    },
    mutations: {
      retry: 0,
    },
  },
});

// Export for use in hooks/contexts that need to invalidate queries
export { queryClient };

// ─── LOADERS ──────────────────────────────────────────────────────────────────
const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center">
    <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
  </div>
);

const AccessDenied = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 text-center px-4">
    <div className="text-5xl">🔒</div>
    <h2 className="text-xl font-bold text-foreground">Acesso não autorizado</h2>
    <p className="text-muted-foreground text-sm max-w-xs">
      Você não tem permissão para acessar esta página. Fale com o administrador.
    </p>
    <button
      onClick={() => window.history.back()}
      className="mt-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90"
    >
      Voltar
    </button>
  </div>
);

// ─── GUARDS ───────────────────────────────────────────────────────────────────
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const LoginRedirect: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <PageLoader />;
  if (isAuthenticated) {
    const requested = new URLSearchParams(location.search).get("next");
    const safeNext = requested?.startsWith("/") && !requested.startsWith("//") ? requested : "/painel";
    return <Navigate to={safeNext} replace />;
  }
  return <Login />;
};

// Guard por módulo — bloqueia acesso direto pela URL
const ModuleRoute: React.FC<{
  children: React.ReactNode;
  modulo: ModuleName;
  masterOnly?: boolean;
}> = ({ children, modulo, masterOnly = false }) => {
  const { user } = useAuth();
  const { can, loading } = usePermissions();
  // Somente a alta conserva o formulário em memória durante revalidação da
  // MESMA identidade/unidade/perfil. Oculta a tela até a decisão atual.
  // Uma revogação efetiva ou troca de contexto continua desmontando a página.
  const altaScope = modulo === 'relatorio_alta' && user?.id && user.ativo
    ? JSON.stringify([user.id, user.unidadeId, user.role]) : null;
  const altaAllowed = !!altaScope && (!masterOnly || user?.role?.toLowerCase().trim() === 'master') &&
    (user?.role?.toLowerCase().trim() === 'master' || can(modulo, 'can_view'));
  const lastAltaAllowed = React.useRef<string | null>(null);
  const moduleScope = user?.id && user.ativo
    ? JSON.stringify([modulo, user.id, user.unidadeId, user.role]) : null;
  const lastAllowedScope = React.useRef<string | null>(null);
  const isMasterNow = user?.role?.toLowerCase().trim() === 'master';
  const allowedNow = !(masterOnly && !isMasterNow) && (isMasterNow ||
    (modulo === 'avaliacao_multi' && !!user?.ativo && ['profissional', 'enfermagem'].includes(user.role)) ||
    can(modulo, 'can_view'));
  React.useLayoutEffect(() => {
    if (!loading) lastAllowedScope.current = allowedNow ? moduleScope : null;
    else if (lastAllowedScope.current !== moduleScope) lastAllowedScope.current = null;
  }, [loading, moduleScope, allowedNow]);
  React.useLayoutEffect(() => {
    if (!loading) lastAltaAllowed.current = altaAllowed ? altaScope : null;
    else if (lastAltaAllowed.current !== altaScope) lastAltaAllowed.current = null;
  }, [loading, altaScope, altaAllowed]);

  if (modulo === 'relatorio_alta') {
    if (loading && (!altaScope || lastAltaAllowed.current !== altaScope)) return <PageLoader />;
    if (!loading && !altaAllowed) return <AccessDenied />;
    return <>
      <div key={altaScope} hidden={loading} aria-hidden={loading || undefined} style={loading ? { display: 'none' } : undefined}>{children}</div>
      {loading && <PageLoader />}
    </>;
  }

  const isMaster = user?.role?.toLowerCase().trim() === 'master';
  const teamClinicalAccess = modulo === 'avaliacao_multi' && user?.ativo && ['profissional', 'enfermagem'].includes(user.role);
  const moduleAllowed = !(masterOnly && !isMaster) && (isMaster || !!teamClinicalAccess || can(modulo, 'can_view'));

  // Revalidação silenciosa: durante a renovação de sessão/permissões da MESMA
  // identidade/unidade/perfil, a página já liberada continua montada (evita
  // fechar o Prontuário e perder digitação). Revogação ou troca de contexto
  // continua desmontando assim que a nova decisão chega.
  if (loading) {
    if (moduleScope && lastAllowedScope.current === moduleScope) return <>{children}</>;
    return <PageLoader />;
  }

  if (!moduleAllowed) return <AccessDenied />;

  return <>{children}</>;
};

// Independent authorization for the unified administrative entry point.
const OperationalDataRoute: React.FC = () => {
  const {user}=useAuth();
  const {can,loading}=usePermissions();
  const access=operationalAccess(user,can('monitoramento_sistema','can_view'));
  if(loading)return <PageLoader />;
  if(!access.monitoramento&&!access.dados)return <AccessDenied />;
  return <ConfiguracoesAvancadas />;
};

// ─── APP ──────────────────────────────────────────────────────────────────────
const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthProvider>
            <PermissionsProvider>
             <DomainProviders>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/login" element={<LoginRedirect />} />
                  <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
                  <Route path="/agendar" element={<Suspense fallback={<PageLoader />}><AgendarOnline /></Suspense>} />
                  <Route path="/integracao-pec" element={<PecIntegration />} />
                  <Route path="/painel-tv" element={<Suspense fallback={<PageLoader />}><PainelTV /></Suspense>} />
                  <Route path="/painel/chamadas" element={<Suspense fallback={<PageLoader />}><PainelTV /></Suspense>} />
                  <Route path="/portal" element={<Suspense fallback={<PageLoader />}><PortalPaciente /></Suspense>} />
                  <Route path="/externo" element={<Suspense fallback={<PageLoader />}><LoginExterno /></Suspense>} />
                  <Route path="/externo/agendar" element={<Suspense fallback={<PageLoader />}><AgendamentoExterno /></Suspense>} />

                  {/* PainelLayout has its own internal Suspense for child routes */}
                  <Route
                    path="/painel"
                    element={
                      <ProtectedRoute>
                        <PainelLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<Dashboard />} />
                    <Route path="agenda" element={<ModuleRoute modulo="agenda"><Agenda /></ModuleRoute>} />
                    <Route path="exames" element={<ModuleRoute modulo="agenda"><AgendaExames /></ModuleRoute>} />
                    <Route path="fila" element={<ModuleRoute modulo="fila"><FilaEspera /></ModuleRoute>} />
                    <Route path="pacientes" element={<ModuleRoute modulo="pacientes"><Pacientes /></ModuleRoute>} />
                    <Route path="atualizacao-cadastral" element={<ModuleRoute modulo="pacientes"><AtualizacaoCadastral /></ModuleRoute>} />
                    <Route path="atendimentos" element={<ModuleRoute modulo="atendimento"><Atendimentos /></ModuleRoute>} />
                    <Route path="cockpit-ao-vivo" element={<ModuleRoute modulo="cockpit_unidade"><CockpitUnidade /></ModuleRoute>} />
                    <Route path="relatorios" element={<ModuleRoute modulo="relatorios"><Relatorios /></ModuleRoute>} />
                    <Route path="funcionarios" element={<ModuleRoute modulo="usuarios"><Funcionarios /></ModuleRoute>} />
                    
                    <Route path="portal-acessos" element={<ModuleRoute modulo="usuarios" masterOnly><PortalAcessos /></ModuleRoute>} />
                    <Route path="unidades" element={<ModuleRoute modulo="unidades_salas"><UnidadesSalas /></ModuleRoute>} />
                    <Route path="disponibilidade" element={<ModuleRoute modulo="disponibilidade"><Disponibilidade /></ModuleRoute>} />
                    <Route path="prontuario" element={<ModuleRoute modulo="prontuario"><Prontuario /></ModuleRoute>} />
                    <Route path="procedimentos-sigtap" element={<ModuleRoute modulo="prontuario"><ConsultaSigtap /></ModuleRoute>} />
                    <Route path="auditoria" element={<ModuleRoute modulo="logs_auditoria"><Auditoria /></ModuleRoute>} />
                    <Route path="triagem" element={<ModuleRoute modulo="triagem"><Triagem /></ModuleRoute>} />
                    <Route path="historico-triagem" element={<ModuleRoute modulo="historico_triagem"><HistoricoTriagem /></ModuleRoute>} />
                    <Route path="bloqueios" element={<ModuleRoute modulo="feriados_bloqueios"><Bloqueios /></ModuleRoute>} />
                    <Route path="tratamentos" element={<ModuleRoute modulo="tratamento"><Tratamentos /></ModuleRoute>} />
                    
                    <Route path="enfermagem" element={<ModuleRoute modulo="avaliacao_enfermagem"><AvaliacaoEnfermagem /></ModuleRoute>} />
                    <Route path="pts" element={<ModuleRoute modulo="pts"><PTSPage /></ModuleRoute>} />
                    <Route path="multiprofissional" element={<ModuleRoute modulo="avaliacao_multi"><AvaliacaoMultiprofissional /></ModuleRoute>} />
                    <Route path="configuracoes" element={<ModuleRoute modulo="usuarios" masterOnly><Configuracoes /></ModuleRoute>} />
                    <Route path="permissoes" element={<ModuleRoute modulo="usuarios" masterOnly><Permissoes /></ModuleRoute>} />
                    <Route path="configuracoes-avancadas" element={<OperationalDataRoute />} />
                    <Route path="monitoramento" element={<Navigate to={MONITORING_DESTINATION} replace />} />
                    <Route path="alta" element={<ModuleRoute modulo="relatorio_alta"><RelatorioAlta /></ModuleRoute>} />
                    <Route path="encaminhamentos" element={<ModuleRoute modulo="encaminhamento"><Encaminhamentos /></ModuleRoute>} />
                    <Route path="meu-prontuario" element={<ModuleRoute modulo="prontuario"><MeuProntuario /></ModuleRoute>} />
                    
                    <Route path="faltosos" element={<ModuleRoute modulo="faltosos"><Faltosos /></ModuleRoute>} />
                    <Route path="painel-chamadas" element={<ModuleRoute modulo="agenda"><PainelChamadasConfig /></ModuleRoute>} />
                    <Route path="bpa-exportar" element={<ModuleRoute modulo="bpa_exportar"><BpaExportar /></ModuleRoute>} />
                  </Route>

                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
             </DomainProviders>
          </PermissionsProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </ThemeProvider>
  </QueryClientProvider>
);

export default App;

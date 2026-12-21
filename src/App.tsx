import React, { useState, useEffect, Suspense, lazy, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import AppShell from './components/AppShell';
import LoginPage from './components/LoginPage';
import BarraSimulacaoGlobal from './components/BarraSimulacaoGlobal';
import ErrorBoundary from './components/ErrorBoundary';
import './modules/smartCache';
import { normalizarCargo } from './modules/authHelper';
import { initModernRuntimeBridge, navigateToRoute } from './modules/modernRuntimeBridge';
import {
  DASHBOARD_TABS,
  getRouteByTab,
  normalizeTabId,
  pathToTab
} from './routes/routeConfig';

// Code-splitting real por página: cada rota carrega apenas o código daquela página
const loadPaginaInicial = () => import('./components/PaginaInicial');
const loadGestaoRotinaPDCA = () => import('./components/GestaoRotinaPDCA');
const loadAgendaPEI = () => import('./components/AgendaPEI');
const loadHorarios = () => import('./components/Horarios');
const loadSubstituicaoPEI = () => import('./components/SubstituicaoPEI');
const loadProfessores = () => import('./components/Professores');
const loadGeradorAtas = () => import('./components/GeradorAtas');
const loadPresencaDiariaIA = () => import('./components/PresencaDiariaIA');
const loadCentralInteligenciaDashboards = () => import('./components/dashboards/CentralInteligenciaDashboards');
const loadModalImportarBoletimPDF = () => import('./components/ModalImportarBoletimPDF');
const loadConselhoBimestreEspecial = () => import('./components/ConselhoBimestreEspecial');
const loadGeradorHorarioDirecao = () => import('./components/GeradorHorarioDirecao');
const loadModuloAEE = () => import('./components/ModuloAEE');
const loadModuloDocumentos = () => import('./components/ModuloDocumentos');
const loadManutencaoBancoModal = () => import('./components/ManutencaoBancoModal');
const loadMuralPage = () => import('./components/MuralPage');
const loadAlunosPage = () => import('./components/AlunosPage');
const loadRegistrosPage = () => import('./components/RegistrosPage');
const loadSecretariaPage = () => import('./components/SecretariaPage');
const loadAdminPage = () => import('./components/AdminPage');
const loadEquipamentosPage = () => import('./components/EquipamentosPage');

const PAGE_LOADERS: Record<string, () => Promise<any>> = {
  inicio: loadPaginaInicial,
  mural: loadMuralPage,
  alunos: loadAlunosPage,
  registros: loadRegistrosPage,
  secretaria: loadSecretariaPage,
  admin: loadAdminPage,
  'rotina-pdca': loadGestaoRotinaPDCA,
  agenda: loadAgendaPEI,
  horarios: loadHorarios,
  'substituicao-pei': loadSubstituicaoPEI,
  professores: loadProfessores,
  'gerador-atas': loadGeradorAtas,
  'presenca-diaria': loadPresencaDiariaIA,
  'central-bi': loadCentralInteligenciaDashboards,
  'conselho-especial': loadConselhoBimestreEspecial,
  'gerador-horario-direcao': loadGeradorHorarioDirecao,
  aee: loadModuloAEE,
  documentos: loadModuloDocumentos,
  equipamentos: loadEquipamentosPage
};

const PaginaInicial = lazy(loadPaginaInicial);
const MuralPage = lazy(loadMuralPage);
const AlunosPage = lazy(loadAlunosPage);
const RegistrosPage = lazy(loadRegistrosPage);
const SecretariaPage = lazy(loadSecretariaPage);
const AdminPage = lazy(loadAdminPage);
const GestaoRotinaPDCA = lazy(loadGestaoRotinaPDCA);
const AgendaPEI = lazy(loadAgendaPEI);
const Horarios = lazy(loadHorarios);
const SubstituicaoPEI = lazy(loadSubstituicaoPEI);
const Professores = lazy(loadProfessores);
const GeradorAtas = lazy(loadGeradorAtas);
const PresencaDiariaIA = lazy(loadPresencaDiariaIA);
const CentralInteligenciaDashboards = lazy(loadCentralInteligenciaDashboards);
const ModalImportarBoletimPDF = lazy(loadModalImportarBoletimPDF);
const ConselhoBimestreEspecial = lazy(loadConselhoBimestreEspecial);
const GeradorHorarioDirecao = lazy(loadGeradorHorarioDirecao);
const ModuloAEE = lazy(loadModuloAEE);
const ModuloDocumentos = lazy(loadModuloDocumentos);
const EquipamentosPage = lazy(loadEquipamentosPage);
const ManutencaoBancoModal = lazy(loadManutencaoBancoModal);

function hasValidLocalSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawUser = localStorage.getItem('usuarioLogado');
    const token = localStorage.getItem('clovis_auth_token');
    if (!rawUser || !token) return false;
    const parsed = JSON.parse(rawUser);
    return Boolean(parsed && (parsed.email || parsed.nome));
  } catch {
    return false;
  }
}

function PageLoadingFallback() {
  return (
    <div className="w-full py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
      <div className="w-9 h-9 rounded-full border-4 border-slate-200 border-t-blue-700 animate-spin" />
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Carregando página...</p>
    </div>
  );
}

export default function App() {
  // Inicializa ponte leve de runtime (sem clovisLegacyApp.js!)
  initModernRuntimeBridge();

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => hasValidLocalSession());
  const [currentTab, setCurrentTab] = useState<string>(() => {
    if (typeof window === 'undefined') return 'inicio';
    const path = window.location.pathname;
    if (path === '/login') return 'inicio';
    return pathToTab(path);
  });
  const [userRole, setUserRole] = useState<string>(() => {
    if (typeof window !== 'undefined' && typeof (window as any).obterRoleAtual === 'function') {
      return (window as any).obterRoleAtual() || 'PROFESSOR';
    }
    return 'PROFESSOR';
  });
  const [isDbHealthModalOpen, setIsDbHealthModalOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [alunoBoletimGlobal, setAlunoBoletimGlobal] = useState<any | null>(null);
  const [modalBoletimGlobalAberto, setModalBoletimGlobalAberto] = useState(false);
  const prefetchedRef = useRef<Set<string>>(new Set());

  // Se alguém cair diretamente em /login já autenticado, vai para /inicio
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAuthenticated) {
      if (window.location.pathname !== '/login') {
        window.history.replaceState({}, '', '/login');
      }
      document.title = 'Login · EE Prof. Clóvis de Lucca';
      return;
    }
    if (window.location.pathname === '/' || window.location.pathname === '/login') {
      window.history.replaceState({ tab: 'inicio' }, '', '/inicio');
      setCurrentTab('inicio');
      (window as any).currentActiveTab = 'inicio';
    }
  }, [isAuthenticated]);

  // Atualiza título da aba do navegador conforme a página ativa
  useEffect(() => {
    if (!isAuthenticated) return;
    const meta = getRouteByTab(currentTab);
    document.title = `${meta.shortTitle} · EE Prof. Clóvis de Lucca`;
    (window as any).currentActiveTab = meta.tab;
  }, [currentTab, isAuthenticated]);

  // Sincronização com History API (Voltar/Avançar do navegador), troca de perfil e eventos globais
  useEffect(() => {
    const syncAll = () => {
      const authed = hasValidLocalSession();
      setIsAuthenticated((prev) => (prev === authed ? prev : authed));

      if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (authed && path !== '/login') {
          const fromUrl = pathToTab(path);
          setCurrentTab((prev) => (prev === fromUrl ? prev : fromUrl));
          (window as any).currentActiveTab = fromUrl;
        }
      }

      const nextRole =
        typeof window !== 'undefined' && typeof (window as any).obterRoleAtual === 'function'
          ? (window as any).obterRoleAtual()
          : 'PROFESSOR';
      setUserRole((prev) => (prev === nextRole ? prev : nextRole || 'PROFESSOR'));
    };

    const handleTabEvent = (ev: any) => {
      const tabFromEvent = ev?.detail?.tab;
      if (tabFromEvent) {
        const norm = normalizeTabId(tabFromEvent);
        setCurrentTab((prev) => (prev === norm ? prev : norm));
      }
      syncAll();
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    (window as any).abrirModalManutencaoBanco = () => setIsDbHealthModalOpen(true);
    (window as any).abrirModalImportarBoletimPDFGlobal = (ra: string) => {
      const raLimpo = String(ra || '').replace(/\D/g, '');
      const alunos = (window as any).allStudentsData;
      const al = Array.isArray(alunos) ? alunos.find((a: any) => String(a.ra).replace(/\D/g, '') === raLimpo) : null;
      if (al) {
        setAlunoBoletimGlobal(al);
        setModalBoletimGlobalAberto(true);
      } else if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Estudante não localizado na base ativa.', 'warning');
      }
    };
    if (!(window as any).abrirModalImportarBoletimPDF) {
      (window as any).abrirModalImportarBoletimPDF = (window as any).abrirModalImportarBoletimPDFGlobal;
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('popstate', syncAll);
    window.addEventListener('taborrolechange', handleTabEvent);
    window.addEventListener('clovis_simulated_user_changed', syncAll);
    window.addEventListener('clovis_role_changed', syncAll);
    window.addEventListener('storage', syncAll);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('popstate', syncAll);
      window.removeEventListener('taborrolechange', handleTabEvent);
      window.removeEventListener('clovis_simulated_user_changed', syncAll);
      window.removeEventListener('clovis_role_changed', syncAll);
      window.removeEventListener('storage', syncAll);
    };
  }, []);

  const handleNavigate = useCallback((tab: string) => {
    navigateToRoute(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handlePrefetchTab = useCallback((tab: string) => {
    const key = DASHBOARD_TABS.has(tab) ? 'central-bi' : normalizeTabId(tab);
    if (prefetchedRef.current.has(key)) return;
    const loader = PAGE_LOADERS[key];
    if (!loader) return;
    prefetchedRef.current.add(key);
    loader().catch(() => prefetchedRef.current.delete(key));
  }, []);

  const handleLogout = useCallback(() => {
    if (typeof (window as any).handleLogout === 'function') {
      (window as any).handleLogout();
    } else {
      localStorage.removeItem('clovis_auth_token');
      localStorage.removeItem('usuarioLogado');
      setIsAuthenticated(false);
    }
  }, []);

  if (!isAuthenticated) {
    return (
      <LoginPage
        onLoginSuccess={() => {
          setIsAuthenticated(true);
          const nextRole =
            typeof (window as any).obterRoleAtual === 'function' ? (window as any).obterRoleAtual() : 'PROFESSOR';
          setUserRole(nextRole || 'PROFESSOR');
          setCurrentTab('inicio');
          window.history.replaceState({ tab: 'inicio' }, '', '/inicio');
        }}
      />
    );
  }

  const roleNorm = normalizarCargo(String(userRole || 'PROFESSOR').toUpperCase().trim());
  const isSupervisorReadOnly = roleNorm === 'SUPERVISOR_ENSINO';
  const isProfessorComum = roleNorm === 'PROFESSOR' || roleNorm === 'PROF_AEE' || roleNorm === 'PROF_RECOMPOSICAO';

  const renderActivePage = () => {
    if (DASHBOARD_TABS.has(currentTab)) {
      return <CentralInteligenciaDashboards activeTab={currentTab} userRole={userRole} />;
    }

    switch (currentTab) {
      case 'inicio':
        return <PaginaInicial onNavigate={handleNavigate} />;
      case 'mural':
        return <MuralPage />;
      case 'alunos':
        return <AlunosPage />;
      case 'registros':
        return <RegistrosPage />;
      case 'secretaria':
        return <SecretariaPage />;
      case 'admin':
        return <AdminPage />;
      case 'professores': {
        const ok =
          isSupervisorReadOnly ||
          (!isProfessorComum &&
            (['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC', 'SECRETARIA'].includes(roleNorm) ||
              roleNorm.includes('VICE')));
        return ok ? <Professores userRole={userRole} /> : <PaginaInicial onNavigate={handleNavigate} />;
      }
      case 'agenda':
        return <AgendaPEI />;
      case 'rotina-pdca': {
        const ok =
          isSupervisorReadOnly ||
          (!isProfessorComum &&
            roleNorm !== 'SECRETARIA' &&
            ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC'].some(
              (r) => roleNorm === r || roleNorm.includes('VICE') || roleNorm.includes('DIRETOR') || roleNorm.includes('CGPG') || roleNorm.includes('PAAC')
            ));
        return ok ? (
          <GestaoRotinaPDCA />
        ) : (
          <div className="p-8 text-center text-red-600 font-bold bg-white rounded-2xl border border-red-200 m-4 shadow-sm">
            <i className="fa-solid fa-lock text-2xl mb-2 block" />
            Acesso Restrito ao Módulo Tarefas PDCA
          </div>
        );
      }
      case 'horarios':
        return <Horarios />;
      case 'substituicao-pei':
        return !isProfessorComum ? <SubstituicaoPEI /> : <PaginaInicial onNavigate={handleNavigate} />;
      case 'gerador-atas': {
        const ok =
          isSupervisorReadOnly ||
          (!isProfessorComum &&
            (['DIRETOR', 'SENIOR_GOE', 'GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC'].includes(roleNorm) ||
              roleNorm.includes('VICE') ||
              roleNorm.includes('GOE') ||
              roleNorm.includes('PAAC')));
        return ok ? (
          <GeradorAtas />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block" />
            Acesso Restrito: O Gerador de Atas é exclusivo para Direção, Vice-Direção, CGPG, PAAC e GOE.
          </div>
        );
      }
      case 'conselho-especial': {
        const ok =
          isSupervisorReadOnly ||
          (!isProfessorComum &&
            (['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG'].includes(roleNorm) || roleNorm.includes('VICE')));
        return ok ? (
          <ConselhoBimestreEspecial />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block" />
            Acesso Sigiloso Restrito: O Conselho de Bimestre é exclusivo para Direção, Vice-Direção e CGPG.
          </div>
        );
      }
      case 'gerador-horario-direcao': {
        const ok = roleNorm === 'DIRETOR' || roleNorm === 'VICE_DIRETOR' || roleNorm.includes('VICE');
        return ok ? (
          <GeradorHorarioDirecao />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block" />
            Acesso Sigiloso Restrito: O Gerador de Horários é exclusivo para Direção e Vice-Direção.
          </div>
        );
      }
      case 'documentos':
        return roleNorm !== 'SECRETARIA' ? (
          <ModuloDocumentos />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block" />
            Acesso Restrito: O módulo Documentos é destinado a docentes e equipe pedagógica.
          </div>
        );
      case 'equipamentos':
        return <EquipamentosPage />;
      case 'aee': {
        const ok =
          isSupervisorReadOnly ||
          roleNorm === 'DIRETOR' ||
          roleNorm === 'SENIOR_GOE' ||
          roleNorm === 'GOE' ||
          roleNorm.includes('GOE') ||
          roleNorm === 'VICE_DIRETOR' ||
          roleNorm.includes('VICE') ||
          roleNorm === 'CGPG' ||
          roleNorm === 'CGPCG' ||
          roleNorm === 'PROF_AEE';
        return ok ? (
          <ModuloAEE />
        ) : (
          <div className="p-8 text-center text-slate-700 bg-white rounded-2xl border border-slate-200 m-4 shadow-xs space-y-3">
            <i className="fa-solid fa-lock text-2xl text-rose-600 block" />
            <p className="font-bold text-rose-700">
              Acesso Restrito: O módulo AEE é exclusivo para Prof AEE, CGPG, Vice-Direção, Direção e GOE.
            </p>
            <button
              type="button"
              onClick={() => {
                (window as any).__documentosInitialSubtab = 'pei';
                handleNavigate('documentos');
              }}
              className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800 cursor-pointer"
            >
              Ir para Documentos → PEI
            </button>
          </div>
        );
      }
      case 'presenca-diaria':
        return !isProfessorComum ? <PresencaDiariaIA /> : <PaginaInicial onNavigate={handleNavigate} />;
      default:
        return <PaginaInicial onNavigate={handleNavigate} />;
    }
  };

  return (
    <AppShell
      activeTab={currentTab}
      userRole={userRole}
      isOnline={isOnline}
      onNavigate={handleNavigate}
      onPrefetchTab={handlePrefetchTab}
      onLogout={handleLogout}
    >
      {/* Monta EXCLUSIVAMENTE a página ativa — DOM enxuto e resposta imediata */}
      <ErrorBoundary key={currentTab} fallbackTitle="Erro ao carregar a página selecionada">
        <Suspense fallback={<PageLoadingFallback />}>
          {renderActivePage()}
        </Suspense>
      </ErrorBoundary>

      {modalBoletimGlobalAberto && (
        <Suspense fallback={null}>
          <ModalImportarBoletimPDF
            aluno={alunoBoletimGlobal}
            aberto={modalBoletimGlobalAberto}
            aoFechar={() => {
              setModalBoletimGlobalAberto(false);
              setAlunoBoletimGlobal(null);
            }}
          />
        </Suspense>
      )}

      <BarraSimulacaoGlobal />

      {isDbHealthModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <Suspense fallback={null}>
            <ManutencaoBancoModal
              isOpen={isDbHealthModalOpen}
              onClose={() => setIsDbHealthModalOpen(false)}
            />
          </Suspense>,
          document.body
        )}
    </AppShell>
  );
}

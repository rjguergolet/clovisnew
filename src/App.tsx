import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import PaginaInicial from './components/PaginaInicial';
import GestaoRotinaPDCA from './components/GestaoRotinaPDCA';
import AgendaPEI from './components/AgendaPEI';
import Horarios from './components/Horarios';
import SubstituicaoPEI from './components/SubstituicaoPEI';
import Professores from './components/Professores';
import Auditoria from './components/Auditoria';
import GeradorAtas from './components/GeradorAtas';
import PresencaDiariaIA from './components/PresencaDiariaIA';
import CentralInteligenciaDashboards from './components/dashboards/CentralInteligenciaDashboards';
import RelatorioAlteracoesModal from './components/RelatorioAlteracoesModal';
import ModalImportarBoletimPDF from './components/ModalImportarBoletimPDF';
import ConselhoBimestreEspecial from './components/ConselhoBimestreEspecial';
import GeradorHorarioDirecao from './components/GeradorHorarioDirecao';
import ModuloAEE from './components/ModuloAEE';
import ModuloDocumentos from './components/ModuloDocumentos';
import BarraSimulacaoGlobal from './components/BarraSimulacaoGlobal';
import ManutencaoBancoModal from './components/ManutencaoBancoModal';
import ErrorBoundary from './components/ErrorBoundary';

// Inicializa módulos globais (window.*)
import './modules/smartCache';
import './modules/fechamentoNotasManager';
import './modules/digitarBoletimModal';
import './modules/ajusteFrequenciaSedModal';
import './modules/backupManager';
import { normalizarCargo } from './modules/authHelper';

export default function App() {
  const [currentTab, setCurrentTab] = useState(
    typeof window !== 'undefined' && (window as any).currentActiveTab ? (window as any).currentActiveTab : 'inicio'
  );
  const [userRole, setUserRole] = useState('PROFESSOR');
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [isDbHealthModalOpen, setIsDbHealthModalOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [alunoBoletimGlobal, setAlunoBoletimGlobal] = useState<any | null>(null);
  const [modalBoletimGlobalAberto, setModalBoletimGlobalAberto] = useState(false);

  useEffect(() => {
    const syncState = () => {
      if (typeof window !== 'undefined' && (window as any).currentActiveTab) {
        setCurrentTab((window as any).currentActiveTab);
      }
      const role = typeof window !== 'undefined' && typeof (window as any).obterRoleAtual === 'function'
        ? (window as any).obterRoleAtual()
        : ((window as any)?.currentUserRole || 'PROFESSOR');
      setUserRole(role || 'PROFESSOR');
    };

    syncState();

    (window as any).abrirRelatorioAuditoria = () => {
      setIsAuditModalOpen(true);
    };
    (window as any).abrirModalManutencaoBanco = () => {
      setIsDbHealthModalOpen(true);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    window.addEventListener('taborrolechange', syncState);
    window.addEventListener('clovis_simulated_user_changed', syncState);
    window.addEventListener('clovis_role_changed', syncState);
    window.addEventListener('popstate', syncState);
    window.addEventListener('storage', syncState);

    (window as any).abrirModalImportarBoletimPDFGlobal = (ra: string) => {
      const raLimpo = String(ra || '').replace(/\D/g, '');
      const alunos = (window as any).allStudentsData;
      let al = Array.isArray(alunos) ? alunos.find((a: any) => String(a.ra).replace(/\D/g, '') === raLimpo) : null;
      if (!al && (window as any).currentAlunoModalData) {
        const modalRa = String((window as any).currentAlunoModalData.ra || '').replace(/\D/g, '');
        if (modalRa === raLimpo) {
          al = (window as any).currentAlunoModalData;
        }
      }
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

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('taborrolechange', syncState);
      window.removeEventListener('clovis_simulated_user_changed', syncState);
      window.removeEventListener('clovis_role_changed', syncState);
      window.removeEventListener('popstate', syncState);
      window.removeEventListener('storage', syncState);
      if ((window as any).abrirRelatorioAuditoria) {
        delete (window as any).abrirRelatorioAuditoria;
      }
      if ((window as any).abrirModalManutencaoBanco) {
        delete (window as any).abrirModalManutencaoBanco;
      }
      if ((window as any).abrirModalImportarBoletimPDFGlobal) {
        delete (window as any).abrirModalImportarBoletimPDFGlobal;
      }
    };
  }, []);

  const roleUpper = String(userRole || 'PROFESSOR').toUpperCase().trim();
  const roleNorm = normalizarCargo(roleUpper);
  const isSupervisorReadOnly = roleNorm === 'SUPERVISOR_ENSINO';
  const isProfessorComum = roleNorm === 'PROFESSOR' || roleNorm === 'PROF_AEE' || roleNorm === 'PROF_RECOMPOSICAO';
  const isAuthorizedPDCA = isSupervisorReadOnly || (!isProfessorComum && roleNorm !== 'SECRETARIA' && [
    'DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC'
  ].some((r) => roleNorm === r || roleNorm.includes('VICE') || roleNorm.includes('DIRETOR') || roleNorm.includes('CGPG') || roleNorm.includes('PAAC')));
  const isAuthorizedProfessores = isSupervisorReadOnly || (!isProfessorComum && (
    ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC', 'SECRETARIA'].includes(roleNorm) ||
    roleNorm.includes('VICE')
  ));
  const isAuthorizedSubstituicaoPEI = !isProfessorComum;
  const isAuthorizedPresencaDiaria = !isProfessorComum;
  const isAuthorizedGeradorAtas = isSupervisorReadOnly || (!isProfessorComum && (
    ['DIRETOR', 'SENIOR_GOE', 'GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC'].includes(roleNorm) ||
    roleNorm.includes('VICE') ||
    roleNorm.includes('GOE') ||
    roleNorm.includes('PAAC')
  ));
  const isAuthorizedConselhoEspecial = isSupervisorReadOnly || (!isProfessorComum && (
    ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'CGPCG'].includes(roleNorm) ||
    roleNorm.includes('VICE')
  ));
  const isAuthorizedAuditoria = isSupervisorReadOnly || roleNorm === 'DIRETOR' || roleNorm === 'SENIOR_GOE' || roleNorm === 'VICE_DIRETOR' || roleNorm.includes('VICE');
  const isAuthorizedGeradorHorarioDirecao = roleNorm === 'DIRETOR' || roleNorm === 'VICE_DIRETOR' || roleNorm.includes('VICE');
  const isAuthorizedAEE =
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
  const isAuthorizedDocumentos = roleNorm !== 'SECRETARIA';

  const renderizarConteudoDaAba = () => {
    switch (currentTab) {
      case 'inicio':
        return (
          <PaginaInicial
            onNavigate={(tab) => {
              if (typeof (window as any).switchTab === 'function') {
                (window as any).switchTab(tab);
              } else {
                setCurrentTab(tab);
              }
            }}
          />
        );
      case 'auditoria':
        return isAuthorizedAuditoria ? (
          <Auditoria />
        ) : (
          <div className="p-8 text-center text-red-600 font-bold bg-white rounded-2xl border border-red-200 m-4 shadow-sm">
            <i className="fa-solid fa-lock text-2xl mb-2 block"></i>
            Acesso Restrito: O módulo de Auditoria é exclusivo para Direção e Vice-Direção.
          </div>
        );
      case 'professores':
        return isAuthorizedProfessores ? (
          <Professores userRole={userRole} />
        ) : (
          <PaginaInicial
            onNavigate={(tab) => {
              if (typeof (window as any).switchTab === 'function') {
                (window as any).switchTab(tab);
              } else {
                setCurrentTab(tab);
              }
            }}
          />
        );
      case 'agenda':
        return <AgendaPEI />;
      case 'rotina-pdca':
        return isAuthorizedPDCA ? <GestaoRotinaPDCA /> : (
          <div className="p-8 text-center text-red-600 font-bold bg-white rounded-2xl border border-red-200 m-4 shadow-sm">
            <i className="fa-solid fa-lock text-2xl mb-2 block"></i>
            Acesso Restrito ao Módulo Tarefas PDCA
          </div>
        );
      case 'dash-evasao':
      case 'dash-academico':
      case 'dash-pontualidade':
      case 'dash-convivencia':
      case 'dash-pei':
      case 'dash-docente':
      case 'dash-governanca':
      case 'dash-aprovacao':
      case 'dashboard':
      case 'dashboard-geral':
      case 'dashboard-atrasos':
      case 'dashboard-notas':
      case 'dash-projetos-pei':
      case 'comparativo-frequencia':
        return (
          <CentralInteligenciaDashboards
            activeTab={currentTab}
            userRole={userRole}
          />
        );
      case 'horarios':
        return <Horarios />;
      case 'substituicao-pei':
        return isAuthorizedSubstituicaoPEI ? (
          <SubstituicaoPEI />
        ) : (
          <PaginaInicial
            onNavigate={(tab) => {
              if (typeof (window as any).switchTab === 'function') {
                (window as any).switchTab(tab);
              } else {
                setCurrentTab(tab);
              }
            }}
          />
        );
      case 'gerador-atas':
        return isAuthorizedGeradorAtas ? (
          <GeradorAtas />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block"></i>
            Acesso Restrito: O Gerador de Atas é exclusivo para Direção, Vice-Direção, CGPG, PAAC e GOE.
          </div>
        );
      case 'conselho-especial':
        return isAuthorizedConselhoEspecial ? (
          <ConselhoBimestreEspecial />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block"></i>
            Acesso Sigiloso Restrito: O módulo Especial (Conselho de Bimestre) é exclusivo para Direção, Vice-Direção e CGPG.
          </div>
        );
      case 'gerador-horario-direcao':
        return isAuthorizedGeradorHorarioDirecao ? (
          <GeradorHorarioDirecao />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block"></i>
            Acesso Sigiloso Restrito: O Gerador de Horários é exclusivo para Direção e Vice-Direção.
          </div>
        );
      case 'documentos':
        return isAuthorizedDocumentos ? (
          <ModuloDocumentos />
        ) : (
          <div className="p-8 text-center text-rose-700 font-bold bg-white rounded-2xl border border-rose-200 m-4 shadow-xs">
            <i className="fa-solid fa-lock text-2xl mb-2 block"></i>
            Acesso Restrito: O módulo Documentos é destinado a docentes e equipe pedagógica.
          </div>
        );
      case 'aee':
        return isAuthorizedAEE ? (
          <ModuloAEE />
        ) : (
          <div className="p-8 text-center text-slate-700 bg-white rounded-2xl border border-slate-200 m-4 shadow-xs space-y-3">
            <i className="fa-solid fa-lock text-2xl text-rose-600 block"></i>
            <p className="font-bold text-rose-700">
              Acesso Restrito: O módulo AEE é exclusivo para Prof AEE, CGPG, Vice-Direção, Direção e GOE.
            </p>
            <p className="text-xs text-slate-600">
              Para preencher o PEI (Plano Educacional Individualizado) ou o Guia de Aprendizagem, acesse o módulo <strong>Documentos</strong>.
            </p>
            <button
              type="button"
              onClick={() => {
                (window as any).__documentosInitialSubtab = 'pei';
                if (typeof (window as any).switchTab === 'function') {
                  (window as any).switchTab('documentos');
                }
              }}
              className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800 cursor-pointer"
            >
              Ir para Documentos → PEI
            </button>
          </div>
        );
      case 'presenca-diaria':
        return isAuthorizedPresencaDiaria ? (
          <PresencaDiariaIA />
        ) : (
          <PaginaInicial
            onNavigate={(tab) => {
              if (typeof (window as any).switchTab === 'function') {
                (window as any).switchTab(tab);
              } else {
                setCurrentTab(tab);
              }
            }}
          />
        );
      default:
        return (
          <PaginaInicial
            onNavigate={(tab) => {
              if (typeof (window as any).switchTab === 'function') {
                (window as any).switchTab(tab);
              } else {
                setCurrentTab(tab);
              }
            }}
          />
        );
    }
  };

  return (
    <div className="w-full h-full min-h-screen bg-transparent text-slate-800 font-sans">
      {isSupervisorReadOnly && (
        <div className="bg-slate-900 text-slate-100 border-b border-slate-700/80 px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2 print:hidden">
          <i className="fa-solid fa-eye text-cyan-400"></i>
          <span>
            <strong className="font-bold text-white">Supervisor de Ensino · Modo Somente Leitura</strong>
            <span className="hidden sm:inline text-slate-300"> — Consulta liberada nos módulos escolares; cadastros, edições e exclusões estão desativados.</span>
          </span>
        </div>
      )}
      {!isOnline && (
        <div className="bg-amber-500 text-amber-950 px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-md sticky top-0 z-50">
          <i className="fa-solid fa-triangle-exclamation"></i>
          <span>Modo Offline: Você está desconectado da internet. Os dados em cache continuam disponíveis para consulta.</span>
        </div>
      )}

      <main className="w-full min-w-0">
        <ErrorBoundary fallbackTitle="Erro ao carregar o módulo selecionado">
          {renderizarConteudoDaAba()}
        </ErrorBoundary>

        <RelatorioAlteracoesModal
          isOpen={isAuditModalOpen}
          onClose={() => setIsAuditModalOpen(false)}
        />

        <ModalImportarBoletimPDF
          aluno={alunoBoletimGlobal}
          aberto={modalBoletimGlobalAberto}
          aoFechar={() => {
            setModalBoletimGlobalAberto(false);
            setAlunoBoletimGlobal(null);
          }}
        />
      </main>

      <BarraSimulacaoGlobal />

      {typeof document !== 'undefined' &&
        createPortal(
          <ManutencaoBancoModal
            isOpen={isDbHealthModalOpen}
            onClose={() => setIsDbHealthModalOpen(false)}
          />,
          document.body
        )}
    </div>
  );
}

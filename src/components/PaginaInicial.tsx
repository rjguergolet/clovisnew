import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, doc } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import {
  obterUsuarioAtivoCompleto,
  obterUsuarioSimulado,
  definirUsuarioSimulado,
  isDiretorReal,
  obterRotuloCargoAmigavel,
  normalizarCargo
} from '../modules/authHelper';
import { normalizeTeacherName, isRegularTeachingClass, isAlunoAtivo } from '../utils';
import {
  parsePercentualSeguro,
  construirIndiceFrequenciaDiaria,
  normalizarRa,
  toIsoDate
} from '../modules/inteligenciaDataEngine';
import {
  verificarStatus,
  calcularStatusPrazoTarefa,
  getNormalizedFreqKey,
  getNivelKey,
  getCurrentUserEmail,
  getDefaultAntecedencia,
  NIVEIS_DEFINICOES
} from './GestaoRotinaPDCA';
import { obterAnoLetivoVigente, ehRegistroDoAnoVigente } from '../modules/anoLetivoHelper';
import PaginaInicialModals from './home/PaginaInicialModals';
import SecretariaWorkspace from './home/SecretariaWorkspace';

declare global {
  interface Window {
    obterIdentificacaoUsuarioCompleta?: () => any;
    ocorrenciasTopLevel?: any[];
    usuarioEAlvoDoRecado?: (recado: any, userOverride?: any) => boolean;
    darCienteRecado?: (recadoId: string) => Promise<any> | void;
    usuarioDeuCienteRecado?: (recado: any, userOverride?: any) => boolean;
    showToast?: (msg: string, type?: string, duration?: number) => void;
    realUserRole?: string;
    currentUserRole?: string;
    userRole?: string;
    cargoReal?: string;
    currentActiveTab?: string;
    currentUserEmail?: string;
    switchTab?: (tabName: string) => void;
    abrirFichaAluno?: (ra: string) => void;
    navegarEAbrirFichaAluno?: (ra: string) => void;
    allStudentsData?: any[];
    __clovisHomeCache?: any;
    __clovisHomeAlunosResumo?: any[];
    __documentosInitialSubtab?: string;
    __equipamentosPreAgendamento?: any;
    __equipamentosInitialNav?: any;
    usuariosCache?: any[];
    muralRecadosCache?: any[];
    rotinaEquipeCache?: any[];
    tasksCache?: any[];
    eventosCache?: any[];
    gradeCache?: any[];
    substituicoesCache?: any[];
    frequenciaDiariaCache?: any[];
    notificacoesTutorCache?: any[];
    verificarGatilhoAtrasosMes?: (alunoObj: any) => Promise<any>;
    emitirTermoCienciaFrequenciaGatilho?: (ra: string, totalMes?: number) => void;
  }
}

interface PaginaInicialProps {
  onNavigate?: (tabName: string) => void;
}

const PERIODOS_HORARIOS: Record<number, string> = {
  1: '07:00 - 07:50',
  2: '07:50 - 08:40',
  3: '08:50 - 09:40',
  4: '09:40 - 10:30',
  5: '10:30 - 11:20',
  6: '12:20 - 13:10',
  7: '13:10 - 14:00',
  8: '14:20 - 15:10',
  9: '15:10 - 16:00',
  10: '16:10 - 17:00',
  11: '17:00 - 17:50',
  12: '17:50 - 18:40',
  13: '19:40 - 20:30',
  14: '20:30 - 21:20'
};

const CARGOS_SIMULACAO_GENERICA: Array<{ value: string; label: string }> = [
  { value: 'SENIOR_GOE', label: 'Sênior / GOE' },
  { value: 'VICE_DIRETOR', label: 'Vice-Direção' },
  { value: 'CGPG', label: 'CGPG' },
  { value: 'PAAC', label: 'PAAC' },
  { value: 'PROFESSOR', label: 'Professor (Genérico)' },
  { value: 'PROF_AEE', label: 'Prof. AEE (Genérico)' },
  { value: 'PROF_RECOMPOSICAO', label: 'Prof. Recomposição (Genérico)' },
  { value: 'SECRETARIA', label: 'Secretaria' },
  { value: 'SUPERVISOR_ENSINO', label: 'Supervisor de Ensino (Somente Leitura)' }
];

const getInitialHomeCache = () => {
  if (typeof window === 'undefined') return null;
  if (window.__clovisHomeCache) return window.__clovisHomeCache;
  try {
    const raw = sessionStorage.getItem('clovis_home_cache');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        window.__clovisHomeCache = parsed;
        return parsed;
      }
    }
  } catch {}
  return null;
};

export default function PaginaInicial({ onNavigate }: PaginaInicialProps) {
  const [currentUser, setCurrentUser] = useState(() => obterUsuarioAtivoCompleto());
  const [simuladoGlobal, setSimuladoGlobal] = useState<any>(() => obterUsuarioSimulado());
  const [ehDiretorRealState, setEhDiretorRealState] = useState<boolean>(() => isDiretorReal());

  // Modo de visualização: 'foco' (ultrarrápido) vs 'completo' (Analítico)
  const [modoVisualizacao, setModoVisualizacao] = useState<'foco' | 'completo'>(() => {
    try {
      const saved = localStorage.getItem('clovis_modo_visualizacao');
      if (saved === 'completo' || saved === 'analitico') return 'completo';
      return 'foco';
    } catch {
      return 'foco';
    }
  });
  const [modoCarregado, setModoCarregado] = useState<'nenhum' | 'foco' | 'completo'>(() => {
    const c = getInitialHomeCache();
    if (!c) return 'nenhum';
    return c.mode === 'analitico' || c.mode === 'completo' ? 'completo' : 'foco';
  });
  const [carregandoAnalitico, setCarregandoAnalitico] = useState(false);

  // Dados globais com hidratação instantânea
  const initialCache = useMemo(() => getInitialHomeCache(), []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [revalidando, setRevalidando] = useState(false);

  const [usuarios, setUsuarios] = useState<any[]>(() =>
    initialCache?.usuarios || (typeof window !== 'undefined' && Array.isArray(window.usuariosCache) ? window.usuariosCache : [])
  );
  const [recados, setRecados] = useState<any[]>(() =>
    initialCache?.recados || (typeof window !== 'undefined' && Array.isArray(window.muralRecadosCache) ? window.muralRecadosCache : [])
  );
  const [tarefas, setTarefas] = useState<any[]>(() => {
    if (initialCache?.tarefas?.length) return initialCache.tarefas;
    if (typeof window !== 'undefined' && Array.isArray(window.rotinaEquipeCache) && window.rotinaEquipeCache.length > 0) {
      return window.rotinaEquipeCache;
    }
    if (typeof window !== 'undefined' && Array.isArray(window.tasksCache) && window.tasksCache.length > 0) {
      return window.tasksCache;
    }
    return [];
  });
  const [eventos, setEventos] = useState<any[]>(() =>
    initialCache?.eventos || (typeof window !== 'undefined' && Array.isArray(window.eventosCache) ? window.eventosCache : [])
  );
  const [alunos, setAlunos] = useState<any[]>(() => {
    if (initialCache?.alunos?.length) return initialCache.alunos;
    if (typeof window !== 'undefined' && Array.isArray(window.allStudentsData) && window.allStudentsData.length > 0) {
      return window.allStudentsData;
    }
    try {
      const c = typeof window !== 'undefined' ? localStorage.getItem('alunos_cache') : null;
      if (c) {
        const parsed = JSON.parse(c);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (typeof window !== 'undefined') window.allStudentsData = parsed;
          return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [ocorrencias, setOcorrencias] = useState<any[]>(() => {
    if (initialCache?.ocorrencias?.length) return initialCache.ocorrencias;
    if (typeof window !== 'undefined' && Array.isArray(window.ocorrenciasTopLevel) && window.ocorrenciasTopLevel.length > 0) {
      return window.ocorrenciasTopLevel;
    }
    return [];
  });
  const [horarios, setHorarios] = useState<any[]>(() =>
    initialCache?.horarios || (typeof window !== 'undefined' && Array.isArray(window.gradeCache) ? window.gradeCache : [])
  );
  const [substituicoes, setSubstituicoes] = useState<any[]>(() => {
    if (initialCache?.substituicoes?.length) return initialCache.substituicoes;
    if (typeof window !== 'undefined' && Array.isArray(window.substituicoesCache) && window.substituicoesCache.length > 0) {
      return window.substituicoesCache;
    }
    return [];
  });
  const [frequenciaDiaria, setFrequenciaDiaria] = useState<any[]>(() => {
    if (initialCache?.frequenciaDiaria?.length) return initialCache.frequenciaDiaria;
    if (typeof window !== 'undefined' && Array.isArray(window.frequenciaDiariaCache) && window.frequenciaDiariaCache.length > 0) {
      return window.frequenciaDiariaCache;
    }
    return [];
  });
  const [notificacoesTutor, setNotificacoesTutor] = useState<any[]>(() => {
    if (initialCache?.notificacoesTutor?.length) return initialCache.notificacoesTutor;
    if (typeof window !== 'undefined' && Array.isArray(window.notificacoesTutorCache) && window.notificacoesTutorCache.length > 0) {
      return window.notificacoesTutorCache;
    }
    return [];
  });
  const [obsAtendimentoNotif, setObsAtendimentoNotif] = useState<Record<string, string>>({});

  // Abas principais da página inicial compacta
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'pendencias' | 'secretaria' | 'pdca' | 'alunos' | 'mural'>(() =>
    normalizarCargo(obterUsuarioAtivoCompleto()?.cargo) === 'SECRETARIA' ? 'secretaria' : 'pendencias'
  );
  const [pendenciaFiltro, setPendenciaFiltro] = useState<'todas' | 'urgentes' | 'mural' | 'pdca' | 'alunos' | 'substituicoes' | 'equipamentos'>('todas');
  const [equipResumoInicio, setEquipResumoInicio] = useState<{
    hoje: string;
    contadores: { emUsoAgora: number; paraEntregarHoje: number; atrasados: number; devolvidosHoje: number; manutencao: number };
    minhasReservasHoje: any[];
    meusAtrasados: any[];
    alertasAtrasados: any[];
    reservasHojeTodas: any[];
  } | null>(null);

  // Filtros PDCA
  const [pdcaScopeView, setPdcaScopeView] = useState<'equipe' | 'minhas'>('equipe');
  const [pdcaStatusFilter, setPdcaStatusFilter] = useState<'pendentes' | 'urgentes' | 'todas' | 'concluidas'>('pendentes');
  const [pdcaTeamFilter, setPdcaTeamFilter] = useState<string>('TODOS');

  // Monitor de Ciência do Mural e Busca Ativa
  const [recadoSelecionadoMonitor, setRecadoSelecionadoMonitor] = useState<string>('');
  const [filtroProfPendentes, setFiltroProfPendentes] = useState('');
  const [filtroStatusBuscaAtiva, setFiltroStatusBuscaAtiva] = useState<'ATIVOS' | 'TODOS' | 'INATIVOS'>('ATIVOS');

  // Modais
  const [modalRecado, setModalRecado] = useState<any | null>(null);
  const [modalAula, setModalAula] = useState<any | null>(null);
  const [modalEvento, setModalEvento] = useState<any | null>(null);
  const [modalOcorrencia, setModalOcorrencia] = useState<any | null>(null);
  const [modalAluno, setModalAluno] = useState<any | null>(null);

  const [modalNovaTarefa, setModalNovaTarefa] = useState(false);
  const [novaTarefaTitulo, setNovaTarefaTitulo] = useState('');
  const [novaTarefaDesc, setNovaTarefaDesc] = useState('');
  const [novaTarefaFreq, setNovaTarefaFreq] = useState('Semanal');
  const [novaTarefaPrazo, setNovaTarefaPrazo] = useState('');
  const [novaTarefaAtribuir, setNovaTarefaAtribuir] = useState('');
  const [novaTarefaDiaSemana, setNovaTarefaDiaSemana] = useState<number>(5);
  const [novaTarefaDiaMes, setNovaTarefaDiaMes] = useState<number>(25);
  const [novaTarefaHorarioLimite, setNovaTarefaHorarioLimite] = useState('');
  const [novaTarefaAntecedencia, setNovaTarefaAntecedencia] = useState<number>(1);

  const [customLogoUrl, setCustomLogoUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? localStorage.getItem('clovis_custom_logo') || '/logo-clovis.svg' : '/logo-clovis.svg'
  );
  const [anoLetivo, setAnoLetivo] = useState<string>(() => String(obterAnoLetivoVigente()));

  const navegarPara = useCallback(
    (tab: string, initialDocSubtab?: string) => {
      if (initialDocSubtab && typeof window !== 'undefined') {
        window.__documentosInitialSubtab = initialDocSubtab;
      }
      if (onNavigate) {
        onNavigate(tab);
      } else if (typeof window !== 'undefined' && typeof window.switchTab === 'function') {
        window.switchTab(tab);
      }
    },
    [onNavigate]
  );

  // Sincronização Global com authHelper (Sem simulação local isolada!)
  useEffect(() => {
    let lastUserSig = '';
    let lastSimSig = '';
    let lastDirFlag: boolean | null = null;
    const syncUser = () => {
      const u =
        typeof window.obterIdentificacaoUsuarioCompleta === 'function'
          ? window.obterIdentificacaoUsuarioCompleta()
          : obterUsuarioAtivoCompleto();
      const sim = obterUsuarioSimulado();
      const dir = isDiretorReal();
      const uSig = `${u?.email || ''}|${u?.cargo || ''}|${u?.nome || ''}|${u?.professorVinculado || ''}`;
      const simSig = sim ? `${sim.email || ''}|${sim.roleNorm || sim.cargo || ''}|${sim.nome || ''}` : '';
      if (uSig !== lastUserSig) {
        lastUserSig = uSig;
        setCurrentUser(u);
      }
      if (simSig !== lastSimSig) {
        lastSimSig = simSig;
        setSimuladoGlobal(sim);
      }
      if (dir !== lastDirFlag) {
        lastDirFlag = dir;
        setEhDiretorRealState(dir);
      }
    };

    const handleLogoChanged = (e: any) => {
      const newLogo = e?.detail?.logoUrl || localStorage.getItem('clovis_custom_logo') || '/logo-clovis.svg';
      setCustomLogoUrl(newLogo);
    };

    const handleAnoChanged = (e: any) => {
      setAnoLetivo(e?.detail ? String(e.detail) : String(obterAnoLetivoVigente()));
    };

    syncUser();
    window.addEventListener('clovis_simulated_user_changed', syncUser);
    window.addEventListener('clovis_role_changed', syncUser);
    window.addEventListener('taborrolechange', syncUser);
    window.addEventListener('storage', syncUser);
    window.addEventListener('clovis_logo_changed', handleLogoChanged);
    window.addEventListener('clovis_ano_letivo_changed', handleAnoChanged);
    return () => {
      window.removeEventListener('clovis_simulated_user_changed', syncUser);
      window.removeEventListener('clovis_role_changed', syncUser);
      window.removeEventListener('taborrolechange', syncUser);
      window.removeEventListener('storage', syncUser);
      window.removeEventListener('clovis_logo_changed', handleLogoChanged);
      window.removeEventListener('clovis_ano_letivo_changed', handleAnoChanged);
    };
  }, []);

  // Perfil e Permissões Efetivas
  const activeRole = useMemo(() => normalizarCargo(currentUser?.cargo || 'PROFESSOR'), [currentUser]);
  const roleNorm = activeRole.toUpperCase().replace(/-/g, '_');
  const isProfessor = roleNorm === 'PROFESSOR' || roleNorm === 'PROF_AEE' || roleNorm === 'PROF_RECOMPOSICAO';
  const isPAAC = roleNorm === 'PAAC' || roleNorm === 'PROFESSOR_PAAC';
  const isCoord = roleNorm === 'CGPG' || roleNorm === 'CGPCG';
  const isDiretorRole = roleNorm === 'DIRETOR' || roleNorm === 'SENIOR_GOE';
  const isViceRole = roleNorm === 'VICE_DIRETOR' || roleNorm.includes('VICE');
  const isDirecao = isDiretorRole || isViceRole;
  const isPdcaLeadership = isDirecao || isCoord;
  const isSecretaria = roleNorm === 'SECRETARIA';
  const isSupervisor = roleNorm === 'SUPERVISOR_ENSINO';
  const canAccessRotinaPDCA = isPdcaLeadership || isPAAC || isSupervisor;
  const isAuthorizedAEE =
    roleNorm === 'DIRETOR' ||
    roleNorm === 'SENIOR_GOE' ||
    roleNorm === 'GOE' ||
    isViceRole ||
    isCoord ||
    roleNorm === 'PROF_AEE' ||
    isSupervisor;

  // Ajusta aba inicial automaticamente quando o perfil simulado/logado muda
  useEffect(() => {
    if (isSecretaria) {
      setActiveWorkspaceTab('secretaria');
    } else if (activeWorkspaceTab === 'secretaria' && !isDirecao) {
      setActiveWorkspaceTab('pendencias');
    } else if (activeWorkspaceTab === 'pdca' && !canAccessRotinaPDCA) {
      setActiveWorkspaceTab('pendencias');
    }
  }, [activeRole, isSecretaria, isDirecao, canAccessRotinaPDCA, activeWorkspaceTab]);

  // Carregamento Rápido via /api/home/bootstrap + Fallback seguro
  const carregarDadosCompletos = useCallback(
    async (force = false, targetMode?: 'foco' | 'completo') => {
      const modoSolicitado: 'foco' | 'completo' = targetMode || modoVisualizacao;
      const apiMode = modoSolicitado === 'completo' ? 'analitico' : 'foco';
      const cached = typeof window !== 'undefined' ? window.__clovisHomeCache : null;
      const now = Date.now();
      const cacheCobreModo =
        cached && (modoSolicitado === 'foco' || cached.mode === 'analitico' || cached.mode === 'completo');
      const isFresh = Boolean(cached && cached.timestamp && now - cached.timestamp < 120_000 && cacheCobreModo);

      if (isFresh && !force) {
        setLoading(false);
        setCarregandoAnalitico(false);
        return;
      }

      const temDadosExibicao = Boolean(usuarios.length > 0 || recados.length > 0 || cached);
      if (!temDadosExibicao) {
        setLoading(true);
      } else if (modoSolicitado === 'completo' && modoCarregado !== 'completo') {
        setCarregandoAnalitico(true);
      } else {
        setRevalidando(true);
      }

      if (typeof window !== 'undefined' && !localStorage.getItem('clovis_auth_token')) {
        setLoading(false);
        setCarregandoAnalitico(false);
        setRevalidando(false);
        return;
      }

      try {
        const anoVig = obterAnoLetivoVigente();
        const resp = await fetch(`/api/home/bootstrap?mode=${apiMode}&ano=${anoVig}`, {
          headers: getAuthHeaders(),
          cache: 'no-store'
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status} no bootstrap da tela inicial`);
        const data = await resp.json();

        const listaU: any[] = Array.isArray(data.usuarios) ? data.usuarios : [];
        const listaR: any[] = Array.isArray(data.recados) ? data.recados : [];
        const listaT: any[] = Array.isArray(data.tarefas) ? data.tarefas : [];
        const listaE: any[] = Array.isArray(data.eventos) ? data.eventos : [];
        const listaH: any[] = Array.isArray(data.horarios) ? data.horarios : [];
        const listaSub: any[] = Array.isArray(data.substituicoes) ? data.substituicoes : [];
        const listaFreq: any[] = Array.isArray(data.frequenciaDiaria) ? data.frequenciaDiaria : [];
        const listaNT: any[] = Array.isArray(data.notificacoesTutor) ? data.notificacoesTutor : [];
        const listaA: any[] = Array.isArray(data.alunos) ? data.alunos : [];
        const listaO: any[] = Array.isArray(data.ocorrencias) ? data.ocorrencias : [];

        setUsuarios(listaU);
        setRecados(listaR);
        setTarefas(listaT);
        setEventos(listaE);
        setHorarios(listaH);
        setSubstituicoes(listaSub);
        setFrequenciaDiaria(listaFreq);
        setNotificacoesTutor(listaNT);
        setAlunos(listaA);
        setOcorrencias(listaO);
        setModoCarregado(modoSolicitado);

        if (typeof window !== 'undefined') {
          window.usuariosCache = listaU;
          window.muralRecadosCache = listaR;
          window.rotinaEquipeCache = listaT;
          window.tasksCache = listaT;
          window.eventosCache = listaE;
          window.gradeCache = listaH;
          window.substituicoesCache = listaSub;
          window.frequenciaDiariaCache = listaFreq;
          window.notificacoesTutorCache = listaNT;

          if (apiMode === 'analitico' || !Array.isArray(window.ocorrenciasTopLevel) || window.ocorrenciasTopLevel.length === 0) {
            window.ocorrenciasTopLevel = listaO;
          }
          // INVARIANTE CRÍTICA: Nunca gravar projeções resumidas (_isResumo: true) em window.allStudentsData
          window.__clovisHomeAlunosResumo = listaA;
          const alunosCompletos = listaA.length > 0 && !listaA.some((a: any) => a && a._isResumo === true);
          if (alunosCompletos && (!Array.isArray(window.allStudentsData) || window.allStudentsData.length === 0)) {
            window.allStudentsData = listaA;
          }

          const newCache = {
            mode: apiMode,
            usuarios: listaU,
            recados: listaR,
            tarefas: listaT,
            eventos: listaE,
            ocorrencias: listaO,
            horarios: listaH,
            substituicoes: listaSub,
            frequenciaDiaria: listaFreq,
            notificacoesTutor: listaNT,
            alunos: listaA,
            timestamp: Date.now()
          };
          window.__clovisHomeCache = newCache;
          setTimeout(() => {
            try {
              sessionStorage.setItem(
                'clovis_home_cache',
                JSON.stringify({
                  ...newCache,
                  ocorrencias: apiMode === 'foco' ? listaO : listaO.slice(0, 300)
                })
              );
            } catch {}
          }, 80);
        }
      } catch (err) {
        console.warn('[PaginaInicial] Fallback para consultas individuais:', err);
        try {
          const [uSnap, rSnap, tSnap, eSnap, hSnap, subSnap, ntSnap] = await Promise.all([
            getDocs(collection(db, 'usuarios')).catch(() => ({ docs: [], forEach: () => {} })),
            getDocs(collection(db, 'mural_recados')).catch(() => ({ docs: [], forEach: () => {} })),
            getDocs(collection(db, 'rotina_equipe')).catch(() => ({ docs: [], forEach: () => {} })),
            getDocs(collection(db, 'eventos')).catch(() => ({ docs: [], forEach: () => {} })),
            getDocs(collection(db, 'horarios')).catch(() => ({ docs: [], forEach: () => {} })),
            getDocs(collection(db, 'substituicoes_diarias')).catch(() => ({ docs: [], forEach: () => {} })),
            getDocs(collection(db, 'notificacoes_tutor')).catch(() => ({ docs: [], forEach: () => {} }))
          ]);
          const anoNumVig = obterAnoLetivoVigente();
          const toArr = (snap: any, filterYear = false) => {
            const out: any[] = [];
            snap.forEach((d: any) => {
              const it = { id: d.id, ...d.data() };
              if (!filterYear || ehRegistroDoAnoVigente(it, anoNumVig)) out.push(it);
            });
            return out;
          };
          setUsuarios(toArr(uSnap));
          setRecados(toArr(rSnap, true));
          setTarefas(toArr(tSnap, true));
          setEventos(toArr(eSnap, true));
          setHorarios(toArr(hSnap));
          setSubstituicoes(toArr(subSnap, true));
          setNotificacoesTutor(toArr(ntSnap, true));
        } catch {}
      } finally {
        setLoading(false);
        setRevalidando(false);
        setCarregandoAnalitico(false);
      }
    },
    [modoVisualizacao, modoCarregado, usuarios.length, recados.length]
  );

  const toggleModoVisualizacao = useCallback(
    (novoModo: 'foco' | 'completo') => {
      setModoVisualizacao(novoModo);
      try {
        localStorage.setItem('clovis_modo_visualizacao', novoModo);
      } catch {}
      if (novoModo === 'completo' && modoCarregado !== 'completo') {
        carregarDadosCompletos(true, 'completo');
      }
    },
    [modoCarregado, carregarDadosCompletos]
  );

  useEffect(() => {
    carregarDadosCompletos(false, modoVisualizacao);
  }, [anoLetivo, carregarDadosCompletos, modoVisualizacao, currentUser?.email]);

  // Atualização em tempo real automática via SSE ('database-collection-changed')
  useEffect(() => {
    const HOME_COLLECTIONS = new Set([
      'usuarios',
      'mural_recados',
      'mural_recados_memoria',
      'mural',
      'rotina_equipe',
      'tarefas_equipe',
      'tarefas',
      'eventos',
      'agenda_eventos',
      'agenda',
      'horarios',
      'clovis_horarios_cache',
      'grade_horaria',
      'substituicoes',
      'substituicoes_diarias',
      'frequencia_diaria',
      'notificacoes_tutor',
      'ocorrencias',
      'alunos',
      'config_escola'
    ]);

    let debounceTimer: any = null;
    const onDbChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const col = String(detail.canonicalCollection || detail.collection || '');
      const aliases: string[] = Array.isArray(detail.aliases) ? detail.aliases : [];
      const relevante = HOME_COLLECTIONS.has(col) || aliases.some((a) => HOME_COLLECTIONS.has(a));
      if (!relevante) return;

      if (col === 'config_escola' || aliases.includes('config_escola')) {
        if (typeof (window as any).sincronizarAnoLetivoComServidor === 'function') {
          (window as any).sincronizarAnoLetivoComServidor().catch(() => {});
        }
      }

      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (typeof window !== 'undefined') {
          window.__clovisHomeCache = null;
          window.__clovisHomeAlunosResumo = undefined;
          try {
            sessionStorage.removeItem('clovis_home_cache');
          } catch {}
        }
        carregarDadosCompletos(true, modoVisualizacao);
      }, 350);
    };

    window.addEventListener('database-collection-changed', onDbChanged);
    return () => {
      window.removeEventListener('database-collection-changed', onDbChanged);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [carregarDadosCompletos, modoVisualizacao]);

  // Unificação inteligente de funcionários e docentes
  const matchUsuarioComProfessor = useCallback((profNome: string, uList: any[]) => {
    const pNorm = normalizeTeacherName(profNome);
    if (!pNorm) return null;

    const exact = uList.find((u) => normalizeTeacherName(u.nome) === pNorm);
    if (exact) return exact;

    const pTokens = pNorm.split(' ').filter(Boolean);
    const fullTokenMatch = uList.find((u) => {
      const uNorm = normalizeTeacherName(u.nome);
      if (!uNorm) return false;
      const uTokens = uNorm.split(' ').filter(Boolean);
      return pTokens.every((pt) => uTokens.includes(pt)) || uTokens.every((ut) => pTokens.includes(ut));
    });
    if (fullTokenMatch) return fullTokenMatch;

    const prefixMatch = uList.find((u) => {
      const uNorm = normalizeTeacherName(u.nome);
      if (!uNorm) return false;
      return uNorm.startsWith(pNorm + ' ') || pNorm.startsWith(uNorm + ' ');
    });
    if (prefixMatch) return prefixMatch;

    if (pTokens[0] && pTokens[0].length >= 3) {
      const firstNameMatches = uList.filter((u) => {
        const uNorm = normalizeTeacherName(u.nome);
        if (!uNorm) return false;
        const uTokens = uNorm.split(' ').filter(Boolean);
        return uTokens[0] === pTokens[0] && (uTokens.length === 1 || pTokens.length === 1);
      });
      if (firstNameMatches.length >= 1) {
        return firstNameMatches.sort((a, b) => String(b.nome || '').length - String(a.nome || '').length)[0];
      }
    }
    return null;
  }, []);

  const listaFuncionariosCompleta = useMemo(() => {
    const seenNames = new Set<string>();
    const seenEmails = new Set<string>();
    const seenIds = new Set<string>();
    const list: any[] = [];

    usuarios.forEach((u) => {
      if (!u || !u.nome) return;
      if (u.ativo === false || String(u.status || '').toUpperCase() === 'INATIVO') return;
      const nNorm = normalizeTeacherName(u.nome);
      const emailNorm = String(u.email || '').toLowerCase().trim();
      const idKey = String(u.id || u._id || '');

      if (idKey && seenIds.has(idKey)) return;
      if (emailNorm && seenEmails.has(emailNorm)) return;

      const existing =
        nNorm && seenNames.has(nNorm)
          ? list.find((item) => normalizeTeacherName(item.nome) === nNorm)
          : matchUsuarioComProfessor(u.nome, list);

      if (existing) {
        const candNome = String(u.nome || '').trim();
        const existNome = String(existing.nome || '').trim();
        if (candNome.length > existNome.length) existing.nome = candNome;
        if (!existing.email && u.email) existing.email = u.email;
        if (!existing.disciplina && u.disciplina) existing.disciplina = u.disciplina;
        if ((!existing.cargo || existing.cargo === 'PROFESSOR') && (u.cargo || u.nivel)) {
          existing.cargo = u.cargo || u.nivel;
        }
        if (idKey) seenIds.add(idKey);
        if (nNorm) seenNames.add(nNorm);
        if (emailNorm) seenEmails.add(emailNorm);
        return;
      }

      if (idKey) seenIds.add(idKey);
      if (nNorm) seenNames.add(nNorm);
      if (emailNorm) seenEmails.add(emailNorm);
      list.push({ ...u, nome: String(u.nome).trim() });
    });

    const byNormName = new Map<string, any>();
    list.forEach((item) => {
      const k = normalizeTeacherName(item.nome);
      if (k && !byNormName.has(k)) byNormName.set(k, item);
    });

    const uniqueHorarioProfs = new Map<string, { raw: string; disciplina: string }>();
    for (let i = 0; i < horarios.length; i++) {
      const h = horarios[i];
      const p = String(h?.professor || '').trim();
      if (!p) continue;
      const pNorm = normalizeTeacherName(p);
      if (pNorm && !uniqueHorarioProfs.has(pNorm)) {
        uniqueHorarioProfs.set(pNorm, { raw: p, disciplina: h.disciplina || '' });
      }
    }

    uniqueHorarioProfs.forEach(({ raw, disciplina }, pNorm) => {
      const matched = byNormName.get(pNorm) || matchUsuarioComProfessor(raw, list);
      if (matched) {
        if (!matched.disciplina && disciplina) matched.disciplina = disciplina;
        if (!byNormName.has(pNorm)) byNormName.set(pNorm, matched);
      } else if (!seenNames.has(pNorm)) {
        seenNames.add(pNorm);
        const novo = {
          id: `h-prof-${pNorm}`,
          nome: raw,
          cargo: 'PROFESSOR',
          email: '',
          disciplina
        };
        list.push(novo);
        byNormName.set(pNorm, novo);
      }
    });

    return list.sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
  }, [usuarios, horarios, matchUsuarioComProfessor]);

  const listaDocentes = useMemo(() => {
    const profs = listaFuncionariosCompleta.filter((u) => {
      const c = String(u.cargo || u.nivel || u.nivelAcesso || '').toUpperCase();
      return c === 'PROFESSOR' || c === 'PAAC' || c === 'DOCENTE' || c.includes('PROF');
    });
    return profs.length > 0 ? profs : listaFuncionariosCompleta;
  }, [listaFuncionariosCompleta]);

  // Seletor integrado à simulação global
  const simSelectValue = useMemo(() => {
    if (!simuladoGlobal) return '';
    if (simuladoGlobal.isGenericRole) return `ROLE::${simuladoGlobal.roleNorm}`;
    return `EMP::${simuladoGlobal.email || simuladoGlobal.id || simuladoGlobal.nome}`;
  }, [simuladoGlobal]);

  const handleTrocarSimulacaoHeader = (val: string) => {
    if (!ehDiretorRealState) return;
    if (!val) {
      definirUsuarioSimulado(null);
      return;
    }
    if (val.startsWith('ROLE::')) {
      const role = val.slice(6);
      definirUsuarioSimulado({ cargo: role, roleNorm: role, isGenericRole: true });
      return;
    }
    if (val.startsWith('EMP::')) {
      const key = val.slice(5);
      const emp = listaFuncionariosCompleta.find(
        (f) =>
          String(f.email || '').toLowerCase() === key.toLowerCase() ||
          String(f.id || '') === key ||
          String(f.nome || '') === key
      );
      if (emp) {
        definirUsuarioSimulado({
          id: String(emp.id || emp.email || emp.nome),
          nome: emp.nome,
          email: emp.email || '',
          cargo: emp.cargo || emp.nivel || emp.nivelAcesso || 'PROFESSOR',
          roleNorm: normalizarCargo(emp.cargo || emp.nivel || emp.nivelAcesso || 'PROFESSOR'),
          professorVinculado: emp.professorVinculado || '',
          disciplina: emp.disciplina || ''
        });
      }
    }
  };

  // Docente efetivo (usa nome do usuário ativo/simulado ou professorVinculado)
  const effectiveTeacher = useMemo(() => {
    const alvoRef = currentUser?.professorVinculado || currentUser?.nome || '';
    if (!alvoRef) return { nome: 'Professor(a)' };
    const matched = matchUsuarioComProfessor(alvoRef, listaDocentes);
    return matched || { nome: alvoRef };
  }, [currentUser, listaDocentes, matchUsuarioComProfessor]);

  // Pulso leve de Equipamentos para a Página Inicial (1 request leve, sem baixar o inventário)
  useEffect(() => {
    if (typeof window !== 'undefined' && !localStorage.getItem('clovis_auth_token')) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (effectiveTeacher?.nome && effectiveTeacher.nome !== 'Professor(a)') {
      params.set('nome', effectiveTeacher.nome);
    }
    if (currentUser?.email) {
      params.set('email', currentUser.email);
    }
    fetch(`/api/equipamentos/resumo-inicio?${params.toString()}`, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && data.contadores) {
          setEquipResumoInicio(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [effectiveTeacher?.nome, currentUser?.email]);

  const abrirEquipamentosComNav = useCallback(
    (nav: { tab?: string; subAba?: string; filtro?: string; statusInventario?: string }) => {
      if (typeof window !== 'undefined') {
        window.__equipamentosInitialNav = nav;
      }
      navegarPara('equipamentos');
    },
    [navegarPara]
  );

  const mapearTurnoPorPeriodo = (periodoId: number): string => {
    if (periodoId >= 13) return 'Noite';
    if (periodoId >= 6) return 'Tarde';
    return 'Manhã';
  };

  const encontrarReservaEquipamentoDaAula = useCallback(
    (au: any) => {
      const lista = equipResumoInicio?.minhasReservasHoje;
      if (!Array.isArray(lista) || lista.length === 0) return null;
      const numAula = Number(au?.periodoId);
      const turmaAula = String(au?.turma || '').trim().toLowerCase();
      const turnoAula = mapearTurnoPorPeriodo(numAula).toLowerCase();

      return (
        lista.find((emp) => {
          const aulasEmp: number[] = Array.isArray(emp.aulas) ? emp.aulas : [];
          if (aulasEmp.length > 0 && Number.isFinite(numAula)) {
            return aulasEmp.includes(numAula);
          }
          const turnoEmp = String(emp.turno || '').trim().toLowerCase();
          if (turnoEmp && turnoEmp !== 'integral' && turnoEmp !== turnoAula) return false;
          const turmaEmp = String(emp.turmaOuSala || '').trim().toLowerCase();
          return Boolean(turmaAula && turmaEmp && turmaEmp.includes(turmaAula));
        }) || null
      );
    },
    [equipResumoInicio?.minhasReservasHoje]
  );

  const reservarEquipamentoParaAula = useCallback(
    (au: any) => {
      const numAula = Number(au?.periodoId);
      const hoje = equipResumoInicio?.hoje || toIsoDate(new Date());
      if (typeof window !== 'undefined') {
        window.__equipamentosPreAgendamento = {
          dataRetirada: hoje,
          dataDevolucao: hoje,
          turno: mapearTurnoPorPeriodo(numAula),
          aulas: Number.isFinite(numAula) && numAula >= 1 && numAula <= 14 ? [numAula] : [],
          turmaOuSala: String(au?.turma || '').trim(),
          solicitante: effectiveTeacher?.nome && effectiveTeacher.nome !== 'Professor(a)' ? effectiveTeacher.nome : currentUser?.nome || '',
          observacoes: au?.disciplina ? `Aula de ${au.disciplina}` : ''
        };
      }
      navegarPara('equipamentos');
    },
    [equipResumoInicio?.hoje, effectiveTeacher?.nome, currentUser?.nome, navegarPara]
  );

  // Horários & Aulas de Hoje
  const horariosDoProfessor = useMemo(() => {
    if (!effectiveTeacher?.nome) return [];
    const tNome = normalizeTeacherName(effectiveTeacher.nome);
    return horarios.filter((h) => {
      const hProf = normalizeTeacherName(h.professor);
      return hProf && (tNome.includes(hProf) || hProf.includes(tNome));
    });
  }, [horarios, effectiveTeacher]);

  const aulasSemanaisAtivas = useMemo(
    () => horariosDoProfessor.filter((h) => isRegularTeachingClass(h)),
    [horariosDoProfessor]
  );

  const diaSemanaHoje = useMemo(() => {
    const map = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
    const dia = map[new Date().getDay()];
    return ['segunda', 'terca', 'quarta', 'quinta', 'sexta'].includes(dia) ? dia : 'segunda';
  }, []);

  const aulasHoje = useMemo(
    () =>
      horariosDoProfessor
        .filter((h) => String(h.dia || '').toLowerCase() === diaSemanaHoje)
        .sort((a, b) => Number(a.periodoId || 0) - Number(b.periodoId || 0)),
    [horariosDoProfessor, diaSemanaHoje]
  );

  const aulasHojeAtivas = useMemo(() => aulasHoje.filter((h) => isRegularTeachingClass(h)), [aulasHoje]);

  // Substituições Hoje
  const substituicoesHoje = useMemo(() => {
    const dt = new Date();
    const hojeStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return substituicoes.filter((s) => {
      const d = toIsoDate(s.data);
      return !d || d === hojeStr;
    });
  }, [substituicoes]);

  const substituicoesParaMimHoje = useMemo(() => {
    const alvoNome = normalizeTeacherName(effectiveTeacher?.nome || currentUser?.nome || '');
    if (!alvoNome) return [];
    return substituicoesHoje
      .filter((s) => {
        const subNorm = normalizeTeacherName(s.professorSubstituto);
        return subNorm && (subNorm === alvoNome || subNorm.includes(alvoNome) || alvoNome.includes(subNorm));
      })
      .sort((a, b) => Number(a.periodoId || a.aulaNumero || 0) - Number(b.periodoId || b.aulaNumero || 0));
  }, [substituicoesHoje, effectiveTeacher, currentUser]);

  const substituicoesPendentesHoje = useMemo(
    () =>
      substituicoesHoje.filter((s) => {
        const sub = String(s.professorSubstituto || '').trim().toUpperCase();
        return !sub || sub === 'A DEFINIR' || sub === '-' || sub === 'SEM SUBSTITUTO' || sub === 'PENDENTE';
      }),
    [substituicoesHoje]
  );

  // Frequência real & Busca Ativa
  const indiceFrequenciaDiaria = useMemo(
    () => construirIndiceFrequenciaDiaria(frequenciaDiaria, alunos),
    [frequenciaDiaria, alunos]
  );

  const getRealStudentFreq = useCallback(
    (aluno: any): number | null => {
      if (!aluno) return null;
      const direct = parsePercentualSeguro(
        aluno.presenca_anual ??
          aluno.presenca ??
          aluno.frequencia ??
          aluno.freq_sed ??
          aluno.sed_frequencia ??
          aluno.frequenciaAnual
      );
      if (direct !== null) return direct;
      const fn = aluno.fechamento_notas || aluno.fechamentos || aluno.notas;
      if (fn && typeof fn === 'object') {
        for (const bim of ['4B', '3B', '2B', '1B']) {
          const bFreq = parsePercentualSeguro(fn[bim]?.frequencia);
          if (bFreq !== null) return bFreq;
        }
      }
      if (typeof aluno._fechamentoFreq === 'number' && !isNaN(aluno._fechamentoFreq)) {
        return aluno._fechamentoFreq;
      }
      const daily = indiceFrequenciaDiaria.get(normalizarRa(aluno.ra));
      if (daily && daily.percentual !== null) return daily.percentual;
      return null;
    },
    [indiceFrequenciaDiaria]
  );

  const getFaltasConsecutivas = useCallback(
    (aluno: any): number => {
      if (!aluno) return 0;
      const daily = indiceFrequenciaDiaria.get(normalizarRa(aluno.ra));
      if (daily && (daily.totalDiasAplicaveis ?? daily.totalDias) > 0) {
        return daily.faltasConsecutivas || 0;
      }
      const fallbackVal = Number(aluno.faltasConsecutivas ?? aluno.dias_seguidos_faltando ?? aluno.faltas_consecutivas ?? 0) || 0;
      if (fallbackVal <= 0) return 0;
      const dataAuditIso = toIsoDate(
        aluno.ultima_auditoria_sed ||
          aluno.data_auditoria_sed ||
          aluno.dataAuditoriaFreq ||
          aluno.dataAtualizacaoFreq ||
          aluno.atualizado_em ||
          aluno.updatedAt
      );
      if (dataAuditIso) {
        const corte = new Date();
        corte.setHours(0, 0, 0, 0);
        corte.setDate(corte.getDate() - 30);
        const limite30dIso = `${corte.getFullYear()}-${String(corte.getMonth() + 1).padStart(2, '0')}-${String(corte.getDate()).padStart(2, '0')}`;
        if (dataAuditIso < limite30dIso) return 0;
      }
      return fallbackVal;
    },
    [indiceFrequenciaDiaria]
  );

  const alunosAtivos = useMemo(() => alunos.filter(isAlunoAtivo), [alunos]);

  const presencaGeralStats = useMemo(() => {
    let soma = 0;
    let totalAvaliados = 0;
    let emRisco = 0;
    alunosAtivos.forEach((a) => {
      const f = getRealStudentFreq(a);
      const fc = getFaltasConsecutivas(a);
      if (f !== null) {
        soma += f;
        totalAvaliados++;
      }
      if ((f !== null && f < 75) || fc >= 3) emRisco++;
    });
    return {
      media: totalAvaliados > 0 ? Math.round((soma / totalAvaliados) * 10) / 10 : null,
      totalAvaliados,
      emRisco
    };
  }, [alunosAtivos, getRealStudentFreq, getFaltasConsecutivas]);

  const chamadaHojeStats = useMemo(() => {
    const dt = new Date();
    const hojeIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    let presentes = 0;
    let faltas = 0;
    let justificadas = 0;
    const turmasSet = new Set<string>();
    const raStatus = new Map<string, string>();

    const registrarItem = (raKey: string, stRaw: any, turma?: string) => {
      const s = String(typeof stRaw === 'string' ? stRaw : stRaw?.status || '').trim().toUpperCase();
      if (!s) return;
      if (turma) turmasSet.add(turma);
      raStatus.set(normalizarRa(raKey) || raKey, s);
    };

    frequenciaDiaria.forEach((docItem: any) => {
      if (!docItem || typeof docItem !== 'object') return;
      const docIso = toIsoDate(docItem.data || docItem.dataChamada || docItem.id);
      if (docIso === hojeIso && docItem.registros && typeof docItem.registros === 'object' && !Array.isArray(docItem.registros)) {
        Object.entries(docItem.registros).forEach(([raKey, reg]: [string, any]) => registrarItem(raKey, reg, docItem.turma || reg?.turma));
      }
      if (docItem.datas && typeof docItem.datas === 'object' && docItem.datas[hojeIso]) {
        Object.entries(docItem.datas[hojeIso]).forEach(([raKey, val]: [string, any]) => registrarItem(raKey, val, docItem.turma));
      }
      if (docItem.ra && docIso === hojeIso && docItem.status) {
        registrarItem(docItem.ra, docItem.status, docItem.turma);
      }
    });

    raStatus.forEach((s) => {
      if (
        s === 'P' ||
        s === 'PRESENTE' ||
        s === 'ATRASADO' ||
        s === 'A' ||
        s === 'SAIDA_ANTECIPADA' ||
        s === 'SAIDA' ||
        s === 'S'
      ) {
        presentes++;
      } else if (s === 'F' || s === 'FALTA' || s === 'AUSENTE') {
        faltas++;
      } else if (
        s === 'J' ||
        s === 'JUSTIFICADA' ||
        s === 'LICENCA' ||
        s === 'LICENÇA' ||
        s === 'ATESTADO' ||
        s === 'ATESTADO_MEDICO' ||
        s === 'ISENTO'
      ) {
        justificadas++;
      }
    });

    return { registrosHoje: raStatus.size, presentes, faltas, justificadas, turmasComChamada: turmasSet.size };
  }, [frequenciaDiaria]);

  const tutoradosDoProfessor = useMemo(() => {
    if (!effectiveTeacher?.nome) return [];
    const tNome = normalizeTeacherName(effectiveTeacher.nome);
    return alunos
      .filter((a) => {
        if (!isAlunoAtivo(a)) return false;
        const tutorA = normalizeTeacherName(a.tutor || a.tutorNome || a.nomeTutor || a.tutor_2026);
        return tutorA && (tNome.includes(tutorA) || tutorA.includes(tNome));
      })
      .map((a) => ({
        ...a,
        _freqNum: getRealStudentFreq(a),
        _faltasConsecutivas: getFaltasConsecutivas(a)
      }));
  }, [alunos, effectiveTeacher, getRealStudentFreq, getFaltasConsecutivas]);

  const tutoradosEmRisco = useMemo(
    () =>
      tutoradosDoProfessor.filter((aluno) => {
        const f = aluno._freqNum;
        const fc = aluno._faltasConsecutivas || 0;
        return (f !== null && f < 75) || fc >= 3;
      }),
    [tutoradosDoProfessor]
  );

  // Busca Ativa
  const alunosBuscaAtiva = useMemo(() => {
    return alunos
      .filter((a) => {
        const ativo = isAlunoAtivo(a);
        if (filtroStatusBuscaAtiva === 'ATIVOS' && !ativo) return false;
        if (filtroStatusBuscaAtiva === 'INATIVOS' && ativo) return false;
        const freqNum = getRealStudentFreq(a);
        const faltasSeq = getFaltasConsecutivas(a);
        return (freqNum !== null && freqNum < 75) || faltasSeq >= 3;
      })
      .map((a) => ({
        ...a,
        _freqNum: getRealStudentFreq(a),
        _faltasConsecutivas: getFaltasConsecutivas(a)
      }))
      .sort((a, b) => {
        if ((b._faltasConsecutivas || 0) !== (a._faltasConsecutivas || 0)) {
          return (b._faltasConsecutivas || 0) - (a._faltasConsecutivas || 0);
        }
        return (a._freqNum ?? 999) - (b._freqNum ?? 999);
      });
  }, [alunos, filtroStatusBuscaAtiva, getRealStudentFreq, getFaltasConsecutivas]);

  // Atrasos & Ocorrências
  const ocorrenciasAtrasos = useMemo(
    () =>
      ocorrencias.filter((o) => {
        if (!o || o.isDispensa === true || String(o.origem || '').toUpperCase() === 'ATA_ESCOLAR') return false;
        const tipo = String(o.tipo || '').trim().toUpperCase();
        const cat = String(o.categoria || '').trim().toUpperCase();
        if (tipo || cat) return tipo.includes('ATRASO') || cat.includes('ATRASO');
        return o.isAtraso === true;
      }),
    [ocorrencias]
  );

  const atrasosHoje = useMemo(() => {
    const dt = new Date();
    const hojeStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return ocorrenciasAtrasos.filter((o) => toIsoDate(o.data || o.criadoEm) === hojeStr);
  }, [ocorrenciasAtrasos]);

  const saidasHoje = useMemo(() => {
    const dt = new Date();
    const hojeStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return ocorrencias.filter((o) => {
      if (!o || o.isAtestado === true) return false;
      const tipo = String(o.tipo || '').trim().toUpperCase();
      const cat = String(o.categoria || '').trim().toUpperCase();
      const isSaida =
        o.isSaidaAntecipada === true ||
        tipo.includes('SAIDA_ANTECIPADA') ||
        tipo.includes('SAÍDA ANTECIPADA') ||
        tipo.includes('SAIDA ANTECIPADA') ||
        cat.includes('SAÍDA ANTECIPADA') ||
        cat.includes('SAIDA ANTECIPADA');
      return isSaida && toIsoDate(o.data || o.criadoEm) === hojeStr;
    });
  }, [ocorrencias]);

  const atestadosAtivosHoje = useMemo(() => {
    const dt = new Date();
    const hojeStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return ocorrencias.filter((o) => {
      if (!o || (o.isSaidaAntecipada === true && o.isAtestado !== true)) return false;
      const tipo = String(o.tipo || o.categoria || '').toUpperCase();
      const isAtest =
        o.isAtestado === true ||
        o.isDispensa === true ||
        tipo.includes('ATESTADO') ||
        tipo.includes('LICENÇA') ||
        tipo.includes('LICENCA') ||
        tipo.includes('AFASTAMENTO');
      if (!isAtest) return false;
      const ini = toIsoDate(o.dataInicio || o.data || o.criadoEm);
      const fim = toIsoDate(o.dataFim || o.dataInicio || o.data || o.criadoEm);
      return Boolean(ini && fim && hojeStr >= ini && hojeStr <= fim);
    });
  }, [ocorrencias]);

  const atrasosMes = useMemo(() => {
    const dt = new Date();
    const mesAtual = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    return ocorrenciasAtrasos.filter((o) => toIsoDate(o.data || o.criadoEm).slice(0, 7) === mesAtual);
  }, [ocorrenciasAtrasos]);

  const turmasMaisAtrasos = useMemo(() => {
    const counts: Record<string, number> = {};
    atrasosMes.forEach((o) => {
      const t = (o.turma || o.alunoTurma || 'Não Identificada').trim();
      counts[t] = (counts[t] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [atrasosMes]);

  // Notificações & Mural
  const notificacoesPedagogicasDirecao = useMemo(
    () =>
      ocorrencias.filter((o) => {
        if (!o) return false;
        const isNotificar = o.notificarDirecao === true || o.notificar_direcao === true || o.notificarGestao === true;
        const isAtendida = o.notificacaoAtendida === true || o.atendida === true || o.resolvida === true;
        return isNotificar && !isAtendida;
      }),
    [ocorrencias]
  );

  const notificacoesTutorPendentes = useMemo(() => {
    const tNome = normalizeTeacherName(effectiveTeacher?.nome || currentUser?.nome || '');
    const rasTutorados = new Set(
      tutoradosDoProfessor.map((a) => String(a.ra || a.id || '').replace(/\D/g, '') || String(a.ra || a.id || '').trim())
    );
    return notificacoesTutor.filter((n) => {
      if (!n) return false;
      const isAtendida = n.atendida === true || String(n.status || '').toUpperCase() === 'ATENDIDA';
      if (isAtendida) return false;
      const nRa = String(n.ra || '').replace(/\D/g, '') || String(n.ra || '').trim();
      if (nRa && rasTutorados.has(nRa)) return true;
      const nTutor = normalizeTeacherName(n.tutorResponsavel || '');
      if (!nTutor || nTutor === 'TUTORIA PEI' || !tNome) return false;
      if (nTutor === tNome) return true;
      const minLen = Math.min(nTutor.length, tNome.length);
      return minLen >= 3 && (tNome.includes(nTutor) || nTutor.includes(tNome));
    });
  }, [notificacoesTutor, effectiveTeacher, currentUser, tutoradosDoProfessor]);

  const recadosAtivos = useMemo(() => recados.filter((r) => !r.arquivado), [recados]);

  const recadosDirecionados = useMemo(
    () =>
      recadosAtivos.filter((r) => {
        if (typeof window.usuarioEAlvoDoRecado === 'function') {
          return window.usuarioEAlvoDoRecado(r, { ...currentUser, cargo: activeRole });
        }
        return true;
      }),
    [recadosAtivos, currentUser, activeRole]
  );

  const recadosSemCienciaUsuario = useMemo(
    () =>
      recadosDirecionados.filter((r) => {
        if (typeof window.usuarioDeuCienteRecado === 'function') {
          return !window.usuarioDeuCienteRecado(r, { ...currentUser, cargo: activeRole });
        }
        const cientes = Array.isArray(r.cientes) ? r.cientes : [];
        const userEmail = String(currentUser?.email || '').toLowerCase();
        const userNome = String(currentUser?.nome || '').toUpperCase();
        return !cientes.some(
          (c: any) =>
            (c.email && String(c.email).toLowerCase() === userEmail) ||
            (c.nome && String(c.nome).toUpperCase() === userNome)
        );
      }),
    [recadosDirecionados, currentUser, activeRole]
  );

  // Motor PDCA
  const tarefasEnriquecidas = useMemo(() => {
    if (!canAccessRotinaPDCA) return [];
    const hierarquia: Record<string, string[]> = {
      DIRETOR: ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'VICE-DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'TODA A EQUIPE'],
      SENIOR_GOE: ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'VICE-DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'TODA A EQUIPE'],
      VICE_DIRETOR: ['VICE_DIRETOR', 'VICE-DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'TODA A EQUIPE'],
      CGPG: ['CGPG', 'CGPCG', 'PAAC', 'PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'TODA A EQUIPE'],
      CGPCG: ['CGPG', 'CGPCG', 'PAAC', 'PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'TODA A EQUIPE'],
      PAAC: ['PAAC', 'TODA A EQUIPE'],
      PROFESSOR_PAAC: ['PAAC', 'TODA A EQUIPE'],
      SUPERVISOR_ENSINO: ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'VICE-DIRETOR', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'TODA A EQUIPE']
    };
    const allowedTargets = hierarquia[roleNorm] || [roleNorm, 'TODA A EQUIPE'];
    const nomeUpper = String(currentUser?.nome || '').toUpperCase().trim();
    const emailLower = String(currentUser?.email || '').toLowerCase().trim();

    const urgencyRank = (st: any) => {
      if (!st || st.concluida) return 99;
      if (st.atrasada) return 0;
      if (st.nivelUrgencia === 'VENCE_HOJE') return 1;
      if (st.emAlertaAmarelo) return 2;
      if (st.diasRestantes !== null && st.diasRestantes !== undefined) return 3;
      return 4;
    };

    return tarefas
      .filter((t) => {
        if (!t) return false;
        const atribRaw = String(t.atribuidoA || t.atribuirA || t.responsavel || 'TODA A EQUIPE').trim();
        const atribUpper = atribRaw.toUpperCase();
        const atribLower = atribRaw.toLowerCase();
        const isAllTeam = atribUpper === 'TODA A EQUIPE' || atribUpper === 'TODOS' || atribUpper === 'GERAL';
        const isAllowedRole = allowedTargets.some((al) => atribUpper.includes(al) || al.includes(atribUpper));
        const isDirectName = Boolean(nomeUpper && (atribUpper.includes(nomeUpper) || nomeUpper.includes(atribUpper)));
        const isDirectEmail = Boolean(emailLower && atribLower.includes(emailLower));
        return isAllTeam || isAllowedRole || isDirectName || isDirectEmail || isDiretorRole || isSupervisor;
      })
      .map((t) => {
        const statusInfo = calcularStatusPrazoTarefa(t);
        const freqKey = getNormalizedFreqKey(t);
        const nivelKey = getNivelKey(t, usuarios);
        const atribRaw = String(t.atribuidoA || t.atribuirA || t.responsavel || 'TODA A EQUIPE').trim();
        const atribUpper = atribRaw.toUpperCase();
        const atribLower = atribRaw.toLowerCase();

        const isMine =
          atribUpper === 'TODA A EQUIPE' ||
          atribUpper === 'TODOS' ||
          atribUpper === 'GERAL' ||
          atribUpper.includes(roleNorm) ||
          (roleNorm === 'CGPG' && atribUpper.includes('CGPCG')) ||
          (roleNorm === 'PAAC' && atribUpper.includes('PAAC')) ||
          (isViceRole && atribUpper.includes('VICE')) ||
          Boolean(nomeUpper && (atribUpper.includes(nomeUpper) || nomeUpper.includes(atribUpper))) ||
          Boolean(emailLower && atribLower.includes(emailLower));

        return { ...t, _statusInfo: statusInfo, _freqKey: freqKey, _nivelKey: nivelKey, _isMine: isMine };
      })
      .sort((a, b) => {
        const rA = urgencyRank(a._statusInfo);
        const rB = urgencyRank(b._statusInfo);
        if (rA !== rB) return rA - rB;
        const dA = a._statusInfo?.diasRestantes ?? 999;
        const dB = b._statusInfo?.diasRestantes ?? 999;
        if (dA !== dB) return dA - dB;
        return String(a.titulo || a.descricao || '').localeCompare(String(b.titulo || b.descricao || ''), 'pt-BR');
      });
  }, [tarefas, canAccessRotinaPDCA, roleNorm, isDiretorRole, isViceRole, currentUser, usuarios]);

  const tarefasFiltradas = useMemo(() => tarefasEnriquecidas.filter((t) => t._isMine && !t._statusInfo.concluida), [tarefasEnriquecidas]);
  const tarefasUrgentes = useMemo(
    () => tarefasFiltradas.filter((t) => t._statusInfo.atrasada || t._statusInfo.emAlertaAmarelo),
    [tarefasFiltradas]
  );

  const pdcaStats = useMemo(() => {
    const calcBucket = (list: any[]) => {
      const total = list.length;
      const concluidas = list.filter((t) => t._statusInfo.concluida).length;
      const atrasadas = list.filter((t) => !t._statusInfo.concluida && t._statusInfo.atrasada).length;
      const emAlerta = list.filter((t) => !t._statusInfo.concluida && !t._statusInfo.atrasada && t._statusInfo.emAlertaAmarelo).length;
      const pendentes = total - concluidas;
      const taxaConclusao = total > 0 ? Math.round((concluidas / total) * 100) : 0;
      return { total, concluidas, pendentes, atrasadas, emAlerta, taxaConclusao };
    };
    const equipe = calcBucket(tarefasEnriquecidas);
    const minhas = calcBucket(tarefasEnriquecidas.filter((t) => t._isMine));
    const porEquipe = NIVEIS_DEFINICOES.map((nivel: any) => ({
      ...nivel,
      ...calcBucket(tarefasEnriquecidas.filter((t) => t._nivelKey === nivel.key))
    })).filter((n: any) => n.total > 0);
    return { equipe, minhas, porEquipe };
  }, [tarefasEnriquecidas]);

  const tarefasPainelExecutivo = useMemo(() => {
    let base = pdcaScopeView === 'minhas' ? tarefasEnriquecidas.filter((t) => t._isMine) : tarefasEnriquecidas;
    if (pdcaTeamFilter !== 'TODOS') base = base.filter((t) => t._nivelKey === pdcaTeamFilter);
    if (pdcaStatusFilter === 'pendentes') base = base.filter((t) => !t._statusInfo.concluida);
    else if (pdcaStatusFilter === 'urgentes') base = base.filter((t) => !t._statusInfo.concluida && (t._statusInfo.atrasada || t._statusInfo.emAlertaAmarelo));
    else if (pdcaStatusFilter === 'concluidas') base = base.filter((t) => t._statusInfo.concluida);
    return base;
  }, [tarefasEnriquecidas, pdcaScopeView, pdcaTeamFilter, pdcaStatusFilter]);

  // Agenda Escolar PEI
  const eventosFuturos = useMemo(() => {
    const hoje = new Date();
    const hojeStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    return eventos
      .filter((e) => {
        let dStr = String(e.dataFim || e.data || '').trim().slice(0, 10);
        if (!dStr) return true;
        if (dStr.includes('/')) {
          const p = dStr.split('/');
          if (p.length === 3) dStr = `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
        }
        return dStr >= hojeStr;
      })
      .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));
  }, [eventos]);

  // Monitor de Ciência do Mural
  const activeRecadoForMonitor = useMemo(() => {
    if (recadosAtivos.length === 0) return null;
    if (recadoSelecionadoMonitor) {
      const achado = recadosAtivos.find((r) => r.id === recadoSelecionadoMonitor);
      if (achado) return achado;
    }
    return recadosAtivos[0];
  }, [recadosAtivos, recadoSelecionadoMonitor]);

  const obterPublicoAlvoRecado = useCallback(
    (recado: any) => {
      if (!recado) return { publicoDescricao: 'Todos os Professores', profs: [] as any[], isRestrito: false };
      const especificosBrutos: any[] =
        Array.isArray(recado.destinatarios_especificos) && recado.destinatarios_especificos.length > 0
          ? recado.destinatarios_especificos
          : Array.isArray(recado.professoresSelecionados) && recado.professoresSelecionados.length > 0
          ? recado.professoresSelecionados
          : Array.isArray(recado.docentesAlvo) && recado.docentesAlvo.length > 0
          ? recado.docentesAlvo
          : [];

      if (especificosBrutos.length > 0 || recado.destinatarios_tipo === 'especificos') {
        const marcados: any[] = [];
        const seen = new Set<string>();
        especificosBrutos.forEach((esp: any) => {
          const nomeEsp = typeof esp === 'string' ? esp : esp.nome || esp.email || '';
          const emailEsp = typeof esp === 'string' ? '' : String(esp.email || '').toLowerCase().trim();
          const achado =
            (emailEsp && listaFuncionariosCompleta.find((u) => String(u.email || '').toLowerCase() === emailEsp)) ||
            matchUsuarioComProfessor(nomeEsp, listaFuncionariosCompleta);
          const key = normalizeTeacherName(nomeEsp) || emailEsp || String(esp);
          if (key && !seen.has(key)) {
            seen.add(key);
            marcados.push(achado || { id: emailEsp || nomeEsp, nome: nomeEsp, email: emailEsp, cargo: esp.cargo || 'Docente' });
          }
        });
        if (marcados.length > 0) {
          return { publicoDescricao: `${marcados.length} docente(s) marcado(s)`, profs: marcados, isRestrito: true };
        }
      }

      const cargosAlvo: string[] = Array.isArray(recado.destinatarios_cargos) ? recado.destinatarios_cargos : [];
      if (recado.destinatarios_tipo === 'cargos' && cargosAlvo.length > 0) {
        const filtrados = listaFuncionariosCompleta.filter((u) => {
          const uCargo = normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR');
          return cargosAlvo.some((cg) => normalizarCargo(cg) === uCargo || String(cg).toUpperCase().includes(uCargo));
        });
        if (filtrados.length > 0) {
          return { publicoDescricao: `Cargos (${cargosAlvo.join(', ')})`, profs: filtrados, isRestrito: true };
        }
      }

      return { publicoDescricao: 'Todos os Professores', profs: listaDocentes, isRestrito: false };
    },
    [listaDocentes, listaFuncionariosCompleta, matchUsuarioComProfessor]
  );

  const analiseCienciaProfessores = useMemo(() => {
    if (!activeRecadoForMonitor) {
      return { totalProfs: 0, cientes: 0, pendentesCount: 0, taxa: 0, profsPendentes: [] as any[], publicoDescricao: '' };
    }
    const { publicoDescricao, profs: profsAlvo } = obterPublicoAlvoRecado(activeRecadoForMonitor);
    const cientesList = Array.isArray(activeRecadoForMonitor.cientes) ? activeRecadoForMonitor.cientes : [];
    const pendentes = profsAlvo.filter((p) => {
      const pNome = normalizeTeacherName(p.nome);
      const pEmail = String(p.email || '').toLowerCase().trim();
      return !cientesList.some((c: any) => {
        const cNome = normalizeTeacherName(c.nome);
        const cEmail = String(c.email || '').toLowerCase().trim();
        if (pEmail && cEmail && cEmail === pEmail) return true;
        if (pNome && cNome && (pNome === cNome || pNome.startsWith(cNome + ' ') || cNome.startsWith(pNome + ' '))) return true;
        return false;
      });
    });
    const cientesCount = profsAlvo.length - pendentes.length;
    const taxa = profsAlvo.length > 0 ? Math.round((cientesCount / profsAlvo.length) * 100) : 0;
    return { publicoDescricao, totalProfs: profsAlvo.length, cientes: cientesCount, pendentesCount: pendentes.length, taxa, profsPendentes: pendentes };
  }, [activeRecadoForMonitor, obterPublicoAlvoRecado]);

  // Handlers de Escrita (Sem id ou _id nos payloads conforme regra crítica)
  const bloquearSeSomenteLeitura = () => {
    if (!isSupervisor) return false;
    if (typeof window.showToast === 'function') {
      window.showToast('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
    }
    return true;
  };

  const handleConfirmarCiencia = async (recadoId: string) => {
    if (bloquearSeSomenteLeitura()) return;
    try {
      if (typeof window.darCienteRecado === 'function') {
        await window.darCienteRecado(recadoId);
      } else {
        const rec = recados.find((r) => r.id === recadoId);
        const cientes = Array.isArray(rec?.cientes) ? [...rec.cientes] : [];
        cientes.push({ nome: currentUser.nome, email: currentUser.email, cargo: activeRole, data: new Date().toISOString() });
        await updateDoc(doc(db, 'mural_recados', recadoId), { cientes });
      }
      setRecados((prev) =>
        prev.map((r) =>
          r.id === recadoId
            ? { ...r, cientes: [...(Array.isArray(r.cientes) ? r.cientes : []), { nome: currentUser.nome, email: currentUser.email, cargo: activeRole, data: new Date().toISOString() }] }
            : r
        )
      );
      if (typeof window.showToast === 'function') window.showToast('Ciência confirmada com sucesso!', 'success');
    } catch {
      if (typeof window.showToast === 'function') window.showToast('Erro ao confirmar ciência', 'error');
    }
  };

  const handleAtenderNotificacaoPedagogica = async (ocorrenciaId: string) => {
    if (bloquearSeSomenteLeitura()) return;
    try {
      await updateDoc(doc(db, 'ocorrencias', ocorrenciaId), {
        notificacaoAtendida: true,
        notificacaoAtendidaPor: currentUser.nome,
        notificacaoAtendidaEm: new Date().toISOString()
      });
      setOcorrencias((prev) => prev.map((o) => (o.id === ocorrenciaId ? { ...o, notificacaoAtendida: true } : o)));
      if (typeof window.showToast === 'function') window.showToast('Notificação atendida com sucesso!', 'success');
    } catch {
      if (typeof window.showToast === 'function') window.showToast('Erro ao atualizar notificação', 'error');
    }
  };

  const handleAtenderNotificacaoTutor = async (notifId: string) => {
    if (bloquearSeSomenteLeitura()) return;
    try {
      const obsTexto = String(obsAtendimentoNotif[notifId] ?? '').trim();
      const nowIso = new Date().toISOString();
      const atendente = currentUser.nome || effectiveTeacher?.nome || 'Tutor';
      await updateDoc(doc(db, 'notificacoes_tutor', notifId), {
        atendida: true,
        status: 'ATENDIDA',
        atendidaPor: atendente,
        atendidaEm: nowIso,
        atualizadoEm: nowIso,
        ...(obsTexto ? { observacaoAtendimento: obsTexto } : {})
      });
      setNotificacoesTutor((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, atendida: true, status: 'ATENDIDA', atendidaPor: atendente } : n))
      );
      setObsAtendimentoNotif((prev) => {
        const next = { ...prev };
        delete next[notifId];
        return next;
      });
      if (typeof window.showToast === 'function') window.showToast('Notificação de tutoria atendida!', 'success');
    } catch {
      if (typeof window.showToast === 'function') window.showToast('Erro ao atender notificação da tutoria', 'error');
    }
  };

  const handleToggleTarefa = async (tarefaId: string, statusAtual: boolean) => {
    if (bloquearSeSomenteLeitura()) return;
    const task = tarefas.find((t) => t.id === tarefaId);
    const isCurrentlyDone = task ? verificarStatus(task) : statusAtual;
    const agora = new Date();
    const hojeStr = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    const nowIso = agora.toISOString();
    const userEmail = getCurrentUserEmail();
    const nomeUsuario = currentUser?.nome || userEmail.split('@')[0];

    const patch = isCurrentlyDone
      ? { concluido: false, concluidaPor: [], concluidoPor: [], concluidoPorNome: null, ultimaDataConclusao: null, ultimaConclusao: null, atualizadoEm: nowIso, atualizadoPor: `${activeRole} (${userEmail})` }
      : { concluido: true, concluidaPor: [userEmail.toLowerCase().trim()], concluidoPor: [userEmail.toLowerCase().trim()], concluidoPorNome: nomeUsuario, ultimaDataConclusao: hojeStr, ultimaConclusao: nowIso, atualizadoEm: nowIso, atualizadoPor: `${activeRole} (${userEmail})` };

    const prevList = [...tarefas];
    const updatedList = prevList.map((t) => (t.id === tarefaId ? { ...t, ...patch } : t));
    setTarefas(updatedList);
    if (typeof window !== 'undefined') {
      window.rotinaEquipeCache = updatedList;
      window.tasksCache = updatedList;
    }

    try {
      await updateDoc(doc(db, 'rotina_equipe', tarefaId), patch);
      if (typeof window.showToast === 'function') {
        window.showToast(isCurrentlyDone ? 'Tarefa reaberta.' : 'Tarefa concluída no ciclo!', isCurrentlyDone ? 'info' : 'success');
      }
    } catch {
      setTarefas(prevList);
      if (typeof window.showToast === 'function') window.showToast('Erro ao atualizar tarefa.', 'error');
    }
  };

  const handleSalvarNovaTarefa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bloquearSeSomenteLeitura()) return;
    const tituloFinal = novaTarefaTitulo.trim() || novaTarefaDesc.trim();
    if (!tituloFinal) return;
    const freqNorm = getNormalizedFreqKey(novaTarefaFreq);
    const isPontual = freqNorm === 'Ação Pontual (Prazo Fixo)';
    const targetRole = novaTarefaAtribuir || activeRole;

    try {
      const payload = {
        titulo: tituloFinal,
        descricao: novaTarefaDesc.trim() || tituloFinal,
        frequencia: freqNorm,
        regraRecorrencia: {
          diaSemana: Number(novaTarefaDiaSemana ?? 5),
          diaMes: Math.min(31, Math.max(1, Number(novaTarefaDiaMes ?? 25))),
          mesNoBimestre: 2,
          mesNoSemestre: 6,
          mesAno: 11,
          horarioLimite: novaTarefaHorarioLimite || '',
          apenasDiasUteis: true,
          diasAntecedencia: Math.max(0, Number(novaTarefaAntecedencia ?? getDefaultAntecedencia(freqNorm)))
        },
        atribuirA: targetRole,
        atribuidoA: targetRole,
        dataInicio: isPontual ? novaTarefaPrazo || null : null,
        dataFim: isPontual ? novaTarefaPrazo || null : null,
        dataLimite: isPontual ? novaTarefaPrazo || null : null,
        concluido: false,
        concluidaPor: [],
        concluidoPor: [],
        ultimaConclusao: null,
        ultimaDataConclusao: null,
        criadoPor: currentUser.nome || activeRole,
        criadoEm: new Date().toISOString()
      };
      const docRef = await addDoc(collection(db, 'rotina_equipe'), payload);
      const updatedList = [...tarefas, { id: docRef.id, ...payload }];
      setTarefas(updatedList);
      if (typeof window !== 'undefined') {
        window.rotinaEquipeCache = updatedList;
        window.tasksCache = updatedList;
      }
      setModalNovaTarefa(false);
      setNovaTarefaTitulo('');
      setNovaTarefaDesc('');
      setNovaTarefaFreq('Semanal');
      setNovaTarefaPrazo('');
      setNovaTarefaAtribuir('');
      setNovaTarefaHorarioLimite('');
      setNovaTarefaAntecedencia(1);
      if (typeof window.showToast === 'function') window.showToast('Tarefa PDCA criada!', 'success');
    } catch {
      if (typeof window.showToast === 'function') window.showToast('Erro ao criar tarefa.', 'error');
    }
  };

  // Unificação de pendências acionáveis para a fila compacta
  const pendenciasLista = useMemo(() => {
    const items: Array<{
      uid: string;
      categoria: 'mural' | 'pdca' | 'alunos' | 'substituicoes' | 'equipamentos';
      urgente: boolean;
      titulo: string;
      subtitulo: string;
      meta?: string;
      raw: any;
      kind: 'recado' | 'notif_pedagogica' | 'notif_tutor' | 'tarefa_pdca' | 'substituicao' | 'risco_tutorado' | 'equip_atrasado' | 'equip_hoje';
    }> = [];

    if (isPdcaLeadership || isPAAC) {
      notificacoesPedagogicasDirecao.forEach((o) => {
        items.push({
          uid: `ped-${o.id}`,
          categoria: 'alunos',
          urgente: true,
          titulo: o.nomeAluno || `Estudante RA ${o.ra}`,
          subtitulo: `${o.turma || ''} · ${o.tipo || 'Notificação Docente'} — ${(o.descricao || '').slice(0, 90)}`,
          meta: o.autor || 'Docente',
          raw: o,
          kind: 'notif_pedagogica'
        });
      });
    }

    notificacoesTutorPendentes.forEach((n) => {
      items.push({
        uid: `tut-${n.id}`,
        categoria: 'alunos',
        urgente: true,
        titulo: `${n.nomeAluno || `RA ${n.ra}`} (${n.turma || '-'})`,
        subtitulo: `${n.totalAtrasos || 3}+ atrasos no mês · Tutoria: ${n.tutorResponsavel || effectiveTeacher.nome}`,
        meta: 'Gatilho Frequência',
        raw: n,
        kind: 'notif_tutor'
      });
    });

    if (isPdcaLeadership) {
      substituicoesPendentesHoje.forEach((s, idx) => {
        items.push({
          uid: `sub-${s.id || idx}`,
          categoria: 'substituicoes',
          urgente: true,
          titulo: `${s.periodoId || s.aulaNumero}ª Aula · ${s.turma} (Sem substituto)`,
          subtitulo: `Ausência: ${s.professorAusente || s.professor || 'Docente'} · ${s.disciplina || 'Aula'}`,
          meta: 'Hoje',
          raw: s,
          kind: 'substituicao'
        });
      });
    }

    recadosSemCienciaUsuario.forEach((r) => {
      items.push({
        uid: `rec-${r.id}`,
        categoria: 'mural',
        urgente: String(r.prioridade || '').toUpperCase() === 'URGENTE',
        titulo: r.titulo || 'Comunicado da Gestão',
        subtitulo: String(r.conteudo || r.mensagem || r.descricao || '').slice(0, 95),
        meta: r.autor || 'Gestão',
        raw: r,
        kind: 'recado'
      });
    });

    if (canAccessRotinaPDCA) {
      tarefasFiltradas.slice(0, 10).forEach((t) => {
        const st = t._statusInfo;
        items.push({
          uid: `pdca-${t.id}`,
          categoria: 'pdca',
          urgente: Boolean(st?.atrasada || st?.emAlertaAmarelo),
          titulo: t.titulo || t.descricao,
          subtitulo: `${t._freqKey} · ${st?.labelCurto || 'Pendente'}`,
          meta: t.atribuidoA || activeRole,
          raw: t,
          kind: 'tarefa_pdca'
        });
      });
    }

    if ((isProfessor || isPAAC) && tutoradosEmRisco.length > 0) {
      tutoradosEmRisco.slice(0, 6).forEach((al) => {
        items.push({
          uid: `risco-${al.id || al.ra}`,
          categoria: 'alunos',
          urgente: true,
          titulo: `${al.nome} (${al.turma})`,
          subtitulo: `Tutorado em alerta: ${al._freqNum !== null ? `${al._freqNum.toFixed(1).replace('.', ',')}% freq.` : ''} ${al._faltasConsecutivas >= 3 ? `· ${al._faltasConsecutivas} faltas seguidas` : ''}`,
          meta: 'Tutoria',
          raw: al,
          kind: 'risco_tutorado'
        });
      });
    }

    // Pendências inteligentes de Equipamentos (atrasados do usuário, reservas de hoje e atrasos da escola p/ gestão/operadores)
    if (equipResumoInicio) {
      const idsEquip = new Set<string>();
      (equipResumoInicio.meusAtrasados || []).forEach((emp) => {
        if (idsEquip.has(emp.id)) return;
        idsEquip.add(emp.id);
        const nomeRecurso = emp.tipoEmprestimo === 'kit' ? `[KIT] ${emp.kitNome || emp.equipamentoNome}` : emp.equipamentoNome;
        items.push({
          uid: `eq-atr-${emp.id}`,
          categoria: 'equipamentos',
          urgente: true,
          titulo: `Devolução atrasada: ${nomeRecurso}`,
          subtitulo: `Prevista para ${emp.dataDevolucao ? emp.dataDevolucao.split('-').reverse().join('/') : '—'} · Turma/Sala: ${emp.turmaOuSala || '—'}`,
          meta: 'Equipamentos',
          raw: emp,
          kind: 'equip_atrasado'
        });
      });

      (equipResumoInicio.minhasReservasHoje || []).forEach((emp) => {
        if (idsEquip.has(emp.id)) return;
        idsEquip.add(emp.id);
        const nomeRecurso = emp.tipoEmprestimo === 'kit' ? `[KIT] ${emp.kitNome || emp.equipamentoNome}` : emp.equipamentoNome;
        items.push({
          uid: `eq-hoje-${emp.id}`,
          categoria: 'equipamentos',
          urgente: false,
          titulo: `${emp.retirado ? 'Em uso hoje' : 'Reserva para hoje'}: ${nomeRecurso}`,
          subtitulo: `Turma/Sala: ${emp.turmaOuSala || '—'} · Turno ${emp.turno || 'Manhã'}${
            Array.isArray(emp.aulas) && emp.aulas.length > 0 ? ` · Aulas ${emp.aulas.map((a: number) => `${a}ª`).join(', ')}` : ''
          }`,
          meta: 'Equipamentos',
          raw: emp,
          kind: 'equip_hoje'
        });
      });

      if (isPdcaLeadership || isPAAC || isSecretaria) {
        (equipResumoInicio.alertasAtrasados || []).slice(0, 5).forEach((emp) => {
          if (idsEquip.has(emp.id)) return;
          idsEquip.add(emp.id);
          const nomeRecurso = emp.tipoEmprestimo === 'kit' ? `[KIT] ${emp.kitNome || emp.equipamentoNome}` : emp.equipamentoNome;
          items.push({
            uid: `eq-esc-${emp.id}`,
            categoria: 'equipamentos',
            urgente: true,
            titulo: `Atraso de equipamento: ${nomeRecurso}`,
            subtitulo: `Com ${emp.solicitante || 'Professor'} (${emp.turmaOuSala || '—'}) · Devolução prevista em ${
              emp.dataDevolucao ? emp.dataDevolucao.split('-').reverse().join('/') : '—'
            }`,
            meta: 'Equipamentos',
            raw: emp,
            kind: 'equip_atrasado'
          });
        });
      }
    }

    return items;
  }, [
    isPdcaLeadership,
    isPAAC,
    isProfessor,
    isSecretaria,
    notificacoesPedagogicasDirecao,
    notificacoesTutorPendentes,
    substituicoesPendentesHoje,
    recadosSemCienciaUsuario,
    canAccessRotinaPDCA,
    tarefasFiltradas,
    tutoradosEmRisco,
    equipResumoInicio,
    effectiveTeacher.nome,
    activeRole
  ]);

  const pendenciasFiltradas = useMemo(() => {
    if (pendenciaFiltro === 'todas') return pendenciasLista;
    if (pendenciaFiltro === 'urgentes') return pendenciasLista.filter((p) => p.urgente);
    return pendenciasLista.filter((p) => p.categoria === pendenciaFiltro);
  }, [pendenciasLista, pendenciaFiltro]);

  // 4 KPIs compactos baseados no cargo ativo
  const kpis = useMemo(() => {
    if (isSecretaria) {
      return [
        {
          label: 'Atrasos Hoje',
          value: atrasosHoje.length,
          hint: `${atrasosMes.length} no mês`,
          tone: atrasosHoje.length > 0 ? 'text-amber-700' : 'text-slate-900',
          onClick: () => setActiveWorkspaceTab('secretaria')
        },
        {
          label: 'Chamada Hoje',
          value: chamadaHojeStats.registrosHoje,
          hint: `${chamadaHojeStats.turmasComChamada} turma(s) lançada(s)`,
          tone: 'text-slate-900',
          onClick: () => navegarPara('presenca-diaria')
        },
        {
          label: 'Faltas Hoje',
          value: chamadaHojeStats.faltas,
          hint: `${chamadaHojeStats.justificadas} justificada(s)`,
          tone: chamadaHojeStats.faltas > 0 ? 'text-rose-700' : 'text-slate-900',
          onClick: () => navegarPara('presenca-diaria')
        },
        {
          label: 'Mural Pendente',
          value: recadosSemCienciaUsuario.length,
          hint: `${recadosDirecionados.length} comunicado(s)`,
          tone: recadosSemCienciaUsuario.length > 0 ? 'text-indigo-700' : 'text-emerald-700',
          onClick: () => setActiveWorkspaceTab('mural')
        }
      ];
    }

    if (isProfessor) {
      return [
        {
          label: 'Aulas Hoje',
          value: aulasHojeAtivas.length,
          hint: `${aulasSemanaisAtivas.length} aulas/sem`,
          tone: 'text-slate-900',
          onClick: () => navegarPara('horarios')
        },
        {
          label: 'Tutorados',
          value: tutoradosDoProfessor.length,
          hint: tutoradosEmRisco.length > 0 ? `${tutoradosEmRisco.length} em atenção` : 'Frequência regular',
          tone: tutoradosEmRisco.length > 0 ? 'text-rose-700' : 'text-slate-900',
          onClick: () => setActiveWorkspaceTab('alunos')
        },
        {
          label: 'Alertas Tutoria',
          value: notificacoesTutorPendentes.length,
          hint: notificacoesTutorPendentes.length > 0 ? 'Requer devolutiva' : 'Em dia',
          tone: notificacoesTutorPendentes.length > 0 ? 'text-amber-700' : 'text-emerald-700',
          onClick: () => {
            setActiveWorkspaceTab('pendencias');
            setPendenciaFiltro('alunos');
          }
        },
        {
          label: 'Mural Pendente',
          value: recadosSemCienciaUsuario.length,
          hint: `${recadosDirecionados.length} comunicado(s)`,
          tone: recadosSemCienciaUsuario.length > 0 ? 'text-indigo-700' : 'text-emerald-700',
          onClick: () => setActiveWorkspaceTab('mural')
        }
      ];
    }

    // Direção, Vice, CGPG, Sênior/GOE, PAAC
    return [
      {
        label: 'Rotina PDCA',
        value: `${pdcaStats.equipe.concluidas}/${pdcaStats.equipe.total}`,
        hint: pdcaStats.equipe.atrasadas > 0 ? `${pdcaStats.equipe.atrasadas} atrasada(s)` : `${pdcaStats.equipe.taxaConclusao}% concluído`,
        tone: pdcaStats.equipe.atrasadas > 0 ? 'text-rose-700' : 'text-slate-900',
        onClick: () => {
          if (modoVisualizacao === 'foco') toggleModoVisualizacao('completo');
          setActiveWorkspaceTab('pdca');
        }
      },
      {
        label: 'Busca Ativa',
        value: modoVisualizacao === 'foco' && alunosBuscaAtiva.length === 0 ? presencaGeralStats.emRisco : alunosBuscaAtiva.length,
        hint: presencaGeralStats.media !== null ? `Média ${presencaGeralStats.media.toFixed(1).replace('.', ',')}%` : 'Frequência < 75%',
        tone: (alunosBuscaAtiva.length || presencaGeralStats.emRisco) > 0 ? 'text-rose-700' : 'text-emerald-700',
        onClick: () => {
          if (modoVisualizacao === 'foco') toggleModoVisualizacao('completo');
          setActiveWorkspaceTab('alunos');
        }
      },
      {
        label: 'Substituições Hoje',
        value: substituicoesHoje.length,
        hint: substituicoesPendentesHoje.length > 0 ? `${substituicoesPendentesHoje.length} sem professor` : 'Todas cobertas',
        tone: substituicoesPendentesHoje.length > 0 ? 'text-amber-700' : 'text-slate-900',
        onClick: () => navegarPara('substituicao-pei')
      },
      {
        label: 'Pendências Ação',
        value: pendenciasLista.length,
        hint: `${notificacoesPedagogicasDirecao.length} notif. · ${recadosSemCienciaUsuario.length} mural`,
        tone: pendenciasLista.length > 0 ? 'text-indigo-700' : 'text-emerald-700',
        onClick: () => setActiveWorkspaceTab('pendencias')
      }
    ];
  }, [
    isSecretaria,
    isProfessor,
    atrasosHoje.length,
    atrasosMes.length,
    chamadaHojeStats,
    recadosSemCienciaUsuario.length,
    recadosDirecionados.length,
    aulasHojeAtivas.length,
    aulasSemanaisAtivas.length,
    tutoradosDoProfessor.length,
    tutoradosEmRisco.length,
    notificacoesTutorPendentes.length,
    pdcaStats,
    modoVisualizacao,
    alunosBuscaAtiva.length,
    presencaGeralStats,
    substituicoesHoje.length,
    substituicoesPendentesHoje.length,
    pendenciasLista.length,
    notificacoesPedagogicasDirecao.length,
    navegarPara,
    toggleModoVisualizacao
  ]);

  // Atalhos rápidos em 1 linha coerentes com as permissões do sistema
  const quickActions = useMemo(() => {
    const actions: Array<{ label: string; icon: string; tab: string; subtab?: string }> = [];

    if (!isSecretaria) {
      actions.push({ label: 'Documentos / PEI', icon: 'fa-file-lines', tab: 'documentos' });
    }
    actions.push({ label: 'Ocorrências', icon: 'fa-clipboard-list', tab: 'registros' });
    if (!isProfessor && !isSecretaria) {
      actions.push({ label: 'Presença Diária', icon: 'fa-user-check', tab: 'presenca-diaria' });
    }
    if (canAccessRotinaPDCA) {
      actions.push({ label: 'Rotina PDCA', icon: 'fa-list-check', tab: 'rotina-pdca' });
    }
    if (!isProfessor) {
      actions.push({ label: 'Substituições', icon: 'fa-repeat', tab: 'substituicao-pei' });
    }
    actions.push({ label: 'Horários', icon: 'fa-clock', tab: 'horarios' });
    actions.push({ label: 'Alunos', icon: 'fa-users', tab: 'alunos' });
    actions.push({ label: 'Mural', icon: 'fa-bullhorn', tab: 'mural' });
    if (isAuthorizedAEE) {
      actions.push({ label: 'Módulo AEE', icon: 'fa-universal-access', tab: 'aee' });
    }
    if (isPdcaLeadership) {
      actions.push({ label: 'Conselho Especial', icon: 'fa-graduation-cap', tab: 'conselho-especial' });
    }
    if (isSecretaria) {
      actions.push({ label: 'Secretaria', icon: 'fa-building-columns', tab: 'secretaria' });
    }
    return actions;
  }, [isSecretaria, isProfessor, canAccessRotinaPDCA, isAuthorizedAEE, isPdcaLeadership]);

  const dataExtensoHoje = useMemo(
    () =>
      new Date().toLocaleDateString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }),
    []
  );

  const handleOpenWorkspaceTab = (tab: 'pendencias' | 'secretaria' | 'pdca' | 'alunos' | 'mural') => {
    setActiveWorkspaceTab(tab);
    if ((tab === 'pdca' || tab === 'alunos') && modoVisualizacao === 'foco') {
      toggleModoVisualizacao('completo');
    }
  };

  if (loading && usuarios.length === 0 && recados.length === 0) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-4 sm:p-6 max-w-7xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 flex items-center justify-center gap-3 text-sm text-slate-600">
          <i className="fa-solid fa-circle-notch animate-spin text-indigo-600"></i>
          <span>Carregando painel escolar...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-3 sm:p-5 space-y-4 max-w-7xl mx-auto text-slate-800 antialiased">
      {/* 1. CABEÇALHO COMPACTO & SIMULAÇÃO GLOBAL SINCRONIZADA */}
      <header className="bg-white rounded-2xl p-3.5 sm:px-5 sm:py-4 border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-slate-50 border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
            <img
              src={customLogoUrl}
              alt="Brasão EE Clóvis de Lucca"
              onError={(e) => {
                const img = e.currentTarget as HTMLImageElement;
                if (!img.src.endsWith('/logo-clovis.svg')) img.src = '/logo-clovis.svg';
              }}
              className="w-full h-full object-contain logo-escola-img"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
              <span className="capitalize">{dataExtensoHoje}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-semibold text-slate-700 tabular-nums">Ano {anoLetivo}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => carregarDadosCompletos(true, modoVisualizacao)}
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-700 cursor-pointer py-1"
                title="Sincronizar dados agora"
              >
                <i className={`fa-solid fa-arrows-rotate text-[10px] ${revalidando || carregandoAnalitico ? 'animate-spin text-indigo-600' : 'text-slate-400'}`}></i>
                <span>{revalidando || carregandoAnalitico ? 'Sincronizando...' : 'Atualizar'}</span>
              </button>
            </div>

            <div className="flex items-baseline gap-2 flex-wrap mt-0.5">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                Olá, {currentUser.nome.split(' ')[0]}
              </h1>
              <span className="text-xs text-slate-500 truncate">
                · {obterRotuloCargoAmigavel(activeRole)}
                {simuladoGlobal ? ' (Simulação Global)' : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Controles à direita: Simulação Global (se Diretor real) + Modo Foco/Analítico */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {ehDiretorRealState && (
            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-0">
              <select
                aria-label="Simular funcionário em todo o sistema"
                value={simSelectValue}
                onChange={(e) => handleTrocarSimulacaoHeader(e.target.value)}
                className="w-full sm:max-w-[230px] min-h-[42px] px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-slate-400 cursor-pointer"
              >
                <option value="">Visão: Meu Perfil (Direção)</option>
                <optgroup label="Funcionários da Escola">
                  {listaFuncionariosCompleta.map((f, idx) => (
                    <option key={`${f.id || f.email}-${idx}`} value={`EMP::${f.email || f.id || f.nome}`}>
                      {f.nome} ({obterRotuloCargoAmigavel(f.cargo || f.nivel || 'PROFESSOR')})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Perfis Genéricos">
                  {CARGOS_SIMULACAO_GENERICA.map((c) => (
                    <option key={c.value} value={`ROLE::${c.value}`}>
                      {c.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              {simuladoGlobal && (
                <button
                  type="button"
                  onClick={() => definirUsuarioSimulado(null)}
                  className="min-h-[42px] px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Sair Simulação
                </button>
              )}
            </div>
          )}

          <div
            role="tablist"
            aria-label="Modo de carregamento"
            className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={modoVisualizacao === 'foco'}
              onClick={() => toggleModoVisualizacao('foco')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                modoVisualizacao === 'foco' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Modo Foco
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoVisualizacao === 'completo'}
              onClick={() => toggleModoVisualizacao('completo')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                modoVisualizacao === 'completo' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Analítico
            </button>
          </div>
        </div>
      </header>

      {/* 2. FAIXA DE 4 INDICADORES ESSENCIAIS */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="bg-white hover:bg-slate-50/70 transition-colors rounded-xl p-3.5 sm:p-4 border border-slate-200 text-left cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500 truncate">{kpi.label}</p>
            <p className={`text-2xl font-bold tracking-tight tabular-nums mt-1 ${kpi.tone}`}>{kpi.value}</p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">{kpi.hint}</p>
          </button>
        ))}
      </section>

      {/* 3. BARRA COMPACTA DE ACESSO RÁPIDO AOS MÓDULOS */}
      <nav aria-label="Atalhos rápidos" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {quickActions.map((act) => (
          <button
            key={act.tab + act.label}
            type="button"
            onClick={() => navegarPara(act.tab, act.subtab)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 active:scale-95 border border-slate-200 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition"
          >
            <i className={`fa-solid ${act.icon} text-slate-400 text-[11px]`}></i>
            <span>{act.label}</span>
          </button>
        ))}
      </nav>

      {/* 4. ÁREA PRINCIPAL EM 2 COLUNAS COMPACTAS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* COLUNA ESQUERDA: WORKSPACE CENTRAL COM ABAS */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {/* Navegação por abas do Workspace */}
          <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleOpenWorkspaceTab('pendencias')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  activeWorkspaceTab === 'pendencias'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                Pendências ({pendenciasLista.length})
              </button>

              {(isSecretaria || isDirecao) && (
                <button
                  type="button"
                  onClick={() => handleOpenWorkspaceTab('secretaria')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    activeWorkspaceTab === 'secretaria'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  Secretaria &amp; Portão
                </button>
              )}

              {canAccessRotinaPDCA && (
                <button
                  type="button"
                  onClick={() => handleOpenWorkspaceTab('pdca')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    activeWorkspaceTab === 'pdca'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  Rotina PDCA ({pdcaStats.equipe.pendentes})
                </button>
              )}

              <button
                type="button"
                onClick={() => handleOpenWorkspaceTab('alunos')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  activeWorkspaceTab === 'alunos'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {isProfessor || isPAAC ? `Tutorados (${tutoradosDoProfessor.length})` : 'Busca Ativa & Alunos'}
              </button>

              <button
                type="button"
                onClick={() => handleOpenWorkspaceTab('mural')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  activeWorkspaceTab === 'mural'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                Mural ({recadosDirecionados.length})
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {/* ABA 1: PENDÊNCIAS UNIFICADAS */}
            {activeWorkspaceTab === 'pendencias' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'todas', label: `Todas (${pendenciasLista.length})` },
                        { id: 'urgentes', label: `Urgentes (${pendenciasLista.filter((p) => p.urgente).length})` },
                        { id: 'mural', label: `Mural (${recadosSemCienciaUsuario.length})` },
                        ...(canAccessRotinaPDCA ? [{ id: 'pdca', label: `PDCA (${tarefasFiltradas.length})` }] : []),
                        { id: 'alunos', label: 'Alunos / Tutoria' },
                        ...(isPdcaLeadership ? [{ id: 'substituicoes', label: `Substituições (${substituicoesPendentesHoje.length})` }] : []),
                        ...(pendenciasLista.some((p) => p.categoria === 'equipamentos')
                          ? [{ id: 'equipamentos', label: `Equipamentos (${pendenciasLista.filter((p) => p.categoria === 'equipamentos').length})` }]
                          : [])
                      ] as Array<{ id: any; label: string }>
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPendenciaFiltro(f.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap border transition-colors ${
                          pendenciaFiltro === f.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {pendenciasFiltradas.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Nenhuma pendência aberta neste filtro. Tudo em dia!
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {pendenciasFiltradas.map((item) => (
                      <div key={item.uid} className="p-3.5 sm:px-4 hover:bg-slate-50/70 transition-colors space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  item.urgente ? 'bg-rose-500' : 'bg-indigo-500'
                                }`}
                              />
                              <span className="text-xs font-bold text-slate-900 leading-snug">{item.titulo}</span>
                              {item.meta && (
                                <span className="text-[11px] text-slate-500 shrink-0">· {item.meta}</span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 pl-4 leading-relaxed">{item.subtitulo}</p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 pl-4 sm:pl-0">
                            {item.kind === 'recado' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setModalRecado(item.raw)}
                                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                                >
                                  Ler
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmarCiencia(item.raw.id)}
                                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Dar Ciência
                                </button>
                              </>
                            )}

                            {item.kind === 'notif_pedagogica' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setModalOcorrencia(item.raw)}
                                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                                >
                                  Detalhes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAtenderNotificacaoPedagogica(item.raw.id)}
                                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Atender
                                </button>
                              </>
                            )}

                            {item.kind === 'tarefa_pdca' && (
                              <button
                                type="button"
                                onClick={() => handleToggleTarefa(item.raw.id, Boolean(item.raw._statusInfo?.concluida))}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Concluir
                              </button>
                            )}

                            {item.kind === 'substituicao' && (
                              <button
                                type="button"
                                onClick={() => navegarPara('substituicao-pei')}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Atribuir
                              </button>
                            )}

                            {item.kind === 'risco_tutorado' && (
                              <button
                                type="button"
                                onClick={() => setModalAluno(item.raw)}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                              >
                                Ver Dossiê
                              </button>
                            )}

                            {item.kind === 'equip_atrasado' && (
                              <button
                                type="button"
                                onClick={() => abrirEquipamentosComNav({ tab: 'agendamentos', subAba: 'painel', filtro: 'atrasados' })}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Painel Rápido
                              </button>
                            )}

                            {item.kind === 'equip_hoje' && (
                              <button
                                type="button"
                                onClick={() => abrirEquipamentosComNav({ tab: 'agendamentos', subAba: 'painel', filtro: 'todos' })}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-[11px] font-semibold text-cyan-900 cursor-pointer whitespace-nowrap"
                              >
                                Ver Reserva
                              </button>
                            )}
                          </div>
                        </div>

                        {item.kind === 'notif_tutor' && (
                          <div className="pl-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={obsAtendimentoNotif[item.raw.id] || ''}
                              onChange={(e) => setObsAtendimentoNotif((p) => ({ ...p, [item.raw.id]: e.target.value }))}
                              placeholder="Registrar devolutiva ou contato com a família..."
                              className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md outline-none focus:border-slate-400"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (typeof window.emitirTermoCienciaFrequenciaGatilho === 'function') {
                                    window.emitirTermoCienciaFrequenciaGatilho(item.raw.ra, item.raw.totalAtrasos);
                                  } else {
                                    navegarPara('alunos');
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                              >
                                Emitir Termo
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAtenderNotificacaoTutor(item.raw.id)}
                                className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Marcar Atendida
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ABA 2: SECRETARIA & PORTÃO */}
            {activeWorkspaceTab === 'secretaria' && (isSecretaria || isDirecao) && (
              <SecretariaWorkspace
                alunos={alunosAtivos}
                atrasosHoje={atrasosHoje}
                saidasHoje={saidasHoje}
                atestadosAtivosHoje={atestadosAtivosHoje}
                turmasMaisAtrasos={turmasMaisAtrasos}
                chamadaHojeStats={chamadaHojeStats}
                currentUser={{ nome: currentUser.nome, email: currentUser.email, cargo: activeRole }}
                anoLetivo={anoLetivo}
                getRealStudentFreq={getRealStudentFreq}
                onAfterSave={() => carregarDadosCompletos(true, modoVisualizacao)}
                onNavigate={(tab) => navegarPara(tab)}
              />
            )}

            {/* ABA 3: ROTINA PDCA */}
            {activeWorkspaceTab === 'pdca' && canAccessRotinaPDCA && (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {isPdcaLeadership && (
                      <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setPdcaScopeView('equipe')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            pdcaScopeView === 'equipe' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          Equipe ({pdcaStats.equipe.total})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdcaScopeView('minhas')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            pdcaScopeView === 'minhas' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          Minhas ({pdcaStats.minhas.total})
                        </button>
                      </div>
                    )}

                    <select
                      value={pdcaStatusFilter}
                      onChange={(e) => setPdcaStatusFilter(e.target.value as any)}
                      className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 outline-none cursor-pointer"
                    >
                      <option value="pendentes">Pendentes</option>
                      <option value="urgentes">Urgentes / Atrasadas</option>
                      <option value="concluidas">Concluídas</option>
                      <option value="todas">Todas</option>
                    </select>

                    {isPdcaLeadership && (
                      <select
                        value={pdcaTeamFilter}
                        onChange={(e) => setPdcaTeamFilter(e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 outline-none cursor-pointer"
                      >
                        <option value="TODOS">Todos os Setores</option>
                        {pdcaStats.porEquipe.map((eq: any) => (
                          <option key={eq.key} value={eq.key}>
                            {eq.label} ({eq.concluidas}/{eq.total})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {!isSupervisor && (
                      <button
                        type="button"
                        onClick={() => setModalNovaTarefa(true)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        + Nova Tarefa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navegarPara('rotina-pdca')}
                      className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Módulo Completo →
                    </button>
                  </div>
                </div>

                {/* Barra de progresso discreta */}
                <div className="flex items-center gap-3 text-xs">
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all"
                      style={{
                        width: `${
                          (pdcaScopeView === 'minhas' ? pdcaStats.minhas.taxaConclusao : pdcaStats.equipe.taxaConclusao) || 0
                        }%`
                      }}
                    />
                  </div>
                  <span className="tabular-nums font-semibold text-slate-700 shrink-0">
                    {pdcaScopeView === 'minhas' ? pdcaStats.minhas.taxaConclusao : pdcaStats.equipe.taxaConclusao}% concluído
                  </span>
                </div>

                {tarefasPainelExecutivo.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Nenhuma tarefa PDCA encontrada nesse filtro.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto">
                    {tarefasPainelExecutivo.slice(0, 25).map((t) => {
                      const done = Boolean(t._statusInfo?.concluida);
                      const atrasada = !done && Boolean(t._statusInfo?.atrasada);
                      return (
                        <label
                          key={t.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50 text-xs ${isSupervisor ? 'cursor-default' : 'cursor-pointer'}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={done}
                              disabled={isSupervisor}
                              onChange={() => handleToggleTarefa(t.id, done)}
                              className={`rounded text-slate-900 shrink-0 ${isSupervisor ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                            />
                            <div className="min-w-0">
                              <p className={`font-semibold truncate ${done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                                {t.titulo || t.descricao}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {t._freqKey} · {t.atribuidoA || 'Equipe'} · {t._statusInfo?.labelCurto || 'Pendente'}
                              </p>
                            </div>
                          </div>
                          {atrasada && (
                            <span className="text-[11px] font-semibold text-rose-700 shrink-0">Atrasada</span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ABA 4: ALUNOS / TUTORIA / BUSCA ATIVA */}
            {activeWorkspaceTab === 'alunos' && (
              <div className="space-y-4">
                {isProfessor || isPAAC ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-700">
                        Estudantes sob Tutoria de {effectiveTeacher.nome} ({tutoradosDoProfessor.length})
                      </p>
                      <button
                        type="button"
                        onClick={() => navegarPara('alunos')}
                        className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                      >
                        Abrir Turmas →
                      </button>
                    </div>
                    {tutoradosDoProfessor.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                        Nenhum estudante tutorado vinculado no cadastro ativo.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto">
                        {tutoradosDoProfessor.map((al) => (
                          <button
                            key={al.id || al.ra}
                            type="button"
                            onClick={() => setModalAluno(al)}
                            className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between text-left text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="min-w-0 pr-3">
                              <p className="font-semibold text-slate-900 truncate">{al.nome}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                RA {al.ra} · {al.turma}
                                {al._faltasConsecutivas >= 3 ? ` · ${al._faltasConsecutivas} faltas seguidas` : ''}
                              </p>
                            </div>
                            <span
                              className={`tabular-nums shrink-0 ${
                                al._freqNum === null
                                  ? 'text-slate-400 italic font-medium text-[11px]'
                                  : al._freqNum < 75
                                  ? 'font-bold text-rose-700'
                                  : 'font-bold text-emerald-700'
                              }`}
                            >
                              {al._freqNum !== null ? `${al._freqNum.toFixed(1).replace('.', ',')}%` : 'Sem informação'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {(['ATIVOS', 'TODOS', 'INATIVOS'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setFiltroStatusBuscaAtiva(st)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                              filtroStatusBuscaAtiva === st
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {st === 'ATIVOS' ? 'Matrículas Ativas' : st === 'INATIVOS' ? 'Inativos / Transf.' : 'Todos'}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => navegarPara('dash-evasao')}
                        className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                      >
                        Painel Busca Ativa →
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800">
                          Busca Ativa Prioritária ({alunosBuscaAtiva.length})
                        </div>
                        {alunosBuscaAtiva.length === 0 ? (
                          <p className="p-6 text-center text-xs text-slate-500">
                            Nenhum estudante em Busca Ativa no momento.
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                            {alunosBuscaAtiva.slice(0, 15).map((al) => (
                              <button
                                key={al.id || al.ra}
                                type="button"
                                onClick={() => setModalAluno(al)}
                                className="w-full px-3.5 py-2 flex items-center justify-between text-left text-xs hover:bg-slate-50 cursor-pointer"
                              >
                                <div className="min-w-0 pr-2">
                                  <p className="font-semibold text-slate-900 truncate">{al.nome}</p>
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    {al.turma} {al._faltasConsecutivas >= 3 ? `· ${al._faltasConsecutivas}d seguidos` : ''}
                                  </p>
                                </div>
                                <span className="tabular-nums font-bold text-rose-700 shrink-0">
                                  {al._freqNum !== null ? `${al._freqNum.toFixed(1).replace('.', ',')}%` : 'Alerta'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-800">
                          <span>Registros Recentes</span>
                          <button
                            type="button"
                            onClick={() => navegarPara('registros')}
                            className="text-indigo-700 hover:underline cursor-pointer"
                          >
                            Ver Todos →
                          </button>
                        </div>
                        {ocorrencias.length === 0 ? (
                          <p className="p-6 text-center text-xs text-slate-500">Sem ocorrências recentes carregadas.</p>
                        ) : (
                          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                            {ocorrencias.slice(0, 10).map((oc, idx) => (
                              <button
                                key={oc.id || idx}
                                type="button"
                                onClick={() => setModalOcorrencia(oc)}
                                className="w-full px-3.5 py-2 flex items-center justify-between text-left text-xs hover:bg-slate-50 cursor-pointer"
                              >
                                <div className="min-w-0 pr-2">
                                  <p className="font-semibold text-slate-900 truncate">
                                    {oc.nomeAluno || `RA ${oc.ra || '-'}`}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {oc.turma || ''} · {oc.tipo || oc.categoria || 'Registro'}
                                  </p>
                                </div>
                                <span className="text-[11px] tabular-nums text-slate-500 shrink-0">
                                  {String(oc.data || oc.criadoEm || '').slice(5, 10).split('-').reverse().join('/')}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ABA 5: MURAL & MONITOR DE CIÊNCIA */}
            {activeWorkspaceTab === 'mural' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700">
                    Comunicados Ativos Direcionados ({recadosDirecionados.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => navegarPara('mural')}
                    className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    Abrir Mural Completo →
                  </button>
                </div>

                {recadosDirecionados.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Nenhum comunicado ativo no mural.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                    {recadosDirecionados.map((r) => {
                      const pendente = recadosSemCienciaUsuario.some((p) => p.id === r.id);
                      return (
                        <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{r.titulo || 'Comunicado'}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {r.autor || 'Gestão'} · {new Date(r.criadoEm || r.data || Date.now()).toLocaleDateString('pt-BR')}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setModalRecado(r)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              Ler
                            </button>
                            {pendente ? (
                              <button
                                type="button"
                                onClick={() => handleConfirmarCiencia(r.id)}
                                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Dar Ciência
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-emerald-700">Ciente ✓</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Monitor de Ciência dos Professores (PAAC, CGPG e Direção) */}
                {(isPAAC || isCoord || isDirecao) && recadosAtivos.length > 0 && (
                  <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">Monitor de Ciência Docente</span>
                      <select
                        value={activeRecadoForMonitor?.id || ''}
                        onChange={(e) => setRecadoSelecionadoMonitor(e.target.value)}
                        className="max-w-xs px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs outline-none cursor-pointer"
                      >
                        {recadosAtivos.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.titulo || 'Comunicado'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">
                        {analiseCienciaProfessores.publicoDescricao} ·{' '}
                        <strong className="tabular-nums text-slate-900">
                          {analiseCienciaProfessores.cientes}/{analiseCienciaProfessores.totalProfs} cientes ({analiseCienciaProfessores.taxa}%)
                        </strong>
                      </span>
                      {analiseCienciaProfessores.profsPendentes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const lista = analiseCienciaProfessores.profsPendentes.map((p) => p.nome).join(', ');
                            navigator.clipboard?.writeText(`Pendentes de ciência ("${activeRecadoForMonitor?.titulo}"): ${lista}`);
                            if (typeof window.showToast === 'function') window.showToast('Lista copiada!', 'success');
                          }}
                          className="text-indigo-700 font-semibold hover:underline cursor-pointer"
                        >
                          Copiar pendentes ({analiseCienciaProfessores.pendentesCount})
                        </button>
                      )}
                    </div>

                    {analiseCienciaProfessores.profsPendentes.length > 0 && (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={filtroProfPendentes}
                          onChange={(e) => setFiltroProfPendentes(e.target.value)}
                          placeholder="Filtrar docente pendente..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none"
                        />
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {analiseCienciaProfessores.profsPendentes
                            .filter((p) => !filtroProfPendentes || String(p.nome || '').toLowerCase().includes(filtroProfPendentes.toLowerCase()))
                            .slice(0, 18)
                            .map((p, idx) => (
                              <span
                                key={`${p.id || p.nome}-${idx}`}
                                className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] text-slate-700"
                              >
                                {p.nome}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* COLUNA DIREITA: CONTEXTO DO DIA (AULAS / SUBSTITUIÇÕES / AGENDA) */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Aulas de Hoje (Professor, PAAC ou Coord com aulas) */}
          {(isProfessor || isPAAC || aulasHoje.length > 0) && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Aulas de Hoje ({aulasHojeAtivas.length})
                </h2>
                <button
                  type="button"
                  onClick={() => navegarPara('horarios')}
                  className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  Grade →
                </button>
              </div>
              {aulasHoje.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">Nenhuma aula prevista para hoje.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {aulasHoje.map((au, idx) => {
                    const isAulaRegular = isRegularTeachingClass(au);
                    const reservaAula = isAulaRegular ? encontrarReservaEquipamentoDaAula(au) : null;
                    return (
                      <div
                        key={`${au.id || au.periodoId}-${idx}`}
                        onClick={() => setModalAula(au)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setModalAula(au);
                          }
                        }}
                        className="w-full min-h-[50px] px-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900 truncate tabular-nums">
                            {au.periodoId}ª Aula · {au.turma || 'ATPC / Atividade'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{au.disciplina || 'Horário PEI'}</p>
                          {reservaAula && (
                            <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-50 border border-cyan-200 text-[10px] font-bold text-cyan-800 max-w-full truncate">
                              <i className="fa-solid fa-laptop text-[9px]" />
                              {reservaAula.tipoEmprestimo === 'kit'
                                ? `[KIT] ${reservaAula.kitNome || reservaAula.equipamentoNome}`
                                : reservaAula.equipamentoNome}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isAulaRegular && !reservaAula && !isSupervisor && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                reservarEquipamentoParaAula(au);
                              }}
                              title="Reservar kit ou equipamento para esta aula"
                              className="px-2 py-1 rounded-md border border-cyan-200 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                            >
                              + Equip.
                            </button>
                          )}
                          <span className="text-[11px] tabular-nums text-slate-500">
                            {PERIODOS_HORARIOS[Number(au.periodoId)]?.split(' - ')[0] || ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {substituicoesParaMimHoje.length > 0 && (
                <div className="px-4 py-2.5 bg-amber-50/70 border-t border-amber-200/70 space-y-1">
                  <p className="text-[11px] font-bold text-amber-900">
                    Substituições para você hoje ({substituicoesParaMimHoje.length})
                  </p>
                  {substituicoesParaMimHoje.map((s, i) => (
                    <p key={s.id || i} className="text-[11px] text-amber-800 tabular-nums">
                      {s.periodoId || s.aulaNumero}ª aula · {s.turma} ({s.disciplina || 'Substituição'})
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Pulso Rápido de Equipamentos & Recursos (1 request leve) */}
          {equipResumoInicio && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <i className="fa-solid fa-laptop text-cyan-600" />
                  Equipamentos Hoje
                </h2>
                <button
                  type="button"
                  onClick={() => abrirEquipamentosComNav({ tab: 'agendamentos', subAba: 'painel', filtro: 'todos' })}
                  className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  Abrir →
                </button>
              </div>
              <div className="p-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => abrirEquipamentosComNav({ tab: 'agendamentos', subAba: 'painel', filtro: 'em_uso' })}
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-cyan-400 bg-slate-50/60 text-left transition-colors cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase text-slate-500">Em Uso</div>
                  <div className="text-lg font-extrabold text-cyan-700 tabular-nums mt-0.5">
                    {equipResumoInicio.contadores.emUsoAgora}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => abrirEquipamentosComNav({ tab: 'agendamentos', subAba: 'painel', filtro: 'para_entregar' })}
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-amber-400 bg-slate-50/60 text-left transition-colors cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase text-slate-500">Para Entregar</div>
                  <div className="text-lg font-extrabold text-amber-700 tabular-nums mt-0.5">
                    {equipResumoInicio.contadores.paraEntregarHoje}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => abrirEquipamentosComNav({ tab: 'agendamentos', subAba: 'painel', filtro: 'atrasados' })}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    equipResumoInicio.contadores.atrasados > 0
                      ? 'border-rose-300 bg-rose-50/70 hover:border-rose-400'
                      : 'border-slate-200 bg-slate-50/60 hover:border-rose-300'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-rose-700">Atrasados</div>
                  <div className="text-lg font-extrabold text-rose-700 tabular-nums mt-0.5">
                    {equipResumoInicio.contadores.atrasados}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => abrirEquipamentosComNav({ tab: 'inventario', statusInventario: 'Manutenção' })}
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-slate-400 bg-slate-50/60 text-left transition-colors cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase text-slate-500">Manutenção</div>
                  <div className="text-lg font-extrabold text-slate-800 tabular-nums mt-0.5">
                    {equipResumoInicio.contadores.manutencao}
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Cobertura / Substituições Hoje (Liderança & PAAC) */}
          {(isPdcaLeadership || isPAAC) && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Substituições Hoje ({substituicoesHoje.length})
                </h2>
                <button
                  type="button"
                  onClick={() => navegarPara('substituicao-pei')}
                  className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  Gerenciar →
                </button>
              </div>
              {substituicoesHoje.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">Nenhuma substituição registrada hoje.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {substituicoesHoje.slice(0, 8).map((s, idx) => {
                    const pendente = substituicoesPendentesHoje.includes(s);
                    return (
                      <div key={s.id || idx} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-slate-900 truncate tabular-nums">
                            {s.periodoId || s.aulaNumero}ª · {s.turma} ({s.disciplina || 'Aula'})
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            Ausente: {s.professorAusente || s.professor || '—'}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            pendente ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {pendente ? 'A definir' : s.professorSubstituto}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Agenda Escolar PEI */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Agenda PEI ({eventosFuturos.length})
              </h2>
              <button
                type="button"
                onClick={() => navegarPara('agenda')}
                className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                Calendário →
              </button>
            </div>
            {eventosFuturos.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">Sem próximos eventos cadastrados.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {eventosFuturos.slice(0, 7).map((ev, idx) => (
                  <button
                    key={ev.id || idx}
                    type="button"
                    onClick={() => setModalEvento(ev)}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-start justify-between gap-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{ev.titulo}</p>
                      <p className="text-[11px] text-slate-500 truncate">{ev.categoria || ev.local || 'Evento PEI'}</p>
                    </div>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-600 shrink-0">
                      {ev.data ? String(ev.data).slice(5, 10).split('-').reverse().join('/') : 'Data'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Modais unificados */}
      <PaginaInicialModals
        activeRole={activeRole}
        modalRecado={modalRecado}
        setModalRecado={setModalRecado}
        onConfirmarCiencia={handleConfirmarCiencia}
        modalNovaTarefa={modalNovaTarefa}
        setModalNovaTarefa={setModalNovaTarefa}
        novaTarefaTitulo={novaTarefaTitulo}
        setNovaTarefaTitulo={setNovaTarefaTitulo}
        novaTarefaDesc={novaTarefaDesc}
        setNovaTarefaDesc={setNovaTarefaDesc}
        novaTarefaFreq={novaTarefaFreq}
        setNovaTarefaFreq={setNovaTarefaFreq}
        novaTarefaPrazo={novaTarefaPrazo}
        setNovaTarefaPrazo={setNovaTarefaPrazo}
        novaTarefaAtribuir={novaTarefaAtribuir}
        setNovaTarefaAtribuir={setNovaTarefaAtribuir}
        novaTarefaDiaSemana={novaTarefaDiaSemana}
        setNovaTarefaDiaSemana={setNovaTarefaDiaSemana}
        novaTarefaDiaMes={novaTarefaDiaMes}
        setNovaTarefaDiaMes={setNovaTarefaDiaMes}
        novaTarefaHorarioLimite={novaTarefaHorarioLimite}
        setNovaTarefaHorarioLimite={setNovaTarefaHorarioLimite}
        novaTarefaAntecedencia={novaTarefaAntecedencia}
        setNovaTarefaAntecedencia={setNovaTarefaAntecedencia}
        onSalvarNovaTarefa={handleSalvarNovaTarefa}
        modalAula={modalAula}
        setModalAula={setModalAula}
        modalEvento={modalEvento}
        setModalEvento={setModalEvento}
        modalAluno={modalAluno}
        setModalAluno={setModalAluno}
        getRealStudentFreq={getRealStudentFreq}
        getFaltasConsecutivas={getFaltasConsecutivas}
        modalOcorrencia={modalOcorrencia}
        setModalOcorrencia={setModalOcorrencia}
        onNavigate={(tab) => navegarPara(tab)}
      />
    </div>
  );
}

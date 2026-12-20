import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, setDoc, deleteDoc, doc, writeBatch } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { normalizarCargo, obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { obterAnoLetivoVigente, ehRegistroDoAnoVigente } from '../modules/anoLetivoHelper';
import {
  compactarArquivoFotoDossie,
  salvarFotoAlunoNoBanco,
  abrirModalCameraFotoDossie,
  validarFotoDossieDataUrl
} from '../modules/alunoFotoHelper';
import { showToast, obterRoleAtual } from '../modules/modernRuntimeBridge';
import { isAlunoAtivo } from '../utils';
import {
  AlunoDoc,
  AlunoEnriquecido,
  UltimoContatoInfo,
  isFlagSim,
  detectarSegmento,
  extrairBoletimConsolidado,
  extrairFreqAtualValida,
  obterTutorAno,
  obterClube,
  obterEletiva,
  obterProjetoVida,
  normalizarTelefoneWhatsApp,
  formatarDataBr,
  calcularDiasDesde,
  OPCOES_PROTAGONISMO,
  OPCOES_STATUS
} from './alunos/types';
import CentralBuscaAtivaModal from './alunos/CentralBuscaAtivaModal';
import { ModalAtribuicaoLote, ModalGestaoRapidaTag, CampoLote } from './alunos/GestaoLoteModals';
import AtrasosMassaModal from './AtrasosMassaModal';
import OcorrenciaColetivaModal from './OcorrenciaColetivaModal';
import TutoriaColetivaModal from './TutoriaColetivaModal';
import RelatorioPedagogicoIATab from './alunos/RelatorioPedagogicoIATab';
import { imprimirDossieCompleto } from './alunos/imprimirDossieCompleto';

interface PlanilhaDraft {
  turma: string;
  status: string;
  tutor: string;
  protagonismo: string;
  clube: string;
  eletiva: string;
  projetoVida: string;
  aee: boolean;
  recomposicao: boolean;
}

type FiltroPresencaType = 'TODOS' | 'REGULAR' | 'BUSCA_ATIVA' | 'FALTAS_CONSECUTIVAS' | 'ATRASOS' | 'SEM_INFO';

function calcularFaltasConsecutivasDaFrequencia(
  freqDocs: any[],
  anoVigente: number
): Map<string, number> {
  const mapa = new Map<string, { data: string; faltou: boolean }[]>();
  for (const reg of freqDocs) {
    if (!ehRegistroDoAnoVigente(reg, anoVigente)) continue;
    const dataStr = String(reg.data || reg.dataAula || reg.criadoEm || '').slice(0, 10);
    if (!dataStr) continue;

    // Formato por lista de faltas/presenças por turma
    const faltantes = Array.isArray(reg.faltas)
      ? reg.faltas
      : Array.isArray(reg.ausentes)
      ? reg.ausentes
      : null;
    const presentes = Array.isArray(reg.presentes) ? reg.presentes : null;

    if (faltantes || presentes) {
      if (faltantes) {
        for (const item of faltantes) {
          const ra = String(typeof item === 'object' ? item?.ra || '' : item || '').trim();
          if (!ra) continue;
          if (!mapa.has(ra)) mapa.set(ra, []);
          mapa.get(ra)!.push({ data: dataStr, faltou: true });
        }
      }
      if (presentes) {
        for (const item of presentes) {
          const ra = String(typeof item === 'object' ? item?.ra || '' : item || '').trim();
          if (!ra) continue;
          if (!mapa.has(ra)) mapa.set(ra, []);
          mapa.get(ra)!.push({ data: dataStr, faltou: false });
        }
      }
      continue;
    }

    // Formato por registro individual
    const ra = String(reg.ra || '').trim();
    if (ra) {
      const st = String(reg.status || reg.situacao || '').toLowerCase();
      const faltou = reg.presente === false || st.includes('falta') || st.includes('ausente');
      if (!mapa.has(ra)) mapa.set(ra, []);
      mapa.get(ra)!.push({ data: dataStr, faltou });
    }
  }

  const resultado = new Map<string, number>();
  mapa.forEach((eventos, ra) => {
    // Deduplica por dia (se presente em alguma aula do dia, considera presente)
    const porDia = new Map<string, boolean>();
    for (const ev of eventos) {
      const atual = porDia.get(ev.data);
      porDia.set(ev.data, atual === undefined ? ev.faltou : atual && ev.faltou);
    }
    const diasOrdenados = Array.from(porDia.entries()).sort((a, b) => b[0].localeCompare(a[0]));
    let seq = 0;
    for (const [, faltou] of diasOrdenados) {
      if (faltou) seq++;
      else break;
    }
    if (seq > 0) resultado.set(ra, seq);
  });

  return resultado;
}

export default function AlunosPage() {
  const anoVigente = obterAnoLetivoVigente();
  const [alunos, setAlunos] = useState<AlunoDoc[]>(() =>
    typeof window !== 'undefined' && Array.isArray((window as any).allStudentsData)
      ? (window as any).allStudentsData
      : []
  );
  const [ocorrencias, setOcorrencias] = useState<any[]>(() =>
    typeof window !== 'undefined' && Array.isArray((window as any).ocorrenciasTopLevel)
      ? (window as any).ocorrenciasTopLevel
      : []
  );
  const [buscaAtivaDocs, setBuscaAtivaDocs] = useState<any[]>([]);
  const [freqDiariaDocs, setFreqDiariaDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(() => alunos.length === 0);
  const [syncing, setSyncing] = useState(false);

  // Filtros principais & avançados
  const [busca, setBusca] = useState('');
  const [filtroPresenca, setFiltroPresenca] = useState<FiltroPresencaType>(() => {
    if (typeof window === 'undefined') return 'TODOS';
    const p = new URLSearchParams(window.location.search);
    if (window.location.pathname.includes('busca-ativa') || p.get('filtro') === 'busca-ativa') return 'BUSCA_ATIVA';
    return 'TODOS';
  });
  const [segmentoFiltro, setSegmentoFiltro] = useState('');
  const [turmaFiltro, setTurmaFiltro] = useState('');
  const [statusFiltro, setStatusFiltro] = useState<'ATIVO' | 'TODOS'>('ATIVO');
  const [tutorFiltro, setTutorFiltro] = useState('');
  const [protagonismoFiltro, setProtagonismoFiltro] = useState('');
  const [clubeFiltro, setClubeFiltro] = useState('');
  const [eletivaFiltro, setEletivaFiltro] = useState('');
  const [pvFiltro, setPvFiltro] = useState('');
  const [tagEspecialFiltro, setTagEspecialFiltro] = useState<'' | 'AEE' | 'RECOMPOSICAO' | 'SEM_TUTOR'>('');
  const [ordenacao, setOrdenacao] = useState<'nome-asc' | 'freq-asc' | 'atrasos-desc' | 'turma-asc' | 'sla-desc'>('nome-asc');
  const [mostrarFiltrosAvancados, setMostrarFiltrosAvancados] = useState(false);
  const [pagina, setPagina] = useState(1);
  const POR_PAGINA = 40;

  // Modo Planilha (Edição inline em lote)
  const [modoPlanilha, setModoPlanilha] = useState(false);
  const [planilhaEdits, setPlanilhaEdits] = useState<Record<string, PlanilhaDraft>>({});
  const [salvandoPlanilha, setSalvandoPlanilha] = useState(false);

  // Seleção & Modais Operacionais
  const [selectedRas, setSelectedRas] = useState<Set<string>>(() => new Set());
  const [modalLoteAberto, setModalLoteAberto] = useState(false);
  const [modalTagMode, setModalTagMode] = useState<'aee' | 'recomposicao' | null>(null);
  const [centralBaAberta, setCentralBaAberta] = useState(false);
  const [modalAtrasosMassa, setModalAtrasosMassa] = useState(false);
  const [modalOcorrenciaColetiva, setModalOcorrenciaColetiva] = useState(false);
  const [modalTutoriaColetiva, setModalTutoriaColetiva] = useState(false);

  // Dossiê Modal
  const [dossieAluno, setDossieAluno] = useState<AlunoDoc | null>(null);
  const [dossieAba, setDossieAba] = useState<'cadastro' | 'ocorrencias' | 'tutorias' | 'busca-ativa' | 'boletim' | 'relatorio-ia'>('cadastro');
  const [dossieHistoricoAnos, setDossieHistoricoAnos] = useState(false);
  const [dossieHistOc, setDossieHistOc] = useState<any[]>([]);
  const [dossieHistBa, setDossieHistBa] = useState<any[]>([]);
  const [carregandoHistDossie, setCarregandoHistDossie] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [salvandoDossie, setSalvandoDossie] = useState(false);
  const fotoInputRef = useRef<HTMLInputElement | null>(null);

  // Novo contato Busca Ativa dentro do Dossiê
  const [baMeio, setBaMeio] = useState('WhatsApp');
  const [baResumo, setBaResumo] = useState('');
  const [baStatus, setBaStatus] = useState('Em Acompanhamento');
  const [salvandoBa, setSalvandoBa] = useState(false);

  // Nova ocorrência rápida dentro do Dossiê
  const [ocTipo, setOcTipo] = useState('Ocorrência Disciplinar');
  const [ocDesc, setOcDesc] = useState('');
  const [ocEnc, setOcEnc] = useState('');
  const [ocNotificarGestao, setOcNotificarGestao] = useState(false);
  const [salvandoOc, setSalvandoOc] = useState(false);

  // Nova tutoria rápida dentro do Dossiê
  const [tutTema, setTutTema] = useState('');
  const [tutDesc, setTutDesc] = useState('');
  const [tutEnc, setTutEnc] = useState('');
  const [tutNotificarGestao, setTutNotificarGestao] = useState(false);
  const [salvandoTut, setSalvandoTut] = useState(false);

  // Modal Novo Aluno
  const [modalNovoAluno, setModalNovoAluno] = useState(false);
  const [novoAluno, setNovoAluno] = useState({
    ra: '',
    nome: '',
    turma: '',
    segmento: 'ENSINO MÉDIO',
    responsavel: '',
    telefone: '',
    tutor: '',
    situacao: 'ATIVO'
  });
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  const roleNorm = normalizarCargo(obterRoleAtual());
  const isReadOnly = roleNorm === 'SUPERVISOR_ENSINO';
  const isProfessor = ['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(roleNorm);
  const isGestao = !isReadOnly && ['DIRETOR', 'VICE_DIRETOR', 'CGPG'].includes(roleNorm);
  const podeEditar = !isReadOnly && !isProfessor;
  const podeSubirFoto = !isReadOnly;
  const podeVerRelatorioPedagogico = !isProfessor;
  const podeApagarDossie = isGestao;
  const podeEditarQualquerDossie = isGestao;
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  // Confirmação inline de exclusão no Dossiê (exclusivo Gestão: Direção, Vice e CGPG)
  const [confirmExclusao, setConfirmExclusao] = useState<{
    titulo: string;
    descricao: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [excluindoItem, setExcluindoItem] = useState(false);

  // Modais de edição direta de registros no Dossiê (exclusivo Gestão: Direção, Vice e CGPG)
  const [editOcState, setEditOcState] = useState<{
    id: string;
    ehTutoria: boolean;
    tipo: string;
    tema: string;
    gravidade: string;
    data: string;
    horario: string;
    descricao: string;
    encaminhamento: string;
    notificarGestao: boolean;
  } | null>(null);
  const [salvandoEditOc, setSalvandoEditOc] = useState(false);

  const [editBaState, setEditBaState] = useState<{
    id: string;
    meio: string;
    status: string;
    data: string;
    resumo: string;
  } | null>(null);
  const [salvandoEditBa, setSalvandoEditBa] = useState(false);

  const [editNotaState, setEditNotaState] = useState<{
    disciplina: string;
    b1: string;
    b2: string;
    b3: string;
    b4: string;
    final: string;
  } | null>(null);
  const [salvandoEditNota, setSalvandoEditNota] = useState(false);

  const carregarDados = useCallback(async (force = false) => {
    if (force) setSyncing(true);
    try {
      const [snapAl, snapOc, snapBa, snapFreq] = await Promise.all([
        getDocs(collection(db, 'alunos')),
        getDocs(collection(db, 'ocorrencias')),
        getDocs(collection(db, 'busca_ativa')).catch(() => null),
        getDocs(collection(db, 'frequencia_diaria')).catch(() => null)
      ]);

      const listaAl: AlunoDoc[] = [];
      snapAl.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        listaAl.push({ ...data, id: d.id || data.ra, ra: String(data.ra || d.id || '').trim() });
      });
      setAlunos(listaAl);
      if (typeof window !== 'undefined') (window as any).allStudentsData = listaAl;

      const listaOc: any[] = [];
      snapOc.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        listaOc.push({ ...data, id: d.id || data.id });
      });
      setOcorrencias(listaOc);
      if (typeof window !== 'undefined') (window as any).ocorrenciasTopLevel = listaOc;

      if (snapBa) {
        const listaBa: any[] = [];
        snapBa.forEach((d: any) => {
          const data = typeof d.data === 'function' ? d.data() : d;
          listaBa.push({ ...data, id: d.id || data.id });
        });
        setBuscaAtivaDocs(listaBa);
      }

      if (snapFreq) {
        const listaFreq: any[] = [];
        snapFreq.forEach((d: any) => {
          const data = typeof d.data === 'function' ? d.data() : d;
          listaFreq.push({ ...data, id: d.id || data.id });
        });
        setFreqDiariaDocs(listaFreq);
      }

      if (force) showToast('Base de estudantes e Busca Ativa sincronizada!', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao carregar estudantes.', 'error');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    carregarDados(false);
  }, [carregarDados]);

  const abrirDossie = useCallback((al: AlunoDoc, abaInicial: 'cadastro' | 'ocorrencias' | 'busca-ativa' | 'boletim' = 'cadastro') => {
    setDossieAluno(al);
    setDossieAba(abaInicial);
    setDossieHistoricoAnos(false);
    setDossieHistOc([]);
    setDossieHistBa([]);
    setEditForm({
      nome: al.nome || '',
      turma: al.turma || '',
      segmento: detectarSegmento(al.turma, al.segmento),
      situacao: al.situacao || al.status || 'ATIVO',
      dataNascimento: al.dataNascimento || '',
      responsavel: al.responsavel || '',
      telefone: al.telefone || '',
      telefone2: al.telefone2 || '',
      endereco: al.endereco || '',
      tutor: obterTutorAno(al, anoVigente),
      protagonismo: al.protagonismo || '',
      projetoVida: obterProjetoVida(al),
      eletiva: obterEletiva(al),
      clubeJuvenil: obterClube(al),
      aee: isFlagSim(al.aee),
      recomposicao: isFlagSim(al.recomposicao),
      observacoes: al.observacoes || ''
    });
  }, [anoVigente]);

  // Abre dossiê automaticamente quando há ?ficha=RA ou ativa filtro Busca Ativa via URL
  useEffect(() => {
    if (typeof window === 'undefined' || alunos.length === 0) return;
    const syncUrlParams = () => {
      const params = new URLSearchParams(window.location.search);
      if (window.location.pathname.includes('busca-ativa') || params.get('filtro') === 'busca-ativa') {
        setFiltroPresenca('BUSCA_ATIVA');
      }
      const fichaRa = params.get('ficha');
      if (fichaRa) {
        const clean = fichaRa.replace(/\D/g, '');
        const found = alunos.find(
          (a) => String(a.ra || '').trim() === fichaRa.trim() || String(a.ra || '').replace(/\D/g, '') === clean
        );
        if (found) abrirDossie(found);
      }
    };
    syncUrlParams();
    window.addEventListener('taborrolechange', syncUrlParams);
    window.addEventListener('popstate', syncUrlParams);
    return () => {
      window.removeEventListener('taborrolechange', syncUrlParams);
      window.removeEventListener('popstate', syncUrlParams);
    };
  }, [alunos, abrirDossie]);

  // Índices operacionais do ano vigente (zero contaminação de anos encerrados)
  const indicesAno = useMemo(() => {
    const atrasosPorRa = new Map<string, number>();
    const ocorrenciasPorRa = new Map<string, number>();
    for (const o of ocorrencias) {
      if (!ehRegistroDoAnoVigente(o, anoVigente)) continue;
      const ra = String(o.ra || '').trim();
      if (!ra) continue;
      ocorrenciasPorRa.set(ra, (ocorrenciasPorRa.get(ra) || 0) + 1);
      const txt = `${o.tipo || ''} ${o.categoria || ''}`.toLowerCase();
      if (o.isAtraso || txt.includes('atraso')) {
        atrasosPorRa.set(ra, (atrasosPorRa.get(ra) || 0) + 1);
      }
    }

    const baAtivoPorRa = new Set<string>();
    const ultimoContatoPorRa = new Map<string, UltimoContatoInfo>();

    for (const b of buscaAtivaDocs) {
      if (!ehRegistroDoAnoVigente(b, anoVigente)) continue;
      const ra = String(b.ra || '').trim();
      if (!ra) continue;

      const stLower = String(b.status || '').toLowerCase();
      if (stLower !== 'resolvido' && stLower !== 'encerrado') {
        baAtivoPorRa.add(ra);
      }

      const dataIso = String(b.data || b.criadoEm || '').trim();
      const atual = ultimoContatoPorRa.get(ra);
      const tsNovo = new Date(dataIso || 0).getTime();
      const tsAtual = atual ? new Date(atual.dataIso || 0).getTime() : -1;
      if (tsNovo >= tsAtual) {
        ultimoContatoPorRa.set(ra, {
          dataIso,
          dataLabel: formatarDataBr(dataIso),
          diasAtras: calcularDiasDesde(dataIso),
          meio: String(b.meio || 'Contato'),
          status: String(b.status || 'Em Acompanhamento'),
          resumo: String(b.resumo || b.observacao || ''),
          responsavel: String(b.responsavelRegistro || b.autor || 'Equipe')
        });
      }
    }

    const faltasConsecPorRa = calcularFaltasConsecutivasDaFrequencia(freqDiariaDocs, anoVigente);

    return { atrasosPorRa, ocorrenciasPorRa, baAtivoPorRa, ultimoContatoPorRa, faltasConsecPorRa };
  }, [ocorrencias, buscaAtivaDocs, freqDiariaDocs, anoVigente]);

  const enriquecidos: AlunoEnriquecido[] = useMemo(() => {
    return alunos.map((al) => {
      const ra = String(al.ra || '').trim();
      const freq = extrairFreqAtualValida(al, anoVigente);
      const atrasos = indicesAno.atrasosPorRa.get(ra) || 0;
      const totalOc = indicesAno.ocorrenciasPorRa.get(ra) || 0;

      // Faltas consecutivas somente do ano vigente
      const anoFreq = Number(al.frequenciaAnoLetivo || al.anoFrequencia || 0);
      const faltasDocAno =
        !anoFreq || anoFreq >= anoVigente
          ? Number(al.faltasConsecutivas ?? al.faltas_consecutivas ?? al.dias_seguidos_faltando ?? 0)
          : 0;
      const faltasConsec = Math.max(
        indicesAno.faltasConsecPorRa.get(ra) || 0,
        Number.isFinite(faltasDocAno) ? faltasDocAno : 0
      );

      const baExpl = Boolean(al.emBuscaAtiva) && Number(al.buscaAtivaAnoLetivo || 0) >= anoVigente;
      const emBa = (freq !== null && freq < 75) || faltasConsec >= 3 || baExpl || indicesAno.baAtivoPorRa.has(ra);
      const emAlerta = emBa || atrasos >= 3;

      let ultimoContato = indicesAno.ultimoContatoPorRa.get(ra) || null;
      if (!ultimoContato && (al.ultimo_contato_ba || al.ultimoContatoBa) && Number(al.buscaAtivaAnoLetivo || 0) >= anoVigente) {
        const dtIso = String(al.ultimo_contato_ba || al.ultimoContatoBa);
        ultimoContato = {
          dataIso: dtIso,
          dataLabel: formatarDataBr(dtIso),
          diasAtras: calcularDiasDesde(dtIso),
          meio: 'Contato',
          status: String(al.buscaAtivaStatus || al.busca_ativa_status || 'Em Acompanhamento'),
          resumo: '',
          responsavel: 'Equipe'
        };
      }

      const slaVencido = emAlerta && (!ultimoContato || ultimoContato.diasAtras >= 7);

      const motivos: string[] = [];
      if (freq !== null && freq < 75) motivos.push(`Frequência ${freq.toFixed(1).replace('.0', '')}%`);
      if (faltasConsec >= 3) motivos.push(`${faltasConsec} faltas consecutivas`);
      if (atrasos >= 3) motivos.push(`${atrasos} atrasos no ano`);
      if (baExpl || indicesAno.baAtivoPorRa.has(ra)) {
        const st = al.buscaAtivaStatus || al.busca_ativa_status || 'Em Busca Ativa';
        if (!motivos.length) motivos.push(st);
      }

      let prioridade: 'CRITICO' | 'ALTO' | 'ATENCAO' | 'NORMAL' = 'NORMAL';
      if ((freq !== null && freq < 65) || faltasConsec >= 5 || (emBa && !ultimoContato)) {
        prioridade = 'CRITICO';
      } else if (emBa || slaVencido) {
        prioridade = 'ALTO';
      } else if (atrasos >= 3) {
        prioridade = 'ATENCAO';
      }

      return {
        ...al,
        _freq: freq,
        _faltasConsec: faltasConsec,
        _atrasos: atrasos,
        _totalOc: totalOc,
        _emBa: emBa,
        _emAlerta: emAlerta,
        _prioridade: prioridade,
        _motivosAlerta: motivos,
        _ultimoContato: ultimoContato,
        _slaVencido: slaVencido,
        _ativo: isAlunoAtivo(al),
        _segmento: detectarSegmento(al.turma, al.segmento),
        _tutorAtual: obterTutorAno(al, anoVigente),
        _clubeAtual: obterClube(al),
        _eletivaAtual: obterEletiva(al),
        _pvAtual: obterProjetoVida(al),
        _aee: isFlagSim(al.aee),
        _recomposicao: isFlagSim(al.recomposicao)
      };
    });
  }, [alunos, indicesAno, anoVigente]);

  // Listas de valores únicos para filtros e autocomplete
  const listasUnicas = useMemo(() => {
    const turmas = new Set<string>();
    const tutores = new Set<string>();
    const clubes = new Set<string>();
    const eletivas = new Set<string>();
    const pvs = new Set<string>();
    for (const a of enriquecidos) {
      if (a.turma) turmas.add(String(a.turma).trim());
      if (a._tutorAtual) tutores.add(a._tutorAtual);
      if (a._clubeAtual) clubes.add(a._clubeAtual);
      if (a._eletivaAtual) eletivas.add(a._eletivaAtual);
      if (a._pvAtual) pvs.add(a._pvAtual);
    }
    return {
      turmas: Array.from(turmas).sort(),
      tutores: Array.from(tutores).sort(),
      clubes: Array.from(clubes).sort(),
      eletivas: Array.from(eletivas).sort(),
      pvs: Array.from(pvs).sort()
    };
  }, [enriquecidos]);

  const contadores = useMemo(() => {
    const base = statusFiltro === 'ATIVO' ? enriquecidos.filter((a) => a._ativo) : enriquecidos;
    let regular = 0;
    let ba = 0;
    let faltasConsec = 0;
    let atrasos = 0;
    let semInfo = 0;
    let alertasCentral = 0;
    let totalAee = 0;
    let totalRecomp = 0;

    for (const a of base) {
      if (a._emBa) ba++;
      else if (a._freq === null) semInfo++;
      else regular++;
      if (a._faltasConsec >= 3) faltasConsec++;
      if (a._atrasos > 0) atrasos++;
      if (a._emAlerta) alertasCentral++;
      if (a._aee) totalAee++;
      if (a._recomposicao) totalRecomp++;
    }
    return {
      todos: base.length,
      regular,
      ba,
      faltasConsec,
      atrasos,
      semInfo,
      alertasCentral,
      totalAee,
      totalRecomp
    };
  }, [enriquecidos, statusFiltro]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const list = enriquecidos.filter((a) => {
      if (statusFiltro === 'ATIVO' && !a._ativo) return false;
      if (segmentoFiltro && a._segmento !== segmentoFiltro) return false;
      if (turmaFiltro && String(a.turma || '').trim() !== turmaFiltro) return false;
      if (tutorFiltro && a._tutorAtual !== tutorFiltro) return false;
      if (protagonismoFiltro && String(a.protagonismo || '').trim() !== protagonismoFiltro) return false;
      if (clubeFiltro && a._clubeAtual !== clubeFiltro) return false;
      if (eletivaFiltro && a._eletivaAtual !== eletivaFiltro) return false;
      if (pvFiltro && a._pvAtual !== pvFiltro) return false;

      if (tagEspecialFiltro === 'AEE' && !a._aee) return false;
      if (tagEspecialFiltro === 'RECOMPOSICAO' && !a._recomposicao) return false;
      if (tagEspecialFiltro === 'SEM_TUTOR' && a._tutorAtual) return false;

      if (filtroPresenca === 'REGULAR' && (a._freq === null || a._freq < 75 || a._emBa)) return false;
      if (filtroPresenca === 'BUSCA_ATIVA' && !a._emBa) return false;
      if (filtroPresenca === 'FALTAS_CONSECUTIVAS' && a._faltasConsec < 3) return false;
      if (filtroPresenca === 'ATRASOS' && a._atrasos === 0) return false;
      if (filtroPresenca === 'SEM_INFO' && a._freq !== null) return false;

      if (q) {
        const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''} ${a._tutorAtual} ${a._clubeAtual} ${a._eletivaAtual}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (ordenacao === 'freq-asc') {
        const fa = a._freq === null ? 999 : a._freq;
        const fb = b._freq === null ? 999 : b._freq;
        return fa - fb || String(a.nome || '').localeCompare(String(b.nome || ''));
      }
      if (ordenacao === 'atrasos-desc') {
        return b._atrasos - a._atrasos || String(a.nome || '').localeCompare(String(b.nome || ''));
      }
      if (ordenacao === 'turma-asc') {
        return String(a.turma || '').localeCompare(String(b.turma || '')) || String(a.nome || '').localeCompare(String(b.nome || ''));
      }
      if (ordenacao === 'sla-desc') {
        const sa = a._emAlerta ? (a._ultimoContato ? a._ultimoContato.diasAtras : 9999) : -1;
        const sb = b._emAlerta ? (b._ultimoContato ? b._ultimoContato.diasAtras : 9999) : -1;
        return sb - sa || String(a.nome || '').localeCompare(String(b.nome || ''));
      }
      return String(a.nome || '').localeCompare(String(b.nome || ''));
    });

    return list;
  }, [
    enriquecidos,
    statusFiltro,
    segmentoFiltro,
    turmaFiltro,
    tutorFiltro,
    protagonismoFiltro,
    clubeFiltro,
    eletivaFiltro,
    pvFiltro,
    tagEspecialFiltro,
    filtroPresenca,
    busca,
    ordenacao
  ]);

  useEffect(() => {
    setPagina(1);
  }, [
    statusFiltro,
    segmentoFiltro,
    turmaFiltro,
    tutorFiltro,
    protagonismoFiltro,
    clubeFiltro,
    eletivaFiltro,
    pvFiltro,
    tagEspecialFiltro,
    filtroPresenca,
    busca,
    ordenacao
  ]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = useMemo(() => {
    const ini = (pagina - 1) * POR_PAGINA;
    return filtrados.slice(ini, ini + POR_PAGINA);
  }, [filtrados, pagina]);

  // Seleção em lote
  const selecionadosLista = useMemo(() => {
    if (selectedRas.size === 0) return [];
    return enriquecidos.filter((a) => selectedRas.has(a.ra));
  }, [enriquecidos, selectedRas]);

  const todosVisiveisSelecionados =
    visiveis.length > 0 && visiveis.every((a) => selectedRas.has(a.ra));

  const toggleSelecionarUm = (ra: string) => {
    setSelectedRas((prev) => {
      const next = new Set(prev);
      if (next.has(ra)) next.delete(ra);
      else next.add(ra);
      return next;
    });
  };

  const toggleSelecionarPagina = () => {
    setSelectedRas((prev) => {
      const next = new Set(prev);
      if (todosVisiveisSelecionados) {
        visiveis.forEach((a) => next.delete(a.ra));
      } else {
        visiveis.forEach((a) => next.add(a.ra));
      }
      return next;
    });
  };

  const selecionarTodosFiltrados = () => {
    setSelectedRas(new Set(filtrados.map((a) => a.ra)));
  };

  // Helper de rascunho no Modo Planilha
  const obterDraftLinha = (al: AlunoEnriquecido): PlanilhaDraft => {
    if (planilhaEdits[al.ra]) return planilhaEdits[al.ra];
    return {
      turma: String(al.turma || ''),
      status: String(al.situacao || al.status || 'ATIVO').toUpperCase(),
      tutor: al._tutorAtual,
      protagonismo: String(al.protagonismo || ''),
      clube: al._clubeAtual,
      eletiva: al._eletivaAtual,
      projetoVida: al._pvAtual,
      aee: al._aee,
      recomposicao: al._recomposicao
    };
  };

  const atualizarCampoPlanilha = <K extends keyof PlanilhaDraft>(
    al: AlunoEnriquecido,
    campo: K,
    valor: PlanilhaDraft[K]
  ) => {
    setPlanilhaEdits((prev) => {
      const base = prev[al.ra] || {
        turma: String(al.turma || ''),
        status: String(al.situacao || al.status || 'ATIVO').toUpperCase(),
        tutor: al._tutorAtual,
        protagonismo: String(al.protagonismo || ''),
        clube: al._clubeAtual,
        eletiva: al._eletivaAtual,
        projetoVida: al._pvAtual,
        aee: al._aee,
        recomposicao: al._recomposicao
      };
      return {
        ...prev,
        [al.ra]: { ...base, [campo]: valor }
      };
    });
  };

  const qtdAlteradosPlanilha = Object.keys(planilhaEdits).length;

  const salvarPlanilhaEmLote = async () => {
    const entradas = Object.entries(planilhaEdits);
    if (entradas.length === 0) {
      setModoPlanilha(false);
      return;
    }
    setSalvandoPlanilha(true);
    try {
      const mapaAlunos = new Map(alunos.map((a) => [a.ra, a]));
      const updatesLocais = new Map<string, Record<string, any>>();
      const agora = new Date().toISOString();

      // Divide em lotes seguros de até 400 operações
      for (let i = 0; i < entradas.length; i += 400) {
        const chunk = entradas.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const [ra, draft] of chunk) {
          const orig = mapaAlunos.get(ra);
          if (!orig) continue;
          const turmaClean = draft.turma.trim().toUpperCase();
          const seg = detectarSegmento(turmaClean, orig.segmento);
          const tutorClean = draft.tutor.trim();
          const clubeClean = draft.clube.trim();
          const eletivaClean = draft.eletiva.trim();
          const pvClean = draft.projetoVida.trim();

          // REGRA CRÍTICA: Nunca incluir id ou _id
          const payload: Record<string, any> = {
            turma: turmaClean,
            segmento: seg,
            status: draft.status,
            situacao: draft.status,
            tutor: tutorClean,
            [`tutor_${anoVigente}`]: tutorClean,
            protagonismo: draft.protagonismo,
            clube: clubeClean,
            clubeJuvenil: clubeClean,
            eletiva: eletivaClean,
            eletivas: eletivaClean,
            projetoVida: pvClean,
            projeto_vida: pvClean,
            projetoDeVida: pvClean,
            pv: pvClean,
            aee: Boolean(draft.aee),
            isAee: Boolean(draft.aee),
            publicoAlvoAee: Boolean(draft.aee),
            aee_ativo: Boolean(draft.aee),
            recomposicao: Boolean(draft.recomposicao),
            atualizadoEm: agora
          };

          batch.update(doc(db, 'alunos', orig.id || orig.ra), payload);
          updatesLocais.set(ra, payload);
        }
        await batch.commit();
      }

      setAlunos((prev) =>
        prev.map((a) => {
          const upd = updatesLocais.get(a.ra);
          return upd ? { ...a, ...upd } : a;
        })
      );
      setPlanilhaEdits({});
      setModoPlanilha(false);
      showToast(`${updatesLocais.size} estudante(s) atualizado(s) em lote no Modo Planilha!`, 'success', 3000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar alterações do Modo Planilha.', 'error');
    } finally {
      setSalvandoPlanilha(false);
    }
  };

  // Aplicar atribuição em massa (Modal Lote)
  const aplicarAtribuicaoLote = async (campo: CampoLote, valor: string) => {
    const alvos = selecionadosLista;
    if (alvos.length === 0) return;
    const agora = new Date().toISOString();

    // Monta payload sem id ou _id
    const montarPayload = (): Record<string, any> => {
      if (campo === 'tutor') return { tutor: valor, [`tutor_${anoVigente}`]: valor, atualizadoEm: agora };
      if (campo === 'eletiva') return { eletiva: valor, eletivas: valor, atualizadoEm: agora };
      if (campo === 'clube') return { clube: valor, clubeJuvenil: valor, atualizadoEm: agora };
      if (campo === 'projetoVida') {
        return { projetoVida: valor, projeto_vida: valor, projetoDeVida: valor, pv: valor, atualizadoEm: agora };
      }
      if (campo === 'protagonismo') return { protagonismo: valor, atualizadoEm: agora };
      if (campo === 'status') return { status: valor, situacao: valor, atualizadoEm: agora };
      if (campo === 'aee') {
        const flag = valor === 'SIM';
        return { aee: flag, isAee: flag, publicoAlvoAee: flag, aee_ativo: flag, atualizadoEm: agora };
      }
      return { recomposicao: valor === 'SIM', atualizadoEm: agora };
    };

    const payload = montarPayload();
    const rasSet = new Set(alvos.map((a) => a.ra));

    for (let i = 0; i < alvos.length; i += 400) {
      const chunk = alvos.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const al of chunk) {
        batch.update(doc(db, 'alunos', al.id || al.ra), payload);
      }
      await batch.commit();
    }

    setAlunos((prev) => prev.map((a) => (rasSet.has(a.ra) ? { ...a, ...payload } : a)));
    setSelectedRas(new Set());
    showToast(`Atribuição em lote aplicada a ${alvos.length} estudante(s)!`, 'success', 3000);
  };

  // Gestão Rápida AEE / Recomposição (1 clique)
  const alternarTagRapida = async (
    al: AlunoEnriquecido,
    mode: 'aee' | 'recomposicao',
    novoValor: boolean
  ) => {
    const agora = new Date().toISOString();
    const payload =
      mode === 'aee'
        ? { aee: novoValor, isAee: novoValor, publicoAlvoAee: novoValor, aee_ativo: novoValor, atualizadoEm: agora }
        : { recomposicao: novoValor, atualizadoEm: agora };

    await updateDoc(doc(db, 'alunos', al.id || al.ra), payload);
    setAlunos((prev) => prev.map((a) => (a.ra === al.ra ? { ...a, ...payload } : a)));
    showToast(
      `${al.nome.split(' ')[0]} ${novoValor ? 'marcado(a)' : 'removido(a)'} em ${mode === 'aee' ? 'AEE' : 'Recomposição'}!`,
      'success',
      1800
    );
  };

  const limparTodosTagRapida = async (mode: 'aee' | 'recomposicao') => {
    const marcados = enriquecidos.filter((a) => (mode === 'aee' ? a._aee : a._recomposicao));
    if (marcados.length === 0) return;
    const agora = new Date().toISOString();
    const payload =
      mode === 'aee'
        ? { aee: false, isAee: false, publicoAlvoAee: false, aee_ativo: false, atualizadoEm: agora }
        : { recomposicao: false, atualizadoEm: agora };

    for (let i = 0; i < marcados.length; i += 400) {
      const chunk = marcados.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const al of chunk) {
        batch.update(doc(db, 'alunos', al.id || al.ra), payload);
      }
      await batch.commit();
    }
    const rasSet = new Set(marcados.map((a) => a.ra));
    setAlunos((prev) => prev.map((a) => (rasSet.has(a.ra) ? { ...a, ...payload } : a)));
    showToast(
      `${marcados.length} estudante(s) desmarcado(s) de ${mode === 'aee' ? 'AEE' : 'Recomposição'}!`,
      'success',
      2500
    );
  };

  // Registrar contato rápido (usado tanto na Central de Busca Ativa quanto no Dossiê)
  const registrarContatoParaAluno = async (
    alvo: AlunoDoc,
    meioContato: string,
    statusContato: string,
    resumoContato: string
  ) => {
    const hojeIso = new Date().toISOString();
    // REGRA CRÍTICA: Nunca incluir id ou _id
    const payload = {
      ra: alvo.ra,
      alunoNome: alvo.nome,
      turma: alvo.turma || '',
      meio: meioContato,
      resumo: resumoContato,
      status: statusContato,
      responsavelRegistro: usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar',
      data: hojeIso.slice(0, 10),
      criadoEm: hojeIso,
      anoLetivoRegistro: anoVigente
    };
    const ref = await addDoc(collection(db, 'busca_ativa'), payload);
    setBuscaAtivaDocs((prev) => [{ id: ref.id, ...payload }, ...prev]);

    const emBa = statusContato !== 'Resolvido' && statusContato !== 'Encerrado';
    const alunoUpdate = {
      emBuscaAtiva: emBa,
      buscaAtivaStatus: statusContato,
      busca_ativa_status: statusContato,
      buscaAtivaAnoLetivo: anoVigente,
      ultimo_contato_ba: hojeIso,
      ultimoContatoBa: hojeIso
    };
    await updateDoc(doc(db, 'alunos', alvo.id || alvo.ra), alunoUpdate);
    setAlunos((prev) => prev.map((a) => (a.ra === alvo.ra ? { ...a, ...alunoUpdate } : a)));
    if (dossieAluno && dossieAluno.ra === alvo.ra) {
      setDossieAluno((prev) => (prev ? { ...prev, ...alunoUpdate } : null));
    }
    showToast(`Contato de Busca Ativa registrado para ${alvo.nome.split(' ')[0]}!`, 'success', 2400);
  };

  const exportarCSV = () => {
    const header = [
      'RA',
      'Nome',
      'Turma',
      'Segmento',
      'Situacao',
      'Tutor',
      'Protagonismo',
      'Clube',
      'Eletiva',
      'ProjetoDeVida',
      'AEE',
      'Recomposicao',
      'Frequencia',
      'FaltasConsecutivas',
      'Atrasos',
      'Ocorrencias',
      'UltimoContatoBA'
    ];
    const rows = filtrados.map((a) => [
      a.ra,
      `"${String(a.nome || '').replace(/"/g, '""')}"`,
      a.turma || '',
      a._segmento,
      a.situacao || a.status || 'ATIVO',
      `"${a._tutorAtual.replace(/"/g, '""')}"`,
      `"${String(a.protagonismo || '').replace(/"/g, '""')}"`,
      `"${a._clubeAtual.replace(/"/g, '""')}"`,
      `"${a._eletivaAtual.replace(/"/g, '""')}"`,
      `"${a._pvAtual.replace(/"/g, '""')}"`,
      a._aee ? 'SIM' : 'NAO',
      a._recomposicao ? 'SIM' : 'NAO',
      a._freq === null ? 'Sem informacao' : `${a._freq}%`,
      a._faltasConsec,
      a._atrasos,
      a._totalOc,
      a._ultimoContato ? a._ultimoContato.dataLabel : 'Sem contato'
    ]);
    const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `alunos_clovis_${anoVigente}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`CSV exportado com ${filtrados.length} estudantes!`, 'success', 2200);
  };

  const salvarCadastroDossie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossieAluno) return;
    setSalvandoDossie(true);
    try {
      const tutorClean = String(editForm.tutor || '').trim();
      const clubeClean = String(editForm.clubeJuvenil || '').trim();
      const eletivaClean = String(editForm.eletiva || '').trim();
      const pvClean = String(editForm.projetoVida || '').trim();
      const aeeBool = Boolean(editForm.aee);

      // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
      const payload: Record<string, any> = {
        nome: String(editForm.nome || '').trim(),
        turma: String(editForm.turma || '').trim().toUpperCase(),
        segmento: editForm.segmento,
        situacao: editForm.situacao,
        status: editForm.situacao,
        dataNascimento: editForm.dataNascimento,
        responsavel: editForm.responsavel,
        telefone: editForm.telefone,
        telefone2: editForm.telefone2,
        endereco: editForm.endereco,
        tutor: tutorClean,
        [`tutor_${anoVigente}`]: tutorClean,
        protagonismo: editForm.protagonismo || '',
        projetoVida: pvClean,
        projeto_vida: pvClean,
        projetoDeVida: pvClean,
        pv: pvClean,
        eletiva: eletivaClean,
        eletivas: eletivaClean,
        clube: clubeClean,
        clubeJuvenil: clubeClean,
        aee: aeeBool,
        isAee: aeeBool,
        publicoAlvoAee: aeeBool,
        aee_ativo: aeeBool,
        recomposicao: Boolean(editForm.recomposicao),
        observacoes: editForm.observacoes,
        atualizadoEm: new Date().toISOString()
      };
      const docId = dossieAluno.id || dossieAluno.ra;
      await updateDoc(doc(db, 'alunos', docId), payload);
      setAlunos((prev) => prev.map((a) => (a.ra === dossieAluno.ra ? { ...a, ...payload } : a)));
      setDossieAluno((prev) => (prev ? { ...prev, ...payload } : null));
      showToast('Dossiê do estudante salvo com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar dossiê.', 'error');
    } finally {
      setSalvandoDossie(false);
    }
  };

  const handleUploadFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !dossieAluno) return;
    try {
      const compactada = await compactarArquivoFotoDossie(file);
      const res = await salvarFotoAlunoNoBanco(dossieAluno.ra, compactada.dataUrl);
      setAlunos((prev) => prev.map((a) => (a.ra === dossieAluno.ra ? { ...a, foto: res.foto } : a)));
      setDossieAluno((prev) => (prev ? { ...prev, foto: res.foto } : null));
      showToast(`Foto salva (${compactada.kbText})!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar foto.', 'error');
    } finally {
      if (fotoInputRef.current) fotoInputRef.current.value = '';
    }
  };

  const handleAbrirCamera = () => {
    if (!dossieAluno) return;
    abrirModalCameraFotoDossie({
      nomeAluno: dossieAluno.nome,
      onCaptured: async (res) => {
        const salvo = await salvarFotoAlunoNoBanco(dossieAluno.ra, res.dataUrl);
        setAlunos((prev) => prev.map((a) => (a.ra === dossieAluno.ra ? { ...a, foto: salvo.foto } : a)));
        setDossieAluno((prev) => (prev ? { ...prev, foto: salvo.foto } : null));
        showToast(`Foto capturada e salva (${res.kbText})!`, 'success');
      },
      onFallbackFileRequest: () => fotoInputRef.current?.click()
    });
  };

  const registrarContatoBuscaAtiva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossieAluno || !baResumo.trim()) return;
    setSalvandoBa(true);
    try {
      await registrarContatoParaAluno(dossieAluno, baMeio, baStatus, baResumo.trim());
      setBaResumo('');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar Busca Ativa.', 'error');
    } finally {
      setSalvandoBa(false);
    }
  };

  const registrarOcorrenciaDossie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossieAluno || !ocDesc.trim()) return;
    setSalvandoOc(true);
    try {
      const agoraIso = new Date().toISOString();
      const autorNome = usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar';
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload: Record<string, any> = {
        ra: dossieAluno.ra,
        alunoNome: dossieAluno.nome,
        nomeAluno: dossieAluno.nome,
        turma: dossieAluno.turma || '',
        tipo: ocTipo,
        categoria: ocTipo,
        descricao: ocDesc.trim(),
        encaminhamento: ocEnc.trim(),
        isAtraso: ocTipo.toLowerCase().includes('atraso'),
        isDispensa: ocTipo.toLowerCase().includes('saída') || ocTipo.toLowerCase().includes('dispensa'),
        isTutoria: false,
        notificarDirecao: ocNotificarGestao,
        notificarGestao: ocNotificarGestao,
        ...(ocNotificarGestao
          ? {
              notificacaoAtendida: false,
              destinatariosNotificacao: ['DIRETOR', 'VICE_DIRETOR'],
              notificacaoSolicitadaPor: autorNome,
              notificacaoSolicitadaCargo: roleNorm,
              notificacaoSolicitadaEm: agoraIso
            }
          : {}),
        data: agoraIso.slice(0, 10),
        horario: new Date().toTimeString().slice(0, 5),
        registradoPor: autorNome,
        autorNome,
        criadoEm: agoraIso,
        anoLetivoRegistro: anoVigente
      };
      const ref = await addDoc(collection(db, 'ocorrencias'), payload);
      setOcorrencias((prev) => [{ id: ref.id, ...payload }, ...prev]);
      setOcDesc('');
      setOcEnc('');
      setOcNotificarGestao(false);
      showToast(
        ocNotificarGestao
          ? 'Ocorrência registrada e Gestão (Diretor e Vice-Diretor) notificada!'
          : 'Ocorrência registrada no dossiê!',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Erro ao registrar ocorrência.', 'error');
    } finally {
      setSalvandoOc(false);
    }
  };

  const registrarTutoriaDossie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossieAluno || !tutDesc.trim()) return;
    setSalvandoTut(true);
    try {
      const agoraIso = new Date().toISOString();
      const hoje = agoraIso.slice(0, 10);
      const autorNome = usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar';
      const temaLimpo = tutTema.trim() || 'Atendimento de Tutoria Individual';
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload: Record<string, any> = {
        ra: dossieAluno.ra,
        alunoNome: dossieAluno.nome,
        nomeAluno: dossieAluno.nome,
        turma: dossieAluno.turma || '',
        titulo: `Tutoria — ${temaLimpo}`,
        tipo: 'Tutoria e Acolhimento',
        categoria: 'Tutoria e Acolhimento',
        subtipo: 'Tutoria Individual',
        tema: temaLimpo,
        tutor: obterTutorAno(dossieAluno, anoVigente) || autorNome,
        descricao: tutDesc.trim(),
        encaminhamento: tutEnc.trim(),
        isTutoria: true,
        isAtraso: false,
        isDispensa: false,
        notificarDirecao: tutNotificarGestao,
        notificarGestao: tutNotificarGestao,
        ...(tutNotificarGestao
          ? {
              notificacaoAtendida: false,
              destinatariosNotificacao: ['DIRETOR', 'VICE_DIRETOR'],
              notificacaoSolicitadaPor: autorNome,
              notificacaoSolicitadaCargo: roleNorm,
              notificacaoSolicitadaEm: agoraIso
            }
          : {}),
        data: hoje,
        horario: new Date().toTimeString().slice(0, 5),
        registradoPor: autorNome,
        autorNome,
        criadoEm: agoraIso,
        anoLetivoRegistro: anoVigente
      };
      const ref = await addDoc(collection(db, 'ocorrencias'), payload);
      setOcorrencias((prev) => [{ id: ref.id, ...payload }, ...prev]);

      // Atualiza metadado da última tutoria no estudante (permitido também para professores)
      try {
        await updateDoc(doc(db, 'alunos', dossieAluno.id || dossieAluno.ra), {
          ultima_tutoria: hoje,
          ultimo_tema_tutoria: temaLimpo.toUpperCase(),
          atualizadoEm: agoraIso
        });
      } catch {
        // Não bloqueia o registro principal caso a atualização auxiliar falhe
      }

      setTutTema('');
      setTutDesc('');
      setTutEnc('');
      setTutNotificarGestao(false);
      showToast(
        tutNotificarGestao
          ? 'Tutoria registrada e Gestão (Diretor e Vice-Diretor) notificada!'
          : 'Tutoria registrada no dossiê!',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Erro ao registrar tutoria.', 'error');
    } finally {
      setSalvandoTut(false);
    }
  };

  const salvarRelatorioIaNoDossie = async (relatorioTexto: string, finalidade: string) => {
    if (!dossieAluno || !relatorioTexto.trim()) return;
    // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
    const payload = {
      ra: dossieAluno.ra,
      alunoNome: dossieAluno.nome,
      nomeAluno: dossieAluno.nome,
      turma: dossieAluno.turma || '',
      tipo: 'Relatório Pedagógico',
      categoria: 'Registro Pedagógico / Rotina',
      titulo: `${finalidade} - ${dossieAluno.nome}`,
      descricao: relatorioTexto.trim(),
      encaminhamento: `Finalidade: ${finalidade}`,
      isAtraso: false,
      isDispensa: false,
      isRelatorioPedagogico: true,
      data: new Date().toISOString().slice(0, 10),
      horario: new Date().toTimeString().slice(0, 5),
      registradoPor: usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar',
      criadoEm: new Date().toISOString(),
      anoLetivoRegistro: anoVigente
    };
    const ref = await addDoc(collection(db, 'ocorrencias'), payload);
    setOcorrencias((prev) => [{ id: ref.id, ...payload }, ...prev]);
    showToast('Relatório pedagógico salvo no histórico do dossiê!', 'success');
  };

  const criarNovoAluno = async (e: React.FormEvent) => {
    e.preventDefault();
    const raClean = novoAluno.ra.trim();
    if (!raClean || !novoAluno.nome.trim()) {
      showToast('Informe o RA e o nome completo do estudante.', 'warning');
      return;
    }
    setSalvandoNovo(true);
    try {
      const tutorClean = novoAluno.tutor.trim();
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload = {
        ra: raClean,
        nome: novoAluno.nome.trim().toUpperCase(),
        turma: novoAluno.turma.trim().toUpperCase(),
        segmento: novoAluno.segmento,
        responsavel: novoAluno.responsavel.trim(),
        telefone: novoAluno.telefone.trim(),
        tutor: tutorClean,
        [`tutor_${anoVigente}`]: tutorClean,
        situacao: novoAluno.situacao,
        status: novoAluno.situacao,
        aee: false,
        recomposicao: false,
        anoLetivo: anoVigente,
        criadoEm: new Date().toISOString()
      };
      await setDoc(doc(db, 'alunos', raClean), payload, { merge: true });
      setAlunos((prev) => [{ id: raClean, ...payload }, ...prev.filter((a) => a.ra !== raClean)]);
      setModalNovoAluno(false);
      setNovoAluno({ ra: '', nome: '', turma: '', segmento: 'ENSINO MÉDIO', responsavel: '', telefone: '', tutor: '', situacao: 'ATIVO' });
      showToast('Estudante cadastrado com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao cadastrar estudante.', 'error');
    } finally {
      setSalvandoNovo(false);
    }
  };

  // Busca ocorrências e busca ativa arquivadas (ex.: 2026) do estudante quando ativar o histórico no Dossiê
  useEffect(() => {
    if (!dossieAluno || !dossieHistoricoAnos) return;
    let ativo = true;
    const raParam = encodeURIComponent(dossieAluno.ra);
    setCarregandoHistDossie(true);
    Promise.all([
      fetch(`/api/db/ocorrencias?ra=${raParam}&_includeHistorico=1`, { headers: getAuthHeaders() }).then((r) => (r.ok ? r.json() : [])),
      fetch(`/api/db/busca_ativa?ra=${raParam}&_includeHistorico=1`, { headers: getAuthHeaders() }).then((r) => (r.ok ? r.json() : []))
    ])
      .then(([ocArr, baArr]) => {
        if (!ativo) return;
        setDossieHistOc(Array.isArray(ocArr) ? ocArr : []);
        setDossieHistBa(Array.isArray(baArr) ? baArr : []);
      })
      .catch(() => {})
      .finally(() => {
        if (ativo) setCarregandoHistDossie(false);
      });
    return () => {
      ativo = false;
    };
  }, [dossieAluno, dossieHistoricoAnos]);

  const ocorrenciasDoAluno = useMemo(() => {
    if (!dossieAluno) return [];
    const base = dossieHistoricoAnos && dossieHistOc.length > 0 ? dossieHistOc : ocorrencias;
    const embutidas = dossieHistoricoAnos && Array.isArray(dossieAluno.ocorrencias) ? dossieAluno.ocorrencias : [];
    const combinadas = [...base.filter((o) => String(o.ra || '').trim() === dossieAluno.ra), ...embutidas];
    const vistos = new Set<string>();
    return combinadas
      .filter((o) => dossieHistoricoAnos || ehRegistroDoAnoVigente(o, anoVigente))
      .filter((o) => {
        if (!isProfessor) return true;
        if (o.isRelatorioPedagogico === true || o.isRelatorioPedagogicoIA === true) return false;
        const tipoNorm = String(o.tipo || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .trim();
        return !tipoNorm.startsWith('RELATORIO PEDAGOGICO');
      })
      .filter((o) => {
        const k = String(o.id || `${o.data || ''}-${o.descricao || ''}`);
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      })
      .sort((a, b) => new Date(b.data || b.criadoEm || 0).getTime() - new Date(a.data || a.criadoEm || 0).getTime());
  }, [dossieAluno, ocorrencias, dossieHistOc, dossieHistoricoAnos, anoVigente, isProfessor]);

  const ehRegistroTutoriaDossie = useCallback((o: any): boolean => {
    if (!o) return false;
    if (o.isAtraso === true || o.isDispensa === true) return false;
    if (o.isTutoria === true || o.isTutoriaColetiva === true) return true;
    const txt = `${o.tipo || ''} ${o.categoria || ''} ${o.subtipo || ''}`.toLowerCase();
    return txt.includes('tutoria') || txt.includes('acolhimento');
  }, []);

  const tutoriasDoAluno = useMemo(
    () => ocorrenciasDoAluno.filter((o) => ehRegistroTutoriaDossie(o)),
    [ocorrenciasDoAluno, ehRegistroTutoriaDossie]
  );

  const ocorrenciasSomenteDoAluno = useMemo(
    () => ocorrenciasDoAluno.filter((o) => !ehRegistroTutoriaDossie(o)),
    [ocorrenciasDoAluno, ehRegistroTutoriaDossie]
  );

  const buscaAtivaDoAluno = useMemo(() => {
    if (!dossieAluno) return [];
    const base = dossieHistoricoAnos && dossieHistBa.length > 0 ? dossieHistBa : buscaAtivaDocs;
    return base
      .filter((b) => String(b.ra || '').trim() === dossieAluno.ra)
      .filter((b) => dossieHistoricoAnos || ehRegistroDoAnoVigente(b, anoVigente))
      .sort((a, b) => new Date(b.data || b.criadoEm || 0).getTime() - new Date(a.data || a.criadoEm || 0).getTime());
  }, [dossieAluno, buscaAtivaDocs, dossieHistBa, dossieHistoricoAnos, anoVigente]);

  const [imprimindoDossie, setImprimindoDossie] = useState(false);

  const atualizarAlunoLocal = useCallback((ra: string, patch: Partial<AlunoDoc>) => {
    setAlunos((prev) => {
      const next = prev.map((a) => (a.ra === ra ? { ...a, ...patch } : a));
      if (typeof window !== 'undefined') (window as any).allStudentsData = next;
      return next;
    });
    setDossieAluno((prev) => (prev && prev.ra === ra ? { ...prev, ...patch } : prev));
  }, []);

  const solicitarExclusaoFotoDossie = () => {
    if (!dossieAluno || !podeApagarDossie) return;
    setConfirmExclusao({
      titulo: 'Remover foto do estudante',
      descricao: `Deseja apagar permanentemente a foto 3×4 de ${dossieAluno.nome}?`,
      onConfirm: async () => {
        const agora = new Date().toISOString();
        const payload = {
          foto: '',
          fotoAtualizadaEm: agora,
          fotoAtualizadaPor: usuarioAtivo?.nome || 'Gestão',
          atualizadoEm: agora
        };
        await updateDoc(doc(db, 'alunos', dossieAluno.ra), payload);
        atualizarAlunoLocal(dossieAluno.ra, { foto: '' });
        showToast('Foto removida do dossiê!', 'success', 2500);
      }
    });
  };

  const solicitarExclusaoOcorrenciaOuTutoria = (item: any, ehTutoria: boolean) => {
    if (!dossieAluno || !podeApagarDossie || !item) return;
    const rotulo = ehTutoria ? 'Tutoria' : 'Ocorrência';
    const tituloItem = item.titulo || item.tema || item.tipo || item.categoria || rotulo;
    setConfirmExclusao({
      titulo: `Apagar ${rotulo}`,
      descricao: `Tem certeza que deseja excluir "${tituloItem}" (${item.data || String(item.criadoEm || '').slice(0, 10) || 'sem data'}) do dossiê de ${dossieAluno.nome}? Esta ação não pode ser desfeita.`,
      onConfirm: async () => {
        const docId = String(item.id || item._id || '').trim();
        let apagouAlgo = false;

        if (docId) {
          try {
            await deleteDoc(doc(db, 'ocorrencias', docId));
            apagouAlgo = true;
          } catch (err: any) {
            // Se só existir no array legado embutido do aluno, continua para limpar lá
            if (!Array.isArray(dossieAluno.ocorrencias)) throw err;
          }
          setOcorrencias((prev) => {
            const next = prev.filter((o) => String(o.id || o._id || '') !== docId);
            if (typeof window !== 'undefined') (window as any).ocorrenciasTopLevel = next;
            return next;
          });
          setDossieHistOc((prev) => prev.filter((o) => String(o.id || o._id || '') !== docId));
        }

        // Também remove de eventuais registros legados embutidos em dossieAluno.ocorrencias
        if (Array.isArray(dossieAluno.ocorrencias) && dossieAluno.ocorrencias.length > 0) {
          const antes = dossieAluno.ocorrencias.length;
          const filtradas = dossieAluno.ocorrencias.filter((em: any) => {
            if (docId && String(em?.id || em?._id || '') === docId) return false;
            const mesmaData = String(em?.data || em?.criadoEm || '') === String(item.data || item.criadoEm || '');
            const mesmaDesc = String(em?.descricao || '') === String(item.descricao || '');
            return !(mesmaData && mesmaDesc);
          });
          if (filtradas.length !== antes) {
            await updateDoc(doc(db, 'alunos', dossieAluno.ra), {
              ocorrencias: filtradas,
              atualizadoEm: new Date().toISOString()
            });
            atualizarAlunoLocal(dossieAluno.ra, { ocorrencias: filtradas });
            apagouAlgo = true;
          }
        }

        if (!apagouAlgo) {
          throw new Error('Não foi possível localizar o registro para exclusão.');
        }
        showToast(`${rotulo} apagada do dossiê!`, 'success', 2500);
      }
    });
  };

  const solicitarExclusaoBuscaAtiva = (item: any) => {
    if (!dossieAluno || !podeApagarDossie || !item) return;
    const docId = String(item.id || item._id || '').trim();
    if (!docId) {
      showToast('Registro de Busca Ativa sem identificador para exclusão.', 'error');
      return;
    }
    setConfirmExclusao({
      titulo: 'Apagar registro de Busca Ativa',
      descricao: `Deseja excluir o contato "${item.meio || 'Contato'} · ${item.status || 'Registrado'}" (${formatarDataBr(item.data || item.criadoEm)}) do dossiê de ${dossieAluno.nome}?`,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'busca_ativa', docId));
        setBuscaAtivaDocs((prev) => prev.filter((b) => String(b.id || b._id || '') !== docId));
        setDossieHistBa((prev) => prev.filter((b) => String(b.id || b._id || '') !== docId));
        showToast('Registro de Busca Ativa apagado!', 'success', 2500);
      }
    });
  };

  const boletimConsolidado = useMemo(
    () => extrairBoletimConsolidado(dossieAluno),
    [dossieAluno]
  );

  const abrirEdicaoOcorrenciaOuTutoria = (item: any, ehTutoria: boolean) => {
    if (!dossieAluno || !podeEditarQualquerDossie || !item) return;
    const docId = String(item.id || item._id || '').trim();
    if (!docId) {
      showToast('Registro legado sem identificador para edição direta.', 'warning');
      return;
    }
    setEditOcState({
      id: docId,
      ehTutoria,
      tipo: String(item.tipo || item.categoria || (ehTutoria ? 'Tutoria e Acolhimento' : 'Ocorrência Disciplinar')),
      tema: String(item.tema || String(item.titulo || '').replace(/^Tutoria\s*[—-]\s*/i, '') || ''),
      gravidade: String(item.gravidade || 'Média'),
      data: String(item.data || item.criadoEm || new Date().toISOString().slice(0, 10)).slice(0, 10),
      horario: String(item.horario || ''),
      descricao: String(item.descricao || ''),
      encaminhamento: String(item.encaminhamento || ''),
      notificarGestao: Boolean(item.notificarDirecao || item.notificarGestao)
    });
  };

  const salvarEdicaoOcorrenciaOuTutoria = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOcState || !editOcState.descricao.trim()) return;
    setSalvandoEditOc(true);
    try {
      const agoraIso = new Date().toISOString();
      const autorNome = usuarioAtivo?.nome || usuarioAtivo?.email || 'Gestão';
      const tipoFinal = editOcState.ehTutoria ? 'Tutoria e Acolhimento' : editOcState.tipo;
      const temaLimpo = editOcState.tema.trim() || 'Atendimento de Tutoria Individual';
      // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
      const payload: Record<string, any> = {
        tipo: tipoFinal,
        categoria: tipoFinal,
        gravidade: editOcState.gravidade,
        data: editOcState.data,
        horario: editOcState.horario.trim(),
        descricao: editOcState.descricao.trim(),
        encaminhamento: editOcState.encaminhamento.trim(),
        isTutoria: editOcState.ehTutoria,
        isAtraso: !editOcState.ehTutoria && tipoFinal.toLowerCase().includes('atraso'),
        isDispensa:
          !editOcState.ehTutoria &&
          (tipoFinal.toLowerCase().includes('saída') || tipoFinal.toLowerCase().includes('dispensa')),
        notificarDirecao: editOcState.notificarGestao,
        notificarGestao: editOcState.notificarGestao,
        ...(editOcState.ehTutoria
          ? {
              tema: temaLimpo,
              titulo: `Tutoria — ${temaLimpo}`
            }
          : {}),
        ...(editOcState.notificarGestao
          ? {
              destinatariosNotificacao: ['DIRETOR', 'VICE_DIRETOR']
            }
          : {}),
        editadoPor: autorNome,
        atualizadoEm: agoraIso
      };

      await updateDoc(doc(db, 'ocorrencias', editOcState.id), payload);
      setOcorrencias((prev) => {
        const next = prev.map((o) => (String(o.id || o._id || '') === editOcState.id ? { ...o, ...payload } : o));
        if (typeof window !== 'undefined') (window as any).ocorrenciasTopLevel = next;
        return next;
      });
      setDossieHistOc((prev) =>
        prev.map((o) => (String(o.id || o._id || '') === editOcState.id ? { ...o, ...payload } : o))
      );
      showToast(`${editOcState.ehTutoria ? 'Tutoria' : 'Ocorrência'} atualizada com sucesso!`, 'success', 2500);
      setEditOcState(null);
    } catch (err: any) {
      showToast('Erro ao salvar edição: ' + (err?.message || 'falha no servidor'), 'error', 4000);
    } finally {
      setSalvandoEditOc(false);
    }
  };

  const abrirEdicaoBuscaAtiva = (item: any) => {
    if (!dossieAluno || !podeEditarQualquerDossie || !item) return;
    const docId = String(item.id || item._id || '').trim();
    if (!docId) {
      showToast('Registro de Busca Ativa sem identificador para edição.', 'warning');
      return;
    }
    setEditBaState({
      id: docId,
      meio: String(item.meio || 'WhatsApp'),
      status: String(item.status || 'Em Acompanhamento'),
      data: String(item.data || item.criadoEm || new Date().toISOString().slice(0, 10)).slice(0, 10),
      resumo: String(item.resumo || item.observacao || '')
    });
  };

  const salvarEdicaoBuscaAtiva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBaState || !editBaState.resumo.trim()) return;
    setSalvandoEditBa(true);
    try {
      const agoraIso = new Date().toISOString();
      const payload: Record<string, any> = {
        meio: editBaState.meio,
        status: editBaState.status,
        data: editBaState.data,
        resumo: editBaState.resumo.trim(),
        observacao: editBaState.resumo.trim(),
        editadoPor: usuarioAtivo?.nome || usuarioAtivo?.email || 'Gestão',
        atualizadoEm: agoraIso
      };
      await updateDoc(doc(db, 'busca_ativa', editBaState.id), payload);
      setBuscaAtivaDocs((prev) =>
        prev.map((b) => (String(b.id || b._id || '') === editBaState.id ? { ...b, ...payload } : b))
      );
      setDossieHistBa((prev) =>
        prev.map((b) => (String(b.id || b._id || '') === editBaState.id ? { ...b, ...payload } : b))
      );
      showToast('Contato de Busca Ativa atualizado!', 'success', 2500);
      setEditBaState(null);
    } catch (err: any) {
      showToast('Erro ao editar Busca Ativa: ' + (err?.message || 'falha no servidor'), 'error', 4000);
    } finally {
      setSalvandoEditBa(false);
    }
  };

  const salvarEdicaoNotaBoletim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossieAluno || !editNotaState) return;
    setSalvandoEditNota(true);
    try {
      const novoBoletim: Record<string, any> = {};
      for (const l of boletimConsolidado) {
        novoBoletim[l.disciplina] = {
          b1: l.b1 || '',
          b2: l.b2 || '',
          b3: l.b3 || '',
          b4: l.b4 || '',
          ...(l.final ? { final: l.final } : {})
        };
      }
      novoBoletim[editNotaState.disciplina] = {
        b1: editNotaState.b1.trim(),
        b2: editNotaState.b2.trim(),
        b3: editNotaState.b3.trim(),
        b4: editNotaState.b4.trim(),
        ...(editNotaState.final.trim() ? { final: editNotaState.final.trim() } : {})
      };

      const agoraIso = new Date().toISOString();
      await updateDoc(doc(db, 'alunos', dossieAluno.ra), {
        boletim: novoBoletim,
        atualizadoEm: agoraIso
      });
      atualizarAlunoLocal(dossieAluno.ra, { boletim: novoBoletim });
      showToast(`Notas de "${editNotaState.disciplina}" atualizadas!`, 'success', 2500);
      setEditNotaState(null);
    } catch (err: any) {
      showToast('Erro ao salvar notas: ' + (err?.message || 'falha no servidor'), 'error', 4000);
    } finally {
      setSalvandoEditNota(false);
    }
  };

  const solicitarExclusaoDisciplinaBoletim = (disciplina: string) => {
    if (!dossieAluno || !podeApagarDossie) return;
    const normAlvo = disciplina
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();

    setConfirmExclusao({
      titulo: 'Remover disciplina do boletim',
      descricao: `Deseja apagar as notas de "${disciplina}" do boletim de ${dossieAluno.nome}?`,
      onConfirm: async () => {
        const novoBoletim: Record<string, any> = {};
        if (dossieAluno.boletim && typeof dossieAluno.boletim === 'object') {
          for (const [k, v] of Object.entries(dossieAluno.boletim)) {
            const kn = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
            if (kn !== normAlvo) novoBoletim[k] = v;
          }
        }
        const boletimFinal = Object.keys(novoBoletim).length > 0 ? novoBoletim : null;

        let fechamentoFinal: any = dossieAluno.fechamento_notas;
        if (fechamentoFinal && typeof fechamentoFinal === 'object') {
          const cloneFn: Record<string, any> = {};
          for (const [bKey, fObj] of Object.entries<any>(fechamentoFinal)) {
            if (fObj && typeof fObj === 'object' && fObj.disciplinas && typeof fObj.disciplinas === 'object') {
              const novasDiscs: Record<string, any> = {};
              for (const [dKey, dVal] of Object.entries<any>(fObj.disciplinas)) {
                const dn = String(dVal?.nome || dKey)
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .toUpperCase()
                  .replace(/\s+/g, ' ')
                  .trim();
                if (dn !== normAlvo) novasDiscs[dKey] = dVal;
              }
              cloneFn[bKey] = { ...fObj, disciplinas: novasDiscs };
            } else {
              cloneFn[bKey] = fObj;
            }
          }
          fechamentoFinal = cloneFn;
        }

        const patch: Record<string, any> = {
          boletim: boletimFinal,
          ...(fechamentoFinal !== undefined ? { fechamento_notas: fechamentoFinal } : {}),
          atualizadoEm: new Date().toISOString()
        };
        await updateDoc(doc(db, 'alunos', dossieAluno.ra), patch);
        atualizarAlunoLocal(dossieAluno.ra, {
          boletim: boletimFinal || undefined,
          fechamento_notas: fechamentoFinal
        });
        showToast(`Disciplina "${disciplina}" removida do boletim!`, 'success', 2500);
      }
    });
  };

  const solicitarLimparBoletim = () => {
    if (!dossieAluno || !podeApagarDossie) return;
    setConfirmExclusao({
      titulo: 'Limpar todo o boletim',
      descricao: `Deseja apagar todas as notas lançadas no boletim (incluindo fechamentos importados do Mapão) de ${dossieAluno.nome}?`,
      onConfirm: async () => {
        await updateDoc(doc(db, 'alunos', dossieAluno.ra), {
          boletim: null,
          fechamento_notas: null,
          atualizadoEm: new Date().toISOString()
        });
        atualizarAlunoLocal(dossieAluno.ra, { boletim: undefined, fechamento_notas: undefined });
        showToast('Boletim limpo com sucesso!', 'success', 2500);
      }
    });
  };

  const solicitarLimparFrequencia = () => {
    if (!dossieAluno || !podeApagarDossie) return;
    setConfirmExclusao({
      titulo: 'Limpar frequência do dossiê',
      descricao: `Deseja apagar o percentual de frequência salvo no cadastro de ${dossieAluno.nome}?`,
      onConfirm: async () => {
        await updateDoc(doc(db, 'alunos', dossieAluno.ra), {
          frequencia: null,
          frequenciaAtual: null,
          freqAtual: null,
          freq: null,
          atualizadoEm: new Date().toISOString()
        });
        atualizarAlunoLocal(dossieAluno.ra, {
          frequencia: undefined,
          frequenciaAtual: undefined,
          freqAtual: undefined,
          freq: undefined
        } as any);
        showToast('Frequência limpa do dossiê!', 'success', 2500);
      }
    });
  };

  const solicitarLimparObservacoes = () => {
    if (!dossieAluno || !podeApagarDossie) return;
    setConfirmExclusao({
      titulo: 'Apagar observações pedagógicas',
      descricao: `Deseja apagar todo o texto de Observações Pedagógicas do dossiê de ${dossieAluno.nome}?`,
      onConfirm: async () => {
        await updateDoc(doc(db, 'alunos', dossieAluno.ra), {
          observacoes: '',
          atualizadoEm: new Date().toISOString()
        });
        setEditForm((prev) => ({ ...prev, observacoes: '' }));
        atualizarAlunoLocal(dossieAluno.ra, { observacoes: '' });
        showToast('Observações pedagógicas apagadas!', 'success', 2500);
      }
    });
  };

  const solicitarExcluirEstudante = () => {
    if (!dossieAluno || !podeApagarDossie) return;
    const raAlvo = dossieAluno.ra;
    const nomeAlvo = dossieAluno.nome;
    setConfirmExclusao({
      titulo: 'Excluir Estudante / Dossiê Completo',
      descricao: `ATENÇÃO: deseja excluir permanentemente o cadastro de ${nomeAlvo} (RA ${raAlvo}) da base de estudantes? Esta ação não poderá ser desfeita.`,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'alunos', raAlvo));
        setAlunos((prev) => {
          const next = prev.filter((a) => a.ra !== raAlvo);
          if (typeof window !== 'undefined') (window as any).allStudentsData = next;
          return next;
        });
        setDossieAluno(null);
        showToast(`Cadastro de ${nomeAlvo} excluído!`, 'success', 3000);
      }
    });
  };

  const executarConfirmExclusao = async () => {
    if (!confirmExclusao || excluindoItem) return;
    setExcluindoItem(true);
    try {
      await confirmExclusao.onConfirm();
      setConfirmExclusao(null);
    } catch (err: any) {
      showToast('Erro ao apagar: ' + (err?.message || 'falha no servidor'), 'error', 4500);
    } finally {
      setExcluindoItem(false);
    }
  };

  const handleImprimirDossieCompleto = useCallback(async () => {
    if (!dossieAluno || imprimindoDossie) return;
    setImprimindoDossie(true);
    let atas: any[] = [];
    let aee: { estudo?: any; pei?: any; paee?: any; relatorios?: any[] } | undefined = undefined;
    try {
      const resp = await fetch(`/api/alunos/${encodeURIComponent(dossieAluno.ra)}/dossie-impressao`, {
        headers: getAuthHeaders()
      });
      if (resp.ok) {
        const data = await resp.json();
        atas = Array.isArray(data?.atas) ? data.atas : [];
        aee = data?.aee || undefined;
      }
    } catch {
      // Continua imprimindo normalmente mesmo se os complementos falharem
    } finally {
      const usuarioAtivo = obterUsuarioAtivoCompleto();
      imprimirDossieCompleto({
        aluno: dossieAluno,
        anoVigente,
        incluirHistoricoAnos: dossieHistoricoAnos,
        ocorrencias: ocorrenciasSomenteDoAluno,
        tutorias: tutoriasDoAluno,
        buscaAtiva: buscaAtivaDoAluno,
        atas,
        aee,
        emitidoPor: usuarioAtivo?.nome || undefined
      });
      setImprimindoDossie(false);
    }
  }, [
    dossieAluno,
    imprimindoDossie,
    anoVigente,
    dossieHistoricoAnos,
    ocorrenciasSomenteDoAluno,
    tutoriasDoAluno,
    buscaAtivaDoAluno
  ]);

  const limparTodosFiltros = () => {
    setBusca('');
    setFiltroPresenca('TODOS');
    setSegmentoFiltro('');
    setTurmaFiltro('');
    setStatusFiltro('ATIVO');
    setTutorFiltro('');
    setProtagonismoFiltro('');
    setClubeFiltro('');
    setEletivaFiltro('');
    setPvFiltro('');
    setTagEspecialFiltro('');
    setOrdenacao('nome-asc');
  };

  const temFiltroAvancadoAtivo = Boolean(
    tutorFiltro || protagonismoFiltro || clubeFiltro || eletivaFiltro || pvFiltro || tagEspecialFiltro || statusFiltro !== 'ATIVO'
  );

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      {/* Barra de Busca e Ferramentas Operacionais */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3.5">
        <div className="flex flex-col gap-3">
          <div className="relative w-full">
            <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar estudante por nome, RA, turma, tutor, clube ou eletiva..."
              className="w-full pl-9 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <i className="fa-solid fa-circle-xmark" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Botão Central Operacional de Busca Ativa */}
            <button
              type="button"
              onClick={() => setCentralBaAberta(true)}
              className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <i className="fa-solid fa-tower-broadcast" />
              <span>Fila Busca Ativa</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/20 font-mono text-[11px]">
                {contadores.alertasCentral}
              </span>
            </button>

            {!isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => setModalAtrasosMassa(true)}
                  className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <i className="fa-solid fa-clock-rotate-left" />
                  <span>Atrasos em Massa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalOcorrenciaColetiva(true)}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <i className="fa-solid fa-users-rectangle" />
                  <span>Ocorrência em Massa</span>
                </button>
                {roleNorm !== 'SECRETARIA' && (
                  <button
                    type="button"
                    onClick={() => setModalTutoriaColetiva(true)}
                    className="px-3 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <i className="fa-solid fa-people-group" />
                    <span>Tutoria em Massa</span>
                  </button>
                )}
              </>
            )}

            {podeEditar && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (modoPlanilha && qtdAlteradosPlanilha > 0) {
                      salvarPlanilhaEmLote();
                    } else {
                      setModoPlanilha((v) => !v);
                      setPlanilhaEdits({});
                    }
                  }}
                  disabled={salvandoPlanilha}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border cursor-pointer transition ${
                    modoPlanilha
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-sm'
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-200'
                  }`}
                >
                  <i className={`fa-solid ${modoPlanilha ? 'fa-floppy-disk' : 'fa-table-cells'}`} />
                  <span>
                    {modoPlanilha
                      ? salvandoPlanilha
                        ? 'Salvando...'
                        : qtdAlteradosPlanilha > 0
                        ? `Salvar Planilha (${qtdAlteradosPlanilha})`
                        : 'Sair Modo Planilha'
                      : 'Modo Planilha'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalTagMode('aee')}
                  className="px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fa-solid fa-universal-access" />
                  <span>AEE</span>
                  <span className="px-1.5 py-0.2 rounded bg-purple-200/80 font-mono text-[10px] font-black">
                    {contadores.totalAee}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalTagMode('recomposicao')}
                  className="px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fa-solid fa-book-open-reader" />
                  <span>Recomposição</span>
                  <span className="px-1.5 py-0.2 rounded bg-sky-200/80 font-mono text-[10px] font-black">
                    {contadores.totalRecomp}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => carregarDados(true)}
              disabled={syncing}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className={`fa-solid fa-arrows-rotate ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>

            <button
              type="button"
              onClick={exportarCSV}
              className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-file-csv" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setMostrarFiltrosAvancados((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                temFiltroAvancadoAtivo
                  ? 'bg-blue-50 text-blue-900 border-blue-300'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <i className="fa-solid fa-sliders" />
              <span>Filtros</span>
              {temFiltroAvancadoAtivo && <span className="w-2 h-2 rounded-full bg-blue-600" />}
            </button>

            {podeEditar && (
              <button
                type="button"
                onClick={() => setModalNovoAluno(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-plus" />
                <span>Novo Aluno</span>
              </button>
            )}
          </div>
        </div>

        {/* Barra de Seleção em Lote quando há alunos marcados */}
        {podeEditar && selectedRas.size > 0 && (
          <div className="p-3 rounded-xl bg-blue-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-200 font-black font-mono">
                {selectedRas.size} selecionado(s)
              </span>
              {selectedRas.size < filtrados.length && (
                <button
                  type="button"
                  onClick={selecionarTodosFiltrados}
                  className="underline text-cyan-300 hover:text-white font-bold cursor-pointer"
                >
                  Selecionar todos os {filtrados.length} filtrados
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedRas(new Set())}
                className="text-slate-300 hover:text-white font-semibold cursor-pointer"
              >
                Limpar seleção
              </button>
            </div>
            <button
              type="button"
              onClick={() => setModalLoteAberto(true)}
              className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            >
              <i className="fa-solid fa-layer-group" />
              <span>Atribuir em Lote ({selectedRas.size})</span>
            </button>
          </div>
        )}

        {/* Banner de Modo Planilha Ativo */}
        {modoPlanilha && (
          <div className="p-3 rounded-xl bg-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-table-cells text-indigo-300 text-sm" />
              <span>
                <strong>Modo Planilha Ativo:</strong> edite Turma, Situação, Tutor, Protagonismo, Clube, Eletiva, PV, AEE e Recomposição direto na grade.{' '}
                <span className="text-emerald-300 font-black">
                  {qtdAlteradosPlanilha} linha(s) alterada(s).
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPlanilhaEdits({});
                  setModoPlanilha(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvandoPlanilha || qtdAlteradosPlanilha === 0}
                onClick={salvarPlanilhaEmLote}
                className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer disabled:opacity-40"
              >
                {salvandoPlanilha ? 'Salvando...' : `Salvar Edição em Lote (${qtdAlteradosPlanilha})`}
              </button>
            </div>
          </div>
        )}

        {/* Filtros Segmentados de Presença & Busca Ativa */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            {[
              { id: 'TODOS', label: 'Todos', count: contadores.todos, color: 'text-slate-600' },
              { id: 'REGULAR', label: 'Presença Regular', count: contadores.regular, color: 'text-emerald-700' },
              { id: 'BUSCA_ATIVA', label: 'Busca Ativa', count: contadores.ba, color: 'text-rose-700' },
              { id: 'FALTAS_CONSECUTIVAS', label: 'Faltas Consecutivas', count: contadores.faltasConsec, color: 'text-orange-700' },
              { id: 'ATRASOS', label: 'Maiores Atrasos', count: contadores.atrasos, color: 'text-amber-700' },
              { id: 'SEM_INFO', label: 'Sem Informação', count: contadores.semInfo, color: 'text-slate-500' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFiltroPresenca(t.id as FiltroPresencaType)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  filtroPresenca === t.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{t.label}</span>
                <span className={`font-mono text-[11px] font-extrabold ${t.color}`}>{t.count}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <select
              value={segmentoFiltro}
              onChange={(e) => setSegmentoFiltro(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
            >
              <option value="">Todos Segmentos</option>
              <option value="ENSINO FUNDAMENTAL">Ens. Fundamental</option>
              <option value="ENSINO MÉDIO">Ensino Médio</option>
            </select>

            <select
              value={turmaFiltro}
              onChange={(e) => setTurmaFiltro(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none uppercase"
            >
              <option value="">Todas as Turmas</option>
              {listasUnicas.turmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={ordenacao}
              onChange={(e) => setOrdenacao(e.target.value as any)}
              className="col-span-2 sm:col-span-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
            >
              <option value="nome-asc">Nome (A-Z)</option>
              <option value="turma-asc">Turma / Série</option>
              <option value="freq-asc">Menor Frequência</option>
              <option value="sla-desc">Prioridade Busca Ativa / SLA</option>
              <option value="atrasos-desc">Mais Atrasos</option>
            </select>
          </div>
        </div>

        {/* Filtros Avançados Completos */}
        {mostrarFiltrosAvancados && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Matrícula</label>
              <select
                value={statusFiltro}
                onChange={(e) => setStatusFiltro(e.target.value as any)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="ATIVO">Somente Ativos</option>
                <option value="TODOS">Todos (Ativos/Inativos)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Tutor {anoVigente}</label>
              <select
                value={tutorFiltro}
                onChange={(e) => setTutorFiltro(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="">Todos</option>
                {listasUnicas.tutores.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Protagonismo (PJ)</label>
              <select
                value={protagonismoFiltro}
                onChange={(e) => setProtagonismoFiltro(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="">Todos</option>
                {OPCOES_PROTAGONISMO.filter(Boolean).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Clube Juvenil</label>
              <select
                value={clubeFiltro}
                onChange={(e) => setClubeFiltro(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="">Todos</option>
                {listasUnicas.clubes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Eletiva</label>
              <select
                value={eletivaFiltro}
                onChange={(e) => setEletivaFiltro(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="">Todas</option>
                {listasUnicas.eletivas.map((el) => (
                  <option key={el} value={el}>
                    {el}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Marcador Especial</label>
              <select
                value={tagEspecialFiltro}
                onChange={(e) => setTagEspecialFiltro(e.target.value as any)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="">Todos</option>
                <option value="AEE">Público-Alvo AEE</option>
                <option value="RECOMPOSICAO">Recomposição</option>
                <option value="SEM_TUTOR">Sem Tutor Atribuído</option>
              </select>
            </div>

            <div className="flex items-end gap-1.5">
              <button
                type="button"
                onClick={limparTodosFiltros}
                className="flex-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                title="Imprimir Lista"
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                <i className="fa-solid fa-print" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tabela Principal / Modo Planilha / Mobile Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-500 text-xs font-bold">
            <i className="fa-solid fa-spinner animate-spin text-xl text-blue-700 mb-2 block" />
            Carregando base de estudantes...
          </div>
        ) : visiveis.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <i className="fa-solid fa-user-graduate text-3xl text-slate-300" />
            <p className="text-sm font-bold text-slate-700">Nenhum estudante encontrado neste filtro.</p>
          </div>
        ) : modoPlanilha && podeEditar ? (
          /* ================= MODO PLANILHA (EDIÇÃO INLINE EM MASSA) ================= */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1120px]">
              <thead className="bg-indigo-50 border-b border-indigo-200 text-[10px] font-black uppercase text-indigo-950">
                <tr>
                  <th className="px-3 py-2.5">Estudante / RA</th>
                  <th className="px-2 py-2.5 w-24">Turma</th>
                  <th className="px-2 py-2.5 w-32">Situação</th>
                  <th className="px-2 py-2.5 w-44">Tutor {anoVigente}</th>
                  <th className="px-2 py-2.5 w-36">Protagonismo (PJ)</th>
                  <th className="px-2 py-2.5 w-40">Clube Juvenil</th>
                  <th className="px-2 py-2.5 w-40">Eletiva</th>
                  <th className="px-2 py-2.5 w-36">Projeto de Vida</th>
                  <th className="px-2 py-2.5 text-center w-14">AEE</th>
                  <th className="px-2 py-2.5 text-center w-16">Recomp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visiveis.map((al) => {
                  const draft = obterDraftLinha(al);
                  const alterado = Boolean(planilhaEdits[al.ra]);
                  return (
                    <tr
                      key={al.id || al.ra}
                      className={alterado ? 'bg-amber-50/70' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-3 py-2">
                        <div className="font-bold text-slate-900 truncate max-w-[210px]" title={al.nome}>
                          {al.nome}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          RA {al.ra} {alterado && <span className="text-amber-700 font-black">· alterado</span>}
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={draft.turma}
                          onChange={(e) => atualizarCampoPlanilha(al, 'turma', e.target.value)}
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold uppercase"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={draft.status}
                          onChange={(e) => atualizarCampoPlanilha(al, 'status', e.target.value)}
                          className="w-full px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-bold"
                        >
                          {OPCOES_STATUS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          list="dl-tutores"
                          value={draft.tutor}
                          onChange={(e) => atualizarCampoPlanilha(al, 'tutor', e.target.value)}
                          placeholder="Tutor..."
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={draft.protagonismo}
                          onChange={(e) => atualizarCampoPlanilha(al, 'protagonismo', e.target.value)}
                          className="w-full px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-[11px]"
                        >
                          <option value="">Nenhum</option>
                          {OPCOES_PROTAGONISMO.filter(Boolean).map((op) => (
                            <option key={op} value={op}>
                              {op}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          list="dl-clubes"
                          value={draft.clube}
                          onChange={(e) => atualizarCampoPlanilha(al, 'clube', e.target.value)}
                          placeholder="Clube..."
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          list="dl-eletivas"
                          value={draft.eletiva}
                          onChange={(e) => atualizarCampoPlanilha(al, 'eletiva', e.target.value)}
                          placeholder="Eletiva..."
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          list="dl-pvs"
                          value={draft.projetoVida}
                          onChange={(e) => atualizarCampoPlanilha(al, 'projetoVida', e.target.value)}
                          placeholder="PV..."
                          className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={draft.aee}
                          onChange={(e) => atualizarCampoPlanilha(al, 'aee', e.target.checked)}
                          className="w-4 h-4 rounded text-purple-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={draft.recomposicao}
                          onChange={(e) => atualizarCampoPlanilha(al, 'recomposicao', e.target.checked)}
                          className="w-4 h-4 rounded text-sky-600 cursor-pointer"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Datalists para digitação instantânea na planilha */}
            <datalist id="dl-tutores">
              {listasUnicas.tutores.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="dl-clubes">
              {listasUnicas.clubes.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="dl-eletivas">
              {listasUnicas.eletivas.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="dl-pvs">
              {listasUnicas.pvs.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>
        ) : (
          /* ================= MODO NORMAL COMPLETO ================= */
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                  <tr>
                    {podeEditar && (
                      <th className="px-3 py-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={todosVisiveisSelecionados}
                          onChange={toggleSelecionarPagina}
                          title="Selecionar todos desta página"
                          className="w-4 h-4 rounded text-blue-700 cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="px-3 py-3">Estudante & Segmento</th>
                    <th className="px-2.5 py-3">RA</th>
                    <th className="px-2.5 py-3">Turma</th>
                    <th className="px-2.5 py-3">Tutor · PEI</th>
                    <th className="px-2.5 py-3 text-center">Freq. {anoVigente}</th>
                    <th className="px-2.5 py-3">Presença · Busca Ativa & SLA</th>
                    <th className="px-2.5 py-3 text-center">Atrasos / Oc.</th>
                    <th className="px-3 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visiveis.map((al) => {
                    const fotoValida = validarFotoDossieDataUrl(al.foto);
                    const selecionado = selectedRas.has(al.ra);
                    const waNum = normalizarTelefoneWhatsApp(al.telefone || al.telefone2);

                    return (
                      <tr
                        key={al.id || al.ra}
                        className={`transition ${selecionado ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'}`}
                      >
                        {podeEditar && (
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={selecionado}
                              onChange={() => toggleSelecionarUm(al.ra)}
                              className="w-4 h-4 rounded text-blue-700 cursor-pointer"
                            />
                          </td>
                        )}

                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            {fotoValida ? (
                              <img
                                src={fotoValida}
                                alt={al.nome}
                                className="w-8 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-10 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center font-black text-xs shrink-0">
                                {String(al.nome || 'A').slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => abrirDossie(al)}
                                className="font-bold text-slate-900 hover:text-blue-700 text-left truncate max-w-[230px] block cursor-pointer"
                              >
                                {al.nome}
                              </button>
                              <div className="text-[10px] text-slate-500 flex items-center gap-1 flex-wrap mt-0.5">
                                <span>{al._segmento === 'ENSINO MÉDIO' ? 'EM' : al._segmento === 'ENSINO FUNDAMENTAL' ? 'EF' : '—'}</span>
                                {al._aee && (
                                  <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-extrabold">
                                    AEE
                                  </span>
                                )}
                                {al._recomposicao && (
                                  <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 font-extrabold">
                                    Recomp.
                                  </span>
                                )}
                                {al.protagonismo && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-extrabold">
                                    {al.protagonismo}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-2.5 py-2.5 font-mono text-[11px] text-slate-600">{al.ra}</td>
                        <td className="px-2.5 py-2.5 font-extrabold text-slate-800 whitespace-nowrap">{al.turma || '—'}</td>

                        <td className="px-2.5 py-2.5 max-w-[210px]">
                          <div className="font-semibold text-slate-800 truncate" title={al._tutorAtual || 'Sem tutor'}>
                            {al._tutorAtual || <span className="text-slate-400 italic">Sem tutor</span>}
                          </div>
                          {(al._clubeAtual || al._eletivaAtual || al._pvAtual) && (
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {[al._clubeAtual && `Clube: ${al._clubeAtual}`, al._eletivaAtual && `Elet.: ${al._eletivaAtual}`]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                          {al._freq === null ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-semibold">
                              Sem informação
                            </span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded-md font-extrabold text-[11px] ${
                                al._freq < 75
                                  ? 'bg-rose-100 text-rose-800'
                                  : al._freq < 85
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {al._freq.toFixed(1).replace('.0', '')}%
                            </span>
                          )}
                        </td>

                        <td className="px-2.5 py-2.5">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {al._emBa ? (
                                <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-black uppercase">
                                  Busca Ativa
                                </span>
                              ) : al._freq === null ? (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                                  Aguardando aulas
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                  Regular
                                </span>
                              )}

                              {al._faltasConsec >= 3 && (
                                <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-black">
                                  {al._faltasConsec} faltas seg.
                                </span>
                              )}
                            </div>

                            {al._ultimoContato ? (
                              <div
                                className={`text-[10px] font-semibold ${
                                  al._slaVencido ? 'text-rose-700 font-bold' : 'text-slate-500'
                                }`}
                              >
                                Contato: {al._ultimoContato.dataLabel} ({al._ultimoContato.diasAtras}d) ·{' '}
                                {al._ultimoContato.status}
                              </div>
                            ) : al._emBa ? (
                              <div className="text-[10px] font-black text-rose-700">
                                <i className="fa-solid fa-triangle-exclamation mr-1" />
                                SLA: Sem contato em {anoVigente}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5 font-mono text-[11px]">
                            <span
                              title="Atrasos no ano"
                              className={`px-1.5 py-0.5 rounded font-bold ${
                                al._atrasos >= 3
                                  ? 'bg-amber-100 text-amber-900'
                                  : al._atrasos > 0
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              {al._atrasos}A
                            </span>
                            <span
                              title="Ocorrências no ano"
                              className={`px-1.5 py-0.5 rounded font-bold ${
                                al._totalOc > 0 ? 'bg-slate-200 text-slate-800' : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              {al._totalOc}O
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {waNum && (
                              <a
                                href={`https://wa.me/${waNum}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`WhatsApp (${al.telefone || al.telefone2})`}
                                className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 inline-flex items-center justify-center"
                              >
                                <i className="fa-brands fa-whatsapp text-sm" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => abrirDossie(al, 'busca-ativa')}
                              title="Busca Ativa do Estudante"
                              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                                al._emBa
                                  ? 'bg-rose-700 hover:bg-rose-800 text-white'
                                  : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
                              }`}
                            >
                              <i className="fa-solid fa-phone-volume" />
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirDossie(al, 'cadastro')}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Dossiê
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cards Mobile */}
            <div className="md:hidden divide-y divide-slate-200">
              {visiveis.map((al) => (
                <div key={al.id || al.ra} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 truncate">{al.nome}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {al.turma || '—'} · RA {al.ra} {al._tutorAtual ? `· Tutor: ${al._tutorAtual}` : ''}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                        Freq: {al._freq === null ? 'Sem informação' : `${al._freq}%`}
                      </span>
                      {al._emBa && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-black">
                          Busca Ativa
                        </span>
                      )}
                      {al._aee && (
                        <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-black">
                          AEE
                        </span>
                      )}
                      {al._faltasConsec >= 3 && (
                        <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-black">
                          {al._faltasConsec} faltas seg.
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => abrirDossie(al, 'busca-ativa')}
                      className="px-2.5 py-2 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold cursor-pointer"
                    >
                      <i className="fa-solid fa-phone-volume" />
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirDossie(al, 'cadastro')}
                      className="px-3 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold cursor-pointer"
                    >
                      Dossiê
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Paginação */}
        {!loading && visiveis.length > 0 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Exibindo <strong>{visiveis.length}</strong> de <strong>{filtrados.length}</strong> estudantes
            </span>
            {totalPaginas > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagina <= 1}
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg bg-white border border-slate-200 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Anterior
                </button>
                <span className="font-bold">
                  {pagina} / {totalPaginas}
                </span>
                <button
                  type="button"
                  disabled={pagina >= totalPaginas}
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  className="px-3 py-1 rounded-lg bg-white border border-slate-200 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Próxima
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Central Operacional de Busca Ativa */}
      <CentralBuscaAtivaModal
        aberto={centralBaAberta}
        onFechar={() => setCentralBaAberta(false)}
        alunos={enriquecidos}
        anoVigente={anoVigente}
        turmasLista={listasUnicas.turmas}
        isReadOnly={isReadOnly}
        onAbrirDossieBuscaAtiva={(al) => abrirDossie(al, 'busca-ativa')}
        onRegistrarContatoRapido={registrarContatoParaAluno}
      />

      {/* Modal Atribuição em Massa (Lote) */}
      <ModalAtribuicaoLote
        aberto={modalLoteAberto}
        onFechar={() => setModalLoteAberto(false)}
        selecionados={selecionadosLista}
        anoVigente={anoVigente}
        sugestoes={{
          tutores: listasUnicas.tutores,
          eletivas: listasUnicas.eletivas,
          clubes: listasUnicas.clubes,
          pvs: listasUnicas.pvs
        }}
        onAplicarLote={aplicarAtribuicaoLote}
      />

      {/* Modal Gestão Rápida AEE / Recomposição */}
      <ModalGestaoRapidaTag
        mode={modalTagMode}
        onFechar={() => setModalTagMode(null)}
        alunos={enriquecidos}
        turmasLista={listasUnicas.turmas}
        onAlternarTag={alternarTagRapida}
        onLimparTodosTag={limparTodosTagRapida}
      />

      {/* Modal Lançar Atrasos em Massa */}
      <AtrasosMassaModal
        aberto={modalAtrasosMassa}
        onFechar={() => setModalAtrasosMassa(false)}
        alunos={alunos}
        onAtrasosSalvos={(novos) => {
          setOcorrencias((prev) => [...novos, ...prev]);
        }}
      />

      {/* Modal Ocorrência Coletiva em Massa */}
      <OcorrenciaColetivaModal
        aberto={modalOcorrenciaColetiva}
        onFechar={() => setModalOcorrenciaColetiva(false)}
        alunos={alunos}
        onRegistrosSalvos={(novos) => {
          setOcorrencias((prev) => [...novos, ...prev]);
        }}
      />

      {/* Modal Tutoria Coletiva em Massa */}
      <TutoriaColetivaModal
        aberto={modalTutoriaColetiva}
        onFechar={() => setModalTutoriaColetiva(false)}
        alunos={alunos}
        onTutoriaSalva={(novos) => {
          setOcorrencias((prev) => [...novos, ...prev]);
        }}
      />

      {/* Modal Dossiê Completo do Aluno */}
      {dossieAluno && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Header do Dossiê */}
            <div className="p-4 sm:p-5 bg-slate-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  {validarFotoDossieDataUrl(dossieAluno.foto) ? (
                    <img
                      src={validarFotoDossieDataUrl(dossieAluno.foto)}
                      alt={dossieAluno.nome}
                      className="w-16 h-20 rounded-xl object-cover border-2 border-cyan-400/60"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-2xl font-black text-cyan-300">
                      {String(dossieAluno.nome || 'A').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black truncate">{dossieAluno.nome}</h3>
                  <div className="text-xs text-cyan-300 font-bold mt-0.5">
                    RA: {dossieAluno.ra} · Turma: {dossieAluno.turma || '—'} · {dossieAluno.situacao || dossieAluno.status || 'ATIVO'}
                  </div>
                  {podeSubirFoto && (
                    <div className="flex items-center gap-2 mt-2">
                      <input
                        ref={fotoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadFoto}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={handleAbrirCamera}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 text-[11px] font-bold cursor-pointer"
                      >
                        <i className="fa-solid fa-camera mr-1" />
                        Câmera
                      </button>
                      <button
                        type="button"
                        onClick={() => fotoInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        <i className="fa-solid fa-upload mr-1" />
                        Foto
                      </button>
                      {podeApagarDossie && validarFotoDossieDataUrl(dossieAluno.foto) && (
                        <button
                          type="button"
                          onClick={solicitarExclusaoFotoDossie}
                          className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border border-rose-400/30 text-[11px] font-bold cursor-pointer"
                          title="Remover foto do dossiê"
                        >
                          <i className="fa-solid fa-trash mr-1" />
                          Apagar Foto
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={handleImprimirDossieCompleto}
                  disabled={imprimindoDossie}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition"
                  title="Imprimir Dossiê Completo do Estudante (Foto, Dados PEI, Boletim, Ocorrências, Tutorias, Busca Ativa, Atas e AEE)"
                >
                  <i className={`fa-solid ${imprimindoDossie ? 'fa-spinner fa-spin' : 'fa-print'} mr-1.5`} />
                  {imprimindoDossie ? 'Preparando...' : 'Imprimir Dossiê'}
                </button>
                <button
                  type="button"
                  onClick={() => setDossieAluno(null)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                >
                  <i className="fa-solid fa-xmark" />
                </button>
              </div>
            </div>

            {/* Abas do Dossiê */}
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'cadastro', label: 'Dados & PEI', icon: 'fa-solid fa-id-card' },
                { id: 'ocorrencias', label: `Ocorrências (${ocorrenciasSomenteDoAluno.length})`, icon: 'fa-solid fa-clipboard-list' },
                { id: 'tutorias', label: `Tutorias (${tutoriasDoAluno.length})`, icon: 'fa-solid fa-handshake-angle' },
                { id: 'busca-ativa', label: `Busca Ativa (${buscaAtivaDoAluno.length})`, icon: 'fa-solid fa-phone-volume' },
                { id: 'boletim', label: 'Boletim & Frequência', icon: 'fa-solid fa-graduation-cap' },
                ...(podeVerRelatorioPedagogico
                  ? [{ id: 'relatorio-ia', label: 'Relatório Pedagógico', icon: 'fa-solid fa-file-lines' }]
                  : [])
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDossieAba(t.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    dossieAba === t.id
                      ? t.id === 'relatorio-ia'
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : t.id === 'tutorias'
                          ? 'bg-cyan-700 text-white shadow-2xs'
                          : 'bg-white text-blue-950 shadow-2xs'
                      : t.id === 'relatorio-ia'
                        ? 'text-indigo-700 hover:bg-indigo-50'
                        : t.id === 'tutorias'
                          ? 'text-cyan-800 hover:bg-cyan-50'
                          : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <i className={t.icon} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* Corpo do Dossiê */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {dossieAba === 'cadastro' && (
                <form onSubmit={salvarCadastroDossie} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Nome Completo</label>
                      <input
                        type="text"
                        value={editForm.nome || ''}
                        onChange={(e) => setEditForm({ ...editForm, nome: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Turma</label>
                      <input
                        type="text"
                        value={editForm.turma || ''}
                        onChange={(e) => setEditForm({ ...editForm, turma: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold uppercase"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Situação</label>
                      <select
                        value={editForm.situacao || 'ATIVO'}
                        onChange={(e) => setEditForm({ ...editForm, situacao: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                      >
                        {OPCOES_STATUS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Segmento</label>
                      <select
                        value={editForm.segmento || 'ENSINO MÉDIO'}
                        onChange={(e) => setEditForm({ ...editForm, segmento: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                      >
                        <option value="ENSINO FUNDAMENTAL">ENSINO FUNDAMENTAL</option>
                        <option value="ENSINO MÉDIO">ENSINO MÉDIO</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Protagonismo (PJ)</label>
                      <select
                        value={editForm.protagonismo || ''}
                        onChange={(e) => setEditForm({ ...editForm, protagonismo: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                      >
                        <option value="">Nenhum</option>
                        {OPCOES_PROTAGONISMO.filter(Boolean).map((op) => (
                          <option key={op} value={op}>
                            {op}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Responsável Legal</label>
                      <input
                        type="text"
                        value={editForm.responsavel || ''}
                        onChange={(e) => setEditForm({ ...editForm, responsavel: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Telefone Principal</label>
                      <input
                        type="text"
                        value={editForm.telefone || ''}
                        onChange={(e) => setEditForm({ ...editForm, telefone: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Tutor {anoVigente}</label>
                      <input
                        type="text"
                        value={editForm.tutor || ''}
                        onChange={(e) => setEditForm({ ...editForm, tutor: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Projeto de Vida</label>
                      <input
                        type="text"
                        value={editForm.projetoVida || ''}
                        onChange={(e) => setEditForm({ ...editForm, projetoVida: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Eletiva</label>
                      <input
                        type="text"
                        value={editForm.eletiva || ''}
                        onChange={(e) => setEditForm({ ...editForm, eletiva: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Clube Juvenil</label>
                      <input
                        type="text"
                        value={editForm.clubeJuvenil || ''}
                        onChange={(e) => setEditForm({ ...editForm, clubeJuvenil: e.target.value })}
                        disabled={!podeEditar}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 flex-wrap">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.aee)}
                        onChange={(e) => setEditForm({ ...editForm, aee: e.target.checked })}
                        disabled={!podeEditar}
                        className="w-4 h-4 rounded text-purple-600"
                      />
                      <span>Estudante Público-Alvo AEE</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.recomposicao)}
                        onChange={(e) => setEditForm({ ...editForm, recomposicao: e.target.checked })}
                        disabled={!podeEditar}
                        className="w-4 h-4 rounded text-blue-600"
                      />
                      <span>Em Recomposição da Aprendizagem</span>
                    </label>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[11px] font-bold text-slate-600">Observações Pedagógicas</label>
                      {podeApagarDossie && String(editForm.observacoes || '').trim().length > 0 && (
                        <button
                          type="button"
                          onClick={solicitarLimparObservacoes}
                          className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer"
                        >
                          <i className="fa-solid fa-trash mr-1" />
                          Apagar observações
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={editForm.observacoes || ''}
                      onChange={(e) => setEditForm({ ...editForm, observacoes: e.target.value })}
                      disabled={!podeEditar}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>

                  {podeEditar && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      {podeApagarDossie ? (
                        <button
                          type="button"
                          onClick={solicitarExcluirEstudante}
                          className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-trash mr-1.5" />
                          Excluir Estudante / Dossiê
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="submit"
                        disabled={salvandoDossie}
                        className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                      >
                        {salvandoDossie ? 'Salvando...' : 'Salvar Alterações do Dossiê'}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {dossieAba === 'ocorrencias' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase text-slate-700">
                      Ocorrências do Estudante ({dossieHistoricoAnos ? 'Histórico Completo' : `Ano Letivo ${anoVigente}`})
                    </h4>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dossieHistoricoAnos}
                        onChange={(e) => setDossieHistoricoAnos(e.target.checked)}
                      />
                      <span>Ver histórico de anos anteriores</span>
                    </label>
                  </div>

                  {!isReadOnly && (
                    <form onSubmit={registrarOcorrenciaDossie} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                      <div className="text-xs font-extrabold text-slate-800">Registrar Nova Ocorrência / Atraso</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={ocTipo}
                          onChange={(e) => setOcTipo(e.target.value)}
                          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                        >
                          <option value="Ocorrência Disciplinar">Ocorrência Disciplinar</option>
                          <option value="Atraso">Atraso</option>
                          <option value="Saída Antecipada / Dispensa">Saída / Dispensa</option>
                          <option value="Encaminhamento">Encaminhamento</option>
                          <option value="Registro Pedagógico / Rotina">Registro Pedagógico</option>
                        </select>
                        <input
                          type="text"
                          value={ocDesc}
                          onChange={(e) => setOcDesc(e.target.value)}
                          placeholder="Descreva o fato..."
                          required
                          className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={ocEnc}
                          onChange={(e) => setOcEnc(e.target.value)}
                          placeholder="Encaminhamento (opcional)..."
                          className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                        <button
                          type="submit"
                          disabled={salvandoOc}
                          className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {salvandoOc ? 'Salvando...' : 'Registrar'}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOcNotificarGestao((prev) => !prev)}
                        className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          ocNotificarGestao
                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                            : 'bg-white hover:bg-amber-50/70 border-slate-200 text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2 text-xs font-bold">
                          <i className={`fa-solid fa-bell ${ocNotificarGestao ? 'text-rose-600' : 'text-amber-600'}`} />
                          <span>
                            {ocNotificarGestao
                              ? 'Gestão (Diretor e Vice-Diretor) será notificada!'
                              : 'Notificar Gestão (Diretor e Vice-Diretor) se for algo importante'}
                          </span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                            ocNotificarGestao ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {ocNotificarGestao ? 'Ativado' : 'Ativar'}
                        </span>
                      </button>
                    </form>
                  )}

                  {carregandoHistDossie ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      <i className="fa-solid fa-spinner animate-spin mr-1.5 text-blue-700" />
                      Carregando histórico de anos anteriores...
                    </p>
                  ) : ocorrenciasSomenteDoAluno.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">Nenhuma ocorrência registrada neste período.</p>
                  ) : (
                    <div className="space-y-2">
                      {ocorrenciasSomenteDoAluno.map((o) => {
                        const foiNotificado = o.notificarDirecao === true || o.notificarGestao === true;
                        const atendido = o.notificacaoAtendida === true || o.atendida === true || o.resolvida === true;
                        return (
                          <div key={o.id} className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-slate-900">
                                  {String(o.tipo || o.categoria || 'Registro').replace(/\s*\((?:IA|AI|Gerado por IA)\)\s*/gi, '').trim() || 'Registro'}
                                </span>
                                {foiNotificado && (
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                      atendido
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                                    }`}
                                  >
                                    <i className="fa-solid fa-bell mr-1" />
                                    {atendido ? 'Atendido pela Gestão' : 'Notificado à Gestão'}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-mono text-slate-500">
                                  {o.data || String(o.criadoEm || '').slice(0, 10)}
                                </span>
                                {podeEditarQualquerDossie && (
                                  <button
                                    type="button"
                                    onClick={() => abrirEdicaoOcorrenciaOuTutoria(o, false)}
                                    className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 text-[10px] font-bold cursor-pointer transition-colors"
                                    title="Editar ocorrência"
                                  >
                                    <i className="fa-solid fa-pen mr-1" />
                                    Editar
                                  </button>
                                )}
                                {podeApagarDossie && (
                                  <button
                                    type="button"
                                    onClick={() => solicitarExclusaoOcorrenciaOuTutoria(o, false)}
                                    className="px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10px] font-bold cursor-pointer transition-colors"
                                    title="Apagar ocorrência do dossiê"
                                  >
                                    <i className="fa-solid fa-trash mr-1" />
                                    Apagar
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-slate-700 whitespace-pre-line">{o.descricao}</p>
                            {o.encaminhamento && <p className="text-blue-800 font-semibold">Encaminhamento: {o.encaminhamento}</p>}
                            {o.registradoPor && (
                              <p className="text-[10px] text-slate-400">Registrado por: {o.registradoPor}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {dossieAba === 'tutorias' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase text-cyan-900">
                      Acompanhamento de Tutoria ({dossieHistoricoAnos ? 'Histórico Completo' : `Ano Letivo ${anoVigente}`})
                    </h4>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dossieHistoricoAnos}
                        onChange={(e) => setDossieHistoricoAnos(e.target.checked)}
                      />
                      <span>Ver histórico de anos anteriores</span>
                    </label>
                  </div>

                  {!isReadOnly && (
                    <form onSubmit={registrarTutoriaDossie} className="p-3.5 bg-cyan-50/70 rounded-xl border border-cyan-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-cyan-950">
                          <i className="fa-solid fa-handshake-angle mr-1.5 text-cyan-700" />
                          Registrar Nova Tutoria / Acolhimento
                        </div>
                        {obterTutorAno(dossieAluno, anoVigente) && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-cyan-200 text-cyan-900">
                            Tutor: {obterTutorAno(dossieAluno, anoVigente)}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={tutTema}
                        onChange={(e) => setTutTema(e.target.value)}
                        placeholder="Tema / Pauta da tutoria (ex: Projeto de Vida, Organização de Estudos, Acolhimento)..."
                        className="w-full px-3 py-2 bg-white border border-cyan-200 rounded-lg text-xs font-semibold"
                      />
                      <textarea
                        rows={2}
                        value={tutDesc}
                        onChange={(e) => setTutDesc(e.target.value)}
                        placeholder="Relato do atendimento de tutoria..."
                        required
                        className="w-full px-3 py-2 bg-white border border-cyan-200 rounded-lg text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={tutEnc}
                          onChange={(e) => setTutEnc(e.target.value)}
                          placeholder="Combinados / Encaminhamento (opcional)..."
                          className="flex-1 px-3 py-2 bg-white border border-cyan-200 rounded-lg text-xs"
                        />
                        <button
                          type="submit"
                          disabled={salvandoTut}
                          className="px-4 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {salvandoTut ? 'Salvando...' : 'Salvar Tutoria'}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTutNotificarGestao((prev) => !prev)}
                        className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          tutNotificarGestao
                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                            : 'bg-white hover:bg-amber-50/70 border-cyan-200 text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2 text-xs font-bold">
                          <i className={`fa-solid fa-bell ${tutNotificarGestao ? 'text-rose-600' : 'text-amber-600'}`} />
                          <span>
                            {tutNotificarGestao
                              ? 'Gestão (Diretor e Vice-Diretor) será notificada!'
                              : 'Notificar Gestão (Diretor e Vice-Diretor) se houver ponto importante'}
                          </span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                            tutNotificarGestao ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {tutNotificarGestao ? 'Ativado' : 'Ativar'}
                        </span>
                      </button>
                    </form>
                  )}

                  {carregandoHistDossie ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      <i className="fa-solid fa-spinner animate-spin mr-1.5 text-cyan-700" />
                      Carregando histórico de tutorias...
                    </p>
                  ) : tutoriasDoAluno.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">Nenhuma tutoria registrada neste período.</p>
                  ) : (
                    <div className="space-y-2">
                      {tutoriasDoAluno.map((t) => {
                        const foiNotificado = t.notificarDirecao === true || t.notificarGestao === true;
                        const atendido = t.notificacaoAtendida === true || t.atendida === true || t.resolvida === true;
                        return (
                          <div key={t.id} className="p-3 rounded-xl border border-cyan-200/80 bg-white text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-cyan-950">
                                  {t.titulo || t.tema || t.tipo || 'Tutoria e Acolhimento'}
                                </span>
                                {t.subtipo && (
                                  <span className="px-2 py-0.5 rounded-md bg-cyan-50 text-cyan-900 border border-cyan-200 text-[10px] font-bold">
                                    {t.subtipo}
                                  </span>
                                )}
                                {foiNotificado && (
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                      atendido
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                                    }`}
                                  >
                                    <i className="fa-solid fa-bell mr-1" />
                                    {atendido ? 'Atendido pela Gestão' : 'Notificado à Gestão'}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-mono text-slate-500">
                                  {t.data || String(t.criadoEm || '').slice(0, 10)}
                                </span>
                                {podeEditarQualquerDossie && (
                                  <button
                                    type="button"
                                    onClick={() => abrirEdicaoOcorrenciaOuTutoria(t, true)}
                                    className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 text-[10px] font-bold cursor-pointer transition-colors"
                                    title="Editar tutoria"
                                  >
                                    <i className="fa-solid fa-pen mr-1" />
                                    Editar
                                  </button>
                                )}
                                {podeApagarDossie && (
                                  <button
                                    type="button"
                                    onClick={() => solicitarExclusaoOcorrenciaOuTutoria(t, true)}
                                    className="px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10px] font-bold cursor-pointer transition-colors"
                                    title="Apagar tutoria do dossiê"
                                  >
                                    <i className="fa-solid fa-trash mr-1" />
                                    Apagar
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-slate-700 whitespace-pre-line">{t.descricao}</p>
                            {t.encaminhamento && <p className="text-cyan-900 font-semibold">Combinados: {t.encaminhamento}</p>}
                            {(t.tutor || t.registradoPor) && (
                              <p className="text-[10px] text-slate-400">
                                {t.tutor ? `Tutor: ${t.tutor}` : ''}
                                {t.tutor && t.registradoPor ? ' · ' : ''}
                                {t.registradoPor ? `Registrado por: ${t.registradoPor}` : ''}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {dossieAba === 'busca-ativa' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase text-slate-700">
                      Acompanhamento de Busca Ativa ({dossieHistoricoAnos ? 'Histórico' : anoVigente})
                    </h4>
                    <div className="flex items-center gap-3">
                      {normalizarTelefoneWhatsApp(dossieAluno.telefone || dossieAluno.telefone2) && (
                        <a
                          href={`https://wa.me/${normalizarTelefoneWhatsApp(dossieAluno.telefone || dossieAluno.telefone2)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <i className="fa-brands fa-whatsapp" />
                          <span>Chamar Família</span>
                        </a>
                      )}
                      <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dossieHistoricoAnos}
                          onChange={(e) => setDossieHistoricoAnos(e.target.checked)}
                        />
                        <span>Ver histórico anterior</span>
                      </label>
                    </div>
                  </div>

                  {!isReadOnly && (
                    <form onSubmit={registrarContatoBuscaAtiva} className="p-3.5 bg-rose-50/60 rounded-xl border border-rose-200 space-y-2.5">
                      <div className="text-xs font-extrabold text-rose-950">Registrar Contato com a Família</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={baMeio}
                          onChange={(e) => setBaMeio(e.target.value)}
                          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                        >
                          <option value="WhatsApp">WhatsApp</option>
                          <option value="Ligação Telefônica">Ligação Telefônica</option>
                          <option value="Reunião Presencial">Reunião Presencial</option>
                          <option value="Visita Domiciliar">Visita Domiciliar</option>
                          <option value="Conselho Tutelar / Rede">Conselho Tutelar / Rede</option>
                        </select>
                        <select
                          value={baStatus}
                          onChange={(e) => setBaStatus(e.target.value)}
                          className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                        >
                          <option value="Em Acompanhamento">Em Acompanhamento</option>
                          <option value="Sem Retorno">Sem Retorno</option>
                          <option value="Encaminhado ao Conselho Tutelar">Encaminhado ao Conselho Tutelar</option>
                          <option value="Resolvido">Resolvido / Retornou às aulas</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={baResumo}
                        onChange={(e) => setBaResumo(e.target.value)}
                        placeholder="Resumo do contato com o responsável..."
                        required
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={salvandoBa}
                          className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {salvandoBa ? 'Salvando...' : 'Salvar Contato'}
                        </button>
                      </div>
                    </form>
                  )}

                  {carregandoHistDossie ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      <i className="fa-solid fa-spinner animate-spin mr-1.5 text-blue-700" />
                      Carregando histórico de Busca Ativa...
                    </p>
                  ) : buscaAtivaDoAluno.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      Nenhum registro de Busca Ativa neste período.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {buscaAtivaDoAluno.map((b) => (
                        <div key={b.id} className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-rose-900">
                              {b.meio || 'Contato'} · {b.status || 'Registrado'}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-mono text-slate-500">
                                {formatarDataBr(b.data || b.criadoEm)}
                              </span>
                              {podeEditarQualquerDossie && (
                                <button
                                  type="button"
                                  onClick={() => abrirEdicaoBuscaAtiva(b)}
                                  className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 text-[10px] font-bold cursor-pointer transition-colors"
                                  title="Editar registro de Busca Ativa"
                                >
                                  <i className="fa-solid fa-pen mr-1" />
                                  Editar
                                </button>
                              )}
                              {podeApagarDossie && (
                                <button
                                  type="button"
                                  onClick={() => solicitarExclusaoBuscaAtiva(b)}
                                  className="px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10px] font-bold cursor-pointer transition-colors"
                                  title="Apagar registro de Busca Ativa"
                                >
                                  <i className="fa-solid fa-trash mr-1" />
                                  Apagar
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-slate-700">{b.resumo || b.observacao}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {dossieAba === 'boletim' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-slate-500">Frequência Atual ({anoVigente})</div>
                      <div className="text-lg font-black text-slate-900">
                        {extrairFreqAtualValida(dossieAluno, anoVigente) === null
                          ? 'Sem informação'
                          : `${extrairFreqAtualValida(dossieAluno, anoVigente)}%`}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {podeApagarDossie && extrairFreqAtualValida(dossieAluno, anoVigente) !== null && (
                        <button
                          type="button"
                          onClick={solicitarLimparFrequencia}
                          className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-trash mr-1.5" />
                          Limpar Frequência
                        </button>
                      )}
                      {podeApagarDossie && boletimConsolidado.length > 0 && (
                        <button
                          type="button"
                          onClick={solicitarLimparBoletim}
                          className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-trash mr-1.5" />
                          Limpar Boletim
                        </button>
                      )}
                      {podeEditar && (
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof (window as any).abrirModalImportarBoletimPDFGlobal === 'function') {
                              (window as any).abrirModalImportarBoletimPDFGlobal(dossieAluno.ra);
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer"
                        >
                          <i className="fa-solid fa-file-pdf mr-1.5" />
                          Importar Boletim PDF (SED)
                        </button>
                      )}
                    </div>
                  </div>

                  {boletimConsolidado.length > 0 ? (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2.5">Disciplina</th>
                            <th className="px-3 py-2.5 text-center">1º Bim</th>
                            <th className="px-3 py-2.5 text-center">2º Bim</th>
                            <th className="px-3 py-2.5 text-center">3º Bim</th>
                            <th className="px-3 py-2.5 text-center">4º Bim</th>
                            <th className="px-3 py-2.5 text-center">Final</th>
                            {(podeEditarQualquerDossie || podeApagarDossie) && (
                              <th className="px-3 py-2.5 text-right w-28">Ações</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {boletimConsolidado.map((linha) => (
                            <tr key={linha.disciplina}>
                              <td className="px-3 py-2 font-bold text-slate-800">{linha.disciplina}</td>
                              <td className="px-3 py-2 text-center">{linha.b1 || '—'}</td>
                              <td className="px-3 py-2 text-center">{linha.b2 || '—'}</td>
                              <td className="px-3 py-2 text-center">{linha.b3 || '—'}</td>
                              <td className="px-3 py-2 text-center">{linha.b4 || '—'}</td>
                              <td className="px-3 py-2 text-center font-bold text-blue-900">{linha.final || '—'}</td>
                              {(podeEditarQualquerDossie || podeApagarDossie) && (
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {podeEditarQualquerDossie && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditNotaState({
                                            disciplina: linha.disciplina,
                                            b1: linha.b1,
                                            b2: linha.b2,
                                            b3: linha.b3,
                                            b4: linha.b4,
                                            final: linha.final
                                          })
                                        }
                                        className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 text-[10px] font-bold cursor-pointer transition-colors"
                                        title={`Editar notas de ${linha.disciplina}`}
                                      >
                                        <i className="fa-solid fa-pen" />
                                      </button>
                                    )}
                                    {podeApagarDossie && (
                                      <button
                                        type="button"
                                        onClick={() => solicitarExclusaoDisciplinaBoletim(linha.disciplina)}
                                        className="px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10px] font-bold cursor-pointer transition-colors"
                                        title={`Remover ${linha.disciplina} do boletim`}
                                      >
                                        <i className="fa-solid fa-trash" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 text-center py-6">
                      Nenhuma nota bimestral lançada para {anoVigente} ainda. Suba o Mapão do Conselho ou importe o Boletim PDF (SED).
                    </p>
                  )}
                </div>
              )}

              {dossieAba === 'relatorio-ia' && podeVerRelatorioPedagogico && (
                <RelatorioPedagogicoIATab
                  aluno={dossieAluno}
                  anoVigente={anoVigente}
                  ocorrenciasCount={ocorrenciasDoAluno.length}
                  buscaAtivaCount={buscaAtivaDoAluno.length}
                  isReadOnly={isReadOnly}
                  onSalvarNoHistorico={salvarRelatorioIaNoDossie}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edição de Ocorrência / Tutoria no Dossiê (Gestão) */}
      {editOcState && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={salvarEdicaoOcorrenciaOuTutoria}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between ${editOcState.ehTutoria ? 'bg-cyan-50 border-cyan-200' : 'bg-amber-50 border-amber-200'}`}>
              <h3 className={`text-sm font-black ${editOcState.ehTutoria ? 'text-cyan-950' : 'text-amber-950'}`}>
                <i className="fa-solid fa-pen mr-2" />
                {editOcState.ehTutoria ? 'Editar Registro de Tutoria' : 'Editar Ocorrência / Registro'}
              </h3>
              <button
                type="button"
                onClick={() => setEditOcState(null)}
                className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {editOcState.ehTutoria ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tema / Pauta da Tutoria</label>
                  <input
                    type="text"
                    value={editOcState.tema}
                    onChange={(e) => setEditOcState({ ...editOcState, tema: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Tipo</label>
                    <select
                      value={editOcState.tipo}
                      onChange={(e) => setEditOcState({ ...editOcState, tipo: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    >
                      <option value="Ocorrência Disciplinar">Ocorrência Disciplinar</option>
                      <option value="Atraso">Atraso</option>
                      <option value="Saída Antecipada / Dispensa">Saída / Dispensa</option>
                      <option value="Encaminhamento">Encaminhamento</option>
                      <option value="Conviva SP">Registro Conviva SP</option>
                      <option value="Registro Pedagógico / Rotina">Registro Pedagógico</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Gravidade</label>
                    <select
                      value={editOcState.gravidade}
                      onChange={(e) => setEditOcState({ ...editOcState, gravidade: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    >
                      <option value="Baixa">Baixa</option>
                      <option value="Média">Média</option>
                      <option value="Alta">Alta</option>
                      <option value="Gravíssima">Gravíssima</option>
                    </select>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Data</label>
                  <input
                    type="date"
                    value={editOcState.data}
                    onChange={(e) => setEditOcState({ ...editOcState, data: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Horário</label>
                  <input
                    type="time"
                    value={editOcState.horario}
                    onChange={(e) => setEditOcState({ ...editOcState, horario: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Relato / Descrição *</label>
                <textarea
                  rows={4}
                  required
                  value={editOcState.descricao}
                  onChange={(e) => setEditOcState({ ...editOcState, descricao: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {editOcState.ehTutoria ? 'Combinados / Encaminhamento' : 'Encaminhamento'}
                </label>
                <input
                  type="text"
                  value={editOcState.encaminhamento}
                  onChange={(e) => setEditOcState({ ...editOcState, encaminhamento: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <button
                type="button"
                onClick={() => setEditOcState({ ...editOcState, notificarGestao: !editOcState.notificarGestao })}
                className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                  editOcState.notificarGestao ? 'bg-rose-50 border-rose-300 text-rose-900' : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <span className="font-bold">
                  <i className={`fa-solid fa-bell mr-1.5 ${editOcState.notificarGestao ? 'text-rose-600' : 'text-amber-600'}`} />
                  Notificar Gestão (Diretor e Vice-Diretor)
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${editOcState.notificarGestao ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {editOcState.notificarGestao ? 'Sim' : 'Não'}
                </span>
              </button>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={salvandoEditOc}
                onClick={() => setEditOcState(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEditOc}
                className="px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {salvandoEditOc ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Edição de Busca Ativa no Dossiê (Gestão) */}
      {editBaState && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={salvarEdicaoBuscaAtiva}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <h3 className="text-sm font-black text-rose-950">
                <i className="fa-solid fa-pen mr-2" />
                Editar Contato de Busca Ativa
              </h3>
              <button
                type="button"
                onClick={() => setEditBaState(null)}
                className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Meio</label>
                  <select
                    value={editBaState.meio}
                    onChange={(e) => setEditBaState({ ...editBaState, meio: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Ligação Telefônica">Ligação Telefônica</option>
                    <option value="Reunião Presencial">Reunião Presencial</option>
                    <option value="Visita Domiciliar">Visita Domiciliar</option>
                    <option value="Conselho Tutelar / Rede">Conselho Tutelar / Rede</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                  <select
                    value={editBaState.status}
                    onChange={(e) => setEditBaState({ ...editBaState, status: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="Em Acompanhamento">Em Acompanhamento</option>
                    <option value="Sem Retorno">Sem Retorno</option>
                    <option value="Encaminhado ao Conselho Tutelar">Encaminhado ao Conselho Tutelar</option>
                    <option value="Resolvido">Resolvido / Retornou às aulas</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Data</label>
                  <input
                    type="date"
                    value={editBaState.data}
                    onChange={(e) => setEditBaState({ ...editBaState, data: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Resumo do contato *</label>
                <textarea
                  rows={4}
                  required
                  value={editBaState.resumo}
                  onChange={(e) => setEditBaState({ ...editBaState, resumo: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={salvandoEditBa}
                onClick={() => setEditBaState(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEditBa}
                className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {salvandoEditBa ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Edição de Notas do Boletim no Dossiê (Gestão) */}
      {editNotaState && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={salvarEdicaoNotaBoletim}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between">
              <h3 className="text-sm font-black text-indigo-950">
                <i className="fa-solid fa-pen mr-2" />
                Editar Notas — {editNotaState.disciplina}
              </h3>
              <button
                type="button"
                onClick={() => setEditNotaState(null)}
                className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-5 gap-2 text-xs">
              {(
                [
                  ['b1', '1º Bim'],
                  ['b2', '2º Bim'],
                  ['b3', '3º Bim'],
                  ['b4', '4º Bim'],
                  ['final', 'Final']
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1 text-center">{label}</label>
                  <input
                    type="text"
                    value={editNotaState[field]}
                    onChange={(e) => setEditNotaState({ ...editNotaState, [field]: e.target.value })}
                    placeholder="—"
                    className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-lg text-center font-bold"
                  />
                </div>
              ))}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={salvandoEditNota}
                onClick={() => setEditNotaState(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEditNota}
                className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {salvandoEditNota ? 'Salvando...' : 'Salvar Notas'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de Confirmação de Exclusão no Dossiê (Gestão) */}
      {confirmExclusao && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-rose-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <i className="fa-solid fa-triangle-exclamation" />
              </div>
              <h3 className="text-sm font-black text-rose-950">{confirmExclusao.titulo}</h3>
            </div>
            <div className="p-5 text-xs text-slate-700 leading-relaxed">
              {confirmExclusao.descricao}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={excluindoItem}
                onClick={() => setConfirmExclusao(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindoItem}
                onClick={executarConfirmExclusao}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                <i className={`fa-solid ${excluindoItem ? 'fa-spinner fa-spin' : 'fa-trash'} mr-1.5`} />
                {excluindoItem ? 'Apagando...' : 'Sim, apagar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Novo Aluno */}
      {modalNovoAluno && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">Cadastrar Novo Estudante</h3>
              <button
                type="button"
                onClick={() => setModalNovoAluno(false)}
                className="w-8 h-8 rounded-lg bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <form onSubmit={criarNovoAluno} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">RA *</label>
                  <input
                    type="text"
                    required
                    value={novoAluno.ra}
                    onChange={(e) => setNovoAluno({ ...novoAluno, ra: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Turma *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 1º A"
                    value={novoAluno.turma}
                    onChange={(e) => setNovoAluno({ ...novoAluno, turma: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl uppercase font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={novoAluno.nome}
                  onChange={(e) => setNovoAluno({ ...novoAluno, nome: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Segmento</label>
                  <select
                    value={novoAluno.segmento}
                    onChange={(e) => setNovoAluno({ ...novoAluno, segmento: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="ENSINO FUNDAMENTAL">Ensino Fundamental</option>
                    <option value="ENSINO MÉDIO">Ensino Médio</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tutor</label>
                  <input
                    type="text"
                    value={novoAluno.tutor}
                    onChange={(e) => setNovoAluno({ ...novoAluno, tutor: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Responsável</label>
                  <input
                    type="text"
                    value={novoAluno.responsavel}
                    onChange={(e) => setNovoAluno({ ...novoAluno, responsavel: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={novoAluno.telefone}
                    onChange={(e) => setNovoAluno({ ...novoAluno, telefone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalNovoAluno(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoNovo}
                  className="px-5 py-2 rounded-xl bg-blue-900 text-white font-black cursor-pointer disabled:opacity-60"
                >
                  {salvandoNovo ? 'Cadastrando...' : 'Cadastrar Estudante'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db, collection, getDocs, setDoc, addDoc, doc, onSnapshot } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { notifyCollectionChanged } from '../lib/mongoDatabaseBridge';
import { obterUsuarioAtivoCompleto, isPerfilSomenteLeitura } from '../modules/authHelper';
import { isAlunoAtivo } from '../utils';
import { checkDayStatus, DayStatusResult } from './agendaConstants';
import { obterAnoLetivoVigente, ehRegistroDoAnoVigente } from '../modules/anoLetivoHelper';
import { inferirSegmento } from '../modules/inteligenciaDataEngine';

type StatusPresenca = 'presente' | 'atrasado' | 'saida_antecipada' | 'falta' | 'licenca';
type OrigemRegistro = 'manual' | 'dispensa' | 'atraso_ocorrencia' | 'saida_ocorrencia' | 'pendente';

interface RegistroPresencaItem {
  status: StatusPresenca;
  horarioAtraso?: string;
  horarioSaida?: string;
  motivoSaida?: string;
  responsavelSaida?: string;
  motivoLicenca?: string;
  verificado?: boolean;
  manualOverride?: boolean;
  origem?: OrigemRegistro;
  atualizadoEm?: string;
  dataReferencia?: string;
}

const AUTO_SAVE_INTERVAL_MS = 3 * 60 * 1000; // 3 minutos
const SYNC_REMOTO_INTERVAL_MS = 45 * 1000; // 45 segundos para enxergar alterações de outros gestores

interface DispensaPeriodo {
  dataInicio: string;
  dataFim: string;
  motivo: string;
  descricao?: string;
  registradoPor?: string;
}

interface AtrasoDiaInfo {
  horario: string;
  descricao?: string;
  registradoPor?: string;
}

interface SaidaAntecipadaDiaInfo {
  horario: string;
  motivo?: string;
  responsavel?: string;
  descricao?: string;
  registradoPor?: string;
}

interface AlunoPresenca {
  id: string;
  ra: string;
  nome: string;
  turma: string;
  segmento: string;
  tutor: string;
  telefone: string;
  status: StatusPresenca;
  verificado: boolean;
  origem: OrigemRegistro;
  horarioAtraso: string;
  horarioSaida: string;
  motivoSaida: string;
  responsavelSaida: string;
  motivoLicenca: string;
  dispensaAtiva?: DispensaPeriodo | null;
  atrasoOcorrencia?: AtrasoDiaInfo | null;
  saidaOcorrencia?: SaidaAntecipadaDiaInfo | null;
  faltasTotais: number;
  licencasAfastamentos: number;
  faltasEfetivas: number;
  atrasosAcumulados: number;
  atrasosBrutos: number;
  atrasosConsecutivos: number;
  faltasConsecutivas: number;
}

function normalizarRaChave(val: unknown): string {
  return String(val || '').replace(/\D/g, '');
}

function normalizarRaLookup(val: unknown): string {
  const clean = normalizarRaChave(val);
  return clean.replace(/^0+/, '') || clean;
}

function toLocalYmd(raw: unknown): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/');
    return `${y}-${m}-${d}`;
  }
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s.slice(0, 10))) {
    return s.slice(0, 10);
  }
  const embedded = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (embedded) return embedded[1];
  return '';
}

function normalizarStatusPresencaRegistro(raw: unknown): StatusPresenca {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'falta' || s === 'f' || s === 'ausente') return 'falta';
  if (s === 'atrasado' || s === 'atraso' || s === 'a') return 'atrasado';
  if (
    s === 'saida_antecipada' ||
    s === 'saída_antecipada' ||
    s === 'saida antecipada' ||
    s === 'saída antecipada' ||
    s === 'saida' ||
    s === 'saída' ||
    s === 's'
  ) {
    return 'saida_antecipada';
  }
  if (
    s === 'licenca' ||
    s === 'licença' ||
    s === 'j' ||
    s === 'l' ||
    s === 'd' ||
    s === 'justificada' ||
    s === 'dispensa' ||
    s === 'atestado' ||
    s === 'atestado_medico' ||
    s === 'isento'
  ) {
    return 'licenca';
  }
  return 'presente';
}

function extrairDataIsoChamada(docChamada: any): string {
  if (!docChamada || typeof docChamada !== 'object') return '';
  return toLocalYmd(docChamada.data || docChamada.dataChamada || docChamada.id);
}

function normalizarMapaRegistrosChamada(rawRegistros: any): Record<string, RegistroPresencaItem> {
  const out: Record<string, RegistroPresencaItem> = {};
  if (!rawRegistros || typeof rawRegistros !== 'object' || Array.isArray(rawRegistros)) return out;
  Object.entries(rawRegistros).forEach(([raRaw, val]: [string, any]) => {
    const raKey = normalizarRaChave(raRaw);
    if (!raKey) return;
    if (typeof val === 'string') {
      out[raKey] = {
        status: normalizarStatusPresencaRegistro(val),
        verificado: true,
        manualOverride: true,
        origem: 'manual'
      };
    } else if (val && typeof val === 'object') {
      out[raKey] = {
        ...val,
        status: normalizarStatusPresencaRegistro(val.status),
        verificado: val.verificado !== undefined ? Boolean(val.verificado) : true
      };
    }
  });
  return out;
}

function formatarDataBr(ymd: string): string {
  if (!ymd || !ymd.includes('-')) return ymd;
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

function formatarDiaCurtoBr(ymd: string): string {
  if (!ymd || !ymd.includes('-')) return ymd;
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

function extrairHoraAtraso(oc: any): string {
  const direto = oc?.horarioAtraso || oc?.horaRealAtraso || oc?.horaAtraso;
  if (direto && /^\d{1,2}:\d{2}/.test(String(direto).trim())) {
    return String(direto).trim().slice(0, 5);
  }
  const desc = String(oc?.descricao || '');
  const match = desc.match(/(?:chegada(?:\s+às)?|às)\s*(\d{1,2}:\d{2})/i);
  if (match?.[1]) {
    return match[1].padStart(5, '0');
  }
  const rawDt = String(oc?.data || '');
  if (rawDt.includes('T')) {
    const dt = new Date(rawDt);
    if (!isNaN(dt.getTime())) {
      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    }
  }
  return '07:15';
}

function turmaSortRank(turmaStr: string): [number, string] {
  const norm = String(turmaStr || '').toUpperCase().trim();
  const match = norm.match(/^(\d{1,2})\s*(º|°|ª|A|B|C|D|E)?/);
  if (!match) return [999, norm];
  const num = parseInt(match[1], 10);
  const isEnsinoMedio =
    norm.includes('SÉRIE') ||
    norm.includes('SERIE') ||
    norm.includes('EM') ||
    norm.includes('ª') ||
    (num >= 1 && num <= 3);
  if (num >= 6 && num <= 9 && !isEnsinoMedio) {
    return [num, norm];
  }
  if (isEnsinoMedio && num >= 1 && num <= 3) {
    return [10 + num, norm];
  }
  return [50 + num, norm];
}

function compararTurmas(a: string, b: string): number {
  const [rA, sA] = turmaSortRank(a);
  const [rB, sB] = turmaSortRank(b);
  if (rA !== rB) return rA - rB;
  return sA.localeCompare(sB, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function extrairHoraSaida(oc: any): string {
  const direto = oc?.horarioSaida || oc?.horaSaida || oc?.horario;
  if (direto && /^\d{1,2}:\d{2}/.test(String(direto).trim())) {
    return String(direto).trim().slice(0, 5);
  }
  const desc = String(oc?.descricao || '');
  const match = desc.match(/(?:sa[ií]da(?:\s+antecipada)?(?:\s+às)?|às)\s*(\d{1,2}:\d{2})/i);
  if (match?.[1]) {
    return match[1].padStart(5, '0');
  }
  return '11:30';
}

function isOcorrenciaSaidaAntecipadaValid(oc: any): boolean {
  if (!oc) return false;
  if (String(oc.origem || '').toUpperCase() === 'ATA_ESCOLAR') return false;
  if (oc.isAtestado === true) return false;
  const tipo = String(oc.tipo || '').trim().toUpperCase();
  const cat = String(oc.categoria || '').trim().toUpperCase();
  if (tipo.includes('ATESTADO') || cat.includes('ATESTADO') || tipo.includes('AFASTAMENTO') || tipo.includes('LICENÇA') || tipo.includes('LICENCA')) {
    return false;
  }
  if (oc.isSaidaAntecipada === true) return true;
  return (
    tipo.includes('SAÍDA ANTECIPADA') ||
    tipo.includes('SAIDA ANTECIPADA') ||
    tipo.includes('SAIDA_ANTECIPADA') ||
    cat.includes('SAÍDA ANTECIPADA') ||
    cat.includes('SAIDA ANTECIPADA')
  );
}

function isOcorrenciaDispensaValid(oc: any): boolean {
  if (!oc) return false;
  if (oc.isSaidaAntecipada === true && oc.isAtestado !== true) return false;
  const hasAnyDate = Boolean(oc.dataInicio || oc.dataFim || oc.data || oc.createdAt || oc.criadoEm);
  if ((oc.isAtestado === true || oc.isDispensa === true) && hasAnyDate) return true;
  const tipo = String(oc.tipo || oc.categoria || '').toUpperCase();
  if (
    (tipo.includes('SAÍDA ANTECIPADA') || tipo.includes('SAIDA ANTECIPADA') || tipo.includes('SAIDA_ANTECIPADA')) &&
    !tipo.includes('ATESTADO') &&
    !tipo.includes('AFASTAMENTO') &&
    !tipo.includes('LICENÇA') &&
    !tipo.includes('LICENCA')
  ) {
    return false;
  }
  return (
    (tipo.includes('ATESTADO') ||
      tipo.includes('LICENÇA') ||
      tipo.includes('LICENCA') ||
      tipo.includes('DISPENSA') ||
      tipo.includes('AFASTAMENTO')) &&
    hasAnyDate
  );
}

function isOcorrenciaAtrasoValid(oc: any): boolean {
  if (!oc || isOcorrenciaDispensaValid(oc) || isOcorrenciaSaidaAntecipadaValid(oc)) return false;
  if (String(oc.origem || '').toUpperCase() === 'ATA_ESCOLAR') return false;
  const tipo = String(oc.tipo || '').trim().toUpperCase();
  const cat = String(oc.categoria || '').trim().toUpperCase();
  if (tipo || cat) {
    return tipo.includes('ATRASO') || cat.includes('ATRASO');
  }
  return oc.isAtraso === true;
}

export default function PresencaDiariaIA() {
  const [ANO_LETIVO_OPERACAO, setAnoLetivoOperacao] = useState<string>(() => String(obterAnoLetivoVigente()));
  useEffect(() => {
    const syncAno = (e: any) => {
      const novo = e?.detail ? String(e.detail) : String(obterAnoLetivoVigente());
      setAnoLetivoOperacao(novo);
    };
    window.addEventListener('clovis_ano_letivo_changed', syncAno);
    return () => window.removeEventListener('clovis_ano_letivo_changed', syncAno);
  }, []);

  const hojeIso = useMemo(() => {
    const dt = new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  // Sempre iniciar na data de HOJE para nunca abrir chamada antiga de outro dia por acidente
  const [dataSelecionada, setDataSelecionada] = useState<string>(() => hojeIso);

  const [segmentoSelecionado, setSegmentoSelecionado] = useState<'TODOS' | 'Ensino Fundamental' | 'Ensino Médio'>('TODOS');
  const [turmaSelecionada, setTurmaSelecionada] = useState<string>('TODAS');
  const [filtroBusca, setFiltroBusca] = useState<string>('');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');
  const [turmasRecolhidas, setTurmasRecolhidas] = useState<Record<string, boolean>>({});
  const [forcarChamadaDiaNaoLetivo, setForcarChamadaDiaNaoLetivo] = useState(false);

  const [alunosBase, setAlunosBase] = useState<any[]>([]);
  const [eventosAgenda, setEventosAgenda] = useState<any[]>(() =>
    Array.isArray((window as any).eventosCache) ? (window as any).eventosCache : []
  );
  const [ocorrenciasLista, setOcorrenciasLista] = useState<any[]>(() =>
    Array.isArray((window as any).ocorrenciasCache) ? (window as any).ocorrenciasCache : []
  );

  const [registrosPresenca, setRegistrosPresenca] = useState<Record<string, RegistroPresencaItem>>({});
  const [registrosDataCarregada, setRegistrosDataCarregada] = useState<string | null>(null);
  const [carregandoDia, setCarregandoDia] = useState<boolean>(true);
  const [ultimoSalvamentoTexto, setUltimoSalvamentoTexto] = useState<string>('');
  const [statusSalvamentoDoc, setStatusSalvamentoDoc] = useState<'rascunho' | 'em_andamento' | 'concluida'>('rascunho');

  const [historicoChamadas, setHistoricoChamadas] = useState<any[]>([]);
  const [licencasAjuste, setLicencasAjuste] = useState<Record<string, number>>({});

  // Modais rápidos: Lançamento de Saída Antecipada e Atestado Médico direto na Presença Diária
  const [modalSaidaAberto, setModalSaidaAberto] = useState(false);
  const [buscaAlunoSaida, setBuscaAlunoSaida] = useState('');
  const [alunoSaidaSel, setAlunoSaidaSel] = useState<any | null>(null);
  const [horarioSaidaForm, setHorarioSaidaForm] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [motivoSaidaForm, setMotivoSaidaForm] = useState('Responsável veio buscar');
  const [responsavelSaidaForm, setResponsavelSaidaForm] = useState('');
  const [obsSaidaForm, setObsSaidaForm] = useState('');
  const [salvandoSaidaForm, setSalvandoSaidaForm] = useState(false);

  const [modalAtestadoAberto, setModalAtestadoAberto] = useState(false);
  const [buscaAlunoAtestado, setBuscaAlunoAtestado] = useState('');
  const [alunoAtestadoSel, setAlunoAtestadoSel] = useState<any | null>(null);
  const [dataInicioAtestado, setDataInicioAtestado] = useState(() => hojeIso);
  const [dataFimAtestado, setDataFimAtestado] = useState(() => hojeIso);
  const [motivoAtestadoForm, setMotivoAtestadoForm] = useState('Atestado Médico');
  const [cidCrmAtestado, setCidCrmAtestado] = useState('');
  const [obsAtestadoForm, setObsAtestadoForm] = useState('');
  const [salvandoAtestadoForm, setSalvandoAtestadoForm] = useState(false);

  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [estadoAutoSave, setEstadoAutoSave] = useState<'ocioso' | 'aguardando' | 'salvando' | 'salvo' | 'erro'>('ocioso');
  const [qtdAlteracoesPendentes, setQtdAlteracoesPendentes] = useState<number>(0);

  // Modais
  const [modalWhatsappAberto, setModalWhatsappAberto] = useState(false);
  const [textoMensagemWhatsapp, setTextoMensagemWhatsapp] = useState('');
  const [tomComunicado, setTomComunicado] = useState<'acolhedor' | 'padrao' | 'urgente'>('acolhedor');
  const [origemMensagemIa, setOrigemMensagemIa] = useState<'gemini' | 'fallback' | null>(null);
  const [gerandoMensagemIa, setGerandoMensagemIa] = useState(false);

  const [modalIaAnaliseAberto, setModalIaAnaliseAberto] = useState(false);
  const [analiseIaDados, setAnaliseIaDados] = useState<any | null>(null);
  const [gerandoAnaliseIa, setGerandoAnaliseIa] = useState(false);

  const activeUser = useMemo(() => obterUsuarioAtivoCompleto(), []);
  const autoSaveIntervalRef = useRef<number | null>(null);
  const autoSaveInFlightRef = useRef<boolean>(false);
  const loadReqSeqRef = useRef<number>(0);
  const dirtyRasRef = useRef<Set<string>>(new Set());
  const dirtyTargetRef = useRef<{ data: string; ano: string } | null>(null);
  const dirtyPersistCtxRef = useRef<any>(null);
  const latestPersistCtxRef = useRef<any>(null);

  // Limpa caches legados de chamadas no localStorage ao montar para evitar que rascunhos antigos atravessem chamadas novas
  useEffect(() => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('clovis_chamada_') || (k.startsWith('clovis_presenca_') && k.endsWith('_ultima_data')))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {}
  }, []);

  // Ao trocar de data/ano letivo, reinicia flag de chamada extraordinária
  useEffect(() => {
    setForcarChamadaDiaNaoLetivo(false);
  }, [dataSelecionada, ANO_LETIVO_OPERACAO]);

  // 1. Escutar estudantes em tempo real (captura também dispensas gravadas no documento do aluno)
  useEffect(() => {
    let cancelado = false;
    setLoading(true);

    const mem = (window as any).allStudentsData;
    if (Array.isArray(mem) && mem.length > 0) {
      setAlunosBase(mem.filter(isAlunoAtivo));
      setLoading(false);
    }

    const unsub = onSnapshot(
      collection(db, 'alunos'),
      (snap) => {
        if (cancelado) return;
        const docs: any[] = [];
        snap.forEach((d: any) => docs.push({ id: d.id, ...d.data() }));
        if (docs.length > 0) {
          setAlunosBase(docs.filter(isAlunoAtivo));
        }
        setLoading(false);
      },
      (err) => {
        console.warn('Erro ao escutar coleção alunos:', err);
        setLoading(false);
      }
    );

    return () => {
      cancelado = true;
      unsub();
    };
  }, []);

  // 2. Ligação com Agenda PEI (eventos) para saber exatamente quais dias têm aula
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'eventos'),
      (snap) => {
        const list: any[] = [];
        snap.forEach((docSnap: any) => {
          const d = docSnap.data();
          const dtIni = d.dataInicio || d.data || d.dataLimite || '';
          if (dtIni) {
            list.push({
              id: docSnap.id,
              ...d,
              dataInicio: dtIni,
              dataFim: d.dataFim || dtIni
            });
          }
        });
        setEventosAgenda(list);
      },
      (err) => {
        console.warn('Erro ao escutar eventos da Agenda PEI:', err);
      }
    );
    return () => unsub();
  }, []);

  // 3. Ligação com Registros / Ocorrências (Dispensas com datas + Atrasos registrados no sistema)
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'ocorrencias'),
      (snap) => {
        const list: any[] = [];
        snap.forEach((docSnap: any) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        setOcorrenciasLista(list);
      },
      (err) => {
        console.warn('Erro ao escutar ocorrências para Presença Diária:', err);
      }
    );

    const onOcorrenciasUpdated = () => {
      const cache = (window as any).ocorrenciasCache || (window as any).ocorrenciasTopLevel;
      if (Array.isArray(cache) && cache.length > 0) {
        setOcorrenciasLista([...cache]);
      }
    };
    window.addEventListener('clovis_ocorrencias_updated', onOcorrenciasUpdated);

    return () => {
      unsub();
      window.removeEventListener('clovis_ocorrencias_updated', onOcorrenciasUpdated);
    };
  }, []);

  // 4. Status letivo do dia selecionado conforme a Agenda PEI
  const dayStatus: DayStatusResult = useMemo(() => {
    return checkDayStatus(dataSelecionada, eventosAgenda);
  }, [dataSelecionada, eventosAgenda]);

  const eventosDoDiaAgenda = useMemo(() => {
    return (eventosAgenda || []).filter((ev) => {
      const start = ev.dataInicio || ev.data || '';
      const end = ev.dataFim || start;
      return Boolean(start) && dataSelecionada >= start && dataSelecionada <= end;
    });
  }, [eventosAgenda, dataSelecionada]);

  const podeLancarNoDia = dayStatus.isLetivo || forcarChamadaDiaNaoLetivo;

  // Navegar para dia letivo anterior ou próximo considerando Agenda PEI
  const handleNavegarDiaLetivo = (direcao: -1 | 1) => {
    const [y, m, d] = dataSelecionada.split('-').map((n) => parseInt(n, 10));
    const cursor = new Date(y, m - 1, d);
    for (let i = 0; i < 45; i++) {
      cursor.setDate(cursor.getDate() + direcao);
      const ymd = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      if (checkDayStatus(ymd, eventosAgenda).isLetivo) {
        setDataSelecionada(ymd);
        return;
      }
    }
  };

  // 5. Carregar chamada diretamente do banco de dados para dataSelecionada (sem cache local stale + isolamento estrito por data)
  useEffect(() => {
    const reqSeq = ++loadReqSeqRef.current;
    const docId = `chamada_${dataSelecionada}_${ANO_LETIVO_OPERACAO}`;
    let cancelado = false;

    // Limpa imediatamente o estado da data anterior para jamais misturar registros entre dias
    setCarregandoDia(true);
    setRegistrosDataCarregada(null);
    setRegistrosPresenca({});
    setStatusSalvamentoDoc('rascunho');
    setUltimoSalvamentoTexto('');
    setEstadoAutoSave('ocioso');
    dirtyRasRef.current.clear();
    dirtyTargetRef.current = null;
    dirtyPersistCtxRef.current = null;
    setQtdAlteracoesPendentes(0);

    const carregarDoBanco = async (isBackgroundSync: boolean) => {
      try {
        const res = await fetch(`/api/db/frequencia_diaria/${encodeURIComponent(docId)}?fresh=1`, {
          headers: getAuthHeaders(),
          cache: 'no-store'
        });
        if (cancelado || reqSeq !== loadReqSeqRef.current) return;

        if (res.status === 404) {
          if (!isBackgroundSync) {
            setRegistrosPresenca({});
            setStatusSalvamentoDoc('rascunho');
            setUltimoSalvamentoTexto('');
            setRegistrosDataCarregada(dataSelecionada);
            setCarregandoDia(false);
          }
          return;
        }

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const dataDoc = await res.json();
        if (cancelado || reqSeq !== loadReqSeqRef.current) return;

        const mapaRemoto = normalizarMapaRegistrosChamada(dataDoc?.registros);

        if (isBackgroundSync) {
          // Mescla silenciosa do servidor: incorpora turmas digitadas por outro gestor preservando o que este usuário ainda não salvou
          setRegistrosPresenca((prev) => {
            const next = { ...prev };
            Object.entries(mapaRemoto).forEach(([raKey, itemRemoto]) => {
              if (!dirtyRasRef.current.has(raKey)) {
                next[raKey] = itemRemoto;
              }
            });
            return next;
          });
          if (dirtyRasRef.current.size === 0) {
            setStatusSalvamentoDoc(dataDoc?.statusChamada || 'em_andamento');
            if (dataDoc?.atualizadoEm) {
              const dt = new Date(dataDoc.atualizadoEm);
              if (!isNaN(dt.getTime())) {
                setUltimoSalvamentoTexto(
                  `Salvo em ${dt.toLocaleDateString('pt-BR')} às ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${dataDoc.atualizadoPor ? ` · ${dataDoc.atualizadoPor}` : ''}`
                );
              }
            }
          }
        } else {
          setRegistrosPresenca(mapaRemoto);
          setStatusSalvamentoDoc(dataDoc?.statusChamada || 'em_andamento');
          if (dataDoc?.atualizadoEm) {
            const dt = new Date(dataDoc.atualizadoEm);
            if (!isNaN(dt.getTime())) {
              setUltimoSalvamentoTexto(
                `Salvo em ${dt.toLocaleDateString('pt-BR')} às ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${dataDoc.atualizadoPor ? ` · ${dataDoc.atualizadoPor}` : ''}`
              );
            }
          } else {
            setUltimoSalvamentoTexto('');
          }
          setRegistrosDataCarregada(dataSelecionada);
          setCarregandoDia(false);
        }
      } catch (err) {
        console.warn('Erro ao carregar chamada do banco:', err);
        if (!cancelado && reqSeq === loadReqSeqRef.current && !isBackgroundSync) {
          setRegistrosPresenca({});
          setStatusSalvamentoDoc('rascunho');
          setUltimoSalvamentoTexto('');
          setRegistrosDataCarregada(dataSelecionada);
          setCarregandoDia(false);
        }
      }
    };

    carregarDoBanco(false);

    // Sincronização instantânea em tempo real (SSE) + rede de segurança periódica
    const onRealtimeChamada = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const col = String(detail.canonicalCollection || detail.collection || '');
      if (col !== 'frequencia_diaria') return;
      if (detail.docId && detail.docId !== docId && !String(detail.docId).includes(dataSelecionada)) return;
      if (!autoSaveInFlightRef.current) {
        carregarDoBanco(true);
      }
    };
    window.addEventListener('database-collection-changed', onRealtimeChamada);

    const syncInterval = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        (window as any).currentActiveTab === 'presenca-diaria' &&
        !autoSaveInFlightRef.current
      ) {
        carregarDoBanco(true);
      }
    }, SYNC_REMOTO_INTERVAL_MS);

    return () => {
      cancelado = true;
      window.removeEventListener('database-collection-changed', onRealtimeChamada);
      window.clearInterval(syncInterval);
    };
  }, [dataSelecionada, ANO_LETIVO_OPERACAO]);

  // 7. Histórico completo de chamadas salvas em frequencia_diaria (filtrado para o ano letivo vigente)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'frequencia_diaria'),
      (snap) => {
        const lista: any[] = [];
        snap.forEach((d: any) => {
          const item = { id: d.id, ...d.data() };
          if (ehRegistroDoAnoVigente(item, Number(ANO_LETIVO_OPERACAO))) {
            lista.push(item);
          }
        });
        (window as any).frequenciaDiariaCache = lista;
        window.dispatchEvent(new CustomEvent('frequenciadiariaupdated'));
        setHistoricoChamadas(lista);
      },
      (err) => {
        console.warn('Erro ao carregar histórico de frequencia_diaria:', err);
      }
    );
    return () => unsubscribe();
  }, [ANO_LETIVO_OPERACAO]);

  // 8. Ajustes manuais da 2ª métrica no ano letivo vigente
  useEffect(() => {
    const ajusteKey = `licencas_ajuste_${ANO_LETIVO_OPERACAO}`;
    try {
      const cached = localStorage.getItem(`clovis_${ajusteKey}`);
      if (cached) setLicencasAjuste(JSON.parse(cached));
      else setLicencasAjuste({});
    } catch {
      setLicencasAjuste({});
    }

    const docRef = doc(db, 'config_escola', ajusteKey);
    const unsubscribe = onSnapshot(
      docRef,
      (docSnap) => {
        if (docSnap.exists() && docSnap.data()?.ajustes) {
          setLicencasAjuste(docSnap.data().ajustes);
        }
      },
      (err) => {
        console.warn('Erro ao escutar licenças ajustadas:', err);
      }
    );
    return () => unsubscribe();
  }, [ANO_LETIVO_OPERACAO]);

  // 9. Indexar Atestados/Dispensas com Datas, Saídas Antecipadas e Atrasos do Dia/Histórico a partir de 'ocorrencias' + 'alunos'
  const integracaoCruzada = useMemo(() => {
    const anoNum = Number(ANO_LETIVO_OPERACAO);
    const dispensasPorRa: Record<string, DispensaPeriodo[]> = {};
    const atrasosDiaPorRa: Record<string, AtrasoDiaInfo> = {};
    const atrasosPorRaData: Record<string, Record<string, AtrasoDiaInfo>> = {};
    const atrasosCountOcorrenciasPorRa: Record<string, number> = {};
    const atrasosPorDataGlobal: Record<string, number> = {};
    const saidasDiaPorRa: Record<string, SaidaAntecipadaDiaInfo> = {};
    const saidasPorRaData: Record<string, Record<string, SaidaAntecipadaDiaInfo>> = {};
    const seenSigDispensa = new Set<string>();
    const seenSigAtraso = new Set<string>();
    const seenSigSaida = new Set<string>();

    const registrarDispensa = (raKey: string, d: DispensaPeriodo) => {
      if (!raKey || !d.dataInicio || !d.dataFim) return;
      const sig = `${raKey}|${d.dataInicio}|${d.dataFim}|${d.motivo}`;
      if (seenSigDispensa.has(sig)) return;
      seenSigDispensa.add(sig);
      if (!dispensasPorRa[raKey]) dispensasPorRa[raKey] = [];
      dispensasPorRa[raKey].push(d);
    };

    const registrarAtraso = (raKey: string, oc: any) => {
      if (!raKey) return;
      const dtYmd = toLocalYmd(oc.data || oc.createdAt || oc.criadoEm);
      const horario = extrairHoraAtraso(oc);
      const sig = `${raKey}|${dtYmd}|${horario}|${String(oc.descricao || '').slice(0, 40)}`;
      if (seenSigAtraso.has(sig)) return;
      seenSigAtraso.add(sig);

      atrasosCountOcorrenciasPorRa[raKey] = (atrasosCountOcorrenciasPorRa[raKey] || 0) + 1;

      const infoAtraso: AtrasoDiaInfo = {
        horario,
        descricao: oc.descricao || '',
        registradoPor: oc.usuario || oc.autor || oc.autor_nome || ''
      };

      if (dtYmd) {
        if (!atrasosPorRaData[raKey]) atrasosPorRaData[raKey] = {};
        if (!atrasosPorRaData[raKey][dtYmd]) {
          atrasosPorRaData[raKey][dtYmd] = infoAtraso;
          atrasosPorDataGlobal[dtYmd] = (atrasosPorDataGlobal[dtYmd] || 0) + 1;
        }
      }

      if (dtYmd === dataSelecionada) {
        atrasosDiaPorRa[raKey] = infoAtraso;
      }
    };

    const registrarSaidaAntecipada = (raKey: string, oc: any) => {
      if (!raKey) return;
      const dtYmd = toLocalYmd(oc.data || oc.createdAt || oc.criadoEm);
      const horario = extrairHoraSaida(oc);
      const sig = `${raKey}|${dtYmd}|${horario}|${String(oc.motivo || oc.descricao || '').slice(0, 40)}`;
      if (seenSigSaida.has(sig)) return;
      seenSigSaida.add(sig);

      const infoSaida: SaidaAntecipadaDiaInfo = {
        horario,
        motivo: oc.motivoSaida || oc.motivo || 'Saída Antecipada',
        responsavel: oc.responsavelRetirada || oc.responsavelSaida || oc.responsavel || '',
        descricao: oc.descricao || '',
        registradoPor: oc.usuario || oc.autor || oc.autor_nome || ''
      };

      if (dtYmd) {
        if (!saidasPorRaData[raKey]) saidasPorRaData[raKey] = {};
        saidasPorRaData[raKey][dtYmd] = infoSaida;
      }

      if (dtYmd === dataSelecionada) {
        saidasDiaPorRa[raKey] = infoSaida;
      }
    };

    // Fontes: coleção top-level 'ocorrencias' (filtrada pelo ano letivo vigente)
    ocorrenciasLista.forEach((oc) => {
      if (!ehRegistroDoAnoVigente(oc, anoNum)) return;
      const raKey = normalizarRaLookup(oc?.ra);
      if (!raKey) return;
      if (isOcorrenciaDispensaValid(oc)) {
        const dtIni = toLocalYmd(oc.dataInicio || oc.data || oc.createdAt || oc.criadoEm);
        const dtFim = toLocalYmd(oc.dataFim || oc.dataInicio || oc.data || oc.createdAt || oc.criadoEm);
        registrarDispensa(raKey, {
          dataInicio: dtIni,
          dataFim: dtFim,
          motivo: oc.motivoDispensa || oc.motivo || 'Atestado Médico',
          descricao: oc.descricao || '',
          registradoPor: oc.usuario || oc.autor || ''
        });
      } else if (isOcorrenciaSaidaAntecipadaValid(oc)) {
        registrarSaidaAntecipada(raKey, oc);
      } else if (isOcorrenciaAtrasoValid(oc)) {
        registrarAtraso(raKey, oc);
      }
    });

    // Fontes: arrays embutidos em cada aluno (dispensas + ocorrencias)
    alunosBase.forEach((al) => {
      const raKey = normalizarRaLookup(al?.ra || al?.id);
      if (!raKey) return;

      if (Array.isArray(al.dispensas)) {
        al.dispensas.forEach((d: any) => {
          if (!ehRegistroDoAnoVigente(d, anoNum)) return;
          if (d?.dataInicio || d?.dataFim || d?.data) {
            const dtIni = toLocalYmd(d.dataInicio || d.data);
            const dtFim = toLocalYmd(d.dataFim || d.dataInicio || d.data);
            registrarDispensa(raKey, {
              dataInicio: dtIni,
              dataFim: dtFim,
              motivo: d.motivoDispensa || d.motivo || 'Atestado Médico',
              descricao: d.descricao || '',
              registradoPor: d.registradoPor || ''
            });
          }
        });
      }

      const embutidas = Array.isArray(al.ocorrencias) ? al.ocorrencias : Array.isArray(al.registros) ? al.registros : [];
      embutidas.forEach((oc: any) => {
        if (!oc || !ehRegistroDoAnoVigente(oc, anoNum)) return;
        if (isOcorrenciaDispensaValid(oc)) {
          const dtIni = toLocalYmd(oc.dataInicio || oc.data || oc.createdAt || oc.criadoEm);
          const dtFim = toLocalYmd(oc.dataFim || oc.dataInicio || oc.data || oc.createdAt || oc.criadoEm);
          registrarDispensa(raKey, {
            dataInicio: dtIni,
            dataFim: dtFim,
            motivo: oc.motivoDispensa || oc.motivo || 'Atestado Médico',
            descricao: oc.descricao || '',
            registradoPor: oc.usuario || oc.autor || ''
          });
        } else if (isOcorrenciaSaidaAntecipadaValid(oc)) {
          registrarSaidaAntecipada(raKey, oc);
        } else if (isOcorrenciaAtrasoValid(oc)) {
          registrarAtraso(raKey, oc);
        }
      });
    });

    // Calcular dias letivos cobertos pelas dispensas/atestados de cada aluno até a data limite
    const diasDispensaLetivosPorRa: Record<string, Set<string>> = {};
    const limiteRef = dataSelecionada > hojeIso ? dataSelecionada : hojeIso;

    Object.entries(dispensasPorRa).forEach(([raKey, lista]) => {
      const diasSet = new Set<string>();
      lista.forEach((d) => {
        const ini = d.dataInicio;
        const fim = d.dataFim > limiteRef ? limiteRef : d.dataFim;
        if (!ini || !fim || fim < ini) return;
        const [y1, m1, d1] = ini.split('-').map((n) => parseInt(n, 10));
        const [y2, m2, d2] = fim.split('-').map((n) => parseInt(n, 10));
        const cur = new Date(y1, m1 - 1, d1);
        const end = new Date(y2, m2 - 1, d2);
        let guard = 0;
        while (cur <= end && guard < 366) {
          const ymd = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
          if (checkDayStatus(ymd, eventosAgenda).isLetivo) {
            diasSet.add(ymd);
          }
          cur.setDate(cur.getDate() + 1);
          guard++;
        }
      });
      diasDispensaLetivosPorRa[raKey] = diasSet;
    });

    return {
      dispensasPorRa,
      atrasosDiaPorRa,
      atrasosPorRaData,
      atrasosCountOcorrenciasPorRa,
      atrasosPorDataGlobal,
      saidasDiaPorRa,
      saidasPorRaData,
      diasDispensaLetivosPorRa
    };
  }, [ocorrenciasLista, alunosBase, dataSelecionada, hojeIso, eventosAgenda, ANO_LETIVO_OPERACAO]);

  // Sincronização automática de precedência:
  // 1) Atestado Médico / Dispensa isenta o aluno de presença e falta (vence qualquer status)
  // 2) Saída Antecipada vence falta ou presença
  // 3) Atraso vence falta ou presença
  useEffect(() => {
    if (carregandoDia || registrosDataCarregada !== dataSelecionada) return;

    const agoraIso = new Date().toISOString();
    const alteracoes: Record<string, RegistroPresencaItem> = {};

    Object.entries(registrosPresenca).forEach(([raRaw, reg]) => {
      if (!reg) return;
      const raKey = normalizarRaLookup(raRaw);
      if (!raKey) return;

      const dispensaAtiva = (integracaoCruzada.dispensasPorRa[raKey] || []).find(
        (d) => dataSelecionada >= d.dataInicio && dataSelecionada <= d.dataFim
      );
      const saidaOcorrencia = integracaoCruzada.saidasDiaPorRa[raKey];
      const atrasoOcorrencia = integracaoCruzada.atrasosDiaPorRa[raKey];

      if (dispensaAtiva && reg.status !== 'licenca') {
        alteracoes[raRaw] = {
          status: 'licenca',
          motivoLicenca: dispensaAtiva.motivo,
          verificado: true,
          manualOverride: false,
          origem: 'dispensa',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
      } else if (!dispensaAtiva && saidaOcorrencia && (reg.status === 'falta' || reg.status === 'presente')) {
        alteracoes[raRaw] = {
          status: 'saida_antecipada',
          horarioSaida: saidaOcorrencia.horario,
          motivoSaida: saidaOcorrencia.motivo || 'Saída Antecipada',
          responsavelSaida: saidaOcorrencia.responsavel || undefined,
          verificado: true,
          manualOverride: false,
          origem: 'saida_ocorrencia',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
      } else if (!dispensaAtiva && !saidaOcorrencia && atrasoOcorrencia && (reg.status === 'falta' || reg.status === 'presente')) {
        alteracoes[raRaw] = {
          status: 'atrasado',
          horarioAtraso: atrasoOcorrencia.horario,
          verificado: true,
          manualOverride: false,
          origem: 'atraso_ocorrencia',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
      }
    });

    const rasAlterados = Object.keys(alteracoes);
    if (rasAlterados.length === 0) return;

    setRegistrosPresenca((prev) => ({ ...prev, ...alteracoes }));
    rasAlterados.forEach((ra) => dirtyRasRef.current.add(ra));
    setQtdAlteracoesPendentes(dirtyRasRef.current.size);
    dirtyTargetRef.current = {
      data: dataSelecionada,
      ano: ANO_LETIVO_OPERACAO
    };
    setEstadoAutoSave('aguardando');
  }, [registrosPresenca, integracaoCruzada, dataSelecionada, carregandoDia, registrosDataCarregada, ANO_LETIVO_OPERACAO]);

  // 10. Lista única de turmas na ordem escolar (6º -> 9º -> 1ª EM -> 3ª EM), respeitando o segmento selecionado
  const listaTurmas = useMemo(() => {
    const s = new Set<string>();
    alunosBase.forEach((a) => {
      if (!a.turma) return;
      if (segmentoSelecionado !== 'TODOS' && inferirSegmento(a) !== segmentoSelecionado) return;
      s.add(String(a.turma).trim().toUpperCase());
    });
    return Array.from(s).sort(compararTurmas);
  }, [alunosBase, segmentoSelecionado]);

  // Ao trocar o segmento, limpa a turma selecionada caso ela não pertença ao novo segmento
  const handleSelecionarSegmento = useCallback(
    (novoSegmento: 'TODOS' | 'Ensino Fundamental' | 'Ensino Médio') => {
      setSegmentoSelecionado(novoSegmento);
      if (novoSegmento !== 'TODOS' && turmaSelecionada !== 'TODAS') {
        const pertence = alunosBase.some(
          (a) =>
            String(a.turma || '').trim().toUpperCase() === turmaSelecionada.toUpperCase() &&
            inferirSegmento(a) === novoSegmento
        );
        if (!pertence) {
          setTurmaSelecionada('TODAS');
        }
      }
    },
    [alunosBase, turmaSelecionada]
  );

  // 11. Agregação contínua multi-dias (considerando dispensas e atrasos cruzados sobrepondo faltas + dias seguidos)
  const historicoAgregado = useMemo(() => {
    const docIdAtual = `chamada_${dataSelecionada}_${ANO_LETIVO_OPERACAO}`;
    const mapaPorRa: Record<
      string,
      {
        faltasDiario: number;
        licencasDiario: number;
        datasLicencaRegistradas: Set<string>;
        atrasosDiario: number;
        datasAtrasoRegistradas: Set<string>;
        datasAtrasoReais: Set<string>;
        faltasConsecutivas: number;
        atrasosConsecutivos: number;
      }
    > = {};

    const garantirEntradaRa = (raKey: string) => {
      if (!mapaPorRa[raKey]) {
        mapaPorRa[raKey] = {
          faltasDiario: 0,
          licencasDiario: 0,
          datasLicencaRegistradas: new Set<string>(),
          atrasosDiario: 0,
          datasAtrasoRegistradas: new Set<string>(),
          datasAtrasoReais: new Set<string>(),
          faltasConsecutivas: 0,
          atrasosConsecutivos: 0
        };
      }
      return mapaPorRa[raKey];
    };

    const resolverStatusDia = (raKey: string, dataIso: string, info?: RegistroPresencaItem): StatusPresenca => {
      const stBase: StatusPresenca = info?.status || 'presente';
      const temDispensaNoDia = (integracaoCruzada.dispensasPorRa[raKey] || []).some(
        (d) => dataIso >= d.dataInicio && dataIso <= d.dataFim
      );
      if (temDispensaNoDia) return 'licenca';

      if (stBase === 'falta' || stBase === 'presente' || !info?.manualOverride) {
        const temSaidaNoDia = Boolean(integracaoCruzada.saidasPorRaData[raKey]?.[dataIso]);
        if (temSaidaNoDia) return 'saida_antecipada';

        const temAtrasoNoDia = Boolean(integracaoCruzada.atrasosPorRaData[raKey]?.[dataIso]);
        if (temAtrasoNoDia) return 'atrasado';
      }
      return stBase;
    };

    const atrasosPorDiaSemana: Record<string, number> = { Seg: 0, Ter: 0, Qua: 0, Qui: 0, Sex: 0 };
    const faltasPorDiaSemana: Record<string, number> = { Seg: 0, Ter: 0, Qua: 0, Qui: 0, Sex: 0 };
    const diasNomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    const sessoesPorData = new Map<string, Record<string, RegistroPresencaItem>>();
    const sessoesPorDataLookup = new Map<string, Map<string, RegistroPresencaItem>>();
    const temRegistrosAtuais = Object.keys(registrosPresenca).length > 0;

    historicoChamadas.forEach((docChamada) => {
      if (!docChamada || docChamada.encerradoNaVirada === true || docChamada.arquivadoVirada === true) return;
      const dataIso = extrairDataIsoChamada(docChamada);
      if (!dataIso) return;
      const anoDataReal = dataIso.slice(0, 4);
      const anoDoc = String(docChamada.anoLetivo || anoDataReal || ANO_LETIVO_OPERACAO);
      if (anoDataReal !== ANO_LETIVO_OPERACAO && anoDoc !== ANO_LETIVO_OPERACAO) return;
      if (temRegistrosAtuais && (docChamada.id === docIdAtual || dataIso === dataSelecionada)) return;
      if (docChamada.registros && typeof docChamada.registros === 'object') {
        const regNorm = normalizarMapaRegistrosChamada(docChamada.registros);
        const existente = sessoesPorData.get(dataIso) || {};
        sessoesPorData.set(dataIso, { ...existente, ...regNorm });
      }
    });

    if (temRegistrosAtuais) {
      sessoesPorData.set(dataSelecionada, normalizarMapaRegistrosChamada(registrosPresenca));
    }

    sessoesPorData.forEach((regs, dataIso) => {
      const m = new Map<string, RegistroPresencaItem>();
      Object.entries(regs).forEach(([k, v]) => {
        const lk = normalizarRaLookup(k);
        if (lk) m.set(lk, v);
      });
      sessoesPorDataLookup.set(dataIso, m);
    });

    const datasOrdenadasDesc = Array.from(sessoesPorData.keys()).sort((a, b) => b.localeCompare(a));

    let totalAtrasosHistorico = 0;
    let totalFaltasHistorico = 0;
    let totalLicencasHistorico = 0;

    datasOrdenadasDesc.forEach((dataIso) => {
      const lookupMap = sessoesPorDataLookup.get(dataIso);
      if (!lookupMap) return;
      const dt = new Date(`${dataIso}T12:00:00`);
      const diaLabel = !isNaN(dt.getTime()) ? diasNomes[dt.getDay()] : '';

      lookupMap.forEach((info, raKey) => {
        const entry = garantirEntradaRa(raKey);
        const st = resolverStatusDia(raKey, dataIso, info);
        if (st === 'falta') {
          entry.faltasDiario++;
          totalFaltasHistorico++;
          if (diaLabel && faltasPorDiaSemana[diaLabel] !== undefined) faltasPorDiaSemana[diaLabel]++;
        } else if (st === 'licenca') {
          entry.licencasDiario++;
          entry.datasLicencaRegistradas.add(dataIso);
          totalLicencasHistorico++;
        } else if (st === 'atrasado') {
          entry.atrasosDiario++;
          entry.datasAtrasoRegistradas.add(dataIso);
          entry.datasAtrasoReais.add(dataIso);
          totalAtrasosHistorico++;
          if (diaLabel && atrasosPorDiaSemana[diaLabel] !== undefined) atrasosPorDiaSemana[diaLabel]++;
        }
      });
    });

    // Consolida datas reais de atraso vindas das ocorrências (portaria/recepção) no ano letivo vigente,
    // sem duplicar datas já computadas na chamada e respeitando dispensas ou sobrescritas manuais.
    Object.entries(integracaoCruzada.atrasosPorRaData).forEach(([raKey, datasMap]) => {
      const entry = garantirEntradaRa(raKey);
      Object.keys(datasMap).forEach((dtYmd) => {
        if (!dtYmd || dtYmd.slice(0, 4) !== ANO_LETIVO_OPERACAO) return;
        const temDispensaNoDia = (integracaoCruzada.dispensasPorRa[raKey] || []).some(
          (d) => dtYmd >= d.dataInicio && dtYmd <= d.dataFim
        );
        if (temDispensaNoDia) return;

        const regDia = sessoesPorDataLookup.get(dtYmd)?.get(raKey);
        if (regDia) {
          const stEfetivo = resolverStatusDia(raKey, dtYmd, regDia);
          if (stEfetivo !== 'atrasado') return;
        }
        entry.datasAtrasoReais.add(dtYmd);
      });
    });

    // Garante entrada no mapa para todos os alunos ativos
    alunosBase.forEach((al) => {
      const raKey = normalizarRaLookup(al?.ra || al?.id);
      if (raKey) garantirEntradaRa(raKey);
    });

    const dtRefConsec = new Date(`${dataSelecionada}T12:00:00`);
    const dtCorteConsec = isNaN(dtRefConsec.getTime()) ? new Date() : dtRefConsec;
    dtCorteConsec.setDate(dtCorteConsec.getDate() - 30);
    const limite30dConsecIso = `${dtCorteConsec.getFullYear()}-${String(dtCorteConsec.getMonth() + 1).padStart(2, '0')}-${String(dtCorteConsec.getDate()).padStart(2, '0')}`;

    // Apenas dias letivos reais com chamada (ou dias com atividade de portaria/chamada na data selecionada)
    const datasConsecSet = new Set<string>();
    datasOrdenadasDesc.forEach((dataIso) => {
      if (dataIso > dataSelecionada || dataIso < limite30dConsecIso) return;
      const regs = sessoesPorData.get(dataIso);
      if (!regs) return;
      if (Object.values(regs).some((r) => r && (r.status === 'presente' || r.status === 'falta' || r.status === 'atrasado' || r.status === 'saida_antecipada'))) {
        datasConsecSet.add(dataIso);
      }
    });

    if (
      dataSelecionada >= limite30dConsecIso &&
      (Object.keys(integracaoCruzada.atrasosDiaPorRa).length > 0 || temRegistrosAtuais)
    ) {
      datasConsecSet.add(dataSelecionada);
    }

    const datasAtrasoConsecSet = new Set<string>(datasConsecSet);
    Object.entries(integracaoCruzada.atrasosPorDataGlobal).forEach(([dtYmd, qtd]) => {
      if (dtYmd <= dataSelecionada && dtYmd >= limite30dConsecIso && qtd >= 3) {
        datasAtrasoConsecSet.add(dtYmd);
      }
    });

    const datasLetivasJanela30dDesc = Array.from(datasConsecSet).sort((a, b) => b.localeCompare(a));
    const datasAtrasosJanela30dDesc = Array.from(datasAtrasoConsecSet).sort((a, b) => b.localeCompare(a));

    Object.keys(mapaPorRa).forEach((raKey) => {
      // 1) Faltas seguidas
      let seqFalta = 0;
      for (const dataIso of datasLetivasJanela30dDesc) {
        const lookupDia = sessoesPorDataLookup.get(dataIso);
        const reg = lookupDia?.get(raKey);

        if (!reg) {
          if (dataIso === dataSelecionada) {
            const temDispHoje = (integracaoCruzada.dispensasPorRa[raKey] || []).some(
              (d) => dataIso >= d.dataInicio && dataIso <= d.dataFim
            );
            const temAtrasoHoje = Boolean(integracaoCruzada.atrasosPorRaData[raKey]?.[dataIso]);
            if (temDispHoje || temAtrasoHoje) break;
            continue;
          }
          break;
        }

        const stEfetivo = resolverStatusDia(raKey, dataIso, reg);
        if (stEfetivo === 'falta') seqFalta++;
        else break;
      }
      mapaPorRa[raKey].faltasConsecutivas = seqFalta;

      // 2) Atrasos seguidos
      let seqAtraso = 0;
      for (const dataIso of datasAtrasosJanela30dDesc) {
        const lookupDia = sessoesPorDataLookup.get(dataIso);
        const reg = lookupDia?.get(raKey);
        const temDispNoDia = (integracaoCruzada.dispensasPorRa[raKey] || []).some(
          (d) => dataIso >= d.dataInicio && dataIso <= d.dataFim
        );
        const temAtrasoNoDia = Boolean(integracaoCruzada.atrasosPorRaData[raKey]?.[dataIso]);

        if (!reg) {
          if (temDispNoDia) break;
          if (temAtrasoNoDia) {
            seqAtraso++;
            continue;
          }
          if (dataIso === dataSelecionada) {
            continue;
          }
          break;
        }

        const stEfetivo = resolverStatusDia(raKey, dataIso, reg);
        if (stEfetivo === 'atrasado') seqAtraso++;
        else break;
      }
      mapaPorRa[raKey].atrasosConsecutivos = seqAtraso;
    });

    let diaSemanaMaisCritico = 'Sem dados';
    let maxOcorrenciasDia = 0;
    (['Seg', 'Ter', 'Qua', 'Qui', 'Sex'] as const).forEach((d) => {
      const soma = (atrasosPorDiaSemana[d] || 0) + (faltasPorDiaSemana[d] || 0);
      if (soma > maxOcorrenciasDia) {
        maxOcorrenciasDia = soma;
        diaSemanaMaisCritico = `${d} (${atrasosPorDiaSemana[d] || 0} atrasos, ${faltasPorDiaSemana[d] || 0} faltas)`;
      }
    });

    const alertasConsecutivos = Object.values(mapaPorRa).filter((v) => v.faltasConsecutivas >= 2).length;
    const alertasAtrasosConsecutivos = Object.values(mapaPorRa).filter((v) => v.atrasosConsecutivos >= 2).length;
    const alertasAtrasos3Mais = Object.values(mapaPorRa).filter((v) => v.atrasosConsecutivos >= 3).length;

    return {
      mapaPorRa,
      resumo: {
        diasRegistrados: datasOrdenadasDesc.length,
        totalAtrasosHistorico,
        totalFaltasHistorico,
        totalLicencasHistorico,
        atrasosPorDiaSemana,
        faltasPorDiaSemana,
        diaSemanaMaisCritico,
        alertasConsecutivos,
        alertasAtrasosConsecutivos,
        alertasAtrasos3Mais
      }
    };
  }, [historicoChamadas, registrosPresenca, dataSelecionada, integracaoCruzada, alunosBase, ANO_LETIVO_OPERACAO]);

  // 12. Montagem da lista enriquecida: ordenação estrita por TURMA -> ALFABÉTICA, cruzando Dispensas + Atrasos
  // Regra de precedência: falta sempre perde para atraso ou afastamento/dispensa lançado para o mesmo estudante.
  const listaAlunosEnriquecida: AlunoPresenca[] = useMemo(() => {
    const registrosLookupMap = new Map<string, RegistroPresencaItem>();
    Object.entries(registrosPresenca).forEach(([k, v]) => {
      const lk = normalizarRaLookup(k);
      if (lk) registrosLookupMap.set(lk, v);
    });

    const lista = alunosBase.map((a) => {
      const raKey = normalizarRaChave(a.ra || a.id);
      const raLookup = normalizarRaLookup(a.ra || a.id);
      const regSalvo = registrosPresenca[raKey] || registrosLookupMap.get(raLookup);

      const dispensasDoAluno = integracaoCruzada.dispensasPorRa[raLookup] || [];
      const dispensaAtiva = dispensasDoAluno.find(
        (d) => dataSelecionada >= d.dataInicio && dataSelecionada <= d.dataFim
      ) || null;
      const atrasoOcorrencia = integracaoCruzada.atrasosDiaPorRa[raLookup] || null;
      const saidaOcorrencia = integracaoCruzada.saidasDiaPorRa[raLookup] || null;

      let statusEfetivo: StatusPresenca = 'presente';
      let origem: OrigemRegistro = 'pendente';
      let verificado = false;
      let horarioAtraso = '';
      let horarioSaida = '';
      let motivoSaida = '';
      let responsavelSaida = '';
      let motivoLicenca = '';

      const podeSobrescreverPorOcorrencia =
        !regSalvo ||
        !regSalvo.manualOverride ||
        regSalvo.status === 'falta' ||
        regSalvo.status === 'presente';

      // Precedência máxima: Atestado Médico / Dispensa isenta de presença ou falta
      if (dispensaAtiva) {
        statusEfetivo = 'licenca';
        origem = 'dispensa';
        verificado = true;
        motivoLicenca = dispensaAtiva.motivo;
        horarioAtraso = atrasoOcorrencia?.horario ?? '';
        horarioSaida = saidaOcorrencia?.horario ?? '';
      } else if (podeSobrescreverPorOcorrencia) {
        if (saidaOcorrencia) {
          statusEfetivo = 'saida_antecipada';
          origem = 'saida_ocorrencia';
          verificado = true;
          horarioSaida = saidaOcorrencia.horario;
          motivoSaida = saidaOcorrencia.motivo || 'Saída Antecipada';
          responsavelSaida = saidaOcorrencia.responsavel || '';
          horarioAtraso = atrasoOcorrencia?.horario ?? '';
        } else if (atrasoOcorrencia) {
          statusEfetivo = 'atrasado';
          origem = 'atraso_ocorrencia';
          verificado = true;
          horarioAtraso = atrasoOcorrencia.horario;
        } else if (regSalvo) {
          statusEfetivo = regSalvo.status || 'presente';
          origem = regSalvo.origem || 'manual';
          verificado = Boolean(regSalvo.verificado);
          horarioAtraso = regSalvo.horarioAtraso || '';
          horarioSaida = regSalvo.horarioSaida || '';
          motivoSaida = regSalvo.motivoSaida || '';
          responsavelSaida = regSalvo.responsavelSaida || '';
          motivoLicenca = regSalvo.motivoLicenca || '';
        }
      } else {
        statusEfetivo = regSalvo.status;
        origem = regSalvo.origem || 'manual';
        verificado = true;
        horarioAtraso = regSalvo.horarioAtraso || (atrasoOcorrencia?.horario ?? '');
        horarioSaida = regSalvo.horarioSaida || (saidaOcorrencia?.horario ?? '');
        motivoSaida = regSalvo.motivoSaida || (saidaOcorrencia?.motivo ?? '');
        responsavelSaida = regSalvo.responsavelSaida || (saidaOcorrencia?.responsavel ?? '');
        motivoLicenca = regSalvo.motivoLicenca || '';
      }

      const hist = historicoAgregado.mapaPorRa[raLookup] || {
        faltasDiario: 0,
        licencasDiario: 0,
        datasLicencaRegistradas: new Set<string>(),
        atrasosDiario: 0,
        datasAtrasoRegistradas: new Set<string>(),
        datasAtrasoReais: new Set<string>(),
        faltasConsecutivas: 0,
        atrasosConsecutivos: 0
      };

      const diasDispensaSet = integracaoCruzada.diasDispensaLetivosPorRa[raLookup] || new Set<string>();
      let dispensasExtrasNaoDuplicadas = 0;
      diasDispensaSet.forEach((ymd) => {
        const ehHojeDispensaAuto = ymd === dataSelecionada && statusEfetivo === 'licenca' && !regSalvo;
        if (!hist.datasLicencaRegistradas.has(ymd) && !ehHojeDispensaAuto) {
          dispensasExtrasNaoDuplicadas++;
        }
      });

      const hojeAutoLicenca = statusEfetivo === 'licenca' && !regSalvo ? 1 : 0;
      const hojeAutoAtraso = statusEfetivo === 'atrasado' && !regSalvo ? 1 : 0;

      const faltasBase = Number(a.total_faltas || a.faltas || a.faltas_acumuladas || 0);
      const licencasBase = Number(
        a.licencas_afastamentos || a.atestados_dias || (a.justificativas ? a.justificativas.length : 0)
      );
      const ajusteExtraLicenca = Number(licencasAjuste[raKey] ?? licencasAjuste[raLookup] ?? 0);
      const atrasosBase = Number(a.atrasos || a.total_atrasos || 0);
      const atrasosOcorrTotal = integracaoCruzada.atrasosCountOcorrenciasPorRa[raLookup] || 0;

      const faltasTotais = faltasBase + hist.faltasDiario + hist.licencasDiario + hojeAutoLicenca;
      const licencasAfastamentos = Math.max(
        0,
        licencasBase + hist.licencasDiario + hojeAutoLicenca + dispensasExtrasNaoDuplicadas + ajusteExtraLicenca
      );
      const faltasEfetivas = Math.max(0, faltasTotais - licencasAfastamentos);

      const hojeRealAtrasoExtra = statusEfetivo === 'atrasado' && !hist.datasAtrasoReais.has(dataSelecionada) ? 1 : 0;
      const atrasosAcumulados = atrasosBase + hist.datasAtrasoReais.size + hojeRealAtrasoExtra;
      const atrasosBrutos = Math.max(
        atrasosAcumulados,
        atrasosBase + hist.atrasosDiario + hojeAutoAtraso,
        atrasosBase + atrasosOcorrTotal
      );

      const tutor = String(a.tutor_2027 || a.tutor || a.tutor_2026 || 'Não atribuído').trim();

      return {
        id: a.id || raKey,
        ra: raKey,
        nome: String(a.nome || 'Estudante').trim().toUpperCase(),
        turma: String(a.turma || 'SEM TURMA').trim().toUpperCase(),
        segmento: inferirSegmento(a),
        tutor,
        telefone: a.telefone || a.contato || a.fone_responsavel || '',
        status: statusEfetivo,
        verificado,
        origem,
        horarioAtraso,
        horarioSaida,
        motivoSaida,
        responsavelSaida,
        motivoLicenca,
        dispensaAtiva,
        atrasoOcorrencia,
        saidaOcorrencia,
        faltasTotais,
        licencasAfastamentos,
        faltasEfetivas,
        atrasosAcumulados,
        atrasosBrutos,
        atrasosConsecutivos: hist.atrasosConsecutivos,
        faltasConsecutivas: hist.faltasConsecutivas
      };
    });

    // Ordenação estrita: 1º por Turma, 2º Ordem Alfabética pelo Nome
    return lista.sort((a, b) => {
      const cmpT = compararTurmas(a.turma, b.turma);
      if (cmpT !== 0) return cmpT;
      return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    });
  }, [alunosBase, registrosPresenca, integracaoCruzada, dataSelecionada, historicoAgregado, licencasAjuste]);

  // Contagem rápida por segmento e subconjunto ativo do segmento
  const contagemPorSegmento = useMemo(() => {
    let ef = 0;
    let em = 0;
    listaAlunosEnriquecida.forEach((a) => {
      if (a.segmento === 'Ensino Fundamental') ef++;
      else if (a.segmento === 'Ensino Médio') em++;
    });
    return { todos: listaAlunosEnriquecida.length, ef, em };
  }, [listaAlunosEnriquecida]);

  const alunosNoSegmento = useMemo(() => {
    if (segmentoSelecionado === 'TODOS') return listaAlunosEnriquecida;
    return listaAlunosEnriquecida.filter((a) => a.segmento === segmentoSelecionado);
  }, [listaAlunosEnriquecida, segmentoSelecionado]);

  // Progresso global por turma (preserva integridade ao salvar chamada completa da escola)
  const progressoPorTurmaGlobal = useMemo(() => {
    const mapa: Record<string, { turma: string; segmento: string; total: number; verificados: number; concluidosPorcentagem: number; estado: 'concluida' | 'em_andamento' | 'pendente' }> = {};
    listaAlunosEnriquecida.forEach((al) => {
      if (!mapa[al.turma]) {
        mapa[al.turma] = { turma: al.turma, segmento: al.segmento, total: 0, verificados: 0, concluidosPorcentagem: 0, estado: 'pendente' };
      }
      mapa[al.turma].total++;
      if (al.verificado) mapa[al.turma].verificados++;
    });

    return Object.values(mapa)
      .map((item) => {
        const pct = item.total > 0 ? Math.round((item.verificados / item.total) * 100) : 0;
        const estado: 'concluida' | 'em_andamento' | 'pendente' =
          item.verificados >= item.total && item.total > 0
            ? 'concluida'
            : item.verificados > 0
            ? 'em_andamento'
            : 'pendente';
        return { ...item, concluidosPorcentagem: pct, estado };
      })
      .sort((a, b) => compararTurmas(a.turma, b.turma));
  }, [listaAlunosEnriquecida]);

  // Progresso por turma visível conforme o segmento selecionado
  const progressoPorTurma = useMemo(() => {
    if (segmentoSelecionado === 'TODOS') return progressoPorTurmaGlobal;
    return progressoPorTurmaGlobal.filter((t) => t.segmento === segmentoSelecionado);
  }, [progressoPorTurmaGlobal, segmentoSelecionado]);

  const resumoProgressoDia = useMemo(() => {
    const totalTurmas = progressoPorTurma.length;
    const turmasConcluidas = progressoPorTurma.filter((t) => t.estado === 'concluida').length;
    const totalAlunos = alunosNoSegmento.length;
    const verificadosAlunos = alunosNoSegmento.filter((a) => a.verificado).length;
    return { totalTurmas, turmasConcluidas, totalAlunos, verificadosAlunos };
  }, [progressoPorTurma, alunosNoSegmento]);

  // Filtros aplicados mantendo ordenação Turma -> Alfabética
  const alunosFiltrados = useMemo(() => {
    return alunosNoSegmento.filter((a) => {
      if (turmaSelecionada !== 'TODAS' && a.turma !== turmaSelecionada.toUpperCase()) {
        return false;
      }
      if (filtroStatus === 'PENDENTE') {
        if (a.verificado) return false;
      } else if (filtroStatus === 'ATRASO_CONSECUTIVO_3') {
        if (a.atrasosConsecutivos < 3) return false;
      } else if (filtroStatus === 'ATRASO_CONSECUTIVO_2') {
        if (a.atrasosConsecutivos < 2) return false;
      } else if (filtroStatus === 'FALTA_CONSECUTIVA_3') {
        if (a.faltasConsecutivas < 3) return false;
      } else if (filtroStatus === 'FALTA_CONSECUTIVA_2') {
        if (a.faltasConsecutivas < 2) return false;
      } else if (filtroStatus !== 'TODOS' && a.status !== filtroStatus) {
        return false;
      }
      if (filtroBusca.trim()) {
        const termo = filtroBusca.toLowerCase().trim();
        const textoBusca = `${a.nome} ${a.ra} ${a.turma} ${a.segmento} ${a.tutor}`.toLowerCase();
        if (!textoBusca.includes(termo)) return false;
      }
      return true;
    });
  }, [alunosNoSegmento, turmaSelecionada, filtroStatus, filtroBusca]);

  // Agrupamento visual por Turma (cada grupo já vem ordenado alfabeticamente)
  const gruposPorTurma = useMemo(() => {
    const map = new Map<string, AlunoPresenca[]>();
    alunosFiltrados.forEach((al) => {
      if (!map.has(al.turma)) map.set(al.turma, []);
      map.get(al.turma)!.push(al);
    });
    return Array.from(map.entries()).map(([turma, alunos]) => {
      const prog = progressoPorTurma.find((p) => p.turma === turma);
      return {
        turma,
        segmento: prog?.segmento ?? alunos[0]?.segmento ?? '',
        alunos,
        totalTurma: prog?.total ?? alunos.length,
        verificadosTurma: prog?.verificados ?? alunos.filter((x) => x.verificado).length,
        estadoTurma: prog?.estado ?? 'pendente'
      };
    });
  }, [alunosFiltrados, progressoPorTurma]);

  // Estatísticas globais, do segmento ou da turma selecionada
  const estatisticas = useMemo(() => {
    const base =
      turmaSelecionada === 'TODAS'
        ? alunosNoSegmento
        : alunosNoSegmento.filter((a) => a.turma === turmaSelecionada.toUpperCase());
    const total = base.length;
    let presentes = 0;
    let atrasados = 0;
    let saidasAntecipadas = 0;
    let faltosos = 0;
    let licencas = 0;

    let somaFaltasTotais = 0;
    let somaLicencas = 0;
    let somaFaltasEfetivas = 0;
    let faltas3Seguidos = 0;
    let atrasos3Seguidos = 0;
    let atrasos2Seguidos = 0;

    base.forEach((a) => {
      if (a.status === 'presente') presentes++;
      else if (a.status === 'atrasado') atrasados++;
      else if (a.status === 'saida_antecipada') saidasAntecipadas++;
      else if (a.status === 'falta') faltosos++;
      else if (a.status === 'licenca') licencas++;

      somaFaltasTotais += a.faltasTotais;
      somaLicencas += a.licencasAfastamentos;
      somaFaltasEfetivas += a.faltasEfetivas;
      if (a.faltasConsecutivas >= 3) faltas3Seguidos++;
      if (a.atrasosConsecutivos >= 3) atrasos3Seguidos++;
      if (a.atrasosConsecutivos >= 2) atrasos2Seguidos++;
    });

    // Atestado Médico / Licença isenta o aluno de presença e falta (sai do denominador da taxa)
    const totalAvaliavel = Math.max(0, total - licencas);
    const totalPresentesEfetivos = presentes + atrasados + saidasAntecipadas;
    const taxaPresenca = totalAvaliavel > 0 ? ((totalPresentesEfetivos / totalAvaliavel) * 100).toFixed(1) : '100.0';

    return {
      total,
      totalAvaliavel,
      totalPresentesEfetivos,
      presentes,
      atrasados,
      saidasAntecipadas,
      faltosos,
      licencas,
      taxaPresenca,
      somaFaltasTotais,
      somaLicencas,
      somaFaltasEfetivas,
      faltas3Seguidos,
      atrasos3Seguidos,
      atrasos2Seguidos
    };
  }, [alunosNoSegmento, turmaSelecionada]);

  const [isSupervisorReadOnly, setIsSupervisorReadOnly] = useState<boolean>(() => isPerfilSomenteLeitura());

  useEffect(() => {
    const syncReadOnly = () => setIsSupervisorReadOnly(isPerfilSomenteLeitura());
    window.addEventListener('taborrolechange', syncReadOnly);
    window.addEventListener('clovis_role_changed', syncReadOnly);
    window.addEventListener('clovis_simulated_user_changed', syncReadOnly);
    window.addEventListener('storage', syncReadOnly);
    return () => {
      window.removeEventListener('taborrolechange', syncReadOnly);
      window.removeEventListener('clovis_role_changed', syncReadOnly);
      window.removeEventListener('clovis_simulated_user_changed', syncReadOnly);
      window.removeEventListener('storage', syncReadOnly);
    };
  }, []);

  const podeEditarAgora = !isSupervisorReadOnly && podeLancarNoDia && !carregandoDia && registrosDataCarregada === dataSelecionada;

  // Ação: Alterar status individual
  const handleAlterarStatus = (
    ra: string,
    novoStatus: StatusPresenca,
    extras?: { horarioAtraso?: string; horarioSaida?: string; motivoSaida?: string; responsavelSaida?: string; motivoLicenca?: string }
  ) => {
    if (isSupervisorReadOnly) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Modo Somente Leitura (Supervisor de Ensino): não é permitido alterar a chamada diária.', 'warning');
      }
      return;
    }
    if (carregandoDia || registrosDataCarregada !== dataSelecionada) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Aguarde carregar os dados desta data antes de lançar a chamada.', 'info');
      }
      return;
    }

    if (!podeLancarNoDia) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(
          'Este dia consta sem aulas na Agenda PEI. Habilite chamada extraordinária se desejar registrar.',
          'warning'
        );
      }
      return;
    }

    const al = listaAlunosEnriquecida.find((x) => x.ra === ra);

    // Regra 1: Atestado Médico / Dispensa isenta de presença e falta (vence de tudo)
    if (al?.dispensaAtiva && novoStatus !== 'licenca') {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(
          `${al.nome} possui Atestado/Dispensa (${al.dispensaAtiva.motivo}) nesta data — fica isento de presença e falta.`,
          'info'
        );
      }
      return;
    }

    // Regra 2: Saída Antecipada e Atraso registrados na Portaria/Ocorrências vencem falta ou presença
    if (novoStatus === 'falta' || novoStatus === 'presente') {
      if (al?.saidaOcorrencia) {
        if (typeof (window as any).showToast === 'function') {
          (window as any).showToast(
            `${al.nome} possui Saída Antecipada registrada (${al.saidaOcorrencia.horario}) nesta data. A Saída Antecipada prevalece sobre falta e presença.`,
            'info'
          );
        }
        return;
      }
      if (al?.atrasoOcorrencia) {
        if (typeof (window as any).showToast === 'function') {
          (window as any).showToast(
            `${al.nome} possui Atraso registrado (${al.atrasoOcorrencia.horario}) nesta data. O Atraso prevalece sobre falta e presença.`,
            'info'
          );
        }
        return;
      }
    }

    const agoraIso = new Date().toISOString();
    dirtyTargetRef.current = { data: dataSelecionada, ano: ANO_LETIVO_OPERACAO };
    dirtyRasRef.current.add(ra);
    setQtdAlteracoesPendentes(dirtyRasRef.current.size);
    setEstadoAutoSave('aguardando');

    setRegistrosPresenca((prev) => ({
      ...prev,
      [ra]: {
        status: novoStatus,
        horarioAtraso:
          novoStatus === 'atrasado'
            ? extras?.horarioAtraso ?? prev[ra]?.horarioAtraso ?? al?.horarioAtraso ?? '07:15'
            : undefined,
        horarioSaida:
          novoStatus === 'saida_antecipada'
            ? extras?.horarioSaida ?? prev[ra]?.horarioSaida ?? al?.horarioSaida ?? '11:30'
            : undefined,
        motivoSaida:
          novoStatus === 'saida_antecipada'
            ? extras?.motivoSaida ?? prev[ra]?.motivoSaida ?? al?.motivoSaida ?? 'Responsável veio buscar'
            : undefined,
        responsavelSaida:
          novoStatus === 'saida_antecipada'
            ? extras?.responsavelSaida ?? prev[ra]?.responsavelSaida ?? al?.responsavelSaida ?? ''
            : undefined,
        motivoLicenca:
          novoStatus === 'licenca'
            ? extras?.motivoLicenca ?? prev[ra]?.motivoLicenca ?? al?.motivoLicenca ?? 'Atestado Médico'
            : undefined,
        verificado: true,
        manualOverride: true,
        origem: 'manual',
        dataReferencia: dataSelecionada,
        atualizadoEm: agoraIso
      }
    }));
  };

  // Ação rápida: Registrar Saída Antecipada diretamente pela Presença Diária (grava em ocorrencias e vence falta/presença)
  const handleSalvarSaidaRapida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alunoSaidaSel) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Selecione um estudante para registrar a saída antecipada.', 'warning');
      }
      return;
    }
    setSalvandoSaidaForm(true);
    try {
      const user = obterUsuarioAtivoCompleto();
      const agoraIso = new Date().toISOString();
      const descCompleta = `Saída antecipada registrada às ${horarioSaidaForm}. Motivo: ${motivoSaidaForm}.${
        responsavelSaidaForm.trim() ? ` Responsável: ${responsavelSaidaForm.trim()}.` : ''
      }${obsSaidaForm.trim() ? ` Observações: ${obsSaidaForm.trim()}` : ''}`;

      // REGRA CRÍTICA: Sem id ou _id no payload enviado ao banco
      const payload = {
        ra: alunoSaidaSel.ra,
        nomeAluno: alunoSaidaSel.nome,
        turma: alunoSaidaSel.turma,
        tipo: 'SAIDA_ANTECIPADA',
        categoria: 'Saída Antecipada',
        descricao: descCompleta,
        isSaidaAntecipada: true,
        horarioSaida: horarioSaidaForm,
        motivo: motivoSaidaForm,
        motivoSaida: motivoSaidaForm,
        responsavelRetirada: responsavelSaidaForm.trim(),
        data: dataSelecionada,
        anoLetivo: Number(ANO_LETIVO_OPERACAO),
        autor: `${user.nome || user.email} (${user.cargo || 'Gestão'})`,
        autor_nome: user.nome || user.email,
        autor_cargo: user.cargo || '',
        autor_email: user.email || '',
        criadoEm: agoraIso,
        atualizadoEm: agoraIso
      };

      const docRef = await addDoc(collection(db, 'ocorrencias'), payload);
      notifyCollectionChanged('ocorrencias', docRef.id);

      // Atualiza imediatamente o registro do dia (vence falta ou presença, salvo se houver Atestado Médico ativo)
      const raChave = normalizarRaChave(alunoSaidaSel.ra) || String(alunoSaidaSel.ra);
      const alunoEnriq = listaAlunosEnriquecida.find((x) => normalizarRaLookup(x.ra) === normalizarRaLookup(raChave));
      if (!alunoEnriq?.dispensaAtiva && podeEditarAgora) {
        dirtyTargetRef.current = { data: dataSelecionada, ano: ANO_LETIVO_OPERACAO };
        dirtyRasRef.current.add(raChave);
        setQtdAlteracoesPendentes(dirtyRasRef.current.size);
        setEstadoAutoSave('aguardando');
        setRegistrosPresenca((prev) => ({
          ...prev,
          [raChave]: {
            status: 'saida_antecipada',
            horarioSaida: horarioSaidaForm,
            motivoSaida: motivoSaidaForm,
            responsavelSaida: responsavelSaidaForm.trim() || undefined,
            verificado: true,
            manualOverride: false,
            origem: 'saida_ocorrencia',
            dataReferencia: dataSelecionada,
            atualizadoEm: agoraIso
          }
        }));
      }

      setModalSaidaAberto(false);
      setAlunoSaidaSel(null);
      setBuscaAlunoSaida('');
      setResponsavelSaidaForm('');
      setObsSaidaForm('');
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Saída antecipada registrada! O status prevalece sobre falta e presença.', 'success');
      }
    } catch (err: any) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Erro ao registrar saída antecipada: ' + (err?.message || err), 'error');
      }
    } finally {
      setSalvandoSaidaForm(false);
    }
  };

  // Ação rápida: Lançar Atestado Médico (1 dia ou período) direto pela Presença Diária — isenta de presença e falta
  const handleSalvarAtestadoRapido = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alunoAtestadoSel) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Selecione um estudante para lançar o atestado médico.', 'warning');
      }
      return;
    }
    const ini = dataInicioAtestado || dataSelecionada;
    const fim = dataFimAtestado && dataFimAtestado >= ini ? dataFimAtestado : ini;

    setSalvandoAtestadoForm(true);
    try {
      const user = obterUsuarioAtivoCompleto();
      const agoraIso = new Date().toISOString();
      const descCompleta = `${motivoAtestadoForm} válido de ${formatarDataBr(ini)} até ${formatarDataBr(fim)} (isenta presença e falta).${
        cidCrmAtestado.trim() ? ` Ref./CRM/CID: ${cidCrmAtestado.trim()}.` : ''
      }${obsAtestadoForm.trim() ? ` Observações: ${obsAtestadoForm.trim()}` : ''}`;

      // REGRA CRÍTICA: Sem id ou _id no payload enviado ao banco
      const payload = {
        ra: alunoAtestadoSel.ra,
        nomeAluno: alunoAtestadoSel.nome,
        turma: alunoAtestadoSel.turma,
        tipo: 'ATESTADO_MEDICO',
        categoria: motivoAtestadoForm,
        descricao: descCompleta,
        isAtestado: true,
        isDispensa: true,
        motivo: motivoAtestadoForm,
        motivoDispensa: motivoAtestadoForm,
        cidCrm: cidCrmAtestado.trim(),
        data: ini,
        dataInicio: ini,
        dataFim: fim,
        anoLetivo: Number(ANO_LETIVO_OPERACAO),
        autor: `${user.nome || user.email} (${user.cargo || 'Gestão'})`,
        autor_nome: user.nome || user.email,
        autor_cargo: user.cargo || '',
        autor_email: user.email || '',
        criadoEm: agoraIso,
        atualizadoEm: agoraIso
      };

      const docRef = await addDoc(collection(db, 'ocorrencias'), payload);
      notifyCollectionChanged('ocorrencias', docRef.id);

      // Se a data selecionada estiver dentro do período do atestado, isenta imediatamente na chamada
      if (dataSelecionada >= ini && dataSelecionada <= fim && podeEditarAgora) {
        const raChave = normalizarRaChave(alunoAtestadoSel.ra) || String(alunoAtestadoSel.ra);
        dirtyTargetRef.current = { data: dataSelecionada, ano: ANO_LETIVO_OPERACAO };
        dirtyRasRef.current.add(raChave);
        setQtdAlteracoesPendentes(dirtyRasRef.current.size);
        setEstadoAutoSave('aguardando');
        setRegistrosPresenca((prev) => ({
          ...prev,
          [raChave]: {
            status: 'licenca',
            motivoLicenca: motivoAtestadoForm,
            verificado: true,
            manualOverride: false,
            origem: 'dispensa',
            dataReferencia: dataSelecionada,
            atualizadoEm: agoraIso
          }
        }));
      }

      setModalAtestadoAberto(false);
      setAlunoAtestadoSel(null);
      setBuscaAlunoAtestado('');
      setCidCrmAtestado('');
      setObsAtestadoForm('');
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(
          `Atestado registrado (${formatarDataBr(ini)} a ${formatarDataBr(fim)})! O estudante fica isento de presença e falta no período.`,
          'success'
        );
      }
    } catch (err: any) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Erro ao registrar atestado: ' + (err?.message || err), 'error');
      }
    } finally {
      setSalvandoAtestadoForm(false);
    }
  };

  // Ação: Confirmar estudantes restantes de UMA turma específica como Presentes (mantendo Atestados, Saídas Antecipadas e Atrasos)
  const handleConfirmarTurmaPresentes = (turmaAlvo: string) => {
    if (!podeEditarAgora) return;

    const alunosDaTurma = listaAlunosEnriquecida.filter((a) => a.turma === turmaAlvo);
    const agoraIso = new Date().toISOString();
    let qtdConfirmados = 0;
    const alteracoesTurma: Record<string, RegistroPresencaItem> = {};

    alunosDaTurma.forEach((a) => {
      if (a.dispensaAtiva) {
        alteracoesTurma[a.ra] = {
          status: 'licenca',
          motivoLicenca: a.dispensaAtiva.motivo,
          verificado: true,
          manualOverride: false,
          origem: 'dispensa',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        return;
      }
      if (a.saidaOcorrencia) {
        alteracoesTurma[a.ra] = {
          status: 'saida_antecipada',
          horarioSaida: a.saidaOcorrencia.horario,
          motivoSaida: a.saidaOcorrencia.motivo || 'Saída Antecipada',
          responsavelSaida: a.saidaOcorrencia.responsavel || undefined,
          verificado: true,
          manualOverride: false,
          origem: 'saida_ocorrencia',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        return;
      }
      if (a.atrasoOcorrencia) {
        alteracoesTurma[a.ra] = {
          status: 'atrasado',
          horarioAtraso: a.atrasoOcorrencia.horario,
          verificado: true,
          manualOverride: false,
          origem: 'atraso_ocorrencia',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        return;
      }
      if (!registrosPresenca[a.ra]?.verificado) {
        alteracoesTurma[a.ra] = {
          status: 'presente',
          verificado: true,
          manualOverride: false,
          origem: 'manual',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        qtdConfirmados++;
      }
    });

    const rasModificados = Object.keys(alteracoesTurma);
    if (rasModificados.length > 0) {
      dirtyTargetRef.current = { data: dataSelecionada, ano: ANO_LETIVO_OPERACAO };
      rasModificados.forEach((ra) => dirtyRasRef.current.add(ra));
      setQtdAlteracoesPendentes(dirtyRasRef.current.size);
      setEstadoAutoSave('aguardando');
      setRegistrosPresenca((prev) => ({ ...prev, ...alteracoesTurma }));
    }

    if (typeof (window as any).showToast === 'function') {
      (window as any).showToast(
        `Turma ${turmaAlvo} confirmada! (${qtdConfirmados} presentes; atestados, saídas antecipadas e atrasos preservados)`,
        'success'
      );
    }
  };

  // Ação: Confirmar todos visíveis como presentes (preservando Atestados, Saídas Antecipadas e Atrasos)
  const handleMarcarTodosPresentes = () => {
    if (carregandoDia || registrosDataCarregada !== dataSelecionada) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Aguarde o carregamento da data selecionada antes de confirmar.', 'info');
      }
      return;
    }
    if (!podeLancarNoDia) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Dia não letivo na Agenda PEI. Habilite a chamada extraordinária se necessário.', 'warning');
      }
      return;
    }

    const agoraIso = new Date().toISOString();
    const atualizados = { ...registrosPresenca };
    const rasModificados: string[] = [];
    let contPres = 0;
    let contPreservados = 0;

    alunosFiltrados.forEach((a) => {
      if (a.dispensaAtiva) {
        atualizados[a.ra] = {
          status: 'licenca',
          motivoLicenca: a.dispensaAtiva.motivo,
          verificado: true,
          manualOverride: false,
          origem: 'dispensa',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        rasModificados.push(a.ra);
        contPreservados++;
      } else if (a.saidaOcorrencia) {
        atualizados[a.ra] = {
          status: 'saida_antecipada',
          horarioSaida: a.saidaOcorrencia.horario,
          motivoSaida: a.saidaOcorrencia.motivo || 'Saída Antecipada',
          responsavelSaida: a.saidaOcorrencia.responsavel || undefined,
          verificado: true,
          manualOverride: false,
          origem: 'saida_ocorrencia',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        rasModificados.push(a.ra);
        contPreservados++;
      } else if (a.atrasoOcorrencia) {
        atualizados[a.ra] = {
          status: 'atrasado',
          horarioAtraso: a.atrasoOcorrencia.horario,
          verificado: true,
          manualOverride: false,
          origem: 'atraso_ocorrencia',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        rasModificados.push(a.ra);
        contPreservados++;
      } else if (a.verificado && a.status !== 'presente') {
        atualizados[a.ra] = {
          ...(atualizados[a.ra] || { status: a.status }),
          verificado: true,
          dataReferencia: dataSelecionada
        };
        contPreservados++;
      } else if (!atualizados[a.ra]?.verificado) {
        atualizados[a.ra] = {
          status: 'presente',
          verificado: true,
          manualOverride: false,
          origem: 'manual',
          dataReferencia: dataSelecionada,
          atualizadoEm: agoraIso
        };
        rasModificados.push(a.ra);
        contPres++;
      }
    });

    if (rasModificados.length > 0) {
      dirtyTargetRef.current = { data: dataSelecionada, ano: ANO_LETIVO_OPERACAO };
      rasModificados.forEach((ra) => dirtyRasRef.current.add(ra));
      setQtdAlteracoesPendentes(dirtyRasRef.current.size);
      setEstadoAutoSave('aguardando');
    }

    setRegistrosPresenca(atualizados);
    if (typeof (window as any).showToast === 'function') {
      (window as any).showToast(
        `${contPres} estudantes confirmados como Presentes (${contPreservados} dispensas/atrasos/faltas preservados).`,
        'success'
      );
    }
  };

  // Ação: Ajuste rápido de licenças/atestados retroativos (atualiza imediatamente a 3ª métrica)
  const handleAjustarLicencaExtra = async (ra: string, delta: number, valorAtualLicencas: number) => {
    if (delta < 0 && valorAtualLicencas <= 0) return;
    const novoMapa = {
      ...licencasAjuste,
      [ra]: Number(licencasAjuste[ra] || 0) + delta
    };
    setLicencasAjuste(novoMapa);
    const ajusteKey = `licencas_ajuste_${ANO_LETIVO_OPERACAO}`;
    try {
      localStorage.setItem(`clovis_${ajusteKey}`, JSON.stringify(novoMapa));
      await setDoc(
        doc(db, 'config_escola', ajusteKey),
        {
          anoLetivo: ANO_LETIVO_OPERACAO,
          ajustes: novoMapa,
          atualizadoPor: activeUser.nome,
          atualizadoEm: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (e) {
      console.warn('Erro ao salvar ajuste de licença:', e);
    }
  };

  const montarPayloadDeltaChamada = useCallback(
    (
      ctx: {
        dataSelecionada: string;
        ANO_LETIVO_OPERACAO: string;
        turmaSelecionada: string;
        registrosDataCarregada: string | null;
        carregandoDia: boolean;
        registrosPresenca: Record<string, RegistroPresencaItem>;
        listaAlunosEnriquecida: AlunoPresenca[];
        progressoPorTurmaGlobal: { turma: string; estado: 'concluida' | 'em_andamento' | 'pendente' }[];
        dayStatus: DayStatusResult;
        estatisticas: any;
        activeUser: { nome: string };
      },
      modo: 'parcial' | 'final' | 'auto',
      rasParaEnviar: string[]
    ) => {
      const agoraIso = new Date().toISOString();
      const docId = `chamada_${ctx.dataSelecionada}_${ctx.ANO_LETIVO_OPERACAO}`;
      const registrosDelta: Record<string, RegistroPresencaItem> = {};

      // 1. Inclui os RAs alterados nesta sessão para a data atual
      rasParaEnviar.forEach((ra) => {
        const reg = ctx.registrosPresenca[ra];
        if (!reg) return;
        if (reg.dataReferencia && reg.dataReferencia !== ctx.dataSelecionada) return;
        registrosDelta[ra] = {
          ...reg,
          dataReferencia: ctx.dataSelecionada,
          atualizadoEm: reg.atualizadoEm || agoraIso
        };
      });

      // 1b. No salvamento manual ("Salvar Parcial" ou "Salvar Chamada"), garante envio de TODOS os alunos já conferidos nesta data
      // (mesclados de forma atômica por RA e timestamp no servidor, sem jamais sobrescrever colegas nem aceitar dados de outro dia)
      if (modo !== 'auto') {
        Object.entries(ctx.registrosPresenca).forEach(([ra, reg]) => {
          if (!reg || !reg.verificado) return;
          if (reg.dataReferencia && reg.dataReferencia !== ctx.dataSelecionada) return;
          if (!registrosDelta[ra]) {
            registrosDelta[ra] = {
              ...reg,
              dataReferencia: ctx.dataSelecionada,
              atualizadoEm: reg.atualizadoEm || agoraIso
            };
          }
        });
      }

      // 2. No salvamento manual (ou quando já há alterações reais), consolida atestados, saídas antecipadas e atrasos DO DIA selecionado
      if (modo !== 'auto' || Object.keys(registrosDelta).length > 0) {
        ctx.listaAlunosEnriquecida.forEach((a) => {
          const regAtual = ctx.registrosPresenca[a.ra];
          const precisaSobrescrever =
            (a.dispensaAtiva && regAtual?.status !== 'licenca') ||
            ((a.saidaOcorrencia || a.atrasoOcorrencia) && (regAtual?.status === 'falta' || regAtual?.status === 'presente'));
          if ((!regAtual && (a.dispensaAtiva || a.saidaOcorrencia || a.atrasoOcorrencia)) || precisaSobrescrever) {
            registrosDelta[a.ra] = {
              status: a.status,
              horarioAtraso: a.horarioAtraso || undefined,
              horarioSaida: a.horarioSaida || undefined,
              motivoSaida: a.motivoSaida || undefined,
              responsavelSaida: a.responsavelSaida || undefined,
              motivoLicenca: a.motivoLicenca || undefined,
              verificado: true,
              manualOverride: false,
              origem: a.origem,
              dataReferencia: ctx.dataSelecionada,
              atualizadoEm: agoraIso
            };
          }
        });
      }

      const turmasConcluidasLista = ctx.progressoPorTurmaGlobal
        .filter((t) => t.estado === 'concluida')
        .map((t) => t.turma);
      const todasConcluidas =
        ctx.progressoPorTurmaGlobal.length > 0 &&
        turmasConcluidasLista.length >= ctx.progressoPorTurmaGlobal.length;
      const statusChamada: 'em_andamento' | 'concluida' =
        modo === 'parcial' || !todasConcluidas ? 'em_andamento' : 'concluida';

      return {
        docId,
        agoraIso,
        registrosDelta,
        turmasConcluidasLista,
        statusChamada,
        payload: {
          mergeMode: 'delta',
          data: ctx.dataSelecionada,
          anoLetivo: ctx.ANO_LETIVO_OPERACAO,
          turma: ctx.turmaSelecionada,
          statusChamada,
          agendaStatusLabel: ctx.dayStatus.statusLabel,
          registrosDelta,
          turmasConcluidas: turmasConcluidasLista,
          resumo: ctx.estatisticas,
          atualizadoPor: ctx.activeUser.nome,
          atualizadoEm: agoraIso
        }
      };
    },
    []
  );

  // Mantém referência sempre atualizada para auto-save de 3 min e flush seguro ao sair/trocar data
  latestPersistCtxRef.current = {
    dataSelecionada,
    ANO_LETIVO_OPERACAO,
    turmaSelecionada,
    podeLancarNoDia,
    carregandoDia,
    registrosDataCarregada,
    registrosPresenca,
    listaAlunosEnriquecida,
    progressoPorTurmaGlobal,
    dayStatus,
    estatisticas,
    activeUser
  };
  if (
    dirtyRasRef.current.size > 0 &&
    !carregandoDia &&
    registrosDataCarregada === dataSelecionada &&
    dirtyTargetRef.current?.data === dataSelecionada &&
    dirtyTargetRef.current?.ano === ANO_LETIVO_OPERACAO
  ) {
    dirtyPersistCtxRef.current = {
      ...latestPersistCtxRef.current,
      dirtyRasSnapshot: Array.from(dirtyRasRef.current)
    };
  }

  // Persistência direta com mesclagem atômica por RA no banco (nunca atravessa alterações de outro dia ou de outro gestor)
  const persistirChamadaNoBanco = useCallback(
    async (modo: 'parcial' | 'final' | 'auto' = 'auto') => {
      const ctx = latestPersistCtxRef.current;
      if (!ctx || !ctx.podeLancarNoDia) return;
      if (ctx.carregandoDia || ctx.registrosDataCarregada !== ctx.dataSelecionada) return;

      const isManual = modo !== 'auto';
      const rasSnapshot = Array.from(dirtyRasRef.current);
      if (!isManual && rasSnapshot.length === 0) return;

      if (autoSaveInFlightRef.current) {
        if (!isManual) return;
        // Se o usuário clicou manualmente em Salvar enquanto um auto-save estava em andamento, aguarda finalizar e salva em seguida
        let waited = 0;
        while (autoSaveInFlightRef.current && waited < 5000) {
          await new Promise((r) => setTimeout(r, 100));
          waited += 100;
        }
        if (autoSaveInFlightRef.current) return;
      }

      const ctxEfetivo = latestPersistCtxRef.current || ctx;
      const rasSnapshotEfetivo = Array.from(dirtyRasRef.current);

      const timestampsEnviados: Record<string, string> = {};
      rasSnapshotEfetivo.forEach((ra) => {
        timestampsEnviados[ra] = String(ctxEfetivo.registrosPresenca[ra]?.atualizadoEm || '');
      });

      const { docId, agoraIso, registrosDelta, turmasConcluidasLista, statusChamada, payload } =
        montarPayloadDeltaChamada(ctxEfetivo, modo, rasSnapshotEfetivo);

      if (!isManual && Object.keys(registrosDelta).length === 0) return;

      if (isManual && Object.keys(registrosDelta).length === 0) {
        if (typeof (window as any).showToast === 'function') {
          (window as any).showToast(
            'Nenhum estudante foi marcado ou confirmado ainda nesta data. Confirme uma turma ou marque faltas/atrasos antes de salvar.',
            'info'
          );
        }
        return;
      }

      if (isManual) setSalvando(true);
      autoSaveInFlightRef.current = true;
      setEstadoAutoSave('salvando');

      try {
        const res = await fetch(`/api/db/frequencia_diaria/${encodeURIComponent(docId)}`, {
          method: 'PUT',
          headers: getAuthHeaders(),
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }

        const resJson = await res.json().catch(() => ({}));

        // Remove da fila de pendências somente os RAs que não foram editados novamente enquanto a requisição estava em voo
        const ctxAtual = latestPersistCtxRef.current;
        rasSnapshotEfetivo.forEach((ra) => {
          const tsAtual = String(ctxAtual?.registrosPresenca?.[ra]?.atualizadoEm || '');
          if (tsAtual === timestampsEnviados[ra]) {
            dirtyRasRef.current.delete(ra);
          }
        });
        setQtdAlteracoesPendentes(dirtyRasRef.current.size);

        // Atualiza a tela com o estado mesclado retornado pelo servidor (preservando novas edições locais mais recentes)
        if (resJson?.doc?.registros && ctxAtual?.dataSelecionada === ctxEfetivo.dataSelecionada) {
          const mapaMesclado = normalizarMapaRegistrosChamada(resJson.doc.registros);
          setRegistrosPresenca((prev) => {
            const next = { ...mapaMesclado };
            Object.entries(prev).forEach(([raKey, itemLocal]) => {
              if (!itemLocal) return;
              if (dirtyRasRef.current.has(raKey)) {
                next[raKey] = itemLocal;
              } else if (
                itemLocal.dataReferencia === ctxEfetivo.dataSelecionada &&
                itemLocal.atualizadoEm &&
                (!next[raKey]?.atualizadoEm || String(itemLocal.atualizadoEm) > String(next[raKey].atualizadoEm))
              ) {
                next[raKey] = itemLocal;
              }
            });
            return next;
          });
          setStatusSalvamentoDoc(resJson.doc.statusChamada || statusChamada);
        }

        if (dirtyRasRef.current.size === 0) {
          dirtyTargetRef.current = null;
          dirtyPersistCtxRef.current = null;
          setEstadoAutoSave('salvo');
          const dt = new Date(agoraIso);
          setUltimoSalvamentoTexto(
            `${isManual ? 'Salvo em' : 'Salvo automaticamente às'} ${
              isManual ? `${dt.toLocaleDateString('pt-BR')} às ` : ''
            }${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${ctxEfetivo.activeUser.nome}`
          );
        } else {
          setEstadoAutoSave('aguardando');
        }

        notifyCollectionChanged('frequencia_diaria', docId);
        window.dispatchEvent(new CustomEvent('frequenciadiariaupdated'));

        if (isManual && typeof (window as any).showToast === 'function') {
          if (resJson?.ignored) {
            (window as any).showToast(
              'Nenhum registro novo desta data precisou ser gravado no banco.',
              'info'
            );
          } else {
            const totalSalvos = Object.keys(resJson?.doc?.registros || registrosDelta).length;
            (window as any).showToast(
              modo === 'parcial'
                ? `Progresso salvo no banco (${totalSalvos} alunos registrados · ${turmasConcluidasLista.length}/${ctxEfetivo.progressoPorTurmaGlobal.length} turmas concluídas).`
                : `Chamada diária salva no banco com sucesso! (${totalSalvos} alunos registrados)`,
              'success'
            );
          }
        }
      } catch (err) {
        console.error('Erro ao salvar chamada:', err);
        setEstadoAutoSave('erro');
        setUltimoSalvamentoTexto('Falha de rede ao salvar — nova tentativa automática em breve');

        if (isManual && typeof (window as any).showToast === 'function') {
          (window as any).showToast('Não foi possível conectar ao banco agora. Tente novamente em instantes.', 'warning');
        }
      } finally {
        autoSaveInFlightRef.current = false;
        if (isManual) setSalvando(false);
      }
    },
    [montarPayloadDeltaChamada]
  );

  // Flush seguro (somente delta dos RAs alterados nesta data) ao trocar de data, ocultar aba ou sair da página
  const flushAutoSaveKeepalive = useCallback(
    (ctxSnapshot?: any) => {
      const ctx = ctxSnapshot || dirtyPersistCtxRef.current;
      if (!ctx || !ctx.podeLancarNoDia || ctx.carregandoDia) return;
      if (ctx.registrosDataCarregada !== ctx.dataSelecionada) return;
      const rasSnapshot: string[] = Array.isArray(ctx.dirtyRasSnapshot)
        ? ctx.dirtyRasSnapshot
        : Array.from(dirtyRasRef.current);
      if (rasSnapshot.length === 0) return;

      const { docId, registrosDelta, payload } = montarPayloadDeltaChamada(ctx, 'auto', rasSnapshot);
      if (Object.keys(registrosDelta).length === 0) return;

      try {
        fetch(`/api/db/frequencia_diaria/${encodeURIComponent(docId)}`, {
          method: 'PUT',
          keepalive: true,
          headers: getAuthHeaders(),
          body: JSON.stringify(payload)
        }).catch(() => {});
      } catch {}
    },
    [montarPayloadDeltaChamada]
  );

  // 6. Auto-save periódico a cada 3 minutos APENAS quando existem alterações locais pendentes na data carregada
  useEffect(() => {
    if (qtdAlteracoesPendentes === 0 || !podeEditarAgora) {
      if (autoSaveIntervalRef.current) {
        window.clearInterval(autoSaveIntervalRef.current);
        autoSaveIntervalRef.current = null;
      }
      return;
    }

    if (autoSaveIntervalRef.current) window.clearInterval(autoSaveIntervalRef.current);
    autoSaveIntervalRef.current = window.setInterval(() => {
      if (dirtyRasRef.current.size > 0 && !autoSaveInFlightRef.current) {
        persistirChamadaNoBanco('auto');
      }
    }, AUTO_SAVE_INTERVAL_MS);

    return () => {
      if (autoSaveIntervalRef.current) {
        window.clearInterval(autoSaveIntervalRef.current);
        autoSaveIntervalRef.current = null;
      }
    };
  }, [qtdAlteracoesPendentes > 0, podeEditarAgora, persistirChamadaNoBanco]);

  // 6b. Garante envio apenas do delta alterado caso o usuário troque de data ou feche a aba antes dos 3 minutos
  useEffect(() => {
    return () => {
      if (dirtyRasRef.current.size > 0 && dirtyPersistCtxRef.current) {
        flushAutoSaveKeepalive(dirtyPersistCtxRef.current);
      }
    };
  }, [dataSelecionada, ANO_LETIVO_OPERACAO, flushAutoSaveKeepalive]);

  useEffect(() => {
    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden' && dirtyRasRef.current.size > 0) {
        flushAutoSaveKeepalive();
      }
    };
    const onBeforeUnload = () => {
      if (dirtyRasRef.current.size > 0) {
        flushAutoSaveKeepalive();
      }
    };
    const onOnline = () => {
      if (dirtyRasRef.current.size > 0) {
        persistirChamadaNoBanco('auto');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    window.addEventListener('pagehide', onBeforeUnload);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('pagehide', onBeforeUnload);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('online', onOnline);
    };
  }, [flushAutoSaveKeepalive, persistirChamadaNoBanco]);

  // Ação: Salvar chamada manualmente (Parcial "Continuar Depois" OU Finalizada)
  const handleSalvarChamada = async (modo: 'parcial' | 'final' = 'final') => {
    if (carregandoDia || registrosDataCarregada !== dataSelecionada) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Aguarde o carregamento da data selecionada antes de salvar.', 'info');
      }
      return;
    }
    if (!podeLancarNoDia) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Habilite a chamada extraordinária para salvar em dia não letivo.', 'warning');
      }
      return;
    }
    await persistirChamadaNoBanco(modo);
  };

  // LGPD: primeiro nome (ou inicial se repetido na turma)
  const formatarNomeLgpd = useCallback(
    (nomeCompleto: string, turmaRef: string): string => {
      const limpo = (nomeCompleto || '').trim();
      if (!limpo) return 'Estudante';
      const partes = limpo.split(/\s+/);
      const primeiroNome = partes[0] || limpo;

      const colegasNaTurma = alunosBase.filter(
        (a) => String(a.turma || '').trim().toUpperCase() === turmaRef.toUpperCase()
      );
      const repetidos = colegasNaTurma.filter((a) => {
        const p = String(a.nome || '').trim().split(/\s+/)[0];
        return p.toLowerCase() === primeiroNome.toLowerCase();
      });

      if (repetidos.length > 1 && partes.length > 1) {
        const sobrenomeInicial = partes[1].charAt(0).toUpperCase();
        return `${primeiroNome} ${sobrenomeInicial}.`;
      }
      return primeiroNome;
    },
    [alunosBase]
  );

  const gerarMensagemIndividualWhatsApp = (aluno: AlunoPresenca): string => {
    if (aluno.atrasosConsecutivos >= 3) {
      const infoHoje =
        aluno.status === 'atrasado' && aluno.horarioAtraso ? ` (hoje às ${aluno.horarioAtraso})` : '';
      return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Notamos que o(a) estudante ${aluno.nome} (${aluno.turma}) completou ${aluno.atrasosConsecutivos} dias seguidos chegando atrasado(a)${infoHoje}, somando ${aluno.atrasosAcumulados} atrasos reais no período. Aconteceu alguma coisa? Gostaria de conversar para entendermos como podemos ajudar.`;
    }
    if (aluno.atrasosConsecutivos === 2) {
      const infoHoje =
        aluno.status === 'atrasado' && aluno.horarioAtraso ? ` (hoje às ${aluno.horarioAtraso})` : '';
      return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Registramos que o(a) estudante ${aluno.nome} (${aluno.turma}) chegou atrasado(a) por 2 dias seguidos${infoHoje} (${aluno.atrasosAcumulados} atrasos reais no período). Está tudo bem? Pedimos atenção ao horário de entrada para não prejudicar a rotina escolar.`;
    }
    if (aluno.faltasConsecutivas >= 3) {
      return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Notamos que o(a) estudante ${aluno.nome} (${aluno.turma}) completou ${aluno.faltasConsecutivas} dias seguidos de ausência sem justificativa (${aluno.faltasEfetivas} faltas efetivas). Aconteceu alguma coisa? Por favor, nos dê um retorno ou informe se há atestado médico.`;
    }
    if (aluno.status === 'saida_antecipada') {
      const horaTxt = aluno.horarioSaida ? ` às ${aluno.horarioSaida}` : '';
      return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Confirmamos o registro de saída antecipada do(a) estudante ${aluno.nome} (${aluno.turma}) hoje${horaTxt}${aluno.motivoSaida ? ` (${aluno.motivoSaida})` : ''}.`;
    }
    if (aluno.status === 'atrasado') {
      const horaTxt = aluno.horarioAtraso ? ` às ${aluno.horarioAtraso}` : '';
      return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Registramos a entrada com atraso do(a) estudante ${aluno.nome} (${aluno.turma}) hoje${horaTxt} (${aluno.atrasosAcumulados} atraso(s) real(is) no período). Por favor, confirme o recebimento.`;
    }
    if (aluno.status === 'licenca') {
      return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Confirmamos que o(a) estudante ${aluno.nome} (${aluno.turma}) está com ${aluno.motivoLicenca || 'Atestado Médico'} registrado hoje (isento de falta e presença).`;
    }
    return `Olá! Sou da coordenação da EE Prof. Clóvis de Lucca. Registramos a ausência do(a) estudante ${aluno.nome} (${aluno.turma}) hoje (${aluno.faltasEfetivas} falta(s) efetiva(s)). Aconteceu alguma coisa? Por favor, confirme o recebimento ou informe se há justificativa médica.`;
  };

  // Mensagem para os pais com IA + LGPD
  const handleGerarMensagemWhatsapp = async (tomOverride?: 'acolhedor' | 'padrao' | 'urgente') => {
    const tomAtivo = tomOverride || tomComunicado;
    if (tomOverride) setTomComunicado(tomOverride);
    setGerandoMensagemIa(true);
    setModalWhatsappAberto(true);

    const faltososPorTurma: Record<string, string[]> = {};
    const atrasadosPorTurma: Record<string, string[]> = {};
    const saidasPorTurma: Record<string, string[]> = {};
    const faltasConsecutivasAlerta: { turma: string; dias: number }[] = [];
    const atrasosConsecutivosAlerta: { turma: string; dias: number }[] = [];

    const escopoComunicado =
      turmaSelecionada !== 'TODAS'
        ? turmaSelecionada
        : segmentoSelecionado !== 'TODOS'
        ? segmentoSelecionado
        : 'TODAS';

    alunosNoSegmento.forEach((a) => {
      if (turmaSelecionada !== 'TODAS' && a.turma !== turmaSelecionada.toUpperCase()) return;

      const t = a.turma;
      if (a.status === 'falta') {
        faltososPorTurma[t] = faltososPorTurma[t] || [];
        faltososPorTurma[t].push(formatarNomeLgpd(a.nome, t));
        if (a.faltasConsecutivas >= 2) {
          faltasConsecutivasAlerta.push({ turma: t, dias: a.faltasConsecutivas });
        }
      } else if (a.status === 'atrasado') {
        atrasadosPorTurma[t] = atrasadosPorTurma[t] || [];
        const hr = a.horarioAtraso ? ` (${a.horarioAtraso})` : '';
        atrasadosPorTurma[t].push(`${formatarNomeLgpd(a.nome, t)}${hr}`);
        if (a.atrasosConsecutivos >= 2) {
          atrasosConsecutivosAlerta.push({ turma: t, dias: a.atrasosConsecutivos });
        }
      } else if (a.status === 'saida_antecipada') {
        saidasPorTurma[t] = saidasPorTurma[t] || [];
        const hr = a.horarioSaida ? ` (${a.horarioSaida})` : '';
        saidasPorTurma[t].push(`${formatarNomeLgpd(a.nome, t)}${hr}`);
      }
    });

    const gerarModeloLocal = () => {
      const dataFormatada = formatarDataBr(dataSelecionada);
      let msg = `*EE PROF. CLÓVIS DE LUCCA - PROGRAMA ENSINO INTEGRAL*\n`;
      msg += `📋 *BOLETIM DIÁRIO DE FREQUÊNCIA - ${dataFormatada}*\n`;
      msg += `Ano Letivo ${ANO_LETIVO_OPERACAO}${escopoComunicado !== 'TODAS' ? ` • ${escopoComunicado}` : ''} • Comunicação aos Responsáveis\n\n`;

      msg += `🚫 *ESTUDANTES AUSENTES NO DIA*\n`;
      const turmasFaltosas = Object.keys(faltososPorTurma).sort(compararTurmas);
      if (turmasFaltosas.length === 0) {
        msg += `• Nenhuma ausência injustificada registrada no período.\n\n`;
      } else {
        turmasFaltosas.forEach((t) => {
          msg += `• *${t}*: ${faltososPorTurma[t].join(', ')}.\n`;
        });
        msg += `\n`;
      }

      msg += `⏰ *ENTRADAS TARDIAS / ATRASOS*\n`;
      const turmasAtrasadas = Object.keys(atrasadosPorTurma).sort(compararTurmas);
      if (turmasAtrasadas.length === 0) {
        msg += `• Sem atrasos registrados na entrada.\n\n`;
      } else {
        turmasAtrasadas.forEach((t) => {
          msg += `• *${t}*: ${atrasadosPorTurma[t].join(', ')}.\n`;
        });
        msg += `\n`;
      }

      const turmasSaidas = Object.keys(saidasPorTurma).sort(compararTurmas);
      if (turmasSaidas.length > 0) {
        msg += `🚪 *SAÍDAS ANTECIPADAS*\n`;
        turmasSaidas.forEach((t) => {
          msg += `• *${t}*: ${saidasPorTurma[t].join(', ')}.\n`;
        });
        msg += `\n`;
      }

      msg += `📊 *BALANÇO GERAL DO DIA*\n`;
      msg += `• Total de Estudantes Avaliados: ${estatisticas.totalAvaliavel} (de ${estatisticas.total})\n`;
      msg += `• Presentes em Aula (incl. atrasos e saídas antecipadas): ${estatisticas.totalPresentesEfetivos} (${estatisticas.taxaPresenca}% de presença)\n`;
      msg += `• Faltas Injustificadas: ${estatisticas.faltosos}\n`;
      if (estatisticas.licencas > 0) {
        msg += `• Atestados Médicos / Dispensas (isentos): ${estatisticas.licencas}\n`;
      }
      msg += `\n⚠️ *ORIENTAÇÃO AOS PAIS E RESPONSÁVEIS:*\n`;
      msg += `A frequência e pontualidade diárias no Programa Ensino Integral (PEI) são fundamentais para o aproveitamento pedagógico. Caso haja justificativa médica para a ausência, favor encaminhar o atestado à Secretaria Escolar.`;
      if (atrasosConsecutivosAlerta.length > 0) {
        msg += ` Em situações de atrasos em dias seguidos, pedimos que entrem em contato com a coordenação caso tenha acontecido algum imprevisto, para que possamos acolher e apoiar o estudante.`;
      }
      msg += `\n\nAtenciosamente,\n*Equipe Gestora & Coordenação Pedagógica*\nEE Prof. Clóvis de Lucca`;
      return msg;
    };

    try {
      const res = await fetch('/api/ai/mensagem-faltosos-dia', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          data: dataSelecionada,
          anoLetivo: ANO_LETIVO_OPERACAO,
          turma: escopoComunicado,
          estatisticas,
          faltososPorTurma,
          atrasadosPorTurma,
          faltasConsecutivasAlerta,
          atrasosConsecutivosAlerta,
          tomComunicado: tomAtivo
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const dataJson = await res.json();
      if (dataJson?.mensagem) {
        setTextoMensagemWhatsapp(dataJson.mensagem);
        setOrigemMensagemIa(dataJson.origem === 'gemini' ? 'gemini' : 'fallback');
      } else {
        setTextoMensagemWhatsapp(gerarModeloLocal());
        setOrigemMensagemIa('fallback');
      }
    } catch {
      setTextoMensagemWhatsapp(gerarModeloLocal());
      setOrigemMensagemIa('fallback');
    } finally {
      setGerandoMensagemIa(false);
    }
  };

  // Mapeamento comportamental IA 2027
  const handleExecutarAnaliseIa = async () => {
    setGerandoAnaliseIa(true);
    setModalIaAnaliseAberto(true);

    const escopoAnalise =
      turmaSelecionada !== 'TODAS'
        ? turmaSelecionada
        : segmentoSelecionado !== 'TODOS'
        ? segmentoSelecionado
        : 'TODAS';

    const baseAnalise =
      turmaSelecionada === 'TODAS'
        ? alunosNoSegmento
        : alunosNoSegmento.filter((a) => a.turma === turmaSelecionada.toUpperCase());

    const amostraPriorizada = [...baseAnalise]
      .sort((a, b) => {
        const pesoA =
          (a.status === 'falta' ? 40 : a.status === 'atrasado' ? 25 : 0) +
          a.faltasConsecutivas * 20 +
          a.atrasosConsecutivos * 15 +
          a.faltasEfetivas +
          a.atrasosAcumulados * 3;
        const pesoB =
          (b.status === 'falta' ? 40 : b.status === 'atrasado' ? 25 : 0) +
          b.faltasConsecutivas * 20 +
          b.atrasosConsecutivos * 15 +
          b.faltasEfetivas +
          b.atrasosAcumulados * 3;
        return pesoB - pesoA;
      })
      .slice(0, 80);

    try {
      const res = await fetch('/api/ai/analise-comportamental-2027', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          turma: escopoAnalise,
          dataReferencia: dataSelecionada,
          anoLetivoAlvo: ANO_LETIVO_OPERACAO,
          estatisticas,
          historicoResumo: historicoAgregado.resumo,
          chamadaHoje: amostraPriorizada
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const resJson = await res.json();
      if (resJson.data) setAnaliseIaDados(resJson.data);
    } catch {
      setAnaliseIaDados({
        diagnosticoGeral: `Diagnóstico de Frequência ${ANO_LETIVO_OPERACAO} para ${escopoAnalise} em ${formatarDataBr(dataSelecionada)}: Taxa de presença em ${estatisticas.taxaPresenca}% (${historicoAgregado.resumo.diasRegistrados} dia(s) apurado(s)). A 3ª métrica isolou ${estatisticas.somaFaltasEfetivas} faltas efetivas reais após descontar dispensas e licenças${estatisticas.atrasos3Seguidos > 0 ? `, com ${estatisticas.atrasos3Seguidos} estudante(s) em sequência de 3+ atrasos seguidos` : ''}.`,
        padroesDetectados: [
          {
            titulo: 'Pontualidade na 1ª Aula (07:00)',
            descricao: `Atrasos concentrados na entrada matinal. Dia mais crítico observado: ${historicoAgregado.resumo.diaSemanaMaisCritico}.${estatisticas.atrasos3Seguidos > 0 ? ` Há ${estatisticas.atrasos3Seguidos} estudante(s) com 3 ou mais atrasos consecutivos demandando contato preventivo.` : ''}`,
            grau: 'ALTO',
            alunosImpactados: Math.max(estatisticas.atrasados || 0, estatisticas.atrasos3Seguidos || 0) || 1
          },
          {
            titulo: 'Expurgo Automático de Dispensas Legais',
            descricao: 'Dispensas registradas em Ocorrências e Dossiê já são descontadas na 3ª métrica, evitando falsos alertas na Busca Ativa.',
            grau: 'MODERADO',
            alunosImpactados: estatisticas.licencas || 0
          }
        ],
        analiseTerceiraMetrica: {
          explicacao: 'A 3ª Métrica subtrai automaticamente atestados médicos, licenças e dispensas registradas em Dossiê/Ocorrências das faltas brutas.',
          totalFaltasBrutas: estatisticas.somaFaltasTotais,
          totalLicencasAfastamentos: estatisticas.somaLicencas,
          totalFaltasEfetivas: estatisticas.somaFaltasEfetivas,
          conclusaoPedagogica: 'Priorizar Busca Ativa e Tutoria nos estudantes com maior saldo de faltas efetivas reais e sequências de atrasos.'
        },
        projecaoRisco2027: amostraPriorizada
          .filter((a) => a.status === 'falta' || a.atrasosConsecutivos >= 2 || a.atrasosAcumulados >= 3 || a.faltasEfetivas >= 8)
          .slice(0, 6)
          .map((a) => ({
            ra: a.ra,
            nome: a.nome,
            turma: a.turma,
            nivelRisco: a.faltasEfetivas >= 12 || a.faltasConsecutivas >= 3 || a.atrasosConsecutivos >= 3 ? 'CRÍTICO' : 'ATENÇÃO',
            motivo: `${a.faltasEfetivas} faltas efetivas (${a.faltasConsecutivas}d seguidas) e ${a.atrasosAcumulados} atrasos reais (${a.atrasosConsecutivos}d seguidos).`,
            acaoTutoria2027: 'Pactuar meta de assiduidade e pontualidade com Tutor PEI e conversar com responsáveis.'
          })),
        acoesImediatas: [
          {
            prioridade: 'IMEDIATA',
            titulo: 'Envio do Boletim Diário aos Pais',
            descricao: 'Comunicar responsáveis dos estudantes ausentes/atrasados com o texto gerado pela IA em conformidade LGPD.',
            responsavel: 'Secretaria / Equipe Gestora'
          },
          {
            prioridade: 'SEMANAL',
            titulo: 'Pauta de Tutoria PEI',
            descricao: 'Acionar Tutores dos estudantes com atrasos ou faltas efetivas recorrentes para acolhimento.',
            responsavel: 'CGPG e Tutores'
          }
        ]
      });
    } finally {
      setGerandoAnaliseIa(false);
    }
  };

  const handleCopiarMensagem = () => {
    if (!textoMensagemWhatsapp) return;
    navigator.clipboard.writeText(textoMensagemWhatsapp);
    if (typeof (window as any).showToast === 'function') {
      (window as any).showToast('Mensagem copiada para a área de transferência!', 'success');
    }
  };

  const whatsappWebUrl = useMemo(() => {
    if (!textoMensagemWhatsapp) return 'https://web.whatsapp.com/';
    return `https://web.whatsapp.com/send?text=${encodeURIComponent(textoMensagemWhatsapp)}`;
  }, [textoMensagemWhatsapp]);

  return (
    <div className="w-full min-h-screen bg-[#F8FAFC] text-slate-800 p-3 pb-24 sm:p-6 lg:p-8 lg:pb-8 space-y-4 sm:space-y-5">
      {/* ============================================================== */}
      {/* CABEÇALHO DO MÓDULO (GLASSMORPHIC + OPERACIONAL 2027)          */}
      {/* ============================================================== */}
      <header className="bg-white/90 backdrop-blur-md md:sticky md:top-2 z-20 rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-clipboard-user"></i>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                Ano Letivo {ANO_LETIVO_OPERACAO}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>Turma &amp; Ordem Alfabética</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              {carregandoDia ? (
                <span className="text-slate-600 font-semibold inline-flex items-center gap-1.5 tabular-nums">
                  <i className="fa-solid fa-spinner animate-spin text-[10px]"></i>
                  Carregando dia {formatarDataBr(dataSelecionada)}...
                </span>
              ) : estadoAutoSave === 'salvando' || salvando ? (
                <span className="text-indigo-700 font-semibold inline-flex items-center gap-1.5 tabular-nums">
                  <i className="fa-solid fa-spinner animate-spin text-[10px]"></i>
                  Salvando no banco...
                </span>
              ) : estadoAutoSave === 'erro' ? (
                <button
                  type="button"
                  onClick={() => handleSalvarChamada('final')}
                  className="text-rose-700 hover:text-rose-900 font-semibold inline-flex items-center gap-1 underline cursor-pointer"
                  title="Clique para tentar enviar ao banco agora"
                >
                  <i className="fa-solid fa-triangle-exclamation text-[10px]"></i>
                  Falha ao sincronizar — tentar agora
                </button>
              ) : qtdAlteracoesPendentes > 0 ? (
                <span className="text-amber-700 font-semibold inline-flex items-center gap-1.5 tabular-nums">
                  <i className="fa-solid fa-cloud-arrow-up text-[10px]"></i>
                  <span>{qtdAlteracoesPendentes} alteração(ões) pendente(s) · auto-save a cada 3 min</span>
                </span>
              ) : ultimoSalvamentoTexto ? (
                <span className="text-emerald-700 font-semibold inline-flex items-center gap-1 tabular-nums">
                  <i className="fa-solid fa-cloud-check text-[10px]"></i>
                  {ultimoSalvamentoTexto}
                </span>
              ) : (
                <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                  <i className="fa-solid fa-cloud text-[10px]"></i>
                  Auto-save a cada 3 min ativo
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tracking-tight">
              Presença Diária &amp; Monitoramento {ANO_LETIVO_OPERACAO}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Integrado à Agenda PEI, dispensas e atrasos em tempo real, com mesclagem multi-usuário e salvamento automático a cada 3 minutos.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar xl:flex-wrap w-full xl:w-auto shrink-0 pb-0.5 xl:pb-0">
          {!isSupervisorReadOnly && (
            <>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setHorarioSaidaForm(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
                  setModalSaidaAberto(true);
                }}
                className="min-h-[42px] px-3.5 py-2 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200/80 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                title="Registrar Saída Antecipada (prevalece sobre falta ou presença)"
              >
                <i className="fa-solid fa-door-open text-xs text-sky-600"></i>
                <span>Saída Antecipada</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDataInicioAtestado(dataSelecionada);
                  setDataFimAtestado(dataSelecionada);
                  setModalAtestadoAberto(true);
                }}
                className="min-h-[42px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200/80 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                title="Lançar Atestado Médico por dia ou período (isenta de presença e falta)"
              >
                <i className="fa-solid fa-file-medical text-xs text-indigo-600"></i>
                <span>Atestado Médico</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleMarcarTodosPresentes}
            disabled={!podeEditarAgora}
            className="min-h-[42px] px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 disabled:opacity-40 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Confirma restantes como presentes preservando atestados, saídas antecipadas e atrasos já lançados"
          >
            <i className="fa-solid fa-check-double text-xs text-emerald-600"></i>
            <span>Confirmar Restantes</span>
          </button>

          <button
            type="button"
            onClick={() => handleGerarMensagemWhatsapp()}
            className="min-h-[42px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
          >
            <i className="fa-brands fa-whatsapp text-sm"></i>
            <span>Mensagem Pais (IA)</span>
          </button>

          <button
            type="button"
            onClick={handleExecutarAnaliseIa}
            className="min-h-[42px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <i className="fa-solid fa-brain text-xs"></i>
            <span>Análise IA {ANO_LETIVO_OPERACAO}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSalvarChamada('parcial')}
            disabled={salvando || !podeEditarAgora}
            className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            title="Salva o andamento parcial das turmas já conferidas sem sobrescrever outras turmas"
          >
            <i className="fa-solid fa-bookmark text-xs text-indigo-600"></i>
            <span>Salvar Parcial</span>
          </button>

          <button
            type="button"
            onClick={() => handleSalvarChamada('final')}
            disabled={salvando || !podeEditarAgora}
            className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 shadow-2xs"
            title="Salva agora no banco de dados com mesclagem segura (auto-save roda a cada 3 minutos)"
          >
            <i className={`fa-solid ${salvando || estadoAutoSave === 'salvando' ? 'fa-spinner animate-spin text-indigo-300' : 'fa-floppy-disk text-emerald-400'} text-xs`}></i>
            <span>{salvando || estadoAutoSave === 'salvando' ? 'Salvando...' : 'Salvar Chamada'}</span>
          </button>
        </div>
      </header>

      {/* ============================================================== */}
      {/* SINCRONIZAÇÃO COM AGENDA PEI                                    */}
      {/* ============================================================== */}
      <div
        className={`rounded-2xl p-4 border shadow-[0_2px_15px_-3px_rgba(15,23,42,0.03)] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 ${
          dayStatus.hasFeriado
            ? 'bg-rose-50/90 text-rose-900 border-rose-200/80'
            : dayStatus.isWeekend && !dayStatus.hasReposicao
            ? 'bg-slate-100/90 text-slate-800 border-slate-200/80'
            : dayStatus.hasReposicao
            ? 'bg-emerald-50/90 text-emerald-900 border-emerald-200/80'
            : dayStatus.hasProvao
            ? 'bg-purple-50/90 text-purple-900 border-purple-200/80'
            : 'bg-white text-slate-800 border-slate-200/80'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center text-base shrink-0 ${
              dayStatus.isLetivo ? 'bg-emerald-500/10 text-emerald-700' : 'bg-rose-500/10 text-rose-700'
            }`}
          >
            <i className={`fa-solid ${dayStatus.isLetivo ? 'fa-calendar-check' : 'fa-calendar-xmark'}`}></i>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold">Agenda PEI · {formatarDataBr(dataSelecionada)}</span>
              <span className="opacity-40" aria-hidden="true">·</span>
              <span className="font-bold">{dayStatus.statusLabel}</span>
            </div>
            {eventosDoDiaAgenda.length > 0 ? (
              <p className="text-xs opacity-85 mt-0.5">
                Eventos na Agenda PEI:{' '}
                {eventosDoDiaAgenda.map((ev) => `${ev.titulo || ev.categoria} (${ev.categoria})`).join(' · ')}
              </p>
            ) : (
              <p className="text-xs opacity-75 mt-0.5">
                {dayStatus.isLetivo
                  ? 'Dia letivo habilitado pela Agenda PEI. Dispensas com datas e atrasos são cruzados automaticamente.'
                  : 'Pela Agenda PEI não há aula regular nesta data (sábado/domingo/feriado/recesso). Navegue para o próximo dia letivo.'}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavegarDiaLetivo(-1)}
            className="px-3 py-1.5 bg-white/90 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
          >
            ← Dia Anterior
          </button>
          <button
            type="button"
            onClick={() => setDataSelecionada(hojeIso)}
            className="px-3 py-1.5 bg-white/90 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => handleNavegarDiaLetivo(1)}
            className="px-3 py-1.5 bg-white/90 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
          >
            Próximo Dia →
          </button>
          {!dayStatus.isLetivo && (
            <button
              type="button"
              onClick={() => setForcarChamadaDiaNaoLetivo((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition cursor-pointer whitespace-nowrap ${
                forcarChamadaDiaNaoLetivo
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
              }`}
            >
              {forcarChamadaDiaNaoLetivo ? 'Chamada Extraordinária Ativa' : 'Liberar Chamada Extraordinária'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (typeof (window as any).clovisSwitchView === 'function') {
                (window as any).clovisSwitchView('agenda');
              }
            }}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
          >
            Ver Agenda PEI
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* BENTO KPI GRID — 3 MÉTRICAS DE FALTAS                          */}
      {/* ============================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Presença no Dia</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-sm shrink-0">
              <i className="fa-solid fa-user-check"></i>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-slate-900">{estatisticas.taxaPresenca}%</span>
              <span className="text-xs font-medium text-slate-500">
                ({estatisticas.totalPresentesEfetivos}/{estatisticas.totalAvaliavel})
              </span>
            </div>
            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2.5">
              <div
                className="bg-emerald-500 h-full transition-all duration-300 rounded-full"
                style={{ width: `${Math.min(100, Math.max(0, Number(estatisticas.taxaPresenca)))}%` }}
              ></div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-slate-500 mt-2 tabular-nums">
              <span>Pres.: {estatisticas.presentes}</span>
              <span className="text-amber-700 font-semibold">Atrasos: {estatisticas.atrasados}</span>
              <span className="text-sky-700 font-semibold">Saídas: {estatisticas.saidasAntecipadas}</span>
            </div>
            {(estatisticas.atrasos3Seguidos > 0 || estatisticas.atrasos2Seguidos > 0) && (
              <div className="mt-1.5 pt-1.5 border-t border-slate-100 text-[11px] tabular-nums">
                <button
                  type="button"
                  onClick={() =>
                    setFiltroStatus((prev) =>
                      prev === 'ATRASO_CONSECUTIVO_3' || prev === 'ATRASO_CONSECUTIVO_2'
                        ? 'TODOS'
                        : estatisticas.atrasos3Seguidos > 0
                        ? 'ATRASO_CONSECUTIVO_3'
                        : 'ATRASO_CONSECUTIVO_2'
                    )
                  }
                  className={`font-semibold transition cursor-pointer flex items-center gap-1 ${
                    filtroStatus === 'ATRASO_CONSECUTIVO_3' || filtroStatus === 'ATRASO_CONSECUTIVO_2'
                      ? 'text-rose-700 underline'
                      : estatisticas.atrasos3Seguidos > 0
                      ? 'text-rose-700 hover:text-rose-900'
                      : 'text-amber-700 hover:text-amber-900'
                  }`}
                  title="Filtrar estudantes com atrasos em dias seguidos"
                >
                  <i className="fa-solid fa-clock-rotate-left text-[10px]"></i>
                  <span>
                    {estatisticas.atrasos3Seguidos > 0
                      ? `${estatisticas.atrasos3Seguidos} com 3+ atrasos seguidos`
                      : `${estatisticas.atrasos2Seguidos} com 2+ atrasos seguidos`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">1ª Métrica · Faltas Brutas</span>
            <div className="w-9 h-9 rounded-xl bg-slate-500/10 text-slate-600 flex items-center justify-center text-sm shrink-0">
              <i className="fa-solid fa-list-ol"></i>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-slate-900">{estatisticas.faltosos}</span>
              <span className="text-xs font-medium text-slate-500">faltas hoje</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-2 tabular-nums">
              Total bruto acumulado: <strong className="text-slate-700">{estatisticas.somaFaltasTotais}</strong>
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-indigo-700">2ª Métrica · Atestados</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-sm shrink-0">
              <i className="fa-solid fa-notes-medical"></i>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-slate-900">{estatisticas.licencas}</span>
              <span className="text-xs font-medium text-indigo-700">isentos hoje</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-2 tabular-nums">
              Isentos de presença e falta · Total: <strong className="text-slate-700">{estatisticas.somaLicencas}</strong> dia(s)
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-rose-200/90 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-800">3ª Métrica · Faltas Efetivas</span>
            <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center text-sm shrink-0">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-rose-900">{estatisticas.somaFaltasEfetivas}</span>
              <span className="text-xs font-medium text-rose-700">sem licenças</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-2 leading-snug">
              Desconsidera licenças para orientar Busca Ativa e Tutoria.
            </p>
            {estatisticas.faltas3Seguidos > 0 && (
              <div className="mt-1.5 pt-1.5 border-t border-rose-100 text-[11px] tabular-nums">
                <button
                  type="button"
                  onClick={() =>
                    setFiltroStatus((prev) =>
                      prev === 'FALTA_CONSECUTIVA_3' ? 'TODOS' : 'FALTA_CONSECUTIVA_3'
                    )
                  }
                  className={`font-semibold transition cursor-pointer flex items-center gap-1 ${
                    filtroStatus === 'FALTA_CONSECUTIVA_3'
                      ? 'text-rose-800 underline'
                      : 'text-rose-700 hover:text-rose-900'
                  }`}
                  title="Filtrar estudantes com 3 ou mais faltas seguidas"
                >
                  <i className="fa-solid fa-user-clock text-[10px]"></i>
                  <span>{estatisticas.faltas3Seguidos} com 3+ faltas seguidas</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* PROGRESSO POR TURMA (PILLS DESLIZÁVEIS NO MOBILE)              */}
      {/* ============================================================== */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-900">Progresso da Chamada por Turma</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-medium text-slate-600 tabular-nums">
              {resumoProgressoDia.turmasConcluidas}/{resumoProgressoDia.totalTurmas} turmas concluídas ({resumoProgressoDia.verificadosAlunos}/{resumoProgressoDia.totalAlunos} verificados)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-xl border border-slate-200/80" role="group" aria-label="Filtrar por segmento">
              {(
                [
                  { id: 'TODOS', label: 'Todos', count: contagemPorSegmento.todos },
                  { id: 'Ensino Fundamental', label: 'Fundamental', count: contagemPorSegmento.ef },
                  { id: 'Ensino Médio', label: 'Ensino Médio', count: contagemPorSegmento.em }
                ] as const
              ).map((seg) => {
                const ativo = segmentoSelecionado === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => handleSelecionarSegmento(seg.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                      ativo
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {seg.label} <span className={ativo ? 'text-indigo-100' : 'text-slate-400'}>({seg.count})</span>
                  </button>
                );
              })}
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-lg border ${
                statusSalvamentoDoc === 'concluida'
                  ? 'bg-emerald-50/90 text-emerald-900 border-emerald-200/80'
                  : 'bg-amber-50/90 text-amber-900 border-amber-200/80'
              }`}
            >
              {statusSalvamentoDoc === 'concluida'
                ? 'Chamada Concluída'
                : statusSalvamentoDoc === 'em_andamento'
                ? 'Em Andamento (Retomável)'
                : 'Aguardando Confirmação'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar md:flex-wrap pb-0.5">
          <button
            type="button"
            onClick={() => setTurmaSelecionada('TODAS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer whitespace-nowrap shrink-0 ${
              turmaSelecionada === 'TODAS'
                ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {segmentoSelecionado === 'TODOS'
              ? `Todas (${alunosNoSegmento.length})`
              : `Todas — ${segmentoSelecionado === 'Ensino Fundamental' ? 'EF' : 'EM'} (${alunosNoSegmento.length})`}
          </button>
          {progressoPorTurma.map((p) => {
            const ativo = turmaSelecionada === p.turma;
            const estadoClasses = ativo
              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
              : p.estado === 'concluida'
              ? 'bg-emerald-50/90 text-emerald-900 border-emerald-200/80 hover:bg-emerald-100/80'
              : p.estado === 'em_andamento'
              ? 'bg-amber-50/90 text-amber-900 border-amber-200/80 hover:bg-amber-100/80'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100';

            return (
              <button
                key={p.turma}
                type="button"
                onClick={() => setTurmaSelecionada(p.turma)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 tabular-nums whitespace-nowrap shrink-0 ${estadoClasses}`}
              >
                <span>{p.turma}</span>
                <span className="opacity-70 text-[11px]">
                  {p.verificados}/{p.total}
                </span>
                {p.estado === 'concluida' && <i className="fa-solid fa-check text-[10px]"></i>}
              </button>
            );
          })}
        </div>
      </div>

      {/* ============================================================== */}
      {/* COMMAND BAR DE FILTROS & PESQUISA                              */}
      {/* ============================================================== */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="flex items-center gap-2">
            <label htmlFor="inputDataChamada" className="text-xs font-medium text-slate-500">
              Data:
            </label>
            <input
              type="date"
              id="inputDataChamada"
              value={dataSelecionada}
              onChange={(e) => setDataSelecionada(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer tabular-nums"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="selectSegmentoChamada" className="text-xs font-medium text-slate-500">
              Segmento:
            </label>
            <select
              id="selectSegmentoChamada"
              value={segmentoSelecionado}
              onChange={(e) =>
                handleSelecionarSegmento(e.target.value as 'TODOS' | 'Ensino Fundamental' | 'Ensino Médio')
              }
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
            >
              <option value="TODOS">Todos os Segmentos ({contagemPorSegmento.todos})</option>
              <option value="Ensino Fundamental">Ensino Fundamental ({contagemPorSegmento.ef})</option>
              <option value="Ensino Médio">Ensino Médio ({contagemPorSegmento.em})</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="selectTurmaChamada" className="text-xs font-medium text-slate-500">
              Turma:
            </label>
            <select
              id="selectTurmaChamada"
              value={turmaSelecionada}
              onChange={(e) => setTurmaSelecionada(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
            >
              <option value="TODAS">
                {segmentoSelecionado === 'TODOS'
                  ? `Todas as Turmas (${alunosNoSegmento.length} alunos)`
                  : `Todas — ${segmentoSelecionado} (${alunosNoSegmento.length} alunos)`}
              </option>
              {listaTurmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="selectStatusFiltro" className="text-xs font-medium text-slate-500">
              Status:
            </label>
            <select
              id="selectStatusFiltro"
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
            >
              <option value="TODOS">Todos</option>
              <option value="PENDENTE">Pendentes de Conferência</option>
              <option value="presente">Presentes</option>
              <option value="atrasado">Atrasados</option>
              <option value="saida_antecipada">Saídas Antecipadas ({estatisticas.saidasAntecipadas})</option>
              <option value="falta">Faltosos Injustificados</option>
              <option value="licenca">Atestados Médicos / Isentos ({estatisticas.licencas})</option>
              <option value="ATRASO_CONSECUTIVO_3">3+ Atrasos Seguidos ({estatisticas.atrasos3Seguidos})</option>
              <option value="ATRASO_CONSECUTIVO_2">2+ Atrasos Seguidos ({estatisticas.atrasos2Seguidos})</option>
              <option value="FALTA_CONSECUTIVA_3">3+ Faltas Seguidas ({estatisticas.faltas3Seguidos})</option>
              <option value="FALTA_CONSECUTIVA_2">2+ Faltas Seguidas</option>
            </select>
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 pointer-events-none">
            <i className="fa-solid fa-magnifying-glass text-xs"></i>
          </span>
          <input
            type="text"
            placeholder="Buscar estudante, RA ou tutor..."
            value={filtroBusca}
            onChange={(e) => setFiltroBusca(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>
      </div>

      {/* ============================================================== */}
      {/* LISTA AGRUPADA POR TURMA (MOBILE CARDS + DESKTOP TABLE)        */}
      {/* ============================================================== */}
      <div className="space-y-4">
        {loading ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-12 text-center text-slate-500 font-medium text-xs shadow-2xs">
            <i className="fa-solid fa-spinner animate-spin text-2xl text-indigo-600 mb-2 block"></i>
            Carregando estudantes, Agenda PEI e integrações...
          </div>
        ) : gruposPorTurma.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-12 text-center text-slate-500 font-medium text-xs shadow-2xs">
            <i className="fa-solid fa-user-xmark text-3xl text-slate-300 mb-2 block"></i>
            Nenhum estudante localizado com os filtros selecionados.
          </div>
        ) : (
          gruposPorTurma.map((grupo) => {
            const recolhida = Boolean(turmasRecolhidas[grupo.turma]);
            const dispensasNoGrupo = grupo.alunos.filter((a) => a.status === 'licenca').length;
            const atrasosNoGrupo = grupo.alunos.filter((a) => a.status === 'atrasado').length;
            const saidasNoGrupo = grupo.alunos.filter((a) => a.status === 'saida_antecipada').length;
            const faltasNoGrupo = grupo.alunos.filter((a) => a.status === 'falta').length;

            return (
              <div key={grupo.turma} className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] overflow-hidden">
                {/* Cabeçalho do Grupo da Turma */}
                <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setTurmasRecolhidas((prev) => ({ ...prev, [grupo.turma]: !prev[grupo.turma] }))
                      }
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition"
                      title={recolhida ? 'Expandir turma' : 'Recolher turma'}
                    >
                      <i className={`fa-solid ${recolhida ? 'fa-chevron-right' : 'fa-chevron-down'} text-xs`}></i>
                    </button>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-bold text-slate-900">{grupo.turma}</h2>
                        <span className="text-xs text-slate-500 font-medium tabular-nums">
                          · {grupo.verificadosTurma}/{grupo.totalTurma} verificados
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border-l-2 ${
                            grupo.estadoTurma === 'concluida'
                              ? 'bg-emerald-50 text-emerald-800 border-l-emerald-500'
                              : grupo.estadoTurma === 'em_andamento'
                              ? 'bg-amber-50 text-amber-800 border-l-amber-500'
                              : 'bg-slate-100 text-slate-600 border-l-slate-400'
                          }`}
                        >
                          {grupo.estadoTurma === 'concluida'
                            ? 'Concluída'
                            : grupo.estadoTurma === 'em_andamento'
                            ? 'Em andamento'
                            : 'Pendente'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        <span>{grupo.alunos.length} estudante(s) em ordem alfabética</span>
                        {atrasosNoGrupo > 0 && <span className="text-amber-700 font-semibold">{atrasosNoGrupo} atraso(s)</span>}
                        {saidasNoGrupo > 0 && <span className="text-sky-700 font-semibold">{saidasNoGrupo} saída(s) antec.</span>}
                        {dispensasNoGrupo > 0 && <span className="text-indigo-700 font-semibold">{dispensasNoGrupo} atestado(s)/isento(s)</span>}
                        {faltasNoGrupo > 0 && <span className="text-rose-700 font-semibold">{faltasNoGrupo} falta(s)</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!podeEditarAgora}
                      onClick={() => handleConfirmarTurmaPresentes(grupo.turma)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap flex items-center gap-1.5 shadow-2xs"
                    >
                      <i className="fa-solid fa-check text-[11px]"></i>
                      <span>Confirmar Presentes da Turma</span>
                    </button>
                  </div>
                </div>

                {!recolhida && (
                  <>
                    {/* VISÃO MOBILE (< md): CARDS LIMPOS E TOUCH-FRIENDLY */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {grupo.alunos.map((aluno, idx) => {
                        const isCritico = aluno.faltasEfetivas >= 15;
                        const isAlerta = aluno.faltasEfetivas >= 8 && aluno.faltasEfetivas < 15;
                        const msgIndividual = gerarMensagemIndividualWhatsApp(aluno);
                        const encoded = encodeURIComponent(msgIndividual);
                        const foneLimpo = String(aluno.telefone || '').replace(/\D/g, '');
                        const waHref = foneLimpo
                          ? `https://wa.me/55${foneLimpo}?text=${encoded}`
                          : `https://web.whatsapp.com/send?text=${encoded}`;

                        return (
                          <div
                            key={aluno.ra || aluno.id || idx}
                            className={`p-4 space-y-3 ${
                              aluno.status === 'falta'
                                ? 'bg-rose-50/40'
                                : aluno.status === 'atrasado'
                                ? 'bg-amber-50/40'
                                : aluno.status === 'saida_antecipada'
                                ? 'bg-sky-50/45'
                                : aluno.status === 'licenca'
                                ? 'bg-indigo-50/40'
                                : 'bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">#{idx + 1}</span>
                                  <span className="font-semibold text-slate-900 text-sm">{aluno.nome}</span>
                                  {!aluno.verificado && (
                                    <span className="text-[10px] font-medium text-slate-400">· Pendente</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                  RA {aluno.ra} · Tutor: <span className="font-medium text-slate-700">{aluno.tutor}</span>
                                </div>
                                {aluno.dispensaAtiva && (
                                  <div className="mt-1.5 inline-block px-2 py-0.5 rounded-md border border-indigo-200 bg-indigo-50/90 text-indigo-900 text-[11px] font-medium">
                                    Isento · {aluno.dispensaAtiva.motivo}: {formatarDiaCurtoBr(aluno.dispensaAtiva.dataInicio)} a {formatarDiaCurtoBr(aluno.dispensaAtiva.dataFim)}
                                  </div>
                                )}
                                {aluno.saidaOcorrencia && (
                                  <div className="mt-1 inline-block px-2 py-0.5 rounded-md border border-sky-200 bg-sky-50/90 text-sky-900 text-[11px] font-medium">
                                    Saída Antecipada às {aluno.saidaOcorrencia.horario}{aluno.saidaOcorrencia.responsavel ? ` (${aluno.saidaOcorrencia.responsavel})` : ''}
                                  </div>
                                )}
                                {aluno.atrasoOcorrencia && (
                                  <div className="mt-1 inline-block px-2 py-0.5 rounded-md border border-amber-200 bg-amber-50/90 text-amber-900 text-[11px] font-medium">
                                    Atraso Portaria às {aluno.atrasoOcorrencia.horario}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-10 h-10 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center"
                                  title="Enviar WhatsApp"
                                >
                                  <i className="fa-brands fa-whatsapp text-base"></i>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (typeof (window as any).abrirFichaAluno === 'function') {
                                      (window as any).abrirFichaAluno(aluno.ra);
                                    } else if (typeof (window as any).navegarEAbrirFichaAluno === 'function') {
                                      (window as any).navegarEAbrirFichaAluno(aluno.ra);
                                    }
                                  }}
                                  className="w-10 h-10 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center cursor-pointer"
                                  title="Abrir Dossiê"
                                >
                                  <i className="fa-solid fa-address-card text-sm"></i>
                                </button>
                              </div>
                            </div>

                            {/* Botões Touch de Chamada */}
                            <div className="grid grid-cols-5 gap-1">
                              <button
                                type="button"
                                onClick={() => handleAlterarStatus(aluno.ra, 'presente')}
                                className={`min-h-[42px] py-1.5 px-1 rounded-xl text-[11px] font-semibold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                  aluno.status === 'presente' && aluno.verificado
                                    ? 'bg-emerald-600 text-white'
                                    : aluno.status === 'presente'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <i className="fa-solid fa-check text-[10px]"></i>
                                <span>Pres.</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                                  handleAlterarStatus(aluno.ra, 'atrasado', { horarioAtraso: aluno.horarioAtraso || horaAtual });
                                }}
                                className={`min-h-[42px] py-1.5 px-1 rounded-xl text-[11px] font-semibold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                  aluno.status === 'atrasado' ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <i className="fa-solid fa-clock text-[10px]"></i>
                                <span>Atraso</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                                  handleAlterarStatus(aluno.ra, 'saida_antecipada', {
                                    horarioSaida: aluno.horarioSaida || horaAtual,
                                    motivoSaida: aluno.motivoSaida || 'Responsável veio buscar'
                                  });
                                }}
                                className={`min-h-[42px] py-1.5 px-1 rounded-xl text-[11px] font-semibold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                  aluno.status === 'saida_antecipada' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <i className="fa-solid fa-door-open text-[10px]"></i>
                                <span>Saída</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAlterarStatus(aluno.ra, 'falta')}
                                className={`min-h-[42px] py-1.5 px-1 rounded-xl text-[11px] font-semibold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                  aluno.status === 'falta' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <i className="fa-solid fa-xmark text-[10px]"></i>
                                <span>Falta</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAlterarStatus(aluno.ra, 'licenca', { motivoLicenca: aluno.motivoLicenca || 'Atestado Médico' })
                                }
                                className={`min-h-[42px] py-1.5 px-1 rounded-xl text-[11px] font-semibold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                  aluno.status === 'licenca' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <i className="fa-solid fa-file-medical text-[10px]"></i>
                                <span>Atest.</span>
                              </button>
                            </div>

                            {aluno.status === 'atrasado' && (
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-medium text-amber-800">Horário:</span>
                                <input
                                  type="text"
                                  value={aluno.horarioAtraso || ''}
                                  placeholder="07:15"
                                  onChange={(e) =>
                                    handleAlterarStatus(aluno.ra, 'atrasado', { horarioAtraso: e.target.value })
                                  }
                                  className="w-24 min-h-[38px] px-2 py-1 text-xs font-mono font-semibold text-center border border-amber-300 rounded-lg bg-white tabular-nums"
                                />
                              </div>
                            )}

                            {aluno.status === 'saida_antecipada' && (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-medium text-sky-800">Saída às:</span>
                                <input
                                  type="text"
                                  value={aluno.horarioSaida || ''}
                                  placeholder="11:30"
                                  onChange={(e) =>
                                    handleAlterarStatus(aluno.ra, 'saida_antecipada', { horarioSaida: e.target.value })
                                  }
                                  className="w-20 min-h-[36px] px-2 py-1 text-xs font-mono font-semibold text-center border border-sky-300 rounded-lg bg-white tabular-nums"
                                />
                                <input
                                  type="text"
                                  value={aluno.motivoSaida || ''}
                                  placeholder="Motivo / Responsável"
                                  onChange={(e) =>
                                    handleAlterarStatus(aluno.ra, 'saida_antecipada', { motivoSaida: e.target.value })
                                  }
                                  className="flex-1 min-w-[140px] min-h-[36px] px-2.5 py-1 text-xs border border-sky-200 rounded-lg bg-white text-sky-950"
                                />
                              </div>
                            )}

                            {aluno.status === 'licenca' && (
                              <div className="space-y-1">
                                <span className="text-[10px] font-semibold text-indigo-700 block">Isento de presença e falta</span>
                                <select
                                  value={aluno.motivoLicenca || 'Atestado Médico'}
                                  onChange={(e) =>
                                    handleAlterarStatus(aluno.ra, 'licenca', { motivoLicenca: e.target.value })
                                  }
                                  className="w-full min-h-[40px] text-xs font-medium border border-indigo-200 rounded-xl px-2.5 py-1.5 bg-white text-indigo-900"
                                >
                                  <option value="Atestado Médico">Atestado Médico</option>
                                  <option value="Licença Saúde / Internação">Licença Saúde / Internação</option>
                                  <option value="Afastamento Legal / Judicial">Afastamento Legal / Judicial</option>
                                  <option value="Dispensa Esportiva / Cultural">Dispensa Esportiva / Cultural</option>
                                  <option value="Óbito / Luto Familiar">Óbito / Luto Familiar</option>
                                  <option value="Outros Afastamentos Justificados">Outros Afastamentos Justificados</option>
                                </select>
                              </div>
                            )}

                            {/* Métricas Compactas Mobile */}
                            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-[11px] tabular-nums">
                              <div>
                                <span className="text-slate-400 block">Brutas</span>
                                <span className="font-semibold text-slate-700">{aluno.faltasTotais}</span>
                              </div>
                              <div>
                                <span className="text-slate-400 block">Licenças</span>
                                <div className="flex items-center gap-1 mt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleAjustarLicencaExtra(aluno.ra, -1, aluno.licencasAfastamentos)}
                                    disabled={aluno.licencasAfastamentos <= 0}
                                    className="w-7 h-7 rounded-md bg-slate-100 text-slate-700 text-xs font-bold disabled:opacity-30 cursor-pointer"
                                  >
                                    -
                                  </button>
                                  <span className="font-semibold text-indigo-700 px-0.5">{aluno.licencasAfastamentos}d</span>
                                  <button
                                    type="button"
                                    onClick={() => handleAjustarLicencaExtra(aluno.ra, 1, aluno.licencasAfastamentos)}
                                    className="w-7 h-7 rounded-md bg-indigo-50 text-indigo-700 text-xs font-bold cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                              <div>
                                <span className="text-rose-600 block font-medium">Efetivas</span>
                                <span
                                  className={`font-bold ${
                                    isCritico ? 'text-rose-700' : isAlerta ? 'text-amber-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {aluno.faltasEfetivas}
                                </span>
                                {aluno.faltasConsecutivas >= 2 && (
                                  <span
                                    className={`block text-[10px] font-semibold ${
                                      aluno.faltasConsecutivas >= 3 ? 'text-rose-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {aluno.faltasConsecutivas}d seguidos
                                  </span>
                                )}
                              </div>
                              <div>
                                <span className="text-slate-400 block">Atrasos Reais</span>
                                <span
                                  className={aluno.atrasosAcumulados > 0 ? 'font-semibold text-amber-700' : 'text-slate-400'}
                                  title={
                                    aluno.atrasosBrutos > aluno.atrasosAcumulados
                                      ? `${aluno.atrasosAcumulados} dia(s) letivo(s) distinto(s) (${aluno.atrasosBrutos} registros brutos)`
                                      : `${aluno.atrasosAcumulados} dia(s) com atraso`
                                  }
                                >
                                  {aluno.atrasosAcumulados}x
                                </span>
                                {aluno.atrasosConsecutivos >= 2 && (
                                  <span
                                    className={`block text-[10px] font-semibold ${
                                      aluno.atrasosConsecutivos >= 3 ? 'text-rose-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {aluno.atrasosConsecutivos}d seguidos
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* VISÃO DESKTOP (>= md): TABELA REFINADA */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-500 border-b border-slate-200/80">
                          <tr>
                            <th className="py-2.5 px-4 w-10 text-center">#</th>
                            <th className="py-2.5 px-3">Estudante (Ordem Alfabética)</th>
                            <th className="py-2.5 px-3">Tutor PEI</th>
                            <th className="py-2.5 px-4 text-center">Chamada &amp; Integrações</th>
                            <th className="py-2.5 px-3 text-center">1ª Faltas Brutas</th>
                            <th className="py-2.5 px-3 text-center">2ª Licenças/Dispensas</th>
                            <th className="py-2.5 px-3 text-center bg-rose-50/60 text-rose-800 border-x border-rose-100">
                              3ª Faltas Efetivas
                            </th>
                            <th className="py-2.5 px-3 text-center">Atrasos Reais</th>
                            <th className="py-2.5 px-3 text-center">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {grupo.alunos.map((aluno, idx) => {
                            const isCritico = aluno.faltasEfetivas >= 15;
                            const isAlerta = aluno.faltasEfetivas >= 8 && aluno.faltasEfetivas < 15;

                            return (
                              <tr
                                key={aluno.ra || aluno.id || idx}
                                className={`hover:bg-slate-50/80 transition ${
                                  aluno.status === 'falta'
                                    ? 'bg-rose-50/35'
                                    : aluno.status === 'atrasado'
                                    ? 'bg-amber-50/35'
                                    : aluno.status === 'saida_antecipada'
                                    ? 'bg-sky-50/40'
                                    : aluno.status === 'licenca'
                                    ? 'bg-indigo-50/35'
                                    : ''
                                }`}
                              >
                                <td className="py-2.5 px-4 text-center font-mono text-[11px] text-slate-400 tabular-nums">
                                  {idx + 1}
                                </td>

                                <td className="py-2.5 px-3">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-semibold text-slate-900 text-xs">{aluno.nome}</span>
                                      {!aluno.verificado && (
                                        <span className="text-[10px] font-medium text-slate-400">· Pendente</span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 flex-wrap">
                                      <span>RA {aluno.ra}</span>
                                      {aluno.dispensaAtiva && (
                                        <span className="font-sans font-semibold text-indigo-700">
                                          · Isento ({aluno.dispensaAtiva.motivo}): {formatarDiaCurtoBr(aluno.dispensaAtiva.dataInicio)} a{' '}
                                          {formatarDiaCurtoBr(aluno.dispensaAtiva.dataFim)}
                                        </span>
                                      )}
                                      {aluno.saidaOcorrencia && (
                                        <span className="font-sans font-semibold text-sky-700">
                                          · Saída Antecipada às {aluno.saidaOcorrencia.horario}
                                          {aluno.saidaOcorrencia.responsavel ? ` (${aluno.saidaOcorrencia.responsavel})` : ''}
                                        </span>
                                      )}
                                      {aluno.atrasoOcorrencia && (
                                        <span className="font-sans font-semibold text-amber-700">
                                          · Atraso Portaria às {aluno.atrasoOcorrencia.horario}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-3 text-slate-600 font-medium">
                                  <span className="truncate block max-w-[140px]" title={aluno.tutor}>
                                    {aluno.tutor}
                                  </span>
                                </td>

                                <td className="py-2.5 px-4">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleAlterarStatus(aluno.ra, 'presente')}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                                        aluno.status === 'presente' && aluno.verificado
                                          ? 'bg-emerald-600 text-white'
                                          : aluno.status === 'presente'
                                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                      }`}
                                      title="Presente"
                                    >
                                      <i className="fa-solid fa-check text-[9px]"></i>
                                      <span>P</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        const horaAtual = new Date().toLocaleTimeString('pt-BR', {
                                          hour: '2-digit',
                                          minute: '2-digit'
                                        });
                                        handleAlterarStatus(aluno.ra, 'atrasado', {
                                          horarioAtraso: aluno.horarioAtraso || horaAtual
                                        });
                                      }}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                                        aluno.status === 'atrasado'
                                          ? 'bg-amber-500 text-slate-950'
                                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                      }`}
                                      title="Atrasado (conta como presença)"
                                    >
                                      <i className="fa-solid fa-clock text-[9px]"></i>
                                      <span>A</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        const horaAtual = new Date().toLocaleTimeString('pt-BR', {
                                          hour: '2-digit',
                                          minute: '2-digit'
                                        });
                                        handleAlterarStatus(aluno.ra, 'saida_antecipada', {
                                          horarioSaida: aluno.horarioSaida || horaAtual,
                                          motivoSaida: aluno.motivoSaida || 'Responsável veio buscar'
                                        });
                                      }}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                                        aluno.status === 'saida_antecipada'
                                          ? 'bg-sky-600 text-white'
                                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                      }`}
                                      title="Saída Antecipada (vence falta ou presença)"
                                    >
                                      <i className="fa-solid fa-door-open text-[9px]"></i>
                                      <span>S</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleAlterarStatus(aluno.ra, 'falta')}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                                        aluno.status === 'falta'
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                      }`}
                                      title="Falta Injustificada"
                                    >
                                      <i className="fa-solid fa-xmark text-[9px]"></i>
                                      <span>F</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAlterarStatus(aluno.ra, 'licenca', {
                                          motivoLicenca: aluno.motivoLicenca || 'Atestado Médico'
                                        })
                                      }
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                                        aluno.status === 'licenca'
                                          ? 'bg-indigo-600 text-white'
                                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                      }`}
                                      title="Atestado Médico / Licença (isenta de presença e falta)"
                                    >
                                      <i className="fa-solid fa-file-medical text-[9px]"></i>
                                      <span>AT</span>
                                    </button>
                                  </div>

                                  {aluno.status === 'atrasado' && (
                                    <div className="mt-1.5 flex items-center justify-center gap-1">
                                      <input
                                        type="text"
                                        value={aluno.horarioAtraso || ''}
                                        placeholder="07:15"
                                        onChange={(e) =>
                                          handleAlterarStatus(aluno.ra, 'atrasado', { horarioAtraso: e.target.value })
                                        }
                                        className="w-14 px-1 py-0.5 text-[10px] font-mono font-semibold text-center border border-amber-300 rounded-md bg-white tabular-nums"
                                      />
                                      {aluno.origem === 'atraso_ocorrencia' && (
                                        <span className="text-[10px] font-semibold text-amber-800">Portaria</span>
                                      )}
                                    </div>
                                  )}

                                  {aluno.status === 'saida_antecipada' && (
                                    <div className="mt-1.5 flex items-center justify-center gap-1 flex-wrap">
                                      <input
                                        type="text"
                                        value={aluno.horarioSaida || ''}
                                        placeholder="11:30"
                                        onChange={(e) =>
                                          handleAlterarStatus(aluno.ra, 'saida_antecipada', { horarioSaida: e.target.value })
                                        }
                                        className="w-14 px-1 py-0.5 text-[10px] font-mono font-semibold text-center border border-sky-300 rounded-md bg-white tabular-nums"
                                      />
                                      <span className="text-[10px] font-semibold text-sky-800 truncate max-w-[115px]" title={aluno.motivoSaida || 'Saída Antecipada'}>
                                        {aluno.motivoSaida || 'Saída Antec.'}
                                      </span>
                                    </div>
                                  )}

                                  {aluno.status === 'licenca' && (
                                    <div className="mt-1.5 flex items-center justify-center gap-1">
                                      <select
                                        value={aluno.motivoLicenca || 'Atestado Médico'}
                                        onChange={(e) =>
                                          handleAlterarStatus(aluno.ra, 'licenca', { motivoLicenca: e.target.value })
                                        }
                                        className="text-[10px] font-medium border border-indigo-200 rounded-lg px-1.5 py-0.5 bg-white text-indigo-900 max-w-[165px]"
                                      >
                                        <option value="Atestado Médico">Atestado Médico (Isento)</option>
                                        <option value="Licença Saúde / Internação">Licença Saúde / Internação</option>
                                        <option value="Afastamento Legal / Judicial">Afastamento Legal / Judicial</option>
                                        <option value="Dispensa Esportiva / Cultural">Dispensa Esportiva / Cultural</option>
                                        <option value="Óbito / Luto Familiar">Óbito / Luto Familiar</option>
                                        <option value="Outros Afastamentos Justificados">Outros Afastamentos Justificados</option>
                                      </select>
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 text-center font-semibold text-slate-700 tabular-nums">
                                  {aluno.faltasTotais}
                                </td>

                                <td className="py-2.5 px-3 text-center font-semibold text-indigo-700 tabular-nums">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleAjustarLicencaExtra(aluno.ra, -1, aluno.licencasAfastamentos)}
                                      disabled={aluno.licencasAfastamentos <= 0}
                                      className="w-5 h-5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold flex items-center justify-center cursor-pointer disabled:opacity-30"
                                      title="Remover 1 dia de licença ajustada"
                                    >
                                      -
                                    </button>
                                    <span className="min-w-[24px] text-center font-semibold text-[11px] text-indigo-800">
                                      {aluno.licencasAfastamentos}d
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleAjustarLicencaExtra(aluno.ra, 1, aluno.licencasAfastamentos)}
                                      className="w-5 h-5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold flex items-center justify-center cursor-pointer"
                                      title="Adicionar +1 dia de licença"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>

                                <td className="py-2.5 px-3 text-center bg-rose-50/50 border-x border-rose-100 tabular-nums">
                                  <span
                                    className={`font-bold text-xs ${
                                      isCritico
                                        ? 'text-rose-700'
                                        : isAlerta
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {aluno.faltasEfetivas}
                                  </span>
                                  {aluno.faltasConsecutivas >= 2 && (
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        aluno.faltasConsecutivas >= 3 ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {aluno.faltasConsecutivas}d seguidos
                                    </div>
                                  )}
                                </td>

                                <td
                                  className="py-2.5 px-3 text-center font-semibold tabular-nums"
                                  title={
                                    aluno.atrasosBrutos > aluno.atrasosAcumulados
                                      ? `${aluno.atrasosAcumulados} dia(s) letivo(s) distinto(s) (${aluno.atrasosBrutos} registros brutos na base)`
                                      : `${aluno.atrasosAcumulados} dia(s) com atraso`
                                  }
                                >
                                  <span className={aluno.atrasosAcumulados > 0 ? 'text-amber-700' : 'text-slate-400'}>
                                    {aluno.atrasosAcumulados}x
                                  </span>
                                  {aluno.atrasosConsecutivos >= 2 && (
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        aluno.atrasosConsecutivos >= 3 ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {aluno.atrasosConsecutivos}d seguidos
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    {(() => {
                                      const msgIndividual = gerarMensagemIndividualWhatsApp(aluno);
                                      const encoded = encodeURIComponent(msgIndividual);
                                      const foneLimpo = String(aluno.telefone || '').replace(/\D/g, '');
                                      const waHref = foneLimpo
                                        ? `https://wa.me/55${foneLimpo}?text=${encoded}`
                                        : `https://web.whatsapp.com/send?text=${encoded}`;
                                      return (
                                        <a
                                          href={waHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition cursor-pointer inline-flex items-center justify-center"
                                          title={
                                            aluno.atrasosConsecutivos >= 3 || aluno.faltasConsecutivas >= 3
                                              ? 'Enviar WhatsApp de acolhimento (3+ dias seguidos)'
                                              : 'Enviar WhatsApp para o responsável'
                                          }
                                        >
                                          <i className="fa-brands fa-whatsapp text-sm"></i>
                                        </a>
                                      );
                                    })()}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (typeof (window as any).abrirFichaAluno === 'function') {
                                          (window as any).abrirFichaAluno(aluno.ra);
                                        } else if (typeof (window as any).navegarEAbrirFichaAluno === 'function') {
                                          (window as any).navegarEAbrirFichaAluno(aluno.ra);
                                        }
                                      }}
                                      className="p-1.5 text-indigo-700 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                                      title="Abrir Dossiê (onde Secretaria, CGPG e Direção podem lançar Dispensa)"
                                    >
                                      <i className="fa-solid fa-address-card text-xs"></i>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* ============================================================== */}
      {/* MODAL: MENSAGEM WHATSAPP (BOTTOM-SHEET MOBILE)                 */}
      {/* ============================================================== */}
      {modalWhatsappAberto && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-xs sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200/80 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 sm:hidden shrink-0"></div>
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-lg">
                  <i className="fa-brands fa-whatsapp"></i>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Mensagem dos Faltosos do Dia</h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Boletim oficial em conformidade com a LGPD para envio no WhatsApp.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalWhatsappAberto(false)}
                className="text-slate-400 hover:text-slate-700 p-2 rounded-xl hover:bg-slate-100 cursor-pointer transition"
              >
                <i className="fa-solid fa-xmark text-base"></i>
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-3">
              <div className="p-3 bg-emerald-50/90 rounded-xl border border-emerald-200/60 border-l-4 border-l-emerald-500 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>Proteção LGPD ativa: iniciais preservadas sem expor dados médicos.</span>
                {origemMensagemIa && (
                  <span className="font-semibold text-emerald-800">
                    {origemMensagemIa === 'gemini' ? 'Redigido por IA' : 'Modelo Oficial'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/80">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <span className="text-xs font-medium text-slate-500 mr-1">Tom:</span>
                  {(
                    [
                      { id: 'acolhedor', label: 'Acolhedor' },
                      { id: 'padrao', label: 'Institucional' },
                      { id: 'urgente', label: 'Urgente' }
                    ] as const
                  ).map((tOpt) => (
                    <button
                      key={tOpt.id}
                      type="button"
                      disabled={gerandoMensagemIa}
                      onClick={() => handleGerarMensagemWhatsapp(tOpt.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                        tomComunicado === tOpt.id
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {tOpt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={gerandoMensagemIa}
                  onClick={() => handleGerarMensagemWhatsapp()}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <i className={`fa-solid ${gerandoMensagemIa ? 'fa-spinner animate-spin' : 'fa-wand-magic-sparkles'}`}></i>
                  <span>{gerandoMensagemIa ? 'Gerando...' : 'Regerar com IA'}</span>
                </button>
              </div>

              {gerandoMensagemIa ? (
                <div className="p-10 text-center text-slate-500 text-xs font-medium bg-slate-50 rounded-2xl border border-slate-200/80">
                  <i className="fa-solid fa-spinner animate-spin text-2xl text-emerald-600 mb-2 block"></i>
                  Redigindo boletim diário com IA...
                </div>
              ) : (
                <textarea
                  value={textoMensagemWhatsapp}
                  onChange={(e) => setTextoMensagemWhatsapp(e.target.value)}
                  rows={11}
                  className="w-full p-4 font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-emerald-500/30 resize-none"
                />
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-500 font-medium tabular-nums">{textoMensagemWhatsapp.length} caracteres</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopiarMensagem}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-2 cursor-pointer"
                >
                  <i className="fa-regular fa-copy"></i>
                  <span>Copiar</span>
                </button>
                <a
                  href={whatsappWebUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition flex items-center gap-2 cursor-pointer"
                >
                  <i className="fa-brands fa-whatsapp text-sm"></i>
                  <span>WhatsApp Web</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: ANÁLISE COMPORTAMENTAL IA 2027 (BOTTOM-SHEET MOBILE)    */}
      {/* ============================================================== */}
      {modalIaAnaliseAberto && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-xs sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200/80 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 sm:hidden shrink-0"></div>
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-lg">
                  <i className="fa-solid fa-brain"></i>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Mapeamento Comportamental IA · {ANO_LETIVO_OPERACAO}</h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Padrões de atrasos, faltas consecutivas e análise da 3ª Métrica sem licenças.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalIaAnaliseAberto(false)}
                className="text-slate-400 hover:text-slate-700 p-2 rounded-xl hover:bg-slate-100 cursor-pointer transition"
              >
                <i className="fa-solid fa-xmark text-base"></i>
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-4">
              {gerandoAnaliseIa ? (
                <div className="p-12 text-center text-slate-500 font-medium text-xs">
                  <i className="fa-solid fa-spinner animate-spin text-3xl text-indigo-600 mb-3 block"></i>
                  Analisando histórico comportamental de frequência {ANO_LETIVO_OPERACAO} com IA...
                </div>
              ) : analiseIaDados ? (
                <>
                  <div className="bg-indigo-50/80 border border-indigo-200/60 border-l-4 border-l-indigo-600 p-4 rounded-2xl text-xs text-slate-800 space-y-1">
                    <span className="text-[11px] font-semibold text-indigo-700">Diagnóstico Executivo</span>
                    <p className="font-medium leading-relaxed">{analiseIaDados.diagnosticoGeral}</p>
                  </div>

                  {analiseIaDados.analiseTerceiraMetrica && (
                    <div className="bg-rose-50/80 border border-rose-200/60 border-l-4 border-l-rose-500 p-4 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-rose-900">
                        <span>Terceira Métrica (Faltas Efetivas Reais)</span>
                        <span className="tabular-nums">Total: {analiseIaDados.analiseTerceiraMetrica.totalFaltasEfetivas}</span>
                      </div>
                      <p className="text-xs text-rose-900">{analiseIaDados.analiseTerceiraMetrica.explicacao}</p>
                      <p className="text-xs text-rose-950 font-semibold">
                        Conclusão: {analiseIaDados.analiseTerceiraMetrica.conclusaoPedagogica}
                      </p>
                    </div>
                  )}

                  {Array.isArray(analiseIaDados.padroesDetectados) && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-700">Padrões Identificados</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {analiseIaDados.padroesDetectados.map((p: any, idx: number) => (
                          <div key={idx} className="p-3 bg-slate-50/80 border border-slate-200/80 rounded-2xl space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-xs text-slate-900">{p.titulo}</span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                  p.grau === 'ALTO' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {p.grau}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">{p.descricao}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Array.isArray(analiseIaDados.projecaoRisco2027) && analiseIaDados.projecaoRisco2027.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-700">Estudantes Prioritários para Tutoria</h4>
                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden bg-white">
                        {analiseIaDados.projecaoRisco2027.map((al: any, idx: number) => (
                          <div key={idx} className="p-3 text-xs space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900">{al.nome}</span>
                              <span className="text-slate-500 font-medium">· {al.turma}</span>
                              <span className={al.nivelRisco === 'CRÍTICO' ? 'text-rose-700 font-bold' : 'text-amber-700 font-semibold'}>
                                · {al.nivelRisco}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">{al.motivo}</p>
                            <p className="text-[11px] text-indigo-800 font-semibold">Ação: {al.acaoTutoria2027}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Array.isArray(analiseIaDados.acoesImediatas) && analiseIaDados.acoesImediatas.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-700">Ações Imediatas Sugeridas (Tempo Real)</h4>
                      <ul className="space-y-2 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3">
                        {analiseIaDados.acoesImediatas.map((acao: any, idx: number) => {
                          if (typeof acao === 'string') {
                            return (
                              <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                                <i className="fa-solid fa-check text-indigo-600 mt-0.5 text-[10px]"></i>
                                <span>{acao}</span>
                              </li>
                            );
                          }
                          return (
                            <li key={idx} className="bg-white border border-slate-200/80 rounded-xl p-2.5 space-y-1 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">{acao?.titulo || 'Ação Pedagógica'}</span>
                                {acao?.prioridade && (
                                  <span className="text-[10px] font-bold text-indigo-700">{acao.prioridade}</span>
                                )}
                              </div>
                              {acao?.descricao && <p className="text-[11px] text-slate-600">{acao.descricao}</p>}
                              {acao?.responsavel && (
                                <p className="text-[10px] font-medium text-slate-500">Responsável: {acao.responsavel}</p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setModalIaAnaliseAberto(false)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl cursor-pointer transition"
              >
                Fechar Painel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Rápido: Lançar Saída Antecipada */}
      {modalSaidaAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-sky-50/60">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Registrar Saída Antecipada</h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Data: {formatarDataBr(dataSelecionada)} · Prevalece sobre falta ou presença na chamada
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalSaidaAberto(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-200/70 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleSalvarSaidaRapida} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Estudante (Nome ou RA)</label>
                <input
                  type="text"
                  value={buscaAlunoSaida}
                  onChange={(e) => {
                    setBuscaAlunoSaida(e.target.value);
                    if (alunoSaidaSel) setAlunoSaidaSel(null);
                  }}
                  placeholder="Digite o nome ou RA do estudante..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-sky-500/30"
                />
                {buscaAlunoSaida.trim().length >= 2 && !alunoSaidaSel && (
                  <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
                    {alunosBase
                      .filter((a) => {
                        const t = buscaAlunoSaida.toLowerCase();
                        return String(a.nome || '').toLowerCase().includes(t) || String(a.ra || '').includes(t);
                      })
                      .slice(0, 8)
                      .map((a) => (
                        <div
                          key={a.id || a.ra}
                          onClick={() => {
                            setAlunoSaidaSel(a);
                            setBuscaAlunoSaida(`${a.nome} (${a.turma})`);
                          }}
                          className="px-3 py-2 text-xs hover:bg-sky-50 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800 truncate">{a.nome}</span>
                          <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{a.turma}</span>
                        </div>
                      ))}
                  </div>
                )}
                {alunoSaidaSel && (
                  <p className="text-[11px] font-semibold text-sky-700">
                    Selecionado: {alunoSaidaSel.nome} · RA {alunoSaidaSel.ra} ({alunoSaidaSel.turma})
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Horário da Saída</label>
                  <input
                    type="time"
                    value={horarioSaidaForm}
                    onChange={(e) => setHorarioSaidaForm(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Motivo</label>
                  <select
                    value={motivoSaidaForm}
                    onChange={(e) => setMotivoSaidaForm(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl cursor-pointer"
                  >
                    <option value="Responsável veio buscar">Responsável veio buscar</option>
                    <option value="Consulta Médica / Odontológica">Consulta Médica / Odontológica</option>
                    <option value="Mal-estar / Saúde">Mal-estar / Saúde</option>
                    <option value="Compromisso Familiar / Documentação">Compromisso Familiar / Documentação</option>
                    <option value="Autorização por Escrito">Autorização por Escrito</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Responsável que retirou / autorizou</label>
                <input
                  type="text"
                  value={responsavelSaidaForm}
                  onChange={(e) => setResponsavelSaidaForm(e.target.value)}
                  placeholder="Ex: Maria Silva (Mãe) ou Autorização por telefone"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Observações (opcional)</label>
                <textarea
                  rows={2}
                  value={obsSaidaForm}
                  onChange={(e) => setObsSaidaForm(e.target.value)}
                  placeholder="Detalhes adicionais..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalSaidaAberto(false)}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoSaidaForm}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {salvandoSaidaForm ? 'Salvando...' : 'Registrar Saída Antecipada'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Rápido: Lançar Atestado Médico (Isenta Presença e Falta) */}
      {modalAtestadoAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-indigo-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Lançar Atestado Médico / Afastamento</h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Isenta o estudante de presença e falta em todos os dias letivos do período
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAtestadoAberto(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-200/70 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleSalvarAtestadoRapido} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Estudante (Nome ou RA)</label>
                <input
                  type="text"
                  value={buscaAlunoAtestado}
                  onChange={(e) => {
                    setBuscaAlunoAtestado(e.target.value);
                    if (alunoAtestadoSel) setAlunoAtestadoSel(null);
                  }}
                  placeholder="Digite o nome ou RA do estudante..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                {buscaAlunoAtestado.trim().length >= 2 && !alunoAtestadoSel && (
                  <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
                    {alunosBase
                      .filter((a) => {
                        const t = buscaAlunoAtestado.toLowerCase();
                        return String(a.nome || '').toLowerCase().includes(t) || String(a.ra || '').includes(t);
                      })
                      .slice(0, 8)
                      .map((a) => (
                        <div
                          key={a.id || a.ra}
                          onClick={() => {
                            setAlunoAtestadoSel(a);
                            setBuscaAlunoAtestado(`${a.nome} (${a.turma})`);
                          }}
                          className="px-3 py-2 text-xs hover:bg-indigo-50 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800 truncate">{a.nome}</span>
                          <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{a.turma}</span>
                        </div>
                      ))}
                  </div>
                )}
                {alunoAtestadoSel && (
                  <p className="text-[11px] font-semibold text-indigo-700">
                    Selecionado: {alunoAtestadoSel.nome} · RA {alunoAtestadoSel.ra} ({alunoAtestadoSel.turma})
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Data Início</label>
                  <input
                    type="date"
                    value={dataInicioAtestado}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDataInicioAtestado(v);
                      if (dataFimAtestado < v) setDataFimAtestado(v);
                    }}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Data Fim</label>
                  <input
                    type="date"
                    value={dataFimAtestado}
                    min={dataInicioAtestado}
                    onChange={(e) => setDataFimAtestado(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Tipo de Documento</label>
                  <select
                    value={motivoAtestadoForm}
                    onChange={(e) => setMotivoAtestadoForm(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl cursor-pointer"
                  >
                    <option value="Atestado Médico">Atestado Médico</option>
                    <option value="Licença Saúde / Internação">Licença Saúde / Internação</option>
                    <option value="Afastamento Legal / Judicial">Afastamento Legal / Judicial</option>
                    <option value="Dispensa Esportiva / Cultural">Dispensa Esportiva / Cultural</option>
                    <option value="Óbito / Luto Familiar">Óbito / Luto Familiar</option>
                    <option value="Outros Afastamentos Justificados">Outros Afastamentos Justificados</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">CRM / CID (opcional)</label>
                  <input
                    type="text"
                    value={cidCrmAtestado}
                    onChange={(e) => setCidCrmAtestado(e.target.value)}
                    placeholder="Ex: CRM-SP 123456"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Observações (opcional)</label>
                <textarea
                  rows={2}
                  value={obsAtestadoForm}
                  onChange={(e) => setObsAtestadoForm(e.target.value)}
                  placeholder="Ex: Entregue pela mãe na secretaria..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalAtestadoAberto(false)}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAtestadoForm}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {salvandoAtestadoForm ? 'Salvando...' : 'Registrar Atestado (Isentar)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barra Flutuante Mobile para Salvar Alterações Pendentes com 1 Toque */}
      {qtdAlteracoesPendentes > 0 && podeEditarAgora && (
        <div className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] inset-x-3 z-30 print:hidden">
          <div className="bg-slate-900 text-white rounded-2xl shadow-xl border border-slate-700 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-bold leading-tight tabular-nums">
                {qtdAlteracoesPendentes} alteração(ões) pendente(s)
              </p>
              <p className="text-[11px] text-slate-300 truncate">Toque para salvar a chamada no banco</p>
            </div>
            <button
              type="button"
              onClick={() => handleSalvarChamada('final')}
              disabled={salvando}
              className="min-h-[42px] px-4 py-2 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-bold text-xs rounded-xl shrink-0 cursor-pointer flex items-center gap-1.5"
            >
              <i className={`fa-solid ${salvando ? 'fa-spinner animate-spin' : 'fa-floppy-disk'} text-xs`}></i>
              <span>{salvando ? 'Salvando...' : 'Salvar'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

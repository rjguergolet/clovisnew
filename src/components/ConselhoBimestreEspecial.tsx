import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Lock,
  Upload,
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  Accessibility,
  Users,
  CheckCircle2,
  Search,
  ChevronRight,
  X,
  Trash2,
  Download,
  RefreshCw,
  CalendarClock,
  Eye,
  Save,
  Layers,
  ShieldAlert,
  ExternalLink,
  Check,
  Award,
  ScrollText,
  Sparkles,
  History,
  PhoneCall,
  Scale
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { getAuthHeaders } from '../lib/auth';
import { db, collection, getDocs } from '../lib/database';
import { ehRegistroDoAnoVigente } from '../modules/anoLetivoHelper';
import {
  AlunoConselhoClassificado,
  AtaConselhoTurmaData,
  BimestreConselhoKey,
  ConselhoTurmaDoc,
  DELIBERACAO_LABELS,
  DeliberacaoAlunoConselho,
  MapaoConselhoParsed,
  PRIORIDADE_LABELS,
  RESULTADO_FINAL_LABELS,
  ResultadoFinalConselho,
  StatusDeliberacaoConselho,
  aplicarRegraConselhoFinalCom4B,
  classificarAlunosConselho,
  construirConselhoTurmasDeBoletinsAlunos,
  gerarChaveTurmaBimestre,
  mesclarAlunosFinalCom4B,
  ordenarTurmasEscolar,
  parseMapaoConselhoExcelRows,
  resumirEstatisticasTurma,
  sugerirTurmasAnoSeguinte
} from '../modules/mapaoConselhoParser';
import { exportarPautaConselhoTurmaPDF } from '../utils/conselhoEspecialPdfExport';
import ConselhoAtaEditor from './ConselhoAtaEditor';
import { obterAnoLetivoVigente, sincronizarAnoLetivoComServidor } from '../modules/anoLetivoHelper';
import { isPerfilSomenteLeitura } from '../modules/authHelper';

type FiltroConselho =
  | 'PAUTA'
  | 'COM_VERMELHA'
  | 'REPROVANDO_FALTAS'
  | 'NOTAS_4_MAIS'
  | 'AEE'
  | 'DISCIPLINAR'
  | 'BUSCA_ATIVA'
  | 'ATIVOS'
  | 'TRANSFERIDOS';

type SubAbaTurma = 'TRIAGEM' | 'RESULTADO_FINAL' | 'ATA';

type OrdenacaoConselho =
  | 'criticidade'
  | 'freq_asc'
  | 'vermelhas_desc'
  | 'disciplinar_desc'
  | 'busca_ativa'
  | 'chamada'
  | 'nome';

const BIMESTRES_OPCOES: Array<{ key: BimestreConselhoKey; label: string }> = [
  { key: '1B', label: '1º Bim' },
  { key: '2B', label: '2º Bim' },
  { key: '3B', label: '3º Bim' },
  { key: '4B', label: '4º Bim' },
  { key: 'FINAL', label: 'Final' }
];

function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const idx = str.indexOf(',');
      resolve(idx !== -1 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo no navegador.'));
    reader.readAsDataURL(file);
  });
}

function showFeedback(msg: string, type: 'success' | 'warning' | 'error' | 'info' = 'info') {
  if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
    (window as any).showToast(msg, type, 4000);
  }
}

export default function ConselhoBimestreEspecial() {
  const [isSomenteLeitura, setIsSomenteLeitura] = useState<boolean>(() => isPerfilSomenteLeitura());
  const [anoLetivo, setAnoLetivo] = useState<number>(() => obterAnoLetivoVigente());
  const [anoVigenteSistema, setAnoVigenteSistema] = useState<number>(() => obterAnoLetivoVigente());
  const [bimestreAtivo, setBimestreAtivo] = useState<BimestreConselhoKey>('3B');
  const [turmasDocs, setTurmasDocs] = useState<ConselhoTurmaDoc[]>([]);
  const [baseAlunos, setBaseAlunos] = useState<any[]>(() => {
    if (typeof window !== 'undefined' && Array.isArray((window as any).allStudentsData)) {
      return (window as any).allStudentsData;
    }
    return [];
  });
  const [ocorrenciasBase, setOcorrenciasBase] = useState<any[]>([]);
  const [buscaAtivaBase, setBuscaAtivaBase] = useState<any[]>([]);

  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [processandoUpload, setProcessandoUpload] = useState(false);
  const [progressoUpload, setProgressoUpload] = useState('');
  const [mostrarPainelUpload, setMostrarPainelUpload] = useState(false);
  const [dragAtivo, setDragAtivo] = useState(false);

  const [modoVisao, setModoVisao] = useState<'TURMA' | 'PANORAMA'>('TURMA');
  const [subAbaTurma, setSubAbaTurma] = useState<SubAbaTurma>('TRIAGEM');
  const [chaveTurmaSelecionada, setChaveTurmaSelecionada] = useState<string>('');

  const [filtroAtivo, setFiltroAtivo] = useState<FiltroConselho>('PAUTA');
  const [filtroFinalModo, setFiltroFinalModo] = useState<'PAUTA_RETENCAO' | 'TODOS'>('PAUTA_RETENCAO');
  const [buscaAluno, setBuscaAluno] = useState('');
  const [ordenacao, setOrdenacao] = useState<OrdenacaoConselho>('criticidade');
  const [filtroDisciplinaVermelha, setFiltroDisciplinaVermelha] = useState<string>('TODAS');

  const [alunoDetalheChave, setAlunoDetalheChave] = useState<string | null>(null);
  const [parecerDraft, setParecerDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<StatusDeliberacaoConselho>('PENDENTE');
  const [resultadoFinalDraft, setResultadoFinalDraft] = useState<ResultadoFinalConselho>('PENDENTE');
  const [turmaSeguinteDraft, setTurmaSeguinteDraft] = useState('');
  const [salvandoDeliberacao, setSalvandoDeliberacao] = useState(false);
  const [salvandoLote, setSalvandoLote] = useState(false);

  const [obsTurmaDraft, setObsTurmaDraft] = useState('');
  const [salvandoObsTurma, setSalvandoObsTurma] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState<string | null>(null);
  const [outraTurmaAluno, setOutraTurmaAluno] = useState<Record<string, boolean>>({});
  const [customTurmasDraft, setCustomTurmasDraft] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    sincronizarAnoLetivoComServidor().then(anoSrv => {
      setAnoVigenteSistema(anoSrv);
      setAnoLetivo(anoSrv);
    });
    const onAnoChanged = (e: any) => {
      const novo = Number(e?.detail) || obterAnoLetivoVigente();
      if (Number.isFinite(novo) && novo >= 2024) {
        setAnoVigenteSistema(novo);
        setAnoLetivo(novo);
      }
    };
    const onRoleSync = () => setIsSomenteLeitura(isPerfilSomenteLeitura());
    window.addEventListener('clovis_ano_letivo_changed', onAnoChanged);
    window.addEventListener('taborrolechange', onRoleSync);
    window.addEventListener('clovis_role_changed', onRoleSync);
    window.addEventListener('clovis_simulated_user_changed', onRoleSync);
    window.addEventListener('storage', onRoleSync);
    return () => {
      window.removeEventListener('clovis_ano_letivo_changed', onAnoChanged);
      window.removeEventListener('taborrolechange', onRoleSync);
      window.removeEventListener('clovis_role_changed', onRoleSync);
      window.removeEventListener('clovis_simulated_user_changed', onRoleSync);
      window.removeEventListener('storage', onRoleSync);
    };
  }, []);

  const [baseAlunosCarregada, setBaseAlunosCarregada] = useState(false);
  const autoBimestreAjustadoRef = useRef(false);
  const turmasDocsRef = useRef<ConselhoTurmaDoc[]>([]);
  const persistedKeysRef = useRef<Set<string>>(new Set());
  const turmasCombinadasRef = useRef<ConselhoTurmaDoc[]>([]);
  const inFlightSavesRef = useRef(0);
  const pendingReloadAfterSaveRef = useRef(false);
  const loadTurmasSeqRef = useRef(0);
  const baseAlunosLoadingRef = useRef(false);
  const alunoDetalheRef = useRef<AlunoConselhoClassificado | null>(null);
  const turmaAtualObjRef = useRef<{ doc: ConselhoTurmaDoc; alunos: AlunoConselhoClassificado[]; stats: any } | null>(null);

  useEffect(() => {
    turmasDocsRef.current = turmasDocs;
  }, [turmasDocs]);

  // Carrega a base COMPLETA de alunos (rejeitando projeções resumidas _isResumo que não trazem fechamento_notas)
  const carregarBaseAlunos = useCallback(async (forceRefresh = false) => {
    const mem =
      typeof window !== 'undefined' && Array.isArray((window as any).allStudentsData)
        ? (window as any).allStudentsData
        : [];
    const memCompleta =
      mem.length > 0 &&
      !mem.some((a: any) => a && a._isResumo === true) &&
      mem.some((a: any) => a && (a.fechamento_notas || a.fechamentos || a.notas));

    if (!forceRefresh && memCompleta) {
      setBaseAlunos(mem);
      setBaseAlunosCarregada(true);
      return;
    }

    if (baseAlunosLoadingRef.current) return;
    baseAlunosLoadingRef.current = true;

    try {
      const snap = await getDocs(collection(db, 'alunos'), { bypassCache: forceRefresh, include: 'notas' });
      const lista: any[] = [];
      snap.forEach(d => {
        const item = { id: d.id, ...d.data() };
        if (!item._isResumo) lista.push(item);
      });
      if (lista.length > 0) {
        setBaseAlunos(lista);
        if (typeof window !== 'undefined') {
          (window as any).allStudentsData = lista;
        }
      }
    } catch (e) {
      console.warn('[ConselhoEspecial] Aviso ao carregar base de alunos:', e);
    } finally {
      baseAlunosLoadingRef.current = false;
      setBaseAlunosCarregada(true);
    }
  }, []);

  // Carrega as turmas salvas do Conselho Especial (com proteção contra sobrescrita de salvamentos em andamento)
  const carregarTurmasConselho = useCallback(async (silencioso = false) => {
    if (silencioso && inFlightSavesRef.current > 0) {
      pendingReloadAfterSaveRef.current = true;
      return;
    }
    const reqSeq = ++loadTurmasSeqRef.current;
    if (!silencioso) setCarregando(true);
    setErroCarga(null);
    try {
      const res = await fetch(`/api/conselho-especial/turmas?anoLetivo=${anoLetivo}`, {
        method: 'GET',
        headers: getAuthHeaders(),
        cache: 'no-store'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Erro HTTP ${res.status} ao carregar dados do Conselho.`);
      }
      const data = await res.json();
      const lista: ConselhoTurmaDoc[] = Array.isArray(data.turmas) ? data.turmas : [];
      if (reqSeq !== loadTurmasSeqRef.current) return;
      if (silencioso && inFlightSavesRef.current > 0) {
        pendingReloadAfterSaveRef.current = true;
        return;
      }
      persistedKeysRef.current = new Set(lista.map(t => t.chaveTurmaBimestre));
      setTurmasDocs(lista);
    } catch (err: any) {
      if (reqSeq === loadTurmasSeqRef.current && !silencioso) {
        setErroCarga(err?.message || 'Não foi possível carregar o módulo especial.');
      }
    } finally {
      if (!silencioso && reqSeq === loadTurmasSeqRef.current) setCarregando(false);
    }
  }, [anoLetivo]);

  const flushReloadSePendente = useCallback(() => {
    if (inFlightSavesRef.current === 0 && pendingReloadAfterSaveRef.current) {
      pendingReloadAfterSaveRef.current = false;
      setTimeout(() => {
        if (inFlightSavesRef.current === 0) {
          carregarTurmasConselho(true);
        }
      }, 250);
    }
  }, [carregarTurmasConselho]);

  // Carrega ocorrências disciplinares e registros de Busca Ativa para cruzar com a pauta do Conselho
  const carregarContextoDisciplinarEBuscaAtiva = useCallback(async (forceRefresh = false) => {
    try {
      const opts = forceRefresh ? { bypassCache: true } : undefined;
      const [ocRes, baRes] = await Promise.allSettled([
        getDocs(collection(db, 'ocorrencias'), opts),
        getDocs(collection(db, 'busca_ativa'), opts)
      ]);
      if (ocRes.status === 'fulfilled') {
        const listaOc: any[] = [];
        ocRes.value.forEach(d => {
          const item = { id: d.id, ...d.data() };
          if (ehRegistroDoAnoVigente(item, anoLetivo)) listaOc.push(item);
        });
        setOcorrenciasBase(listaOc);
      }
      if (baRes.status === 'fulfilled') {
        const listaBa: any[] = [];
        baRes.value.forEach(d => {
          const item = { id: d.id, ...d.data() };
          if (ehRegistroDoAnoVigente(item, anoLetivo)) listaBa.push(item);
        });
        setBuscaAtivaBase(listaBa);
      }
    } catch (e) {
      console.warn('[ConselhoEspecial] Aviso ao carregar ocorrências/busca ativa:', e);
    }
  }, [anoLetivo]);

  useEffect(() => {
    autoBimestreAjustadoRef.current = false;
    carregarBaseAlunos();
    carregarContextoDisciplinarEBuscaAtiva();
    carregarTurmasConselho(false);
  }, [carregarBaseAlunos, carregarContextoDisciplinarEBuscaAtiva, carregarTurmasConselho]);

  // Sincronização em tempo real: atualiza Conselho quando OUTRO gestor subir Mapão, boletim ou deliberação
  useEffect(() => {
    let conselhoTimer: any = null;
    let alunosTimer: any = null;
    let contextoTimer: any = null;

    const onDbChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const col = String(detail.canonicalCollection || detail.collection || '');
      if (col === 'conselhos_bimestre') {
        if (conselhoTimer) clearTimeout(conselhoTimer);
        conselhoTimer = setTimeout(() => {
          conselhoTimer = null;
          carregarTurmasConselho(true);
        }, 700);
      } else if (col === 'alunos') {
        if (inFlightSavesRef.current > 0) return;
        if (alunosTimer) clearTimeout(alunosTimer);
        alunosTimer = setTimeout(() => {
          alunosTimer = null;
          if (inFlightSavesRef.current === 0) {
            carregarBaseAlunos(true);
          }
        }, 1800);
      } else if (col === 'ocorrencias' || col === 'busca_ativa') {
        if (contextoTimer) clearTimeout(contextoTimer);
        contextoTimer = setTimeout(() => {
          contextoTimer = null;
          carregarContextoDisciplinarEBuscaAtiva(true);
        }, 1500);
      }
    };

    window.addEventListener('database-collection-changed', onDbChanged);
    return () => {
      window.removeEventListener('database-collection-changed', onDbChanged);
      if (conselhoTimer) clearTimeout(conselhoTimer);
      if (alunosTimer) clearTimeout(alunosTimer);
      if (contextoTimer) clearTimeout(contextoTimer);
    };
  }, [carregarBaseAlunos, carregarContextoDisciplinarEBuscaAtiva, carregarTurmasConselho]);

  // Combina documentos persistidos no Conselho com os boletins já importados nos alunos
  // e aplica a regra oficial do Conselho Final: alunos e faltas do 4º Bimestre + somente nota final do último mapão
  const turmasCombinadas = useMemo(() => {
    const sintetizados = construirConselhoTurmasDeBoletinsAlunos(baseAlunos, anoLetivo, turmasDocs);
    const result = aplicarRegraConselhoFinalCom4B([...turmasDocs, ...sintetizados]);
    turmasCombinadasRef.current = result;
    return result;
  }, [turmasDocs, baseAlunos, anoLetivo]);

  // Só ajusta automaticamente o bimestre inicial depois que AMBAS as fontes (conselhos_bimestre + alunos) terminarem de carregar
  useEffect(() => {
    if (carregando || !baseAlunosCarregada || autoBimestreAjustadoRef.current) return;
    if (turmasCombinadas.length === 0) return;
    autoBimestreAjustadoRef.current = true;

    const temNoAtual = turmasCombinadas.some(t => t.metadata?.bimestreKey === bimestreAtivo);
    if (!temNoAtual) {
      const temFinalComNotas = turmasCombinadas.some(
        t => t.metadata?.bimestreKey === 'FINAL' && t.metadata?.possuiNotasMapaoFinal
      );
      const bimestresDisponiveis = Array.from(
        new Set(turmasCombinadas.map(t => t.metadata?.bimestreKey).filter(Boolean))
      ) as BimestreConselhoKey[];
      const ordemPref: BimestreConselhoKey[] = temFinalComNotas
        ? ['FINAL', '4B', '3B', '2B', '1B']
        : ['4B', '3B', '2B', '1B', 'FINAL'];
      const escolhido = ordemPref.find(k => bimestresDisponiveis.includes(k));
      if (escolhido) setBimestreAtivo(escolhido);
    }
  }, [carregando, baseAlunosCarregada, turmasCombinadas, bimestreAtivo]);

  // Turmas filtradas pelo bimestre selecionado e ordenadas naturalmente (6ºA -> 9ºC -> 1ªA -> 3ªC)
  const turmasDoBimestre = useMemo(() => {
    const filtradas = turmasCombinadas.filter(t => t.metadata?.bimestreKey === bimestreAtivo);
    const ordemNomes = ordenarTurmasEscolar(filtradas.map(t => t.metadata.turmaNormalizada));
    const idxMap = new Map(ordemNomes.map((n, i) => [n, i]));
    return [...filtradas].sort(
      (a, b) => (idxMap.get(a.metadata.turmaNormalizada) ?? 999) - (idxMap.get(b.metadata.turmaNormalizada) ?? 999)
    );
  }, [turmasCombinadas, bimestreAtivo]);

  // Último bimestre disponível na escola (para iniciar Conselho Final com 1 clique caso Final esteja vazio)
  const turmasBaseUltimoBimestre = useMemo(() => {
    const ordem: BimestreConselhoKey[] = ['4B', '3B', '2B', '1B'];
    for (const k of ordem) {
      const lista = turmasCombinadas.filter(t => t.metadata?.bimestreKey === k);
      if (lista.length > 0) return { bimKey: k, turmas: lista };
    }
    return { bimKey: null as BimestreConselhoKey | null, turmas: [] as ConselhoTurmaDoc[] };
  }, [turmasCombinadas]);

  // Contagem de turmas por bimestre para indicar no seletor de bimestre
  const contagemPorBimestre = useMemo(() => {
    const map: Record<string, number> = {};
    turmasCombinadas.forEach(t => {
      const k = t.metadata?.bimestreKey;
      if (k) map[k] = (map[k] || 0) + 1;
    });
    return map;
  }, [turmasCombinadas]);

  // Garante que uma turma válida esteja selecionada quando houver turmas no bimestre
  useEffect(() => {
    if (turmasDoBimestre.length === 0) {
      setChaveTurmaSelecionada('');
      return;
    }
    const existe = turmasDoBimestre.some(t => t.chaveTurmaBimestre === chaveTurmaSelecionada);
    if (!existe) {
      setChaveTurmaSelecionada(turmasDoBimestre[0].chaveTurmaBimestre);
    }
  }, [turmasDoBimestre, chaveTurmaSelecionada]);

  // Ao trocar para Conselho Final, ajusta sub-aba e filtros para foco em retenção/aprovação
  useEffect(() => {
    if (bimestreAtivo === 'FINAL') {
      setSubAbaTurma(prev => (prev === 'ATA' ? 'ATA' : 'RESULTADO_FINAL'));
      setFiltroAtivo(prev => (prev === 'COM_VERMELHA' ? 'PAUTA' : prev));
      setFiltroFinalModo('PAUTA_RETENCAO');
    } else if (subAbaTurma === 'RESULTADO_FINAL') {
      setSubAbaTurma('TRIAGEM');
    }
  }, [bimestreAtivo]);

  // Classificação completa de todas as turmas do bimestre (para rail de turmas + Panorama Geral)
  const turmasClassificadas = useMemo(() => {
    const contextoExtra = {
      ocorrenciasTop: ocorrenciasBase,
      buscaAtivaDocs: buscaAtivaBase,
      anoLetivo
    };
    return turmasDoBimestre.map(doc => {
      const alunos = classificarAlunosConselho(
        doc.alunosRaw || [],
        doc.metadata,
        baseAlunos,
        doc.deliberacoes || {},
        contextoExtra
      );
      const stats = resumirEstatisticasTurma(alunos);
      return { doc, alunos, stats };
    });
  }, [turmasDoBimestre, baseAlunos, ocorrenciasBase, buscaAtivaBase, anoLetivo]);

  const turmaAtualObj = useMemo(() => {
    return turmasClassificadas.find(t => t.doc.chaveTurmaBimestre === chaveTurmaSelecionada) || turmasClassificadas[0] || null;
  }, [turmasClassificadas, chaveTurmaSelecionada]);

  // Sincroniza rascunho de observações gerais da turma ao trocar de turma
  useEffect(() => {
    setObsTurmaDraft(turmaAtualObj?.doc.observacoesGeraisTurma || '');
    setFiltroDisciplinaVermelha('TODAS');
    setAlunoDetalheChave(null);
  }, [turmaAtualObj?.doc.chaveTurmaBimestre]);

  // Sincroniza rascunho de deliberação APENAS ao abrir/trocar de estudante (jamais apaga o que está sendo digitado em atualizações de fundo)
  const alunoDetalhe = useMemo(() => {
    if (!alunoDetalheChave || !turmaAtualObj) return null;
    return turmaAtualObj.alunos.find(a => a.chaveAluno === alunoDetalheChave) || null;
  }, [alunoDetalheChave, turmaAtualObj]);

  alunoDetalheRef.current = alunoDetalhe;
  turmaAtualObjRef.current = turmaAtualObj;

  useEffect(() => {
    const al = alunoDetalheRef.current;
    const turmaObj = turmaAtualObjRef.current;
    if (al && turmaObj) {
      setStatusDraft(al.deliberacao.status || 'PENDENTE');
      setParecerDraft(al.deliberacao.parecer || '');
      const resFin = al.deliberacao.resultadoFinal || 'PENDENTE';
      setResultadoFinalDraft(resFin);
      setTurmaSeguinteDraft(
        al.deliberacao.turmaAnoSeguinte ||
          sugerirTurmasAnoSeguinte(turmaObj.doc.metadata.turmaNormalizada, resFin).sugestaoPrincipal
      );
    }
  }, [alunoDetalheChave, turmaAtualObj?.doc.chaveTurmaBimestre]);

  // Persistir Mapões parseados no MongoDB (e sincronizar boletim escolar em 'alunos')
  const persistirMapoesParsed = useCallback(
    async (parsedList: MapaoConselhoParsed[], errosAnteriores: string[] = []) => {
      const salvos: ConselhoTurmaDoc[] = [];
      const errosPersist: string[] = [...errosAnteriores];
      let ultimoBimestre: BimestreConselhoKey | null = null;
      let ultimaChave: string | null = null;
      let totalAlunosSync = 0;

      for (let i = 0; i < parsedList.length; i++) {
        const mp = parsedList[i];
        setProgressoUpload(`Salvando ${mp.metadata.turmaNormalizada} (${i + 1}/${parsedList.length})...`);

        try {
          const res = await fetch('/api/conselho-especial/salvar-turma', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
              metadata: mp.metadata,
              alunosRaw: mp.alunos,
              sincronizarBoletimAlunos: true
            })
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            errosPersist.push(`${mp.metadata.turmaNormalizada}: ${err.error || `HTTP ${res.status}`}`);
            continue;
          }
          const data = await res.json();
          if (data.turma) {
            salvos.push(data.turma);
            ultimoBimestre = mp.metadata.bimestreKey;
            ultimaChave = data.turma.chaveTurmaBimestre;
            totalAlunosSync += Number(data.alunosBoletimSincronizados || 0);
          }
        } catch (saveErr: any) {
          errosPersist.push(`${mp.metadata.turmaNormalizada}: ${saveErr?.message || 'falha de rede.'}`);
        }
      }

      if (salvos.length > 0) {
        setTurmasDocs(prev => {
          const map = new Map(prev.map(item => [item.chaveTurmaBimestre, item]));
          salvos.forEach(s => map.set(s.chaveTurmaBimestre, s));
          return Array.from(map.values());
        });
        if (ultimoBimestre) setBimestreAtivo(ultimoBimestre);
        if (ultimaChave) {
          setChaveTurmaSelecionada(ultimaChave);
          setModoVisao('TURMA');
        }
        setMostrarPainelUpload(false);
        carregarBaseAlunos(true);
        const msgSync = totalAlunosSync > 0 ? ` (${totalAlunosSync} boletins atualizados no cadastro)` : '';
        showFeedback(
          salvos.length === 1
            ? `Mapão de ${salvos[0].metadata.turmaNormalizada} importado e classificado${msgSync}.`
            : `${salvos.length} mapões importados juntos e classificados${msgSync}.`,
          errosPersist.length > 0 ? 'warning' : 'success'
        );
      } else if (errosPersist.length > 0) {
        throw new Error(errosPersist[0]);
      }

      if (errosPersist.length > 0 && salvos.length > 0) {
        showFeedback(`Atenção em ${errosPersist.length} arquivo(s): ${errosPersist[0]}`, 'warning');
      }
    },
    [carregarBaseAlunos]
  );

  // Iniciar Conselho Final clonando as turmas do último bimestre salvo (3º/4º Bim) para começar imediatamente
  const iniciarConselhoFinalDeBase = useCallback(async () => {
    if (turmasBaseUltimoBimestre.turmas.length === 0) return;
    setProcessandoUpload(true);
    setProgressoUpload(`Preparando Conselho Final a partir do ${turmasBaseUltimoBimestre.bimKey}...`);
    try {
      const salvos: ConselhoTurmaDoc[] = [];
      for (let i = 0; i < turmasBaseUltimoBimestre.turmas.length; i++) {
        const src = turmasBaseUltimoBimestre.turmas[i];
        setProgressoUpload(
          `Criando rascunho Final de ${src.metadata.turmaNormalizada} (${i + 1}/${turmasBaseUltimoBimestre.turmas.length})...`
        );
        const baseSemNotas4B = mesclarAlunosFinalCom4B(
          src.alunosRaw || [],
          [],
          src.metadata?.disciplinas || [],
          []
        );
        const metaFinal = {
          ...src.metadata,
          bimestre: 5,
          bimestreKey: 'FINAL' as BimestreConselhoKey,
          tipoFechamento: `Conselho Final (Base ${src.metadata.bimestreKey} — Aguardando Mapão Final)`,
          disciplinas: baseSemNotas4B.disciplinas,
          base4BConsolidada: true,
          possuiNotasMapaoFinal: false,
          totalAlunosComNotaFinal: 0
        };
        const res = await fetch('/api/conselho-especial/salvar-turma', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            metadata: metaFinal,
            alunosRaw: baseSemNotas4B.alunos,
            sincronizarBoletimAlunos: false
          })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Falha ao preparar ${src.metadata.turmaNormalizada}.`);
        }
        const data = await res.json();
        if (data.turma) salvos.push(data.turma);
      }

      if (salvos.length > 0) {
        setTurmasDocs(prev => {
          const map = new Map(prev.map(item => [item.chaveTurmaBimestre, item]));
          salvos.forEach(s => map.set(s.chaveTurmaBimestre, s));
          return Array.from(map.values());
        });
        setBimestreAtivo('FINAL');
        setChaveTurmaSelecionada(salvos[0].chaveTurmaBimestre);
        setModoVisao('TURMA');
        setSubAbaTurma('RESULTADO_FINAL');
        setMostrarPainelUpload(false);
        showFeedback(
          `Conselho Final iniciado com ${salvos.length} turmas a partir do ${turmasBaseUltimoBimestre.bimKey}.`,
          'success'
        );
      }
    } catch (err: any) {
      showFeedback(err?.message || 'Erro ao preparar Conselho Final.', 'error');
    } finally {
      setProcessandoUpload(false);
      setProgressoUpload('');
    }
  }, [turmasBaseUltimoBimestre]);

  // Processar vários arquivos selecionados ou arrastados juntos (PDF e/ou Excel) com envio em lotes seguros
  const processarArquivosMapao = useCallback(
    async (fileList: FileList | File[]) => {
      if (isSomenteLeitura || isPerfilSomenteLeitura()) {
        showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
        return;
      }
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      setProcessandoUpload(true);
      setProgressoUpload(`Lendo ${files.length} arquivo${files.length > 1 ? 's' : ''} do Mapão...`);

      try {
        const pdfPayload: Array<{ fileName: string; fileBase64: string }> = [];
        const parsedResults: MapaoConselhoParsed[] = [];
        const errosLocais: string[] = [];

        for (let idx = 0; idx < files.length; idx++) {
          const f = files[idx];
          const lower = f.name.toLowerCase();
          if (lower.endsWith('.pdf')) {
            setProgressoUpload(`Preparando PDF ${idx + 1}/${files.length} (${f.name})...`);
            const b64 = await fileToBase64(f);
            pdfPayload.push({ fileName: f.name, fileBase64: b64 });
          } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
            try {
              const ab = await f.arrayBuffer();
              const wb = XLSX.read(ab, { type: 'array' });
              const firstSheet = wb.Sheets[wb.SheetNames[0]];
              const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' }) as any[][];
              const parsed = parseMapaoConselhoExcelRows(rows, f.name);
              if (parsed.sucesso) {
                parsedResults.push(parsed);
              } else {
                errosLocais.push(`${f.name}: ${parsed.mensagem || 'formato não reconhecido.'}`);
              }
            } catch (xlErr: any) {
              errosLocais.push(`${f.name}: ${xlErr?.message || 'falha ao ler Excel.'}`);
            }
          } else {
            errosLocais.push(`${f.name}: formato não suportado. Envie PDF ou Excel (.xlsx) do Mapão SED.`);
          }
        }

        if (pdfPayload.length > 0) {
          // Agrupa PDFs em lotes de no máximo ~4,5MB de base64 (ou 2 arquivos) para evitar estouro de payload ao subir toda a escola junta
          const MAX_BATCH_CHARS = 4.5 * 1024 * 1024;
          const MAX_BATCH_FILES = 2;
          const batches: Array<Array<{ fileName: string; fileBase64: string }>> = [];
          let currentBatch: Array<{ fileName: string; fileBase64: string }> = [];
          let currentSize = 0;

          for (const item of pdfPayload) {
            const len = item.fileBase64.length;
            if (
              currentBatch.length > 0 &&
              (currentBatch.length >= MAX_BATCH_FILES || currentSize + len > MAX_BATCH_CHARS)
            ) {
              batches.push(currentBatch);
              currentBatch = [];
              currentSize = 0;
            }
            currentBatch.push(item);
            currentSize += len;
          }
          if (currentBatch.length > 0) {
            batches.push(currentBatch);
          }

          for (let bIdx = 0; bIdx < batches.length; bIdx++) {
            const batch = batches[bIdx];
            setProgressoUpload(
              `Extraindo lote ${bIdx + 1}/${batches.length} (${batch.map(x => x.fileName).join(', ')})...`
            );
            try {
              const res = await fetch('/api/conselho-especial/parse-mapao', {
                method: 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify({ files: batch })
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                const msgErr = data.error || `Erro HTTP ${res.status}`;
                if (Array.isArray(data.erros) && data.erros.length > 0) {
                  errosLocais.push(...data.erros);
                } else {
                  errosLocais.push(`${batch.map(x => x.fileName).join(', ')}: ${msgErr}`);
                }
                continue;
              }
              if (Array.isArray(data.mapoes)) {
                parsedResults.push(...data.mapoes);
              }
              if (Array.isArray(data.erros) && data.erros.length > 0) {
                errosLocais.push(...data.erros);
              }
            } catch (batchErr: any) {
              errosLocais.push(
                `${batch.map(x => x.fileName).join(', ')}: ${batchErr?.message || 'falha ao enviar lote.'}`
              );
            }
          }
        }

        if (parsedResults.length === 0) {
          throw new Error(errosLocais[0] || 'Nenhum Mapão válido encontrado nos arquivos enviados.');
        }

        await persistirMapoesParsed(parsedResults, errosLocais);
      } catch (err: any) {
        showFeedback(err?.message || 'Erro ao processar Mapões.', 'error');
      } finally {
        setProcessandoUpload(false);
        setProgressoUpload('');
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [persistirMapoesParsed]
  );

  // Atualizar deliberação, resultado final, turma seguinte ou AEE de um estudante (rápido, merge seguro e sem refetches pesados)
  const salvarDeliberacaoAluno = useCallback(
    async (
      chaveTurma: string,
      chaveAluno: string,
      patch: Partial<DeliberacaoAlunoConselho>,
      silentToast = false
    ) => {
      if (isSomenteLeitura || isPerfilSomenteLeitura()) {
        showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
        return;
      }
      const docAlvo = turmasCombinadasRef.current.find(t => t.chaveTurmaBimestre === chaveTurma);
      if (!docAlvo) return;

      const jaPersistida = persistedKeysRef.current.has(chaveTurma);

      const aplicarPatchFuncional = (
        lista: ConselhoTurmaDoc[],
        delibServidor?: Partial<DeliberacaoAlunoConselho>,
        atualizadoEm?: string,
        atualizadoPor?: string
      ): ConselhoTurmaDoc[] => {
        const existe = lista.some(t => t.chaveTurmaBimestre === chaveTurma);
        const mesclarDelib = (prevDelib?: DeliberacaoAlunoConselho): DeliberacaoAlunoConselho => ({
          status: 'PENDENTE',
          parecer: '',
          ...(prevDelib || {}),
          ...(delibServidor || patch),
          ...(atualizadoEm ? { atualizadoEm } : {}),
          ...(atualizadoPor ? { atualizadoPor } : {})
        });

        if (!existe) {
          return [
            ...lista,
            {
              ...docAlvo,
              atualizadoEm: atualizadoEm || docAlvo.atualizadoEm,
              deliberacoes: {
                ...(docAlvo.deliberacoes || {}),
                [chaveAluno]: mesclarDelib(docAlvo.deliberacoes?.[chaveAluno])
              }
            }
          ];
        }
        return lista.map(t =>
          t.chaveTurmaBimestre === chaveTurma
            ? {
                ...t,
                atualizadoEm: atualizadoEm || t.atualizadoEm,
                deliberacoes: {
                  ...(t.deliberacoes || {}),
                  [chaveAluno]: mesclarDelib(t.deliberacoes?.[chaveAluno])
                }
              }
            : t
        );
      };

      // Atualização otimista imediata (merge funcional garante que cliques consecutivos nunca se anulem)
      setTurmasDocs(prev => aplicarPatchFuncional(prev));

      inFlightSavesRef.current += 1;
      setSalvandoDeliberacao(true);
      try {
        const bodyPayload: Record<string, any> = {
          chaveTurmaBimestre: chaveTurma,
          chaveAluno,
          deliberacao: patch
        };
        if (!jaPersistida) {
          bodyPayload.metadataFallback = docAlvo.metadata;
          bodyPayload.alunosRawFallback = docAlvo.alunosRaw;
        }

        const res = await fetch('/api/conselho-especial/deliberacao', {
          method: 'PATCH',
          headers: getAuthHeaders(),
          body: JSON.stringify(bodyPayload)
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Erro ao salvar deliberação.');
        }
        const data = await res.json();
        persistedKeysRef.current.add(chaveTurma);
        setTurmasDocs(prev =>
          aplicarPatchFuncional(prev, data.deliberacao || patch, data.atualizadoEm, data.atualizadoPor)
        );
        if (!silentToast) {
          const msgDossie =
            docAlvo.metadata?.bimestreKey === 'FINAL' && data.alunosDossieSincronizados > 0
              ? ' e gravado no Dossiê do estudante'
              : '';
          showFeedback(`Deliberação do conselho salva${msgDossie}.`, 'success');
        }
      } catch (err: any) {
        showFeedback(err?.message || 'Erro ao gravar deliberação. Tente novamente.', 'error');
        pendingReloadAfterSaveRef.current = true;
      } finally {
        inFlightSavesRef.current = Math.max(0, inFlightSavesRef.current - 1);
        if (inFlightSavesRef.current === 0) {
          setSalvandoDeliberacao(false);
        }
        flushReloadSePendente();
      }
    },
    [flushReloadSePendente]
  );

  // Salvar lote de deliberações/resultados finais e turma do ano seguinte
  const salvarDeliberacoesLote = useCallback(
    async (modo: 'PREENCHER_INTELIGENTE' | 'APROVAR_REGULARES') => {
      if (isSomenteLeitura || isPerfilSomenteLeitura()) {
        showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
        return;
      }
      if (!turmaAtualObj) return;
      const docAlvo = turmaAtualObj.doc;
      const updates: Record<string, Partial<DeliberacaoAlunoConselho>> = {};

      turmaAtualObj.alunos.forEach(a => {
        if (!a.isAtivo) {
          updates[a.chaveAluno] = {
            resultadoFinal: 'TRANSFERIDO_BAIXA',
            turmaAnoSeguinte: 'Transferido / Baixa'
          };
          return;
        }
        if (modo === 'APROVAR_REGULARES') {
          if (!a.precisaConversaConselho) {
            const sug = sugerirTurmasAnoSeguinte(docAlvo.metadata.turmaNormalizada, 'APROVADO');
            updates[a.chaveAluno] = {
              resultadoFinal: 'APROVADO',
              turmaAnoSeguinte: sug.sugestaoPrincipal
            };
          }
          return;
        }
        // PREENCHER_INTELIGENTE: não sobrescreve quem já foi definido manualmente (diferente de PENDENTE)
        if (a.deliberacao.resultadoFinal && a.deliberacao.resultadoFinal !== 'PENDENTE') {
          return;
        }
        if (!a.precisaConversaConselho) {
          const sug = sugerirTurmasAnoSeguinte(docAlvo.metadata.turmaNormalizada, 'APROVADO');
          updates[a.chaveAluno] = {
            resultadoFinal: 'APROVADO',
            turmaAnoSeguinte: sug.sugestaoPrincipal
          };
        } else if (a.reprovandoPorFaltasGlobal && a.criticoNotas4Mais) {
          const sug = sugerirTurmasAnoSeguinte(docAlvo.metadata.turmaNormalizada, 'REPROVADO_AMBOS');
          updates[a.chaveAluno] = {
            resultadoFinal: 'REPROVADO_AMBOS',
            turmaAnoSeguinte: sug.sugestaoPrincipal
          };
        } else if (a.reprovandoPorFaltasGlobal) {
          const sug = sugerirTurmasAnoSeguinte(docAlvo.metadata.turmaNormalizada, 'REPROVADO_FALTA');
          updates[a.chaveAluno] = {
            resultadoFinal: 'REPROVADO_FALTA',
            turmaAnoSeguinte: sug.sugestaoPrincipal
          };
        } else if (a.criticoNotas4Mais) {
          const sug = sugerirTurmasAnoSeguinte(docAlvo.metadata.turmaNormalizada, 'REPROVADO_NOTA');
          updates[a.chaveAluno] = {
            resultadoFinal: 'REPROVADO_NOTA',
            turmaAnoSeguinte: sug.sugestaoPrincipal
          };
        }
      });

      if (Object.keys(updates).length === 0) {
        showFeedback('Nenhum estudante elegível para atualização automática neste filtro.', 'info');
        return;
      }

      const jaPersistida = persistedKeysRef.current.has(docAlvo.chaveTurmaBimestre);
      inFlightSavesRef.current += 1;
      setSalvandoLote(true);
      try {
        const bodyPayload: Record<string, any> = {
          chaveTurmaBimestre: docAlvo.chaveTurmaBimestre,
          updates
        };
        if (!jaPersistida) {
          bodyPayload.metadataFallback = docAlvo.metadata;
          bodyPayload.alunosRawFallback = docAlvo.alunosRaw;
        }
        const res = await fetch('/api/conselho-especial/deliberacoes-lote', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(bodyPayload)
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Erro ao atualizar turma em lote.');
        }
        const data = await res.json();
        persistedKeysRef.current.add(docAlvo.chaveTurmaBimestre);
        setTurmasDocs(prev => {
          const existe = prev.some(t => t.chaveTurmaBimestre === docAlvo.chaveTurmaBimestre);
          const novoItem: ConselhoTurmaDoc = {
            ...docAlvo,
            deliberacoes: data.deliberacoes || docAlvo.deliberacoes,
            atualizadoEm: data.atualizadoEm || docAlvo.atualizadoEm
          };
          return existe
            ? prev.map(t => (t.chaveTurmaBimestre === docAlvo.chaveTurmaBimestre ? novoItem : t))
            : [...prev, novoItem];
        });
        showFeedback(
          modo === 'APROVAR_REGULARES'
            ? 'Estudantes regulares (<4 vermelhas e >=75% anual) aprovados para a próxima turma.'
            : 'Sugestões aplicadas conforme critério do Conselho Final (4+ vermelhas ou <75% anual).',
          'success'
        );
      } catch (err: any) {
        showFeedback(err?.message || 'Erro ao aplicar atualização em lote.', 'error');
      } finally {
        inFlightSavesRef.current = Math.max(0, inFlightSavesRef.current - 1);
        setSalvandoLote(false);
        flushReloadSePendente();
      }
    },
    [turmaAtualObj, flushReloadSePendente]
  );

  // Salvar explicitamente todo o Conselho Final e turmas de destino da turma atual (para Dossiê e Virada de Ano)
  const salvarConselhoFinalCompletoTurma = useCallback(async () => {
    if (isSomenteLeitura || isPerfilSomenteLeitura()) {
      showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
      return;
    }
    if (!turmaAtualObj) return;
    const docAlvo = turmaAtualObj.doc;
    const updates: Record<string, Partial<DeliberacaoAlunoConselho>> = {};

    turmaAtualObj.alunos.forEach(a => {
      const draftCustom = customTurmasDraft[a.chaveAluno];
      const turmaSegFinal =
        draftCustom !== undefined
          ? draftCustom.trim().toUpperCase()
          : String(a.deliberacao.turmaAnoSeguinte || '').trim().toUpperCase();

      if (!a.isAtivo) {
        updates[a.chaveAluno] = {
          status: a.deliberacao.status || 'PENDENTE',
          parecer: a.deliberacao.parecer || '',
          resultadoFinal: 'TRANSFERIDO_BAIXA',
          turmaAnoSeguinte: 'Transferido / Baixa'
        };
      } else {
        updates[a.chaveAluno] = {
          status: a.deliberacao.status || 'PENDENTE',
          parecer: a.deliberacao.parecer || '',
          resultadoFinal: a.deliberacao.resultadoFinal || 'PENDENTE',
          turmaAnoSeguinte: turmaSegFinal
        };
      }
    });

    if (Object.keys(updates).length === 0) {
      showFeedback('Nenhum estudante encontrado nesta turma para salvar.', 'warning');
      return;
    }

    const jaPersistida = persistedKeysRef.current.has(docAlvo.chaveTurmaBimestre);
    inFlightSavesRef.current += 1;
    setSalvandoLote(true);
    try {
      const bodyPayload: Record<string, any> = {
        chaveTurmaBimestre: docAlvo.chaveTurmaBimestre,
        updates
      };
      if (!jaPersistida) {
        bodyPayload.metadataFallback = docAlvo.metadata;
        bodyPayload.alunosRawFallback = docAlvo.alunosRaw;
      }
      const res = await fetch('/api/conselho-especial/deliberacoes-lote', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(bodyPayload)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao salvar fechamento final da turma.');
      }
      const data = await res.json();
      persistedKeysRef.current.add(docAlvo.chaveTurmaBimestre);
      setTurmasDocs(prev => {
        const existe = prev.some(t => t.chaveTurmaBimestre === docAlvo.chaveTurmaBimestre);
        const novoItem: ConselhoTurmaDoc = {
          ...docAlvo,
          deliberacoes: data.deliberacoes || docAlvo.deliberacoes,
          atualizadoEm: data.atualizadoEm || docAlvo.atualizadoEm
        };
        return existe
          ? prev.map(t => (t.chaveTurmaBimestre === docAlvo.chaveTurmaBimestre ? novoItem : t))
          : [...prev, novoItem];
      });
      setCustomTurmasDraft({});
      showFeedback(
        `Conselho Final e turmas para ${anoLetivo + 1} salvos com sucesso (${data.alunosDossieSincronizados ?? 0} dossiês sincronizados)!`,
        'success'
      );
    } catch (err: any) {
      showFeedback(err?.message || 'Erro ao salvar Conselho Final da turma.', 'error');
    } finally {
      inFlightSavesRef.current = Math.max(0, inFlightSavesRef.current - 1);
      setSalvandoLote(false);
      flushReloadSePendente();
    }
  }, [turmaAtualObj, customTurmasDraft, anoLetivo, flushReloadSePendente]);

  // Salvar síntese/observações gerais da turma
  const salvarObservacoesTurma = useCallback(async () => {
    if (isSomenteLeitura || isPerfilSomenteLeitura()) {
      showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
      return;
    }
    if (!turmaAtualObj) return;
    const docAlvo = turmaAtualObj.doc;
    const chave = docAlvo.chaveTurmaBimestre;
    const jaPersistida = persistedKeysRef.current.has(chave);
    inFlightSavesRef.current += 1;
    setSalvandoObsTurma(true);
    try {
      const bodyPayload: Record<string, any> = {
        chaveTurmaBimestre: chave,
        observacoesGeraisTurma: obsTurmaDraft
      };
      if (!jaPersistida) {
        bodyPayload.metadataFallback = docAlvo.metadata;
        bodyPayload.alunosRawFallback = docAlvo.alunosRaw;
      }
      const res = await fetch('/api/conselho-especial/deliberacao', {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify(bodyPayload)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao salvar observação.');
      }
      persistedKeysRef.current.add(chave);
      setTurmasDocs(prev => {
        const existe = prev.some(t => t.chaveTurmaBimestre === chave);
        return existe
          ? prev.map(t => (t.chaveTurmaBimestre === chave ? { ...t, observacoesGeraisTurma: obsTurmaDraft } : t))
          : [...prev, { ...docAlvo, observacoesGeraisTurma: obsTurmaDraft }];
      });
      showFeedback('Síntese geral da turma salva com sucesso.', 'success');
    } catch (err: any) {
      showFeedback(err?.message || 'Erro ao salvar síntese da turma.', 'error');
    } finally {
      inFlightSavesRef.current = Math.max(0, inFlightSavesRef.current - 1);
      setSalvandoObsTurma(false);
      flushReloadSePendente();
    }
  }, [turmaAtualObj, obsTurmaDraft, flushReloadSePendente]);

  // Salvar Ata do Conselho da Turma (para geração de PDF com assinaturas)
  const salvarAtaTurma = useCallback(
    async (ataData: AtaConselhoTurmaData) => {
      if (isSomenteLeitura || isPerfilSomenteLeitura()) {
        showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
        return;
      }
      if (!turmaAtualObj) return;
      const docAlvo = turmaAtualObj.doc;
      const chave = docAlvo.chaveTurmaBimestre;
      const jaPersistida = persistedKeysRef.current.has(chave);
      inFlightSavesRef.current += 1;
      try {
        const bodyPayload: Record<string, any> = {
          chaveTurmaBimestre: chave,
          ataConselho: ataData
        };
        if (!jaPersistida) {
          bodyPayload.metadataFallback = docAlvo.metadata;
          bodyPayload.alunosRawFallback = docAlvo.alunosRaw;
        }
        const res = await fetch('/api/conselho-especial/deliberacao', {
          method: 'PATCH',
          headers: getAuthHeaders(),
          body: JSON.stringify(bodyPayload)
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Erro ao salvar rascunho da Ata.');
        }
        const data = await res.json();
        persistedKeysRef.current.add(chave);
        const ataSalva: AtaConselhoTurmaData = {
          ...ataData,
          atualizadoEm: data.atualizadoEm,
          atualizadoPor: data.atualizadoPor
        };
        setTurmasDocs(prev => {
          const existe = prev.some(t => t.chaveTurmaBimestre === chave);
          return existe
            ? prev.map(t => (t.chaveTurmaBimestre === chave ? { ...t, ataConselho: ataSalva } : t))
            : [...prev, { ...docAlvo, ataConselho: ataSalva }];
        });
        showFeedback('Rascunho da Ata do Conselho salvo.', 'success');
      } finally {
        inFlightSavesRef.current = Math.max(0, inFlightSavesRef.current - 1);
        flushReloadSePendente();
      }
    },
    [turmaAtualObj, flushReloadSePendente]
  );

  // Excluir Mapão de uma turma
  const excluirTurmaConselho = useCallback(async (chave: string) => {
    if (isSomenteLeitura || isPerfilSomenteLeitura()) {
      showFeedback('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
      return;
    }
    try {
      const res = await fetch(`/api/conselho-especial/turma/${encodeURIComponent(chave)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao remover turma.');
      }
      setTurmasDocs(prev => prev.filter(t => t.chaveTurmaBimestre !== chave));
      setConfirmandoExclusao(null);
      showFeedback('Mapão da turma removido deste conselho.', 'info');
    } catch (err: any) {
      showFeedback(err?.message || 'Erro ao excluir turma.', 'error');
    }
  }, []);

  // Lista filtrada e ordenada de estudantes da turma atual
  const alunosExibidos = useMemo(() => {
    if (!turmaAtualObj) return [];
    let list = turmaAtualObj.alunos;

    switch (filtroAtivo) {
      case 'PAUTA':
        list = list.filter(a => a.isAtivo && a.precisaConversaConselho);
        break;
      case 'COM_VERMELHA':
        list = list.filter(a => a.isAtivo && a.comNotaVermelhaBimestre);
        break;
      case 'REPROVANDO_FALTAS':
        list = list.filter(a => a.isAtivo && a.reprovandoPorFaltasGlobal);
        break;
      case 'NOTAS_4_MAIS':
        list = list.filter(a => a.isAtivo && a.criticoNotas4Mais);
        break;
      case 'AEE':
        list = list.filter(a => a.isAtivo && a.isAEE);
        break;
      case 'DISCIPLINAR':
        list = list.filter(a => a.isAtivo && a.possuiOcorrenciaDisciplinar);
        break;
      case 'BUSCA_ATIVA':
        list = list.filter(a => a.isAtivo && (a.possuiBuscaAtiva || a.faltandoBuscaAtivaCritica));
        break;
      case 'ATIVOS':
        list = list.filter(a => a.isAtivo);
        break;
      case 'TRANSFERIDOS':
        list = list.filter(a => !a.isAtivo);
        break;
    }

    if (filtroDisciplinaVermelha !== 'TODAS') {
      list = list.filter(a => a.notasVermelhas.some(n => n.nome === filtroDisciplinaVermelha));
    }

    const q = buscaAluno.trim().toLowerCase();
    if (q) {
      list = list.filter(
        a =>
          a.nome.toLowerCase().includes(q) ||
          String(a.numChamada).includes(q) ||
          (a.tutor && a.tutor.toLowerCase().includes(q)) ||
          a.statusBuscaAtivaLabel.toLowerCase().includes(q) ||
          a.ocorrenciasDisciplinares.some(
            o => o.tipo.toLowerCase().includes(q) || o.descricao.toLowerCase().includes(q)
          ) ||
          a.notasVermelhas.some(n => n.nome.toLowerCase().includes(q) || n.nomeCurto.toLowerCase().includes(q))
      );
    }

    const rankBuscaAtiva = (a: AlunoConselhoClassificado): number => {
      if (a.statusBuscaAtiva === 'CONSELHO_TUTELAR') return 5;
      if (a.faltandoBuscaAtivaCritica) return 4;
      if (a.statusBuscaAtiva === 'AGUARDANDO_RETORNO') return 3;
      if (a.statusBuscaAtiva === 'CONTATO_REALIZADO') return 2;
      if (a.statusBuscaAtiva === 'MONITORANDO') return 1;
      return 0;
    };

    return [...list].sort((a, b) => {
      switch (ordenacao) {
        case 'criticidade':
          return b.scoreGravidade - a.scoreGravidade || (a.freqAnualNum ?? 100) - (b.freqAnualNum ?? 100) || a.numChamada - b.numChamada;
        case 'freq_asc':
          return (a.freqAnualNum ?? 100) - (b.freqAnualNum ?? 100) || b.qtdNotasVermelhas - a.qtdNotasVermelhas;
        case 'vermelhas_desc':
          return b.qtdNotasVermelhas - a.qtdNotasVermelhas || (a.freqAnualNum ?? 100) - (b.freqAnualNum ?? 100);
        case 'disciplinar_desc':
          return (
            b.ocorrenciasGravesCount - a.ocorrenciasGravesCount ||
            b.totalOcorrenciasDisciplinares - a.totalOcorrenciasDisciplinares ||
            b.scoreGravidade - a.scoreGravidade
          );
        case 'busca_ativa':
          return (
            rankBuscaAtiva(b) - rankBuscaAtiva(a) ||
            b.totalBuscaAtiva - a.totalBuscaAtiva ||
            (a.freqAnualNum ?? 100) - (b.freqAnualNum ?? 100)
          );
        case 'chamada':
          return a.numChamada - b.numChamada;
        case 'nome':
          return a.nome.localeCompare(b.nome, 'pt-BR');
      }
    });
  }, [turmaAtualObj, filtroAtivo, filtroDisciplinaVermelha, buscaAluno, ordenacao]);

  // Totais consolidados da escola no bimestre (para Panorama Geral)
  const resumoEscolaBimestre = useMemo(() => {
    return turmasClassificadas.reduce(
      (acc, item) => {
        acc.turmas += 1;
        acc.ativos += item.stats.totalAtivos;
        acc.reprovandoFaltas += item.stats.reprovandoFaltasCount;
        acc.comNotaVermelha += item.stats.comNotaVermelhaBimestreCount;
        acc.criticos4Mais += item.stats.criticosNotas4MaisCount;
        acc.casosAEE += item.stats.casosAEECount;
        acc.casosDisciplinares += item.stats.casosDisciplinaresCount;
        acc.casosBuscaAtiva += item.stats.casosBuscaAtivaCount;
        acc.conselhoTutelar += item.stats.conselhoTutelarCount;
        acc.pautaTotal += item.stats.pautaConselhoCount;
        acc.deliberados += item.stats.deliberadosCount;
        return acc;
      },
      {
        turmas: 0,
        ativos: 0,
        reprovandoFaltas: 0,
        comNotaVermelha: 0,
        criticos4Mais: 0,
        casosAEE: 0,
        casosDisciplinares: 0,
        casosBuscaAtiva: 0,
        conselhoTutelar: 0,
        pautaTotal: 0,
        deliberados: 0
      }
    );
  }, [turmasClassificadas]);

  // Exportar Excel da turma selecionada
  const handleExportarExcelTurma = () => {
    if (!turmaAtualObj) return;
    const isConselhoFinal = turmaAtualObj.doc.metadata.bimestreKey === 'FINAL';
    const rows = turmaAtualObj.alunos
      .filter(a => a.isAtivo)
      .sort((a, b) => b.scoreGravidade - a.scoreGravidade || a.numChamada - b.numChamada)
      .map(a => ({
        'Nº': a.numChamada,
        Estudante: a.nome,
        RA: a.ra || '',
        AEE: a.isAEE ? 'SIM' : 'NÃO',
        'Enquadramento Conselho': PRIORIDADE_LABELS[a.prioridade],
        'Reprovando Faltas (<75%)': a.reprovandoPorFaltasGlobal ? 'SIM' : 'NÃO',
        'Freq. Anual Global': a.freqAnualStr,
        'Faltas Anuais (FTAn)': a.faltasTotalAno,
        'Freq. Bimestre': a.freqBimestreStr,
        'Faltas Bimestre (TF)': a.totalFaltasBimestre,
        'Reposições (AC)': a.totalAusenciasCompensadas,
        'Qtd. Notas Vermelhas': a.qtdNotasVermelhas,
        'Disciplinas Vermelhas': a.notasVermelhas.map(n => `${n.nomeCurto} (${n.mencao})`).join('; '),
        'Média Global': a.mediaGlobalNotas ?? '',
        'Ocorrências Disciplinares': a.totalOcorrenciasDisciplinares,
        'Ocorrências Graves/Conviva': a.ocorrenciasGravesCount,
        'Status Busca Ativa': a.faltandoBuscaAtivaCritica ? 'SEM BUSCA ATIVA (<75%)' : a.statusBuscaAtivaLabel,
        'Registros Busca Ativa': a.totalBuscaAtiva,
        'Última Busca Ativa': a.ultimaBuscaAtivaData || '',
        'Pauta Conselho': a.precisaConversaConselho ? 'SIM' : 'NÃO',
        Deliberação: DELIBERACAO_LABELS[a.deliberacao.status],
        ...(isConselhoFinal
          ? {
              'Resultado Final': RESULTADO_FINAL_LABELS[a.deliberacao.resultadoFinal || 'PENDENTE'],
              [`Turma ${anoLetivo + 1}`]: a.deliberacao.turmaAnoSeguinte || ''
            }
          : {}),
        'Parecer Confidencial': a.deliberacao.parecer || ''
      }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, turmaAtualObj.doc.metadata.turmaNormalizada.slice(0, 30));
    const slug = turmaAtualObj.doc.metadata.turmaNormalizada.replace(/[^A-Z0-9]+/gi, '_');
    XLSX.writeFile(wb, `Conselho_${slug}_${turmaAtualObj.doc.metadata.bimestreKey}_${anoLetivo}.xlsx`);
  };

  const handleExportarPdfTurma = () => {
    if (!turmaAtualObj) return;
    const userNome =
      (typeof window !== 'undefined' && (window as any).obterIdentificacaoUsuarioCompleta?.()?.nome) || '';
    exportarPautaConselhoTurmaPDF(
      turmaAtualObj.doc.metadata,
      turmaAtualObj.alunos,
      obsTurmaDraft || turmaAtualObj.doc.observacoesGeraisTurma,
      userNome
    );
  };

  // Disciplinas que têm ao menos 1 nota vermelha na turma (para o seletor de filtro por disciplina)
  const disciplinasComVermelhaNaTurma = useMemo(() => {
    if (!turmaAtualObj) return [];
    const counts = new Map<string, { nome: string; curto: string; qtd: number }>();
    turmaAtualObj.alunos
      .filter(a => a.isAtivo)
      .forEach(a => {
        a.notasVermelhas.forEach(n => {
          const cur = counts.get(n.nome) || { nome: n.nome, curto: n.nomeCurto, qtd: 0 };
          cur.qtd += 1;
          counts.set(n.nome, cur);
        });
      });
    return Array.from(counts.values()).sort((a, b) => b.qtd - a.qtd);
  }, [turmaAtualObj]);

  const abrirFichaAlunoNaEscola = (ra: string | null) => {
    if (!ra) return;
    if (typeof window !== 'undefined') {
      if (typeof (window as any).navegarEAbrirFichaAluno === 'function') {
        (window as any).navegarEAbrirFichaAluno(ra);
      } else if (typeof (window as any).abrirFichaAluno === 'function') {
        (window as any).abrirFichaAluno(ra);
      }
    }
  };

  return (
    <div className="w-full min-h-screen bg-slate-50 text-slate-900">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* TOP WORKSPACE HEADER */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium flex-wrap">
              <Lock className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              <span>Especial</span>
              <span aria-hidden="true">·</span>
              <span>Acesso restrito: Direção, Vice-Direção e CGPG</span>
              <span aria-hidden="true">·</span>
              <select
                value={anoLetivo}
                onChange={e => setAnoLetivo(Number(e.target.value) || anoVigenteSistema)}
                aria-label="Selecionar ano letivo do Conselho"
                className="px-2 py-0.5 text-xs font-mono font-bold tabular-nums bg-slate-100 border border-slate-200 rounded text-slate-800 cursor-pointer focus:outline-none"
              >
                {Array.from(new Set([anoVigenteSistema - 1, anoVigenteSistema, anoVigenteSistema + 1]))
                  .filter(y => y >= 2026)
                  .sort((a, b) => a - b)
                  .map(y => (
                    <option key={y} value={y}>
                      {y}{y === anoVigenteSistema ? ' (Vigente)' : ''}
                    </option>
                  ))}
              </select>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Conselho de Bimestre — Análise Oficial do Mapão
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Seletor de Bimestre */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {BIMESTRES_OPCOES.map(b => {
                const qtd = contagemPorBimestre[b.key] || 0;
                const active = bimestreAtivo === b.key;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setBimestreAtivo(b.key)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{b.label}</span>
                    {qtd > 0 && (
                      <span className="font-mono tabular-nums text-[11px] text-slate-500">
                        ({qtd})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {turmaAtualObj && modoVisao === 'TURMA' && (
              <>
                <button
                  type="button"
                  onClick={() => setSubAbaTurma('ATA')}
                  className={`px-3.5 py-2 text-xs font-semibold border rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    subAbaTurma === 'ATA'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5" />
                  <span>Ata PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportarPdfTurma}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Pauta PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportarExcelTurma}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>
              </>
            )}

            {!isSomenteLeitura && (
              <button
                type="button"
                disabled={processandoUpload}
                onClick={() => {
                  const painelJaVisivel = mostrarPainelUpload || (!carregando && turmasDoBimestre.length === 0);
                  if (painelJaVisivel) {
                    fileInputRef.current?.click();
                  } else {
                    setMostrarPainelUpload(true);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Subir Mapões (Juntos)</span>
              </button>
            )}
          </div>
        </div>

        {/* INPUT DE ARQUIVO OCULTO */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.xlsx,.xls"
          multiple
          className="hidden"
          onChange={e => {
            if (e.target.files && e.target.files.length > 0) {
              processarArquivosMapao(e.target.files);
            }
          }}
        />

        {/* ÁREA DE UPLOAD (EXPANSÍVEL OU PADRÃO QUANDO NÃO HÁ TURMAS NO BIMESTRE) */}
        {!isSomenteLeitura && (mostrarPainelUpload || (!carregando && turmasDoBimestre.length === 0)) && (
          <div
            onDragOver={e => {
              e.preventDefault();
              setDragAtivo(true);
            }}
            onDragLeave={() => setDragAtivo(false)}
            onDrop={e => {
              e.preventDefault();
              setDragAtivo(false);
              if (e.dataTransfer.files?.length) {
                processarArquivosMapao(e.dataTransfer.files);
              }
            }}
            className={`bg-white border rounded-xl p-6 transition-colors ${
              dragAtivo ? 'border-slate-900 bg-slate-50' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div className="space-y-1.5 max-w-2xl">
                <h2 className="text-base font-bold text-slate-900">
                  Subir Mapões Juntos da SED (PDF ou Excel — Todas as Turmas)
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Selecione ou arraste todos os arquivos do Mapão ("Registro e Controle do Rendimento Escolar") de uma só vez.
                  {bimestreAtivo === 'FINAL'
                    ? ' No Conselho Final (5º Conceito), a lista de alunos e todas as faltas/frequências vêm automaticamente do 4º Bimestre — apenas a nota final é puxada do último mapão.'
                    : ' No Conselho de Bimestre, a pauta separa apenas estudantes com nota vermelha no bimestre ou estourados em faltas no mapão global (ano todo < 75%).'}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-500">
                  <span>Envio conjunto em lotes automáticos (todas as turmas)</span>
                  <span aria-hidden="true">·</span>
                  <span>Preserva pareceres já registrados ao reenviar</span>
                  <span aria-hidden="true">·</span>
                  <span>Separa automaticamente alunos Transferidos</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={processandoUpload}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  {processandoUpload ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{processandoUpload ? progressoUpload || 'Processando...' : 'Selecionar Todos os Mapões'}</span>
                </button>

                {bimestreAtivo === 'FINAL' &&
                  turmasDoBimestre.length === 0 &&
                  turmasBaseUltimoBimestre.turmas.length > 0 && (
                    <button
                      type="button"
                      disabled={processandoUpload}
                      onClick={iniciarConselhoFinalDeBase}
                      className="px-4 py-2.5 text-sm font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                    >
                      <Award className="w-4 h-4 text-indigo-700" />
                      <span>
                        Usar Base Real do {turmasBaseUltimoBimestre.bimKey} ({turmasBaseUltimoBimestre.turmas.length} turmas)
                      </span>
                    </button>
                  )}

                {turmasDoBimestre.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMostrarPainelUpload(false)}
                    className="p-2.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    title="Fechar painel de envio"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ESTADO DE ERRO DE CARGA */}
        {erroCarga && (
          <div className="bg-white border border-rose-200 rounded-xl p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-sm text-rose-700 font-medium">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <span>{erroCarga}</span>
            </div>
            <button
              type="button"
              onClick={() => carregarTurmasConselho(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {/* LOADING SKELETON */}
        {carregando && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="h-5 w-64 bg-slate-200 rounded animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map(n => (
                <div key={n} className="h-24 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
            <div className="h-64 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        )}

        {/* BARRA DE SELEÇÃO DE TURMA + PANORAMA GERAL */}
        {!carregando && turmasClassificadas.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <Layers className="w-4 h-4 text-slate-500" />
                <span>
                  Turmas carregadas no {BIMESTRES_OPCOES.find(b => b.key === bimestreAtivo)?.label} ({turmasClassificadas.length})
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums text-rose-700">
                  {resumoEscolaBimestre.reprovandoFaltas} estourados faltas (&lt;75%)
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                {bimestreAtivo === 'FINAL' ? (
                  <span className="font-mono tabular-nums text-orange-700">
                    {resumoEscolaBimestre.criticos4Mais} com 4+ vermelhas
                  </span>
                ) : (
                  <span className="font-mono tabular-nums text-orange-700">
                    {resumoEscolaBimestre.comNotaVermelha} com nota vermelha
                  </span>
                )}
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums text-slate-900 font-bold">
                  {resumoEscolaBimestre.pautaTotal} em pauta
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setModoVisao('TURMA')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    modoVisao === 'TURMA' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tela por Turma
                </button>
                <button
                  type="button"
                  onClick={() => setModoVisao('PANORAMA')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    modoVisao === 'PANORAMA' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Panorama Consolidado ({turmasClassificadas.length})
                </button>
              </div>
            </div>

            {modoVisao === 'TURMA' && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {turmasClassificadas.map(({ doc, stats }) => {
                  const selected = turmaAtualObj?.doc.chaveTurmaBimestre === doc.chaveTurmaBimestre;
                  const temCritico = stats.pautaConselhoCount > 0;
                  return (
                    <button
                      key={doc.chaveTurmaBimestre}
                      type="button"
                      onClick={() => setChaveTurmaSelecionada(doc.chaveTurmaBimestre)}
                      className={`px-3.5 py-2.5 rounded-lg border text-left transition-colors shrink-0 cursor-pointer min-w-[175px] ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold whitespace-nowrap">{doc.metadata.turmaNormalizada}</span>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            selected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {stats.totalAtivos} ativos
                        </span>
                      </div>
                      <div
                        className={`text-[11px] font-mono tabular-nums mt-1 flex items-center gap-1.5 ${
                          selected ? 'text-slate-300' : temCritico ? 'text-rose-700 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        <span>{stats.reprovandoFaltasCount} falt.</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {bimestreAtivo === 'FINAL'
                            ? `${stats.criticosNotas4MaisCount} 4+v`
                            : `${stats.comNotaVermelhaBimestreCount} verm.`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{stats.pautaConselhoCount} pauta</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* MODO 1: PANORAMA CONSOLIDADO DE TODAS AS TURMAS DO BIMESTRE */}
        {/* ============================================================ */}
        {!carregando && modoVisao === 'PANORAMA' && turmasClassificadas.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Panorama Geral da Escola — {BIMESTRES_OPCOES.find(b => b.key === bimestreAtivo)?.label} ({anoLetivo})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {bimestreAtivo === 'FINAL'
                    ? 'Conselho Final (Retenção ou Aprovação): apenas estudantes com 4+ notas vermelhas ou <75% de presença anual.'
                    : 'Conselho de Classe: apenas estudantes com nota vermelha no bimestre ou <75% de presença global anual.'}
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600">
                {resumoEscolaBimestre.deliberados} / {resumoEscolaBimestre.pautaTotal} casos deliberados
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Turma</th>
                    <th className="py-3 px-3 text-right">Ativos</th>
                    <th className="py-3 px-3 text-right">Faltas (&lt;75% Anual)</th>
                    <th className="py-3 px-3 text-right">
                      {bimestreAtivo === 'FINAL' ? '4+ Notas Vermelhas' : 'Com Nota Vermelha'}
                    </th>
                    <th className="py-3 px-3 text-right">4+ Vermelhas</th>
                    <th className="py-3 px-3 text-right">Pauta Conselho</th>
                    <th className="py-3 px-3 text-right">Freq. Anual Média</th>
                    <th className="py-3 px-3 text-right">Média Notas</th>
                    <th className="py-3 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {turmasClassificadas.map(({ doc, stats }) => (
                    <tr
                      key={doc.chaveTurmaBimestre}
                      onClick={() => {
                        setChaveTurmaSelecionada(doc.chaveTurmaBimestre);
                        setModoVisao('TURMA');
                      }}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{doc.metadata.turmaNormalizada}</div>
                        <div className="text-xs text-slate-500">
                          {doc.metadata.tipoFechamento} · {doc.metadata.totalAulasDadas || '—'} aulas dadas
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {stats.totalAtivos}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className={stats.reprovandoFaltasCount > 0 ? 'font-bold text-rose-700' : 'text-slate-400'}>
                          {stats.reprovandoFaltasCount}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            (bimestreAtivo === 'FINAL'
                              ? stats.criticosNotas4MaisCount
                              : stats.comNotaVermelhaBimestreCount) > 0
                              ? 'font-bold text-orange-700'
                              : 'text-slate-400'
                          }
                        >
                          {bimestreAtivo === 'FINAL'
                            ? stats.criticosNotas4MaisCount
                            : stats.comNotaVermelhaBimestreCount}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className={stats.criticosNotas4MaisCount > 0 ? 'font-bold text-orange-700' : 'text-slate-400'}>
                          {stats.criticosNotas4MaisCount}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {stats.pautaConselhoCount}
                        <span className="text-xs font-normal text-slate-500 ml-1">
                          ({stats.deliberadosCount} ok)
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {stats.mediaFreqAnual !== null ? `${stats.mediaFreqAnual}%` : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {stats.mediaNotasTurma !== null ? stats.mediaNotasTurma.toFixed(1) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                          Abrir <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* MODO 2: TELA POR TURMA (DETALHAMENTO COMPLETO DO CONSELHO)  */}
        {/* ============================================================ */}
        {!carregando && modoVisao === 'TURMA' && turmaAtualObj && (
          <div className="space-y-5">
            {/* CABEÇALHO CONTEXTUAL DA TURMA */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-1">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2.5">
                  <span>{turmaAtualObj.doc.metadata.turmaNormalizada}</span>
                  <span className="text-sm font-medium text-slate-500">
                    {turmaAtualObj.doc.metadata.tipoFechamento}
                  </span>
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-0.5">
                  <span>{turmaAtualObj.doc.metadata.turmaOriginal}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {turmaAtualObj.stats.totalAtivos} ativos / {turmaAtualObj.stats.totalTransferidos} transferidos
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {turmaAtualObj.doc.metadata.totalAulasDadas || '—'} aulas dadas no bimestre
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {turmaAtualObj.stats.totalAC} ausências compensadas (AC)
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Freq. média global: {turmaAtualObj.stats.mediaFreqAnual ?? '—'}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-600 font-medium">
                    {turmaAtualObj.doc.origemDados === 'BOLETIM_SISTEMA'
                      ? 'Dados sincronizados dos Boletins do Sistema'
                      : 'Mapão Oficial Importado'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!isSomenteLeitura && turmaAtualObj.doc.origemDados !== 'BOLETIM_SISTEMA' && (
                  confirmandoExclusao === turmaAtualObj.doc.chaveTurmaBimestre ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-rose-700 font-semibold">Excluir este Mapão?</span>
                      <button
                        type="button"
                        onClick={() => excluirTurmaConselho(turmaAtualObj.doc.chaveTurmaBimestre)}
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-md cursor-pointer"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmandoExclusao(null)}
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-md cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmandoExclusao(turmaAtualObj.doc.chaveTurmaBimestre)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remover Mapão</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {/* SUB-ABAS DA TURMA: TRIAGEM DO MAPÃO | RESULTADO FINAL (APENAS NO FINAL) | ATA OFICIAL (PDF) */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSubAbaTurma('TRIAGEM')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                    subAbaTurma === 'TRIAGEM'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>1. Análise e Triagem do Mapão</span>
                </button>
                {bimestreAtivo === 'FINAL' && (
                  <button
                    type="button"
                    onClick={() => setSubAbaTurma('RESULTADO_FINAL')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      subAbaTurma === 'RESULTADO_FINAL'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>2. Resultado Final e Turma {anoLetivo + 1}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubAbaTurma('ATA')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                    subAbaTurma === 'ATA'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5" />
                  <span>
                    {bimestreAtivo === 'FINAL' ? '3.' : '2.'} Ata Oficial do Conselho e Assinaturas (PDF)
                  </span>
                </button>
              </div>

              {bimestreAtivo === 'FINAL' &&
                (turmaAtualObj.stats.aprovadosCount +
                  turmaAtualObj.stats.aprovadosConselhoCount +
                  turmaAtualObj.stats.reprovadosCount) > 0 && (
                  <div className="text-xs font-mono tabular-nums text-slate-600 px-2">
                    Final:{' '}
                    <span className="font-bold text-emerald-700">
                      {turmaAtualObj.stats.aprovadosCount + turmaAtualObj.stats.aprovadosConselhoCount} aprov.
                    </span>
                    {' · '}
                    <span className="font-bold text-rose-700">{turmaAtualObj.stats.reprovadosCount} reprov.</span>
                    {' · '}
                    <span>{turmaAtualObj.stats.pendentesFinalCount} pendentes</span>
                  </div>
                )}
            </div>

            {/* CONTEÚDO SUB-ABA: ATA OFICIAL DO CONSELHO E ASSINATURAS */}
            {subAbaTurma === 'ATA' && (
              <ConselhoAtaEditor
                chaveTurmaBimestre={turmaAtualObj.doc.chaveTurmaBimestre}
                metadata={turmaAtualObj.doc.metadata}
                alunos={turmaAtualObj.alunos}
                ataInicial={turmaAtualObj.doc.ataConselho}
                observacoesGeraisTurma={obsTurmaDraft || turmaAtualObj.doc.observacoesGeraisTurma}
                onSalvarAta={salvarAtaTurma}
              />
            )}

            {/* CONTEÚDO SUB-ABA 2 (EXCLUSIVA DO CONSELHO FINAL): APROVADO / REPROVADO E TURMA DO ANO SEGUINTE */}
            {bimestreAtivo === 'FINAL' && subAbaTurma === 'RESULTADO_FINAL' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900">
                      Conselho Final (5º Conceito) — Retenção ou Aprovação e Turma {anoLetivo + 1}
                    </h3>
                    <p className="text-xs text-slate-600">
                      Lista de alunos e faltas/frequências vêm do <strong>4º Bimestre</strong>; somente as <strong>notas finais</strong> vêm do último mapão.
                      {' '}A pauta destaca quem tem 4+ notas vermelhas ou menos de 75% de presença anual.
                    </p>
                    <p className="text-[11px] font-medium pt-0.5 text-slate-500">
                      {turmaAtualObj.doc.metadata.possuiNotasMapaoFinal ? (
                        <span className="text-emerald-700">
                          Notas finais carregadas do último mapão ({turmaAtualObj.doc.metadata.totalAlunosComNotaFinal || 0} estudantes com nota final sobre a lista e faltas do 4ºB).
                        </span>
                      ) : (
                        <span className="text-amber-700">
                          Lista de alunos e faltas já carregadas do 4º Bimestre — envie o Mapão Final (5º Conceito) no botão &quot;Subir Mapões&quot; para preencher as notas finais.
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isSomenteLeitura && (
                      <>
                        <button
                          type="button"
                          disabled={salvandoLote}
                          onClick={() => salvarDeliberacoesLote('PREENCHER_INTELIGENTE')}
                          className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Sugerir pelos Critérios do Mapão</span>
                        </button>
                        <button
                          type="button"
                          disabled={salvandoLote}
                          onClick={() => salvarDeliberacoesLote('APROVAR_REGULARES')}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Aprovar Regulares (&lt;4 verm. e &ge;75%)</span>
                        </button>
                        <button
                          type="button"
                          disabled={salvandoLote}
                          onClick={salvarConselhoFinalCompletoTurma}
                          className="px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
                        >
                          {salvandoLote ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>{salvandoLote ? 'Salvando...' : `Salvar Resultado Final e Turmas ${anoLetivo + 1}`}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setSubAbaTurma('ATA')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ScrollText className="w-3.5 h-3.5" />
                      <span>Ir para Ata PDF</span>
                    </button>
                  </div>
                </div>

                {/* Alternador de Foco no Conselho Final: Apenas Casos de Retenção/Aprovação vs Todos da Turma */}
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setFiltroFinalModo('PAUTA_RETENCAO')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        filtroFinalModo === 'PAUTA_RETENCAO'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>Em Discussão: Retenção ou Aprovação (4+ verm. ou &lt;75%)</span>
                      <span className="font-mono tabular-nums text-[11px] text-rose-700 font-bold">
                        {turmaAtualObj.stats.pautaConselhoCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltroFinalModo('TODOS')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        filtroFinalModo === 'TODOS'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>Todos da Turma e Enturmação {anoLetivo + 1}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500">
                        {turmaAtualObj.alunos.length}
                      </span>
                    </button>
                  </div>
                  <span className="text-xs text-slate-500">
                    Regulares: &lt; 4 vermelhas e &ge; 75% de presença anual
                  </span>
                </div>

                {/* Resumo Quantitativo do Conselho Final + Mapa de Destinos */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="text-xs font-semibold text-emerald-700">Aprovados / Promovidos</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                      {turmaAtualObj.stats.aprovadosCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="text-xs font-semibold text-indigo-700">Aprovados pelo Conselho</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                      {turmaAtualObj.stats.aprovadosConselhoCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="text-xs font-semibold text-rose-700">Reprovados (Retidos)</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                      {turmaAtualObj.stats.reprovadosCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="text-xs font-semibold text-slate-600">A Definir / Pendentes</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                      {turmaAtualObj.stats.pendentesFinalCount}
                    </div>
                  </div>
                </div>

                {Object.keys(turmaAtualObj.stats.destinoTurmasMap).length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="font-bold text-slate-700">Enturmação {anoLetivo + 1}:</span>
                    {Object.entries(turmaAtualObj.stats.destinoTurmasMap)
                      .sort((a, b) => b[1] - a[1])
                      .map(([destino, qtd]) => (
                        <span key={destino} className="font-mono tabular-nums text-slate-800">
                          <span className="font-semibold">{destino}</span>: {qtd}
                        </span>
                      ))}
                  </div>
                )}

                {/* Tabela de Fechamento Final (Todos os estudantes em ordem de chamada) */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-3 w-11 text-center">Nº</th>
                          <th className="py-2.5 px-3 min-w-[220px]">Estudante</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Freq. Anual</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Média</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">Verm.</th>
                          <th className="py-2.5 px-3 min-w-[215px]">Resultado Final</th>
                          <th className="py-2.5 px-3 min-w-[215px]">Turma em {anoLetivo + 1}</th>
                          <th className="py-2.5 px-3 text-right w-20">Detalhe</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {(() => {
                          const listaFinalExibida = [...turmaAtualObj.alunos]
                            .filter(a => (filtroFinalModo === 'PAUTA_RETENCAO' ? a.isAtivo && a.precisaConversaConselho : true))
                            .sort((a, b) =>
                              filtroFinalModo === 'PAUTA_RETENCAO'
                                ? b.scoreGravidade - a.scoreGravidade || a.numChamada - b.numChamada
                                : a.numChamada - b.numChamada
                            );

                          if (listaFinalExibida.length === 0) {
                            return (
                              <tr>
                                <td colSpan={8} className="p-8 text-center space-y-2">
                                  <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                                  <div className="text-sm font-bold text-slate-900">
                                    Nenhum estudante com 4+ notas vermelhas ou menos de 75% de presença anual nesta turma.
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setFiltroFinalModo('TODOS')}
                                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                                  >
                                    Exibir todos os estudantes para enturmação
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          return listaFinalExibida.map(aluno => {
                            const resFinal = aluno.isAtivo
                              ? aluno.deliberacao.resultadoFinal || 'PENDENTE'
                              : 'TRANSFERIDO_BAIXA';
                            const sugestaoObj = sugerirTurmasAnoSeguinte(
                              turmaAtualObj.doc.metadata.turmaNormalizada,
                              resFinal
                            );
                            const valorTurmaSeg = aluno.isAtivo
                              ? aluno.deliberacao.turmaAnoSeguinte || ''
                              : 'Transferido / Baixa';
                            const isCustomInput =
                              Boolean(outraTurmaAluno[aluno.chaveAluno]) ||
                              (valorTurmaSeg !== '' && !sugestaoObj.opcoes.includes(valorTurmaSeg));

                            const rowTint = !aluno.isAtivo
                              ? 'bg-slate-50/70 text-slate-400'
                              : resFinal === 'REPROVADO_AMBOS' ||
                                resFinal === 'REPROVADO_FALTA' ||
                                resFinal === 'REPROVADO_NOTA'
                              ? 'bg-rose-50/50'
                              : resFinal === 'APROVADO' || resFinal === 'APROVADO_CONSELHO'
                              ? 'bg-emerald-50/35'
                              : aluno.precisaConversaConselho
                              ? 'bg-amber-50/35'
                              : 'bg-white';

                            return (
                              <tr key={aluno.chaveAluno} className={`${rowTint} transition-colors`}>
                                <td className="py-2.5 px-3 text-center font-mono tabular-nums text-xs font-semibold text-slate-500">
                                  {aluno.numChamada}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-900 leading-snug">{aluno.nome}</div>
                                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    {aluno.isAEE && (
                                      <span className="font-bold text-indigo-700 inline-flex items-center gap-1">
                                        <Accessibility className="w-3 h-3" />
                                        AEE
                                      </span>
                                    )}
                                    {aluno.isAtivo && aluno.possuiOcorrenciaDisciplinar && (
                                      <span className="font-semibold text-purple-700">
                                        {aluno.totalOcorrenciasDisciplinares} ocorr.
                                        {aluno.ocorrenciasGravesCount > 0 ? ` (${aluno.ocorrenciasGravesCount}g)` : ''}
                                      </span>
                                    )}
                                    {aluno.isAtivo && aluno.possuiBuscaAtiva && (
                                      <span
                                        className={`font-semibold ${
                                          aluno.statusBuscaAtiva === 'CONSELHO_TUTELAR'
                                            ? 'text-rose-700'
                                            : aluno.statusBuscaAtiva === 'AGUARDANDO_RETORNO'
                                            ? 'text-amber-700'
                                            : 'text-teal-700'
                                        }`}
                                      >
                                        BA: {aluno.statusBuscaAtivaLabel}
                                      </span>
                                    )}
                                    {aluno.isAtivo && aluno.faltandoBuscaAtivaCritica && (
                                      <span className="font-semibold text-rose-700">Sem Busca Ativa</span>
                                    )}
                                    {!aluno.isAtivo && <span>{aluno.situacao}</span>}
                                    {aluno.isAtivo && aluno.precisaConversaConselho && (
                                      <span className="text-rose-800 font-semibold">Discussão: Retenção ou Aprovação</span>
                                    )}
                                    {aluno.boletimHistorico.length > 0 && (
                                      <span className="font-mono">
                                        {aluno.boletimHistorico.length} bim. no boletim
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right font-mono tabular-nums text-xs font-bold ${
                                    aluno.reprovandoPorFaltasGlobal ? 'text-rose-700' : 'text-slate-800'
                                  }`}
                                >
                                  {aluno.freqAnualStr}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-800">
                                  {aluno.mediaGlobalNotas !== null ? aluno.mediaGlobalNotas.toFixed(1) : '—'}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-center font-mono tabular-nums text-xs font-bold ${
                                    aluno.criticoNotas4Mais
                                      ? 'text-orange-700'
                                      : aluno.qtdNotasVermelhas > 0
                                      ? 'text-rose-700'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {aluno.qtdNotasVermelhas}
                                </td>
                                <td className="py-2.5 px-3">
                                  {aluno.isAtivo ? (
                                    <select
                                      value={resFinal}
                                      disabled={isSomenteLeitura}
                                      onChange={e => {
                                        const novoRes = e.target.value as ResultadoFinalConselho;
                                        const novaSug = sugerirTurmasAnoSeguinte(
                                          turmaAtualObj.doc.metadata.turmaNormalizada,
                                          novoRes
                                        );
                                        salvarDeliberacaoAluno(
                                          turmaAtualObj.doc.chaveTurmaBimestre,
                                          aluno.chaveAluno,
                                          {
                                            resultadoFinal: novoRes,
                                            turmaAnoSeguinte:
                                              novoRes === 'PENDENTE'
                                                ? aluno.deliberacao.turmaAnoSeguinte || ''
                                                : novaSug.sugestaoPrincipal
                                          },
                                          true
                                        );
                                      }}
                                      className={`w-full px-2.5 py-1.5 text-xs font-semibold rounded-md border focus:outline-none ${isSomenteLeitura ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'} ${
                                        resFinal === 'APROVADO' || resFinal === 'APROVADO_CONSELHO'
                                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                          : resFinal === 'REPROVADO_FALTA' ||
                                            resFinal === 'REPROVADO_NOTA' ||
                                            resFinal === 'REPROVADO_AMBOS'
                                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                                          : 'bg-white border-slate-300 text-slate-700'
                                      }`}
                                    >
                                      {(Object.keys(RESULTADO_FINAL_LABELS) as ResultadoFinalConselho[]).map(k => (
                                        <option key={k} value={k}>
                                          {RESULTADO_FINAL_LABELS[k]}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="text-xs font-medium text-slate-500">Transferido / Baixa</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  {aluno.isAtivo ? (
                                    isCustomInput ? (
                                      <div className="flex items-center gap-1">
                                        <input
                                          type="text"
                                          disabled={isSomenteLeitura}
                                          value={customTurmasDraft[aluno.chaveAluno] ?? valorTurmaSeg}
                                          placeholder={sugestaoObj.sugestaoPrincipal}
                                          onChange={e =>
                                            setCustomTurmasDraft(prev => ({
                                              ...prev,
                                              [aluno.chaveAluno]: e.target.value.toUpperCase()
                                            }))
                                          }
                                          onBlur={e => {
                                            if (isSomenteLeitura) return;
                                            const valFinal = e.target.value.trim().toUpperCase();
                                            setCustomTurmasDraft(prev => {
                                              const next = { ...prev };
                                              delete next[aluno.chaveAluno];
                                              return next;
                                            });
                                            salvarDeliberacaoAluno(
                                              turmaAtualObj.doc.chaveTurmaBimestre,
                                              aluno.chaveAluno,
                                              { turmaAnoSeguinte: valFinal },
                                              true
                                            );
                                          }}
                                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 disabled:opacity-75 disabled:cursor-not-allowed"
                                        />
                                        {!isSomenteLeitura && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOutraTurmaAluno(prev => ({ ...prev, [aluno.chaveAluno]: false }));
                                              setCustomTurmasDraft(prev => {
                                                const next = { ...prev };
                                                delete next[aluno.chaveAluno];
                                                return next;
                                              });
                                            }}
                                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                            title="Voltar para lista sugerida"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    ) : (
                                      <select
                                        value={valorTurmaSeg}
                                        disabled={isSomenteLeitura}
                                        onChange={e => {
                                          const val = e.target.value;
                                          if (val === '__OUTRA__') {
                                            setOutraTurmaAluno(prev => ({ ...prev, [aluno.chaveAluno]: true }));
                                            setCustomTurmasDraft(prev => ({
                                              ...prev,
                                              [aluno.chaveAluno]: valorTurmaSeg
                                            }));
                                            return;
                                          }
                                          salvarDeliberacaoAluno(
                                            turmaAtualObj.doc.chaveTurmaBimestre,
                                            aluno.chaveAluno,
                                            { turmaAnoSeguinte: val },
                                            true
                                          );
                                        }}
                                        className={`w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none ${isSomenteLeitura ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                                      >
                                        <option value="">Selecionar turma {anoLetivo + 1}...</option>
                                        {sugestaoObj.opcoes.map(op => (
                                          <option key={op} value={op}>
                                            {op === sugestaoObj.sugestaoPrincipal ? `${op} (Sugerida)` : op}
                                          </option>
                                        ))}
                                        <option value="__OUTRA__">Digitar outra turma...</option>
                                      </select>
                                    )
                                  ) : (
                                    <span className="text-xs text-slate-400">Transferido</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setAlunoDetalheChave(aluno.chaveAluno)}
                                    className="px-2 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded-md inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Ver</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-600">
                      Os destinos salvos aqui serão usados pela <strong>Virada de Ano Letivo</strong> (Configurações → Ferramenta B) e gravados no Dossiê.
                    </span>
                    {!isSomenteLeitura && (
                      <button
                        type="button"
                        disabled={salvandoLote}
                        onClick={salvarConselhoFinalCompletoTurma}
                        className="px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {salvandoLote ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        <span>{salvandoLote ? 'Salvando...' : `Salvar Conselho Final e Turmas ${anoLetivo + 1}`}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* CONTEÚDO SUB-ABA 1: ANÁLISE E TRIAGEM DO MAPÃO */}
            {subAbaTurma === 'TRIAGEM' && (
              <>
            {/* 6 INDICADORES PRINCIPAIS DA TURMA (CLICÁVEIS PARA FILTRAR) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {/* KPI 1: ESTOURADO EM FALTAS GLOBAL ANUAL (< 75%) */}
              <button
                type="button"
                onClick={() => setFiltroAtivo('REPROVANDO_FALTAS')}
                className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                  filtroAtivo === 'REPROVANDO_FALTAS'
                    ? 'border-rose-600 ring-1 ring-rose-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
                  <span>Faltas (&lt;75% Anual)</span>
                  <CalendarClock className="w-4 h-4 shrink-0" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {turmaAtualObj.stats.reprovandoFaltasCount}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    de {turmaAtualObj.stats.totalAtivos}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Estourado no mapão global (ano todo)
                </p>
              </button>

              {/* KPI 2: NOTA VERMELHA NO BIMESTRE (1+) OU 4+ NO FINAL */}
              {bimestreAtivo !== 'FINAL' ? (
                <button
                  type="button"
                  onClick={() => setFiltroAtivo('COM_VERMELHA')}
                  className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                    filtroAtivo === 'COM_VERMELHA'
                      ? 'border-orange-600 ring-1 ring-orange-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-orange-700">
                    <span>Nota Vermelha (1+)</span>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {turmaAtualObj.stats.comNotaVermelhaBimestreCount}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                      ({turmaAtualObj.stats.criticosNotas4MaisCount} c/ 4+)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    1 ou mais notas &lt; 5,0 no bimestre
                  </p>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFiltroAtivo('NOTAS_4_MAIS')}
                  className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                    filtroAtivo === 'NOTAS_4_MAIS'
                      ? 'border-orange-600 ring-1 ring-orange-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-orange-700">
                    <span>4+ Vermelhas</span>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {turmaAtualObj.stats.criticosNotas4MaisCount}
                    </span>
                    {turmaAtualObj.stats.duplosCriticosCount > 0 && (
                      <span className="text-[11px] font-semibold text-rose-700 font-mono tabular-nums">
                        ({turmaAtualObj.stats.duplosCriticosCount} duplo)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Retenção/aprovação (4+ notas &lt; 5,0)
                  </p>
                </button>
              )}

              {/* KPI 3: FOCO AEE (INFORMATIVO) */}
              <button
                type="button"
                onClick={() => setFiltroAtivo('AEE')}
                className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                  filtroAtivo === 'AEE'
                    ? 'border-indigo-600 ring-1 ring-indigo-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
                  <span>AEE (Apoio)</span>
                  <Accessibility className="w-4 h-4 shrink-0" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {turmaAtualObj.stats.casosAEECount}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    informativo
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Educação Especial na turma
                </p>
              </button>

              {/* KPI 4: QUESTÕES DISCIPLINARES (INFORMATIVO) */}
              <button
                type="button"
                onClick={() => setFiltroAtivo('DISCIPLINAR')}
                className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                  filtroAtivo === 'DISCIPLINAR'
                    ? 'border-purple-600 ring-1 ring-purple-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-purple-700">
                  <span>Disciplinar</span>
                  <Scale className="w-4 h-4 shrink-0" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {turmaAtualObj.stats.casosDisciplinaresCount}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {turmaAtualObj.stats.totalOcorrenciasDisciplinaresTurma} ocorr.
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  {turmaAtualObj.stats.ocorrenciasGravesTurma > 0
                    ? `${turmaAtualObj.stats.ocorrenciasGravesTurma} grave/Conviva no ano`
                    : 'Histórico informativo do ano'}
                </p>
              </button>

              {/* KPI 5: BUSCA ATIVA (INFORMATIVO) */}
              <button
                type="button"
                onClick={() => setFiltroAtivo('BUSCA_ATIVA')}
                className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                  filtroAtivo === 'BUSCA_ATIVA'
                    ? 'border-teal-600 ring-1 ring-teal-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-teal-700">
                  <span>Busca Ativa</span>
                  <PhoneCall className="w-4 h-4 shrink-0" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {turmaAtualObj.stats.casosBuscaAtivaCount}
                  </span>
                  {turmaAtualObj.stats.conselhoTutelarCount > 0 ? (
                    <span className="text-[11px] font-semibold text-rose-700 font-mono tabular-nums">
                      {turmaAtualObj.stats.conselhoTutelarCount} C. Tutelar
                    </span>
                  ) : turmaAtualObj.stats.reprovandoFaltasSemBuscaAtivaCount > 0 ? (
                    <span className="text-[11px] font-semibold text-rose-700 font-mono tabular-nums">
                      {turmaAtualObj.stats.reprovandoFaltasSemBuscaAtivaCount} sem BA
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {turmaAtualObj.stats.buscaAtivaSemRetornoOuCTCount} pend.
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Contatos, retorno e C. Tutelar
                </p>
              </button>

              {/* KPI 6: PAUTA DO CONSELHO */}
              <button
                type="button"
                onClick={() => setFiltroAtivo('PAUTA')}
                className={`text-left bg-white border rounded-xl p-3.5 transition-colors cursor-pointer ${
                  filtroAtivo === 'PAUTA'
                    ? 'border-slate-900 ring-1 ring-slate-900'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>{bimestreAtivo === 'FINAL' ? 'Retenção / Aprovação' : 'Pauta Conselho'}</span>
                  <Users className="w-4 h-4 shrink-0" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {turmaAtualObj.stats.pautaConselhoCount}
                  </span>
                  <span className="text-[11px] text-emerald-700 font-semibold font-mono tabular-nums">
                    {turmaAtualObj.stats.deliberadosCount} ok
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  {bimestreAtivo === 'FINAL'
                    ? '4+ vermelhas ou <75% anual'
                    : 'Nota vermelha ou <75% anual'}
                </p>
              </button>
            </div>

            {/* BARRA DE CONTROLES: SEGMENTAÇÃO + BUSCA + FILTRO DISCIPLINA + ORDENAÇÃO */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
                {/* Filtros Segmentados Interativos */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                  {(
                    [
                      {
                        key: 'PAUTA',
                        label: bimestreAtivo === 'FINAL' ? 'Retenção / Aprovação' : 'Pauta do Conselho',
                        count: turmaAtualObj.stats.pautaConselhoCount
                      },
                      ...(bimestreAtivo !== 'FINAL'
                        ? [
                            {
                              key: 'COM_VERMELHA' as FiltroConselho,
                              label: 'Nota Vermelha (1+)',
                              count: turmaAtualObj.stats.comNotaVermelhaBimestreCount
                            }
                          ]
                        : []),
                      { key: 'REPROVANDO_FALTAS', label: 'Faltas (<75% Anual)', count: turmaAtualObj.stats.reprovandoFaltasCount },
                      { key: 'NOTAS_4_MAIS', label: '4+ Vermelhas', count: turmaAtualObj.stats.criticosNotas4MaisCount },
                      { key: 'AEE', label: 'AEE', count: turmaAtualObj.stats.casosAEECount },
                      { key: 'DISCIPLINAR', label: 'Disciplinar', count: turmaAtualObj.stats.casosDisciplinaresCount },
                      {
                        key: 'BUSCA_ATIVA',
                        label: 'Busca Ativa',
                        count:
                          turmaAtualObj.stats.casosBuscaAtivaCount +
                          turmaAtualObj.stats.reprovandoFaltasSemBuscaAtivaCount
                      },
                      { key: 'ATIVOS', label: 'Todos os Ativos', count: turmaAtualObj.stats.totalAtivos },
                      { key: 'TRANSFERIDOS', label: 'Transferidos', count: turmaAtualObj.stats.totalTransferidos }
                    ] as Array<{ key: FiltroConselho; label: string; count: number }>
                  ).map(tab => {
                    const active = filtroAtivo === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setFiltroAtivo(tab.key)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                          active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Busca, Disciplina e Ordenação */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:w-56 sm:flex-none">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={buscaAluno}
                      onChange={e => setBuscaAluno(e.target.value)}
                      placeholder="Buscar estudante, disciplina, ocorr..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 text-slate-900"
                    />
                  </div>

                  {disciplinasComVermelhaNaTurma.length > 0 && (
                    <select
                      value={filtroDisciplinaVermelha}
                      onChange={e => setFiltroDisciplinaVermelha(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:outline-none focus:border-slate-400 cursor-pointer"
                    >
                      <option value="TODAS">Todas as disciplinas</option>
                      {disciplinasComVermelhaNaTurma.map(d => (
                        <option key={d.nome} value={d.nome}>
                          Vermelha em {d.curto} ({d.qtd})
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={ordenacao}
                    onChange={e => setOrdenacao(e.target.value as OrdenacaoConselho)}
                    className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium focus:outline-none focus:border-slate-400 cursor-pointer"
                  >
                    <option value="criticidade">Ordenar: Maior criticidade</option>
                    <option value="freq_asc">Ordenar: Menor freq. anual</option>
                    <option value="vermelhas_desc">Ordenar: Mais notas vermelhas</option>
                    <option value="disciplinar_desc">Ordenar: Mais ocorr. disciplinares</option>
                    <option value="busca_ativa">Ordenar: Prioridade Busca Ativa</option>
                    <option value="chamada">Ordenar: Nº da chamada</option>
                    <option value="nome">Ordenar: Nome A–Z</option>
                  </select>
                </div>
              </div>

              {/* TABELA PRINCIPAL DE TRIAGEM DO CONSELHO */}
              {alunosExibidos.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Nenhum estudante localizado neste filtro
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {filtroAtivo === 'AEE'
                      ? 'Nenhum estudante desta turma está marcado como AEE na base. Você pode abrir "Todos os Ativos" e sinalizar AEE diretamente no detalhe de qualquer estudante.'
                      : filtroAtivo === 'NOTAS_4_MAIS'
                      ? 'Nenhum estudante ativo desta turma atingiu 4 ou mais notas vermelhas neste Mapão.'
                      : 'Ajuste os filtros acima ou selecione "Todos os Ativos" para visualizar a lista completa da turma.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 px-3 w-11 text-center">Nº</th>
                        <th className="py-2.5 px-3 min-w-[230px]">Estudante</th>
                        <th className="py-2.5 px-3 min-w-[185px]">Enquadramento no Conselho</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Global Anual</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Bimestre / AC</th>
                        <th className="py-2.5 px-3 min-w-[205px]">Notas Vermelhas (&lt; 5,0)</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Média</th>
                        <th className="py-2.5 px-3 min-w-[165px]">Disciplinar / Busca Ativa</th>
                        <th className="py-2.5 px-3 min-w-[195px]">Deliberação</th>
                        <th className="py-2.5 px-3 text-right w-20">Mapão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {alunosExibidos.map(aluno => {
                        const rowBg =
                          aluno.duploCritico || aluno.reprovandoPorFaltasGlobal
                            ? 'bg-rose-50/40 hover:bg-rose-50/80'
                            : aluno.criticoNotas4Mais
                            ? 'bg-orange-50/40 hover:bg-orange-50/80'
                            : aluno.isAEE
                            ? 'bg-indigo-50/35 hover:bg-indigo-50/70'
                            : 'bg-white hover:bg-slate-50';

                        return (
                          <tr key={aluno.chaveAluno} className={`transition-colors ${rowBg}`}>
                            {/* Nº */}
                            <td className="py-3 px-3 text-center font-mono tabular-nums text-xs font-semibold text-slate-500">
                              {aluno.numChamada}
                            </td>

                            {/* ESTUDANTE */}
                            <td className="py-3 px-3">
                              <button
                                type="button"
                                onClick={() => setAlunoDetalheChave(aluno.chaveAluno)}
                                className="text-left group cursor-pointer"
                              >
                                <div className="font-semibold text-slate-900 group-hover:underline leading-snug">
                                  {aluno.nome}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                                  {aluno.isAEE && (
                                    <span className="font-bold text-indigo-700 inline-flex items-center gap-1">
                                      <Accessibility className="w-3 h-3" />
                                      AEE
                                    </span>
                                  )}
                                  {aluno.isAEE && (aluno.tutor || aluno.ra) && <span aria-hidden="true">·</span>}
                                  {aluno.tutor && <span>Tutor: {aluno.tutor}</span>}
                                  {!aluno.tutor && aluno.ra && <span className="font-mono tabular-nums">RA {aluno.ra}</span>}
                                  {aluno.recomposicao && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-slate-600 font-medium">Recomposição</span>
                                    </>
                                  )}
                                  {!aluno.isAtivo && (
                                    <span className="text-slate-500 font-medium">{aluno.situacao}</span>
                                  )}
                                </div>
                              </button>
                            </td>

                            {/* ENQUADRAMENTO SEMÂNTICO (TEXTO + ÍCONE, ZERO PILLS) */}
                            <td className="py-3 px-3">
                              <div className="space-y-0.5">
                                {aluno.duploCritico ? (
                                  <div className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      Crítico Duplo (Faltas &lt;75% + 4+ Verm.)
                                      {bimestreAtivo === 'FINAL' ? ' · Retenção/Aprovação' : ''}
                                    </span>
                                  </div>
                                ) : aluno.reprovandoPorFaltasGlobal ? (
                                  <div className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                                    <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {aluno.perdidoEmFaltasExtremo
                                        ? 'Estourado em Faltas (< 70% anual)'
                                        : 'Estourado em Faltas (< 75% anual)'}
                                    </span>
                                  </div>
                                ) : aluno.criticoNotas4Mais ? (
                                  <div className="text-xs font-bold text-orange-700 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {aluno.qtdNotasVermelhas} notas vermelhas
                                      {bimestreAtivo === 'FINAL' ? ' · Retenção/Aprovação' : ''}
                                    </span>
                                  </div>
                                ) : bimestreAtivo !== 'FINAL' && aluno.comNotaVermelhaBimestre ? (
                                  <div className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {aluno.qtdNotasVermelhas} nota{aluno.qtdNotasVermelhas > 1 ? 's' : ''} vermelha{aluno.qtdNotasVermelhas > 1 ? 's' : ''} no bimestre
                                    </span>
                                  </div>
                                ) : !aluno.isAtivo ? (
                                  <div className="text-xs font-medium text-slate-500">{aluno.situacao}</div>
                                ) : (
                                  <div className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {bimestreAtivo === 'FINAL' ? 'Regular (Sem risco de retenção)' : 'Situação Regular'}
                                    </span>
                                  </div>
                                )}

                                {aluno.reprovandoPorFaltasGlobal && aluno.aulasCompensacaoEstimadas > 0 && (
                                  <div className="text-[11px] text-rose-600 font-mono tabular-nums">
                                    Est. ~{aluno.aulasCompensacaoEstimadas} AC p/ atingir 75%
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* FREQUÊNCIA GLOBAL ANUAL */}
                            <td className="py-3 px-3 text-right font-mono tabular-nums">
                              <div
                                className={`text-sm font-bold ${
                                  aluno.reprovandoPorFaltasGlobal
                                    ? 'text-rose-700'
                                    : aluno.riscoLimiteFaltas
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                                }`}
                              >
                                {aluno.freqAnualStr}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {aluno.faltasTotalAno} faltas/ano
                              </div>
                            </td>

                            {/* BIMESTRE + REPOSIÇÕES (AC) */}
                            <td className="py-3 px-3 text-right font-mono tabular-nums">
                              <div
                                className={`text-xs font-semibold ${
                                  aluno.freqBimestreNum !== null && aluno.freqBimestreNum < 75
                                    ? 'text-rose-700'
                                    : 'text-slate-700'
                                }`}
                              >
                                {aluno.freqBimestreStr} · {aluno.totalFaltasBimestre}F
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {aluno.totalAusenciasCompensadas > 0
                                  ? `${aluno.totalAusenciasCompensadas} AC (repos.)`
                                  : '0 AC'}
                              </div>
                            </td>

                            {/* NOTAS VERMELHAS */}
                            <td className="py-3 px-3">
                              {aluno.qtdNotasVermelhas === 0 ? (
                                <span className="text-xs text-slate-400">Nenhuma</span>
                              ) : (
                                <div className="space-y-0.5">
                                  <div
                                    className={`text-xs font-bold font-mono tabular-nums ${
                                      aluno.criticoNotas4Mais ? 'text-orange-700' : 'text-rose-700'
                                    }`}
                                  >
                                    {aluno.qtdNotasVermelhas}{' '}
                                    {aluno.qtdNotasVermelhas === 1 ? 'disciplina' : 'disciplinas'}
                                  </div>
                                  <div className="text-xs text-slate-700 font-mono tabular-nums leading-snug">
                                    {aluno.notasVermelhas
                                      .slice(0, 4)
                                      .map(n => `${n.nomeCurto} ${n.mencao}`)
                                      .join(' · ')}
                                    {aluno.notasVermelhas.length > 4 &&
                                      ` +${aluno.notasVermelhas.length - 4}`}
                                  </div>
                                </div>
                              )}
                            </td>

                            {/* MÉDIA GLOBAL */}
                            <td className="py-3 px-3 text-right font-mono tabular-nums">
                              <span
                                className={`text-sm font-semibold ${
                                  aluno.mediaGlobalNotas !== null && aluno.mediaGlobalNotas < 5.5
                                    ? 'text-rose-700 font-bold'
                                    : 'text-slate-800'
                                }`}
                              >
                                {aluno.mediaGlobalNotas !== null ? aluno.mediaGlobalNotas.toFixed(1) : '—'}
                              </span>
                            </td>

                            {/* HISTÓRICO DISCIPLINAR E BUSCA ATIVA */}
                            <td className="py-3 px-3">
                              {aluno.isAtivo ? (
                                <div className="space-y-1 text-xs">
                                  {/* Disciplinar */}
                                  {aluno.possuiOcorrenciaDisciplinar ? (
                                    <div
                                      className={`flex items-center gap-1 font-semibold leading-tight ${
                                        aluno.ocorrenciasGravesCount > 0
                                          ? 'text-rose-700'
                                          : aluno.alertaDisciplinar
                                          ? 'text-purple-700'
                                          : 'text-slate-700'
                                      }`}
                                    >
                                      <Scale className="w-3 h-3 shrink-0" />
                                      <span className="font-mono tabular-nums">
                                        {aluno.totalOcorrenciasDisciplinares} ocorr.
                                        {aluno.ocorrenciasGravesCount > 0 ? ` (${aluno.ocorrenciasGravesCount} grave)` : ''}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-slate-400">Sem ocorr. disc.</div>
                                  )}

                                  {/* Busca Ativa */}
                                  {aluno.statusBuscaAtiva === 'CONSELHO_TUTELAR' ? (
                                    <div className="flex items-center gap-1 text-rose-700 font-bold leading-tight">
                                      <PhoneCall className="w-3 h-3 shrink-0" />
                                      <span>Conselho Tutelar ({aluno.totalBuscaAtiva}x)</span>
                                    </div>
                                  ) : aluno.statusBuscaAtiva === 'AGUARDANDO_RETORNO' ? (
                                    <div className="flex items-center gap-1 text-amber-700 font-semibold leading-tight">
                                      <PhoneCall className="w-3 h-3 shrink-0" />
                                      <span>Aguard. Retorno ({aluno.totalBuscaAtiva}x)</span>
                                    </div>
                                  ) : aluno.faltandoBuscaAtivaCritica ? (
                                    <div className="flex items-center gap-1 text-rose-700 font-semibold leading-tight">
                                      <PhoneCall className="w-3 h-3 shrink-0" />
                                      <span>Sem Busca Ativa (&lt;75%)</span>
                                    </div>
                                  ) : aluno.possuiBuscaAtiva ? (
                                    <div className="flex items-center gap-1 text-teal-700 font-medium leading-tight">
                                      <PhoneCall className="w-3 h-3 shrink-0" />
                                      <span>
                                        {aluno.statusBuscaAtivaLabel}
                                        {aluno.totalBuscaAtiva > 0 ? ` (${aluno.totalBuscaAtiva}x)` : ''}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-slate-400">BA: Sem registro</div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>

                            {/* DELIBERAÇÃO INLINE */}
                            <td className="py-3 px-3">
                              {aluno.isAtivo ? (
                                <div className="space-y-1">
                                  <select
                                    value={aluno.deliberacao.status}
                                    disabled={isSomenteLeitura}
                                    onChange={e =>
                                      salvarDeliberacaoAluno(
                                        turmaAtualObj.doc.chaveTurmaBimestre,
                                        aluno.chaveAluno,
                                        { status: e.target.value as StatusDeliberacaoConselho },
                                        true
                                      )
                                    }
                                    className={`w-full px-2 py-1 text-xs rounded-md border font-medium focus:outline-none ${isSomenteLeitura ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'} ${
                                      aluno.deliberacao.status === 'PENDENTE'
                                        ? 'bg-white border-slate-200 text-slate-600'
                                        : aluno.deliberacao.status === 'RETENCAO_PREVISTA'
                                        ? 'bg-rose-50 border-rose-300 text-rose-800'
                                        : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                    }`}
                                  >
                                    {(Object.keys(DELIBERACAO_LABELS) as StatusDeliberacaoConselho[]).map(k => (
                                      <option key={k} value={k}>
                                        {DELIBERACAO_LABELS[k]}
                                      </option>
                                    ))}
                                  </select>
                                  {aluno.deliberacao.parecer && (
                                    <p className="text-[11px] text-slate-500 truncate max-w-[200px]" title={aluno.deliberacao.parecer}>
                                      {aluno.deliberacao.parecer}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>

                            {/* AÇÃO VER DETALHE */}
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => setAlunoDetalheChave(aluno.chaveAluno)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-400 rounded-md transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ver</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* SÍNTESE CONFIDENCIAL DA TURMA (ENCAMINHAMENTOS GERAIS DO CONSELHO) */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Síntese e Encaminhamentos Gerais da Turma ({turmaAtualObj.doc.metadata.turmaNormalizada})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Registro confidencial da Direção, Vice-Direção e CGPG. Incluído automaticamente na Pauta PDF.
                  </p>
                </div>
                {!isSomenteLeitura && (
                  <button
                    type="button"
                    disabled={salvandoObsTurma}
                    onClick={salvarObservacoesTurma}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{salvandoObsTurma ? 'Salvando...' : 'Salvar Síntese'}</span>
                  </button>
                )}
              </div>
              <textarea
                rows={3}
                readOnly={isSomenteLeitura}
                value={obsTurmaDraft}
                onChange={e => !isSomenteLeitura && setObsTurmaDraft(e.target.value)}
                placeholder="Registre os encaminhamentos coletivos e pareceres gerais deliberados pelo conselho para esta turma..."
                className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-slate-400 resize-y"
              />
            </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* DRAWER / MODAL DE DETALHE COMPLETO DO ESTUDANTE NO MAPÃO     */}
      {/* ============================================================ */}
      {alunoDetalhe && turmaAtualObj && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/50 flex justify-end"
          onClick={() => setAlunoDetalheChave(null)}
        >
          <div
            className="w-full max-w-3xl bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Topo do Drawer */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 sticky top-0 bg-white z-10">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
                  <span className="font-mono tabular-nums">Nº {alunoDetalhe.numChamada}</span>
                  <span aria-hidden="true">·</span>
                  <span>{turmaAtualObj.doc.metadata.turmaNormalizada}</span>
                  <span aria-hidden="true">·</span>
                  <span>{turmaAtualObj.doc.metadata.tipoFechamento}</span>
                  {alunoDetalhe.ra && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">RA {alunoDetalhe.ra}</span>
                    </>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1">{alunoDetalhe.nome}</h3>
                {alunoDetalhe.tutor && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tutoria PEI: <span className="font-semibold text-slate-700">{alunoDetalhe.tutor}</span>
                    {alunoDetalhe.telefoneResponsavel ? ` · Contato: ${alunoDetalhe.telefoneResponsavel}` : ''}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {alunoDetalhe.ra && (
                  <button
                    type="button"
                    onClick={() => abrirFichaAlunoNaEscola(alunoDetalhe.ra)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Ficha Completa</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAlunoDetalheChave(null)}
                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                  aria-label="Fechar detalhes"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {/* Resumo Numérico do Estudante */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold text-slate-500">Global Anual</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                      alunoDetalhe.reprovandoPorFaltasGlobal ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {alunoDetalhe.freqAnualStr}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {alunoDetalhe.faltasTotalAno} faltas no ano
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold text-slate-500">Bimestre Oficial</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {alunoDetalhe.freqBimestreStr}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {alunoDetalhe.totalFaltasBimestre} F · {alunoDetalhe.totalAusenciasCompensadas} AC
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] font-semibold text-slate-500">Notas Vermelhas</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                      alunoDetalhe.criticoNotas4Mais
                        ? 'text-orange-700'
                        : alunoDetalhe.qtdNotasVermelhas > 0
                        ? 'text-rose-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {alunoDetalhe.qtdNotasVermelhas}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Média {alunoDetalhe.mediaGlobalNotas !== null ? alunoDetalhe.mediaGlobalNotas.toFixed(1) : '—'}
                  </div>
                </div>

                {/* Controle AEE Direto no Conselho */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between">
                  <div className="text-[11px] font-semibold text-slate-500">Educação Especial</div>
                  <button
                    type="button"
                    onClick={() =>
                      salvarDeliberacaoAluno(
                        turmaAtualObj.doc.chaveTurmaBimestre,
                        alunoDetalhe.chaveAluno,
                        { aeeManual: !alunoDetalhe.isAEE }
                      )
                    }
                    className={`mt-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      alunoDetalhe.isAEE
                        ? 'bg-indigo-700 text-white hover:bg-indigo-800'
                        : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Accessibility className="w-3.5 h-3.5" />
                    <span>{alunoDetalhe.isAEE ? 'AEE Ativo' : 'Marcar AEE'}</span>
                  </button>
                </div>
              </div>

              {/* Motivos Objetivos da Pauta no Conselho */}
              {alunoDetalhe.motivosConselho.length > 0 && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">
                    Pontos para Discussão no Conselho
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {alunoDetalhe.motivosConselho.map((m, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="font-mono text-slate-400 select-none">•</span>
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Histórico Disciplinar & Busca Ativa (Ano Letivo) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Bloco Disciplinar */}
                <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-purple-700" />
                      <span>Questões Disciplinares ({anoLetivo})</span>
                    </h4>
                    <span
                      className={`text-xs font-mono tabular-nums font-bold ${
                        alunoDetalhe.ocorrenciasGravesCount > 0
                          ? 'text-rose-700'
                          : alunoDetalhe.totalOcorrenciasDisciplinares > 0
                          ? 'text-purple-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {alunoDetalhe.totalOcorrenciasDisciplinares} registro
                      {alunoDetalhe.totalOcorrenciasDisciplinares !== 1 ? 's' : ''}
                      {alunoDetalhe.ocorrenciasGravesCount > 0
                        ? ` · ${alunoDetalhe.ocorrenciasGravesCount} grave`
                        : ''}
                    </span>
                  </div>

                  {alunoDetalhe.ocorrenciasDisciplinares.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Nenhuma ocorrência disciplinar registrada para este estudante em {anoLetivo}.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {alunoDetalhe.ocorrenciasDisciplinares.slice(0, 10).map((oc, idx) => (
                        <div
                          key={oc.id || idx}
                          className={`p-2.5 rounded-md border text-xs space-y-1 ${
                            oc.gravidade === 'GRAVE'
                              ? 'bg-rose-50/60 border-rose-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 truncate">{oc.tipo}</span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                              {oc.data ? oc.data.split('-').reverse().join('/') : '—'}
                            </span>
                          </div>
                          <p className="text-slate-700 leading-snug">{oc.descricao}</p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            <span
                              className={`font-semibold ${
                                oc.gravidade === 'GRAVE'
                                  ? 'text-rose-700'
                                  : oc.gravidade === 'MODERADA'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {oc.gravidade === 'GRAVE'
                                ? 'Grave'
                                : oc.gravidade === 'MODERADA'
                                ? 'Moderada'
                                : 'Leve'}
                            </span>
                            {oc.registradoConviva && (
                              <span className="font-semibold text-purple-700">
                                Conviva{oc.protocoloConviva ? `: ${oc.protocoloConviva}` : ''}
                              </span>
                            )}
                            <span>{oc.cienciaFamilia ? 'Família ciente' : 'Sem ciência registrada'}</span>
                            {oc.autor && <span>· {oc.autor}</span>}
                          </div>
                          {oc.encaminhamento && (
                            <p className="text-[11px] text-slate-600 italic">
                              Encaminhamento: {oc.encaminhamento}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bloco Busca Ativa */}
                <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PhoneCall className="w-3.5 h-3.5 text-teal-700" />
                      <span>Busca Ativa ({anoLetivo})</span>
                    </h4>
                    <span
                      className={`text-xs font-semibold ${
                        alunoDetalhe.statusBuscaAtiva === 'CONSELHO_TUTELAR' || alunoDetalhe.faltandoBuscaAtivaCritica
                          ? 'text-rose-700'
                          : alunoDetalhe.statusBuscaAtiva === 'AGUARDANDO_RETORNO'
                          ? 'text-amber-700'
                          : alunoDetalhe.possuiBuscaAtiva
                          ? 'text-teal-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {alunoDetalhe.faltandoBuscaAtivaCritica
                        ? 'Sem Busca Ativa (<75%)'
                        : alunoDetalhe.statusBuscaAtivaLabel}
                    </span>
                  </div>

                  {alunoDetalhe.faltandoBuscaAtivaCritica && (
                    <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                      Estudante com frequência global abaixo de 75% e nenhum registro de Busca Ativa lançado neste ano. Recomenda-se acionar a família e registrar imediatamente.
                    </div>
                  )}

                  {alunoDetalhe.registrosBuscaAtiva.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Nenhum contato de Busca Ativa registrado em {anoLetivo}.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {alunoDetalhe.registrosBuscaAtiva.slice(0, 10).map((ba, idx) => (
                        <div
                          key={ba.id || idx}
                          className={`p-2.5 rounded-md border text-xs space-y-1 ${
                            ba.encaminhadoConselhoTutelar
                              ? 'bg-rose-50/60 border-rose-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 truncate">
                              {ba.tipoContato} · {ba.statusResposta}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                              {ba.data ? ba.data.split('-').reverse().join('/') : '—'}
                            </span>
                          </div>
                          {ba.descricao && <p className="text-slate-700 leading-snug">{ba.descricao}</p>}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            {ba.compensacaoEntregue && (
                              <span className="font-semibold text-emerald-700">Compensação entregue</span>
                            )}
                            {ba.encaminhadoConselhoTutelar && (
                              <span className="font-semibold text-rose-700">Conselho Tutelar</span>
                            )}
                            {ba.autor && <span>{ba.autor}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Histórico de Boletins dos Bimestres Anteriores (1º ao 4º Bim / Final) */}
              {alunoDetalhe.boletimHistorico && alunoDetalhe.boletimHistorico.length > 0 && (
                <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-slate-600" />
                    <span>Evolução nos Boletins Já Lançados no Sistema</span>
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                          <th className="py-1.5 px-2.5">Bimestre</th>
                          <th className="py-1.5 px-2.5 text-right">Média Geral</th>
                          <th className="py-1.5 px-2.5 text-right">Freq. Bim.</th>
                          <th className="py-1.5 px-2.5 text-right">Freq. Anual</th>
                          <th className="py-1.5 px-2.5 text-right">Faltas Bim.</th>
                          <th className="py-1.5 px-2.5 text-right">Vermelhas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {alunoDetalhe.boletimHistorico.map(bh => (
                          <tr key={bh.bimestreKey} className="hover:bg-slate-50">
                            <td className="py-1.5 px-2.5 font-sans font-semibold text-slate-800">{bh.label}</td>
                            <td className="py-1.5 px-2.5 text-right font-semibold text-slate-900">
                              {bh.mediaGeral !== null ? bh.mediaGeral.toFixed(1) : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right text-slate-700">{bh.freqBimestreStr}</td>
                            <td className="py-1.5 px-2.5 text-right font-semibold text-slate-800">{bh.freqAnualStr}</td>
                            <td className="py-1.5 px-2.5 text-right text-slate-600">{bh.totalFaltasBimestre}</td>
                            <td
                              className={`py-1.5 px-2.5 text-right font-bold ${
                                bh.qtdNotasVermelhas >= 4
                                  ? 'text-orange-700'
                                  : bh.qtdNotasVermelhas > 0
                                  ? 'text-rose-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {bh.qtdNotasVermelhas}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Deliberação, (Resultado Final apenas no Final) e Parecer Confidencial */}
              {alunoDetalhe.isAtivo && (
                <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {turmaAtualObj.doc.metadata.bimestreKey === 'FINAL'
                        ? 'Deliberação, Resultado Final e Parecer para o Dossiê'
                        : 'Deliberação e Parecer Confidencial do Conselho'}
                    </h4>
                    {alunoDetalhe.deliberacao.atualizadoPor && (
                      <span className="text-[11px] text-slate-500">
                        Última edição: {alunoDetalhe.deliberacao.atualizadoPor}
                      </span>
                    )}
                  </div>

                  {turmaAtualObj.doc.metadata.bimestreKey === 'FINAL' ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Encaminhamento Oficial
                          </label>
                          <select
                            value={statusDraft}
                            onChange={e => setStatusDraft(e.target.value as StatusDeliberacaoConselho)}
                            className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 cursor-pointer"
                          >
                            {(Object.keys(DELIBERACAO_LABELS) as StatusDeliberacaoConselho[]).map(k => (
                              <option key={k} value={k}>
                                {DELIBERACAO_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Resultado Final (Aprovação / Retenção)
                          </label>
                          <select
                            value={resultadoFinalDraft}
                            onChange={e => {
                              const novo = e.target.value as ResultadoFinalConselho;
                              setResultadoFinalDraft(novo);
                              const sug = sugerirTurmasAnoSeguinte(turmaAtualObj.doc.metadata.turmaNormalizada, novo);
                              setTurmaSeguinteDraft(sug.sugestaoPrincipal);
                            }}
                            className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 cursor-pointer"
                          >
                            {(Object.keys(RESULTADO_FINAL_LABELS) as ResultadoFinalConselho[]).map(k => (
                              <option key={k} value={k}>
                                {RESULTADO_FINAL_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Turma no Ano Seguinte ({anoLetivo + 1})
                          </label>
                          <input
                            type="text"
                            list="opcoes-turma-seguinte-drawer"
                            value={turmaSeguinteDraft}
                            onChange={e => setTurmaSeguinteDraft(e.target.value)}
                            placeholder={sugerirTurmasAnoSeguinte(turmaAtualObj.doc.metadata.turmaNormalizada, resultadoFinalDraft).sugestaoPrincipal}
                            className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
                          />
                          <datalist id="opcoes-turma-seguinte-drawer">
                            {sugerirTurmasAnoSeguinte(
                              turmaAtualObj.doc.metadata.turmaNormalizada,
                              resultadoFinalDraft
                            ).opcoes.map(op => (
                              <option key={op} value={op} />
                            ))}
                          </datalist>
                        </div>
                        <div className="flex items-end">
                          {!isSomenteLeitura && (
                            <button
                              type="button"
                              disabled={salvandoDeliberacao}
                              onClick={() =>
                                salvarDeliberacaoAluno(turmaAtualObj.doc.chaveTurmaBimestre, alunoDetalhe.chaveAluno, {
                                  status: statusDraft,
                                  parecer: parecerDraft,
                                  resultadoFinal: resultadoFinalDraft,
                                  turmaAnoSeguinte: turmaSeguinteDraft.trim()
                                })
                              }
                              className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {salvandoDeliberacao ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>{salvandoDeliberacao ? 'Salvando...' : 'Salvar Parecer no Conselho e Dossiê'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Encaminhamento Oficial
                        </label>
                        <select
                          value={statusDraft}
                          disabled={isSomenteLeitura}
                          onChange={e => setStatusDraft(e.target.value as StatusDeliberacaoConselho)}
                          className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 cursor-pointer disabled:cursor-not-allowed disabled:opacity-80"
                        >
                          {(Object.keys(DELIBERACAO_LABELS) as StatusDeliberacaoConselho[]).map(k => (
                            <option key={k} value={k}>
                              {DELIBERACAO_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-end">
                        {!isSomenteLeitura && (
                          <button
                            type="button"
                            disabled={salvandoDeliberacao}
                            onClick={() =>
                              salvarDeliberacaoAluno(turmaAtualObj.doc.chaveTurmaBimestre, alunoDetalhe.chaveAluno, {
                                status: statusDraft,
                                parecer: parecerDraft
                              })
                            }
                            className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {salvandoDeliberacao ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>{salvandoDeliberacao ? 'Salvando...' : 'Salvar Parecer'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {turmaAtualObj.doc.metadata.bimestreKey === 'FINAL'
                        ? `Parecer Individual do Conselho Final (gravado no Dossiê para consulta em ${anoLetivo + 1})`
                        : 'Ata / Anotação do Conselho (Direção, Vice e CGPG)'}
                    </label>
                    <textarea
                      rows={3}
                      readOnly={isSomenteLeitura}
                      value={parecerDraft}
                      onChange={e => !isSomenteLeitura && setParecerDraft(e.target.value)}
                      placeholder={
                        turmaAtualObj.doc.metadata.bimestreKey === 'FINAL'
                          ? `Descreva a decisão de retenção ou aprovação e as recomendações pedagógicas para ${anoLetivo + 1}...`
                          : 'Registre o acordo do conselho, plano de compensação de ausências ou encaminhamento para família/recuperação...'
                      }
                      className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-slate-400 resize-y"
                    />
                  </div>
                </div>
              )}

              {/* Grade Completa do Mapão por Componente Curricular */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-slate-900">
                  Boletim Oficial do Mapão por Componente Curricular
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2 px-3">Componente Curricular</th>
                        <th className="py-2 px-2.5 text-right">Aulas</th>
                        <th className="py-2 px-2.5 text-right">Nota (M)</th>
                        <th className="py-2 px-2.5 text-right">Faltas (F)</th>
                        <th className="py-2 px-2.5 text-right">Repos. (AC)</th>
                        <th className="py-2 px-3 text-right">Freq. Disc.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {Object.values(alunoDetalhe.disciplinas).map(disc => {
                        const faltasLiq = Math.max(0, disc.faltas - disc.ausenciaCompensada);
                        const pctDisc =
                          disc.aulasDadas && disc.aulasDadas > 0
                            ? Math.max(0, Math.min(100, Math.round(((disc.aulasDadas - faltasLiq) / disc.aulasDadas) * 100)))
                            : null;
                        const faltaAlta = pctDisc !== null && pctDisc < 75;
                        return (
                          <tr
                            key={disc.codigo + disc.nome}
                            className={disc.notaVermelha ? 'bg-rose-50/50' : 'bg-white'}
                          >
                            <td className="py-2 px-3 font-medium text-slate-800">
                              <span>{disc.nome}</span>
                              <span className="ml-1.5 text-[10px] font-mono text-slate-400">
                                {disc.codigo}
                              </span>
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-500">
                              {disc.aulasDadas ?? '—'}
                            </td>
                            <td
                              className={`py-2 px-2.5 text-right font-mono tabular-nums font-bold ${
                                disc.notaVermelha ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {disc.mencao}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                              {disc.faltas}
                            </td>
                            <td
                              className={`py-2 px-2.5 text-right font-mono tabular-nums ${
                                disc.ausenciaCompensada > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {disc.ausenciaCompensada}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                                faltaAlta ? 'text-rose-700' : 'text-slate-700'
                              }`}
                            >
                              {pctDisc !== null ? `${pctDisc}%` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

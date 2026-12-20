import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, setDoc, doc } from '../lib/database';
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

interface AlunoDoc {
  id?: string;
  ra: string;
  nome: string;
  turma?: string;
  segmento?: string;
  situacao?: string;
  status?: string;
  dataNascimento?: string;
  responsavel?: string;
  telefone?: string;
  telefone2?: string;
  endereco?: string;
  tutor?: string;
  tutor2026?: string;
  projetoVida?: string;
  eletiva?: string;
  clubeJuvenil?: string;
  protagonismo?: string;
  aee?: boolean;
  recomposicao?: boolean;
  observacoes?: string;
  foto?: string | null;
  frequencia?: number | string | null;
  frequenciaAtual?: number | string | null;
  frequenciaSed?: number | string | null;
  frequenciaAnoLetivo?: number;
  faltas?: number;
  faltasConsecutivas?: number;
  emBuscaAtiva?: boolean;
  buscaAtivaStatus?: string;
  buscaAtivaAnoLetivo?: number;
  buscaAtivaHistorico?: any[];
  boletim?: any;
  notas?: any;
  [key: string]: any;
}

function extrairFreqAtualValida(aluno: AlunoDoc, anoVigente: number): number | null {
  const anoFreq = Number(aluno.frequenciaAnoLetivo || aluno.anoFrequencia || 0);
  if (anoFreq && anoFreq < anoVigente) return null;

  const raw = aluno.frequenciaAtual ?? aluno.frequenciaSed ?? aluno.frequencia;
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim().toLowerCase();
  if (!s || s.includes('sem info') || s === '-' || s === '—' || s === 'n/a') return null;
  const num = Number(s.replace('%', '').replace(',', '.'));
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, num));
}

function detectarSegmento(turma?: string, seg?: string): string {
  const s = String(seg || '').toUpperCase();
  if (s.includes('MÉDIO') || s.includes('MEDIO')) return 'ENSINO MÉDIO';
  if (s.includes('FUNDAMENTAL')) return 'ENSINO FUNDAMENTAL';
  const t = String(turma || '').toUpperCase();
  if (/\b(6|7|8|9)\s*(º|°|ANO)/i.test(t) || /^[6789]/.test(t)) return 'ENSINO FUNDAMENTAL';
  if (/\b(1|2|3)\s*(ª|º|°|SÉRIE|SERIE|EM)/i.test(t) || /^[123]/.test(t)) return 'ENSINO MÉDIO';
  return 'NÃO DEFINIDO';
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
  const [loading, setLoading] = useState<boolean>(() => alunos.length === 0);
  const [syncing, setSyncing] = useState(false);

  // Filtros
  const [busca, setBusca] = useState('');
  const [filtroPresenca, setFiltroPresenca] = useState<'TODOS' | 'REGULAR' | 'BUSCA_ATIVA' | 'ATRASOS' | 'SEM_INFO'>(() => {
    if (typeof window === 'undefined') return 'TODOS';
    const p = new URLSearchParams(window.location.search);
    if (window.location.pathname.includes('busca-ativa') || p.get('filtro') === 'busca-ativa') return 'BUSCA_ATIVA';
    return 'TODOS';
  });
  const [segmentoFiltro, setSegmentoFiltro] = useState('');
  const [turmaFiltro, setTurmaFiltro] = useState('');
  const [statusFiltro, setStatusFiltro] = useState<'ATIVO' | 'TODOS'>('ATIVO');
  const [tutorFiltro, setTutorFiltro] = useState('');
  const [ordenacao, setOrdenacao] = useState<'nome-asc' | 'freq-asc' | 'atrasos-desc' | 'turma-asc'>('nome-asc');
  const [mostrarFiltrosAvancados, setMostrarFiltrosAvancados] = useState(false);
  const [pagina, setPagina] = useState(1);
  const POR_PAGINA = 40;

  // Dossiê Modal
  const [dossieAluno, setDossieAluno] = useState<AlunoDoc | null>(null);
  const [dossieAba, setDossieAba] = useState<'cadastro' | 'ocorrencias' | 'busca-ativa' | 'boletim'>('cadastro');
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
  const [salvandoOc, setSalvandoOc] = useState(false);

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
  const podeEditar = !isReadOnly && roleNorm !== 'PROFESSOR' && roleNorm !== 'PROF_RECOMPOSICAO';
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  const carregarDados = useCallback(async (force = false) => {
    if (force) setSyncing(true);
    try {
      const [snapAl, snapOc, snapBa] = await Promise.all([
        getDocs(collection(db, 'alunos')),
        getDocs(collection(db, 'ocorrencias')),
        getDocs(collection(db, 'busca_ativa')).catch(() => null)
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

      if (force) showToast('Base de estudantes atualizada!', 'success', 2000);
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
  }, [alunos]);

  const abrirDossie = (al: AlunoDoc) => {
    setDossieAluno(al);
    setDossieAba('cadastro');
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
      tutor: al.tutor || al.tutor2026 || '',
      projetoVida: al.projetoVida || '',
      eletiva: al.eletiva || '',
      clubeJuvenil: al.clubeJuvenil || '',
      aee: Boolean(al.aee),
      recomposicao: Boolean(al.recomposicao),
      observacoes: al.observacoes || ''
    });
  };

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
    for (const b of buscaAtivaDocs) {
      if (!ehRegistroDoAnoVigente(b, anoVigente)) continue;
      const ra = String(b.ra || '').trim();
      if (ra && String(b.status || '').toLowerCase() !== 'resolvido' && String(b.status || '').toLowerCase() !== 'encerrado') {
        baAtivoPorRa.add(ra);
      }
    }

    return { atrasosPorRa, ocorrenciasPorRa, baAtivoPorRa };
  }, [ocorrencias, buscaAtivaDocs, anoVigente]);

  const enriquecidos = useMemo(() => {
    return alunos.map((al) => {
      const ra = String(al.ra || '').trim();
      const freq = extrairFreqAtualValida(al, anoVigente);
      const atrasos = indicesAno.atrasosPorRa.get(ra) || 0;
      const totalOc = indicesAno.ocorrenciasPorRa.get(ra) || 0;
      const baExpl =
        Boolean(al.emBuscaAtiva) && Number(al.buscaAtivaAnoLetivo || 0) >= anoVigente;
      const emBa = (freq !== null && freq < 75) || baExpl || indicesAno.baAtivoPorRa.has(ra);
      const ativo = isAlunoAtivo(al);
      const segmento = detectarSegmento(al.turma, al.segmento);
      return { ...al, _freq: freq, _atrasos: atrasos, _totalOc: totalOc, _emBa: emBa, _ativo: ativo, _segmento: segmento };
    });
  }, [alunos, indicesAno, anoVigente]);

  const turmasLista = useMemo(() => {
    const s = new Set<string>();
    enriquecidos.forEach((a) => {
      if (a.turma) s.add(String(a.turma).trim());
    });
    return Array.from(s).sort();
  }, [enriquecidos]);

  const tutoresLista = useMemo(() => {
    const s = new Set<string>();
    enriquecidos.forEach((a) => {
      const t = String(a.tutor || a.tutor2026 || '').trim();
      if (t) s.add(t);
    });
    return Array.from(s).sort();
  }, [enriquecidos]);

  const contadores = useMemo(() => {
    const base = statusFiltro === 'ATIVO' ? enriquecidos.filter((a) => a._ativo) : enriquecidos;
    let regular = 0;
    let ba = 0;
    let atrasos = 0;
    let semInfo = 0;
    for (const a of base) {
      if (a._emBa) ba++;
      else if (a._freq === null) semInfo++;
      else regular++;
      if (a._atrasos > 0) atrasos++;
    }
    return { todos: base.length, regular, ba, atrasos, semInfo };
  }, [enriquecidos, statusFiltro]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const list = enriquecidos.filter((a) => {
      if (statusFiltro === 'ATIVO' && !a._ativo) return false;
      if (segmentoFiltro && a._segmento !== segmentoFiltro) return false;
      if (turmaFiltro && String(a.turma || '').trim() !== turmaFiltro) return false;
      if (tutorFiltro && String(a.tutor || a.tutor2026 || '').trim() !== tutorFiltro) return false;

      if (filtroPresenca === 'REGULAR' && (a._freq === null || a._freq < 75 || a._emBa)) return false;
      if (filtroPresenca === 'BUSCA_ATIVA' && !a._emBa) return false;
      if (filtroPresenca === 'ATRASOS' && a._atrasos === 0) return false;
      if (filtroPresenca === 'SEM_INFO' && a._freq !== null) return false;

      if (q) {
        const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''} ${a.tutor || ''}`.toLowerCase();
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
      return String(a.nome || '').localeCompare(String(b.nome || ''));
    });

    return list;
  }, [enriquecidos, statusFiltro, segmentoFiltro, turmaFiltro, tutorFiltro, filtroPresenca, busca, ordenacao]);

  useEffect(() => {
    setPagina(1);
  }, [statusFiltro, segmentoFiltro, turmaFiltro, tutorFiltro, filtroPresenca, busca, ordenacao]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = useMemo(() => {
    const ini = (pagina - 1) * POR_PAGINA;
    return filtrados.slice(ini, ini + POR_PAGINA);
  }, [filtrados, pagina]);

  const exportarCSV = () => {
    const header = ['RA', 'Nome', 'Turma', 'Segmento', 'Situacao', 'Tutor', 'Frequencia', 'Atrasos', 'Ocorrencias'];
    const rows = filtrados.map((a) => [
      a.ra,
      `"${String(a.nome || '').replace(/"/g, '""')}"`,
      a.turma || '',
      a._segmento,
      a.situacao || a.status || 'ATIVO',
      `"${String(a.tutor || a.tutor2026 || '').replace(/"/g, '""')}"`,
      a._freq === null ? 'Sem informacao' : `${a._freq}%`,
      a._atrasos,
      a._totalOc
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
      // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
      const payload: Record<string, any> = {
        nome: String(editForm.nome || '').trim(),
        turma: String(editForm.turma || '').trim(),
        segmento: editForm.segmento,
        situacao: editForm.situacao,
        status: editForm.situacao,
        dataNascimento: editForm.dataNascimento,
        responsavel: editForm.responsavel,
        telefone: editForm.telefone,
        telefone2: editForm.telefone2,
        endereco: editForm.endereco,
        tutor: editForm.tutor,
        projetoVida: editForm.projetoVida,
        eletiva: editForm.eletiva,
        clubeJuvenil: editForm.clubeJuvenil,
        aee: Boolean(editForm.aee),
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
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload = {
        ra: dossieAluno.ra,
        alunoNome: dossieAluno.nome,
        turma: dossieAluno.turma || '',
        meio: baMeio,
        resumo: baResumo.trim(),
        status: baStatus,
        responsavelRegistro: usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar',
        data: new Date().toISOString().slice(0, 10),
        criadoEm: new Date().toISOString(),
        anoLetivoRegistro: anoVigente
      };
      const ref = await addDoc(collection(db, 'busca_ativa'), payload);
      setBuscaAtivaDocs((prev) => [{ id: ref.id, ...payload }, ...prev]);
      const emBa = baStatus !== 'Resolvido' && baStatus !== 'Encerrado';
      await updateDoc(doc(db, 'alunos', dossieAluno.id || dossieAluno.ra), {
        emBuscaAtiva: emBa,
        buscaAtivaStatus: baStatus,
        buscaAtivaAnoLetivo: anoVigente
      });
      setAlunos((prev) =>
        prev.map((a) =>
          a.ra === dossieAluno.ra ? { ...a, emBuscaAtiva: emBa, buscaAtivaStatus: baStatus, buscaAtivaAnoLetivo: anoVigente } : a
        )
      );
      setBaResumo('');
      showToast('Contato de Busca Ativa registrado!', 'success');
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
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload = {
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
        data: new Date().toISOString().slice(0, 10),
        horario: new Date().toTimeString().slice(0, 5),
        registradoPor: usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar',
        criadoEm: new Date().toISOString(),
        anoLetivoRegistro: anoVigente
      };
      const ref = await addDoc(collection(db, 'ocorrencias'), payload);
      setOcorrencias((prev) => [{ id: ref.id, ...payload }, ...prev]);
      setOcDesc('');
      setOcEnc('');
      showToast('Ocorrência registrada no dossiê!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao registrar ocorrência.', 'error');
    } finally {
      setSalvandoOc(false);
    }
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
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload = {
        ra: raClean,
        nome: novoAluno.nome.trim().toUpperCase(),
        turma: novoAluno.turma.trim().toUpperCase(),
        segmento: novoAluno.segmento,
        responsavel: novoAluno.responsavel.trim(),
        telefone: novoAluno.telefone.trim(),
        tutor: novoAluno.tutor.trim(),
        situacao: novoAluno.situacao,
        status: novoAluno.situacao,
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
        const k = String(o.id || `${o.data || ''}-${o.descricao || ''}`);
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      })
      .sort((a, b) => new Date(b.data || b.criadoEm || 0).getTime() - new Date(a.data || a.criadoEm || 0).getTime());
  }, [dossieAluno, ocorrencias, dossieHistOc, dossieHistoricoAnos, anoVigente]);

  const buscaAtivaDoAluno = useMemo(() => {
    if (!dossieAluno) return [];
    const base = dossieHistoricoAnos && dossieHistBa.length > 0 ? dossieHistBa : buscaAtivaDocs;
    return base
      .filter((b) => String(b.ra || '').trim() === dossieAluno.ra)
      .filter((b) => dossieHistoricoAnos || ehRegistroDoAnoVigente(b, anoVigente))
      .sort((a, b) => new Date(b.data || b.criadoEm || 0).getTime() - new Date(a.data || a.criadoEm || 0).getTime());
  }, [dossieAluno, buscaAtivaDocs, dossieHistBa, dossieHistoricoAnos, anoVigente]);

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Barra de Busca e Ações */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-xl">
            <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar estudante por nome, RA, turma ou tutor..."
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
            <button
              type="button"
              onClick={() => carregarDados(true)}
              disabled={syncing}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className={`fa-solid fa-arrows-rotate ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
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
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-sliders" />
              <span>Filtros</span>
            </button>
            {podeEditar && (
              <button
                type="button"
                onClick={() => setModalNovoAluno(true)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-plus" />
                <span>Novo Aluno</span>
              </button>
            )}
          </div>
        </div>

        {/* Filtros Segmentados de Presença & Busca Ativa */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            {[
              { id: 'TODOS', label: 'Todos', count: contadores.todos, color: 'text-slate-600' },
              { id: 'REGULAR', label: 'Frequência Regular', count: contadores.regular, color: 'text-emerald-700' },
              { id: 'BUSCA_ATIVA', label: 'Busca Ativa', count: contadores.ba, color: 'text-rose-700' },
              { id: 'ATRASOS', label: 'Com Atrasos', count: contadores.atrasos, color: 'text-amber-700' },
              { id: 'SEM_INFO', label: 'Sem Informação', count: contadores.semInfo, color: 'text-slate-500' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFiltroPresenca(t.id as any)}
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
              {turmasLista.map((t) => (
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
              <option value="atrasos-desc">Mais Atrasos</option>
            </select>
          </div>
        </div>

        {mostrarFiltrosAvancados && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Situação de Matrícula</label>
              <select
                value={statusFiltro}
                onChange={(e) => setStatusFiltro(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="ATIVO">Somente Ativos</option>
                <option value="TODOS">Todos (Ativos e Inativos)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Tutor {anoVigente}</label>
              <select
                value={tutorFiltro}
                onChange={(e) => setTutorFiltro(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="">Todos os Tutores</option>
                {tutoresLista.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                <i className="fa-solid fa-print mr-1.5" />
                Imprimir Lista Filtrada
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tabela / Cards */}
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
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Estudante</th>
                    <th className="px-3 py-3">RA</th>
                    <th className="px-3 py-3">Turma</th>
                    <th className="px-3 py-3">Tutor {anoVigente}</th>
                    <th className="px-3 py-3 text-center">Frequência {anoVigente}</th>
                    <th className="px-3 py-3 text-center">Situação</th>
                    <th className="px-4 py-3 text-right">Dossiê</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visiveis.map((al) => {
                    const fotoValida = validarFotoDossieDataUrl(al.foto);
                    return (
                      <tr key={al.id || al.ra} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3">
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
                                className="font-bold text-slate-900 hover:text-blue-700 text-left truncate block cursor-pointer"
                              >
                                {al.nome}
                              </button>
                              <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                                <span>{al._segmento}</span>
                                {al.aee && (
                                  <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-extrabold">
                                    AEE
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-600">{al.ra}</td>
                        <td className="px-3 py-3 font-bold text-slate-800">{al.turma || '—'}</td>
                        <td className="px-3 py-3 text-slate-600">{al.tutor || al.tutor2026 || '—'}</td>
                        <td className="px-3 py-3 text-center">
                          {al._freq === null ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-semibold">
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
                        <td className="px-3 py-3 text-center">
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
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => abrirDossie(al)}
                            className="px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
                          >
                            Abrir Dossiê
                          </button>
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
                      {al.turma || '—'} · RA {al.ra}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                        Freq: {al._freq === null ? 'Sem informação' : `${al._freq}%`}
                      </span>
                      {al._emBa && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-black">
                          Busca Ativa
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => abrirDossie(al)}
                    className="px-3 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Dossiê
                  </button>
                </div>
              ))}
            </div>

            {/* Paginação */}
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
          </>
        )}
      </div>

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
                  {podeEditar && (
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
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  <i className="fa-solid fa-print mr-1" />
                  Imprimir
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
                { id: 'ocorrencias', label: `Ocorrências (${ocorrenciasDoAluno.length})`, icon: 'fa-solid fa-clipboard-list' },
                { id: 'busca-ativa', label: `Busca Ativa (${buscaAtivaDoAluno.length})`, icon: 'fa-solid fa-phone-volume' },
                { id: 'boletim', label: 'Boletim & Frequência', icon: 'fa-solid fa-graduation-cap' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDossieAba(t.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    dossieAba === t.id ? 'bg-white text-blue-950 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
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
                        <option value="ATIVO">ATIVO</option>
                        <option value="TRANSFERIDO">TRANSFERIDO</option>
                        <option value="REMANEJADO">REMANEJADO</option>
                        <option value="ABANDONO">ABANDONO</option>
                        <option value="CONCLUÍDO">CONCLUÍDO</option>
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
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Nascimento</label>
                      <input
                        type="text"
                        value={editForm.dataNascimento || ''}
                        onChange={(e) => setEditForm({ ...editForm, dataNascimento: e.target.value })}
                        disabled={!podeEditar}
                        placeholder="DD/MM/AAAA"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                      />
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

                  <div className="flex items-center gap-4">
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
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Observações Pedagógicas</label>
                    <textarea
                      rows={3}
                      value={editForm.observacoes || ''}
                      onChange={(e) => setEditForm({ ...editForm, observacoes: e.target.value })}
                      disabled={!podeEditar}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>

                  {podeEditar && (
                    <div className="flex justify-end pt-2 border-t border-slate-100">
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
                      Registros do Estudante ({dossieHistoricoAnos ? 'Histórico Completo' : `Ano Letivo ${anoVigente}`})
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
                    </form>
                  )}

                  {carregandoHistDossie ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      <i className="fa-solid fa-spinner animate-spin mr-1.5 text-blue-700" />
                      Carregando histórico de anos anteriores...
                    </p>
                  ) : ocorrenciasDoAluno.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      Nenhum registro neste período.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {ocorrenciasDoAluno.map((o) => (
                        <div key={o.id} className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-slate-900">{o.tipo || o.categoria || 'Registro'}</span>
                            <span className="text-[11px] font-mono text-slate-500">
                              {o.data || String(o.criadoEm || '').slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-slate-700">{o.descricao}</p>
                          {o.encaminhamento && <p className="text-blue-800 font-semibold">Encaminhamento: {o.encaminhamento}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {dossieAba === 'busca-ativa' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase text-slate-700">
                      Acompanhamento de Busca Ativa ({dossieHistoricoAnos ? 'Histórico' : anoVigente})
                    </h4>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dossieHistoricoAnos}
                        onChange={(e) => setDossieHistoricoAnos(e.target.checked)}
                      />
                      <span>Ver histórico anterior</span>
                    </label>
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

                  {buscaAtivaDoAluno.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      Nenhum registro de Busca Ativa neste período.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {buscaAtivaDoAluno.map((b) => (
                        <div key={b.id} className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-rose-900">
                              {b.meio || 'Contato'} · {b.status || 'Registrado'}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              {b.data || String(b.criadoEm || '').slice(0, 10)}
                            </span>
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

                  {dossieAluno.boletim && typeof dossieAluno.boletim === 'object' ? (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2.5">Disciplina</th>
                            <th className="px-3 py-2.5 text-center">1º Bim</th>
                            <th className="px-3 py-2.5 text-center">2º Bim</th>
                            <th className="px-3 py-2.5 text-center">3º Bim</th>
                            <th className="px-3 py-2.5 text-center">4º Bim</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {Object.entries(dossieAluno.boletim).map(([disc, vals]: [string, any]) => (
                            <tr key={disc}>
                              <td className="px-3 py-2 font-bold text-slate-800">{disc}</td>
                              <td className="px-3 py-2 text-center">{vals?.b1 ?? vals?.['1B'] ?? '—'}</td>
                              <td className="px-3 py-2 text-center">{vals?.b2 ?? vals?.['2B'] ?? '—'}</td>
                              <td className="px-3 py-2 text-center">{vals?.b3 ?? vals?.['3B'] ?? '—'}</td>
                              <td className="px-3 py-2 text-center">{vals?.b4 ?? vals?.['4B'] ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 text-center py-6">
                      Nenhuma nota bimestral lançada para {anoVigente} ainda.
                    </p>
                  )}
                </div>
              )}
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

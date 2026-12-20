import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, deleteDoc, doc } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { normalizarCargo, obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { obterAnoLetivoVigente, ehRegistroDoAnoVigente } from '../modules/anoLetivoHelper';
import { showToast, obterRoleAtual, navigateToRoute } from '../modules/modernRuntimeBridge';
import { podeExcluir } from '../utils';
import AtrasosMassaModal from './AtrasosMassaModal';
import OcorrenciaColetivaModal from './OcorrenciaColetivaModal';
import TutoriaColetivaModal from './TutoriaColetivaModal';

interface OcorrenciaDoc {
  id: string;
  ra?: string;
  alunoNome?: string;
  nomeAluno?: string;
  turma?: string;
  tipo?: string;
  categoria?: string;
  gravidade?: string;
  data?: string;
  horario?: string;
  descricao?: string;
  encaminhamento?: string;
  registradoPor?: string;
  autorNome?: string;
  criadoEm?: string;
  anoLetivoRegistro?: number;
  anoLetivo?: number;
  isAtraso?: boolean;
  isDispensa?: boolean;
  encerradoNaVirada?: boolean;
}

const TIPOS_OCORRENCIA = [
  { value: 'Ocorrência Disciplinar', label: 'Ocorrência Disciplinar', cat: 'disciplina' },
  { value: 'Atraso', label: 'Atraso na Entrada / Aula', cat: 'atraso' },
  { value: 'Saída Antecipada / Dispensa', label: 'Saída Antecipada / Dispensa', cat: 'saidas-dispensas' },
  { value: 'Encaminhamento', label: 'Encaminhamento (Gestão / Família / Rede)', cat: 'encaminhamentos' },
  { value: 'Conviva SP', label: 'Registro Conviva SP', cat: 'disciplina' },
  { value: 'Tutoria e Acolhimento', label: 'Tutoria e Acolhimento', cat: 'tutoria' },
  { value: 'Registro Pedagógico / Rotina', label: 'Registro Pedagógico / Rotina', cat: 'rotina' }
];

function classificarRegistro(oc: Partial<OcorrenciaDoc>): string {
  const txt = `${oc.tipo || ''} ${oc.categoria || ''}`.toLowerCase();
  if (oc.isDispensa || txt.includes('saída') || txt.includes('saida') || txt.includes('dispensa') || txt.includes('afastamento')) {
    return 'saidas-dispensas';
  }
  if (oc.isAtraso || txt.includes('atraso')) return 'atraso';
  if ((oc as any).isTutoria || txt.includes('tutoria')) return 'tutoria';
  if (txt.includes('encaminh')) return 'encaminhamentos';
  if (txt.includes('rotina') || txt.includes('pedagóg') || txt.includes('pedagog') || txt.includes('elogio')) return 'rotina';
  return 'disciplina';
}

function badgeTipoClass(cat: string): string {
  switch (cat) {
    case 'atraso':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'tutoria':
      return 'bg-cyan-100 text-cyan-900 border-cyan-200';
    case 'saidas-dispensas':
      return 'bg-sky-100 text-sky-900 border-sky-200';
    case 'encaminhamentos':
      return 'bg-purple-100 text-purple-900 border-purple-200';
    case 'rotina':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    default:
      return 'bg-rose-100 text-rose-900 border-rose-200';
  }
}

export default function RegistrosPage() {
  const anoVigente = obterAnoLetivoVigente();
  const [ocorrencias, setOcorrencias] = useState<OcorrenciaDoc[]>(() =>
    typeof window !== 'undefined' && Array.isArray((window as any).ocorrenciasTopLevel)
      ? (window as any).ocorrenciasTopLevel
      : []
  );
  const [alunos, setAlunos] = useState<any[]>(() =>
    typeof window !== 'undefined' && Array.isArray((window as any).allStudentsData)
      ? (window as any).allStudentsData
      : []
  );
  const [loading, setLoading] = useState<boolean>(() => ocorrencias.length === 0);
  const [syncing, setSyncing] = useState(false);

  const [abaCat, setAbaCat] = useState<'todos' | 'disciplina' | 'atraso' | 'tutoria' | 'saidas-dispensas' | 'encaminhamentos' | 'rotina'>('todos');
  const [busca, setBusca] = useState('');
  const [turmaFiltro, setTurmaFiltro] = useState('');
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [historicoOcorrencias, setHistoricoOcorrencias] = useState<OcorrenciaDoc[] | null>(null);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [pagina, setPagina] = useState(1);
  const POR_PAGINA = 40;

  // Modal Novo / Editar Registro
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [buscaAlunoModal, setBuscaAlunoModal] = useState('');
  const [alunoSel, setAlunoSel] = useState<any | null>(null);
  const [tipo, setTipo] = useState('Ocorrência Disciplinar');
  const [gravidade, setGravidade] = useState('Média');
  const [dataReg, setDataReg] = useState(() => new Date().toISOString().slice(0, 10));
  const [horarioReg, setHorarioReg] = useState(() => new Date().toTimeString().slice(0, 5));
  const [descricao, setDescricao] = useState('');
  const [encaminhamento, setEncaminhamento] = useState('');
  const [notificarGestao, setNotificarGestao] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Modal Detalhe & Modais em Massa
  const [detalhe, setDetalhe] = useState<OcorrenciaDoc | null>(null);
  const [modalAtrasosMassa, setModalAtrasosMassa] = useState(false);
  const [modalOcorrenciaColetiva, setModalOcorrenciaColetiva] = useState(false);
  const [modalTutoriaColetiva, setModalTutoriaColetiva] = useState(false);

  const roleNorm = normalizarCargo(obterRoleAtual());
  const isReadOnly = roleNorm === 'SUPERVISOR_ENSINO';
  const isGestao = !isReadOnly && ['DIRETOR', 'VICE_DIRETOR', 'CGPG'].includes(roleNorm);
  const canDelete = !isReadOnly && (isGestao || podeExcluir(roleNorm));
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  const carregarDados = useCallback(async (force = false) => {
    if (force) setSyncing(true);
    try {
      const [snapOc, snapAl] = await Promise.all([
        getDocs(collection(db, 'ocorrencias')),
        alunos.length > 0 && !force ? Promise.resolve(null) : getDocs(collection(db, 'alunos'))
      ]);

      const listaOc: OcorrenciaDoc[] = [];
      snapOc.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        listaOc.push({ ...data, id: d.id || data.id });
      });
      listaOc.sort((a, b) => {
        const da = new Date(a.data || a.criadoEm || 0).getTime();
        const dbTime = new Date(b.data || b.criadoEm || 0).getTime();
        return dbTime - da;
      });
      setOcorrencias(listaOc);
      if (typeof window !== 'undefined') (window as any).ocorrenciasTopLevel = listaOc;

      if (snapAl) {
        const listaAl: any[] = [];
        snapAl.forEach((d: any) => {
          const data = typeof d.data === 'function' ? d.data() : d;
          listaAl.push({ ...data, id: d.id || data.id });
        });
        setAlunos(listaAl);
        if (typeof window !== 'undefined') (window as any).allStudentsData = listaAl;
      }

      if (force) showToast('Registros sincronizados!', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao carregar registros.', 'error');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [alunos.length]);

  useEffect(() => {
    carregarDados(false);
  }, [carregarDados]);

  // Carrega o arquivo completo de anos anteriores (ex.: 2026) sob demanda quando o usuário marca o filtro
  useEffect(() => {
    if (!mostrarHistorico || historicoOcorrencias !== null) return;
    let ativo = true;
    setCarregandoHistorico(true);
    fetch('/api/db/ocorrencias?_includeHistorico=1', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!ativo) return;
        const arr: OcorrenciaDoc[] = Array.isArray(data) ? data : [];
        arr.sort((a, b) => new Date(b.data || b.criadoEm || 0).getTime() - new Date(a.data || a.criadoEm || 0).getTime());
        setHistoricoOcorrencias(arr);
      })
      .catch(() => {
        if (ativo) showToast('Não foi possível carregar o histórico de anos anteriores.', 'error');
      })
      .finally(() => {
        if (ativo) setCarregandoHistorico(false);
      });
    return () => {
      ativo = false;
    };
  }, [mostrarHistorico, historicoOcorrencias]);

  const baseAno = useMemo(() => {
    if (mostrarHistorico) return historicoOcorrencias ?? ocorrencias;
    return ocorrencias.filter((o) => ehRegistroDoAnoVigente(o, anoVigente));
  }, [ocorrencias, historicoOcorrencias, mostrarHistorico, anoVigente]);

  const turmasDisponiveis = useMemo(() => {
    const s = new Set<string>();
    baseAno.forEach((o) => {
      if (o.turma) s.add(String(o.turma).trim());
    });
    return Array.from(s).sort();
  }, [baseAno]);

  const contadores = useMemo(() => {
    const c = { todos: baseAno.length, disciplina: 0, atraso: 0, tutoria: 0, 'saidas-dispensas': 0, encaminhamentos: 0, rotina: 0 };
    for (const o of baseAno) {
      const cat = classificarRegistro(o) as keyof typeof c;
      if (cat in c) c[cat]++;
    }
    return c;
  }, [baseAno]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return baseAno.filter((o) => {
      if (abaCat !== 'todos' && classificarRegistro(o) !== abaCat) return false;
      if (turmaFiltro && String(o.turma || '').trim() !== turmaFiltro) return false;
      if (q) {
        const hay = `${o.alunoNome || o.nomeAluno || ''} ${o.ra || ''} ${o.turma || ''} ${o.tipo || ''} ${o.descricao || ''} ${o.encaminhamento || ''} ${o.registradoPor || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [baseAno, abaCat, turmaFiltro, busca]);

  useEffect(() => {
    setPagina(1);
  }, [abaCat, turmaFiltro, busca, mostrarHistorico]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = useMemo(() => {
    const ini = (pagina - 1) * POR_PAGINA;
    return filtrados.slice(ini, ini + POR_PAGINA);
  }, [filtrados, pagina]);

  const sugestoesAlunos = useMemo(() => {
    const q = buscaAlunoModal.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return alunos
      .filter((a) => {
        const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 10);
  }, [alunos, buscaAlunoModal]);

  const abrirModalNovo = (tipoInicial = 'Ocorrência Disciplinar') => {
    setEditandoId(null);
    setAlunoSel(null);
    setBuscaAlunoModal('');
    setTipo(tipoInicial);
    setGravidade('Média');
    setDataReg(new Date().toISOString().slice(0, 10));
    setHorarioReg(new Date().toTimeString().slice(0, 5));
    setDescricao('');
    setEncaminhamento('');
    setNotificarGestao(false);
    setModalAberto(true);
  };

  const abrirModalEditar = (o: OcorrenciaDoc) => {
    setEditandoId(o.id);
    setAlunoSel({
      ra: o.ra || '',
      nome: o.alunoNome || o.nomeAluno || '',
      turma: o.turma || ''
    });
    setBuscaAlunoModal(o.alunoNome || o.nomeAluno || '');
    setTipo(o.tipo || o.categoria || 'Ocorrência Disciplinar');
    setGravidade(o.gravidade || 'Média');
    setDataReg(String(o.data || new Date().toISOString().slice(0, 10)).slice(0, 10));
    setHorarioReg(o.horario || '');
    setDescricao(o.descricao || '');
    setEncaminhamento(o.encaminhamento || '');
    setNotificarGestao(Boolean((o as any).notificarDirecao || (o as any).notificarGestao));
    setModalAberto(true);
  };

  const salvarRegistro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alunoSel || !descricao.trim()) {
      showToast('Selecione o estudante e descreva o registro.', 'warning');
      return;
    }
    setSalvando(true);
    try {
      const cat = classificarRegistro({ tipo });
      const agoraIso = new Date().toISOString();
      const autorNome = usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar';
      // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
      const payload: Record<string, any> = {
        ra: String(alunoSel.ra || '').trim(),
        alunoNome: alunoSel.nome || '',
        nomeAluno: alunoSel.nome || '',
        turma: alunoSel.turma || '',
        tipo,
        categoria: tipo,
        gravidade,
        data: dataReg,
        horario: horarioReg,
        descricao: descricao.trim(),
        encaminhamento: encaminhamento.trim(),
        isAtraso: cat === 'atraso',
        isDispensa: cat === 'saidas-dispensas',
        isTutoria: cat === 'tutoria',
        notificarDirecao: notificarGestao,
        notificarGestao,
        ...(notificarGestao
          ? {
              notificacaoAtendida: false,
              destinatariosNotificacao: ['DIRETOR', 'VICE_DIRETOR'],
              notificacaoSolicitadaPor: autorNome,
              notificacaoSolicitadaCargo: roleNorm,
              notificacaoSolicitadaEm: agoraIso
            }
          : {}),
        anoLetivoRegistro: anoVigente,
        atualizadoEm: agoraIso
      };

      if (editandoId) {
        await updateDoc(doc(db, 'ocorrencias', editandoId), payload);
        setOcorrencias((prev) => prev.map((item) => (item.id === editandoId ? { ...item, ...payload } : item)));
        showToast(
          notificarGestao ? 'Registro atualizado e Gestão (Diretor e Vice) notificada!' : 'Registro atualizado com sucesso!',
          'success'
        );
      } else {
        const novoPayload = {
          ...payload,
          registradoPor: autorNome,
          autorNome,
          criadoEm: agoraIso
        };
        const ref = await addDoc(collection(db, 'ocorrencias'), novoPayload);
        setOcorrencias((prev) => [{ id: ref.id, ...novoPayload } as OcorrenciaDoc, ...prev]);
        showToast(
          notificarGestao
            ? 'Registro salvo e alerta enviado para Diretor e Vice-Diretor!'
            : 'Registro salvo no histórico escolar!',
          'success'
        );
      }
      setModalAberto(false);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar registro.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  const excluirRegistro = async (o: OcorrenciaDoc) => {
    if (!window.confirm(`Deseja excluir este registro de ${o.alunoNome || o.nomeAluno || 'estudante'}?`)) return;
    try {
      await deleteDoc(doc(db, 'ocorrencias', o.id));
      setOcorrencias((prev) => prev.filter((item) => item.id !== o.id));
      if (detalhe?.id === o.id) setDetalhe(null);
      showToast('Registro excluído.', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao excluir registro.', 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Cabeçalho */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-orange-100 text-orange-700 border border-orange-200 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-clipboard-list" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Registros Acadêmicos &amp; Ocorrências · {mostrarHistorico ? 'Todos os Anos' : anoVigente}
            </h2>
            <p className="text-xs text-slate-500">
              Ocorrências disciplinares, atrasos, saídas antecipadas, encaminhamentos e rotina pedagógica.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => carregarDados(true)}
            disabled={syncing}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <i className={`fa-solid fa-arrows-rotate ${syncing ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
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
                className="px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black flex items-center gap-1.5 shadow-2xs cursor-pointer"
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
              <button
                type="button"
                onClick={() => abrirModalNovo('Ocorrência Disciplinar')}
                className="px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <i className="fa-solid fa-plus" />
                <span>Novo Registro</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filtros e Categorias */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {[
            { id: 'todos', label: 'Todos', count: contadores.todos },
            { id: 'disciplina', label: 'Disciplinares', count: contadores.disciplina },
            { id: 'atraso', label: 'Atrasos', count: contadores.atraso },
            { id: 'tutoria', label: 'Tutoria', count: contadores.tutoria },
            { id: 'saidas-dispensas', label: 'Saídas & Dispensas', count: contadores['saidas-dispensas'] },
            { id: 'encaminhamentos', label: 'Encaminhamentos', count: contadores.encaminhamentos },
            { id: 'rotina', label: 'Pedagógico / Rotina', count: contadores.rotina }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAbaCat(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                abaCat === t.id ? 'bg-white text-blue-950 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{t.label}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 text-[10px] font-extrabold text-slate-700">
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por aluno, RA, turma, descrição ou responsável..."
              className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={turmaFiltro}
            onChange={(e) => setTurmaFiltro(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
          >
            <option value="">Todas as Turmas</option>
            {turmasDisponiveis.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={mostrarHistorico}
              onChange={(e) => setMostrarHistorico(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-blue-700"
            />
            <span>Incluir anos anteriores</span>
          </label>
        </div>
      </div>

      {/* Tabela / Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading || (mostrarHistorico && carregandoHistorico) ? (
          <div className="p-12 text-center text-slate-500 text-xs font-bold">
            <i className="fa-solid fa-spinner animate-spin text-xl text-blue-700 mb-2 block" />
            {carregandoHistorico ? 'Carregando histórico completo de anos anteriores...' : 'Carregando registros...'}
          </div>
        ) : visiveis.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <i className="fa-solid fa-clipboard-check text-3xl text-emerald-300" />
            <p className="text-sm font-bold text-slate-700">Nenhum registro encontrado para {mostrarHistorico ? 'os filtros selecionados' : `o ano letivo ${anoVigente}`}.</p>
            <p className="text-xs text-slate-500">
              {!mostrarHistorico ? 'Registros de anos encerrados ficam preservados no histórico.' : 'Tente alterar os filtros.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Estudante</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3">Registrado por</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visiveis.map((o) => {
                    const cat = classificarRegistro(o);
                    const nome = o.alunoNome || o.nomeAluno || 'Estudante';
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-600">
                          {o.data || String(o.criadoEm || '').slice(0, 10) || '—'}
                          {o.horario ? <div className="text-[10px] text-slate-400">{o.horario}</div> : null}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => o.ra && navigateToRoute(`/alunos?ficha=${encodeURIComponent(o.ra)}`)}
                            className="text-left hover:text-blue-700 cursor-pointer"
                          >
                            <div className="font-bold text-slate-900">{nome}</div>
                            <div className="text-[11px] text-slate-500">
                              {o.turma || '—'} {o.ra ? `· RA ${o.ra}` : ''}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${badgeTipoClass(cat)}`}>
                            {o.tipo || o.categoria || 'Registro'}
                          </span>
                        </td>
                        <td className="px-4 py-3 max-w-md">
                          <p className="text-slate-700 line-clamp-2">{o.descricao || '—'}</p>
                          {o.encaminhamento && (
                            <p className="text-[11px] text-blue-700 font-semibold mt-0.5 line-clamp-1">
                              Encaminhamento: {o.encaminhamento}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {o.registradoPor || o.autorNome || '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetalhe(o)}
                              title="Ver detalhes"
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-900 font-bold cursor-pointer"
                            >
                              Ver
                            </button>
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => abrirModalEditar(o)}
                                title="Editar"
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-600 hover:text-amber-800 cursor-pointer"
                              >
                                <i className="fa-solid fa-pen" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => excluirRegistro(o)}
                                title="Excluir"
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 cursor-pointer"
                              >
                                <i className="fa-solid fa-trash" />
                              </button>
                            )}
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
              {visiveis.map((o) => {
                const cat = classificarRegistro(o);
                return (
                  <div key={o.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-slate-900">{o.alunoNome || o.nomeAluno || 'Estudante'}</div>
                        <div className="text-[11px] text-slate-500">
                          {o.turma || '—'} · {o.data || String(o.criadoEm || '').slice(0, 10)}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${badgeTipoClass(cat)}`}>
                        {o.tipo || 'Registro'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 line-clamp-3">{o.descricao}</p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-slate-400 truncate">{o.registradoPor || o.autorNome}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => abrirModalEditar(o)}
                            className="px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold cursor-pointer"
                          >
                            Editar
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => excluirRegistro(o)}
                            className="px-2 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                          >
                            Excluir
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetalhe(o)}
                          className="text-xs font-bold text-blue-700 cursor-pointer"
                        >
                          Ver →
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Paginação */}
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Mostrando <strong>{visiveis.length}</strong> de <strong>{filtrados.length}</strong> registro(s)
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

      {/* Modal Novo / Editar Registro */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">
                {editandoId ? 'Editar Registro Escolar' : 'Novo Registro / Ocorrência'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="w-8 h-8 rounded-lg bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <form onSubmit={salvarRegistro} className="p-5 space-y-4 overflow-y-auto">
              <div className="relative">
                <label className="block text-xs font-bold text-slate-700 mb-1">Estudante *</label>
                {alunoSel ? (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-black text-blue-950">{alunoSel.nome}</div>
                      <div className="text-[11px] text-blue-800">
                        RA: {alunoSel.ra || '—'} · Turma: {alunoSel.turma || '—'}
                      </div>
                    </div>
                    {!editandoId && (
                      <button
                        type="button"
                        onClick={() => {
                          setAlunoSel(null);
                          setBuscaAlunoModal('');
                        }}
                        className="text-xs font-bold text-rose-600 underline cursor-pointer"
                      >
                        Alterar
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      value={buscaAlunoModal}
                      onChange={(e) => setBuscaAlunoModal(e.target.value)}
                      placeholder="Digite o nome, RA ou turma do estudante..."
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {sugestoesAlunos.length > 0 && (
                      <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-52 overflow-y-auto z-20 divide-y divide-slate-100">
                        {sugestoesAlunos.map((a) => (
                          <button
                            key={a.id || a.ra}
                            type="button"
                            onClick={() => {
                              setAlunoSel(a);
                              setBuscaAlunoModal(a.nome || '');
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-blue-50 cursor-pointer"
                          >
                            <div className="text-xs font-bold text-slate-900">{a.nome}</div>
                            <div className="text-[10px] text-slate-500">
                              RA: {a.ra} · Turma: {a.turma || '—'}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tipo / Categoria</label>
                  <select
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                  >
                    {TIPOS_OCORRENCIA.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Gravidade / Atenção</label>
                  <select
                    value={gravidade}
                    onChange={(e) => setGravidade(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                  >
                    <option value="Leve">Leve / Informativo</option>
                    <option value="Média">Média</option>
                    <option value="Grave">Grave / Prioritária</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    value={dataReg}
                    onChange={(e) => setDataReg(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Horário</label>
                  <input
                    type="time"
                    value={horarioReg}
                    onChange={(e) => setHorarioReg(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Descrição detalhada *</label>
                <textarea
                  rows={4}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Relate o fato ocorrido com clareza..."
                  required
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Encaminhamento / Providência</label>
                <textarea
                  rows={2}
                  value={encaminhamento}
                  onChange={(e) => setEncaminhamento(e.target.value)}
                  placeholder="Ex: Contato com responsáveis, orientação com tutor, acompanhamento CGPG..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="button"
                onClick={() => setNotificarGestao((prev) => !prev)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  notificarGestao
                    ? 'bg-rose-50 border-rose-300 text-rose-900 shadow-2xs'
                    : 'bg-slate-50 hover:bg-amber-50/70 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      notificarGestao ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <i className="fa-solid fa-bell text-xs" />
                  </span>
                  <div>
                    <div className="text-xs font-black">
                      {notificarGestao ? 'Gestão (Diretor e Vice) será notificada!' : 'Notificar Gestão (Diretor e Vice-Diretor)'}
                    </div>
                    <div className="text-[11px] opacity-80">
                      Marque se for uma situação importante que precisa chegar imediatamente ao painel da Direção e Vice-Direção.
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                    notificarGestao ? 'bg-rose-600 text-white' : 'bg-white border border-slate-300 text-slate-600'
                  }`}
                >
                  {notificarGestao ? 'Ativado' : 'Ativar'}
                </span>
              </button>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                >
                  {salvando ? 'Salvando...' : editandoId ? 'Salvar Alterações' : 'Registrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detalhes */}
      {detalhe && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-black text-slate-900">{detalhe.tipo || 'Registro Escolar'}</h3>
                <p className="text-[11px] text-slate-500">
                  {detalhe.alunoNome || detalhe.nomeAluno} · {detalhe.turma || '—'} · RA {detalhe.ra || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetalhe(null)}
                className="w-8 h-8 rounded-lg bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Data / Hora</span>
                  <span className="font-bold text-slate-800">
                    {detalhe.data || String(detalhe.criadoEm || '').slice(0, 10)} {detalhe.horario || ''}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Registrado por</span>
                  <span className="font-bold text-slate-800">{detalhe.registradoPor || detalhe.autorNome || '—'}</span>
                </div>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Relato</span>
                <p className="text-slate-800 whitespace-pre-line leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                  {detalhe.descricao || '—'}
                </p>
              </div>
              {detalhe.encaminhamento && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Encaminhamento</span>
                  <p className="text-blue-900 whitespace-pre-line leading-relaxed bg-blue-50 p-3 rounded-xl border border-blue-200">
                    {detalhe.encaminhamento}
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2 flex-wrap">
                  {detalhe.ra && (
                    <button
                      type="button"
                      onClick={() => {
                        const ra = detalhe.ra!;
                        setDetalhe(null);
                        navigateToRoute(`/alunos?ficha=${encodeURIComponent(ra)}`);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-blue-50 text-blue-900 border border-blue-200 font-bold cursor-pointer"
                    >
                      Abrir Dossiê do Aluno
                    </button>
                  )}
                  {isGestao && (
                    <button
                      type="button"
                      onClick={() => {
                        const reg = detalhe;
                        setDetalhe(null);
                        abrirModalEditar(reg);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 font-bold cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-pen mr-1.5" />
                      Editar
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => excluirRegistro(detalhe)}
                      className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-bold cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-trash mr-1.5" />
                      Excluir
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer"
                >
                  <i className="fa-solid fa-print mr-1.5" />
                  Imprimir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <AtrasosMassaModal
        aberto={modalAtrasosMassa}
        onFechar={() => setModalAtrasosMassa(false)}
        alunos={alunos}
        onAtrasosSalvos={(novos) => {
          setOcorrencias((prev) => [...novos, ...prev]);
          setHistoricoOcorrencias((prev) => (prev ? [...novos, ...prev] : null));
        }}
      />

      <OcorrenciaColetivaModal
        aberto={modalOcorrenciaColetiva}
        onFechar={() => setModalOcorrenciaColetiva(false)}
        alunos={alunos}
        onRegistrosSalvos={(novos) => {
          setOcorrencias((prev) => [...novos, ...prev]);
          setHistoricoOcorrencias((prev) => (prev ? [...novos, ...prev] : null));
        }}
      />

      <TutoriaColetivaModal
        aberto={modalTutoriaColetiva}
        onFechar={() => setModalTutoriaColetiva(false)}
        alunos={alunos}
        onTutoriaSalva={(novos) => {
          setOcorrencias((prev) => [...novos, ...prev]);
          setHistoricoOcorrencias((prev) => (prev ? [...novos, ...prev] : null));
        }}
      />
    </div>
  );
}

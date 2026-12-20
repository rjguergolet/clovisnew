import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, deleteDoc, doc } from '../lib/database';
import { normalizarCargo, obterUsuarioAtivoCompleto } from '../modules/authHelper';
import {
  showToast,
  usuarioEAlvoDoRecado,
  usuarioDeuCienteRecado,
  obterRoleAtual
} from '../modules/modernRuntimeBridge';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';

interface RecadoItem {
  id: string;
  titulo: string;
  mensagem: string;
  categoria?: string;
  prioridade?: string;
  fixado?: boolean;
  arquivado?: boolean;
  autorNome?: string;
  autorCargo?: string;
  autorEmail?: string;
  destinatarios?: string;
  destinatarios_tipo?: string;
  destinatarios_cargos?: string[];
  destinatarios_especificos?: Array<{ nome?: string; email?: string }>;
  cientes?: Array<{ nome?: string; email?: string; cargo?: string; data?: string }>;
  criadoEm?: string;
  data?: string;
  anoLetivo?: number;
}

const CATEGORIAS_MURAL = [
  'Direção & Gestão',
  'Pedagógico / CGPG',
  'Apoio ao Currículo (PAAC)',
  'Urgência / Imediato',
  'Reunião / Formação',
  'Eventos & Projetos PEI',
  'Geral'
];

const CARGOS_DESTINO = [
  { value: 'DIRETOR', label: 'Direção' },
  { value: 'VICE_DIRETOR', label: 'Vice-Direção' },
  { value: 'CGPG', label: 'CGPG / Coordenação' },
  { value: 'PAAC', label: 'PAAC' },
  { value: 'SENIOR_GOE', label: 'Sênior / GOE' },
  { value: 'SECRETARIA', label: 'Secretaria' },
  { value: 'PROFESSOR', label: 'Professores' },
  { value: 'PROF_AEE', label: 'Prof. AEE' },
  { value: 'PROF_RECOMPOSICAO', label: 'Prof. Recomposição' }
];

const GESTAO_ROLES = new Set(['DIRETOR', 'VICE_DIRETOR', 'SENIOR_GOE', 'CGPG', 'CGPCG', 'PAAC', 'PROFESSOR_PAAC']);

function formatarDataHoraBr(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function MuralPage() {
  const [recados, setRecados] = useState<RecadoItem[]>(() =>
    typeof window !== 'undefined' && Array.isArray((window as any).muralRecadosCache)
      ? (window as any).muralRecadosCache
      : []
  );
  const [loading, setLoading] = useState<boolean>(() => recados.length === 0);
  const [syncing, setSyncing] = useState(false);

  const [aba, setAba] = useState<'ativos' | 'urgentes' | 'pendentes' | 'arquivados'>('ativos');
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas');
  const [busca, setBusca] = useState('');
  const [layout, setLayout] = useState<'grid' | 'feed'>('grid');
  const [cientesAbertoId, setCientesAbertoId] = useState<string | null>(null);

  // Modal Novo/Editar Recado
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [categoria, setCategoria] = useState('Direção & Gestão');
  const [prioridade, setPrioridade] = useState<'normal' | 'importante' | 'urgente'>('normal');
  const [fixado, setFixado] = useState(false);
  const [destTipo, setDestTipo] = useState<'todos' | 'cargos'>('todos');
  const [destCargos, setDestCargos] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);

  const roleNorm = normalizarCargo(obterRoleAtual());
  const isReadOnly = roleNorm === 'SUPERVISOR_ENSINO';
  const podePublicar = !isReadOnly && GESTAO_ROLES.has(roleNorm);
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  const carregarRecados = useCallback(async (force = false) => {
    if (force) setSyncing(true);
    try {
      const snap = await getDocs(collection(db, 'mural_recados_memoria'));
      const lista: RecadoItem[] = [];
      snap.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        lista.push({ ...data, id: d.id || data.id });
      });
      lista.sort((a, b) => {
        if (Boolean(a.fixado) !== Boolean(b.fixado)) return a.fixado ? -1 : 1;
        const da = new Date(a.criadoEm || a.data || 0).getTime();
        const dbTime = new Date(b.criadoEm || b.data || 0).getTime();
        return dbTime - da;
      });
      setRecados(lista);
      if (typeof window !== 'undefined') (window as any).muralRecadosCache = lista;
      if (force) showToast('Mural atualizado com sucesso!', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao carregar mural de recados.', 'error');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    carregarRecados(false);
  }, [carregarRecados]);

  const metricas = useMemo(() => {
    let ativos = 0;
    let fixados = 0;
    let pendentes = 0;
    let arquivados = 0;
    for (const r of recados) {
      if (r.arquivado) {
        arquivados++;
      } else {
        ativos++;
        if (r.fixado) fixados++;
        if (usuarioEAlvoDoRecado(r, usuarioAtivo) && !usuarioDeuCienteRecado(r, usuarioAtivo)) {
          pendentes++;
        }
      }
    }
    return { ativos, fixados, pendentes, arquivados };
  }, [recados, usuarioAtivo]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return recados.filter((r) => {
      if (aba === 'arquivados') {
        if (!r.arquivado) return false;
      } else {
        if (r.arquivado) return false;
        if (aba === 'urgentes') {
          const prio = String(r.prioridade || '').toLowerCase();
          const cat = String(r.categoria || '').toLowerCase();
          if (prio !== 'urgente' && !cat.includes('urgênc') && !cat.includes('urgenc')) return false;
        }
        if (aba === 'pendentes') {
          if (!usuarioEAlvoDoRecado(r, usuarioAtivo) || usuarioDeuCienteRecado(r, usuarioAtivo)) return false;
        }
      }

      if (categoriaFiltro !== 'todas' && String(r.categoria || 'Geral') !== categoriaFiltro) {
        return false;
      }

      if (q) {
        const hay = `${r.titulo || ''} ${r.mensagem || ''} ${r.autorNome || ''} ${r.categoria || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recados, aba, categoriaFiltro, busca, usuarioAtivo]);

  const abrirModalNovo = () => {
    setEditandoId(null);
    setTitulo('');
    setMensagem('');
    setCategoria('Direção & Gestão');
    setPrioridade('normal');
    setFixado(false);
    setDestTipo('todos');
    setDestCargos([]);
    setModalAberto(true);
  };

  const abrirModalEditar = (r: RecadoItem) => {
    setEditandoId(r.id);
    setTitulo(r.titulo || '');
    setMensagem(r.mensagem || '');
    setCategoria(r.categoria || 'Geral');
    setPrioridade((String(r.prioridade || 'normal').toLowerCase() as any) || 'normal');
    setFixado(Boolean(r.fixado));
    if (r.destinatarios_tipo === 'cargos' && Array.isArray(r.destinatarios_cargos) && r.destinatarios_cargos.length > 0) {
      setDestTipo('cargos');
      setDestCargos(r.destinatarios_cargos);
    } else {
      setDestTipo('todos');
      setDestCargos([]);
    }
    setModalAberto(true);
  };

  const salvarRecado = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() || !mensagem.trim()) {
      showToast('Preencha o título e a mensagem do recado.', 'warning');
      return;
    }
    setSalvando(true);
    try {
      // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
      const payload: Record<string, any> = {
        titulo: titulo.trim(),
        mensagem: mensagem.trim(),
        categoria,
        prioridade,
        fixado,
        destinatarios_tipo: destTipo,
        destinatarios_cargos: destTipo === 'cargos' ? destCargos : [],
        destinatarios:
          destTipo === 'cargos' && destCargos.length > 0
            ? destCargos.join(', ')
            : 'Toda a Equipe Escolar (Geral)',
        atualizadoEm: new Date().toISOString()
      };

      if (editandoId) {
        await updateDoc(doc(db, 'mural_recados_memoria', editandoId), payload);
        setRecados((prev) => prev.map((r) => (r.id === editandoId ? { ...r, ...payload } : r)));
        showToast('Recado atualizado com sucesso!', 'success');
      } else {
        const novoPayload = {
          ...payload,
          arquivado: false,
          cientes: [],
          autorNome: usuarioAtivo?.nome || usuarioAtivo?.email || 'Gestão Escolar',
          autorCargo: roleNorm,
          autorEmail: usuarioAtivo?.email || '',
          criadoEm: new Date().toISOString(),
          anoLetivo: obterAnoLetivoVigente()
        };
        const ref = await addDoc(collection(db, 'mural_recados_memoria'), novoPayload);
        setRecados((prev) => [{ id: ref.id, ...novoPayload } as unknown as RecadoItem, ...prev]);
        showToast('Recado publicado no mural!', 'success');
      }
      setModalAberto(false);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar recado.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  const confirmarCiencia = async (recado: RecadoItem) => {
    if (isReadOnly) return;
    const listaAtual = Array.isArray(recado.cientes) ? [...recado.cientes] : [];
    const emailMeu = String(usuarioAtivo?.email || '').toLowerCase().trim();
    if (!listaAtual.some((c) => String(c?.email || '').toLowerCase().trim() === emailMeu && emailMeu)) {
      listaAtual.push({
        nome: usuarioAtivo?.nome || usuarioAtivo?.email || 'Usuário',
        email: usuarioAtivo?.email || '',
        cargo: roleNorm,
        data: new Date().toISOString()
      });
    }
    try {
      await updateDoc(doc(db, 'mural_recados_memoria', recado.id), { cientes: listaAtual });
      setRecados((prev) => prev.map((r) => (r.id === recado.id ? { ...r, cientes: listaAtual } : r)));
      showToast('Ciência confirmada!', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao confirmar ciência.', 'error');
    }
  };

  const alternarFixar = async (recado: RecadoItem) => {
    const next = !recado.fixado;
    try {
      await updateDoc(doc(db, 'mural_recados_memoria', recado.id), { fixado: next });
      setRecados((prev) =>
        prev
          .map((r) => (r.id === recado.id ? { ...r, fixado: next } : r))
          .sort((a, b) => (Boolean(a.fixado) !== Boolean(b.fixado) ? (a.fixado ? -1 : 1) : 0))
      );
      showToast(next ? 'Recado fixado no topo.' : 'Recado desafixado.', 'info', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao atualizar.', 'error');
    }
  };

  const alternarArquivar = async (recado: RecadoItem) => {
    const next = !recado.arquivado;
    try {
      await updateDoc(doc(db, 'mural_recados_memoria', recado.id), { arquivado: next });
      setRecados((prev) => prev.map((r) => (r.id === recado.id ? { ...r, arquivado: next } : r)));
      showToast(next ? 'Recado arquivado.' : 'Recado restaurado para Ativos.', 'info', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao arquivar recado.', 'error');
    }
  };

  const excluirRecado = async (recado: RecadoItem) => {
    if (!window.confirm(`Deseja excluir permanentemente o recado "${recado.titulo}"?`)) return;
    try {
      await deleteDoc(doc(db, 'mural_recados_memoria', recado.id));
      setRecados((prev) => prev.filter((r) => r.id !== recado.id));
      showToast('Recado excluído.', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao excluir recado.', 'error');
    }
  };

  const toggleCargo = (cargoVal: string) => {
    setDestCargos((prev) => (prev.includes(cargoVal) ? prev.filter((c) => c !== cargoVal) : [...prev, cargoVal]));
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Cabeçalho Institucional */}
      <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-950 text-white p-5 rounded-2xl shadow-sm border border-blue-900">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 flex items-center justify-center text-xl shrink-0">
              <i className="fa-solid fa-bullhorn" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">Mural de Recados da Gestão</h2>
              <p className="text-xs text-blue-200 mt-0.5">
                Canal oficial de comunicados, avisos e confirmações de ciência da EE Prof. Clóvis de Lucca.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => carregarRecados(true)}
              disabled={syncing}
              className="px-3.5 py-2 rounded-xl bg-blue-800/80 hover:bg-blue-700 text-blue-100 border border-blue-600/70 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <i className={`fa-solid fa-arrows-rotate text-cyan-300 ${syncing ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>

            {podePublicar && (
              <button
                type="button"
                onClick={abrirModalNovo}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <i className="fa-solid fa-plus-circle" />
                <span>Novo Recado</span>
              </button>
            )}
          </div>
        </div>

        {/* Métricas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-blue-800/80">
          <div className="bg-blue-950/70 border border-blue-800 rounded-xl p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-sm">
              <i className="fa-solid fa-envelope-open-text" />
            </div>
            <div>
              <div className="text-lg font-black leading-none">{metricas.ativos}</div>
              <div className="text-[10px] font-bold uppercase text-blue-200 mt-0.5">Recados Ativos</div>
            </div>
          </div>

          <div className="bg-blue-950/70 border border-blue-800 rounded-xl p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center text-sm">
              <i className="fa-solid fa-thumbtack" />
            </div>
            <div>
              <div className="text-lg font-black text-amber-300 leading-none">{metricas.fixados}</div>
              <div className="text-[10px] font-bold uppercase text-blue-200 mt-0.5">Fixados Topo</div>
            </div>
          </div>

          <div className="bg-blue-950/70 border border-blue-800 rounded-xl p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-500/20 text-rose-300 flex items-center justify-center text-sm">
              <i className="fa-solid fa-bell" />
            </div>
            <div>
              <div className="text-lg font-black text-rose-300 leading-none">{metricas.pendentes}</div>
              <div className="text-[10px] font-bold uppercase text-blue-200 mt-0.5">Pendentes Ciência</div>
            </div>
          </div>

          <div className="bg-blue-950/70 border border-blue-800 rounded-xl p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-purple-500/20 text-purple-300 flex items-center justify-center text-sm">
              <i className="fa-solid fa-box-archive" />
            </div>
            <div>
              <div className="text-lg font-black text-purple-200 leading-none">{metricas.arquivados}</div>
              <div className="text-[10px] font-bold uppercase text-blue-200 mt-0.5">Arquivados</div>
            </div>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {[
            { id: 'ativos', label: 'Ativos', count: metricas.ativos, icon: 'fa-solid fa-message text-cyan-600' },
            { id: 'urgentes', label: 'Urgentes', icon: 'fa-solid fa-triangle-exclamation text-rose-500' },
            { id: 'pendentes', label: 'Pendentes Ciência', count: metricas.pendentes, icon: 'fa-solid fa-circle-exclamation text-amber-500' },
            { id: 'arquivados', label: 'Arquivados', count: metricas.arquivados, icon: 'fa-solid fa-box-archive text-purple-600' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                aba === t.id ? 'bg-white text-blue-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className={t.icon} />
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 text-[10px] font-extrabold text-slate-700">
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:max-w-xl">
          <select
            value={categoriaFiltro}
            onChange={(e) => setCategoriaFiltro(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="todas">Todas as Categorias</option>
            {CATEGORIAS_MURAL.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="relative flex-1">
            <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar comunicados..."
              className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="hidden sm:flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setLayout('grid')}
              className={`p-1.5 rounded-lg text-xs cursor-pointer ${
                layout === 'grid' ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-500'
              }`}
              title="Grade 2 colunas"
            >
              <i className="fa-solid fa-table-columns" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('feed')}
              className={`p-1.5 rounded-lg text-xs cursor-pointer ${
                layout === 'feed' ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-500'
              }`}
              title="Feed 1 coluna"
            >
              <i className="fa-solid fa-bars" />
            </button>
          </div>
        </div>
      </div>

      {/* Lista de Recados */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs font-bold">
          <i className="fa-solid fa-spinner animate-spin text-xl text-blue-700 mb-2 block" />
          Carregando comunicados do mural...
        </div>
      ) : filtrados.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
          <i className="fa-solid fa-inbox text-3xl text-slate-300" />
          <p className="text-sm font-bold text-slate-700">Nenhum recado encontrado neste filtro.</p>
          <p className="text-xs text-slate-500">Altere a aba ou limpe a busca para ver todos os comunicados.</p>
        </div>
      ) : (
        <div className={layout === 'grid' ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start' : 'space-y-4'}>
          {filtrados.map((r) => {
            const prio = String(r.prioridade || 'normal').toLowerCase();
            const isUrgente = prio === 'urgente';
            const isImportante = prio === 'importante';
            const jaCiente = usuarioDeuCienteRecado(r, usuarioAtivo);
            const souAlvo = usuarioEAlvoDoRecado(r, usuarioAtivo);
            const cientesLista = Array.isArray(r.cientes) ? r.cientes : [];

            return (
              <article
                key={r.id}
                className={`bg-white rounded-2xl border shadow-xs overflow-hidden transition ${
                  isUrgente
                    ? 'border-rose-300 ring-1 ring-rose-100'
                    : r.fixado
                    ? 'border-amber-300'
                    : 'border-slate-200'
                }`}
              >
                <div className="p-4 sm:p-5 space-y-3">
                  {/* Tags */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {r.fixado && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black uppercase">
                          <i className="fa-solid fa-thumbtack mr-1" />
                          Fixado
                        </span>
                      )}
                      {isUrgente && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black uppercase">
                          Urgente
                        </span>
                      )}
                      {isImportante && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-300 text-[10px] font-black uppercase">
                          Importante
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {r.categoria || 'Geral'}
                      </span>
                    </div>

                    {podePublicar && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => alternarFixar(r)}
                          title={r.fixado ? 'Desafixar' : 'Fixar no topo'}
                          className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center cursor-pointer ${
                            r.fixado ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500 hover:text-amber-700'
                          }`}
                        >
                          <i className="fa-solid fa-thumbtack" />
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirModalEditar(r)}
                          title="Editar recado"
                          className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-800 text-xs flex items-center justify-center cursor-pointer"
                        >
                          <i className="fa-solid fa-pen" />
                        </button>
                        <button
                          type="button"
                          onClick={() => alternarArquivar(r)}
                          title={r.arquivado ? 'Restaurar' : 'Arquivar'}
                          className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 hover:bg-purple-100 hover:text-purple-800 text-xs flex items-center justify-center cursor-pointer"
                        >
                          <i className={r.arquivado ? 'fa-solid fa-box-open' : 'fa-solid fa-box-archive'} />
                        </button>
                        <button
                          type="button"
                          onClick={() => excluirRecado(r)}
                          title="Excluir"
                          className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 hover:bg-rose-100 hover:text-rose-700 text-xs flex items-center justify-center cursor-pointer"
                        >
                          <i className="fa-solid fa-trash" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Título e corpo */}
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 leading-snug">{r.titulo}</h3>
                    <p className="text-xs sm:text-sm text-slate-700 mt-1.5 whitespace-pre-line leading-relaxed">
                      {r.mensagem}
                    </p>
                  </div>

                  {/* Metadados */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    <span className="font-bold text-slate-700">
                      <i className="fa-solid fa-user-tie mr-1 text-blue-700" />
                      {r.autorNome || 'Gestão'}
                    </span>
                    <span>
                      <i className="fa-regular fa-clock mr-1" />
                      {formatarDataHoraBr(r.criadoEm || r.data)}
                    </span>
                    <span>
                      <i className="fa-solid fa-users mr-1 text-cyan-700" />
                      {r.destinatarios || 'Toda a Equipe'}
                    </span>
                  </div>

                  {/* Ação de Ciência */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setCientesAbertoId((prev) => (prev === r.id ? null : r.id))}
                      className="text-xs font-bold text-slate-600 hover:text-blue-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <i className="fa-solid fa-check-double text-emerald-600" />
                      <span>{cientesLista.length} ciência(s) registrada(s)</span>
                      <i className={`fa-solid fa-chevron-${cientesAbertoId === r.id ? 'up' : 'down'} text-[10px]`} />
                    </button>

                    {!r.arquivado && souAlvo && (
                      jaCiente ? (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5">
                          <i className="fa-solid fa-circle-check" />
                          Ciente
                        </span>
                      ) : !isReadOnly ? (
                        <button
                          type="button"
                          onClick={() => confirmarCiencia(r)}
                          className="px-3.5 py-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="fa-solid fa-check" />
                          Dar Ciência
                        </button>
                      ) : null
                    )}
                  </div>

                  {cientesAbertoId === r.id && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="text-[11px] font-extrabold uppercase text-slate-500">Quem confirmou ciência</div>
                      {cientesLista.length === 0 ? (
                        <p className="text-xs text-slate-500">Nenhuma confirmação ainda.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {cientesLista.map((c, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700"
                            >
                              {c.nome || c.email} {c.data ? `· ${formatarDataHoraBr(c.data)}` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Recado */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">
                {editandoId ? 'Editar Recado do Mural' : 'Publicar Novo Recado'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="w-8 h-8 rounded-lg bg-slate-200/70 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <form onSubmit={salvarRecado} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Título do Comunicado *</label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex: Reunião de Alinhamento Pedagógico"
                  required
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {CATEGORIAS_MURAL.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Prioridade</label>
                  <select
                    value={prioridade}
                    onChange={(e) => setPrioridade(e.target.value as any)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="normal">Normal</option>
                    <option value="importante">Importante</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mensagem *</label>
                <textarea
                  rows={5}
                  value={mensagem}
                  onChange={(e) => setMensagem(e.target.value)}
                  placeholder="Escreva as orientações ou comunicado completo..."
                  required
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">Destinatários</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setDestTipo('todos')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      destTipo === 'todos' ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Toda a Equipe
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestTipo('cargos')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      destTipo === 'cargos' ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Cargos Específicos
                  </button>
                </div>

                {destTipo === 'cargos' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {CARGOS_DESTINO.map((c) => {
                      const sel = destCargos.includes(c.value);
                      return (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => toggleCargo(c.value)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                            sel ? 'bg-cyan-100 text-blue-950 border-cyan-400' : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fixado}
                  onChange={(e) => setFixado(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-700"
                />
                <span>Fixar comunicado no topo do mural</span>
              </label>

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
                  {salvando ? 'Salvando...' : editandoId ? 'Salvar Alterações' : 'Publicar Recado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

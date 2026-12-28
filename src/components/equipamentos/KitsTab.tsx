import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Edit3,
  Layers,
  Lock,
  Plus,
  Search,
  Square,
  Trash2,
  X
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  CATEGORIAS_EQUIPAMENTO,
  EquipamentoItem,
  EquipamentoKit
} from '../../modules/equipamentosTypes';

export interface OcupacaoItemHoje {
  solicitante: string;
  turmaOuSala: string;
  retirado: boolean;
  viaKitNome?: string;
}

interface KitsTabProps {
  kits: EquipamentoKit[];
  itens: EquipamentoItem[];
  ocupacaoHoje?: Record<string, OcupacaoItemHoje>;
  isOperador: boolean;
  isGestao: boolean;
  isSomenteLeitura: boolean;
  onAgendarKit: (kit: EquipamentoKit) => void;
  onSubstituirItem: (item: EquipamentoItem, kitIdFiltro?: string) => void;
  onAtualizado: (msg?: string) => void;
}

const EMPTY_KIT = {
  nome: '',
  descricao: '',
  categoria: 'Chromebooks',
  totalItens: 1,
  itensIds: [] as string[],
  status: 'Ativo' as 'Ativo' | 'Inativo'
};

export default function KitsTab({
  kits,
  itens,
  ocupacaoHoje = {},
  isOperador,
  isGestao,
  isSomenteLeitura,
  onAgendarKit,
  onSubstituirItem,
  onAtualizado
}: KitsTabProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_KIT });
  const [buscaItem, setBuscaItem] = useState('');
  const [ocultarEmOutrosKits, setOcultarEmOutrosKits] = useState(true);
  const [filtrarCategoriaModal, setFiltrarCategoriaModal] = useState('TODAS');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [kitExcluir, setKitExcluir] = useState<EquipamentoKit | null>(null);
  const [kitsExpandidos, setKitsExpandidos] = useState<Record<string, boolean>>({});

  const itensMap = useMemo(() => new Map(itens.map((it) => [it.id, it])), [itens]);

  // Mapa: itemId -> nomes de kits aos quais pertence
  const kitsPorItemMap = useMemo(() => {
    const map = new Map<string, Array<{ id: string; nome: string }>>();
    for (const k of kits) {
      for (const id of k.itensIds || []) {
        const arr = map.get(id) || [];
        arr.push({ id: k.id, nome: k.nome });
        map.set(id, arr);
      }
    }
    return map;
  }, [kits]);

  const abrirNovo = () => {
    setEditandoId(null);
    setForm({ ...EMPTY_KIT, itensIds: [] });
    setBuscaItem('');
    setFiltrarCategoriaModal('TODAS');
    setOcultarEmOutrosKits(true);
    setErro('');
    setModalAberto(true);
  };

  const abrirEdicao = (k: EquipamentoKit) => {
    setEditandoId(k.id);
    const linkedIds = Array.isArray(k.itensIds) ? [...k.itensIds] : [];
    setForm({
      nome: k.nome,
      descricao: k.descricao || '',
      categoria: k.categoria || 'Chromebooks',
      totalItens: linkedIds.length > 0 ? linkedIds.length : k.totalItens || 1,
      itensIds: linkedIds,
      status: k.status === 'Inativo' ? 'Inativo' : 'Ativo'
    });
    setBuscaItem('');
    setFiltrarCategoriaModal('TODAS');
    setOcultarEmOutrosKits(false);
    setErro('');
    setModalAberto(true);
  };

  const selectedSet = useMemo(() => new Set(form.itensIds), [form.itensIds]);

  const itensCandidatosModal = useMemo(() => {
    const q = buscaItem.trim().toLowerCase();
    return itens
      .filter((it) => {
        const jaSelecionado = selectedSet.has(it.id);
        if (!jaSelecionado && (it.usoPermanente || it.statusEquipamento !== 'Ativo')) {
          return false;
        }
        if (filtrarCategoriaModal !== 'TODAS' && it.categoria !== filtrarCategoriaModal) {
          return jaSelecionado;
        }
        if (ocultarEmOutrosKits && !jaSelecionado) {
          const outros = (kitsPorItemMap.get(it.id) || []).filter((k) => k.id !== editandoId);
          if (outros.length > 0) return false;
        }
        if (q) {
          const hay = `${it.nome} ${it.modelo} ${it.fabricante} ${it.patrimonio} ${it.numeroSerie} ${it.categoria} ${it.localizacao}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aSel = selectedSet.has(a.id) ? 0 : 1;
        const bSel = selectedSet.has(b.id) ? 0 : 1;
        if (aSel !== bSel) return aSel - bSel;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [itens, buscaItem, filtrarCategoriaModal, ocultarEmOutrosKits, kitsPorItemMap, editandoId, selectedSet]);

  const toggleItemNoKit = (itemId: string) => {
    setForm((prev) => {
      const exists = prev.itensIds.includes(itemId);
      const nextIds = exists ? prev.itensIds.filter((id) => id !== itemId) : [...prev.itensIds, itemId];
      return {
        ...prev,
        itensIds: nextIds,
        totalItens: nextIds.length > 0 ? nextIds.length : prev.totalItens
      };
    });
  };

  const selecionarVisiveisModal = () => {
    const ativosVisiveis = itensCandidatosModal
      .filter((it) => !it.usoPermanente && it.statusEquipamento === 'Ativo')
      .map((it) => it.id);
    setForm((prev) => {
      const merged = Array.from(new Set([...prev.itensIds, ...ativosVisiveis])).slice(0, 500);
      return {
        ...prev,
        itensIds: merged,
        totalItens: merged.length > 0 ? merged.length : prev.totalItens
      };
    });
  };

  const limparSelecaoModal = () => {
    setForm((prev) => ({
      ...prev,
      itensIds: [],
      totalItens: 1
    }));
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!form.nome.trim()) {
      setErro('Informe o nome do kit.');
      return;
    }
    if (form.itensIds.length === 0) {
      setErro('Selecione ao menos 1 equipamento real do inventário para compor este kit (para ativar o bloqueio individual).');
      return;
    }
    setSalvando(true);
    try {
      const url = editandoId ? `/api/equipamentos/kits/${editandoId}` : '/api/equipamentos/kits';
      const method = editandoId ? 'PUT' : 'POST';
      const resp = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ...form,
          totalItens: form.itensIds.length > 0 ? form.itensIds.length : form.totalItens
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || 'Erro ao salvar kit.');
        return;
      }
      setModalAberto(false);
      onAtualizado(editandoId ? 'Kit atualizado com sucesso.' : 'Kit cadastrado com equipamentos vinculados.');
    } catch {
      setErro('Erro de conexão ao salvar kit.');
    } finally {
      setSalvando(false);
    }
  };

  const excluirKit = async () => {
    if (!kitExcluir) return;
    const resp = await fetch(`/api/equipamentos/kits/${kitExcluir.id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (resp.ok) {
      setKitExcluir(null);
      onAtualizado('Kit excluído com sucesso.');
    }
  };

  const toggleExpandirKit = (kitId: string) => {
    setKitsExpandidos((prev) => ({ ...prev, [kitId]: !prev[kitId] }));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-700" />
            Kits & Carrinhos de Equipamentos ({kits.length})
          </h3>
          <p className="text-xs text-slate-500">
            Cada equipamento vinculado ao kit fica bloqueado individualmente durante reservas e pode ser substituído em caso de avaria
          </p>
        </div>
        {isOperador && !isSomenteLeitura && (
          <button
            type="button"
            onClick={abrirNovo}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo Kit
          </button>
        )}
      </div>

      {kits.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
          <Layers className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-extrabold text-slate-800">Nenhum kit cadastrado ainda</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Monte seus carrinhos e conjuntos vinculando os equipamentos reais do inventário para controlar bloqueios individuais e substituições.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {kits.map((kit) => {
            const listaItens = kit.itensResumo || [];
            const itensProblema = listaItens.filter((it) => it.usoPermanente || it.statusEquipamento !== 'Ativo');
            const itensOcupados = listaItens.filter((it) => Boolean(ocupacaoHoje[it.id]));
            const kitOcupadoHoje = ocupacaoHoje[kit.id];
            const expandido = Boolean(kitsExpandidos[kit.id]);
            const itensVisiveisCard = expandido ? listaItens : listaItens.slice(0, 5);

            return (
              <div
                key={kit.id}
                className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-4 ${
                  kit.status === 'Inativo'
                    ? 'border-slate-200 opacity-70'
                    : itensProblema.length > 0
                    ? 'border-amber-300'
                    : 'border-slate-200 hover:border-cyan-400'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                          kit.status === 'Inativo'
                            ? 'bg-slate-200 text-slate-600'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {kit.status}
                      </span>
                      {kitOcupadoHoje && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-cyan-100 text-cyan-800 inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          {kitOcupadoHoje.retirado ? 'Em uso hoje' : 'Reservado hoje'}
                        </span>
                      )}
                      {itensProblema.length > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-rose-100 text-rose-800 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          {itensProblema.length} avaria/manut.
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isOperador && !isSomenteLeitura && (
                        <button
                          type="button"
                          onClick={() => abrirEdicao(kit)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                          title="Editar kit e equipamentos"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {isGestao && !isSomenteLeitura && (
                        <button
                          type="button"
                          onClick={() => setKitExcluir(kit)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Excluir kit"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-extrabold text-slate-900">{kit.nome}</div>
                    <div className="text-xs font-bold text-cyan-700 mt-0.5">
                      {listaItens.length > 0 ? `${listaItens.length} equipamentos vinculados` : `${kit.totalItens} itens (legado)`} ·{' '}
                      {kit.categoria}
                    </div>
                  </div>

                  {kit.descricao && <p className="text-xs text-slate-600 leading-relaxed">{kit.descricao}</p>}

                  {/* Lista real dos equipamentos dentro do kit */}
                  {listaItens.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600 px-1">
                        <span>Equipamentos no Kit</span>
                        {itensOcupados.length > 0 && (
                          <span className="text-cyan-700">{itensOcupados.length} bloqueado(s) hoje</span>
                        )}
                      </div>
                      <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
                        {itensVisiveisCard.map((resumoItem) => {
                          const oc = ocupacaoHoje[resumoItem.id];
                          const indisponivel = resumoItem.usoPermanente || resumoItem.statusEquipamento !== 'Ativo';
                          const fullItem = itensMap.get(resumoItem.id);
                          return (
                            <div
                              key={resumoItem.id}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                indisponivel
                                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                                  : oc
                                  ? 'bg-cyan-50 border-cyan-200 text-cyan-950'
                                  : 'bg-white border-slate-200 text-slate-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold truncate">
                                  {resumoItem.nome}{' '}
                                  {(resumoItem.patrimonio || resumoItem.numeroSerie) && (
                                    <span className="font-mono text-[10px] opacity-80">
                                      [{resumoItem.patrimonio || resumoItem.numeroSerie}]
                                    </span>
                                  )}
                                </div>
                                {indisponivel && (
                                  <div className="text-[10px] font-extrabold text-rose-700">
                                    Status: {resumoItem.usoPermanente ? 'Uso Permanente' : resumoItem.statusEquipamento}
                                  </div>
                                )}
                                {!indisponivel && oc && (
                                  <div className="text-[10px] font-bold text-cyan-800 truncate">
                                    {oc.retirado ? 'Emprestado' : 'Reservado'}: {oc.solicitante}
                                  </div>
                                )}
                              </div>
                              {isOperador && !isSomenteLeitura && fullItem && (
                                <button
                                  type="button"
                                  onClick={() => onSubstituirItem(fullItem, kit.id)}
                                  title="Substituir este equipamento no kit e nas reservas"
                                  className={`px-2 py-1 rounded-md text-[10px] font-extrabold shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                                    indisponivel
                                      ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-xs'
                                      : 'bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-900'
                                  }`}
                                >
                                  <ArrowLeftRight className="w-3 h-3" />
                                  Substituir
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {listaItens.length > 5 && (
                        <button
                          type="button"
                          onClick={() => toggleExpandirKit(kit.id)}
                          className="w-full pt-1 text-[11px] font-bold text-cyan-700 hover:text-cyan-900 flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {expandido ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              Recolher lista
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              Ver todos os {listaItens.length} equipamentos
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                      Este kit ainda não tem equipamentos específicos vinculados. Clique em <strong>Editar</strong> para vincular os itens do inventário e ativar o bloqueio individual.
                    </div>
                  )}
                </div>

                {kit.status !== 'Inativo' && !isSomenteLeitura && (
                  <div className="space-y-1.5">
                    {itensProblema.length > 0 && (
                      <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        Substitua o(s) {itensProblema.length} item(ns) com avaria/manutenção antes de fazer novas reservas deste kit.
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={itensProblema.length > 0}
                      onClick={() => onAgendarKit(kit)}
                      className="w-full py-2 rounded-xl bg-cyan-50 hover:bg-cyan-600 text-cyan-800 hover:text-white border border-cyan-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Agendar este Kit
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Criar/Editar Kit com Seleção Real de Equipamentos */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {editandoId ? 'Editar Kit & Equipamentos Vinculados' : 'Novo Kit de Equipamentos'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Vincule os equipamentos exatos que compõem este kit para bloqueio automático individual quando emprestado
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={salvar} className="p-5 overflow-y-auto space-y-4">
              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {erro}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nome do Kit *</label>
                  <input
                    type="text"
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    placeholder="Ex: CHROMEBOOK 1, Kit tablets 02, ACESSA"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value === 'Inativo' ? 'Inativo' : 'Ativo' })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                  >
                    <option value="Ativo">Ativo (Liberado)</option>
                    <option value="Inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={form.categoria}
                    onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                  >
                    {CATEGORIAS_EQUIPAMENTO.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Descrição / Observações</label>
                  <input
                    type="text"
                    value={form.descricao}
                    onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                    placeholder="Ex: Carrinho móvel 01 da Sala TI"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Seletor real de equipamentos que compõem o kit */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      Equipamentos no Kit ({form.itensIds.length} selecionado(s))
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Marque os equipamentos reais que integram este kit
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={selecionarVisiveisModal}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      Selecionar visíveis
                    </button>
                    {form.itensIds.length > 0 && (
                      <button
                        type="button"
                        onClick={limparSelecaoModal}
                        className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-[11px] font-bold text-rose-700 cursor-pointer"
                      >
                        Limpar ({form.itensIds.length})
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="relative sm:col-span-2">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={buscaItem}
                      onChange={(e) => setBuscaItem(e.target.value)}
                      placeholder="Filtrar por nome, patrimônio, série ou local..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                    />
                  </div>
                  <select
                    value={filtrarCategoriaModal}
                    onChange={(e) => setFiltrarCategoriaModal(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
                  >
                    <option value="TODAS">Todas categorias</option>
                    {CATEGORIAS_EQUIPAMENTO.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ocultarEmOutrosKits}
                    onChange={(e) => setOcultarEmOutrosKits(e.target.checked)}
                    className="w-3.5 h-3.5 accent-cyan-600"
                  />
                  Ocultar equipamentos já vinculados a outro kit
                </label>

                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {itensCandidatosModal.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Nenhum equipamento ativo disponível encontrado neste filtro.
                    </div>
                  ) : (
                    itensCandidatosModal.slice(0, 150).map((it) => {
                      const marcado = selectedSet.has(it.id);
                      const outrosKits = (kitsPorItemMap.get(it.id) || []).filter((k) => k.id !== editandoId);
                      const comProblema = it.usoPermanente || it.statusEquipamento !== 'Ativo';
                      return (
                        <div
                          key={it.id}
                          onClick={() => toggleItemNoKit(it.id)}
                          className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                            marcado ? 'bg-cyan-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {marcado ? (
                              <CheckSquare className="w-4 h-4 text-cyan-600 shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {it.nome}{' '}
                                {(it.patrimonio || it.numeroSerie) && (
                                  <span className="font-mono text-[11px] text-cyan-800">
                                    [{it.patrimonio || it.numeroSerie}]
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {it.categoria} · {[it.fabricante, it.modelo].filter(Boolean).join(' ') || '-'} · {it.localizacao || 'Sala TI'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {comProblema && (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                                {it.usoPermanente ? 'Uso Fixo' : it.statusEquipamento}
                              </span>
                            )}
                            {outrosKits.length > 0 && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Em: {outrosKits[0].nome}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {salvando ? 'Salvando...' : `Salvar Kit (${form.itensIds.length} itens)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Excluir Kit */}
      {kitExcluir && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">Excluir Kit</h3>
            <p className="text-xs text-slate-600">
              Tem certeza que deseja excluir o kit <strong>{kitExcluir.nome}</strong>?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setKitExcluir(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={excluirKit}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

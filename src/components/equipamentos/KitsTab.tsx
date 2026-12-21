import React, { useState } from 'react';
import { Calendar, Edit3, Layers, Plus, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import { CATEGORIAS_EQUIPAMENTO, EquipamentoKit } from '../../modules/equipamentosTypes';

interface KitsTabProps {
  kits: EquipamentoKit[];
  isOperador: boolean;
  isGestao: boolean;
  isSomenteLeitura: boolean;
  onAgendarKit: (kit: EquipamentoKit) => void;
  onAtualizado: (msg?: string) => void;
}

const EMPTY_KIT = {
  nome: '',
  descricao: '',
  categoria: 'Chromebooks',
  totalItens: 30,
  status: 'Ativo' as 'Ativo' | 'Inativo'
};

export default function KitsTab({
  kits,
  isOperador,
  isGestao,
  isSomenteLeitura,
  onAgendarKit,
  onAtualizado
}: KitsTabProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_KIT });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [kitExcluir, setKitExcluir] = useState<EquipamentoKit | null>(null);

  const abrirNovo = () => {
    setEditandoId(null);
    setForm({ ...EMPTY_KIT });
    setErro('');
    setModalAberto(true);
  };

  const abrirEdicao = (k: EquipamentoKit) => {
    setEditandoId(k.id);
    setForm({
      nome: k.nome,
      descricao: k.descricao || '',
      categoria: k.categoria || 'Chromebooks',
      totalItens: k.totalItens || 1,
      status: k.status === 'Inativo' ? 'Inativo' : 'Ativo'
    });
    setErro('');
    setModalAberto(true);
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!form.nome.trim()) {
      setErro('Informe o nome do kit.');
      return;
    }
    setSalvando(true);
    try {
      const url = editandoId ? `/api/equipamentos/kits/${editandoId}` : '/api/equipamentos/kits';
      const method = editandoId ? 'PUT' : 'POST';
      const resp = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(form)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || 'Erro ao salvar kit.');
        return;
      }
      setModalAberto(false);
      onAtualizado(editandoId ? 'Kit atualizado com sucesso.' : 'Kit cadastrado com sucesso.');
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

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-700" />
            Kits & Carrinhos de Equipamentos ({kits.length})
          </h3>
          <p className="text-xs text-slate-500">
            Conjuntos prontos para empréstimo coletivo em sala (ex.: CHROMEBOOK 1, Kit tablets 02, ACESSA)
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
            Cadastre seus carrinhos e conjuntos (como CHROMEBOOK 1 com 36 itens, Kit tablets 02 ou ACESSA) para agilizar os agendamentos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {kits.map((kit) => (
            <div
              key={kit.id}
              className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-4 ${
                kit.status === 'Inativo' ? 'border-slate-200 opacity-70' : 'border-slate-200 hover:border-cyan-400'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                      kit.status === 'Inativo'
                        ? 'bg-slate-200 text-slate-600'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {kit.status}
                  </span>
                  <div className="flex items-center gap-1">
                    {isOperador && !isSomenteLeitura && (
                      <button
                        type="button"
                        onClick={() => abrirEdicao(kit)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                        title="Editar kit"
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
                    {kit.totalItens} itens · {kit.categoria}
                  </div>
                </div>

                {kit.descricao && (
                  <p className="text-xs text-slate-600 leading-relaxed">{kit.descricao}</p>
                )}
              </div>

              {kit.status !== 'Inativo' && !isSomenteLeitura && (
                <button
                  type="button"
                  onClick={() => onAgendarKit(kit)}
                  className="w-full py-2 rounded-xl bg-cyan-50 hover:bg-cyan-600 text-cyan-800 hover:text-white border border-cyan-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Agendar este Kit
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal Criar/Editar Kit */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                {editandoId ? 'Editar Kit' : 'Novo Kit de Equipamentos'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={salvar} className="p-5 space-y-3.5">
              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {erro}
                </div>
              )}
              <div>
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
              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Total de Itens *</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={form.totalItens}
                    onChange={(e) => setForm({ ...form, totalItens: Number(e.target.value) || 1 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value === 'Inativo' ? 'Inativo' : 'Ativo' })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                >
                  <option value="Ativo">Ativo (Liberado para agendamento)</option>
                  <option value="Inativo">Inativo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Descrição / Conteúdo</label>
                <textarea
                  rows={2}
                  value={form.descricao}
                  onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                  placeholder="Ex: Carrinho móvel com 36 Chromebooks Samsung numerados de 01 a 36"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                />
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
                  {salvando ? 'Salvando...' : 'Salvar Kit'}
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

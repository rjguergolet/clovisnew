import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  Layers,
  Search,
  Wrench,
  X
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import { EquipamentoItem, EquipamentoKit, formatDateBR } from '../../modules/equipamentosTypes';

interface VinculoKitInfo {
  id: string;
  nome: string;
  totalItens: number;
  status: string;
}

interface VinculoReservaInfo {
  id: string;
  tipoEmprestimo: string;
  equipamentoNome: string;
  solicitante: string;
  turmaOuSala: string;
  dataRetirada: string;
  dataDevolucao: string;
  turno: string;
  retirado: boolean;
}

interface SubstituirEquipamentoModalProps {
  aberto: boolean;
  itemOrigem: EquipamentoItem | null;
  itens: EquipamentoItem[];
  kits: EquipamentoKit[];
  motivoInicial?: string;
  kitIdFiltro?: string;
  onFechar: () => void;
  onSubstituido: (msg: string) => void;
}

export default function SubstituirEquipamentoModal({
  aberto,
  itemOrigem,
  itens,
  kits,
  motivoInicial = '',
  kitIdFiltro = '',
  onFechar,
  onSubstituido
}: SubstituirEquipamentoModalProps) {
  const [busca, setBusca] = useState('');
  const [novoEquipamentoId, setNovoEquipamentoId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [destinoOrigem, setDestinoOrigem] = useState<'Manutenção' | 'Inativo' | 'Manter'>('Manutenção');
  const [atualizarKitsEReservas, setAtualizarKitsEReservas] = useState(true);
  const [somenteKitAtual, setSomenteKitAtual] = useState(false);

  const [carregandoVinculos, setCarregandoVinculos] = useState(false);
  const [kitsVinculados, setKitsVinculados] = useState<VinculoKitInfo[]>([]);
  const [reservasAfetadas, setReservasAfetadas] = useState<VinculoReservaInfo[]>([]);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  // Mapa rápido: itemId -> nomes dos kits onde já está alocado
  const kitsPorItemMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const k of kits) {
      for (const id of k.itensIds || []) {
        const arr = map.get(id) || [];
        arr.push(k.nome);
        map.set(id, arr);
      }
    }
    return map;
  }, [kits]);

  const candidatos = useMemo(() => {
    if (!itemOrigem) return [];
    const q = busca.trim().toLowerCase();
    const ativos = itens.filter(
      (it) => it.id !== itemOrigem.id && it.statusEquipamento === 'Ativo' && !it.usoPermanente
    );

    const filtrados = q
      ? ativos.filter((it) =>
          `${it.nome} ${it.modelo} ${it.fabricante} ${it.patrimonio} ${it.numeroSerie} ${it.categoria} ${it.localizacao}`
            .toLowerCase()
            .includes(q)
        )
      : ativos;

    return filtrados.sort((a, b) => {
      const aSemKit = (kitsPorItemMap.get(a.id)?.length || 0) === 0 ? 0 : 1;
      const bSemKit = (kitsPorItemMap.get(b.id)?.length || 0) === 0 ? 0 : 1;
      if (aSemKit !== bSemKit) return aSemKit - bSemKit;

      const aMesmaCat = a.categoria === itemOrigem.categoria ? 0 : 1;
      const bMesmaCat = b.categoria === itemOrigem.categoria ? 0 : 1;
      if (aMesmaCat !== bMesmaCat) return aMesmaCat - bMesmaCat;

      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [itemOrigem, itens, busca, kitsPorItemMap]);

  useEffect(() => {
    if (!aberto || !itemOrigem) return;
    setErro('');
    setBusca('');
    setNovoEquipamentoId('');
    setMotivo(motivoInicial || itemOrigem.avaliacaoTecnica || '');
    setDestinoOrigem(
      itemOrigem.statusEquipamento === 'Inativo'
        ? 'Inativo'
        : itemOrigem.statusEquipamento === 'Manutenção'
        ? 'Manter'
        : 'Manutenção'
    );
    setAtualizarKitsEReservas(true);
    setSomenteKitAtual(false);

    const controller = new AbortController();
    setCarregandoVinculos(true);
    fetch(`/api/equipamentos/itens/${itemOrigem.id}/vinculos`, {
      headers: getAuthHeaders(),
      signal: controller.signal
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setKitsVinculados(Array.isArray(data.kits) ? data.kits : []);
          setReservasAfetadas(Array.isArray(data.reservasPendentes) ? data.reservasPendentes : []);
        }
      })
      .catch(() => {})
      .finally(() => setCarregandoVinculos(false));

    return () => controller.abort();
  }, [aberto, itemOrigem, motivoInicial]);

  if (!aberto || !itemOrigem) return null;

  const confirmarSubstituicao = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!novoEquipamentoId) {
      setErro('Selecione qual equipamento substituto assumirá o lugar deste item.');
      return;
    }
    if (!motivo.trim()) {
      setErro('Descreva brevemente o defeito, avaria ou motivo da substituição.');
      return;
    }

    setSalvando(true);
    try {
      const resp = await fetch(`/api/equipamentos/itens/${itemOrigem.id}/substituir`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          novoEquipamentoId,
          motivo: motivo.trim(),
          destinoOrigem,
          estadoConservacaoOrigem: destinoOrigem === 'Inativo' ? 'Inoperante' : 'Precisa de Reparo',
          atualizarKitsEReservas,
          kitIdFiltro: somenteKitAtual && kitIdFiltro ? kitIdFiltro : ''
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || 'Erro ao substituir equipamento.');
        return;
      }

      const detalhes: string[] = [];
      if (data.kitsAtualizados > 0) detalhes.push(`${data.kitsAtualizados} kit(s) atualizado(s)`);
      if (data.reservasAtualizadas > 0) detalhes.push(`${data.reservasAtualizadas} reserva(s) já agendada(s) ajustada(s)`);

      const msg =
        detalhes.length > 0
          ? `Substituição concluída (${data.origemNome} → ${data.novoNome}): ${detalhes.join(' e ')}.`
          : `Equipamento ${data.origemNome} substituído por ${data.novoNome}.`;

      onSubstituido(msg);
    } catch {
      setErro('Erro de conexão ao registrar substituição.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Substituir Equipamento por Avaria / Defeito</h3>
              <p className="text-xs text-slate-500">
                Troca o equipamento defeituoso por outro ativo e atualiza automaticamente kits e reservas pendentes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={confirmarSubstituicao} className="p-5 overflow-y-auto space-y-4">
          {erro && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          {/* Origem + Impacto em Kits e Reservas */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-700">Equipamento a Substituir</span>
                <div className="text-sm font-extrabold text-slate-900">
                  {itemOrigem.nome}{' '}
                  {(itemOrigem.patrimonio || itemOrigem.numeroSerie) && (
                    <span className="font-mono text-xs text-cyan-800">[{itemOrigem.patrimonio || itemOrigem.numeroSerie}]</span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {itemOrigem.categoria} · Status atual: <strong>{itemOrigem.statusEquipamento}</strong>
                </div>
              </div>
            </div>

            {carregandoVinculos ? (
              <div className="text-[11px] font-semibold text-slate-500">Verificando kits e agendamentos vinculados...</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                  <div className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-cyan-700" />
                    Kits vinculados ({kitsVinculados.length})
                  </div>
                  {kitsVinculados.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {kitsVinculados.map((k) => (
                        <span key={k.id} className="px-2 py-0.5 rounded bg-cyan-50 border border-cyan-200 text-[11px] font-bold text-cyan-900">
                          {k.nome}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400 mt-0.5">Nenhum kit vinculado</div>
                  )}
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                  <div className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-700" />
                    Reservas já agendadas ({reservasAfetadas.length})
                  </div>
                  {reservasAfetadas.length > 0 ? (
                    <div className="mt-1 text-[11px] text-indigo-800 font-semibold space-y-0.5">
                      {reservasAfetadas.slice(0, 3).map((r) => (
                        <div key={r.id} className="truncate">
                          • {formatDateBR(r.dataRetirada)} · {r.solicitante} ({r.turmaOuSala || r.turno})
                        </div>
                      ))}
                      {reservasAfetadas.length > 3 && (
                        <div className="text-slate-500">+{reservasAfetadas.length - 3} outra(s) reserva(s)</div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400 mt-0.5">Nenhuma reserva pendente</div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Motivo e Destino do Equipamento com Defeito */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Destino do equipamento atual</label>
              <select
                value={destinoOrigem}
                onChange={(e) => setDestinoOrigem(e.target.value as 'Manutenção' | 'Inativo' | 'Manter')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
              >
                <option value="Manutenção">Enviar para Manutenção (Precisa de Reparo)</option>
                <option value="Inativo">Baixar como Inativo (Inoperante)</option>
                <option value="Manter">Apenas substituir nos kits/reservas (Manter status atual)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Motivo da avaria / troca *</label>
              <input
                type="text"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex: Não liga, tela quebrada, bateria viciada..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-900"
                required
              />
            </div>
          </div>

          {/* Seleção do Equipamento Substituto */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                Escolha o Novo Equipamento Substituto ({candidatos.length} ativos disponíveis)
              </label>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar substituto por nome, patrimônio, série ou categoria..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {candidatos.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Nenhum equipamento ativo compatível encontrado.
                </div>
              ) : (
                candidatos.slice(0, 80).map((it) => {
                  const outrosKits = kitsPorItemMap.get(it.id) || [];
                  const selected = novoEquipamentoId === it.id;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setNovoEquipamentoId(it.id)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        selected ? 'bg-cyan-50 border-l-4 border-l-cyan-600' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          {it.nome}{' '}
                          {(it.patrimonio || it.numeroSerie) && (
                            <span className="font-mono text-cyan-800">[{it.patrimonio || it.numeroSerie}]</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {it.categoria} · {[it.fabricante, it.modelo].filter(Boolean).join(' ') || 'Sem modelo'} · {it.localizacao || 'Sala TI'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {outrosKits.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                            Livre (Reserva)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                            No kit: {outrosKits[0]}
                          </span>
                        )}
                        {selected && <CheckCircle2 className="w-4 h-4 text-cyan-600" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Propagação automática para kits e reservas */}
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={atualizarKitsEReservas}
                onChange={(e) => setAtualizarKitsEReservas(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-indigo-600 rounded"
              />
              <div className="text-xs text-indigo-950">
                <div className="font-extrabold">
                  Alterar automaticamente nos kits e em todas as reservas já agendadas
                </div>
                <div className="text-[11px] text-indigo-800">
                  O novo equipamento entra no lugar do item avariado em todos os kits afetados e nas reservas pendentes sem precisar cancelar o agendamento dos professores.
                </div>
              </div>
            </label>

            {atualizarKitsEReservas && kitIdFiltro && kitsVinculados.length > 1 && (
              <label className="flex items-center gap-2 pl-6 text-[11px] font-bold text-indigo-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={somenteKitAtual}
                  onChange={(e) => setSomenteKitAtual(e.target.checked)}
                  className="w-3.5 h-3.5 accent-indigo-600"
                />
                Aplicar somente no kit selecionado agora (manter nos demais kits)
              </label>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || !novoEquipamentoId || !motivo.trim()}
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Wrench className="w-4 h-4" />
              {salvando ? 'Substituindo...' : 'Confirmar Substituição'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  FileText,
  Layers,
  Megaphone,
  Wrench,
  X
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  ESTADOS_CONSERVACAO_LIST,
  EquipamentoItem,
  EquipamentoKit,
  EquipamentosIndicadores,
  EquipamentosResumoPainel,
  formatDateBR
} from '../../modules/equipamentosTypes';
import { gerarRelatorioGerencialEquipamentosPDF } from '../../modules/equipamentosPdf';

interface RelatoriosManutencaoTabProps {
  itens: EquipamentoItem[];
  kits?: EquipamentoKit[];
  resumo: EquipamentosResumoPainel | null;
  isOperador: boolean;
  isGestao: boolean;
  isSomenteLeitura: boolean;
  refreshSignal: number;
  onSubstituirItem?: (item: EquipamentoItem) => void;
  onAtualizado: (msg?: string) => void;
}

const PERIODOS = [
  { id: '30', label: '30 dias' },
  { id: '90', label: '90 dias' },
  { id: '365', label: 'Ano Letivo' },
  { id: 'todos', label: 'Tudo' }
];

export default function RelatoriosManutencaoTab({
  itens,
  kits = [],
  resumo,
  isOperador,
  isGestao,
  isSomenteLeitura,
  refreshSignal,
  onSubstituirItem,
  onAtualizado
}: RelatoriosManutencaoTabProps) {
  const [periodo, setPeriodo] = useState<string>('90');
  const [indicadores, setIndicadores] = useState<EquipamentosIndicadores | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  // Modal de conclusão de reparo / baixa
  const [itemReparo, setItemReparo] = useState<EquipamentoItem | null>(null);
  const [destinoReparo, setDestinoReparo] = useState<'Ativo' | 'Inativo'>('Ativo');
  const [condicaoReparo, setCondicaoReparo] = useState('Bom');
  const [parecerReparo, setParecerReparo] = useState('');
  const [salvandoReparo, setSalvandoReparo] = useState(false);

  // Confirmação inline de envio ao Mural
  const [confirmMural, setConfirmMural] = useState(false);
  const [enviandoMural, setEnviandoMural] = useState(false);

  const carregarIndicadores = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const resp = await fetch(`/api/equipamentos/indicadores?periodo=${encodeURIComponent(periodo)}`, {
        headers: getAuthHeaders(),
        cache: 'no-store'
      });
      if (!resp.ok) {
        const d = await resp.json().catch(() => ({}));
        setErro(d.error || 'Não foi possível carregar os indicadores.');
        return;
      }
      setIndicadores(await resp.json());
    } catch {
      setErro('Erro de conexão ao consultar indicadores.');
    } finally {
      setCarregando(false);
    }
  }, [periodo]);

  useEffect(() => {
    carregarIndicadores();
  }, [carregarIndicadores, refreshSignal]);

  const itensManutencao = useMemo(
    () => itens.filter((it) => !it.usoPermanente && it.statusEquipamento === 'Manutenção'),
    [itens]
  );

  const kitsPorItemMap = useMemo(() => {
    const map = new Map<string, EquipamentoKit[]>();
    for (const k of kits) {
      for (const id of k.itensIds || []) {
        const arr = map.get(id) || [];
        arr.push(k);
        map.set(id, arr);
      }
    }
    return map;
  }, [kits]);

  const abrirModalReparo = (item: EquipamentoItem) => {
    setItemReparo(item);
    setDestinoReparo('Ativo');
    setCondicaoReparo('Bom');
    setParecerReparo('');
  };

  const confirmarConclusaoReparo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemReparo || !parecerReparo.trim()) return;
    setSalvandoReparo(true);
    try {
      const resp = await fetch(`/api/equipamentos/itens/${itemReparo.id}/concluir-manutencao`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          destino: destinoReparo,
          estadoConservacao: condicaoReparo,
          parecer: parecerReparo.trim()
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || 'Erro ao concluir manutenção.');
        return;
      }
      setItemReparo(null);
      onAtualizado(
        destinoReparo === 'Ativo'
          ? 'Reparo concluído! Equipamento liberado novamente no inventário.'
          : 'Equipamento baixado como Inativo com registro técnico.'
      );
      carregarIndicadores();
    } finally {
      setSalvandoReparo(false);
    }
  };

  const enviarLembreteMural = async () => {
    setEnviandoMural(true);
    try {
      const resp = await fetch('/api/equipamentos/notificar-atrasos-mural', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({})
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || 'Não foi possível publicar o lembrete no Mural.');
        return;
      }
      setConfirmMural(false);
      onAtualizado(`Lembrete publicado no Mural para ${data.totalNotificados || 1} equipamento(s) em atraso.`);
    } finally {
      setEnviandoMural(false);
    }
  };

  const maxMes = useMemo(() => {
    if (!indicadores?.porMes?.length) return 1;
    return Math.max(1, ...indicadores.porMes.map((m) => m.total));
  }, [indicadores?.porMes]);

  const maxRecurso = useMemo(() => {
    if (!indicadores?.topRecursos?.length) return 1;
    return Math.max(1, ...indicadores.topRecursos.map((r) => r.total));
  }, [indicadores?.topRecursos]);

  return (
    <div className="space-y-6">
      {/* Barra superior de controle: Período + Exportação PDF + Lembrete Mural */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Relatórios Gerenciais e Manutenção</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Indicadores consolidados de uso tecnológico, saúde patrimonial e fila técnica de reparos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 border border-slate-200/80">
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodo(p.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  periodo === p.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {isGestao && !isSomenteLeitura && (resumo?.atrasados || 0) > 0 && !confirmMural && (
            <button
              type="button"
              onClick={() => setConfirmMural(true)}
              className="px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Avisar Atrasos no Mural ({resumo?.atrasados})
            </button>
          )}

          <button
            type="button"
            disabled={!indicadores}
            onClick={() => indicadores && gerarRelatorioGerencialEquipamentosPDF(indicadores, resumo)}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            Exportar Relatório PDF
          </button>
        </div>
      </div>

      {/* Confirmação inline para envio ao Mural */}
      {confirmMural && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <p className="font-bold">Publicar lembrete de devolução no Mural da escola?</p>
            <p className="text-amber-800 mt-0.5">
              Será criado um comunicado direcionado aos professores listando os {resumo?.atrasados || 0} equipamento(s) com devolução atrasada.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmMural(false)}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={enviandoMural}
              onClick={enviarLembreteMural}
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {enviandoMural ? 'Publicando...' : 'Confirmar e Publicar'}
            </button>
          </div>
        </div>
      )}

      {erro && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          {erro}
        </div>
      )}

      {/* 4 KPIs Executivos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Empréstimos no período</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {carregando ? '—' : indicadores?.totais.totalEmprestimos ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {indicadores ? `${indicadores.totais.devolvidos} devolvidos · ${indicadores.totais.pendentes} pendentes` : 'Calculando...'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Devoluções no prazo</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {carregando ? '—' : `${indicadores?.totais.taxaDevolucaoNoPrazo ?? 100}%`}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {indicadores?.totais.atrasados ? `${indicadores.totais.atrasados} em atraso atualmente` : 'Sem pendências vencidas'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Avarias reportadas</div>
          <div className={`mt-2 text-2xl font-bold tabular-nums ${(indicadores?.totais.comAvaria || 0) > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
            {carregando ? '—' : indicadores?.totais.comAvaria ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">Registradas nas devoluções</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Fila de manutenção</div>
          <div className={`mt-2 text-2xl font-bold tabular-nums ${itensManutencao.length > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {itensManutencao.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {itensManutencao.length > 0 ? 'Aguardando reparo ou baixa' : 'Nenhum equipamento parado'}
          </div>
        </div>
      </div>

      {/* Saúde do Inventário por Categoria */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Saúde Patrimonial por Categoria</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Percentual de equipamentos operacionais (ativos liberados + uso permanente) em relação ao total
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Liberados</th>
                <th className="px-4 py-3 text-right">Uso Fixo</th>
                <th className="px-4 py-3 text-right">Manutenção</th>
                <th className="px-4 py-3 text-right">Inativos</th>
                <th className="px-4 py-3 w-44">Disponibilidade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {(indicadores?.porCategoria || []).map((cat) => (
                <tr key={cat.categoria} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{cat.categoria}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">{cat.totalItens}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">{cat.ativos}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{cat.usoPermanente}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700 font-semibold">{cat.manutencao}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-700">{cat.inativos}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            cat.taxaDisponibilidade >= 75
                              ? 'bg-emerald-600'
                              : cat.taxaDisponibilidade >= 50
                              ? 'bg-amber-500'
                              : 'bg-rose-600'
                          }`}
                          style={{ width: `${cat.taxaDisponibilidade}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono tabular-nums font-semibold text-slate-700">
                        {cat.taxaDisponibilidade}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
              {!carregando && (!indicadores?.porCategoria || indicadores.porCategoria.length === 0) && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Nenhum item no inventário para exibir.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gráficos e Rankings de Uso (2 colunas balanceadas) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Coluna 1: Top Recursos + Evolução Mensal */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Recursos e Kits Mais Utilizados</h3>
            <p className="text-xs text-slate-500 mt-0.5">Ranking de reservas registradas no período</p>

            <div className="mt-4 space-y-3">
              {(indicadores?.topRecursos || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4">Nenhum empréstimo registrado no período selecionado.</p>
              ) : (
                indicadores!.topRecursos.map((r) => (
                  <div key={r.nome} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">{r.nome}</span>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">
                        {r.total} res.{r.avarias > 0 ? ` · ${r.avarias} avaria(s)` : ''}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-cyan-600"
                        style={{ width: `${Math.max(6, Math.round((r.total / maxRecurso) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-slate-600" />
                Evolução Mensal (Últimos 6 meses)
              </h4>
            </div>
            <div className="mt-4 grid grid-cols-6 gap-2 items-end h-32 pt-2">
              {(indicadores?.porMes || []).map((m) => {
                const pct = Math.round((m.total / maxMes) * 100);
                return (
                  <div key={m.mes} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700">{m.total}</span>
                    <div className="w-full max-w-[36px] bg-slate-100 rounded-t-md h-20 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-slate-800 rounded-t-md transition-all"
                        style={{ height: `${m.total > 0 ? Math.max(10, pct) : 0}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums">{m.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Coluna 2: Turmas, Professores & Turnos */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Turmas e Salas com Maior Uso</h3>
            <p className="text-xs text-slate-500 mt-0.5">Distribuição pedagógica de tecnologia por sala/turma</p>
            <div className="mt-3 divide-y divide-slate-100">
              {(indicadores?.topTurmas || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4">Sem registros de turmas no período.</p>
              ) : (
                indicadores!.topTurmas.map((t, i) => (
                  <div key={t.turma} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-800 font-medium">
                      <span className="font-mono text-slate-400 mr-2">{String(i + 1).padStart(2, '0')}.</span>
                      {t.turma}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">{t.total} uso(s)</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <h4 className="text-sm font-bold text-slate-900">Docentes com Mais Reservas</h4>
            <div className="mt-3 divide-y divide-slate-100">
              {(indicadores?.topProfessores || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-3">Sem reservas registradas no período.</p>
              ) : (
                indicadores!.topProfessores.slice(0, 6).map((p) => (
                  <div key={p.nome} className="py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-2">{p.nome}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {p.total} res.
                      {p.atrasos > 0 && <span className="text-rose-700 font-semibold"> · {p.atrasos} atraso(s)</span>}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {(indicadores?.porTurno || []).length > 0 && (
            <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Por turno:</span>
              {indicadores!.porTurno.map((tr) => (
                <span key={tr.turno} className="tabular-nums">
                  {tr.turno}: <strong className="text-slate-900">{tr.total}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Central de Manutenção & Avarias */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-600" />
              Central de Manutenção ({itensManutencao.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Equipamentos aguardando reparo técnico ou baixa patrimonial — conclua o reparo para devolvê-los ao estoque ativo
            </p>
          </div>
        </div>

        {itensManutencao.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-1.5">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <p className="font-semibold text-slate-800">Nenhum equipamento em manutenção no momento</p>
            <p>Quando uma devolução for registrada com avaria, o item aparecerá aqui automaticamente.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Equipamento</th>
                  <th className="px-4 py-3">Patrimônio / Série</th>
                  <th className="px-4 py-3">Local / Condição</th>
                  <th className="px-4 py-3">Diagnóstico / Observação</th>
                  {isOperador && !isSomenteLeitura && <th className="px-4 py-3 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {itensManutencao.map((it) => {
                  const kitsVinculados = kitsPorItemMap.get(it.id) || [];
                  return (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{it.nome}</div>
                        <div className="text-slate-500">{it.categoria} · {[it.fabricante, it.modelo].filter(Boolean).join(' ') || '—'}</div>
                        {kitsVinculados.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {kitsVinculados.map((k) => (
                              <span
                                key={k.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900"
                              >
                                <Layers className="w-2.5 h-2.5" />
                                Bloqueia Kit: {k.nome}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-800 whitespace-nowrap">
                        {it.patrimonio || it.numeroSerie || 'S/N'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>{it.localizacao || 'Sala TI'}</div>
                        <div className="text-amber-700 font-medium">{it.estadoConservacao || 'Precisa de Reparo'}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-sm">
                        {it.avaliacaoTecnica || it.observacoes || 'Sem parecer técnico detalhado'}
                      </td>
                      {isOperador && !isSomenteLeitura && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {onSubstituirItem && (
                              <button
                                type="button"
                                onClick={() => onSubstituirItem(it)}
                                title="Substituir por outro equipamento ativo nos kits e reservas já agendadas"
                                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                                {kitsVinculados.length > 0 ? 'Substituir nos Kits' : 'Substituir'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => abrirModalReparo(it)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Concluir Reparo
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Histórico Recente de Avarias Reportadas em Devoluções */}
      {(indicadores?.avariasRecentes || []).length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Últimas Avarias Reportadas em Devoluções ({indicadores!.avariasRecentes.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {indicadores!.avariasRecentes.map((av) => (
              <div key={av.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900">{av.equipamentoNome}</div>
                  <div className="text-slate-500">
                    {formatDateBR(av.data)} · {av.solicitante} · {av.turmaOuSala}
                  </div>
                </div>
                <div className="text-rose-800 font-medium sm:text-right max-w-md">{av.avariaDevolucao}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Concluir Reparo / Baixa */}
      {itemReparo && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Encerrar Manutenção</h3>
              <button
                type="button"
                onClick={() => setItemReparo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={confirmarConclusaoReparo} className="p-5 space-y-4">
              <div className="text-xs text-slate-700 space-y-0.5">
                <div className="font-bold text-slate-900">{itemReparo.nome}</div>
                <div>Patrimônio: {itemReparo.patrimonio || itemReparo.numeroSerie || 'S/N'} · {itemReparo.categoria}</div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDestinoReparo('Ativo');
                    setCondicaoReparo('Bom');
                  }}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    destinoReparo === 'Ativo'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Liberar como Ativo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDestinoReparo('Inativo');
                    setCondicaoReparo('Inoperante');
                  }}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    destinoReparo === 'Inativo'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Baixar como Inativo
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Estado de Conservação após avaliação</label>
                <select
                  value={condicaoReparo}
                  onChange={(e) => setCondicaoReparo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-900"
                >
                  {ESTADOS_CONSERVACAO_LIST.map((e) => (
                    <option key={e} value={e}>{e}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Parecer técnico / serviço realizado *
                </label>
                <textarea
                  rows={3}
                  value={parecerReparo}
                  onChange={(e) => setParecerReparo(e.target.value)}
                  placeholder="Ex: Fonte substituída e testada, tela trocada, equipamento sem conserto viável..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-900"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setItemReparo(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoReparo || !parecerReparo.trim()}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                    destinoReparo === 'Ativo' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {salvandoReparo ? 'Salvando...' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

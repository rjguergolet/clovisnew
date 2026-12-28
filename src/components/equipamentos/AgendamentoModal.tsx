import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Repeat,
  Calendar,
  Layers,
  Laptop,
  Clock,
  AlertCircle,
  CheckCircle2,
  CalendarOff,
  Sparkles,
  ShieldAlert
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  AULAS_HORARIOS_LABEL,
  EquipamentoEmprestimo,
  EquipamentoItem,
  EquipamentoKit,
  TURNOS_LIST,
  formatDateBR,
  getHojeIsoSP
} from '../../modules/equipamentosTypes';

export interface AgendamentoPrefill {
  dataRetirada?: string;
  dataDevolucao?: string;
  turno?: string;
  aulas?: number[];
  turmaOuSala?: string;
  solicitante?: string;
  observacoes?: string;
}

interface OcupadoInfo {
  id: string;
  solicitante: string;
  turmaOuSala: string;
  turno: string;
  aulas: number[];
  dataRetirada: string;
  viaKitId?: string;
  viaKitNome?: string;
  bloqueadoPorItemNome?: string;
}

interface AgendamentoModalProps {
  aberto: boolean;
  modoRecorrenteInicial?: boolean;
  editando?: EquipamentoEmprestimo | null;
  equipamentoPreSelecionado?: EquipamentoItem | null;
  kitPreSelecionado?: EquipamentoKit | null;
  prefill?: AgendamentoPrefill | null;
  itens: EquipamentoItem[];
  kits: EquipamentoKit[];
  turmasSugeridas: string[];
  professoresSugeridos: string[];
  usuarioAtual: { nome: string; email: string; cargo: string };
  isOperador: boolean;
  onFechar: () => void;
  onSalvo: (msg: string) => void;
}

const DIAS_SEMANA = [
  { num: 1, label: 'Seg' },
  { num: 2, label: 'Ter' },
  { num: 3, label: 'Qua' },
  { num: 4, label: 'Qui' },
  { num: 5, label: 'Sex' }
];

function previewDatasRecorrenciaComFeriados(
  inicio: string,
  fim: string,
  dias: number[],
  diasNaoLetivos: Record<string, string>,
  pularFeriados: boolean
): { validas: string[]; puladas: Array<{ data: string; motivo: string }> } {
  if (!inicio || !fim || fim < inicio || dias.length === 0) {
    return { validas: [], puladas: [] };
  }
  const start = new Date(`${inicio}T12:00:00Z`);
  const end = new Date(`${fim}T12:00:00Z`);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return { validas: [], puladas: [] };
  }
  const valid = new Set(dias);
  const validas: string[] = [];
  const puladas: Array<{ data: string; motivo: string }> = [];
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && validas.length < 60 && guard < 400) {
    if (valid.has(cur.getUTCDay())) {
      const iso = cur.toISOString().slice(0, 10);
      const motivo = diasNaoLetivos[iso];
      if (pularFeriados && motivo) {
        puladas.push({ data: iso, motivo });
      } else {
        validas.push(iso);
      }
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return { validas, puladas };
}

export default function AgendamentoModal({
  aberto,
  modoRecorrenteInicial = false,
  editando = null,
  equipamentoPreSelecionado = null,
  kitPreSelecionado = null,
  prefill = null,
  itens,
  kits,
  turmasSugeridas,
  professoresSugeridos,
  usuarioAtual,
  isOperador,
  onFechar,
  onSalvo
}: AgendamentoModalProps) {
  const hoje = useMemo(() => getHojeIsoSP(), []);
  const [tipoEmprestimo, setTipoEmprestimo] = useState<'kit' | 'individual'>('kit');
  const [equipamentoId, setEquipamentoId] = useState('');
  const [buscaItem, setBuscaItem] = useState('');
  const [solicitante, setSolicitante] = useState('');
  const [contato, setContato] = useState('');
  const [turmaOuSala, setTurmaOuSala] = useState('');
  const [dataRetirada, setDataRetirada] = useState(hoje);
  const [dataDevolucao, setDataDevolucao] = useState(hoje);
  const [turno, setTurno] = useState<string>('Manhã');
  const [aulas, setAulas] = useState<number[]>([]);
  const [observacoes, setObservacoes] = useState('');
  const [retiradoAgora, setRetiradoAgora] = useState(false);

  const [recorrente, setRecorrente] = useState(false);
  const [pularFeriados, setPularFeriados] = useState(true);
  const [diasSemana, setDiasSemana] = useState<number[]>([1, 3]);
  const [dataFimRecorrencia, setDataFimRecorrencia] = useState('');

  // Disponibilidade em tempo real por aula/turno e dias não letivos
  const [ocupados, setOcupados] = useState<Record<string, OcupadoInfo>>({});
  const [kitsComPendencia, setKitsComPendencia] = useState<
    Record<string, { motivo: string; itensProblema: string[] }>
  >({});
  const [checandoDisp, setChecandoDisp] = useState(false);
  const [diasNaoLetivos, setDiasNaoLetivos] = useState<Record<string, string>>({});
  const [carregandoFeriados, setCarregandoFeriados] = useState(false);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const kitsAtivos = useMemo(() => kits.filter((k) => k.status !== 'Inativo'), [kits]);
  const itensDisponiveis = useMemo(
    () => itens.filter((it) => it.statusEquipamento === 'Ativo' && !it.usoPermanente),
    [itens]
  );

  const itensFiltrados = useMemo(() => {
    const q = buscaItem.trim().toLowerCase();
    if (!q) return itensDisponiveis.slice(0, 80);
    return itensDisponiveis
      .filter((it) =>
        `${it.nome} ${it.modelo} ${it.fabricante} ${it.patrimonio} ${it.numeroSerie} ${it.categoria}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 80);
  }, [itensDisponiveis, buscaItem]);

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    setSalvando(false);
    setBuscaItem('');

    if (editando) {
      setTipoEmprestimo(editando.tipoEmprestimo === 'kit' ? 'kit' : 'individual');
      setEquipamentoId(editando.equipamentoId);
      setSolicitante(editando.solicitante || '');
      setContato(editando.contato || '');
      setTurmaOuSala(editando.turmaOuSala || '');
      setDataRetirada(editando.dataRetirada || hoje);
      setDataDevolucao(editando.dataDevolucao || editando.dataRetirada || hoje);
      setTurno(editando.turno || 'Manhã');
      setAulas(Array.isArray(editando.aulas) ? editando.aulas : []);
      setObservacoes(editando.observacoes || '');
      setRetiradoAgora(Boolean(editando.retirado));
      setRecorrente(false);
      setPularFeriados(true);
      return;
    }

    const baseData = prefill?.dataRetirada || hoje;
    setRecorrente(Boolean(modoRecorrenteInicial));
    setPularFeriados(true);
    setSolicitante(prefill?.solicitante || (isOperador ? '' : usuarioAtual.nome || ''));
    setContato('');
    setTurmaOuSala(prefill?.turmaOuSala || '');
    setDataRetirada(baseData);
    setDataDevolucao(prefill?.dataDevolucao || baseData);
    setTurno(prefill?.turno || 'Manhã');
    setAulas(Array.isArray(prefill?.aulas) ? prefill.aulas : []);
    setObservacoes(prefill?.observacoes || '');
    setRetiradoAgora(false);
    setDiasSemana([1, 3]);

    // Padrão para fim de recorrência: +30 dias
    const d30 = new Date(`${baseData}T12:00:00Z`);
    d30.setUTCDate(d30.getUTCDate() + 30);
    setDataFimRecorrencia(d30.toISOString().slice(0, 10));

    if (equipamentoPreSelecionado) {
      setTipoEmprestimo('individual');
      setEquipamentoId(equipamentoPreSelecionado.id);
    } else if (kitPreSelecionado) {
      setTipoEmprestimo('kit');
      setEquipamentoId(kitPreSelecionado.id);
    } else if (kitsAtivos.length > 0) {
      setTipoEmprestimo('kit');
      setEquipamentoId(kitsAtivos[0].id);
    } else {
      setTipoEmprestimo('individual');
      setEquipamentoId(itensDisponiveis[0]?.id || '');
    }
  }, [
    aberto,
    editando,
    modoRecorrenteInicial,
    equipamentoPreSelecionado,
    kitPreSelecionado,
    prefill,
    kitsAtivos,
    itensDisponiveis,
    hoje,
    isOperador,
    usuarioAtual.nome
  ]);

  // Verifica disponibilidade em tempo real sempre que data/turno/aulas mudam
  useEffect(() => {
    if (!aberto || !dataRetirada) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setChecandoDisp(true);
      try {
        const params = new URLSearchParams({
          data: dataRetirada,
          dataFim: recorrente ? dataRetirada : dataDevolucao || dataRetirada,
          turno: turno || 'Manhã'
        });
        if (aulas.length > 0) params.set('aulas', aulas.join(','));
        if (editando?.id) params.set('excludeId', editando.id);

        const resp = await fetch(`/api/equipamentos/disponibilidade?${params.toString()}`, {
          headers: getAuthHeaders(),
          signal: controller.signal
        });
        if (resp.ok) {
          const json = await resp.json();
          setOcupados(json?.ocupados && typeof json.ocupados === 'object' ? json.ocupados : {});
          setKitsComPendencia(
            json?.kitsComPendencia && typeof json.kitsComPendencia === 'object' ? json.kitsComPendencia : {}
          );
        }
      } catch {
        // abortado ou falha transitória
      } finally {
        setChecandoDisp(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [aberto, dataRetirada, dataDevolucao, turno, aulas, recorrente, editando?.id]);

  // Carrega feriados e dias não letivos do calendário escolar quando em modo recorrente
  useEffect(() => {
    if (!aberto || !recorrente || !dataRetirada || !dataFimRecorrencia || dataFimRecorrencia < dataRetirada) {
      setDiasNaoLetivos({});
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCarregandoFeriados(true);
      try {
        const params = new URLSearchParams({
          inicio: dataRetirada,
          fim: dataFimRecorrencia
        });
        const resp = await fetch(`/api/equipamentos/dias-nao-letivos?${params.toString()}`, {
          headers: getAuthHeaders(),
          signal: controller.signal
        });
        if (resp.ok) {
          const json = await resp.json();
          setDiasNaoLetivos(json?.dias && typeof json.dias === 'object' ? json.dias : {});
        }
      } catch {
        // silencioso
      } finally {
        setCarregandoFeriados(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [aberto, recorrente, dataRetirada, dataFimRecorrencia]);

  const previewRecorrencia = useMemo(
    () =>
      recorrente
        ? previewDatasRecorrenciaComFeriados(dataRetirada, dataFimRecorrencia, diasSemana, diasNaoLetivos, pularFeriados)
        : { validas: [], puladas: [] },
    [recorrente, dataRetirada, dataFimRecorrencia, diasSemana, diasNaoLetivos, pularFeriados]
  );

  const kitSelecionado = useMemo(
    () => (tipoEmprestimo === 'kit' ? kitsAtivos.find((k) => k.id === equipamentoId) || null : null),
    [tipoEmprestimo, kitsAtivos, equipamentoId]
  );

  const pendenciaKitAtual = useMemo(() => {
    if (editando || tipoEmprestimo !== 'kit' || !equipamentoId) return null;
    if (kitsComPendencia[equipamentoId]) return kitsComPendencia[equipamentoId];
    const resumo = kitSelecionado?.itensResumo || [];
    const probs = resumo
      .filter((it) => it.usoPermanente || it.statusEquipamento !== 'Ativo')
      .map(
        (it) =>
          `${it.nome}${it.patrimonio ? ` [${it.patrimonio}]` : ''} (${
            it.usoPermanente ? 'Uso Permanente' : it.statusEquipamento
          })`
      );
    if (probs.length > 0) {
      return {
        motivo: `Este kit contém ${probs.length} equipamento(s) indisponível(eis). Substitua o item na aba Kits antes de agendar.`,
        itensProblema: probs
      };
    }
    return null;
  }, [editando, tipoEmprestimo, equipamentoId, kitsComPendencia, kitSelecionado]);

  // Conflito no item/kit atualmente selecionado
  const conflitoAtual = useMemo(() => {
    if (!equipamentoId) return null;
    return ocupados[equipamentoId] || null;
  }, [equipamentoId, ocupados]);

  // Alternativas livres do mesmo tipo para troca em 1 clique
  const alternativasLivres = useMemo(() => {
    if ((!conflitoAtual && !pendenciaKitAtual) || editando) return [];
    if (tipoEmprestimo === 'kit') {
      return kitsAtivos
        .filter((k) => k.id !== equipamentoId && !ocupados[k.id] && !kitsComPendencia[k.id])
        .slice(0, 4)
        .map((k) => ({ id: k.id, label: `[KIT] ${k.nome} (${k.totalItens} itens)` }));
    }
    const atual = itensDisponiveis.find((i) => i.id === equipamentoId);
    const mesmaCat = itensDisponiveis.filter(
      (it) => it.id !== equipamentoId && !ocupados[it.id] && (!atual || it.categoria === atual.categoria)
    );
    const base = mesmaCat.length > 0 ? mesmaCat : itensDisponiveis.filter((it) => it.id !== equipamentoId && !ocupados[it.id]);
    return base.slice(0, 4).map((it) => ({
      id: it.id,
      label: `${it.nome}${it.patrimonio ? ` (${it.patrimonio})` : ''}`
    }));
  }, [
    conflitoAtual,
    pendenciaKitAtual,
    editando,
    tipoEmprestimo,
    kitsAtivos,
    kitsComPendencia,
    itensDisponiveis,
    equipamentoId,
    ocupados
  ]);

  const toggleAula = (num: number) => {
    setAulas((prev) => (prev.includes(num) ? prev.filter((a) => a !== num) : [...prev, num].sort((a, b) => a - b)));
  };

  const toggleDiaSemana = (num: number) => {
    setDiasSemana((prev) => (prev.includes(num) ? prev.filter((d) => d !== num) : [...prev, num].sort((a, b) => a - b)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    if (!equipamentoId) {
      setErro(tipoEmprestimo === 'kit' ? 'Selecione um kit disponível.' : 'Selecione um equipamento disponível.');
      return;
    }
    if (pendenciaKitAtual) {
      setErro(pendenciaKitAtual.motivo);
      return;
    }
    if (!recorrente && conflitoAtual) {
      setErro(
        conflitoAtual.viaKitNome
          ? `Este equipamento está bloqueado neste horário porque integra o kit "${conflitoAtual.viaKitNome}", reservado para ${conflitoAtual.solicitante}.`
          : conflitoAtual.bloqueadoPorItemNome
          ? `Este kit está bloqueado porque o item "${conflitoAtual.bloqueadoPorItemNome}" está emprestado individualmente para ${conflitoAtual.solicitante}.`
          : `Este recurso já está reservado por ${conflitoAtual.solicitante}${
              conflitoAtual.turmaOuSala ? ` (${conflitoAtual.turmaOuSala})` : ''
            } neste horário. Escolha outro kit/item livre ou ajuste as aulas.`
      );
      return;
    }
    const nomeSolicitante = (isOperador ? solicitante : solicitante || usuarioAtual.nome).trim();
    if (!nomeSolicitante) {
      setErro('Informe o nome do professor ou solicitante.');
      return;
    }
    if (recorrente && diasSemana.length === 0) {
      setErro('Selecione pelo menos um dia da semana para a recorrência.');
      return;
    }
    if (recorrente && previewRecorrencia.validas.length === 0) {
      setErro('Nenhuma data letiva válida encontrada neste período. Amplie a data final ou ajuste os dias da semana.');
      return;
    }

    setSalvando(true);
    try {
      const url = editando ? `/api/equipamentos/emprestimos/${editando.id}` : '/api/equipamentos/emprestimos';
      const method = editando ? 'PUT' : 'POST';
      const bodyPayload = editando
        ? {
            solicitante: nomeSolicitante,
            contato,
            turmaOuSala,
            dataRetirada,
            dataDevolucao,
            turno,
            aulas,
            observacoes
          }
        : {
            tipoEmprestimo,
            equipamentoId,
            solicitante: nomeSolicitante,
            solicitanteEmail: isOperador ? '' : usuarioAtual.email,
            contato,
            turmaOuSala,
            dataRetirada,
            dataDevolucao: recorrente ? dataRetirada : dataDevolucao,
            turno,
            aulas,
            observacoes,
            retirado: retiradoAgora,
            recorrente,
            pularFeriados,
            diasSemana,
            dataFimRecorrencia
          };

      const resp = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(bodyPayload)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErro(data.error || 'Não foi possível salvar o agendamento.');
        return;
      }

      if (editando) {
        onSalvo('Agendamento atualizado com sucesso.');
      } else if (recorrente) {
        const conflitos = Array.isArray(data.skippedConflicts) ? data.skippedConflicts.length : 0;
        const feriadosPulados = Array.isArray(data.skippedHolidays) ? data.skippedHolidays.length : 0;
        const detalhes: string[] = [];
        if (feriadosPulados > 0) detalhes.push(`${feriadosPulados} feriado(s)/não letivo(s) pulado(s)`);
        if (conflitos > 0) detalhes.push(`${conflitos} conflito(s) ignorado(s)`);
        const msg =
          detalhes.length > 0
            ? `Uso fixo criado: ${data.createdCount} reserva(s) gravada(s) (${detalhes.join(' · ')}).`
            : `Uso fixo criado com ${data.createdCount} agendamento(s) programado(s).`;
        onSalvo(msg);
      } else {
        onSalvo(retiradoAgora ? 'Retirada registrada e equipamento marcado Em Uso.' : 'Agendamento criado com sucesso.');
      }
    } catch {
      setErro('Erro de conexão ao salvar o agendamento.');
    } finally {
      setSalvando(false);
    }
  };

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${recorrente ? 'bg-indigo-100 text-indigo-700' : 'bg-cyan-100 text-cyan-800'}`}>
              {recorrente ? <Repeat className="w-5 h-5" /> : <Calendar className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {editando
                  ? 'Editar Agendamento'
                  : recorrente
                  ? 'Agendar Uso Fixo / Recorrente'
                  : prefill?.turmaOuSala
                  ? `Reservar para ${prefill.turmaOuSala}`
                  : 'Novo Agendamento Rápido'}
              </h3>
              <p className="text-xs text-slate-500">
                {recorrente
                  ? 'Programe reservas semanais com trava de conflito e pulo automático de feriados'
                  : 'Verificação em tempo real de disponibilidade por aula e turno'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {erro && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          {/* Tipo: Kit vs Individual (somente ao criar) */}
          {!editando && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTipoEmprestimo('kit');
                  const livre =
                    kitsAtivos.find((k) => !ocupados[k.id] && !kitsComPendencia[k.id]) ||
                    kitsAtivos.find((k) => !ocupados[k.id]) ||
                    kitsAtivos[0];
                  setEquipamentoId(livre?.id || '');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  tipoEmprestimo === 'kit'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Layers className="w-4 h-4" />
                Kit / Carrinho ({kitsAtivos.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTipoEmprestimo('individual');
                  const livre = itensDisponiveis.find((i) => !ocupados[i.id]) || itensDisponiveis[0];
                  setEquipamentoId(livre?.id || '');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  tipoEmprestimo === 'individual'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Laptop className="w-4 h-4" />
                Equipamento Individual ({itensDisponiveis.length})
              </button>
            </div>
          )}

          {/* Seleção do Item ou Kit com indicador de disponibilidade em tempo real */}
          {!editando ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                  {tipoEmprestimo === 'kit' ? 'Selecione o Kit' : 'Selecione o Equipamento Liberado'}
                </label>
                <span className="text-[11px] font-semibold text-slate-500">
                  {checandoDisp
                    ? 'Verificando agenda...'
                    : Object.keys(ocupados).length > 0
                    ? `${Object.keys(ocupados).length} ocupado(s) neste horário`
                    : 'Todos livres neste horário'}
                </span>
              </div>
              {tipoEmprestimo === 'kit' ? (
                kitsAtivos.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
                    Nenhum kit ativo cadastrado ainda. Cadastre na aba Kits ou selecione um Equipamento Individual.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <select
                      value={equipamentoId}
                      onChange={(e) => setEquipamentoId(e.target.value)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none focus:ring-2 ${
                        (conflitoAtual && !recorrente) || pendenciaKitAtual
                          ? 'border-rose-400 bg-rose-50/40 text-rose-900 focus:ring-rose-500'
                          : 'border-slate-300 text-slate-900 focus:ring-cyan-500'
                      }`}
                      required
                    >
                      <option value="">Selecione um kit...</option>
                      {kitsAtivos.map((k) => {
                        const oc = ocupados[k.id];
                        const pend = kitsComPendencia[k.id];
                        return (
                          <option key={k.id} value={k.id}>
                            {oc
                              ? `[${oc.bloqueadoPorItemNome ? 'ITEM EM USO' : 'OCUPADO'} por ${oc.solicitante}] [KIT] ${k.nome} (${k.totalItens} itens)`
                              : pend
                              ? `[PENDÊNCIA TÉCNICA] [KIT] ${k.nome} (${k.totalItens} itens)`
                              : `[KIT] ${k.nome} (${k.totalItens} itens) — ${k.categoria}`}
                          </option>
                        );
                      })}
                    </select>

                    {kitSelecionado && (kitSelecionado.itensResumo?.length || 0) > 0 && (
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-600">
                          Equipamentos vinculados a este kit ({kitSelecionado.itensResumo!.length}):
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {kitSelecionado.itensResumo!.slice(0, 10).map((it) => {
                            const ind = it.usoPermanente || it.statusEquipamento !== 'Ativo';
                            const itemOc = ocupados[it.id];
                            return (
                              <span
                                key={it.id}
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                  ind
                                    ? 'bg-orange-50 border-orange-200 text-orange-800'
                                    : itemOc
                                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                                    : 'bg-white border-slate-200 text-slate-700'
                                }`}
                              >
                                {it.nome}
                                {it.patrimonio ? ` [${it.patrimonio}]` : ''}
                              </span>
                            );
                          })}
                          {kitSelecionado.itensResumo!.length > 10 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold text-slate-600">
                              +{kitSelecionado.itensResumo!.length - 10} item(ns)
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={buscaItem}
                    onChange={(e) => setBuscaItem(e.target.value)}
                    placeholder="Filtrar por modelo, patrimônio, série ou categoria..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                  <select
                    value={equipamentoId}
                    onChange={(e) => setEquipamentoId(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none focus:ring-2 ${
                      conflitoAtual && !recorrente
                        ? 'border-rose-400 bg-rose-50/40 text-rose-900 focus:ring-rose-500'
                        : 'border-slate-300 text-slate-900 focus:ring-cyan-500'
                    }`}
                    required
                  >
                    <option value="">Selecione um equipamento ativo...</option>
                    {itensFiltrados.map((it) => {
                      const oc = ocupados[it.id];
                      return (
                        <option key={it.id} value={it.id}>
                          {oc
                            ? `[${
                                oc.viaKitNome
                                  ? `NO KIT ${oc.viaKitNome}`
                                  : `OCUPADO por ${oc.solicitante}`
                              }] ${it.nome} ${it.patrimonio ? `(${it.patrimonio})` : ''}`
                            : `${it.nome} ${it.patrimonio ? `(${it.patrimonio})` : ''} · ${it.categoria} · ${it.localizacao || 'Sala TI'}`}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-sm font-bold text-slate-800">
              {editando.tipoEmprestimo === 'kit' ? `[KIT] ${editando.kitNome || editando.equipamentoNome}` : editando.equipamentoNome}
            </div>
          )}

          {/* Pendência técnica em item integrante do kit */}
          {pendenciaKitAtual && (
            <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <div className="font-extrabold">Kit bloqueado por item em manutenção / indisponível</div>
                  <p className="mt-0.5">{pendenciaKitAtual.motivo}</p>
                  {pendenciaKitAtual.itensProblema.length > 0 && (
                    <ul className="mt-1 list-disc list-inside text-[11px] font-semibold">
                      {pendenciaKitAtual.itensProblema.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              {alternativasLivres.length > 0 && (
                <div className="pt-1 border-t border-amber-200/80 space-y-1.5">
                  <div className="text-[11px] font-bold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Outros kits prontos neste horário:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {alternativasLivres.map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => setEquipamentoId(alt.id)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 text-[11px] font-extrabold transition-colors cursor-pointer"
                      >
                        {alt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Trava visual de conflito + sugestões de alternativas livres */}
          {conflitoAtual && (
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                recorrente
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2 text-xs">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">
                    {recorrente
                      ? 'Conflito na data inicial (esta data será pulada automaticamente na série)'
                      : conflitoAtual.viaKitNome
                      ? 'Equipamento bloqueado via Kit em uso/reservado'
                      : conflitoAtual.bloqueadoPorItemNome
                      ? 'Kit bloqueado — item individual já emprestado neste horário'
                      : 'Conflito detectado neste horário — reserva bloqueada'}
                  </div>
                  <p className="mt-0.5 opacity-90">
                    {conflitoAtual.viaKitNome ? (
                      <>
                        Faz parte do kit <strong>{conflitoAtual.viaKitNome}</strong>, reservado para{' '}
                        <strong>{conflitoAtual.solicitante}</strong>
                      </>
                    ) : conflitoAtual.bloqueadoPorItemNome ? (
                      <>
                        O item <strong>{conflitoAtual.bloqueadoPorItemNome}</strong> deste kit já está reservado para{' '}
                        <strong>{conflitoAtual.solicitante}</strong>
                      </>
                    ) : (
                      <>
                        Já reservado para <strong>{conflitoAtual.solicitante}</strong>
                      </>
                    )}
                    {conflitoAtual.turmaOuSala ? ` (${conflitoAtual.turmaOuSala})` : ''} · Turno{' '}
                    <strong>{conflitoAtual.turno || 'Manhã'}</strong>
                    {conflitoAtual.aulas?.length > 0
                      ? ` · Aulas ${conflitoAtual.aulas.map((a) => `${a}ª`).join(', ')}`
                      : ' (turno inteiro)'}
                    .
                  </p>
                </div>
              </div>

              {alternativasLivres.length > 0 && !editando && (
                <div className="pt-1 border-t border-rose-200/70 space-y-1.5">
                  <div className="text-[11px] font-bold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Alternativas livres neste mesmo horário (clique para trocar):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {alternativasLivres.map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => setEquipamentoId(alt.id)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 text-[11px] font-extrabold transition-colors cursor-pointer"
                      >
                        {alt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Solicitante & Turma/Sala */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Professor / Solicitante *</label>
              <input
                type="text"
                list="equip-professores-datalist"
                value={solicitante}
                onChange={(e) => setSolicitante(e.target.value)}
                readOnly={!isOperador}
                placeholder="Nome do professor..."
                className={`w-full px-3 py-2 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-cyan-500 ${
                  !isOperador ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-white border-slate-300 text-slate-900'
                }`}
                required
              />
              <datalist id="equip-professores-datalist">
                {professoresSugeridos.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Turma(s) ou Sala *</label>
              <input
                type="text"
                list="equip-turmas-datalist"
                value={turmaOuSala}
                onChange={(e) => setTurmaOuSala(e.target.value)}
                placeholder="Ex: 6D-8B-8A, 1C, Sala 04..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                required
              />
              <datalist id="equip-turmas-datalist">
                {turmasSugeridas.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Toggle Recorrência (somente ao criar) */}
          {!editando && (
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={recorrente}
                  onChange={(e) => setRecorrente(e.target.checked)}
                  className="w-4 h-4 rounded accent-indigo-600"
                />
                <span className="text-xs font-bold text-slate-800">
                  Repetir semanalmente (Uso Fixo / Recorrente)
                </span>
              </label>
              {isOperador && !recorrente && (
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={retiradoAgora}
                    onChange={(e) => setRetiradoAgora(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span className="text-xs font-bold text-emerald-700">Já retirado agora</span>
                </label>
              )}
            </div>
          )}

          {/* Datas & Turno */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {recorrente ? 'Data Inicial *' : 'Data de Retirada *'}
              </label>
              <input
                type="date"
                value={dataRetirada}
                onChange={(e) => {
                  setDataRetirada(e.target.value);
                  if (!recorrente && dataDevolucao < e.target.value) {
                    setDataDevolucao(e.target.value);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                required
              />
            </div>

            {recorrente ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Repetir até *</label>
                <input
                  type="date"
                  value={dataFimRecorrencia}
                  min={dataRetirada}
                  onChange={(e) => setDataFimRecorrencia(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-indigo-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Devolução Prevista *</label>
                <input
                  type="date"
                  value={dataDevolucao}
                  min={dataRetirada}
                  onChange={(e) => setDataDevolucao(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Turno</label>
              <select
                value={turno}
                onChange={(e) => setTurno(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                {TURNOS_LIST.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dias da Semana na Recorrência + Pulo Automático de Feriados */}
          {recorrente && (
            <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-indigo-900">Dias da semana para repetir:</span>
                <span className="text-[11px] font-bold text-indigo-700">
                  {carregandoFeriados
                    ? 'Consultando calendário escolar...'
                    : `${previewRecorrencia.validas.length} dia(s) letivo(s) previsto(s) (máx. 60)`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {DIAS_SEMANA.map((d) => {
                  const ativo = diasSemana.includes(d.num);
                  return (
                    <button
                      key={d.num}
                      type="button"
                      onClick={() => toggleDiaSemana(d.num)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        ativo
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-indigo-200/70 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pularFeriados}
                    onChange={(e) => setPularFeriados(e.target.checked)}
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                    <CalendarOff className="w-3.5 h-3.5 text-indigo-600" />
                    Pular automaticamente feriados, recessos e dias não letivos do Calendário Escolar
                  </span>
                </label>

                {pularFeriados && previewRecorrencia.puladas.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-white/85 border border-indigo-200 text-[11px] text-indigo-900 space-y-1">
                    <div className="font-extrabold">
                      {previewRecorrencia.puladas.length} data(s) não letiva(s) serão puladas automaticamente:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {previewRecorrencia.puladas.slice(0, 8).map((p) => (
                        <span
                          key={p.data}
                          className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 font-semibold"
                        >
                          {formatDateBR(p.data)} · {p.motivo}
                        </span>
                      ))}
                      {previewRecorrencia.puladas.length > 8 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">
                          +{previewRecorrencia.puladas.length - 8} data(s)
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Aulas específicas */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Clock className="w-3.5 h-3.5 text-cyan-700" />
              <span>Aulas específicas (opcional — libera o mesmo kit em outras aulas do turno)</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Object.entries(AULAS_HORARIOS_LABEL).map(([numStr, title]) => {
                const num = Number(numStr);
                const selected = aulas.includes(num);
                return (
                  <button
                    key={num}
                    type="button"
                    title={title}
                    onClick={() => toggleAula(num)}
                    className={`py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-cyan-600 text-white border-cyan-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-cyan-400 hover:text-cyan-800'
                    }`}
                  >
                    {num}ª
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contato & Observações */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Contato (opcional)</label>
              <input
                type="text"
                value={contato}
                onChange={(e) => setContato(e.target.value)}
                placeholder="WhatsApp / Ramal"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Finalidade / Observações</label>
              <input
                type="text"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: Prova Paulista, Alura, Pesquisa guiada..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          {/* Rodapé */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || (!recorrente && Boolean(conflitoAtual)) || Boolean(pendenciaKitAtual)}
              className={`px-5 py-2 rounded-xl text-white text-xs font-extrabold shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                recorrente ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-cyan-600 hover:bg-cyan-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {salvando
                ? 'Gravando...'
                : editando
                ? 'Salvar Alterações'
                : recorrente
                ? `Confirmar Série (${previewRecorrencia.validas.length})`
                : 'Confirmar Agendamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

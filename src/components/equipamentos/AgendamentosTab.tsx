import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  User,
  Users,
  X,
  Zap
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  EquipamentoEmprestimo,
  EquipamentoKit,
  EquipamentosResumoPainel,
  formatDateBR,
  getHojeIsoSP
} from '../../modules/equipamentosTypes';
import { gerarTermoResponsabilidadePDF } from '../../modules/equipamentosPdf';

interface AgendamentosTabProps {
  resumo: EquipamentosResumoPainel | null;
  kits?: EquipamentoKit[];
  usuarioAtual: { nome: string; email: string; cargo: string };
  isOperador: boolean;
  isGestao: boolean;
  isSomenteLeitura: boolean;
  refreshSignal: number;
  filtroInicial?: { subAba?: SubAba; filtro?: FiltroPainel; ts: number } | null;
  onNovoAgendamento: (recorrente: boolean) => void;
  onEditarAgendamento: (emp: EquipamentoEmprestimo) => void;
  onAtualizado: (msg?: string) => void;
}

type SubAba = 'painel' | 'todos' | 'historico';
type FiltroPainel = 'todos' | 'em_uso' | 'para_entregar' | 'atrasados';

const MESES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export default function AgendamentosTab({
  resumo,
  kits = [],
  usuarioAtual,
  isOperador,
  isGestao,
  isSomenteLeitura,
  refreshSignal,
  filtroInicial = null,
  onNovoAgendamento,
  onEditarAgendamento,
  onAtualizado
}: AgendamentosTabProps) {
  const hoje = useMemo(() => resumo?.hoje || getHojeIsoSP(), [resumo?.hoje]);
  const [subAba, setSubAba] = useState<SubAba>(filtroInicial?.subAba || 'painel');
  const [filtroPainel, setFiltroPainel] = useState<FiltroPainel>(filtroInicial?.filtro || 'todos');
  const [busca, setBusca] = useState('');
  const [mesCalendario, setMesCalendario] = useState(() => hoje.slice(0, 7));
  const [diaSelecionado, setDiaSelecionado] = useState<string>('');

  useEffect(() => {
    if (!filtroInicial) return;
    if (filtroInicial.subAba) setSubAba(filtroInicial.subAba);
    if (filtroInicial.filtro) setFiltroPainel(filtroInicial.filtro);
  }, [filtroInicial]);

  const [lista, setLista] = useState<EquipamentoEmprestimo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [acaoEmCursoId, setAcaoEmCursoId] = useState<string | null>(null);

  // Modais leves de ação
  const [detalheModal, setDetalheModal] = useState<EquipamentoEmprestimo | null>(null);
  const [devolucaoModal, setDevolucaoModal] = useState<EquipamentoEmprestimo | null>(null);
  const [houveAvaria, setHouveAvaria] = useState(false);
  const [descricaoAvaria, setDescricaoAvaria] = useState('');
  const [avariaItemIds, setAvariaItemIds] = useState<string[]>([]);
  const [criarTarefaPdca, setCriarTarefaPdca] = useState(true);
  const [confirmarExclusao, setConfirmarExclusao] = useState<{ emp: EquipamentoEmprestimo; serie: boolean } | null>(null);

  const kitsMap = useMemo(() => new Map(kits.map((k) => [k.id, k])), [kits]);

  const carregarLista = useCallback(async () => {
    setCarregando(true);
    try {
      const params = new URLSearchParams({ modo: subAba, limit: '300' });
      if (subAba === 'todos') params.set('mes', mesCalendario);
      if (busca.trim() && subAba !== 'painel') params.set('busca', busca.trim());

      const resp = await fetch(`/api/equipamentos/emprestimos?${params.toString()}`, {
        headers: getAuthHeaders()
      });
      if (resp.ok) {
        const data = await resp.json();
        setLista(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // mantém estado atual
    } finally {
      setCarregando(false);
    }
  }, [subAba, mesCalendario, busca]);

  useEffect(() => {
    carregarLista();
  }, [carregarLista, refreshSignal]);

  const classificarItem = useCallback(
    (e: EquipamentoEmprestimo): 'atrasado' | 'em_uso' | 'para_entregar' | 'devolvido' | 'futuro' => {
      if (e.status === 'Devolvido') return 'devolvido';
      if (e.dataDevolucao && e.dataDevolucao < hoje) return 'atrasado';
      if (e.retirado) return 'em_uso';
      if (e.dataRetirada <= hoje && e.dataDevolucao >= hoje) return 'para_entregar';
      return 'futuro';
    },
    [hoje]
  );

  // Contadores e listas filtradas do Painel Rápido
  const painelStats = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const matchBusca = (e: EquipamentoEmprestimo) => {
      if (!q) return true;
      return `${e.equipamentoNome} ${e.kitNome || ''} ${e.solicitante} ${e.turmaOuSala} ${e.observacoes || ''}`
        .toLowerCase()
        .includes(q);
    };

    const pendentes = lista.filter((e) => e.status === 'Pendente' && matchBusca(e));
    const atrasados = pendentes.filter((e) => classificarItem(e) === 'atrasado');
    const emUso = pendentes.filter((e) => classificarItem(e) === 'em_uso');
    const paraEntregar = pendentes.filter((e) => classificarItem(e) === 'para_entregar');
    const devolvidosHoje = lista.filter((e) => e.status === 'Devolvido' && e.dataDevolucaoReal === hoje && matchBusca(e));

    return { atrasados, emUso, paraEntregar, devolvidosHoje, totalAtivos: atrasados.length + emUso.length + paraEntregar.length };
  }, [lista, busca, classificarItem, hoje]);

  const podeGerirProprio = (e: EquipamentoEmprestimo) =>
    isOperador ||
    (!isSomenteLeitura &&
      e.status === 'Pendente' &&
      !e.retirado &&
      (e.createdByEmail === usuarioAtual.email || e.solicitanteEmail === usuarioAtual.email));

  const executarConfirmarRetirada = async (emp: EquipamentoEmprestimo) => {
    setAcaoEmCursoId(emp.id);
    try {
      const resp = await fetch(`/api/equipamentos/emprestimos/${emp.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ acao: 'confirmar_retirada' })
      });
      if (resp.ok) {
        onAtualizado('Retirada confirmada! Equipamento marcado como Em Uso.');
        carregarLista();
      }
    } finally {
      setAcaoEmCursoId(null);
    }
  };

  const executarDevolucao = async () => {
    if (!devolucaoModal) return;
    setAcaoEmCursoId(devolucaoModal.id);
    try {
      const resp = await fetch(`/api/equipamentos/emprestimos/${devolucaoModal.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          acao: 'registrar_devolucao',
          avariaDevolucao: houveAvaria ? descricaoAvaria.trim() : '',
          avariaItemIds: houveAvaria && devolucaoModal.tipoEmprestimo === 'kit' ? avariaItemIds : [],
          criarTarefaPdca: houveAvaria ? criarTarefaPdca : false
        })
      });
      if (resp.ok) {
        const moveMsg =
          devolucaoModal.tipoEmprestimo === 'individual' || avariaItemIds.length > 0
            ? ' (item movido para Manutenção)'
            : '';
        const msg = houveAvaria
          ? criarTarefaPdca
            ? `Devolução com avaria registrada${moveMsg} e tarefa de manutenção aberta na Rotina PDCA.`
            : `Devolução registrada com avaria${moveMsg}.`
          : 'Devolução registrada com sucesso!';
        setDevolucaoModal(null);
        setHouveAvaria(false);
        setDescricaoAvaria('');
        setAvariaItemIds([]);
        setCriarTarefaPdca(true);
        onAtualizado(msg);
        carregarLista();
      }
    } finally {
      setAcaoEmCursoId(null);
    }
  };

  const executarReabrir = async (emp: EquipamentoEmprestimo) => {
    setAcaoEmCursoId(emp.id);
    try {
      const resp = await fetch(`/api/equipamentos/emprestimos/${emp.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ acao: 'reabrir' })
      });
      if (resp.ok) {
        onAtualizado('Empréstimo reaberto como Pendente.');
        carregarLista();
      }
    } finally {
      setAcaoEmCursoId(null);
    }
  };

  const executarExclusao = async () => {
    if (!confirmarExclusao) return;
    const { emp, serie } = confirmarExclusao;
    setAcaoEmCursoId(emp.id);
    try {
      const resp = await fetch(`/api/equipamentos/emprestimos/${emp.id}${serie ? '?serie=true' : ''}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setConfirmarExclusao(null);
        onAtualizado(
          serie
            ? `Série recorrente cancelada (${data.deletedCount || 1} agendamento(s) removido(s)).`
            : 'Agendamento removido com sucesso.'
        );
        carregarLista();
      }
    } finally {
      setAcaoEmCursoId(null);
    }
  };

  // Calendário mensal (SubAba 'todos')
  const calendarioData = useMemo(() => {
    const [anoStr, mesStr] = mesCalendario.split('-');
    const ano = Number(anoStr) || new Date().getFullYear();
    const mesIdx = (Number(mesStr) || 1) - 1;
    const primeiroDia = new Date(Date.UTC(ano, mesIdx, 1));
    const ultimoDia = new Date(Date.UTC(ano, mesIdx + 1, 0));
    const offset = primeiroDia.getUTCDay();
    const totalDias = ultimoDia.getUTCDate();

    const porDia = new Map<string, EquipamentoEmprestimo[]>();
    for (const emp of lista) {
      const key = emp.dataRetirada;
      if (!key) continue;
      const arr = porDia.get(key) || [];
      arr.push(emp);
      porDia.set(key, arr);
    }

    const celulas: Array<{ iso: string | null; dia: number | null; items: EquipamentoEmprestimo[] }> = [];
    for (let i = 0; i < offset; i++) celulas.push({ iso: null, dia: null, items: [] });
    for (let d = 1; d <= totalDias; d++) {
      const iso = `${ano}-${String(mesIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      celulas.push({ iso, dia: d, items: porDia.get(iso) || [] });
    }
    return { titulo: `${MESES_PT[mesIdx]} de ${ano}`, celulas };
  }, [mesCalendario, lista]);

  const navegarMes = (delta: number) => {
    const [ano, mes] = mesCalendario.split('-').map(Number);
    const d = new Date(Date.UTC(ano, mes - 1 + delta, 1));
    setMesCalendario(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    setDiaSelecionado('');
  };

  const renderCardEmprestimo = (emp: EquipamentoEmprestimo) => {
    const tipo = classificarItem(emp);
    const isBusy = acaoEmCursoId === emp.id;

    const borderClass =
      tipo === 'atrasado'
        ? 'border-rose-300 bg-rose-50/40'
        : tipo === 'em_uso'
        ? 'border-cyan-300 bg-cyan-50/35'
        : tipo === 'para_entregar'
        ? 'border-amber-300 bg-amber-50/35'
        : 'border-slate-200 bg-white';

    const badge =
      tipo === 'atrasado'
        ? { label: 'ATRASADO', cls: 'bg-rose-600 text-white' }
        : tipo === 'em_uso'
        ? { label: 'EM USO', cls: 'bg-cyan-600 text-white' }
        : tipo === 'para_entregar'
        ? { label: 'PARA ENTREGAR', cls: 'bg-amber-500 text-white' }
        : tipo === 'devolvido'
        ? { label: 'DEVOLVIDO', cls: 'bg-emerald-600 text-white' }
        : { label: 'AGENDADO', cls: 'bg-slate-600 text-white' };

    return (
      <div
        key={emp.id}
        className={`rounded-2xl border p-4 shadow-xs transition-all hover:shadow-md flex flex-col justify-between gap-3 ${borderClass}`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-black tracking-wide ${badge.cls}`}>
                {badge.label}
              </span>
              <span className="text-xs font-semibold text-slate-600">
                {tipo === 'devolvido'
                  ? `Devolvido em: ${formatDateBR(emp.dataDevolucaoReal)}`
                  : `Devolução prevista: ${formatDateBR(emp.dataDevolucao)}`}
              </span>
              {emp.recorrente && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                  <Repeat className="w-3 h-3" />
                  Fixo
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => gerarTermoResponsabilidadePDF(emp)}
                title="Baixar Termo de Responsabilidade (PDF)"
                className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-800 hover:bg-white/80 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDetalheModal(emp)}
                title="Ver detalhes"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
              </button>
              {podeGerirProprio(emp) && emp.status === 'Pendente' && (
                <button
                  type="button"
                  onClick={() => onEditarAgendamento(emp)}
                  title="Editar agendamento"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-white/80 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              )}
              {podeGerirProprio(emp) && (
                <button
                  type="button"
                  onClick={() => setConfirmarExclusao({ emp, serie: false })}
                  title="Excluir / Cancelar"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-white/80 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="text-sm font-extrabold text-slate-900 leading-snug">
            {emp.tipoEmprestimo === 'kit' ? `[KIT] ${emp.kitNome || emp.equipamentoNome}` : emp.equipamentoNome}
          </div>

          {Array.isArray(emp.itensSubstituidos) && emp.itensSubstituidos.length > 0 && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">
              <ArrowLeftRight className="w-3 h-3" />
              Substituição automática registrada nesta reserva
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 px-3 py-2 rounded-xl bg-white/90 border border-slate-200/80 text-xs">
            <div className="flex items-center gap-1.5 text-slate-800 font-bold truncate">
              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{emp.solicitante}</span>
            </div>
            <div className="flex items-center gap-1.5 text-cyan-800 font-bold truncate">
              <Users className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <span className="truncate">{emp.turmaOuSala || 'Sem sala'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
            <span>Turno: <strong className="text-slate-700">{emp.turno || 'Manhã'}</strong></span>
            {Array.isArray(emp.aulas) && emp.aulas.length > 0 && (
              <span>· Aulas: <strong className="text-slate-700">{emp.aulas.map((a) => `${a}ª`).join(', ')}</strong></span>
            )}
            {emp.dataRetirada !== emp.dataDevolucao && (
              <span>· Retirada: <strong className="text-slate-700">{formatDateBR(emp.dataRetirada)}</strong></span>
            )}
          </div>
        </div>

        {/* Botões de ação rápida para Operadores/Gestão */}
        {isOperador && !isSomenteLeitura && emp.status === 'Pendente' && (
          <div className="flex items-center gap-2 pt-1">
            {!emp.retirado && tipo !== 'atrasado' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => executarConfirmarRetirada(emp)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                Confirmar Retirada
              </button>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setDevolucaoModal(emp);
                setHouveAvaria(false);
                setDescricaoAvaria('');
                setAvariaItemIds([]);
              }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <CheckCheck className="w-4 h-4" />
              Registrar Devolução Agora
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Sub-navegação + Botões de Ação */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubAba('painel')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
              subAba === 'painel'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Emprestados Hoje (Painel Rápido)
          </button>
          <button
            type="button"
            onClick={() => setSubAba('todos')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
              subAba === 'todos'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Todos os Agendamentos & Calendário
          </button>
          <button
            type="button"
            onClick={() => setSubAba('historico')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
              subAba === 'historico'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Histórico (Devolvidos)
          </button>
        </div>

        {!isSomenteLeitura && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNovoAgendamento(true)}
              className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Repeat className="w-3.5 h-3.5" />
              Uso Fixo / Recorrente
            </button>
            <button
              type="button"
              onClick={() => onNovoAgendamento(false)}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Novo Agendamento Rápido
            </button>
          </div>
        )}
      </div>

      {/* 4 Cards de Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setSubAba('painel');
            setFiltroPainel('em_uso');
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-cyan-400 p-4 shadow-xs transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Em Uso Agora</span>
            <span className="w-8 h-8 rounded-lg bg-cyan-50 text-cyan-600 flex items-center justify-center">
              <Download className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{resumo?.emUsoAgora ?? painelStats.emUso.length}</span>
            <span className="text-xs font-bold text-cyan-700">retirado(s)</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Equipamentos nas salas agora</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubAba('painel');
            setFiltroPainel('para_entregar');
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-4 shadow-xs transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Para Entregar Hoje</span>
            <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{resumo?.paraEntregarHoje ?? painelStats.paraEntregar.length}</span>
            <span className="text-xs font-bold text-amber-700">agendado(s)</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Aguardando professor buscar</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubAba('painel');
            setFiltroPainel('atrasados');
          }}
          className={`text-left rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
            (resumo?.atrasados ?? painelStats.atrasados.length) > 0
              ? 'bg-rose-50/70 border-rose-300 hover:border-rose-400'
              : 'bg-white border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">Atrasados</span>
            <span className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-rose-700">{resumo?.atrasados ?? painelStats.atrasados.length}</span>
            <span className="text-xs font-bold text-rose-600">pendente(s)</span>
          </div>
          <p className="text-[11px] text-rose-700/80 mt-1">De dias anteriores não devolvidos</p>
        </button>

        <button
          type="button"
          onClick={() => setSubAba('historico')}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-emerald-400 p-4 shadow-xs transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Devolvidos Hoje</span>
            <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900">{resumo?.devolvidosHoje ?? painelStats.devolvidosHoje.length}</span>
            <span className="text-xs font-bold text-emerald-700">finalizado(s)</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Já retornaram ao armário</p>
        </button>
      </div>

      {/* ================= SUB-ABA 1: PAINEL RÁPIDO ================= */}
      {subAba === 'painel' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Equipamentos Emprestados Hoje ({formatDateBR(hoje)})
                </h3>
                <p className="text-xs text-slate-500">
                  Controle rápido de entrega e devolução para a rotina diária da escola
                </p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar quem está com qual equipamento, professor, sala..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'todos' as const, label: `Todos (${painelStats.totalAtivos})` },
                  { id: 'em_uso' as const, label: `Em Uso (${painelStats.emUso.length})` },
                  { id: 'para_entregar' as const, label: `Para Entregar (${painelStats.paraEntregar.length})` },
                  { id: 'atrasados' as const, label: `Atrasados (${painelStats.atrasados.length})` }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroPainel(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      filtroPainel === f.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {carregando ? (
            <div className="py-12 text-center text-xs font-bold text-slate-500">Carregando painel de hoje...</div>
          ) : (
            <div className="space-y-5">
              {/* Seção Atrasados */}
              {(filtroPainel === 'todos' || filtroPainel === 'atrasados') && painelStats.atrasados.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-rose-700 font-extrabold text-sm">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Equipamentos com Devolução Atrasada ({painelStats.atrasados.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {painelStats.atrasados.map(renderCardEmprestimo)}
                  </div>
                </div>
              )}

              {/* Seção Em Uso */}
              {(filtroPainel === 'todos' || filtroPainel === 'em_uso') && painelStats.emUso.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-cyan-800 font-extrabold text-sm">
                    <Download className="w-4 h-4" />
                    <span>Em Uso nas Salas Agora ({painelStats.emUso.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {painelStats.emUso.map(renderCardEmprestimo)}
                  </div>
                </div>
              )}

              {/* Seção Para Entregar Hoje */}
              {(filtroPainel === 'todos' || filtroPainel === 'para_entregar') && painelStats.paraEntregar.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-amber-800 font-extrabold text-sm">
                    <Clock className="w-4 h-4" />
                    <span>Agendados para Entregar Hoje ({painelStats.paraEntregar.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {painelStats.paraEntregar.map(renderCardEmprestimo)}
                  </div>
                </div>
              )}

              {/* Estado vazio */}
              {((filtroPainel === 'todos' && painelStats.totalAtivos === 0) ||
                (filtroPainel === 'atrasados' && painelStats.atrasados.length === 0) ||
                (filtroPainel === 'em_uso' && painelStats.emUso.length === 0) ||
                (filtroPainel === 'para_entregar' && painelStats.paraEntregar.length === 0)) && (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
                  <CheckCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                  <div className="text-sm font-extrabold text-slate-800">Tudo em dia neste filtro!</div>
                  <p className="text-xs text-slate-500">
                    Nenhum equipamento pendente encontrado. Use "+ Novo Agendamento Rápido" para reservar kits ou itens.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-ABA 2: TODOS & CALENDÁRIO ================= */}
      {subAba === 'todos' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navegarMes(-1)}
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-extrabold text-slate-900 min-w-[160px] text-center">
                  {calendarioData.titulo}
                </span>
                <button
                  type="button"
                  onClick={() => navegarMes(1)}
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                {diaSelecionado && (
                  <button
                    type="button"
                    onClick={() => setDiaSelecionado('')}
                    className="ml-2 px-2.5 py-1 rounded-lg bg-cyan-50 text-cyan-800 text-xs font-bold hover:bg-cyan-100 cursor-pointer"
                  >
                    Limpar dia ({formatDateBR(diaSelecionado)})
                  </button>
                )}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar mês por professor, kit, turma..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
            </div>

            {/* Grade de Calendário */}
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
                <div key={d} className="text-[11px] font-extrabold uppercase text-slate-400 py-1">
                  {d}
                </div>
              ))}
              {calendarioData.celulas.map((cel, idx) => {
                if (!cel.iso) {
                  return <div key={`empty-${idx}`} className="h-16 rounded-xl bg-slate-50/50" />;
                }
                const isHoje = cel.iso === hoje;
                const isSel = cel.iso === diaSelecionado;
                const pendentesDia = cel.items.filter((i) => i.status === 'Pendente').length;
                return (
                  <button
                    key={cel.iso}
                    type="button"
                    onClick={() => setDiaSelecionado(isSel ? '' : cel.iso!)}
                    className={`h-16 p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                      isSel
                        ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                        : isHoje
                        ? 'bg-cyan-50 border-cyan-400 text-slate-900'
                        : 'bg-white border-slate-200 hover:border-cyan-300 text-slate-800'
                    }`}
                  >
                    <span className={`text-xs font-extrabold ${isSel ? 'text-white' : isHoje ? 'text-cyan-800' : 'text-slate-700'}`}>
                      {cel.dia}
                    </span>
                    {cel.items.length > 0 && (
                      <div className="flex items-center gap-1">
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                            isSel
                              ? 'bg-white/20 text-white'
                              : pendentesDia > 0
                              ? 'bg-cyan-100 text-cyan-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {cel.items.length} res.
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista filtrada do mês ou dia */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              {diaSelecionado
                ? `Agendamentos de ${formatDateBR(diaSelecionado)}`
                : `Todos os agendamentos de ${calendarioData.titulo}`}
            </h4>
            {carregando ? (
              <div className="py-10 text-center text-xs font-bold text-slate-500">Carregando agendamentos...</div>
            ) : (
              (() => {
                const filtrados = diaSelecionado ? lista.filter((e) => e.dataRetirada === diaSelecionado) : lista;
                if (filtrados.length === 0) {
                  return (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs font-semibold text-slate-500">
                      Nenhum agendamento registrado neste período.
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filtrados.map(renderCardEmprestimo)}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 3: HISTÓRICO (DEVOLVIDOS) ================= */}
      {subAba === 'historico' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Histórico de Devoluções</h3>
              <p className="text-xs text-slate-500">Últimos empréstimos finalizados (carregados sob demanda para manter o banco leve)</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar no histórico..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          {carregando ? (
            <div className="py-12 text-center text-xs font-bold text-slate-500">Carregando histórico...</div>
          ) : lista.length === 0 ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-500">
              Nenhuma devolução registrada ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                    <th className="px-4 py-3">Equipamento / Kit</th>
                    <th className="px-4 py-3">Solicitante</th>
                    <th className="px-4 py-3">Turma / Turno</th>
                    <th className="px-4 py-3">Período / Devolução</th>
                    <th className="px-4 py-3">Ocorrência / Avaria</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {lista.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {emp.tipoEmprestimo === 'kit' ? `[KIT] ${emp.kitNome || emp.equipamentoNome}` : emp.equipamentoNome}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{emp.solicitante}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {emp.turmaOuSala || '-'} · {emp.turno || '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>Ret.: {formatDateBR(emp.dataRetiradaReal || emp.dataRetirada)}</div>
                        <div className="text-emerald-700 font-bold">Dev.: {formatDateBR(emp.dataDevolucaoReal)}</div>
                      </td>
                      <td className="px-4 py-3">
                        {emp.avariaDevolucao ? (
                          <span className="inline-block px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-bold text-[11px]">
                            {emp.avariaDevolucao}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-semibold">Devolvido OK</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => gerarTermoResponsabilidadePDF(emp)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-800 hover:bg-cyan-50 cursor-pointer"
                            title="Baixar Termo (PDF)"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetalheModal(emp)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Detalhes"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {isGestao && !isSomenteLeitura && (
                            <>
                              <button
                                type="button"
                                onClick={() => executarReabrir(emp)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                                title="Reabrir como Pendente"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmarExclusao({ emp, serie: false })}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                title="Excluir registro"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= MODAL DE DEVOLUÇÃO (OK ou COM AVARIA) ================= */}
      {devolucaoModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Registrar Devolução</h3>
              <button
                type="button"
                onClick={() => setDevolucaoModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
                <div className="font-extrabold text-slate-900">
                  {devolucaoModal.tipoEmprestimo === 'kit'
                    ? `[KIT] ${devolucaoModal.kitNome || devolucaoModal.equipamentoNome}`
                    : devolucaoModal.equipamentoNome}
                </div>
                <div className="text-slate-600">
                  Solicitante: <strong>{devolucaoModal.solicitante}</strong> · Turma/Sala:{' '}
                  <strong>{devolucaoModal.turmaOuSala || '-'}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHouveAvaria(false)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold cursor-pointer ${
                    !houveAvaria
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Devolvido OK
                </button>
                <button
                  type="button"
                  onClick={() => setHouveAvaria(true)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold cursor-pointer ${
                    houveAvaria
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Registrar Avaria
                </button>
              </div>

              {houveAvaria && (
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-bold text-rose-800 mb-1">
                      Descreva o problema / avaria encontrada *
                    </label>
                    <textarea
                      rows={3}
                      value={descricaoAvaria}
                      onChange={(e) => setDescricaoAvaria(e.target.value)}
                      placeholder="Ex: Tela trincada, sem carregador, teclado faltando tecla..."
                      className="w-full px-3 py-2 rounded-xl border border-rose-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  {devolucaoModal.tipoEmprestimo === 'individual' && (
                    <p className="text-[11px] text-rose-700 font-medium">
                      Ao confirmar com avaria, o equipamento será movido automaticamente para o status <strong>Manutenção</strong>.
                    </p>
                  )}
                  {devolucaoModal.tipoEmprestimo === 'kit' && (() => {
                    const kitRef = kitsMap.get(devolucaoModal.kitId || devolucaoModal.equipamentoId);
                    const itensDoKit = kitRef?.itensResumo || [];
                    if (itensDoKit.length === 0) return null;
                    return (
                      <div className="p-2.5 rounded-xl bg-rose-50/60 border border-rose-200 space-y-1.5">
                        <div className="text-[11px] font-extrabold text-rose-900">
                          Qual(is) equipamento(s) do kit apresentou(aram) defeito? (opcional)
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                          {itensDoKit.map((it) => {
                            const checked = avariaItemIds.includes(it.id);
                            return (
                              <label
                                key={it.id}
                                className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 cursor-pointer select-none"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setAvariaItemIds((prev) =>
                                      prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                                    )
                                  }
                                  className="w-3.5 h-3.5 accent-rose-600 rounded"
                                />
                                <span className="truncate">
                                  {it.nome}
                                  {it.patrimonio ? ` [${it.patrimonio}]` : ''}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <p className="text-[10px] text-rose-700">
                          Os itens marcados irão direto para Manutenção e poderão ser substituídos em 1 clique nos kits e reservas futuras.
                        </p>
                      </div>
                    );
                  })()}
                  <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={criarTarefaPdca}
                      onChange={(e) => setCriarTarefaPdca(e.target.checked)}
                      className="w-4 h-4 accent-rose-600 rounded"
                    />
                    <span className="text-[11px] font-bold text-slate-700">
                      Abrir automaticamente tarefa de manutenção na Rotina PDCA da equipe
                    </span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDevolucaoModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={acaoEmCursoId === devolucaoModal.id || (houveAvaria && !descricaoAvaria.trim())}
                  onClick={executarDevolucao}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 ${
                    houveAvaria ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {houveAvaria ? 'Confirmar Devolução com Avaria' : 'Confirmar Devolução'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL DE DETALHES ================= */}
      {detalheModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Detalhes do Agendamento</h3>
              <button
                type="button"
                onClick={() => setDetalheModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <div className="text-sm font-extrabold text-slate-900">
                {detalheModal.tipoEmprestimo === 'kit'
                  ? `[KIT] ${detalheModal.kitNome || detalheModal.equipamentoNome}`
                  : detalheModal.equipamentoNome}
              </div>
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div><span className="text-slate-400 block">Solicitante</span><strong>{detalheModal.solicitante}</strong></div>
                <div><span className="text-slate-400 block">Turma / Sala</span><strong>{detalheModal.turmaOuSala || '-'}</strong></div>
                <div><span className="text-slate-400 block">Retirada Prevista</span><strong>{formatDateBR(detalheModal.dataRetirada)}</strong></div>
                <div><span className="text-slate-400 block">Devolução Prevista</span><strong>{formatDateBR(detalheModal.dataDevolucao)}</strong></div>
                <div><span className="text-slate-400 block">Turno</span><strong>{detalheModal.turno || '-'}</strong></div>
                <div><span className="text-slate-400 block">Status</span><strong>{detalheModal.status}</strong></div>
                {detalheModal.dataRetiradaReal && (
                  <div><span className="text-slate-400 block">Retirada Real</span><strong>{formatDateBR(detalheModal.dataRetiradaReal)}</strong></div>
                )}
                {detalheModal.dataDevolucaoReal && (
                  <div><span className="text-slate-400 block">Devolução Real</span><strong>{formatDateBR(detalheModal.dataDevolucaoReal)}</strong></div>
                )}
              </div>
              {detalheModal.recorrente && (
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold">
                  Uso Fixo: {detalheModal.recorrenciaDescricao || 'Série recorrente'}
                </div>
              )}
              {detalheModal.observacoes && (
                <div>
                  <span className="text-slate-400 block font-bold mb-0.5">Observações</span>
                  <p className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">{detalheModal.observacoes}</p>
                </div>
              )}
              {detalheModal.avariaDevolucao && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  Avaria registrada: {detalheModal.avariaDevolucao}
                </div>
              )}
              {Array.isArray(detalheModal.itensSubstituidos) && detalheModal.itensSubstituidos.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Substituições realizadas nesta reserva:
                  </div>
                  {detalheModal.itensSubstituidos.map((sub, i) => (
                    <div key={`${sub.deId}-${sub.paraId}-${i}`} className="text-[11px]">
                      <strong>{sub.deNome}</strong> → <strong>{sub.paraNome}</strong> ({formatDateBR(sub.data)} · {sub.motivo})
                    </div>
                  ))}
                </div>
              )}
              {(detalheModal.entreguePor || detalheModal.recebidoPor) && (
                <div className="text-[11px] text-slate-500 pt-1">
                  {detalheModal.entreguePor && <div>Entregue por: {detalheModal.entreguePor}</div>}
                  {detalheModal.recebidoPor && <div>Recebido por: {detalheModal.recebidoPor}</div>}
                </div>
              )}
              <div className="pt-2 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => gerarTermoResponsabilidadePDF(detalheModal)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Baixar Termo de Responsabilidade (PDF)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL DE CONFIRMAÇÃO DE EXCLUSÃO ================= */}
      {confirmarExclusao && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">Confirmar Exclusão de Agendamento</h3>
            <p className="text-xs text-slate-600">
              Deseja cancelar/excluir o agendamento de{' '}
              <strong>{confirmarExclusao.emp.equipamentoNome}</strong> ({confirmarExclusao.emp.solicitante} ·{' '}
              {formatDateBR(confirmarExclusao.emp.dataRetirada)})?
            </p>
            {confirmarExclusao.emp.recorrente && confirmarExclusao.emp.recorrenciaId && (
              <label className="flex items-center gap-2 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmarExclusao.serie}
                  onChange={(e) => setConfirmarExclusao({ ...confirmarExclusao, serie: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
                Cancelar também toda a série recorrente futura ainda não retirada
              </label>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmarExclusao(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={executarExclusao}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                {confirmarExclusao.serie ? 'Excluir Série Pendente' : 'Excluir Agendamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

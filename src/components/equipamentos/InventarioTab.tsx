import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Edit3,
  FileText,
  Laptop,
  Layers,
  List,
  Lock,
  MapPin,
  Package,
  Plus,
  Printer,
  Search,
  Table2,
  Trash2,
  User,
  X,
  XCircle
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  CATEGORIAS_EQUIPAMENTO,
  ESTADOS_CONSERVACAO_LIST,
  EquipamentoItem,
  EquipamentoKit,
  STATUS_EQUIPAMENTO_LIST,
  StatusEquipamento
} from '../../modules/equipamentosTypes';
import { gerarEtiquetasPatrimonioPDF, gerarTermoUsoPermanentePDF } from '../../modules/equipamentosPdf';
import { OcupacaoItemHoje } from './KitsTab';
import InventarioPlanilha from './InventarioPlanilha';

interface InventarioTabProps {
  itens: EquipamentoItem[];
  kits?: EquipamentoKit[];
  totalKits: number;
  ocupacaoHoje?: Record<string, OcupacaoItemHoje>;
  carregando: boolean;
  isOperador: boolean;
  isGestao: boolean;
  isSomenteLeitura: boolean;
  statusInicial?: { status: string; ts: number } | null;
  onAbrirKits: () => void;
  onEmprestarItem: (item: EquipamentoItem) => void;
  onSubstituirItem?: (item: EquipamentoItem) => void;
  onAtualizado: (msg?: string) => void;
}

const EMPTY_FORM = {
  nome: '',
  fabricante: '',
  modelo: '',
  patrimonio: '',
  numeroSerie: '',
  categoria: 'Notebook',
  statusEquipamento: 'Ativo' as StatusEquipamento,
  estadoConservacao: 'Bom',
  localizacao: 'Armário / Sala TI',
  quantidade: 1,
  usoPermanente: false,
  responsavelPermanente: '',
  localPermanente: '',
  motivoUsoPermanente: '',
  observacoes: ''
};

export default function InventarioTab({
  itens,
  kits = [],
  totalKits,
  ocupacaoHoje = {},
  carregando,
  isOperador,
  isGestao,
  isSomenteLeitura,
  statusInicial = null,
  onAbrirKits,
  onEmprestarItem,
  onSubstituirItem,
  onAtualizado
}: InventarioTabProps) {
  const [busca, setBusca] = useState('');
  const [ordenar, setOrdenar] = useState<'nome' | 'categoria' | 'status' | 'local'>('nome');
  const [filtroStatus, setFiltroStatus] = useState<string>(statusInicial?.status || 'ATIVO_LIBERADO');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('TODAS');
  const [filtroCondicao, setFiltroCondicao] = useState<string>('TODAS');
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [paginaVisivel, setPaginaVisivel] = useState(80);
  const [modoPlanilha, setModoPlanilha] = useState(false);

  useEffect(() => {
    if (statusInicial?.status) {
      setFiltroStatus(statusInicial.status);
    }
  }, [statusInicial]);

  // Modal de criar/editar equipamento
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');

  // Modal de exclusão
  const [itemExcluir, setItemExcluir] = useState<EquipamentoItem | null>(null);
  const [atualizandoLote, setAtualizandoLote] = useState(false);

  // Modal de edição em massa
  const [modalLoteAberto, setModalLoteAberto] = useState(false);
  const [loteAlterarLocal, setLoteAlterarLocal] = useState(true);
  const [loteLocalizacao, setLoteLocalizacao] = useState('');
  const [loteAlterarObs, setLoteAlterarObs] = useState(true);
  const [loteObsModo, setLoteObsModo] = useState<'substituir' | 'acrescentar' | 'limpar'>('substituir');
  const [loteObservacoes, setLoteObservacoes] = useState('');
  const [loteAlterarStatus, setLoteAlterarStatus] = useState(false);
  const [loteStatus, setLoteStatus] = useState<StatusEquipamento>('Ativo');
  const [loteAlterarCondicao, setLoteAlterarCondicao] = useState(false);
  const [loteCondicao, setLoteCondicao] = useState('Bom');
  const [loteAlterarCategoria, setLoteAlterarCategoria] = useState(false);
  const [loteCategoria, setLoteCategoria] = useState('Notebook');
  const [loteAlterarPerm, setLoteAlterarPerm] = useState(false);
  const [loteUsoPerm, setLoteUsoPerm] = useState(false);
  const [loteLocalPerm, setLoteLocalPerm] = useState('');
  const [loteRespPerm, setLoteRespPerm] = useState('');
  const [loteMotivoPerm, setLoteMotivoPerm] = useState('');
  const [erroLote, setErroLote] = useState('');
  const [salvandoLote, setSalvandoLote] = useState(false);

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

  const resumo = useMemo(() => {
    let total = 0;
    let ativos = 0;
    let perm = 0;
    let manut = 0;
    let inat = 0;
    for (const it of itens) {
      const q = Number(it.quantidade || 1);
      total += q;
      if (it.usoPermanente) perm += q;
      else if (it.statusEquipamento === 'Manutenção') manut += q;
      else if (it.statusEquipamento === 'Inativo') inat += q;
      else ativos += q;
    }
    return { total, ativos, perm, manut, inat };
  }, [itens]);

  const categoriasDisponiveis = useMemo(() => {
    const set = new Set<string>(CATEGORIAS_EQUIPAMENTO);
    itens.forEach((it) => {
      if (it.categoria) set.add(it.categoria);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [itens]);

  const condicoesDisponiveis = useMemo(() => {
    const set = new Set<string>(ESTADOS_CONSERVACAO_LIST);
    itens.forEach((it) => {
      if (it.estadoConservacao && it.estadoConservacao.length <= 30) set.add(it.estadoConservacao);
    });
    return Array.from(set);
  }, [itens]);

  const localizacoesExistentes = useMemo(() => {
    const set = new Set<string>([
      'Armário / Sala TI',
      'ACESSA',
      'Secretaria',
      'Sala dos Professores',
      'Biblioteca',
      'Laboratório'
    ]);
    itens.forEach((it) => {
      if (it.localizacao && it.localizacao.trim()) set.add(it.localizacao.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtered = itens.filter((it) => {
      if (filtroStatus === 'USO_PERMANENTE' && !it.usoPermanente) return false;
      if (filtroStatus === 'ATIVO_LIBERADO' && (it.usoPermanente || it.statusEquipamento !== 'Ativo')) return false;
      if (filtroStatus === 'TODOS_ATIVOS' && it.statusEquipamento !== 'Ativo') return false;
      if (filtroStatus === 'Manutenção' && (it.usoPermanente || it.statusEquipamento !== 'Manutenção')) return false;
      if (filtroStatus === 'Inativo' && (it.usoPermanente || it.statusEquipamento !== 'Inativo')) return false;
      if (filtroCategoria !== 'TODAS' && it.categoria !== filtroCategoria) return false;
      if (filtroCondicao !== 'TODAS' && it.estadoConservacao !== filtroCondicao) return false;
      if (q) {
        const hay = `${it.nome} ${it.fabricante} ${it.modelo} ${it.patrimonio} ${it.numeroSerie} ${it.categoria} ${it.localizacao} ${it.localPermanente || ''} ${it.responsavelPermanente || ''} ${it.observacoes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (ordenar === 'categoria') return a.categoria.localeCompare(b.categoria, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR');
      if (ordenar === 'status') return a.statusEquipamento.localeCompare(b.statusEquipamento, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR');
      if (ordenar === 'local') return (a.localizacao || '').localeCompare(b.localizacao || '', 'pt-BR');
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [itens, busca, filtroStatus, filtroCategoria, filtroCondicao, ordenar]);

  const visiveis = useMemo(() => itensFiltrados.slice(0, paginaVisivel), [itensFiltrados, paginaVisivel]);

  const abrirNovo = () => {
    setEditandoId(null);
    setForm({ ...EMPTY_FORM });
    setErroForm('');
    setModalAberto(true);
  };

  const abrirEdicao = (it: EquipamentoItem) => {
    setEditandoId(it.id);
    setForm({
      nome: it.nome || '',
      fabricante: it.fabricante || '',
      modelo: it.modelo || '',
      patrimonio: it.patrimonio || '',
      numeroSerie: it.numeroSerie || '',
      categoria: it.categoria || 'Outros',
      statusEquipamento: it.statusEquipamento || 'Ativo',
      estadoConservacao: it.estadoConservacao || 'Bom',
      localizacao: it.localizacao || '',
      quantidade: it.quantidade ?? 1,
      usoPermanente: Boolean(it.usoPermanente),
      responsavelPermanente: it.responsavelPermanente || '',
      localPermanente: it.localPermanente || '',
      motivoUsoPermanente: it.motivoUsoPermanente || '',
      observacoes: it.observacoes || ''
    });
    setErroForm('');
    setModalAberto(true);
  };

  const salvarEquipamento = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroForm('');
    if (!form.nome.trim() && !form.modelo.trim()) {
      setErroForm('Informe o nome ou modelo do equipamento.');
      return;
    }
    setSalvando(true);
    try {
      const url = editandoId ? `/api/equipamentos/itens/${editandoId}` : '/api/equipamentos/itens';
      const method = editandoId ? 'PUT' : 'POST';
      const resp = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(form)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErroForm(data.error || 'Erro ao salvar equipamento.');
        return;
      }
      setModalAberto(false);
      onAtualizado(editandoId ? 'Equipamento atualizado com sucesso.' : 'Equipamento cadastrado com sucesso.');
    } catch {
      setErroForm('Erro de conexão ao salvar.');
    } finally {
      setSalvando(false);
    }
  };

  const confirmarExclusao = async () => {
    if (!itemExcluir) return;
    try {
      const resp = await fetch(`/api/equipamentos/itens/${itemExcluir.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (resp.ok) {
        setItemExcluir(null);
        onAtualizado('Equipamento excluído do inventário.');
      }
    } catch {
      // ignora
    }
  };

  const aplicarStatusLote = async (novoStatus: StatusEquipamento) => {
    if (selecionados.size === 0) return;
    setAtualizandoLote(true);
    try {
      const resp = await fetch('/api/equipamentos/itens/lote-status', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ids: Array.from(selecionados), statusEquipamento: novoStatus })
      });
      if (resp.ok) {
        setSelecionados(new Set());
        onAtualizado(`Status atualizado para "${novoStatus}" em ${selecionados.size} item(ns).`);
      }
    } finally {
      setAtualizandoLote(false);
    }
  };

  const toggleSelectAll = () => {
    if (selecionados.size >= visiveis.length && visiveis.length > 0) {
      setSelecionados(new Set());
    } else {
      setSelecionados(new Set(visiveis.map((v) => v.id)));
    }
  };

  const selecionarTodosFiltrados = () => {
    setSelecionados(new Set(itensFiltrados.slice(0, 2000).map((v) => v.id)));
  };

  const toggleSelectOne = (id: string) => {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const itensSelecionadosLista = useMemo(
    () => itens.filter((it) => selecionados.has(it.id)),
    [itens, selecionados]
  );

  const abrirModalEdicaoMassa = (selecionarFiltradosSeVazio = false) => {
    let targetIds = Array.from(selecionados);
    if (targetIds.length === 0 && selecionarFiltradosSeVazio) {
      const idsFiltrados = itensFiltrados.slice(0, 2000).map((it) => it.id);
      if (idsFiltrados.length === 0) return;
      setSelecionados(new Set(idsFiltrados));
      targetIds = idsFiltrados;
    }
    if (targetIds.length === 0) return;

    const firstSelected = itens.find((it) => it.id === targetIds[0]);
    setLoteAlterarLocal(true);
    setLoteLocalizacao(firstSelected?.localizacao || '');
    setLoteAlterarObs(true);
    setLoteObsModo('acrescentar');
    setLoteObservacoes('');
    setLoteAlterarStatus(false);
    setLoteStatus(firstSelected?.statusEquipamento || 'Ativo');
    setLoteAlterarCondicao(false);
    setLoteCondicao(firstSelected?.estadoConservacao || 'Bom');
    setLoteAlterarCategoria(false);
    setLoteCategoria(firstSelected?.categoria || 'Notebook');
    setLoteAlterarPerm(false);
    setLoteUsoPerm(false);
    setLoteLocalPerm('');
    setLoteRespPerm('');
    setLoteMotivoPerm('');
    setErroLote('');
    setModalLoteAberto(true);
  };

  const salvarEdicaoMassa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroLote('');

    const ids = Array.from(selecionados);
    if (ids.length === 0) {
      setErroLote('Nenhum equipamento selecionado.');
      return;
    }
    if (
      !loteAlterarLocal &&
      !loteAlterarObs &&
      !loteAlterarStatus &&
      !loteAlterarCondicao &&
      !loteAlterarCategoria &&
      !loteAlterarPerm
    ) {
      setErroLote('Marque pelo menos um campo (Localização, Observações, Status, etc.) para aplicar.');
      return;
    }
    if (loteAlterarLocal && !loteLocalizacao.trim()) {
      setErroLote('Informe a nova localização ou desmarque a opção de alterar localização.');
      return;
    }
    if (loteAlterarObs && loteObsModo === 'acrescentar' && !loteObservacoes.trim()) {
      setErroLote('Digite o texto que deseja acrescentar nas observações.');
      return;
    }

    const payload: Record<string, any> = { ids };
    if (loteAlterarLocal) {
      payload.localizacao = { modo: 'substituir', valor: loteLocalizacao.trim() };
    }
    if (loteAlterarObs) {
      payload.observacoes = {
        modo: loteObsModo,
        valor: loteObsModo === 'limpar' ? '' : loteObservacoes.trim()
      };
    }
    if (loteAlterarStatus) {
      payload.statusEquipamento = loteStatus;
    }
    if (loteAlterarCondicao) {
      payload.estadoConservacao = loteCondicao;
    }
    if (loteAlterarCategoria) {
      payload.categoria = loteCategoria;
    }
    if (loteAlterarPerm) {
      payload.usoPermanente = {
        alterar: true,
        ativo: loteUsoPerm,
        localPermanente: loteLocalPerm.trim(),
        responsavelPermanente: loteRespPerm.trim(),
        motivoUsoPermanente: loteMotivoPerm.trim()
      };
    }

    setSalvandoLote(true);
    try {
      const resp = await fetch('/api/equipamentos/itens/lote-editar', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErroLote(data.error || 'Erro ao aplicar edição em massa.');
        return;
      }
      setModalLoteAberto(false);
      setSelecionados(new Set());
      onAtualizado(`Alterações em massa aplicadas em ${data.modified ?? ids.length} equipamento(s).`);
    } catch {
      setErroLote('Erro de conexão ao salvar edição em massa.');
    } finally {
      setSalvandoLote(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 5 Cards de Resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setFiltroStatus('TODOS')}
          className={`text-left rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
            filtroStatus === 'TODOS' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 hover:border-cyan-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${filtroStatus === 'TODOS' ? 'text-slate-300' : 'text-slate-500'}`}>
              Total em Estoque
            </span>
            <Package className={`w-4 h-4 ${filtroStatus === 'TODOS' ? 'text-cyan-300' : 'text-cyan-600'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{resumo.total}</div>
        </button>

        <button
          type="button"
          onClick={() => setFiltroStatus(filtroStatus === 'ATIVO_LIBERADO' ? 'TODOS' : 'ATIVO_LIBERADO')}
          className={`text-left rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
            filtroStatus === 'ATIVO_LIBERADO' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-slate-200 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${filtroStatus === 'ATIVO_LIBERADO' ? 'text-emerald-100' : 'text-slate-500'}`}>
              Ativos (Liberados)
            </span>
            <CheckCircle2 className={`w-4 h-4 ${filtroStatus === 'ATIVO_LIBERADO' ? 'text-white' : 'text-emerald-600'}`} />
          </div>
          <div className={`mt-2 text-2xl font-black ${filtroStatus === 'ATIVO_LIBERADO' ? 'text-white' : 'text-emerald-700'}`}>
            {resumo.ativos}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFiltroStatus(filtroStatus === 'USO_PERMANENTE' ? 'TODOS' : 'USO_PERMANENTE')}
          className={`text-left rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
            filtroStatus === 'USO_PERMANENTE' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-slate-200 hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${filtroStatus === 'USO_PERMANENTE' ? 'text-amber-100' : 'text-slate-500'}`}>
              Uso Permanente
            </span>
            <Building2 className={`w-4 h-4 ${filtroStatus === 'USO_PERMANENTE' ? 'text-white' : 'text-amber-600'}`} />
          </div>
          <div className={`mt-2 text-2xl font-black ${filtroStatus === 'USO_PERMANENTE' ? 'text-white' : 'text-amber-700'}`}>
            {resumo.perm}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFiltroStatus(filtroStatus === 'Manutenção' ? 'TODOS' : 'Manutenção')}
          className={`text-left rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
            filtroStatus === 'Manutenção' ? 'bg-orange-600 text-white border-orange-600' : 'bg-white border-slate-200 hover:border-orange-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${filtroStatus === 'Manutenção' ? 'text-orange-100' : 'text-slate-500'}`}>
              Manutenção
            </span>
            <AlertTriangle className={`w-4 h-4 ${filtroStatus === 'Manutenção' ? 'text-white' : 'text-orange-500'}`} />
          </div>
          <div className={`mt-2 text-2xl font-black ${filtroStatus === 'Manutenção' ? 'text-white' : 'text-orange-600'}`}>
            {resumo.manut}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFiltroStatus(filtroStatus === 'Inativo' ? 'TODOS' : 'Inativo')}
          className={`text-left rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
            filtroStatus === 'Inativo' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white border-slate-200 hover:border-rose-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${filtroStatus === 'Inativo' ? 'text-rose-100' : 'text-slate-500'}`}>
              Inativos
            </span>
            <XCircle className={`w-4 h-4 ${filtroStatus === 'Inativo' ? 'text-white' : 'text-rose-500'}`} />
          </div>
          <div className={`mt-2 text-2xl font-black ${filtroStatus === 'Inativo' ? 'text-white' : 'text-rose-600'}`}>
            {resumo.inat}
          </div>
        </button>
      </div>

      {/* Cabeçalho + Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Laptop className="w-4 h-4 text-cyan-700" />
              Inventário de Equipamentos ({itensFiltrados.length})
            </h3>
            <p className="text-xs text-slate-500">
              Listagem geral com identificação de status operacional, uso permanente e disponibilidade
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(selecionados.size > 0 || itensFiltrados.length > 0) && (
              <button
                type="button"
                onClick={() =>
                  gerarEtiquetasPatrimonioPDF(
                    selecionados.size > 0 ? itensSelecionadosLista : itensFiltrados
                  )
                }
                title={
                  selecionados.size > 0
                    ? `Gerar PDF A4 com etiquetas dos ${selecionados.size} itens selecionados`
                    : `Gerar PDF A4 com etiquetas dos ${itensFiltrados.length} itens filtrados`
                }
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4 text-slate-600" />
                {selecionados.size > 0
                  ? `Etiquetas PDF (${selecionados.size})`
                  : `Etiquetas PDF (${itensFiltrados.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={onAbrirKits}
              className="px-3.5 py-2 rounded-xl border border-cyan-300 bg-cyan-50 text-cyan-800 hover:bg-cyan-100 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              Kits de Equipamentos
              <span className="px-1.5 py-0.5 rounded-md bg-cyan-600 text-white text-[10px]">{totalKits}</span>
            </button>
            {isOperador && !isSomenteLeitura && (
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setModoPlanilha(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    !modoPlanilha
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  Lista
                </button>
                <button
                  type="button"
                  onClick={() => setModoPlanilha(true)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    modoPlanilha
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5 text-cyan-500" />
                  Modo Planilha
                </button>
              </div>
            )}
            {isOperador && !isSomenteLeitura && !modoPlanilha && itensFiltrados.length > 0 && (
              <button
                type="button"
                onClick={() => abrirModalEdicaoMassa(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5 text-cyan-300" />
                {selecionados.size > 0
                  ? `Editar Selecionados (${selecionados.size})`
                  : `Editar em Massa (${itensFiltrados.length})`}
              </button>
            )}
            {isOperador && !isSomenteLeitura && (
              <button
                type="button"
                onClick={abrirNovo}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Novo Equipamento
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setPaginaVisivel(80);
              }}
              placeholder="Buscar nome, série, patrimônio, sala, observação..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <select
            value={filtroStatus}
            onChange={(e) => {
              setFiltroStatus(e.target.value);
              setPaginaVisivel(80);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
          >
            <option value="ATIVO_LIBERADO">Status: Ativos (Liberados)</option>
            <option value="TODOS_ATIVOS">Status: Todos os Ativos</option>
            <option value="USO_PERMANENTE">Status: Uso Permanente</option>
            <option value="Manutenção">Status: Manutenção</option>
            <option value="Inativo">Status: Inativos</option>
            <option value="TODOS">Status: Todos</option>
          </select>

          <select
            value={filtroCategoria}
            onChange={(e) => {
              setFiltroCategoria(e.target.value);
              setPaginaVisivel(80);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
          >
            <option value="TODAS">Categoria: Todas</option>
            {categoriasDisponiveis.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={filtroCondicao}
            onChange={(e) => {
              setFiltroCondicao(e.target.value);
              setPaginaVisivel(80);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
          >
            <option value="TODAS">Condição: Todas</option>
            {condicoesDisponiveis.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={ordenar}
            onChange={(e) => setOrdenar(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
          >
            <option value="nome">Ordenar: Nome (A → Z)</option>
            <option value="categoria">Ordenar: Categoria</option>
            <option value="status">Ordenar: Status</option>
            <option value="local">Ordenar: Localização</option>
          </select>
        </div>

        {/* Barra de ação em lote */}
        {isOperador && !isSomenteLeitura && !modoPlanilha && selecionados.size > 0 && (
          <div className="p-3 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold">
                {selecionados.size} item(ns) selecionado(s)
              </span>
              {itensFiltrados.length > selecionados.size && (
                <button
                  type="button"
                  onClick={selecionarTodosFiltrados}
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-bold border border-slate-700 cursor-pointer"
                >
                  Selecionar todos os {Math.min(itensFiltrados.length, 2000)} filtrados
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => abrirModalEdicaoMassa(false)}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar em Massa ({selecionados.size})
              </button>
              <button
                type="button"
                onClick={() => gerarEtiquetasPatrimonioPDF(itensSelecionadosLista)}
                className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Etiquetas ({selecionados.size})
              </button>
              <button
                type="button"
                disabled={atualizandoLote}
                onClick={() => aplicarStatusLote('Ativo')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold cursor-pointer"
              >
                Ativo
              </button>
              <button
                type="button"
                disabled={atualizandoLote}
                onClick={() => aplicarStatusLote('Manutenção')}
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-bold cursor-pointer"
              >
                Manutenção
              </button>
              <button
                type="button"
                disabled={atualizandoLote}
                onClick={() => aplicarStatusLote('Inativo')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold cursor-pointer"
              >
                Inativo
              </button>
              <button
                type="button"
                onClick={() => setSelecionados(new Set())}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
              >
                Limpar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tabela de Inventário / Modo Planilha */}
      {modoPlanilha && isOperador && !isSomenteLeitura ? (
        <InventarioPlanilha
          itensFiltrados={itensFiltrados}
          categoriasDisponiveis={categoriasDisponiveis}
          condicoesDisponiveis={condicoesDisponiveis}
          localizacoesExistentes={localizacoesExistentes}
          onSalvarSucesso={(msg) => onAtualizado(msg)}
          onSair={() => setModoPlanilha(false)}
        />
      ) : (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {carregando ? (
          <div className="py-12 text-center text-xs font-bold text-slate-500">Carregando inventário...</div>
        ) : itensFiltrados.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <Package className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-extrabold text-slate-800">Nenhum equipamento encontrado</div>
            <p className="text-xs text-slate-500">
              {itens.length === 0
                ? 'Vá na aba "Importar & Backups" para carregar a planilha base do inventário com 1 clique.'
                : 'Ajuste os filtros ou limpe o campo de busca.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                    {isOperador && !isSomenteLeitura && (
                      <th className="px-3 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={visiveis.length > 0 && selecionados.size === visiveis.length}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 accent-cyan-600 rounded"
                        />
                      </th>
                    )}
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Equipamento / Modelo</th>
                    <th className="px-3 py-3">Patrimônio / Série</th>
                    <th className="px-3 py-3">Categoria</th>
                    <th className="px-3 py-3">Condição</th>
                    <th className="px-3 py-3">Qtd / Local</th>
                    <th className="px-3 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visiveis.map((it) => {
                    const statusBadge = it.usoPermanente
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : it.statusEquipamento === 'Ativo'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : it.statusEquipamento === 'Manutenção'
                      ? 'bg-orange-50 text-orange-700 border-orange-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200';

                    const oc = ocupacaoHoje[it.id];
                    const kitsDoItem = kitsPorItemMap.get(it.id) || [];
                    const liberado = !it.usoPermanente && it.statusEquipamento === 'Ativo';
                    const bloqueadoAgora = Boolean(oc?.retirado);
                    const podeSubstituir =
                      Boolean(onSubstituirItem) &&
                      isOperador &&
                      !isSomenteLeitura &&
                      !it.usoPermanente &&
                      (it.statusEquipamento !== 'Ativo' || kitsDoItem.length > 0);

                    return (
                      <tr key={it.id} className="hover:bg-slate-50/80 transition-colors">
                        {isOperador && !isSomenteLeitura && (
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={selecionados.has(it.id)}
                              onChange={() => toggleSelectOne(it.id)}
                              className="w-4 h-4 accent-cyan-600 rounded"
                            />
                          </td>
                        )}
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold ${statusBadge}`}>
                              {it.usoPermanente ? 'Uso Permanente' : it.statusEquipamento}
                            </span>
                            {oc && (
                              <span
                                title={
                                  oc.viaKitNome
                                    ? `${oc.retirado ? 'Em uso' : 'Reservado hoje'} via kit "${oc.viaKitNome}" — ${oc.solicitante}${oc.turmaOuSala ? ` (${oc.turmaOuSala})` : ''}`
                                    : `${oc.retirado ? 'Em uso' : 'Reservado hoje'} por ${oc.solicitante}${oc.turmaOuSala ? ` (${oc.turmaOuSala})` : ''}`
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${
                                  oc.retirado
                                    ? 'bg-cyan-50 text-cyan-900 border-cyan-300'
                                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                }`}
                              >
                                <Lock className="w-2.5 h-2.5" />
                                {oc.viaKitNome
                                  ? `${oc.retirado ? 'Emprestado' : 'Reservado'} (Kit)`
                                  : oc.retirado
                                  ? 'Em Uso Hoje'
                                  : 'Reservado Hoje'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-extrabold text-slate-900">{it.nome}</div>
                          <div className="text-[11px] text-slate-500">
                            {[it.fabricante, it.modelo].filter(Boolean).join(' · ') || '-'}
                          </div>
                          {kitsDoItem.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {kitsDoItem.map((k) => (
                                <span
                                  key={k.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-[10px] font-bold text-cyan-900"
                                >
                                  <Layers className="w-2.5 h-2.5" />
                                  Kit: {k.nome}
                                </span>
                              ))}
                            </div>
                          )}
                          {oc?.viaKitNome && (
                            <div className="text-[10px] font-semibold text-cyan-800 mt-0.5">
                              Bloqueado via {oc.viaKitNome} · {oc.solicitante}
                            </div>
                          )}
                          {it.usoPermanente && (it.localPermanente || it.responsavelPermanente) && (
                            <div className="mt-1 inline-flex items-center gap-2 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                              <MapPin className="w-3 h-3" />
                              <span>{it.localPermanente || it.localizacao || '-'}</span>
                              {it.responsavelPermanente && (
                                <>
                                  <User className="w-3 h-3" />
                                  <span>{it.responsavelPermanente}</span>
                                </>
                              )}
                            </div>
                          )}
                          {it.observacoes && (
                            <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1 max-w-xs" title={it.observacoes}>
                              {it.observacoes}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {it.patrimonio || it.numeroSerie ? (
                            <span className="px-2 py-1 rounded-lg bg-cyan-50 border border-cyan-200 text-cyan-900 font-mono text-[11px] font-bold">
                              {it.patrimonio || it.numeroSerie}
                            </span>
                          ) : (
                            <span className="text-slate-400">S/N</span>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]">
                            {it.categoria}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className="text-[11px] font-bold text-slate-700 line-clamp-1 max-w-[140px]" title={it.estadoConservacao}>
                            {it.estadoConservacao || 'Bom'}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{it.quantidade ?? 1} un.</div>
                          <div className="text-[11px] text-slate-500 max-w-[140px] truncate" title={it.localizacao}>
                            {it.localizacao || 'Armário / Sala TI'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {liberado && !isSomenteLeitura && (
                              bloqueadoAgora ? (
                                <span
                                  title={
                                    oc?.viaKitNome
                                      ? `Bloqueado porque o kit "${oc.viaKitNome}" está em uso por ${oc.solicitante}`
                                      : `Emprestado no momento para ${oc?.solicitante}`
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-not-allowed"
                                >
                                  <Lock className="w-3 h-3" />
                                  Em Uso
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onEmprestarItem(it)}
                                  className="px-2.5 py-1.5 rounded-lg bg-cyan-50 hover:bg-cyan-600 text-cyan-800 hover:text-white border border-cyan-200 text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <ArrowLeftRight className="w-3.5 h-3.5" />
                                  Emprestar
                                </button>
                              )
                            )}
                            {podeSubstituir && onSubstituirItem && (
                              <button
                                type="button"
                                onClick={() => onSubstituirItem(it)}
                                title="Substituir este equipamento por outro nos kits e reservas"
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                  it.statusEquipamento !== 'Ativo'
                                    ? 'bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border-amber-300'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                                Substituir
                              </button>
                            )}
                            {it.usoPermanente && (
                              <button
                                type="button"
                                onClick={() => gerarTermoUsoPermanentePDF(it)}
                                title="Baixar Termo de Uso Permanente (PDF)"
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                Termo Fixo
                              </button>
                            )}
                            {isOperador && !isSomenteLeitura && (
                              <button
                                type="button"
                                onClick={() => abrirEdicao(it)}
                                title="Editar equipamento"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {isGestao && !isSomenteLeitura && (
                              <button
                                type="button"
                                onClick={() => setItemExcluir(it)}
                                title="Excluir equipamento"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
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

            {itensFiltrados.length > paginaVisivel && (
              <div className="p-4 border-t border-slate-200 text-center">
                <button
                  type="button"
                  onClick={() => setPaginaVisivel((p) => p + 100)}
                  className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold cursor-pointer"
                >
                  Carregar mais ({itensFiltrados.length - paginaVisivel} restantes)
                </button>
              </div>
            )}
          </>
        )}
      </div>
      )}

      {/* Modal Criar / Editar Equipamento */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {editandoId ? 'Editar Equipamento' : 'Novo Equipamento'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvarEquipamento} className="p-5 overflow-y-auto space-y-4">
              {erroForm && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {erroForm}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nome / Identificação *</label>
                  <input
                    type="text"
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    placeholder="Ex: Chromebook Samsung 4 - 01, LENOVO IdeaPad S145..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fabricante</label>
                  <input
                    type="text"
                    value={form.fabricante}
                    onChange={(e) => setForm({ ...form, fabricante: e.target.value })}
                    placeholder="Ex: POSITIVO, SAMSUNG, LENOVO"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Modelo</label>
                  <input
                    type="text"
                    value={form.modelo}
                    onChange={(e) => setForm({ ...form, modelo: e.target.value })}
                    placeholder="Ex: N1110 (64 GB), T2072"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Patrimônio / Nº de Série</label>
                  <input
                    type="text"
                    value={form.patrimonio}
                    onChange={(e) => setForm({ ...form, patrimonio: e.target.value, numeroSerie: e.target.value })}
                    placeholder="Ex: PE06SCKV, 0ANS9QCY304..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={form.categoria}
                    onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                  >
                    {categoriasDisponiveis.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Status Operacional</label>
                  <select
                    value={form.statusEquipamento}
                    onChange={(e) => setForm({ ...form, statusEquipamento: e.target.value as StatusEquipamento })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                  >
                    {STATUS_EQUIPAMENTO_LIST.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Estado de Conservação</label>
                  <select
                    value={form.estadoConservacao}
                    onChange={(e) => setForm({ ...form, estadoConservacao: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
                  >
                    {ESTADOS_CONSERVACAO_LIST.map((e) => (
                      <option key={e} value={e}>{e}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Localização</label>
                  <input
                    type="text"
                    value={form.localizacao}
                    onChange={(e) => setForm({ ...form, localizacao: e.target.value })}
                    placeholder="Ex: Armário / Sala TI, ACESSA, Secretaria"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Quantidade</label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={form.quantidade}
                    onChange={(e) => setForm({ ...form, quantidade: Number(e.target.value) || 1 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Bloco Uso Permanente */}
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.usoPermanente}
                    onChange={(e) => setForm({ ...form, usoPermanente: e.target.checked })}
                    className="w-4 h-4 accent-amber-600"
                  />
                  <span className="text-xs font-extrabold text-amber-900">
                    Alocar em Uso Permanente / Fixo (bloqueia empréstimo comum)
                  </span>
                </label>
                {form.usoPermanente && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">Sala / Setor Fixo</label>
                      <input
                        type="text"
                        value={form.localPermanente}
                        onChange={(e) => setForm({ ...form, localPermanente: e.target.value })}
                        placeholder="Ex: Sala 09, Direção, Coordenação..."
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">Responsável Fixo</label>
                      <input
                        type="text"
                        value={form.responsavelPermanente}
                        onChange={(e) => setForm({ ...form, responsavelPermanente: e.target.value })}
                        placeholder="Nome do professor ou setor"
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">Motivo / Detalhe da Alocação</label>
                      <input
                        type="text"
                        value={form.motivoUsoPermanente}
                        onChange={(e) => setForm({ ...form, motivoUsoPermanente: e.target.value })}
                        placeholder="Ex: Estação de trabalho fixa da sala"
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Observações Técnicas</label>
                <textarea
                  rows={2}
                  value={form.observacoes}
                  onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                  placeholder="Ex: Etiqueta, condição de teclado/tela, detalhes de manutenção..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {salvando ? 'Salvando...' : editandoId ? 'Salvar Alterações' : 'Cadastrar Equipamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edição em Massa */}
      {modalLoteAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-cyan-300" />
                  Editar Equipamentos em Massa ({selecionados.size})
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Marque apenas os campos que deseja alterar — os campos desmarcados continuam como estão em cada item.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalLoteAberto(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvarEdicaoMassa} className="p-5 overflow-y-auto space-y-4">
              {erroLote && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {erroLote}
                </div>
              )}

              {/* Preview dos itens selecionados */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-extrabold text-slate-600 uppercase mb-1.5">
                  Itens selecionados ({itensSelecionadosLista.length})
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {itensSelecionadosLista.slice(0, 12).map((it) => (
                    <span
                      key={it.id}
                      className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-700"
                    >
                      {it.nome}
                      {it.patrimonio ? ` [${it.patrimonio}]` : ''}
                    </span>
                  ))}
                  {itensSelecionadosLista.length > 12 && (
                    <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-[11px] font-extrabold text-cyan-800">
                      +{itensSelecionadosLista.length - 12} mais
                    </span>
                  )}
                </div>
              </div>

              {/* 1. Localização */}
              <div className={`p-4 rounded-xl border transition-colors ${loteAlterarLocal ? 'border-cyan-300 bg-cyan-50/40' : 'border-slate-200 bg-slate-50/50'}`}>
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={loteAlterarLocal}
                    onChange={(e) => setLoteAlterarLocal(e.target.checked)}
                    className="w-4 h-4 accent-cyan-600"
                  />
                  <MapPin className="w-4 h-4 text-cyan-700" />
                  <span className="text-xs font-extrabold text-slate-900">Alterar Localização</span>
                </label>
                {loteAlterarLocal && (
                  <div className="mt-3 space-y-2">
                    <input
                      type="text"
                      value={loteLocalizacao}
                      onChange={(e) => setLoteLocalizacao(e.target.value)}
                      placeholder="Ex: Armário 2 / Sala TI, Carrinho B, ACESSA, Secretaria..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {localizacoesExistentes.slice(0, 10).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => setLoteLocalizacao(loc)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                            loteLocalizacao === loc
                              ? 'bg-cyan-600 text-white border-cyan-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-cyan-400'
                          }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Observações */}
              <div className={`p-4 rounded-xl border transition-colors ${loteAlterarObs ? 'border-cyan-300 bg-cyan-50/40' : 'border-slate-200 bg-slate-50/50'}`}>
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={loteAlterarObs}
                    onChange={(e) => setLoteAlterarObs(e.target.checked)}
                    className="w-4 h-4 accent-cyan-600"
                  />
                  <FileText className="w-4 h-4 text-cyan-700" />
                  <span className="text-xs font-extrabold text-slate-900">Alterar Observações Técnicas</span>
                </label>
                {loteAlterarObs && (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'acrescentar', label: 'Acrescentar às observações atuais' },
                        { id: 'substituir', label: 'Substituir observações atuais' },
                        { id: 'limpar', label: 'Limpar observações' }
                      ].map((op) => (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => setLoteObsModo(op.id as any)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer transition-colors ${
                            loteObsModo === op.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {op.label}
                        </button>
                      ))}
                    </div>

                    {loteObsModo !== 'limpar' ? (
                      <textarea
                        rows={3}
                        value={loteObservacoes}
                        onChange={(e) => setLoteObservacoes(e.target.value)}
                        placeholder={
                          loteObsModo === 'acrescentar'
                            ? 'Ex: Carregador conferido em 28/12 · Atualizado sistema...'
                            : 'Novo texto de observação para todos os itens selecionados...'
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    ) : (
                      <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        As observações técnicas dos {selecionados.size} item(ns) selecionado(s) serão apagadas.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Outros atributos opcionais */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="text-[11px] font-extrabold uppercase text-slate-500">
                  Outros campos em massa (opcional)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={loteAlterarStatus}
                        onChange={(e) => setLoteAlterarStatus(e.target.checked)}
                        className="w-4 h-4 accent-cyan-600"
                      />
                      Status
                    </label>
                    {loteAlterarStatus && (
                      <select
                        value={loteStatus}
                        onChange={(e) => setLoteStatus(e.target.value as StatusEquipamento)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                      >
                        {STATUS_EQUIPAMENTO_LIST.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={loteAlterarCondicao}
                        onChange={(e) => setLoteAlterarCondicao(e.target.checked)}
                        className="w-4 h-4 accent-cyan-600"
                      />
                      Condição
                    </label>
                    {loteAlterarCondicao && (
                      <select
                        value={loteCondicao}
                        onChange={(e) => setLoteCondicao(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                      >
                        {ESTADOS_CONSERVACAO_LIST.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={loteAlterarCategoria}
                        onChange={(e) => setLoteAlterarCategoria(e.target.checked)}
                        className="w-4 h-4 accent-cyan-600"
                      />
                      Categoria
                    </label>
                    {loteAlterarCategoria && (
                      <select
                        value={loteCategoria}
                        onChange={(e) => setLoteCategoria(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                      >
                        {categoriasDisponiveis.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* Uso Permanente em lote */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={loteAlterarPerm}
                      onChange={(e) => setLoteAlterarPerm(e.target.checked)}
                      className="w-4 h-4 accent-amber-600"
                    />
                    Alterar Uso Permanente / Fixo
                  </label>
                  {loteAlterarPerm && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-extrabold text-amber-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={loteUsoPerm}
                          onChange={(e) => setLoteUsoPerm(e.target.checked)}
                          className="w-4 h-4 accent-amber-600"
                        />
                        Manter alocados em Uso Permanente (desmarque para liberar todos para empréstimo)
                      </label>
                      {loteUsoPerm && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={loteLocalPerm}
                            onChange={(e) => setLoteLocalPerm(e.target.value)}
                            placeholder="Sala / Setor Fixo (ex: Sala 09)"
                            className="px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900"
                          />
                          <input
                            type="text"
                            value={loteRespPerm}
                            onChange={(e) => setLoteRespPerm(e.target.value)}
                            placeholder="Responsável Fixo"
                            className="px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900"
                          />
                          <input
                            type="text"
                            value={loteMotivoPerm}
                            onChange={(e) => setLoteMotivoPerm(e.target.value)}
                            placeholder="Motivo da alocação"
                            className="sm:col-span-2 px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalLoteAberto(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoLote}
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {salvandoLote ? 'Aplicando...' : `Aplicar em ${selecionados.size} item(ns)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Exclusão */}
      {itemExcluir && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">Excluir Equipamento</h3>
            <p className="text-xs text-slate-600">
              Tem certeza que deseja excluir <strong>{itemExcluir.nome}</strong>{' '}
              {itemExcluir.patrimonio ? `(${itemExcluir.patrimonio})` : ''} do inventário?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemExcluir(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarExclusao}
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

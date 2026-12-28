import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  CopyCheck,
  Printer,
  RotateCcw,
  Save,
  Table2,
  X
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  EquipamentoItem,
  STATUS_EQUIPAMENTO_LIST,
  StatusEquipamento
} from '../../modules/equipamentosTypes';
import { gerarEtiquetasPatrimonioPDF } from '../../modules/equipamentosPdf';

type PlanilhaColKey =
  | 'nome'
  | 'statusEquipamento'
  | 'estadoConservacao'
  | 'localizacao'
  | 'observacoes'
  | 'categoria'
  | 'patrimonio'
  | 'numeroSerie'
  | 'fabricante'
  | 'modelo'
  | 'quantidade'
  | 'usoPermanente'
  | 'localPermanente'
  | 'responsavelPermanente';

const PASTE_COLUMNS_ORDER: PlanilhaColKey[] = [
  'nome',
  'statusEquipamento',
  'estadoConservacao',
  'localizacao',
  'observacoes',
  'categoria',
  'patrimonio',
  'numeroSerie',
  'fabricante',
  'modelo',
  'quantidade',
  'localPermanente',
  'responsavelPermanente'
];

const COLUMN_LABELS: Record<PlanilhaColKey, string> = {
  nome: 'Nome / Identificação',
  statusEquipamento: 'Status',
  estadoConservacao: 'Condição',
  localizacao: 'Localização',
  observacoes: 'Observações Técnicas',
  categoria: 'Categoria',
  patrimonio: 'Patrimônio',
  numeroSerie: 'Nº de Série',
  fabricante: 'Fabricante',
  modelo: 'Modelo',
  quantidade: 'Quantidade',
  usoPermanente: 'Uso Permanente',
  localPermanente: 'Local Fixo',
  responsavelPermanente: 'Responsável Fixo'
};

interface InventarioPlanilhaProps {
  itensFiltrados: EquipamentoItem[];
  categoriasDisponiveis: string[];
  condicoesDisponiveis: string[];
  localizacoesExistentes: string[];
  onSalvarSucesso: (msg: string) => void;
  onSair: () => void;
}

function normalizePastedStatus(raw: string): StatusEquipamento {
  const s = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s.includes('manut')) return 'Manutenção';
  if (s.includes('inat') || s.includes('baix')) return 'Inativo';
  return 'Ativo';
}

export default function InventarioPlanilha({
  itensFiltrados,
  categoriasDisponiveis,
  condicoesDisponiveis,
  localizacoesExistentes,
  onSalvarSucesso,
  onSair
}: InventarioPlanilhaProps) {
  const [editsById, setEditsById] = useState<Record<string, Partial<EquipamentoItem>>>({});
  const [linhasSelecionadas, setLinhasSelecionadas] = useState<Set<string>>(new Set());
  const [limiteLinhas, setLimiteLinhas] = useState(150);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [confirmandoSaida, setConfirmandoSaida] = useState(false);
  const [activeCell, setActiveCell] = useState<{
    itemId: string;
    rowIndex: number;
    field: PlanilhaColKey;
  } | null>(null);

  const cellRefs = useRef<Map<string, HTMLInputElement | HTMLSelectElement>>(new Map());

  const linhasVisiveis = useMemo(
    () => itensFiltrados.slice(0, limiteLinhas),
    [itensFiltrados, limiteLinhas]
  );

  const itensOriginalMap = useMemo(() => {
    const map = new Map<string, EquipamentoItem>();
    itensFiltrados.forEach((it) => map.set(it.id, it));
    return map;
  }, [itensFiltrados]);

  const getCellValue = useCallback(
    <K extends PlanilhaColKey>(item: EquipamentoItem, field: K): EquipamentoItem[K] => {
      const draft = editsById[item.id];
      if (draft && Object.prototype.hasOwnProperty.call(draft, field)) {
        return draft[field] as EquipamentoItem[K];
      }
      return item[field];
    },
    [editsById]
  );

  const isCellDirty = useCallback(
    (item: EquipamentoItem, field: PlanilhaColKey): boolean => {
      const draft = editsById[item.id];
      if (!draft || !Object.prototype.hasOwnProperty.call(draft, field)) return false;
      return draft[field] !== item[field];
    },
    [editsById]
  );

  const dirtyRowIds = useMemo(() => {
    const ids: string[] = [];
    for (const [id, draft] of Object.entries(editsById)) {
      const orig = itensOriginalMap.get(id);
      if (!orig) continue;
      const hasAnyDiff = (Object.keys(draft) as PlanilhaColKey[]).some(
        (k) => draft[k] !== orig[k]
      );
      if (hasAnyDiff) ids.push(id);
    }
    return ids;
  }, [editsById, itensOriginalMap]);

  const updateCell = useCallback(
    (item: EquipamentoItem, field: PlanilhaColKey, value: any) => {
      setErro('');
      setConfirmandoSaida(false);
      setEditsById((prev) => {
        const currentDraft = { ...(prev[item.id] || {}) };
        if (value === item[field]) {
          delete currentDraft[field];
        } else {
          (currentDraft as any)[field] = value;
        }
        if (field === 'usoPermanente' && value === false) {
          if (item.localPermanente) currentDraft.localPermanente = '';
          else delete currentDraft.localPermanente;
          if (item.responsavelPermanente) currentDraft.responsavelPermanente = '';
          else delete currentDraft.responsavelPermanente;
        }
        if (Object.keys(currentDraft).length === 0) {
          const next = { ...prev };
          delete next[item.id];
          return next;
        }
        return { ...prev, [item.id]: currentDraft };
      });
    },
    []
  );

  const reverterLinha = (id: string) => {
    setEditsById((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const descartarTudo = () => {
    setEditsById({});
    setErro('');
    setConfirmandoSaida(false);
  };

  const registerCellRef = (
    rowIndex: number,
    field: PlanilhaColKey,
    el: HTMLInputElement | HTMLSelectElement | null
  ) => {
    const key = `${rowIndex}:${field}`;
    if (el) cellRefs.current.set(key, el);
    else cellRefs.current.delete(key);
  };

  const focusCell = (rowIndex: number, field: PlanilhaColKey) => {
    const clamped = Math.max(0, Math.min(rowIndex, linhasVisiveis.length - 1));
    const el = cellRefs.current.get(`${clamped}:${field}`);
    if (el) {
      el.focus();
      if (el instanceof HTMLInputElement && el.type === 'text') {
        el.select();
      }
    }
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIndex: number,
    field: PlanilhaColKey,
    isSelect = false
  ) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (rowIndex > 0) {
        const prevItem = linhasVisiveis[rowIndex - 1];
        const currItem = linhasVisiveis[rowIndex];
        if (prevItem && currItem) {
          const valAbove = getCellValue(prevItem, field);
          updateCell(currItem, field, valAbove);
        }
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      focusCell(e.shiftKey ? rowIndex - 1 : rowIndex + 1, field);
      return;
    }

    if (!isSelect && e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(rowIndex + 1, field);
    } else if (!isSelect && e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell(rowIndex - 1, field);
    }
  };

  const handleCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startRowIndex: number,
    startField: PlanilhaColKey
  ) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text || (!text.includes('\n') && !text.includes('\t'))) {
      return;
    }

    e.preventDefault();
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') {
      lines.pop();
    }

    const startColIdx = PASTE_COLUMNS_ORDER.indexOf(startField);
    if (startColIdx === -1) return;

    setErro('');
    setConfirmandoSaida(false);
    setEditsById((prev) => {
      const next = { ...prev };
      lines.forEach((line, rOffset) => {
        const targetItem = linhasVisiveis[startRowIndex + rOffset];
        if (!targetItem) return;
        const cells = line.split('\t');
        const rowDraft = { ...(next[targetItem.id] || {}) };

        cells.forEach((rawVal, cOffset) => {
          const targetField = PASTE_COLUMNS_ORDER[startColIdx + cOffset];
          if (!targetField) return;
          let parsed: any = rawVal.trim();
          if (targetField === 'statusEquipamento') {
            parsed = normalizePastedStatus(parsed);
          } else if (targetField === 'quantidade') {
            const num = Number.parseInt(parsed.replace(/\D/g, ''), 10);
            parsed = Number.isFinite(num) && num >= 0 ? num : targetItem.quantidade;
          }
          if (parsed === targetItem[targetField]) {
            delete rowDraft[targetField];
          } else {
            (rowDraft as any)[targetField] = parsed;
          }
        });

        if (Object.keys(rowDraft).length === 0) {
          delete next[targetItem.id];
        } else {
          next[targetItem.id] = rowDraft;
        }
      });
      return next;
    });
  };

  const aplicarCelulaParaBaixo = () => {
    if (!activeCell) return;
    const sourceItem = itensOriginalMap.get(activeCell.itemId);
    if (!sourceItem) return;
    const val = getCellValue(sourceItem, activeCell.field);
    for (let i = activeCell.rowIndex + 1; i < linhasVisiveis.length; i++) {
      updateCell(linhasVisiveis[i], activeCell.field, val);
    }
  };

  const aplicarCelulaNasLinhas = (apenasSelecionadas: boolean) => {
    if (!activeCell) return;
    const sourceItem = itensOriginalMap.get(activeCell.itemId);
    if (!sourceItem) return;
    const val = getCellValue(sourceItem, activeCell.field);
    const alvos = apenasSelecionadas
      ? linhasVisiveis.filter((it) => linhasSelecionadas.has(it.id))
      : linhasVisiveis;
    for (const it of alvos) {
      updateCell(it, activeCell.field, val);
    }
  };

  const salvarPlanilha = useCallback(
    async (sairAposSalvar = false) => {
      if (dirtyRowIds.length === 0) {
        if (sairAposSalvar) onSair();
        return;
      }

      const payloadItems = dirtyRowIds
        .map((id) => {
          const orig = itensOriginalMap.get(id);
          const draft = editsById[id];
          if (!orig || !draft) return null;
          const patch: Record<string, any> = { id };
          (Object.keys(draft) as PlanilhaColKey[]).forEach((k) => {
            if (draft[k] !== orig[k]) {
              patch[k] = draft[k];
            }
          });
          return Object.keys(patch).length > 1 ? patch : null;
        })
        .filter(Boolean);

      if (payloadItems.length === 0) {
        if (sairAposSalvar) onSair();
        return;
      }

      setSalvando(true);
      setErro('');
      try {
        const resp = await fetch('/api/equipamentos/itens/lote-planilha', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ items: payloadItems })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setErro(data.error || 'Erro ao salvar alterações da planilha.');
          return;
        }
        setEditsById({});
        setConfirmandoSaida(false);
        onSalvarSucesso(
          `Planilha salva: ${data.modified ?? payloadItems.length} equipamento(s) atualizado(s).`
        );
        if (sairAposSalvar) {
          onSair();
        }
      } catch {
        setErro('Erro de conexão ao salvar alterações da planilha.');
      } finally {
        setSalvando(false);
      }
    },
    [dirtyRowIds, editsById, itensOriginalMap, onSair, onSalvarSucesso]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirtyRowIds.length > 0 && !salvando) {
          salvarPlanilha(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirtyRowIds.length, salvando, salvarPlanilha]);

  const activeItem = activeCell ? itensOriginalMap.get(activeCell.itemId) || null : null;
  const activeField = activeCell?.field || null;
  const activeVal =
    activeItem && activeField ? getCellValue(activeItem, activeField) : '';

  const todasVisiveisSelecionadas =
    linhasVisiveis.length > 0 && linhasVisiveis.every((it) => linhasSelecionadas.has(it.id));

  const toggleSelecionarTodas = () => {
    if (todasVisiveisSelecionadas) {
      setLinhasSelecionadas(new Set());
    } else {
      setLinhasSelecionadas(new Set(linhasVisiveis.map((it) => it.id)));
    }
  };

  const toggleSelecionarLinha = (id: string) => {
    setLinhasSelecionadas((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const tentarSair = () => {
    if (dirtyRowIds.length > 0) {
      setConfirmandoSaida(true);
    } else {
      onSair();
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <datalist id="planilha-localizacoes">
        {localizacoesExistentes.map((loc) => (
          <option key={loc} value={loc} />
        ))}
      </datalist>

      {/* Barra Superior Fixa da Planilha */}
      <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-cyan-300" />
            <span className="text-xs font-extrabold tracking-tight">
              Modo Planilha ({linhasVisiveis.length}
              {itensFiltrados.length > linhasVisiveis.length ? ` de ${itensFiltrados.length}` : ''} itens)
            </span>
          </div>
          <span className="text-xs text-slate-400">·</span>
          <span
            className={`text-xs font-bold tabular-nums ${
              dirtyRowIds.length > 0 ? 'text-amber-300' : 'text-slate-300'
            }`}
          >
            {dirtyRowIds.length > 0
              ? `${dirtyRowIds.length} linha(s) com alteração pendente`
              : 'Sem alterações pendentes'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(linhasSelecionadas.size > 0 || itensFiltrados.length > 0) && (
            <button
              type="button"
              onClick={() =>
                gerarEtiquetasPatrimonioPDF(
                  linhasSelecionadas.size > 0
                    ? itensFiltrados.filter((it) => linhasSelecionadas.has(it.id))
                    : itensFiltrados
                )
              }
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-cyan-300" />
              {linhasSelecionadas.size > 0
                ? `Etiquetas (${linhasSelecionadas.size})`
                : `Etiquetas (${itensFiltrados.length})`}
            </button>
          )}
          {dirtyRowIds.length > 0 && (
            <button
              type="button"
              onClick={descartarTudo}
              disabled={salvando}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Descartar
            </button>
          )}
          <button
            type="button"
            onClick={() => salvarPlanilha(false)}
            disabled={dirtyRowIds.length === 0 || salvando}
            className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {salvando
              ? 'Salvando...'
              : dirtyRowIds.length > 0
              ? `Salvar Alterações (${dirtyRowIds.length})`
              : 'Tudo Salvo'}
          </button>
          <button
            type="button"
            onClick={tentarSair}
            disabled={salvando}
            className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            Sair da Planilha
          </button>
        </div>
      </div>

      {/* Confirmação inline ao tentar sair com dados pendentes */}
      {confirmandoSaida && (
        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-amber-900">
            Existem {dirtyRowIds.length} linha(s) editada(s) que ainda não foram salvas no banco.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => salvarPlanilha(true)}
              disabled={salvando}
              className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-extrabold cursor-pointer"
            >
              Salvar e Sair
            </button>
            <button
              type="button"
              onClick={() => {
                descartarTudo();
                onSair();
              }}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
            >
              Descartar e Sair
            </button>
            <button
              type="button"
              onClick={() => setConfirmandoSaida(false)}
              className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
            >
              Continuar Editando
            </button>
          </div>
        </div>
      )}

      {erro && (
        <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-xs font-bold text-rose-800">
          {erro}
        </div>
      )}

      {/* Barra da Célula Ativa (Estilo Barra de Fórmulas + Copiar para baixo / Colar do Excel) */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        {activeItem && activeField ? (
          <>
            <div className="flex items-center gap-2 flex-1 min-w-[260px]">
              <span className="text-[11px] font-extrabold text-slate-600 whitespace-nowrap">
                {activeItem.nome} · {COLUMN_LABELS[activeField]}:
              </span>
              {activeField === 'usoPermanente' ? (
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeVal)}
                    onChange={(e) => updateCell(activeItem, 'usoPermanente', e.target.checked)}
                    className="w-4 h-4 accent-amber-600"
                  />
                  {activeVal ? 'Sim (Uso Permanente)' : 'Não (Liberado)'}
                </label>
              ) : (
                <input
                  type="text"
                  value={String(activeVal ?? '')}
                  onChange={(e) => {
                    if (activeField === 'quantidade') {
                      const n = Number.parseInt(e.target.value, 10);
                      updateCell(activeItem, activeField, Number.isFinite(n) ? n : 1);
                    } else if (activeField === 'statusEquipamento') {
                      updateCell(activeItem, activeField, normalizePastedStatus(e.target.value));
                    } else {
                      updateCell(activeItem, activeField, e.target.value);
                    }
                  }}
                  list={activeField === 'localizacao' ? 'planilha-localizacoes' : undefined}
                  placeholder={`Editar ${COLUMN_LABELS[activeField]}...`}
                  className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={aplicarCelulaParaBaixo}
                title="Copia o valor desta célula para todas as linhas abaixo na mesma coluna (Atalho na célula: Ctrl+D copia da linha acima)"
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ArrowDown className="w-3 h-3 text-cyan-700" />
                Copiar para baixo
              </button>
              {linhasSelecionadas.size > 0 && (
                <button
                  type="button"
                  onClick={() => aplicarCelulaNasLinhas(true)}
                  className="px-2.5 py-1 rounded-lg border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3 h-3" />
                  Aplicar nas {linhasSelecionadas.size} marcadas
                </button>
              )}
              <button
                type="button"
                onClick={() => aplicarCelulaNasLinhas(false)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <CopyCheck className="w-3 h-3 text-cyan-700" />
                Aplicar na coluna toda ({linhasVisiveis.length})
              </button>
            </div>
          </>
        ) : (
          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
            <span>Clique em qualquer célula para editar direto na grade.</span>
            <span aria-hidden="true">·</span>
            <span>Use Tab, Enter ou setas ↑↓ para navegar, Ctrl+D para repetir a linha acima e Ctrl+S para salvar.</span>
            <span aria-hidden="true">·</span>
            <span>Você também pode colar colunas direto do Excel ou Google Planilhas.</span>
          </div>
        )}
      </div>

      {/* Grade Estilo Planilha */}
      {linhasVisiveis.length === 0 ? (
        <div className="py-12 text-center text-xs font-bold text-slate-500">
          Nenhum equipamento nos filtros atuais para exibir na planilha.
        </div>
      ) : (
        <div className="overflow-auto max-h-[68vh] border-b border-slate-200">
          <table className="w-max min-w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 bg-slate-100 text-[11px] font-extrabold text-slate-600 border-b border-slate-300">
              <tr>
                <th className="sticky left-0 z-30 bg-slate-100 border-r border-slate-200 px-2 py-2 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={todasVisiveisSelecionadas}
                    onChange={toggleSelecionarTodas}
                    title="Selecionar todas as linhas visíveis"
                    className="w-3.5 h-3.5 accent-cyan-600 rounded"
                  />
                </th>
                <th className="sticky left-10 z-30 bg-slate-100 border-r border-slate-200 px-2 py-2 w-11 text-right font-mono tabular-nums">
                  #
                </th>
                <th className="md:sticky md:left-[84px] md:z-30 bg-slate-100 border-r border-slate-300 px-2.5 py-2 min-w-[230px]">
                  Nome / Identificação
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[125px]">Status</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[155px]">Condição</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[190px]">Localização</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[280px]">Observações Técnicas</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[140px]">Categoria</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[140px]">Patrimônio</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[140px]">Nº de Série</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[130px]">Fabricante</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[160px]">Modelo</th>
                <th className="border-r border-slate-200 px-2.5 py-2 w-20 text-right">Qtd</th>
                <th className="border-r border-slate-200 px-2.5 py-2 w-24 text-center">Uso Fixo</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[150px]">Local Fixo</th>
                <th className="border-r border-slate-200 px-2.5 py-2 min-w-[160px]">Responsável Fixo</th>
                <th className="px-2 py-2 w-12 text-center">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {linhasVisiveis.map((it, rowIndex) => {
                const rowDirty = Boolean(editsById[it.id]);
                const usoPerm = Boolean(getCellValue(it, 'usoPermanente'));
                const rowBg = rowDirty
                  ? 'bg-amber-50/40'
                  : rowIndex % 2 === 0
                  ? 'bg-white'
                  : 'bg-slate-50/40';

                const cellHighlight = (field: PlanilhaColKey) =>
                  isCellDirty(it, field)
                    ? 'bg-amber-50 ring-1 ring-inset ring-amber-300 font-semibold'
                    : 'bg-transparent';

                return (
                  <tr key={it.id} className={`${rowBg} hover:bg-cyan-50/30 transition-colors`}>
                    <td className="sticky left-0 z-10 bg-inherit border-r border-slate-200 px-2 py-1 text-center">
                      <input
                        type="checkbox"
                        checked={linhasSelecionadas.has(it.id)}
                        onChange={() => toggleSelecionarLinha(it.id)}
                        className="w-3.5 h-3.5 accent-cyan-600 rounded"
                      />
                    </td>
                    <td className="sticky left-10 z-10 bg-inherit border-r border-slate-200 px-2 py-1 text-right font-mono tabular-nums text-[11px] text-slate-500">
                      {rowIndex + 1}
                    </td>

                    {/* Nome */}
                    <td className={`md:sticky md:left-[84px] md:z-10 bg-inherit border-r border-slate-300 p-0`}>
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'nome', el)}
                        type="text"
                        value={String(getCellValue(it, 'nome') ?? '')}
                        onFocus={() => setActiveCell({ itemId: it.id, rowIndex, field: 'nome' })}
                        onChange={(e) => updateCell(it, 'nome', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'nome')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'nome')}
                        className={`w-full h-9 px-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('nome')}`}
                      />
                    </td>

                    {/* Status */}
                    <td className="border-r border-slate-200 p-0">
                      <select
                        ref={(el) => registerCellRef(rowIndex, 'statusEquipamento', el)}
                        value={String(getCellValue(it, 'statusEquipamento') || 'Ativo')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'statusEquipamento' })
                        }
                        onChange={(e) =>
                          updateCell(it, 'statusEquipamento', e.target.value as StatusEquipamento)
                        }
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'statusEquipamento', true)}
                        className={`w-full h-9 px-2 text-xs font-bold focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${
                          getCellValue(it, 'statusEquipamento') === 'Ativo'
                            ? 'text-emerald-700'
                            : getCellValue(it, 'statusEquipamento') === 'Manutenção'
                            ? 'text-orange-700'
                            : 'text-rose-700'
                        } ${cellHighlight('statusEquipamento')}`}
                      >
                        {STATUS_EQUIPAMENTO_LIST.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Condição */}
                    <td className="border-r border-slate-200 p-0">
                      <select
                        ref={(el) => registerCellRef(rowIndex, 'estadoConservacao', el)}
                        value={String(getCellValue(it, 'estadoConservacao') || 'Bom')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'estadoConservacao' })
                        }
                        onChange={(e) => updateCell(it, 'estadoConservacao', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'estadoConservacao', true)}
                        className={`w-full h-9 px-2 text-xs text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('estadoConservacao')}`}
                      >
                        {condicoesDisponiveis.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Localização */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'localizacao', el)}
                        type="text"
                        list="planilha-localizacoes"
                        value={String(getCellValue(it, 'localizacao') ?? '')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'localizacao' })
                        }
                        onChange={(e) => updateCell(it, 'localizacao', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'localizacao')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'localizacao')}
                        placeholder="Localização..."
                        className={`w-full h-9 px-2.5 text-xs text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('localizacao')}`}
                      />
                    </td>

                    {/* Observações */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'observacoes', el)}
                        type="text"
                        value={String(getCellValue(it, 'observacoes') ?? '')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'observacoes' })
                        }
                        onChange={(e) => updateCell(it, 'observacoes', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'observacoes')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'observacoes')}
                        placeholder="Observações técnicas..."
                        className={`w-full h-9 px-2.5 text-xs text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('observacoes')}`}
                      />
                    </td>

                    {/* Categoria */}
                    <td className="border-r border-slate-200 p-0">
                      <select
                        ref={(el) => registerCellRef(rowIndex, 'categoria', el)}
                        value={String(getCellValue(it, 'categoria') || 'Outros')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'categoria' })
                        }
                        onChange={(e) => updateCell(it, 'categoria', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'categoria', true)}
                        className={`w-full h-9 px-2 text-xs text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('categoria')}`}
                      >
                        {categoriasDisponiveis.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Patrimônio */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'patrimonio', el)}
                        type="text"
                        value={String(getCellValue(it, 'patrimonio') ?? '')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'patrimonio' })
                        }
                        onChange={(e) => updateCell(it, 'patrimonio', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'patrimonio')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'patrimonio')}
                        className={`w-full h-9 px-2.5 text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('patrimonio')}`}
                      />
                    </td>

                    {/* Número de Série */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'numeroSerie', el)}
                        type="text"
                        value={String(getCellValue(it, 'numeroSerie') ?? '')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'numeroSerie' })
                        }
                        onChange={(e) => updateCell(it, 'numeroSerie', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'numeroSerie')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'numeroSerie')}
                        className={`w-full h-9 px-2.5 text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('numeroSerie')}`}
                      />
                    </td>

                    {/* Fabricante */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'fabricante', el)}
                        type="text"
                        value={String(getCellValue(it, 'fabricante') ?? '')}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'fabricante' })
                        }
                        onChange={(e) => updateCell(it, 'fabricante', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'fabricante')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'fabricante')}
                        className={`w-full h-9 px-2.5 text-xs text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('fabricante')}`}
                      />
                    </td>

                    {/* Modelo */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'modelo', el)}
                        type="text"
                        value={String(getCellValue(it, 'modelo') ?? '')}
                        onFocus={() => setActiveCell({ itemId: it.id, rowIndex, field: 'modelo' })}
                        onChange={(e) => updateCell(it, 'modelo', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'modelo')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'modelo')}
                        className={`w-full h-9 px-2.5 text-xs text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('modelo')}`}
                      />
                    </td>

                    {/* Quantidade */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'quantidade', el)}
                        type="number"
                        min={0}
                        max={9999}
                        value={Number(getCellValue(it, 'quantidade') ?? 1)}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'quantidade' })
                        }
                        onChange={(e) =>
                          updateCell(
                            it,
                            'quantidade',
                            Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0)
                          )
                        }
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'quantidade')}
                        className={`w-full h-9 px-2 text-right text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('quantidade')}`}
                      />
                    </td>

                    {/* Uso Permanente */}
                    <td
                      className={`border-r border-slate-200 px-2 py-1 text-center ${cellHighlight('usoPermanente')}`}
                    >
                      <input
                        type="checkbox"
                        checked={usoPerm}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'usoPermanente' })
                        }
                        onChange={(e) => updateCell(it, 'usoPermanente', e.target.checked)}
                        className="w-4 h-4 accent-amber-600 rounded"
                      />
                    </td>

                    {/* Local Fixo */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'localPermanente', el)}
                        type="text"
                        disabled={!usoPerm}
                        value={usoPerm ? String(getCellValue(it, 'localPermanente') ?? '') : ''}
                        onFocus={() =>
                          setActiveCell({ itemId: it.id, rowIndex, field: 'localPermanente' })
                        }
                        onChange={(e) => updateCell(it, 'localPermanente', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'localPermanente')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'localPermanente')}
                        placeholder={usoPerm ? 'Sala / setor fixo' : '-'}
                        className={`w-full h-9 px-2.5 text-xs text-slate-800 disabled:bg-slate-100/70 disabled:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('localPermanente')}`}
                      />
                    </td>

                    {/* Responsável Fixo */}
                    <td className="border-r border-slate-200 p-0">
                      <input
                        ref={(el) => registerCellRef(rowIndex, 'responsavelPermanente', el)}
                        type="text"
                        disabled={!usoPerm}
                        value={
                          usoPerm ? String(getCellValue(it, 'responsavelPermanente') ?? '') : ''
                        }
                        onFocus={() =>
                          setActiveCell({
                            itemId: it.id,
                            rowIndex,
                            field: 'responsavelPermanente'
                          })
                        }
                        onChange={(e) => updateCell(it, 'responsavelPermanente', e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'responsavelPermanente')}
                        onPaste={(e) => handleCellPaste(e, rowIndex, 'responsavelPermanente')}
                        placeholder={usoPerm ? 'Responsável fixo' : '-'}
                        className={`w-full h-9 px-2.5 text-xs text-slate-800 disabled:bg-slate-100/70 disabled:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-cyan-500 ${cellHighlight('responsavelPermanente')}`}
                      />
                    </td>

                    {/* Reverter linha */}
                    <td className="px-2 py-1 text-center">
                      {rowDirty && (
                        <button
                          type="button"
                          onClick={() => reverterLinha(it.id)}
                          title="Desfazer alterações desta linha"
                          className="p-1 rounded-md text-amber-700 hover:bg-amber-100 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Paginação de linhas da planilha */}
      {itensFiltrados.length > linhasVisiveis.length && (
        <div className="px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setLimiteLinhas((n) => n + 150)}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-extrabold text-slate-700 cursor-pointer"
          >
            Carregar +150 linhas ({itensFiltrados.length - linhasVisiveis.length} restantes)
          </button>
          {itensFiltrados.length <= 1000 && (
            <button
              type="button"
              onClick={() => setLimiteLinhas(itensFiltrados.length)}
              className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
            >
              Exibir todas ({itensFiltrados.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

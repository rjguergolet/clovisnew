import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  FileText,
  Grid,
  LayoutGrid,
  Printer,
  School,
  User,
  Users,
  X
} from 'lucide-react';
import {
  HorarioExportOptions,
  HorarioPeriodoExport,
  HorarioSlotExport,
  HorarioVersaoId,
  detectarSegmentoTurma,
  executarExportacaoHorario,
  exportarHorarioCsvCompleto
} from '../modules/horariosPdf';
import { sortTurmasPEI } from '../utils';

interface HorariosExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  slots: HorarioSlotExport[];
  periodos: HorarioPeriodoExport[];
  turmaAtual?: string;
  professorAtual?: string;
  salaAtual?: string;
  anoLetivo?: string;
  subtituloExtra?: string;
  onNotify?: (msg: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}

interface VersaoCardDef {
  id: HorarioVersaoId;
  grupo: 'Turmas' | 'Professores' | 'Salas' | 'Matriz Geral';
  titulo: string;
  descricao: string;
  icon: React.ReactNode;
}

const VERSOES_LIST: VersaoCardDef[] = [
  {
    id: 'turma_atual',
    grupo: 'Turmas',
    titulo: 'Turma Individual',
    descricao: '1 folha A4 da turma escolhida, pronta para a sala de aula.',
    icon: <Users className="w-4 h-4 text-indigo-600" />
  },
  {
    id: 'todas_turmas',
    grupo: 'Turmas',
    titulo: 'Caderno de Todas as Turmas',
    descricao: '1 página por turma (ou apenas Fundamental / Ensino Médio).',
    icon: <Users className="w-4 h-4 text-cyan-700" />
  },
  {
    id: 'turmas_compacto',
    grupo: 'Turmas',
    titulo: 'Compacto (2 Turmas por Folha)',
    descricao: 'Versão econômica para mural, coordenação e recorte.',
    icon: <LayoutGrid className="w-4 h-4 text-emerald-700" />
  },
  {
    id: 'professor_atual',
    grupo: 'Professores',
    titulo: 'Professor Individual',
    descricao: 'Horário semanal de 1 docente com total de aulas e ATPC.',
    icon: <User className="w-4 h-4 text-indigo-600" />
  },
  {
    id: 'todos_professores',
    grupo: 'Professores',
    titulo: 'Caderno de Todos os Professores',
    descricao: '1 página por docente para entrega ou pasta da direção.',
    icon: <User className="w-4 h-4 text-cyan-700" />
  },
  {
    id: 'sala_atual',
    grupo: 'Salas',
    titulo: 'Sala / Ambiente Individual',
    descricao: 'Mapa semanal de ocupação de 1 sala, laboratório ou quadra.',
    icon: <School className="w-4 h-4 text-amber-700" />
  },
  {
    id: 'todas_salas',
    grupo: 'Salas',
    titulo: 'Todas as Salas / Ambientes',
    descricao: 'Caderno de ocupação de todos os espaços da escola.',
    icon: <School className="w-4 h-4 text-amber-700" />
  },
  {
    id: 'matriz_turmas_dia',
    grupo: 'Matriz Geral',
    titulo: 'Matriz Geral: Turmas × Aulas (por Dia)',
    descricao: 'Todas as turmas lado a lado por dia da semana (Seg a Sex).',
    icon: <Grid className="w-4 h-4 text-slate-800" />
  },
  {
    id: 'matriz_professores_dia',
    grupo: 'Matriz Geral',
    titulo: 'Matriz Geral: Professores × Aulas (por Dia)',
    descricao: 'Todos os docentes por aula/dia — ideal para ponto e substituições.',
    icon: <FileText className="w-4 h-4 text-slate-800" />
  }
];

export default function HorariosExportModal({
  isOpen,
  onClose,
  slots,
  periodos,
  turmaAtual = '',
  professorAtual = '',
  salaAtual = '',
  anoLetivo = String(new Date().getFullYear()),
  subtituloExtra = '',
  onNotify
}: HorariosExportModalProps) {
  const turmasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const s of slots) {
      const t = String(s.turma || '').trim();
      if (t && t.toUpperCase() !== 'INSTITUCIONAL' && !t.startsWith('ELETIVA_EM_EXTRA')) {
        set.add(t);
      }
    }
    return sortTurmasPEI(Array.from(set));
  }, [slots]);

  const professoresDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const s of slots) {
      const p = String(s.professor || '').trim();
      if (p && p !== '-' && p !== '?') set.add(p);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [slots]);

  const salasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const s of slots) {
      const sl = String(s.sala || '').trim();
      if (sl && sl !== '-' && sl !== '?') set.add(sl);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [slots]);

  const [versao, setVersao] = useState<HorarioVersaoId>('todas_turmas');
  const [orientacao, setOrientacao] = useState<'landscape' | 'portrait'>('landscape');
  const [estilo, setEstilo] = useState<'colorido' | 'pb'>('colorido');
  const [exibirSala, setExibirSala] = useState(true);
  const [exibirIntervalos, setExibirIntervalos] = useState(true);
  const [otimizarTurnoTurma, setOtimizarTurnoTurma] = useState(true);
  const [segmentoTurmas, setSegmentoTurmas] = useState<'TODAS' | 'EFAF' | 'EM'>('TODAS');

  const [turmaPick, setTurmaPick] = useState(turmaAtual || '');
  const [profPick, setProfPick] = useState(professorAtual || '');
  const [salaPick, setSalaPick] = useState(salaAtual || '');

  const [filtroFinoAberto, setFiltroFinoAberto] = useState(false);
  const [turmasMarcadas, setTurmasMarcadas] = useState<Set<string>>(new Set());
  const [profsMarcados, setProfsMarcados] = useState<Set<string>>(new Set());

  const [processando, setProcessando] = useState<'pdf' | 'imprimir' | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setTurmaPick(turmaAtual && turmasDisponiveis.includes(turmaAtual) ? turmaAtual : turmasDisponiveis[0] || '');
    setProfPick(
      professorAtual && professoresDisponiveis.includes(professorAtual)
        ? professorAtual
        : professoresDisponiveis[0] || ''
    );
    setSalaPick(salaAtual && salasDisponiveis.includes(salaAtual) ? salaAtual : salasDisponiveis[0] || '');
  }, [isOpen, turmaAtual, professorAtual, salaAtual, turmasDisponiveis, professoresDisponiveis, salasDisponiveis]);

  useEffect(() => {
    // Orientação ideal automática para compacto 2-por-folha (Retrato encaixa 2 grades em pé)
    if (versao === 'turmas_compacto') {
      setOrientacao('portrait');
    } else if (versao === 'matriz_turmas_dia' || versao === 'matriz_professores_dia') {
      setOrientacao('landscape');
    }
  }, [versao]);

  const turmasFiltradasSegmento = useMemo(() => {
    if (segmentoTurmas === 'TODAS') return turmasDisponiveis;
    return turmasDisponiveis.filter((t) => detectarSegmentoTurma(t) === segmentoTurmas);
  }, [turmasDisponiveis, segmentoTurmas]);

  if (!isOpen) return null;

  const isMultiTurma =
    versao === 'todas_turmas' || versao === 'turmas_compacto' || versao === 'matriz_turmas_dia';
  const isMultiProf = versao === 'todos_professores' || versao === 'matriz_professores_dia';

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    val: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const disparar = async (acao: 'pdf' | 'imprimir', versaoOverride?: HorarioVersaoId) => {
    const targetVersao = versaoOverride || versao;
    setProcessando(acao);
    setFeedback(null);
    try {
      const opts: HorarioExportOptions = {
        versao: targetVersao,
        acao,
        orientacao:
          versaoOverride === 'turmas_compacto'
            ? 'portrait'
            : versaoOverride === 'matriz_turmas_dia' || versaoOverride === 'matriz_professores_dia'
            ? 'landscape'
            : orientacao,
        estilo,
        exibirSala,
        exibirIntervalos,
        otimizarTurnoTurma,
        segmentoTurmas,
        turmaSelecionada: turmaPick,
        professorSelecionado: profPick,
        salaSelecionada: salaPick,
        turmasSelecionadas:
          filtroFinoAberto && turmasMarcadas.size > 0 ? Array.from(turmasMarcadas) : undefined,
        professoresSelecionados:
          filtroFinoAberto && profsMarcados.size > 0 ? Array.from(profsMarcados) : undefined,
        anoLetivo,
        subtituloExtra
      };
      const res = await executarExportacaoHorario(slots, periodos, opts);
      if (res.ok) {
        setFeedback({ tipo: 'ok', texto: res.message });
        onNotify?.(res.message, 'success');
      } else {
        setFeedback({ tipo: 'erro', texto: res.message });
        onNotify?.(res.message, 'warning');
      }
    } catch (err: any) {
      const msg = err?.message || 'Erro ao gerar versão do horário.';
      setFeedback({ tipo: 'erro', texto: msg });
      onNotify?.(msg, 'error');
    } finally {
      setProcessando(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:hidden">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <Printer className="w-4 h-4 text-cyan-300" />
              Baixar e Imprimir Versões do Horário
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Escolha a versão desejada e clique em <strong>Baixar PDF</strong> ou <strong>Imprimir</strong> — funciona em qualquer navegador e folha A4.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-5 overflow-y-auto space-y-5">
          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold ${
                feedback.tipo === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.texto}
            </div>
          )}

          {/* 1. Grade de Versões Disponíveis */}
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-slate-700">
              1. Selecione a versão do horário ({slots.length} aulas carregadas)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {VERSOES_LIST.map((card) => {
                const selected = versao === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setVersao(card.id)}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-cyan-600 bg-cyan-50/60 ring-2 ring-cyan-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {card.icon}
                        <span className="text-xs font-extrabold text-slate-900">{card.titulo}</span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 shrink-0">
                        {card.grupo}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">{card.descricao}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Escopo Específico da Versão Escolhida */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-xs font-extrabold text-slate-800">2. Recorte e Opções de Folha</div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {versao === 'turma_atual' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Turma para gerar
                  </label>
                  <select
                    value={turmaPick}
                    onChange={(e) => setTurmaPick(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                  >
                    {turmasDisponiveis.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {versao === 'professor_atual' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Professor para gerar
                  </label>
                  <select
                    value={profPick}
                    onChange={(e) => setProfPick(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                  >
                    {professoresDisponiveis.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {versao === 'sala_atual' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Sala / Ambiente para gerar
                  </label>
                  <select
                    value={salaPick}
                    onChange={(e) => setSalaPick(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                  >
                    {salasDisponiveis.length === 0 ? (
                      <option value="">Nenhuma sala cadastrada</option>
                    ) : (
                      salasDisponiveis.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {isMultiTurma && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Segmento de Turmas
                  </label>
                  <select
                    value={segmentoTurmas}
                    onChange={(e) => setSegmentoTurmas(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                  >
                    <option value="TODAS">Todas as turmas ({turmasDisponiveis.length})</option>
                    <option value="EFAF">
                      Apenas Ensino Fundamental ({turmasDisponiveis.filter((t) => detectarSegmentoTurma(t) === 'EFAF').length})
                    </option>
                    <option value="EM">
                      Apenas Ensino Médio ({turmasDisponiveis.filter((t) => detectarSegmentoTurma(t) === 'EM').length})
                    </option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Orientação da Folha A4
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOrientacao('landscape')}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      orientacao === 'landscape'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Paisagem
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientacao('portrait')}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      orientacao === 'portrait'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Retrato
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Cores da Impressão
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEstilo('colorido')}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      estilo === 'colorido'
                        ? 'bg-cyan-600 text-white border-cyan-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Colorido
                  </button>
                  <button
                    type="button"
                    onClick={() => setEstilo('pb')}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      estilo === 'pb'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    P&B Econômico
                  </button>
                </div>
              </div>
            </div>

            {/* Opções de Conteúdo */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exibirSala}
                  onChange={(e) => setExibirSala(e.target.checked)}
                  className="w-4 h-4 accent-cyan-600 rounded"
                />
                Mostrar sala nas células
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exibirIntervalos}
                  onChange={(e) => setExibirIntervalos(e.target.checked)}
                  className="w-4 h-4 accent-cyan-600 rounded"
                />
                Mostrar intervalos / almoço
              </label>
              {(versao === 'turma_atual' || versao === 'todas_turmas' || versao === 'turmas_compacto') && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={otimizarTurnoTurma}
                    onChange={(e) => setOtimizarTurnoTurma(e.target.checked)}
                    className="w-4 h-4 accent-cyan-600 rounded"
                  />
                  Ajustar turno automático (Fund. 1ª–7ª · Médio 8ª–14ª)
                </label>
              )}
            </div>

            {/* Seleção fina opcional para cadernos múltiplos */}
            {(isMultiTurma || isMultiProf) && (
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <button
                  type="button"
                  onClick={() => setFiltroFinoAberto((v) => !v)}
                  className="text-xs font-bold text-cyan-800 hover:text-cyan-950 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  {filtroFinoAberto
                    ? 'Ocultar seleção específica (usar todos)'
                    : isMultiTurma
                    ? `Escolher turmas específicas (opcional — ${turmasMarcadas.size > 0 ? `${turmasMarcadas.size} marcada(s)` : 'todas'})`
                    : `Escolher professores específicos (opcional — ${profsMarcados.size > 0 ? `${profsMarcados.size} marcado(s)` : 'todos'})`}
                </button>

                {filtroFinoAberto && isMultiTurma && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-600">
                        Marque apenas as turmas desejadas (vazio = todas do segmento):
                      </span>
                      <button
                        type="button"
                        onClick={() => setTurmasMarcadas(new Set())}
                        className="text-cyan-700 font-bold hover:underline cursor-pointer"
                      >
                        Limpar seleção
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {turmasFiltradasSegmento.map((t) => {
                        const checked = turmasMarcadas.has(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => toggleSetItem(setTurmasMarcadas, t)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                              checked
                                ? 'bg-cyan-600 text-white border-cyan-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-cyan-400'
                            }`}
                          >
                            {t}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {filtroFinoAberto && isMultiProf && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-600">
                        Marque apenas os professores desejados (vazio = todos):
                      </span>
                      <button
                        type="button"
                        onClick={() => setProfsMarcados(new Set())}
                        className="text-cyan-700 font-bold hover:underline cursor-pointer"
                      >
                        Limpar seleção
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                      {professoresDisponiveis.map((p) => {
                        const checked = profsMarcados.has(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => toggleSetItem(setProfsMarcados, p)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                              checked
                                ? 'bg-cyan-600 text-white border-cyan-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-cyan-400'
                            }`}
                          >
                            {p}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Rodapé com Ações Principais */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              exportarHorarioCsvCompleto(slots, periodos);
              onNotify?.('Planilha CSV da grade horária baixada com sucesso.', 'success');
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Baixar Planilha (CSV)
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={processando !== null || slots.length === 0}
              onClick={() => disparar('pdf')}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-cyan-300" />
              {processando === 'pdf' ? 'Gerando PDF...' : 'Baixar PDF'}
            </button>
            <button
              type="button"
              disabled={processando !== null || slots.length === 0}
              onClick={() => disparar('imprimir')}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              {processando === 'imprimir' ? 'Preparando...' : 'Imprimir Agora'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

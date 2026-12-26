import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getAuthHeaders } from '../../lib/mongoAuthBridge';
import type { AlunoNormalizado, GlobalDashboardFilters } from '../../modules/inteligenciaDataEngine';

interface MetricasPeriodoAluno {
  faltasEfetivas: number;
  licencasAtestados: number;
  faltasConsecutivas: number;
  atrasos: number;
  saidasAntecipadas: number;
  ocorrenciasDisciplinares: number;
  ocorrenciasGravesConviva: number;
  buscaAtiva: number;
  notificacoesTutor?: number;
  frequenciaPercentual: number | null;
  notasVermelhas: number;
  eventosUltimos30Dias: number;
  eventos30a60Dias: number;
  exemplosOcorrencias: string[];
}

interface ResumoAnoAluno {
  ano: number;
  turma: string;
  frequenciaPercentual: number | null;
  faltasEfetivas: number;
  atrasos: number;
  saidasAntecipadas: number;
  ocorrenciasDisciplinares: number;
  ocorrenciasGravesConviva: number;
  buscaAtiva: number;
  notificacoesTutor: number;
  resultadoConselho: string;
  parecerConselho: string;
}

interface ResumoAnualAgregado {
  ano: number;
  ehAtual: boolean;
  faltasEfetivas: number;
  atrasos: number;
  saidasAntecipadas: number;
  ocorrenciasDisciplinares: number;
  ocorrenciasGraves: number;
  buscaAtiva: number;
  notificacoesTutor: number;
}

interface EstudanteRadarComportamental {
  ra: string;
  nome: string;
  turma: string;
  segmento: string;
  tutor: string;
  status: string;
  aee: boolean;
  scoreRisco: number;
  nivelRisco: 'CRÍTICO' | 'ALTO' | 'MODERADO' | 'OBSERVAÇÃO';
  tendencia:
    | 'ESCALADA_ACELERADA'
    | 'REINCIDENCIA_HISTORICA'
    | 'RISCO_HERDADO_HISTORICO'
    | 'SINAL_PRECOCE'
    | 'ESTAVEL_OBSERVACAO';
  temHistoricoAnterior: boolean;
  anosHistorico: number[];
  historicoPorAno: ResumoAnoAluno[];
  resultadoConselhoAnterior: string;
  parecerConselhoAnterior: string;
  atual: MetricasPeriodoAluno;
  anterior: MetricasPeriodoAluno;
  diasSemanaCriticos: {
    faltas: Record<string, number>;
    atrasos: Record<string, number>;
    diaMaisCritico: string | null;
  };
  sinaisDetectados: string[];
  categoriasDominantes: string[];
}

interface BaseRadarComportamental {
  anoAtual: number;
  anoAnterior: number;
  anosHistoricoDetectados: number[];
  geradoEm: string;
  totalAnalisados: number;
  totalComHistoricoAnterior: number;
  resumoGeral: {
    criticos: number;
    altos: number;
    moderados: number;
    reincidentesHistorico: number;
    riscoHerdadoHistorico?: number;
    escaladaRecente30d: number;
    sinaisMultiplos: number;
  };
  comparativoAnual: {
    atual: {
      faltasEfetivas: number;
      atrasos: number;
      saidasAntecipadas: number;
      ocorrenciasDisciplinares: number;
      ocorrenciasGraves: number;
      buscaAtiva: number;
    };
    anterior: {
      faltasEfetivas: number;
      atrasos: number;
      saidasAntecipadas: number;
      ocorrenciasDisciplinares: number;
      ocorrenciasGraves: number;
      buscaAtiva: number;
    };
    porAno?: ResumoAnualAgregado[];
  };
  padroesDiaSemana: Array<{
    dia: string;
    faltas: number;
    atrasos: number;
    saidasAntecipadas: number;
    ocorrencias: number;
  }>;
  estudantesRisco: EstudanteRadarComportamental[];
}

interface AnaliseIARadar {
  resumoExecutivo: string;
  insightsHistoricoAnoAnterior: Array<{
    titulo: string;
    achado: string;
    impacto: string;
  }>;
  padroesComportamentais: Array<{
    titulo: string;
    categoria: string;
    severidade: 'CRÍTICA' | 'ALTA' | 'MODERADA';
    evidenciaQuantitativa: string;
    turmasOuDiasAfetados: string;
    explicacao: string;
    acaoColetiva: string;
  }>;
  estudantesMaiorRiscoEscalada: Array<{
    ra: string;
    nome: string;
    turma: string;
    tutor?: string;
    scoreRiscoVerificado?: number | null;
    nivelRisco: 'CRÍTICO' | 'ALTO' | 'MODERADO';
    tendencia: string;
    comparativoHistorico: string;
    padraoIdentificado: string;
    hipoteseEscalada: string;
    intervencaoPrioritaria: string;
    responsavelSugerido: string;
    prazoSugerido: string;
  }>;
  planoAcaoPreventivo: Array<{
    prioridade: 'IMEDIATA' | 'CURTO PRAZO' | 'PREVENTIVA';
    frente: string;
    acao: string;
    publicoAlvo: string;
    indicadorAcompanhamento: string;
  }>;
}

interface RespostaAnaliseIA {
  geradoEm: string;
  modelo: string;
  anoAtual: number;
  anoAnterior: number;
  anosHistoricoDetectados?: number[];
  escopo: {
    segmento: string;
    turma: string;
    tutor: string;
    foco: string;
    alunoRa: string | null;
  };
  analiseIA: AnaliseIARadar;
}

type FocoRadar = 'todos' | 'escalada' | 'reincidencia' | 'frequencia_atrasos' | 'disciplinar';

interface Dashboard7RadarComportamentalIAProps {
  alunos: AlunoNormalizado[];
  filtros: GlobalDashboardFilters;
  userRoleNorm: string;
  onAbrirBuscaAtiva: (aluno: AlunoNormalizado) => void;
}

const FOCOS_OPTIONS: Array<{ id: FocoRadar; label: string }> = [
  { id: 'todos', label: 'Todos os sinais' },
  { id: 'escalada', label: 'Escalada crítica' },
  { id: 'reincidencia', label: 'Histórico e reincidência' },
  { id: 'frequencia_atrasos', label: 'Faltas, atrasos e saídas' },
  { id: 'disciplinar', label: 'Disciplinar e Conviva' }
];

function labelTendencia(t: EstudanteRadarComportamental['tendencia']): { texto: string; classe: string } {
  switch (t) {
    case 'ESCALADA_ACELERADA':
      return { texto: 'Aceleração recente', classe: 'text-rose-700 font-semibold' };
    case 'REINCIDENCIA_HISTORICA':
      return { texto: 'Reincidente de anos anteriores', classe: 'text-amber-700 font-semibold' };
    case 'RISCO_HERDADO_HISTORICO':
      return { texto: 'Risco herdado do histórico', classe: 'text-amber-800 font-semibold' };
    case 'SINAL_PRECOCE':
      return { texto: 'Sinal precoce no ano', classe: 'text-indigo-700 font-medium' };
    default:
      return { texto: 'Observação preventiva', classe: 'text-slate-500 font-medium' };
  }
}

function estiloNivelRisco(nivel: string): string {
  if (nivel === 'CRÍTICO' || nivel === 'CRÍTICA') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (nivel === 'ALTO' || nivel === 'ALTA') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (nivel === 'MODERADO' || nivel === 'MODERADA') return 'bg-sky-50 text-sky-800 border-sky-200';
  return 'bg-slate-50 text-slate-600 border-slate-200';
}

function estiloPrioridadeAcao(prio: string): string {
  if (prio === 'IMEDIATA') return 'text-rose-700';
  if (prio === 'CURTO PRAZO') return 'text-amber-700';
  return 'text-indigo-700';
}

export default function Dashboard7RadarComportamentalIA({
  alunos,
  filtros,
  userRoleNorm,
  onAbrirBuscaAtiva
}: Dashboard7RadarComportamentalIAProps) {
  const [foco, setFoco] = useState<FocoRadar>('todos');
  const [buscaLocal, setBuscaLocal] = useState('');
  const [somenteComHistorico, setSomenteComHistorico] = useState(false);

  const [baseData, setBaseData] = useState<BaseRadarComportamental | null>(null);
  const [carregandoBase, setCarregandoBase] = useState(true);
  const [erroBase, setErroBase] = useState<string | null>(null);

  const [analiseResp, setAnaliseResp] = useState<RespostaAnaliseIA | null>(null);
  const [executandoIA, setExecutandoIA] = useState(false);
  const [erroIA, setErroIA] = useState<string | null>(null);

  const [alunoExpandidoRa, setAlunoExpandidoRa] = useState<string | null>(null);
  const [analiseIndividualResp, setAnaliseIndividualResp] = useState<RespostaAnaliseIA | null>(null);
  const [analisandoAlunoRa, setAnalisandoAlunoRa] = useState<string | null>(null);
  const [erroIndividual, setErroIndividual] = useState<string | null>(null);

  const isSomenteLeitura = userRoleNorm === 'SUPERVISOR_ENSINO';

  const alunosPorRa = useMemo(() => {
    const map = new Map<string, AlunoNormalizado>();
    alunos.forEach((a) => {
      if (a.ra) map.set(String(a.ra).trim(), a);
    });
    return map;
  }, [alunos]);

  const statusParamAtual =
    filtros.statusAluno === 'transferido'
      ? 'INATIVOS'
      : filtros.statusAluno === 'todos'
        ? 'TODOS'
        : 'ATIVOS';

  const carregarBase = useCallback(async () => {
    setCarregandoBase(true);
    setErroBase(null);
    try {
      const params = new URLSearchParams({
        segmento: filtros.segmento || 'TODOS',
        turma: filtros.turma || 'TODAS',
        tutor: filtros.tutor || 'TODOS',
        statusAluno: statusParamAtual,
        foco
      });
      if (filtros.busca) params.set('busca', filtros.busca);

      const res = await fetch(`/api/bi/radar-comportamental-base?${params.toString()}`, {
        headers: getAuthHeaders()
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `Erro HTTP ${res.status} ao carregar base comportamental.`);
      }
      setBaseData(json as BaseRadarComportamental);
    } catch (err: any) {
      setErroBase(err?.message || 'Não foi possível carregar os dados comportamentais.');
    } finally {
      setCarregandoBase(false);
    }
  }, [filtros.segmento, filtros.turma, filtros.tutor, statusParamAtual, filtros.busca, foco]);

  useEffect(() => {
    carregarBase();
  }, [carregarBase]);

  const executarAnaliseIA = useCallback(async () => {
    setExecutandoIA(true);
    setErroIA(null);
    try {
      const res = await fetch('/api/ai/radar-comportamental-analise', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders()
        },
        body: JSON.stringify({
          segmento: filtros.segmento || 'TODOS',
          turma: filtros.turma || 'TODAS',
          tutor: filtros.tutor || 'TODOS',
          statusAluno: statusParamAtual,
          foco
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `Erro HTTP ${res.status} ao executar análise de IA.`);
      }
      setAnaliseResp(json as RespostaAnaliseIA);
    } catch (err: any) {
      setErroIA(err?.message || 'Falha ao consultar a Inteligência Artificial.');
    } finally {
      setExecutandoIA(false);
    }
  }, [filtros.segmento, filtros.turma, filtros.tutor, statusParamAtual, foco]);

  const executarAnaliseIndividual = useCallback(async (ra: string) => {
    setAnalisandoAlunoRa(ra);
    setErroIndividual(null);
    setAnaliseIndividualResp(null);
    try {
      const res = await fetch('/api/ai/radar-comportamental-analise', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders()
        },
        body: JSON.stringify({
          alunoRa: ra,
          statusAluno: 'TODOS'
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `Erro HTTP ${res.status} ao analisar o estudante.`);
      }
      setAnaliseIndividualResp(json as RespostaAnaliseIA);
    } catch (err: any) {
      setErroIndividual(err?.message || 'Falha ao analisar o estudante com IA.');
    } finally {
      setAnalisandoAlunoRa(null);
    }
  }, []);

  const abrirFicha = (ra: string) => {
    if (ra && typeof (window as any).abrirFichaAluno === 'function') {
      (window as any).abrirFichaAluno(ra);
    }
  };

  const acionarBuscaAtiva = (ra: string, nome: string, turma: string) => {
    const match = alunosPorRa.get(String(ra).trim());
    if (match) {
      onAbrirBuscaAtiva(match);
      return;
    }
    onAbrirBuscaAtiva({
      raw: { ra, nome, turma },
      ra,
      nome,
      turma
    } as AlunoNormalizado);
  };

  const estudantesVisiveis = useMemo(() => {
    if (!baseData) return [];
    const termo = buscaLocal.trim().toLowerCase();
    return baseData.estudantesRisco.filter((e) => {
      if (somenteComHistorico && !e.temHistoricoAnterior) return false;
      if (!termo) return true;
      const texto = `${e.nome} ${e.ra} ${e.turma} ${e.tutor} ${e.sinaisDetectados.join(' ')}`.toLowerCase();
      return texto.includes(termo);
    });
  }, [baseData, buscaLocal, somenteComHistorico]);

  const maxDiaTotal = useMemo(() => {
    if (!baseData) return 1;
    return Math.max(
      ...baseData.padroesDiaSemana.map((d) => d.faltas + d.atrasos + d.saidasAntecipadas + d.ocorrencias),
      1
    );
  }, [baseData]);

  const anoAtual = baseData?.anoAtual ?? new Date().getFullYear();
  const anosHist = baseData?.anosHistoricoDetectados ?? [];
  const labelHistoricoAnos =
    anosHist.length > 0 ? anosHist.join(', ') : String(baseData?.anoAnterior ?? anoAtual - 1);

  const colunasComparativo: ResumoAnualAgregado[] = useMemo(() => {
    if (!baseData) return [];
    if (baseData.comparativoAnual.porAno && baseData.comparativoAnual.porAno.length > 0) {
      return baseData.comparativoAnual.porAno;
    }
    return [
      { ano: baseData.anoAnterior, ehAtual: false, ...baseData.comparativoAnual.anterior, notificacoesTutor: 0 },
      { ano: baseData.anoAtual, ehAtual: true, ...baseData.comparativoAnual.atual, notificacoesTutor: 0 }
    ];
  }, [baseData]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho e controles principais */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-700 uppercase tracking-wider">
              <i className="fa-solid fa-brain" aria-hidden="true"></i>
              <span>Painel 7 · Inteligência Comportamental &amp; Prevenção</span>
              <span className="text-slate-300">·</span>
              <span className="text-slate-600 normal-case font-medium">
                Série histórica ({labelHistoricoAnos}) → {anoAtual}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Radar Comportamental IA &amp; Risco de Escalada
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Cruza automaticamente o ano letivo vigente ({anoAtual}) com todo o histórico arquivado de anos anteriores
              ({labelHistoricoAnos}) — faltas efetivas sem atestado, atrasos, saídas antecipadas, ocorrências disciplinares,
              Conviva SP, Busca Ativa e Conselhos Finais — para identificar padrões e estudantes com maior risco de escalada.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={carregarBase}
              disabled={carregandoBase}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              <i className={`fa-solid fa-rotate ${carregandoBase ? 'animate-spin' : ''}`} aria-hidden="true"></i>
              <span>Atualizar base</span>
            </button>

            <button
              type="button"
              onClick={executarAnaliseIA}
              disabled={executandoIA || carregandoBase || !baseData || baseData.totalAnalisados === 0}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              <i className={`fa-solid ${executandoIA ? 'fa-spinner animate-spin' : 'fa-wand-magic-sparkles'}`} aria-hidden="true"></i>
              <span>{executandoIA ? 'Analisando padrões com IA...' : analiseResp ? 'Reexecutar Diagnóstico IA' : 'Gerar Diagnóstico IA'}</span>
            </button>
          </div>
        </div>

        {/* Barra de foco comportamental */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtro de foco comportamental">
            {FOCOS_OPTIONS.map((opt) => {
              const ativo = foco === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  onClick={() => setFoco(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    ativo
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="tabular-nums">
              Escopo ({anoAtual}): <strong className="text-slate-800">{baseData?.totalAnalisados ?? 0}</strong> estudantes
            </span>
            <span className="text-slate-300">·</span>
            <span className="tabular-nums">
              Com histórico arquivado: <strong className="text-slate-800">{baseData?.totalComHistoricoAnterior ?? 0}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Erro ao carregar base */}
      {erroBase && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-rose-800">
            <i className="fa-solid fa-triangle-exclamation text-rose-600" aria-hidden="true"></i>
            <span>{erroBase}</span>
          </div>
          <button
            type="button"
            onClick={carregarBase}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* KPIs quantitativos determinísticos */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Risco Crítico / Alto</span>
            <i className="fa-solid fa-fire-flame-curved text-rose-600" aria-hidden="true"></i>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {carregandoBase ? '—' : (baseData?.resumoGeral.criticos ?? 0) + (baseData?.resumoGeral.altos ?? 0)}
            </span>
            <span className="text-xs font-semibold text-rose-700 tabular-nums">
              {carregandoBase ? '' : `${baseData?.resumoGeral.criticos ?? 0} críticos · ${baseData?.resumoGeral.altos ?? 0} altos`}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Estudantes com maior probabilidade de escalada imediata
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Histórico Crítico / Reincidentes</span>
            <i className="fa-solid fa-clock-rotate-left text-amber-600" aria-hidden="true"></i>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {carregandoBase
                ? '—'
                : (baseData?.resumoGeral.reincidentesHistorico ?? 0) + (baseData?.resumoGeral.riscoHerdadoHistorico ?? 0)}
            </span>
            <span className="text-xs font-medium text-amber-700 tabular-nums">
              {carregandoBase
                ? ''
                : `${baseData?.resumoGeral.reincidentesHistorico ?? 0} reincidentes · ${baseData?.resumoGeral.riscoHerdadoHistorico ?? 0} herdados`}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Alertas vindos de anos anteriores ({labelHistoricoAnos})
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Aceleração (Últimos 30 dias)</span>
            <i className="fa-solid fa-arrow-trend-up text-indigo-600" aria-hidden="true"></i>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {carregandoBase ? '—' : baseData?.resumoGeral.escaladaRecente30d ?? 0}
            </span>
            <span className="text-xs font-medium text-indigo-700">
              em curva ascendente
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Aumento de eventos em {anoAtual} frente aos 30 dias anteriores
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Sinais Múltiplos Combinados</span>
            <i className="fa-solid fa-layer-group text-slate-600" aria-hidden="true"></i>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {carregandoBase ? '—' : baseData?.resumoGeral.sinaisMultiplos ?? 0}
            </span>
            <span className="text-xs font-medium text-slate-600 tabular-nums">
              de {baseData?.totalAnalisados ?? 0}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Combinam 2+ frentes (faltas, pontualidade, disciplina ou histórico)
          </p>
        </div>
      </section>

      {/* Bloco de Diagnóstico IA (Gemini) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <i className="fa-solid fa-wand-magic-sparkles text-indigo-600" aria-hidden="true"></i>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Diagnóstico Preditivo &amp; Padrões Identificados pela Inteligência Artificial
              </h3>
              <p className="text-xs text-slate-500">
                Cruzamento qualitativo e quantitativo do ano vigente ({anoAtual}) com toda a série histórica arquivada ({labelHistoricoAnos})
              </p>
            </div>
          </div>
          {analiseResp && (
            <span className="text-[11px] text-slate-500 tabular-nums">
              Gerado em {new Date(analiseResp.geradoEm).toLocaleString('pt-BR')}
            </span>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {erroIA && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-rose-800">
                <i className="fa-solid fa-circle-exclamation text-rose-600 mt-0.5" aria-hidden="true"></i>
                <div>
                  <p className="font-semibold">Não foi possível concluir a análise de IA</p>
                  <p className="text-xs text-rose-700 mt-0.5">{erroIA}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={executarAnaliseIA}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 shrink-0"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {executandoIA && (
            <div className="space-y-4 animate-pulse" aria-live="polite">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-indigo-700">
                <i className="fa-solid fa-spinner animate-spin" aria-hidden="true"></i>
                <span>
                  Cruzando faltas efetivas, atrasos, saídas antecipadas, ocorrências e histórico completo ({labelHistoricoAnos} → {anoAtual})...
                </span>
              </div>
              <div className="h-4 bg-slate-200 rounded w-3/4"></div>
              <div className="h-4 bg-slate-100 rounded w-full"></div>
              <div className="h-4 bg-slate-100 rounded w-5/6"></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="h-28 bg-slate-100 rounded-xl"></div>
                <div className="h-28 bg-slate-100 rounded-xl"></div>
              </div>
            </div>
          )}

          {!executandoIA && !erroIA && !analiseResp && (
            <div className="py-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-1.5 max-w-2xl">
                <h4 className="text-base font-bold text-slate-900">
                  Pronto para sintetizar padrões comportamentais e prever escaladas
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  A base multi-anual abaixo já está consolidada em tempo real. Clique em{' '}
                  <strong className="text-slate-900">Gerar Diagnóstico IA</strong> para analisar toda a trajetória dos
                  estudantes ({labelHistoricoAnos} → {anoAtual}), detectar padrões coletivos e priorizar intervenções
                  preventivas — inclusive na abertura do ano letivo de {anoAtual}.
                </p>
              </div>
              <button
                type="button"
                onClick={executarAnaliseIA}
                disabled={carregandoBase || !baseData || baseData.totalAnalisados === 0}
                className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-50 shrink-0 flex items-center gap-2"
              >
                <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
                <span>Executar Análise Preditiva IA</span>
              </button>
            </div>
          )}

          {!executandoIA && analiseResp && (
            <div className="space-y-6">
              {/* Síntese Executiva */}
              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 sm:p-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 mb-1.5">
                  Síntese Executiva da IA
                </p>
                <p className="text-sm text-slate-800 leading-relaxed">
                  {analiseResp.analiseIA.resumoExecutivo}
                </p>
              </div>

              {/* Padrões Comportamentais + Achados do Histórico */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Padrões Comportamentais Detectados
                  </h4>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {analiseResp.analiseIA.padroesComportamentais.map((padrao, idx) => (
                      <div key={idx} className="p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm font-bold text-slate-900">{padrao.titulo}</h5>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-slate-500 font-medium">{padrao.categoria}</span>
                            <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${estiloNivelRisco(padrao.severidade)}`}>
                              {padrao.severidade}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{padrao.explicacao}</p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span>
                            <strong className="text-slate-700">Evidência:</strong> {padrao.evidenciaQuantitativa}
                          </span>
                          <span>
                            <strong className="text-slate-700">Recorte:</strong> {padrao.turmasOuDiasAfetados}
                          </span>
                        </div>
                        <p className="text-xs text-indigo-800 font-medium pt-1">
                          Ação recomendada: {padrao.acaoColetiva}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-5">
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Memória Longitudinal ({(analiseResp.anosHistoricoDetectados?.join(', ') || analiseResp.anoAnterior)} → {analiseResp.anoAtual})
                    </h4>
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                      {analiseResp.analiseIA.insightsHistoricoAnoAnterior.map((ins, idx) => (
                        <div key={idx} className="p-3.5 space-y-1">
                          <p className="text-xs font-bold text-slate-900">{ins.titulo}</p>
                          <p className="text-xs text-slate-700 leading-relaxed">{ins.achado}</p>
                          <p className="text-[11px] text-amber-800 font-medium">Impacto: {ins.impacto}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Plano de Ação Preventivo
                    </h4>
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                      {analiseResp.analiseIA.planoAcaoPreventivo.map((plano, idx) => (
                        <div key={idx} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className={`font-extrabold ${estiloPrioridadeAcao(plano.prioridade)}`}>
                              {plano.prioridade}
                            </span>
                            <span className="text-slate-500 font-semibold">{plano.frente}</span>
                          </div>
                          <p className="text-xs text-slate-800 font-medium leading-relaxed">{plano.acao}</p>
                          <p className="text-[11px] text-slate-500">
                            Público: {plano.publicoAlvo} · Meta: {plano.indicadorAcompanhamento}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Prioridade de Escalada apontada pela IA */}
              {analiseResp.analiseIA.estudantesMaiorRiscoEscalada.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Estudantes com Maior Risco de Escalada (Priorização IA)
                  </h4>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                          <th className="py-3 px-4">Estudante</th>
                          <th className="py-3 px-3">Risco / Tendência</th>
                          <th className="py-3 px-4">Padrão &amp; Histórico Multi-Anual</th>
                          <th className="py-3 px-4">Hipótese de Escalada &amp; Intervenção</th>
                          <th className="py-3 px-4 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {analiseResp.analiseIA.estudantesMaiorRiscoEscalada.map((est, idx) => (
                          <tr key={`${est.ra}-${idx}`} className="hover:bg-slate-50/70 align-top">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => abrirFicha(est.ra)}
                                className="text-left font-bold text-slate-900 hover:text-indigo-700 hover:underline block"
                              >
                                {est.nome}
                              </button>
                              <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                {est.turma} · RA {est.ra}
                              </div>
                              {est.tutor && (
                                <div className="text-[11px] text-slate-500 mt-0.5">Tutor: {est.tutor}</div>
                              )}
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${estiloNivelRisco(est.nivelRisco)}`}>
                                {est.nivelRisco}
                                {typeof est.scoreRiscoVerificado === 'number' ? ` · ${est.scoreRiscoVerificado}` : ''}
                              </span>
                              <div className="text-[11px] text-slate-600 mt-1.5 max-w-[160px] whitespace-normal">
                                {est.tendencia}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 max-w-xs space-y-1.5">
                              <p className="text-slate-800 font-medium leading-relaxed">{est.padraoIdentificado}</p>
                              <p className="text-[11px] text-slate-600 leading-relaxed">
                                <strong className="text-slate-700">Histórico:</strong> {est.comparativoHistorico}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 max-w-sm space-y-1.5">
                              <p className="text-rose-800 leading-relaxed">
                                <strong>Risco de escalada:</strong> {est.hipoteseEscalada}
                              </p>
                              <p className="text-slate-800 leading-relaxed">
                                <strong>Intervenção:</strong> {est.intervencaoPrioritaria}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Responsável: <strong className="text-slate-700">{est.responsavelSugerido}</strong> · Prazo:{' '}
                                <strong className="text-slate-700">{est.prazoSugerido}</strong>
                              </p>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="flex flex-col items-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => abrirFicha(est.ra)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px]"
                                >
                                  Abrir Dossiê
                                </button>
                                {!isSomenteLeitura && (
                                  <button
                                    type="button"
                                    onClick={() => acionarBuscaAtiva(est.ra, est.nome, est.turma)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-[11px]"
                                  >
                                    Busca Ativa
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Comparativo Multi-Anual Dinâmico + Padrão por Dia da Semana */}
      {baseData && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Evolução Multi-Anual ({colunasComparativo.map((c) => c.ano).join(' · ')})
                </h3>
                <p className="text-xs text-slate-500">
                  Todos os anos arquivados no banco lado a lado com o ano letivo vigente ({anoAtual})
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase tracking-wider">
                    <th className="py-2 text-left font-bold">Indicador Comportamental</th>
                    {colunasComparativo.map((col) => (
                      <th
                        key={col.ano}
                        className={`py-2 text-right font-bold tabular-nums px-2 ${col.ehAtual ? 'text-indigo-700' : ''}`}
                      >
                        {col.ano}
                        {col.ehAtual ? ' (Atual)' : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    { label: 'Faltas efetivas (sem atestado)', key: 'faltasEfetivas' as const },
                    { label: 'Atrasos registrados', key: 'atrasos' as const },
                    { label: 'Saídas antecipadas', key: 'saidasAntecipadas' as const },
                    { label: 'Ocorrências disciplinares', key: 'ocorrenciasDisciplinares' as const },
                    { label: 'Ocorrências graves / Conviva SP', key: 'ocorrenciasGraves' as const },
                    { label: 'Registros de Busca Ativa', key: 'buscaAtiva' as const }
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-2.5 text-slate-700 font-medium">{row.label}</td>
                      {colunasComparativo.map((col) => (
                        <td
                          key={col.ano}
                          className={`py-2.5 text-right tabular-nums px-2 ${
                            col.ehAtual ? 'text-slate-900 font-bold' : 'text-slate-500'
                          }`}
                        >
                          {(col[row.key] ?? 0).toLocaleString('pt-BR')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Concentração por Dia da Semana
                </h3>
                <p className="text-xs text-slate-500">
                  Picos de ausências, atrasos e indisciplina (usa histórico arquivado automaticamente se {anoAtual} estiver no início)
                </p>
              </div>
            </div>
            <div className="space-y-3.5">
              {baseData.padroesDiaSemana.map((d) => {
                const totalDia = d.faltas + d.atrasos + d.saidasAntecipadas + d.ocorrencias;
                const wFaltas = Math.round((d.faltas / maxDiaTotal) * 100);
                const wAtrasos = Math.round((d.atrasos / maxDiaTotal) * 100);
                const wSaidas = Math.round((d.saidasAntecipadas / maxDiaTotal) * 100);
                const wOc = Math.round((d.ocorrencias / maxDiaTotal) * 100);
                return (
                  <div key={d.dia} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 w-10">{d.dia}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {d.faltas} faltas · {d.atrasos} atrasos · {d.saidasAntecipadas} saídas · {d.ocorrencias} oc.
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums w-10 text-right">{totalDia}</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                      {wFaltas > 0 && <div className="bg-rose-500 h-full" style={{ width: `${wFaltas}%` }} title={`Faltas: ${d.faltas}`} />}
                      {wAtrasos > 0 && <div className="bg-amber-500 h-full" style={{ width: `${wAtrasos}%` }} title={`Atrasos: ${d.atrasos}`} />}
                      {wSaidas > 0 && <div className="bg-sky-500 h-full" style={{ width: `${wSaidas}%` }} title={`Saídas antecipadas: ${d.saidasAntecipadas}`} />}
                      {wOc > 0 && <div className="bg-indigo-600 h-full" style={{ width: `${wOc}%` }} title={`Ocorrências: ${d.ocorrencias}`} />}
                    </div>
                  </div>
                );
              })}
              <div className="pt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Faltas</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" /> Atrasos</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" /> Saídas antecipadas</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" /> Ocorrências disciplinares</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Ranking Determinístico Completo por Estudante */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Radar Individual de Risco de Escalada ({estudantesVisiveis.length})
            </h3>
            <p className="text-xs text-slate-500">
              Score explicável (0–100) combinando {anoAtual} com todo o histórico acumulado ({labelHistoricoAnos})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={somenteComHistorico}
                onChange={(e) => setSomenteComHistorico(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Somente com histórico anterior</span>
            </label>
            <input
              type="search"
              value={buscaLocal}
              onChange={(e) => setBuscaLocal(e.target.value)}
              placeholder="Filtrar estudante, turma ou sinal..."
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 w-56"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {carregandoBase ? (
            <div className="p-8 text-center text-sm text-slate-500">
              <i className="fa-solid fa-spinner animate-spin mr-2" aria-hidden="true"></i>
              Consolidando série histórica completa e ano letivo vigente ({anoAtual})...
            </div>
          ) : estudantesVisiveis.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhum estudante corresponde aos filtros selecionados.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Estudante</th>
                  <th className="py-3 px-3">Risco &amp; Tendência</th>
                  <th className="py-3 px-3">Sinais {anoAtual}</th>
                  <th className="py-3 px-3">Histórico Acumulado</th>
                  <th className="py-3 px-4">Padrões Detectados</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {estudantesVisiveis.slice(0, 60).map((est) => {
                  const tend = labelTendencia(est.tendencia);
                  const expandido = alunoExpandidoRa === est.ra;
                  return (
                    <React.Fragment key={est.ra}>
                      <tr className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => abrirFicha(est.ra)}
                            className="font-bold text-slate-900 hover:text-indigo-700 hover:underline text-left block"
                          >
                            {est.nome}
                          </button>
                          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                            {est.turma} · RA {est.ra}
                            {est.aee ? ' · AEE' : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">Tutor: {est.tutor}</div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded border text-[11px] font-bold tabular-nums ${estiloNivelRisco(est.nivelRisco)}`}>
                              {est.nivelRisco} · {est.scoreRisco}
                            </span>
                          </div>
                          <div className={`text-[11px] mt-1 ${tend.classe}`}>{tend.texto}</div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap tabular-nums text-slate-700 space-y-0.5">
                          <div>
                            Faltas: <strong className="text-slate-900">{est.atual.faltasEfetivas}</strong>
                            {est.atual.faltasConsecutivas >= 2 && (
                              <span className="text-rose-700 font-semibold"> ({est.atual.faltasConsecutivas} seg.)</span>
                            )}
                            {est.atual.frequenciaPercentual !== null && (
                              <span className="text-slate-500"> · {est.atual.frequenciaPercentual.toFixed(0)}%</span>
                            )}
                          </div>
                          <div>
                            Atrasos: <strong className="text-slate-900">{est.atual.atrasos}</strong> · Saídas:{' '}
                            <strong className="text-slate-900">{est.atual.saidasAntecipadas}</strong>
                          </div>
                          <div>
                            Oc. Disc.: <strong className="text-slate-900">{est.atual.ocorrenciasDisciplinares}</strong>
                            {est.atual.ocorrenciasGravesConviva > 0 && (
                              <span className="text-rose-700 font-bold"> ({est.atual.ocorrenciasGravesConviva} graves)</span>
                            )}
                            {est.atual.buscaAtiva > 0 && (
                              <span className="text-amber-700"> · BA: {est.atual.buscaAtiva}</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap tabular-nums text-slate-600 space-y-0.5">
                          {est.temHistoricoAnterior ? (
                            <>
                              <div className="text-[11px] font-semibold text-slate-700">
                                Anos: {est.anosHistorico.join(', ')}
                              </div>
                              <div>
                                {est.anterior.frequenciaPercentual !== null ? (
                                  <>Menor freq.: <strong className="text-slate-800">{est.anterior.frequenciaPercentual.toFixed(0)}%</strong></>
                                ) : (
                                  <>Faltas: <strong className="text-slate-800">{est.anterior.faltasEfetivas}</strong></>
                                )}
                                {' · '}Atrasos: <strong className="text-slate-800">{est.anterior.atrasos}</strong>
                              </div>
                              <div>
                                Oc.: <strong className="text-slate-800">{est.anterior.ocorrenciasDisciplinares}</strong>
                                {est.anterior.ocorrenciasGravesConviva > 0 && (
                                  <span className="text-rose-700 font-semibold"> ({est.anterior.ocorrenciasGravesConviva} graves)</span>
                                )}
                                {est.anterior.buscaAtiva > 0 && <> · BA: {est.anterior.buscaAtiva}</>}
                              </div>
                              {est.resultadoConselhoAnterior && (
                                <div className="text-[11px] text-slate-500 truncate max-w-[190px]" title={est.resultadoConselhoAnterior}>
                                  Conselho: {est.resultadoConselhoAnterior}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">Sem histórico anterior</span>
                          )}
                        </td>

                        <td className="py-3 px-4 max-w-xs">
                          {est.sinaisDetectados.length > 0 ? (
                            <p className="text-slate-700 leading-relaxed">
                              {est.sinaisDetectados.join(' · ')}
                            </p>
                          ) : (
                            <span className="text-slate-400">Sem sinais relevantes no período</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAlunoExpandidoRa(expandido ? null : est.ra)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px]"
                            >
                              {expandido ? 'Ocultar' : 'Detalhes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAlunoExpandidoRa(est.ra);
                                executarAnaliseIndividual(est.ra);
                              }}
                              disabled={analisandoAlunoRa === est.ra}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold text-[11px] disabled:opacity-50"
                            >
                              {analisandoAlunoRa === est.ra ? 'Analisando...' : 'IA Aluno'}
                            </button>
                            {!isSomenteLeitura && (
                              <button
                                type="button"
                                onClick={() => acionarBuscaAtiva(est.ra, est.nome, est.turma)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-[11px]"
                              >
                                Busca Ativa
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {expandido && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="p-4 sm:p-5">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                              <div className="space-y-2">
                                <p className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                                  Evidências do ano vigente ({anoAtual})
                                </p>
                                <p className="text-slate-600 tabular-nums">
                                  Últimos 30 dias: <strong>{est.atual.eventosUltimos30Dias}</strong> eventos · 30–60 dias atrás:{' '}
                                  <strong>{est.atual.eventos30a60Dias}</strong> · Atestados médicos (isentos):{' '}
                                  <strong>{est.atual.licencasAtestados}</strong> · Notas vermelhas:{' '}
                                  <strong>{est.atual.notasVermelhas}</strong>
                                </p>
                                {est.atual.exemplosOcorrencias.length > 0 ? (
                                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                                    {est.atual.exemplosOcorrencias.map((ex, i) => (
                                      <li key={i}>{ex}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="text-slate-500">Sem ocorrências disciplinares registradas em {anoAtual}.</p>
                                )}
                              </div>

                              <div className="space-y-2">
                                <p className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                                  Trajetória histórica completa (anos anteriores)
                                </p>
                                {est.historicoPorAno && est.historicoPorAno.length > 0 ? (
                                  <div className="space-y-1.5">
                                    {est.historicoPorAno.map((h) => (
                                      <div key={h.ano} className="text-slate-700 tabular-nums">
                                        <strong>{h.ano}</strong>
                                        {h.turma ? ` (${h.turma})` : ''}:{' '}
                                        {h.frequenciaPercentual !== null ? `Freq. ${h.frequenciaPercentual.toFixed(0)}% · ` : ''}
                                        {h.faltasEfetivas} faltas · {h.atrasos} atrasos · {h.saidasAntecipadas} saídas ·{' '}
                                        {h.ocorrenciasDisciplinares} oc.
                                        {h.ocorrenciasGravesConviva > 0 ? ` (${h.ocorrenciasGravesConviva} graves)` : ''}
                                        {h.buscaAtiva > 0 ? ` · ${h.buscaAtiva} busca ativa` : ''}
                                        {h.resultadoConselho ? ` · Conselho: ${h.resultadoConselho}` : ''}
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-slate-500">Sem registros em anos anteriores.</p>
                                )}
                                {est.anterior.exemplosOcorrencias.length > 0 && (
                                  <ul className="list-disc pl-4 space-y-1 text-slate-600 pt-1">
                                    {est.anterior.exemplosOcorrencias.map((ex, i) => (
                                      <li key={i}>{ex}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>

                            {/* Resultado de análise IA focada neste estudante */}
                            {analisandoAlunoRa === est.ra && (
                              <div className="mt-4 pt-4 border-t border-slate-200 text-xs text-indigo-700 font-semibold flex items-center gap-2">
                                <i className="fa-solid fa-spinner animate-spin" aria-hidden="true"></i>
                                <span>Gerando análise individual aprofundada com IA...</span>
                              </div>
                            )}
                            {erroIndividual && analiseIndividualResp?.escopo.alunoRa !== est.ra && analisandoAlunoRa === null && (
                              <div className="mt-4 pt-3 border-t border-slate-200 text-xs text-rose-700">
                                {erroIndividual}
                              </div>
                            )}
                            {analiseIndividualResp && analiseIndividualResp.escopo.alunoRa === est.ra && (
                              <div className="mt-4 pt-4 border-t border-slate-200 space-y-2 text-xs">
                                <p className="font-bold text-indigo-700 uppercase tracking-wider text-[11px]">
                                  Diagnóstico Individual IA · {est.nome}
                                </p>
                                <p className="text-slate-800 leading-relaxed">
                                  {analiseIndividualResp.analiseIA.resumoExecutivo}
                                </p>
                                {analiseIndividualResp.analiseIA.estudantesMaiorRiscoEscalada[0] && (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                                    <div>
                                      <span className="font-bold text-rose-800">Hipótese de escalada: </span>
                                      <span className="text-slate-700">
                                        {analiseIndividualResp.analiseIA.estudantesMaiorRiscoEscalada[0].hipoteseEscalada}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="font-bold text-indigo-800">Intervenção prioritária: </span>
                                      <span className="text-slate-700">
                                        {analiseIndividualResp.analiseIA.estudantesMaiorRiscoEscalada[0].intervencaoPrioritaria}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

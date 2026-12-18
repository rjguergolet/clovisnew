import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Search, SlidersHorizontal } from 'lucide-react';
import { AlunoNormalizado } from '../../modules/inteligenciaDataEngine';
import {
  calcularPeiAnalytics,
  FrenteGrupoItem,
  ProjetoVidaRankingItem,
  RegrasTutoriaPEI,
  SEGMENTO_EF,
  SEGMENTO_EM,
  TutorLotacaoItem
} from '../../modules/peiAnalyticsHelper';
import ConfigurarTutoresModal from './ConfigurarTutoresModal';

interface Dashboard5PEIProps {
  alunos: AlunoNormalizado[];
  alunosBaseCompleta?: AlunoNormalizado[];
  horarios?: any[];
  professores: any[];
  usuarios?: any[];
  capacidadesPEI?: Record<string, any>;
  regrasTutoria?: RegrasTutoriaPEI;
  onRegrasTutoriaSaved?: (novas: RegrasTutoriaPEI) => Promise<void> | void;
}

function fmtDecimal(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  return val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function fmtDiff(diff: number): string {
  const rounded = Math.round(diff * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0,0';
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

function getStatusLotacao(qtd: number, meta: number): {
  label: string;
  textClass: string;
  barClass: string;
} {
  if (meta <= 0) {
    return { label: 'Sem meta', textClass: 'text-slate-500', barClass: 'bg-slate-400' };
  }
  const ratio = qtd / meta;
  if (ratio > 1.1) {
    return { label: 'Acima da meta', textClass: 'text-rose-700', barClass: 'bg-rose-600' };
  }
  if (ratio < 0.85) {
    return { label: 'Com vagas', textClass: 'text-amber-700', barClass: 'bg-amber-500' };
  }
  return { label: 'Na meta', textClass: 'text-emerald-700', barClass: 'bg-emerald-600' };
}

function segmentoCurto(seg: string): string {
  const up = seg.toUpperCase();
  if (up.includes('FUNDAMENTAL')) return 'EF';
  if (up.includes('MÉDIO') || up.includes('MEDIO')) return 'EM';
  return seg;
}

export default function Dashboard5PEI({
  alunos,
  alunosBaseCompleta,
  horarios = [],
  professores,
  usuarios = [],
  capacidadesPEI,
  regrasTutoria,
  onRegrasTutoriaSaved
}: Dashboard5PEIProps) {
  const [segTutoria, setSegTutoria] = useState<string>('TODOS');
  const [modoTutores, setModoTutores] = useState<'todos' | 'docentes'>('todos');
  const [buscaTutor, setBuscaTutor] = useState('');
  const [tutorExpandidoKey, setTutorExpandidoKey] = useState<string | null>(null);
  const [modalConfigTutoresAberto, setModalConfigTutoresAberto] = useState(false);

  const [segClubes, setSegClubes] = useState<string>('TODOS');
  const [buscaClube, setBuscaClube] = useState('');
  const [clubeExpandidoKey, setClubeExpandidoKey] = useState<string | null>(null);

  const [segEletivas, setSegEletivas] = useState<string>('TODOS');
  const [buscaEletiva, setBuscaEletiva] = useState('');
  const [eletivaExpandidaKey, setEletivaExpandidaKey] = useState<string | null>(null);

  const [buscaPV, setBuscaPV] = useState('');
  const [limitePV, setLimitePV] = useState<15 | 30 | 9999>(15);
  const [pvExpandidoChave, setPvExpandidoChave] = useState<string | null>(null);

  const [filtroPendencia, setFiltroPendencia] = useState<
    'todas' | 'sem_tutor' | 'sem_clube' | 'sem_eletiva' | 'multiplas'
  >('todas');
  const [buscaPendencia, setBuscaPendencia] = useState('');

  // Permissão para configurar tutores e exceções (bloqueado para Supervisor somente leitura e docentes)
  const { podeConfigurarTutores, isDiretor } = useMemo(() => {
    const win = window as any;
    const roleAtual = String(
      (typeof win.obterRoleAtual === 'function' ? win.obterRoleAtual() : win.currentUserRole) || ''
    ).toUpperCase();
    const realRole = String(win.realUserRole || roleAtual).toUpperCase();
    const rolesGestao = new Set(['DIRETOR', 'VICE_DIRETOR', 'CGPG', 'SENIOR_GOE']);
    const isReadOnly = roleAtual === 'SUPERVISOR_ENSINO' || realRole === 'SUPERVISOR_ENSINO';
    return {
      podeConfigurarTutores: !isReadOnly && (rolesGestao.has(realRole) || rolesGestao.has(roleAtual)),
      isDiretor: realRole === 'DIRETOR' && roleAtual === 'DIRETOR'
    };
  }, []);

  const analytics = useMemo(
    () =>
      calcularPeiAnalytics({
        alunosFiltrados: alunos,
        alunosEscolaCompleta: alunosBaseCompleta && alunosBaseCompleta.length > 0 ? alunosBaseCompleta : alunos,
        horarios,
        professores,
        usuarios,
        regrasTutoria,
        capacidadesPEI
      }),
    [alunos, alunosBaseCompleta, horarios, professores, usuarios, regrasTutoria, capacidadesPEI]
  );

  const abrirFicha = (ra: string) => {
    if (typeof (window as any).abrirFichaAluno === 'function') {
      (window as any).abrirFichaAluno(ra);
    }
  };

  // Segmento selecionado seguro (caso filtro global reduza os segmentos disponíveis)
  const segTutoriaEfetivo =
    segTutoria !== 'TODOS' && !analytics.segmentosOrdenados.includes(segTutoria) ? 'TODOS' : segTutoria;
  const segClubesEfetivo =
    segClubes !== 'TODOS' && !analytics.segmentosOrdenados.includes(segClubes) ? 'TODOS' : segClubes;
  const segEletivasEfetivo =
    segEletivas !== 'TODOS' && !analytics.segmentosOrdenados.includes(segEletivas) ? 'TODOS' : segEletivas;

  const tutoriaFiltrada = useMemo(() => {
    const q = buscaTutor.trim().toLowerCase();
    return analytics.tutoriaPorSegmento
      .filter((s) => segTutoriaEfetivo === 'TODOS' || s.segmento === segTutoriaEfetivo)
      .map((s) => {
        const metaProfessores = s.metaPorTutorDocente;
        const tutoresFiltrados = s.tutores
          .filter((t) => (modoTutores === 'docentes' ? t.podeSerTutor && !t.ehExcecao : true))
          .filter((t) =>
            !q
              ? true
              : `${t.nome} ${t.usuarioNome || ''} ${t.motivoExcecao || ''}`.toLowerCase().includes(q)
          );
        return {
          ...s,
          metaProfessores,
          tutoresVisiveis: tutoresFiltrados
        };
      });
  }, [analytics.tutoriaPorSegmento, segTutoriaEfetivo, modoTutores, buscaTutor]);

  const clubesFiltrados = useMemo(() => {
    const q = buscaClube.trim().toLowerCase();
    return analytics.clubesPorSegmento
      .filter((s) => segClubesEfetivo === 'TODOS' || s.segmento === segClubesEfetivo)
      .map((s) => ({
        ...s,
        clubesVisiveis: s.clubes.filter((c) => (!q ? true : c.nome.toLowerCase().includes(q)))
      }));
  }, [analytics.clubesPorSegmento, segClubesEfetivo, buscaClube]);

  const eletivasFiltradas = useMemo(() => {
    const q = buscaEletiva.trim().toLowerCase();
    return analytics.eletivasPorSegmento
      .filter((s) => segEletivasEfetivo === 'TODOS' || s.segmento === segEletivasEfetivo)
      .map((s) => ({
        ...s,
        eletivasVisiveis: s.eletivas.filter((e) => (!q ? true : e.nome.toLowerCase().includes(q)))
      }));
  }, [analytics.eletivasPorSegmento, segEletivasEfetivo, buscaEletiva]);

  const pvFiltrado = useMemo(() => {
    const q = buscaPV.trim().toLowerCase();
    const list = q
      ? analytics.projetoVidaRanking.filter((item) => item.nome.toLowerCase().includes(q))
      : analytics.projetoVidaRanking;
    return {
      totalFiltrado: list.length,
      exibidos: list.slice(0, limitePV)
    };
  }, [analytics.projetoVidaRanking, buscaPV, limitePV]);

  const pendenciasFiltradas = useMemo(() => {
    const q = buscaPendencia.trim().toLowerCase();
    return analytics.pendencias.filter((p) => {
      if (filtroPendencia === 'sem_tutor' && !p.semTutor) return false;
      if (filtroPendencia === 'sem_clube' && !p.semClube) return false;
      if (filtroPendencia === 'sem_eletiva' && !p.semEletiva) return false;
      if (filtroPendencia === 'multiplas' && p.totalPendencias < 2) return false;
      if (q) {
        const alvo = `${p.aluno.nome} ${p.aluno.ra} ${p.aluno.turma} ${p.aluno.segmento}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [analytics.pendencias, filtroPendencia, buscaPendencia]);

  const exportarCsvPendencias = () => {
    const headers = ['RA', 'Estudante', 'Turma', 'Segmento', 'Tutoria', 'Clube Juvenil', 'Eletiva', 'Pendências'];
    const linhas = pendenciasFiltradas.map((p) => [
      p.aluno.ra,
      `"${p.aluno.nome.replace(/"/g, '""')}"`,
      p.aluno.turma,
      p.aluno.segmento,
      `"${p.tutorLabel.replace(/"/g, '""')}"`,
      `"${p.clubeLabel.replace(/"/g, '""')}"`,
      `"${p.eletivaLabel.replace(/"/g, '""')}"`,
      p.totalPendencias
    ]);
    const csv = '\uFEFF' + [headers.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pendencias_alocacao_pei_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const pctPV =
    analytics.totalAtivos > 0 ? Math.round((analytics.totalComProjetoVida / analytics.totalAtivos) * 100) : 0;

  const renderAlunosExpandidos = (lista: AlunoNormalizado[]) => (
    <div className="px-4 py-3 bg-slate-50 border-t border-slate-100">
      <div className="text-xs font-medium text-slate-500 mb-2">
        Estudantes vinculados ({lista.length}) · clique para abrir o dossiê
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 max-h-56 overflow-y-auto">
        {lista.map((al) => (
          <button
            key={al.ra}
            type="button"
            onClick={() => abrirFicha(al.ra)}
            className="flex items-center justify-between gap-2 py-1 text-left text-xs hover:text-blue-800 transition-colors cursor-pointer min-w-0"
          >
            <span className="font-medium text-slate-800 hover:underline truncate">{al.nome}</span>
            <span className="text-slate-500 font-mono tabular-nums shrink-0">{al.turma}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderLinhaFrente = (
    item: FrenteGrupoItem,
    expandKey: string,
    isExpanded: boolean,
    onToggle: () => void
  ) => {
    const status = getStatusLotacao(item.qtdAlunos, item.metaSegmento);
    const barPct = item.metaSegmento > 0 ? Math.min(100, Math.round((item.qtdAlunos / (item.metaSegmento * 1.25)) * 100)) : 0;
    const metaMarkerPct = item.metaSegmento > 0 ? Math.round((1 / 1.25) * 100) : 0;

    return (
      <div key={expandKey} className="border-b border-slate-100 last:border-b-0">
        <button
          type="button"
          onClick={onToggle}
          className="w-full px-4 py-3 hover:bg-slate-50 transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span className="text-sm font-semibold text-slate-900 truncate">{item.nome}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0 text-xs tabular-nums">
              <span className="font-bold text-slate-900 font-mono">
                {item.qtdAlunos} <span className="font-normal text-slate-400">/ {fmtDecimal(item.metaSegmento)}</span>
              </span>
              <span className={`font-semibold w-24 text-right ${status.textClass}`}>{status.label}</span>
            </div>
          </div>

          <div className="mt-2 pl-5 flex items-center gap-3">
            <div className="relative flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${status.barClass}`} style={{ width: `${barPct}%` }} />
              {metaMarkerPct > 0 && (
                <div
                  className="absolute top-0 bottom-0 w-px bg-slate-400/80"
                  style={{ left: `${metaMarkerPct}%` }}
                  title={`Meta do segmento: ${fmtDecimal(item.metaSegmento)}`}
                />
              )}
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums w-12 text-right">
              {fmtDiff(item.diferenca)}
            </span>
          </div>
        </button>
        {isExpanded && renderAlunosExpandidos(item.alunos)}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Geral do Painel PEI */}
      <div className="bg-white rounded-xl border border-slate-200 px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Gestão Pedagógica PEI
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Visão geral de lotação por segmento em Tutoria, Clubes Juvenis, Eletivas (cruzadas com o horário), Ranking de Projeto de Vida e pendências de alocação.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums shrink-0">
          <span>
            <strong className="text-slate-900 font-semibold">{analytics.totalAtivos}</strong> estudantes ativos
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-slate-900 font-semibold">{analytics.segmentosOrdenados.length}</strong>{' '}
            {analytics.segmentosOrdenados.length === 1 ? 'segmento' : 'segmentos'}
          </span>
          {analytics.resumoGeral.totalDispensadosEletiva > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-slate-900 font-semibold">
                  {analytics.resumoGeral.totalDispensadosEletiva}
                </strong>{' '}
                em turmas sem eletiva no horário
              </span>
            </>
          )}
        </div>
      </div>

      {/* Faixa Executiva de 4 KPIs Gerais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Tutoria */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="text-xs font-semibold text-slate-500">Lotação de Tutoria</div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {analytics.resumoGeral.totalTutoresDocentesUnicos}
            </span>
            <span className="text-xs text-slate-500">
              professores tutores
              {analytics.resumoGeral.totalTutoresExcecaoUnicos > 0
                ? ` · ${analytics.resumoGeral.totalTutoresExcecaoUnicos} exceções`
                : ''}
            </span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5 tabular-nums">
            {analytics.tutoriaPorSegmento.map((s) => (
              <div key={s.segmento} className="flex items-center justify-between">
                <span>Meta {segmentoCurto(s.segmento)}</span>
                <span className="font-mono font-semibold text-slate-800">
                  {fmtDecimal(s.metaPorTutorDocente)} alunos/prof
                </span>
              </div>
            ))}
            {analytics.tutoriaPorSegmento.length === 0 && <div>Sem dados no filtro atual</div>}
          </div>
        </div>

        {/* KPI 2: Clubes Juvenis */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="text-xs font-semibold text-slate-500">Clubes Juvenis</div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {analytics.resumoGeral.totalClubesUnicos}
            </span>
            <span className="text-xs text-slate-500">clubes ativos</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5 tabular-nums">
            {analytics.clubesPorSegmento.map((s) => (
              <div key={s.segmento} className="flex items-center justify-between">
                <span>Meta {segmentoCurto(s.segmento)}</span>
                <span className="font-mono font-semibold text-slate-800">
                  {fmtDecimal(s.metaPorClube)} alunos/clube
                </span>
              </div>
            ))}
            {analytics.clubesPorSegmento.length === 0 && <div>Sem dados no filtro atual</div>}
          </div>
        </div>

        {/* KPI 3: Eletivas */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="text-xs font-semibold text-slate-500">Eletivas (Turmas com Eletiva)</div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {analytics.resumoGeral.totalEletivasUnicas}
            </span>
            <span className="text-xs text-slate-500">
              eletivas · {analytics.resumoGeral.totalElegiveisEletiva} alunos elegíveis
            </span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5 tabular-nums">
            {analytics.eletivasPorSegmento.map((s) => (
              <div key={s.segmento} className="flex items-center justify-between">
                <span>Meta {segmentoCurto(s.segmento)}</span>
                <span className="font-mono font-semibold text-slate-800">
                  {fmtDecimal(s.metaPorEletiva)} alunos/eletiva
                </span>
              </div>
            ))}
            {analytics.eletivasPorSegmento.length === 0 && <div>Sem dados no filtro atual</div>}
          </div>
        </div>

        {/* KPI 4: Pendências & Projeto de Vida */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="text-xs font-semibold text-slate-500">Sem Alocação & Projeto de Vida</div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span
              className={`text-2xl font-bold font-mono ${
                analytics.resumoGeral.totalComAlgumaPendencia > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {analytics.resumoGeral.totalComAlgumaPendencia}
            </span>
            <span className="text-xs text-slate-500">estudantes com pendência</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5 tabular-nums">
            <div className="flex items-center justify-between">
              <span>Sem tutor / clube / eletiva</span>
              <span className="font-mono font-semibold text-slate-800">
                {analytics.resumoGeral.semTutor} / {analytics.resumoGeral.semClube} / {analytics.resumoGeral.semEletiva}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Projeto de Vida mapeado</span>
              <span className="font-mono font-semibold text-slate-800">
                {pctPV}% ({analytics.projetoVidaRanking.length} metas)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SEÇÃO 1: LOTAÇÃO POR TUTORIA (POR SEGMENTO) */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              1. Lotação por Tutoria
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Meta por segmento descontando casos excepcionais (como gestão): (alunos do segmento − alunos em exceções) ÷ professores habilitados. Clique no tutor para ver os tutorados.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {podeConfigurarTutores && (
              <button
                type="button"
                onClick={() => setModalConfigTutoresAberto(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Configurar Tutores e Exceções
              </button>
            )}

            {/* Filtro de segmento */}
            {analytics.segmentosOrdenados.length > 1 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSegTutoria('TODOS')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    segTutoriaEfetivo === 'TODOS'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todos
                </button>
                {analytics.segmentosOrdenados.map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setSegTutoria(seg)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      segTutoriaEfetivo === seg
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {segmentoCurto(seg)}
                  </button>
                ))}
              </div>
            )}

            {/* Alternador Todos vs Apenas Professores */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setModoTutores('todos')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  modoTutores === 'todos'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos (com exceções)
              </button>
              <button
                type="button"
                onClick={() => setModoTutores('docentes')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  modoTutores === 'docentes'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Apenas professores
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaTutor}
                onChange={(e) => setBuscaTutor(e.target.value)}
                placeholder="Buscar tutor..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none focus:bg-white focus:border-slate-400 w-44"
              />
            </div>
          </div>
        </div>

        {tutoriaFiltrada.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhum dado de tutoria encontrado para os filtros aplicados.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {tutoriaFiltrada.map((segBloco) => (
              <div key={segBloco.segmento}>
                {/* Cabeçalho do segmento com a fórmula explícita */}
                <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{segBloco.segmento}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-slate-600 tabular-nums">
                      {segBloco.totalAlunosEmExcecao > 0 ? (
                        <>
                          ({segBloco.totalAlunosSegmento} alunos − {segBloco.totalAlunosEmExcecao} em exceções) ÷{' '}
                          {segBloco.totalTutoresDocentes} professores ={' '}
                          <strong className="text-slate-900 font-mono">
                            {fmtDecimal(segBloco.metaProfessores)} alunos/prof
                          </strong>
                        </>
                      ) : (
                        <>
                          {segBloco.totalAlunosSegmento} alunos ÷ {segBloco.totalTutoresDocentes} professores ={' '}
                          <strong className="text-slate-900 font-mono">
                            {fmtDecimal(segBloco.metaProfessores)} alunos/prof
                          </strong>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-slate-500 tabular-nums">
                    <span>{segBloco.totalAlunosComTutor} alocados</span>
                    <span aria-hidden="true">·</span>
                    <span className={segBloco.totalAlunosSemTutor > 0 ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                      {segBloco.totalAlunosSemTutor} sem tutor
                    </span>
                    {segBloco.totalTutoresGestao > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {segBloco.totalTutoresDocentes} professores + {segBloco.totalTutoresGestao} exceções
                        </span>
                      </>
                    )}
                    {segBloco.totalTutoresNaoHabilitadosComAlunos > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-rose-700 font-semibold">
                          {segBloco.totalTutoresNaoHabilitadosComAlunos} não habilitado(s) com alunos
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {segBloco.tutoresVisiveis.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-slate-500 text-center">
                    Nenhum tutor encontrado com esse filtro neste segmento.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                          <th className="py-2.5 px-5">Tutor</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Tutorados ({segmentoCurto(segBloco.segmento)})</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Meta / Cota</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Saldo</th>
                          <th className="py-2.5 px-4 w-48">Ocupação</th>
                          <th className="py-2.5 px-5 text-right whitespace-nowrap">Situação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {segBloco.tutoresVisiveis.map((t: TutorLotacaoItem) => {
                          const rowKey = `${segBloco.segmento}::${t.norm}`;
                          const isExp = tutorExpandidoKey === rowKey;

                          // Situação adaptada para: Não Habilitado, Caso Excepcional (com ou sem limite) e Professor Regular
                          let st = getStatusLotacao(t.qtdNoSegmento, t.metaSegmento);
                          let metaTexto = fmtDecimal(t.metaSegmento);
                          let saldoTexto = fmtDiff(t.diferenca);
                          let saldoClass =
                            t.diferenca > 0.5
                              ? 'text-rose-700'
                              : t.diferenca < -0.5
                              ? 'text-amber-700'
                              : 'text-emerald-700';
                          let barWidth =
                            t.metaSegmento > 0
                              ? Math.min(100, Math.round((t.qtdNoSegmento / (t.metaSegmento * 1.3)) * 100))
                              : 0;
                          let markerPct = t.metaSegmento > 0 ? Math.round((1 / 1.3) * 100) : 0;
                          let pctTexto = `${t.percentualMeta}%`;

                          if (!t.podeSerTutor) {
                            st = {
                              label: 'Não habilitado · Realocar',
                              textClass: 'text-rose-700',
                              barClass: 'bg-rose-600'
                            };
                            metaTexto = '0';
                            saldoTexto = `+${t.qtdNoSegmento}`;
                            saldoClass = 'text-rose-700';
                            barWidth = 100;
                            markerPct = 0;
                            pctTexto = '—';
                          } else if (t.ehExcecao) {
                            if (t.limiteExcecao && t.limiteExcecao > 0) {
                              const qtdComp = t.atuaEmOutrosSegmentos ? t.qtdTotalEscola : t.qtdNoSegmento;
                              const excedeu = qtdComp > t.limiteExcecao;
                              st = excedeu
                                ? { label: 'Acima da cota', textClass: 'text-rose-700', barClass: 'bg-rose-600' }
                                : { label: 'Dentro da cota', textClass: 'text-emerald-700', barClass: 'bg-slate-600' };
                              metaTexto = t.atuaEmOutrosSegmentos
                                ? `Máx. ${t.limiteExcecao} (escola)`
                                : `Máx. ${t.limiteExcecao}`;
                              const diffExc = qtdComp - t.limiteExcecao;
                              saldoTexto = diffExc === 0 ? '0' : diffExc > 0 ? `+${diffExc}` : `−${Math.abs(diffExc)}`;
                              saldoClass = excedeu ? 'text-rose-700' : 'text-slate-600';
                              barWidth = Math.min(100, Math.round((qtdComp / t.limiteExcecao) * 100));
                              markerPct = 0;
                              pctTexto = `${Math.round((qtdComp / t.limiteExcecao) * 100)}%`;
                            } else {
                              st = { label: 'Cota excepcional', textClass: 'text-slate-600', barClass: 'bg-slate-500' };
                              metaTexto = 'Cota livre';
                              saldoTexto = '—';
                              saldoClass = 'text-slate-400';
                              barWidth = 0;
                              markerPct = 0;
                              pctTexto = '—';
                            }
                          }

                          return (
                            <React.Fragment key={rowKey}>
                              <tr
                                onClick={() => t.alunos.length > 0 && setTutorExpandidoKey(isExp ? null : rowKey)}
                                className={`hover:bg-slate-50 transition-colors ${t.alunos.length > 0 ? 'cursor-pointer' : ''}`}
                              >
                                <td className="py-2.5 px-5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {t.alunos.length > 0 ? (
                                      isExp ? (
                                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      )
                                    ) : (
                                      <span className="w-3.5 shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <div className="font-semibold text-slate-900 truncate">{t.nome}</div>
                                      {(t.ehExcecao || !t.podeSerTutor || t.atuaEmOutrosSegmentos || (t.usuarioNome && t.usuarioNome.toUpperCase() !== t.nome.toUpperCase())) && (
                                        <div className="text-xs text-slate-500 truncate">
                                          {!t.podeSerTutor
                                            ? 'Desabilitado para tutoria'
                                            : t.ehExcecao
                                            ? `Exceção · ${t.motivoExcecao || 'Equipe Gestora'}`
                                            : t.usuarioNome && t.usuarioNome.toUpperCase() !== t.nome.toUpperCase()
                                            ? t.usuarioNome
                                            : 'Professor tutor'}
                                          {t.atuaEmOutrosSegmentos ? ` · ${t.qtdTotalEscola} no total da escola` : ''}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                                  {t.qtdNoSegmento}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                  {metaTexto}
                                </td>
                                <td className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${saldoClass}`}>
                                  {saldoTexto}
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-2">
                                    <div className="relative flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                      <div className={`h-full rounded-full ${st.barClass}`} style={{ width: `${barWidth}%` }} />
                                      {markerPct > 0 && (
                                        <div
                                          className="absolute top-0 bottom-0 w-px bg-slate-500/70"
                                          style={{ left: `${markerPct}%` }}
                                        />
                                      )}
                                    </div>
                                    <span className="text-xs font-mono text-slate-600 tabular-nums w-10 text-right">
                                      {pctTexto}
                                    </span>
                                  </div>
                                </td>
                                <td className={`py-2.5 px-5 text-right text-xs font-semibold whitespace-nowrap ${st.textClass}`}>
                                  {st.label}
                                </td>
                              </tr>
                              {isExp && t.alunos.length > 0 && (
                                <tr>
                                  <td colSpan={6} className="p-0">
                                    {renderAlunosExpandidos(t.alunos)}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SEÇÃO 2: CLUBES JUVENIS & ELETIVAS (SPLIT 2 COLUNAS EQUILIBRADO) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* COLUNA ESQUERDA: CLUBES JUVENIS */}
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  2. Clubes Juvenis ({analytics.resumoGeral.totalClubesUnicos})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Meta por segmento: alunos do segmento ÷ número de clubes daquele segmento.
                </p>
              </div>
              {analytics.segmentosOrdenados.length > 1 && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSegClubes('TODOS')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      segClubesEfetivo === 'TODOS'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos
                  </button>
                  {analytics.segmentosOrdenados.map((seg) => (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => setSegClubes(seg)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        segClubesEfetivo === seg
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {segmentoCurto(seg)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaClube}
                onChange={(e) => setBuscaClube(e.target.value)}
                placeholder="Filtrar clube juvenil pelo nome..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none focus:bg-white focus:border-slate-400"
              />
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-200">
            {clubesFiltrados.map((segBloco) => (
              <div key={segBloco.segmento}>
                <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs sticky top-0 z-10">
                  <span className="font-bold text-slate-900">{segBloco.segmento}</span>
                  <span className="text-slate-600 tabular-nums">
                    {segBloco.totalAlunosSegmento} alunos ÷ {segBloco.totalClubes} clubes ={' '}
                    <strong className="font-mono text-slate-900">{fmtDecimal(segBloco.metaPorClube)}/clube</strong>
                  </span>
                </div>
                {segBloco.clubesVisiveis.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Nenhum clube juvenil encontrado neste segmento.
                  </div>
                ) : (
                  <div>
                    {segBloco.clubesVisiveis.map((clube) => {
                      const key = `${segBloco.segmento}::${clube.chave}`;
                      return renderLinhaFrente(clube, key, clubeExpandidoKey === key, () =>
                        setClubeExpandidoKey(clubeExpandidoKey === key ? null : key)
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {clubesFiltrados.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-500">Sem clubes juvenis registrados.</div>
            )}
          </div>
        </section>

        {/* COLUNA DIREITA: ELETIVAS (COM FILTRO DE TURMAS PELO HORÁRIO) */}
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  3. Eletivas ({analytics.resumoGeral.totalEletivasUnicas})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Meta: alunos de turmas com eletiva no horário ÷ número de eletivas do segmento.
                </p>
              </div>
              {analytics.segmentosOrdenados.length > 1 && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSegEletivas('TODOS')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      segEletivasEfetivo === 'TODOS'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos
                  </button>
                  {analytics.segmentosOrdenados.map((seg) => (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => setSegEletivas(seg)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        segEletivasEfetivo === seg
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {segmentoCurto(seg)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaEletiva}
                onChange={(e) => setBuscaEletiva(e.target.value)}
                placeholder="Filtrar eletiva pelo nome..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none focus:bg-white focus:border-slate-400"
              />
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-200">
            {eletivasFiltradas.map((segBloco) => (
              <div key={segBloco.segmento}>
                <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-100 space-y-1 sticky top-0 z-10">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900">{segBloco.segmento}</span>
                    <span className="text-slate-600 tabular-nums">
                      {segBloco.totalAlunosElegiveisEletiva} alunos elegíveis ÷ {segBloco.totalEletivas} eletivas ={' '}
                      <strong className="font-mono text-slate-900">{fmtDecimal(segBloco.metaPorEletiva)}/eletiva</strong>
                    </span>
                  </div>
                  {segBloco.turmasSemEletivaNoHorario.length > 0 && (
                    <div className="text-xs text-slate-500 tabular-nums">
                      Excluídas por não possuírem eletiva no horário:{' '}
                      <span className="font-semibold text-slate-700">
                        {segBloco.turmasSemEletivaNoHorario.map((t) => `${t.turma} (${t.qtdAlunos} alunos)`).join(', ')}
                      </span>
                    </div>
                  )}
                </div>

                {segBloco.eletivasVisiveis.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Nenhuma eletiva encontrada neste segmento.
                  </div>
                ) : (
                  <div>
                    {segBloco.eletivasVisiveis.map((elet) => {
                      const key = `${segBloco.segmento}::${elet.chave}`;
                      return renderLinhaFrente(elet, key, eletivaExpandidaKey === key, () =>
                        setEletivaExpandidaKey(eletivaExpandidaKey === key ? null : key)
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {eletivasFiltradas.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-500">Sem eletivas registradas.</div>
            )}
          </div>
        </section>
      </div>

      {/* SEÇÃO 3: RANKING DE PROJETO DE VIDA */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              4. Ranking de Projeto de Vida
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {analytics.totalComProjetoVida} estudantes com Projeto de Vida informado ({pctPV}%) ·{' '}
              {analytics.totalSemProjetoVida} sem preenchimento · {analytics.projetoVidaRanking.length} aspirações distintas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {([15, 30, 9999] as const).map((lim) => (
                <button
                  key={lim}
                  type="button"
                  onClick={() => setLimitePV(lim)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    limitePV === lim ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lim === 9999 ? `Todos (${analytics.projetoVidaRanking.length})` : `Top ${lim}`}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaPV}
                onChange={(e) => setBuscaPV(e.target.value)}
                placeholder="Buscar profissão ou meta..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none focus:bg-white focus:border-slate-400 w-52"
              />
            </div>
          </div>
        </div>

        {pvFiltrado.exibidos.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhum Projeto de Vida encontrado para os filtros aplicados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-5 w-16">Pos.</th>
                  <th className="py-2.5 px-3">Projeto de Vida</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Estudantes</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Participação</th>
                  <th className="py-2.5 px-4 w-56">Proporção</th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">Por Segmento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {(() => {
                  const maxQtd = Math.max(1, analytics.projetoVidaRanking[0]?.qtdTotal || 1);
                  return pvFiltrado.exibidos.map((pv: ProjetoVidaRankingItem) => {
                    const isExp = pvExpandidoChave === pv.chave;
                    const barPct = Math.max(3, Math.round((pv.qtdTotal / maxQtd) * 100));
                    const segResumo = analytics.segmentosOrdenados
                      .filter((s) => (pv.porSegmento[s] || 0) > 0)
                      .map((s) => `${segmentoCurto(s)} ${pv.porSegmento[s]}`)
                      .join(' · ');

                    return (
                      <React.Fragment key={pv.chave}>
                        <tr
                          onClick={() => setPvExpandidoChave(isExp ? null : pv.chave)}
                          className="hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-5 font-mono font-bold text-slate-500 tabular-nums">
                            {pv.rank}º
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2 min-w-0">
                              {isExp ? (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-slate-900 truncate">{pv.nome}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                            {pv.qtdTotal}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                            {pv.percentualMapeados.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-slate-800 rounded-full" style={{ width: `${barPct}%` }} />
                            </div>
                          </td>
                          <td className="py-2.5 px-5 text-right text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                            {segResumo || '—'}
                          </td>
                        </tr>
                        {isExp && (
                          <tr>
                            <td colSpan={6} className="p-0">
                              {renderAlunosExpandidos(pv.alunos)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  });
                })()}
              </tbody>
            </table>
            {pvFiltrado.totalFiltrado > pvFiltrado.exibidos.length && (
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
                <span className="tabular-nums">
                  Exibindo {pvFiltrado.exibidos.length} de {pvFiltrado.totalFiltrado} Projetos de Vida
                </span>
                <button
                  type="button"
                  onClick={() => setLimitePV(9999)}
                  className="font-semibold text-slate-900 hover:underline cursor-pointer"
                >
                  Mostrar ranking completo
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* SEÇÃO 4: ESTUDANTES SEM ELETIVA, CLUBE E TUTORIA */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                5. Estudantes Sem Alocação (Eletiva, Clube Juvenil e Tutoria)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Lista consolidada de estudantes ativos com ao menos uma pendência de enturmação PEI. Turmas sem eletiva no horário não são cobradas por eletiva.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buscaPendencia}
                  onChange={(e) => setBuscaPendencia(e.target.value)}
                  placeholder="Buscar aluno, RA ou turma..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none focus:bg-white focus:border-slate-400 w-52"
                />
              </div>

              {pendenciasFiltradas.length > 0 && (
                <button
                  type="button"
                  onClick={exportarCsvPendencias}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Controles segmentados de pendência */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setFiltroPendencia('todas')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                filtroPendencia === 'todas'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas as pendências ({analytics.resumoGeral.totalComAlgumaPendencia})
            </button>
            <button
              type="button"
              onClick={() => setFiltroPendencia('sem_tutor')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                filtroPendencia === 'sem_tutor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sem Tutoria ({analytics.resumoGeral.semTutor})
            </button>
            <button
              type="button"
              onClick={() => setFiltroPendencia('sem_clube')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                filtroPendencia === 'sem_clube'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sem Clube ({analytics.resumoGeral.semClube})
            </button>
            <button
              type="button"
              onClick={() => setFiltroPendencia('sem_eletiva')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                filtroPendencia === 'sem_eletiva'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sem Eletiva ({analytics.resumoGeral.semEletiva})
            </button>
            <button
              type="button"
              onClick={() => setFiltroPendencia('multiplas')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                filtroPendencia === 'multiplas'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2+ Pendências ({analytics.resumoGeral.multiplasPendencias})
            </button>
          </div>
        </div>

        {pendenciasFiltradas.length === 0 ? (
          <div className="p-8 text-center text-sm font-medium text-emerald-700">
            Nenhum estudante ativo com pendência neste filtro — enturmação 100% em dia.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Estudante</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Turma</th>
                  <th className="py-2.5 px-3">Tutoria</th>
                  <th className="py-2.5 px-3">Clube Juvenil</th>
                  <th className="py-2.5 px-5">Eletiva</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pendenciasFiltradas.map((p) => (
                  <tr key={p.aluno.ra} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-5">
                      <button
                        type="button"
                        onClick={() => abrirFicha(p.aluno.ra)}
                        className="font-semibold text-slate-900 hover:text-blue-800 hover:underline text-left cursor-pointer block"
                      >
                        {p.aluno.nome}
                      </button>
                      <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                        RA {p.aluno.ra} · {segmentoCurto(p.aluno.segmento)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {p.aluno.turma}
                    </td>
                    <td className="py-2.5 px-3">
                      {p.semTutor ? (
                        <span className="font-semibold text-rose-700">Sem tutoria</span>
                      ) : (
                        <span className="text-slate-700">{p.tutorLabel}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {p.semClube ? (
                        <span className="font-semibold text-rose-700">Sem clube</span>
                      ) : (
                        <span className="text-slate-700">{p.clubeLabel}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-5">
                      {!p.elegivelEletiva ? (
                        <span className="text-slate-400">Sem eletiva no horário</span>
                      ) : p.semEletiva ? (
                        <span className="font-semibold text-rose-700">Sem eletiva</span>
                      ) : (
                        <span className="text-slate-700">{p.eletivaLabel}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL DE CONFIGURAÇÃO DE TUTORES E EXCEÇÕES (LIGADO AOS USUÁRIOS) */}
      {modalConfigTutoresAberto && (
        <ConfigurarTutoresModal
          usuariosTutoria={analytics.usuariosTutoria}
          tutoresSemUsuario={analytics.tutoresSemUsuario}
          nomesTutoresEmAlunos={analytics.nomesTutoresEmAlunos}
          totalAlunosEF={
            (alunosBaseCompleta && alunosBaseCompleta.length > 0 ? alunosBaseCompleta : alunos).filter(
              (a) => a.ativo && a.segmento === SEGMENTO_EF
            ).length
          }
          totalAlunosEM={
            (alunosBaseCompleta && alunosBaseCompleta.length > 0 ? alunosBaseCompleta : alunos).filter(
              (a) => a.ativo && a.segmento === SEGMENTO_EM
            ).length
          }
          isDiretor={isDiretor}
          onClose={() => setModalConfigTutoresAberto(false)}
          onSaved={async (novas) => {
            if (onRegrasTutoriaSaved) {
              await onRegrasTutoriaSaved(novas);
            }
          }}
        />
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileDown,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { isDiretorReal, obterUsuarioSimulado } from '../modules/authHelper';
import {
  AulasPorDiaSemana,
  BimestreChave,
  BimestrePeriodo,
  DIAS_SEMANA_CURTOS,
  DiaSemanaChave,
  formatarDataCompletaBr,
  formatarDataCurtaBr,
  gerarCronogramaAulasBimestre,
  obterBimestreDaData,
  obterBimestresPadraoPorAno
} from '../modules/calendarioEscolar2026';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import {
  CABECALHO_GUIA_PADRAO,
  ContextoDocumentosResponse,
  CRITERIOS_AVALIACAO_PADRAO,
  GuiaAprendizagemDocumento,
  GuiaAulaLinha,
  montarTextoTemasTransversais,
  PREMISSAS_PEI_PADRAO,
  ProfessorGradeContexto,
  REFERENCIAS_ESTUDANTE_PADRAO,
  REFERENCIAS_PROFESSOR_PADRAO,
  TEMAS_TRANSVERSAIS_PCN_PADRAO,
  TEXTO_ATIVIDADES_ADAPTADAS_PADRAO,
  TEXTO_TEMA_TRANSVERSAL_INTRO,
  TurmaDisciplinaProfessor,
  VALORES_TRABALHADOS_PADRAO
} from '../modules/documentosTypes';
import { exportarGuiaAprendizagemPDF } from '../utils/guiaAprendizagemPdfExport';
import { normalizarCargo, obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { getAuthHeaders } from '../lib/auth';

const DIAS_ORDEM: DiaSemanaChave[] = ['segunda', 'terca', 'quarta', 'quinta', 'sexta'];

function obterHojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizarComp(raw?: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function criarAulasPorDiaVazio(): AulasPorDiaSemana {
  return { segunda: 0, terca: 0, quarta: 0, quinta: 0, sexta: 0 };
}

function resumirGradeSemanal(aulasPorDia: AulasPorDiaSemana): string {
  const partes = DIAS_ORDEM.filter((d) => Number(aulasPorDia[d] || 0) > 0).map(
    (d) => `${DIAS_SEMANA_CURTOS[d]} (${aulasPorDia[d]})`
  );
  return partes.length > 0 ? partes.join(' · ') : 'Sem aulas mapeadas';
}

/**
 * Extrai o ano/série (ex.: "6º A" -> "EF_6", "1ª B" -> "EM_1", "2A LOG" -> "EM_2")
 * para identificar turmas distintas do mesmo ano/série e disciplina.
 */
function extrairAssinaturaAnoSerie(seriesRaw?: string, turmasChaves?: string[], ensinoRaw?: string): string {
  const fontes = [...(Array.isArray(turmasChaves) ? turmasChaves : []), String(seriesRaw || '')];
  for (const f of fontes) {
    const norm = normalizarComp(f).replace(/[^0-9A-Z]+/g, ' ').trim();
    const m = norm.match(/\b([1-9])\s*(?:O|A|ANO|SERIE)?\s*[A-Z]\b/) || norm.match(/\b([1-9])[A-Z]\b/) || norm.match(/\b([1-9])\b/);
    if (m) {
      const num = parseInt(m[1], 10);
      const seg = num >= 6 ? 'EF' : 'EM';
      return `${seg}_${num}`;
    }
  }
  const ens = normalizarComp(ensinoRaw).includes('FUNDAMENTAL') ? 'EF' : 'EM';
  return `${ens}_OUTRO`;
}

function extrairChavesTurmasNormalizadas(seriesRaw?: string, turmasChaves?: string[]): string[] {
  const set = new Set<string>();
  const addFrom = (txt: string) => {
    const norm = normalizarComp(txt).replace(/[^0-9A-Z]+/g, ' ').trim();
    const regex = /\b([1-9])\s*(?:O|A|ANO|SERIE)?\s*([A-Z])\b/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(norm)) !== null) {
      set.add(`${m[1]}${m[2]}`);
    }
    const regexCompacto = /\b([1-9])([A-Z])\b/g;
    while ((m = regexCompacto.exec(norm)) !== null) {
      set.add(`${m[1]}${m[2]}`);
    }
  };
  (Array.isArray(turmasChaves) ? turmasChaves : []).forEach((t) => addFrom(String(t || '')));
  if (seriesRaw) addFrom(seriesRaw);
  return Array.from(set).sort();
}

function guiaTemConteudoPreenchido(g: GuiaAprendizagemDocumento): boolean {
  if (!g) return false;
  const aulasPreenchidas = (g.aulas || []).some(
    (a) =>
      a.tipo === 'aula' &&
      Boolean(
        (a.tituloTema || '').trim() ||
          (a.objetosConhecimento || '').trim() ||
          (a.objetivosHabilidades || '').trim() ||
          (a.estrategiaDidatica || '').trim() ||
          (a.recursosAmbiente || '').trim()
      )
  );
  return aulasPreenchidas || (g.aulas || []).length > 0;
}

function criarGuiaInicial(params: {
  anoLetivo?: number;
  bimestre: BimestreChave;
  professorNome: string;
  professorEmail: string;
  componenteCurricular?: string;
  ensino?: string;
  series?: string;
  turmasChaves?: string[];
  validadorPadrao?: string;
}): GuiaAprendizagemDocumento {
  const anoVig = Number(params.anoLetivo) || obterAnoLetivoVigente();
  const temasIds = TEMAS_TRANSVERSAIS_PCN_PADRAO.map((t) => t.id);
  return {
    chaveDocumento: '',
    anoLetivo: anoVig,
    bimestre: params.bimestre,
    professorNome: params.professorNome,
    professorEmail: params.professorEmail,
    componenteCurricular: params.componenteCurricular || '',
    ensino: params.ensino || 'Ensino Médio',
    series: params.series || '',
    turmasChaves: params.turmasChaves || [],
    cabecalhoEscola: CABECALHO_GUIA_PADRAO.escola,
    cabecalhoEndereco: CABECALHO_GUIA_PADRAO.endereco,
    tituloGuia: `GUIA DE APRENDIZAGEM ${anoVig}`,
    subtituloEscola: CABECALHO_GUIA_PADRAO.subtituloEscola,
    temaTransversalIntro: TEXTO_TEMA_TRANSVERSAL_INTRO,
    temasTransversaisSelecionados: temasIds,
    temaTransversalTexto: montarTextoTemasTransversais(temasIds),
    atividadesAdaptadas: TEXTO_ATIVIDADES_ADAPTADAS_PADRAO,
    aulas: [],
    valoresTrabalhados: VALORES_TRABALHADOS_PADRAO,
    premissas: PREMISSAS_PEI_PADRAO,
    criteriosAvaliacao: CRITERIOS_AVALIACAO_PADRAO,
    referenciasProfessor: REFERENCIAS_PROFESSOR_PADRAO,
    referenciasEstudante: REFERENCIAS_ESTUDANTE_PADRAO,
    validadoPor: params.validadorPadrao || '',
    dataValidacao: obterHojeIso()
  };
}

function detectarBimestreAtual(bimestres: BimestrePeriodo[]): BimestreChave {
  const hoje = obterHojeIso();
  const encontrado = obterBimestreDaData(hoje, bimestres);
  if (encontrado) return encontrado.key;
  if (hoje < bimestres[0]?.inicio) return '1B';
  if (hoje > bimestres[bimestres.length - 1]?.fim) return '4B';
  // Entre 2º e 3º bimestre (recesso de julho) -> sugere 3B
  const proximo = bimestres.find((b) => b.inicio >= hoje);
  return proximo ? proximo.key : '1B';
}

function isPerfilGestaoDocumentos(roleNorm: string): boolean {
  return (
    roleNorm === 'DIRETOR' ||
    roleNorm === 'SENIOR_GOE' ||
    roleNorm === 'VICE_DIRETOR' ||
    roleNorm.includes('VICE') ||
    roleNorm === 'CGPG' ||
    roleNorm === 'CGPCG' ||
    roleNorm === 'PAAC' ||
    roleNorm === 'PROFESSOR_PAAC' ||
    roleNorm === 'SUPERVISOR_ENSINO'
  );
}

export default function GuiaAprendizagemEditor() {
  const lerUsuarioAtual = useCallback(() => {
    try {
      const u = obterUsuarioAtivoCompleto() as any;
      const roleWindow =
        typeof window !== 'undefined' && typeof (window as any).obterRoleAtual === 'function'
          ? String((window as any).obterRoleAtual() || '').trim()
          : typeof window !== 'undefined' && (window as any).userRole
          ? String((window as any).userRole).trim()
          : '';
      const roleNorm = normalizarCargo(roleWindow || u?.roleNorm || u?.cargo || u?.nivelAcesso || '');
      return {
        nome: String(u?.nome || '').trim(),
        email: String(u?.email || '').trim().toLowerCase(),
        roleNorm
      };
    } catch {
      return { nome: '', email: '', roleNorm: '' };
    }
  }, []);

  const [usuarioAtual, setUsuarioAtual] = useState(lerUsuarioAtual);
  const isSomenteLeitura = usuarioAtual.roleNorm === 'SUPERVISOR_ENSINO';
  const [contexto, setContexto] = useState<ContextoDocumentosResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'success' | 'warning' | 'error'; msg: string } | null>(null);

  const [bimestreFiltro, setBimestreFiltro] = useState<BimestreChave | 'TODOS'>('TODOS');
  const [buscaGuias, setBuscaGuias] = useState('');
  const [professorSelecionadoNome, setProfessorSelecionadoNome] = useState('');
  const [combinacoesSelecionadas, setCombinacoesSelecionadas] = useState<string[]>([]);
  const [aulasPorDiaEditavel, setAulasPorDiaEditavel] = useState<AulasPorDiaSemana>(criarAulasPorDiaVazio);
  const [manterConteudoAoRegerar, setManterConteudoAoRegerar] = useState(true);
  const [resumoGeracao, setResumoGeracao] = useState<{
    totalAulas: number;
    pulados: Array<{ dataBr: string; motivo: string }>;
    marcos: number;
  } | null>(null);

  const [anoLetivoSistema, setAnoLetivoSistema] = useState<number>(() => obterAnoLetivoVigente());
  const [form, setForm] = useState<GuiaAprendizagemDocumento>(() =>
    criarGuiaInicial({
      anoLetivo: obterAnoLetivoVigente(),
      bimestre: detectarBimestreAtual(obterBimestresPadraoPorAno(obterAnoLetivoVigente())),
      professorNome: '',
      professorEmail: ''
    })
  );
  const [temAlteracoes, setTemAlteracoes] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [secaoTemaAberta, setSecaoTemaAberta] = useState(false);
  const [secaoFechamentoAberta, setSecaoFechamentoAberta] = useState(true);
  const [origemAutoPreencherChave, setOrigemAutoPreencherChave] = useState<string>('');

  const notificar = useCallback((msg: string, tipo: 'success' | 'warning' | 'error' = 'success') => {
    setFeedback({ tipo, msg });
    if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
      (window as any).showToast(msg, tipo);
    }
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.msg === msg ? null : prev));
    }, 5500);
  }, []);

  // Reage imediatamente ao simulador de cargo do Diretor
  useEffect(() => {
    const syncRole = () => {
      const next = lerUsuarioAtual();
      setUsuarioAtual((prev) =>
        prev.nome === next.nome && prev.email === next.email && prev.roleNorm === next.roleNorm
          ? prev
          : next
      );
    };
    window.addEventListener('taborrolechange', syncRole);
    window.addEventListener('clovis_role_changed', syncRole);
    window.addEventListener('storage', syncRole);
    const selDesktop = document.getElementById('simulador-cargo');
    const selMobile = document.getElementById('mobile-simulador-cargo');
    selDesktop?.addEventListener('change', syncRole);
    selMobile?.addEventListener('change', syncRole);
    return () => {
      window.removeEventListener('taborrolechange', syncRole);
      window.removeEventListener('clovis_role_changed', syncRole);
      window.removeEventListener('storage', syncRole);
      selDesktop?.removeEventListener('change', syncRole);
      selMobile?.removeEventListener('change', syncRole);
    };
  }, [lerUsuarioAtual]);

  const podeGerenciarTodos = useMemo(() => {
    return Boolean(contexto?.podeVerTodosProfessores) && isPerfilGestaoDocumentos(usuarioAtual.roleNorm);
  }, [contexto?.podeVerTodosProfessores, usuarioAtual.roleNorm]);

  const anoVigente = Number(contexto?.anoLetivo || anoLetivoSistema) || obterAnoLetivoVigente();
  const bimestres = useMemo(
    () =>
      contexto?.bimestres && contexto.bimestres.length > 0
        ? contexto.bimestres
        : obterBimestresPadraoPorAno(anoVigente),
    [contexto?.bimestres, anoVigente]
  );

  const bimestreAtivoObj = useMemo(
    () => bimestres.find((b) => b.key === form.bimestre) || bimestres[0],
    [bimestres, form.bimestre]
  );

  const professorGradeAtivo: ProfessorGradeContexto | null = useMemo(() => {
    if (!contexto?.professoresGrade?.length) return null;
    if (professorSelecionadoNome) {
      const exato = contexto.professoresGrade.find(
        (p) => normalizarComp(p.nome) === normalizarComp(professorSelecionadoNome)
      );
      if (exato) return exato;
    }
    if (contexto.usuarioAtual?.professorGradeNome) {
      const meu = contexto.professoresGrade.find(
        (p) => normalizarComp(p.nome) === normalizarComp(contexto.usuarioAtual.professorGradeNome)
      );
      if (meu) return meu;
    }
    return contexto.professoresGrade[0] || null;
  }, [contexto, professorSelecionadoNome]);

  const carregarContexto = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const sim = isDiretorReal() ? obterUsuarioSimulado() : null;
      const params = new URLSearchParams();
      if (sim) {
        if (sim.email) params.set('simularEmail', sim.email);
        if (sim.nome) params.set('simularNome', sim.nome);
        if (sim.roleNorm) params.set('simularCargo', sim.roleNorm);
      }
      const querySuffix = params.toString() ? `?${params.toString()}` : '';
      const resp = await fetch(`/api/documentos/contexto${querySuffix}`, {
        method: 'GET',
        headers: getAuthHeaders()
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível carregar o contexto de Documentos.');
      }
      const ctx = data as ContextoDocumentosResponse;
      setContexto(ctx);
      const anoCtx = Number(ctx.anoLetivo) || obterAnoLetivoVigente();
      setAnoLetivoSistema(anoCtx);

      const bimInicial = detectarBimestreAtual(ctx.bimestres || obterBimestresPadraoPorAno(anoCtx));
      const profInicialNome = ctx.usuarioAtual?.professorGradeNome || ctx.usuarioAtual?.nome || '';
      const profObj =
        ctx.professoresGrade.find((p) => normalizarComp(p.nome) === normalizarComp(profInicialNome)) ||
        ctx.professoresGrade[0] ||
        null;

      setProfessorSelecionadoNome(profObj?.nome || profInicialNome);

      // Se já houver guia salvo do próprio professor no ano vigente, abre o mais recente; senão inicia novo preenchido pela 1ª turma da grade
      const meusGuias = (ctx.guiasSalvos || []).filter(
        (g) =>
          (Number(g.anoLetivo) || anoCtx) === anoCtx &&
          ((ctx.usuarioAtual?.email &&
            String(g.professorEmail || '').toLowerCase() === ctx.usuarioAtual.email.toLowerCase()) ||
            (profObj?.nome && normalizarComp(g.professorNome) === normalizarComp(profObj.nome)))
      );

      if (meusGuias.length > 0) {
        const doc = meusGuias[0];
        setForm({
          ...criarGuiaInicial({
            anoLetivo: doc.anoLetivo || anoCtx,
            bimestre: doc.bimestre || bimInicial,
            professorNome: doc.professorNome,
            professorEmail: doc.professorEmail
          }),
          ...doc
        });
        // Sincroniza grade semanal com as turmas do documento carregado
        if (profObj && doc.turmasChaves?.length) {
          const combKeys: string[] = [];
          const gradeBase = criarAulasPorDiaVazio();
          const firstMatch = profObj.turmasDisciplinas.find(
            (td) =>
              doc.turmasChaves.includes(td.turmaChave) &&
              normalizarComp(td.disciplina) === normalizarComp(doc.componenteCurricular)
          );
          if (firstMatch) {
            combKeys.push(`${firstMatch.turmaChave}__${firstMatch.disciplina}`);
            DIAS_ORDEM.forEach((d) => {
              gradeBase[d] = firstMatch.aulasPorDia[d] || 0;
            });
          }
          setCombinacoesSelecionadas(combKeys);
          setAulasPorDiaEditavel(gradeBase);
        }
        setTemAlteracoes(false);
      } else {
        const primeiraComb = profObj?.turmasDisciplinas?.[0];
        const validadorPadrao = ctx.validadores?.[0]?.nome || '';
        setForm(
          criarGuiaInicial({
            anoLetivo: anoCtx,
            bimestre: bimInicial,
            professorNome: profObj?.nome || profInicialNome,
            professorEmail: profObj?.email || ctx.usuarioAtual?.email || '',
            componenteCurricular: primeiraComb?.disciplina || '',
            ensino: primeiraComb?.ensino || 'Ensino Médio',
            series: primeiraComb?.turmaExibicao || '',
            turmasChaves: primeiraComb ? [primeiraComb.turmaChave] : [],
            validadorPadrao
          })
        );
        if (primeiraComb) {
          setCombinacoesSelecionadas([`${primeiraComb.turmaChave}__${primeiraComb.disciplina}`]);
          setAulasPorDiaEditavel({ ...primeiraComb.aulasPorDia });
        }
        setTemAlteracoes(false);
      }
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar o módulo Guia de Aprendizagem.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarContexto();
    const onSimChanged = () => {
      carregarContexto();
    };
    const onAnoChanged = () => {
      setAnoLetivoSistema(obterAnoLetivoVigente());
      carregarContexto();
    };
    window.addEventListener('clovis_simulated_user_changed', onSimChanged);
    window.addEventListener('clovis_ano_letivo_changed', onAnoChanged);
    return () => {
      window.removeEventListener('clovis_simulated_user_changed', onSimChanged);
      window.removeEventListener('clovis_ano_letivo_changed', onAnoChanged);
    };
  }, [carregarContexto]);

  // Seleciona combinação Turma + Disciplina da grade do professor (suporta multi-turma da mesma disciplina!)
  const handleToggleCombinacaoGrade = (item: TurmaDisciplinaProfessor, multi = false) => {
    const key = `${item.turmaChave}__${item.disciplina}`;
    const listaProf = professorGradeAtivo?.turmasDisciplinas || [];

    let novasChaves: string[];
    if (multi && combinacoesSelecionadas.length > 0) {
      const primeiraExistente = listaProf.find(
        (td) => `${td.turmaChave}__${td.disciplina}` === combinacoesSelecionadas[0]
      );
      const mesmaDisciplina =
        primeiraExistente && normalizarComp(primeiraExistente.disciplina) === normalizarComp(item.disciplina);
      if (mesmaDisciplina) {
        novasChaves = combinacoesSelecionadas.includes(key)
          ? combinacoesSelecionadas.filter((k) => k !== key)
          : [...combinacoesSelecionadas, key];
        if (novasChaves.length === 0) novasChaves = [key];
      } else {
        novasChaves = [key];
      }
    } else {
      novasChaves = [key];
    }

    setCombinacoesSelecionadas(novasChaves);

    const selecionados = listaProf.filter((td) => novasChaves.includes(`${td.turmaChave}__${td.disciplina}`));
    const principal = selecionados[0] || item;
    const seriesUnidas = Array.from(new Set(selecionados.map((s) => s.turmaExibicao))).join(', ');
    const turmasChaves = Array.from(new Set(selecionados.map((s) => s.turmaChave)));
    const profNomeAlvo = professorGradeAtivo?.nome || form.professorNome;
    const profEmailAlvo = professorGradeAtivo?.email || form.professorEmail;
    const anoAlvo = Number(form.anoLetivo || anoVigente) || anoVigente;

    // Verifica se já existe um Guia salvo exatamente para esta combinação (professor + disciplina + turma + bimestre)
    const turmasNormAlvo = extrairChavesTurmasNormalizadas(seriesUnidas, turmasChaves).join('|');
    const guiaJaSalvoParaTurma = (contexto?.guiasSalvos || []).find((g) => {
      const mesmoAno = (Number(g.anoLetivo) || anoVigente) === anoAlvo;
      const mesmoBim = g.bimestre === form.bimestre;
      const mesmaDisc = normalizarComp(g.componenteCurricular) === normalizarComp(principal.disciplina);
      const mesmoProf =
        (profEmailAlvo && String(g.professorEmail || '').toLowerCase() === profEmailAlvo.toLowerCase()) ||
        normalizarComp(g.professorNome) === normalizarComp(profNomeAlvo);
      const turmasDocNorm = extrairChavesTurmasNormalizadas(g.series, g.turmasChaves).join('|');
      const mesmaTurma =
        (turmasNormAlvo && turmasDocNorm === turmasNormAlvo) ||
        normalizarComp(g.series) === normalizarComp(seriesUnidas);
      return mesmoAno && mesmoBim && mesmaDisc && mesmoProf && mesmaTurma;
    });

    setAulasPorDiaEditavel({ ...principal.aulasPorDia });

    if (guiaJaSalvoParaTurma) {
      setForm({
        ...criarGuiaInicial({
          anoLetivo: guiaJaSalvoParaTurma.anoLetivo || anoAlvo,
          bimestre: guiaJaSalvoParaTurma.bimestre,
          professorNome: guiaJaSalvoParaTurma.professorNome,
          professorEmail: guiaJaSalvoParaTurma.professorEmail
        }),
        ...guiaJaSalvoParaTurma
      });
      setTemAlteracoes(false);
      setResumoGeracao(null);
      setConfirmandoExclusao(false);
      return;
    }

    // Se estava visualizando um guia salvo de OUTRA turma, abre um novo rascunho limpo para a nova turma
    // (evitando sobrescrever a primeira turma e deixando pronto para o Auto Preencher em 1 clique!)
    const trocandoDeOutroGuiaSalvo = Boolean(form.chaveDocumento);

    setForm((prev) => {
      if (trocandoDeOutroGuiaSalvo) {
        return criarGuiaInicial({
          anoLetivo: anoAlvo,
          bimestre: prev.bimestre,
          professorNome: profNomeAlvo,
          professorEmail: profEmailAlvo,
          componenteCurricular: principal.disciplina,
          ensino: principal.ensino,
          series: seriesUnidas,
          turmasChaves,
          validadorPadrao: prev.validadoPor || contexto?.validadores?.[0]?.nome || ''
        });
      }
      return {
        ...prev,
        chaveDocumento: '',
        professorNome: profNomeAlvo,
        professorEmail: profEmailAlvo,
        componenteCurricular: principal.disciplina,
        ensino: principal.ensino,
        series: seriesUnidas,
        turmasChaves
      };
    });
    setTemAlteracoes(!trocandoDeOutroGuiaSalvo);
    setResumoGeracao(null);
    setConfirmandoExclusao(false);
  };

  const handleTrocarProfessor = (novoNome: string) => {
    setProfessorSelecionadoNome(novoNome);
    const profObj = contexto?.professoresGrade.find((p) => normalizarComp(p.nome) === normalizarComp(novoNome));
    const primeiraComb = profObj?.turmasDisciplinas?.[0];
    setForm((prev) => ({
      ...prev,
      chaveDocumento: '',
      professorNome: profObj?.nome || novoNome,
      professorEmail: profObj?.email || '',
      componenteCurricular: primeiraComb?.disciplina || prev.componenteCurricular,
      ensino: primeiraComb?.ensino || prev.ensino,
      series: primeiraComb?.turmaExibicao || '',
      turmasChaves: primeiraComb ? [primeiraComb.turmaChave] : []
    }));
    if (primeiraComb) {
      setCombinacoesSelecionadas([`${primeiraComb.turmaChave}__${primeiraComb.disciplina}`]);
      setAulasPorDiaEditavel({ ...primeiraComb.aulasPorDia });
    } else {
      setCombinacoesSelecionadas([]);
      setAulasPorDiaEditavel(criarAulasPorDiaVazio());
    }
    setTemAlteracoes(true);
    setResumoGeracao(null);
  };

  const handleGerarDatasDoHorarioECalendario = () => {
    const totalSemana = DIAS_ORDEM.reduce((acc, d) => acc + Number(aulasPorDiaEditavel[d] || 0), 0);
    if (totalSemana <= 0) {
      notificar(
        'Selecione uma turma na grade do professor ou informe quantas aulas por semana (Seg–Sex) há nesta disciplina.',
        'warning'
      );
      return;
    }

    const resultado = gerarCronogramaAulasBimestre({
      bimestre: bimestreAtivoObj,
      aulasPorDia: aulasPorDiaEditavel,
      eventosAgenda: contexto?.eventosCalendario || [],
      incluirMarcosCalendario: true
    });

    if (resultado.linhas.length === 0) {
      notificar('Nenhuma data letiva foi encontrada para essa combinação de dias no bimestre.', 'warning');
      return;
    }

    setForm((prev) => {
      const mapaExistente = new Map<string, GuiaAulaLinha>();
      if (manterConteudoAoRegerar && prev.aulas.length > 0) {
        prev.aulas.forEach((l) => {
          if (l.dataIso) mapaExistente.set(l.dataIso, l);
        });
      }

      const linhasMescladas: GuiaAulaLinha[] = resultado.linhas.map((nova) => {
        const antiga = nova.dataIso ? mapaExistente.get(nova.dataIso) : undefined;
        if (!antiga) return nova;
        return {
          ...nova,
          tituloTema: antiga.tituloTema || nova.tituloTema,
          objetosConhecimento: antiga.objetosConhecimento || nova.objetosConhecimento,
          objetivosHabilidades: antiga.objetivosHabilidades || nova.objetivosHabilidades,
          estrategiaDidatica: antiga.estrategiaDidatica || nova.estrategiaDidatica,
          recursosAmbiente: antiga.recursosAmbiente || nova.recursosAmbiente
        };
      });

      return { ...prev, aulas: linhasMescladas };
    });

    setResumoGeracao({
      totalAulas: resultado.totalAulasPrevistas,
      pulados: resultado.diasPuladosFeriado,
      marcos: resultado.marcosIncluidos
    });
    setTemAlteracoes(true);
    notificar(
      `Cronograma gerado: ${resultado.linhas.length} datas (${resultado.totalAulasPrevistas} aulas) no ${bimestreAtivoObj.label}!`,
      'success'
    );
  };

  const handleNovoGuia = () => {
    const profObj = professorGradeAtivo;
    const primeiraComb = profObj?.turmasDisciplinas?.[0];
    setForm(
      criarGuiaInicial({
        anoLetivo: anoVigente,
        bimestre: form.bimestre,
        professorNome: profObj?.nome || usuarioAtual.nome,
        professorEmail: profObj?.email || usuarioAtual.email,
        componenteCurricular: primeiraComb?.disciplina || '',
        ensino: primeiraComb?.ensino || 'Ensino Médio',
        series: primeiraComb?.turmaExibicao || '',
        turmasChaves: primeiraComb ? [primeiraComb.turmaChave] : [],
        validadorPadrao: contexto?.validadores?.[0]?.nome || ''
      })
    );
    if (primeiraComb) {
      setCombinacoesSelecionadas([`${primeiraComb.turmaChave}__${primeiraComb.disciplina}`]);
      setAulasPorDiaEditavel({ ...primeiraComb.aulasPorDia });
    }
    setResumoGeracao(null);
    setConfirmandoExclusao(false);
    setTemAlteracoes(false);
  };

  const handleSelecionarGuiaSalvo = (doc: GuiaAprendizagemDocumento) => {
    setForm({
      ...criarGuiaInicial({
        bimestre: doc.bimestre,
        professorNome: doc.professorNome,
        professorEmail: doc.professorEmail
      }),
      ...doc
    });
    setProfessorSelecionadoNome(doc.professorNome || '');
    const profObj = contexto?.professoresGrade.find(
      (p) => normalizarComp(p.nome) === normalizarComp(doc.professorNome)
    );
    if (profObj && doc.turmasChaves?.length) {
      const combMatch = profObj.turmasDisciplinas.filter(
        (td) =>
          doc.turmasChaves.includes(td.turmaChave) &&
          normalizarComp(td.disciplina) === normalizarComp(doc.componenteCurricular)
      );
      if (combMatch.length > 0) {
        setCombinacoesSelecionadas(combMatch.map((c) => `${c.turmaChave}__${c.disciplina}`));
        setAulasPorDiaEditavel({ ...combMatch[0].aulasPorDia });
      }
    }
    setResumoGeracao(null);
    setConfirmandoExclusao(false);
    setTemAlteracoes(false);
  };

  const handleToggleTemaPcn = (temaId: string) => {
    setForm((prev) => {
      const jaTem = prev.temasTransversaisSelecionados.includes(temaId);
      const novosIds = jaTem
        ? prev.temasTransversaisSelecionados.filter((id) => id !== temaId)
        : [...prev.temasTransversaisSelecionados, temaId];
      return {
        ...prev,
        temasTransversaisSelecionados: novosIds,
        temaTransversalTexto: montarTextoTemasTransversais(novosIds)
      };
    });
    setTemAlteracoes(true);
  };

  const atualizarLinha = (idx: number, campo: keyof GuiaAulaLinha, valor: any) => {
    setForm((prev) => {
      const novas = [...prev.aulas];
      const item = { ...novas[idx], [campo]: valor };
      if (campo === 'dataIso' && typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        item.dataBr = formatarDataCurtaBr(valor);
      }
      novas[idx] = item;
      return { ...prev, aulas: novas };
    });
    setTemAlteracoes(true);
  };

  const adicionarLinha = (tipo: 'aula' | 'evento') => {
    setForm((prev) => {
      const nova: GuiaAulaLinha = {
        id: `${tipo}_${Date.now()}_${prev.aulas.length}`,
        tipo,
        aulaLabel: tipo === 'evento' ? '' : `Aula ${prev.aulas.length + 1}`,
        tituloTema: '',
        dataIso: '',
        dataBr: '',
        objetosConhecimento: tipo === 'evento' ? 'Atividade do Calendário Escolar' : '',
        objetivosHabilidades: '',
        estrategiaDidatica: '',
        recursosAmbiente: ''
      };
      return { ...prev, aulas: [...prev.aulas, nova] };
    });
    setTemAlteracoes(true);
  };

  const removerLinha = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      aulas: prev.aulas.filter((_, i) => i !== idx)
    }));
    setTemAlteracoes(true);
  };

  const moverLinha = (idx: number, direcao: -1 | 1) => {
    setForm((prev) => {
      const destino = idx + direcao;
      if (destino < 0 || destino >= prev.aulas.length) return prev;
      const novas = [...prev.aulas];
      const [item] = novas.splice(idx, 1);
      novas.splice(destino, 0, item);
      return { ...prev, aulas: novas };
    });
    setTemAlteracoes(true);
  };

  const salvarGuia = async (exportarDepois = false) => {
    if (isSomenteLeitura) {
      notificar('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
      return;
    }
    if (!form.professorNome.trim() || !form.componenteCurricular.trim() || !form.series.trim()) {
      notificar('Preencha Professor, Componente Curricular e Séries/Turma antes de salvar.', 'warning');
      return;
    }
    setSalvando(true);
    try {
      // Remove qualquer campo id/_id antes do envio ao servidor
      const { ...payloadLimpo } = form as any;
      delete payloadLimpo.id;
      delete payloadLimpo._id;

      const resp = await fetch('/api/documentos/guia-aprendizagem', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payloadLimpo)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao salvar Guia de Aprendizagem.');

      const salvo: GuiaAprendizagemDocumento = data.documento || form;
      setForm(salvo);
      setTemAlteracoes(false);
      setContexto((prev) => {
        if (!prev) return prev;
        const semAntigo = prev.guiasSalvos.filter((g) => g.chaveDocumento !== salvo.chaveDocumento);
        return { ...prev, guiasSalvos: [salvo, ...semAntigo] };
      });
      notificar(
        `Guia de Aprendizagem (${salvo.componenteCurricular} · ${salvo.series} · ${salvo.bimestre}) salvo com sucesso!`,
        'success'
      );

      if (exportarDepois) {
        setExportandoPdf(true);
        try {
          await exportarGuiaAprendizagemPDF(salvo);
          notificar('PDF oficial do Guia de Aprendizagem gerado com sucesso!', 'success');
        } finally {
          setExportandoPdf(false);
        }
      }
    } catch (e: any) {
      notificar(e?.message || 'Não foi possível salvar o Guia de Aprendizagem.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  const handleExportarPdfApenas = async () => {
    if (!form.professorNome.trim() || !form.componenteCurricular.trim()) {
      notificar('Informe pelo menos Professor e Componente Curricular para gerar o PDF.', 'warning');
      return;
    }
    setExportandoPdf(true);
    try {
      await exportarGuiaAprendizagemPDF(form);
      notificar('PDF oficial em paisagem gerado com sucesso!', 'success');
    } catch (e: any) {
      notificar(e?.message || 'Erro ao gerar PDF do Guia.', 'error');
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleExcluirGuia = async () => {
    if (isSomenteLeitura) {
      notificar('Perfil Supervisor de Ensino: modo somente leitura.', 'warning');
      setConfirmandoExclusao(false);
      return;
    }
    if (!form.chaveDocumento) return;
    setSalvando(true);
    try {
      const resp = await fetch(`/api/documentos/guia-aprendizagem/${encodeURIComponent(form.chaveDocumento)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir Guia.');
      setContexto((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          guiasSalvos: prev.guiasSalvos.filter((g) => g.chaveDocumento !== form.chaveDocumento)
        };
      });
      notificar('Guia de Aprendizagem excluído com sucesso.', 'success');
      handleNovoGuia();
    } catch (e: any) {
      notificar(e?.message || 'Não foi possível excluir o Guia.', 'error');
    } finally {
      setSalvando(false);
      setConfirmandoExclusao(false);
    }
  };

  // Filtra guias salvos respeitando perfil (professor vê só os seus; gestão vê todos)
  const guiasVisiveis = useMemo(() => {
    const lista = contexto?.guiasSalvos || [];
    const termo = normalizarComp(buscaGuias);
    return lista.filter((g) => {
      if (!podeGerenciarTodos) {
        const ehMeu =
          (usuarioAtual.email && String(g.professorEmail || '').toLowerCase() === usuarioAtual.email) ||
          (usuarioAtual.email && String(g.createdByEmail || '').toLowerCase() === usuarioAtual.email) ||
          (usuarioAtual.nome && normalizarComp(g.professorNome) === normalizarComp(usuarioAtual.nome)) ||
          (professorGradeAtivo?.nome && normalizarComp(g.professorNome) === normalizarComp(professorGradeAtivo.nome));
        if (!ehMeu) return false;
      }
      if (bimestreFiltro !== 'TODOS' && g.bimestre !== bimestreFiltro) return false;
      if (termo) {
        const alvo = normalizarComp(`${g.professorNome} ${g.componenteCurricular} ${g.series} ${g.bimestre}`);
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
  }, [contexto?.guiasSalvos, podeGerenciarTodos, usuarioAtual, professorGradeAtivo, bimestreFiltro, buscaGuias]);

  const validadoresUnicos = useMemo(() => {
    return Array.from(new Set((contexto?.validadores || []).map((v) => v.nome).filter(Boolean)));
  }, [contexto?.validadores]);

  const professoresListaSelect = useMemo(() => {
    const lista = contexto?.professoresGrade || [];
    const seen = new Set<string>();
    return lista.filter((p) => {
      const k = normalizarComp(p.nome);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [contexto?.professoresGrade]);

  const totalAulasSemanaAtual = DIAS_ORDEM.reduce((acc, d) => acc + Number(aulasPorDiaEditavel[d] || 0), 0);

  // Detecta guias já preenchidos pelo mesmo professor, na mesma disciplina, mesmo ano/série e mesmo bimestre,
  // porém de OUTRA turma (ex.: já preencheu 6º A e agora está em 6º B).
  const guiasOrigemAutoPreencher = useMemo(() => {
    const lista = contexto?.guiasSalvos || [];
    const discAtual = normalizarComp(form.componenteCurricular);
    const seriesAtual = normalizarComp(form.series);
    if (!discAtual || !seriesAtual) return [];

    const anoSerieAtual = extrairAssinaturaAnoSerie(form.series, form.turmasChaves, form.ensino);
    if (anoSerieAtual.endsWith('_OUTRO')) return [];

    const turmasAtuaisKey = extrairChavesTurmasNormalizadas(form.series, form.turmasChaves).join('|');
    const anoAlvo = Number(form.anoLetivo || anoVigente) || anoVigente;
    const profNomeAtual = normalizarComp(form.professorNome || professorGradeAtivo?.nome || '');
    const profEmailAtual = String(form.professorEmail || professorGradeAtivo?.email || '').trim().toLowerCase();

    const candidatos = lista.filter((g) => {
      if (!g || !g.chaveDocumento) return false;
      if (form.chaveDocumento && g.chaveDocumento === form.chaveDocumento) return false;
      if ((Number(g.anoLetivo) || anoVigente) !== anoAlvo) return false;
      if (g.bimestre !== form.bimestre) return false;
      if (normalizarComp(g.componenteCurricular) !== discAtual) return false;

      const mesmoProf =
        (profEmailAtual && String(g.professorEmail || '').trim().toLowerCase() === profEmailAtual) ||
        (profNomeAtual && normalizarComp(g.professorNome) === profNomeAtual);
      if (!mesmoProf) return false;

      const anoSerieGuia = extrairAssinaturaAnoSerie(g.series, g.turmasChaves, g.ensino);
      if (anoSerieGuia !== anoSerieAtual) return false;

      const turmasGuiaKey = extrairChavesTurmasNormalizadas(g.series, g.turmasChaves).join('|');
      if (turmasAtuaisKey && turmasGuiaKey && turmasGuiaKey === turmasAtuaisKey) return false;
      if (normalizarComp(g.series) === seriesAtual) return false;

      return guiaTemConteudoPreenchido(g);
    });

    // Ordena pela primeira turma preenchida (ordem alfabética da turma, ex.: 6º A antes de 6º B, priorizando quem tem mais aulas preenchidas)
    return candidatos.sort((a, b) => {
      const aAulas = (a.aulas || []).filter((l) => l.tipo === 'aula' && (l.tituloTema || l.objetosConhecimento)).length;
      const bAulas = (b.aulas || []).filter((l) => l.tipo === 'aula' && (l.tituloTema || l.objetosConhecimento)).length;
      if ((aAulas > 0) !== (bAulas > 0)) return bAulas - aAulas;
      return String(a.series || '').localeCompare(String(b.series || ''), 'pt-BR');
    });
  }, [
    contexto?.guiasSalvos,
    form.chaveDocumento,
    form.componenteCurricular,
    form.series,
    form.turmasChaves,
    form.ensino,
    form.bimestre,
    form.anoLetivo,
    form.professorNome,
    form.professorEmail,
    professorGradeAtivo,
    anoVigente
  ]);

  const guiaOrigemSelecionada: GuiaAprendizagemDocumento | null = useMemo(() => {
    if (guiasOrigemAutoPreencher.length === 0) return null;
    if (origemAutoPreencherChave) {
      const match = guiasOrigemAutoPreencher.find((g) => g.chaveDocumento === origemAutoPreencherChave);
      if (match) return match;
    }
    return guiasOrigemAutoPreencher[0];
  }, [guiasOrigemAutoPreencher, origemAutoPreencherChave]);

  const handleAutoPreencherDaTurmaCompativel = () => {
    if (!guiaOrigemSelecionada || isSomenteLeitura) return;

    const origem = guiaOrigemSelecionada;
    const aulasOrigem = (origem.aulas || []).filter((l) => l.tipo === 'aula');
    const totalSemanaAtual = DIAS_ORDEM.reduce((acc, d) => acc + Number(aulasPorDiaEditavel[d] || 0), 0);

    // 1. Garante as datas corretas da turma ATUAL (respeitando o horário semanal desta turma)
    let linhasBaseDestino: GuiaAulaLinha[] = [];
    let usouDatasDoHorarioAtual = false;

    if (form.aulas.length > 0) {
      linhasBaseDestino = form.aulas.map((l) => ({ ...l }));
      usouDatasDoHorarioAtual = true;
    } else if (totalSemanaAtual > 0) {
      const crono = gerarCronogramaAulasBimestre({
        bimestre: bimestreAtivoObj,
        aulasPorDia: aulasPorDiaEditavel,
        eventosAgenda: contexto?.eventosCalendario || [],
        incluirMarcosCalendario: true
      });
      if (crono.linhas.length > 0) {
        linhasBaseDestino = crono.linhas;
        usouDatasDoHorarioAtual = true;
        setResumoGeracao({
          totalAulas: crono.totalAulasPrevistas,
          pulados: crono.diasPuladosFeriado,
          marcos: crono.marcosIncluidos
        });
      }
    }

    let novasAulas: GuiaAulaLinha[] = [];
    let qtdAulasCopiadas = 0;

    if (usouDatasDoHorarioAtual && linhasBaseDestino.length > 0) {
      let idxAulaOrigem = 0;
      novasAulas = linhasBaseDestino.map((linhaDest, idx) => {
        if (linhaDest.tipo !== 'aula') return linhaDest;
        const src = aulasOrigem[idxAulaOrigem];
        idxAulaOrigem += 1;
        if (!src) return linhaDest;
        qtdAulasCopiadas += 1;
        return {
          ...linhaDest,
          id: `aula_copy_${Date.now()}_${idx}`,
          tituloTema: src.tituloTema || '',
          objetosConhecimento: src.objetosConhecimento || '',
          objetivosHabilidades: src.objetivosHabilidades || '',
          estrategiaDidatica: src.estrategiaDidatica || '',
          recursosAmbiente: src.recursosAmbiente || ''
        };
      });

      // Se a turma de origem tinha mais aulas com texto preenchido do que a grade gerada da turma atual,
      // anexa as aulas excedentes ao final (sem data fixa) para não perder nenhum conteúdo pedagógico
      while (idxAulaOrigem < aulasOrigem.length) {
        const extra = aulasOrigem[idxAulaOrigem];
        idxAulaOrigem += 1;
        const temTexto = Boolean(
          (extra.tituloTema || '').trim() ||
            (extra.objetosConhecimento || '').trim() ||
            (extra.objetivosHabilidades || '').trim() ||
            (extra.estrategiaDidatica || '').trim() ||
            (extra.recursosAmbiente || '').trim()
        );
        if (temTexto) {
          qtdAulasCopiadas += 1;
          novasAulas.push({
            ...extra,
            id: `aula_extra_${Date.now()}_${idxAulaOrigem}`,
            dataIso: '',
            dataBr: '',
            diaSemanaLabel: ''
          });
        }
      }
    } else {
      // Sem horário semanal mapeado: clona as linhas da turma de origem mantendo todo o conteúdo
      novasAulas = (origem.aulas || []).map((l, idx) => ({
        ...l,
        id: `${l.tipo}_copy_${Date.now()}_${idx}`
      }));
      qtdAulasCopiadas = aulasOrigem.length;
    }

    setForm((prev) => ({
      ...prev,
      temaTransversalIntro: origem.temaTransversalIntro || prev.temaTransversalIntro,
      temasTransversaisSelecionados: Array.isArray(origem.temasTransversaisSelecionados)
        ? [...origem.temasTransversaisSelecionados]
        : prev.temasTransversaisSelecionados,
      temaTransversalTexto: origem.temaTransversalTexto || prev.temaTransversalTexto,
      atividadesAdaptadas: origem.atividadesAdaptadas || prev.atividadesAdaptadas,
      aulas: novasAulas,
      valoresTrabalhados: origem.valoresTrabalhados || prev.valoresTrabalhados,
      premissas: origem.premissas || prev.premissas,
      criteriosAvaliacao: origem.criteriosAvaliacao || prev.criteriosAvaliacao,
      referenciasProfessor: origem.referenciasProfessor || prev.referenciasProfessor,
      referenciasEstudante: origem.referenciasEstudante || prev.referenciasEstudante,
      validadoPor: origem.validadoPor || prev.validadoPor
    }));
    setTemAlteracoes(true);
    notificar(
      usouDatasDoHorarioAtual
        ? `Dados copiados de ${origem.series} para ${form.series} (${qtdAulasCopiadas} aulas adaptadas às datas desta turma). Revise e clique em Salvar Guia!`
        : `Dados copiados de ${origem.series} para ${form.series} (${qtdAulasCopiadas} aulas). Revise as datas e clique em Salvar Guia!`,
      'success'
    );
  };

  if (carregando) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
        <p className="text-sm font-semibold">Carregando horário docente e calendário escolar {anoVigente}...</p>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <p className="text-sm font-bold text-rose-800">{erro}</p>
        <button
          type="button"
          onClick={carregarContexto}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Feedback inline discreto */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            feedback.tipo === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.tipo === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.msg}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* COLUNA ESQUERDA: Guias Salvos + Atalho Novo */}
        <aside className="xl:col-span-3 bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Guias Salvos</h3>
              <p className="text-[11px] text-slate-500">
                {guiasVisiveis.length} documento{guiasVisiveis.length === 1 ? '' : 's'}
                {podeGerenciarTodos ? ' · Visão Gestão' : ' · Seus Guias'}
              </p>
            </div>
            {!isSomenteLeitura && (
              <button
                type="button"
                onClick={handleNovoGuia}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Novo
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaGuias}
              onChange={(e) => setBuscaGuias(e.target.value)}
              placeholder="Buscar disciplina, turma, docente..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
            />
          </div>

          <div className="flex items-center gap-1 border-b border-slate-100 pb-2.5 overflow-x-auto">
            {(['TODOS', '1B', '2B', '3B', '4B'] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBimestreFiltro(b)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer shrink-0 ${
                  bimestreFiltro === b
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {b === 'TODOS' ? 'Todos' : `${b.charAt(0)}º Bim`}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
            {guiasVisiveis.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-slate-500">
                Nenhum Guia salvo neste filtro. Preencha ao lado e clique em <strong>Salvar Guia</strong>.
              </div>
            ) : (
              guiasVisiveis.map((doc) => {
                const ativo = form.chaveDocumento && form.chaveDocumento === doc.chaveDocumento;
                return (
                  <div
                    key={doc.chaveDocumento}
                    className={`p-3 rounded-xl border transition ${
                      ativo
                        ? 'bg-blue-50/70 border-blue-300'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelecionarGuiaSalvo(doc)}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 truncate">
                          {doc.componenteCurricular || 'Sem disciplina'}
                        </span>
                        <span className="text-[11px] font-bold text-blue-900 tabular-nums shrink-0">
                          {doc.bimestre.charAt(0)}º BIM
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-600 mt-0.5 truncate">
                        {doc.series} · {doc.ensino}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{doc.professorNome}</p>
                      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-slate-100 text-[10px] text-slate-500 tabular-nums">
                        <span>{doc.aulas?.length || 0} datas no plano</span>
                        <span>{doc.validadoPor ? 'Validado' : 'Em edição'}</span>
                      </div>
                    </button>
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => exportarGuiaAprendizagemPDF(doc)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-800 hover:text-blue-950 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" /> Baixar PDF
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* COLUNA PRINCIPAL: Editor do Guia de Aprendizagem */}
        <section className="xl:col-span-9 space-y-5">
          {/* Barra superior de ações */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
                <span>EE Prof. Clóvis de Lucca</span>
                <span>·</span>
                <span>Modelo Oficial PEI {form.anoLetivo || anoVigente}</span>
                {temAlteracoes && (
                  <>
                    <span>·</span>
                    <span className="text-amber-700 font-bold">Alterações não salvas</span>
                  </>
                )}
              </div>
              <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                Guia de Aprendizagem — {bimestreAtivoObj.label} {form.anoLetivo || anoVigente}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isSomenteLeitura && form.chaveDocumento && !confirmandoExclusao && (
                <button
                  type="button"
                  onClick={() => setConfirmandoExclusao(true)}
                  disabled={salvando}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-50 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Excluir
                </button>
              )}
              {!isSomenteLeitura && confirmandoExclusao && (
                <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                  <span className="text-[11px] font-bold text-rose-800">Confirmar exclusão?</span>
                  <button
                    type="button"
                    onClick={handleExcluirGuia}
                    className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 cursor-pointer"
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmandoExclusao(false)}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleExportarPdfApenas}
                disabled={exportandoPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 transition cursor-pointer disabled:opacity-60"
              >
                {exportandoPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                PDF (Paisagem)
              </button>

              {!isSomenteLeitura && (
                <>
                  <button
                    type="button"
                    onClick={() => salvarGuia(false)}
                    disabled={salvando}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition cursor-pointer disabled:opacity-60"
                  >
                    {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Salvar Guia
                  </button>

                  <button
                    type="button"
                    onClick={() => salvarGuia(true)}
                    disabled={salvando || exportandoPdf}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800 transition cursor-pointer disabled:opacity-60"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Salvar e Exportar PDF
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Bloco 1: Professor + Grade Horária Real + Seleção de Bimestre 2026 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-5">
            {/* Identificação & Bimestre */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Professor(a) <span className="text-rose-600">*</span>
                </label>
                {podeGerenciarTodos && professoresListaSelect.length > 0 ? (
                  <select
                    value={professorSelecionadoNome}
                    onChange={(e) => handleTrocarProfessor(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                  >
                    {professoresListaSelect.map((p) => (
                      <option key={`prof-opt-${p.nome}`} value={p.nome}>
                        {p.nome} ({p.turmasDisciplinas.length} turma{p.turmasDisciplinas.length === 1 ? '' : 's'})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={form.professorNome}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, professorNome: e.target.value }));
                      setTemAlteracoes(true);
                    }}
                    placeholder="Nome completo do(a) professor(a)"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                  />
                )}
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Componente Curricular <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.componenteCurricular}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, componenteCurricular: e.target.value }));
                    setTemAlteracoes(true);
                  }}
                  placeholder="Ex.: Geografia"
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Ensino</label>
                <select
                  value={form.ensino}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, ensino: e.target.value }));
                    setTemAlteracoes(true);
                  }}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                >
                  <option value="Ensino Médio">Ensino Médio</option>
                  <option value="Ensino Fundamental">Ensino Fundamental</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Séries / Turma <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.series}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, series: e.target.value }));
                    setTemAlteracoes(true);
                  }}
                  placeholder="Ex.: 1ª A"
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                />
              </div>
            </div>

            {/* Seletor de Bimestre com datas reais SEDUC-SP */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-800" />
                  Bimestre do Calendário Escolar {anoVigente} (SEDUC-SP)
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {contexto?.eventosCalendario?.length || 0} eventos sincronizados do Calendário PEI
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {bimestres.map((b) => {
                  const ativo = form.bimestre === b.key;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => {
                        const novoBim = b.key;
                        const anoAlvo = Number(form.anoLetivo || anoVigente) || anoVigente;
                        const turmasNormAtual = extrairChavesTurmasNormalizadas(form.series, form.turmasChaves).join('|');
                        const guiaExistenteBim = (contexto?.guiasSalvos || []).find((g) => {
                          const mesmoAno = (Number(g.anoLetivo) || anoVigente) === anoAlvo;
                          const mesmoBim = g.bimestre === novoBim;
                          const mesmaDisc = normalizarComp(g.componenteCurricular) === normalizarComp(form.componenteCurricular);
                          const mesmoProf =
                            (form.professorEmail && String(g.professorEmail || '').toLowerCase() === form.professorEmail.toLowerCase()) ||
                            normalizarComp(g.professorNome) === normalizarComp(form.professorNome);
                          const turmasDocNorm = extrairChavesTurmasNormalizadas(g.series, g.turmasChaves).join('|');
                          const mesmaTurma =
                            (turmasNormAtual && turmasDocNorm === turmasNormAtual) ||
                            normalizarComp(g.series) === normalizarComp(form.series);
                          return mesmoAno && mesmoBim && mesmaDisc && mesmoProf && mesmaTurma;
                        });
                        if (guiaExistenteBim) {
                          setForm({
                            ...criarGuiaInicial({
                              anoLetivo: guiaExistenteBim.anoLetivo || anoAlvo,
                              bimestre: novoBim,
                              professorNome: guiaExistenteBim.professorNome,
                              professorEmail: guiaExistenteBim.professorEmail
                            }),
                            ...guiaExistenteBim
                          });
                          setTemAlteracoes(false);
                        } else {
                          setForm((prev) => ({
                            ...prev,
                            chaveDocumento: prev.bimestre !== novoBim ? '' : prev.chaveDocumento,
                            bimestre: novoBim
                          }));
                          setTemAlteracoes(true);
                        }
                        setResumoGeracao(null);
                        setConfirmandoExclusao(false);
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        ativo
                          ? 'bg-blue-900 border-blue-900 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{b.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 tabular-nums ${
                          ativo ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {formatarDataCurtaBr(b.inicio)} a {formatarDataCurtaBr(b.fim)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grade de Aulas do Professor puxada do Horário Real */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-800" />
                    Aulas encontradas no Horário de {professorGradeAtivo?.nome || form.professorNome || 'Professor'}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Clique em uma turma para preencher automaticamente disciplina, série e dias da semana (segure Ctrl/Cmd para agrupar turmas da mesma disciplina).
                  </p>
                </div>
              </div>

              {professorGradeAtivo && professorGradeAtivo.turmasDisciplinas.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {professorGradeAtivo.turmasDisciplinas.map((td) => {
                    const key = `${td.turmaChave}__${td.disciplina}`;
                    const selecionado = combinacoesSelecionadas.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={(e) => handleToggleCombinacaoGrade(td, e.ctrlKey || e.metaKey)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          selecionado
                            ? 'bg-blue-50 border-blue-600 text-blue-950'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold">
                            {td.turmaExibicao} · {td.disciplina}
                          </span>
                          {selecionado && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {resumirGradeSemanal(td.aulasPorDia)} · {td.totalAulasSemana} aula
                          {td.totalAulasSemana === 1 ? '' : 's'}/sem
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  Nenhuma aula vinculada automaticamente no Horário para este nome. Ajuste abaixo os dias da semana em que leciona esta turma e gere as datas normalmente.
                </div>
              )}

              {/* Atalho inteligente: Auto preencher a partir da 1ª turma preenchida da mesma disciplina e ano */}
              {!isSomenteLeitura && guiaOrigemSelecionada && (
                <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Reaproveitar planejamento de outra turma do mesmo ano ({guiaOrigemSelecionada.componenteCurricular})
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Você já preencheu <strong>{guiaOrigemSelecionada.series}</strong> no {bimestreAtivoObj.label}. Ao auto preencher, todo o conteúdo pedagógico será copiado e adaptado automaticamente às datas de <strong>{form.series}</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {guiasOrigemAutoPreencher.length > 1 && (
                      <select
                        value={guiaOrigemSelecionada.chaveDocumento}
                        onChange={(e) => setOrigemAutoPreencherChave(e.target.value)}
                        aria-label="Escolher turma de origem"
                        className="px-2.5 py-2 text-xs font-semibold bg-white border border-blue-200 rounded-lg text-slate-800 outline-none focus:border-blue-500"
                      >
                        {guiasOrigemAutoPreencher.map((g) => (
                          <option key={g.chaveDocumento} value={g.chaveDocumento}>
                            Copiar de {g.series}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={handleAutoPreencherDaTurmaCompativel}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Auto preencher de {guiaOrigemSelecionada.series}
                    </button>
                  </div>
                </div>
              )}

              {/* Ajuste fino dos dias da semana + Botão Mágico de Gerar Datas */}
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold text-slate-700">
                    Aulas por dia da semana (usado no cruzamento com o Calendário {bimestreAtivoObj.labelCurto}):
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {DIAS_ORDEM.map((dia) => (
                      <label
                        key={dia}
                        className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700"
                      >
                        <span>{DIAS_SEMANA_CURTOS[dia]}</span>
                        <input
                          type="number"
                          min={0}
                          max={9}
                          value={aulasPorDiaEditavel[dia]}
                          onChange={(e) => {
                            const n = Math.max(0, Math.min(9, parseInt(e.target.value || '0', 10) || 0));
                            setAulasPorDiaEditavel((prev) => ({ ...prev, [dia]: n }));
                          }}
                          className="w-10 text-center bg-slate-50 border border-slate-200 rounded py-0.5 text-xs font-extrabold text-slate-900 tabular-nums outline-none focus:border-blue-500"
                        />
                      </label>
                    ))}
                    <span className="text-xs font-semibold text-slate-500 tabular-nums ml-1">
                      Total: {totalAulasSemanaAtual}/sem
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manterConteudoAoRegerar}
                      onChange={(e) => setManterConteudoAoRegerar(e.target.checked)}
                      className="rounded border-slate-300 text-blue-800"
                    />
                    Preservar textos já digitados
                  </label>
                  <button
                    type="button"
                    onClick={handleGerarDatasDoHorarioECalendario}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-xs font-extrabold hover:bg-blue-800 transition cursor-pointer shrink-0"
                  >
                    <CalendarCheck2 className="w-4 h-4" />
                    Gerar Datas (Horário + Calendário {anoVigente})
                  </button>
                </div>
              </div>

              {resumoGeracao && (
                <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-bold text-slate-900 tabular-nums">
                    {resumoGeracao.totalAulas} aulas previstas ({formatarDataCompletaBr(bimestreAtivoObj.inicio)} a{' '}
                    {formatarDataCompletaBr(bimestreAtivoObj.fim)})
                  </span>
                  {resumoGeracao.marcos > 0 && (
                    <span className="text-blue-800 font-semibold tabular-nums">
                      · {resumoGeracao.marcos} marco{resumoGeracao.marcos === 1 ? '' : 's'} do calendário escolar incluído
                      {resumoGeracao.marcos === 1 ? '' : 's'}
                    </span>
                  )}
                  {resumoGeracao.pulados.length > 0 && (
                    <span className="text-slate-600">
                      · Feriados/recessos pulados:{' '}
                      {resumoGeracao.pulados.map((p) => `${p.dataBr} (${p.motivo})`).join(', ')}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bloco 2: Tema Transversal (PCN) e Atividades Adaptadas */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setSecaoTemaAberta((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 transition cursor-pointer"
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Tema Transversal (PCN) e Atividades Adaptadas (AEE / LBI)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {form.temasTransversaisSelecionados.length} áreas PCN marcadas · Texto legal de acessibilidade metodológica preenchido
                </p>
              </div>
              {secaoTemaAberta ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {secaoTemaAberta && (
              <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4">
                <div className="space-y-2">
                  <span className="block text-xs font-bold text-slate-700">Áreas dos Temas Transversais (PCN):</span>
                  <div className="flex flex-wrap gap-2">
                    {TEMAS_TRANSVERSAIS_PCN_PADRAO.map((t) => {
                      const ativo = form.temasTransversaisSelecionados.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleToggleTemaPcn(t.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            ativo
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {ativo ? '✓ ' : ''}
                          {t.titulo}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={5}
                    value={form.temaTransversalTexto}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, temaTransversalTexto: e.target.value }));
                      setTemAlteracoes(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Atividades Adaptadas (AEE / PDI / Lei nº 13.146/15):
                  </label>
                  <textarea
                    rows={3}
                    value={form.atividadesAdaptadas}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, atividadesAdaptadas: e.target.value }));
                      setTemAlteracoes(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 leading-relaxed"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bloco 3: Cronograma de Aulas (Tabela Oficial de 5 Colunas) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-800" />
                  Cronograma de Aulas do Bimestre
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {form.aulas.length} registro{form.aulas.length === 1 ? '' : 's'} no plano · Colunas idênticas ao modelo oficial em PDF
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adicionarLinha('evento')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Evento / Acolhimento
                </button>
                <button
                  type="button"
                  onClick={() => adicionarLinha('aula')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Adicionar Aula
                </button>
              </div>
            </div>

            {form.aulas.length === 0 ? (
              <div className="py-10 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-3">
                <Sparkles className="w-6 h-6 text-blue-800 mx-auto" />
                <p className="text-sm font-bold text-slate-800">
                  Nenhuma data de aula gerada ainda para o {bimestreAtivoObj.label}.
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Clique em <strong>Gerar Datas (Horário + Calendário {anoVigente})</strong> acima para preencher automaticamente todos os dias letivos das suas aulas, já pulando feriados e recessos.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleGerarDatasDoHorarioECalendario}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-extrabold hover:bg-blue-800 cursor-pointer"
                  >
                    <CalendarCheck2 className="w-4 h-4" /> Gerar Datas Agora
                  </button>
                  {!isSomenteLeitura && guiaOrigemSelecionada && (
                    <button
                      type="button"
                      onClick={handleAutoPreencherDaTurmaCompativel}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-4 h-4" /> Auto preencher de {guiaOrigemSelecionada.series}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {form.aulas.map((linha, idx) => {
                  const ehEventoSimples = linha.tipo === 'evento';
                  return (
                    <div
                      key={linha.id || `linha-${idx}`}
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        ehEventoSimples ? 'bg-slate-50/90 border-slate-300' : 'bg-white border-slate-200'
                      }`}
                    >
                      {/* Cabeçalho da linha: Data, Rótulo, Tipo, Ações */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-extrabold text-slate-400 tabular-nums w-5">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={linha.aulaLabel}
                            onChange={(e) => atualizarLinha(idx, 'aulaLabel', e.target.value)}
                            placeholder="Ex.: Aula 1 e 2"
                            className="w-40 px-2.5 py-1 text-xs font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                          />
                          <input
                            type="date"
                            value={linha.dataIso || ''}
                            onChange={(e) => atualizarLinha(idx, 'dataIso', e.target.value)}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 tabular-nums"
                          />
                          <input
                            type="text"
                            value={linha.dataBr}
                            onChange={(e) => atualizarLinha(idx, 'dataBr', e.target.value)}
                            placeholder="DD/MM"
                            className="w-20 px-2.5 py-1 text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 tabular-nums text-center"
                          />
                          {linha.diaSemanaLabel && (
                            <span className="text-[11px] font-semibold text-slate-500">{linha.diaSemanaLabel}</span>
                          )}
                          {linha.eventoCalendarioOrigem && (
                            <span className="text-[11px] font-bold text-blue-800">
                              · {linha.eventoCalendarioOrigem}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <select
                            value={linha.tipo}
                            onChange={(e) =>
                              atualizarLinha(idx, 'tipo', e.target.value === 'evento' ? 'evento' : 'aula')
                            }
                            className="px-2 py-1 text-[11px] font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-lg outline-none"
                          >
                            <option value="aula">Aula</option>
                            <option value="evento">Evento</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => moverLinha(idx, -1)}
                            disabled={idx === 0}
                            title="Mover para cima"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moverLinha(idx, 1)}
                            disabled={idx === form.aulas.length - 1}
                            title="Mover para baixo"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removerLinha(idx)}
                            title="Remover linha"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {ehEventoSimples ? (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Descrição do Evento / Marco Escolar (ex.: Acolhimento, Simulado, Reunião de Pais)
                          </label>
                          <textarea
                            rows={2}
                            value={linha.objetosConhecimento}
                            onChange={(e) => atualizarLinha(idx, 'objetosConhecimento', e.target.value)}
                            placeholder="Ex.: Acolhimento / Simulado / Reunião de Pais"
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                          />
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                          <div className="md:col-span-3 space-y-2">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                Tema da Aula (abaixo do nº)
                              </label>
                              <input
                                type="text"
                                value={linha.tituloTema}
                                onChange={(e) => atualizarLinha(idx, 'tituloTema', e.target.value)}
                                placeholder="Ex.: Impacto ambiental"
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 font-semibold"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                Objetos do Conhecimento
                              </label>
                              <textarea
                                rows={3}
                                value={linha.objetosConhecimento}
                                onChange={(e) => atualizarLinha(idx, 'objetosConhecimento', e.target.value)}
                                placeholder="Conceitos, tópicos e conteúdos trabalhados..."
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 resize-y"
                              />
                            </div>
                          </div>

                          <div className="md:col-span-3">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Objetivo / Habilidades
                            </label>
                            <textarea
                              rows={5}
                              value={linha.objetivosHabilidades}
                              onChange={(e) => atualizarLinha(idx, 'objetivosHabilidades', e.target.value)}
                              placeholder="Ex.: AE1 - Analisar os impactos socioambientais..."
                              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div className="md:col-span-3">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Estratégia Didática
                            </label>
                            <textarea
                              rows={5}
                              value={linha.estrategiaDidatica}
                              onChange={(e) => atualizarLinha(idx, 'estrategiaDidatica', e.target.value)}
                              placeholder="Ex.: Roda de conversa, leitura de gráficos, trabalho em grupos..."
                              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div className="md:col-span-3">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Recursos Didáticos e Ambiente
                            </label>
                            <textarea
                              rows={5}
                              value={linha.recursosAmbiente}
                              onChange={(e) => atualizarLinha(idx, 'recursosAmbiente', e.target.value)}
                              placeholder="Ex.: Material Digital CMSP, Livro do Estudante, sala em círculo..."
                              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloco 4: Valores, Premissas, Critérios de Avaliação, Referências e Validação */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setSecaoFechamentoAberta((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 transition cursor-pointer"
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-800" />
                  Valores, Premissas, Avaliação, Referências e Validação
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Quadro final do Guia de Aprendizagem (página de encerramento do PDF)
                </p>
              </div>
              {secaoFechamentoAberta ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {secaoFechamentoAberta && (
              <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
                <datalist id="doc-guia-validadores">
                  {validadoresUnicos.map((nome) => (
                    <option key={`val-${nome}`} value={nome} />
                  ))}
                </datalist>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Valores trabalhados na disciplina:
                    </label>
                    <textarea
                      rows={5}
                      value={form.valoresTrabalhados}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, valoresTrabalhados: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Premissas PEI:</label>
                    <textarea
                      rows={5}
                      value={form.premissas}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, premissas: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Critérios de Avaliação:</label>
                    <textarea
                      rows={5}
                      value={form.criteriosAvaliacao}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, criteriosAvaliacao: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Referências — Para o(a) Professor(a):
                    </label>
                    <textarea
                      rows={3}
                      value={form.referenciasProfessor}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, referenciasProfessor: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Referências — Para o(a) Estudante:
                    </label>
                    <textarea
                      rows={3}
                      value={form.referenciasEstudante}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, referenciasEstudante: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
                  <div className="md:col-span-8">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Validado por (CGPG / Vice-Direção / Direção):
                    </label>
                    <input
                      type="text"
                      list="doc-guia-validadores"
                      value={form.validadoPor}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, validadoPor: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      placeholder="Selecione ou digite o nome de quem valida o Guia"
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Data:</label>
                    <input
                      type="date"
                      value={form.dataValidacao}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, dataValidacao: e.target.value }));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

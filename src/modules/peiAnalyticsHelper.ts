import { AlunoNormalizado } from './inteligenciaDataEngine';
import { normalizarDia, normalizeTeacherName } from '../utils';

export interface UsuarioTutoriaConfig {
  podeSerTutor: boolean;
  segmentos: string[]; // ex.: ['Ensino Fundamental'], ['Ensino Médio'] ou ambos
  ehExcecao: boolean; // true para Equipe Gestora, licença, carga reduzida, etc.
  limiteExcecao?: number | null; // cota máxima opcional (ex.: 8 tutorados na escola)
  motivoExcecao?: string; // ex.: 'Equipe Gestora', 'Carga Reduzida', 'Outro'
  nomeTutorVinculado?: string; // apelido/nome usado em alunos.tutor (ex.: 'ELIS', 'ROZZANY')
  atualizadoEm?: string;
}

export interface RegrasTutoriaPEI {
  porUsuarioId?: Record<string, UsuarioTutoriaConfig>;
  porTutorNorm?: Record<string, UsuarioTutoriaConfig & { nome?: string }>;
  atualizadoEm?: string;
}

export interface UsuarioTutoriaResolvido {
  usuarioId: string;
  nome: string;
  email: string;
  cargo: string;
  professorVinculado: string;
  tutorNomeDetectado: string;
  tutorNormDetectado: string;
  qtdEF: number;
  qtdEM: number;
  qtdTotal: number;
  configEfetiva: UsuarioTutoriaConfig;
  ehPersonalizado: boolean;
}

export interface TutorSemUsuarioResolvido {
  nome: string;
  norm: string;
  qtdEF: number;
  qtdEM: number;
  qtdTotal: number;
  configEfetiva: UsuarioTutoriaConfig;
  ehPersonalizado: boolean;
}

export interface TurmaEletivaStatus {
  turmaBase: string;
  turmaLabel: string;
  segmento: string;
  temEletivaNoHorario: boolean;
  motivo: 'direta_horario' | 'bloco_eletiva_livre' | 'sem_eletiva_no_horario' | 'sem_grade_cadastrada';
  qtdAlunosAtivos: number;
}

export interface TutorLotacaoItem {
  nome: string;
  norm: string;
  usuarioId?: string;
  usuarioNome?: string;
  cargoUsuario?: string;
  segmento: string;
  qtdNoSegmento: number;
  qtdTotalEscola: number;
  metaSegmento: number;
  diferenca: number;
  percentualMeta: number;
  podeSerTutor: boolean;
  ehExcecao: boolean;
  ehGestao: boolean;
  motivoExcecao?: string;
  limiteExcecao?: number | null;
  atuaEmOutrosSegmentos: boolean;
  alunos: AlunoNormalizado[];
}

export interface TutorSegmentoResumo {
  segmento: string;
  totalAlunosSegmento: number;
  totalAlunosComTutor: number;
  totalAlunosSemTutor: number;
  totalAlunosEmExcecao: number;
  totalAlunosParaRegulares: number;
  totalTutores: number; // total elegíveis + exceções no segmento
  totalTutoresDocentes: number; // professores habilitados (regulares)
  totalTutoresGestao: number; // casos excepcionais (gestão/outros)
  totalTutoresNaoHabilitadosComAlunos: number;
  metaPorTutor: number; // divisão simples (alunos ÷ todos os tutores)
  metaPorTutorDocente: number; // meta real dos professores habilitados: (alunos - alunosEmExcecao) ÷ professoresHabilitados
  tutores: TutorLotacaoItem[];
}

export interface FrenteGrupoItem {
  nome: string;
  chave: string;
  segmento: string;
  qtdAlunos: number;
  metaSegmento: number;
  diferenca: number;
  percentualMeta: number;
  alunos: AlunoNormalizado[];
}

export interface ClubeSegmentoResumo {
  segmento: string;
  totalAlunosSegmento: number;
  totalAlunosComClube: number;
  totalAlunosSemClube: number;
  totalClubes: number;
  metaPorClube: number;
  clubes: FrenteGrupoItem[];
}

export interface EletivaSegmentoResumo {
  segmento: string;
  totalAlunosSegmento: number;
  totalAlunosElegiveisEletiva: number;
  totalAlunosComEletiva: number;
  totalAlunosSemEletiva: number;
  totalAlunosDispensadosHorario: number;
  turmasSemEletivaNoHorario: Array<{ turma: string; qtdAlunos: number }>;
  totalEletivas: number;
  metaPorEletiva: number;
  eletivas: FrenteGrupoItem[];
}

export interface ProjetoVidaRankingItem {
  rank: number;
  nome: string;
  chave: string;
  qtdTotal: number;
  percentualMapeados: number;
  porSegmento: Record<string, number>;
  alunos: AlunoNormalizado[];
}

export interface PendenciaAlocacaoItem {
  aluno: AlunoNormalizado;
  semTutor: boolean;
  semClube: boolean;
  semEletiva: boolean;
  elegivelEletiva: boolean;
  tutorLabel: string;
  clubeLabel: string;
  eletivaLabel: string;
  totalPendencias: number;
}

export interface PeiAnalyticsResult {
  totalAtivos: number;
  segmentosOrdenados: string[];
  turmasEletivaMap: Map<string, TurmaEletivaStatus>;
  tutoriaPorSegmento: TutorSegmentoResumo[];
  clubesPorSegmento: ClubeSegmentoResumo[];
  eletivasPorSegmento: EletivaSegmentoResumo[];
  projetoVidaRanking: ProjetoVidaRankingItem[];
  totalComProjetoVida: number;
  totalSemProjetoVida: number;
  pendencias: PendenciaAlocacaoItem[];
  usuariosTutoria: UsuarioTutoriaResolvido[];
  tutoresSemUsuario: TutorSemUsuarioResolvido[];
  nomesTutoresEmAlunos: string[];
  resumoGeral: {
    totalTutoresUnicos: number;
    totalTutoresDocentesUnicos: number;
    totalTutoresExcecaoUnicos: number;
    totalClubesUnicos: number;
    totalEletivasUnicas: number;
    totalElegiveisEletiva: number;
    totalDispensadosEletiva: number;
    semTutor: number;
    semClube: number;
    semEletiva: number;
    totalComAlgumaPendencia: number;
    multiplasPendencias: number;
  };
}

export const SEGMENTO_EF = 'Ensino Fundamental';
export const SEGMENTO_EM = 'Ensino Médio';

const PLACEHOLDERS_VAZIOS = new Set([
  '',
  '-',
  '—',
  '--',
  'N/A',
  'NA',
  'N/D',
  'ND',
  'S/D',
  'SD',
  'NENHUM',
  'NENHUMA',
  'SEM',
  'SEM TUTOR',
  'SEM TUTORIA',
  'SEM TUTOR ATRIBUIDO',
  'SEM CLUBE',
  'SEM CLUBE JUVENIL',
  'SEM ELETIVA',
  'SEM ELETIVA - TECNICO',
  'SEM ELETIVA TECNICO',
  'NAO FAZ',
  'NAO FAZ ELETIVA',
  'NAO POSSUI',
  'NAO INFORMADO',
  'NAO DEFINIDO',
  'A DEFINIR',
  'PENDENTE',
  'DISPENSADO',
  'DISPENSADA',
  'ISENTO',
  'ISENTA'
]);

function removerAcentosUpper(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function limparValorPEI(raw: unknown): string {
  const texto = String(raw ?? '')
    .replace(/\t+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!texto) return '';
  const norm = removerAcentosUpper(texto);
  if (PLACEHOLDERS_VAZIOS.has(norm)) return '';
  if (norm.startsWith('SEM ELETIVA') || norm.startsWith('SEM CLUBE') || norm.startsWith('SEM TUTOR')) {
    return '';
  }
  if (norm.includes('NAO FAZ ELETIVA') || norm.includes('DISPENSADO DE ELETIVA')) {
    return '';
  }
  return texto;
}

export function limparProjetoVida(raw: unknown): string {
  const texto = String(raw ?? '')
    .replace(/\t+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!texto) return '';
  const norm = removerAcentosUpper(texto);
  if (
    !norm ||
    norm === '-' ||
    norm === '—' ||
    norm === '--' ||
    norm === 'N/A' ||
    norm === 'N/D' ||
    norm === 'S/D' ||
    norm === 'NAO INFORMADO' ||
    norm === 'SEM PROJETO' ||
    norm === 'NENHUM'
  ) {
    return '';
  }
  return texto;
}

/**
 * Extrai o código base da turma para cruzar cadastros de alunos ("2A", "3B", "6C")
 * com a grade horária ("2A LOG", "2B HUM", "3A EXA", "6º A").
 */
export function normalizarCodigoTurmaBase(turmaRaw: unknown): string {
  const clean = removerAcentosUpper(String(turmaRaw || ''));
  if (!clean || clean === '-') return '';
  const m = clean.match(/^(\d{1,2})\s*(?:º|°|ª)?\s*(?:ANO|SERIE|S)?\s*([A-Z])\b/);
  if (m) return `${m[1]}${m[2]}`;
  return clean;
}

export function isCargoGestao(cargoRaw: string): boolean {
  const c = removerAcentosUpper(cargoRaw);
  if (!c) return false;
  return (
    c.includes('DIRETOR') ||
    c.includes('VICE') ||
    c.includes('SENIOR') ||
    /\bGOE\b/.test(c) ||
    c.includes('EXTENDIDO') ||
    c.includes('ESTENDIDO') ||
    c.includes('CGPG') ||
    c.includes('CGPCG') ||
    c.includes('COORD')
  );
}

function isCargoNaoTutorPadrao(cargoRaw: string): boolean {
  const c = removerAcentosUpper(cargoRaw);
  if (!c) return false;
  return (
    c.includes('SECRETARIA') ||
    c.includes('SUPERVISOR') ||
    c.includes('PROF_AEE') ||
    c.includes('AEE') ||
    c.includes('RECOMPOSICAO') ||
    c.includes('SENIOR') ||
    /\bGOE\b/.test(c)
  );
}

function ordenarSegmentos(segs: string[]): string[] {
  const peso = (s: string) => {
    const u = removerAcentosUpper(s);
    if (u.includes('FUNDAMENTAL')) return 1;
    if (u.includes('MEDIO')) return 2;
    return 3;
  };
  return [...segs].sort((a, b) => peso(a) - peso(b) || a.localeCompare(b, 'pt-BR'));
}

function normalizarSegmentoLista(segs: unknown): string[] {
  if (!Array.isArray(segs)) return [];
  const out = new Set<string>();
  segs.forEach((s) => {
    const u = removerAcentosUpper(String(s || ''));
    if (u.includes('FUNDAMENTAL') || u === 'EF') out.add(SEGMENTO_EF);
    else if (u.includes('MEDIO') || u === 'EM') out.add(SEGMENTO_EM);
    else if (String(s || '').trim()) out.add(String(s).trim());
  });
  return ordenarSegmentos(Array.from(out));
}

function levenshteinLimit2(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function escolherConfigMaisRecente(
  a?: UsuarioTutoriaConfig | null,
  b?: UsuarioTutoriaConfig | null
): UsuarioTutoriaConfig | null {
  if (a && !b) return a;
  if (!a && b) return b;
  if (!a && !b) return null;
  const tA = a?.atualizadoEm ? Date.parse(a.atualizadoEm) : 0;
  const tB = b?.atualizadoEm ? Date.parse(b.atualizadoEm) : 0;
  if (Number.isFinite(tB) && Number.isFinite(tA) && tB > tA) return b!;
  return a!;
}

function lerLimiteCapacidadeLegada(
  capacidadesPEI: Record<string, any> | undefined,
  ...nomes: Array<string | undefined>
): number | null {
  if (!capacidadesPEI || typeof capacidadesPEI !== 'object') return null;
  for (const n of nomes) {
    if (!n) continue;
    const norm = normalizeTeacherName(n);
    if (!norm) continue;
    const candidatos = [
      `tutor_${norm}`,
      `tutor_${norm.replace(/\s+/g, '_')}`,
      `tutor_${norm.split(' ')[0]}`
    ];
    for (const k of candidatos) {
      const v = Number(capacidadesPEI[k]);
      if (Number.isFinite(v) && v > 0) return v;
    }
  }
  return null;
}

/**
 * Detecta, a partir da grade horária real (`horarios`), quais turmas possuem Eletiva no horário.
 */
export function detectarTurmasComEletivaNoHorario(
  alunosAtivos: AlunoNormalizado[],
  horarios: any[]
): Map<string, TurmaEletivaStatus> {
  const resultado = new Map<string, TurmaEletivaStatus>();

  const turmasAlunos = new Map<
    string,
    { label: string; segmento: string; qtd: number; todosSemEletivaTecnico: boolean }
  >();
  alunosAtivos.forEach((al) => {
    const base = normalizarCodigoTurmaBase(al.turma);
    if (!base) return;
    const rawEl = removerAcentosUpper(al.eletiva || al.raw?.eletivas || al.raw?.eletiva || '');
    const ehTextoTecnicoSemEletiva =
      rawEl.includes('SEM ELETIVA') && (rawEl.includes('TECNIC') || rawEl.includes('LOG'));
    const entry = turmasAlunos.get(base);
    if (!entry) {
      turmasAlunos.set(base, {
        label: al.turma,
        segmento: al.segmento,
        qtd: 1,
        todosSemEletivaTecnico: ehTextoTecnicoSemEletiva
      });
    } else {
      entry.qtd += 1;
      entry.todosSemEletivaTecnico = entry.todosSemEletivaTecnico && ehTextoTecnicoSemEletiva;
    }
  });

  const ocupacaoPorTurma = new Map<
    string,
    {
      slots: Set<string>;
      minP: number;
      maxP: number;
      temEletivaDireta: boolean;
    }
  >();

  const blocosColetivosEletiva: Array<{ dia: string; periodoId: number; key: string }> = [];
  const blocosColetivosSeen = new Set<string>();

  const isDisciplinaEletiva = (disc: unknown) => {
    const d = removerAcentosUpper(String(disc || ''));
    return d.includes('ELETIV');
  };

  (horarios || []).forEach((h) => {
    if (!h || typeof h !== 'object') return;
    const dia = normalizarDia(h.dia || h.diaSemana || '');
    const pid = Number(h.periodoId ?? h.periodo ?? h.aula ?? 0);
    if (!dia || !Number.isFinite(pid) || pid <= 0) return;

    const turmaRaw = String(h.turma || h.serie || h.classe || '').trim();
    const turmaUpper = removerAcentosUpper(turmaRaw);
    const discElet = isDisciplinaEletiva(h.disciplina || h.materia || h.componente);

    const ehTurmaReal = /^[1-9]/.test(turmaUpper);
    const slotKey = `${dia}|${pid}`;

    if (ehTurmaReal) {
      const base = normalizarCodigoTurmaBase(turmaRaw);
      if (!base) return;
      let info = ocupacaoPorTurma.get(base);
      if (!info) {
        info = { slots: new Set(), minP: pid, maxP: pid, temEletivaDireta: false };
        ocupacaoPorTurma.set(base, info);
      }
      info.slots.add(slotKey);
      if (pid < info.minP) info.minP = pid;
      if (pid > info.maxP) info.maxP = pid;
      if (discElet) info.temEletivaDireta = true;
    } else if (discElet) {
      if (!blocosColetivosSeen.has(slotKey)) {
        blocosColetivosSeen.add(slotKey);
        blocosColetivosEletiva.push({ dia, periodoId: pid, key: slotKey });
      }
    }
  });

  turmasAlunos.forEach((meta, turmaBase) => {
    const gradeTurma = ocupacaoPorTurma.get(turmaBase);

    if (!gradeTurma || gradeTurma.slots.size === 0) {
      const temElet = !meta.todosSemEletivaTecnico;
      resultado.set(turmaBase, {
        turmaBase,
        turmaLabel: meta.label,
        segmento: meta.segmento,
        temEletivaNoHorario: temElet,
        motivo: temElet ? 'sem_grade_cadastrada' : 'sem_eletiva_no_horario',
        qtdAlunosAtivos: meta.qtd
      });
      return;
    }

    if (gradeTurma.temEletivaDireta) {
      resultado.set(turmaBase, {
        turmaBase,
        turmaLabel: meta.label,
        segmento: meta.segmento,
        temEletivaNoHorario: true,
        motivo: 'direta_horario',
        qtdAlunosAtivos: meta.qtd
      });
      return;
    }

    const blocosDoTurno = blocosColetivosEletiva.filter(
      (b) => b.periodoId >= gradeTurma.minP && b.periodoId <= gradeTurma.maxP
    );

    if (blocosDoTurno.length > 0) {
      const temAlgumBlocoLivre = blocosDoTurno.some((b) => !gradeTurma.slots.has(b.key));
      resultado.set(turmaBase, {
        turmaBase,
        turmaLabel: meta.label,
        segmento: meta.segmento,
        temEletivaNoHorario: temAlgumBlocoLivre,
        motivo: temAlgumBlocoLivre ? 'bloco_eletiva_livre' : 'sem_eletiva_no_horario',
        qtdAlunosAtivos: meta.qtd
      });
      return;
    }

    const temEletFallback = !meta.todosSemEletivaTecnico;
    resultado.set(turmaBase, {
      turmaBase,
      turmaLabel: meta.label,
      segmento: meta.segmento,
      temEletivaNoHorario: temEletFallback,
      motivo: temEletFallback ? 'sem_grade_cadastrada' : 'sem_eletiva_no_horario',
      qtdAlunosAtivos: meta.qtd
    });
  });

  return resultado;
}

/**
 * Resolve o vínculo entre os usuários cadastrados (`usuarios`), os nomes de tutores em `alunos`
 * e as regras de elegibilidade/exceções configuradas.
 */
function resolverVinculosERegrasTutoria(params: {
  ativosBase: AlunoNormalizado[];
  horarios: any[];
  usuarios: any[];
  regrasTutoria?: RegrasTutoriaPEI | null;
  capacidadesPEI?: Record<string, any>;
}): {
  usuariosTutoria: UsuarioTutoriaResolvido[];
  tutoresSemUsuario: TutorSemUsuarioResolvido[];
  regraPorTutorNorm: Map<
    string,
    {
      nomeExibicao: string;
      usuarioId?: string;
      usuarioNome?: string;
      cargoUsuario?: string;
      config: UsuarioTutoriaConfig;
      ehPersonalizado: boolean;
    }
  >;
  nomesTutoresEmAlunos: string[];
} {
  const { ativosBase, horarios, usuarios, regrasTutoria, capacidadesPEI } = params;

  // 1. Estatísticas reais de alunos.tutor na base ativa da escola
  const statsTutorMap = new Map<
    string,
    { nome: string; norm: string; qtdEF: number; qtdEM: number; qtdTotal: number; segmentos: Set<string> }
  >();

  ativosBase.forEach((al) => {
    const tLimpo = limparValorPEI(al.tutor);
    if (!tLimpo) return;
    const norm = normalizeTeacherName(tLimpo);
    if (!statsTutorMap.has(norm)) {
      statsTutorMap.set(norm, { nome: tLimpo, norm, qtdEF: 0, qtdEM: 0, qtdTotal: 0, segmentos: new Set() });
    }
    const st = statsTutorMap.get(norm)!;
    st.qtdTotal += 1;
    if (al.segmento === SEGMENTO_EF) st.qtdEF += 1;
    else if (al.segmento === SEGMENTO_EM) st.qtdEM += 1;
    if (al.segmento && al.segmento !== 'Não informado') st.segmentos.add(al.segmento);
  });

  // Segmentos inferidos da grade horária por professor (para sugerir EF/EM quando habilita um usuário sem alunos ainda)
  const segsHorarioPorProf = new Map<string, Set<string>>();
  (horarios || []).forEach((h) => {
    const prof = normalizeTeacherName(h?.professor || '');
    const turmaBase = normalizarCodigoTurmaBase(h?.turma || '');
    if (!prof || !turmaBase) return;
    const seg = /^[123]/.test(turmaBase) ? SEGMENTO_EM : /^[6789]/.test(turmaBase) ? SEGMENTO_EF : '';
    if (!seg) return;
    if (!segsHorarioPorProf.has(prof)) segsHorarioPorProf.set(prof, new Set());
    segsHorarioPorProf.get(prof)!.add(seg);
    const first = prof.split(' ')[0];
    if (first && first.length >= 3) {
      if (!segsHorarioPorProf.has(first)) segsHorarioPorProf.set(first, new Set());
      segsHorarioPorProf.get(first)!.add(seg);
    }
  });

  const nomesTutoresEmAlunos = Array.from(statsTutorMap.values())
    .map((s) => s.nome)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  // 2. Normaliza lista de usuários
  const listaUsuarios = (usuarios || [])
    .filter((u) => u && (u.id || u._id) && String(u.nome || '').trim())
    .map((u) => {
      const usuarioId = String(u.id || u._id);
      const nome = String(u.nome || '').trim();
      const email = String(u.email || '').trim();
      const cargo = String(u.cargo || u.nivel || u.nivelAcesso || 'PROFESSOR').trim();
      const profVincRaw = String(u.professorVinculado || '').trim();
      const professorVinculado = profVincRaw === '__SEM_VINCULO__' ? '' : profVincRaw;
      const cfgUsuario =
        u.tutoriaConfig && typeof u.tutoriaConfig === 'object' ? (u.tutoriaConfig as UsuarioTutoriaConfig) : null;
      const cfgRegras = regrasTutoria?.porUsuarioId?.[usuarioId] || null;
      const cfgSalva = escolherConfigMaisRecente(cfgUsuario, cfgRegras);
      return { usuarioId, nome, email, cargo, professorVinculado, cfgSalva };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  // 3. Matching em 4 passagens: vincula usuários aos nomes de tutor existentes em alunos.tutor
  const usuarioParaTutorNorm = new Map<string, string>();
  const tutorNormReivindicado = new Set<string>();

  // Passagem 0: Vínculo explícito salvo em tutoriaConfig.nomeTutorVinculado
  listaUsuarios.forEach((u) => {
    const explicit = String(u.cfgSalva?.nomeTutorVinculado || '').trim();
    if (!explicit) return;
    const normExp = normalizeTeacherName(explicit);
    if (!normExp) return;
    usuarioParaTutorNorm.set(u.usuarioId, normExp);
    tutorNormReivindicado.add(normExp);
  });

  // Passagem 1: Match exato por professorVinculado ou nome completo
  listaUsuarios.forEach((u) => {
    if (usuarioParaTutorNorm.has(u.usuarioId)) return;
    const vincNorm = normalizeTeacherName(u.professorVinculado);
    const nomeNorm = normalizeTeacherName(u.nome);
    if (vincNorm && statsTutorMap.has(vincNorm) && !tutorNormReivindicado.has(vincNorm)) {
      usuarioParaTutorNorm.set(u.usuarioId, vincNorm);
      tutorNormReivindicado.add(vincNorm);
      return;
    }
    if (nomeNorm && statsTutorMap.has(nomeNorm) && !tutorNormReivindicado.has(nomeNorm)) {
      usuarioParaTutorNorm.set(u.usuarioId, nomeNorm);
      tutorNormReivindicado.add(nomeNorm);
    }
  });

  // Passagem 2: Match por primeiro nome ou prefixo exato de palavras (ex.: 'RITA DE CÁSSIA' -> 'RITA DE CASSIA MORMITO')
  listaUsuarios.forEach((u) => {
    if (usuarioParaTutorNorm.has(u.usuarioId)) return;
    if (isCargoNaoTutorPadrao(u.cargo)) return;
    const nomeNorm = normalizeTeacherName(u.nome);
    const vincNorm = normalizeTeacherName(u.professorVinculado);
    const primeiroNome = nomeNorm.split(' ')[0];

    for (const tNorm of statsTutorMap.keys()) {
      if (tutorNormReivindicado.has(tNorm)) continue;
      if (
        (primeiroNome && tNorm === primeiroNome) ||
        nomeNorm.startsWith(`${tNorm} `) ||
        (vincNorm && tNorm.startsWith(`${vincNorm} `))
      ) {
        usuarioParaTutorNorm.set(u.usuarioId, tNorm);
        tutorNormReivindicado.add(tNorm);
        return;
      }
    }
  });

  // Passagem 3: Match por prefixo de apelido (>=4 letras, ex.: 'ELIS' -> 'ELISANGELA') ou distância de edição 1 (ex.: 'ROZZANY' -> 'ROZANNY')
  listaUsuarios.forEach((u) => {
    if (usuarioParaTutorNorm.has(u.usuarioId)) return;
    if (isCargoNaoTutorPadrao(u.cargo)) return;
    const nomeNorm = normalizeTeacherName(u.nome);
    const vincNorm = normalizeTeacherName(u.professorVinculado);
    const primeiroNome = nomeNorm.split(' ')[0];

    for (const tNorm of statsTutorMap.keys()) {
      if (tutorNormReivindicado.has(tNorm)) continue;
      const tFirst = tNorm.split(' ')[0];
      const collapse = (s: string) => s.replace(/(.)\1+/g, '$1');
      const matchPrefix =
        tNorm.length >= 4 &&
        ((primeiroNome && primeiroNome.startsWith(tNorm)) || (vincNorm && vincNorm.startsWith(tNorm)));
      const matchTypo =
        tFirst.length >= 5 &&
        ((primeiroNome && (levenshteinLimit2(primeiroNome, tFirst) <= 1 || collapse(primeiroNome) === collapse(tFirst))) ||
          (vincNorm && (levenshteinLimit2(vincNorm, tFirst) <= 1 || collapse(vincNorm) === collapse(tFirst))));
      if (matchPrefix || matchTypo) {
        usuarioParaTutorNorm.set(u.usuarioId, tNorm);
        tutorNormReivindicado.add(tNorm);
        return;
      }
    }
  });

  // 4. Monta regra efetiva de cada usuário e indexa por tutorNorm
  const regraPorTutorNorm = new Map<
    string,
    {
      nomeExibicao: string;
      usuarioId?: string;
      usuarioNome?: string;
      cargoUsuario?: string;
      config: UsuarioTutoriaConfig;
      ehPersonalizado: boolean;
    }
  >();

  const usuariosTutoria: UsuarioTutoriaResolvido[] = listaUsuarios.map((u) => {
    const matchedNorm = usuarioParaTutorNorm.get(u.usuarioId) || '';
    const stats = matchedNorm ? statsTutorMap.get(matchedNorm) : undefined;
    const tutorNomeDetectado =
      u.cfgSalva?.nomeTutorVinculado || stats?.nome || u.professorVinculado || u.nome.split(' ')[0];
    const tutorNormDetectado = matchedNorm || normalizeTeacherName(tutorNomeDetectado);

    const gestaoCargo = isCargoGestao(u.cargo);
    const naoTutorCargo = isCargoNaoTutorPadrao(u.cargo);

    // Inferência automática de segmentos caso o usuário ainda não tenha configuração manual
    const segsFromAlunos = stats ? ordenarSegmentos(Array.from(stats.segmentos)) : [];
    const segsFromHor =
      segsHorarioPorProf.get(normalizeTeacherName(u.professorVinculado)) ||
      segsHorarioPorProf.get(normalizeTeacherName(u.nome.split(' ')[0]));
    const segsHorarioArr = segsFromHor ? ordenarSegmentos(Array.from(segsFromHor)) : [];

    let configEfetiva: UsuarioTutoriaConfig;
    let ehPersonalizado = false;

    if (u.cfgSalva) {
      ehPersonalizado = true;
      const segsSalvos = normalizarSegmentoLista(u.cfgSalva.segmentos);
      configEfetiva = {
        podeSerTutor: Boolean(u.cfgSalva.podeSerTutor),
        segmentos:
          segsSalvos.length > 0
            ? segsSalvos
            : segsFromAlunos.length > 0
            ? segsFromAlunos
            : segsHorarioArr.length > 0
            ? segsHorarioArr
            : [SEGMENTO_EF],
        ehExcecao: Boolean(u.cfgSalva.ehExcecao),
        limiteExcecao:
          u.cfgSalva.limiteExcecao !== undefined && u.cfgSalva.limiteExcecao !== null && Number(u.cfgSalva.limiteExcecao) > 0
            ? Number(u.cfgSalva.limiteExcecao)
            : null,
        motivoExcecao: String(u.cfgSalva.motivoExcecao || '').trim() || (u.cfgSalva.ehExcecao ? 'Caso Excepcional' : ''),
        nomeTutorVinculado: String(u.cfgSalva.nomeTutorVinculado || '').trim() || undefined,
        atualizadoEm: u.cfgSalva.atualizadoEm
      };
    } else {
      const temAlunos = (stats?.qtdTotal || 0) > 0;
      const ehGestaoTutor = gestaoCargo && !naoTutorCargo && (temAlunos || removerAcentosUpper(u.cargo).includes('DIRETOR') || removerAcentosUpper(u.cargo).includes('CGPG'));
      const podeDefault = !naoTutorCargo && (temAlunos || ehGestaoTutor);
      const limiteCapLegado = ehGestaoTutor
        ? lerLimiteCapacidadeLegada(capacidadesPEI, stats?.nome, u.professorVinculado, u.nome) ?? 8
        : null;

      configEfetiva = {
        podeSerTutor: podeDefault,
        segmentos:
          segsFromAlunos.length > 0
            ? segsFromAlunos
            : ehGestaoTutor
            ? [SEGMENTO_EF, SEGMENTO_EM]
            : segsHorarioArr.length > 0
            ? segsHorarioArr
            : [],
        ehExcecao: ehGestaoTutor,
        limiteExcecao: limiteCapLegado,
        motivoExcecao: ehGestaoTutor ? 'Equipe Gestora' : '',
        nomeTutorVinculado: undefined
      };
    }

    if (tutorNormDetectado) {
      const jaExiste = regraPorTutorNorm.get(tutorNormDetectado);
      // Prioriza quem está habilitado ou tem alunos reais ou configuração personalizada
      if (!jaExiste || (!jaExiste.ehPersonalizado && ehPersonalizado) || (!jaExiste.config.podeSerTutor && configEfetiva.podeSerTutor)) {
        regraPorTutorNorm.set(tutorNormDetectado, {
          nomeExibicao: stats?.nome || u.professorVinculado || u.nome,
          usuarioId: u.usuarioId,
          usuarioNome: u.nome,
          cargoUsuario: u.cargo,
          config: configEfetiva,
          ehPersonalizado
        });
      }
    }

    return {
      usuarioId: u.usuarioId,
      nome: u.nome,
      email: u.email,
      cargo: u.cargo,
      professorVinculado: u.professorVinculado,
      tutorNomeDetectado: stats?.nome || u.cfgSalva?.nomeTutorVinculado || u.professorVinculado || '',
      tutorNormDetectado,
      qtdEF: stats?.qtdEF || 0,
      qtdEM: stats?.qtdEM || 0,
      qtdTotal: stats?.qtdTotal || 0,
      configEfetiva,
      ehPersonalizado
    };
  });

  // 5. Tutores presentes em alunos.tutor sem usuário correspondente em `usuarios`
  const tutoresSemUsuario: TutorSemUsuarioResolvido[] = [];
  statsTutorMap.forEach((st, norm) => {
    if (tutorNormReivindicado.has(norm)) return;
    const saved = regrasTutoria?.porTutorNorm?.[norm];
    const segsFromAlunos = ordenarSegmentos(Array.from(st.segmentos));

    let configEfetiva: UsuarioTutoriaConfig;
    let ehPersonalizado = false;

    if (saved) {
      ehPersonalizado = true;
      const segsSalvos = normalizarSegmentoLista(saved.segmentos);
      configEfetiva = {
        podeSerTutor: Boolean(saved.podeSerTutor),
        segmentos: segsSalvos.length > 0 ? segsSalvos : segsFromAlunos,
        ehExcecao: Boolean(saved.ehExcecao),
        limiteExcecao:
          saved.limiteExcecao !== undefined && saved.limiteExcecao !== null && Number(saved.limiteExcecao) > 0
            ? Number(saved.limiteExcecao)
            : null,
        motivoExcecao: String(saved.motivoExcecao || '').trim() || (saved.ehExcecao ? 'Caso Excepcional' : ''),
        atualizadoEm: saved.atualizadoEm
      };
    } else {
      // Fallback: tutor atuando em múltiplos segmentos com <=12 tutorados (ex.: gestão sem login cadastrado)
      const ehExcecaoAuto = st.segmentos.size > 1 && st.qtdTotal <= 12;
      const limiteCapLegado = ehExcecaoAuto
        ? lerLimiteCapacidadeLegada(capacidadesPEI, st.nome) ?? 8
        : null;
      configEfetiva = {
        podeSerTutor: true,
        segmentos: segsFromAlunos,
        ehExcecao: ehExcecaoAuto,
        limiteExcecao: limiteCapLegado,
        motivoExcecao: ehExcecaoAuto ? 'Equipe Gestora' : ''
      };
    }

    tutoresSemUsuario.push({
      nome: st.nome,
      norm,
      qtdEF: st.qtdEF,
      qtdEM: st.qtdEM,
      qtdTotal: st.qtdTotal,
      configEfetiva,
      ehPersonalizado
    });

    regraPorTutorNorm.set(norm, {
      nomeExibicao: st.nome,
      config: configEfetiva,
      ehPersonalizado
    });
  });

  tutoresSemUsuario.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return {
    usuariosTutoria,
    tutoresSemUsuario,
    regraPorTutorNorm,
    nomesTutoresEmAlunos
  };
}

/**
 * Motor consolidado de indicadores da Gestão Pedagógica PEI.
 */
export function calcularPeiAnalytics(params: {
  alunosFiltrados: AlunoNormalizado[];
  alunosEscolaCompleta: AlunoNormalizado[];
  horarios: any[];
  professores: any[];
  usuarios?: any[];
  regrasTutoria?: RegrasTutoriaPEI | null;
  capacidadesPEI?: Record<string, any>;
}): PeiAnalyticsResult {
  const {
    alunosFiltrados,
    alunosEscolaCompleta,
    horarios,
    usuarios = [],
    regrasTutoria,
    capacidadesPEI
  } = params;

  const ativosVisiveis = (alunosFiltrados || []).filter((a) => a.ativo);
  const ativosBase = (
    alunosEscolaCompleta && alunosEscolaCompleta.length > 0 ? alunosEscolaCompleta : alunosFiltrados
  ).filter((a) => a.ativo);

  const filtroGlobalAtivo = ativosVisiveis.length < ativosBase.length;

  // Detecta turmas com eletiva usando a base completa + grade horária real
  const turmasEletivaMap = detectarTurmasComEletivaNoHorario(ativosBase, horarios);

  // Resolve regras de tutoria ligadas aos usuários
  const { usuariosTutoria, tutoresSemUsuario, regraPorTutorNorm, nomesTutoresEmAlunos } =
    resolverVinculosERegrasTutoria({
      ativosBase,
      horarios,
      usuarios,
      regrasTutoria,
      capacidadesPEI
    });

  // Segmentos presentes na visão atual
  const segSet = new Set<string>();
  ativosVisiveis.forEach((a) => {
    if (a.segmento && a.segmento !== 'Não informado') segSet.add(a.segmento);
  });
  const segmentosOrdenados = ordenarSegmentos(Array.from(segSet));

  // Total de tutorados por tutor na escola inteira
  const tutorTotalEscolaMap = new Map<string, { total: number; segmentos: Set<string> }>();
  ativosBase.forEach((al) => {
    const tLimpo = limparValorPEI(al.tutor);
    if (!tLimpo) return;
    const norm = normalizeTeacherName(tLimpo);
    if (!tutorTotalEscolaMap.has(norm)) {
      tutorTotalEscolaMap.set(norm, { total: 0, segmentos: new Set() });
    }
    const entry = tutorTotalEscolaMap.get(norm)!;
    entry.total += 1;
    if (al.segmento) entry.segmentos.add(al.segmento);
  });

  // 1. LOTAÇÃO POR TUTORIA POR SEGMENTO
  const tutoriaPorSegmento: TutorSegmentoResumo[] = segmentosOrdenados.map((seg) => {
    const alunosSegBase = ativosBase.filter((a) => a.segmento === seg);
    const alunosSegVisiveis = ativosVisiveis.filter((a) => a.segmento === seg);

    // Agrupa alunos da base completa do segmento por tutor
    const mapaBaseSeg = new Map<string, { nome: string; alunos: AlunoNormalizado[] }>();
    alunosSegBase.forEach((al) => {
      const tLimpo = limparValorPEI(al.tutor);
      if (!tLimpo) return;
      const norm = normalizeTeacherName(tLimpo);
      if (!mapaBaseSeg.has(norm)) {
        mapaBaseSeg.set(norm, { nome: tLimpo, alunos: [] });
      }
      mapaBaseSeg.get(norm)!.alunos.push(al);
    });

    // Agrupa alunos visíveis do segmento por tutor
    const mapaVisiveisSeg = new Map<string, { nome: string; alunos: AlunoNormalizado[] }>();
    let totalComTutorVisivel = 0;
    let totalSemTutorVisivel = 0;
    alunosSegVisiveis.forEach((al) => {
      const tLimpo = limparValorPEI(al.tutor);
      if (!tLimpo) {
        totalSemTutorVisivel += 1;
        return;
      }
      totalComTutorVisivel += 1;
      const norm = normalizeTeacherName(tLimpo);
      if (!mapaVisiveisSeg.has(norm)) {
        mapaVisiveisSeg.set(norm, { nome: tLimpo, alunos: [] });
      }
      mapaVisiveisSeg.get(norm)!.alunos.push(al);
    });

    // Constrói universo de tutores do segmento:
    // (a) todos habilitados nas regras para este segmento (mesmo com 0 alunos!)
    // (b) todos que atualmente possuem alunos alocados neste segmento
    const universoNorms = new Set<string>();
    regraPorTutorNorm.forEach((info, norm) => {
      if (info.config.podeSerTutor && info.config.segmentos.includes(seg)) {
        universoNorms.add(norm);
      }
    });
    mapaBaseSeg.forEach((_, norm) => universoNorms.add(norm));

    let totalTutoresRegularesBase = 0;
    let totalTutoresExcecaoBase = 0;
    let totalNaoHabilitadosComAlunos = 0;
    let alunosBaseEmExcecao = 0;

    universoNorms.forEach((norm) => {
      const regra = regraPorTutorNorm.get(norm);
      const qtdBase = mapaBaseSeg.get(norm)?.alunos.length || 0;
      const pode = regra ? regra.config.podeSerTutor : true;
      const ehExc = regra ? regra.config.ehExcecao : false;
      const pertenceAoSeg = regra ? regra.config.segmentos.includes(seg) : true;

      if (!pode) {
        if (qtdBase > 0) totalNaoHabilitadosComAlunos += 1;
        return;
      }
      if (ehExc) {
        if (qtdBase > 0 || pertenceAoSeg) {
          totalTutoresExcecaoBase += 1;
          alunosBaseEmExcecao += qtdBase;
        }
      } else {
        if (pertenceAoSeg || qtdBase > 0) {
          totalTutoresRegularesBase += 1;
        }
      }
    });

    const totalAlunosSegmentoBase = alunosSegBase.length;
    const totalTutoresHabilitadosBase = totalTutoresRegularesBase + totalTutoresExcecaoBase;
    const totalAlunosParaRegularesBase = Math.max(0, totalAlunosSegmentoBase - alunosBaseEmExcecao);

    const metaPorTutorSimples =
      totalTutoresHabilitadosBase > 0 ? totalAlunosSegmentoBase / totalTutoresHabilitadosBase : 0;
    const metaPorTutorDocente =
      totalTutoresRegularesBase > 0
        ? totalAlunosParaRegularesBase / totalTutoresRegularesBase
        : metaPorTutorSimples;

    // Monta linhas visíveis
    const tutoresLista: TutorLotacaoItem[] = [];
    universoNorms.forEach((norm) => {
      const regra = regraPorTutorNorm.get(norm);
      const visGroup = mapaVisiveisSeg.get(norm);
      const baseGroup = mapaBaseSeg.get(norm);
      const alunosRow = visGroup?.alunos || [];

      // Se há um filtro global ativo (ex.: uma única turma), oculta tutores sem alunos naquele recorte
      if (filtroGlobalAtivo && alunosRow.length === 0) return;

      const podeSerTutor = regra ? regra.config.podeSerTutor : true;
      const ehExcecao = regra ? regra.config.ehExcecao : false;
      const limiteExcecao = regra?.config.limiteExcecao ?? null;
      const motivoExcecao = regra?.config.motivoExcecao || '';
      const ehGestao =
        ehExcecao &&
        (removerAcentosUpper(motivoExcecao).includes('GEST') || isCargoGestao(regra?.cargoUsuario || ''));

      // Se não pode ser tutor e não tem alunos, não exibe
      if (!podeSerTutor && alunosRow.length === 0) return;

      const escInfo = tutorTotalEscolaMap.get(norm);
      const qtdNoSegmento = alunosRow.length;
      const qtdTotalEscola = escInfo?.total ?? qtdNoSegmento;
      const atuaEmOutrosSegmentos =
        (escInfo?.segmentos.size ?? 0) > 1 || (regra?.config.segmentos.length ?? 0) > 1;

      const metaRef =
        ehExcecao && limiteExcecao && limiteExcecao > 0 ? limiteExcecao : metaPorTutorDocente;
      const qtdComparacao = ehExcecao && limiteExcecao && limiteExcecao > 0 && atuaEmOutrosSegmentos
        ? qtdTotalEscola
        : qtdNoSegmento;
      const diferenca = qtdComparacao - metaRef;
      const percentualMeta = metaRef > 0 ? Math.round((qtdComparacao / metaRef) * 100) : 0;

      tutoresLista.push({
        nome: baseGroup?.nome || visGroup?.nome || regra?.nomeExibicao || norm,
        norm,
        usuarioId: regra?.usuarioId,
        usuarioNome: regra?.usuarioNome,
        cargoUsuario: regra?.cargoUsuario,
        segmento: seg,
        qtdNoSegmento,
        qtdTotalEscola,
        metaSegmento: metaRef,
        diferenca,
        percentualMeta,
        podeSerTutor,
        ehExcecao,
        ehGestao,
        motivoExcecao,
        limiteExcecao,
        atuaEmOutrosSegmentos,
        alunos: [...alunosRow].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      });
    });

    // Ordenação: Professores regulares primeiro (maior lotação), depois Exceções/Gestão, depois Não Habilitados
    tutoresLista.sort((a, b) => {
      const rankGrupo = (t: TutorLotacaoItem) => (!t.podeSerTutor ? 2 : t.ehExcecao ? 1 : 0);
      return (
        rankGrupo(a) - rankGrupo(b) ||
        b.qtdNoSegmento - a.qtdNoSegmento ||
        a.nome.localeCompare(b.nome, 'pt-BR')
      );
    });

    const alunosVisiveisEmExcecao = tutoresLista
      .filter((t) => t.podeSerTutor && t.ehExcecao)
      .reduce((acc, t) => acc + t.qtdNoSegmento, 0);

    return {
      segmento: seg,
      totalAlunosSegmento: alunosSegVisiveis.length,
      totalAlunosComTutor: totalComTutorVisivel,
      totalAlunosSemTutor: totalSemTutorVisivel,
      totalAlunosEmExcecao: filtroGlobalAtivo ? alunosVisiveisEmExcecao : alunosBaseEmExcecao,
      totalAlunosParaRegulares: filtroGlobalAtivo
        ? Math.max(0, alunosSegVisiveis.length - alunosVisiveisEmExcecao)
        : totalAlunosParaRegularesBase,
      totalTutores: totalTutoresHabilitadosBase,
      totalTutoresDocentes: totalTutoresRegularesBase,
      totalTutoresGestao: totalTutoresExcecaoBase,
      totalTutoresNaoHabilitadosComAlunos: totalNaoHabilitadosComAlunos,
      metaPorTutor: metaPorTutorSimples,
      metaPorTutorDocente,
      tutores: tutoresLista
    };
  });

  // 2. CLUBES JUVENIS POR SEGMENTO
  const clubesPorSegmento: ClubeSegmentoResumo[] = segmentosOrdenados.map((seg) => {
    const alunosSegBase = ativosBase.filter((a) => a.segmento === seg);
    const alunosSegVisiveis = ativosVisiveis.filter((a) => a.segmento === seg);

    const clubesBaseSet = new Set<string>();
    alunosSegBase.forEach((al) => {
      const cl = limparValorPEI(al.clube);
      if (cl) clubesBaseSet.add(removerAcentosUpper(cl));
    });

    const totalClubesBase = clubesBaseSet.size;
    const metaPorClube = totalClubesBase > 0 ? alunosSegBase.length / totalClubesBase : 0;

    const mapaClubes = new Map<string, { nome: string; chave: string; alunos: AlunoNormalizado[] }>();
    let comClube = 0;
    let semClube = 0;

    alunosSegVisiveis.forEach((al) => {
      const cl = limparValorPEI(al.clube);
      if (!cl) {
        semClube += 1;
        return;
      }
      comClube += 1;
      const chave = removerAcentosUpper(cl);
      if (!mapaClubes.has(chave)) {
        mapaClubes.set(chave, { nome: cl, chave, alunos: [] });
      }
      mapaClubes.get(chave)!.alunos.push(al);
    });

    const clubesLista: FrenteGrupoItem[] = Array.from(mapaClubes.values())
      .map((g) => ({
        nome: g.nome,
        chave: g.chave,
        segmento: seg,
        qtdAlunos: g.alunos.length,
        metaSegmento: metaPorClube,
        diferenca: g.alunos.length - metaPorClube,
        percentualMeta: metaPorClube > 0 ? Math.round((g.alunos.length / metaPorClube) * 100) : 0,
        alunos: [...g.alunos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      }))
      .sort((a, b) => b.qtdAlunos - a.qtdAlunos || a.nome.localeCompare(b.nome, 'pt-BR'));

    return {
      segmento: seg,
      totalAlunosSegmento: alunosSegVisiveis.length,
      totalAlunosComClube: comClube,
      totalAlunosSemClube: semClube,
      totalClubes: totalClubesBase,
      metaPorClube,
      clubes: clubesLista
    };
  });

  // 3. ELETIVAS POR SEGMENTO (EXCLUSIVO PARA TURMAS COM ELETIVA NO HORÁRIO)
  const eletivasPorSegmento: EletivaSegmentoResumo[] = segmentosOrdenados.map((seg) => {
    const alunosSegBase = ativosBase.filter((a) => a.segmento === seg);
    const alunosSegVisiveis = ativosVisiveis.filter((a) => a.segmento === seg);

    const alunoElegivelEletiva = (al: AlunoNormalizado) => {
      const base = normalizarCodigoTurmaBase(al.turma);
      const st = turmasEletivaMap.get(base);
      return st ? st.temEletivaNoHorario : true;
    };

    const elegiveisBase = alunosSegBase.filter(alunoElegivelEletiva);
    const eletivasBaseSet = new Set<string>();
    elegiveisBase.forEach((al) => {
      const el = limparValorPEI(al.eletiva);
      if (el) eletivasBaseSet.add(removerAcentosUpper(el));
    });

    const totalEletivasBase = eletivasBaseSet.size;
    const metaPorEletiva = totalEletivasBase > 0 ? elegiveisBase.length / totalEletivasBase : 0;

    const turmasDispensadasMap = new Map<string, number>();
    let totalElegiveisVisivel = 0;
    let totalDispensadosVisivel = 0;
    let totalComEletivaVisivel = 0;
    let totalSemEletivaVisivel = 0;

    const mapaEletivas = new Map<string, { nome: string; chave: string; alunos: AlunoNormalizado[] }>();

    alunosSegVisiveis.forEach((al) => {
      const elegivel = alunoElegivelEletiva(al);
      if (!elegivel) {
        totalDispensadosVisivel += 1;
        const tLabel = al.turma || 'Sem Turma';
        turmasDispensadasMap.set(tLabel, (turmasDispensadasMap.get(tLabel) || 0) + 1);
        return;
      }

      totalElegiveisVisivel += 1;
      const el = limparValorPEI(al.eletiva);
      if (!el) {
        totalSemEletivaVisivel += 1;
        return;
      }
      totalComEletivaVisivel += 1;
      const chave = removerAcentosUpper(el);
      if (!mapaEletivas.has(chave)) {
        mapaEletivas.set(chave, { nome: el, chave, alunos: [] });
      }
      mapaEletivas.get(chave)!.alunos.push(al);
    });

    const eletivasLista: FrenteGrupoItem[] = Array.from(mapaEletivas.values())
      .map((g) => ({
        nome: g.nome,
        chave: g.chave,
        segmento: seg,
        qtdAlunos: g.alunos.length,
        metaSegmento: metaPorEletiva,
        diferenca: g.alunos.length - metaPorEletiva,
        percentualMeta: metaPorEletiva > 0 ? Math.round((g.alunos.length / metaPorEletiva) * 100) : 0,
        alunos: [...g.alunos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      }))
      .sort((a, b) => b.qtdAlunos - a.qtdAlunos || a.nome.localeCompare(b.nome, 'pt-BR'));

    const turmasSemEletivaNoHorario = Array.from(turmasDispensadasMap.entries())
      .map(([turma, qtdAlunos]) => ({ turma, qtdAlunos }))
      .sort((a, b) => a.turma.localeCompare(b.turma, 'pt-BR'));

    return {
      segmento: seg,
      totalAlunosSegmento: alunosSegVisiveis.length,
      totalAlunosElegiveisEletiva: totalElegiveisVisivel,
      totalAlunosComEletiva: totalComEletivaVisivel,
      totalAlunosSemEletiva: totalSemEletivaVisivel,
      totalAlunosDispensadosHorario: totalDispensadosVisivel,
      turmasSemEletivaNoHorario,
      totalEletivas: totalEletivasBase,
      metaPorEletiva,
      eletivas: eletivasLista
    };
  });

  // 4. RANKING DE PROJETO DE VIDA
  const mapaPV = new Map<
    string,
    { nome: string; chave: string; porSegmento: Record<string, number>; alunos: AlunoNormalizado[] }
  >();
  let totalComProjetoVida = 0;
  let totalSemProjetoVida = 0;

  ativosVisiveis.forEach((al) => {
    const pv = limparProjetoVida(al.projetoVida);
    if (!pv) {
      totalSemProjetoVida += 1;
      return;
    }
    totalComProjetoVida += 1;
    const chave = removerAcentosUpper(pv);
    if (!mapaPV.has(chave)) {
      mapaPV.set(chave, { nome: pv, chave, porSegmento: {}, alunos: [] });
    }
    const item = mapaPV.get(chave)!;
    if (pv.length >= item.nome.length && /[^\u0000-\u007F]/.test(pv) && !/[^\u0000-\u007F]/.test(item.nome)) {
      item.nome = pv;
    }
    item.porSegmento[al.segmento] = (item.porSegmento[al.segmento] || 0) + 1;
    item.alunos.push(al);
  });

  const projetoVidaRanking: ProjetoVidaRankingItem[] = Array.from(mapaPV.values())
    .sort((a, b) => b.alunos.length - a.alunos.length || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((item, idx) => ({
      rank: idx + 1,
      nome: item.nome,
      chave: item.chave,
      qtdTotal: item.alunos.length,
      percentualMapeados:
        totalComProjetoVida > 0 ? Math.round((item.alunos.length / totalComProjetoVida) * 1000) / 10 : 0,
      porSegmento: item.porSegmento,
      alunos: [...item.alunos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    }));

  // 5. PENDÊNCIAS CONSOLIDADAS (SEM TUTORIA, SEM CLUBE, SEM ELETIVA)
  const pendencias: PendenciaAlocacaoItem[] = [];
  let semTutorTotal = 0;
  let semClubeTotal = 0;
  let semEletivaTotal = 0;
  let multiplasPendencias = 0;

  ativosVisiveis.forEach((al) => {
    const tutorLimpo = limparValorPEI(al.tutor);
    const clubeLimpo = limparValorPEI(al.clube);
    const eletivaLimpa = limparValorPEI(al.eletiva);

    const turmaBase = normalizarCodigoTurmaBase(al.turma);
    const stTurma = turmasEletivaMap.get(turmaBase);
    const elegivelEletiva = stTurma ? stTurma.temEletivaNoHorario : true;

    const semTutor = !tutorLimpo;
    const semClube = !clubeLimpo;
    const semEletiva = elegivelEletiva && !eletivaLimpa;

    if (semTutor) semTutorTotal += 1;
    if (semClube) semClubeTotal += 1;
    if (semEletiva) semEletivaTotal += 1;

    const totalPend = (semTutor ? 1 : 0) + (semClube ? 1 : 0) + (semEletiva ? 1 : 0);
    if (totalPend > 0) {
      if (totalPend >= 2) multiplasPendencias += 1;
      pendencias.push({
        aluno: al,
        semTutor,
        semClube,
        semEletiva,
        elegivelEletiva,
        tutorLabel: tutorLimpo || 'Sem tutoria',
        clubeLabel: clubeLimpo || 'Sem clube',
        eletivaLabel: elegivelEletiva ? eletivaLimpa || 'Sem eletiva' : 'Dispensado (sem eletiva no horário)',
        totalPendencias: totalPend
      });
    }
  });

  pendencias.sort(
    (a, b) =>
      b.totalPendencias - a.totalPendencias ||
      a.aluno.turma.localeCompare(b.aluno.turma, 'pt-BR') ||
      a.aluno.nome.localeCompare(b.aluno.nome, 'pt-BR')
  );

  // Totais gerais únicos de tutores habilitados
  const tutoresUnicosSet = new Set<string>();
  const tutoresDocentesUnicosSet = new Set<string>();
  const tutoresExcecaoUnicosSet = new Set<string>();
  tutoriaPorSegmento.forEach((s) =>
    s.tutores.forEach((t) => {
      if (!t.podeSerTutor) return;
      tutoresUnicosSet.add(t.norm);
      if (t.ehExcecao) tutoresExcecaoUnicosSet.add(t.norm);
      else tutoresDocentesUnicosSet.add(t.norm);
    })
  );

  const totalClubesUnicos = clubesPorSegmento.reduce((acc, s) => acc + s.totalClubes, 0);
  const totalEletivasUnicas = eletivasPorSegmento.reduce((acc, s) => acc + s.totalEletivas, 0);
  const totalElegiveisEletiva = eletivasPorSegmento.reduce((acc, s) => acc + s.totalAlunosElegiveisEletiva, 0);
  const totalDispensadosEletiva = eletivasPorSegmento.reduce((acc, s) => acc + s.totalAlunosDispensadosHorario, 0);

  return {
    totalAtivos: ativosVisiveis.length,
    segmentosOrdenados,
    turmasEletivaMap,
    tutoriaPorSegmento,
    clubesPorSegmento,
    eletivasPorSegmento,
    projetoVidaRanking,
    totalComProjetoVida,
    totalSemProjetoVida,
    pendencias,
    usuariosTutoria,
    tutoresSemUsuario,
    nomesTutoresEmAlunos,
    resumoGeral: {
      totalTutoresUnicos: tutoresUnicosSet.size,
      totalTutoresDocentesUnicos: tutoresDocentesUnicosSet.size,
      totalTutoresExcecaoUnicos: tutoresExcecaoUnicosSet.size,
      totalClubesUnicos,
      totalEletivasUnicas,
      totalElegiveisEletiva,
      totalDispensadosEletiva,
      semTutor: semTutorTotal,
      semClube: semClubeTotal,
      semEletiva: semEletivaTotal,
      totalComAlgumaPendencia: pendencias.length,
      multiplasPendencias
    }
  };
}

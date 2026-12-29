export type DayId = 'segunda' | 'terca' | 'quarta' | 'quinta' | 'sexta';
export type PeriodId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 'almoco' | 'jantar';
export type NumericPeriodId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export type WorkShiftId = 'T1' | 'T2' | 'T3' | 'TECNICO';
export type KnowledgeAreaId = 'LGG' | 'MAT' | 'CN' | 'CH' | 'TEC' | 'OUTRAS';
export type AtpcaGroupId = 'LGG' | 'CN_MAT' | 'CH';
export type SegmentId = 'EFAF' | 'EM';

export interface PeriodDef {
  id: PeriodId | 'int1' | 'int2';
  rotulo: string;
  short: string;
  horario: string;
  startMin: number;
  endMin: number;
  tipo: 'aula' | 'intervalo' | 'refeicao';
}

export const DAYS: { id: DayId; label: string; short: string }[] = [
  { id: 'segunda', label: 'Segunda-feira', short: 'SEG' },
  { id: 'terca', label: 'Terça-feira', short: 'TER' },
  { id: 'quarta', label: 'Quarta-feira', short: 'QUA' },
  { id: 'quinta', label: 'Quinta-feira', short: 'QUI' },
  { id: 'sexta', label: 'Sexta-feira', short: 'SEX' },
];

export const PERIODS_TIMELINE: PeriodDef[] = [
  { id: 1, rotulo: '1ª Aula', short: '1ª', horario: '07:00 - 07:50', startMin: 420, endMin: 470, tipo: 'aula' },
  { id: 2, rotulo: '2ª Aula', short: '2ª', horario: '07:50 - 08:40', startMin: 470, endMin: 520, tipo: 'aula' },
  { id: 'int1', rotulo: 'Intervalo Manhã', short: 'Int.', horario: '08:40 - 08:50', startMin: 520, endMin: 530, tipo: 'intervalo' },
  { id: 3, rotulo: '3ª Aula', short: '3ª', horario: '08:50 - 09:40', startMin: 530, endMin: 580, tipo: 'aula' },
  { id: 4, rotulo: '4ª Aula', short: '4ª', horario: '09:40 - 10:30', startMin: 580, endMin: 630, tipo: 'aula' },
  { id: 5, rotulo: '5ª Aula', short: '5ª', horario: '10:30 - 11:20', startMin: 630, endMin: 680, tipo: 'aula' },
  { id: 'almoco', rotulo: 'Almoço EFAF', short: 'Almoço', horario: '11:20 - 12:20', startMin: 680, endMin: 740, tipo: 'refeicao' },
  { id: 6, rotulo: '6ª Aula', short: '6ª', horario: '12:20 - 13:10', startMin: 740, endMin: 790, tipo: 'aula' },
  { id: 7, rotulo: '7ª Aula', short: '7ª', horario: '13:10 - 14:00', startMin: 790, endMin: 840, tipo: 'aula' },
  { id: 8, rotulo: '8ª Aula (1ªT)', short: '8ª', horario: '14:20 - 15:10', startMin: 860, endMin: 910, tipo: 'aula' },
  { id: 9, rotulo: '9ª Aula (2ªT)', short: '9ª', horario: '15:10 - 16:00', startMin: 910, endMin: 960, tipo: 'aula' },
  { id: 'int2', rotulo: 'Intervalo Tarde', short: 'Int. T', horario: '16:00 - 16:10', startMin: 960, endMin: 970, tipo: 'intervalo' },
  { id: 10, rotulo: '10ª Aula (3ªT)', short: '10ª', horario: '16:10 - 17:00', startMin: 970, endMin: 1020, tipo: 'aula' },
  { id: 11, rotulo: '11ª Aula (4ªT)', short: '11ª', horario: '17:00 - 17:50', startMin: 1020, endMin: 1070, tipo: 'aula' },
  { id: 12, rotulo: '12ª Aula (5ªT)', short: '12ª', horario: '17:50 - 18:40', startMin: 1070, endMin: 1120, tipo: 'aula' },
  { id: 'jantar', rotulo: 'Jantar EM', short: 'Jantar', horario: '18:40 - 19:40', startMin: 1120, endMin: 1180, tipo: 'refeicao' },
  { id: 13, rotulo: '13ª Aula (6ªT)', short: '13ª', horario: '19:40 - 20:30', startMin: 1180, endMin: 1230, tipo: 'aula' },
  { id: 14, rotulo: '14ª Aula (7ªT)', short: '14ª', horario: '20:30 - 21:20', startMin: 1230, endMin: 1280, tipo: 'aula' },
];

export const NUMERIC_PERIODS: NumericPeriodId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
export const EFAF_DEFAULT_PERIODS: NumericPeriodId[] = [1, 2, 3, 4, 5, 6, 7];
export const EM_DEFAULT_PERIODS: NumericPeriodId[] = [8, 9, 10, 11, 12, 13, 14];

export const SHIFT_DEFINITIONS: Record<WorkShiftId, {
  id: WorkShiftId;
  label: string;
  horario: string;
  periods: NumericPeriodId[];
  mealSlot: 'almoco' | 'jantar' | null;
  requiresInstitutional: boolean;
}> = {
  T1: {
    id: 'T1',
    label: 'Turno 1 Fixo (07h00 às 16h00)',
    horario: '07:00 - 16:00',
    periods: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    mealSlot: 'almoco',
    requiresInstitutional: true,
  },
  T2: {
    id: 'T2',
    label: 'Turno 2 Fixo (12h20 às 21h21)',
    horario: '12:20 - 21:21',
    periods: [6, 7, 8, 9, 10, 11, 12, 13, 14],
    mealSlot: 'jantar',
    requiresInstitutional: true,
  },
  T3: {
    id: 'T3',
    label: 'Turno 3 Fixo / PAAC (08h50 às 17h50)',
    horario: '08:50 - 17:50',
    periods: [3, 4, 5, 6, 7, 8, 9, 10, 11],
    mealSlot: 'almoco',
    requiresInstitutional: true,
  },
  TECNICO: {
    id: 'TECNICO',
    label: 'Técnico (Sem turno fixo)',
    horario: 'Flexível (EM)',
    periods: [6, 7, 8, 9, 10, 11, 12, 13, 14],
    mealSlot: null,
    requiresInstitutional: false,
  },
};

export const AREA_LABELS: Record<KnowledgeAreaId, string> = {
  LGG: 'Linguagens e Códigos',
  MAT: 'Matemática e Tecnologia',
  CN: 'Ciências da Natureza',
  CH: 'Ciências Humanas',
  TEC: 'Itinerário Técnico',
  OUTRAS: 'Outras / Geral',
};

export const ATPCA_GROUP_LABELS: Record<AtpcaGroupId, string> = {
  LGG: 'Linguagens e Códigos',
  CN_MAT: 'Ciências da Natureza, Tecnologia e Matemática',
  CH: 'Ciências Humanas',
};

export function getAtpcaGroupForArea(area: KnowledgeAreaId): AtpcaGroupId | null {
  if (area === 'LGG') return 'LGG';
  if (area === 'CN' || area === 'MAT') return 'CN_MAT';
  if (area === 'CH') return 'CH';
  return null;
}

export interface TurmaConfig {
  id: string;
  segment: SegmentId;
  eletivaGroup: 'EF_6_7' | 'EF_8_9' | 'EM' | null;
  allowedPeriods: NumericPeriodId[];
}

export interface AllocationRequirement {
  id: string;
  turma: string;
  disciplina: string;
  professor: string;
  aulas: number;
  isEletiva: boolean;
  isExtraEletiva?: boolean;
  isTecnico: boolean;
  isPureLPorMAT: boolean;
  area: KnowledgeAreaId;
}

export interface TeacherConfig {
  id: string;
  shift: WorkShiftId;
  shiftIncompatibilityWarning?: string;
  area: KnowledgeAreaId;
  isPaac: boolean;
  isTecnico: boolean;
  efafAulas: number;
  emAulas: number;
  totalAulas: number;
  participatesAtpcg: boolean;
  participatesAtpca: boolean;
  participatesAlinhamento: boolean;
  participatesTutoria: boolean;
  participatesIntervaloDirigido: boolean;
}

export interface ParsedAttribution {
  turmas: TurmaConfig[];
  teachers: TeacherConfig[];
  allocations: AllocationRequirement[];
  warnings: string[];
  rawTotalAulas: number;
}

export type SalaAmbienteTipo = 'TEMATICA' | 'INFORMATICA' | 'QUADRA' | 'LABORATORIO' | 'MULTIPLA';

export interface SalaAmbienteConfig {
  id: string;
  nome: string;
  tipo: SalaAmbienteTipo;
  areasPreferenciais: KnowledgeAreaId[];
  disciplinasPreferenciais: string[];
  exclusiva: boolean;
  ativa: boolean;
  capacidadeSimultanea: number;
}

export const DEFAULT_SALAS_AMBIENTES: SalaAmbienteConfig[] = [
  {
    id: '01 EXA',
    nome: 'Sala 01 · Exatas / Matemática',
    tipo: 'TEMATICA',
    areasPreferenciais: ['MAT'],
    disciplinasPreferenciais: ['MATEMÁTICA', 'FUND. MATEMÁTICA', 'EDUC. FINANCEIRA', 'ED. FINANCEIRA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '02 EXA',
    nome: 'Sala 02 · Ciências / Biologia / Exatas',
    tipo: 'LABORATORIO',
    areasPreferenciais: ['CN', 'MAT'],
    disciplinasPreferenciais: ['CIÊNCIAS', 'BIOLOGIA', 'PRÁTICAS EXPERIMENTAIS', 'APROF BIO'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '03 HUM',
    nome: 'Sala 03 · Humanas (Geografia / História)',
    tipo: 'TEMATICA',
    areasPreferenciais: ['CH', 'OUTRAS'],
    disciplinasPreferenciais: ['GEOGRAFIA', 'HISTÓRIA', 'FILOSOFIA', 'SOCIOLOGIA', 'PROJETO DE VIDA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '04 HUM',
    nome: 'Sala 04 · Humanas (História / PV)',
    tipo: 'TEMATICA',
    areasPreferenciais: ['CH', 'OUTRAS'],
    disciplinasPreferenciais: ['HISTÓRIA', 'GEOGRAFIA', 'PROJETO DE VIDA', 'ATUALIDADES'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '05 HUM',
    nome: 'Sala 05 · Humanas',
    tipo: 'TEMATICA',
    areasPreferenciais: ['CH', 'OUTRAS'],
    disciplinasPreferenciais: ['GEOGRAFIA', 'HISTÓRIA', 'APROF. FILOSOFIA', 'APROF. GEOGRAFIA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '06 LGG',
    nome: 'Sala 06 · Arte e Linguagens',
    tipo: 'TEMATICA',
    areasPreferenciais: ['LGG'],
    disciplinasPreferenciais: ['ARTE', 'LINGUA PORTUGUESA', 'PORTUGUÊS'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '07 LGG',
    nome: 'Sala 07 · Língua Portuguesa',
    tipo: 'TEMATICA',
    areasPreferenciais: ['LGG'],
    disciplinasPreferenciais: ['LINGUA PORTUGUESA', 'PORTUGUÊS', 'FUND. LINGUA PORTUGUESA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '08 LGG',
    nome: 'Sala 08 · Língua Portuguesa',
    tipo: 'TEMATICA',
    areasPreferenciais: ['LGG'],
    disciplinasPreferenciais: ['LINGUA PORTUGUESA', 'PORTUGUÊS', 'FUND. LINGUA PORTUGUESA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '09 EXA',
    nome: 'Sala 09 · Ciências / Física / Química',
    tipo: 'LABORATORIO',
    areasPreferenciais: ['CN', 'MAT'],
    disciplinasPreferenciais: ['CIÊNCIAS', 'FÍSICA', 'QUÍMICA', 'APROF. QUI'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '10 INFO',
    nome: 'Sala 10 · Informática I (Plataforma / Redação / Digital)',
    tipo: 'INFORMATICA',
    areasPreferenciais: ['LGG', 'MAT', 'TEC', 'OUTRAS'],
    disciplinasPreferenciais: [
      'LÍNGUA INGLESA',
      'INGLÊS',
      'MATEMÁTICA',
      'REDAÇÃO E LEITURA',
      'CARREIRA E COMPETENCIA',
      'ARTE E MIDIAS DIGITAIS',
      'PLANEJAMENTO',
    ],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '11 INFO',
    nome: 'Sala 11 · Informática II (Plataforma Inglês / Matemática)',
    tipo: 'INFORMATICA',
    areasPreferenciais: ['LGG', 'MAT', 'TEC'],
    disciplinasPreferenciais: ['LÍNGUA INGLESA', 'INGLÊS', 'MATEMÁTICA', 'REDAÇÃO E LEITURA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '12 EXA',
    nome: 'Sala 12 · Matemática / Ed. Financeira',
    tipo: 'TEMATICA',
    areasPreferenciais: ['MAT'],
    disciplinasPreferenciais: ['MATEMÁTICA', 'FUND. MATEMÁTICA', 'EDUC. FINANCEIRA', 'ED. FINANCEIRA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '14 ACESSA',
    nome: 'Sala 14 · Acessa Escola / Tecnologia',
    tipo: 'INFORMATICA',
    areasPreferenciais: ['TEC', 'MAT'],
    disciplinasPreferenciais: ['TEC E INOVAÇÃO', 'TECNOLOGIA', 'AUTOMAÇÃO LOGÍSTICA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '15 EXA',
    nome: 'Sala 15 · Matemática / Exatas',
    tipo: 'TEMATICA',
    areasPreferenciais: ['MAT'],
    disciplinasPreferenciais: ['MATEMÁTICA', 'FUND. MATEMÁTICA'],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '16 HUM',
    nome: 'Sala 16 · Humanas / Itinerário Técnico',
    tipo: 'TEMATICA',
    areasPreferenciais: ['CH', 'TEC', 'OUTRAS'],
    disciplinasPreferenciais: [
      'HISTÓRIA',
      'PROJETO DE VIDA',
      'LOG REVERSA',
      'FUND. DA LOGÍSTICA',
      'TRANSPORTES E DISTRIB',
      'COMPRAS E SUPRIM',
      'COMERCIO EXTERIOR',
      'PLAN E ORG DE ESTOQUES',
      'PROJ MULTDISCIPLINAR',
      'FUND. P/ VIDA PROFISSIONAL',
      'LID E ORATÓRIA',
    ],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1,
  },
  {
    id: '17 ED. FÍSICA',
    nome: 'Quadra / Sala 17 · Educação Física',
    tipo: 'QUADRA',
    areasPreferenciais: ['LGG'],
    disciplinasPreferenciais: ['ED. FÍSICA', 'EDUCAÇÃO FÍSICA'],
    exclusiva: true,
    ativa: true,
    capacidadeSimultanea: 1,
  },
];

export type RegraSalaModo = 'TODAS' | 'POR_SEMANA';

export interface RegraSalaDisciplina {
  id: string;
  nome: string;
  disciplinas: string[];
  exactMatch?: boolean;
  salaIds: string[];
  modo: RegraSalaModo;
  minAulasSemana: number;
  maxAulasSemana: number;
  ativa: boolean;
}

export const DEFAULT_REGRAS_SALA_DISCIPLINA: RegraSalaDisciplina[] = [
  {
    id: 'regra-ingles-info',
    nome: 'Inglês · Plataforma Educacional (100% nas salas 10/11 INFO)',
    disciplinas: ['LÍNGUA INGLESA', 'INGLÊS'],
    exactMatch: true,
    salaIds: ['10 INFO', '11 INFO'],
    modo: 'TODAS',
    minAulasSemana: 1,
    maxAulasSemana: 10,
    ativa: true,
  },
  {
    id: 'regra-matematica-info',
    nome: 'Matemática · Plataforma Educacional (1 a 2 aulas/semana por turma em 10/11 INFO)',
    disciplinas: ['MATEMÁTICA'],
    exactMatch: true,
    salaIds: ['10 INFO', '11 INFO'],
    modo: 'POR_SEMANA',
    minAulasSemana: 1,
    maxAulasSemana: 2,
    ativa: true,
  },
];

export interface RoomRuleAuditItem {
  regraId: string;
  nome: string;
  modo: RegraSalaModo;
  salaIds: string[];
  totalAulasMatched: number;
  aulasInTargetRooms: number;
  turmasComMinOk: number;
  turmasTotais: number;
  violations: string[];
  ok: boolean;
}

export type TecnicoRoomMode = 'LIVRE' | 'UMA_SALA' | 'DUAS_SALAS';

export interface SolverOptions {
  turmas: TurmaConfig[];
  teachers: TeacherConfig[];
  allocations: AllocationRequirement[];
  atpcaDays: Partial<Record<AtpcaGroupId, DayId>>;
  preferDoubles: boolean;
  avoidPureLpMatThuFri: boolean;
  clusterTecnicoDays: boolean;
  salas?: SalaAmbienteConfig[];
  regrasSalas?: RegraSalaDisciplina[];
  useSalasAmbientes?: boolean;
  tecnicoRoomMode?: TecnicoRoomMode;
  forceSameTecnicoRoom?: boolean;
  tecnicoRoomId?: string;
  tecnicoRoomId2?: string;
  lockedSlots?: ScheduledSlot[];
  seed?: number;
  restarts?: number;
}

export type SlotKind =
  | 'AULA'
  | 'ELETIVA'
  | 'ATPCG'
  | 'ATPCA'
  | 'ALINHAMENTO'
  | 'TUTORIA'
  | 'INTERVALO_DIRIGIDO'
  | 'ALMOCO';

export interface ScheduledSlot {
  id: string;
  dia: DayId;
  periodoId: PeriodId;
  turma: string;
  professor: string;
  disciplina: string;
  kind: SlotKind;
  sala?: string;
  locked?: boolean;
  isDoubleStart?: boolean;
  isDoubleEnd?: boolean;
  isTecnico?: boolean;
  area?: KnowledgeAreaId;
  atpcaGroup?: AtpcaGroupId;
}

export interface UnplacedBlock {
  allocationId: string;
  turma: string;
  disciplina: string;
  professor: string;
  aulasFaltantes: number;
  motivo: string;
}

export interface LunchBreakResult {
  period: PeriodId | null;
  maxContinuousFreeMin: number;
  windowLabel: string;
  ok: boolean;
  eatsMinutes: number;
  eatenActivityKind: SlotKind | null;
}

export interface TeacherLunchAudit {
  professor: string;
  shift: WorkShiftId;
  perDay: Record<DayId, {
    maxContinuousFreeMin: number;
    windowLabel: string;
    ok: boolean;
    eatsMinutes: number;
    eatenActivityKind: SlotKind | null;
    hasTutoria: boolean;
    hasIntervaloDirigido: boolean;
  }>;
  allDaysOk: boolean;
}

export interface PaacAuditDetail {
  professor: string;
  atpcaGroup: AtpcaGroupId;
  day: DayId;
  in67: boolean;
  in89: boolean;
  ok: boolean;
}

export interface TecnicoTeacherAudit {
  professor: string;
  totalAulas: number;
  daysUsed: number;
  minDaysPossible: number;
  dayBreakdown: Array<{
    dia: DayId;
    aulas: number;
    blocksCount: number;
    gaps: number;
    turmas: string[];
  }>;
  maxBlockSize: number;
  totalGaps: number;
  ok: boolean;
}

export interface TecnicoFirstPeriodsAudit {
  ok: number;
  total: number;
  violations: string[];
  turmasChecked: string[];
}

export interface ScheduleAudit {
  totalExpectedAulas: number;
  totalPlacedAulas: number;
  unplacedCount: number;
  teacherConflicts: string[];
  turmaConflicts: string[];
  doubleLessonRatio: number;
  eligibleDoubleAulas: number;
  actualDoubleAulas: number;
  pureLpMatThuFriCount: number;
  pureLpMatTotalCount: number;
  tecnicoDaysUsed: DayId[];
  tecnicoLessonsByDay: Record<DayId, number>;
  tecnicoTeacherCompliance: {
    ok: number;
    total: number;
    totalDaysUsed: number;
    totalMinDaysPossible: number;
    totalGaps: number;
    exemptFixedShiftProfs: string[];
    details: TecnicoTeacherAudit[];
  };
  tecnicoFirstPeriodsCompliance: TecnicoFirstPeriodsAudit;
  atpcgCompliance: { ok: number; total: number; morningCount: number; afternoonCount: number };
  atpcaDistinctDaysOk: boolean;
  atpcaByGroup: Record<string, { day: DayId; morningCount: number; afternoonCount: number; totalProfs: number }>;
  paacCompliance: { ok: number; total: number; details: PaacAuditDetail[] };
  fixedShiftCompliance: { ok: number; total: number; violations: string[] };
  alinhamentoCompliance: { ok: number; total: number; sexta7Count: number; sexta8Count: number };
  tutoriaCompliance: { ok: number; total: number };
  intervaloDirigidoCompliance: { ok: number; total: number; waivedProfs: string[] };
  lunchCompliance: {
    ok: number;
    total: number;
    formacaoTrimmedCount: number;
    tutIntTrimmedCount: number;
    details: TeacherLunchAudit[];
  };
  roomConflicts: string[];
  roomCompliance: {
    assignedCount: number;
    totalRegularCount: number;
    unroutedCount: number;
    utilizationByRoom: Array<{
      sala: string;
      nome: string;
      slotsCount: number;
      conflictCount: number;
    }>;
  };
  roomRuleCompliance: RoomRuleAuditItem[];
  teacherGapsTotal: number;
}

export interface GeneratedTimetable {
  slots: ScheduledSlot[];
  unplaced: UnplacedBlock[];
  audit: ScheduleAudit;
  score: number;
  seedUsed: number;
}

function normStr(v: string): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function inferSegmentFromTurma(turma: string): SegmentId {
  const clean = turma.trim().toUpperCase();
  if (/^[6789]/.test(clean)) return 'EFAF';
  return 'EM';
}

export function inferEletivaSegment(turma: string): 'EF_6_7' | 'EF_8_9' | 'EM' | null {
  const clean = turma.trim().toUpperCase();
  if (/^[67]/.test(clean)) return 'EF_6_7';
  if (/^[89]/.test(clean)) return 'EF_8_9';
  return 'EM';
}

export function isTecnicoDiscipline(disc: string): boolean {
  const d = normStr(disc);
  return (
    d.includes('LOGISTICA') ||
    d.includes('LOG REVERSA') ||
    d.includes('ESTOQUE') ||
    d.includes('CARREIRA') ||
    d.includes('TRANSPORTES') ||
    d.includes('COMPRAS') ||
    d.includes('COMERCIO EXTERIOR') ||
    d.includes('AUTOMACAO') ||
    d.includes('MULTDISCIPLINAR') ||
    d.includes('MULTIDISCIPLINAR') ||
    d.includes('VIDA PROFISSIONAL') ||
    d.includes('ORATORIA')
  );
}

export function hasFixedShift(teacher: Pick<TeacherConfig, 'shift'>): boolean {
  return teacher.shift === 'T1' || teacher.shift === 'T2' || teacher.shift === 'T3';
}

export function requiresTecnicoClosedBlocks(
  teacher: Pick<TeacherConfig, 'shift' | 'isTecnico'> | undefined
): boolean {
  if (!teacher) return false;
  return teacher.shift === 'TECNICO';
}

export function isTecnicoTurma(turmaId: string, allocations: AllocationRequirement[]): boolean {
  const clean = String(turmaId || '').trim().toUpperCase();
  if (/^[123][A-Z]*T$/.test(clean)) return true;
  return allocations.some((a) => a.turma === turmaId && a.isTecnico);
}

export function isTecnicoFirstPeriodDiscipline(disc: string, area?: KnowledgeAreaId): boolean {
  const d = normStr(disc);
  if (!d) return false;

  // 1. Projeto de Vida
  if (
    d.includes('PROJETO DE VIDA') ||
    d.includes('PROJ DE VIDA') ||
    d.includes('PROJ. DE VIDA') ||
    d === 'PV'
  ) {
    return true;
  }

  // 2. Eletiva
  if (d.includes('ELETIVA')) {
    return true;
  }

  // 3. Orientação de Estudos de Matemática / Português (incluindo nomenclatura FUND. MATEMÁTICA / FUND. LINGUA PORTUGUESA)
  const isOrientacaoEstudos =
    d.includes('ORIENTACAO DE ESTUDO') ||
    d.includes('ORIENT. ESTUDO') ||
    d.includes('ORIENT ESTUDO') ||
    /^O\.?\s*E\.?(\b|\s|-)/.test(d);

  const isMat = d.includes('MATEM') || /\bMAT\b/.test(d);
  const isPort =
    d.includes('PORTUGU') ||
    d.includes('LINGUA PORT') ||
    /\bPORT\b/.test(d) ||
    /\bLP\b/.test(d);

  if (isOrientacaoEstudos && (isMat || isPort || area === 'MAT' || area === 'LGG')) {
    return true;
  }

  if ((d.includes('FUND.') || d.includes('FUNDAMENTOS')) && (isMat || isPort)) {
    return true;
  }

  return false;
}

export function isPureLpOrMatDiscipline(disc: string): boolean {
  const d = normStr(disc);
  return d === 'LINGUA PORTUGUESA' || d === 'MATEMATICA';
}

export function inferAreaFromDiscAndProf(disc: string, prof: string): KnowledgeAreaId {
  const d = normStr(disc);
  const p = normStr(prof);

  if (isTecnicoDiscipline(disc) || p.startsWith('TEC ') || p.includes('LOGISTICA')) {
    return 'TEC';
  }
  if (
    p.startsWith('LETRAS') ||
    p.startsWith('ARTE') ||
    p.startsWith('ED FIS') ||
    d.includes('PORTUGUESA') ||
    d.includes('INGLES') ||
    d.includes('ARTE') ||
    d.includes('ED. FISICA') ||
    d.includes('ED FISICA') ||
    d.includes('REDACAO') ||
    d.includes('ORATORIA')
  ) {
    return 'LGG';
  }
  if (
    p.startsWith('MAT') ||
    p.startsWith('TECN') ||
    d.includes('MATEMATICA') ||
    d.includes('EDUC. FINANCEIRA') ||
    d.includes('TEC E INOVACAO')
  ) {
    return 'MAT';
  }
  if (
    p.startsWith('CIE') ||
    p.startsWith('BIO') ||
    p.startsWith('FIS') ||
    p.startsWith('QUI') ||
    d.includes('CIENCIAS') ||
    d.includes('BIOLOGIA') ||
    d.includes('FISICA') ||
    d.includes('QUIMICA')
  ) {
    return 'CN';
  }
  if (
    p.startsWith('HUM') ||
    d.includes('HISTORIA') ||
    d.includes('GEOGRAFIA') ||
    d.includes('FILOSOFIA') ||
    d.includes('SOCIOLOGIA') ||
    d.includes('ATUALIDADES')
  ) {
    return 'CH';
  }
  return 'OUTRAS';
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function autoAssignTecnicoTeacher(disc: string, turma: string): string {
  const t = turma.trim().toUpperCase();
  const d = normStr(disc);
  if (t === '3AT') {
    if (d.includes('TRANSPORTES') || d.includes('COMPRAS') || d.includes('COMERCIO')) return 'TEC LOG 02';
    return 'TEC LOG 03';
  }
  if (t === '2AT') return 'TEC LOG 01';
  if (t === '1AT' || t === '1BT') return 'TEC GESTÃO 01';
  if (t === '2B') return 'TEC ORATÓRIA 01';
  return 'TEC 01';
}

export function parseAtribuicaoCsv(csvText: string): ParsedAttribution {
  const cleanText = String(csvText || '').replace(/^\uFEFF/, '');
  const rawLines = cleanText
    .split(/\r?\n/)
    .filter((l) => l.replace(/[;,\s]/g, '').length > 0);

  if (rawLines.length < 3) {
    throw new Error('Planilha inválida ou vazia. Verifique o formato CSV delimitado por ";"');
  }

  const delimiter = rawLines[0].includes(';') ? ';' : ',';
  const headerCols = splitCsvLine(rawLines[0], delimiter);

  const turmaCols: { colIdx: number; name: string }[] = [];
  let extraEletivaColStart = -1;
  for (let c = 1; c < headerCols.length; c++) {
    const h = headerCols[c].trim();
    const hUp = normStr(h);
    if (!h) continue;
    if (hUp.startsWith('TOTAL') || hUp.startsWith('CALCULO')) {
      break;
    }
    turmaCols.push({ colIdx: c, name: h.toUpperCase() });
  }

  if (turmaCols.length === 0) {
    throw new Error('Não foi possível identificar as colunas de turmas no cabeçalho da planilha.');
  }

  const lastTurmaCol = turmaCols[turmaCols.length - 1].colIdx;
  const warnings: string[] = [];
  const allocations: AllocationRequirement[] = [];
  let rawTotalAulas = 0;

  let i = 1;
  while (i < rawLines.length) {
    const row1 = splitCsvLine(rawLines[i], delimiter);
    const discRaw = (row1[0] || '').trim();
    const discNorm = normStr(discRaw);

    if (!discRaw || discNorm === 'TOTAL' || discNorm.startsWith('TOTAL ')) {
      i++;
      continue;
    }

    const nextRow = i + 1 < rawLines.length ? splitCsvLine(rawLines[i + 1], delimiter) : [];
    const nextCol0 = (nextRow[0] || '').trim();
    const hasTeacherRow = nextRow.length > 0 && nextCol0 === '';

    for (let c = lastTurmaCol + 1; c < Math.max(row1.length, nextRow.length); c++) {
      if (normStr(row1[c] || '').includes('ELETIV') || normStr(nextRow[c] || '').includes('ELETIV')) {
        extraEletivaColStart = c;
        break;
      }
    }

    const isEletiva = discNorm === 'ELETIVA' || discNorm === 'ELETIVAS';
    const isTec = isTecnicoDiscipline(discRaw);

    for (const tc of turmaCols) {
      const aulas = parseInt(row1[tc.colIdx] || '0', 10) || 0;
      if (aulas <= 0) continue;

      let prof = hasTeacherRow ? (nextRow[tc.colIdx] || '').trim() : '';
      if (!prof) {
        if (isTec) {
          prof = autoAssignTecnicoTeacher(discRaw, tc.name);
        } else {
          prof = `SEM PROF (${tc.name})`;
          warnings.push(`Disciplina "${discRaw}" na turma ${tc.name} sem professor definido — atribuído placeholder "${prof}".`);
        }
      }

      rawTotalAulas += aulas;
      allocations.push({
        id: `alloc-${tc.name}-${discNorm.replace(/\W+/g, '_')}-${prof.replace(/\W+/g, '_')}-${allocations.length}`,
        turma: tc.name,
        disciplina: discRaw,
        professor: prof.toUpperCase(),
        aulas,
        isEletiva,
        isTecnico: isTec,
        isPureLPorMAT: isPureLpOrMatDiscipline(discRaw),
        area: inferAreaFromDiscAndProf(discRaw, prof),
      });
    }

    if (isEletiva && hasTeacherRow) {
      const searchStart = extraEletivaColStart > 0 ? extraEletivaColStart : lastTurmaCol + 5;
      for (let c = searchStart; c < Math.max(row1.length, nextRow.length); c++) {
        const extraAulas = parseInt(row1[c] || '0', 10) || 0;
        const extraProf = (nextRow[c] || '').trim().toUpperCase();
        if (extraAulas > 0 && extraProf) {
          const alreadyInEmEletiva = allocations.some(
            (a) => a.isEletiva && inferSegmentFromTurma(a.turma) === 'EM' && a.professor === extraProf
          );
          if (alreadyInEmEletiva) {
            warnings.push(
              `Professor "${extraProf}" aparece duplicado na Eletiva do Ensino Médio (coluna extra); consolidado em uma única turma mista simultânea de Eletiva EM.`
            );
            continue;
          }
          allocations.push({
            id: `alloc-EXTRA_EM-${extraProf.replace(/\W+/g, '_')}-${allocations.length}`,
            turma: `ELETIVA_EM_EXTRA_${c}`,
            disciplina: 'ELETIVA',
            professor: extraProf,
            aulas: extraAulas,
            isEletiva: true,
            isExtraEletiva: true,
            isTecnico: false,
            isPureLPorMAT: false,
            area: inferAreaFromDiscAndProf('ELETIVA', extraProf),
          });
        }
      }
    }

    i += hasTeacherRow ? 2 : 1;
  }

  const profStats = new Map<string, {
    efaf: number;
    em: number;
    tecnicoCount: number;
    total: number;
    areas: Record<KnowledgeAreaId, number>;
  }>();

  for (const a of allocations) {
    const cur = profStats.get(a.professor) || {
      efaf: 0,
      em: 0,
      tecnicoCount: 0,
      total: 0,
      areas: { LGG: 0, MAT: 0, CN: 0, CH: 0, TEC: 0, OUTRAS: 0 },
    };
    if (a.isExtraEletiva) {
      cur.em += a.aulas;
    } else if (inferSegmentFromTurma(a.turma) === 'EFAF') {
      cur.efaf += a.aulas;
    } else {
      cur.em += a.aulas;
    }
    if (a.isTecnico) cur.tecnicoCount += a.aulas;
    cur.total += a.aulas;
    cur.areas[a.area] = (cur.areas[a.area] || 0) + a.aulas;
    profStats.set(a.professor, cur);
  }

  const teachers: TeacherConfig[] = [];
  for (const [prof, st] of Array.from(profStats.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const isTecProf = st.tecnicoCount === st.total || prof.startsWith('TEC ');
    const isPaac = !isTecProf && /\bP$/i.test(prof);

    let bestArea: KnowledgeAreaId = inferAreaFromDiscAndProf('', prof);
    if (bestArea === 'OUTRAS') {
      let bestVal = -1;
      (Object.keys(st.areas) as KnowledgeAreaId[]).forEach((ar) => {
        if (ar !== 'OUTRAS' && st.areas[ar] > bestVal) {
          bestVal = st.areas[ar];
          bestArea = ar;
        }
      });
    }

    // Turno estritamente fixo para todos os não-técnicos (T1, T2 ou T3)
    let shift: WorkShiftId = 'T1';
    let shiftIncompatibilityWarning: string | undefined;

    if (isTecProf) {
      shift = 'TECNICO';
    } else if (isPaac) {
      shift = 'T3';
    } else if (st.efaf === 0 && st.em > 0) {
      shift = 'T2';
    } else if (st.efaf > 0 && st.em === 0) {
      shift = 'T1';
    } else if (st.efaf > 0 && st.em > 0) {
      if (st.em <= 10 && st.efaf <= 30) {
        shift = 'T1';
      } else if (st.efaf <= 10 && st.em <= 30) {
        shift = 'T2';
      } else {
        // Escolher turno fixo mais próximo e alertar Direção sobre excedente
        shift = st.em > st.efaf ? 'T2' : 'T1';
        const capContra = 10;
        const contraUsado = shift === 'T2' ? st.efaf : st.em;
        shiftIncompatibilityWarning = `Turno fixo ${shift} comporta no máximo ${capContra} aulas no contra-turno (possui ${st.efaf} EFAF + ${st.em} EM, excedente de ${contraUsado - capContra} aulas). Ajuste a atribuição na aba Planilha ou altere o horário da turma.`;
        warnings.push(`${prof}: ${shiftIncompatibilityWarning}`);
      }
    }

    teachers.push({
      id: prof,
      shift,
      shiftIncompatibilityWarning,
      area: isTecProf ? 'TEC' : bestArea,
      isPaac,
      isTecnico: isTecProf,
      efafAulas: st.efaf,
      emAulas: st.em,
      totalAulas: st.total,
      participatesAtpcg: !isTecProf,
      participatesAtpca: !isTecProf && getAtpcaGroupForArea(isTecProf ? 'TEC' : bestArea) !== null,
      participatesAlinhamento: !isTecProf,
      participatesTutoria: !isTecProf,
      participatesIntervaloDirigido: !isTecProf,
    });
  }

  const turmas: TurmaConfig[] = turmaCols.map((tc) => {
    const seg = inferSegmentFromTurma(tc.name);
    const hasEletiva = allocations.some((a) => a.turma === tc.name && a.isEletiva);
    return {
      id: tc.name,
      segment: seg,
      eletivaGroup: hasEletiva ? inferEletivaSegment(tc.name) : null,
      allowedPeriods: seg === 'EFAF' ? [...EFAF_DEFAULT_PERIODS] : [...EM_DEFAULT_PERIODS],
    };
  });

  if (turmas.some((t) => allocations.some((a) => a.isTecnico && a.turma === t.id))) {
    warnings.push(
      'Disciplinas do Itinerário Técnico sem docente nomeado na planilha foram agrupadas em docentes técnicos (TEC LOG 01/02/03, TEC GESTÃO 01, TEC ORATÓRIA 01) — editável na aba Planilha & Turnos.'
    );
  }

  return {
    turmas,
    teachers,
    allocations,
    warnings,
    rawTotalAulas,
  };
}

function createRng(seed: number) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const CLOCK_INTERVALS: Record<PeriodId, [number, number]> = {
  1: [420, 470],
  2: [470, 520],
  3: [530, 580],
  4: [580, 630],
  5: [630, 680],
  almoco: [680, 740],
  6: [740, 790],
  7: [790, 840],
  8: [860, 910],
  9: [910, 960],
  10: [970, 1020],
  11: [1020, 1070],
  12: [1070, 1120],
  jantar: [1120, 1180],
  13: [1180, 1230],
  14: [1230, 1280],
};

function formatMin(m: number): string {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const NON_CLASS_TRIMMABLE_KINDS = new Set<SlotKind>([
  'TUTORIA',
  'INTERVALO_DIRIGIDO',
  'ATPCG',
  'ATPCA',
  'ALINHAMENTO',
]);

const FORMACAO_KINDS = new Set<SlotKind>(['ATPCG', 'ATPCA', 'ALINHAMENTO']);

export function getAllowedMealPeriods(shift: WorkShiftId): PeriodId[] {
  if (shift === 'T2') return ['jantar', 12, 13, 11, 10];
  if (shift === 'T1' || shift === 'T3') return ['almoco', 5, 6, 7, 4];
  return [];
}

export function pickBestMealSlotForDay(
  teacher: TeacherConfig,
  occupiedWithoutMeal: Set<PeriodId>,
  slotKinds?: Map<PeriodId, SlotKind>
): LunchBreakResult {
  if (teacher.shift === 'TECNICO') {
    return {
      period: null,
      maxContinuousFreeMin: 60,
      windowLabel: 'Flexível (Técnico)',
      ok: true,
      eatsMinutes: 0,
      eatenActivityKind: null,
    };
  }

  const def = SHIFT_DEFINITIONS[teacher.shift];
  const shiftMinStart = def.id === 'T2' ? 740 : def.id === 'T3' ? 530 : 420;
  const shiftMinEnd = def.id === 'T2' ? 1280 : def.id === 'T3' ? 1070 : 960;

  const busyItems: Array<{ p: PeriodId; start: number; end: number; kind: SlotKind }> = [];
  occupiedWithoutMeal.forEach((p) => {
    const iv = CLOCK_INTERVALS[p];
    if (!iv) return;
    const kind: SlotKind =
      slotKinds?.get(p) ?? (p === 'almoco' || p === 'jantar' ? 'TUTORIA' : 'AULA');
    busyItems.push({ p, start: iv[0], end: iv[1], kind });
  });
  busyItems.sort((a, b) => a.start - b.start);

  const gaps: [number, number][] = [];
  let cursor = shiftMinStart;
  for (const b of busyItems) {
    if (b.end <= shiftMinStart || b.start >= shiftMinEnd) continue;
    const clampedStart = Math.max(shiftMinStart, b.start);
    const clampedEnd = Math.min(shiftMinEnd, b.end);
    if (clampedStart > cursor) {
      gaps.push([cursor, clampedStart]);
    }
    cursor = Math.max(cursor, clampedEnd);
  }
  if (cursor < shiftMinEnd) {
    gaps.push([cursor, shiftMinEnd]);
  }

  const nearMealPeriods = getAllowedMealPeriods(teacher.shift);
  let bestCandidate: {
    period: PeriodId;
    span: [number, number];
    eatsMinutes: number;
    eatenActivityKind: SlotKind | null;
    score: number;
  } | null = null;

  nearMealPeriods.forEach((p, priorityIdx) => {
    if (occupiedWithoutMeal.has(p)) return;
    const iv = CLOCK_INTERVALS[p];
    if (!iv) return;
    const containingGap = gaps.find((g) => g[0] <= iv[0] && g[1] >= iv[1]) || iv;
    const gapDur = containingGap[1] - containingGap[0];
    const priorityScore = (nearMealPeriods.length - priorityIdx) * 300;

    // Tier 0: 60+ min totalmente livres sem comer nenhuma atividade
    if (gapDur >= 60) {
      let win: [number, number];
      if (iv[1] - iv[0] >= 60) {
        win = [iv[0], iv[1]];
      } else if (iv[0] + 60 <= containingGap[1]) {
        win = [iv[0], iv[0] + 60];
      } else {
        win = [containingGap[1] - 60, containingGap[1]];
      }
      const sc = 10000 + priorityScore + Math.min(gapDur, 120);
      if (!bestCandidate || sc > bestCandidate.score) {
        bestCandidate = {
          period: p,
          span: win,
          eatsMinutes: 0,
          eatenActivityKind: null,
          score: sc,
        };
      }
      return;
    }

    // Tier 1 / Tier 2: Gap livre de 50..59 min + comer até 10 min de UMA atividade sem aula adjacente
    // NUNCA comer horário de aula (AULA / ELETIVA)!
    if (gapDur >= 50) {
      const need = 60 - gapDur;
      if (need > 10) return;

      // Extensão à direita
      const rightBusy = busyItems.find((b) => b.start === containingGap[1]);
      if (
        rightBusy &&
        NON_CLASS_TRIMMABLE_KINDS.has(rightBusy.kind) &&
        containingGap[1] + need <= shiftMinEnd &&
        containingGap[1] + need <= rightBusy.end
      ) {
        const isTutOrInt = rightBusy.kind === 'TUTORIA' || rightBusy.kind === 'INTERVALO_DIRIGIDO';
        const tierBase = isTutOrInt ? 5000 : 1000;
        const sc = tierBase + priorityScore - need;
        if (!bestCandidate || sc > bestCandidate.score) {
          bestCandidate = {
            period: p,
            span: [containingGap[0], containingGap[1] + need],
            eatsMinutes: need,
            eatenActivityKind: rightBusy.kind,
            score: sc,
          };
        }
      }

      // Extensão à esquerda
      const leftBusy = busyItems.find((b) => b.end === containingGap[0]);
      if (
        leftBusy &&
        NON_CLASS_TRIMMABLE_KINDS.has(leftBusy.kind) &&
        containingGap[0] - need >= shiftMinStart &&
        containingGap[0] - need >= leftBusy.start
      ) {
        const isTutOrInt = leftBusy.kind === 'TUTORIA' || leftBusy.kind === 'INTERVALO_DIRIGIDO';
        const tierBase = isTutOrInt ? 5000 : 1000;
        const sc = tierBase + priorityScore - need;
        if (!bestCandidate || sc > bestCandidate.score) {
          bestCandidate = {
            period: p,
            span: [containingGap[0] - need, containingGap[1]],
            eatsMinutes: need,
            eatenActivityKind: leftBusy.kind,
            score: sc,
          };
        }
      }
    }
  });

  if (bestCandidate !== null) {
    const picked: {
      period: PeriodId;
      span: [number, number];
      eatsMinutes: number;
      eatenActivityKind: SlotKind | null;
      score: number;
    } = bestCandidate;
    return {
      period: picked.period,
      maxContinuousFreeMin: picked.span[1] - picked.span[0],
      windowLabel: `${formatMin(picked.span[0])}–${formatMin(picked.span[1])}`,
      ok: true,
      eatsMinutes: picked.eatsMinutes,
      eatenActivityKind: picked.eatenActivityKind,
    };
  }

  // Fallback informativo caso nenhuma janela de 60 min perto da refeição esteja disponível
  const longestGap = gaps.reduce<[number, number]>(
    (acc, g) => (g[1] - g[0] > acc[1] - acc[0] ? g : acc),
    [0, 0]
  );
  const maxDur = longestGap[1] - longestGap[0];
  return {
    period: null,
    maxContinuousFreeMin: maxDur,
    windowLabel:
      maxDur > 0
        ? `${formatMin(longestGap[0])}–${formatMin(longestGap[1])} ${maxDur >= 60 ? '(fora janela)' : '(<60m)'}`
        : 'Sem janela',
    ok: false,
    eatsMinutes: 0,
    eatenActivityKind: null,
  };
}

export function computeTeacherDayLunchBreak(
  teacher: TeacherConfig,
  occupiedPeriods: Set<PeriodId>,
  slotKinds?: Map<PeriodId, SlotKind>
): {
  maxContinuousFreeMin: number;
  windowLabel: string;
  ok: boolean;
  eatsMinutes: number;
  eatenActivityKind: SlotKind | null;
} {
  const res = pickBestMealSlotForDay(teacher, occupiedPeriods, slotKinds);
  return {
    maxContinuousFreeMin: res.maxContinuousFreeMin,
    windowLabel: res.windowLabel,
    ok: res.ok,
    eatsMinutes: res.eatsMinutes,
    eatenActivityKind: res.eatenActivityKind,
  };
}

function isConsecutivePairAllowed(p1: NumericPeriodId, p2: NumericPeriodId, strictNoBreak = false): boolean {
  if (p2 !== p1 + 1) return false;
  if (p1 === 5 && p2 === 6) return false;
  if (p1 === 7 && p2 === 8) return false;
  if (p1 === 12 && p2 === 13) return false;
  if (strictNoBreak) {
    if (p1 === 2 && p2 === 3) return false;
    if (p1 === 9 && p2 === 10) return false;
  }
  return true;
}

export const DEFAULT_ATPCA_DAYS: Partial<Record<AtpcaGroupId, DayId>> = {
  CN_MAT: 'terca',
  LGG: 'quarta',
  CH: 'quinta',
};

export function resolveDistinctAtpcaSchedule(
  preferred?: Partial<Record<AtpcaGroupId, DayId>>
): Record<AtpcaGroupId, DayId> {
  const validDays: DayId[] = ['terca', 'quarta', 'quinta', 'sexta'];
  const groupsOrder: AtpcaGroupId[] = ['CN_MAT', 'LGG', 'CH'];
  const used = new Set<DayId>();
  const result = {} as Record<AtpcaGroupId, DayId>;

  for (const grp of groupsOrder) {
    const prefDay = preferred?.[grp];
    if (prefDay && validDays.includes(prefDay) && !used.has(prefDay)) {
      used.add(prefDay);
      result[grp] = prefDay;
    }
  }
  const fallbackOrder: DayId[] = ['terca', 'quarta', 'quinta', 'sexta'];
  for (const grp of groupsOrder) {
    if (!result[grp]) {
      const pick = fallbackOrder.find((d) => !used.has(d)) || 'terca';
      used.add(pick);
      result[grp] = pick;
    }
  }
  return result;
}

function buildChunks(aulas: number, preferDoubles: boolean): number[] {
  if (!preferDoubles) return Array(aulas).fill(1);
  if (aulas <= 1) return aulas === 1 ? [1] : [];
  const chunks: number[] = [];
  let rem = aulas;
  while (rem >= 2) {
    chunks.push(2);
    rem -= 2;
  }
  if (rem === 1) chunks.push(1);
  return chunks;
}

export function normalizeSalasConfig(salas?: SalaAmbienteConfig[]): SalaAmbienteConfig[] {
  const base = Array.isArray(salas) && salas.length > 0 ? salas : DEFAULT_SALAS_AMBIENTES;
  return base
    .filter((s) => s && s.id && s.ativa !== false)
    .map((s) => ({
      ...s,
      id: String(s.id).trim().toUpperCase(),
      nome: String(s.nome || s.id).trim(),
      areasPreferenciais: Array.isArray(s.areasPreferenciais) ? s.areasPreferenciais : [],
      disciplinasPreferenciais: Array.isArray(s.disciplinasPreferenciais)
        ? s.disciplinasPreferenciais.map((d) => String(d).trim().toUpperCase()).filter(Boolean)
        : [],
      exclusiva: Boolean(s.exclusiva),
      ativa: true,
      capacidadeSimultanea: Math.max(1, Math.min(6, Number(s.capacidadeSimultanea || 1))),
    }));
}

export function getEffectiveTecnicoRoomMode(opts?: {
  tecnicoRoomMode?: TecnicoRoomMode;
  forceSameTecnicoRoom?: boolean;
}): TecnicoRoomMode {
  if (
    opts?.tecnicoRoomMode === 'LIVRE' ||
    opts?.tecnicoRoomMode === 'UMA_SALA' ||
    opts?.tecnicoRoomMode === 'DUAS_SALAS'
  ) {
    return opts.tecnicoRoomMode;
  }
  return opts?.forceSameTecnicoRoom ? 'UMA_SALA' : 'LIVRE';
}

export function resolveTecnicoRoomId(
  activeSalas: SalaAmbienteConfig[],
  requestedId?: string
): string | undefined {
  if (activeSalas.length === 0) return undefined;
  const req = String(requestedId || '').trim().toUpperCase();
  if (req && activeSalas.some((s) => s.id === req)) return req;
  if (activeSalas.some((s) => s.id === '16 HUM')) return '16 HUM';
  if (activeSalas.some((s) => s.id === '14 ACESSA')) return '14 ACESSA';
  return activeSalas[0]?.id;
}

export function resolveTecnicoRoomIds(
  activeSalas: SalaAmbienteConfig[],
  opts?: {
    tecnicoRoomMode?: TecnicoRoomMode;
    forceSameTecnicoRoom?: boolean;
    tecnicoRoomId?: string;
    tecnicoRoomId2?: string;
  }
): string[] {
  const mode = getEffectiveTecnicoRoomMode(opts);
  if (mode === 'LIVRE' || activeSalas.length === 0) return [];
  const r1 = resolveTecnicoRoomId(activeSalas, opts?.tecnicoRoomId);
  if (!r1) return [];
  if (mode === 'UMA_SALA') return [r1];
  const req2 = String(opts?.tecnicoRoomId2 || '').trim().toUpperCase();
  const cands = [req2, '14 ACESSA', '16 HUM', ...activeSalas.map((s) => s.id)];
  const r2 = cands.find((id) => id && id !== r1 && activeSalas.some((s) => s.id === id));
  return r2 ? [r1, r2] : [r1];
}

export function normalizeRegrasSalasConfig(
  regras: RegraSalaDisciplina[] | undefined,
  activeSalas: SalaAmbienteConfig[]
): RegraSalaDisciplina[] {
  const base = Array.isArray(regras) ? regras : DEFAULT_REGRAS_SALA_DISCIPLINA;
  const activeSalaIds = new Set(activeSalas.map((s) => s.id));
  return base
    .filter((r) => r && r.id && r.ativa !== false)
    .map((r) => {
      const disciplinas = Array.isArray(r.disciplinas)
        ? r.disciplinas.map((d) => String(d).trim().toUpperCase()).filter(Boolean)
        : [];
      const salaIds = Array.isArray(r.salaIds)
        ? Array.from(
            new Set(
              r.salaIds
                .map((id) => String(id).trim().toUpperCase())
                .filter((id) => activeSalaIds.has(id))
            )
          )
        : [];
      const minAulasSemana = Math.max(1, Math.min(10, Math.round(Number(r.minAulasSemana || 1))));
      const maxAulasSemana = Math.max(
        minAulasSemana,
        Math.min(15, Math.round(Number(r.maxAulasSemana ?? Math.max(minAulasSemana, 2))))
      );
      return {
        id: String(r.id).trim(),
        nome: String(r.nome || r.id).trim(),
        disciplinas,
        exactMatch: r.exactMatch !== false,
        salaIds,
        modo: (r.modo === 'POR_SEMANA' ? 'POR_SEMANA' : 'TODAS') as RegraSalaModo,
        minAulasSemana,
        maxAulasSemana,
        ativa: true,
      };
    })
    .filter((r) => r.disciplinas.length > 0 && r.salaIds.length > 0);
}

export function lessonMatchesSalaRegra(regra: RegraSalaDisciplina, disciplina: string): boolean {
  const d = normStr(disciplina);
  if (!d || regra.disciplinas.length === 0) return false;
  return regra.disciplinas.some((rd) => {
    const n = normStr(rd);
    if (!n) return false;
    if (regra.exactMatch !== false) {
      return d === n;
    }
    return d === n || d.includes(n) || n.includes(d);
  });
}

function lessonMatchesRoomDisciplina(sala: SalaAmbienteConfig, disciplina: string): boolean {
  const d = normStr(disciplina);
  if (!d || sala.disciplinasPreferenciais.length === 0) return false;
  return sala.disciplinasPreferenciais.some((dp) => {
    const n = normStr(dp);
    return n.length > 0 && (d === n || d.includes(n) || n.includes(d));
  });
}

function getCompatibleRoomsForLesson(
  disciplina: string,
  area: KnowledgeAreaId,
  activeSalas: SalaAmbienteConfig[],
  preferredRoomId?: string,
  allowedRoomIds?: Set<string>,
  avoidRoomIds?: Set<string>
): Array<{ sala: SalaAmbienteConfig; score: number }> {
  if (activeSalas.length === 0) return [];

  if (allowedRoomIds && allowedRoomIds.size > 0) {
    const forced = activeSalas.filter((s) => allowedRoomIds.has(s.id));
    if (forced.length > 0) {
      const scoredForced = forced.map((s) => {
        const matchDisc = lessonMatchesRoomDisciplina(s, disciplina);
        const matchArea = s.areasPreferenciais.includes(area);
        const exclusCompat =
          !s.exclusiva ||
          (s.disciplinasPreferenciais.length > 0 ? matchDisc : matchArea);
        let score = exclusCompat ? 1500 : 1200;
        if (matchDisc) score += 400;
        if (matchArea) score += 120;
        if (preferredRoomId && preferredRoomId === s.id) score += 260;
        if (avoidRoomIds?.has(s.id)) score -= 650;
        return { sala: s, score };
      });
      scoredForced.sort((a, b) => b.score - a.score || a.sala.id.localeCompare(b.sala.id));
      return scoredForced;
    }
  }

  // Se alguma sala exclusiva reivindica explicitamente esta disciplina (ex: 17 ED. FÍSICA), restringe às salas que aceitam esta disciplina
  const exclusiveClaimRooms = activeSalas.filter(
    (s) => s.exclusiva && lessonMatchesRoomDisciplina(s, disciplina)
  );
  if (exclusiveClaimRooms.length > 0) {
    return exclusiveClaimRooms.map((s) => ({
      sala: s,
      score: 1000 + (preferredRoomId === s.id ? 250 : 0),
    }));
  }

  const out: Array<{ sala: SalaAmbienteConfig; score: number }> = [];
  for (const s of activeSalas) {
    const matchDisc = lessonMatchesRoomDisciplina(s, disciplina);
    const matchArea = s.areasPreferenciais.includes(area);
    if (s.exclusiva) {
      if (s.disciplinasPreferenciais.length > 0 ? !matchDisc : !matchArea) continue;
    }
    let score = 10; // Tier 3: sala livre não-exclusiva (fallback)
    if (matchDisc) score += 500;
    if (matchArea) score += 160;
    if (preferredRoomId && preferredRoomId === s.id && (matchDisc || matchArea)) {
      score += 220;
    }
    if (avoidRoomIds?.has(s.id)) {
      score -= 700;
    }
    out.push({ sala: s, score });
  }
  out.sort((a, b) => b.score - a.score || a.sala.id.localeCompare(b.sala.id));
  return out;
}

export interface RoomMatchItem {
  key: string;
  disciplina: string;
  area: KnowledgeAreaId;
  professor: string;
  preferredRoomId?: string;
  allowedRoomIds?: Set<string>;
  avoidRoomIds?: Set<string>;
}

export function matchPeriodSlotsToRooms(
  items: RoomMatchItem[],
  activeSalas: SalaAmbienteConfig[],
  teacherPreferredRooms?: Map<string, string>
): Map<string, string> | null {
  if (items.length === 0) return new Map();
  if (activeSalas.length === 0) return new Map();

  // Expandir cada sala pela sua capacidadeSimultanea em "vagas" (ex: capac=1 => 1 vaga)
  const roomSlots: Array<{ roomId: string; unitIdx: number }> = [];
  const roomIdxById = new Map<string, number[]>();
  activeSalas.forEach((s) => {
    const arr: number[] = [];
    for (let c = 0; c < s.capacidadeSimultanea; c++) {
      const idx = roomSlots.length;
      roomSlots.push({ roomId: s.id, unitIdx: c });
      arr.push(idx);
    }
    roomIdxById.set(s.id, arr);
  });

  if (items.length > roomSlots.length) {
    return null;
  }

  // Para cada aula, construir vagas candidatas ordenadas por afinidade decrescente
  const itemCands = items.map((it) => {
    const pref = it.preferredRoomId || teacherPreferredRooms?.get(it.professor);
    const compat = getCompatibleRoomsForLesson(
      it.disciplina,
      it.area,
      activeSalas,
      pref,
      it.allowedRoomIds,
      it.avoidRoomIds
    );
    const unitIndices: number[] = [];
    for (const c of compat) {
      const idxs = roomIdxById.get(c.sala.id) || [];
      unitIndices.push(...idxs);
    }
    return { item: it, unitIndices };
  });

  // Ordenar por menor número de candidatos (MRV) para preservar salas raras e regras obrigatórias primeiro
  itemCands.sort((a, b) => a.unitIndices.length - b.unitIndices.length);

  const matchUnitToItem = new Array<number>(roomSlots.length).fill(-1);

  const dfs = (itemIdx: number, visited: boolean[]): boolean => {
    for (const uIdx of itemCands[itemIdx].unitIndices) {
      if (visited[uIdx]) continue;
      visited[uIdx] = true;
      if (matchUnitToItem[uIdx] === -1 || dfs(matchUnitToItem[uIdx], visited)) {
        matchUnitToItem[uIdx] = itemIdx;
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < itemCands.length; i++) {
    if (itemCands[i].unitIndices.length === 0) return null;
    const visited = new Array<boolean>(roomSlots.length).fill(false);
    if (!dfs(i, visited)) {
      return null;
    }
  }

  const assigned = new Map<string, string>();
  for (let uIdx = 0; uIdx < matchUnitToItem.length; uIdx++) {
    const itemIdx = matchUnitToItem[uIdx];
    if (itemIdx !== -1) {
      assigned.set(itemCands[itemIdx].item.key, roomSlots[uIdx].roomId);
    }
  }
  return assigned;
}

export interface RoomAssignmentOptions {
  useSalasAmbientes?: boolean;
  tecnicoRoomMode?: TecnicoRoomMode;
  forceSameTecnicoRoom?: boolean;
  tecnicoRoomId?: string;
  tecnicoRoomId2?: string;
}

export function assignSalasAmbientesToSlots(
  slots: ScheduledSlot[],
  salas?: SalaAmbienteConfig[],
  regrasSalas?: RegraSalaDisciplina[],
  roomOptions?: RoomAssignmentOptions
): { unroutedSlotIds: string[] } {
  if (roomOptions?.useSalasAmbientes === false) {
    for (const s of slots) {
      s.sala = undefined;
    }
    return { unroutedSlotIds: [] };
  }
  const activeSalas = normalizeSalasConfig(salas);
  if (activeSalas.length === 0) {
    for (const s of slots) {
      s.sala = undefined;
    }
    return { unroutedSlotIds: [] };
  }
  const activeRegras = normalizeRegrasSalasConfig(regrasSalas, activeSalas);
  const resolvedTecRoomIds = resolveTecnicoRoomIds(activeSalas, roomOptions);
  const tecRoomSet = resolvedTecRoomIds.length > 0 ? new Set(resolvedTecRoomIds) : undefined;
  const teacherPrefRooms = new Map<string, string>();
  const teacherDiscCount = new Map<string, Map<string, number>>();
  const teacherArea = new Map<string, KnowledgeAreaId>();
  const teacherIsTec = new Map<string, boolean>();
  const teacherTurmaCount = new Map<string, Map<string, number>>();

  for (const s of slots) {
    if (s.kind !== 'AULA') continue;
    if (s.area && !teacherArea.has(s.professor)) teacherArea.set(s.professor, s.area);
    if (s.isTecnico) teacherIsTec.set(s.professor, true);
    if (!teacherDiscCount.has(s.professor)) teacherDiscCount.set(s.professor, new Map());
    const dm = teacherDiscCount.get(s.professor)!;
    dm.set(s.disciplina, (dm.get(s.disciplina) || 0) + 1);
    if (!teacherTurmaCount.has(s.professor)) teacherTurmaCount.set(s.professor, new Map());
    const tm = teacherTurmaCount.get(s.professor)!;
    tm.set(s.turma, (tm.get(s.turma) || 0) + 1);
  }

  // Escolher uma sala âncora temática preferencial por docente (melhor consistência semanal)
  const porSemanaRules = activeRegras.filter((r) => r.modo === 'POR_SEMANA');
  const todasRules = activeRegras.filter((r) => r.modo === 'TODAS');
  const porSemanaAvoidSet = new Set<string>();
  porSemanaRules.forEach((r) => r.salaIds.forEach((id) => porSemanaAvoidSet.add(id)));

  // Para modo DUAS_SALAS do técnico, balancear os docentes técnicos pelas 2 salas mantendo mesma turma na mesma sala
  if (resolvedTecRoomIds.length === 2) {
    const [r1, r2] = resolvedTecRoomIds;
    const tecProfs = Array.from(teacherIsTec.keys());
    const tecProfMeta = tecProfs.map((prof) => {
      let total = 0;
      let mainTurma = '';
      let maxT = -1;
      teacherTurmaCount.get(prof)?.forEach((c, tId) => {
        total += c;
        if (c > maxT) {
          maxT = c;
          mainTurma = tId;
        }
      });
      return { prof, total, mainTurma };
    });
    tecProfMeta.sort((a, b) => b.total - a.total || a.mainTurma.localeCompare(b.mainTurma) || a.prof.localeCompare(b.prof));
    const roomLoad: Record<string, number> = { [r1]: 0, [r2]: 0 };
    const turmaPrefRoom = new Map<string, string>();
    for (const meta of tecProfMeta) {
      let chosen = turmaPrefRoom.get(meta.mainTurma);
      if (!chosen) {
        chosen = roomLoad[r1] <= roomLoad[r2] ? r1 : r2;
        turmaPrefRoom.set(meta.mainTurma, chosen);
      } else if (roomLoad[chosen] + meta.total > 21) {
        const other = chosen === r1 ? r2 : r1;
        if (roomLoad[other] < roomLoad[chosen]) chosen = other;
      }
      teacherPrefRooms.set(meta.prof, chosen);
      roomLoad[chosen] += meta.total;
    }
  }

  teacherDiscCount.forEach((dm, prof) => {
    if (resolvedTecRoomIds.length === 1 && teacherIsTec.get(prof)) {
      teacherPrefRooms.set(prof, resolvedTecRoomIds[0]);
      return;
    }
    if (resolvedTecRoomIds.length === 2 && teacherIsTec.get(prof)) {
      return;
    }
    let mainDisc = '';
    let maxC = -1;
    dm.forEach((c, d) => {
      if (c > maxC) {
        maxC = c;
        mainDisc = d;
      }
    });
    const todasMatch = todasRules.find((r) => lessonMatchesSalaRegra(r, mainDisc));
    const allowedSet = todasMatch ? new Set(todasMatch.salaIds) : undefined;
    const avoidsForMain = !todasMatch && porSemanaRules.some((r) => lessonMatchesSalaRegra(r, mainDisc))
      ? porSemanaAvoidSet
      : undefined;
    const cands = getCompatibleRoomsForLesson(
      mainDisc,
      teacherArea.get(prof) || 'OUTRAS',
      activeSalas,
      undefined,
      allowedSet,
      avoidsForMain
    );
    if (cands.length > 0) {
      teacherPrefRooms.set(prof, cands[0].sala.id);
    }
  });

  const byDayPeriod = new Map<string, ScheduledSlot[]>();
  const slotPeriodKey = new Map<ScheduledSlot, string>();
  for (const s of slots) {
    if (s.kind !== 'AULA') {
      s.sala = undefined;
      continue;
    }
    const key = `${s.dia}|${s.periodoId}`;
    slotPeriodKey.set(s, key);
    const arr = byDayPeriod.get(key) || [];
    arr.push(s);
    byDayPeriod.set(key, arr);
  }

  // Regras TODAS + Técnico unificado -> allowedRoomIds fixo em todas as aulas correspondentes
  const pinnedAllowedRooms = new Map<ScheduledSlot, Set<string>>();
  const pinnedByRuleMeta = new Map<ScheduledSlot, RegraSalaDisciplina>();
  const avoidRoomSets = new Map<ScheduledSlot, Set<string>>();

  for (const s of slots) {
    if (s.kind !== 'AULA') continue;
    if (tecRoomSet && s.isTecnico) {
      pinnedAllowedRooms.set(s, tecRoomSet);
      continue;
    }
    const tRule = todasRules.find((r) => lessonMatchesSalaRegra(r, s.disciplina));
    if (tRule) {
      pinnedAllowedRooms.set(s, new Set(tRule.salaIds));
      pinnedByRuleMeta.set(s, tRule);
    }
  }

  const checkPeriodWithPinnedMap = (
    periodKey: string,
    overrideSlot?: ScheduledSlot,
    overrideAllowed?: Set<string> | null
  ): boolean => {
    const pSlots = byDayPeriod.get(periodKey);
    if (!pSlots || pSlots.length === 0) return true;
    const items: RoomMatchItem[] = pSlots.map((ps, idx) => {
      const allowed =
        ps === overrideSlot
          ? overrideAllowed || undefined
          : pinnedAllowedRooms.get(ps);
      return {
        key: `${idx}`,
        disciplina: ps.disciplina,
        area: ps.area || 'OUTRAS',
        professor: ps.professor,
        allowedRoomIds: allowed,
      };
    });
    return matchPeriodSlotsToRooms(items, activeSalas, teacherPrefRooms) !== null;
  };

  // Preservar sala de aulas travadas quando compatível com as regras e sem gerar conflito no período
  const activeSalaIdSet = new Set(activeSalas.map((r) => r.id));
  for (const s of slots) {
    if (s.kind !== 'AULA' || !s.locked || !s.sala || !activeSalaIdSet.has(s.sala)) continue;
    const existingAllowed = pinnedAllowedRooms.get(s);
    if (existingAllowed && !existingAllowed.has(s.sala)) continue;
    const pk = slotPeriodKey.get(s);
    if (!pk) continue;
    const singleRoomSet = new Set([s.sala]);
    if (checkPeriodWithPinnedMap(pk, s, singleRoomSet)) {
      pinnedAllowedRooms.set(s, singleRoomSet);
    }
  }

  // Regras POR_SEMANA -> reservar cotas semanais [minAulasSemana, maxAulasSemana] por turma
  for (const rule of porSemanaRules) {
    const ruleRoomSet = new Set(rule.salaIds);
    const turmaBuckets = new Map<string, ScheduledSlot[]>();
    for (const s of slots) {
      if (s.kind !== 'AULA') continue;
      if (pinnedAllowedRooms.has(s)) continue;
      if (!lessonMatchesSalaRegra(rule, s.disciplina)) continue;
      const arr = turmaBuckets.get(s.turma) || [];
      arr.push(s);
      turmaBuckets.set(s.turma, arr);
    }

    const turmaPinnedSlots = new Map<string, ScheduledSlot[]>();
    const turmaEntries = Array.from(turmaBuckets.entries()).map(([turma, tSlots]) => {
      turmaPinnedSlots.set(turma, []);
      const feasibleCount = tSlots.filter((ts) =>
        checkPeriodWithPinnedMap(slotPeriodKey.get(ts)!, ts, ruleRoomSet)
      ).length;
      return { turma, tSlots, feasibleCount };
    });
    // MRV: turmas com menos horários possíveis escolhem primeiro
    turmaEntries.sort((a, b) => a.feasibleCount - b.feasibleCount || a.turma.localeCompare(b.turma));

    const scoreCandidateSlot = (ts: ScheduledSlot, alreadyPinnedForTurma: ScheduledSlot[]): number => {
      const pk = slotPeriodKey.get(ts)!;
      const pSlots = byDayPeriod.get(pk) || [];
      const alreadyPinnedInPeriod = pSlots.filter((ps) => {
        const allow = pinnedAllowedRooms.get(ps);
        return allow && rule.salaIds.some((id) => allow.has(id));
      }).length;
      let sc = 0;
      if (!ts.isDoubleStart && !ts.isDoubleEnd) sc += 220;
      sc -= alreadyPinnedInPeriod * 90;
      if (!alreadyPinnedForTurma.some((ap) => ap.dia === ts.dia)) sc += 60;
      // Preferir dia com menos aulas simultâneas dessa regra
      const sameRuleInPeriod = pSlots.filter((ps) => lessonMatchesSalaRegra(rule, ps.disciplina)).length;
      sc -= sameRuleInPeriod * 15;
      return sc;
    };

    const tryPinSlotForTurma = (turma: string, ts: ScheduledSlot): boolean => {
      const pk = slotPeriodKey.get(ts)!;
      if (!checkPeriodWithPinnedMap(pk, ts, ruleRoomSet)) return false;
      pinnedAllowedRooms.set(ts, ruleRoomSet);
      pinnedByRuleMeta.set(ts, rule);
      turmaPinnedSlots.get(turma)!.push(ts);
      return true;
    };

    // Pass 1A: garantir minAulasSemana para cada turma (com deslocamento de 1 passo se necessário)
    for (const entry of turmaEntries) {
      const minTarget = Math.min(rule.minAulasSemana, entry.tSlots.length);
      const curPinned = turmaPinnedSlots.get(entry.turma)!;

      while (curPinned.length < minTarget) {
        const unpinned = entry.tSlots
          .filter((ts) => !pinnedAllowedRooms.has(ts))
          .sort((a, b) => scoreCandidateSlot(b, curPinned) - scoreCandidateSlot(a, curPinned));

        let placed = false;
        for (const cand of unpinned) {
          if (tryPinSlotForTurma(entry.turma, cand)) {
            placed = true;
            break;
          }
        }
        if (placed) continue;

        // Deslocamento em 1 passo: liberar uma reserva de outra turma do mesmo rule em pk se ela tiver outro slot livre
        let displaced = false;
        for (const cand of unpinned) {
          const pk = slotPeriodKey.get(cand)!;
          const donors = (byDayPeriod.get(pk) || []).filter(
            (ps) => pinnedByRuleMeta.get(ps)?.id === rule.id && ps.turma !== entry.turma
          );
          for (const donor of donors) {
            const donorTurmaSlots = turmaBuckets.get(donor.turma) || [];
            const donorPinnedList = turmaPinnedSlots.get(donor.turma) || [];
            const donorAlts = donorTurmaSlots
              .filter((alt) => !pinnedAllowedRooms.has(alt))
              .sort((a, b) => scoreCandidateSlot(b, donorPinnedList) - scoreCandidateSlot(a, donorPinnedList));

            for (const donorAlt of donorAlts) {
              const pkAlt = slotPeriodKey.get(donorAlt)!;
              if (!checkPeriodWithPinnedMap(pkAlt, donorAlt, ruleRoomSet)) continue;
              // Simular remoção temporária do donor em pk e adição de cand em pk
              const prevDonorAllow = pinnedAllowedRooms.get(donor)!;
              pinnedAllowedRooms.delete(donor);
              const pkOk = checkPeriodWithPinnedMap(pk, cand, ruleRoomSet);
              if (pkOk) {
                pinnedByRuleMeta.delete(donor);
                const dIdx = donorPinnedList.indexOf(donor);
                if (dIdx >= 0) donorPinnedList.splice(dIdx, 1);

                pinnedAllowedRooms.set(donorAlt, ruleRoomSet);
                pinnedByRuleMeta.set(donorAlt, rule);
                donorPinnedList.push(donorAlt);

                pinnedAllowedRooms.set(cand, ruleRoomSet);
                pinnedByRuleMeta.set(cand, rule);
                curPinned.push(cand);
                displaced = true;
                break;
              } else {
                pinnedAllowedRooms.set(donor, prevDonorAllow);
              }
            }
            if (displaced) break;
          }
          if (displaced) break;
        }
        if (!displaced) break;
      }
    }

    // Pass 1B: expandir de forma equilibrada até maxAulasSemana (ex: 2 aulas/semana quando houver folga nas salas INFO)
    const maxRounds = Math.max(0, rule.maxAulasSemana - 1);
    for (let round = 0; round < maxRounds; round++) {
      let anyAdded = false;
      for (const entry of turmaEntries) {
        const curPinned = turmaPinnedSlots.get(entry.turma)!;
        const maxTarget = Math.min(rule.maxAulasSemana, entry.tSlots.length);
        if (curPinned.length >= maxTarget) continue;

        // Se já fixou 1 aula que faz parte de dupla, tentar incluir sua dupla para manter na mesma sala
        const doublePartners = entry.tSlots.filter((ts) => {
          if (pinnedAllowedRooms.has(ts)) return false;
          return curPinned.some(
            (cp) =>
              cp.dia === ts.dia &&
              typeof cp.periodoId === 'number' &&
              typeof ts.periodoId === 'number' &&
              Math.abs(cp.periodoId - ts.periodoId) === 1 &&
              ((cp.isDoubleStart && ts.isDoubleEnd) || (cp.isDoubleEnd && ts.isDoubleStart))
          );
        });
        const others = entry.tSlots
          .filter((ts) => !pinnedAllowedRooms.has(ts) && !doublePartners.includes(ts))
          .sort((a, b) => scoreCandidateSlot(b, curPinned) - scoreCandidateSlot(a, curPinned));
        const ordered = [...doublePartners, ...others];

        for (const cand of ordered) {
          if (tryPinSlotForTurma(entry.turma, cand)) {
            anyAdded = true;
            break;
          }
        }
      }
      if (!anyAdded) break;
    }

    // Marcar aulas excedentes desta disciplina/regra para evitar usar rule.salaIds (ir para EXA/sala temática comum)
    for (const [, tSlots] of turmaBuckets.entries()) {
      for (const ts of tSlots) {
        if (!pinnedAllowedRooms.has(ts)) {
          const av = avoidRoomSets.get(ts) || new Set<string>();
          rule.salaIds.forEach((id) => av.add(id));
          avoidRoomSets.set(ts, av);
        }
      }
    }
  }

  // Pass 2: roteamento final período a período, preservando mesma sala para duplas quando possível
  const unroutedSlotIds: string[] = [];
  const sortedPeriodKeys = Array.from(byDayPeriod.keys()).sort((ka, kb) => {
    const [da, pa] = ka.split('|');
    const [db, pb] = kb.split('|');
    if (da !== db) return da.localeCompare(db);
    return Number(pa) - Number(pb);
  });

  const assignedRoomBySlot = new Map<ScheduledSlot, string>();
  const slotByTurmaDayPeriod = new Map<string, ScheduledSlot>();
  const slotByProfDayPeriod = new Map<string, ScheduledSlot>();
  slots.forEach((s) => {
    if (s.kind === 'AULA') {
      slotByTurmaDayPeriod.set(`${s.turma}|${s.dia}|${s.periodoId}`, s);
      slotByProfDayPeriod.set(`${s.professor}|${s.dia}|${s.periodoId}`, s);
    }
  });

  for (const periodKey of sortedPeriodKeys) {
    const periodSlots = byDayPeriod.get(periodKey)!;
    const items: RoomMatchItem[] = periodSlots.map((s, idx) => {
      let doublePrevRoom: string | undefined;
      if (s.isDoubleEnd && typeof s.periodoId === 'number') {
        const prevSlot = slotByTurmaDayPeriod.get(`${s.turma}|${s.dia}|${s.periodoId - 1}`);
        if (prevSlot && prevSlot.disciplina === s.disciplina) {
          doublePrevRoom = assignedRoomBySlot.get(prevSlot);
        }
      }
      if (!doublePrevRoom && s.isTecnico && typeof s.periodoId === 'number') {
        const prevProfSlot = slotByProfDayPeriod.get(`${s.professor}|${s.dia}|${s.periodoId - 1}`);
        if (prevProfSlot && prevProfSlot.isTecnico) {
          doublePrevRoom = assignedRoomBySlot.get(prevProfSlot);
        }
      }
      return {
        key: `${idx}`,
        disciplina: s.disciplina,
        area: s.area || 'OUTRAS',
        professor: s.professor,
        preferredRoomId: doublePrevRoom,
        allowedRoomIds: pinnedAllowedRooms.get(s),
        avoidRoomIds: avoidRoomSets.get(s),
      };
    });

    const allSalaIds = activeSalas.map((s) => s.id);
    const strictItems: RoomMatchItem[] = items.map((it) => {
      if (!it.allowedRoomIds && it.avoidRoomIds && it.avoidRoomIds.size > 0) {
        const filtered = allSalaIds.filter((id) => !it.avoidRoomIds!.has(id));
        if (filtered.length > 0) {
          return { ...it, allowedRoomIds: new Set(filtered) };
        }
      }
      return it;
    });
    const matched =
      matchPeriodSlotsToRooms(strictItems, activeSalas, teacherPrefRooms) ||
      matchPeriodSlotsToRooms(items, activeSalas, teacherPrefRooms);
    if (matched) {
      periodSlots.forEach((s, idx) => {
        const rId = matched.get(`${idx}`) || '-';
        s.sala = rId;
        assignedRoomBySlot.set(s, rId);
      });
    } else {
      // Fallback parcial sala-a-sala respeitando capacidade e regras quando impossível encaixar todos
      const usedCount = new Map<string, number>();
      periodSlots.forEach((s) => {
        const cands = getCompatibleRoomsForLesson(
          s.disciplina,
          s.area || 'OUTRAS',
          activeSalas,
          teacherPrefRooms.get(s.professor),
          pinnedAllowedRooms.get(s),
          avoidRoomSets.get(s)
        );
        const free = cands.find((c) => (usedCount.get(c.sala.id) || 0) < c.sala.capacidadeSimultanea);
        if (free) {
          s.sala = free.sala.id;
          assignedRoomBySlot.set(s, free.sala.id);
          usedCount.set(free.sala.id, (usedCount.get(free.sala.id) || 0) + 1);
        } else {
          s.sala = cands[0]?.sala.id || '-';
          unroutedSlotIds.push(s.id);
        }
      });
    }
  }

  return { unroutedSlotIds };
}

function solveSingleAttempt(options: SolverOptions, seed: number): GeneratedTimetable {
  const rng = createRng(seed);
  const { turmas, teachers, allocations } = options;
  const preferDoubles = options.preferDoubles ?? true;
  const avoidPureLpMatThuFri = options.avoidPureLpMatThuFri ?? true;
  const clusterTecnicoDays = options.clusterTecnicoDays ?? true;
  const useSalasAmbientes = options.useSalasAmbientes !== false;
  const activeSalas = useSalasAmbientes ? normalizeSalasConfig(options.salas) : [];

  const turmaMap = new Map(turmas.map((t) => [t.id, t]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));

  const turmaBusy = new Map<string, Map<DayId, Set<PeriodId>>>();
  const teacherBusy = new Map<string, Map<DayId, Set<PeriodId>>>();
  const teacherBusyKind = new Map<string, Map<DayId, Map<PeriodId, SlotKind>>>();
  const slots: ScheduledSlot[] = [];

  for (const t of turmas) {
    const m = new Map<DayId, Set<PeriodId>>();
    DAYS.forEach((d) => m.set(d.id, new Set()));
    turmaBusy.set(t.id, m);
  }
  for (const p of teachers) {
    const m = new Map<DayId, Set<PeriodId>>();
    const mk = new Map<DayId, Map<PeriodId, SlotKind>>();
    DAYS.forEach((d) => {
      m.set(d.id, new Set());
      mk.set(d.id, new Map());
    });
    teacherBusy.set(p.id, m);
    teacherBusyKind.set(p.id, mk);
  }

  const setProfBusy = (profId: string, dia: DayId, periodoId: PeriodId, kind: SlotKind) => {
    teacherBusy.get(profId)?.get(dia)?.add(periodoId);
    teacherBusyKind.get(profId)?.get(dia)?.set(periodoId, kind);
  };

  const delProfBusy = (profId: string, dia: DayId, periodoId: PeriodId) => {
    teacherBusy.get(profId)?.get(dia)?.delete(periodoId);
    teacherBusyKind.get(profId)?.get(dia)?.delete(periodoId);
  };

  const checkTeacherLunch = (
    prof: TeacherConfig,
    dia: DayId,
    additions: Array<{ p: PeriodId; kind: SlotKind }> = [],
    removals: PeriodId[] = []
  ): LunchBreakResult => {
    if (prof.shift === 'TECNICO') {
      return {
        period: null,
        maxContinuousFreeMin: 60,
        windowLabel: 'Flexível (Técnico)',
        ok: true,
        eatsMinutes: 0,
        eatenActivityKind: null,
      };
    }
    const simSet = new Set(teacherBusy.get(prof.id)!.get(dia)!);
    const simKind = new Map(teacherBusyKind.get(prof.id)!.get(dia)!);
    for (const r of removals) {
      simSet.delete(r);
      simKind.delete(r);
    }
    for (const ad of additions) {
      simSet.add(ad.p);
      simKind.set(ad.p, ad.kind);
    }
    return pickBestMealSlotForDay(prof, simSet, simKind);
  };

  const addSlot = (slot: ScheduledSlot) => {
    slots.push(slot);
    if (turmaBusy.has(slot.turma)) {
      turmaBusy.get(slot.turma)!.get(slot.dia)!.add(slot.periodoId);
    }
    if (teacherBusy.has(slot.professor) && slot.kind !== 'ALMOCO') {
      setProfBusy(slot.professor, slot.dia, slot.periodoId, slot.kind);
    }
  };

  const activeRegras = normalizeRegrasSalasConfig(options.regrasSalas, activeSalas);
  const todasRules = activeRegras.filter((r) => r.modo === 'TODAS');
  const porSemanaRules = activeRegras.filter((r) => r.modo === 'POR_SEMANA');
  const tecRoomMode = getEffectiveTecnicoRoomMode(options);
  const resolvedTecRoomIds = resolveTecnicoRoomIds(activeSalas, options);
  const forceSameTec = resolvedTecRoomIds.length > 0;
  const tecRoomSet = forceSameTec ? new Set(resolvedTecRoomIds) : undefined;
  const tecRoomCap = resolvedTecRoomIds.reduce(
    (sum, id) => sum + (activeSalas.find((s) => s.id === id)?.capacidadeSimultanea || 1),
    0
  );
  const totalTecAulas = allocations
    .filter((a) => !a.isEletiva && a.isTecnico)
    .reduce((acc, a) => acc + a.aulas, 0);
  const minTecDaysNeeded = forceSameTec
    ? Math.max(1, Math.ceil(totalTecAulas / (7 * Math.max(1, tecRoomCap))))
    : 3;

  const getTodasAllowedRooms = (disciplina: string, isTecnico?: boolean): Set<string> | undefined => {
    if (tecRoomSet && isTecnico) return tecRoomSet;
    const r = todasRules.find((rule) => lessonMatchesSalaRegra(rule, disciplina));
    return r ? new Set(r.salaIds) : undefined;
  };

  const exclusiveSalas = activeSalas.filter((s) => s.exclusiva);
  const nonExclusiveRoomCap = activeSalas
    .filter((s) => !s.exclusiva)
    .reduce((acc, s) => acc + s.capacidadeSimultanea, 0);
  const totalRoomCap = activeSalas.reduce((acc, s) => acc + s.capacidadeSimultanea, 0);

  const touchesExclusiveRoom = (disciplina: string, area: KnowledgeAreaId, isTecnico?: boolean): boolean => {
    if (getTodasAllowedRooms(disciplina, isTecnico)) return true;
    for (const s of exclusiveSalas) {
      if (s.disciplinasPreferenciais.length > 0) {
        if (lessonMatchesRoomDisciplina(s, disciplina)) return true;
      } else if (s.areasPreferenciais.includes(area)) {
        return true;
      }
    }
    return false;
  };

  const canAccommodateRoomChange = (
    dia: DayId,
    periodoId: PeriodId,
    additions: Array<{ disciplina: string; area: KnowledgeAreaId; professor: string; isTecnico?: boolean }>,
    removals: ScheduledSlot[] = []
  ): boolean => {
    if (activeSalas.length === 0) return true;
    const removalSet = removals.length > 0 ? new Set(removals) : null;
    const periodExisting: ScheduledSlot[] = [];
    for (const s of slots) {
      if (s.kind !== 'AULA' || s.dia !== dia || s.periodoId !== periodoId) continue;
      if (removalSet && removalSet.has(s)) continue;
      periodExisting.push(s);
    }
    const totalCount = periodExisting.length + additions.length;
    if (totalCount > totalRoomCap) return false;

    const anyExclusiveAdd = additions.some((ad) =>
      touchesExclusiveRoom(ad.disciplina, ad.area, ad.isTecnico)
    );
    const anyExclusiveExist = periodExisting.some((s) =>
      touchesExclusiveRoom(s.disciplina, s.area || 'OUTRAS', s.isTecnico)
    );
    if (!anyExclusiveAdd && !anyExclusiveExist && totalCount <= nonExclusiveRoomCap) {
      // Teorema exato: todas as aulas não-exclusivas possuem aresta para todas as salas não-exclusivas
      return true;
    }

    const items: RoomMatchItem[] = [];
    let idx = 0;
    for (const s of periodExisting) {
      items.push({
        key: `ex-${idx++}`,
        disciplina: s.disciplina,
        area: s.area || 'OUTRAS',
        professor: s.professor,
        allowedRoomIds: getTodasAllowedRooms(s.disciplina, s.isTecnico),
      });
    }
    for (const ad of additions) {
      items.push({
        key: `ad-${idx++}`,
        disciplina: ad.disciplina,
        area: ad.area,
        professor: ad.professor,
        allowedRoomIds: getTodasAllowedRooms(ad.disciplina, ad.isTecnico),
      });
    }
    return matchPeriodSlotsToRooms(items, activeSalas) !== null;
  };

  // =========================================================================
  // PRÉ-FASE: TRAVAMENTO DE AULAS FIXADAS PELO USUÁRIO (lockedSlots)
  // =========================================================================
  const isLockedSlot = (s: ScheduledSlot): boolean => Boolean(s.locked);
  const remainingRegularAulas = new Map<string, number>();
  for (const a of allocations) {
    if (!a.isEletiva) {
      remainingRegularAulas.set(a.id, a.aulas);
    }
  }

  const classDaySubjectCount = new Map<string, number>();
  const tecnicoDayTotal = new Map<DayId, number>();
  const turmaTecDayCount = new Map<string, number>();
  DAYS.forEach((d) => tecnicoDayTotal.set(d.id, 0));

  const lockedInstCount = new Map<string, number>();
  const lockedEletivaProfsBySeg = {
    EF_6_7: new Set<string>(),
    EF_8_9: new Set<string>(),
    EM: new Set<string>(),
  };
  const lockedEletivaAnchorBySeg: Partial<
    Record<'EF_6_7' | 'EF_8_9' | 'EM', { day: DayId; periods: NumericPeriodId[] }>
  > = {};
  const lockedTecDayCount = new Map<DayId, number>();
  DAYS.forEach((d) => lockedTecDayCount.set(d.id, 0));

  const rawLockedSlots = Array.isArray(options.lockedSlots) ? options.lockedSlots : [];
  for (const raw of rawLockedSlots) {
    if (!raw || raw.kind === 'ALMOCO') continue;
    const profCfg = teacherMap.get(raw.professor);
    if (!profCfg) continue;
    const isInst = raw.turma === 'INSTITUCIONAL' || raw.turma.startsWith('ELETIVA_EM_EXTRA_');
    if (!isInst && !turmaMap.has(raw.turma)) continue;
    const tbProfDay = teacherBusy.get(raw.professor)?.get(raw.dia);
    if (!tbProfDay || tbProfDay.has(raw.periodoId)) continue;
    if (!isInst) {
      const tbTurmaDay = turmaBusy.get(raw.turma)?.get(raw.dia);
      if (!tbTurmaDay || tbTurmaDay.has(raw.periodoId)) continue;
    }

    // Se for AULA regular/técnica, abater 1 aula da atribuição correspondente
    let matchedAlloc: AllocationRequirement | undefined;
    if (raw.kind === 'AULA') {
      const normDisc = raw.disciplina.trim().toUpperCase();
      matchedAlloc =
        allocations.find(
          (a) =>
            !a.isEletiva &&
            a.turma === raw.turma &&
            a.professor === raw.professor &&
            a.disciplina.trim().toUpperCase() === normDisc &&
            (remainingRegularAulas.get(a.id) || 0) > 0
        ) ||
        allocations.find(
          (a) =>
            !a.isEletiva &&
            a.turma === raw.turma &&
            a.professor === raw.professor &&
            (remainingRegularAulas.get(a.id) || 0) > 0
        );
      if (!matchedAlloc) continue;
      remainingRegularAulas.set(matchedAlloc.id, (remainingRegularAulas.get(matchedAlloc.id) || 1) - 1);
    }

    const lockedCopy: ScheduledSlot = {
      ...raw,
      disciplina: matchedAlloc ? matchedAlloc.disciplina : raw.disciplina,
      isTecnico: matchedAlloc ? matchedAlloc.isTecnico : raw.isTecnico,
      area: matchedAlloc ? matchedAlloc.area : raw.area || profCfg.area,
      locked: true,
    };
    addSlot(lockedCopy);

    if (lockedCopy.kind === 'AULA') {
      const cdKey = `${lockedCopy.turma}|${lockedCopy.dia}|${lockedCopy.disciplina}`;
      classDaySubjectCount.set(cdKey, (classDaySubjectCount.get(cdKey) || 0) + 1);
      if (lockedCopy.isTecnico) {
        tecnicoDayTotal.set(lockedCopy.dia, (tecnicoDayTotal.get(lockedCopy.dia) || 0) + 1);
        const ttKey = `${lockedCopy.turma}|${lockedCopy.dia}`;
        turmaTecDayCount.set(ttKey, (turmaTecDayCount.get(ttKey) || 0) + 1);
        lockedTecDayCount.set(lockedCopy.dia, (lockedTecDayCount.get(lockedCopy.dia) || 0) + 1);
      }
    } else if (lockedCopy.kind === 'ELETIVA') {
      const seg = inferEletivaSegment(lockedCopy.turma);
      if (seg) {
        lockedEletivaProfsBySeg[seg].add(lockedCopy.professor);
        if (typeof lockedCopy.periodoId === 'number') {
          const cur = lockedEletivaAnchorBySeg[seg];
          if (!cur) {
            lockedEletivaAnchorBySeg[seg] = { day: lockedCopy.dia, periods: [lockedCopy.periodoId as NumericPeriodId] };
          } else if (cur.day === lockedCopy.dia && !cur.periods.includes(lockedCopy.periodoId as NumericPeriodId)) {
            cur.periods.push(lockedCopy.periodoId as NumericPeriodId);
            cur.periods.sort((a, b) => a - b);
          }
        }
      }
    } else {
      const iKey = `${lockedCopy.professor}|${lockedCopy.kind}`;
      lockedInstCount.set(iKey, (lockedInstCount.get(iKey) || 0) + 1);
    }
  }

  // =========================================================================
  // FASE 1: ELETIVAS MISTAS + ATPCA (3 GRUPOS COM PAAC EM AMBOS 6,7 E 8,9) + ATPCG (SEG) + ALINHAMENTO (SEX)
  // =========================================================================
  const atpcaSchedule = resolveDistinctAtpcaSchedule(options.atpcaDays);
  const efafCount = turmas.filter((t) => t.segment === 'EFAF').length;

  const eletivaEmAllocs = allocations.filter((a) => a.isEletiva && inferSegmentFromTurma(a.turma) === 'EM');
  const eletivaEmProfs = new Set(eletivaEmAllocs.map((a) => a.professor));
  const eletiva67Allocs = allocations.filter((a) => a.isEletiva && inferEletivaSegment(a.turma) === 'EF_6_7');
  const eletiva89Allocs = allocations.filter((a) => a.isEletiva && inferEletivaSegment(a.turma) === 'EF_8_9');

  // Eletiva EM: escolher dia em 8,9 (ou par permitido comum a todos docentes da Eletiva EM)
  // Preferir Ter/Qua/Qui onde nenhum docente PAAC ou T1 da Eletiva EM tenha ATPCA naquele dia!
  const emCommonPeriods: [NumericPeriodId, NumericPeriodId][] = [];
  const emCandidatePeriods = [8, 10, 13] as NumericPeriodId[];
  for (const pStart of emCandidatePeriods) {
    const pEnd = (pStart + 1) as NumericPeriodId;
    const allAllowed = Array.from(eletivaEmProfs).every((profId) => {
      const t = teacherMap.get(profId);
      if (!t) return true;
      const per = SHIFT_DEFINITIONS[t.shift].periods;
      return per.includes(pStart) && per.includes(pEnd);
    });
    if (allAllowed) emCommonPeriods.push([pStart, pEnd]);
  }
  if (emCommonPeriods.length === 0) emCommonPeriods.push([8, 9]);

  const hasTecEletivaEm = eletivaEmAllocs.some((a) => isTecnicoTurma(a.turma, allocations));

  let emEletivaChoice: { day: DayId; p1: NumericPeriodId; p2: NumericPeriodId } = {
    day: 'quinta',
    p1: emCommonPeriods[0][0],
    p2: emCommonPeriods[0][1],
  };

  let bestEmScore = -1e9;
  for (const candDay of ['quinta', 'quarta', 'terca', 'segunda'] as DayId[]) {
    for (const [p1, p2] of emCommonPeriods) {
      let sc = candDay === 'segunda' ? -500 : 100;
      if (p1 === 8 && p2 === 9) {
        // Prioridade máxima: Eletiva nas turmas do Técnico deve ficar nas primeiras aulas do dia (8ª-9ª)
        sc += hasTecEletivaEm ? 2400 : 600;
      }
      let impossible = false;
      for (const a of eletivaEmAllocs) {
        if (lockedEletivaProfsBySeg.EM.has(a.professor)) continue;
        const tbT = turmaBusy.get(a.turma)?.get(candDay);
        const tbP = teacherBusy.get(a.professor)?.get(candDay);
        if (tbT && (tbT.has(p1) || tbT.has(p2))) sc -= 4000;
        if (tbP && (tbP.has(p1) || tbP.has(p2))) sc -= 4000;
      }
      for (const profId of eletivaEmProfs) {
        const t = teacherMap.get(profId);
        if (!t) continue;
        const grp = getAtpcaGroupForArea(t.area);
        const profAtpcaDay = t.participatesAtpca && grp ? atpcaSchedule[grp] : undefined;
        // PAAC está ocupado em AMBOS 6,7 e 8,9 no dia da sua ATPCA!
        if (t.isPaac && profAtpcaDay === candDay && (p1 === 8 || p2 === 9)) {
          impossible = true;
        }
        // Docente com aulas EFAF e ATPCA no mesmo dia em 8,9 perderia 6,7 se forçado a 6,7
        if (profAtpcaDay === candDay && (p1 === 8 || p2 === 9)) {
          if (t.efafAulas > 0) sc -= 300;
          else sc -= 20;
        }
      }
      if (!impossible && sc > bestEmScore) {
        bestEmScore = sc;
        emEletivaChoice = { day: candDay, p1, p2 };
      }
    }
  }
  if (lockedEletivaAnchorBySeg.EM && lockedEletivaAnchorBySeg.EM.periods.length >= 2) {
    emEletivaChoice = {
      day: lockedEletivaAnchorBySeg.EM.day,
      p1: lockedEletivaAnchorBySeg.EM.periods[0],
      p2: lockedEletivaAnchorBySeg.EM.periods[1],
    };
  }

  // Eletivas 6-7 e 8-9 em 4,5 de dias distintos (nunca colide com T3 nem ATPCs)
  const efEletivaDayPairs: { day: DayId; p1: NumericPeriodId; p2: NumericPeriodId }[] = shuffle(
    [
      { day: 'terca', p1: 4, p2: 5 },
      { day: 'quarta', p1: 4, p2: 5 },
      { day: 'quinta', p1: 4, p2: 5 },
      { day: 'sexta', p1: 4, p2: 5 },
    ],
    rng
  );
  const scoreEfEletivaChoice = (
    c: { day: DayId; p1: NumericPeriodId; p2: NumericPeriodId },
    allocList: AllocationRequirement[],
    lockedProfs: Set<string>
  ): number => {
    let collisions = 0;
    for (const a of allocList) {
      if (lockedProfs.has(a.professor)) continue;
      const tbT = turmaBusy.get(a.turma)?.get(c.day);
      const tbP = teacherBusy.get(a.professor)?.get(c.day);
      if (tbT && (tbT.has(c.p1) || tbT.has(c.p2))) collisions++;
      if (tbP && (tbP.has(c.p1) || tbP.has(c.p2))) collisions++;
    }
    return -collisions;
  };
  let eletiva67Choice =
    [...efEletivaDayPairs].sort(
      (a, b) =>
        scoreEfEletivaChoice(b, eletiva67Allocs, lockedEletivaProfsBySeg.EF_6_7) -
        scoreEfEletivaChoice(a, eletiva67Allocs, lockedEletivaProfsBySeg.EF_6_7)
    )[0];
  if (lockedEletivaAnchorBySeg.EF_6_7 && lockedEletivaAnchorBySeg.EF_6_7.periods.length >= 2) {
    eletiva67Choice = {
      day: lockedEletivaAnchorBySeg.EF_6_7.day,
      p1: lockedEletivaAnchorBySeg.EF_6_7.periods[0],
      p2: lockedEletivaAnchorBySeg.EF_6_7.periods[1],
    };
  }
  let eletiva89Choice =
    [...efEletivaDayPairs]
      .filter((c) => c.day !== eletiva67Choice.day)
      .sort(
        (a, b) =>
          scoreEfEletivaChoice(b, eletiva89Allocs, lockedEletivaProfsBySeg.EF_8_9) -
          scoreEfEletivaChoice(a, eletiva89Allocs, lockedEletivaProfsBySeg.EF_8_9)
      )[0] || efEletivaDayPairs[1];
  if (lockedEletivaAnchorBySeg.EF_8_9 && lockedEletivaAnchorBySeg.EF_8_9.periods.length >= 2) {
    eletiva89Choice = {
      day: lockedEletivaAnchorBySeg.EF_8_9.day,
      p1: lockedEletivaAnchorBySeg.EF_8_9.periods[0],
      p2: lockedEletivaAnchorBySeg.EF_8_9.periods[1],
    };
  }

  const canPlaceEletivaPeriod = (turmaId: string, profId: string, day: DayId, p: NumericPeriodId): boolean => {
    const tbP = teacherBusy.get(profId)?.get(day);
    if (tbP?.has(p)) return false;
    if (turmaId !== 'INSTITUCIONAL' && !turmaId.startsWith('ELETIVA_EM_EXTRA_')) {
      const tbT = turmaBusy.get(turmaId)?.get(day);
      if (tbT?.has(p)) return false;
    }
    return true;
  };

  const eletiva67UsedProfs = new Set<string>(lockedEletivaProfsBySeg.EF_6_7);
  for (const a of eletiva67Allocs) {
    if (eletiva67UsedProfs.has(a.professor)) continue;
    eletiva67UsedProfs.add(a.professor);
    [eletiva67Choice.p1, eletiva67Choice.p2].forEach((p, idx) => {
      if (!canPlaceEletivaPeriod(a.turma, a.professor, eletiva67Choice.day, p)) return;
      addSlot({
        id: `elet-67-${a.turma}-${eletiva67Choice.day}-${p}`,
        dia: eletiva67Choice.day,
        periodoId: p,
        turma: a.turma,
        professor: a.professor,
        disciplina: 'ELETIVA (6º–7º)',
        kind: 'ELETIVA',
        isDoubleStart: idx === 0,
        isDoubleEnd: idx === 1,
        area: a.area,
      });
    });
  }

  const eletiva89UsedProfs = new Set<string>(lockedEletivaProfsBySeg.EF_8_9);
  for (const a of eletiva89Allocs) {
    if (eletiva89UsedProfs.has(a.professor)) continue;
    eletiva89UsedProfs.add(a.professor);
    [eletiva89Choice.p1, eletiva89Choice.p2].forEach((p, idx) => {
      if (!canPlaceEletivaPeriod(a.turma, a.professor, eletiva89Choice.day, p)) return;
      addSlot({
        id: `elet-89-${a.turma}-${eletiva89Choice.day}-${p}`,
        dia: eletiva89Choice.day,
        periodoId: p,
        turma: a.turma,
        professor: a.professor,
        disciplina: 'ELETIVA (8º–9º)',
        kind: 'ELETIVA',
        isDoubleStart: idx === 0,
        isDoubleEnd: idx === 1,
        area: a.area,
      });
    });
  }

  const eletivaEmTurmasSet = new Set(eletivaEmAllocs.map((a) => a.turma));
  const eletivaEmUsedProfs = new Set<string>(lockedEletivaProfsBySeg.EM);
  for (const a of eletivaEmAllocs) {
    if (eletivaEmUsedProfs.has(a.professor)) continue;
    eletivaEmUsedProfs.add(a.professor);
    [emEletivaChoice.p1, emEletivaChoice.p2].forEach((p, idx) => {
      if (!canPlaceEletivaPeriod(a.turma, a.professor, emEletivaChoice.day, p)) return;
      addSlot({
        id: `elet-em-${a.turma}-${emEletivaChoice.day}-${p}`,
        dia: emEletivaChoice.day,
        periodoId: p,
        turma: a.turma,
        professor: a.professor,
        disciplina: 'ELETIVA (EM)',
        kind: 'ELETIVA',
        isDoubleStart: idx === 0,
        isDoubleEnd: idx === 1,
        area: a.area,
      });
    });
  }

  // ATPCA por grupo (LGG, CN_MAT, CH), em 3 dias diferentes (ex: Terça, Quarta, Quinta)
  // Cada ATPCA tem 2 sessões (6ª–7ª manhã e 8ª–9ª tarde):
  // - PAAC do grupo participa em AMBOS (6ª–7ª E 8ª–9ª)!
  // - Docentes já ocupados em 8,9 (ex: Eletiva EM no mesmo dia) vão automaticamente em 6,7 (e vice-versa)!
  // - T2 SEM EFAF vão em 6,7; T2 COM EFAF (ex: ED FIS 02) vão em 8,9 para liberar 6,7 ao EFAF!
  const allEfafTeachersCount = teachers.filter((t) => !t.isTecnico && t.efafAulas > 0).length;

  (['LGG', 'CN_MAT', 'CH'] as AtpcaGroupId[]).forEach((grp) => {
    const day = atpcaSchedule[grp];
    const grpTeachers = teachers.filter(
      (t) => t.participatesAtpca && getAtpcaGroupForArea(t.area) === grp
    );
    const paacs = grpTeachers.filter((t) => t.isPaac);
    const nonPaacs = grpTeachers.filter((t) => !t.isPaac);

    // PAACs presentes em AMBOS (6ª-7ª e 8ª-9ª)!
    for (const paac of paacs) {
      if ((lockedInstCount.get(`${paac.id}|ATPCA`) || 0) >= 4) continue;
      const busyDay = teacherBusy.get(paac.id)!.get(day)!;
      [6, 7].forEach((p, idx) => {
        if (busyDay.has(p as NumericPeriodId)) return;
        addSlot({
          id: `atpca-${grp}-m-${paac.id}-${day}-${p}`,
          dia: day,
          periodoId: p as NumericPeriodId,
          turma: 'INSTITUCIONAL',
          professor: paac.id,
          disciplina: `ATPCA · ${grp === 'CN_MAT' ? 'CN/MAT/TEC' : grp} (PAAC)`,
          kind: 'ATPCA',
          isDoubleStart: idx === 0,
          isDoubleEnd: idx === 1,
          area: paac.area,
          atpcaGroup: grp,
        });
      });
      [8, 9].forEach((p, idx) => {
        if (busyDay.has(p as NumericPeriodId)) return;
        addSlot({
          id: `atpca-${grp}-t-${paac.id}-${day}-${p}`,
          dia: day,
          periodoId: p as NumericPeriodId,
          turma: 'INSTITUCIONAL',
          professor: paac.id,
          disciplina: `ATPCA · ${grp === 'CN_MAT' ? 'CN/MAT/TEC' : grp} (PAAC)`,
          kind: 'ATPCA',
          isDoubleStart: idx === 0,
          isDoubleEnd: idx === 1,
          area: paac.area,
          atpcaGroup: grp,
        });
      });
    }

    const paacsEfafBusyIn67 = paacs.filter((p) => p.efafAulas > 0).length;
    let efafBudgetIn67 = Math.max(0, allEfafTeachersCount - efafCount - paacsEfafBusyIn67);

    const sortedNonPaacs = [...nonPaacs].sort((a, b) => {
      const aT2PureEm = a.shift === 'T2' && a.efafAulas === 0;
      const bT2PureEm = b.shift === 'T2' && b.efafAulas === 0;
      if (aT2PureEm && !bT2PureEm) return -1;
      if (bT2PureEm && !aT2PureEm) return 1;
      const aT2WithEfaf = a.shift === 'T2' && a.efafAulas > 0;
      const bT2WithEfaf = b.shift === 'T2' && b.efafAulas > 0;
      if (aT2WithEfaf && !bT2WithEfaf) return 1;
      if (bT2WithEfaf && !aT2WithEfaf) return -1;
      return b.emAulas - a.emAulas || a.efafAulas - b.efafAulas;
    });

    const in67Set = new Set<string>();
    for (const t of sortedNonPaacs) {
      if ((lockedInstCount.get(`${t.id}|ATPCA`) || 0) >= 2) continue;
      const busyDay = teacherBusy.get(t.id)!.get(day)!;
      const busy89 = busyDay.has(8) || busyDay.has(9);
      const busy67 = busyDay.has(6) || busyDay.has(7);
      if (busy89 && !busy67) {
        in67Set.add(t.id);
        if (t.efafAulas > 0 && efafBudgetIn67 > 0) efafBudgetIn67--;
      } else if (!busy67 && t.efafAulas === 0) {
        in67Set.add(t.id);
      } else if (!busy67 && t.shift !== 'T2' && t.emAulas > 0 && efafBudgetIn67 > 0) {
        in67Set.add(t.id);
        efafBudgetIn67--;
      }
    }

    for (const t of sortedNonPaacs) {
      if ((lockedInstCount.get(`${t.id}|ATPCA`) || 0) >= 2) continue;
      const busyDay = teacherBusy.get(t.id)!.get(day)!;
      const go67 = in67Set.has(t.id);
      const periods: [NumericPeriodId, NumericPeriodId] = go67 ? [6, 7] : [8, 9];
      periods.forEach((p, idx) => {
        if (busyDay.has(p)) return;
        addSlot({
          id: `atpca-${grp}-${t.id}-${day}-${p}`,
          dia: day,
          periodoId: p,
          turma: 'INSTITUCIONAL',
          professor: t.id,
          disciplina: `ATPCA · ${grp === 'CN_MAT' ? 'CN/MAT/TEC' : grp}`,
          kind: 'ATPCA',
          isDoubleStart: idx === 0,
          isDoubleEnd: idx === 1,
          area: t.area,
          atpcaGroup: grp,
        });
      });
    }
  });

  // ATPCG na Segunda-feira (6,7 ou 8,9): respeitando qualquer ocupação prévia (ex: Eletiva ou aula travada)
  const regularTeachers = teachers.filter(
    (t) => t.participatesAtpcg && (lockedInstCount.get(`${t.id}|ATPCG`) || 0) < 2
  );
  const isBusySeg89 = (id: string) => {
    const b = teacherBusy.get(id)!.get('segunda')!;
    return b.has(8) || b.has(9);
  };
  const isBusySeg67 = (id: string) => {
    const b = teacherBusy.get(id)!.get('segunda')!;
    return b.has(6) || b.has(7);
  };
  const must67 = regularTeachers.filter(
    (t) =>
      !isBusySeg67(t.id) &&
      (isBusySeg89(t.id) || (t.shift === 'T2' && t.efafAulas === 0))
  );
  const remainingForAtpcg = regularTeachers
    .filter((t) => !must67.includes(t))
    .sort((a, b) => {
      const aT2WithEfaf = a.shift === 'T2' && a.efafAulas > 0;
      const bT2WithEfaf = b.shift === 'T2' && b.efafAulas > 0;
      if (aT2WithEfaf && !bT2WithEfaf) return 1;
      if (bT2WithEfaf && !aT2WithEfaf) return -1;
      return b.emAulas - a.emAulas || a.efafAulas - b.efafAulas;
    });

  const atpcgGroup67 = new Set<string>(must67.map((t) => t.id));
  const efafCapableRemaining = remainingForAtpcg.filter((t) => t.efafAulas > 0).length;
  const efafAlreadyIn67 = must67.filter((t) => t.efafAulas > 0).length;
  let efafBudgetAtpcg67 = Math.max(0, efafCapableRemaining + efafAlreadyIn67 - efafCount - efafAlreadyIn67);

  for (const t of remainingForAtpcg) {
    if (isBusySeg67(t.id)) continue;
    if (t.efafAulas === 0) {
      atpcgGroup67.add(t.id);
    } else if (t.shift !== 'T2' && (t.emAulas > 0 || t.isPaac) && efafBudgetAtpcg67 > 0) {
      atpcgGroup67.add(t.id);
      efafBudgetAtpcg67--;
    }
  }

  for (const t of regularTeachers) {
    const busySeg = teacherBusy.get(t.id)!.get('segunda')!;
    const in67 = atpcgGroup67.has(t.id);
    const periods: [NumericPeriodId, NumericPeriodId] = in67 ? [6, 7] : [8, 9];
    periods.forEach((p, idx) => {
      if (busySeg.has(p)) return;
      addSlot({
        id: `atpcg-${t.id}-segunda-${p}`,
        dia: 'segunda',
        periodoId: p,
        turma: 'INSTITUCIONAL',
        professor: t.id,
        disciplina: 'ATPCG',
        kind: 'ATPCG',
        isDoubleStart: idx === 0,
        isDoubleEnd: idx === 1,
        area: t.area,
      });
    });
  }

  // ALINHAMENTO GERAL na Sexta-feira (1 aula: 7 ou 8):
  const alinhamentoTeachers = teachers.filter(
    (t) => t.participatesAlinhamento && (lockedInstCount.get(`${t.id}|ALINHAMENTO`) || 0) < 1
  );
  const forceSex7 = new Set<string>();
  const forceSex8 = new Set<string>();

  for (const t of alinhamentoTeachers) {
    const busySex = teacherBusy.get(t.id)!.get('sexta')!;
    if (busySex.has(8) && !busySex.has(7)) {
      forceSex7.add(t.id);
    } else if (busySex.has(7) && !busySex.has(8)) {
      forceSex8.add(t.id);
    } else if (t.shift === 'T2' && t.efafAulas === 0) {
      forceSex7.add(t.id);
    } else if (t.shift === 'T2' && t.efafAulas > 0) {
      forceSex8.add(t.id);
    }
  }

  const flexSex = alinhamentoTeachers
    .filter((t) => !forceSex7.has(t.id) && !forceSex8.has(t.id))
    .sort((a, b) => b.emAulas - a.emAulas || a.efafAulas - b.efafAulas);

  let freeEfafAtSex7 =
    flexSex.filter((t) => t.efafAulas > 0).length +
    Array.from(forceSex8).filter((id) => (teacherMap.get(id)?.efafAulas || 0) > 0).length;

  for (const t of flexSex) {
    if ((t.emAulas > 0 || t.isPaac) && (t.efafAulas === 0 || freeEfafAtSex7 > efafCount)) {
      forceSex7.add(t.id);
      if (t.efafAulas > 0) freeEfafAtSex7--;
    } else {
      forceSex8.add(t.id);
    }
  }

  for (const t of alinhamentoTeachers) {
    const busySex = teacherBusy.get(t.id)!.get('sexta')!;
    const p: NumericPeriodId = forceSex7.has(t.id) ? 7 : 8;
    if (busySex.has(p)) continue;
    addSlot({
      id: `alin-${t.id}-sexta-${p}`,
      dia: 'sexta',
      periodoId: p,
      turma: 'INSTITUCIONAL',
      professor: t.id,
      disciplina: 'ALINHAMENTO GERAL',
      kind: 'ALINHAMENTO',
      area: t.area,
    });
  }

  // TUTORIA (1x) e INTERVALO DIRIGIDO (1x) no almoço/jantar dos alunos
  // Evitar dia de ATPCA do docente (especialmente PAAC que fica 6,7,8,9!) e Segunda (ATPCG)
  for (const t of teachers) {
    if (!t.participatesTutoria && !t.participatesIntervaloDirigido) continue;
    const hasLockedTut = (lockedInstCount.get(`${t.id}|TUTORIA`) || 0) > 0;
    const hasLockedInt = (lockedInstCount.get(`${t.id}|INTERVALO_DIRIGIDO`) || 0) > 0;
    if ((!t.participatesTutoria || hasLockedTut) && (!t.participatesIntervaloDirigido || hasLockedInt)) continue;
    const mealSlot = SHIFT_DEFINITIONS[t.shift].mealSlot || 'almoco';
    const grp = getAtpcaGroupForArea(t.area);
    const atpcaDay = t.participatesAtpca && grp ? atpcaSchedule[grp] : undefined;

    const preferredDays: DayId[] = shuffle(
      (['terca', 'quarta', 'quinta'] as DayId[]).filter((d) => d !== atpcaDay),
      rng
    );
    const fallbackDays: DayId[] = (['sexta', 'terca', 'quarta', 'quinta', 'segunda'] as DayId[]).filter(
      (d) => d !== atpcaDay && !preferredDays.includes(d)
    );
    const candidateDays = [...preferredDays, ...fallbackDays, ...(atpcaDay ? [atpcaDay] : [])].filter(
      (d) => !teacherBusy.get(t.id)!.get(d)!.has(mealSlot)
    );

    const tutDay = candidateDays[0];
    const intDay = candidateDays.find((d) => d !== tutDay) || candidateDays[0];

    if (t.participatesTutoria && !hasLockedTut && tutDay) {
      addSlot({
        id: `tut-${t.id}-${tutDay}-${mealSlot}`,
        dia: tutDay,
        periodoId: mealSlot,
        turma: 'INSTITUCIONAL',
        professor: t.id,
        disciplina: 'TUTORIA',
        kind: 'TUTORIA',
        area: t.area,
      });
    }
    if (t.participatesIntervaloDirigido && !hasLockedInt && intDay && !teacherBusy.get(t.id)!.get(intDay)!.has(mealSlot)) {
      addSlot({
        id: `intdir-${t.id}-${intDay}-${mealSlot}`,
        dia: intDay,
        periodoId: mealSlot,
        turma: 'INSTITUCIONAL',
        professor: t.id,
        disciplina: 'INTERVALO DIRIGIDO',
        kind: 'INTERVALO_DIRIGIDO',
        area: t.area,
      });
    }
  }

  // =========================================================================
  // FASE 2: ALOCAÇÃO DE AULAS REGULARES E TÉCNICAS
  // =========================================================================
  interface TaskBlock {
    allocation: AllocationRequirement;
    size: number;
    difficulty: number;
  }

  const isClosedBlockTeacher = (profId: string): boolean =>
    requiresTecnicoClosedBlocks(teacherMap.get(profId));
  const isClosedBlockSlot = (s: ScheduledSlot): boolean => isClosedBlockTeacher(s.professor);

  const tecTurmasSet = new Set(turmas.filter((t) => isTecnicoTurma(t.id, allocations)).map((t) => t.id));
  const isTecFirstPriorityAlloc = (a: Pick<AllocationRequirement, 'turma' | 'disciplina' | 'area'>): boolean =>
    tecTurmasSet.has(a.turma) && isTecnicoFirstPeriodDiscipline(a.disciplina, a.area);
  const isTecFirstPrioritySlot = (s: ScheduledSlot): boolean =>
    (s.kind === 'AULA' || s.kind === 'ELETIVA') &&
    tecTurmasSet.has(s.turma) &&
    isTecnicoFirstPeriodDiscipline(s.disciplina, s.area);

  const isSlotInFirstPeriodsPrefix = (s: ScheduledSlot): boolean => {
    if (typeof s.periodoId !== 'number') return false;
    const tCfg = turmaMap.get(s.turma);
    if (!tCfg || tCfg.allowedPeriods.length === 0) return false;
    const idx = tCfg.allowedPeriods.indexOf(s.periodoId as NumericPeriodId);
    if (idx < 0) return false;
    if (idx === 0) return true;
    for (let k = 0; k < idx; k++) {
      const prevP = tCfg.allowedPeriods[k];
      const prevIsPrio = slots.some(
        (other) =>
          other !== s &&
          other.turma === s.turma &&
          other.dia === s.dia &&
          other.periodoId === prevP &&
          isTecFirstPrioritySlot(other)
      );
      if (!prevIsPrio) return false;
    }
    return true;
  };

  const isProtectedTecFirstSlot = (s: ScheduledSlot): boolean =>
    isTecFirstPrioritySlot(s) && isSlotInFirstPeriodsPrefix(s);

  const regularAllocs = allocations
    .filter((a) => !a.isEletiva)
    .map((a) => ({ ...a, aulas: remainingRegularAulas.get(a.id) ?? a.aulas }))
    .filter((a) => a.aulas > 0);
  // Professores técnicos SEM turno fixo (shift === 'TECNICO') devem obrigatoriamente ter blocos fechados.
  // Professores técnicos COM turno fixo (T1/T2/T3) entram na grade pelo turno fixo (exceção da regra).
  const tecAllocs = regularAllocs.filter((a) => isClosedBlockTeacher(a.professor));
  const nonTecAllocs = regularAllocs.filter((a) => !isClosedBlockTeacher(a.professor));

  const getAllowedPeriods = (turmaId: string, profId: string): NumericPeriodId[] => {
    const turma = turmaMap.get(turmaId);
    const prof = teacherMap.get(profId);
    if (!turma || !prof) return [];
    const shiftSet = new Set(SHIFT_DEFINITIONS[prof.shift].periods);
    return turma.allowedPeriods.filter((p) => shiftSet.has(p));
  };

  const tecnicoAnchorDays: DayId[] = shuffle(['terca', 'quarta', 'quinta'], rng);
  const lggAtpcaDay = atpcaSchedule.LGG;

  // =========================================================================
  // FASE 2A: EMPACOTAMENTO DE PROFESSORES TÉCNICOS (SEM TURNO FIXO) EM BLOCOS FECHADOS
  // =========================================================================
  interface TecPackItem {
    alloc: AllocationRequirement;
    count: number;
  }
  interface TecTeacherPack {
    profId: string;
    items: TecPackItem[];
    size: number;
  }

  const t1NeedByTurma = new Map<string, number>();
  const t1NonPrioNeedByTurma = new Map<string, number>();
  const t3NeedByTurma = new Map<string, number>();
  const tecFirstNeedByTurma = new Map<string, number>();
  for (const a of nonTecAllocs) {
    const sh = teacherMap.get(a.professor)?.shift;
    const isPrio = isTecFirstPriorityAlloc(a);
    if (isPrio) {
      tecFirstNeedByTurma.set(a.turma, (tecFirstNeedByTurma.get(a.turma) || 0) + a.aulas);
    }
    if (sh === 'T1') {
      t1NeedByTurma.set(a.turma, (t1NeedByTurma.get(a.turma) || 0) + a.aulas);
      if (!isPrio) {
        t1NonPrioNeedByTurma.set(a.turma, (t1NonPrioNeedByTurma.get(a.turma) || 0) + a.aulas);
      }
    } else if (sh === 'T3') {
      t3NeedByTurma.set(a.turma, (t3NeedByTurma.get(a.turma) || 0) + a.aulas);
    }
  }

  const hasEnoughT1T3Slots = (turmaId: string, strictFirstMargin = true): boolean => {
    const tCfg = turmaMap.get(turmaId);
    if (!tCfg) return true;
    const needT1 = t1NeedByTurma.get(turmaId) || 0;
    const needT1NonPrio = t1NonPrioNeedByTurma.get(turmaId) || 0;
    const needT3 = t3NeedByTurma.get(turmaId) || 0;
    const needTecFirst = tecFirstNeedByTurma.get(turmaId) || 0;
    if (needT1 === 0 && needT3 === 0 && needTecFirst === 0) return true;
    const pFirst = tCfg.allowedPeriods[0];
    const pSecond = tCfg.allowedPeriods[1];
    let freeFirst = 0;
    let free89 = 0;
    let free8_11 = 0;
    for (const d of DAYS) {
      const tb = turmaBusy.get(turmaId)!.get(d.id)!;
      for (const p of tCfg.allowedPeriods) {
        if (tb.has(p)) continue;
        if (p === pFirst) freeFirst++;
        if (p === 8 || p === 9 || p === pFirst || p === pSecond) free89++;
        if (p >= 8 && p <= 11) free8_11++;
      }
    }
    const minFirstDays =
      needTecFirst > 0
        ? strictFirstMargin
          ? Math.min(4, Math.max(needTecFirst + 1, 2))
          : Math.min(needTecFirst, Math.ceil(needTecFirst / 2))
        : 0;
    return (
      freeFirst >= minFirstDays &&
      free89 >= Math.max(needT1, needT1NonPrio + needTecFirst) &&
      free8_11 >= needT1 + needT3
    );
  };

  const buildCandidatePackingsForTeacher = (profId: string, profAllocs: AllocationRequirement[]): TecTeacherPack[][] => {
    const sorted = [...profAllocs].sort(
      (a, b) => a.turma.localeCompare(b.turma) || b.aulas - a.aulas || a.disciplina.localeCompare(b.disciplina)
    );
    const total = sorted.reduce((acc, a) => acc + a.aulas, 0);
    if (total === 0) return [];
    const maxCap = 7;
    const minDays = Math.max(1, Math.ceil(total / maxCap));
    if (minDays === 1) {
      return [
        [
          {
            profId,
            items: sorted.map((a) => ({ alloc: a, count: a.aulas })),
            size: total,
          },
        ],
      ];
    }

    const partitionItems = (itemsList: TecPackItem[], maxResults: number): TecTeacherPack[][] => {
      const results: TecTeacherPack[][] = [];
      const seenSig = new Set<string>();
      const bins: TecPackItem[][] = Array.from({ length: minDays }, () => []);
      const binSums = new Array<number>(minDays).fill(0);
      const ordered = [...itemsList].sort((a, b) => b.count - a.count || a.alloc.turma.localeCompare(b.alloc.turma));

      const dfs = (idx: number) => {
        if (results.length >= maxResults) return;
        if (idx === ordered.length) {
          if (binSums.some((s) => s === 0)) return;
          const sig = [...binSums].sort((a, b) => b - a).join(',');
          if (seenSig.has(sig)) return;
          seenSig.add(sig);
          const packs: TecTeacherPack[] = bins
            .map((bItems, bIdx) => ({
              profId,
              items: [...bItems].sort((x, y) => x.alloc.turma.localeCompare(y.alloc.turma) || y.count - x.count),
              size: binSums[bIdx],
            }))
            .sort((a, b) => b.size - a.size);
          results.push(packs);
          return;
        }
        const it = ordered[idx];
        const triedSums = new Set<number>();
        for (let b = 0; b < minDays; b++) {
          if (binSums[b] + it.count > maxCap) continue;
          if (triedSums.has(binSums[b])) continue;
          triedSums.add(binSums[b]);
          bins[b].push(it);
          binSums[b] += it.count;
          dfs(idx + 1);
          binSums[b] -= it.count;
          bins[b].pop();
          if (results.length >= maxResults) return;
        }
      };

      dfs(0);
      return results;
    };

    const baseItems: TecPackItem[] = [];
    for (const a of sorted) {
      if (a.aulas <= maxCap) {
        baseItems.push({ alloc: a, count: a.aulas });
      } else {
        let rem = a.aulas;
        while (rem > 0) {
          const take = Math.min(maxCap, rem);
          baseItems.push({ alloc: a, count: take });
          rem -= take;
        }
      }
    }

    let candidatePackings = partitionItems(baseItems, 6);
    if (candidatePackings.length === 0) {
      // Dividir apenas o necessário se não couber em minDays sem quebrar uma disciplina
      let curItems = [...baseItems];
      for (let splitTry = 0; splitTry < 3 && candidatePackings.length === 0; splitTry++) {
        curItems.sort((a, b) => b.count - a.count);
        const biggestIdx = curItems.findIndex((x) => x.count >= 2);
        if (biggestIdx === -1) break;
        const big = curItems[biggestIdx];
        const half1 = Math.ceil(big.count / 2);
        const half2 = big.count - half1;
        curItems.splice(biggestIdx, 1, { alloc: big.alloc, count: half1 }, { alloc: big.alloc, count: half2 });
        candidatePackings = partitionItems(curItems, 6);
      }
    }
    if (candidatePackings.length === 0) {
      return [baseItems.map((it) => ({ profId, items: [it], size: it.count }))];
    }
    return candidatePackings;
  };

  let allTecPacksPlacedCleanly = false;
  const fallbackTecAllocs: AllocationRequirement[] = [];

  if (tecAllocs.length > 0) {
    const byTecProf = new Map<string, AllocationRequirement[]>();
    for (const a of tecAllocs) {
      const arr = byTecProf.get(a.professor) || [];
      arr.push(a);
      byTecProf.set(a.professor, arr);
    }

    const perProfCandidates = Array.from(byTecProf.entries()).map(([profId, list]) => ({
      profId,
      packings: buildCandidatePackingsForTeacher(profId, list),
    }));

    const buildPackListForAttempt = (variantIdx: number): TecTeacherPack[] => {
      const out: TecTeacherPack[] = [];
      for (const entry of perProfCandidates) {
        if (entry.packings.length === 0) continue;
        const pickIdx =
          variantIdx === 0
            ? Math.floor(rng() * entry.packings.length)
            : (variantIdx - 1) % entry.packings.length;
        out.push(...entry.packings[pickIdx]);
      }
      out.sort((a, b) => b.size - a.size || (rng() - 0.5));
      return out;
    };

    const getOrderedItemVariants = (items: TecPackItem[]): TecPackItem[][] => {
      if (items.length <= 1) return [items];
      const uniqueTurmas = Array.from(new Set(items.map((it) => it.alloc.turma)));
      if (uniqueTurmas.length <= 1) return [items];
      const reversed = [...items].reverse();
      return [items, reversed];
    };

    const trySolveTecPacks = (
      packs: TecTeacherPack[],
      strictAnchorOnly: boolean,
      strictFirstMargin = true
    ): boolean => {
      const profDaysUsed = new Map<string, Set<DayId>>();
      const dayTecSlotsCount = new Map<DayId, number>();
      DAYS.forEach((d) => dayTecSlotsCount.set(d.id, lockedTecDayCount.get(d.id) || 0));

      const committedSlots: ScheduledSlot[] = [];
      let nodesVisited = 0;
      const MAX_NODES = 4500;

      const placeSlotTemp = (slot: ScheduledSlot) => {
        slots.push(slot);
        committedSlots.push(slot);
        turmaBusy.get(slot.turma)!.get(slot.dia)!.add(slot.periodoId);
        setProfBusy(slot.professor, slot.dia, slot.periodoId, slot.kind);
        dayTecSlotsCount.set(slot.dia, (dayTecSlotsCount.get(slot.dia) || 0) + 1);
      };

      const rollbackTo = (prevLen: number) => {
        while (committedSlots.length > prevLen) {
          const s = committedSlots.pop()!;
          const idx = slots.lastIndexOf(s);
          if (idx >= 0) slots.splice(idx, 1);
          turmaBusy.get(s.turma)!.get(s.dia)!.delete(s.periodoId);
          delProfBusy(s.professor, s.dia, s.periodoId);
          dayTecSlotsCount.set(s.dia, Math.max(0, (dayTecSlotsCount.get(s.dia) || 0) - 1));
        }
      };

      const dfsPack = (pIdx: number): boolean => {
        if (pIdx >= packs.length) return true;
        if (++nodesVisited > MAX_NODES) return false;

        const pack = packs[pIdx];
        const prof = teacherMap.get(pack.profId);
        if (!prof) return false;
        const profAllowedSet = new Set(SHIFT_DEFINITIONS[prof.shift].periods);
        const usedDays = profDaysUsed.get(pack.profId) || new Set<DayId>();

        interface PackCandidate {
          dia: DayId;
          assignment: Array<{ alloc: AllocationRequirement; period: NumericPeriodId }>;
          score: number;
        }
        const candidates: PackCandidate[] = [];
        const dayOrder = shuffle([...DAYS], rng);

        for (const d of dayOrder) {
          if (usedDays.has(d.id)) continue;
          const isAnchor = tecnicoAnchorDays.includes(d.id);
          if (strictAnchorOnly && clusterTecnicoDays && minTecDaysNeeded <= 3 && !isAnchor) continue;

          const tbProf = teacherBusy.get(pack.profId)!.get(d.id)!;
          // Em 1 sala fixa, verificar folga diária da sala única (7 aulas/dia)
          if (resolvedTecRoomIds.length === 1 && tecRoomCap === 1) {
            const curDayCount = dayTecSlotsCount.get(d.id) || 0;
            if (curDayCount + pack.size > 7) continue;
          }

          const itemVariants = getOrderedItemVariants(pack.items);
          for (const variant of itemVariants) {
            // Para turmas envolvidas, descobrir períodos contíguos comuns disponíveis (preferindo faixa EM [8..14])
            const emPeriods: NumericPeriodId[] = [8, 9, 10, 11, 12, 13, 14];
            for (let startIdx = 0; startIdx <= emPeriods.length - pack.size; startIdx++) {
              const slice = emPeriods.slice(startIdx, startIdx + pack.size);
              if (slice.some((p) => !profAllowedSet.has(p) || tbProf.has(p))) continue;

              const assignment: Array<{ alloc: AllocationRequirement; period: NumericPeriodId }> = [];
              let cursor = 0;
              let fitsAll = true;
              for (const it of variant) {
                const tCfg = turmaMap.get(it.alloc.turma);
                const tbT = turmaBusy.get(it.alloc.turma)!.get(d.id)!;
                const tAllowed = tCfg ? new Set(tCfg.allowedPeriods) : new Set<NumericPeriodId>();
                for (let k = 0; k < it.count; k++) {
                  const p = slice[cursor++];
                  if (!tAllowed.has(p) || tbT.has(p)) {
                    fitsAll = false;
                    break;
                  }
                  if (
                    !canAccommodateRoomChange(d.id, p, [
                      {
                        disciplina: it.alloc.disciplina,
                        area: it.alloc.area,
                        professor: it.alloc.professor,
                        isTecnico: true,
                      },
                    ])
                  ) {
                    fitsAll = false;
                    break;
                  }
                  assignment.push({ alloc: it.alloc, period: p });
                }
                if (!fitsAll) break;
              }
              if (!fitsAll) continue;

              let sc = 0;
              if (clusterTecnicoDays) {
                sc += isAnchor ? (minTecDaysNeeded <= 3 ? 2500 : 200) : 0;
                const curDayTec = dayTecSlotsCount.get(d.id) || 0;
                if (resolvedTecRoomIds.length === 1 && tecRoomCap === 1) {
                  const remAfter = 7 - (curDayTec + pack.size);
                  if (remAfter === 0) sc += 900;
                  else if (remAfter === 1) sc -= 1800; // evita sobrar 1 horário órfão inutilizável na sala única
                  else sc += 250;
                } else if (curDayTec > 0) {
                  sc += 350;
                }
              }
              // Preservar primeiras aulas (8ª-9ª) para PV / Eletiva / OE Mat / OE Port no Técnico e docentes T1
              const touches8 = slice.includes(8);
              const touches9 = slice.includes(9);
              const touchesTecFirstTurma = variant.some((it) => (tecFirstNeedByTurma.get(it.alloc.turma) || 0) > 0);
              const touchesT1Turma = variant.some((it) => (t1NeedByTurma.get(it.alloc.turma) || 0) > 0);
              if (touches8 && touchesTecFirstTurma && pack.size <= 6) {
                sc -= 2800;
              }
              if (touches9 && touchesTecFirstTurma && pack.size <= 5) {
                sc -= 550;
              }
              if ((touches8 || touches9) && touchesT1Turma && pack.size <= 5) {
                sc -= 240;
              }
              sc += startIdx * 80; // prefere empurrar blocos menores para 10ª-14ª deixando primeiras aulas livres
              sc += rng() * 6;
              candidates.push({ dia: d.id, assignment, score: sc });
            }
          }
        }

        candidates.sort((a, b) => b.score - a.score);
        const branchLimit = Math.min(candidates.length, 10);
        for (let i = 0; i < branchLimit; i++) {
          const cand = candidates[i];
          const prevLen = committedSlots.length;
          const touchedTurmas = new Set<string>();
          for (const step of cand.assignment) {
            touchedTurmas.add(step.alloc.turma);
            placeSlotTemp({
              id: `aula-${step.alloc.turma}-${cand.dia}-${step.period}-${step.alloc.disciplina.replace(/\W+/g, '')}-${slots.length}`,
              dia: cand.dia,
              periodoId: step.period,
              turma: step.alloc.turma,
              professor: step.alloc.professor,
              disciplina: step.alloc.disciplina,
              kind: 'AULA',
              isTecnico: true,
              area: step.alloc.area,
            });
          }

          let t1t3Ok = true;
          for (const tId of touchedTurmas) {
            if (!hasEnoughT1T3Slots(tId, strictFirstMargin)) {
              t1t3Ok = false;
              break;
            }
          }

          if (t1t3Ok) {
            usedDays.add(cand.dia);
            profDaysUsed.set(pack.profId, usedDays);
            if (dfsPack(pIdx + 1)) {
              return true;
            }
            usedDays.delete(cand.dia);
          }
          rollbackTo(prevLen);
        }

        return false;
      };

      const ok = dfsPack(0);
      if (!ok) {
        rollbackTo(0);
        return false;
      }

      // Atualizar contadores usados nas fases seguintes
      for (const s of committedSlots) {
        const key = `${s.turma}|${s.dia}|${s.disciplina}`;
        classDaySubjectCount.set(key, (classDaySubjectCount.get(key) || 0) + 1);
        tecnicoDayTotal.set(s.dia, (tecnicoDayTotal.get(s.dia) || 0) + 1);
        const tKey = `${s.turma}|${s.dia}`;
        turmaTecDayCount.set(tKey, (turmaTecDayCount.get(tKey) || 0) + 1);
      }
      return true;
    };

    const attemptConfigs: Array<{ strictAnchor: boolean; strictFirst: boolean }> =
      clusterTecnicoDays && minTecDaysNeeded <= 3
        ? [
            { strictAnchor: true, strictFirst: true },
            { strictAnchor: false, strictFirst: true },
            { strictAnchor: false, strictFirst: false },
          ]
        : [
            { strictAnchor: false, strictFirst: true },
            { strictAnchor: false, strictFirst: false },
          ];
    for (const cfg of attemptConfigs) {
      for (let v = 0; v < 6 && !allTecPacksPlacedCleanly; v++) {
        const packs = buildPackListForAttempt(v);
        if (trySolveTecPacks(packs, cfg.strictAnchor, cfg.strictFirst)) {
          allTecPacksPlacedCleanly = true;
        }
      }
      if (allTecPacksPlacedCleanly) break;
    }

    // Fallback por professor: se o empacotamento global falhar em planilhas extremas,
    // garante blocos fechados individualmente para o máximo possível de professores técnicos.
    if (!allTecPacksPlacedCleanly) {
      const placedProfIds = new Set<string>();
      const sortedEntries = [...perProfCandidates].sort(
        (a, b) =>
          (b.packings[0]?.reduce((s, p) => s + p.size, 0) || 0) -
          (a.packings[0]?.reduce((s, p) => s + p.size, 0) || 0)
      );
      for (const entry of sortedEntries) {
        let placedThisProf = false;
        for (const packing of entry.packings) {
          if (trySolveTecPacks(packing, false, false)) {
            placedThisProf = true;
            placedProfIds.add(entry.profId);
            break;
          }
        }
        if (!placedThisProf) {
          const profAllocs = byTecProf.get(entry.profId) || [];
          fallbackTecAllocs.push(...profAllocs);
        }
      }
      if (fallbackTecAllocs.length === 0 && placedProfIds.size === byTecProf.size) {
        allTecPacksPlacedCleanly = true;
      }
    }
  }

  interface TaskBlock {
    allocation: AllocationRequirement;
    size: number;
    difficulty: number;
  }

  const rawTasks: TaskBlock[] = [];

  for (const a of [...nonTecAllocs, ...fallbackTecAllocs]) {
    const chunks = buildChunks(a.aulas, preferDoubles);
    chunks.forEach((sz) => {
      rawTasks.push({
        allocation: a,
        size: sz,
        difficulty: 0,
      });
    });
  }

  const profLoadCount = new Map<string, number>();
  for (const a of allocations) {
    profLoadCount.set(a.professor, (profLoadCount.get(a.professor) || 0) + a.aulas);
  }

  const countFreeFirstDaysForTurma = (turmaId: string): number => {
    const tCfg = turmaMap.get(turmaId);
    if (!tCfg || tCfg.allowedPeriods.length === 0) return 5;
    const pFirst = tCfg.allowedPeriods[0];
    let free = 0;
    for (const d of DAYS) {
      if (!turmaBusy.get(turmaId)!.get(d.id)!.has(pFirst)) free++;
    }
    return free;
  };

  for (const tk of rawTasks) {
    const tCfg = teacherMap.get(tk.allocation.professor);
    const tSeg = turmaMap.get(tk.allocation.turma)?.segment || 'EFAF';
    const isCross =
      tCfg &&
      ((tCfg.shift === 'T1' && tSeg === 'EM') ||
        (tCfg.shift === 'T2' && tSeg === 'EFAF') ||
        tCfg.shift === 'T3');
    const isTodasRule = Boolean(getTodasAllowedRooms(tk.allocation.disciplina, tk.allocation.isTecnico));
    const hasExclusiveRoom = touchesExclusiveRoom(
      tk.allocation.disciplina,
      tk.allocation.area,
      tk.allocation.isTecnico
    );
    const isTecFirst = isTecFirstPriorityAlloc(tk.allocation);
    const firstScarcityBonus = isTecFirst ? (5 - countFreeFirstDaysForTurma(tk.allocation.turma)) * 350 : 0;
    tk.difficulty =
      (isTecFirst ? 6500 + firstScarcityBonus : 0) +
      (tk.allocation.isTecnico ? (forceSameTec ? 4200 : 2200) : 0) +
      (isTodasRule ? 1800 : 0) +
      (hasExclusiveRoom && !isTodasRule ? 1500 : 0) +
      (isCross ? 1600 : 0) +
      (tCfg?.isPaac ? 450 : 0) +
      (tk.size === 2 ? 120 : 0) +
      (tk.allocation.isPureLPorMAT ? 40 : 0) +
      (profLoadCount.get(tk.allocation.professor) || 0) * 3 +
      rng() * 12;
  }

  rawTasks.sort((a, b) => b.difficulty - a.difficulty);

  const tryPlaceBlock = (
    alloc: AllocationRequirement,
    size: number,
    allowSameDayDuplicate = false
  ): { dia: DayId; periods: NumericPeriodId[] } | null => {
    const turma = turmaMap.get(alloc.turma);
    const prof = teacherMap.get(alloc.professor);
    if (!turma || !prof) return null;

    const allowed = getAllowedPeriods(alloc.turma, alloc.professor);
    if (allowed.length === 0) return null;

    let bestCandidate: { dia: DayId; periods: NumericPeriodId[]; score: number } | null = null;

    const isTecFirst = isTecFirstPriorityAlloc(alloc);
    const isClosedTecProf = isClosedBlockTeacher(alloc.professor);
    const isPeriodValidTecPrefix = (dId: DayId, pStart: NumericPeriodId): boolean => {
      const idx = turma.allowedPeriods.indexOf(pStart);
      if (idx === -1) return false;
      for (let k = 0; k < idx; k++) {
        const prevP = turma.allowedPeriods[k];
        const prevIsPrio = slots.some(
          (s) =>
            (s.kind === 'AULA' || s.kind === 'ELETIVA') &&
            s.turma === alloc.turma &&
            s.dia === dId &&
            s.periodoId === prevP &&
            isTecFirstPrioritySlot(s)
        );
        if (!prevIsPrio) return false;
      }
      return true;
    };

    for (const d of DAYS) {
      const tbTurma = turmaBusy.get(alloc.turma)!.get(d.id)!;
      const tbProf = teacherBusy.get(alloc.professor)!.get(d.id)!;
      const existingSameSubj = classDaySubjectCount.get(`${alloc.turma}|${d.id}|${alloc.disciplina}`) || 0;

      if (!alloc.isTecnico && !allowSameDayDuplicate && existingSameSubj > 0) continue;
      if (!alloc.isTecnico && existingSameSubj + size > 2) continue;

      if (size === 2) {
        for (let idx = 0; idx < allowed.length - 1; idx++) {
          const p1 = allowed[idx];
          const p2 = allowed[idx + 1];
          if (!isConsecutivePairAllowed(p1, p2, false)) continue;
          if (tbTurma.has(p1) || tbTurma.has(p2) || tbProf.has(p1) || tbProf.has(p2)) continue;
          const lunchRes = checkTeacherLunch(prof, d.id, [
            { p: p1, kind: 'AULA' },
            { p: p2, kind: 'AULA' },
          ]);
          if (!lunchRes.ok) continue;
          if (
            !canAccommodateRoomChange(d.id, p1, [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }]) ||
            !canAccommodateRoomChange(d.id, p2, [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }])
          ) {
            continue;
          }

          let sc = 0;
          if (isTecFirst) {
            const p1Idx = turma.allowedPeriods.indexOf(p1);
            const p2Idx = turma.allowedPeriods.indexOf(p2);
            if (isPeriodValidTecPrefix(d.id, p1) && p2Idx === p1Idx + 1) {
              sc += p1Idx === 0 ? 60000 : 54000;
            } else {
              sc -= 60000;
            }
          }
          if (isClosedTecProf) {
            const profDayNums = Array.from(tbProf).filter((x): x is NumericPeriodId => typeof x === 'number');
            if (profDayNums.length > 0) {
              const adj = profDayNums.includes((p1 - 1) as NumericPeriodId) || profDayNums.includes((p2 + 1) as NumericPeriodId);
              sc += adj ? 4500 : -6500;
            }
          }
          if (lunchRes.eatenActivityKind && FORMACAO_KINDS.has(lunchRes.eatenActivityKind)) {
            sc -= 2200;
          } else if (lunchRes.eatsMinutes > 0) {
            sc -= 80;
          }
          if (isConsecutivePairAllowed(p1, p2, true)) sc += 550;
          if (avoidPureLpMatThuFri && alloc.isPureLPorMAT && (d.id === 'quinta' || d.id === 'sexta')) {
            sc -= 1400;
          }
          if (clusterTecnicoDays && alloc.isTecnico) {
            const isAnchor = tecnicoAnchorDays.includes(d.id);
            const strictAnchor = !forceSameTec || minTecDaysNeeded <= tecnicoAnchorDays.length;
            if (strictAnchor && !isAnchor && !allowSameDayDuplicate) continue;
            const tecTurma = turmaTecDayCount.get(`${alloc.turma}|${d.id}`) || 0;
            const tecGeral = tecnicoDayTotal.get(d.id) || 0;
            sc += isAnchor ? (strictAnchor ? 2500 : 250) : (strictAnchor ? -4500 : 0);
            sc += tecTurma * 320 + tecGeral * (strictAnchor ? 55 : 15);
            const isReservedForT1T3 = (p1 === 8 || p1 === 9 || p2 === 8 || p2 === 9) && d.id !== lggAtpcaDay;
            sc += isReservedForT1T3 ? -600 : 250;
            if (tbTurma.has((p1 - 1) as PeriodId) || tbTurma.has((p2 + 1) as PeriodId)) sc += 120;
          } else {
            if (tbProf.has((p1 - 1) as PeriodId) || tbProf.has((p2 + 1) as PeriodId)) sc += 80;
            sc -= tbProf.size * 10;
            const mSlot = SHIFT_DEFINITIONS[prof.shift].mealSlot;
            if (mSlot && tbProf.has(mSlot)) {
              const adjMealNums = prof.shift === 'T2' ? [12, 13] : [5, 6];
              if (adjMealNums.includes(p1) || adjMealNums.includes(p2)) sc -= 90;
            }
            if (
              !eletivaEmTurmasSet.has(alloc.turma) &&
              turma.segment === 'EM' &&
              d.id === emEletivaChoice.day &&
              (p1 === emEletivaChoice.p1 || p2 === emEletivaChoice.p2)
            ) {
              sc += 650;
            }
          }
          sc += rng() * 8;

          if (!bestCandidate || sc > bestCandidate.score) {
            bestCandidate = { dia: d.id, periods: [p1, p2], score: sc };
          }
        }
      } else {
        for (const p1 of allowed) {
          if (tbTurma.has(p1) || tbProf.has(p1)) continue;
          const lunchRes = checkTeacherLunch(prof, d.id, [{ p: p1, kind: 'AULA' }]);
          if (!lunchRes.ok) continue;
          if (
            !canAccommodateRoomChange(d.id, p1, [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }])
          ) {
            continue;
          }

          let sc = 0;
          if (isTecFirst) {
            const p1Idx = turma.allowedPeriods.indexOf(p1);
            if (isPeriodValidTecPrefix(d.id, p1)) {
              sc += p1Idx === 0 ? 60000 : 54000 - p1Idx * 1000;
              if (
                resolvedTecRoomIds.length === 1 &&
                tecRoomCap === 1 &&
                nonTecAllocs.some((a) => a.turma === alloc.turma && a.isTecnico)
              ) {
                const tecRoomBusyHere = slots.some(
                  (s) => s.kind === 'AULA' && s.isTecnico && s.dia === d.id && s.periodoId === p1
                );
                if (tecRoomBusyHere) sc += 12000;
              }
            } else {
              sc -= 60000;
            }
          }
          if (isClosedTecProf) {
            const profDayNums = Array.from(tbProf).filter((x): x is NumericPeriodId => typeof x === 'number');
            if (profDayNums.length > 0) {
              const adj = profDayNums.includes((p1 - 1) as NumericPeriodId) || profDayNums.includes((p1 + 1) as NumericPeriodId);
              sc += adj ? 4500 : -6500;
            }
          }
          if (lunchRes.eatenActivityKind && FORMACAO_KINDS.has(lunchRes.eatenActivityKind)) {
            sc -= 2200;
          } else if (lunchRes.eatsMinutes > 0) {
            sc -= 80;
          }
          if (avoidPureLpMatThuFri && alloc.isPureLPorMAT && (d.id === 'quinta' || d.id === 'sexta')) {
            sc -= 1400;
          }
          if (clusterTecnicoDays && alloc.isTecnico) {
            const isAnchor = tecnicoAnchorDays.includes(d.id);
            const strictAnchor = !forceSameTec || minTecDaysNeeded <= tecnicoAnchorDays.length;
            if (strictAnchor && !isAnchor && !allowSameDayDuplicate) continue;
            const tecTurma = turmaTecDayCount.get(`${alloc.turma}|${d.id}`) || 0;
            const tecGeral = tecnicoDayTotal.get(d.id) || 0;
            sc += isAnchor ? (strictAnchor ? 2500 : 250) : (strictAnchor ? -4500 : 0);
            sc += tecTurma * 320 + tecGeral * (strictAnchor ? 55 : 15);
            const isReservedForT1T3 = (p1 === 8 || p1 === 9) && d.id !== lggAtpcaDay;
            sc += isReservedForT1T3 ? -600 : 250;
          } else {
            if (tbProf.has((p1 - 1) as PeriodId) || tbProf.has((p1 + 1) as PeriodId)) sc += 80;
            sc -= tbProf.size * 10;
            const mSlot = SHIFT_DEFINITIONS[prof.shift].mealSlot;
            if (mSlot && tbProf.has(mSlot)) {
              const adjMealNums = prof.shift === 'T2' ? [12, 13] : [5, 6];
              if (adjMealNums.includes(p1)) sc -= 90;
            }
            if (
              !eletivaEmTurmasSet.has(alloc.turma) &&
              turma.segment === 'EM' &&
              d.id === emEletivaChoice.day &&
              (p1 === emEletivaChoice.p1 || p1 === emEletivaChoice.p2)
            ) {
              sc += 650;
            }
          }
          if (tbTurma.has((p1 - 1) as PeriodId) || tbTurma.has((p1 + 1) as PeriodId)) sc += 40;
          sc += rng() * 8;

          if (!bestCandidate || sc > bestCandidate.score) {
            bestCandidate = { dia: d.id, periods: [p1], score: sc };
          }
        }
      }
    }

    if (!bestCandidate) return null;

    bestCandidate.periods.forEach((p, idx) => {
      addSlot({
        id: `aula-${alloc.turma}-${bestCandidate!.dia}-${p}-${alloc.disciplina.replace(/\W+/g, '')}-${slots.length}`,
        dia: bestCandidate!.dia,
        periodoId: p,
        turma: alloc.turma,
        professor: alloc.professor,
        disciplina: alloc.disciplina,
        kind: 'AULA',
        isDoubleStart: bestCandidate!.periods.length === 2 && idx === 0,
        isDoubleEnd: bestCandidate!.periods.length === 2 && idx === 1,
        isTecnico: alloc.isTecnico,
        area: alloc.area,
      });
    });

    const key = `${alloc.turma}|${bestCandidate.dia}|${alloc.disciplina}`;
    classDaySubjectCount.set(key, (classDaySubjectCount.get(key) || 0) + bestCandidate.periods.length);
    if (alloc.isTecnico) {
      tecnicoDayTotal.set(bestCandidate.dia, (tecnicoDayTotal.get(bestCandidate.dia) || 0) + bestCandidate.periods.length);
      const tKey = `${alloc.turma}|${bestCandidate.dia}`;
      turmaTecDayCount.set(tKey, (turmaTecDayCount.get(tKey) || 0) + bestCandidate.periods.length);
    }

    return { dia: bestCandidate.dia, periods: bestCandidate.periods };
  };

  const pendingSingles: AllocationRequirement[] = [];
  for (const tk of rawTasks) {
    const placed = tryPlaceBlock(tk.allocation, tk.size, false);
    if (!placed) {
      if (tk.size === 2) {
        pendingSingles.push(tk.allocation, tk.allocation);
      } else {
        pendingSingles.push(tk.allocation);
      }
    }
  }

  const stillFailed: AllocationRequirement[] = [];
  for (const alloc of pendingSingles) {
    if (!tryPlaceBlock(alloc, 1, false)) {
      stillFailed.push(alloc);
    }
  }

  const tryRepairSingle = (alloc: AllocationRequirement): boolean => {
    const turma = turmaMap.get(alloc.turma);
    const prof = teacherMap.get(alloc.professor);
    if (!turma || !prof) return false;
    const allowed = getAllowedPeriods(alloc.turma, alloc.professor);

    // 3a. Mover blocker X de `alloc.turma`
    for (const d of DAYS) {
      const tbProf = teacherBusy.get(alloc.professor)!.get(d.id)!;
      const tbTurma = turmaBusy.get(alloc.turma)!.get(d.id)!;

      for (const p of allowed) {
        if (tbProf.has(p) || !tbTurma.has(p)) continue;
        if (!checkTeacherLunch(prof, d.id, [{ p, kind: 'AULA' }]).ok) continue;

        const blocker = slots.find(
          (s) =>
            s.turma === alloc.turma &&
            s.dia === d.id &&
            s.periodoId === p &&
            s.kind === 'AULA' &&
            !isLockedSlot(s) &&
            !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
            !isProtectedTecFirstSlot(s)
        );
        if (!blocker) continue;
        const blockerProf = teacherMap.get(blocker.professor);
        if (!blockerProf) continue;

        const blockerAllowed = getAllowedPeriods(blocker.turma, blocker.professor);
        for (const d2 of DAYS) {
          const tbTurma2 = turmaBusy.get(alloc.turma)!.get(d2.id)!;
          const tbBlockerProf2 = teacherBusy.get(blocker.professor)!.get(d2.id)!;
          for (const p2 of blockerAllowed) {
            if (tbTurma2.has(p2) || tbBlockerProf2.has(p2)) continue;
            if (!checkTeacherLunch(blockerProf, d2.id, [{ p: p2, kind: 'AULA' }]).ok) continue;
            if (
              !canAccommodateRoomChange(
                d.id,
                p,
                [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                [blocker]
              ) ||
              !canAccommodateRoomChange(d2.id, p2, [
                { disciplina: blocker.disciplina, area: blocker.area || 'OUTRAS', professor: blocker.professor, isTecnico: blocker.isTecnico },
              ])
            ) {
              continue;
            }

            tbTurma.delete(p);
            delProfBusy(blocker.professor, d.id, p);
            tbTurma2.add(p2);
            setProfBusy(blocker.professor, d2.id, p2, blocker.kind);
            blocker.dia = d2.id;
            blocker.periodoId = p2;

            addSlot({
              id: `aula-${alloc.turma}-${d.id}-${p}-${alloc.disciplina.replace(/\W+/g, '')}-r1-${slots.length}`,
              dia: d.id,
              periodoId: p,
              turma: alloc.turma,
              professor: alloc.professor,
              disciplina: alloc.disciplina,
              kind: 'AULA',
              isTecnico: alloc.isTecnico,
              area: alloc.area,
            });
            return true;
          }
        }
      }
    }

    // 3b. Mover blocker Y de `alloc.professor`
    for (const d of DAYS) {
      const tbProf = teacherBusy.get(alloc.professor)!.get(d.id)!;
      const tbTurma = turmaBusy.get(alloc.turma)!.get(d.id)!;

      for (const p of allowed) {
        if (tbTurma.has(p) || !tbProf.has(p)) continue;

        const pBlocker = slots.find(
          (s) =>
            s.professor === alloc.professor &&
            s.dia === d.id &&
            s.periodoId === p &&
            s.kind === 'AULA' &&
            !isLockedSlot(s) &&
            !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
            !isProtectedTecFirstSlot(s)
        );
        if (!pBlocker) continue;
        const pAllowed = getAllowedPeriods(pBlocker.turma, pBlocker.professor);

        for (const d2 of DAYS) {
          const tbOtherTurma2 = turmaBusy.get(pBlocker.turma)!.get(d2.id)!;
          const tbProf2 = teacherBusy.get(alloc.professor)!.get(d2.id)!;
          for (const p2 of pAllowed) {
            if (tbOtherTurma2.has(p2) || tbProf2.has(p2)) continue;
            if (!checkTeacherLunch(prof, d2.id, [{ p: p2, kind: 'AULA' }]).ok) continue;
            if (
              !canAccommodateRoomChange(
                d.id,
                p,
                [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                [pBlocker]
              ) ||
              !canAccommodateRoomChange(d2.id, p2, [
                { disciplina: pBlocker.disciplina, area: pBlocker.area || 'OUTRAS', professor: pBlocker.professor, isTecnico: pBlocker.isTecnico },
              ])
            ) {
              continue;
            }

            tbOtherTurma2.add(p2);
            turmaBusy.get(pBlocker.turma)!.get(d.id)!.delete(p);
            delProfBusy(alloc.professor, d.id, p);
            setProfBusy(alloc.professor, d2.id, p2, pBlocker.kind);
            pBlocker.dia = d2.id;
            pBlocker.periodoId = p2;

            addSlot({
              id: `aula-${alloc.turma}-${d.id}-${p}-${alloc.disciplina.replace(/\W+/g, '')}-r2-${slots.length}`,
              dia: d.id,
              periodoId: p,
              turma: alloc.turma,
              professor: alloc.professor,
              disciplina: alloc.disciplina,
              kind: 'AULA',
              isTecnico: alloc.isTecnico,
              area: alloc.area,
            });
            return true;
          }
        }
      }
    }

    // 3c. Mover Tutoria/IntDirigido para liberar almoço (apenas confirmar se a troca do blocker realmente funcionar)
    for (const d of DAYS) {
      const tbProf = teacherBusy.get(alloc.professor)!.get(d.id)!;
      const tbTurma = turmaBusy.get(alloc.turma)!.get(d.id)!;
      for (const p of allowed) {
        if (tbProf.has(p) || !tbTurma.has(p)) continue;
        let pendingMealMove: { slot: ScheduledSlot; fromDay: DayId; toDay: DayId } | null = null;
        if (!checkTeacherLunch(prof, d.id, [{ p, kind: 'AULA' }]).ok) {
          const mealEvent = slots.find(
            (s) =>
              s.professor === alloc.professor &&
              s.dia === d.id &&
              !isLockedSlot(s) &&
              (s.kind === 'TUTORIA' || s.kind === 'INTERVALO_DIRIGIDO')
          );
          if (mealEvent) {
            const grp = getAtpcaGroupForArea(prof.area);
            const paacBlockedDay = prof.isPaac && grp ? atpcaSchedule[grp] : undefined;
            const altDay = DAYS.find((dd) => {
              if (dd.id === d.id || dd.id === paacBlockedDay) return false;
              const busyAlt = teacherBusy.get(alloc.professor)!.get(dd.id)!;
              if (busyAlt.has(mealEvent.periodoId)) return false;
              return checkTeacherLunch(prof, dd.id, [{ p: mealEvent.periodoId, kind: mealEvent.kind }]).ok;
            });
            if (altDay) {
              if (checkTeacherLunch(prof, d.id, [{ p, kind: 'AULA' }], [mealEvent.periodoId]).ok) {
                pendingMealMove = { slot: mealEvent, fromDay: d.id, toDay: altDay.id };
              }
            }
          }
          if (!pendingMealMove) continue;
        }

        const blocker = slots.find(
          (s) =>
            s.turma === alloc.turma &&
            s.dia === d.id &&
            s.periodoId === p &&
            s.kind === 'AULA' &&
            !isLockedSlot(s) &&
            !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
            !isProtectedTecFirstSlot(s)
        );
        if (!blocker) continue;
        const blockerProf = teacherMap.get(blocker.professor);
        if (!blockerProf) continue;

        const blockerAllowed = getAllowedPeriods(blocker.turma, blocker.professor);
        for (const d2 of DAYS) {
          const tbTurma2 = turmaBusy.get(alloc.turma)!.get(d2.id)!;
          const tbBlocker2 = teacherBusy.get(blocker.professor)!.get(d2.id)!;
          for (const p2 of blockerAllowed) {
            if (tbTurma2.has(p2) || tbBlocker2.has(p2)) continue;
            if (!checkTeacherLunch(blockerProf, d2.id, [{ p: p2, kind: 'AULA' }]).ok) continue;
            if (
              !canAccommodateRoomChange(
                d.id,
                p,
                [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                [blocker]
              ) ||
              !canAccommodateRoomChange(d2.id, p2, [
                { disciplina: blocker.disciplina, area: blocker.area || 'OUTRAS', professor: blocker.professor, isTecnico: blocker.isTecnico },
              ])
            ) {
              continue;
            }

            if (pendingMealMove) {
              delProfBusy(alloc.professor, d.id, pendingMealMove.slot.periodoId);
              setProfBusy(alloc.professor, pendingMealMove.toDay, pendingMealMove.slot.periodoId, pendingMealMove.slot.kind);
              pendingMealMove.slot.dia = pendingMealMove.toDay;
            }

            tbTurma.delete(p);
            delProfBusy(blocker.professor, d.id, p);
            tbTurma2.add(p2);
            setProfBusy(blocker.professor, d2.id, p2, blocker.kind);
            blocker.dia = d2.id;
            blocker.periodoId = p2;

            addSlot({
              id: `aula-${alloc.turma}-${d.id}-${p}-${alloc.disciplina.replace(/\W+/g, '')}-r3-${slots.length}`,
              dia: d.id,
              periodoId: p,
              turma: alloc.turma,
              professor: alloc.professor,
              disciplina: alloc.disciplina,
              kind: 'AULA',
              isTecnico: alloc.isTecnico,
              area: alloc.area,
            });
            return true;
          }
        }
      }
    }

    // 3d. Swap cadeia 2 passos na turma
    const emptySlotsOfTurma: { dia: DayId; p: NumericPeriodId }[] = [];
    for (const d of DAYS) {
      const tbT = turmaBusy.get(alloc.turma)!.get(d.id)!;
      for (const p of turma.allowedPeriods) {
        if (!tbT.has(p)) emptySlotsOfTurma.push({ dia: d.id, p });
      }
    }
    if (emptySlotsOfTurma.length > 0) {
      for (const emptySlot of emptySlotsOfTurma) {
        for (const d1 of DAYS) {
          for (const p1 of allowed) {
            const tbProf = teacherBusy.get(alloc.professor)!.get(d1.id)!;
            if (tbProf.has(p1) || !checkTeacherLunch(prof, d1.id, [{ p: p1, kind: 'AULA' }]).ok) continue;
            const blocker = slots.find(
              (s) =>
                s.turma === alloc.turma &&
                s.dia === d1.id &&
                s.periodoId === p1 &&
                s.kind === 'AULA' &&
                !isLockedSlot(s) &&
                !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
                !isProtectedTecFirstSlot(s)
            );
            if (!blocker) continue;
            const bProf = teacherMap.get(blocker.professor);
            if (!bProf) continue;
            const bAllowed = new Set(getAllowedPeriods(blocker.turma, blocker.professor));

            const mids = slots.filter(
              (m) =>
                m.turma === alloc.turma &&
                m !== blocker &&
                m.kind === 'AULA' &&
                !isLockedSlot(m) &&
                !(allTecPacksPlacedCleanly && isClosedBlockSlot(m)) &&
                !isProtectedTecFirstSlot(m) &&
                typeof m.periodoId === 'number' &&
                bAllowed.has(m.periodoId as NumericPeriodId)
            );
            for (const mid of mids) {
              const mProf = teacherMap.get(mid.professor);
              if (!mProf || mid.professor === blocker.professor) continue;
              const mAllowed = new Set(getAllowedPeriods(mid.turma, mid.professor));
              if (!mAllowed.has(emptySlot.p)) continue;

              const tbBAtMid = teacherBusy.get(blocker.professor)!.get(mid.dia)!;
              const tbMAtEmpty = teacherBusy.get(mid.professor)!.get(emptySlot.dia)!;
              if (tbBAtMid.has(mid.periodoId) || tbMAtEmpty.has(emptySlot.p)) continue;
              if (!checkTeacherLunch(bProf, mid.dia, [{ p: mid.periodoId, kind: blocker.kind }]).ok) continue;
              if (!checkTeacherLunch(mProf, emptySlot.dia, [{ p: emptySlot.p, kind: mid.kind }]).ok) continue;
              if (
                !canAccommodateRoomChange(
                  d1.id,
                  p1,
                  [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                  [blocker]
                ) ||
                !canAccommodateRoomChange(
                  mid.dia,
                  mid.periodoId,
                  [{ disciplina: blocker.disciplina, area: blocker.area || 'OUTRAS', professor: blocker.professor, isTecnico: blocker.isTecnico }],
                  [mid]
                ) ||
                !canAccommodateRoomChange(emptySlot.dia, emptySlot.p, [
                  { disciplina: mid.disciplina, area: mid.area || 'OUTRAS', professor: mid.professor, isTecnico: mid.isTecnico },
                ])
              ) {
                continue;
              }

              turmaBusy.get(alloc.turma)!.get(mid.dia)!.delete(mid.periodoId);
              turmaBusy.get(alloc.turma)!.get(emptySlot.dia)!.add(emptySlot.p);
              delProfBusy(mid.professor, mid.dia, mid.periodoId);
              setProfBusy(mid.professor, emptySlot.dia, emptySlot.p, mid.kind);

              delProfBusy(blocker.professor, d1.id, p1);
              setProfBusy(blocker.professor, mid.dia, mid.periodoId, blocker.kind);
              turmaBusy.get(alloc.turma)!.get(mid.dia)!.add(mid.periodoId);

              const midDia = mid.dia;
              const midP = mid.periodoId;
              mid.dia = emptySlot.dia;
              mid.periodoId = emptySlot.p;
              blocker.dia = midDia;
              blocker.periodoId = midP;

              addSlot({
                id: `aula-${alloc.turma}-${d1.id}-${p1}-${alloc.disciplina.replace(/\W+/g, '')}-r4-${slots.length}`,
                dia: d1.id,
                periodoId: p1,
                turma: alloc.turma,
                professor: alloc.professor,
                disciplina: alloc.disciplina,
                kind: 'AULA',
                isTecnico: alloc.isTecnico,
                area: alloc.area,
              });
              return true;
            }
          }
        }
      }

      // 3e. Se emptySlot for sexta 7, tentar mover ALINHAMENTO (7 <-> 8) de um docente exclusivamente EFAF dessa turma
      for (const emptySlot of emptySlotsOfTurma) {
        if (emptySlot.dia !== 'sexta' || emptySlot.p !== 7) continue;
        for (const d1 of DAYS) {
          for (const p1 of allowed) {
            const tbProf = teacherBusy.get(alloc.professor)!.get(d1.id)!;
            if (tbProf.has(p1) || !checkTeacherLunch(prof, d1.id, [{ p: p1, kind: 'AULA' }]).ok) continue;
            const blocker = slots.find(
              (s) =>
                s.turma === alloc.turma &&
                s.dia === d1.id &&
                s.periodoId === p1 &&
                s.kind === 'AULA' &&
                !isLockedSlot(s) &&
                !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
                !isProtectedTecFirstSlot(s)
            );
            if (!blocker) continue;
            const bProf = teacherMap.get(blocker.professor);
            if (!bProf) continue;
            const bAllowed = new Set(getAllowedPeriods(blocker.turma, blocker.professor));
            if (!bAllowed.has(7)) continue;

            const alinSlot = slots.find(
              (s) =>
                s.professor === blocker.professor &&
                s.dia === 'sexta' &&
                s.periodoId === 7 &&
                s.kind === 'ALINHAMENTO' &&
                !isLockedSlot(s)
            );
            if (!alinSlot) continue;
            const tbBSex = teacherBusy.get(blocker.professor)!.get('sexta')!;
            if (tbBSex.has(8) || !SHIFT_DEFINITIONS[bProf.shift].periods.includes(8)) continue;

            // Validar almoço caso mude ALINHAMENTO 7 -> 8 e blocker -> 7
            if (
              !checkTeacherLunch(
                bProf,
                'sexta',
                [
                  { p: 8, kind: 'ALINHAMENTO' },
                  { p: 7, kind: blocker.kind },
                ],
                [7]
              ).ok
            ) {
              continue;
            }
            if (
              !canAccommodateRoomChange(
                d1.id,
                p1,
                [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                [blocker]
              ) ||
              !canAccommodateRoomChange('sexta', 7, [
                { disciplina: blocker.disciplina, area: blocker.area || 'OUTRAS', professor: blocker.professor, isTecnico: blocker.isTecnico },
              ])
            ) {
              continue;
            }

            // Mover Alinhamento 7 -> 8 e mover blocker para sexta 7
            alinSlot.periodoId = 8;
            setProfBusy(blocker.professor, 'sexta', 8, 'ALINHAMENTO');
            delProfBusy(blocker.professor, d1.id, p1);
            setProfBusy(blocker.professor, 'sexta', 7, blocker.kind);
            turmaBusy.get(alloc.turma)!.get(d1.id)!.delete(p1);
            blocker.dia = 'sexta';
            blocker.periodoId = 7;
            turmaBusy.get(alloc.turma)!.get('sexta')!.add(7);

            addSlot({
              id: `aula-${alloc.turma}-${d1.id}-${p1}-${alloc.disciplina.replace(/\W+/g, '')}-r5-${slots.length}`,
              dia: d1.id,
              periodoId: p1,
              turma: alloc.turma,
              professor: alloc.professor,
              disciplina: alloc.disciplina,
              kind: 'AULA',
              isTecnico: alloc.isTecnico,
              area: alloc.area,
            });
            return true;
          }
        }
      }

      // 3f. Cadeia BFS até profundidade 4 dentro da turma (`emptySlot <- ... <- blocker`)
      const turmaAulaSlots = slots.filter(
        (s) =>
          s.turma === alloc.turma &&
          s.kind === 'AULA' &&
          !isLockedSlot(s) &&
          !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
          !isProtectedTecFirstSlot(s) &&
          typeof s.periodoId === 'number'
      );
      interface BfsNode {
        targetDia: DayId;
        targetP: NumericPeriodId;
        movedSlot: ScheduledSlot;
        parent: BfsNode | null;
      }
      interface BfsFrontier {
        targetDia: DayId;
        targetP: NumericPeriodId;
        parentNode: BfsNode | null;
        depth: number;
      }
      for (const emptySlot of emptySlotsOfTurma) {
        const queue: BfsFrontier[] = [{ targetDia: emptySlot.dia, targetP: emptySlot.p, parentNode: null, depth: 0 }];
        const visitedSlotSet = new Set<ScheduledSlot>();
        let solvedChain: BfsNode | null = null;

        while (queue.length > 0 && !solvedChain) {
          const cur = queue.shift()!;
          if (cur.depth >= 4) continue;

          for (const cand of turmaAulaSlots) {
            if (visitedSlotSet.has(cand)) continue;
            // Evitar que o mesmo docente apareça duas vezes na cadeia (mantém teacherBusy & almoço exatos)
            let sameProfInChain = false;
            let pWalk = cur.parentNode;
            while (pWalk) {
              if (pWalk.movedSlot.professor === cand.professor) {
                sameProfInChain = true;
                break;
              }
              pWalk = pWalk.parent;
            }
            if (sameProfInChain) continue;

            const candP = cand.periodoId as NumericPeriodId;
            const cProf = teacherMap.get(cand.professor);
            if (!cProf) continue;
            if (!getAllowedPeriods(cand.turma, cand.professor).includes(cur.targetP)) continue;
            const tbC = teacherBusy.get(cand.professor)!.get(cur.targetDia)!;
            if (tbC.has(cur.targetP) || !checkTeacherLunch(cProf, cur.targetDia, [{ p: cur.targetP, kind: cand.kind }]).ok) continue;
            const roomRemoval = cur.parentNode
              ? [cur.parentNode.movedSlot]
              : [];
            if (
              !canAccommodateRoomChange(
                cur.targetDia,
                cur.targetP,
                [{ disciplina: cand.disciplina, area: cand.area || 'OUTRAS', professor: cand.professor, isTecnico: cand.isTecnico }],
                roomRemoval
              )
            ) {
              continue;
            }

            const node: BfsNode = {
              targetDia: cur.targetDia,
              targetP: cur.targetP,
              movedSlot: cand,
              parent: cur.parentNode,
            };
            visitedSlotSet.add(cand);

            // Se `alloc.professor` consegue entrar no lugar que `cand` vai desocupar `(cand.dia, candP)`: concluído!
            const tbAlloc = teacherBusy.get(alloc.professor)!.get(cand.dia)!;
            if (
              cand.professor !== alloc.professor &&
              allowed.includes(candP) &&
              !tbAlloc.has(candP) &&
              checkTeacherLunch(prof, cand.dia, [{ p: candP, kind: 'AULA' }]).ok &&
              canAccommodateRoomChange(
                cand.dia,
                candP,
                [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                [cand]
              )
            ) {
              solvedChain = node;
              break;
            }

            if (cur.depth + 1 < 4) {
              queue.push({
                targetDia: cand.dia,
                targetP: candP,
                parentNode: node,
                depth: cur.depth + 1,
              });
            }
          }
        }

        if (solvedChain) {
          // Aplicar cadeia de movimentos em ordem reversa (`emptySlot <- cand_1 <- ... <- cand_k`)
          const stepsToMove: Array<{ slot: ScheduledSlot; toDia: DayId; toP: NumericPeriodId }> = [];
          let ptr: BfsNode | null = solvedChain;
          while (ptr) {
            stepsToMove.push({ slot: ptr.movedSlot, toDia: ptr.targetDia, toP: ptr.targetP });
            ptr = ptr.parent;
          }
          stepsToMove.reverse();
          const finalFreedDia = solvedChain.movedSlot.dia;
          const finalFreedP = solvedChain.movedSlot.periodoId as NumericPeriodId;

          for (const st of stepsToMove) {
            turmaBusy.get(st.slot.turma)!.get(st.slot.dia)!.delete(st.slot.periodoId);
            delProfBusy(st.slot.professor, st.slot.dia, st.slot.periodoId);
            turmaBusy.get(st.slot.turma)!.get(st.toDia)!.add(st.toP);
            setProfBusy(st.slot.professor, st.toDia, st.toP, st.slot.kind);
            st.slot.dia = st.toDia;
            st.slot.periodoId = st.toP;
          }

          addSlot({
            id: `aula-${alloc.turma}-${finalFreedDia}-${finalFreedP}-${alloc.disciplina.replace(/\W+/g, '')}-rbfs-${slots.length}`,
            dia: finalFreedDia,
            periodoId: finalFreedP,
            turma: alloc.turma,
            professor: alloc.professor,
            disciplina: alloc.disciplina,
            kind: 'AULA',
            isTecnico: alloc.isTecnico,
            area: alloc.area,
          });
          return true;
        }
      }

      // 3g. Desbloqueio cruzado entre turmas: liberar horário de `blocker.professor` em `otherTurma` no slot `emptySlot`
      for (const emptySlot of emptySlotsOfTurma) {
        for (const d1 of DAYS) {
          for (const p1 of allowed) {
            const tbProf = teacherBusy.get(alloc.professor)!.get(d1.id)!;
            if (tbProf.has(p1) || !checkTeacherLunch(prof, d1.id, [{ p: p1, kind: 'AULA' }]).ok) continue;
            const blocker = slots.find(
              (s) =>
                s.turma === alloc.turma &&
                s.dia === d1.id &&
                s.periodoId === p1 &&
                s.kind === 'AULA' &&
                !isLockedSlot(s) &&
                !(allTecPacksPlacedCleanly && s.isTecnico)
            );
            if (!blocker) continue;
            const bProf = teacherMap.get(blocker.professor);
            if (!bProf) continue;
            if (!getAllowedPeriods(blocker.turma, blocker.professor).includes(emptySlot.p)) continue;

            const conflictOther = slots.find(
              (s) =>
                s.professor === blocker.professor &&
                s.dia === emptySlot.dia &&
                s.periodoId === emptySlot.p &&
                s.kind === 'AULA' &&
                !isLockedSlot(s)
            );
            if (!conflictOther) continue;
            const otherTurma = turmaMap.get(conflictOther.turma);
            if (!otherTurma) continue;

            const otherAllowed = getAllowedPeriods(conflictOther.turma, conflictOther.professor);
            for (const d2 of DAYS) {
              const tbOther2 = turmaBusy.get(conflictOther.turma)!.get(d2.id)!;
              const tbBProf2 = teacherBusy.get(conflictOther.professor)!.get(d2.id)!;
              for (const p2 of otherAllowed) {
                if (tbOther2.has(p2) || tbBProf2.has(p2)) continue;
                const remBAtD2: PeriodId[] = [];
                if (d2.id === emptySlot.dia) remBAtD2.push(emptySlot.p);
                if (d2.id === d1.id) remBAtD2.push(p1);
                if (!checkTeacherLunch(bProf, d2.id, [{ p: p2, kind: conflictOther.kind }], remBAtD2).ok) continue;

                // Validar que B continua válido no dia de `emptySlot` após trocar `conflictOther` por `blocker` (emptySlot.p permanece ocupado por blocker)
                if (d2.id === emptySlot.dia) {
                  if (
                    !checkTeacherLunch(
                      bProf,
                      emptySlot.dia,
                      [{ p: p2, kind: conflictOther.kind }],
                      d1.id === emptySlot.dia ? [p1] : []
                    ).ok
                  ) {
                    continue;
                  }
                }

                if (
                  !canAccommodateRoomChange(
                    d1.id,
                    p1,
                    [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                    [blocker]
                  ) ||
                  !canAccommodateRoomChange(
                    emptySlot.dia,
                    emptySlot.p,
                    [{ disciplina: blocker.disciplina, area: blocker.area || 'OUTRAS', professor: blocker.professor, isTecnico: blocker.isTecnico }],
                    [conflictOther]
                  ) ||
                  !canAccommodateRoomChange(d2.id, p2, [
                    { disciplina: conflictOther.disciplina, area: conflictOther.area || 'OUTRAS', professor: conflictOther.professor, isTecnico: conflictOther.isTecnico },
                  ])
                ) {
                  continue;
                }

                // Executar: conflictOther -> (d2, p2); blocker -> emptySlot; alloc -> (d1, p1)
                turmaBusy.get(conflictOther.turma)!.get(emptySlot.dia)!.delete(emptySlot.p);
                delProfBusy(conflictOther.professor, emptySlot.dia, emptySlot.p);
                tbOther2.add(p2);
                setProfBusy(conflictOther.professor, d2.id, p2, conflictOther.kind);
                conflictOther.dia = d2.id;
                conflictOther.periodoId = p2;

                turmaBusy.get(blocker.turma)!.get(d1.id)!.delete(p1);
                delProfBusy(blocker.professor, d1.id, p1);
                turmaBusy.get(blocker.turma)!.get(emptySlot.dia)!.add(emptySlot.p);
                setProfBusy(blocker.professor, emptySlot.dia, emptySlot.p, blocker.kind);
                blocker.dia = emptySlot.dia;
                blocker.periodoId = emptySlot.p;

                addSlot({
                  id: `aula-${alloc.turma}-${d1.id}-${p1}-${alloc.disciplina.replace(/\W+/g, '')}-rcross-${slots.length}`,
                  dia: d1.id,
                  periodoId: p1,
                  turma: alloc.turma,
                  professor: alloc.professor,
                  disciplina: alloc.disciplina,
                  kind: 'AULA',
                  isTecnico: alloc.isTecnico,
                  area: alloc.area,
                });
                return true;
              }
            }
          }
        }
      }

      // 3h. Troca dentro de `otherTurma` lotada (mesmo sem slot vazio em `otherTurma`):
      //     `conflictOther` (em otherTurma, emptySlot) <-> `partnerOther` (em otherTurma, d2:p2)
      //     => libera `blocker.professor` em `emptySlot` => `blocker` vai para `emptySlot` => `alloc` entra em `(d1, p1)`.
      for (const emptySlot of emptySlotsOfTurma) {
        for (const d1 of DAYS) {
          for (const p1 of allowed) {
            const tbProf = teacherBusy.get(alloc.professor)!.get(d1.id)!;
            if (tbProf.has(p1) || !checkTeacherLunch(prof, d1.id, [{ p: p1, kind: 'AULA' }]).ok) continue;
            const blocker = slots.find(
              (s) =>
                s.turma === alloc.turma &&
                s.dia === d1.id &&
                s.periodoId === p1 &&
                s.kind === 'AULA' &&
                !isLockedSlot(s) &&
                !(allTecPacksPlacedCleanly && s.isTecnico)
            );
            if (!blocker) continue;
            const bProf = teacherMap.get(blocker.professor);
            if (!bProf) continue;
            if (!getAllowedPeriods(blocker.turma, blocker.professor).includes(emptySlot.p)) continue;

            const conflictOther = slots.find(
              (s) =>
                s.professor === blocker.professor &&
                s.dia === emptySlot.dia &&
                s.periodoId === emptySlot.p &&
                s.kind === 'AULA' &&
                !isLockedSlot(s)
            );
            if (!conflictOther || conflictOther.turma === alloc.turma) continue;

            const otherAllowed = new Set(getAllowedPeriods(conflictOther.turma, conflictOther.professor));
            const partnersInOther = slots.filter(
              (s) =>
                s.turma === conflictOther.turma &&
                s !== conflictOther &&
                s.kind === 'AULA' &&
                !isLockedSlot(s) &&
                !(allTecPacksPlacedCleanly && s.isTecnico) &&
                s.professor !== blocker.professor &&
                typeof s.periodoId === 'number' &&
                otherAllowed.has(s.periodoId as NumericPeriodId)
            );

            for (const po of partnersInOther) {
              const p2 = po.periodoId as NumericPeriodId;
              const d2 = po.dia;
              const poProf = teacherMap.get(po.professor);
              if (!poProf) continue;
              if (!getAllowedPeriods(po.turma, po.professor).includes(emptySlot.p)) continue;

              const tbBAtD2 = teacherBusy.get(blocker.professor)!.get(d2)!;
              const tbPoAtEmpty = teacherBusy.get(po.professor)!.get(emptySlot.dia)!;
              if (tbBAtD2.has(p2) || tbPoAtEmpty.has(emptySlot.p)) continue;

              // Almoço de po.professor: ganha emptySlot.p em emptySlot.dia e perde p2 em d2
              if (
                !checkTeacherLunch(
                  poProf,
                  emptySlot.dia,
                  [{ p: emptySlot.p, kind: po.kind }],
                  d2 === emptySlot.dia ? [p2] : []
                ).ok
              ) {
                continue;
              }

              // Almoço de blocker.professor: perde p1 em d1, permanece em emptySlot.p, ganha p2 em d2
              if (
                !checkTeacherLunch(
                  bProf,
                  d2,
                  [{ p: p2, kind: conflictOther.kind }],
                  d1.id === d2 ? [p1] : []
                ).ok
              ) {
                continue;
              }

              if (
                !canAccommodateRoomChange(
                  d1.id,
                  p1,
                  [{ disciplina: alloc.disciplina, area: alloc.area, professor: alloc.professor, isTecnico: alloc.isTecnico }],
                  [blocker]
                ) ||
                !canAccommodateRoomChange(
                  emptySlot.dia,
                  emptySlot.p,
                  [
                    { disciplina: blocker.disciplina, area: blocker.area || 'OUTRAS', professor: blocker.professor, isTecnico: blocker.isTecnico },
                    { disciplina: po.disciplina, area: po.area || 'OUTRAS', professor: po.professor, isTecnico: po.isTecnico },
                  ],
                  [conflictOther]
                ) ||
                !canAccommodateRoomChange(
                  d2,
                  p2,
                  [{ disciplina: conflictOther.disciplina, area: conflictOther.area || 'OUTRAS', professor: conflictOther.professor, isTecnico: conflictOther.isTecnico }],
                  [po]
                )
              ) {
                continue;
              }

              // Executar troca em cadeia:
              // 1) conflictOther (emptySlot) <-> po (d2, p2)
              delProfBusy(conflictOther.professor, emptySlot.dia, emptySlot.p);
              setProfBusy(conflictOther.professor, d2, p2, conflictOther.kind);
              delProfBusy(po.professor, d2, p2);
              setProfBusy(po.professor, emptySlot.dia, emptySlot.p, po.kind);
              conflictOther.dia = d2;
              conflictOther.periodoId = p2;
              po.dia = emptySlot.dia;
              po.periodoId = emptySlot.p;

              // 2) blocker (d1, p1) -> emptySlot
              turmaBusy.get(blocker.turma)!.get(d1.id)!.delete(p1);
              delProfBusy(blocker.professor, d1.id, p1);
              turmaBusy.get(blocker.turma)!.get(emptySlot.dia)!.add(emptySlot.p);
              setProfBusy(blocker.professor, emptySlot.dia, emptySlot.p, blocker.kind);
              blocker.dia = emptySlot.dia;
              blocker.periodoId = emptySlot.p;

              // 3) alloc -> (d1, p1)
              addSlot({
                id: `aula-${alloc.turma}-${d1.id}-${p1}-${alloc.disciplina.replace(/\W+/g, '')}-rswapother-${slots.length}`,
                dia: d1.id,
                periodoId: p1,
                turma: alloc.turma,
                professor: alloc.professor,
                disciplina: alloc.disciplina,
                kind: 'AULA',
                isTecnico: alloc.isTecnico,
                area: alloc.area,
              });
              return true;
            }
          }
        }
      }
    }

    return false;
  };

  const remainingAfterInitialRepair: AllocationRequirement[] = [];
  for (const alloc of stillFailed) {
    if (!tryRepairSingle(alloc)) {
      if (!tryPlaceBlock(alloc, 1, true)) {
        remainingAfterInitialRepair.push(alloc);
      }
    }
  }

  // =========================================================================
  // REGRA DE PRIORIDADE ALMOÇO CORRIDO (60 MIN) > INTERVALO DIRIGIDO:
  // Se alguma aula não coube preservando 60 min corridos de almoço, tentar mover
  // ou abrir mão do Intervalo Dirigido do docente (ou de um blocker na turma).
  // =========================================================================
  const remainingAfterRepair: AllocationRequirement[] = [];
  for (const alloc of remainingAfterInitialRepair) {
    let resolved = false;
    const profIntSlot = slots.find(
      (s) => s.professor === alloc.professor && s.kind === 'INTERVALO_DIRIGIDO' && !isLockedSlot(s)
    );
    if (profIntSlot) {
      const origDay = profIntSlot.dia;
      const origPeriod = profIntSlot.periodoId;
      const idx = slots.indexOf(profIntSlot);
      slots.splice(idx, 1);
      delProfBusy(alloc.professor, origDay, origPeriod);

      if (tryPlaceBlock(alloc, 1, false) || tryRepairSingle(alloc) || tryPlaceBlock(alloc, 1, true)) {
        resolved = true;
      } else if (!teacherBusy.get(alloc.professor)!.get(origDay)!.has(origPeriod)) {
        slots.push(profIntSlot);
        setProfBusy(alloc.professor, origDay, origPeriod, profIntSlot.kind);
      }
    }

    if (!resolved) {
      const candidateBlockers = slots.filter(
        (s) => s.turma === alloc.turma && s.kind === 'AULA' && s.professor !== alloc.professor
      );
      const triedProfs = new Set<string>();
      for (const blk of candidateBlockers) {
        if (triedProfs.has(blk.professor)) continue;
        triedProfs.add(blk.professor);
        const bIntSlot = slots.find(
          (s) => s.professor === blk.professor && s.kind === 'INTERVALO_DIRIGIDO' && !isLockedSlot(s)
        );
        if (!bIntSlot) continue;
        const origDay = bIntSlot.dia;
        const origPeriod = bIntSlot.periodoId;
        const idx = slots.indexOf(bIntSlot);
        slots.splice(idx, 1);
        delProfBusy(blk.professor, origDay, origPeriod);
        if (tryRepairSingle(alloc)) {
          resolved = true;
          break;
        }
        if (!teacherBusy.get(blk.professor)!.get(origDay)!.has(origPeriod)) {
          slots.push(bIntSlot);
          setProfBusy(blk.professor, origDay, origPeriod, bIntSlot.kind);
        }
      }
    }

    if (!resolved) {
      remainingAfterRepair.push(alloc);
    }
  }

  // =========================================================================
  // FASE 3: OTIMIZAÇÃO LOCAL (REDUZIR LP/MAT QUI-SEX + CONSOLIDAR DUPLAS)
  // =========================================================================
  if (avoidPureLpMatThuFri) {
    const lpMatThuFriSlots = slots.filter(
      (s) =>
        s.kind === 'AULA' &&
        !isLockedSlot(s) &&
        isPureLpOrMatDiscipline(s.disciplina) &&
        (s.dia === 'quinta' || s.dia === 'sexta')
    );

    for (const target of lpMatThuFriSlots) {
      if (target.dia !== 'quinta' && target.dia !== 'sexta') continue;
      const targetProf = teacherMap.get(target.professor);
      if (!targetProf) continue;

      const earlyDays: DayId[] = ['segunda', 'terca', 'quarta'];
      let swapped = false;
      for (const dEarly of earlyDays) {
        if (swapped) break;
        const candidates = slots.filter(
          (o) =>
            o.turma === target.turma &&
            o.dia === dEarly &&
            o.kind === 'AULA' &&
            !isLockedSlot(o) &&
            !isPureLpOrMatDiscipline(o.disciplina) &&
            !isClosedBlockSlot(o) &&
            !isProtectedTecFirstSlot(o) &&
            !o.isDoubleStart &&
            !o.isDoubleEnd &&
            typeof o.periodoId === 'number'
        );
        for (const other of candidates) {
          const otherProf = teacherMap.get(other.professor);
          if (!otherProf) continue;

          const pTarget = target.periodoId as NumericPeriodId;
          const pOther = other.periodoId as NumericPeriodId;

          const tAllowed = new Set(getAllowedPeriods(target.turma, target.professor));
          const oAllowed = new Set(getAllowedPeriods(other.turma, other.professor));
          if (!tAllowed.has(pOther) || !oAllowed.has(pTarget)) continue;

          const targetProfBusyEarly = teacherBusy.get(target.professor)!.get(dEarly)!;
          const otherProfBusyLate = teacherBusy.get(other.professor)!.get(target.dia)!;
          if (targetProfBusyEarly.has(pOther) || otherProfBusyLate.has(pTarget)) continue;
          if (target.professor === other.professor) continue;

          const lunchTarget = checkTeacherLunch(targetProf, dEarly, [{ p: pOther, kind: target.kind }]);
          const lunchOther = checkTeacherLunch(otherProf, target.dia, [{ p: pTarget, kind: other.kind }]);
          if (!lunchTarget.ok || !lunchOther.ok) continue;
          if (lunchTarget.eatenActivityKind && FORMACAO_KINDS.has(lunchTarget.eatenActivityKind)) continue;
          if (lunchOther.eatenActivityKind && FORMACAO_KINDS.has(lunchOther.eatenActivityKind)) continue;

          if (
            !canAccommodateRoomChange(
              dEarly,
              pOther,
              [{ disciplina: target.disciplina, area: target.area || 'OUTRAS', professor: target.professor, isTecnico: target.isTecnico }],
              [other]
            ) ||
            !canAccommodateRoomChange(
              target.dia,
              pTarget,
              [{ disciplina: other.disciplina, area: other.area || 'OUTRAS', professor: other.professor, isTecnico: other.isTecnico }],
              [target]
            )
          ) {
            continue;
          }

          const lateDay = target.dia;
          delProfBusy(target.professor, lateDay, pTarget);
          setProfBusy(target.professor, dEarly, pOther, target.kind);

          delProfBusy(other.professor, dEarly, pOther);
          setProfBusy(other.professor, lateDay, pTarget, other.kind);

          target.dia = dEarly;
          target.periodoId = pOther;
          other.dia = lateDay;
          other.periodoId = pTarget;
          swapped = true;
          break;
        }
      }
    }
  }

  if (preferDoubles) {
    for (let pass = 0; pass < 4; pass++) {
      let improvedInPass = false;
      recomputeDoubleFlags(slots);
      const singles = slots.filter(
        (s) =>
          s.kind === 'AULA' &&
          !(allTecPacksPlacedCleanly && isClosedBlockSlot(s)) &&
          !isProtectedTecFirstSlot(s) &&
          !s.isDoubleStart &&
          !s.isDoubleEnd &&
          typeof s.periodoId === 'number'
      );

      for (const s1 of singles) {
        if (s1.isDoubleStart || s1.isDoubleEnd) continue;
        const partner = singles.find(
          (s2) =>
            s2 !== s1 &&
            !isLockedSlot(s2) &&
            !s2.isDoubleStart &&
            !s2.isDoubleEnd &&
            s2.turma === s1.turma &&
            s2.disciplina === s1.disciplina &&
            s2.professor === s1.professor
        );
        if (!partner) continue;

        const p1 = s1.periodoId as NumericPeriodId;
        const strictBreak = pass <= 1;
        const adjCandidates = [p1 - 1, p1 + 1].filter(
          (p): p is NumericPeriodId =>
            p >= 1 &&
            p <= 14 &&
            isConsecutivePairAllowed(Math.min(p, p1) as NumericPeriodId, Math.max(p, p1) as NumericPeriodId, strictBreak)
        );

        const profCfg = teacherMap.get(s1.professor);
        if (!profCfg) continue;
        const profAllowed = new Set(getAllowedPeriods(s1.turma, s1.professor));

        for (const pAdj of adjCandidates) {
          if (!profAllowed.has(pAdj)) continue;
          if (
            clusterTecnicoDays &&
            partner.isTecnico &&
            (!forceSameTec || minTecDaysNeeded <= tecnicoAnchorDays.length) &&
            !tecnicoAnchorDays.includes(s1.dia)
          ) {
            continue;
          }
          const tbProfS1 = teacherBusy.get(s1.professor)!.get(s1.dia)!;
          if (tbProfS1.has(pAdj)) continue;

          const occupant = slots.find(
            (o) => o.turma === s1.turma && o.dia === s1.dia && o.periodoId === pAdj
          );

          if (!occupant) {
            if (turmaBusy.get(s1.turma)!.get(s1.dia)!.has(pAdj)) continue;
            const lunchPartner = checkTeacherLunch(
              profCfg,
              s1.dia,
              [{ p: pAdj, kind: partner.kind }],
              partner.dia === s1.dia ? [partner.periodoId] : []
            );
            if (!lunchPartner.ok) continue;
            if (lunchPartner.eatenActivityKind && FORMACAO_KINDS.has(lunchPartner.eatenActivityKind)) continue;
            if (
              !canAccommodateRoomChange(s1.dia, pAdj, [
                { disciplina: partner.disciplina, area: partner.area || 'OUTRAS', professor: partner.professor, isTecnico: partner.isTecnico },
              ])
            ) {
              continue;
            }
            turmaBusy.get(partner.turma)!.get(partner.dia)!.delete(partner.periodoId);
            delProfBusy(partner.professor, partner.dia, partner.periodoId);
            turmaBusy.get(s1.turma)!.get(s1.dia)!.add(pAdj);
            setProfBusy(s1.professor, s1.dia, pAdj, partner.kind);
            partner.dia = s1.dia;
            partner.periodoId = pAdj;
            recomputeDoubleFlags(slots);
            improvedInPass = true;
            break;
          } else if (
            occupant.kind === 'AULA' &&
            occupant !== partner &&
            !isLockedSlot(occupant) &&
            !(allTecPacksPlacedCleanly && isClosedBlockSlot(occupant)) &&
            !isProtectedTecFirstSlot(occupant) &&
            !occupant.isDoubleStart &&
            !occupant.isDoubleEnd &&
            occupant.professor !== s1.professor
          ) {
            const occProfCfg = teacherMap.get(occupant.professor);
            if (!occProfCfg) continue;
            const occAllowed = new Set(getAllowedPeriods(occupant.turma, occupant.professor));
            const pPartner = partner.periodoId as NumericPeriodId;
            if (!occAllowed.has(pPartner)) continue;

            const tbOccAtPartnerDay = teacherBusy.get(occupant.professor)!.get(partner.dia)!;
            if (tbOccAtPartnerDay.has(pPartner)) continue;

            const lunchP = checkTeacherLunch(
              profCfg,
              s1.dia,
              [{ p: pAdj, kind: partner.kind }],
              partner.dia === s1.dia ? [pPartner] : []
            );
            const lunchOcc = checkTeacherLunch(
              occProfCfg,
              partner.dia,
              [{ p: pPartner, kind: occupant.kind }],
              partner.dia === s1.dia ? [pAdj] : []
            );
            if (!lunchP.ok || !lunchOcc.ok) continue;
            if (lunchP.eatenActivityKind && FORMACAO_KINDS.has(lunchP.eatenActivityKind)) continue;
            if (lunchOcc.eatenActivityKind && FORMACAO_KINDS.has(lunchOcc.eatenActivityKind)) continue;
            if (
              !canAccommodateRoomChange(
                s1.dia,
                pAdj,
                [{ disciplina: partner.disciplina, area: partner.area || 'OUTRAS', professor: partner.professor, isTecnico: partner.isTecnico }],
                [occupant]
              ) ||
              !canAccommodateRoomChange(
                partner.dia,
                pPartner,
                [{ disciplina: occupant.disciplina, area: occupant.area || 'OUTRAS', professor: occupant.professor, isTecnico: occupant.isTecnico }],
                [partner]
              )
            ) {
              continue;
            }

            if (
              avoidPureLpMatThuFri &&
              isPureLpOrMatDiscipline(occupant.disciplina) &&
              (partner.dia === 'quinta' || partner.dia === 'sexta') &&
              s1.dia !== 'quinta' &&
              s1.dia !== 'sexta'
            ) {
              continue;
            }

            const dOld = partner.dia;
            delProfBusy(partner.professor, dOld, pPartner);
            setProfBusy(s1.professor, s1.dia, pAdj, partner.kind);

            delProfBusy(occupant.professor, s1.dia, pAdj);
            setProfBusy(occupant.professor, dOld, pPartner, occupant.kind);

            partner.dia = s1.dia;
            partner.periodoId = pAdj;
            occupant.dia = dOld;
            occupant.periodoId = pPartner;
            recomputeDoubleFlags(slots);
            improvedInPass = true;
            break;
          }
        }
      }
      if (!improvedInPass && pass >= 2) break;
    }
  }

  // Passe dedicado: garantir que aulas prioritárias do Técnico (Projeto de Vida, Eletiva, OE Mat e OE Port)
  // fiquem nas primeiras aulas do dia (prefixo a partir da 1ª aula da turma).
  for (let pass = 0; pass < 3; pass++) {
    const misplacedFirst = slots.filter(
      (s) =>
        s.kind === 'AULA' &&
        !isLockedSlot(s) &&
        isTecFirstPrioritySlot(s) &&
        typeof s.periodoId === 'number' &&
        !isSlotInFirstPeriodsPrefix(s)
    );
    if (misplacedFirst.length === 0) break;

    const getValidPrefixTargetsForDay = (turmaId: string, dId: DayId, allowedPeriods: NumericPeriodId[]): NumericPeriodId[] => {
      const out: NumericPeriodId[] = [];
      for (const p of allowedPeriods) {
        const hasPrio = slots.some(
          (o) => o.turma === turmaId && o.dia === dId && o.periodoId === p && isTecFirstPrioritySlot(o)
        );
        if (hasPrio) continue;
        out.push(p);
        break; // Primeiro slot não-prioritário fecha o prefixo daquele dia
      }
      return out;
    };

    for (const target of misplacedFirst) {
      if (isSlotInFirstPeriodsPrefix(target)) continue;
      const tCfg = turmaMap.get(target.turma);
      const targetProf = teacherMap.get(target.professor);
      if (!tCfg || !targetProf || tCfg.allowedPeriods.length === 0) continue;

      const pTarget = target.periodoId as NumericPeriodId;
      const tAllowed = new Set(getAllowedPeriods(target.turma, target.professor));
      let fixed = false;

      // 1. Tentar mover para um slot de prefixo livre (1ª aula, ou próxima após prioritárias/eletivas)
      for (const d of DAYS) {
        if (fixed) break;
        const candidatePeriods = getValidPrefixTargetsForDay(target.turma, d.id, tCfg.allowedPeriods);
        for (const pCand of candidatePeriods) {
          if (!tAllowed.has(pCand)) continue;
          const tbTurma = turmaBusy.get(target.turma)!.get(d.id)!;
          const tbProf = teacherBusy.get(target.professor)!.get(d.id)!;
          if (tbTurma.has(pCand) || tbProf.has(pCand)) continue;
          const lunchRes = checkTeacherLunch(
            targetProf,
            d.id,
            [{ p: pCand, kind: target.kind }],
            target.dia === d.id ? [pTarget] : []
          );
          if (!lunchRes.ok) continue;
          if (lunchRes.eatenActivityKind && FORMACAO_KINDS.has(lunchRes.eatenActivityKind)) continue;
          if (
            !canAccommodateRoomChange(d.id, pCand, [
              { disciplina: target.disciplina, area: target.area || 'OUTRAS', professor: target.professor, isTecnico: target.isTecnico },
            ])
          ) {
            continue;
          }
          turmaBusy.get(target.turma)!.get(target.dia)!.delete(pTarget);
          delProfBusy(target.professor, target.dia, pTarget);
          tbTurma.add(pCand);
          setProfBusy(target.professor, d.id, pCand, target.kind);
          target.dia = d.id;
          target.periodoId = pCand;
          fixed = true;
          break;
        }
      }

      if (fixed) continue;

      // 2. Tentar permutar com aula não-prioritária e não-bloco-fechado ocupando o slot de prefixo do dia
      for (const d of DAYS) {
        if (fixed) break;
        const candidatePeriods = getValidPrefixTargetsForDay(target.turma, d.id, tCfg.allowedPeriods);
        for (const pCand of candidatePeriods) {
          if (!tAllowed.has(pCand)) continue;
          const occupant = slots.find(
            (o) =>
              o.turma === target.turma &&
              o.dia === d.id &&
              o.periodoId === pCand &&
              o.kind === 'AULA' &&
              o !== target &&
              !isLockedSlot(o) &&
              !isTecFirstPrioritySlot(o) &&
              !(allTecPacksPlacedCleanly && isClosedBlockSlot(o))
          );
          if (!occupant || occupant.professor === target.professor) continue;
          const occProf = teacherMap.get(occupant.professor);
          if (!occProf) continue;
          if (!getAllowedPeriods(occupant.turma, occupant.professor).includes(pTarget)) continue;
          if (teacherBusy.get(target.professor)!.get(d.id)!.has(pCand)) continue;
          if (teacherBusy.get(occupant.professor)!.get(target.dia)!.has(pTarget)) continue;

          const lTarget = checkTeacherLunch(
            targetProf,
            d.id,
            [{ p: pCand, kind: target.kind }],
            target.dia === d.id ? [pTarget] : []
          );
          const lOcc = checkTeacherLunch(
            occProf,
            target.dia,
            [{ p: pTarget, kind: occupant.kind }],
            target.dia === d.id ? [pCand] : []
          );
          if (!lTarget.ok || !lOcc.ok) continue;
          if (lTarget.eatenActivityKind && FORMACAO_KINDS.has(lTarget.eatenActivityKind)) continue;
          if (lOcc.eatenActivityKind && FORMACAO_KINDS.has(lOcc.eatenActivityKind)) continue;

          if (
            !canAccommodateRoomChange(
              d.id,
              pCand,
              [{ disciplina: target.disciplina, area: target.area || 'OUTRAS', professor: target.professor, isTecnico: target.isTecnico }],
              [occupant]
            ) ||
            !canAccommodateRoomChange(
              target.dia,
              pTarget,
              [{ disciplina: occupant.disciplina, area: occupant.area || 'OUTRAS', professor: occupant.professor, isTecnico: occupant.isTecnico }],
              [target]
            )
          ) {
            continue;
          }

          const oldDay = target.dia;
          delProfBusy(target.professor, oldDay, pTarget);
          setProfBusy(target.professor, d.id, pCand, target.kind);
          delProfBusy(occupant.professor, d.id, pCand);
          setProfBusy(occupant.professor, oldDay, pTarget, occupant.kind);

          target.dia = d.id;
          target.periodoId = pCand;
          occupant.dia = oldDay;
          occupant.periodoId = pTarget;
          fixed = true;
          break;
        }
      }

      if (fixed) continue;

      // 3. Ciclo de 3 aulas na turma: target -> (d, pCand), occ1 -> (d2, p2), occ2 -> (target.dia, pTarget)
      // Resolve especialmente casos onde um docente T1 ocupa a 8ª aula e pode ir para a 9ª de outro dia
      for (const d of DAYS) {
        if (fixed) break;
        const candidatePeriods = getValidPrefixTargetsForDay(target.turma, d.id, tCfg.allowedPeriods);
        for (const pCand of candidatePeriods) {
          if (fixed) break;
          if (!tAllowed.has(pCand)) continue;
          if (teacherBusy.get(target.professor)!.get(d.id)!.has(pCand)) continue;
          const occ1 = slots.find(
            (o) =>
              o.turma === target.turma &&
              o.dia === d.id &&
              o.periodoId === pCand &&
              o.kind === 'AULA' &&
              o !== target &&
              !isLockedSlot(o) &&
              !isTecFirstPrioritySlot(o) &&
              !(allTecPacksPlacedCleanly && isClosedBlockSlot(o))
          );
          if (!occ1 || occ1.professor === target.professor) continue;
          const prof1 = teacherMap.get(occ1.professor);
          if (!prof1) continue;
          const occ1Allowed = new Set(getAllowedPeriods(occ1.turma, occ1.professor));

          const occ2Candidates = slots.filter(
            (o) =>
              o.turma === target.turma &&
              o.kind === 'AULA' &&
              o !== target &&
              o !== occ1 &&
              !isLockedSlot(o) &&
              typeof o.periodoId === 'number' &&
              !isTecFirstPrioritySlot(o) &&
              !(allTecPacksPlacedCleanly && isClosedBlockSlot(o)) &&
              o.professor !== target.professor &&
              o.professor !== occ1.professor &&
              occ1Allowed.has(o.periodoId as NumericPeriodId)
          );

          for (const occ2 of occ2Candidates) {
            const p2 = occ2.periodoId as NumericPeriodId;
            const d2 = occ2.dia;
            const prof2 = teacherMap.get(occ2.professor);
            if (!prof2) continue;
            if (!getAllowedPeriods(occ2.turma, occ2.professor).includes(pTarget)) continue;
            if (teacherBusy.get(occ1.professor)!.get(d2)!.has(p2)) continue;
            if (teacherBusy.get(occ2.professor)!.get(target.dia)!.has(pTarget)) continue;

            const lTarget = checkTeacherLunch(
              targetProf,
              d.id,
              [{ p: pCand, kind: target.kind }],
              target.dia === d.id ? [pTarget] : []
            );
            const l1 = checkTeacherLunch(
              prof1,
              d2,
              [{ p: p2, kind: occ1.kind }],
              d2 === d.id ? [pCand] : []
            );
            const l2 = checkTeacherLunch(
              prof2,
              target.dia,
              [{ p: pTarget, kind: occ2.kind }],
              target.dia === d2 ? [p2] : []
            );
            if (!lTarget.ok || !l1.ok || !l2.ok) continue;
            if (lTarget.eatenActivityKind && FORMACAO_KINDS.has(lTarget.eatenActivityKind)) continue;
            if (l1.eatenActivityKind && FORMACAO_KINDS.has(l1.eatenActivityKind)) continue;
            if (l2.eatenActivityKind && FORMACAO_KINDS.has(l2.eatenActivityKind)) continue;

            if (
              !canAccommodateRoomChange(
                d.id,
                pCand,
                [{ disciplina: target.disciplina, area: target.area || 'OUTRAS', professor: target.professor, isTecnico: target.isTecnico }],
                [occ1]
              ) ||
              !canAccommodateRoomChange(
                d2,
                p2,
                [{ disciplina: occ1.disciplina, area: occ1.area || 'OUTRAS', professor: occ1.professor, isTecnico: occ1.isTecnico }],
                [occ2]
              ) ||
              !canAccommodateRoomChange(
                target.dia,
                pTarget,
                [{ disciplina: occ2.disciplina, area: occ2.area || 'OUTRAS', professor: occ2.professor, isTecnico: occ2.isTecnico }],
                [target]
              )
            ) {
              continue;
            }

            const oldDay = target.dia;
            delProfBusy(target.professor, oldDay, pTarget);
            setProfBusy(target.professor, d.id, pCand, target.kind);
            delProfBusy(occ1.professor, d.id, pCand);
            setProfBusy(occ1.professor, d2, p2, occ1.kind);
            delProfBusy(occ2.professor, d2, p2);
            setProfBusy(occ2.professor, oldDay, pTarget, occ2.kind);

            target.dia = d.id;
            target.periodoId = pCand;
            occ1.dia = d2;
            occ1.periodoId = p2;
            occ2.dia = oldDay;
            occ2.periodoId = pTarget;
            fixed = true;
            break;
          }
        }
      }
    }
  }

  // Garantia final: se algum docente ficou sem almoço/jantar corrido de 60m (ou comendo formação)
  // e possui Intervalo Dirigido naquele dia, tentar mover ou abrir mão do Intervalo Dirigido.
  for (const t of teachers) {
    if (t.shift === 'TECNICO') continue;
    for (const d of DAYS) {
      const curLunch = checkTeacherLunch(t, d.id);
      const needsFix =
        !curLunch.ok ||
        (curLunch.eatenActivityKind !== null && FORMACAO_KINDS.has(curLunch.eatenActivityKind));
      if (!needsFix) continue;

      const intIdx = slots.findIndex(
        (s) => s.professor === t.id && s.dia === d.id && s.kind === 'INTERVALO_DIRIGIDO' && !isLockedSlot(s)
      );
      if (intIdx === -1) continue;
      const intSlot = slots[intIdx];
      const lunchWithoutInt = checkTeacherLunch(t, d.id, [], [intSlot.periodoId]);
      if (!lunchWithoutInt.ok) continue;
      if (
        curLunch.ok &&
        lunchWithoutInt.eatenActivityKind !== null &&
        FORMACAO_KINDS.has(lunchWithoutInt.eatenActivityKind)
      ) {
        continue;
      }

      const grp = getAtpcaGroupForArea(t.area);
      const paacDay = t.isPaac && grp ? atpcaSchedule[grp] : undefined;

      const altDay = DAYS.find((dd) => {
        if (dd.id === d.id || dd.id === paacDay) return false;
        const tbAlt = teacherBusy.get(t.id)!.get(dd.id)!;
        if (tbAlt.has(intSlot.periodoId)) return false;
        const altLunch = checkTeacherLunch(t, dd.id, [{ p: intSlot.periodoId, kind: intSlot.kind }]);
        return altLunch.ok && (!altLunch.eatenActivityKind || !FORMACAO_KINDS.has(altLunch.eatenActivityKind));
      });

      delProfBusy(t.id, d.id, intSlot.periodoId);
      if (altDay) {
        setProfBusy(t.id, altDay.id, intSlot.periodoId, intSlot.kind);
        intSlot.dia = altDay.id;
      } else if (!curLunch.ok || (curLunch.eatenActivityKind && FORMACAO_KINDS.has(curLunch.eatenActivityKind))) {
        slots.splice(intIdx, 1);
      } else {
        setProfBusy(t.id, d.id, intSlot.periodoId, intSlot.kind);
      }
    }
  }

  const tecAssignOpts: RoomAssignmentOptions = {
    useSalasAmbientes,
    tecnicoRoomMode: tecRoomMode,
    forceSameTecnicoRoom: forceSameTec,
    tecnicoRoomId: resolvedTecRoomIds[0],
    tecnicoRoomId2: resolvedTecRoomIds[1],
  };
  recomputeDoubleFlags(slots);
  assignSalasAmbientesToSlots(slots, activeSalas, activeRegras, tecAssignOpts);

  // Reparo de cotas semanais de sala (ex: garantir >= 1 aula de Matemática por turma nas salas 10/11 INFO)
  if (porSemanaRules.length > 0 && activeSalas.length > 0) {
    for (const rule of porSemanaRules) {
      const targetSet = new Set(rule.salaIds);
      for (const t of turmas) {
        for (let iter = 0; iter < 3; iter++) {
          const turmaMatching = slots.filter(
            (s) => s.kind === 'AULA' && s.turma === t.id && lessonMatchesSalaRegra(rule, s.disciplina)
          );
          const minTarget = Math.min(rule.minAulasSemana, turmaMatching.length);
          if (minTarget === 0) break;
          const inTargetCount = turmaMatching.filter((s) => s.sala && targetSet.has(s.sala)).length;
          if (inTargetCount >= minTarget) break;

          const outsideSlots = turmaMatching
            .filter((s) => !isLockedSlot(s) && (!s.sala || !targetSet.has(s.sala)))
            .sort((a, b) => {
              const aD = a.isDoubleStart || a.isDoubleEnd ? 1 : 0;
              const bD = b.isDoubleStart || b.isDoubleEnd ? 1 : 0;
              return aD - bD;
            });

          let swapped = false;
          for (const outSlot of outsideSlots) {
            const profOut = teacherMap.get(outSlot.professor);
            if (!profOut) continue;
            const outAllowed = new Set(getAllowedPeriods(t.id, outSlot.professor));
            const pOut = outSlot.periodoId as NumericPeriodId;

            const candidates = slots
              .filter(
                (c) =>
                  c.kind === 'AULA' &&
                  c.turma === t.id &&
                  c !== outSlot &&
                  !isLockedSlot(c) &&
                  !isClosedBlockSlot(c) &&
                  !isProtectedTecFirstSlot(c) &&
                  c.professor !== outSlot.professor &&
                  !lessonMatchesSalaRegra(rule, c.disciplina) &&
                  !getTodasAllowedRooms(c.disciplina, c.isTecnico)
              )
              .sort((a, b) => {
                const aD = a.isDoubleStart || a.isDoubleEnd ? 1 : 0;
                const bD = b.isDoubleStart || b.isDoubleEnd ? 1 : 0;
                return aD - bD;
              });

            for (const cand of candidates) {
              const pCand = cand.periodoId as NumericPeriodId;
              if (!outAllowed.has(pCand)) continue;
              const profCand = teacherMap.get(cand.professor);
              if (!profCand) continue;
              const candAllowed = new Set(getAllowedPeriods(t.id, cand.professor));
              if (!candAllowed.has(pOut)) continue;

              if (outSlot.dia !== cand.dia) {
                if (
                  slots.some(
                    (x) =>
                      x.kind === 'AULA' &&
                      x.turma === t.id &&
                      x.dia === cand.dia &&
                      x.disciplina === outSlot.disciplina
                  )
                ) {
                  continue;
                }
                if (
                  slots.some(
                    (x) =>
                      x.kind === 'AULA' &&
                      x.turma === t.id &&
                      x.dia === outSlot.dia &&
                      x.disciplina === cand.disciplina
                  )
                ) {
                  continue;
                }
              }

              if (teacherBusy.get(outSlot.professor)!.get(cand.dia)!.has(pCand)) continue;
              if (teacherBusy.get(outSlot.professor)!.get(outSlot.dia)!.has(pOut)) continue;

              const lOutNew = checkTeacherLunch(
                profOut,
                cand.dia,
                [{ p: pCand, kind: outSlot.kind }],
                outSlot.dia === cand.dia ? [pOut] : []
              );
              const lCandNew = checkTeacherLunch(
                profCand,
                outSlot.dia,
                [{ p: pOut, kind: cand.kind }],
                outSlot.dia === cand.dia ? [pCand] : []
              );
              if (!lOutNew.ok || !lCandNew.ok) continue;
              if (lOutNew.eatenActivityKind && FORMACAO_KINDS.has(lOutNew.eatenActivityKind)) continue;
              if (lCandNew.eatenActivityKind && FORMACAO_KINDS.has(lCandNew.eatenActivityKind)) continue;

              if (outSlot.dia !== cand.dia) {
                const lOutOld = checkTeacherLunch(profOut, outSlot.dia, [], [pOut]);
                const lCandOld = checkTeacherLunch(profCand, cand.dia, [], [pCand]);
                if (!lOutOld.ok || !lCandOld.ok) continue;
                if (lOutOld.eatenActivityKind && FORMACAO_KINDS.has(lOutOld.eatenActivityKind)) continue;
                if (lCandOld.eatenActivityKind && FORMACAO_KINDS.has(lCandOld.eatenActivityKind)) continue;
              }

              const targetPeriodSlots = slots.filter(
                (x) => x.kind === 'AULA' && x.dia === cand.dia && x.periodoId === pCand && x !== cand
              );
              const targetItems: RoomMatchItem[] = [
                ...targetPeriodSlots.map((x, idx) => ({
                  key: `tp-${idx}`,
                  disciplina: x.disciplina,
                  area: x.area || 'OUTRAS',
                  professor: x.professor,
                  allowedRoomIds:
                    getTodasAllowedRooms(x.disciplina, x.isTecnico) ||
                    (x.sala && targetSet.has(x.sala) && lessonMatchesSalaRegra(rule, x.disciplina)
                      ? targetSet
                      : undefined),
                })),
                {
                  key: 'new-out',
                  disciplina: outSlot.disciplina,
                  area: outSlot.area || 'OUTRAS',
                  professor: outSlot.professor,
                  allowedRoomIds: targetSet,
                },
              ];
              if (!matchPeriodSlotsToRooms(targetItems, activeSalas)) continue;

              if (
                !canAccommodateRoomChange(
                  outSlot.dia,
                  pOut,
                  [{ disciplina: cand.disciplina, area: cand.area || 'OUTRAS', professor: cand.professor, isTecnico: cand.isTecnico }],
                  [outSlot]
                )
              ) {
                continue;
              }

              const dOld = outSlot.dia;
              delProfBusy(outSlot.professor, dOld, pOut);
              setProfBusy(outSlot.professor, cand.dia, pCand, outSlot.kind);
              delProfBusy(cand.professor, cand.dia, pCand);
              setProfBusy(cand.professor, dOld, pOut, cand.kind);

              outSlot.dia = cand.dia;
              outSlot.periodoId = pCand;
              cand.dia = dOld;
              cand.periodoId = pOut;

              recomputeDoubleFlags(slots);
              assignSalasAmbientesToSlots(slots, activeSalas, activeRegras, tecAssignOpts);
              swapped = true;
              break;
            }
            if (swapped) break;
          }
          if (!swapped) break;
        }
      }
    }
  }

  // Registrar explicitamente o horário de ALMOÇO / JANTAR na grade semanal de cada docente (Seg–Sex)
  for (const t of teachers) {
    if (t.shift === 'TECNICO') continue;
    for (const d of DAYS) {
      const tbDay = teacherBusy.get(t.id)!.get(d.id)!;
      const tbKindDay = teacherBusyKind.get(t.id)!.get(d.id)!;
      const pick = pickBestMealSlotForDay(t, tbDay, tbKindDay);
      if (pick.period !== null) {
        addSlot({
          id: `almoco-${t.id}-${d.id}-${pick.period}`,
          dia: d.id,
          periodoId: pick.period,
          turma: 'INSTITUCIONAL',
          professor: t.id,
          disciplina: t.shift === 'T2' ? 'JANTAR / REFEIÇÃO' : 'ALMOÇO',
          kind: 'ALMOCO',
          area: t.area,
        });
      }
    }
  }

  const unplacedAgg = new Map<string, UnplacedBlock>();
  for (const a of remainingAfterRepair) {
    const existing = unplacedAgg.get(a.id);
    if (existing) {
      existing.aulasFaltantes += 1;
    } else {
      const profCfg = teacherMap.get(a.professor);
      unplacedAgg.set(a.id, {
        allocationId: a.id,
        turma: a.turma,
        disciplina: a.disciplina,
        professor: a.professor,
        aulasFaltantes: 1,
        motivo: `Sem horário compatível livre entre turma ${a.turma} e turno fixo ${profCfg?.shift || '?'} preservando almoço corrido de 60 min (sem comer horário de aula).`,
      });
    }
  }
  const unplaced: UnplacedBlock[] = Array.from(unplacedAgg.values());

  recomputeDoubleFlags(slots);
  assignSalasAmbientesToSlots(slots, activeSalas, activeRegras, tecAssignOpts);

  const audit = auditTimetable(slots, unplaced, options);
  const score = scoreAudit(audit, options);

  return {
    slots,
    unplaced,
    audit,
    score,
    seedUsed: seed,
  };
}

export function recomputeDoubleFlags(slots: ScheduledSlot[]) {
  slots.forEach((s) => {
    if (s.kind === 'AULA') {
      s.isDoubleStart = false;
      s.isDoubleEnd = false;
    }
  });
  const byTurmaDia = new Map<string, ScheduledSlot[]>();
  for (const s of slots) {
    if (s.kind !== 'AULA' || typeof s.periodoId !== 'number') continue;
    const key = `${s.turma}|${s.dia}`;
    const arr = byTurmaDia.get(key) || [];
    arr.push(s);
    byTurmaDia.set(key, arr);
  }
  byTurmaDia.forEach((arr) => {
    arr.sort((a, b) => Number(a.periodoId) - Number(b.periodoId));
    for (let i = 0; i < arr.length - 1; i++) {
      const s1 = arr[i];
      const s2 = arr[i + 1];
      if (
        s1.disciplina === s2.disciplina &&
        s1.professor === s2.professor &&
        isConsecutivePairAllowed(s1.periodoId as NumericPeriodId, s2.periodoId as NumericPeriodId, false) &&
        !s1.isDoubleEnd
      ) {
        s1.isDoubleStart = true;
        s2.isDoubleEnd = true;
      }
    }
  });
}

export function auditTimetable(
  slots: ScheduledSlot[],
  unplaced: UnplacedBlock[],
  options: SolverOptions
): ScheduleAudit {
  const { teachers, allocations } = options;

  const profSlotSet = new Map<string, ScheduledSlot[]>();
  const turmaSlotSet = new Map<string, ScheduledSlot[]>();

  for (const s of slots) {
    const pk = `${s.professor}|${s.dia}|${s.periodoId}`;
    const pArr = profSlotSet.get(pk) || [];
    pArr.push(s);
    profSlotSet.set(pk, pArr);

    if (s.turma !== 'INSTITUCIONAL' && !s.turma.startsWith('ELETIVA_EM_EXTRA_')) {
      const tk = `${s.turma}|${s.dia}|${s.periodoId}`;
      const tArr = turmaSlotSet.get(tk) || [];
      tArr.push(s);
      turmaSlotSet.set(tk, tArr);
    }
  }

  const teacherConflicts: string[] = [];
  profSlotSet.forEach((arr, key) => {
    if (arr.length > 1) {
      teacherConflicts.push(`${key} (${arr.map((a) => `${a.turma}:${a.disciplina}`).join(' / ')})`);
    }
  });

  const turmaConflicts: string[] = [];
  turmaSlotSet.forEach((arr, key) => {
    if (arr.length > 1) {
      turmaConflicts.push(`${key} (${arr.map((a) => `${a.professor}:${a.disciplina}`).join(' / ')})`);
    }
  });

  const regularAllocs = allocations.filter((a) => !a.isExtraEletiva);
  const totalExpectedAulas = regularAllocs.reduce((acc, a) => acc + a.aulas, 0);
  const totalUnplaced = unplaced.reduce((acc, u) => acc + u.aulasFaltantes, 0);
  const totalPlacedAulas = Math.max(0, totalExpectedAulas - totalUnplaced);

  let eligibleDoubleAulas = 0;
  for (const a of allocations) {
    if (!a.isEletiva && !a.isExtraEletiva && a.aulas >= 2) {
      eligibleDoubleAulas += Math.floor(a.aulas / 2) * 2;
    }
  }
  const actualDoubleAulas = slots.filter((s) => s.kind === 'AULA' && (s.isDoubleStart || s.isDoubleEnd)).length;
  const doubleLessonRatio =
    eligibleDoubleAulas > 0 ? Math.min(100, Math.round((actualDoubleAulas / eligibleDoubleAulas) * 100)) : 100;

  let pureLpMatTotalCount = 0;
  let pureLpMatThuFriCount = 0;
  for (const s of slots) {
    if (s.kind === 'AULA' && isPureLpOrMatDiscipline(s.disciplina)) {
      pureLpMatTotalCount++;
      if (s.dia === 'quinta' || s.dia === 'sexta') {
        pureLpMatThuFriCount++;
      }
    }
  }

  const tecnicoLessonsByDay: Record<DayId, number> = {
    segunda: 0,
    terca: 0,
    quarta: 0,
    quinta: 0,
    sexta: 0,
  };
  for (const s of slots) {
    if (s.kind === 'AULA' && s.isTecnico) {
      tecnicoLessonsByDay[s.dia]++;
    }
  }
  const tecnicoDaysUsed = (Object.keys(tecnicoLessonsByDay) as DayId[]).filter((d) => tecnicoLessonsByDay[d] > 0);

  const atpcgTeachers = teachers.filter((t) => t.participatesAtpcg);
  const atpcgOkProfs = new Set<string>();
  const atpcgMorningProfs = new Set<string>();
  const atpcgAfternoonProfs = new Set<string>();
  for (const s of slots) {
    if (s.kind === 'ATPCG' && s.dia === 'segunda') {
      atpcgOkProfs.add(s.professor);
      if (s.periodoId === 6 || s.periodoId === 7) atpcgMorningProfs.add(s.professor);
      if (s.periodoId === 8 || s.periodoId === 9) atpcgAfternoonProfs.add(s.professor);
    }
  }

  // Auditar ATPCA por grupo (LGG, CN_MAT, CH) e participação dupla dos PAACs
  const atpcaByGroup: Record<string, { day: DayId; morningCount: number; afternoonCount: number; totalProfs: number }> = {};
  const atpcaDaysSet = new Set<DayId>();
  const atpcaGroupMorningProfs = new Map<string, Set<string>>();
  const atpcaGroupAfternoonProfs = new Map<string, Set<string>>();
  const atpcaGroupAllProfs = new Map<string, Set<string>>();

  for (const s of slots) {
    if (s.kind === 'ATPCA') {
      const grp = s.atpcaGroup || (s.area ? getAtpcaGroupForArea(s.area) : null) || 'OUTRAS';
      atpcaDaysSet.add(s.dia);
      if (!atpcaByGroup[grp]) {
        atpcaByGroup[grp] = { day: s.dia, morningCount: 0, afternoonCount: 0, totalProfs: 0 };
        atpcaGroupMorningProfs.set(grp, new Set());
        atpcaGroupAfternoonProfs.set(grp, new Set());
        atpcaGroupAllProfs.set(grp, new Set());
      }
      atpcaGroupAllProfs.get(grp)!.add(s.professor);
      if (s.periodoId === 6 || s.periodoId === 7) {
        atpcaGroupMorningProfs.get(grp)!.add(s.professor);
      } else if (s.periodoId === 8 || s.periodoId === 9) {
        atpcaGroupAfternoonProfs.get(grp)!.add(s.professor);
      }
    }
  }
  Object.keys(atpcaByGroup).forEach((grp) => {
    atpcaByGroup[grp].morningCount = atpcaGroupMorningProfs.get(grp)?.size || 0;
    atpcaByGroup[grp].afternoonCount = atpcaGroupAfternoonProfs.get(grp)?.size || 0;
    atpcaByGroup[grp].totalProfs = atpcaGroupAllProfs.get(grp)?.size || 0;
  });

  const expectedAtpcaGroups = new Set(
    teachers
      .filter((t) => t.participatesAtpca)
      .map((t) => getAtpcaGroupForArea(t.area))
      .filter((g): g is AtpcaGroupId => g !== null)
  );
  const atpcaDistinctDaysOk =
    Object.keys(atpcaByGroup).length >= expectedAtpcaGroups.size &&
    atpcaDaysSet.size === Object.keys(atpcaByGroup).length &&
    !atpcaDaysSet.has('segunda');

  // Auditar PAACs em ambos (6ª-7ª e 8ª-9ª)
  const paacTeachers = teachers.filter((t) => t.isPaac && t.participatesAtpca);
  const paacDetails: PaacAuditDetail[] = [];
  let paacOk = 0;
  for (const p of paacTeachers) {
    const grp = getAtpcaGroupForArea(p.area) || 'LGG';
    const day = atpcaByGroup[grp]?.day || options.atpcaDays[grp] || 'terca';
    const myAtpca = slots.filter((s) => s.kind === 'ATPCA' && s.professor === p.id && s.dia === day);
    const in67 = myAtpca.some((s) => s.periodoId === 6) && myAtpca.some((s) => s.periodoId === 7);
    const in89 = myAtpca.some((s) => s.periodoId === 8) && myAtpca.some((s) => s.periodoId === 9);
    const ok = in67 && in89;
    if (ok) paacOk++;
    paacDetails.push({ professor: p.id, atpcaGroup: grp, day, in67, in89, ok });
  }

  // Auditar Turno Fixo dos professores com turno fixo (incluindo docentes técnicos que possuem turno fixo)
  const regularShiftTeachers = teachers.filter((t) => hasFixedShift(t) || !t.isTecnico);
  const shiftViolations: string[] = [];
  let fixedShiftOk = 0;
  for (const t of regularShiftTeachers) {
    if (t.shift === 'TECNICO') {
      shiftViolations.push(`${t.id}: docente regular configurado sem turno fixo.`);
      continue;
    }
    const allowed = new Set<PeriodId>(SHIFT_DEFINITIONS[t.shift].periods);
    if (SHIFT_DEFINITIONS[t.shift].mealSlot) allowed.add(SHIFT_DEFINITIONS[t.shift].mealSlot!);
    const outside = slots.filter((s) => s.professor === t.id && !allowed.has(s.periodoId));
    if (outside.length > 0) {
      shiftViolations.push(`${t.id}: ${outside.length} aula(s) fora do turno fixo ${t.shift}.`);
    } else if (t.shiftIncompatibilityWarning) {
      shiftViolations.push(`${t.id}: carga incompatível com turno fixo (${t.efafAulas} EFAF + ${t.emAulas} EM).`);
    } else {
      fixedShiftOk++;
    }
  }

  const alinTeachers = teachers.filter((t) => t.participatesAlinhamento);
  const alinProfs = new Set<string>();
  let sexta7Count = 0;
  let sexta8Count = 0;
  for (const s of slots) {
    if (s.kind === 'ALINHAMENTO' && s.dia === 'sexta' && (s.periodoId === 7 || s.periodoId === 8)) {
      alinProfs.add(s.professor);
      if (s.periodoId === 7) sexta7Count++;
      if (s.periodoId === 8) sexta8Count++;
    }
  }

  const tutTeachers = teachers.filter((t) => t.participatesTutoria);
  const intTeachers = teachers.filter((t) => t.participatesIntervaloDirigido);
  const tutProfs = new Set(
    slots.filter((s) => s.kind === 'TUTORIA' && (s.periodoId === 'almoco' || s.periodoId === 'jantar')).map((s) => s.professor)
  );
  const intProfs = new Set(
    slots.filter((s) => s.kind === 'INTERVALO_DIRIGIDO' && (s.periodoId === 'almoco' || s.periodoId === 'jantar')).map((s) => s.professor)
  );

  const lunchDetails: TeacherLunchAudit[] = [];
  let lunchOkCount = 0;
  let formacaoTrimmedCount = 0;
  let tutIntTrimmedCount = 0;
  let teacherGapsTotal = 0;

  for (const t of teachers) {
    const perDay = {} as TeacherLunchAudit['perDay'];
    let allOk = true;
    for (const d of DAYS) {
      const daySlots = slots.filter((s) => s.professor === t.id && s.dia === d.id);
      const daySlotsWithoutAlmoco = daySlots.filter((s) => s.kind !== 'ALMOCO');
      const occSet = new Set(daySlotsWithoutAlmoco.map((s) => s.periodoId));
      const kindMap = new Map<PeriodId, SlotKind>();
      for (const ds of daySlotsWithoutAlmoco) {
        kindMap.set(ds.periodoId, ds.kind);
      }
      const res = computeTeacherDayLunchBreak(t, occSet, kindMap);
      if (!res.ok) allOk = false;
      if (res.eatsMinutes > 0 && res.eatenActivityKind) {
        if (FORMACAO_KINDS.has(res.eatenActivityKind)) {
          formacaoTrimmedCount++;
        } else {
          tutIntTrimmedCount++;
        }
      }
      perDay[d.id] = {
        ...res,
        hasTutoria: daySlots.some((s) => s.kind === 'TUTORIA'),
        hasIntervaloDirigido: daySlots.some((s) => s.kind === 'INTERVALO_DIRIGIDO'),
      };

      const numP = daySlotsWithoutAlmoco
        .map((s) => (typeof s.periodoId === 'number' ? s.periodoId : null))
        .filter((x): x is NumericPeriodId => x !== null)
        .sort((a, b) => a - b);
      if (numP.length >= 2) {
        let gaps = 0;
        for (let p = numP[0]; p <= numP[numP.length - 1]; p++) {
          if (!occSet.has(p as PeriodId)) gaps++;
        }
        const usedMeal = occSet.has('almoco') || occSet.has('jantar');
        if (usedMeal && gaps > 0) gaps = Math.max(0, gaps - 1);
        teacherGapsTotal += gaps;
      }
    }
    if (allOk) lunchOkCount++;
    lunchDetails.push({
      professor: t.id,
      shift: t.shift,
      perDay,
      allDaysOk: allOk,
    });
  }

  const waivedIntProfs = intTeachers.filter((t) => !intProfs.has(t.id)).map((t) => t.id);

  // Auditar Salas Ambientes (ocupação, faltantes e conflitos de capacidade simultânea)
  const useSalasAmbientes = options.useSalasAmbientes !== false;
  const activeSalas = useSalasAmbientes ? normalizeSalasConfig(options.salas) : [];
  const capBySala = new Map(activeSalas.map((s) => [s.id, s.capacidadeSimultanea]));
  const roomPeriodMap = new Map<string, ScheduledSlot[]>();
  const roomUsageCount = new Map<string, number>();
  const roomConflictCountByRoom = new Map<string, number>();
  let totalRegularCount = 0;
  let assignedCount = 0;

  for (const s of slots) {
    if (s.kind !== 'AULA') continue;
    totalRegularCount++;
    if (!useSalasAmbientes) continue;
    const salaId = String(s.sala || '').trim();
    if (!salaId || salaId === '-') continue;
    assignedCount++;
    roomUsageCount.set(salaId, (roomUsageCount.get(salaId) || 0) + 1);
    const rk = `${salaId}|${s.dia}|${s.periodoId}`;
    const arr = roomPeriodMap.get(rk) || [];
    arr.push(s);
    roomPeriodMap.set(rk, arr);
  }

  const roomConflicts: string[] = [];
  if (useSalasAmbientes) {
    roomPeriodMap.forEach((arr, key) => {
      const [salaId] = key.split('|');
      const cap = capBySala.get(salaId) ?? 1;
      if (arr.length > cap) {
        roomConflicts.push(`${key} (${arr.map((a) => `${a.turma}:${a.disciplina}`).join(' / ')})`);
        roomConflictCountByRoom.set(salaId, (roomConflictCountByRoom.get(salaId) || 0) + 1);
      }
    });
  }

  const utilizationByRoom = activeSalas.map((s) => ({
    sala: s.id,
    nome: s.nome,
    slotsCount: roomUsageCount.get(s.id) || 0,
    conflictCount: roomConflictCountByRoom.get(s.id) || 0,
  }));

  const activeRegras = useSalasAmbientes ? normalizeRegrasSalasConfig(options.regrasSalas, activeSalas) : [];
  const roomRuleCompliance: RoomRuleAuditItem[] = activeRegras.map((regra) => {
    const targetSet = new Set(regra.salaIds);
    const matching = slots.filter((s) => s.kind === 'AULA' && lessonMatchesSalaRegra(regra, s.disciplina));
    const aulasInTargetRooms = matching.filter((s) => s.sala && targetSet.has(s.sala)).length;
    const violations: string[] = [];

    if (regra.modo === 'TODAS') {
      for (const s of matching) {
        if (!s.sala || !targetSet.has(s.sala)) {
          const dayShort = DAYS.find((d) => d.id === s.dia)?.short || s.dia;
          violations.push(`${s.turma} (${dayShort} ${s.periodoId}ª: ${s.disciplina} -> ${s.sala || 'sem sala'})`);
        }
      }
      const byTurma = new Map<string, ScheduledSlot[]>();
      matching.forEach((s) => {
        const arr = byTurma.get(s.turma) || [];
        arr.push(s);
        byTurma.set(s.turma, arr);
      });
      let turmasOk = 0;
      byTurma.forEach((arr) => {
        if (arr.every((s) => s.sala && targetSet.has(s.sala))) turmasOk++;
      });
      return {
        regraId: regra.id,
        nome: regra.nome,
        modo: regra.modo,
        salaIds: [...regra.salaIds],
        totalAulasMatched: matching.length,
        aulasInTargetRooms,
        turmasComMinOk: turmasOk,
        turmasTotais: byTurma.size,
        violations,
        ok: violations.length === 0,
      };
    }

    // POR_SEMANA
    const byTurma = new Map<string, ScheduledSlot[]>();
    matching.forEach((s) => {
      const arr = byTurma.get(s.turma) || [];
      arr.push(s);
      byTurma.set(s.turma, arr);
    });
    let turmasComMinOk = 0;
    byTurma.forEach((arr, turma) => {
      const inTarget = arr.filter((s) => s.sala && targetSet.has(s.sala)).length;
      const expectedMin = Math.min(regra.minAulasSemana, arr.length);
      if (inTarget < expectedMin) {
        violations.push(`${turma}: ${inTarget}/${expectedMin} aula(s) em ${regra.salaIds.join('/')} (mínimo ${expectedMin})`);
      } else if (inTarget > regra.maxAulasSemana) {
        violations.push(`${turma}: ${inTarget} aula(s) em ${regra.salaIds.join('/')} (máximo ${regra.maxAulasSemana})`);
      } else {
        turmasComMinOk++;
      }
    });
    return {
      regraId: regra.id,
      nome: regra.nome,
      modo: regra.modo,
      salaIds: [...regra.salaIds],
      totalAulasMatched: matching.length,
      aulasInTargetRooms,
      turmasComMinOk,
      turmasTotais: byTurma.size,
      violations,
      ok: violations.length === 0,
    };
  });

  const resolvedTecRoomIds = resolveTecnicoRoomIds(activeSalas, options);
  if (resolvedTecRoomIds.length > 0) {
    const tecRoomSet = new Set(resolvedTecRoomIds);
    const tecSlots = slots.filter((s) => s.kind === 'AULA' && s.isTecnico);
    const inTecRoom = tecSlots.filter((s) => s.sala && tecRoomSet.has(s.sala)).length;
    const violations: string[] = [];
    for (const s of tecSlots) {
      if (!s.sala || !tecRoomSet.has(s.sala)) {
        const dayShort = DAYS.find((d) => d.id === s.dia)?.short || s.dia;
        violations.push(`${s.turma} (${dayShort} ${s.periodoId}ª: ${s.disciplina} -> ${s.sala || 'sem sala'})`);
      }
    }
    const byTurma = new Map<string, ScheduledSlot[]>();
    tecSlots.forEach((s) => {
      const arr = byTurma.get(s.turma) || [];
      arr.push(s);
      byTurma.set(s.turma, arr);
    });
    let turmasOk = 0;
    byTurma.forEach((arr) => {
      if (arr.every((s) => s.sala && tecRoomSet.has(s.sala))) turmasOk++;
    });
    const ruleLabel =
      resolvedTecRoomIds.length === 1
        ? `Itinerário Técnico · Todas as turmas na mesma sala (${resolvedTecRoomIds[0]})`
        : `Itinerário Técnico · Todas as turmas em 2 salas (${resolvedTecRoomIds.join(' / ')})`;
    roomRuleCompliance.unshift({
      regraId: 'regra-tecnico-mesma-sala',
      nome: ruleLabel,
      modo: 'TODAS',
      salaIds: resolvedTecRoomIds,
      totalAulasMatched: tecSlots.length,
      aulasInTargetRooms: inTecRoom,
      turmasComMinOk: turmasOk,
      turmasTotais: byTurma.size,
      violations,
      ok: violations.length === 0,
    });
  }

  // Auditar Professores Técnicos (blocos fechados e mínimo de dias na escola — exceto quem possui turno fixo)
  const tecTeachers = teachers.filter((t) => requiresTecnicoClosedBlocks(t));
  const exemptFixedShiftProfs = teachers
    .filter(
      (t) =>
        hasFixedShift(t) &&
        (t.isTecnico || options.allocations.some((a) => a.professor === t.id && a.isTecnico))
    )
    .map((t) => `${t.id} (${t.shift})`);
  const tecDetails: TecnicoTeacherAudit[] = [];
  let tecTeachersOk = 0;
  let tecTotalDaysUsed = 0;
  let tecTotalMinDaysPossible = 0;
  let tecTotalGaps = 0;

  for (const t of tecTeachers) {
    const profSlots = slots.filter((s) => s.professor === t.id && s.kind === 'AULA' && typeof s.periodoId === 'number');
    const totalAulas = profSlots.length;
    const minDaysPossible = totalAulas > 0 ? Math.max(1, Math.ceil(totalAulas / 7)) : 0;
    const dayBreakdown: TecnicoTeacherAudit['dayBreakdown'] = [];
    let maxBlockSize = 0;
    let profGaps = 0;

    for (const d of DAYS) {
      const dSlots = profSlots
        .filter((s) => s.dia === d.id)
        .sort((a, b) => Number(a.periodoId) - Number(b.periodoId));
      if (dSlots.length === 0) continue;
      const periods = dSlots.map((s) => Number(s.periodoId));
      let blocksCount = 1;
      let curRun = 1;
      let dayGaps = 0;
      for (let i = 1; i < periods.length; i++) {
        const diff = periods[i] - periods[i - 1];
        if (diff === 1) {
          curRun++;
        } else {
          if (curRun > maxBlockSize) maxBlockSize = curRun;
          curRun = 1;
          blocksCount++;
          dayGaps += Math.max(0, diff - 1);
        }
      }
      if (curRun > maxBlockSize) maxBlockSize = curRun;
      profGaps += dayGaps;
      dayBreakdown.push({
        dia: d.id,
        aulas: dSlots.length,
        blocksCount,
        gaps: dayGaps,
        turmas: Array.from(new Set(dSlots.map((s) => s.turma))),
      });
    }

    const daysUsed = dayBreakdown.length;
    const ok = daysUsed <= minDaysPossible && profGaps === 0 && dayBreakdown.every((db) => db.blocksCount <= 1);
    if (ok) tecTeachersOk++;
    tecTotalDaysUsed += daysUsed;
    tecTotalMinDaysPossible += minDaysPossible;
    tecTotalGaps += profGaps;
    tecDetails.push({
      professor: t.id,
      totalAulas,
      daysUsed,
      minDaysPossible,
      dayBreakdown,
      maxBlockSize,
      totalGaps: profGaps,
      ok,
    });
  }

  // Auditar primeiras aulas do dia nas turmas do Técnico (Projeto de Vida, Eletiva, OE Mat e OE Port)
  const auditTurmaMap = new Map(options.turmas.map((t) => [t.id, t]));
  const auditTecTurmas = options.turmas.filter((t) => isTecnicoTurma(t.id, options.allocations));
  const auditTecTurmasSet = new Set(auditTecTurmas.map((t) => t.id));
  const tecFirstSlots = slots.filter(
    (s) =>
      (s.kind === 'AULA' || s.kind === 'ELETIVA') &&
      auditTecTurmasSet.has(s.turma) &&
      isTecnicoFirstPeriodDiscipline(s.disciplina, s.area) &&
      typeof s.periodoId === 'number'
  );
  let tecFirstOk = 0;
  const tecFirstViolations: string[] = [];
  for (const s of tecFirstSlots) {
    const tCfg = auditTurmaMap.get(s.turma);
    const idx = tCfg ? tCfg.allowedPeriods.indexOf(s.periodoId as NumericPeriodId) : -1;
    let inPrefix = idx === 0;
    if (tCfg && idx > 0) {
      inPrefix = true;
      for (let k = 0; k < idx; k++) {
        const prevP = tCfg.allowedPeriods[k];
        const prevIsPrio = slots.some(
          (o) =>
            o !== s &&
            (o.kind === 'AULA' || o.kind === 'ELETIVA') &&
            o.turma === s.turma &&
            o.dia === s.dia &&
            o.periodoId === prevP &&
            isTecnicoFirstPeriodDiscipline(o.disciplina, o.area)
        );
        if (!prevIsPrio) {
          inPrefix = false;
          break;
        }
      }
    }
    if (inPrefix) {
      tecFirstOk++;
    } else {
      const dayShort = DAYS.find((d) => d.id === s.dia)?.short || s.dia;
      tecFirstViolations.push(`${s.turma} (${dayShort} ${s.periodoId}ª: ${s.disciplina})`);
    }
  }

  return {
    totalExpectedAulas,
    totalPlacedAulas,
    unplacedCount: totalUnplaced,
    teacherConflicts,
    turmaConflicts,
    doubleLessonRatio,
    eligibleDoubleAulas,
    actualDoubleAulas,
    pureLpMatThuFriCount,
    pureLpMatTotalCount,
    tecnicoDaysUsed,
    tecnicoLessonsByDay,
    tecnicoTeacherCompliance: {
      ok: tecTeachersOk,
      total: tecTeachers.length,
      totalDaysUsed: tecTotalDaysUsed,
      totalMinDaysPossible: tecTotalMinDaysPossible,
      totalGaps: tecTotalGaps,
      exemptFixedShiftProfs,
      details: tecDetails,
    },
    tecnicoFirstPeriodsCompliance: {
      ok: tecFirstOk,
      total: tecFirstSlots.length,
      violations: tecFirstViolations,
      turmasChecked: auditTecTurmas.map((t) => t.id),
    },
    atpcgCompliance: {
      ok: atpcgOkProfs.size,
      total: atpcgTeachers.length,
      morningCount: atpcgMorningProfs.size,
      afternoonCount: atpcgAfternoonProfs.size,
    },
    atpcaDistinctDaysOk,
    atpcaByGroup,
    paacCompliance: { ok: paacOk, total: paacTeachers.length, details: paacDetails },
    fixedShiftCompliance: { ok: fixedShiftOk, total: regularShiftTeachers.length, violations: shiftViolations },
    alinhamentoCompliance: {
      ok: alinProfs.size,
      total: alinTeachers.length,
      sexta7Count,
      sexta8Count,
    },
    tutoriaCompliance: { ok: tutProfs.size, total: tutTeachers.length },
    intervaloDirigidoCompliance: { ok: intProfs.size, total: intTeachers.length, waivedProfs: waivedIntProfs },
    lunchCompliance: {
      ok: lunchOkCount,
      total: teachers.length,
      formacaoTrimmedCount,
      tutIntTrimmedCount,
      details: lunchDetails,
    },
    roomConflicts,
    roomCompliance: {
      assignedCount,
      totalRegularCount,
      unroutedCount: useSalasAmbientes ? Math.max(0, totalRegularCount - assignedCount) : 0,
      utilizationByRoom,
    },
    roomRuleCompliance,
    teacherGapsTotal,
  };
}

function getMinTecnicoDaysRequired(options: SolverOptions): number {
  if (options.useSalasAmbientes === false) return 3;
  const activeSalas = normalizeSalasConfig(options.salas);
  const resolvedTecRoomIds = resolveTecnicoRoomIds(activeSalas, options);
  if (resolvedTecRoomIds.length === 0) return 3;
  const tecCap = resolvedTecRoomIds.reduce(
    (sum, id) => sum + (activeSalas.find((s) => s.id === id)?.capacidadeSimultanea || 1),
    0
  );
  const totalTec = options.allocations
    .filter((a) => !a.isEletiva && a.isTecnico)
    .reduce((acc, a) => acc + a.aulas, 0);
  return Math.max(3, Math.ceil(totalTec / (7 * Math.max(1, tecCap))));
}

function scoreAudit(audit: ScheduleAudit, options: SolverOptions): number {
  let score = 0;
  score -= audit.unplacedCount * 50000;
  score -= audit.teacherConflicts.length * 20000;
  score -= audit.turmaConflicts.length * 20000;
  score -= audit.roomConflicts.length * 18000;
  score -= audit.roomCompliance.unroutedCount * 10000;
  for (const rRule of audit.roomRuleCompliance) {
    if (!rRule.ok) {
      if (rRule.modo === 'TODAS') {
        score -= (rRule.totalAulasMatched - rRule.aulasInTargetRooms) * 15000;
      } else {
        score -= rRule.violations.length * 9000;
      }
    }
  }
  score -= (audit.lunchCompliance.total - audit.lunchCompliance.ok) * 5000;
  score -= audit.lunchCompliance.formacaoTrimmedCount * 1500;
  score -= audit.lunchCompliance.tutIntTrimmedCount * 40;
  score -= (audit.paacCompliance.total - audit.paacCompliance.ok) * 8000;
  score -= audit.intervaloDirigidoCompliance.waivedProfs.length * 600;
  score += audit.doubleLessonRatio * 140;

  // Premiar mínimo de dias na escola e blocos fechados sem janelas para docentes técnicos (sem turno fixo)
  const tecComp = audit.tecnicoTeacherCompliance;
  if (tecComp && tecComp.total > 0) {
    const extraTeacherDays = Math.max(0, tecComp.totalDaysUsed - tecComp.totalMinDaysPossible);
    score -= extraTeacherDays * 6000;
    score -= tecComp.totalGaps * 3000;
    const extraBlocks = tecComp.details.reduce(
      (sum, dt) => sum + dt.dayBreakdown.reduce((b, x) => b + Math.max(0, x.blocksCount - 1), 0),
      0
    );
    score -= extraBlocks * 1500;
  }

  // Premiar Projeto de Vida, Eletiva e Orientação de Estudos (Mat/Port) nas primeiras aulas das turmas técnicas
  const tecFirstComp = audit.tecnicoFirstPeriodsCompliance;
  if (tecFirstComp && tecFirstComp.total > 0) {
    score -= (tecFirstComp.total - tecFirstComp.ok) * 12000;
  }

  if (options.clusterTecnicoDays) {
    const hasRoomCapLimit = options.useSalasAmbientes !== false && getEffectiveTecnicoRoomMode(options) !== 'LIVRE';
    const minTecDays = hasRoomCapLimit ? getMinTecnicoDaysRequired(options) : 0;
    const excessDays = hasRoomCapLimit
      ? Math.max(0, audit.tecnicoDaysUsed.length - minTecDays)
      : audit.tecnicoDaysUsed.length;
    score -= excessDays * 1000;
  }
  if (options.avoidPureLpMatThuFri) {
    score -= audit.pureLpMatThuFriCount * 180;
  }
  score -= audit.teacherGapsTotal * 15;
  return score;
}

export function generateTimetable(options: SolverOptions): GeneratedTimetable {
  const baseSeed = options.seed ?? Date.now() % 100000;
  const restarts = Math.max(1, Math.min(40, options.restarts ?? 20));
  const maxRescueRestarts = Math.min(40, restarts + 16);
  const targetMaxTecDays = getMinTecnicoDaysRequired(options);

  let best: GeneratedTimetable | null = null;
  for (let r = 0; r < maxRescueRestarts; r++) {
    const candidate = solveSingleAttempt(options, baseSeed + r * 997);
    if (!best || candidate.score > best.score) {
      best = candidate;
    }
    const allHardOk =
      best.audit.unplacedCount === 0 &&
      best.audit.teacherConflicts.length === 0 &&
      best.audit.turmaConflicts.length === 0 &&
      best.audit.roomConflicts.length === 0 &&
      best.audit.roomCompliance.unroutedCount === 0 &&
      best.audit.roomRuleCompliance.every((rc) => rc.ok) &&
      best.audit.tecnicoTeacherCompliance.ok === best.audit.tecnicoTeacherCompliance.total &&
      best.audit.tecnicoFirstPeriodsCompliance.ok === best.audit.tecnicoFirstPeriodsCompliance.total &&
      best.audit.lunchCompliance.ok === best.audit.lunchCompliance.total &&
      best.audit.lunchCompliance.formacaoTrimmedCount === 0 &&
      best.audit.paacCompliance.ok === best.audit.paacCompliance.total;

    if (r >= restarts - 1 && allHardOk) {
      break;
    }
    if (
      allHardOk &&
      ((best.audit.doubleLessonRatio >= 92 &&
        best.audit.tecnicoDaysUsed.length <= targetMaxTecDays &&
        best.audit.pureLpMatThuFriCount <= 4) ||
        (r >= 11 && best.audit.doubleLessonRatio >= 85))
    ) {
      break;
    }
  }

  return best!;
}

// =========================================================================
// MOTOR DE VALIDAÇÃO EM TEMPO REAL (CHOQUES DO TÉCNICO + BLOCOS FECHADOS)
// =========================================================================

export interface RealtimeTecnicoClash {
  kind: 'TEACHER_CLASH' | 'TURMA_CLASH' | 'ROOM_CLASH' | 'SHIFT_VIOLATION';
  professor: string;
  isTecnicoInvolved: boolean;
  dia: DayId;
  periodoId: PeriodId;
  turmas: string[];
  disciplinas: string[];
  sala?: string;
  message: string;
}

export interface RealtimeTecnicoDayBlock {
  dia: DayId;
  periods: NumericPeriodId[];
  blocks: NumericPeriodId[][];
  gapPeriods: NumericPeriodId[];
  turmas: string[];
  isClosedBlock: boolean;
}

export interface RealtimeTecnicoTeacherStatus {
  professor: string;
  shift: WorkShiftId;
  hasFixedShift: boolean;
  requiresClosedBlocks: boolean;
  totalAulas: number;
  daysUsed: number;
  minDaysPossible: number;
  totalGaps: number;
  clashesCount: number;
  shiftViolationsCount: number;
  dayBlocks: RealtimeTecnicoDayBlock[];
  status: 'OK' | 'EXEMPT_FIXED_SHIFT' | 'WARNING_EXTRA_DAYS' | 'ERROR_GAP' | 'ERROR_CLASH' | 'ERROR_SHIFT';
  summary: string;
}

export interface RealtimeValidationReport {
  valid: boolean;
  checkedAtMs: number;
  elapsedMs: number;
  clashes: RealtimeTecnicoClash[];
  tecnicoClashesCount: number;
  allTeacherClashesCount: number;
  allTurmaClashesCount: number;
  allRoomClashesCount: number;
  closedBlockErrorsCount: number;
  extraDaysWarningsCount: number;
  firstPeriodViolationsCount: number;
  firstPeriodViolations: string[];
  tecnicoTeachers: RealtimeTecnicoTeacherStatus[];
  errorSlotKeys: string[];
}

export interface RealtimeSwapSimulation {
  ok: boolean;
  severity: 'ok' | 'warning' | 'blocked';
  reason: string;
  createsClash: boolean;
  breaksTecnicoClosedBlock: boolean;
  breaksTecnicoFirstPeriod: boolean;
  breaksLunch: boolean;
  breaksRoom: boolean;
  breaksShift: boolean;
  adjustedIntervaloDirigido: boolean;
}

export function validateTecnicoRealtime(
  slots: ScheduledSlot[],
  teachers: TeacherConfig[],
  turmas: TurmaConfig[],
  allocations: AllocationRequirement[],
  salas?: SalaAmbienteConfig[]
): RealtimeValidationReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const turmaMap = new Map(turmas.map((t) => [t.id, t]));
  const activeSalas = salas && salas.length > 0 ? normalizeSalasConfig(salas) : [];
  const capBySala = new Map(activeSalas.map((s) => [s.id, s.capacidadeSimultanea]));

  const isProfTecnico = (profId: string): boolean => {
    const t = teacherMap.get(profId);
    if (t && (t.isTecnico || t.shift === 'TECNICO')) return true;
    return allocations.some((a) => a.professor === profId && a.isTecnico);
  };

  const clashes: RealtimeTecnicoClash[] = [];
  const errorSlotKeysSet = new Set<string>();
  const clashesByProf = new Map<string, number>();

  // 1. Verificar choques de horário de professores (O(N))
  const profKeyMap = new Map<string, ScheduledSlot[]>();
  const turmaKeyMap = new Map<string, ScheduledSlot[]>();
  const roomKeyMap = new Map<string, ScheduledSlot[]>();

  for (const s of slots) {
    if (s.kind === 'ALMOCO') continue;
    const pKey = `${s.professor}|${s.dia}|${s.periodoId}`;
    const pArr = profKeyMap.get(pKey);
    if (pArr) pArr.push(s);
    else profKeyMap.set(pKey, [s]);

    if (s.turma !== 'INSTITUCIONAL') {
      const tKey = `${s.turma}|${s.dia}|${s.periodoId}`;
      const tArr = turmaKeyMap.get(tKey);
      if (tArr) tArr.push(s);
      else turmaKeyMap.set(tKey, [s]);
    }

    if (s.kind === 'AULA' && s.sala && s.sala !== '-' && activeSalas.length > 0) {
      const rKey = `${s.sala}|${s.dia}|${s.periodoId}`;
      const rArr = roomKeyMap.get(rKey);
      if (rArr) rArr.push(s);
      else roomKeyMap.set(rKey, [s]);
    }
  }

  let allTeacherClashesCount = 0;
  let allTurmaClashesCount = 0;
  let allRoomClashesCount = 0;

  profKeyMap.forEach((arr) => {
    if (arr.length <= 1) return;
    allTeacherClashesCount++;
    const sample = arr[0];
    const dayShort = DAYS.find((d) => d.id === sample.dia)?.short || sample.dia;
    const involvedTec = isProfTecnico(sample.professor) || arr.some((x) => x.isTecnico);
    clashesByProf.set(sample.professor, (clashesByProf.get(sample.professor) || 0) + 1);
    const turmasHit = Array.from(new Set(arr.map((x) => x.turma)));
    const discsHit = Array.from(new Set(arr.map((x) => x.disciplina)));
    arr.forEach((x) => {
      if (x.turma !== 'INSTITUCIONAL') errorSlotKeysSet.add(`${x.turma}|${x.dia}|${x.periodoId}`);
    });
    clashes.push({
      kind: 'TEACHER_CLASH',
      professor: sample.professor,
      isTecnicoInvolved: involvedTec,
      dia: sample.dia,
      periodoId: sample.periodoId,
      turmas: turmasHit,
      disciplinas: discsHit,
      message: `Choque de horário: ${sample.professor} em ${dayShort} ${sample.periodoId}ª (${turmasHit.join(' × ')})`,
    });
  });

  turmaKeyMap.forEach((arr) => {
    if (arr.length <= 1) return;
    allTurmaClashesCount++;
    const sample = arr[0];
    const dayShort = DAYS.find((d) => d.id === sample.dia)?.short || sample.dia;
    const involvedTec = arr.some((x) => x.isTecnico || isProfTecnico(x.professor));
    errorSlotKeysSet.add(`${sample.turma}|${sample.dia}|${sample.periodoId}`);
    clashes.push({
      kind: 'TURMA_CLASH',
      professor: arr.map((x) => x.professor).join(' / '),
      isTecnicoInvolved: involvedTec,
      dia: sample.dia,
      periodoId: sample.periodoId,
      turmas: [sample.turma],
      disciplinas: arr.map((x) => x.disciplina),
      message: `Choque na turma ${sample.turma} em ${dayShort} ${sample.periodoId}ª (${arr.map((x) => x.professor).join(' × ')})`,
    });
  });

  roomKeyMap.forEach((arr) => {
    const salaId = arr[0].sala!;
    const cap = capBySala.get(salaId) ?? 1;
    if (arr.length <= cap) return;
    allRoomClashesCount++;
    const sample = arr[0];
    const dayShort = DAYS.find((d) => d.id === sample.dia)?.short || sample.dia;
    const involvedTec = arr.some((x) => x.isTecnico || isProfTecnico(x.professor));
    arr.forEach((x) => errorSlotKeysSet.add(`${x.turma}|${x.dia}|${x.periodoId}`));
    clashes.push({
      kind: 'ROOM_CLASH',
      professor: arr.map((x) => x.professor).join(' / '),
      isTecnicoInvolved: involvedTec,
      dia: sample.dia,
      periodoId: sample.periodoId,
      turmas: arr.map((x) => x.turma),
      disciplinas: arr.map((x) => x.disciplina),
      sala: salaId,
      message: `Conflito na sala ${salaId} em ${dayShort} ${sample.periodoId}ª (${arr.map((x) => x.turma).join(' × ')})`,
    });
  });

  // 2. Verificar blocos fechados e turno fixo de todos os professores técnicos
  const tecProfList = teachers.filter((t) => isProfTecnico(t.id));
  const tecnicoTeachers: RealtimeTecnicoTeacherStatus[] = [];
  let closedBlockErrorsCount = 0;
  let extraDaysWarningsCount = 0;

  for (const t of tecProfList) {
    const fixedShift = hasFixedShift(t);
    const reqClosed = requiresTecnicoClosedBlocks(t);
    const allowedSet = new Set<PeriodId>(SHIFT_DEFINITIONS[t.shift].periods);
    if (SHIFT_DEFINITIONS[t.shift].mealSlot) allowedSet.add(SHIFT_DEFINITIONS[t.shift].mealSlot!);

    const myAulas = slots.filter(
      (s) => s.professor === t.id && s.kind === 'AULA' && typeof s.periodoId === 'number'
    );
    const myAllNonMeal = slots.filter((s) => s.professor === t.id && s.kind !== 'ALMOCO');

    let shiftViolationsCount = 0;
    if (fixedShift) {
      for (const s of myAllNonMeal) {
        if (!allowedSet.has(s.periodoId)) {
          shiftViolationsCount++;
          if (s.turma !== 'INSTITUCIONAL') errorSlotKeysSet.add(`${s.turma}|${s.dia}|${s.periodoId}`);
          const dayShort = DAYS.find((d) => d.id === s.dia)?.short || s.dia;
          clashes.push({
            kind: 'SHIFT_VIOLATION',
            professor: t.id,
            isTecnicoInvolved: true,
            dia: s.dia,
            periodoId: s.periodoId,
            turmas: [s.turma],
            disciplinas: [s.disciplina],
            message: `${t.id} fora do turno fixo ${t.shift} em ${dayShort} ${s.periodoId}ª (${s.turma})`,
          });
        }
      }
    }

    const dayBlocks: RealtimeTecnicoDayBlock[] = [];
    let totalGaps = 0;

    for (const d of DAYS) {
      const dSlots = myAulas
        .filter((s) => s.dia === d.id)
        .sort((a, b) => Number(a.periodoId) - Number(b.periodoId));
      if (dSlots.length === 0) continue;

      const uniquePeriods = Array.from(new Set(dSlots.map((s) => Number(s.periodoId) as NumericPeriodId))).sort(
        (a, b) => a - b
      );
      const blocks: NumericPeriodId[][] = [];
      const gapPeriods: NumericPeriodId[] = [];
      let curBlock: NumericPeriodId[] = [uniquePeriods[0]];

      for (let i = 1; i < uniquePeriods.length; i++) {
        const prev = uniquePeriods[i - 1];
        const curr = uniquePeriods[i];
        if (curr === prev + 1) {
          curBlock.push(curr);
        } else {
          blocks.push(curBlock);
          for (let g = prev + 1; g < curr; g++) {
            gapPeriods.push(g as NumericPeriodId);
          }
          curBlock = [curr];
        }
      }
      blocks.push(curBlock);

      const isClosedBlock = blocks.length <= 1 && gapPeriods.length === 0;
      totalGaps += gapPeriods.length;

      if (reqClosed && !isClosedBlock) {
        dSlots.forEach((s) => errorSlotKeysSet.add(`${s.turma}|${s.dia}|${s.periodoId}`));
      }

      dayBlocks.push({
        dia: d.id,
        periods: uniquePeriods,
        blocks,
        gapPeriods,
        turmas: Array.from(new Set(dSlots.map((s) => s.turma))),
        isClosedBlock,
      });
    }

    const daysUsed = dayBlocks.length;
    const minDaysPossible = myAulas.length > 0 ? Math.max(1, Math.ceil(myAulas.length / 7)) : 0;
    const clashesCount = clashesByProf.get(t.id) || 0;

    let status: RealtimeTecnicoTeacherStatus['status'] = 'OK';
    let summary = '';

    if (clashesCount > 0) {
      status = 'ERROR_CLASH';
      summary = `${clashesCount} choque(s) de horário detectado(s)`;
    } else if (shiftViolationsCount > 0) {
      status = 'ERROR_SHIFT';
      summary = `${shiftViolationsCount} aula(s) fora do turno fixo ${t.shift}`;
    } else if (fixedShift) {
      status = 'EXEMPT_FIXED_SHIFT';
      summary = `Turno fixo ${t.shift} (isento de bloco fechado · 0 choques)`;
    } else if (totalGaps > 0 || dayBlocks.some((db) => !db.isClosedBlock)) {
      status = 'ERROR_GAP';
      closedBlockErrorsCount++;
      const badDays = dayBlocks
        .filter((db) => !db.isClosedBlock)
        .map(
          (db) =>
            `${DAYS.find((x) => x.id === db.dia)?.short}: janela(s) em ${db.gapPeriods.map((p) => `${p}ª`).join(', ')}`
        );
      summary = `Bloco quebrado (${badDays.join(' · ')})`;
    } else if (daysUsed > minDaysPossible) {
      status = 'WARNING_EXTRA_DAYS';
      extraDaysWarningsCount++;
      summary = `Blocos fechados OK, mas em ${daysUsed}d (mínimo ideal: ${minDaysPossible}d)`;
    } else {
      status = 'OK';
      summary =
        dayBlocks.length > 0
          ? `Bloco fechado OK (${dayBlocks
              .map(
                (db) =>
                  `${DAYS.find((x) => x.id === db.dia)?.short} ${db.periods[0]}ª–${db.periods[db.periods.length - 1]}ª`
              )
              .join(' · ')})`
          : 'Sem aulas alocadas';
    }

    tecnicoTeachers.push({
      professor: t.id,
      shift: t.shift,
      hasFixedShift: fixedShift,
      requiresClosedBlocks: reqClosed,
      totalAulas: myAulas.length,
      daysUsed,
      minDaysPossible,
      totalGaps,
      clashesCount,
      shiftViolationsCount,
      dayBlocks,
      status,
      summary,
    });
  }

  // 3. Verificar primeiras aulas do dia nas turmas técnicas
  const tecTurmasSet = new Set(turmas.filter((t) => isTecnicoTurma(t.id, allocations)).map((t) => t.id));
  const firstPeriodViolations: string[] = [];
  for (const s of slots) {
    if (
      (s.kind !== 'AULA' && s.kind !== 'ELETIVA') ||
      !tecTurmasSet.has(s.turma) ||
      !isTecnicoFirstPeriodDiscipline(s.disciplina, s.area) ||
      typeof s.periodoId !== 'number'
    ) {
      continue;
    }
    const tCfg = turmaMap.get(s.turma);
    const idx = tCfg ? tCfg.allowedPeriods.indexOf(s.periodoId as NumericPeriodId) : -1;
    let inPrefix = idx === 0;
    if (tCfg && idx > 0) {
      inPrefix = true;
      for (let k = 0; k < idx; k++) {
        const prevP = tCfg.allowedPeriods[k];
        const prevIsPrio = slots.some(
          (o) =>
            o !== s &&
            (o.kind === 'AULA' || o.kind === 'ELETIVA') &&
            o.turma === s.turma &&
            o.dia === s.dia &&
            o.periodoId === prevP &&
            isTecnicoFirstPeriodDiscipline(o.disciplina, o.area)
        );
        if (!prevIsPrio) {
          inPrefix = false;
          break;
        }
      }
    }
    if (!inPrefix) {
      const dayShort = DAYS.find((d) => d.id === s.dia)?.short || s.dia;
      firstPeriodViolations.push(`${s.turma} (${dayShort} ${s.periodoId}ª: ${s.disciplina})`);
      errorSlotKeysSet.add(`${s.turma}|${s.dia}|${s.periodoId}`);
    }
  }

  const tecnicoClashesCount = clashes.filter((c) => c.isTecnicoInvolved).length;
  const elapsedMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

  return {
    valid:
      clashes.length === 0 &&
      closedBlockErrorsCount === 0 &&
      firstPeriodViolations.length === 0,
    checkedAtMs: Date.now(),
    elapsedMs: Number(elapsedMs.toFixed(2)),
    clashes,
    tecnicoClashesCount,
    allTeacherClashesCount,
    allTurmaClashesCount,
    allRoomClashesCount,
    closedBlockErrorsCount,
    extraDaysWarningsCount,
    firstPeriodViolationsCount: firstPeriodViolations.length,
    firstPeriodViolations,
    tecnicoTeachers,
    errorSlotKeys: Array.from(errorSlotKeysSet),
  };
}

export function simulateSwapRealtime(params: {
  slots: ScheduledSlot[];
  originSlot: ScheduledSlot;
  targetDia: DayId;
  targetPeriod: NumericPeriodId;
  targetSlot?: ScheduledSlot;
  teachers: TeacherConfig[];
  turmas: TurmaConfig[];
  allocations: AllocationRequirement[];
  salas: SalaAmbienteConfig[];
  regrasSalas: RegraSalaDisciplina[];
  useSalasAmbientes?: boolean;
  tecnicoRoomMode: TecnicoRoomMode;
  tecnicoRoomId?: string;
  tecnicoRoomId2?: string;
}): RealtimeSwapSimulation {
  const {
    slots,
    originSlot,
    targetDia,
    targetPeriod,
    targetSlot,
    teachers,
    turmas,
    allocations,
    salas,
    regrasSalas,
    useSalasAmbientes = true,
    tecnicoRoomMode,
    tecnicoRoomId,
    tecnicoRoomId2,
  } = params;

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const originDia = originSlot.dia;
  const originPeriod = originSlot.periodoId as NumericPeriodId;
  let adjustedIntervaloDirigido = false;

  if (originSlot.locked || targetSlot?.locked) {
    return {
      ok: false,
      severity: 'blocked',
      reason: 'Aula travada — destrave o cadeado para mover ou trocar.',
      createsClash: false,
      breaksTecnicoClosedBlock: false,
      breaksTecnicoFirstPeriod: false,
      breaksLunch: false,
      breaksRoom: false,
      breaksShift: false,
      adjustedIntervaloDirigido: false,
    };
  }

  const checkMove = (
    moving: ScheduledSlot,
    destDia: DayId,
    destP: NumericPeriodId,
    ignored?: ScheduledSlot
  ): { ok: boolean; reason: string; kind?: 'shift' | 'clash' | 'lunch' } => {
    const prof = teacherMap.get(moving.professor);
    if (!prof) return { ok: true, reason: '' };
    if (!SHIFT_DEFINITIONS[prof.shift].periods.includes(destP)) {
      return {
        ok: false,
        kind: 'shift',
        reason: `${moving.professor} (${prof.shift}) não atende na ${destP}ª aula.`,
      };
    }
    const clash = slots.find(
      (s) =>
        s !== moving &&
        s !== ignored &&
        s.kind !== 'ALMOCO' &&
        s.professor === moving.professor &&
        s.dia === destDia &&
        s.periodoId === destP
    );
    if (clash) {
      const dayShort = DAYS.find((d) => d.id === destDia)?.short || destDia;
      return {
        ok: false,
        kind: 'clash',
        reason: `Choque: ${moving.professor} já está em ${clash.turma === 'INSTITUCIONAL' ? clash.disciplina : clash.turma} (${dayShort} ${destP}ª).`,
      };
    }
    const daySlotsFiltered = slots.filter(
      (s) =>
        s.professor === moving.professor &&
        s.dia === destDia &&
        s.kind !== 'ALMOCO' &&
        s !== moving &&
        s !== ignored
    );
    const dayOcc = new Set<PeriodId>(daySlotsFiltered.map((s) => s.periodoId));
    const dayKinds = new Map<PeriodId, SlotKind>();
    daySlotsFiltered.forEach((s) => dayKinds.set(s.periodoId, s.kind));
    dayOcc.add(destP);
    dayKinds.set(destP, moving.kind);
    const lunchRes = computeTeacherDayLunchBreak(prof, dayOcc, dayKinds);
    if (!lunchRes.ok) {
      const intSlot = slots.find(
        (s) => s.professor === moving.professor && s.dia === destDia && s.kind === 'INTERVALO_DIRIGIDO'
      );
      if (intSlot) {
        const wo = new Set(dayOcc);
        wo.delete(intSlot.periodoId);
        const woK = new Map(dayKinds);
        woK.delete(intSlot.periodoId);
        if (computeTeacherDayLunchBreak(prof, wo, woK).ok) {
          adjustedIntervaloDirigido = true;
          return { ok: true, reason: '' };
        }
      }
      return {
        ok: false,
        kind: 'lunch',
        reason: `${moving.professor} ficaria sem 60m de almoço/jantar na ${DAYS.find((d) => d.id === destDia)?.short}.`,
      };
    }
    return { ok: true, reason: '' };
  };

  const c1 = checkMove(originSlot, targetDia, targetPeriod, targetSlot);
  if (!c1.ok) {
    return {
      ok: false,
      severity: 'blocked',
      reason: c1.reason,
      createsClash: c1.kind === 'clash',
      breaksTecnicoClosedBlock: false,
      breaksTecnicoFirstPeriod: false,
      breaksLunch: c1.kind === 'lunch',
      breaksRoom: false,
      breaksShift: c1.kind === 'shift',
      adjustedIntervaloDirigido,
    };
  }
  if (targetSlot) {
    const c2 = checkMove(targetSlot, originDia, originPeriod, originSlot);
    if (!c2.ok) {
      return {
        ok: false,
        severity: 'blocked',
        reason: c2.reason,
        createsClash: c2.kind === 'clash',
        breaksTecnicoClosedBlock: false,
        breaksTecnicoFirstPeriod: false,
        breaksLunch: c2.kind === 'lunch',
        breaksRoom: false,
        breaksShift: c2.kind === 'shift',
        adjustedIntervaloDirigido,
      };
    }
  }

  const previewSlots = slots.map((s) => {
    if (s === originSlot) return { ...s, dia: targetDia, periodoId: targetPeriod };
    if (targetSlot && s === targetSlot) return { ...s, dia: originDia, periodoId: originPeriod };
    return s;
  });

  // Validar salas ambientes nos 2 horários tocados
  const activeSalas = useSalasAmbientes ? normalizeSalasConfig(salas) : [];
  const resolvedTecRoomIds = resolveTecnicoRoomIds(activeSalas, {
    tecnicoRoomMode,
    tecnicoRoomId,
    tecnicoRoomId2,
  });
  const activeTodasRules = normalizeRegrasSalasConfig(regrasSalas, activeSalas).filter((r) => r.modo === 'TODAS');
  const periodFitsRooms = (checkDia: DayId, checkP: NumericPeriodId): boolean => {
    if (activeSalas.length === 0) return true;
    const pSlots = previewSlots.filter((s) => s.kind === 'AULA' && s.dia === checkDia && s.periodoId === checkP);
    const items = pSlots.map((s, idx) => {
      const tRule = activeTodasRules.find((r) => lessonMatchesSalaRegra(r, s.disciplina));
      let allowedIds: Set<string> | undefined = tRule ? new Set(tRule.salaIds) : undefined;
      if (resolvedTecRoomIds.length > 0 && s.isTecnico) allowedIds = new Set(resolvedTecRoomIds);
      return {
        key: `${idx}`,
        disciplina: s.disciplina,
        area: s.area || 'OUTRAS',
        professor: s.professor,
        allowedRoomIds: allowedIds,
      };
    });
    return matchPeriodSlotsToRooms(items, activeSalas) !== null;
  };

  if (!periodFitsRooms(targetDia, targetPeriod) || !periodFitsRooms(originDia, originPeriod)) {
    return {
      ok: false,
      severity: 'blocked',
      reason: 'Conflito de Sala Ambiente (sala exclusiva ou capacidade esgotada).',
      createsClash: false,
      breaksTecnicoClosedBlock: false,
      breaksTecnicoFirstPeriod: false,
      breaksLunch: false,
      breaksRoom: true,
      breaksShift: false,
      adjustedIntervaloDirigido,
    };
  }

  // Validação em tempo real de choques do técnico, blocos fechados e primeiras aulas
  const beforeReport = validateTecnicoRealtime(slots, teachers, turmas, allocations);
  const afterReport = validateTecnicoRealtime(previewSlots, teachers, turmas, allocations);

  const createsClash = afterReport.allTeacherClashesCount > beforeReport.allTeacherClashesCount ||
    afterReport.allTurmaClashesCount > beforeReport.allTurmaClashesCount;
  const breaksTecnicoClosedBlock = afterReport.closedBlockErrorsCount > beforeReport.closedBlockErrorsCount;
  const breaksTecnicoFirstPeriod = afterReport.firstPeriodViolationsCount > beforeReport.firstPeriodViolationsCount;

  if (createsClash) {
    return {
      ok: false,
      severity: 'blocked',
      reason: afterReport.clashes[0]?.message || 'Esta troca cria choque de horário.',
      createsClash: true,
      breaksTecnicoClosedBlock,
      breaksTecnicoFirstPeriod,
      breaksLunch: false,
      breaksRoom: false,
      breaksShift: false,
      adjustedIntervaloDirigido,
    };
  }

  if (breaksTecnicoClosedBlock) {
    const brokenProf = afterReport.tecnicoTeachers.find((t) => t.status === 'ERROR_GAP');
    return {
      ok: false,
      severity: 'warning',
      reason: brokenProf
        ? `Quebra bloco fechado de ${brokenProf.professor}: ${brokenProf.summary}`
        : 'Quebra bloco fechado de professor técnico sem turno fixo.',
      createsClash: false,
      breaksTecnicoClosedBlock: true,
      breaksTecnicoFirstPeriod,
      breaksLunch: false,
      breaksRoom: false,
      breaksShift: false,
      adjustedIntervaloDirigido,
    };
  }

  if (breaksTecnicoFirstPeriod) {
    return {
      ok: false,
      severity: 'warning',
      reason: `Move aula prioritária do Técnico (PV/Eletiva/OE Mat/OE Port) para fora das primeiras aulas do dia.`,
      createsClash: false,
      breaksTecnicoClosedBlock: false,
      breaksTecnicoFirstPeriod: true,
      breaksLunch: false,
      breaksRoom: false,
      breaksShift: false,
      adjustedIntervaloDirigido,
    };
  }

  return {
    ok: true,
    severity: 'ok',
    reason: 'Troca válida (0 choques, blocos fechados preservados).',
    createsClash: false,
    breaksTecnicoClosedBlock: false,
    breaksTecnicoFirstPeriod: false,
    breaksLunch: false,
    breaksRoom: false,
    breaksShift: false,
    adjustedIntervaloDirigido,
  };
}

export function autoBalanceOverflowTeachers(
  teachers: TeacherConfig[],
  allocations: AllocationRequirement[]
): {
  teachers: TeacherConfig[];
  allocations: AllocationRequirement[];
  transfers: string[];
} {
  let nextAllocs = allocations.map((a) => ({ ...a }));
  let nextTeachers = teachers.map((t) => ({ ...t }));
  const transfers: string[] = [];

  const pickBestReceiver = (
    ov: TeacherConfig,
    targetShift: 'T1' | 'T2',
    candAlloc: AllocationRequirement
  ): TeacherConfig | undefined => {
    const discUpper = candAlloc.disciplina.trim().toUpperCase();
    const eligible = nextTeachers.filter(
      (r) =>
        r.id !== ov.id &&
        r.shift === targetShift &&
        getAtpcaGroupForArea(r.area) === getAtpcaGroupForArea(ov.area) &&
        r.totalAulas + candAlloc.aulas <= 32 &&
        (targetShift === 'T1' ? r.emAulas <= 10 : r.efafAulas <= 10)
    );
    if (eligible.length === 0) return undefined;
    eligible.sort((a, b) => {
      const aSameDisc = nextAllocs.some(
        (x) => x.professor === a.id && x.disciplina.trim().toUpperCase() === discUpper
      )
        ? 1
        : 0;
      const bSameDisc = nextAllocs.some(
        (x) => x.professor === b.id && x.disciplina.trim().toUpperCase() === discUpper
      )
        ? 1
        : 0;
      if (bSameDisc !== aSameDisc) return bSameDisc - aSameDisc;
      const aSameArea = a.area === ov.area ? 1 : 0;
      const bSameArea = b.area === ov.area ? 1 : 0;
      if (bSameArea !== aSameArea) return bSameArea - aSameArea;
      return a.totalAulas - b.totalAulas;
    });
    return eligible[0];
  };

  for (let pass = 0; pass < 6; pass++) {
    let movedAny = false;
    for (const ov of nextTeachers) {
      if (ov.shift === 'TECNICO' || ov.shift === 'T3') continue;
      if (ov.shift === 'T2' && ov.efafAulas > 10) {
        const candAlloc =
          nextAllocs.find(
            (a) => a.professor === ov.id && !a.isEletiva && /^[6789]/.test(a.turma) && a.aulas <= 2
          ) ||
          nextAllocs.find(
            (a) => a.professor === ov.id && !a.isEletiva && /^[6789]/.test(a.turma) && a.aulas <= 4
          );
        const receiver = candAlloc ? pickBestReceiver(ov, 'T1', candAlloc) : undefined;
        if (candAlloc && receiver) {
          candAlloc.professor = receiver.id;
          ov.efafAulas -= candAlloc.aulas;
          ov.totalAulas -= candAlloc.aulas;
          receiver.efafAulas += candAlloc.aulas;
          receiver.totalAulas += candAlloc.aulas;
          if (ov.efafAulas <= 10) ov.shiftIncompatibilityWarning = undefined;
          transfers.push(`${candAlloc.turma} (${candAlloc.disciplina}, ${candAlloc.aulas}a): ${ov.id} → ${receiver.id}`);
          movedAny = true;
        }
      } else if (ov.shift === 'T1' && ov.emAulas > 10) {
        const candAlloc =
          nextAllocs.find(
            (a) => a.professor === ov.id && !a.isEletiva && !/^[6789]/.test(a.turma) && a.aulas <= 2
          ) ||
          nextAllocs.find(
            (a) => a.professor === ov.id && !a.isEletiva && !/^[6789]/.test(a.turma) && a.aulas <= 4
          );
        const receiver = candAlloc ? pickBestReceiver(ov, 'T2', candAlloc) : undefined;
        if (candAlloc && receiver) {
          candAlloc.professor = receiver.id;
          ov.emAulas -= candAlloc.aulas;
          ov.totalAulas -= candAlloc.aulas;
          receiver.emAulas += candAlloc.aulas;
          receiver.totalAulas += candAlloc.aulas;
          if (ov.emAulas <= 10) ov.shiftIncompatibilityWarning = undefined;
          transfers.push(`${candAlloc.turma} (${candAlloc.disciplina}, ${candAlloc.aulas}a): ${ov.id} → ${receiver.id}`);
          movedAny = true;
        }
      }
    }
    if (!movedAny) break;
  }

  return { teachers: nextTeachers, allocations: nextAllocs, transfers };
}

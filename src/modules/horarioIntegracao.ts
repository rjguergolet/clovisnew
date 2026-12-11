import {
  DAYS,
  DEFAULT_SALAS_AMBIENTES,
  DayId,
  GeneratedTimetable,
  KnowledgeAreaId,
  NUMERIC_PERIODS,
  PeriodId,
  SHIFT_DEFINITIONS,
  SalaAmbienteConfig,
  ScheduledSlot,
  TeacherConfig,
  TurmaConfig,
  WorkShiftId,
} from './timetableGenerator';
import {
  matchUsuarioProfessor,
  normalizeTeacherName,
  sortTurmasPEI,
} from '../utils';

export type TeacherNameMap = Record<string, string>;

export interface IntegracaoEditorMeta {
  nome: string;
  email: string;
  cargo: string;
}

export interface UsuarioRecordInput {
  id?: string;
  nome?: string;
  email?: string;
  cargo?: string;
  nivel?: string;
  professorVinculado?: string;
}

export interface CadastroProfessorPei {
  nome: string;
  disciplina: string;
  area: string;
  tipo: string;
  turno: string;
  saldoAulas: number;
}

export interface PeiHorarioSlotPayload {
  id: string;
  dia: DayId;
  periodoId: PeriodId;
  turma: string;
  professor: string;
  disciplina: string;
  sala: string;
  observacao: string;
  contarSaldo: boolean;
  atualizadoEm: string;
  criadoEm: string;
  editadoEm: string;
  editadoPorNome: string;
  editadoPorEmail: string;
  editadoPorCargo: string;
}

export interface UsuarioDeleteSuggestion {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  professorVinculado: string;
  motivo: string;
}

export interface UsuarioCreateSuggestion {
  codigoPlanilha: string;
  professorNome: string;
  disciplina: string;
  area: string;
  turno: string;
  shift: WorkShiftId;
  isPaac: boolean;
  isTecnico: boolean;
  totalAulas: number;
  cargoSugerido: 'PROFESSOR_PAAC' | 'PROFESSOR';
  emailSugerido: string;
  motivo: string;
}

export interface UsuarioMatchInfo {
  id: string;
  nome: string;
  email: string;
  cargoAtual: string;
  cargoSugerido: 'PROFESSOR_PAAC' | 'PROFESSOR' | string;
  professorVinculadoAtual: string;
  professorNomeNovo: string;
  origemMatch: string;
  precisaAtualizarCargo: boolean;
  precisaAtualizarVinculo: boolean;
  isGestaoComAula: boolean;
}

export interface GestaoAccountInfo {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  professorVinculado: string;
  temAulaNaGradeNova: boolean;
}

export interface HorarioIntegracaoBundle {
  slots: PeiHorarioSlotPayload[];
  cadastroProfessores: CadastroProfessorPei[];
  cadastrosBase: {
    turmas: string[];
    professores: string[];
    salas: string[];
    salasAmbientesConfig?: SalaAmbienteConfig[];
    atualizadoEm: string;
  };
  indisponibilidadeMatriz: Record<string, Record<string, { ausente: boolean; motivo: string }>>;
  summary: {
    totalSlots: number;
    regularAulasSlots: number;
    eletivaSlots: number;
    formacaoSlots: number;
    mealAndTutoriaSlots: number;
    totalTurmas: number;
    totalProfessores: number;
    totalSalas: number;
    indisponibilidadeSlotsBloqueados: number;
    turmasList: string[];
    existingGradeCount: number;
    existingCacheCount: number;
  };
  usuariosDiff: {
    toDelete: UsuarioDeleteSuggestion[];
    toCreate: UsuarioCreateSuggestion[];
    matched: UsuarioMatchInfo[];
    gestaoAccounts: GestaoAccountInfo[];
    unmappedTeachersCount: number;
  };
}

const ADMIN_PROTECTED_ROLES = new Set([
  'DIRETOR',
  'VICE_DIRETOR',
  'VICE-DIRETOR',
  'CGPG',
  'CGPCG',
  'SENIOR_GOE',
  'SECRETARIA',
  'ADMIN',
]);

export function areaToPeiLabel(area: KnowledgeAreaId): string {
  switch (area) {
    case 'LGG':
      return 'Linguagens (LGG)';
    case 'MAT':
      return 'Exatas (EXA)';
    case 'CN':
      return 'Ciências da Natureza (NAT)';
    case 'CH':
      return 'Humanas (HUM)';
    case 'TEC':
    case 'OUTRAS':
    default:
      return 'Gestão/Outros (OUT)';
  }
}

export function shiftToPeiTurno(shift: WorkShiftId): 'PEI_MANHA' | 'PEI_TARDE' | 'INTEGRAL' {
  if (shift === 'T1') return 'PEI_MANHA';
  if (shift === 'T2') return 'PEI_TARDE';
  return 'INTEGRAL';
}

export function getBlockedPeriodsForShift(shift: WorkShiftId): number[] {
  if (shift === 'T1') return [10, 11, 12, 13, 14];
  if (shift === 'T2') return [1, 2, 3, 4, 5];
  if (shift === 'T3') return [1, 2, 12, 13, 14];
  return [];
}

function slugifyEmailLocal(name: string): string {
  const ascii = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return ascii || 'docente.clovis';
}

function looksLikeGenericPlanilhaCode(raw: string): boolean {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return true;
  if (/\b\d{2}\b/.test(s)) return true; // ex: LETRAS 01 P, MAT 02, TEC 01, FIS/BIO 01
  if (s.includes('/')) return true;
  return false;
}

export function buildDefaultTeacherNameMap(
  teachers: TeacherConfig[],
  existingUsers: UsuarioRecordInput[] = [],
  existingCadProfs: Array<{ nome?: string }> = []
): TeacherNameMap {
  const map: TeacherNameMap = {};
  const knownNames = new Map<string, string>();

  existingCadProfs.forEach((p) => {
    const nome = String(p?.nome || '').trim();
    const key = normalizeTeacherName(nome);
    if (nome && key && !knownNames.has(key)) {
      knownNames.set(key, nome.toUpperCase());
    }
  });

  existingUsers.forEach((u) => {
    const vinc = String(u?.professorVinculado || '').trim();
    const keyV = normalizeTeacherName(vinc);
    if (vinc && vinc !== '__SEM_VINCULO__' && keyV && !knownNames.has(keyV)) {
      knownNames.set(keyV, vinc.toUpperCase());
    }
  });

  teachers.forEach((t) => {
    const normId = normalizeTeacherName(t.id);
    if (normId && knownNames.has(normId)) {
      map[t.id] = knownNames.get(normId)!;
    }
  });

  return map;
}

function inferBestDisciplinaForTeacher(
  teacherId: string,
  slots: ScheduledSlot[],
  fallbackArea: KnowledgeAreaId
): string {
  const counts = new Map<string, number>();
  for (const s of slots) {
    if (s.professor !== teacherId) continue;
    if (s.kind !== 'AULA') continue;
    const d = String(s.disciplina || '').trim().toUpperCase();
    if (!d) continue;
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  let best = '';
  let bestCount = -1;
  counts.forEach((cnt, disc) => {
    if (cnt > bestCount) {
      bestCount = cnt;
      best = disc;
    }
  });
  if (best) return best;

  const hasEletiva = slots.some((s) => s.professor === teacherId && s.kind === 'ELETIVA');
  if (hasEletiva) return 'ELETIVAS';
  if (fallbackArea === 'LGG') return 'PORTUGUÊS';
  if (fallbackArea === 'MAT') return 'MATEMÁTICA';
  if (fallbackArea === 'CN') return 'CIÊNCIAS';
  if (fallbackArea === 'CH') return 'HISTÓRIA';
  if (fallbackArea === 'TEC') return 'TECNOLOGIA';
  return 'GERAL';
}

function inferSalaMapByTurma(existingSlots: any[] = []): Map<string, string> {
  const freqByTurma = new Map<string, Map<string, number>>();
  for (const item of existingSlots) {
    const turma = String(item?.turma || '').trim().toUpperCase();
    const sala = String(item?.sala || '').trim();
    if (!turma || turma === '-' || turma === 'FORMAÇÃO' || turma === 'FORMACAO') continue;
    if (!sala || sala === '-' || sala === '?') continue;
    if (!freqByTurma.has(turma)) freqByTurma.set(turma, new Map());
    const m = freqByTurma.get(turma)!;
    m.set(sala, (m.get(sala) || 0) + 1);
  }

  const out = new Map<string, string>();
  freqByTurma.forEach((m, turma) => {
    let bestSala = '-';
    let bestCount = -1;
    m.forEach((cnt, sala) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestSala = sala;
      }
    });
    if (bestSala !== '-') out.set(turma, bestSala);
  });
  return out;
}

export function buildHorariosPeiIntegrationPayload(params: {
  timetable: GeneratedTimetable;
  teachers: TeacherConfig[];
  turmas: TurmaConfig[];
  salasAmbientes?: SalaAmbienteConfig[];
  teacherNameMap?: TeacherNameMap;
  existingUsers?: UsuarioRecordInput[];
  existingCadProfs?: any[];
  existingCadBase?: { salas?: string[]; turmas?: string[]; professores?: string[] } | null;
  existingGradeSlots?: any[];
  existingGradeCount?: number;
  existingCacheCount?: number;
  editor?: IntegracaoEditorMeta;
  nowIso?: string;
}): HorarioIntegracaoBundle {
  const {
    timetable,
    teachers,
    turmas,
    salasAmbientes,
    teacherNameMap = {},
    existingUsers = [],
    existingCadProfs = [],
    existingCadBase = null,
    existingGradeSlots = [],
    existingGradeCount = 0,
    existingCacheCount = 0,
    editor = { nome: 'DIREÇÃO ESCOLAR', email: '', cargo: 'DIRETOR' },
    nowIso = new Date().toISOString(),
  } = params;

  const resolveProfName = (rawId: string): string => {
    const mapped = String(teacherNameMap[rawId] || '').trim();
    return (mapped || rawId).toUpperCase();
  };

  const salaByTurma = inferSalaMapByTurma(existingGradeSlots);

  // 1. Converter slots do gerador para o formato exato de Horários PEI / clovis_horarios_cache
  const peiSlots: PeiHorarioSlotPayload[] = [];
  let regularAulasSlots = 0;
  let eletivaSlots = 0;
  let formacaoSlots = 0;
  let mealAndTutoriaSlots = 0;

  // Ordenar de forma estável para saída limpa
  const sortedSlots = [...(timetable?.slots || [])].sort((a, b) => {
    const dCmp = a.dia.localeCompare(b.dia);
    if (dCmp !== 0) return dCmp;
    const pA = typeof a.periodoId === 'number' ? a.periodoId : a.periodoId === 'almoco' ? 5.5 : 12.5;
    const pB = typeof b.periodoId === 'number' ? b.periodoId : b.periodoId === 'almoco' ? 5.5 : 12.5;
    if (pA !== pB) return pA - pB;
    return a.professor.localeCompare(b.professor) || a.turma.localeCompare(b.turma);
  });

  sortedSlots.forEach((slot, idx) => {
    const finalProf = resolveProfName(slot.professor);
    let turma = slot.turma;
    let disciplina = String(slot.disciplina || '').trim().toUpperCase();
    let contarSaldo = true;
    let sala = '-';

    if (slot.kind === 'AULA') {
      regularAulasSlots += 1;
      const assignedSala = String(slot.sala || '').trim();
      sala = assignedSala && assignedSala !== '-' ? assignedSala : (salaByTurma.get(turma.toUpperCase()) || '-');
    } else if (slot.kind === 'ELETIVA') {
      eletivaSlots += 1;
      disciplina = 'ELETIVAS';
      if (turma.startsWith('ELETIVA_EM_EXTRA') || turma === 'INSTITUCIONAL') {
        turma = '-';
      } else {
        sala = salaByTurma.get(turma.toUpperCase()) || '-';
      }
      contarSaldo = true;
    } else if (slot.kind === 'ATPCG') {
      formacaoSlots += 1;
      turma = 'FORMAÇÃO';
      disciplina = 'ATPCG';
      contarSaldo = false;
    } else if (slot.kind === 'ATPCA') {
      formacaoSlots += 1;
      turma = 'FORMAÇÃO';
      disciplina = 'ATPCA';
      contarSaldo = false;
    } else if (slot.kind === 'ALINHAMENTO') {
      formacaoSlots += 1;
      turma = 'FORMAÇÃO';
      disciplina = 'ALINHAMENTO GERAL';
      contarSaldo = false;
    } else if (slot.kind === 'TUTORIA') {
      mealAndTutoriaSlots += 1;
      turma = '-';
      disciplina = 'TUTORIA';
      contarSaldo = false;
    } else if (slot.kind === 'INTERVALO_DIRIGIDO') {
      mealAndTutoriaSlots += 1;
      turma = '-';
      disciplina = 'INTERVALO DIRIGIDO';
      contarSaldo = false;
    } else if (slot.kind === 'ALMOCO') {
      mealAndTutoriaSlots += 1;
      turma = '-';
      disciplina = disciplina.includes('JANTAR') ? 'JANTAR' : 'ALMOÇO';
      contarSaldo = false;
    }

    peiSlots.push({
      id: `pei-int-${idx + 1}`,
      dia: slot.dia,
      periodoId: slot.periodoId,
      turma,
      professor: finalProf,
      disciplina,
      sala,
      observacao: '',
      contarSaldo,
      atualizadoEm: nowIso,
      criadoEm: nowIso,
      editadoEm: nowIso,
      editadoPorNome: editor.nome || 'DIREÇÃO ESCOLAR',
      editadoPorEmail: editor.email || '',
      editadoPorCargo: editor.cargo || 'DIRETOR',
    });
  });

  // 2. Construir cadastro_professores + detectar metadados consolidados por professor final
  const existingProfByNorm = new Map<string, any>();
  (existingCadProfs || []).forEach((p) => {
    const k = normalizeTeacherName(p?.nome);
    if (k) existingProfByNorm.set(k, p);
  });

  interface ConsolidatedTeacherInfo {
    codigoPlanilha: string;
    finalName: string;
    normName: string;
    disciplina: string;
    areaPei: string;
    turnoPei: string;
    shift: WorkShiftId;
    mixedShift: boolean;
    isPaac: boolean;
    isTecnico: boolean;
    totalAulas: number;
    tipo: string;
    saldoAulas: number;
  }

  const consolidatedMap = new Map<string, ConsolidatedTeacherInfo>();
  for (const t of teachers) {
    const finalName = resolveProfName(t.id);
    const normName = normalizeTeacherName(finalName);
    const existingP = existingProfByNorm.get(normName);
    const disciplina = inferBestDisciplinaForTeacher(t.id, timetable.slots, t.area);
    const areaPei = areaToPeiLabel(t.area);
    const turnoPei = shiftToPeiTurno(t.shift);

    const prev = consolidatedMap.get(normName);
    if (prev) {
      prev.totalAulas += t.totalAulas;
      prev.isPaac = prev.isPaac || t.isPaac;
      prev.isTecnico = prev.isTecnico && t.isTecnico;
      if (prev.shift !== t.shift) {
        prev.turnoPei = 'INTEGRAL';
        prev.mixedShift = true;
      }
      prev.codigoPlanilha = `${prev.codigoPlanilha}, ${t.id}`;
    } else {
      consolidatedMap.set(normName, {
        codigoPlanilha: t.id,
        finalName,
        normName,
        disciplina,
        areaPei,
        turnoPei,
        shift: t.shift,
        mixedShift: false,
        isPaac: t.isPaac,
        isTecnico: t.isTecnico,
        totalAulas: t.totalAulas,
        tipo: existingP?.tipo || 'EFETIVO',
        saldoAulas: Number(existingP?.saldoAulas ?? 0),
      });
    }
  }

  const consolidatedTeachers = Array.from(consolidatedMap.values()).sort((a, b) =>
    a.finalName.localeCompare(b.finalName, 'pt-BR')
  );

  const cadastroProfessores: CadastroProfessorPei[] = consolidatedTeachers.map((ct) => ({
    nome: ct.finalName,
    disciplina: ct.disciplina,
    area: ct.areaPei,
    tipo: ct.tipo,
    turno: ct.turnoPei,
    saldoAulas: ct.saldoAulas,
  }));

  // 3. Construir indisponibilidade_professores alinhada com os turnos fixos (T1, T2, T3)
  const indisponibilidadeMatriz: Record<string, Record<string, { ausente: boolean; motivo: string }>> = {};
  let indisponibilidadeSlotsBloqueados = 0;

  for (const ct of consolidatedTeachers) {
    const blockedPeriods = getBlockedPeriodsForShift(ct.shift);
    const profMap: Record<string, { ausente: boolean; motivo: string }> = {};
    if (blockedPeriods.length > 0 && !ct.mixedShift) {
      for (const d of DAYS) {
        for (const p of blockedPeriods) {
          // Nunca bloquear um período caso o professor tenha atividade excepcional na grade nesse slot
          const hasActivity = peiSlots.some(
            (s) => s.professor === ct.finalName && s.dia === d.id && s.periodoId === p
          );
          if (!hasActivity) {
            profMap[`${d.id}-${p}`] = {
              ausente: true,
              motivo: 'Janela / Fora de Expediente',
            };
            indisponibilidadeSlotsBloqueados += 1;
          }
        }
      }
    }
    if (Object.keys(profMap).length > 0) {
      indisponibilidadeMatriz[ct.finalName] = profMap;
    }
  }

  // 4. Construir cadastros_base preservando salas existentes e integrando todas as Salas Ambientes configuradas
  const turmasList = sortTurmasPEI(turmas.map((t) => t.id));
  const configuredSalasList =
    Array.isArray(salasAmbientes) && salasAmbientes.length > 0 ? salasAmbientes : DEFAULT_SALAS_AMBIENTES;
  const configuredSalasAtivasIds = configuredSalasList
    .filter((s) => s && s.id && s.ativa !== false)
    .map((s) => String(s.id).trim().toUpperCase());
  const salasExistentes = Array.isArray(existingCadBase?.salas)
    ? existingCadBase!.salas.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const salasDosSlots = peiSlots
    .map((s) => String(s.sala || '').trim())
    .filter((s) => s && s !== '-' && s !== '?');
  const salasDaGrade = Array.from(salaByTurma.values()).filter((s) => s && s !== '-');
  const salasMerged = Array.from(
    new Set([...configuredSalasAtivasIds, ...salasDosSlots, ...salasExistentes, ...salasDaGrade])
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const cadastrosBase = {
    turmas: turmasList,
    professores: cadastroProfessores.map((p) => p.nome),
    salas: salasMerged,
    salasAmbientesConfig: configuredSalasList,
    atualizadoEm: nowIso,
  };

  // 5. Calcular DIFF preciso de Contas de Usuários (Quem Deletar, Quem Criar, Quem Manter)
  const profMatchCandidates = consolidatedTeachers.map((ct) => ({
    nome: ct.finalName,
    disciplina: ct.disciplina,
    area: ct.areaPei,
  }));

  const matchedTeacherNorms = new Set<string>();
  const toDelete: UsuarioDeleteSuggestion[] = [];
  const matched: UsuarioMatchInfo[] = [];
  const gestaoAccounts: GestaoAccountInfo[] = [];

  for (const u of existingUsers) {
    const cargoRaw = String(u.nivel || u.cargo || 'PROFESSOR').toUpperCase().trim().replace(/-/g, '_');
    const isGestaoOuAdmin = ADMIN_PROTECTED_ROLES.has(cargoRaw) || cargoRaw.includes('DIRETOR');
    const uNome = String(u.nome || '').trim();
    const uEmail = String(u.email || '').trim();
    const uId = String(u.id || '');
    const uVinculo = String(u.professorVinculado || '').trim();

    // Tenta parear o usuário existente com algum professor da nova grade
    const matchRes = matchUsuarioProfessor(
      { ...u, cargo: isGestaoOuAdmin ? 'PROFESSOR' : cargoRaw, nivel: isGestaoOuAdmin ? 'PROFESSOR' : cargoRaw },
      profMatchCandidates
    );

    // matchUsuarioProfessor devolve `explicito` mesmo quando o professor antigo saiu da grade; validar se existe em consolidatedMap!
    const matchedNorm = matchRes ? normalizeTeacherName(matchRes.professorNome) : '';
    const matchedProf = matchedNorm ? consolidatedMap.get(matchedNorm) : undefined;

    if (isGestaoOuAdmin) {
      const temAulaNaGradeNova = Boolean(matchedProf);
      if (matchedProf) {
        matchedTeacherNorms.add(matchedProf.normName);
        matched.push({
          id: uId,
          nome: uNome,
          email: uEmail,
          cargoAtual: cargoRaw,
          cargoSugerido: cargoRaw,
          professorVinculadoAtual: uVinculo,
          professorNomeNovo: matchedProf.finalName,
          origemMatch: matchRes!.origem,
          precisaAtualizarCargo: false,
          precisaAtualizarVinculo: normalizeTeacherName(uVinculo) !== matchedProf.normName,
          isGestaoComAula: true,
        });
      }
      gestaoAccounts.push({
        id: uId,
        nome: uNome,
        email: uEmail,
        cargo: cargoRaw,
        professorVinculado: uVinculo,
        temAulaNaGradeNova,
      });
      continue;
    }

    if (matchedProf) {
      matchedTeacherNorms.add(matchedProf.normName);
      const cargoSugerido: 'PROFESSOR_PAAC' | 'PROFESSOR' = matchedProf.isPaac ? 'PROFESSOR_PAAC' : 'PROFESSOR';
      const cargoNormSemPaac = cargoRaw === 'PAAC' ? 'PROFESSOR_PAAC' : cargoRaw;
      const precisaAtualizarCargo = cargoNormSemPaac !== cargoSugerido;
      const precisaAtualizarVinculo = normalizeTeacherName(uVinculo) !== matchedProf.normName;

      matched.push({
        id: uId,
        nome: uNome,
        email: uEmail,
        cargoAtual: cargoRaw,
        cargoSugerido,
        professorVinculadoAtual: uVinculo,
        professorNomeNovo: matchedProf.finalName,
        origemMatch: matchRes!.origem,
        precisaAtualizarCargo,
        precisaAtualizarVinculo,
        isGestaoComAula: false,
      });
    } else {
      toDelete.push({
        id: uId,
        nome: uNome,
        email: uEmail,
        cargo: cargoRaw,
        professorVinculado: uVinculo || '—',
        motivo: uVinculo
          ? `Vínculo anterior "${uVinculo}" não possui aulas nem atribuições na nova grade.`
          : 'Conta docente sem correspondência ou atribuição na nova grade.',
      });
    }
  }

  const toCreate: UsuarioCreateSuggestion[] = [];
  let unmappedTeachersCount = 0;

  for (const ct of consolidatedTeachers) {
    if (looksLikeGenericPlanilhaCode(ct.finalName)) {
      unmappedTeachersCount += 1;
    }
    if (!matchedTeacherNorms.has(ct.normName)) {
      const cargoSugerido: 'PROFESSOR_PAAC' | 'PROFESSOR' = ct.isPaac ? 'PROFESSOR_PAAC' : 'PROFESSOR';
      const isGenericCode = ct.finalName === ct.codigoPlanilha && looksLikeGenericPlanilhaCode(ct.finalName);
      toCreate.push({
        codigoPlanilha: ct.codigoPlanilha,
        professorNome: ct.finalName,
        disciplina: ct.disciplina,
        area: ct.areaPei,
        turno: ct.turnoPei,
        shift: ct.shift,
        isPaac: ct.isPaac,
        isTecnico: ct.isTecnico,
        totalAulas: ct.totalAulas,
        cargoSugerido,
        emailSugerido: `${slugifyEmailLocal(ct.finalName)}@professor.educacao.sp.gov.br`,
        motivo: isGenericCode
          ? 'Código da planilha sem usuário correspondente (vincule ao nome real acima ou crie o novo acesso).'
          : 'Docente da nova grade sem conta cadastrada na coleção de Usuários.',
      });
    }
  }

  toDelete.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  toCreate.sort((a, b) => a.professorNome.localeCompare(b.professorNome, 'pt-BR'));
  matched.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return {
    slots: peiSlots,
    cadastroProfessores,
    cadastrosBase,
    indisponibilidadeMatriz,
    summary: {
      totalSlots: peiSlots.length,
      regularAulasSlots,
      eletivaSlots,
      formacaoSlots,
      mealAndTutoriaSlots,
      totalTurmas: turmasList.length,
      totalProfessores: cadastroProfessores.length,
      totalSalas: salasMerged.length,
      indisponibilidadeSlotsBloqueados,
      turmasList,
      existingGradeCount,
      existingCacheCount,
    },
    usuariosDiff: {
      toDelete,
      toCreate,
      matched,
      gestaoAccounts,
      unmappedTeachersCount,
    },
  };
}

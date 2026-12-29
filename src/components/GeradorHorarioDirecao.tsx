import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  Sparkles,
  RefreshCw,
  Download,
  FileSpreadsheet,
  Save,
  Calendar,
  Users,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  ShieldCheck,
  ArrowLeftRight,
  Lock,
  Unlock,
  Search,
  Clock,
  X,
  Database,
  UserPlus,
  UserMinus,
  RotateCcw,
  Copy,
  Check,
  Building2,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getAuthHeaders } from '../lib/auth';
import HorariosExportModal from './HorariosExportModal';
import { HorarioPeriodoExport, HorarioSlotExport } from '../modules/horariosPdf';
import {
  AREA_LABELS,
  ATPCA_GROUP_LABELS,
  AllocationRequirement,
  AtpcaGroupId,
  DAYS,
  DEFAULT_ATPCA_DAYS,
  DEFAULT_REGRAS_SALA_DISCIPLINA,
  DEFAULT_SALAS_AMBIENTES,
  DayId,
  EFAF_DEFAULT_PERIODS,
  EM_DEFAULT_PERIODS,
  GeneratedTimetable,
  KnowledgeAreaId,
  NUMERIC_PERIODS,
  NumericPeriodId,
  PERIODS_TIMELINE,
  ParsedAttribution,
  PeriodId,
  RealtimeSwapSimulation,
  RegraSalaDisciplina,
  RegraSalaModo,
  SHIFT_DEFINITIONS,
  SalaAmbienteConfig,
  SalaAmbienteTipo,
  ScheduledSlot,
  SlotKind,
  TeacherConfig,
  TecnicoRoomMode,
  TurmaConfig,
  WorkShiftId,
  assignSalasAmbientesToSlots,
  auditTimetable,
  autoBalanceOverflowTeachers,
  computeTeacherDayLunchBreak,
  generateTimetable,
  getAtpcaGroupForArea,
  getEffectiveTecnicoRoomMode,
  lessonMatchesSalaRegra,
  matchPeriodSlotsToRooms,
  normalizeRegrasSalasConfig,
  normalizeSalasConfig,
  parseAtribuicaoCsv,
  pickBestMealSlotForDay,
  recomputeDoubleFlags,
  resolveTecnicoRoomIds,
  simulateSwapRealtime,
  validateTecnicoRealtime,
} from '../modules/timetableGenerator';
import {
  HorarioIntegracaoBundle,
  TeacherNameMap,
  buildDefaultTeacherNameMap,
} from '../modules/horarioIntegracao';

type SubTab = 'turmas' | 'professores' | 'config' | 'auditoria' | 'integracao';

interface IntegrationPreviewResponse extends HorarioIntegracaoBundle {
  ok: boolean;
  dryRun?: boolean;
  existingUsersCatalog: Array<{
    id: string;
    nome: string;
    email: string;
    cargo: string;
    professorVinculado: string;
  }>;
  existingCadProfsCatalog: Array<{
    nome: string;
    disciplina: string;
    area: string;
    turno: string;
  }>;
  backupMeta: {
    exists: boolean;
    backupAt: string | null;
    backupBy: string | null;
    cacheCount: number;
  };
}

const ATTACHED_CSV_PATH = '/api/direcao/horario-gerador/planilha-proposta';

const AREA_CELL_STYLE: Record<KnowledgeAreaId, string> = {
  LGG: 'bg-amber-50/90 border-amber-200 text-amber-950',
  MAT: 'bg-rose-50/90 border-rose-200 text-rose-950',
  CN: 'bg-emerald-50/90 border-emerald-200 text-emerald-950',
  CH: 'bg-indigo-50/90 border-indigo-200 text-indigo-950',
  TEC: 'bg-sky-50/90 border-sky-200 text-sky-950',
  OUTRAS: 'bg-slate-50 border-slate-200 text-slate-900',
};

function getSlotStyle(slot: ScheduledSlot): string {
  if (slot.kind === 'ELETIVA') return 'bg-teal-50 border-teal-200 text-teal-950';
  if (slot.kind === 'ATPCG') return 'bg-slate-900 border-slate-800 text-white';
  if (slot.kind === 'ATPCA') return 'bg-slate-800 border-slate-700 text-white';
  if (slot.kind === 'ALINHAMENTO') return 'bg-violet-900 border-violet-800 text-white';
  if (slot.kind === 'TUTORIA') return 'bg-amber-100/80 border-amber-300 text-amber-950';
  if (slot.kind === 'INTERVALO_DIRIGIDO') return 'bg-cyan-100/80 border-cyan-300 text-cyan-950';
  if (slot.kind === 'ALMOCO') return 'bg-emerald-50 border-emerald-300 text-emerald-950';
  return AREA_CELL_STYLE[slot.area || 'OUTRAS'];
}

function showAppToast(msg: string, type: 'success' | 'warning' | 'error' | 'info' = 'info') {
  if (typeof (window as any).showToast === 'function') {
    (window as any).showToast(msg, type, 4000);
  }
}

export default function GeradorHorarioDirecao() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [subTab, setSubTab] = useState<SubTab>('turmas');
  const [sourceName, setSourceName] = useState<string>('');
  const [turmas, setTurmas] = useState<TurmaConfig[]>([]);
  const [teachers, setTeachers] = useState<TeacherConfig[]>([]);
  const [allocations, setAllocations] = useState<AllocationRequirement[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);

  // Solver rules
  const [preferDoubles, setPreferDoubles] = useState(true);
  const [avoidPureLpMatThuFri, setAvoidPureLpMatThuFri] = useState(true);
  const [clusterTecnicoDays, setClusterTecnicoDays] = useState(true);
  const [useSalasAmbientes, setUseSalasAmbientes] = useState(true);
  const [tecnicoRoomMode, setTecnicoRoomMode] = useState<TecnicoRoomMode>('LIVRE');
  const [tecnicoRoomId, setTecnicoRoomId] = useState('16 HUM');
  const [tecnicoRoomId2, setTecnicoRoomId2] = useState('14 ACESSA');
  const [atpcaDays, setAtpcaDays] = useState<Partial<Record<AtpcaGroupId, DayId>>>(DEFAULT_ATPCA_DAYS);
  const [salasAmbientes, setSalasAmbientes] = useState<SalaAmbienteConfig[]>(() =>
    DEFAULT_SALAS_AMBIENTES.map((s) => ({
      ...s,
      areasPreferenciais: [...s.areasPreferenciais],
      disciplinasPreferenciais: [...s.disciplinasPreferenciais],
    }))
  );
  const [selectedSalaId, setSelectedSalaId] = useState<string>(DEFAULT_SALAS_AMBIENTES[0].id);
  const [salaDiscDrafts, setSalaDiscDrafts] = useState<Record<string, string>>({});
  const [newSalaId, setNewSalaId] = useState('');
  const [newSalaNome, setNewSalaNome] = useState('');
  const [newSalaTipo, setNewSalaTipo] = useState<SalaAmbienteTipo>('TEMATICA');
  const [newSalaAreas, setNewSalaAreas] = useState<KnowledgeAreaId[]>(['OUTRAS']);
  const [newSalaDiscs, setNewSalaDiscs] = useState('');
  const [newSalaExclusiva, setNewSalaExclusiva] = useState(false);
  const [newSalaCap, setNewSalaCap] = useState(1);

  const [regrasSalas, setRegrasSalas] = useState<RegraSalaDisciplina[]>(() =>
    DEFAULT_REGRAS_SALA_DISCIPLINA.map((r) => ({
      ...r,
      disciplinas: [...r.disciplinas],
      salaIds: [...r.salaIds],
    }))
  );
  const [regraDiscDrafts, setRegraDiscDrafts] = useState<Record<string, string>>({});
  const [newRegraNome, setNewRegraNome] = useState('');
  const [newRegraDiscs, setNewRegraDiscs] = useState('');
  const [newRegraModo, setNewRegraModo] = useState<RegraSalaModo>('POR_SEMANA');
  const [newRegraMin, setNewRegraMin] = useState(1);
  const [newRegraMax, setNewRegraMax] = useState(2);
  const [newRegraSalaIds, setNewRegraSalaIds] = useState<string[]>(['10 INFO', '11 INFO']);

  // Timetable state
  const [timetable, setTimetable] = useState<GeneratedTimetable | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isLoadingDraft, setIsLoadingDraft] = useState(true);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);

  // Views selection
  const [selectedTurmaId, setSelectedTurmaId] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherShiftFilter, setTeacherShiftFilter] = useState<string>('ALL');

  // Interactive manual swap in Grade por Turma + Validador em Tempo Real
  const [swapOrigin, setSwapOrigin] = useState<{ dia: DayId; periodoId: NumericPeriodId } | null>(null);
  const [protectTecnicoOnSwap, setProtectTecnicoOnSwap] = useState(true);
  const [showRealtimeDetails, setShowRealtimeDetails] = useState(false);

  // Integração Final ao Horários PEI
  const [teacherNameMap, setTeacherNameMap] = useState<TeacherNameMap>({});
  const [integrationPreview, setIntegrationPreview] = useState<IntegrationPreviewResponse | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isApplyingIntegration, setIsApplyingIntegration] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const [atualizarVinculosUsuarios, setAtualizarVinculosUsuarios] = useState(true);
  const [atualizarCargosPaac, setAtualizarCargosPaac] = useState(true);
  const [integrationSuccessBanner, setIntegrationSuccessBanner] = useState<string | null>(null);
  const [copiedReportKey, setCopiedReportKey] = useState<string | null>(null);
  const previewDebounceRef = useRef<number | null>(null);

  // Load saved draft on mount (Direção-only backend endpoint)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/direcao/horario-gerador/load', { headers });
        if (!active) return;
        if (resp.ok) {
          const data = await resp.json();
          if (data?.draft) {
            const d = data.draft;
            const normTurmas: TurmaConfig[] = Array.isArray(d.turmas) ? d.turmas : [];
            const normAllocs: AllocationRequirement[] = Array.isArray(d.allocations) ? d.allocations : [];
            const normTeachers: TeacherConfig[] = Array.isArray(d.teachers)
              ? d.teachers.map((raw: any) => {
                  const rawShift = String(raw.shift || 'T1');
                  const shift: WorkShiftId =
                    rawShift === 'T1'
                      ? 'T1'
                      : rawShift === 'T2'
                      ? 'T2'
                      : rawShift === 'T3'
                      ? 'T3'
                      : rawShift === 'TECNICO' || raw.isTecnico
                      ? 'TECNICO'
                      : 'T1';
                  const isPaac =
                    typeof raw.isPaac === 'boolean'
                      ? raw.isPaac
                      : !raw.isTecnico && /\bP$/i.test(String(raw.id || ''));
                  return {
                    ...raw,
                    shift,
                    isPaac,
                    shiftIncompatibilityWarning: raw.shiftIncompatibilityWarning || raw.autoAdjustedShiftReason,
                  } as TeacherConfig;
                })
              : [];

            const normAtpcaDays: Partial<Record<AtpcaGroupId, DayId>> = d.atpcaDays
              ? {
                  CN_MAT: d.atpcaDays.CN_MAT || d.atpcaDays.CN || d.atpcaDays.MAT || 'terca',
                  LGG: d.atpcaDays.LGG || 'quarta',
                  CH: d.atpcaDays.CH || 'quinta',
                }
              : DEFAULT_ATPCA_DAYS;

            const prefD = typeof d.preferDoubles === 'boolean' ? d.preferDoubles : true;
            const avoidLM = typeof d.avoidPureLpMatThuFri === 'boolean' ? d.avoidPureLpMatThuFri : true;
            const clusterTec = typeof d.clusterTecnicoDays === 'boolean' ? d.clusterTecnicoDays : true;
            const loadedUseSalas = typeof d.useSalasAmbientes === 'boolean' ? d.useSalasAmbientes : true;
            const tecMode = getEffectiveTecnicoRoomMode({
              tecnicoRoomMode: d.tecnicoRoomMode,
              forceSameTecnicoRoom: d.forceSameTecnicoRoom,
            });
            const tecRoom =
              typeof d.tecnicoRoomId === 'string' && d.tecnicoRoomId.trim()
                ? d.tecnicoRoomId.trim().toUpperCase()
                : '16 HUM';
            const tecRoom2 =
              typeof d.tecnicoRoomId2 === 'string' && d.tecnicoRoomId2.trim()
                ? d.tecnicoRoomId2.trim().toUpperCase()
                : '14 ACESSA';

            const loadedSalas: SalaAmbienteConfig[] =
              Array.isArray(d.salasAmbientes) && d.salasAmbientes.length > 0
                ? d.salasAmbientes
                : DEFAULT_SALAS_AMBIENTES.map((s) => ({
                    ...s,
                    areasPreferenciais: [...s.areasPreferenciais],
                    disciplinasPreferenciais: [...s.disciplinasPreferenciais],
                  }));

            const loadedRegrasSalas: RegraSalaDisciplina[] = Array.isArray(d.regrasSalas)
              ? d.regrasSalas
              : DEFAULT_REGRAS_SALA_DISCIPLINA.map((r) => ({
                  ...r,
                  disciplinas: [...r.disciplinas],
                  salaIds: [...r.salaIds],
                }));

            setTurmas(normTurmas);
            setTeachers(normTeachers);
            setAllocations(normAllocs);
            setSalasAmbientes(loadedSalas);
            setRegrasSalas(loadedRegrasSalas);
            setUseSalasAmbientes(loadedUseSalas);
            if (loadedSalas[0]?.id) setSelectedSalaId(loadedSalas[0].id);
            if (Array.isArray(d.parseWarnings)) setParseWarnings(d.parseWarnings);
            setAtpcaDays(normAtpcaDays);
            setPreferDoubles(prefD);
            setAvoidPureLpMatThuFri(avoidLM);
            setClusterTecnicoDays(clusterTec);
            setTecnicoRoomMode(tecMode);
            setTecnicoRoomId(tecRoom);
            setTecnicoRoomId2(tecRoom2);
            if (d.teacherNameMap && typeof d.teacherNameMap === 'object') {
              setTeacherNameMap(d.teacherNameMap);
            }
            if (d.sourceName) setSourceName(d.sourceName);
            if (d.timetable) {
              const tt = d.timetable as GeneratedTimetable;
              const baseSlots: ScheduledSlot[] = Array.isArray(tt.slots) ? [...tt.slots] : [];
              const hasExplicitAlmoco = baseSlots.some((s) => s.kind === 'ALMOCO');
              if (!hasExplicitAlmoco) {
                for (const prof of normTeachers) {
                  if (prof.shift === 'TECNICO') continue;
                  for (const day of DAYS) {
                    const daySlots = baseSlots.filter(
                      (s) => s.professor === prof.id && s.dia === day.id && s.kind !== 'ALMOCO'
                    );
                    const dayOcc = new Set<PeriodId>(daySlots.map((s) => s.periodoId));
                    const dayKinds = new Map<PeriodId, SlotKind>();
                    daySlots.forEach((s) => dayKinds.set(s.periodoId, s.kind));
                    const pick = pickBestMealSlotForDay(prof, dayOcc, dayKinds);
                    if (pick.period !== null) {
                      baseSlots.push({
                        id: `almoco-${prof.id}-${day.id}-${pick.period}`,
                        dia: day.id,
                        periodoId: pick.period,
                        turma: 'INSTITUCIONAL',
                        professor: prof.id,
                        disciplina: prof.shift === 'T2' ? 'JANTAR / REFEIÇÃO' : 'ALMOÇO',
                        kind: 'ALMOCO',
                        area: prof.area,
                      });
                    }
                  }
                }
              }
              if (!loadedUseSalas) {
                baseSlots.forEach((s) => {
                  s.sala = undefined;
                });
              } else {
                const anyAulaHasSala = baseSlots.some((s) => s.kind === 'AULA' && s.sala && s.sala !== '-');
                if (!anyAulaHasSala) {
                  assignSalasAmbientesToSlots(baseSlots, loadedSalas, loadedRegrasSalas, {
                    useSalasAmbientes: true,
                    tecnicoRoomMode: tecMode,
                    tecnicoRoomId: tecRoom,
                    tecnicoRoomId2: tecRoom2,
                  });
                }
              }
              const repairedAudit = auditTimetable(baseSlots, tt.unplaced || [], {
                turmas: normTurmas,
                teachers: normTeachers,
                allocations: normAllocs,
                atpcaDays: normAtpcaDays,
                preferDoubles: prefD,
                avoidPureLpMatThuFri: avoidLM,
                clusterTecnicoDays: clusterTec,
                salas: loadedSalas,
                regrasSalas: loadedRegrasSalas,
                useSalasAmbientes: loadedUseSalas,
                tecnicoRoomMode: tecMode,
                tecnicoRoomId: tecRoom,
                tecnicoRoomId2: tecRoom2,
              });
              setTimetable({ ...tt, slots: baseSlots, audit: repairedAudit });
            }
            if (normTurmas[0]?.id) setSelectedTurmaId(normTurmas[0].id);
            if (normTeachers[0]?.id) setSelectedTeacherId(normTeachers[0].id);
          }
        }
      } catch {
        // Silencioso se ainda não há rascunho salvo
      } finally {
        if (active) setIsLoadingDraft(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const applyParsedAttribution = (parsed: ParsedAttribution, name: string, autoSolve = true) => {
    setTurmas(parsed.turmas);
    setTeachers(parsed.teachers);
    setAllocations(parsed.allocations);
    setParseWarnings(parsed.warnings);
    setSourceName(name);
    setSelectedTurmaId(parsed.turmas[0]?.id || '');
    setSelectedTeacherId(parsed.teachers[0]?.id || '');
    setSwapOrigin(null);
    setStatusBanner(null);

    if (autoSolve) {
      runSolverWithConfig(
        parsed.turmas,
        parsed.teachers,
        parsed.allocations,
        atpcaDays,
        preferDoubles,
        avoidPureLpMatThuFri,
        clusterTecnicoDays,
        salasAmbientes,
        regrasSalas,
        undefined,
        tecnicoRoomMode,
        tecnicoRoomId,
        tecnicoRoomId2,
        []
      );
    } else {
      setTimetable(null);
    }
  };

  const runSolverWithConfig = (
    tList = turmas,
    pList = teachers,
    aList = allocations,
    aDays = atpcaDays,
    pDoubles = preferDoubles,
    avoidLpMat = avoidPureLpMatThuFri,
    clusterTec = clusterTecnicoDays,
    sList = salasAmbientes,
    rList = regrasSalas,
    customSeed?: number,
    tecMode = tecnicoRoomMode,
    tecRoomId = tecnicoRoomId,
    tecRoomId2 = tecnicoRoomId2,
    lockedOverride?: ScheduledSlot[],
    useSalasOverride?: boolean
  ) => {
    if (tList.length === 0 || aList.length === 0) {
      setStatusBanner({ type: 'error', text: 'Carregue uma planilha de atribuição antes de gerar a grade.' });
      return;
    }
    const effectiveUseSalas = useSalasOverride !== undefined ? useSalasOverride : useSalasAmbientes;
    const activeLockedSlots =
      lockedOverride !== undefined
        ? lockedOverride
        : (timetable?.slots || []).filter((s) => Boolean(s.locked) && s.kind !== 'ALMOCO');
    setIsGenerating(true);
    setSwapOrigin(null);
    setStatusBanner(null);
    setTimeout(() => {
      try {
        const result = generateTimetable({
          turmas: tList,
          teachers: pList,
          allocations: aList,
          atpcaDays: aDays,
          preferDoubles: pDoubles,
          avoidPureLpMatThuFri: avoidLpMat,
          clusterTecnicoDays: clusterTec,
          salas: sList,
          regrasSalas: rList,
          useSalasAmbientes: effectiveUseSalas,
          tecnicoRoomMode: tecMode,
          forceSameTecnicoRoom: tecMode !== 'LIVRE',
          tecnicoRoomId: tecRoomId,
          tecnicoRoomId2: tecRoomId2,
          lockedSlots: activeLockedSlots,
          restarts: 24,
          seed: customSeed ?? Math.floor(Date.now() % 1000000),
        });
        setTimetable(result);
        if (subTab !== 'turmas' && subTab !== 'professores') {
          setSubTab('turmas');
        }
        const preservedLockedCount = result.slots.filter((s) => s.locked && s.kind !== 'ALMOCO').length;
        const roomSummary = effectiveUseSalas
          ? ` e ${result.audit.roomCompliance.assignedCount} salas alocadas`
          : ' (sem sala ambiente)';
        showAppToast(
          preservedLockedCount > 0
            ? `Grade regerada mantendo ${preservedLockedCount} aula(s) travada(s): ${result.audit.totalPlacedAulas}/${result.audit.totalExpectedAulas} aulas${roomSummary} (${result.audit.doubleLessonRatio}% duplas).`
            : `Grade gerada: ${result.audit.totalPlacedAulas}/${result.audit.totalExpectedAulas} aulas${roomSummary} (${result.audit.doubleLessonRatio}% duplas).`,
          result.audit.unplacedCount === 0 && result.audit.roomConflicts.length === 0 ? 'success' : 'warning'
        );
      } catch (err: any) {
        setStatusBanner({ type: 'error', text: err?.message || 'Erro ao gerar horário.' });
      } finally {
        setIsGenerating(false);
      }
    }, 30);
  };

  const handleToggleUseSalasAmbientes = (enabled: boolean) => {
    setUseSalasAmbientes(enabled);
    if (!timetable) return;
    const nextSlots = timetable.slots.map((s) => ({
      ...s,
      sala: enabled ? s.sala : undefined,
    }));
    if (enabled) {
      assignSalasAmbientesToSlots(nextSlots, salasAmbientes, regrasSalas, {
        useSalasAmbientes: true,
        tecnicoRoomMode,
        tecnicoRoomId,
        tecnicoRoomId2,
      });
    }
    const nextAudit = auditTimetable(nextSlots, timetable.unplaced, {
      turmas,
      teachers,
      allocations,
      atpcaDays,
      preferDoubles,
      avoidPureLpMatThuFri,
      clusterTecnicoDays,
      salas: salasAmbientes,
      regrasSalas,
      useSalasAmbientes: enabled,
      tecnicoRoomMode,
      tecnicoRoomId,
      tecnicoRoomId2,
    });
    setTimetable({ ...timetable, slots: nextSlots, audit: nextAudit });
    showAppToast(
      enabled
        ? `Salas Ambientes ativadas e atribuídas à grade (${nextAudit.roomCompliance.assignedCount} aulas).`
        : 'Salas Ambientes desativadas e removidas da grade. Novas regerações não usarão restrição de sala.',
      'info'
    );
  };

  const handleLoadAttachedSpreadsheet = async () => {
    try {
      setStatusBanner(null);
      const headers = await getAuthHeaders();
      const resp = await fetch(ATTACHED_CSV_PATH, { headers });
      if (!resp.ok) throw new Error('Arquivo da planilha proposta não encontrado no servidor.');
      const text = await resp.text();
      const parsed = parseAtribuicaoCsv(text);
      applyParsedAttribution(parsed, 'ATRIBUIÇÃO proposta.csv (Anexada)', true);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Falha ao carregar planilha proposta.' });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setStatusBanner(null);
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      let csvText = '';
      if (ext === 'xlsx' || ext === 'xls') {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        csvText = XLSX.utils.sheet_to_csv(sheet, { FS: ';' });
      } else {
        csvText = await file.text();
      }
      const parsed = parseAtribuicaoCsv(csvText);
      applyParsedAttribution(parsed, file.name, true);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Erro ao interpretar a planilha enviada.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveDraft = async () => {
    if (!timetable) return;
    setIsSavingDraft(true);
    setStatusBanner(null);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const resp = await fetch('/api/direcao/horario-gerador/save', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceName,
          turmas,
          teachers,
          allocations,
          parseWarnings,
          atpcaDays,
          teacherNameMap,
          salasAmbientes,
          regrasSalas,
          useSalasAmbientes,
          preferDoubles,
          avoidPureLpMatThuFri,
          clusterTecnicoDays,
          tecnicoRoomMode,
          forceSameTecnicoRoom: tecnicoRoomMode !== 'LIVRE',
          tecnicoRoomId,
          tecnicoRoomId2,
          timetable,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err?.error || 'Não foi possível salvar o rascunho.');
      }
      showAppToast('Rascunho de horário salvo com segurança na base da Direção.', 'success');
      setStatusBanner({ type: 'success', text: 'Rascunho salvo no servidor (exclusivo Direção).' });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Falha ao salvar.' });
    } finally {
      setIsSavingDraft(false);
    }
  };

  const syncLocalHorariosCaches = (
    slots: any[],
    cadProfs: any[],
    cadBase: any,
    indisponibMatriz: Record<string, any>
  ) => {
    try {
      (window as any).gradeCache = slots;
      localStorage.setItem('clovis_horarios_cache', JSON.stringify(slots));
      localStorage.setItem('clovis_horarios_deleted_ids', '[]');
      localStorage.setItem('clovis_deleted_horarios_ids', '[]');
      localStorage.setItem('clovis_cadastro_professores', JSON.stringify(cadProfs));
      if (cadBase) {
        localStorage.setItem('clovis_cadastros_base', JSON.stringify(cadBase));
      }
      localStorage.setItem('clovis_indisponibilidade_professores', JSON.stringify(indisponibMatriz || {}));
      window.dispatchEvent(new CustomEvent('clovis_horarios_updated', { detail: slots }));
      window.dispatchEvent(new CustomEvent('clovis_teachers_updated', { detail: cadProfs }));
    } catch {}
  };

  const runIntegrationPreview = async (
    overrideMap?: TeacherNameMap,
    autoMergeCatalogDefaults = false
  ) => {
    if (!timetable) return;
    setIsLoadingPreview(true);
    setStatusBanner(null);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const activeMap = overrideMap ?? teacherNameMap;
      const resp = await fetch('/api/direcao/horario-gerador/integrar-preview', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          timetable,
          teachers,
          turmas,
          salasAmbientes: useSalasAmbientes ? salasAmbientes : [],
          teacherNameMap: activeMap,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Falha ao simular integração com Horários PEI.');
      }

      if (autoMergeCatalogDefaults && Object.keys(activeMap).length === 0) {
        const autoSuggested = buildDefaultTeacherNameMap(
          teachers,
          data.existingUsersCatalog || [],
          data.existingCadProfsCatalog || []
        );
        if (Object.keys(autoSuggested).length > 0) {
          setTeacherNameMap(autoSuggested);
          const resp2 = await fetch('/api/direcao/horario-gerador/integrar-preview', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              timetable,
              teachers,
              turmas,
              salasAmbientes: useSalasAmbientes ? salasAmbientes : [],
              teacherNameMap: autoSuggested,
            }),
          });
          const data2 = await resp2.json().catch(() => ({}));
          if (resp2.ok) {
            setIntegrationPreview(data2);
            return;
          }
        }
      }

      setIntegrationPreview(data);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Erro ao simular integração.' });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleOpenIntegracaoTab = () => {
    setSubTab('integracao');
    setConfirmApplyOpen(false);
    setConfirmRestoreOpen(false);
    runIntegrationPreview(undefined, true);
  };

  const handleTeacherMappingChange = (profId: string, newRealName: string) => {
    const nextMap = { ...teacherNameMap };
    const clean = newRealName.trim();
    if (clean && clean.toUpperCase() !== profId.toUpperCase()) {
      nextMap[profId] = clean.toUpperCase();
    } else {
      delete nextMap[profId];
    }
    setTeacherNameMap(nextMap);

    if (previewDebounceRef.current) {
      window.clearTimeout(previewDebounceRef.current);
    }
    previewDebounceRef.current = window.setTimeout(() => {
      runIntegrationPreview(nextMap, false);
    }, 320);
  };

  const handleApplyIntegrationToPei = async () => {
    if (!timetable) return;
    setIsApplyingIntegration(true);
    setStatusBanner(null);
    setIntegrationSuccessBanner(null);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const resp = await fetch('/api/direcao/horario-gerador/integrar-aplicar', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          confirmApply: true,
          timetable,
          teachers,
          turmas,
          salasAmbientes: useSalasAmbientes ? salasAmbientes : [],
          teacherNameMap,
          atualizarVinculosUsuarios,
          atualizarCargosPaac,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível aplicar a integração.');
      }

      syncLocalHorariosCaches(
        data.synchronizedSlots || data.slots || [],
        data.cadastroProfessores || [],
        data.cadastrosBase || null,
        data.indisponibilidadeMatriz || {}
      );

      setConfirmApplyOpen(false);
      setIntegrationSuccessBanner(
        `Integração aplicada ao Horários PEI! ${data.summary?.totalSlots || 0} registros publicados, ${data.summary?.totalProfessores || 0} docentes configurados e backup salvo em ${new Date(data.backupSavedAt).toLocaleString('pt-BR')}.`
      );
      showAppToast('Horários PEI, docentes e indisponibilidades atualizados com sucesso!', 'success');
      await runIntegrationPreview(teacherNameMap, false);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Erro ao aplicar integração ao Horários PEI.' });
    } finally {
      setIsApplyingIntegration(false);
    }
  };

  const handleRestoreIntegrationBackup = async () => {
    setIsRestoringBackup(true);
    setStatusBanner(null);
    setIntegrationSuccessBanner(null);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const resp = await fetch('/api/direcao/horario-gerador/integrar-restaurar-backup', {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirmRestore: true }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível restaurar o backup anterior.');
      }

      syncLocalHorariosCaches(
        data.restoredSlots || [],
        data.restoredCadProfs || [],
        null,
        data.restoredIndisponib || {}
      );

      setConfirmRestoreOpen(false);
      setIntegrationSuccessBanner(
        `Backup anterior restaurado com sucesso (${data.restoredCacheCount || 0} registros recuperados).`
      );
      showAppToast('Backup anterior do Horários PEI restaurado!', 'success');
      await runIntegrationPreview(teacherNameMap, false);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Erro ao restaurar backup.' });
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleCopyUserDiffReport = async (kind: 'delete' | 'create') => {
    if (!integrationPreview) return;
    let lines: string[] = [];
    if (kind === 'delete') {
      lines = [
        'USUÁRIOS PARA DELETAR (Sem atribuição na nova grade)',
        ...integrationPreview.usuariosDiff.toDelete.map(
          (u) => `${u.nome} | ${u.email} | Cargo: ${u.cargo} | Vínculo anterior: ${u.professorVinculado}`
        ),
      ];
    } else {
      lines = [
        'NOVOS USUÁRIOS PARA CRIAR (Presentes na nova grade sem login)',
        ...integrationPreview.usuariosDiff.toCreate.map(
          (u) =>
            `${u.professorNome} (Planilha: ${u.codigoPlanilha}) | Cargo: ${u.cargoSugerido} | Disciplina: ${u.disciplina} (${u.area}) | Turno: ${u.turno} | E-mail sugerido: ${u.emailSugerido}`
        ),
      ];
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReportKey(kind);
      window.setTimeout(() => setCopiedReportKey(null), 2000);
      showAppToast('Relatório copiado para a área de transferência.', 'success');
    } catch {
      showAppToast('Não foi possível copiar automaticamente.', 'warning');
    }
  };

  const handleExportUserDiffCsv = () => {
    if (!integrationPreview) return;
    const rows = ['Acao;Nome_ou_Docente;Codigo_Planilha;Cargo_Atual_ou_Sugerido;Email;Disciplina;Area;Turno;Observacao'];
    integrationPreview.usuariosDiff.toDelete.forEach((u) => {
      rows.push(
        ['DELETAR', u.nome, '-', u.cargo, u.email, '-', '-', '-', u.motivo]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(';')
      );
    });
    integrationPreview.usuariosDiff.toCreate.forEach((u) => {
      rows.push(
        ['CRIAR', u.professorNome, u.codigoPlanilha, u.cargoSugerido, u.emailSugerido, u.disciplina, u.area, u.turno, u.motivo]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(';')
      );
    });
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio_usuarios_integracao_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Helper para recalcular avisos de incompatibilidade de turno fixo
  const recomputeShiftWarnings = (list: TeacherConfig[]): TeacherConfig[] =>
    list.map((t) => {
      if (t.shift === 'TECNICO' || t.shift === 'T3') {
        return { ...t, shiftIncompatibilityWarning: undefined };
      }
      const capContra = 10;
      const contraUsado = t.shift === 'T2' ? t.efafAulas : t.emAulas;
      if (contraUsado > capContra) {
        return {
          ...t,
          shiftIncompatibilityWarning: `Turno fixo ${t.shift} comporta no máximo ${capContra} aulas no contra-turno (possui ${t.efafAulas} EFAF + ${t.emAulas} EM, excedente de ${contraUsado - capContra} aulas). Ajuste a atribuição ou transfira 1 turma.`,
        };
      }
      return { ...t, shiftIncompatibilityWarning: undefined };
    });

  // Update teacher shift / area / participation
  const updateTeacherField = <K extends keyof TeacherConfig>(profId: string, field: K, value: TeacherConfig[K]) => {
    setTeachers((prev) =>
      recomputeShiftWarnings(
        prev.map((t) => {
          if (t.id !== profId) return t;
          const updated = { ...t, [field]: value };
          if (field === 'area') {
            updated.participatesAtpca = updated.shift !== 'TECNICO' && getAtpcaGroupForArea(value as KnowledgeAreaId) !== null;
          }
          if (field === 'shift') {
            const teachesTec = allocations.some((a) => a.professor === t.id && a.isTecnico);
            updated.isTecnico = value === 'TECNICO' || teachesTec;
          }
          return updated;
        })
      )
    );
  };

  // Reassign technical / regular allocation teacher
  const updateAllocationProfessor = (allocId: string, newProfRaw: string) => {
    const newProf = newProfRaw.toUpperCase().trim() || 'TEC 01';
    const nextAllocs = allocations.map((a) => (a.id === allocId ? { ...a, professor: newProf } : a));
    setAllocations(nextAllocs);

    // Ensure teacher exists in teachers list & recalculate stats
    const profMap = new Map(teachers.map((t) => [t.id, { ...t, efafAulas: 0, emAulas: 0, totalAulas: 0 }]));
    nextAllocs.forEach((a) => {
      let t = profMap.get(a.professor);
      if (!t) {
        const isPaac = !a.isTecnico && /\bP$/i.test(a.professor);
        t = {
          id: a.professor,
          shift: a.isTecnico ? 'TECNICO' : isPaac ? 'T3' : 'T1',
          area: a.area,
          isPaac,
          isTecnico: a.isTecnico,
          efafAulas: 0,
          emAulas: 0,
          totalAulas: 0,
          participatesAtpcg: !a.isTecnico,
          participatesAtpca: !a.isTecnico && getAtpcaGroupForArea(a.area) !== null,
          participatesAlinhamento: !a.isTecnico,
          participatesTutoria: !a.isTecnico,
          participatesIntervaloDirigido: !a.isTecnico,
        };
      }
      if (/^[6789]/.test(a.turma)) t.efafAulas += a.aulas;
      else t.emAulas += a.aulas;
      t.totalAulas += a.aulas;
      profMap.set(a.professor, t);
    });
    const usedIds = new Set(nextAllocs.map((a) => a.professor));
    const nextTeachers = recomputeShiftWarnings(
      Array.from(profMap.values())
        .filter((t) => usedIds.has(t.id))
        .sort((a, b) => a.id.localeCompare(b.id))
    );
    setTeachers(nextTeachers);
  };

  // Balanceamento rápido 1-clique para docente regular com excedente no contra-turno (ex: ED FIS 02 -> ED FIS 01)
  const handleQuickBalanceOverflowTeacher = (overTeacherId: string) => {
    const overTeacher = teachers.find((t) => t.id === overTeacherId);
    if (!overTeacher || overTeacher.isTecnico) return;

    const targetShift = overTeacher.shift;
    // Se T2 tem >10 EFAF, transferir 1 turma EFAF de 2 aulas para docente da mesma área no turno T1 com folga
    if (targetShift === 'T2' && overTeacher.efafAulas > 10) {
      const candidateAlloc = allocations.find(
        (a) => a.professor === overTeacher.id && !a.isEletiva && /^[6789]/.test(a.turma) && a.aulas <= 2
      );
      const receiver = teachers.find(
        (t) =>
          t.id !== overTeacher.id &&
          !t.isTecnico &&
          t.shift === 'T1' &&
          getAtpcaGroupForArea(t.area) === getAtpcaGroupForArea(overTeacher.area) &&
          t.totalAulas <= 30
      );
      if (candidateAlloc && receiver) {
        const nextAllocs = allocations.map((a) =>
          a.id === candidateAlloc.id ? { ...a, professor: receiver.id } : a
        );
        const nextTeachers = recomputeShiftWarnings(
          teachers.map((t) => {
            if (t.id === overTeacher.id) {
              return {
                ...t,
                efafAulas: t.efafAulas - candidateAlloc.aulas,
                totalAulas: t.totalAulas - candidateAlloc.aulas,
              };
            }
            if (t.id === receiver.id) {
              return {
                ...t,
                efafAulas: t.efafAulas + candidateAlloc.aulas,
                totalAulas: t.totalAulas + candidateAlloc.aulas,
              };
            }
            return t;
          })
        );
        setAllocations(nextAllocs);
        setTeachers(nextTeachers);
        setParseWarnings((prev) => prev.filter((w) => !w.startsWith(`${overTeacher.id}:`)));
        showAppToast(
          `${candidateAlloc.turma} (${candidateAlloc.disciplina}, ${candidateAlloc.aulas}a) transferida de ${overTeacher.id} para ${receiver.id}.`,
          'success'
        );
        runSolverWithConfig(turmas, nextTeachers, nextAllocs, atpcaDays, preferDoubles, avoidPureLpMatThuFri, clusterTecnicoDays);
      }
    }
  };

  // Auto-corrigir todos os excedentes de turno fixo de uma vez e regerar 100%
  const handleAutoBalanceAllAndGenerate = () => {
    const balanced = autoBalanceOverflowTeachers(teachers, allocations);
    if (balanced.transfers.length === 0) {
      runSolverWithConfig();
      return;
    }
    const nextTeachers = recomputeShiftWarnings(balanced.teachers);
    setTeachers(nextTeachers);
    setAllocations(balanced.allocations);
    setParseWarnings((prev) =>
      prev.filter((w) => !nextTeachers.some((t) => !t.shiftIncompatibilityWarning && w.startsWith(`${t.id}:`)))
    );
    showAppToast(
      `Carga ajustada automaticamente (${balanced.transfers.join(' · ')}) — gerando grade 100% compatível.`,
      'success'
    );
    runSolverWithConfig(
      turmas,
      nextTeachers,
      balanced.allocations,
      atpcaDays,
      preferDoubles,
      avoidPureLpMatThuFri,
      clusterTecnicoDays
    );
  };

  // Toggle student period for a turma or segment
  const toggleTurmaPeriod = (turmaId: string, p: NumericPeriodId) => {
    setTurmas((prev) =>
      prev.map((t) => {
        if (t.id !== turmaId) return t;
        const has = t.allowedPeriods.includes(p);
        const next = has ? t.allowedPeriods.filter((x) => x !== p) : [...t.allowedPeriods, p].sort((a, b) => a - b);
        return { ...t, allowedPeriods: next };
      })
    );
  };

  const lockedStats = useMemo(() => {
    const byTurma = new Map<string, number>();
    const byTeacher = new Map<string, number>();
    let total = 0;
    for (const s of timetable?.slots || []) {
      if (!s.locked || s.kind === 'ALMOCO') continue;
      total++;
      if (s.turma && s.turma !== 'INSTITUCIONAL') {
        byTurma.set(s.turma, (byTurma.get(s.turma) || 0) + 1);
      }
      if (s.professor) {
        byTeacher.set(s.professor, (byTeacher.get(s.professor) || 0) + 1);
      }
    }
    return { total, byTurma, byTeacher };
  }, [timetable]);

  const toggleSlotLock = (targetSlot: ScheduledSlot, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!timetable || targetSlot.kind === 'ALMOCO') return;
    const nextLocked = !targetSlot.locked;
    const isEletivaGroup = targetSlot.kind === 'ELETIVA';

    const nextSlots = timetable.slots.map((s) => {
      if (isEletivaGroup) {
        if (s.kind === 'ELETIVA' && s.disciplina === targetSlot.disciplina) {
          return { ...s, locked: nextLocked };
        }
        return s;
      }
      return s === targetSlot ? { ...s, locked: nextLocked } : s;
    });

    setTimetable({ ...timetable, slots: nextSlots });
    if (
      nextLocked &&
      swapOrigin &&
      swapOrigin.dia === targetSlot.dia &&
      swapOrigin.periodoId === targetSlot.periodoId
    ) {
      setSwapOrigin(null);
    }
    if (isEletivaGroup) {
      showAppToast(
        nextLocked
          ? `Bloco de ${targetSlot.disciplina} travado para a próxima regeração.`
          : `Bloco de ${targetSlot.disciplina} destravado.`,
        'info'
      );
    }
  };

  const toggleTurmaAllLocks = (turmaId: string, lock: boolean) => {
    if (!timetable) return;
    const eletivaDiscsInTurma = new Set(
      timetable.slots
        .filter((s) => s.turma === turmaId && s.kind === 'ELETIVA')
        .map((s) => s.disciplina)
    );
    const nextSlots = timetable.slots.map((s) => {
      if (s.kind === 'ALMOCO') return s;
      if (s.turma === turmaId) return { ...s, locked: lock };
      if (s.kind === 'ELETIVA' && eletivaDiscsInTurma.has(s.disciplina)) {
        return { ...s, locked: lock };
      }
      return s;
    });
    setTimetable({ ...timetable, slots: nextSlots });
    if (lock) setSwapOrigin(null);
    showAppToast(
      lock
        ? `Todas as aulas da turma ${turmaId} foram travadas.`
        : `Todas as aulas da turma ${turmaId} foram destravadas.`,
      'info'
    );
  };

  const toggleTeacherAllLocks = (teacherId: string, lock: boolean) => {
    if (!timetable) return;
    const eletivaDiscsForTeacher = new Set(
      timetable.slots
        .filter((s) => s.professor === teacherId && s.kind === 'ELETIVA')
        .map((s) => s.disciplina)
    );
    const nextSlots = timetable.slots.map((s) => {
      if (s.kind === 'ALMOCO') return s;
      if (s.professor === teacherId) return { ...s, locked: lock };
      if (s.kind === 'ELETIVA' && eletivaDiscsForTeacher.has(s.disciplina)) {
        return { ...s, locked: lock };
      }
      return s;
    });
    setTimetable({ ...timetable, slots: nextSlots });
    if (lock) setSwapOrigin(null);
    showAppToast(
      lock
        ? `Horário de ${teacherId} travado para a próxima regeração.`
        : `Horário de ${teacherId} destravado.`,
      'info'
    );
  };

  const unlockAllSlots = () => {
    if (!timetable) return;
    const nextSlots = timetable.slots.map((s) => (s.locked ? { ...s, locked: false } : s));
    setTimetable({ ...timetable, slots: nextSlots });
    showAppToast('Todas as aulas travadas foram liberadas.', 'info');
  };

  // Interactive swap between two cells of the selected turma
  const handleTurmaCellClick = (dia: DayId, periodoId: NumericPeriodId) => {
    if (!timetable || !selectedTurmaId) return;
    const turmaCfg = turmas.find((t) => t.id === selectedTurmaId);
    if (!turmaCfg || !turmaCfg.allowedPeriods.includes(periodoId)) return;

    const clickedSlot = timetable.slots.find(
      (s) => s.turma === selectedTurmaId && s.dia === dia && s.periodoId === periodoId
    );

    if (!swapOrigin) {
      if (!clickedSlot || clickedSlot.kind === 'ELETIVA') {
        if (clickedSlot?.kind === 'ELETIVA') {
          showAppToast('Blocos de Eletiva são simultâneos por segmento e não podem ser movidos individualmente.', 'info');
        }
        return;
      }
      if (clickedSlot.locked) {
        showAppToast('Esta aula está travada. Clique no cadeado para destravá-la antes de mover.', 'info');
        return;
      }
      setSwapOrigin({ dia, periodoId });
      return;
    }

    // Clicking same cell cancels selection
    if (swapOrigin.dia === dia && swapOrigin.periodoId === periodoId) {
      setSwapOrigin(null);
      return;
    }

    if (clickedSlot?.kind === 'ELETIVA') {
      showAppToast('Não é possível trocar com um bloco fixo de Eletiva simultânea.', 'warning');
      setSwapOrigin(null);
      return;
    }

    if (clickedSlot?.locked) {
      showAppToast('A aula de destino está travada. Clique no cadeado para destravá-la antes de trocar.', 'warning');
      return;
    }

    const originSlot = timetable.slots.find(
      (s) => s.turma === selectedTurmaId && s.dia === swapOrigin.dia && s.periodoId === swapOrigin.periodoId
    );
    if (!originSlot) {
      setSwapOrigin(null);
      return;
    }

    // Validar compatibilidade de ambos os professores (conflito + turno + almoço 1h)
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const intSlotsToAdjust: { slot: ScheduledSlot; targetDia: DayId; prof: TeacherConfig }[] = [];

    const checkMove = (moving: ScheduledSlot, targetDia: DayId, targetP: NumericPeriodId, ignoredSlot?: ScheduledSlot): string | null => {
      const prof = teacherMap.get(moving.professor);
      if (!prof) return null;
      if (!SHIFT_DEFINITIONS[prof.shift].periods.includes(targetP)) {
        return `${moving.professor} trabalha no turno ${SHIFT_DEFINITIONS[prof.shift].label} e não atende na ${targetP}ª aula.`;
      }
      const conflict = timetable.slots.find(
        (s) =>
          s !== moving &&
          s !== ignoredSlot &&
          s.kind !== 'ALMOCO' &&
          s.professor === moving.professor &&
          s.dia === targetDia &&
          s.periodoId === targetP
      );
      if (conflict) {
        return `${moving.professor} já está ocupado em ${DAYS.find((d) => d.id === targetDia)?.short} ${targetP}ª aula (${conflict.turma === 'INSTITUCIONAL' ? conflict.disciplina : conflict.turma}).`;
      }
      // Verificar almoço/jantar próximo ao horário dos alunos (se impossível, abrir mão/mover Intervalo Dirigido)
      const daySlotsFiltered = timetable.slots.filter(
        (s) =>
          s.professor === moving.professor &&
          s.dia === targetDia &&
          s.kind !== 'ALMOCO' &&
          s !== moving &&
          s !== ignoredSlot
      );
      const dayOcc = new Set<PeriodId>(daySlotsFiltered.map((s) => s.periodoId));
      const dayKinds = new Map<PeriodId, SlotKind>();
      daySlotsFiltered.forEach((s) => dayKinds.set(s.periodoId, s.kind));
      dayOcc.add(targetP);
      dayKinds.set(targetP, moving.kind);
      const lunchCheck = computeTeacherDayLunchBreak(prof, dayOcc, dayKinds);
      if (!lunchCheck.ok) {
        const intSlotOnDay = timetable.slots.find(
          (s) => s.professor === moving.professor && s.dia === targetDia && s.kind === 'INTERVALO_DIRIGIDO'
        );
        if (intSlotOnDay) {
          const withoutInt = new Set(dayOcc);
          withoutInt.delete(intSlotOnDay.periodoId);
          const withoutIntKinds = new Map(dayKinds);
          withoutIntKinds.delete(intSlotOnDay.periodoId);
          if (computeTeacherDayLunchBreak(prof, withoutInt, withoutIntKinds).ok) {
            intSlotsToAdjust.push({ slot: intSlotOnDay, targetDia, prof });
            return null;
          }
        }
        return `Esta troca deixaria ${moving.professor} sem almoço/jantar corrido de 60 min próximo ao horário dos alunos (nunca comendo horário de aula) na ${DAYS.find((d) => d.id === targetDia)?.label}.`;
      }
      return null;
    };

    const err1 = checkMove(originSlot, dia, periodoId, clickedSlot);
    if (err1) {
      showAppToast(err1, 'warning');
      return;
    }
    if (clickedSlot) {
      const err2 = checkMove(clickedSlot, swapOrigin.dia, swapOrigin.periodoId, originSlot);
      if (err2) {
        showAppToast(err2, 'warning');
        return;
      }
    }

    const previewSwappedSlots = timetable.slots.map((s) => {
      if (s === originSlot) return { ...s, dia, periodoId };
      if (clickedSlot && s === clickedSlot) return { ...s, dia: swapOrigin.dia, periodoId: swapOrigin.periodoId };
      return s;
    });

    // Validar compatibilidade de Salas Ambientes nos períodos envolvidos (somente se Salas Ambientes estiver ativo)
    if (useSalasAmbientes) {
      const activeSalas = normalizeSalasConfig(salasAmbientes);
      const resolvedTecRoomIds = resolveTecnicoRoomIds(activeSalas, {
        tecnicoRoomMode,
        tecnicoRoomId,
        tecnicoRoomId2,
      });
      const activeTodasRules = normalizeRegrasSalasConfig(regrasSalas, activeSalas).filter((r) => r.modo === 'TODAS');
      const periodFitsRooms = (checkDia: DayId, checkPeriod: NumericPeriodId): boolean => {
        if (activeSalas.length === 0) return true;
        const pSlots = previewSwappedSlots.filter(
          (s) => s.kind === 'AULA' && s.dia === checkDia && s.periodoId === checkPeriod
        );
        const items = pSlots.map((s, idx) => {
          const tRule = activeTodasRules.find((r) => lessonMatchesSalaRegra(r, s.disciplina));
          let allowedIds: Set<string> | undefined = tRule ? new Set(tRule.salaIds) : undefined;
          if (resolvedTecRoomIds.length > 0 && s.isTecnico) {
            allowedIds = new Set(resolvedTecRoomIds);
          }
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

      if (!periodFitsRooms(dia, periodoId) || !periodFitsRooms(swapOrigin.dia, swapOrigin.periodoId)) {
        showAppToast(
          'Esta troca gera conflito de Sala Ambiente (ex: 17 ED. FÍSICA exclusiva ou falta de sala livre nesse horário).',
          'warning'
        );
        return;
      }
    }

    // Validação em tempo real de choques de professores técnicos, blocos fechados e primeiras aulas
    const swapSim = simulateSwapRealtime({
      slots: timetable.slots,
      originSlot,
      targetDia: dia,
      targetPeriod: periodoId,
      targetSlot: clickedSlot,
      teachers,
      turmas,
      allocations,
      salas: salasAmbientes,
      regrasSalas,
      useSalasAmbientes,
      tecnicoRoomMode,
      tecnicoRoomId,
      tecnicoRoomId2,
    });
    if (swapSim.createsClash) {
      showAppToast(swapSim.reason, 'error');
      return;
    }
    if (protectTecnicoOnSwap && (swapSim.breaksTecnicoClosedBlock || swapSim.breaksTecnicoFirstPeriod)) {
      showAppToast(
        `${swapSim.reason} (Desmarque "Proteger Técnico" se quiser fazer a troca em 2 passos.)`,
        'warning'
      );
      return;
    }

    // Apply swap cleanly (+ ajustar/dispensar Intervalo Dirigido se necessário para manter almoço próximo aos alunos)
    const intDropIds = new Set<ScheduledSlot>();
    const intMoveDia = new Map<ScheduledSlot, DayId>();
    const adjustedNames: string[] = [];

    for (const adj of intSlotsToAdjust) {
      const altDay = DAYS.find((dd) => {
        if (dd.id === adj.targetDia) return false;
        const altSlots = timetable.slots.filter(
          (s) => s.professor === adj.prof.id && s.dia === dd.id && s.kind !== 'ALMOCO'
        );
        const occAlt = new Set<PeriodId>(altSlots.map((s) => s.periodoId));
        if (occAlt.has(adj.slot.periodoId)) return false;
        const occAltKinds = new Map<PeriodId, SlotKind>();
        altSlots.forEach((s) => occAltKinds.set(s.periodoId, s.kind));
        occAlt.add(adj.slot.periodoId);
        occAltKinds.set(adj.slot.periodoId, adj.slot.kind);
        return computeTeacherDayLunchBreak(adj.prof, occAlt, occAltKinds).ok;
      });
      if (altDay) {
        intMoveDia.set(adj.slot, altDay.id);
        adjustedNames.push(`${adj.prof.id} (movido p/ ${altDay.short})`);
      } else {
        intDropIds.add(adj.slot);
        adjustedNames.push(`${adj.prof.id} (dispensado p/ manter almoço)`);
      }
    }

    const affectedProfDays = new Set<string>([
      `${originSlot.professor}|${swapOrigin.dia}`,
      `${originSlot.professor}|${dia}`,
    ]);
    if (clickedSlot) {
      affectedProfDays.add(`${clickedSlot.professor}|${swapOrigin.dia}`);
      affectedProfDays.add(`${clickedSlot.professor}|${dia}`);
    }
    for (const adj of intSlotsToAdjust) {
      affectedProfDays.add(`${adj.prof.id}|${adj.targetDia}`);
      const movedTo = intMoveDia.get(adj.slot);
      if (movedTo) affectedProfDays.add(`${adj.prof.id}|${movedTo}`);
    }

    const nextSlots = timetable.slots
      .filter((s) => !intDropIds.has(s))
      .filter((s) => !(s.kind === 'ALMOCO' && affectedProfDays.has(`${s.professor}|${s.dia}`)))
      .map((s) => {
        if (s === originSlot) {
          return { ...s, dia, periodoId };
        }
        if (clickedSlot && s === clickedSlot) {
          return { ...s, dia: swapOrigin.dia, periodoId: swapOrigin.periodoId };
        }
        if (intMoveDia.has(s)) {
          return { ...s, dia: intMoveDia.get(s)! };
        }
        return { ...s };
      });

    // Recalcular e reinserir o slot explícito de ALMOÇO / JANTAR nos pares (docente, dia) afetados
    affectedProfDays.forEach((key) => {
      const [profId, dId] = key.split('|') as [string, DayId];
      const prof = teacherMap.get(profId);
      if (!prof || prof.shift === 'TECNICO') return;
      const daySlotsFiltered = nextSlots.filter(
        (s) => s.professor === profId && s.dia === dId && s.kind !== 'ALMOCO'
      );
      const occ = new Set<PeriodId>(daySlotsFiltered.map((s) => s.periodoId));
      const occKinds = new Map<PeriodId, SlotKind>();
      daySlotsFiltered.forEach((s) => occKinds.set(s.periodoId, s.kind));
      const pick = pickBestMealSlotForDay(prof, occ, occKinds);
      if (pick.period !== null) {
        nextSlots.push({
          id: `almoco-${profId}-${dId}-${pick.period}`,
          dia: dId,
          periodoId: pick.period,
          turma: 'INSTITUCIONAL',
          professor: profId,
          disciplina: prof.shift === 'T2' ? 'JANTAR / REFEIÇÃO' : 'ALMOÇO',
          kind: 'ALMOCO',
          area: prof.area,
        });
      }
    });

    recomputeDoubleFlags(nextSlots);
    assignSalasAmbientesToSlots(nextSlots, salasAmbientes, regrasSalas, {
      useSalasAmbientes,
      tecnicoRoomMode,
      tecnicoRoomId,
      tecnicoRoomId2,
    });
    const nextAudit = auditTimetable(nextSlots, timetable.unplaced, {
      turmas,
      teachers,
      allocations,
      atpcaDays,
      preferDoubles,
      avoidPureLpMatThuFri,
      clusterTecnicoDays,
      salas: salasAmbientes,
      regrasSalas,
      useSalasAmbientes,
      tecnicoRoomMode,
      tecnicoRoomId,
      tecnicoRoomId2,
    });
    setTimetable({
      ...timetable,
      slots: nextSlots,
      audit: nextAudit,
    });
    setSwapOrigin(null);
    showAppToast(
      adjustedNames.length > 0
        ? `Troca aplicada com sucesso. Intervalo Dirigido ajustado: ${adjustedNames.join(', ')}.`
        : useSalasAmbientes
        ? 'Troca aplicada com Salas Ambientes e auditoria recalculadas.'
        : 'Troca aplicada e auditoria recalculada.',
      'success'
    );
  };

  // Export CSV
  const handleExportCsv = () => {
    if (!timetable) return;
    const rows = ['Turma;Dia;Periodo;Horario;Disciplina;Professor;SalaAmbiente;Tipo;Dupla'];
    const timelineMap = new Map(PERIODS_TIMELINE.map((p) => [String(p.id), p]));
    const sorted = [...timetable.slots].sort(
      (a, b) => a.turma.localeCompare(b.turma) || a.dia.localeCompare(b.dia) || String(a.periodoId).localeCompare(String(b.periodoId))
    );
    for (const s of sorted) {
      const pd = timelineMap.get(String(s.periodoId));
      rows.push(
        [
          s.turma,
          DAYS.find((d) => d.id === s.dia)?.label || s.dia,
          pd?.rotulo || String(s.periodoId),
          pd?.horario || '',
          s.disciplina,
          s.professor,
          useSalasAmbientes ? s.sala || (s.kind === 'AULA' ? '-' : '') : '',
          s.kind,
          s.isDoubleStart || s.isDoubleEnd ? 'SIM' : 'NAO',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(';')
      );
    }
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `grade_horarios_direcao_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export PDF (Turma atual ou todas as turmas)
  const handleExportPdf = (mode: 'turmas' | 'professores') => {
    if (!timetable) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    if (mode === 'turmas') {
      turmas.forEach((turma, idx) => {
        if (idx > 0) doc.addPage();
        doc.setFontSize(13);
        doc.text(`EE Clóvis de Lucca · Grade Horária (${turma.id} - ${turma.segment})`, 14, 14);
        doc.setFontSize(9);
        doc.setTextColor(90);
        doc.text(
          `Aulas Duplas: ${timetable.audit.doubleLessonRatio}% · Almoço Docentes (60m corridos): ${timetable.audit.lunchCompliance.ok}/${timetable.audit.lunchCompliance.total}`,
          14,
          19
        );
        doc.setTextColor(0);

        const periodsToShow = PERIODS_TIMELINE.filter(
          (p) =>
            p.tipo !== 'intervalo' &&
            (typeof p.id === 'number'
              ? turma.allowedPeriods.includes(p.id as NumericPeriodId)
              : turma.segment === 'EFAF'
              ? p.id === 'almoco'
              : p.id === 'jantar')
        );

        const body = periodsToShow.map((p) => {
          if (p.tipo === 'refeicao') {
            return [
              `${p.rotulo}\n${p.horario}`,
              'Refeição / Tutoria / Int. Dirigido',
              'Refeição / Tutoria / Int. Dirigido',
              'Refeição / Tutoria / Int. Dirigido',
              'Refeição / Tutoria / Int. Dirigido',
              'Refeição / Tutoria / Int. Dirigido',
            ];
          }
          const cells = DAYS.map((d) => {
            const s = timetable.slots.find(
              (sl) => sl.turma === turma.id && sl.dia === d.id && sl.periodoId === p.id
            );
            return s ? `${s.disciplina}\n${s.professor}${s.sala ? ` · ${s.sala}` : ''}` : '—';
          });
          return [`${p.rotulo}\n${p.horario}`, ...cells];
        });

        autoTable(doc, {
          startY: 23,
          head: [['Horário', ...DAYS.map((d) => d.label)]],
          body,
          styles: { fontSize: 8, cellPadding: 2.5, valign: 'middle' },
          headStyles: { fillColor: [15, 23, 42] },
          columnStyles: { 0: { cellWidth: 34, fontStyle: 'bold' } },
        });
      });
      doc.save(`grade_turmas_clovis_${new Date().toISOString().slice(0, 10)}.pdf`);
    } else {
      teachers.forEach((prof, idx) => {
        if (idx > 0) doc.addPage();
        doc.setFontSize(13);
        doc.text(`EE Clóvis de Lucca · Horário Individual (${prof.id})`, 14, 14);
        doc.setFontSize(9);
        doc.setTextColor(90);
        doc.text(`${SHIFT_DEFINITIONS[prof.shift].label} · Área: ${AREA_LABELS[prof.area]} · ${prof.totalAulas} aulas`, 14, 19);
        doc.setTextColor(0);

        const shiftPeriods = new Set<PeriodId>(SHIFT_DEFINITIONS[prof.shift].periods);
        if (SHIFT_DEFINITIONS[prof.shift].mealSlot) shiftPeriods.add(SHIFT_DEFINITIONS[prof.shift].mealSlot!);

        const body = PERIODS_TIMELINE.filter((p) => p.tipo !== 'intervalo' && shiftPeriods.has(p.id as PeriodId)).map(
          (p) => {
            const cells = DAYS.map((d) => {
              const s = timetable.slots.find(
                (sl) => sl.professor === prof.id && sl.dia === d.id && sl.periodoId === p.id
              );
              if (!s) return 'Livre';
              if (s.turma === 'INSTITUCIONAL') return s.disciplina;
              if (s.turma.startsWith('ELETIVA_EM_EXTRA')) return `${s.disciplina} (EM Mista)`;
              return `${s.turma} · ${s.disciplina}${s.sala ? `\nSala ${s.sala}` : ''}`;
            });
            return [`${p.short} (${p.horario})`, ...cells];
          }
        );

        autoTable(doc, {
          startY: 23,
          head: [['Horário', ...DAYS.map((d) => d.label)]],
          body,
          styles: { fontSize: 7.5, cellPadding: 2, valign: 'middle' },
          headStyles: { fillColor: [15, 23, 42] },
          columnStyles: { 0: { cellWidth: 36, fontStyle: 'bold' } },
        });
      });
      doc.save(`grade_professores_clovis_${new Date().toISOString().slice(0, 10)}.pdf`);
    }
  };

  const selectedTurma = useMemo(
    () => turmas.find((t) => t.id === selectedTurmaId) || turmas[0] || null,
    [turmas, selectedTurmaId]
  );

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) || teachers[0] || null,
    [teachers, selectedTeacherId]
  );

  const exportSlots = useMemo<HorarioSlotExport[]>(() => {
    if (!timetable) return [];
    return timetable.slots.map((s) => ({
      dia: s.dia,
      periodoId: s.periodoId,
      turma: s.turma,
      professor: s.professor,
      disciplina: s.disciplina,
      sala: s.sala || ''
    }));
  }, [timetable]);

  const exportPeriodos = useMemo<HorarioPeriodoExport[]>(() => {
    return PERIODS_TIMELINE.map((p) => ({
      id: p.id,
      rotulo: p.rotulo,
      horario: p.horario,
      tipo: p.tipo === 'refeicao' ? 'refeicao' : p.tipo === 'intervalo' ? 'intervalo' : 'aula'
    }));
  }, []);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toUpperCase();
    return teachers.filter((t) => {
      if (teacherShiftFilter !== 'ALL' && t.shift !== teacherShiftFilter) return false;
      if (q && !t.id.toUpperCase().includes(q) && !AREA_LABELS[t.area].toUpperCase().includes(q)) return false;
      return true;
    });
  }, [teachers, teacherSearch, teacherShiftFilter]);

  const distinctAtpcaWarning = useMemo(() => {
    const picked = (['CN_MAT', 'LGG', 'CH'] as AtpcaGroupId[]).map((g) => atpcaDays[g]).filter(Boolean);
    return new Set(picked).size < picked.length;
  }, [atpcaDays]);

  const overflowTeachers = useMemo(
    () => teachers.filter((t) => Boolean(t.shiftIncompatibilityWarning)),
    [teachers]
  );

  // Validação em tempo real: choques de professores técnicos, blocos fechados e primeiras aulas
  const realtimeValidation = useMemo(() => {
    if (!timetable) return null;
    return validateTecnicoRealtime(
      timetable.slots,
      teachers,
      turmas,
      allocations,
      useSalasAmbientes ? salasAmbientes : []
    );
  }, [timetable, teachers, turmas, allocations, salasAmbientes, useSalasAmbientes]);

  const realtimeErrorSlotKeys = useMemo(
    () => new Set(realtimeValidation?.errorSlotKeys || []),
    [realtimeValidation]
  );

  // Simulação em tempo real de todos os destinos enquanto uma aula está selecionada para troca
  const swapSimulationMap = useMemo(() => {
    const map = new Map<string, RealtimeSwapSimulation>();
    if (!timetable || !selectedTurma || !swapOrigin) return map;
    const originSlot = timetable.slots.find(
      (s) => s.turma === selectedTurma.id && s.dia === swapOrigin.dia && s.periodoId === swapOrigin.periodoId
    );
    if (!originSlot) return map;

    for (const d of DAYS) {
      for (const p of selectedTurma.allowedPeriods) {
        if (d.id === swapOrigin.dia && p === swapOrigin.periodoId) continue;
        const targetSlot = timetable.slots.find(
          (s) => s.turma === selectedTurma.id && s.dia === d.id && s.periodoId === p
        );
        if (targetSlot?.kind === 'ELETIVA') {
          map.set(`${d.id}|${p}`, {
            ok: false,
            severity: 'blocked',
            reason: 'Bloco fixo de Eletiva simultânea.',
            createsClash: false,
            breaksTecnicoClosedBlock: false,
            breaksTecnicoFirstPeriod: false,
            breaksLunch: false,
            breaksRoom: false,
            breaksShift: false,
            adjustedIntervaloDirigido: false,
          });
          continue;
        }
        const sim = simulateSwapRealtime({
          slots: timetable.slots,
          originSlot,
          targetDia: d.id,
          targetPeriod: p,
          targetSlot,
          teachers,
          turmas,
          allocations,
          salas: salasAmbientes,
          regrasSalas,
          useSalasAmbientes,
          tecnicoRoomMode,
          tecnicoRoomId,
          tecnicoRoomId2,
        });
        map.set(`${d.id}|${p}`, sim);
      }
    }
    return map;
  }, [
    timetable,
    selectedTurma,
    swapOrigin,
    teachers,
    turmas,
    allocations,
    salasAmbientes,
    regrasSalas,
    useSalasAmbientes,
    tecnicoRoomMode,
    tecnicoRoomId,
    tecnicoRoomId2,
  ]);

  return (
    <div className="min-h-screen bg-slate-50/70 text-slate-900 p-4 md:p-6 space-y-5">
      {/* Header Bar */}
      <header className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-700">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Acesso Restrito · Exclusivo Direção</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            Gerador Inteligente de Horário Escolar
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {sourceName
              ? `Planilha ativa: ${sourceName} · ${turmas.length} turmas · ${teachers.length} docentes`
              : 'Importe a planilha de atribuição (CSV/XLSX) ou carregue a proposta anexada para gerar a grade semanal.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,.xlsx,.xls"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Anexar Planilha
          </button>

          <button
            type="button"
            onClick={handleLoadAttachedSpreadsheet}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/80 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Carregar Planilha Proposta
          </button>

          <button
            type="button"
            disabled={isGenerating || turmas.length === 0}
            onClick={() => runSolverWithConfig()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isGenerating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {timetable
              ? lockedStats.total > 0
                ? `Regerar (mantendo ${lockedStats.total} travada${lockedStats.total > 1 ? 's' : ''})`
                : 'Regerar Horário'
              : 'Gerar Horário'}
          </button>

          {timetable && lockedStats.total > 0 && (
            <button
              type="button"
              onClick={unlockAllSlots}
              title="Remover trava de todas as aulas"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200/80 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Unlock className="w-3.5 h-3.5" />
              Destravar Todas ({lockedStats.total})
            </button>
          )}

          {timetable && (
            <>
              <button
                type="button"
                disabled={isSavingDraft}
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingDraft ? 'Salvando...' : 'Salvar Rascunho'}
              </button>

              <button
                type="button"
                onClick={() => setIsExportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-cyan-600 rounded-lg hover:bg-cyan-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Baixar / Imprimir Versões
              </button>

              <button
                type="button"
                onClick={() => handleExportPdf(subTab === 'professores' ? 'professores' : 'turmas')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                PDF Rápido ({subTab === 'professores' ? 'Docentes' : 'Turmas'})
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>

              <button
                type="button"
                onClick={handleOpenIntegracaoTab}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Database className="w-3.5 h-3.5" />
                Integrar ao Horários PEI
              </button>
            </>
          )}
        </div>
      </header>

      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            statusBanner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-slate-100 border-slate-200 text-slate-800'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Empty State when no spreadsheet is loaded */}
      {!isLoadingDraft && turmas.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-4">
            <Calendar className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Importe a planilha de atribuição de aulas</h2>
          <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
            O gerador lê diretamente a matriz de turmas e docentes (formato CSV `;` ou XLSX), aplica as regras da PEI
            (aulas duplas, almoço corrido de 60 min, ATPCG/ATPCA, Alinhamento, Tutoria, Eletivas mistas e Itinerário Técnico) e monta
            a grade completa sem conflitos.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={handleLoadAttachedSpreadsheet}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Carregar Planilha Proposta Anexada
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Enviar Outro Arquivo
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      {turmas.length > 0 && (
        <>
          {/* KPI Summary Strip */}
          {timetable && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                <div className="text-[11px] font-medium text-slate-500">Aulas Alocadas</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {timetable.audit.totalPlacedAulas} / {timetable.audit.totalExpectedAulas}
                </div>
                <div className="text-[11px] mt-1 font-medium text-slate-600 tabular-nums">
                  {timetable.audit.unplacedCount === 0 &&
                  timetable.audit.teacherConflicts.length === 0 &&
                  timetable.audit.turmaConflicts.length === 0
                    ? '0 conflitos · Grade completa'
                    : `${timetable.audit.unplacedCount} pendentes · ${
                        timetable.audit.teacherConflicts.length + timetable.audit.turmaConflicts.length
                      } conflitos`}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                <div className="text-[11px] font-medium text-slate-500">Aulas Duplas</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {timetable.audit.doubleLessonRatio}%
                </div>
                <div className="text-[11px] mt-1 text-slate-500 tabular-nums">
                  {timetable.audit.actualDoubleAulas} de {timetable.audit.eligibleDoubleAulas} aulas elegíveis
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                <div className="text-[11px] font-medium text-slate-500">Almoço (60m corridos)</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {timetable.audit.lunchCompliance.ok} / {timetable.audit.lunchCompliance.total}
                </div>
                <div className="text-[11px] mt-1 text-slate-500">
                  Docentes conformes seg–sex
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                <div className="text-[11px] font-medium text-slate-500">Dias do Técnico</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {timetable.audit.tecnicoDaysUsed.length} dias/sem
                </div>
                <div className="text-[11px] mt-1 text-slate-500 tabular-nums truncate">
                  {DAYS.filter((d) => timetable.audit.tecnicoLessonsByDay[d.id] > 0)
                    .map((d) => `${d.short}:${timetable.audit.tecnicoLessonsByDay[d.id]}`)
                    .join(' · ') || 'Sem técnico'}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-medium text-slate-500">Salas Ambientes</div>
                  <button
                    type="button"
                    onClick={() => handleToggleUseSalasAmbientes(!useSalasAmbientes)}
                    title={
                      useSalasAmbientes
                        ? 'Desativar e remover Salas Ambientes da grade'
                        : 'Reativar alocação de Salas Ambientes'
                    }
                    className={`px-2 py-0.5 text-[10px] font-bold rounded border cursor-pointer transition-colors ${
                      useSalasAmbientes
                        ? 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    {useSalasAmbientes ? 'Tirar salas' : 'Ativar salas'}
                  </button>
                </div>
                {useSalasAmbientes ? (
                  <>
                    <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                      {timetable.audit.roomCompliance.assignedCount} / {timetable.audit.roomCompliance.totalRegularCount}
                    </div>
                    <div className="text-[11px] mt-1 text-slate-500 tabular-nums">
                      {timetable.audit.roomConflicts.length === 0
                        ? `${salasAmbientes.filter((s) => s.ativa).length} salas ativas · 0 choques`
                        : `${timetable.audit.roomConflicts.length} conflitos de sala`}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-base font-bold text-slate-600 mt-1">Desativado</div>
                    <div className="text-[11px] mt-1 text-slate-500">
                      Grade livre de sala ambiente
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Warnings from CSV & Fixed-Shift Compatibility */}
          {(parseWarnings.length > 0 || overflowTeachers.length > 0) && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>Observações da planilha e turno fixo ({parseWarnings.length})</span>
                </div>
                {overflowTeachers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleAutoBalanceAllAndGenerate}
                      className="px-3 py-1 text-[11px] font-bold bg-emerald-800 text-white rounded-md hover:bg-emerald-700 cursor-pointer"
                    >
                      Auto-Corrigir Carga e Gerar 100%
                    </button>
                    {overflowTeachers
                      .filter(
                        (ov) =>
                          ov.shift === 'T2' &&
                          ov.efafAulas > 10 &&
                          teachers.some(
                            (r) =>
                              r.id !== ov.id &&
                              !r.isTecnico &&
                              r.shift === 'T1' &&
                              getAtpcaGroupForArea(r.area) === getAtpcaGroupForArea(ov.area) &&
                              r.totalAulas <= 30
                          )
                      )
                      .map((ov) => (
                        <button
                          key={ov.id}
                          type="button"
                          onClick={() => handleQuickBalanceOverflowTeacher(ov.id)}
                          className="px-2.5 py-1 text-[11px] font-bold bg-amber-900 text-white rounded-md hover:bg-amber-800 cursor-pointer"
                        >
                          Transferir 1 turma EFAF (2a) de {ov.id} p/ colega T1
                        </button>
                      ))}
                  </div>
                )}
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-amber-900/90">
                {parseWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Navigation Sub-tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
            <div className="flex flex-wrap items-center gap-1">
              {[
                { id: 'turmas' as SubTab, label: 'Grade por Turma', icon: Calendar },
                { id: 'professores' as SubTab, label: 'Grade por Professor', icon: Users },
                { id: 'config' as SubTab, label: 'Planilha, Salas, Turnos & Horário Alunos', icon: SlidersHorizontal },
                { id: 'auditoria' as SubTab, label: 'Auditoria & Salas Ambientes', icon: ShieldCheck },
                { id: 'integracao' as SubTab, label: 'Integração Horários PEI', icon: Database },
              ].map((t) => {
                const Icon = t.icon;
                const active = subTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (t.id === 'integracao') {
                        handleOpenIntegracaoTab();
                      } else {
                        setSubTab(t.id);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? t.id === 'integracao'
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {subTab === 'turmas' && timetable && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                <div className="flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    {swapOrigin
                      ? `Origem: ${DAYS.find((d) => d.id === swapOrigin.dia)?.short} ${swapOrigin.periodoId}ª — verde = livre, amarelo = alerta técnico, vermelho = bloqueado`
                      : 'Clique em duas aulas da turma para trocar com validação em tempo real'}
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={protectTecnicoOnSwap}
                    onChange={(e) => setProtectTecnicoOnSwap(e.target.checked)}
                    className="w-3.5 h-3.5 accent-slate-900 cursor-pointer"
                  />
                  Proteger Técnico
                </label>
                {swapOrigin && (
                  <button
                    type="button"
                    onClick={() => setSwapOrigin(null)}
                    className="px-2 py-0.5 text-xs font-semibold bg-slate-200 text-slate-800 rounded hover:bg-slate-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            )}
          </div>

          {/* SUBTAB 1: GRADE POR TURMA */}
          {subTab === 'turmas' && timetable && selectedTurma && (
            <div className="space-y-4">
              {/* Seletor de Turmas agrupado por EFAF e EM */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1.5">EFAF (Manhã):</span>
                  {turmas
                    .filter((t) => t.segment === 'EFAF')
                    .map((t) => {
                      const turmaLocks = lockedStats.byTurma.get(t.id) || 0;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTurmaId(t.id);
                            setSwapOrigin(null);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md tabular-nums cursor-pointer transition-colors ${
                            selectedTurma.id === t.id
                              ? 'bg-slate-900 text-white'
                              : turmaLocks > 0
                              ? 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <span>{t.id}</span>
                          {turmaLocks > 0 && (
                            <span className={`inline-flex items-center gap-0.5 text-[10px] ${selectedTurma.id === t.id ? 'text-amber-300' : 'text-amber-700'}`}>
                              <Lock className="w-2.5 h-2.5" />
                              {turmaLocks}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1.5">Ensino Médio:</span>
                  {turmas
                    .filter((t) => t.segment === 'EM')
                    .map((t) => {
                      const turmaLocks = lockedStats.byTurma.get(t.id) || 0;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTurmaId(t.id);
                            setSwapOrigin(null);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md tabular-nums cursor-pointer transition-colors ${
                            selectedTurma.id === t.id
                              ? 'bg-slate-900 text-white'
                              : turmaLocks > 0
                              ? 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <span>{t.id}</span>
                          {turmaLocks > 0 && (
                            <span className={`inline-flex items-center gap-0.5 text-[10px] ${selectedTurma.id === t.id ? 'text-amber-300' : 'text-amber-700'}`}>
                              <Lock className="w-2.5 h-2.5" />
                              {turmaLocks}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Aviso de aulas não alocadas (se houver) */}
              {timetable.unplaced.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <span>Aulas pendentes de encaixe ({timetable.audit.unplacedCount}) — clique em Regerar Horário ou ajuste turnos na aba Planilha:</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-1.5">
                    {timetable.unplaced.map((u, idx) => (
                      <div key={idx} className="bg-white border border-rose-200 rounded-lg px-3 py-2">
                        <span className="font-bold">{u.turma} · {u.disciplina}</span> ({u.professor}) — {u.aulasFaltantes} aula(s)
                        <div className="text-[11px] text-rose-700 mt-0.5">{u.motivo}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Barra de Validação em Tempo Real: Choques do Técnico + Blocos Fechados + Primeiras Aulas */}
              {realtimeValidation && realtimeValidation.tecnicoTeachers.length > 0 && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs transition-colors ${
                    realtimeValidation.valid
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50/80 border-rose-200 text-rose-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {realtimeValidation.valid ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <span className="font-bold">
                        {realtimeValidation.valid
                          ? 'Validação em tempo real do Técnico: 100% íntegra'
                          : 'Validação em tempo real: inconsistência detectada no Técnico'}
                      </span>
                      <span className="text-[11px] opacity-85 tabular-nums">
                        · {realtimeValidation.clashes.length} choque(s)
                        · {realtimeValidation.closedBlockErrorsCount === 0 ? 'Blocos fechados OK' : `${realtimeValidation.closedBlockErrorsCount} bloco(s) quebrado(s)`}
                        · {realtimeValidation.firstPeriodViolationsCount === 0 ? 'Primeiras aulas OK' : `${realtimeValidation.firstPeriodViolationsCount} fora das 1ªs aulas`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRealtimeDetails((v) => !v)}
                      className="text-[11px] font-bold underline underline-offset-2 cursor-pointer"
                    >
                      {showRealtimeDetails ? 'Ocultar detalhes' : `Ver ${realtimeValidation.tecnicoTeachers.length} docente(s) técnico(s)`}
                    </button>
                  </div>

                  {(!realtimeValidation.valid || showRealtimeDetails) && (
                    <div className="mt-2.5 pt-2.5 border-t border-black/10 space-y-2">
                      {realtimeValidation.clashes.length > 0 && (
                        <div className="space-y-1">
                          {realtimeValidation.clashes.map((c, idx) => (
                            <div key={idx} className="text-[11px] font-semibold text-rose-800">
                              • {c.message}
                            </div>
                          ))}
                        </div>
                      )}
                      {realtimeValidation.firstPeriodViolations.length > 0 && (
                        <div className="text-[11px] font-semibold text-amber-900">
                          • Fora das primeiras aulas (PV/Eletiva/OE): {realtimeValidation.firstPeriodViolations.join('; ')}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {realtimeValidation.tecnicoTeachers.map((tt) => (
                          <button
                            key={tt.professor}
                            type="button"
                            onClick={() => {
                              setSelectedTeacherId(tt.professor);
                              setSubTab('professores');
                            }}
                            className={`text-left rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
                              tt.status === 'ERROR_CLASH' || tt.status === 'ERROR_GAP' || tt.status === 'ERROR_SHIFT'
                                ? 'bg-white border-rose-300 text-rose-950 hover:bg-rose-50'
                                : tt.status === 'WARNING_EXTRA_DAYS'
                                ? 'bg-white border-amber-300 text-amber-950 hover:bg-amber-50'
                                : 'bg-white/90 border-emerald-200 text-slate-800 hover:bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-bold text-[11px]">
                              <span className="truncate">{tt.professor}</span>
                              <span className="tabular-nums text-[10px] opacity-80 shrink-0">
                                {tt.hasFixedShift ? `Turno ${tt.shift}` : `${tt.daysUsed}d · ${tt.totalGaps} jan.`}
                              </span>
                            </div>
                            <div className="text-[10px] opacity-85 truncate mt-0.5">{tt.summary}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Grade da Turma Selecionada */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-sm font-bold text-slate-900">Turma {selectedTurma.id}</span>
                    <span className="text-xs text-slate-500 ml-2">
                      · {selectedTurma.segment === 'EFAF' ? 'Ensino Fundamental II (07:00–14:00)' : 'Ensino Médio (14:20–21:20)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500 tabular-nums">
                      {timetable.slots.filter((s) => s.turma === selectedTurma.id).length} aulas/sem
                    </span>
                    {(() => {
                      const turmaSlots = timetable.slots.filter((s) => s.turma === selectedTurma.id && s.kind !== 'ALMOCO');
                      const lockedCount = turmaSlots.filter((s) => s.locked).length;
                      const allLocked = turmaSlots.length > 0 && lockedCount === turmaSlots.length;
                      return (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleTurmaAllLocks(selectedTurma.id, !allLocked)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md border cursor-pointer transition-colors ${
                              allLocked
                                ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {allLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            {allLocked ? 'Destravar Turma' : 'Travar Turma Toda'}
                          </button>
                          {lockedCount > 0 && !allLocked && (
                            <button
                              type="button"
                              onClick={() => toggleTurmaAllLocks(selectedTurma.id, false)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                            >
                              <Unlock className="w-3 h-3" />
                              Limpar ({lockedCount})
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left min-w-[780px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-2.5 w-36 border-r border-slate-200">Horário</th>
                        {DAYS.map((d) => (
                          <th key={d.id} className="px-3 py-2.5 border-r last:border-r-0 border-slate-200">
                            {d.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {PERIODS_TIMELINE.filter((p) => {
                        if (p.tipo === 'intervalo') {
                          return selectedTurma.segment === 'EFAF' ? p.id === 'int1' : p.id === 'int2';
                        }
                        if (p.tipo === 'refeicao') {
                          return selectedTurma.segment === 'EFAF' ? p.id === 'almoco' : p.id === 'jantar';
                        }
                        return selectedTurma.allowedPeriods.includes(p.id as NumericPeriodId);
                      }).map((p) => {
                        if (p.tipo === 'intervalo' || p.tipo === 'refeicao') {
                          return (
                            <tr key={String(p.id)} className="bg-slate-50/80 text-slate-500">
                              <td className="px-3 py-1.5 border-r border-slate-200 font-medium tabular-nums">
                                <div>{p.rotulo}</div>
                                <div className="text-[10px] text-slate-400">{p.horario}</div>
                              </td>
                              <td colSpan={5} className="px-3 py-1.5 text-center text-[11px] font-medium">
                                {p.tipo === 'refeicao'
                                  ? `${p.rotulo} (${p.horario}) · Tutoria / Intervalo Dirigido docente`
                                  : `${p.rotulo} (${p.horario})`}
                              </td>
                            </tr>
                          );
                        }

                        const numId = p.id as NumericPeriodId;
                        return (
                          <tr key={numId} className="hover:bg-slate-50/40">
                            <td className="px-3 py-2.5 border-r border-slate-200 bg-slate-50/40 align-top">
                              <div className="font-bold text-slate-800 tabular-nums">{p.rotulo}</div>
                              <div className="text-[11px] text-slate-500 tabular-nums">{p.horario}</div>
                            </td>
                            {DAYS.map((d) => {
                              const slot = timetable.slots.find(
                                (s) => s.turma === selectedTurma.id && s.dia === d.id && s.periodoId === numId
                              );
                              const isSelectedOrigin =
                                swapOrigin?.dia === d.id && swapOrigin?.periodoId === numId;
                              const slotKey = `${selectedTurma.id}|${d.id}|${numId}`;
                              const hasRealtimeError = realtimeErrorSlotKeys.has(slotKey);
                              const swapSim = swapOrigin && !isSelectedOrigin ? swapSimulationMap.get(`${d.id}|${numId}`) : undefined;
                              const swapHighlightClass = swapSim
                                ? swapSim.severity === 'ok'
                                  ? 'ring-2 ring-emerald-400/90'
                                  : swapSim.severity === 'warning'
                                  ? 'ring-2 ring-amber-400'
                                  : 'opacity-55 ring-1 ring-rose-300'
                                : '';

                              return (
                                <td
                                  key={d.id}
                                  title={swapSim ? swapSim.reason : hasRealtimeError ? 'Inconsistência detectada pela validação em tempo real' : undefined}
                                  onClick={() => handleTurmaCellClick(d.id, numId)}
                                  className={`p-1.5 border-r last:border-r-0 border-slate-200 align-top transition-all ${
                                    selectedTurma.allowedPeriods.includes(numId) ? 'cursor-pointer' : ''
                                  }`}
                                >
                                  {slot ? (
                                    <div
                                      className={`group relative rounded-lg border px-2.5 py-2 min-h-[54px] flex flex-col justify-between transition-all ${getSlotStyle(
                                        slot
                                      )} ${
                                        isSelectedOrigin
                                          ? 'ring-2 ring-slate-900 shadow-sm'
                                          : hasRealtimeError
                                          ? 'ring-2 ring-rose-500'
                                          : slot.locked
                                          ? 'ring-2 ring-amber-500 border-amber-500 shadow-xs'
                                          : swapHighlightClass || 'hover:brightness-97'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-1">
                                        <span className="font-bold text-[11px] leading-tight">
                                          {slot.disciplina}
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          {(slot.isDoubleStart || slot.isDoubleEnd) && (
                                            <span className="text-[10px] font-bold opacity-75 tabular-nums">
                                              {slot.isDoubleStart ? '2x ↓' : '2x ↑'}
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={(e) => toggleSlotLock(slot, e)}
                                            title={
                                              slot.locked
                                                ? 'Aula travada — clique para destravar'
                                                : 'Travar aula no lugar ao regerar o horário'
                                            }
                                            className={`p-0.5 rounded transition-all cursor-pointer ${
                                              slot.locked
                                                ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                                                : 'text-slate-500/60 opacity-60 group-hover:opacity-100 hover:bg-black/10 hover:text-slate-900'
                                            }`}
                                          >
                                            {slot.locked ? (
                                              <Lock className="w-3 h-3" />
                                            ) : (
                                              <Unlock className="w-3 h-3" />
                                            )}
                                          </button>
                                        </div>
                                      </div>
                                      <div className="flex items-center justify-between gap-1 mt-1 text-[10px] opacity-85">
                                        <span className="truncate font-medium">{slot.professor}</span>
                                        {(slot.sala || slot.isTecnico) && (
                                          <span className="font-bold tabular-nums shrink-0">
                                            {slot.sala || (slot.isTecnico ? 'TEC' : '')}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      className={`rounded-lg border border-dashed min-h-[54px] flex items-center justify-center text-[11px] text-slate-400 ${
                                        swapSim
                                          ? swapSim.severity === 'ok'
                                            ? 'border-emerald-400 bg-emerald-50/50 text-emerald-700 font-semibold'
                                            : swapSim.severity === 'warning'
                                            ? 'border-amber-400 bg-amber-50/50 text-amber-800'
                                            : 'border-rose-200 bg-rose-50/30 text-rose-400 opacity-65'
                                          : 'border-slate-200'
                                      }`}
                                    >
                                      {swapSim?.severity === 'ok' ? 'Mover aqui' : 'Vago'}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 2: GRADE POR PROFESSOR */}
          {subTab === 'professores' && timetable && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Lista lateral de Professores */}
              <div className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-3 border-b border-slate-200 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={teacherSearch}
                      onChange={(e) => setTeacherSearch(e.target.value)}
                      placeholder="Buscar docente ou área..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                    />
                  </div>
                  <select
                    value={teacherShiftFilter}
                    onChange={(e) => setTeacherShiftFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700 font-medium"
                  >
                    <option value="ALL">Todos os turnos ({teachers.length})</option>
                    {Object.values(SHIFT_DEFINITIONS).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
                  {filteredTeachers.map((t) => {
                    const active = selectedTeacher?.id === t.id;
                    const lunchRec = timetable.audit.lunchCompliance.details.find((d) => d.professor === t.id);
                    const teacherLocks = lockedStats.byTeacher.get(t.id) || 0;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTeacherId(t.id)}
                        className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                          active ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs truncate">{t.id}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {teacherLocks > 0 && (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${
                                  active ? 'text-amber-300' : 'text-amber-700'
                                }`}
                                title={`${teacherLocks} aula(s) travada(s)`}
                              >
                                <Lock className="w-2.5 h-2.5" />
                                {teacherLocks}
                              </span>
                            )}
                            <span className={`text-[11px] tabular-nums font-semibold ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                              {t.totalAulas}a
                            </span>
                          </div>
                        </div>
                        <div className={`text-[11px] mt-0.5 flex items-center justify-between ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                          <span className="truncate">{t.shift} · {t.area}</span>
                          {!lunchRec?.allDaysOk && (
                            <span className="text-rose-500 font-bold">Almoço!</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Horário Individual do Professor */}
              {selectedTeacher && (
                <div className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {selectedTeacher.id}{' '}
                        {selectedTeacher.isPaac && (
                          <span className="text-xs font-semibold text-indigo-700 ml-1">· PAAC (ATPCA 6ª–7ª e 8ª–9ª)</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {SHIFT_DEFINITIONS[selectedTeacher.shift].label} · {AREA_LABELS[selectedTeacher.area]} ·{' '}
                        <span className="tabular-nums font-medium">{selectedTeacher.totalAulas} aulas/sem</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
                      <div className="text-right space-y-1">
                        {(() => {
                          const tecLive = realtimeValidation?.tecnicoTeachers.find(
                            (x) => x.professor === selectedTeacher.id
                          );
                          if (tecLive) {
                            const isErr =
                              tecLive.status === 'ERROR_CLASH' ||
                              tecLive.status === 'ERROR_GAP' ||
                              tecLive.status === 'ERROR_SHIFT';
                            return (
                              <div
                                className={`text-[11px] font-bold ${
                                  isErr
                                    ? 'text-rose-700'
                                    : tecLive.status === 'WARNING_EXTRA_DAYS'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {tecLive.summary}
                              </div>
                            );
                          }
                          const grp = getAtpcaGroupForArea(selectedTeacher.area);
                          const atpcaDay = grp ? atpcaDays[grp] : undefined;
                          return `ATPCG: Seg · ATPCA: ${
                            selectedTeacher.participatesAtpca && atpcaDay
                              ? DAYS.find((d) => d.id === atpcaDay)?.short || '—'
                              : 'N/A'
                          } · Alinhamento: Sex`;
                        })()}
                      </div>
                      {(() => {
                        const profSlots = timetable.slots.filter(
                          (s) => s.professor === selectedTeacher.id && s.kind !== 'ALMOCO'
                        );
                        const lockedCount = profSlots.filter((s) => s.locked).length;
                        const allLocked = profSlots.length > 0 && lockedCount === profSlots.length;
                        return (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleTeacherAllLocks(selectedTeacher.id, !allLocked)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md border cursor-pointer transition-colors ${
                                allLocked
                                  ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {allLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              {allLocked ? 'Destravar Docente' : 'Travar Docente'}
                            </button>
                            {lockedCount > 0 && !allLocked && (
                              <button
                                type="button"
                                onClick={() => toggleTeacherAllLocks(selectedTeacher.id, false)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                              >
                                <Unlock className="w-3 h-3" />
                                Limpar ({lockedCount})
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left min-w-[720px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="px-3 py-2 w-32 border-r border-slate-200">Horário</th>
                          {DAYS.map((d) => (
                            <th key={d.id} className="px-3 py-2 border-r last:border-r-0 border-slate-200">
                              {d.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {PERIODS_TIMELINE.filter((p) => {
                          if (p.tipo === 'intervalo') return false;
                          const def = SHIFT_DEFINITIONS[selectedTeacher.shift];
                          if (p.id === 'almoco' || p.id === 'jantar') {
                            return def.mealSlot === p.id;
                          }
                          return def.periods.includes(p.id as NumericPeriodId);
                        }).map((p) => (
                          <tr key={String(p.id)} className={p.tipo === 'refeicao' ? 'bg-slate-50/70' : ''}>
                            <td className="px-3 py-2 border-r border-slate-200 bg-slate-50/40 align-top">
                              <div className="font-bold text-slate-800 tabular-nums">{p.short}</div>
                              <div className="text-[10px] text-slate-500 tabular-nums">{p.horario}</div>
                            </td>
                            {DAYS.map((d) => {
                              const slot = timetable.slots.find(
                                (s) => s.professor === selectedTeacher.id && s.dia === d.id && s.periodoId === p.id
                              );
                              return (
                                <td key={d.id} className="p-1.5 border-r last:border-r-0 border-slate-200 align-top">
                                  {slot ? (
                                    <div
                                      className={`group rounded-lg border px-2 py-1.5 min-h-[42px] transition-all ${getSlotStyle(
                                        slot
                                      )} ${
                                        slot.locked ? 'ring-2 ring-amber-500 border-amber-500 shadow-xs' : ''
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-1">
                                        <div className="font-bold text-[11px] leading-tight">
                                          {slot.turma === 'INSTITUCIONAL'
                                            ? slot.disciplina
                                            : slot.turma.startsWith('ELETIVA_EM_EXTRA')
                                            ? 'ELETIVA EM (Mista)'
                                            : `${slot.turma} · ${slot.disciplina}`}
                                        </div>
                                        {slot.kind !== 'ALMOCO' && (
                                          <button
                                            type="button"
                                            onClick={(e) => toggleSlotLock(slot, e)}
                                            title={
                                              slot.locked
                                                ? 'Horário travado — clique para destravar'
                                                : 'Travar este horário no lugar ao regerar'
                                            }
                                            className={`p-0.5 rounded shrink-0 transition-all cursor-pointer ${
                                              slot.locked
                                                ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                                                : 'text-slate-500/60 opacity-60 group-hover:opacity-100 hover:bg-black/10 hover:text-slate-900'
                                            }`}
                                          >
                                            {slot.locked ? (
                                              <Lock className="w-3 h-3" />
                                            ) : (
                                              <Unlock className="w-3 h-3" />
                                            )}
                                          </button>
                                        )}
                                      </div>
                                      {slot.turma !== 'INSTITUCIONAL' &&
                                        (slot.sala || slot.kind !== 'AULA') && (
                                          <div className="text-[10px] opacity-80 mt-0.5 font-semibold">
                                            {slot.sala ? `Sala: ${slot.sala}` : slot.kind}
                                          </div>
                                        )}
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-slate-400 px-2 py-2 text-center">
                                      —
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}

                        {/* Linha resumo de Almoço / Jantar próximo ao horário dos alunos */}
                        <tr className="bg-emerald-50/50 border-t-2 border-slate-200">
                          <td className="px-3 py-2 border-r border-slate-200 font-bold text-slate-800 text-[11px]">
                            <div className="flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-emerald-700" />
                              <span>Refeição (grade)</span>
                            </div>
                          </td>
                          {DAYS.map((d) => {
                            const lunchInfo = timetable.audit.lunchCompliance.details.find(
                              (x) => x.professor === selectedTeacher.id
                            )?.perDay[d.id];
                            return (
                              <td key={d.id} className="px-2.5 py-2 border-r last:border-r-0 border-slate-200 text-[11px] tabular-nums">
                                {lunchInfo ? (
                                  <div className={lunchInfo.ok ? 'text-emerald-800 font-semibold' : 'text-rose-700 font-bold'}>
                                    <div>{lunchInfo.windowLabel} ({lunchInfo.maxContinuousFreeMin}m)</div>
                                    {lunchInfo.eatsMinutes > 0 && lunchInfo.eatenActivityKind && (
                                      <div className="text-[10px] font-medium text-amber-700">
                                        -{lunchInfo.eatsMinutes}m {lunchInfo.eatenActivityKind === 'INTERVALO_DIRIGIDO' ? 'Int.Dir.' : lunchInfo.eatenActivityKind}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  '—'
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 3: CONFIGURAÇÃO, TURNOS E HORÁRIO DOS ALUNOS */}
          {subTab === 'config' && (
            <div className="space-y-5">
              {/* Bloco 1: Regras e Dias de ATPCA */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900">Preferências do Solver</div>
                    <button
                      type="button"
                      onClick={() => runSolverWithConfig()}
                      className="px-2.5 py-1 text-[11px] font-bold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      Aplicar e Regerar
                    </button>
                  </div>
                  <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Priorizar aulas duplas</div>
                      <div className="text-[11px] text-slate-500">Agrupa cargas de 2, 3, 4 e 5 aulas em pares consecutivos.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferDoubles}
                      onChange={(e) => setPreferDoubles(e.target.checked)}
                      className="w-4 h-4 accent-slate-900 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Evitar LP e Matemática pura na Quinta e Sexta</div>
                      <div className="text-[11px] text-slate-500">Concentra Língua Portuguesa e Matemática de segunda a quarta.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={avoidPureLpMatThuFri}
                      onChange={(e) => setAvoidPureLpMatThuFri(e.target.checked)}
                      className="w-4 h-4 accent-slate-900 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Concentrar Itinerário Técnico nos mesmos dias</div>
                      <div className="text-[11px] text-slate-500">Agrupa as aulas técnicas em Terça, Quarta e Quinta ao máximo.</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={clusterTecnicoDays}
                      onChange={(e) => setClusterTecnicoDays(e.target.checked)}
                      className="w-4 h-4 accent-slate-900 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 py-1.5 border-t border-slate-100 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Usar Salas Ambientes na grade</div>
                      <div className="text-[11px] text-slate-500">
                        Desmarque para gerar e exibir o horário sem distribuição de Salas Ambientes (e sem restrição de capacidade/exclusividade de sala).
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={useSalasAmbientes}
                      onChange={(e) => handleToggleUseSalasAmbientes(e.target.checked)}
                      className="w-4 h-4 accent-slate-900 cursor-pointer"
                    />
                  </label>

                  <div className={`pt-2 border-t border-slate-100 space-y-2.5 ${!useSalasAmbientes ? 'opacity-50 pointer-events-none' : ''}`}>
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        Salas do Itinerário Técnico (1AT, 1BT, 2AT, 2B, 3AT)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Escolha se as turmas técnicas usam salas livres por afinidade, 1 única sala ou 2 salas fixas. Professores técnicos ficam em blocos fechados no mínimo de dias (exceto quando configurados com turno fixo T1/T2/T3). Nas turmas técnicas, Projeto de Vida, Eletiva e Orientação de Estudos (Mat/Port) são alocadas nas primeiras aulas do dia.
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      {(
                        [
                          { id: 'LIVRE', label: 'Livre por afinidade', desc: 'Qualquer sala compatível' },
                          { id: 'UMA_SALA', label: '1 sala fixa', desc: 'Todas na mesma sala' },
                          { id: 'DUAS_SALAS', label: '2 salas fixas', desc: 'Divide entre 2 salas' },
                        ] as Array<{ id: TecnicoRoomMode; label: string; desc: string }>
                      ).map((opt) => {
                        const active = tecnicoRoomMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setTecnicoRoomMode(opt.id)}
                            className={`text-left px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <div className="font-bold text-[11px]">{opt.label}</div>
                            <div className={`text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {tecnicoRoomMode !== 'LIVRE' && (() => {
                      const activeRooms = normalizeSalasConfig(salasAmbientes);
                      const resolvedIds = resolveTecnicoRoomIds(activeRooms, {
                        tecnicoRoomMode,
                        tecnicoRoomId,
                        tecnicoRoomId2,
                      });
                      const id1 = resolvedIds[0] || '';
                      const id2 = resolvedIds[1] || '';
                      const room1Obj = activeRooms.find((r) => r.id === id1);
                      const room2Obj = activeRooms.find((r) => r.id === id2);
                      const totalCap =
                        (room1Obj?.capacidadeSimultanea || 1) +
                        (tecnicoRoomMode === 'DUAS_SALAS' && room2Obj ? room2Obj.capacidadeSimultanea : 0);
                      const totalTecAulas = allocations
                        .filter((a) => !a.isEletiva && a.isTecnico)
                        .reduce((acc, a) => acc + a.aulas, 0);
                      const minDias = Math.max(1, Math.ceil(totalTecAulas / (7 * Math.max(1, totalCap))));
                      const anyExcl = Boolean(room1Obj?.exclusiva || (tecnicoRoomMode === 'DUAS_SALAS' && room2Obj?.exclusiva));
                      return (
                        <div className="flex flex-col gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700">
                              {tecnicoRoomMode === 'UMA_SALA' ? 'Sala única do Técnico:' : 'Sala 1 do Técnico:'}
                            </span>
                            <select
                              value={id1}
                              onChange={(e) => {
                                const next1 = e.target.value;
                                setTecnicoRoomId(next1);
                                if (tecnicoRoomMode === 'DUAS_SALAS' && next1 === id2) {
                                  const alt = activeRooms.find((r) => r.id !== next1)?.id;
                                  if (alt) setTecnicoRoomId2(alt);
                                }
                              }}
                              className="text-xs font-semibold bg-white border border-slate-300 rounded px-2.5 py-1 text-slate-900 max-w-[260px]"
                            >
                              {activeRooms.map((rm) => (
                                <option key={rm.id} value={rm.id}>
                                  {rm.id} — {rm.nome}
                                </option>
                              ))}
                            </select>
                          </div>

                          {tecnicoRoomMode === 'DUAS_SALAS' && (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-700">Sala 2 do Técnico:</span>
                              <select
                                value={id2}
                                onChange={(e) => setTecnicoRoomId2(e.target.value)}
                                className="text-xs font-semibold bg-white border border-slate-300 rounded px-2.5 py-1 text-slate-900 max-w-[260px]"
                              >
                                {activeRooms
                                  .filter((rm) => rm.id !== id1 || activeRooms.length === 1)
                                  .map((rm) => (
                                    <option key={rm.id} value={rm.id}>
                                      {rm.id} — {rm.nome}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}

                          {totalTecAulas > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Carga técnica atual: <strong className="text-slate-700 tabular-nums">{totalTecAulas}</strong> aulas/semana ({tecnicoRoomMode === 'DUAS_SALAS' ? '70 horários em 2 salas' : '35 horários em 1 sala'}). Mínimo de{' '}
                              <strong className="text-slate-700 tabular-nums">{minDias}</strong> dia(s) úteis sem sobreposição.
                              {anyExcl && (
                                <span className="text-amber-700 font-medium">
                                  {' '}Atenção: sala marcada como exclusiva pode disputar horário com disciplinas próprias.
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold text-slate-900">Dias da ATPCA (3 Grupos Unificados)</div>
                    {distinctAtpcaWarning && (
                      <span className="text-[11px] font-bold text-rose-700">Escolha dias distintos</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Ciências da Natureza, Tecnologia e Matemática realizam ATPCA juntos. Cada grupo tem 2 sessões (6ª–7ª manhã e 8ª–9ª tarde), com o PAAC participando de ambas.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5">
                    {(['CN_MAT', 'LGG', 'CH'] as AtpcaGroupId[]).map((grp) => (
                      <div key={grp} className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2">
                        <span className="text-xs font-semibold text-slate-800">{ATPCA_GROUP_LABELS[grp]}</span>
                        <select
                          value={atpcaDays[grp] || 'terca'}
                          onChange={(e) => setAtpcaDays((prev) => ({ ...prev, [grp]: e.target.value as DayId }))}
                          className="text-xs font-medium bg-slate-50 border border-slate-200 rounded px-2 py-1"
                        >
                          <option value="terca">Terça</option>
                          <option value="quarta">Quarta</option>
                          <option value="quinta">Quinta</option>
                          <option value="sexta">Sexta</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bloco 2: Cadastro de Salas Ambientes da Escola (16 salas pré-carregadas) */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        Cadastro de Salas Ambientes ({salasAmbientes.filter((s) => s.ativa).length} ativas ·{' '}
                        {salasAmbientes.reduce((acc, s) => acc + (s.ativa ? s.capacidadeSimultanea : 0), 0)} vagas simultâneas)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        As 16 Salas Ambientes da EE Clóvis de Lucca vêm pré-carregadas com afinidade temática. Salas marcadas como Exclusiva (ex: 17 ED. FÍSICA) reservam o espaço somente para as disciplinas listadas.
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleUseSalasAmbientes(!useSalasAmbientes)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer transition-colors ${
                        useSalasAmbientes
                          ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                          : 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                      }`}
                    >
                      {useSalasAmbientes ? 'Desativar Salas Ambientes' : 'Reativar Salas Ambientes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const restored = DEFAULT_SALAS_AMBIENTES.map((s) => ({
                          ...s,
                          areasPreferenciais: [...s.areasPreferenciais],
                          disciplinasPreferenciais: [...s.disciplinasPreferenciais],
                        }));
                        setSalasAmbientes(restored);
                        setSalaDiscDrafts({});
                        showAppToast('As 16 Salas Ambientes padrão da escola foram restauradas.', 'info');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      Restaurar 16 Salas Padrão
                    </button>
                    <button
                      type="button"
                      onClick={() => runSolverWithConfig()}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                    >
                      Aplicar e Regerar Horário
                    </button>
                  </div>
                </div>
                {!useSalasAmbientes && (
                  <div className="px-4 py-3 bg-amber-50/70 border-b border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Salas Ambientes desativadas:</strong> o gerador não atribui salas nem aplica restrições de capacidade/exclusividade. Seu cadastro de salas abaixo permanece salvo caso queira reativar depois.
                    </span>
                  </div>
                )}

                {/* Linha inline para adicionar nova Sala Ambiente */}
                <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-end text-xs">
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Código / Sigla</label>
                    <input
                      type="text"
                      value={newSalaId}
                      onChange={(e) => setNewSalaId(e.target.value.toUpperCase())}
                      placeholder="Ex: 18 LAB"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-semibold uppercase"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Descrição</label>
                    <input
                      type="text"
                      value={newSalaNome}
                      onChange={(e) => setNewSalaNome(e.target.value)}
                      placeholder="Ex: Sala 18 · Robótica"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Tipo</label>
                    <select
                      value={newSalaTipo}
                      onChange={(e) => setNewSalaTipo(e.target.value as SalaAmbienteTipo)}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                    >
                      <option value="TEMATICA">Temática</option>
                      <option value="INFORMATICA">Informática</option>
                      <option value="LABORATORIO">Laboratório</option>
                      <option value="QUADRA">Quadra</option>
                      <option value="MULTIPLA">Múltipla</option>
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Disciplinas Preferenciais (vírgula)
                    </label>
                    <input
                      type="text"
                      value={newSalaDiscs}
                      onChange={(e) => setNewSalaDiscs(e.target.value.toUpperCase())}
                      placeholder="Ex: TEC E INOVAÇÃO, ROBÓTICA"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs uppercase"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center gap-2">
                    <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={newSalaExclusiva}
                        onChange={(e) => setNewSalaExclusiva(e.target.checked)}
                        className="accent-slate-900 cursor-pointer"
                      />
                      Excl.
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const cleanId = newSalaId.trim().toUpperCase();
                        if (!cleanId) {
                          showAppToast('Informe o código/sigla da Sala Ambiente.', 'warning');
                          return;
                        }
                        if (salasAmbientes.some((s) => s.id === cleanId)) {
                          showAppToast(`Já existe uma sala cadastrada com o código "${cleanId}".`, 'warning');
                          return;
                        }
                        const discs = newSalaDiscs
                          .split(',')
                          .map((d) => d.trim().toUpperCase())
                          .filter(Boolean);
                        const added: SalaAmbienteConfig = {
                          id: cleanId,
                          nome: newSalaNome.trim() || `Sala ${cleanId}`,
                          tipo: newSalaTipo,
                          areasPreferenciais: newSalaAreas.length > 0 ? newSalaAreas : ['OUTRAS'],
                          disciplinasPreferenciais: discs,
                          exclusiva: newSalaExclusiva,
                          ativa: true,
                          capacidadeSimultanea: Math.max(1, Math.min(6, newSalaCap)),
                        };
                        setSalasAmbientes((prev) => [...prev, added].sort((a, b) => a.id.localeCompare(b.id, 'pt-BR')));
                        setSelectedSalaId(added.id);
                        setNewSalaId('');
                        setNewSalaNome('');
                        setNewSalaDiscs('');
                        setNewSalaExclusiva(false);
                        setNewSalaCap(1);
                        showAppToast(`Sala "${added.id}" adicionada ao cadastro.`, 'success');
                      }}
                      className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs min-w-[960px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 text-left">
                        <th className="px-3 py-2 text-center w-14">Ativa</th>
                        <th className="px-3 py-2 w-28">Sala</th>
                        <th className="px-3 py-2 w-56">Descrição</th>
                        <th className="px-3 py-2 w-32">Tipo</th>
                        <th className="px-3 py-2">Áreas Preferenciais</th>
                        <th className="px-3 py-2 w-64">Disciplinas Preferenciais</th>
                        <th className="px-2 py-2 text-center w-20">Exclusiva</th>
                        <th className="px-2 py-2 text-center w-16">Cap.</th>
                        <th className="px-2 py-2 text-center w-16">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {salasAmbientes.map((sala) => {
                        const discText =
                          salaDiscDrafts[sala.id] !== undefined
                            ? salaDiscDrafts[sala.id]
                            : sala.disciplinasPreferenciais.join(', ');
                        return (
                          <tr key={sala.id} className={sala.ativa ? 'hover:bg-slate-50/70' : 'bg-slate-50/90 opacity-60'}>
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={sala.ativa}
                                onChange={(e) => {
                                  const nextAtiva = e.target.checked;
                                  if (!nextAtiva && salasAmbientes.filter((x) => x.ativa).length <= 1) {
                                    showAppToast('Mantenha pelo menos 1 Sala Ambiente ativa.', 'warning');
                                    return;
                                  }
                                  setSalasAmbientes((prev) =>
                                    prev.map((x) => (x.id === sala.id ? { ...x, ativa: nextAtiva } : x))
                                  );
                                }}
                                className="accent-slate-900 cursor-pointer"
                              />
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-900 tabular-nums">{sala.id}</td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={sala.nome}
                                onChange={(e) =>
                                  setSalasAmbientes((prev) =>
                                    prev.map((x) => (x.id === sala.id ? { ...x, nome: e.target.value } : x))
                                  )
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <select
                                value={sala.tipo}
                                onChange={(e) =>
                                  setSalasAmbientes((prev) =>
                                    prev.map((x) =>
                                      x.id === sala.id ? { ...x, tipo: e.target.value as SalaAmbienteTipo } : x
                                    )
                                  )
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                              >
                                <option value="TEMATICA">Temática</option>
                                <option value="INFORMATICA">Informática</option>
                                <option value="LABORATORIO">Laboratório</option>
                                <option value="QUADRA">Quadra</option>
                                <option value="MULTIPLA">Múltipla</option>
                              </select>
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap gap-1">
                                {(['LGG', 'MAT', 'CN', 'CH', 'TEC', 'OUTRAS'] as KnowledgeAreaId[]).map((ar) => {
                                  const on = sala.areasPreferenciais.includes(ar);
                                  return (
                                    <button
                                      key={ar}
                                      type="button"
                                      onClick={() =>
                                        setSalasAmbientes((prev) =>
                                          prev.map((x) => {
                                            if (x.id !== sala.id) return x;
                                            const nextAreas = on
                                              ? x.areasPreferenciais.filter((k) => k !== ar)
                                              : [...x.areasPreferenciais, ar];
                                            return { ...x, areasPreferenciais: nextAreas };
                                          })
                                        )
                                      }
                                      className={`px-1.5 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                                        on
                                          ? 'bg-slate-900 text-white'
                                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                                      }`}
                                    >
                                      {ar}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={discText}
                                onChange={(e) =>
                                  setSalaDiscDrafts((prev) => ({
                                    ...prev,
                                    [sala.id]: e.target.value.toUpperCase(),
                                  }))
                                }
                                onBlur={() => {
                                  const raw = salaDiscDrafts[sala.id];
                                  if (raw === undefined) return;
                                  const parsedList = raw
                                    .split(',')
                                    .map((d) => d.trim().toUpperCase())
                                    .filter(Boolean);
                                  setSalasAmbientes((prev) =>
                                    prev.map((x) =>
                                      x.id === sala.id ? { ...x, disciplinasPreferenciais: parsedList } : x
                                    )
                                  );
                                  setSalaDiscDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[sala.id];
                                    return next;
                                  });
                                }}
                                placeholder="Ex: MATEMÁTICA, FÍSICA"
                                className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-[11px] uppercase"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={sala.exclusiva}
                                onChange={(e) =>
                                  setSalasAmbientes((prev) =>
                                    prev.map((x) => (x.id === sala.id ? { ...x, exclusiva: e.target.checked } : x))
                                  )
                                }
                                className="accent-slate-900 cursor-pointer"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="number"
                                min={1}
                                max={6}
                                value={sala.capacidadeSimultanea}
                                onChange={(e) => {
                                  const v = Math.max(1, Math.min(6, Number(e.target.value || 1)));
                                  setSalasAmbientes((prev) =>
                                    prev.map((x) => (x.id === sala.id ? { ...x, capacidadeSimultanea: v } : x))
                                  );
                                }}
                                className="w-12 px-1.5 py-1 border border-slate-200 rounded text-center tabular-nums bg-white"
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  if (salasAmbientes.length <= 1) {
                                    showAppToast('É necessário manter pelo menos 1 Sala Ambiente.', 'warning');
                                    return;
                                  }
                                  setSalasAmbientes((prev) => prev.filter((x) => x.id !== sala.id));
                                }}
                                title="Remover sala"
                                className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bloco 2B: Regras de Salas Obrigatórias por Disciplina (Plataforma / Informática) */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      Regras Obrigatórias de Sala por Disciplina ({regrasSalas.filter((r) => r.ativa).length} ativas)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Diferencie disciplinas com 100% das aulas em salas específicas (ex: Inglês em 10/11 INFO) das que exigem cota semanal por turma (ex: Matemática 1–2 aulas/semana em 10/11 INFO).
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRegrasSalas(
                          DEFAULT_REGRAS_SALA_DISCIPLINA.map((r) => ({
                            ...r,
                            disciplinas: [...r.disciplinas],
                            salaIds: [...r.salaIds],
                          }))
                        );
                        setRegraDiscDrafts({});
                        showAppToast('Regras padrão de Informática (Inglês 100% e Matemática 1–2/sem) restauradas.', 'info');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      Restaurar Regras Padrão
                    </button>
                    <button
                      type="button"
                      onClick={() => runSolverWithConfig()}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                    >
                      Aplicar e Regerar Horário
                    </button>
                  </div>
                </div>

                {/* Nova regra inline */}
                <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-end text-xs">
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Nome da Regra</label>
                    <input
                      type="text"
                      value={newRegraNome}
                      onChange={(e) => setNewRegraNome(e.target.value)}
                      placeholder="Ex: Redação · 1 aula/sem INFO"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Disciplina(s) exata(s) (vírgula)
                    </label>
                    <input
                      type="text"
                      value={newRegraDiscs}
                      onChange={(e) => setNewRegraDiscs(e.target.value.toUpperCase())}
                      placeholder="Ex: REDAÇÃO E LEITURA"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs uppercase"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Modo</label>
                    <select
                      value={newRegraModo}
                      onChange={(e) => setNewRegraModo(e.target.value as RegraSalaModo)}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                    >
                      <option value="TODAS">100% das aulas</option>
                      <option value="POR_SEMANA">Aulas/semana por turma</option>
                    </select>
                  </div>
                  <div className="md:col-span-2 flex items-center gap-1.5">
                    {newRegraModo === 'POR_SEMANA' ? (
                      <>
                        <div className="flex-1">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Mín</label>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={newRegraMin}
                            onChange={(e) => {
                              const v = Math.max(1, Math.min(10, Number(e.target.value || 1)));
                              setNewRegraMin(v);
                              if (newRegraMax < v) setNewRegraMax(v);
                            }}
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs text-center tabular-nums"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Máx</label>
                          <input
                            type="number"
                            min={newRegraMin}
                            max={15}
                            value={newRegraMax}
                            onChange={(e) =>
                              setNewRegraMax(Math.max(newRegraMin, Math.min(15, Number(e.target.value || newRegraMin))))
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-xs text-center tabular-nums"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-slate-500 pb-1.5">Todas as aulas</div>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={() => {
                        const discs = newRegraDiscs
                          .split(',')
                          .map((d) => d.trim().toUpperCase())
                          .filter(Boolean);
                        if (discs.length === 0) {
                          showAppToast('Informe pelo menos uma disciplina para a regra.', 'warning');
                          return;
                        }
                        if (newRegraSalaIds.length === 0) {
                          showAppToast('Selecione pelo menos uma sala destino.', 'warning');
                          return;
                        }
                        const id = `regra-${Date.now()}`;
                        const nova: RegraSalaDisciplina = {
                          id,
                          nome: newRegraNome.trim() || `${discs[0]} · ${newRegraModo === 'TODAS' ? '100%' : `${newRegraMin}-${newRegraMax}a/sem`}`,
                          disciplinas: discs,
                          exactMatch: true,
                          salaIds: [...newRegraSalaIds],
                          modo: newRegraModo,
                          minAulasSemana: newRegraModo === 'POR_SEMANA' ? newRegraMin : 1,
                          maxAulasSemana: newRegraModo === 'POR_SEMANA' ? newRegraMax : 10,
                          ativa: true,
                        };
                        setRegrasSalas((prev) => [...prev, nova]);
                        setNewRegraNome('');
                        setNewRegraDiscs('');
                        showAppToast('Regra obrigatória de sala adicionada.', 'success');
                      }}
                      className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Regra
                    </button>
                  </div>
                  <div className="md:col-span-12 flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">Salas permitidas:</span>
                    {salasAmbientes
                      .filter((s) => s.ativa)
                      .map((s) => {
                        const checked = newRegraSalaIds.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() =>
                              setNewRegraSalaIds((prev) =>
                                checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                              )
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                              checked
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {s.id}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {regrasSalas.map((regra) => {
                    const discDraft =
                      regraDiscDrafts[regra.id] !== undefined
                        ? regraDiscDrafts[regra.id]
                        : regra.disciplinas.join(', ');
                    return (
                      <div
                        key={regra.id}
                        className={`px-4 py-3 flex flex-col gap-2.5 text-xs ${regra.ativa ? 'bg-white' : 'bg-slate-50 opacity-60'}`}
                      >
                        <div className="flex flex-wrap items-center gap-3 justify-between">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={regra.ativa}
                              onChange={(e) =>
                                setRegrasSalas((prev) =>
                                  prev.map((x) => (x.id === regra.id ? { ...x, ativa: e.target.checked } : x))
                                )
                              }
                              className="accent-slate-900 cursor-pointer shrink-0"
                            />
                            <input
                              type="text"
                              value={regra.nome}
                              onChange={(e) =>
                                setRegrasSalas((prev) =>
                                  prev.map((x) => (x.id === regra.id ? { ...x, nome: e.target.value } : x))
                                )
                              }
                              className="font-bold text-slate-900 px-2 py-1 border border-slate-200 rounded bg-white text-xs flex-1 min-w-[200px]"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={regra.modo}
                              onChange={(e) =>
                                setRegrasSalas((prev) =>
                                  prev.map((x) =>
                                    x.id === regra.id ? { ...x, modo: e.target.value as RegraSalaModo } : x
                                  )
                                )
                              }
                              className="px-2 py-1 border border-slate-200 rounded bg-white text-xs font-semibold"
                            >
                              <option value="TODAS">Todas as aulas (100%)</option>
                              <option value="POR_SEMANA">Aulas/semana por turma</option>
                            </select>

                            {regra.modo === 'POR_SEMANA' && (
                              <div className="flex items-center gap-1 tabular-nums">
                                <span className="text-[11px] text-slate-500">Mín:</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={10}
                                  value={regra.minAulasSemana}
                                  onChange={(e) => {
                                    const v = Math.max(1, Math.min(10, Number(e.target.value || 1)));
                                    setRegrasSalas((prev) =>
                                      prev.map((x) =>
                                        x.id === regra.id
                                          ? { ...x, minAulasSemana: v, maxAulasSemana: Math.max(v, x.maxAulasSemana) }
                                          : x
                                      )
                                    );
                                  }}
                                  className="w-12 px-1.5 py-1 border border-slate-200 rounded text-center bg-white"
                                />
                                <span className="text-[11px] text-slate-500 ml-1">Máx:</span>
                                <input
                                  type="number"
                                  min={regra.minAulasSemana}
                                  max={15}
                                  value={regra.maxAulasSemana}
                                  onChange={(e) => {
                                    const v = Math.max(
                                      regra.minAulasSemana,
                                      Math.min(15, Number(e.target.value || regra.minAulasSemana))
                                    );
                                    setRegrasSalas((prev) =>
                                      prev.map((x) => (x.id === regra.id ? { ...x, maxAulasSemana: v } : x))
                                    );
                                  }}
                                  className="w-12 px-1.5 py-1 border border-slate-200 rounded text-center bg-white"
                                />
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => setRegrasSalas((prev) => prev.filter((x) => x.id !== regra.id))}
                              title="Remover regra"
                              className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pl-6">
                          <div className="flex items-center gap-1.5 min-w-[240px] flex-1">
                            <span className="text-[11px] font-semibold text-slate-500 shrink-0">Disciplinas:</span>
                            <input
                              type="text"
                              value={discDraft}
                              onChange={(e) =>
                                setRegraDiscDrafts((prev) => ({
                                  ...prev,
                                  [regra.id]: e.target.value.toUpperCase(),
                                }))
                              }
                              onBlur={() => {
                                const raw = regraDiscDrafts[regra.id];
                                if (raw === undefined) return;
                                const parsedList = raw
                                  .split(',')
                                  .map((d) => d.trim().toUpperCase())
                                  .filter(Boolean);
                                setRegrasSalas((prev) =>
                                  prev.map((x) => (x.id === regra.id ? { ...x, disciplinas: parsedList } : x))
                                );
                                setRegraDiscDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[regra.id];
                                  return next;
                                });
                              }}
                              className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-[11px] uppercase"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[11px] font-semibold text-slate-500 mr-1">Salas:</span>
                            {salasAmbientes
                              .filter((s) => s.ativa)
                              .map((s) => {
                                const on = regra.salaIds.includes(s.id);
                                return (
                                  <button
                                    key={s.id}
                                    type="button"
                                    onClick={() =>
                                      setRegrasSalas((prev) =>
                                        prev.map((x) => {
                                          if (x.id !== regra.id) return x;
                                          const nextIds = on
                                            ? x.salaIds.filter((id) => id !== s.id)
                                            : [...x.salaIds, s.id];
                                          return { ...x, salaIds: nextIds };
                                        })
                                      )
                                    }
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                                      on
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {s.id}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {regrasSalas.length === 0 && (
                    <div className="px-4 py-4 text-xs text-slate-500">
                      Nenhuma regra obrigatória ativa. Adicione uma regra acima ou restaure as regras padrão.
                    </div>
                  )}
                </div>
              </div>

              {/* Bloco 3: Horário dos Alunos (Editável por Turma) */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">Horário dos Alunos (Períodos Permitidos por Turma)</div>
                    <div className="text-[11px] text-slate-500">
                      Padrão 2026 ativo (EFAF: 1ª–7ª · EM: 8ª–14ª). Clique nos números para alterar caso deseje ampliar ou deslocar turnos.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTurmas((prev) =>
                        prev.map((t) => ({
                          ...t,
                          allowedPeriods: t.segment === 'EFAF' ? [...EFAF_DEFAULT_PERIODS] : [...EM_DEFAULT_PERIODS],
                        }))
                      )
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                  >
                    Restaurar Padrão 2026
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs min-w-[780px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                        <th className="px-3 py-2 text-left w-28 border-r border-slate-200">Turma</th>
                        {NUMERIC_PERIODS.map((p) => (
                          <th key={p} className="px-1.5 py-2 text-center tabular-nums">
                            {p}ª
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {turmas.map((t) => (
                        <tr key={t.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-1.5 font-bold text-slate-800 border-r border-slate-200">
                            {t.id} <span className="text-[10px] font-normal text-slate-400">({t.segment})</span>
                          </td>
                          {NUMERIC_PERIODS.map((p) => {
                            const active = t.allowedPeriods.includes(p);
                            return (
                              <td key={p} className="p-1 text-center">
                                <button
                                  type="button"
                                  onClick={() => toggleTurmaPeriod(t.id, p)}
                                  className={`w-7 h-7 rounded text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                                    active
                                      ? 'bg-slate-900 text-white'
                                      : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                                  }`}
                                >
                                  {p}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bloco 3: Professores, Turnos e Áreas */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">Docentes, Turnos Fixos de Trabalho e Participações</div>
                    <div className="text-[11px] text-slate-500">
                      Turnos fixos diários (exceto Técnico): T1 (07h–16h), T2 (12h20–21h21) e T3 (08h50–17h50). Marque PAAC para docentes presentes em ambos os horários da ATPCA.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => runSolverWithConfig()}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    Aplicar e Regerar Horário
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs min-w-[880px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 text-left">
                        <th className="px-3 py-2">Docente</th>
                        <th className="px-3 py-2 text-right tabular-nums">EFAF</th>
                        <th className="px-3 py-2 text-right tabular-nums">EM</th>
                        <th className="px-3 py-2 text-right tabular-nums">Total</th>
                        <th className="px-3 py-2">Área</th>
                        <th className="px-3 py-2">Turno Fixo</th>
                        <th className="px-2 py-2 text-center">PAAC</th>
                        <th className="px-2 py-2 text-center">ATPCG</th>
                        <th className="px-2 py-2 text-center">ATPCA</th>
                        <th className="px-2 py-2 text-center">Alinh.</th>
                        <th className="px-2 py-2 text-center">Tut/Int</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {teachers.map((t) => (
                        <tr key={t.id} className={t.shiftIncompatibilityWarning ? 'bg-amber-50/50' : 'hover:bg-slate-50/70'}>
                          <td className="px-3 py-2 font-bold text-slate-800">
                            <div>{t.id}</div>
                            {t.shiftIncompatibilityWarning && (
                              <div className="mt-1 space-y-1">
                                <div className="text-[10px] font-normal text-amber-800 max-w-xs">{t.shiftIncompatibilityWarning}</div>
                                {t.shift === 'T2' && t.efafAulas > 10 && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickBalanceOverflowTeacher(t.id)}
                                    className="px-2 py-0.5 text-[10px] font-bold bg-amber-900 text-white rounded hover:bg-amber-800 cursor-pointer"
                                  >
                                    Transferir 1 turma EFAF (2a) p/ colega T1
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{t.efafAulas}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{t.emAulas}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{t.totalAulas}</td>
                          <td className="px-3 py-2">
                            <select
                              value={t.area}
                              onChange={(e) => updateTeacherField(t.id, 'area', e.target.value as KnowledgeAreaId)}
                              className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                            >
                              {(Object.keys(AREA_LABELS) as KnowledgeAreaId[]).map((a) => (
                                <option key={a} value={a}>
                                  {a}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={t.shift}
                              onChange={(e) => updateTeacherField(t.id, 'shift', e.target.value as WorkShiftId)}
                              className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                            >
                              {Object.values(SHIFT_DEFINITIONS).map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={t.isPaac}
                              disabled={t.shift === 'TECNICO'}
                              onChange={(e) => updateTeacherField(t.id, 'isPaac', e.target.checked)}
                              className="accent-slate-900 cursor-pointer disabled:opacity-30"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={t.participatesAtpcg}
                              onChange={(e) => updateTeacherField(t.id, 'participatesAtpcg', e.target.checked)}
                              className="accent-slate-900 cursor-pointer"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={t.participatesAtpca}
                              onChange={(e) => updateTeacherField(t.id, 'participatesAtpca', e.target.checked)}
                              className="accent-slate-900 cursor-pointer"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={t.participatesAlinhamento}
                              onChange={(e) => updateTeacherField(t.id, 'participatesAlinhamento', e.target.checked)}
                              className="accent-slate-900 cursor-pointer"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={t.participatesTutoria && t.participatesIntervaloDirigido}
                              onChange={(e) => {
                                updateTeacherField(t.id, 'participatesTutoria', e.target.checked);
                                updateTeacherField(t.id, 'participatesIntervaloDirigido', e.target.checked);
                              }}
                              className="accent-slate-900 cursor-pointer"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bloco 4: Atribuições do Técnico (Editável caso queira nomear/dividir docentes técnicos) */}
              {allocations.some((a) => a.isTecnico) && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <div className="text-sm font-bold text-slate-900">Atribuições do Itinerário Técnico (Editável)</div>
                    <div className="text-[11px] text-slate-500">
                      Nomeie ou redistribua os docentes técnicos abaixo antes de regerar o horário.
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 p-4">
                    {allocations
                      .filter((a) => a.isTecnico)
                      .map((a) => (
                        <div key={a.id} className="border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-900 truncate">{a.turma} · {a.disciplina}</span>
                            <span className="font-bold tabular-nums text-sky-700 shrink-0">{a.aulas}a</span>
                          </div>
                          <input
                            type="text"
                            value={a.professor}
                            onChange={(e) => updateAllocationProfessor(a.id, e.target.value)}
                            className="text-xs px-2 py-1 border border-slate-200 rounded bg-slate-50 font-medium"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 4: AUDITORIA DE REGRAS */}
          {subTab === 'auditoria' && timetable && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Checklist Institucional de Restrições</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {[
                    {
                      ok: timetable.audit.unplacedCount === 0 && timetable.audit.teacherConflicts.length === 0 && timetable.audit.turmaConflicts.length === 0,
                      title: 'Alocação integral sem choques de horário',
                      detail: `${timetable.audit.totalPlacedAulas}/${timetable.audit.totalExpectedAulas} aulas · ${timetable.audit.teacherConflicts.length} conflitos docentes · ${timetable.audit.turmaConflicts.length} conflitos turmas`,
                    },
                    {
                      ok: timetable.audit.doubleLessonRatio >= 85,
                      title: 'Máximo de aulas duplas consecutivas',
                      detail: `${timetable.audit.doubleLessonRatio}% das aulas elegíveis em blocos duplos (${timetable.audit.actualDoubleAulas}/${timetable.audit.eligibleDoubleAulas})`,
                    },
                    {
                      ok: timetable.audit.lunchCompliance.ok === timetable.audit.lunchCompliance.total,
                      title: 'Almoço/jantar corrido de 60 min (próximo ao horário dos alunos)',
                      detail: `${timetable.audit.lunchCompliance.ok}/${timetable.audit.lunchCompliance.total} docentes com 60 min corridos · ${
                        timetable.audit.lunchCompliance.formacaoTrimmedCount === 0
                          ? '0 ajustes em ATPCG/ATPCA/Alinhamento'
                          : `${timetable.audit.lunchCompliance.formacaoTrimmedCount} ajuste(s) de 10m em formação`
                      } · 0 cortes em aula`,
                    },
                    {
                      ok: (() => {
                        if (tecnicoRoomMode === 'LIVRE') return timetable.audit.tecnicoDaysUsed.length <= 4;
                        const activeS = normalizeSalasConfig(salasAmbientes);
                        const resIds = resolveTecnicoRoomIds(activeS, {
                          tecnicoRoomMode,
                          tecnicoRoomId,
                          tecnicoRoomId2,
                        });
                        const cap = resIds.reduce(
                          (sum, id) => sum + (activeS.find((x) => x.id === id)?.capacidadeSimultanea || 1),
                          0
                        );
                        const totalTec = allocations
                          .filter((a) => !a.isEletiva && a.isTecnico)
                          .reduce((acc, a) => acc + a.aulas, 0);
                        const minRequired = Math.max(4, Math.ceil(totalTec / (7 * Math.max(1, cap))));
                        return timetable.audit.tecnicoDaysUsed.length <= minRequired;
                      })(),
                      title: 'Aulas do Técnico concentradas nos mesmos dias',
                      detail: `Dias utilizados: ${timetable.audit.tecnicoDaysUsed.map((d) => `${DAYS.find((x) => x.id === d)?.short} (${timetable.audit.tecnicoLessonsByDay[d]}a)`).join(' · ')}`,
                    },
                    ...(timetable.audit.tecnicoTeacherCompliance &&
                    (timetable.audit.tecnicoTeacherCompliance.total > 0 ||
                      (timetable.audit.tecnicoTeacherCompliance.exemptFixedShiftProfs?.length || 0) > 0)
                      ? [
                          {
                            ok: timetable.audit.tecnicoTeacherCompliance.ok === timetable.audit.tecnicoTeacherCompliance.total,
                            title: 'Professores Técnicos em blocos fechados (exceto turno fixo)',
                            detail: (() => {
                              const tc = timetable.audit.tecnicoTeacherCompliance;
                              const base =
                                tc.total > 0
                                  ? `${tc.ok}/${tc.total} docentes sem turno fixo em blocos fechados (${tc.totalDaysUsed}/${tc.totalMinDaysPossible} dias · ${tc.totalGaps} janelas) · ${tc.details
                                      .map(
                                        (dt) =>
                                          `${dt.professor}: ${dt.daysUsed}d (${dt.dayBreakdown
                                            .map((b) => `${DAYS.find((x) => x.id === b.dia)?.short} ${b.aulas}a`)
                                            .join('+')})`
                                      )
                                      .join(' · ')}`
                                  : 'Todos os docentes técnicos possuem turno fixo (exceção da regra).';
                              const exempt = tc.exemptFixedShiftProfs || [];
                              return exempt.length > 0
                                ? `${base} · Exceção (turno fixo): ${exempt.join(', ')}`
                                : base;
                            })(),
                          },
                        ]
                      : []),
                    ...(timetable.audit.tecnicoFirstPeriodsCompliance &&
                    timetable.audit.tecnicoFirstPeriodsCompliance.total > 0
                      ? [
                          {
                            ok:
                              timetable.audit.tecnicoFirstPeriodsCompliance.ok ===
                              timetable.audit.tecnicoFirstPeriodsCompliance.total,
                            title: 'Primeiras aulas do dia no Técnico (PV, Eletiva, OE Mat e OE Port)',
                            detail:
                              timetable.audit.tecnicoFirstPeriodsCompliance.violations.length === 0
                                ? `${timetable.audit.tecnicoFirstPeriodsCompliance.ok}/${timetable.audit.tecnicoFirstPeriodsCompliance.total} aulas nas primeiras aulas do dia (${timetable.audit.tecnicoFirstPeriodsCompliance.turmasChecked.join(', ')}).`
                                : `${timetable.audit.tecnicoFirstPeriodsCompliance.ok}/${timetable.audit.tecnicoFirstPeriodsCompliance.total} conformes · Fora das primeiras aulas: ${timetable.audit.tecnicoFirstPeriodsCompliance.violations.join('; ')}`,
                          },
                        ]
                      : []),
                    {
                      ok: timetable.audit.atpcgCompliance.ok === timetable.audit.atpcgCompliance.total,
                      title: 'ATPCG na Segunda (2 últimas da manhã + 2 primeiras da tarde)',
                      detail: `${timetable.audit.atpcgCompliance.ok}/${timetable.audit.atpcgCompliance.total} docentes · ${timetable.audit.atpcgCompliance.morningCount} em 6ª–7ª e ${timetable.audit.atpcgCompliance.afternoonCount} em 8ª–9ª`,
                    },
                    {
                      ok: timetable.audit.atpcaDistinctDaysOk,
                      title: 'ATPCA unificado (CN+MAT+TEC juntos) em 3 dias diferentes',
                      detail: Object.entries(timetable.audit.atpcaByGroup)
                        .map(
                          ([grp, info]) =>
                            `${grp === 'CN_MAT' ? 'CN/MAT/TEC' : grp}: ${
                              DAYS.find((d) => d.id === info.day)?.short
                            } (6ª–7ª: ${info.morningCount} · 8ª–9ª: ${info.afternoonCount})`
                        )
                        .join(' · '),
                    },
                    {
                      ok:
                        timetable.audit.paacCompliance.total === 0 ||
                        timetable.audit.paacCompliance.ok === timetable.audit.paacCompliance.total,
                      title: 'PAACs presentes em ambos os horários da ATPCA (6ª–7ª e 8ª–9ª)',
                      detail:
                        timetable.audit.paacCompliance.details.length > 0
                          ? timetable.audit.paacCompliance.details
                              .map(
                                (p) =>
                                  `${p.professor} (${DAYS.find((d) => d.id === p.day)?.short}): ${
                                    p.ok ? '6ª–7ª e 8ª–9ª OK' : `6ª–7ª=${p.in67 ? 'OK' : 'FALTA'} / 8ª–9ª=${p.in89 ? 'OK' : 'FALTA'}`
                                  }`
                              )
                              .join(' · ')
                          : 'Nenhum PAAC configurado.',
                    },
                    {
                      ok: timetable.audit.fixedShiftCompliance.ok === timetable.audit.fixedShiftCompliance.total,
                      title: 'Turno de trabalho fixo diário (exceto Técnico)',
                      detail:
                        timetable.audit.fixedShiftCompliance.violations.length === 0
                          ? `${timetable.audit.fixedShiftCompliance.ok}/${timetable.audit.fixedShiftCompliance.total} docentes regulares 100% dentro do turno fixo semanal.`
                          : `${timetable.audit.fixedShiftCompliance.ok}/${timetable.audit.fixedShiftCompliance.total} conformes · Pendência: ${timetable.audit.fixedShiftCompliance.violations.join('; ')}`,
                    },
                    {
                      ok: timetable.audit.alinhamentoCompliance.ok === timetable.audit.alinhamentoCompliance.total,
                      title: 'Alinhamento Geral na Sexta-feira (1 aula: 7ª manhã ou 8ª tarde)',
                      detail: `${timetable.audit.alinhamentoCompliance.ok}/${timetable.audit.alinhamentoCompliance.total} docentes · ${timetable.audit.alinhamentoCompliance.sexta7Count} na 7ª e ${timetable.audit.alinhamentoCompliance.sexta8Count} na 8ª`,
                    },
                    {
                      ok:
                        timetable.audit.tutoriaCompliance.ok === timetable.audit.tutoriaCompliance.total &&
                        (timetable.audit.intervaloDirigidoCompliance.ok ===
                          timetable.audit.intervaloDirigidoCompliance.total ||
                          timetable.audit.lunchCompliance.ok === timetable.audit.lunchCompliance.total),
                      title: 'Tutoria (1x) + Intervalo Dirigido (1x) no almoço/jantar dos alunos',
                      detail: (() => {
                        const waived = timetable.audit.intervaloDirigidoCompliance.waivedProfs || [];
                        const base = `Tutoria ${timetable.audit.tutoriaCompliance.ok}/${timetable.audit.tutoriaCompliance.total} · Int. Dirigido ${timetable.audit.intervaloDirigidoCompliance.ok}/${timetable.audit.intervaloDirigidoCompliance.total}`;
                        return waived.length > 0
                          ? `${base} · Dispensado p/ garantir almoço corrido (60m): ${waived.join(', ')}`
                          : base;
                      })(),
                    },
                    {
                      ok: !useSalasAmbientes
                        ? true
                        : timetable.audit.roomConflicts.length === 0 &&
                          timetable.audit.roomCompliance.unroutedCount === 0,
                      title: 'Salas Ambientes sem choques e com afinidade temática',
                      detail: !useSalasAmbientes
                        ? 'Salas Ambientes desativadas nesta grade (nenhuma sala atribuída ou exigida).'
                        : timetable.audit.roomConflicts.length === 0
                        ? `${timetable.audit.roomCompliance.assignedCount}/${timetable.audit.roomCompliance.totalRegularCount} aulas distribuídas nas ${salasAmbientes.filter((s) => s.ativa).length} salas ativas sem choques simultâneos.`
                        : `${timetable.audit.roomConflicts.length} conflito(s) de sala · ${timetable.audit.roomCompliance.unroutedCount} aula(s) sem sala.`,
                    },
                    ...(timetable.audit.roomRuleCompliance || []).map((rc) => ({
                      ok: rc.ok,
                      title: rc.nome,
                      detail:
                        rc.modo === 'TODAS'
                          ? `${rc.aulasInTargetRooms}/${rc.totalAulasMatched} aulas em ${rc.salaIds.join('/')} (${rc.turmasComMinOk}/${rc.turmasTotais} turmas 100%)${rc.violations.length > 0 ? ` · Pendência: ${rc.violations.slice(0, 3).join('; ')}` : ''}`
                          : `${rc.turmasComMinOk}/${rc.turmasTotais} turmas dentro da cota semanal (${rc.aulasInTargetRooms}/${rc.totalAulasMatched} aulas em ${rc.salaIds.join('/')})${rc.violations.length > 0 ? ` · Pendência: ${rc.violations.slice(0, 3).join('; ')}` : ''}`,
                    })),
                  ].map((item, idx) => (
                    <div key={idx} className="border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5">
                      {item.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Ocupação Semanal e Grade por Sala Ambiente */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      Mapa de Ocupação e Horário por Sala Ambiente
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {useSalasAmbientes
                        ? 'Selecione uma Sala Ambiente abaixo para inspecionar quais turmas e professores a utilizam em cada aula de segunda a sexta.'
                        : 'As Salas Ambientes estão desativadas para esta grade.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                    {useSalasAmbientes ? (
                      <span>
                        {timetable.audit.roomCompliance.assignedCount} aulas alocadas em{' '}
                        {timetable.audit.roomCompliance.utilizationByRoom.filter((r) => r.slotsCount > 0).length} salas
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleUseSalasAmbientes(true)}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        Ativar Salas Ambientes
                      </button>
                    )}
                  </div>
                </div>
                {!useSalasAmbientes ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    Nenhuma Sala Ambiente atribuída. Ative novamente quando quiser distribuir as aulas pelas salas da escola.
                  </div>
                ) : (
                <>

                <div className="p-3 border-b border-slate-200 flex flex-wrap gap-1.5">
                  {timetable.audit.roomCompliance.utilizationByRoom.map((rm) => {
                    const active = selectedSalaId === rm.sala;
                    return (
                      <button
                        key={rm.sala}
                        type="button"
                        onClick={() => setSelectedSalaId(rm.sala)}
                        className={`px-2.5 py-1.5 text-xs font-bold rounded-md tabular-nums cursor-pointer transition-colors border ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : rm.conflictCount > 0
                            ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {rm.sala}{' '}
                        <span className={`font-normal ml-1 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                          ({rm.slotsCount}a)
                        </span>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const activeRoomMeta =
                    salasAmbientes.find((r) => r.id === selectedSalaId) || salasAmbientes[0] || DEFAULT_SALAS_AMBIENTES[0];
                  const activeRoomId = activeRoomMeta.id;
                  return (
                    <div className="overflow-x-auto">
                      <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900">{activeRoomMeta.nome}</span>
                        <span className="text-slate-500">
                          {activeRoomMeta.exclusiva ? 'Uso exclusivo das disciplinas configuradas' : 'Prioridade temática com remanejamento livre'} · Capacidade:{' '}
                          <strong className="tabular-nums">{activeRoomMeta.capacidadeSimultanea}</strong> turma(s)
                        </span>
                      </div>
                      <table className="w-full border-collapse text-left min-w-[740px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <th className="px-3 py-2 w-32 border-r border-slate-200">Horário</th>
                            {DAYS.map((d) => (
                              <th key={d.id} className="px-3 py-2 border-r last:border-r-0 border-slate-200">
                                {d.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {PERIODS_TIMELINE.filter((p) => p.tipo === 'aula').map((p) => {
                            const numId = p.id as NumericPeriodId;
                            return (
                              <tr key={numId} className="hover:bg-slate-50/40">
                                <td className="px-3 py-2 border-r border-slate-200 bg-slate-50/40 align-top">
                                  <div className="font-bold text-slate-800 tabular-nums">{p.rotulo}</div>
                                  <div className="text-[10px] text-slate-500 tabular-nums">{p.horario}</div>
                                </td>
                                {DAYS.map((d) => {
                                  const roomSlots = timetable.slots.filter(
                                    (s) =>
                                      s.kind === 'AULA' &&
                                      s.sala === activeRoomId &&
                                      s.dia === d.id &&
                                      s.periodoId === numId
                                  );
                                  const hasCollision = roomSlots.length > activeRoomMeta.capacidadeSimultanea;
                                  return (
                                    <td key={d.id} className="p-1.5 border-r last:border-r-0 border-slate-200 align-top">
                                      {roomSlots.length > 0 ? (
                                        <div className="space-y-1">
                                          {roomSlots.map((rs) => (
                                            <div
                                              key={rs.id}
                                              className={`rounded-md border px-2 py-1.5 ${
                                                hasCollision
                                                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                                                  : getSlotStyle(rs)
                                              }`}
                                            >
                                              <div className="font-bold text-[11px] leading-tight">
                                                {rs.turma} · {rs.disciplina}
                                              </div>
                                              <div className="text-[10px] opacity-80 mt-0.5">{rs.professor}</div>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <div className="text-[11px] text-slate-400 py-2 text-center">Livre</div>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
                </>
                )}
              </div>

              {/* Tabela Completa de Janela de Almoço / Jantar Próximo aos Alunos por Professor */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <div className="text-sm font-bold text-slate-900">Verificação Diária de Almoço / Jantar Corrido de 60 Min (constando na grade)</div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs min-w-[780px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 text-left">
                        <th className="px-3 py-2">Docente</th>
                        <th className="px-3 py-2">Turno</th>
                        {DAYS.map((d) => (
                          <th key={d.id} className="px-3 py-2">
                            {d.short}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {timetable.audit.lunchCompliance.details.map((row) => (
                        <tr key={row.professor} className="hover:bg-slate-50/60">
                          <td className="px-3 py-2 font-bold text-slate-800">{row.professor}</td>
                          <td className="px-3 py-2 text-slate-500">{row.shift}</td>
                          {DAYS.map((d) => {
                            const cell = row.perDay[d.id];
                            return (
                              <td
                                key={d.id}
                                className={`px-3 py-2 ${cell.ok ? 'text-emerald-800' : 'text-rose-700 font-bold bg-rose-50/40'}`}
                              >
                                <div>{cell.windowLabel} ({cell.maxContinuousFreeMin}m)</div>
                                {(cell.hasTutoria || cell.hasIntervaloDirigido || (cell.eatsMinutes > 0 && cell.eatenActivityKind)) && (
                                  <div className="text-[10px] text-slate-500">
                                    {cell.hasTutoria ? 'Tutoria ' : ''}
                                    {cell.hasIntervaloDirigido ? 'Int.Dir. ' : ''}
                                    {cell.eatsMinutes > 0 && cell.eatenActivityKind ? (
                                      <span className="text-amber-700 font-semibold">
                                        (-{cell.eatsMinutes}m {cell.eatenActivityKind === 'INTERVALO_DIRIGIDO' ? 'Int.Dir.' : cell.eatenActivityKind})
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 5: INTEGRAÇÃO FINAL AO HORÁRIOS PEI */}
          {subTab === 'integracao' && (
            <div className="space-y-5">
              {!timetable ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-600">
                  Gere uma grade horária primeiro para simular e aplicar a integração com o Horários PEI.
                </div>
              ) : (
                <>
                  {/* Cabeçalho de Simulação Segura (Dry-Run) & Controles */}
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-slate-900">
                            Integração Final com Horários PEI, Docentes e Usuários
                          </h2>
                        </div>
                        <p className="text-xs text-slate-500 max-w-3xl">
                          Teste tudo primeiro em modo de simulação (somente leitura, sem alterar nem destruir o banco de dados). Ao clicar em aplicar, um backup automático completo da grade e dos docentes atuais é salvo antes da publicação. Nenhuma conta de usuário é apagada automaticamente.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isLoadingPreview}
                          onClick={() => runIntegrationPreview()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPreview ? 'animate-spin' : ''}`} />
                          {isLoadingPreview ? 'Simulando...' : 'Testar Simulação (Sem Gravar)'}
                        </button>

                        {integrationPreview?.backupMeta?.exists && (
                          <button
                            type="button"
                            disabled={isRestoringBackup || isApplyingIntegration}
                            onClick={() => {
                              setConfirmRestoreOpen((v) => !v);
                              setConfirmApplyOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restaurar Backup Anterior
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={!integrationPreview || isApplyingIntegration || isLoadingPreview}
                          onClick={() => {
                            setConfirmApplyOpen((v) => !v);
                            setConfirmRestoreOpen(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                        >
                          <Database className="w-3.5 h-3.5" />
                          Aplicar ao Horários PEI
                        </button>
                      </div>
                    </div>

                    {integrationSuccessBanner && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>{integrationSuccessBanner}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIntegrationSuccessBanner(null)}
                          className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Confirmação Inline de Aplicação */}
                    {confirmApplyOpen && integrationPreview && (
                      <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-3">
                        <div className="text-xs font-bold text-slate-900">
                          Confirmar publicação da nova grade no Horários PEI?
                        </div>
                        <p className="text-xs text-slate-600">
                          Serão publicados <strong className="tabular-nums">{integrationPreview.summary.totalSlots}</strong> horários semanais (com <strong className="tabular-nums">{integrationPreview.summary.totalSalas}</strong> Salas Ambientes sincronizadas), <strong className="tabular-nums">{integrationPreview.summary.totalProfessores}</strong> docentes (com áreas e turnos PEI) e <strong className="tabular-nums">{integrationPreview.summary.indisponibilidadeSlotsBloqueados}</strong> bloqueios automáticos de fora de expediente. Os dados atuais ({integrationPreview.summary.existingCacheCount} horários) serão salvos em backup automático antes da troca.
                        </p>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-xs text-slate-700">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={atualizarVinculosUsuarios}
                              onChange={(e) => setAtualizarVinculosUsuarios(e.target.checked)}
                              className="accent-slate-900 cursor-pointer"
                            />
                            <span>Atualizar vínculo docente nas contas já existentes</span>
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={atualizarCargosPaac}
                              onChange={(e) => setAtualizarCargosPaac(e.target.checked)}
                              className="accent-slate-900 cursor-pointer"
                            />
                            <span>Ajustar cargo PAAC nas contas já existentes</span>
                          </label>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isApplyingIntegration}
                            onClick={handleApplyIntegrationToPei}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            {isApplyingIntegration ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            {isApplyingIntegration ? 'Publicando e salvando backup...' : 'Confirmar e Publicar Agora'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmApplyOpen(false)}
                            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Confirmação Inline de Restauração de Backup */}
                    {confirmRestoreOpen && integrationPreview?.backupMeta?.exists && (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2.5">
                        <div className="text-xs font-bold text-amber-950">
                          Restaurar backup anterior do Horários PEI?
                        </div>
                        <p className="text-xs text-amber-900">
                          Backup salvo em{' '}
                          <strong>
                            {integrationPreview.backupMeta.backupAt
                              ? new Date(integrationPreview.backupMeta.backupAt).toLocaleString('pt-BR')
                              : 'data anterior'}
                          </strong>{' '}
                          por {integrationPreview.backupMeta.backupBy || 'Direção'} ({integrationPreview.backupMeta.cacheCount} registros).
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isRestoringBackup}
                            onClick={handleRestoreIntegrationBackup}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-800 rounded-lg hover:bg-amber-900 disabled:opacity-50 cursor-pointer"
                          >
                            {isRestoringBackup ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                            {isRestoringBackup ? 'Restaurando...' : 'Confirmar Restauração'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreOpen(false)}
                            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {integrationPreview && (
                    <>
                      {/* KPIs do Resultado da Simulação */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                          <div className="text-[11px] font-medium text-slate-500">Grade Horários PEI</div>
                          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                            {integrationPreview.summary.totalSlots} slots
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            {integrationPreview.summary.regularAulasSlots} aulas · {integrationPreview.summary.eletivaSlots} elet. ·{' '}
                            {integrationPreview.summary.formacaoSlots} ATPC/Alinh. · {integrationPreview.summary.mealAndTutoriaSlots} ref./tut.
                          </div>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                          <div className="text-[11px] font-medium text-slate-500">Docentes, Salas &amp; Turnos</div>
                          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                            {integrationPreview.summary.totalProfessores} docentes · {integrationPreview.summary.totalSalas} salas
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            {integrationPreview.summary.totalTurmas} turmas · {integrationPreview.summary.indisponibilidadeSlotsBloqueados} bloqueios de turno
                          </div>
                        </div>

                        <div className="bg-white border border-rose-200 rounded-xl px-4 py-3">
                          <div className="text-[11px] font-medium text-rose-700">Usuários para DELETAR</div>
                          <div className="text-xl font-bold text-rose-800 tabular-nums mt-0.5">
                            {integrationPreview.usuariosDiff.toDelete.length}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            Docentes sem atribuição na nova grade
                          </div>
                        </div>

                        <div className="bg-white border border-emerald-200 rounded-xl px-4 py-3">
                          <div className="text-[11px] font-medium text-emerald-700">Novos Usuários para CRIAR</div>
                          <div className="text-xl font-bold text-emerald-800 tabular-nums mt-0.5">
                            {integrationPreview.usuariosDiff.toCreate.length}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            Docentes novos ou ainda sem usuário vinculado
                          </div>
                        </div>
                      </div>

                      {/* Passo 1: Mapeamento Opcional de Códigos da Planilha -> Professores Reais */}
                      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              1. Vincular Códigos da Planilha aos Professores Reais
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Associe códigos como <code className="bg-slate-100 px-1 rounded">LETRAS 01 P</code> ou{' '}
                              <code className="bg-slate-100 px-1 rounded">MAT 02</code> aos nomes reais no Horários PEI e Usuários. As listas abaixo recalculam automaticamente sem tocar no banco.
                            </div>
                          </div>
                          {integrationPreview.usuariosDiff.unmappedTeachersCount > 0 && (
                            <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 tabular-nums">
                              {integrationPreview.usuariosDiff.unmappedTeachersCount} docente(s) ainda com código genérico
                            </div>
                          )}
                        </div>

                        <div className="overflow-x-auto max-h-[380px]">
                          <table className="w-full border-collapse text-xs min-w-[780px]">
                            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 text-left">
                              <tr>
                                <th className="px-3 py-2">Código na Planilha</th>
                                <th className="px-3 py-2">Turno / Área</th>
                                <th className="px-3 py-2 text-right tabular-nums">Aulas</th>
                                <th className="px-3 py-2">Nome Final no Horários PEI (Selecionar ou Digitar)</th>
                                <th className="px-3 py-2">Situação em Usuários</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {teachers.map((t) => {
                                const currentMapped = teacherNameMap[t.id] || '';
                                const effectiveName = (currentMapped || t.id).toUpperCase();
                                const matchedUser = integrationPreview.usuariosDiff.matched.find(
                                  (m) => m.professorNomeNovo.toUpperCase() === effectiveName
                                );
                                const knownNamesList = Array.from(
                                  new Set([
                                    ...integrationPreview.existingCadProfsCatalog.map((p) => p.nome.toUpperCase()),
                                    ...integrationPreview.existingUsersCatalog
                                      .map((u) => (u.professorVinculado || '').toUpperCase())
                                      .filter((v) => v && v !== '__SEM_VINCULO__'),
                                  ])
                                ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

                                return (
                                  <tr key={t.id} className="hover:bg-slate-50/70">
                                    <td className="px-3 py-2 font-bold text-slate-900">
                                      {t.id}{' '}
                                      {t.isPaac && (
                                        <span className="text-[10px] font-semibold text-indigo-700 ml-1">PAAC</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-slate-600">
                                      {t.shift} · {t.area}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{t.totalAulas}a</td>
                                    <td className="px-3 py-2">
                                      <div className="flex items-center gap-1.5">
                                        <select
                                          value={knownNamesList.includes(effectiveName) ? effectiveName : '__CUSTOM__'}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            if (val === '__CODE__') {
                                              handleTeacherMappingChange(t.id, '');
                                            } else if (val !== '__CUSTOM__') {
                                              handleTeacherMappingChange(t.id, val);
                                            }
                                          }}
                                          className="text-xs border border-slate-200 rounded px-2 py-1 bg-white max-w-[175px]"
                                        >
                                          <option value="__CODE__">Usar código ({t.id})</option>
                                          <option value="__CUSTOM__">Digitar nome...</option>
                                          {knownNamesList.map((kn) => (
                                            <option key={kn} value={kn}>
                                              {kn}
                                            </option>
                                          ))}
                                        </select>
                                        <input
                                          type="text"
                                          value={currentMapped}
                                          placeholder={t.id}
                                          onChange={(e) => handleTeacherMappingChange(t.id, e.target.value)}
                                          className="text-xs border border-slate-200 rounded px-2 py-1 bg-slate-50 font-medium w-36 uppercase"
                                        />
                                      </div>
                                    </td>
                                    <td className="px-3 py-2">
                                      {matchedUser ? (
                                        <span className="text-[11px] font-semibold text-emerald-800">
                                          Vinculado: {matchedUser.nome} ({matchedUser.cargoAtual})
                                        </span>
                                      ) : (
                                        <span className="text-[11px] font-semibold text-amber-800">
                                          Criar novo acesso ({t.isPaac ? 'PROFESSOR_PAAC' : 'PROFESSOR'})
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Passo 2: Quem Deletar & Quem Criar em Usuários */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900">
                          2. Relatório de Gestão de Contas de Usuários
                        </div>
                        <button
                          type="button"
                          onClick={handleExportUserDiffCsv}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Exportar Relatório (CSV)
                        </button>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Coluna A: Usuários para DELETAR */}
                        <div className="bg-white border border-rose-200 rounded-xl overflow-hidden">
                          <div className="px-4 py-3 border-b border-rose-200 bg-rose-50/60 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <UserMinus className="w-4 h-4 text-rose-700" />
                              <div>
                                <div className="text-xs font-bold text-rose-950">
                                  Quem DELETAR em Usuários ({integrationPreview.usuariosDiff.toDelete.length})
                                </div>
                                <div className="text-[11px] text-rose-800">
                                  Contas docentes sem aula na nova grade (Gestão/Secretaria preservadas)
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyUserDiffReport('delete')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-900 bg-white border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
                            >
                              {copiedReportKey === 'delete' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              Copiar
                            </button>
                          </div>

                          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 text-xs">
                            {integrationPreview.usuariosDiff.toDelete.length === 0 ? (
                              <div className="p-6 text-center text-slate-500">
                                Nenhum usuário docente sobrando para exclusão.
                              </div>
                            ) : (
                              integrationPreview.usuariosDiff.toDelete.map((u) => (
                                <div key={u.id || u.email} className="px-4 py-2.5 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900">{u.nome}</span>
                                    <span className="text-[11px] font-semibold text-rose-700">{u.cargo}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {u.email} · Vínculo anterior: <strong>{u.professorVinculado}</strong>
                                  </div>
                                  <div className="text-[11px] text-rose-800">{u.motivo}</div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        {/* Coluna B: Novos Usuários para CRIAR */}
                        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
                          <div className="px-4 py-3 border-b border-emerald-200 bg-emerald-50/60 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <UserPlus className="w-4 h-4 text-emerald-700" />
                              <div>
                                <div className="text-xs font-bold text-emerald-950">
                                  Quem CRIAR em Usuários ({integrationPreview.usuariosDiff.toCreate.length})
                                </div>
                                <div className="text-[11px] text-emerald-800">
                                  Docentes da nova grade sem conta correspondente
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyUserDiffReport('create')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 bg-white border border-emerald-200 rounded-md hover:bg-emerald-50 cursor-pointer"
                            >
                              {copiedReportKey === 'create' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              Copiar
                            </button>
                          </div>

                          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 text-xs">
                            {integrationPreview.usuariosDiff.toCreate.length === 0 ? (
                              <div className="p-6 text-center text-slate-500">
                                Todos os docentes da nova grade já possuem conta vinculada.
                              </div>
                            ) : (
                              integrationPreview.usuariosDiff.toCreate.map((u) => (
                                <div key={u.professorNome + u.codigoPlanilha} className="px-4 py-2.5 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900">
                                      {u.professorNome}{' '}
                                      {u.professorNome !== u.codigoPlanilha && (
                                        <span className="text-[11px] font-normal text-slate-500">({u.codigoPlanilha})</span>
                                      )}
                                    </span>
                                    <span className="text-[11px] font-bold text-emerald-800">{u.cargoSugerido}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    {u.disciplina} · {u.area} · {u.turno} · <span className="tabular-nums">{u.totalAulas}a</span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    E-mail sugerido: <code className="bg-slate-100 px-1 rounded">{u.emailSugerido}</code>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Passo 3: Contas Mantidas & Gestão */}
                      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-slate-900">
                            Contas Mantidas / Vinculadas ({integrationPreview.usuariosDiff.matched.length}) · Equipe Gestora &amp; Secretaria ({integrationPreview.usuariosDiff.gestaoAccounts.length})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Gestão e Secretaria nunca entram na lista de exclusão.
                          </div>
                        </div>
                        <div className="overflow-x-auto max-h-[260px]">
                          <table className="w-full border-collapse text-xs min-w-[700px]">
                            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 text-left">
                              <tr>
                                <th className="px-3 py-2">Usuário</th>
                                <th className="px-3 py-2">Cargo Atual</th>
                                <th className="px-3 py-2">Vínculo na Nova Grade</th>
                                <th className="px-3 py-2">Ajustes Sugeridos</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {integrationPreview.usuariosDiff.matched.map((m) => (
                                <tr key={m.id || m.email} className="hover:bg-slate-50/60">
                                  <td className="px-3 py-2 font-semibold text-slate-900">
                                    <div>{m.nome}</div>
                                    <div className="text-[10px] font-normal text-slate-500">{m.email}</div>
                                  </td>
                                  <td className="px-3 py-2 text-slate-700">{m.cargoAtual}</td>
                                  <td className="px-3 py-2 font-bold text-slate-800">{m.professorNomeNovo}</td>
                                  <td className="px-3 py-2 text-[11px]">
                                    {!m.precisaAtualizarCargo && !m.precisaAtualizarVinculo ? (
                                      <span className="text-emerald-700 font-medium">Sem alterações necessárias</span>
                                    ) : (
                                      <span className="text-amber-800 font-semibold">
                                        {[
                                          m.precisaAtualizarVinculo ? `Vínculo → ${m.professorNomeNovo}` : '',
                                          m.precisaAtualizarCargo && !m.isGestaoComAula ? `Cargo → ${m.cargoSugerido}` : '',
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                              {integrationPreview.usuariosDiff.matched.length === 0 && (
                                <tr>
                                  <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                                    Nenhuma conta docente vinculada ainda. Mapeie os códigos da planilha no passo 1 para vincular às contas atuais.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}

      <HorariosExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        slots={exportSlots}
        periodos={exportPeriodos}
        turmaAtual={selectedTurma?.id || ''}
        professorAtual={selectedTeacher?.id || ''}
        subtituloExtra={
          timetable
            ? `Aulas Duplas: ${timetable.audit.doubleLessonRatio}%`
            : ''
        }
        onNotify={(msg, type) => showAppToast(msg, type)}
      />
    </div>
  );
}

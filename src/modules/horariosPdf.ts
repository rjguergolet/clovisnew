import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  getPeriodoOrder,
  isRegularTeachingClass,
  isSameProfessor,
  normalizarDia,
  sortTurmasPEI
} from '../utils';
import { formatDateBR, getHojeIsoSP } from './equipamentosTypes';

export interface HorarioSlotExport {
  dia: string;
  periodoId: string | number;
  turma: string;
  professor: string;
  disciplina: string;
  sala?: string;
  observacao?: string;
}

export interface HorarioPeriodoExport {
  id: string | number;
  rotulo: string;
  horario: string;
  tipo: 'aula' | 'intervalo' | 'refeicao';
}

export type HorarioVersaoId =
  | 'turma_atual'
  | 'todas_turmas'
  | 'turmas_compacto'
  | 'professor_atual'
  | 'todos_professores'
  | 'sala_atual'
  | 'todas_salas'
  | 'matriz_turmas_dia'
  | 'matriz_professores_dia';

export interface HorarioExportOptions {
  versao: HorarioVersaoId;
  acao: 'pdf' | 'imprimir';
  orientacao: 'landscape' | 'portrait';
  estilo: 'colorido' | 'pb';
  exibirSala: boolean;
  exibirIntervalos: boolean;
  otimizarTurnoTurma: boolean;
  segmentoTurmas: 'TODAS' | 'EFAF' | 'EM';
  turmaSelecionada?: string;
  professorSelecionado?: string;
  salaSelecionada?: string;
  turmasSelecionadas?: string[];
  professoresSelecionados?: string[];
  salasSelecionadas?: string[];
  anoLetivo?: string;
  subtituloExtra?: string;
}

export const DIAS_EXPORT = [
  { id: 'segunda', label: 'Segunda-feira', short: 'SEG' },
  { id: 'terca', label: 'Terça-feira', short: 'TER' },
  { id: 'quarta', label: 'Quarta-feira', short: 'QUA' },
  { id: 'quinta', label: 'Quinta-feira', short: 'QUI' },
  { id: 'sexta', label: 'Sexta-feira', short: 'SEX' }
] as const;

export const PERIODOS_EXPORT_PADRAO: HorarioPeriodoExport[] = [
  { id: 1, rotulo: '1ª Aula', horario: '07:00 - 07:50', tipo: 'aula' },
  { id: 2, rotulo: '2ª Aula', horario: '07:50 - 08:40', tipo: 'aula' },
  { id: 'int1', rotulo: 'Intervalo', horario: '08:40 - 08:50', tipo: 'intervalo' },
  { id: 3, rotulo: '3ª Aula', horario: '08:50 - 09:40', tipo: 'aula' },
  { id: 4, rotulo: '4ª Aula', horario: '09:40 - 10:30', tipo: 'aula' },
  { id: 5, rotulo: '5ª Aula', horario: '10:30 - 11:20', tipo: 'aula' },
  { id: 'almoco', rotulo: 'Almoço', horario: '11:20 - 12:20', tipo: 'intervalo' },
  { id: 6, rotulo: '6ª Aula', horario: '12:20 - 13:10', tipo: 'aula' },
  { id: 7, rotulo: '7ª Aula', horario: '13:10 - 14:00', tipo: 'aula' },
  { id: 8, rotulo: '8ª Aula', horario: '14:20 - 15:10', tipo: 'aula' },
  { id: 9, rotulo: '9ª Aula', horario: '15:10 - 16:00', tipo: 'aula' },
  { id: 'int2', rotulo: 'Intervalo Tarde', horario: '16:00 - 16:10', tipo: 'intervalo' },
  { id: 10, rotulo: '10ª Aula', horario: '16:10 - 17:00', tipo: 'aula' },
  { id: 11, rotulo: '11ª Aula', horario: '17:00 - 17:50', tipo: 'aula' },
  { id: 12, rotulo: '12ª Aula', horario: '17:50 - 18:40', tipo: 'aula' },
  { id: 'jantar', rotulo: 'Jantar', horario: '18:40 - 19:40', tipo: 'intervalo' },
  { id: 13, rotulo: '13ª Aula', horario: '19:40 - 20:30', tipo: 'aula' },
  { id: 14, rotulo: '14ª Aula', horario: '20:30 - 21:20', tipo: 'aula' }
];

const ESCOLA_NOME = 'E.E. PROF. CLÓVIS DE LUCCA';
const ESCOLA_SUB = 'Programa Ensino Integral (PEI) · Diretoria de Ensino de São Bernardo do Campo';

interface SheetBlock {
  titulo: string;
  subtitulo: string;
  headers: string[];
  rows: Array<{
    isIntervalo?: boolean;
    cells: Array<{
      text: string;
      bgRgb?: [number, number, number];
      textRgb?: [number, number, number];
      bold?: boolean;
    }>;
  }>;
  firstColWidthMm?: number;
  fontSizePt?: number;
}

interface PrintablePage {
  blocks: SheetBlock[];
  compactTwoUp?: boolean;
}

export function detectarSegmentoTurma(turma: string): 'EFAF' | 'EM' | 'OUTRO' {
  const tUpper = String(turma || '').toUpperCase().trim();
  if (!tUpper) return 'OUTRO';
  if (
    tUpper.includes('6º') ||
    tUpper.includes('7º') ||
    tUpper.includes('8º') ||
    tUpper.includes('9º') ||
    tUpper.includes('FUNDAMENTAL') ||
    tUpper.includes('EF')
  ) {
    return 'EFAF';
  }
  if (
    tUpper.includes('MÉDIO') ||
    tUpper.includes('MEDIO') ||
    tUpper.includes('EM') ||
    tUpper.includes('SÉRIE') ||
    tUpper.includes('SERIE')
  ) {
    return 'EM';
  }
  if (/^[6789]/.test(tUpper)) return 'EFAF';
  if (/^[123]/.test(tUpper)) return 'EM';
  return 'OUTRO';
}

function getDisciplinaRgb(
  disciplina: string,
  estilo: 'colorido' | 'pb'
): { bg: [number, number, number]; text: [number, number, number] } {
  if (estilo === 'pb') {
    return { bg: [255, 255, 255], text: [15, 23, 42] };
  }
  const d = String(disciplina || '').toUpperCase().trim();
  if (!d) return { bg: [248, 250, 252], text: [100, 116, 139] };

  if (['ATPC', 'ATPCG', 'ATPCA', 'ALINHAMENTO', 'FORMAÇÃO', 'FORMACAO'].some((t) => d.includes(t))) {
    return { bg: [226, 232, 240], text: [15, 23, 42] };
  }
  if (['FOLGA', 'OFF', 'BLOQUEIO', 'JANELA', 'AUSENTE'].some((t) => d === t || d.includes(t))) {
    return { bg: [255, 228, 230], text: [136, 19, 55] };
  }
  if (['PORTUGUÊS', 'PORTUGUES', 'INGLÊS', 'INGLES', 'ARTE', 'EDUCAÇÃO FÍSICA', 'EDUCACAO FISICA', 'ED. FÍSICA', 'ED. FISICA', 'REDAÇÃO', 'REDACAO'].some((t) => d.includes(t))) {
    return { bg: [254, 243, 199], text: [120, 53, 15] };
  }
  if (['MATEMÁTICA', 'MATEMATICA', 'MAT'].some((t) => d.includes(t))) {
    return { bg: [255, 228, 230], text: [136, 19, 55] };
  }
  if (['CIÊNCIAS', 'CIENCIAS', 'BIOLOGIA', 'FÍSICA', 'FISICA', 'QUÍMICA', 'QUIMICA'].some((t) => d.includes(t))) {
    return { bg: [209, 250, 229], text: [6, 78, 59] };
  }
  if (['HISTÓRIA', 'HISTORIA', 'GEOGRAFIA', 'FILOSOFIA', 'SOCIOLOGIA'].some((t) => d.includes(t))) {
    return { bg: [243, 232, 255], text: [88, 28, 135] };
  }
  if (['ELETIVA', 'PROJETO DE VIDA', 'PRÁTICA', 'PRATICA', 'TECNOLOGIA', 'INOVAÇÃO', 'INOVACAO', 'ORIENTAÇÃO', 'ORIENTACAO', 'ESTUDO', 'TUTORIA', 'ROBÓTICA', 'ROBOTICA', 'TÉCNICO', 'TECNICO'].some((t) => d.includes(t))) {
    return { bg: [224, 242, 254], text: [12, 74, 110] };
  }
  if (['INTERVALO', 'ALMOÇO', 'ALMOCO', 'JANTAR', 'RECREIO'].some((t) => d.includes(t))) {
    return { bg: [241, 245, 249], text: [71, 85, 105] };
  }
  return { bg: [238, 242, 255], text: [30, 41, 59] };
}

function matchSlotPeriodo(slotPeriodoId: string | number, periodo: HorarioPeriodoExport): boolean {
  const sStr = String(slotPeriodoId ?? '').toLowerCase().trim();
  const pStr = String(periodo.id ?? '').toLowerCase().trim();
  if (sStr === pStr) return true;
  const isPeriodoIntervalo = periodo.tipo === 'intervalo' || periodo.tipo === 'refeicao';
  const isSlotIntervalo =
    sStr.startsWith('int') || sStr.includes('almoco') || sStr.includes('almoço') || sStr.includes('jantar');
  if (isPeriodoIntervalo || isSlotIntervalo) {
    return sStr === pStr;
  }
  return getPeriodoOrder(slotPeriodoId) === getPeriodoOrder(periodo.id);
}

function formatSlotLines(
  slots: HorarioSlotExport[],
  modo: 'turma' | 'professor' | 'sala',
  exibirSala: boolean
): string {
  if (!slots || slots.length === 0) return '—';
  return slots
    .map((s) => {
      const disc = String(s.disciplina || '').trim() || 'Aula';
      const prof = String(s.professor || '').trim();
      const turma = String(s.turma || '').trim();
      const sala = String(s.sala || '').trim();
      const salaTxt = exibirSala && sala && sala !== '-' && sala !== '?' ? ` (${sala})` : '';

      if (modo === 'turma') {
        return prof ? `${disc}\n${prof}${salaTxt}` : `${disc}${salaTxt}`;
      }
      if (modo === 'professor') {
        if (!turma || turma.toUpperCase() === 'INSTITUCIONAL') {
          return `${disc}${salaTxt}`;
        }
        return `${turma} · ${disc}${salaTxt}`;
      }
      // modo === 'sala'
      const parts = [turma, disc].filter(Boolean).join(' · ');
      return prof ? `${parts}\n${prof}` : parts || disc;
    })
    .join('\n---\n');
}

function getPeriodosParaTurma(
  turma: string,
  slotsTurma: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): HorarioPeriodoExport[] {
  const seg = detectarSegmentoTurma(turma);
  return periodos.filter((p) => {
    const isInt = p.tipo === 'intervalo' || p.tipo === 'refeicao';
    if (isInt && !opts.exibirIntervalos) return false;
    if (!opts.otimizarTurnoTurma) return true;

    const temAula = slotsTurma.some((s) => matchSlotPeriodo(s.periodoId, p));
    if (temAula) return true;

    const pOrder = getPeriodoOrder(p.id);
    const pIdStr = String(p.id).toLowerCase();
    if (seg === 'EM') {
      if (pOrder <= 7 || pIdStr === 'int1' || pIdStr === 'almoco' || pIdStr === 'jantar') return false;
    } else if (seg === 'EFAF') {
      if (pOrder >= 8 || pIdStr === 'int2' || pIdStr === 'jantar') return false;
    }
    return true;
  });
}

function getPeriodosParaEntidade(
  slotsEntidade: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  exibirIntervalos: boolean
): HorarioPeriodoExport[] {
  const base = periodos.filter((p) => {
    const isInt = p.tipo === 'intervalo' || p.tipo === 'refeicao';
    return exibirIntervalos || !isInt;
  });
  const activeOrders = slotsEntidade
    .map((s) => getPeriodoOrder(s.periodoId))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 90);
  if (activeOrders.length === 0) return base;
  const minOrd = Math.min(...activeOrders);
  const maxOrd = Math.max(...activeOrders);
  const trimmed = base.filter((p) => {
    const ord = getPeriodoOrder(p.id);
    return ord >= minOrd && ord <= maxOrd;
  });
  return trimmed.length > 0 ? trimmed : base;
}

function buildTurmaBlock(
  turma: string,
  allSlots: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): SheetBlock {
  const slotsTurma = allSlots.filter((s) => String(s.turma || '').trim() === turma);
  const periodosFiltrados = getPeriodosParaTurma(turma, slotsTurma, periodos, opts);
  const seg = detectarSegmentoTurma(turma);
  const segLabel = seg === 'EM' ? 'Ensino Médio' : seg === 'EFAF' ? 'Ensino Fundamental' : 'PEI';
  const totalAulas = slotsTurma.filter((s) => isRegularTeachingClass(s)).length;

  const rows = periodosFiltrados.map((p) => {
    const isInt = p.tipo === 'intervalo' || p.tipo === 'refeicao';
    if (isInt) {
      return {
        isIntervalo: true,
        cells: [
          { text: `${p.rotulo}\n${p.horario}`, bold: true, bgRgb: [241, 245, 249] as [number, number, number] },
          ...DIAS_EXPORT.map(() => ({
            text: p.rotulo,
            bgRgb: [241, 245, 249] as [number, number, number],
            textRgb: [100, 116, 139] as [number, number, number]
          }))
        ]
      };
    }

    const dayCells = DIAS_EXPORT.map((d) => {
      const encontrados = slotsTurma.filter(
        (s) => normalizarDia(s.dia) === d.id && matchSlotPeriodo(s.periodoId, p)
      );
      if (encontrados.length === 0) {
        return { text: '—', textRgb: [148, 163, 184] as [number, number, number] };
      }
      const colors = getDisciplinaRgb(encontrados[0].disciplina, opts.estilo);
      return {
        text: formatSlotLines(encontrados, 'turma', opts.exibirSala),
        bgRgb: colors.bg,
        textRgb: colors.text
      };
    });

    return {
      cells: [{ text: `${p.rotulo}\n${p.horario}`, bold: true }, ...dayCells]
    };
  });

  return {
    titulo: `Horário da Turma: ${turma}`,
    subtitulo: `${segLabel} · ${totalAulas} aulas semanais · Ano Letivo ${opts.anoLetivo || new Date().getFullYear()}${opts.subtituloExtra ? ` · ${opts.subtituloExtra}` : ''}`,
    headers: ['Horário', ...DIAS_EXPORT.map((d) => d.label)],
    rows,
    firstColWidthMm: 30,
    fontSizePt: opts.versao === 'turmas_compacto' ? 6.8 : 8
  };
}

function buildProfessorBlock(
  prof: string,
  allSlots: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): SheetBlock {
  const slotsProf = allSlots.filter((s) => isSameProfessor(s.professor, prof));
  const periodosFiltrados = getPeriodosParaEntidade(slotsProf, periodos, opts.exibirIntervalos);
  const regulares = slotsProf.filter((s) => isRegularTeachingClass(s)).length;
  const outros = slotsProf.length - regulares;

  const rows = periodosFiltrados.map((p) => {
    const isInt = p.tipo === 'intervalo' || p.tipo === 'refeicao';
    const dayCells = DIAS_EXPORT.map((d) => {
      const encontrados = slotsProf.filter(
        (s) => normalizarDia(s.dia) === d.id && matchSlotPeriodo(s.periodoId, p)
      );
      if (encontrados.length === 0) {
        if (isInt) {
          return {
            text: p.rotulo,
            bgRgb: [241, 245, 249] as [number, number, number],
            textRgb: [100, 116, 139] as [number, number, number]
          };
        }
        return { text: 'Livre', textRgb: [148, 163, 184] as [number, number, number] };
      }
      const colors = getDisciplinaRgb(encontrados[0].disciplina, opts.estilo);
      return {
        text: formatSlotLines(encontrados, 'professor', opts.exibirSala),
        bgRgb: colors.bg,
        textRgb: colors.text
      };
    });

    return {
      isIntervalo: isInt,
      cells: [
        {
          text: `${p.rotulo}\n${p.horario}`,
          bold: true,
          bgRgb: isInt ? ([241, 245, 249] as [number, number, number]) : undefined
        },
        ...dayCells
      ]
    };
  });

  return {
    titulo: `Horário Individual do Docente: ${prof}`,
    subtitulo: `${regulares} aulas regulares${outros > 0 ? ` · ${outros} ATPC/atividades` : ''} · Ano Letivo ${opts.anoLetivo || new Date().getFullYear()}`,
    headers: ['Horário', ...DIAS_EXPORT.map((d) => d.label)],
    rows,
    firstColWidthMm: 30,
    fontSizePt: 7.5
  };
}

function buildSalaBlock(
  sala: string,
  allSlots: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): SheetBlock {
  const slotsSala = allSlots.filter((s) => String(s.sala || '').trim() === sala);
  const periodosFiltrados = getPeriodosParaEntidade(slotsSala, periodos, opts.exibirIntervalos);

  const rows = periodosFiltrados.map((p) => {
    const isInt = p.tipo === 'intervalo' || p.tipo === 'refeicao';
    if (isInt) {
      return {
        isIntervalo: true,
        cells: [
          { text: `${p.rotulo}\n${p.horario}`, bold: true, bgRgb: [241, 245, 249] as [number, number, number] },
          ...DIAS_EXPORT.map(() => ({
            text: p.rotulo,
            bgRgb: [241, 245, 249] as [number, number, number],
            textRgb: [100, 116, 139] as [number, number, number]
          }))
        ]
      };
    }

    const dayCells = DIAS_EXPORT.map((d) => {
      const encontrados = slotsSala.filter(
        (s) => normalizarDia(s.dia) === d.id && matchSlotPeriodo(s.periodoId, p)
      );
      if (encontrados.length === 0) {
        return { text: 'Livre', textRgb: [148, 163, 184] as [number, number, number] };
      }
      const colors = getDisciplinaRgb(encontrados[0].disciplina, opts.estilo);
      return {
        text: formatSlotLines(encontrados, 'sala', false),
        bgRgb: colors.bg,
        textRgb: colors.text
      };
    });

    return {
      cells: [{ text: `${p.rotulo}\n${p.horario}`, bold: true }, ...dayCells]
    };
  });

  return {
    titulo: `Mapa de Ocupação — ${sala}`,
    subtitulo: `${slotsSala.length} aulas semanais alocadas · Ano Letivo ${opts.anoLetivo || new Date().getFullYear()}`,
    headers: ['Horário', ...DIAS_EXPORT.map((d) => d.label)],
    rows,
    firstColWidthMm: 30,
    fontSizePt: 7.5
  };
}

function buildMatrizDiaTurmasPages(
  turmasAlvo: string[],
  allSlots: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): PrintablePage[] {
  const aulasApenas = periodos.filter((p) => p.tipo === 'aula');
  const maxColsPerPage = opts.orientacao === 'landscape' ? 10 : 6;
  const pages: PrintablePage[] = [];

  for (const dia of DIAS_EXPORT) {
    const slotsDia = allSlots.filter((s) => normalizarDia(s.dia) === dia.id);
    for (let offset = 0; offset < turmasAlvo.length; offset += maxColsPerPage) {
      const chunkTurmas = turmasAlvo.slice(offset, offset + maxColsPerPage);
      const parteLabel =
        turmasAlvo.length > maxColsPerPage
          ? ` (Parte ${Math.floor(offset / maxColsPerPage) + 1}/${Math.ceil(turmasAlvo.length / maxColsPerPage)})`
          : '';

      const periodosComAula = aulasApenas.filter((p) =>
        chunkTurmas.some((t) =>
          slotsDia.some((s) => String(s.turma || '').trim() === t && matchSlotPeriodo(s.periodoId, p))
        )
      );
      const linhasPeriodos = periodosComAula.length > 0 ? periodosComAula : aulasApenas;

      const rows = linhasPeriodos.map((p) => ({
        cells: [
          { text: `${p.rotulo}\n${p.horario}`, bold: true },
          ...chunkTurmas.map((t) => {
            const encontrados = slotsDia.filter(
              (s) => String(s.turma || '').trim() === t && matchSlotPeriodo(s.periodoId, p)
            );
            if (encontrados.length === 0) {
              return { text: '—', textRgb: [148, 163, 184] as [number, number, number] };
            }
            const colors = getDisciplinaRgb(encontrados[0].disciplina, opts.estilo);
            return {
              text: formatSlotLines(encontrados, 'turma', opts.exibirSala),
              bgRgb: colors.bg,
              textRgb: colors.text
            };
          })
        ]
      }));

      pages.push({
        blocks: [
          {
            titulo: `Matriz Geral por Turma — ${dia.label}${parteLabel}`,
            subtitulo: `${chunkTurmas.length} turma(s) nesta folha · Ano Letivo ${opts.anoLetivo || new Date().getFullYear()}`,
            headers: ['Aula', ...chunkTurmas],
            rows,
            firstColWidthMm: 24,
            fontSizePt: chunkTurmas.length > 8 ? 6.2 : 6.8
          }
        ]
      });
    }
  }
  return pages;
}

function buildMatrizDiaProfessoresPages(
  profsAlvo: string[],
  allSlots: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): PrintablePage[] {
  const aulasApenas = periodos.filter((p) => p.tipo === 'aula');
  const maxProfsPerPage = opts.orientacao === 'landscape' ? 20 : 28;
  const pages: PrintablePage[] = [];

  for (const dia of DIAS_EXPORT) {
    const slotsDia = allSlots.filter((s) => normalizarDia(s.dia) === dia.id);
    const activePeriods = aulasApenas.filter((p) =>
      slotsDia.some((s) => matchSlotPeriodo(s.periodoId, p))
    );
    const colsPeriods = activePeriods.length > 0 ? activePeriods : aulasApenas.slice(0, 14);

    for (let offset = 0; offset < profsAlvo.length; offset += maxProfsPerPage) {
      const chunkProfs = profsAlvo.slice(offset, offset + maxProfsPerPage);
      const parteLabel =
        profsAlvo.length > maxProfsPerPage
          ? ` (Parte ${Math.floor(offset / maxProfsPerPage) + 1}/${Math.ceil(profsAlvo.length / maxProfsPerPage)})`
          : '';

      const rows = chunkProfs.map((prof) => ({
        cells: [
          { text: prof, bold: true },
          ...colsPeriods.map((p) => {
            const encontrados = slotsDia.filter(
              (s) => isSameProfessor(s.professor, prof) && matchSlotPeriodo(s.periodoId, p)
            );
            if (encontrados.length === 0) {
              return { text: '', textRgb: [148, 163, 184] as [number, number, number] };
            }
            const first = encontrados[0];
            const colors = getDisciplinaRgb(first.disciplina, opts.estilo);
            const resumo = encontrados
              .map((s) => {
                const t = s.turma && s.turma !== 'INSTITUCIONAL' ? s.turma : '';
                const d = String(s.disciplina || '').slice(0, 14);
                return t ? `${t}\n${d}` : d;
              })
              .join(' / ');
            return {
              text: resumo,
              bgRgb: colors.bg,
              textRgb: colors.text
            };
          })
        ]
      }));

      pages.push({
        blocks: [
          {
            titulo: `Matriz Geral de Professores — ${dia.label}${parteLabel}`,
            subtitulo: `Conferência diária de regência, ATPC e substituições · Ano Letivo ${opts.anoLetivo || new Date().getFullYear()}`,
            headers: ['Professor', ...colsPeriods.map((p) => p.rotulo.replace(' Aula', ''))],
            rows,
            firstColWidthMm: 38,
            fontSizePt: colsPeriods.length > 10 ? 5.8 : 6.5
          }
        ]
      });
    }
  }

  return pages;
}

function buildPrintablePages(
  slots: HorarioSlotExport[],
  periodosRaw: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): { pages: PrintablePage[]; filenameBase: string } {
  const periodos = periodosRaw && periodosRaw.length > 0 ? periodosRaw : PERIODOS_EXPORT_PADRAO;

  const allTurmas = sortTurmasPEI(
    Array.from(
      new Set(
        slots
          .map((s) => String(s.turma || '').trim())
          .filter((t) => t && t.toUpperCase() !== 'INSTITUCIONAL' && !t.startsWith('ELETIVA_EM_EXTRA'))
      )
    )
  ).filter((t) => {
    if (opts.segmentoTurmas === 'TODAS') return true;
    return detectarSegmentoTurma(t) === opts.segmentoTurmas;
  });

  const allProfs = Array.from(
    new Set(
      slots
        .map((s) => String(s.professor || '').trim())
        .filter((p) => p && p !== '-' && p !== '?')
    )
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const allSalas = Array.from(
    new Set(
      slots
        .map((s) => String(s.sala || '').trim())
        .filter((s) => s && s !== '-' && s !== '?')
    )
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const turmasAlvo =
    opts.turmasSelecionadas && opts.turmasSelecionadas.length > 0
      ? allTurmas.filter((t) => opts.turmasSelecionadas!.includes(t))
      : allTurmas;

  const profsAlvo =
    opts.professoresSelecionados && opts.professoresSelecionados.length > 0
      ? allProfs.filter((p) => opts.professoresSelecionados!.includes(p))
      : allProfs;

  const salasAlvo =
    opts.salasSelecionadas && opts.salasSelecionadas.length > 0
      ? allSalas.filter((s) => opts.salasSelecionadas!.includes(s))
      : allSalas;

  const safeSlug = (s: string) =>
    String(s || 'geral')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32);

  if (opts.versao === 'turma_atual') {
    const turma = opts.turmaSelecionada || turmasAlvo[0];
    if (!turma) return { pages: [], filenameBase: 'horario_turma' };
    return {
      pages: [{ blocks: [buildTurmaBlock(turma, slots, periodos, opts)] }],
      filenameBase: `Horario_Turma_${safeSlug(turma)}`
    };
  }

  if (opts.versao === 'todas_turmas') {
    return {
      pages: turmasAlvo.map((t) => ({
        blocks: [buildTurmaBlock(t, slots, periodos, opts)]
      })),
      filenameBase:
        opts.segmentoTurmas === 'EFAF'
          ? 'Horarios_Todas_Turmas_Fundamental'
          : opts.segmentoTurmas === 'EM'
          ? 'Horarios_Todas_Turmas_Medio'
          : 'Horarios_Todas_Turmas'
    };
  }

  if (opts.versao === 'turmas_compacto') {
    const pages: PrintablePage[] = [];
    for (let i = 0; i < turmasAlvo.length; i += 2) {
      const pair = turmasAlvo.slice(i, i + 2);
      pages.push({
        compactTwoUp: true,
        blocks: pair.map((t) => buildTurmaBlock(t, slots, periodos, opts))
      });
    }
    return {
      pages,
      filenameBase: 'Horarios_Turmas_Compacto_2porFolha'
    };
  }

  if (opts.versao === 'professor_atual') {
    const prof = opts.professorSelecionado || profsAlvo[0];
    if (!prof) return { pages: [], filenameBase: 'horario_professor' };
    return {
      pages: [{ blocks: [buildProfessorBlock(prof, slots, periodos, opts)] }],
      filenameBase: `Horario_Docente_${safeSlug(prof)}`
    };
  }

  if (opts.versao === 'todos_professores') {
    return {
      pages: profsAlvo.map((p) => ({
        blocks: [buildProfessorBlock(p, slots, periodos, opts)]
      })),
      filenameBase: 'Horarios_Todos_Professores'
    };
  }

  if (opts.versao === 'sala_atual') {
    const sala = opts.salaSelecionada || salasAlvo[0];
    if (!sala) return { pages: [], filenameBase: 'horario_sala' };
    return {
      pages: [{ blocks: [buildSalaBlock(sala, slots, periodos, opts)] }],
      filenameBase: `Horario_Sala_${safeSlug(sala)}`
    };
  }

  if (opts.versao === 'todas_salas') {
    return {
      pages: salasAlvo.map((s) => ({
        blocks: [buildSalaBlock(s, slots, periodos, opts)]
      })),
      filenameBase: 'Horarios_Todas_Salas'
    };
  }

  if (opts.versao === 'matriz_turmas_dia') {
    return {
      pages: buildMatrizDiaTurmasPages(turmasAlvo, slots, periodos, opts),
      filenameBase: 'Horario_Matriz_Geral_Turmas_por_Dia'
    };
  }

  // matriz_professores_dia
  return {
    pages: buildMatrizDiaProfessoresPages(profsAlvo, slots, periodos, opts),
    filenameBase: 'Horario_Matriz_Geral_Professores_por_Dia'
  };
}

function drawPdfHeader(
  doc: jsPDF,
  titulo: string,
  subtitulo: string,
  yTop: number,
  estilo: 'colorido' | 'pb',
  compact = false
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 10;
  const barH = compact ? 13 : 18;

  if (estilo === 'colorido') {
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, yTop, pageW - margin * 2, barH, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 8.5 : 10);
    doc.text(`${ESCOLA_NOME}  ·  ${titulo}`, margin + 3.5, yTop + (compact ? 5.2 : 6.8));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 6.8 : 7.8);
    doc.setTextColor(203, 213, 225);
    doc.text(subtitulo, margin + 3.5, yTop + (compact ? 10 : 12.8));

    if (!compact) {
      doc.setFontSize(7);
      doc.text(ESCOLA_SUB, pageW - margin - 3.5, yTop + 6.8, { align: 'right' });
    }
  } else {
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.4);
    doc.rect(margin, yTop, pageW - margin * 2, barH, 'S');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 8.5 : 10);
    doc.text(`${ESCOLA_NOME}  ·  ${titulo}`, margin + 3.5, yTop + (compact ? 5.2 : 6.8));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 6.8 : 7.8);
    doc.setTextColor(51, 65, 85);
    doc.text(subtitulo, margin + 3.5, yTop + (compact ? 10 : 12.8));
  }

  doc.setTextColor(15, 23, 42);
  return yTop + barH + 2.5;
}

function generatePdfDocument(
  pages: PrintablePage[],
  opts: HorarioExportOptions,
  filenameBase: string
) {
  const doc = new jsPDF({
    orientation: opts.orientacao,
    unit: 'mm',
    format: 'a4'
  });
  const pageH = doc.internal.pageSize.getHeight();
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 10;

  pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) doc.addPage();

    let cursorY = 8;
    page.blocks.forEach((block, blockIdx) => {
      if (blockIdx > 0) {
        const lastY = (doc as any).lastAutoTable?.finalY || cursorY + 80;
        cursorY = Math.max(lastY + 6, pageH / 2);
      }

      const tableStartY = drawPdfHeader(
        doc,
        block.titulo,
        block.subtitulo,
        cursorY,
        opts.estilo,
        Boolean(page.compactTwoUp)
      );

      const bodyData = block.rows.map((r) => r.cells.map((c) => c.text));

      autoTable(doc, {
        startY: tableStartY,
        margin: { left: margin, right: margin, bottom: 11 },
        theme: 'grid',
        head: [block.headers],
        body: bodyData,
        styles: {
          fontSize: block.fontSizePt || 7.5,
          cellPadding: page.compactTwoUp ? 1.4 : 2,
          valign: 'middle',
          halign: 'center',
          lineColor: opts.estilo === 'pb' ? [100, 116, 139] : [203, 213, 225],
          lineWidth: 0.2,
          textColor: [15, 23, 42]
        },
        headStyles: {
          fillColor: opts.estilo === 'pb' ? [241, 245, 249] : [30, 41, 59],
          textColor: opts.estilo === 'pb' ? [15, 23, 42] : [255, 255, 255],
          fontStyle: 'bold',
          halign: 'center'
        },
        columnStyles: {
          0: {
            cellWidth: block.firstColWidthMm || 28,
            fontStyle: 'bold',
            fillColor: [248, 250, 252],
            halign: 'left'
          }
        },
        didParseCell: (hookData) => {
          if (hookData.section !== 'body') return;
          const rowDef = block.rows[hookData.row.index];
          const cellDef = rowDef?.cells[hookData.column.index];
          if (!cellDef) return;
          if (cellDef.bgRgb && (opts.estilo === 'colorido' || rowDef.isIntervalo)) {
            hookData.cell.styles.fillColor = cellDef.bgRgb;
          }
          if (cellDef.textRgb) {
            hookData.cell.styles.textColor = cellDef.textRgb;
          }
          if (cellDef.bold) {
            hookData.cell.styles.fontStyle = 'bold';
          }
        }
      });
    });
  });

  // Rodapé em todas as páginas
  const totalPages = doc.getNumberOfPages();
  const emitido = `Emitido em ${formatDateBR(getHojeIsoSP())} · ${ESCOLA_NOME}`;
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(emitido, margin, pageH - 4.5);
    doc.text(`Página ${i} de ${totalPages}`, pageW - margin, pageH - 4.5, { align: 'right' });
  }

  doc.save(`${filenameBase}_${getHojeIsoSP()}.pdf`);
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rgbToCss(rgb?: [number, number, number]): string {
  if (!rgb) return '';
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function buildPrintHtml(pages: PrintablePage[], opts: HorarioExportOptions): string {
  const isPb = opts.estilo === 'pb';
  const emitido = `Emitido em ${formatDateBR(getHojeIsoSP())} · ${ESCOLA_NOME}`;

  const pagesHtml = pages
    .map((page, idx) => {
      const blocksHtml = page.blocks
        .map((block) => {
          const headersHtml = block.headers
            .map((h) => `<th>${escapeHtml(h)}</th>`)
            .join('');
          const rowsHtml = block.rows
            .map((r) => {
              const cellsHtml = r.cells
                .map((c, cIdx) => {
                  const bg = c.bgRgb && (!isPb || r.isIntervalo) ? `background:${rgbToCss(c.bgRgb)};` : '';
                  const fg = c.textRgb ? `color:${rgbToCss(c.textRgb)};` : '';
                  const fw = c.bold || cIdx === 0 ? 'font-weight:700;' : '';
                  const align = cIdx === 0 ? 'text-align:left;background:#f8fafc;white-space:nowrap;' : 'text-align:center;';
                  const htmlText = escapeHtml(c.text).replace(/\n/g, '<br/>');
                  return `<td style="${align}${bg}${fg}${fw}">${htmlText}</td>`;
                })
                .join('');
              return `<tr class="${r.isIntervalo ? 'row-int' : ''}">${cellsHtml}</tr>`;
            })
            .join('');

          const fSize = block.fontSizePt ? `${Math.max(block.fontSizePt + 1.2, 7.5)}px` : '9.5px';

          return `
            <div class="sheet-block ${page.compactTwoUp ? 'compact' : ''}">
              <div class="sheet-header ${isPb ? 'pb' : ''}">
                <div class="sheet-title">${escapeHtml(ESCOLA_NOME)} &middot; ${escapeHtml(block.titulo)}</div>
                <div class="sheet-sub">${escapeHtml(block.subtitulo)}</div>
              </div>
              <table class="grid-table" style="font-size:${fSize}">
                <thead><tr>${headersHtml}</tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        })
        .join('');

      return `
        <section class="print-page">
          <div class="page-body">${blocksHtml}</div>
          <div class="page-footer">
            <span>${escapeHtml(emitido)}</span>
            <span>Página ${idx + 1} de ${pages.length}</span>
          </div>
        </section>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Grade Horária — ${escapeHtml(ESCOLA_NOME)}</title>
  <style>
    @page {
      size: A4 ${opts.orientacao};
      margin: 7mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-page {
      page-break-after: always;
      break-after: page;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: calc(100vh - 2mm);
    }
    .print-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .sheet-block {
      margin-bottom: 10px;
    }
    .sheet-block.compact {
      margin-bottom: 12px;
    }
    .sheet-header {
      background: #0f172a;
      color: #ffffff;
      padding: 7px 11px;
      border-radius: 5px;
      margin-bottom: 6px;
    }
    .sheet-header.pb {
      background: #ffffff;
      color: #0f172a;
      border: 1.5px solid #0f172a;
    }
    .sheet-title {
      font-size: 12px;
      font-weight: 800;
      letter-spacing: -0.01em;
    }
    .sheet-sub {
      font-size: 9px;
      margin-top: 2px;
      opacity: 0.85;
    }
    .grid-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .grid-table th, .grid-table td {
      border: 1px solid ${isPb ? '#475569' : '#cbd5e1'};
      padding: 3.5px 4px;
      vertical-align: middle;
      word-wrap: break-word;
      line-height: 1.25;
    }
    .grid-table thead th {
      background: ${isPb ? '#f1f5f9' : '#1e293b'};
      color: ${isPb ? '#0f172a' : '#ffffff'};
      font-weight: 700;
      padding: 5px 4px;
    }
    .grid-table thead th:first-child {
      width: 96px;
    }
    .row-int td {
      font-style: italic;
      padding: 2.5px 4px;
    }
    .page-footer {
      margin-top: 6px;
      padding-top: 4px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #64748b;
    }
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

function printHtmlViaHiddenIframe(html: string): Promise<void> {
  return new Promise((resolve) => {
    const existing = document.getElementById('clovis-horario-print-frame');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'clovis-horario-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      setTimeout(() => {
        try {
          iframe.remove();
        } catch {}
      }, 1500);
      resolve();
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          return;
        }
        win.onafterprint = cleanup;
        setTimeout(() => {
          try {
            win.focus();
            win.print();
          } finally {
            setTimeout(cleanup, 2500);
          }
        }, 120);
      } catch {
        cleanup();
      }
    };

    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
    } else {
      iframe.srcdoc = html;
    }
  });
}

export async function executarExportacaoHorario(
  slots: HorarioSlotExport[],
  periodos: HorarioPeriodoExport[],
  opts: HorarioExportOptions
): Promise<{ ok: boolean; pagesCount: number; message: string }> {
  const { pages, filenameBase } = buildPrintablePages(slots, periodos, opts);
  if (pages.length === 0) {
    return {
      ok: false,
      pagesCount: 0,
      message: 'Nenhum horário encontrado para os filtros selecionados.'
    };
  }

  if (opts.acao === 'pdf') {
    generatePdfDocument(pages, opts, filenameBase);
    return {
      ok: true,
      pagesCount: pages.length,
      message: `PDF gerado com ${pages.length} página(s).`
    };
  }

  const html = buildPrintHtml(pages, opts);
  await printHtmlViaHiddenIframe(html);
  return {
    ok: true,
    pagesCount: pages.length,
    message: `Impressão preparada com ${pages.length} página(s).`
  };
}

export function exportarHorarioCsvCompleto(
  slots: HorarioSlotExport[],
  periodosRaw: HorarioPeriodoExport[],
  filenamePrefix = 'grade_horaria_clovis'
) {
  const periodos = periodosRaw && periodosRaw.length > 0 ? periodosRaw : PERIODOS_EXPORT_PADRAO;
  const pMap = new Map(periodos.map((p) => [String(p.id), p]));

  const header = ['Dia', 'Período', 'Horário', 'Turma', 'Professor', 'Disciplina', 'Sala'].join(';');
  const sorted = [...slots].sort((a, b) => {
    const da = DIAS_EXPORT.findIndex((d) => d.id === normalizarDia(a.dia));
    const db = DIAS_EXPORT.findIndex((d) => d.id === normalizarDia(b.dia));
    if (da !== db) return da - db;
    const pa = getPeriodoOrder(a.periodoId);
    const pb = getPeriodoOrder(b.periodoId);
    if (pa !== pb) return pa - pb;
    return String(a.turma || '').localeCompare(String(b.turma || ''), 'pt-BR');
  });

  const escapeCell = (v: unknown) => {
    let s = String(v ?? '').replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };

  const rows = sorted.map((s) => {
    const diaLabel = DIAS_EXPORT.find((d) => d.id === normalizarDia(s.dia))?.label || s.dia;
    const pd = pMap.get(String(s.periodoId));
    return [
      escapeCell(diaLabel),
      escapeCell(pd?.rotulo || String(s.periodoId)),
      escapeCell(pd?.horario || ''),
      escapeCell(s.turma),
      escapeCell(s.professor),
      escapeCell(s.disciplina),
      escapeCell(s.sala || '')
    ].join(';');
  });

  const blob = new Blob(['\uFEFF' + [header, ...rows].join('\r\n')], {
    type: 'text/csv;charset=utf-8;'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${getHojeIsoSP()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

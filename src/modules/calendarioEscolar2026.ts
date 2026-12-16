/**
 * src/modules/calendarioEscolar2026.ts
 * Calendário Escolar Oficial 2026 — SEDUC-SP · EE Prof. Clóvis de Lucca (São Bernardo do Campo)
 * Contém vigências dos 4 bimestres, feriados nacionais/estaduais/municipais (SBC), recessos
 * e motor de cruzamento Horário × Calendário para geração automática de datas do Guia de Aprendizagem.
 */

export type BimestreChave = '1B' | '2B' | '3B' | '4B';

export interface BimestrePeriodo {
  key: BimestreChave;
  numero: 1 | 2 | 3 | 4;
  label: string;
  labelCurto: string;
  inicio: string; // YYYY-MM-DD
  fim: string; // YYYY-MM-DD
  descricao?: string;
}

export interface MarcoCalendarioOficial2026 {
  titulo: string;
  categoria: string;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
  descricao: string;
  naoLetivo: boolean;
  atribuirA: string;
}

export type DiaSemanaChave = 'segunda' | 'terca' | 'quarta' | 'quinta' | 'sexta';

export type AulasPorDiaSemana = Record<DiaSemanaChave, number>;

export interface EventoCalendarioSimplificado {
  id?: string;
  titulo: string;
  categoria?: string;
  descricao?: string;
  dataInicio: string;
  dataFim?: string;
  diaDuplicado?: string;
  turmasProvao?: string[];
}

export interface LinhaCronogramaGerada {
  id: string;
  tipo: 'aula' | 'evento';
  aulaLabel: string; // Ex.: "Aula 1 e 2", "Semana de recuperação", "24/07"
  tituloTema: string; // Ex.: "Impacto ambiental" ou vazio para o professor preencher
  dataIso: string; // YYYY-MM-DD
  dataBr: string; // DD/MM
  diaSemanaLabel: string;
  qtdAulas: number;
  objetosConhecimento: string;
  objetivosHabilidades: string;
  estrategiaDidatica: string;
  recursosAmbiente: string;
  eventoCalendarioOrigem?: string;
}

/**
 * Vigências oficiais dos 4 Bimestres de 2026 — SEDUC-SP (Resolução SEDUC Calendário Escolar 2026)
 * Início das aulas: 02/02/2026 · 1º Semestre até 06/07/2026 · Retorno 2º Semestre: 24/07/2026 · Término: 18/12/2026
 */
export const BIMESTRES_OFICIAIS_2026: BimestrePeriodo[] = [
  {
    key: '1B',
    numero: 1,
    label: '1º Bimestre',
    labelCurto: '1º BIM',
    inicio: '2026-02-02',
    fim: '2026-04-22',
    descricao: 'Início do ano letivo (02/02/2026) até encerramento do 1º Bimestre (22/04/2026)'
  },
  {
    key: '2B',
    numero: 2,
    label: '2º Bimestre',
    labelCurto: '2º BIM',
    inicio: '2026-04-23',
    fim: '2026-07-06',
    descricao: 'Início do 2º Bimestre (23/04/2026) até encerramento do 1º Semestre (06/07/2026)'
  },
  {
    key: '3B',
    numero: 3,
    label: '3º Bimestre',
    labelCurto: '3º BIM',
    inicio: '2026-07-24',
    fim: '2026-10-02',
    descricao: 'Retorno do 2º Semestre (24/07/2026) até encerramento do 3º Bimestre (02/10/2026)'
  },
  {
    key: '4B',
    numero: 4,
    label: '4º Bimestre',
    labelCurto: '4º BIM',
    inicio: '2026-10-05',
    fim: '2026-12-18',
    descricao: 'Início do 4º Bimestre (05/10/2026) até encerramento do Ano Letivo (18/12/2026)'
  }
];

/**
 * Marcos oficiais do Calendário Escolar SEDUC-SP 2026 + Feriados Nacionais, Estaduais (SP) e Municipais (São Bernardo do Campo)
 */
export const MARCOS_OFICIAIS_CALENDARIO_2026: MarcoCalendarioOficial2026[] = [
  {
    titulo: 'Início do 1º Bimestre / Ano Letivo 2026 (Acolhimento)',
    categoria: 'Acolhimento PEI',
    dataInicio: '2026-02-02',
    dataFim: '2026-02-02',
    descricao: 'Início oficial das aulas do 1º Bimestre (SEDUC-SP 2026) e acolhimento dos estudantes.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Carnaval (Ponto Facultativo)',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-02-16',
    dataFim: '2026-02-17',
    descricao: 'Recesso/ponto facultativo de Carnaval (sem aulas regulares).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Quarta-feira de Cinzas / Planejamento Escolar SEDUC',
    categoria: 'Planejamento Escolar',
    dataInicio: '2026-02-18',
    dataFim: '2026-02-20',
    descricao: 'Planejamento Escolar 2026 da equipe pedagógica (19 e 20/02 — SEDUC-SP).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Paixão de Cristo (Sexta-feira Santa)',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-04-03',
    dataFim: '2026-04-03',
    descricao: 'Feriado Nacional — Paixão de Cristo.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Tiradentes',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-04-21',
    dataFim: '2026-04-21',
    descricao: 'Feriado Nacional — Dia de Tiradentes.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 1º Bimestre 2026',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2026-04-22',
    dataFim: '2026-04-22',
    descricao: 'Data oficial de encerramento do 1º Bimestre (SEDUC-SP 2026).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Início do 2º Bimestre 2026',
    categoria: 'Evento Escolar Geral',
    dataInicio: '2026-04-23',
    dataFim: '2026-04-23',
    descricao: 'Início oficial do 2º Bimestre Letivo (SEDUC-SP 2026).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Dia Mundial do Trabalho',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-05-01',
    dataFim: '2026-05-01',
    descricao: 'Feriado Nacional — Dia do Trabalho.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Corpus Christi',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-06-04',
    dataFim: '2026-06-04',
    descricao: 'Feriado / Ponto Facultativo — Corpus Christi.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 2º Bimestre e 1º Semestre 2026',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2026-07-06',
    dataFim: '2026-07-06',
    descricao: 'Encerramento oficial do 2º Bimestre e do 1º Semestre Letivo (SEDUC-SP 2026).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Recesso Escolar e Férias de Meio de Ano (SEDUC-SP)',
    categoria: 'Recesso Escolar / Sem Aulas',
    dataInicio: '2026-07-07',
    dataFim: '2026-07-21',
    descricao: 'Férias docentes (07/07 a 21/07) e recesso escolar dos estudantes (07/07 a 23/07). Inclui 09/07 — Revolução Constitucionalista.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Replanejamento Escolar 2º Semestre (SEDUC-SP)',
    categoria: 'Planejamento Escolar',
    dataInicio: '2026-07-22',
    dataFim: '2026-07-23',
    descricao: 'Replanejamento pedagógico do 2º semestre (sem aulas regulares para estudantes).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Início do 3º Bimestre / 2º Semestre (Acolhimento)',
    categoria: 'Acolhimento PEI',
    dataInicio: '2026-07-24',
    dataFim: '2026-07-24',
    descricao: 'Retorno às aulas do 2º semestre e Acolhimento PEI (SEDUC-SP 2026).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Aniversário de São Bernardo do Campo (Feriado Municipal)',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-08-20',
    dataFim: '2026-08-20',
    descricao: 'Feriado Municipal — Aniversário de São Bernardo do Campo.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Independência do Brasil',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-09-07',
    dataFim: '2026-09-07',
    descricao: 'Feriado Nacional — Independência do Brasil.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 3º Bimestre 2026',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2026-10-02',
    dataFim: '2026-10-02',
    descricao: 'Data oficial de encerramento do 3º Bimestre (SEDUC-SP 2026).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Início do 4º Bimestre 2026',
    categoria: 'Evento Escolar Geral',
    dataInicio: '2026-10-05',
    dataFim: '2026-10-05',
    descricao: 'Início oficial do 4º Bimestre Letivo (SEDUC-SP 2026).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Nossa Senhora Aparecida',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-10-12',
    dataFim: '2026-10-12',
    descricao: 'Feriado Nacional — Padroeira do Brasil.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Dia de Finados',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-11-02',
    dataFim: '2026-11-02',
    descricao: 'Feriado Nacional — Finados.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Dia da Consciência Negra',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2026-11-20',
    dataFim: '2026-11-20',
    descricao: 'Feriado Nacional e Municipal — Dia Nacional de Zumbi e da Consciência Negra.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 4º Bimestre e Ano Letivo 2026',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2026-12-18',
    dataFim: '2026-12-18',
    descricao: 'Encerramento oficial do 4º Bimestre e do Ano Letivo de 2026 (SEDUC-SP).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Recesso Escolar de Fim de Ano',
    categoria: 'Recesso Escolar / Sem Aulas',
    dataInicio: '2026-12-19',
    dataFim: '2026-12-31',
    descricao: 'Recesso escolar de final de ano (SEDUC-SP 2026).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  }
];

export const BIMESTRES_OFICIAIS_2027: BimestrePeriodo[] = [
  {
    key: '1B',
    numero: 1,
    label: '1º Bimestre',
    labelCurto: '1º BIM',
    inicio: '2027-02-01',
    fim: '2027-04-23',
    descricao: 'Início do ano letivo (01/02/2027) até encerramento do 1º Bimestre (23/04/2027)'
  },
  {
    key: '2B',
    numero: 2,
    label: '2º Bimestre',
    labelCurto: '2º BIM',
    inicio: '2027-04-26',
    fim: '2027-07-02',
    descricao: 'Início do 2º Bimestre (26/04/2027) até encerramento do 1º Semestre (02/07/2027)'
  },
  {
    key: '3B',
    numero: 3,
    label: '3º Bimestre',
    labelCurto: '3º BIM',
    inicio: '2027-07-26',
    fim: '2027-10-01',
    descricao: 'Retorno do 2º Semestre (26/07/2027) até encerramento do 3º Bimestre (01/10/2027)'
  },
  {
    key: '4B',
    numero: 4,
    label: '4º Bimestre',
    labelCurto: '4º BIM',
    inicio: '2027-10-04',
    fim: '2027-12-17',
    descricao: 'Início do 4º Bimestre (04/10/2027) até encerramento do Ano Letivo (17/12/2027)'
  }
];

export const MARCOS_OFICIAIS_CALENDARIO_2027: MarcoCalendarioOficial2026[] = [
  {
    titulo: 'Início do 1º Bimestre / Ano Letivo 2027 (Acolhimento)',
    categoria: 'Acolhimento PEI',
    dataInicio: '2027-02-01',
    dataFim: '2027-02-01',
    descricao: 'Início previsto das aulas do 1º Bimestre (SEDUC-SP 2027) e acolhimento dos estudantes.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Carnaval 2027 (Ponto Facultativo)',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-02-08',
    dataFim: '2027-02-09',
    descricao: 'Recesso/ponto facultativo de Carnaval 2027 (sem aulas regulares).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Quarta-feira de Cinzas / Planejamento Escolar 2027',
    categoria: 'Planejamento Escolar',
    dataInicio: '2027-02-10',
    dataFim: '2027-02-12',
    descricao: 'Planejamento Escolar 2027 da equipe pedagógica.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Paixão de Cristo (Sexta-feira Santa)',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-03-26',
    dataFim: '2027-03-26',
    descricao: 'Feriado Nacional — Paixão de Cristo (2027).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Tiradentes',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-04-21',
    dataFim: '2027-04-21',
    descricao: 'Feriado Nacional — Dia de Tiradentes.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 1º Bimestre 2027',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2027-04-23',
    dataFim: '2027-04-23',
    descricao: 'Encerramento do 1º Bimestre (Calendário Base 2027).',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Início do 2º Bimestre 2027',
    categoria: 'Evento Escolar Geral',
    dataInicio: '2027-04-26',
    dataFim: '2027-04-26',
    descricao: 'Início do 2º Bimestre Letivo 2027.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Dia Mundial do Trabalho',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-05-01',
    dataFim: '2027-05-01',
    descricao: 'Feriado Nacional — Dia do Trabalho.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Corpus Christi',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-05-27',
    dataFim: '2027-05-27',
    descricao: 'Feriado / Ponto Facultativo — Corpus Christi (2027).',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 2º Bimestre e 1º Semestre 2027',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2027-07-02',
    dataFim: '2027-07-02',
    descricao: 'Encerramento do 2º Bimestre e do 1º Semestre Letivo 2027.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Recesso Escolar e Férias de Meio de Ano 2027',
    categoria: 'Recesso Escolar / Sem Aulas',
    dataInicio: '2027-07-05',
    dataFim: '2027-07-23',
    descricao: 'Recesso escolar de meio de ano (inclui 09/07 — Revolução Constitucionalista) e replanejamento de 2º semestre.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Início do 3º Bimestre / 2º Semestre 2027 (Acolhimento)',
    categoria: 'Acolhimento PEI',
    dataInicio: '2027-07-26',
    dataFim: '2027-07-26',
    descricao: 'Retorno às aulas do 2º semestre 2027 e Acolhimento PEI.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Aniversário de São Bernardo do Campo (Feriado Municipal)',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-08-20',
    dataFim: '2027-08-20',
    descricao: 'Feriado Municipal — Aniversário de São Bernardo do Campo.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Independência do Brasil',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-09-07',
    dataFim: '2027-09-07',
    descricao: 'Feriado Nacional — Independência do Brasil.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 3º Bimestre 2027',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2027-10-01',
    dataFim: '2027-10-01',
    descricao: 'Encerramento do 3º Bimestre Letivo 2027.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Início do 4º Bimestre 2027',
    categoria: 'Evento Escolar Geral',
    dataInicio: '2027-10-04',
    dataFim: '2027-10-04',
    descricao: 'Início do 4º Bimestre Letivo 2027.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Nossa Senhora Aparecida',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-10-12',
    dataFim: '2027-10-12',
    descricao: 'Feriado Nacional — Padroeira do Brasil.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Dia de Finados',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-11-02',
    dataFim: '2027-11-02',
    descricao: 'Feriado Nacional — Finados.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Proclamação da República',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-11-15',
    dataFim: '2027-11-15',
    descricao: 'Feriado Nacional — Proclamação da República.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Dia da Consciência Negra',
    categoria: 'Feriado / Ponto Facultativo',
    dataInicio: '2027-11-20',
    dataFim: '2027-11-20',
    descricao: 'Feriado Nacional e Municipal — Dia Nacional de Zumbi e da Consciência Negra.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Encerramento do 4º Bimestre e Ano Letivo 2027',
    categoria: 'Conselho de Classe & Série',
    dataInicio: '2027-12-17',
    dataFim: '2027-12-17',
    descricao: 'Encerramento previsto do 4º Bimestre e do Ano Letivo de 2027.',
    naoLetivo: false,
    atribuirA: 'TODA A EQUIPE'
  },
  {
    titulo: 'Recesso Escolar de Fim de Ano 2027',
    categoria: 'Recesso Escolar / Sem Aulas',
    dataInicio: '2027-12-18',
    dataFim: '2027-12-31',
    descricao: 'Recesso escolar de final de ano 2027.',
    naoLetivo: true,
    atribuirA: 'TODA A EQUIPE'
  }
];

export const DIAS_SEMANA_LABELS: Record<DiaSemanaChave, string> = {
  segunda: 'Segunda-feira',
  terca: 'Terça-feira',
  quarta: 'Quarta-feira',
  quinta: 'Quinta-feira',
  sexta: 'Sexta-feira'
};

export const DIAS_SEMANA_CURTOS: Record<DiaSemanaChave, string> = {
  segunda: 'Seg',
  terca: 'Ter',
  quarta: 'Qua',
  quinta: 'Qui',
  sexta: 'Sex'
};

export function obterBimestresPadraoPorAno(ano = 2026): BimestrePeriodo[] {
  const y = Number(ano) || 2026;
  if (y === 2026) return BIMESTRES_OFICIAIS_2026.map((b) => ({ ...b }));
  if (y === 2027) return BIMESTRES_OFICIAIS_2027.map((b) => ({ ...b }));
  const yStr = String(y);
  return BIMESTRES_OFICIAIS_2027.map((b) => ({
    ...b,
    inicio: b.inicio.replace(/^2027-/, `${yStr}-`),
    fim: b.fim.replace(/^2027-/, `${yStr}-`),
    descricao: String(b.descricao || '').replace(/2027/g, yStr)
  }));
}

export function obterMarcosCalendarioPorAno(ano = 2026): MarcoCalendarioOficial2026[] {
  const y = Number(ano) || 2026;
  if (y === 2026) return MARCOS_OFICIAIS_CALENDARIO_2026.map((m) => ({ ...m }));
  if (y === 2027) return MARCOS_OFICIAIS_CALENDARIO_2027.map((m) => ({ ...m }));
  const yStr = String(y);
  return MARCOS_OFICIAIS_CALENDARIO_2027.map((m) => ({
    ...m,
    titulo: m.titulo.replace(/2027/g, yStr),
    dataInicio: m.dataInicio.replace(/^2027-/, `${yStr}-`),
    dataFim: m.dataFim.replace(/^2027-/, `${yStr}-`),
    descricao: m.descricao.replace(/2027/g, yStr)
  }));
}

export function normalizarBimestresDoAno(
  custom?: Partial<BimestrePeriodo>[] | null,
  ano = 2026
): BimestrePeriodo[] {
  const base = obterBimestresPadraoPorAno(ano);
  if (!Array.isArray(custom) || custom.length === 0) {
    return base;
  }
  return base.map((def) => {
    const found = custom.find((c) => c && String(c.key || '').toUpperCase() === def.key);
    const inicio = found?.inicio && /^\d{4}-\d{2}-\d{2}$/.test(found.inicio) ? found.inicio : def.inicio;
    const fim = found?.fim && /^\d{4}-\d{2}-\d{2}$/.test(found.fim) ? found.fim : def.fim;
    return {
      ...def,
      inicio,
      fim: fim >= inicio ? fim : def.fim,
      descricao: found?.descricao || def.descricao
    };
  });
}

export function normalizarBimestres2026(custom?: Partial<BimestrePeriodo>[] | null): BimestrePeriodo[] {
  return normalizarBimestresDoAno(custom, 2026);
}

export function obterBimestreDaData(
  ymd: string,
  bimestres: BimestrePeriodo[] = BIMESTRES_OFICIAIS_2026
): BimestrePeriodo | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  return bimestres.find((b) => ymd >= b.inicio && ymd <= b.fim) || null;
}

export function formatarDataCurtaBr(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(ymd)) return ymd || '';
  const [, m, d] = ymd.slice(0, 10).split('-');
  return `${d}/${m}`;
}

export function formatarDataCompletaBr(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(ymd)) return ymd || '';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function diaDaSemanaDateParaChave(dayOfWeek: number): DiaSemanaChave | null {
  switch (dayOfWeek) {
    case 1:
      return 'segunda';
    case 2:
      return 'terca';
    case 3:
      return 'quarta';
    case 4:
      return 'quinta';
    case 5:
      return 'sexta';
    default:
      return null;
  }
}

export function normalizarDiaSemanaParaChave(raw?: string): DiaSemanaChave | null {
  const s = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!s) return null;
  if (s.startsWith('seg')) return 'segunda';
  if (s.startsWith('ter')) return 'terca';
  if (s.startsWith('qua')) return 'quarta';
  if (s.startsWith('qui')) return 'quinta';
  if (s.startsWith('sex')) return 'sexta';
  return null;
}

function ehEventoNaoLetivo(ev: EventoCalendarioSimplificado): boolean {
  const cat = String(ev.categoria || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tit = String(ev.titulo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    cat.includes('feriado') ||
    cat.includes('facultativo') ||
    cat.includes('recesso') ||
    cat.includes('sem aula') ||
    cat.includes('suspens') ||
    cat.includes('ferias') ||
    cat.includes('planejamento') ||
    tit.includes('recesso') ||
    tit.includes('sem aula') ||
    tit.includes('feriado') ||
    tit.includes('replanejamento') ||
    (tit.includes('planejamento') && !tit.includes('aula'))
  );
}

function ehEventoReposicaoSabado(ev: EventoCalendarioSimplificado): boolean {
  const cat = String(ev.categoria || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tit = String(ev.titulo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return cat.includes('reposicao') || cat.includes('sabado letivo') || tit.includes('sabado letivo');
}

function ehEventoMarcoPedagogicoEspecial(ev: EventoCalendarioSimplificado): boolean {
  const cat = String(ev.categoria || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tit = String(ev.titulo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    cat.includes('acolhimento') ||
    cat.includes('conselho') ||
    cat.includes('avaliac') ||
    cat.includes('provao') ||
    cat.includes('reuniao de pais') ||
    tit.includes('acolhimento') ||
    tit.includes('recuperacao') ||
    tit.includes('estudos intensivos') ||
    tit.includes('simulado') ||
    tit.includes('reuniao de pais') ||
    tit.includes('conselho de classe') ||
    tit.includes('prova paulista') ||
    tit.includes('saresp')
  );
}

function formatarRotuloNumeroAulas(inicioNum: number, qtd: number): string {
  if (qtd <= 1) return `Aula ${inicioNum}`;
  if (qtd === 2) return `Aula ${inicioNum} e ${inicioNum + 1}`;
  const nums: number[] = [];
  for (let i = 0; i < qtd; i++) nums.push(inicioNum + i);
  const ultimo = nums.pop();
  return `Aulas ${nums.join(', ')} e ${ultimo}`;
}

function iterarDatasIso(inicioIso: string, fimIso: string): string[] {
  const res: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicioIso) || !/^\d{4}-\d{2}-\d{2}$/.test(fimIso)) return res;
  const [y1, m1, d1] = inicioIso.split('-').map(Number);
  const [y2, m2, d2] = fimIso.split('-').map(Number);
  const cur = new Date(y1, m1 - 1, d1);
  const end = new Date(y2, m2 - 1, d2);
  let guard = 0;
  while (cur <= end && guard < 370) {
    const yy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    res.push(`${yy}-${mm}-${dd}`);
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return res;
}

/**
 * Gera automaticamente o cronograma de aulas do Guia de Aprendizagem cruzando:
 * 1) Período do Bimestre (Calendário SEDUC-SP 2026)
 * 2) Dias da semana e quantidade de aulas do professor na turma (Horários PEI)
 * 3) Eventos reais da Agenda Escolar + Feriados/Recessos Oficiais 2026
 */
export function gerarCronogramaAulasBimestre(params: {
  bimestre: BimestrePeriodo;
  aulasPorDia: AulasPorDiaSemana;
  eventosAgenda: EventoCalendarioSimplificado[];
  incluirMarcosCalendario?: boolean;
}): {
  linhas: LinhaCronogramaGerada[];
  totalAulasPrevistas: number;
  diasPuladosFeriado: Array<{ dataBr: string; motivo: string }>;
  marcosIncluidos: number;
} {
  const { bimestre, aulasPorDia, eventosAgenda, incluirMarcosCalendario = true } = params;

  const anoRefBimestre = Number(String(bimestre?.inicio || '').slice(0, 4)) || 2026;
  const marcosAno = obterMarcosCalendarioPorAno(anoRefBimestre);

  // Mescla eventos da agenda da escola com os feriados/recessos oficiais do ano do bimestre (evitando duplicata por data+título)
  const eventosCombinados: EventoCalendarioSimplificado[] = [...(eventosAgenda || [])];
  for (const m of marcosAno) {
    if (!m.naoLetivo && !m.titulo.toLowerCase().includes('acolhimento')) continue;
    const jaExiste = eventosCombinados.some(
      (ev) =>
        ev.dataInicio === m.dataInicio &&
        String(ev.titulo || '')
          .toLowerCase()
          .includes(m.titulo.slice(0, 10).toLowerCase())
    );
    if (!jaExiste) {
      eventosCombinados.push({
        titulo: m.titulo,
        categoria: m.categoria,
        descricao: m.descricao,
        dataInicio: m.dataInicio,
        dataFim: m.dataFim
      });
    }
  }

  const datas = iterarDatasIso(bimestre.inicio, bimestre.fim);
  const linhas: LinhaCronogramaGerada[] = [];
  const diasPuladosFeriado: Array<{ dataBr: string; motivo: string }> = [];
  let contadorAula = 1;
  let marcosIncluidos = 0;

  for (const ymd of datas) {
    const [yy, mm, dd] = ymd.split('-').map(Number);
    const dt = new Date(yy, mm - 1, dd);
    const dow = dt.getDay(); // 0=Dom, 6=Sab
    const isWeekend = dow === 0 || dow === 6;

    const eventosDoDia = eventosCombinados.filter((ev) => {
      const start = String(ev.dataInicio || '').slice(0, 10);
      const end = String(ev.dataFim || start).slice(0, 10);
      return Boolean(start) && ymd >= start && ymd <= end;
    });

    const reposicaoEv = eventosDoDia.find(ehEventoReposicaoSabado);
    const feriadoEv = eventosDoDia.find(ehEventoNaoLetivo);

    // Determina qual dia da semana de grade vigora nesta data
    let diaChave: DiaSemanaChave | null = null;
    let isSabadoLetivo = false;
    if (isWeekend) {
      if (reposicaoEv) {
        diaChave = normalizarDiaSemanaParaChave(reposicaoEv.diaDuplicado) || 'segunda';
        isSabadoLetivo = true;
      } else {
        continue;
      }
    } else {
      diaChave = diaDaSemanaDateParaChave(dow);
    }

    if (!diaChave) continue;
    const qtdAulasNoDia = Number(aulasPorDia[diaChave] || 0);
    if (qtdAulasNoDia <= 0) continue;

    const dataBr = formatarDataCurtaBr(ymd);
    const diaSemanaLabel = isSabadoLetivo
      ? `Sábado Letivo (${DIAS_SEMANA_CURTOS[diaChave]})`
      : DIAS_SEMANA_LABELS[diaChave];

    // Se for feriado / recesso / planejamento sem aula, pula e registra no resumo
    if (feriadoEv && !isSabadoLetivo) {
      diasPuladosFeriado.push({
        dataBr,
        motivo: feriadoEv.titulo || feriadoEv.categoria || 'Sem aulas'
      });
      continue;
    }

    // Verifica marcos pedagógicos relevantes no dia em que o professor dá aula
    const marcosDia = incluirMarcosCalendario
      ? eventosDoDia.filter((ev) => !ehEventoNaoLetivo(ev) && !ehEventoReposicaoSabado(ev) && ehEventoMarcoPedagogicoEspecial(ev))
      : [];

    const ehAcolhimentoPuro =
      marcosDia.length > 0 &&
      marcosDia.some((m) => String(m.titulo || m.categoria || '').toLowerCase().includes('acolhimento')) &&
      ymd === bimestre.inicio;

    const ehRecuperacao =
      marcosDia.length > 0 &&
      marcosDia.some((m) => {
        const txt = String(m.titulo || '').toLowerCase();
        return txt.includes('recupera') || txt.includes('estudos intensivos');
      });

    if (ehAcolhimentoPuro) {
      marcosIncluidos++;
      linhas.push({
        id: `ev_${ymd}_${linhas.length}`,
        tipo: 'evento',
        aulaLabel: dataBr,
        tituloTema: '',
        dataIso: ymd,
        dataBr,
        diaSemanaLabel,
        qtdAulas: 0,
        objetosConhecimento: 'Acolhimento',
        objetivosHabilidades: '',
        estrategiaDidatica: '',
        recursosAmbiente: '',
        eventoCalendarioOrigem: marcosDia.map((m) => m.titulo).join(' · ')
      });
      continue;
    }

    const aulaLabel = ehRecuperacao
      ? 'Semana de recuperação'
      : formatarRotuloNumeroAulas(contadorAula, qtdAulasNoDia);

    if (!ehRecuperacao) {
      contadorAula += qtdAulasNoDia;
    }

    const marcosTexto = marcosDia.map((m) => m.titulo).filter(Boolean).join(' · ');
    if (marcosTexto) marcosIncluidos++;

    linhas.push({
      id: `aula_${ymd}_${linhas.length}`,
      tipo: 'aula',
      aulaLabel,
      tituloTema: '',
      dataIso: ymd,
      dataBr,
      diaSemanaLabel,
      qtdAulas: qtdAulasNoDia,
      objetosConhecimento: ehRecuperacao ? marcosTexto : '',
      objetivosHabilidades: '',
      estrategiaDidatica: '',
      recursosAmbiente: '',
      eventoCalendarioOrigem: marcosTexto || (isSabadoLetivo ? `Sábado Letivo — ${reposicaoEv?.titulo || 'Reposição'}` : undefined)
    });
  }

  return {
    linhas,
    totalAulasPrevistas: Math.max(0, contadorAula - 1),
    diasPuladosFeriado,
    marcosIncluidos
  };
}

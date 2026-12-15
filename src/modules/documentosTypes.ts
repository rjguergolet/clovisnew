/**
 * src/modules/documentosTypes.ts
 * Tipos e padrões oficiais do Módulo Documentos — EE Prof. Clóvis de Lucca (PEI)
 * Inclui Guia de Aprendizagem (padrão oficial da escola) e integração com Horários + Calendário 2026.
 */

import { AulasPorDiaSemana, BimestreChave, BimestrePeriodo, EventoCalendarioSimplificado } from './calendarioEscolar2026';

export interface GuiaAulaLinha {
  id: string;
  tipo: 'aula' | 'evento';
  aulaLabel: string; // Ex.: "Aula 1 e 2", "Semana de recuperação", "24/07"
  tituloTema: string; // Ex.: "Impacto ambiental"
  dataIso: string; // YYYY-MM-DD (opcional para linhas manuais)
  dataBr: string; // DD/MM
  diaSemanaLabel?: string;
  qtdAulas?: number;
  objetosConhecimento: string;
  objetivosHabilidades: string;
  estrategiaDidatica: string;
  recursosAmbiente: string;
  eventoCalendarioOrigem?: string;
}

export interface GuiaAprendizagemDocumento {
  chaveDocumento: string; // Ex.: GUIA_2026_3B_<profKey>_<discKey>_<seriesKey>
  anoLetivo: number;
  bimestre: BimestreChave;
  professorNome: string;
  professorEmail: string;
  componenteCurricular: string;
  ensino: 'Ensino Fundamental' | 'Ensino Médio' | string;
  series: string; // Ex.: "1ª A" ou "1ª A, 1ª B"
  turmasChaves: string[]; // Ex.: ["1A"]
  cabecalhoEscola: string;
  cabecalhoEndereco: string;
  tituloGuia: string;
  subtituloEscola: string;
  temaTransversalIntro: string;
  temasTransversaisSelecionados: string[];
  temaTransversalTexto: string;
  atividadesAdaptadas: string;
  aulas: GuiaAulaLinha[];
  valoresTrabalhados: string;
  premissas: string;
  criteriosAvaliacao: string;
  referenciasProfessor: string;
  referenciasEstudante: string;
  validadoPor: string;
  dataValidacao: string; // YYYY-MM-DD
  createdByEmail?: string;
  updatedByNome?: string;
  updatedAt?: string;
}

export interface TurmaDisciplinaProfessor {
  turma: string;
  turmaExibicao: string;
  turmaChave: string;
  ensino: 'Ensino Fundamental' | 'Ensino Médio';
  disciplina: string;
  aulasPorDia: AulasPorDiaSemana;
  totalAulasSemana: number;
}

export interface ProfessorGradeContexto {
  nome: string;
  email: string;
  cargo: string;
  roleNorm: string;
  apelidoHorario: string;
  turmasDisciplinas: TurmaDisciplinaProfessor[];
}

export interface ValidadorDocumentoItem {
  nome: string;
  cargo: string;
  roleNorm: string;
}

export interface ContextoDocumentosResponse {
  anoLetivo: number;
  usuarioAtual: {
    nome: string;
    email: string;
    roleNorm: string;
    professorGradeNome: string;
  };
  podeVerTodosProfessores: boolean;
  bimestres: BimestrePeriodo[];
  eventosCalendario: EventoCalendarioSimplificado[];
  professoresGrade: ProfessorGradeContexto[];
  validadores: ValidadorDocumentoItem[];
  guiasSalvos: GuiaAprendizagemDocumento[];
}

export const TEMAS_TRANSVERSAIS_PCN_PADRAO: Array<{ id: string; titulo: string; texto: string }> = [
  {
    id: 'etica',
    titulo: 'Ética',
    texto: 'Ética (Respeito Mútuo, Justiça, Diálogo, Solidariedade),'
  },
  {
    id: 'saude',
    titulo: 'Saúde',
    texto: 'Saúde (cuidados com o próprio corpo, prevenção de doenças, qualidade de vida, saúde física, mental, profilaxia),'
  },
  {
    id: 'orientacao_sexual',
    titulo: 'Orientação Sexual',
    texto: 'Orientação Sexual (Corpo: Matriz da sexualidade, relações de gênero, prevenção das doenças sexualmente transmissíveis),'
  },
  {
    id: 'meio_ambiente',
    titulo: 'Meio Ambiente',
    texto: 'Meio Ambiente (Os ciclos da natureza, sociedade e meio ambiente, manejo e conservação ambiental),'
  },
  {
    id: 'pluralidade_cultural',
    titulo: 'Pluralidade Cultural',
    texto: 'Pluralidade Cultural (Pluralidade Cultural e a Vida das Crianças no Brasil, constituição da pluralidade cultural no Brasil, o Ser Humano como agente social e produtor de cultura, Pluralidade Cultural e Cidadania),'
  },
  {
    id: 'trabalho_consumo',
    titulo: 'Trabalho e Consumo',
    texto: 'Trabalho e Consumo (Relações de Trabalho; Trabalho, Consumo, Meio Ambiente e Saúde; Consumo, Meios de Comunicação de Massas, Publicidade e Vendas; Direitos Humanos, Cidadania).'
  }
];

export const CABECALHO_GUIA_PADRAO = {
  escola: 'ESCOLA ESTADUAL PROFESSOR CLOVIS DE LUCCA',
  endereco: 'Rua dos Vianas, Nº1915 – Baeta Neves – CEP. 09760-510 – São Bernardo do Campo – SP',
  subtituloEscola: 'PEI PROFº CLOVIS DE LUCCA'
};

export const TEXTO_TEMA_TRANSVERSAL_INTRO =
  "Os temas transversais são constituídos pelos Parâmetros Curriculares Nacionais (PCN's) e compreendem seis áreas:";

export const TEXTO_ATIVIDADES_ADAPTADAS_PADRAO =
  'As estratégias e recursos didáticos serão adaptados conforme as orientações do Atendimento Educacional Especializado (AEE) e do Plano de Desenvolvimento Individual (PDI) do estudante. A flexibilização curricular será ajustada de acordo com a potencialidade de cada estudante, com o intuito de proporcionar acessibilidade metodológica, assegurando o cumprimento do direito à educação previsto na Lei Brasileira de Inclusão (Lei nº 13.146/15).';

export const VALORES_TRABALHADOS_PADRAO = [
  '• Os 4 pilares da educação',
  '• Pedagogia da Presença',
  '• Educação Interdimensional',
  '• Protagonismo Juvenil'
].join('\n');

export const PREMISSAS_PEI_PADRAO = [
  '• Formação continuada',
  '• Corresponsabilidade',
  '• Protagonismo',
  '• Excelência em Gestão',
  '• Replicabilidade'
].join('\n');

export const CRITERIOS_AVALIACAO_PADRAO = [
  'Engajamento',
  'Realização das atividades propostas',
  'Organização dos registros',
  'Checagem contínua da participação do(a)s estudantes nas Tarefas SP.',
  'Prova Paulista'
].join('\n');

export const REFERENCIAS_PROFESSOR_PADRAO =
  'Material Digital CMSP; Currículo Paulista; Livro PNLD; Portal do Professor (MEC); Repositório CMSP.';

export const REFERENCIAS_ESTUDANTE_PADRAO =
  'Currículo em Ação – Estudante. Disponível em: https://repositorio.educacao.sp.gov.br/Inicio/MidiasCMSP';

export function montarTextoTemasTransversais(idsSelecionados: string[]): string {
  const ativos = TEMAS_TRANSVERSAIS_PCN_PADRAO.filter((t) => idsSelecionados.includes(t.id));
  if (ativos.length === 0) return '';
  return ativos.map((t) => t.texto).join('\n');
}

export function formatarSerieExibicao(turmaRaw: string): {
  exibicao: string;
  ensino: 'Ensino Fundamental' | 'Ensino Médio';
  chave: string;
} {
  const s = String(turmaRaw || '').trim().toUpperCase();
  const norm = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(TURMA|ENSINO|MEDIO|FUNDAMENTAL|PEI|INTEGRAL|MANHA|TARDE|NOITE|REGULAR|EM|EF)\b/g, ' ')
    .replace(/[^0-9A-Z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const m = norm.match(/\b(\d)\s*(?:O|A)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/) || norm.match(/\b(\d)([A-Z])\b/);
  if (m) {
    const num = parseInt(m[1], 10);
    const letra = m[2];
    const chave = `${num}${letra}`;
    if (num >= 6 && num <= 9) {
      return {
        exibicao: `${num}º ${letra}`,
        ensino: 'Ensino Fundamental',
        chave
      };
    }
    return {
      exibicao: `${num}ª ${letra}`,
      ensino: 'Ensino Médio',
      chave
    };
  }
  const isFund = /[6-9]/.test(s);
  return {
    exibicao: turmaRaw.trim(),
    ensino: isFund ? 'Ensino Fundamental' : 'Ensino Médio',
    chave: norm.replace(/\s+/g, '')
  };
}

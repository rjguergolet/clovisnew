export type BimestreAee = '1B' | '2B' | '3B' | '4B';

export const BIMESTRES_AEE: ReadonlyArray<{ key: BimestreAee; label: string; curto: string }> = [
  { key: '1B', label: '1º Bimestre', curto: '1B' },
  { key: '2B', label: '2º Bimestre', curto: '2B' },
  { key: '3B', label: '3º Bimestre', curto: '3B' },
  { key: '4B', label: '4º Bimestre', curto: '4B' }
];

export function formatarBimestreLabel(bim?: string): string {
  const found = BIMESTRES_AEE.find((b) => b.key === bim);
  return found ? found.label : '1º Bimestre';
}

export interface AlunoAeeResumo {
  ra: string;
  nome: string;
  turma: string;
  turmaChave: string;
  segmento: string;
  dataNascimento: string;
  sexo: string;
  turno: string;
  responsavel: string;
  endereco?: string;
  telefone?: string;
  aee: boolean;
  infoAEE: string;
  tutor: string;
}

export interface ParticipanteAee {
  nome: string;
  cargo?: string;
  roleNorm: string;
  disciplina?: string;
}

export interface ParticipantesAeeContexto {
  diretores: ParticipanteAee[];
  vices: ParticipanteAee[];
  cgpgs: ParticipanteAee[];
  profsAee: ParticipanteAee[];
  todosProfessores: ParticipanteAee[];
  professoresPorTurma: Record<string, Array<{ nome: string; disciplina: string; roleNorm: string }>>;
}

export interface ProfessorAssinaturaPaee {
  nome: string;
  disciplina: string;
}

export interface CabecalhoAee {
  unidadeRegional: string;
  escola: string;
  endereco: string;
}

export interface PaeeDocumento {
  chaveDocumento: string;
  tipoDocumento: 'PAEE';
  anoLetivo?: number;
  bimestre: BimestreAee;
  raAluno: string;
  cabecalho: CabecalhoAee;
  nomeCompleto: string;
  dataNascimento: string;
  sexo: '' | 'Feminino' | 'Masculino';
  escola: string;
  turno: string;
  turma: string;
  anoEscolaridade: string;
  elegibilidade: string[];
  nivelApoio: '' | 'Nível 1' | 'Nível 2' | 'Nível 3';
  observacoesNivelApoio: string;
  estudoDeCasoRelato: string;
  servicosApoio: string[];
  atividadesProfissionalApoio: string[];
  motivosIndicacaoApoio: string;
  habilidadesDesenvolvidasAee: string;
  estrategiasAee: string;
  planejamentoBimestral: {
    b1: string;
    b2: string;
    b3: string;
    b4: string;
  };
  orientacoesProfessorRegente: string;
  orientacoesEnsinoColaborativo: string;
  orientacoesEquipeGestoraOutros: string;
  materiaisRecursosAcessibilidade: string;
  materiaisPddePaulista: string;
  medidasSuperacaoBarreiras: string;
  assinaturas: {
    diretor: string;
    coordenadorGestaoPedagogica: string;
    professorEspecializado: string;
    professorEnsinoColaborativo: string;
    professoresRegentes: ProfessorAssinaturaPaee[];
    responsavelLegal: string;
    dataDocumento: string;
  };
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AcolhimentoDocumento {
  chaveDocumento: string;
  tipoDocumento: 'ACOLHIMENTO';
  anoLetivo?: number;
  bimestre: BimestreAee;
  raAluno: string;
  cabecalho: CabecalhoAee;
  escola: string;
  nomeAluno: string;
  serieAno: string;
  dataAcolhimentoInicial: string;
  dataRetornoBimestral: string;
  eixos: {
    relatorioEstudoCasoApresentado: boolean;
    relatorioEstudoCasoTexto: string;
    apoiosRecursosApresentados: boolean;
    apoiosRecursosTexto: string;
    objetivosMetasPaeeApresentados: boolean;
    objetivosMetasPaeeTexto: string;
    frequenciaOrganizacaoExplicada: boolean;
    frequenciaOrganizacaoTexto: string;
    orientacoesFamiliaCasa: string;
  };
  assinaturas: {
    diretor: string;
    coordenadorGestaoPedagogica: string;
    professorEspecializado: string;
    professoresRegentes: ProfessorAssinaturaPaee[];
    responsavelLegal: string;
    dataDocumento: string;
  };
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface RelatorioBimestralAeeDocumento {
  chaveDocumento: string;
  tipoDocumento: 'RELATORIO_BIMESTRAL';
  bimestre: BimestreAee;
  raAluno: string;
  cabecalho: CabecalhoAee;
  escola: string;
  nomeAluno: string;
  serieAno: string;
  dataRelatorio: string;
  respostas: {
    q1ObjetivosAprendizagem: string;
    q2MetodologiasRecursos: string;
    q3ProgressosIdentificados: string;
    q4DesafiosEnfrentados: string;
    q5IntervencoesAdaptacoes: string;
  };
  assinaturas: {
    diretor: string;
    coordenadorGestaoPedagogica: string;
    professorEspecializado: string;
    professoresRegentes: ProfessorAssinaturaPaee[];
    responsavelLegal: string;
    dataDocumento: string;
  };
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const RELATORIO_BIMESTRAL_PERGUNTAS: ReadonlyArray<{
  key: keyof RelatorioBimestralAeeDocumento['respostas'];
  enunciado: string;
  placeholder: string;
}> = [
  {
    key: 'q1ObjetivosAprendizagem',
    enunciado: '1 - Quais objetivos de aprendizagem foram definidos para o estudante neste período?',
    placeholder: 'Descreva os objetivos de aprendizagem definidos para o estudante ao longo do bimestre...'
  },
  {
    key: 'q2MetodologiasRecursos',
    enunciado:
      '2 - Quais metodologias, recursos e abordagens foram aplicados para favorecer o desenvolvimento do estudante?',
    placeholder:
      'Detalhe as metodologias, adaptações pedagógicas, recursos de acessibilidade e abordagens utilizadas...'
  },
  {
    key: 'q3ProgressosIdentificados',
    enunciado:
      '3 - Quais progressos foram identificados no desempenho acadêmico, na participação ou nas habilidades do estudante ao longo do bimestre?',
    placeholder:
      'Relate os avanços observados na aprendizagem, autonomia, comunicação, participação e socialização...'
  },
  {
    key: 'q4DesafiosEnfrentados',
    enunciado:
      '4 - Quais desafios foram enfrentados pelo estudante durante o bimestre? Há fatores que impactaram seu processo de aprendizagem?',
    placeholder:
      'Registre as dificuldades, barreiras pedagógicas ou fatores contextuais que impactaram o processo de aprendizagem...'
  },
  {
    key: 'q5IntervencoesAdaptacoes',
    enunciado:
      '5 - Quais intervenções, adaptações ou apoios serão implementados para enfrentar os desafios identificados e promover avanços?',
    placeholder:
      'Apresente as intervenções, encaminhamentos, adaptações e apoios planejados para o próximo período...'
  }
];

export const PAEE_OPCOES_ELEGIBILIDADE = [
  'Deficiência Intelectual',
  'Deficiência Visual',
  'Deficiência Física',
  'Deficiência Auditiva/Surdez',
  'Surdocegueira',
  'Deficiência Múltipla*',
  'Altas habilidades/superdotação',
  'Transtorno do Espectro Autista'
] as const;

export const PAEE_NIVEIS_APOIO = ['Nível 1', 'Nível 2', 'Nível 3'] as const;

export const PAEE_SERVICOS_APOIO = [
  'Recursos Pedagógicos, de Acessibilidade e de Tecnologia Assistiva.',
  'Professor de Libras ou Professor interlocutor de Libras',
  'Professor Instrutor-mediador ou Guia-intérprete',
  'Serviço de Profissional de Apoio Escolar'
] as const;

export const PAEE_ATIVIDADES_PROFISSIONAL_APOIO = [
  'Alimentação, no cotidiano escolar;',
  'Higiene pessoal, íntima e bucal, incluindo o apoio para utilização do banheiro no cotidiano escolar;',
  'Locomoção nos ambientes escolares e espaços alternativos para atividades escolares;',
  'Autocuidado no cotidiano escolar;',
  'Mediação e auxílio à superação dos desafios gerais relacionados às atividades escolares;',
  'Suporte à comunicação e à interação social;',
  'Instrumentos para oportunizar a socialização.'
] as const;

export interface AcompanhamentoClinicoItem {
  especialidade: string;
  profissional: string;
  contato: string;
  local: string;
  horario: string;
  diasSemana: string;
}

export interface EstudoDeCasoAeeDocumento {
  chaveDocumento: string;
  tipoDocumento: 'ESTUDO_DE_CASO';
  raAluno: string;
  cabecalho: CabecalhoAee;
  nomeEstudante: string;
  dataNascimento: string;
  idade: string;
  escola: string;
  anoSerie: string;
  turno: string;
  enderecoResidencial: string;
  responsaveis: string;
  telefone: string;
  contatoEmergencia: string;
  elegibilidade: string[];
  elegibilidadeOutros: string;
  nivelApoio: '' | 'Nível de Apoio 1' | 'Nível de Apoio 2' | 'Nível de Apoio 3';
  informacoesSobreEstudante: string;
  informacoesSobreEscola: string;
  informacoesSobreFamilia: string;
  acompanhamentosClinicos: AcompanhamentoClinicoItem[];
  autorizaContatoProfissionais: '' | 'SIM' | 'NÃO';
  especificarAutorizacaoContato: string;
  justificativaNaoContato: string;
  emailContatoProfissionais: string;
  proficienciaLeituraEscritaNivel: string[];
  proficienciaLeituraEscritaRelato: string;
  operacoesMatematicasEComportamentos: string;
  hiperfocoEComunicacao: string;
  desenvolvimentoMotor: string;
  recursosAcessibilidade: string;
  assinaturas: {
    diretor: string;
    coordenadorGestaoPedagogica: string;
    professorEspecializado: string;
    dataDocumento: string;
  };
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PeiAeeDocumento {
  chaveDocumento: string;
  tipoDocumento: 'PEI';
  bimestre: BimestreAee;
  raAluno: string;
  cabecalho: CabecalhoAee;
  nomeEstudante: string;
  turma: string;
  professorRegente: string;
  professorEspecializado: string;
  componenteCurricular: string;
  respostas: {
    q1ConteudosHabilidades: string;
    q2EstrategiasRecursos: string;
    q3InstrumentosAcompanhamento: string;
    q4AtividadesComplementares: string;
  };
  assinaturas: {
    diretor: string;
    coordenadorGestaoPedagogica: string;
    professorEspecializado: string;
    professorEnsinoColaborativo: string;
    professorRegente: string;
    dataDocumento: string;
  };
  createdByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const ESTUDO_CASO_ELEGIBILIDADE = [
  'Deficiência Intelectual',
  'Deficiência Visual',
  'Deficiência Física',
  'Deficiência Auditiva',
  'Surdocegueira',
  'Deficiência Múltipla',
  'Altas Habilidades/Superdotação',
  'Transtorno do Espectro Autista - TEA',
  'Outros'
] as const;

export const ESTUDO_CASO_NIVEIS_APOIO: ReadonlyArray<{
  value: 'Nível de Apoio 1' | 'Nível de Apoio 2' | 'Nível de Apoio 3';
  titulo: string;
  resumo: string;
}> = [
  {
    value: 'Nível de Apoio 1',
    titulo: 'Nível de Apoio 1',
    resumo:
      'Realiza a maior parte das atividades com autonomia, necessitando de apoio pontual em recursos de acessibilidade, rotina, comunicação ou enriquecimento curricular.'
  },
  {
    value: 'Nível de Apoio 2',
    titulo: 'Nível de Apoio 2',
    resumo:
      'Necessita de apoio frequente para realizar atividades, ajustes contínuos de rotina, currículo acessível, materiais adaptados e acolhimento diante de demandas sensoriais ou de comunicação.'
  },
  {
    value: 'Nível de Apoio 3',
    titulo: 'Nível de Apoio 3',
    resumo:
      'Requer apoio substancial e contínuo nas atividades individuais e coletivas, incluindo auxílio pessoal, tecnologia assistiva avançada, material adaptado e atenção constante à segurança e ao bem-estar.'
  }
];

export const ESTUDO_CASO_NIVEIS_ALFABETIZACAO = [
  'Pré-silábico',
  'Silábico',
  'Silábico-alfabético',
  'Alfabético',
  'Libras (Básico)',
  'Libras (Intermediário)',
  'Libras (Avançado)',
  'Braille (Básico)',
  'Braille (Intermediário)',
  'Braille (Avançado)'
] as const;

export const PEI_PERGUNTAS: ReadonlyArray<{
  key: keyof PeiAeeDocumento['respostas'];
  enunciado: string;
  placeholder: string;
}> = [
  {
    key: 'q1ConteudosHabilidades',
    enunciado:
      '1 - Quais conteúdos e habilidades do Currículo da Rede Estadual Paulista serão desenvolvidos no bimestre?',
    placeholder: 'Liste os conteúdos, objetos de conhecimento e habilidades curriculares previstos para o bimestre...'
  },
  {
    key: 'q2EstrategiasRecursos',
    enunciado:
      '2 - Quais estratégias, intervenções pedagógicas e recursos de acessibilidade serão utilizados para favorecer o acesso, a participação e a aprendizagem do estudante?',
    placeholder: 'Descreva adaptações didáticas, intervenções em sala e recursos de acessibilidade aplicados...'
  },
  {
    key: 'q3InstrumentosAcompanhamento',
    enunciado:
      '3 - Quais instrumentos serão utilizados para acompanhar o aprendizado do estudante de forma inclusiva e individualizada?',
    placeholder: 'Informe os instrumentos avaliativos e formas de acompanhamento individualizado...'
  },
  {
    key: 'q4AtividadesComplementares',
    enunciado:
      '4 - Quais vídeos, livros, jogos, exercícios ou outras atividades podem ser indicados para apoiar, complementar, suplementar e fortalecer o aprendizado do estudante neste componente curricular, considerando suas potencialidades, especificidades e ritmo de aprendizagem?',
    placeholder: 'Indique materiais, jogos, vídeos, leituras e atividades de apoio ou aprofundamento...'
  }
];

export const CABECALHO_PADRAO_CLOVIS: CabecalhoAee = {
  unidadeRegional: 'UNIDADE REGIONAL DE ENSINO – SÃO BERNARDO DO CAMPO',
  escola: 'E. E. Prof. Clóvis de Lucca',
  endereco: 'Rua dos Vianas, 1915 – Baeta Neves – São Bernardo do Campo – SP – CEP: 09760-510'
};

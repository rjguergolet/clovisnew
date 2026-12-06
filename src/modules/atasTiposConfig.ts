export interface TipoAtaConfig {
  value: string;
  label: string;
  tituloOficial: string;
  categoriaLabel: string;
  resumoRegra: string;
  showEstudantes: boolean;
  showFuncionarios: boolean;
  showOutros: boolean;
  enableBulkStaffActions?: boolean;
  estudantesLabel: string;
  estudantesHint: string;
  funcionariosLabel: string;
  funcionariosHint: string;
  outrosLabel: string;
  outrosPlaceholder: string;
  notasPlaceholder: string;
  defaultLocal: string;
  promptContexto: string;
}

export const ATA_TIPOS_CONFIG: TipoAtaConfig[] = [
  {
    value: 'Atendimento Individual',
    label: 'Atendimento Individual (Mais usada · Responsáveis e Estudante)',
    tituloOficial: 'ATA DE ATENDIMENTO INDIVIDUAL',
    categoriaLabel: 'Família & Estudante',
    resumoRegra:
      'Normalmente realizada com os responsáveis legais pelo estudante e membro(s) da gestão, tutoria ou docente.',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: '2. Estudante(s) Atendido(s)',
    estudantesHint: 'Selecione o estudante foco do atendimento individual para registro no dossiê.',
    funcionariosLabel: '3. Funcionários no Atendimento',
    funcionariosHint: 'Equipe gestora, PAAC, tutor ou professores que conduziram o atendimento.',
    outrosLabel: 'Responsáveis Legais Presentes',
    outrosPlaceholder: 'Nome completo e parentesco do(a) responsável legal presente',
    notasPlaceholder:
      'Anote os motivos do atendimento (frequência, rendimento, convivência), o posicionamento do responsável e os combinados firmados...',
    defaultLocal: 'Sala de Atendimento / Coordenação Pedagógica da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Atendimento individualizado envolvendo estudante e seu(s) responsável(is) legal(is), conduzido pela equipe escolar. Destaque de forma técnica e diplomática o motivo do chamamento, as orientações repassadas, a ciência/compromisso assumido pela família e os encaminhamentos de acompanhamento.'
  },
  {
    value: 'Alinhamento Geral',
    label: 'Alinhamento Geral (Somente Professores e Funcionários)',
    tituloOficial: 'ATA DE REUNIÃO DE ALINHAMENTO GERAL',
    categoriaLabel: 'Equipe Escolar',
    resumoRegra:
      'Reunião exclusiva entre professores e funcionários da unidade escolar. Não inclui estudantes nem público externo.',
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: false,
    enableBulkStaffActions: true,
    estudantesLabel: '',
    estudantesHint: '',
    funcionariosLabel: '2. Professores e Funcionários Presentes',
    funcionariosHint: 'Selecione os docentes e servidores participantes do alinhamento geral.',
    outrosLabel: '',
    outrosPlaceholder: '',
    notasPlaceholder:
      'Anote os avisos operacionais, alinhamentos de rotina escolar, divisão de responsabilidades, datas e combinados definidos com a equipe...',
    defaultLocal: 'Sala dos Professores / Espaço Coletivo da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião interna de alinhamento geral exclusivamente entre professores, equipe gestora e funcionários da unidade escolar. Não mencione estudantes individuais nem pais/responsáveis como participantes. Estruture as pautas administrativas/pedagógicas tratadas, orientações da gestão e combinados coletivos assumidos pela equipe.'
  },
  {
    value: 'ATPCG / ATPCA',
    label: 'ATPCG / ATPCA (Grupo de Professores e Funcionários)',
    tituloOficial: 'ATA DE ATPCG / ATPCA',
    categoriaLabel: 'Formação & Pedagógico',
    resumoRegra:
      'Aula de Trabalho Pedagógico Coletivo Geral ou por Área, exclusiva para professores, coordenação e equipe gestora.',
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: false,
    enableBulkStaffActions: true,
    estudantesLabel: '',
    estudantesHint: '',
    funcionariosLabel: '2. Docentes e Coordenação Participantes',
    funcionariosHint: 'Selecione os professores participantes e a equipe pedagógica/gestora condutora.',
    outrosLabel: '',
    outrosPlaceholder: '',
    notasPlaceholder:
      'Registre a pauta formativa (ATPCG ou ATPCA), temas do Currículo Paulista analisados, estratégias didáticas, recomposição e combinados docentes...',
    defaultLocal: 'Sala dos Professores / Sala de Formação da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Sessão de Aula de Trabalho Pedagógico Coletivo Geral (ATPCG) ou por Área (ATPCA), restrita exclusivamente ao corpo docente e equipe gestora/coordenação pedagógica. Não cite estudantes ou famílias como participantes. Descreva a pauta formativa, os estudos pedagógicos realizados, o planejamento curricular e os encaminhamentos didáticos.'
  },
  {
    value: 'Reunião de Grêmio',
    label: 'Reunião de Grêmio (Alunos Gremistas + Funcionário)',
    tituloOficial: 'ATA DE REUNIÃO DO GRÊMIO ESTUDANTIL',
    categoriaLabel: 'Protagonismo Juvenil',
    resumoRegra:
      'Reunião entre estudantes integrantes do Grêmio Estudantil, normalmente acompanhada por um ou mais funcionários.',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: false,
    estudantesLabel: '2. Estudantes Gremistas Presentes',
    estudantesHint: 'Selecione os estudantes membros da diretoria ou comissões do Grêmio Estudantil.',
    funcionariosLabel: '3. Funcionário(s) Acompanhante(s)',
    funcionariosHint: 'Selecione o(s) servidor(es) ou membro(s) da gestão que acompanhou(aram) a reunião.',
    outrosLabel: '',
    outrosPlaceholder: '',
    notasPlaceholder:
      'Anote as propostas apresentadas pelos estudantes gremistas, organização de eventos/ações estudantis, demandas levantadas e combinados com a escola...',
    defaultLocal: 'Sala do Grêmio Estudantil / Espaço de Convivência da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião do Grêmio Estudantil composta pelos estudantes gremistas e acompanhada pelo(s) funcionário(s)/gestão responsável(is). Valorize o protagonismo juvenil, o exercício democrático estudantil, as propostas apresentadas e os encaminhamentos pactuados.'
  },
  {
    value: 'Conselho de Escola',
    label: 'Conselho de Escola (Alunos, Funcionários, Pais e Externos)',
    tituloOficial: 'ATA DO CONSELHO DE ESCOLA',
    categoriaLabel: 'Órgão Colegiado Máximo',
    resumoRegra:
      'Sessão colegiada com participação paritária de equipe gestora, docentes/funcionários, estudantes, pais e comunidade externa.',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    enableBulkStaffActions: true,
    estudantesLabel: '2. Conselheiros Discentes (Estudantes)',
    estudantesHint: 'Selecione os estudantes representantes no Conselho de Escola.',
    funcionariosLabel: '3. Conselheiros Funcionários (Gestão, Docentes e Equipe)',
    funcionariosHint: 'Selecione os conselheiros representantes da gestão, professores e quadro de apoio.',
    outrosLabel: 'Conselheiros Pais/Responsáveis e Membros Externos',
    outrosPlaceholder: 'Nome completo e segmento (Pai/Mãe/Responsável, Comunidade Externa, Convidado)',
    notasPlaceholder:
      'Anote a verificação de quórum, pauta deliberativa (PPP, Regimento, Calendário, ações de convivência), falas dos segmentos e resultado da votação...',
    defaultLocal: 'Sala de Reuniões da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Sessão ordinária ou extraordinária do Conselho de Escola (órgão colegiado máximo da unidade escolar), ressaltando a representatividade dos segmentos presentes (equipe gestora, professores, funcionários, estudantes, pais/responsáveis e membros externos), a pauta deliberativa e as decisões tomadas por votação ou consenso.'
  },
  {
    value: 'Reunião da APM',
    label: 'Reunião da APM (Associação de Pais e Mestres)',
    tituloOficial: 'ATA DE REUNIÃO DA ASSOCIAÇÃO DE PAIS E MESTRES (APM)',
    categoriaLabel: 'Gestão Financeira & Colegiado',
    resumoRegra:
      'Reunião da diretoria executiva, conselho fiscal e associados para prestação de contas e aplicação de recursos (PDDE/PDCA).',
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: '',
    estudantesHint: '',
    funcionariosLabel: '2. Equipe Escolar / Membros na APM',
    funcionariosHint: 'Selecione direção e servidores participantes da reunião da APM.',
    outrosLabel: 'Pais Associados, Diretoria Executiva e Conselho Fiscal',
    outrosPlaceholder: 'Nome completo e cargo na APM (Presidente, Tesoureiro, Conselho Fiscal, Associado)',
    notasPlaceholder:
      'Anote os valores ou programas analisados (PDDE, PDCA, verbas estaduais), parecer do Conselho Fiscal, aquisições ou reparos aprovados e deliberações...',
    defaultLocal: 'Sala da Direção / Dependências da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião da Diretoria Executiva, Conselho Fiscal ou Assembleia Geral da Associação de Pais e Mestres (APM). Estruture com precisão jurídica e administrativa a pauta financeira, a prestação de contas, eventuais pareceres fiscais e a destinação aprovada dos recursos.'
  },
  {
    value: 'Mediação de Conflitos / Conviva SP',
    label: 'Mediação de Conflitos / Conviva SP (Ocorrências & Convivência)',
    tituloOficial: 'ATA DA COMISSÃO DE MEDIAÇÃO DE CONFLITOS / CONVIVA SP',
    categoriaLabel: 'Convivência & Proteção',
    resumoRegra:
      'Escuta restaurativa e pactuação de convivência envolvendo estudantes, equipe mediadora e, quando aplicável, responsáveis legais.',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: '2. Estudante(s) Envolvido(s)',
    estudantesHint: 'Selecione os estudantes participantes do procedimento de mediação.',
    funcionariosLabel: '3. Mediadores e Equipe Escolar',
    funcionariosHint: 'Selecione vice-direção, PAAC, professores mediadores ou equipe gestora presente.',
    outrosLabel: 'Responsáveis Legais / Rede de Apoio Presente',
    outrosPlaceholder: 'Nome completo e vínculo dos responsáveis legais ou profissionais convidados',
    notasPlaceholder:
      'Descreva objetivamente os fatos tratados (sem juízos de valor), escuta das partes, termo de ajuste de convivência e acompanhamento definido...',
    defaultLocal: 'Sala de Mediação / Direção da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião da Comissão de Mediação de Conflitos / Conviva SP voltada à escuta ativa, restauração de vínculos e cultura de paz. Utilize linguagem rigorosamente impessoal, protetiva (LGPD e ECA) e sem exposição pejorativa, registrando os fatos essenciais, os acordos de convivência e o acompanhamento.'
  },
  {
    value: 'Comitê de Busca Ativa Escolar',
    label: 'Comitê de Busca Ativa Escolar (Frequência / FICAI / Rede)',
    tituloOficial: 'ATA DO COMITÊ DE BUSCA ATIVA ESCOLAR',
    categoriaLabel: 'Permanência & Frequência',
    resumoRegra:
      'Análise de infrequência escolar, registro de contatos/visitas e encaminhamento à rede de proteção (Conselho Tutelar / CRAS).',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    enableBulkStaffActions: true,
    estudantesLabel: '2. Estudante(s) em Análise de Infrequência',
    estudantesHint: 'Opcional em reuniões gerais; selecione os casos específicos analisados para vincular ao dossiê.',
    funcionariosLabel: '3. Membros do Comitê de Busca Ativa',
    funcionariosHint: 'Selecione gestão, PAAC, secretaria ou professores participantes do comitê.',
    outrosLabel: 'Rede de Proteção / Responsáveis (se presentes)',
    outrosPlaceholder: 'Representante do Conselho Tutelar, CRAS, Assistência Social ou responsável',
    notasPlaceholder:
      'Anote os casos de faltas consecutivas analisados, tentativas de contato telefônico, visitas domiciliares e encaminhamentos (FICAI / Conselho Tutelar)...',
    defaultLocal: 'Sala da Coordenação / Direção da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião do Comitê de Busca Ativa Escolar para monitoramento de frequência e prevenção ao abandono escolar. Registre as medidas de localização já empreendidas (contatos, visitas), os casos analisados e os encaminhamentos deliberados junto às famílias ou à rede de garantia de direitos (Conselho Tutelar/FICAI).'
  },
  {
    value: 'Atribuição / Alocação PEI e Gestão de Pessoas',
    label: 'Atribuição / Alocação PEI e Gestão de Pessoas (Somente Equipe)',
    tituloOficial: 'ATA DE ATRIBUIÇÃO / ALOCAÇÃO PEI E GESTÃO DE PESSOAS',
    categoriaLabel: 'Administrativo & RDE',
    resumoRegra:
      'Sessão exclusiva entre equipe gestora e docentes para atribuição interna, alocação de aulas/horários ou acompanhamento RDE.',
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: false,
    enableBulkStaffActions: true,
    estudantesLabel: '',
    estudantesHint: '',
    funcionariosLabel: '2. Gestão e Docentes Participantes',
    funcionariosHint: 'Selecione os membros da direção e professores envolvidos no procedimento.',
    outrosLabel: '',
    outrosPlaceholder: '',
    notasPlaceholder:
      'Anote os critérios legais/editais observados, classes/aulas ou horários escolhidos/atribuídos, alinhamentos de RDE e assinaturas previstas...',
    defaultLocal: 'Sala da Direção da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Sessão administrativa formal restrita à equipe gestora e professores da unidade escolar referente à atribuição interna de classes/aulas, alocação PEI, escolha de turno/horário ou acompanhamento do Regime de Dedicação Exclusiva (RDE). Não cite estudantes nem famílias.'
  },
  {
    value: 'Liderança de Turma / Clubes Juvenis',
    label: 'Liderança de Turma / Clubes Juvenis (Alunos + Equipe PEI)',
    tituloOficial: 'ATA DE REUNIÃO DE LIDERANÇA DE TURMA / CLUBES JUVENIS',
    categoriaLabel: 'Protagonismo PEI',
    resumoRegra:
      'Reunião periódica do Programa Ensino Integral com líderes de turma ou clubes juvenis e equipe escolar acompanhante.',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: false,
    estudantesLabel: '2. Estudantes Líderes / Clubistas Presentes',
    estudantesHint: 'Selecione os representantes de turma ou presidentes de clubes juvenis presentes.',
    funcionariosLabel: '3. Equipe Gestora / Docentes Acompanhantes',
    funcionariosHint: 'Selecione direção, CGPG, PAAC ou professores articuladores presentes.',
    outrosLabel: '',
    outrosPlaceholder: '',
    notasPlaceholder:
      'Anote as demandas trazidas pelos líderes/clubes, avaliação do clima escolar, projetos propostos e retornos combinados pela gestão...',
    defaultLocal: 'Auditório / Sala de Convivência da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião de Líderes de Turma ou Clubes Juvenis no âmbito do Programa Ensino Integral (PEI), com participação de representantes estudantis e equipe escolar acompanhante. Destaque a escuta ativa, a corresponsabilidade discente e os encaminhamentos acordados.'
  },
  {
    value: 'Outros',
    label: 'Outros (Personalizado · Todos os tipos de participantes)',
    tituloOficial: 'ATA DE REUNIÃO ESCOLAR',
    categoriaLabel: 'Geral',
    resumoRegra:
      'Formato aberto para outras reuniões administrativas, intersetoriais ou pedagógicas com livre seleção de participantes.',
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: '2. Estudantes Envolvidos (Opcional)',
    estudantesHint: 'Selecione estudantes apenas se participaram ou forem pauta nominal da ata.',
    funcionariosLabel: '3. Funcionários Presentes',
    funcionariosHint: 'Selecione os servidores participantes.',
    outrosLabel: 'Outros Participantes Presentes',
    outrosPlaceholder: 'Nomes e vínculos dos demais presentes (convidados, parceiros, responsáveis)',
    notasPlaceholder:
      'Anote de forma objetiva o assunto da reunião, os participantes envolvidos, os encaminhamentos e decisões tomadas...',
    defaultLocal: 'Dependências da E.E. Clóvis de Lucca (PEI)',
    promptContexto:
      'Reunião escolar formal conforme o contexto descrito nas notas brutas, adaptando a redação exatamente aos participantes informados e às decisões registradas.'
  }
];

export const TIPOS_ATA = ATA_TIPOS_CONFIG.map(c => c.value);

export function getTipoAtaConfig(tipoAta?: string): TipoAtaConfig {
  const norm = String(tipoAta || '').trim().toLowerCase();
  const match = ATA_TIPOS_CONFIG.find(c => c.value.toLowerCase() === norm);
  if (match) return match;

  if (norm.includes('atpc')) return ATA_TIPOS_CONFIG.find(c => c.value === 'ATPCG / ATPCA')!;
  if (norm.includes('alinhamento')) return ATA_TIPOS_CONFIG.find(c => c.value === 'Alinhamento Geral')!;
  if (norm.includes('grêmio') || norm.includes('gremio')) {
    return ATA_TIPOS_CONFIG.find(c => c.value === 'Reunião de Grêmio')!;
  }
  if (norm.includes('conselho de escola')) return ATA_TIPOS_CONFIG.find(c => c.value === 'Conselho de Escola')!;
  if (norm.includes('apm')) return ATA_TIPOS_CONFIG.find(c => c.value === 'Reunião da APM')!;
  if (norm.includes('media') || norm.includes('conviva')) {
    return ATA_TIPOS_CONFIG.find(c => c.value === 'Mediação de Conflitos / Conviva SP')!;
  }
  if (norm.includes('busca ativa')) {
    return ATA_TIPOS_CONFIG.find(c => c.value === 'Comitê de Busca Ativa Escolar')!;
  }
  if (norm.includes('atribui') || norm.includes('aloca')) {
    return ATA_TIPOS_CONFIG.find(c => c.value === 'Atribuição / Alocação PEI e Gestão de Pessoas')!;
  }
  if (norm.includes('lider') || norm.includes('clube')) {
    return ATA_TIPOS_CONFIG.find(c => c.value === 'Liderança de Turma / Clubes Juvenis')!;
  }
  if (norm.includes('atendimento')) return ATA_TIPOS_CONFIG.find(c => c.value === 'Atendimento Individual')!;

  return ATA_TIPOS_CONFIG[ATA_TIPOS_CONFIG.length - 1];
}

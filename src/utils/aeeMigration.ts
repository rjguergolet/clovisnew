import {
  AcolhimentoDocumento,
  BimestreAee,
  EstudoDeCasoAeeDocumento,
  formatarBimestreLabel,
  PaeeDocumento,
  PeiAeeDocumento,
  RelatorioBimestralAeeDocumento
} from '../modules/aeeTypes';

export type ModoMigracaoAee = 'preencher_vazios' | 'substituir';

export interface ResultadoMigracao<T> {
  documento: T;
  camposMigrados: number;
}

const MAP_ESTUDO_PARA_PAEE_ELEG: Record<string, string> = {
  'Deficiência Intelectual': 'Deficiência Intelectual',
  'Deficiência Visual': 'Deficiência Visual',
  'Deficiência Física': 'Deficiência Física',
  'Deficiência Auditiva': 'Deficiência Auditiva/Surdez',
  Surdocegueira: 'Surdocegueira',
  'Deficiência Múltipla': 'Deficiência Múltipla*',
  'Altas Habilidades/Superdotação': 'Altas habilidades/superdotação',
  'Transtorno do Espectro Autista - TEA': 'Transtorno do Espectro Autista'
};

const MAP_PAEE_PARA_ESTUDO_ELEG: Record<string, string> = {
  'Deficiência Intelectual': 'Deficiência Intelectual',
  'Deficiência Visual': 'Deficiência Visual',
  'Deficiência Física': 'Deficiência Física',
  'Deficiência Auditiva/Surdez': 'Deficiência Auditiva',
  Surdocegueira: 'Surdocegueira',
  'Deficiência Múltipla*': 'Deficiência Múltipla',
  'Altas habilidades/superdotação': 'Altas Habilidades/Superdotação',
  'Transtorno do Espectro Autista': 'Transtorno do Espectro Autista - TEA'
};

const MAP_ESTUDO_PARA_PAEE_NIVEL: Record<string, PaeeDocumento['nivelApoio']> = {
  'Nível de Apoio 1': 'Nível 1',
  'Nível de Apoio 2': 'Nível 2',
  'Nível de Apoio 3': 'Nível 3'
};

const MAP_PAEE_PARA_ESTUDO_NIVEL: Record<string, EstudoDeCasoAeeDocumento['nivelApoio']> = {
  'Nível 1': 'Nível de Apoio 1',
  'Nível 2': 'Nível de Apoio 2',
  'Nível 3': 'Nível de Apoio 3'
};

function limpar(txt?: string | null): string {
  return String(txt || '').trim();
}

function obterChavePlanejamento(bim: BimestreAee): keyof PaeeDocumento['planejamentoBimestral'] {
  if (bim === '1B') return 'b1';
  if (bim === '2B') return 'b2';
  if (bim === '3B') return 'b3';
  return 'b4';
}

function aplicarTexto(
  atual: string,
  novo: string,
  modo: ModoMigracaoAee,
  contador: { n: number }
): string {
  const n = limpar(novo);
  if (!n) return atual;
  const a = limpar(atual);
  if (modo === 'substituir') {
    if (a !== n) contador.n += 1;
    return n;
  }
  if (!a) {
    contador.n += 1;
    return n;
  }
  return atual;
}

function aplicarValorEnum<T extends string>(
  atual: T,
  novo: T,
  modo: ModoMigracaoAee,
  contador: { n: number }
): T {
  if (!novo) return atual;
  if (modo === 'substituir') {
    if (atual !== novo) contador.n += 1;
    return novo;
  }
  if (!atual) {
    contador.n += 1;
    return novo;
  }
  return atual;
}

function aplicarLista(
  atual: string[],
  nova: string[],
  modo: ModoMigracaoAee,
  contador: { n: number }
): string[] {
  const limpa = nova.map((x) => limpar(x)).filter(Boolean);
  if (limpa.length === 0) return atual;
  if (modo === 'substituir') {
    const mudou = limpa.length !== atual.length || limpa.some((x) => !atual.includes(x));
    if (mudou) contador.n += 1;
    return Array.from(new Set(limpa));
  }
  const adicionados = limpa.filter((x) => !atual.includes(x));
  if (adicionados.length > 0) {
    contador.n += 1;
    return [...atual, ...adicionados];
  }
  return atual;
}

function montarSinteseEstudoDeCaso(estudo: EstudoDeCasoAeeDocumento): string {
  const partes: string[] = [];

  if (estudo.elegibilidade.length > 0 || limpar(estudo.nivelApoio)) {
    const elegs = estudo.elegibilidade
      .map((e) => (e === 'Outros' && limpar(estudo.elegibilidadeOutros) ? `Outros (${estudo.elegibilidadeOutros})` : e))
      .join(', ');
    const resumoTopo = [elegs ? `Elegibilidade: ${elegs}` : '', limpar(estudo.nivelApoio)]
      .filter(Boolean)
      .join(' | ');
    if (resumoTopo) partes.push(resumoTopo);
  }

  if (limpar(estudo.informacoesSobreEstudante)) {
    partes.push(`Estudante: ${limpar(estudo.informacoesSobreEstudante)}`);
  }
  if (limpar(estudo.informacoesSobreEscola)) {
    partes.push(`Contexto escolar e barreiras: ${limpar(estudo.informacoesSobreEscola)}`);
  }
  if (limpar(estudo.informacoesSobreFamilia)) {
    partes.push(`Família/Responsáveis: ${limpar(estudo.informacoesSobreFamilia)}`);
  }

  const profParts: string[] = [];
  if (estudo.proficienciaLeituraEscritaNivel.length > 0) {
    profParts.push(`Níveis: ${estudo.proficienciaLeituraEscritaNivel.join(', ')}`);
  }
  if (limpar(estudo.proficienciaLeituraEscritaRelato)) {
    profParts.push(limpar(estudo.proficienciaLeituraEscritaRelato));
  }
  if (profParts.length > 0) {
    partes.push(`Leitura e escrita: ${profParts.join(' — ')}`);
  }

  if (limpar(estudo.operacoesMatematicasEComportamentos)) {
    partes.push(`Matemática e comportamentos: ${limpar(estudo.operacoesMatematicasEComportamentos)}`);
  }
  if (limpar(estudo.hiperfocoEComunicacao)) {
    partes.push(`Comunicação e hiperfoco: ${limpar(estudo.hiperfocoEComunicacao)}`);
  }
  if (limpar(estudo.desenvolvimentoMotor)) {
    partes.push(`Desenvolvimento motor: ${limpar(estudo.desenvolvimentoMotor)}`);
  }

  return partes.join('\n\n');
}

function montarResumoAcompanhamentosClinicos(estudo: EstudoDeCasoAeeDocumento): string {
  const itens = (estudo.acompanhamentosClinicos || [])
    .map((ac) => {
      const segs = [
        limpar(ac.especialidade),
        limpar(ac.profissional) ? `Prof. ${limpar(ac.profissional)}` : '',
        limpar(ac.local),
        limpar(ac.diasSemana),
        limpar(ac.horario)
      ].filter(Boolean);
      return segs.length > 0 ? `• ${segs.join(' · ')}` : '';
    })
    .filter(Boolean);
  if (itens.length === 0) return '';
  return `Acompanhamentos clínicos/terapêuticos:\n${itens.join('\n')}`;
}

/**
 * 1º (Estudo de Caso) -> 2º (PAEE)
 * Migra dados gerais, elegibilidade, nível de apoio, relato do estudo de caso, recursos de acessibilidade e assinaturas.
 */
export function migrarEstudoCasoParaPaee(
  destino: PaeeDocumento,
  origem: EstudoDeCasoAeeDocumento,
  modo: ModoMigracaoAee = 'preencher_vazios'
): ResultadoMigracao<PaeeDocumento> {
  const c = { n: 0 };

  const elegMapeadas = (origem.elegibilidade || [])
    .map((e) => MAP_ESTUDO_PARA_PAEE_ELEG[e])
    .filter(Boolean);

  const nivelMapeado = MAP_ESTUDO_PARA_PAEE_NIVEL[origem.nivelApoio] || '';
  const obsOutros =
    origem.elegibilidade.includes('Outros') && limpar(origem.elegibilidadeOutros)
      ? `Outros (Estudo de Caso): ${limpar(origem.elegibilidadeOutros)}`
      : '';
  const sinteseEstudo = montarSinteseEstudoDeCaso(origem);

  const documento: PaeeDocumento = {
    ...destino,
    nomeCompleto: aplicarTexto(destino.nomeCompleto, origem.nomeEstudante, modo, c),
    dataNascimento: aplicarTexto(destino.dataNascimento, origem.dataNascimento, modo, c),
    escola: aplicarTexto(destino.escola, origem.escola, modo, c),
    turno: aplicarTexto(destino.turno, origem.turno, modo, c),
    turma: aplicarTexto(destino.turma, origem.anoSerie, modo, c),
    elegibilidade: aplicarLista(destino.elegibilidade, elegMapeadas, modo, c),
    nivelApoio: aplicarValorEnum(destino.nivelApoio, nivelMapeado, modo, c),
    observacoesNivelApoio: aplicarTexto(destino.observacoesNivelApoio, obsOutros, modo, c),
    estudoDeCasoRelato: aplicarTexto(destino.estudoDeCasoRelato, sinteseEstudo, modo, c),
    materiaisRecursosAcessibilidade: aplicarTexto(
      destino.materiaisRecursosAcessibilidade,
      origem.recursosAcessibilidade,
      modo,
      c
    ),
    assinaturas: {
      ...destino.assinaturas,
      diretor: aplicarTexto(destino.assinaturas.diretor, origem.assinaturas.diretor, modo, c),
      coordenadorGestaoPedagogica: aplicarTexto(
        destino.assinaturas.coordenadorGestaoPedagogica,
        origem.assinaturas.coordenadorGestaoPedagogica,
        modo,
        c
      ),
      professorEspecializado: aplicarTexto(
        destino.assinaturas.professorEspecializado,
        origem.assinaturas.professorEspecializado,
        modo,
        c
      ),
      responsavelLegal: aplicarTexto(destino.assinaturas.responsavelLegal, origem.responsaveis, modo, c)
    }
  };

  return { documento, camposMigrados: c.n };
}

/**
 * 2º (PAEE) -> 1º (Estudo de Caso)
 * Caso o PAEE tenha sido preenchido primeiro, traz elegibilidade, nível de apoio, dados gerais, relato e recursos.
 */
export function migrarPaeeParaEstudoCaso(
  destino: EstudoDeCasoAeeDocumento,
  origem: PaeeDocumento,
  modo: ModoMigracaoAee = 'preencher_vazios'
): ResultadoMigracao<EstudoDeCasoAeeDocumento> {
  const c = { n: 0 };

  const elegMapeadas = (origem.elegibilidade || [])
    .map((e) => MAP_PAEE_PARA_ESTUDO_ELEG[e])
    .filter(Boolean);
  const nivelMapeado = MAP_PAEE_PARA_ESTUDO_NIVEL[origem.nivelApoio] || '';

  const documento: EstudoDeCasoAeeDocumento = {
    ...destino,
    nomeEstudante: aplicarTexto(destino.nomeEstudante, origem.nomeCompleto, modo, c),
    dataNascimento: aplicarTexto(destino.dataNascimento, origem.dataNascimento, modo, c),
    escola: aplicarTexto(destino.escola, origem.escola, modo, c),
    anoSerie: aplicarTexto(destino.anoSerie, origem.turma || origem.anoEscolaridade, modo, c),
    turno: aplicarTexto(destino.turno, origem.turno, modo, c),
    responsaveis: aplicarTexto(destino.responsaveis, origem.assinaturas.responsavelLegal, modo, c),
    elegibilidade: aplicarLista(destino.elegibilidade, elegMapeadas, modo, c),
    nivelApoio: aplicarValorEnum(destino.nivelApoio, nivelMapeado, modo, c),
    informacoesSobreEstudante: aplicarTexto(
      destino.informacoesSobreEstudante,
      origem.estudoDeCasoRelato,
      modo,
      c
    ),
    recursosAcessibilidade: aplicarTexto(
      destino.recursosAcessibilidade,
      origem.materiaisRecursosAcessibilidade,
      modo,
      c
    ),
    assinaturas: {
      ...destino.assinaturas,
      diretor: aplicarTexto(destino.assinaturas.diretor, origem.assinaturas.diretor, modo, c),
      coordenadorGestaoPedagogica: aplicarTexto(
        destino.assinaturas.coordenadorGestaoPedagogica,
        origem.assinaturas.coordenadorGestaoPedagogica,
        modo,
        c
      ),
      professorEspecializado: aplicarTexto(
        destino.assinaturas.professorEspecializado,
        origem.assinaturas.professorEspecializado,
        modo,
        c
      )
    }
  };

  return { documento, camposMigrados: c.n };
}

/**
 * 1º (Estudo de Caso) + 2º (PAEE) -> 3º (Relatório de Acolhimento)
 */
export function migrarParaAcolhimento(
  destino: AcolhimentoDocumento,
  fontes: {
    estudo?: EstudoDeCasoAeeDocumento;
    paee?: PaeeDocumento;
  },
  bimestre: BimestreAee,
  modo: ModoMigracaoAee = 'preencher_vazios'
): ResultadoMigracao<AcolhimentoDocumento> {
  const c = { n: 0 };
  const { estudo, paee } = fontes;

  const relatoEstudo = [
    paee && limpar(paee.estudoDeCasoRelato) ? limpar(paee.estudoDeCasoRelato) : '',
    !limpar(paee?.estudoDeCasoRelato) && estudo ? montarSinteseEstudoDeCaso(estudo) : ''
  ]
    .filter(Boolean)
    .join('\n\n');

  const apoiosPartes: string[] = [];
  if (paee) {
    if (paee.servicosApoio.length > 0) {
      apoiosPartes.push(`Serviços de apoio:\n${paee.servicosApoio.map((s) => `• ${s}`).join('\n')}`);
    }
    if (paee.atividadesProfissionalApoio.length > 0) {
      apoiosPartes.push(
        `Atividades do Profissional de Apoio:\n${paee.atividadesProfissionalApoio.map((a) => `• ${a}`).join('\n')}`
      );
    }
    if (limpar(paee.materiaisRecursosAcessibilidade)) {
      apoiosPartes.push(`Recursos e acessibilidade: ${limpar(paee.materiaisRecursosAcessibilidade)}`);
    }
    if (limpar(paee.motivosIndicacaoApoio)) {
      apoiosPartes.push(`Justificativa dos apoios: ${limpar(paee.motivosIndicacaoApoio)}`);
    }
  }
  if (estudo) {
    if (limpar(estudo.recursosAcessibilidade) && !limpar(paee?.materiaisRecursosAcessibilidade)) {
      apoiosPartes.push(`Recursos de acessibilidade (Estudo de Caso): ${limpar(estudo.recursosAcessibilidade)}`);
    }
    const clinicos = montarResumoAcompanhamentosClinicos(estudo);
    if (clinicos) apoiosPartes.push(clinicos);
  }
  const textoApoios = apoiosPartes.join('\n\n');

  let textoObjetivos = '';
  if (paee) {
    const chaveBim = obterChavePlanejamento(bimestre);
    const metaBim = limpar(paee.planejamentoBimestral?.[chaveBim]);
    textoObjetivos = [
      limpar(paee.habilidadesDesenvolvidasAee)
        ? `Habilidades previstas no AEE: ${limpar(paee.habilidadesDesenvolvidasAee)}`
        : '',
      metaBim ? `Planejamento (${formatarBimestreLabel(bimestre)}): ${metaBim}` : '',
      limpar(paee.estrategiasAee) ? `Estratégias de atendimento: ${limpar(paee.estrategiasAee)}` : ''
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const assOrigem = paee?.assinaturas || estudo?.assinaturas;
  const respLegalOrigem = paee?.assinaturas.responsavelLegal || estudo?.responsaveis || '';

  const documento: AcolhimentoDocumento = {
    ...destino,
    eixos: {
      ...destino.eixos,
      relatorioEstudoCasoApresentado: relatoEstudo ? true : destino.eixos.relatorioEstudoCasoApresentado,
      relatorioEstudoCasoTexto: aplicarTexto(destino.eixos.relatorioEstudoCasoTexto, relatoEstudo, modo, c),
      apoiosRecursosApresentados: textoApoios ? true : destino.eixos.apoiosRecursosApresentados,
      apoiosRecursosTexto: aplicarTexto(destino.eixos.apoiosRecursosTexto, textoApoios, modo, c),
      objetivosMetasPaeeApresentados: textoObjetivos ? true : destino.eixos.objetivosMetasPaeeApresentados,
      objetivosMetasPaeeTexto: aplicarTexto(destino.eixos.objetivosMetasPaeeTexto, textoObjetivos, modo, c)
    },
    assinaturas: {
      ...destino.assinaturas,
      diretor: aplicarTexto(destino.assinaturas.diretor, assOrigem?.diretor || '', modo, c),
      coordenadorGestaoPedagogica: aplicarTexto(
        destino.assinaturas.coordenadorGestaoPedagogica,
        assOrigem?.coordenadorGestaoPedagogica || '',
        modo,
        c
      ),
      professorEspecializado: aplicarTexto(
        destino.assinaturas.professorEspecializado,
        assOrigem?.professorEspecializado || '',
        modo,
        c
      ),
      responsavelLegal: aplicarTexto(destino.assinaturas.responsavelLegal, respLegalOrigem, modo, c),
      professoresRegentes:
        paee && paee.assinaturas.professoresRegentes.length > 0 && (modo === 'substituir' || destino.assinaturas.professoresRegentes.length === 0)
          ? paee.assinaturas.professoresRegentes
          : destino.assinaturas.professoresRegentes
    }
  };

  return { documento, camposMigrados: c.n };
}

/**
 * 2º (PAEE) -> 4º (PEI)
 * Disponível EXCLUSIVAMENTE para a equipe AEE (Prof AEE, CGPG, Vice e Direção).
 */
export function migrarPaeeParaPei(
  destino: PeiAeeDocumento,
  origem: PaeeDocumento,
  bimestre: BimestreAee,
  modo: ModoMigracaoAee = 'preencher_vazios'
): ResultadoMigracao<PeiAeeDocumento> {
  const c = { n: 0 };
  const chaveBim = obterChavePlanejamento(bimestre);
  const metaBim = limpar(origem.planejamentoBimestral?.[chaveBim]);

  const q1 = [
    limpar(origem.habilidadesDesenvolvidasAee)
      ? `Habilidades previstas (PAEE): ${limpar(origem.habilidadesDesenvolvidasAee)}`
      : '',
    metaBim ? `Planejamento (${formatarBimestreLabel(bimestre)}): ${metaBim}` : ''
  ]
    .filter(Boolean)
    .join('\n\n');

  const q2 = [
    limpar(origem.orientacoesProfessorRegente)
      ? `Orientações ao Professor Regente: ${limpar(origem.orientacoesProfessorRegente)}`
      : '',
    limpar(origem.estrategiasAee) ? `Estratégias pedagógicas: ${limpar(origem.estrategiasAee)}` : '',
    limpar(origem.materiaisRecursosAcessibilidade)
      ? `Recursos de acessibilidade: ${limpar(origem.materiaisRecursosAcessibilidade)}`
      : ''
  ]
    .filter(Boolean)
    .join('\n\n');

  const profEsp = aplicarTexto(
    destino.professorEspecializado,
    origem.assinaturas.professorEspecializado,
    modo,
    c
  );

  const documento: PeiAeeDocumento = {
    ...destino,
    professorEspecializado: profEsp,
    respostas: {
      ...destino.respostas,
      q1ConteudosHabilidades: aplicarTexto(destino.respostas.q1ConteudosHabilidades, q1, modo, c),
      q2EstrategiasRecursos: aplicarTexto(destino.respostas.q2EstrategiasRecursos, q2, modo, c)
    },
    assinaturas: {
      ...destino.assinaturas,
      diretor: aplicarTexto(destino.assinaturas.diretor, origem.assinaturas.diretor, modo, c),
      coordenadorGestaoPedagogica: aplicarTexto(
        destino.assinaturas.coordenadorGestaoPedagogica,
        origem.assinaturas.coordenadorGestaoPedagogica,
        modo,
        c
      ),
      professorEspecializado: profEsp,
      professorEnsinoColaborativo: aplicarTexto(
        destino.assinaturas.professorEnsinoColaborativo,
        origem.assinaturas.professorEnsinoColaborativo,
        modo,
        c
      )
    }
  };

  return { documento, camposMigrados: c.n };
}

/**
 * 1º (Estudo de Caso) + 2º (PAEE) + 3º (Acolhimento) + 4º (PEIs dos Professores) -> 5º (Relatório Bimestral)
 */
export function migrarParaRelatorioBimestral(
  destino: RelatorioBimestralAeeDocumento,
  fontes: {
    estudo?: EstudoDeCasoAeeDocumento;
    paee?: PaeeDocumento;
    acolhimento?: AcolhimentoDocumento;
    peis?: PeiAeeDocumento[];
  },
  bimestre: BimestreAee,
  modo: ModoMigracaoAee = 'preencher_vazios'
): ResultadoMigracao<RelatorioBimestralAeeDocumento> {
  const c = { n: 0 };
  const { estudo, paee, acolhimento, peis = [] } = fontes;

  const q1Partes: string[] = [];
  const q2Partes: string[] = [];
  const q4Partes: string[] = [];
  const q5Partes: string[] = [];

  if (paee) {
    const chaveBim = obterChavePlanejamento(bimestre);
    const metaBim = limpar(paee.planejamentoBimestral?.[chaveBim]);
    if (limpar(paee.habilidadesDesenvolvidasAee)) {
      q1Partes.push(`Habilidades previstas no PAEE: ${limpar(paee.habilidadesDesenvolvidasAee)}`);
    }
    if (metaBim) {
      q1Partes.push(`Planejamento AEE (${formatarBimestreLabel(bimestre)}): ${metaBim}`);
    }
    if (limpar(paee.estrategiasAee)) {
      q2Partes.push(`Estratégias AEE: ${limpar(paee.estrategiasAee)}`);
    }
    if (limpar(paee.materiaisRecursosAcessibilidade)) {
      q2Partes.push(`Recursos e acessibilidade (PAEE): ${limpar(paee.materiaisRecursosAcessibilidade)}`);
    }
    if (limpar(paee.medidasSuperacaoBarreiras)) {
      q5Partes.push(`Medidas para superação de barreiras (PAEE): ${limpar(paee.medidasSuperacaoBarreiras)}`);
    }
    if (limpar(paee.orientacoesProfessorRegente)) {
      q5Partes.push(`Orientações pedagógicas: ${limpar(paee.orientacoesProfessorRegente)}`);
    }
  }

  if (peis.length > 0) {
    const peisQ1 = peis
      .map((p) => {
        const txt = limpar(p.respostas?.q1ConteudosHabilidades);
        if (!txt) return '';
        const rotulo = [p.componenteCurricular, p.professorRegente ? `Prof. ${p.professorRegente}` : '']
          .filter(Boolean)
          .join(' – ');
        return `• ${rotulo || 'PEI'}: ${txt}`;
      })
      .filter(Boolean);
    if (peisQ1.length > 0) {
      q1Partes.push(`Conteúdos e habilidades nos PEIs dos componentes:\n${peisQ1.join('\n')}`);
    }

    const peisQ2 = peis
      .map((p) => {
        const segs = [
          limpar(p.respostas?.q2EstrategiasRecursos),
          limpar(p.respostas?.q3InstrumentosAcompanhamento)
            ? `Acompanhamento: ${limpar(p.respostas?.q3InstrumentosAcompanhamento)}`
            : ''
        ].filter(Boolean);
        if (segs.length === 0) return '';
        return `• ${p.componenteCurricular || 'PEI'}: ${segs.join(' | ')}`;
      })
      .filter(Boolean);
    if (peisQ2.length > 0) {
      q2Partes.push(`Estratégias e instrumentos dos PEIs:\n${peisQ2.join('\n')}`);
    }

    const peisQ4 = peis
      .map((p) => {
        const txt = limpar(p.respostas?.q4AtividadesComplementares);
        if (!txt) return '';
        return `• ${p.componenteCurricular || 'PEI'}: ${txt}`;
      })
      .filter(Boolean);
    if (peisQ4.length > 0) {
      q5Partes.push(`Atividades de apoio/complementação indicadas nos PEIs:\n${peisQ4.join('\n')}`);
    }
  }

  if (acolhimento) {
    if (limpar(acolhimento.eixos.objetivosMetasPaeeTexto) && q1Partes.length === 0) {
      q1Partes.push(`Metas alinhadas no Acolhimento: ${limpar(acolhimento.eixos.objetivosMetasPaeeTexto)}`);
    }
    if (limpar(acolhimento.eixos.apoiosRecursosTexto) && !paee) {
      q2Partes.push(`Apoios e recursos apresentados no Acolhimento: ${limpar(acolhimento.eixos.apoiosRecursosTexto)}`);
    }
    if (limpar(acolhimento.eixos.orientacoesFamiliaCasa)) {
      q5Partes.push(`Orientações alinhadas com a família: ${limpar(acolhimento.eixos.orientacoesFamiliaCasa)}`);
    }
  }

  if (estudo) {
    if (limpar(estudo.recursosAcessibilidade) && !limpar(paee?.materiaisRecursosAcessibilidade)) {
      q2Partes.push(`Recursos de acessibilidade (Estudo de Caso): ${limpar(estudo.recursosAcessibilidade)}`);
    }
    const desafiosEstudo = [
      limpar(estudo.informacoesSobreEscola),
      limpar(estudo.operacoesMatematicasEComportamentos),
      limpar(estudo.desenvolvimentoMotor)
    ]
      .filter(Boolean)
      .join('\n');
    if (desafiosEstudo) {
      q4Partes.push(`Aspectos e barreiras levantados no Estudo de Caso:\n${desafiosEstudo}`);
    }
  }

  const assOrigem = paee?.assinaturas || acolhimento?.assinaturas || estudo?.assinaturas;
  const respOrigem =
    paee?.assinaturas.responsavelLegal ||
    acolhimento?.assinaturas.responsavelLegal ||
    estudo?.responsaveis ||
    '';
  const profsOrigem =
    paee?.assinaturas.professoresRegentes ||
    acolhimento?.assinaturas.professoresRegentes ||
    [];

  const documento: RelatorioBimestralAeeDocumento = {
    ...destino,
    respostas: {
      ...destino.respostas,
      q1ObjetivosAprendizagem: aplicarTexto(
        destino.respostas.q1ObjetivosAprendizagem,
        q1Partes.join('\n\n'),
        modo,
        c
      ),
      q2MetodologiasRecursos: aplicarTexto(
        destino.respostas.q2MetodologiasRecursos,
        q2Partes.join('\n\n'),
        modo,
        c
      ),
      q4DesafiosEnfrentados: aplicarTexto(
        destino.respostas.q4DesafiosEnfrentados,
        q4Partes.join('\n\n'),
        modo,
        c
      ),
      q5IntervencoesAdaptacoes: aplicarTexto(
        destino.respostas.q5IntervencoesAdaptacoes,
        q5Partes.join('\n\n'),
        modo,
        c
      )
    },
    assinaturas: {
      ...destino.assinaturas,
      diretor: aplicarTexto(destino.assinaturas.diretor, assOrigem?.diretor || '', modo, c),
      coordenadorGestaoPedagogica: aplicarTexto(
        destino.assinaturas.coordenadorGestaoPedagogica,
        assOrigem?.coordenadorGestaoPedagogica || '',
        modo,
        c
      ),
      professorEspecializado: aplicarTexto(
        destino.assinaturas.professorEspecializado,
        assOrigem?.professorEspecializado || '',
        modo,
        c
      ),
      responsavelLegal: aplicarTexto(destino.assinaturas.responsavelLegal, respOrigem, modo, c),
      professoresRegentes:
        profsOrigem.length > 0 && (modo === 'substituir' || destino.assinaturas.professoresRegentes.length === 0)
          ? profsOrigem
          : destino.assinaturas.professoresRegentes
    }
  };

  return { documento, camposMigrados: c.n };
}

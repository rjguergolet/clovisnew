import type express from 'express';
import { GoogleGenAI } from '@google/genai';
import { getDatabase } from './mongodb.ts';

export interface RegisterRadarComportamentalDeps {
  resolveRealAuthenticatedUser: (req: any) => Promise<any>;
  normalizarRoleBackend: (role?: string | null) => string;
}

const ROLES_RADAR_PERMITIDOS = new Set([
  'DIRETOR',
  'SENIOR_GOE',
  'GOE',
  'EXTENDIDO',
  'ESTENDIDO',
  'VICE_DIRETOR',
  'VICE-DIRETOR',
  'CGPG',
  'CGPCG',
  'PROFESSOR_PAAC',
  'PAAC',
  'SUPERVISOR_ENSINO'
]);

const DIAS_SEMANA_UTEIS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'] as const;
const DIAS_NOMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

export interface MetricasPeriodoAluno {
  faltasEfetivas: number;
  licencasAtestados: number;
  faltasConsecutivas: number;
  atrasos: number;
  saidasAntecipadas: number;
  ocorrenciasDisciplinares: number;
  ocorrenciasGravesConviva: number;
  buscaAtiva: number;
  notificacoesTutor: number;
  frequenciaPercentual: number | null;
  notasVermelhas: number;
  eventosUltimos30Dias: number;
  eventos30a60Dias: number;
  exemplosOcorrencias: string[];
}

export interface ResumoAnoAluno {
  ano: number;
  turma: string;
  frequenciaPercentual: number | null;
  faltasEfetivas: number;
  atrasos: number;
  saidasAntecipadas: number;
  ocorrenciasDisciplinares: number;
  ocorrenciasGravesConviva: number;
  buscaAtiva: number;
  notificacoesTutor: number;
  resultadoConselho: string;
  parecerConselho: string;
}

export interface ResumoAnualAgregado {
  ano: number;
  ehAtual: boolean;
  faltasEfetivas: number;
  atrasos: number;
  saidasAntecipadas: number;
  ocorrenciasDisciplinares: number;
  ocorrenciasGraves: number;
  buscaAtiva: number;
  notificacoesTutor: number;
}

export interface EstudanteRadarComportamental {
  ra: string;
  nome: string;
  turma: string;
  segmento: string;
  tutor: string;
  status: string;
  aee: boolean;
  scoreRisco: number;
  nivelRisco: 'CRÍTICO' | 'ALTO' | 'MODERADO' | 'OBSERVAÇÃO';
  tendencia:
    | 'ESCALADA_ACELERADA'
    | 'REINCIDENCIA_HISTORICA'
    | 'RISCO_HERDADO_HISTORICO'
    | 'SINAL_PRECOCE'
    | 'ESTAVEL_OBSERVACAO';
  temHistoricoAnterior: boolean;
  anosHistorico: number[];
  historicoPorAno: ResumoAnoAluno[];
  resultadoConselhoAnterior: string;
  parecerConselhoAnterior: string;
  atual: MetricasPeriodoAluno;
  anterior: MetricasPeriodoAluno;
  diasSemanaCriticos: {
    faltas: Record<string, number>;
    atrasos: Record<string, number>;
    diaMaisCritico: string | null;
  };
  sinaisDetectados: string[];
  categoriasDominantes: string[];
}

export interface BaseRadarComportamental {
  anoAtual: number;
  anoAnterior: number;
  anosHistoricoDetectados: number[];
  geradoEm: string;
  totalAnalisados: number;
  totalComHistoricoAnterior: number;
  resumoGeral: {
    criticos: number;
    altos: number;
    moderados: number;
    reincidentesHistorico: number;
    riscoHerdadoHistorico: number;
    escaladaRecente30d: number;
    sinaisMultiplos: number;
  };
  comparativoAnual: {
    atual: {
      faltasEfetivas: number;
      atrasos: number;
      saidasAntecipadas: number;
      ocorrenciasDisciplinares: number;
      ocorrenciasGraves: number;
      buscaAtiva: number;
    };
    anterior: {
      faltasEfetivas: number;
      atrasos: number;
      saidasAntecipadas: number;
      ocorrenciasDisciplinares: number;
      ocorrenciasGraves: number;
      buscaAtiva: number;
    };
    porAno: ResumoAnualAgregado[];
  };
  padroesDiaSemana: Array<{
    dia: string;
    faltas: number;
    atrasos: number;
    saidasAntecipadas: number;
    ocorrencias: number;
  }>;
  estudantesRisco: EstudanteRadarComportamental[];
}

function normalizarTexto(val: any): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizarRaKey(val: any): string {
  const raw = String(val || '').trim().toUpperCase();
  if (!raw) return '';
  const limpo = raw.replace(/[^A-Z0-9]/g, '');
  if (!limpo) return '';
  if (/^\d+$/.test(limpo)) {
    return limpo.replace(/^0+/, '') || '0';
  }
  return limpo;
}

function extrairPercentual(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && !isNaN(val)) {
    if (val > 0 && val <= 1) return Math.round(val * 1000) / 10;
    if (val >= 0 && val <= 100) return Math.round(val * 10) / 10;
    return null;
  }
  const str = String(val).replace('%', '').replace(',', '.').trim();
  const num = parseFloat(str);
  if (isNaN(num)) return null;
  if (num > 0 && num <= 1) return Math.round(num * 1000) / 10;
  if (num >= 0 && num <= 100) return Math.round(num * 10) / 10;
  return null;
}

function parseDataIso(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (!str) return null;
  const isoMatch = str.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const brMatch = str.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function extrairAnoRegistro(doc: any, dataIso: string | null): number {
  const candidatos = [doc?.anoLetivoRegistro, doc?.anoLetivoAlvo, doc?.anoLetivo, doc?.ano_letivo, doc?.ano];
  for (const c of candidatos) {
    const n = Number(c);
    if (n >= 2020 && n <= 2100) return n;
  }
  if (dataIso && /^\d{4}-/.test(dataIso)) {
    const n = Number(dataIso.slice(0, 4));
    if (n >= 2020 && n <= 2100) return n;
  }
  return 0;
}

function ehRegistroHistoricoAnterior(doc: any, dataIso: string | null, anoAtual: number): boolean {
  if (doc?.encerradoNaVirada === true || doc?.arquivadoVirada === true) return true;
  const ano = extrairAnoRegistro(doc, dataIso);
  if (ano > 0 && ano < anoAtual) return true;
  return false;
}

function resolverAnoHistoricoDoRegistro(doc: any, dataIso: string | null, anoAtual: number): number {
  const ano = extrairAnoRegistro(doc, dataIso);
  if (ano >= 2020 && ano < anoAtual) return ano;
  return anoAtual - 1;
}

function resolverTutorDinamico(al: any, anoAtual: number): string {
  const candidatos = [
    al?.[`tutor_${anoAtual}`],
    al?.[`tutor${anoAtual}`],
    al?.tutor,
    al?.tutor_pei,
    al?.professorTutor,
    al?.tutoria
  ];
  for (const c of candidatos) {
    const s = String(c || '').trim();
    if (s) return s;
  }
  // Fallback dinâmico para qualquer campo tutor_YYYY futuro/passado sem hardcode de ano
  if (al && typeof al === 'object') {
    const chavesTutorAno = Object.keys(al)
      .map((k) => {
        const m = k.match(/^tutor_?(\d{4})$/i);
        return m ? { key: k, ano: Number(m[1]) } : null;
      })
      .filter((x): x is { key: string; ano: number } => Boolean(x))
      .sort((a, b) => b.ano - a.ano);
    for (const item of chavesTutorAno) {
      const s = String(al[item.key] || '').trim();
      if (s) return s;
    }
  }
  return 'Sem Tutor';
}

function classificarTipoOcorrencia(oc: any): 'atraso' | 'saida_antecipada' | 'atestado' | 'grave_conviva' | 'disciplinar' | 'informativo' {
  const texto = normalizarTexto(
    [
      oc?.tipo,
      oc?.categoria,
      oc?.subtipo,
      oc?.titulo,
      oc?.gravidade,
      oc?.nivel,
      oc?.encaminhamento,
      oc?.descricao
    ].join(' ')
  );

  if (
    texto.includes('atestado') ||
    texto.includes('licenca medica') ||
    texto.includes('dispensa medica') ||
    texto.includes('declaracao medica') ||
    texto.includes('justificativa medica')
  ) {
    return 'atestado';
  }

  if (
    texto.includes('saida antecipada') ||
    texto.includes('saiu antecipadamente') ||
    texto.includes('saida fora do horario') ||
    texto.includes('liberacao antecipada')
  ) {
    return 'saida_antecipada';
  }

  if (
    texto.includes('atraso') ||
    texto.includes('chegou atrasad') ||
    texto.includes('entrada tardia') ||
    (texto.includes('portaria') && texto.includes('atras'))
  ) {
    return 'atraso';
  }

  if (
    oc?.conviva === true ||
    oc?.protocoloConviva ||
    texto.includes('conviva') ||
    texto.includes('agressao') ||
    texto.includes('agrediu') ||
    texto.includes('briga') ||
    texto.includes('luta corporal') ||
    texto.includes('bullying') ||
    texto.includes('ameaca') ||
    texto.includes('vandalismo') ||
    texto.includes('depredacao') ||
    texto.includes('desacato') ||
    texto.includes('ofensa grave') ||
    texto.includes('suspensao') ||
    texto.includes('conselho tutelar') ||
    texto.includes('boletim de ocorrencia') ||
    texto.includes('drogas') ||
    texto.includes('cigarro') ||
    texto.includes('vape') ||
    texto.includes('arma') ||
    texto.includes('gravidade alta') ||
    texto.includes('gravissimo') ||
    texto.includes('grave')
  ) {
    return 'grave_conviva';
  }

  if (
    texto.includes('indisciplina') ||
    texto.includes('disciplinar') ||
    texto.includes('conflito') ||
    texto.includes('celular') ||
    texto.includes('desrespeito') ||
    texto.includes('recusa') ||
    texto.includes('atrapalh') ||
    texto.includes('saiu de sala') ||
    texto.includes('evasao de aula') ||
    texto.includes('cabular') ||
    texto.includes('advertencia') ||
    texto.includes('direcao') ||
    texto.includes('coordenacao') ||
    texto.includes('responsavel') ||
    texto.includes('comportamento') ||
    texto.includes('ocorrencia')
  ) {
    return 'disciplinar';
  }

  if (
    texto.includes('elogio') ||
    texto.includes('parabens') ||
    texto.includes('destaque positivo') ||
    texto.includes('protagonismo')
  ) {
    return 'informativo';
  }

  return 'disciplinar';
}

function normalizarStatusChamada(rawStatus: any): 'presente' | 'falta' | 'atrasado' | 'saida_antecipada' | 'licenca' | 'outro' {
  const s = normalizarTexto(typeof rawStatus === 'object' && rawStatus ? rawStatus.status || rawStatus.situacao : rawStatus);
  if (!s) return 'outro';
  if (s === 'licenca' || s === 'atestado' || s === 'atestado_medico' || s === 'justificada' || s === 'dispensa' || s === 'am') {
    return 'licenca';
  }
  if (s === 'saida_antecipada' || s === 'saida' || s === 'sa' || s === 'saiu_cedo') {
    return 'saida_antecipada';
  }
  if (s === 'atrasado' || s === 'atraso' || s === 'a') {
    return 'atrasado';
  }
  if (s === 'falta' || s === 'ausente' || s === 'f') {
    return 'falta';
  }
  if (s === 'presente' || s === 'p') {
    return 'presente';
  }
  return 'outro';
}

function inferirSegmento(turma: string, segmentoRaw?: string): string {
  const seg = String(segmentoRaw || '').trim();
  if (seg) return seg;
  const t = normalizarTexto(turma);
  if (/^[123](a|b|c|d|e|f|g|\s|º|°|ª)?\s*(em|medio|s[eé]rie)/.test(t) || /^[123][a-f]\b/.test(t)) {
    return 'Ensino Médio';
  }
  if (/^[6789]/.test(t)) {
    return 'Ensino Fundamental';
  }
  return 'Não definido';
}

function contarNotasVermelhas(fechamentoNotas: any): number {
  if (!fechamentoNotas || typeof fechamentoNotas !== 'object') return 0;
  let vermelhas = 0;
  const visitar = (obj: any) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'frequencia' || k === 'faltas' || k === 'anoLetivo') continue;
      if (typeof v === 'number') {
        if (v >= 0 && v < 5) vermelhas++;
      } else if (typeof v === 'string') {
        const cleaned = v.replace(',', '.').trim();
        if (/^\d+(\.\d+)?$/.test(cleaned)) {
          const n = parseFloat(cleaned);
          if (n >= 0 && n < 5) vermelhas++;
        }
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        visitar(v);
      }
    }
  };
  visitar(fechamentoNotas);
  return Math.min(vermelhas, 20);
}

function criarMetricasVazias(): MetricasPeriodoAluno {
  return {
    faltasEfetivas: 0,
    licencasAtestados: 0,
    faltasConsecutivas: 0,
    atrasos: 0,
    saidasAntecipadas: 0,
    ocorrenciasDisciplinares: 0,
    ocorrenciasGravesConviva: 0,
    buscaAtiva: 0,
    notificacoesTutor: 0,
    frequenciaPercentual: null,
    notasVermelhas: 0,
    eventosUltimos30Dias: 0,
    eventos30a60Dias: 0,
    exemplosOcorrencias: []
  };
}

function truncarResumo(texto: string, max = 135): string {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= max) return limpo;
  return limpo.slice(0, max - 1).trimEnd() + '…';
}

async function resolverAnoLetivoAtual(): Promise<number> {
  try {
    const db = await getDatabase();
    // 1. Documento oficial usado pela Virada de Ano Letivo (`ano_letivo_vigente`)
    const cfgVigente = await db.collection('config_escola').findOne(
      { $or: [{ id: 'ano_letivo_vigente' }, { docId: 'ano_letivo_vigente' }] },
      { projection: { anoLetivo: 1, anoAtual: 1, ano: 1 } }
    );
    const nVig = Number(cfgVigente?.anoLetivo || cfgVigente?.anoAtual || cfgVigente?.ano);
    if (Number.isFinite(nVig) && nVig >= 2024 && nVig <= 2100) return nVig;

    // 2. Fallback legado (`ano_letivo`)
    const cfgLegado = await db.collection('config_escola').findOne(
      { $or: [{ id: 'ano_letivo' }, { docId: 'ano_letivo' }] },
      { projection: { anoLetivo: 1, anoAtual: 1, ano: 1 } }
    );
    const nLeg = Number(cfgLegado?.anoLetivo || cfgLegado?.anoAtual || cfgLegado?.ano);
    if (Number.isFinite(nLeg) && nLeg >= 2024 && nLeg <= 2100) return nLeg;
  } catch (_) {}
  return new Date().getFullYear();
}

export async function coletarBaseRadarComportamental(filtros?: {
  segmento?: string;
  turma?: string;
  tutor?: string;
  statusAluno?: string;
  busca?: string;
  foco?: string;
  alunoRa?: string;
}): Promise<BaseRadarComportamental> {
  const db = await getDatabase();
  const anoAtual = await resolverAnoLetivoAtual();
  const anoAnterior = anoAtual - 1;

  // Carrega TODOS os registros (ativos + arquivados de TODOS os anos anteriores) sem filtrar por um único ano
  const [alunosRaw, ocorrenciasRaw, buscaAtivaRaw, frequenciasRaw, historicoAtrasosRaw, notifTutorRaw] = await Promise.all([
    db
      .collection('alunos')
      .find(
        {},
        {
          // Projeção por exclusão: remove apenas fotos pesadas e garante leitura automática de campos futuros (tutor_2027, tutor_2028, etc.)
          projection: {
            foto: 0,
            avatar: 0,
            fotoBase64: 0,
            foto_url: 0,
            imagem: 0
          }
        }
      )
      .toArray(),
    db
      .collection('ocorrencias')
      .find(
        {},
        {
          projection: {
            ra: 1,
            alunoRa: 1,
            aluno_ra: 1,
            aluno: 1,
            nomeAluno: 1,
            turma: 1,
            data: 1,
            criadoEm: 1,
            dataCriacao: 1,
            tipo: 1,
            categoria: 1,
            subtipo: 1,
            titulo: 1,
            descricao: 1,
            gravidade: 1,
            nivel: 1,
            encaminhamento: 1,
            conviva: 1,
            protocoloConviva: 1,
            encerradoNaVirada: 1,
            arquivadoVirada: 1,
            anoLetivo: 1,
            anoLetivoRegistro: 1,
            anoLetivoAlvo: 1,
            ano: 1
          }
        }
      )
      .toArray(),
    db
      .collection('busca_ativa')
      .find(
        {},
        {
          projection: {
            ra: 1,
            alunoRa: 1,
            aluno_ra: 1,
            aluno: 1,
            nomeAluno: 1,
            turma: 1,
            data: 1,
            criadoEm: 1,
            dataContato: 1,
            status: 1,
            motivo: 1,
            resultado: 1,
            observacoes: 1,
            encerradoNaVirada: 1,
            arquivadoVirada: 1,
            anoLetivo: 1,
            anoLetivoRegistro: 1,
            ano: 1
          }
        }
      )
      .toArray(),
    db
      .collection('frequencia_diaria')
      .find(
        {},
        {
          projection: {
            id: 1,
            docId: 1,
            data: 1,
            dataIso: 1,
            anoLetivo: 1,
            anoLetivoRegistro: 1,
            encerradoNaVirada: 1,
            arquivadoVirada: 1,
            registros: 1
          }
        }
      )
      .toArray(),
    db
      .collection('historico_atrasos')
      .find(
        {},
        {
          projection: {
            ra: 1,
            alunoRa: 1,
            aluno_ra: 1,
            data: 1,
            criadoEm: 1,
            anoLetivo: 1,
            anoLetivoRegistro: 1,
            ano: 1,
            encerradoNaVirada: 1,
            arquivadoVirada: 1
          }
        }
      )
      .toArray()
      .catch(() => []),
    db
      .collection('notificacoes_tutor')
      .find(
        {},
        {
          projection: {
            ra: 1,
            alunoRa: 1,
            aluno_ra: 1,
            data: 1,
            criadoEm: 1,
            anoLetivo: 1,
            anoLetivoRegistro: 1,
            ano: 1,
            motivo: 1,
            mensagem: 1,
            encerradoNaVirada: 1,
            arquivadoVirada: 1
          }
        }
      )
      .toArray()
      .catch(() => [])
  ]);

  const hoje = new Date();
  const corte30d = new Date(hoje);
  corte30d.setDate(corte30d.getDate() - 30);
  const corte60d = new Date(hoje);
  corte60d.setDate(corte60d.getDate() - 60);
  const iso30d = corte30d.toISOString().slice(0, 10);
  const iso60d = corte60d.toISOString().slice(0, 10);

  const filtroSegNorm = normalizarTexto(filtros?.segmento || 'TODOS');
  const filtroTurmaNorm = normalizarTexto(filtros?.turma || 'TODAS');
  const filtroTutorNorm = normalizarTexto(filtros?.tutor || 'TODOS');
  const filtroStatusNorm = normalizarTexto(filtros?.statusAluno || 'ATIVOS');
  const filtroBuscaNorm = normalizarTexto(filtros?.busca || '');
  const filtroAlunoRaKey = normalizarRaKey(filtros?.alunoRa || '');

  interface AcumuladorAluno {
    ra: string;
    raKey: string;
    nome: string;
    turma: string;
    segmento: string;
    tutor: string;
    status: string;
    aee: boolean;
    atual: MetricasPeriodoAluno;
    anterior: MetricasPeriodoAluno;
    historicoPorAnoMap: Map<number, ResumoAnoAluno>;
    resultadoConselhoAnterior: string;
    parecerConselhoAnterior: string;
    datasFaltaAtual: Set<string>;
    datasAtrasoAtual: Set<string>;
    datasSaidaAtual: Set<string>;
    datasPresencaAtual: Set<string>;
    datasChamadaAtual: Map<string, string>;
    faltasDiaSemana: Record<string, number>;
    atrasosDiaSemana: Record<string, number>;
    assinaturasOc: Set<string>;
    assinaturasAtrasoHist: Set<string>;
  }

  function garantirAnoHist(acc: AcumuladorAluno, ano: number): ResumoAnoAluno {
    const anoSeguro = ano >= 2020 && ano < anoAtual ? ano : anoAtual - 1;
    let entry = acc.historicoPorAnoMap.get(anoSeguro);
    if (!entry) {
      entry = {
        ano: anoSeguro,
        turma: '',
        frequenciaPercentual: null,
        faltasEfetivas: 0,
        atrasos: 0,
        saidasAntecipadas: 0,
        ocorrenciasDisciplinares: 0,
        ocorrenciasGravesConviva: 0,
        buscaAtiva: 0,
        notificacoesTutor: 0,
        resultadoConselho: '',
        parecerConselho: ''
      };
      acc.historicoPorAnoMap.set(anoSeguro, entry);
    }
    return entry;
  }

  const mapaAlunos = new Map<string, AcumuladorAluno>();

  for (const al of alunosRaw) {
    const raRaw = String(al?.ra || al?.id || '').trim();
    const raKey = normalizarRaKey(raRaw);
    if (!raKey) continue;

    const statusNorm = normalizarTexto(al?.status || 'ativo');
    const isInativo =
      statusNorm.includes('inativo') ||
      statusNorm.includes('transferido') ||
      statusNorm.includes('evadido') ||
      statusNorm.includes('abandono') ||
      statusNorm.includes('remanejado') ||
      statusNorm.includes('egresso');

    if (!filtroAlunoRaKey) {
      if ((filtroStatusNorm === 'ativos' || filtroStatusNorm === 'ativo') && isInativo) continue;
      if ((filtroStatusNorm === 'inativos' || filtroStatusNorm === 'inativo' || filtroStatusNorm === 'transferido') && !isInativo) continue;
    } else if (raKey !== filtroAlunoRaKey) {
      continue;
    }

    const turma = String(al?.turma || 'Sem Turma').trim();
    const segmento = inferirSegmento(turma, al?.segmento);
    const tutor = resolverTutorDinamico(al, anoAtual);
    const nome = String(al?.nome || `Estudante ${raRaw}`).trim();

    if (!filtroAlunoRaKey) {
      if (filtroSegNorm && filtroSegNorm !== 'todos' && normalizarTexto(segmento) !== filtroSegNorm) continue;
      if (filtroTurmaNorm && filtroTurmaNorm !== 'todas' && normalizarTexto(turma) !== filtroTurmaNorm) continue;
      if (filtroTutorNorm && filtroTutorNorm !== 'todos' && normalizarTexto(tutor) !== filtroTutorNorm) continue;
      if (filtroBuscaNorm) {
        const hay = normalizarTexto(`${nome} ${raRaw} ${turma} ${tutor}`);
        if (!hay.includes(filtroBuscaNorm)) continue;
      }
    }

    const atual = criarMetricasVazias();
    const anterior = criarMetricasVazias();

    atual.frequenciaPercentual = extrairPercentual(
      al?.frequencia_atual ?? al?.presenca_atual ?? al?.presenca_anual ?? al?.frequencia ?? al?.presenca
    );
    atual.faltasConsecutivas = Math.max(0, Number(al?.faltasConsecutivas) || 0);
    atual.notasVermelhas = contarNotasVermelhas(al?.fechamento_notas);

    const acc: AcumuladorAluno = {
      ra: raRaw,
      raKey,
      nome,
      turma,
      segmento,
      tutor,
      status: isInativo ? String(al?.status || 'Inativo') : 'Ativo',
      aee: Boolean(al?.aee || al?.laudo),
      atual,
      anterior,
      historicoPorAnoMap: new Map(),
      resultadoConselhoAnterior: '',
      parecerConselhoAnterior: '',
      datasFaltaAtual: new Set(),
      datasAtrasoAtual: new Set(),
      datasSaidaAtual: new Set(),
      datasPresencaAtual: new Set(),
      datasChamadaAtual: new Map(),
      faltasDiaSemana: { Seg: 0, Ter: 0, Qua: 0, Qui: 0, Sex: 0 },
      atrasosDiaSemana: { Seg: 0, Ter: 0, Qua: 0, Qui: 0, Sex: 0 },
      assinaturasOc: new Set(),
      assinaturasAtrasoHist: new Set()
    };

    // Ler TODOS os anos preservados em `historico_frequencia_anos` (2024, 2025, 2026, 2027...)
    const histFreq = al?.historico_frequencia_anos;
    if (histFreq && typeof histFreq === 'object') {
      const anosOrdenados = Object.entries(histFreq)
        .map(([k, v]) => ({ ano: Number(k), val: v as any }))
        .filter((x) => Number.isFinite(x.ano) && x.ano >= 2020 && x.ano < anoAtual && x.val && typeof x.val === 'object')
        .sort((a, b) => a.ano - b.ano);

      for (const { ano, val } of anosOrdenados) {
        const entry = garantirAnoHist(acc, ano);
        if (val.turma) entry.turma = String(val.turma).trim();
        const pct = extrairPercentual(val.frequencia_atual ?? val.presenca_anual ?? val.presenca);
        if (pct !== null) {
          entry.frequenciaPercentual = pct;
          // Mantém a menor frequência ou a do ano mais recente para o resumo consolidado
          if (acc.anterior.frequenciaPercentual === null || pct < acc.anterior.frequenciaPercentual) {
            acc.anterior.frequenciaPercentual = pct;
          }
        }
        const atr = Number(val.atrasos) || 0;
        if (atr > entry.atrasos) {
          acc.anterior.atrasos += atr - entry.atrasos;
          entry.atrasos = atr;
        }
      }
    }

    // Ler TODOS os anos preservados em `conselhos_finais_historico` (2024, 2025, 2026, 2027...)
    const histCf = al?.conselhos_finais_historico;
    if (histCf && typeof histCf === 'object') {
      const anosCf = Object.entries(histCf)
        .map(([k, v]) => ({ ano: Number(k), val: v as any }))
        .filter((x) => Number.isFinite(x.ano) && x.ano >= 2020 && x.ano < anoAtual && x.val && typeof x.val === 'object')
        .sort((a, b) => a.ano - b.ano);

      for (const { ano, val } of anosCf) {
        const entry = garantirAnoHist(acc, ano);
        if (val.turmaOrigem && !entry.turma) entry.turma = String(val.turmaOrigem).trim();
        const resLabel = String(val.resultadoFinalLabel || val.resultadoFinal || val.statusEncaminhamentoLabel || '').trim();
        const parecer = truncarResumo(String(val.parecer || ''), 180);
        entry.resultadoConselho = resLabel;
        entry.parecerConselho = parecer;
        // O último (mais recente < anoAtual) vira o resumo principal na coluna da tabela
        if (resLabel) acc.resultadoConselhoAnterior = `${ano}: ${resLabel}`;
        if (parecer) acc.parecerConselhoAnterior = `${ano}: ${parecer}`;
      }
    }

    // Ocorrências embutidas no documento do aluno (ano atual + TODOS os anos arquivados)
    const listasEmbutidas = [al?.ocorrencias, al?.historico_ocorrencias, al?.registros];
    for (const lista of listasEmbutidas) {
      if (!Array.isArray(lista)) continue;
      for (const item of lista) {
        if (!item || typeof item !== 'object') continue;
        const dataIso = parseDataIso(item.data || item.criadoEm || item.dataCriacao);
        const ehAnterior = ehRegistroHistoricoAnterior(item, dataIso, anoAtual);
        const anoReg = ehAnterior ? resolverAnoHistoricoDoRegistro(item, dataIso, anoAtual) : anoAtual;
        const tipo = classificarTipoOcorrencia(item);
        const assinatura = `${anoReg}|${dataIso || ''}|${tipo}|${normalizarTexto(item.titulo || item.descricao).slice(0, 40)}`;
        if (acc.assinaturasOc.has(assinatura)) continue;
        acc.assinaturasOc.add(assinatura);

        const target = ehAnterior ? acc.anterior : acc.atual;
        const entryAno = ehAnterior ? garantirAnoHist(acc, anoReg) : null;

        if (tipo === 'atestado') {
          target.licencasAtestados++;
        } else if (tipo === 'atraso') {
          target.atrasos++;
          if (entryAno) entryAno.atrasos++;
          if (!ehAnterior && dataIso) acc.datasAtrasoAtual.add(dataIso);
        } else if (tipo === 'saida_antecipada') {
          target.saidasAntecipadas++;
          if (entryAno) entryAno.saidasAntecipadas++;
          if (!ehAnterior && dataIso) acc.datasSaidaAtual.add(dataIso);
        } else if (tipo === 'grave_conviva') {
          target.ocorrenciasDisciplinares++;
          target.ocorrenciasGravesConviva++;
          if (entryAno) {
            entryAno.ocorrenciasDisciplinares++;
            entryAno.ocorrenciasGravesConviva++;
          }
          if (target.exemplosOcorrencias.length < 5) {
            target.exemplosOcorrencias.push(
              truncarResumo(`${dataIso || anoReg} [Grave/Conviva]: ${item.titulo || item.categoria || ''} ${item.descricao || ''}`)
            );
          }
        } else if (tipo === 'disciplinar') {
          target.ocorrenciasDisciplinares++;
          if (entryAno) entryAno.ocorrenciasDisciplinares++;
          if (target.exemplosOcorrencias.length < 5) {
            target.exemplosOcorrencias.push(
              truncarResumo(`${dataIso || anoReg}: ${item.titulo || item.categoria || ''} ${item.descricao || ''}`)
            );
          }
        }

        if (!ehAnterior && dataIso && tipo !== 'atestado' && tipo !== 'informativo') {
          if (dataIso >= iso30d) acc.atual.eventosUltimos30Dias++;
          else if (dataIso >= iso60d) acc.atual.eventos30a60Dias++;
        }
      }
    }

    // Busca Ativa embutida no aluno (se existir)
    const baEmbutida = [al?.busca_ativa, al?.acoes_busca_ativa];
    for (const lista of baEmbutida) {
      if (!Array.isArray(lista)) continue;
      for (const item of lista) {
        if (!item || typeof item !== 'object') continue;
        const dataIso = parseDataIso(item.data || item.criadoEm || item.dataContato);
        const ehAnterior = ehRegistroHistoricoAnterior(item, dataIso, anoAtual);
        if (ehAnterior) {
          const anoReg = resolverAnoHistoricoDoRegistro(item, dataIso, anoAtual);
          acc.anterior.buscaAtiva++;
          garantirAnoHist(acc, anoReg).buscaAtiva++;
        } else {
          acc.atual.buscaAtiva++;
        }
      }
    }

    mapaAlunos.set(raKey, acc);
  }

  // Matriz global por dia da semana (ano atual; se ano atual ainda vazio, usa todos os anos disponíveis para não ficar zerado na virada!)
  const diaSemanaAtual: Record<string, { faltas: number; atrasos: number; saidasAntecipadas: number; ocorrencias: number }> = {
    Seg: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Ter: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Qua: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Qui: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Sex: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 }
  };
  const diaSemanaHistorico: Record<string, { faltas: number; atrasos: number; saidasAntecipadas: number; ocorrencias: number }> = {
    Seg: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Ter: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Qua: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Qui: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 },
    Sex: { faltas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrencias: 0 }
  };

  // 1. Processar coleção `frequencia_diaria` (TODOS os anos)
  for (const docChamada of frequenciasRaw) {
    if (!docChamada || !docChamada.registros || typeof docChamada.registros !== 'object') continue;
    const dataIso = parseDataIso(docChamada.dataIso || docChamada.data || docChamada.id || docChamada.docId);
    const ehAnterior = ehRegistroHistoricoAnterior(docChamada, dataIso, anoAtual);
    const anoReg = ehAnterior ? resolverAnoHistoricoDoRegistro(docChamada, dataIso, anoAtual) : anoAtual;
    let diaNome = '';
    if (dataIso) {
      const dt = new Date(`${dataIso}T12:00:00`);
      if (!isNaN(dt.getTime())) diaNome = DIAS_NOMES[dt.getDay()] || '';
    }

    for (const [raRaw, regVal] of Object.entries(docChamada.registros)) {
      const raKey = normalizarRaKey(raRaw);
      const acc = mapaAlunos.get(raKey);
      if (!acc) continue;
      const st = normalizarStatusChamada(regVal);

      if (ehAnterior) {
        const entryAno = garantirAnoHist(acc, anoReg);
        if (st === 'falta') {
          acc.anterior.faltasEfetivas++;
          entryAno.faltasEfetivas++;
          if (diaSemanaHistorico[diaNome]) diaSemanaHistorico[diaNome].faltas++;
        } else if (st === 'atrasado') {
          acc.anterior.atrasos++;
          entryAno.atrasos++;
          if (diaSemanaHistorico[diaNome]) diaSemanaHistorico[diaNome].atrasos++;
        } else if (st === 'saida_antecipada') {
          acc.anterior.saidasAntecipadas++;
          entryAno.saidasAntecipadas++;
          if (diaSemanaHistorico[diaNome]) diaSemanaHistorico[diaNome].saidasAntecipadas++;
        } else if (st === 'licenca') {
          acc.anterior.licencasAtestados++;
        }
      } else {
        if (dataIso) acc.datasChamadaAtual.set(dataIso, st);
        if (st === 'falta') {
          if (dataIso) acc.datasFaltaAtual.add(dataIso);
          else acc.atual.faltasEfetivas++;
          if (diaSemanaAtual[diaNome]) {
            diaSemanaAtual[diaNome].faltas++;
            acc.faltasDiaSemana[diaNome] = (acc.faltasDiaSemana[diaNome] || 0) + 1;
          }
          if (dataIso && dataIso >= iso30d) acc.atual.eventosUltimos30Dias++;
          else if (dataIso && dataIso >= iso60d) acc.atual.eventos30a60Dias++;
        } else if (st === 'atrasado') {
          if (dataIso) acc.datasAtrasoAtual.add(dataIso);
          else acc.atual.atrasos++;
          if (diaSemanaAtual[diaNome]) {
            diaSemanaAtual[diaNome].atrasos++;
            acc.atrasosDiaSemana[diaNome] = (acc.atrasosDiaSemana[diaNome] || 0) + 1;
          }
          if (dataIso && dataIso >= iso30d) acc.atual.eventosUltimos30Dias++;
          else if (dataIso && dataIso >= iso60d) acc.atual.eventos30a60Dias++;
        } else if (st === 'saida_antecipada') {
          if (dataIso) acc.datasSaidaAtual.add(dataIso);
          else acc.atual.saidasAntecipadas++;
          if (diaSemanaAtual[diaNome]) {
            diaSemanaAtual[diaNome].saidasAntecipadas++;
          }
          if (dataIso && dataIso >= iso30d) acc.atual.eventosUltimos30Dias++;
          else if (dataIso && dataIso >= iso60d) acc.atual.eventos30a60Dias++;
        } else if (st === 'licenca') {
          acc.atual.licencasAtestados++;
        } else if (st === 'presente' && dataIso) {
          acc.datasPresencaAtual.add(dataIso);
        }
      }
    }
  }

  // 2. Processar coleção `ocorrencias` (TODOS os anos)
  for (const oc of ocorrenciasRaw) {
    const raKey = normalizarRaKey(oc?.ra || oc?.alunoRa || oc?.aluno_ra);
    if (!raKey) continue;
    const acc = mapaAlunos.get(raKey);
    if (!acc) continue;

    const dataIso = parseDataIso(oc?.data || oc?.criadoEm || oc?.dataCriacao);
    const ehAnterior = ehRegistroHistoricoAnterior(oc, dataIso, anoAtual);
    const anoReg = ehAnterior ? resolverAnoHistoricoDoRegistro(oc, dataIso, anoAtual) : anoAtual;
    const tipo = classificarTipoOcorrencia(oc);

    const assinatura = `${anoReg}|${dataIso || ''}|${tipo}|${normalizarTexto(oc?.titulo || oc?.descricao).slice(0, 40)}`;
    if (acc.assinaturasOc.has(assinatura)) continue;
    acc.assinaturasOc.add(assinatura);

    let diaNome = '';
    if (dataIso) {
      const dt = new Date(`${dataIso}T12:00:00`);
      if (!isNaN(dt.getTime())) diaNome = DIAS_NOMES[dt.getDay()] || '';
    }

    const target = ehAnterior ? acc.anterior : acc.atual;
    const entryAno = ehAnterior ? garantirAnoHist(acc, anoReg) : null;

    if (tipo === 'atestado') {
      target.licencasAtestados++;
    } else if (tipo === 'atraso') {
      if (!ehAnterior && dataIso) {
        acc.datasAtrasoAtual.add(dataIso);
      } else {
        target.atrasos++;
        if (entryAno) entryAno.atrasos++;
      }
      if (!ehAnterior && diaSemanaAtual[diaNome]) {
        diaSemanaAtual[diaNome].atrasos++;
        acc.atrasosDiaSemana[diaNome] = (acc.atrasosDiaSemana[diaNome] || 0) + 1;
      } else if (ehAnterior && diaSemanaHistorico[diaNome]) {
        diaSemanaHistorico[diaNome].atrasos++;
      }
    } else if (tipo === 'saida_antecipada') {
      if (!ehAnterior && dataIso) {
        acc.datasSaidaAtual.add(dataIso);
      } else {
        target.saidasAntecipadas++;
        if (entryAno) entryAno.saidasAntecipadas++;
      }
      if (!ehAnterior && diaSemanaAtual[diaNome]) {
        diaSemanaAtual[diaNome].saidasAntecipadas++;
      } else if (ehAnterior && diaSemanaHistorico[diaNome]) {
        diaSemanaHistorico[diaNome].saidasAntecipadas++;
      }
    } else if (tipo === 'grave_conviva') {
      target.ocorrenciasDisciplinares++;
      target.ocorrenciasGravesConviva++;
      if (entryAno) {
        entryAno.ocorrenciasDisciplinares++;
        entryAno.ocorrenciasGravesConviva++;
      }
      if (!ehAnterior && diaSemanaAtual[diaNome]) diaSemanaAtual[diaNome].ocorrencias++;
      else if (ehAnterior && diaSemanaHistorico[diaNome]) diaSemanaHistorico[diaNome].ocorrencias++;
      if (target.exemplosOcorrencias.length < 5) {
        target.exemplosOcorrencias.push(
          truncarResumo(`${dataIso || anoReg} [Grave/Conviva]: ${oc?.titulo || oc?.categoria || ''} ${oc?.descricao || ''}`)
        );
      }
    } else if (tipo === 'disciplinar') {
      target.ocorrenciasDisciplinares++;
      if (entryAno) entryAno.ocorrenciasDisciplinares++;
      if (!ehAnterior && diaSemanaAtual[diaNome]) diaSemanaAtual[diaNome].ocorrencias++;
      else if (ehAnterior && diaSemanaHistorico[diaNome]) diaSemanaHistorico[diaNome].ocorrencias++;
      if (target.exemplosOcorrencias.length < 5) {
        target.exemplosOcorrencias.push(
          truncarResumo(`${dataIso || anoReg}: ${oc?.titulo || oc?.categoria || ''} ${oc?.descricao || ''}`)
        );
      }
    }

    if (!ehAnterior && dataIso && tipo !== 'atestado' && tipo !== 'informativo') {
      if (dataIso >= iso30d) acc.atual.eventosUltimos30Dias++;
      else if (dataIso >= iso60d) acc.atual.eventos30a60Dias++;
    }
  }

  // 3. Processar coleção `historico_atrasos` (TODOS os anos, deduplicando por data)
  for (const ha of historicoAtrasosRaw) {
    const raKey = normalizarRaKey(ha?.ra || ha?.alunoRa || ha?.aluno_ra);
    if (!raKey) continue;
    const acc = mapaAlunos.get(raKey);
    if (!acc) continue;
    const dataIso = parseDataIso(ha?.data || ha?.criadoEm);
    const ehAnterior = ehRegistroHistoricoAnterior(ha, dataIso, anoAtual);
    const anoReg = ehAnterior ? resolverAnoHistoricoDoRegistro(ha, dataIso, anoAtual) : anoAtual;
    const sig = `${anoReg}|${dataIso || ''}`;
    if (dataIso && acc.assinaturasAtrasoHist.has(sig)) continue;
    if (dataIso) acc.assinaturasAtrasoHist.add(sig);

    if (ehAnterior) {
      acc.anterior.atrasos++;
      garantirAnoHist(acc, anoReg).atrasos++;
    } else if (dataIso) {
      acc.datasAtrasoAtual.add(dataIso);
    } else {
      acc.atual.atrasos++;
    }
  }

  // 4. Processar coleção `busca_ativa` (TODOS os anos)
  for (const ba of buscaAtivaRaw) {
    const raKey = normalizarRaKey(ba?.ra || ba?.alunoRa || ba?.aluno_ra);
    if (!raKey) continue;
    const acc = mapaAlunos.get(raKey);
    if (!acc) continue;

    const dataIso = parseDataIso(ba?.data || ba?.criadoEm || ba?.dataContato);
    const ehAnterior = ehRegistroHistoricoAnterior(ba, dataIso, anoAtual);
    if (ehAnterior) {
      const anoReg = resolverAnoHistoricoDoRegistro(ba, dataIso, anoAtual);
      acc.anterior.buscaAtiva++;
      garantirAnoHist(acc, anoReg).buscaAtiva++;
    } else {
      acc.atual.buscaAtiva++;
      if (dataIso && dataIso >= iso30d) acc.atual.eventosUltimos30Dias++;
      else if (dataIso && dataIso >= iso60d) acc.atual.eventos30a60Dias++;
    }
  }

  // 5. Processar coleção `notificacoes_tutor` (TODOS os anos)
  for (const nt of notifTutorRaw) {
    const raKey = normalizarRaKey(nt?.ra || nt?.alunoRa || nt?.aluno_ra);
    if (!raKey) continue;
    const acc = mapaAlunos.get(raKey);
    if (!acc) continue;

    const dataIso = parseDataIso(nt?.data || nt?.criadoEm);
    const ehAnterior = ehRegistroHistoricoAnterior(nt, dataIso, anoAtual);
    if (ehAnterior) {
      const anoReg = resolverAnoHistoricoDoRegistro(nt, dataIso, anoAtual);
      acc.anterior.notificacoesTutor++;
      garantirAnoHist(acc, anoReg).notificacoesTutor++;
    } else {
      acc.atual.notificacoesTutor++;
    }
  }

  // 6. Consolidar métricas, séries anuais e score explicável de risco de escalada (suporta início de ano letivo ex: 2027!)
  const comparativoAnualBase = {
    atual: { faltasEfetivas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrenciasDisciplinares: 0, ocorrenciasGraves: 0, buscaAtiva: 0 },
    anterior: { faltasEfetivas: 0, atrasos: 0, saidasAntecipadas: 0, ocorrenciasDisciplinares: 0, ocorrenciasGraves: 0, buscaAtiva: 0 }
  };

  const agregadoPorAnoMap = new Map<number, ResumoAnualAgregado>();
  const garantirAgregadoAno = (ano: number): ResumoAnualAgregado => {
    let cur = agregadoPorAnoMap.get(ano);
    if (!cur) {
      cur = {
        ano,
        ehAtual: ano === anoAtual,
        faltasEfetivas: 0,
        atrasos: 0,
        saidasAntecipadas: 0,
        ocorrenciasDisciplinares: 0,
        ocorrenciasGraves: 0,
        buscaAtiva: 0,
        notificacoesTutor: 0
      };
      agregadoPorAnoMap.set(ano, cur);
    }
    return cur;
  };
  garantirAgregadoAno(anoAtual);

  const anosHistoricoGlobalSet = new Set<number>();
  const estudantes: EstudanteRadarComportamental[] = [];
  let totalComHistoricoAnterior = 0;

  for (const acc of mapaAlunos.values()) {
    acc.atual.faltasEfetivas = Math.max(acc.atual.faltasEfetivas, acc.datasFaltaAtual.size);
    acc.atual.atrasos = Math.max(acc.atual.atrasos, acc.datasAtrasoAtual.size);
    acc.atual.saidasAntecipadas = Math.max(acc.atual.saidasAntecipadas, acc.datasSaidaAtual.size);

    if (acc.datasChamadaAtual.size > 0) {
      const datasDesc = Array.from(acc.datasChamadaAtual.keys()).sort((a, b) => b.localeCompare(a));
      let consec = 0;
      for (const dt of datasDesc) {
        const st = acc.datasChamadaAtual.get(dt);
        if (st === 'falta') consec++;
        else if (st === 'licenca') continue;
        else break;
      }
      if (consec > acc.atual.faltasConsecutivas) {
        acc.atual.faltasConsecutivas = consec;
      }

      if (acc.atual.frequenciaPercentual === null) {
        const totalDiasValidos = Array.from(acc.datasChamadaAtual.values()).filter((s) => s !== 'licenca' && s !== 'outro').length;
        if (totalDiasValidos >= 3) {
          const presencas = totalDiasValidos - acc.datasFaltaAtual.size;
          acc.atual.frequenciaPercentual = Math.max(0, Math.min(100, Math.round((presencas / totalDiasValidos) * 1000) / 10));
        }
      }
    }

    const historicoPorAno = Array.from(acc.historicoPorAnoMap.values())
      .filter(
        (h) =>
          h.faltasEfetivas > 0 ||
          h.atrasos > 0 ||
          h.saidasAntecipadas > 0 ||
          h.ocorrenciasDisciplinares > 0 ||
          h.buscaAtiva > 0 ||
          h.notificacoesTutor > 0 ||
          h.frequenciaPercentual !== null ||
          Boolean(h.resultadoConselho)
      )
      .sort((a, b) => a.ano - b.ano);

    const anosHistorico = historicoPorAno.map((h) => h.ano);
    anosHistorico.forEach((a) => anosHistoricoGlobalSet.add(a));

    const temHistoricoAnterior = historicoPorAno.length > 0;
    if (temHistoricoAnterior) totalComHistoricoAnterior++;

    // Acumular comparativos por ano
    const aggAtual = garantirAgregadoAno(anoAtual);
    aggAtual.faltasEfetivas += acc.atual.faltasEfetivas;
    aggAtual.atrasos += acc.atual.atrasos;
    aggAtual.saidasAntecipadas += acc.atual.saidasAntecipadas;
    aggAtual.ocorrenciasDisciplinares += acc.atual.ocorrenciasDisciplinares;
    aggAtual.ocorrenciasGraves += acc.atual.ocorrenciasGravesConviva;
    aggAtual.buscaAtiva += acc.atual.buscaAtiva;
    aggAtual.notificacoesTutor += acc.atual.notificacoesTutor;

    for (const h of historicoPorAno) {
      const aggH = garantirAgregadoAno(h.ano);
      aggH.faltasEfetivas += h.faltasEfetivas;
      aggH.atrasos += h.atrasos;
      aggH.saidasAntecipadas += h.saidasAntecipadas;
      aggH.ocorrenciasDisciplinares += h.ocorrenciasDisciplinares;
      aggH.ocorrenciasGraves += h.ocorrenciasGravesConviva;
      aggH.buscaAtiva += h.buscaAtiva;
      aggH.notificacoesTutor += h.notificacoesTutor;
    }

    comparativoAnualBase.atual.faltasEfetivas += acc.atual.faltasEfetivas;
    comparativoAnualBase.atual.atrasos += acc.atual.atrasos;
    comparativoAnualBase.atual.saidasAntecipadas += acc.atual.saidasAntecipadas;
    comparativoAnualBase.atual.ocorrenciasDisciplinares += acc.atual.ocorrenciasDisciplinares;
    comparativoAnualBase.atual.ocorrenciasGraves += acc.atual.ocorrenciasGravesConviva;
    comparativoAnualBase.atual.buscaAtiva += acc.atual.buscaAtiva;

    comparativoAnualBase.anterior.faltasEfetivas += acc.anterior.faltasEfetivas;
    comparativoAnualBase.anterior.atrasos += acc.anterior.atrasos;
    comparativoAnualBase.anterior.saidasAntecipadas += acc.anterior.saidasAntecipadas;
    comparativoAnualBase.anterior.ocorrenciasDisciplinares += acc.anterior.ocorrenciasDisciplinares;
    comparativoAnualBase.anterior.ocorrenciasGraves += acc.anterior.ocorrenciasGravesConviva;
    comparativoAnualBase.anterior.buscaAtiva += acc.anterior.buscaAtiva;

    // --- Cálculo transparente de score de risco de escalada (0 a 100) ---
    let ptsFrequencia = 0;
    if (acc.atual.faltasConsecutivas >= 5) ptsFrequencia += 16;
    else if (acc.atual.faltasConsecutivas >= 3) ptsFrequencia += 11;
    else if (acc.atual.faltasConsecutivas >= 2) ptsFrequencia += 5;

    if (acc.atual.frequenciaPercentual !== null) {
      if (acc.atual.frequenciaPercentual < 75) ptsFrequencia += 14;
      else if (acc.atual.frequenciaPercentual < 85) ptsFrequencia += 8;
      else if (acc.atual.frequenciaPercentual < 90) ptsFrequencia += 4;
    }
    ptsFrequencia += Math.min(10, acc.atual.faltasEfetivas * 1.2);
    ptsFrequencia = Math.min(28, Math.round(ptsFrequencia));

    let ptsPontualidade = 0;
    ptsPontualidade += Math.min(10, acc.atual.atrasos * 2);
    ptsPontualidade += Math.min(8, acc.atual.saidasAntecipadas * 2.5);
    ptsPontualidade = Math.min(16, Math.round(ptsPontualidade));

    let ptsDisciplinar = 0;
    ptsDisciplinar += Math.min(18, acc.atual.ocorrenciasGravesConviva * 9);
    ptsDisciplinar += Math.min(14, Math.max(0, acc.atual.ocorrenciasDisciplinares - acc.atual.ocorrenciasGravesConviva) * 4);
    ptsDisciplinar += Math.min(6, acc.atual.buscaAtiva * 3 + acc.atual.notificacoesTutor * 1.5);
    ptsDisciplinar = Math.min(30, Math.round(ptsDisciplinar));

    // Aceleração recente (últimos 30 dias vs janela anterior)
    let ptsAceleracao = 0;
    const acelerando =
      acc.atual.eventosUltimos30Dias >= 3 &&
      acc.atual.eventosUltimos30Dias > acc.atual.eventos30a60Dias;
    if (acelerando) {
      ptsAceleracao = Math.min(14, 5 + (acc.atual.eventosUltimos30Dias - acc.atual.eventos30a60Dias) * 2);
    } else if (acc.atual.eventosUltimos30Dias >= 4) {
      ptsAceleracao = 7;
    }
    if (acc.atual.notasVermelhas >= 4) {
      ptsAceleracao = Math.min(14, ptsAceleracao + 4);
    }

    // Pontuação de risco histórico acumulado de TODOS os anos anteriores (funciona mesmo no Dia 1 de 2027!)
    const anosComAlertaHistorico = historicoPorAno.filter(
      (h) =>
        h.ocorrenciasDisciplinares >= 2 ||
        h.ocorrenciasGravesConviva >= 1 ||
        h.buscaAtiva >= 1 ||
        h.faltasEfetivas >= 8 ||
        h.atrasos >= 5 ||
        h.saidasAntecipadas >= 3 ||
        (h.frequenciaPercentual !== null && h.frequenciaPercentual < 82) ||
        /retid|conselho|progress|evas|critico/i.test(h.resultadoConselho)
    ).length;

    const teveProblemaAnterior = anosComAlertaHistorico > 0;
    const temProblemaAtual =
      acc.atual.faltasEfetivas >= 3 ||
      acc.atual.faltasConsecutivas >= 2 ||
      acc.atual.atrasos >= 3 ||
      acc.atual.saidasAntecipadas >= 2 ||
      acc.atual.ocorrenciasDisciplinares >= 1 ||
      acc.atual.buscaAtiva >= 1 ||
      (acc.atual.frequenciaPercentual !== null && acc.atual.frequenciaPercentual < 85);

    let ptsHistorico = 0;
    if (temHistoricoAnterior) {
      ptsHistorico += Math.min(16, acc.anterior.ocorrenciasGravesConviva * 8);
      ptsHistorico += Math.min(
        12,
        Math.max(0, acc.anterior.ocorrenciasDisciplinares - acc.anterior.ocorrenciasGravesConviva) * 2.5
      );
      if (acc.anterior.frequenciaPercentual !== null) {
        if (acc.anterior.frequenciaPercentual < 75) ptsHistorico += 12;
        else if (acc.anterior.frequenciaPercentual < 82) ptsHistorico += 7;
        else if (acc.anterior.frequenciaPercentual < 88) ptsHistorico += 3;
      }
      ptsHistorico += Math.min(10, acc.anterior.faltasEfetivas * 0.7);
      ptsHistorico += Math.min(8, acc.anterior.atrasos * 1.1 + acc.anterior.saidasAntecipadas * 1.5);
      ptsHistorico += Math.min(10, acc.anterior.buscaAtiva * 5 + acc.anterior.notificacoesTutor * 2);
      if (/retid|conselho|progress|evas/i.test(acc.resultadoConselhoAnterior)) {
        ptsHistorico += 8;
      }
      // Bônus por cronicidade multi-anual (alertas em 2 ou mais anos anteriores)
      if (anosComAlertaHistorico >= 2) {
        ptsHistorico += 10;
      }
      // Se já está repetindo no ano atual, aplica peso de reincidência ativa
      if (teveProblemaAnterior && temProblemaAtual) {
        ptsHistorico += 10;
      }
      // Teto histórico: até 52 pontos sozinho (garante visibilidade ALTO/CRÍTICO no início de 2027 para casos graves arquivados)
      ptsHistorico = Math.min(temProblemaAtual ? 40 : 58, Math.round(ptsHistorico));
    }

    const scoreRisco = Math.min(100, ptsFrequencia + ptsPontualidade + ptsDisciplinar + ptsAceleracao + ptsHistorico);

    const nivelRisco: EstudanteRadarComportamental['nivelRisco'] =
      scoreRisco >= 62 ? 'CRÍTICO' : scoreRisco >= 38 ? 'ALTO' : scoreRisco >= 18 ? 'MODERADO' : 'OBSERVAÇÃO';

    let tendencia: EstudanteRadarComportamental['tendencia'] = 'ESTAVEL_OBSERVACAO';
    if (acelerando && scoreRisco >= 32) {
      tendencia = 'ESCALADA_ACELERADA';
    } else if (teveProblemaAnterior && temProblemaAtual) {
      tendencia = 'REINCIDENCIA_HISTORICA';
    } else if (teveProblemaAnterior && !temProblemaAtual && scoreRisco >= 18) {
      tendencia = 'RISCO_HERDADO_HISTORICO';
    } else if (temProblemaAtual && scoreRisco >= 20) {
      tendencia = 'SINAL_PRECOCE';
    }

    // Dia da semana mais crítico do aluno
    let diaMaisCritico: string | null = null;
    let maxDiaEventos = 0;
    for (const d of DIAS_SEMANA_UTEIS) {
      const soma = (acc.faltasDiaSemana[d] || 0) + (acc.atrasosDiaSemana[d] || 0);
      if (soma >= 3 && soma > maxDiaEventos) {
        maxDiaEventos = soma;
        diaMaisCritico = d;
      }
    }

    const sinaisDetectados: string[] = [];
    const categoriasDominantes: string[] = [];

    if (acc.atual.ocorrenciasGravesConviva > 0) {
      sinaisDetectados.push(`${acc.atual.ocorrenciasGravesConviva} ocorrência(s) grave(s)/Conviva SP em ${anoAtual}`);
      categoriasDominantes.push('Disciplinar/Conviva');
    } else if (acc.atual.ocorrenciasDisciplinares >= 2) {
      sinaisDetectados.push(`${acc.atual.ocorrenciasDisciplinares} ocorrências disciplinares em ${anoAtual}`);
      categoriasDominantes.push('Disciplinar/Conviva');
    }

    if (acc.atual.faltasConsecutivas >= 3) {
      sinaisDetectados.push(`${acc.atual.faltasConsecutivas} faltas consecutivas sem atestado`);
      categoriasDominantes.push('Frequência');
    } else if (acc.atual.frequenciaPercentual !== null && acc.atual.frequenciaPercentual < 80) {
      sinaisDetectados.push(`Frequência crítica em ${anoAtual} (${acc.atual.frequenciaPercentual.toFixed(1)}%)`);
      categoriasDominantes.push('Frequência');
    } else if (acc.atual.faltasEfetivas >= 5) {
      sinaisDetectados.push(`${acc.atual.faltasEfetivas} faltas efetivas em ${anoAtual}`);
      categoriasDominantes.push('Frequência');
    }

    if (acc.atual.atrasos >= 3 || acc.atual.saidasAntecipadas >= 2) {
      const partes: string[] = [];
      if (acc.atual.atrasos > 0) partes.push(`${acc.atual.atrasos} atrasos`);
      if (acc.atual.saidasAntecipadas > 0) partes.push(`${acc.atual.saidasAntecipadas} saídas antecipadas`);
      sinaisDetectados.push(`${partes.join(' + ')} (${anoAtual})`);
      categoriasDominantes.push('Pontualidade/Saídas');
    }

    if (teveProblemaAnterior) {
      const detalhesAnt: string[] = [];
      if (acc.anterior.ocorrenciasGravesConviva > 0) detalhesAnt.push(`${acc.anterior.ocorrenciasGravesConviva} graves`);
      else if (acc.anterior.ocorrenciasDisciplinares > 0) detalhesAnt.push(`${acc.anterior.ocorrenciasDisciplinares} oc.`);
      if (acc.anterior.frequenciaPercentual !== null && acc.anterior.frequenciaPercentual < 85) {
        detalhesAnt.push(`freq. ${acc.anterior.frequenciaPercentual.toFixed(0)}%`);
      } else if (acc.anterior.faltasEfetivas >= 8) {
        detalhesAnt.push(`${acc.anterior.faltasEfetivas} faltas`);
      }
      if (acc.anterior.atrasos >= 4) detalhesAnt.push(`${acc.anterior.atrasos} atrasos`);
      if (acc.anterior.buscaAtiva > 0) detalhesAnt.push(`${acc.anterior.buscaAtiva} busca ativa`);
      if (acc.resultadoConselhoAnterior && /retid|conselho|progress/i.test(acc.resultadoConselhoAnterior)) {
        detalhesAnt.push(acc.resultadoConselhoAnterior);
      }
      const anosTxt = anosHistorico.length > 0 ? anosHistorico.join('/') : String(anoAnterior);
      const prefixo = temProblemaAtual ? `Reincidente (${anosTxt})` : `Histórico de atenção (${anosTxt})`;
      sinaisDetectados.push(`${prefixo}${detalhesAnt.length ? `: ${detalhesAnt.slice(0, 3).join(', ')}` : ''}`);
      categoriasDominantes.push('Histórico Anterior');
    }

    if (acelerando) {
      sinaisDetectados.push(`Aceleração nos últimos 30 dias (${acc.atual.eventosUltimos30Dias} eventos)`);
    }

    if (diaMaisCritico) {
      sinaisDetectados.push(`Concentração às ${diaMaisCritico} (${maxDiaEventos}x)`);
    }

    if (acc.atual.notasVermelhas >= 4) {
      sinaisDetectados.push(`${acc.atual.notasVermelhas} notas vermelhas (risco de desengajamento)`);
    }

    estudantes.push({
      ra: acc.ra,
      nome: acc.nome,
      turma: acc.turma,
      segmento: acc.segmento,
      tutor: acc.tutor,
      status: acc.status,
      aee: acc.aee,
      scoreRisco,
      nivelRisco,
      tendencia,
      temHistoricoAnterior,
      anosHistorico,
      historicoPorAno,
      resultadoConselhoAnterior: acc.resultadoConselhoAnterior,
      parecerConselhoAnterior: acc.parecerConselhoAnterior,
      atual: acc.atual,
      anterior: acc.anterior,
      diasSemanaCriticos: {
        faltas: acc.faltasDiaSemana,
        atrasos: acc.atrasosDiaSemana,
        diaMaisCritico
      },
      sinaisDetectados,
      categoriasDominantes: Array.from(new Set(categoriasDominantes))
    });
  }

  estudantes.sort((a, b) => {
    if (b.scoreRisco !== a.scoreRisco) return b.scoreRisco - a.scoreRisco;
    if (b.atual.ocorrenciasGravesConviva + b.anterior.ocorrenciasGravesConviva !== a.atual.ocorrenciasGravesConviva + a.anterior.ocorrenciasGravesConviva) {
      return (
        b.atual.ocorrenciasGravesConviva +
        b.anterior.ocorrenciasGravesConviva -
        (a.atual.ocorrenciasGravesConviva + a.anterior.ocorrenciasGravesConviva)
      );
    }
    return b.atual.eventosUltimos30Dias - a.atual.eventosUltimos30Dias;
  });

  const focoNorm = normalizarTexto(filtros?.foco || 'todos');
  const estudantesFiltradosFoco = estudantes.filter((e) => {
    if (!focoNorm || focoNorm === 'todos') return true;
    if (focoNorm === 'escalada') return e.tendencia === 'ESCALADA_ACELERADA' || e.nivelRisco === 'CRÍTICO';
    if (focoNorm === 'reincidencia') {
      return (
        e.tendencia === 'REINCIDENCIA_HISTORICA' ||
        e.tendencia === 'RISCO_HERDADO_HISTORICO' ||
        (e.temHistoricoAnterior && e.scoreRisco >= 18)
      );
    }
    if (focoNorm === 'frequencia_atrasos') {
      return (
        e.atual.faltasEfetivas >= 3 ||
        e.atual.faltasConsecutivas >= 2 ||
        e.atual.atrasos >= 3 ||
        e.atual.saidasAntecipadas >= 2 ||
        (e.atual.frequenciaPercentual !== null && e.atual.frequenciaPercentual < 85) ||
        e.anterior.faltasEfetivas >= 8 ||
        e.anterior.atrasos >= 5 ||
        (e.anterior.frequenciaPercentual !== null && e.anterior.frequenciaPercentual < 82)
      );
    }
    if (focoNorm === 'disciplinar') {
      return e.atual.ocorrenciasDisciplinares >= 1 || e.anterior.ocorrenciasDisciplinares >= 1;
    }
    return true;
  });

  const resumoGeral = {
    criticos: estudantes.filter((e) => e.nivelRisco === 'CRÍTICO').length,
    altos: estudantes.filter((e) => e.nivelRisco === 'ALTO').length,
    moderados: estudantes.filter((e) => e.nivelRisco === 'MODERADO').length,
    reincidentesHistorico: estudantes.filter((e) => e.tendencia === 'REINCIDENCIA_HISTORICA').length,
    riscoHerdadoHistorico: estudantes.filter((e) => e.tendencia === 'RISCO_HERDADO_HISTORICO').length,
    escaladaRecente30d: estudantes.filter((e) => e.tendencia === 'ESCALADA_ACELERADA').length,
    sinaisMultiplos: estudantes.filter((e) => e.categoriasDominantes.length >= 2).length
  };

  // Se o ano atual ainda não tiver registros de dia da semana (ex.: início de 2027), utiliza o padrão histórico acumulado
  const totalEventosSemanaAtual = DIAS_SEMANA_UTEIS.reduce(
    (acc, d) =>
      acc +
      (diaSemanaAtual[d]?.faltas || 0) +
      (diaSemanaAtual[d]?.atrasos || 0) +
      (diaSemanaAtual[d]?.saidasAntecipadas || 0) +
      (diaSemanaAtual[d]?.ocorrencias || 0),
    0
  );
  const fonteDiaSemana = totalEventosSemanaAtual > 0 ? diaSemanaAtual : diaSemanaHistorico;

  const padroesDiaSemana = DIAS_SEMANA_UTEIS.map((dia) => ({
    dia,
    faltas: fonteDiaSemana[dia]?.faltas || 0,
    atrasos: fonteDiaSemana[dia]?.atrasos || 0,
    saidasAntecipadas: fonteDiaSemana[dia]?.saidasAntecipadas || 0,
    ocorrencias: fonteDiaSemana[dia]?.ocorrencias || 0
  }));

  const anosHistoricoDetectados = Array.from(anosHistoricoGlobalSet).sort((a, b) => a - b);
  const porAno = Array.from(agregadoPorAnoMap.values()).sort((a, b) => a.ano - b.ano);

  return {
    anoAtual,
    anoAnterior,
    anosHistoricoDetectados,
    geradoEm: new Date().toISOString(),
    totalAnalisados: estudantes.length,
    totalComHistoricoAnterior,
    resumoGeral,
    comparativoAnual: {
      ...comparativoAnualBase,
      porAno
    },
    padroesDiaSemana,
    estudantesRisco: estudantesFiltradosFoco.slice(0, 120)
  };
}

const RADAR_AI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    resumoExecutivo: {
      type: 'string',
      description: 'Síntese executiva clara e direta (3 a 5 frases) do panorama comportamental atual da escola/recorte, destacando os principais vetores de escalada e a trajetória ao longo de todos os anos anteriores arquivados.'
    },
    insightsHistoricoAnoAnterior: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          titulo: { type: 'string' },
          achado: { type: 'string' },
          impacto: { type: 'string' }
        },
        required: ['titulo', 'achado', 'impacto']
      }
    },
    padroesComportamentais: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          titulo: { type: 'string' },
          categoria: {
            type: 'string',
            enum: ['Faltas & Evasão', 'Atrasos & Saídas', 'Disciplinar & Conviva', 'Reincidência Histórica', 'Multifatorial']
          },
          severidade: { type: 'string', enum: ['CRÍTICA', 'ALTA', 'MODERADA'] },
          evidenciaQuantitativa: { type: 'string' },
          turmasOuDiasAfetados: { type: 'string' },
          explicacao: { type: 'string' },
          acaoColetiva: { type: 'string' }
        },
        required: ['titulo', 'categoria', 'severidade', 'evidenciaQuantitativa', 'turmasOuDiasAfetados', 'explicacao', 'acaoColetiva']
      }
    },
    estudantesMaiorRiscoEscalada: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ra: { type: 'string' },
          nome: { type: 'string' },
          turma: { type: 'string' },
          nivelRisco: { type: 'string', enum: ['CRÍTICO', 'ALTO', 'MODERADO'] },
          tendencia: { type: 'string' },
          comparativoHistorico: { type: 'string' },
          padraoIdentificado: { type: 'string' },
          hipoteseEscalada: { type: 'string' },
          intervencaoPrioritaria: { type: 'string' },
          responsavelSugerido: { type: 'string' },
          prazoSugerido: { type: 'string' }
        },
        required: [
          'ra',
          'nome',
          'turma',
          'nivelRisco',
          'tendencia',
          'comparativoHistorico',
          'padraoIdentificado',
          'hipoteseEscalada',
          'intervencaoPrioritaria',
          'responsavelSugerido',
          'prazoSugerido'
        ]
      }
    },
    planoAcaoPreventivo: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          prioridade: { type: 'string', enum: ['IMEDIATA', 'CURTO PRAZO', 'PREVENTIVA'] },
          frente: { type: 'string' },
          acao: { type: 'string' },
          publicoAlvo: { type: 'string' },
          indicadorAcompanhamento: { type: 'string' }
        },
        required: ['prioridade', 'frente', 'acao', 'publicoAlvo', 'indicadorAcompanhamento']
      }
    }
  },
  required: [
    'resumoExecutivo',
    'insightsHistoricoAnoAnterior',
    'padroesComportamentais',
    'estudantesMaiorRiscoEscalada',
    'planoAcaoPreventivo'
  ]
};

function extrairTextoInteraction(interaction: any): string {
  if (!interaction) return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.outputs)) {
    const textos = interaction.outputs
      .filter((out: any) => out && out.type === 'text' && typeof out.text === 'string')
      .map((out: any) => out.text);
    if (textos.length > 0) return textos.join('\n').trim();
  }
  if (typeof interaction.text === 'string') return interaction.text.trim();
  return '';
}

export function registerRadarComportamentalRoutes(
  app: express.Express,
  deps: RegisterRadarComportamentalDeps
) {
  async function validarPermissaoRadar(req: express.Request, res: express.Response) {
    const authUser = await deps.resolveRealAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sessão expirada ou não autenticada.' });
      return null;
    }
    const roleNorm = deps.normalizarRoleBackend(
      authUser.realRole || authUser.role || authUser.cargo || authUser.nivelAcesso
    );
    if (!ROLES_RADAR_PERMITIDOS.has(roleNorm)) {
      res.status(403).json({
        error: 'Acesso restrito à Gestão Escolar, CGPG, PAAC, GOE ou Supervisão de Ensino.'
      });
      return null;
    }
    return { authUser, roleNorm };
  }

  // 1. Base determinística longitudinal (Ano Atual + TODOS os anos anteriores arquivados)
  app.get('/api/bi/radar-comportamental-base', async (req, res) => {
    try {
      const acesso = await validarPermissaoRadar(req, res);
      if (!acesso) return;

      const base = await coletarBaseRadarComportamental({
        segmento: String(req.query.segmento || 'TODOS'),
        turma: String(req.query.turma || 'TODAS'),
        tutor: String(req.query.tutor || 'TODOS'),
        statusAluno: String(req.query.statusAluno || 'ATIVOS'),
        busca: String(req.query.busca || ''),
        foco: String(req.query.foco || 'todos'),
        alunoRa: String(req.query.alunoRa || '')
      });

      return res.json(base);
    } catch (err: any) {
      console.error('[Radar Comportamental Base] Erro:', err?.message || err);
      return res.status(500).json({
        error: 'Falha ao consolidar dados comportamentais e histórico anual.'
      });
    }
  });

  // 2. Diagnóstico preditivo e identificação de padrões com Inteligência Artificial (Gemini Interactions API)
  app.post('/api/ai/radar-comportamental-analise', async (req, res) => {
    try {
      const acesso = await validarPermissaoRadar(req, res);
      if (!acesso) return;

      const apiKey = String(
        process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.API_KEY || ''
      ).trim();
      if (!apiKey) {
        return res.status(503).json({
          error: 'Chave GEMINI_API_KEY não configurada no servidor. Configure a variável de ambiente para habilitar a análise de IA.'
        });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const segmento = String(body.segmento || 'TODOS');
      const turma = String(body.turma || 'TODAS');
      const tutor = String(body.tutor || 'TODOS');
      const statusAluno = String(body.statusAluno || 'ATIVOS');
      const foco = String(body.foco || 'todos');
      const alunoRa = String(body.alunoRa || '').trim();

      const base = await coletarBaseRadarComportamental({
        segmento,
        turma,
        tutor,
        statusAluno,
        foco,
        alunoRa
      });

      if (base.totalAnalisados === 0) {
        return res.status(400).json({
          error: 'Nenhum estudante encontrado para os filtros selecionados.'
        });
      }

      const candidatos = alunoRa
        ? base.estudantesRisco.slice(0, 1)
        : base.estudantesRisco.filter((e) => e.scoreRisco >= 12 || e.temHistoricoAnterior).slice(0, 22);

      const dossiesCompactos = (candidatos.length > 0 ? candidatos : base.estudantesRisco.slice(0, 12)).map((e) => ({
        ra: e.ra,
        nome: e.nome,
        turma: e.turma,
        tutor: e.tutor,
        aee: e.aee,
        scoreRisco: e.scoreRisco,
        nivelRisco: e.nivelRisco,
        tendencia: e.tendencia,
        sinaisDetectados: e.sinaisDetectados,
        anoAtual: {
          ano: base.anoAtual,
          freqPct: e.atual.frequenciaPercentual,
          faltasEfetivas: e.atual.faltasEfetivas,
          faltasConsecutivas: e.atual.faltasConsecutivas,
          atestadosIsentos: e.atual.licencasAtestados,
          atrasos: e.atual.atrasos,
          saidasAntecipadas: e.atual.saidasAntecipadas,
          ocDisciplinares: e.atual.ocorrenciasDisciplinares,
          ocGravesConviva: e.atual.ocorrenciasGravesConviva,
          buscaAtiva: e.atual.buscaAtiva,
          notificacoesTutor: e.atual.notificacoesTutor,
          notasVermelhas: e.atual.notasVermelhas,
          eventosUltimos30d: e.atual.eventosUltimos30Dias,
          eventos30a60d: e.atual.eventos30a60Dias,
          diaSemanaMaisCritico: e.diasSemanaCriticos.diaMaisCritico,
          exemplosOcorrencias: e.atual.exemplosOcorrencias
        },
        historicoTodosAnosAnteriores: e.temHistoricoAnterior
          ? {
              anosDetectados: e.anosHistorico,
              seriePorAno: e.historicoPorAno,
              totaisAcumulados: {
                menorFreqPct: e.anterior.frequenciaPercentual,
                faltasEfetivas: e.anterior.faltasEfetivas,
                atrasos: e.anterior.atrasos,
                saidasAntecipadas: e.anterior.saidasAntecipadas,
                ocDisciplinares: e.anterior.ocorrenciasDisciplinares,
                ocGravesConviva: e.anterior.ocorrenciasGravesConviva,
                buscaAtiva: e.anterior.buscaAtiva,
                notificacoesTutor: e.anterior.notificacoesTutor
              },
              exemplosOcorrenciasArquivadas: e.anterior.exemplosOcorrencias
            }
          : null
      }));

      const resumoPorTurmaMap = new Map<
        string,
        { turma: string; alunos: number; criticosAltos: number; faltas: number; atrasos: number; saidas: number; ocDisc: number; ocGraves: number; reincidentesOuHerdados: number }
      >();
      for (const e of base.estudantesRisco) {
        const cur = resumoPorTurmaMap.get(e.turma) || {
          turma: e.turma,
          alunos: 0,
          criticosAltos: 0,
          faltas: 0,
          atrasos: 0,
          saidas: 0,
          ocDisc: 0,
          ocGraves: 0,
          reincidentesOuHerdados: 0
        };
        cur.alunos++;
        if (e.nivelRisco === 'CRÍTICO' || e.nivelRisco === 'ALTO') cur.criticosAltos++;
        cur.faltas += e.atual.faltasEfetivas;
        cur.atrasos += e.atual.atrasos;
        cur.saidas += e.atual.saidasAntecipadas;
        cur.ocDisc += e.atual.ocorrenciasDisciplinares;
        cur.ocGraves += e.atual.ocorrenciasGravesConviva;
        if (e.tendencia === 'REINCIDENCIA_HISTORICA' || e.tendencia === 'RISCO_HERDADO_HISTORICO') {
          cur.reincidentesOuHerdados++;
        }
        resumoPorTurmaMap.set(e.turma, cur);
      }
      const topTurmas = Array.from(resumoPorTurmaMap.values())
        .sort((a, b) => b.criticosAltos + b.ocGraves * 2 - (a.criticosAltos + a.ocGraves * 2))
        .slice(0, 10);

      const anosHistLabel =
        base.anosHistoricoDetectados.length > 0
          ? base.anosHistoricoDetectados.join(', ')
          : String(base.anoAnterior);

      const contextoPayload = {
        escola: 'EE Prof. Clóvis de Lucca (Programa Ensino Integral - PEI / SEDUC-SP)',
        anoAtual: base.anoAtual,
        anosHistoricoAnteriores: base.anosHistoricoDetectados,
        escopoFiltros: { segmento, turma, tutor, foco, alunoRa: alunoRa || null },
        totalEstudantesAnalisados: base.totalAnalisados,
        totalComHistoricoAnterior: base.totalComHistoricoAnterior,
        resumoGeral: base.resumoGeral,
        evolucaoAnualCompleta: base.comparativoAnual.porAno,
        padroesDiaSemana: base.padroesDiaSemana,
        concentracaoPorTurma: topTurmas,
        estudantesPrioritariosComHistoricoMultiAnual: dossiesCompactos
      };

      const systemInstruction = `Você é um analista sênior de inteligência educacional, prevenção de evasão e Conviva SP atuando para a equipe gestora da EE Prof. Clóvis de Lucca (escola estadual paulista PEI).

Sua missão é identificar PADRÕES COMPORTAMENTAIS ocultos ou recorrentes e apontar os ESTUDANTES COM MAIOR RISCO DE ESCALAR PROBLEMAS (evasão, conflitos disciplinares graves, desengajamento crônico ou agravamento Conviva SP), cruzando o ano letivo vigente (${base.anoAtual}) com TODOS os anos anteriores arquivados (${anosHistLabel}):
1. Faltas efetivas e faltas consecutivas (ATENÇÃO: atestados/licenças médicas são isentos e NÃO constituem infração comportamental).
2. Atrasos recorrentes e saídas antecipadas frequentes (frequentemente antecedem evasão ou conflitos em sala).
3. Ocorrências disciplinares, conflitos, protocolos Conviva SP, notificações à tutoria e casos de Busca Ativa.
4. Aceleração recente (últimos 30 dias vs. período anterior) e concentração em dias específicos da semana.
5. HISTÓRICO MULTI-ANUAL (${anosHistLabel}): reincidência ao longo dos anos, risco herdado na transição para ${base.anoAtual} (mesmo quando ${base.anoAtual} está no início e ainda tem poucos lançamentos!), queda de frequência entre anos, histórico de Busca Ativa e pareceres/resultados do Conselho Final.

REGRAS ESTRITAS:
- Use EXCLUSIVAMENTE os dados reais fornecidos no JSON. Nunca invente RAs, nomes, turmas, números ou ocorrências.
- Em "estudantesMaiorRiscoEscalada", inclua ${alunoRa ? 'o estudante solicitado com análise aprofundada' : 'entre 5 e 10 estudantes prioritários (ou todos os disponíveis se houver menos de 5)'} usando exatamente o RA, nome e turma fornecidos.
- Adote linguagem ética, protetiva, pedagógica e técnica (sem rótulos estigmatizantes; foque em fatores de risco, padrões observáveis e intervenções preventivas acionáveis envolvendo Tutoria PEI, CGPG, Vice-Direção, Busca Ativa e Família).
- Retorne exclusivamente JSON válido conforme o schema solicitado, em Português do Brasil.`;

      const promptUsuario = alunoRa
        ? `Realize uma análise preditiva aprofundada deste estudante específico, cruzando o ano vigente (${base.anoAtual}) com todo o seu histórico arquivado (${anosHistLabel}) para identificar gatilhos de escalada e um plano de proteção imediato:\n\n${JSON.stringify(contextoPayload)}`
        : `Analise os dados consolidados abaixo (ano vigente ${base.anoAtual} cruzado com todos os anos arquivados: ${anosHistLabel}) para identificar os principais padrões comportamentais da escola/recorte e ranquear os estudantes com maior risco de escalada de problemas:\n\n${JSON.stringify(contextoPayload)}`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const candidatosRadar: Array<{ model: string; thinkingLevel: 'minimal' | 'low' }> = [
        { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
        { model: 'gemini-helium', thinkingLevel: 'low' }
      ];

      let rawText = '';
      let modeloUsado = candidatosRadar[0].model;
      let ultimoErro: any = null;

      for (const cand of candidatosRadar) {
        try {
          const interaction = await (ai as any).interactions.create({
            model: cand.model,
            store: false,
            system_instruction: systemInstruction,
            input: promptUsuario,
            generation_config: {
              thinking_level: cand.thinkingLevel
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: RADAR_AI_RESPONSE_SCHEMA
            }
          });
          const candidateText = extrairTextoInteraction(interaction);
          if (candidateText) {
            rawText = candidateText;
            modeloUsado = cand.model;
            break;
          }
        } catch (mErr: any) {
          ultimoErro = mErr;
          console.warn(`[Radar Comportamental IA] Modelo ${cand.model} falhou:`, mErr?.message || mErr);
        }
      }

      if (!rawText) {
        if (ultimoErro) throw ultimoErro;
        return res.status(502).json({
          error: 'O modelo de IA retornou uma resposta vazia. Tente novamente em instantes.'
        });
      }

      let analiseIA: any = null;
      try {
        const limpo = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        analiseIA = JSON.parse(limpo);
      } catch (parseErr: any) {
        console.error('[Radar Comportamental IA] Falha ao fazer parse do JSON:', parseErr?.message, rawText.slice(0, 300));
        return res.status(502).json({
          error: 'Não foi possível interpretar o diagnóstico retornado pela IA. Tente executar a análise novamente.'
        });
      }

      const mapaVerificado = new Map(base.estudantesRisco.map((e) => [normalizarRaKey(e.ra), e]));
      if (Array.isArray(analiseIA?.estudantesMaiorRiscoEscalada)) {
        analiseIA.estudantesMaiorRiscoEscalada = analiseIA.estudantesMaiorRiscoEscalada.map((item: any) => {
          const match = mapaVerificado.get(normalizarRaKey(item?.ra));
          return {
            ...item,
            ra: match ? match.ra : String(item?.ra || ''),
            nome: match ? match.nome : String(item?.nome || ''),
            turma: match ? match.turma : String(item?.turma || ''),
            scoreRiscoVerificado: match ? match.scoreRisco : null,
            tutor: match ? match.tutor : ''
          };
        });
      }

      return res.json({
        geradoEm: new Date().toISOString(),
        modelo: modeloUsado,
        escopo: { segmento, turma, tutor, foco, alunoRa: alunoRa || null },
        anoAtual: base.anoAtual,
        anoAnterior: base.anoAnterior,
        anosHistoricoDetectados: base.anosHistoricoDetectados,
        baseResumo: {
          totalAnalisados: base.totalAnalisados,
          totalComHistoricoAnterior: base.totalComHistoricoAnterior,
          resumoGeral: base.resumoGeral
        },
        analiseIA
      });
    } catch (err: any) {
      console.error('[Radar Comportamental IA] Erro na chamada Gemini:', err?.message || err);
      const msg = String(err?.message || '');
      const status = msg.includes('429') || msg.toLowerCase().includes('quota') ? 429 : 502;
      return res.status(status).json({
        error:
          status === 429
            ? 'Limite temporário de requisições da IA atingido. Aguarde alguns segundos e tente novamente.'
            : `Falha ao executar análise de IA: ${msg || 'erro inesperado no serviço Gemini.'}`
      });
    }
  });
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileDown,
  FileText,
  GraduationCap,
  HeartHandshake,
  Loader2,
  PenTool,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import {
  AcolhimentoDocumento,
  AcompanhamentoClinicoItem,
  AlunoAeeResumo,
  BimestreAee,
  BIMESTRES_AEE,
  CABECALHO_PADRAO_CLOVIS,
  ESTUDO_CASO_ELEGIBILIDADE,
  ESTUDO_CASO_NIVEIS_ALFABETIZACAO,
  ESTUDO_CASO_NIVEIS_APOIO,
  EstudoDeCasoAeeDocumento,
  formatarBimestreLabel,
  PAEE_ATIVIDADES_PROFISSIONAL_APOIO,
  PAEE_NIVEIS_APOIO,
  PAEE_OPCOES_ELEGIBILIDADE,
  PAEE_SERVICOS_APOIO,
  PaeeDocumento,
  ParticipantesAeeContexto,
  PEI_PERGUNTAS,
  PeiAeeDocumento,
  ProfessorAssinaturaPaee,
  RELATORIO_BIMESTRAL_PERGUNTAS,
  RelatorioBimestralAeeDocumento
} from '../modules/aeeTypes';
import {
  exportarAcolhimentoPDF,
  exportarEstudoDeCasoPDF,
  exportarPaeePDF,
  exportarPeiPDF,
  exportarRelatorioBimestralPDF
} from '../utils/paeePdfExport';
import {
  migrarEstudoCasoParaPaee,
  migrarPaeeParaEstudoCaso,
  migrarPaeeParaPei,
  migrarParaAcolhimento,
  migrarParaRelatorioBimestral,
  ModoMigracaoAee
} from '../utils/aeeMigration';
import { normalizarCargo, obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { getAuthHeaders } from '../lib/auth';

type AbaDocumentoAee = 'estudo_caso' | 'paee' | 'acolhimento' | 'pei' | 'relatorio_bimestral';

function extrairChaveTurmaClient(raw: string): string {
  const norm = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\b(TURMA|ENSINO|MEDIO|FUNDAMENTAL|PEI|INTEGRAL|MANHA|TARDE|NOITE|REGULAR|EM|EF)\b/g, ' ')
    .replace(/[^0-9A-Z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return '';
  const m = norm.match(/\b(\d)\s*(?:O|A)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/);
  if (m) return `${m[1]}${m[2]}`;
  const m2 = norm.match(/\b(\d)([A-Z])\b/);
  if (m2) return `${m2[1]}${m2[2]}`;
  return '';
}

function inferirAnoEscolaridade(turma: string, segmento?: string): string {
  const t = String(turma || '').trim();
  if (!t) return '';
  const m = t.match(/(\d+)\s*[º°ª]?\s*(?:ANO|S[ÉE]RIE)?/i);
  if (!m) return t;
  const num = parseInt(m[1], 10);
  const segUpper = String(segmento || '').toUpperCase();
  if (num >= 6 && num <= 9) {
    return `${num}º Ano do Ensino Fundamental`;
  }
  if (num >= 1 && num <= 3) {
    if (segUpper.includes('FUND')) return `${num}º Ano do Ensino Fundamental`;
    return `${num}ª Série do Ensino Médio`;
  }
  return `${num}º Ano`;
}

function normalizarSexoInicial(raw?: string): '' | 'Feminino' | 'Masculino' {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  if (s === 'F' || s.startsWith('FEM')) return 'Feminino';
  if (s === 'M' || s.startsWith('MASC')) return 'Masculino';
  return '';
}

function normalizarDataInput(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function obterHojeIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function calcularIdadeStr(dataNascIso?: string): string {
  const s = normalizarDataInput(dataNascIso);
  if (!s) return '';
  const [y, m, d] = s.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return '';
  const hoje = new Date();
  let idade = hoje.getFullYear() - y;
  const mesAtual = hoje.getMonth() + 1;
  if (mesAtual < m || (mesAtual === m && hoje.getDate() < d)) {
    idade -= 1;
  }
  if (idade < 0 || idade > 100) return '';
  return `${idade} anos`;
}

function normalizarNomeComp(txt?: string): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function buscarProfessoresDaTurma(
  turmaRaw: string,
  turmaChaveBackend: string | undefined,
  participantes: ParticipantesAeeContexto
): ProfessorAssinaturaPaee[] {
  const chave = turmaChaveBackend || extrairChaveTurmaClient(turmaRaw);
  if (!chave) return [];
  const lista = participantes.professoresPorTurma[chave] || [];
  return lista.map((p) => ({
    nome: p.nome,
    disciplina: p.disciplina || ''
  }));
}

function obterBimestreAnterior(bim: BimestreAee): BimestreAee | null {
  if (bim === '2B') return '1B';
  if (bim === '3B') return '2B';
  if (bim === '4B') return '3B';
  return null;
}

function sincronizarResumoDossieLocal(raAluno: string, documentosAeeResumo: any) {
  if (typeof window === 'undefined' || !raAluno || !documentosAeeResumo) return;
  const lista = (window as any).allStudentsData;
  if (!Array.isArray(lista)) return;
  const raDigits = String(raAluno).replace(/\D/g, '');
  for (const s of lista) {
    if (!s) continue;
    const sRa = String(s.ra || s.id || '').trim();
    if (sRa === raAluno || (raDigits && sRa.replace(/\D/g, '') === raDigits)) {
      s.documentosAee = documentosAeeResumo;
    }
  }
}

function criarPaeeInicial(
  aluno: AlunoAeeResumo,
  bimestre: BimestreAee,
  participantes: ParticipantesAeeContexto,
  usuarioAtual: { nome?: string; roleNorm?: string }
): PaeeDocumento {
  const diretorPadrao = participantes.diretores[0]?.nome || '';
  const cgpgPadrao = participantes.cgpgs[0]?.nome || participantes.vices[0]?.nome || '';
  const profAeePadrao =
    usuarioAtual.roleNorm === 'PROF_AEE' && usuarioAtual.nome
      ? usuarioAtual.nome
      : participantes.profsAee[0]?.nome || '';

  const profsDaTurma = buscarProfessoresDaTurma(aluno.turma, aluno.turmaChave, participantes);

  return {
    chaveDocumento: `PAEE_${bimestre}_${aluno.ra}`,
    tipoDocumento: 'PAEE',
    bimestre,
    raAluno: aluno.ra,
    cabecalho: { ...CABECALHO_PADRAO_CLOVIS },
    nomeCompleto: aluno.nome,
    dataNascimento: normalizarDataInput(aluno.dataNascimento),
    sexo: normalizarSexoInicial(aluno.sexo),
    escola: CABECALHO_PADRAO_CLOVIS.escola,
    turno: aluno.turno || 'Integral (PEI 9h)',
    turma: aluno.turma || '',
    anoEscolaridade: inferirAnoEscolaridade(aluno.turma, aluno.segmento),
    elegibilidade: [],
    nivelApoio: '',
    observacoesNivelApoio: aluno.infoAEE || '',
    estudoDeCasoRelato: '',
    servicosApoio: [],
    atividadesProfissionalApoio: [],
    motivosIndicacaoApoio: '',
    habilidadesDesenvolvidasAee: '',
    estrategiasAee: '',
    planejamentoBimestral: {
      b1: '',
      b2: '',
      b3: '',
      b4: ''
    },
    orientacoesProfessorRegente: '',
    orientacoesEnsinoColaborativo: '',
    orientacoesEquipeGestoraOutros: '',
    materiaisRecursosAcessibilidade: '',
    materiaisPddePaulista: '',
    medidasSuperacaoBarreiras: '',
    assinaturas: {
      diretor: diretorPadrao,
      coordenadorGestaoPedagogica: cgpgPadrao,
      professorEspecializado: profAeePadrao,
      professorEnsinoColaborativo: '',
      professoresRegentes: profsDaTurma,
      responsavelLegal: aluno.responsavel || '',
      dataDocumento: obterHojeIso()
    }
  };
}

function criarAcolhimentoInicial(
  aluno: AlunoAeeResumo,
  bimestre: BimestreAee,
  participantes: ParticipantesAeeContexto,
  usuarioAtual: { nome?: string; roleNorm?: string }
): AcolhimentoDocumento {
  const diretorPadrao = participantes.diretores[0]?.nome || '';
  const cgpgPadrao = participantes.cgpgs[0]?.nome || participantes.vices[0]?.nome || '';
  const profAeePadrao =
    usuarioAtual.roleNorm === 'PROF_AEE' && usuarioAtual.nome
      ? usuarioAtual.nome
      : participantes.profsAee[0]?.nome || '';

  const profsDaTurma = buscarProfessoresDaTurma(aluno.turma, aluno.turmaChave, participantes);

  return {
    chaveDocumento: `ACOLHIMENTO_${bimestre}_${aluno.ra}`,
    tipoDocumento: 'ACOLHIMENTO',
    bimestre,
    raAluno: aluno.ra,
    cabecalho: { ...CABECALHO_PADRAO_CLOVIS },
    escola: CABECALHO_PADRAO_CLOVIS.escola,
    nomeAluno: aluno.nome,
    serieAno: aluno.turma || inferirAnoEscolaridade(aluno.turma, aluno.segmento),
    dataAcolhimentoInicial: bimestre === '1B' ? obterHojeIso() : '',
    dataRetornoBimestral: bimestre === '1B' ? '' : obterHojeIso(),
    eixos: {
      relatorioEstudoCasoApresentado: true,
      relatorioEstudoCasoTexto: '',
      apoiosRecursosApresentados: true,
      apoiosRecursosTexto: '',
      objetivosMetasPaeeApresentados: true,
      objetivosMetasPaeeTexto: '',
      frequenciaOrganizacaoExplicada: true,
      frequenciaOrganizacaoTexto: '',
      orientacoesFamiliaCasa: ''
    },
    assinaturas: {
      diretor: diretorPadrao,
      coordenadorGestaoPedagogica: cgpgPadrao,
      professorEspecializado: profAeePadrao,
      professoresRegentes: profsDaTurma,
      responsavelLegal: aluno.responsavel || '',
      dataDocumento: obterHojeIso()
    }
  };
}

function criarRelatorioBimestralInicial(
  aluno: AlunoAeeResumo,
  bimestre: BimestreAee,
  participantes: ParticipantesAeeContexto,
  usuarioAtual: { nome?: string; roleNorm?: string }
): RelatorioBimestralAeeDocumento {
  const diretorPadrao = participantes.diretores[0]?.nome || '';
  const cgpgPadrao = participantes.cgpgs[0]?.nome || participantes.vices[0]?.nome || '';
  const profAeePadrao =
    usuarioAtual.roleNorm === 'PROF_AEE' && usuarioAtual.nome
      ? usuarioAtual.nome
      : participantes.profsAee[0]?.nome || '';

  const profsDaTurma = buscarProfessoresDaTurma(aluno.turma, aluno.turmaChave, participantes);
  const hoje = obterHojeIso();

  return {
    chaveDocumento: `RELATORIO_BIMESTRAL_${bimestre}_${aluno.ra}`,
    tipoDocumento: 'RELATORIO_BIMESTRAL',
    bimestre,
    raAluno: aluno.ra,
    cabecalho: { ...CABECALHO_PADRAO_CLOVIS },
    escola: CABECALHO_PADRAO_CLOVIS.escola,
    nomeAluno: aluno.nome,
    serieAno: aluno.turma || inferirAnoEscolaridade(aluno.turma, aluno.segmento),
    dataRelatorio: hoje,
    respostas: {
      q1ObjetivosAprendizagem: '',
      q2MetodologiasRecursos: '',
      q3ProgressosIdentificados: '',
      q4DesafiosEnfrentados: '',
      q5IntervencoesAdaptacoes: ''
    },
    assinaturas: {
      diretor: diretorPadrao,
      coordenadorGestaoPedagogica: cgpgPadrao,
      professorEspecializado: profAeePadrao,
      professoresRegentes: profsDaTurma,
      responsavelLegal: aluno.responsavel || '',
      dataDocumento: hoje
    }
  };
}

function criarEstudoDeCasoInicial(
  aluno: AlunoAeeResumo,
  participantes: ParticipantesAeeContexto,
  usuarioAtual: { nome?: string; roleNorm?: string }
): EstudoDeCasoAeeDocumento {
  const diretorPadrao = participantes.diretores[0]?.nome || '';
  const cgpgPadrao = participantes.cgpgs[0]?.nome || participantes.vices[0]?.nome || '';
  const profAeePadrao =
    usuarioAtual.roleNorm === 'PROF_AEE' && usuarioAtual.nome
      ? usuarioAtual.nome
      : participantes.profsAee[0]?.nome || '';
  const dataNascIso = normalizarDataInput(aluno.dataNascimento);

  return {
    chaveDocumento: `ESTUDO_CASO_${aluno.ra}`,
    tipoDocumento: 'ESTUDO_DE_CASO',
    raAluno: aluno.ra,
    cabecalho: { ...CABECALHO_PADRAO_CLOVIS },
    nomeEstudante: aluno.nome,
    dataNascimento: dataNascIso,
    idade: calcularIdadeStr(dataNascIso),
    escola: CABECALHO_PADRAO_CLOVIS.escola,
    anoSerie: aluno.turma || inferirAnoEscolaridade(aluno.turma, aluno.segmento),
    turno: aluno.turno || 'Integral (PEI 9h)',
    enderecoResidencial: aluno.endereco || '',
    responsaveis: aluno.responsavel || '',
    telefone: aluno.telefone || '',
    contatoEmergencia: '',
    elegibilidade: [],
    elegibilidadeOutros: '',
    nivelApoio: '',
    informacoesSobreEstudante: '',
    informacoesSobreEscola: '',
    informacoesSobreFamilia: '',
    acompanhamentosClinicos: [],
    autorizaContatoProfissionais: '',
    especificarAutorizacaoContato: '',
    justificativaNaoContato: '',
    emailContatoProfissionais: '',
    proficienciaLeituraEscritaNivel: [],
    proficienciaLeituraEscritaRelato: '',
    operacoesMatematicasEComportamentos: '',
    hiperfocoEComunicacao: '',
    desenvolvimentoMotor: '',
    recursosAcessibilidade: '',
    assinaturas: {
      diretor: diretorPadrao,
      coordenadorGestaoPedagogica: cgpgPadrao,
      professorEspecializado: profAeePadrao,
      dataDocumento: obterHojeIso()
    }
  };
}

function criarPeiInicial(
  aluno: AlunoAeeResumo,
  bimestre: BimestreAee,
  participantes: ParticipantesAeeContexto,
  usuarioAtual: { nome?: string; email?: string; roleNorm?: string }
): PeiAeeDocumento {
  const diretorPadrao = participantes.diretores[0]?.nome || '';
  const cgpgPadrao = participantes.cgpgs[0]?.nome || participantes.vices[0]?.nome || '';
  const profAeePadrao =
    usuarioAtual.roleNorm === 'PROF_AEE' && usuarioAtual.nome
      ? usuarioAtual.nome
      : participantes.profsAee[0]?.nome || '';

  const profsDaTurma = buscarProfessoresDaTurma(aluno.turma, aluno.turmaChave, participantes);
  const userNorm = normalizarNomeComp(usuarioAtual.nome);
  const matchTurma = userNorm
    ? profsDaTurma.find(
        (p) =>
          normalizarNomeComp(p.nome) === userNorm ||
          normalizarNomeComp(p.nome).startsWith(userNorm.split(' ')[0] + ' ')
      )
    : undefined;
  const matchGeral = userNorm
    ? participantes.todosProfessores.find((p) => normalizarNomeComp(p.nome) === userNorm)
    : undefined;

  const isDocenteRegente = ['PROFESSOR', 'PROF_RECOMPOSICAO', 'PAAC', 'PROFESSOR_PAAC'].includes(
    usuarioAtual.roleNorm || ''
  );
  const profRegentePadrao = isDocenteRegente
    ? matchTurma?.nome || usuarioAtual.nome || ''
    : matchTurma?.nome || '';
  const componentePadrao = matchTurma?.disciplina || (isDocenteRegente ? matchGeral?.disciplina || '' : '');

  return {
    chaveDocumento: '',
    tipoDocumento: 'PEI',
    bimestre,
    raAluno: aluno.ra,
    cabecalho: { ...CABECALHO_PADRAO_CLOVIS },
    nomeEstudante: aluno.nome,
    turma: aluno.turma || '',
    professorRegente: profRegentePadrao,
    professorEspecializado: profAeePadrao,
    componenteCurricular: componentePadrao,
    respostas: {
      q1ConteudosHabilidades: '',
      q2EstrategiasRecursos: '',
      q3InstrumentosAcompanhamento: '',
      q4AtividadesComplementares: ''
    },
    assinaturas: {
      diretor: diretorPadrao,
      coordenadorGestaoPedagogica: cgpgPadrao,
      professorEspecializado: profAeePadrao,
      professorEnsinoColaborativo: '',
      professorRegente: profRegentePadrao,
      dataDocumento: obterHojeIso()
    },
    createdByEmail: usuarioAtual.email || ''
  };
}

function isEquipeAeePerfil(roleNorm: string): boolean {
  return (
    roleNorm === 'DIRETOR' ||
    roleNorm === 'SENIOR_GOE' ||
    roleNorm === 'GOE' ||
    roleNorm.includes('GOE') ||
    roleNorm === 'VICE_DIRETOR' ||
    roleNorm.includes('VICE') ||
    roleNorm === 'CGPG' ||
    roleNorm === 'CGPCG' ||
    roleNorm === 'PROF_AEE' ||
    roleNorm === 'SUPERVISOR_ENSINO'
  );
}

export default function ModuloAEE() {
  const lerUsuarioAtual = useCallback(() => {
    try {
      const u = obterUsuarioAtivoCompleto() as any;
      const roleWindow =
        typeof window !== 'undefined' && typeof (window as any).obterRoleAtual === 'function'
          ? String((window as any).obterRoleAtual() || '').trim()
          : typeof window !== 'undefined' && (window as any).userRole
            ? String((window as any).userRole).trim()
            : '';
      // Prioriza o perfil efetivo ativo (incluindo o simulador de cargo do Diretor) antes do cargo salvo no login
      const roleNorm = normalizarCargo(roleWindow || u?.roleNorm || u?.cargo || u?.nivelAcesso || '');
      return {
        nome: String(u?.nome || '').trim(),
        email: String(u?.email || '').trim().toLowerCase(),
        roleNorm
      };
    } catch {
      return { nome: '', email: '', roleNorm: '' };
    }
  }, []);

  const [usuarioAtual, setUsuarioAtual] = useState(lerUsuarioAtual);

  const isEquipeAeePerfilAtual = isEquipeAeePerfil(usuarioAtual.roleNorm);
  const [acessoCompletoServidor, setAcessoCompletoServidor] = useState<boolean>(isEquipeAeePerfilAtual);
  // Exige TANTO permissão real do servidor QUANTO perfil efetivo (respeitando simulação do Diretor)
  const acessoCompletoAee = acessoCompletoServidor && isEquipeAeePerfilAtual;
  const [abaDocumento, setAbaDocumento] = useState<AbaDocumentoAee>('estudo_caso');
  // Módulo AEE agora é dedicado exclusivamente aos 4 documentos da equipe AEE (PEI foi movido para Documentos)
  const abaEfetiva: AbaDocumentoAee = (abaDocumento === 'pei' ? 'estudo_caso' : abaDocumento) as AbaDocumentoAee;
  const [bimestre, setBimestre] = useState<BimestreAee>('1B');
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erroCarga, setErroCarga] = useState<string>('');

  const [alunosAEE, setAlunosAEE] = useState<AlunoAeeResumo[]>([]);
  const [todosAlunosAtivos, setTodosAlunosAtivos] = useState<AlunoAeeResumo[]>([]);
  const [participantes, setParticipantes] = useState<ParticipantesAeeContexto>({
    diretores: [],
    vices: [],
    cgpgs: [],
    profsAee: [],
    todosProfessores: [],
    professoresPorTurma: {}
  });
  const [documentosEstudoCaso, setDocumentosEstudoCaso] = useState<EstudoDeCasoAeeDocumento[]>([]);
  const [documentosPaee, setDocumentosPaee] = useState<PaeeDocumento[]>([]);
  const [documentosAcolhimento, setDocumentosAcolhimento] = useState<AcolhimentoDocumento[]>([]);
  const [documentosRelatorioBimestral, setDocumentosRelatorioBimestral] = useState<
    RelatorioBimestralAeeDocumento[]
  >([]);
  const [documentosPei, setDocumentosPei] = useState<PeiAeeDocumento[]>([]);

  const [apenasAee, setApenasAee] = useState<boolean>(true);
  const [buscaAluno, setBuscaAluno] = useState<string>('');
  const [alunoSelecionado, setAlunoSelecionado] = useState<AlunoAeeResumo | null>(null);

  const [formEstudoCaso, setFormEstudoCaso] = useState<EstudoDeCasoAeeDocumento | null>(null);
  const [formPaee, setFormPaee] = useState<PaeeDocumento | null>(null);
  const [formAcolhimento, setFormAcolhimento] = useState<AcolhimentoDocumento | null>(null);
  const [formRelatorioBimestral, setFormRelatorioBimestral] =
    useState<RelatorioBimestralAeeDocumento | null>(null);
  const [formPei, setFormPei] = useState<PeiAeeDocumento | null>(null);

  const [temAlteracoes, setTemAlteracoes] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [exportandoPdf, setExportandoPdf] = useState<boolean>(false);
  const [excluindo, setExcluindo] = useState<boolean>(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState<boolean>(false);
  const [editarCabecalho, setEditarCabecalho] = useState<boolean>(false);
  const [painelMigracaoAberto, setPainelMigracaoAberto] = useState<boolean>(false);
  const [modoMigracao, setModoMigracao] = useState<ModoMigracaoAee>('preencher_vazios');

  const [profParaAdicionar, setProfParaAdicionar] = useState<string>('');
  const [nomeProfManual, setNomeProfManual] = useState<string>('');
  const [discProfManual, setDiscProfManual] = useState<string>('');

  const notificar = (msg: string, tipo: 'success' | 'warning' | 'error' | 'info' = 'info') => {
    if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
      (window as any).showToast(msg, tipo, 3600);
    }
  };

  const carregarContexto = useCallback(async () => {
    setCarregando(true);
    setErroCarga('');
    try {
      const resp = await fetch('/api/aee/contexto', {
        method: 'GET',
        headers: getAuthHeaders()
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || `Falha ao carregar dados do módulo AEE (${resp.status}).`);
      }

      const fullServerAccess = Boolean(data.acessoCompletoAee);
      setAcessoCompletoServidor(fullServerAccess);
      const perfilAtualAgora = lerUsuarioAtual();
      setUsuarioAtual(perfilAtualAgora);
      if (!fullServerAccess || !isEquipeAeePerfil(perfilAtualAgora.roleNorm)) {
        setApenasAee(true);
        setPainelMigracaoAberto(false);
      }

      setAlunosAEE(Array.isArray(data.alunosAEE) ? data.alunosAEE : []);
      setTodosAlunosAtivos(Array.isArray(data.todosAlunosAtivos) ? data.todosAlunosAtivos : []);
      setParticipantes({
        diretores: Array.isArray(data.participantes?.diretores) ? data.participantes.diretores : [],
        vices: Array.isArray(data.participantes?.vices) ? data.participantes.vices : [],
        cgpgs: Array.isArray(data.participantes?.cgpgs) ? data.participantes.cgpgs : [],
        profsAee: Array.isArray(data.participantes?.profsAee) ? data.participantes.profsAee : [],
        todosProfessores: Array.isArray(data.participantes?.todosProfessores) ? data.participantes.todosProfessores : [],
        professoresPorTurma: data.participantes?.professoresPorTurma || {}
      });
      setDocumentosEstudoCaso(Array.isArray(data.documentosEstudoCaso) ? data.documentosEstudoCaso : []);
      setDocumentosPaee(Array.isArray(data.documentosPaee) ? data.documentosPaee : []);
      setDocumentosAcolhimento(Array.isArray(data.documentosAcolhimento) ? data.documentosAcolhimento : []);
      setDocumentosRelatorioBimestral(
        Array.isArray(data.documentosRelatorioBimestral) ? data.documentosRelatorioBimestral : []
      );
      setDocumentosPei(Array.isArray(data.documentosPei) ? data.documentosPei : []);
    } catch (err: any) {
      setErroCarga(err?.message || 'Não foi possível carregar o módulo AEE.');
    } finally {
      setCarregando(false);
    }
  }, [lerUsuarioAtual]);

  useEffect(() => {
    carregarContexto();
  }, [carregarContexto]);

  useEffect(() => {
    const onRoleUpdate = () => {
      const novoUser = lerUsuarioAtual();
      setUsuarioAtual((prev) =>
        prev.nome === novoUser.nome &&
        prev.email === novoUser.email &&
        prev.roleNorm === novoUser.roleNorm
          ? prev
          : novoUser
      );
    };
    window.addEventListener('taborrolechange', onRoleUpdate);
    window.addEventListener('clovis_role_changed', onRoleUpdate);
    window.addEventListener('storage', onRoleUpdate);
    const simDesktop = document.getElementById('simulador-cargo');
    const simMobile = document.getElementById('mobile-simulador-cargo');
    simDesktop?.addEventListener('change', onRoleUpdate);
    simMobile?.addEventListener('change', onRoleUpdate);
    return () => {
      window.removeEventListener('taborrolechange', onRoleUpdate);
      window.removeEventListener('clovis_role_changed', onRoleUpdate);
      window.removeEventListener('storage', onRoleUpdate);
      simDesktop?.removeEventListener('change', onRoleUpdate);
      simMobile?.removeEventListener('change', onRoleUpdate);
    };
  }, [lerUsuarioAtual]);

  // Caso o perfil simulado/atual não seja da equipe AEE, limpa os formulários especialistas
  useEffect(() => {
    if (!acessoCompletoAee) {
      setApenasAee(true);
      setPainelMigracaoAberto(false);
      setConfirmarExclusao(false);
      setFormEstudoCaso(null);
      setFormPaee(null);
      setFormAcolhimento(null);
      setFormRelatorioBimestral(null);
    }
  }, [acessoCompletoAee]);

  const buscarEstudoCasoSalvo = useCallback(
    (ra: string): EstudoDeCasoAeeDocumento | undefined => {
      const chave = `ESTUDO_CASO_${ra}`;
      return (
        documentosEstudoCaso.find((d) => d.chaveDocumento === chave) ||
        documentosEstudoCaso.find((d) => d.raAluno === ra)
      );
    },
    [documentosEstudoCaso]
  );

  // Buscas por (bimestre, ra) — compatível com chaves novas e eventuais chaves legadas
  const buscarPaeeSalvo = useCallback(
    (bim: BimestreAee, ra: string): PaeeDocumento | undefined => {
      const chaveNova = `PAEE_${bim}_${ra}`;
      return (
        documentosPaee.find((d) => d.chaveDocumento === chaveNova) ||
        documentosPaee.find((d) => d.raAluno === ra && (d.bimestre || '1B') === bim)
      );
    },
    [documentosPaee]
  );

  const buscarAcolhimentoSalvo = useCallback(
    (bim: BimestreAee, ra: string): AcolhimentoDocumento | undefined => {
      const chave = `ACOLHIMENTO_${bim}_${ra}`;
      return (
        documentosAcolhimento.find((d) => d.chaveDocumento === chave) ||
        documentosAcolhimento.find((d) => d.raAluno === ra && (d.bimestre || '1B') === bim)
      );
    },
    [documentosAcolhimento]
  );

  const buscarRelatorioBimestralSalvo = useCallback(
    (bim: BimestreAee, ra: string): RelatorioBimestralAeeDocumento | undefined => {
      const chave = `RELATORIO_BIMESTRAL_${bim}_${ra}`;
      return (
        documentosRelatorioBimestral.find((d) => d.chaveDocumento === chave) ||
        documentosRelatorioBimestral.find((d) => d.raAluno === ra && (d.bimestre || '1B') === bim)
      );
    },
    [documentosRelatorioBimestral]
  );

  const buscarPeisSalvos = useCallback(
    (bim: BimestreAee, ra: string): PeiAeeDocumento[] => {
      return documentosPei.filter((d) => d.raAluno === ra && (d.bimestre || '1B') === bim);
    },
    [documentosPei]
  );

  const ehAutorDoPei = useCallback(
    (peiDoc?: PeiAeeDocumento | null): boolean => {
      if (!peiDoc || !peiDoc.chaveDocumento) return true;
      if (acessoCompletoAee) return true;
      const sameEmail =
        Boolean(peiDoc.createdByEmail && usuarioAtual.email) &&
        String(peiDoc.createdByEmail).toLowerCase() === usuarioAtual.email;
      const sameName =
        Boolean(peiDoc.professorRegente && usuarioAtual.nome) &&
        normalizarNomeComp(peiDoc.professorRegente) === normalizarNomeComp(usuarioAtual.nome);
      return sameEmail || sameName;
    },
    [acessoCompletoAee, usuarioAtual]
  );

  const carregarFormulariosDoAluno = useCallback(
    (aluno: AlunoAeeResumo, bimTarget: BimestreAee, peiChaveEspecifica?: string) => {
      setAlunoSelecionado(aluno);
      setConfirmarExclusao(false);

      if (acessoCompletoAee) {
        // 1. Estudo de Caso (Anual)
        const estudoBase = criarEstudoDeCasoInicial(aluno, participantes, usuarioAtual);
        const estudoEx = buscarEstudoCasoSalvo(aluno.ra);
        if (estudoEx) {
          setFormEstudoCaso({
            ...estudoBase,
            ...estudoEx,
            cabecalho: {
              ...CABECALHO_PADRAO_CLOVIS,
              ...(estudoEx.cabecalho || {})
            },
            acompanhamentosClinicos: Array.isArray(estudoEx.acompanhamentosClinicos)
              ? estudoEx.acompanhamentosClinicos
              : [],
            elegibilidade: Array.isArray(estudoEx.elegibilidade) ? estudoEx.elegibilidade : [],
            proficienciaLeituraEscritaNivel: Array.isArray(estudoEx.proficienciaLeituraEscritaNivel)
              ? estudoEx.proficienciaLeituraEscritaNivel
              : [],
            assinaturas: {
              ...estudoBase.assinaturas,
              ...(estudoEx.assinaturas || {})
            }
          });
        } else {
          setFormEstudoCaso(estudoBase);
        }

        // 2. PAEE
        const paeeBase = criarPaeeInicial(aluno, bimTarget, participantes, usuarioAtual);
        const paeeEx = buscarPaeeSalvo(bimTarget, aluno.ra);
        if (paeeEx) {
          const profsSalvos = Array.isArray(paeeEx.assinaturas?.professoresRegentes)
            ? paeeEx.assinaturas.professoresRegentes
            : [];
          setFormPaee({
            ...paeeBase,
            ...paeeEx,
            bimestre: bimTarget,
            cabecalho: {
              ...CABECALHO_PADRAO_CLOVIS,
              ...(paeeEx.cabecalho || {})
            },
            planejamentoBimestral: {
              b1: paeeEx.planejamentoBimestral?.b1 || '',
              b2: paeeEx.planejamentoBimestral?.b2 || '',
              b3: paeeEx.planejamentoBimestral?.b3 || '',
              b4: paeeEx.planejamentoBimestral?.b4 || ''
            },
            assinaturas: {
              ...paeeBase.assinaturas,
              ...(paeeEx.assinaturas || {}),
              professoresRegentes: profsSalvos.length > 0 ? profsSalvos : paeeBase.assinaturas.professoresRegentes
            }
          });
        } else {
          setFormPaee(paeeBase);
        }

        // 3. Relatório de Acolhimento
        const acolhBase = criarAcolhimentoInicial(aluno, bimTarget, participantes, usuarioAtual);
        const acolhEx = buscarAcolhimentoSalvo(bimTarget, aluno.ra);
        if (acolhEx) {
          const profsSalvos = Array.isArray(acolhEx.assinaturas?.professoresRegentes)
            ? acolhEx.assinaturas.professoresRegentes
            : [];
          setFormAcolhimento({
            ...acolhBase,
            ...acolhEx,
            bimestre: bimTarget,
            cabecalho: {
              ...CABECALHO_PADRAO_CLOVIS,
              ...(acolhEx.cabecalho || {})
            },
            eixos: {
              ...acolhBase.eixos,
              ...(acolhEx.eixos || {})
            },
            assinaturas: {
              ...acolhBase.assinaturas,
              ...(acolhEx.assinaturas || {}),
              professoresRegentes: profsSalvos.length > 0 ? profsSalvos : acolhBase.assinaturas.professoresRegentes
            }
          });
        } else {
          setFormAcolhimento(acolhBase);
        }

        // 5. Relatório Bimestral
        const relBase = criarRelatorioBimestralInicial(aluno, bimTarget, participantes, usuarioAtual);
        const relEx = buscarRelatorioBimestralSalvo(bimTarget, aluno.ra);
        if (relEx) {
          const profsSalvos = Array.isArray(relEx.assinaturas?.professoresRegentes)
            ? relEx.assinaturas.professoresRegentes
            : [];
          setFormRelatorioBimestral({
            ...relBase,
            ...relEx,
            bimestre: bimTarget,
            cabecalho: {
              ...CABECALHO_PADRAO_CLOVIS,
              ...(relEx.cabecalho || {})
            },
            respostas: {
              ...relBase.respostas,
              ...(relEx.respostas || {})
            },
            assinaturas: {
              ...relBase.assinaturas,
              ...(relEx.assinaturas || {}),
              professoresRegentes: profsSalvos.length > 0 ? profsSalvos : relBase.assinaturas.professoresRegentes
            }
          });
        } else {
          setFormRelatorioBimestral(relBase);
        }
      } else {
        setFormEstudoCaso(null);
        setFormPaee(null);
        setFormAcolhimento(null);
        setFormRelatorioBimestral(null);
      }
      setPainelMigracaoAberto(false);

      // 4. PEI (Professor Regente · Bimestral)
      const peiBase = criarPeiInicial(aluno, bimTarget, participantes, usuarioAtual);
      const peisAlunoBim = buscarPeisSalvos(bimTarget, aluno.ra);
      let peiEscolhido: PeiAeeDocumento | undefined;
      if (peiChaveEspecifica) {
        peiEscolhido = peisAlunoBim.find((p) => p.chaveDocumento === peiChaveEspecifica);
      } else if (!acessoCompletoAee) {
        peiEscolhido = peisAlunoBim.find((p) => ehAutorDoPei(p));
      } else {
        peiEscolhido = peisAlunoBim[0];
      }

      if (peiEscolhido) {
        setFormPei({
          ...peiBase,
          ...peiEscolhido,
          bimestre: bimTarget,
          cabecalho: {
            ...CABECALHO_PADRAO_CLOVIS,
            ...(peiEscolhido.cabecalho || {})
          },
          respostas: {
            ...peiBase.respostas,
            ...(peiEscolhido.respostas || {})
          },
          assinaturas: {
            ...peiBase.assinaturas,
            ...(peiEscolhido.assinaturas || {})
          }
        });
      } else {
        setFormPei(peiBase);
      }

      setTemAlteracoes(false);
    },
    [
      acessoCompletoAee,
      buscarEstudoCasoSalvo,
      buscarPaeeSalvo,
      buscarAcolhimentoSalvo,
      buscarRelatorioBimestralSalvo,
      buscarPeisSalvos,
      ehAutorDoPei,
      participantes,
      usuarioAtual
    ]
  );

  // Ao sair da simulação de professor e voltar para perfil com acesso completo, recarrega os formulários do estudante selecionado
  useEffect(() => {
    if (acessoCompletoAee && alunoSelecionado && !formEstudoCaso && !formPaee) {
      carregarFormulariosDoAluno(alunoSelecionado, bimestre);
    }
  }, [acessoCompletoAee, alunoSelecionado, bimestre, formEstudoCaso, formPaee, carregarFormulariosDoAluno]);

  const handleTrocarBimestre = (novoBim: BimestreAee) => {
    setBimestre(novoBim);
    if (alunoSelecionado) {
      carregarFormulariosDoAluno(alunoSelecionado, novoBim);
    }
  };

  const listaAlunosFiltrada = useMemo(() => {
    const base = apenasAee || !acessoCompletoAee ? alunosAEE : todosAlunosAtivos;
    const q = buscaAluno
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return base;
    return base.filter((a) => {
      const alvo = `${a.nome} ${a.turma} ${a.ra}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return alvo.includes(q);
    });
  }, [apenasAee, acessoCompletoAee, alunosAEE, todosAlunosAtivos, buscaAluno]);

  const totalPaeesNoBimestre = useMemo(
    () => documentosPaee.filter((d) => (d.bimestre || '1B') === bimestre).length,
    [documentosPaee, bimestre]
  );

  const totalAcolhimentosNoBimestre = useMemo(
    () => documentosAcolhimento.filter((d) => (d.bimestre || '1B') === bimestre).length,
    [documentosAcolhimento, bimestre]
  );

  const totalRelatoriosBimestraisNoBimestre = useMemo(
    () => documentosRelatorioBimestral.filter((d) => (d.bimestre || '1B') === bimestre).length,
    [documentosRelatorioBimestral, bimestre]
  );

  const totalPeisNoBimestre = useMemo(
    () => documentosPei.filter((d) => (d.bimestre || '1B') === bimestre).length,
    [documentosPei, bimestre]
  );

  const peisDoAlunoNoBimestre = useMemo(
    () => (alunoSelecionado ? buscarPeisSalvos(bimestre, alunoSelecionado.ra) : []),
    [alunoSelecionado, bimestre, buscarPeisSalvos]
  );

  const existeEstudoCasoSalvo = Boolean(alunoSelecionado && buscarEstudoCasoSalvo(alunoSelecionado.ra));
  const existePaeeSalvo = Boolean(alunoSelecionado && buscarPaeeSalvo(bimestre, alunoSelecionado.ra));
  const existeAcolhimentoSalvo = Boolean(
    alunoSelecionado && buscarAcolhimentoSalvo(bimestre, alunoSelecionado.ra)
  );
  const existeRelatorioBimestralSalvo = Boolean(
    alunoSelecionado && buscarRelatorioBimestralSalvo(bimestre, alunoSelecionado.ra)
  );
  const existePeiSalvoAtual = Boolean(
    formPei?.chaveDocumento && documentosPei.some((d) => d.chaveDocumento === formPei.chaveDocumento)
  );
  const podeEditarPeiAtual = useMemo(() => ehAutorDoPei(formPei), [ehAutorDoPei, formPei]);

  const bimAnterior = obterBimestreAnterior(bimestre);
  const paeeBimestreAnterior = useMemo(
    () => (alunoSelecionado && bimAnterior ? buscarPaeeSalvo(bimAnterior, alunoSelecionado.ra) : undefined),
    [alunoSelecionado, bimAnterior, buscarPaeeSalvo]
  );
  const acolhimentoBimestreAnterior = useMemo(
    () =>
      alunoSelecionado && bimAnterior ? buscarAcolhimentoSalvo(bimAnterior, alunoSelecionado.ra) : undefined,
    [alunoSelecionado, bimAnterior, buscarAcolhimentoSalvo]
  );
  const relatorioBimestreAnterior = useMemo(
    () =>
      alunoSelecionado && bimAnterior
        ? buscarRelatorioBimestralSalvo(bimAnterior, alunoSelecionado.ra)
        : undefined,
    [alunoSelecionado, bimAnterior, buscarRelatorioBimestralSalvo]
  );
  const peiBimestreAnterior = useMemo(() => {
    if (!alunoSelecionado) return undefined;
    if (bimAnterior) {
      const listaAnt = buscarPeisSalvos(bimAnterior, alunoSelecionado.ra);
      const matchAnt = listaAnt.find((p) => ehAutorDoPei(p)) || (acessoCompletoAee ? listaAnt[0] : undefined);
      if (matchAnt) return matchAnt;
    }
    const outrosBims = documentosPei.filter(
      (d) => d.raAluno === alunoSelecionado.ra && (d.bimestre || '1B') !== bimestre
    );
    if (outrosBims.length === 0) return undefined;
    return outrosBims.find((p) => ehAutorDoPei(p)) || (acessoCompletoAee ? outrosBims[0] : undefined);
  }, [alunoSelecionado, bimAnterior, bimestre, buscarPeisSalvos, documentosPei, ehAutorDoPei, acessoCompletoAee]);

  const estudoDeCasoSalvoAluno = useMemo(
    () => (acessoCompletoAee && alunoSelecionado ? buscarEstudoCasoSalvo(alunoSelecionado.ra) : undefined),
    [acessoCompletoAee, alunoSelecionado, buscarEstudoCasoSalvo]
  );
  const paeeDoBimestreAtual = useMemo(
    () => (acessoCompletoAee && alunoSelecionado ? buscarPaeeSalvo(bimestre, alunoSelecionado.ra) : undefined),
    [acessoCompletoAee, alunoSelecionado, bimestre, buscarPaeeSalvo]
  );
  const paeeMaisRecenteAluno = useMemo(() => {
    if (!acessoCompletoAee || !alunoSelecionado) return undefined;
    return (
      buscarPaeeSalvo(bimestre, alunoSelecionado.ra) ||
      documentosPaee.find((d) => d.raAluno === alunoSelecionado.ra)
    );
  }, [acessoCompletoAee, alunoSelecionado, bimestre, buscarPaeeSalvo, documentosPaee]);
  const acolhimentoDoBimestreAtual = useMemo(
    () => (acessoCompletoAee && alunoSelecionado ? buscarAcolhimentoSalvo(bimestre, alunoSelecionado.ra) : undefined),
    [acessoCompletoAee, alunoSelecionado, bimestre, buscarAcolhimentoSalvo]
  );

  // Helpers de edição PAEE
  const atualizarCampoPaee = <K extends keyof PaeeDocumento>(campo: K, valor: PaeeDocumento[K]) => {
    setFormPaee((prev) => (prev ? { ...prev, [campo]: valor } : prev));
    setTemAlteracoes(true);
  };

  const toggleItemPaee = (campo: 'elegibilidade' | 'servicosApoio' | 'atividadesProfissionalApoio', item: string) => {
    setFormPaee((prev) => {
      if (!prev) return prev;
      const atual = Array.isArray(prev[campo]) ? prev[campo] : [];
      const existe = atual.includes(item);
      return { ...prev, [campo]: existe ? atual.filter((x) => x !== item) : [...atual, item] };
    });
    setTemAlteracoes(true);
  };

  const atualizarAssinaturaPaee = <K extends keyof PaeeDocumento['assinaturas']>(
    campo: K,
    valor: PaeeDocumento['assinaturas'][K]
  ) => {
    setFormPaee((prev) =>
      prev ? { ...prev, assinaturas: { ...prev.assinaturas, [campo]: valor } } : prev
    );
    setTemAlteracoes(true);
  };

  // Helpers de edição Acolhimento
  const atualizarCampoAcolhimento = <K extends keyof AcolhimentoDocumento>(
    campo: K,
    valor: AcolhimentoDocumento[K]
  ) => {
    setFormAcolhimento((prev) => (prev ? { ...prev, [campo]: valor } : prev));
    setTemAlteracoes(true);
  };

  const atualizarEixoAcolhimento = <K extends keyof AcolhimentoDocumento['eixos']>(
    campo: K,
    valor: AcolhimentoDocumento['eixos'][K]
  ) => {
    setFormAcolhimento((prev) =>
      prev ? { ...prev, eixos: { ...prev.eixos, [campo]: valor } } : prev
    );
    setTemAlteracoes(true);
  };

  const atualizarAssinaturaAcolhimento = <K extends keyof AcolhimentoDocumento['assinaturas']>(
    campo: K,
    valor: AcolhimentoDocumento['assinaturas'][K]
  ) => {
    setFormAcolhimento((prev) =>
      prev ? { ...prev, assinaturas: { ...prev.assinaturas, [campo]: valor } } : prev
    );
    setTemAlteracoes(true);
  };

  // Helpers de edição Relatório Bimestral
  const atualizarCampoRelatorio = <K extends keyof RelatorioBimestralAeeDocumento>(
    campo: K,
    valor: RelatorioBimestralAeeDocumento[K]
  ) => {
    setFormRelatorioBimestral((prev) => (prev ? { ...prev, [campo]: valor } : prev));
    setTemAlteracoes(true);
  };

  const atualizarRespostaRelatorio = <K extends keyof RelatorioBimestralAeeDocumento['respostas']>(
    campo: K,
    valor: RelatorioBimestralAeeDocumento['respostas'][K]
  ) => {
    setFormRelatorioBimestral((prev) =>
      prev ? { ...prev, respostas: { ...prev.respostas, [campo]: valor } } : prev
    );
    setTemAlteracoes(true);
  };

  const atualizarAssinaturaRelatorio = <K extends keyof RelatorioBimestralAeeDocumento['assinaturas']>(
    campo: K,
    valor: RelatorioBimestralAeeDocumento['assinaturas'][K]
  ) => {
    setFormRelatorioBimestral((prev) =>
      prev ? { ...prev, assinaturas: { ...prev.assinaturas, [campo]: valor } } : prev
    );
    setTemAlteracoes(true);
  };

  // Helpers de edição Estudo de Caso
  const atualizarCampoEstudo = <K extends keyof EstudoDeCasoAeeDocumento>(
    campo: K,
    valor: EstudoDeCasoAeeDocumento[K]
  ) => {
    setFormEstudoCaso((prev) => (prev ? { ...prev, [campo]: valor } : prev));
    setTemAlteracoes(true);
  };

  const toggleItemEstudo = (
    campo: 'elegibilidade' | 'proficienciaLeituraEscritaNivel',
    item: string
  ) => {
    setFormEstudoCaso((prev) => {
      if (!prev) return prev;
      const atual = Array.isArray(prev[campo]) ? prev[campo] : [];
      const existe = atual.includes(item);
      return { ...prev, [campo]: existe ? atual.filter((x) => x !== item) : [...atual, item] };
    });
    setTemAlteracoes(true);
  };

  const atualizarAssinaturaEstudo = <K extends keyof EstudoDeCasoAeeDocumento['assinaturas']>(
    campo: K,
    valor: EstudoDeCasoAeeDocumento['assinaturas'][K]
  ) => {
    setFormEstudoCaso((prev) =>
      prev ? { ...prev, assinaturas: { ...prev.assinaturas, [campo]: valor } } : prev
    );
    setTemAlteracoes(true);
  };

  const adicionarAcompanhamentoClinico = () => {
    const novo: AcompanhamentoClinicoItem = {
      especialidade: '',
      profissional: '',
      contato: '',
      local: '',
      horario: '',
      diasSemana: ''
    };
    setFormEstudoCaso((prev) =>
      prev ? { ...prev, acompanhamentosClinicos: [...(prev.acompanhamentosClinicos || []), novo] } : prev
    );
    setTemAlteracoes(true);
  };

  const atualizarAcompanhamentoClinico = (
    idx: number,
    campo: keyof AcompanhamentoClinicoItem,
    valor: string
  ) => {
    setFormEstudoCaso((prev) => {
      if (!prev) return prev;
      const lista = [...(prev.acompanhamentosClinicos || [])];
      if (!lista[idx]) return prev;
      lista[idx] = { ...lista[idx], [campo]: valor };
      return { ...prev, acompanhamentosClinicos: lista };
    });
    setTemAlteracoes(true);
  };

  const removerAcompanhamentoClinico = (idx: number) => {
    setFormEstudoCaso((prev) =>
      prev
        ? {
            ...prev,
            acompanhamentosClinicos: (prev.acompanhamentosClinicos || []).filter((_, i) => i !== idx)
          }
        : prev
    );
    setTemAlteracoes(true);
  };

  // Helpers de edição PEI
  const atualizarCampoPei = <K extends keyof PeiAeeDocumento>(campo: K, valor: PeiAeeDocumento[K]) => {
    setFormPei((prev) => (prev ? { ...prev, [campo]: valor } : prev));
    setTemAlteracoes(true);
  };

  const atualizarRespostaPei = <K extends keyof PeiAeeDocumento['respostas']>(
    campo: K,
    valor: PeiAeeDocumento['respostas'][K]
  ) => {
    setFormPei((prev) => (prev ? { ...prev, respostas: { ...prev.respostas, [campo]: valor } } : prev));
    setTemAlteracoes(true);
  };

  const atualizarAssinaturaPei = <K extends keyof PeiAeeDocumento['assinaturas']>(
    campo: K,
    valor: PeiAeeDocumento['assinaturas'][K]
  ) => {
    setFormPei((prev) => (prev ? { ...prev, assinaturas: { ...prev.assinaturas, [campo]: valor } } : prev));
    setTemAlteracoes(true);
  };

  const iniciarNovoPei = () => {
    if (!alunoSelecionado) return;
    setFormPei(criarPeiInicial(alunoSelecionado, bimestre, participantes, usuarioAtual));
    setConfirmarExclusao(false);
    setTemAlteracoes(false);
  };

  // Puxar nomes do sistema + professores pelo horário da turma
  const puxarNomesEProfessoresHorario = () => {
    if (!alunoSelecionado) return;
    const turmaAtual =
      abaEfetiva === 'estudo_caso'
        ? formEstudoCaso?.anoSerie || alunoSelecionado.turma
        : abaEfetiva === 'paee'
        ? formPaee?.turma || alunoSelecionado.turma
        : abaEfetiva === 'acolhimento'
        ? formAcolhimento?.serieAno || alunoSelecionado.turma
        : abaEfetiva === 'pei'
        ? formPei?.turma || alunoSelecionado.turma
        : formRelatorioBimestral?.serieAno || alunoSelecionado.turma;

    const diretor = participantes.diretores[0]?.nome || '';
    const cgpg = participantes.cgpgs[0]?.nome || participantes.vices[0]?.nome || '';
    const profAee =
      usuarioAtual.roleNorm === 'PROF_AEE' && usuarioAtual.nome
        ? usuarioAtual.nome
        : participantes.profsAee[0]?.nome || '';
    const profsTurma = buscarProfessoresDaTurma(turmaAtual, alunoSelecionado.turmaChave, participantes);

    if (abaEfetiva === 'estudo_caso' && formEstudoCaso) {
      setFormEstudoCaso((prev) =>
        prev
          ? {
              ...prev,
              assinaturas: {
                ...prev.assinaturas,
                diretor: diretor || prev.assinaturas.diretor,
                coordenadorGestaoPedagogica: cgpg || prev.assinaturas.coordenadorGestaoPedagogica,
                professorEspecializado: profAee || prev.assinaturas.professorEspecializado
              }
            }
          : prev
      );
      setTemAlteracoes(true);
      notificar('Nomes da Direção, CGPG e Professor Especializado atualizados pelo cadastro.', 'success');
      return;
    }

    if (abaEfetiva === 'pei' && formPei) {
      const userNorm = normalizarNomeComp(usuarioAtual.nome);
      const matchTurma = userNorm
        ? profsTurma.find(
            (p) =>
              normalizarNomeComp(p.nome) === userNorm ||
              normalizarNomeComp(p.nome).startsWith(userNorm.split(' ')[0] + ' ')
          )
        : undefined;
      setFormPei((prev) =>
        prev
          ? {
              ...prev,
              professorEspecializado: profAee || prev.professorEspecializado,
              professorRegente: prev.professorRegente || matchTurma?.nome || usuarioAtual.nome || '',
              componenteCurricular: prev.componenteCurricular || matchTurma?.disciplina || '',
              assinaturas: {
                ...prev.assinaturas,
                diretor: diretor || prev.assinaturas.diretor,
                coordenadorGestaoPedagogica: cgpg || prev.assinaturas.coordenadorGestaoPedagogica,
                professorEspecializado: profAee || prev.assinaturas.professorEspecializado,
                professorRegente:
                  prev.assinaturas.professorRegente ||
                  prev.professorRegente ||
                  matchTurma?.nome ||
                  usuarioAtual.nome ||
                  ''
              }
            }
          : prev
      );
      setTemAlteracoes(true);
      notificar('Nomes de assinatura e dados do PEI atualizados pelo sistema.', 'success');
      return;
    }

    if (abaEfetiva === 'paee' && formPaee) {
      setFormPaee((prev) =>
        prev
          ? {
              ...prev,
              assinaturas: {
                ...prev.assinaturas,
                diretor: diretor || prev.assinaturas.diretor,
                coordenadorGestaoPedagogica: cgpg || prev.assinaturas.coordenadorGestaoPedagogica,
                professorEspecializado: profAee || prev.assinaturas.professorEspecializado,
                professoresRegentes: profsTurma.length > 0 ? profsTurma : prev.assinaturas.professoresRegentes,
                responsavelLegal: alunoSelecionado.responsavel || prev.assinaturas.responsavelLegal
              }
            }
          : prev
      );
    } else if (abaEfetiva === 'acolhimento' && formAcolhimento) {
      setFormAcolhimento((prev) =>
        prev
          ? {
              ...prev,
              assinaturas: {
                ...prev.assinaturas,
                diretor: diretor || prev.assinaturas.diretor,
                coordenadorGestaoPedagogica: cgpg || prev.assinaturas.coordenadorGestaoPedagogica,
                professorEspecializado: profAee || prev.assinaturas.professorEspecializado,
                professoresRegentes: profsTurma.length > 0 ? profsTurma : prev.assinaturas.professoresRegentes,
                responsavelLegal: alunoSelecionado.responsavel || prev.assinaturas.responsavelLegal
              }
            }
          : prev
      );
    } else if (abaEfetiva === 'relatorio_bimestral' && formRelatorioBimestral) {
      setFormRelatorioBimestral((prev) =>
        prev
          ? {
              ...prev,
              assinaturas: {
                ...prev.assinaturas,
                diretor: diretor || prev.assinaturas.diretor,
                coordenadorGestaoPedagogica: cgpg || prev.assinaturas.coordenadorGestaoPedagogica,
                professorEspecializado: profAee || prev.assinaturas.professorEspecializado,
                professoresRegentes: profsTurma.length > 0 ? profsTurma : prev.assinaturas.professoresRegentes,
                responsavelLegal: alunoSelecionado.responsavel || prev.assinaturas.responsavelLegal
              }
            }
          : prev
      );
    }

    setTemAlteracoes(true);
    notificar(
      profsTurma.length > 0
        ? `Nomes puxados do sistema + ${profsTurma.length} professor(es) encontrados no horário da turma ${turmaAtual}.`
        : `Nomes da equipe gestora e AEE puxados. Nenhum docente encontrado no horário para "${turmaAtual}".`,
      profsTurma.length > 0 ? 'success' : 'info'
    );
  };

  // Copiar dados do bimestre anterior
  const copiarPaeeBimestreAnterior = () => {
    if (!formPaee || !paeeBimestreAnterior) return;
    setFormPaee({
      ...paeeBimestreAnterior,
      chaveDocumento: `PAEE_${bimestre}_${formPaee.raAluno}`,
      bimestre,
      assinaturas: {
        ...paeeBimestreAnterior.assinaturas,
        dataDocumento: obterHojeIso()
      },
      updatedAt: undefined,
      updatedBy: undefined
    });
    setTemAlteracoes(true);
    setPainelMigracaoAberto(false);
    notificar(
      `Dados migrados do PAEE (${formatarBimestreLabel(paeeBimestreAnterior.bimestre)}). Ajuste o necessário e salve!`,
      'success'
    );
  };

  const copiarAcolhimentoBimestreAnterior = () => {
    if (!formAcolhimento || !acolhimentoBimestreAnterior) return;
    setFormAcolhimento({
      ...acolhimentoBimestreAnterior,
      chaveDocumento: `ACOLHIMENTO_${bimestre}_${formAcolhimento.raAluno}`,
      bimestre,
      dataRetornoBimestral: obterHojeIso(),
      assinaturas: {
        ...acolhimentoBimestreAnterior.assinaturas,
        dataDocumento: obterHojeIso()
      },
      updatedAt: undefined,
      updatedBy: undefined
    });
    setTemAlteracoes(true);
    setPainelMigracaoAberto(false);
    notificar(`Dados migrados do Acolhimento (${formatarBimestreLabel(acolhimentoBimestreAnterior.bimestre)}).`, 'success');
  };

  const copiarRelatorioBimestreAnterior = () => {
    if (!formRelatorioBimestral || !relatorioBimestreAnterior) return;
    const hoje = obterHojeIso();
    setFormRelatorioBimestral({
      ...relatorioBimestreAnterior,
      chaveDocumento: `RELATORIO_BIMESTRAL_${bimestre}_${formRelatorioBimestral.raAluno}`,
      bimestre,
      dataRelatorio: hoje,
      assinaturas: {
        ...relatorioBimestreAnterior.assinaturas,
        dataDocumento: hoje
      },
      updatedAt: undefined,
      updatedBy: undefined
    });
    setTemAlteracoes(true);
    setPainelMigracaoAberto(false);
    notificar(
      `Dados migrados do Relatório (${formatarBimestreLabel(relatorioBimestreAnterior.bimestre)}). Atualize para o bimestre atual e salve!`,
      'success'
    );
  };

  const copiarPeiBimestreAnterior = () => {
    if (!formPei || !peiBimestreAnterior) return;
    const escolher = (atual: string, novo: string) =>
      modoMigracao === 'substituir' || !atual.trim() ? novo || atual : atual;
    setFormPei({
      ...formPei,
      professorRegente: escolher(formPei.professorRegente, peiBimestreAnterior.professorRegente),
      professorEspecializado: escolher(
        formPei.professorEspecializado,
        peiBimestreAnterior.professorEspecializado
      ),
      componenteCurricular: escolher(
        formPei.componenteCurricular,
        peiBimestreAnterior.componenteCurricular
      ),
      respostas: {
        q1ConteudosHabilidades: escolher(
          formPei.respostas.q1ConteudosHabilidades,
          peiBimestreAnterior.respostas.q1ConteudosHabilidades
        ),
        q2EstrategiasRecursos: escolher(
          formPei.respostas.q2EstrategiasRecursos,
          peiBimestreAnterior.respostas.q2EstrategiasRecursos
        ),
        q3InstrumentosAcompanhamento: escolher(
          formPei.respostas.q3InstrumentosAcompanhamento,
          peiBimestreAnterior.respostas.q3InstrumentosAcompanhamento
        ),
        q4AtividadesComplementares: escolher(
          formPei.respostas.q4AtividadesComplementares,
          peiBimestreAnterior.respostas.q4AtividadesComplementares
        )
      },
      assinaturas: {
        ...formPei.assinaturas,
        diretor: escolher(formPei.assinaturas.diretor, peiBimestreAnterior.assinaturas.diretor),
        coordenadorGestaoPedagogica: escolher(
          formPei.assinaturas.coordenadorGestaoPedagogica,
          peiBimestreAnterior.assinaturas.coordenadorGestaoPedagogica
        ),
        professorEspecializado: escolher(
          formPei.assinaturas.professorEspecializado,
          peiBimestreAnterior.assinaturas.professorEspecializado
        ),
        professorEnsinoColaborativo: escolher(
          formPei.assinaturas.professorEnsinoColaborativo,
          peiBimestreAnterior.assinaturas.professorEnsinoColaborativo
        ),
        professorRegente: escolher(
          formPei.assinaturas.professorRegente,
          peiBimestreAnterior.assinaturas.professorRegente
        ),
        dataDocumento: obterHojeIso()
      }
    });
    setTemAlteracoes(true);
    setPainelMigracaoAberto(false);
    notificar(
      `PEI migrado do ${formatarBimestreLabel(peiBimestreAnterior.bimestre)}. Ajuste para o bimestre atual e salve!`,
      'success'
    );
  };

  const notificarResultadoMigracao = (camposMigrados: number, origemLabel: string) => {
    if (camposMigrados > 0) {
      setTemAlteracoes(true);
      setPainelMigracaoAberto(false);
      notificar(`${camposMigrados} campo(s) migrado(s) de ${origemLabel}!`, 'success');
    } else {
      notificar(
        `Os campos correspondentes já estavam preenchidos. Para sobrescrever, selecione "Substituir existentes" no painel de migração.`,
        'info'
      );
    }
  };

  // Migrações entre documentos (Estudo de Caso <-> PAEE -> Acolhimento / PEI / Relatório Bimestral)
  const executarMigracaoEstudoParaPaee = (modo: ModoMigracaoAee = modoMigracao) => {
    if (!acessoCompletoAee || !formPaee || !estudoDeCasoSalvoAluno) return;
    const { documento, camposMigrados } = migrarEstudoCasoParaPaee(formPaee, estudoDeCasoSalvoAluno, modo);
    if (camposMigrados > 0) setFormPaee(documento);
    notificarResultadoMigracao(camposMigrados, 'Estudo de Caso (Anual)');
  };

  const executarMigracaoPaeeParaEstudo = (modo: ModoMigracaoAee = modoMigracao) => {
    if (!acessoCompletoAee || !formEstudoCaso || !paeeMaisRecenteAluno) return;
    const { documento, camposMigrados } = migrarPaeeParaEstudoCaso(formEstudoCaso, paeeMaisRecenteAluno, modo);
    if (camposMigrados > 0) setFormEstudoCaso(documento);
    notificarResultadoMigracao(
      camposMigrados,
      `PAEE (${formatarBimestreLabel(paeeMaisRecenteAluno.bimestre)})`
    );
  };

  const executarMigracaoParaAcolhimento = (
    origemTipo: 'estudo' | 'paee' | 'combinado',
    modo: ModoMigracaoAee = modoMigracao
  ) => {
    if (!acessoCompletoAee || !formAcolhimento) return;
    const fontes = {
      estudo: origemTipo === 'estudo' || origemTipo === 'combinado' ? estudoDeCasoSalvoAluno : undefined,
      paee: origemTipo === 'paee' || origemTipo === 'combinado' ? paeeDoBimestreAtual : undefined
    };
    const { documento, camposMigrados } = migrarParaAcolhimento(formAcolhimento, fontes, bimestre, modo);
    if (camposMigrados > 0) setFormAcolhimento(documento);
    const rotulo =
      origemTipo === 'combinado'
        ? `Estudo de Caso + PAEE (${bimestre})`
        : origemTipo === 'estudo'
        ? 'Estudo de Caso (Anual)'
        : `PAEE (${formatarBimestreLabel(bimestre)})`;
    notificarResultadoMigracao(camposMigrados, rotulo);
  };

  const executarMigracaoPaeeParaPei = (modo: ModoMigracaoAee = modoMigracao) => {
    if (!acessoCompletoAee || !formPei || !paeeDoBimestreAtual) return;
    const { documento, camposMigrados } = migrarPaeeParaPei(formPei, paeeDoBimestreAtual, bimestre, modo);
    if (camposMigrados > 0) setFormPei(documento);
    notificarResultadoMigracao(camposMigrados, `PAEE (${formatarBimestreLabel(bimestre)})`);
  };

  const executarMigracaoParaRelatorio = (
    origemTipo: 'paee' | 'peis' | 'acolhimento' | 'estudo' | 'consolidado',
    modo: ModoMigracaoAee = modoMigracao
  ) => {
    if (!acessoCompletoAee || !formRelatorioBimestral) return;
    const fontes = {
      paee: origemTipo === 'paee' || origemTipo === 'consolidado' ? paeeDoBimestreAtual : undefined,
      peis: origemTipo === 'peis' || origemTipo === 'consolidado' ? peisDoAlunoNoBimestre : [],
      acolhimento:
        origemTipo === 'acolhimento' || origemTipo === 'consolidado' ? acolhimentoDoBimestreAtual : undefined,
      estudo: origemTipo === 'estudo' || origemTipo === 'consolidado' ? estudoDeCasoSalvoAluno : undefined
    };
    const { documento, camposMigrados } = migrarParaRelatorioBimestral(
      formRelatorioBimestral,
      fontes,
      bimestre,
      modo
    );
    if (camposMigrados > 0) setFormRelatorioBimestral(documento);
    const rotulo =
      origemTipo === 'consolidado'
        ? `todos os documentos disponíveis (${bimestre})`
        : origemTipo === 'paee'
        ? `PAEE (${formatarBimestreLabel(bimestre)})`
        : origemTipo === 'peis'
        ? `PEIs dos professores (${peisDoAlunoNoBimestre.length})`
        : origemTipo === 'acolhimento'
        ? `Acolhimento (${formatarBimestreLabel(bimestre)})`
        : 'Estudo de Caso (Anual)';
    notificarResultadoMigracao(camposMigrados, rotulo);
  };

  // Lista dinâmica de fontes de migração disponíveis para o documento ativo (respeitando rigorosamente o perfil)
  const fontesMigracaoDisponiveis = useMemo(() => {
    if (!alunoSelecionado) return [];
    const opcoes: Array<{
      id: string;
      titulo: string;
      descricao: string;
      badge: string;
      destaque?: boolean;
      executar: () => void;
    }> = [];

    if (abaEfetiva === 'estudo_caso' && acessoCompletoAee) {
      if (paeeMaisRecenteAluno) {
        opcoes.push({
          id: 'paee-para-estudo',
          titulo: `Migrar do PAEE (${formatarBimestreLabel(paeeMaisRecenteAluno.bimestre)})`,
          descricao: 'Traz identificação, elegibilidade, nível de apoio, relato inicial, recursos de acessibilidade e assinaturas.',
          badge: '2. PAEE',
          destaque: true,
          executar: () => executarMigracaoPaeeParaEstudo()
        });
      }
    } else if (abaEfetiva === 'paee' && acessoCompletoAee) {
      if (estudoDeCasoSalvoAluno) {
        opcoes.push({
          id: 'estudo-para-paee',
          titulo: 'Migrar do Estudo de Caso (Anual)',
          descricao: 'Preenche identificação, elegibilidade, nível de apoio, Seção II (relato do Estudo de Caso), recursos de acessibilidade e assinaturas.',
          badge: '1. Estudo de Caso',
          destaque: true,
          executar: () => executarMigracaoEstudoParaPaee()
        });
      }
      if (paeeBimestreAnterior) {
        opcoes.push({
          id: 'paee-bim-anterior',
          titulo: `Copiar PAEE do ${formatarBimestreLabel(paeeBimestreAnterior.bimestre)}`,
          descricao: 'Replica toda a estrutura, serviços e planejamento do bimestre anterior para atualização.',
          badge: `PAEE ${paeeBimestreAnterior.bimestre}`,
          executar: copiarPaeeBimestreAnterior
        });
      }
    } else if (abaEfetiva === 'acolhimento' && acessoCompletoAee) {
      if (estudoDeCasoSalvoAluno && paeeDoBimestreAtual) {
        opcoes.push({
          id: 'combinado-para-acolhimento',
          titulo: `Migrar Estudo de Caso + PAEE (${bimestre}) juntos`,
          descricao: 'Preenche automaticamente síntese do Estudo de Caso, apoios/recursos/serviços, objetivos/metas e assinaturas.',
          badge: '1 + 2 Combinado',
          destaque: true,
          executar: () => executarMigracaoParaAcolhimento('combinado')
        });
      }
      if (paeeDoBimestreAtual) {
        opcoes.push({
          id: 'paee-para-acolhimento',
          titulo: `Migrar do PAEE (${formatarBimestreLabel(bimestre)})`,
          descricao: 'Traz relato do Estudo de Caso, serviços/apoios, metas do bimestre e assinaturas.',
          badge: '2. PAEE',
          executar: () => executarMigracaoParaAcolhimento('paee')
        });
      }
      if (estudoDeCasoSalvoAluno) {
        opcoes.push({
          id: 'estudo-para-acolhimento',
          titulo: 'Migrar do Estudo de Caso (Anual)',
          descricao: 'Traz síntese do Estudo de Caso, recursos de acessibilidade e acompanhamentos clínicos.',
          badge: '1. Estudo de Caso',
          executar: () => executarMigracaoParaAcolhimento('estudo')
        });
      }
      if (acolhimentoBimestreAnterior) {
        opcoes.push({
          id: 'acolh-bim-anterior',
          titulo: `Copiar Acolhimento do ${formatarBimestreLabel(acolhimentoBimestreAnterior.bimestre)}`,
          descricao: 'Replica eixos e orientações do bimestre anterior para retorno bimestral.',
          badge: `Acolh. ${acolhimentoBimestreAnterior.bimestre}`,
          executar: copiarAcolhimentoBimestreAnterior
        });
      }
    } else if (abaEfetiva === 'pei' && podeEditarPeiAtual) {
      if (peiBimestreAnterior) {
        opcoes.push({
          id: 'pei-bim-anterior',
          titulo: `Migrar do seu PEI (${formatarBimestreLabel(peiBimestreAnterior.bimestre)})`,
          descricao: 'Traz conteúdos, estratégias, instrumentos e atividades do bimestre anterior para atualizar neste bimestre.',
          badge: `PEI ${peiBimestreAnterior.bimestre}`,
          destaque: true,
          executar: copiarPeiBimestreAnterior
        });
      }
      // Apenas equipe AEE visualiza/migra dados do PAEE para o PEI; professores nunca veem outros docs
      if (acessoCompletoAee && paeeDoBimestreAtual) {
        opcoes.push({
          id: 'paee-para-pei',
          titulo: `Migrar orientações do PAEE (${formatarBimestreLabel(bimestre)})`,
          descricao: 'Traz habilidades/planejamento (Questão 1), orientações ao Prof. Regente e acessibilidade (Questão 2) e assinaturas.',
          badge: '2. PAEE',
          executar: () => executarMigracaoPaeeParaPei()
        });
      }
    } else if (abaEfetiva === 'relatorio_bimestral' && acessoCompletoAee) {
      const qtdFontesBim =
        (paeeDoBimestreAtual ? 1 : 0) +
        (peisDoAlunoNoBimestre.length > 0 ? 1 : 0) +
        (acolhimentoDoBimestreAtual ? 1 : 0) +
        (estudoDeCasoSalvoAluno ? 1 : 0);

      if (qtdFontesBim >= 2) {
        opcoes.push({
          id: 'consolidado-relatorio',
          titulo: `Consolidar documentos do ${formatarBimestreLabel(bimestre)}`,
          descricao: 'Reúne em um clique objetivos, metodologias, barreiras e intervenções de PAEE, PEIs dos professores, Acolhimento e Estudo de Caso.',
          badge: `${qtdFontesBim} fontes`,
          destaque: true,
          executar: () => executarMigracaoParaRelatorio('consolidado')
        });
      }
      if (paeeDoBimestreAtual) {
        opcoes.push({
          id: 'paee-para-relatorio',
          titulo: `Migrar do PAEE (${formatarBimestreLabel(bimestre)})`,
          descricao: 'Preenche objetivos (Q1), metodologias e recursos (Q2) e medidas de superação (Q5).',
          badge: '2. PAEE',
          executar: () => executarMigracaoParaRelatorio('paee')
        });
      }
      if (peisDoAlunoNoBimestre.length > 0) {
        opcoes.push({
          id: 'peis-para-relatorio',
          titulo: `Migrar dos PEIs dos Professores (${peisDoAlunoNoBimestre.length} salvo(s))`,
          descricao: 'Consolida conteúdos, estratégias, instrumentos e atividades complementares registrados pelos professores regentes.',
          badge: '4. PEI',
          executar: () => executarMigracaoParaRelatorio('peis')
        });
      }
      if (acolhimentoDoBimestreAtual) {
        opcoes.push({
          id: 'acolh-para-relatorio',
          titulo: `Migrar do Acolhimento (${formatarBimestreLabel(bimestre)})`,
          descricao: 'Traz metas alinhadas, apoios e orientações combinadas com a família.',
          badge: '3. Acolhimento',
          executar: () => executarMigracaoParaRelatorio('acolhimento')
        });
      }
      if (estudoDeCasoSalvoAluno) {
        opcoes.push({
          id: 'estudo-para-relatorio',
          titulo: 'Migrar do Estudo de Caso (Anual)',
          descricao: 'Traz recursos de acessibilidade e barreiras/desafios identificados inicialmente.',
          badge: '1. Estudo de Caso',
          executar: () => executarMigracaoParaRelatorio('estudo')
        });
      }
      if (relatorioBimestreAnterior) {
        opcoes.push({
          id: 'rel-bim-anterior',
          titulo: `Copiar Relatório do ${formatarBimestreLabel(relatorioBimestreAnterior.bimestre)}`,
          descricao: 'Replica as respostas e assinaturas do relatório bimestral anterior.',
          badge: `Rel. ${relatorioBimestreAnterior.bimestre}`,
          executar: copiarRelatorioBimestreAnterior
        });
      }
    }

    return opcoes;
  }, [
    alunoSelecionado,
    abaEfetiva,
    acessoCompletoAee,
    bimestre,
    modoMigracao,
    podeEditarPeiAtual,
    estudoDeCasoSalvoAluno,
    paeeDoBimestreAtual,
    paeeMaisRecenteAluno,
    acolhimentoDoBimestreAtual,
    peisDoAlunoNoBimestre,
    paeeBimestreAnterior,
    acolhimentoBimestreAnterior,
    relatorioBimestreAnterior,
    peiBimestreAnterior,
    formEstudoCaso,
    formPaee,
    formAcolhimento,
    formPei,
    formRelatorioBimestral
  ]);

  // Gestão da lista de professores regentes (compartilhada entre os documentos)
  const profsRegentesAtuais: ProfessorAssinaturaPaee[] =
    abaEfetiva === 'paee'
      ? formPaee?.assinaturas.professoresRegentes || []
      : abaEfetiva === 'acolhimento'
      ? formAcolhimento?.assinaturas.professoresRegentes || []
      : formRelatorioBimestral?.assinaturas.professoresRegentes || [];

  const setProfsRegentesAtuais = (lista: ProfessorAssinaturaPaee[]) => {
    if (abaEfetiva === 'paee') {
      atualizarAssinaturaPaee('professoresRegentes', lista);
    } else if (abaEfetiva === 'acolhimento') {
      atualizarAssinaturaAcolhimento('professoresRegentes', lista);
    } else {
      atualizarAssinaturaRelatorio('professoresRegentes', lista);
    }
  };

  const adicionarProfessorRegente = () => {
    if (!profParaAdicionar) return;
    const found = participantes.todosProfessores.find((p) => p.nome === profParaAdicionar);
    if (!found) return;
    const jaExiste = profsRegentesAtuais.some(
      (p) => p.nome.trim().toLowerCase() === found.nome.trim().toLowerCase()
    );
    if (jaExiste) {
      notificar('Este professor já está na lista de assinaturas.', 'info');
      return;
    }
    setProfsRegentesAtuais([...profsRegentesAtuais, { nome: found.nome, disciplina: found.disciplina || '' }]);
    setProfParaAdicionar('');
  };

  const adicionarProfessorManual = () => {
    if (!nomeProfManual.trim()) return;
    setProfsRegentesAtuais([
      ...profsRegentesAtuais,
      { nome: nomeProfManual.trim(), disciplina: discProfManual.trim() }
    ]);
    setNomeProfManual('');
    setDiscProfManual('');
  };

  const removerProfessorRegente = (idx: number) => {
    setProfsRegentesAtuais(profsRegentesAtuais.filter((_, i) => i !== idx));
  };

  // Salvar PAEE
  const salvarPaee = async (exportarDepois = false): Promise<void> => {
    if (!formPaee) return;
    setSalvando(true);
    try {
      const resp = await fetch('/api/aee/paee', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...formPaee, bimestre })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao salvar o PAEE.');

      const salvo: PaeeDocumento = data.documento || { ...formPaee, bimestre };
      setFormPaee(salvo);
      setTemAlteracoes(false);
      setDocumentosPaee((prev) => {
        const semAntigo = prev.filter(
          (d) => !(d.raAluno === salvo.raAluno && (d.bimestre || '1B') === salvo.bimestre)
        );
        return [salvo, ...semAntigo];
      });
      sincronizarResumoDossieLocal(salvo.raAluno, data.documentosAeeResumo);
      notificar(
        `PAEE (${formatarBimestreLabel(bimestre)}) de ${salvo.nomeCompleto} salvo e marcado no dossiê!`,
        'success'
      );

      if (exportarDepois) {
        setExportandoPdf(true);
        try {
          await exportarPaeePDF(salvo);
          notificar('PDF oficial do PAEE gerado com sucesso!', 'success');
        } finally {
          setExportandoPdf(false);
        }
      }
    } catch (err: any) {
      notificar(err?.message || 'Não foi possível salvar o PAEE.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  // Salvar Acolhimento
  const salvarAcolhimento = async (exportarDepois = false): Promise<void> => {
    if (!formAcolhimento) return;
    setSalvando(true);
    try {
      const resp = await fetch('/api/aee/acolhimento', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...formAcolhimento, bimestre })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao salvar o Relatório de Acolhimento.');

      const salvo: AcolhimentoDocumento = data.documento || { ...formAcolhimento, bimestre };
      setFormAcolhimento(salvo);
      setTemAlteracoes(false);
      setDocumentosAcolhimento((prev) => {
        const semAntigo = prev.filter(
          (d) => !(d.raAluno === salvo.raAluno && (d.bimestre || '1B') === salvo.bimestre)
        );
        return [salvo, ...semAntigo];
      });
      sincronizarResumoDossieLocal(salvo.raAluno, data.documentosAeeResumo);
      notificar(
        `Relatório de Acolhimento (${formatarBimestreLabel(bimestre)}) de ${salvo.nomeAluno} salvo e marcado no dossiê!`,
        'success'
      );

      if (exportarDepois) {
        setExportandoPdf(true);
        try {
          await exportarAcolhimentoPDF(salvo);
          notificar('PDF oficial do Relatório de Acolhimento gerado com sucesso!', 'success');
        } finally {
          setExportandoPdf(false);
        }
      }
    } catch (err: any) {
      notificar(err?.message || 'Não foi possível salvar o Relatório de Acolhimento.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  // Salvar Relatório Bimestral
  const salvarRelatorioBimestral = async (exportarDepois = false): Promise<void> => {
    if (!formRelatorioBimestral) return;
    setSalvando(true);
    try {
      const resp = await fetch('/api/aee/relatorio-bimestral', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...formRelatorioBimestral, bimestre })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao salvar o Relatório Bimestral.');

      const salvo: RelatorioBimestralAeeDocumento = data.documento || {
        ...formRelatorioBimestral,
        bimestre
      };
      setFormRelatorioBimestral(salvo);
      setTemAlteracoes(false);
      setDocumentosRelatorioBimestral((prev) => {
        const semAntigo = prev.filter(
          (d) => !(d.raAluno === salvo.raAluno && (d.bimestre || '1B') === salvo.bimestre)
        );
        return [salvo, ...semAntigo];
      });
      sincronizarResumoDossieLocal(salvo.raAluno, data.documentosAeeResumo);
      notificar(
        `Relatório Bimestral (${formatarBimestreLabel(bimestre)}) de ${salvo.nomeAluno} salvo e marcado no dossiê!`,
        'success'
      );

      if (exportarDepois) {
        setExportandoPdf(true);
        try {
          await exportarRelatorioBimestralPDF(salvo);
          notificar('PDF oficial do Relatório Bimestral gerado com sucesso!', 'success');
        } finally {
          setExportandoPdf(false);
        }
      }
    } catch (err: any) {
      notificar(err?.message || 'Não foi possível salvar o Relatório Bimestral.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  // Salvar Estudo de Caso (Anual)
  const salvarEstudoDeCaso = async (exportarDepois = false): Promise<void> => {
    if (!formEstudoCaso) return;
    setSalvando(true);
    try {
      const resp = await fetch('/api/aee/estudo-caso', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(formEstudoCaso)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao salvar o Estudo de Caso.');

      const salvo: EstudoDeCasoAeeDocumento = data.documento || formEstudoCaso;
      setFormEstudoCaso(salvo);
      setTemAlteracoes(false);
      setDocumentosEstudoCaso((prev) => {
        const semAntigo = prev.filter((d) => d.raAluno !== salvo.raAluno);
        return [salvo, ...semAntigo];
      });
      sincronizarResumoDossieLocal(salvo.raAluno, data.documentosAeeResumo);
      notificar(`Estudo de Caso de ${salvo.nomeEstudante} salvo e marcado no dossiê!`, 'success');

      if (exportarDepois) {
        setExportandoPdf(true);
        try {
          await exportarEstudoDeCasoPDF(salvo);
          notificar('PDF oficial do Estudo de Caso gerado com sucesso!', 'success');
        } finally {
          setExportandoPdf(false);
        }
      }
    } catch (err: any) {
      notificar(err?.message || 'Não foi possível salvar o Estudo de Caso.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  // Salvar PEI (Professor Regente · Bimestral)
  const salvarPei = async (exportarDepois = false): Promise<void> => {
    if (!formPei) return;
    if (!formPei.professorRegente.trim() || !formPei.componenteCurricular.trim()) {
      notificar('Preencha o Nome do Professor Regente e o Componente Curricular antes de salvar o PEI.', 'warning');
      return;
    }
    setSalvando(true);
    try {
      const resp = await fetch('/api/aee/pei', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...formPei, bimestre })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao salvar o PEI.');

      const salvo: PeiAeeDocumento = data.documento || { ...formPei, bimestre };
      setFormPei(salvo);
      setTemAlteracoes(false);
      setDocumentosPei((prev) => {
        const semAntigo = prev.filter((d) => d.chaveDocumento !== salvo.chaveDocumento);
        return [salvo, ...semAntigo];
      });
      sincronizarResumoDossieLocal(salvo.raAluno, data.documentosAeeResumo);
      notificar(
        `PEI (${salvo.componenteCurricular} · ${formatarBimestreLabel(bimestre)}) salvo e marcado no dossiê!`,
        'success'
      );

      if (exportarDepois) {
        setExportandoPdf(true);
        try {
          await exportarPeiPDF(salvo);
          notificar('PDF oficial do PEI gerado com sucesso!', 'success');
        } finally {
          setExportandoPdf(false);
        }
      }
    } catch (err: any) {
      notificar(err?.message || 'Não foi possível salvar o PEI.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  const salvarDocumentoAtual = (exportarDepois = false) => {
    if (abaEfetiva === 'estudo_caso') return salvarEstudoDeCaso(exportarDepois);
    if (abaEfetiva === 'paee') return salvarPaee(exportarDepois);
    if (abaEfetiva === 'acolhimento') return salvarAcolhimento(exportarDepois);
    if (abaEfetiva === 'pei') return salvarPei(exportarDepois);
    return salvarRelatorioBimestral(exportarDepois);
  };

  const handleExportarPdfApenas = async () => {
    setExportandoPdf(true);
    try {
      if (abaEfetiva === 'estudo_caso' && formEstudoCaso) {
        await exportarEstudoDeCasoPDF(formEstudoCaso);
        notificar('PDF oficial do Estudo de Caso gerado com sucesso!', 'success');
      } else if (abaEfetiva === 'paee' && formPaee) {
        await exportarPaeePDF({ ...formPaee, bimestre });
        notificar('PDF oficial do PAEE gerado com sucesso!', 'success');
      } else if (abaEfetiva === 'acolhimento' && formAcolhimento) {
        await exportarAcolhimentoPDF({ ...formAcolhimento, bimestre });
        notificar('PDF oficial do Relatório de Acolhimento gerado com sucesso!', 'success');
      } else if (abaEfetiva === 'relatorio_bimestral' && formRelatorioBimestral) {
        await exportarRelatorioBimestralPDF({ ...formRelatorioBimestral, bimestre });
        notificar('PDF oficial do Relatório Bimestral gerado com sucesso!', 'success');
      } else if (abaEfetiva === 'pei' && formPei) {
        await exportarPeiPDF({ ...formPei, bimestre });
        notificar('PDF oficial do PEI gerado com sucesso!', 'success');
      }
    } catch (err: any) {
      notificar(err?.message || 'Erro ao gerar PDF.', 'error');
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleExcluirDocumentoAtual = async () => {
    setExcluindo(true);
    try {
      if (abaEfetiva === 'estudo_caso' && formEstudoCaso?.chaveDocumento) {
        const resp = await fetch(
          `/api/aee/estudo-caso/${encodeURIComponent(formEstudoCaso.chaveDocumento)}`,
          {
            method: 'DELETE',
            headers: getAuthHeaders()
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir Estudo de Caso.');
        setDocumentosEstudoCaso((prev) =>
          prev.filter((d) => d.chaveDocumento !== formEstudoCaso.chaveDocumento)
        );
        sincronizarResumoDossieLocal(formEstudoCaso.raAluno, data.documentosAeeResumo);
        if (alunoSelecionado) {
          setFormEstudoCaso(criarEstudoDeCasoInicial(alunoSelecionado, participantes, usuarioAtual));
        }
        notificar('Estudo de Caso removido e dossiê atualizado.', 'info');
      } else if (abaEfetiva === 'paee' && formPaee?.chaveDocumento) {
        const resp = await fetch(`/api/aee/paee/${encodeURIComponent(formPaee.chaveDocumento)}`, {
          method: 'DELETE',
          headers: getAuthHeaders()
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir PAEE.');
        setDocumentosPaee((prev) => prev.filter((d) => d.chaveDocumento !== formPaee.chaveDocumento));
        sincronizarResumoDossieLocal(formPaee.raAluno, data.documentosAeeResumo);
        if (alunoSelecionado) {
          setFormPaee(criarPaeeInicial(alunoSelecionado, bimestre, participantes, usuarioAtual));
        }
        notificar('PAEE removido e dossiê atualizado.', 'info');
      } else if (abaEfetiva === 'acolhimento' && formAcolhimento?.chaveDocumento) {
        const resp = await fetch(
          `/api/aee/acolhimento/${encodeURIComponent(formAcolhimento.chaveDocumento)}`,
          {
            method: 'DELETE',
            headers: getAuthHeaders()
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir Relatório de Acolhimento.');
        setDocumentosAcolhimento((prev) =>
          prev.filter((d) => d.chaveDocumento !== formAcolhimento.chaveDocumento)
        );
        sincronizarResumoDossieLocal(formAcolhimento.raAluno, data.documentosAeeResumo);
        if (alunoSelecionado) {
          setFormAcolhimento(criarAcolhimentoInicial(alunoSelecionado, bimestre, participantes, usuarioAtual));
        }
        notificar('Relatório de Acolhimento removido e dossiê atualizado.', 'info');
      } else if (abaEfetiva === 'relatorio_bimestral' && formRelatorioBimestral?.chaveDocumento) {
        const resp = await fetch(
          `/api/aee/relatorio-bimestral/${encodeURIComponent(formRelatorioBimestral.chaveDocumento)}`,
          {
            method: 'DELETE',
            headers: getAuthHeaders()
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir Relatório Bimestral.');
        setDocumentosRelatorioBimestral((prev) =>
          prev.filter((d) => d.chaveDocumento !== formRelatorioBimestral.chaveDocumento)
        );
        sincronizarResumoDossieLocal(formRelatorioBimestral.raAluno, data.documentosAeeResumo);
        if (alunoSelecionado) {
          setFormRelatorioBimestral(
            criarRelatorioBimestralInicial(alunoSelecionado, bimestre, participantes, usuarioAtual)
          );
        }
        notificar('Relatório Bimestral removido e dossiê atualizado.', 'info');
      } else if (abaEfetiva === 'pei' && formPei?.chaveDocumento) {
        const resp = await fetch(`/api/aee/pei/${encodeURIComponent(formPei.chaveDocumento)}`, {
          method: 'DELETE',
          headers: getAuthHeaders()
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir PEI.');
        setDocumentosPei((prev) => prev.filter((d) => d.chaveDocumento !== formPei.chaveDocumento));
        sincronizarResumoDossieLocal(formPei.raAluno, data.documentosAeeResumo);
        if (alunoSelecionado) {
          setFormPei(criarPeiInicial(alunoSelecionado, bimestre, participantes, usuarioAtual));
        }
        notificar('PEI removido e dossiê atualizado.', 'info');
      }
      setConfirmarExclusao(false);
      setTemAlteracoes(false);
    } catch (err: any) {
      notificar(err?.message || 'Erro ao excluir documento.', 'error');
    } finally {
      setExcluindo(false);
    }
  };

  const formatarHoraAtualizacao = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit'
      })}`;
    } catch {
      return '';
    }
  };

  const existeNoBancoAtual =
    abaEfetiva === 'estudo_caso'
      ? existeEstudoCasoSalvo
      : abaEfetiva === 'paee'
      ? existePaeeSalvo
      : abaEfetiva === 'acolhimento'
      ? existeAcolhimentoSalvo
      : abaEfetiva === 'pei'
      ? existePeiSalvoAtual
      : existeRelatorioBimestralSalvo;

  const docAtualMeta =
    abaEfetiva === 'estudo_caso'
      ? formEstudoCaso
      : abaEfetiva === 'paee'
      ? formPaee
      : abaEfetiva === 'acolhimento'
      ? formAcolhimento
      : abaEfetiva === 'pei'
      ? formPei
      : formRelatorioBimestral;

  const cabecalhoAtual =
    abaEfetiva === 'estudo_caso'
      ? formEstudoCaso?.cabecalho || CABECALHO_PADRAO_CLOVIS
      : abaEfetiva === 'paee'
      ? formPaee?.cabecalho || CABECALHO_PADRAO_CLOVIS
      : abaEfetiva === 'acolhimento'
      ? formAcolhimento?.cabecalho || CABECALHO_PADRAO_CLOVIS
      : abaEfetiva === 'pei'
      ? formPei?.cabecalho || CABECALHO_PADRAO_CLOVIS
      : formRelatorioBimestral?.cabecalho || CABECALHO_PADRAO_CLOVIS;

  const atualizarCabecalhoAtual = (campo: 'unidadeRegional' | 'escola' | 'endereco', valor: string) => {
    if (abaEfetiva === 'estudo_caso') {
      setFormEstudoCaso((prev) =>
        prev
          ? {
              ...prev,
              escola: campo === 'escola' ? valor : prev.escola,
              cabecalho: { ...prev.cabecalho, [campo]: valor }
            }
          : prev
      );
    } else if (abaEfetiva === 'paee') {
      setFormPaee((prev) =>
        prev
          ? {
              ...prev,
              escola: campo === 'escola' ? valor : prev.escola,
              cabecalho: { ...prev.cabecalho, [campo]: valor }
            }
          : prev
      );
    } else if (abaEfetiva === 'acolhimento') {
      setFormAcolhimento((prev) =>
        prev
          ? {
              ...prev,
              escola: campo === 'escola' ? valor : prev.escola,
              cabecalho: { ...prev.cabecalho, [campo]: valor }
            }
          : prev
      );
    } else if (abaEfetiva === 'pei') {
      setFormPei((prev) =>
        prev
          ? {
              ...prev,
              cabecalho: { ...prev.cabecalho, [campo]: valor }
            }
          : prev
      );
    } else {
      setFormRelatorioBimestral((prev) =>
        prev
          ? {
              ...prev,
              escola: campo === 'escola' ? valor : prev.escola,
              cabecalho: { ...prev.cabecalho, [campo]: valor }
            }
          : prev
      );
    }
    setTemAlteracoes(true);
  };

  const labelBotaoSalvar =
    abaEfetiva === 'estudo_caso'
      ? 'Salvar Estudo de Caso'
      : abaEfetiva === 'paee'
      ? 'Salvar PAEE'
      : abaEfetiva === 'acolhimento'
      ? 'Salvar Acolhimento'
      : abaEfetiva === 'pei'
      ? 'Salvar PEI'
      : 'Salvar Relatório Bimestral';

  const listaRecentesAtiva =
    abaEfetiva === 'estudo_caso'
      ? documentosEstudoCaso
      : abaEfetiva === 'paee'
      ? documentosPaee
      : abaEfetiva === 'acolhimento'
      ? documentosAcolhimento
      : abaEfetiva === 'pei'
      ? documentosPei
      : documentosRelatorioBimestral;

  const assinaturaAtual: any =
    abaEfetiva === 'estudo_caso'
      ? formEstudoCaso?.assinaturas
      : abaEfetiva === 'paee'
      ? formPaee?.assinaturas
      : abaEfetiva === 'acolhimento'
      ? formAcolhimento?.assinaturas
      : abaEfetiva === 'pei'
      ? formPei?.assinaturas
      : formRelatorioBimestral?.assinaturas;

  const atualizarAssinaturaComum = (
    campo: 'diretor' | 'coordenadorGestaoPedagogica' | 'professorEspecializado' | 'responsavelLegal' | 'dataDocumento',
    valor: string
  ) => {
    if (abaEfetiva === 'estudo_caso') {
      if (campo !== 'responsavelLegal') {
        atualizarAssinaturaEstudo(campo, valor);
      }
    } else if (abaEfetiva === 'paee') {
      atualizarAssinaturaPaee(campo, valor);
    } else if (abaEfetiva === 'acolhimento') {
      atualizarAssinaturaAcolhimento(campo, valor);
    } else if (abaEfetiva === 'pei') {
      if (campo !== 'responsavelLegal') {
        atualizarAssinaturaPei(campo, valor);
        if (campo === 'professorEspecializado') {
          atualizarCampoPei('professorEspecializado', valor);
        }
      }
    } else {
      atualizarAssinaturaRelatorio(campo, valor);
    }
  };

  const professoresDaTurmaSelecionada = useMemo(() => {
    if (!alunoSelecionado) return [];
    return buscarProfessoresDaTurma(alunoSelecionado.turma, alunoSelecionado.turmaChave, participantes);
  }, [alunoSelecionado, participantes]);

  const disciplinasSugeridasPei = useMemo(() => {
    const set = new Set<string>();
    for (const p of professoresDaTurmaSelecionada) {
      if (p.disciplina) {
        p.disciplina
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean)
          .forEach((d) => set.add(d));
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [professoresDaTurmaSelecionada]);

  return (
    <div className="max-w-[1480px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* Cabeçalho Principal do Módulo AEE */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-4 sm:px-6 sm:py-5 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6 text-cyan-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                  {acessoCompletoAee
                    ? 'Módulo AEE · Educação Especial'
                    : 'PEI · Plano Educacional Individualizado'}
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-400/20 text-cyan-200 border border-cyan-400/30">
                  {acessoCompletoAee ? 'Prof AEE · CGPG · Vice · Direção' : 'Professor Regente · Bimestral'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-blue-200/90 mt-0.5">
                E. E. Prof. Clóvis de Lucca · Unidade Regional de Ensino – São Bernardo do Campo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={carregarContexto}
              disabled={carregando}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Barra de Documentos (Ordem Oficial SEDUC-SP) + Seletor de Bimestre */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            {/* Documentos: Equipe AEE vê os 5 na ordem oficial; Professores veem EXCLUSIVAMENTE o PEI */}
            {acessoCompletoAee ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAbaDocumento('estudo_caso');
                    setConfirmarExclusao(false);
                    setPainelMigracaoAberto(false);
                  }}
                  title="1ª etapa (Anual · 1 vez por ano) — Diagnóstico inicial do estudante"
                  className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    abaEfetiva === 'estudo_caso'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>1. Estudo de Caso</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      abaEfetiva === 'estudo_caso'
                        ? 'bg-cyan-400/20 text-cyan-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {documentosEstudoCaso.length} (Anual)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAbaDocumento('paee');
                    setConfirmarExclusao(false);
                    setPainelMigracaoAberto(false);
                  }}
                  title="2ª etapa (Bimestral) — Plano de Atendimento Educacional Especializado"
                  className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    abaEfetiva === 'paee'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>2. PAEE</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      abaEfetiva === 'paee' ? 'bg-cyan-400/20 text-cyan-200' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {totalPaeesNoBimestre} ({bimestre})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAbaDocumento('acolhimento');
                    setConfirmarExclusao(false);
                    setPainelMigracaoAberto(false);
                  }}
                  title="3ª etapa (Bimestral) — Acolhimento e alinhamento inicial com a família"
                  className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    abaEfetiva === 'acolhimento'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <HeartHandshake className="w-4 h-4" />
                  <span>3. Acolhimento</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      abaEfetiva === 'acolhimento'
                        ? 'bg-cyan-400/20 text-cyan-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {totalAcolhimentosNoBimestre} ({bimestre})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAbaDocumento('relatorio_bimestral');
                    setConfirmarExclusao(false);
                    setPainelMigracaoAberto(false);
                  }}
                  title="4ª etapa (Fim de cada bimestre) — Retorno bimestral aos pais/responsáveis"
                  className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    abaEfetiva === 'relatorio_bimestral'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>4. Relatório Bimestral</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      abaEfetiva === 'relatorio_bimestral'
                        ? 'bg-cyan-400/20 text-cyan-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {totalRelatoriosBimestraisNoBimestre} ({bimestre})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    (window as any).__documentosInitialSubtab = 'pei';
                    if (typeof (window as any).switchTab === 'function') {
                      (window as any).switchTab('documentos');
                    }
                    window.dispatchEvent(new CustomEvent('clovis-documentos-subtab', { detail: { subtab: 'pei' } }));
                  }}
                  title="O PEI foi movido para o módulo Documentos"
                  className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 transition cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>PEI em Documentos ({totalPeisNoBimestre})</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-slate-600">
                  O PEI agora fica no módulo <strong>Documentos</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    (window as any).__documentosInitialSubtab = 'pei';
                    if (typeof (window as any).switchTab === 'function') {
                      (window as any).switchTab('documentos');
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800 cursor-pointer"
                >
                  Abrir PEI em Documentos
                </button>
              </div>
            )}

            {/* Seletor Bimestral (oculto no Estudo de Caso que é anual) */}
            {abaEfetiva === 'estudo_caso' ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                  <Calendar className="w-3.5 h-3.5 text-amber-700" />
                  <span>Documento Anual · 1 vez por ano</span>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-700" />
                  Bimestre:
                </span>
                <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 gap-1">
                  {BIMESTRES_AEE.map((b) => {
                    const ativo = bimestre === b.key;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => handleTrocarBimestre(b.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          ativo
                            ? 'bg-blue-900 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {acessoCompletoAee && (
            <p className="text-[11px] text-slate-500 font-medium">
              <strong className="text-slate-700">Fluxo oficial AEE:</strong> 1. Estudo de Caso (anual) → 2. PAEE (bimestral) → 3. Acolhimento (família) → 4. Relatório Bimestral (fechamento). O PEI dos professores regentes fica no módulo <strong>Documentos</strong> e seus registros continuam disponíveis para migração no Relatório Bimestral.
            </p>
          )}
        </div>
      </div>

      {erroCarga && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 flex items-center gap-3 text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{erroCarga}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUNA ESQUERDA: SELETOR DE ESTUDANTES AEE COM STATUS */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden lg:sticky lg:top-4">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-700" />
                <span>Estudantes AEE</span>
              </h2>
              <span className="text-[11px] font-bold text-slate-500">
                {listaAlunosFiltrada.length} exibido(s)
              </span>
            </div>

            {acessoCompletoAee && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setApenasAee(true)}
                  className={`py-1.5 px-2 rounded-lg transition cursor-pointer ${
                    apenasAee ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  AEE ({alunosAEE.length})
                </button>
                <button
                  type="button"
                  onClick={() => setApenasAee(false)}
                  className={`py-1.5 px-2 rounded-lg transition cursor-pointer ${
                    !apenasAee ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todos ({todosAlunosAtivos.length})
                </button>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaAluno}
                onChange={(e) => setBuscaAluno(e.target.value)}
                placeholder="Buscar por nome, turma ou RA..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition"
              />
            </div>
          </div>

          <div className="max-h-[420px] lg:max-h-[calc(100vh-300px)] overflow-y-auto divide-y divide-slate-100">
            {carregando ? (
              <div className="p-8 text-center text-slate-500 text-xs flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
                <span>Carregando estudantes AEE...</span>
              </div>
            ) : listaAlunosFiltrada.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-600">
                  {apenasAee
                    ? 'Nenhum estudante marcado como AEE encontrado.'
                    : 'Nenhum estudante encontrado com este filtro.'}
                </p>
                {acessoCompletoAee && apenasAee && todosAlunosAtivos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setApenasAee(false)}
                    className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    Ver todos os {todosAlunosAtivos.length} estudantes ativos
                  </button>
                )}
              </div>
            ) : (
              listaAlunosFiltrada.map((al) => {
                const selecionado = alunoSelecionado?.ra === al.ra;
                return (
                  <button
                    key={al.ra}
                    type="button"
                    onClick={() => carregarFormulariosDoAluno(al, bimestre)}
                    className={`w-full text-left px-4 py-3 transition space-y-1.5 cursor-pointer ${
                      selecionado
                        ? 'bg-blue-50/90 border-l-4 border-l-blue-700'
                        : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs font-bold truncate ${
                          selecionado ? 'text-blue-950' : 'text-slate-800'
                        }`}
                      >
                        {al.nome}
                      </p>
                      {al.aee && (
                        <span className="shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200">
                          AEE
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 truncate">
                          {al.turma || 'Sem turma'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono truncate">{al.ra}</span>
                      </div>

                      {/* Indicadores (Anual para Estudo de Caso; 1B-4B para documentos bimestrais) */}
                      {abaEfetiva === 'estudo_caso' ? (
                        (() => {
                          const salvoAnual = Boolean(buscarEstudoCasoSalvo(al.ra));
                          return (
                            <span
                              title={`Estudo de Caso (Anual): ${salvoAnual ? 'Realizado' : 'Pendente'}`}
                              className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                                salvoAnual
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                  : 'bg-amber-50 text-amber-700 border-amber-300'
                              }`}
                            >
                              {salvoAnual ? 'Realizado' : 'Pendente'}
                            </span>
                          );
                        })()
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          {BIMESTRES_AEE.map((b) => {
                            const peisBim = abaEfetiva === 'pei' ? buscarPeisSalvos(b.key, al.ra) : [];
                            const salvoNoBim =
                              abaEfetiva === 'paee'
                                ? Boolean(buscarPaeeSalvo(b.key, al.ra))
                                : abaEfetiva === 'acolhimento'
                                ? Boolean(buscarAcolhimentoSalvo(b.key, al.ra))
                                : abaEfetiva === 'pei'
                                ? peisBim.length > 0
                                : Boolean(buscarRelatorioBimestralSalvo(b.key, al.ra));
                            const isBimAtual = bimestre === b.key;
                            const nomeDocLabel =
                              abaEfetiva === 'paee'
                                ? 'PAEE'
                                : abaEfetiva === 'acolhimento'
                                ? 'Acolhimento'
                                : abaEfetiva === 'pei'
                                ? `PEI (${peisBim.length} salvo(s))`
                                : 'Relatório Bimestral';
                            return (
                              <span
                                key={b.key}
                                title={`${nomeDocLabel} ${b.label}: ${salvoNoBim ? 'Salvo' : 'Pendente'}`}
                                className={`text-[9px] font-extrabold px-1 py-0.5 rounded border ${
                                  salvoNoBim
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                    : isBimAtual
                                    ? 'bg-amber-50 text-amber-700 border-amber-300'
                                    : 'bg-slate-50 text-slate-400 border-slate-200'
                                }`}
                              >
                                {b.curto}
                                {abaEfetiva === 'pei' && peisBim.length > 1 ? `·${peisBim.length}` : ''}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* COLUNA DIREITA: FORMULÁRIO ATIVO */}
        <section className="lg:col-span-8 xl:col-span-9">
          {!alunoSelecionado ||
          (abaEfetiva === 'estudo_caso' && !formEstudoCaso) ||
          (abaEfetiva === 'paee' && !formPaee) ||
          (abaEfetiva === 'acolhimento' && !formAcolhimento) ||
          (abaEfetiva === 'relatorio_bimestral' && !formRelatorioBimestral) ||
          (abaEfetiva === 'pei' && !formPei) ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-10 sm:p-14 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                <img
                  src="/brasao-sp.png"
                  alt="Brasão Estado de São Paulo"
                  className="w-11 h-12 object-contain"
                />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {abaEfetiva === 'estudo_caso'
                    ? 'Estudo de Caso · Documento Anual'
                    : abaEfetiva === 'paee'
                    ? `PAEE · ${formatarBimestreLabel(bimestre)}`
                    : abaEfetiva === 'acolhimento'
                    ? `Relatório de Acolhimento · ${formatarBimestreLabel(bimestre)}`
                    : abaEfetiva === 'pei'
                    ? `PEI · Plano Educacional Individualizado (${formatarBimestreLabel(bimestre)})`
                    : `Relatório Bimestral · ${formatarBimestreLabel(bimestre)}`}
                </h2>
                <p className="text-sm text-slate-500">
                  {abaEfetiva === 'estudo_caso'
                    ? 'Selecione um estudante AEE na lista ao lado para preencher o Estudo de Caso anual. O documento é preenchido uma vez por ano e fica registrado no dossiê do estudante.'
                    : abaEfetiva === 'pei'
                    ? `Selecione um estudante AEE na lista ao lado para preencher o PEI do ${formatarBimestreLabel(
                        bimestre
                      )} do seu componente curricular. Os nomes de assinatura são preenchidos pelo sistema e o PEI fica marcado no dossiê do estudante.`
                    : `Selecione um estudante AEE na lista ao lado para preencher o documento do ${formatarBimestreLabel(
                        bimestre
                      )}. Os nomes do Diretor, CGPG, Professor AEE, professores da turma (pelo horário escolar) e responsável legal são preenchidos automaticamente.`}
                </p>
              </div>

              {/* Lista rápida dos documentos recentes do tipo selecionado */}
              {listaRecentesAtiva.length > 0 && (
                <div className="pt-4 border-t border-slate-100 max-w-xl mx-auto text-left">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    {abaEfetiva === 'estudo_caso'
                      ? 'Estudos de Caso salvos recentemente'
                      : abaEfetiva === 'paee'
                      ? 'Documentos PAEE salvos recentemente'
                      : abaEfetiva === 'acolhimento'
                      ? 'Relatórios de Acolhimento salvos recentemente'
                      : abaEfetiva === 'pei'
                      ? 'PEIs salvos recentemente'
                      : 'Relatórios Bimestrais salvos recentemente'}
                  </p>
                  <div className="space-y-2">
                    {listaRecentesAtiva.slice(0, 6).map((docItem: any) => {
                      const nomeExib =
                        docItem.nomeCompleto || docItem.nomeAluno || docItem.nomeEstudante || 'Estudante';
                      const turmaExib = docItem.turma || docItem.serieAno || docItem.anoSerie || '';
                      const bimDoc: BimestreAee = docItem.bimestre || '1B';
                      const alMatch =
                        alunosAEE.find((a) => a.ra === docItem.raAluno) ||
                        todosAlunosAtivos.find((a) => a.ra === docItem.raAluno) || {
                          ra: docItem.raAluno,
                          nome: nomeExib,
                          turma: turmaExib,
                          turmaChave: extrairChaveTurmaClient(turmaExib),
                          segmento: '',
                          dataNascimento: docItem.dataNascimento || '',
                          sexo: docItem.sexo || '',
                          turno: docItem.turno || 'Integral (PEI 9h)',
                          responsavel: docItem.responsaveis || docItem.assinaturas?.responsavelLegal || '',
                          endereco: docItem.enderecoResidencial || '',
                          telefone: docItem.telefone || '',
                          aee: true,
                          infoAEE: '',
                          tutor: ''
                        };
                      return (
                        <div
                          key={docItem.chaveDocumento}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-xs font-bold text-slate-800 truncate">{nomeExib}</p>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                                {abaEfetiva === 'estudo_caso' ? 'Anual' : formatarBimestreLabel(bimDoc)}
                              </span>
                              {abaEfetiva === 'pei' && docItem.componenteCurricular && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 truncate">
                                  {docItem.componenteCurricular}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {turmaExib || 'Sem turma'}
                              {abaEfetiva === 'pei' && docItem.professorRegente
                                ? ` · Prof. ${docItem.professorRegente}`
                                : ''}{' '}
                              · Atualizado em {formatarHoraAtualizacao(docItem.updatedAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (abaEfetiva !== 'estudo_caso') setBimestre(bimDoc);
                                carregarFormulariosDoAluno(
                                  alMatch,
                                  abaEfetiva === 'estudo_caso' ? bimestre : bimDoc,
                                  abaEfetiva === 'pei' ? docItem.chaveDocumento : undefined
                                );
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
                            >
                              Abrir
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                abaEfetiva === 'estudo_caso'
                                  ? exportarEstudoDeCasoPDF(docItem)
                                  : abaEfetiva === 'paee'
                                  ? exportarPaeePDF(docItem)
                                  : abaEfetiva === 'acolhimento'
                                  ? exportarAcolhimentoPDF(docItem)
                                  : abaEfetiva === 'pei'
                                  ? exportarPeiPDF(docItem)
                                  : exportarRelatorioBimestralPDF(docItem)
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              PDF
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* BARRA FIXA DE AÇÕES */}
              <div className="sticky top-2 z-20 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900 truncate">
                      {alunoSelecionado.nome}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                      {alunoSelecionado.turma || 'Sem turma'}
                    </span>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                      {abaEfetiva === 'estudo_caso' ? 'Anual' : formatarBimestreLabel(bimestre)}
                    </span>
                    {temAlteracoes ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        Alterações não salvas
                      </span>
                    ) : existeNoBancoAtual ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        Salvo{' '}
                        {docAtualMeta?.updatedAt ? `(${formatarHoraAtualizacao(docAtualMeta.updatedAt)})` : ''}
                      </span>
                    ) : null}
                  </div>
                  {docAtualMeta?.updatedBy && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Última edição por <strong>{docAtualMeta.updatedBy}</strong> · Marcado no dossiê do estudante
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Botão unificado de Migração entre documentos */}
                  {usuarioAtual.roleNorm !== 'SUPERVISOR_ENSINO' && fontesMigracaoDisponiveis.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPainelMigracaoAberto((v) => !v)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        painelMigracaoAberto
                          ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                          : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-200'
                      }`}
                      title="Migrar informações que se repetem de outros relatórios já salvos para este estudante"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Migrar dados</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-extrabold ${
                          painelMigracaoAberto ? 'bg-white/20 text-white' : 'bg-indigo-200/80 text-indigo-950'
                        }`}
                      >
                        {fontesMigracaoDisponiveis.length}
                      </span>
                    </button>
                  )}

                  {usuarioAtual.roleNorm !== 'SUPERVISOR_ENSINO' && !(abaEfetiva === 'pei' && !podeEditarPeiAtual) && (
                    <button
                      type="button"
                      onClick={() => salvarDocumentoAtual(false)}
                      disabled={salvando}
                      className="px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-60"
                    >
                      {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{labelBotaoSalvar}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      usuarioAtual.roleNorm !== 'SUPERVISOR_ENSINO' && temAlteracoes && !(abaEfetiva === 'pei' && !podeEditarPeiAtual)
                        ? salvarDocumentoAtual(true)
                        : handleExportarPdfApenas()
                    }
                    disabled={salvando || exportandoPdf}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-60"
                  >
                    {exportandoPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {usuarioAtual.roleNorm !== 'SUPERVISOR_ENSINO' && temAlteracoes && !(abaEfetiva === 'pei' && !podeEditarPeiAtual)
                        ? 'Salvar e Exportar PDF'
                        : 'Exportar PDF'}
                    </span>
                  </button>

                  {usuarioAtual.roleNorm !== 'SUPERVISOR_ENSINO' &&
                    existeNoBancoAtual &&
                    !confirmarExclusao &&
                    !(abaEfetiva === 'pei' && !podeEditarPeiAtual) && (
                      <button
                        type="button"
                        onClick={() => setConfirmarExclusao(true)}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        title="Excluir documento salvo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}

                  {confirmarExclusao && (
                    <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-xl">
                      <span className="text-[11px] font-bold text-rose-800">Excluir?</span>
                      <button
                        type="button"
                        onClick={handleExcluirDocumentoAtual}
                        disabled={excluindo}
                        className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {excluindo ? '...' : 'Sim'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmarExclusao(false)}
                        className="px-2 py-1 rounded-lg bg-white text-slate-600 border border-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* PAINEL DE MIGRAÇÃO ENTRE DOCUMENTOS DO ESTUDANTE */}
              {painelMigracaoAberto && fontesMigracaoDisponiveis.length > 0 && (
                <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200 shadow-xs p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                        <ArrowRightLeft className="w-4 h-4 text-indigo-700" />
                        <span>Migrar informações já preenchidas para este documento</span>
                      </p>
                      <p className="text-[11px] text-indigo-900/75 mt-0.5">
                        Reaproveite campos em comum (dados, elegibilidade, nível de apoio, sínteses, recursos e metas) sem redigitar.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex bg-white border border-indigo-200 rounded-xl p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setModoMigracao('preencher_vazios')}
                          className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                            modoMigracao === 'preencher_vazios'
                              ? 'bg-indigo-700 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Só campos vazios
                        </button>
                        <button
                          type="button"
                          onClick={() => setModoMigracao('substituir')}
                          className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                            modoMigracao === 'substituir'
                              ? 'bg-amber-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Substituir existentes
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPainelMigracaoAberto(false)}
                        className="p-1.5 rounded-lg text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                        title="Fechar painel de migração"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {fontesMigracaoDisponiveis.map((fonte) => (
                      <button
                        key={fonte.id}
                        type="button"
                        onClick={fonte.executar}
                        className={`text-left p-3 rounded-xl border transition cursor-pointer flex items-start justify-between gap-3 ${
                          fonte.destaque
                            ? 'bg-white border-indigo-300 ring-1 ring-indigo-200 hover:bg-indigo-50/40'
                            : 'bg-white/90 border-slate-200 hover:border-indigo-300 hover:bg-white'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900">
                              {fonte.badge}
                            </span>
                            <span className="text-xs font-extrabold text-slate-900">{fonte.titulo}</span>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-snug">{fonte.descricao}</p>
                        </div>
                        <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-700 text-white">
                          Migrar
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* BARRA DE SELEÇÃO DE PEIs DO ESTUDANTE NO BIMESTRE (múltiplos professores/componentes) */}
              {abaEfetiva === 'pei' && formPei && (
                <div className="bg-white rounded-2xl border border-indigo-200/80 shadow-xs px-4 py-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-indigo-950">
                      PEIs registrados para {alunoSelecionado.nome} ({formatarBimestreLabel(bimestre)}):{' '}
                      <span className="text-indigo-700">{peisDoAlunoNoBimestre.length}</span>
                    </p>
                    <button
                      type="button"
                      onClick={iniciarNovoPei}
                      className="px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Novo PEI (Outro Componente/Professor)</span>
                    </button>
                  </div>

                  {peisDoAlunoNoBimestre.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {peisDoAlunoNoBimestre.map((p) => {
                        const ativo = formPei.chaveDocumento === p.chaveDocumento;
                        return (
                          <button
                            key={p.chaveDocumento}
                            type="button"
                            onClick={() => {
                              setFormPei(p);
                              setConfirmarExclusao(false);
                              setTemAlteracoes(false);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              ativo
                                ? 'bg-blue-900 text-white border-blue-900 shadow-2xs'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                            }`}
                          >
                            {p.componenteCurricular || 'Sem componente'} · {p.professorRegente || 'Prof.'}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {!podeEditarPeiAtual && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                      <span>
                        Você está visualizando o PEI de <strong>{formPei.professorRegente}</strong> (
                        {formPei.componenteCurricular}). Você pode exportar o PDF ou criar o seu próprio PEI.
                      </span>
                      <button
                        type="button"
                        onClick={iniciarNovoPei}
                        className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Criar meu PEI
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* FOLHA DO DOCUMENTO OFICIAL */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-8 space-y-8">
                {/* Cabeçalho Institucional SEDUC-SP (Compartilhado) */}
                <div className="border-b border-slate-200 pb-5">
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src="/brasao-sp.png"
                      alt="Brasão do Estado de São Paulo"
                      className="w-16 h-[72px] object-contain shrink-0"
                    />
                    <div className="text-center flex-1">
                      <p className="text-sm font-extrabold text-slate-900 tracking-wide">
                        GOVERNO DO ESTADO DE SÃO PAULO
                      </p>
                      <p className="text-xs font-extrabold text-slate-800">SECRETARIA DA EDUCAÇÃO</p>
                      <p className="text-xs font-bold text-slate-800 mt-0.5">{cabecalhoAtual.unidadeRegional}</p>
                      <p className="text-xs font-bold text-slate-700">{cabecalhoAtual.escola}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Endereço: {cabecalhoAtual.endereco}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditarCabecalho((v) => !v)}
                      className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>Cabeçalho</span>
                      {editarCabecalho ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {editarCabecalho && (
                    <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Unidade Regional de Ensino
                        </label>
                        <input
                          type="text"
                          value={cabecalhoAtual.unidadeRegional}
                          onChange={(e) => atualizarCabecalhoAtual('unidadeRegional', e.target.value)}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Escola</label>
                        <input
                          type="text"
                          value={cabecalhoAtual.escola}
                          onChange={(e) => atualizarCabecalhoAtual('escola', e.target.value)}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Endereço e CEP</label>
                        <input
                          type="text"
                          value={cabecalhoAtual.endereco}
                          onChange={(e) => atualizarCabecalhoAtual('endereco', e.target.value)}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  )}

                  <h2 className="text-center text-base sm:text-lg font-extrabold text-slate-900 mt-5 tracking-tight">
                    {abaEfetiva === 'estudo_caso'
                      ? 'ESTUDO DE CASO'
                      : abaEfetiva === 'paee'
                      ? 'PLANO DE ATENDIMENTO EDUCACIONAL ESPECIALIZADO / PAEE'
                      : abaEfetiva === 'acolhimento'
                      ? 'RELATÓRIO DE ACOLHIMENTO'
                      : abaEfetiva === 'pei'
                      ? 'PLANO EDUCACIONAL INDIVIDUALIZADO – PEI'
                      : 'RELATÓRIO DE ORIENTAÇÃO E RETORNO BIMESTRAL AOS PAIS OU RESPONSÁVEIS SOBRE O PLANO DE ATENDIMENTO EDUCACIONAL ESPECIALIZADO - PAEE'}
                  </h2>
                  {abaEfetiva === 'relatorio_bimestral' && (
                    <p className="text-center text-xs sm:text-sm font-bold text-slate-700 mt-1">
                      Alinhamento bimestral com a família
                    </p>
                  )}
                  <p className="text-center text-xs font-semibold text-blue-800 mt-1">
                    {abaEfetiva === 'estudo_caso'
                      ? 'Documento Anual (1 vez por ano)'
                      : formatarBimestreLabel(bimestre)}
                  </p>
                </div>

                {/* ================= FORMULÁRIO 0: ESTUDO DE CASO (ANUAL) ================= */}
                {abaEfetiva === 'estudo_caso' && formEstudoCaso && (
                  <>
                    {/* SEÇÃO I */}
                    <div className="space-y-4">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          I - Das informações Gerais do Estudante:
                        </h3>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Nome do estudante:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.nomeEstudante}
                            onChange={(e) => atualizarCampoEstudo('nomeEstudante', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Data de nascimento:</label>
                          <input
                            type="date"
                            value={formEstudoCaso.dataNascimento}
                            onChange={(e) => {
                              const novaData = e.target.value;
                              atualizarCampoEstudo('dataNascimento', novaData);
                              const idadeCalc = calcularIdadeStr(novaData);
                              if (idadeCalc) atualizarCampoEstudo('idade', idadeCalc);
                            }}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Idade:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.idade}
                            onChange={(e) => atualizarCampoEstudo('idade', e.target.value)}
                            placeholder="Ex: 14 anos"
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>

                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Escola:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.escola}
                            onChange={(e) => atualizarCampoEstudo('escola', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Ano/série:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.anoSerie}
                            onChange={(e) => atualizarCampoEstudo('anoSerie', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Turno:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.turno}
                            onChange={(e) => atualizarCampoEstudo('turno', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>

                        <div className="md:col-span-12">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Endereço residencial:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.enderecoResidencial}
                            onChange={(e) => atualizarCampoEstudo('enderecoResidencial', e.target.value)}
                            placeholder="Rua, número, bairro, cidade..."
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>

                        <div className="md:col-span-7">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Responsáveis:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.responsaveis}
                            onChange={(e) => atualizarCampoEstudo('responsaveis', e.target.value)}
                            placeholder="Nome da mãe, pai ou responsável legal"
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-5">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Telefone:</label>
                          <input
                            type="text"
                            value={formEstudoCaso.telefone}
                            onChange={(e) => atualizarCampoEstudo('telefone', e.target.value)}
                            placeholder="(11) 99999-9999"
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>

                        <div className="md:col-span-12">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Em caso de emergência, a quem contatar? (nome / telefone / WhatsApp / outros):
                          </label>
                          <input
                            type="text"
                            value={formEstudoCaso.contatoEmergencia}
                            onChange={(e) => atualizarCampoEstudo('contatoEmergencia', e.target.value)}
                            placeholder="Nome, parentesco e telefone/WhatsApp para emergência"
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-2">
                        <p className="text-xs font-bold text-slate-800">
                          Estudante elegível aos serviços da Educação Especial:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {ESTUDO_CASO_ELEGIBILIDADE.map((op) => {
                            const marcado = formEstudoCaso.elegibilidade.includes(op);
                            return (
                              <label
                                key={op}
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                                  marcado
                                    ? 'bg-blue-50 border-blue-400 text-blue-950'
                                    : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={marcado}
                                  onChange={() => toggleItemEstudo('elegibilidade', op)}
                                  className="w-4 h-4 rounded accent-blue-800 cursor-pointer"
                                />
                                <span>{op}</span>
                              </label>
                            );
                          })}
                        </div>
                        {formEstudoCaso.elegibilidade.includes('Outros') && (
                          <input
                            type="text"
                            value={formEstudoCaso.elegibilidadeOutros}
                            onChange={(e) => atualizarCampoEstudo('elegibilidadeOutros', e.target.value)}
                            placeholder="Especificar Outros..."
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        )}
                      </div>
                    </div>

                    {/* SEÇÃO II */}
                    <div className="space-y-3.5">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          II - Identificação do Nível de Apoio:
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {ESTUDO_CASO_NIVEIS_APOIO.map((nv) => {
                          const ativo = formEstudoCaso.nivelApoio === nv.value;
                          return (
                            <button
                              key={nv.value}
                              type="button"
                              onClick={() => atualizarCampoEstudo('nivelApoio', ativo ? '' : nv.value)}
                              className={`text-left p-4 rounded-xl border transition cursor-pointer space-y-1.5 ${
                                ativo
                                  ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-300'
                                  : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/70'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-slate-900">{nv.titulo}</span>
                                <span
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                    ativo ? 'bg-blue-900 border-blue-900 text-white' : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {ativo && <Check className="w-2.5 h-2.5" />}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 leading-relaxed">{nv.resumo}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* SEÇÃO III */}
                    <div className="space-y-3">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          III - Informações Coletadas do/ sobre o Estudante:
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500">
                        Interesses, amizades, atividades preferidas e desafiadoras, formas de expressar necessidades, pedido de ajuda aos professores e satisfação com os apoios disponíveis.
                      </p>
                      <textarea
                        rows={5}
                        value={formEstudoCaso.informacoesSobreEstudante}
                        onChange={(e) => atualizarCampoEstudo('informacoesSobreEstudante', e.target.value)}
                        placeholder="Registre as informações coletadas junto ao estudante ou sobre sua vivência escolar..."
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                      />
                    </div>

                    {/* SEÇÃO IV */}
                    <div className="space-y-3">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          IV - Informações Coletadas da/ sobre a Escola:
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500">
                        Participação nos espaços e atividades, percepção dos professores regentes sobre desempenho, potencialidades e desafios, envolvimento afetivo/social da turma e barreiras comunicacionais, arquitetônicas ou atitudinais.
                      </p>
                      <textarea
                        rows={5}
                        value={formEstudoCaso.informacoesSobreEscola}
                        onChange={(e) => atualizarCampoEstudo('informacoesSobreEscola', e.target.value)}
                        placeholder="Registre as observações dos professores, equipe escolar e barreiras identificadas..."
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                      />
                    </div>

                    {/* SEÇÃO V */}
                    <div className="space-y-4">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          V - Informações Coletadas da/ sobre a Família e/ou Responsáveis:
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500">
                        Participação familiar na escola, expectativas de escolarização e futuro profissional, autorregulação emocional, estratégias adotadas em casa e particularidades cotidianas (alimentação, higiene, comunicação, habilidades sociais).
                      </p>
                      <textarea
                        rows={5}
                        value={formEstudoCaso.informacoesSobreFamilia}
                        onChange={(e) => atualizarCampoEstudo('informacoesSobreFamilia', e.target.value)}
                        placeholder="Registre o relato da família/responsáveis..."
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                      />

                      {/* Acompanhamentos Clínicos/Terapêuticos */}
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-extrabold text-slate-800">
                              Acompanhamento Clínico ou Terapêutico (Fonoaudiologia, Psicologia, TO, etc.)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Informe especialidade, profissional, contato, local, horário e dias da semana.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={adicionarAcompanhamentoClinico}
                            className="px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar acompanhamento</span>
                          </button>
                        </div>

                        {formEstudoCaso.acompanhamentosClinicos.length === 0 ? (
                          <p className="text-xs text-slate-500 italic">
                            Nenhum acompanhamento clínico/terapêutico cadastrado ainda.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {formEstudoCaso.acompanhamentosClinicos.map((ac, idx) => (
                              <div
                                key={idx}
                                className="p-3 rounded-xl bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 relative"
                              >
                                <input
                                  type="text"
                                  value={ac.especialidade}
                                  onChange={(e) =>
                                    atualizarAcompanhamentoClinico(idx, 'especialidade', e.target.value)
                                  }
                                  placeholder="Especialidade"
                                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                />
                                <input
                                  type="text"
                                  value={ac.profissional}
                                  onChange={(e) =>
                                    atualizarAcompanhamentoClinico(idx, 'profissional', e.target.value)
                                  }
                                  placeholder="Profissional"
                                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                />
                                <input
                                  type="text"
                                  value={ac.contato}
                                  onChange={(e) => atualizarAcompanhamentoClinico(idx, 'contato', e.target.value)}
                                  placeholder="Contato / Tel"
                                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                />
                                <input
                                  type="text"
                                  value={ac.local}
                                  onChange={(e) => atualizarAcompanhamentoClinico(idx, 'local', e.target.value)}
                                  placeholder="Local / Clínica"
                                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                />
                                <input
                                  type="text"
                                  value={ac.horario}
                                  onChange={(e) => atualizarAcompanhamentoClinico(idx, 'horario', e.target.value)}
                                  placeholder="Horário"
                                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                />
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={ac.diasSemana}
                                    onChange={(e) =>
                                      atualizarAcompanhamentoClinico(idx, 'diasSemana', e.target.value)
                                    }
                                    placeholder="Dias da semana"
                                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => removerAcompanhamentoClinico(idx)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                    title="Remover"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="pt-3 border-t border-slate-200/80 space-y-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs font-bold text-slate-800">
                              A Escola poderá contatar os profissionais que atendem o estudante?
                            </span>
                            <div className="flex items-center gap-2">
                              {(['SIM', 'NÃO'] as const).map((op) => {
                                const ativo = formEstudoCaso.autorizaContatoProfissionais === op;
                                return (
                                  <button
                                    key={op}
                                    type="button"
                                    onClick={() =>
                                      atualizarCampoEstudo('autorizaContatoProfissionais', ativo ? '' : op)
                                    }
                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                      ativo
                                        ? 'bg-blue-900 text-white border-blue-900'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {op}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Especificar (profissionais autorizados / observações):
                              </label>
                              <input
                                type="text"
                                value={formEstudoCaso.especificarAutorizacaoContato}
                                onChange={(e) =>
                                  atualizarCampoEstudo('especificarAutorizacaoContato', e.target.value)
                                }
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                E-mail para contato:
                              </label>
                              <input
                                type="email"
                                value={formEstudoCaso.emailContatoProfissionais}
                                onChange={(e) =>
                                  atualizarCampoEstudo('emailContatoProfissionais', e.target.value)
                                }
                                placeholder="contato@clinica.com.br"
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                              />
                            </div>
                          </div>

                          {formEstudoCaso.autorizaContatoProfissionais === 'NÃO' && (
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Se não, justificar:
                              </label>
                              <input
                                type="text"
                                value={formEstudoCaso.justificativaNaoContato}
                                onChange={(e) =>
                                  atualizarCampoEstudo('justificativaNaoContato', e.target.value)
                                }
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* SEÇÃO VI */}
                    <div className="space-y-4">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          VI - Informações coletadas pelo Professor Especializado da Educação Especial durante o Estudo de Caso:
                        </h3>
                      </div>

                      <div className="space-y-2.5">
                        <p className="text-xs font-bold text-slate-800">
                          Proficiência em leitura, escrita, Libras e Sistema Braille:
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                          {ESTUDO_CASO_NIVEIS_ALFABETIZACAO.map((nv) => {
                            const marcado = formEstudoCaso.proficienciaLeituraEscritaNivel.includes(nv);
                            return (
                              <label
                                key={nv}
                                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                                  marcado
                                    ? 'bg-blue-50 border-blue-400 text-blue-950'
                                    : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={marcado}
                                  onChange={() => toggleItemEstudo('proficienciaLeituraEscritaNivel', nv)}
                                  className="w-3.5 h-3.5 rounded accent-blue-800 cursor-pointer shrink-0"
                                />
                                <span className="truncate">{nv}</span>
                              </label>
                            );
                          })}
                        </div>
                        <textarea
                          rows={3}
                          value={formEstudoCaso.proficienciaLeituraEscritaRelato}
                          onChange={(e) =>
                            atualizarCampoEstudo('proficienciaLeituraEscritaRelato', e.target.value)
                          }
                          placeholder="Descreva o nível de proficiência em leitura, escrita, Libras e/ou Braille..."
                          className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">
                          Conhecimento sobre as quatro operações matemáticas e comportamentos repetitivos ou estereotipados:
                        </label>
                        <textarea
                          rows={3}
                          value={formEstudoCaso.operacoesMatematicasEComportamentos}
                          onChange={(e) =>
                            atualizarCampoEstudo('operacoesMatematicasEComportamentos', e.target.value)
                          }
                          placeholder="Adição, subtração, multiplicação, divisão; movimentos, sons ou padrões repetitivos e situações em que ocorrem..."
                          className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">
                          Hiperfoco e comunicação (fala oral, gestos, comunicação alternativa):
                        </label>
                        <textarea
                          rows={3}
                          value={formEstudoCaso.hiperfocoEComunicacao}
                          onChange={(e) => atualizarCampoEstudo('hiperfocoEComunicacao', e.target.value)}
                          placeholder="Temas/objetos de hiperfoco, facilidades e dificuldades de comunicação e uso de comunicação alternativa na rotina..."
                          className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">
                          Especificidades relacionadas ao desenvolvimento motor (coordenação fina ou ampla):
                        </label>
                        <textarea
                          rows={3}
                          value={formEstudoCaso.desenvolvimentoMotor}
                          onChange={(e) => atualizarCampoEstudo('desenvolvimentoMotor', e.target.value)}
                          placeholder="Especifique observações sobre coordenação motora fina ou ampla..."
                          className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">
                          Necessidade de recursos de acessibilidade (materiais ampliados, fonte maior, contraste visual, outros):
                        </label>
                        <textarea
                          rows={3}
                          value={formEstudoCaso.recursosAcessibilidade}
                          onChange={(e) => atualizarCampoEstudo('recursosAcessibilidade', e.target.value)}
                          placeholder="Em caso afirmativo, especifique os recursos de acessibilidade necessários..."
                          className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* ================= FORMULÁRIO 1: PAEE (BIMESTRAL) ================= */}
                {abaEfetiva === 'paee' && formPaee && (
                  <>
                    {/* SEÇÃO I */}
                    <div className="space-y-5">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">I - Informações do estudante</h3>
                      </div>

                      <div className="space-y-4">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                          1 - Dados pessoais e escolares
                        </p>

                        <div className="space-y-3">
                          <p className="text-xs font-bold text-slate-800">a) Identificação do estudante:</p>
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                            <div className="md:col-span-6">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Nome Completo
                              </label>
                              <input
                                type="text"
                                value={formPaee.nomeCompleto}
                                onChange={(e) => atualizarCampoPaee('nomeCompleto', e.target.value)}
                                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                              />
                            </div>
                            <div className="md:col-span-3">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Data de Nascimento
                              </label>
                              <input
                                type="date"
                                value={formPaee.dataNascimento}
                                onChange={(e) => atualizarCampoPaee('dataNascimento', e.target.value)}
                                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                              />
                            </div>
                            <div className="md:col-span-3">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Sexo</label>
                              <div className="flex items-center gap-2 h-[38px]">
                                {(['Feminino', 'Masculino'] as const).map((op) => {
                                  const ativo = formPaee.sexo === op;
                                  return (
                                    <button
                                      key={op}
                                      type="button"
                                      onClick={() => atualizarCampoPaee('sexo', ativo ? '' : op)}
                                      className={`flex-1 h-full rounded-xl text-xs font-bold border transition cursor-pointer ${
                                        ativo
                                          ? 'bg-blue-900 text-white border-blue-900'
                                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                      }`}
                                    >
                                      {op}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3 pt-2">
                          <p className="text-xs font-bold text-slate-800">b) Escolaridade</p>
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                            <div className="md:col-span-4">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Escola</label>
                              <input
                                type="text"
                                value={formPaee.escola}
                                onChange={(e) => atualizarCampoPaee('escola', e.target.value)}
                                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                              />
                            </div>
                            <div className="md:col-span-3">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Turno</label>
                              <input
                                type="text"
                                value={formPaee.turno}
                                onChange={(e) => atualizarCampoPaee('turno', e.target.value)}
                                placeholder="Ex: Integral (PEI 9h)"
                                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Turma</label>
                              <input
                                type="text"
                                value={formPaee.turma}
                                onChange={(e) => atualizarCampoPaee('turma', e.target.value)}
                                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                              />
                            </div>
                            <div className="md:col-span-3">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Ano de Escolaridade
                              </label>
                              <input
                                type="text"
                                value={formPaee.anoEscolaridade}
                                onChange={(e) => atualizarCampoPaee('anoEscolaridade', e.target.value)}
                                placeholder="Ex: 7º Ano do EF"
                                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 text-slate-800"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2.5 pt-2">
                          <p className="text-xs font-bold text-slate-800">
                            c) Estudante elegível aos serviços da Educação Especial
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {PAEE_OPCOES_ELEGIBILIDADE.map((op) => {
                              const marcado = formPaee.elegibilidade.includes(op);
                              return (
                                <label
                                  key={op}
                                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                                    marcado
                                      ? 'bg-blue-50 border-blue-400 text-blue-950'
                                      : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={marcado}
                                    onChange={() => toggleItemPaee('elegibilidade', op)}
                                    className="w-4 h-4 rounded accent-blue-800 cursor-pointer"
                                  />
                                  <span>{op}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-3 pt-2">
                          <p className="text-xs font-bold text-slate-800">d) Nível de Apoio</p>
                          <div className="flex flex-wrap gap-2">
                            {PAEE_NIVEIS_APOIO.map((nv) => {
                              const ativo = formPaee.nivelApoio === nv;
                              return (
                                <button
                                  key={nv}
                                  type="button"
                                  onClick={() => atualizarCampoPaee('nivelApoio', ativo ? '' : nv)}
                                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                    ativo
                                      ? 'bg-blue-900 text-white border-blue-900'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {nv}
                                </button>
                              );
                            })}
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">Observações:</label>
                            <textarea
                              rows={3}
                              value={formPaee.observacoesNivelApoio}
                              onChange={(e) => atualizarCampoPaee('observacoesNivelApoio', e.target.value)}
                              placeholder="Observações complementares sobre diagnóstico, CID, laudo ou nível de apoio..."
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* SEÇÃO II */}
                    <div className="space-y-3">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          II - Informações identificadas no Estudo de Caso
                        </h3>
                        {estudoDeCasoSalvoAluno && (
                          <button
                            type="button"
                            onClick={() => executarMigracaoEstudoParaPaee('preencher_vazios')}
                            className="px-3 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Migrar dados do Estudo de Caso</span>
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 italic">
                        Fazer um breve relato do que foi observado no Estudo de Caso.
                      </p>
                      <textarea
                        rows={5}
                        value={formPaee.estudoDeCasoRelato}
                        onChange={(e) => atualizarCampoPaee('estudoDeCasoRelato', e.target.value)}
                        placeholder="Descreva as potencialidades, barreiras identificadas, autonomia, interação social, comunicação e necessidades observadas no Estudo de Caso..."
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                      />
                    </div>

                    {/* SEÇÃO III */}
                    <div className="space-y-5">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">III - Apoios, Recursos e Serviços</h3>
                      </div>
                      <p className="text-xs text-slate-500 italic">
                        A partir do Estudo de Caso, analisar e indicar os serviços que devem ser disponibilizados conforme necessidade do estudante.
                      </p>

                      <div className="space-y-2.5">
                        {PAEE_SERVICOS_APOIO.map((serv) => {
                          const marcado = formPaee.servicosApoio.includes(serv);
                          const isApoioEscolar = serv === 'Serviço de Profissional de Apoio Escolar';
                          return (
                            <div key={serv} className="space-y-2">
                              <label
                                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer transition ${
                                  marcado
                                    ? 'bg-blue-50 border-blue-400 text-blue-950'
                                    : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={marcado}
                                  onChange={() => toggleItemPaee('servicosApoio', serv)}
                                  className="w-4 h-4 rounded accent-blue-800 cursor-pointer shrink-0"
                                />
                                <span>{serv}</span>
                              </label>

                              {isApoioEscolar && (
                                <div className="ml-4 sm:ml-7 pl-4 border-l-2 border-blue-200 space-y-1.5 py-1">
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                    Atividades contempladas no Serviço de Profissional de Apoio Escolar:
                                  </p>
                                  {PAEE_ATIVIDADES_PROFISSIONAL_APOIO.map((ativ) => {
                                    const ativMarcada = formPaee.atividadesProfissionalApoio.includes(ativ);
                                    return (
                                      <label
                                        key={ativ}
                                        className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition ${
                                          ativMarcada
                                            ? 'bg-indigo-50/80 border-indigo-300 text-indigo-950 font-semibold'
                                            : 'bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={ativMarcada}
                                          onChange={() => {
                                            toggleItemPaee('atividadesProfissionalApoio', ativ);
                                            if (!ativMarcada && !formPaee.servicosApoio.includes(serv)) {
                                              toggleItemPaee('servicosApoio', serv);
                                            }
                                          }}
                                          className="w-3.5 h-3.5 mt-0.5 rounded accent-indigo-700 cursor-pointer shrink-0"
                                        />
                                        <span>{ativ}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="space-y-4 pt-2">
                        <div>
                          <label className="block text-xs font-bold text-slate-800 mb-1.5">
                            Descrever os motivos para indicação do Apoio:
                          </label>
                          <textarea
                            rows={3}
                            value={formPaee.motivosIndicacaoApoio}
                            onChange={(e) => atualizarCampoPaee('motivosIndicacaoApoio', e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-800 mb-1.5">
                            Descrever as habilidades que serão desenvolvidas durante o Atendimento Educacional Especializado - AEE de forma complementar ou suplementar ao currículo:
                          </label>
                          <textarea
                            rows={4}
                            value={formPaee.habilidadesDesenvolvidasAee}
                            onChange={(e) => atualizarCampoPaee('habilidadesDesenvolvidasAee', e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-800 mb-1.5">
                            Descrever quais estratégias serão utilizadas para desenvolvimento das habilidades descritas no Atendimento Educacional Especializado (Sala de Recursos ou Modalidade Itinerante):
                          </label>
                          <textarea
                            rows={4}
                            value={formPaee.estrategiasAee}
                            onChange={(e) => atualizarCampoPaee('estrategiasAee', e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                          />
                        </div>

                        <div className="space-y-3 pt-2">
                          <p className="text-xs font-bold text-slate-800">
                            Descreva o planejamento bimestral, apresentando as ações pedagógicas propostas para promover o desenvolvimento da aprendizagem do estudante:
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {(
                              [
                                { key: 'b1', bimKey: '1B', label: '1º Bimestre' },
                                { key: 'b2', bimKey: '2B', label: '2º Bimestre' },
                                { key: 'b3', bimKey: '3B', label: '3º Bimestre' },
                                { key: 'b4', bimKey: '4B', label: '4º Bimestre' }
                              ] as const
                            ).map((bim) => {
                              const destaque = bim.bimKey === bimestre;
                              return (
                                <div
                                  key={bim.key}
                                  className={`p-3.5 rounded-xl border space-y-1.5 ${
                                    destaque
                                      ? 'bg-blue-50/70 border-blue-300 ring-1 ring-blue-200'
                                      : 'bg-slate-50/90 border-slate-200'
                                  }`}
                                >
                                  <label className="flex items-center justify-between text-xs font-extrabold text-blue-900">
                                    <span>{bim.label}</span>
                                    {destaque && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-900 text-white">
                                        Bimestre selecionado
                                      </span>
                                    )}
                                  </label>
                                  <textarea
                                    rows={4}
                                    value={formPaee.planejamentoBimestral[bim.key]}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setFormPaee((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              planejamentoBimestral: {
                                                ...prev.planejamentoBimestral,
                                                [bim.key]: val
                                              }
                                            }
                                          : prev
                                      );
                                      setTemAlteracoes(true);
                                    }}
                                    placeholder={`Ações pedagógicas previstas para o ${bim.label.toLowerCase()}...`}
                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500 resize-y"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-4 pt-3 border-t border-slate-100">
                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">
                              Em relação ao Professor Regente de classes e turmas ou professor de componentes curriculares, registrar as informações necessárias, contribuindo com a atuação do Professor:
                            </label>
                            <textarea
                              rows={3}
                              value={formPaee.orientacoesProfessorRegente}
                              onChange={(e) => atualizarCampoPaee('orientacoesProfessorRegente', e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">
                              Em relação ao Projeto Ensino Colaborativo realizado no turno escolar, registrar as informações necessárias, contribuindo com a atuação do Professor Especializado atuante:
                            </label>
                            <textarea
                              rows={3}
                              value={formPaee.orientacoesEnsinoColaborativo}
                              onChange={(e) => atualizarCampoPaee('orientacoesEnsinoColaborativo', e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">
                              Em relação à equipe gestora e outros profissionais da Escola (Gerente de Organização Escolar - GOE, Profissional de Apoio Escolar, merendeira, entre outros), registrar as informações necessárias, contribuindo com a atuação dos profissionais:
                            </label>
                            <textarea
                              rows={3}
                              value={formPaee.orientacoesEquipeGestoraOutros}
                              onChange={(e) => atualizarCampoPaee('orientacoesEquipeGestoraOutros', e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">
                              Descreva os materiais pedagógicos, recursos de acessibilidade e tecnologias assistivas que devem ser adaptados ou disponibilizados para garantir o acesso do estudante aos conteúdos curriculares:
                            </label>
                            <textarea
                              rows={3}
                              value={formPaee.materiaisRecursosAcessibilidade}
                              onChange={(e) => atualizarCampoPaee('materiaisRecursosAcessibilidade', e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">
                              Indicar materiais e equipamentos a serem adquiridos pela Escola, por meio dos recursos do PDDE-Paulista:
                            </label>
                            <textarea
                              rows={3}
                              value={formPaee.materiaisPddePaulista}
                              onChange={(e) => atualizarCampoPaee('materiaisPddePaulista', e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">
                              Quais medidas a escola deve implementar para superar as barreiras identificadas no Estudo de Caso?
                            </label>
                            <textarea
                              rows={3}
                              value={formPaee.medidasSuperacaoBarreiras}
                              onChange={(e) => atualizarCampoPaee('medidasSuperacaoBarreiras', e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* ================= FORMULÁRIO 2: RELATÓRIO DE ACOLHIMENTO (BIMESTRAL) ================= */}
                {abaEfetiva === 'acolhimento' && formAcolhimento && (
                  <>
                    {/* Identificação do Relatório de Acolhimento */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                        <div className="md:col-span-5">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Escola:</label>
                          <input
                            type="text"
                            value={formAcolhimento.escola}
                            onChange={(e) => atualizarCampoAcolhimento('escola', e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-5">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Aluno(a):</label>
                          <input
                            type="text"
                            value={formAcolhimento.nomeAluno}
                            onChange={(e) => atualizarCampoAcolhimento('nomeAluno', e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Série/Ano:</label>
                          <input
                            type="text"
                            value={formAcolhimento.serieAno}
                            onChange={(e) => atualizarCampoAcolhimento('serieAno', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>

                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Data do acolhimento/orientação inicial:
                          </label>
                          <input
                            type="date"
                            value={formAcolhimento.dataAcolhimentoInicial}
                            onChange={(e) => atualizarCampoAcolhimento('dataAcolhimentoInicial', e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>

                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Data do retorno bimestral:
                          </label>
                          <input
                            type="date"
                            value={formAcolhimento.dataRetornoBimestral}
                            onChange={(e) => atualizarCampoAcolhimento('dataRetornoBimestral', e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* I. Eixos norteadores para Acolhimento e Orientação Inicial */}
                    <div className="space-y-4">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          I. Eixos norteadores para Acolhimento e Orientação Inicial:
                        </h3>
                        {(paeeDoBimestreAtual || estudoDeCasoSalvoAluno) && (
                          <button
                            type="button"
                            onClick={() =>
                              executarMigracaoParaAcolhimento(
                                estudoDeCasoSalvoAluno && paeeDoBimestreAtual
                                  ? 'combinado'
                                  : paeeDoBimestreAtual
                                  ? 'paee'
                                  : 'estudo',
                                'preencher_vazios'
                              )
                            }
                            className="px-3 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>
                              {estudoDeCasoSalvoAluno && paeeDoBimestreAtual
                                ? `Migrar do Estudo de Caso + PAEE (${bimestre})`
                                : paeeDoBimestreAtual
                                ? `Migrar do PAEE (${bimestre})`
                                : 'Migrar do Estudo de Caso'}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Eixo 1 */}
                      <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
                        <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formAcolhimento.eixos.relatorioEstudoCasoApresentado}
                            onChange={(e) =>
                              atualizarEixoAcolhimento('relatorioEstudoCasoApresentado', e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-blue-800 cursor-pointer"
                          />
                          <span>Apresentar o relatório final do Estudo de Caso;</span>
                        </label>
                        <textarea
                          rows={3}
                          value={formAcolhimento.eixos.relatorioEstudoCasoTexto}
                          onChange={(e) => atualizarEixoAcolhimento('relatorioEstudoCasoTexto', e.target.value)}
                          placeholder="Síntese apresentada à família/responsável sobre o Estudo de Caso (opcional se apenas assinalar o item)..."
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y"
                        />
                      </div>

                      {/* Eixo 2 */}
                      <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
                        <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formAcolhimento.eixos.apoiosRecursosApresentados}
                            onChange={(e) =>
                              atualizarEixoAcolhimento('apoiosRecursosApresentados', e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-blue-800 cursor-pointer"
                          />
                          <span>Apresentar quais apoios, recursos e serviços serão disponibilizados ao estudante;</span>
                        </label>
                        <textarea
                          rows={3}
                          value={formAcolhimento.eixos.apoiosRecursosTexto}
                          onChange={(e) => atualizarEixoAcolhimento('apoiosRecursosTexto', e.target.value)}
                          placeholder="Detalhamento dos apoios, recursos de acessibilidade e serviços apresentados..."
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y"
                        />
                      </div>

                      {/* Eixo 3 */}
                      <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
                        <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formAcolhimento.eixos.objetivosMetasPaeeApresentados}
                            onChange={(e) =>
                              atualizarEixoAcolhimento('objetivosMetasPaeeApresentados', e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-blue-800 cursor-pointer"
                          />
                          <span>
                            Apresentar os objetivos e Metas do Plano de Atendimento Educacional Especializado - PAEE;
                          </span>
                        </label>
                        <textarea
                          rows={3}
                          value={formAcolhimento.eixos.objetivosMetasPaeeTexto}
                          onChange={(e) => atualizarEixoAcolhimento('objetivosMetasPaeeTexto', e.target.value)}
                          placeholder="Principais objetivos e metas do PAEE alinhados com a família neste bimestre..."
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y"
                        />
                      </div>

                      {/* Eixo 4 */}
                      <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
                        <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formAcolhimento.eixos.frequenciaOrganizacaoExplicada}
                            onChange={(e) =>
                              atualizarEixoAcolhimento('frequenciaOrganizacaoExplicada', e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-blue-800 cursor-pointer"
                          />
                          <span>Explicar sobre como se dará a frequência e organização do atendimento;</span>
                        </label>
                        <textarea
                          rows={3}
                          value={formAcolhimento.eixos.frequenciaOrganizacaoTexto}
                          onChange={(e) => atualizarEixoAcolhimento('frequenciaOrganizacaoTexto', e.target.value)}
                          placeholder="Dias da semana, horários, sala de recursos/itinerante e organização combinada..."
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y"
                        />
                      </div>

                      {/* Eixo 5 */}
                      <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-2">
                        <label className="block text-xs sm:text-sm font-extrabold text-slate-900">
                          Orientações de como a família poderá apoiar em casa:
                        </label>
                        <textarea
                          rows={5}
                          value={formAcolhimento.eixos.orientacoesFamiliaCasa}
                          onChange={(e) => atualizarEixoAcolhimento('orientacoesFamiliaCasa', e.target.value)}
                          placeholder="Registre as orientações práticas, rotina de estudos, comunicação, estímulos e combinados com a família..."
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* ================= FORMULÁRIO 3: RELATÓRIO DE ORIENTAÇÃO E RETORNO BIMESTRAL ================= */}
                {abaEfetiva === 'relatorio_bimestral' && formRelatorioBimestral && (
                  <>
                    {/* Identificação */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                        <div className="md:col-span-5">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Escola:</label>
                          <input
                            type="text"
                            value={formRelatorioBimestral.escola}
                            onChange={(e) => atualizarCampoRelatorio('escola', e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Aluno(a):</label>
                          <input
                            type="text"
                            value={formRelatorioBimestral.nomeAluno}
                            onChange={(e) => atualizarCampoRelatorio('nomeAluno', e.target.value)}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Série/Ano:</label>
                          <input
                            type="text"
                            value={formRelatorioBimestral.serieAno}
                            onChange={(e) => atualizarCampoRelatorio('serieAno', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs font-bold text-slate-700 mb-1">Data:</label>
                          <input
                            type="date"
                            value={formRelatorioBimestral.dataRelatorio}
                            onChange={(e) => {
                              const novaData = e.target.value;
                              atualizarCampoRelatorio('dataRelatorio', novaData);
                              atualizarAssinaturaRelatorio('dataDocumento', novaData);
                            }}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 5 Perguntas Numeradas (modelo oficial SEDUC-SP) */}
                    <div className="space-y-4">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Retorno Bimestral do PAEE · Avaliação e Encaminhamentos
                        </h3>
                        {(paeeDoBimestreAtual || peisDoAlunoNoBimestre.length > 0 || acolhimentoDoBimestreAtual) && (
                          <button
                            type="button"
                            onClick={() => executarMigracaoParaRelatorio('consolidado', 'preencher_vazios')}
                            className="px-3 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Consolidar dados do bimestre ({bimestre})</span>
                          </button>
                        )}
                      </div>

                      {RELATORIO_BIMESTRAL_PERGUNTAS.map((q) => (
                        <div
                          key={q.key}
                          className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2"
                        >
                          <label className="block text-xs sm:text-sm font-bold text-slate-900">
                            {q.enunciado}
                          </label>
                          <textarea
                            rows={4}
                            value={formRelatorioBimestral.respostas[q.key]}
                            onChange={(e) => atualizarRespostaRelatorio(q.key, e.target.value)}
                            placeholder={q.placeholder}
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y"
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* ================= FORMULÁRIO 4: PEI — PLANO EDUCACIONAL INDIVIDUALIZADO (PROF. REGENTE · BIMESTRAL) ================= */}
                {abaEfetiva === 'pei' && formPei && (
                  <>
                    <datalist id="aee-pei-profs-turma">
                      {Array.from(
                        new Set(
                          [
                            ...professoresDaTurmaSelecionada.map((p) => p.nome),
                            ...participantes.todosProfessores.map((p) => p.nome)
                          ].filter(Boolean)
                        )
                      ).map((nome) => (
                        <option key={`pei-prof-${nome}`} value={nome} />
                      ))}
                    </datalist>
                    <datalist id="aee-pei-disciplinas-turma">
                      {disciplinasSugeridasPei.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>

                    {/* Identificação do PEI */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Nome do Estudante:
                          </label>
                          <input
                            type="text"
                            value={formPei.nomeEstudante}
                            onChange={(e) => atualizarCampoPei('nomeEstudante', e.target.value)}
                            disabled={!podeEditarPeiAtual}
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900 disabled:opacity-70"
                          />
                        </div>
                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Nome do Professor Regente: <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            list="aee-pei-profs-turma"
                            value={formPei.professorRegente}
                            disabled={!podeEditarPeiAtual}
                            onChange={(e) => {
                              const val = e.target.value;
                              atualizarCampoPei('professorRegente', val);
                              atualizarAssinaturaPei('professorRegente', val);
                              const match = professoresDaTurmaSelecionada.find(
                                (p) => normalizarNomeComp(p.nome) === normalizarNomeComp(val)
                              );
                              if (match?.disciplina && !formPei.componenteCurricular.trim()) {
                                atualizarCampoPei('componenteCurricular', match.disciplina);
                              }
                            }}
                            placeholder="Nome do Professor Regente"
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                          />
                        </div>

                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Nome do Professor Especializado da Educação Especial:
                          </label>
                          <input
                            type="text"
                            list="aee-lista-profs-aee"
                            value={formPei.professorEspecializado}
                            disabled={!podeEditarPeiAtual}
                            onChange={(e) => {
                              const val = e.target.value;
                              atualizarCampoPei('professorEspecializado', val);
                              atualizarAssinaturaPei('professorEspecializado', val);
                            }}
                            placeholder="Nome do Professor Especializado AEE"
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                          />
                        </div>
                        <div className="md:col-span-6">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Componente Curricular: <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            list="aee-pei-disciplinas-turma"
                            value={formPei.componenteCurricular}
                            disabled={!podeEditarPeiAtual}
                            onChange={(e) => atualizarCampoPei('componenteCurricular', e.target.value)}
                            placeholder="Ex: Matemática, Língua Portuguesa, Ciências..."
                            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                          />
                        </div>

                        <div className="md:col-span-12">
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">Período:</label>
                          <div className="flex flex-wrap gap-2">
                            {BIMESTRES_AEE.map((b) => {
                              const ativo = bimestre === b.key;
                              return (
                                <button
                                  key={b.key}
                                  type="button"
                                  onClick={() => handleTrocarBimestre(b.key)}
                                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                    ativo
                                      ? 'bg-blue-900 text-white border-blue-900'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {ativo ? '( X )' : '(   )'} {b.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 4 Questões Oficiais do PEI */}
                    <div className="space-y-4">
                      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Planejamento Educacional Individualizado ({formatarBimestreLabel(bimestre)})
                        </h3>
                      </div>

                      {PEI_PERGUNTAS.map((q) => (
                        <div
                          key={q.key}
                          className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2"
                        >
                          <label className="block text-xs sm:text-sm font-bold text-slate-900">
                            {q.enunciado}
                          </label>
                          <textarea
                            rows={4}
                            value={formPei.respostas[q.key]}
                            disabled={!podeEditarPeiAtual}
                            onChange={(e) => atualizarRespostaPei(q.key, e.target.value)}
                            placeholder={q.placeholder}
                            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-y disabled:opacity-70"
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* ================= SEÇÃO COMPARTILHADA: ASSINATURAS (USUÁRIOS + HORÁRIO DA TURMA) ================= */}
                <div className="space-y-4">
                  <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-blue-800" />
                      <span>
                        {abaEfetiva === 'estudo_caso'
                          ? 'VII - Assinaturas (Usuários do sistema)'
                          : abaEfetiva === 'pei'
                          ? 'ASSINATURAS (Usuários do sistema)'
                          : 'ASSINATURAS (Usuários do sistema + Professores pelo horário da turma)'}
                      </span>
                    </h3>
                    {!(abaEfetiva === 'pei' && !podeEditarPeiAtual) && (
                      <button
                        type="button"
                        onClick={puxarNomesEProfessoresHorario}
                        className="px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {abaEfetiva === 'estudo_caso' || abaEfetiva === 'pei'
                            ? 'Puxar nomes do sistema'
                            : 'Puxar nomes e horário da turma'}
                        </span>
                      </button>
                    )}
                  </div>

                  <datalist id="aee-lista-diretores">
                    {Array.from(new Set(participantes.diretores.map((u) => u.nome).filter(Boolean))).map((nome) => (
                      <option key={`dir-${nome}`} value={nome} />
                    ))}
                  </datalist>
                  <datalist id="aee-lista-cgpg">
                    {Array.from(
                      new Set([...participantes.cgpgs, ...participantes.vices].map((u) => u.nome).filter(Boolean))
                    ).map((nome) => (
                      <option key={`cgpg-${nome}`} value={nome} />
                    ))}
                  </datalist>
                  <datalist id="aee-lista-profs-aee">
                    {Array.from(
                      new Set(
                        [...participantes.profsAee, ...participantes.todosProfessores]
                          .map((u) => u.nome)
                          .filter(Boolean)
                      )
                    ).map((nome) => (
                      <option key={`profaee-${nome}`} value={nome} />
                    ))}
                  </datalist>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Diretor */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Diretor Escolar / Diretor de Escola
                      </label>
                      <input
                        type="text"
                        list="aee-lista-diretores"
                        disabled={abaEfetiva === 'pei' && !podeEditarPeiAtual}
                        value={assinaturaAtual?.diretor || ''}
                        onChange={(e) => atualizarAssinaturaComum('diretor', e.target.value)}
                        placeholder="Nome do Diretor de Escola"
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>

                    {/* Coordenador de Gestão Pedagógica */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Coordenador de Gestão Pedagógica (CGPG)
                      </label>
                      <input
                        type="text"
                        list="aee-lista-cgpg"
                        disabled={abaEfetiva === 'pei' && !podeEditarPeiAtual}
                        value={assinaturaAtual?.coordenadorGestaoPedagogica || ''}
                        onChange={(e) =>
                          atualizarAssinaturaComum('coordenadorGestaoPedagogica', e.target.value)
                        }
                        placeholder="Nome do Coordenador de Gestão Pedagógica"
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>

                    {/* Professor Especializado */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Professor(a) Especializado(a) (AEE)
                      </label>
                      <input
                        type="text"
                        list="aee-lista-profs-aee"
                        disabled={abaEfetiva === 'pei' && !podeEditarPeiAtual}
                        value={assinaturaAtual?.professorEspecializado || ''}
                        onChange={(e) => atualizarAssinaturaComum('professorEspecializado', e.target.value)}
                        placeholder="Nome do Professor Especializado AEE"
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>

                    {/* Campo do PAEE e PEI: Professor Especializado do Projeto Ensino Colaborativo */}
                    {abaEfetiva === 'paee' && formPaee && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Professor Especializado do Projeto Ensino Colaborativo
                        </label>
                        <input
                          type="text"
                          list="aee-lista-profs-aee"
                          value={formPaee.assinaturas.professorEnsinoColaborativo}
                          onChange={(e) => atualizarAssinaturaPaee('professorEnsinoColaborativo', e.target.value)}
                          placeholder="Selecione ou digite (se houver)"
                          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                        />
                      </div>
                    )}

                    {abaEfetiva === 'pei' && formPei && (
                      <>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Professor Especializado do Projeto Ensino Colaborativo
                          </label>
                          <input
                            type="text"
                            list="aee-lista-profs-aee"
                            disabled={!podeEditarPeiAtual}
                            value={formPei.assinaturas.professorEnsinoColaborativo}
                            onChange={(e) =>
                              atualizarAssinaturaPei('professorEnsinoColaborativo', e.target.value)
                            }
                            placeholder="Selecione ou digite (se houver)"
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Professor Regente de classes e turmas ou professor de componentes curriculares
                          </label>
                          <input
                            type="text"
                            list="aee-pei-profs-turma"
                            disabled={!podeEditarPeiAtual}
                            value={formPei.assinaturas.professorRegente}
                            onChange={(e) => atualizarAssinaturaPei('professorRegente', e.target.value)}
                            placeholder="Nome do Professor Regente"
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                          />
                        </div>
                      </>
                    )}

                    {/* Responsável Legal (PAEE, Acolhimento e Relatório Bimestral) */}
                    {abaEfetiva !== 'estudo_caso' && abaEfetiva !== 'pei' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {abaEfetiva === 'paee' ? 'Ciência — Responsável Legal' : 'Assinatura do Responsável'}
                        </label>
                        <input
                          type="text"
                          value={assinaturaAtual?.responsavelLegal || ''}
                          onChange={(e) => atualizarAssinaturaComum('responsavelLegal', e.target.value)}
                          placeholder="Nome do Responsável Legal pelo estudante"
                          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
                        />
                      </div>
                    )}

                    {/* Data de Encerramento no Final do Documento */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Data no Final do Documento (São Bernardo do Campo)
                      </label>
                      <input
                        type="date"
                        disabled={abaEfetiva === 'pei' && !podeEditarPeiAtual}
                        value={assinaturaAtual?.dataDocumento || ''}
                        onChange={(e) => atualizarAssinaturaComum('dataDocumento', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>
                  </div>

                  {/* Professores Regentes da Turma (PAEE, Acolhimento e Relatório Bimestral) */}
                  {abaEfetiva !== 'estudo_caso' && abaEfetiva !== 'pei' && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-slate-800">
                            Professores Regentes / Componentes Curriculares ({profsRegentesAtuais.length})
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Puxados automaticamente do <strong>horário escolar</strong> para a turma{' '}
                            <strong>
                              {abaEfetiva === 'paee'
                                ? formPaee?.turma || alunoSelecionado.turma || '—'
                                : abaEfetiva === 'acolhimento'
                                ? formAcolhimento?.serieAno || alunoSelecionado.turma || '—'
                                : formRelatorioBimestral?.serieAno || alunoSelecionado.turma || '—'}
                            </strong>
                            .
                          </p>
                        </div>
                      </div>

                      {profsRegentesAtuais.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {profsRegentesAtuais.map((prof, idx) => (
                            <div
                              key={`${prof.nome}-${idx}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-800 truncate">{prof.nome}</p>
                                {prof.disciplina && (
                                  <p className="text-[11px] text-slate-500 truncate">{prof.disciplina}</p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => removerProfessorRegente(idx)}
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                                title="Remover da folha de assinaturas"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 italic">
                          Nenhum professor listado ainda. Clique em "Puxar nomes e horário da turma" ou adicione abaixo.
                        </p>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/80">
                        <div className="flex gap-2">
                          <select
                            value={profParaAdicionar}
                            onChange={(e) => setProfParaAdicionar(e.target.value)}
                            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                          >
                            <option value="">Adicionar professor cadastrado...</option>
                            {participantes.todosProfessores.map((p, idx) => (
                              <option key={`${p.nome}-${idx}`} value={p.nome}>
                                {p.nome} {p.disciplina ? `(${p.disciplina})` : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={adicionarProfessorRegente}
                            disabled={!profParaAdicionar}
                            className="px-3 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Incluir</span>
                          </button>
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={nomeProfManual}
                            onChange={(e) => setNomeProfManual(e.target.value)}
                            placeholder="Ou digite nome manual"
                            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                          />
                          <input
                            type="text"
                            value={discProfManual}
                            onChange={(e) => setDiscProfManual(e.target.value)}
                            placeholder="Disciplina"
                            className="w-28 px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={adicionarProfessorManual}
                            disabled={!nomeProfManual.trim()}
                            className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Rodapé de Ações */}
                <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    {abaEfetiva === 'estudo_caso' ? (
                      <>
                        Documento <strong>anual (Estudo de Caso)</strong>. Exportação no padrão oficial SEDUC-SP com brasão, campos de assinatura e local/data ao final.
                      </>
                    ) : (
                      <>
                        Documento referente ao <strong>{formatarBimestreLabel(bimestre)}</strong>. Exportação no padrão oficial SEDUC-SP com brasão, campos de assinatura e local/data ao final.
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {!(abaEfetiva === 'pei' && !podeEditarPeiAtual) && (
                      <button
                        type="button"
                        onClick={() => salvarDocumentoAtual(false)}
                        disabled={salvando}
                        className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-60"
                      >
                        {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        <span>{labelBotaoSalvar}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        abaEfetiva === 'pei' && !podeEditarPeiAtual
                          ? handleExportarPdfApenas()
                          : salvarDocumentoAtual(true)
                      }
                      disabled={salvando || exportandoPdf}
                      className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition cursor-pointer disabled:opacity-60"
                    >
                      {exportandoPdf ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileDown className="w-4 h-4" />
                      )}
                      <span>
                        {abaEfetiva === 'pei' && !podeEditarPeiAtual
                          ? 'Exportar PDF'
                          : 'Salvar e Exportar PDF'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

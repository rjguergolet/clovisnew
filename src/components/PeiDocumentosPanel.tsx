import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  FileDown,
  FileText,
  GraduationCap,
  Loader2,
  PenTool,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Users,
  X
} from 'lucide-react';
import {
  AlunoAeeResumo,
  BimestreAee,
  BIMESTRES_AEE,
  CABECALHO_PADRAO_CLOVIS,
  formatarBimestreLabel,
  PaeeDocumento,
  ParticipantesAeeContexto,
  PEI_PERGUNTAS,
  PeiAeeDocumento,
  ProfessorAssinaturaPaee
} from '../modules/aeeTypes';
import { exportarPeiPDF } from '../utils/paeePdfExport';
import { migrarPaeeParaPei, ModoMigracaoAee } from '../utils/aeeMigration';
import { normalizarCargo, obterUsuarioAtivoCompleto } from '../modules/authHelper';

function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('clovis_auth_token') : '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function obterHojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizarNomeComp(txt?: string): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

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
  const m = norm.match(/\b(\d)\s*(?:O|A)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/) || norm.match(/\b(\d)([A-Z])\b/);
  return m ? `${m[1]}${m[2]}` : '';
}

function buscarProfessoresDaTurma(
  turmaRaw: string,
  turmaChaveBackend: string | undefined,
  participantes: ParticipantesAeeContexto
): ProfessorAssinaturaPaee[] {
  const chave = turmaChaveBackend || extrairChaveTurmaClient(turmaRaw);
  if (!chave) return [];
  const lista = participantes.professoresPorTurma[chave] || [];
  return lista.map((p) => ({ nome: p.nome, disciplina: p.disciplina || '' }));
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

interface PeiDocumentosPanelProps {
  initialStudentRa?: string;
}

export default function PeiDocumentosPanel({ initialStudentRa }: PeiDocumentosPanelProps) {
  const lerUsuarioAtual = useCallback(() => {
    try {
      const u = obterUsuarioAtivoCompleto() as any;
      const roleWindow =
        typeof window !== 'undefined' && typeof (window as any).obterRoleAtual === 'function'
          ? String((window as any).obterRoleAtual() || '').trim()
          : typeof window !== 'undefined' && (window as any).userRole
          ? String((window as any).userRole).trim()
          : '';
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
  const [acessoCompletoServidor, setAcessoCompletoServidor] = useState(false);
  const acessoCompletoAee = useMemo(
    () => acessoCompletoServidor && isEquipeAeePerfil(usuarioAtual.roleNorm),
    [acessoCompletoServidor, usuarioAtual.roleNorm]
  );

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'success' | 'warning' | 'error'; msg: string } | null>(null);

  const [alunos, setAlunos] = useState<AlunoAeeResumo[]>([]);
  const [participantes, setParticipantes] = useState<ParticipantesAeeContexto>({
    diretores: [],
    vices: [],
    cgpgs: [],
    profsAee: [],
    todosProfessores: [],
    professoresPorTurma: {}
  });
  const [documentosPei, setDocumentosPei] = useState<PeiAeeDocumento[]>([]);
  const [documentosPaee, setDocumentosPaee] = useState<PaeeDocumento[]>([]);

  const [buscaAluno, setBuscaAluno] = useState('');
  const [bimestre, setBimestre] = useState<BimestreAee>('1B');
  const [alunoSelecionado, setAlunoSelecionado] = useState<AlunoAeeResumo | null>(null);
  const [formPei, setFormPei] = useState<PeiAeeDocumento | null>(null);
  const [temAlteracoes, setTemAlteracoes] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);

  const notificar = useCallback((msg: string, tipo: 'success' | 'warning' | 'error' = 'success') => {
    setFeedback({ tipo, msg });
    if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
      (window as any).showToast(msg, tipo);
    }
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.msg === msg ? null : prev));
    }, 5500);
  }, []);

  useEffect(() => {
    const syncRole = () => {
      const next = lerUsuarioAtual();
      setUsuarioAtual((prev) =>
        prev.nome === next.nome && prev.email === next.email && prev.roleNorm === next.roleNorm
          ? prev
          : next
      );
    };
    window.addEventListener('taborrolechange', syncRole);
    window.addEventListener('clovis_role_changed', syncRole);
    window.addEventListener('storage', syncRole);
    const selDesktop = document.getElementById('simulador-cargo');
    const selMobile = document.getElementById('mobile-simulador-cargo');
    selDesktop?.addEventListener('change', syncRole);
    selMobile?.addEventListener('change', syncRole);
    return () => {
      window.removeEventListener('taborrolechange', syncRole);
      window.removeEventListener('clovis_role_changed', syncRole);
      window.removeEventListener('storage', syncRole);
      selDesktop?.removeEventListener('change', syncRole);
      selMobile?.removeEventListener('change', syncRole);
    };
  }, [lerUsuarioAtual]);

  const ehAutorDoPei = useCallback(
    (peiDoc?: PeiAeeDocumento | null): boolean => {
      if (!peiDoc || !peiDoc.chaveDocumento) return true;
      if (acessoCompletoAee) return true;
      const mesmoEmail =
        Boolean(peiDoc.createdByEmail && usuarioAtual.email) &&
        String(peiDoc.createdByEmail).toLowerCase() === usuarioAtual.email;
      const mesmoNome =
        Boolean(peiDoc.professorRegente && usuarioAtual.nome) &&
        normalizarNomeComp(peiDoc.professorRegente) === normalizarNomeComp(usuarioAtual.nome);
      return mesmoEmail || mesmoNome;
    },
    [acessoCompletoAee, usuarioAtual]
  );

  const buscarPeisSalvos = useCallback(
    (bim: BimestreAee, ra: string): PeiAeeDocumento[] => {
      return documentosPei.filter((d) => d.raAluno === ra && (d.bimestre || '1B') === bim);
    },
    [documentosPei]
  );

  const abrirPeiParaAluno = useCallback(
    (
      aluno: AlunoAeeResumo,
      bimTarget: BimestreAee,
      part: ParticipantesAeeContexto,
      listaPeis: PeiAeeDocumento[],
      peiChaveEspecifica?: string
    ) => {
      const peiBase = criarPeiInicial(aluno, bimTarget, part, usuarioAtual);
      const peisBim = listaPeis.filter((d) => d.raAluno === aluno.ra && (d.bimestre || '1B') === bimTarget);
      let escolhido: PeiAeeDocumento | undefined;
      if (peiChaveEspecifica) {
        escolhido = peisBim.find((p) => p.chaveDocumento === peiChaveEspecifica);
      } else {
        escolhido = peisBim.find((p) => ehAutorDoPei(p)) || peisBim[0];
      }
      if (escolhido) {
        setFormPei({
          ...peiBase,
          ...escolhido,
          cabecalho: { ...peiBase.cabecalho, ...(escolhido.cabecalho || {}) },
          respostas: { ...peiBase.respostas, ...(escolhido.respostas || {}) },
          assinaturas: { ...peiBase.assinaturas, ...(escolhido.assinaturas || {}) }
        });
      } else {
        setFormPei(peiBase);
      }
      setTemAlteracoes(false);
      setConfirmandoExclusao(false);
    },
    [usuarioAtual, ehAutorDoPei]
  );

  const carregarContexto = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const resp = await fetch('/api/aee/contexto', {
        method: 'GET',
        headers: getAuthHeaders()
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Não foi possível carregar os estudantes AEE para o PEI.');

      const alunosList: AlunoAeeResumo[] = Array.isArray(data.alunosAEE)
        ? data.alunosAEE
        : Array.isArray(data.alunos)
        ? data.alunos
        : [];
      const part: ParticipantesAeeContexto = data.participantes || {
        diretores: [],
        vices: [],
        cgpgs: [],
        profsAee: [],
        todosProfessores: [],
        professoresPorTurma: {}
      };
      const peisList: PeiAeeDocumento[] = Array.isArray(data.documentosPei) ? data.documentosPei : [];
      const paeesList: PaeeDocumento[] = Array.isArray(data.documentosPaee) ? data.documentosPaee : [];

      setAcessoCompletoServidor(Boolean(data.acessoCompletoAee));
      setAlunos(alunosList);
      setParticipantes(part);
      setDocumentosPei(peisList);
      setDocumentosPaee(paeesList);

      if (initialStudentRa && alunosList.length > 0) {
        const raClean = String(initialStudentRa).replace(/\D/g, '');
        const match = alunosList.find(
          (a) => a.ra === initialStudentRa || (raClean && String(a.ra).replace(/\D/g, '') === raClean)
        );
        if (match) {
          setAlunoSelecionado(match);
          abrirPeiParaAluno(match, bimestre, part, peisList);
        }
      }
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar dados do PEI.');
    } finally {
      setCarregando(false);
    }
  }, [initialStudentRa]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    carregarContexto();
  }, [carregarContexto]);

  const handleSelecionarAluno = (al: AlunoAeeResumo) => {
    setAlunoSelecionado(al);
    abrirPeiParaAluno(al, bimestre, participantes, documentosPei);
  };

  const handleTrocarBimestre = (novoBim: BimestreAee) => {
    setBimestre(novoBim);
    if (alunoSelecionado) {
      abrirPeiParaAluno(alunoSelecionado, novoBim, participantes, documentosPei);
    }
  };

  const handleNovoPeiAluno = () => {
    if (!alunoSelecionado) return;
    setFormPei(criarPeiInicial(alunoSelecionado, bimestre, participantes, usuarioAtual));
    setTemAlteracoes(false);
    setConfirmandoExclusao(false);
  };

  const peisDoAlunoNoBimestre = useMemo(
    () => (alunoSelecionado ? buscarPeisSalvos(bimestre, alunoSelecionado.ra) : []),
    [alunoSelecionado, bimestre, buscarPeisSalvos]
  );

  const isSupervisorReadOnly = usuarioAtual.roleNorm === 'SUPERVISOR_ENSINO';
  const podeEditarPeiAtual = useMemo(
    () => !isSupervisorReadOnly && ehAutorDoPei(formPei),
    [isSupervisorReadOnly, ehAutorDoPei, formPei]
  );

  const peiBimestreAnterior = useMemo(() => {
    if (!alunoSelecionado) return null;
    const bimAnt = obterBimestreAnterior(bimestre);
    if (!bimAnt) return null;
    const listaAnt = buscarPeisSalvos(bimAnt, alunoSelecionado.ra);
    if (listaAnt.length === 0) return null;
    return listaAnt.find((p) => ehAutorDoPei(p)) || listaAnt[0];
  }, [alunoSelecionado, bimestre, buscarPeisSalvos, ehAutorDoPei]);

  const paeeDoBimestreAtual = useMemo(() => {
    if (!acessoCompletoAee || !alunoSelecionado) return null;
    return (
      documentosPaee.find((d) => d.raAluno === alunoSelecionado.ra && (d.bimestre || '1B') === bimestre) || null
    );
  }, [acessoCompletoAee, alunoSelecionado, bimestre, documentosPaee]);

  const professoresDaTurmaSelecionada = useMemo(() => {
    if (!alunoSelecionado) return [];
    return buscarProfessoresDaTurma(alunoSelecionado.turma, alunoSelecionado.turmaChave, participantes);
  }, [alunoSelecionado, participantes]);

  const disciplinasSugeridas = useMemo(() => {
    return Array.from(
      new Set(
        [
          ...professoresDaTurmaSelecionada.map((p) => p.disciplina),
          ...participantes.todosProfessores.map((p) => p.disciplina),
          'Língua Portuguesa',
          'Matemática',
          'Ciências',
          'História',
          'Geografia',
          'Arte',
          'Educação Física',
          'Língua Inglesa',
          'Biologia',
          'Física',
          'Química',
          'Filosofia',
          'Sociologia',
          'Projeto de Vida'
        ].filter(Boolean)
      )
    );
  }, [professoresDaTurmaSelecionada, participantes.todosProfessores]);

  const professoresSugeridos = useMemo(() => {
    return Array.from(
      new Set(
        [
          ...professoresDaTurmaSelecionada.map((p) => p.nome),
          ...participantes.todosProfessores.map((p) => p.nome)
        ].filter(Boolean)
      )
    );
  }, [professoresDaTurmaSelecionada, participantes.todosProfessores]);

  const diretoresUnicos = useMemo(
    () => Array.from(new Set(participantes.diretores.map((p) => p.nome).filter(Boolean))),
    [participantes.diretores]
  );
  const cgpgsUnicos = useMemo(
    () => Array.from(new Set([...participantes.cgpgs, ...participantes.vices].map((p) => p.nome).filter(Boolean))),
    [participantes.cgpgs, participantes.vices]
  );
  const profsAeeUnicos = useMemo(
    () => Array.from(new Set(participantes.profsAee.map((p) => p.nome).filter(Boolean))),
    [participantes.profsAee]
  );

  const migrarDoPeiAnterior = (modo: ModoMigracaoAee) => {
    if (!formPei || !peiBimestreAnterior) return;
    const escolher = (atual: string, origem: string) =>
      modo === 'substituir' ? origem || atual : atual.trim() ? atual : origem;
    setFormPei({
      ...formPei,
      professorRegente: escolher(formPei.professorRegente, peiBimestreAnterior.professorRegente),
      professorEspecializado: escolher(formPei.professorEspecializado, peiBimestreAnterior.professorEspecializado),
      componenteCurricular: escolher(formPei.componenteCurricular, peiBimestreAnterior.componenteCurricular),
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
        professorRegente: escolher(formPei.assinaturas.professorRegente, peiBimestreAnterior.assinaturas.professorRegente)
      }
    });
    setTemAlteracoes(true);
    notificar(`PEI migrado do ${formatarBimestreLabel(peiBimestreAnterior.bimestre)}. Ajuste e salve!`, 'success');
  };

  const migrarDoPaee = (modo: ModoMigracaoAee) => {
    if (!acessoCompletoAee || !formPei || !paeeDoBimestreAtual) return;
    const { documento, camposMigrados } = migrarPaeeParaPei(formPei, paeeDoBimestreAtual, bimestre, modo);
    setFormPei(documento);
    setTemAlteracoes(true);
    notificar(`${camposMigrados} campos migrados do PAEE para o PEI.`, 'success');
  };

  const salvarPei = async (exportarDepois = false) => {
    if (!formPei) return;
    if (!formPei.professorRegente.trim() || !formPei.componenteCurricular.trim()) {
      notificar('Preencha o Nome do Professor Regente e o Componente Curricular antes de salvar o PEI.', 'warning');
      return;
    }
    setSalvando(true);
    try {
      const payload = { ...formPei, bimestre } as any;
      delete payload.id;
      delete payload._id;

      const resp = await fetch('/api/aee/pei', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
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
    } catch (e: any) {
      notificar(e?.message || 'Não foi possível salvar o PEI.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  const handleExcluirPei = async () => {
    if (!formPei?.chaveDocumento) return;
    setSalvando(true);
    try {
      const resp = await fetch(`/api/aee/pei/${encodeURIComponent(formPei.chaveDocumento)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Erro ao excluir PEI.');
      setDocumentosPei((prev) => prev.filter((d) => d.chaveDocumento !== formPei.chaveDocumento));
      sincronizarResumoDossieLocal(formPei.raAluno, data.documentosAeeResumo);
      notificar('PEI excluído com sucesso.', 'success');
      if (alunoSelecionado) {
        setFormPei(criarPeiInicial(alunoSelecionado, bimestre, participantes, usuarioAtual));
      }
      setTemAlteracoes(false);
    } catch (e: any) {
      notificar(e?.message || 'Não foi possível excluir o PEI.', 'error');
    } finally {
      setSalvando(false);
      setConfirmandoExclusao(false);
    }
  };

  const alunosFiltrados = useMemo(() => {
    const q = normalizarNomeComp(buscaAluno);
    if (!q) return alunos;
    return alunos.filter(
      (a) =>
        normalizarNomeComp(a.nome).includes(q) ||
        normalizarNomeComp(a.turma).includes(q) ||
        String(a.ra).includes(q)
    );
  }, [alunos, buscaAluno]);

  if (carregando) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
        <p className="text-sm font-semibold">Carregando estudantes AEE e registros de PEI...</p>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <p className="text-sm font-bold text-rose-800">{erro}</p>
        <button
          type="button"
          onClick={carregarContexto}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            feedback.tipo === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.tipo === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.msg}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Lista de Estudantes AEE */}
        <aside className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-blue-800" />
                Estudantes AEE ({alunos.length})
              </h3>
              <p className="text-[11px] text-slate-500">Selecione o estudante para elaborar o PEI bimestral</p>
            </div>
            <button
              type="button"
              onClick={carregarContexto}
              title="Atualizar lista"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaAluno}
              onChange={(e) => setBuscaAluno(e.target.value)}
              placeholder="Buscar nome, turma ou RA..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500"
            />
          </div>

          <div className="space-y-1.5 max-h-[600px] overflow-y-auto pr-0.5">
            {alunosFiltrados.map((al) => {
              const ativo = alunoSelecionado?.ra === al.ra;
              return (
                <button
                  key={al.ra}
                  type="button"
                  onClick={() => handleSelecionarAluno(al)}
                  className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                    ativo
                      ? 'bg-blue-50/70 border-blue-400'
                      : 'bg-white border-slate-200 hover:bg-slate-50/70 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 truncate">{al.nome}</span>
                    <span className="text-[11px] font-bold text-slate-600 shrink-0">{al.turma}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-[10px] font-bold tabular-nums">
                    {BIMESTRES_AEE.map((b) => {
                      const qtd = buscarPeisSalvos(b.key, al.ra).length;
                      return (
                        <span
                          key={b.key}
                          className={qtd > 0 ? 'text-emerald-700' : 'text-slate-400'}
                        >
                          {b.key}
                          {qtd > 0 ? `✓${qtd > 1 ? `(${qtd})` : ''}` : ''}
                        </span>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Editor do PEI */}
        <section className="xl:col-span-8">
          {!alunoSelecionado || !formPei ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
              <GraduationCap className="w-9 h-9 text-blue-800 mx-auto" />
              <h3 className="text-base font-extrabold text-slate-900">
                Plano Educacional Individualizado (PEI)
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Selecione um estudante AEE na lista ao lado para elaborar, atualizar ou exportar o PEI bimestral do seu componente curricular. O documento salvo é vinculado automaticamente ao Dossiê do Estudante.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Barra do Estudante + Bimestre + Ações */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {alunoSelecionado.turma} · RA {alunoSelecionado.ra}
                      {temAlteracoes && <span className="text-amber-700 font-bold"> · Alterações não salvas</span>}
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">{alunoSelecionado.nome}</h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleNovoPeiAluno}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Novo PEI (outro componente)
                    </button>

                    {formPei.chaveDocumento && podeEditarPeiAtual && !confirmandoExclusao && (
                      <button
                        type="button"
                        onClick={() => setConfirmandoExclusao(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Excluir
                      </button>
                    )}

                    {confirmandoExclusao && (
                      <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                        <span className="text-[11px] font-bold text-rose-800">Excluir PEI?</span>
                        <button
                          type="button"
                          onClick={handleExcluirPei}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Sim
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmandoExclusao(false)}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          Não
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => exportarPeiPDF({ ...formPei, bimestre })}
                      disabled={exportandoPdf}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" /> PDF
                    </button>

                    {podeEditarPeiAtual && (
                      <>
                        <button
                          type="button"
                          onClick={() => salvarPei(false)}
                          disabled={salvando}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                        >
                          {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          Salvar PEI
                        </button>
                        <button
                          type="button"
                          onClick={() => salvarPei(true)}
                          disabled={salvando || exportandoPdf}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800 cursor-pointer disabled:opacity-60"
                        >
                          <FileText className="w-3.5 h-3.5" /> Salvar e PDF
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Bimestres + PEIs já salvos neste bimestre */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 mr-1" />
                    {BIMESTRES_AEE.map((b) => {
                      const ativo = bimestre === b.key;
                      const qtd = buscarPeisSalvos(b.key, alunoSelecionado.ra).length;
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => handleTrocarBimestre(b.key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            ativo
                              ? 'bg-blue-900 text-white border-blue-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {b.label} {qtd > 0 ? `(${qtd})` : ''}
                        </button>
                      );
                    })}
                  </div>

                  {/* Migração rápida */}
                  {podeEditarPeiAtual && (peiBimestreAnterior || paeeDoBimestreAtual) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {peiBimestreAnterior && (
                        <button
                          type="button"
                          onClick={() => migrarDoPeiAnterior('preencher_vazios')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-xs font-bold hover:bg-blue-100 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          Migrar do PEI {peiBimestreAnterior.bimestre}
                        </button>
                      )}
                      {paeeDoBimestreAtual && acessoCompletoAee && (
                        <button
                          type="button"
                          onClick={() => migrarDoPaee('preencher_vazios')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          Importar do PAEE {bimestre}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Lista de PEIs registrados deste aluno no bimestre */}
                {peisDoAlunoNoBimestre.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-bold text-slate-500">
                      PEIs no {formatarBimestreLabel(bimestre)}:
                    </span>
                    {peisDoAlunoNoBimestre.map((p) => {
                      const ativo = formPei.chaveDocumento === p.chaveDocumento;
                      return (
                        <button
                          key={p.chaveDocumento}
                          type="button"
                          onClick={() =>
                            abrirPeiParaAluno(alunoSelecionado, bimestre, participantes, documentosPei, p.chaveDocumento)
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            ativo
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {p.componenteCurricular || 'Sem componente'} · {p.professorRegente || 'Sem docente'}
                        </button>
                      );
                    })}
                  </div>
                )}

                {!podeEditarPeiAtual && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                    Modo leitura: este PEI pertence a {formPei.professorRegente}. Clique em <strong>Novo PEI</strong> para criar o do seu componente curricular.
                  </div>
                )}
              </div>

              {/* Formulário Oficial do PEI */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">
                <datalist id="doc-pei-profs">
                  {professoresSugeridos.map((nome) => (
                    <option key={`doc-pei-p-${nome}`} value={nome} />
                  ))}
                </datalist>
                <datalist id="doc-pei-discs">
                  {disciplinasSugeridas.map((d) => (
                    <option key={`doc-pei-d-${d}`} value={d} />
                  ))}
                </datalist>
                <datalist id="doc-pei-diretores">
                  {diretoresUnicos.map((n) => (
                    <option key={`doc-pei-dir-${n}`} value={n} />
                  ))}
                </datalist>
                <datalist id="doc-pei-cgpgs">
                  {cgpgsUnicos.map((n) => (
                    <option key={`doc-pei-cgpg-${n}`} value={n} />
                  ))}
                </datalist>
                <datalist id="doc-pei-profs-aee">
                  {profsAeeUnicos.map((n) => (
                    <option key={`doc-pei-aee-${n}`} value={n} />
                  ))}
                </datalist>

                {/* Identificação */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Nome do Estudante:</label>
                    <input
                      type="text"
                      value={formPei.nomeEstudante}
                      disabled={!podeEditarPeiAtual}
                      onChange={(e) => {
                        setFormPei((prev) => (prev ? { ...prev, nomeEstudante: e.target.value } : prev));
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 font-semibold text-slate-900 disabled:opacity-70"
                    />
                  </div>
                  <div className="md:col-span-6">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nome do Professor Regente: <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      list="doc-pei-profs"
                      value={formPei.professorRegente}
                      disabled={!podeEditarPeiAtual}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = professoresDaTurmaSelecionada.find(
                          (p) => normalizarNomeComp(p.nome) === normalizarNomeComp(val)
                        );
                        setFormPei((prev) =>
                          prev
                            ? {
                                ...prev,
                                professorRegente: val,
                                componenteCurricular:
                                  match?.disciplina && !prev.componenteCurricular.trim()
                                    ? match.disciplina
                                    : prev.componenteCurricular,
                                assinaturas: { ...prev.assinaturas, professorRegente: val }
                              }
                            : prev
                        );
                        setTemAlteracoes(true);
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
                      list="doc-pei-profs-aee"
                      value={formPei.professorEspecializado}
                      disabled={!podeEditarPeiAtual}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormPei((prev) =>
                          prev
                            ? {
                                ...prev,
                                professorEspecializado: val,
                                assinaturas: { ...prev.assinaturas, professorEspecializado: val }
                              }
                            : prev
                        );
                        setTemAlteracoes(true);
                      }}
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                    />
                  </div>
                  <div className="md:col-span-6">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Componente Curricular: <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      list="doc-pei-discs"
                      value={formPei.componenteCurricular}
                      disabled={!podeEditarPeiAtual}
                      onChange={(e) => {
                        setFormPei((prev) => (prev ? { ...prev, componenteCurricular: e.target.value } : prev));
                        setTemAlteracoes(true);
                      }}
                      placeholder="Ex.: Matemática, Geografia, Língua Portuguesa..."
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                    />
                  </div>
                </div>

                {/* 4 Questões Oficiais SEDUC-SP */}
                <div className="space-y-4">
                  <h3 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-2">
                    Planejamento Educacional Individualizado ({formatarBimestreLabel(bimestre)})
                  </h3>
                  {PEI_PERGUNTAS.map((q) => (
                    <div key={q.key} className="space-y-1.5">
                      <label className="block text-xs sm:text-sm font-bold text-slate-900">{q.enunciado}</label>
                      <textarea
                        rows={4}
                        value={formPei.respostas[q.key]}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev ? { ...prev, respostas: { ...prev.respostas, [q.key]: e.target.value } } : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        placeholder={q.placeholder}
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 resize-y disabled:opacity-70"
                      />
                    </div>
                  ))}
                </div>

                {/* Assinaturas Oficiais */}
                <div className="space-y-4 pt-4 border-t border-slate-200">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <PenTool className="w-4 h-4 text-blue-800" />
                    Assinaturas e Data (São Bernardo do Campo)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Diretor Escolar:</label>
                      <input
                        type="text"
                        list="doc-pei-diretores"
                        value={formPei.assinaturas.diretor}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev ? { ...prev, assinaturas: { ...prev.assinaturas, diretor: e.target.value } } : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Coordenador de Gestão Pedagógica (CGPG):
                      </label>
                      <input
                        type="text"
                        list="doc-pei-cgpgs"
                        value={formPei.assinaturas.coordenadorGestaoPedagogica}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  assinaturas: { ...prev.assinaturas, coordenadorGestaoPedagogica: e.target.value }
                                }
                              : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Professor Especializado:</label>
                      <input
                        type="text"
                        list="doc-pei-profs-aee"
                        value={formPei.assinaturas.professorEspecializado}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev
                              ? { ...prev, assinaturas: { ...prev.assinaturas, professorEspecializado: e.target.value } }
                              : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Professor Especializado (Projeto Ensino Colaborativo):
                      </label>
                      <input
                        type="text"
                        list="doc-pei-profs-aee"
                        value={formPei.assinaturas.professorEnsinoColaborativo}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  assinaturas: { ...prev.assinaturas, professorEnsinoColaborativo: e.target.value }
                                }
                              : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Professor Regente de classes/componentes curriculares:
                      </label>
                      <input
                        type="text"
                        list="doc-pei-profs"
                        value={formPei.assinaturas.professorRegente}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev
                              ? { ...prev, assinaturas: { ...prev.assinaturas, professorRegente: e.target.value } }
                              : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Data do Documento (São Bernardo do Campo):
                      </label>
                      <input
                        type="date"
                        value={formPei.assinaturas.dataDocumento || obterHojeIso()}
                        disabled={!podeEditarPeiAtual}
                        onChange={(e) => {
                          setFormPei((prev) =>
                            prev
                              ? { ...prev, assinaturas: { ...prev.assinaturas, dataDocumento: e.target.value } }
                              : prev
                          );
                          setTemAlteracoes(true);
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 tabular-nums disabled:opacity-70"
                      />
                    </div>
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

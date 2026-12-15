import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Save,
  Plus,
  Trash2,
  Users,
  Check,
  Sparkles,
  Eye,
  EyeOff,
  Search,
  RefreshCw,
  UserCheck,
  GraduationCap,
  ShieldCheck,
  Undo2,
  Zap
} from 'lucide-react';
import { getAuthHeaders } from '../lib/auth';
import {
  AlunoConselhoClassificado,
  AtaConselhoTurmaData,
  DELIBERACAO_LABELS,
  RESULTADO_FINAL_LABELS,
  MapaoConselhoMetadata,
  ParticipanteAssinaturaAta,
  resumirEstatisticasTurma
} from '../modules/mapaoConselhoParser';
import { exportarAtaConselhoOficialPDF } from '../utils/conselhoEspecialPdfExport';

interface ParticipanteServidor {
  nome: string;
  cargo: string;
  roleNorm: string;
  disciplina: string;
  apelidoHorario?: string;
}

interface GestaoDetalhadaServidor {
  diretores: ParticipanteServidor[];
  vices: ParticipanteServidor[];
  cgpgs: ParticipanteServidor[];
}

interface ConselhoAtaEditorProps {
  chaveTurmaBimestre: string;
  metadata: MapaoConselhoMetadata;
  alunos: AlunoConselhoClassificado[];
  ataInicial?: AtaConselhoTurmaData;
  observacoesGeraisTurma?: string;
  onSalvarAta: (ata: AtaConselhoTurmaData) => Promise<void>;
}

function hojeIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizarListaNomes(arr?: string[], fallbackStr?: string): string[] {
  if (Array.isArray(arr) && arr.length > 0) {
    return arr.map(s => String(s || '').trim()).filter(Boolean);
  }
  return String(fallbackStr || '')
    .split(/[;\n]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function criarAtaPadrao(
  metadata: MapaoConselhoMetadata,
  ataSalva?: AtaConselhoTurmaData
): AtaConselhoTurmaData {
  if (ataSalva) {
    const vices = normalizarListaNomes(ataSalva.viceDirecaoNomes, ataSalva.viceDirecaoNome);
    const cgpgs = normalizarListaNomes(ataSalva.cgpgNomes, ataSalva.cgpgNome);
    return {
      dataReuniao: ataSalva.dataReuniao || hojeIsoLocal(),
      horarioInicio: ataSalva.horarioInicio || '14:00',
      horarioFim: ataSalva.horarioFim || '15:30',
      localReuniao: ataSalva.localReuniao || 'Sala dos Professores / Coordenação Pedagógica',
      tituloPersonalizado: ataSalva.tituloPersonalizado || '',
      aberturaPanorama: ataSalva.aberturaPanorama || '',
      oqueFoiFaladoDiscurso: ataSalva.oqueFoiFaladoDiscurso || '',
      oqueFoiPensadoEstrategias: ataSalva.oqueFoiPensadoEstrategias || '',
      decisoesEncaminhamentos: ataSalva.decisoesEncaminhamentos || '',
      direcaoNome: ataSalva.direcaoNome || '',
      viceDirecaoNome: vices.join('; '),
      viceDirecaoNomes: vices,
      cgpgNome: cgpgs.join('; '),
      cgpgNomes: cgpgs,
      professores: Array.isArray(ataSalva.professores) ? ataSalva.professores : [],
      alunosRepresentantes: Array.isArray(ataSalva.alunosRepresentantes) ? ataSalva.alunosRepresentantes : [],
      convidados: Array.isArray(ataSalva.convidados) ? ataSalva.convidados : [],
      linhasEmBrancoProfessores:
        typeof ataSalva.linhasEmBrancoProfessores === 'number' ? ataSalva.linhasEmBrancoProfessores : 2,
      linhasEmBrancoAlunos:
        typeof ataSalva.linhasEmBrancoAlunos === 'number' ? ataSalva.linhasEmBrancoAlunos : 2,
      linhasEmBrancoConvidados:
        typeof ataSalva.linhasEmBrancoConvidados === 'number' ? ataSalva.linhasEmBrancoConvidados : 2,
      incluirTabelaDeliberacoes: ataSalva.incluirTabelaDeliberacoes !== false,
      incluirQuadroResultadoFinal:
        ataSalva.incluirQuadroResultadoFinal !== undefined
          ? ataSalva.incluirQuadroResultadoFinal
          : metadata.bimestreKey === 'FINAL',
      atualizadoPor: ataSalva.atualizadoPor,
      atualizadoEm: ataSalva.atualizadoEm
    };
  }

  return {
    dataReuniao: hojeIsoLocal(),
    horarioInicio: '14:00',
    horarioFim: '15:30',
    localReuniao: 'Sala dos Professores / Coordenação Pedagógica',
    tituloPersonalizado: '',
    aberturaPanorama: '',
    oqueFoiFaladoDiscurso: '',
    oqueFoiPensadoEstrategias: '',
    decisoesEncaminhamentos: '',
    direcaoNome: metadata.diretor || '',
    viceDirecaoNome: '',
    viceDirecaoNomes: [],
    cgpgNome: '',
    cgpgNomes: [],
    professores: [],
    alunosRepresentantes: [],
    convidados: [],
    linhasEmBrancoProfessores: 2,
    linhasEmBrancoAlunos: 2,
    linhasEmBrancoConvidados: 2,
    incluirTabelaDeliberacoes: true,
    incluirQuadroResultadoFinal: metadata.bimestreKey === 'FINAL'
  };
}

export default function ConselhoAtaEditor({
  chaveTurmaBimestre,
  metadata,
  alunos,
  ataInicial,
  observacoesGeraisTurma,
  onSalvarAta
}: ConselhoAtaEditorProps) {
  const [ata, setAta] = useState<AtaConselhoTurmaData>(() => criarAtaPadrao(metadata, ataInicial));
  const [salvando, setSalvando] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [mostrarPreview, setMostrarPreview] = useState(false);
  const [sugerindoAtaIa, setSugerindoAtaIa] = useState(false);
  const [erroSugestaoIa, setErroSugestaoIa] = useState<string | null>(null);
  const [ataAntesSugestao, setAtaAntesSugestao] = useState<{
    aberturaPanorama: string;
    oqueFoiFaladoDiscurso: string;
    oqueFoiPensadoEstrategias: string;
    decisoesEncaminhamentos: string;
  } | null>(null);

  // Participantes carregados do servidor (Gestão dos usuários + Professores do horário da turma)
  const [gestaoLista, setGestaoLista] = useState<ParticipanteServidor[]>([]);
  const [gestaoDetalhada, setGestaoDetalhada] = useState<GestaoDetalhadaServidor>({
    diretores: [],
    vices: [],
    cgpgs: []
  });
  const [professoresLista, setProfessoresLista] = useState<ParticipanteServidor[]>([]);
  const [professoresDaTurmaLista, setProfessoresDaTurmaLista] = useState<ParticipanteServidor[]>([]);
  const [carregandoPart, setCarregandoPart] = useState(false);
  const [buscaProf, setBuscaProf] = useState('');

  // Inputs manuais para adicionar participantes
  const [novoProfNome, setNovoProfNome] = useState('');
  const [novoProfDisc, setNovoProfDisc] = useState('');
  const [alunoRepSelect, setAlunoRepSelect] = useState('');
  const [novoAlunoNome, setNovoAlunoNome] = useState('');
  const [novoAlunoDet, setNovoAlunoDet] = useState('Representante de Turma');
  const [novoConvNome, setNovoConvNome] = useState('');
  const [novoConvFunc, setNovoConvFunc] = useState('');

  // Reinicializa rascunho quando muda a turma/bimestre
  useEffect(() => {
    setAta(criarAtaPadrao(metadata, ataInicial));
    setAtaAntesSugestao(null);
    setErroSugestaoIa(null);
  }, [chaveTurmaBimestre, metadata.bimestreKey]);

  // Busca equipe gestora (usuarios) e professores da turma (horário de aula) e preenche automaticamente os assinantes
  useEffect(() => {
    let cancelled = false;
    const turmaQuery = metadata.turmaNormalizada || metadata.turmaOriginal || '';
    const loadParticipantes = async () => {
      setCarregandoPart(true);
      try {
        const res = await fetch(
          `/api/conselho-especial/participantes?turma=${encodeURIComponent(turmaQuery)}`,
          {
            method: 'GET',
            headers: getAuthHeaders()
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const gestao: ParticipanteServidor[] = Array.isArray(data.gestao) ? data.gestao : [];
        const profs: ParticipanteServidor[] = Array.isArray(data.professores) ? data.professores : [];
        const profsTurma: ParticipanteServidor[] = Array.isArray(data.professoresDaTurma)
          ? data.professoresDaTurma
          : [];
        const det: GestaoDetalhadaServidor = {
          diretores: Array.isArray(data.gestaoDetalhada?.diretores)
            ? data.gestaoDetalhada.diretores
            : gestao.filter(g => g.roleNorm === 'DIRETOR'),
          vices: Array.isArray(data.gestaoDetalhada?.vices)
            ? data.gestaoDetalhada.vices
            : gestao.filter(g => g.roleNorm === 'VICE_DIRETOR'),
          cgpgs: Array.isArray(data.gestaoDetalhada?.cgpgs)
            ? data.gestaoDetalhada.cgpgs
            : gestao.filter(g => g.roleNorm === 'CGPG')
        };

        setGestaoLista(gestao);
        setGestaoDetalhada(det);
        setProfessoresLista(profs);
        setProfessoresDaTurmaLista(profsTurma);

        const dirAuto = det.diretores[0]?.nome || 'Rodrigo José Guergolet';
        const vicesAuto = det.vices.map(v => v.nome).filter(Boolean);
        const cgpgsAuto = det.cgpgs.map(c => c.nome).filter(Boolean);
        const profsTurmaAssinaturas: ParticipanteAssinaturaAta[] = profsTurma.map(p => ({
          nome: p.nome,
          detalhe: p.disciplina || p.cargo || 'Docente'
        }));

        setAta(prev => {
          const vicesAtuais = normalizarListaNomes(prev.viceDirecaoNomes, prev.viceDirecaoNome);
          const cgpgsAtuais = normalizarListaNomes(prev.cgpgNomes, prev.cgpgNome);
          const vicesFinais = vicesAtuais.length > 0 ? vicesAtuais : vicesAuto;
          const cgpgsFinais = cgpgsAtuais.length > 0 ? cgpgsAtuais : cgpgsAuto;

          return {
            ...prev,
            direcaoNome: prev.direcaoNome?.trim() ? prev.direcaoNome : dirAuto,
            viceDirecaoNomes: vicesFinais,
            viceDirecaoNome: vicesFinais.join('; '),
            cgpgNomes: cgpgsFinais,
            cgpgNome: cgpgsFinais.join('; '),
            professores: prev.professores.length > 0 ? prev.professores : profsTurmaAssinaturas
          };
        });
      } catch {
        // Silencioso: usuário ainda pode digitar manualmente
      } finally {
        if (!cancelled) setCarregandoPart(false);
      }
    };
    loadParticipantes();
    return () => {
      cancelled = true;
    };
  }, [chaveTurmaBimestre, metadata.turmaNormalizada, metadata.turmaOriginal]);

  const stats = useMemo(() => resumirEstatisticasTurma(alunos), [alunos]);
  const ativosOrdenados = useMemo(
    () => [...alunos].filter(a => a.isAtivo).sort((a, b) => a.numChamada - b.numChamada),
    [alunos]
  );

  const profSet = useMemo(
    () => new Set(ata.professores.map(p => p.nome.trim().toUpperCase())),
    [ata.professores]
  );

  const profsTurmaMap = useMemo(() => {
    const map = new Map<string, ParticipanteServidor>();
    professoresDaTurmaLista.forEach(p => map.set(p.nome.trim().toUpperCase(), p));
    return map;
  }, [professoresDaTurmaLista]);

  // Ordena colocando os professores do horário desta turma no topo do seletor
  const professoresFiltrados = useMemo(() => {
    const q = buscaProf.trim().toLowerCase();
    const combinadosMap = new Map<string, ParticipanteServidor>();
    professoresDaTurmaLista.forEach(p => combinadosMap.set(p.nome.trim().toUpperCase(), p));
    professoresLista.forEach(p => {
      const k = p.nome.trim().toUpperCase();
      if (!combinadosMap.has(k)) combinadosMap.set(k, p);
    });
    const todos = Array.from(combinadosMap.values());
    const filtrados = q
      ? todos.filter(p => p.nome.toLowerCase().includes(q) || p.disciplina.toLowerCase().includes(q))
      : todos;
    return filtrados.sort((a, b) => {
      const aTurma = profsTurmaMap.has(a.nome.trim().toUpperCase()) ? 0 : 1;
      const bTurma = profsTurmaMap.has(b.nome.trim().toUpperCase()) ? 0 : 1;
      if (aTurma !== bTurma) return aTurma - bTurma;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [professoresLista, professoresDaTurmaLista, profsTurmaMap, buscaProf]);

  const vicesEditaveis = useMemo(() => {
    const list = normalizarListaNomes(ata.viceDirecaoNomes, ata.viceDirecaoNome);
    return list.length > 0 ? list : [''];
  }, [ata.viceDirecaoNomes, ata.viceDirecaoNome]);

  const cgpgsEditaveis = useMemo(() => {
    const list = normalizarListaNomes(ata.cgpgNomes, ata.cgpgNome);
    return list.length > 0 ? list : [''];
  }, [ata.cgpgNomes, ata.cgpgNome]);

  const atualizarVices = (proximaLista: string[]) => {
    const limpos = proximaLista.map(v => v.trim()).filter(Boolean);
    setAta(prev => ({
      ...prev,
      viceDirecaoNomes: proximaLista,
      viceDirecaoNome: limpos.join('; ')
    }));
  };

  const atualizarCgpgs = (proximaLista: string[]) => {
    const limpos = proximaLista.map(c => c.trim()).filter(Boolean);
    setAta(prev => ({
      ...prev,
      cgpgNomes: proximaLista,
      cgpgNome: limpos.join('; ')
    }));
  };

  const reaplicarGestaoAutomatica = () => {
    const dirAuto = gestaoDetalhada.diretores[0]?.nome || 'Rodrigo José Guergolet';
    const vicesAuto = gestaoDetalhada.vices.map(v => v.nome).filter(Boolean);
    const cgpgsAuto = gestaoDetalhada.cgpgs.map(c => c.nome).filter(Boolean);
    setAta(prev => ({
      ...prev,
      direcaoNome: dirAuto,
      viceDirecaoNomes: vicesAuto,
      viceDirecaoNome: vicesAuto.join('; '),
      cgpgNomes: cgpgsAuto,
      cgpgNome: cgpgsAuto.join('; ')
    }));
  };

  const aplicarProfessoresDaTurmaHorario = () => {
    if (professoresDaTurmaLista.length === 0) return;
    setAta(prev => ({
      ...prev,
      professores: professoresDaTurmaLista.map(p => ({
        nome: p.nome,
        detalhe: p.disciplina || p.cargo || 'Docente'
      }))
    }));
  };

  const toggleProfessorSistema = (p: ParticipanteServidor) => {
    const key = p.nome.trim().toUpperCase();
    const infoTurma = profsTurmaMap.get(key);
    setAta(prev => {
      const existe = prev.professores.some(item => item.nome.trim().toUpperCase() === key);
      if (existe) {
        return {
          ...prev,
          professores: prev.professores.filter(item => item.nome.trim().toUpperCase() !== key)
        };
      }
      return {
        ...prev,
        professores: [
          ...prev.professores,
          { nome: p.nome, detalhe: infoTurma?.disciplina || p.disciplina || p.cargo || 'Docente' }
        ]
      };
    });
  };

  const selecionarTodosProfessores = () => {
    setAta(prev => {
      const map = new Map<string, ParticipanteAssinaturaAta>();
      prev.professores.forEach(p => map.set(p.nome.trim().toUpperCase(), p));
      professoresLista.forEach(p => {
        const key = p.nome.trim().toUpperCase();
        if (!map.has(key)) {
          const infoTurma = profsTurmaMap.get(key);
          map.set(key, { nome: p.nome, detalhe: infoTurma?.disciplina || p.disciplina || 'Docente' });
        }
      });
      return { ...prev, professores: Array.from(map.values()) };
    });
  };

  const adicionarProfessorManual = () => {
    const nome = novoProfNome.trim();
    if (!nome) return;
    setAta(prev => ({
      ...prev,
      professores: [...prev.professores, { nome, detalhe: novoProfDisc.trim() || 'Professor(a)' }]
    }));
    setNovoProfNome('');
    setNovoProfDisc('');
  };

  const adicionarAlunoDaTurma = () => {
    const nome = alunoRepSelect.trim();
    if (!nome) return;
    if (ata.alunosRepresentantes.some(a => a.nome.toUpperCase() === nome.toUpperCase())) {
      setAlunoRepSelect('');
      return;
    }
    setAta(prev => ({
      ...prev,
      alunosRepresentantes: [
        ...prev.alunosRepresentantes,
        { nome, detalhe: `Representante Discente · ${metadata.turmaNormalizada}` }
      ]
    }));
    setAlunoRepSelect('');
  };

  const adicionarAlunoManual = () => {
    const nome = novoAlunoNome.trim();
    if (!nome) return;
    setAta(prev => ({
      ...prev,
      alunosRepresentantes: [
        ...prev.alunosRepresentantes,
        { nome, detalhe: novoAlunoDet.trim() || `Representante Discente · ${metadata.turmaNormalizada}` }
      ]
    }));
    setNovoAlunoNome('');
  };

  const adicionarConvidado = () => {
    const nome = novoConvNome.trim();
    if (!nome) return;
    setAta(prev => ({
      ...prev,
      convidados: [...prev.convidados, { nome, detalhe: novoConvFunc.trim() || 'Convidado(a)' }]
    }));
    setNovoConvNome('');
    setNovoConvFunc('');
  };

  // Redige a Ata Oficial via Gemini (server-side com cache e proteção de cota) considerando tudo o que foi escrito sobre a turma no bimestre
  const sugerirAtaComGemini = async () => {
    if (sugerindoAtaIa) return;
    setSugerindoAtaIa(true);
    setErroSugestaoIa(null);
    const controller = new AbortController();
    const abortTimer = window.setTimeout(() => controller.abort(), 45000);
    try {
      const estudantesRelevantes = alunos
        .filter(a => {
          const temParecer = Boolean(a.deliberacao?.parecer?.trim());
          const temDelib =
            a.deliberacao?.status !== 'PENDENTE' ||
            (a.deliberacao?.resultadoFinal && a.deliberacao.resultadoFinal !== 'PENDENTE') ||
            Boolean(a.deliberacao?.turmaAnoSeguinte?.trim());
          return (
            temParecer ||
            temDelib ||
            a.precisaConversaConselho ||
            a.reprovandoPorFaltasGlobal ||
            a.comNotaVermelhaBimestre ||
            a.isAEE ||
            a.possuiBuscaAtiva ||
            a.totalOcorrenciasDisciplinares > 0
          );
        })
        .map(a => {
          const disciplinasVermelhas = Object.values(a.disciplinas || {})
            .filter(d => d?.notaVermelha)
            .map(d => d.nome || d.codigo)
            .filter(Boolean);
          const statusKey = a.deliberacao?.status || 'PENDENTE';
          const resKey = a.deliberacao?.resultadoFinal || 'PENDENTE';
          return {
            chaveAluno: a.chaveAluno,
            nome: a.nome,
            status: statusKey,
            statusLabel: DELIBERACAO_LABELS[statusKey] || statusKey,
            resultadoFinal: resKey,
            resultadoFinalLabel: RESULTADO_FINAL_LABELS[resKey] || resKey,
            turmaAnoSeguinte: a.deliberacao?.turmaAnoSeguinte || '',
            parecer: a.deliberacao?.parecer || '',
            isAEE: a.isAEE,
            infoAEE: a.infoAEE || '',
            freqAnualStr: a.freqAnualStr || '',
            freqBimestreStr: a.freqBimestreStr || '',
            qtdNotasVermelhas: a.qtdNotasVermelhas || 0,
            disciplinasVermelhas,
            motivosConselho: a.motivosConselho || [],
            precisaConversaConselho: a.precisaConversaConselho,
            reprovandoPorFaltasGlobal: a.reprovandoPorFaltasGlobal,
            possuiBuscaAtiva: a.possuiBuscaAtiva,
            statusBuscaAtivaLabel: a.statusBuscaAtivaLabel || '',
            totalOcorrenciasDisciplinares: a.totalOcorrenciasDisciplinares || 0
          };
        });

      const res = await fetch('/api/conselho-especial/sugerir-ata', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders()
        },
        body: JSON.stringify({
          chaveTurmaBimestre,
          metadata: {
            anoLetivo: metadata.anoLetivo,
            turmaNormalizada: metadata.turmaNormalizada,
            turmaOriginal: metadata.turmaOriginal,
            bimestreKey: metadata.bimestreKey,
            tipoFechamento: metadata.tipoFechamento,
            totalAulasDadas: metadata.totalAulasDadas
          },
          stats,
          observacoesGeraisTurma: observacoesGeraisTurma || '',
          estudantesRelevantes,
          rascunhoAtual: {
            aberturaPanorama: ata.aberturaPanorama,
            oqueFoiFaladoDiscurso: ata.oqueFoiFaladoDiscurso,
            oqueFoiPensadoEstrategias: ata.oqueFoiPensadoEstrategias,
            decisoesEncaminhamentos: ata.decisoesEncaminhamentos
          }
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sucesso) {
        throw new Error(data?.error || 'Não foi possível gerar a sugestão da Ata com a IA.');
      }

      setAtaAntesSugestao({
        aberturaPanorama: ata.aberturaPanorama,
        oqueFoiFaladoDiscurso: ata.oqueFoiFaladoDiscurso,
        oqueFoiPensadoEstrategias: ata.oqueFoiPensadoEstrategias,
        decisoesEncaminhamentos: ata.decisoesEncaminhamentos
      });

      setAta(prev => ({
        ...prev,
        aberturaPanorama: data.aberturaPanorama || prev.aberturaPanorama,
        oqueFoiFaladoDiscurso: data.oqueFoiFaladoDiscurso || prev.oqueFoiFaladoDiscurso,
        oqueFoiPensadoEstrategias: data.oqueFoiPensadoEstrategias || prev.oqueFoiPensadoEstrategias,
        decisoesEncaminhamentos: data.decisoesEncaminhamentos || prev.decisoesEncaminhamentos
      }));

      if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
        const f = data.fontes || {};
        const partesFonte: string[] = [];
        if (f.possuiObservacaoTurma) partesFonte.push('síntese da turma');
        if (f.qtdPareceresIndividuais > 0) partesFonte.push(`${f.qtdPareceresIndividuais} parecer(es)`);
        if (f.qtdDeliberacoes > 0) partesFonte.push(`${f.qtdDeliberacoes} deliberação(ões)`);
        if (f.qtdBuscaAtiva > 0) partesFonte.push(`${f.qtdBuscaAtiva} Busca Ativa`);
        if (f.qtdOcorrencias > 0) partesFonte.push(`${f.qtdOcorrencias} ocorrência(s)`);
        const resumoFontes =
          partesFonte.length > 0 ? ` Fontes usadas: ${partesFonte.join(', ')}.` : '';
        const cacheNota = data.fromCache ? ' (reaproveitado do cache sem gastar cota)' : '';
        (window as any).showToast(
          `Ata sugerida pela IA com base nos registros da turma.${resumoFontes}${cacheNota}`,
          'success',
          5500
        );
      }
    } catch (err: any) {
      const msg =
        err?.name === 'AbortError'
          ? 'Tempo esgotado ao aguardar resposta da IA. Tente novamente em instantes ou use "Gerar Ata (Sem IA)".'
          : err?.message || 'Erro ao gerar sugestão da Ata com o Gemini.';
      setErroSugestaoIa(msg);
      if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
        (window as any).showToast(msg, 'error', 6000);
      }
    } finally {
      window.clearTimeout(abortTimer);
      setSugerindoAtaIa(false);
    }
  };

  // Monta a Ata Oficial instantaneamente SEM IA, usando todos os dados do Mapão, síntese geral da turma, pareceres individuais, deliberações, Busca Ativa e ocorrências
  const gerarAtaSemIa = () => {
    setErroSugestaoIa(null);
    const ativos = alunos.filter(a => a.isAtivo);
    const isFinal = metadata.bimestreKey === 'FINAL';
    const reprovFaltas = ativos.filter(a => a.reprovandoPorFaltasGlobal);
    const crit4 = ativos.filter(a => a.criticoNotas4Mais);
    const comVermelha = ativos.filter(a => a.comNotaVermelhaBimestre);
    const pauta = ativos.filter(a => a.precisaConversaConselho);
    const baLista = ativos.filter(a => a.possuiBuscaAtiva);
    const faltandoBa = ativos.filter(a => a.faltandoBuscaAtivaCritica);
    const aeeLista = ativos.filter(a => a.isAEE);
    const comOcorrencias = ativos.filter(a => a.totalOcorrenciasDisciplinares > 0);
    const comParecer = alunos.filter(a => Boolean(a.deliberacao?.parecer?.trim()));
    const deliberados = ativos.filter(
      a =>
        a.deliberacao.status !== 'PENDENTE' ||
        (isFinal && a.deliberacao.resultadoFinal && a.deliberacao.resultadoFinal !== 'PENDENTE')
    );

    const obsTurmaLimpa = String(observacoesGeraisTurma || '').trim();

    const criterioPautaTexto = isFinal
      ? `Critério de análise do Conselho Final (Retenção ou Aprovação): estudantes com 4 ou mais notas vermelhas (${crit4.length}) ou frequência anual inferior a 75% (${reprovFaltas.length}), totalizando ${pauta.length} caso(s) em pauta.`
      : `Critério de análise do Conselho Bimestral: estudantes com nota vermelha no bimestre (${comVermelha.length}) ou abaixo de 75% de presença anual no mapão global (${reprovFaltas.length}), totalizando ${pauta.length} caso(s) em pauta.`;

    const aberturaPartes: string[] = [
      `A sessão do ${metadata.tipoFechamento} (${metadata.anoLetivo}) da turma ${metadata.turmaNormalizada} iniciou-se com a leitura dos indicadores oficiais do Mapão, contemplando ${stats.totalAtivos} estudante(s) ativo(s) e ${stats.totalTransferidos} transferido(s)/inativo(s), frequência média global anual de ${stats.mediaFreqAnual ?? '—'}% e média geral de rendimento em ${stats.mediaNotasTurma !== null ? stats.mediaNotasTurma.toFixed(1) : '—'}. ${criterioPautaTexto}`
    ];
    if (obsTurmaLimpa) {
      aberturaPartes.push(`Síntese geral registrada pela equipe sobre a turma: ${obsTurmaLimpa}`);
    }
    const abertura = aberturaPartes.join('\n\n');

    const partesFalado: string[] = [];
    if (reprovFaltas.length > 0) {
      partesFalado.push(
        `Quanto à frequência, foram analisados os ${reprovFaltas.length} estudante(s) abaixo de 75% no mapão global anual: ${reprovFaltas
          .map(a => `${a.nome} (${a.freqAnualStr})`)
          .join(', ')}, verificando justificativas, atestados e necessidade de compensação de ausências.${isFinal ? ' Casos avaliados individualmente para deliberação final.' : ''}`
      );
    }
    if (isFinal) {
      if (crit4.length > 0) {
        partesFalado.push(
          `No rendimento final, foram debatidos os ${crit4.length} estudante(s) com 4 ou mais notas vermelhas (< 5,0): ${crit4
            .map(a => `${a.nome} (${a.qtdNotasVermelhas} verm.)`)
            .join(', ')}. Os demais estudantes com menos de 4 notas vermelhas e frequência anual igual ou superior a 75% seguem aprovados.`
        );
      }
    } else if (comVermelha.length > 0) {
      const verm1a3Count = comVermelha.filter(a => a.alertaNotas1a3).length;
      partesFalado.push(
        `No rendimento bimestral, foram analisados os ${comVermelha.length} estudante(s) com nota vermelha (< 5,0) no período (${crit4.length} com 4 ou mais vermelhas e ${verm1a3Count} com 1 a 3 vermelhas): ${comVermelha
          .map(a => `${a.nome} (${a.qtdNotasVermelhas} verm.)`)
          .join(', ')}.`
      );
    }
    if (comParecer.length > 0) {
      const linhasParecer = comParecer.map(a => {
        const parecerTxt = a.deliberacao.parecer.trim().replace(/\s+/g, ' ');
        const tags: string[] = [];
        if (a.deliberacao.status !== 'PENDENTE') {
          tags.push(DELIBERACAO_LABELS[a.deliberacao.status] || a.deliberacao.status);
        }
        if (isFinal && a.deliberacao.resultadoFinal && a.deliberacao.resultadoFinal !== 'PENDENTE') {
          tags.push(RESULTADO_FINAL_LABELS[a.deliberacao.resultadoFinal] || a.deliberacao.resultadoFinal);
        }
        return `${a.nome}${tags.length > 0 ? ` (${tags.join(' · ')})` : ''}: ${parecerTxt}`;
      });
      partesFalado.push(`Pareceres individuais registrados durante o conselho:\n${linhasParecer.join('\n')}`);
    }
    if (baLista.length > 0 || faltandoBa.length > 0) {
      partesFalado.push(
        `No acompanhamento de Busca Ativa, constam ${baLista.length} estudante(s) com registro ativo (${baLista
          .slice(0, 10)
          .map(a => `${a.nome}${a.statusBuscaAtivaLabel ? ` - ${a.statusBuscaAtivaLabel}` : ''}`)
          .join(', ')}${baLista.length > 10 ? ' e outros' : ''})${faltandoBa.length > 0 ? ` e ${faltandoBa.length} estudante(s) abaixo de 75% anual pendente(s) de abertura formal de Busca Ativa` : ''}.`
      );
    }
    if (comOcorrencias.length > 0) {
      partesFalado.push(
        `Foram consideradas ainda as ocorrências pedagógicas/disciplinares registradas no período envolvendo ${comOcorrencias.length} estudante(s): ${comOcorrencias
          .slice(0, 10)
          .map(a => `${a.nome} (${a.totalOcorrenciasDisciplinares})`)
          .join(', ')}${comOcorrencias.length > 10 ? ' e outros' : ''}.`
      );
    }
    if (partesFalado.length === 0) {
      partesFalado.push(
        isFinal
          ? 'Não houve estudantes enquadrados nos critérios de retenção no Conselho Final (4 ou mais notas vermelhas ou menos de 75% de presença anual), confirmando o aproveitamento regular da turma.'
          : 'Não houve estudantes com nota vermelha no bimestre nem abaixo de 75% de presença anual no mapão global nesta turma.'
      );
    }

    const estrategiasPartes: string[] = [];
    if (isFinal) {
      estrategiasPartes.push(
        'O colegiado realizou análise individualizada dos estudantes em situação de risco por rendimento ou frequência anual, ponderando o percurso formativo, os registros pedagógicos, a participação nas atividades de recuperação e compensação de ausências, definindo os casos de aprovação pelo conselho ou retenção e a enturmação pedagógica para o próximo ano letivo.'
      );
    } else {
      estrategiasPartes.push(
        'Como estratégias pedagógicas definidas pelo coletivo: (1) convocar responsáveis, intensificar a Busca Ativa e aplicar atividades de compensação de ausências (AC) para estudantes abaixo de 75% de frequência global anual; (2) desenvolver recuperação contínua e intensiva em sala de aula, com acompanhamento próximo pela Tutoria PEI e pela Coordenação Pedagógica para estudantes com notas abaixo do esperado.'
      );
    }
    if (aeeLista.length > 0) {
      estrategiasPartes.push(
        `Garantir continuidade das adaptações curriculares, flexibilizações avaliativas e acompanhamento especializado para os ${aeeLista.length} estudante(s) público-alvo da Educação Especial (AEE) da turma (${aeeLista.map(a => a.nome).join(', ')}).`
      );
    }
    const pensado = estrategiasPartes.join('\n\n');

    const decisoesPartes: string[] = [];
    if (deliberados.length > 0) {
      const porStatus = new Map<string, string[]>();
      deliberados.forEach(a => {
        if (a.deliberacao.status !== 'PENDENTE') {
          const label = DELIBERACAO_LABELS[a.deliberacao.status] || a.deliberacao.status;
          const lista = porStatus.get(label) || [];
          lista.push(a.nome);
          porStatus.set(label, lista);
        }
      });
      if (porStatus.size > 0) {
        const resumoGrupos = Array.from(porStatus.entries())
          .map(([label, nomes]) => `${label}: ${nomes.join(', ')}`)
          .join('; ');
        decisoesPartes.push(
          `Ficaram oficialmente deliberados ${deliberados.length} encaminhamento(s) individual(is): ${resumoGrupos}.`
        );
      }
    }
    if (isFinal) {
      decisoesPartes.push(
        `Na consolidação do Conselho Final da turma ${metadata.turmaNormalizada}, registraram-se ${stats.aprovadosCount} aprovado(s), ${stats.aprovadosConselhoCount} aprovado(s) pelo Conselho, ${stats.reprovadosCount} retido(s)${stats.pendentesFinalCount > 0 ? ` e ${stats.pendentesFinalCount} pendente(s) de definição` : ''}, com respectivo planejamento de enturmação para ${metadata.anoLetivo + 1}.`
      );
    } else if (decisoesPartes.length === 0) {
      decisoesPartes.push(
        'Ficou deliberado o encaminhamento dos casos abaixo de 75% anual para Busca Ativa e compensação de ausências, bem como a convocação de responsáveis e o acompanhamento de recuperação contínua dos estudantes com notas vermelhas no bimestre.'
      );
    }
    const decisoes = decisoesPartes.join('\n\n');

    setAtaAntesSugestao({
      aberturaPanorama: ata.aberturaPanorama,
      oqueFoiFaladoDiscurso: ata.oqueFoiFaladoDiscurso,
      oqueFoiPensadoEstrategias: ata.oqueFoiPensadoEstrategias,
      decisoesEncaminhamentos: ata.decisoesEncaminhamentos
    });

    setAta(prev => ({
      ...prev,
      aberturaPanorama: abertura,
      oqueFoiFaladoDiscurso: partesFalado.join('\n\n'),
      oqueFoiPensadoEstrategias: pensado,
      decisoesEncaminhamentos: decisoes
    }));

    if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
      (window as any).showToast(
        `Ata montada instantaneamente sem IA (${comParecer.length} parecer(es) e ${deliberados.length} deliberação(ões) incluídos).`,
        'success',
        4500
      );
    }
  };

  const desfazerSugestaoIa = () => {
    if (!ataAntesSugestao) return;
    setAta(prev => ({
      ...prev,
      ...ataAntesSugestao
    }));
    setAtaAntesSugestao(null);
  };

  const handleSalvar = async () => {
    setSalvando(true);
    try {
      await onSalvarAta(ata);
    } finally {
      setSalvando(false);
    }
  };

  const handleGerarPdf = async () => {
    setGerandoPdf(true);
    try {
      await onSalvarAta(ata);
      await exportarAtaConselhoOficialPDF(metadata, alunos, ata, observacoesGeraisTurma);
      if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
        (window as any).showToast('Ata Oficial do Conselho gerada em PDF e pronta para impressão.', 'success', 4000);
      }
    } catch (err: any) {
      if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
        (window as any).showToast(err?.message || 'Erro ao gerar PDF da Ata.', 'error', 4000);
      }
    } finally {
      setGerandoPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* CABEÇALHO DO CONSTRUTOR DE ATA */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <FileText className="w-3.5 h-3.5 text-slate-700" />
            <span>Livro Oficial de Atas · {metadata.turmaNormalizada}</span>
            <span aria-hidden="true">·</span>
            <span>{metadata.tipoFechamento}</span>
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Redação da Ata e Folha de Assinaturas do Conselho (PDF)
          </h3>
          <p className="text-xs text-slate-600">
            Registre o que foi falado, pensado e decidido no conselho, selecione os professores, equipe gestora, estudantes e convidados, e gere a Ata oficial pronta para impressão.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={sugerindoAtaIa}
            onClick={gerarAtaSemIa}
            title="Monta os 4 blocos da Ata na hora, sem usar IA nem internet externa, usando todos os indicadores, síntese da turma, pareceres individuais, deliberações, Busca Ativa e ocorrências"
            className="px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Gerar Ata (Sem IA)</span>
          </button>

          <button
            type="button"
            disabled={sugerindoAtaIa}
            onClick={sugerirAtaComGemini}
            title="Lê a síntese geral da turma, pareceres individuais, deliberações, Busca Ativa e ocorrências do bimestre e redige a Ata com IA"
            className="px-3 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {sugerindoAtaIa ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{sugerindoAtaIa ? 'Redigindo Ata...' : 'Sugerir com IA'}</span>
          </button>

          {ataAntesSugestao && !sugerindoAtaIa && (
            <button
              type="button"
              onClick={desfazerSugestaoIa}
              title="Restaurar o texto que estava nos campos antes da sugestão da IA"
              className="px-2.5 py-2 text-xs font-semibold text-slate-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Desfazer</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMostrarPreview(v => !v)}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {mostrarPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{mostrarPreview ? 'Ocultar Prévia' : 'Pré-visualizar Ata'}</span>
          </button>

          <button
            type="button"
            disabled={salvando || gerandoPdf}
            onClick={handleSalvar}
            className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{salvando ? 'Salvando...' : 'Salvar Rascunho'}</span>
          </button>

          <button
            type="button"
            disabled={gerandoPdf || salvando}
            onClick={handleGerarPdf}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {gerandoPdf ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            <span>{gerandoPdf ? 'Gerando PDF...' : 'Gerar Ata Oficial em PDF'}</span>
          </button>
        </div>
      </div>

      {/* ALERTA DE ERRO DA SUGESTÃO POR IA */}
      {erroSugestaoIa && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs flex items-start justify-between gap-3"
        >
          <span>{erroSugestaoIa}</span>
          <button
            type="button"
            onClick={() => setErroSugestaoIa(null)}
            className="text-red-700 hover:text-red-900 font-semibold shrink-0 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* PRÉVIA COMPACTA DA ATA (OPCIONAL) */}
      {mostrarPreview && (
        <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs font-serif">
          <div className="border-b border-slate-300 pb-3 text-center space-y-1">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Governo do Estado de São Paulo · E.E. Prof. Clóvis de Lucca
            </div>
            <div className="text-base font-bold text-slate-900">
              {ata.tituloPersonalizado?.trim() ||
                (metadata.bimestreKey === 'FINAL'
                  ? `ATA DO CONSELHO DE CLASSE E SÉRIE FINAL — ${metadata.anoLetivo}`
                  : `ATA DO CONSELHO DE CLASSE (${metadata.tipoFechamento.toUpperCase()}) — ${metadata.anoLetivo}`)}
            </div>
            <div className="text-xs text-slate-600">
              Turma: {metadata.turmaNormalizada} · Data: {ata.dataReuniao} · Horário: {ata.horarioInicio} às {ata.horarioFim} · Local: {ata.localReuniao}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-800 font-sans">
            <div className="space-y-2">
              <div>
                <span className="font-bold text-slate-900">I. Abertura e Panorama: </span>
                <span>{ata.aberturaPanorama || 'Será preenchido com os indicadores oficiais do Mapão.'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-900">II. O que foi Falado e Discutido: </span>
                <span>{ata.oqueFoiFaladoDiscurso || '(Sem registro até o momento)'}</span>
              </div>
            </div>
            <div className="space-y-2">
              <div>
                <span className="font-bold text-slate-900">III. O que foi Pensado e Proposto: </span>
                <span>{ata.oqueFoiPensadoEstrategias || '(Sem registro até o momento)'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-900">IV. Decisões Coletivas: </span>
                <span>{ata.decisoesEncaminhamentos || '(Sem registro até o momento)'}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 font-sans flex flex-wrap gap-x-4 gap-y-1">
            <span>
              Gestão: {1 + Math.max(1, vicesEditaveis.filter(v => v.trim()).length) + Math.max(1, cgpgsEditaveis.filter(c => c.trim()).length)} espaços (Direção, {Math.max(1, vicesEditaveis.filter(v => v.trim()).length)} Vice(s), {Math.max(1, cgpgsEditaveis.filter(c => c.trim()).length)} CGPG)
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Professores: {ata.professores.length} selecionados + {ata.linhasEmBrancoProfessores} linhas em branco
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Alunos: {ata.alunosRepresentantes.length} + {ata.linhasEmBrancoAlunos} em branco
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Convidados: {ata.convidados.length} + {ata.linhasEmBrancoConvidados} em branco
            </span>
          </div>
        </div>
      )}

      {/* BLOCO 1: METADADOS DA SESSÃO + REGISTROS DO QUE FOI FALADO, PENSADO E DISCUTIDO */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
            1. Dados da Sessão e Relato Oficial da Reunião
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Data do Conselho</label>
              <input
                type="date"
                value={ata.dataReuniao}
                onChange={e => setAta(prev => ({ ...prev, dataReuniao: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Início</label>
              <input
                type="time"
                value={ata.horarioInicio}
                onChange={e => setAta(prev => ({ ...prev, horarioInicio: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Encerramento</label>
              <input
                type="time"
                value={ata.horarioFim}
                onChange={e => setAta(prev => ({ ...prev, horarioFim: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Local</label>
              <input
                type="text"
                value={ata.localReuniao}
                onChange={e => setAta(prev => ({ ...prev, localReuniao: e.target.value }))}
                placeholder="Sala dos Professores"
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Título Personalizado da Ata (opcional — deixe em branco para usar o título oficial automático)
            </label>
            <input
              type="text"
              value={ata.tituloPersonalizado || ''}
              onChange={e => setAta(prev => ({ ...prev, tituloPersonalizado: e.target.value }))}
              placeholder={
                metadata.bimestreKey === 'FINAL'
                  ? `ATA DO CONSELHO DE CLASSE E SÉRIE FINAL — ${metadata.anoLetivo}`
                  : `ATA DO CONSELHO DE CLASSE (${metadata.tipoFechamento.toUpperCase()}) — ${metadata.anoLetivo}`
              }
              className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              I. Abertura e Panorama Inicial do Mapão (complemento ao resumo numérico)
            </label>
            <textarea
              rows={2}
              value={ata.aberturaPanorama}
              onChange={e => setAta(prev => ({ ...prev, aberturaPanorama: e.target.value }))}
              placeholder="Descreva a abertura dos trabalhos pela Equipe Gestora, contextualização do bimestre/ano e panorama geral da turma..."
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              II. O que foi Falado e Discutido no Conselho (notas vermelhas e faltas globais)
            </label>
            <textarea
              rows={4}
              value={ata.oqueFoiFaladoDiscurso}
              onChange={e => setAta(prev => ({ ...prev, oqueFoiFaladoDiscurso: e.target.value }))}
              placeholder={
                metadata.bimestreKey === 'FINAL'
                  ? 'Registre a discussão de retenção ou aprovação dos estudantes com 4 ou mais notas vermelhas ou menos de 75% de presença anual...'
                  : 'Registre os apontamentos sobre os estudantes com nota vermelha no bimestre e sobre os casos estourados em faltas no mapão global (<75% anual)...'
              }
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              III. O que foi Pensado e Proposto (estratégias pedagógicas, compensação de ausências e recuperação)
            </label>
            <textarea
              rows={4}
              value={ata.oqueFoiPensadoEstrategias}
              onChange={e => setAta(prev => ({ ...prev, oqueFoiPensadoEstrategias: e.target.value }))}
              placeholder="Registre as estratégias definidas pelo conselho para recuperação de notas vermelhas, compensação de faltas (AC) e acompanhamento familiar..."
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              IV. Decisões Coletivas, Encaminhamentos e Combinados Finais
            </label>
            <textarea
              rows={3}
              value={ata.decisoesEncaminhamentos}
              onChange={e => setAta(prev => ({ ...prev, decisoesEncaminhamentos: e.target.value }))}
              placeholder="Registre o que ficou oficialmente definido pelo conselho (convocações de família, encaminhamentos de promoção/retenção no conselho final, prazos e responsáveis)..."
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400 resize-y"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={ata.incluirTabelaDeliberacoes}
                onChange={e => setAta(prev => ({ ...prev, incluirTabelaDeliberacoes: e.target.checked }))}
                className="rounded border-slate-300 text-slate-900"
              />
              <span>Incluir Quadro de Deliberações Individuais (Pauta)</span>
            </label>
            {metadata.bimestreKey === 'FINAL' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ata.incluirQuadroResultadoFinal}
                  onChange={e => setAta(prev => ({ ...prev, incluirQuadroResultadoFinal: e.target.checked }))}
                  className="rounded border-slate-300 text-slate-900"
                />
                <span>Incluir Quadro de Resultado Final e Turma {metadata.anoLetivo + 1}</span>
              </label>
            )}
          </div>
        </div>

        {/* BLOCO 2: PARTICIPANTES E ESPAÇOS DE ASSINATURA PARA IMPRESSÃO */}
        <div className="xl:col-span-5 space-y-5">
          {/* 2A. EQUIPE GESTORA */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-slate-700" />
                <span>2. Equipe Gestora (Direção, Vices e CGPG)</span>
              </h4>
              <div className="flex items-center gap-2">
                {carregandoPart && <span className="text-[11px] text-slate-400">Buscando equipe...</span>}
                {!carregandoPart && gestaoLista.length > 0 && (
                  <button
                    type="button"
                    onClick={reaplicarGestaoAutomatica}
                    className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
                    title="Preencher novamente Diretor, Vice-Diretores e CGPG a partir do cadastro de usuários"
                  >
                    Atualizar dos Usuários
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Direção Escolar</label>
                <input
                  type="text"
                  list="lista-gestao-ata"
                  value={ata.direcaoNome}
                  onChange={e => setAta(prev => ({ ...prev, direcaoNome: e.target.value }))}
                  placeholder="Nome completo do(a) Diretor(a)"
                  className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Vice-Direção Escolar ({vicesEditaveis.filter(v => v.trim()).length})
                  </label>
                  <button
                    type="button"
                    onClick={() => atualizarVices([...vicesEditaveis, ''])}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Adicionar Vice</span>
                  </button>
                </div>
                {vicesEditaveis.map((viceNome, vIdx) => (
                  <div key={`vice_${vIdx}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      list="lista-gestao-ata"
                      value={viceNome}
                      onChange={e => {
                        const copia = [...vicesEditaveis];
                        copia[vIdx] = e.target.value;
                        atualizarVices(copia);
                      }}
                      placeholder={`Nome completo do(a) Vice-Diretor(a) ${vicesEditaveis.length > 1 ? vIdx + 1 : ''}`}
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
                    />
                    {vicesEditaveis.length > 1 && (
                      <button
                        type="button"
                        onClick={() => atualizarVices(vicesEditaveis.filter((_, i) => i !== vIdx))}
                        className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer shrink-0"
                        title="Remover Vice-Diretor(a)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    CGPG (Coordenação Pedagógica)
                  </label>
                  {cgpgsEditaveis.length < 3 && (
                    <button
                      type="button"
                      onClick={() => atualizarCgpgs([...cgpgsEditaveis, ''])}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Adicionar CGPG</span>
                    </button>
                  )}
                </div>
                {cgpgsEditaveis.map((cgpgNomeItem, cIdx) => (
                  <div key={`cgpg_${cIdx}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      list="lista-gestao-ata"
                      value={cgpgNomeItem}
                      onChange={e => {
                        const copia = [...cgpgsEditaveis];
                        copia[cIdx] = e.target.value;
                        atualizarCgpgs(copia);
                      }}
                      placeholder="Nome completo do(a) CGPG"
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
                    />
                    {cgpgsEditaveis.length > 1 && (
                      <button
                        type="button"
                        onClick={() => atualizarCgpgs(cgpgsEditaveis.filter((_, i) => i !== cIdx))}
                        className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer shrink-0"
                        title="Remover CGPG"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <datalist id="lista-gestao-ata">
                {gestaoLista.map(g => (
                  <option key={g.nome} value={g.nome}>
                    {g.cargo}
                  </option>
                ))}
              </datalist>
            </div>
          </div>

          {/* 2B. CORPO DOCENTE (VÁRIOS PROFESSORES — PREENCHIDO AUTOMATICAMENTE PELO HORÁRIO DA TURMA) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-slate-700" />
                <span>3. Professores para Assinatura ({ata.professores.length})</span>
              </h4>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {professoresDaTurmaLista.length > 0 && (
                  <button
                    type="button"
                    onClick={aplicarProfessoresDaTurmaHorario}
                    className="font-semibold text-indigo-700 hover:text-indigo-900 underline cursor-pointer"
                    title="Substituir pela lista exata de professores que dão aula para esta turma segundo o Horário Escolar"
                  >
                    Horário da turma ({professoresDaTurmaLista.length})
                  </button>
                )}
                {professoresLista.length > 0 && (
                  <button
                    type="button"
                    onClick={selecionarTodosProfessores}
                    className="font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
                  >
                    Todos ({professoresLista.length})
                  </button>
                )}
                {ata.professores.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAta(prev => ({ ...prev, professores: [] }))}
                    className="font-semibold text-rose-700 hover:text-rose-800 underline cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {professoresDaTurmaLista.length > 0 && (
              <p className="text-[11px] text-slate-600">
                Preenchido automaticamente com os <span className="font-semibold text-slate-800">{professoresDaTurmaLista.length} professores</span> vinculados ao horário de aula da turma <span className="font-semibold text-slate-800">{metadata.turmaNormalizada}</span>. Você pode marcar ou remover livremente.
              </p>
            )}

            {professoresFiltrados.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={buscaProf}
                    onChange={e => setBuscaProf(e.target.value)}
                    placeholder="Filtrar professor(a) ou disciplina cadastrada..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {professoresFiltrados.map(p => {
                    const key = p.nome.trim().toUpperCase();
                    const checked = profSet.has(key);
                    const daTurma = profsTurmaMap.get(key);
                    const discLabel = daTurma?.disciplina || p.disciplina;
                    return (
                      <button
                        key={p.nome}
                        type="button"
                        onClick={() => toggleProfessorSistema(p)}
                        className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          checked ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold">{p.nome}</span>
                          {daTurma && (
                            <span
                              className={`ml-1.5 text-[10px] font-semibold uppercase tracking-wide ${
                                checked ? 'text-emerald-300' : 'text-indigo-700'
                              }`}
                            >
                              · Turma
                            </span>
                          )}
                          {discLabel && (
                            <span className={`ml-1.5 text-[11px] ${checked ? 'text-slate-300' : 'text-slate-500'}`}>
                              · {discLabel}
                            </span>
                          )}
                        </div>
                        {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Adicionar Professor manualmente */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={novoProfNome}
                onChange={e => setNovoProfNome(e.target.value)}
                placeholder="Nome do(a) Professor(a)"
                className="sm:col-span-6 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
              />
              <input
                type="text"
                value={novoProfDisc}
                onChange={e => setNovoProfDisc(e.target.value)}
                placeholder="Disciplina / Componente Curricular"
                className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-400"
              />
              <button
                type="button"
                onClick={adicionarProfessorManual}
                className="sm:col-span-2 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {ata.professores.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1">
                {ata.professores.map((p, idx) => (
                  <div
                    key={`${p.nome}_${idx}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-semibold text-slate-900">{p.nome}</span>
                      {p.detalhe && <span className="text-slate-500 ml-1.5">({p.detalhe})</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAta(prev => ({
                          ...prev,
                          professores: prev.professores.filter((_, i) => i !== idx)
                        }))
                      }
                      className="text-slate-400 hover:text-rose-700 cursor-pointer shrink-0"
                      title="Remover professor"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-slate-600 font-medium">
                Linhas em branco extras para professores na impressão:
              </span>
              <input
                type="number"
                min={0}
                max={30}
                value={ata.linhasEmBrancoProfessores}
                onChange={e =>
                  setAta(prev => ({
                    ...prev,
                    linhasEmBrancoProfessores: Math.max(0, Math.min(30, parseInt(e.target.value, 10) || 0))
                  }))
                }
                className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-md"
              />
            </div>
          </div>

          {/* 2C. ESTUDANTES REPRESENTANTES & CONVIDADOS */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                <GraduationCap className="w-4 h-4 text-slate-700" />
                <span>4. Alunos Representantes ({ata.alunosRepresentantes.length})</span>
              </h4>

              {ativosOrdenados.length > 0 && (
                <div className="flex gap-2">
                  <select
                    value={alunoRepSelect}
                    onChange={e => setAlunoRepSelect(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 cursor-pointer"
                  >
                    <option value="">Selecionar estudante da turma...</option>
                    {ativosOrdenados.map(a => (
                      <option key={a.chaveAluno} value={a.nome}>
                        {a.numChamada} - {a.nome}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={adicionarAlunoDaTurma}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Incluir
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={novoAlunoNome}
                  onChange={e => setNovoAlunoNome(e.target.value)}
                  placeholder="Ou digite nome do(a) estudante"
                  className="sm:col-span-6 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <input
                  type="text"
                  value={novoAlunoDet}
                  onChange={e => setNovoAlunoDet(e.target.value)}
                  placeholder="Função / Representação"
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <button
                  type="button"
                  onClick={adicionarAlunoManual}
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {ata.alunosRepresentantes.length > 0 && (
                <div className="space-y-1">
                  {ata.alunosRepresentantes.map((al, idx) => (
                    <div
                      key={`${al.nome}_${idx}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {al.nome} {al.detalhe ? `(${al.detalhe})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAta(prev => ({
                            ...prev,
                            alunosRepresentantes: prev.alunosRepresentantes.filter((_, i) => i !== idx)
                          }))
                        }
                        className="text-slate-400 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">Linhas em branco para alunos na impressão:</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={ata.linhasEmBrancoAlunos}
                  onChange={e =>
                    setAta(prev => ({
                      ...prev,
                      linhasEmBrancoAlunos: Math.max(0, Math.min(15, parseInt(e.target.value, 10) || 0))
                    }))
                  }
                  className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
            </div>

            {/* CONVIDADOS */}
            <div className="space-y-2.5 pt-3 border-t border-slate-100">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-slate-700" />
                <span>5. Convidados / Responsáveis / Equipe de Apoio ({ata.convidados.length})</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={novoConvNome}
                  onChange={e => setNovoConvNome(e.target.value)}
                  placeholder="Nome do(a) convidado(a)"
                  className="sm:col-span-6 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <input
                  type="text"
                  value={novoConvFunc}
                  onChange={e => setNovoConvFunc(e.target.value)}
                  placeholder="Função ou vínculo"
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <button
                  type="button"
                  onClick={adicionarConvidado}
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {ata.convidados.length > 0 && (
                <div className="space-y-1">
                  {ata.convidados.map((c, idx) => (
                    <div
                      key={`${c.nome}_${idx}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {c.nome} {c.detalhe ? `(${c.detalhe})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAta(prev => ({
                            ...prev,
                            convidados: prev.convidados.filter((_, i) => i !== idx)
                          }))
                        }
                        className="text-slate-400 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">Linhas em branco para convidados na impressão:</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={ata.linhasEmBrancoConvidados}
                  onChange={e =>
                    setAta(prev => ({
                      ...prev,
                      linhasEmBrancoConvidados: Math.max(0, Math.min(15, parseInt(e.target.value, 10) || 0))
                    }))
                  }
                  className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

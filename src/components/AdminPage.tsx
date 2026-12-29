import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, deleteDoc, setDoc, doc, invalidateClientCollectionCache } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { normalizarCargo, obterUsuarioAtivoCompleto, isDiretorReal } from '../modules/authHelper';
import {
  obterAnoLetivoVigente,
  definirAnoLetivoVigenteLocal,
  limparCachesLocaisVirada
} from '../modules/anoLetivoHelper';
import { showToast, obterRoleAtual } from '../modules/modernRuntimeBridge';

interface UsuarioDoc {
  id: string;
  nome?: string;
  email?: string;
  cargo?: string;
  nivel?: string;
  nivelAcesso?: string;
  senha?: string;
  professorVinculado?: string;
}

interface NomeHorarioResumo {
  nome: string;
  aulas: number;
  turmas: number;
  disciplinas: string[];
}

function normalizarTextoComparacao(v?: string): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function sugerirNomeHorarioParaUsuario(
  u: UsuarioDoc,
  nomesHorario: NomeHorarioResumo[]
): string {
  const nomeNorm = normalizarTextoComparacao(u.nome);
  if (!nomeNorm || nomesHorario.length === 0) return '';
  const tokensUser = nomeNorm.split(' ').filter((t) => t.length >= 2 && !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E'].includes(t));
  if (tokensUser.length === 0) return '';

  // 1. Match exato
  const exact = nomesHorario.find((n) => normalizarTextoComparacao(n.nome) === nomeNorm);
  if (exact) return exact.nome;

  // 2. Todos os tokens do nome no horário existem no nome completo do perfil (ex: "ANA PAULA" -> "ANA PAULA SILVA")
  let melhorNome = '';
  let melhorScore = 0;
  for (const item of nomesHorario) {
    const itemNorm = normalizarTextoComparacao(item.nome);
    const tokensItem = itemNorm.split(' ').filter((t) => t.length >= 2 && !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E'].includes(t));
    if (tokensItem.length === 0) continue;

    let score = 0;
    const todosTokensNoPerfil = tokensItem.every((tk) => tokensUser.includes(tk));
    if (todosTokensNoPerfil && tokensItem[0] === tokensUser[0]) {
      score = 100 + tokensItem.length * 10;
    } else if (tokensItem[0] === tokensUser[0]) {
      const comuns = tokensItem.filter((tk) => tokensUser.includes(tk)).length;
      if (comuns >= 2) {
        score = 80 + comuns * 5;
      } else if (tokensItem.length === 1) {
        // Só o primeiro nome no horário: só sugere se for único entre os nomes do horário
        const qtdMesmoPrimeiro = nomesHorario.filter((x) => {
          const tks = normalizarTextoComparacao(x.nome).split(' ');
          return tks[0] === tokensItem[0];
        }).length;
        if (qtdMesmoPrimeiro === 1) score = 60;
      }
    }

    if (score > melhorScore) {
      melhorScore = score;
      melhorNome = item.nome;
    }
  }
  return melhorScore >= 60 ? melhorNome : '';
}

function sugerirPerfilParaNomeHorario(
  nomeHorario: string,
  usuarios: UsuarioDoc[]
): UsuarioDoc | null {
  const itemNorm = normalizarTextoComparacao(nomeHorario);
  if (!itemNorm || usuarios.length === 0) return null;
  const tokensItem = itemNorm
    .split(' ')
    .filter((t) => t.length >= 2 && !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'PROF', 'PROFA'].includes(t));
  if (tokensItem.length === 0) return null;

  let melhor: UsuarioDoc | null = null;
  let melhorScore = 0;

  for (const u of usuarios) {
    const userNorm = normalizarTextoComparacao(u.nome);
    if (!userNorm || userNorm === itemNorm) continue;
    const tokensUser = userNorm
      .split(' ')
      .filter((t) => t.length >= 2 && !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'PROF', 'PROFA'].includes(t));
    if (tokensUser.length === 0) continue;

    let score = 0;
    const todosTokensNoPerfil = tokensItem.every((tk) => tokensUser.includes(tk));
    if (todosTokensNoPerfil && tokensItem[0] === tokensUser[0]) {
      score = 100 + tokensItem.length * 10;
    } else if (tokensItem[0] === tokensUser[0]) {
      const comuns = tokensItem.filter((tk) => tokensUser.includes(tk)).length;
      if (comuns >= 2) {
        score = 80 + comuns * 5;
      } else if (tokensItem.length === 1) {
        const qtdUsuariosMesmoPrimeiro = usuarios.filter((x) => {
          const tks = normalizarTextoComparacao(x.nome).split(' ');
          return tks[0] === tokensItem[0];
        }).length;
        if (qtdUsuariosMesmoPrimeiro === 1) score = 65;
      }
    }

    if (score > melhorScore) {
      melhorScore = score;
      melhor = u;
    }
  }

  return melhorScore >= 65 ? melhor : null;
}

function limparCachesHorarioLocais() {
  try {
    [
      'clovis_horarios_cache',
      'clovis_cadastro_professores',
      'clovis_cadastros_base',
      'clovis_grade_custom',
      'clovis_indisponibilidade_professores'
    ].forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });
    // Limpa também o cache em memória RAM do cliente (TTL 10min) para evitar reexibição de nomes antigos
    [
      'horarios',
      'clovis_horarios_cache',
      'config_escola',
      'professores',
      'clovis_cadastro_professores',
      'usuarios'
    ].forEach((col) => {
      try {
        invalidateClientCollectionCache(col);
      } catch {}
    });
    if (typeof window !== 'undefined') {
      (window as any).gradeCache = [];
      window.dispatchEvent(new CustomEvent('clovis_entity_deleted'));
      if (typeof (window as any).carregarGradeHorarios === 'function') {
        (window as any).carregarGradeHorarios(true).catch?.(() => {});
      }
    }
  } catch {}
}

const CARGOS_SISTEMA = [
  { value: 'DIRETOR', label: 'Diretor' },
  { value: 'VICE_DIRETOR', label: 'Vice-Diretor' },
  { value: 'SENIOR_GOE', label: 'Sênior / GOE' },
  { value: 'CGPG', label: 'CGPG / Coordenação' },
  { value: 'PAAC', label: 'Professor PAAC' },
  { value: 'SECRETARIA', label: 'Secretaria Escolar' },
  { value: 'PROFESSOR', label: 'Professor' },
  { value: 'PROF_AEE', label: 'Professor AEE' },
  { value: 'PROF_RECOMPOSICAO', label: 'Professor Recomposição' },
  { value: 'SUPERVISOR_ENSINO', label: 'Supervisor de Ensino (Somente Leitura)' }
];

export default function AdminPage() {
  const [roleNorm, setRoleNorm] = useState(() => normalizarCargo(obterRoleAtual()));
  const ehDiretor = roleNorm === 'DIRETOR';
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), [roleNorm]);
  const anoVigente = obterAnoLetivoVigente();

  useEffect(() => {
    const syncRole = () => setRoleNorm(normalizarCargo(obterRoleAtual()));
    window.addEventListener('taborrolechange', syncRole);
    window.addEventListener('clovis_role_changed', syncRole);
    window.addEventListener('clovis_simulated_user_changed', syncRole);
    window.addEventListener('storage', syncRole);
    return () => {
      window.removeEventListener('taborrolechange', syncRole);
      window.removeEventListener('clovis_role_changed', syncRole);
      window.removeEventListener('clovis_simulated_user_changed', syncRole);
      window.removeEventListener('storage', syncRole);
    };
  }, []);

  const [aba, setAba] = useState<'usuarios' | 'vinculos_horario' | 'virada' | 'backup' | 'identidade'>('usuarios');
  const [usuarios, setUsuarios] = useState<UsuarioDoc[]>([]);
  const [nomesHorario, setNomesHorario] = useState<NomeHorarioResumo[]>([]);
  const [totalSlotsGrade, setTotalSlotsGrade] = useState(0);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [buscaUser, setBuscaUser] = useState('');

  // Estado da aba Vínculo com Horário
  const [buscaVinculo, setBuscaVinculo] = useState('');
  const [filtroStatusVinculo, setFiltroStatusVinculo] = useState<'todos' | 'diferente' | 'sem_vinculo' | 'sincronizado'>('todos');
  const [draftVinculos, setDraftVinculos] = useState<Record<string, string>>({});
  const [salvandoVinculoId, setSalvandoVinculoId] = useState<string | null>(null);
  const [sincronizandoLote, setSincronizandoLote] = useState(false);
  const [confirmandoLoteNomeCompleto, setConfirmandoLoteNomeCompleto] = useState(false);
  const [mesclagemDestino, setMesclagemDestino] = useState<Record<string, string>>({});
  const [mesclandoNome, setMesclandoNome] = useState<string | null>(null);

  // Form alteração da própria senha (todos os perfis fora do DIRETOR)
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarNovaSenha, setConfirmarNovaSenha] = useState('');
  const [mostrarSenhas, setMostrarSenhas] = useState(false);
  const [salvandoMinhaSenha, setSalvandoMinhaSenha] = useState(false);

  // Form usuário (exclusivo DIRETOR)
  const [editUserId, setEditUserId] = useState<string | null>(null);
  const [uNome, setUNome] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uSenha, setUSenha] = useState('');
  const [uCargo, setUCargo] = useState('PROFESSOR');
  const [uProfVinculado, setUProfVinculado] = useState('');
  const [uAplicarNomeCompletoHorario, setUAplicarNomeCompletoHorario] = useState(true);
  const [salvandoUser, setSalvandoUser] = useState(false);

  // Virada de Ano
  const [viradaPreview, setViradaPreview] = useState<any | null>(null);
  const [carregandoPreview, setCarregandoPreview] = useState(false);
  const [backupFeitoNaSessao, setBackupFeitoNaSessao] = useState(false);
  const [fraseConfirmacao, setFraseConfirmacao] = useState('');
  const [executandoVirada, setExecutandoVirada] = useState(false);

  // Backup
  const [baixandoBackup, setBaixandoBackup] = useState(false);

  // Identidade visual
  const [logoPreview, setLogoPreview] = useState<string>(() => {
    try {
      return localStorage.getItem('clovis_custom_logo') || '';
    } catch {
      return '';
    }
  });
  const [salvandoLogo, setSalvandoLogo] = useState(false);

  const carregarVinculosHorario = useCallback(async () => {
    if (!ehDiretor) return;
    try {
      const res = await fetch('/api/admin/horarios-vinculos', { headers: getAuthHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setNomesHorario(Array.isArray(data.nomesHorario) ? data.nomesHorario : []);
        setTotalSlotsGrade(Number(data.totalSlotsGrade || 0));
      }
    } catch {
      // Silencioso para não bloquear tela de usuários caso grade esteja vazia
    }
  }, [ehDiretor]);

  const carregarUsuarios = useCallback(async () => {
    if (!ehDiretor) return;
    setLoadingUsers(true);
    try {
      const snap = await getDocs(collection(db, 'usuarios'));
      const lista: UsuarioDoc[] = [];
      snap.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        lista.push({ ...data, id: d.id || data.id });
      });
      lista.sort((a, b) => String(a.nome || a.email || '').localeCompare(String(b.nome || b.email || ''), 'pt-BR'));
      setUsuarios(lista);
      setDraftVinculos(() => {
        const next: Record<string, string> = {};
        for (const u of lista) {
          next[u.id] = String(u.professorVinculado || '');
        }
        return next;
      });
      if (typeof window !== 'undefined') (window as any).usuariosCache = lista;
    } catch (err: any) {
      showToast(err?.message || 'Erro ao carregar usuários.', 'error');
    } finally {
      setLoadingUsers(false);
    }
  }, [ehDiretor]);

  useEffect(() => {
    if (ehDiretor) {
      carregarUsuarios();
      carregarVinculosHorario();
    } else {
      setUsuarios([]);
      setNomesHorario([]);
    }
  }, [ehDiretor, carregarUsuarios, carregarVinculosHorario]);

  const usuariosVisiveis = useMemo(() => {
    if (!ehDiretor) return [];
    const q = buscaUser.trim().toLowerCase();
    if (!q) return usuarios;
    return usuarios.filter((u) =>
      `${u.nome || ''} ${u.email || ''} ${u.cargo || u.nivelAcesso || ''} ${u.professorVinculado || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [usuarios, ehDiretor, buscaUser]);

  const nomesHorarioSetNorm = useMemo(() => {
    const map = new Map<string, NomeHorarioResumo>();
    for (const item of nomesHorario) {
      map.set(normalizarTextoComparacao(item.nome), item);
    }
    return map;
  }, [nomesHorario]);

  const resumoVinculos = useMemo(() => {
    let sincronizados = 0;
    let diferentes = 0;
    let semVinculo = 0;
    let naoLeciona = 0;
    const nomesConectadosNorm = new Set<string>();

    for (const u of usuarios) {
      const vinc = String(draftVinculos[u.id] ?? u.professorVinculado ?? '').trim();
      const nomeNorm = normalizarTextoComparacao(u.nome);
      const vincNorm = normalizarTextoComparacao(vinc);

      if (vinc === '__SEM_VINCULO__') {
        naoLeciona += 1;
      } else if (!vinc) {
        // Verifica se o próprio nome completo já está na grade mesmo sem campo preenchido
        if (nomeNorm && nomesHorarioSetNorm.has(nomeNorm)) {
          sincronizados += 1;
          nomesConectadosNorm.add(nomeNorm);
        } else {
          semVinculo += 1;
        }
      } else {
        nomesConectadosNorm.add(vincNorm);
        if (vincNorm === nomeNorm && nomesHorarioSetNorm.has(nomeNorm)) {
          sincronizados += 1;
        } else if (vincNorm === nomeNorm) {
          sincronizados += 1;
        } else {
          diferentes += 1;
        }
      }
    }

    const nomesSemPerfil = nomesHorario.filter(
      (item) => !nomesConectadosNorm.has(normalizarTextoComparacao(item.nome))
    );

    return { sincronizados, diferentes, semVinculo, naoLeciona, nomesSemPerfil };
  }, [usuarios, draftVinculos, nomesHorario, nomesHorarioSetNorm]);

  const usuariosVinculoFiltrados = useMemo(() => {
    const q = buscaVinculo.trim().toLowerCase();
    return usuarios.filter((u) => {
      const vinc = String(draftVinculos[u.id] ?? u.professorVinculado ?? '').trim();
      const nomeNorm = normalizarTextoComparacao(u.nome);
      const vincNorm = normalizarTextoComparacao(vinc);

      const isNaoLeciona = vinc === '__SEM_VINCULO__';
      const isSincronizado =
        !isNaoLeciona &&
        ((vincNorm !== '' && vincNorm === nomeNorm) ||
          (!vincNorm && nomeNorm !== '' && nomesHorarioSetNorm.has(nomeNorm)));
      const isDiferente = !isNaoLeciona && vincNorm !== '' && vincNorm !== nomeNorm;
      const isSemVinculo = !isNaoLeciona && !isSincronizado && !isDiferente;

      if (filtroStatusVinculo === 'diferente' && !isDiferente) return false;
      if (filtroStatusVinculo === 'sem_vinculo' && !isSemVinculo) return false;
      if (filtroStatusVinculo === 'sincronizado' && !isSincronizado) return false;

      if (!q) return true;
      return `${u.nome || ''} ${u.email || ''} ${u.cargo || ''} ${vinc}`.toLowerCase().includes(q);
    });
  }, [usuarios, draftVinculos, buscaVinculo, filtroStatusVinculo, nomesHorarioSetNorm]);

  const alterarMinhaSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senhaAtual.trim()) {
      showToast('Informe sua senha atual.', 'warning');
      return;
    }
    if (novaSenha.trim().length < 4) {
      showToast('A nova senha deve ter pelo menos 4 caracteres.', 'warning');
      return;
    }
    if (novaSenha.trim() !== confirmarNovaSenha.trim()) {
      showToast('A confirmação da nova senha não confere.', 'warning');
      return;
    }
    setSalvandoMinhaSenha(true);
    try {
      const res = await fetch('/api/auth/alterar-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          senhaAtual: senhaAtual.trim(),
          novaSenha: novaSenha.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Não foi possível alterar sua senha.');
      }
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarNovaSenha('');
      showToast(data?.message || 'Senha alterada com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao alterar senha.', 'error');
    } finally {
      setSalvandoMinhaSenha(false);
    }
  };

  const iniciarEdicaoUsuario = (u: UsuarioDoc) => {
    if (!ehDiretor) return;
    setEditUserId(u.id);
    setUNome(u.nome || '');
    setUEmail(u.email || '');
    setUSenha('');
    setUCargo(normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR'));
    setUProfVinculado(String(u.professorVinculado || ''));
    setUAplicarNomeCompletoHorario(true);
  };

  const limparFormUsuario = () => {
    setEditUserId(null);
    setUNome('');
    setUEmail('');
    setUSenha('');
    setUCargo('PROFESSOR');
    setUProfVinculado('');
    setUAplicarNomeCompletoHorario(true);
  };

  const iniciarCadastroParaNomeHorario = (nomeHorario: string) => {
    setEditUserId(null);
    setUNome('');
    setUEmail('');
    setUSenha('');
    setUCargo('PROFESSOR');
    setUProfVinculado(nomeHorario);
    setUAplicarNomeCompletoHorario(true);
    setAba('usuarios');
    showToast(
      `Preencha o Nome Completo, e-mail e senha para criar a conta de "${nomeHorario}". Ao cadastrar, o horário ficará automaticamente só com o Nome Completo.`,
      'info',
      5000
    );
  };

  const salvarUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ehDiretor) return;
    if (!uNome.trim() || !uEmail.trim()) {
      showToast('Preencha nome e e-mail.', 'warning');
      return;
    }
    if (!editUserId && !uSenha.trim()) {
      showToast('Defina uma senha inicial para o novo usuário.', 'warning');
      return;
    }
    setSalvandoUser(true);
    try {
      const nomeFinal = uNome.trim();
      const vinculoSelecionado = uProfVinculado.trim();
      const usuarioAnterior = editUserId ? usuarios.find((u) => u.id === editUserId) : null;
      const vinculoAnterior = String(usuarioAnterior?.professorVinculado || '').trim();
      const temVinculoReal = Boolean(vinculoSelecionado) && vinculoSelecionado !== '__SEM_VINCULO__';
      const deveSincronizarGrade = temVinculoReal && uAplicarNomeCompletoHorario;

      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload: Record<string, any> = {
        nome: nomeFinal,
        email: uEmail.trim().toLowerCase(),
        cargo: uCargo,
        nivel: uCargo,
        nivelAcesso: uCargo,
        professorVinculado: deveSincronizarGrade ? nomeFinal : vinculoSelecionado,
        atualizadoEm: new Date().toISOString()
      };
      if (uSenha.trim()) {
        payload.senha = uSenha.trim();
      }

      let targetUserId = editUserId;
      if (editUserId) {
        await updateDoc(doc(db, 'usuarios', editUserId), payload);
        setUsuarios((prev) => prev.map((u) => (u.id === editUserId ? { ...u, ...payload } : u)));
        setDraftVinculos((prev) => ({ ...prev, [editUserId]: payload.professorVinculado }));
      } else {
        const novo: Record<string, any> = { ...payload, criadoEm: new Date().toISOString() };
        const ref = await addDoc(collection(db, 'usuarios'), novo);
        targetUserId = ref.id;
        setUsuarios((prev) => [{ id: ref.id, ...novo }, ...prev]);
        setDraftVinculos((prev) => ({ ...prev, [ref.id]: String(payload.professorVinculado || '') }));
      }

      if (deveSincronizarGrade && targetUserId) {
        const resSync = await fetch('/api/admin/vincular-perfil-horario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            operacoes: [
              {
                userId: targetUserId,
                professorVinculado: vinculoSelecionado,
                nomeHorarioOrigem: vinculoSelecionado,
                vinculoAnterior,
                aplicarNomeCompletoNoHorario: true
              }
            ]
          })
        });
        const dataSync = await resSync.json().catch(() => ({}));
        if (!resSync.ok) {
          throw new Error(dataSync?.error || 'Usuário salvo, mas houve erro ao unificar o nome no horário.');
        }
        limparCachesHorarioLocais();
        await carregarVinculosHorario();
        showToast(
          `${editUserId ? 'Usuário atualizado' : 'Usuário cadastrado'}! "${vinculoSelecionado}" foi substituído por "${nomeFinal}" (${dataSync.aulasAtualizadas || 0} aula(s), sem duplicados).`,
          'success',
          5000
        );
      } else {
        showToast(editUserId ? 'Usuário atualizado com sucesso!' : 'Usuário cadastrado com sucesso!', 'success');
      }

      limparFormUsuario();
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar usuário.', 'error');
    } finally {
      setSalvandoUser(false);
    }
  };

  const salvarVinculoIndividual = async (u: UsuarioDoc) => {
    if (!ehDiretor) return;
    const vinculoDraft = String(draftVinculos[u.id] ?? u.professorVinculado ?? '').trim();
    const isRealLink = Boolean(vinculoDraft) && vinculoDraft !== '__SEM_VINCULO__';

    if (isRealLink && !String(u.nome || '').trim()) {
      showToast('Este perfil não possui nome completo preenchido.', 'warning');
      return;
    }

    setSalvandoVinculoId(u.id);
    try {
      const res = await fetch('/api/admin/vincular-perfil-horario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          operacoes: [
            {
              userId: u.id,
              professorVinculado: vinculoDraft,
              nomeHorarioOrigem: vinculoDraft,
              aplicarNomeCompletoNoHorario: isRealLink
            }
          ]
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao salvar vínculo com o horário.');

      const novoVinculo = isRealLink ? String(u.nome || '').trim() : vinculoDraft;
      setUsuarios((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, professorVinculado: novoVinculo } : item))
      );
      setDraftVinculos((prev) => ({ ...prev, [u.id]: novoVinculo }));
      if (isRealLink) {
        limparCachesHorarioLocais();
        await carregarVinculosHorario();
        showToast(
          `Vinculado! No horário ficou apenas o Nome Completo "${novoVinculo}" (${data.aulasAtualizadas || 0} aula(s) atualizada(s)).`,
          'success',
          4500
        );
      } else {
        showToast('Situação do perfil atualizada!', 'success', 2500);
      }
    } catch (err: any) {
      showToast(err?.message || 'Erro ao atualizar vínculo.', 'error');
    } finally {
      setSalvandoVinculoId(null);
    }
  };

  const mesclarDuplicadoParaPerfil = async (nomeOrigem: string, userId: string) => {
    if (!ehDiretor || !nomeOrigem || !userId) {
      showToast('Selecione o perfil de destino para unificar este nome duplicado.', 'warning');
      return;
    }
    const targetUser = usuarios.find((u) => u.id === userId);
    setMesclandoNome(nomeOrigem);
    try {
      const res = await fetch('/api/admin/vincular-perfil-horario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          mesclagens: [{ nomeOrigem, userId }]
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao unificar nome duplicado.');

      limparCachesHorarioLocais();
      await Promise.all([carregarUsuarios(), carregarVinculosHorario()]);
      showToast(
        `Duplicado "${nomeOrigem}" removido! Todas as aulas foram unificadas em "${targetUser?.nome || 'Nome Completo'}" (${data.aulasAtualizadas || 0} aula(s)).`,
        'success',
        5000
      );
    } catch (err: any) {
      showToast(err?.message || 'Erro ao unificar duplicado.', 'error');
    } finally {
      setMesclandoNome(null);
    }
  };

  const unificarTodosDuplicadosDetectados = async () => {
    if (!ehDiretor) return;
    const mesclagens: Array<{ nomeOrigem: string; userId: string }> = [];
    for (const item of resumoVinculos.nomesSemPerfil) {
      const escolhidoId = mesclagemDestino[item.nome] || sugerirPerfilParaNomeHorario(item.nome, usuarios)?.id || '';
      if (escolhidoId) {
        mesclagens.push({ nomeOrigem: item.nome, userId: escolhidoId });
      }
    }
    if (mesclagens.length === 0) {
      showToast('Nenhum duplicado com perfil correspondente selecionado para unificar.', 'info');
      return;
    }

    setSincronizandoLote(true);
    try {
      const res = await fetch('/api/admin/vincular-perfil-horario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ mesclagens })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao unificar duplicados.');

      limparCachesHorarioLocais();
      await Promise.all([carregarUsuarios(), carregarVinculosHorario()]);
      showToast(
        `${mesclagens.length} nome(s) duplicado(s) unificado(s)! ${data.aulasAtualizadas || 0} aula(s) atualizada(s) para ficar apenas o Nome Completo.`,
        'success',
        5500
      );
    } catch (err: any) {
      showToast(err?.message || 'Erro ao unificar duplicados.', 'error');
    } finally {
      setSincronizandoLote(false);
    }
  };

  const aplicarSugestoesAutomaticas = () => {
    let sugeridos = 0;
    const next = { ...draftVinculos };
    for (const u of usuarios) {
      const atual = String(next[u.id] ?? u.professorVinculado ?? '').trim();
      if (atual) continue;
      const sugestao = sugerirNomeHorarioParaUsuario(u, nomesHorario);
      if (sugestao) {
        next[u.id] = sugestao;
        sugeridos += 1;
      }
    }
    setDraftVinculos(next);
    if (sugeridos > 0) {
      showToast(
        `${sugeridos} vínculo(s) sugerido(s)! Revise e clique em "Aplicar Vínculos (Só Nome Completo)".`,
        'info',
        4500
      );
    } else {
      showToast('Nenhuma nova sugestão automática encontrada para perfis sem vínculo.', 'info', 3000);
    }
  };

  const salvarTodosVinculosLote = async () => {
    if (!ehDiretor) return;
    const operacoes: Array<{
      userId: string;
      professorVinculado: string;
      nomeHorarioOrigem: string;
      aplicarNomeCompletoNoHorario: boolean;
    }> = [];

    for (const u of usuarios) {
      const original = String(u.professorVinculado || '').trim();
      const draft = String(draftVinculos[u.id] ?? original).trim();
      const nomeNorm = normalizarTextoComparacao(u.nome);
      const draftNorm = normalizarTextoComparacao(draft);
      const isRealLink = Boolean(draft) && draft !== '__SEM_VINCULO__';

      if (isRealLink && nomeNorm && (draftNorm !== nomeNorm || draft !== String(u.nome || '').trim())) {
        operacoes.push({
          userId: u.id,
          professorVinculado: draft,
          nomeHorarioOrigem: draft,
          aplicarNomeCompletoNoHorario: true
        });
      } else if (draft !== original) {
        operacoes.push({
          userId: u.id,
          professorVinculado: draft,
          nomeHorarioOrigem: draft,
          aplicarNomeCompletoNoHorario: isRealLink
        });
      }
    }

    if (operacoes.length === 0) {
      showToast('Todos os perfis vinculados já estão usando apenas o Nome Completo na grade.', 'info');
      return;
    }

    if (!confirmandoLoteNomeCompleto) {
      setConfirmandoLoteNomeCompleto(true);
      showToast(
        `Clique novamente em "Confirmar Vínculos (${operacoes.length})" para deixar apenas o Nome Completo na Grade Horária.`,
        'warning',
        5000
      );
      return;
    }

    setConfirmandoLoteNomeCompleto(false);
    setSincronizandoLote(true);
    try {
      const res = await fetch('/api/admin/vincular-perfil-horario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ operacoes })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao sincronizar vínculos em massa.');

      limparCachesHorarioLocais();
      await Promise.all([carregarUsuarios(), carregarVinculosHorario()]);
      showToast(
        `Concluído! ${data.usuariosAtualizados || 0} perfil(is) vinculado(s) e ${data.nomesRenomeados || 0} nome(s) consolidado(s) para ficar só o Nome Completo (${data.aulasAtualizadas || 0} aula(s)).`,
        'success',
        5500
      );
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar vínculos em lote.', 'error');
    } finally {
      setSincronizandoLote(false);
    }
  };

  const excluirUsuario = async (u: UsuarioDoc) => {
    if (!ehDiretor) return;
    if (!window.confirm(`Deseja excluir o usuário ${u.nome || u.email}?`)) return;
    try {
      await deleteDoc(doc(db, 'usuarios', u.id));
      setUsuarios((prev) => prev.filter((item) => item.id !== u.id));
      showToast('Usuário excluído.', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao excluir usuário.', 'error');
    }
  };

  const baixarBackupCompleto = async () => {
    if (!ehDiretor) return;
    setBaixandoBackup(true);
    try {
      const res = await fetch('/api/admin/backup-completo', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao gerar backup completo.');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_clovis_${anoVigente}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupFeitoNaSessao(true);
      showToast('Backup completo JSON baixado com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao baixar backup.', 'error');
    } finally {
      setBaixandoBackup(false);
    }
  };

  const carregarPreviaVirada = async () => {
    if (!ehDiretor) return;
    setCarregandoPreview(true);
    try {
      const res = await fetch('/api/admin/virada-ano-preview', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao calcular prévia.');
      setViradaPreview(data);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao consultar prévia da virada.', 'error');
    } finally {
      setCarregandoPreview(false);
    }
  };

  const executarViradaAno = async () => {
    if (!ehDiretor) return;
    if (!backupFeitoNaSessao) {
      showToast('Baixe primeiro o Backup Completo (JSON) antes de executar a Virada de Ano.', 'warning');
      return;
    }
    if (fraseConfirmacao.trim().toUpperCase() !== 'VIRADA DE ANO') {
      showToast('Digite exatamente VIRADA DE ANO para confirmar.', 'warning');
      return;
    }
    setExecutandoVirada(true);
    try {
      const res = await fetch('/api/admin/virada-ano-letivo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ confirmacao: fraseConfirmacao.trim(), backupConfirmado: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao consolidar Virada de Ano.');
      limparCachesLocaisVirada();
      if (data?.anoNovo) definirAnoLetivoVigenteLocal(Number(data.anoNovo));
      showToast(`Virada de Ano concluída para ${data?.anoNovo || anoVigente + 1}!`, 'success', 5000);
      setFraseConfirmacao('');
      setViradaPreview(null);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao executar virada de ano.', 'error', 5000);
    } finally {
      setExecutandoVirada(false);
    }
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const salvarLogoEscola = async () => {
    if (!ehDiretor || !logoPreview) return;
    setSalvandoLogo(true);
    try {
      // REGRA CRÍTICA: Nunca incluir id ou _id
      await setDoc(
        doc(db, 'configuracoes', 'identidade_visual'),
        { logoUrl: logoPreview, atualizadoEm: new Date().toISOString() },
        { merge: true }
      );
      localStorage.setItem('clovis_custom_logo', logoPreview);
      showToast('Logotipo da escola atualizado!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar logotipo.', 'error');
    } finally {
      setSalvandoLogo(false);
    }
  };

  // TODOS OS PERFIS FORA DO DIRETOR: acesso estritamente à alteração da própria senha
  if (!ehDiretor) {
    const emSimulacaoDiretor = isDiretorReal() && roleNorm !== 'DIRETOR';
    return (
      <div className="space-y-5 max-w-xl mx-auto">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-cyan-300 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-key" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Alterar Minha Senha</h2>
            <p className="text-xs text-slate-500">
              Perfil atual: <strong>{roleNorm}</strong> · Ano Letivo <strong>{anoVigente}</strong>
            </p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="font-bold text-slate-900">{usuarioAtivo?.nome || 'Usuário'}</div>
            <div className="text-slate-600">{usuarioAtivo?.email || '—'}</div>
            <div className="text-[11px] text-slate-500 pt-1">
              As configurações administrativas do sistema são exclusivas da Direção. Neste espaço você pode atualizar apenas a sua senha de acesso.
            </div>
          </div>

          {emSimulacaoDiretor && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
              <i className="fa-solid fa-circle-info mr-1.5" />
              Visualização simulada do perfil <strong>{roleNorm}</strong>: neste perfil o usuário visualiza exclusivamente esta tela de troca de senha.
            </div>
          )}

          <form onSubmit={alterarMinhaSenha} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Senha Atual *</label>
              <input
                type={mostrarSenhas ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={senhaAtual}
                onChange={(e) => setSenhaAtual(e.target.value)}
                placeholder="Digite sua senha atual"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Nova Senha *</label>
              <input
                type={mostrarSenhas ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                placeholder="Mínimo de 4 caracteres"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Confirmar Nova Senha *</label>
              <input
                type={mostrarSenhas ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={confirmarNovaSenha}
                onChange={(e) => setConfirmarNovaSenha(e.target.value)}
                placeholder="Repita a nova senha"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mostrarSenhas}
                onChange={(e) => setMostrarSenhas(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-blue-800"
              />
              Mostrar senhas
            </label>

            <div className="pt-1">
              <button
                type="submit"
                disabled={salvandoMinhaSenha}
                className="w-full py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-black cursor-pointer disabled:opacity-60 transition-colors"
              >
                <i className="fa-solid fa-lock mr-1.5" />
                {salvandoMinhaSenha ? 'Atualizando Senha...' : 'Salvar Nova Senha'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Cabeçalho (Exclusivo DIRETOR) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-cyan-300 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-sliders" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Administração, Usuários &amp; Banco de Dados
            </h2>
            <p className="text-xs text-slate-500">
              Ano Letivo Vigente: <strong>{anoVigente}</strong> · Perfil atual: <strong>{roleNorm}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {[
            { id: 'usuarios', label: 'Usuários', icon: 'fa-solid fa-users' },
            { id: 'vinculos_horario', label: 'Vínculo com Horário', icon: 'fa-solid fa-link' },
            { id: 'backup', label: 'Backup & Banco', icon: 'fa-solid fa-database' },
            { id: 'virada', label: 'Virada de Ano', icon: 'fa-solid fa-calendar-plus' },
            { id: 'identidade', label: 'Identidade Visual', icon: 'fa-solid fa-image' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                aba === t.id ? 'bg-white text-blue-950 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ABA USUÁRIOS */}
      {aba === 'usuarios' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Formulário */}
          <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 h-fit">
            <h3 className="text-sm font-black text-slate-900">
              {editUserId ? 'Editar Usuário' : 'Cadastrar Novo Usuário'}
            </h3>
            <form onSubmit={salvarUsuario} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={uNome}
                  onChange={(e) => setUNome(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">E-mail de Acesso *</label>
                <input
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {editUserId ? 'Nova Senha (deixe vazio para manter)' : 'Senha Inicial *'}
                </label>
                <input
                  type="text"
                  value={uSenha}
                  onChange={(e) => setUSenha(e.target.value)}
                  placeholder="Ex: Clovis@2027"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Perfil / Cargo</label>
                <select
                  value={uCargo}
                  onChange={(e) => setUCargo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                >
                  {CARGOS_SISTEMA.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nome no Horário <span className="font-normal text-slate-400">(conexão com a grade)</span>
                </label>
                <select
                  value={uProfVinculado}
                  onChange={(e) => {
                    setUProfVinculado(e.target.value);
                    setUAplicarNomeCompletoHorario(true);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                >
                  <option value="">— Automático / Sem vínculo definido —</option>
                  <option value="__SEM_VINCULO__">Não leciona (sem vínculo com grade)</option>
                  {uProfVinculado &&
                    uProfVinculado !== '__SEM_VINCULO__' &&
                    !nomesHorario.some(
                      (n) => normalizarTextoComparacao(n.nome) === normalizarTextoComparacao(uProfVinculado)
                    ) && (
                      <option value={uProfVinculado}>{uProfVinculado} (vínculo atual)</option>
                    )}
                  {nomesHorario.map((n) => (
                    <option key={n.nome} value={n.nome}>
                      {n.nome} ({n.aulas} aulas)
                    </option>
                  ))}
                </select>
                {uProfVinculado &&
                  uProfVinculado !== '__SEM_VINCULO__' &&
                  uNome.trim() &&
                  normalizarTextoComparacao(uProfVinculado) !== normalizarTextoComparacao(uNome) && (
                    <label className="mt-2 flex items-start gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-950 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uAplicarNomeCompletoHorario}
                        onChange={(e) => setUAplicarNomeCompletoHorario(e.target.checked)}
                        className="mt-0.5 w-3.5 h-3.5 accent-emerald-700 shrink-0"
                      />
                      <span>
                        Deixar <strong>só o Nome Completo "{uNome.trim()}"</strong> na Grade Horária (substituindo e removendo o nome "{uProfVinculado}")
                      </span>
                    </label>
                  )}
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={salvandoUser}
                  className="flex-1 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-black cursor-pointer disabled:opacity-60"
                >
                  {salvandoUser ? 'Salvando...' : editUserId ? 'Salvar Alterações' : 'Cadastrar Usuário'}
                </button>
                {editUserId && (
                  <button
                    type="button"
                    onClick={limparFormUsuario}
                    className="px-3 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Lista de Usuários */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <input
                type="text"
                value={buscaUser}
                onChange={(e) => setBuscaUser(e.target.value)}
                placeholder="Filtrar usuários por nome, e-mail, cargo ou vínculo no horário..."
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
              />
              <button
                type="button"
                onClick={() => setAba('vinculos_horario')}
                className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <i className="fa-solid fa-link mr-1.5" />
                Vínculo em Massa
              </button>
              <span className="text-xs font-bold text-slate-500 shrink-0">{usuariosVisiveis.length} usuário(s)</span>
            </div>

            {loadingUsers ? (
              <div className="p-10 text-center text-xs text-slate-500">Carregando usuários...</div>
            ) : (
              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-4 py-3">Nome / E-mail</th>
                      <th className="px-3 py-3">Perfil</th>
                      <th className="px-3 py-3">Vínculo no Horário</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usuariosVisiveis.map((u) => {
                      const vinc = String(u.professorVinculado || '').trim();
                      const ehMesmoNome =
                        vinc &&
                        vinc !== '__SEM_VINCULO__' &&
                        normalizarTextoComparacao(vinc) === normalizarTextoComparacao(u.nome);
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{u.nome || 'Sem nome'}</div>
                            <div className="text-[11px] text-slate-500">{u.email}</div>
                          </td>
                          <td className="px-3 py-3">
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200 text-[10px] font-extrabold">
                              {normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR')}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {vinc === '__SEM_VINCULO__' ? (
                              <span className="text-[11px] text-slate-400 font-semibold">Não leciona</span>
                            ) : vinc ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                  ehMesmoNome
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-amber-50 text-amber-900 border-amber-200'
                                }`}
                              >
                                <i className={`fa-solid ${ehMesmoNome ? 'fa-check' : 'fa-link'} text-[10px]`} />
                                {vinc}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Sem vínculo</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => iniciarEdicaoUsuario(u)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-900 font-bold mr-1 cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => excluirUsuario(u)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 cursor-pointer"
                              title="Excluir"
                            >
                              <i className="fa-solid fa-trash" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA VÍNCULO PERFIL ↔ NOME NO HORÁRIO */}
      {ehDiretor && aba === 'vinculos_horario' && (
        <div className="space-y-5">
          {/* Explicação + Ações principais */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  Conexão entre Perfis de Usuários e Nomes no Horário
                </h3>
                <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
                  <strong>Regra automática:</strong> fez o vínculo, o sistema substitui o nome abreviado e deixa <strong>somente o Nome Completo do perfil</strong> em toda a grade ({totalSlotsGrade} aulas / {nomesHorario.length} nomes). Nomes sem vínculo continuam intactos até você criar o usuário ou unificar duplicados abaixo.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={aplicarSugestoesAutomaticas}
                  disabled={sincronizandoLote}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <i className="fa-solid fa-wand-magic-sparkles mr-1.5 text-blue-700" />
                  Sugerir Vínculos
                </button>
                <button
                  type="button"
                  onClick={salvarTodosVinculosLote}
                  disabled={sincronizandoLote}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-black cursor-pointer disabled:opacity-50 ${
                    confirmandoLoteNomeCompleto
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : 'bg-blue-900 hover:bg-blue-800'
                  }`}
                >
                  <i className={`fa-solid ${confirmandoLoteNomeCompleto ? 'fa-check-double' : 'fa-link'} mr-1.5`} />
                  {sincronizandoLote
                    ? 'Sincronizando Grade...'
                    : confirmandoLoteNomeCompleto
                    ? 'Confirmar (Deixar Só Nome Completo)'
                    : 'Aplicar Vínculos (Só Nome Completo)'}
                </button>
                {confirmandoLoteNomeCompleto && !sincronizandoLote && (
                  <button
                    type="button"
                    onClick={() => setConfirmandoLoteNomeCompleto(false)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </div>

            {/* Indicadores */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] font-bold uppercase text-emerald-700">Só Nome Completo</div>
                <div className="text-xl font-black text-emerald-950 mt-0.5">{resumoVinculos.sincronizados}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-[10px] font-bold uppercase text-amber-800">Pendentes de Unificar</div>
                <div className="text-xl font-black text-amber-950 mt-0.5">{resumoVinculos.diferentes}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-500">Perfis sem Vínculo</div>
                <div className="text-xl font-black text-slate-900 mt-0.5">{resumoVinculos.semVinculo}</div>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                <div className="text-[10px] font-bold uppercase text-rose-700">Nomes no Horário sem Perfil</div>
                <div className="text-xl font-black text-rose-950 mt-0.5">{resumoVinculos.nomesSemPerfil.length}</div>
              </div>
            </div>
          </div>

          {/* Painel de Nomes no Horário sem Perfil (Duplicados + Aguardando criar usuário) */}
          {resumoVinculos.nomesSemPerfil.length > 0 && (() => {
            const itensComSugestao = resumoVinculos.nomesSemPerfil.map((item) => {
              const sugestao = sugerirPerfilParaNomeHorario(item.nome, usuarios);
              const selecionadoId = mesclagemDestino[item.nome] ?? sugestao?.id ?? '';
              return { item, sugestao, selecionadoId };
            });
            const totalComDestino = itensComSugestao.filter((x) => Boolean(x.selecionadoId)).length;

            return (
              <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <i className="fa-solid fa-triangle-exclamation text-amber-600" />
                      Nomes no Horário sem perfil conectado ({resumoVinculos.nomesSemPerfil.length}) — Duplicados ou aguardando criar usuário
                    </div>
                    <p className="text-[11px] text-amber-900/80 mt-0.5">
                      Se for um <strong>nome duplicado/abreviado</strong> de alguém que já tem conta, clique em <strong>Unificar no Nome Completo</strong> (remove a duplicata). Se o usuário ainda não existe, clique em <strong>+ Criar Usuário</strong> ou deixe como está até cadastrar.
                    </p>
                  </div>
                  {totalComDestino > 0 && (
                    <button
                      type="button"
                      disabled={sincronizandoLote || Boolean(mesclandoNome)}
                      onClick={unificarTodosDuplicadosDetectados}
                      className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-black whitespace-nowrap cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <i className="fa-solid fa-broom mr-1.5" />
                      Unificar Todos os Duplicados ({totalComDestino})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {itensComSugestao.map(({ item, sugestao, selecionadoId }) => {
                    const busyItem = mesclandoNome === item.nome || sincronizandoLote;
                    return (
                      <div
                        key={item.nome}
                        className="p-3 rounded-xl bg-white border border-amber-200/90 flex flex-col gap-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{item.nome}</span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                                {item.aulas} aula(s)
                              </span>
                              {item.aulas === 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                  Sobra no cadastro
                                </span>
                              )}
                            </div>
                            {sugestao && (
                              <div className="text-[11px] text-amber-800 font-semibold mt-0.5">
                                <i className="fa-solid fa-wand-magic-sparkles mr-1" />
                                Possível duplicado de: <strong>{sugestao.nome}</strong>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busyItem}
                            onClick={() => iniciarCadastroParaNomeHorario(item.nome)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-800 hover:text-blue-900 text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                            title="Criar uma conta nova de usuário já vinculada a este nome"
                          >
                            <i className="fa-solid fa-user-plus mr-1" />
                            Criar Usuário
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={selecionadoId}
                            disabled={busyItem}
                            onChange={(e) =>
                              setMesclagemDestino((prev) => ({ ...prev, [item.nome]: e.target.value }))
                            }
                            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-800"
                          >
                            <option value="">— Unificar com um perfil já existente... —</option>
                            {usuarios.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.nome} ({normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR')})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyItem || !selecionadoId}
                            onClick={() => mesclarDuplicadoParaPerfil(item.nome, selecionadoId)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 shrink-0"
                          >
                            {mesclandoNome === item.nome ? 'Unificando...' : 'Unificar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Tabela de vínculo lado a lado */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <input
                type="text"
                value={buscaVinculo}
                onChange={(e) => setBuscaVinculo(e.target.value)}
                placeholder="Buscar perfil por nome, e-mail ou nome no horário..."
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
              />
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold overflow-x-auto">
                {[
                  { id: 'todos', label: 'Todos' },
                  { id: 'diferente', label: 'Pendentes' },
                  { id: 'sem_vinculo', label: 'Sem vínculo' },
                  { id: 'sincronizado', label: 'Só Nome Completo' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroStatusVinculo(f.id as any)}
                    className={`px-2.5 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                      filtroStatusVinculo === f.id
                        ? 'bg-white text-blue-950 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 sticky top-0 z-10">
                  <tr>
                    <th className="px-4 py-3">Perfil no Sistema (Nome Completo)</th>
                    <th className="px-3 py-3">Nome Conectado no Horário</th>
                    <th className="px-3 py-3">Situação</th>
                    <th className="px-4 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usuariosVinculoFiltrados.map((u) => {
                    const original = String(u.professorVinculado || '').trim();
                    const draft = String(draftVinculos[u.id] ?? original).trim();
                    const alterado = draft !== original;
                    const nomeNorm = normalizarTextoComparacao(u.nome);
                    const draftNorm = normalizarTextoComparacao(draft);
                    const isNaoLeciona = draft === '__SEM_VINCULO__';
                    const isSincronizado =
                      !isNaoLeciona &&
                      ((draftNorm !== '' && draftNorm === nomeNorm) ||
                        (!draftNorm && nomeNorm !== '' && nomesHorarioSetNorm.has(nomeNorm)));
                    const precisaUnificar =
                      !isNaoLeciona && draftNorm !== '' && nomeNorm !== '' && draftNorm !== nomeNorm;
                    const busy = salvandoVinculoId === u.id || sincronizandoLote;

                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{u.nome || 'Sem nome'}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span>{u.email}</span>
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-bold text-[10px]">
                              {normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR')}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 min-w-[240px]">
                          <select
                            value={draft}
                            disabled={busy}
                            onChange={(e) =>
                              setDraftVinculos((prev) => ({ ...prev, [u.id]: e.target.value }))
                            }
                            className={`w-full px-2.5 py-1.5 rounded-xl border text-xs font-semibold ${
                              alterado
                                ? 'bg-blue-50 border-blue-400 text-blue-950'
                                : 'bg-slate-50 border-slate-200 text-slate-800'
                            }`}
                          >
                            <option value="">— Sem vínculo —</option>
                            <option value="__SEM_VINCULO__">Não leciona (ocultar da grade)</option>
                            {draft &&
                              draft !== '__SEM_VINCULO__' &&
                              !nomesHorario.some(
                                (n) => normalizarTextoComparacao(n.nome) === normalizarTextoComparacao(draft)
                              ) && <option value={draft}>{draft} (vínculo salvo)</option>}
                            {nomesHorario.map((n) => (
                              <option key={n.nome} value={n.nome}>
                                {n.nome} ({n.aulas} aulas · {n.turmas} turmas)
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {isNaoLeciona ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-bold">
                              Não leciona
                            </span>
                          ) : isSincronizado ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                              <i className="fa-solid fa-check mr-1" />
                              Só Nome Completo
                            </span>
                          ) : precisaUnificar ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold">
                              <i className="fa-solid fa-right-left mr-1" />
                              Substituir pelo Nome Completo
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-semibold">
                              Sem vínculo
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {(alterado || precisaUnificar) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => salvarVinculoIndividual(u)}
                              className={`px-3 py-1.5 rounded-lg text-white font-bold cursor-pointer disabled:opacity-50 ${
                                isNaoLeciona || !draft
                                  ? 'bg-slate-700 hover:bg-slate-800'
                                  : 'bg-blue-900 hover:bg-blue-800'
                              }`}
                              title={
                                isNaoLeciona || !draft
                                  ? 'Salvar situação do perfil'
                                  : `Vincular e deixar apenas "${u.nome}" na Grade Horária`
                              }
                            >
                              <i className={`fa-solid ${isNaoLeciona || !draft ? 'fa-floppy-disk' : 'fa-user-check'} mr-1`} />
                              {salvandoVinculoId === u.id
                                ? 'Salvando...'
                                : isNaoLeciona || !draft
                                ? 'Salvar'
                                : 'Vincular (Só Nome Completo)'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {usuariosVinculoFiltrados.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-400 font-medium">
                        Nenhum usuário encontrado para o filtro selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ABA BACKUP & SAÚDE DO BANCO */}
      {ehDiretor && aba === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white p-6 rounded-2xl border border-emerald-200 shadow-xs space-y-4">
            <h3 className="text-sm font-black text-emerald-950 uppercase">Backup Completo do MongoDB Atlas (JSON)</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Exporta 100% das coleções do sistema (Alunos, Ocorrências, Grade, Substituições, Mural, Usuários, PDCA, Agenda, AEE, Conselhos e Configurações) em um único arquivo JSON seguro.
            </p>
            <button
              type="button"
              onClick={baixarBackupCompleto}
              disabled={baixandoBackup}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
            >
              <i className="fa-solid fa-download mr-1.5" />
              {baixandoBackup ? 'Gerando Backup...' : 'Baixar Backup Completo (JSON)'}
            </button>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-blue-200 shadow-xs space-y-4">
            <h3 className="text-sm font-black text-blue-950 uppercase">Saúde, Diagnóstico &amp; Limpeza do Banco</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Audite o tamanho das coleções, remova dados temporários e limpe caches locais do navegador sem perder dados escolares.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => (window as any).abrirModalManutencaoBanco?.()}
                className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer"
              >
                <i className="fa-solid fa-heart-pulse mr-1.5" />
                Abrir Diagnóstico do Banco
              </button>
              <button
                type="button"
                onClick={() => {
                  limparCachesLocaisVirada();
                  showToast('Cache local limpo! Os dados serão recarregados do banco.', 'success');
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Limpar Cache Local
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABA VIRADA DE ANO */}
      {ehDiretor && aba === 'virada' && (
        <div className="bg-white p-6 rounded-2xl border border-amber-200 shadow-xs space-y-5 max-w-3xl">
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase">
              Virada de Ano Letivo ({anoVigente} → {anoVigente + 1})
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Promove turmas conforme o Conselho Final, preserva o histórico dos estudantes e zera as contagens operacionais (Busca Ativa, ocorrências e frequências) para iniciar o novo ano letivo limpo.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={carregarPreviaVirada}
              disabled={carregandoPreview}
              className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {carregandoPreview ? 'Calculando Prévia...' : '1. Calcular Prévia da Virada'}
            </button>
            <button
              type="button"
              onClick={baixarBackupCompleto}
              disabled={baixandoBackup}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {backupFeitoNaSessao ? '✓ Backup Gerado' : '2. Baixar Backup Obrigatório (JSON)'}
            </button>
          </div>

          {viradaPreview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Alunos Ativos</div>
                <div className="text-lg font-black text-slate-900">{viradaPreview.alunosAtivos}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Egressos (3ª EM)</div>
                <div className="text-lg font-black text-amber-700">{viradaPreview.alunosEgressos}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Inativos p/ Limpeza</div>
                <div className="text-lg font-black text-rose-700">{viradaPreview.alunosNaoAtivosExcluir}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Conselhos Finais</div>
                <div className="text-lg font-black text-blue-800">{viradaPreview.totalTurmasConselhoFinal}</div>
              </div>
            </div>
          )}

          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
            <label className="block text-xs font-black text-rose-900">
              3. Para consolidar a virada para {anoVigente + 1}, digite exatamente: <span className="font-mono">VIRADA DE ANO</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={fraseConfirmacao}
                onChange={(e) => setFraseConfirmacao(e.target.value)}
                placeholder="VIRADA DE ANO"
                className="flex-1 px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-mono font-bold uppercase"
              />
              <button
                type="button"
                onClick={executarViradaAno}
                disabled={executandoVirada}
                className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {executandoVirada ? 'Processando Virada...' : 'Executar Virada de Ano'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABA IDENTIDADE VISUAL */}
      {ehDiretor && aba === 'identidade' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 max-w-xl">
          <h3 className="text-sm font-black text-slate-900 uppercase">Logotipo Oficial da Escola</h3>
          <div className="flex items-center gap-4">
            {logoPreview ? (
              <img src={logoPreview} alt="Logo" className="w-20 h-20 rounded-2xl object-contain border border-slate-200 p-2 bg-slate-50" />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-2xl">
                <i className="fa-solid fa-school" />
              </div>
            )}
            <div className="space-y-2 flex-1">
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadLogo}
                className="w-full text-xs text-slate-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={salvarLogoEscola}
                disabled={salvandoLogo || !logoPreview}
                className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {salvandoLogo ? 'Salvando...' : 'Salvar Logotipo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

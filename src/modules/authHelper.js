import { auth } from '../lib/auth';

/**
 * Módulo de Identificação Universal do Usuário Logado & Simulação Global de Funcionário
 * Quando a Direção real ativa uma simulação, TODO o sistema (Pág. Inicial, Barra Lateral,
 * Documentos, Guia de Aprendizagem, PEI, Horários, Agenda, AEE) passa a enxergar a identidade simulada.
 */

const SIMULATED_USER_STORAGE_KEY = 'clovis_simulated_user';

export function normalizarCargo(cargoStr) {
  if (!cargoStr) return 'PROFESSOR';
  const str = String(cargoStr).toUpperCase().trim();
  const strSemAcento = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (
    strSemAcento === 'SUPERVISOR_ENSINO' ||
    strSemAcento === 'SUPERVISOR DE ENSINO' ||
    strSemAcento === 'SUPERVISOR' ||
    strSemAcento.includes('SUPERVISOR') ||
    strSemAcento.includes('SUPERVISAO')
  ) {
    return 'SUPERVISOR_ENSINO';
  }
  if (
    str === 'SENIOR_GOE' ||
    str === 'SÊNIOR/GOE' ||
    str === 'SENIOR/GOE' ||
    str === 'GOE' ||
    str === 'SÊNIOR' ||
    str === 'SENIOR' ||
    str.includes('SENIOR') ||
    str.includes('SÊNIOR') ||
    /\bGOE\b/.test(str) ||
    str === 'EXTENDIDO' ||
    str === 'ESTENDIDO' ||
    str.includes('EXTENDIDO') ||
    str.includes('ESTENDIDO')
  ) {
    return 'SENIOR_GOE';
  }
  if (str.includes('VICE')) return 'VICE_DIRETOR';
  if (str.includes('DIRETOR')) return 'DIRETOR';
  if (str.includes('CGPG') || str.includes('COORDENADOR') || str.includes('CGPCG')) return 'CGPG';
  if (str.includes('SECRETARIA')) return 'SECRETARIA';
  if (str.includes('PAAC')) return 'PAAC';
  if (
    strSemAcento === 'PROF_AEE' ||
    strSemAcento === 'PROFESSOR_AEE' ||
    /\bAEE\b/.test(strSemAcento) ||
    strSemAcento.includes('PROF_AEE') ||
    strSemAcento.includes('PROF AEE')
  ) {
    return 'PROF_AEE';
  }
  if (
    strSemAcento === 'PROF_RECOMPOSICAO' ||
    strSemAcento === 'PROFESSOR_RECOMPOSICAO' ||
    strSemAcento.includes('RECOMPOS')
  ) {
    return 'PROF_RECOMPOSICAO';
  }
  if (str.includes('PROFESSOR') || str.includes('TUTOR')) return 'PROFESSOR';
  return str.replace(/[^A-Z0-9_]/g, '_') || 'PROFESSOR';
}

export function obterRotuloCargoAmigavel(roleNorm) {
  const r = normalizarCargo(roleNorm);
  switch (r) {
    case 'DIRETOR':
      return 'Direção Escolar';
    case 'SENIOR_GOE':
      return 'Sênior / GOE';
    case 'VICE_DIRETOR':
      return 'Vice-Direção';
    case 'CGPG':
      return 'CGPG';
    case 'PAAC':
      return 'PAAC';
    case 'PROF_AEE':
      return 'Prof. AEE';
    case 'PROF_RECOMPOSICAO':
      return 'Prof. Recomposição';
    case 'SECRETARIA':
      return 'Secretaria';
    case 'SUPERVISOR_ENSINO':
      return 'Supervisor de Ensino (Somente Leitura)';
    default:
      return 'Professor(a)';
  }
}

export function isPerfilSomenteLeitura(roleOverride) {
  if (roleOverride !== undefined && roleOverride !== null && String(roleOverride).trim() !== '') {
    return normalizarCargo(roleOverride) === 'SUPERVISOR_ENSINO';
  }
  const realUser = obterUsuarioRealLogado();
  if (realUser.realRole === 'SUPERVISOR_ENSINO') return true;
  const simulado = obterUsuarioSimulado();
  if (simulado && normalizarCargo(simulado.roleNorm || simulado.cargo) === 'SUPERVISOR_ENSINO') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.obterRoleAtual === 'function') {
    try {
      return normalizarCargo(window.obterRoleAtual()) === 'SUPERVISOR_ENSINO';
    } catch {
      return false;
    }
  }
  return false;
}

export function obterUsuarioRealLogado() {
  let currentUser = null;
  try {
    currentUser = auth?.currentUser || (typeof window !== 'undefined' && window.auth?.currentUser);
  } catch {
    currentUser = null;
  }

  let email = currentUser?.email?.trim() || '';
  let displayName = currentUser?.displayName?.trim() || '';
  let cargo = '';
  let professorVinculado = '';

  let usuarioSalvoObj = null;
  if (typeof window !== 'undefined') {
    const rawSaved = localStorage.getItem('usuarioLogado');
    if (rawSaved) {
      try {
        usuarioSalvoObj = JSON.parse(rawSaved);
      } catch {}
    }
  }

  if (usuarioSalvoObj) {
    if (!email && usuarioSalvoObj.email) {
      email = String(usuarioSalvoObj.email).trim();
    }
    if (!displayName) {
      displayName = (
        usuarioSalvoObj.nome ||
        usuarioSalvoObj.nomeCompleto ||
        usuarioSalvoObj.displayName ||
        ''
      ).trim();
    }
    if (!cargo) {
      cargo =
        usuarioSalvoObj.nivelAcesso ||
        usuarioSalvoObj.nivel ||
        usuarioSalvoObj.cargo ||
        usuarioSalvoObj.userRole ||
        '';
    }
    if (usuarioSalvoObj.professorVinculado) {
      professorVinculado = String(usuarioSalvoObj.professorVinculado).trim();
    }
  }

  if (!email && typeof window !== 'undefined') {
    email = (localStorage.getItem('usuario_email') || localStorage.getItem('user_email') || '').trim();
  }
  if (!displayName && typeof window !== 'undefined') {
    displayName = (
      localStorage.getItem('usuario_nome') ||
      localStorage.getItem('user_nome') ||
      localStorage.getItem('usuario_logado') ||
      ''
    ).trim();
  }
  if (!cargo && typeof window !== 'undefined') {
    cargo =
      window.realUserRole ||
      localStorage.getItem('usuario_cargo') ||
      localStorage.getItem('usuario_nivel') ||
      window.currentUserRole ||
      window.userRole ||
      'PROFESSOR';
  }

  const realRole = normalizarCargo(cargo);
  const nomesGenericos = [
    'USUARIO',
    'USUÁRIO',
    'USUÁRIO NÃO IDENTIFICADO',
    'USUÁRIO DESCONHECIDO',
    'GESTAO',
    'GESTAO ESCOLAR',
    'USER',
    'ADMIN',
    'ANÔNIMO'
  ];
  if (!displayName || nomesGenericos.includes(displayName.toUpperCase())) {
    if (email && email.includes('@')) {
      const parts = email.split('@')[0].split(/[._-]/);
      displayName = parts
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
        .join(' ');
    } else {
      displayName = 'Usuário do Sistema';
    }
  }

  return {
    nome: displayName,
    email: email || 'usuario@escola.sp.gov.br',
    cargo: realRole,
    realRole,
    professorVinculado
  };
}

export function isDiretorReal() {
  return obterUsuarioRealLogado().realRole === 'DIRETOR';
}

export function obterUsuarioSimulado() {
  if (typeof window === 'undefined') return null;
  if (!isDiretorReal()) return null;

  if (window.__clovisSimulatedUser && typeof window.__clovisSimulatedUser === 'object') {
    return window.__clovisSimulatedUser;
  }

  try {
    const raw = sessionStorage.getItem(SIMULATED_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const roleNorm = normalizarCargo(parsed.roleNorm || parsed.cargo || parsed.nivel || 'PROFESSOR');
      if (roleNorm === 'DIRETOR' && parsed.isGenericRole) {
        return null;
      }
      const normObj = {
        id: String(parsed.id || parsed.email || roleNorm),
        nome: String(parsed.nome || '').trim(),
        email: String(parsed.email || '').trim().toLowerCase(),
        cargo: roleNorm,
        roleNorm,
        professorVinculado: String(parsed.professorVinculado || '').trim(),
        disciplina: String(parsed.disciplina || '').trim(),
        isGenericRole: Boolean(parsed.isGenericRole)
      };
      window.__clovisSimulatedUser = normObj;
      return normObj;
    }
  } catch {}
  return null;
}

export function definirUsuarioSimulado(emp) {
  if (typeof window === 'undefined') return null;
  if (!isDiretorReal()) return null;

  let nextSim = null;
  if (emp && typeof emp === 'object') {
    const roleNorm = normalizarCargo(emp.roleNorm || emp.cargo || emp.nivel || emp.nivelAcesso || 'PROFESSOR');
    const isGeneric = Boolean(emp.isGenericRole) || (!emp.nome && !emp.email);
    if (!(isGeneric && roleNorm === 'DIRETOR')) {
      nextSim = {
        id: String(emp.id || emp.email || roleNorm),
        nome: isGeneric
          ? `Simulação (${obterRotuloCargoAmigavel(roleNorm)})`
          : String(emp.nome || emp.nomeCompleto || emp.email || roleNorm).trim(),
        email: isGeneric ? '' : String(emp.email || '').trim().toLowerCase(),
        cargo: roleNorm,
        roleNorm,
        professorVinculado: String(emp.professorVinculado || '').trim(),
        disciplina: String(emp.disciplina || '').trim(),
        isGenericRole: isGeneric
      };
    }
  }

  try {
    if (nextSim) {
      sessionStorage.setItem(SIMULATED_USER_STORAGE_KEY, JSON.stringify(nextSim));
      window.__clovisSimulatedUser = nextSim;
    } else {
      sessionStorage.removeItem(SIMULATED_USER_STORAGE_KEY);
      window.__clovisSimulatedUser = null;
    }
  } catch {}

  // Sincronizar seletores legados da barra lateral e mobile
  const realUser = obterUsuarioRealLogado();
  const targetRole = nextSim ? nextSim.roleNorm : realUser.realRole;

  const simSelect = document.getElementById('simulador-cargo');
  if (simSelect && simSelect.value !== targetRole) {
    simSelect.value = targetRole;
  }
  const mobSimSelect = document.getElementById('mobile-simulador-cargo');
  if (mobSimSelect && mobSimSelect.value !== targetRole) {
    mobSimSelect.value = targetRole;
  }

  // Sincronizar exibição no rodapé da barra lateral
  const userEmailDisplay = document.getElementById('userEmailDisplay');
  const userRoleDisplay = document.getElementById('userRoleDisplay');
  if (userEmailDisplay) {
    userEmailDisplay.textContent = nextSim
      ? nextSim.email || nextSim.nome
      : realUser.email || realUser.nome;
  }
  if (userRoleDisplay) {
    const labelRole =
      targetRole === 'PROF_AEE'
        ? 'PROF AEE'
        : targetRole === 'PROF_RECOMPOSICAO'
        ? 'PROF RECOMPOSIÇÃO'
        : targetRole === 'SUPERVISOR_ENSINO'
        ? 'SUPERVISOR DE ENSINO (SOMENTE LEITURA)'
        : targetRole;
    userRoleDisplay.textContent = nextSim ? `${labelRole} (Simulado)` : labelRole;
  }

  if (typeof window.obterRoleAtual === 'function') {
    window.obterRoleAtual();
  }
  if (typeof window.atualizarVisibilidadeAbasEPermissoes === 'function') {
    window.atualizarVisibilidadeAbasEPermissoes();
  }

  const detail = { simulado: nextSim, role: targetRole };
  window.dispatchEvent(new CustomEvent('clovis_simulated_user_changed', { detail }));
  window.dispatchEvent(new CustomEvent('clovis_role_changed', { detail }));
  window.dispatchEvent(new CustomEvent('taborrolechange', { detail: { role: targetRole } }));

  return nextSim;
}

export function obterUsuarioAtivoCompleto() {
  const realUser = obterUsuarioRealLogado();
  const simulado = obterUsuarioSimulado();

  if (simulado && realUser.realRole === 'DIRETOR') {
    const emailSim = simulado.email || realUser.email;
    const nomeSim = simulado.nome || `Simulação (${obterRotuloCargoAmigavel(simulado.roleNorm)})`;
    const cargoSim = simulado.roleNorm;
    const formatoCompleto = `${nomeSim} (${emailSim || 'simulado@escola.sp.gov.br'} - ${cargoSim} [Simulado])`;
    return {
      nome: nomeSim,
      email: emailSim,
      cargo: cargoSim,
      realRole: realUser.realRole,
      realNome: realUser.nome,
      realEmail: realUser.email,
      professorVinculado: simulado.professorVinculado || '',
      isSimulated: true,
      isGenericSimulation: Boolean(simulado.isGenericRole),
      formatoCompleto,
      textoCompleto: formatoCompleto
    };
  }

  let cargoEfetivo = realUser.realRole;
  if (typeof window !== 'undefined' && typeof window.obterRoleAtual === 'function') {
    cargoEfetivo = normalizarCargo(window.obterRoleAtual() || realUser.realRole);
  }

  const formatoCompleto = `${realUser.nome} (${realUser.email} - ${cargoEfetivo})`;
  return {
    nome: realUser.nome,
    email: realUser.email,
    cargo: cargoEfetivo,
    realRole: realUser.realRole,
    realNome: realUser.nome,
    realEmail: realUser.email,
    professorVinculado: realUser.professorVinculado || '',
    isSimulated: false,
    isGenericSimulation: false,
    formatoCompleto,
    textoCompleto: formatoCompleto
  };
}

export const obterUsuarioLogadoCompleto = obterUsuarioAtivoCompleto;
export const obterIdentificacaoUsuarioCompleta = obterUsuarioAtivoCompleto;

if (typeof window !== 'undefined') {
  window.obterUsuarioRealLogado = obterUsuarioRealLogado;
  window.isDiretorReal = isDiretorReal;
  window.obterUsuarioSimulado = obterUsuarioSimulado;
  window.definirUsuarioSimulado = definirUsuarioSimulado;
  window.obterRotuloCargoAmigavel = obterRotuloCargoAmigavel;
  window.isPerfilSomenteLeitura = isPerfilSomenteLeitura;
  window.obterUsuarioAtivoCompleto = obterUsuarioAtivoCompleto;
  window.obterUsuarioLogadoCompleto = obterUsuarioLogadoCompleto;
  window.obterIdentificacaoUsuarioCompleta = obterIdentificacaoUsuarioCompleta;
}

export default {
  obterUsuarioRealLogado,
  isDiretorReal,
  obterUsuarioSimulado,
  definirUsuarioSimulado,
  obterRotuloCargoAmigavel,
  isPerfilSomenteLeitura,
  obterUsuarioAtivoCompleto,
  obterUsuarioLogadoCompleto,
  obterIdentificacaoUsuarioCompleta,
  normalizarCargo
};

/**
 * Runtime leve e autônomo para as páginas modernas React (sem carregar clovisLegacyApp.js de 1,56 MB).
 * Expõe apenas os helpers globais usados pelos componentes React: showToast, RBAC, navegação multipágina e recados.
 */

import { db, doc, updateDoc, deleteDoc } from '../lib/database';
import { signOut } from '../lib/mongoAuthBridge';
import { normalizarCargo, obterUsuarioRealLogado, obterUsuarioSimulado, isDiretorReal } from './authHelper';
import { sincronizarAnoLetivoComServidor, obterAnoLetivoVigente } from './anoLetivoHelper';
import { garantirBibliotecaDisponivel } from '../utils';
import {
  PERMISSOES_ABAS,
  normalizeTabId,
  pathToTab,
  tabToPath
} from '../routes/routeConfig';

let toastContainerEl: HTMLElement | null = null;

function getToastContainer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (toastContainerEl && document.body.contains(toastContainerEl)) return toastContainerEl;
  let el = document.getElementById('toast-container');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-container';
    el.className = 'fixed top-4 right-4 z-[9999] flex flex-col gap-2.5 max-w-md w-full pointer-events-none px-4 sm:px-0';
    document.body.appendChild(el);
  }
  toastContainerEl = el;
  return el;
}

export function showToast(message: string, type: 'success' | 'error' | 'warning' | 'info' = 'info', duration = 3500) {
  const container = getToastContainer();
  if (!container) return;

  const palette: Record<string, { bg: string; icon: string }> = {
    success: { bg: 'bg-emerald-950/95 border-emerald-500/40 text-emerald-50', icon: 'fa-solid fa-circle-check text-emerald-400' },
    error: { bg: 'bg-rose-950/95 border-rose-500/40 text-rose-50', icon: 'fa-solid fa-circle-exclamation text-rose-400' },
    warning: { bg: 'bg-amber-950/95 border-amber-500/40 text-amber-50', icon: 'fa-solid fa-triangle-exclamation text-amber-400' },
    info: { bg: 'bg-slate-900/95 border-cyan-500/40 text-slate-50', icon: 'fa-solid fa-circle-info text-cyan-400' }
  };
  const style = palette[type] || palette.info;

  const toast = document.createElement('div');
  toast.className = `pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-xl text-xs font-semibold animate-fadeIn ${style.bg}`;
  const icon = document.createElement('i');
  icon.className = `${style.icon} mt-0.5 shrink-0 text-sm`;
  const text = document.createElement('span');
  text.className = 'flex-1 leading-relaxed';
  text.textContent = String(message || '');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'text-white/60 hover:text-white ml-2 cursor-pointer';
  closeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
  closeBtn.onclick = () => toast.remove();

  toast.appendChild(icon);
  toast.appendChild(text);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, Math.max(1500, duration));
}

export function obterRoleAtual(): string {
  const realUser = obterUsuarioRealLogado();
  const sim = obterUsuarioSimulado();
  if (sim && realUser.realRole === 'DIRETOR') {
    return normalizarCargo(sim.roleNorm || sim.cargo || 'PROFESSOR');
  }
  return normalizarCargo(realUser.realRole || 'PROFESSOR');
}

export function obterIdentificacaoUsuarioCompleta() {
  const realUser = obterUsuarioRealLogado();
  const sim = obterUsuarioSimulado();
  if (sim && realUser.realRole === 'DIRETOR') {
    const cargo = normalizarCargo(sim.roleNorm || sim.cargo || 'PROFESSOR');
    return {
      id: sim.id || '',
      nome: sim.nome || realUser.nome || 'Usuário',
      email: sim.email || realUser.email || '',
      cargo,
      nivelAcesso: cargo,
      professorVinculado: sim.professorVinculado || ''
    };
  }
  const cargo = normalizarCargo(realUser.realRole || 'PROFESSOR');
  return {
    id: '',
    nome: realUser.nome || realUser.email || 'Usuário',
    email: realUser.email || '',
    cargo,
    nivelAcesso: cargo,
    professorVinculado: ''
  };
}

export function usuarioEAlvoDoRecado(recado: any, userOverride?: any): boolean {
  if (!recado) return false;
  const userObj = userOverride || obterIdentificacaoUsuarioCompleta();
  const myCargo = normalizarCargo(obterRoleAtual() || userObj.cargo || 'PROFESSOR');
  const myEmail = String(userObj.email || '').toLowerCase().trim();
  const myNome = String(userObj.nome || '').toLowerCase().trim();

  let tipo = recado.destinatarios_tipo;
  if (!tipo) {
    if (
      !recado.destinatarios ||
      recado.destinatarios === 'Todos os Professores e Funcionários' ||
      recado.destinatarios === 'Toda a Equipe Escolar (Geral)' ||
      recado.destinatarios === 'Todos'
    ) {
      tipo = 'todos';
    } else if (Array.isArray(recado.destinatarios_cargos) && recado.destinatarios_cargos.length > 0) {
      tipo = 'cargos';
    } else if (Array.isArray(recado.destinatarios_especificos) && recado.destinatarios_especificos.length > 0) {
      tipo = 'especificos';
    }
  }

  if (!tipo || tipo === 'todos' || tipo === 'geral') {
    const destStr = String(recado.destinatarios || '').trim().toLowerCase();
    if (!destStr || destStr.includes('todos') || destStr.includes('equipe escolar') || destStr.includes('geral')) {
      return true;
    }
    if (destStr.includes('professor') || destStr.includes('docente')) {
      return myCargo.includes('PROFESSOR') || myCargo === 'PROF_AEE' || myCargo === 'PROF_RECOMPOSICAO';
    }
    if (destStr.includes('secretaria')) return myCargo.includes('SECRETAR');
    if (destStr.includes('coordena') || destStr.includes('cgpg') || destStr.includes('cgpac')) return myCargo.includes('CGPG');
    if (destStr.includes('dire')) return myCargo === 'DIRETOR' || myCargo === 'VICE_DIRETOR' || myCargo === 'SENIOR_GOE';
    if (destStr.includes('paac')) return myCargo.includes('PAAC');
    return true;
  }

  if (tipo === 'cargos' && Array.isArray(recado.destinatarios_cargos)) {
    return recado.destinatarios_cargos.some((c: any) => normalizarCargo(String(c)) === myCargo);
  }

  if (tipo === 'especificos' && Array.isArray(recado.destinatarios_especificos)) {
    return recado.destinatarios_especificos.some((dest: any) => {
      const em = String(dest?.email || dest || '').toLowerCase().trim();
      const nm = String(dest?.nome || '').toLowerCase().trim();
      return (myEmail && em === myEmail) || (myNome && nm && nm === myNome);
    });
  }

  return true;
}

export function usuarioDeuCienteRecado(recado: any, userOverride?: any): boolean {
  if (!recado) return false;
  const lista = Array.isArray(recado.cientes) ? recado.cientes : [];
  if (lista.length === 0) return false;
  const userObj = userOverride || obterIdentificacaoUsuarioCompleta();
  const myEmail = String(userObj.email || '').toLowerCase().trim();
  const myNome = String(userObj.nome || '').toLowerCase().trim();
  return lista.some((c: any) => {
    const em = String(c?.email || c || '').toLowerCase().trim();
    const nm = String(c?.nome || '').toLowerCase().trim();
    return (myEmail && em === myEmail) || (myNome && nm && nm === myNome);
  });
}

export async function darCienteRecado(recadoId: string): Promise<boolean> {
  if (!recadoId) return false;
  try {
    const userObj = obterIdentificacaoUsuarioCompleta();
    const recadosMem: any[] = Array.isArray((window as any).muralRecadosCache) ? (window as any).muralRecadosCache : [];
    const atual = recadosMem.find((r) => String(r?.id) === String(recadoId));
    const cientesAtuais = Array.isArray(atual?.cientes) ? [...atual.cientes] : [];
    const jaExiste = cientesAtuais.some(
      (c: any) => String(c?.email || '').toLowerCase().trim() === String(userObj.email || '').toLowerCase().trim()
    );
    if (!jaExiste) {
      cientesAtuais.push({
        nome: userObj.nome,
        email: userObj.email,
        cargo: userObj.cargo,
        data: new Date().toISOString()
      });
      await updateDoc(doc(db, 'mural_recados_memoria', recadoId), { cientes: cientesAtuais });
    }
    showToast('Ciência registrada com sucesso!', 'success', 2500);
    return true;
  } catch (err: any) {
    showToast(err?.message || 'Não foi possível registrar ciência.', 'error', 3500);
    return false;
  }
}

export function navigateToRoute(tabOrPath: string) {
  if (typeof window === 'undefined') return;
  const raw = String(tabOrPath || 'inicio').trim();

  if (raw.startsWith('/')) {
    const cleanPath = raw.split('?')[0];
    const nextTab = pathToTab(cleanPath);
    (window as any).currentActiveTab = nextTab;
    if (window.location.pathname + window.location.search !== raw) {
      window.history.pushState({ tab: nextTab }, '', raw);
    }
    window.dispatchEvent(new CustomEvent('taborrolechange', { detail: { tab: nextTab, path: raw } }));
    return;
  }

  const normalized = normalizeTabId(raw);
  const role = obterRoleAtual();
  const allowed = PERMISSOES_ABAS[role] || PERMISSOES_ABAS.PROFESSOR;
  const finalTab = allowed.includes(normalized) ? normalized : 'inicio';
  if (finalTab !== normalized) {
    showToast(`Acesso restrito: o perfil ${role} não tem permissão para '${normalized}'.`, 'warning', 3200);
  }

  const targetPath = raw.toLowerCase() === 'busca-ativa' ? '/alunos?filtro=busca-ativa' : tabToPath(finalTab);
  (window as any).currentActiveTab = finalTab;
  if (window.location.pathname + window.location.search !== targetPath) {
    window.history.pushState({ tab: finalTab }, '', targetPath);
  }
  window.dispatchEvent(new CustomEvent('taborrolechange', { detail: { tab: finalTab, path: targetPath } }));
}

export function initModernRuntimeBridge() {
  if (typeof window === 'undefined' || (window as any).__clovisModernRuntimeReady) return;
  (window as any).__clovisModernRuntimeReady = true;

  const w = window as any;
  w.PERMISSOES_ABAS = PERMISSOES_ABAS;
  w.showToast = showToast;
  w.normalizarUserRole = normalizarCargo;
  w.obterRoleAtual = obterRoleAtual;
  w.obterIdentificacaoUsuarioCompleta = obterIdentificacaoUsuarioCompleta;
  w.obterAnoLetivoVigente = obterAnoLetivoVigente;
  w.sincronizarAnoLetivoComServidor = sincronizarAnoLetivoComServidor;
  w.garantirBibliotecaDisponivel = garantirBibliotecaDisponivel;
  w.podeExcluir = (roleOverride?: string) => {
    const r = normalizarCargo(roleOverride || obterRoleAtual());
    return (
      r === 'DIRETOR' ||
      r === 'SENIOR_GOE' ||
      r === 'VICE_DIRETOR' ||
      r === 'CGPG' ||
      r === 'CGPCG' ||
      r.includes('DIRETOR') ||
      r === 'ADMIN'
    );
  };
  w.ehDiretor = () => {
    const r = obterRoleAtual();
    return r === 'DIRETOR' || r === 'VICE_DIRETOR' || r === 'SENIOR_GOE' || isDiretorReal();
  };
  w.podeAcessarBuscaAtivaDossie = () => {
    const r = obterRoleAtual();
    return r !== 'PROFESSOR' && r !== 'PROF_AEE' && r !== 'PROF_RECOMPOSICAO';
  };
  w.registrarLogAuditoria = () => {};
  w.usuarioEAlvoDoRecado = usuarioEAlvoDoRecado;
  w.usuarioDeuCienteRecado = usuarioDeuCienteRecado;
  w.darCienteRecado = darCienteRecado;

  w.switchTab = (tabName: string) => navigateToRoute(tabName);
  w.clovisSwitchView = (tabName: string) => navigateToRoute(tabName);

  // Abrir Ficha/Dossiê do aluno navega instantaneamente para /alunos?ficha=RA no shell moderno
  w.abrirFichaAluno = (ra: string) => {
    const cleanRa = String(ra || '').trim();
    if (!cleanRa) return;
    navigateToRoute(`/alunos?ficha=${encodeURIComponent(cleanRa)}`);
  };
  w.navegarEAbrirFichaAluno = (ra: string) => w.abrirFichaAluno(ra);

  w.deletarEntidadeUniversal = async (colecao: string, id: string) => {
    if (!colecao || !id) return false;
    await deleteDoc(doc(db, colecao, id));
    return true;
  };

  w.handleLogout = async () => {
    try {
      await signOut();
      localStorage.removeItem('clovis_usuario_simulado');
      localStorage.removeItem('clovis_simulated_role');
      sessionStorage.removeItem('clovis_home_cache');
    } catch {}
    window.location.assign('/login');
  };

  const syncUserGlobals = () => {
    const u = obterIdentificacaoUsuarioCompleta();
    w.currentUserRole = u.cargo;
    w.userRole = u.cargo;
    w.currentUserEmail = u.email;
  };
  syncUserGlobals();
  window.addEventListener('clovis_simulated_user_changed', syncUserGlobals);
  window.addEventListener('clovis_role_changed', syncUserGlobals);
  window.addEventListener('storage', syncUserGlobals);

  // Inicializa currentActiveTab baseado na URL real atual
  w.currentActiveTab = pathToTab(window.location.pathname);

  // Sincroniza ano letivo vigente silenciosamente em segundo plano
  sincronizarAnoLetivoComServidor().catch(() => {});
}

import React, { useMemo, useState, useEffect } from 'react';
import {
  NAV_GROUPS,
  PERMISSOES_ABAS,
  ROUTES,
  RouteMeta,
  getRouteByTab
} from '../routes/routeConfig';
import { normalizarCargo, obterUsuarioAtivoCompleto, isDiretorReal } from '../modules/authHelper';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import { getAuthHeaders } from '../lib/mongoAuthBridge';

interface AppShellProps {
  activeTab: string;
  userRole: string;
  isOnline: boolean;
  onNavigate: (tab: string) => void;
  onPrefetchTab?: (tab: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export default function AppShell({
  activeTab,
  userRole,
  isOnline,
  onNavigate,
  onPrefetchTab,
  onLogout,
  children
}: AppShellProps) {
  const activeRoute = useMemo(() => getRouteByTab(activeTab), [activeTab]);
  const [openGroup, setOpenGroup] = useState<string | null>(() =>
    activeRoute.group !== 'direct' ? activeRoute.group : null
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [customLogo, setCustomLogo] = useState<string>(() => {
    try {
      return localStorage.getItem('clovis_custom_logo') || '';
    } catch {
      return '';
    }
  });

  // Garante que apenas o grupo da página atual fique aberto ao mudar de módulo
  useEffect(() => {
    if (activeRoute.group !== 'direct') {
      setOpenGroup(activeRoute.group);
    } else {
      setOpenGroup(null);
    }
  }, [activeRoute.group]);

  useEffect(() => {
    if (customLogo) return;
    let active = true;
    fetch('/api/db/configuracoes/identidade_visual', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const logo = data.logoUrl || data.logo || '';
        if (logo && typeof logo === 'string') {
          setCustomLogo(logo);
          try {
            localStorage.setItem('clovis_custom_logo', logo);
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [customLogo]);

  const roleNorm = normalizarCargo(String(userRole || 'PROFESSOR').toUpperCase().trim());
  const isSupervisorReadOnly = roleNorm === 'SUPERVISOR_ENSINO';
  const allowedTabs = useMemo(() => {
    return new Set(PERMISSOES_ABAS[roleNorm] || PERMISSOES_ABAS.PROFESSOR);
  }, [roleNorm]);

  const directRoutes = useMemo(
    () => ROUTES.filter((r) => r.group === 'direct' && allowedTabs.has(r.tab)),
    [allowedTabs]
  );

  const groupedRoutes = useMemo(() => {
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: ROUTES.filter((r) => r.group === g.id && allowedTabs.has(r.tab))
    })).filter((g) => g.items.length > 0);
  }, [allowedTabs]);

  const usuarioAtual = obterUsuarioAtivoCompleto();
  const realDir = isDiretorReal();
  const anoLetivo = obterAnoLetivoVigente();
  const roleLabel =
    roleNorm === 'PROF_AEE'
      ? 'PROF AEE'
      : roleNorm === 'PROF_RECOMPOSICAO'
      ? 'PROF RECOMPOSIÇÃO'
      : roleNorm === 'SUPERVISOR_ENSINO'
      ? 'SUPERVISOR'
      : roleNorm.replace(/_/g, ' ');

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, route: RouteMeta) => {
    // Permite abrir em nova aba com Ctrl/Cmd/Shift/botão do meio normalmente
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    setMobileMenuOpen(false);
    e.preventDefault();
    onNavigate(route.tab);
  };

  const toggleGroup = (gid: string) => {
    setOpenGroup((prev) => (prev === gid ? null : gid));
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* SIDEBAR DESKTOP — Pura em React, navegação real por rotas */}
      <aside className="hidden md:flex md:flex-col md:w-72 md:shrink-0 bg-slate-950 text-white border-r border-slate-800/90 sticky top-0 h-screen select-none print:hidden">
        {/* Marca da Escola */}
        <div className="px-4 py-4 border-b border-slate-800/80 flex items-center gap-3 shrink-0">
          {customLogo ? (
            <img
              src={customLogo}
              alt="EE Clóvis de Lucca"
              className="w-10 h-10 rounded-xl object-contain bg-white p-1 shrink-0 shadow-sm"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white flex items-center justify-center text-lg shadow-md shrink-0">
              <i className="fa-solid fa-graduation-cap" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-black tracking-tight text-white truncate">EE Clóvis de Lucca</div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              Gestão PEI · {anoLetivo}
            </div>
          </div>
        </div>

        {/* Links de Navegação */}
        <nav className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2">
          {/* Acesso Direto */}
          <div className="space-y-1">
            {directRoutes.map((route) => {
              const isActive = activeRoute.tab === route.tab;
              return (
                <a
                  key={route.tab}
                  href={route.path}
                  onClick={(e) => handleLinkClick(e, route)}
                  onMouseEnter={() => route.mode === 'modern' && onPrefetchTab?.(route.tab)}
                  className={`tab-btn group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold ${
                    isActive
                      ? 'bg-cyan-400 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-200 hover:bg-slate-800/90 hover:text-white'
                  }`}
                >
                  <span
                    className={`nav-icon-tile ${
                      isActive ? 'bg-slate-950/15 text-slate-950 border-slate-950/20' : route.iconColorClass
                    }`}
                  >
                    <i className={`${route.icon} text-xs`} />
                  </span>
                  <span className="truncate flex-1">{route.shortTitle}</span>
                </a>
              );
            })}
          </div>

          <div className="border-t border-slate-800/80 my-2" />

          {/* Grupos Expansíveis */}
          {groupedRoutes.map((group) => {
            const isGroupActive = group.items.some((r) => r.tab === activeRoute.tab);
            const isOpen = openGroup === group.id;
            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isOpen}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isGroupActive
                      ? 'bg-blue-900/85 text-white border border-cyan-400/40'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span className={`nav-icon-tile ${group.iconClass}`}>
                    <i className={`${group.icon} text-xs`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold truncate">{group.label}</div>
                    <div className={`text-[10px] truncate ${isGroupActive ? 'text-cyan-300 font-bold' : 'text-slate-400'}`}>
                      {isGroupActive ? `Ativo: ${activeRoute.shortTitle}` : group.subtitle}
                    </div>
                  </div>
                  <i
                    className={`fa-solid fa-chevron-right text-[10px] text-slate-400 transition-transform duration-150 ${
                      isOpen ? 'rotate-90 text-cyan-300' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="pl-3 pr-1 py-1 space-y-0.5 border-l border-slate-800 ml-5">
                    {group.items.map((route) => {
                      const isActive = activeRoute.tab === route.tab;
                      const isAdminNaoDiretor = route.tab === 'admin' && roleNorm !== 'DIRETOR';
                      const itemIcon = isAdminNaoDiretor ? 'fa-solid fa-key' : route.icon;
                      const itemLabel = isAdminNaoDiretor ? 'Alterar Minha Senha' : route.shortTitle;
                      return (
                        <a
                          key={route.tab}
                          href={route.path}
                          onClick={(e) => handleLinkClick(e, route)}
                          onMouseEnter={() => route.mode === 'modern' && onPrefetchTab?.(route.tab)}
                          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                            isActive
                              ? 'bg-cyan-400 text-slate-950 font-extrabold'
                              : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
                          }`}
                        >
                          <i className={`${itemIcon} text-[11px] w-4 text-center shrink-0`} />
                          <span className="truncate flex-1">{itemLabel}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Rodapé do Usuário */}
        <div className="p-3 border-t border-slate-800/90 bg-slate-900/60 shrink-0">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="w-8 h-8 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center text-xs font-black shrink-0">
              {String(usuarioAtual?.nome || usuarioAtual?.email || 'U').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white truncate">
                {usuarioAtual?.nome || usuarioAtual?.email || 'Usuário'}
              </div>
              <div className="text-[10px] font-bold text-cyan-300 truncate">
                {roleLabel}
                {realDir && roleNorm !== 'DIRETOR' ? ' (Simulado)' : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sair do sistema"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-right-from-bracket text-xs" />
            </button>
          </div>
        </div>
      </aside>

      {/* CONTEÚDO PRINCIPAL */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Topbar Desktop */}
        <header className="hidden md:flex items-center justify-between gap-4 px-6 py-3 bg-white border-b border-slate-200/90 sticky top-0 z-30 print:hidden">
          <div className="min-w-0 flex items-center gap-3">
            {activeRoute.tab !== 'inicio' && (
              <a
                href="/inicio"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onNavigate('inicio');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <i className="fa-solid fa-arrow-left text-[10px]" />
                <span>Início</span>
              </a>
            )}
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold text-slate-900 truncate">
                {activeRoute.tab === 'admin' && roleNorm !== 'DIRETOR'
                  ? 'Configurações · Alterar Minha Senha'
                  : activeRoute.title}
              </h1>
              <div className="text-[11px] text-slate-400 font-medium truncate">
                EE Prof. Clóvis de Lucca · {activeRoute.path}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs font-extrabold">
              Ano Letivo {anoLetivo}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-right-from-bracket text-[11px]" />
              <span>Sair</span>
            </button>
          </div>
        </header>

        {/* Topbar Mobile */}
        <header className="md:hidden sticky top-0 z-30 bg-slate-950 text-white px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-800 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeRoute.tab !== 'inicio' ? (
              <a
                href="/inicio"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('inicio');
                }}
                className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-cyan-300 shrink-0"
                aria-label="Voltar para início"
              >
                <i className="fa-solid fa-arrow-left text-sm" />
              </a>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-blue-800 flex items-center justify-center text-cyan-300 shrink-0">
                <i className="fa-solid fa-graduation-cap text-sm" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">
                {activeRoute.tab === 'admin' && roleNorm !== 'DIRETOR'
                  ? 'Alterar Minha Senha'
                  : activeRoute.shortTitle}
              </div>
              <div className="text-[10px] text-cyan-300 font-semibold truncate">
                {roleLabel} · {anoLetivo}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="w-9 h-9 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Abrir menu"
          >
            <i className="fa-solid fa-bars text-sm" />
          </button>
        </header>

        {/* Faixas de status globais */}
        {isSupervisorReadOnly && (
          <div className="bg-slate-900 text-slate-100 border-b border-slate-700/80 px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2 print:hidden">
            <i className="fa-solid fa-eye text-cyan-400" />
            <span>
              <strong className="font-bold text-white">Supervisor de Ensino · Modo Somente Leitura</strong>
              <span className="hidden sm:inline text-slate-300"> — Consulta liberada nos módulos escolares.</span>
            </span>
          </div>
        )}
        {!isOnline && (
          <div className="bg-amber-500 text-amber-950 px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-sm print:hidden">
            <i className="fa-solid fa-triangle-exclamation" />
            <span>Modo Offline: Os dados em cache continuam disponíveis para consulta.</span>
          </div>
        )}

        {/* Área da Página Ativa */}
        <main className="flex-1 w-full min-w-0 p-3 sm:p-5 lg:p-6 pb-24 md:pb-8">
          {children}
        </main>
      </div>

      {/* Barra Inferior Mobile */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 px-2 py-1.5 pb-safe grid grid-cols-5 gap-1 print:hidden">
        {[
          { tab: 'inicio', label: 'Início', icon: 'fa-solid fa-house' },
          { tab: 'alunos', label: 'Alunos', icon: 'fa-solid fa-user-graduate' },
          { tab: 'horarios', label: 'Horários', icon: 'fa-solid fa-table-cells' },
          { tab: 'registros', label: 'Registros', icon: 'fa-solid fa-clipboard-list' }
        ].map((item) => {
          const route = getRouteByTab(item.tab);
          const isActive = activeRoute.tab === item.tab;
          return (
            <a
              key={item.tab}
              href={route.path}
              onClick={(e) => handleLinkClick(e, route)}
              className={`mobile-nav-btn flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold ${
                isActive ? 'text-blue-800 bg-blue-50' : 'text-slate-500'
              }`}
            >
              <i className={`${item.icon} text-base mb-0.5`} />
              <span className="truncate">{item.label}</span>
            </a>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="mobile-nav-btn flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold text-slate-600 cursor-pointer"
        >
          <i className="fa-solid fa-grip text-base mb-0.5" />
          <span>Mais</span>
        </button>
      </nav>

      {/* Gaveta Mobile de Todos os Módulos */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/60 print:hidden">
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
          <div className="bg-white rounded-t-3xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <div className="text-sm font-black text-slate-900">Módulos do Sistema</div>
                <div className="text-[11px] text-slate-500 font-medium">
                  {usuarioAtual?.nome || usuarioAtual?.email} · {roleLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {groupedRoutes.map((group) => (
                <div key={group.id} className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((route) => {
                      const isActive = activeRoute.tab === route.tab;
                      const isAdminNaoDiretor = route.tab === 'admin' && roleNorm !== 'DIRETOR';
                      const itemIcon = isAdminNaoDiretor ? 'fa-solid fa-key' : route.icon;
                      const itemLabel = isAdminNaoDiretor ? 'Alterar Minha Senha' : route.shortTitle;
                      return (
                        <a
                          key={route.tab}
                          href={route.path}
                          onClick={(e) => handleLinkClick(e, route)}
                          className={`mobile-app-tile flex items-center gap-2.5 p-3 rounded-xl border text-xs font-bold ${
                            isActive
                              ? 'bg-blue-900 text-white border-blue-900'
                              : 'bg-slate-50 text-slate-800 border-slate-200'
                          }`}
                        >
                          <i className={`${itemIcon} text-sm shrink-0`} />
                          <span className="truncate">{itemLabel}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-slate-50">
              <a
                href="/mural"
                onClick={(e) => handleLinkClick(e, getRouteByTab('mural'))}
                className="flex-1 py-2.5 rounded-xl bg-amber-100 text-amber-900 text-xs font-extrabold text-center"
              >
                <i className="fa-solid fa-bullhorn mr-1.5" />
                Mural de Recados
              </a>
              <button
                type="button"
                onClick={onLogout}
                className="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold cursor-pointer"
              >
                <i className="fa-solid fa-right-from-bracket mr-1.5" />
                Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

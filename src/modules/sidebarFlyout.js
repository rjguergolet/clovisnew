// Motor de menus flutuantes da barra lateral (extraído do index.html para reduzir HTML inline e facilitar cache HTTP)
export function initSidebarFlyout() {
  if (typeof window === 'undefined' || window.__clovisSidebarFlyoutInitialized) return;
  window.__clovisSidebarFlyoutInitialized = true;

  const GROUP_TABS = {
    pedagogica: ['dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao'],
    'vida-escolar': ['alunos', 'registros', 'presenca-diaria', 'aee'],
    rotina: ['rotina-pdca', 'agenda', 'horarios', 'substituicao-pei', 'gerador-atas', 'documentos'],
    institucional: ['professores', 'secretaria', 'auditoria', 'admin'],
    especial: ['conselho-especial', 'gerador-horario-direcao']
  };

  const GROUP_DEFAULT_SUBTITLE = {
    pedagogica: 'Central BI · painéis',
    'vida-escolar': 'Alunos, presença, registros e AEE',
    rotina: 'PDCA, agenda, horários e documentos',
    institucional: 'Docentes, secretaria e banco',
    especial: 'Conselho & Gerador Direção'
  };

  const TAB_SHORT_LABEL = {
    'dash-evasao': '1. Evasão & Frequência',
    'dash-academico': '2. Desempenho Acadêmico',
    'dash-pontualidade': '3. Pontualidade & Atrasos',
    'dash-convivencia': '4. Clima & Conviva SP',
    'dash-pei': '5. Gestão PEI',
    'dash-docente': '6. Operacional Docente',
    'dash-governanca': '7. Radar Comportamental IA',
    'dash-aprovacao': '8. Critérios de Aprovação',
    alunos: 'Alunos & Busca Ativa',
    registros: 'Registros & Ocorrências',
    'presenca-diaria': 'Presença Diária & IA',
    aee: 'Atendimento AEE',
    'rotina-pdca': 'Tarefas PDCA',
    agenda: 'Agenda PEI',
    horarios: 'Horários PEI',
    'substituicao-pei': 'Substituição PEI',
    'gerador-atas': 'Gerador de Atas',
    documentos: 'Documentos (Guia & PEI)',
    professores: 'Professores',
    secretaria: 'Secretaria Escolar',
    admin: 'Configurações & Banco',
    'conselho-especial': 'Conselho de Bimestre',
    'gerador-horario-direcao': 'Gerador de Horários'
  };

  const GROUP_BADGE_IDS = {
    rotina: ['badge-nav-tarefas', 'badge-nav-substituicao']
  };

  let closeTimer = null;
  let activeFlyoutGroup = null;
  let pinnedFlyoutGroup = null;
  let hasMovedItemsToMobile = false;
  const groupDomCache = {};
  const groupIds = Object.keys(GROUP_TABS);

  function getGroupDom(groupId) {
    if (!groupDomCache[groupId]) {
      groupDomCache[groupId] = {
        wrap: document.querySelector('[data-menu-group-wrap="' + groupId + '"]'),
        trigger: document.querySelector('[data-menu-group="' + groupId + '"]'),
        panel: document.querySelector('[data-flyout-panel="' + groupId + '"]'),
        items: document.querySelector('[data-flyout-items="' + groupId + '"]'),
        mobileSlot: document.querySelector('[data-mobile-slot="' + groupId + '"]'),
        chevron: document.querySelector('[data-group-chevron="' + groupId + '"]'),
        subtitle: document.querySelector('[data-group-subtitle="' + groupId + '"]'),
        groupBadge: document.querySelector('[data-group-badge="' + groupId + '"]')
      };
    }
    return groupDomCache[groupId];
  }

  function isDesktopViewport() {
    return window.innerWidth >= 768;
  }

  function restoreItemsToDesktopPanels() {
    if (!hasMovedItemsToMobile) return;
    hasMovedItemsToMobile = false;
    groupIds.forEach((groupId) => {
      const d = getGroupDom(groupId);
      if (d.panel && d.items && d.items.parentElement !== d.panel) {
        d.panel.appendChild(d.items);
      }
      if (d.mobileSlot) {
        d.mobileSlot.classList.add('hidden');
      }
    });
  }

  window.closeSidebarFlyouts = function () {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (!activeFlyoutGroup && !pinnedFlyoutGroup) return;
    const prev = activeFlyoutGroup;
    activeFlyoutGroup = null;
    pinnedFlyoutGroup = null;
    if (prev) {
      const d = getGroupDom(prev);
      if (d.panel) d.panel.classList.add('hidden');
      if (d.trigger) d.trigger.setAttribute('aria-expanded', 'false');
      if (d.chevron) d.chevron.classList.remove('rotate-90', 'text-cyan-300');
    } else {
      groupIds.forEach((gid) => {
        const d = getGroupDom(gid);
        if (d.panel) d.panel.classList.add('hidden');
        if (d.trigger) d.trigger.setAttribute('aria-expanded', 'false');
        if (d.chevron) d.chevron.classList.remove('rotate-90', 'text-cyan-300');
      });
    }
  };

  window.openSidebarFlyout = function (groupId, pin) {
    if (!isDesktopViewport()) return;
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (hasMovedItemsToMobile) restoreItemsToDesktopPanels();

    const d = getGroupDom(groupId);
    if (!d.trigger || !d.panel) return;

    if (activeFlyoutGroup === groupId && !d.panel.classList.contains('hidden')) {
      if (pin) pinnedFlyoutGroup = groupId;
      return;
    }

    if (activeFlyoutGroup && activeFlyoutGroup !== groupId) {
      const prevDom = getGroupDom(activeFlyoutGroup);
      if (prevDom.panel) prevDom.panel.classList.add('hidden');
      if (prevDom.trigger) prevDom.trigger.setAttribute('aria-expanded', 'false');
      if (prevDom.chevron) prevDom.chevron.classList.remove('rotate-90', 'text-cyan-300');
    }

    d.trigger.setAttribute('aria-expanded', 'true');
    if (d.chevron) d.chevron.classList.add('rotate-90', 'text-cyan-300');

    const rect = d.trigger.getBoundingClientRect();
    d.panel.classList.remove('hidden');
    const panelHeight = d.panel.offsetHeight || 220;
    const left = Math.min(rect.right + 10, window.innerWidth - 300);
    const top = Math.max(12, Math.min(rect.top - 6, window.innerHeight - panelHeight - 16));
    d.panel.style.transform = 'translate3d(' + Math.round(left) + 'px,' + Math.round(top) + 'px,0)';

    activeFlyoutGroup = groupId;
    if (pin) {
      pinnedFlyoutGroup = groupId;
    } else if (pinnedFlyoutGroup && pinnedFlyoutGroup !== groupId) {
      pinnedFlyoutGroup = null;
    }
  };

  function scheduleFlyoutClose(groupId) {
    if (pinnedFlyoutGroup === groupId) return;
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!pinnedFlyoutGroup) {
        window.closeSidebarFlyouts();
      }
    }, 160);
  }

  window.syncSidebarFloatingMenus = function (activeTab) {
    const currentTab = activeTab || window.currentActiveTab || 'inicio';
    groupIds.forEach((groupId) => {
      const d = getGroupDom(groupId);
      if (!d.trigger || !d.items) return;

      const visibleItems = d.items.querySelectorAll('.tab-btn:not(.hidden)');
      if (d.wrap) {
        d.wrap.classList.toggle('hidden', visibleItems.length === 0);
      }

      const tabsInGroup = GROUP_TABS[groupId] || [];
      const isGroupActive = tabsInGroup.indexOf(currentTab) !== -1;

      if (isGroupActive) {
        d.trigger.className = 'sidebar-group-btn group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-bold bg-blue-900/95 text-white border border-cyan-400/60 shadow-md shadow-cyan-500/10 transition-colors cursor-pointer';
        if (d.subtitle) {
          d.subtitle.textContent = 'Ativo: ' + (TAB_SHORT_LABEL[currentTab] || currentTab);
          d.subtitle.className = 'text-[10px] text-cyan-300 font-bold truncate mt-0.5';
        }
      } else {
        d.trigger.className = 'sidebar-group-btn group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-semibold text-blue-100 hover:bg-blue-900/80 hover:text-white border border-transparent transition-colors cursor-pointer';
        if (d.subtitle) {
          d.subtitle.textContent = GROUP_DEFAULT_SUBTITLE[groupId] || '';
          d.subtitle.className = 'text-[10px] text-blue-300/80 font-medium truncate mt-0.5';
        }
      }

      if (d.groupBadge) {
        const badgeIds = GROUP_BADGE_IDS[groupId] || [];
        let totalCount = 0;
        badgeIds.forEach((bid) => {
          const el = document.getElementById(bid);
          if (el && !el.classList.contains('hidden')) {
            const n = parseInt(el.textContent || '0', 10);
            if (!isNaN(n) && n > 0) totalCount += n;
          }
        });
        if (totalCount > 0) {
          d.groupBadge.textContent = String(totalCount);
          d.groupBadge.classList.remove('hidden');
        } else {
          d.groupBadge.classList.add('hidden');
        }
      }
    });
  };

  function bindSidebarEvents() {
    groupIds.forEach((groupId) => {
      const d = getGroupDom(groupId);
      const btn = d.trigger;
      if (!btn) return;

      btn.addEventListener('mouseenter', () => {
        if (isDesktopViewport()) {
          window.openSidebarFlyout(groupId, false);
        }
      });

      btn.addEventListener('mouseleave', () => {
        if (isDesktopViewport()) {
          scheduleFlyoutClose(groupId);
        }
      });

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (groupId === 'especial' && typeof window.switchTab === 'function') {
          const visibleEspecial = d.items ? d.items.querySelectorAll('.tab-btn:not(.hidden)') : [];
          if (visibleEspecial.length === 1) {
            const especialBtn = document.getElementById('nav-conselho-especial');
            if (especialBtn && !especialBtn.classList.contains('hidden')) {
              window.switchTab('conselho-especial');
              if (typeof window.closeSidebarFlyouts === 'function') window.closeSidebarFlyouts();
              return;
            }
          }
        }
        if (isDesktopViewport()) {
          const isOpenAndPinned = pinnedFlyoutGroup === groupId && d.panel && !d.panel.classList.contains('hidden');
          if (isOpenAndPinned) {
            window.closeSidebarFlyouts();
          } else {
            window.openSidebarFlyout(groupId, true);
          }
        } else {
          if (!d.mobileSlot || !d.items) return;
          const wasHidden = d.mobileSlot.classList.contains('hidden');
          restoreItemsToDesktopPanels();
          groupIds.forEach((og) => {
            const od = getGroupDom(og);
            if (od.chevron) od.chevron.classList.remove('rotate-90', 'text-cyan-300');
            if (od.trigger) od.trigger.setAttribute('aria-expanded', 'false');
          });
          if (wasHidden) {
            hasMovedItemsToMobile = true;
            d.mobileSlot.appendChild(d.items);
            d.mobileSlot.classList.remove('hidden');
            btn.setAttribute('aria-expanded', 'true');
            if (d.chevron) d.chevron.classList.add('rotate-90', 'text-cyan-300');
          }
        }
      });

      if (d.panel) {
        d.panel.addEventListener('mouseenter', () => {
          if (closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
          }
        });
        d.panel.addEventListener('mouseleave', () => {
          if (isDesktopViewport()) {
            scheduleFlyoutClose(groupId);
          }
        });
      }
    });

    document.addEventListener('click', (e) => {
      if (!activeFlyoutGroup && !pinnedFlyoutGroup) return;
      if (!isDesktopViewport()) return;
      const target = e.target;
      if (target && target.closest && (target.closest('[data-menu-group]') || target.closest('[data-flyout-panel]'))) {
        return;
      }
      window.closeSidebarFlyouts();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (activeFlyoutGroup || pinnedFlyoutGroup)) {
        window.closeSidebarFlyouts();
      }
    });

    window.addEventListener('resize', () => {
      if (isDesktopViewport()) {
        restoreItemsToDesktopPanels();
      }
      window.closeSidebarFlyouts();
    }, { passive: true });

    const navRoot = document.getElementById('sidebarNavRoot');
    if (navRoot) {
      navRoot.addEventListener('scroll', () => {
        if (activeFlyoutGroup && isDesktopViewport()) {
          const d = getGroupDom(activeFlyoutGroup);
          if (d.trigger && d.panel) {
            const rect = d.trigger.getBoundingClientRect();
            const panelHeight = d.panel.offsetHeight || 220;
            const left = Math.min(rect.right + 10, window.innerWidth - 300);
            const top = Math.max(12, Math.min(rect.top - 6, window.innerHeight - panelHeight - 16));
            d.panel.style.transform = 'translate3d(' + Math.round(left) + 'px,' + Math.round(top) + 'px,0)';
          }
        }
      }, { passive: true });
    }

    let badgeSyncTimer = null;
    ['badge-nav-tarefas', 'badge-nav-substituicao'].forEach((bid) => {
      const el = document.getElementById(bid);
      if (el && typeof MutationObserver !== 'undefined') {
        new MutationObserver(() => {
          if (badgeSyncTimer) clearTimeout(badgeSyncTimer);
          badgeSyncTimer = setTimeout(() => {
            badgeSyncTimer = null;
            window.syncSidebarFloatingMenus();
          }, 120);
        }).observe(el, { attributes: true, childList: true, characterData: true });
      }
    });

    window.syncSidebarFloatingMenus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindSidebarEvents, { once: true });
  } else {
    bindSidebarEvents();
  }
}

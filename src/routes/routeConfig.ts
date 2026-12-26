// Registro central de rotas reais da arquitetura multipágina (EE Prof. Clóvis de Lucca)

export type AppPageMode = 'modern' | 'legacy';

export interface RouteMeta {
  tab: string;
  path: string;
  title: string;
  shortTitle: string;
  group: 'direct' | 'pedagogica' | 'vida-escolar' | 'rotina' | 'institucional' | 'especial';
  icon: string;
  iconColorClass: string;
  mode: AppPageMode;
}

export const LEGACY_TABS = new Set<string>([]);

export const DASHBOARD_TABS = new Set([
  'dash-evasao',
  'dash-academico',
  'dash-pontualidade',
  'dash-convivencia',
  'dash-pei',
  'dash-docente',
  'dash-governanca',
  'dash-aprovacao'
]);

export const LEGACY_DASHBOARD_ALIASES: Record<string, string> = {
  dashboard: 'dash-evasao',
  'dashboard-geral': 'dash-evasao',
  'comparativo-frequencia': 'dash-evasao',
  'dashboard-notas': 'dash-academico',
  'dashboard-atrasos': 'dash-pontualidade',
  'dashboard-projetos-pei': 'dash-pei',
  'dash-projetos-pei': 'dash-pei'
};

export const ROUTES: RouteMeta[] = [
  // Acesso direto
  {
    tab: 'inicio',
    path: '/inicio',
    title: 'Página Inicial & Painel do Usuário',
    shortTitle: 'Início',
    group: 'direct',
    icon: 'fa-solid fa-house',
    iconColorClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30',
    mode: 'modern'
  },
  {
    tab: 'mural',
    path: '/mural',
    title: 'Mural de Recados & Avisos Institucionais',
    shortTitle: 'Mural de Recados',
    group: 'direct',
    icon: 'fa-solid fa-bullhorn',
    iconColorClass: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
    mode: 'modern'
  },

  // 1. Gestão Pedagógica & BI
  {
    tab: 'dash-evasao',
    path: '/bi/evasao',
    title: 'Central BI · 1. Risco de Evasão, Tripla Frequência & Busca Ativa',
    shortTitle: '1. Evasão & Frequência',
    group: 'pedagogica',
    icon: 'fa-solid fa-heart-pulse',
    iconColorClass: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-academico',
    path: '/bi/academico',
    title: 'Central BI · 2. Desempenho Acadêmico & Conselho de Classe',
    shortTitle: '2. Desempenho Acadêmico',
    group: 'pedagogica',
    icon: 'fa-solid fa-graduation-cap',
    iconColorClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-pontualidade',
    path: '/bi/pontualidade',
    title: 'Central BI · 3. Radar de Pontualidade, Atrasos & Saídas',
    shortTitle: '3. Pontualidade & Atrasos',
    group: 'pedagogica',
    icon: 'fa-solid fa-clock',
    iconColorClass: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-convivencia',
    path: '/bi/convivencia',
    title: 'Central BI · 4. Clima Escolar & Conviva SP',
    shortTitle: '4. Clima & Conviva SP',
    group: 'pedagogica',
    icon: 'fa-solid fa-shield-heart',
    iconColorClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-pei',
    path: '/bi/pei',
    title: 'Central BI · 5. Gestão Pedagógica PEI',
    shortTitle: '5. Gestão PEI',
    group: 'pedagogica',
    icon: 'fa-solid fa-compass',
    iconColorClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-docente',
    path: '/bi/docente',
    title: 'Central BI · 6. Operacional Docente & Janelas',
    shortTitle: '6. Operacional Docente',
    group: 'pedagogica',
    icon: 'fa-solid fa-chalkboard-user',
    iconColorClass: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-governanca',
    path: '/bi/governanca',
    title: 'Central BI · 7. Radar Comportamental IA & Risco de Escalada',
    shortTitle: '7. Radar Comportamental IA',
    group: 'pedagogica',
    icon: 'fa-solid fa-brain',
    iconColorClass: 'bg-violet-500/20 text-violet-300 border-violet-400/30',
    mode: 'modern'
  },
  {
    tab: 'dash-aprovacao',
    path: '/bi/aprovacao',
    title: 'Central BI · 8. Critérios de Aprovação SP & Risco de Retenção',
    shortTitle: '8. Critérios de Aprovação',
    group: 'pedagogica',
    icon: 'fa-solid fa-award',
    iconColorClass: 'bg-teal-500/20 text-teal-300 border-teal-400/30',
    mode: 'modern'
  },

  // 2. Vida Escolar & Alunos
  {
    tab: 'alunos',
    path: '/alunos',
    title: 'Alunos, Dossiê & Busca Ativa',
    shortTitle: 'Alunos & Busca Ativa',
    group: 'vida-escolar',
    icon: 'fa-solid fa-user-graduate',
    iconColorClass: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
    mode: 'modern'
  },
  {
    tab: 'registros',
    path: '/registros',
    title: 'Registros Acadêmicos & Ocorrências',
    shortTitle: 'Registros & Ocorrências',
    group: 'vida-escolar',
    icon: 'fa-solid fa-clipboard-list',
    iconColorClass: 'bg-orange-500/20 text-orange-300 border-orange-400/30',
    mode: 'modern'
  },
  {
    tab: 'presenca-diaria',
    path: '/presenca-diaria',
    title: 'Presença Diária & Inteligência Comportamental',
    shortTitle: 'Presença Diária & IA',
    group: 'vida-escolar',
    icon: 'fa-solid fa-user-check',
    iconColorClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    mode: 'modern'
  },
  {
    tab: 'aee',
    path: '/aee',
    title: 'Módulo AEE · Educação Especial (PAEE)',
    shortTitle: 'Atendimento AEE',
    group: 'vida-escolar',
    icon: 'fa-solid fa-universal-access',
    iconColorClass: 'bg-purple-500/20 text-purple-300 border-purple-400/30',
    mode: 'modern'
  },

  // 3. Rotina & Operações
  {
    tab: 'rotina-pdca',
    path: '/rotina-pdca',
    title: 'Gestão de Tarefas & Rotina PDCA',
    shortTitle: 'Tarefas PDCA',
    group: 'rotina',
    icon: 'fa-solid fa-list-check',
    iconColorClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30',
    mode: 'modern'
  },
  {
    tab: 'agenda',
    path: '/agenda',
    title: 'Agenda & Eventos Escolares PEI',
    shortTitle: 'Agenda PEI',
    group: 'rotina',
    icon: 'fa-solid fa-calendar-days',
    iconColorClass: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
    mode: 'modern'
  },
  {
    tab: 'horarios',
    path: '/horarios',
    title: 'Grade Horária Escolar PEI',
    shortTitle: 'Horários PEI',
    group: 'rotina',
    icon: 'fa-solid fa-table-cells',
    iconColorClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30',
    mode: 'modern'
  },
  {
    tab: 'substituicao-pei',
    path: '/substituicao-pei',
    title: 'Gestão de Substituição PEI & Eventuais',
    shortTitle: 'Substituição PEI',
    group: 'rotina',
    icon: 'fa-solid fa-people-arrows',
    iconColorClass: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
    mode: 'modern'
  },
  {
    tab: 'gerador-atas',
    path: '/gerador-atas',
    title: 'Gerador de Atas Inteligentes (SEDUC-SP)',
    shortTitle: 'Gerador de Atas',
    group: 'rotina',
    icon: 'fa-solid fa-file-signature',
    iconColorClass: 'bg-teal-500/20 text-teal-300 border-teal-400/30',
    mode: 'modern'
  },
  {
    tab: 'documentos',
    path: '/documentos',
    title: 'Documentos Pedagógicos · Guia de Aprendizagem & PEI',
    shortTitle: 'Documentos (Guia & PEI)',
    group: 'rotina',
    icon: 'fa-solid fa-folder-open',
    iconColorClass: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
    mode: 'modern'
  },
  {
    tab: 'equipamentos',
    path: '/equipamentos',
    title: 'Equipamentos, Kits & Empréstimos para Aulas',
    shortTitle: 'Equipamentos & Kits',
    group: 'rotina',
    icon: 'fa-solid fa-laptop',
    iconColorClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30',
    mode: 'modern'
  },

  // 4. Institucional
  {
    tab: 'professores',
    path: '/professores',
    title: 'Gestão & Acompanhamento de Professores',
    shortTitle: 'Professores',
    group: 'institucional',
    icon: 'fa-solid fa-chalkboard-user',
    iconColorClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    mode: 'modern'
  },
  {
    tab: 'secretaria',
    path: '/secretaria',
    title: 'Secretaria & Documentação',
    shortTitle: 'Secretaria Escolar',
    group: 'institucional',
    icon: 'fa-solid fa-folder-tree',
    iconColorClass: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
    mode: 'modern'
  },
  {
    tab: 'admin',
    path: '/admin',
    title: 'Painel do Administrador & Banco de Dados',
    shortTitle: 'Configurações & Banco',
    group: 'institucional',
    icon: 'fa-solid fa-sliders',
    iconColorClass: 'bg-slate-500/20 text-slate-200 border-slate-400/30',
    mode: 'modern'
  },

  // 5. Especial (Sigiloso)
  {
    tab: 'conselho-especial',
    path: '/conselho-especial',
    title: 'Especial · Conselho de Bimestre (Acesso Restrito)',
    shortTitle: 'Conselho de Bimestre',
    group: 'especial',
    icon: 'fa-solid fa-gavel',
    iconColorClass: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
    mode: 'modern'
  },
  {
    tab: 'gerador-horario-direcao',
    path: '/gerador-horario-direcao',
    title: 'Especial · Gerador de Horários (Exclusivo Direção)',
    shortTitle: 'Gerador de Horários',
    group: 'especial',
    icon: 'fa-solid fa-wand-magic-sparkles',
    iconColorClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/30',
    mode: 'modern'
  }
];

export const NAV_GROUPS = [
  {
    id: 'pedagogica' as const,
    label: 'Gestão Pedagógica & BI',
    subtitle: 'Central BI · 8 painéis',
    icon: 'fa-solid fa-chart-line',
    iconClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30'
  },
  {
    id: 'vida-escolar' as const,
    label: 'Vida Escolar & Alunos',
    subtitle: 'Alunos, presença, registros e AEE',
    icon: 'fa-solid fa-user-graduate',
    iconClass: 'bg-blue-500/20 text-blue-300 border-blue-400/30'
  },
  {
    id: 'rotina' as const,
    label: 'Rotina & Operações',
    subtitle: 'PDCA, agenda, horários e documentos',
    icon: 'fa-solid fa-calendar-check',
    iconClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30'
  },
  {
    id: 'institucional' as const,
    label: 'Institucional',
    subtitle: 'Docentes, secretaria e banco',
    icon: 'fa-solid fa-school',
    iconClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
  },
  {
    id: 'especial' as const,
    label: 'Especial · Direção',
    subtitle: 'Conselho & Gerador Direção',
    icon: 'fa-solid fa-lock',
    iconClass: 'bg-rose-500/20 text-rose-300 border-rose-400/30'
  }
];

export const PERMISSOES_ABAS: Record<string, string[]> = {
  DIRETOR: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial', 'gerador-horario-direcao'],
  SENIOR_GOE: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
  GOE: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
  EXTENDIDO: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
  ESTENDIDO: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
  VICE_DIRETOR: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial', 'gerador-horario-direcao'],
  'VICE-DIRETOR': ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial', 'gerador-horario-direcao'],
  CGPG: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
  CGPCG: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
  PROFESSOR_PAAC: ['inicio', 'mural', 'documentos', 'equipamentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas'],
  PAAC: ['inicio', 'mural', 'documentos', 'equipamentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas'],
  PROFESSOR: ['inicio', 'mural', 'documentos', 'equipamentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-aprovacao', 'registros', 'agenda', 'admin', 'horarios'],
  PROF_AEE: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-aprovacao', 'registros', 'agenda', 'admin', 'horarios'],
  PROF_RECOMPOSICAO: ['inicio', 'mural', 'documentos', 'equipamentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-aprovacao', 'registros', 'agenda', 'admin', 'horarios'],
  SECRETARIA: ['inicio', 'mural', 'equipamentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-docente', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'horarios', 'substituicao-pei'],
  SUPERVISOR_ENSINO: ['inicio', 'mural', 'documentos', 'equipamentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial']
};

const ROUTE_BY_TAB = new Map<string, RouteMeta>(ROUTES.map((r) => [r.tab, r]));
const ROUTE_BY_PATH = new Map<string, RouteMeta>(ROUTES.map((r) => [r.path, r]));

export function normalizeTabId(rawTab?: string | null): string {
  const clean = String(rawTab || 'inicio').trim().toLowerCase();
  if (clean === 'busca-ativa') return 'alunos';
  if (LEGACY_DASHBOARD_ALIASES[clean]) return LEGACY_DASHBOARD_ALIASES[clean];
  return ROUTE_BY_TAB.has(clean) ? clean : 'inicio';
}

export function getRouteByTab(tab: string): RouteMeta {
  const normalized = normalizeTabId(tab);
  return ROUTE_BY_TAB.get(normalized) || ROUTES[0];
}

export function tabToPath(tab: string): string {
  const clean = String(tab || 'inicio').trim().toLowerCase();
  if (clean === 'busca-ativa') return '/alunos?filtro=busca-ativa';
  return getRouteByTab(clean).path;
}

export function pathToTab(pathname: string): string {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/index.html') return 'inicio';
  if (clean === '/busca-ativa') return 'alunos';
  const direct = ROUTE_BY_PATH.get(clean);
  if (direct) return direct.tab;
  const stripped = clean.replace(/^\//, '');
  if (ROUTE_BY_TAB.has(stripped)) return stripped;
  return 'inicio';
}

export function isLegacyTab(_tab: string): boolean {
  return false;
}

export function isLegacyPathname(_pathname: string): boolean {
  return false;
}

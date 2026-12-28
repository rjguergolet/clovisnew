export type CategoriaEquipamento =
  | 'Chromebooks'
  | 'Notebook'
  | 'Desktop'
  | 'Tablet'
  | 'Impressão 3D'
  | 'Ferramentas'
  | 'Audiovisual'
  | 'Eletrônicos'
  | 'Informática'
  | 'Robótica'
  | 'Outros';

export type StatusEquipamento = 'Ativo' | 'Manutenção' | 'Inativo';

export type EstadoConservacao =
  | 'Novo'
  | 'Excelente'
  | 'Bom'
  | 'Regular'
  | 'Precisa de Reparo'
  | 'Danificado'
  | 'Em análise'
  | 'Inoperante';

export type TurnoEmprestimo = 'Manhã' | 'Tarde' | 'Integral' | 'Noite';

export interface ManutencaoRegistro {
  data: string;
  tipo: 'avaria_devolucao' | 'reparo_concluido' | 'enviado_manutencao' | 'baixa_inativo' | 'substituicao_kit';
  descricao: string;
  responsavel: string;
}

export interface EquipamentoItem {
  id: string;
  nome: string;
  patrimonio: string;
  numeroSerie: string;
  categoria: string;
  fabricante: string;
  modelo: string;
  statusEquipamento: StatusEquipamento;
  estadoConservacao: string;
  localizacao: string;
  quantidade: number;
  avaliacaoTecnica?: string;
  historicoManutencao?: ManutencaoRegistro[];
  usoPermanente: boolean;
  responsavelPermanente?: string;
  localPermanente?: string;
  motivoUsoPermanente?: string;
  observacoes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EquipamentoKitItemResumo {
  id: string;
  nome: string;
  patrimonio: string;
  numeroSerie: string;
  categoria: string;
  statusEquipamento: StatusEquipamento;
  estadoConservacao: string;
  usoPermanente: boolean;
}

export interface EquipamentoKit {
  id: string;
  nome: string;
  descricao: string;
  categoria: string;
  totalItens: number;
  itensIds?: string[];
  itensResumo?: EquipamentoKitItemResumo[];
  status: 'Ativo' | 'Inativo';
  createdAt?: string;
  updatedAt?: string;
}

export interface SubstituicaoRegistroReserva {
  data: string;
  deId: string;
  deNome: string;
  paraId: string;
  paraNome: string;
  motivo: string;
  responsavel: string;
}

export interface EquipamentoEmprestimo {
  id: string;
  equipamentoId: string;
  equipamentoNome: string;
  tipoEmprestimo: 'individual' | 'kit' | 'lote';
  kitId?: string;
  kitNome?: string;
  itensIds?: string[];
  itensSubstituidos?: SubstituicaoRegistroReserva[];
  quantidadeEmprestada?: number;
  solicitante: string;
  solicitanteEmail?: string;
  contato?: string;
  turmaOuSala: string;
  dataRetirada: string; // YYYY-MM-DD
  dataDevolucao: string; // YYYY-MM-DD
  dataRetiradaReal?: string;
  dataDevolucaoReal?: string;
  retirado: boolean;
  turno: TurnoEmprestimo | string;
  aulas?: number[];
  status: 'Pendente' | 'Devolvido';
  observacoes?: string;
  avariaDevolucao?: string;
  recorrente?: boolean;
  recorrenciaId?: string;
  dataFimRecorrencia?: string;
  recorrenciaDescricao?: string;
  entreguePor?: string;
  recebidoPor?: string;
  createdByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EquipamentosResumoPainel {
  hoje: string;
  emUsoAgora: number;
  paraEntregarHoje: number;
  atrasados: number;
  devolvidosHoje: number;
  totalEstoque: number;
  ativosLiberados: number;
  usoPermanente: number;
  manutencao: number;
  inativos: number;
  totalKits: number;
}

export interface EquipamentosIndicadores {
  periodo: string;
  hoje: string;
  totais: {
    totalEmprestimos: number;
    devolvidos: number;
    pendentes: number;
    atrasados: number;
    comAvaria: number;
    taxaDevolucaoNoPrazo: number;
  };
  porCategoria: Array<{
    categoria: string;
    totalItens: number;
    ativos: number;
    usoPermanente: number;
    manutencao: number;
    inativos: number;
    taxaDisponibilidade: number;
  }>;
  topRecursos: Array<{ nome: string; tipo: string; total: number; avarias: number }>;
  topProfessores: Array<{ nome: string; total: number; atrasos: number }>;
  topTurmas: Array<{ turma: string; total: number }>;
  porMes: Array<{ mes: string; label: string; total: number; avarias: number }>;
  porTurno: Array<{ turno: string; total: number }>;
  avariasRecentes: Array<{
    id: string;
    data: string;
    equipamentoNome: string;
    solicitante: string;
    turmaOuSala: string;
    avariaDevolucao: string;
  }>;
}

export const CATEGORIAS_EQUIPAMENTO: CategoriaEquipamento[] = [
  'Chromebooks',
  'Notebook',
  'Desktop',
  'Tablet',
  'Eletrônicos',
  'Informática',
  'Audiovisual',
  'Robótica',
  'Impressão 3D',
  'Ferramentas',
  'Outros'
];

export const STATUS_EQUIPAMENTO_LIST: StatusEquipamento[] = ['Ativo', 'Manutenção', 'Inativo'];

export const ESTADOS_CONSERVACAO_LIST: EstadoConservacao[] = [
  'Novo',
  'Excelente',
  'Bom',
  'Regular',
  'Precisa de Reparo',
  'Danificado',
  'Em análise',
  'Inoperante'
];

export const TURNOS_LIST: TurnoEmprestimo[] = ['Manhã', 'Tarde', 'Integral', 'Noite'];

export const AULAS_HORARIOS_LABEL: Record<number, string> = {
  1: '1ª aula (07:00)',
  2: '2ª aula (07:50)',
  3: '3ª aula (08:50)',
  4: '4ª aula (09:40)',
  5: '5ª aula (10:30)',
  6: '6ª aula (12:20)',
  7: '7ª aula (13:10)',
  8: '8ª aula (14:20)',
  9: '9ª aula (15:10)',
  10: '10ª aula (16:10)',
  11: '11ª aula (17:00)',
  12: '12ª aula (17:50)',
  13: '13ª aula (19:40)',
  14: '14ª aula (20:30)'
};

export function getHojeIsoSP(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function formatDateBR(iso?: string | null): string {
  const s = String(iso || '').trim();
  if (!s) return '-';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

export function normalizarStatusEquipamento(raw?: string | null): StatusEquipamento {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s.includes('manut')) return 'Manutenção';
  if (s.includes('inat') || s.includes('baix') || s.includes('descart')) return 'Inativo';
  return 'Ativo';
}

export function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normHeaderKey(h: string): string {
  return String(h || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function parseEquipamentosCsvText(csvText: string): Array<Omit<EquipamentoItem, 'id'>> {
  const cleaned = String(csvText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const rawHeaders = parseCsvLine(headerLine, delimiter);
  const headers = rawHeaders.map(normHeaderKey);

  const items: Array<Omit<EquipamentoItem, 'id'>> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    if (cols.every((c) => !c)) continue;

    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });

    const categoria =
      row.categoria_do_equipamento ||
      row.categoria ||
      'Outros';
    const fabricante = row.fabricante || row.marca || '';
    const modelo = row.modelo || '';
    const seriePat =
      row.numero_de_serie_patrimonio ||
      row.patrimonio_serie ||
      row.numero_de_serie ||
      row.numeroserie ||
      row.patrimonio ||
      '';
    const patrimonio = row.patrimonio || seriePat;
    const numeroSerie = row.numero_de_serie || row.numeroserie || seriePat;

    const nomeDireto = row.nome || row.equipamento || '';
    const nome =
      nomeDireto ||
      (modelo && fabricante && !modelo.toLowerCase().includes(fabricante.toLowerCase())
        ? `${fabricante} ${modelo}`.trim()
        : modelo || fabricante || categoria);

    const statusEquipamento = normalizarStatusEquipamento(
      row.status_do_equipamento || row.statusequipamento || row.status || 'Ativo'
    );
    const estadoConservacao =
      row.estado_de_conservacao ||
      row.estadoconservacao ||
      row.condicao ||
      'Bom';
    const observacoes = row.observacoes || row.observacao || '';
    const localizacao = row.localizacao || row.local || 'Armário / Sala TI';
    const qtdNum = Number.parseInt(String(row.quantidade || '1').replace(/\D/g, ''), 10);
    const quantidade = Number.isFinite(qtdNum) && qtdNum > 0 ? qtdNum : 1;

    const usoPermRaw = String(row.uso_permanente || row.usopermanente || '').toLowerCase();
    const usoPermanente = usoPermRaw === 'sim' || usoPermRaw === 'true' || usoPermRaw === '1';

    if (!nome.trim()) continue;

    items.push({
      nome: nome.trim().slice(0, 250),
      patrimonio: String(patrimonio || '').trim().slice(0, 120),
      numeroSerie: String(numeroSerie || '').trim().slice(0, 120),
      categoria: String(categoria || 'Outros').trim().slice(0, 100),
      fabricante: String(fabricante || '').trim().slice(0, 120),
      modelo: String(modelo || '').trim().slice(0, 180),
      statusEquipamento,
      estadoConservacao: String(estadoConservacao || 'Bom').trim().slice(0, 200),
      localizacao: String(localizacao || '').trim().slice(0, 200),
      quantidade,
      usoPermanente,
      responsavelPermanente: String(row.responsavel_permanente || row.responsavelpermanente || '').trim().slice(0, 200),
      localPermanente: String(row.local_permanente || row.localpermanente || '').trim().slice(0, 200),
      motivoUsoPermanente: String(row.motivo_uso_permanente || row.motivousopermanente || '').trim().slice(0, 500),
      observacoes: String(observacoes || '').trim().slice(0, 1500)
    });
  }

  return items;
}

export function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '').replace(/\r?\n/g, ' ');
  // Neutraliza injeção de fórmulas em planilhas Excel/LibreOffice
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildEquipamentosCsv(items: EquipamentoItem[]): string {
  const header = [
    'CATEGORIA DO EQUIPAMENTO',
    'FABRICANTE',
    'MODELO',
    'NÚMERO DE SÉRIE / PATRIMÔNIO',
    'STATUS DO EQUIPAMENTO',
    'ESTADO DE CONSERVAÇÃO',
    'OBSERVAÇÕES',
    'LOCALIZAÇÃO',
    'QUANTIDADE',
    'USO PERMANENTE',
    'RESPONSÁVEL PERMANENTE',
    'LOCAL PERMANENTE'
  ].join(';');

  const rows = items.map((it) =>
    [
      escapeCsvCell(it.categoria),
      escapeCsvCell(it.fabricante),
      escapeCsvCell(it.modelo || it.nome),
      escapeCsvCell(it.patrimonio || it.numeroSerie),
      escapeCsvCell(it.statusEquipamento),
      escapeCsvCell(it.estadoConservacao),
      escapeCsvCell(it.observacoes || ''),
      escapeCsvCell(it.localizacao || ''),
      escapeCsvCell(it.quantidade ?? 1),
      escapeCsvCell(it.usoPermanente ? 'Sim' : 'Não'),
      escapeCsvCell(it.responsavelPermanente || ''),
      escapeCsvCell(it.localPermanente || '')
    ].join(';')
  );

  return '\uFEFF' + [header, ...rows].join('\r\n');
}

export function buildEmprestimosCsv(items: EquipamentoEmprestimo[]): string {
  const header = [
    'TIPO',
    'EQUIPAMENTO / KIT',
    'SOLICITANTE',
    'TURMA / SALA',
    'TURNO',
    'AULAS',
    'DATA RETIRADA',
    'DEVOLUÇÃO PREVISTA',
    'RETIRADO FISICAMENTE',
    'DATA RETIRADA REAL',
    'DATA DEVOLUÇÃO REAL',
    'STATUS',
    'RECORRENTE',
    'OBSERVAÇÕES',
    'AVARIA DEVOLUÇÃO'
  ].join(';');

  const rows = items.map((e) =>
    [
      escapeCsvCell(e.tipoEmprestimo || 'individual'),
      escapeCsvCell(e.tipoEmprestimo === 'kit' ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome),
      escapeCsvCell(e.solicitante),
      escapeCsvCell(e.turmaOuSala || ''),
      escapeCsvCell(e.turno || ''),
      escapeCsvCell(Array.isArray(e.aulas) && e.aulas.length ? e.aulas.map((a) => `${a}ª`).join(', ') : ''),
      escapeCsvCell(formatDateBR(e.dataRetirada)),
      escapeCsvCell(formatDateBR(e.dataDevolucao)),
      escapeCsvCell(e.retirado ? 'Sim' : 'Não'),
      escapeCsvCell(formatDateBR(e.dataRetiradaReal)),
      escapeCsvCell(formatDateBR(e.dataDevolucaoReal)),
      escapeCsvCell(e.status),
      escapeCsvCell(e.recorrente ? (e.recorrenciaDescricao || 'Sim') : 'Não'),
      escapeCsvCell(e.observacoes || ''),
      escapeCsvCell(e.avariaDevolucao || '')
    ].join(';')
  );

  return '\uFEFF' + [header, ...rows].join('\r\n');
}

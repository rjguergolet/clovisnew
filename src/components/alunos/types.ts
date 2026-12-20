export interface AlunoDoc {
  id?: string;
  ra: string;
  nome: string;
  turma?: string;
  segmento?: string;
  situacao?: string;
  status?: string;
  dataNascimento?: string;
  responsavel?: string;
  telefone?: string;
  telefone2?: string;
  endereco?: string;
  tutor?: string;
  tutor2026?: string;
  tutor_2026?: string;
  tutor_2027?: string;
  projetoVida?: string;
  projeto_vida?: string;
  projetoDeVida?: string;
  pv?: string;
  eletiva?: string;
  eletivas?: string;
  clube?: string;
  clubeJuvenil?: string;
  protagonismo?: string;
  evolucao?: string;
  aee?: boolean | string;
  recomposicao?: boolean | string;
  observacoes?: string;
  foto?: string | null;
  frequencia?: number | string | null;
  frequenciaAtual?: number | string | null;
  frequencia_atual?: number | string | null;
  frequenciaSed?: number | string | null;
  presenca_atual?: number | string | null;
  presenca_anual?: number | string | null;
  frequenciaAnoLetivo?: number;
  anoFrequencia?: number;
  faltas?: number;
  faltasConsecutivas?: number;
  faltas_consecutivas?: number;
  dias_seguidos_faltando?: number;
  atrasos?: number;
  totalAtrasos?: number;
  emBuscaAtiva?: boolean;
  buscaAtivaStatus?: string;
  busca_ativa_status?: string;
  buscaAtivaAnoLetivo?: number;
  ultimo_contato_ba?: string;
  ultimoContatoBa?: string;
  buscaAtivaHistorico?: any[];
  boletim?: any;
  notas?: any;
  [key: string]: any;
}

export interface UltimoContatoInfo {
  dataIso: string;
  dataLabel: string;
  diasAtras: number;
  meio: string;
  status: string;
  resumo: string;
  responsavel: string;
}

export interface AlunoEnriquecido extends AlunoDoc {
  _freq: number | null;
  _faltasConsec: number;
  _atrasos: number;
  _totalOc: number;
  _emBa: boolean;
  _emAlerta: boolean;
  _prioridade: 'CRITICO' | 'ALTO' | 'ATENCAO' | 'NORMAL';
  _motivosAlerta: string[];
  _ultimoContato: UltimoContatoInfo | null;
  _slaVencido: boolean;
  _ativo: boolean;
  _segmento: string;
  _tutorAtual: string;
  _clubeAtual: string;
  _eletivaAtual: string;
  _pvAtual: string;
  _aee: boolean;
  _recomposicao: boolean;
}

export function isFlagSim(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    return /^(sim|s|true|1)$/i.test(val.trim());
  }
  return false;
}

export function detectarSegmento(turma?: string, seg?: string): string {
  const s = String(seg || '').toUpperCase();
  if (s.includes('MÉDIO') || s.includes('MEDIO')) return 'ENSINO MÉDIO';
  if (s.includes('FUNDAMENTAL')) return 'ENSINO FUNDAMENTAL';
  const t = String(turma || '').toUpperCase();
  if (/\b(6|7|8|9)\s*(º|°|ANO)/i.test(t) || /^[6789]/.test(t)) return 'ENSINO FUNDAMENTAL';
  if (/\b(1|2|3)\s*(ª|º|°|SÉRIE|SERIE|EM)/i.test(t) || /^[123]/.test(t)) return 'ENSINO MÉDIO';
  return 'NÃO DEFINIDO';
}

export function extrairFreqAtualValida(aluno: AlunoDoc, anoVigente: number): number | null {
  const anoFreq = Number(aluno.frequenciaAnoLetivo || aluno.anoFrequencia || 0);
  if (anoFreq && anoFreq < anoVigente) return null;

  const raw =
    aluno.frequenciaAtual ??
    aluno.frequencia_atual ??
    aluno.frequenciaSed ??
    aluno.presenca_atual ??
    aluno.frequencia;
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim().toLowerCase();
  if (!s || s.includes('sem info') || s === '-' || s === '—' || s === 'n/a') return null;
  const num = Number(s.replace('%', '').replace(',', '.'));
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, num));
}

export function obterTutorAno(aluno: AlunoDoc, anoVigente: number): string {
  const campoAno = aluno[`tutor_${anoVigente}`];
  return String(campoAno || aluno.tutor || aluno.tutor_2027 || aluno.tutor2026 || aluno.tutor_2026 || '').trim();
}

export function obterClube(aluno: AlunoDoc): string {
  return String(aluno.clubeJuvenil || aluno.clube || '').trim();
}

export function obterEletiva(aluno: AlunoDoc): string {
  return String(aluno.eletiva || aluno.eletivas || '').trim();
}

export function obterProjetoVida(aluno: AlunoDoc): string {
  return String(aluno.projetoVida || aluno.projeto_vida || aluno.projetoDeVida || aluno.pv || '').trim();
}

export function normalizarTelefoneWhatsApp(tel?: string): string | null {
  const digits = String(tel || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function formatarDataBr(iso?: string): string {
  if (!iso) return '—';
  const clean = String(iso).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const dt = new Date(clean);
  if (Number.isNaN(dt.getTime())) return clean.slice(0, 10);
  return dt.toLocaleDateString('pt-BR');
}

export function calcularDiasDesde(iso?: string): number {
  if (!iso) return 999;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 999;
  const diffMs = Date.now() - dt.getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

export const OPCOES_PROTAGONISMO = [
  '',
  'Líder de Turma',
  'Vice-Líder',
  'Jovem Acolhedor',
  'Grêmio Estudantil',
  'Presidente de Clube',
  'Representante de Turma'
];

export const OPCOES_STATUS = ['ATIVO', 'TRANSFERIDO', 'REMANEJADO', 'ABANDONO', 'CONCLUÍDO'];

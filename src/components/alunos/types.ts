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
  fechamento_notas?: any;
  notas?: any;
  [key: string]: any;
}

export interface BoletimLinhaConsolidada {
  disciplina: string;
  b1: string;
  b2: string;
  b3: string;
  b4: string;
  final: string;
  faltas?: number;
}

function normalizarNotaExibicao(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    const raw = obj.mencaoNota ?? obj.mencao ?? obj.notaNum ?? obj.nota ?? '';
    return normalizarNotaExibicao(raw);
  }
  const s = String(val).trim();
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') {
    return '';
  }
  return s;
}

export function extrairBoletimConsolidado(aluno: AlunoDoc | null | undefined): BoletimLinhaConsolidada[] {
  if (!aluno) return [];
  const mapa = new Map<string, BoletimLinhaConsolidada>();
  const getOrCreate = (nomeDisc: string): BoletimLinhaConsolidada => {
    const clean = String(nomeDisc || '').trim();
    const key = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ');
    if (!mapa.has(key)) {
      mapa.set(key, { disciplina: clean, b1: '', b2: '', b3: '', b4: '', final: '' });
    }
    return mapa.get(key)!;
  };

  // 1) Carrega fechamento_notas vindo do Mapão do Conselho (1B, 2B, 3B, 4B, FINAL)
  const fn = aluno.fechamento_notas;
  if (fn && typeof fn === 'object') {
    const bimMap: Record<string, 'b1' | 'b2' | 'b3' | 'b4' | 'final'> = {
      '1B': 'b1',
      '1': 'b1',
      '2B': 'b2',
      '2': 'b2',
      '3B': 'b3',
      '3': 'b3',
      '4B': 'b4',
      '4': 'b4',
      FINAL: 'final',
      '5': 'final',
      '5B': 'final'
    };
    for (const [bKeyRaw, fechObj] of Object.entries<any>(fn)) {
      const campo = bimMap[String(bKeyRaw || '').toUpperCase().trim()];
      if (!campo || !fechObj || typeof fechObj !== 'object') continue;
      const discs = fechObj.disciplinas;
      if (!discs || typeof discs !== 'object') continue;
      for (const [dKey, dVal] of Object.entries<any>(discs)) {
        const nomeDisc = String(dVal?.nome || dKey || '').trim();
        if (!nomeDisc) continue;
        const linha = getOrCreate(nomeDisc);
        const notaStr = normalizarNotaExibicao(dVal);
        if (notaStr) linha[campo] = notaStr;
        const f = Number(dVal?.faltas || 0);
        if (Number.isFinite(f) && f > 0) {
          linha.faltas = (linha.faltas || 0) + f;
        }
      }
    }
  }

  // 2) Sobrepõe/complementa com boletim direto (edições manuais ou importação de PDF SED)
  if (aluno.boletim && typeof aluno.boletim === 'object') {
    for (const [disc, vals] of Object.entries<any>(aluno.boletim)) {
      if (!disc || !vals || typeof vals !== 'object') continue;
      const linha = getOrCreate(disc);
      const b1 = normalizarNotaExibicao(vals.b1 ?? vals['1B']);
      const b2 = normalizarNotaExibicao(vals.b2 ?? vals['2B']);
      const b3 = normalizarNotaExibicao(vals.b3 ?? vals['3B']);
      const b4 = normalizarNotaExibicao(vals.b4 ?? vals['4B']);
      const fin = normalizarNotaExibicao(vals.final ?? vals.FINAL ?? vals.mf ?? vals.mediaFinal);
      if (b1) linha.b1 = b1;
      if (b2) linha.b2 = b2;
      if (b3) linha.b3 = b3;
      if (b4) linha.b4 = b4;
      if (fin) linha.final = fin;
    }
  }

  return Array.from(mapa.values()).sort((a, b) => a.disciplina.localeCompare(b.disciplina, 'pt-BR'));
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

  let raw =
    aluno.frequenciaAtual ??
    aluno.frequencia_atual ??
    aluno.frequenciaSed ??
    aluno.presenca_atual ??
    aluno.frequencia;

  if ((raw === null || raw === undefined || raw === '') && aluno.fechamento_notas && typeof aluno.fechamento_notas === 'object') {
    for (const k of ['FINAL', '4B', '3B', '2B', '1B']) {
      const f = aluno.fechamento_notas[k];
      if (!f || typeof f !== 'object') continue;
      if (Number(f.anoLetivo || 0) && Number(f.anoLetivo) < anoVigente) continue;
      const cand = f.frequenciaTotalAno || f.frequenciaBimestre;
      if (cand && String(cand).trim() !== '—' && String(cand).trim() !== '-') {
        raw = cand;
        break;
      }
    }
  }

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

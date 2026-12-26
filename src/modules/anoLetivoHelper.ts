/**
 * src/modules/anoLetivoHelper.ts
 * Utilitário central para controle dinâmico do Ano Letivo Vigente (2026 -> 2027 -> 2028...)
 * e filtragem segura para que registros operacionais de anos anteriores encerrados na Virada
 * não sejam considerados no ano letivo atual.
 */

import { getAuthHeaders, getAuthToken } from '../lib/mongoAuthBridge';

export function obterAnoLetivoVigente(): number {
  if (typeof window !== 'undefined') {
    const winAno = Number((window as any).anoLetivoAtual);
    if (Number.isFinite(winAno) && winAno >= 2024 && winAno <= 2100) {
      return winAno;
    }
    try {
      const lsAno = Number(localStorage.getItem('clovis_ano_letivo'));
      if (Number.isFinite(lsAno) && lsAno >= 2024 && lsAno <= 2100) {
        return lsAno;
      }
    } catch {
      // ignore
    }
  }
  return 2026;
}

export function definirAnoLetivoVigenteLocal(ano: number): void {
  const anoVal = Number(ano);
  if (!Number.isFinite(anoVal) || anoVal < 2024 || anoVal > 2100) return;

  if (typeof window !== 'undefined') {
    (window as any).anoLetivoAtual = String(anoVal);
    (window as any).ANO_LETIVO_VIGENTE = anoVal;
    try {
      localStorage.setItem('clovis_ano_letivo', String(anoVal));
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent('clovis_ano_letivo_changed', { detail: String(anoVal) }));
  }
}

const STALE_OPERATIONAL_LS_KEYS = [
  'ocorrencias_cache',
  'busca_ativa_cache',
  'professores_anotacoes_cache',
  'alunos_cache',
  'mural_recados_cache',
  'audit_logs_cache'
];

export function limparCachesLocaisVirada(): void {
  if (typeof window === 'undefined') return;
  try {
    STALE_OPERATIONAL_LS_KEYS.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
    });
    const prefixKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('clovis_cache_') || k.startsWith('clovis_alunos_') || k.startsWith('clovis_ocorrencias_') || k.startsWith('clovis_home_'))) {
        prefixKeys.push(k);
      }
    }
    prefixKeys.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
    });
    try {
      sessionStorage.removeItem('clovis_home_cache');
      sessionStorage.removeItem('clovis_alunos_cache_v2');
      sessionStorage.removeItem('clovis_ocorrencias_cache_v2');
    } catch {
      // ignore
    }
    try {
      (window as any).smartCache?.invalidateAll?.();
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

export function obterUltimaViradaEm(): string {
  if (typeof window === 'undefined') return '';
  const winVal = String((window as any).__ultimaViradaEm || '').trim();
  if (winVal) return winVal;
  try {
    return String(localStorage.getItem('clovis_ultima_virada_em') || '').trim();
  } catch {
    return '';
  }
}

export async function sincronizarAnoLetivoComServidor(): Promise<number> {
  if (!getAuthToken()) {
    return obterAnoLetivoVigente();
  }
  try {
    const res = await fetch('/api/config/ano-letivo', {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    if (res.ok) {
      const data = await res.json();
      const ano = Number(data?.anoLetivo);
      const ultimaViradaSrv = String(data?.ultimaViradaEm || '').trim();
      if (typeof window !== 'undefined') {
        const prevAno = localStorage.getItem('clovis_ano_letivo');
        const prevVirada = localStorage.getItem('clovis_ultima_virada_sync') || '';
        const virouOuMudou =
          (Number.isFinite(ano) && prevAno && String(ano) !== prevAno) ||
          (ultimaViradaSrv && ultimaViradaSrv !== prevVirada);

        if (ultimaViradaSrv) {
          (window as any).__ultimaViradaEm = ultimaViradaSrv;
          try {
            localStorage.setItem('clovis_ultima_virada_em', ultimaViradaSrv);
          } catch {
            // ignore
          }
        }

        if (virouOuMudou) {
          limparCachesLocaisVirada();
          try {
            if (ultimaViradaSrv) localStorage.setItem('clovis_ultima_virada_sync', ultimaViradaSrv);
          } catch {
            // ignore
          }
        }
      }
      if (Number.isFinite(ano) && ano >= 2024 && ano <= 2100) {
        definirAnoLetivoVigenteLocal(ano);
        return ano;
      }
    }
  } catch {
    // fallback silencioso para cache local
  }
  return obterAnoLetivoVigente();
}

export function extrairAnoRegistro(doc: any): number | null {
  if (!doc || typeof doc !== 'object') return null;

  const camposAno = [
    doc.anoLetivoRegistro,
    doc.anoLetivo,
    doc.ano_letivo,
    doc.anoLetivoAlvo,
    doc.ano
  ];
  for (const val of camposAno) {
    const n = Number(val);
    if (Number.isFinite(n) && n >= 2020 && n <= 2100) {
      return n;
    }
  }

  const rawData =
    doc.data ||
    doc.dataRegistro ||
    doc.dataContato ||
    doc.dataInicio ||
    doc.prazo ||
    doc.dataLimite ||
    doc.criadoEm ||
    doc.timestamp ||
    '';

  const s = String(rawData || '').trim();
  if (!s) return null;

  // YYYY-MM-DD ou ISO timestamp
  const matchIso = s.match(/^(\d{4})[-/]/);
  if (matchIso) {
    const y = Number(matchIso[1]);
    if (y >= 2020 && y <= 2100) return y;
  }

  // DD/MM/YYYY
  const matchBr = s.match(/^\d{2}\/\d{2}\/(\d{4})/);
  if (matchBr) {
    const y = Number(matchBr[1]);
    if (y >= 2020 && y <= 2100) return y;
  }

  return null;
}

/**
 * Retorna true se o registro pertence ao ano letivo vigente e não foi encerrado em uma Virada de Ano.
 * Ex.: após virar de 2026 -> 2027, tudo que estiver marcado com encerradoNaVirada === true
 * ou com ano estritamente menor que 2027 deixa de ser considerado operacionalmente.
 */
export function ehRegistroDoAnoVigente(doc: any, anoVigenteParam?: number): boolean {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.encerradoNaVirada === true || doc.arquivadoVirada === true) return false;

  const anoVigente = anoVigenteParam || obterAnoLetivoVigente();

  // Se o documento tem anoLetivo explícito, respeita-o prioritariamente
  const anoExplicito = Number(
    doc.anoLetivoRegistro ?? doc.anoLetivo ?? doc.ano_letivo ?? doc.anoLetivoAlvo ?? doc.ano ?? 0
  );
  if (Number.isFinite(anoExplicito) && anoExplicito >= 2020 && anoExplicito <= 2100) {
    return anoExplicito >= anoVigente;
  }

  // Se foi criado após a última Virada de Ano (mesmo no calendário civil de dezembro), pertence ao novo ano letivo
  const ultimaVirada = obterUltimaViradaEm();
  const criadoIso = String(doc.criadoEm || doc.dataCriacao || '').trim();
  if (ultimaVirada && criadoIso && criadoIso > ultimaVirada) {
    return true;
  }

  const anoDoc = extrairAnoRegistro(doc);
  if (anoDoc !== null && anoDoc < anoVigente) {
    return false;
  }
  return true;
}

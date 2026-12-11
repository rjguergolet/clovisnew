/**
 * Adaptador de Compatibilidade MongoDB Atlas para API do Firestore
 * Com motor de sincronização em tempo real (SSE + BroadcastChannel + Catch-up de Versões)
 */

export interface MongoDocRef {
  type: 'doc';
  collection: string;
  id: string;
  path: string;
}

export interface MongoCollectionRef {
  type: 'collection';
  collection: string;
  path: string;
}

export interface MongoQueryConstraint {
  type: 'where' | 'orderBy' | 'limit' | 'startAfter';
  field?: string;
  op?: string;
  value?: any;
}

export interface MongoQuery {
  type: 'query';
  collectionRef: MongoCollectionRef;
  constraints: MongoQueryConstraint[];
}

export interface MongoDocumentSnapshot<T = any> {
  id: string;
  ref: MongoDocRef;
  exists: () => boolean;
  data: () => T | undefined;
}

export interface MongoQuerySnapshot<T = any> {
  docs: MongoDocumentSnapshot<T>[];
  size: number;
  empty: boolean;
  forEach: (callback: (doc: MongoDocumentSnapshot<T>) => void) => void;
}

const CLIENT_COLLECTION_ALIAS_MAP: Record<string, string> = {
  horarios: 'clovis_horarios_cache',
  grade_horaria: 'clovis_horarios_cache',
  eventos: 'agenda_eventos',
  agenda: 'agenda_eventos',
  rotina_equipe: 'tarefas_equipe',
  tarefas: 'tarefas_equipe',
  professores: 'clovis_cadastro_professores',
  docentes: 'clovis_cadastro_professores',
  mural_recados: 'mural_recados_memoria',
  mural: 'mural_recados_memoria',
  periodos: 'clovis_periodos_aula',
  periodos_aula: 'clovis_periodos_aula',
  substituicoes: 'substituicoes_diarias',
};

export function resolveClientCollectionName(collectionName: string): string {
  return CLIENT_COLLECTION_ALIAS_MAP[collectionName] || collectionName;
}

export function getClientCollectionAliases(collectionName: string): string[] {
  const canonical = resolveClientCollectionName(collectionName);
  const aliases = new Set<string>([canonical, collectionName]);
  for (const [alias, target] of Object.entries(CLIENT_COLLECTION_ALIAS_MAP)) {
    if (target === canonical) aliases.add(alias);
  }
  return Array.from(aliases);
}

const CLIENT_TAB_ID =
  typeof window !== 'undefined'
    ? `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    : 'srv';

export function getRealtimeClientId(): string {
  return CLIENT_TAB_ID;
}

interface CollectionListenerEntry {
  target: MongoCollectionRef | MongoQuery;
  onNext: (snapshot: any) => void;
  onError?: (error: any) => void;
}

interface DocListenerEntry {
  target: MongoDocRef;
  onNext: (snapshot: any) => void;
  onError?: (error: any) => void;
}

// Ouvintes indexados pelo nome CANÔNICO da coleção para sincronização unificada entre apelidos
const listeners = new Map<string, Set<CollectionListenerEntry>>();
const docListeners = new Map<string, Set<DocListenerEntry>>();
const notifyDebounceTimers = new Map<string, any>();

// Deduplicação em voo + cache curtíssimo (4s) invalidado instantaneamente por SSE/escrita
const inFlightGetDocs = new Map<string, Promise<MongoQuerySnapshot<any>>>();
const shortGetDocsCache = new Map<string, { snap: MongoQuerySnapshot<any>; ts: number }>();
const SHORT_CACHE_TTL_MS = 4_000;

export function invalidateClientCollectionCache(collectionName: string) {
  if (!collectionName) return;
  const aliases = getClientCollectionAliases(collectionName);
  const prefixes = aliases.map((name) => `/api/db/${encodeURIComponent(name)}`);
  for (const key of Array.from(shortGetDocsCache.keys())) {
    const urlPart = key.includes('::') ? key.split('::').slice(1).join('::') : key;
    if (prefixes.some((prefix) => urlPart === prefix || urlPart.startsWith(`${prefix}?`))) {
      shortGetDocsCache.delete(key);
    }
  }
}

export function notifyCollectionChanged(
  collectionName: string,
  docId?: string,
  meta?: { remote?: boolean; action?: string; skipBroadcast?: boolean }
) {
  if (!collectionName) return;
  const canonical = resolveClientCollectionName(collectionName);
  const aliases = getClientCollectionAliases(canonical);
  invalidateClientCollectionCache(canonical);

  // Sincronização instantânea entre abas do mesmo navegador
  if (!meta?.remote && !meta?.skipBroadcast && broadcastChannel) {
    try {
      broadcastChannel.postMessage({
        type: 'db_change',
        collection: collectionName,
        canonicalCollection: canonical,
        aliases,
        docId,
        action: meta?.action || 'update',
        originClientId: CLIENT_TAB_ID,
        ts: Date.now(),
      });
    } catch {}
  }

  // Atualiza ouvintes de documento específico (ou todos os docs ouvidos na coleção em caso de lote)
  if (docId) {
    const docKey = `${canonical}/${docId}`;
    const dSet = docListeners.get(docKey);
    if (dSet && dSet.size > 0) {
      const sampleTarget = Array.from(dSet)[0].target;
      getDoc(sampleTarget, { bypassCache: true })
        .then((snap) => {
          dSet.forEach((entry) => {
            try {
              entry.onNext(snap);
            } catch (e) {
              console.warn('Erro no callback do doc onSnapshot:', e);
            }
          });
        })
        .catch(() => {});
    }
  } else {
    const prefix = `${canonical}/`;
    for (const [docKey, dSet] of docListeners.entries()) {
      if (docKey.startsWith(prefix) && dSet.size > 0) {
        const sampleTarget = Array.from(dSet)[0].target;
        getDoc(sampleTarget, { bypassCache: true })
          .then((snap) => {
            dSet.forEach((entry) => {
              try {
                entry.onNext(snap);
              } catch (e) {
                console.warn('Erro no callback do doc onSnapshot:', e);
              }
            });
          })
          .catch(() => {});
      }
    }
  }

  if (notifyDebounceTimers.has(canonical)) {
    clearTimeout(notifyDebounceTimers.get(canonical));
  }

  const timer = setTimeout(() => {
    notifyDebounceTimers.delete(canonical);
    const set = listeners.get(canonical);
    if (set && set.size > 0) {
      // Agrupa por assinatura da query para evitar múltiplos fetches idênticos
      const groups = new Map<string, { target: MongoCollectionRef | MongoQuery; entries: CollectionListenerEntry[] }>();
      set.forEach((entry) => {
        const sig = serializeTargetSignature(entry.target);
        const grp = groups.get(sig);
        if (grp) {
          grp.entries.push(entry);
        } else {
          groups.set(sig, { target: entry.target, entries: [entry] });
        }
      });

      groups.forEach(({ target, entries }) => {
        getDocs(target, { bypassCache: true })
          .then((snap) => {
            entries.forEach((entry) => {
              try {
                entry.onNext(snap);
              } catch (e) {
                console.warn('Erro no callback do onSnapshot:', e);
              }
            });
          })
          .catch((err) => {
            entries.forEach((entry) => {
              try {
                entry.onError?.(err);
              } catch {}
            });
          });
      });
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('database-collection-changed', {
          detail: {
            collection: collectionName,
            canonicalCollection: canonical,
            aliases,
            docId,
            action: meta?.action || 'update',
            remote: Boolean(meta?.remote),
            ts: Date.now(),
          },
        })
      );
    }
  }, 120);

  notifyDebounceTimers.set(canonical, timer);
}

function serializeTargetSignature(target: MongoCollectionRef | MongoQuery): string {
  if (target.type === 'collection') {
    return `col:${resolveClientCollectionName(target.collection)}`;
  }
  const cStr = (target.constraints || [])
    .map((c) => `${c.type}:${c.field || ''}:${c.op || ''}:${JSON.stringify(c.value)}`)
    .join('|');
  return `qry:${resolveClientCollectionName(target.collectionRef.collection)}:${cStr}`;
}

// ==========================================================
// MOTOR DE SINCRONIZAÇÃO EM TEMPO REAL (SSE + BROADCAST + CATCH-UP)
// ==========================================================
let realtimeInitialized = false;
let sseInstance: EventSource | null = null;
let sseReconnectTimer: any = null;
let sseReconnectDelayMs = 1500;
let lastSeenSeq = 0;
let lastKnownVersions: Record<string, number> = {};
let broadcastChannel: BroadcastChannel | null = null;
let versionSyncInFlight = false;

function reconcileServerVersions(serverSeq: number, versions: Record<string, number>, triggerInitialDiff: boolean) {
  if (!versions || typeof versions !== 'object') return;
  const changedCollections: string[] = [];

  for (const [col, ver] of Object.entries(versions)) {
    const numVer = Number(ver || 0);
    const prevVer = Number(lastKnownVersions[col] || 0);
    if (triggerInitialDiff && numVer > prevVer) {
      changedCollections.push(col);
    }
    if (numVer > prevVer) {
      lastKnownVersions[col] = numVer;
    }
  }

  if (Number.isFinite(serverSeq) && serverSeq > lastSeenSeq) {
    lastSeenSeq = serverSeq;
  }

  if (changedCollections.length > 0) {
    changedCollections.forEach((col) => {
      notifyCollectionChanged(col, undefined, { remote: true, action: 'resync', skipBroadcast: true });
    });
  }
}

async function pollServerVersionsNow() {
  if (typeof window === 'undefined' || versionSyncInFlight) return;
  versionSyncInFlight = true;
  try {
    const res = await fetch('/api/realtime/versions', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const hadBaseline = lastSeenSeq > 0 || Object.keys(lastKnownVersions).length > 0;
    reconcileServerVersions(Number(data?.seq || 0), data?.versions || {}, hadBaseline);
  } catch {
    // Silencioso em caso de queda momentânea de rede
  } finally {
    versionSyncInFlight = false;
  }
}

function connectRealtimeSSE() {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (sseInstance) {
    try {
      sseInstance.close();
    } catch {}
    sseInstance = null;
  }

  const params = new URLSearchParams({ clientId: CLIENT_TAB_ID });
  if (lastSeenSeq > 0) {
    params.set('sinceSeq', String(lastSeenSeq));
  }

  const es = new EventSource(`/api/realtime/events?${params.toString()}`);
  sseInstance = es;

  es.addEventListener('connected', (event: MessageEvent) => {
    sseReconnectDelayMs = 1500;
    try {
      const payload = JSON.parse(event.data || '{}');
      const hadBaseline = lastSeenSeq > 0 || Object.keys(lastKnownVersions).length > 0;
      reconcileServerVersions(Number(payload?.seq || 0), payload?.versions || {}, hadBaseline);
    } catch {}
  });

  es.addEventListener('db_change', (event: MessageEvent) => {
    try {
      const payload = JSON.parse(event.data || '{}');
      const seq = Number(payload?.seq || 0);
      const canonical = resolveClientCollectionName(String(payload?.canonicalCollection || payload?.collection || ''));
      if (seq > lastSeenSeq) lastSeenSeq = seq;
      if (canonical && seq > Number(lastKnownVersions[canonical] || 0)) {
        lastKnownVersions[canonical] = seq;
      }

      // Evita refetch duplicado na própria aba que originou a escrita
      if (payload?.originClientId && payload.originClientId === CLIENT_TAB_ID) {
        return;
      }
      if (canonical) {
        notifyCollectionChanged(payload.collection || canonical, payload.docId, {
          remote: true,
          action: payload.action || 'update',
          skipBroadcast: true,
        });
      }
    } catch {}
  });

  es.addEventListener('resync', (event: MessageEvent) => {
    try {
      const payload = JSON.parse(event.data || '{}');
      reconcileServerVersions(Number(payload?.seq || 0), payload?.versions || {}, true);
    } catch {}
  });

  es.onerror = () => {
    try {
      es.close();
    } catch {}
    if (sseInstance === es) {
      sseInstance = null;
    }
    if (sseReconnectTimer) clearTimeout(sseReconnectTimer);
    const delay = sseReconnectDelayMs;
    sseReconnectDelayMs = Math.min(sseReconnectDelayMs * 1.6, 12000);
    sseReconnectTimer = setTimeout(() => {
      sseReconnectTimer = null;
      connectRealtimeSSE();
    }, delay);
  };
}

export function ensureRealtimeSyncConnected() {
  if (typeof window === 'undefined' || realtimeInitialized) return;
  realtimeInitialized = true;

  // 1. Canal local instantâneo entre abas do mesmo navegador
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      broadcastChannel = new BroadcastChannel('clovis_realtime_sync');
      broadcastChannel.onmessage = (ev) => {
        const msg = ev?.data;
        if (!msg || msg.type !== 'db_change' || msg.originClientId === CLIENT_TAB_ID) return;
        const targetCol = msg.collection || msg.canonicalCollection;
        if (targetCol) {
          notifyCollectionChanged(targetCol, msg.docId, {
            remote: true,
            action: msg.action || 'update',
            skipBroadcast: true,
          });
        }
      };
    } catch {
      broadcastChannel = null;
    }
  }

  // 2. Stream SSE em tempo real vindo do servidor (para todos os usuários/dispositivos)
  connectRealtimeSSE();

  // 3. Catch-up imediato ao voltar para a aba ou recuperar internet
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      pollServerVersionsNow();
      if (!sseInstance || sseInstance.readyState === EventSource.CLOSED) {
        connectRealtimeSSE();
      }
    }
  });

  window.addEventListener('online', () => {
    pollServerVersionsNow();
    connectRealtimeSSE();
  });

  // 4. Rede de segurança periódica caso algum proxy corporativo derrube o SSE silenciosamente
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      pollServerVersionsNow();
    }
  }, 45_000);
}

if (typeof window !== 'undefined') {
  ensureRealtimeSyncConnected();
}

export function collection(_db: any, pathName: string, ...segments: string[]): MongoCollectionRef {
  const full = [pathName, ...segments].filter(Boolean).join('/');
  return {
    type: 'collection',
    collection: full,
    path: full
  };
}

export function doc(dbOrCol: any, ...segments: string[]): MongoDocRef {
  let colName = '';
  let id = '';

  if (dbOrCol && dbOrCol.type === 'collection') {
    colName = dbOrCol.collection;
    id = segments.filter(Boolean).join('/') || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  } else if (typeof dbOrCol === 'string') {
    const parts = [dbOrCol, ...segments].filter(Boolean);
    colName = parts[0] || '';
    id = parts.slice(1).join('/') || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  } else {
    colName = segments[0] || '';
    id = segments.slice(1).join('/') || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  return {
    type: 'doc',
    collection: colName,
    id,
    path: `${colName}/${id}`
  };
}

export function query(colRef: MongoCollectionRef, ...constraints: MongoQueryConstraint[]): MongoQuery {
  return {
    type: 'query',
    collectionRef: colRef,
    constraints: constraints.filter(Boolean)
  };
}

export function where(field: string, op: string, value: any): MongoQueryConstraint {
  return { type: 'where', field, op, value };
}

export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): MongoQueryConstraint {
  return { type: 'orderBy', field, value: direction };
}

export function limit(count: number): MongoQueryConstraint {
  return { type: 'limit', value: count };
}

export function startAfter(...values: any[]): MongoQueryConstraint {
  return { type: 'startAfter', value: values };
}

export async function getDocs<T = any>(
  queryOrCol: MongoCollectionRef | MongoQuery,
  options?: { bypassCache?: boolean }
): Promise<MongoQuerySnapshot<T>> {
  ensureRealtimeSyncConnected();
  let colName = '';
  const queryParams = new URLSearchParams();

  if (queryOrCol.type === 'collection') {
    colName = queryOrCol.collection;
  } else if (queryOrCol.type === 'query') {
    colName = queryOrCol.collectionRef.collection;
    for (const c of queryOrCol.constraints) {
      if (c.type === 'where' && c.field && c.op === '==' && c.value !== undefined) {
        queryParams.set(c.field, String(c.value));
      } else if (c.type === 'limit' && c.value) {
        queryParams.set('_limit', String(c.value));
      } else if (c.type === 'orderBy' && c.field) {
        queryParams.set('_sort', String(c.field));
        queryParams.set('_order', String(c.value || 'asc'));
      }
    }
  }

  const bypassCache = Boolean(options?.bypassCache);
  const queryString = queryParams.toString();
  const url = `/api/db/${encodeURIComponent(colName)}${queryString ? `?${queryString}` : ''}`;
  const authSessionKey = typeof window !== 'undefined' ? (localStorage.getItem('clovis_auth_token') || 'anon') : 'srv';
  const cacheKey = `${authSessionKey}::${url}`;

  if (!bypassCache) {
    const cachedShort = shortGetDocsCache.get(cacheKey);
    if (cachedShort && (Date.now() - cachedShort.ts < SHORT_CACHE_TTL_MS)) {
      return cachedShort.snap as MongoQuerySnapshot<T>;
    }
  } else {
    shortGetDocsCache.delete(cacheKey);
  }

  const existingPromise = inFlightGetDocs.get(cacheKey);
  if (existingPromise && !bypassCache) {
    return existingPromise as Promise<MongoQuerySnapshot<T>>;
  }

  const execFetch = (async (): Promise<MongoQuerySnapshot<T>> => {
    try {
      const res = await fetch(url, {
        headers: getBridgeReadHeaders(),
        cache: 'no-store'
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ao consultar ${colName}`);
      }
      const dataList = await res.json();
      const array = Array.isArray(dataList) ? dataList : [];

      // Persiste no cache local do navegador para resiliência instantânea (nunca deixando resumos _isResumo contaminarem alunos completos)
      try {
        if (typeof window !== 'undefined' && array.length > 0) {
          const canonicalCol = resolveClientCollectionName(colName);
          if (canonicalCol === 'alunos') {
            const atuais = Array.isArray((window as any).allStudentsData) ? (window as any).allStudentsData : [];
            const atuaisTemResumo = atuais.some((s: any) => s && s._isResumo === true);
            const novoEhCompleto = !array.some((s: any) => s && s._isResumo === true);

            if (!queryString && novoEhCompleto && (atuaisTemResumo || array.length >= 500 || array.length >= atuais.length)) {
              (window as any).allStudentsData = array;
              if ((window as any).smartCache) {
                (window as any).smartCache.set('alunos_cache', array);
              }
            } else if (novoEhCompleto) {
              const mapa = new Map<string, any>();
              atuais.forEach((s: any) => {
                if (s && !s._isResumo) {
                  mapa.set(String(s.ra || s.id), s);
                }
              });
              array.forEach((s: any) => mapa.set(String(s.ra || s.id), s));
              const merged = Array.from(mapa.values());
              if (merged.length > 0) {
                (window as any).allStudentsData = merged;
                if ((window as any).smartCache && merged.length >= 500) {
                  (window as any).smartCache.set('alunos_cache', merged);
                }
              }
            }
          } else if (canonicalCol === 'ocorrencias') {
            if (!queryString) {
              (window as any).ocorrenciasTopLevel = array;
              (window as any).ocorrenciasCache = array;
              if ((window as any).smartCache) {
                (window as any).smartCache.set('ocorrencias_cache', array);
              }
            } else {
              const mergePorId = (existente: any[]) => {
                if (!Array.isArray(existente) || existente.length === 0) return null;
                const mapa = new Map<string, any>();
                existente.forEach((item: any, idx: number) => {
                  const k = String(item?.id || item?._id || `idx_${idx}`);
                  mapa.set(k, item);
                });
                array.forEach((item: any) => {
                  const k = String(item?.id || item?._id || '');
                  if (k) mapa.set(k, item);
                });
                return Array.from(mapa.values());
              };
              const topMerged = mergePorId((window as any).ocorrenciasTopLevel);
              if (topMerged) (window as any).ocorrenciasTopLevel = topMerged;

              const cacheMerged = mergePorId((window as any).ocorrenciasCache);
              if (cacheMerged) {
                (window as any).ocorrenciasCache = cacheMerged;
                if ((window as any).smartCache) {
                  (window as any).smartCache.set('ocorrencias_cache', cacheMerged);
                }
              }
            }
          }
        }
      } catch (_) {}

      const docs: MongoDocumentSnapshot<T>[] = array.map((item: any) => {
        const docId = String(item.id || item.ra || item._id || '');
        if (item && item.cientes !== undefined && item.cientes !== null) {
          if (typeof item.cientes === 'object' && item.cientes.__arrayUnion && Array.isArray(item.cientes.elements)) {
            item.cientes = item.cientes.elements;
          } else if (!Array.isArray(item.cientes)) {
            item.cientes = [];
          }
        }
        return {
          id: docId,
          ref: doc(colName, docId),
          exists: () => true,
          data: () => ({ ...item, id: docId })
        };
      });

      const snapshot: MongoQuerySnapshot<T> = {
        docs,
        size: docs.length,
        empty: docs.length === 0,
        forEach: (cb) => docs.forEach(cb)
      };
      shortGetDocsCache.set(cacheKey, { snap: snapshot, ts: Date.now() });
      return snapshot;
    } catch (err: any) {
      console.warn(`[MongoDB Atlas] Aviso ao consultar '${colName}':`, err.message);
      let cachedArray: any[] = [];
      try {
        if (typeof window !== 'undefined') {
          const win = window as any;
          const canonicalCol = resolveClientCollectionName(colName);
          if (canonicalCol === 'alunos') {
            if (Array.isArray(win.allStudentsData) && win.allStudentsData.length > 0 && !win.allStudentsData.some((s: any) => s?._isResumo)) {
              cachedArray = win.allStudentsData;
            } else if (win.smartCache) {
              const sc = win.smartCache.get('alunos_cache', 120);
              if (Array.isArray(sc) && !sc.some((s: any) => s?._isResumo)) cachedArray = sc;
            }
            if (cachedArray.length === 0) {
              const raw = localStorage.getItem('alunos_cache') || localStorage.getItem('clovis_cache_alunos');
              if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && !parsed.some((s: any) => s?._isResumo)) cachedArray = parsed;
              }
            }
          } else if (canonicalCol === 'ocorrencias') {
            if (Array.isArray(win.ocorrenciasCache) && win.ocorrenciasCache.length > 0) {
              cachedArray = win.ocorrenciasCache;
            } else if (Array.isArray(win.ocorrenciasTopLevel) && win.ocorrenciasTopLevel.length > 0) {
              cachedArray = win.ocorrenciasTopLevel;
            } else if (win.smartCache) {
              const sc = win.smartCache.get('ocorrencias_cache', 120);
              if (Array.isArray(sc)) cachedArray = sc;
            }
            if (cachedArray.length === 0) {
              const raw = localStorage.getItem('ocorrencias_cache') || localStorage.getItem('clovis_cache_ocorrencias');
              if (raw) cachedArray = JSON.parse(raw);
            }
          } else {
            const cachedStr = localStorage.getItem(`clovis_cache_${colName}`) || localStorage.getItem(`${colName}_cache`);
            if (cachedStr) {
              const parsed = JSON.parse(cachedStr);
              if (Array.isArray(parsed)) cachedArray = parsed;
            }
          }
        }
      } catch (e) {}

      // Aplica filtros where/limit localmente no fallback em cache
      if (queryOrCol.type === 'query' && Array.isArray(cachedArray) && cachedArray.length > 0) {
        let filtered = cachedArray;
        let limitVal: number | null = null;
        for (const c of queryOrCol.constraints) {
          if (c.type === 'where' && c.field && c.op === '==' && c.value !== undefined) {
            const target = String(c.value).toLowerCase();
            filtered = filtered.filter((item: any) => String(item?.[c.field!] ?? '').toLowerCase() === target);
          } else if (c.type === 'limit' && c.value) {
            limitVal = Number(c.value) || null;
          }
        }
        if (limitVal && limitVal > 0) {
          filtered = filtered.slice(0, limitVal);
        }
        cachedArray = filtered;
      }

      const docs: MongoDocumentSnapshot<T>[] = cachedArray.map((item: any) => {
        const docId = String(item.id || item.ra || item._id || '');
        return {
          id: docId,
          ref: doc(colName, docId),
          exists: () => true,
          data: () => ({ ...item, id: docId })
        };
      });

      return {
        docs,
        size: docs.length,
        empty: docs.length === 0,
        forEach: (cb) => docs.forEach(cb)
      };
    }
  })();

  inFlightGetDocs.set(cacheKey, execFetch);
  try {
    return await execFetch;
  } finally {
    if (inFlightGetDocs.get(cacheKey) === execFetch) {
      inFlightGetDocs.delete(cacheKey);
    }
  }
}

export const getDocsFromCache = getDocs;
export const getDocsFromServer = (queryOrCol: MongoCollectionRef | MongoQuery) =>
  getDocs(queryOrCol, { bypassCache: true });

export async function getDoc<T = any>(
  docRef: MongoDocRef,
  options?: { bypassCache?: boolean }
): Promise<MongoDocumentSnapshot<T>> {
  ensureRealtimeSyncConnected();
  const { collection: colName, id } = docRef;
  const freshParam = options?.bypassCache ? '?fresh=1' : '';
  const url = `/api/db/${encodeURIComponent(colName)}/${encodeURIComponent(id)}${freshParam}`;

  try {
    const res = await fetch(url, {
      headers: getBridgeReadHeaders(),
      cache: 'no-store'
    });
    if (res.status === 404) {
      return {
        id,
        ref: docRef,
        exists: () => false,
        data: () => undefined
      };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    return {
      id: String(data.id || data.ra || id),
      ref: docRef,
      exists: () => Boolean(data),
      data: () => data
    };
  } catch (err: any) {
    console.warn(`[MongoDB Atlas] Erro ao buscar doc ${colName}/${id}:`, err.message);
    return {
      id,
      ref: docRef,
      exists: () => false,
      data: () => undefined
    };
  }
}

function getBridgeReadHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('clovis_auth_token');
  return {
    'X-Client-Id': CLIENT_TAB_ID,
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function getBridgeAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('clovis_auth_token');
  return {
    'Content-Type': 'application/json',
    'X-Client-Id': CLIENT_TAB_ID,
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function stripIdentityKeys(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  const { id: _ignoreId, _id: _ignoreUnderscoreId, ...clean } = obj;
  return clean;
}

export async function setDoc(docRef: MongoDocRef, data: any, _options?: { merge?: boolean }): Promise<void> {
  const { collection: colName, id } = docRef;
  const url = `/api/db/${encodeURIComponent(colName)}/${encodeURIComponent(id)}`;
  const cleanPayload = stripIdentityKeys(data);

  const res = await fetch(url, {
    method: 'PUT',
    headers: getBridgeAuthHeaders(),
    body: JSON.stringify({ ...cleanPayload, ...(colName === 'alunos' && !cleanPayload?.ra ? { ra: id } : {}) })
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.error || errJson.details || `Erro ao salvar documento em ${colName}/${id}`);
  }

  notifyCollectionChanged(colName, id, { action: 'set' });
}

export async function addDoc(colRef: MongoCollectionRef, data: any): Promise<MongoDocRef> {
  const colName = colRef.collection;
  const url = `/api/db/${encodeURIComponent(colName)}`;
  const cleanPayload = stripIdentityKeys(data);

  const res = await fetch(url, {
    method: 'POST',
    headers: getBridgeAuthHeaders(),
    body: JSON.stringify(cleanPayload)
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.error || errJson.details || `Erro ao adicionar documento em ${colName}`);
  }

  const result = await res.json();
  const id = result.id || `gen_${Date.now()}`;

  notifyCollectionChanged(colName, id, { action: 'add' });

  return {
    type: 'doc',
    collection: colName,
    id,
    path: `${colName}/${id}`
  };
}

export async function updateDoc(docRef: MongoDocRef, data: any): Promise<void> {
  await setDoc(docRef, data, { merge: true });
}

export async function deleteDoc(docRef: MongoDocRef): Promise<void> {
  const { collection: colName, id } = docRef;
  const url = `/api/db/${encodeURIComponent(colName)}/${encodeURIComponent(id)}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: getBridgeAuthHeaders()
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.error || errJson.details || `Erro ao deletar documento de ${colName}/${id}`);
  }
  notifyCollectionChanged(colName, id, { action: 'delete' });
}

export function writeBatch(_db?: any) {
  const operations: Array<{ type: 'set' | 'update' | 'delete'; collection: string; id: string; data?: any }> = [];

  return {
    set(docRef: MongoDocRef, data: any, _options?: any) {
      operations.push({ type: 'set', collection: docRef.collection, id: docRef.id, data: stripIdentityKeys(data) });
      return this;
    },
    update(docRef: MongoDocRef, data: any) {
      operations.push({ type: 'update', collection: docRef.collection, id: docRef.id, data: stripIdentityKeys(data) });
      return this;
    },
    delete(docRef: MongoDocRef) {
      operations.push({ type: 'delete', collection: docRef.collection, id: docRef.id });
      return this;
    },
    async commit(): Promise<void> {
      if (operations.length === 0) return;
      const res = await fetch('/api/db/batch', {
        method: 'POST',
        headers: getBridgeAuthHeaders(),
        body: JSON.stringify({ operations })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.details || `Erro ao persistir lote de operações (HTTP ${res.status})`);
      }

      const cols = new Set(operations.map(o => resolveClientCollectionName(o.collection)));
      cols.forEach(c => notifyCollectionChanged(c, undefined, { action: 'batch' }));
    }
  };
}

export function onSnapshot(
  target: MongoCollectionRef | MongoQuery | MongoDocRef,
  onNext: (snapshot: any) => void,
  onError?: (error: any) => void
): () => void {
  ensureRealtimeSyncConnected();
  let isSubscribed = true;

  if (target.type === 'doc') {
    const canonical = resolveClientCollectionName(target.collection);
    const docKey = `${canonical}/${target.id}`;
    getDoc(target)
      .then(snap => {
        if (isSubscribed) onNext(snap);
      })
      .catch(err => {
        if (isSubscribed && onError) onError(err);
      });

    if (!docListeners.has(docKey)) {
      docListeners.set(docKey, new Set());
    }
    const entry: DocListenerEntry = {
      target,
      onNext: (snap: any) => {
        if (isSubscribed) onNext(snap);
      },
      onError: (err: any) => {
        if (isSubscribed && onError) onError(err);
      }
    };
    docListeners.get(docKey)!.add(entry);

    return () => {
      isSubscribed = false;
      docListeners.get(docKey)?.delete(entry);
    };
  }

  const rawColName = target.type === 'collection' ? target.collection : target.collectionRef.collection;
  const canonicalCol = resolveClientCollectionName(rawColName);

  // Carregamento inicial imediato respeitando filtros/ordenação da query
  getDocs(target)
    .then(snap => {
      if (isSubscribed) onNext(snap);
    })
    .catch(err => {
      if (isSubscribed && onError) onError(err);
    });

  if (!listeners.has(canonicalCol)) {
    listeners.set(canonicalCol, new Set());
  }
  const entry: CollectionListenerEntry = {
    target,
    onNext: (snap: any) => {
      if (isSubscribed) onNext(snap);
    },
    onError: (err: any) => {
      if (isSubscribed && onError) onError(err);
    }
  };
  listeners.get(canonicalCol)!.add(entry);

  return () => {
    isSubscribed = false;
    listeners.get(canonicalCol)?.delete(entry);
  };
}

export async function getCountFromServer(target: MongoCollectionRef | MongoQuery): Promise<{ data: () => { count: number } }> {
  const colName = target.type === 'collection' ? target.collection : target.collectionRef.collection;
  try {
    const res = await fetch(`/api/db/${encodeURIComponent(colName)}/count`, {
      headers: getBridgeReadHeaders(),
      cache: 'no-store'
    });
    if (res.ok) {
      const json = await res.json();
      return { data: () => ({ count: json.count || 0 }) };
    }
  } catch (e) {}

  const docs = await getDocs(target);
  return { data: () => ({ count: docs.size }) };
}

export function serverTimestamp(): string {
  return new Date().toISOString();
}

export function arrayUnion(...elements: any[]): any {
  return { __arrayUnion: true, elements };
}

export function initializeFirestore(_app?: any, _settings?: any): any {
  return { type: 'mongo-database', name: 'escola_clovis' };
}

export function memoryLocalCache(): any {
  return {};
}

export function getFirestore(_app?: any): any {
  return { type: 'mongo-database', name: 'escola_clovis' };
}

export type Firestore = any;

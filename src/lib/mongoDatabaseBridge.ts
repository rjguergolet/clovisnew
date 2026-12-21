/**
 * Cliente de Acesso a Dados MongoDB Atlas (EE Clóvis de Lucca)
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
  substituicoes: 'substituicoes_diarias'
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

const listeners = new Map<string, Set<CollectionListenerEntry>>();
const docListeners = new Map<string, Set<DocListenerEntry>>();
const notifyDebounceTimers = new Map<string, any>();

const inFlightGetDocs = new Map<string, Promise<MongoQuerySnapshot<any>>>();
const shortGetDocsCache = new Map<string, { snap: MongoQuerySnapshot<any>; ts: number }>();
const inFlightGetDoc = new Map<string, Promise<MongoDocumentSnapshot<any>>>();
const shortGetDocCache = new Map<string, { snap: MongoDocumentSnapshot<any>; ts: number }>();
// TTL de 10 minutos em RAM no cliente: toda mutação local ou remota (SSE/BroadcastChannel) já invalida instantaneamente a coleção afetada
const SHORT_CACHE_TTL_MS = 10 * 60_000;
const lastKnownCollectionVersions: Record<string, number> = {};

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
  for (const key of Array.from(shortGetDocCache.keys())) {
    if (aliases.some((alias) => key.startsWith(`${alias}/`))) {
      shortGetDocCache.delete(key);
    }
  }
}

let realtimeEventSource: EventSource | null = null;
let realtimeBroadcastChannel: BroadcastChannel | null = null;
let lastRealtimeSeq = 0;

function scheduleRefreshListenersForCollection(canonicalCol: string, specificDocId?: string) {
  if (notifyDebounceTimers.has(canonicalCol)) {
    clearTimeout(notifyDebounceTimers.get(canonicalCol));
  }
  const timer = setTimeout(() => {
    notifyDebounceTimers.delete(canonicalCol);
    // Invalida uma única vez antes de disparar os listeners para que todos compartilhem a MESMA requisição em voo (inFlightGetDocs)
    invalidateClientCollectionCache(canonicalCol);

    const colListeners = listeners.get(canonicalCol);
    if (colListeners && colListeners.size > 0) {
      for (const entry of Array.from(colListeners)) {
        getDocs(entry.target)
          .then((snap) => entry.onNext(snap))
          .catch((err) => entry.onError?.(err));
      }
    }

    if (specificDocId) {
      const docKey = `${canonicalCol}/${specificDocId}`;
      const entries = docListeners.get(docKey);
      if (entries && entries.size > 0) {
        for (const entry of Array.from(entries)) {
          getDoc(entry.target)
            .then((snap) => entry.onNext(snap))
            .catch((err) => entry.onError?.(err));
        }
      }
    } else {
      for (const [docKey, entries] of Array.from(docListeners.entries())) {
        if (!docKey.startsWith(`${canonicalCol}/`)) continue;
        for (const entry of Array.from(entries)) {
          getDoc(entry.target)
            .then((snap) => entry.onNext(snap))
            .catch((err) => entry.onError?.(err));
        }
      }
    }
  }, 150);
  notifyDebounceTimers.set(canonicalCol, timer);
}

function dispatchRealtimeBrowserEvents(
  rawCollection: string,
  canonical: string,
  docId: string | undefined,
  action: string,
  isRemote: boolean,
  sourceClientId?: string
) {
  if (typeof window === 'undefined') return;
  const aliases = getClientCollectionAliases(canonical);
  const detail = {
    collection: rawCollection || canonical,
    canonicalCollection: canonical,
    aliases,
    docId,
    action: action || 'update',
    remote: isRemote,
    originClientId: sourceClientId,
    sourceClientId
  };
  window.dispatchEvent(new CustomEvent('database-collection-changed', { detail }));
  window.dispatchEvent(new CustomEvent('clovis_realtime_collection_changed', { detail }));
}

function handleIncomingRealtimeUpdate(payload: any, isRemote = true) {
  if (!payload || !payload.collection) return;
  const originId = payload.originClientId || payload.clientId;
  if (originId && originId === CLIENT_TAB_ID) return;

  if (payload.seq && Number(payload.seq) > lastRealtimeSeq) {
    lastRealtimeSeq = Number(payload.seq);
  }
  const rawCol = String(payload.collection);
  const canonical = resolveClientCollectionName(String(payload.canonicalCollection || rawCol));
  invalidateClientCollectionCache(canonical);
  scheduleRefreshListenersForCollection(canonical, payload.docId);
  dispatchRealtimeBrowserEvents(
    rawCol,
    canonical,
    payload.docId,
    payload.action || 'update',
    isRemote,
    originId
  );
}

export function ensureRealtimeSyncConnected() {
  if (typeof window === 'undefined') return;

  if (!realtimeBroadcastChannel && typeof BroadcastChannel !== 'undefined') {
    try {
      realtimeBroadcastChannel = new BroadcastChannel('clovis_realtime_db');
      realtimeBroadcastChannel.onmessage = (ev) => {
        if (ev?.data?.clientId === CLIENT_TAB_ID || ev?.data?.originClientId === CLIENT_TAB_ID) return;
        handleIncomingRealtimeUpdate(ev?.data, true);
      };
    } catch {}
  }

  if (!realtimeEventSource && typeof EventSource !== 'undefined') {
    try {
      const qs = new URLSearchParams({ clientId: CLIENT_TAB_ID });
      if (lastRealtimeSeq > 0) qs.set('sinceSeq', String(lastRealtimeSeq));
      const url = `/api/realtime/events?${qs.toString()}`;
      const es = new EventSource(url);
      realtimeEventSource = es;

      const onSseChange = (ev: any) => {
        try {
          const payload = JSON.parse(ev.data || '{}');
          handleIncomingRealtimeUpdate(payload, true);
        } catch {}
      };

      es.addEventListener('connected', (ev: any) => {
        try {
          const payload = JSON.parse(ev.data || '{}');
          if (payload.seq && Number(payload.seq) > lastRealtimeSeq) {
            lastRealtimeSeq = Number(payload.seq);
          }
          if (payload.versions && typeof payload.versions === 'object') {
            for (const [colKey, ver] of Object.entries(payload.versions)) {
              const canonical = resolveClientCollectionName(colKey);
              const vNum = Number(ver) || 0;
              if (vNum > (lastKnownCollectionVersions[canonical] || 0)) {
                lastKnownCollectionVersions[canonical] = vNum;
              }
            }
          }
          if (payload.serverless) {
            es.close();
            if (realtimeEventSource === es) realtimeEventSource = null;
          }
        } catch {}
      });

      es.addEventListener('db_change', onSseChange);
      es.addEventListener('change', onSseChange);

      es.addEventListener('resync', (ev: any) => {
        try {
          const payload = JSON.parse(ev.data || '{}');
          if (payload.seq) lastRealtimeSeq = Number(payload.seq);
          // Só recarrega coleções cuja versão no servidor REALMENTE avançou (evita tempestade de requisições ao reconectar SSE)
          if (payload.versions && typeof payload.versions === 'object') {
            for (const [colKey, ver] of Object.entries(payload.versions)) {
              const canonical = resolveClientCollectionName(colKey);
              const vNum = Number(ver) || 0;
              const prevNum = lastKnownCollectionVersions[canonical] || 0;
              if (vNum > prevNum) {
                lastKnownCollectionVersions[canonical] = vNum;
                invalidateClientCollectionCache(canonical);
                scheduleRefreshListenersForCollection(canonical);
                dispatchRealtimeBrowserEvents(colKey, canonical, undefined, 'resync', true);
              }
            }
          }
        } catch {}
      });

      es.onerror = () => {
        es.close();
        if (realtimeEventSource === es) realtimeEventSource = null;
        setTimeout(() => {
          ensureRealtimeSyncConnected();
        }, 5000);
      };
    } catch {}
  }
}

if (typeof window !== 'undefined') {
  setTimeout(() => {
    ensureRealtimeSyncConnected();
  }, 50);
  window.addEventListener('online', () => {
    ensureRealtimeSyncConnected();
  });
}

export function notifyCollectionChanged(
  collectionName: string,
  docId?: string,
  meta?: { action?: string; skipBroadcast?: boolean }
) {
  const canonical = resolveClientCollectionName(collectionName);
  invalidateClientCollectionCache(canonical);
  scheduleRefreshListenersForCollection(canonical, docId);
  dispatchRealtimeBrowserEvents(
    collectionName,
    canonical,
    docId,
    meta?.action || 'update',
    false,
    CLIENT_TAB_ID
  );

  if (!meta?.skipBroadcast && realtimeBroadcastChannel) {
    try {
      realtimeBroadcastChannel.postMessage({
        collection: collectionName,
        canonicalCollection: canonical,
        docId,
        action: meta?.action || 'update',
        clientId: CLIENT_TAB_ID,
        originClientId: CLIENT_TAB_ID
      });
    } catch {}
  }
}

export function collection(_db: any, path: string, ...pathSegments: string[]): MongoCollectionRef {
  const fullPath = [path, ...pathSegments].filter(Boolean).join('/');
  const parts = fullPath.split('/').filter(Boolean);
  return {
    type: 'collection',
    collection: parts[0] || fullPath,
    path: fullPath
  };
}

export function doc(_dbOrColRef: any, path: string, ...pathSegments: string[]): MongoDocRef {
  let fullPath = [path, ...pathSegments].filter(Boolean).join('/');
  if (_dbOrColRef && _dbOrColRef.type === 'collection') {
    fullPath = [_dbOrColRef.path, ...([path, ...pathSegments].filter(Boolean))].join('/');
  }
  const parts = fullPath.split('/').filter(Boolean);
  const colName = parts[0] || '';
  const docId = parts.slice(1).join('/') || `auto_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    type: 'doc',
    collection: colName,
    id: docId,
    path: fullPath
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

export function startAfter(docOrVal: any): MongoQueryConstraint {
  return { type: 'startAfter', value: docOrVal };
}

export function query(
  target: MongoCollectionRef | MongoQuery,
  ...constraints: MongoQueryConstraint[]
): MongoQuery {
  if (target.type === 'query') {
    return {
      type: 'query',
      collectionRef: target.collectionRef,
      constraints: [...target.constraints, ...constraints]
    };
  }
  return {
    type: 'query',
    collectionRef: target,
    constraints
  };
}

function getNestedValue(obj: any, fieldPath: string): any {
  if (!obj || !fieldPath) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, fieldPath)) return obj[fieldPath];
  return fieldPath.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

function matchesWhereConstraint(item: any, c: MongoQueryConstraint): boolean {
  if (c.type !== 'where' || !c.field) return true;
  const actual = getNestedValue(item, c.field);
  const target = c.value;
  switch (c.op) {
    case '==':
      return actual === target || (actual !== undefined && target !== undefined && String(actual) === String(target));
    case '!=':
      return actual !== target && String(actual) !== String(target);
    case 'in':
      return Array.isArray(target) && target.includes(actual);
    case 'not-in':
      return Array.isArray(target) && !target.includes(actual);
    case 'array-contains':
      return Array.isArray(actual) && actual.includes(target);
    case 'array-contains-any':
      return Array.isArray(actual) && Array.isArray(target) && target.some((v) => actual.includes(v));
    case '>':
      return actual > target;
    case '>=':
      return actual >= target;
    case '<':
      return actual < target;
    case '<=':
      return actual <= target;
    default:
      return true;
  }
}

function buildQuerySnapshot<T = any>(colName: string, items: any[]): MongoQuerySnapshot<T> {
  const docs: MongoDocumentSnapshot<T>[] = items.map((item, idx) => {
    const docId = String(item?.id || item?.ra || item?._id || `doc_${idx}`);
    const ref: MongoDocRef = {
      type: 'doc',
      collection: colName,
      id: docId,
      path: `${colName}/${docId}`
    };
    return {
      id: docId,
      ref,
      exists: () => true,
      data: () => item as T
    };
  });

  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    forEach(cb) {
      docs.forEach(cb);
    }
  };
}

export async function getDocs<T = any>(
  target: MongoCollectionRef | MongoQuery,
  options?: { bypassCache?: boolean; include?: 'lite' | 'notas' | 'full' }
): Promise<MongoQuerySnapshot<T>> {
  const colName = target.type === 'collection' ? target.collection : target.collectionRef.collection;
  const canonicalCol = resolveClientCollectionName(colName);
  if (canonicalCol === 'audit_logs' || canonicalCol === 'logs_auditoria') {
    return buildQuerySnapshot<T>(colName, []);
  }
  const constraints = target.type === 'query' ? target.constraints : [];

  const params = new URLSearchParams();
  const extraWhere: MongoQueryConstraint[] = [];
  let sortConstraint: MongoQueryConstraint | undefined;
  let limitConstraint: MongoQueryConstraint | undefined;

  for (const c of constraints) {
    if (c.type === 'where' && c.field) {
      if (c.op === '==' && (typeof c.value === 'string' || typeof c.value === 'number' || typeof c.value === 'boolean')) {
        params.set(c.field, String(c.value));
      } else {
        extraWhere.push(c);
      }
    } else if (c.type === 'orderBy' && c.field && !sortConstraint) {
      sortConstraint = c;
    } else if (c.type === 'limit' && typeof c.value === 'number') {
      limitConstraint = c;
    }
  }

  // Só repassa limit/sort para o servidor quando não há filtros locais pós-busca
  if (extraWhere.length === 0) {
    if (sortConstraint?.field) {
      params.set('_sort', sortConstraint.field);
      params.set('_order', String(sortConstraint.value || 'asc'));
    }
    if (limitConstraint?.value) {
      params.set('_limit', String(limitConstraint.value));
    }
  }
  if (options?.include) {
    params.set('_include', options.include);
  }

  const queryStr = params.toString();
  const url = `/api/db/${encodeURIComponent(colName)}${queryStr ? `?${queryStr}` : ''}`;
  const cacheKey = `${canonicalCol}::${url}`;

  const bypass = Boolean(options?.bypassCache);
  const applyLocalConstraints = (rawItems: any[]) => {
    let items = Array.isArray(rawItems) ? [...rawItems] : [];
    if (extraWhere.length > 0) {
      items = items.filter((item) => extraWhere.every((c) => matchesWhereConstraint(item, c)));
      if (sortConstraint?.field) {
        const f = sortConstraint.field;
        const desc = String(sortConstraint.value || 'asc').toLowerCase() === 'desc';
        items.sort((a, b) => {
          const va = getNestedValue(a, f);
          const vb = getNestedValue(b, f);
          if (va === vb) return 0;
          if (va === undefined || va === null) return 1;
          if (vb === undefined || vb === null) return -1;
          const cmp = String(va).localeCompare(String(vb), 'pt-BR', { numeric: true });
          return desc ? -cmp : cmp;
        });
      }
      if (limitConstraint?.value && limitConstraint.value > 0) {
        items = items.slice(0, limitConstraint.value);
      }
    }
    return buildQuerySnapshot<T>(colName, items);
  };

  if (!bypass) {
    const cached = shortGetDocsCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < SHORT_CACHE_TTL_MS) {
      if (extraWhere.length === 0) {
        return cached.snap as MongoQuerySnapshot<T>;
      }
      return applyLocalConstraints(cached.snap.docs.map((d) => d.data()));
    }
  } else {
    shortGetDocsCache.delete(cacheKey);
  }

  if (!bypass && inFlightGetDocs.has(cacheKey)) {
    const pending = await inFlightGetDocs.get(cacheKey)!;
    if (extraWhere.length === 0) return pending as MongoQuerySnapshot<T>;
    const rawItems = pending.docs.map((d) => d.data());
    return applyLocalConstraints(rawItems);
  }

  const reqPromise = (async () => {
    const res = await fetch(url, {
      headers: getBridgeReadHeaders(),
      cache: 'no-store'
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || `HTTP ${res.status} ao consultar ${colName}`);
    }
    const data = await res.json();
    const arr = Array.isArray(data) ? data : [];
    const snap = buildQuerySnapshot(colName, arr);
    shortGetDocsCache.set(cacheKey, { snap, ts: Date.now() });
    return snap;
  })();

  if (!bypass) {
    inFlightGetDocs.set(cacheKey, reqPromise);
  }

  try {
    const snap = await reqPromise;
    if (extraWhere.length > 0) {
      return applyLocalConstraints(snap.docs.map((d) => d.data()));
    }
    return snap as MongoQuerySnapshot<T>;
  } catch (err: any) {
    console.warn(`[MongoDB Atlas] Erro ao consultar coleção ${colName}:`, err?.message || err);
    return buildQuerySnapshot<T>(colName, []);
  } finally {
    inFlightGetDocs.delete(cacheKey);
  }
}

export async function getDoc<T = any>(
  docRef: MongoDocRef,
  options?: { bypassCache?: boolean }
): Promise<MongoDocumentSnapshot<T>> {
  const { collection: colName, id } = docRef;
  const canonicalCol = resolveClientCollectionName(colName);
  const docCacheKey = `${canonicalCol}/${id}`;
  const bypass = Boolean(options?.bypassCache);

  if (!bypass) {
    const cached = shortGetDocCache.get(docCacheKey);
    if (cached && Date.now() - cached.ts < SHORT_CACHE_TTL_MS) {
      return cached.snap as MongoDocumentSnapshot<T>;
    }
    if (inFlightGetDoc.has(docCacheKey)) {
      return (await inFlightGetDoc.get(docCacheKey)!) as MongoDocumentSnapshot<T>;
    }
  } else {
    shortGetDocCache.delete(docCacheKey);
  }

  const reqPromise = (async (): Promise<MongoDocumentSnapshot<any>> => {
    try {
      const res = await fetch(`/api/db/${encodeURIComponent(colName)}/${encodeURIComponent(id)}`, {
        headers: getBridgeReadHeaders(),
        cache: 'no-store'
      });
      if (res.status === 404) {
        const emptySnap: MongoDocumentSnapshot<any> = {
          id,
          ref: docRef,
          exists: () => false,
          data: () => undefined
        };
        shortGetDocCache.set(docCacheKey, { snap: emptySnap, ts: Date.now() });
        return emptySnap;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const snap: MongoDocumentSnapshot<any> = {
        id: String(data.id || data.ra || id),
        ref: docRef,
        exists: () => Boolean(data),
        data: () => data
      };
      shortGetDocCache.set(docCacheKey, { snap, ts: Date.now() });
      return snap;
    } catch (err: any) {
      console.warn(`[MongoDB Atlas] Erro ao buscar doc ${colName}/${id}:`, err.message);
      return {
        id,
        ref: docRef,
        exists: () => false,
        data: () => undefined
      };
    } finally {
      inFlightGetDoc.delete(docCacheKey);
    }
  })();

  if (!bypass) {
    inFlightGetDoc.set(docCacheKey, reqPromise);
  }
  return (await reqPromise) as MongoDocumentSnapshot<T>;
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

function assertWriteAllowedClient(): void {
  if (typeof window === 'undefined') return;
  try {
    const isReadOnly =
      typeof (window as any).isPerfilSomenteLeitura === 'function'
        ? Boolean((window as any).isPerfilSomenteLeitura())
        : String((window as any).obterRoleAtual?.() || (window as any).currentUserRole || '')
            .toUpperCase()
            .includes('SUPERVISOR');
    if (isReadOnly) {
      const msg = 'Modo Somente Leitura (Supervisor de Ensino): alterações, cadastros e exclusões não são permitidos.';
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(msg, 'warning');
      }
      throw new Error(msg);
    }
  } catch (err: any) {
    if (err?.message?.includes('Somente Leitura')) {
      throw err;
    }
  }
}

export async function setDoc(docRef: MongoDocRef, data: any, _options?: { merge?: boolean }): Promise<void> {
  assertWriteAllowedClient();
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
  assertWriteAllowedClient();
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
  assertWriteAllowedClient();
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
      assertWriteAllowedClient();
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

      const cols = new Set(operations.map((o) => resolveClientCollectionName(o.collection)));
      cols.forEach((c) => notifyCollectionChanged(c, undefined, { action: 'batch' }));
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
      .then((snap) => {
        if (isSubscribed) onNext(snap);
      })
      .catch((err) => {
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

  getDocs(target)
    .then((snap) => {
      if (isSubscribed) onNext(snap);
    })
    .catch((err) => {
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

export async function getCountFromServer(
  target: MongoCollectionRef | MongoQuery
): Promise<{ data: () => { count: number } }> {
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
  } catch {}

  const docs = await getDocs(target);
  return { data: () => ({ count: docs.size }) };
}

export function serverTimestamp(): string {
  return new Date().toISOString();
}

export function arrayUnion(...elements: any[]): any {
  return { __arrayUnion: true, elements };
}

export function initializeDatabase(_app?: any, _settings?: any): MongoDatabaseClient {
  return { type: 'mongo-database', name: 'escola_clovis' };
}

export function memoryLocalCache(): any {
  return {};
}

export function getDatabaseClient(_app?: any): MongoDatabaseClient {
  return { type: 'mongo-database', name: 'escola_clovis' };
}

export type MongoDatabaseClient = { type: 'mongo-database'; name: string };

import 'dotenv/config';
import { MongoClient, Db, ObjectId, Document, Filter, UpdateFilter } from 'mongodb';

// Configurações de Conexão com MongoDB Atlas
const DEFAULT_DB_NAME = "escola_clovis";

function getMongoUri(): string {
  return String(process.env.MONGODB_URI || '').trim();
}
const dbName = String(process.env.MONGODB_DB_NAME || DEFAULT_DB_NAME).trim() || DEFAULT_DB_NAME;

let client: MongoClient | null = null;
let dbInstance: Db | null = null;
let connectionPromise: Promise<Db> | null = null;

function resetConnectionState() {
  dbInstance = null;
  connectionPromise = null;
}

/**
 * Conecta ao MongoDB Atlas usando o driver oficial 'mongodb'
 * com pool de conexão singleton e reconexão automática resiliente
 */
export async function getDatabase(): Promise<Db> {
  if (dbInstance) {
    return dbInstance;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    try {
      const uri = getMongoUri();
      if (!uri) {
        throw new Error('[Configuração] Variável de ambiente obrigatória MONGODB_URI não definida. Configure MONGODB_URI antes de iniciar o servidor.');
      }
      if (!client) {
        const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
        client = new MongoClient(uri, {
          serverSelectionTimeoutMS: 8000,
          connectTimeoutMS: 10000,
          maxPoolSize: 20,
          minPoolSize: isServerless ? 0 : 2,
          maxIdleTimeMS: 60000,
          retryWrites: true,
          w: 'majority'
        });

        client.on('close', () => {
          resetConnectionState();
        });
        client.on('topologyClosed', () => {
          resetConnectionState();
          client = null;
        });
      }

      await client.connect();
      console.log(`[MongoDB Atlas] Conexão ativa com sucesso ao banco '${dbName}'!`);
      dbInstance = client.db(dbName);
      ensurePerformanceIndexes(dbInstance).catch(() => {});
      return dbInstance;
    } catch (err: any) {
      resetConnectionState();
      console.error('[MongoDB Atlas] Erro de conexão ao cluster Atlas:', err?.message || err);
      throw err;
    }
  })();

  return connectionPromise;
}

/**
 * Executa um ping real no cluster MongoDB Atlas com timeout e reinicia o pool em caso de falha de socket.
 */
export async function pingDatabase(timeoutMs = 3500): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const db = await getDatabase();
    await Promise.race([
      db.command({ ping: 1 }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timeout ao verificar conexão com MongoDB Atlas')), timeoutMs);
      })
    ]);
    return true;
  } catch (err) {
    resetConnectionState();
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let indexesEnsured = false;
async function ensurePerformanceIndexes(db: Db): Promise<void> {
  if (indexesEnsured) return;
  indexesEnsured = true;
  try {
    const oc = db.collection('ocorrencias');
    const alunosCol = db.collection('alunos');
    const baCol = db.collection('busca_ativa');
    const profAnotCol = db.collection('professores_anotacoes');
    const notifCol = db.collection('notificacoes_tutor');
    const freqCol = db.collection('frequencia_diaria');
    const atasCol = db.collection('atas_escolares');
    const muralCol = db.collection('mural_recados_memoria');
    const eventosCol = db.collection('agenda_eventos');
    const tarefasCol = db.collection('tarefas_equipe');
    const conselhosCol = db.collection('conselhos_bimestre');
    const guiasCol = db.collection('guias_aprendizagem');

    await Promise.allSettled([
      oc.createIndex({ encerradoNaVirada: 1, criadoEm: -1 }, { background: true }),
      oc.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      oc.createIndex({ ra: 1 }, { background: true }),
      oc.createIndex({ criadoEm: -1 }, { background: true }),
      oc.createIndex({ data: -1 }, { background: true }),
      oc.createIndex({ notificarDirecao: 1, notificacaoAtendida: 1 }, { background: true }),
      oc.createIndex({ notificarGestao: 1, notificacaoAtendida: 1 }, { background: true }),
      oc.createIndex({ notificar_direcao: 1, notificacaoAtendida: 1 }, { background: true }),
      alunosCol.createIndex({ ra: 1 }, { background: true }),
      alunosCol.createIndex({ id: 1 }, { background: true }),
      alunosCol.createIndex({ turma: 1 }, { background: true }),
      baCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      baCol.createIndex({ ra: 1 }, { background: true }),
      profAnotCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      profAnotCol.createIndex({ criadoEm: -1 }, { background: true }),
      notifCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      notifCol.createIndex({ ra: 1 }, { background: true }),
      freqCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      atasCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      muralCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      eventosCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      tarefasCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      conselhosCol.createIndex({ anoLetivo: 1 }, { background: true }),
      conselhosCol.createIndex({ 'metadata.anoLetivo': 1, 'metadata.bimestreKey': 1 }, { background: true }),
      conselhosCol.createIndex({ 'metadata.bimestreKey': 1 }, { background: true }),
      conselhosCol.createIndex({ chaveTurmaBimestre: 1 }, { background: true }),
      conselhosCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      guiasCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      guiasCol.createIndex({ anoLetivo: 1 }, { background: true }),
      db.collection('config_escola').createIndex({ id: 1 }, { background: true }),
      db.collection('config_escola').createIndex({ docId: 1 }, { background: true }),
      db.collection('configuracoes').createIndex({ id: 1 }, { background: true }),
      db.collection('clovis_cadastro_professores').createIndex({ id: 1 }, { background: true }),
      db.collection('clovis_horarios_cache').createIndex({ id: 1 }, { background: true }),
      db.collection('clovis_horarios_cache').createIndex({ turma: 1 }, { background: true }),
      db.collection('clovis_horarios_cache').createIndex({ professor: 1 }, { background: true }),
      db.collection('equipamentos').createIndex({ categoria: 1, statusEquipamento: 1 }, { background: true }),
      db.collection('equipamentos').createIndex({ numeroSerie: 1 }, { background: true }),
      db.collection('equipamentos').createIndex({ usoPermanente: 1 }, { background: true }),
      db.collection('equipamentos_kits').createIndex({ status: 1, nome: 1 }, { background: true }),
      db.collection('equipamentos_emprestimos').createIndex({ status: 1, dataRetirada: 1, dataDevolucao: 1 }, { background: true }),
      db.collection('equipamentos_emprestimos').createIndex({ equipamentoId: 1, status: 1 }, { background: true }),
      db.collection('equipamentos_emprestimos').createIndex({ recorrenciaId: 1 }, { background: true }),
      db.collection('equipamentos_emprestimos').createIndex({ dataDevolucaoReal: -1 }, { background: true })
    ]);
  } catch (_) {}
}

/**
 * Resolve apelidos e nomes legados para as coleções reais criadas no MongoDB Atlas
 */
const COLLECTION_ALIAS_MAP: Record<string, string> = {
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

export function resolveCollectionName(collectionName: string): string {
  return COLLECTION_ALIAS_MAP[collectionName] || collectionName;
}

/**
 * Retorna todos os nomes (canônico + apelidos legados) associados a uma coleção
 */
export function getCollectionAliases(collectionName: string): string[] {
  const canonical = resolveCollectionName(collectionName);
  const aliases = new Set<string>([canonical, collectionName]);
  for (const [alias, target] of Object.entries(COLLECTION_ALIAS_MAP)) {
    if (target === canonical) {
      aliases.add(alias);
    }
  }
  return Array.from(aliases);
}

export interface DbChangeEvent {
  collection: string;
  canonicalCollection: string;
  aliases: string[];
  docId?: string;
  action: 'set' | 'add' | 'update' | 'delete' | 'batch' | 'invalidate';
}

type DbChangeListener = (event: DbChangeEvent) => void;
const dbChangeListeners = new Set<DbChangeListener>();

export function registerDbChangeListener(listener: DbChangeListener): () => void {
  dbChangeListeners.add(listener);
  return () => {
    dbChangeListeners.delete(listener);
  };
}

function emitDbChange(
  collectionName: string,
  action: DbChangeEvent['action'],
  docId?: string
) {
  const canonicalCollection = resolveCollectionName(collectionName);
  const event: DbChangeEvent = {
    collection: collectionName,
    canonicalCollection,
    aliases: getCollectionAliases(canonicalCollection),
    docId,
    action,
  };
  dbChangeListeners.forEach((listener) => {
    try {
      listener(event);
    } catch (err) {
      console.warn('[MongoDB ChangeListener] Erro ao notificar ouvinte:', err);
    }
  });
}

/**
 * Converte documento MongoDB BSON em um objeto JavaScript limpo
 */
export function formatMongoDoc<T = Record<string, any>>(doc: Document | null): T | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  const idStr = _id ? (typeof _id === 'object' && 'toHexString' in _id ? _id.toHexString() : String(_id)) : '';
  const resolvedId = (rest.id && String(rest.id).trim() !== '' && rest.id !== 'undefined')
    ? String(rest.id)
    : (idStr || (rest.ra ? String(rest.ra) : ''));

  delete (rest as any)._id;

  // Garante que o campo cientes (Mural de Recados) seja sempre um array legítimo
  if (rest.cientes !== undefined && rest.cientes !== null) {
    if (typeof rest.cientes === 'object' && (rest.cientes as any).__arrayUnion && Array.isArray((rest.cientes as any).elements)) {
      rest.cientes = (rest.cientes as any).elements;
    } else if (!Array.isArray(rest.cientes)) {
      rest.cientes = [];
    }
  }

  return {
    ...rest,
    ...(rest.ra ? { ra: String(rest.ra) } : {}),
    id: resolvedId
  } as T;
}

/**
 * Cria uma consulta flexível e segura para localizar documentos
 * por id, ra ou _id (suporta ObjectId e string)
 */
export function buildDocumentQuery(id: string | number): Filter<Document> {
  if (!id && id !== 0) {
    return { id: '__invalid_null_id__' };
  }

  const strId = String(id).trim();
  const conditions: Filter<Document>[] = [
    { id: strId },
    { ra: strId },
    { _id: strId as any }
  ];

  // Se for numérico, inclui busca por número para compatibilidade com importações legadas
  if (!isNaN(Number(strId)) && strId !== '') {
    conditions.push({ ra: Number(strId) as any });
    conditions.push({ id: Number(strId) as any });
  }

  // Se tiver formato exato de ObjectId (24 caracteres hexadecimais válidos)
  if (ObjectId.isValid(strId) && strId.length === 24) {
    try {
      conditions.push({ _id: new ObjectId(strId) });
    } catch (_) {}
  }

  return { $or: conditions };
}

/**
 * Sanitiza e prepara o payload para operações de atualização no MongoDB
 * Previne erros de mutabilidade no campo imutável '_id' e suporta arrayUnion
 * Remove id e _id de elementos de arrays (ex: ocorrências) para cumprir regras de integração
 */
export function parseDataForMongo(data: Record<string, any>): UpdateFilter<Document> {
  const setFields: Record<string, any> = {};
  const pushFields: Record<string, any> = {};
  const addToSetFields: Record<string, any> = {};

  for (const [key, val] of Object.entries(data || {})) {
    // Nunca incluir campos de identificação em $set
    if (key === '_id' || key === 'id') {
      continue;
    }

    if (val && typeof val === 'object' && val.__arrayUnion === true && Array.isArray(val.elements)) {
      // Sanitizar elementos de array (como ocorrências): nunca incluir id ou _id
      const sanitizedElements = val.elements.map((el: any) => {
        if (el && typeof el === 'object') {
          const { id: _ignoreId, _id: _ignoreUnderscoreId, ...cleanEl } = el;
          return cleanEl;
        }
        return el;
      });
      addToSetFields[key] = { $each: sanitizedElements };
    } else {
      setFields[key] = val;
    }
  }

  setFields.atualizadoEm = new Date().toISOString();

  const updateObj: any = { $set: setFields };

  if (Object.keys(addToSetFields).length > 0) {
    updateObj.$addToSet = addToSetFields;
  }
  if (Object.keys(pushFields).length > 0) {
    updateObj.$push = pushFields;
  }

  return updateObj;
}

// ==========================================================
// CAMADA DE CACHE EM MEMÓRIA DE ALTA PERFORMANCE (RAM CACHE)
// ==========================================================
interface CacheEntry {
  docs: any[];
  timestamp: number;
}

const DISABLED_AUDIT_COLLECTIONS = new Set(['audit_logs', 'logs_auditoria']);
const ALUNOS_NOTAS_CACHE_KEY = 'alunos__notas';

// Coleções operacionais sujeitas à Virada de Ano Letivo: consultas gerais retornam apenas o ano vigente
// (encerradoNaVirada !== true), eliminando varreduras pesadas de anos encerrados e impedindo contagens antigas.
// Consultas individuais por RA em 'ocorrencias' / 'busca_ativa' ou com includeHistorico=true continuam retornando o dossiê completo.
export const OPERATIONAL_VIRADA_COLLECTIONS = new Set([
  'ocorrencias',
  'busca_ativa',
  'professores_anotacoes',
  'frequencia_diaria',
  'notificacoes_tutor',
  'auditoria_frequencia',
  'substituicoes_diarias',
  'substituicoes_pei',
  'atas_escolares',
  'historico_atrasos',
  'fechamento_notas',
  'mural_recados_memoria',
  'agenda_eventos',
  'tarefas_equipe',
  'guias_aprendizagem'
]);

const ACTIVE_VIRADA_FILTER: Filter<Document> = {
  encerradoNaVirada: { $ne: true },
  arquivadoVirada: { $ne: true }
};

// Projeção enxuta de alunos (~1.1 MB em vez de 15+ MB — exclui ocorrências embutidas, fechamento_notas, boletim, fotos e históricos pesados de anos anteriores; dossiê individual via getDoc continua 100% completo)
const ALUNOS_LITE_PROJECTION: Record<string, 0> = {
  ocorrencias: 0,
  fechamento_notas: 0,
  fechamentos: 0,
  notas: 0,
  boletim: 0,
  foto: 0,
  historico_ocorrencias: 0,
  registros: 0,
  acoes: 0,
  conselhos_finais_historico: 0,
  historico_frequencia_diaria: 0,
  historico_frequencia_anos: 0
};

// Projeção intermediária de alunos com notas (inclui fechamento_notas para BI/Conselho, exclui ocorrências duplicadas, fotos e históricos diários pesados)
const ALUNOS_NOTAS_PROJECTION: Record<string, 0> = {
  ocorrencias: 0,
  foto: 0,
  historico_ocorrencias: 0,
  registros: 0,
  acoes: 0,
  historico_frequencia_diaria: 0,
  historico_frequencia_anos: 0
};

const ALUNOS_LITE_OMIT_KEYS = new Set(Object.keys(ALUNOS_LITE_PROJECTION));
const ALUNOS_NOTAS_OMIT_KEYS = new Set(Object.keys(ALUNOS_NOTAS_PROJECTION));

const collectionCache = new Map<string, CacheEntry>();
const pendingFetches = new Map<string, Promise<any[]>>();
const singleAlunoFullCache = new Map<string, { doc: Record<string, any>; timestamp: number }>();
const singleConfigDocCache = new Map<string, { doc: Record<string, any> | null; timestamp: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos de TTL (com write-through imediato em toda escrita)
const SINGLE_ALUNO_TTL_MS = 5 * 60 * 1000;
const SINGLE_CONFIG_TTL_MS = 30 * 60 * 1000;

function stripProjectedFields(doc: Record<string, any>, omitKeys: Set<string>, markLite: boolean): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc || {})) {
    if (omitKeys.has(k)) continue;
    out[k] = v;
  }
  if (markLite) {
    out._isLite = true;
  }
  return out;
}

function stripDataForProjectedCache(data: Record<string, any>, omitKeys: Set<string>): Record<string, any> {
  const filtered: Record<string, any> = {};
  for (const [k, v] of Object.entries(data || {})) {
    const rootKey = k.includes('.') ? k.split('.')[0] : k;
    if (omitKeys.has(rootKey)) continue;
    filtered[k] = v;
  }
  return filtered;
}

/**
 * Busca coleções volumosas (alunos / ocorrencias) via _id projection + chunks paralelos
 * para eliminar o gargalo de latência serial de cursor sobre WAN no MongoDB Atlas
 */
async function fetchLargeCollectionChunked(
  realName: string,
  chunkSize: number,
  maxConcurrency = 6,
  projection?: Record<string, 0 | 1>,
  markLite = false,
  baseFilter: Filter<Document> = {}
): Promise<any[]> {
  const db = await getDatabase();
  const idDocs = await db.collection(realName).find(baseFilter, { projection: { _id: 1 }, batchSize: 5000 }).toArray();
  if (!idDocs || idDocs.length === 0) return [];

  const findOpts: Record<string, any> = { batchSize: chunkSize };
  if (projection) findOpts.projection = projection;

  const formatItem = (doc: any) => {
    const formatted = formatMongoDoc(doc);
    if (!formatted) return null;
    if (markLite) (formatted as any)._isLite = true;
    return formatted;
  };

  if (idDocs.length <= chunkSize) {
    const rawDocs = await db.collection(realName).find(baseFilter, findOpts).toArray();
    return rawDocs.map(formatItem).filter(Boolean);
  }

  const chunks: any[][] = [];
  for (let i = 0; i < idDocs.length; i += chunkSize) {
    chunks.push(idDocs.slice(i, i + chunkSize).map(d => d._id));
  }

  const results: any[][] = new Array(chunks.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(maxConcurrency, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const idx = cursor++;
      const cIds = chunks[idx];
      results[idx] = await db.collection(realName).find({ _id: { $in: cIds } }, findOpts).toArray();
    }
  });

  await Promise.all(workers);
  return results.flat().map(formatItem).filter(Boolean);
}

/**
 * Verifica se uma coleção já está aquecida em RAM
 */
export function isCollectionCached(collectionName: string): boolean {
  const realName = collectionName === ALUNOS_NOTAS_CACHE_KEY ? ALUNOS_NOTAS_CACHE_KEY : resolveCollectionName(collectionName);
  const entry = collectionCache.get(realName);
  return Boolean(entry && Array.isArray(entry.docs) && (entry.timestamp > 0));
}

/**
 * Carrega uma coleção do banco com estratégia otimizada de batchSize/chunks e projeção
 */
async function fetchCollectionFromDb(cacheKey: string): Promise<any[]> {
  if (DISABLED_AUDIT_COLLECTIONS.has(cacheKey)) {
    return [];
  }
  if (cacheKey === 'alunos') {
    return fetchLargeCollectionChunked('alunos', 120, 7, ALUNOS_LITE_PROJECTION, true);
  }
  if (cacheKey === ALUNOS_NOTAS_CACHE_KEY) {
    return fetchLargeCollectionChunked('alunos', 120, 6, ALUNOS_NOTAS_PROJECTION, true);
  }
  if (cacheKey === 'ocorrencias') {
    return fetchLargeCollectionChunked('ocorrencias', 500, 6, undefined, false, ACTIVE_VIRADA_FILTER);
  }
  if (cacheKey === 'clovis_horarios_cache') {
    return fetchLargeCollectionChunked('clovis_horarios_cache', 220, 6);
  }
  if (cacheKey === 'conselhos_bimestre') {
    return fetchLargeCollectionChunked('conselhos_bimestre', 10, 5);
  }
  const db = await getDatabase();
  const baseFilter = OPERATIONAL_VIRADA_COLLECTIONS.has(cacheKey) ? ACTIVE_VIRADA_FILTER : {};
  const rawDocs = await db.collection(cacheKey).find(baseFilter, { batchSize: 5000 }).toArray();
  return rawDocs.map(doc => formatMongoDoc(doc)!).filter(Boolean);
}

function triggerBackgroundRefresh(cacheKey: string): Promise<any[]> {
  if (pendingFetches.has(cacheKey)) {
    return pendingFetches.get(cacheKey)!;
  }
  const fetchPromise = (async () => {
    try {
      const freshDocs = await fetchCollectionFromDb(cacheKey);
      collectionCache.set(cacheKey, { docs: freshDocs, timestamp: Date.now() });
      return freshDocs;
    } catch (err: any) {
      console.error(`[MongoDB Cache] Erro ao carregar ${cacheKey}:`, err?.message || err);
      if (collectionCache.has(cacheKey)) {
        return collectionCache.get(cacheKey)!.docs;
      }
      throw err;
    } finally {
      pendingFetches.delete(cacheKey);
    }
  })();
  pendingFetches.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * Aplica atribuição profunda para chaves em notação de ponto (ex: "fechamento_notas.3B")
 * mantendo imutabilidade dos níveis intermediários no cache em RAM.
 */
function setNestedCacheValue(target: Record<string, any>, dottedKey: string, value: any) {
  if (!dottedKey.includes('.')) {
    target[dottedKey] = value;
    return;
  }
  const parts = dottedKey.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let cursor: Record<string, any> = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') return;
    const current = cursor[part];
    cursor[part] =
      current && typeof current === 'object' && !Array.isArray(current)
        ? { ...current }
        : {};
    cursor = cursor[part];
  }
  const last = parts[parts.length - 1];
  if (last === '__proto__' || last === 'constructor' || last === 'prototype') return;
  cursor[last] = value;
}

function getNestedCacheValue(source: Record<string, any>, dottedKey: string): any {
  if (!dottedKey.includes('.')) return source?.[dottedKey];
  const parts = dottedKey.split('.').filter(Boolean);
  let cursor: any = source;
  for (const part of parts) {
    if (!cursor || typeof cursor !== 'object') return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

/**
 * Aplica atualização write-through em um cacheKey específico
 */
function applyWriteThroughToCacheKey(
  cacheKey: string,
  realName: string,
  id: string,
  data: Record<string, any>,
  isMerge: boolean,
  omitKeys?: Set<string>,
  markLite = false
) {
  const entry = collectionCache.get(cacheKey);
  if (!entry || !Array.isArray(entry.docs)) return;

  const cleanId = String(id).trim();
  const idx = entry.docs.findIndex((d: any) =>
    String(d.id || '') === cleanId ||
    String(d.ra || '') === cleanId ||
    String(d.docId || '') === cleanId ||
    String(d.chaveTurmaBimestre || '') === cleanId
  );

  const existingDoc = idx >= 0 ? entry.docs[idx] : {};
  const nextDoc: Record<string, any> = isMerge ? { ...existingDoc } : {};
  const filteredData = omitKeys ? stripDataForProjectedCache(data, omitKeys) : (data || {});

  for (const [k, v] of Object.entries(filteredData)) {
    if (k === '_id') continue;
    if (v && typeof v === 'object' && v.__arrayUnion === true && Array.isArray(v.elements)) {
      const prevVal = getNestedCacheValue(existingDoc, k);
      const existingArr = Array.isArray(prevVal) ? [...prevVal] : [];
      v.elements.forEach((newEl: any) => {
        const cleanEl =
          newEl && typeof newEl === 'object'
            ? (() => {
                const { id: _ignId, _id: _ignUnder, ...rest } = newEl;
                return rest;
              })()
            : newEl;
        const jsonStr = JSON.stringify(cleanEl);
        if (!existingArr.some((ex: any) => JSON.stringify(ex) === jsonStr)) {
          existingArr.push(cleanEl);
        }
      });
      setNestedCacheValue(nextDoc, k, existingArr);
    } else {
      setNestedCacheValue(nextDoc, k, v);
    }
  }

  nextDoc.id = (isMerge && existingDoc.id) ? existingDoc.id : cleanId;
  nextDoc.docId = (isMerge && existingDoc.docId) ? existingDoc.docId : nextDoc.id;
  if (realName === 'alunos' && !nextDoc.ra) {
    nextDoc.ra = cleanId;
  }
  if (markLite) {
    nextDoc._isLite = true;
  }
  nextDoc.atualizadoEm = nextDoc.atualizadoEm || new Date().toISOString();

  if (idx >= 0) {
    entry.docs[idx] = nextDoc;
  } else {
    entry.docs.push(nextDoc);
  }
  entry.timestamp = Date.now();
}

/**
 * Atualiza o item de cache local após operações de escrita (Write-Through)
 */
function updateCacheItem(realName: string, id: string, data: Record<string, any>, isMerge: boolean) {
  const cleanId = String(id).trim();
  if (realName === 'alunos') {
    applyWriteThroughToCacheKey('alunos', 'alunos', cleanId, data, isMerge, ALUNOS_LITE_OMIT_KEYS, true);
    applyWriteThroughToCacheKey(ALUNOS_NOTAS_CACHE_KEY, 'alunos', cleanId, data, isMerge, ALUNOS_NOTAS_OMIT_KEYS, true);
    // Invalida/atualiza cache de dossiê individual para garantir consistência imediata
    singleAlunoFullCache.delete(cleanId);
    if (data?.ra) singleAlunoFullCache.delete(String(data.ra).trim());
    return;
  }
  if (realName === 'config_escola') {
    const prevCfg = singleConfigDocCache.get(cleanId)?.doc || null;
    if (isMerge && prevCfg) {
      singleConfigDocCache.set(cleanId, {
        doc: { ...prevCfg, ...data, id: cleanId, atualizadoEm: new Date().toISOString() },
        timestamp: Date.now()
      });
    } else if (!isMerge) {
      singleConfigDocCache.set(cleanId, {
        doc: { ...data, id: cleanId, atualizadoEm: new Date().toISOString() },
        timestamp: Date.now()
      });
    } else {
      singleConfigDocCache.delete(cleanId);
    }
  }
  applyWriteThroughToCacheKey(realName, realName, cleanId, data, isMerge);
}

/**
 * Remove o item do cache local após deleteDoc
 */
function removeCacheItem(realName: string, id: string) {
  const cleanId = String(id).trim();
  const keysToClean = realName === 'alunos' ? ['alunos', ALUNOS_NOTAS_CACHE_KEY] : [realName];
  if (realName === 'alunos') {
    singleAlunoFullCache.delete(cleanId);
  }
  if (realName === 'config_escola') {
    singleConfigDocCache.delete(cleanId);
  }
  for (const cacheKey of keysToClean) {
    const entry = collectionCache.get(cacheKey);
    if (!entry || !Array.isArray(entry.docs)) continue;
    entry.docs = entry.docs.filter((d: any) =>
      String(d.id || '') !== cleanId &&
      String(d.ra || '') !== cleanId &&
      String(d.docId || '') !== cleanId &&
      String(d.chaveTurmaBimestre || '') !== cleanId
    );
  }
}

/**
 * Atualiza um documento específico no cache em RAM (Write-Through) sem invalidar toda a coleção
 */
export function patchCollectionCacheItem(
  collectionName: string,
  id: string,
  data: Record<string, any>,
  isMerge = true
) {
  const realName = resolveCollectionName(collectionName);
  updateCacheItem(realName, id, data, isMerge);
}

/**
 * Remove um documento específico do cache em RAM sem invalidar toda a coleção
 */
export function removeCollectionCacheItem(collectionName: string, id: string) {
  const realName = resolveCollectionName(collectionName);
  removeCacheItem(realName, id);
}

/**
 * Invalida o cache de uma coleção sem causar "apagão" (Stale-While-Revalidate):
 * mantém os dados em RAM servindo imediatamente enquanto renova em segundo plano.
 */
export function invalidateCollectionCache(collectionName: string, hard = false) {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return;

  const keysToRefresh = realName === 'alunos' ? ['alunos', ALUNOS_NOTAS_CACHE_KEY] : [realName];
  if (realName === 'alunos') {
    singleAlunoFullCache.clear();
  }
  if (realName === 'config_escola') {
    singleConfigDocCache.clear();
  }

  for (const cacheKey of keysToRefresh) {
    const existing = collectionCache.get(cacheKey);
    if (hard || !existing) {
      collectionCache.delete(cacheKey);
      pendingFetches.delete(cacheKey);
    } else {
      // Marca como expirado e dispara renovação silenciosa em segundo plano (0ms de bloqueio para o usuário)
      existing.timestamp = 0;
      triggerBackgroundRefresh(cacheKey).catch(() => {});
    }
  }
}

/**
 * Pré-carrega coleções críticas em paralelo no boot do servidor para resposta imediata na Tela Inicial.
 * IMPORTANTE: conselhos_bimestre (7+ MB de mapões históricos) NUNCA é pré-carregado no boot para não saturar o Atlas.
 */
export async function prewarmCache(): Promise<void> {
  const fastCollections = [
    'usuarios',
    'agenda_eventos',
    'mural_recados_memoria',
    'tarefas_equipe',
    'substituicoes_diarias',
    'frequencia_diaria',
    'notificacoes_tutor',
    'ocorrencias',
    'busca_ativa',
    'configuracoes',
    'clovis_cadastro_professores',
    'clovis_periodos_aula'
  ];

  const hotConfigDocs = [
    'ano_letivo_vigente',
    'calendario_bimestres_2027',
    'cadastros_base',
    'cadastro_professores',
    'periodos_aula',
    'regras_tutoria_pei',
    'indisponibilidade_professores',
    'grade_horarios_2027',
    'grade_horarios_custom'
  ];

  const t0 = Date.now();
  console.log('[MongoDB Prewarm] Pré-aquecendo coleções essenciais + alunos (lite) em paralelo...');

  await Promise.allSettled([
    ...fastCollections.map(async (col) => {
      try {
        const docs = await getDocs(col);
        console.log(`[MongoDB Prewarm] '${col}': ${docs.length} registros em RAM.`);
      } catch (err: any) {
        console.warn(`[MongoDB Prewarm] Aviso ao carregar '${col}':`, err?.message || err);
      }
    }),
    (async () => {
      try {
        const db = await getDatabase();
        const cfgDocs = await db
          .collection('config_escola')
          .find({ $or: [{ id: { $in: hotConfigDocs } }, { docId: { $in: hotConfigDocs } }] })
          .toArray();
        const nowTs = Date.now();
        const foundIds = new Set<string>();
        for (const raw of cfgDocs) {
          const fmt = formatMongoDoc<Record<string, any>>(raw);
          if (fmt && fmt.id) {
            singleConfigDocCache.set(String(fmt.id).trim(), { doc: fmt, timestamp: nowTs });
            foundIds.add(String(fmt.id).trim());
          }
        }
        for (const k of hotConfigDocs) {
          if (!foundIds.has(k)) {
            singleConfigDocCache.set(k, { doc: null, timestamp: nowTs });
          }
        }
        console.log(`[MongoDB Prewarm] 'config_escola' (hot docs): ${foundIds.size} em RAM.`);
      } catch (err: any) {
        console.warn('[MongoDB Prewarm] Aviso ao carregar hot docs de config_escola:', err?.message || err);
      }
    })(),
    (async () => {
      try {
        const docs = await getDocs('alunos');
        console.log(`[MongoDB Prewarm] 'alunos (lite)': ${docs.length} registros em RAM.`);
      } catch (err: any) {
        console.warn(`[MongoDB Prewarm] Aviso ao carregar 'alunos (lite)':`, err?.message || err);
      }
    })()
  ]);

  console.log(`[MongoDB Prewarm] Fase 1 concluída em ${Date.now() - t0}ms. Aquecendo coleções secundárias em segundo plano...`);

  // Fase 2 em segundo plano sem travar o boot inicial (horários, BI/notas, módulos leves e rascunho de horários)
  const phase2Cols = [
    'clovis_horarios_cache',
    'professores_anotacoes',
    'guias_aprendizagem',
    'atas_escolares',
    'aee_pei',
    'aee_paee',
    'aee_acolhimento',
    'aee_relatorio_bimestral',
    'aee_estudo_caso',
    'substituicoes_pei',
    'boletins_frequencia',
    'modelos_documentos'
  ];
  Promise.allSettled([
    ...phase2Cols.map((col) =>
      getDocs(col)
        .then((docs) => {
          console.log(`[MongoDB Prewarm] '${col}': ${docs.length} registros em RAM.`);
        })
        .catch((err: any) => {
          console.warn(`[MongoDB Prewarm] Aviso ao carregar '${col}':`, err?.message || err);
        })
    ),
    getDocs('alunos', {}, { include: 'notas' })
      .then((docs) => {
        console.log(`[MongoDB Prewarm] 'alunos (notas)': ${docs.length} registros em RAM.`);
      })
      .catch(() => {}),
    getDoc('config_escola', 'direcao_gerador_horario_draft').catch(() => null)
  ]).catch(() => {});
}

/**
 * Busca documentos de uma coleção com suporte a cache em memória de alta velocidade
 */
export async function getDocs<T = Record<string, any>>(
  collectionName: string, 
  filter: Record<string, any> = {},
  options: { sort?: Record<string, any>; limit?: number; include?: 'lite' | 'notas' | 'full'; includeHistorico?: boolean } = {}
): Promise<T[]> {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) {
    return [];
  }

  // Consulta integral de alunos (uso exclusivo para backup completo)
  if (realName === 'alunos' && options.include === 'full') {
    const fullDocs = await fetchLargeCollectionChunked('alunos', 150, 5);
    return fullDocs as T[];
  }

  // Consulta individual de histórico do aluno por RA em ocorrencias / busca_ativa (preserva 100% do histórico de 2026 no Dossiê)
  const rawRaFilter = filter?.ra ?? filter?.alunoRa ?? filter?.raAluno;
  const hasScalarRaFilter =
    (typeof rawRaFilter === 'string' || typeof rawRaFilter === 'number') &&
    String(rawRaFilter).trim().length > 0;
  if (
    (realName === 'ocorrencias' || realName === 'busca_ativa') &&
    hasScalarRaFilter
  ) {
    const raStr = String(rawRaFilter).trim();
    const raDigits = raStr.replace(/\D/g, '');
    const raCandidates: any[] = [raStr];
    if (raDigits && raDigits !== raStr) raCandidates.push(raDigits);
    if (raDigits && !isNaN(Number(raDigits))) raCandidates.push(Number(raDigits));
    const raQuery: Filter<Document> = {
      $or: [
        { ra: { $in: raCandidates } },
        { alunoRa: { $in: raCandidates } },
        { raAluno: { $in: raCandidates } }
      ]
    };
    const db = await getDatabase();
    let cursor = db.collection(realName).find(raQuery);
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.limit && options.limit > 0) cursor = cursor.limit(options.limit);
    const rawDocs = await cursor.toArray();
    return rawDocs.map(doc => formatMongoDoc<T>(doc)!).filter(Boolean) as T[];
  }

  // Consulta explicitamente com histórico (ou backup full) em coleções operacionais
  if (OPERATIONAL_VIRADA_COLLECTIONS.has(realName) && (options.includeHistorico === true || options.include === 'full')) {
    const db = await getDatabase();
    const safeFilter: Filter<Document> = {};
    for (const [k, v] of Object.entries(filter || {})) {
      if (k.startsWith('$') || k.startsWith('_')) continue;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        safeFilter[k] = v;
      }
    }
    let cursor = db.collection(realName).find(safeFilter);
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.limit && options.limit > 0) cursor = cursor.limit(options.limit);
    const rawDocs = await cursor.toArray();
    return rawDocs.map(doc => formatMongoDoc<T>(doc)!).filter(Boolean) as T[];
  }

  const cacheKey =
    realName === 'alunos' && options.include === 'notas'
      ? ALUNOS_NOTAS_CACHE_KEY
      : realName;

  const now = Date.now();
  const filterKeys = Object.keys(filter).filter(k => filter[k] !== undefined && filter[k] !== null && filter[k] !== '');
  const hasFilter = filterKeys.length > 0;

  let cachedEntry = collectionCache.get(cacheKey);

  // Se o cache não existe ou expirou
  if (!cachedEntry || (now - cachedEntry.timestamp > CACHE_TTL_MS)) {
    const fetchPromise = triggerBackgroundRefresh(cacheKey);

    if (cachedEntry) {
      // Stale-while-revalidate: usa os dados atuais em RAM sem bloquear a requisição
    } else {
      // Espera a carga inicial
      await fetchPromise;
      cachedEntry = collectionCache.get(cacheKey);
    }
  }

  // Se a busca for de alunos com parâmetro de texto de busca (q, search, termo)
  if (realName === 'alunos' && (filter.q || filter.search || filter.termo)) {
    const queryText = String(filter.q || filter.search || filter.termo);
    const turma = filter.turma ? String(filter.turma) : undefined;
    const status = filter.status ? String(filter.status) : undefined;
    return (await searchAlunosInDb(queryText, { turma, status, limit: options.limit })) as T[];
  }

  // Se temos dados em cache, aplica filtragem, ordenação e limite em RAM (0ms de latência)
  if (cachedEntry && Array.isArray(cachedEntry.docs)) {
    let result = cachedEntry.docs as T[];

    if (hasFilter) {
      result = result.filter(doc => {
        for (const k of filterKeys) {
          const targetVal = String(filter[k]).toLowerCase();
          const docVal = String((doc as any)[k] ?? '').toLowerCase();
          if (docVal !== targetVal) return false;
        }
        return true;
      });
    }

    if (options.sort) {
      const [sortField, sortDir] = Object.entries(options.sort)[0] || [];
      if (sortField) {
        result = [...result].sort((a: any, b: any) => {
          const valA = a[sortField];
          const valB = b[sortField];
          if (valA === valB) return 0;
          if (valA === undefined || valA === null) return 1;
          if (valB === undefined || valB === null) return -1;
          return sortDir === -1 
            ? (valA < valB ? 1 : -1)
            : (valA > valB ? 1 : -1);
        });
      }
    }

    if (options.limit && options.limit > 0) {
      result = result.slice(0, options.limit);
    }

    return result;
  }

  // Fallback caso ocorra alguma anomalia: consulta direta no MongoDB
  const db = await getDatabase();
  let cursor = db.collection(realName).find(filter);
  if (options.sort) cursor = cursor.sort(options.sort);
  if (options.limit && options.limit > 0) cursor = cursor.limit(options.limit);
  const rawDocs = await cursor.toArray();
  return rawDocs.map(doc => formatMongoDoc<T>(doc)!) as T[];
}

/**
 * Normaliza strings para busca insensível a acentos e maiúsculas
 */
function normalizarTextoParaBusca(str: any): string {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

/**
 * Busca inteligente de alunos diretamente no MongoDB (com aceleração de cache em RAM)
 */
export async function searchAlunosInDb(
  queryText: string,
  options: { turma?: string; status?: string; limit?: number } = {}
): Promise<any[]> {
  const searchTerm = String(queryText || '').trim();
  const searchNorm = normalizarTextoParaBusca(searchTerm);
  const searchDigits = searchTerm.replace(/\D/g, '');
  const tokens = searchNorm ? searchNorm.split(/\s+/).filter(Boolean) : [];

  const filterTurma = options.turma ? options.turma.toUpperCase().trim() : '';
  const filterStatus = options.status ? options.status.toUpperCase().trim() : '';
  const limitCount = options.limit && options.limit > 0 ? options.limit : 100;

  // Garante que a base está carregada no cache em RAM
  const todos = await getDocs('alunos');
  if (!Array.isArray(todos) || todos.length === 0) {
    return [];
  }

  // Se não houver termo de busca, retorna os primeiros respeitando filtros
  if (tokens.length === 0 && !searchDigits) {
    let base = todos;
    if (filterTurma) {
      base = base.filter(s => (s.turma || '').toUpperCase() === filterTurma);
    }
    if (filterStatus) {
      base = base.filter(s => (s.status || 'ativo').toUpperCase() === filterStatus);
    }
    return base.slice(0, limitCount);
  }

  // Filtragem multi-token inteligente em RAM (< 1ms para 751 alunos)
  let filtrados = todos.filter(student => {
    const raStr = String(student.ra || student.id || '').toUpperCase();
    const raClean = raStr.replace(/\D/g, '');

    // Correspondência direta por RA (se digitou pelo menos 3 dígitos numéricos)
    if (searchDigits.length >= 3 && raClean.includes(searchDigits)) {
      return true;
    }

    const nomeNorm = normalizarTextoParaBusca(student.nome);
    const turmaNorm = normalizarTextoParaBusca(student.turma);
    const tutorNorm = normalizarTextoParaBusca(student.tutor || student.tutor_2027 || student.tutor_2026);
    const statusNorm = normalizarTextoParaBusca(student.status || 'ativo');
    const searchBlob = `${nomeNorm} ${raStr} ${raClean} ${turmaNorm} ${tutorNorm} ${statusNorm}`;

    return tokens.every(tk => searchBlob.includes(tk));
  });

  // Filtros adicionais opcionais de turma e status
  if (filterTurma) {
    const naTurma = filtrados.filter(s => (s.turma || '').toUpperCase() === filterTurma);
    if (naTurma.length > 0) filtrados = naTurma;
  }
  if (filterStatus && filterStatus !== 'TODOS') {
    filtrados = filtrados.filter(s => (s.status || 'ativo').toUpperCase() === filterStatus);
  }

  // Ordenação por relevância:
  // 1. RA exato no topo
  // 2. Nome iniciando com o termo de busca
  // 3. Primeiro nome iniciando com o primeiro token
  // 4. Ordem alfabética
  filtrados.sort((a, b) => {
    const aRa = String(a.ra || a.id || '');
    const bRa = String(b.ra || b.id || '');
    const aRaClean = aRa.replace(/\D/g, '');
    const bRaClean = bRa.replace(/\D/g, '');

    const aExactRa = aRa === searchTerm || (searchDigits.length >= 4 && aRaClean === searchDigits);
    const bExactRa = bRa === searchTerm || (searchDigits.length >= 4 && bRaClean === searchDigits);
    if (aExactRa && !bExactRa) return -1;
    if (!aExactRa && bExactRa) return 1;

    const aNomeNorm = normalizarTextoParaBusca(a.nome);
    const bNomeNorm = normalizarTextoParaBusca(b.nome);
    const aStarts = aNomeNorm.startsWith(searchNorm);
    const bStarts = bNomeNorm.startsWith(searchNorm);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;

    const aFirst = aNomeNorm.split(' ')[0] || '';
    const bFirst = bNomeNorm.split(' ')[0] || '';
    const firstToken = tokens[0] || '';
    const aFirstStarts = aFirst.startsWith(firstToken);
    const bFirstStarts = bFirst.startsWith(firstToken);
    if (aFirstStarts && !bFirstStarts) return -1;
    if (!aFirstStarts && bFirstStarts) return 1;

    return String(a.nome || '').localeCompare(String(b.nome || ''));
  });

  return filtrados.slice(0, limitCount);
}

/**
 * Conta documentos de uma coleção
 */
export async function countDocs(
  collectionName: string,
  filter: Record<string, any> = {}
): Promise<number> {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return 0;
  const cachedEntry = collectionCache.get(realName);
  const filterKeys = Object.keys(filter).filter(k => filter[k] !== undefined && filter[k] !== null && filter[k] !== '');

  if (cachedEntry && Array.isArray(cachedEntry.docs) && filterKeys.length === 0) {
    return cachedEntry.docs.length;
  }

  const db = await getDatabase();
  const safeFilter: Filter<Document> = OPERATIONAL_VIRADA_COLLECTIONS.has(realName)
    ? { ...ACTIVE_VIRADA_FILTER }
    : {};
  for (const k of filterKeys) {
    if (k.startsWith('$') || k.startsWith('_')) continue;
    const v = filter[k];
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      safeFilter[k] = v;
    }
  }
  return db.collection(realName).countDocuments(safeFilter);
}

/**
 * Busca um único documento pelo seu identificador (id, ra ou _id)
 * Para 'alunos', garante sempre documento completo (foto, ocorrências, fechamento_notas)
 */
export async function getDoc<T = Record<string, any>>(
  collectionName: string, 
  id: string
): Promise<T | null> {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return null;
  const cleanId = String(id).trim();

  if (realName === 'alunos') {
    const cachedSingle = singleAlunoFullCache.get(cleanId);
    if (cachedSingle && (Date.now() - cachedSingle.timestamp) < SINGLE_ALUNO_TTL_MS) {
      return cachedSingle.doc as T;
    }
    const db = await getDatabase();
    const doc = await db.collection('alunos').findOne(buildDocumentQuery(cleanId));
    const formatted = formatMongoDoc<T>(doc);
    if (formatted) {
      const rec = formatted as Record<string, any>;
      rec._isLite = false;
      singleAlunoFullCache.set(cleanId, { doc: rec, timestamp: Date.now() });
      if (rec.ra && String(rec.ra) !== cleanId) {
        singleAlunoFullCache.set(String(rec.ra), { doc: rec, timestamp: Date.now() });
      }
    }
    return formatted;
  }

  if (realName === 'config_escola') {
    const cachedCfg = singleConfigDocCache.get(cleanId);
    if (cachedCfg && (Date.now() - cachedCfg.timestamp) < SINGLE_CONFIG_TTL_MS) {
      return (cachedCfg.doc as T) || null;
    }
    const db = await getDatabase();
    const doc = await db.collection('config_escola').findOne(buildDocumentQuery(cleanId));
    const formatted = formatMongoDoc<T>(doc);
    singleConfigDocCache.set(cleanId, { doc: (formatted as Record<string, any>) || null, timestamp: Date.now() });
    return formatted;
  }

  // Consulta imediata em memória se a coleção estiver em cache
  const cachedEntry = collectionCache.get(realName);
  if (cachedEntry && Array.isArray(cachedEntry.docs)) {
    const found = cachedEntry.docs.find((d: any) => 
      String(d.id || '') === cleanId || 
      String(d.ra || '') === cleanId || 
      String(d.docId || '') === cleanId ||
      String(d._id || '') === cleanId
    );
    if (found) {
      return found as T;
    }
  }

  const db = await getDatabase();
  const col = db.collection(realName);
  const query = buildDocumentQuery(id);
  const doc = await col.findOne(query);

  return formatMongoDoc<T>(doc);
}

/**
 * Busca um único documento diretamente no MongoDB ignorando o cache em RAM,
 * atualizando o cache local com o resultado mais recente.
 */
export async function getDocFresh<T = Record<string, any>>(
  collectionName: string,
  id: string
): Promise<T | null> {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return null;
  const cleanId = String(id).trim();
  const db = await getDatabase();
  const col = db.collection(realName);
  const query = buildDocumentQuery(cleanId);
  const rawDoc = await col.findOne(query);
  const formatted = formatMongoDoc<T>(rawDoc);

  if (formatted) {
    updateCacheItem(realName, cleanId, formatted as Record<string, any>, false);
    if (realName === 'alunos') {
      const rec = formatted as Record<string, any>;
      rec._isLite = false;
      singleAlunoFullCache.set(cleanId, { doc: rec, timestamp: Date.now() });
      if (rec.ra && String(rec.ra) !== cleanId) {
        singleAlunoFullCache.set(String(rec.ra), { doc: rec, timestamp: Date.now() });
      }
    }
  } else {
    removeCacheItem(realName, cleanId);
    if (realName === 'config_escola') {
      singleConfigDocCache.set(cleanId, { doc: null, timestamp: Date.now() });
    }
  }

  return formatted;
}

/**
 * Salva ou atualiza um documento por ID (setDoc resiliente com merge e upsert)
 */
export async function setDoc(
  collectionName: string, 
  id: string, 
  data: Record<string, any>,
  options: { merge?: boolean; silent?: boolean } = { merge: true }
): Promise<void> {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);

  const filter = buildDocumentQuery(id);
  const cleanId = String(id).trim();
  const isMerge = options.merge !== false;

  if (isMerge) {
    const updateOperation = parseDataForMongo(data);
    const setObj = (updateOperation.$set as Record<string, any>) || {};
    const setOnInsert: Record<string, any> = {
      id: cleanId
    };
    if (!('criadoEm' in setObj)) {
      setOnInsert.criadoEm = data.criadoEm || new Date().toISOString();
    }
    // Adiciona RA apenas para alunos e se não foi fornecido no payload de atualização
    if (realName === 'alunos' && !('ra' in setObj)) {
      setOnInsert.ra = cleanId;
    }
    updateOperation.$setOnInsert = setOnInsert;
    await col.updateOne(filter, updateOperation, { upsert: true });
  } else {
    // Substituição total: limpa campos sensíveis e preserva IDs
    const payload: Record<string, any> = { ...data };
    delete payload._id;
    payload.id = cleanId;
    payload.atualizadoEm = new Date().toISOString();
    
    // Tenta substituir registro existente
    const result = await col.replaceOne(filter, payload, { upsert: true });
    if (!result.acknowledged) {
      throw new Error(`Falha ao substituir documento ${cleanId} na coleção ${realName}`);
    }
  }

  // Atualiza cache em memória após confirmação no banco
  updateCacheItem(realName, cleanId, data, isMerge);
  if (!options.silent) {
    emitDbChange(collectionName, 'set', cleanId);
  }
}

/**
 * Adiciona um novo documento na coleção (addDoc)
 */
export async function addDoc(
  collectionName: string, 
  data: Record<string, any>,
  options: { silent?: boolean } = {}
): Promise<{ id: string }> {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);

  const payload: Record<string, any> = {
    ...data,
    criadoEm: data.criadoEm || new Date().toISOString(),
    atualizadoEm: new Date().toISOString()
  };
  delete payload._id;

  // Garante anoLetivo vigente em novos registros operacionais usando cache em RAM (0ms)
  if (OPERATIONAL_VIRADA_COLLECTIONS.has(realName) && !payload.anoLetivo && !payload.anoLetivoRegistro) {
    try {
      const cfgDoc = await getDoc<any>('config_escola', 'ano_letivo_vigente');
      const anoVig = Number(cfgDoc?.anoLetivo);
      if (Number.isFinite(anoVig) && anoVig >= 2024 && anoVig <= 2100) {
        payload.anoLetivo = anoVig;
      }
    } catch {
      // ignora silenciosamente se config não existir
    }
  }

  const result = await col.insertOne(payload);
  const id = result.insertedId.toHexString ? result.insertedId.toHexString() : result.insertedId.toString();

  // Garante persistência explícita do campo id
  await col.updateOne({ _id: result.insertedId }, { $set: { id } });

  // Atualiza cache em memória
  updateCacheItem(realName, id, { ...payload, id }, false);
  if (!options.silent) {
    emitDbChange(collectionName, 'add', id);
  }

  return { id };
}

/**
 * Atualiza campos específicos de um documento existente com fallback para upsert
 */
export async function updateDoc(
  collectionName: string, 
  id: string, 
  data: Record<string, any>,
  options: { silent?: boolean } = {}
): Promise<void> {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);

  const filter = buildDocumentQuery(id);
  const updateOperation = parseDataForMongo(data);
  const cleanId = String(id).trim();

  const setObj = (updateOperation.$set as Record<string, any>) || {};
  const setOnInsert: Record<string, any> = {
    id: cleanId
  };
  if (!('criadoEm' in setObj)) {
    setOnInsert.criadoEm = data.criadoEm || new Date().toISOString();
  }
  if (realName === 'alunos' && !('ra' in setObj)) {
    setOnInsert.ra = cleanId;
  }
  updateOperation.$setOnInsert = setOnInsert;

  await col.updateOne(filter, updateOperation, { upsert: true });

  // Atualiza cache em memória após confirmação no banco
  updateCacheItem(realName, cleanId, data, true);
  if (!options.silent) {
    emitDbChange(collectionName, 'update', cleanId);
  }
}

/**
 * Remove um documento por ID ou RA
 */
export async function deleteDoc(
  collectionName: string, 
  id: string,
  options: { silent?: boolean } = {}
): Promise<void> {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);

  const filter = buildDocumentQuery(id);
  await col.deleteMany(filter);

  // Remove do cache em memória após confirmação no banco
  removeCacheItem(realName, id);
  if (!options.silent) {
    emitDbChange(collectionName, 'delete', String(id).trim());
  }
}

/**
 * Executa lote de operações com consistência e tratamento de erro
 */
export async function executeBatch(
  operations: Array<{ type: 'set' | 'update' | 'delete'; collection: string; id: string; data?: any }>
): Promise<void> {
  const touchedCollections = new Set<string>();
  for (const op of operations) {
    if (!op || !op.collection || !op.id) continue;
    
    try {
      if (op.type === 'set') {
        const dadosLimpos = { ...(op.data || {}) };
        delete dadosLimpos.id;
        delete dadosLimpos._id;
        await setDoc(op.collection, op.id, dadosLimpos, { merge: true, silent: true });
      } else if (op.type === 'update') {
        const dadosLimpos = { ...(op.data || {}) };
        delete dadosLimpos.id;
        delete dadosLimpos._id;
        await updateDoc(op.collection, op.id, dadosLimpos, { silent: true });
      } else if (op.type === 'delete') {
        await deleteDoc(op.collection, op.id, { silent: true });
      }
      touchedCollections.add(resolveCollectionName(op.collection));
    } catch (opErr: any) {
      console.error(`[MongoDB Batch] Erro na operação ${op.type} em ${op.collection}/${op.id}:`, opErr.message);
      throw opErr;
    }
  }
  touchedCollections.forEach((colName) => {
    emitDbChange(colName, 'batch');
  });
}

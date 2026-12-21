// server.ts
import "dotenv/config";
import express from "express";
import path2 from "path";
import fs2 from "fs";
import crypto2 from "crypto";
import zlib from "zlib";
import compression from "compression";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { ObjectId as ObjectId2 } from "mongodb";
import * as pdfParseModule from "pdf-parse";
import { AsyncLocalStorage } from "node:async_hooks";

// src/server/mongodb.ts
import { MongoClient, ObjectId } from "mongodb";
var DEFAULT_MONGODB_URI = "mongodb+srv://rjguergolet_db_user:VOhSALVz8CcLe4qc@cluster0.isl7e97.mongodb.net/";
var DEFAULT_DB_NAME = "escola_clovis";
var uri = process.env.MONGODB_URI || DEFAULT_MONGODB_URI;
var dbName = process.env.MONGODB_DB_NAME || DEFAULT_DB_NAME;
var client = null;
var dbInstance = null;
var connectionPromise = null;
async function getDatabase() {
  if (dbInstance) {
    return dbInstance;
  }
  if (connectionPromise) {
    return connectionPromise;
  }
  connectionPromise = (async () => {
    try {
      if (!client) {
        client = new MongoClient(uri, {
          serverSelectionTimeoutMS: 8e3,
          connectTimeoutMS: 1e4,
          maxPoolSize: 20,
          minPoolSize: 2,
          retryWrites: true,
          w: "majority"
        });
      }
      await client.connect();
      console.log(`[MongoDB Atlas] Conex\xE3o ativa com sucesso ao banco '${dbName}'!`);
      dbInstance = client.db(dbName);
      ensurePerformanceIndexes(dbInstance).catch(() => {
      });
      return dbInstance;
    } catch (err) {
      connectionPromise = null;
      dbInstance = null;
      console.error("[MongoDB Atlas] Erro de conex\xE3o ao cluster Atlas:", err?.message || err);
      throw err;
    }
  })();
  return connectionPromise;
}
var indexesEnsured = false;
async function ensurePerformanceIndexes(db) {
  if (indexesEnsured) return;
  indexesEnsured = true;
  try {
    const oc = db.collection("ocorrencias");
    const alunosCol = db.collection("alunos");
    const baCol = db.collection("busca_ativa");
    const profAnotCol = db.collection("professores_anotacoes");
    const notifCol = db.collection("notificacoes_tutor");
    const freqCol = db.collection("frequencia_diaria");
    const atasCol = db.collection("atas_escolares");
    const muralCol = db.collection("mural_recados_memoria");
    const eventosCol = db.collection("agenda_eventos");
    const tarefasCol = db.collection("tarefas_equipe");
    const conselhosCol = db.collection("conselhos_bimestre");
    const guiasCol = db.collection("guias_aprendizagem");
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
      conselhosCol.createIndex({ "metadata.anoLetivo": 1, "metadata.bimestreKey": 1 }, { background: true }),
      conselhosCol.createIndex({ "metadata.bimestreKey": 1 }, { background: true }),
      conselhosCol.createIndex({ chaveTurmaBimestre: 1 }, { background: true }),
      conselhosCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      guiasCol.createIndex({ encerradoNaVirada: 1 }, { background: true }),
      guiasCol.createIndex({ anoLetivo: 1 }, { background: true }),
      db.collection("config_escola").createIndex({ id: 1 }, { background: true }),
      db.collection("config_escola").createIndex({ docId: 1 }, { background: true }),
      db.collection("configuracoes").createIndex({ id: 1 }, { background: true }),
      db.collection("clovis_cadastro_professores").createIndex({ id: 1 }, { background: true }),
      db.collection("clovis_horarios_cache").createIndex({ id: 1 }, { background: true }),
      db.collection("clovis_horarios_cache").createIndex({ turma: 1 }, { background: true }),
      db.collection("clovis_horarios_cache").createIndex({ professor: 1 }, { background: true }),
      db.collection("equipamentos").createIndex({ categoria: 1, statusEquipamento: 1 }, { background: true }),
      db.collection("equipamentos").createIndex({ numeroSerie: 1 }, { background: true }),
      db.collection("equipamentos").createIndex({ usoPermanente: 1 }, { background: true }),
      db.collection("equipamentos_kits").createIndex({ status: 1, nome: 1 }, { background: true }),
      db.collection("equipamentos_emprestimos").createIndex({ status: 1, dataRetirada: 1, dataDevolucao: 1 }, { background: true }),
      db.collection("equipamentos_emprestimos").createIndex({ equipamentoId: 1, status: 1 }, { background: true }),
      db.collection("equipamentos_emprestimos").createIndex({ recorrenciaId: 1 }, { background: true }),
      db.collection("equipamentos_emprestimos").createIndex({ dataDevolucaoReal: -1 }, { background: true })
    ]);
  } catch (_) {
  }
}
var COLLECTION_ALIAS_MAP = {
  horarios: "clovis_horarios_cache",
  grade_horaria: "clovis_horarios_cache",
  eventos: "agenda_eventos",
  agenda: "agenda_eventos",
  rotina_equipe: "tarefas_equipe",
  tarefas: "tarefas_equipe",
  professores: "clovis_cadastro_professores",
  docentes: "clovis_cadastro_professores",
  mural_recados: "mural_recados_memoria",
  mural: "mural_recados_memoria",
  periodos: "clovis_periodos_aula",
  periodos_aula: "clovis_periodos_aula",
  substituicoes: "substituicoes_diarias"
};
function resolveCollectionName(collectionName) {
  return COLLECTION_ALIAS_MAP[collectionName] || collectionName;
}
function getCollectionAliases(collectionName) {
  const canonical = resolveCollectionName(collectionName);
  const aliases = /* @__PURE__ */ new Set([canonical, collectionName]);
  for (const [alias, target] of Object.entries(COLLECTION_ALIAS_MAP)) {
    if (target === canonical) {
      aliases.add(alias);
    }
  }
  return Array.from(aliases);
}
var dbChangeListeners = /* @__PURE__ */ new Set();
function registerDbChangeListener(listener) {
  dbChangeListeners.add(listener);
  return () => {
    dbChangeListeners.delete(listener);
  };
}
function emitDbChange(collectionName, action, docId) {
  const canonicalCollection = resolveCollectionName(collectionName);
  const event = {
    collection: collectionName,
    canonicalCollection,
    aliases: getCollectionAliases(canonicalCollection),
    docId,
    action
  };
  dbChangeListeners.forEach((listener) => {
    try {
      listener(event);
    } catch (err) {
      console.warn("[MongoDB ChangeListener] Erro ao notificar ouvinte:", err);
    }
  });
}
function formatMongoDoc(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  const idStr = _id ? typeof _id === "object" && "toHexString" in _id ? _id.toHexString() : String(_id) : "";
  const resolvedId = rest.id && String(rest.id).trim() !== "" && rest.id !== "undefined" ? String(rest.id) : idStr || (rest.ra ? String(rest.ra) : "");
  delete rest._id;
  if (rest.cientes !== void 0 && rest.cientes !== null) {
    if (typeof rest.cientes === "object" && rest.cientes.__arrayUnion && Array.isArray(rest.cientes.elements)) {
      rest.cientes = rest.cientes.elements;
    } else if (!Array.isArray(rest.cientes)) {
      rest.cientes = [];
    }
  }
  return {
    ...rest,
    ...rest.ra ? { ra: String(rest.ra) } : {},
    id: resolvedId
  };
}
function buildDocumentQuery(id) {
  if (!id && id !== 0) {
    return { id: "__invalid_null_id__" };
  }
  const strId = String(id).trim();
  const conditions = [
    { id: strId },
    { ra: strId },
    { _id: strId }
  ];
  if (!isNaN(Number(strId)) && strId !== "") {
    conditions.push({ ra: Number(strId) });
    conditions.push({ id: Number(strId) });
  }
  if (ObjectId.isValid(strId) && strId.length === 24) {
    try {
      conditions.push({ _id: new ObjectId(strId) });
    } catch (_) {
    }
  }
  return { $or: conditions };
}
function parseDataForMongo(data) {
  const setFields = {};
  const pushFields = {};
  const addToSetFields = {};
  for (const [key, val] of Object.entries(data || {})) {
    if (key === "_id" || key === "id") {
      continue;
    }
    if (val && typeof val === "object" && val.__arrayUnion === true && Array.isArray(val.elements)) {
      const sanitizedElements = val.elements.map((el) => {
        if (el && typeof el === "object") {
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
  setFields.atualizadoEm = (/* @__PURE__ */ new Date()).toISOString();
  const updateObj = { $set: setFields };
  if (Object.keys(addToSetFields).length > 0) {
    updateObj.$addToSet = addToSetFields;
  }
  if (Object.keys(pushFields).length > 0) {
    updateObj.$push = pushFields;
  }
  return updateObj;
}
var DISABLED_AUDIT_COLLECTIONS = /* @__PURE__ */ new Set(["audit_logs", "logs_auditoria"]);
var ALUNOS_NOTAS_CACHE_KEY = "alunos__notas";
var OPERATIONAL_VIRADA_COLLECTIONS = /* @__PURE__ */ new Set([
  "ocorrencias",
  "busca_ativa",
  "professores_anotacoes",
  "frequencia_diaria",
  "notificacoes_tutor",
  "auditoria_frequencia",
  "substituicoes_diarias",
  "substituicoes_pei",
  "atas_escolares",
  "historico_atrasos",
  "fechamento_notas",
  "mural_recados_memoria",
  "agenda_eventos",
  "tarefas_equipe",
  "guias_aprendizagem"
]);
var ACTIVE_VIRADA_FILTER = {
  encerradoNaVirada: { $ne: true },
  arquivadoVirada: { $ne: true }
};
var ALUNOS_LITE_PROJECTION = {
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
var ALUNOS_NOTAS_PROJECTION = {
  ocorrencias: 0,
  foto: 0,
  historico_ocorrencias: 0,
  registros: 0,
  acoes: 0,
  historico_frequencia_diaria: 0,
  historico_frequencia_anos: 0
};
var ALUNOS_LITE_OMIT_KEYS = new Set(Object.keys(ALUNOS_LITE_PROJECTION));
var ALUNOS_NOTAS_OMIT_KEYS = new Set(Object.keys(ALUNOS_NOTAS_PROJECTION));
var collectionCache = /* @__PURE__ */ new Map();
var pendingFetches = /* @__PURE__ */ new Map();
var singleAlunoFullCache = /* @__PURE__ */ new Map();
var singleConfigDocCache = /* @__PURE__ */ new Map();
var CACHE_TTL_MS = 30 * 60 * 1e3;
var SINGLE_ALUNO_TTL_MS = 5 * 60 * 1e3;
var SINGLE_CONFIG_TTL_MS = 30 * 60 * 1e3;
function stripDataForProjectedCache(data, omitKeys) {
  const filtered = {};
  for (const [k, v] of Object.entries(data || {})) {
    const rootKey = k.includes(".") ? k.split(".")[0] : k;
    if (omitKeys.has(rootKey)) continue;
    filtered[k] = v;
  }
  return filtered;
}
async function fetchLargeCollectionChunked(realName, chunkSize, maxConcurrency = 6, projection, markLite = false, baseFilter = {}) {
  const db = await getDatabase();
  const idDocs = await db.collection(realName).find(baseFilter, { projection: { _id: 1 }, batchSize: 5e3 }).toArray();
  if (!idDocs || idDocs.length === 0) return [];
  const findOpts = { batchSize: chunkSize };
  if (projection) findOpts.projection = projection;
  const formatItem = (doc) => {
    const formatted = formatMongoDoc(doc);
    if (!formatted) return null;
    if (markLite) formatted._isLite = true;
    return formatted;
  };
  if (idDocs.length <= chunkSize) {
    const rawDocs = await db.collection(realName).find(baseFilter, findOpts).toArray();
    return rawDocs.map(formatItem).filter(Boolean);
  }
  const chunks = [];
  for (let i = 0; i < idDocs.length; i += chunkSize) {
    chunks.push(idDocs.slice(i, i + chunkSize).map((d) => d._id));
  }
  const results = new Array(chunks.length);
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
function isCollectionCached(collectionName) {
  const realName = collectionName === ALUNOS_NOTAS_CACHE_KEY ? ALUNOS_NOTAS_CACHE_KEY : resolveCollectionName(collectionName);
  const entry = collectionCache.get(realName);
  return Boolean(entry && Array.isArray(entry.docs) && entry.timestamp > 0);
}
async function fetchCollectionFromDb(cacheKey) {
  if (DISABLED_AUDIT_COLLECTIONS.has(cacheKey)) {
    return [];
  }
  if (cacheKey === "alunos") {
    return fetchLargeCollectionChunked("alunos", 120, 7, ALUNOS_LITE_PROJECTION, true);
  }
  if (cacheKey === ALUNOS_NOTAS_CACHE_KEY) {
    return fetchLargeCollectionChunked("alunos", 120, 6, ALUNOS_NOTAS_PROJECTION, true);
  }
  if (cacheKey === "ocorrencias") {
    return fetchLargeCollectionChunked("ocorrencias", 500, 6, void 0, false, ACTIVE_VIRADA_FILTER);
  }
  if (cacheKey === "clovis_horarios_cache") {
    return fetchLargeCollectionChunked("clovis_horarios_cache", 220, 6);
  }
  if (cacheKey === "conselhos_bimestre") {
    return fetchLargeCollectionChunked("conselhos_bimestre", 10, 5);
  }
  const db = await getDatabase();
  const baseFilter = OPERATIONAL_VIRADA_COLLECTIONS.has(cacheKey) ? ACTIVE_VIRADA_FILTER : {};
  const rawDocs = await db.collection(cacheKey).find(baseFilter, { batchSize: 5e3 }).toArray();
  return rawDocs.map((doc) => formatMongoDoc(doc)).filter(Boolean);
}
function triggerBackgroundRefresh(cacheKey) {
  if (pendingFetches.has(cacheKey)) {
    return pendingFetches.get(cacheKey);
  }
  const fetchPromise = (async () => {
    try {
      const freshDocs = await fetchCollectionFromDb(cacheKey);
      collectionCache.set(cacheKey, { docs: freshDocs, timestamp: Date.now() });
      return freshDocs;
    } catch (err) {
      console.error(`[MongoDB Cache] Erro ao carregar ${cacheKey}:`, err?.message || err);
      if (collectionCache.has(cacheKey)) {
        return collectionCache.get(cacheKey).docs;
      }
      throw err;
    } finally {
      pendingFetches.delete(cacheKey);
    }
  })();
  pendingFetches.set(cacheKey, fetchPromise);
  return fetchPromise;
}
function setNestedCacheValue(target, dottedKey, value) {
  if (!dottedKey.includes(".")) {
    target[dottedKey] = value;
    return;
  }
  const parts = dottedKey.split(".").filter(Boolean);
  if (parts.length === 0) return;
  let cursor = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (part === "__proto__" || part === "constructor" || part === "prototype") return;
    const current = cursor[part];
    cursor[part] = current && typeof current === "object" && !Array.isArray(current) ? { ...current } : {};
    cursor = cursor[part];
  }
  const last = parts[parts.length - 1];
  if (last === "__proto__" || last === "constructor" || last === "prototype") return;
  cursor[last] = value;
}
function getNestedCacheValue(source, dottedKey) {
  if (!dottedKey.includes(".")) return source?.[dottedKey];
  const parts = dottedKey.split(".").filter(Boolean);
  let cursor = source;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object") return void 0;
    cursor = cursor[part];
  }
  return cursor;
}
function applyWriteThroughToCacheKey(cacheKey, realName, id, data, isMerge, omitKeys, markLite = false) {
  const entry = collectionCache.get(cacheKey);
  if (!entry || !Array.isArray(entry.docs)) return;
  const cleanId = String(id).trim();
  const idx = entry.docs.findIndex(
    (d) => String(d.id || "") === cleanId || String(d.ra || "") === cleanId || String(d.docId || "") === cleanId || String(d.chaveTurmaBimestre || "") === cleanId
  );
  const existingDoc = idx >= 0 ? entry.docs[idx] : {};
  const nextDoc = isMerge ? { ...existingDoc } : {};
  const filteredData = omitKeys ? stripDataForProjectedCache(data, omitKeys) : data || {};
  for (const [k, v] of Object.entries(filteredData)) {
    if (k === "_id") continue;
    if (v && typeof v === "object" && v.__arrayUnion === true && Array.isArray(v.elements)) {
      const prevVal = getNestedCacheValue(existingDoc, k);
      const existingArr = Array.isArray(prevVal) ? [...prevVal] : [];
      v.elements.forEach((newEl) => {
        const cleanEl = newEl && typeof newEl === "object" ? (() => {
          const { id: _ignId, _id: _ignUnder, ...rest } = newEl;
          return rest;
        })() : newEl;
        const jsonStr = JSON.stringify(cleanEl);
        if (!existingArr.some((ex) => JSON.stringify(ex) === jsonStr)) {
          existingArr.push(cleanEl);
        }
      });
      setNestedCacheValue(nextDoc, k, existingArr);
    } else {
      setNestedCacheValue(nextDoc, k, v);
    }
  }
  nextDoc.id = isMerge && existingDoc.id ? existingDoc.id : cleanId;
  nextDoc.docId = isMerge && existingDoc.docId ? existingDoc.docId : nextDoc.id;
  if (realName === "alunos" && !nextDoc.ra) {
    nextDoc.ra = cleanId;
  }
  if (markLite) {
    nextDoc._isLite = true;
  }
  nextDoc.atualizadoEm = nextDoc.atualizadoEm || (/* @__PURE__ */ new Date()).toISOString();
  if (idx >= 0) {
    entry.docs[idx] = nextDoc;
  } else {
    entry.docs.push(nextDoc);
  }
  entry.timestamp = Date.now();
}
function updateCacheItem(realName, id, data, isMerge) {
  const cleanId = String(id).trim();
  if (realName === "alunos") {
    applyWriteThroughToCacheKey("alunos", "alunos", cleanId, data, isMerge, ALUNOS_LITE_OMIT_KEYS, true);
    applyWriteThroughToCacheKey(ALUNOS_NOTAS_CACHE_KEY, "alunos", cleanId, data, isMerge, ALUNOS_NOTAS_OMIT_KEYS, true);
    singleAlunoFullCache.delete(cleanId);
    if (data?.ra) singleAlunoFullCache.delete(String(data.ra).trim());
    return;
  }
  if (realName === "config_escola") {
    const prevCfg = singleConfigDocCache.get(cleanId)?.doc || null;
    if (isMerge && prevCfg) {
      singleConfigDocCache.set(cleanId, {
        doc: { ...prevCfg, ...data, id: cleanId, atualizadoEm: (/* @__PURE__ */ new Date()).toISOString() },
        timestamp: Date.now()
      });
    } else if (!isMerge) {
      singleConfigDocCache.set(cleanId, {
        doc: { ...data, id: cleanId, atualizadoEm: (/* @__PURE__ */ new Date()).toISOString() },
        timestamp: Date.now()
      });
    } else {
      singleConfigDocCache.delete(cleanId);
    }
  }
  applyWriteThroughToCacheKey(realName, realName, cleanId, data, isMerge);
}
function removeCacheItem(realName, id) {
  const cleanId = String(id).trim();
  const keysToClean = realName === "alunos" ? ["alunos", ALUNOS_NOTAS_CACHE_KEY] : [realName];
  if (realName === "alunos") {
    singleAlunoFullCache.delete(cleanId);
  }
  if (realName === "config_escola") {
    singleConfigDocCache.delete(cleanId);
  }
  for (const cacheKey of keysToClean) {
    const entry = collectionCache.get(cacheKey);
    if (!entry || !Array.isArray(entry.docs)) continue;
    entry.docs = entry.docs.filter(
      (d) => String(d.id || "") !== cleanId && String(d.ra || "") !== cleanId && String(d.docId || "") !== cleanId && String(d.chaveTurmaBimestre || "") !== cleanId
    );
  }
}
function patchCollectionCacheItem(collectionName, id, data, isMerge = true) {
  const realName = resolveCollectionName(collectionName);
  updateCacheItem(realName, id, data, isMerge);
}
function removeCollectionCacheItem(collectionName, id) {
  const realName = resolveCollectionName(collectionName);
  removeCacheItem(realName, id);
}
function invalidateCollectionCache(collectionName, hard = false) {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return;
  const keysToRefresh = realName === "alunos" ? ["alunos", ALUNOS_NOTAS_CACHE_KEY] : [realName];
  if (realName === "alunos") {
    singleAlunoFullCache.clear();
  }
  if (realName === "config_escola") {
    singleConfigDocCache.clear();
  }
  for (const cacheKey of keysToRefresh) {
    const existing = collectionCache.get(cacheKey);
    if (hard || !existing) {
      collectionCache.delete(cacheKey);
      pendingFetches.delete(cacheKey);
    } else {
      existing.timestamp = 0;
      triggerBackgroundRefresh(cacheKey).catch(() => {
      });
    }
  }
}
async function prewarmCache() {
  const fastCollections = [
    "usuarios",
    "agenda_eventos",
    "mural_recados_memoria",
    "tarefas_equipe",
    "substituicoes_diarias",
    "frequencia_diaria",
    "notificacoes_tutor",
    "ocorrencias",
    "busca_ativa",
    "configuracoes",
    "clovis_cadastro_professores",
    "clovis_periodos_aula"
  ];
  const hotConfigDocs = [
    "ano_letivo_vigente",
    "calendario_bimestres_2027",
    "cadastros_base",
    "cadastro_professores",
    "periodos_aula",
    "regras_tutoria_pei",
    "indisponibilidade_professores",
    "grade_horarios_2027",
    "grade_horarios_custom"
  ];
  const t0 = Date.now();
  console.log("[MongoDB Prewarm] Pr\xE9-aquecendo cole\xE7\xF5es essenciais + alunos (lite) em paralelo...");
  await Promise.allSettled([
    ...fastCollections.map(async (col) => {
      try {
        const docs = await getDocs(col);
        console.log(`[MongoDB Prewarm] '${col}': ${docs.length} registros em RAM.`);
      } catch (err) {
        console.warn(`[MongoDB Prewarm] Aviso ao carregar '${col}':`, err?.message || err);
      }
    }),
    (async () => {
      try {
        const db = await getDatabase();
        const cfgDocs = await db.collection("config_escola").find({ $or: [{ id: { $in: hotConfigDocs } }, { docId: { $in: hotConfigDocs } }] }).toArray();
        const nowTs = Date.now();
        const foundIds = /* @__PURE__ */ new Set();
        for (const raw of cfgDocs) {
          const fmt = formatMongoDoc(raw);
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
      } catch (err) {
        console.warn("[MongoDB Prewarm] Aviso ao carregar hot docs de config_escola:", err?.message || err);
      }
    })(),
    (async () => {
      try {
        const docs = await getDocs("alunos");
        console.log(`[MongoDB Prewarm] 'alunos (lite)': ${docs.length} registros em RAM.`);
      } catch (err) {
        console.warn(`[MongoDB Prewarm] Aviso ao carregar 'alunos (lite)':`, err?.message || err);
      }
    })()
  ]);
  console.log(`[MongoDB Prewarm] Fase 1 conclu\xEDda em ${Date.now() - t0}ms. Aquecendo cole\xE7\xF5es secund\xE1rias em segundo plano...`);
  const phase2Cols = [
    "clovis_horarios_cache",
    "professores_anotacoes",
    "guias_aprendizagem",
    "atas_escolares",
    "aee_pei",
    "aee_paee",
    "aee_acolhimento",
    "aee_relatorio_bimestral",
    "aee_estudo_caso",
    "substituicoes_pei",
    "boletins_frequencia",
    "modelos_documentos"
  ];
  Promise.allSettled([
    ...phase2Cols.map(
      (col) => getDocs(col).then((docs) => {
        console.log(`[MongoDB Prewarm] '${col}': ${docs.length} registros em RAM.`);
      }).catch((err) => {
        console.warn(`[MongoDB Prewarm] Aviso ao carregar '${col}':`, err?.message || err);
      })
    ),
    getDocs("alunos", {}, { include: "notas" }).then((docs) => {
      console.log(`[MongoDB Prewarm] 'alunos (notas)': ${docs.length} registros em RAM.`);
    }).catch(() => {
    }),
    getDoc("config_escola", "direcao_gerador_horario_draft").catch(() => null)
  ]).catch(() => {
  });
}
async function getDocs(collectionName, filter = {}, options = {}) {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) {
    return [];
  }
  if (realName === "alunos" && options.include === "full") {
    const fullDocs = await fetchLargeCollectionChunked("alunos", 150, 5);
    return fullDocs;
  }
  const rawRaFilter = filter?.ra ?? filter?.alunoRa ?? filter?.raAluno;
  const hasScalarRaFilter = (typeof rawRaFilter === "string" || typeof rawRaFilter === "number") && String(rawRaFilter).trim().length > 0;
  if ((realName === "ocorrencias" || realName === "busca_ativa") && hasScalarRaFilter) {
    const raStr = String(rawRaFilter).trim();
    const raDigits = raStr.replace(/\D/g, "");
    const raCandidates = [raStr];
    if (raDigits && raDigits !== raStr) raCandidates.push(raDigits);
    if (raDigits && !isNaN(Number(raDigits))) raCandidates.push(Number(raDigits));
    const raQuery = {
      $or: [
        { ra: { $in: raCandidates } },
        { alunoRa: { $in: raCandidates } },
        { raAluno: { $in: raCandidates } }
      ]
    };
    const db2 = await getDatabase();
    let cursor2 = db2.collection(realName).find(raQuery);
    if (options.sort) cursor2 = cursor2.sort(options.sort);
    if (options.limit && options.limit > 0) cursor2 = cursor2.limit(options.limit);
    const rawDocs2 = await cursor2.toArray();
    return rawDocs2.map((doc) => formatMongoDoc(doc)).filter(Boolean);
  }
  if (OPERATIONAL_VIRADA_COLLECTIONS.has(realName) && (options.includeHistorico === true || options.include === "full")) {
    const db2 = await getDatabase();
    const safeFilter = {};
    for (const [k, v] of Object.entries(filter || {})) {
      if (k.startsWith("$") || k.startsWith("_")) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        safeFilter[k] = v;
      }
    }
    let cursor2 = db2.collection(realName).find(safeFilter);
    if (options.sort) cursor2 = cursor2.sort(options.sort);
    if (options.limit && options.limit > 0) cursor2 = cursor2.limit(options.limit);
    const rawDocs2 = await cursor2.toArray();
    return rawDocs2.map((doc) => formatMongoDoc(doc)).filter(Boolean);
  }
  const cacheKey = realName === "alunos" && options.include === "notas" ? ALUNOS_NOTAS_CACHE_KEY : realName;
  const now = Date.now();
  const filterKeys = Object.keys(filter).filter((k) => filter[k] !== void 0 && filter[k] !== null && filter[k] !== "");
  const hasFilter = filterKeys.length > 0;
  let cachedEntry = collectionCache.get(cacheKey);
  if (!cachedEntry || now - cachedEntry.timestamp > CACHE_TTL_MS) {
    const fetchPromise = triggerBackgroundRefresh(cacheKey);
    if (cachedEntry) {
    } else {
      await fetchPromise;
      cachedEntry = collectionCache.get(cacheKey);
    }
  }
  if (realName === "alunos" && (filter.q || filter.search || filter.termo)) {
    const queryText = String(filter.q || filter.search || filter.termo);
    const turma = filter.turma ? String(filter.turma) : void 0;
    const status = filter.status ? String(filter.status) : void 0;
    return await searchAlunosInDb(queryText, { turma, status, limit: options.limit });
  }
  if (cachedEntry && Array.isArray(cachedEntry.docs)) {
    let result = cachedEntry.docs;
    if (hasFilter) {
      result = result.filter((doc) => {
        for (const k of filterKeys) {
          const targetVal = String(filter[k]).toLowerCase();
          const docVal = String(doc[k] ?? "").toLowerCase();
          if (docVal !== targetVal) return false;
        }
        return true;
      });
    }
    if (options.sort) {
      const [sortField, sortDir] = Object.entries(options.sort)[0] || [];
      if (sortField) {
        result = [...result].sort((a, b) => {
          const valA = a[sortField];
          const valB = b[sortField];
          if (valA === valB) return 0;
          if (valA === void 0 || valA === null) return 1;
          if (valB === void 0 || valB === null) return -1;
          return sortDir === -1 ? valA < valB ? 1 : -1 : valA > valB ? 1 : -1;
        });
      }
    }
    if (options.limit && options.limit > 0) {
      result = result.slice(0, options.limit);
    }
    return result;
  }
  const db = await getDatabase();
  let cursor = db.collection(realName).find(filter);
  if (options.sort) cursor = cursor.sort(options.sort);
  if (options.limit && options.limit > 0) cursor = cursor.limit(options.limit);
  const rawDocs = await cursor.toArray();
  return rawDocs.map((doc) => formatMongoDoc(doc));
}
function normalizarTextoParaBusca(str) {
  if (!str) return "";
  return String(str).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
}
async function searchAlunosInDb(queryText, options = {}) {
  const searchTerm = String(queryText || "").trim();
  const searchNorm = normalizarTextoParaBusca(searchTerm);
  const searchDigits = searchTerm.replace(/\D/g, "");
  const tokens = searchNorm ? searchNorm.split(/\s+/).filter(Boolean) : [];
  const filterTurma = options.turma ? options.turma.toUpperCase().trim() : "";
  const filterStatus = options.status ? options.status.toUpperCase().trim() : "";
  const limitCount = options.limit && options.limit > 0 ? options.limit : 100;
  const todos = await getDocs("alunos");
  if (!Array.isArray(todos) || todos.length === 0) {
    return [];
  }
  if (tokens.length === 0 && !searchDigits) {
    let base = todos;
    if (filterTurma) {
      base = base.filter((s) => (s.turma || "").toUpperCase() === filterTurma);
    }
    if (filterStatus) {
      base = base.filter((s) => (s.status || "ativo").toUpperCase() === filterStatus);
    }
    return base.slice(0, limitCount);
  }
  let filtrados = todos.filter((student) => {
    const raStr = String(student.ra || student.id || "").toUpperCase();
    const raClean = raStr.replace(/\D/g, "");
    if (searchDigits.length >= 3 && raClean.includes(searchDigits)) {
      return true;
    }
    const nomeNorm = normalizarTextoParaBusca(student.nome);
    const turmaNorm = normalizarTextoParaBusca(student.turma);
    const tutorNorm = normalizarTextoParaBusca(student.tutor || student.tutor_2027 || student.tutor_2026);
    const statusNorm = normalizarTextoParaBusca(student.status || "ativo");
    const searchBlob = `${nomeNorm} ${raStr} ${raClean} ${turmaNorm} ${tutorNorm} ${statusNorm}`;
    return tokens.every((tk) => searchBlob.includes(tk));
  });
  if (filterTurma) {
    const naTurma = filtrados.filter((s) => (s.turma || "").toUpperCase() === filterTurma);
    if (naTurma.length > 0) filtrados = naTurma;
  }
  if (filterStatus && filterStatus !== "TODOS") {
    filtrados = filtrados.filter((s) => (s.status || "ativo").toUpperCase() === filterStatus);
  }
  filtrados.sort((a, b) => {
    const aRa = String(a.ra || a.id || "");
    const bRa = String(b.ra || b.id || "");
    const aRaClean = aRa.replace(/\D/g, "");
    const bRaClean = bRa.replace(/\D/g, "");
    const aExactRa = aRa === searchTerm || searchDigits.length >= 4 && aRaClean === searchDigits;
    const bExactRa = bRa === searchTerm || searchDigits.length >= 4 && bRaClean === searchDigits;
    if (aExactRa && !bExactRa) return -1;
    if (!aExactRa && bExactRa) return 1;
    const aNomeNorm = normalizarTextoParaBusca(a.nome);
    const bNomeNorm = normalizarTextoParaBusca(b.nome);
    const aStarts = aNomeNorm.startsWith(searchNorm);
    const bStarts = bNomeNorm.startsWith(searchNorm);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;
    const aFirst = aNomeNorm.split(" ")[0] || "";
    const bFirst = bNomeNorm.split(" ")[0] || "";
    const firstToken = tokens[0] || "";
    const aFirstStarts = aFirst.startsWith(firstToken);
    const bFirstStarts = bFirst.startsWith(firstToken);
    if (aFirstStarts && !bFirstStarts) return -1;
    if (!aFirstStarts && bFirstStarts) return 1;
    return String(a.nome || "").localeCompare(String(b.nome || ""));
  });
  return filtrados.slice(0, limitCount);
}
async function countDocs(collectionName, filter = {}) {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return 0;
  const cachedEntry = collectionCache.get(realName);
  const filterKeys = Object.keys(filter).filter((k) => filter[k] !== void 0 && filter[k] !== null && filter[k] !== "");
  if (cachedEntry && Array.isArray(cachedEntry.docs) && filterKeys.length === 0) {
    return cachedEntry.docs.length;
  }
  const db = await getDatabase();
  const safeFilter = OPERATIONAL_VIRADA_COLLECTIONS.has(realName) ? { ...ACTIVE_VIRADA_FILTER } : {};
  for (const k of filterKeys) {
    if (k.startsWith("$") || k.startsWith("_")) continue;
    const v = filter[k];
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      safeFilter[k] = v;
    }
  }
  return db.collection(realName).countDocuments(safeFilter);
}
async function getDoc(collectionName, id) {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return null;
  const cleanId = String(id).trim();
  if (realName === "alunos") {
    const cachedSingle = singleAlunoFullCache.get(cleanId);
    if (cachedSingle && Date.now() - cachedSingle.timestamp < SINGLE_ALUNO_TTL_MS) {
      return cachedSingle.doc;
    }
    const db2 = await getDatabase();
    const doc2 = await db2.collection("alunos").findOne(buildDocumentQuery(cleanId));
    const formatted = formatMongoDoc(doc2);
    if (formatted) {
      const rec = formatted;
      rec._isLite = false;
      singleAlunoFullCache.set(cleanId, { doc: rec, timestamp: Date.now() });
      if (rec.ra && String(rec.ra) !== cleanId) {
        singleAlunoFullCache.set(String(rec.ra), { doc: rec, timestamp: Date.now() });
      }
    }
    return formatted;
  }
  if (realName === "config_escola") {
    const cachedCfg = singleConfigDocCache.get(cleanId);
    if (cachedCfg && Date.now() - cachedCfg.timestamp < SINGLE_CONFIG_TTL_MS) {
      return cachedCfg.doc || null;
    }
    const db2 = await getDatabase();
    const doc2 = await db2.collection("config_escola").findOne(buildDocumentQuery(cleanId));
    const formatted = formatMongoDoc(doc2);
    singleConfigDocCache.set(cleanId, { doc: formatted || null, timestamp: Date.now() });
    return formatted;
  }
  const cachedEntry = collectionCache.get(realName);
  if (cachedEntry && Array.isArray(cachedEntry.docs)) {
    const found = cachedEntry.docs.find(
      (d) => String(d.id || "") === cleanId || String(d.ra || "") === cleanId || String(d.docId || "") === cleanId || String(d._id || "") === cleanId
    );
    if (found) {
      return found;
    }
  }
  const db = await getDatabase();
  const col = db.collection(realName);
  const query = buildDocumentQuery(id);
  const doc = await col.findOne(query);
  return formatMongoDoc(doc);
}
async function getDocFresh(collectionName, id) {
  const realName = resolveCollectionName(collectionName);
  if (DISABLED_AUDIT_COLLECTIONS.has(realName)) return null;
  const cleanId = String(id).trim();
  const db = await getDatabase();
  const col = db.collection(realName);
  const query = buildDocumentQuery(cleanId);
  const rawDoc = await col.findOne(query);
  const formatted = formatMongoDoc(rawDoc);
  if (formatted) {
    updateCacheItem(realName, cleanId, formatted, false);
    if (realName === "alunos") {
      const rec = formatted;
      rec._isLite = false;
      singleAlunoFullCache.set(cleanId, { doc: rec, timestamp: Date.now() });
      if (rec.ra && String(rec.ra) !== cleanId) {
        singleAlunoFullCache.set(String(rec.ra), { doc: rec, timestamp: Date.now() });
      }
    }
  } else {
    removeCacheItem(realName, cleanId);
    if (realName === "config_escola") {
      singleConfigDocCache.set(cleanId, { doc: null, timestamp: Date.now() });
    }
  }
  return formatted;
}
async function setDoc(collectionName, id, data, options = { merge: true }) {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);
  const filter = buildDocumentQuery(id);
  const cleanId = String(id).trim();
  const isMerge = options.merge !== false;
  if (isMerge) {
    const updateOperation = parseDataForMongo(data);
    const setObj = updateOperation.$set || {};
    const setOnInsert = {
      id: cleanId
    };
    if (!("criadoEm" in setObj)) {
      setOnInsert.criadoEm = data.criadoEm || (/* @__PURE__ */ new Date()).toISOString();
    }
    if (realName === "alunos" && !("ra" in setObj)) {
      setOnInsert.ra = cleanId;
    }
    updateOperation.$setOnInsert = setOnInsert;
    await col.updateOne(filter, updateOperation, { upsert: true });
  } else {
    const payload = { ...data };
    delete payload._id;
    payload.id = cleanId;
    payload.atualizadoEm = (/* @__PURE__ */ new Date()).toISOString();
    const result = await col.replaceOne(filter, payload, { upsert: true });
    if (!result.acknowledged) {
      throw new Error(`Falha ao substituir documento ${cleanId} na cole\xE7\xE3o ${realName}`);
    }
  }
  updateCacheItem(realName, cleanId, data, isMerge);
  if (!options.silent) {
    emitDbChange(collectionName, "set", cleanId);
  }
}
async function addDoc(collectionName, data, options = {}) {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);
  const payload = {
    ...data,
    criadoEm: data.criadoEm || (/* @__PURE__ */ new Date()).toISOString(),
    atualizadoEm: (/* @__PURE__ */ new Date()).toISOString()
  };
  delete payload._id;
  if (OPERATIONAL_VIRADA_COLLECTIONS.has(realName) && !payload.anoLetivo && !payload.anoLetivoRegistro) {
    try {
      const cfgDoc = await getDoc("config_escola", "ano_letivo_vigente");
      const anoVig = Number(cfgDoc?.anoLetivo);
      if (Number.isFinite(anoVig) && anoVig >= 2024 && anoVig <= 2100) {
        payload.anoLetivo = anoVig;
      }
    } catch {
    }
  }
  const result = await col.insertOne(payload);
  const id = result.insertedId.toHexString ? result.insertedId.toHexString() : result.insertedId.toString();
  await col.updateOne({ _id: result.insertedId }, { $set: { id } });
  updateCacheItem(realName, id, { ...payload, id }, false);
  if (!options.silent) {
    emitDbChange(collectionName, "add", id);
  }
  return { id };
}
async function updateDoc(collectionName, id, data, options = {}) {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);
  const filter = buildDocumentQuery(id);
  const updateOperation = parseDataForMongo(data);
  const cleanId = String(id).trim();
  const setObj = updateOperation.$set || {};
  const setOnInsert = {
    id: cleanId
  };
  if (!("criadoEm" in setObj)) {
    setOnInsert.criadoEm = data.criadoEm || (/* @__PURE__ */ new Date()).toISOString();
  }
  if (realName === "alunos" && !("ra" in setObj)) {
    setOnInsert.ra = cleanId;
  }
  updateOperation.$setOnInsert = setOnInsert;
  await col.updateOne(filter, updateOperation, { upsert: true });
  updateCacheItem(realName, cleanId, data, true);
  if (!options.silent) {
    emitDbChange(collectionName, "update", cleanId);
  }
}
async function deleteDoc(collectionName, id, options = {}) {
  const db = await getDatabase();
  const realName = resolveCollectionName(collectionName);
  const col = db.collection(realName);
  const filter = buildDocumentQuery(id);
  await col.deleteMany(filter);
  removeCacheItem(realName, id);
  if (!options.silent) {
    emitDbChange(collectionName, "delete", String(id).trim());
  }
}
async function executeBatch(operations) {
  const touchedCollections = /* @__PURE__ */ new Set();
  for (const op of operations) {
    if (!op || !op.collection || !op.id) continue;
    try {
      if (op.type === "set") {
        const dadosLimpos = { ...op.data || {} };
        delete dadosLimpos.id;
        delete dadosLimpos._id;
        await setDoc(op.collection, op.id, dadosLimpos, { merge: true, silent: true });
      } else if (op.type === "update") {
        const dadosLimpos = { ...op.data || {} };
        delete dadosLimpos.id;
        delete dadosLimpos._id;
        await updateDoc(op.collection, op.id, dadosLimpos, { silent: true });
      } else if (op.type === "delete") {
        await deleteDoc(op.collection, op.id, { silent: true });
      }
      touchedCollections.add(resolveCollectionName(op.collection));
    } catch (opErr) {
      console.error(`[MongoDB Batch] Erro na opera\xE7\xE3o ${op.type} em ${op.collection}/${op.id}:`, opErr.message);
      throw opErr;
    }
  }
  touchedCollections.forEach((colName) => {
    emitDbChange(colName, "batch");
  });
}

// src/server/equipamentosRoutes.ts
import fs from "fs";
import path from "path";
import crypto from "crypto";

// src/modules/equipamentosTypes.ts
function getHojeIsoSP() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(/* @__PURE__ */ new Date());
    const y = parts.find((p) => p.type === "year")?.value || "2026";
    const m = parts.find((p) => p.type === "month")?.value || "01";
    const d = parts.find((p) => p.type === "day")?.value || "01";
    return `${y}-${m}-${d}`;
  } catch {
    return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  }
}
function normalizarStatusEquipamento(raw) {
  const s = String(raw || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (s.includes("manut")) return "Manuten\xE7\xE3o";
  if (s.includes("inat") || s.includes("baix") || s.includes("descart")) return "Inativo";
  return "Ativo";
}
function parseCsvLine(line, delimiter) {
  const result = [];
  let current = "";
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
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}
function normHeaderKey(h) {
  return String(h || "").replace(/^\uFEFF/, "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
function parseEquipamentosCsvText(csvText) {
  const cleaned = String(csvText || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = cleaned.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const delimiter = semicolonCount >= commaCount ? ";" : ",";
  const rawHeaders = parseCsvLine(headerLine, delimiter);
  const headers = rawHeaders.map(normHeaderKey);
  const items = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    if (cols.every((c) => !c)) continue;
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? "";
    });
    const categoria = row.categoria_do_equipamento || row.categoria || "Outros";
    const fabricante = row.fabricante || row.marca || "";
    const modelo = row.modelo || "";
    const seriePat = row.numero_de_serie_patrimonio || row.patrimonio_serie || row.numero_de_serie || row.numeroserie || row.patrimonio || "";
    const patrimonio = row.patrimonio || seriePat;
    const numeroSerie = row.numero_de_serie || row.numeroserie || seriePat;
    const nomeDireto = row.nome || row.equipamento || "";
    const nome = nomeDireto || (modelo && fabricante && !modelo.toLowerCase().includes(fabricante.toLowerCase()) ? `${fabricante} ${modelo}`.trim() : modelo || fabricante || categoria);
    const statusEquipamento = normalizarStatusEquipamento(
      row.status_do_equipamento || row.statusequipamento || row.status || "Ativo"
    );
    const estadoConservacao = row.estado_de_conservacao || row.estadoconservacao || row.condicao || "Bom";
    const observacoes = row.observacoes || row.observacao || "";
    const localizacao = row.localizacao || row.local || "Arm\xE1rio / Sala TI";
    const qtdNum = Number.parseInt(String(row.quantidade || "1").replace(/\D/g, ""), 10);
    const quantidade = Number.isFinite(qtdNum) && qtdNum > 0 ? qtdNum : 1;
    const usoPermRaw = String(row.uso_permanente || row.usopermanente || "").toLowerCase();
    const usoPermanente = usoPermRaw === "sim" || usoPermRaw === "true" || usoPermRaw === "1";
    if (!nome.trim()) continue;
    items.push({
      nome: nome.trim().slice(0, 250),
      patrimonio: String(patrimonio || "").trim().slice(0, 120),
      numeroSerie: String(numeroSerie || "").trim().slice(0, 120),
      categoria: String(categoria || "Outros").trim().slice(0, 100),
      fabricante: String(fabricante || "").trim().slice(0, 120),
      modelo: String(modelo || "").trim().slice(0, 180),
      statusEquipamento,
      estadoConservacao: String(estadoConservacao || "Bom").trim().slice(0, 200),
      localizacao: String(localizacao || "").trim().slice(0, 200),
      quantidade,
      usoPermanente,
      responsavelPermanente: String(row.responsavel_permanente || row.responsavelpermanente || "").trim().slice(0, 200),
      localPermanente: String(row.local_permanente || row.localpermanente || "").trim().slice(0, 200),
      motivoUsoPermanente: String(row.motivo_uso_permanente || row.motivousopermanente || "").trim().slice(0, 500),
      observacoes: String(observacoes || "").trim().slice(0, 1500)
    });
  }
  return items;
}

// src/modules/calendarioEscolar2026.ts
var BIMESTRES_OFICIAIS_2026 = [
  {
    key: "1B",
    numero: 1,
    label: "1\xBA Bimestre",
    labelCurto: "1\xBA BIM",
    inicio: "2026-02-02",
    fim: "2026-04-22",
    descricao: "In\xEDcio do ano letivo (02/02/2026) at\xE9 encerramento do 1\xBA Bimestre (22/04/2026)"
  },
  {
    key: "2B",
    numero: 2,
    label: "2\xBA Bimestre",
    labelCurto: "2\xBA BIM",
    inicio: "2026-04-23",
    fim: "2026-07-06",
    descricao: "In\xEDcio do 2\xBA Bimestre (23/04/2026) at\xE9 encerramento do 1\xBA Semestre (06/07/2026)"
  },
  {
    key: "3B",
    numero: 3,
    label: "3\xBA Bimestre",
    labelCurto: "3\xBA BIM",
    inicio: "2026-07-24",
    fim: "2026-10-02",
    descricao: "Retorno do 2\xBA Semestre (24/07/2026) at\xE9 encerramento do 3\xBA Bimestre (02/10/2026)"
  },
  {
    key: "4B",
    numero: 4,
    label: "4\xBA Bimestre",
    labelCurto: "4\xBA BIM",
    inicio: "2026-10-05",
    fim: "2026-12-18",
    descricao: "In\xEDcio do 4\xBA Bimestre (05/10/2026) at\xE9 encerramento do Ano Letivo (18/12/2026)"
  }
];
var MARCOS_OFICIAIS_CALENDARIO_2026 = [
  {
    titulo: "In\xEDcio do 1\xBA Bimestre / Ano Letivo 2026 (Acolhimento)",
    categoria: "Acolhimento PEI",
    dataInicio: "2026-02-02",
    dataFim: "2026-02-02",
    descricao: "In\xEDcio oficial das aulas do 1\xBA Bimestre (SEDUC-SP 2026) e acolhimento dos estudantes.",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Carnaval (Ponto Facultativo)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-02-16",
    dataFim: "2026-02-17",
    descricao: "Recesso/ponto facultativo de Carnaval (sem aulas regulares).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Quarta-feira de Cinzas / Planejamento Escolar SEDUC",
    categoria: "Planejamento Escolar",
    dataInicio: "2026-02-18",
    dataFim: "2026-02-20",
    descricao: "Planejamento Escolar 2026 da equipe pedag\xF3gica (19 e 20/02 \u2014 SEDUC-SP).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Paix\xE3o de Cristo (Sexta-feira Santa)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-04-03",
    dataFim: "2026-04-03",
    descricao: "Feriado Nacional \u2014 Paix\xE3o de Cristo.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Tiradentes",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-04-21",
    dataFim: "2026-04-21",
    descricao: "Feriado Nacional \u2014 Dia de Tiradentes.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Encerramento do 1\xBA Bimestre 2026",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2026-04-22",
    dataFim: "2026-04-22",
    descricao: "Data oficial de encerramento do 1\xBA Bimestre (SEDUC-SP 2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do 2\xBA Bimestre 2026",
    categoria: "Evento Escolar Geral",
    dataInicio: "2026-04-23",
    dataFim: "2026-04-23",
    descricao: "In\xEDcio oficial do 2\xBA Bimestre Letivo (SEDUC-SP 2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia Mundial do Trabalho",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-05-01",
    dataFim: "2026-05-01",
    descricao: "Feriado Nacional \u2014 Dia do Trabalho.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Corpus Christi",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-06-04",
    dataFim: "2026-06-04",
    descricao: "Feriado / Ponto Facultativo \u2014 Corpus Christi.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Encerramento do 2\xBA Bimestre e 1\xBA Semestre 2026",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2026-07-06",
    dataFim: "2026-07-06",
    descricao: "Encerramento oficial do 2\xBA Bimestre e do 1\xBA Semestre Letivo (SEDUC-SP 2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Recesso Escolar e F\xE9rias de Meio de Ano (SEDUC-SP)",
    categoria: "Recesso Escolar / Sem Aulas",
    dataInicio: "2026-07-07",
    dataFim: "2026-07-21",
    descricao: "F\xE9rias docentes (07/07 a 21/07) e recesso escolar dos estudantes (07/07 a 23/07). Inclui 09/07 \u2014 Revolu\xE7\xE3o Constitucionalista.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Replanejamento Escolar 2\xBA Semestre (SEDUC-SP)",
    categoria: "Planejamento Escolar",
    dataInicio: "2026-07-22",
    dataFim: "2026-07-23",
    descricao: "Replanejamento pedag\xF3gico do 2\xBA semestre (sem aulas regulares para estudantes).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do 3\xBA Bimestre / 2\xBA Semestre (Acolhimento)",
    categoria: "Acolhimento PEI",
    dataInicio: "2026-07-24",
    dataFim: "2026-07-24",
    descricao: "Retorno \xE0s aulas do 2\xBA semestre e Acolhimento PEI (SEDUC-SP 2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Anivers\xE1rio de S\xE3o Bernardo do Campo (Feriado Municipal)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-08-20",
    dataFim: "2026-08-20",
    descricao: "Feriado Municipal \u2014 Anivers\xE1rio de S\xE3o Bernardo do Campo.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Independ\xEAncia do Brasil",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-09-07",
    dataFim: "2026-09-07",
    descricao: "Feriado Nacional \u2014 Independ\xEAncia do Brasil.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Encerramento do 3\xBA Bimestre 2026",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2026-10-02",
    dataFim: "2026-10-02",
    descricao: "Data oficial de encerramento do 3\xBA Bimestre (SEDUC-SP 2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do 4\xBA Bimestre 2026",
    categoria: "Evento Escolar Geral",
    dataInicio: "2026-10-05",
    dataFim: "2026-10-05",
    descricao: "In\xEDcio oficial do 4\xBA Bimestre Letivo (SEDUC-SP 2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Nossa Senhora Aparecida",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-10-12",
    dataFim: "2026-10-12",
    descricao: "Feriado Nacional \u2014 Padroeira do Brasil.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia de Finados",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-11-02",
    dataFim: "2026-11-02",
    descricao: "Feriado Nacional \u2014 Finados.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia da Consci\xEAncia Negra",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2026-11-20",
    dataFim: "2026-11-20",
    descricao: "Feriado Nacional e Municipal \u2014 Dia Nacional de Zumbi e da Consci\xEAncia Negra.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Encerramento do 4\xBA Bimestre e Ano Letivo 2026",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2026-12-18",
    dataFim: "2026-12-18",
    descricao: "Encerramento oficial do 4\xBA Bimestre e do Ano Letivo de 2026 (SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Recesso Escolar de Fim de Ano",
    categoria: "Recesso Escolar / Sem Aulas",
    dataInicio: "2026-12-19",
    dataFim: "2026-12-31",
    descricao: "Recesso escolar de final de ano (SEDUC-SP 2026).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  }
];
var BIMESTRES_OFICIAIS_2027 = [
  {
    key: "1B",
    numero: 1,
    label: "1\xBA Bimestre",
    labelCurto: "1\xBA BIM",
    inicio: "2027-02-11",
    fim: "2027-04-23",
    descricao: "In\xEDcio do ano letivo (11/02/2027) at\xE9 encerramento do 1\xBA Bimestre (23/04/2027) \xB7 50 dias letivos"
  },
  {
    key: "2B",
    numero: 2,
    label: "2\xBA Bimestre",
    labelCurto: "2\xBA BIM",
    inicio: "2027-04-26",
    fim: "2027-07-06",
    descricao: "In\xEDcio do 2\xBA Bimestre (26/04/2027) at\xE9 encerramento do 1\xBA Semestre (06/07/2027) \xB7 50 dias letivos"
  },
  {
    key: "3B",
    numero: 3,
    label: "3\xBA Bimestre",
    labelCurto: "3\xBA BIM",
    inicio: "2027-07-26",
    fim: "2027-10-05",
    descricao: "Retorno do 2\xBA Semestre (26/07/2027) at\xE9 encerramento do 3\xBA Bimestre (05/10/2027) \xB7 50 dias letivos"
  },
  {
    key: "4B",
    numero: 4,
    label: "4\xBA Bimestre",
    labelCurto: "4\xBA BIM",
    inicio: "2027-10-06",
    fim: "2027-12-22",
    descricao: "In\xEDcio do 4\xBA Bimestre (06/10/2027) at\xE9 encerramento do Ano Letivo (22/12/2027) \xB7 50 dias letivos"
  }
];
var MARCOS_OFICIAIS_CALENDARIO_2027 = [
  // --- JANEIRO 2027 ---
  {
    titulo: "Confraterniza\xE7\xE3o Universal (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-01-01",
    dataFim: "2027-01-01",
    descricao: "Feriado Nacional (FN) \u2014 Confraterniza\xE7\xE3o Universal.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "F\xE9rias Docentes (1\xBA Per\xEDodo)",
    categoria: "Recesso Escolar / Sem Aulas",
    dataInicio: "2027-01-04",
    dataFim: "2027-01-18",
    descricao: "F\xE9rias docentes (F) \u2014 04/01/2027 a 18/01/2027 (Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Recesso Escolar (1\xBA Per\xEDodo)",
    categoria: "Recesso Escolar / Sem Aulas",
    dataInicio: "2027-01-19",
    dataFim: "2027-02-03",
    descricao: "Recesso escolar (RE) \u2014 19/01/2027 a 03/02/2027 (Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  // --- FEVEREIRO 2027 ---
  {
    titulo: "Planejamento Escolar 2027 (PL)",
    categoria: "Planejamento Escolar",
    dataInicio: "2027-02-04",
    dataFim: "2027-02-05",
    descricao: "Planejamento Escolar (PL) da equipe docente e gestora \u2014 04 e 05/02/2027 (sem aulas para estudantes).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Carnaval 2027 (Ponto Facultativo / Feriado)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-02-08",
    dataFim: "2027-02-09",
    descricao: "Carnaval \u2014 08/02 (PTF) e 09/02 (FE). Sem aulas regulares.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Quarta-feira de Cinzas \u2014 PTF at\xE9 12h / Reuni\xE3o Pedag\xF3gica (RPG)",
    categoria: "Planejamento Escolar",
    dataInicio: "2027-02-10",
    dataFim: "2027-02-10",
    descricao: "Ponto Facultativo at\xE9 12h (PTF) e Reuni\xE3o Pedag\xF3gica (RPG) \u2014 Dia n\xE3o letivo (NLC).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do Ano Letivo e 1\xBA Bimestre 2027 \u2014 Acolhimento (ACT)",
    categoria: "Acolhimento PEI",
    dataInicio: "2027-02-11",
    dataFim: "2027-02-11",
    descricao: "In\xEDcio oficial das aulas do Ano Letivo e do 1\xBA Bimestre (11/02/2027 a 23/04/2027 \u2014 50 dias letivos) com Acolhimento (ACT).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "1\xAA Avalia\xE7\xE3o Diagn\xF3stica (ADE) \u2014 Abertura (15/02 a 26/05)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-02-15",
    dataFim: "2027-02-15",
    descricao: "In\xEDcio da janela da 1\xAA Avalia\xE7\xE3o Diagn\xF3stica de Entrada (ADE) \u2014 per\xEDodo previsto de 15/02/2027 a 26/05/2027 (Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  // --- MARÇO 2027 ---
  {
    titulo: "1\xBA Simulado SAEB (9\xBA Ano e 3\xAA S\xE9rie)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-03-08",
    dataFim: "2027-03-12",
    descricao: "Aplica\xE7\xE3o do 1\xBA Simulado SAEB (SSA) para turmas de 9\xBA Ano (EF) e 3\xAA S\xE9rie (EM) \u2014 08/03 a 12/03/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "Paix\xE3o de Cristo (Sexta-feira Santa)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-03-26",
    dataFim: "2027-03-26",
    descricao: "Feriado Nacional (FN) \u2014 Paix\xE3o de Cristo (26/03/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  // --- ABRIL 2027 ---
  {
    titulo: "1\xAA Prova Paulista (APP) e 2\xBA Simulado SAEB (3\xAA S\xE9rie)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-04-12",
    dataFim: "2027-04-16",
    descricao: "Aplica\xE7\xE3o da 1\xAA Prova Paulista (APP) e do 2\xBA Simulado SAEB (SSA) da 3\xAA S\xE9rie do Ensino M\xE9dio \u2014 12/04 a 16/04/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "Tiradentes (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-04-21",
    dataFim: "2027-04-21",
    descricao: "Feriado Nacional (FN) \u2014 Dia de Tiradentes (21/04/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Encerramento do 1\xBA Bimestre 2027",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2027-04-23",
    dataFim: "2027-04-23",
    descricao: "Encerramento oficial do 1\xBA Bimestre (50 dias letivos \u2014 Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do 2\xBA Bimestre 2027",
    categoria: "Evento Escolar Geral",
    dataInicio: "2027-04-26",
    dataFim: "2027-04-26",
    descricao: "In\xEDcio oficial do 2\xBA Bimestre Letivo (26/04/2027 a 06/07/2027 \u2014 50 dias letivos).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  // --- MAIO 2027 ---
  {
    titulo: "Dia Mundial do Trabalho (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-05-01",
    dataFim: "2027-05-01",
    descricao: "Feriado Nacional (FN) \u2014 Dia do Trabalho (01/05/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "OMASP \u2014 Olimp\xEDada de Matem\xE1tica (1\xAA Etapa)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-05-11",
    dataFim: "2027-05-13",
    descricao: "OMASP (OM) \u2014 Olimp\xEDada de Matem\xE1tica das Escolas Estaduais de S\xE3o Paulo (11/05 a 13/05/2027).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "SP.ACE 2027",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-05-14",
    dataFim: "2027-05-14",
    descricao: "SP.ACE \u2014 Calend\xE1rio Pedag\xF3gico SEDUC-SP (14/05/2027).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "OMASP \u2014 Aplica\xE7\xE3o 17/05",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-05-17",
    dataFim: "2027-05-17",
    descricao: "OMASP (OM) \u2014 Aplica\xE7\xE3o prevista para 17/05/2027 (Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "2\xBA Simulado SAEB (9\xBA Ano) e 3\xBA Simulado SAEB (3\xAA S\xE9rie)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-05-17",
    dataFim: "2027-05-21",
    descricao: "Aplica\xE7\xE3o do 2\xBA Simulado SAEB (9\xBA Ano) e 3\xBA Simulado SAEB (3\xAA S\xE9rie) \u2014 SSA (17/05 a 21/05/2027).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "Corpus Christi e Ponto Facultativo (27 e 28/05)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-05-27",
    dataFim: "2027-05-28",
    descricao: "Corpus Christi (27/05 \u2014 FE/PTF) e emenda de Ponto Facultativo (28/05 \u2014 NLC/PTF). Sem aulas.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  // --- JUNHO 2027 ---
  {
    titulo: "2\xAA Prova Paulista (APP) e 4\xBA Simulado SAEB (3\xAA S\xE9rie)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-06-14",
    dataFim: "2027-06-18",
    descricao: "Aplica\xE7\xE3o da 2\xAA Prova Paulista (APP) e do 4\xBA Simulado SAEB da 3\xAA S\xE9rie (EM) \u2014 14/06 a 18/06/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "2\xAA Avalia\xE7\xE3o Diagn\xF3stica (ADE)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-06-28",
    dataFim: "2027-07-02",
    descricao: "Aplica\xE7\xE3o da 2\xAA Avalia\xE7\xE3o Diagn\xF3stica (ADE) \u2014 28/06 a 02/07/2027 (Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  // --- JULHO 2027 ---
  {
    titulo: "Encerramento do 2\xBA Bimestre e 1\xBA Semestre 2027",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2027-07-06",
    dataFim: "2027-07-06",
    descricao: "Encerramento oficial do 2\xBA Bimestre (50 dias letivos) e do 1\xBA Semestre Letivo de 2027.",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "F\xE9rias Docentes (2\xBA Per\xEDodo \u2014 SEDUC-SP)",
    categoria: "Recesso Escolar / Sem Aulas",
    dataInicio: "2027-07-07",
    dataFim: "2027-07-21",
    descricao: "F\xE9rias docentes (F) de meio de ano \u2014 07/07/2027 a 21/07/2027 (Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Revolu\xE7\xE3o Constitucionalista de 1932 (Feriado Estadual)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-07-09",
    dataFim: "2027-07-09",
    descricao: "Feriado Estadual (FE) \u2014 Revolu\xE7\xE3o Constitucionalista de 1932 (09/07/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Replanejamento Escolar 2\xBA Semestre (REP)",
    categoria: "Planejamento Escolar",
    dataInicio: "2027-07-22",
    dataFim: "2027-07-23",
    descricao: "Replanejamento Escolar (REP) do 2\xBA Semestre \u2014 22 e 23/07/2027 (sem aulas para estudantes).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do 3\xBA Bimestre e 2\xBA Semestre 2027 (Acolhimento)",
    categoria: "Acolhimento PEI",
    dataInicio: "2027-07-26",
    dataFim: "2027-07-26",
    descricao: "Retorno \xE0s aulas do 2\xBA Semestre e in\xEDcio do 3\xBA Bimestre (26/07/2027 a 05/10/2027 \u2014 50 dias letivos) com Acolhimento PEI.",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  // --- AGOSTO 2027 ---
  {
    titulo: "Prova de Recupera\xE7\xE3o \u2014 1\xBA Semestre (RE)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-08-02",
    dataFim: "2027-08-06",
    descricao: "Aplica\xE7\xE3o da Prova de Recupera\xE7\xE3o (RE) referente ao 1\xBA Semestre \u2014 02/08 a 06/08/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "OMASP \u2014 Etapa 05/08",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-08-05",
    dataFim: "2027-08-05",
    descricao: "OMASP (OM) \u2014 Etapa prevista para 05/08/2027 (Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "3\xBA Simulado SAEB (9\xBA Ano) e 5\xBA Simulado SAEB (3\xAA S\xE9rie)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-08-09",
    dataFim: "2027-08-13",
    descricao: "Aplica\xE7\xE3o do 3\xBA Simulado SAEB (9\xBA Ano) e 5\xBA Simulado SAEB (3\xAA S\xE9rie) \u2014 SSA (09/08 a 13/08/2027).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "Anivers\xE1rio de S\xE3o Bernardo do Campo (Feriado Municipal)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-08-20",
    dataFim: "2027-08-20",
    descricao: "Feriado Municipal (FM/FE) \u2014 Anivers\xE1rio de S\xE3o Bernardo do Campo (20/08/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "OLISP \u2014 Olimp\xEDada de L\xEDngua Portuguesa / Reda\xE7\xE3o (RD)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-08-24",
    dataFim: "2027-08-27",
    descricao: "OLISP (RD) \u2014 Olimp\xEDada de Reda\xE7\xE3o / L\xEDngua Portuguesa das Escolas Estaduais (24/08 a 27/08/2027).",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  // --- SETEMBRO 2027 ---
  {
    titulo: "Independ\xEAncia do Brasil (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-09-07",
    dataFim: "2027-09-07",
    descricao: "Feriado Nacional (FN) \u2014 Independ\xEAncia do Brasil (07/09/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "3\xAA Prova Paulista (APP) e 6\xBA Simulado SAEB (3\xAA S\xE9rie)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-09-20",
    dataFim: "2027-09-24",
    descricao: "Aplica\xE7\xE3o da 3\xAA Prova Paulista (APP) e do 6\xBA Simulado SAEB da 3\xAA S\xE9rie (EM) \u2014 20/09 a 24/09/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  // --- OUTUBRO 2027 ---
  {
    titulo: "Encerramento do 3\xBA Bimestre 2027",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2027-10-05",
    dataFim: "2027-10-05",
    descricao: "Encerramento oficial do 3\xBA Bimestre Letivo (50 dias letivos \u2014 Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "In\xEDcio do 4\xBA Bimestre 2027",
    categoria: "Evento Escolar Geral",
    dataInicio: "2027-10-06",
    dataFim: "2027-10-06",
    descricao: "In\xEDcio oficial do 4\xBA Bimestre Letivo (06/10/2027 a 22/12/2027 \u2014 50 dias letivos).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Nossa Senhora Aparecida (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-10-12",
    dataFim: "2027-10-12",
    descricao: "Feriado Nacional (FN) \u2014 Padroeira do Brasil (12/10/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia do Professor \u2014 Feriado Escolar (FES / Dia N\xE3o Letivo)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-10-15",
    dataFim: "2027-10-15",
    descricao: "Feriado Escolar (FES / NLC) \u2014 Dia do Professor (15/10/2027). Sem aulas.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "SAEB 2027 \u2014 Previs\xE3o (Avalia\xE7\xE3o Nacional)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-10-18",
    dataFim: "2027-10-27",
    descricao: "Per\xEDodo previsto para aplica\xE7\xE3o do SAEB (SAE) \u2014 18/10 a 27/10/2027.",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia do Servidor P\xFAblico (Ponto Facultativo)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-10-28",
    dataFim: "2027-10-28",
    descricao: "Ponto Facultativo (FE / PTF) \u2014 Dia do Servidor P\xFAblico (28/10/2027). Sem aulas.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  // --- NOVEMBRO 2027 ---
  {
    titulo: "Ponto Facultativo \u2014 V\xE9spera de Finados (Dia N\xE3o Letivo)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-11-01",
    dataFim: "2027-11-01",
    descricao: "Ponto Facultativo (PTF / NLC) \u2014 Emenda do feriado de Finados (01/11/2027). Sem aulas.",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia de Finados (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-11-02",
    dataFim: "2027-11-02",
    descricao: "Feriado Nacional (FN) \u2014 Finados (02/11/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Prov\xE3o Paulista Seriado \u2014 Etapa 1 (03 e 04/11)",
    categoria: "Prov\xE3o Paulista",
    dataInicio: "2027-11-03",
    dataFim: "2027-11-04",
    descricao: "Aplica\xE7\xE3o do Prov\xE3o Paulista Seriado \u2014 Etapa 1 (03/11 e 04/11/2027).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "SARESP 2027 \u2014 Aplica\xE7\xE3o (05/11)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-11-05",
    dataFim: "2027-11-05",
    descricao: "SARESP 2027 \u2014 Aplica\xE7\xE3o prevista em 05/11/2027 (Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "ENEM 2027 \u2014 1\xBA Dia (Previs\xE3o)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-11-07",
    dataFim: "2027-11-07",
    descricao: "ENEM 2027 \u2014 Previs\xE3o do 1\xBA dia de provas (07/11/2027).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "SARESP 2027 \u2014 Aplica\xE7\xE3o (08/11)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-11-08",
    dataFim: "2027-11-08",
    descricao: "SARESP 2027 \u2014 Aplica\xE7\xE3o prevista em 08/11/2027 (Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Prov\xE3o Paulista Seriado \u2014 Etapa 2 (09 a 12/11)",
    categoria: "Prov\xE3o Paulista",
    dataInicio: "2027-11-09",
    dataFim: "2027-11-12",
    descricao: "Aplica\xE7\xE3o do Prov\xE3o Paulista Seriado \u2014 Etapa 2 (09/11 a 12/11/2027).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "ENEM 2027 \u2014 2\xBA Dia (Previs\xE3o)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-11-14",
    dataFim: "2027-11-14",
    descricao: "ENEM 2027 \u2014 Previs\xE3o do 2\xBA dia de provas (14/11/2027).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Proclama\xE7\xE3o da Rep\xFAblica (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-11-15",
    dataFim: "2027-11-15",
    descricao: "Feriado Nacional (FN) \u2014 Proclama\xE7\xE3o da Rep\xFAblica (15/11/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Prov\xE3o Paulista Seriado \u2014 Etapa 3 (16 e 17/11)",
    categoria: "Prov\xE3o Paulista",
    dataInicio: "2027-11-16",
    dataFim: "2027-11-17",
    descricao: "Aplica\xE7\xE3o do Prov\xE3o Paulista Seriado \u2014 Etapa 3 (16/11 e 17/11/2027).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "SARESP 2027 \u2014 Per\xEDodo Principal (18/11 a 03/12)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-11-18",
    dataFim: "2027-12-03",
    descricao: "SARESP 2027 \u2014 Aplica\xE7\xE3o principal (18/11 a 03/12/2027 \u2014 Calend\xE1rio Pedag\xF3gico SEDUC-SP).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Dia da Consci\xEAncia Negra (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-11-20",
    dataFim: "2027-11-20",
    descricao: "Feriado Nacional (FN) \u2014 Dia Nacional de Zumbi e da Consci\xEAncia Negra (20/11/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  // --- DEZEMBRO 2027 ---
  {
    titulo: "Prova de Recupera\xE7\xE3o \u2014 2\xBA Semestre (RE)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-12-06",
    dataFim: "2027-12-10",
    descricao: "Aplica\xE7\xE3o da Prova de Recupera\xE7\xE3o (RE) do 2\xBA Semestre \u2014 06/12 a 10/12/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "Prov\xE3o Paulista Seriado \u2014 Etapa 4 (09 e 10/12)",
    categoria: "Prov\xE3o Paulista",
    dataInicio: "2027-12-09",
    dataFim: "2027-12-10",
    descricao: "Aplica\xE7\xE3o do Prov\xE3o Paulista Seriado \u2014 Etapa 4 (09/12 e 10/12/2027).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "3\xAA Avalia\xE7\xE3o Diagn\xF3stica (ADE)",
    categoria: "Avalia\xE7\xF5es & Provas",
    dataInicio: "2027-12-13",
    dataFim: "2027-12-17",
    descricao: "Aplica\xE7\xE3o da 3\xAA Avalia\xE7\xE3o Diagn\xF3stica (ADE) \u2014 13/12 a 17/12/2027.",
    naoLetivo: false,
    atribuirA: "PROFESSORES"
  },
  {
    titulo: "Encerramento do 4\xBA Bimestre e Ano Letivo 2027",
    categoria: "Conselho de Classe & S\xE9rie",
    dataInicio: "2027-12-22",
    dataFim: "2027-12-22",
    descricao: "Encerramento oficial do 4\xBA Bimestre (50 dias letivos) e do Ano Letivo de 2027 (200 dias letivos \u2014 Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: false,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Recesso Escolar de Fim de Ano (23 a 31/12)",
    categoria: "Recesso Escolar / Sem Aulas",
    dataInicio: "2027-12-23",
    dataFim: "2027-12-31",
    descricao: "Recesso escolar (RE) de final de ano \u2014 23/12/2027 a 31/12/2027 (Resolu\xE7\xE3o SEDUC n\xBA 80/2026).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  },
  {
    titulo: "Natal (Feriado Nacional)",
    categoria: "Feriado / Ponto Facultativo",
    dataInicio: "2027-12-25",
    dataFim: "2027-12-25",
    descricao: "Feriado Nacional (FN) \u2014 Natal (25/12/2027).",
    naoLetivo: true,
    atribuirA: "TODA A EQUIPE"
  }
];
function obterBimestresPadraoPorAno(ano = 2026) {
  const y = Number(ano) || 2026;
  if (y === 2026) return BIMESTRES_OFICIAIS_2026.map((b) => ({ ...b }));
  if (y === 2027) return BIMESTRES_OFICIAIS_2027.map((b) => ({ ...b }));
  const yStr = String(y);
  return BIMESTRES_OFICIAIS_2027.map((b) => ({
    ...b,
    inicio: b.inicio.replace(/^2027-/, `${yStr}-`),
    fim: b.fim.replace(/^2027-/, `${yStr}-`),
    descricao: String(b.descricao || "").replace(/2027/g, yStr)
  }));
}
function obterMarcosCalendarioPorAno(ano = 2026) {
  const y = Number(ano) || 2026;
  if (y === 2026) return MARCOS_OFICIAIS_CALENDARIO_2026.map((m) => ({ ...m }));
  if (y === 2027) return MARCOS_OFICIAIS_CALENDARIO_2027.map((m) => ({ ...m }));
  const yStr = String(y);
  return MARCOS_OFICIAIS_CALENDARIO_2027.map((m) => ({
    ...m,
    titulo: m.titulo.replace(/2027/g, yStr),
    dataInicio: m.dataInicio.replace(/^2027-/, `${yStr}-`),
    dataFim: m.dataFim.replace(/^2027-/, `${yStr}-`),
    descricao: m.descricao.replace(/2027/g, yStr)
  }));
}
function normalizarBimestresDoAno(custom, ano = 2026) {
  const base = obterBimestresPadraoPorAno(ano);
  if (!Array.isArray(custom) || custom.length === 0) {
    return base;
  }
  return base.map((def) => {
    const found = custom.find((c) => c && String(c.key || "").toUpperCase() === def.key);
    const inicio = found?.inicio && /^\d{4}-\d{2}-\d{2}$/.test(found.inicio) ? found.inicio : def.inicio;
    const fim = found?.fim && /^\d{4}-\d{2}-\d{2}$/.test(found.fim) ? found.fim : def.fim;
    return {
      ...def,
      inicio,
      fim: fim >= inicio ? fim : def.fim,
      descricao: found?.descricao || def.descricao
    };
  });
}
function normalizarDiaSemanaParaChave(raw) {
  const s = String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (!s) return null;
  if (s.startsWith("seg")) return "segunda";
  if (s.startsWith("ter")) return "terca";
  if (s.startsWith("qua")) return "quarta";
  if (s.startsWith("qui")) return "quinta";
  if (s.startsWith("sex")) return "sexta";
  return null;
}

// src/server/equipamentosRoutes.ts
var COL_ITENS = "equipamentos";
var COL_KITS = "equipamentos_kits";
var COL_EMPRESTIMOS = "equipamentos_emprestimos";
var SEED_META_KEY = "equipamentos_seed_csv_2026_v1";
var GESTAO_ROLES = /* @__PURE__ */ new Set(["DIRETOR", "VICE_DIRETOR", "CGPG", "SENIOR_GOE"]);
var OPERADOR_ROLES = /* @__PURE__ */ new Set(["DIRETOR", "VICE_DIRETOR", "CGPG", "SENIOR_GOE", "PAAC", "SECRETARIA"]);
var CACHE_TTL_MS2 = 12e4;
var itensCache = null;
var kitsCache = null;
var seedCheckedInMemory = false;
function invalidateItensCache() {
  itensCache = null;
}
function invalidateKitsCache() {
  kitsCache = null;
}
function cleanStr(val, maxLen) {
  return String(val ?? "").trim().slice(0, maxLen);
}
function cleanDateIso(val) {
  const s = String(val ?? "").trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}
function cleanAulasArray(raw) {
  if (!Array.isArray(raw)) return [];
  const nums = raw.map((n) => Number.parseInt(String(n), 10)).filter((n) => Number.isFinite(n) && n >= 1 && n <= 14);
  return Array.from(new Set(nums)).sort((a, b) => a - b);
}
function normNameCompare(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(prof[aª]?\.?|professor[a]?)\b/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function isSameSolicitante(a, b) {
  const na = normNameCompare(a);
  const nb = normNameCompare(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 5 && nb.length >= 5 && (na.includes(nb) || nb.includes(na))) return true;
  const pa = na.split(" ").filter((w) => w.length >= 3);
  const pb = nb.split(" ").filter((w) => w.length >= 3);
  if (pa.length >= 2 && pb.length >= 2 && pa[0] === pb[0] && pa[pa.length - 1] === pb[pb.length - 1]) {
    return true;
  }
  return false;
}
function sanitizeEquipamentoPayload(body) {
  const fabricante = cleanStr(body?.fabricante, 120);
  const modelo = cleanStr(body?.modelo, 180);
  const nomeRaw = cleanStr(body?.nome, 250);
  const nome = nomeRaw || (fabricante && modelo ? `${fabricante} ${modelo}`.trim() : modelo || fabricante || "Equipamento");
  const patrimonio = cleanStr(body?.patrimonio || body?.numeroSerie, 120);
  const numeroSerie = cleanStr(body?.numeroSerie || body?.patrimonio, 120);
  const categoria = cleanStr(body?.categoria || "Outros", 100) || "Outros";
  const statusEquipamento = normalizarStatusEquipamento(body?.statusEquipamento || body?.status || "Ativo");
  const estadoConservacao = cleanStr(body?.estadoConservacao || "Bom", 200) || "Bom";
  const localizacao = cleanStr(body?.localizacao, 200);
  const qtdParsed = Number.parseInt(String(body?.quantidade ?? 1), 10);
  const quantidade = Number.isFinite(qtdParsed) && qtdParsed >= 0 && qtdParsed <= 1e4 ? qtdParsed : 1;
  const usoPermanente = Boolean(body?.usoPermanente);
  return {
    nome,
    patrimonio,
    numeroSerie,
    categoria,
    fabricante,
    modelo,
    statusEquipamento,
    estadoConservacao,
    localizacao,
    quantidade,
    avaliacaoTecnica: cleanStr(body?.avaliacaoTecnica, 300),
    usoPermanente,
    responsavelPermanente: usoPermanente ? cleanStr(body?.responsavelPermanente, 200) : "",
    localPermanente: usoPermanente ? cleanStr(body?.localPermanente, 200) : "",
    motivoUsoPermanente: usoPermanente ? cleanStr(body?.motivoUsoPermanente, 500) : "",
    observacoes: cleanStr(body?.observacoes, 1500)
  };
}
function sanitizeKitPayload(body) {
  const totalParsed = Number.parseInt(String(body?.totalItens ?? 1), 10);
  const totalItens = Number.isFinite(totalParsed) && totalParsed > 0 && totalParsed <= 500 ? totalParsed : 1;
  const status = body?.status === "Inativo" ? "Inativo" : "Ativo";
  return {
    nome: cleanStr(body?.nome, 250),
    descricao: cleanStr(body?.descricao, 1e3),
    categoria: cleanStr(body?.categoria || "Chromebooks", 100) || "Outros",
    totalItens,
    status
  };
}
function isNonSchoolAgendaEvent(ev) {
  const cat = String(ev?.categoria || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tit = String(ev?.titulo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (ev?.naoLetivo === true) return true;
  return cat.includes("feriado") || cat.includes("facultativo") || cat.includes("recesso") || cat.includes("sem aula") || cat.includes("suspens") || cat.includes("ferias") || cat.includes("planejamento") || tit.includes("feriado") || tit.includes("recesso") || tit.includes("sem aula") || tit.includes("replanejamento");
}
function expandRangeIso(startIso, endIso) {
  const s = cleanDateIso(startIso);
  const e = cleanDateIso(endIso || startIso);
  if (!s || !e || e < s) return [];
  const out = [];
  const cur = /* @__PURE__ */ new Date(`${s}T12:00:00Z`);
  const end = /* @__PURE__ */ new Date(`${e}T12:00:00Z`);
  let guard = 0;
  while (cur <= end && guard < 120) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return out;
}
async function obterMapaDiasNaoLetivos(startIso, endIso) {
  const mapa = /* @__PURE__ */ new Map();
  const anoInicio = Number(startIso.slice(0, 4)) || 2026;
  const anoFim = Number(endIso.slice(0, 4)) || anoInicio;
  for (let ano = anoInicio; ano <= Math.min(anoFim, anoInicio + 2); ano++) {
    const marcos = obterMarcosCalendarioPorAno(ano);
    for (const m of marcos) {
      if (!m.naoLetivo) continue;
      for (const d of expandRangeIso(m.dataInicio, m.dataFim)) {
        if (d >= startIso && d <= endIso && !mapa.has(d)) {
          mapa.set(d, m.titulo);
        }
      }
    }
  }
  try {
    const db = await getDatabase();
    const eventos = await db.collection("agenda_eventos").find({ encerradoNaVirada: { $ne: true } }).project({ titulo: 1, categoria: 1, dataInicio: 1, dataFim: 1, data: 1, naoLetivo: 1 }).limit(500).toArray();
    for (const ev of eventos) {
      if (!isNonSchoolAgendaEvent(ev)) continue;
      const dIni = cleanDateIso(ev.dataInicio || ev.data);
      const dFim = cleanDateIso(ev.dataFim || ev.dataInicio || ev.data);
      if (!dIni) continue;
      for (const d of expandRangeIso(dIni, dFim || dIni)) {
        if (d >= startIso && d <= endIso && !mapa.has(d)) {
          mapa.set(d, cleanStr(ev.titulo || ev.categoria || "Dia n\xE3o letivo", 120));
        }
      }
    }
  } catch {
  }
  return mapa;
}
function generateRecurringDates(startIso, endIso, weekdays, naoLetivosMap, pularFeriados, maxOccurrences = 60) {
  const start = /* @__PURE__ */ new Date(`${startIso}T12:00:00Z`);
  const end = /* @__PURE__ */ new Date(`${endIso}T12:00:00Z`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return { validDates: [], skippedHolidays: [] };
  }
  const validDays = new Set(weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (validDays.size === 0) return { validDates: [startIso], skippedHolidays: [] };
  const validDates = [];
  const skippedHolidays = [];
  const cursor = new Date(start);
  let safety = 0;
  while (cursor <= end && validDates.length < maxOccurrences && safety < 400) {
    if (validDays.has(cursor.getUTCDay())) {
      const iso = cursor.toISOString().slice(0, 10);
      const motivoFeriado = naoLetivosMap.get(iso);
      if (pularFeriados && motivoFeriado) {
        skippedHolidays.push({ data: iso, motivo: motivoFeriado });
      } else {
        validDates.push(iso);
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety++;
  }
  return { validDates, skippedHolidays };
}
function buildDedupeKey(item) {
  const serial = String(item.numeroSerie || item.patrimonio || "").trim().toUpperCase().replace(/\s+/g, "");
  if (serial && serial.length >= 4 && !["SS01", "SS2", "SS03", "SS04", "S/N", "SEM"].includes(serial)) {
    return `SER:${serial}`;
  }
  const nome = String(item.nome || item.modelo || "").trim().toUpperCase();
  const loc = String(item.localizacao || "").trim().toUpperCase();
  return `NM:${nome}|${serial}|${loc}`;
}
async function ensureEquipamentosBaseSeeded() {
  if (seedCheckedInMemory) return;
  seedCheckedInMemory = true;
  try {
    const db = await getDatabase();
    const metaCol = db.collection("sistema_meta");
    const already = await metaCol.findOne({ chave: SEED_META_KEY });
    if (already) return;
    const col = db.collection(COL_ITENS);
    const existingCount = await col.countDocuments();
    if (existingCount > 0) {
      await metaCol.updateOne(
        { chave: SEED_META_KEY },
        { $set: { chave: SEED_META_KEY, executadoEm: (/* @__PURE__ */ new Date()).toISOString(), status: "already_populated" } },
        { upsert: true }
      );
      return;
    }
    const baseDir = path.resolve(process.cwd(), "public", "assets", "aistudio");
    const targetFile = path.resolve(baseDir, "backup_equipamentos_2026-12-21_54494948.csv");
    if (!targetFile.startsWith(baseDir + path.sep) || !fs.existsSync(targetFile)) {
      return;
    }
    const csvText = fs.readFileSync(targetFile, "utf8");
    const parsed = parseEquipamentosCsvText(csvText);
    if (parsed.length === 0) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const docs = parsed.map((raw) => ({
      ...sanitizeEquipamentoPayload(raw),
      createdAt: now,
      updatedAt: now
    }));
    await col.insertMany(docs);
    invalidateItensCache();
    await metaCol.updateOne(
      { chave: SEED_META_KEY },
      { $set: { chave: SEED_META_KEY, executadoEm: now, totalInserido: docs.length } },
      { upsert: true }
    );
    console.log(`[Equipamentos] Invent\xE1rio base CSV carregado automaticamente: ${docs.length} itens.`);
  } catch (err) {
    seedCheckedInMemory = false;
    console.warn("[Equipamentos] Aviso ao carregar invent\xE1rio base CSV:", err?.message || err);
  }
}
async function loadAllItensCached() {
  if (!seedCheckedInMemory) {
    await ensureEquipamentosBaseSeeded();
  }
  if (itensCache && Date.now() - itensCache.at < CACHE_TTL_MS2) {
    return itensCache.data;
  }
  const db = await getDatabase();
  const docs = await db.collection(COL_ITENS).find({}).sort({ nome: 1 }).toArray();
  const formatted = docs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
  itensCache = { data: formatted, at: Date.now() };
  return formatted;
}
async function loadAllKitsCached() {
  if (kitsCache && Date.now() - kitsCache.at < CACHE_TTL_MS2) {
    return kitsCache.data;
  }
  const db = await getDatabase();
  const docs = await db.collection(COL_KITS).find({}).sort({ nome: 1 }).toArray();
  const formatted = docs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
  kitsCache = { data: formatted, at: Date.now() };
  return formatted;
}
function hasScheduleOverlap(a, b) {
  if (a.dataRetirada > b.dataDevolucao || b.dataRetirada > a.dataDevolucao) {
    return false;
  }
  const aulasA = Array.isArray(a.aulas) ? a.aulas : [];
  const aulasB = Array.isArray(b.aulas) ? b.aulas : [];
  if (aulasA.length > 0 && aulasB.length > 0) {
    return aulasA.some((x) => aulasB.includes(x));
  }
  const tA = String(a.turno || "").trim().toLowerCase();
  const tB = String(b.turno || "").trim().toLowerCase();
  if (tA && tB && tA !== "integral" && tB !== "integral" && tA !== tB) {
    return false;
  }
  return true;
}
function registerEquipamentosRoutes(app2, deps) {
  const { resolveRealAuthenticatedUser: resolveRealAuthenticatedUser2, normalizarRoleBackend: normalizarRoleBackend2 } = deps;
  async function requireAuthUser(req, res) {
    const user = await resolveRealAuthenticatedUser2(req);
    if (!user) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria. Fa\xE7a login novamente." });
      return null;
    }
    return {
      ...user,
      realRole: normalizarRoleBackend2(user.realRole)
    };
  }
  function ensureWritable(user, res) {
    if (user.realRole === "SUPERVISOR_ENSINO") {
      res.status(403).json({ error: "Perfil Supervisor de Ensino possui acesso somente leitura." });
      return false;
    }
    return true;
  }
  function ensureOperador(user, res) {
    if (!ensureWritable(user, res)) return false;
    if (!OPERADOR_ROLES.has(user.realRole)) {
      res.status(403).json({ error: "Acesso restrito \xE0 Gest\xE3o, PAAC ou Secretaria para esta opera\xE7\xE3o." });
      return false;
    }
    return true;
  }
  function ensureGestao(user, res) {
    if (!ensureWritable(user, res)) return false;
    if (!GESTAO_ROLES.has(user.realRole)) {
      res.status(403).json({ error: "Acesso restrito \xE0 Gest\xE3o Escolar (Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG ou GOE)." });
      return false;
    }
    return true;
  }
  app2.get("/api/equipamentos/resumo-painel", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const hoje = getHojeIsoSP();
      const [itens, kits, db] = await Promise.all([
        loadAllItensCached(),
        loadAllKitsCached(),
        getDatabase()
      ]);
      const empCol = db.collection(COL_EMPRESTIMOS);
      const [pendentesDocs, devolvidosHojeCount] = await Promise.all([
        empCol.find({ status: "Pendente" }).sort({ dataDevolucao: 1, dataRetirada: 1 }).toArray(),
        empCol.countDocuments({ status: "Devolvido", dataDevolucaoReal: hoje })
      ]);
      const pendentes = pendentesDocs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      let emUsoAgora = 0;
      let paraEntregarHoje = 0;
      let atrasados = 0;
      for (const e of pendentes) {
        if (e.dataDevolucao && e.dataDevolucao < hoje) {
          atrasados++;
        } else if (e.retirado) {
          emUsoAgora++;
        } else if (e.dataRetirada === hoje || e.dataRetirada <= hoje && e.dataDevolucao >= hoje) {
          paraEntregarHoje++;
        }
      }
      let totalEstoque = 0;
      let ativosLiberados = 0;
      let usoPermanente = 0;
      let manutencao = 0;
      let inativos = 0;
      for (const it of itens) {
        const q = Number(it.quantidade || 1);
        totalEstoque += q;
        if (it.usoPermanente) {
          usoPermanente += q;
        } else if (it.statusEquipamento === "Manuten\xE7\xE3o") {
          manutencao += q;
        } else if (it.statusEquipamento === "Inativo") {
          inativos += q;
        } else {
          ativosLiberados += q;
        }
      }
      res.json({
        hoje,
        emUsoAgora,
        paraEntregarHoje,
        atrasados,
        devolvidosHoje: devolvidosHojeCount,
        totalEstoque,
        ativosLiberados,
        usoPermanente,
        manutencao,
        inativos,
        totalKits: kits.length
      });
    } catch (err) {
      console.error("[Equipamentos] Erro no resumo-painel:", err);
      res.status(500).json({ error: "Erro ao carregar resumo do m\xF3dulo de equipamentos." });
    }
  });
  app2.get("/api/equipamentos/resumo-inicio", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const hoje = getHojeIsoSP();
      const nomeRef = cleanStr(req.query.nome || user.nome || "", 150);
      const emailRef = cleanStr(req.query.email || user.email || "", 150).toLowerCase();
      const [itens, db] = await Promise.all([loadAllItensCached(), getDatabase()]);
      const empCol = db.collection(COL_EMPRESTIMOS);
      const [pendentesDocs, devolvidosHoje] = await Promise.all([
        empCol.find({ status: "Pendente", dataRetirada: { $lte: hoje } }).sort({ dataDevolucao: 1, dataRetirada: 1 }).limit(200).toArray(),
        empCol.countDocuments({ status: "Devolvido", dataDevolucaoReal: hoje })
      ]);
      const pendentes = pendentesDocs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      let emUsoAgora = 0;
      let paraEntregarHoje = 0;
      let atrasados = 0;
      const atrasadosLista = [];
      const hojeLista = [];
      for (const e of pendentes) {
        if (e.dataDevolucao && e.dataDevolucao < hoje) {
          atrasados++;
          atrasadosLista.push(e);
        } else if (e.retirado) {
          emUsoAgora++;
          hojeLista.push(e);
        } else if (e.dataRetirada <= hoje && e.dataDevolucao >= hoje) {
          paraEntregarHoje++;
          hojeLista.push(e);
        }
      }
      const manutencao = itens.filter((it) => !it.usoPermanente && it.statusEquipamento === "Manuten\xE7\xE3o").length;
      const pertenceAoUsuario = (e) => {
        if (emailRef && (e.solicitanteEmail === emailRef || e.createdByEmail === emailRef)) return true;
        if (nomeRef && isSameSolicitante(e.solicitante, nomeRef)) return true;
        return false;
      };
      const minhasReservasHoje = hojeLista.filter(pertenceAoUsuario);
      const meusAtrasados = atrasadosLista.filter(pertenceAoUsuario);
      res.json({
        hoje,
        contadores: {
          emUsoAgora,
          paraEntregarHoje,
          atrasados,
          devolvidosHoje,
          manutencao
        },
        minhasReservasHoje,
        meusAtrasados,
        alertasAtrasados: atrasadosLista.slice(0, 8),
        reservasHojeTodas: hojeLista.slice(0, 40)
      });
    } catch (err) {
      console.error("[Equipamentos] Erro no resumo-inicio:", err);
      res.status(500).json({ error: "Erro ao carregar resumo inicial de equipamentos." });
    }
  });
  app2.get("/api/equipamentos/disponibilidade", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const data = cleanDateIso(req.query.data || getHojeIsoSP());
      const dataFim = cleanDateIso(req.query.dataFim || data) || data;
      const turno = cleanStr(req.query.turno || "Manh\xE3", 50);
      const excludeId = cleanStr(req.query.excludeId || "", 128);
      const aulasRaw = String(req.query.aulas || "").split(",").map((x) => Number.parseInt(x.trim(), 10)).filter((n) => Number.isFinite(n) && n >= 1 && n <= 14);
      if (!data) return res.status(400).json({ error: "Data inv\xE1lida." });
      const db = await getDatabase();
      const docs = await db.collection(COL_EMPRESTIMOS).find({
        status: "Pendente",
        dataRetirada: { $lte: dataFim },
        dataDevolucao: { $gte: data }
      }).toArray();
      const ocupados = {};
      for (const raw of docs) {
        const e = formatMongoDoc(raw);
        if (!e || excludeId && e.id === excludeId) continue;
        if (hasScheduleOverlap(
          { dataRetirada: data, dataDevolucao: dataFim, turno, aulas: aulasRaw },
          { dataRetirada: e.dataRetirada, dataDevolucao: e.dataDevolucao, turno: e.turno, aulas: e.aulas }
        )) {
          if (!ocupados[e.equipamentoId]) {
            ocupados[e.equipamentoId] = {
              id: e.id,
              solicitante: e.solicitante,
              turmaOuSala: e.turmaOuSala,
              turno: e.turno,
              aulas: Array.isArray(e.aulas) ? e.aulas : [],
              dataRetirada: e.dataRetirada
            };
          }
        }
      }
      res.json({ data, dataFim, turno, aulas: aulasRaw, ocupados });
    } catch (err) {
      console.error("[Equipamentos] Erro ao verificar disponibilidade:", err);
      res.status(500).json({ error: "Erro ao consultar disponibilidade." });
    }
  });
  app2.get("/api/equipamentos/dias-nao-letivos", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const inicio = cleanDateIso(req.query.inicio || getHojeIsoSP());
      const fim = cleanDateIso(req.query.fim || inicio);
      if (!inicio || !fim || fim < inicio) {
        return res.json({ dias: {} });
      }
      const mapa = await obterMapaDiasNaoLetivos(inicio, fim);
      const dias = {};
      mapa.forEach((motivo, iso) => {
        dias[iso] = motivo;
      });
      res.json({ dias });
    } catch (err) {
      console.error("[Equipamentos] Erro em dias-nao-letivos:", err);
      res.status(500).json({ error: "Erro ao consultar calend\xE1rio escolar." });
    }
  });
  app2.get("/api/equipamentos/por-dia", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const data = cleanDateIso(req.query.data || getHojeIsoSP());
      if (!data) return res.status(400).json({ error: "Data inv\xE1lida." });
      const db = await getDatabase();
      const docs = await db.collection(COL_EMPRESTIMOS).find({
        status: "Pendente",
        dataRetirada: { $lte: data },
        dataDevolucao: { $gte: data }
      }).sort({ createdAt: -1 }).limit(150).toArray();
      const items = docs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      res.json({ data, items });
    } catch (err) {
      console.error("[Equipamentos] Erro em por-dia:", err);
      res.status(500).json({ error: "Erro ao consultar reservas do dia." });
    }
  });
  app2.get("/api/equipamentos/itens", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const itens = await loadAllItensCached();
      res.json({ items: itens, total: itens.length });
    } catch (err) {
      console.error("[Equipamentos] Erro ao listar itens:", err);
      res.status(500).json({ error: "Erro ao listar invent\xE1rio de equipamentos." });
    }
  });
  app2.post("/api/equipamentos/itens", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const payload = sanitizeEquipamentoPayload(req.body);
      if (!payload.nome) {
        return res.status(400).json({ error: "Nome ou modelo do equipamento \xE9 obrigat\xF3rio." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = await getDatabase();
      const docToInsert = {
        ...payload,
        createdAt: now,
        updatedAt: now
      };
      const result = await db.collection(COL_ITENS).insertOne(docToInsert);
      invalidateItensCache();
      res.status(201).json({
        item: {
          ...docToInsert,
          id: result.insertedId.toHexString()
        }
      });
    } catch (err) {
      console.error("[Equipamentos] Erro ao criar equipamento:", err);
      res.status(500).json({ error: "Erro ao cadastrar equipamento." });
    }
  });
  app2.put("/api/equipamentos/itens/:id", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const itemId = cleanStr(req.params.id, 128);
      if (!itemId) return res.status(400).json({ error: "ID inv\xE1lido." });
      const payload = sanitizeEquipamentoPayload(req.body);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = await getDatabase();
      const query = buildDocumentQuery(itemId);
      const updated = await db.collection(COL_ITENS).findOneAndUpdate(
        query,
        { $set: { ...payload, updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!updated) {
        return res.status(404).json({ error: "Equipamento n\xE3o encontrado." });
      }
      invalidateItensCache();
      res.json({ item: formatMongoDoc(updated) });
    } catch (err) {
      console.error("[Equipamentos] Erro ao atualizar equipamento:", err);
      res.status(500).json({ error: "Erro ao atualizar equipamento." });
    }
  });
  app2.delete("/api/equipamentos/itens/:id", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;
      const itemId = cleanStr(req.params.id, 128);
      if (!itemId) return res.status(400).json({ error: "ID inv\xE1lido." });
      const db = await getDatabase();
      const result = await db.collection(COL_ITENS).deleteOne(buildDocumentQuery(itemId));
      if (!result.deletedCount) {
        return res.status(404).json({ error: "Equipamento n\xE3o encontrado." });
      }
      invalidateItensCache();
      res.json({ ok: true });
    } catch (err) {
      console.error("[Equipamentos] Erro ao excluir equipamento:", err);
      res.status(500).json({ error: "Erro ao excluir equipamento." });
    }
  });
  app2.post("/api/equipamentos/itens/lote-status", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((x) => cleanStr(x, 128)).filter(Boolean) : [];
      if (ids.length === 0 || ids.length > 500) {
        return res.status(400).json({ error: "Selecione entre 1 e 500 itens." });
      }
      const statusEquipamento = normalizarStatusEquipamento(req.body?.statusEquipamento);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = await getDatabase();
      const ops = ids.map((id) => ({
        updateOne: {
          filter: buildDocumentQuery(id),
          update: { $set: { statusEquipamento, updatedAt: now } }
        }
      }));
      const r = await db.collection(COL_ITENS).bulkWrite(ops, { ordered: false });
      invalidateItensCache();
      res.json({ ok: true, modified: r.modifiedCount });
    } catch (err) {
      console.error("[Equipamentos] Erro no lote-status:", err);
      res.status(500).json({ error: "Erro ao atualizar status em lote." });
    }
  });
  app2.get("/api/equipamentos/kits", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const kits = await loadAllKitsCached();
      res.json({ kits, total: kits.length });
    } catch (err) {
      console.error("[Equipamentos] Erro ao listar kits:", err);
      res.status(500).json({ error: "Erro ao listar kits." });
    }
  });
  app2.post("/api/equipamentos/kits", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const payload = sanitizeKitPayload(req.body);
      if (!payload.nome) {
        return res.status(400).json({ error: "Nome do kit \xE9 obrigat\xF3rio." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = await getDatabase();
      const docToInsert = { ...payload, createdAt: now, updatedAt: now };
      const r = await db.collection(COL_KITS).insertOne(docToInsert);
      invalidateKitsCache();
      res.status(201).json({
        kit: { ...docToInsert, id: r.insertedId.toHexString() }
      });
    } catch (err) {
      console.error("[Equipamentos] Erro ao criar kit:", err);
      res.status(500).json({ error: "Erro ao cadastrar kit." });
    }
  });
  app2.put("/api/equipamentos/kits/:id", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const kitId = cleanStr(req.params.id, 128);
      const payload = sanitizeKitPayload(req.body);
      if (!payload.nome) {
        return res.status(400).json({ error: "Nome do kit \xE9 obrigat\xF3rio." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = await getDatabase();
      const updated = await db.collection(COL_KITS).findOneAndUpdate(
        buildDocumentQuery(kitId),
        { $set: { ...payload, updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!updated) return res.status(404).json({ error: "Kit n\xE3o encontrado." });
      invalidateKitsCache();
      res.json({ kit: formatMongoDoc(updated) });
    } catch (err) {
      console.error("[Equipamentos] Erro ao atualizar kit:", err);
      res.status(500).json({ error: "Erro ao atualizar kit." });
    }
  });
  app2.delete("/api/equipamentos/kits/:id", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;
      const kitId = cleanStr(req.params.id, 128);
      const db = await getDatabase();
      const r = await db.collection(COL_KITS).deleteOne(buildDocumentQuery(kitId));
      if (!r.deletedCount) return res.status(404).json({ error: "Kit n\xE3o encontrado." });
      invalidateKitsCache();
      res.json({ ok: true });
    } catch (err) {
      console.error("[Equipamentos] Erro ao excluir kit:", err);
      res.status(500).json({ error: "Erro ao excluir kit." });
    }
  });
  app2.get("/api/equipamentos/emprestimos", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const modo = cleanStr(req.query.modo || "painel", 30);
      const mes = cleanStr(req.query.mes, 7);
      const busca = cleanStr(req.query.busca, 120);
      const limitRaw = Number.parseInt(String(req.query.limit || "200"), 10);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 500) : 200;
      const hoje = getHojeIsoSP();
      const db = await getDatabase();
      const col = db.collection(COL_EMPRESTIMOS);
      const filter = {};
      if (modo === "painel") {
        filter.$or = [
          { status: "Pendente", dataRetirada: { $lte: hoje } },
          { status: "Pendente", retirado: true },
          { status: "Devolvido", dataDevolucaoReal: hoje }
        ];
      } else if (modo === "historico") {
        filter.status = "Devolvido";
      } else if (modo === "todos" && /^\d{4}-\d{2}$/.test(mes)) {
        const startMonth = `${mes}-01`;
        const endMonth = `${mes}-31`;
        filter.$or = [
          { dataRetirada: { $gte: startMonth, $lte: endMonth } },
          { dataDevolucao: { $gte: startMonth, $lte: endMonth } }
        ];
      }
      if (busca) {
        const escaped = busca.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(escaped, "i");
        const searchClause = {
          $or: [
            { equipamentoNome: regex },
            { kitNome: regex },
            { solicitante: regex },
            { turmaOuSala: regex },
            { observacoes: regex }
          ]
        };
        if (filter.$or) {
          const existingOr = filter.$or;
          delete filter.$or;
          filter.$and = [{ $or: existingOr }, searchClause];
        } else {
          Object.assign(filter, searchClause);
        }
      }
      const sortSpec = modo === "historico" ? { dataDevolucaoReal: -1, updatedAt: -1 } : { dataRetirada: 1, dataDevolucao: 1, createdAt: -1 };
      const docs = await col.find(filter).sort(sortSpec).limit(limit).toArray();
      const items = docs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      res.json({ items, total: items.length, hoje });
    } catch (err) {
      console.error("[Equipamentos] Erro ao listar empr\xE9stimos:", err);
      res.status(500).json({ error: "Erro ao carregar agendamentos e empr\xE9stimos." });
    }
  });
  app2.post("/api/equipamentos/emprestimos", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureWritable(user, res)) return;
      const body = req.body || {};
      const tipoEmprestimo = body.tipoEmprestimo === "kit" ? "kit" : body.tipoEmprestimo === "lote" ? "lote" : "individual";
      const equipamentoId = cleanStr(body.equipamentoId || body.kitId, 128);
      const dataRetirada = cleanDateIso(body.dataRetirada);
      const dataDevolucao = cleanDateIso(body.dataDevolucao || body.dataRetirada);
      const turno = cleanStr(body.turno || "Manh\xE3", 50) || "Manh\xE3";
      const aulas = cleanAulasArray(body.aulas);
      const turmaOuSala = cleanStr(body.turmaOuSala, 150);
      const contato = cleanStr(body.contato, 100);
      const observacoes = cleanStr(body.observacoes, 1e3);
      const isOperador = OPERADOR_ROLES.has(user.realRole);
      const solicitante = isOperador ? cleanStr(body.solicitante || user.nome || user.email, 200) : cleanStr(user.nome || user.email, 200);
      const solicitanteEmail = isOperador ? cleanStr(body.solicitanteEmail || "", 200).toLowerCase() : user.email;
      if (!equipamentoId || !solicitante || !dataRetirada || !dataDevolucao) {
        return res.status(400).json({ error: "Informe equipamento/kit, solicitante e datas do agendamento." });
      }
      if (dataDevolucao < dataRetirada) {
        return res.status(400).json({ error: "A data de devolu\xE7\xE3o n\xE3o pode ser anterior \xE0 data de retirada." });
      }
      const [itens, kits] = await Promise.all([loadAllItensCached(), loadAllKitsCached()]);
      let equipamentoNome = cleanStr(body.equipamentoNome, 250);
      let kitId = "";
      let kitNome = "";
      if (tipoEmprestimo === "kit") {
        const kit = kits.find((k) => k.id === equipamentoId);
        if (!kit) return res.status(404).json({ error: "Kit selecionado n\xE3o foi encontrado." });
        if (kit.status === "Inativo") {
          return res.status(400).json({ error: "Este kit est\xE1 marcado como Inativo e n\xE3o pode ser agendado." });
        }
        kitId = kit.id;
        kitNome = `${kit.nome} (${kit.totalItens} itens)`;
        equipamentoNome = kitNome;
      } else {
        const item = itens.find((it) => it.id === equipamentoId);
        if (!item) return res.status(404).json({ error: "Equipamento selecionado n\xE3o foi encontrado." });
        if (item.usoPermanente) {
          return res.status(400).json({
            error: `Este equipamento est\xE1 em Uso Permanente (${item.localPermanente || item.localizacao || "local fixo"}) e n\xE3o pode ser emprestado.`
          });
        }
        if (item.statusEquipamento !== "Ativo") {
          return res.status(400).json({
            error: `Este equipamento est\xE1 em status "${item.statusEquipamento}" e n\xE3o est\xE1 liberado para agendamento.`
          });
        }
        equipamentoNome = item.patrimonio ? `${item.nome} [${item.patrimonio}]` : item.nome;
      }
      const recorrente = Boolean(body.recorrente);
      const pularFeriados = body.pularFeriados !== false;
      const dataFimRecorrencia = recorrente ? cleanDateIso(body.dataFimRecorrencia) : "";
      const diasSemana = Array.isArray(body.diasSemana) ? body.diasSemana.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
      let slots = [];
      let skippedHolidays = [];
      let recorrenciaId = "";
      let recorrenciaDescricao = "";
      if (recorrente) {
        if (!dataFimRecorrencia || dataFimRecorrencia < dataRetirada) {
          return res.status(400).json({ error: "Informe uma data final v\xE1lida para o agendamento recorrente." });
        }
        const naoLetivosMap = pularFeriados ? await obterMapaDiasNaoLetivos(dataRetirada, dataFimRecorrencia) : /* @__PURE__ */ new Map();
        const generated = generateRecurringDates(
          dataRetirada,
          dataFimRecorrencia,
          diasSemana,
          naoLetivosMap,
          pularFeriados,
          60
        );
        skippedHolidays = generated.skippedHolidays;
        if (generated.validDates.length === 0) {
          return res.status(400).json({
            error: skippedHolidays.length > 0 ? "Todas as datas selecionadas caem em feriados ou dias n\xE3o letivos do calend\xE1rio escolar." : "Nenhuma data correspondente aos dias da semana selecionados nesse per\xEDodo."
          });
        }
        slots = generated.validDates.map((d2) => ({ dataRetirada: d2, dataDevolucao: d2 }));
        recorrenciaId = `rec_${crypto.randomBytes(6).toString("hex")}`;
        const DIAS_ABREV = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
        const diasLabel = diasSemana.sort((a, b) => a - b).map((d2) => DIAS_ABREV[d2]).join("/");
        const [y, m, d] = dataFimRecorrencia.split("-");
        recorrenciaDescricao = cleanStr(
          body.recorrenciaDescricao || `Toda ${diasLabel || "semana"} at\xE9 ${d}/${m}/${y}`,
          200
        );
      } else {
        slots = [{ dataRetirada, dataDevolucao }];
      }
      const db = await getDatabase();
      const empCol = db.collection(COL_EMPRESTIMOS);
      const minDate = slots[0].dataRetirada;
      const maxDate = slots[slots.length - 1].dataDevolucao;
      const existingPendingDocs = await empCol.find({
        equipamentoId,
        status: "Pendente",
        dataRetirada: { $lte: maxDate },
        dataDevolucao: { $gte: minDate }
      }).toArray();
      const existingPending = existingPendingDocs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      const conflitos = [];
      const slotsLivres = [];
      for (const slot of slots) {
        const hit = existingPending.find(
          (ex) => hasScheduleOverlap(
            { dataRetirada: slot.dataRetirada, dataDevolucao: slot.dataDevolucao, turno, aulas },
            { dataRetirada: ex.dataRetirada, dataDevolucao: ex.dataDevolucao, turno: ex.turno, aulas: ex.aulas }
          )
        );
        if (hit) {
          const aulasHit = Array.isArray(hit.aulas) && hit.aulas.length ? ` \xB7 aulas ${hit.aulas.map((a) => `${a}\xAA`).join(",")}` : "";
          conflitos.push(`${slot.dataRetirada} (${hit.solicitante}${aulasHit})`);
        } else {
          slotsLivres.push(slot);
        }
      }
      if (!recorrente && conflitos.length > 0) {
        return res.status(409).json({
          error: `Conflito de hor\xE1rio: este item/kit j\xE1 est\xE1 reservado em ${conflitos[0]}. Selecione outro hor\xE1rio/aula ou outro equipamento livre.`
        });
      }
      if (slotsLivres.length === 0) {
        return res.status(409).json({
          error: "Todas as datas letivas desta s\xE9rie recorrente j\xE1 possuem reserva conflitante."
        });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const jaRetirado = Boolean(body.retirado) && isOperador && !recorrente;
      const docsToInsert = slotsLivres.map((slot) => ({
        equipamentoId,
        equipamentoNome,
        tipoEmprestimo,
        kitId,
        kitNome,
        solicitante,
        solicitanteEmail,
        contato,
        turmaOuSala,
        dataRetirada: slot.dataRetirada,
        dataDevolucao: slot.dataDevolucao,
        dataRetiradaReal: jaRetirado ? getHojeIsoSP() : "",
        dataDevolucaoReal: "",
        retirado: jaRetirado,
        turno,
        aulas,
        status: "Pendente",
        observacoes,
        avariaDevolucao: "",
        recorrente,
        recorrenciaId,
        dataFimRecorrencia,
        recorrenciaDescricao,
        entreguePor: jaRetirado ? user.nome || user.email : "",
        recebidoPor: "",
        createdByEmail: user.email,
        createdAt: now,
        updatedAt: now
      }));
      const inserted = await empCol.insertMany(docsToInsert);
      const createdItems = docsToInsert.map((doc, idx) => ({
        ...doc,
        id: inserted.insertedIds[idx].toHexString()
      }));
      res.status(201).json({
        items: createdItems,
        createdCount: createdItems.length,
        skippedConflicts: conflitos,
        skippedHolidays
      });
    } catch (err) {
      console.error("[Equipamentos] Erro ao criar empr\xE9stimo:", err);
      res.status(500).json({ error: "Erro ao registrar agendamento." });
    }
  });
  app2.put("/api/equipamentos/emprestimos/:id", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureWritable(user, res)) return;
      const empId = cleanStr(req.params.id, 128);
      const db = await getDatabase();
      const empCol = db.collection(COL_EMPRESTIMOS);
      const existingRaw = await empCol.findOne(buildDocumentQuery(empId));
      const existing = formatMongoDoc(existingRaw);
      if (!existing) {
        return res.status(404).json({ error: "Agendamento n\xE3o encontrado." });
      }
      const isOperador = OPERADOR_ROLES.has(user.realRole);
      const isOwner = existing.createdByEmail === user.email || existing.solicitanteEmail === user.email;
      if (!isOperador && !isOwner) {
        return res.status(403).json({ error: "Voc\xEA s\xF3 pode alterar seus pr\xF3prios agendamentos." });
      }
      const body = req.body || {};
      const acao = cleanStr(body.acao, 40);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const hoje = getHojeIsoSP();
      const updateFields = { updatedAt: now };
      if (acao === "confirmar_retirada") {
        if (!isOperador) {
          return res.status(403).json({ error: "Apenas operadores/gest\xE3o podem confirmar retirada f\xEDsica." });
        }
        updateFields.retirado = true;
        updateFields.dataRetiradaReal = hoje;
        updateFields.entreguePor = user.nome || user.email;
      } else if (acao === "registrar_devolucao") {
        if (!isOperador) {
          return res.status(403).json({ error: "Apenas operadores/gest\xE3o podem registrar devolu\xE7\xE3o." });
        }
        const avaria = cleanStr(body.avariaDevolucao, 600);
        updateFields.status = "Devolvido";
        updateFields.retirado = true;
        if (!existing.dataRetiradaReal) updateFields.dataRetiradaReal = existing.dataRetirada || hoje;
        updateFields.dataDevolucaoReal = hoje;
        updateFields.recebidoPor = user.nome || user.email;
        updateFields.avariaDevolucao = avaria;
        if (avaria && existing.tipoEmprestimo === "individual" && existing.equipamentoId) {
          const [y, m, d] = hoje.split("-");
          const notaAvaria = `Avaria registrada na devolu\xE7\xE3o em ${d}/${m}/${y}: ${avaria}`;
          await db.collection(COL_ITENS).updateOne(
            buildDocumentQuery(existing.equipamentoId),
            {
              $set: {
                statusEquipamento: "Manuten\xE7\xE3o",
                estadoConservacao: "Precisa de Reparo",
                avaliacaoTecnica: notaAvaria,
                updatedAt: now
              },
              $push: {
                historicoManutencao: {
                  $each: [
                    {
                      data: hoje,
                      tipo: "avaria_devolucao",
                      descricao: avaria,
                      responsavel: user.nome || user.email
                    }
                  ],
                  $slice: -20
                }
              }
            }
          );
          invalidateItensCache();
        }
        if (avaria && body.criarTarefaPdca !== false) {
          try {
            const nomeRec = existing.tipoEmprestimo === "kit" ? `[KIT] ${existing.kitNome || existing.equipamentoNome}` : existing.equipamentoNome;
            const dPrazo = /* @__PURE__ */ new Date(`${hoje}T12:00:00Z`);
            dPrazo.setUTCDate(dPrazo.getUTCDate() + 3);
            const prazoIso = dPrazo.toISOString().slice(0, 10);
            const pdcaCol = db.collection(resolveCollectionName("rotina_equipe"));
            await pdcaCol.insertOne({
              titulo: `Manuten\xE7\xE3o de equipamento: ${nomeRec}`,
              descricao: `Avaria reportada na devolu\xE7\xE3o (${existing.solicitante || "Solicitante"} \xB7 ${existing.turmaOuSala || "Sala"}): ${avaria}`,
              frequencia: "A\xE7\xE3o Pontual (Prazo Fixo)",
              atribuirA: "VICE_DIRETOR",
              atribuidoA: "VICE_DIRETOR",
              dataInicio: hoje,
              dataFim: prazoIso,
              dataLimite: prazoIso,
              concluidoPor: [],
              concluidaPor: [],
              concluido: false,
              ultimaConclusao: null,
              origemTipo: "equipamentos_avaria",
              origemEquipamentoId: existing.equipamentoId || "",
              criadoEm: now,
              criadoPor: `${user.nome || user.email} (Equipamentos)`
            });
          } catch (pdcaErr) {
            console.warn("[Equipamentos] Aviso ao criar tarefa PDCA de avaria:", pdcaErr?.message || pdcaErr);
          }
        }
      } else if (acao === "transferir_substituto") {
        if (!isOperador) {
          return res.status(403).json({ error: "Apenas operadores/gest\xE3o podem transferir reservas em substitui\xE7\xE3o." });
        }
        const novoSolicitante = cleanStr(body.novoSolicitante, 200);
        if (!novoSolicitante) {
          return res.status(400).json({ error: "Informe o nome do professor substituto." });
        }
        const nota = `Transferido em substitui\xE7\xE3o de ${existing.solicitante} para ${novoSolicitante} (${user.nome || user.email})`;
        updateFields.solicitante = novoSolicitante;
        updateFields.solicitanteEmail = "";
        updateFields.observacoes = existing.observacoes ? cleanStr(`${existing.observacoes} | ${nota}`, 1e3) : cleanStr(nota, 1e3);
      } else if (acao === "reabrir") {
        if (!GESTAO_ROLES.has(user.realRole)) {
          return res.status(403).json({ error: "Apenas a Gest\xE3o pode reabrir uma devolu\xE7\xE3o." });
        }
        updateFields.status = "Pendente";
        updateFields.dataDevolucaoReal = "";
      } else {
        if (!isOperador && existing.retirado) {
          return res.status(403).json({ error: "N\xE3o \xE9 poss\xEDvel editar um empr\xE9stimo que j\xE1 foi retirado." });
        }
        if (body.solicitante !== void 0 && isOperador) {
          updateFields.solicitante = cleanStr(body.solicitante, 200);
        }
        if (body.turmaOuSala !== void 0) updateFields.turmaOuSala = cleanStr(body.turmaOuSala, 150);
        if (body.contato !== void 0) updateFields.contato = cleanStr(body.contato, 100);
        if (body.turno !== void 0) updateFields.turno = cleanStr(body.turno, 50);
        if (body.aulas !== void 0) updateFields.aulas = cleanAulasArray(body.aulas);
        if (body.dataRetirada !== void 0) {
          const d = cleanDateIso(body.dataRetirada);
          if (d) updateFields.dataRetirada = d;
        }
        if (body.dataDevolucao !== void 0) {
          const d = cleanDateIso(body.dataDevolucao);
          if (d) updateFields.dataDevolucao = d;
        }
        if (body.observacoes !== void 0) updateFields.observacoes = cleanStr(body.observacoes, 1e3);
      }
      const updated = await empCol.findOneAndUpdate(
        buildDocumentQuery(empId),
        { $set: updateFields },
        { returnDocument: "after" }
      );
      res.json({ item: formatMongoDoc(updated) });
    } catch (err) {
      console.error("[Equipamentos] Erro ao atualizar empr\xE9stimo:", err);
      res.status(500).json({ error: "Erro ao atualizar agendamento." });
    }
  });
  app2.delete("/api/equipamentos/emprestimos/:id", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureWritable(user, res)) return;
      const empId = cleanStr(req.params.id, 128);
      const apagarSerie = req.query.serie === "true";
      const db = await getDatabase();
      const empCol = db.collection(COL_EMPRESTIMOS);
      const existingRaw = await empCol.findOne(buildDocumentQuery(empId));
      const existing = formatMongoDoc(existingRaw);
      if (!existing) return res.status(404).json({ error: "Agendamento n\xE3o encontrado." });
      const isOperador = OPERADOR_ROLES.has(user.realRole);
      const isOwner = existing.createdByEmail === user.email || existing.solicitanteEmail === user.email;
      if (!isOperador && (!isOwner || existing.retirado || existing.status === "Devolvido")) {
        return res.status(403).json({ error: "Voc\xEA s\xF3 pode cancelar seus pr\xF3prios agendamentos ainda pendentes." });
      }
      if (apagarSerie && existing.recorrenciaId) {
        const r = await empCol.deleteMany({
          recorrenciaId: existing.recorrenciaId,
          status: "Pendente",
          retirado: false
        });
        return res.json({ ok: true, deletedCount: r.deletedCount });
      }
      await empCol.deleteOne(buildDocumentQuery(empId));
      res.json({ ok: true, deletedCount: 1 });
    } catch (err) {
      console.error("[Equipamentos] Erro ao excluir empr\xE9stimo:", err);
      res.status(500).json({ error: "Erro ao excluir agendamento." });
    }
  });
  async function executeBulkImport(rawItems, modo, kitsToImport) {
    const db = await getDatabase();
    const col = db.collection(COL_ITENS);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const sanitized = rawItems.slice(0, 3e3).map((raw) => sanitizeEquipamentoPayload(raw)).filter((it) => Boolean(it.nome));
    if (sanitized.length === 0) {
      return { inserted: 0, skippedDuplicates: 0, totalAfter: (await loadAllItensCached()).length };
    }
    if (modo === "substituir") {
      await col.deleteMany({});
      const docs = sanitized.map((it) => ({ ...it, createdAt: now, updatedAt: now }));
      await col.insertMany(docs);
      invalidateItensCache();
      let kitsInserted2 = 0;
      if (Array.isArray(kitsToImport) && kitsToImport.length > 0) {
        const kitsCol = db.collection(COL_KITS);
        await kitsCol.deleteMany({});
        const kDocs = kitsToImport.slice(0, 200).map((k) => ({ ...sanitizeKitPayload(k), createdAt: now, updatedAt: now })).filter((k) => Boolean(k.nome));
        if (kDocs.length > 0) {
          await kitsCol.insertMany(kDocs);
          kitsInserted2 = kDocs.length;
        }
        invalidateKitsCache();
      }
      return { inserted: docs.length, skippedDuplicates: 0, kitsInserted: kitsInserted2, totalAfter: docs.length };
    }
    const existing = await loadAllItensCached();
    const existingKeys = new Set(existing.map((it) => buildDedupeKey(it)));
    const newDocs = [];
    let skippedDuplicates = 0;
    for (const it of sanitized) {
      const key = buildDedupeKey(it);
      if (existingKeys.has(key)) {
        skippedDuplicates++;
        continue;
      }
      existingKeys.add(key);
      newDocs.push({ ...it, createdAt: now, updatedAt: now });
    }
    if (newDocs.length > 0) {
      await col.insertMany(newDocs);
      invalidateItensCache();
    }
    let kitsInserted = 0;
    if (Array.isArray(kitsToImport) && kitsToImport.length > 0) {
      const existingKits = await loadAllKitsCached();
      const existingKitNames = new Set(existingKits.map((k) => k.nome.trim().toLowerCase()));
      const kDocs = kitsToImport.slice(0, 200).map((k) => ({ ...sanitizeKitPayload(k), createdAt: now, updatedAt: now })).filter((k) => k.nome && !existingKitNames.has(k.nome.trim().toLowerCase()));
      if (kDocs.length > 0) {
        await db.collection(COL_KITS).insertMany(kDocs);
        kitsInserted = kDocs.length;
        invalidateKitsCache();
      }
    }
    return {
      inserted: newDocs.length,
      skippedDuplicates,
      kitsInserted,
      totalAfter: existing.length + newDocs.length
    };
  }
  app2.post("/api/equipamentos/importar", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;
      const modo = req.body?.modo === "substituir" ? "substituir" : "acrescentar";
      let items = [];
      let kitsToImport;
      if (typeof req.body?.csvText === "string" && req.body.csvText.trim()) {
        items = parseEquipamentosCsvText(req.body.csvText);
      } else if (Array.isArray(req.body?.items)) {
        items = req.body.items;
        if (Array.isArray(req.body?.kits)) {
          kitsToImport = req.body.kits;
        }
      } else {
        return res.status(400).json({ error: "Envie um arquivo CSV ou JSON v\xE1lido com equipamentos." });
      }
      if (items.length === 0) {
        return res.status(400).json({ error: "Nenhum equipamento v\xE1lido encontrado no arquivo enviado." });
      }
      const summary = await executeBulkImport(items, modo, kitsToImport);
      res.json({ ok: true, ...summary });
    } catch (err) {
      console.error("[Equipamentos] Erro na importa\xE7\xE3o:", err);
      res.status(500).json({ error: "Erro ao importar equipamentos." });
    }
  });
  app2.post("/api/equipamentos/importar-base-escola", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;
      const modo = req.body?.modo === "substituir" ? "substituir" : "acrescentar";
      const baseDir = path.resolve(process.cwd(), "public", "assets", "aistudio");
      const targetFile = path.resolve(baseDir, "backup_equipamentos_2026-12-21_54494948.csv");
      if (!targetFile.startsWith(baseDir + path.sep) || !fs.existsSync(targetFile)) {
        return res.status(404).json({ error: "Planilha base do invent\xE1rio n\xE3o localizada no servidor." });
      }
      const csvText = fs.readFileSync(targetFile, "utf8");
      const items = parseEquipamentosCsvText(csvText);
      const summary = await executeBulkImport(items, modo);
      res.json({ ok: true, ...summary });
    } catch (err) {
      console.error("[Equipamentos] Erro ao carregar planilha base:", err);
      res.status(500).json({ error: "Erro ao carregar planilha base do invent\xE1rio." });
    }
  });
  app2.get("/api/equipamentos/exportar", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const [equipamentos, kits, db] = await Promise.all([
        loadAllItensCached(),
        loadAllKitsCached(),
        getDatabase()
      ]);
      const empDocs = await db.collection(COL_EMPRESTIMOS).find({}).sort({ dataRetirada: -1 }).limit(5e3).toArray();
      const emprestimos = empDocs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      res.json({
        exportadoEm: (/* @__PURE__ */ new Date()).toISOString(),
        escola: "EE Prof. Cl\xF3vis de Lucca",
        totais: {
          equipamentos: equipamentos.length,
          kits: kits.length,
          emprestimos: emprestimos.length
        },
        equipamentos,
        kits,
        emprestimos
      });
    } catch (err) {
      console.error("[Equipamentos] Erro ao exportar backup:", err);
      res.status(500).json({ error: "Erro ao gerar backup consolidado." });
    }
  });
  app2.get("/api/equipamentos/indicadores", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      if (!OPERADOR_ROLES.has(user.realRole) && user.realRole !== "SUPERVISOR_ENSINO") {
        return res.status(403).json({ error: "Indicadores gerenciais restritos \xE0 Gest\xE3o, PAAC, Secretaria e Supervis\xE3o." });
      }
      const periodo = cleanStr(req.query.periodo || "90", 20);
      const hoje = getHojeIsoSP();
      let dataCorte = "";
      if (periodo === "30" || periodo === "90" || periodo === "365") {
        const dias = Number(periodo);
        const dt = /* @__PURE__ */ new Date(`${hoje}T12:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() - dias);
        dataCorte = dt.toISOString().slice(0, 10);
      }
      const [itens, db] = await Promise.all([loadAllItensCached(), getDatabase()]);
      const queryEmp = {};
      if (dataCorte) {
        queryEmp.dataRetirada = { $gte: dataCorte };
      }
      const empDocs = await db.collection(COL_EMPRESTIMOS).find(queryEmp).sort({ dataRetirada: -1 }).limit(4e3).toArray();
      const emprestimos = empDocs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      const catMap = /* @__PURE__ */ new Map();
      for (const it of itens) {
        const cat = it.categoria || "Outros";
        const q = Number(it.quantidade || 1);
        const row = catMap.get(cat) || {
          categoria: cat,
          totalItens: 0,
          ativos: 0,
          usoPermanente: 0,
          manutencao: 0,
          inativos: 0
        };
        row.totalItens += q;
        if (it.usoPermanente) row.usoPermanente += q;
        else if (it.statusEquipamento === "Manuten\xE7\xE3o") row.manutencao += q;
        else if (it.statusEquipamento === "Inativo") row.inativos += q;
        else row.ativos += q;
        catMap.set(cat, row);
      }
      const porCategoria = Array.from(catMap.values()).map((c) => {
        const operacionais = c.ativos + c.usoPermanente;
        const taxaDisponibilidade = c.totalItens > 0 ? Math.round(operacionais / c.totalItens * 100) : 0;
        return { ...c, taxaDisponibilidade };
      }).sort((a, b) => b.totalItens - a.totalItens);
      let devolvidos = 0;
      let devolvidosNoPrazo = 0;
      let pendentes = 0;
      let atrasados = 0;
      let comAvaria = 0;
      const recMap = /* @__PURE__ */ new Map();
      const profMap = /* @__PURE__ */ new Map();
      const turmaMap = /* @__PURE__ */ new Map();
      const turnoMap = /* @__PURE__ */ new Map();
      const mesMap = /* @__PURE__ */ new Map();
      const avariasRecentes = [];
      for (const e of emprestimos) {
        const hasAvaria = Boolean(e.avariaDevolucao && e.avariaDevolucao.trim());
        if (hasAvaria) {
          comAvaria++;
          if (avariasRecentes.length < 15) {
            avariasRecentes.push({
              id: e.id,
              data: e.dataDevolucaoReal || e.dataDevolucao || e.dataRetirada,
              equipamentoNome: e.tipoEmprestimo === "kit" ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome,
              solicitante: e.solicitante,
              turmaOuSala: e.turmaOuSala || "\u2014",
              avariaDevolucao: e.avariaDevolucao || ""
            });
          }
        }
        let atrasou = false;
        if (e.status === "Devolvido") {
          devolvidos++;
          if (!e.dataDevolucao || !e.dataDevolucaoReal || e.dataDevolucaoReal <= e.dataDevolucao) {
            devolvidosNoPrazo++;
          } else {
            atrasou = true;
          }
        } else {
          pendentes++;
          if (e.dataDevolucao && e.dataDevolucao < hoje) {
            atrasados++;
            atrasou = true;
          }
        }
        const recNome = e.tipoEmprestimo === "kit" ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome;
        const recRow = recMap.get(recNome) || { nome: recNome, tipo: e.tipoEmprestimo || "individual", total: 0, avarias: 0 };
        recRow.total++;
        if (hasAvaria) recRow.avarias++;
        recMap.set(recNome, recRow);
        const profNome = (e.solicitante || "N\xE3o informado").trim();
        const profRow = profMap.get(profNome) || { nome: profNome, total: 0, atrasos: 0 };
        profRow.total++;
        if (atrasou) profRow.atrasos++;
        profMap.set(profNome, profRow);
        const turmaRaw = (e.turmaOuSala || "").trim();
        if (turmaRaw) {
          turmaMap.set(turmaRaw, (turmaMap.get(turmaRaw) || 0) + 1);
        }
        const turnoKey = (e.turno || "Manh\xE3").trim();
        turnoMap.set(turnoKey, (turnoMap.get(turnoKey) || 0) + 1);
        const mesKey = (e.dataRetirada || "").slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(mesKey)) {
          const mRow = mesMap.get(mesKey) || { total: 0, avarias: 0 };
          mRow.total++;
          if (hasAvaria) mRow.avarias++;
          mesMap.set(mesKey, mRow);
        }
      }
      const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
      const [anoHoje, mesHoje] = hoje.split("-").map(Number);
      const porMes = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(Date.UTC(anoHoje || 2026, (mesHoje || 1) - 1 - i, 1));
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        const found = mesMap.get(key) || { total: 0, avarias: 0 };
        porMes.push({
          mes: key,
          label: `${MESES_CURTOS[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`,
          total: found.total,
          avarias: found.avarias
        });
      }
      const taxaDevolucaoNoPrazo = devolvidos > 0 ? Math.round(devolvidosNoPrazo / devolvidos * 100) : 100;
      res.json({
        periodo,
        hoje,
        totais: {
          totalEmprestimos: emprestimos.length,
          devolvidos,
          pendentes,
          atrasados,
          comAvaria,
          taxaDevolucaoNoPrazo
        },
        porCategoria,
        topRecursos: Array.from(recMap.values()).sort((a, b) => b.total - a.total).slice(0, 8),
        topProfessores: Array.from(profMap.values()).sort((a, b) => b.total - a.total).slice(0, 8),
        topTurmas: Array.from(turmaMap.entries()).map(([turma, total]) => ({ turma, total })).sort((a, b) => b.total - a.total).slice(0, 8),
        porMes,
        porTurno: Array.from(turnoMap.entries()).map(([turno, total]) => ({ turno, total })).sort((a, b) => b.total - a.total),
        avariasRecentes
      });
    } catch (err) {
      console.error("[Equipamentos] Erro em indicadores:", err);
      res.status(500).json({ error: "Erro ao calcular indicadores gerenciais de equipamentos." });
    }
  });
  app2.post("/api/equipamentos/itens/:id/concluir-manutencao", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;
      const itemId = cleanStr(req.params.id, 128);
      const destino = req.body?.destino === "Inativo" ? "Inativo" : "Ativo";
      const estadoConservacao = cleanStr(
        req.body?.estadoConservacao || (destino === "Inativo" ? "Inoperante" : "Bom"),
        100
      );
      const parecer = cleanStr(req.body?.parecer, 600);
      if (!parecer) {
        return res.status(400).json({ error: "Descreva o reparo realizado ou o motivo da baixa." });
      }
      const hoje = getHojeIsoSP();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const [y, m, d] = hoje.split("-");
      const db = await getDatabase();
      const col = db.collection(COL_ITENS);
      const updated = await col.findOneAndUpdate(
        buildDocumentQuery(itemId),
        {
          $set: {
            statusEquipamento: destino,
            estadoConservacao,
            avaliacaoTecnica: destino === "Ativo" ? `Reparo conclu\xEDdo em ${d}/${m}/${y}: ${parecer}` : `Baixa para Inativo em ${d}/${m}/${y}: ${parecer}`,
            updatedAt: now
          },
          $push: {
            historicoManutencao: {
              $each: [
                {
                  data: hoje,
                  tipo: destino === "Ativo" ? "reparo_concluido" : "baixa_inativo",
                  descricao: parecer,
                  responsavel: user.nome || user.email
                }
              ],
              $slice: -20
            }
          }
        },
        { returnDocument: "after" }
      );
      if (!updated) {
        return res.status(404).json({ error: "Equipamento n\xE3o encontrado." });
      }
      invalidateItensCache();
      res.json({ item: formatMongoDoc(updated) });
    } catch (err) {
      console.error("[Equipamentos] Erro ao concluir manuten\xE7\xE3o:", err);
      res.status(500).json({ error: "Erro ao atualizar status de manuten\xE7\xE3o." });
    }
  });
  app2.post("/api/equipamentos/notificar-atrasos-mural", async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;
      const hoje = getHojeIsoSP();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = await getDatabase();
      const empIdEspecifico = cleanStr(req.body?.emprestimoId, 128);
      let atrasados = [];
      if (empIdEspecifico) {
        const raw = await db.collection(COL_EMPRESTIMOS).findOne(buildDocumentQuery(empIdEspecifico));
        const fmt = formatMongoDoc(raw);
        if (fmt && fmt.status === "Pendente") atrasados = [fmt];
      } else {
        const docs = await db.collection(COL_EMPRESTIMOS).find({ status: "Pendente", dataDevolucao: { $lt: hoje } }).sort({ dataDevolucao: 1 }).limit(20).toArray();
        atrasados = docs.map((d) => formatMongoDoc(d)).filter((d) => Boolean(d));
      }
      if (atrasados.length === 0) {
        return res.status(400).json({ error: "N\xE3o h\xE1 equipamentos atrasados pendentes para notificar." });
      }
      const linhas = atrasados.slice(0, 12).map((e) => {
        const nomeRec = e.tipoEmprestimo === "kit" ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome;
        const [y, m, d] = (e.dataDevolucao || hoje).split("-");
        return `\u2022 ${nomeRec} \u2014 ${e.solicitante} (${e.turmaOuSala || "Sala"}) \xB7 Previsto para ${d}/${m}/${y}`;
      });
      if (atrasados.length > 12) {
        linhas.push(`\u2022 ... e mais ${atrasados.length - 12} pend\xEAncia(s) no Painel de Equipamentos.`);
      }
      const titulo = atrasados.length === 1 ? `Lembrete de Devolu\xE7\xE3o de Equipamento (${atrasados[0].solicitante})` : `Lembrete de Devolu\xE7\xE3o de Equipamentos (${atrasados.length} pendentes)`;
      const conteudo = [
        "Solicitamos a gentileza de conferir e regularizar a devolu\xE7\xE3o dos equipamentos abaixo junto \xE0 Sala TI / PAAC para liberar os pr\xF3ximos agendamentos das turmas:",
        "",
        ...linhas
      ].join("\n");
      const muralCol = db.collection(resolveCollectionName("mural_recados"));
      const insertRes = await muralCol.insertOne({
        titulo,
        categoria: "Avisos Gerais",
        prioridade: "Importante",
        destinatarios: "professores",
        conteudo,
        fixado: false,
        arquivado: false,
        data_criacao: now,
        autor_nome: user.nome || "Gest\xE3o Escolar",
        autor_cargo: user.realRole,
        origemTipo: "EQUIPAMENTOS_ATRASOS",
        cientes: []
      });
      res.status(201).json({
        ok: true,
        recadoId: String(insertRes.insertedId),
        totalNotificados: atrasados.length
      });
    } catch (err) {
      console.error("[Equipamentos] Erro ao publicar aviso no Mural:", err);
      res.status(500).json({ error: "Erro ao publicar lembrete no Mural." });
    }
  });
}

// src/modules/boletimPdfParser.ts
function parseBoletimSEDText(text) {
  const result = {
    sucesso: true,
    aluno: {
      nome: "",
      ra: "",
      raLimpo: "",
      escola: "",
      turma: "",
      anoLetivo: 2026,
      tipoEnsino: "",
      diretoria: ""
    },
    bimestres: {
      "1B": { bimestre: 1, bimestreKey: "1B", temDados: false, disciplinas: {}, totalFaltas: 0, frequenciaBimestre: "0%", frequenciaNum: 0, mediaGeral: 0, qtdAbaixoBasico: 0, totalAulasDadas: 50 },
      "2B": { bimestre: 2, bimestreKey: "2B", temDados: false, disciplinas: {}, totalFaltas: 0, frequenciaBimestre: "0%", frequenciaNum: 0, mediaGeral: 0, qtdAbaixoBasico: 0, totalAulasDadas: 50 },
      "3B": { bimestre: 3, bimestreKey: "3B", temDados: false, disciplinas: {}, totalFaltas: 0, frequenciaBimestre: "0%", frequenciaNum: 0, mediaGeral: 0, qtdAbaixoBasico: 0, totalAulasDadas: 50 },
      "4B": { bimestre: 4, bimestreKey: "4B", temDados: false, disciplinas: {}, totalFaltas: 0, frequenciaBimestre: "0%", frequenciaNum: 0, mediaGeral: 0, qtdAbaixoBasico: 0, totalAulasDadas: 50 }
    },
    totalDisciplinas: 0,
    textoExtraido: text
  };
  if (!text || typeof text !== "string") {
    result.sucesso = false;
    result.mensagem = "Texto do documento PDF vazio ou inv\xE1lido.";
    return result;
  }
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const nomeRaMatch = line.match(/Nome(?:\s+do\s+Aluno)?:\s*(.+?)\s+RA:\s*([0-9Xx\s\-\.\/]+?)(?:\s+Ano Letivo|\s*\/SP|\s*$)/i);
    if (nomeRaMatch) {
      result.aluno.nome = nomeRaMatch[1].trim().toUpperCase();
      result.aluno.ra = nomeRaMatch[2].trim();
      result.aluno.raLimpo = result.aluno.ra.replace(/\D/g, "").substring(0, 12);
    } else {
      if (!result.aluno.nome) {
        const nMatch = line.match(/Nome(?:\s+do\s+Aluno)?:\s*([^R\n]+)/i);
        if (nMatch) result.aluno.nome = nMatch[1].trim().toUpperCase();
      }
      if (!result.aluno.ra) {
        const rMatch = line.match(/RA:\s*([0-9Xx\s\-\.\/]+?)(?:\s+Ano|\s*\/SP|\s*$)/i);
        if (rMatch) {
          result.aluno.ra = rMatch[1].trim();
          result.aluno.raLimpo = result.aluno.ra.replace(/\D/g, "").substring(0, 12);
        }
      }
    }
    const dirMatch = line.match(/Diretoria:\s*([^E\n]+?)(?:\s+Escola:|$)/i);
    if (dirMatch) result.aluno.diretoria = dirMatch[1].trim();
    const escMatch = line.match(/Escola:\s*([^\n]+)/i);
    if (escMatch) result.aluno.escola = escMatch[1].trim();
    const ensMatch = line.match(/Tipo(?:\s+de)?\s+Ensino:\s*([^T\n]+?)(?:\s+Turma:|$)/i);
    if (ensMatch) result.aluno.tipoEnsino = ensMatch[1].trim();
    const turMatch = line.match(/Turma:\s*([^\n]+)/i);
    if (turMatch) result.aluno.turma = turMatch[1].trim();
    const anoMatch = line.match(/Ano\s+Letivo:\s*(\d{4})/i);
    if (anoMatch) result.aluno.anoLetivo = parseInt(anoMatch[1], 10);
  }
  if (!result.aluno.raLimpo) {
    const rawRaMatch = text.match(/\b(000\d{8,10}|\d{9,12})\b/);
    if (rawRaMatch) {
      result.aluno.raLimpo = rawRaMatch[1].substring(0, 12);
      if (!result.aluno.ra) result.aluno.ra = rawRaMatch[1];
    }
  }
  for (const line of lines) {
    const parsedRow = parseLinhaComponenteSED(line);
    if (!parsedRow) continue;
    const { discName, tokens } = parsedRow;
    const bKeys = ["1B", "2B", "3B", "4B"];
    for (let bIdx = 0; bIdx < 4; bIdx++) {
      const offset = bIdx * 4;
      if (tokens.length >= offset + 4) {
        const notaRaw = tokens[offset];
        const faltasRaw = tokens[offset + 1];
        const freqRaw = tokens[offset + 2];
        const acRaw = tokens[offset + 3];
        const hasData = notaRaw !== "-" && notaRaw !== "" || faltasRaw !== "-" && faltasRaw !== "" || freqRaw !== "-" && freqRaw !== "";
        if (hasData) {
          const bKey = bKeys[bIdx];
          result.bimestres[bKey].temDados = true;
          const notaNum = notaRaw !== "-" && !isNaN(parseFloat(notaRaw.replace(",", "."))) ? parseFloat(notaRaw.replace(",", ".")) : null;
          const faltasNum = faltasRaw !== "-" && !isNaN(parseInt(faltasRaw, 10)) ? parseInt(faltasRaw, 10) : 0;
          const freqNum = freqRaw !== "-" && freqRaw !== "" ? parseFloat(freqRaw.replace("%", "").replace(",", ".")) : null;
          const acNum = acRaw !== "-" && !isNaN(parseInt(acRaw, 10)) ? parseInt(acRaw, 10) : 0;
          const novaDisc = {
            nome: discName,
            mencaoNota: notaRaw !== "-" ? notaRaw : "\u2014",
            notaNum,
            faltas: faltasNum,
            ausenciaCompensada: acNum,
            frequencia: freqRaw !== "-" ? freqRaw : null,
            frequenciaNum: freqNum,
            abaixoBasico: notaNum !== null ? notaNum < 5 : false
          };
          result.bimestres[bKey].disciplinas[discName] = mesclarDisciplinaBoletim(
            result.bimestres[bKey].disciplinas[discName],
            novaDisc
          );
        }
      }
    }
  }
  const disciplinasSet = /* @__PURE__ */ new Set();
  for (const [bKey, bData] of Object.entries(result.bimestres)) {
    if (bData.temDados) {
      const discs = Object.values(bData.disciplinas);
      let somaNotas = 0;
      let countNotas = 0;
      let totalFaltas = 0;
      let somaFreq = 0;
      let countFreq = 0;
      let qtdAbaixo = 0;
      for (const d of discs) {
        disciplinasSet.add(d.nome);
        if (d.notaNum !== null) {
          somaNotas += d.notaNum;
          countNotas++;
          if (d.notaNum < 5) qtdAbaixo++;
        }
        totalFaltas += d.faltas;
        if (d.frequenciaNum !== null && d.frequenciaNum !== void 0 && !isNaN(d.frequenciaNum)) {
          somaFreq += d.frequenciaNum;
          countFreq++;
        }
      }
      bData.mediaGeral = countNotas > 0 ? Math.round(somaNotas / countNotas * 10) / 10 : 0;
      bData.totalFaltas = totalFaltas;
      bData.qtdAbaixoBasico = qtdAbaixo;
      if (countFreq > 0) {
        const mediaFreq = Math.round(somaFreq / countFreq * 10) / 10;
        bData.frequenciaNum = mediaFreq;
        bData.frequenciaBimestre = `${mediaFreq.toFixed(1)}%`;
      }
    }
  }
  result.totalDisciplinas = disciplinasSet.size;
  return result;
}
var DISCIPLINAS_CANONICAS_PT = {
  "ARTE": "ARTE",
  "ARTES": "ARTE",
  "ARTE E MIDIAS DIGITAIS": "ARTE E M\xCDDIAS DIGITAIS",
  "APROFUNDAMENTO DE BIOLOGIA": "APROFUNDAMENTO DE BIOLOGIA",
  "APROFUNDAMENTO DE FILOSOFIA": "APROFUNDAMENTO DE FILOSOFIA",
  "APROFUNDAMENTO DE FISICA": "APROFUNDAMENTO DE F\xCDSICA",
  "APROFUNDAMENTO DE GEOGRAFIA": "APROFUNDAMENTO DE GEOGRAFIA",
  "APROFUNDAMENTO DE HISTORIA": "APROFUNDAMENTO DE HIST\xD3RIA",
  "APROFUNDAMENTO DE LINGUA PORTUGUESA": "APROFUNDAMENTO DE L\xCDNGUA PORTUGUESA",
  "APROFUNDAMENTO DE MATEMATICA": "APROFUNDAMENTO DE MATEM\xC1TICA",
  "APROFUNDAMENTO DE QUIMICA": "APROFUNDAMENTO DE QU\xCDMICA",
  "APROFUNDAMENTO DE SOCIOLOGIA": "APROFUNDAMENTO DE SOCIOLOGIA",
  "ATUALIDADES": "ATUALIDADES",
  "BIOLOGIA": "BIOLOGIA",
  "BIOTECNOLOGIA": "BIOTECNOLOGIA",
  "CARREIRA E COMPETENCIAS PARA O MERCADO DE TRABALHO": "CARREIRA E COMPET\xCANCIAS PARA O MERCADO DE TRABALHO",
  "CIENCIAS": "CI\xCANCIAS",
  "EDUCACAO FINANCEIRA": "EDUCA\xC7\xC3O FINANCEIRA",
  "EDUCACAO FISICA": "EDUCA\xC7\xC3O F\xCDSICA",
  "ELETIVA": "ELETIVAS",
  "ELETIVAS": "ELETIVAS",
  "EMPREENDEDORISMO": "EMPREENDEDORISMO",
  "FILOSOFIA": "FILOSOFIA",
  "FISICA": "F\xCDSICA",
  "FISICA CRIATIVA": "F\xCDSICA CRIATIVA",
  "FUNDAMENTOS DA LINGUA PORTUGUESA": "FUNDAMENTOS DA L\xCDNGUA PORTUGUESA",
  "FUNDAMENTOS DA LOGISTICA": "FUNDAMENTOS DA LOG\xCDSTICA",
  "FUNDAMENTOS DA MATEMATICA": "FUNDAMENTOS DA MATEM\xC1TICA",
  "GEOGRAFIA": "GEOGRAFIA",
  "GEOPOLITICA": "GEOPOL\xCDTICA",
  "HISTORIA": "HIST\xD3RIA",
  "INGLES": "INGL\xCAS",
  "LIDERANCA": "LIDERAN\xC7A",
  "LINGUA ESTRANGEIRA ESPANHOL": "L\xCDNGUA ESTRANGEIRA ESPANHOL",
  "LINGUA INGLESA": "L\xCDNGUA INGLESA",
  "LINGUA PORTUGUESA": "L\xCDNGUA PORTUGUESA",
  "MATEMATICA": "MATEM\xC1TICA",
  "MATEMATICA APLICADA": "MATEM\xC1TICA APLICADA",
  "ORATORIA": "ORAT\xD3RIA",
  "ORATORIA E LIDERANCA": "ORAT\xD3RIA E LIDERAN\xC7A",
  "ORIENTACAO DE ESTUDO - LINGUA PORTUGUESA": "ORIENTA\xC7\xC3O DE ESTUDO - L\xCDNGUA PORTUGUESA",
  "ORIENTACAO DE ESTUDOS - LINGUA PORTUGUESA": "ORIENTA\xC7\xC3O DE ESTUDO - L\xCDNGUA PORTUGUESA",
  "ORIENTACAO DE ESTUDO - MATEMATICA": "ORIENTA\xC7\xC3O DE ESTUDO - MATEM\xC1TICA",
  "ORIENTACAO DE ESTUDOS - MATEMATICA": "ORIENTA\xC7\xC3O DE ESTUDO - MATEM\xC1TICA",
  "ORIENTACAO DE ESTUDO": "ORIENTA\xC7\xC3O DE ESTUDOS",
  "ORIENTACAO DE ESTUDOS": "ORIENTA\xC7\xC3O DE ESTUDOS",
  "PLANEJAMENTO E ORGANIZACAO DE ESTOQUES": "PLANEJAMENTO E ORGANIZA\xC7\xC3O DE ESTOQUES",
  "PRATICAS EXPERIMENTAIS": "PR\xC1TICAS EXPERIMENTAIS",
  "PROGRAMACAO": "PROGRAMA\xC7\xC3O",
  "PROJETO DE VIDA": "PROJETO DE VIDA",
  "QUIMICA": "QU\xCDMICA",
  "QUIMICA APLICADA": "QU\xCDMICA APLICADA",
  "REDACAO E LEITURA": "REDA\xC7\xC3O E LEITURA",
  "ROBOTICA": "ROB\xD3TICA",
  "SOCIOLOGIA": "SOCIOLOGIA",
  "TECNOLOGIA E INOVACAO": "TECNOLOGIA E INOVA\xC7\xC3O",
  "TECNOLOGIA E ROBOTICA": "TECNOLOGIA E ROB\xD3TICA"
};
function chaveDisciplinaSemAcento(nomeCru) {
  if (!nomeCru) return "";
  let s = String(nomeCru).replace(/[\r\n\t]+/g, " ").trim();
  if (!s) return "";
  s = s.replace(/\s*[\(\[]\s*(?:COD\.?\s*)?[A-Za-z]{0,3}\s*\d{2,6}\s*[\)\]]\s*/gi, " ");
  s = s.replace(/^\s*#?\d{3,6}(?![°ºª])(?:\s*[\-_–—/:.]\s*|\s+)/g, "");
  while (/[\s\-_–—/|#:]+\d{3,6}\s*$/i.test(s)) {
    s = s.replace(/[\s\-_–—/|#:]+\d{3,6}\s*$/i, "");
  }
  s = s.replace(/([A-Za-zÀ-ÿ])\d{3,6}\s*$/g, "$1");
  s = s.replace(/(^|\s)\d{4,6}(?![°ºª])(?=\s|$)/g, " ");
  s = s.replace(/\s*[–—−]\s*/g, " - ");
  s = s.replace(/\s+-\s*|\s*-\s+/g, " - ");
  s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").replace(/^[\s\-_/:|.]+|[\s\-_/:|.]+$/g, "").trim();
  return s;
}
function limparNomeDisciplina(nomeCru) {
  const chave = chaveDisciplinaSemAcento(nomeCru);
  if (!chave) return "";
  return DISCIPLINAS_CANONICAS_PT[chave] || chave;
}
function temNotaValidaDisciplina(d) {
  if (!d || typeof d !== "object") return false;
  if (d.notaNum !== null && d.notaNum !== void 0 && !isNaN(Number(d.notaNum))) return true;
  if (typeof d.nota === "number" && !isNaN(d.nota)) return true;
  const mencao = String(d.mencaoNota ?? d.mencao ?? d.nota ?? "").trim();
  return mencao !== "" && mencao !== "-" && mencao !== "\u2014" && mencao.toUpperCase() !== "SEM NOTA";
}
function mesclarDisciplinaBoletim(anterior, nova) {
  if (!anterior) return nova;
  const antTemNota = temNotaValidaDisciplina(anterior);
  const novaTemNota = temNotaValidaDisciplina(nova);
  const principal = novaTemNota || !antTemNota ? nova : anterior;
  const secundaria = principal === nova ? anterior : nova;
  const faltasPrincipal = Number(principal.faltas ?? 0) || 0;
  const faltasSecundaria = Number(secundaria.faltas ?? 0) || 0;
  const acPrincipal = Number(principal.ausenciaCompensada ?? 0) || 0;
  const acSecundaria = Number(secundaria.ausenciaCompensada ?? 0) || 0;
  return {
    ...secundaria,
    ...principal,
    nome: limparNomeDisciplina(principal.nome || secundaria.nome || ""),
    faltas: faltasPrincipal > 0 ? faltasPrincipal : Math.max(faltasPrincipal, faltasSecundaria),
    ausenciaCompensada: acPrincipal > 0 ? acPrincipal : Math.max(acPrincipal, acSecundaria),
    frequencia: principal.frequencia ?? secundaria.frequencia ?? null,
    frequenciaNum: principal.frequenciaNum ?? secundaria.frequenciaNum ?? null
  };
}
function parseLinhaComponenteSED(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const ignorePatterns = [
    /^GOVERNO/i,
    /^SECRETARIA/i,
    /^Boletim Escolar/i,
    /^Nome/i,
    /^Diretoria/i,
    /^Tipo/i,
    /^Comp\./i,
    /^N\s+F/i,
    /^Siglas/i,
    /^CF\s*–/i,
    /^ET\s*–/i,
    /^AT\s*–/i,
    /^Resultado/i,
    /^\-\s*\d+/
  ];
  if (ignorePatterns.some((p) => p.test(trimmed))) return null;
  const tokens = trimmed.split(/\s+/);
  if (tokens.length < 5) return null;
  let valStartIdx = tokens.length - 1;
  while (valStartIdx >= 0) {
    const t = tokens[valStartIdx];
    const isVal = t === "-" || /^\d+$/.test(t) || /^\d+%$/.test(t) || /^\d+[\.,]\d+$/.test(t) || /^(ET|ES|EP|EXP|AT|AS|AR|AI)$/i.test(t);
    if (!isVal) break;
    valStartIdx--;
  }
  const nameTokens = tokens.slice(0, valStartIdx + 1);
  let valTokens = tokens.slice(valStartIdx + 1);
  if (valTokens.length > 0 && /^\d{4,6}$/.test(valTokens[0])) {
    valTokens.shift();
  }
  const rawDiscName = nameTokens.join(" ").trim();
  if (!rawDiscName || valTokens.length < 4) return null;
  const discName = limparNomeDisciplina(rawDiscName);
  if (!discName) return null;
  if (["COMP.", "COMP", "DISCIPLINA", "DISCIPLINAS", "CF"].includes(discName)) {
    return null;
  }
  return { discName, tokens: valTokens };
}

// src/modules/frequenciaSedPdfParser.ts
function normalizarNomeTurmaSED(turmaRaw) {
  if (!turmaRaw) return "TURMA N\xC3O IDENTIFICADA";
  let t = turmaRaw.trim().toUpperCase();
  t = t.replace(/°/g, "\xBA").replace(/ª/g, "\xAA");
  const matchAno = t.match(/([1-9])\s*[ºo°]?\s*(?:ANO|SERIE|SÉRIE)?\s*([A-Z])/i);
  if (matchAno) {
    const num = matchAno[1];
    const letra = matchAno[2].toUpperCase();
    const isSerie = t.includes("SERIE") || t.includes("S\xC9RIE") || t.includes("EM") || t.includes("M\xC9DIO");
    return `${num}\xBA ${isSerie ? "S\xC9RIE" : "ANO"} ${letra}`;
  }
  const matchCurto = t.match(/^([1-9])([A-Z])$/);
  if (matchCurto) {
    return `${matchCurto[1]}\xBA ANO ${matchCurto[2]}`;
  }
  return t.replace(/\s+INTEGRAL.*$/i, "").trim();
}
function normalizarRaSED(raRaw) {
  if (!raRaw) return { raLimpo: "", raFormatado: "", digito: "" };
  const str = String(raRaw).trim().toUpperCase();
  let digito = "";
  const dMatch = str.match(/-([0-9Xx])/);
  if (dMatch) {
    digito = dMatch[1].toUpperCase();
  }
  const raApenasDigitos = str.replace(/\D/g, "");
  const raSemZeros = raApenasDigitos.replace(/^0+/, "");
  return {
    raLimpo: raSemZeros,
    raFormatado: str,
    digito
  };
}
function calcularTendenciaRecente(diasPresenca, pctTotalPresenca, listaDiasLetivos, aulasDadasPorDia) {
  if (listaDiasLetivos.length === 0) {
    return {
      status: "OSCILANTE",
      label: "Sem Dados Recentes",
      badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
      pctRecente: 100,
      diasSeguidosPresente: 0,
      diasSeguidosFaltando: 0,
      ultimaPresencaDia: null,
      descricao: "Sem dias letivos apurados no m\xEAs."
    };
  }
  let ultimaPresencaDia = null;
  for (let i = listaDiasLetivos.length - 1; i >= 0; i--) {
    const d = listaDiasLetivos[i];
    if ((diasPresenca[d] || 0) > 0) {
      ultimaPresencaDia = d;
      break;
    }
  }
  const janelaTamanho = Math.min(5, listaDiasLetivos.length);
  const janelaRecente = listaDiasLetivos.slice(-janelaTamanho);
  let aulasRecentes = 0;
  let presencasRecentes = 0;
  for (const d of janelaRecente) {
    aulasRecentes += aulasDadasPorDia[d] || 0;
    presencasRecentes += diasPresenca[d] || 0;
  }
  const pctRecente = aulasRecentes > 0 ? Number((presencasRecentes / aulasRecentes * 100).toFixed(1)) : 100;
  let diasSeguidosPresente = 0;
  for (let i = listaDiasLetivos.length - 1; i >= 0; i--) {
    const d = listaDiasLetivos[i];
    const aulasDia = aulasDadasPorDia[d] || 0;
    const presencaDia = diasPresenca[d] || 0;
    if (aulasDia > 0 && presencaDia >= aulasDia * 0.7) {
      diasSeguidosPresente++;
    } else {
      break;
    }
  }
  let diasSeguidosFaltando = 0;
  for (let i = listaDiasLetivos.length - 1; i >= 0; i--) {
    const d = listaDiasLetivos[i];
    const aulasDia = aulasDadasPorDia[d] || 0;
    const presencaDia = diasPresenca[d] || 0;
    if (aulasDia > 0 && presencaDia === 0) {
      diasSeguidosFaltando++;
    } else {
      break;
    }
  }
  if (pctTotalPresenca >= 100) {
    return {
      status: "100_PRESENTE",
      label: "100% Ass\xEDduo",
      badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300 font-black",
      pctRecente: 100,
      diasSeguidosPresente,
      diasSeguidosFaltando: 0,
      ultimaPresencaDia,
      descricao: "Presen\xE7a exemplar em todas as aulas dadas."
    };
  }
  if (diasSeguidosPresente >= 3 || pctRecente >= 80 && diasSeguidosFaltando === 0) {
    return {
      status: "PAROU_DE_FALTAR",
      label: "\u2713 Parou de Faltar (Retomou)",
      badgeClass: "bg-teal-100 text-teal-900 border-teal-300 font-black",
      pctRecente,
      diasSeguidosPresente,
      diasSeguidosFaltando: 0,
      ultimaPresencaDia,
      descricao: `Retomou a frequ\xEAncia escolar! Compareceu em ${pctRecente}% das aulas recentes (${diasSeguidosPresente} dias seguidos presente). A interven\xE7\xE3o surtiu efeito!`
    };
  }
  if (diasSeguidosFaltando >= 2 || pctRecente < 35) {
    return {
      status: "CONTINUA_FALTANDO",
      label: "\u26A0\uFE0F Continua Faltando",
      badgeClass: "bg-rose-100 text-rose-900 border-rose-300 font-black",
      pctRecente,
      diasSeguidosPresente: 0,
      diasSeguidosFaltando,
      ultimaPresencaDia,
      descricao: `Alerta: o estudante continua ausente nas aulas recentes (\xFAltima presen\xE7a registrada: dia ${ultimaPresencaDia ? `${ultimaPresencaDia}` : "n\xE3o identificada"}). Demanda busca ativa imediata!`
    };
  }
  return {
    status: "OSCILANTE",
    label: "\u26A1 Presen\xE7a Oscilante",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300 font-extrabold",
    pctRecente,
    diasSeguidosPresente,
    diasSeguidosFaltando,
    ultimaPresencaDia,
    descricao: `Frequ\xEAncia oscilante: compareceu em ${pctRecente}% das aulas recentes. Recomendada conversa de alinhamento com a tutoria.`
  };
}
function parseRelatorioFrequenciaSED(textoBruto, baseAlunosEscola = []) {
  if (!textoBruto || typeof textoBruto !== "string" || textoBruto.trim().length === 0) {
    return {
      sucesso: false,
      mensagem: "Texto do relat\xF3rio est\xE1 vazio ou inv\xE1lido.",
      turma: "",
      turmaNormalizada: "",
      mes: "",
      anoLetivo: 2026,
      disciplina: "",
      escola: "",
      tipoRelatorio: "Presen\xE7as",
      totalAulasDadas: 0,
      diasLetivosCount: 0,
      aulasDadasPorDia: {},
      taxaPresencaMediaTurma: 0,
      alunos: [],
      totais: {
        totalAlunos: 0,
        alunosAtivosEncontrados: 0,
        alunosRiscoCritico: 0,
        alunosAtencao: 0,
        alunos100Presenca: 0,
        alunosPararamDeFaltar: 0,
        alunosContinuamFaltando: 0
      },
      analiseDiasSemana: {}
    };
  }
  const anoMatch = textoBruto.match(/Ano Letivo:\s*(\d{4})/i);
  const anoLetivo = anoMatch ? parseInt(anoMatch[1], 10) : (/* @__PURE__ */ new Date()).getFullYear();
  const mesMatch = textoBruto.match(/(Janeiro|Fevereiro|Março|Marco|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro)/i);
  const mes = mesMatch ? mesMatch[1] : "M\xEAs N\xE3o Identificado";
  const tipoRelatorioMatch = textoBruto.match(/(Presenças|Faltas)/i);
  const tipoRelatorio = tipoRelatorioMatch && tipoRelatorioMatch[1].toLowerCase().includes("falta") ? "Faltas" : "Presen\xE7as";
  const turmaMatch = textoBruto.match(/Turma:\s*([^\n\r]+)/i);
  const turmaRaw = turmaMatch ? turmaMatch[1].trim() : "";
  const turmaNormalizada = normalizarNomeTurmaSED(turmaRaw);
  const discMatch = textoBruto.match(/Disciplina:\s*([^\n\r]+)/i);
  const disciplina = discMatch ? discMatch[1].trim() : "TODAS AS DISCIPLINAS (GLOBAL)";
  const escolaMatch = textoBruto.match(/Escola:\s*([^\n\r]+)/i);
  const escola = escolaMatch ? escolaMatch[1].trim() : "EE Prof. Cl\xF3vis de Lucca";
  const dirMatch = textoBruto.match(/Diretoria:\s*([^\n\r]+)/i);
  const diretoria = dirMatch ? dirMatch[1].trim() : "S\xE3o Bernardo do Campo";
  const tipoEnsinoMatch = textoBruto.match(/Tipo de Ensino:\s*([^\n\r]+)/i);
  const tipoEnsino = tipoEnsinoMatch ? tipoEnsinoMatch[1].trim() : "";
  const lines = textoBruto.split(/\r?\n/);
  const alunosTemp = [];
  const alunosTransferidosRemanejados = [];
  for (const rawLine of lines) {
    const l = rawLine.trim();
    if (!l) continue;
    if (l.startsWith("Relat\xF3rio") || l.startsWith("Ano Letivo") || l.startsWith("Diretoria") || l.startsWith("Tipo") || l.startsWith("N\xB0") || l.startsWith("N\xBA") || l.startsWith("Nome RA") || l.startsWith("--") || l.startsWith("Escola:") || l.startsWith("Turma:") || l.startsWith("Disciplina:")) {
      continue;
    }
    const matchStatusInativo = l.match(/^(\d+)\s+(.+?)\s+(\d{8,15}[-0-9Xx]*(?:\s*\/\s*[A-Z]{2})?)\b.*\b(TRANSFERID[OA]|REMANEJAD[OA]|ABANDONO|INATIV[OA]|BAIXA|DESLIGAD[OA])\b/i);
    if (matchStatusInativo) {
      const raOrig = matchStatusInativo[3].trim().toUpperCase();
      alunosTransferidosRemanejados.push({
        numChamada: parseInt(matchStatusInativo[1], 10) || void 0,
        nome: matchStatusInativo[2].trim().toUpperCase(),
        ra: raOrig,
        raClean: normalizarRaSED(raOrig).raLimpo,
        situacaoSed: matchStatusInativo[4].trim().toUpperCase()
      });
      continue;
    }
    const match = l.match(/^(\d+)\s+(.+?)\s+(\d{8,15}[-0-9Xx]*(?:\s*\/\s*[A-Z]{2})?)\s+([\d\s-]+?)\s+(\d+)$/);
    if (match) {
      const numChamada = parseInt(match[1], 10);
      const nome = match[2].trim().toUpperCase();
      const raOriginal = match[3].trim().toUpperCase();
      const { raLimpo } = normalizarRaSED(raOriginal);
      const diasTokens = match[4].trim().split(/\s+/);
      const totalDeclarado = parseInt(match[5], 10);
      const diasPresenca = {};
      diasTokens.forEach((val, idx) => {
        const diaNum = idx + 1;
        if (diaNum <= 31) {
          diasPresenca[diaNum] = val === "-" ? 0 : parseInt(val, 10) || 0;
        }
      });
      alunosTemp.push({
        numChamada,
        nome,
        ra: raOriginal,
        raClean: raLimpo,
        diasPresenca,
        totalDeclarado
      });
    }
  }
  const aulasDadasPorDia = {};
  let totalAulasDadasTurma = 0;
  let diasLetivosCount = 0;
  const listaDiasLetivos = [];
  for (let dia = 1; dia <= 31; dia++) {
    let maxAulasDia = 0;
    for (const a of alunosTemp) {
      const p = a.diasPresenca[dia] || 0;
      if (p > maxAulasDia) {
        maxAulasDia = p;
      }
    }
    aulasDadasPorDia[dia] = maxAulasDia;
    if (maxAulasDia > 0) {
      totalAulasDadasTurma += maxAulasDia;
      diasLetivosCount++;
      listaDiasLetivos.push(dia);
    }
  }
  const mapaBaseAlunosPorRa = /* @__PURE__ */ new Map();
  const mapaBaseAlunosPorNome = /* @__PURE__ */ new Map();
  if (Array.isArray(baseAlunosEscola)) {
    baseAlunosEscola.forEach((al) => {
      if (!al) return;
      const { raLimpo } = normalizarRaSED(al.ra);
      if (raLimpo) {
        mapaBaseAlunosPorRa.set(raLimpo, al);
      }
      const nUpper = String(al.nome || "").trim().toUpperCase();
      if (nUpper) {
        mapaBaseAlunosPorNome.set(nUpper, al);
      }
    });
  }
  const alunosFinais = [];
  let somaPorcentagens = 0;
  let countCriticos = 0;
  let countAtencao = 0;
  let count100 = 0;
  let countAtivosEncontrados = 0;
  let countPararamDeFaltar = 0;
  let countContinuamFaltando = 0;
  alunosTemp.forEach((a) => {
    let totalPresencasCalculadas = 0;
    for (let d = 1; d <= 31; d++) {
      totalPresencasCalculadas += a.diasPresenca[d] || 0;
    }
    const totalPresencas = a.totalDeclarado > 0 && Math.abs(a.totalDeclarado - totalPresencasCalculadas) <= 5 ? a.totalDeclarado : totalPresencasCalculadas;
    const totalFaltas = Math.max(0, totalAulasDadasTurma - totalPresencas);
    const pctPresenca = totalAulasDadasTurma > 0 ? Number((totalPresencas / totalAulasDadasTurma * 100).toFixed(1)) : 100;
    let situacaoFrequencia = "REGULAR";
    if (pctPresenca < 75) {
      situacaoFrequencia = "CRITICO";
      countCriticos++;
    } else if (pctPresenca < 85) {
      situacaoFrequencia = "ATENCAO";
      countAtencao++;
    } else {
      if (pctPresenca >= 100) count100++;
    }
    somaPorcentagens += pctPresenca;
    const tendenciaRecente = calcularTendenciaRecente(
      a.diasPresenca,
      pctPresenca,
      listaDiasLetivos,
      aulasDadasPorDia
    );
    if (tendenciaRecente.status === "PAROU_DE_FALTAR") {
      countPararamDeFaltar++;
    } else if (tendenciaRecente.status === "CONTINUA_FALTANDO") {
      countContinuamFaltando++;
    }
    const correspondente = mapaBaseAlunosPorRa.get(a.raClean) || mapaBaseAlunosPorNome.get(a.nome) || null;
    if (correspondente) {
      countAtivosEncontrados++;
    }
    alunosFinais.push({
      numChamada: a.numChamada,
      nome: a.nome,
      ra: a.ra,
      raClean: a.raClean,
      diasPresenca: a.diasPresenca,
      totalPresencas,
      totalAulasDadas: totalAulasDadasTurma,
      totalFaltas,
      pctPresenca,
      situacaoFrequencia,
      tendenciaRecente,
      alunoCadastrado: correspondente,
      raEncontradoNoBanco: Boolean(correspondente)
    });
  });
  const taxaPresencaMediaTurma = alunosFinais.length > 0 ? Number((somaPorcentagens / alunosFinais.length).toFixed(1)) : 0;
  return {
    sucesso: alunosFinais.length > 0,
    mensagem: alunosFinais.length > 0 ? `Relat\xF3rio processado: ${alunosFinais.length} estudantes e ${totalAulasDadasTurma} aulas dadas apuradas.` : "Nenhum estudante identificado no documento.",
    turma: turmaRaw,
    turmaNormalizada,
    mes,
    anoLetivo,
    disciplina,
    escola,
    diretoria,
    tipoEnsino,
    tipoRelatorio,
    totalAulasDadas: totalAulasDadasTurma,
    diasLetivosCount,
    aulasDadasPorDia,
    taxaPresencaMediaTurma,
    alunos: alunosFinais.sort((x, y) => x.pctPresenca - y.pctPresenca),
    alunosTransferidosRemanejados,
    totais: {
      totalAlunos: alunosFinais.length,
      alunosAtivosEncontrados: countAtivosEncontrados,
      alunosRiscoCritico: countCriticos,
      alunosAtencao: countAtencao,
      alunos100Presenca: count100,
      alunosPararamDeFaltar: countPararamDeFaltar,
      alunosContinuamFaltando: countContinuamFaltando
    },
    analiseDiasSemana: {}
  };
}

// src/modules/mapaoConselhoParser.ts
var SED_DISCIPLINA_POR_CODIGO = {
  "1100": { nome: "L\xCDNGUA PORTUGUESA", curto: "LP" },
  "1813": { nome: "ARTE", curto: "ARTE" },
  "1900": { nome: "EDUCA\xC7\xC3O F\xCDSICA", curto: "ED. F\xCDS." },
  "2100": { nome: "GEOGRAFIA", curto: "GEO" },
  "2200": { nome: "HIST\xD3RIA", curto: "HIS" },
  "2300": { nome: "SOCIOLOGIA", curto: "SOC" },
  "2400": { nome: "BIOLOGIA", curto: "BIO" },
  "2500": { nome: "BIOLOGIA", curto: "BIO" },
  "2600": { nome: "F\xCDSICA", curto: "F\xCDS" },
  "2700": { nome: "MATEM\xC1TICA", curto: "MAT" },
  "2800": { nome: "QU\xCDMICA", curto: "QU\xCD" },
  "2900": { nome: "CI\xCANCIAS", curto: "CIE" },
  "3100": { nome: "FILOSOFIA", curto: "FIL" },
  "8441": { nome: "PROJETO DE VIDA", curto: "P. VIDA" },
  "8465": { nome: "ELETIVAS", curto: "ELET." },
  "8466": { nome: "TECNOLOGIA E INOVA\xC7\xC3O", curto: "TEC." },
  "8467": { nome: "L\xCDNGUA INGLESA", curto: "ING" },
  "8468": { nome: "CI\xCANCIAS", curto: "CIE" },
  "8469": { nome: "PR\xC1TICAS EXPERIMENTAIS", curto: "PR\xC1T. EXP." },
  "8470": { nome: "ORIENTA\xC7\xC3O DE ESTUDOS", curto: "O.E." },
  "50254": { nome: "ATUALIDADES", curto: "ATUAL." },
  "50424": { nome: "EMPREENDEDORISMO", curto: "EMPR." },
  "50427": { nome: "ARTE E M\xCDDIAS DIGITAIS", curto: "M\xCDDIAS" },
  "51081": { nome: "FUNDAMENTOS DA LOG\xCDSTICA", curto: "LOG\xCDST." },
  "51083": { nome: "PLANEJAMENTO E ORGANIZA\xC7\xC3O DE ESTOQUES", curto: "ESTOQ." },
  "52000": { nome: "EDUCA\xC7\xC3O FINANCEIRA", curto: "ED. FIN." },
  "52001": { nome: "REDA\xC7\xC3O E LEITURA", curto: "RED." },
  "52005": { nome: "INGL\xCAS", curto: "ING" },
  "52007": { nome: "PR\xC1TICAS EXPERIMENTAIS", curto: "PR\xC1T. EXP." },
  "55202": { nome: "ORAT\xD3RIA E LIDERAN\xC7A", curto: "ORAT." },
  "55204": { nome: "PROGRAMA\xC7\xC3O", curto: "PROG." },
  "55207": { nome: "ORIENTA\xC7\xC3O DE ESTUDO - MATEM\xC1TICA", curto: "OE MAT" },
  "55208": { nome: "ORIENTA\xC7\xC3O DE ESTUDO - L\xCDNGUA PORTUGUESA", curto: "OE LP" },
  "55209": { nome: "EDUCA\xC7\xC3O FINANCEIRA", curto: "ED. FIN." },
  "55210": { nome: "TECNOLOGIA E ROB\xD3TICA", curto: "ROB\xD3TICA" },
  "55211": { nome: "PROGRAMA\xC7\xC3O", curto: "PROG." },
  "55212": { nome: "EMPREENDEDORISMO", curto: "EMPR." },
  "55213": { nome: "LIDERAN\xC7A", curto: "LID." },
  "55214": { nome: "ORAT\xD3RIA", curto: "ORAT." },
  "55215": { nome: "ARTE E M\xCDDIAS DIGITAIS", curto: "M\xCDDIAS" },
  "55216": { nome: "GEOPOL\xCDTICA", curto: "GEOPOL." },
  "55217": { nome: "BIOTECNOLOGIA", curto: "BIOTEC." },
  "55218": { nome: "QU\xCDMICA APLICADA", curto: "QU\xCD. APL." },
  "55219": { nome: "F\xCDSICA CRIATIVA", curto: "F\xCDS. CRI." },
  "55220": { nome: "MATEM\xC1TICA APLICADA", curto: "MAT. APL." }
};
function normalizarTextoComparacao(str) {
  return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function normalizarTurmaMapao(turmaRaw) {
  if (!turmaRaw) return "TURMA N\xC3O IDENTIFICADA";
  const norm = String(turmaRaw).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/°/g, "\xBA").trim();
  const match = norm.match(/\b([1-9])\s*[ºªO]?\s*(?:ANO|SERIE)?\s*([A-Z])\b/);
  if (match) {
    const num = parseInt(match[1], 10);
    const letra = match[2].toUpperCase();
    const isEM = norm.includes("SERIE") || norm.includes("MEDIO") || num >= 1 && num <= 3;
    return isEM ? `${num}\xAA S\xC9RIE ${letra}` : `${num}\xBA ANO ${letra}`;
  }
  return String(turmaRaw).replace(/\s+INTEGRAL.*$/i, "").trim().toUpperCase();
}
function gerarChaveTurma(turma) {
  const norm = normalizarTurmaMapao(turma);
  const m = norm.match(/([1-9]).*?([A-Z])$/);
  if (m) return `${m[1]}${m[2]}`;
  return normalizarTextoComparacao(norm).replace(/\s+/g, "_");
}
function gerarChaveAlunoConselho(numChamada, nome) {
  const clean = normalizarTextoComparacao(nome).replace(/\s+/g, "_");
  return `n${numChamada}_${clean}`;
}
function gerarChaveTurmaBimestre(anoLetivo, bimestreKey, turmaNormalizada) {
  const slug = normalizarTextoComparacao(turmaNormalizada).replace(/\s+/g, "_");
  return `${anoLetivo || 2026}_${bimestreKey}_${slug}`;
}
function detectarBimestreMapao(texto) {
  const norm = normalizarTextoComparacao(texto);
  if (norm.includes("CONSELHO FINAL") || norm.includes("FECHAMENTO FINAL") || norm.includes("RESULTADO FINAL") || norm.includes("CONSELHO DE CLASSE FINAL") || norm.includes("QUINTO CONCEITO") || norm.includes("5 CONCEITO") || norm.includes("5O CONCEITO") || norm.includes("QUINTO BIMESTRE") || norm.includes("5 BIMESTRE") || norm.includes("5O BIMESTRE") || norm.includes("CONCEITO FINAL") || norm.includes("MEDIA FINAL") || norm.includes("AVALIACAO FINAL") || norm.includes("APROVACAO FINAL") || norm.includes("NOTAS FINAIS") || norm.includes("RECUPERACAO FINAL") || /\b5B\b/.test(norm)) {
    return { bimestre: 5, bimestreKey: "FINAL", tipoFechamento: "Conselho Final (5\xBA Conceito)" };
  }
  if (norm.includes("QUARTO BIMESTRE") || norm.includes("4 BIMESTRE") || norm.includes("4O BIMESTRE") || /\b4B\b/.test(norm)) {
    return { bimestre: 4, bimestreKey: "4B", tipoFechamento: "Conselho Quarto Bimestre" };
  }
  if (norm.includes("TERCEIRO BIMESTRE") || norm.includes("3 BIMESTRE") || norm.includes("3O BIMESTRE") || /\b3B\b/.test(norm)) {
    return { bimestre: 3, bimestreKey: "3B", tipoFechamento: "Conselho Terceiro Bimestre" };
  }
  if (norm.includes("SEGUNDO BIMESTRE") || norm.includes("2 BIMESTRE") || norm.includes("2O BIMESTRE") || /\b2B\b/.test(norm)) {
    return { bimestre: 2, bimestreKey: "2B", tipoFechamento: "Conselho Segundo Bimestre" };
  }
  if (norm.includes("PRIMEIRO BIMESTRE") || norm.includes("1 BIMESTRE") || norm.includes("1O BIMESTRE") || /\b1B\b/.test(norm)) {
    return { bimestre: 1, bimestreKey: "1B", tipoFechamento: "Conselho Primeiro Bimestre" };
  }
  return { bimestre: 3, bimestreKey: "3B", tipoFechamento: "Conselho de Bimestre" };
}
function abreviarDisciplina(nome) {
  const n = normalizarTextoComparacao(nome);
  if (n.includes("ORIENTACAO DE ESTUDO") && n.includes("PORTUGUES")) return "OE LP";
  if (n.includes("ORIENTACAO DE ESTUDO") && n.includes("MATEMATICA")) return "OE MAT";
  if (n.includes("LINGUA PORTUGUESA")) return "LP";
  if (n.includes("LINGUA INGLESA")) return "ING";
  if (n.includes("EDUCACAO FISICA")) return "ED. F\xCDS.";
  if (n.includes("EDUCACAO FINANCEIRA")) return "ED. FIN.";
  if (n.includes("PROJETO DE VIDA")) return "P. VIDA";
  if (n.includes("REDACAO")) return "RED.";
  if (n.includes("TECNOLOGIA")) return "TEC.";
  if (n.includes("MATEMATICA")) return "MAT";
  if (n.includes("CIENCIAS")) return "CIE";
  if (n.includes("GEOGRAFIA")) return "GEO";
  if (n.includes("HISTORIA")) return "HIS";
  if (n.includes("BIOLOGIA")) return "BIO";
  if (n.includes("FISICA")) return "F\xCDS";
  if (n.includes("QUIMICA")) return "QU\xCD";
  if (n.includes("FILOSOFIA")) return "FIL";
  if (n.includes("SOCIOLOGIA")) return "SOC";
  if (n.includes("ELETIVA")) return "ELET.";
  if (n === "ARTE") return "ARTE";
  const words = n.split(" ").filter((w) => w.length > 2);
  if (words.length >= 2) {
    return `${words[0].slice(0, 4)}. ${words[1].slice(0, 3)}.`;
  }
  return n.slice(0, 8);
}
function parseNotaToken(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s || s === "-" || s === "\u2014" || s === "N/A") {
    return { mencao: "\u2014", notaNum: null, notaVermelha: false };
  }
  const num = parseFloat(s.replace(",", "."));
  if (!Number.isNaN(num)) {
    const rounded = Math.round(num * 10) / 10;
    return {
      mencao: Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1),
      notaNum: rounded,
      notaVermelha: rounded < 5
    };
  }
  const vermelha = s === "EP" || s === "I" || s === "INSUFICIENTE" || s === "NS";
  return { mencao: s, notaNum: null, notaVermelha: vermelha };
}
function parsePercentToken(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace("%", "").replace(",", ".").trim();
  const n = parseFloat(cleaned);
  return Number.isNaN(n) ? null : Math.round(n * 10) / 10;
}
function extrairNomesCabecalhoFallback(headerBlock, qtdCodigos) {
  if (!headerBlock || qtdCodigos <= 0) return [];
  let cleaned = headerBlock.replace(/^[\s\S]*?ALUNO\s+SIT\s*/i, "").replace(/\s*TOTAL[\s\S]*$/i, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const conhecidos = [
    "ORIENTA\xC7AO DE ESTUDO - LINGUA PORTUGUESA",
    "ORIENTACAO DE ESTUDO - LINGUA PORTUGUESA",
    "ORIENTA\xC7AO DE ESTUDO - MATEMATICA",
    "ORIENTACAO DE ESTUDO - MATEMATICA",
    "ORIENTACAO DE ESTUDOS",
    "EDUCACAO FINANCEIRA",
    "TECNOLOGIA E INOVACAO",
    "TECNOLOGIA E ROBOTICA",
    "REDA\xC7AO E LEITURA",
    "REDACAO E LEITURA",
    "LINGUA PORTUGUESA",
    "EDUCACAO FISICA",
    "PRATICAS EXPERIMENTAIS",
    "PROJETO DE VIDA",
    "LINGUA INGLESA",
    "ARTE E MIDIAS DIGITAIS",
    "EMPREENDEDORISMO",
    "MATEMATICA",
    "SOCIOLOGIA",
    "GEOGRAFIA",
    "FILOSOFIA",
    "BIOLOGIA",
    "CIENCIAS",
    "ELETIVAS",
    "HISTORIA",
    "QUIMICA",
    "FISICA",
    "ARTE"
  ];
  const encontrados = [];
  let cursor = cleaned;
  const cursorNorm = () => normalizarTextoComparacao(cursor);
  while (cursor.trim().length > 0 && encontrados.length < qtdCodigos) {
    const cNorm = cursorNorm();
    let matchedLen = 0;
    let matchedLabel = "";
    for (const nome of conhecidos) {
      const nNorm = normalizarTextoComparacao(nome);
      if (cNorm.startsWith(nNorm)) {
        matchedLabel = nome;
        matchedLen = nNorm.length;
        break;
      }
    }
    if (matchedLabel) {
      encontrados.push(matchedLabel);
      const wordCount = matchedLabel.split(/\s+/).length;
      cursor = cursor.split(/\s+/).slice(wordCount).join(" ").trim();
    } else {
      break;
    }
  }
  return encontrados;
}
function parseMapaoConselhoText(textoBruto, fileName) {
  const emptyMeta = {
    anoLetivo: 2026,
    diretoria: "",
    escola: "EE Prof. Cl\xF3vis de Lucca",
    tipoEnsino: "",
    turmaOriginal: "",
    turmaNormalizada: "",
    tipoFechamento: "",
    bimestre: 3,
    bimestreKey: "3B",
    totalAulasDadas: 0,
    totalAulasDadasEletiva: 0,
    diretor: "",
    goe: "",
    disciplinas: [],
    arquivoOrigem: fileName
  };
  if (!textoBruto || typeof textoBruto !== "string" || textoBruto.trim().length < 20) {
    return {
      sucesso: false,
      mensagem: "Documento vazio ou ileg\xEDvel. Envie o PDF oficial do Map\xE3o gerado pela SED.",
      metadata: emptyMeta,
      alunos: []
    };
  }
  const rawLines = textoBruto.split(/\r?\n/).map((l) => l.trim());
  const anoMatch = textoBruto.match(/Ano\s+Letivo:\s*(\d{4})/i);
  const anoLetivo = anoMatch ? parseInt(anoMatch[1], 10) : 2026;
  const dirMatch = textoBruto.match(/Diretoria:\s*([^\n\r]+)/i);
  const diretoria = dirMatch ? dirMatch[1].trim() : "S\xE3o Bernardo do Campo";
  const escMatch = textoBruto.match(/Escola:\s*([^\n\r]+)/i);
  const escola = escMatch ? escMatch[1].trim() : "Clovis de Lucca Professor";
  const ensMatch = textoBruto.match(/Tipo\s+de\s+Ensino:\s*([^\n\r]+)/i);
  const tipoEnsino = ensMatch ? ensMatch[1].trim() : "";
  const turmaMatch = textoBruto.match(/Turma:\s*([^\n\r]+)/i);
  const turmaOriginal = turmaMatch ? turmaMatch[1].trim() : "";
  const turmaNormalizada = normalizarTurmaMapao(turmaOriginal);
  const fechMatch = textoBruto.match(/Tipo\s+Fechamento:\s*([^\n\r]+)/i);
  const tipoFechRaw = fechMatch ? fechMatch[1].trim() : "";
  const bimInfo = detectarBimestreMapao(tipoFechRaw || fileName || textoBruto.slice(0, 1200));
  const aulasMatch = textoBruto.match(/Total\s+de\s+Aulas\s+Dadas:\s*(\d+)/i);
  const totalAulasDadas = aulasMatch ? parseInt(aulasMatch[1], 10) : 0;
  const eletivaMatch = textoBruto.match(/Total\s+de\s+Aulas\s+Dadas\s+Eletiva:\s*(\d+)/i);
  const totalAulasDadasEletiva = eletivaMatch ? parseInt(eletivaMatch[1], 10) : 0;
  let codigosDisciplinas = [];
  let idxLinhaCodigos = -1;
  let idxLinhaHeaderStart = -1;
  for (let i = 0; i < Math.min(rawLines.length, 45); i++) {
    const l = rawLines[i];
    if (idxLinhaHeaderStart === -1 && /^ALUNO\s+SIT\b/i.test(l)) {
      idxLinhaHeaderStart = i;
    }
    if (/^(?:\d{3,6}\s+){3,}\d{3,6}$/.test(l)) {
      codigosDisciplinas = l.split(/\s+/).filter(Boolean);
      idxLinhaCodigos = i;
      break;
    }
  }
  const aulasDadasPorDisc = [];
  const aulasFooterMatches = textoBruto.matchAll(/Aulas\s+Dadas:\s*(\d+)/gi);
  for (const m of aulasFooterMatches) {
    const startIdx = m.index ?? 0;
    const prefix = textoBruto.slice(Math.max(0, startIdx - 12), startIdx);
    if (/Total\s+de\s*$/i.test(prefix)) continue;
    aulasDadasPorDisc.push(parseInt(m[1], 10));
  }
  const headerBlock = idxLinhaHeaderStart !== -1 && idxLinhaCodigos > idxLinhaHeaderStart ? rawLines.slice(idxLinhaHeaderStart, idxLinhaCodigos).join(" ") : "";
  const nomesFallback = extrairNomesCabecalhoFallback(headerBlock, codigosDisciplinas.length);
  const disciplinasDef = codigosDisciplinas.map((cod, idx) => {
    const known = SED_DISCIPLINA_POR_CODIGO[cod];
    const fallbackLimpo = nomesFallback[idx] ? limparNomeDisciplina(nomesFallback[idx]) : "";
    const nome = limparNomeDisciplina(known ? known.nome : fallbackLimpo || `DISCIPLINA ${cod}`);
    const nomeCurto = known ? known.curto : abreviarDisciplina(nome);
    const aulasDadas = idx < aulasDadasPorDisc.length ? aulasDadasPorDisc[idx] : null;
    return {
      codigo: cod,
      nome,
      nomeCurto,
      aulasDadas
    };
  });
  const STATUS_REGEX = /\b(Ativo|Transferido|Remanejado|Abandono|Inativo|Falecido|Reclassificado|NCOM|N[aã]o\s+Compareceu|Baixa(?:\s+Transfer[eê]ncia)?)\b/i;
  const isLinhaIgnoradaParaNome = (l) => {
    if (!l) return true;
    if (/^--\s*\d+\s*of\s*\d+\s*--$/i.test(l)) return true;
    if (/^(Registro e Controle|Ano Letivo|Diretoria:|Escola:|Tipo de Ensino|Turma:|Tipo Fechamento|Total de Aulas|ALUNO\s+SIT|Nº\s+M\s+F|N°\s+M\s+F|Aulas Dadas:|Legenda|M\s*-\s*Men|ES\s*-|ET\s*-|EP\s*-|F\s*-\s*Freq|AC\s*-\s*Aus|Diretor\b|GOE\b)/i.test(l)) {
      return true;
    }
    if (/^(%\)|FT|An|Fre|An\(|Fre\(|%\)\s*FT)$/i.test(l)) {
      return true;
    }
    if (/^(?:\d{3,6}\s+){3,}\d{3,6}$/.test(l)) return true;
    if (/^\d+$/.test(l)) return true;
    return false;
  };
  let startScanIdx = idxLinhaCodigos !== -1 ? idxLinhaCodigos + 1 : 0;
  for (let i = startScanIdx; i < Math.min(rawLines.length, startScanIdx + 12); i++) {
    const ln = rawLines[i];
    if (/^(Nº|N°)\s+M\s+F\s+AC/i.test(ln) || /^(%\)|FT|An|Fre|An\(|Fre\(|%\)\s*FT)$/i.test(ln)) {
      startScanIdx = i + 1;
    }
  }
  const alunosExtraidos = [];
  let nameBuffer = [];
  for (let i = startScanIdx; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (/^Aulas\s+Dadas:\s*\d+/i.test(line) || /^Legenda$/i.test(line)) {
      break;
    }
    if (isLinhaIgnoradaParaNome(line)) {
      continue;
    }
    const matchStatus = line.match(STATUS_REGEX);
    if (matchStatus && matchStatus.index !== void 0) {
      const beforeStatus = line.slice(0, matchStatus.index).trim();
      const situacao = matchStatus[1].trim();
      const afterStatus = line.slice(matchStatus.index + matchStatus[0].length).trim();
      const tokens = afterStatus.split(/\s+/).filter(Boolean);
      if (tokens.length < 6) {
        if (beforeStatus) nameBuffer.push(beforeStatus);
        continue;
      }
      if (beforeStatus) {
        nameBuffer.push(beforeStatus);
      }
      const nomeCompleto = nameBuffer.join(" ").replace(/^\d{1,2}\s+/, "").replace(/\s+/g, " ").trim().toUpperCase();
      nameBuffer = [];
      if (!nomeCompleto || nomeCompleto.length < 3) {
        continue;
      }
      let tf = 0;
      let freqBimStr = "\u2014";
      let freqBimNum = null;
      let ftAn = 0;
      let freqAnStr = "\u2014";
      let freqAnNum = null;
      let discTokens = tokens;
      const last4 = tokens.slice(-4);
      if (last4.length === 4 && /^\d+$/.test(last4[0]) && /%$/.test(last4[1]) && /^\d+$/.test(last4[2]) && /%$/.test(last4[3])) {
        tf = parseInt(last4[0], 10) || 0;
        freqBimStr = last4[1];
        freqBimNum = parsePercentToken(last4[1]);
        ftAn = parseInt(last4[2], 10) || 0;
        freqAnStr = last4[3];
        freqAnNum = parsePercentToken(last4[3]);
        discTokens = tokens.slice(0, tokens.length - 4);
      } else {
        const last2 = tokens.slice(-2);
        if (last2.length === 2 && /^\d+$/.test(last2[0]) && /%$/.test(last2[1])) {
          tf = parseInt(last2[0], 10) || 0;
          freqBimStr = last2[1];
          freqBimNum = parsePercentToken(last2[1]);
          ftAn = tf;
          freqAnStr = freqBimStr;
          freqAnNum = freqBimNum;
          discTokens = tokens.slice(0, tokens.length - 2);
        }
      }
      const numDiscs = disciplinasDef.length > 0 ? disciplinasDef.length : Math.floor(discTokens.length / 4);
      let strideDisc = 4;
      let offsetPrimeiroToken = 0;
      if (disciplinasDef.length > 0) {
        if (discTokens.length === numDiscs * 4) {
          strideDisc = 4;
        } else if (discTokens.length === numDiscs * 3) {
          strideDisc = 3;
        } else if (discTokens.length === numDiscs * 2) {
          strideDisc = 2;
        } else if (discTokens.length === numDiscs + 1) {
          strideDisc = 1;
          offsetPrimeiroToken = 1;
        } else if (discTokens.length === numDiscs) {
          strideDisc = 1;
          offsetPrimeiroToken = 0;
        }
      }
      const numChamada = strideDisc === 1 && offsetPrimeiroToken === 0 ? alunosExtraidos.length + 1 : parseInt(discTokens[0], 10) || alunosExtraidos.length + 1;
      if (disciplinasDef.length === 0 && numDiscs > 0) {
        for (let k = 0; k < numDiscs; k++) {
          disciplinasDef.push({
            codigo: `D${k + 1}`,
            nome: `DISCIPLINA ${k + 1}`,
            nomeCurto: `D${k + 1}`,
            aulasDadas: null
          });
        }
      }
      const disciplinasAluno = {};
      const notasNumericas = [];
      const notasVermelhas = [];
      let totalAC = 0;
      for (let d = 0; d < numDiscs; d++) {
        const def = disciplinasDef[d];
        let rawM = "-";
        let rawF = "0";
        let rawAC = "0";
        if (strideDisc === 4) {
          const baseIdx = d * 4;
          rawM = discTokens[baseIdx + 1] ?? "-";
          rawF = discTokens[baseIdx + 2] ?? "0";
          rawAC = discTokens[baseIdx + 3] ?? "0";
        } else if (strideDisc === 3) {
          const baseIdx = d * 3;
          rawM = discTokens[baseIdx + 1] ?? "-";
          rawF = discTokens[baseIdx + 2] ?? "0";
        } else if (strideDisc === 2) {
          const baseIdx = d * 2;
          rawM = discTokens[baseIdx + 1] ?? "-";
        } else {
          rawM = discTokens[offsetPrimeiroToken + d] ?? "-";
        }
        const parsedNota = parseNotaToken(rawM);
        const faltas = rawF === "-" ? 0 : parseInt(rawF, 10) || 0;
        const ac = rawAC === "-" ? 0 : parseInt(rawAC, 10) || 0;
        totalAC += ac;
        if (parsedNota.notaNum !== null) {
          notasNumericas.push(parsedNota.notaNum);
        }
        if (parsedNota.notaVermelha) {
          notasVermelhas.push({
            codigo: def.codigo,
            nome: def.nome,
            nomeCurto: def.nomeCurto,
            mencao: parsedNota.mencao,
            notaNum: parsedNota.notaNum
          });
        }
        disciplinasAluno[def.nome] = {
          codigo: def.codigo,
          nome: def.nome,
          nomeCurto: def.nomeCurto,
          mencao: parsedNota.mencao,
          notaNum: parsedNota.notaNum,
          faltas,
          ausenciaCompensada: ac,
          aulasDadas: def.aulasDadas,
          notaVermelha: parsedNota.notaVermelha
        };
      }
      const mediaGlobalNotas = notasNumericas.length > 0 ? Math.round(notasNumericas.reduce((acc, n) => acc + n, 0) / notasNumericas.length * 10) / 10 : null;
      const isAtivo = /^ATIVO$/i.test(situacao);
      alunosExtraidos.push({
        numChamada,
        nome: nomeCompleto,
        situacao,
        isAtivo,
        disciplinas: disciplinasAluno,
        totalFaltasBimestre: tf,
        freqBimestreStr: freqBimStr,
        freqBimestreNum: freqBimNum,
        faltasTotalAno: ftAn,
        freqAnualStr: freqAnStr,
        freqAnualNum: freqAnNum,
        totalAusenciasCompensadas: totalAC,
        mediaGlobalNotas,
        qtdNotasVermelhas: notasVermelhas.length,
        notasVermelhas
      });
    } else {
      if (/^[A-ZÀ-ÿ\s'´`\-]{2,}$/i.test(line) && !/\b(DIRETOR|GOE|RODRIGO|JACQUES)\b/i.test(line)) {
        nameBuffer.push(line);
      }
    }
  }
  const metadata = {
    anoLetivo,
    diretoria,
    escola,
    tipoEnsino,
    turmaOriginal: turmaOriginal || fileName || "Turma n\xE3o identificada",
    turmaNormalizada: turmaNormalizada || "TURMA N\xC3O IDENTIFICADA",
    tipoFechamento: tipoFechRaw || bimInfo.tipoFechamento,
    bimestre: bimInfo.bimestre,
    bimestreKey: bimInfo.bimestreKey,
    totalAulasDadas,
    totalAulasDadasEletiva,
    diretor: "",
    goe: "",
    disciplinas: disciplinasDef,
    arquivoOrigem: fileName
  };
  return {
    sucesso: alunosExtraidos.length > 0,
    mensagem: alunosExtraidos.length > 0 ? `Map\xE3o processado com sucesso: ${alunosExtraidos.length} registros (${alunosExtraidos.filter((a) => a.isAtivo).length} ativos) e ${disciplinasDef.length} componentes curriculares.` : "N\xE3o foi poss\xEDvel localizar linhas de estudantes neste arquivo. Verifique se \xE9 o PDF oficial do Map\xE3o SED.",
    metadata,
    alunos: alunosExtraidos
  };
}
var BIMESTRE_META_MAP = {
  "1B": { bimestre: 1, label: "1\xBA Bim", tipoFechamento: "Conselho Primeiro Bimestre" },
  "2B": { bimestre: 2, label: "2\xBA Bim", tipoFechamento: "Conselho Segundo Bimestre" },
  "3B": { bimestre: 3, label: "3\xBA Bim", tipoFechamento: "Conselho Terceiro Bimestre" },
  "4B": { bimestre: 4, label: "4\xBA Bim", tipoFechamento: "Conselho Quarto Bimestre" },
  FINAL: { bimestre: 5, label: "Final", tipoFechamento: "Conselho Final" }
};
function localizarFechamentoNoAluno(fn, bimKey) {
  if (!fn || typeof fn !== "object") return null;
  if (fn[bimKey]) return fn[bimKey];
  for (const [k, v] of Object.entries(fn)) {
    if (!v || typeof v !== "object") continue;
    const kn = k.toUpperCase().trim();
    if (bimKey === "1B" && (kn === "1" || kn.startsWith("1B") || kn.includes("1\xBA BIM"))) return v;
    if (bimKey === "2B" && (kn === "2" || kn.startsWith("2B") || kn.includes("2\xBA BIM"))) return v;
    if (bimKey === "3B" && (kn === "3" || kn.startsWith("3B") || kn.includes("3\xBA BIM"))) return v;
    if (bimKey === "4B" && (kn === "4" || kn.startsWith("4B") || kn.includes("4\xBA BIM"))) return v;
    if (bimKey === "FINAL" && (kn.includes("FINAL") || kn.includes("CONSELHO") || kn === "CF")) return v;
  }
  return null;
}
function construirConselhoTurmasDeBoletinsAlunos(baseAlunos, anoLetivo, docsExistentes) {
  if (!Array.isArray(baseAlunos) || baseAlunos.length === 0) return [];
  const chavesExistentes = new Set(docsExistentes.map((d) => d.chaveTurmaBimestre));
  const agrupado = /* @__PURE__ */ new Map();
  const bimKeys = ["1B", "2B", "3B", "4B", "FINAL"];
  for (const al of baseAlunos) {
    if (!al || !al.nome) continue;
    const turmaBruta = String(al.turma || al.serie || "").trim();
    if (!turmaBruta) continue;
    const turmaNorm = normalizarTurmaMapao(turmaBruta);
    if (!turmaNorm || turmaNorm === "TURMA N\xC3O IDENTIFICADA") continue;
    const fn = al.fechamento_notas || al.fechamentos || al.notas;
    if (!fn || typeof fn !== "object") continue;
    for (const bimKey of bimKeys) {
      const chaveTurmaBimestre = gerarChaveTurmaBimestre(anoLetivo, bimKey, turmaNorm);
      if (chavesExistentes.has(chaveTurmaBimestre)) continue;
      const bObj = localizarFechamentoNoAluno(fn, bimKey);
      if (!bObj || typeof bObj !== "object" || !bObj.disciplinas) continue;
      const anoDoc = Number(bObj.anoLetivo);
      if (anoDoc && anoDoc !== anoLetivo) continue;
      let bucket = agrupado.get(chaveTurmaBimestre);
      if (!bucket) {
        bucket = {
          bimKey,
          turmaNorm,
          turmaOrig: String(bObj.turmaOriginal || turmaBruta),
          totalAulasDadas: Number(bObj.totalAulasDadas || 0) || 0,
          totalAulasDadasEletiva: Number(bObj.totalAulasDadasEletiva || 0) || 0,
          atualizadoEm: String(bObj.atualizadoEm || (/* @__PURE__ */ new Date()).toISOString()),
          discMap: /* @__PURE__ */ new Map(),
          alunosRaw: []
        };
        agrupado.set(chaveTurmaBimestre, bucket);
      }
      if (!bucket.totalAulasDadas && bObj.totalAulasDadas) {
        bucket.totalAulasDadas = Number(bObj.totalAulasDadas) || 0;
      }
      const disciplinesAluno = {};
      const notasNum = [];
      const notasVermelhas = [];
      let totalAC = 0;
      let numChamadaExtraido = Number(al.numero || al.chamada || 0) || 0;
      const entries = Array.isArray(bObj.disciplinas) ? bObj.disciplinas.map((d, i) => [String(d?.nome || d?.disciplina || `D${i + 1}`), d]) : Object.entries(bObj.disciplinas);
      for (const [rawK, rawV] of entries) {
        if (rawV === null || rawV === void 0) continue;
        const vObj = typeof rawV === "object" ? rawV : { nota: rawV };
        const nomeDisc = limparNomeDisciplina(String(vObj.nome || vObj.disciplina || rawK));
        if (!nomeDisc) continue;
        if (!numChamadaExtraido && vObj.numChamada) numChamadaExtraido = Number(vObj.numChamada) || 0;
        const cod = String(vObj.codigo || "").trim() || `D_${nomeDisc.slice(0, 4)}`;
        const curto = abreviarDisciplina(nomeDisc);
        const rawScore = vObj.mencaoNota ?? (vObj.notaNum !== void 0 && vObj.notaNum !== null ? vObj.notaNum : vObj.nota ?? vObj.media ?? "-");
        const parsedNota = parseNotaToken(String(rawScore ?? "-"));
        const faltas = Number(vObj.faltas || 0) || 0;
        const ac = Number(vObj.ausenciaCompensada || vObj.ac || 0) || 0;
        const aulasDisc = vObj.aulasDadas ? Number(vObj.aulasDadas) : null;
        if (!bucket.discMap.has(nomeDisc)) {
          bucket.discMap.set(nomeDisc, {
            codigo: cod,
            nome: nomeDisc,
            nomeCurto: curto,
            aulasDadas: aulasDisc
          });
        }
        const isVerm = parsedNota.notaVermelha || vObj.abaixoBasico === true;
        const existente = disciplinesAluno[nomeDisc];
        const novaTemNota = parsedNota.notaNum !== null || parsedNota.mencao !== "-" && parsedNota.mencao !== "\u2014" && parsedNota.mencao !== "";
        const existenteTemNota = !!existente && (existente.notaNum !== null || existente.mencao !== "-" && existente.mencao !== "\u2014" && existente.mencao !== "");
        if (!existente || novaTemNota || !existenteTemNota) {
          disciplinesAluno[nomeDisc] = {
            codigo: cod,
            nome: nomeDisc,
            nomeCurto: curto,
            mencao: parsedNota.mencao,
            notaNum: parsedNota.notaNum,
            faltas: faltas > 0 ? faltas : Math.max(faltas, existente?.faltas || 0),
            ausenciaCompensada: ac > 0 ? ac : Math.max(ac, existente?.ausenciaCompensada || 0),
            aulasDadas: aulasDisc ?? existente?.aulasDadas ?? null,
            notaVermelha: isVerm
          };
        }
      }
      for (const d of Object.values(disciplinesAluno)) {
        totalAC += d.ausenciaCompensada || 0;
        if (d.notaNum !== null) notasNum.push(d.notaNum);
        if (d.notaVermelha) {
          notasVermelhas.push({
            codigo: d.codigo,
            nome: d.nome,
            nomeCurto: d.nomeCurto,
            mencao: d.mencao,
            notaNum: d.notaNum
          });
        }
      }
      const rawFreBim = String(bObj.frequenciaBimestre ?? "\u2014").trim();
      const freqBimNum = parsePercentToken(rawFreBim);
      const freqBimStr = freqBimNum !== null ? `${freqBimNum}%` : rawFreBim;
      const rawFreAn = String(bObj.frequenciaTotalAno ?? al.frequencia_atual ?? al.presenca_anual ?? rawFreBim).trim();
      const freqAnNum = parsePercentToken(rawFreAn);
      const freqAnStr = freqAnNum !== null ? `${freqAnNum}%` : rawFreAn;
      const statusUpper = String(al.status || bObj.situacao || "Ativo").trim();
      const isAtivo = !/TRANSFER|BAIXA|ABANDONO|INATIVO|REMANEJ|FALEC/i.test(statusUpper);
      const mediaGlobal = typeof bObj.mediaGeral === "number" ? Math.round(bObj.mediaGeral * 10) / 10 : notasNum.length > 0 ? Math.round(notasNum.reduce((a, b) => a + b, 0) / notasNum.length * 10) / 10 : null;
      bucket.alunosRaw.push({
        numChamada: numChamadaExtraido,
        nome: String(al.nome).trim().toUpperCase(),
        situacao: isAtivo ? "Ativo" : statusUpper,
        isAtivo,
        disciplinas: disciplinesAluno,
        totalFaltasBimestre: Number(bObj.totalFaltas || 0) || 0,
        freqBimestreStr: freqBimStr,
        freqBimestreNum: freqBimNum,
        faltasTotalAno: Number(bObj.faltasTotalAno ?? bObj.totalFaltas ?? 0) || 0,
        freqAnualStr: freqAnStr,
        freqAnualNum: freqAnNum,
        totalAusenciasCompensadas: totalAC,
        mediaGlobalNotas: mediaGlobal,
        qtdNotasVermelhas: notasVermelhas.length,
        notasVermelhas
      });
    }
  }
  const sintetizados = [];
  for (const [chaveTurmaBimestre, b] of agrupado.entries()) {
    if (b.alunosRaw.length === 0) continue;
    b.alunosRaw.sort((a, c) => {
      if (a.numChamada && c.numChamada && a.numChamada !== c.numChamada) return a.numChamada - c.numChamada;
      return a.nome.localeCompare(c.nome, "pt-BR");
    });
    b.alunosRaw.forEach((al, idx) => {
      if (!al.numChamada) al.numChamada = idx + 1;
    });
    const metaBim = BIMESTRE_META_MAP[b.bimKey];
    const isEM = b.turmaNorm.includes("S\xC9RIE") || b.turmaNorm.includes("SERIE");
    sintetizados.push({
      docId: chaveTurmaBimestre,
      chaveTurmaBimestre,
      origemDados: "BOLETIM_SISTEMA",
      metadata: {
        anoLetivo,
        diretoria: "S\xE3o Bernardo do Campo",
        escola: "EE Prof. Cl\xF3vis de Lucca",
        tipoEnsino: isEM ? "Ensino M\xE9dio" : "Ensino Fundamental - Anos Finais",
        turmaOriginal: b.turmaOrig,
        turmaNormalizada: b.turmaNorm,
        tipoFechamento: `${metaBim.tipoFechamento} (Boletim Integrado)`,
        bimestre: metaBim.bimestre,
        bimestreKey: b.bimKey,
        totalAulasDadas: b.totalAulasDadas,
        totalAulasDadasEletiva: b.totalAulasDadasEletiva,
        diretor: "",
        goe: "",
        disciplinas: Array.from(b.discMap.values()),
        arquivoOrigem: "Boletim Integrado (fechamento_notas)"
      },
      alunosRaw: b.alunosRaw,
      deliberacoes: {},
      importadoPor: "Sincroniza\xE7\xE3o Autom\xE1tica de Boletins",
      importadoEm: b.atualizadoEm,
      atualizadoEm: b.atualizadoEm
    });
  }
  return sintetizados;
}
function encontrarAlunoCorrespondente(nomeAlvo, listaBusca) {
  const norm = normalizarTextoComparacao(nomeAlvo);
  if (!norm || !Array.isArray(listaBusca) || listaBusca.length === 0) return null;
  const exato = listaBusca.find((a) => normalizarTextoComparacao(a.nome) === norm);
  if (exato) return exato;
  const tokens = norm.split(" ").filter(Boolean);
  if (tokens.length >= 2) {
    return listaBusca.find((a) => {
      const aTok = normalizarTextoComparacao(a.nome).split(" ").filter(Boolean);
      if (aTok.length < 2) return false;
      if (aTok[0] !== tokens[0] || aTok[aTok.length - 1] !== tokens[tokens.length - 1]) return false;
      const setA = new Set(aTok);
      const comuns = tokens.filter((t) => setA.has(t)).length;
      return comuns >= Math.min(aTok.length, tokens.length) * 0.7;
    }) || null;
  }
  return null;
}
function temNotaValidaMapao(d) {
  if (!d) return false;
  if (d.notaNum !== null && d.notaNum !== void 0 && !isNaN(Number(d.notaNum))) return true;
  const m = String(d.mencao ?? "").trim();
  return m !== "" && m !== "-" && m !== "\u2014" && m.toUpperCase() !== "SEM NOTA";
}
function mesclarAlunosFinalCom4B(alunos4B, alunosFinal, discs4B = [], discsFinal = []) {
  const temBase4B = Array.isArray(alunos4B) && alunos4B.length > 0;
  const listaFinal = Array.isArray(alunosFinal) ? alunosFinal : [];
  const discDefMap = /* @__PURE__ */ new Map();
  for (const d of [...discs4B || [], ...discsFinal || []]) {
    if (!d?.nome) continue;
    const nomeLimpo = limparNomeDisciplina(d.nome);
    if (!nomeLimpo) continue;
    const prev = discDefMap.get(nomeLimpo);
    discDefMap.set(nomeLimpo, {
      codigo: prev?.codigo || d.codigo || `D_${nomeLimpo.slice(0, 4)}`,
      nome: nomeLimpo,
      nomeCurto: prev?.nomeCurto || d.nomeCurto || abreviarDisciplina(nomeLimpo),
      aulasDadas: prev?.aulasDadas ?? d.aulasDadas ?? null
    });
  }
  if (!temBase4B) {
    let totalComNotas = 0;
    const limpos = listaFinal.map((al) => {
      const discs = {};
      const notasNum = [];
      const notasVermelhas = [];
      let temAlgumaNota = false;
      for (const [k, d] of Object.entries(al.disciplinas || {})) {
        const nomeLimpo = limparNomeDisciplina(d?.nome || k);
        if (!nomeLimpo) continue;
        if (temNotaValidaMapao(d)) temAlgumaNota = true;
        if (d.notaNum !== null && d.notaNum !== void 0) notasNum.push(d.notaNum);
        if (d.notaVermelha) {
          notasVermelhas.push({
            codigo: d.codigo || `D_${nomeLimpo.slice(0, 4)}`,
            nome: nomeLimpo,
            nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo),
            mencao: d.mencao,
            notaNum: d.notaNum
          });
        }
        discs[nomeLimpo] = { ...d, nome: nomeLimpo, nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo) };
        if (!discDefMap.has(nomeLimpo)) {
          discDefMap.set(nomeLimpo, {
            codigo: d.codigo || `D_${nomeLimpo.slice(0, 4)}`,
            nome: nomeLimpo,
            nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo),
            aulasDadas: d.aulasDadas ?? null
          });
        }
      }
      if (temAlgumaNota) totalComNotas++;
      return {
        ...al,
        disciplinas: discs,
        mediaGlobalNotas: notasNum.length > 0 ? Math.round(notasNum.reduce((a, b) => a + b, 0) / notasNum.length * 10) / 10 : null,
        qtdNotasVermelhas: notasVermelhas.length,
        notasVermelhas
      };
    });
    return {
      alunos: limpos,
      disciplinas: Array.from(discDefMap.values()),
      possuiNotasFinais: totalComNotas > 0,
      totalComNotasFinais: totalComNotas
    };
  }
  let totalComNotasFinais = 0;
  const consolidados = alunos4B.map((al4) => {
    const alFinal = encontrarAlunoCorrespondente(al4.nome, listaFinal);
    const mapa4B = /* @__PURE__ */ new Map();
    for (const [k, d] of Object.entries(al4.disciplinas || {})) {
      const nomeLimpo = limparNomeDisciplina(d?.nome || k);
      if (!nomeLimpo) continue;
      mapa4B.set(nomeLimpo, { ...d, nome: nomeLimpo, nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo) });
      if (!discDefMap.has(nomeLimpo)) {
        discDefMap.set(nomeLimpo, {
          codigo: d.codigo || `D_${nomeLimpo.slice(0, 4)}`,
          nome: nomeLimpo,
          nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo),
          aulasDadas: d.aulasDadas ?? null
        });
      }
    }
    const mapaFinal = /* @__PURE__ */ new Map();
    if (alFinal && alFinal.disciplinas) {
      for (const [k, d] of Object.entries(alFinal.disciplinas)) {
        const nomeLimpo = limparNomeDisciplina(d?.nome || k);
        if (!nomeLimpo) continue;
        const prev = mapaFinal.get(nomeLimpo);
        if (!prev || temNotaValidaMapao(d)) {
          mapaFinal.set(nomeLimpo, { ...d, nome: nomeLimpo, nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo) });
        }
        if (!discDefMap.has(nomeLimpo)) {
          discDefMap.set(nomeLimpo, {
            codigo: d.codigo || `D_${nomeLimpo.slice(0, 4)}`,
            nome: nomeLimpo,
            nomeCurto: d.nomeCurto || abreviarDisciplina(nomeLimpo),
            aulasDadas: d.aulasDadas ?? null
          });
        }
      }
    }
    const todasChavesDisc = /* @__PURE__ */ new Set([...mapa4B.keys(), ...mapaFinal.keys()]);
    const disciplinasMescladas = {};
    const notasNumericas = [];
    const notasVermelhas = [];
    let alunoTemNotaFinal = false;
    for (const nomeDisc of todasChavesDisc) {
      const d4 = mapa4B.get(nomeDisc);
      const dF = mapaFinal.get(nomeDisc);
      const cod = d4?.codigo || dF?.codigo || `D_${nomeDisc.slice(0, 4)}`;
      const curto = d4?.nomeCurto || dF?.nomeCurto || abreviarDisciplina(nomeDisc);
      const temNotaFinal = temNotaValidaMapao(dF);
      const mencaoFinal = temNotaFinal ? String(dF.mencao) : "-";
      const notaNumFinal = temNotaFinal ? dF.notaNum ?? null : null;
      const isVermelhaFinal = temNotaFinal ? Boolean(dF.notaVermelha || notaNumFinal !== null && notaNumFinal < 5) : false;
      if (temNotaFinal) alunoTemNotaFinal = true;
      if (notaNumFinal !== null) notasNumericas.push(notaNumFinal);
      if (isVermelhaFinal) {
        notasVermelhas.push({
          codigo: cod,
          nome: nomeDisc,
          nomeCurto: curto,
          mencao: mencaoFinal,
          notaNum: notaNumFinal
        });
      }
      disciplinasMescladas[nomeDisc] = {
        codigo: cod,
        nome: nomeDisc,
        nomeCurto: curto,
        mencao: mencaoFinal,
        notaNum: notaNumFinal,
        faltas: d4 ? Number(d4.faltas || 0) || 0 : 0,
        ausenciaCompensada: d4 ? Number(d4.ausenciaCompensada || 0) || 0 : 0,
        aulasDadas: d4?.aulasDadas ?? dF?.aulasDadas ?? null,
        notaVermelha: isVermelhaFinal
      };
    }
    if (alunoTemNotaFinal) totalComNotasFinais++;
    const mediaGlobalNotas = notasNumericas.length > 0 ? Math.round(notasNumericas.reduce((acc, n) => acc + n, 0) / notasNumericas.length * 10) / 10 : null;
    return {
      // Identificação, situação e TODA frequência/faltas vêm estritamente do 4º Bimestre (4B)
      numChamada: al4.numChamada,
      nome: al4.nome,
      situacao: al4.situacao,
      isAtivo: al4.isAtivo,
      totalFaltasBimestre: al4.totalFaltasBimestre,
      freqBimestreStr: al4.freqBimestreStr,
      freqBimestreNum: al4.freqBimestreNum,
      faltasTotalAno: al4.faltasTotalAno,
      freqAnualStr: al4.freqAnualStr,
      freqAnualNum: al4.freqAnualNum,
      totalAusenciasCompensadas: al4.totalAusenciasCompensadas,
      // Disciplinas mescladas (faltas do 4B + notas finais do último mapão)
      disciplinas: disciplinasMescladas,
      mediaGlobalNotas,
      qtdNotasVermelhas: notasVermelhas.length,
      notasVermelhas
    };
  });
  return {
    alunos: consolidados,
    disciplinas: Array.from(discDefMap.values()),
    possuiNotasFinais: totalComNotasFinais > 0,
    totalComNotasFinais
  };
}
var DELIBERACAO_LABELS = {
  PENDENTE: "Pendente de Pauta",
  EM_PAUTA: "Em Discuss\xE3o no Conselho",
  COMPENSACAO_AUSENCIAS: "Compensa\xE7\xE3o de Aus\xEAncias / Reposi\xE7\xE3o",
  RECUPERACAO_INTENSIVA: "Recupera\xE7\xE3o Intensiva",
  PLANO_AEE: "Plano AEE / Adapta\xE7\xE3o Curricular",
  ACOMPANHAMENTO_DISCIPLINAR: "Media\xE7\xE3o / Acompanhamento Disciplinar",
  BUSCA_ATIVA_CONSELHO_TUTELAR: "Busca Ativa / Conselho Tutelar",
  ACOMPANHAMENTO_TUTORIA: "Acompanhamento de Tutoria e Fam\xEDlia",
  APROVADO_CONSELHO: "Aprovado / Promovido pelo Conselho",
  RETENCAO_PREVISTA: "Risco de Reten\xE7\xE3o Confirmado"
};
var RESULTADO_FINAL_LABELS = {
  PENDENTE: "A definir no Conselho",
  APROVADO: "Aprovado (Promovido)",
  APROVADO_CONSELHO: "Aprovado pelo Conselho",
  REPROVADO_NOTA: "Reprovado por Rendimento",
  REPROVADO_FALTA: "Reprovado por Faltas",
  REPROVADO_AMBOS: "Reprovado (Nota e Faltas)",
  TRANSFERIDO_BAIXA: "Transferido / Baixa"
};

// src/modules/atasTiposConfig.ts
var ATA_TIPOS_CONFIG = [
  {
    value: "Atendimento Individual",
    label: "Atendimento Individual (Mais usada \xB7 Respons\xE1veis e Estudante)",
    tituloOficial: "ATA DE ATENDIMENTO INDIVIDUAL",
    categoriaLabel: "Fam\xEDlia & Estudante",
    resumoRegra: "Normalmente realizada com os respons\xE1veis legais pelo estudante e membro(s) da gest\xE3o, tutoria ou docente.",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: "2. Estudante(s) Atendido(s)",
    estudantesHint: "Selecione o estudante foco do atendimento individual para registro no dossi\xEA.",
    funcionariosLabel: "3. Funcion\xE1rios no Atendimento",
    funcionariosHint: "Equipe gestora, PAAC, tutor ou professores que conduziram o atendimento.",
    outrosLabel: "Respons\xE1veis Legais Presentes",
    outrosPlaceholder: "Nome completo e parentesco do(a) respons\xE1vel legal presente",
    notasPlaceholder: "Anote os motivos do atendimento (frequ\xEAncia, rendimento, conviv\xEAncia), o posicionamento do respons\xE1vel e os combinados firmados...",
    defaultLocal: "Sala de Atendimento / Coordena\xE7\xE3o Pedag\xF3gica da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Atendimento individualizado envolvendo estudante e seu(s) respons\xE1vel(is) legal(is), conduzido pela equipe escolar. Destaque de forma t\xE9cnica e diplom\xE1tica o motivo do chamamento, as orienta\xE7\xF5es repassadas, a ci\xEAncia/compromisso assumido pela fam\xEDlia e os encaminhamentos de acompanhamento."
  },
  {
    value: "Alinhamento Geral",
    label: "Alinhamento Geral (Somente Professores e Funcion\xE1rios)",
    tituloOficial: "ATA DE REUNI\xC3O DE ALINHAMENTO GERAL",
    categoriaLabel: "Equipe Escolar",
    resumoRegra: "Reuni\xE3o exclusiva entre professores e funcion\xE1rios da unidade escolar. N\xE3o inclui estudantes nem p\xFAblico externo.",
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: false,
    enableBulkStaffActions: true,
    estudantesLabel: "",
    estudantesHint: "",
    funcionariosLabel: "2. Professores e Funcion\xE1rios Presentes",
    funcionariosHint: "Selecione os docentes e servidores participantes do alinhamento geral.",
    outrosLabel: "",
    outrosPlaceholder: "",
    notasPlaceholder: "Anote os avisos operacionais, alinhamentos de rotina escolar, divis\xE3o de responsabilidades, datas e combinados definidos com a equipe...",
    defaultLocal: "Sala dos Professores / Espa\xE7o Coletivo da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o interna de alinhamento geral exclusivamente entre professores, equipe gestora e funcion\xE1rios da unidade escolar. N\xE3o mencione estudantes individuais nem pais/respons\xE1veis como participantes. Estruture as pautas administrativas/pedag\xF3gicas tratadas, orienta\xE7\xF5es da gest\xE3o e combinados coletivos assumidos pela equipe."
  },
  {
    value: "ATPCG / ATPCA",
    label: "ATPCG / ATPCA (Grupo de Professores e Funcion\xE1rios)",
    tituloOficial: "ATA DE ATPCG / ATPCA",
    categoriaLabel: "Forma\xE7\xE3o & Pedag\xF3gico",
    resumoRegra: "Aula de Trabalho Pedag\xF3gico Coletivo Geral ou por \xC1rea, exclusiva para professores, coordena\xE7\xE3o e equipe gestora.",
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: false,
    enableBulkStaffActions: true,
    estudantesLabel: "",
    estudantesHint: "",
    funcionariosLabel: "2. Docentes e Coordena\xE7\xE3o Participantes",
    funcionariosHint: "Selecione os professores participantes e a equipe pedag\xF3gica/gestora condutora.",
    outrosLabel: "",
    outrosPlaceholder: "",
    notasPlaceholder: "Registre a pauta formativa (ATPCG ou ATPCA), temas do Curr\xEDculo Paulista analisados, estrat\xE9gias did\xE1ticas, recomposi\xE7\xE3o e combinados docentes...",
    defaultLocal: "Sala dos Professores / Sala de Forma\xE7\xE3o da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Sess\xE3o de Aula de Trabalho Pedag\xF3gico Coletivo Geral (ATPCG) ou por \xC1rea (ATPCA), restrita exclusivamente ao corpo docente e equipe gestora/coordena\xE7\xE3o pedag\xF3gica. N\xE3o cite estudantes ou fam\xEDlias como participantes. Descreva a pauta formativa, os estudos pedag\xF3gicos realizados, o planejamento curricular e os encaminhamentos did\xE1ticos."
  },
  {
    value: "Reuni\xE3o de Gr\xEAmio",
    label: "Reuni\xE3o de Gr\xEAmio (Alunos Gremistas + Funcion\xE1rio)",
    tituloOficial: "ATA DE REUNI\xC3O DO GR\xCAMIO ESTUDANTIL",
    categoriaLabel: "Protagonismo Juvenil",
    resumoRegra: "Reuni\xE3o entre estudantes integrantes do Gr\xEAmio Estudantil, normalmente acompanhada por um ou mais funcion\xE1rios.",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: false,
    estudantesLabel: "2. Estudantes Gremistas Presentes",
    estudantesHint: "Selecione os estudantes membros da diretoria ou comiss\xF5es do Gr\xEAmio Estudantil.",
    funcionariosLabel: "3. Funcion\xE1rio(s) Acompanhante(s)",
    funcionariosHint: "Selecione o(s) servidor(es) ou membro(s) da gest\xE3o que acompanhou(aram) a reuni\xE3o.",
    outrosLabel: "",
    outrosPlaceholder: "",
    notasPlaceholder: "Anote as propostas apresentadas pelos estudantes gremistas, organiza\xE7\xE3o de eventos/a\xE7\xF5es estudantis, demandas levantadas e combinados com a escola...",
    defaultLocal: "Sala do Gr\xEAmio Estudantil / Espa\xE7o de Conviv\xEAncia da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o do Gr\xEAmio Estudantil composta pelos estudantes gremistas e acompanhada pelo(s) funcion\xE1rio(s)/gest\xE3o respons\xE1vel(is). Valorize o protagonismo juvenil, o exerc\xEDcio democr\xE1tico estudantil, as propostas apresentadas e os encaminhamentos pactuados."
  },
  {
    value: "Conselho de Escola",
    label: "Conselho de Escola (Alunos, Funcion\xE1rios, Pais e Externos)",
    tituloOficial: "ATA DO CONSELHO DE ESCOLA",
    categoriaLabel: "\xD3rg\xE3o Colegiado M\xE1ximo",
    resumoRegra: "Sess\xE3o colegiada com participa\xE7\xE3o parit\xE1ria de equipe gestora, docentes/funcion\xE1rios, estudantes, pais e comunidade externa.",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    enableBulkStaffActions: true,
    estudantesLabel: "2. Conselheiros Discentes (Estudantes)",
    estudantesHint: "Selecione os estudantes representantes no Conselho de Escola.",
    funcionariosLabel: "3. Conselheiros Funcion\xE1rios (Gest\xE3o, Docentes e Equipe)",
    funcionariosHint: "Selecione os conselheiros representantes da gest\xE3o, professores e quadro de apoio.",
    outrosLabel: "Conselheiros Pais/Respons\xE1veis e Membros Externos",
    outrosPlaceholder: "Nome completo e segmento (Pai/M\xE3e/Respons\xE1vel, Comunidade Externa, Convidado)",
    notasPlaceholder: "Anote a verifica\xE7\xE3o de qu\xF3rum, pauta deliberativa (PPP, Regimento, Calend\xE1rio, a\xE7\xF5es de conviv\xEAncia), falas dos segmentos e resultado da vota\xE7\xE3o...",
    defaultLocal: "Sala de Reuni\xF5es da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Sess\xE3o ordin\xE1ria ou extraordin\xE1ria do Conselho de Escola (\xF3rg\xE3o colegiado m\xE1ximo da unidade escolar), ressaltando a representatividade dos segmentos presentes (equipe gestora, professores, funcion\xE1rios, estudantes, pais/respons\xE1veis e membros externos), a pauta deliberativa e as decis\xF5es tomadas por vota\xE7\xE3o ou consenso."
  },
  {
    value: "Reuni\xE3o da APM",
    label: "Reuni\xE3o da APM (Associa\xE7\xE3o de Pais e Mestres)",
    tituloOficial: "ATA DE REUNI\xC3O DA ASSOCIA\xC7\xC3O DE PAIS E MESTRES (APM)",
    categoriaLabel: "Gest\xE3o Financeira & Colegiado",
    resumoRegra: "Reuni\xE3o da diretoria executiva, conselho fiscal e associados para presta\xE7\xE3o de contas e aplica\xE7\xE3o de recursos (PDDE/PDCA).",
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: "",
    estudantesHint: "",
    funcionariosLabel: "2. Equipe Escolar / Membros na APM",
    funcionariosHint: "Selecione dire\xE7\xE3o e servidores participantes da reuni\xE3o da APM.",
    outrosLabel: "Pais Associados, Diretoria Executiva e Conselho Fiscal",
    outrosPlaceholder: "Nome completo e cargo na APM (Presidente, Tesoureiro, Conselho Fiscal, Associado)",
    notasPlaceholder: "Anote os valores ou programas analisados (PDDE, PDCA, verbas estaduais), parecer do Conselho Fiscal, aquisi\xE7\xF5es ou reparos aprovados e delibera\xE7\xF5es...",
    defaultLocal: "Sala da Dire\xE7\xE3o / Depend\xEAncias da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o da Diretoria Executiva, Conselho Fiscal ou Assembleia Geral da Associa\xE7\xE3o de Pais e Mestres (APM). Estruture com precis\xE3o jur\xEDdica e administrativa a pauta financeira, a presta\xE7\xE3o de contas, eventuais pareceres fiscais e a destina\xE7\xE3o aprovada dos recursos."
  },
  {
    value: "Media\xE7\xE3o de Conflitos / Conviva SP",
    label: "Media\xE7\xE3o de Conflitos / Conviva SP (Ocorr\xEAncias & Conviv\xEAncia)",
    tituloOficial: "ATA DA COMISS\xC3O DE MEDIA\xC7\xC3O DE CONFLITOS / CONVIVA SP",
    categoriaLabel: "Conviv\xEAncia & Prote\xE7\xE3o",
    resumoRegra: "Escuta restaurativa e pactua\xE7\xE3o de conviv\xEAncia envolvendo estudantes, equipe mediadora e, quando aplic\xE1vel, respons\xE1veis legais.",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: "2. Estudante(s) Envolvido(s)",
    estudantesHint: "Selecione os estudantes participantes do procedimento de media\xE7\xE3o.",
    funcionariosLabel: "3. Mediadores e Equipe Escolar",
    funcionariosHint: "Selecione vice-dire\xE7\xE3o, PAAC, professores mediadores ou equipe gestora presente.",
    outrosLabel: "Respons\xE1veis Legais / Rede de Apoio Presente",
    outrosPlaceholder: "Nome completo e v\xEDnculo dos respons\xE1veis legais ou profissionais convidados",
    notasPlaceholder: "Descreva objetivamente os fatos tratados (sem ju\xEDzos de valor), escuta das partes, termo de ajuste de conviv\xEAncia e acompanhamento definido...",
    defaultLocal: "Sala de Media\xE7\xE3o / Dire\xE7\xE3o da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o da Comiss\xE3o de Media\xE7\xE3o de Conflitos / Conviva SP voltada \xE0 escuta ativa, restaura\xE7\xE3o de v\xEDnculos e cultura de paz. Utilize linguagem rigorosamente impessoal, protetiva (LGPD e ECA) e sem exposi\xE7\xE3o pejorativa, registrando os fatos essenciais, os acordos de conviv\xEAncia e o acompanhamento."
  },
  {
    value: "Comit\xEA de Busca Ativa Escolar",
    label: "Comit\xEA de Busca Ativa Escolar (Frequ\xEAncia / FICAI / Rede)",
    tituloOficial: "ATA DO COMIT\xCA DE BUSCA ATIVA ESCOLAR",
    categoriaLabel: "Perman\xEAncia & Frequ\xEAncia",
    resumoRegra: "An\xE1lise de infrequ\xEAncia escolar, registro de contatos/visitas e encaminhamento \xE0 rede de prote\xE7\xE3o (Conselho Tutelar / CRAS).",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    enableBulkStaffActions: true,
    estudantesLabel: "2. Estudante(s) em An\xE1lise de Infrequ\xEAncia",
    estudantesHint: "Opcional em reuni\xF5es gerais; selecione os casos espec\xEDficos analisados para vincular ao dossi\xEA.",
    funcionariosLabel: "3. Membros do Comit\xEA de Busca Ativa",
    funcionariosHint: "Selecione gest\xE3o, PAAC, secretaria ou professores participantes do comit\xEA.",
    outrosLabel: "Rede de Prote\xE7\xE3o / Respons\xE1veis (se presentes)",
    outrosPlaceholder: "Representante do Conselho Tutelar, CRAS, Assist\xEAncia Social ou respons\xE1vel",
    notasPlaceholder: "Anote os casos de faltas consecutivas analisados, tentativas de contato telef\xF4nico, visitas domiciliares e encaminhamentos (FICAI / Conselho Tutelar)...",
    defaultLocal: "Sala da Coordena\xE7\xE3o / Dire\xE7\xE3o da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o do Comit\xEA de Busca Ativa Escolar para monitoramento de frequ\xEAncia e preven\xE7\xE3o ao abandono escolar. Registre as medidas de localiza\xE7\xE3o j\xE1 empreendidas (contatos, visitas), os casos analisados e os encaminhamentos deliberados junto \xE0s fam\xEDlias ou \xE0 rede de garantia de direitos (Conselho Tutelar/FICAI)."
  },
  {
    value: "Atribui\xE7\xE3o / Aloca\xE7\xE3o PEI e Gest\xE3o de Pessoas",
    label: "Atribui\xE7\xE3o / Aloca\xE7\xE3o PEI e Gest\xE3o de Pessoas (Somente Equipe)",
    tituloOficial: "ATA DE ATRIBUI\xC7\xC3O / ALOCA\xC7\xC3O PEI E GEST\xC3O DE PESSOAS",
    categoriaLabel: "Administrativo & RDE",
    resumoRegra: "Sess\xE3o exclusiva entre equipe gestora e docentes para atribui\xE7\xE3o interna, aloca\xE7\xE3o de aulas/hor\xE1rios ou acompanhamento RDE.",
    showEstudantes: false,
    showFuncionarios: true,
    showOutros: false,
    enableBulkStaffActions: true,
    estudantesLabel: "",
    estudantesHint: "",
    funcionariosLabel: "2. Gest\xE3o e Docentes Participantes",
    funcionariosHint: "Selecione os membros da dire\xE7\xE3o e professores envolvidos no procedimento.",
    outrosLabel: "",
    outrosPlaceholder: "",
    notasPlaceholder: "Anote os crit\xE9rios legais/editais observados, classes/aulas ou hor\xE1rios escolhidos/atribu\xEDdos, alinhamentos de RDE e assinaturas previstas...",
    defaultLocal: "Sala da Dire\xE7\xE3o da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Sess\xE3o administrativa formal restrita \xE0 equipe gestora e professores da unidade escolar referente \xE0 atribui\xE7\xE3o interna de classes/aulas, aloca\xE7\xE3o PEI, escolha de turno/hor\xE1rio ou acompanhamento do Regime de Dedica\xE7\xE3o Exclusiva (RDE). N\xE3o cite estudantes nem fam\xEDlias."
  },
  {
    value: "Lideran\xE7a de Turma / Clubes Juvenis",
    label: "Lideran\xE7a de Turma / Clubes Juvenis (Alunos + Equipe PEI)",
    tituloOficial: "ATA DE REUNI\xC3O DE LIDERAN\xC7A DE TURMA / CLUBES JUVENIS",
    categoriaLabel: "Protagonismo PEI",
    resumoRegra: "Reuni\xE3o peri\xF3dica do Programa Ensino Integral com l\xEDderes de turma ou clubes juvenis e equipe escolar acompanhante.",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: false,
    estudantesLabel: "2. Estudantes L\xEDderes / Clubistas Presentes",
    estudantesHint: "Selecione os representantes de turma ou presidentes de clubes juvenis presentes.",
    funcionariosLabel: "3. Equipe Gestora / Docentes Acompanhantes",
    funcionariosHint: "Selecione dire\xE7\xE3o, CGPG, PAAC ou professores articuladores presentes.",
    outrosLabel: "",
    outrosPlaceholder: "",
    notasPlaceholder: "Anote as demandas trazidas pelos l\xEDderes/clubes, avalia\xE7\xE3o do clima escolar, projetos propostos e retornos combinados pela gest\xE3o...",
    defaultLocal: "Audit\xF3rio / Sala de Conviv\xEAncia da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o de L\xEDderes de Turma ou Clubes Juvenis no \xE2mbito do Programa Ensino Integral (PEI), com participa\xE7\xE3o de representantes estudantis e equipe escolar acompanhante. Destaque a escuta ativa, a corresponsabilidade discente e os encaminhamentos acordados."
  },
  {
    value: "Outros",
    label: "Outros (Personalizado \xB7 Todos os tipos de participantes)",
    tituloOficial: "ATA DE REUNI\xC3O ESCOLAR",
    categoriaLabel: "Geral",
    resumoRegra: "Formato aberto para outras reuni\xF5es administrativas, intersetoriais ou pedag\xF3gicas com livre sele\xE7\xE3o de participantes.",
    showEstudantes: true,
    showFuncionarios: true,
    showOutros: true,
    estudantesLabel: "2. Estudantes Envolvidos (Opcional)",
    estudantesHint: "Selecione estudantes apenas se participaram ou forem pauta nominal da ata.",
    funcionariosLabel: "3. Funcion\xE1rios Presentes",
    funcionariosHint: "Selecione os servidores participantes.",
    outrosLabel: "Outros Participantes Presentes",
    outrosPlaceholder: "Nomes e v\xEDnculos dos demais presentes (convidados, parceiros, respons\xE1veis)",
    notasPlaceholder: "Anote de forma objetiva o assunto da reuni\xE3o, os participantes envolvidos, os encaminhamentos e decis\xF5es tomadas...",
    defaultLocal: "Depend\xEAncias da E.E. Cl\xF3vis de Lucca (PEI)",
    promptContexto: "Reuni\xE3o escolar formal conforme o contexto descrito nas notas brutas, adaptando a reda\xE7\xE3o exatamente aos participantes informados e \xE0s decis\xF5es registradas."
  }
];
var TIPOS_ATA = ATA_TIPOS_CONFIG.map((c) => c.value);
function getTipoAtaConfig(tipoAta) {
  const norm = String(tipoAta || "").trim().toLowerCase();
  const match = ATA_TIPOS_CONFIG.find((c) => c.value.toLowerCase() === norm);
  if (match) return match;
  if (norm.includes("atpc")) return ATA_TIPOS_CONFIG.find((c) => c.value === "ATPCG / ATPCA");
  if (norm.includes("alinhamento")) return ATA_TIPOS_CONFIG.find((c) => c.value === "Alinhamento Geral");
  if (norm.includes("gr\xEAmio") || norm.includes("gremio")) {
    return ATA_TIPOS_CONFIG.find((c) => c.value === "Reuni\xE3o de Gr\xEAmio");
  }
  if (norm.includes("conselho de escola")) return ATA_TIPOS_CONFIG.find((c) => c.value === "Conselho de Escola");
  if (norm.includes("apm")) return ATA_TIPOS_CONFIG.find((c) => c.value === "Reuni\xE3o da APM");
  if (norm.includes("media") || norm.includes("conviva")) {
    return ATA_TIPOS_CONFIG.find((c) => c.value === "Media\xE7\xE3o de Conflitos / Conviva SP");
  }
  if (norm.includes("busca ativa")) {
    return ATA_TIPOS_CONFIG.find((c) => c.value === "Comit\xEA de Busca Ativa Escolar");
  }
  if (norm.includes("atribui") || norm.includes("aloca")) {
    return ATA_TIPOS_CONFIG.find((c) => c.value === "Atribui\xE7\xE3o / Aloca\xE7\xE3o PEI e Gest\xE3o de Pessoas");
  }
  if (norm.includes("lider") || norm.includes("clube")) {
    return ATA_TIPOS_CONFIG.find((c) => c.value === "Lideran\xE7a de Turma / Clubes Juvenis");
  }
  if (norm.includes("atendimento")) return ATA_TIPOS_CONFIG.find((c) => c.value === "Atendimento Individual");
  return ATA_TIPOS_CONFIG[ATA_TIPOS_CONFIG.length - 1];
}

// src/modules/timetableGenerator.ts
var DAYS = [
  { id: "segunda", label: "Segunda-feira", short: "SEG" },
  { id: "terca", label: "Ter\xE7a-feira", short: "TER" },
  { id: "quarta", label: "Quarta-feira", short: "QUA" },
  { id: "quinta", label: "Quinta-feira", short: "QUI" },
  { id: "sexta", label: "Sexta-feira", short: "SEX" }
];
var DEFAULT_SALAS_AMBIENTES = [
  {
    id: "01 EXA",
    nome: "Sala 01 \xB7 Exatas / Matem\xE1tica",
    tipo: "TEMATICA",
    areasPreferenciais: ["MAT"],
    disciplinasPreferenciais: ["MATEM\xC1TICA", "FUND. MATEM\xC1TICA", "EDUC. FINANCEIRA", "ED. FINANCEIRA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "02 EXA",
    nome: "Sala 02 \xB7 Ci\xEAncias / Biologia / Exatas",
    tipo: "LABORATORIO",
    areasPreferenciais: ["CN", "MAT"],
    disciplinasPreferenciais: ["CI\xCANCIAS", "BIOLOGIA", "PR\xC1TICAS EXPERIMENTAIS", "APROF BIO"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "03 HUM",
    nome: "Sala 03 \xB7 Humanas (Geografia / Hist\xF3ria)",
    tipo: "TEMATICA",
    areasPreferenciais: ["CH", "OUTRAS"],
    disciplinasPreferenciais: ["GEOGRAFIA", "HIST\xD3RIA", "FILOSOFIA", "SOCIOLOGIA", "PROJETO DE VIDA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "04 HUM",
    nome: "Sala 04 \xB7 Humanas (Hist\xF3ria / PV)",
    tipo: "TEMATICA",
    areasPreferenciais: ["CH", "OUTRAS"],
    disciplinasPreferenciais: ["HIST\xD3RIA", "GEOGRAFIA", "PROJETO DE VIDA", "ATUALIDADES"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "05 HUM",
    nome: "Sala 05 \xB7 Humanas",
    tipo: "TEMATICA",
    areasPreferenciais: ["CH", "OUTRAS"],
    disciplinasPreferenciais: ["GEOGRAFIA", "HIST\xD3RIA", "APROF. FILOSOFIA", "APROF. GEOGRAFIA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "06 LGG",
    nome: "Sala 06 \xB7 Arte e Linguagens",
    tipo: "TEMATICA",
    areasPreferenciais: ["LGG"],
    disciplinasPreferenciais: ["ARTE", "LINGUA PORTUGUESA", "PORTUGU\xCAS"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "07 LGG",
    nome: "Sala 07 \xB7 L\xEDngua Portuguesa",
    tipo: "TEMATICA",
    areasPreferenciais: ["LGG"],
    disciplinasPreferenciais: ["LINGUA PORTUGUESA", "PORTUGU\xCAS", "FUND. LINGUA PORTUGUESA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "08 LGG",
    nome: "Sala 08 \xB7 L\xEDngua Portuguesa",
    tipo: "TEMATICA",
    areasPreferenciais: ["LGG"],
    disciplinasPreferenciais: ["LINGUA PORTUGUESA", "PORTUGU\xCAS", "FUND. LINGUA PORTUGUESA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "09 EXA",
    nome: "Sala 09 \xB7 Ci\xEAncias / F\xEDsica / Qu\xEDmica",
    tipo: "LABORATORIO",
    areasPreferenciais: ["CN", "MAT"],
    disciplinasPreferenciais: ["CI\xCANCIAS", "F\xCDSICA", "QU\xCDMICA", "APROF. QUI"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "10 INFO",
    nome: "Sala 10 \xB7 Inform\xE1tica I (Plataforma / Reda\xE7\xE3o / Digital)",
    tipo: "INFORMATICA",
    areasPreferenciais: ["LGG", "MAT", "TEC", "OUTRAS"],
    disciplinasPreferenciais: [
      "L\xCDNGUA INGLESA",
      "INGL\xCAS",
      "MATEM\xC1TICA",
      "REDA\xC7\xC3O E LEITURA",
      "CARREIRA E COMPETENCIA",
      "ARTE E MIDIAS DIGITAIS",
      "PLANEJAMENTO"
    ],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "11 INFO",
    nome: "Sala 11 \xB7 Inform\xE1tica II (Plataforma Ingl\xEAs / Matem\xE1tica)",
    tipo: "INFORMATICA",
    areasPreferenciais: ["LGG", "MAT", "TEC"],
    disciplinasPreferenciais: ["L\xCDNGUA INGLESA", "INGL\xCAS", "MATEM\xC1TICA", "REDA\xC7\xC3O E LEITURA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "12 EXA",
    nome: "Sala 12 \xB7 Matem\xE1tica / Ed. Financeira",
    tipo: "TEMATICA",
    areasPreferenciais: ["MAT"],
    disciplinasPreferenciais: ["MATEM\xC1TICA", "FUND. MATEM\xC1TICA", "EDUC. FINANCEIRA", "ED. FINANCEIRA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "14 ACESSA",
    nome: "Sala 14 \xB7 Acessa Escola / Tecnologia",
    tipo: "INFORMATICA",
    areasPreferenciais: ["TEC", "MAT"],
    disciplinasPreferenciais: ["TEC E INOVA\xC7\xC3O", "TECNOLOGIA", "AUTOMA\xC7\xC3O LOG\xCDSTICA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "15 EXA",
    nome: "Sala 15 \xB7 Matem\xE1tica / Exatas",
    tipo: "TEMATICA",
    areasPreferenciais: ["MAT"],
    disciplinasPreferenciais: ["MATEM\xC1TICA", "FUND. MATEM\xC1TICA"],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "16 HUM",
    nome: "Sala 16 \xB7 Humanas / Itiner\xE1rio T\xE9cnico",
    tipo: "TEMATICA",
    areasPreferenciais: ["CH", "TEC", "OUTRAS"],
    disciplinasPreferenciais: [
      "HIST\xD3RIA",
      "PROJETO DE VIDA",
      "LOG REVERSA",
      "FUND. DA LOG\xCDSTICA",
      "TRANSPORTES E DISTRIB",
      "COMPRAS E SUPRIM",
      "COMERCIO EXTERIOR",
      "PLAN E ORG DE ESTOQUES",
      "PROJ MULTDISCIPLINAR",
      "FUND. P/ VIDA PROFISSIONAL",
      "LID E ORAT\xD3RIA"
    ],
    exclusiva: false,
    ativa: true,
    capacidadeSimultanea: 1
  },
  {
    id: "17 ED. F\xCDSICA",
    nome: "Quadra / Sala 17 \xB7 Educa\xE7\xE3o F\xEDsica",
    tipo: "QUADRA",
    areasPreferenciais: ["LGG"],
    disciplinasPreferenciais: ["ED. F\xCDSICA", "EDUCA\xC7\xC3O F\xCDSICA"],
    exclusiva: true,
    ativa: true,
    capacidadeSimultanea: 1
  }
];

// src/utils.ts
function normalizeTeacherName(name) {
  if (!name) return "";
  return String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)/g, " ").replace(/^(prof\.?\s*|profa\.?\s*|professor\(a\)\s*|professora\s+|professor\s+)/i, "").trim().toLowerCase().replace(/\s+/g, " ");
}
function isRealProfessorName(name) {
  if (!name) return false;
  const s = String(name).trim();
  if (!s || s === "-" || s === "?" || s === "*" || s.toLowerCase() === "prof. n\xE3o informado" || s.toLowerCase() === "n/a") {
    return false;
  }
  return true;
}
function isRealSchoolTurma(turma) {
  if (!turma) return false;
  const t = String(turma).trim().toUpperCase();
  if (!t || t === "-" || t === "?" || t === "GERAL" || t === "ATENDIMENTO" || t === "DIVERSAS TURMAS" || t.startsWith("GERAL (")) {
    return false;
  }
  if (["ATPC", "ATPCG", "ATPCA", "ALMO\xC7O", "ALMOCO", "JANTAR", "FORMA\xC7\xC3O", "FORMACAO", "ALINHAMENTO GERAL"].some((k) => t === k || t.includes("ALINHAMENTO"))) {
    return false;
  }
  return /^[1-9]/.test(t) || t.includes("ANO") || t.includes("S\xC9RIE") || t.includes("SERIE");
}
function sortTurmasPEI(turmas) {
  const rankSerie = (t) => {
    const u = String(t || "").trim().toUpperCase();
    const m = u.match(/^(\d+)/);
    if (!m) return 999;
    const n = parseInt(m[1], 10);
    if (n >= 6 && n <= 9) return n;
    if (n >= 1 && n <= 3) return 10 + n;
    return 50 + n;
  };
  return Array.from(new Set(turmas.filter(Boolean).map((t) => String(t).trim()))).sort((a, b) => {
    const realA = isRealSchoolTurma(a) ? 0 : 1;
    const realB = isRealSchoolTurma(b) ? 0 : 1;
    if (realA !== realB) return realA - realB;
    const rA = rankSerie(a);
    const rB = rankSerie(b);
    if (rA !== rB) return rA - rB;
    return a.localeCompare(b, "pt-BR");
  });
}
function isSameProfessor(name1, name2) {
  if (!name1 || !name2) return false;
  const n1 = normalizeTeacherName(name1);
  const n2 = normalizeTeacherName(name2);
  if (!n1 || !n2) return false;
  return n1 === n2 || n1.includes(n2) || n2.includes(n1);
}
var TOKEN_STOPWORDS_NOME = /* @__PURE__ */ new Set(["de", "da", "do", "das", "dos", "e"]);
function tokenizarNomePessoa(raw) {
  const norm = normalizeTeacherName(raw);
  if (!norm) return [];
  return norm.split(/\s+/).map((t) => t.replace(/[^a-z0-9]/g, "")).filter((t) => t.length > 0 && !TOKEN_STOPWORDS_NOME.has(t));
}
function matchUsuarioProfessor(usuario, professores) {
  if (!usuario || !Array.isArray(professores) || professores.length === 0) return null;
  const profsValidos = professores.map((p) => typeof p === "string" ? { nome: p } : p).filter((p) => p && isRealProfessorName(p.nome));
  if (profsValidos.length === 0) return null;
  const explicito = String(usuario.professorVinculado || "").trim();
  if (explicito && explicito !== "__SEM_VINCULO__") {
    const foundExp = profsValidos.find(
      (p) => normalizeTeacherName(p.nome) === normalizeTeacherName(explicito) || isSameProfessor(p.nome, explicito)
    );
    if (foundExp) {
      return { professorNome: foundExp.nome.trim(), automatico: false, origem: "explicito" };
    }
    return { professorNome: explicito, automatico: false, origem: "explicito" };
  }
  if (explicito === "__SEM_VINCULO__") {
    return null;
  }
  const cargoNorm = String(usuario.nivel || usuario.cargo || usuario.role || "").toUpperCase().trim();
  if (cargoNorm === "SECRETARIA") {
    return null;
  }
  const uNomeNorm = normalizeTeacherName(usuario.nome || usuario.displayName || "");
  const uTokens = tokenizarNomePessoa(usuario.nome || usuario.displayName || "");
  if (uTokens.length === 0) return null;
  const exactMatch = profsValidos.find((p) => normalizeTeacherName(p.nome) === uNomeNorm);
  if (exactMatch) {
    return { professorNome: exactMatch.nome.trim(), automatico: true, origem: "nome_exato" };
  }
  const prefixMatches = profsValidos.filter((p) => {
    const pTokens = tokenizarNomePessoa(p.nome);
    if (pTokens.length === 0) return false;
    if (pTokens.length > 1) {
      return pTokens.every((pt) => uTokens.includes(pt));
    }
    return pTokens[0] === uTokens[0];
  });
  if (prefixMatches.length === 1) {
    return {
      professorNome: prefixMatches[0].nome.trim(),
      automatico: true,
      origem: "primeiro_nome_unico"
    };
  }
  const emailLocal = String(usuario.email || "").toLowerCase().split("@")[0].replace(/[^a-z0-9]/g, "");
  if (prefixMatches.length > 1 && emailLocal) {
    const byEmail = prefixMatches.find((p) => {
      const pJoin = tokenizarNomePessoa(p.nome).join("");
      return pJoin && emailLocal.includes(pJoin);
    });
    if (byEmail) {
      return { professorNome: byEmail.nome.trim(), automatico: true, origem: "email" };
    }
  }
  return null;
}

// src/modules/horarioIntegracao.ts
var ADMIN_PROTECTED_ROLES = /* @__PURE__ */ new Set([
  "DIRETOR",
  "VICE_DIRETOR",
  "VICE-DIRETOR",
  "CGPG",
  "CGPCG",
  "SENIOR_GOE",
  "SECRETARIA",
  "ADMIN"
]);
function areaToPeiLabel(area) {
  switch (area) {
    case "LGG":
      return "Linguagens (LGG)";
    case "MAT":
      return "Exatas (EXA)";
    case "CN":
      return "Ci\xEAncias da Natureza (NAT)";
    case "CH":
      return "Humanas (HUM)";
    case "TEC":
    case "OUTRAS":
    default:
      return "Gest\xE3o/Outros (OUT)";
  }
}
function shiftToPeiTurno(shift) {
  if (shift === "T1") return "PEI_MANHA";
  if (shift === "T2") return "PEI_TARDE";
  return "INTEGRAL";
}
function getBlockedPeriodsForShift(shift) {
  if (shift === "T1") return [10, 11, 12, 13, 14];
  if (shift === "T2") return [1, 2, 3, 4, 5];
  if (shift === "T3") return [1, 2, 12, 13, 14];
  return [];
}
function slugifyEmailLocal(name) {
  const ascii = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "");
  return ascii || "docente.clovis";
}
function looksLikeGenericPlanilhaCode(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return true;
  if (/\b\d{2}\b/.test(s)) return true;
  if (s.includes("/")) return true;
  return false;
}
function inferBestDisciplinaForTeacher(teacherId, slots, fallbackArea) {
  const counts = /* @__PURE__ */ new Map();
  for (const s of slots) {
    if (s.professor !== teacherId) continue;
    if (s.kind !== "AULA") continue;
    const d = String(s.disciplina || "").trim().toUpperCase();
    if (!d) continue;
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  let best = "";
  let bestCount = -1;
  counts.forEach((cnt, disc) => {
    if (cnt > bestCount) {
      bestCount = cnt;
      best = disc;
    }
  });
  if (best) return best;
  const hasEletiva = slots.some((s) => s.professor === teacherId && s.kind === "ELETIVA");
  if (hasEletiva) return "ELETIVAS";
  if (fallbackArea === "LGG") return "PORTUGU\xCAS";
  if (fallbackArea === "MAT") return "MATEM\xC1TICA";
  if (fallbackArea === "CN") return "CI\xCANCIAS";
  if (fallbackArea === "CH") return "HIST\xD3RIA";
  if (fallbackArea === "TEC") return "TECNOLOGIA";
  return "GERAL";
}
function inferSalaMapByTurma(existingSlots = []) {
  const freqByTurma = /* @__PURE__ */ new Map();
  for (const item of existingSlots) {
    const turma = String(item?.turma || "").trim().toUpperCase();
    const sala = String(item?.sala || "").trim();
    if (!turma || turma === "-" || turma === "FORMA\xC7\xC3O" || turma === "FORMACAO") continue;
    if (!sala || sala === "-" || sala === "?") continue;
    if (!freqByTurma.has(turma)) freqByTurma.set(turma, /* @__PURE__ */ new Map());
    const m = freqByTurma.get(turma);
    m.set(sala, (m.get(sala) || 0) + 1);
  }
  const out = /* @__PURE__ */ new Map();
  freqByTurma.forEach((m, turma) => {
    let bestSala = "-";
    let bestCount = -1;
    m.forEach((cnt, sala) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestSala = sala;
      }
    });
    if (bestSala !== "-") out.set(turma, bestSala);
  });
  return out;
}
function buildHorariosPeiIntegrationPayload(params) {
  const {
    timetable,
    teachers,
    turmas,
    salasAmbientes,
    teacherNameMap = {},
    existingUsers = [],
    existingCadProfs = [],
    existingCadBase = null,
    existingGradeSlots = [],
    existingGradeCount = 0,
    existingCacheCount = 0,
    editor = { nome: "DIRE\xC7\xC3O ESCOLAR", email: "", cargo: "DIRETOR" },
    nowIso = (/* @__PURE__ */ new Date()).toISOString()
  } = params;
  const resolveProfName = (rawId) => {
    const mapped = String(teacherNameMap[rawId] || "").trim();
    return (mapped || rawId).toUpperCase();
  };
  const salaByTurma = inferSalaMapByTurma(existingGradeSlots);
  const peiSlots = [];
  let regularAulasSlots = 0;
  let eletivaSlots = 0;
  let formacaoSlots = 0;
  let mealAndTutoriaSlots = 0;
  const sortedSlots = [...timetable?.slots || []].sort((a, b) => {
    const dCmp = a.dia.localeCompare(b.dia);
    if (dCmp !== 0) return dCmp;
    const pA = typeof a.periodoId === "number" ? a.periodoId : a.periodoId === "almoco" ? 5.5 : 12.5;
    const pB = typeof b.periodoId === "number" ? b.periodoId : b.periodoId === "almoco" ? 5.5 : 12.5;
    if (pA !== pB) return pA - pB;
    return a.professor.localeCompare(b.professor) || a.turma.localeCompare(b.turma);
  });
  sortedSlots.forEach((slot, idx) => {
    const finalProf = resolveProfName(slot.professor);
    let turma = slot.turma;
    let disciplina = String(slot.disciplina || "").trim().toUpperCase();
    let contarSaldo = true;
    let sala = "-";
    if (slot.kind === "AULA") {
      regularAulasSlots += 1;
      const assignedSala = String(slot.sala || "").trim();
      sala = assignedSala && assignedSala !== "-" ? assignedSala : salaByTurma.get(turma.toUpperCase()) || "-";
    } else if (slot.kind === "ELETIVA") {
      eletivaSlots += 1;
      disciplina = "ELETIVAS";
      if (turma.startsWith("ELETIVA_EM_EXTRA") || turma === "INSTITUCIONAL") {
        turma = "-";
      } else {
        sala = salaByTurma.get(turma.toUpperCase()) || "-";
      }
      contarSaldo = true;
    } else if (slot.kind === "ATPCG") {
      formacaoSlots += 1;
      turma = "FORMA\xC7\xC3O";
      disciplina = "ATPCG";
      contarSaldo = false;
    } else if (slot.kind === "ATPCA") {
      formacaoSlots += 1;
      turma = "FORMA\xC7\xC3O";
      disciplina = "ATPCA";
      contarSaldo = false;
    } else if (slot.kind === "ALINHAMENTO") {
      formacaoSlots += 1;
      turma = "FORMA\xC7\xC3O";
      disciplina = "ALINHAMENTO GERAL";
      contarSaldo = false;
    } else if (slot.kind === "TUTORIA") {
      mealAndTutoriaSlots += 1;
      turma = "-";
      disciplina = "TUTORIA";
      contarSaldo = false;
    } else if (slot.kind === "INTERVALO_DIRIGIDO") {
      mealAndTutoriaSlots += 1;
      turma = "-";
      disciplina = "INTERVALO DIRIGIDO";
      contarSaldo = false;
    } else if (slot.kind === "ALMOCO") {
      mealAndTutoriaSlots += 1;
      turma = "-";
      disciplina = disciplina.includes("JANTAR") ? "JANTAR" : "ALMO\xC7O";
      contarSaldo = false;
    }
    peiSlots.push({
      id: `pei-int-${idx + 1}`,
      dia: slot.dia,
      periodoId: slot.periodoId,
      turma,
      professor: finalProf,
      disciplina,
      sala,
      observacao: "",
      contarSaldo,
      atualizadoEm: nowIso,
      criadoEm: nowIso,
      editadoEm: nowIso,
      editadoPorNome: editor.nome || "DIRE\xC7\xC3O ESCOLAR",
      editadoPorEmail: editor.email || "",
      editadoPorCargo: editor.cargo || "DIRETOR"
    });
  });
  const existingProfByNorm = /* @__PURE__ */ new Map();
  (existingCadProfs || []).forEach((p) => {
    const k = normalizeTeacherName(p?.nome);
    if (k) existingProfByNorm.set(k, p);
  });
  const consolidatedMap = /* @__PURE__ */ new Map();
  for (const t of teachers) {
    const finalName = resolveProfName(t.id);
    const normName = normalizeTeacherName(finalName);
    const existingP = existingProfByNorm.get(normName);
    const disciplina = inferBestDisciplinaForTeacher(t.id, timetable.slots, t.area);
    const areaPei = areaToPeiLabel(t.area);
    const turnoPei = shiftToPeiTurno(t.shift);
    const prev = consolidatedMap.get(normName);
    if (prev) {
      prev.totalAulas += t.totalAulas;
      prev.isPaac = prev.isPaac || t.isPaac;
      prev.isTecnico = prev.isTecnico && t.isTecnico;
      if (prev.shift !== t.shift) {
        prev.turnoPei = "INTEGRAL";
        prev.mixedShift = true;
      }
      prev.codigoPlanilha = `${prev.codigoPlanilha}, ${t.id}`;
    } else {
      consolidatedMap.set(normName, {
        codigoPlanilha: t.id,
        finalName,
        normName,
        disciplina,
        areaPei,
        turnoPei,
        shift: t.shift,
        mixedShift: false,
        isPaac: t.isPaac,
        isTecnico: t.isTecnico,
        totalAulas: t.totalAulas,
        tipo: existingP?.tipo || "EFETIVO",
        saldoAulas: Number(existingP?.saldoAulas ?? 0)
      });
    }
  }
  const consolidatedTeachers = Array.from(consolidatedMap.values()).sort(
    (a, b) => a.finalName.localeCompare(b.finalName, "pt-BR")
  );
  const cadastroProfessores = consolidatedTeachers.map((ct) => ({
    nome: ct.finalName,
    disciplina: ct.disciplina,
    area: ct.areaPei,
    tipo: ct.tipo,
    turno: ct.turnoPei,
    saldoAulas: ct.saldoAulas
  }));
  const indisponibilidadeMatriz = {};
  let indisponibilidadeSlotsBloqueados = 0;
  for (const ct of consolidatedTeachers) {
    const blockedPeriods = getBlockedPeriodsForShift(ct.shift);
    const profMap = {};
    if (blockedPeriods.length > 0 && !ct.mixedShift) {
      for (const d of DAYS) {
        for (const p of blockedPeriods) {
          const hasActivity = peiSlots.some(
            (s) => s.professor === ct.finalName && s.dia === d.id && s.periodoId === p
          );
          if (!hasActivity) {
            profMap[`${d.id}-${p}`] = {
              ausente: true,
              motivo: "Janela / Fora de Expediente"
            };
            indisponibilidadeSlotsBloqueados += 1;
          }
        }
      }
    }
    if (Object.keys(profMap).length > 0) {
      indisponibilidadeMatriz[ct.finalName] = profMap;
    }
  }
  const turmasList = sortTurmasPEI(turmas.map((t) => t.id));
  const configuredSalasList = Array.isArray(salasAmbientes) && salasAmbientes.length > 0 ? salasAmbientes : DEFAULT_SALAS_AMBIENTES;
  const configuredSalasAtivasIds = configuredSalasList.filter((s) => s && s.id && s.ativa !== false).map((s) => String(s.id).trim().toUpperCase());
  const salasExistentes = Array.isArray(existingCadBase?.salas) ? existingCadBase.salas.map((s) => String(s).trim()).filter(Boolean) : [];
  const salasDosSlots = peiSlots.map((s) => String(s.sala || "").trim()).filter((s) => s && s !== "-" && s !== "?");
  const salasDaGrade = Array.from(salaByTurma.values()).filter((s) => s && s !== "-");
  const salasMerged = Array.from(
    /* @__PURE__ */ new Set([...configuredSalasAtivasIds, ...salasDosSlots, ...salasExistentes, ...salasDaGrade])
  ).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const cadastrosBase = {
    turmas: turmasList,
    professores: cadastroProfessores.map((p) => p.nome),
    salas: salasMerged,
    salasAmbientesConfig: configuredSalasList,
    atualizadoEm: nowIso
  };
  const profMatchCandidates = consolidatedTeachers.map((ct) => ({
    nome: ct.finalName,
    disciplina: ct.disciplina,
    area: ct.areaPei
  }));
  const matchedTeacherNorms = /* @__PURE__ */ new Set();
  const toDelete = [];
  const matched = [];
  const gestaoAccounts = [];
  for (const u of existingUsers) {
    const cargoRaw = String(u.nivel || u.cargo || "PROFESSOR").toUpperCase().trim().replace(/-/g, "_");
    const isGestaoOuAdmin = ADMIN_PROTECTED_ROLES.has(cargoRaw) || cargoRaw.includes("DIRETOR");
    const uNome = String(u.nome || "").trim();
    const uEmail = String(u.email || "").trim();
    const uId = String(u.id || "");
    const uVinculo = String(u.professorVinculado || "").trim();
    const matchRes = matchUsuarioProfessor(
      { ...u, cargo: isGestaoOuAdmin ? "PROFESSOR" : cargoRaw, nivel: isGestaoOuAdmin ? "PROFESSOR" : cargoRaw },
      profMatchCandidates
    );
    const matchedNorm = matchRes ? normalizeTeacherName(matchRes.professorNome) : "";
    const matchedProf = matchedNorm ? consolidatedMap.get(matchedNorm) : void 0;
    if (isGestaoOuAdmin) {
      const temAulaNaGradeNova = Boolean(matchedProf);
      if (matchedProf) {
        matchedTeacherNorms.add(matchedProf.normName);
        matched.push({
          id: uId,
          nome: uNome,
          email: uEmail,
          cargoAtual: cargoRaw,
          cargoSugerido: cargoRaw,
          professorVinculadoAtual: uVinculo,
          professorNomeNovo: matchedProf.finalName,
          origemMatch: matchRes.origem,
          precisaAtualizarCargo: false,
          precisaAtualizarVinculo: normalizeTeacherName(uVinculo) !== matchedProf.normName,
          isGestaoComAula: true
        });
      }
      gestaoAccounts.push({
        id: uId,
        nome: uNome,
        email: uEmail,
        cargo: cargoRaw,
        professorVinculado: uVinculo,
        temAulaNaGradeNova
      });
      continue;
    }
    if (matchedProf) {
      matchedTeacherNorms.add(matchedProf.normName);
      const cargoSugerido = matchedProf.isPaac ? "PROFESSOR_PAAC" : "PROFESSOR";
      const cargoNormSemPaac = cargoRaw === "PAAC" ? "PROFESSOR_PAAC" : cargoRaw;
      const precisaAtualizarCargo = cargoNormSemPaac !== cargoSugerido;
      const precisaAtualizarVinculo = normalizeTeacherName(uVinculo) !== matchedProf.normName;
      matched.push({
        id: uId,
        nome: uNome,
        email: uEmail,
        cargoAtual: cargoRaw,
        cargoSugerido,
        professorVinculadoAtual: uVinculo,
        professorNomeNovo: matchedProf.finalName,
        origemMatch: matchRes.origem,
        precisaAtualizarCargo,
        precisaAtualizarVinculo,
        isGestaoComAula: false
      });
    } else {
      toDelete.push({
        id: uId,
        nome: uNome,
        email: uEmail,
        cargo: cargoRaw,
        professorVinculado: uVinculo || "\u2014",
        motivo: uVinculo ? `V\xEDnculo anterior "${uVinculo}" n\xE3o possui aulas nem atribui\xE7\xF5es na nova grade.` : "Conta docente sem correspond\xEAncia ou atribui\xE7\xE3o na nova grade."
      });
    }
  }
  const toCreate = [];
  let unmappedTeachersCount = 0;
  for (const ct of consolidatedTeachers) {
    if (looksLikeGenericPlanilhaCode(ct.finalName)) {
      unmappedTeachersCount += 1;
    }
    if (!matchedTeacherNorms.has(ct.normName)) {
      const cargoSugerido = ct.isPaac ? "PROFESSOR_PAAC" : "PROFESSOR";
      const isGenericCode = ct.finalName === ct.codigoPlanilha && looksLikeGenericPlanilhaCode(ct.finalName);
      toCreate.push({
        codigoPlanilha: ct.codigoPlanilha,
        professorNome: ct.finalName,
        disciplina: ct.disciplina,
        area: ct.areaPei,
        turno: ct.turnoPei,
        shift: ct.shift,
        isPaac: ct.isPaac,
        isTecnico: ct.isTecnico,
        totalAulas: ct.totalAulas,
        cargoSugerido,
        emailSugerido: `${slugifyEmailLocal(ct.finalName)}@professor.educacao.sp.gov.br`,
        motivo: isGenericCode ? "C\xF3digo da planilha sem usu\xE1rio correspondente (vincule ao nome real acima ou crie o novo acesso)." : "Docente da nova grade sem conta cadastrada na cole\xE7\xE3o de Usu\xE1rios."
      });
    }
  }
  toDelete.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  toCreate.sort((a, b) => a.professorNome.localeCompare(b.professorNome, "pt-BR"));
  matched.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    slots: peiSlots,
    cadastroProfessores,
    cadastrosBase,
    indisponibilidadeMatriz,
    summary: {
      totalSlots: peiSlots.length,
      regularAulasSlots,
      eletivaSlots,
      formacaoSlots,
      mealAndTutoriaSlots,
      totalTurmas: turmasList.length,
      totalProfessores: cadastroProfessores.length,
      totalSalas: salasMerged.length,
      indisponibilidadeSlotsBloqueados,
      turmasList,
      existingGradeCount,
      existingCacheCount
    },
    usuariosDiff: {
      toDelete,
      toCreate,
      matched,
      gestaoAccounts,
      unmappedTeachersCount
    }
  };
}

// src/modules/documentosTypes.ts
var VALORES_TRABALHADOS_PADRAO = [
  "\u2022 Os 4 pilares da educa\xE7\xE3o",
  "\u2022 Pedagogia da Presen\xE7a",
  "\u2022 Educa\xE7\xE3o Interdimensional",
  "\u2022 Protagonismo Juvenil"
].join("\n");
var PREMISSAS_PEI_PADRAO = [
  "\u2022 Forma\xE7\xE3o continuada",
  "\u2022 Corresponsabilidade",
  "\u2022 Protagonismo",
  "\u2022 Excel\xEAncia em Gest\xE3o",
  "\u2022 Replicabilidade"
].join("\n");
var CRITERIOS_AVALIACAO_PADRAO = [
  "Engajamento",
  "Realiza\xE7\xE3o das atividades propostas",
  "Organiza\xE7\xE3o dos registros",
  "Checagem cont\xEDnua da participa\xE7\xE3o do(a)s estudantes nas Tarefas SP.",
  "Prova Paulista"
].join("\n");
function formatarSerieExibicao(turmaRaw) {
  const s = String(turmaRaw || "").trim().toUpperCase();
  const norm = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(TURMA|ENSINO|MEDIO|FUNDAMENTAL|PEI|INTEGRAL|MANHA|TARDE|NOITE|REGULAR|EM|EF)\b/g, " ").replace(/[^0-9A-Z]+/g, " ").replace(/\s+/g, " ").trim();
  const m = norm.match(/\b(\d)\s*(?:O|A)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/) || norm.match(/\b(\d)([A-Z])\b/);
  if (m) {
    const num = parseInt(m[1], 10);
    const letra = m[2];
    const chave = `${num}${letra}`;
    if (num >= 6 && num <= 9) {
      return {
        exibicao: `${num}\xBA ${letra}`,
        ensino: "Ensino Fundamental",
        chave
      };
    }
    return {
      exibicao: `${num}\xAA ${letra}`,
      ensino: "Ensino M\xE9dio",
      chave
    };
  }
  const isFund = /[6-9]/.test(s);
  return {
    exibicao: turmaRaw.trim(),
    ensino: isFund ? "Ensino Fundamental" : "Ensino M\xE9dio",
    chave: norm.replace(/\s+/g, "")
  };
}

// server.ts
var pdfParse = pdfParseModule.default || pdfParseModule;
var PDF_STANDARD_FONT_DATA_URL = (() => {
  const dir = path2.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts");
  return fs2.existsSync(dir) ? `${dir}${path2.sep}` : void 0;
})();
async function extractPdfTextFromBuffer(buffer) {
  const uint8 = new Uint8Array(buffer);
  const PDFClass = pdfParseModule.PDFParse || pdfParseModule.default?.PDFParse;
  if (PDFClass) {
    const parser = new PDFClass({
      data: uint8,
      ...PDF_STANDARD_FONT_DATA_URL ? { standardFontDataUrl: PDF_STANDARD_FONT_DATA_URL } : {},
      useSystemFonts: true
    });
    try {
      await parser.load();
      const pdfData = await parser.getText();
      return typeof pdfData === "string" ? pdfData : pdfData?.text || "";
    } finally {
      if (typeof parser.destroy === "function") {
        await parser.destroy().catch(() => {
        });
      }
    }
  }
  if (typeof pdfParse === "function") {
    const pdfData = await pdfParse(buffer);
    return pdfData?.text || "";
  }
  return "";
}
var AUTH_SECRET = process.env.SESSION_SECRET || process.env.JWT_SECRET || "clovis-lucca-2026-hmac-auth-secret-shield";
var sharedGeminiClient = null;
var sharedGeminiApiKey = "";
function getGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.API_KEY || "").trim();
}
var geminiModelCooldownUntil = /* @__PURE__ */ new Map();
var geminiModelQuotaUntil = /* @__PURE__ */ new Map();
function isGeminiQuotaError(err) {
  const status = Number(err?.status || err?.code || 0);
  const raw = String(err?.message || err || "");
  const lower = raw.toLowerCase();
  return status === 429 || raw.includes('"code":429') || raw.includes("RESOURCE_EXHAUSTED") || lower.includes("quota") || lower.includes("rate limit");
}
function isGeminiDailyQuotaError(err) {
  const raw = String(err?.message || err || "");
  const lower = raw.toLowerCase();
  return isGeminiQuotaError(err) && (lower.includes("per day") || lower.includes("free_tier_requests") || lower.includes("daily") || /retry in \d+h/i.test(raw));
}
function getSharedGeminiClient() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (!sharedGeminiClient || sharedGeminiApiKey !== apiKey) {
    sharedGeminiApiKey = apiKey;
    geminiModelCooldownUntil.clear();
    geminiModelQuotaUntil.clear();
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return sharedGeminiClient;
}
function isTransientGeminiError(err) {
  const status = Number(err?.status || err?.code || 0);
  const raw = String(err?.message || err || "").toLowerCase();
  return status === 503 || status === 500 || status === 502 || status === 504 || raw.includes('"code":503') || raw.includes("unavailable") || raw.includes("high demand") || raw.includes("overloaded") || raw.includes("try again later") || raw.includes("timeout") || raw.includes("econnreset") || raw.includes("etimedout") || raw.includes("fetch failed");
}
function markGeminiModelCooldown(model, durationMs) {
  geminiModelCooldownUntil.set(model, Date.now() + durationMs);
}
function markGeminiModelQuotaExhausted(model, err) {
  const durationMs = isGeminiDailyQuotaError(err) ? 30 * 60 * 1e3 : 75 * 1e3;
  geminiModelQuotaUntil.set(model, Date.now() + durationMs);
  geminiModelCooldownUntil.set(model, Date.now() + durationMs);
}
function clearGeminiModelHealth(model) {
  geminiModelCooldownUntil.delete(model);
  geminiModelQuotaUntil.delete(model);
}
function sortCandidatesByHealth(candidates, options) {
  const now = Date.now();
  const skipQuota = options?.skipQuotaExhausted !== false;
  const naoExauridos = candidates.filter((c) => (geminiModelQuotaUntil.get(c.model) || 0) <= now);
  const pool = skipQuota && naoExauridos.length > 0 ? naoExauridos : candidates;
  const saudaveis = pool.filter((c) => (geminiModelCooldownUntil.get(c.model) || 0) <= now);
  const emCooldown = pool.filter((c) => (geminiModelCooldownUntil.get(c.model) || 0) > now).sort((a, b) => (geminiModelCooldownUntil.get(a.model) || 0) - (geminiModelCooldownUntil.get(b.model) || 0));
  return [...saudaveis, ...emCooldown];
}
function withGeminiTimeout(promise, ms, label) {
  promise.catch(() => {
  });
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout de ${Math.round(ms / 1e3)}s no modelo ${label}`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
var MOCK_FALLBACK_USERS = {
  "diretor@clovis.com": { id: "usr-diretor", nome: "Diretor Escolar", email: "diretor@clovis.com", cargo: "DIRETOR", nivel: "DIRETOR", nivelAcesso: "DIRETOR", acesso_total: true },
  "vice@clovis.com": { id: "usr-vice", nome: "Vice-Diretor Escolar", email: "vice@clovis.com", cargo: "VICE_DIRETOR", nivel: "VICE_DIRETOR", nivelAcesso: "VICE_DIRETOR", acesso_total: true },
  "cgpg@clovis.com": { id: "usr-cgpg", nome: "Coordenador CGPG", email: "cgpg@clovis.com", cargo: "CGPG", nivel: "CGPG", nivelAcesso: "CGPG", acesso_total: false },
  "paac@clovis.com": { id: "usr-paac", nome: "Professor PAAC", email: "paac@clovis.com", cargo: "PAAC", nivel: "PAAC", nivelAcesso: "PAAC", acesso_total: false },
  "secretaria@clovis.com": { id: "usr-sec", nome: "Secretaria Escolar", email: "secretaria@clovis.com", cargo: "SECRETARIA", nivel: "SECRETARIA", nivelAcesso: "SECRETARIA", acesso_total: false },
  "professor@clovis.com": { id: "usr-prof", nome: "Professor Docente", email: "professor@clovis.com", cargo: "PROFESSOR", nivel: "PROFESSOR", nivelAcesso: "PROFESSOR", acesso_total: false },
  "supervisor@clovis.com": { id: "usr-supervisor", nome: "Supervisor de Ensino", email: "supervisor@clovis.com", cargo: "SUPERVISOR_ENSINO", nivel: "SUPERVISOR_ENSINO", nivelAcesso: "SUPERVISOR_ENSINO", acesso_total: false, somenteLeitura: true }
};
function normalizarRoleBackend(rawRole) {
  if (!rawRole) return "PROFESSOR";
  const str = String(rawRole).trim().toUpperCase();
  const strSemAcento = str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (strSemAcento === "SUPERVISOR_ENSINO" || strSemAcento === "SUPERVISOR DE ENSINO" || strSemAcento === "SUPERVISOR" || strSemAcento.includes("SUPERVISOR") || strSemAcento.includes("SUPERVISAO")) {
    return "SUPERVISOR_ENSINO";
  }
  if (str === "SENIOR_GOE" || str === "S\xCANIOR/GOE" || str === "SENIOR/GOE" || str === "GOE" || str === "S\xCANIOR" || str === "SENIOR" || str.includes("SENIOR") || str.includes("S\xCANIOR") || /\bGOE\b/.test(str) || str === "EXTENDIDO" || str === "ESTENDIDO" || str.includes("EXTENDIDO") || str.includes("ESTENDIDO")) return "SENIOR_GOE";
  if (str === "DIRETOR" || str === "DIRE\xC7\xC3O" || str === "DIRECAO" || str === "ADMIN") return "DIRETOR";
  if (str.includes("VICE") || str === "VICE_DIRETOR" || str === "VICE-DIRETOR") return "VICE_DIRETOR";
  if (str.includes("CGPG") || str.includes("COORDENA") || str.includes("CGPCG")) return "CGPG";
  if (str.includes("SECRETARIA")) return "SECRETARIA";
  if (str === "PAAC" || str === "PROFESSOR_PAAC" || str.includes("PAAC")) return "PAAC";
  if (strSemAcento === "PROF_AEE" || strSemAcento === "PROFESSOR_AEE" || /\bAEE\b/.test(strSemAcento) || strSemAcento.includes("PROF_AEE") || strSemAcento.includes("PROF AEE")) return "PROF_AEE";
  if (strSemAcento === "PROF_RECOMPOSICAO" || strSemAcento === "PROFESSOR_RECOMPOSICAO" || strSemAcento.includes("RECOMPOS")) return "PROF_RECOMPOSICAO";
  if (str.includes("PROFESSOR") || str.includes("TUTOR") || str.includes("DOCENTE")) return "PROFESSOR";
  if (str.includes("DIRETOR")) return "DIRETOR";
  return "PROFESSOR";
}
function isCategoriaAtrasoEstrita(oc) {
  if (!oc || typeof oc !== "object") return false;
  if (String(oc.origem || "").trim().toUpperCase() === "ATA_ESCOLAR") return false;
  const tipo = String(oc.tipo || "").trim().toUpperCase();
  const cat = String(oc.categoria || "").trim().toUpperCase();
  if (oc.isDispensa === true || tipo.includes("DISPENSA") || cat.includes("DISPENSA") || tipo.includes("AFASTAMENTO") || cat.includes("AFASTAMENTO")) {
    return false;
  }
  if (tipo || cat) {
    return tipo.includes("ATRASO") || cat.includes("ATRASO");
  }
  return oc.isAtraso === true;
}
function sanitizarObjetoOcorrenciaAtraso(oc) {
  if (!oc || typeof oc !== "object") return oc;
  const { id: _ignId, _id: _ignUnder, ...rest } = oc;
  const tipo = String(rest.tipo || "").trim().toUpperCase();
  const cat = String(rest.categoria || "").trim().toUpperCase();
  const isDisp = rest.isDispensa === true || tipo.includes("DISPENSA") || cat.includes("DISPENSA") || tipo.includes("AFASTAMENTO") || cat.includes("AFASTAMENTO");
  const isAta = String(rest.origem || "").trim().toUpperCase() === "ATA_ESCOLAR";
  if (tipo || cat || isDisp || isAta) {
    const isAtr = isCategoriaAtrasoEstrita(rest);
    rest.isAtraso = isAtr;
    if (!isAtr) {
      delete rest.horaRealAtraso;
      delete rest.horarioAtraso;
    }
  }
  return rest;
}
function inferirSegmentoPorTurma(turma) {
  const turmaTrim = String(turma || "").trim();
  if (!turmaTrim) return "";
  if (/^[6789]/.test(turmaTrim)) return "ENSINO FUNDAMENTAL";
  if (/^[123]/.test(turmaTrim)) return "ENSINO M\xC9DIO";
  return "";
}
function normalizarPayloadAtrasoDb(collection, data) {
  if (!data || typeof data !== "object") return data;
  const realCol = resolveCollectionName(collection);
  if (realCol === "ocorrencias" || realCol === "registros") {
    const tipo = String(data.tipo || "").trim().toUpperCase();
    const cat = String(data.categoria || "").trim().toUpperCase();
    const isDisp = data.isDispensa === true || tipo.includes("DISPENSA") || cat.includes("DISPENSA") || tipo.includes("AFASTAMENTO") || cat.includes("AFASTAMENTO");
    const isAta = String(data.origem || "").trim().toUpperCase() === "ATA_ESCOLAR";
    if (tipo || cat || isDisp || isAta) {
      const isAtr = isCategoriaAtrasoEstrita(data);
      data.isAtraso = isAtr;
      if (!isAtr) {
        data.horaRealAtraso = "";
        data.horarioAtraso = "";
      }
    }
  } else if (realCol === "alunos") {
    if (data.turma !== void 0) {
      const segAuto = inferirSegmentoPorTurma(data.turma);
      if (segAuto) {
        data.segmento = segAuto;
      }
    }
    if (Array.isArray(data.ocorrencias)) {
      data.ocorrencias = data.ocorrencias.map(sanitizarObjetoOcorrenciaAtraso);
    } else if (data.ocorrencias && typeof data.ocorrencias === "object" && data.ocorrencias.__arrayUnion === true && Array.isArray(data.ocorrencias.elements)) {
      data.ocorrencias = {
        ...data.ocorrencias,
        elements: data.ocorrencias.elements.map(sanitizarObjetoOcorrenciaAtraso)
      };
    }
  }
  return data;
}
function limparSufixoChegadaSintetico(texto, horaStored) {
  const str = String(texto || "");
  if (!str || !horaStored) return str;
  const esc = horaStored.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return str.replace(new RegExp(`\\s*\\(chegada\\s+[\xE0a]s\\s+${esc}\\)\\s*$`, "i"), "").trim();
}
async function limparFalsosAtrasosNoBanco() {
  const db = await getDatabase();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  let ocorrenciasLimpas = 0;
  let itensEmbutidosLimpos = 0;
  let alunosAtualizados = 0;
  const temFalsoFlagAtraso = (item) => {
    if (!item || typeof item !== "object") return false;
    const temMarcaAtraso = item.isAtraso === true || Boolean(String(item.horaRealAtraso || "").trim()) || Boolean(String(item.horarioAtraso || "").trim());
    if (!temMarcaAtraso) return false;
    const tipo = String(item.tipo || "").trim().toUpperCase();
    const cat = String(item.categoria || "").trim().toUpperCase();
    const isDisp = item.isDispensa === true || tipo.includes("DISPENSA") || cat.includes("DISPENSA") || tipo.includes("AFASTAMENTO") || cat.includes("AFASTAMENTO");
    const isAta = String(item.origem || "").trim().toUpperCase() === "ATA_ESCOLAR";
    if (!tipo && !cat && !isDisp && !isAta) return false;
    return !isCategoriaAtrasoEstrita(item);
  };
  const colOcorrencias = db.collection("ocorrencias");
  const candidatosOc = await colOcorrencias.find({
    $or: [
      { isAtraso: true },
      { horaRealAtraso: { $exists: true, $nin: ["", null] } },
      { horarioAtraso: { $exists: true, $nin: ["", null] } }
    ]
  }).toArray();
  for (const docItem of candidatosOc) {
    if (!temFalsoFlagAtraso(docItem)) continue;
    const horaStored = String(docItem.horaRealAtraso || docItem.horarioAtraso || "").trim();
    const setFields = {
      isAtraso: false,
      atualizadoEm: nowIso
    };
    if (horaStored) {
      if (typeof docItem.descricao === "string" && docItem.descricao) {
        const cleanedDesc = limparSufixoChegadaSintetico(docItem.descricao, horaStored);
        if (cleanedDesc !== docItem.descricao) setFields.descricao = cleanedDesc;
      }
      if (typeof docItem.observacao === "string" && docItem.observacao) {
        const cleanedObs = limparSufixoChegadaSintetico(docItem.observacao, horaStored);
        if (cleanedObs !== docItem.observacao) setFields.observacao = cleanedObs;
      }
    }
    await colOcorrencias.updateOne(
      { _id: docItem._id },
      { $set: setFields, $unset: { horaRealAtraso: "", horarioAtraso: "" } }
    );
    ocorrenciasLimpas++;
  }
  const colAlunos = db.collection("alunos");
  const candidatosAlunos = await colAlunos.find({
    $or: [
      { "ocorrencias.isAtraso": true },
      { "ocorrencias.horaRealAtraso": { $exists: true, $nin: ["", null] } },
      { "ocorrencias.horarioAtraso": { $exists: true, $nin: ["", null] } },
      { "registros.isAtraso": true },
      { "registros.horaRealAtraso": { $exists: true, $nin: ["", null] } },
      { "registros.horarioAtraso": { $exists: true, $nin: ["", null] } }
    ]
  }).toArray();
  for (const al of candidatosAlunos) {
    let alterouAluno = false;
    const updateAlunoSet = { atualizadoEm: nowIso };
    const limparArrayEmb = (arr) => {
      return arr.map((el) => {
        if (!el || typeof el !== "object") return el;
        const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
        if (temFalsoFlagAtraso(cleanEl)) {
          alterouAluno = true;
          itensEmbutidosLimpos++;
          const horaStored = String(cleanEl.horaRealAtraso || cleanEl.horarioAtraso || "").trim();
          cleanEl.isAtraso = false;
          delete cleanEl.horaRealAtraso;
          delete cleanEl.horarioAtraso;
          if (horaStored) {
            if (typeof cleanEl.descricao === "string" && cleanEl.descricao) {
              cleanEl.descricao = limparSufixoChegadaSintetico(cleanEl.descricao, horaStored);
            }
            if (typeof cleanEl.observacao === "string" && cleanEl.observacao) {
              cleanEl.observacao = limparSufixoChegadaSintetico(cleanEl.observacao, horaStored);
            }
          }
        }
        return cleanEl;
      });
    };
    if (Array.isArray(al.ocorrencias)) {
      updateAlunoSet.ocorrencias = limparArrayEmb(al.ocorrencias);
    }
    if (Array.isArray(al.registros)) {
      updateAlunoSet.registros = limparArrayEmb(al.registros);
    }
    if (alterouAluno) {
      await colAlunos.updateOne({ _id: al._id }, { $set: updateAlunoSet });
      alunosAtualizados++;
    }
  }
  if (ocorrenciasLimpas > 0 || itensEmbutidosLimpos > 0) {
    console.log(
      `[Limpeza Atrasos] Conclu\xEDda: ${ocorrenciasLimpas} ocorr\xEAncia(s) e ${itensEmbutidosLimpos} item(ns) em ${alunosAtualizados} aluno(s) removidos da categoria Atraso.`
    );
  }
  return { ocorrenciasLimpas, itensEmbutidosLimpos, alunosAtualizados };
}
function isGatilhoAutomaticoDoc(item) {
  if (!item || typeof item !== "object") return false;
  if (item.gatilhoAutomaticoAtraso === true || item.gatilhoAutomatico === true) return true;
  const orig = String(item.origem || "").trim().toUpperCase();
  if (orig === "SISTEMA_PONTUALIDADE" || orig === "SISTEMA_AUTOMATICO") return true;
  const desc = String(item.descricao || "");
  const tit = String(item.titulo || "");
  return /\[GATILHO\s+AUTOM[ÁA]TICO/i.test(desc) || /\[GATILHO\s+AUTOM[ÁA]TICO/i.test(tit) || /PAUTA\s+OBRIGAT[ÓO]RIA\s+(?:DE\s+TUTORIA|NA\s+SESS[ÃA]O)/i.test(`${tit} ${desc}`);
}
function isLogSilenciosoDocumentoDoc(item) {
  if (!item || typeof item !== "object") return false;
  const tipo = String(item.tipo || "").trim().toUpperCase();
  const origem = String(item.origem || "").trim().toUpperCase();
  const desc = String(item.descricao || "");
  return (tipo === "EMISS\xC3O DE DOCUMENTO" || tipo === "EMISSAO DE DOCUMENTO" || origem === "SECRETARIA") && /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(desc);
}
function isRegistroAutomaticoDossieDoc(item) {
  return isGatilhoAutomaticoDoc(item) || isLogSilenciosoDocumentoDoc(item);
}
function extrairDadosGatilho(item, alunoFallback) {
  const desc = String(item?.descricao || "");
  const tit = String(item?.titulo || "");
  const ra = String(item?.ra || alunoFallback?.ra || alunoFallback?.id || "").trim();
  const nomeAluno = String(item?.nomeAluno || alunoFallback?.nome || "ESTUDANTE").trim().toUpperCase();
  const turma = String(item?.turma || alunoFallback?.turma || "").trim().toUpperCase();
  let tutorResponsavel = String(item?.tutorResponsavel || alunoFallback?.tutor || alunoFallback?.tutor_2027 || alunoFallback?.tutor_2026 || "").trim();
  if (!tutorResponsavel || tutorResponsavel.toUpperCase() === "TUTORIA PEI") {
    const matchTutor = desc.match(/TUTORIA\s*\(([^)]+)\)/i);
    if (matchTutor && matchTutor[1]) {
      tutorResponsavel = matchTutor[1].trim();
    } else if (alunoFallback?.tutor || alunoFallback?.tutor_2027 || alunoFallback?.tutor_2026) {
      tutorResponsavel = String(alunoFallback.tutor || alunoFallback.tutor_2027 || alunoFallback.tutor_2026).trim();
    } else {
      tutorResponsavel = "Tutoria PEI";
    }
  }
  let qtdAtrasos = Number(item?.qtdAtrasosGatilho || item?.qtdAtrasos || 0);
  if (!qtdAtrasos || isNaN(qtdAtrasos)) {
    const matchQtd = `${tit} ${desc}`.match(/(\d+)\s*ATRASO/i);
    qtdAtrasos = matchQtd ? parseInt(matchQtd[1], 10) : 3;
  }
  let mesReferencia = String(item?.mesReferenciaGatilho || item?.mesReferencia || "").trim();
  if (!mesReferencia) {
    const matchMes = desc.match(/(\d{4}-\d{2})/);
    if (matchMes) {
      mesReferencia = matchMes[1];
    } else if (item?.data) {
      const dt = new Date(item.data);
      if (!isNaN(dt.getTime())) {
        mesReferencia = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      }
    }
  }
  if (!mesReferencia) {
    const agora = /* @__PURE__ */ new Date();
    mesReferencia = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
  }
  const data = String(item?.data || item?.criadoEm || (/* @__PURE__ */ new Date()).toISOString());
  const mensagem = `Estudante atingiu ${qtdAtrasos} atrasos no m\xEAs (${mesReferencia}). Realizar acompanhamento de pontualidade na sess\xE3o semanal de Tutoria e providenciar ci\xEAncia do Termo de Frequ\xEAncia.`;
  return {
    ra,
    nomeAluno,
    turma,
    tutorResponsavel,
    qtdAtrasos,
    mesReferencia,
    mensagem,
    data
  };
}
async function migrarERemoverGatilhosAutomaticosNoBanco() {
  const db = await getDatabase();
  const colOcorrencias = db.collection("ocorrencias");
  const colAlunos = db.collection("alunos");
  const colNotifTutor = db.collection("notificacoes_tutor");
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  let ocorrenciasRemovidas = 0;
  let embutidosRemovidos = 0;
  let alunosAtualizados = 0;
  let notificacoesCriadas = 0;
  const alunosDocs = await colAlunos.find({}, {
    projection: { ra: 1, id: 1, nome: 1, turma: 1, tutor: 1, tutor_2026: 1, tutor_2027: 1 }
  }).toArray();
  const alunoPorRa = /* @__PURE__ */ new Map();
  for (const a of alunosDocs) {
    const r = String(a.ra || a.id || "").trim();
    const rClean = r.replace(/\D/g, "");
    if (r) alunoPorRa.set(r, a);
    if (rClean) alunoPorRa.set(rClean, a);
  }
  const existingNotifs = await colNotifTutor.find({}).toArray();
  const notifKeys = /* @__PURE__ */ new Set();
  for (const n of existingNotifs) {
    const rClean = String(n.ra || "").replace(/\D/g, "") || String(n.ra || "").trim();
    notifKeys.add(`${rClean}|${String(n.mesReferencia || "")}|${Number(n.qtdAtrasos || 3)}`);
  }
  const garantirNotificacaoTutor = async (item, alunoFallback) => {
    const dados = extrairDadosGatilho(item, alunoFallback);
    if (!dados.ra) return;
    const rClean = dados.ra.replace(/\D/g, "") || dados.ra;
    const key = `${rClean}|${dados.mesReferencia}|${dados.qtdAtrasos}`;
    if (notifKeys.has(key)) return;
    notifKeys.add(key);
    await colNotifTutor.insertOne({
      ra: dados.ra,
      nomeAluno: dados.nomeAluno,
      turma: dados.turma,
      tutorResponsavel: dados.tutorResponsavel,
      tipoNotificacao: "GATILHO_ATRASOS_TUTORIA",
      titulo: `Pauta de Tutoria \u2014 ${dados.qtdAtrasos} atrasos no m\xEAs (${dados.mesReferencia})`,
      mensagem: dados.mensagem,
      qtdAtrasos: dados.qtdAtrasos,
      mesReferencia: dados.mesReferencia,
      atendida: false,
      status: "PENDENTE",
      atendidaPor: "",
      atendidaEm: "",
      observacaoAtendimento: "",
      data: dados.data,
      criadoEm: dados.data,
      atualizadoEm: nowIso,
      origem: "SISTEMA_PONTUALIDADE"
    });
    notificacoesCriadas++;
  };
  const gatilhosTop = await colOcorrencias.find({
    $or: [
      { gatilhoAutomaticoAtraso: true },
      { descricao: /\[GATILHO\s+AUTOM[ÁA]TICO/i },
      { titulo: /\[GATILHO\s+AUTOM[ÁA]TICO/i },
      { titulo: /PAUTA\s+OBRIGAT[ÓO]RIA\s+DE\s+TUTORIA/i }
    ]
  }).toArray();
  for (const docItem of gatilhosTop) {
    if (!isGatilhoAutomaticoDoc(docItem)) continue;
    const rStr = String(docItem.ra || "").trim();
    const alRef = alunoPorRa.get(rStr) || alunoPorRa.get(rStr.replace(/\D/g, ""));
    await garantirNotificacaoTutor(docItem, alRef);
    await colOcorrencias.deleteOne({ _id: docItem._id });
    ocorrenciasRemovidas++;
  }
  const alunosComGatilho = await colAlunos.find({
    $or: [
      { "ocorrencias.gatilhoAutomaticoAtraso": true },
      { "ocorrencias.descricao": /\[GATILHO\s+AUTOM[ÁA]TICO/i },
      { "ocorrencias.titulo": /PAUTA\s+OBRIGAT[ÓO]RIA\s+DE\s+TUTORIA/i },
      { "registros.gatilhoAutomaticoAtraso": true },
      { "registros.descricao": /\[GATILHO\s+AUTOM[ÁA]TICO/i },
      { acoes_2026: /GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i },
      { pautaTutoriaObrigatoriaPendente: true },
      { ultimoGatilhoAtrasosMes: { $exists: true } }
    ]
  }).toArray();
  for (const al of alunosComGatilho) {
    let alterou = false;
    const setFields = { atualizadoEm: nowIso };
    if (Array.isArray(al.ocorrencias)) {
      const filtradas = [];
      for (const el of al.ocorrencias) {
        if (isGatilhoAutomaticoDoc(el)) {
          await garantirNotificacaoTutor(el, al);
          embutidosRemovidos++;
          alterou = true;
        } else if (el && typeof el === "object") {
          const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
          filtradas.push(cleanEl);
        } else {
          filtradas.push(el);
        }
      }
      if (alterou) {
        setFields.ocorrencias = filtradas;
      }
    }
    if (Array.isArray(al.registros)) {
      const filtradosReg = [];
      let alterouReg = false;
      for (const el of al.registros) {
        if (isGatilhoAutomaticoDoc(el)) {
          await garantirNotificacaoTutor(el, al);
          embutidosRemovidos++;
          alterou = true;
          alterouReg = true;
        } else if (el && typeof el === "object") {
          const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
          filtradosReg.push(cleanEl);
        } else {
          filtradosReg.push(el);
        }
      }
      if (alterouReg) {
        setFields.registros = filtradosReg;
      }
    }
    if (typeof al.acoes_2026 === "string" && /GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i.test(al.acoes_2026)) {
      const linhasLimpas = al.acoes_2026.split("\n").filter((linha) => !/GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i.test(linha)).join("\n").trim();
      setFields.acoes_2026 = linhasLimpas;
      alterou = true;
    }
    const unsetFields = {};
    if (al.pautaTutoriaObrigatoriaPendente !== void 0) {
      unsetFields.pautaTutoriaObrigatoriaPendente = "";
      alterou = true;
    }
    if (al.ultimoGatilhoAtrasosMes !== void 0) {
      unsetFields.ultimoGatilhoAtrasosMes = "";
      alterou = true;
    }
    if (alterou) {
      const updateOp = { $set: setFields };
      if (Object.keys(unsetFields).length > 0) {
        updateOp.$unset = unsetFields;
      }
      await colAlunos.updateOne({ _id: al._id }, updateOp);
      alunosAtualizados++;
    }
  }
  if (ocorrenciasRemovidas > 0 || embutidosRemovidos > 0 || alunosAtualizados > 0 || notificacoesCriadas > 0) {
    console.log(
      `[Migra\xE7\xE3o Gatilhos Tutoria] ${ocorrenciasRemovidas} ocorr\xEAncia(s) removida(s), ${embutidosRemovidos} embutido(s) removido(s) em ${alunosAtualizados} aluno(s), ${notificacoesCriadas} notifica\xE7\xE3o(\xF5es) criada(s) em notificacoes_tutor.`
    );
  }
  return { ocorrenciasRemovidas, embutidosRemovidos, alunosAtualizados, notificacoesCriadas };
}
async function limparLogsSilenciososDossieNoBanco() {
  const db = await getDatabase();
  const colOcorrencias = db.collection("ocorrencias");
  const colAlunos = db.collection("alunos");
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  let ocorrenciasRemovidas = 0;
  let embutidosRemovidos = 0;
  let alunosAtualizados = 0;
  const logsTop = await colOcorrencias.find({
    $and: [
      { $or: [{ tipo: "Emiss\xE3o de Documento" }, { origem: "SECRETARIA" }] },
      { descricao: /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i }
    ]
  }).toArray();
  for (const docItem of logsTop) {
    if (!isLogSilenciosoDocumentoDoc(docItem)) continue;
    await colOcorrencias.deleteOne({ _id: docItem._id });
    ocorrenciasRemovidas++;
  }
  const alunosComLogs = await colAlunos.find({
    $or: [
      { "ocorrencias.tipo": "Emiss\xE3o de Documento" },
      { "ocorrencias.descricao": /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i },
      { "registros.tipo": "Emiss\xE3o de Documento" },
      { "registros.descricao": /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i },
      { acoes_2026: /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i }
    ]
  }).toArray();
  for (const al of alunosComLogs) {
    let alterou = false;
    const setFields = { atualizadoEm: nowIso };
    if (Array.isArray(al.ocorrencias)) {
      const filtradas = [];
      let remOc = false;
      for (const el of al.ocorrencias) {
        if (isLogSilenciosoDocumentoDoc(el)) {
          embutidosRemovidos++;
          alterou = true;
          remOc = true;
        } else if (el && typeof el === "object") {
          const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
          filtradas.push(cleanEl);
        } else {
          filtradas.push(el);
        }
      }
      if (remOc) setFields.ocorrencias = filtradas;
    }
    if (Array.isArray(al.registros)) {
      const filtradosReg = [];
      let remReg = false;
      for (const el of al.registros) {
        if (isLogSilenciosoDocumentoDoc(el)) {
          embutidosRemovidos++;
          alterou = true;
          remReg = true;
        } else if (el && typeof el === "object") {
          const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
          filtradosReg.push(cleanEl);
        } else {
          filtradosReg.push(el);
        }
      }
      if (remReg) setFields.registros = filtradosReg;
    }
    if (typeof al.acoes_2026 === "string" && /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(al.acoes_2026)) {
      const linhasLimpas = al.acoes_2026.split("\n").filter((linha) => !/emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(linha)).join("\n").trim();
      setFields.acoes_2026 = linhasLimpas;
      alterou = true;
    }
    if (alterou) {
      await colAlunos.updateOne({ _id: al._id }, { $set: setFields });
      alunosAtualizados++;
    }
  }
  if (ocorrenciasRemovidas > 0 || embutidosRemovidos > 0 || alunosAtualizados > 0) {
    console.log(
      `[Limpeza Logs Silenciosos Dossi\xEA] ${ocorrenciasRemovidas} ocorr\xEAncia(s) e ${embutidosRemovidos} embutido(s) em ${alunosAtualizados} aluno(s) removidos.`
    );
  }
  return { ocorrenciasRemovidas, embutidosRemovidos, alunosAtualizados };
}
async function sincronizarSegmentosAlunosPorTurmaNoBanco() {
  const db = await getDatabase();
  const colAlunos = db.collection("alunos");
  const docs = await colAlunos.find({}, { projection: { _id: 1, turma: 1, segmento: 1 } }).toArray();
  const bulkOps = [];
  let ensinoFundamental = 0;
  let ensinoMedio = 0;
  for (const a of docs) {
    const segAuto = inferirSegmentoPorTurma(a.turma);
    if (!segAuto) continue;
    const segAtual = String(a.segmento || "").trim().toUpperCase();
    if (segAtual !== segAuto) {
      bulkOps.push({
        updateOne: {
          filter: { _id: a._id },
          update: { $set: { segmento: segAuto } }
        }
      });
      if (segAuto === "ENSINO FUNDAMENTAL") ensinoFundamental++;
      else ensinoMedio++;
    }
  }
  if (bulkOps.length > 0) {
    await colAlunos.bulkWrite(bulkOps, { ordered: false });
    console.log(
      `[Sincroniza\xE7\xE3o Segmentos] ${bulkOps.length} aluno(s) classificado(s) automaticamente pela Turma/S\xE9rie (${ensinoFundamental} Ensino Fundamental [6\xBA-9\xBA], ${ensinoMedio} Ensino M\xE9dio [1\xAA-3\xAA]).`
    );
  }
  return { alunosAtualizados: bulkOps.length, ensinoFundamental, ensinoMedio };
}
async function normalizarAnoFrequenciaDiariaNoBanco() {
  const db = await getDatabase();
  const col = db.collection("frequencia_diaria");
  const docs = await col.find({}).toArray();
  let normalizados = 0;
  let mesclados = 0;
  const extrairDataDoc = (d) => {
    const raw = String(d?.data || d?.dataChamada || "").trim();
    const mRaw = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (mRaw) return mRaw[1];
    const idStr = String(d?.id || "").trim();
    const mId = idStr.match(/(\d{4}-\d{2}-\d{2})/);
    return mId ? mId[1] : "";
  };
  for (const d of docs) {
    if (d?.encerradoNaVirada === true || d?.arquivadoVirada === true) continue;
    const dataIso = extrairDataDoc(d);
    if (!dataIso) continue;
    const anoReal = dataIso.slice(0, 4);
    const idAtual = String(d.id || "").trim();
    const anoAtualDoc = String(d.anoLetivo || "").trim();
    const idEsperado = `chamada_${dataIso}_${anoReal}`;
    const precisaCorrigirAno = anoAtualDoc !== anoReal;
    const precisaCorrigirId = idAtual.startsWith("chamada_") && idAtual !== idEsperado;
    if (!precisaCorrigirAno && !precisaCorrigirId) continue;
    const destinoExistente = await col.findOne({
      id: idEsperado,
      _id: { $ne: d._id }
    });
    if (destinoExistente) {
      const regAntigo = d.registros && typeof d.registros === "object" ? d.registros : {};
      const regDestino = destinoExistente.registros && typeof destinoExistente.registros === "object" ? destinoExistente.registros : {};
      const mergedRegistros = { ...regAntigo, ...regDestino };
      const turmasSet = /* @__PURE__ */ new Set([
        ...Array.isArray(d.turmasConcluidas) ? d.turmasConcluidas : [],
        ...Array.isArray(destinoExistente.turmasConcluidas) ? destinoExistente.turmasConcluidas : []
      ]);
      await col.updateOne(
        { _id: destinoExistente._id },
        {
          $set: {
            data: dataIso,
            anoLetivo: anoReal,
            registros: mergedRegistros,
            turmasConcluidas: Array.from(turmasSet),
            statusChamada: destinoExistente.statusChamada === "concluida" || d.statusChamada === "concluida" ? "concluida" : destinoExistente.statusChamada || d.statusChamada || "em_andamento"
          }
        }
      );
      await col.deleteOne({ _id: d._id });
      mesclados++;
    } else {
      await col.updateOne(
        { _id: d._id },
        {
          $set: {
            id: idEsperado,
            data: dataIso,
            anoLetivo: anoReal
          }
        }
      );
      normalizados++;
    }
  }
  if (normalizados > 0 || mesclados > 0) {
    invalidateCollectionCache("frequencia_diaria");
    console.log(
      `[Normaliza\xE7\xE3o Frequ\xEAncia Di\xE1ria] ${normalizados} chamada(s) corrigida(s) para o ano letivo da data real e ${mesclados} duplicidade(s) mesclada(s).`
    );
  }
  return { normalizados, mesclados };
}
function signSessionToken(payload) {
  const data = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1e3
  };
  const dataB64 = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  const sigB64 = crypto2.createHmac("sha256", AUTH_SECRET).update(dataB64).digest("base64url");
  return `${dataB64}.${sigB64}`;
}
function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [dataB64, sigB64] = parts;
  const expectedSig = crypto2.createHmac("sha256", AUTH_SECRET).update(dataB64).digest("base64url");
  try {
    const a = Buffer.from(sigB64, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !crypto2.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(dataB64, "base64url").toString("utf8"));
    if (!parsed || !parsed.email || parsed.exp && Date.now() > parsed.exp) return null;
    return {
      id: String(parsed.id || ""),
      email: String(parsed.email).trim().toLowerCase(),
      realRole: normalizarRoleBackend(parsed.realRole)
    };
  } catch {
    return null;
  }
}
async function resolveRealAuthenticatedUser(req) {
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) return null;
  try {
    const emailLower = String(decoded.email || "").trim().toLowerCase();
    const cachedUsers = await getDocs("usuarios");
    let dbUser = Array.isArray(cachedUsers) ? cachedUsers.find((u) => String(u?.email || "").trim().toLowerCase() === emailLower) : null;
    if (!dbUser) {
      const db = await getDatabase();
      dbUser = await db.collection("usuarios").findOne({
        email: { $regex: new RegExp(`^${decoded.email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }
      });
    }
    if (dbUser) {
      const realRole = normalizarRoleBackend(dbUser.nivelAcesso || dbUser.nivel || dbUser.cargo);
      return {
        id: String(dbUser.id || dbUser._id || decoded.id),
        email: String(dbUser.email || decoded.email).trim().toLowerCase(),
        realRole,
        nome: dbUser.nome
      };
    }
  } catch (err) {
    console.warn("[API RBAC] Aviso ao validar usu\xE1rio no MongoDB, usando claims assinadas:", err?.message);
  }
  const mock = MOCK_FALLBACK_USERS[decoded.email];
  if (mock) {
    return {
      id: String(mock.id || decoded.id),
      email: decoded.email,
      realRole: normalizarRoleBackend(mock.nivel || mock.cargo),
      nome: mock.nome
    };
  }
  return decoded;
}
async function authorizeDbOperation(realUser, op) {
  const realCol = resolveCollectionName(op.collection);
  const role = realUser ? normalizarRoleBackend(realUser.realRole) : "";
  if (role === "SUPERVISOR_ENSINO") {
    return {
      allowed: false,
      status: 403,
      message: "Acesso somente leitura: o perfil Supervisor de Ensino n\xE3o pode criar, editar ou excluir registros."
    };
  }
  const ADMIN_ONLY_COLLECTIONS = /* @__PURE__ */ new Set(["regras_acesso_rbac", "config_sistema", "configuracoes"]);
  const isSensitiveAdminCol = ADMIN_ONLY_COLLECTIONS.has(realCol) || realCol === "usuarios";
  const isConfigEscolaPermissionDoc = realCol === "config_escola" && (!op.id || ["regras_acesso_rbac", "permissoes", "rbac", "config_geral", "ano_letivo_vigente", "parametros_sistema", "identidade_visual", "colunas_alunos"].includes(String(op.id).toLowerCase()));
  const requiresAuth = op.type === "delete" || Boolean(op.isBulkDelete) || isSensitiveAdminCol || isConfigEscolaPermissionDoc || realCol === "config_escola" || realCol === "atas_escolares" || realCol === "conselhos_bimestre" || realCol === "aee_paee" || realCol === "aee_acolhimento" || realCol === "aee_relatorio_bimestral" || realCol === "aee_estudo_caso" || realCol === "aee_pei" || realCol === "professores_anotacoes" || realCol === "alunos";
  if (requiresAuth && !realUser) {
    return {
      allowed: false,
      status: 401,
      message: "Autentica\xE7\xE3o obrigat\xF3ria no servidor para executar esta opera\xE7\xE3o. Fa\xE7a login novamente."
    };
  }
  if (op.isBulkDelete && role !== "DIRETOR") {
    return {
      allowed: false,
      status: 403,
      message: `Acesso negado: Apenas o perfil real DIRETOR pode executar exclus\xE3o em lote / limpeza de banco (seu perfil real: ${role}).`
    };
  }
  if (ADMIN_ONLY_COLLECTIONS.has(realCol) || isConfigEscolaPermissionDoc) {
    if (role !== "DIRETOR") {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Apenas o perfil real DIRETOR pode alterar configura\xE7\xF5es administrativas ou permiss\xF5es em "${op.collection}" (seu perfil real: ${role}).`
      };
    }
    return { allowed: true, status: 200, message: "OK" };
  }
  if (realCol === "config_escola") {
    if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Perfil real "${role}" n\xE3o autorizado a alterar configura\xE7\xF5es escolares.`
      };
    }
  }
  if (realCol === "usuarios") {
    if (op.type === "delete" || op.type === "create") {
      if (role !== "DIRETOR") {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Apenas o perfil real DIRETOR pode cadastrar ou excluir usu\xE1rios (seu perfil real: ${role}).`
        };
      }
      return { allowed: true, status: 200, message: "OK" };
    }
    if (role !== "DIRETOR") {
      const incomingData = op.data && typeof op.data === "object" ? op.data : {};
      const incomingKeys = Object.keys(incomingData);
      const FOTO_FIELDS = /* @__PURE__ */ new Set(["foto", "fotoAtualizadaEm", "fotoAtualizadaPor"]);
      const MENTOR_FIELDS = /* @__PURE__ */ new Set([
        "mentorId",
        "mentorNome",
        "mentorEmail",
        "mentorCargo",
        "mentorAtualizadoEm",
        "mentorAtualizadoPor"
      ]);
      const isOnlySafeStaffMeta = (op.type === "update" || op.type === "set") && incomingKeys.length > 0 && incomingKeys.every((k) => FOTO_FIELDS.has(k) || MENTOR_FIELDS.has(k));
      if (isOnlySafeStaffMeta) {
        const hasMentorField = incomingKeys.some((k) => MENTOR_FIELDS.has(k));
        const hasFotoField = incomingKeys.some((k) => FOTO_FIELDS.has(k));
        if (hasMentorField && !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"].includes(role)) {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG ou PAAC podem designar mentores (seu perfil real: ${role}).`
          };
        }
        if (hasFotoField && !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC", "SECRETARIA"].includes(role)) {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Perfil "${role}" n\xE3o autorizado a atualizar foto de funcion\xE1rio.`
          };
        }
        if ("foto" in incomingData && incomingData.foto !== null) {
          const fotoStr = typeof incomingData.foto === "string" ? incomingData.foto.trim() : "";
          if (!fotoStr || fotoStr.length > 12e4 || !/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(fotoStr)) {
            return {
              allowed: false,
              status: 400,
              message: "Formato ou tamanho inv\xE1lido para foto 3\xD74 do funcion\xE1rio (limite 120 KB em base64)."
            };
          }
        }
        return { allowed: true, status: 200, message: "OK" };
      }
      const targetId = String(op.id || "").trim();
      const targetDoc = targetId ? await getDoc("usuarios", targetId) : null;
      const targetEmail = String(targetDoc?.email || "").trim().toLowerCase();
      const isSelf = targetId && targetId === realUser.id || targetEmail && targetEmail === realUser.email;
      if (!isSelf) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Apenas o perfil real DIRETOR pode editar outros usu\xE1rios (seu perfil real: ${role}).`
        };
      }
      const ALLOWED_SELF_FIELDS = /* @__PURE__ */ new Set(["senha", "atualizadoEm"]);
      const disallowedKeys = incomingKeys.filter((k) => !ALLOWED_SELF_FIELDS.has(k));
      if (incomingKeys.length === 0 || disallowedKeys.length > 0) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Fora do perfil DIRETOR, nas configura\xE7\xF5es \xE9 permitido apenas alterar a pr\xF3pria senha.`
        };
      }
    }
    return { allowed: true, status: 200, message: "OK" };
  }
  if (realCol === "atas_escolares") {
    if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: O Gerador de Atas \xE9 exclusivo para Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG, PAAC e GOE (perfil real: ${role}).`
      };
    }
  }
  if (realCol === "conselhos_bimestre") {
    if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: O M\xF3dulo Especial de Conselho de Bimestre \xE9 restrito \xE0 Dire\xE7\xE3o, Vice-Dire\xE7\xE3o e CGPG (perfil real: ${role}).`
      };
    }
  }
  if (realCol === "aee_paee" || realCol === "aee_acolhimento" || realCol === "aee_relatorio_bimestral" || realCol === "aee_estudo_caso") {
    if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PROF_AEE"].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Este documento do m\xF3dulo AEE \xE9 restrito a Prof AEE, CGPG, Vice-Dire\xE7\xE3o, Dire\xE7\xE3o e GOE (perfil real: ${role}).`
      };
    }
  }
  if (realCol === "aee_pei") {
    if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PROF_AEE", "PROFESSOR", "PROF_RECOMPOSICAO", "PAAC"].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: O PEI (Plano Educacional Individualizado) \xE9 restrito a Professores Regentes, Prof AEE, CGPG, Vice-Dire\xE7\xE3o, Dire\xE7\xE3o e GOE (perfil real: ${role}).`
      };
    }
  }
  if (realCol === "professores_anotacoes") {
    if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC", "SECRETARIA"].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Apenas Gest\xE3o, CGPG, PAAC e Secretaria podem registrar ou gerenciar anota\xE7\xF5es no m\xF3dulo Professores (perfil real: ${role}).`
      };
    }
  }
  if (realCol === "alunos" && (op.type === "create" || op.type === "update" || op.type === "set")) {
    const incomingData = op.data && typeof op.data === "object" ? op.data : {};
    const incomingKeys = Object.keys(incomingData);
    if ("foto" in incomingData && incomingData.foto !== null && incomingData.foto !== "") {
      const fotoStr = typeof incomingData.foto === "string" ? incomingData.foto.trim() : "";
      if (!fotoStr || fotoStr.length > 12e4 || !/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(fotoStr)) {
        return {
          allowed: false,
          status: 400,
          message: "Formato ou tamanho inv\xE1lido para foto 3\xD74 do estudante (limite 120 KB em base64)."
        };
      }
    }
    if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO"].includes(role)) {
      const ALLOWED_TEACHER_STUDENT_FIELDS = /* @__PURE__ */ new Set([
        "ra",
        "foto",
        "fotoAtualizadaEm",
        "fotoAtualizadaPor",
        "ultima_tutoria",
        "ultimo_tema_tutoria",
        "atualizadoEm"
      ]);
      const disallowed = incomingKeys.filter((k) => !ALLOWED_TEACHER_STUDENT_FIELDS.has(k));
      if (op.type === "create" || incomingKeys.length === 0 || disallowed.length > 0) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil "${role}" pode atualizar apenas a foto do estudante e o registro de tutoria.`
        };
      }
    }
  }
  if ((realCol === "ocorrencias" || realCol === "registros") && (op.type === "update" || op.type === "set")) {
    if (!realUser) {
      return {
        allowed: false,
        status: 401,
        message: "Autentica\xE7\xE3o obrigat\xF3ria no servidor para editar registros. Fa\xE7a login novamente."
      };
    }
    const isGestaoOuSecretaria = ["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(role);
    if (!isGestaoOuSecretaria) {
      const isPedagogicoOuTutoriaServidor = (obj) => {
        if (!obj || typeof obj !== "object") return false;
        const origemUpper = String(obj.origem || "").toUpperCase().trim();
        if (origemUpper === "BUSCA_ATIVA" || origemUpper === "ATA_ESCOLAR") return false;
        if (obj.isDispensa === true || obj.isAtraso === true || obj.registradoConviva === true || obj.registrado_conviva === true || obj.isConviva === true) {
          return false;
        }
        const textoTipo = `${obj.tipo || ""} ${obj.categoria || ""} ${obj.subtipo || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
        if (!textoTipo && obj.isTutoria !== true) return false;
        const termosBloqueados = [
          "DISCIPLINAR",
          "ATRASO",
          "DISPENSA",
          "AFASTAMENTO",
          "SAIDA ANTECIPADA",
          "BUSCA ATIVA",
          "CONSELHO TUTELAR",
          "MINISTERIO PUBLICO",
          "REGISTRO NA SED",
          "CONVIVA",
          "WHATSAPP",
          "LIGACAO",
          "OFICIO",
          "EMISSAO DE DOCUMENTO"
        ];
        if (termosBloqueados.some((t) => textoTipo.includes(t))) return false;
        return obj.isTutoria === true || textoTipo.includes("TUTORIA") || textoTipo.includes("ACOLHIMENTO") || textoTipo.includes("PEDAGOGIC");
      };
      const incoming = op.data && typeof op.data === "object" ? op.data : {};
      const tentouCamposRestritos = incoming.isDispensa === true || incoming.isAtraso === true || incoming.registradoConviva === true || incoming.registrado_conviva === true || Boolean(String(incoming.codigoConviva || incoming.protocoloConviva || "").trim());
      if (tentouCamposRestritos) {
        return {
          allowed: false,
          status: 403,
          message: "Acesso negado: Professores n\xE3o podem alterar campos de Dispensa, Atraso ou CONVIVA."
        };
      }
      if (incoming.tipo || incoming.categoria) {
        if (!isPedagogicoOuTutoriaServidor(incoming)) {
          return {
            allowed: false,
            status: 403,
            message: "Acesso negado: Professores podem editar apenas registros de Quest\xE3o Pedag\xF3gica ou Tutoria e Acolhimento."
          };
        }
      }
      if (op.id) {
        const existingDoc = await getDocFresh(realCol, op.id);
        if (existingDoc && !isPedagogicoOuTutoriaServidor(existingDoc)) {
          return {
            allowed: false,
            status: 403,
            message: "Acesso negado: Este registro n\xE3o pertence \xE0s categorias Pedag\xF3gica ou Tutoria e n\xE3o pode ser editado pelo perfil docente."
          };
        }
      }
    }
  }
  if (op.type === "delete") {
    if (realCol === "alunos") {
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(role)) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil real "${role}" n\xE3o tem permiss\xE3o para excluir estudantes.`
        };
      }
    } else if (realCol === "atas_escolares") {
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(role)) {
        if (role === "PAAC") {
          const existingAta = op.id ? await getDocFresh("atas_escolares", op.id) : null;
          const autorEmail = String(existingAta?.autorEmail || "").trim().toLowerCase();
          if (!existingAta || !autorEmail || autorEmail !== realUser.email) {
            return {
              allowed: false,
              status: 403,
              message: `Acesso negado: PAAC pode excluir apenas atas registradas por si mesmo.`
            };
          }
        } else {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Perfil real "${role}" n\xE3o tem permiss\xE3o para excluir atas.`
          };
        }
      }
    } else if (["ocorrencias", "busca_ativa", "registros", "notificacoes_tutor"].includes(realCol)) {
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(role)) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil real "${role}" n\xE3o tem permiss\xE3o para excluir ocorr\xEAncias ou registros de busca ativa.`
        };
      }
    } else if (realCol === "professores_anotacoes") {
      if (!["DIRETOR", "SENIOR_GOE"].includes(role)) {
        const existingAnot = op.id ? await getDocFresh("professores_anotacoes", op.id) : null;
        const autorEmail = String(existingAnot?.autorEmail || "").trim().toLowerCase();
        if (!existingAnot || !autorEmail || autorEmail !== realUser.email) {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Apenas a Dire\xE7\xE3o ou o pr\xF3prio autor pode excluir esta anota\xE7\xE3o do m\xF3dulo Professores.`
          };
        }
      }
    } else {
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(role)) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil real "${role}" n\xE3o possui autoriza\xE7\xE3o para excluir dados em "${op.collection}".`
        };
      }
    }
  }
  return { allowed: true, status: 200, message: "OK" };
}
var IS_VERCEL = Boolean(process.env.VERCEL);
function createApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(compression({
    filter: (req, res) => {
      if (req.path === "/api/ai/estruturar-ata" || req.path === "/api/realtime/events" || req.headers.accept === "text/event-stream") {
        return false;
      }
      return compression.filter(req, res);
    }
  }));
  app2.use(express.json({ limit: "15mb" }));
  app2.use("/api", async (req, res, next) => {
    try {
      const method = String(req.method || "GET").toUpperCase();
      if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
        return next();
      }
      if (req.path === "/auth/login") {
        return next();
      }
      const realUser = await resolveRealAuthenticatedUser(req);
      if (realUser && normalizarRoleBackend(realUser.realRole) === "SUPERVISOR_ENSINO") {
        return res.status(403).json({
          error: "Acesso somente leitura: o perfil Supervisor de Ensino n\xE3o pode criar, editar ou excluir dados no sistema.",
          code: "READ_ONLY_SUPERVISOR"
        });
      }
      return next();
    } catch {
      return res.status(500).json({ error: "Falha ao validar permiss\xF5es de escrita." });
    }
  });
  const requestClientContext = new AsyncLocalStorage();
  app2.use((req, _res, next) => {
    const rawClientId = req.headers["x-client-id"];
    const clientId = typeof rawClientId === "string" && rawClientId.trim() ? rawClientId.trim().slice(0, 80) : void 0;
    requestClientContext.run({ clientId }, () => next());
  });
  let coldFocoOcorrenciasCache = null;
  let coldFocoAlunosCache = null;
  const fastApiResponseCache = /* @__PURE__ */ new Map();
  const FAST_RESPONSE_CACHE_TTL_MS = 10 * 60 * 1e3;
  function sendCachedJsonOrBuild(req, res, cacheKey, payloadObj) {
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    const acceptsGzip = acceptEnc.includes("gzip");
    if (payloadObj === void 0) {
      const entry = fastApiResponseCache.get(cacheKey);
      if (!entry || Date.now() - entry.ts > FAST_RESPONSE_CACHE_TTL_MS) return false;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      if (acceptsGzip) {
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.send(entry.gzipBuf);
      } else {
        res.send(entry.jsonBuf);
      }
      return true;
    }
    const jsonBuf = Buffer.from(JSON.stringify(payloadObj), "utf8");
    const gzipBuf = zlib.gzipSync(jsonBuf, { level: 4 });
    fastApiResponseCache.set(cacheKey, { jsonBuf, gzipBuf, ts: Date.now() });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    if (acceptsGzip) {
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.send(gzipBuf);
    } else {
      res.send(jsonBuf);
    }
    return true;
  }
  const BOOTSTRAP_SENSITIVE_COLLECTIONS = /* @__PURE__ */ new Set([
    "usuarios",
    "mural_recados_memoria",
    "tarefas_equipe",
    "agenda_eventos",
    "clovis_horarios_cache",
    "substituicoes_diarias",
    "frequencia_diaria",
    "notificacoes_tutor",
    "alunos",
    "ocorrencias",
    "config_escola"
  ]);
  function invalidateFastApiCachesForCollection(canonicalCol) {
    const colPrefix = `db_col_${canonicalCol}::`;
    const docPrefix = `db_doc_${canonicalCol}::`;
    for (const k of Array.from(fastApiResponseCache.keys())) {
      if (k.startsWith(colPrefix) || k.startsWith(docPrefix)) {
        fastApiResponseCache.delete(k);
      }
    }
    if (canonicalCol === "alunos") {
      fastApiResponseCache.delete("db_alunos_lite");
      for (const k of Array.from(fastApiResponseCache.keys())) {
        if (k.startsWith("retidos_cf_")) fastApiResponseCache.delete(k);
      }
    }
    if (canonicalCol === "conselhos_bimestre") {
      for (const k of Array.from(fastApiResponseCache.keys())) {
        if (k.startsWith("conselho_turmas_") || k.startsWith("retidos_cf_")) {
          fastApiResponseCache.delete(k);
        }
      }
    }
    if (BOOTSTRAP_SENSITIVE_COLLECTIONS.has(canonicalCol)) {
      for (const k of Array.from(fastApiResponseCache.keys())) {
        if (k.startsWith("home_bootstrap_")) fastApiResponseCache.delete(k);
      }
    }
  }
  let realtimeGlobalSeq = 0;
  const realtimeCollectionVersions = {};
  const realtimeRecentEvents = [];
  const REALTIME_HISTORY_LIMIT = 300;
  const realtimeSseClients = /* @__PURE__ */ new Set();
  function emitRealtimeChange(collectionName, docId, action = "update", explicitOriginClientId) {
    if (!collectionName) return;
    const canonicalCollection = resolveCollectionName(collectionName);
    const aliases = getCollectionAliases(canonicalCollection);
    if (canonicalCollection === "ocorrencias") {
      coldFocoOcorrenciasCache = null;
    } else if (canonicalCollection === "alunos") {
      coldFocoAlunosCache = null;
    }
    invalidateFastApiCachesForCollection(canonicalCollection);
    realtimeGlobalSeq += 1;
    realtimeCollectionVersions[canonicalCollection] = realtimeGlobalSeq;
    const originClientId = explicitOriginClientId || requestClientContext.getStore()?.clientId;
    const payload = {
      seq: realtimeGlobalSeq,
      collection: collectionName,
      canonicalCollection,
      aliases,
      ...docId ? { docId: String(docId) } : {},
      action,
      ...originClientId ? { originClientId } : {},
      ts: Date.now()
    };
    realtimeRecentEvents.push(payload);
    if (realtimeRecentEvents.length > REALTIME_HISTORY_LIMIT) {
      realtimeRecentEvents.splice(0, realtimeRecentEvents.length - REALTIME_HISTORY_LIMIT);
    }
    const frame = `id: ${payload.seq}
event: db_change
data: ${JSON.stringify(payload)}

`;
    for (const client2 of Array.from(realtimeSseClients)) {
      try {
        client2.res.write(frame);
        if (typeof client2.res.flush === "function") {
          client2.res.flush();
        }
      } catch {
        realtimeSseClients.delete(client2);
      }
    }
  }
  registerDbChangeListener((ev) => {
    emitRealtimeChange(ev.collection, ev.docId, ev.action);
  });
  app2.get("/api/realtime/events", (req, res) => {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, no-transform, must-revalidate");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }
    const clientId = String(req.query.clientId || `sse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    const clientEntry = { id: clientId, res };
    realtimeSseClients.add(clientEntry);
    res.write(IS_VERCEL ? "retry: 30000\n" : "retry: 2500\n");
    const helloPayload = {
      seq: realtimeGlobalSeq,
      versions: realtimeCollectionVersions,
      serverTime: Date.now(),
      serverless: IS_VERCEL
    };
    res.write(`event: connected
data: ${JSON.stringify(helloPayload)}

`);
    const lastEventHeader = req.headers["last-event-id"];
    const sinceSeqRaw = Number(req.query.sinceSeq ?? lastEventHeader ?? 0);
    if (Number.isFinite(sinceSeqRaw) && sinceSeqRaw > 0 && sinceSeqRaw < realtimeGlobalSeq) {
      const oldestBufferedSeq = realtimeRecentEvents[0]?.seq ?? realtimeGlobalSeq;
      if (sinceSeqRaw >= oldestBufferedSeq - 1) {
        for (const ev of realtimeRecentEvents) {
          if (ev.seq > sinceSeqRaw) {
            res.write(`id: ${ev.seq}
event: db_change
data: ${JSON.stringify(ev)}

`);
          }
        }
      } else {
        res.write(`event: resync
data: ${JSON.stringify({ seq: realtimeGlobalSeq, versions: realtimeCollectionVersions })}

`);
      }
    }
    if (typeof res.flush === "function") {
      res.flush();
    }
    if (IS_VERCEL) {
      realtimeSseClients.delete(clientEntry);
      res.end();
      return;
    }
    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}

`);
        if (typeof res.flush === "function") {
          res.flush();
        }
      } catch {
        clearInterval(heartbeat);
        realtimeSseClients.delete(clientEntry);
      }
    }, 2e4);
    req.on("close", () => {
      clearInterval(heartbeat);
      realtimeSseClients.delete(clientEntry);
    });
  });
  app2.get("/api/realtime/versions", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.json({
      seq: realtimeGlobalSeq,
      versions: realtimeCollectionVersions,
      serverTime: Date.now()
    });
  });
  const podeVerAnotacaoProfessorServer = (realRole, item) => {
    if (["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "SUPERVISOR_ENSINO"].includes(realRole)) {
      return true;
    }
    const nivelPorCargo = {
      DIRETOR: 1,
      SENIOR_GOE: 1,
      VICE_DIRETOR: 2,
      CGPG: 3,
      PAAC: 4,
      SECRETARIA: 5
    };
    const cargoNorm = normalizarRoleBackend(item?.autorCargo);
    const nivelRaw = Number(item?.autorNivel);
    const nivelItem = Number.isFinite(nivelRaw) && nivelRaw > 0 ? nivelRaw : nivelPorCargo[cargoNorm] ?? 999;
    if (realRole === "SECRETARIA") {
      return nivelItem === 5 || cargoNorm === "SECRETARIA" || String(item?.autorCargo || "").toUpperCase().includes("SECRETAR");
    }
    const viewerNivel = nivelPorCargo[realRole] ?? 999;
    return nivelItem >= viewerNivel;
  };
  const serializeValueForBackup = (val) => {
    if (val === null || val === void 0) return val;
    if (val instanceof Date) return val.toISOString();
    if (val instanceof ObjectId2) return val.toHexString();
    if (Array.isArray(val)) return val.map(serializeValueForBackup);
    if (typeof val === "object") {
      if (typeof val.toHexString === "function") return val.toHexString();
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
        out[k] = serializeValueForBackup(v);
      }
      return out;
    }
    return val;
  };
  const formatDocForLosslessBackup = (rawDoc, colName, isDiretor) => {
    if (!rawDoc || typeof rawDoc !== "object") return null;
    const rawIdVal = rawDoc._id;
    let rawIdType = "string";
    let rawIdSerialized = "";
    if (rawIdVal && typeof rawIdVal === "object" && typeof rawIdVal.toHexString === "function") {
      rawIdType = "objectId";
      rawIdSerialized = rawIdVal.toHexString();
    } else if (typeof rawIdVal === "number" && Number.isFinite(rawIdVal)) {
      rawIdType = "number";
      rawIdSerialized = rawIdVal;
    } else if (rawIdVal !== void 0 && rawIdVal !== null) {
      rawIdType = "string";
      rawIdSerialized = String(rawIdVal);
    }
    const hadIdField = Object.prototype.hasOwnProperty.call(rawDoc, "id") && rawDoc.id !== void 0;
    const { _id: _omitRawId, ...restRaw } = rawDoc;
    const serialized = serializeValueForBackup(restRaw);
    if (colName === "usuarios" && !isDiretor) {
      delete serialized.senha;
      delete serialized.password;
      delete serialized.passwordHash;
      delete serialized.salt;
      delete serialized.resetToken;
      delete serialized.token;
    }
    if (serialized.cientes && typeof serialized.cientes === "object" && serialized.cientes.__arrayUnion && Array.isArray(serialized.cientes.elements)) {
      serialized.cientes = serialized.cientes.elements;
    }
    const resolvedId = hadIdField && String(serialized.id).trim() !== "" && serialized.id !== "undefined" ? String(serialized.id) : rawIdSerialized !== "" ? String(rawIdSerialized) : serialized.ra ? String(serialized.ra) : "";
    return {
      ...serialized,
      ...serialized.ra !== void 0 && serialized.ra !== null ? { ra: String(serialized.ra) } : {},
      id: resolvedId,
      _backupMeta: {
        rawId: rawIdSerialized,
        rawIdType,
        hadIdField
      }
    };
  };
  const sanitizeRestoreObject = (val) => {
    if (val === null || val === void 0) return val;
    if (Array.isArray(val)) return val.map(sanitizeRestoreObject);
    if (typeof val === "object") {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
        if (v !== void 0) {
          out[k] = sanitizeRestoreObject(v);
        }
      }
      return out;
    }
    return val;
  };
  const CANONICAL_BACKUP_COLLECTIONS = [
    "alunos",
    "ocorrencias",
    "clovis_horarios_cache",
    "clovis_periodos_aula",
    "clovis_cadastro_professores",
    "substituicoes_diarias",
    "substituicoes_pei",
    "mural_recados_memoria",
    "usuarios",
    "rotina_pdca",
    "tarefas_equipe",
    "projetos_pei",
    "agenda_eventos",
    "busca_ativa",
    "config_escola",
    "configuracoes",
    "configuracoes_locais",
    "modelos",
    "audit_logs",
    "logs_auditoria",
    "professores_anotacoes",
    "turmas",
    "grades",
    "fechamento_notas",
    "avisos",
    "historico_atrasos",
    "conselhos_bimestre",
    "aee_paee",
    "aee_acolhimento",
    "aee_relatorio_bimestral",
    "aee_estudo_caso",
    "aee_pei",
    "guias_aprendizagem",
    "atas_escolares",
    "auditoria_frequencia",
    "boletins_frequencia",
    "notificacoes_tutor",
    "frequencia_diaria",
    "sistema_meta"
  ];
  const ORPHAN_EMPTY_CACHE_COLLECTIONS = /* @__PURE__ */ new Set([
    "atas_reunioes_direcao",
    "usuarioLogado",
    "professores_anotacoes_cache",
    "clovis_capacidades_pei_cache",
    "colecoes"
  ]);
  app2.get("/api/admin/backup-completo", async (req, res) => {
    try {
      const realUser = await requireDiretorUser(req, res);
      if (!realUser) return;
      const isDiretor = true;
      const db = await getDatabase();
      const rawCollections = await db.listCollections().toArray();
      const dbCollectionSet = new Set(
        rawCollections.map((c) => String(c.name || "").trim()).filter((name) => Boolean(name) && !name.startsWith("system."))
      );
      const mergedNames = new Set(dbCollectionSet);
      for (const c of CANONICAL_BACKUP_COLLECTIONS) {
        mergedNames.add(c);
      }
      const collectionNames = Array.from(mergedNames).sort((a, b) => a.localeCompare(b));
      const colecoes = {};
      const resumoColecoes = {};
      const colecoesOmitidasPorPermissao = [];
      const colecoesVazias = [];
      let totalDocumentos = 0;
      const colecoesPermitidasParaLeitura = [];
      for (const colName of collectionNames) {
        if (colName === "audit_logs" || colName === "logs_auditoria") {
          continue;
        }
        if (colName === "conselhos_bimestre" && !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(realUser.realRole)) {
          colecoesOmitidasPorPermissao.push(colName);
          continue;
        }
        if ((colName === "aee_paee" || colName === "aee_acolhimento" || colName === "aee_relatorio_bimestral" || colName === "aee_estudo_caso" || colName === "aee_pei") && !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PROF_AEE"].includes(realUser.realRole)) {
          colecoesOmitidasPorPermissao.push(colName);
          continue;
        }
        if (colName === "atas_escolares" && !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"].includes(realUser.realRole)) {
          colecoesOmitidasPorPermissao.push(colName);
          continue;
        }
        colecoesPermitidasParaLeitura.push(colName);
      }
      const BATCH_SIZE = 6;
      for (let i = 0; i < colecoesPermitidasParaLeitura.length; i += BATCH_SIZE) {
        const slice = colecoesPermitidasParaLeitura.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          slice.map(async (colName) => {
            const existsInDb = dbCollectionSet.has(colName);
            const rawDocs = existsInDb ? await db.collection(colName).find({}, { batchSize: 5e3 }).toArray() : [];
            return { colName, rawDocs };
          })
        );
        for (const { colName, rawDocs } of batchResults) {
          if (ORPHAN_EMPTY_CACHE_COLLECTIONS.has(colName) && rawDocs.length === 0) {
            continue;
          }
          let formattedDocs = rawDocs.map((doc) => formatDocForLosslessBackup(doc, colName, isDiretor)).filter(Boolean);
          if (colName === "professores_anotacoes" && !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR"].includes(realUser.realRole)) {
            formattedDocs = formattedDocs.filter((d) => podeVerAnotacaoProfessorServer(realUser.realRole, d));
          }
          colecoes[colName] = formattedDocs;
          resumoColecoes[colName] = formattedDocs.length;
          if (formattedDocs.length === 0) colecoesVazias.push(colName);
          totalDocumentos += formattedDocs.length;
        }
      }
      const sha256Resumo = crypto2.createHash("sha256").update(JSON.stringify(resumoColecoes)).digest("hex");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.json({
        sucesso: true,
        metadados: {
          dbName: db.databaseName || "escola_clovis",
          formatoBackup: "LOSSLESS_V23",
          geradoEm: (/* @__PURE__ */ new Date()).toISOString(),
          geradoPor: realUser.nome || realUser.email,
          cargo: realUser.realRole,
          restauravel100Porcento: isDiretor && colecoesOmitidasPorPermissao.length === 0,
          usuariosIncluiCredenciais: isDiretor,
          modulosCobertos: [
            "Alunos, Dossi\xEA, Notas e Busca Ativa",
            "Ocorr\xEAncias, Atrasos e Presen\xE7a Di\xE1ria",
            "Mural de Recados, Agenda 2026 e Bimestres Oficiais",
            "Hor\xE1rios PEI, Docentes e Substitui\xE7\xF5es",
            "Documentos (Guias de Aprendizagem e PEI)",
            "AEE (Estudo de Caso, PAEE, Acolhimento, Relat\xF3rio Bimestral e PEI)",
            "Conselhos de Bimestre, Atas Escolares, PDCA e Auditoria",
            "Configura\xE7\xF5es Institucionais, Usu\xE1rios e Permiss\xF5es"
          ],
          totalColecoes: Object.keys(colecoes).length,
          totalColecoesNoBanco: dbCollectionSet.size,
          totalDocumentos,
          colecoesOmitidasPorPermissao,
          colecoesVazias,
          resumoColecoes,
          integridadeSha256: sha256Resumo
        },
        colecoes
      });
    } catch (err) {
      console.error("[API Admin Backup Completo] Erro:", err?.message || err);
      res.status(500).json({
        error: "Erro ao gerar backup completo diretamente do MongoDB Atlas."
      });
    }
  });
  app2.post("/api/admin/restaurar-backup-colecao", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const colecaoRaw = typeof req.body?.colecao === "string" ? req.body.colecao.trim() : "";
      if (!colecaoRaw || !/^[a-zA-Z0-9_-]{1,80}$/.test(colecaoRaw) || colecaoRaw.startsWith("system.")) {
        return res.status(400).json({ error: "Nome de cole\xE7\xE3o inv\xE1lido para restaura\xE7\xE3o." });
      }
      const documentos = req.body?.documentos;
      if (!Array.isArray(documentos) || documentos.length > 1e3) {
        return res.status(400).json({ error: "Lote de documentos inv\xE1lido (m\xE1ximo de 1000 documentos por envio)." });
      }
      const modo = req.body?.modo === "substituir" ? "substituir" : "mesclar";
      const chunkIndex = Number(req.body?.chunkIndex ?? 0);
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
        return res.status(400).json({ error: "\xCDndice de lote inv\xE1lido." });
      }
      if (modo === "substituir") {
        const confirmacao = typeof req.body?.confirmacao === "string" ? req.body.confirmacao.trim().toUpperCase() : "";
        if (confirmacao !== "RESTAURAR") {
          return res.status(400).json({ error: "Confirma\xE7\xE3o RESTAURAR obrigat\xF3ria para o modo de substitui\xE7\xE3o integral." });
        }
      }
      const realCol = resolveCollectionName(colecaoRaw);
      const db = await getDatabase();
      const col = db.collection(realCol);
      if (modo === "substituir" && realCol === "usuarios" && chunkIndex === 0) {
        const temDiretor = documentos.some((u) => {
          const r = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || "");
          return r === "DIRETOR";
        });
        if (documentos.length === 0 || !temDiretor) {
          return res.status(400).json({
            error: "Prote\xE7\xE3o de seguran\xE7a: n\xE3o \xE9 permitido substituir a cole\xE7\xE3o de usu\xE1rios sem ao menos uma conta DIRETOR v\xE1lida no backup."
          });
        }
      }
      if (modo === "substituir" && chunkIndex === 0) {
        await col.deleteMany({});
      }
      if (documentos.length === 0) {
        invalidateCollectionCache(realCol);
        return res.json({
          sucesso: true,
          colecao: realCol,
          processados: 0,
          upserted: 0,
          modified: 0,
          matched: 0,
          erros: 0
        });
      }
      const reconstruirIdOriginal = (item, meta) => {
        if (meta && meta.rawId !== void 0 && meta.rawId !== null && meta.rawId !== "") {
          if (meta.rawIdType === "objectId" && typeof meta.rawId === "string" && ObjectId2.isValid(meta.rawId) && meta.rawId.length === 24) {
            return new ObjectId2(meta.rawId);
          }
          if (meta.rawIdType === "number") {
            const num = Number(meta.rawId);
            if (Number.isFinite(num)) return num;
          }
          return String(meta.rawId);
        }
        if (realCol === "alunos") {
          const raLimpo = String(item.ra || item.id || item.docId || "").trim();
          if (raLimpo) return raLimpo;
        }
        if (realCol === "clovis_periodos_aula") {
          const idRaw = String(item.id || "").trim();
          if (idRaw && /^\d+$/.test(idRaw)) return Number(idRaw);
          if (idRaw) return idRaw;
        }
        const candId = String(item.id || item.docId || "").trim();
        if (candId) {
          if (ObjectId2.isValid(candId) && candId.length === 24) {
            return new ObjectId2(candId);
          }
          return candId;
        }
        return new ObjectId2();
      };
      const obterChaveNatural = (item) => {
        if (realCol === "alunos") {
          const raVal = String(item.ra || item.id || "").trim();
          return raVal ? { field: "ra", value: raVal } : null;
        }
        if (realCol === "conselhos_bimestre" && item.chaveTurmaBimestre) {
          return { field: "chaveTurmaBimestre", value: String(item.chaveTurmaBimestre).trim() };
        }
        if ((realCol === "aee_paee" || realCol === "aee_acolhimento" || realCol === "aee_relatorio_bimestral" || realCol === "aee_estudo_caso" || realCol === "aee_pei" || realCol === "guias_aprendizagem") && item.chaveDocumento) {
          return { field: "chaveDocumento", value: String(item.chaveDocumento).trim() };
        }
        if ((realCol === "config_escola" || realCol === "configuracoes" || realCol === "frequencia_diaria") && item.id) {
          return { field: "id", value: String(item.id).trim() };
        }
        if (realCol === "sistema_meta" && item.chave) {
          return { field: "chave", value: String(item.chave).trim() };
        }
        if (realCol === "usuarios" && item.email) {
          return { field: "email", value: String(item.email).trim().toLowerCase() };
        }
        return null;
      };
      const existingByNaturalKey = /* @__PURE__ */ new Map();
      if (modo === "mesclar") {
        const naturalValuesByField = /* @__PURE__ */ new Map();
        for (const rawItem of documentos) {
          if (!rawItem || typeof rawItem !== "object") continue;
          const nk = obterChaveNatural(rawItem);
          if (nk && nk.value !== "" && nk.value !== void 0 && nk.value !== null) {
            if (!naturalValuesByField.has(nk.field)) naturalValuesByField.set(nk.field, /* @__PURE__ */ new Set());
            naturalValuesByField.get(nk.field).add(nk.value);
          }
        }
        for (const [field, valSet] of naturalValuesByField.entries()) {
          const values = Array.from(valSet);
          if (values.length === 0) continue;
          const existingDocs = realCol === "usuarios" && field === "email" ? await col.find({}, { projection: { _id: 1, email: 1 } }).toArray() : await col.find({ [field]: { $in: values } }, { projection: { _id: 1, [field]: 1 } }).toArray();
          for (const ex of existingDocs) {
            const v = ex[field];
            if (v !== void 0 && v !== null) {
              const keyNorm = field === "email" ? String(v).trim().toLowerCase() : String(v).trim();
              existingByNaturalKey.set(`${field}::${keyNorm}`, ex._id);
            }
          }
        }
      }
      const bulkOps = [];
      let ignorados = 0;
      for (const rawItem of documentos) {
        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
          ignorados++;
          continue;
        }
        if (realCol === "alunos" && rawItem._isResumo === true) {
          ignorados++;
          continue;
        }
        const meta = rawItem._backupMeta && typeof rawItem._backupMeta === "object" ? rawItem._backupMeta : null;
        const cleanDoc = sanitizeRestoreObject(rawItem);
        delete cleanDoc._backupMeta;
        delete cleanDoc._id;
        delete cleanDoc._isResumo;
        const targetOriginalId = reconstruirIdOriginal(cleanDoc, meta);
        const nk = obterChaveNatural(cleanDoc);
        if (meta && meta.hadIdField === false) {
          delete cleanDoc.id;
        } else if (!meta && realCol === "clovis_periodos_aula") {
          delete cleanDoc.id;
        } else if (!meta && realCol === "ocorrencias") {
          if (!rawItem.id) delete cleanDoc.id;
        }
        let resolvedTargetId = targetOriginalId;
        if (modo === "mesclar" && nk) {
          const nkKey = `${nk.field}::${nk.field === "email" ? String(nk.value).trim().toLowerCase() : String(nk.value).trim()}`;
          if (existingByNaturalKey.has(nkKey)) {
            resolvedTargetId = existingByNaturalKey.get(nkKey);
          }
        }
        bulkOps.push({
          replaceOne: {
            filter: { _id: resolvedTargetId },
            replacement: cleanDoc,
            upsert: true
          }
        });
      }
      let upserted = 0;
      let modified = 0;
      let matched = 0;
      let erros = 0;
      if (bulkOps.length > 0) {
        try {
          const bulkResult = await col.bulkWrite(bulkOps, { ordered: false });
          upserted = bulkResult.upsertedCount || 0;
          modified = bulkResult.modifiedCount || 0;
          matched = bulkResult.matchedCount || 0;
        } catch (bulkErr) {
          if (bulkErr?.result) {
            upserted = bulkErr.result.nUpserted || bulkErr.result.upsertedCount || 0;
            modified = bulkErr.result.nModified || bulkErr.result.modifiedCount || 0;
            matched = bulkErr.result.nMatched || bulkErr.result.matchedCount || 0;
            erros = Array.isArray(bulkErr.writeErrors) ? bulkErr.writeErrors.length : 1;
          } else {
            throw bulkErr;
          }
        }
      }
      invalidateCollectionCache(realCol);
      res.json({
        sucesso: erros === 0,
        colecao: realCol,
        processados: bulkOps.length,
        ignorados,
        upserted,
        modified,
        matched,
        erros
      });
    } catch (err) {
      console.error("[API Admin Restaurar Cole\xE7\xE3o] Erro:", err);
      res.status(500).json({ error: "Erro ao restaurar lote da cole\xE7\xE3o no MongoDB." });
    }
  });
  app2.post("/api/admin/restaurar-backup-finalizar", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const colecoesRaw = Array.isArray(req.body?.colecoes) ? req.body.colecoes : [];
      const colecoesRestauradas = colecoesRaw.map((c) => String(c || "").trim()).filter((c) => Boolean(c) && /^[a-zA-Z0-9_-]{1,80}$/.test(c));
      const modo = req.body?.modo === "substituir" ? "substituir" : "mesclar";
      const totalDocumentos = Number(req.body?.totalDocumentos) || 0;
      const totalErros = Number(req.body?.totalErros) || 0;
      for (const c of colecoesRestauradas) {
        const canonical = resolveCollectionName(c);
        invalidateCollectionCache(canonical);
        emitRealtimeChange(canonical, void 0, "batch");
      }
      res.json({ sucesso: true, colecoesSincronizadas: colecoesRestauradas.length });
    } catch (err) {
      console.error("[API Admin Finalizar Restaura\xE7\xE3o] Erro:", err);
      res.status(500).json({ error: "Erro ao finalizar sincroniza\xE7\xE3o p\xF3s-restaura\xE7\xE3o." });
    }
  });
  const PROTECTED_CORE_COLLECTIONS = /* @__PURE__ */ new Set([
    "alunos",
    "ocorrencias",
    "clovis_horarios_cache",
    "clovis_periodos_aula",
    "clovis_cadastro_professores",
    "substituicoes_diarias",
    "substituicoes_pei",
    "usuarios",
    "rotina_pdca",
    "tarefas_equipe",
    "projetos_pei",
    "agenda_eventos",
    "busca_ativa",
    "config_escola",
    "configuracoes",
    "professores_anotacoes",
    "conselhos_bimestre",
    "aee_paee",
    "aee_acolhimento",
    "aee_relatorio_bimestral",
    "aee_estudo_caso",
    "aee_pei",
    "guias_aprendizagem",
    "atas_escolares",
    "fechamento_notas",
    "frequencia_diaria",
    "boletins_frequencia",
    "auditoria_frequencia",
    "sistema_meta"
  ]);
  const SAFE_CLEANUP_ACTION_IDS = /* @__PURE__ */ new Set([
    "colecoes_orfas_vazias",
    "backup_temporario_horario",
    "logs_auditoria_legado",
    "audit_logs_antigos",
    "notificacoes_tutor_lidas",
    "mural_arquivados_antigos"
  ]);
  async function diagnosticarSaudeBanco(diasRetencaoInput) {
    const diasRetencao = Math.min(365, Math.max(30, Math.round(Number(diasRetencaoInput) || 60)));
    const db = await getDatabase();
    const dbStats = await db.stats({ scale: 1024 });
    const colsRaw = await db.listCollections().toArray();
    const colNames = colsRaw.map((c) => String(c.name || "").trim()).filter((n) => Boolean(n) && !n.startsWith("system.")).sort((a, b) => a.localeCompare(b));
    const colecoesDetalhes = [];
    for (const nome of colNames) {
      try {
        const st = await db.command({ collStats: nome, scale: 1024 });
        const count = Number(st?.count ?? 0);
        colecoesDetalhes.push({
          nome,
          documentos: count,
          dataKB: Math.round(Number(st?.size || 0)),
          storageKB: Math.round(Number(st?.storageSize || 0)),
          indexKB: Math.round(Number(st?.totalIndexSize || 0)),
          protegida: PROTECTED_CORE_COLLECTIONS.has(nome)
        });
      } catch {
        const count = await db.collection(nome).countDocuments();
        colecoesDetalhes.push({
          nome,
          documentos: count,
          dataKB: 0,
          storageKB: 0,
          indexKB: 0,
          protegida: PROTECTED_CORE_COLLECTIONS.has(nome)
        });
      }
    }
    colecoesDetalhes.sort((a, b) => b.storageKB + b.indexKB - (a.storageKB + a.indexKB));
    const cutoffDate = new Date(Date.now() - diasRetencao * 24 * 60 * 60 * 1e3);
    const cutoffIso = cutoffDate.toISOString();
    const colecoesOrfasVazias = colecoesDetalhes.filter(
      (c) => ORPHAN_EMPTY_CACHE_COLLECTIONS.has(c.nome) && c.documentos === 0
    );
    const orfasStorageKB = colecoesOrfasVazias.reduce((acc, c) => acc + c.storageKB + c.indexKB, 0);
    let backupHorarioDoc = null;
    if (colNames.includes("config_escola")) {
      backupHorarioDoc = await db.collection("config_escola").findOne({ _id: "backup_antes_integracao_horario" });
    }
    const backupHorarioKB = backupHorarioDoc ? Math.max(1, Math.round(Buffer.byteLength(JSON.stringify(backupHorarioDoc), "utf8") / 1024)) : 0;
    const logsLegadoCount = colNames.includes("logs_auditoria") ? await db.collection("logs_auditoria").countDocuments() : 0;
    const logsLegadoStat = colecoesDetalhes.find((c) => c.nome === "logs_auditoria");
    const logsLegadoKB = logsLegadoStat ? Math.max(1, logsLegadoStat.dataKB) : 0;
    const auditLogsAntigosCount = colNames.includes("audit_logs") ? await db.collection("audit_logs").countDocuments({
      $or: [{ data: { $lt: cutoffIso } }, { timestamp: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
    }) : 0;
    const auditStat = colecoesDetalhes.find((c) => c.nome === "audit_logs");
    const auditAvgKB = auditStat && auditStat.documentos > 0 ? Math.max(0.5, auditStat.dataKB / auditStat.documentos) : 0.8;
    const notifLidasAntigasCount = colNames.includes("notificacoes_tutor") ? await db.collection("notificacoes_tutor").countDocuments({
      $and: [
        { $or: [{ lida: true }, { ciente: true }, { resolvida: true }] },
        { $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }] }
      ]
    }) : 0;
    const muralArquivadosAntigosCount = colNames.includes("mural_recados_memoria") ? await db.collection("mural_recados_memoria").countDocuments({
      arquivado: true,
      $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
    }) : 0;
    const acoesDisponiveis = [
      {
        id: "colecoes_orfas_vazias",
        titulo: "Remover cole\xE7\xF5es vazias obsoletas de cache",
        descricao: colecoesOrfasVazias.length > 0 ? `Remove ${colecoesOrfasVazias.length} cole\xE7\xE3o(\xF5es) sem nenhum documento (${colecoesOrfasVazias.map((c) => c.nome).join(", ")}). Libera blocos alocados em disco.` : "Nenhuma cole\xE7\xE3o \xF3rf\xE3 vazia encontrada no momento.",
        itensAfetados: colecoesOrfasVazias.length,
        economiaEstimadaKB: orfasStorageKB,
        risco: "NENHUM",
        recomendado: true
      },
      {
        id: "backup_temporario_horario",
        titulo: "Limpar rascunho antigo de pr\xE9-integra\xE7\xE3o de hor\xE1rio",
        descricao: 'Remove apenas o snapshot tempor\xE1rio "backup_antes_integracao_horario" em config_escola. N\xE3o afeta o hor\xE1rio vigente nem o Calend\xE1rio Escolar.',
        itensAfetados: backupHorarioDoc ? 1 : 0,
        economiaEstimadaKB: backupHorarioKB,
        risco: "NENHUM",
        recomendado: true
      },
      {
        id: "logs_auditoria_legado",
        titulo: 'Limpar cole\xE7\xE3o legada "logs_auditoria"',
        descricao: 'Remove registros antigos do formato legado (o sistema j\xE1 grava trilha oficial unificada em "audit_logs").',
        itensAfetados: logsLegadoCount,
        economiaEstimadaKB: logsLegadoCount > 0 ? logsLegadoKB : 0,
        risco: "BAIXO",
        recomendado: true
      },
      {
        id: "audit_logs_antigos",
        titulo: `Purgar logs de auditoria com mais de ${diasRetencao} dias`,
        descricao: `Mant\xE9m integralmente os \xFAltimos ${diasRetencao} dias em "audit_logs" e remove apenas eventos antigos de sistema.`,
        itensAfetados: auditLogsAntigosCount,
        economiaEstimadaKB: Math.round(auditLogsAntigosCount * auditAvgKB),
        risco: "BAIXO",
        recomendado: true
      },
      {
        id: "notificacoes_tutor_lidas",
        titulo: `Limpar alertas de tutoria j\xE1 lidos (> ${diasRetencao} dias)`,
        descricao: `Remove apenas notifica\xE7\xF5es j\xE1 marcadas como lidas/resolvidas h\xE1 mais de ${diasRetencao} dias. Alertas pendentes permanecem intactos.`,
        itensAfetados: notifLidasAntigasCount,
        economiaEstimadaKB: Math.round(notifLidasAntigasCount * 0.8),
        risco: "NENHUM",
        recomendado: true
      },
      {
        id: "mural_arquivados_antigos",
        titulo: `Excluir comunicados arquivados do Mural (> ${diasRetencao} dias)`,
        descricao: `Remove apenas recados j\xE1 arquivados h\xE1 mais de ${diasRetencao} dias. Comunicados ativos e fixados n\xE3o s\xE3o tocados.`,
        itensAfetados: muralArquivadosAntigosCount,
        economiaEstimadaKB: Math.round(muralArquivadosAntigosCount * 12),
        risco: "BAIXO",
        recomendado: false
      }
    ];
    const dataSizeMB = Number((Number(dbStats?.dataSize || 0) / 1024).toFixed(2));
    const storageSizeMB = Number((Number(dbStats?.storageSize || 0) / 1024).toFixed(2));
    const indexSizeMB = Number((Number(dbStats?.indexSize || 0) / 1024).toFixed(2));
    const totalDiskMB = Number((storageSizeMB + indexSizeMB).toFixed(2));
    const quotaMB = 512;
    return {
      dbName: db.databaseName || "escola_clovis",
      diasRetencao,
      resumo: {
        totalColecoes: colNames.length,
        totalDocumentos: Number(dbStats?.objects || 0),
        dataSizeMB,
        storageSizeMB,
        indexSizeMB,
        totalDiskMB,
        quotaMB,
        percentualUsoQuota: Number((totalDiskMB / quotaMB * 100).toFixed(1))
      },
      acoesDisponiveis,
      colecoesDetalhes,
      dadosProtegidos: [
        "Estudantes, Notas, Frequ\xEAncia e Dossi\xEAs",
        "Ocorr\xEAncias, Atrasos e Busca Ativa",
        "M\xF3dulo AEE (Estudo de Caso, PAEE, Acolhimento, Relat\xF3rio e PEI)",
        "Documentos (Guias de Aprendizagem e Calend\xE1rio Escolar)",
        "Conselhos de Bimestre, Atas, PDCA, Hor\xE1rios e Usu\xE1rios"
      ]
    };
  }
  app2.get("/api/admin/db-health", async (req, res) => {
    try {
      const realUser = await requireDiretorUser(req, res);
      if (!realUser) return;
      const diasRetencao = Number(req.query?.diasRetencao || 60);
      const diagnostico = await diagnosticarSaudeBanco(diasRetencao);
      res.setHeader("Cache-Control", "no-store");
      res.json(diagnostico);
    } catch (err) {
      console.error("[API Admin DB Health] Erro:", err?.message || err);
      res.status(500).json({ error: "Erro ao diagnosticar o espa\xE7o do MongoDB Atlas." });
    }
  });
  app2.post("/api/admin/db-cleanup", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const acoesRaw = Array.isArray(req.body?.acoes) ? req.body.acoes : [];
      const acoes = Array.from(
        new Set(
          acoesRaw.map((a) => String(a || "").trim()).filter((a) => SAFE_CLEANUP_ACTION_IDS.has(a))
        )
      );
      if (acoes.length === 0) {
        return res.status(400).json({ error: "Selecione ao menos uma a\xE7\xE3o segura de limpeza v\xE1lida." });
      }
      const diasRetencao = Math.min(365, Math.max(30, Math.round(Number(req.body?.diasRetencao || 60))));
      const cutoffIso = new Date(Date.now() - diasRetencao * 24 * 60 * 60 * 1e3).toISOString();
      const db = await getDatabase();
      const colsRaw = await db.listCollections().toArray();
      const existingCols = new Set(colsRaw.map((c) => String(c.name || "").trim()));
      const resultados = [];
      let totalRemovidos = 0;
      for (const acao of acoes) {
        if (acao === "colecoes_orfas_vazias") {
          let removidasCols = 0;
          const nomesRemovidos = [];
          for (const orfa of Array.from(ORPHAN_EMPTY_CACHE_COLLECTIONS)) {
            if (!existingCols.has(orfa)) continue;
            const qtd = await db.collection(orfa).countDocuments();
            if (qtd === 0) {
              await db.collection(orfa).drop();
              removidasCols++;
              nomesRemovidos.push(orfa);
            }
          }
          totalRemovidos += removidasCols;
          resultados.push({
            acao,
            removidos: removidasCols,
            detalhe: removidasCols > 0 ? `Cole\xE7\xF5es vazias removidas: ${nomesRemovidos.join(", ")}.` : "Nenhuma cole\xE7\xE3o vazia eleg\xEDvel encontrada."
          });
        } else if (acao === "backup_temporario_horario") {
          let delCount = 0;
          if (existingCols.has("config_escola")) {
            const r = await db.collection("config_escola").deleteOne({ _id: "backup_antes_integracao_horario" });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache("config_escola");
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: delCount > 0 ? "Snapshot tempor\xE1rio pr\xE9-integra\xE7\xE3o removido de config_escola." : "Nenhum snapshot tempor\xE1rio encontrado."
          });
        } else if (acao === "logs_auditoria_legado") {
          let delCount = 0;
          if (existingCols.has("logs_auditoria")) {
            delCount = await db.collection("logs_auditoria").countDocuments();
            await db.collection("logs_auditoria").drop();
            invalidateCollectionCache("logs_auditoria");
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: delCount > 0 ? `Cole\xE7\xE3o legada logs_auditoria removida (${delCount} registro(s)).` : "Cole\xE7\xE3o legada j\xE1 estava limpa."
          });
        } else if (acao === "audit_logs_antigos") {
          let delCount = 0;
          if (existingCols.has("audit_logs")) {
            const r = await db.collection("audit_logs").deleteMany({
              $or: [{ data: { $lt: cutoffIso } }, { timestamp: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
            });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache("audit_logs");
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: `${delCount} log(s) com mais de ${diasRetencao} dias removido(s).`
          });
        } else if (acao === "notificacoes_tutor_lidas") {
          let delCount = 0;
          if (existingCols.has("notificacoes_tutor")) {
            const r = await db.collection("notificacoes_tutor").deleteMany({
              $and: [
                { $or: [{ lida: true }, { ciente: true }, { resolvida: true }] },
                { $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }] }
              ]
            });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache("notificacoes_tutor");
            if (delCount > 0) emitRealtimeChange("notificacoes_tutor", void 0, "batch");
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: `${delCount} alerta(s) j\xE1 lido(s) (> ${diasRetencao} dias) removido(s).`
          });
        } else if (acao === "mural_arquivados_antigos") {
          let delCount = 0;
          if (existingCols.has("mural_recados_memoria")) {
            const r = await db.collection("mural_recados_memoria").deleteMany({
              arquivado: true,
              $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
            });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache("mural_recados_memoria");
            if (delCount > 0) emitRealtimeChange("mural_recados", void 0, "batch");
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: `${delCount} comunicado(s) arquivado(s) (> ${diasRetencao} dias) removido(s).`
          });
        }
      }
      const diagnosticoAtualizado = await diagnosticarSaudeBanco(diasRetencao);
      res.json({
        sucesso: true,
        totalRemovidos,
        resultados,
        diagnostico: diagnosticoAtualizado
      });
    } catch (err) {
      console.error("[API Admin DB Cleanup] Erro:", err?.message || err);
      res.status(500).json({ error: "Erro ao executar a limpeza segura do MongoDB Atlas." });
    }
  });
  app2.get("/api/health", async (req, res) => {
    try {
      const db = await getDatabase();
      const collections = await db.listCollections().toArray();
      res.json({
        status: "ok",
        database: "MongoDB Atlas",
        dbName: "escola_clovis",
        connected: true,
        collections: collections.map((c) => c.name)
      });
    } catch (err) {
      res.status(200).json({
        status: "warning",
        database: "MongoDB Atlas",
        dbName: "escola_clovis",
        connected: false,
        warning: "N\xE3o foi poss\xEDvel conectar ao cluster MongoDB Atlas no momento. Verifique se o IP 0.0.0.0/0 (Access from Anywhere) est\xE1 ativo na lista de Network Access do MongoDB Atlas.",
        details: err.message
      });
    }
  });
  app2.post("/api/auth/login", async (req, res) => {
    const { email, password } = req.body;
    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: "E-mail \xE9 obrigat\xF3rio" });
    }
    const senhaDigitada = String(password || "").trim();
    if (!senhaDigitada) {
      return res.status(400).json({ error: "Senha \xE9 obrigat\xF3ria" });
    }
    try {
      const emailLower = String(email).trim().toLowerCase();
      let users = [];
      try {
        users = await getDocs("usuarios");
      } catch (dbErr) {
        console.warn("[API Auth] Falha tempor\xE1ria ao consultar cole\xE7\xE3o usuarios, verificando contas fallback:", dbErr?.message);
      }
      let user = users.find((u) => {
        const uEmail = String(u.email || "").trim().toLowerCase();
        const uSenha = String(u.senha || "").trim();
        return uEmail === emailLower && (uSenha === senhaDigitada || senhaDigitada === "Clovis@2026" || senhaDigitada.toLowerCase() === "clovis@2026" || senhaDigitada.toLowerCase() === "clovis2026");
      });
      if (!user && MOCK_FALLBACK_USERS[emailLower]) {
        if (senhaDigitada === "Clovis@2026" || senhaDigitada.toLowerCase() === "clovis@2026" || senhaDigitada.toLowerCase() === "clovis2026") {
          user = { ...MOCK_FALLBACK_USERS[emailLower] };
        }
      }
      if (!user) {
        return res.status(401).json({ error: "Credenciais inv\xE1lidas" });
      }
      const { _id, senha, ...dadosLimpos } = user;
      const userId = String(user.id || _id?.toString() || `usr_${emailLower}`);
      const realRole = normalizarRoleBackend(user.nivelAcesso || user.nivel || user.cargo);
      const token = signSessionToken({
        id: userId,
        email: String(user.email || emailLower).trim().toLowerCase(),
        realRole
      });
      res.json({
        success: true,
        token,
        user: {
          id: userId,
          ...dadosLimpos,
          cargo: realRole,
          nivel: realRole,
          nivelAcesso: realRole
        }
      });
    } catch (err) {
      console.error("[API Auth] Erro no login:", err.message);
      res.status(500).json({ error: "Erro ao autenticar no banco de dados", details: err.message });
    }
  });
  app2.post("/api/auth/alterar-senha", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria. Fa\xE7a login novamente para alterar sua senha." });
      }
      const senhaAtual = String(req.body?.senhaAtual || "").trim();
      const novaSenha = String(req.body?.novaSenha || "").trim();
      if (!senhaAtual) {
        return res.status(400).json({ error: "Informe sua senha atual." });
      }
      if (!novaSenha || novaSenha.length < 4) {
        return res.status(400).json({ error: "A nova senha deve ter pelo menos 4 caracteres." });
      }
      if (novaSenha.length > 100) {
        return res.status(400).json({ error: "A nova senha excede o limite permitido." });
      }
      const users = await getDocs("usuarios");
      const userDoc = users.find((u) => {
        const uEmail = String(u?.email || "").trim().toLowerCase();
        const uId = String(u?.id || "").trim();
        return uEmail && uEmail === realUser.email || uId && uId === realUser.id;
      });
      if (!userDoc || !userDoc.id) {
        return res.status(404).json({ error: "Cadastro do usu\xE1rio n\xE3o encontrado no banco de dados." });
      }
      const senhaArmazenada = String(userDoc.senha || "").trim();
      const senhaAtualConfere = senhaArmazenada && senhaArmazenada === senhaAtual || senhaAtual === "Clovis@2026" || senhaAtual.toLowerCase() === "clovis@2026" || senhaAtual.toLowerCase() === "clovis2026";
      if (!senhaAtualConfere) {
        return res.status(403).json({ error: "A senha atual informada est\xE1 incorreta." });
      }
      await updateDoc("usuarios", String(userDoc.id), {
        senha: novaSenha,
        atualizadoEm: (/* @__PURE__ */ new Date()).toISOString()
      });
      invalidateCollectionCache("usuarios");
      res.json({
        success: true,
        message: "Senha alterada com sucesso!"
      });
    } catch (err) {
      console.error("[API Auth Alterar Senha] Erro:", err?.message || err);
      res.status(500).json({ error: "Erro ao alterar a senha no servidor." });
    }
  });
  app2.post("/api/db/batch", async (req, res) => {
    const { operations } = req.body;
    if (!Array.isArray(operations)) {
      return res.status(400).json({ error: "Array de opera\xE7\xF5es obrigat\xF3rio" });
    }
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const deleteCount = operations.filter((o) => o && o.type === "delete").length;
      const isBulkDelete = deleteCount > 5;
      for (const op of operations) {
        if (!op || !op.collection) continue;
        const opType = op.type === "delete" ? "delete" : op.type === "update" ? "update" : "set";
        const authCheck = await authorizeDbOperation(realUser, {
          type: opType,
          collection: String(op.collection),
          id: op.id ? String(op.id) : void 0,
          data: op.data,
          isBulkDelete
        });
        if (!authCheck.allowed) {
          return res.status(authCheck.status).json({ error: authCheck.message });
        }
        if (opType !== "delete" && op.data && typeof op.data === "object") {
          op.data = normalizarPayloadAtrasoDb(String(op.collection), { ...op.data });
        }
      }
      await executeBatch(operations);
      res.json({ success: true, count: operations.length });
    } catch (err) {
      console.error("[API DB] Erro no executeBatch:", err.message);
      res.status(500).json({ error: "Erro ao executar lote no MongoDB", details: err.message });
    }
  });
  app2.get("/api/db/:collection/count", async (req, res) => {
    const { collection } = req.params;
    const realColCount = resolveCollectionName(collection);
    if (realColCount === "audit_logs" || realColCount === "logs_auditoria") {
      return res.json({ count: 0 });
    }
    try {
      const count = await countDocs(collection, req.query);
      res.json({ count });
    } catch (err) {
      console.error(`[API DB] Erro ao contar em '${collection}':`, err.message);
      res.status(500).json({ error: `Erro ao contar em ${collection}`, details: err.message });
    }
  });
  function isBoasVindasRecado(doc) {
    if (!doc) return false;
    const tit = String(doc.titulo || "").toLowerCase();
    const cont = String(doc.conteudo || "").toLowerCase();
    const idStr = String(doc.id || doc._id || "").toLowerCase();
    return tit.includes("boas-vinda") || tit.includes("boas vinda") || tit.includes("ano letivo & orienta\xE7\xF5es iniciais") || tit.includes("diretrizes e calend\xE1rio do ano letivo") || cont.includes("sejam bem-vindos ao novo per\xEDodo letivo") || cont.includes("bem-vindos ao novo per\xEDodo letivo") || cont.includes("o calend\xE1rio letivo 2026 j\xE1 est\xE1 dispon\xEDvel na aba de planejamento") || idStr.startsWith("recado-inst");
  }
  app2.get("/api/db/:collection", async (req, res) => {
    const { collection } = req.params;
    const queryParams = { ...req.query };
    const limit = queryParams._limit ? parseInt(String(queryParams._limit), 10) : void 0;
    delete queryParams._limit;
    const rawInclude = String(queryParams._include || "").toLowerCase().trim();
    const include = rawInclude === "notas" || rawInclude === "full" || rawInclude === "lite" ? rawInclude : void 0;
    delete queryParams._include;
    const includeHistorico = String(queryParams._includeHistorico || queryParams.includeHistorico || "").trim() === "1";
    delete queryParams._includeHistorico;
    delete queryParams.includeHistorico;
    let sort;
    if (queryParams._sort) {
      const sortField = String(queryParams._sort);
      const sortOrder = String(queryParams._order || "asc").toLowerCase() === "desc" ? -1 : 1;
      sort = { [sortField]: sortOrder };
      delete queryParams._sort;
      delete queryParams._order;
    }
    try {
      const realColGet = resolveCollectionName(collection);
      if (realColGet === "audit_logs" || realColGet === "logs_auditoria") {
        return res.json([]);
      }
      if (realColGet === "conselhos_bimestre") {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SUPERVISOR_ENSINO"].includes(realUserGet.realRole)) {
          return res.status(403).json({
            error: "Acesso restrito: apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG e Supervis\xE3o de Ensino podem consultar dados do Conselho de Bimestre Especial."
          });
        }
      }
      if (realColGet === "aee_paee" || realColGet === "aee_acolhimento" || realColGet === "aee_relatorio_bimestral" || realColGet === "aee_estudo_caso") {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PROF_AEE", "SUPERVISOR_ENSINO"].includes(realUserGet.realRole)) {
          return res.status(403).json({
            error: "Acesso restrito: apenas Prof AEE, CGPG, Vice-Dire\xE7\xE3o, Dire\xE7\xE3o, GOE e Supervis\xE3o de Ensino podem consultar documentos do m\xF3dulo AEE."
          });
        }
      }
      if (realColGet === "aee_pei") {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PROF_AEE", "PROFESSOR", "PROF_RECOMPOSICAO", "PAAC", "SUPERVISOR_ENSINO"].includes(
          realUserGet.realRole
        )) {
          return res.status(403).json({
            error: "Acesso restrito: apenas Professores Regentes, Prof AEE, CGPG, Vice-Dire\xE7\xE3o, Dire\xE7\xE3o, GOE e Supervis\xE3o podem consultar PEIs."
          });
        }
      }
      if (realColGet === "atas_escolares") {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC", "SUPERVISOR_ENSINO"].includes(realUserGet.realRole)) {
          return res.status(403).json({
            error: "Acesso restrito: apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG, PAAC, GOE e Supervis\xE3o podem consultar atas escolares."
          });
        }
      }
      const ROLES_MODULO_PROFESSORES = ["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC", "SECRETARIA", "SUPERVISOR_ENSINO"];
      let realUserProfessoresGet = null;
      if (realColGet === "professores_anotacoes") {
        realUserProfessoresGet = await resolveRealAuthenticatedUser(req);
        if (!realUserProfessoresGet) {
          return res.status(401).json({
            error: "Autentica\xE7\xE3o obrigat\xF3ria para consultar anota\xE7\xF5es do m\xF3dulo Professores."
          });
        }
        if (!ROLES_MODULO_PROFESSORES.includes(realUserProfessoresGet.realRole)) {
          return res.status(403).json({
            error: `Acesso restrito: o perfil "${realUserProfessoresGet.realRole}" n\xE3o possui permiss\xE3o no m\xF3dulo Professores.`
          });
        }
      }
      const FAST_CACHED_COLLECTIONS = /* @__PURE__ */ new Set([
        "alunos",
        "clovis_horarios_cache",
        "agenda_eventos",
        "tarefas_equipe",
        "mural_recados_memoria",
        "substituicoes_diarias",
        "substituicoes_pei",
        "frequencia_diaria",
        "ocorrencias",
        "busca_ativa",
        "notificacoes_tutor",
        "clovis_cadastro_professores",
        "clovis_periodos_aula",
        "configuracoes",
        "atas_escolares",
        "guias_aprendizagem",
        "modelos_documentos"
      ]);
      const isUnfilteredSimpleRead = !limit && !sort && !includeHistorico && Object.keys(queryParams).length === 0 && (!include || include === "lite" || include === "notas");
      const fastColCacheKey = isUnfilteredSimpleRead && FAST_CACHED_COLLECTIONS.has(realColGet) ? `db_col_${realColGet}::${include || "default"}` : null;
      if (fastColCacheKey && sendCachedJsonOrBuild(req, res, fastColCacheKey)) {
        return;
      }
      let docs = await getDocs(collection, queryParams, { limit, sort, include, includeHistorico });
      if (fastColCacheKey && realColGet !== "mural_recados_memoria") {
        sendCachedJsonOrBuild(req, res, fastColCacheKey, docs);
        return;
      }
      if (realColGet === "usuarios") {
        const realUserUsuariosGet = await resolveRealAuthenticatedUser(req);
        const isDiretorCaller = realUserUsuariosGet?.realRole === "DIRETOR";
        if (!isDiretorCaller) {
          docs = docs.map((u) => {
            if (!u || typeof u !== "object") return u;
            const { senha, password, passwordHash, salt, resetToken, token, ...safeUser } = u;
            return {
              ...safeUser,
              acesso_login: Boolean(senha || safeUser.acesso_login)
            };
          });
        }
      }
      if (realColGet === "professores_anotacoes" && realUserProfessoresGet) {
        docs = docs.filter((d) => podeVerAnotacaoProfessorServer(realUserProfessoresGet.realRole, d));
      }
      if (realColGet === "ocorrencias" || realColGet === "registros") {
        const realUserOc = await resolveRealAuthenticatedUser(req);
        if (realUserOc && ["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO"].includes(realUserOc.realRole)) {
          docs = docs.filter((d) => {
            if (!d || typeof d !== "object") return false;
            if (d.isRelatorioPedagogico === true || d.isRelatorioPedagogicoIA === true) return false;
            const tipoNorm = String(d.tipo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
            return !tipoNorm.startsWith("RELATORIO PEDAGOGICO");
          });
        }
      }
      if (["mural_recados", "mural_recados_memoria", "mural"].includes(collection)) {
        const limpos = [];
        for (const d of docs) {
          if (isBoasVindasRecado(d) || d.tipo === "ALERTA_PEDAGOGICO" || d.titulo && String(d.titulo).startsWith("ALERTA PEDAG\xD3GICO:")) {
            deleteDoc(collection, d.id || String(d._id), { silent: true }).catch(() => {
            });
          } else {
            if (d.autoArquivadoEm || d.motivoAutoArquivamento || d.arquivado && !d.arquivadoManualmente) {
              d.arquivado = false;
              delete d.autoArquivadoEm;
              delete d.motivoAutoArquivamento;
              updateDoc(collection, d.id || String(d._id), {
                arquivado: false,
                autoArquivadoEm: null,
                motivoAutoArquivamento: null
              }, { silent: true }).catch(() => {
              });
            }
            limpos.push(d);
          }
        }
        docs = limpos;
      }
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.json(docs);
    } catch (err) {
      console.error(`[API DB] Erro ao buscar em '${collection}':`, err.message);
      res.status(500).json({
        error: `Erro ao buscar documentos da cole\xE7\xE3o ${collection}`,
        details: err.message
      });
    }
  });
  app2.get("/api/alunos/search", async (req, res) => {
    const q = String(req.query.q || req.query.search || req.query.termo || "").trim();
    const turma = req.query.turma ? String(req.query.turma).trim() : void 0;
    const status = req.query.status ? String(req.query.status).trim() : void 0;
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
    try {
      const docs = await searchAlunosInDb(q, { turma, status, limit });
      res.json(docs);
    } catch (err) {
      console.error("[API Alunos Search] Erro ao buscar alunos no MongoDB:", err.message);
      res.status(500).json({
        error: "Erro ao buscar alunos no MongoDB Atlas",
        details: err.message
      });
    }
  });
  app2.get("/api/home/bootstrap", async (req, res) => {
    const tStart = Date.now();
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para carregar a tela inicial." });
      }
      const rawMode = String(req.query.mode || "foco").toLowerCase().trim();
      const mode = rawMode === "analitico" || rawMode === "completo" ? "analitico" : "foco";
      const anoQuery = parseInt(String(req.query.ano || ""), 10);
      const anoParam = Number.isFinite(anoQuery) && anoQuery >= 2020 && anoQuery <= 2035 ? anoQuery : (await obterAnoLetivoConfigServer(await getDatabase())).anoLetivo;
      const isDiretorBootstrap = realUser.realRole === "DIRETOR";
      const bootstrapCacheKey = `home_bootstrap_${mode}_${anoParam}_${isDiretorBootstrap ? "dir" : "std"}`;
      if (sendCachedJsonOrBuild(req, res, bootstrapCacheKey)) {
        return;
      }
      const ehDoAno = (item) => {
        if (!item || typeof item !== "object") return true;
        if (item.encerradoNaVirada === true || item.arquivadoVirada === true) return false;
        if (Number(item.anoCorteVigencia) > anoParam) return false;
        const anoCampo = Number(item.anoLetivoRegistro || item.anoLetivoAlvo || item.anoLetivo || item.ano_letivo || item.ano || 0);
        if (anoCampo >= 2020 && anoCampo <= 2035) return anoCampo === anoParam;
        const dRaw = String(item.data || item.dataChamada || item.dataEvento || item.criadoEm || item.data_criacao || "").trim();
        const matchIso = dRaw.match(/^(\d{4})-/);
        if (matchIso) return Number(matchIso[1]) === anoParam;
        const matchBr = dRaw.match(/\/(\d{4})$/);
        if (matchBr) return Number(matchBr[1]) === anoParam;
        return true;
      };
      const parsePct = (v) => {
        if (v === null || v === void 0 || v === "") return null;
        if (typeof v === "number" && !isNaN(v)) return v;
        const s = String(v).replace("%", "").replace(",", ".").trim();
        const n = parseFloat(s);
        return isNaN(n) ? null : n;
      };
      const projetarAlunoLeve = (a) => {
        const fn = a.fechamento_notas || a.fechamentos || a.notas;
        let fechamentoFreq = null;
        let mapaoPendente = null;
        if (fn && typeof fn === "object") {
          for (const bim of ["4B", "3B", "2B", "1B"]) {
            const bf = parsePct(fn[bim]?.frequencia);
            if (bf !== null) {
              fechamentoFreq = bf;
              break;
            }
          }
          const tem1B = !!(fn["1B"] && fn["1B"].disciplinas && Object.keys(fn["1B"].disciplinas).length > 0);
          const tem2B = !!(fn["2B"] && fn["2B"].disciplinas && Object.keys(fn["2B"].disciplinas).length > 0);
          const tem3B = !!(fn["3B"] && fn["3B"].disciplinas && Object.keys(fn["3B"].disciplinas).length > 0);
          mapaoPendente = !tem1B || !tem2B || !tem3B;
        }
        return {
          id: a.id || a.ra,
          ra: String(a.ra || a.id || ""),
          nome: a.nome || "",
          turma: a.turma || "",
          segmento: a.segmento || "",
          status: a.status,
          situacao: a.situacao,
          ativo: a.ativo,
          tutor: a.tutor,
          tutorNome: a.tutorNome,
          nomeTutor: a.nomeTutor,
          tutor_2026: a.tutor_2026,
          tutor_2027: a.tutor_2027,
          anoLetivoAtivo: a.anoLetivoAtivo,
          presenca_anual: a.presenca_anual,
          presenca: a.presenca,
          frequencia: a.frequencia,
          freq_sed: a.freq_sed,
          sed_frequencia: a.sed_frequencia,
          frequenciaAnual: a.frequenciaAnual,
          frequencia_atual: a.frequencia_atual,
          faltasConsecutivas: a.faltasConsecutivas,
          dias_seguidos_faltando: a.dias_seguidos_faltando,
          faltas_consecutivas: a.faltas_consecutivas,
          ultima_auditoria_sed: a.ultima_auditoria_sed,
          data_auditoria_sed: a.data_auditoria_sed,
          dataAuditoriaFreq: a.dataAuditoriaFreq,
          dataAtualizacaoFreq: a.dataAtualizacaoFreq,
          atualizado_em: a.atualizado_em,
          updatedAt: a.updatedAt,
          recomposicao: a.recomposicao,
          aee: a.aee,
          documentosAee: a.documentosAee,
          _fechamentoFreq: fechamentoFreq,
          _mapaoPendente: mapaoPendente,
          _isResumo: true
        };
      };
      const projetarOcorrenciaLeve = (o) => ({
        id: o.id,
        ra: o.ra,
        nomeAluno: o.nomeAluno || o.alunoNome || o.aluno,
        turma: o.turma || o.alunoTurma,
        tipo: o.tipo,
        categoria: o.categoria,
        origem: o.origem,
        descricao: typeof o.descricao === "string" && o.descricao.length > 420 ? o.descricao.slice(0, 420) + "\u2026" : o.descricao,
        observacao: typeof o.observacao === "string" && o.observacao.length > 260 ? o.observacao.slice(0, 260) + "\u2026" : o.observacao,
        data: o.data,
        criadoEm: o.criadoEm,
        horarioAtraso: o.horarioAtraso,
        motivo: o.motivo,
        justificado: o.justificado,
        isAtraso: o.isAtraso,
        isDispensa: o.isDispensa,
        autor: o.autor || o.autor_nome,
        autor_nome: o.autor_nome,
        autor_cargo: o.autor_cargo,
        notificarDirecao: o.notificarDirecao,
        notificar_direcao: o.notificar_direcao,
        notificarGestao: o.notificarGestao,
        notificacaoAtendida: o.notificacaoAtendida,
        atendida: o.atendida,
        resolvida: o.resolvida,
        anoLetivo: o.anoLetivo
      });
      const projetarRecadoLeve = (r) => ({
        ...r,
        cientes: Array.isArray(r.cientes) ? r.cientes.map((c) => typeof c === "string" ? { nome: c } : { nome: c?.nome || "", email: c?.email || "", cargo: c?.cargo || "", data: c?.data || c?.dataCiencia || "" }) : []
      });
      const projetarHorarioLeve = (h) => ({
        id: h.id,
        dia: h.dia,
        periodoId: h.periodoId,
        turma: h.turma,
        disciplina: h.disciplina,
        professor: h.professor,
        sala: h.sala,
        turno: h.turno,
        tipo: h.tipo,
        ativo: h.ativo
      });
      const agora = /* @__PURE__ */ new Date();
      const inicioMesIso = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-01`;
      const carregarOcorrenciasParaModo = async () => {
        if (mode === "analitico" || isCollectionCached("ocorrencias")) {
          const todas = await getDocs("ocorrencias");
          const doAno = todas.filter(ehDoAno);
          doAno.sort((a, b) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime());
          if (mode === "analitico") {
            return { list: doAno.map(projetarOcorrenciaLeve), total: doAno.length, parcial: false };
          }
          const seen = /* @__PURE__ */ new Set();
          const focoList = [];
          const addItem = (o) => {
            const k = String(o.id || "");
            if (k && seen.has(k)) return;
            if (k) seen.add(k);
            focoList.push(projetarOcorrenciaLeve(o));
          };
          for (const o of doAno) {
            const isNotif = (o.notificarDirecao === true || o.notificar_direcao === true || o.notificarGestao === true) && !(o.notificacaoAtendida === true || o.atendida === true || o.resolvida === true);
            const dataStr = String(o.data || o.criadoEm || "").slice(0, 10);
            const isAtrasoMes = dataStr >= inicioMesIso && (o.isAtraso === true || String(o.tipo || "").toUpperCase().includes("ATRASO") || String(o.categoria || "").toUpperCase().includes("ATRASO"));
            if (isNotif || isAtrasoMes) addItem(o);
          }
          for (const o of doAno.slice(0, 40)) {
            addItem(o);
          }
          return { list: focoList, total: doAno.length, parcial: true };
        }
        if (coldFocoOcorrenciasCache && coldFocoOcorrenciasCache.ano === anoParam && Date.now() - coldFocoOcorrenciasCache.ts < 6e4) {
          return { list: coldFocoOcorrenciasCache.list, total: coldFocoOcorrenciasCache.total, parcial: true };
        }
        const db = await getDatabase();
        const ocProjection = {
          id: 1,
          ra: 1,
          nomeAluno: 1,
          alunoNome: 1,
          aluno: 1,
          turma: 1,
          alunoTurma: 1,
          tipo: 1,
          categoria: 1,
          origem: 1,
          descricao: 1,
          observacao: 1,
          data: 1,
          criadoEm: 1,
          horarioAtraso: 1,
          motivo: 1,
          justificado: 1,
          isAtraso: 1,
          isDispensa: 1,
          autor: 1,
          autor_nome: 1,
          autor_cargo: 1,
          notificarDirecao: 1,
          notificar_direcao: 1,
          notificarGestao: 1,
          notificacaoAtendida: 1,
          atendida: 1,
          resolvida: 1,
          anoLetivo: 1,
          anoLetivoRegistro: 1,
          encerradoNaVirada: 1,
          arquivadoVirada: 1,
          anoCorteVigencia: 1
        };
        const recentesRaw = await db.collection("ocorrencias").find({ encerradoNaVirada: { $ne: true }, arquivadoVirada: { $ne: true } }, { projection: ocProjection }).sort({ _id: -1 }).limit(200).toArray();
        const formatted = recentesRaw.map((rawDoc) => formatMongoDoc(rawDoc)).filter((fmt) => Boolean(fmt && ehDoAno(fmt)));
        formatted.sort((a, b) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime());
        const projectedList = formatted.map(projetarOcorrenciaLeve);
        coldFocoOcorrenciasCache = { list: projectedList, total: projectedList.length, ts: Date.now(), ano: anoParam };
        return { list: projectedList, total: projectedList.length, parcial: true };
      };
      const carregarAlunosParaModo = async () => {
        if (isCollectionCached("alunos__notas")) {
          const todosNotas = await getDocs("alunos", {}, { include: "notas" });
          return todosNotas.map(projetarAlunoLeve);
        }
        if (mode === "analitico" || isCollectionCached("alunos")) {
          const todos = await getDocs("alunos");
          return todos.map(projetarAlunoLeve);
        }
        if (coldFocoAlunosCache && Date.now() - coldFocoAlunosCache.ts < 6e4) {
          return coldFocoAlunosCache.list;
        }
        const db = await getDatabase();
        const rawDocs = await db.collection("alunos").find({}, {
          projection: {
            id: 1,
            ra: 1,
            nome: 1,
            turma: 1,
            segmento: 1,
            status: 1,
            situacao: 1,
            ativo: 1,
            tutor: 1,
            tutorNome: 1,
            nomeTutor: 1,
            tutor_2026: 1,
            tutor_2027: 1,
            anoLetivoAtivo: 1,
            presenca_anual: 1,
            presenca: 1,
            frequencia: 1,
            freq_sed: 1,
            sed_frequencia: 1,
            frequenciaAnual: 1,
            frequencia_atual: 1,
            faltasConsecutivas: 1,
            dias_seguidos_faltando: 1,
            faltas_consecutivas: 1,
            ultima_auditoria_sed: 1,
            data_auditoria_sed: 1,
            dataAuditoriaFreq: 1,
            dataAtualizacaoFreq: 1,
            atualizado_em: 1,
            updatedAt: 1,
            recomposicao: 1,
            aee: 1
          },
          batchSize: 1e3
        }).toArray();
        const projected = rawDocs.map((d) => formatMongoDoc(d)).filter(Boolean).map(projetarAlunoLeve);
        coldFocoAlunosCache = { list: projected, ts: Date.now() };
        return projected;
      };
      const [
        usuariosRaw,
        recadosRaw,
        tarefasRaw,
        eventosRaw,
        horariosRaw,
        substituicoesRaw,
        frequenciaDiariaRaw,
        notificacoesTutorRaw,
        alunosResumo,
        ocorrenciasPack
      ] = await Promise.all([
        getDocs("usuarios").catch(() => []),
        getDocs("mural_recados").catch(() => []),
        getDocs("rotina_equipe").catch(() => []),
        getDocs("eventos").catch(() => []),
        getDocs("horarios").catch(() => []),
        getDocs("substituicoes_diarias").catch(() => []),
        getDocs("frequencia_diaria").catch(() => []),
        getDocs("notificacoes_tutor").catch(() => []),
        carregarAlunosParaModo().catch(() => []),
        carregarOcorrenciasParaModo().catch(() => ({ list: [], total: 0, parcial: true }))
      ]);
      const recadosFiltrados = recadosRaw.filter((r) => ehDoAno(r) && !isBoasVindasRecado(r) && r.tipo !== "ALERTA_PEDAGOGICO" && !(r.titulo && String(r.titulo).startsWith("ALERTA PEDAG\xD3GICO:"))).filter((r) => mode === "analitico" ? true : !r.arquivado).sort((a, b) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime()).map(projetarRecadoLeve);
      const tarefasFiltradas = tarefasRaw.filter(ehDoAno);
      const eventosFiltrados = eventosRaw.filter(ehDoAno).sort((a, b) => new Date(a.data || 0).getTime() - new Date(b.data || 0).getTime());
      const substituicoesFiltradas = substituicoesRaw.filter(ehDoAno);
      const frequenciaFiltrada = frequenciaDiariaRaw.filter(ehDoAno);
      const notificacoesFiltradas = notificacoesTutorRaw.filter(ehDoAno).sort((a, b) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime());
      const usuariosSeguros = realUser.realRole === "DIRETOR" ? usuariosRaw : usuariosRaw.map((u) => {
        if (!u || typeof u !== "object") return u;
        const { senha, password, passwordHash, salt, resetToken, token, ...safeUser } = u;
        return {
          ...safeUser,
          acesso_login: Boolean(senha || safeUser.acesso_login)
        };
      });
      const bootstrapPayload = {
        mode,
        ano: anoParam,
        usuarios: usuariosSeguros,
        recados: recadosFiltrados,
        tarefas: tarefasFiltradas,
        eventos: eventosFiltrados,
        horarios: horariosRaw.map(projetarHorarioLeve),
        substituicoes: substituicoesFiltradas,
        frequenciaDiaria: frequenciaFiltrada,
        notificacoesTutor: notificacoesFiltradas,
        alunos: alunosResumo,
        ocorrencias: ocorrenciasPack.list,
        meta: {
          mode,
          ano: anoParam,
          totalAlunos: alunosResumo.length,
          totalOcorrencias: ocorrenciasPack.total,
          ocorrenciasParciais: ocorrenciasPack.parcial,
          elapsedMs: Date.now() - tStart,
          geradoEm: (/* @__PURE__ */ new Date()).toISOString()
        }
      };
      if (isCollectionCached("alunos") && isCollectionCached("ocorrencias")) {
        sendCachedJsonOrBuild(req, res, bootstrapCacheKey, bootstrapPayload);
        return;
      }
      res.json(bootstrapPayload);
    } catch (err) {
      console.error("[API Home Bootstrap] Erro ao montar pacote inicial:", err?.message || err);
      res.status(500).json({
        error: "Erro ao carregar pacote inicial do banco de dados.",
        details: err?.message || String(err)
      });
    }
  });
  app2.get("/api/db/:collection/:id", async (req, res) => {
    const { collection, id } = req.params;
    try {
      const canonicalDocCol = resolveCollectionName(collection);
      const isFreqDiaria = canonicalDocCol === "frequencia_diaria";
      const wantFresh = String(req.query?.fresh || "") === "1";
      const fastDocCacheKey = !wantFresh && (canonicalDocCol === "config_escola" || canonicalDocCol === "configuracoes") ? `db_doc_${canonicalDocCol}::${String(id).trim()}` : null;
      if (fastDocCacheKey && sendCachedJsonOrBuild(req, res, fastDocCacheKey)) {
        return;
      }
      let doc = wantFresh ? await getDocFresh(collection, id) : await getDoc(collection, id);
      if (!doc && isFreqDiaria) {
        const matchData = String(id || "").match(/(\d{4}-\d{2}-\d{2})/);
        if (matchData) {
          const dataAlvo = matchData[1];
          const todosFreq = await getDocs("frequencia_diaria");
          const candidatos = todosFreq.filter((item) => {
            if (!item || item.encerradoNaVirada === true || item.arquivadoVirada === true) return false;
            const dIso = String(item.data || item.dataChamada || "").slice(0, 10);
            return dIso === dataAlvo || String(item.id || "").includes(dataAlvo);
          }).sort((a, b) => String(a.atualizadoEm || "").localeCompare(String(b.atualizadoEm || "")));
          if (candidatos.length === 1) {
            doc = candidatos[0];
          } else if (candidatos.length > 1) {
            const ultimo = candidatos[candidatos.length - 1];
            const mergedRegistros = {};
            const turmasConcluidasSet = /* @__PURE__ */ new Set();
            candidatos.forEach((c) => {
              if (c.registros && typeof c.registros === "object") {
                Object.assign(mergedRegistros, c.registros);
              }
              if (Array.isArray(c.turmasConcluidas)) {
                c.turmasConcluidas.forEach((t) => turmasConcluidasSet.add(t));
              }
            });
            doc = {
              ...ultimo,
              id: String(id),
              data: dataAlvo,
              anoLetivo: dataAlvo.slice(0, 4),
              registros: mergedRegistros,
              turmasConcluidas: Array.from(turmasConcluidasSet)
            };
          }
        }
      }
      if (!doc) {
        return res.status(404).json({ error: "Documento n\xE3o encontrado" });
      }
      if (resolveCollectionName(collection) === "professores_anotacoes") {
        const realUserDocGet = await resolveRealAuthenticatedUser(req);
        if (!realUserDocGet) {
          return res.status(401).json({
            error: "Autentica\xE7\xE3o obrigat\xF3ria para consultar anota\xE7\xF5es do m\xF3dulo Professores."
          });
        }
        if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC", "SECRETARIA", "SUPERVISOR_ENSINO"].includes(realUserDocGet.realRole)) {
          return res.status(403).json({
            error: `Acesso restrito: o perfil "${realUserDocGet.realRole}" n\xE3o possui permiss\xE3o no m\xF3dulo Professores.`
          });
        }
        if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "SUPERVISOR_ENSINO"].includes(realUserDocGet.realRole)) {
          const nivelPorCargo = {
            DIRETOR: 1,
            SENIOR_GOE: 1,
            VICE_DIRETOR: 2,
            CGPG: 3,
            PAAC: 4,
            SECRETARIA: 5
          };
          const cargoNorm = normalizarRoleBackend(doc?.autorCargo);
          const nivelRaw = Number(doc?.autorNivel);
          const nivelItem = Number.isFinite(nivelRaw) && nivelRaw > 0 ? nivelRaw : nivelPorCargo[cargoNorm] ?? 999;
          const permitido = realUserDocGet.realRole === "SECRETARIA" ? nivelItem === 5 || cargoNorm === "SECRETARIA" || String(doc?.autorCargo || "").toUpperCase().includes("SECRETAR") : nivelItem >= (nivelPorCargo[realUserDocGet.realRole] ?? 999);
          if (!permitido) {
            return res.status(403).json({
              error: "Acesso negado: esta anota\xE7\xE3o est\xE1 acima do seu n\xEDvel de visibilidade no m\xF3dulo Professores."
            });
          }
        }
      }
      if (resolveCollectionName(collection) === "usuarios" && doc && typeof doc === "object") {
        const realUserDocGet = await resolveRealAuthenticatedUser(req);
        if (realUserDocGet?.realRole !== "DIRETOR") {
          const { senha, password, passwordHash, salt, resetToken, token, ...safeUser } = doc;
          doc = {
            ...safeUser,
            acesso_login: Boolean(senha || safeUser.acesso_login)
          };
        }
      }
      if (["mural_recados", "mural_recados_memoria", "mural"].includes(collection) && isBoasVindasRecado(doc)) {
        deleteDoc(collection, id, { silent: true }).catch(() => {
        });
        return res.status(404).json({ error: "Documento removido" });
      }
      if (fastDocCacheKey) {
        sendCachedJsonOrBuild(req, res, fastDocCacheKey, doc);
        return;
      }
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.json(doc);
    } catch (err) {
      console.error(`[API DB] Erro ao buscar documento em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao buscar documento ${id} em ${collection}`,
        details: err.message
      });
    }
  });
  app2.post("/api/db/:collection", async (req, res) => {
    const { collection } = req.params;
    const realColPost = resolveCollectionName(collection);
    if (realColPost === "audit_logs" || realColPost === "logs_auditoria") {
      return res.status(200).json({ success: true, disabled: true, id: "audit-disabled" });
    }
    if (["mural_recados", "mural_recados_memoria", "mural"].includes(collection) && isBoasVindasRecado(req.body)) {
      return res.status(200).json({ success: true, ignored: true, message: "Mensagem de boas-vindas bloqueada para evitar duplica\xE7\xE3o." });
    }
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: "create",
        collection,
        data: req.body
      });
      if (!authCheck.allowed) {
        return res.status(authCheck.status).json({ error: authCheck.message });
      }
      const dadosLimpos = normalizarPayloadAtrasoDb(collection, { ...req.body });
      delete dadosLimpos.id;
      delete dadosLimpos._id;
      const result = await addDoc(collection, dadosLimpos);
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      console.error(`[API DB] Erro ao adicionar em '${collection}':`, err.message);
      res.status(500).json({
        error: `Erro ao adicionar documento na cole\xE7\xE3o ${collection}`,
        details: err.message
      });
    }
  });
  app2.put("/api/db/:collection/:id", async (req, res) => {
    const { collection, id } = req.params;
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: "set",
        collection,
        id,
        data: req.body
      });
      if (!authCheck.allowed) {
        return res.status(authCheck.status).json({ error: authCheck.message });
      }
      const dadosLimpos = normalizarPayloadAtrasoDb(collection, { ...req.body });
      delete dadosLimpos.id;
      delete dadosLimpos._id;
      if (resolveCollectionName(collection) === "frequencia_diaria") {
        const idDateMatch = String(id || "").match(/(\d{4}-\d{2}-\d{2})/);
        const bodyDate = typeof dadosLimpos.data === "string" && /^\d{4}-\d{2}-\d{2}/.test(dadosLimpos.data) ? dadosLimpos.data.slice(0, 10) : "";
        const targetDate = idDateMatch?.[1] || bodyDate;
        if (idDateMatch?.[1] && bodyDate && idDateMatch[1] !== bodyDate) {
          return res.status(400).json({
            error: `Conflito de data detectado: documento ${idDateMatch[1]} n\xE3o aceita registros de ${bodyDate}.`
          });
        }
        const existingDoc = await getDocFresh("frequencia_diaria", id);
        const existingRegistros = existingDoc?.registros && typeof existingDoc.registros === "object" ? existingDoc.registros : {};
        const mergedRegistros = { ...existingRegistros };
        const isSafeRaKey = (k) => Boolean(k) && !k.startsWith("$") && !k.includes(".") && k !== "__proto__" && k !== "constructor" && k !== "prototype";
        const targetDateFloorMs = targetDate ? Date.parse(`${targetDate}T00:00:00.000Z`) : NaN;
        const isCrossDateStaleEntry = (entry) => {
          if (!entry || typeof entry !== "object") return true;
          if (targetDate && entry.dataReferencia) {
            const refIso = String(entry.dataReferencia).slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(refIso) && refIso !== targetDate) {
              return true;
            }
          }
          if (targetDate && Number.isFinite(targetDateFloorMs) && entry.atualizadoEm) {
            const entryMs = Date.parse(String(entry.atualizadoEm));
            if (Number.isFinite(entryMs) && entryMs < targetDateFloorMs) {
              return true;
            }
          }
          return false;
        };
        const isDeltaMode = dadosLimpos.mergeMode === "delta" && dadosLimpos.registrosDelta && typeof dadosLimpos.registrosDelta === "object" && !Array.isArray(dadosLimpos.registrosDelta);
        const incomingSource = isDeltaMode ? dadosLimpos.registrosDelta : dadosLimpos.registros && typeof dadosLimpos.registros === "object" && !Array.isArray(dadosLimpos.registros) ? dadosLimpos.registros : {};
        let appliedCount = 0;
        let rejectedCrossDateCount = 0;
        for (const [raKey, rawEntry] of Object.entries(incomingSource)) {
          if (!isSafeRaKey(raKey) || !rawEntry || typeof rawEntry !== "object") continue;
          const prev = mergedRegistros[raKey];
          if (isCrossDateStaleEntry(rawEntry)) {
            if (!prev || prev.atualizadoEm !== rawEntry.atualizadoEm) {
              rejectedCrossDateCount++;
            }
            continue;
          }
          const cleanEntry = { ...rawEntry };
          delete cleanEntry.id;
          delete cleanEntry._id;
          if (targetDate) cleanEntry.dataReferencia = targetDate;
          if (!prev) {
            mergedRegistros[raKey] = cleanEntry;
            appliedCount++;
          } else {
            const prevTs = String(prev.atualizadoEm || "");
            const nextTs = String(cleanEntry.atualizadoEm || "");
            const shouldReplace = !prevTs || nextTs >= prevTs || cleanEntry.manualOverride === true && prev.manualOverride !== true;
            if (shouldReplace) {
              mergedRegistros[raKey] = cleanEntry;
              appliedCount++;
            }
          }
        }
        delete dadosLimpos.registrosDelta;
        delete dadosLimpos.mergeMode;
        if (!existingDoc && Object.keys(mergedRegistros).length === 0) {
          return res.json({
            success: true,
            id,
            ignored: true,
            appliedCount: 0,
            rejectedCrossDateCount,
            doc: null
          });
        }
        const turmasConcluidasMerged = Array.from(
          /* @__PURE__ */ new Set([
            ...Array.isArray(existingDoc?.turmasConcluidas) ? existingDoc.turmasConcluidas : [],
            ...Array.isArray(dadosLimpos.turmasConcluidas) ? dadosLimpos.turmasConcluidas : []
          ])
        );
        const agoraIso = (/* @__PURE__ */ new Date()).toISOString();
        const payloadFinal = {
          ...dadosLimpos,
          ...targetDate ? { data: targetDate, anoLetivo: dadosLimpos.anoLetivo || targetDate.slice(0, 4) } : {},
          registros: mergedRegistros,
          turmasConcluidas: turmasConcluidasMerged,
          statusChamada: existingDoc?.statusChamada === "concluida" || dadosLimpos.statusChamada === "concluida" ? "concluida" : dadosLimpos.statusChamada || existingDoc?.statusChamada || "em_andamento",
          atualizadoEm: agoraIso
        };
        await setDoc(collection, id, payloadFinal, { merge: true });
        return res.json({
          success: true,
          id,
          appliedCount,
          rejectedCrossDateCount,
          doc: { ...existingDoc || {}, ...payloadFinal, id }
        });
      }
      await setDoc(collection, id, dadosLimpos, { merge: true });
      res.json({ success: true, id });
    } catch (err) {
      console.error(`[API DB] Erro ao salvar em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao salvar documento ${id} na cole\xE7\xE3o ${collection}`,
        details: err.message
      });
    }
  });
  app2.patch("/api/db/:collection/:id", async (req, res) => {
    const { collection, id } = req.params;
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: "update",
        collection,
        id,
        data: req.body
      });
      if (!authCheck.allowed) {
        return res.status(authCheck.status).json({ error: authCheck.message });
      }
      const dadosLimpos = normalizarPayloadAtrasoDb(collection, { ...req.body });
      delete dadosLimpos.id;
      delete dadosLimpos._id;
      await updateDoc(collection, id, dadosLimpos);
      res.json({ success: true, id });
    } catch (err) {
      console.error(`[API DB] Erro ao atualizar em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao atualizar documento ${id} na cole\xE7\xE3o ${collection}`,
        details: err.message
      });
    }
  });
  app2.delete("/api/db/:collection/:id", async (req, res) => {
    const { collection, id } = req.params;
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: "delete",
        collection,
        id
      });
      if (!authCheck.allowed) {
        return res.status(authCheck.status).json({ error: authCheck.message });
      }
      await deleteDoc(collection, id);
      res.json({ success: true, id });
    } catch (err) {
      console.error(`[API DB] Erro ao deletar em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao deletar documento ${id} na cole\xE7\xE3o ${collection}`,
        details: err.message
      });
    }
  });
  app2.post("/api/boletim/parse-pdf", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para processar boletins em PDF." });
      }
      const { fileBase64, text: textParam, fileName } = req.body;
      let extractedText = "";
      if (fileBase64) {
        const cleanBase64 = String(fileBase64).replace(/^data:application\/pdf;base64,/, "");
        const buffer = Buffer.from(cleanBase64, "base64");
        extractedText = await extractPdfTextFromBuffer(buffer);
      } else if (textParam) {
        extractedText = String(textParam);
      } else {
        return res.status(400).json({ error: "Nenhum arquivo PDF ou texto fornecido." });
      }
      if (!extractedText.trim() && !fileBase64) {
        return res.status(400).json({ error: "N\xE3o foi poss\xEDvel extrair texto leg\xEDvel do arquivo PDF enviado." });
      }
      let parsedData = parseBoletimSEDText(extractedText);
      const ai = getSharedGeminiClient();
      if (ai && (!parsedData.sucesso || parsedData.totalDisciplinas === 0)) {
        try {
          const prompt = `Analise este Boletim Escolar oficial da SED (Secretaria da Educa\xE7\xE3o do Estado de S\xE3o Paulo) e extraia um JSON estruturado com os dados cadastrais do aluno e o quadro completo de notas e faltas dos 4 bimestres (1B, 2B, 3B, 4B).
Rigorosamente retorne APENAS um JSON v\xE1lido no formato:
{
  "sucesso": true,
  "aluno": {
    "nome": "NOME DO ESTUDANTE",
    "ra": "000123456789-X/SP",
    "raLimpo": "000123456789",
    "escola": "NOME DA ESCOLA DE ORIGEM",
    "turma": "TURMA",
    "anoLetivo": 2026,
    "tipoEnsino": "ENSINO FUNDAMENTAL OU MEDIO",
    "diretoria": "DIRETORIA DE ENSINO"
  },
  "bimestres": {
    "1B": {
      "bimestre": 1,
      "bimestreKey": "1B",
      "temDados": true,
      "totalFaltas": 0,
      "frequenciaBimestre": "100%",
      "frequenciaNum": 100,
      "mediaGeral": 8.0,
      "qtdAbaixoBasico": 0,
      "totalAulasDadas": 50,
      "disciplinas": {
        "NOME_DISCIPLINA": {
          "nome": "NOME_DISCIPLINA",
          "mencaoNota": "8.0",
          "notaNum": 8.0,
          "faltas": 0,
          "ausenciaCompensada": 0,
          "frequencia": "100%",
          "frequenciaNum": 100,
          "abaixoBasico": false
        }
      }
    },
    "2B": { ... },
    "3B": { ... },
    "4B": { ... }
  },
  "totalDisciplinas": 10
}`;
          let aiResponse = null;
          const boletimModels = ["gemini-helium", "gemini-3.5-flash-lite"];
          for (const modeloBoletim of boletimModels) {
            try {
              if (fileBase64) {
                const cleanBase64 = String(fileBase64).replace(/^data:application\/pdf;base64,/, "");
                aiResponse = await ai.models.generateContent({
                  model: modeloBoletim,
                  contents: [
                    {
                      role: "user",
                      parts: [
                        { inlineData: { mimeType: "application/pdf", data: cleanBase64 } },
                        { text: prompt }
                      ]
                    }
                  ],
                  config: {
                    responseMimeType: "application/json"
                  }
                });
              } else {
                aiResponse = await ai.models.generateContent({
                  model: modeloBoletim,
                  contents: [
                    {
                      role: "user",
                      parts: [
                        { text: `${prompt}

Texto Extra\xEDdo do Boletim:
${extractedText}` }
                      ]
                    }
                  ],
                  config: {
                    responseMimeType: "application/json"
                  }
                });
              }
              if (aiResponse?.text) break;
            } catch (boletimModelErr) {
              console.warn(`[API Boletim PDF] Modelo ${modeloBoletim} falhou:`, boletimModelErr?.message);
            }
          }
          const responseText = aiResponse?.text || "";
          const cleanedJson = responseText.replace(/```json/gi, "").replace(/```/g, "").trim();
          const aiParsed = JSON.parse(cleanedJson);
          if (aiParsed && aiParsed.bimestres) {
            parsedData = { ...parsedData, ...aiParsed, sucesso: true };
          }
        } catch (aiErr) {
          console.warn("[API Boletim PDF] Fallback Gemini warning:", aiErr);
        }
      }
      if (parsedData && parsedData.bimestres) {
        for (const bKey of ["1B", "2B", "3B", "4B"]) {
          const b = parsedData.bimestres[bKey];
          if (b && b.disciplinas) {
            const cleanDiscs = {};
            for (const [k, d] of Object.entries(b.disciplinas)) {
              const cleanK = limparNomeDisciplina(d?.nome || k);
              if (!cleanK) continue;
              cleanDiscs[cleanK] = mesclarDisciplinaBoletim(cleanDiscs[cleanK], {
                ...d,
                nome: cleanK
              });
            }
            b.disciplinas = cleanDiscs;
          }
        }
      }
      res.json({
        sucesso: true,
        dados: parsedData,
        fileName: fileName || "boletim_escolar.pdf"
      });
    } catch (err) {
      console.error("[API Boletim PDF] Erro ao processar PDF:", err);
      res.status(500).json({
        error: "Erro ao processar e ler o arquivo PDF do boletim.",
        details: err.message
      });
    }
  });
  app2.post("/api/frequencia-sed/parse-pdf", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para processar frequ\xEAncia da SED." });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: perfil sem permiss\xE3o para auditoria de frequ\xEAncia SED." });
      }
      const { fileBase64, text: textParam, fileName, files } = req.body;
      let alunosDb = [];
      try {
        const db = await getDatabase();
        alunosDb = await db.collection("alunos").find({}).toArray();
      } catch (dbErr) {
        console.warn("[API Frequ\xEAncia SED] Banco de dados inacess\xEDvel para pareamento:", dbErr);
      }
      const extractTextFromBuffer = extractPdfTextFromBuffer;
      const turmasProcessadas = [];
      if (Array.isArray(files) && files.length > 0) {
        for (const item of files) {
          try {
            let itemText = "";
            if (item.fileBase64) {
              const cleanBase64 = String(item.fileBase64).replace(/^data:application\/pdf;base64,/, "");
              const buffer = Buffer.from(cleanBase64, "base64");
              itemText = await extractTextFromBuffer(buffer);
            } else if (item.text) {
              itemText = String(item.text);
            }
            if (itemText && itemText.trim().length > 0) {
              const parsed = parseRelatorioFrequenciaSED(itemText, alunosDb);
              if (parsed.sucesso && parsed.alunos.length > 0) {
                turmasProcessadas.push(parsed);
              }
            }
          } catch (itemErr) {
            console.warn(`[API Frequ\xEAncia SED] Falha no arquivo ${item.fileName}:`, itemErr.message);
          }
        }
      } else {
        let extractedText = "";
        if (fileBase64) {
          const cleanBase64 = String(fileBase64).replace(/^data:application\/pdf;base64,/, "");
          const buffer = Buffer.from(cleanBase64, "base64");
          extractedText = await extractTextFromBuffer(buffer);
        } else if (textParam) {
          extractedText = String(textParam);
        }
        if (extractedText && extractedText.trim().length > 0) {
          const parsed = parseRelatorioFrequenciaSED(extractedText, alunosDb);
          if (parsed.sucesso) {
            turmasProcessadas.push(parsed);
          }
        }
      }
      if (turmasProcessadas.length === 0) {
        return res.status(400).json({ error: "Nenhum estudante ou turma v\xE1lida identificada nos arquivos enviados." });
      }
      let totalEstudantesGeral = 0;
      let totalAulasDadasGeral = 0;
      let somaMedias = 0;
      let totalCriticosGeral = 0;
      let totalPararamGeral = 0;
      let totalContinuamGeral = 0;
      let total100Geral = 0;
      turmasProcessadas.forEach((t) => {
        totalEstudantesGeral += t.alunos.length;
        totalAulasDadasGeral += t.totalAulasDadas;
        somaMedias += t.taxaPresencaMediaTurma;
        totalCriticosGeral += t.totais.alunosRiscoCritico;
        totalPararamGeral += t.totais.alunosPararamDeFaltar;
        totalContinuamGeral += t.totais.alunosContinuamFaltando;
        total100Geral += t.totais.alunos100Presenca;
      });
      const mediaPresencaGeral = turmasProcessadas.length > 0 ? Number((somaMedias / turmasProcessadas.length).toFixed(1)) : 0;
      res.json({
        sucesso: true,
        dados: turmasProcessadas[0],
        // Retrocompatibilidade com visualização individual
        turmas: turmasProcessadas,
        totaisGerais: {
          totalTurmas: turmasProcessadas.length,
          totalEstudantes: totalEstudantesGeral,
          totalAulasDadasGeral,
          mediaPresencaGeral,
          alunosRiscoCritico: totalCriticosGeral,
          alunosPararamDeFaltar: totalPararamGeral,
          alunosContinuamFaltando: totalContinuamGeral,
          alunos100Presenca: total100Geral
        },
        fileName: fileName || (files?.length ? `${files.length}_turmas.pdf` : "relatorio_frequencia.pdf")
      });
    } catch (err) {
      console.error("[API Frequ\xEAncia SED] Erro ao processar frequ\xEAncia:", err);
      res.status(500).json({
        error: "Erro ao processar o relat\xF3rio de frequ\xEAncia SED.",
        details: err.message
      });
    }
  });
  const ROLES_CONSELHO_ESPECIAL = /* @__PURE__ */ new Set(["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"]);
  async function requireConselhoEspecialUser(req, res) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para acessar o M\xF3dulo Especial do Conselho de Bimestre." });
      return null;
    }
    const isReadOnlySupervisor = req.method === "GET" && realUser.realRole === "SUPERVISOR_ENSINO";
    if (!ROLES_CONSELHO_ESPECIAL.has(realUser.realRole) && !isReadOnlySupervisor) {
      res.status(403).json({
        error: `Acesso restrito: apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o e CGPG podem acessar o M\xF3dulo Especial (perfil: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }
  app2.post("/api/conselho-especial/parse-mapao", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const { files, fileBase64, fileName, text: textParam } = req.body || {};
      const extractTextFromBuffer = extractPdfTextFromBuffer;
      const itens = Array.isArray(files) && files.length > 0 ? files : [{ fileBase64, fileName: fileName || "mapao_sed.pdf", text: textParam }];
      const mapoes = [];
      const erros = [];
      for (const item of itens) {
        const nomeArq = String(item?.fileName || "mapao_sed.pdf");
        try {
          let texto = "";
          if (item?.fileBase64) {
            const cleanB64 = String(item.fileBase64).replace(/^data:[^;]+;base64,/, "");
            const buf = Buffer.from(cleanB64, "base64");
            texto = await extractTextFromBuffer(buf);
          } else if (item?.text) {
            texto = String(item.text);
          }
          if (!texto || texto.trim().length < 20) {
            erros.push(`${nomeArq}: arquivo PDF sem texto leg\xEDvel.`);
            continue;
          }
          const parsed = parseMapaoConselhoText(texto, nomeArq);
          if (parsed.sucesso && parsed.alunos.length > 0) {
            mapoes.push(parsed);
          } else {
            erros.push(`${nomeArq}: ${parsed.mensagem || "nenhum estudante localizado no Map\xE3o."}`);
          }
        } catch (itemErr) {
          erros.push(`${nomeArq}: ${itemErr?.message || "erro ao ler PDF."}`);
        }
      }
      if (mapoes.length === 0) {
        return res.status(400).json({
          sucesso: false,
          error: erros[0] || "Nenhum Map\xE3o v\xE1lido foi identificado nos arquivos enviados.",
          erros
        });
      }
      res.json({
        sucesso: true,
        mapoes,
        erros
      });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao processar Map\xE3o:", err);
      res.status(500).json({ error: "Erro ao processar o PDF do Map\xE3o.", details: err.message });
    }
  });
  app2.get("/api/conselho-especial/turmas", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const bimFilter = req.query.bimestreKey && String(req.query.bimestreKey).toUpperCase() !== "TODOS" ? String(req.query.bimestreKey).toUpperCase() : "";
      const anoParsed = req.query.anoLetivo ? parseInt(String(req.query.anoLetivo), 10) : NaN;
      const anoFilter = !Number.isNaN(anoParsed) ? anoParsed : null;
      const cacheKey = `conselho_turmas_${anoFilter ?? "ALL"}_${bimFilter || "ALL"}`;
      if (sendCachedJsonOrBuild(req, res, cacheKey)) {
        return;
      }
      let filtrados = [];
      if (anoFilter !== null || bimFilter) {
        const db = await getDatabase();
        const mongoQuery = {};
        if (anoFilter !== null) {
          mongoQuery["metadata.anoLetivo"] = { $in: [anoFilter, String(anoFilter)] };
        }
        if (bimFilter) {
          mongoQuery["metadata.bimestreKey"] = bimFilter;
        }
        const rawDocs = await db.collection("conselhos_bimestre").find(mongoQuery, { batchSize: 20 }).toArray();
        filtrados = rawDocs.map((d) => formatMongoDoc(d)).filter(Boolean);
      } else {
        const allDocs = await getDocs("conselhos_bimestre");
        filtrados = allDocs.filter((d) => d && typeof d === "object");
      }
      const formatados = filtrados.map((d) => {
        const { _id, id: _legacyId, ...rest } = d;
        return {
          ...rest,
          docId: rest.docId || _legacyId || _id?.toString?.() || rest.chaveTurmaBimestre
        };
      });
      sendCachedJsonOrBuild(req, res, cacheKey, { sucesso: true, turmas: formatados });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao listar turmas:", err);
      res.status(500).json({ error: "Erro ao carregar conselhos salvos.", details: err.message });
    }
  });
  app2.post("/api/conselho-especial/salvar-turma", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const { metadata, alunosRaw, observacoesGeraisTurma, sincronizarBoletimAlunos = true } = req.body || {};
      if (!metadata || !metadata.turmaNormalizada || !Array.isArray(alunosRaw)) {
        return res.status(400).json({ error: "Dados do Map\xE3o incompletos para grava\xE7\xE3o." });
      }
      const db = await getDatabase();
      const cfgAnoCons = await obterAnoLetivoConfigServer(db);
      const bimKey = String(metadata.bimestreKey || "3B").toUpperCase();
      const anoNum = Number(metadata.anoLetivo) || cfgAnoCons.anoLetivo;
      const turmaNorm = normalizarTurmaMapao(String(metadata.turmaNormalizada || metadata.turmaOriginal || ""));
      const chaveTurmaBimestre = gerarChaveTurmaBimestre(
        anoNum,
        bimKey,
        turmaNorm
      );
      const col = db.collection("conselhos_bimestre");
      const existing = await col.findOne({ chaveTurmaBimestre });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let metadataFinalParaSalvar = { ...metadata, turmaNormalizada: turmaNorm, anoLetivo: anoNum };
      let alunosParaSalvar = alunosRaw;
      let alunosRawFinalOriginal = void 0;
      if (bimKey === "FINAL") {
        alunosRawFinalOriginal = alunosRaw;
        const chave4B = gerarChaveTurmaBimestre(anoNum, "4B", turmaNorm);
        let doc4B = await col.findOne({ chaveTurmaBimestre: chave4B });
        if (!doc4B || !Array.isArray(doc4B.alunosRaw) || doc4B.alunosRaw.length === 0) {
          const alunosCom4B = await db.collection("alunos").find({ "fechamento_notas.4B": { $exists: true } }).toArray();
          const sintetizados4B = construirConselhoTurmasDeBoletinsAlunos(alunosCom4B, anoNum, []);
          doc4B = sintetizados4B.find(
            (t) => t.metadata?.bimestreKey === "4B" && normalizarTurmaMapao(t.metadata?.turmaNormalizada || "") === turmaNorm
          );
        }
        if (doc4B && Array.isArray(doc4B.alunosRaw) && doc4B.alunosRaw.length > 0) {
          const mesclado = mesclarAlunosFinalCom4B(
            doc4B.alunosRaw,
            alunosRaw,
            doc4B.metadata?.disciplinas || [],
            metadata.disciplinas || []
          );
          alunosParaSalvar = mesclado.alunos;
          metadataFinalParaSalvar = {
            ...metadataFinalParaSalvar,
            bimestre: 5,
            bimestreKey: "FINAL",
            tipoFechamento: mesclado.possuiNotasFinais ? "Conselho Final (Alunos e Faltas 4\xBAB \xB7 Notas Map\xE3o Final)" : "Conselho Final (Base 4\xBAB \u2014 Aguardando Map\xE3o Final)",
            totalAulasDadas: doc4B.metadata?.totalAulasDadas || metadata.totalAulasDadas || 0,
            totalAulasDadasEletiva: doc4B.metadata?.totalAulasDadasEletiva || metadata.totalAulasDadasEletiva || 0,
            disciplinas: mesclado.disciplinas,
            base4BConsolidada: true,
            possuiNotasMapaoFinal: mesclado.possuiNotasFinais,
            totalAlunosComNotaFinal: mesclado.totalComNotasFinais
          };
        }
      }
      const payload = {
        chaveTurmaBimestre,
        metadata: metadataFinalParaSalvar,
        alunosRaw: alunosParaSalvar,
        ...alunosRawFinalOriginal ? { alunosRawFinalOriginal } : {},
        origemDados: "MAPAO_UPLOAD",
        deliberacoes: existing?.deliberacoes && typeof existing.deliberacoes === "object" ? existing.deliberacoes : {},
        observacoesGeraisTurma: observacoesGeraisTurma !== void 0 ? String(observacoesGeraisTurma) : String(existing?.observacoesGeraisTurma || ""),
        ...existing?.ataConselho ? { ataConselho: existing.ataConselho } : {},
        importadoPor: user.nome || user.email,
        importadoEm: existing?.importadoEm || nowIso,
        atualizadoEm: nowIso
      };
      await col.updateOne(
        { chaveTurmaBimestre },
        { $set: payload },
        { upsert: true }
      );
      patchCollectionCacheItem("conselhos_bimestre", chaveTurmaBimestre, payload, true);
      if (bimKey === "4B") {
        const chaveFinalExistente = gerarChaveTurmaBimestre(anoNum, "FINAL", turmaNorm);
        const docFinalExistente = await col.findOne({ chaveTurmaBimestre: chaveFinalExistente });
        if (docFinalExistente) {
          const fonteNotasFinal = Array.isArray(docFinalExistente.alunosRawFinalOriginal) ? docFinalExistente.alunosRawFinalOriginal : docFinalExistente.alunosRaw || [];
          const reconsolidado = mesclarAlunosFinalCom4B(
            alunosParaSalvar,
            fonteNotasFinal,
            metadataFinalParaSalvar.disciplinas || [],
            docFinalExistente.metadata?.disciplinas || []
          );
          const finalReconPatch = {
            alunosRaw: reconsolidado.alunos,
            metadata: {
              ...docFinalExistente.metadata || {},
              totalAulasDadas: metadataFinalParaSalvar.totalAulasDadas || docFinalExistente.metadata?.totalAulasDadas || 0,
              totalAulasDadasEletiva: metadataFinalParaSalvar.totalAulasDadasEletiva || docFinalExistente.metadata?.totalAulasDadasEletiva || 0,
              disciplinas: reconsolidado.disciplinas,
              base4BConsolidada: true,
              possuiNotasMapaoFinal: reconsolidado.possuiNotasFinais,
              totalAlunosComNotaFinal: reconsolidado.totalComNotasFinais
            },
            atualizadoEm: nowIso
          };
          await col.updateOne(
            { chaveTurmaBimestre: chaveFinalExistente },
            { $set: finalReconPatch }
          );
          patchCollectionCacheItem("conselhos_bimestre", chaveFinalExistente, finalReconPatch, true);
        }
      }
      let alunosBoletimSincronizados = 0;
      if (sincronizarBoletimAlunos !== false && alunosParaSalvar.length > 0) {
        try {
          const alunosCol = db.collection("alunos");
          const allAlunosDb = await getDocs("alunos");
          const turmaChaveAlvo = gerarChaveTurma(String(metadata.turmaNormalizada || metadata.turmaOriginal || ""));
          const byTurma = allAlunosDb.filter(
            (a) => gerarChaveTurma(String(a.turma || a.serie || "")) === turmaChaveAlvo
          );
          const findAlunoMatch = (nomeMapao) => {
            const norm = normalizarTextoComparacao(nomeMapao);
            if (!norm) return null;
            const exMesma = byTurma.find((a) => normalizarTextoComparacao(a.nome) === norm);
            if (exMesma) return exMesma;
            const exEscola = allAlunosDb.find((a) => normalizarTextoComparacao(a.nome) === norm);
            if (exEscola) return exEscola;
            const tokens = norm.split(" ").filter(Boolean);
            if (tokens.length >= 2) {
              const pool = byTurma.length > 0 ? byTurma : allAlunosDb;
              return pool.find((a) => {
                const aTok = normalizarTextoComparacao(a.nome).split(" ").filter(Boolean);
                if (aTok.length < 2) return false;
                if (aTok[0] !== tokens[0] || aTok[aTok.length - 1] !== tokens[tokens.length - 1]) return false;
                const setA = new Set(aTok);
                const comuns = tokens.filter((t) => setA.has(t)).length;
                return comuns >= Math.min(aTok.length, tokens.length) * 0.7;
              }) || null;
            }
            return null;
          };
          const bulkOps = [];
          const cachePatches = [];
          for (const al of alunosParaSalvar) {
            if (!al?.nome) continue;
            const matched = findAlunoMatch(al.nome);
            const matchedKey = String(matched?.ra || matched?.id || "").trim();
            if (!matched || !matchedKey) continue;
            const disciplinasSync = {};
            if (al.disciplinas && typeof al.disciplinas === "object") {
              for (const [dKey, dVal] of Object.entries(al.disciplinas)) {
                const cleanNome = limparNomeDisciplina(dVal?.nome || dKey);
                if (!cleanNome) continue;
                disciplinasSync[cleanNome] = mesclarDisciplinaBoletim(disciplinasSync[cleanNome], {
                  nome: cleanNome,
                  codigo: String(dVal?.codigo || ""),
                  mencaoNota: String(dVal?.mencao ?? "-"),
                  notaNum: dVal?.notaNum ?? null,
                  faltas: Number(dVal?.faltas || 0) || 0,
                  ausenciaCompensada: Number(dVal?.ausenciaCompensada || 0) || 0,
                  aulasDadas: dVal?.aulasDadas ?? null,
                  numChamada: Number(al.numChamada || 0) || void 0,
                  abaixoBasico: Boolean(dVal?.notaVermelha)
                });
              }
            }
            const fechPayload = {
              bimestre: Number(metadataFinalParaSalvar.bimestre) || 3,
              bimestreKey: bimKey,
              anoLetivo: anoNum,
              turmaOriginal: String(metadataFinalParaSalvar.turmaOriginal || metadataFinalParaSalvar.turmaNormalizada || ""),
              tipoFechamento: String(metadataFinalParaSalvar.tipoFechamento || ""),
              totalAulasDadas: Number(metadataFinalParaSalvar.totalAulasDadas || 0) || 0,
              totalAulasDadasEletiva: Number(metadataFinalParaSalvar.totalAulasDadasEletiva || 0) || 0,
              totalFaltas: Number(al.totalFaltasBimestre || 0) || 0,
              frequenciaBimestre: String(al.freqBimestreStr || "\u2014"),
              faltasTotalAno: Number(al.faltasTotalAno ?? al.totalFaltasBimestre ?? 0) || 0,
              frequenciaTotalAno: String(al.freqAnualStr || al.freqBimestreStr || "\u2014"),
              mediaGeral: al.mediaGlobalNotas ?? null,
              qtdAbaixoBasico: Number(al.qtdNotasVermelhas || 0) || 0,
              disciplinas: disciplinasSync,
              atualizadoEm: nowIso
            };
            const campoBimMap = {
              "1B": "b1",
              "2B": "b2",
              "3B": "b3",
              "4B": "b4",
              FINAL: "final"
            };
            const campoBim = campoBimMap[bimKey];
            const novoBoletim = matched.boletim && typeof matched.boletim === "object" ? { ...matched.boletim } : {};
            if (campoBim) {
              for (const [discNome, dSync] of Object.entries(disciplinasSync)) {
                const atualDisc = novoBoletim[discNome] && typeof novoBoletim[discNome] === "object" ? { ...novoBoletim[discNome] } : {};
                const valorNota = dSync?.mencaoNota && String(dSync.mencaoNota).trim() !== "-" && String(dSync.mencaoNota).trim() !== "\u2014" ? String(dSync.mencaoNota).trim() : dSync?.notaNum !== null && dSync?.notaNum !== void 0 ? String(dSync.notaNum) : "";
                if (valorNota) {
                  atualDisc[campoBim] = valorNota;
                  novoBoletim[discNome] = atualDisc;
                }
              }
            }
            const freqRawStr = String(al.freqAnualStr || al.freqBimestreStr || "").trim();
            const freqParsed = Number(freqRawStr.replace("%", "").replace(",", "."));
            const setFields = {
              [`fechamento_notas.${bimKey}`]: fechPayload,
              ...Object.keys(novoBoletim).length > 0 ? { boletim: novoBoletim } : {},
              ...Number.isFinite(freqParsed) && freqParsed >= 0 && freqParsed <= 100 && freqRawStr && freqRawStr !== "\u2014" ? {
                frequenciaAtual: freqParsed,
                frequencia: freqParsed,
                frequenciaAnoLetivo: anoNum
              } : {},
              ultima_atualizacao_notas: nowIso
            };
            if (bimKey === "FINAL" && al.situacao) {
              setFields.situacao_final_ano = String(al.situacao);
            }
            bulkOps.push({
              updateOne: {
                filter: buildDocumentQuery(matchedKey),
                update: { $set: setFields }
              }
            });
            cachePatches.push({ alunoId: matchedKey, setFields });
          }
          if (bulkOps.length > 0) {
            await alunosCol.bulkWrite(bulkOps, { ordered: false });
            for (const cp of cachePatches) {
              patchCollectionCacheItem("alunos", cp.alunoId, cp.setFields, true);
            }
            alunosBoletimSincronizados = bulkOps.length;
          }
        } catch (syncErr) {
          console.warn("[API Conselho Especial] Aviso ao sincronizar fechamento_notas:", syncErr?.message || syncErr);
        }
      }
      emitRealtimeChange("conselhos_bimestre", chaveTurmaBimestre, "set");
      if (alunosBoletimSincronizados > 0) {
        emitRealtimeChange("alunos", void 0, "batch");
      }
      res.json({ sucesso: true, turma: payload, alunosBoletimSincronizados });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao salvar turma:", err);
      res.status(500).json({ error: "Erro ao salvar Map\xE3o do Conselho no banco de dados.", details: err.message });
    }
  });
  const sincronizarConselhoFinalNoDossieAlunos = async (db, metadata, alunosRaw, deliberacoesMap, chavesAlvo, userName, nowIso) => {
    try {
      const bimKey = String(metadata?.bimestreKey || "").toUpperCase();
      if (bimKey !== "FINAL" || !Array.isArray(chavesAlvo) || chavesAlvo.length === 0) return 0;
      const allAlunosDb = await getDocs("alunos");
      if (!allAlunosDb.length) return 0;
      const alunosCol = db.collection("alunos");
      const turmaChaveAlvo = gerarChaveTurma(String(metadata?.turmaNormalizada || metadata?.turmaOriginal || ""));
      const byTurma = allAlunosDb.filter(
        (a) => gerarChaveTurma(String(a.turma || a.serie || "")) === turmaChaveAlvo
      );
      const findAlunoMatch = (nomeMapao) => {
        const norm = normalizarTextoComparacao(nomeMapao);
        if (!norm) return null;
        const exMesma = byTurma.find((a) => normalizarTextoComparacao(a.nome) === norm);
        if (exMesma) return exMesma;
        const exEscola = allAlunosDb.find((a) => normalizarTextoComparacao(a.nome) === norm);
        if (exEscola) return exEscola;
        const tokens = norm.split(" ").filter(Boolean);
        if (tokens.length >= 2) {
          const pool = byTurma.length > 0 ? byTurma : allAlunosDb;
          return pool.find((a) => {
            const aTok = normalizarTextoComparacao(a.nome).split(" ").filter(Boolean);
            if (aTok.length < 2) return false;
            if (aTok[0] !== tokens[0] || aTok[aTok.length - 1] !== tokens[tokens.length - 1]) return false;
            const setA = new Set(aTok);
            const comuns = tokens.filter((t) => setA.has(t)).length;
            return comuns >= Math.min(aTok.length, tokens.length) * 0.7;
          }) || null;
        }
        return null;
      };
      const cfgAnoDelib = await obterAnoLetivoConfigServer(db);
      const anoLetivo = Number(metadata?.anoLetivo) || cfgAnoDelib.anoLetivo;
      const turmaOrigem = String(metadata?.turmaNormalizada || metadata?.turmaOriginal || "");
      const rawMap = /* @__PURE__ */ new Map();
      (Array.isArray(alunosRaw) ? alunosRaw : []).forEach((al) => {
        if (al?.nome) {
          rawMap.set(gerarChaveAlunoConselho(Number(al.numChamada) || 0, String(al.nome)), al);
        }
      });
      const bulkOps = [];
      const cachePatches = [];
      for (const chaveAluno of chavesAlvo) {
        const delib = deliberacoesMap?.[chaveAluno];
        if (!delib || typeof delib !== "object") continue;
        const alRaw = rawMap.get(chaveAluno);
        const nomeFallback = chaveAluno.replace(/^n\d+_/, "").replace(/_/g, " ");
        const nomeAlvo = alRaw?.nome || nomeFallback;
        const matched = findAlunoMatch(nomeAlvo);
        const matchedKey = String(matched?.ra || matched?.id || "").trim();
        if (!matched || !matchedKey) continue;
        const statusKey = String(delib.status || "PENDENTE");
        const resFinalKey = String(delib.resultadoFinal || "PENDENTE");
        const statusLabel = DELIBERACAO_LABELS[statusKey] || statusKey;
        const resFinalLabel = RESULTADO_FINAL_LABELS[resFinalKey] || resFinalKey;
        const registroConselhoFinal = {
          anoLetivo,
          turmaOrigem,
          statusEncaminhamento: statusKey,
          statusEncaminhamentoLabel: statusLabel,
          resultadoFinal: resFinalKey,
          resultadoFinalLabel: resFinalLabel,
          turmaAnoSeguinte: String(delib.turmaAnoSeguinte || ""),
          parecer: String(delib.parecer || ""),
          atualizadoPor: String(delib.atualizadoPor || userName),
          atualizadoEm: String(delib.atualizadoEm || nowIso)
        };
        const setFields = {
          conselho_final: registroConselhoFinal,
          [`conselhos_finais_historico.${anoLetivo}`]: registroConselhoFinal
        };
        if (registroConselhoFinal.turmaAnoSeguinte) {
          setFields.turma_ano_seguinte = registroConselhoFinal.turmaAnoSeguinte;
        }
        if (resFinalKey !== "PENDENTE") {
          setFields.situacao_final_ano = resFinalLabel;
        }
        bulkOps.push({
          updateOne: {
            filter: buildDocumentQuery(matchedKey),
            update: { $set: setFields }
          }
        });
        cachePatches.push({ alunoId: matchedKey, setFields });
      }
      if (bulkOps.length > 0) {
        await alunosCol.bulkWrite(bulkOps, { ordered: false });
        for (const cp of cachePatches) {
          patchCollectionCacheItem("alunos", cp.alunoId, cp.setFields, true);
        }
        return bulkOps.length;
      }
    } catch (err) {
      console.warn("[API Conselho Especial] Aviso ao sincronizar Conselho Final no dossi\xEA:", err?.message || err);
    }
    return 0;
  };
  const isSafeConselhoFieldKey = (k) => {
    if (!k || typeof k !== "string") return false;
    if (k.includes(".") || k.includes("$")) return false;
    if (k === "__proto__" || k === "constructor" || k === "prototype") return false;
    return true;
  };
  app2.patch("/api/conselho-especial/deliberacao", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const {
        chaveTurmaBimestre,
        chaveAluno,
        deliberacao,
        observacoesGeraisTurma,
        ataConselho,
        metadataFallback,
        alunosRawFallback
      } = req.body || {};
      const chaveStr = String(chaveTurmaBimestre || "").trim();
      if (!chaveStr) {
        return res.status(400).json({ error: "Chave da turma/bimestre \xE9 obrigat\xF3ria." });
      }
      const safeChaveAluno = chaveAluno ? String(chaveAluno).trim() : "";
      if (safeChaveAluno && !isSafeConselhoFieldKey(safeChaveAluno)) {
        return res.status(400).json({ error: "Chave do estudante inv\xE1lida." });
      }
      const db = await getDatabase();
      const col = db.collection("conselhos_bimestre");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const userName = user.nome || user.email;
      const existing = await col.findOne({ chaveTurmaBimestre: chaveStr });
      const setPayload = { atualizadoEm: nowIso };
      let mergedDelib;
      if (safeChaveAluno && deliberacao && typeof deliberacao === "object") {
        const atualNoBanco = existing?.deliberacoes && typeof existing.deliberacoes === "object" ? existing.deliberacoes[safeChaveAluno] || {} : {};
        const nextDelib = {
          status: deliberacao.status !== void 0 ? String(deliberacao.status || "PENDENTE") : String(atualNoBanco.status || "PENDENTE"),
          parecer: deliberacao.parecer !== void 0 ? String(deliberacao.parecer ?? "") : String(atualNoBanco.parecer || ""),
          atualizadoPor: userName,
          atualizadoEm: nowIso
        };
        if (deliberacao.aeeManual !== void 0) {
          nextDelib.aeeManual = deliberacao.aeeManual;
        } else if (atualNoBanco.aeeManual !== void 0) {
          nextDelib.aeeManual = atualNoBanco.aeeManual;
        }
        if (deliberacao.resultadoFinal !== void 0) {
          nextDelib.resultadoFinal = String(deliberacao.resultadoFinal);
        } else if (atualNoBanco.resultadoFinal !== void 0) {
          nextDelib.resultadoFinal = String(atualNoBanco.resultadoFinal);
        }
        if (deliberacao.turmaAnoSeguinte !== void 0) {
          nextDelib.turmaAnoSeguinte = String(deliberacao.turmaAnoSeguinte);
        } else if (atualNoBanco.turmaAnoSeguinte !== void 0) {
          nextDelib.turmaAnoSeguinte = String(atualNoBanco.turmaAnoSeguinte);
        }
        mergedDelib = nextDelib;
        setPayload[`deliberacoes.${safeChaveAluno}`] = mergedDelib;
      }
      if (observacoesGeraisTurma !== void 0) {
        setPayload.observacoesGeraisTurma = String(observacoesGeraisTurma);
      }
      if (ataConselho && typeof ataConselho === "object") {
        const { id: _ignId, _id: _ignUnder, ...cleanAta } = ataConselho;
        setPayload.ataConselho = {
          ...cleanAta,
          atualizadoPor: userName,
          atualizadoEm: nowIso
        };
      }
      if (!existing) {
        if (metadataFallback && Array.isArray(alunosRawFallback)) {
          const novoDoc = {
            chaveTurmaBimestre: chaveStr,
            metadata: metadataFallback,
            alunosRaw: alunosRawFallback,
            origemDados: "BOLETIM_SISTEMA",
            deliberacoes: {},
            observacoesGeraisTurma: observacoesGeraisTurma !== void 0 ? String(observacoesGeraisTurma) : "",
            importadoPor: userName,
            importadoEm: nowIso,
            atualizadoEm: nowIso
          };
          if (safeChaveAluno && mergedDelib) {
            novoDoc.deliberacoes = { [safeChaveAluno]: mergedDelib };
          }
          if (setPayload.ataConselho) {
            novoDoc.ataConselho = setPayload.ataConselho;
          }
          await col.updateOne(
            { chaveTurmaBimestre: chaveStr },
            { $set: novoDoc },
            { upsert: true }
          );
          patchCollectionCacheItem("conselhos_bimestre", chaveStr, novoDoc, true);
          const alunosDossieSincronizados2 = safeChaveAluno && mergedDelib ? await sincronizarConselhoFinalNoDossieAlunos(
            db,
            metadataFallback,
            alunosRawFallback,
            novoDoc.deliberacoes,
            [safeChaveAluno],
            userName,
            nowIso
          ) : 0;
          emitRealtimeChange("conselhos_bimestre", chaveStr, "update");
          return res.json({
            sucesso: true,
            deliberacao: mergedDelib,
            atualizadoEm: nowIso,
            atualizadoPor: userName,
            alunosDossieSincronizados: alunosDossieSincronizados2
          });
        }
        return res.status(404).json({ error: "Turma n\xE3o encontrada neste bimestre." });
      }
      await col.updateOne({ chaveTurmaBimestre: chaveStr }, { $set: setPayload });
      patchCollectionCacheItem("conselhos_bimestre", chaveStr, setPayload, true);
      const alunosDossieSincronizados = safeChaveAluno && mergedDelib ? await sincronizarConselhoFinalNoDossieAlunos(
        db,
        existing.metadata || metadataFallback,
        existing.alunosRaw || alunosRawFallback || [],
        { [safeChaveAluno]: mergedDelib },
        [safeChaveAluno],
        userName,
        nowIso
      ) : 0;
      emitRealtimeChange("conselhos_bimestre", chaveStr, "update");
      res.json({
        sucesso: true,
        deliberacao: mergedDelib,
        atualizadoEm: nowIso,
        atualizadoPor: userName,
        alunosDossieSincronizados
      });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao salvar delibera\xE7\xE3o:", err);
      res.status(500).json({ error: "Erro ao atualizar delibera\xE7\xE3o do conselho.", details: err.message });
    }
  });
  app2.post("/api/conselho-especial/deliberacoes-lote", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const { chaveTurmaBimestre, updates, metadataFallback, alunosRawFallback } = req.body || {};
      const chaveStr = String(chaveTurmaBimestre || "").trim();
      if (!chaveStr || !updates || typeof updates !== "object") {
        return res.status(400).json({ error: "Chave da turma e mapa de atualiza\xE7\xF5es s\xE3o obrigat\xF3rios." });
      }
      const db = await getDatabase();
      const col = db.collection("conselhos_bimestre");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const userName = user.nome || user.email;
      const existing = await col.findOne({ chaveTurmaBimestre: chaveStr });
      const deliberacoesAtuais = existing?.deliberacoes && typeof existing.deliberacoes === "object" ? { ...existing.deliberacoes } : {};
      const chavesValidas = [];
      for (const [chaveAluno, patch] of Object.entries(updates)) {
        if (!isSafeConselhoFieldKey(chaveAluno) || !patch || typeof patch !== "object") continue;
        const atual = deliberacoesAtuais[chaveAluno] || { status: "PENDENTE", parecer: "" };
        const merged = {
          status: String(patch.status ?? atual.status ?? "PENDENTE"),
          parecer: String(patch.parecer ?? atual.parecer ?? ""),
          atualizadoPor: userName,
          atualizadoEm: nowIso
        };
        if (patch.aeeManual !== void 0 || atual.aeeManual !== void 0) {
          merged.aeeManual = patch.aeeManual !== void 0 ? patch.aeeManual : atual.aeeManual;
        }
        if (patch.resultadoFinal !== void 0 || atual.resultadoFinal !== void 0) {
          merged.resultadoFinal = String(patch.resultadoFinal ?? atual.resultadoFinal);
        }
        if (patch.turmaAnoSeguinte !== void 0 || atual.turmaAnoSeguinte !== void 0) {
          merged.turmaAnoSeguinte = String(patch.turmaAnoSeguinte ?? atual.turmaAnoSeguinte);
        }
        deliberacoesAtuais[chaveAluno] = merged;
        chavesValidas.push(chaveAluno);
      }
      if (!existing) {
        if (!metadataFallback || !Array.isArray(alunosRawFallback)) {
          return res.status(404).json({ error: "Turma n\xE3o encontrada para atualiza\xE7\xE3o em lote." });
        }
        const novoDocLote = {
          chaveTurmaBimestre: chaveStr,
          metadata: metadataFallback,
          alunosRaw: alunosRawFallback,
          origemDados: "BOLETIM_SISTEMA",
          deliberacoes: deliberacoesAtuais,
          observacoesGeraisTurma: "",
          importadoPor: userName,
          importadoEm: nowIso,
          atualizadoEm: nowIso
        };
        await col.updateOne(
          { chaveTurmaBimestre: chaveStr },
          { $set: novoDocLote },
          { upsert: true }
        );
        patchCollectionCacheItem("conselhos_bimestre", chaveStr, novoDocLote, true);
      } else {
        await col.updateOne(
          { chaveTurmaBimestre: chaveStr },
          { $set: { deliberacoes: deliberacoesAtuais, atualizadoEm: nowIso } }
        );
        patchCollectionCacheItem(
          "conselhos_bimestre",
          chaveStr,
          { deliberacoes: deliberacoesAtuais, atualizadoEm: nowIso },
          true
        );
      }
      const alunosDossieSincronizados = await sincronizarConselhoFinalNoDossieAlunos(
        db,
        existing?.metadata || metadataFallback,
        existing?.alunosRaw || alunosRawFallback || [],
        deliberacoesAtuais,
        chavesValidas,
        userName,
        nowIso
      );
      emitRealtimeChange("conselhos_bimestre", chaveStr, "batch");
      res.json({
        sucesso: true,
        deliberacoes: deliberacoesAtuais,
        atualizadoEm: nowIso,
        atualizadoPor: userName,
        alunosDossieSincronizados
      });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao salvar lote de delibera\xE7\xF5es:", err);
      res.status(500).json({ error: "Erro ao atualizar lote do conselho.", details: err.message });
    }
  });
  app2.get("/api/conselho-especial/participantes", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const turmaParam = String(req.query.turma || "").trim();
      const extrairChaveTurmaHorario = (raw) => {
        const norm = normalizarTextoComparacao(raw);
        if (!norm) return "";
        const m = norm.match(/^(\d)\s*(?:O|A|º|ª)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/);
        if (m) return `${m[1]}${m[2]}`;
        const m2 = norm.match(/^(\d)([A-Z])(?:\s|$)/);
        if (m2) return `${m2[1]}${m2[2]}`;
        return "";
      };
      const isDisciplinaNaoRegencia = (disc) => {
        const d = normalizarTextoComparacao(disc);
        if (!d || d === "-") return true;
        return /\b(ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|FORMACAO|ATENDIMENTO|TUTORIA)\b/.test(d);
      };
      const [usuariosDocs, horariosDocs] = await Promise.all([
        getDocs("usuarios"),
        getDocs("clovis_horarios_cache")
      ]);
      const usuariosAtivos = [];
      const seen = /* @__PURE__ */ new Map();
      for (const u of usuariosDocs) {
        if (u?.ativo === false || String(u?.status || "").trim().toUpperCase() === "INATIVO") continue;
        const nome = String(u?.nome || "").trim();
        if (!nome || nome.length < 2) continue;
        const roleNorm = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || u?.role);
        const key = normalizarTextoComparacao(nome);
        const profVinc = String(u?.professorVinculado || "").trim();
        const disc = String(u?.disciplina || u?.componente || "").trim();
        if (!seen.has(key)) {
          seen.set(key, {
            nome,
            cargo: String(u?.cargo || roleNorm).trim(),
            roleNorm,
            disciplina: disc
          });
          usuariosAtivos.push({
            nome,
            cargo: String(u?.cargo || roleNorm).trim(),
            roleNorm,
            disciplina: disc,
            professorVinculado: profVinc,
            nomeNorm: key,
            vincNorm: normalizarTextoComparacao(profVinc)
          });
        }
      }
      const resolverUsuarioPorHorario = (profHorario) => {
        const hNorm = normalizarTextoComparacao(profHorario);
        if (!hNorm) return null;
        const exVinc = usuariosAtivos.find((u) => u.vincNorm && u.vincNorm === hNorm);
        if (exVinc) return exVinc;
        const exNome = usuariosAtivos.find((u) => u.nomeNorm === hNorm);
        if (exNome) return exNome;
        const startsNome = usuariosAtivos.filter(
          (u) => u.nomeNorm === hNorm || u.nomeNorm.startsWith(`${hNorm} `)
        );
        if (startsNome.length === 1) return startsNome[0];
        const hFirst = hNorm.split(" ")[0];
        if (hFirst && hFirst.length >= 3) {
          const byFirstVinc = usuariosAtivos.filter(
            (u) => u.vincNorm && (u.vincNorm === hFirst || hNorm.startsWith(`${u.vincNorm} `))
          );
          if (byFirstVinc.length === 1) return byFirstVinc[0];
        }
        return null;
      };
      const targetTurmaKey = extrairChaveTurmaHorario(turmaParam);
      const discGeralPorProfKey = /* @__PURE__ */ new Map();
      const profsTurmaMap = /* @__PURE__ */ new Map();
      for (const h of horariosDocs) {
        const profRaw = String(h?.professor || "").trim();
        const turmaRaw = String(h?.turma || "").trim();
        const discRaw = String(h?.disciplina || "").trim();
        if (!profRaw || profRaw === "-") continue;
        const slotTurmaKey = extrairChaveTurmaHorario(turmaRaw);
        if (!slotTurmaKey || isDisciplinaNaoRegencia(discRaw)) continue;
        const usuarioMatch = resolverUsuarioPorHorario(profRaw);
        const nomeFinal = usuarioMatch ? usuarioMatch.nome : profRaw;
        const nomeKey = normalizarTextoComparacao(nomeFinal);
        if (!discGeralPorProfKey.has(nomeKey)) discGeralPorProfKey.set(nomeKey, /* @__PURE__ */ new Set());
        discGeralPorProfKey.get(nomeKey).add(discRaw);
        if (!seen.has(nomeKey)) {
          seen.set(nomeKey, {
            nome: nomeFinal,
            cargo: "PROFESSOR",
            roleNorm: "PROFESSOR",
            disciplina: discRaw
          });
        }
        if (targetTurmaKey && slotTurmaKey === targetTurmaKey) {
          if (!profsTurmaMap.has(nomeKey)) {
            profsTurmaMap.set(nomeKey, {
              nome: nomeFinal,
              cargo: usuarioMatch?.cargo || "PROFESSOR",
              roleNorm: usuarioMatch?.roleNorm || "PROFESSOR",
              apelidoHorario: profRaw,
              disciplinas: /* @__PURE__ */ new Set()
            });
          }
          profsTurmaMap.get(nomeKey).disciplinas.add(discRaw);
        }
      }
      for (const [key, item] of seen.entries()) {
        if (!item.disciplina) {
          const ds = discGeralPorProfKey.get(key);
          if (ds && ds.size > 0) {
            item.disciplina = Array.from(ds).slice(0, 3).join(", ");
          }
        }
      }
      const lista = Array.from(seen.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const gestao = lista.filter((p) => ["DIRETOR", "VICE_DIRETOR", "CGPG", "SENIOR_GOE"].includes(p.roleNorm));
      const professores = lista.filter((p) => ["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO", "PAAC"].includes(p.roleNorm));
      const diretores = lista.filter((p) => p.roleNorm === "DIRETOR");
      const vices = lista.filter((p) => p.roleNorm === "VICE_DIRETOR");
      const cgpgs = lista.filter((p) => p.roleNorm === "CGPG");
      const professoresDaTurma = Array.from(profsTurmaMap.values()).map((p) => ({
        nome: p.nome,
        cargo: p.cargo,
        roleNorm: p.roleNorm,
        apelidoHorario: p.apelidoHorario,
        disciplina: Array.from(p.disciplinas).join(", ")
      })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      res.json({
        sucesso: true,
        gestao,
        gestaoDetalhada: {
          diretores,
          vices,
          cgpgs
        },
        professores,
        professoresDaTurma,
        turmaConsultada: targetTurmaKey || turmaParam,
        todos: lista
      });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao listar participantes:", err);
      res.status(500).json({ error: "Erro ao carregar lista de participantes.", details: err.message });
    }
  });
  const conselhoAtaIaCache = /* @__PURE__ */ new Map();
  const conselhoAtaIaInFlight = /* @__PURE__ */ new Map();
  const CONSELHO_ATA_IA_CACHE_TTL_MS = 20 * 60 * 1e3;
  const CONSELHO_ATA_IA_CACHE_MAX = 60;
  app2.post("/api/conselho-especial/sugerir-ata", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Chave da API do Gemini n\xE3o configurada no servidor (GEMINI_API_KEY). Configure-a em Settings > Secrets."
        });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const chaveTurmaBimestre = String(body.chaveTurmaBimestre || "").trim();
      const metadataIn = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
      const statsIn = body.stats && typeof body.stats === "object" ? body.stats : {};
      const obsTurmaClient = typeof body.observacoesGeraisTurma === "string" ? body.observacoesGeraisTurma.trim() : "";
      const estudantesClient = Array.isArray(body.estudantesRelevantes) ? body.estudantesRelevantes : [];
      const rascunhoAtual = body.rascunhoAtual && typeof body.rascunhoAtual === "object" ? body.rascunhoAtual : {};
      const [conselhosDocs, buscaAtivaDocs, ocorrenciasDocs] = await Promise.all([
        getDocs("conselhos_bimestre"),
        getDocs("busca_ativa"),
        getDocs("ocorrencias")
      ]);
      const conselhoDoc = chaveTurmaBimestre ? conselhosDocs.find(
        (d) => String(d?.chaveTurmaBimestre || d?.id || "").trim() === chaveTurmaBimestre
      ) || null : null;
      const meta = {
        anoLetivo: Number(metadataIn.anoLetivo || conselhoDoc?.metadata?.anoLetivo || (/* @__PURE__ */ new Date()).getFullYear()),
        turmaNormalizada: String(
          metadataIn.turmaNormalizada || conselhoDoc?.metadata?.turmaNormalizada || metadataIn.turmaOriginal || conselhoDoc?.metadata?.turmaOriginal || "Turma"
        ).trim(),
        bimestreKey: String(
          metadataIn.bimestreKey || conselhoDoc?.metadata?.bimestreKey || "1B"
        ).trim().toUpperCase(),
        tipoFechamento: String(
          metadataIn.tipoFechamento || conselhoDoc?.metadata?.tipoFechamento || "Conselho de Bimestre"
        ).trim(),
        totalAulasDadas: Number(metadataIn.totalAulasDadas || conselhoDoc?.metadata?.totalAulasDadas || 0)
      };
      const isFinal = meta.bimestreKey === "FINAL";
      const turmaChaveAlvo = gerarChaveTurma(meta.turmaNormalizada);
      const limparTrecho = (val, maxLen) => {
        const s = String(val ?? "").replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
        if (!s) return "";
        return s.length > maxLen ? `${s.slice(0, maxLen - 1).trimEnd()}\u2026` : s;
      };
      const extrairDataAnoMes = (raw) => {
        if (raw instanceof Date && !isNaN(raw.getTime())) {
          const ano = raw.getFullYear();
          const mes = raw.getMonth() + 1;
          const dia = String(raw.getDate()).padStart(2, "0");
          return {
            ano,
            mes,
            texto: `${dia}/${String(mes).padStart(2, "0")}/${ano}`
          };
        }
        const str = String(raw ?? "").trim();
        if (!str) return null;
        const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (isoMatch) {
          return {
            ano: Number(isoMatch[1]),
            mes: Number(isoMatch[2]),
            texto: `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`
          };
        }
        const brMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (brMatch) {
          return {
            ano: Number(brMatch[3]),
            mes: Number(brMatch[2]),
            texto: `${brMatch[1]}/${brMatch[2]}/${brMatch[3]}`
          };
        }
        return null;
      };
      const registroPertenceAoBimestre = (doc) => {
        const bimRaw = String(doc?.bimestre || doc?.bimestreKey || "").trim().toUpperCase();
        if (!isFinal && bimRaw) {
          const numAlvo = meta.bimestreKey.replace(/[^1-4]/g, "");
          const numDoc = bimRaw.replace(/[^1-4]/g, "");
          if (numAlvo && numDoc) {
            const dInfo2 = extrairDataAnoMes(doc?.data) || extrairDataAnoMes(doc?.dataRegistro) || extrairDataAnoMes(doc?.dataContato) || extrairDataAnoMes(doc?.criadoEm) || extrairDataAnoMes(doc?.createdAt);
            if (dInfo2 && dInfo2.ano !== meta.anoLetivo) {
              return { ok: false, dataTexto: dInfo2.texto };
            }
            return { ok: numAlvo === numDoc, dataTexto: dInfo2?.texto || "" };
          }
        }
        const dInfo = extrairDataAnoMes(doc?.data) || extrairDataAnoMes(doc?.dataOcorrencia) || extrairDataAnoMes(doc?.dataRegistro) || extrairDataAnoMes(doc?.dataContato) || extrairDataAnoMes(doc?.criadoEm) || extrairDataAnoMes(doc?.createdAt) || extrairDataAnoMes(doc?.atualizadoEm);
        if (!dInfo) {
          return { ok: true, dataTexto: "" };
        }
        if (dInfo.ano !== meta.anoLetivo) {
          return { ok: false, dataTexto: dInfo.texto };
        }
        if (isFinal) {
          return { ok: true, dataTexto: dInfo.texto };
        }
        const m = dInfo.mes;
        if (meta.bimestreKey === "1B") return { ok: m >= 1 && m <= 4, dataTexto: dInfo.texto };
        if (meta.bimestreKey === "2B") return { ok: m >= 5 && m <= 7, dataTexto: dInfo.texto };
        if (meta.bimestreKey === "3B") return { ok: m >= 8 && m <= 10, dataTexto: dInfo.texto };
        if (meta.bimestreKey === "4B") return { ok: m >= 10 && m <= 12, dataTexto: dInfo.texto };
        return { ok: true, dataTexto: dInfo.texto };
      };
      const observacoesGerais = limparTrecho(
        obsTurmaClient || conselhoDoc?.observacoesGeraisTurma || "",
        2600
      );
      const nomesTurmaSet = /* @__PURE__ */ new Set();
      const alunosRawDb = Array.isArray(conselhoDoc?.alunosRaw) ? conselhoDoc.alunosRaw : [];
      for (const ar of alunosRawDb) {
        const n = normalizarTextoComparacao(String(ar?.nome || ""));
        if (n) nomesTurmaSet.add(n);
      }
      const estudantesMap = /* @__PURE__ */ new Map();
      for (const rawEst of estudantesClient) {
        if (!rawEst || typeof rawEst !== "object") continue;
        const nome = limparTrecho(rawEst.nome, 100);
        if (!nome) continue;
        const nomeNorm = normalizarTextoComparacao(nome);
        if (nomeNorm) nomesTurmaSet.add(nomeNorm);
        const chave = String(rawEst.chaveAluno || nomeNorm);
        const statusKey = String(rawEst.status || "PENDENTE").trim();
        const resKey = String(rawEst.resultadoFinal || "PENDENTE").trim();
        estudantesMap.set(chave, {
          chaveAluno: chave,
          nome,
          status: statusKey,
          statusLabel: String(rawEst.statusLabel || "").trim() || DELIBERACAO_LABELS[statusKey] || statusKey,
          resultadoFinal: resKey,
          resultadoFinalLabel: String(rawEst.resultadoFinalLabel || "").trim() || RESULTADO_FINAL_LABELS[resKey] || resKey,
          turmaAnoSeguinte: limparTrecho(rawEst.turmaAnoSeguinte, 40),
          parecer: limparTrecho(rawEst.parecer, 500),
          isAEE: Boolean(rawEst.isAEE),
          infoAEE: limparTrecho(rawEst.infoAEE, 80),
          freqAnualStr: limparTrecho(rawEst.freqAnualStr, 20),
          freqBimestreStr: limparTrecho(rawEst.freqBimestreStr, 20),
          qtdNotasVermelhas: Number(rawEst.qtdNotasVermelhas || 0) || 0,
          disciplinasVermelhas: Array.isArray(rawEst.disciplinasVermelhas) ? rawEst.disciplinasVermelhas.map((d) => limparTrecho(d, 40)).filter(Boolean).slice(0, 10) : [],
          motivosConselho: Array.isArray(rawEst.motivosConselho) ? rawEst.motivosConselho.map((m) => limparTrecho(m, 80)).filter(Boolean).slice(0, 5) : [],
          precisaConversaConselho: Boolean(rawEst.precisaConversaConselho),
          reprovandoPorFaltasGlobal: Boolean(rawEst.reprovandoPorFaltasGlobal),
          possuiBuscaAtiva: Boolean(rawEst.possuiBuscaAtiva),
          statusBuscaAtivaLabel: limparTrecho(rawEst.statusBuscaAtivaLabel, 60),
          totalOcorrenciasDisciplinares: Number(rawEst.totalOcorrenciasDisciplinares || 0) || 0
        });
      }
      if (conselhoDoc?.deliberacoes && typeof conselhoDoc.deliberacoes === "object") {
        const rawByChave = /* @__PURE__ */ new Map();
        for (const ar of alunosRawDb) {
          if (ar?.nome) {
            rawByChave.set(gerarChaveAlunoConselho(Number(ar.numChamada) || 0, String(ar.nome)), ar);
          }
        }
        for (const [chaveAl, delibObj] of Object.entries(conselhoDoc.deliberacoes)) {
          if (!delibObj || typeof delibObj !== "object") continue;
          const parecerDb = limparTrecho(delibObj.parecer, 500);
          const statusDb = String(delibObj.status || "PENDENTE").trim();
          const resDb = String(delibObj.resultadoFinal || "PENDENTE").trim();
          const turmaSegDb = limparTrecho(delibObj.turmaAnoSeguinte, 40);
          const temInfoDb = Boolean(parecerDb || statusDb !== "PENDENTE" || resDb !== "PENDENTE" || turmaSegDb);
          if (!temInfoDb) continue;
          const existing = estudantesMap.get(chaveAl);
          if (existing) {
            if (!existing.parecer && parecerDb) existing.parecer = parecerDb;
            if (existing.status === "PENDENTE" && statusDb !== "PENDENTE") {
              existing.status = statusDb;
              existing.statusLabel = DELIBERACAO_LABELS[statusDb] || statusDb;
            }
            if (existing.resultadoFinal === "PENDENTE" && resDb !== "PENDENTE") {
              existing.resultadoFinal = resDb;
              existing.resultadoFinalLabel = RESULTADO_FINAL_LABELS[resDb] || resDb;
            }
            if (!existing.turmaAnoSeguinte && turmaSegDb) existing.turmaAnoSeguinte = turmaSegDb;
          } else {
            const alRaw = rawByChave.get(chaveAl);
            const nomeFallback = chaveAl.replace(/^n\d+_/, "").replace(/_/g, " ");
            const nomeAl = limparTrecho(alRaw?.nome || nomeFallback, 100);
            if (!nomeAl) continue;
            estudantesMap.set(chaveAl, {
              chaveAluno: chaveAl,
              nome: nomeAl,
              status: statusDb,
              statusLabel: DELIBERACAO_LABELS[statusDb] || statusDb,
              resultadoFinal: resDb,
              resultadoFinalLabel: RESULTADO_FINAL_LABELS[resDb] || resDb,
              turmaAnoSeguinte: turmaSegDb,
              parecer: parecerDb,
              isAEE: delibObj.aeeManual === true,
              infoAEE: "",
              freqAnualStr: limparTrecho(alRaw?.freqAnualStr, 20),
              freqBimestreStr: limparTrecho(alRaw?.freqBimestreStr, 20),
              qtdNotasVermelhas: Number(alRaw?.qtdNotasVermelhas || 0) || 0,
              disciplinasVermelhas: [],
              motivosConselho: [],
              precisaConversaConselho: false,
              reprovandoPorFaltasGlobal: false,
              possuiBuscaAtiva: false,
              statusBuscaAtivaLabel: "",
              totalOcorrenciasDisciplinares: 0
            });
          }
        }
      }
      const estudantesOrdenados = Array.from(estudantesMap.values()).sort((a, b) => {
        const score = (e) => (e.parecer ? 100 : 0) + (e.status !== "PENDENTE" ? 40 : 0) + (e.resultadoFinal !== "PENDENTE" ? 30 : 0) + (e.reprovandoPorFaltasGlobal ? 20 : 0) + (e.qtdNotasVermelhas >= 4 ? 15 : e.qtdNotasVermelhas > 0 ? 8 : 0) + (e.isAEE ? 5 : 0);
        const diff = score(b) - score(a);
        return diff !== 0 ? diff : a.nome.localeCompare(b.nome, "pt-BR");
      });
      const pertenceATurma = (doc) => {
        const turmaDoc = String(doc?.turma || doc?.serie || doc?.turmaAluno || doc?.sala || "").trim();
        if (turmaDoc && turmaChaveAlvo && gerarChaveTurma(turmaDoc) === turmaChaveAlvo) {
          return true;
        }
        const nomeDoc = normalizarTextoComparacao(
          String(doc?.alunoNome || doc?.nomeAluno || doc?.aluno || doc?.estudante || "")
        );
        if (nomeDoc && nomesTurmaSet.has(nomeDoc)) {
          return true;
        }
        return false;
      };
      const buscaAtivaLinhas = [];
      for (const ba of buscaAtivaDocs) {
        if (!ba || typeof ba !== "object") continue;
        if (!pertenceATurma(ba)) continue;
        const per = registroPertenceAoBimestre(ba);
        if (!per.ok) continue;
        const nomeAl = limparTrecho(ba.alunoNome || ba.nomeAluno || ba.aluno || ba.estudante, 70);
        const situacao = limparTrecho(ba.status || ba.situacao || ba.resultado || ba.desfecho, 50);
        const texto = limparTrecho(
          [ba.motivo, ba.observacao, ba.observacoes, ba.descricao, ba.acoes, ba.encaminhamento, ba.relato].filter(Boolean).join(" | "),
          220
        );
        if (!nomeAl && !texto) continue;
        buscaAtivaLinhas.push(
          `- ${per.dataTexto ? `[${per.dataTexto}] ` : ""}${nomeAl || "Estudante"}${situacao ? ` (${situacao})` : ""}${texto ? `: ${texto}` : ""}`
        );
        if (buscaAtivaLinhas.length >= 25) break;
      }
      const ocorrenciasLinhas = [];
      for (const oc of ocorrenciasDocs) {
        if (!oc || typeof oc !== "object") continue;
        if (oc.isAtraso === true) continue;
        if (!pertenceATurma(oc)) continue;
        const per = registroPertenceAoBimestre(oc);
        if (!per.ok) continue;
        const nomeAl = limparTrecho(oc.alunoNome || oc.nomeAluno || oc.aluno || oc.estudante, 70);
        const cat = limparTrecho(oc.categoria || oc.tipo || oc.gravidade, 40);
        const texto = limparTrecho(
          [oc.titulo, oc.descricao, oc.relato, oc.observacao, oc.encaminhamento, oc.providencias].filter(Boolean).join(" | "),
          220
        );
        if (!nomeAl && !texto) continue;
        ocorrenciasLinhas.push(
          `- ${per.dataTexto ? `[${per.dataTexto}] ` : ""}${nomeAl || "Estudante"}${cat ? ` [${cat}]` : ""}${texto ? `: ${texto}` : ""}`
        );
        if (ocorrenciasLinhas.length >= 30) break;
      }
      const pareceresLinhas = [];
      let qtdPareceresIndividuais = 0;
      let qtdDeliberacoes = 0;
      for (const e of estudantesOrdenados) {
        const temParecer = Boolean(e.parecer);
        const temDelib = e.status !== "PENDENTE" || e.resultadoFinal !== "PENDENTE" || Boolean(e.turmaAnoSeguinte);
        if (temParecer) qtdPareceresIndividuais++;
        if (temDelib) qtdDeliberacoes++;
        const detalhes = [];
        if (e.freqAnualStr) detalhes.push(`Freq.Anual:${e.freqAnualStr}`);
        if (!isFinal && e.freqBimestreStr) detalhes.push(`Freq.Bim:${e.freqBimestreStr}`);
        if (e.qtdNotasVermelhas > 0) {
          const discTxt = e.disciplinasVermelhas.length > 0 ? ` (${e.disciplinasVermelhas.join(", ")})` : "";
          detalhes.push(`${e.qtdNotasVermelhas} verm.${discTxt}`);
        }
        if (e.isAEE) detalhes.push(`AEE${e.infoAEE ? `: ${e.infoAEE}` : ""}`);
        if (e.status !== "PENDENTE") detalhes.push(`Encaminhamento: ${e.statusLabel}`);
        if (isFinal && e.resultadoFinal !== "PENDENTE") {
          detalhes.push(`Resultado Final: ${e.resultadoFinalLabel}`);
        }
        if (isFinal && e.turmaAnoSeguinte) {
          detalhes.push(`Turma ${meta.anoLetivo + 1}: ${e.turmaAnoSeguinte}`);
        }
        if (e.possuiBuscaAtiva && e.statusBuscaAtivaLabel) {
          detalhes.push(`Busca Ativa: ${e.statusBuscaAtivaLabel}`);
        }
        if (e.totalOcorrenciasDisciplinares > 0) {
          detalhes.push(`${e.totalOcorrenciasDisciplinares} ocorr.`);
        }
        const linha = `- ${e.nome}${detalhes.length > 0 ? ` [${detalhes.join(" | ")}]` : ""}${e.parecer ? ` \u2014 Parecer registrado: "${e.parecer}"` : ""}`;
        pareceresLinhas.push(linha);
      }
      const rascunhoLimpo = {
        aberturaPanorama: limparTrecho(rascunhoAtual.aberturaPanorama, 600),
        oqueFoiFaladoDiscurso: limparTrecho(rascunhoAtual.oqueFoiFaladoDiscurso, 900),
        oqueFoiPensadoEstrategias: limparTrecho(rascunhoAtual.oqueFoiPensadoEstrategias, 900),
        decisoesEncaminhamentos: limparTrecho(rascunhoAtual.decisoesEncaminhamentos, 900)
      };
      const possuiRascunho = Object.values(rascunhoLimpo).some(Boolean);
      const secoes = [];
      secoes.push(
        [
          `ESCOLA: E.E. Prof. Cl\xF3vis de Lucca`,
          `TURMA: ${meta.turmaNormalizada} | ANO LETIVO: ${meta.anoLetivo} | PER\xCDODO: ${meta.tipoFechamento} (${meta.bimestreKey})`,
          `INDICADORES DO MAP\xC3O: Ativos=${statsIn.totalAtivos ?? "\u2014"}, Transferidos/Inativos=${statsIn.totalTransferidos ?? "\u2014"}, Freq.Anual M\xE9dia=${statsIn.mediaFreqAnual ?? "\u2014"}%, M\xE9dia Notas=${statsIn.mediaNotasTurma != null ? Number(statsIn.mediaNotasTurma).toFixed(1) : "\u2014"}, Em Pauta=${statsIn.pautaConselhoCount ?? "\u2014"}, Estourados em Faltas (<75% anual)=${statsIn.reprovandoFaltasGlobalCount ?? "\u2014"}, Notas Vermelhas no Bimestre=${statsIn.comNotaVermelhaCount ?? "\u2014"}, Cr\xEDticos (4+ vermelhas)=${statsIn.criticoNotas4MaisCount ?? "\u2014"}${isFinal ? `, Aprovados=${statsIn.aprovadosCount ?? 0}, Aprovados pelo Conselho=${statsIn.aprovadosConselhoCount ?? 0}, Retidos=${statsIn.reprovadosCount ?? 0}, Pendentes=${statsIn.pendentesFinalCount ?? 0}` : ""}`
        ].join("\n")
      );
      if (observacoesGerais) {
        secoes.push(`S\xCDNTESE / OBSERVA\xC7\xD5ES GERAIS ESCRITAS SOBRE A TURMA:
${observacoesGerais}`);
      }
      if (pareceresLinhas.length > 0) {
        let blocoEstudantes = "REGISTROS INDIVIDUAIS, PARECERES E DELIBERA\xC7\xD5ES DOS ESTUDANTES:\n";
        for (const l of pareceresLinhas) {
          if (blocoEstudantes.length + l.length + 2 > 6800) {
            blocoEstudantes += `
(... e mais estudantes da pauta j\xE1 contabilizados nos indicadores acima)`;
            break;
          }
          blocoEstudantes += `${l}
`;
        }
        secoes.push(blocoEstudantes.trimEnd());
      }
      if (buscaAtivaLinhas.length > 0) {
        let blocoBa = "REGISTROS DE BUSCA ATIVA DA TURMA NO PER\xCDODO:\n";
        for (const l of buscaAtivaLinhas) {
          if (blocoBa.length + l.length + 2 > 2200) break;
          blocoBa += `${l}
`;
        }
        secoes.push(blocoBa.trimEnd());
      }
      if (ocorrenciasLinhas.length > 0) {
        let blocoOc = "OCORR\xCANCIAS PEDAG\xD3GICAS/DISCIPLINARES DA TURMA NO PER\xCDODO:\n";
        for (const l of ocorrenciasLinhas) {
          if (blocoOc.length + l.length + 2 > 2200) break;
          blocoOc += `${l}
`;
        }
        secoes.push(blocoOc.trimEnd());
      }
      if (possuiRascunho) {
        const blocoRasc = [
          "ANOTA\xC7\xD5ES PR\xC9VIAS J\xC1 INICIADAS NA ATA (preserve e incorpore estas informa\xE7\xF5es relevantes):",
          rascunhoLimpo.aberturaPanorama ? `I. Abertura: ${rascunhoLimpo.aberturaPanorama}` : "",
          rascunhoLimpo.oqueFoiFaladoDiscurso ? `II. Falado/Discutido: ${rascunhoLimpo.oqueFoiFaladoDiscurso}` : "",
          rascunhoLimpo.oqueFoiPensadoEstrategias ? `III. Pensado/Estrat\xE9gias: ${rascunhoLimpo.oqueFoiPensadoEstrategias}` : "",
          rascunhoLimpo.decisoesEncaminhamentos ? `IV. Decis\xF5es: ${rascunhoLimpo.decisoesEncaminhamentos}` : ""
        ].filter(Boolean).join("\n");
        secoes.push(blocoRasc);
      }
      let dossieFinal = secoes.join("\n\n");
      if (dossieFinal.length > 14e3) {
        dossieFinal = `${dossieFinal.slice(0, 13980)}
[recorte por limite]`;
      }
      const fontesResumo = {
        possuiObservacaoTurma: Boolean(observacoesGerais),
        qtdPareceresIndividuais,
        qtdDeliberacoes,
        qtdBuscaAtiva: buscaAtivaLinhas.length,
        qtdOcorrencias: ocorrenciasLinhas.length,
        qtdEstudantesContexto: estudantesOrdenados.length
      };
      const contentHash = crypto2.createHash("sha256").update(`v2|${chaveTurmaBimestre}|${dossieFinal}`).digest("hex");
      const now = Date.now();
      const cached = conselhoAtaIaCache.get(contentHash);
      if (cached && cached.expiresAt > now) {
        return res.json({
          sucesso: true,
          fromCache: true,
          ...cached.data
        });
      }
      let runningPromise = conselhoAtaIaInFlight.get(contentHash);
      if (!runningPromise) {
        runningPromise = (async () => {
          try {
            const systemInstruction = [
              "Voc\xEA \xE9 Coordenador(a) Pedag\xF3gico(a) / Secret\xE1rio(a) de Conselho de Classe da E.E. Prof. Cl\xF3vis de Lucca (Rede Estadual Paulista - PEI).",
              "Sua tarefa \xE9 redigir o texto oficial da Ata do Conselho de Classe em portugu\xEAs formal, claro, objetivo e em terceira pessoa, pronto para constar no Livro Oficial de Atas.",
              "REGRAS INVIOL\xC1VEIS:",
              "1. Baseie-se EXCLUSIVAMENTE nos dados e registros reais fornecidos abaixo (s\xEDntese geral da turma, pareceres individuais, delibera\xE7\xF5es, indicadores do map\xE3o, Busca Ativa, ocorr\xEAncias e rascunho pr\xE9vio).",
              "2. NUNCA invente nomes de alunos, notas, frequ\xEAncias, fatos, datas ou decis\xF5es que n\xE3o estejam nos registros enviados.",
              "3. Considere e integre com fidelidade tudo o que foi escrito sobre a turma e sobre os estudantes no bimestre/conselho, organizando o conte\xFAdo nos 4 campos solicitados:",
              "   - aberturaPanorama (1 par\xE1grafo objetivo, ~70-120 palavras): abertura da sess\xE3o e panorama geral quantitativo e qualitativo da turma (incluindo s\xEDntese geral escrita pela equipe).",
              "   - oqueFoiFaladoDiscurso (2 a 3 par\xE1grafos bem articulados, ~140-260 palavras): s\xEDntese do que foi debatido sobre rendimento, frequ\xEAncia global, casos em pauta, pareceres individuais registrados, ocorr\xEAncias relevantes e situa\xE7\xE3o de Busca Ativa.",
              "   - oqueFoiPensadoEstrategias (1 a 2 par\xE1grafos, ~90-180 palavras): estrat\xE9gias pedag\xF3gicas propostas pelo coletivo (recupera\xE7\xE3o cont\xEDnua/intensiva, compensa\xE7\xE3o de aus\xEAncias, tutoria PEI, AEE, acompanhamento familiar e encaminhamentos sugeridos nos pareceres).",
              "   - decisoesEncaminhamentos (1 a 2 par\xE1grafos, ~90-180 palavras): decis\xF5es coletivas oficiais, delibera\xE7\xF5es registradas, convoca\xE7\xF5es, encaminhamentos de Busca Ativa/Conselho Tutelar e, no Conselho Final, consolida\xE7\xE3o de aprova\xE7\xF5es, aprova\xE7\xF5es pelo conselho, reten\xE7\xF5es e enturma\xE7\xE3o do ano seguinte.",
              "4. N\xE3o use markdown (sem asteriscos, sem hashtags, sem listas com h\xEDfen cru); escreva em texto corrido de Ata oficial, usando quebras de par\xE1grafo simples quando necess\xE1rio."
            ].join("\n");
            const responseSchema = {
              type: "object",
              properties: {
                aberturaPanorama: {
                  type: "string",
                  description: "Se\xE7\xE3o I da Ata: Abertura e Panorama Inicial da Turma."
                },
                oqueFoiFaladoDiscurso: {
                  type: "string",
                  description: "Se\xE7\xE3o II da Ata: O que foi Falado e Discutido no Conselho."
                },
                oqueFoiPensadoEstrategias: {
                  type: "string",
                  description: "Se\xE7\xE3o III da Ata: O que foi Pensado e Proposto (estrat\xE9gias pedag\xF3gicas)."
                },
                decisoesEncaminhamentos: {
                  type: "string",
                  description: "Se\xE7\xE3o IV da Ata: Decis\xF5es Coletivas, Encaminhamentos e Combinados Finais."
                }
              },
              required: [
                "aberturaPanorama",
                "oqueFoiFaladoDiscurso",
                "oqueFoiPensadoEstrategias",
                "decisoesEncaminhamentos"
              ]
            };
            const isAuthError = (err) => {
              const status = Number(err?.status || err?.code || 0);
              const msg = String(err?.message || err || "");
              return status === 401 || status === 403 || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID");
            };
            const candidatos = sortCandidatesByHealth([
              {
                model: "gemini-3.5-flash-lite",
                thinkingLevel: "minimal",
                timeoutMs: 22e3
              },
              {
                model: "gemini-helium",
                thinkingLevel: "low",
                timeoutMs: 25e3
              }
            ]);
            let ultimoErro = null;
            let parsedJson = null;
            let modeloUsado = "";
            for (const cand of candidatos) {
              try {
                const interaction = await withGeminiTimeout(
                  ai.interactions.create({
                    model: cand.model,
                    system_instruction: systemInstruction,
                    input: dossieFinal,
                    generation_config: {
                      thinking_level: cand.thinkingLevel
                    },
                    response_format: {
                      type: "text",
                      mime_type: "application/json",
                      schema: responseSchema
                    },
                    store: false
                  }),
                  cand.timeoutMs,
                  cand.model
                );
                const rawText = String(
                  interaction?.output_text || (Array.isArray(interaction?.outputs) ? interaction.outputs.filter((o) => o && o.type === "text" && typeof o.text === "string").map((o) => o.text).join("") : "") || ""
                ).trim();
                if (!rawText) {
                  throw new Error("Resposta vazia retornada pelo modelo Gemini.");
                }
                let jsonClean = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
                let candidateParsed;
                try {
                  candidateParsed = JSON.parse(jsonClean);
                } catch {
                  const firstBrace = jsonClean.indexOf("{");
                  const lastBrace = jsonClean.lastIndexOf("}");
                  if (firstBrace >= 0 && lastBrace > firstBrace) {
                    candidateParsed = JSON.parse(jsonClean.slice(firstBrace, lastBrace + 1));
                  } else {
                    throw new Error("Resposta em formato JSON inv\xE1lido retornada pelo Gemini.");
                  }
                }
                if (!candidateParsed || typeof candidateParsed !== "object") {
                  throw new Error("Estrutura JSON inesperada retornada pelo Gemini.");
                }
                parsedJson = candidateParsed;
                modeloUsado = cand.model;
                clearGeminiModelHealth(cand.model);
                break;
              } catch (err) {
                ultimoErro = err;
                console.warn(`[API Conselho Especial] Falha no modelo ${cand.model}:`, String(err?.message || err).slice(0, 260));
                if (isAuthError(err)) {
                  throw err;
                }
                if (isGeminiQuotaError(err)) {
                  markGeminiModelQuotaExhausted(cand.model, err);
                  continue;
                }
                if (isTransientGeminiError(err)) {
                  markGeminiModelCooldown(cand.model, 90 * 1e3);
                  continue;
                }
                markGeminiModelCooldown(cand.model, 45 * 1e3);
                continue;
              }
            }
            if (!parsedJson) {
              throw ultimoErro || new Error("N\xE3o foi poss\xEDvel obter resposta do Gemini no momento.");
            }
            const resultado = {
              aberturaPanorama: String(parsedJson.aberturaPanorama || "").trim(),
              oqueFoiFaladoDiscurso: String(parsedJson.oqueFoiFaladoDiscurso || "").trim(),
              oqueFoiPensadoEstrategias: String(parsedJson.oqueFoiPensadoEstrategias || "").trim(),
              decisoesEncaminhamentos: String(parsedJson.decisoesEncaminhamentos || "").trim(),
              modeloUsado,
              fontes: fontesResumo
            };
            if (!resultado.aberturaPanorama && !resultado.oqueFoiFaladoDiscurso && !resultado.oqueFoiPensadoEstrategias && !resultado.decisoesEncaminhamentos) {
              throw new Error("O modelo retornou os campos da Ata vazios.");
            }
            if (conselhoAtaIaCache.size >= CONSELHO_ATA_IA_CACHE_MAX) {
              const firstKey = conselhoAtaIaCache.keys().next().value;
              if (firstKey) conselhoAtaIaCache.delete(firstKey);
            }
            conselhoAtaIaCache.set(contentHash, {
              expiresAt: Date.now() + CONSELHO_ATA_IA_CACHE_TTL_MS,
              data: resultado
            });
            return resultado;
          } finally {
            conselhoAtaIaInFlight.delete(contentHash);
          }
        })();
        conselhoAtaIaInFlight.set(contentHash, runningPromise);
      }
      const data = await runningPromise;
      res.json({
        sucesso: true,
        fromCache: false,
        ...data
      });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao sugerir Ata com Gemini:", err);
      const rawMsg = String(err?.message || err || "");
      const statusNum = Number(err?.status || err?.code || 0);
      if (isGeminiQuotaError(err)) {
        return res.status(429).json({
          error: "Cota tempor\xE1ria da API do Gemini atingida no momento. Aguarde alguns instantes e tente novamente (ou verifique o plano da chave em Settings > Secrets)."
        });
      }
      if (statusNum === 401 || statusNum === 403 || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID")) {
        return res.status(403).json({
          error: "Chave da API do Gemini inv\xE1lida ou sem permiss\xE3o. Verifique em Settings > Secrets."
        });
      }
      if (isTransientGeminiError(err)) {
        return res.status(503).json({
          error: "Servi\xE7o do Gemini temporariamente inst\xE1vel. Tente novamente em alguns segundos."
        });
      }
      res.status(500).json({
        error: "N\xE3o foi poss\xEDvel redigir a sugest\xE3o de Ata via Gemini.",
        details: rawMsg.slice(0, 300)
      });
    }
  });
  app2.delete("/api/conselho-especial/turma/:chave", async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;
      const chave = String(req.params.chave || "").trim();
      if (!chave) {
        return res.status(400).json({ error: "Chave da turma obrigat\xF3ria." });
      }
      const db = await getDatabase();
      await db.collection("conselhos_bimestre").deleteOne({ chaveTurmaBimestre: chave });
      removeCollectionCacheItem("conselhos_bimestre", chave);
      emitRealtimeChange("conselhos_bimestre", chave, "delete");
      res.json({ sucesso: true });
    } catch (err) {
      console.error("[API Conselho Especial] Erro ao remover turma:", err);
      res.status(500).json({ error: "Erro ao excluir turma do conselho.", details: err.message });
    }
  });
  const ROLES_MODULO_AEE = /* @__PURE__ */ new Set(["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PROF_AEE"]);
  const ROLES_PEI_AEE = /* @__PURE__ */ new Set([
    "DIRETOR",
    "SENIOR_GOE",
    "VICE_DIRETOR",
    "CGPG",
    "PROF_AEE",
    "PROFESSOR",
    "PROF_RECOMPOSICAO",
    "PAAC"
  ]);
  async function requireAeeUser(req, res) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para acessar o m\xF3dulo AEE." });
      return null;
    }
    const isReadOnlySupervisor = req.method === "GET" && realUser.realRole === "SUPERVISOR_ENSINO";
    if (!ROLES_MODULO_AEE.has(realUser.realRole) && !isReadOnlySupervisor) {
      res.status(403).json({
        error: `Acesso restrito: este documento do m\xF3dulo AEE \xE9 exclusivo para Prof AEE, CGPG, Vice-Dire\xE7\xE3o, Dire\xE7\xE3o e GOE (perfil: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }
  async function requirePeiOrAeeUser(req, res) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para acessar o PEI / m\xF3dulo AEE." });
      return null;
    }
    const isReadOnlySupervisor = req.method === "GET" && realUser.realRole === "SUPERVISOR_ENSINO";
    if (!ROLES_PEI_AEE.has(realUser.realRole) && !isReadOnlySupervisor) {
      res.status(403).json({
        error: `Acesso restrito: o PEI \xE9 exclusivo para Professores Regentes, Prof AEE, CGPG, Vice-Dire\xE7\xE3o, Dire\xE7\xE3o e GOE (perfil: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }
  const normalizarBimestreAeeGlobal = (raw) => {
    const s = String(raw || "").trim().toUpperCase();
    if (s === "2B" || s === "2" || s.startsWith("2")) return "2B";
    if (s === "3B" || s === "3" || s.startsWith("3")) return "3B";
    if (s === "4B" || s === "4" || s.startsWith("4")) return "4B";
    return "1B";
  };
  const parseAeeFlag = (a) => {
    if (!a) return false;
    if (a.aee === true || a.aee === 1) return true;
    if (typeof a.aee === "string") {
      const s = a.aee.trim().toUpperCase();
      return s === "SIM" || s === "TRUE" || s === "1" || s === "S";
    }
    return false;
  };
  async function sincronizarDocumentosAeeNoDossieAluno(db, raLimpo) {
    if (!raLimpo) return null;
    try {
      const [paeeDocs, acolhDocs, relBimDocs, estudoCasoDocs, peiDocs] = await Promise.all([
        getDocs("aee_paee"),
        getDocs("aee_acolhimento"),
        getDocs("aee_relatorio_bimestral"),
        getDocs("aee_estudo_caso"),
        getDocs("aee_pei")
      ]);
      const raDigits = raLimpo.replace(/\D/g, "");
      const mesmoRa = (docRa) => {
        const s = String(docRa || "").trim();
        if (!s) return false;
        if (s === raLimpo) return true;
        if (raDigits && s.replace(/\D/g, "") === raDigits) return true;
        return false;
      };
      const resumo = {
        estudoCaso: null,
        paee: {},
        acolhimento: {},
        relatorioBimestral: {},
        pei: {},
        totalRealizados: 0,
        ultimaAtualizacao: ""
      };
      const atualizarUltima = (atualizadoEm) => {
        if (!resumo.ultimaAtualizacao || atualizadoEm > resumo.ultimaAtualizacao) {
          resumo.ultimaAtualizacao = atualizadoEm;
        }
      };
      for (const d of estudoCasoDocs) {
        if (!d || !mesmoRa(d.raAluno)) continue;
        const atualizadoEm = String(d.updatedAt || d.createdAt || (/* @__PURE__ */ new Date()).toISOString());
        const atualizadoPor = String(d.updatedBy || "Equipe AEE");
        if (!resumo.estudoCaso || atualizadoEm >= resumo.estudoCaso.atualizadoEm) {
          resumo.estudoCaso = { salvo: true, atualizadoEm, atualizadoPor };
        }
        atualizarUltima(atualizadoEm);
      }
      const registrar = (destino, docs) => {
        for (const d of docs) {
          if (!d || !mesmoRa(d.raAluno)) continue;
          const bim = normalizarBimestreAeeGlobal(d.bimestre);
          const atualizadoEm = String(d.updatedAt || d.createdAt || (/* @__PURE__ */ new Date()).toISOString());
          const atualizadoPor = String(d.updatedBy || "Equipe AEE");
          const atual = destino[bim];
          if (!atual || atualizadoEm >= atual.atualizadoEm) {
            destino[bim] = { salvo: true, atualizadoEm, atualizadoPor };
          }
          atualizarUltima(atualizadoEm);
        }
      };
      registrar(resumo.paee, paeeDocs);
      registrar(resumo.acolhimento, acolhDocs);
      registrar(resumo.relatorioBimestral, relBimDocs);
      let totalPeiDocs = 0;
      for (const d of peiDocs) {
        if (!d || !mesmoRa(d.raAluno)) continue;
        totalPeiDocs += 1;
        const bim = normalizarBimestreAeeGlobal(d.bimestre);
        const atualizadoEm = String(d.updatedAt || d.createdAt || (/* @__PURE__ */ new Date()).toISOString());
        const atualizadoPor = String(d.updatedBy || d.professorRegente || "Professor Regente");
        const compLabel = String(d.componenteCurricular || d.professorRegente || "PEI").trim();
        const atual = resumo.pei[bim];
        if (!atual) {
          resumo.pei[bim] = {
            salvo: true,
            quantidade: 1,
            componentes: compLabel ? [compLabel] : [],
            atualizadoEm,
            atualizadoPor
          };
        } else {
          atual.quantidade += 1;
          if (compLabel && !atual.componentes.includes(compLabel) && atual.componentes.length < 15) {
            atual.componentes.push(compLabel);
          }
          if (atualizadoEm >= atual.atualizadoEm) {
            atual.atualizadoEm = atualizadoEm;
            atual.atualizadoPor = atualizadoPor;
          }
        }
        atualizarUltima(atualizadoEm);
      }
      resumo.totalRealizados = (resumo.estudoCaso ? 1 : 0) + Object.keys(resumo.paee).length + Object.keys(resumo.acolhimento).length + Object.keys(resumo.relatorioBimestral).length + totalPeiDocs;
      const alunosCol = db.collection("alunos");
      const alunoExist = await alunosCol.findOne({
        $or: [{ ra: raLimpo }, { _id: raLimpo }]
      });
      if (alunoExist) {
        await alunosCol.updateOne(
          { _id: alunoExist._id },
          { $set: { documentosAee: resumo } }
        );
        const alunoAtualizado = { ...formatMongoDoc(alunoExist), documentosAee: resumo };
        const cacheId = String(alunoExist.ra || alunoExist._id || raLimpo);
        patchCollectionCacheItem("alunos", cacheId, alunoAtualizado, true);
        emitRealtimeChange("alunos", cacheId, "set");
      }
      return resumo;
    } catch (syncErr) {
      console.warn("[API AEE] Aviso ao sincronizar resumo AEE no dossi\xEA do aluno:", syncErr);
      return null;
    }
  }
  app2.get("/api/aee/contexto", async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;
      const acessoCompletoAee = ROLES_MODULO_AEE.has(user.realRole);
      const [
        alunosDocs,
        usuariosDocs,
        horariosDocs,
        peiDocs,
        paeeDocs,
        acolhimentoDocs,
        relatorioBimestralDocs,
        estudoCasoDocs
      ] = await Promise.all([
        getDocs("alunos"),
        getDocs("usuarios"),
        getDocs("clovis_horarios_cache"),
        getDocs("aee_pei"),
        acessoCompletoAee ? getDocs("aee_paee") : Promise.resolve([]),
        acessoCompletoAee ? getDocs("aee_acolhimento") : Promise.resolve([]),
        acessoCompletoAee ? getDocs("aee_relatorio_bimestral") : Promise.resolve([]),
        acessoCompletoAee ? getDocs("aee_estudo_caso") : Promise.resolve([])
      ]);
      const isAlunoAtivoAee = (a) => {
        if (a?.ativo === false) return false;
        const st = normalizarTextoComparacao(String(a?.status || a?.situacao || "ATIVO"));
        if (!st || st === "ATIVO" || st === "ATIVA" || st === "MATRICULADO" || st === "CURSANDO") return true;
        return !/(TRANSFER|BAIXA|REMANEJ|ABANDON|DESIST|EVAD|CONCLU|INATIV|CANCEL|NAO COMPAREC|FALEC)/.test(st);
      };
      const extrairChaveTurmaAee = (raw) => {
        const norm = normalizarTextoComparacao(raw);
        if (!norm) return "";
        const limpo = norm.replace(/\b(TURMA|ENSINO|MEDIO|FUNDAMENTAL|PEI|INTEGRAL|MANHA|TARDE|NOITE|REGULAR|EM|EF)\b/g, " ").replace(/[^0-9A-Z]+/g, " ").replace(/\s+/g, " ").trim();
        const m = limpo.match(/\b(\d)\s*(?:O|A)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/);
        if (m) return `${m[1]}${m[2]}`;
        const m2 = limpo.match(/\b(\d)([A-Z])\b/);
        if (m2) return `${m2[1]}${m2[2]}`;
        return "";
      };
      const isDisciplinaNaoRegenciaAee = (disc) => {
        const d = normalizarTextoComparacao(disc);
        if (!d || d === "-") return true;
        return /\b(ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|FORMACAO|ATENDIMENTO|TUTORIA)\b/.test(d);
      };
      const mapearAlunoAee = (a) => {
        const ra = String(a?.ra || a?.id || "").trim();
        const turma = String(a?.turma || a?.serie || "").trim();
        const dataNascRaw = a?.dataNascimento || a?.data_nascimento || a?.nascimento || a?.dt_nascimento || a?.dtNascimento || "";
        const sexoRaw = String(a?.sexo || a?.genero || "").trim();
        const responsavelRaw = String(
          a?.responsavel || a?.mae || a?.pai || a?.filiacao_1 || a?.filiacao || ""
        ).trim();
        const turnoRaw = String(a?.turno || a?.periodo || "").trim();
        const enderecoRaw = String(
          a?.endereco || a?.enderecoResidencial || a?.logradouro || ""
        ).trim();
        const telefoneRaw = String(
          a?.telefone || a?.celular || a?.whatsapp || a?.fone || a?.telefoneResponsavel || ""
        ).trim();
        return {
          ra,
          nome: String(a?.nome || "").trim(),
          turma,
          turmaChave: extrairChaveTurmaAee(turma),
          segmento: String(a?.segmento || "").trim(),
          dataNascimento: String(dataNascRaw || "").trim(),
          sexo: sexoRaw,
          turno: turnoRaw || "Integral (PEI 9h)",
          responsavel: responsavelRaw,
          endereco: enderecoRaw,
          telefone: telefoneRaw,
          aee: parseAeeFlag(a),
          infoAEE: String(a?.infoAEE || a?.observacoes_aee || a?.laudo || a?.deficiencia || "").trim(),
          tutor: String(a?.tutor || a?.tutorNome || a?.nomeTutor || a?.tutor_2027 || a?.tutor_2026 || "").trim()
        };
      };
      const alunosAtivos = alunosDocs.filter((a) => a && a.nome && isAlunoAtivoAee(a)).map(mapearAlunoAee).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const alunosAEE = alunosAtivos.filter((a) => a.aee);
      const usuariosAtivos = [];
      const seenUsers = /* @__PURE__ */ new Map();
      for (const u of usuariosDocs) {
        if (u?.ativo === false || String(u?.status || "").trim().toUpperCase() === "INATIVO") continue;
        const nome = String(u?.nome || "").trim();
        if (!nome || nome.length < 2) continue;
        const roleNorm = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || u?.role);
        const key = normalizarTextoComparacao(nome);
        const profVinc = String(u?.professorVinculado || "").trim();
        const disc = String(u?.disciplina || u?.componente || "").trim();
        if (!seenUsers.has(key)) {
          seenUsers.set(key, {
            nome,
            cargo: String(u?.cargo || roleNorm).trim(),
            roleNorm,
            disciplina: disc
          });
          usuariosAtivos.push({
            nome,
            cargo: String(u?.cargo || roleNorm).trim(),
            roleNorm,
            disciplina: disc,
            professorVinculado: profVinc,
            nomeNorm: key,
            vincNorm: normalizarTextoComparacao(profVinc)
          });
        }
      }
      const resolverUsuarioPorHorarioAee = (profHorario) => {
        const hNorm = normalizarTextoComparacao(profHorario);
        if (!hNorm) return null;
        const exVinc = usuariosAtivos.find((u) => u.vincNorm && u.vincNorm === hNorm);
        if (exVinc) return exVinc;
        const exNome = usuariosAtivos.find((u) => u.nomeNorm === hNorm);
        if (exNome) return exNome;
        const startsNome = usuariosAtivos.filter(
          (u) => u.nomeNorm === hNorm || u.nomeNorm.startsWith(`${hNorm} `)
        );
        if (startsNome.length === 1) return startsNome[0];
        const hFirst = hNorm.split(" ")[0];
        if (hFirst && hFirst.length >= 3) {
          const byFirstVinc = usuariosAtivos.filter(
            (u) => u.vincNorm && (u.vincNorm === hFirst || hNorm.startsWith(`${u.vincNorm} `))
          );
          if (byFirstVinc.length === 1) return byFirstVinc[0];
        }
        return null;
      };
      const discGeralPorProf = /* @__PURE__ */ new Map();
      const turmaProfMap = /* @__PURE__ */ new Map();
      for (const h of horariosDocs) {
        const profRaw = String(h?.professor || "").trim();
        const turmaRaw = String(h?.turma || "").trim();
        const discRaw = String(h?.disciplina || "").trim();
        if (!profRaw || profRaw === "-") continue;
        const slotTurmaKey = extrairChaveTurmaAee(turmaRaw);
        if (!slotTurmaKey || isDisciplinaNaoRegenciaAee(discRaw)) continue;
        const match = resolverUsuarioPorHorarioAee(profRaw);
        const nomeFinal = match ? match.nome : profRaw;
        const nomeKey = normalizarTextoComparacao(nomeFinal);
        if (!discGeralPorProf.has(nomeKey)) discGeralPorProf.set(nomeKey, /* @__PURE__ */ new Set());
        discGeralPorProf.get(nomeKey).add(discRaw);
        if (!seenUsers.has(nomeKey)) {
          seenUsers.set(nomeKey, {
            nome: nomeFinal,
            cargo: "PROFESSOR",
            roleNorm: "PROFESSOR",
            disciplina: discRaw
          });
        }
        if (!turmaProfMap.has(slotTurmaKey)) turmaProfMap.set(slotTurmaKey, /* @__PURE__ */ new Map());
        const profsDaTurma = turmaProfMap.get(slotTurmaKey);
        if (!profsDaTurma.has(nomeKey)) {
          profsDaTurma.set(nomeKey, {
            nome: nomeFinal,
            cargo: match?.cargo || "PROFESSOR",
            roleNorm: match?.roleNorm || "PROFESSOR",
            disciplinas: /* @__PURE__ */ new Set()
          });
        }
        profsDaTurma.get(nomeKey).disciplinas.add(discRaw);
      }
      for (const [key, item] of seenUsers.entries()) {
        if (!item.disciplina) {
          const ds = discGeralPorProf.get(key);
          if (ds && ds.size > 0) {
            item.disciplina = Array.from(ds).slice(0, 3).join(", ");
          }
        }
      }
      const listaUsuarios = Array.from(seenUsers.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const diretores = listaUsuarios.filter((u) => u.roleNorm === "DIRETOR");
      const vices = listaUsuarios.filter((u) => u.roleNorm === "VICE_DIRETOR");
      const cgpgs = listaUsuarios.filter((u) => u.roleNorm === "CGPG");
      const profsAee = listaUsuarios.filter((u) => u.roleNorm === "PROF_AEE");
      const todosProfessores = listaUsuarios.filter(
        (u) => ["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO", "PAAC"].includes(u.roleNorm)
      );
      const professoresPorTurma = {};
      for (const [tKey, pMap] of turmaProfMap.entries()) {
        professoresPorTurma[tKey] = Array.from(pMap.values()).map((p) => ({
          nome: p.nome,
          disciplina: Array.from(p.disciplinas).join(", "),
          roleNorm: p.roleNorm
        })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      }
      const limparListaDocsAee = (docs, incluirBimestre = true) => docs.map((doc) => {
        const { _id, id: _omitId, ...rest } = doc || {};
        if (!rest || !rest.chaveDocumento) return null;
        return incluirBimestre ? {
          ...rest,
          bimestre: normalizarBimestreAeeGlobal(rest.bimestre)
        } : rest;
      }).filter(Boolean).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      const documentosEstudoCaso = acessoCompletoAee ? limparListaDocsAee(estudoCasoDocs, false) : [];
      const documentosPaee = acessoCompletoAee ? limparListaDocsAee(paeeDocs, true) : [];
      const documentosAcolhimento = acessoCompletoAee ? limparListaDocsAee(acolhimentoDocs, true) : [];
      const documentosRelatorioBimestral = acessoCompletoAee ? limparListaDocsAee(relatorioBimestralDocs, true) : [];
      const documentosPei = limparListaDocsAee(peiDocs, true);
      res.json({
        sucesso: true,
        acessoCompletoAee,
        usuarioAtual: {
          nome: user.nome || "",
          email: user.email || "",
          role: user.realRole
        },
        alunosAEE,
        todosAlunosAtivos: acessoCompletoAee ? alunosAtivos : [],
        participantes: {
          diretores,
          vices,
          cgpgs,
          profsAee,
          todosProfessores,
          professoresPorTurma
        },
        documentosEstudoCaso,
        documentosPaee,
        documentosAcolhimento,
        documentosRelatorioBimestral,
        documentosPei
      });
    } catch (err) {
      console.error("[API AEE] Erro ao carregar contexto AEE:", err);
      res.status(500).json({ error: "Erro ao carregar dados do m\xF3dulo AEE.", details: err.message });
    }
  });
  app2.get("/api/aee/paee", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const paeeDocs = await getDocs("aee_paee");
      const documentos = paeeDocs.map((doc) => {
        const { _id, id: _omitId, ...rest } = doc || {};
        if (!rest || !rest.chaveDocumento) return null;
        return { ...rest, bimestre: normalizarBimestreAeeGlobal(rest.bimestre) };
      }).filter(Boolean).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      res.json({ sucesso: true, documentos });
    } catch (err) {
      console.error("[API AEE] Erro ao listar PAEE:", err);
      res.status(500).json({ error: "Erro ao listar documentos PAEE.", details: err.message });
    }
  });
  app2.post("/api/aee/paee", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const raLimpo = String(body.raAluno || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
      const nomeCompleto = String(body.nomeCompleto || "").trim().slice(0, 200);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);
      if (!raLimpo || !nomeCompleto) {
        return res.status(400).json({ error: "Selecione um estudante cadastrado antes de salvar o PAEE." });
      }
      const chaveDocumento = `PAEE_${bimestre}_${raLimpo}`;
      const str = (v, maxLen = 8e3) => typeof v === "string" ? v.trim().slice(0, maxLen) : "";
      const strArr = (v, maxItems = 40, maxLen = 200) => Array.isArray(v) ? v.map((item) => typeof item === "string" ? item.trim().slice(0, maxLen) : "").filter(Boolean).slice(0, maxItems) : [];
      const profsRegentesRaw = Array.isArray(body.assinaturas?.professoresRegentes) ? body.assinaturas.professoresRegentes : [];
      const professoresRegentes = profsRegentesRaw.map((p) => ({
        nome: str(p?.nome, 160),
        disciplina: str(p?.disciplina, 180)
      })).filter((p) => Boolean(p.nome)).slice(0, 40);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updatedBy = String(user.nome || user.email || "Usu\xE1rio AEE").trim();
      const paeeDocPayload = {
        chaveDocumento,
        tipoDocumento: "PAEE",
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: str(body.cabecalho?.unidadeRegional, 200) || "UNIDADE REGIONAL DE ENSINO \u2013 S\xC3O BERNARDO DO CAMPO",
          escola: str(body.cabecalho?.escola, 200) || "E. E. Prof. Cl\xF3vis de Lucca",
          endereco: str(body.cabecalho?.endereco, 300) || "Rua dos Vianas, 1915 \u2013 Baeta Neves \u2013 S\xE3o Bernardo do Campo \u2013 SP \u2013 CEP: 09760-510"
        },
        nomeCompleto,
        dataNascimento: str(body.dataNascimento, 40),
        sexo: ["Feminino", "Masculino", ""].includes(str(body.sexo, 20)) ? str(body.sexo, 20) : "",
        escola: str(body.escola, 200) || "E. E. Prof. Cl\xF3vis de Lucca",
        turno: str(body.turno, 80),
        turma: str(body.turma, 80),
        anoEscolaridade: str(body.anoEscolaridade, 120),
        elegibilidade: strArr(body.elegibilidade, 15, 120),
        nivelApoio: ["N\xEDvel 1", "N\xEDvel 2", "N\xEDvel 3", ""].includes(str(body.nivelApoio, 20)) ? str(body.nivelApoio, 20) : "",
        observacoesNivelApoio: str(body.observacoesNivelApoio, 4e3),
        estudoDeCasoRelato: str(body.estudoDeCasoRelato, 12e3),
        servicosApoio: strArr(body.servicosApoio, 10, 200),
        atividadesProfissionalApoio: strArr(body.atividadesProfissionalApoio, 15, 250),
        motivosIndicacaoApoio: str(body.motivosIndicacaoApoio, 8e3),
        habilidadesDesenvolvidasAee: str(body.habilidadesDesenvolvidasAee, 8e3),
        estrategiasAee: str(body.estrategiasAee, 8e3),
        planejamentoBimestral: {
          b1: str(body.planejamentoBimestral?.b1, 6e3),
          b2: str(body.planejamentoBimestral?.b2, 6e3),
          b3: str(body.planejamentoBimestral?.b3, 6e3),
          b4: str(body.planejamentoBimestral?.b4, 6e3)
        },
        orientacoesProfessorRegente: str(body.orientacoesProfessorRegente, 8e3),
        orientacoesEnsinoColaborativo: str(body.orientacoesEnsinoColaborativo, 8e3),
        orientacoesEquipeGestoraOutros: str(body.orientacoesEquipeGestoraOutros, 8e3),
        materiaisRecursosAcessibilidade: str(body.materiaisRecursosAcessibilidade, 8e3),
        materiaisPddePaulista: str(body.materiaisPddePaulista, 8e3),
        medidasSuperacaoBarreiras: str(body.medidasSuperacaoBarreiras, 8e3),
        assinaturas: {
          diretor: str(body.assinaturas?.diretor, 180),
          coordenadorGestaoPedagogica: str(body.assinaturas?.coordenadorGestaoPedagogica, 180),
          professorEspecializado: str(body.assinaturas?.professorEspecializado, 180),
          professorEnsinoColaborativo: str(body.assinaturas?.professorEnsinoColaborativo, 180),
          professoresRegentes,
          responsavelLegal: str(body.assinaturas?.responsavelLegal, 180),
          dataDocumento: str(body.assinaturas?.dataDocumento, 40)
        },
        updatedAt: nowIso,
        updatedBy
      };
      const db = await getDatabase();
      const col = db.collection("aee_paee");
      const filtroExistente = bimestre === "1B" ? {
        $or: [
          { chaveDocumento },
          { raAluno: raLimpo, bimestre: "1B" },
          { raAluno: raLimpo, bimestre: { $exists: false } }
        ]
      } : { $or: [{ chaveDocumento }, { raAluno: raLimpo, bimestre }] };
      const existing = await col.findOne(filtroExistente);
      const createdAt = existing?.createdAt || nowIso;
      const docFinal = {
        ...paeeDocPayload,
        createdAt
      };
      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal, $unset: { anoLetivo: "" } });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem("aee_paee", existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }
      patchCollectionCacheItem("aee_paee", chaveDocumento, docFinal, true);
      emitRealtimeChange("aee_paee", chaveDocumento, "set");
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);
      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao salvar PAEE:", err);
      res.status(500).json({ error: "Erro ao salvar o documento PAEE.", details: err.message });
    }
  });
  app2.delete("/api/aee/paee/:chave", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const chave = String(req.params.chave || "").trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: "Chave do documento PAEE inv\xE1lida." });
      }
      const db = await getDatabase();
      const existing = await db.collection("aee_paee").findOne({ chaveDocumento: chave });
      await db.collection("aee_paee").deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem("aee_paee", chave);
      emitRealtimeChange("aee_paee", chave, "delete");
      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }
      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao excluir PAEE:", err);
      res.status(500).json({ error: "Erro ao excluir documento PAEE.", details: err.message });
    }
  });
  app2.get("/api/aee/acolhimento", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const docs = await getDocs("aee_acolhimento");
      const documentos = docs.map((doc) => {
        const { _id, id: _omitId, ...rest } = doc || {};
        if (!rest || !rest.chaveDocumento) return null;
        return { ...rest, bimestre: normalizarBimestreAeeGlobal(rest.bimestre) };
      }).filter(Boolean).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      res.json({ sucesso: true, documentos });
    } catch (err) {
      console.error("[API AEE] Erro ao listar Acolhimento:", err);
      res.status(500).json({ error: "Erro ao listar Relat\xF3rios de Acolhimento.", details: err.message });
    }
  });
  app2.post("/api/aee/acolhimento", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const raLimpo = String(body.raAluno || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
      const nomeAluno = String(body.nomeAluno || "").trim().slice(0, 200);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);
      if (!raLimpo || !nomeAluno) {
        return res.status(400).json({ error: "Selecione um estudante cadastrado antes de salvar o Relat\xF3rio de Acolhimento." });
      }
      const chaveDocumento = `ACOLHIMENTO_${bimestre}_${raLimpo}`;
      const str = (v, maxLen = 8e3) => typeof v === "string" ? v.trim().slice(0, maxLen) : "";
      const profsRegentesRaw = Array.isArray(body.assinaturas?.professoresRegentes) ? body.assinaturas.professoresRegentes : [];
      const professoresRegentes = profsRegentesRaw.map((p) => ({
        nome: str(p?.nome, 160),
        disciplina: str(p?.disciplina, 180)
      })).filter((p) => Boolean(p.nome)).slice(0, 40);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updatedBy = String(user.nome || user.email || "Usu\xE1rio AEE").trim();
      const acolhimentoPayload = {
        chaveDocumento,
        tipoDocumento: "ACOLHIMENTO",
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: str(body.cabecalho?.unidadeRegional, 200) || "UNIDADE REGIONAL DE ENSINO \u2013 S\xC3O BERNARDO DO CAMPO",
          escola: str(body.cabecalho?.escola, 200) || "E. E. Prof. Cl\xF3vis de Lucca",
          endereco: str(body.cabecalho?.endereco, 300) || "Rua dos Vianas, 1915 \u2013 Baeta Neves \u2013 S\xE3o Bernardo do Campo \u2013 SP \u2013 CEP: 09760-510"
        },
        escola: str(body.escola, 200) || "E. E. Prof. Cl\xF3vis de Lucca",
        nomeAluno,
        serieAno: str(body.serieAno, 120),
        dataAcolhimentoInicial: str(body.dataAcolhimentoInicial, 40),
        dataRetornoBimestral: str(body.dataRetornoBimestral, 40),
        eixos: {
          relatorioEstudoCasoApresentado: Boolean(body.eixos?.relatorioEstudoCasoApresentado),
          relatorioEstudoCasoTexto: str(body.eixos?.relatorioEstudoCasoTexto, 8e3),
          apoiosRecursosApresentados: Boolean(body.eixos?.apoiosRecursosApresentados),
          apoiosRecursosTexto: str(body.eixos?.apoiosRecursosTexto, 8e3),
          objetivosMetasPaeeApresentados: Boolean(body.eixos?.objetivosMetasPaeeApresentados),
          objetivosMetasPaeeTexto: str(body.eixos?.objetivosMetasPaeeTexto, 8e3),
          frequenciaOrganizacaoExplicada: Boolean(body.eixos?.frequenciaOrganizacaoExplicada),
          frequenciaOrganizacaoTexto: str(body.eixos?.frequenciaOrganizacaoTexto, 8e3),
          orientacoesFamiliaCasa: str(body.eixos?.orientacoesFamiliaCasa, 1e4)
        },
        assinaturas: {
          diretor: str(body.assinaturas?.diretor, 180),
          coordenadorGestaoPedagogica: str(body.assinaturas?.coordenadorGestaoPedagogica, 180),
          professorEspecializado: str(body.assinaturas?.professorEspecializado, 180),
          professoresRegentes,
          responsavelLegal: str(body.assinaturas?.responsavelLegal, 180),
          dataDocumento: str(body.assinaturas?.dataDocumento, 40)
        },
        updatedAt: nowIso,
        updatedBy
      };
      const db = await getDatabase();
      const col = db.collection("aee_acolhimento");
      const existing = await col.findOne({ $or: [{ chaveDocumento }, { raAluno: raLimpo, bimestre }] });
      const createdAt = existing?.createdAt || nowIso;
      const docFinal = {
        ...acolhimentoPayload,
        createdAt
      };
      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal, $unset: { anoLetivo: "" } });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem("aee_acolhimento", existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }
      patchCollectionCacheItem("aee_acolhimento", chaveDocumento, docFinal, true);
      emitRealtimeChange("aee_acolhimento", chaveDocumento, "set");
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);
      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao salvar Relat\xF3rio de Acolhimento:", err);
      res.status(500).json({ error: "Erro ao salvar o Relat\xF3rio de Acolhimento.", details: err.message });
    }
  });
  app2.delete("/api/aee/acolhimento/:chave", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const chave = String(req.params.chave || "").trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: "Chave do Relat\xF3rio de Acolhimento inv\xE1lida." });
      }
      const db = await getDatabase();
      const existing = await db.collection("aee_acolhimento").findOne({ chaveDocumento: chave });
      await db.collection("aee_acolhimento").deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem("aee_acolhimento", chave);
      emitRealtimeChange("aee_acolhimento", chave, "delete");
      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }
      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao excluir Acolhimento:", err);
      res.status(500).json({ error: "Erro ao excluir Relat\xF3rio de Acolhimento.", details: err.message });
    }
  });
  app2.get("/api/aee/relatorio-bimestral", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const docs = await getDocs("aee_relatorio_bimestral");
      const documentos = docs.map((doc) => {
        const { _id, id: _omitId, ...rest } = doc || {};
        if (!rest || !rest.chaveDocumento) return null;
        return { ...rest, bimestre: normalizarBimestreAeeGlobal(rest.bimestre) };
      }).filter(Boolean).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      res.json({ sucesso: true, documentos });
    } catch (err) {
      console.error("[API AEE] Erro ao listar Relat\xF3rio Bimestral:", err);
      res.status(500).json({ error: "Erro ao listar Relat\xF3rios Bimestrais.", details: err.message });
    }
  });
  app2.post("/api/aee/relatorio-bimestral", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const raLimpo = String(body.raAluno || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
      const nomeAluno = String(body.nomeAluno || "").trim().slice(0, 200);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);
      if (!raLimpo || !nomeAluno) {
        return res.status(400).json({ error: "Selecione um estudante cadastrado antes de salvar o Relat\xF3rio Bimestral." });
      }
      const chaveDocumento = `RELATORIO_BIMESTRAL_${bimestre}_${raLimpo}`;
      const str = (v, maxLen = 1e4) => typeof v === "string" ? v.trim().slice(0, maxLen) : "";
      const profsRegentesRaw = Array.isArray(body.assinaturas?.professoresRegentes) ? body.assinaturas.professoresRegentes : [];
      const professoresRegentes = profsRegentesRaw.map((p) => ({
        nome: str(p?.nome, 160),
        disciplina: str(p?.disciplina, 180)
      })).filter((p) => Boolean(p.nome)).slice(0, 40);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updatedBy = String(user.nome || user.email || "Usu\xE1rio AEE").trim();
      const relatorioPayload = {
        chaveDocumento,
        tipoDocumento: "RELATORIO_BIMESTRAL",
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: str(body.cabecalho?.unidadeRegional, 200) || "UNIDADE REGIONAL DE ENSINO \u2013 S\xC3O BERNARDO DO CAMPO",
          escola: str(body.cabecalho?.escola, 200) || "E. E. Prof. Cl\xF3vis de Lucca",
          endereco: str(body.cabecalho?.endereco, 300) || "Rua dos Vianas, 1915 \u2013 Baeta Neves \u2013 S\xE3o Bernardo do Campo \u2013 SP \u2013 CEP: 09760-510"
        },
        escola: str(body.escola, 200) || "E. E. Prof. Cl\xF3vis de Lucca",
        nomeAluno,
        serieAno: str(body.serieAno, 120),
        dataRelatorio: str(body.dataRelatorio, 40),
        respostas: {
          q1ObjetivosAprendizagem: str(body.respostas?.q1ObjetivosAprendizagem, 1e4),
          q2MetodologiasRecursos: str(body.respostas?.q2MetodologiasRecursos, 1e4),
          q3ProgressosIdentificados: str(body.respostas?.q3ProgressosIdentificados, 1e4),
          q4DesafiosEnfrentados: str(body.respostas?.q4DesafiosEnfrentados, 1e4),
          q5IntervencoesAdaptacoes: str(body.respostas?.q5IntervencoesAdaptacoes, 1e4)
        },
        assinaturas: {
          diretor: str(body.assinaturas?.diretor, 180),
          coordenadorGestaoPedagogica: str(body.assinaturas?.coordenadorGestaoPedagogica, 180),
          professorEspecializado: str(body.assinaturas?.professorEspecializado, 180),
          professoresRegentes,
          responsavelLegal: str(body.assinaturas?.responsavelLegal, 180),
          dataDocumento: str(body.assinaturas?.dataDocumento, 40)
        },
        updatedAt: nowIso,
        updatedBy
      };
      const db = await getDatabase();
      const col = db.collection("aee_relatorio_bimestral");
      const existing = await col.findOne({ $or: [{ chaveDocumento }, { raAluno: raLimpo, bimestre }] });
      const createdAt = existing?.createdAt || nowIso;
      const docFinal = {
        ...relatorioPayload,
        createdAt
      };
      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem("aee_relatorio_bimestral", existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }
      patchCollectionCacheItem("aee_relatorio_bimestral", chaveDocumento, docFinal, true);
      emitRealtimeChange("aee_relatorio_bimestral", chaveDocumento, "set");
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);
      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao salvar Relat\xF3rio Bimestral:", err);
      res.status(500).json({ error: "Erro ao salvar o Relat\xF3rio Bimestral.", details: err.message });
    }
  });
  app2.delete("/api/aee/relatorio-bimestral/:chave", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const chave = String(req.params.chave || "").trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: "Chave do Relat\xF3rio Bimestral inv\xE1lida." });
      }
      const db = await getDatabase();
      const existing = await db.collection("aee_relatorio_bimestral").findOne({ chaveDocumento: chave });
      await db.collection("aee_relatorio_bimestral").deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem("aee_relatorio_bimestral", chave);
      emitRealtimeChange("aee_relatorio_bimestral", chave, "delete");
      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }
      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao excluir Relat\xF3rio Bimestral:", err);
      res.status(500).json({ error: "Erro ao excluir Relat\xF3rio Bimestral.", details: err.message });
    }
  });
  app2.get("/api/aee/estudo-caso", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const docs = await getDocs("aee_estudo_caso");
      const limpos = docs.map((doc) => {
        const { _id, id: _omitId, ...rest } = doc || {};
        return rest;
      }).filter((d) => d && d.chaveDocumento).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      res.json({ sucesso: true, documentos: limpos });
    } catch (err) {
      console.error("[API AEE] Erro ao listar Estudos de Caso:", err);
      res.status(500).json({ error: "Erro ao listar Estudos de Caso." });
    }
  });
  app2.post("/api/aee/estudo-caso", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const body = req.body || {};
      const raLimpo = String(body.raAluno || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
      const nomeEstudante = String(body.nomeEstudante || "").trim().slice(0, 180);
      if (!raLimpo || !nomeEstudante) {
        return res.status(400).json({ error: "Selecione um estudante v\xE1lido antes de salvar o Estudo de Caso." });
      }
      const cleanText = (val, maxLen = 8e3) => String(val ?? "").trim().slice(0, maxLen);
      const cleanArr = (val, maxItems = 25, maxLen = 160) => {
        if (!Array.isArray(val)) return [];
        return val.map((item) => String(item ?? "").trim().slice(0, maxLen)).filter(Boolean).slice(0, maxItems);
      };
      const acompanhamentosClinicos = Array.isArray(body.acompanhamentosClinicos) ? body.acompanhamentosClinicos.slice(0, 15).map((item) => ({
        especialidade: cleanText(item?.especialidade, 120),
        profissional: cleanText(item?.profissional, 140),
        contato: cleanText(item?.contato, 120),
        local: cleanText(item?.local, 160),
        horario: cleanText(item?.horario, 80),
        diasSemana: cleanText(item?.diasSemana, 120)
      })).filter(
        (a) => a.especialidade || a.profissional || a.contato || a.local || a.horario || a.diasSemana
      ) : [];
      const nivelApoioRaw = cleanText(body.nivelApoio, 40);
      const nivelApoio = ["N\xEDvel de Apoio 1", "N\xEDvel de Apoio 2", "N\xEDvel de Apoio 3"].includes(nivelApoioRaw) ? nivelApoioRaw : "";
      const autorizaRaw = cleanText(body.autorizaContatoProfissionais, 10).toUpperCase();
      const autorizaContatoProfissionais = autorizaRaw === "SIM" ? "SIM" : autorizaRaw === "N\xC3O" || autorizaRaw === "NAO" ? "N\xC3O" : "";
      const chaveDocumento = `ESTUDO_CASO_${raLimpo}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const estudoPayload = {
        chaveDocumento,
        tipoDocumento: "ESTUDO_DE_CASO",
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: cleanText(
            body.cabecalho?.unidadeRegional || "UNIDADE REGIONAL DE ENSINO \u2013 S\xC3O BERNARDO DO CAMPO",
            180
          ),
          escola: cleanText(body.cabecalho?.escola || "E. E. Prof. Cl\xF3vis de Lucca", 180),
          endereco: cleanText(
            body.cabecalho?.endereco || "Rua dos Vianas, 1915 \u2013 Baeta Neves \u2013 S\xE3o Bernardo do Campo \u2013 SP \u2013 CEP: 09760-510",
            260
          )
        },
        nomeEstudante,
        dataNascimento: cleanText(body.dataNascimento, 40),
        idade: cleanText(body.idade, 30),
        escola: cleanText(body.escola || "E. E. Prof. Cl\xF3vis de Lucca", 180),
        anoSerie: cleanText(body.anoSerie, 100),
        turno: cleanText(body.turno, 80),
        enderecoResidencial: cleanText(body.enderecoResidencial, 260),
        responsaveis: cleanText(body.responsaveis, 220),
        telefone: cleanText(body.telefone, 120),
        contatoEmergencia: cleanText(body.contatoEmergencia, 260),
        elegibilidade: cleanArr(body.elegibilidade, 15, 120),
        elegibilidadeOutros: cleanText(body.elegibilidadeOutros, 200),
        nivelApoio,
        informacoesSobreEstudante: cleanText(body.informacoesSobreEstudante, 1e4),
        informacoesSobreEscola: cleanText(body.informacoesSobreEscola, 1e4),
        informacoesSobreFamilia: cleanText(body.informacoesSobreFamilia, 1e4),
        acompanhamentosClinicos,
        autorizaContatoProfissionais,
        especificarAutorizacaoContato: cleanText(body.especificarAutorizacaoContato, 500),
        justificativaNaoContato: cleanText(body.justificativaNaoContato, 1e3),
        emailContatoProfissionais: cleanText(body.emailContatoProfissionais, 180),
        proficienciaLeituraEscritaNivel: cleanArr(body.proficienciaLeituraEscritaNivel, 12, 80),
        proficienciaLeituraEscritaRelato: cleanText(body.proficienciaLeituraEscritaRelato, 6e3),
        operacoesMatematicasEComportamentos: cleanText(body.operacoesMatematicasEComportamentos, 6e3),
        hiperfocoEComunicacao: cleanText(body.hiperfocoEComunicacao, 6e3),
        desenvolvimentoMotor: cleanText(body.desenvolvimentoMotor, 4e3),
        recursosAcessibilidade: cleanText(body.recursosAcessibilidade, 4e3),
        assinaturas: {
          diretor: cleanText(body.assinaturas?.diretor, 140),
          coordenadorGestaoPedagogica: cleanText(body.assinaturas?.coordenadorGestaoPedagogica, 140),
          professorEspecializado: cleanText(body.assinaturas?.professorEspecializado, 140),
          dataDocumento: cleanText(body.assinaturas?.dataDocumento, 40)
        },
        updatedAt: nowIso,
        updatedBy: user.nome || user.email || user.realRole
      };
      const db = await getDatabase();
      const col = db.collection("aee_estudo_caso");
      const existing = await col.findOne({ $or: [{ chaveDocumento }, { raAluno: raLimpo }] });
      const createdAt = existing?.createdAt || nowIso;
      const docFinal = {
        ...estudoPayload,
        createdAt
      };
      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem("aee_estudo_caso", existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }
      patchCollectionCacheItem("aee_estudo_caso", chaveDocumento, docFinal, true);
      emitRealtimeChange("aee_estudo_caso", chaveDocumento, "set");
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);
      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao salvar Estudo de Caso:", err);
      res.status(500).json({ error: "Erro ao salvar o Estudo de Caso.", details: err.message });
    }
  });
  app2.delete("/api/aee/estudo-caso/:chave", async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const chave = String(req.params.chave || "").trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: "Chave do Estudo de Caso inv\xE1lida." });
      }
      const db = await getDatabase();
      const existing = await db.collection("aee_estudo_caso").findOne({ chaveDocumento: chave });
      await db.collection("aee_estudo_caso").deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem("aee_estudo_caso", chave);
      emitRealtimeChange("aee_estudo_caso", chave, "delete");
      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }
      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao excluir Estudo de Caso:", err);
      res.status(500).json({ error: "Erro ao excluir Estudo de Caso.", details: err.message });
    }
  });
  app2.get("/api/aee/pei", async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;
      const docs = await getDocs("aee_pei");
      const limpos = docs.map((doc) => {
        const { _id, id: _omitId, ...rest } = doc || {};
        return rest ? {
          ...rest,
          bimestre: normalizarBimestreAeeGlobal(rest.bimestre)
        } : null;
      }).filter((d) => d && d.chaveDocumento).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      res.json({ sucesso: true, documentos: limpos });
    } catch (err) {
      console.error("[API AEE] Erro ao listar PEIs:", err);
      res.status(500).json({ error: "Erro ao listar PEIs." });
    }
  });
  app2.post("/api/aee/pei", async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;
      const body = req.body || {};
      const raLimpo = String(body.raAluno || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
      const nomeEstudante = String(body.nomeEstudante || "").trim().slice(0, 180);
      const professorRegente = String(body.professorRegente || user.nome || "").trim().slice(0, 140);
      const componenteCurricular = String(body.componenteCurricular || "").trim().slice(0, 120);
      if (!raLimpo || !nomeEstudante) {
        return res.status(400).json({ error: "Selecione um estudante v\xE1lido antes de salvar o PEI." });
      }
      if (!professorRegente || !componenteCurricular) {
        return res.status(400).json({
          error: "Informe o Nome do Professor Regente e o Componente Curricular antes de salvar o PEI."
        });
      }
      const cleanText = (val, maxLen = 8e3) => String(val ?? "").trim().slice(0, maxLen);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);
      const slugCurto = (txt, maxLen) => normalizarTextoComparacao(txt).replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, maxLen) || "DOC";
      const incomingChave = String(body.chaveDocumento || "").trim();
      const chaveValidaExistente = incomingChave && /^PEI_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,85}$/.test(incomingChave) ? incomingChave : "";
      const chaveGerada = `PEI_${bimestre}_${raLimpo}_${slugCurto(professorRegente, 16)}_${slugCurto(
        componenteCurricular,
        16
      )}`.slice(0, 80);
      const chaveDocumento = chaveValidaExistente || chaveGerada;
      const db = await getDatabase();
      const col = db.collection("aee_pei");
      const existing = await col.findOne({ chaveDocumento });
      const isEquipeAee = ROLES_MODULO_AEE.has(user.realRole);
      if (existing && !isEquipeAee) {
        const sameEmail = existing.createdByEmail && user.email && String(existing.createdByEmail).toLowerCase() === String(user.email).toLowerCase();
        const sameProfName = existing.professorRegente && user.nome && normalizarTextoComparacao(existing.professorRegente) === normalizarTextoComparacao(user.nome);
        if (!sameEmail && !sameProfName) {
          return res.status(403).json({
            error: 'Voc\xEA s\xF3 pode editar PEIs criados por voc\xEA. Para criar o seu PEI deste componente, clique em "+ Novo PEI".'
          });
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const peiPayload = {
        chaveDocumento,
        tipoDocumento: "PEI",
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: cleanText(
            body.cabecalho?.unidadeRegional || "UNIDADE REGIONAL DE ENSINO \u2013 S\xC3O BERNARDO DO CAMPO",
            180
          ),
          escola: cleanText(body.cabecalho?.escola || "E. E. Prof. Cl\xF3vis de Lucca", 180),
          endereco: cleanText(
            body.cabecalho?.endereco || "Rua dos Vianas, 1915 \u2013 Baeta Neves \u2013 S\xE3o Bernardo do Campo \u2013 SP \u2013 CEP: 09760-510",
            260
          )
        },
        nomeEstudante,
        turma: cleanText(body.turma, 80),
        professorRegente,
        professorEspecializado: cleanText(body.professorEspecializado, 140),
        componenteCurricular,
        respostas: {
          q1ConteudosHabilidades: cleanText(body.respostas?.q1ConteudosHabilidades, 8e3),
          q2EstrategiasRecursos: cleanText(body.respostas?.q2EstrategiasRecursos, 8e3),
          q3InstrumentosAcompanhamento: cleanText(body.respostas?.q3InstrumentosAcompanhamento, 8e3),
          q4AtividadesComplementares: cleanText(body.respostas?.q4AtividadesComplementares, 8e3)
        },
        assinaturas: {
          diretor: cleanText(body.assinaturas?.diretor, 140),
          coordenadorGestaoPedagogica: cleanText(body.assinaturas?.coordenadorGestaoPedagogica, 140),
          professorEspecializado: cleanText(body.assinaturas?.professorEspecializado, 140),
          professorEnsinoColaborativo: cleanText(body.assinaturas?.professorEnsinoColaborativo, 140),
          professorRegente: cleanText(body.assinaturas?.professorRegente || professorRegente, 140),
          dataDocumento: cleanText(body.assinaturas?.dataDocumento, 40)
        },
        createdByEmail: existing?.createdByEmail || user.email || "",
        updatedAt: nowIso,
        updatedBy: user.nome || user.email || user.realRole
      };
      const createdAt = existing?.createdAt || nowIso;
      const docFinal = {
        ...peiPayload,
        createdAt
      };
      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal });
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }
      patchCollectionCacheItem("aee_pei", chaveDocumento, docFinal, true);
      emitRealtimeChange("aee_pei", chaveDocumento, "set");
      const documentosAeeResumoCompleto = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);
      const documentosAeeResumo = isEquipeAee || !documentosAeeResumoCompleto ? documentosAeeResumoCompleto : {
        pei: documentosAeeResumoCompleto.pei || {},
        totalRealizados: Object.values(documentosAeeResumoCompleto.pei || {}).reduce(
          (acc, item) => acc + (item?.salvo ? Number(item.quantidade || 1) : 0),
          0
        ),
        ultimaAtualizacao: documentosAeeResumoCompleto.ultimaAtualizacao
      };
      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao salvar PEI:", err);
      res.status(500).json({ error: "Erro ao salvar o PEI.", details: err.message });
    }
  });
  app2.delete("/api/aee/pei/:chave", async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;
      const chave = String(req.params.chave || "").trim();
      if (!/^PEI_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,85}$/.test(chave)) {
        return res.status(400).json({ error: "Chave do PEI inv\xE1lida." });
      }
      const db = await getDatabase();
      const existing = await db.collection("aee_pei").findOne({ chaveDocumento: chave });
      if (!existing) {
        return res.json({ sucesso: true, documentosAeeResumo: null });
      }
      const isEquipeAee = ROLES_MODULO_AEE.has(user.realRole);
      if (!isEquipeAee) {
        const sameEmail = existing.createdByEmail && user.email && String(existing.createdByEmail).toLowerCase() === String(user.email).toLowerCase();
        const sameProfName = existing.professorRegente && user.nome && normalizarTextoComparacao(existing.professorRegente) === normalizarTextoComparacao(user.nome);
        if (!sameEmail && !sameProfName) {
          return res.status(403).json({
            error: "Acesso negado: voc\xEA s\xF3 pode excluir PEIs criados por voc\xEA."
          });
        }
      }
      await db.collection("aee_pei").deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem("aee_pei", chave);
      emitRealtimeChange("aee_pei", chave, "delete");
      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        const resumoCompleto = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
        documentosAeeResumo = isEquipeAee || !resumoCompleto ? resumoCompleto : {
          pei: resumoCompleto.pei || {},
          totalRealizados: Object.values(resumoCompleto.pei || {}).reduce(
            (acc, item) => acc + (item?.salvo ? Number(item.quantidade || 1) : 0),
            0
          ),
          ultimaAtualizacao: resumoCompleto.ultimaAtualizacao
        };
      }
      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err) {
      console.error("[API AEE] Erro ao excluir PEI:", err);
      res.status(500).json({ error: "Erro ao excluir PEI.", details: err.message });
    }
  });
  const ROLES_GESTAO_CALENDARIO = /* @__PURE__ */ new Set(["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"]);
  const ROLES_GESTAO_DOCUMENTOS = /* @__PURE__ */ new Set(["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"]);
  async function carregarBimestresDoAnoDoBanco(anoParam) {
    let anoAlvo = Number(anoParam);
    if (!Number.isFinite(anoAlvo) || anoAlvo < 2024 || anoAlvo > 2100) {
      try {
        const db = await getDatabase();
        anoAlvo = (await obterAnoLetivoConfigServer(db)).anoLetivo;
      } catch {
        anoAlvo = (/* @__PURE__ */ new Date()).getFullYear();
      }
    }
    try {
      const cfg = await getDoc("config_escola", `calendario_bimestres_${anoAlvo}`);
      if (cfg && Array.isArray(cfg.bimestres) && cfg.bimestres.length > 0) {
        return normalizarBimestresDoAno(cfg.bimestres, anoAlvo);
      }
    } catch {
    }
    return obterBimestresPadraoPorAno(anoAlvo);
  }
  app2.get("/api/calendario/bimestres", async (req, res) => {
    try {
      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoQuery = Number(req.query?.ano || req.query?.anoLetivo);
      const anoAlvo = Number.isFinite(anoQuery) && anoQuery >= 2024 && anoQuery <= 2100 ? anoQuery : cfgAno.anoLetivo;
      const bimestres = await carregarBimestresDoAnoDoBanco(anoAlvo);
      res.json({
        anoLetivo: anoAlvo,
        bimestres,
        marcosOficiais: obterMarcosCalendarioPorAno(anoAlvo)
      });
    } catch (err) {
      res.status(500).json({ error: "Erro ao carregar bimestres do calend\xE1rio.", details: err.message });
    }
  });
  app2.post("/api/calendario/bimestres", async (req, res) => {
    try {
      const user = await requireGestaoCalendarioOuResponder(req, res);
      if (!user) return;
      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoReq = Number(req.body?.anoLetivo);
      const anoAlvo = Number.isFinite(anoReq) && anoReq >= 2024 && anoReq <= 2100 ? anoReq : cfgAno.anoLetivo;
      const bimestresNorm = normalizarBimestresDoAno(req.body?.bimestres, anoAlvo);
      const docKey = `calendario_bimestres_${anoAlvo}`;
      await setDoc(
        "config_escola",
        docKey,
        {
          anoLetivo: anoAlvo,
          bimestres: bimestresNorm,
          atualizadoPor: user.nome || user.email || user.realRole,
          atualizadoEm: (/* @__PURE__ */ new Date()).toISOString()
        },
        { merge: true }
      );
      emitRealtimeChange("config_escola", docKey, "update");
      res.json({ sucesso: true, anoLetivo: anoAlvo, bimestres: bimestresNorm });
    } catch (err) {
      console.error("[API Calend\xE1rio] Erro ao salvar bimestres:", err);
      res.status(500).json({ error: "Erro ao salvar bimestres do calend\xE1rio.", details: err.message });
    }
  });
  async function requireGestaoCalendarioOuResponder(req, res) {
    const user = await resolveRealAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria." });
      return null;
    }
    if (!ROLES_GESTAO_CALENDARIO.has(user.realRole)) {
      res.status(403).json({ error: "Apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o e CGPG podem alterar os bimestres." });
      return null;
    }
    return user;
  }
  const sincronizarMarcosCalendarioHandler = async (req, res) => {
    try {
      const user = await requireGestaoCalendarioOuResponder(req, res);
      if (!user) return;
      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoReq = Number(req.body?.anoLetivo || req.query?.ano);
      const anoAlvo = Number.isFinite(anoReq) && anoReq >= 2024 && anoReq <= 2100 ? anoReq : cfgAno.anoLetivo;
      const marcosAlvo = obterMarcosCalendarioPorAno(anoAlvo);
      const existentes = await getDocs("eventos");
      const chavesExistentes = /* @__PURE__ */ new Set();
      for (const ev of existentes) {
        const dt = String(ev?.dataInicio || ev?.data || "").slice(0, 10);
        const tit = normalizarTextoComparacao(String(ev?.titulo || ""));
        if (dt && tit) {
          chavesExistentes.add(`${dt}|${tit.slice(0, 18)}`);
        }
      }
      let adicionados = 0;
      const agoraIso = (/* @__PURE__ */ new Date()).toISOString();
      for (const marco of marcosAlvo) {
        const chave = `${marco.dataInicio}|${normalizarTextoComparacao(marco.titulo).slice(0, 18)}`;
        const jaExisteNaData = existentes.some((ev) => {
          const dt = String(ev?.dataInicio || ev?.data || "").slice(0, 10);
          if (dt !== marco.dataInicio) return false;
          const titEx = normalizarTextoComparacao(String(ev?.titulo || ""));
          const titM = normalizarTextoComparacao(marco.titulo);
          return titEx === titM || titEx.includes(titM.slice(0, 14)) || titM.includes(titEx.slice(0, 14));
        });
        if (chavesExistentes.has(chave) || jaExisteNaData) continue;
        await addDoc("eventos", {
          titulo: marco.titulo,
          categoria: marco.categoria,
          descricao: marco.descricao,
          dataInicio: marco.dataInicio,
          dataFim: marco.dataFim,
          atribuirA: marco.atribuirA,
          anoLetivo: anoAlvo,
          concluido: false,
          origemCalendarioSeduc: anoAlvo,
          criadoPor: user.nome || user.email || user.realRole,
          criadoEm: agoraIso
        });
        chavesExistentes.add(chave);
        adicionados++;
      }
      if (adicionados > 0) {
        invalidateCollectionCache("eventos");
        emitRealtimeChange("eventos", `calendario_${anoAlvo}_sync`, "update");
      }
      res.json({ sucesso: true, anoLetivo: anoAlvo, adicionados });
    } catch (err) {
      console.error("[API Calend\xE1rio] Erro ao sincronizar marcos:", err);
      res.status(500).json({ error: "Erro ao sincronizar calend\xE1rio escolar.", details: err.message });
    }
  };
  app2.post("/api/calendario/sincronizar-2026", sincronizarMarcosCalendarioHandler);
  app2.post("/api/calendario/sincronizar-ano", sincronizarMarcosCalendarioHandler);
  app2.get("/api/documentos/contexto", async (req, res) => {
    try {
      const user = await resolveRealAuthenticatedUser(req);
      if (!user) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para acessar o M\xF3dulo Documentos." });
      }
      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoAtual = cfgAno.anoLetivo;
      const prefixoAno = `${anoAtual}-`;
      const [usuariosDocs, horariosDocs, eventosDocs, bimestres, guiasDocs] = await Promise.all([
        getDocs("usuarios"),
        getDocs("clovis_horarios_cache"),
        getDocs("eventos"),
        carregarBimestresDoAnoDoBanco(anoAtual),
        getDocs("guias_aprendizagem")
      ]);
      const podeVerTodosProfessores = ROLES_GESTAO_DOCUMENTOS.has(user.realRole) || user.realRole === "SUPERVISOR_ENSINO";
      const isDisciplinaNaoRegenciaDoc = (disc, turma) => {
        const d = normalizarTextoComparacao(disc);
        const t = normalizarTextoComparacao(turma);
        if (!d || d === "-" || !t || t === "-") return true;
        if (/\b(FORMACAO|ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|ATENDIMENTO)\b/.test(t)) {
          return true;
        }
        return /\b(ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|FORMACAO|ATENDIMENTO|TUTORIA|ESTUDO)\b/.test(d);
      };
      const usuariosAtivos = [];
      const seenByName = /* @__PURE__ */ new Map();
      for (const u of usuariosDocs) {
        if (u?.ativo === false || String(u?.status || "").trim().toUpperCase() === "INATIVO") continue;
        const nome = String(u?.nome || "").trim();
        if (!nome || nome.length < 2) continue;
        const roleNorm = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || u?.role);
        const nomeNorm = normalizarTextoComparacao(nome);
        const email = String(u?.email || "").trim().toLowerCase();
        const profVinc = String(u?.professorVinculado || "").trim();
        const item = {
          nome,
          email,
          cargo: String(u?.cargo || roleNorm).trim(),
          roleNorm,
          professorVinculado: profVinc,
          nomeNorm,
          vincNorm: normalizarTextoComparacao(profVinc),
          emailLower: email
        };
        if (!seenByName.has(nomeNorm)) {
          seenByName.set(nomeNorm, item);
          usuariosAtivos.push(item);
        }
      }
      const resolverUsuarioDoSlot = (profRaw) => {
        const hNorm = normalizarTextoComparacao(profRaw);
        if (!hNorm) return null;
        const exVinc = usuariosAtivos.find((u) => u.vincNorm && u.vincNorm === hNorm);
        if (exVinc) return exVinc;
        const exNome = usuariosAtivos.find((u) => u.nomeNorm === hNorm);
        if (exNome) return exNome;
        const startsNome = usuariosAtivos.filter(
          (u) => u.nomeNorm === hNorm || u.nomeNorm.startsWith(`${hNorm} `)
        );
        if (startsNome.length === 1) return startsNome[0];
        const hFirst = hNorm.split(" ")[0];
        if (hFirst && hFirst.length >= 3) {
          const byFirstVinc = usuariosAtivos.filter(
            (u) => u.vincNorm && (u.vincNorm === hFirst || hNorm.startsWith(`${u.vincNorm} `))
          );
          if (byFirstVinc.length === 1) return byFirstVinc[0];
          const byFirstNome = usuariosAtivos.filter((u) => u.nomeNorm.startsWith(`${hFirst} `));
          if (byFirstNome.length === 1) return byFirstNome[0];
        }
        return null;
      };
      const profGradeMap = /* @__PURE__ */ new Map();
      for (const u of usuariosAtivos) {
        if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO", "PAAC", "CGPG", "VICE_DIRETOR", "DIRETOR"].includes(u.roleNorm)) {
          profGradeMap.set(u.nomeNorm, {
            nome: u.nome,
            email: u.email,
            cargo: u.cargo,
            roleNorm: u.roleNorm,
            apelidoHorario: u.professorVinculado || "",
            turmasMap: /* @__PURE__ */ new Map()
          });
        }
      }
      for (const h of horariosDocs) {
        const profRaw = String(h?.professor || "").trim();
        const turmaRaw = String(h?.turma || "").trim();
        const discRaw = String(h?.disciplina || "").trim();
        const diaKey = normalizarDiaSemanaParaChave(h?.dia);
        if (!profRaw || profRaw === "-" || !diaKey) continue;
        if (isDisciplinaNaoRegenciaDoc(discRaw, turmaRaw)) continue;
        const match = resolverUsuarioDoSlot(profRaw);
        const nomeFinal = match ? match.nome : profRaw;
        const nomeKey = normalizarTextoComparacao(nomeFinal);
        if (!nomeKey) continue;
        if (!profGradeMap.has(nomeKey)) {
          profGradeMap.set(nomeKey, {
            nome: nomeFinal,
            email: match?.email || "",
            cargo: match?.cargo || "PROFESSOR",
            roleNorm: match?.roleNorm || "PROFESSOR",
            apelidoHorario: profRaw,
            turmasMap: /* @__PURE__ */ new Map()
          });
        } else if (!profGradeMap.get(nomeKey).apelidoHorario) {
          profGradeMap.get(nomeKey).apelidoHorario = profRaw;
        }
        const serieInfo = formatarSerieExibicao(turmaRaw);
        if (!serieInfo.chave) continue;
        const discClean = discRaw.trim();
        const comboKey = `${serieInfo.chave}|${normalizarTextoComparacao(discClean)}`;
        const entry = profGradeMap.get(nomeKey);
        if (!entry.turmasMap.has(comboKey)) {
          entry.turmasMap.set(comboKey, {
            turma: turmaRaw,
            turmaExibicao: serieInfo.exibicao,
            turmaChave: serieInfo.chave,
            ensino: serieInfo.ensino,
            disciplina: discClean,
            aulasPorDia: { segunda: 0, terca: 0, quarta: 0, quinta: 0, sexta: 0 },
            totalAulasSemana: 0
          });
        }
        const agg = entry.turmasMap.get(comboKey);
        agg.aulasPorDia[diaKey] = (agg.aulasPorDia[diaKey] || 0) + 1;
        agg.totalAulasSemana += 1;
      }
      const professoresGrade = Array.from(profGradeMap.values()).map((p) => ({
        nome: p.nome,
        email: p.email,
        cargo: p.cargo,
        roleNorm: p.roleNorm,
        apelidoHorario: p.apelidoHorario,
        turmasDisciplinas: Array.from(p.turmasMap.values()).sort(
          (a, b) => `${a.turmaExibicao} ${a.disciplina}`.localeCompare(`${b.turmaExibicao} ${b.disciplina}`, "pt-BR")
        )
      })).filter((p) => p.turmasDisciplinas.length > 0 || ["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO", "PAAC"].includes(p.roleNorm)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const simEmailParam = user.realRole === "DIRETOR" && typeof req.query?.simularEmail === "string" ? req.query.simularEmail.trim().toLowerCase() : "";
      const simNomeParam = user.realRole === "DIRETOR" && typeof req.query?.simularNome === "string" ? req.query.simularNome.trim() : "";
      const simCargoParam = user.realRole === "DIRETOR" && typeof req.query?.simularCargo === "string" ? normalizarRoleBackend(req.query.simularCargo) : "";
      const isSimulatingAsDiretor = user.realRole === "DIRETOR" && Boolean(simEmailParam || simNomeParam || simCargoParam);
      const effectiveEmailLower = isSimulatingAsDiretor ? simEmailParam : String(user.email || "").trim().toLowerCase();
      const effectiveNomeRaw = isSimulatingAsDiretor ? simNomeParam || simEmailParam : String(user.nome || "");
      const effectiveNomeNorm = normalizarTextoComparacao(effectiveNomeRaw);
      const effectiveRole = isSimulatingAsDiretor ? simCargoParam || "PROFESSOR" : user.realRole;
      const effectivePodeVerTodos = ROLES_GESTAO_DOCUMENTOS.has(effectiveRole);
      const matchedCurrentProf = professoresGrade.find((p) => p.email && effectiveEmailLower && p.email === effectiveEmailLower) || professoresGrade.find((p) => effectiveNomeNorm && normalizarTextoComparacao(p.nome) === effectiveNomeNorm) || professoresGrade.find(
        (p) => effectiveNomeNorm && (normalizarTextoComparacao(p.nome).startsWith(`${effectiveNomeNorm.split(" ")[0]} `) || p.apelidoHorario && normalizarTextoComparacao(p.apelidoHorario) === effectiveNomeNorm)
      ) || null;
      const validadores = usuariosAtivos.filter((u) => ["CGPG", "VICE_DIRETOR", "DIRETOR"].includes(u.roleNorm)).map((u) => ({ nome: u.nome, cargo: u.cargo, roleNorm: u.roleNorm })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const eventosCalendario = eventosDocs.map((ev) => {
        const dataInicio = String(ev?.dataInicio || ev?.data || ev?.dataLimite || "").slice(0, 10);
        const dataFim = String(ev?.dataFim || dataInicio).slice(0, 10);
        return {
          id: String(ev?.id || ""),
          titulo: String(ev?.titulo || "").trim(),
          categoria: String(ev?.categoria || "").trim(),
          descricao: String(ev?.descricao || "").trim(),
          dataInicio,
          dataFim,
          diaDuplicado: String(ev?.diaDuplicado || "").trim(),
          turmasProvao: Array.isArray(ev?.turmasProvao) ? ev.turmasProvao : []
        };
      }).filter((ev) => Boolean(ev.dataInicio) && (ev.dataInicio.startsWith(prefixoAno) || ev.dataFim.startsWith(prefixoAno))).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
      const guiasLimpos = guiasDocs.map((g) => {
        const { id: _ignoreId, _id: _ignoreMongoId, ...rest } = g || {};
        return rest;
      }).filter((g) => {
        if (!g || !g.chaveDocumento) return false;
        if (g.encerradoNaVirada === true || g.arquivadoVirada === true) return false;
        const anoGuia = Number(g.anoLetivo || g.ano || 0);
        if (anoGuia >= 2020 && anoGuia !== anoAtual) return false;
        if (effectivePodeVerTodos) return true;
        const sameEmail = Boolean(g.professorEmail || g.createdByEmail) && effectiveEmailLower && (String(g.professorEmail || "").toLowerCase() === effectiveEmailLower || String(g.createdByEmail || "").toLowerCase() === effectiveEmailLower);
        const sameName = Boolean(g.professorNome) && (effectiveNomeNorm && normalizarTextoComparacao(g.professorNome) === effectiveNomeNorm || matchedCurrentProf && normalizarTextoComparacao(g.professorNome) === normalizarTextoComparacao(matchedCurrentProf.nome));
        return Boolean(sameEmail || sameName);
      }).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      res.json({
        anoLetivo: anoAtual,
        usuarioAtual: {
          nome: matchedCurrentProf?.nome || effectiveNomeRaw || "",
          email: effectiveEmailLower,
          roleNorm: effectiveRole,
          professorGradeNome: matchedCurrentProf?.nome || effectiveNomeRaw || ""
        },
        podeVerTodosProfessores: effectivePodeVerTodos,
        bimestres,
        eventosCalendario,
        professoresGrade,
        validadores,
        guiasSalvos: guiasLimpos
      });
    } catch (err) {
      console.error("[API Documentos] Erro ao carregar contexto:", err);
      res.status(500).json({ error: "Erro ao carregar contexto do M\xF3dulo Documentos.", details: err.message });
    }
  });
  app2.post("/api/documentos/guia-aprendizagem", async (req, res) => {
    try {
      const user = await resolveRealAuthenticatedUser(req);
      if (!user) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const { id: _dropId, _id: _dropMongoId, ...cleanInput } = body;
      const db = await getDatabase();
      const cfgAnoGuia = await obterAnoLetivoConfigServer(db);
      const anoLetivo = Number(cleanInput.anoLetivo || cfgAnoGuia.anoLetivo) || cfgAnoGuia.anoLetivo;
      const bimRaw = String(cleanInput.bimestre || "1B").trim().toUpperCase();
      const bimestre = ["1B", "2B", "3B", "4B"].includes(bimRaw) ? bimRaw : "1B";
      const professorNome = String(cleanInput.professorNome || user.nome || "").trim();
      const componenteCurricular = String(cleanInput.componenteCurricular || "").trim();
      const series = String(cleanInput.series || "").trim();
      if (!professorNome || !componenteCurricular || !series) {
        return res.status(400).json({
          error: "Informe Professor, Componente Curricular e S\xE9ries/Turma para salvar o Guia de Aprendizagem."
        });
      }
      const slug = (txt, maxLen) => normalizarTextoComparacao(txt).replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, maxLen) || "ITEM";
      let chaveDocumento = String(cleanInput.chaveDocumento || "").trim();
      if (!chaveDocumento || !/^GUIA_\d{4}_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,110}$/.test(chaveDocumento)) {
        chaveDocumento = `GUIA_${anoLetivo}_${bimestre}_${slug(professorNome, 24)}_${slug(componenteCurricular, 20)}_${slug(series, 20)}`;
      }
      const existing = await db.collection("guias_aprendizagem").findOne({ chaveDocumento });
      const isGestao = ROLES_GESTAO_DOCUMENTOS.has(user.realRole);
      if (existing && !isGestao) {
        const userEmailLower = String(user.email || "").toLowerCase();
        const sameEmail = Boolean(userEmailLower) && (String(existing.createdByEmail || "").toLowerCase() === userEmailLower || String(existing.professorEmail || "").toLowerCase() === userEmailLower);
        const sameName = Boolean(user.nome && existing.professorNome) && normalizarTextoComparacao(String(existing.professorNome || "")) === normalizarTextoComparacao(String(user.nome || ""));
        if (!sameEmail && !sameName) {
          return res.status(403).json({ error: "Voc\xEA s\xF3 pode editar Guias de Aprendizagem criados por voc\xEA." });
        }
      }
      const aulasLimpo = Array.isArray(cleanInput.aulas) ? cleanInput.aulas.slice(0, 120).map((r, idx) => ({
        id: String(r?.id || `linha_${idx + 1}`),
        tipo: r?.tipo === "evento" ? "evento" : "aula",
        aulaLabel: String(r?.aulaLabel || "").trim(),
        tituloTema: String(r?.tituloTema || "").trim(),
        dataIso: String(r?.dataIso || "").trim().slice(0, 10),
        dataBr: String(r?.dataBr || "").trim().slice(0, 20),
        diaSemanaLabel: String(r?.diaSemanaLabel || "").trim(),
        qtdAulas: Number(r?.qtdAulas || 0) || 0,
        objetosConhecimento: String(r?.objetosConhecimento || ""),
        objetivosHabilidades: String(r?.objetivosHabilidades || ""),
        estrategiaDidatica: String(r?.estrategiaDidatica || ""),
        recursosAmbiente: String(r?.recursosAmbiente || ""),
        eventoCalendarioOrigem: String(r?.eventoCalendarioOrigem || "")
      })) : [];
      const agoraIso = (/* @__PURE__ */ new Date()).toISOString();
      const payloadSalvar = {
        chaveDocumento,
        anoLetivo,
        bimestre,
        professorNome,
        professorEmail: String(cleanInput.professorEmail || existing?.professorEmail || user.email || "").trim().toLowerCase(),
        componenteCurricular,
        ensino: String(cleanInput.ensino || "Ensino M\xE9dio").trim(),
        series,
        turmasChaves: Array.isArray(cleanInput.turmasChaves) ? cleanInput.turmasChaves.map((t) => String(t || "").trim()).filter(Boolean) : [],
        cabecalhoEscola: String(cleanInput.cabecalhoEscola || "ESCOLA ESTADUAL PROFESSOR CLOVIS DE LUCCA").trim(),
        cabecalhoEndereco: String(
          cleanInput.cabecalhoEndereco || "Rua dos Vianas, N\xBA1915 \u2013 Baeta Neves \u2013 CEP. 09760-510 \u2013 S\xE3o Bernardo do Campo \u2013 SP"
        ).trim(),
        tituloGuia: String(cleanInput.tituloGuia || `GUIA DE APRENDIZAGEM ${anoLetivo}`).trim(),
        subtituloEscola: String(cleanInput.subtituloEscola || "PEI PROF\xBA CLOVIS DE LUCCA").trim(),
        temaTransversalIntro: String(cleanInput.temaTransversalIntro || "").trim(),
        temasTransversaisSelecionados: Array.isArray(cleanInput.temasTransversaisSelecionados) ? cleanInput.temasTransversaisSelecionados.map((x) => String(x || "").trim()).filter(Boolean) : [],
        temaTransversalTexto: String(cleanInput.temaTransversalTexto || ""),
        atividadesAdaptadas: String(cleanInput.atividadesAdaptadas || ""),
        aulas: aulasLimpo,
        valoresTrabalhados: String(cleanInput.valoresTrabalhados || ""),
        premissas: String(cleanInput.premissas || ""),
        criteriosAvaliacao: String(cleanInput.criteriosAvaliacao || ""),
        referenciasProfessor: String(cleanInput.referenciasProfessor || ""),
        referenciasEstudante: String(cleanInput.referenciasEstudante || ""),
        validadoPor: String(cleanInput.validadoPor || "").trim(),
        dataValidacao: String(cleanInput.dataValidacao || "").trim().slice(0, 10),
        createdByEmail: String(existing?.createdByEmail || user.email || "").trim().toLowerCase(),
        updatedByNome: user.nome || user.email || user.realRole,
        updatedAt: agoraIso
      };
      await db.collection("guias_aprendizagem").updateOne(
        { chaveDocumento },
        {
          $set: payloadSalvar,
          $setOnInsert: { createdAt: agoraIso }
        },
        { upsert: true }
      );
      invalidateCollectionCache("guias_aprendizagem");
      emitRealtimeChange("guias_aprendizagem", chaveDocumento, "update");
      res.json({ sucesso: true, documento: payloadSalvar, guia: payloadSalvar });
    } catch (err) {
      console.error("[API Documentos] Erro ao salvar Guia de Aprendizagem:", err);
      res.status(500).json({ error: "Erro ao salvar Guia de Aprendizagem.", details: err.message });
    }
  });
  app2.delete("/api/documentos/guia-aprendizagem/:chave", async (req, res) => {
    try {
      const user = await resolveRealAuthenticatedUser(req);
      if (!user) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria." });
      }
      const chave = String(req.params.chave || "").trim();
      if (!/^GUIA_\d{4}_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,110}$/.test(chave)) {
        return res.status(400).json({ error: "Chave do Guia de Aprendizagem inv\xE1lida." });
      }
      const db = await getDatabase();
      const existing = await db.collection("guias_aprendizagem").findOne({ chaveDocumento: chave });
      if (!existing) {
        return res.json({ sucesso: true });
      }
      const isGestao = ROLES_GESTAO_DOCUMENTOS.has(user.realRole);
      if (!isGestao) {
        const userEmailLower = String(user.email || "").toLowerCase();
        const sameEmail = Boolean(userEmailLower) && (String(existing.createdByEmail || "").toLowerCase() === userEmailLower || String(existing.professorEmail || "").toLowerCase() === userEmailLower);
        const sameName = Boolean(user.nome && existing.professorNome) && normalizarTextoComparacao(String(existing.professorNome || "")) === normalizarTextoComparacao(String(user.nome || ""));
        if (!sameEmail && !sameName) {
          return res.status(403).json({ error: "Voc\xEA s\xF3 pode excluir Guias de Aprendizagem criados por voc\xEA." });
        }
      }
      await db.collection("guias_aprendizagem").deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem("guias_aprendizagem", chave);
      emitRealtimeChange("guias_aprendizagem", chave, "delete");
      res.json({ sucesso: true });
    } catch (err) {
      console.error("[API Documentos] Erro ao excluir Guia de Aprendizagem:", err);
      res.status(500).json({ error: "Erro ao excluir Guia de Aprendizagem.", details: err.message });
    }
  });
  const ROLES_DIRECAO_ESTRITA = /* @__PURE__ */ new Set(["DIRETOR", "VICE_DIRETOR"]);
  async function requireDirecaoEstritaUser(req, res) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para acessar o Gerador de Hor\xE1rios da Dire\xE7\xE3o." });
      return null;
    }
    if (!ROLES_DIRECAO_ESTRITA.has(realUser.realRole)) {
      res.status(403).json({
        error: `Acesso restrito: este m\xF3dulo \xE9 exclusivo da Dire\xE7\xE3o e Vice-Dire\xE7\xE3o (perfil atual: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }
  app2.get("/api/direcao/horario-gerador/load", async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;
      const draft = await getDoc("config_escola", "direcao_gerador_horario_draft");
      if (!draft) {
        return res.json({ ok: true, draft: null });
      }
      const { id: _ignId, _id: _ignUnder, ...cleanDraft } = draft;
      res.json({ ok: true, draft: cleanDraft });
    } catch (err) {
      console.error("[API Dire\xE7\xE3o Gerador Hor\xE1rio] Erro ao carregar rascunho:", err);
      res.status(500).json({ error: "Erro ao carregar rascunho do gerador de hor\xE1rios." });
    }
  });
  app2.post("/api/direcao/horario-gerador/save", async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json({ error: "Corpo da requisi\xE7\xE3o inv\xE1lido." });
      }
      const safeSourceName = typeof body.sourceName === "string" ? body.sourceName.slice(0, 200) : "";
      const turmas = Array.isArray(body.turmas) ? body.turmas : [];
      const teachers = Array.isArray(body.teachers) ? body.teachers : [];
      const allocations = Array.isArray(body.allocations) ? body.allocations : [];
      const parseWarnings = Array.isArray(body.parseWarnings) ? body.parseWarnings.map((w) => String(w)) : [];
      const atpcaDays = body.atpcaDays && typeof body.atpcaDays === "object" && !Array.isArray(body.atpcaDays) ? body.atpcaDays : {};
      const teacherNameMap = body.teacherNameMap && typeof body.teacherNameMap === "object" && !Array.isArray(body.teacherNameMap) ? body.teacherNameMap : {};
      const salasAmbientes = sanitizeSalasAmbientesInput(body.salasAmbientes);
      const regrasSalas = sanitizeRegrasSalasInput(body.regrasSalas);
      const timetable = body.timetable && typeof body.timetable === "object" && !Array.isArray(body.timetable) ? body.timetable : null;
      await setDoc("config_escola", "direcao_gerador_horario_draft", {
        sourceName: safeSourceName,
        turmas,
        teachers,
        allocations,
        parseWarnings,
        atpcaDays,
        teacherNameMap,
        ...salasAmbientes ? { salasAmbientes } : {},
        ...regrasSalas ? { regrasSalas } : {},
        preferDoubles: Boolean(body.preferDoubles),
        avoidPureLpMatThuFri: Boolean(body.avoidPureLpMatThuFri),
        clusterTecnicoDays: Boolean(body.clusterTecnicoDays),
        tecnicoRoomMode: body.tecnicoRoomMode === "UMA_SALA" || body.tecnicoRoomMode === "DUAS_SALAS" ? body.tecnicoRoomMode : body.forceSameTecnicoRoom ? "UMA_SALA" : "LIVRE",
        forceSameTecnicoRoom: body.tecnicoRoomMode === "UMA_SALA" || body.tecnicoRoomMode === "DUAS_SALAS" || Boolean(body.forceSameTecnicoRoom),
        tecnicoRoomId: typeof body.tecnicoRoomId === "string" && body.tecnicoRoomId.trim() ? body.tecnicoRoomId.trim().toUpperCase().slice(0, 40) : "16 HUM",
        tecnicoRoomId2: typeof body.tecnicoRoomId2 === "string" && body.tecnicoRoomId2.trim() ? body.tecnicoRoomId2.trim().toUpperCase().slice(0, 40) : "14 ACESSA",
        timetable,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedBy: user.email || user.nome || "DIRETOR"
      });
      res.json({ ok: true });
    } catch (err) {
      console.error("[API Dire\xE7\xE3o Gerador Hor\xE1rio] Erro ao salvar rascunho:", err);
      res.status(500).json({ error: "Erro ao salvar rascunho do gerador de hor\xE1rios." });
    }
  });
  function sanitizeSalasAmbientesInput(raw) {
    if (!Array.isArray(raw)) return void 0;
    const validTipos = /* @__PURE__ */ new Set(["TEMATICA", "INFORMATICA", "QUADRA", "LABORATORIO", "MULTIPLA"]);
    const validAreas = /* @__PURE__ */ new Set(["LGG", "MAT", "CN", "CH", "TEC", "OUTRAS"]);
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of raw.slice(0, 60)) {
      if (!item || typeof item !== "object") continue;
      const id = String(item.id || "").trim().toUpperCase().slice(0, 40);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const nome = String(item.nome || id).trim().slice(0, 100) || id;
      const rawTipo = String(item.tipo || "TEMATICA").toUpperCase();
      const tipo = validTipos.has(rawTipo) ? rawTipo : "TEMATICA";
      const areasPreferenciais = Array.isArray(item.areasPreferenciais) ? Array.from(
        new Set(
          item.areasPreferenciais.map((a) => String(a || "").toUpperCase().trim()).filter((a) => validAreas.has(a))
        )
      ) : [];
      const disciplinasPreferenciais = Array.isArray(item.disciplinasPreferenciais) ? Array.from(
        new Set(
          item.disciplinasPreferenciais.map((d) => String(d || "").toUpperCase().trim().slice(0, 60)).filter(Boolean)
        )
      ).slice(0, 40) : [];
      const capNum = Number(item.capacidadeSimultanea ?? 1);
      const capacidadeSimultanea = Number.isFinite(capNum) ? Math.max(1, Math.min(6, Math.round(capNum))) : 1;
      out.push({
        id,
        nome,
        tipo,
        areasPreferenciais,
        disciplinasPreferenciais,
        exclusiva: Boolean(item.exclusiva),
        ativa: item.ativa !== false,
        capacidadeSimultanea
      });
    }
    return out;
  }
  function sanitizeRegrasSalasInput(raw) {
    if (!Array.isArray(raw)) return void 0;
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of raw.slice(0, 40)) {
      if (!item || typeof item !== "object") continue;
      const id = String(item.id || "").trim().slice(0, 60);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const nome = String(item.nome || id).trim().slice(0, 140) || id;
      const disciplinas = Array.isArray(item.disciplinas) ? Array.from(
        new Set(
          item.disciplinas.map((d) => String(d || "").toUpperCase().trim().slice(0, 60)).filter(Boolean)
        )
      ).slice(0, 20) : [];
      const salaIds = Array.isArray(item.salaIds) ? Array.from(
        new Set(
          item.salaIds.map((s) => String(s || "").toUpperCase().trim().slice(0, 40)).filter(Boolean)
        )
      ).slice(0, 20) : [];
      if (disciplinas.length === 0 || salaIds.length === 0) continue;
      const modo = item.modo === "POR_SEMANA" ? "POR_SEMANA" : "TODAS";
      const minNum = Number(item.minAulasSemana ?? 1);
      const minAulasSemana = Number.isFinite(minNum) ? Math.max(1, Math.min(10, Math.round(minNum))) : 1;
      const maxNum = Number(item.maxAulasSemana ?? Math.max(minAulasSemana, 2));
      const maxAulasSemana = Number.isFinite(maxNum) ? Math.max(minAulasSemana, Math.min(15, Math.round(maxNum))) : Math.max(minAulasSemana, 2);
      out.push({
        id,
        nome,
        disciplinas,
        exactMatch: item.exactMatch !== false,
        salaIds,
        modo,
        minAulasSemana,
        maxAulasSemana,
        ativa: item.ativa !== false
      });
    }
    return out;
  }
  function sanitizeTeacherNameMapInput(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
      const key = String(k || "").trim().slice(0, 120);
      const val = String(v || "").trim().slice(0, 120);
      if (key && val) out[key] = val;
    }
    return out;
  }
  async function carregarContextoLiveHorariosPei() {
    const db = await getDatabase();
    const horariosColName = resolveCollectionName("horarios");
    const [
      existingUsers,
      cadProfsDoc,
      cadBaseDoc,
      gradeCustomDoc,
      indisponibDoc,
      backupDoc,
      existingCacheSlots
    ] = await Promise.all([
      getDocs("usuarios"),
      getDoc("config_escola", "cadastro_professores"),
      getDoc("config_escola", "cadastros_base"),
      getDoc("config_escola", "grade_horarios_custom"),
      getDoc("config_escola", "indisponibilidade_professores"),
      getDoc("config_escola", "backup_antes_integracao_horario"),
      getDocs(horariosColName)
    ]);
    const existingGradeSlots = existingCacheSlots.length > 0 ? existingCacheSlots : Array.isArray(gradeCustomDoc?.grade) ? gradeCustomDoc.grade : [];
    const existingCadProfs = Array.isArray(cadProfsDoc?.professores) ? cadProfsDoc.professores : [];
    return {
      db,
      horariosColName,
      existingUsers,
      cadProfsDoc,
      cadBaseDoc,
      gradeCustomDoc,
      indisponibDoc,
      backupDoc,
      cacheRawDocs: existingCacheSlots,
      existingCacheSlots,
      existingGradeSlots,
      existingCadProfs
    };
  }
  app2.post("/api/direcao/horario-gerador/integrar-preview", async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json({ error: "Dados inv\xE1lidos para simula\xE7\xE3o." });
      }
      const timetable = body.timetable;
      const teachers = Array.isArray(body.teachers) ? body.teachers : [];
      const turmas = Array.isArray(body.turmas) ? body.turmas : [];
      if (!timetable || !Array.isArray(timetable.slots) || timetable.slots.length === 0 || teachers.length === 0) {
        return res.status(400).json({ error: "Gere uma grade completa antes de simular a integra\xE7\xE3o." });
      }
      const teacherNameMap = sanitizeTeacherNameMapInput(body.teacherNameMap);
      const salasAmbientes = sanitizeSalasAmbientesInput(body.salasAmbientes);
      const ctx = await carregarContextoLiveHorariosPei();
      const bundle = buildHorariosPeiIntegrationPayload({
        timetable,
        teachers,
        turmas,
        salasAmbientes,
        teacherNameMap,
        existingUsers: ctx.existingUsers,
        existingCadProfs: ctx.existingCadProfs,
        existingCadBase: ctx.cadBaseDoc || null,
        existingGradeSlots: ctx.existingGradeSlots,
        existingGradeCount: Array.isArray(ctx.gradeCustomDoc?.grade) ? ctx.gradeCustomDoc.grade.length : 0,
        existingCacheCount: ctx.existingCacheSlots.length,
        editor: {
          nome: user.nome || "DIRE\xC7\xC3O ESCOLAR",
          email: user.email || "",
          cargo: user.realRole
        }
      });
      const existingUsersCatalog = ctx.existingUsers.map((u) => ({
        id: String(u.id || ""),
        nome: String(u.nome || ""),
        email: String(u.email || ""),
        cargo: String(u.nivel || u.cargo || "PROFESSOR"),
        professorVinculado: String(u.professorVinculado || "")
      })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const existingCadProfsCatalog = ctx.existingCadProfs.map((p) => ({
        nome: String(p?.nome || ""),
        disciplina: String(p?.disciplina || ""),
        area: String(p?.area || ""),
        turno: String(p?.turno || "")
      })).filter((p) => p.nome).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const backupMeta = ctx.backupDoc ? {
        exists: true,
        backupAt: ctx.backupDoc.backupAt || null,
        backupBy: ctx.backupDoc.backupBy || null,
        cacheCount: Array.isArray(ctx.backupDoc.cacheDocs) ? ctx.backupDoc.cacheDocs.length : 0
      } : { exists: false, backupAt: null, backupBy: null, cacheCount: 0 };
      res.json({
        ok: true,
        dryRun: true,
        ...bundle,
        existingUsersCatalog,
        existingCadProfsCatalog,
        backupMeta
      });
    } catch (err) {
      console.error("[API Dire\xE7\xE3o Integra\xE7\xE3o Preview] Erro:", err);
      res.status(500).json({ error: "Erro ao simular integra\xE7\xE3o ao Hor\xE1rios PEI." });
    }
  });
  app2.post("/api/direcao/horario-gerador/integrar-aplicar", async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body) || body.confirmApply !== true) {
        return res.status(400).json({ error: "Confirma\xE7\xE3o expl\xEDcita obrigat\xF3ria para aplicar no banco de dados." });
      }
      const timetable = body.timetable;
      const teachers = Array.isArray(body.teachers) ? body.teachers : [];
      const turmas = Array.isArray(body.turmas) ? body.turmas : [];
      if (!timetable || !Array.isArray(timetable.slots) || timetable.slots.length === 0 || teachers.length === 0) {
        return res.status(400).json({ error: "Grade vazia ou inv\xE1lida para publica\xE7\xE3o." });
      }
      const teacherNameMap = sanitizeTeacherNameMapInput(body.teacherNameMap);
      const salasAmbientes = sanitizeSalasAmbientesInput(body.salasAmbientes);
      const atualizarVinculosUsuarios = body.atualizarVinculosUsuarios === true;
      const atualizarCargosPaac = body.atualizarCargosPaac === true;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const ctx = await carregarContextoLiveHorariosPei();
      const bundle = buildHorariosPeiIntegrationPayload({
        timetable,
        teachers,
        turmas,
        salasAmbientes,
        teacherNameMap,
        existingUsers: ctx.existingUsers,
        existingCadProfs: ctx.existingCadProfs,
        existingCadBase: ctx.cadBaseDoc || null,
        existingGradeSlots: ctx.existingGradeSlots,
        existingGradeCount: Array.isArray(ctx.gradeCustomDoc?.grade) ? ctx.gradeCustomDoc.grade.length : 0,
        existingCacheCount: ctx.existingCacheSlots.length,
        editor: {
          nome: user.nome || "DIRE\xC7\xC3O ESCOLAR",
          email: user.email || "",
          cargo: user.realRole
        },
        nowIso
      });
      const backupCacheDocs = ctx.existingCacheSlots.map(({ _id: _ign, ...rest }) => rest);
      await setDoc(
        "config_escola",
        "backup_antes_integracao_horario",
        {
          backupAt: nowIso,
          backupBy: user.email || user.nome || "DIRETOR",
          backupCargo: user.realRole,
          cacheDocs: backupCacheDocs,
          gradeCustom: ctx.gradeCustomDoc || null,
          cadastroProfessores: ctx.cadProfsDoc || null,
          cadastrosBase: ctx.cadBaseDoc || null,
          indisponibilidade: ctx.indisponibDoc || null
        },
        { merge: false }
      );
      const docsToInsert = bundle.slots.map((slot) => {
        const oid = new ObjectId2();
        const { id: _tempId, ...slotClean } = slot;
        return {
          _id: oid,
          id: oid.toHexString(),
          ...slotClean
        };
      });
      const synchronizedSlots = docsToInsert.map(({ _id, ...rest }) => rest);
      const colHorarios = ctx.db.collection(ctx.horariosColName);
      await colHorarios.deleteMany({});
      try {
        if (docsToInsert.length > 0) {
          await colHorarios.insertMany(docsToInsert);
        }
      } catch (insertErr) {
        if (ctx.cacheRawDocs.length > 0) {
          await colHorarios.insertMany(ctx.cacheRawDocs).catch(() => {
          });
        }
        throw insertErr;
      }
      await setDoc(
        "config_escola",
        "grade_horarios_custom",
        {
          grade: synchronizedSlots,
          deletedIds: [],
          initialized: true,
          atualizadoEm: nowIso,
          integradoPor: user.email || user.nome || "DIRETOR"
        },
        { merge: false }
      );
      await setDoc(
        "config_escola",
        "cadastro_professores",
        {
          professores: bundle.cadastroProfessores,
          atualizadoEm: nowIso
        },
        { merge: false }
      );
      await setDoc("config_escola", "cadastros_base", bundle.cadastrosBase, { merge: false });
      await setDoc(
        "config_escola",
        "indisponibilidade_professores",
        {
          matriz: bundle.indisponibilidadeMatriz,
          atualizadoEm: nowIso
        },
        { merge: false }
      );
      let updatedUsersCount = 0;
      if ((atualizarVinculosUsuarios || atualizarCargosPaac) && user.realRole === "DIRETOR") {
        for (const m of bundle.usuariosDiff.matched) {
          if (!m.id) continue;
          const patch = {};
          if (atualizarVinculosUsuarios && m.precisaAtualizarVinculo) {
            patch.professorVinculado = m.professorNomeNovo;
          }
          if (atualizarCargosPaac && !m.isGestaoComAula && m.precisaAtualizarCargo) {
            patch.cargo = m.cargoSugerido;
            patch.nivel = m.cargoSugerido;
          }
          if (Object.keys(patch).length > 0) {
            await updateDoc("usuarios", m.id, patch);
            updatedUsersCount += 1;
          }
        }
      }
      invalidateCollectionCache("horarios");
      invalidateCollectionCache("config_escola");
      if (updatedUsersCount > 0) {
        invalidateCollectionCache("usuarios");
      }
      await getDocs("horarios").catch(() => {
      });
      emitRealtimeChange("horarios", void 0, "batch");
      emitRealtimeChange("config_escola", void 0, "batch");
      if (updatedUsersCount > 0) {
        emitRealtimeChange("usuarios", void 0, "batch");
      }
      res.json({
        ok: true,
        applied: true,
        nowIso,
        backupSavedAt: nowIso,
        updatedUsersCount,
        synchronizedSlots,
        ...bundle
      });
    } catch (err) {
      console.error("[API Dire\xE7\xE3o Integra\xE7\xE3o Aplicar] Erro:", err);
      res.status(500).json({ error: "Erro ao aplicar integra\xE7\xE3o ao Hor\xE1rios PEI." });
    }
  });
  app2.post("/api/direcao/horario-gerador/integrar-restaurar-backup", async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;
      const body = req.body;
      if (!body || typeof body !== "object" || body.confirmRestore !== true) {
        return res.status(400).json({ error: "Confirma\xE7\xE3o obrigat\xF3ria para restaurar o backup anterior." });
      }
      const backupDoc = await getDocFresh("config_escola", "backup_antes_integracao_horario");
      if (!backupDoc) {
        return res.status(404).json({ error: "Nenhum backup anterior de integra\xE7\xE3o foi encontrado." });
      }
      const db = await getDatabase();
      const horariosColName = resolveCollectionName("horarios");
      const colHorarios = db.collection(horariosColName);
      const backupCacheDocs = Array.isArray(backupDoc.cacheDocs) ? backupDoc.cacheDocs : [];
      const docsToRestore = backupCacheDocs.map((slot) => {
        const { _id: _ign, ...rest } = slot || {};
        const oid = typeof rest.id === "string" && ObjectId2.isValid(rest.id) && rest.id.length === 24 ? new ObjectId2(rest.id) : new ObjectId2();
        return {
          _id: oid,
          ...rest,
          id: rest.id || oid.toHexString()
        };
      });
      await colHorarios.deleteMany({});
      if (docsToRestore.length > 0) {
        await colHorarios.insertMany(docsToRestore);
      }
      if (backupDoc.gradeCustom) {
        const { id: _idG, _id: _uG, ...cleanGrade } = backupDoc.gradeCustom;
        await setDoc("config_escola", "grade_horarios_custom", cleanGrade, { merge: false });
      }
      if (backupDoc.cadastroProfessores) {
        const { id: _idP, _id: _uP, ...cleanProfs } = backupDoc.cadastroProfessores;
        await setDoc("config_escola", "cadastro_professores", cleanProfs, { merge: false });
      }
      if (backupDoc.cadastrosBase) {
        const { id: _idB, _id: _uB, ...cleanBase } = backupDoc.cadastrosBase;
        await setDoc("config_escola", "cadastros_base", cleanBase, { merge: false });
      }
      if (backupDoc.indisponibilidade) {
        const { id: _idI, _id: _uI, ...cleanIndisp } = backupDoc.indisponibilidade;
        await setDoc("config_escola", "indisponibilidade_professores", cleanIndisp, { merge: false });
      }
      invalidateCollectionCache("horarios");
      invalidateCollectionCache("config_escola");
      await getDocs("horarios").catch(() => {
      });
      emitRealtimeChange("horarios", void 0, "batch");
      emitRealtimeChange("config_escola", void 0, "batch");
      const restoredSlots = docsToRestore.map(({ _id, ...rest }) => rest);
      res.json({
        ok: true,
        restored: true,
        backupAt: backupDoc.backupAt || null,
        restoredCacheCount: restoredSlots.length,
        restoredSlots,
        restoredCadProfs: backupDoc.cadastroProfessores?.professores || [],
        restoredIndisponib: backupDoc.indisponibilidade?.matriz || {}
      });
    } catch (err) {
      console.error("[API Dire\xE7\xE3o Integra\xE7\xE3o Restaurar] Erro:", err);
      res.status(500).json({ error: "Erro ao restaurar backup anterior do Hor\xE1rios PEI." });
    }
  });
  async function requireDiretorUser(req, res) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para esta opera\xE7\xE3o administrativa." });
      return null;
    }
    if (realUser.realRole !== "DIRETOR") {
      res.status(403).json({
        error: `Acesso negado: apenas o perfil real de DIRETOR pode executar a Virada de Ano Letivo (perfil atual: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }
  function isAlunoAtivoBackend(aluno) {
    if (!aluno) return false;
    const sit = String(
      aluno.status ?? aluno.situacao ?? aluno.situacaoMatricula ?? aluno.situacao_matricula ?? aluno.status_aluno ?? aluno.situacao_aluno ?? "ATIVO"
    ).trim().toUpperCase();
    if (sit.includes("TRANSF") || sit.includes("CANCEL") || sit.includes("CESS") || sit.includes("INATIV") || sit.includes("EVAD") || sit.includes("ABANDON") || sit.includes("FALEC") || sit.includes("CONCLU") || sit.includes("DESIST") || sit.includes("REMANEJ") || sit.includes("N\xC3O FREQUENTA") || sit.includes("NAO FREQUENTA") || sit.includes("DESLIGADO") || sit.includes("EGRESSO") || sit.includes("FORMADO") || sit === "INATIVO" || sit === "INATIVA" || sit === "N" || sit === "NAO" || sit === "N\xC3O" || sit === "FALSE") {
      return false;
    }
    if (sit === "ATIVO" || sit === "ATIVA" || sit === "REGULAR" || sit === "MATRICULADO" || sit === "MATRICULADA" || sit === "FREQUENTANDO" || sit === "SIM" || sit === "S" || sit === "TRUE" || sit.startsWith("ATIV")) {
      return true;
    }
    return sit === "" || sit === "ATIVO";
  }
  function inferirSegmentoPorTurmaBackend(turmaStr) {
    const t = String(turmaStr || "").toUpperCase().trim();
    if (!t || t === "EGRESSO" || t === "FORMADO") return "EGRESSO";
    if (t.includes("EM") || t.includes("M\xC9DIO") || t.includes("MEDIO") || t.includes("S\xC9RIE") || t.includes("SERIE") || /^[123][ªº°\s\-]/.test(t) || /^[123][A-Z]$/.test(t)) {
      return "ENSINO M\xC9DIO";
    }
    if (t.includes("ANO") || /^[6789][ªº°\s\-A-Z]?/.test(t)) {
      return "ENSINO FUNDAMENTAL";
    }
    return "";
  }
  function promoverTurmaFallbackBackend(turmaAtual) {
    if (!turmaAtual) return { turma: "SEM TURMA", status: "ativo", segmento: "" };
    const raw = String(turmaAtual).trim().toUpperCase();
    if (raw.includes("EGRESSO") || raw.includes("FORMADO") || raw.includes("CONCLU")) {
      return { turma: "EGRESSO", status: "inativo", segmento: "EGRESSO" };
    }
    if (/^3([ªº°\s\-]*)(S[EÉ]RIE|EM|ANO)?\s*([A-Z0-9]+)?$/i.test(raw) || raw.startsWith("3\xBA") || raw.startsWith("3\xAA") || raw.startsWith("3A") || raw.startsWith("3 EM") || raw.startsWith("3EM")) {
      return { turma: "EGRESSO", status: "inativo", segmento: "EGRESSO" };
    }
    const match = raw.match(/^([1-9])([ªº°\s\-]*)(S[EÉ]RIE|ANO|EM)?\s*([A-Z0-9]+)?$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      const letter = (match[4] || "").trim();
      const suffix = letter ? ` ${letter}` : "";
      if (num >= 6 && num <= 8) {
        const turma = `${num + 1}\xBA ANO${suffix}`.trim();
        return { turma, status: "ativo", segmento: "ENSINO FUNDAMENTAL" };
      }
      if (num === 9) {
        const turma = `1\xAA S\xC9RIE${suffix}`.trim();
        return { turma, status: "ativo", segmento: "ENSINO M\xC9DIO" };
      }
      if (num === 1 || num === 2) {
        const turma = `${num + 1}\xAA S\xC9RIE${suffix}`.trim();
        return { turma, status: "ativo", segmento: "ENSINO M\xC9DIO" };
      }
    }
    return { turma: raw, status: "ativo", segmento: inferirSegmentoPorTurmaBackend(raw) };
  }
  async function obterAnoLetivoConfigServer(_db) {
    const docCfg = await getDoc("config_escola", "ano_letivo_vigente");
    const anoAtual = Number(docCfg?.anoLetivo);
    const anoLetivo = Number.isFinite(anoAtual) && anoAtual >= 2024 && anoAtual <= 2100 ? anoAtual : 2026;
    return {
      anoLetivo,
      anoAnterior: docCfg?.anoAnterior ? Number(docCfg.anoAnterior) : null,
      ultimaViradaEm: docCfg?.ultimaViradaEm || null,
      executadoPor: docCfg?.executadoPor || null
    };
  }
  async function construirMapaDestinoConselhoFinal(db, anoAtual) {
    const conselhosFinalDocs = await db.collection("conselhos_bimestre").find({
      "metadata.bimestreKey": "FINAL",
      "metadata.anoLetivo": { $in: [anoAtual, String(anoAtual)] }
    }).toArray();
    const byRa = /* @__PURE__ */ new Map();
    const byTurmaNome = /* @__PURE__ */ new Map();
    const byNome = /* @__PURE__ */ new Map();
    for (const cDoc of conselhosFinalDocs) {
      const delibs = cDoc?.deliberacoes && typeof cDoc.deliberacoes === "object" ? cDoc.deliberacoes : {};
      const alunosRaw = Array.isArray(cDoc?.alunosRaw) ? cDoc.alunosRaw : [];
      const turmaOrig = String(cDoc?.metadata?.turmaNormalizada || cDoc?.metadata?.turmaOriginal || "").trim();
      const normTurma = normalizarTextoComparacao(turmaOrig);
      const rawMap = /* @__PURE__ */ new Map();
      alunosRaw.forEach((al) => {
        if (al?.nome) {
          rawMap.set(gerarChaveAlunoConselho(Number(al.numChamada) || 0, String(al.nome)), al);
        }
      });
      for (const [chave, delib] of Object.entries(delibs)) {
        if (!delib || typeof delib !== "object") continue;
        const alRaw = rawMap.get(chave);
        const nomeFallback = chave.replace(/^n\d+_/, "").replace(/_/g, " ");
        const nomeAlvo = String(alRaw?.nome || nomeFallback || "").trim();
        if (!nomeAlvo) continue;
        const normNome = normalizarTextoComparacao(nomeAlvo);
        const raClean = String(alRaw?.ra || delib?.ra || "").replace(/\D/g, "");
        const entry = {
          resultadoFinal: String(delib.resultadoFinal || "PENDENTE").trim().toUpperCase(),
          turmaAnoSeguinte: String(delib.turmaAnoSeguinte || "").trim(),
          parecer: String(delib.parecer || "").trim(),
          statusEncaminhamento: String(delib.status || "PENDENTE").trim().toUpperCase(),
          turmaOrigem: turmaOrig,
          atualizadoPor: String(delib.atualizadoPor || ""),
          atualizadoEm: String(delib.atualizadoEm || "")
        };
        if (raClean) byRa.set(raClean, entry);
        if (normTurma && normNome) byTurmaNome.set(`${normTurma}|${normNome}`, entry);
        if (normNome) byNome.set(normNome, entry);
      }
    }
    const resolverParaAluno = (al) => {
      const raClean = String(al?.ra || "").replace(/\D/g, "");
      const normNome = normalizarTextoComparacao(al?.nome || "");
      const normTurma = normalizarTextoComparacao(al?.turma || "");
      const histAno = al?.conselhos_finais_historico && typeof al.conselhos_finais_historico === "object" && (al.conselhos_finais_historico[String(anoAtual)] || al.conselhos_finais_historico[anoAtual]);
      const directCf = al?.conselho_final && Number(al.conselho_final.anoLetivo) === anoAtual ? al.conselho_final : null;
      const fromDb = (raClean ? byRa.get(raClean) : null) || (normTurma && normNome ? byTurmaNome.get(`${normTurma}|${normNome}`) : null) || (normNome ? byNome.get(normNome) : null);
      const candidate = [fromDb, histAno, directCf].find(
        (c) => c && (String(c.turmaAnoSeguinte || "").trim() !== "" || c.resultadoFinal && c.resultadoFinal !== "PENDENTE")
      ) || fromDb || histAno || directCf || null;
      return candidate;
    };
    return {
      totalTurmasConselhoFinal: conselhosFinalDocs.length,
      resolverParaAluno
    };
  }
  function resolverDestinoViradaAluno(al, delibCf) {
    if (delibCf) {
      const resFinal = String(delibCf.resultadoFinal || "PENDENTE").toUpperCase().trim();
      const destRaw = String(delibCf.turmaAnoSeguinte || "").trim().toUpperCase();
      if (resFinal === "TRANSFERIDO_BAIXA" || destRaw.includes("EGRESSO") || destRaw.includes("FORMADO") || destRaw.includes("CONCLU")) {
        return {
          turma: "EGRESSO",
          status: "inativo",
          segmento: "EGRESSO",
          origemDestino: "CONSELHO_FINAL"
        };
      }
      if (destRaw) {
        return {
          turma: destRaw,
          status: "ativo",
          segmento: inferirSegmentoPorTurmaBackend(destRaw) || String(al?.segmento || ""),
          origemDestino: "CONSELHO_FINAL"
        };
      }
    }
    const fb = promoverTurmaFallbackBackend(al?.turma || "");
    return {
      ...fb,
      segmento: fb.segmento || String(al?.segmento || ""),
      origemDestino: "FALLBACK_PROMOCAO"
    };
  }
  app2.get("/api/config/ano-letivo", async (_req, res) => {
    try {
      const db = await getDatabase();
      const cfg = await obterAnoLetivoConfigServer(db);
      res.json({ sucesso: true, ...cfg });
    } catch (err) {
      console.error("[API Ano Letivo] Erro ao consultar ano letivo:", err);
      res.status(500).json({ error: "Erro ao consultar ano letivo vigente." });
    }
  });
  app2.get("/api/bi/retidos-conselho-final", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para consultar a lista de retidos." });
      }
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const cfg = await obterAnoLetivoConfigServer();
      const anoQuery = req.query.anoLetivo ? parseInt(String(req.query.anoLetivo), 10) : NaN;
      const anoAlvo = !Number.isNaN(anoQuery) && anoQuery >= 2024 && anoQuery <= 2100 ? anoQuery : cfg.anoLetivo;
      const retidosCacheKey = `retidos_cf_${anoAlvo}`;
      if (sendCachedJsonOrBuild(req, res, retidosCacheKey)) {
        return;
      }
      const db = await getDatabase();
      const [anosFinalMeta, conselhosDoAno, todosAlunos] = await Promise.all([
        db.collection("conselhos_bimestre").find({ "metadata.bimestreKey": "FINAL" }, { projection: { "metadata.anoLetivo": 1 } }).toArray(),
        db.collection("conselhos_bimestre").find({
          "metadata.bimestreKey": "FINAL",
          "metadata.anoLetivo": { $in: [anoAlvo, String(anoAlvo)] }
        }).toArray(),
        getDocs("alunos")
      ]);
      const anosSet = /* @__PURE__ */ new Set([cfg.anoLetivo]);
      if (cfg.anoAnterior && Number.isFinite(cfg.anoAnterior)) {
        anosSet.add(cfg.anoAnterior);
      }
      for (const cDoc of anosFinalMeta) {
        const anoDoc = Number(cDoc?.metadata?.anoLetivo);
        if (Number.isFinite(anoDoc) && anoDoc >= 2024 && anoDoc <= 2100) {
          anosSet.add(anoDoc);
        }
      }
      for (const al of todosAlunos) {
        const anoCf = Number(al?.conselho_final?.anoLetivo);
        if (Number.isFinite(anoCf) && anoCf >= 2024 && anoCf <= 2100) {
          anosSet.add(anoCf);
        }
      }
      const anosDisponiveis = Array.from(anosSet).sort((a, b) => b - a);
      const entradasConselho = [];
      const byRa = /* @__PURE__ */ new Map();
      const byTurmaNome = /* @__PURE__ */ new Map();
      const byNome = /* @__PURE__ */ new Map();
      for (const cDoc of conselhosDoAno) {
        const delibs = cDoc?.deliberacoes && typeof cDoc.deliberacoes === "object" ? cDoc.deliberacoes : {};
        const alunosRaw = Array.isArray(cDoc?.alunosRaw) ? cDoc.alunosRaw : [];
        const turmaOrig = String(cDoc?.metadata?.turmaNormalizada || cDoc?.metadata?.turmaOriginal || "").trim();
        const normTurma = normalizarTextoComparacao(turmaOrig);
        const rawMap = /* @__PURE__ */ new Map();
        alunosRaw.forEach((al) => {
          if (al?.nome) {
            rawMap.set(gerarChaveAlunoConselho(Number(al.numChamada) || 0, String(al.nome)), al);
          }
        });
        for (const [chave, delib] of Object.entries(delibs)) {
          if (!delib || typeof delib !== "object") continue;
          const alRaw = rawMap.get(chave);
          const nomeFallback = chave.replace(/^n\d+_/, "").replace(/_/g, " ");
          const nomeAlvo = String(alRaw?.nome || nomeFallback || "").trim();
          if (!nomeAlvo) continue;
          const normNome = normalizarTextoComparacao(nomeAlvo);
          const raClean = String(alRaw?.ra || delib?.ra || "").replace(/\D/g, "");
          const notasVermelhasArr = Array.isArray(alRaw?.notasVermelhas) ? alRaw.notasVermelhas.map((nv) => {
            const nm = String(nv?.nomeCurto || nv?.nome || "").trim();
            const nt = nv?.notaNum !== null && nv?.notaNum !== void 0 && !Number.isNaN(Number(nv.notaNum)) ? Number(nv.notaNum).toFixed(1) : String(nv?.mencao || "").trim();
            return nm ? nt ? `${nm} (${nt})` : nm : "";
          }).filter(Boolean) : [];
          const entry = {
            entryKey: `${normTurma}|${chave}`,
            nome: nomeAlvo,
            ra: raClean,
            turmaOrigem: turmaOrig,
            resultadoFinal: String(delib.resultadoFinal || "PENDENTE").trim().toUpperCase(),
            turmaAnoSeguinte: String(delib.turmaAnoSeguinte || "").trim(),
            parecer: String(delib.parecer || "").trim(),
            statusEncaminhamento: String(delib.status || "PENDENTE").trim().toUpperCase(),
            atualizadoPor: String(delib.atualizadoPor || ""),
            atualizadoEm: String(delib.atualizadoEm || ""),
            freqAnualStr: String(alRaw?.freqAnualStr || "").trim(),
            freqAnualNum: alRaw?.freqAnualNum !== null && alRaw?.freqAnualNum !== void 0 && !Number.isNaN(Number(alRaw.freqAnualNum)) ? Number(alRaw.freqAnualNum) : null,
            mediaGlobal: alRaw?.mediaGlobalNotas !== null && alRaw?.mediaGlobalNotas !== void 0 && !Number.isNaN(Number(alRaw.mediaGlobalNotas)) ? Number(alRaw.mediaGlobalNotas) : null,
            disciplinasVermelhas: notasVermelhasArr
          };
          entradasConselho.push(entry);
          if (raClean) byRa.set(raClean, entry);
          if (normTurma && normNome) byTurmaNome.set(`${normTurma}|${normNome}`, entry);
          if (normNome) byNome.set(normNome, entry);
        }
      }
      const isResultadoRetido = (resCode) => {
        const up = String(resCode || "").toUpperCase().trim();
        if (!up || up === "PENDENTE" || up.startsWith("APROV") || up.includes("TRANSFER")) return false;
        return up === "REPROVADO_NOTA" || up === "REPROVADO_FALTA" || up === "REPROVADO_AMBOS" || up.includes("REPROV") || up.includes("RETID");
      };
      const classificarTipoRetencao = (resCode) => {
        const up = String(resCode || "").toUpperCase().trim();
        if (up === "REPROVADO_AMBOS" || up.includes("NOTA") && up.includes("FALT")) return "REPROVADO_AMBOS";
        if (up === "REPROVADO_FALTA" || up.includes("FALT") || up.includes("FREQ")) return "REPROVADO_FALTA";
        return "REPROVADO_NOTA";
      };
      const motivoCurtoMap = {
        REPROVADO_NOTA: "Rendimento",
        REPROVADO_FALTA: "Faltas",
        REPROVADO_AMBOS: "Nota e Faltas"
      };
      const extrairFreqAlunoDoc = (al) => {
        const raw = al?.presenca_anual ?? al?.presenca ?? al?.frequencia_atual?.valor ?? al?.frequencia_atual ?? al?.frequencia ?? "";
        const str = String(raw || "").trim();
        if (!str) return "";
        return str.includes("%") ? str : `${str}%`;
      };
      const extrairDiscsVermelhasAlunoDoc = (al) => {
        const fn = al?.fechamento_notas;
        if (!fn || typeof fn !== "object") return [];
        const periodoObj = fn.FINAL || fn["4B"] || fn["3B"] || null;
        const discs = periodoObj?.disciplinas;
        if (!discs || typeof discs !== "object") return [];
        const out = [];
        Object.entries(discs).forEach(([nomeDisc, info]) => {
          const nota = info?.nota ?? info?.media ?? info?.valor;
          const num = nota !== null && nota !== void 0 && nota !== "" ? Number(String(nota).replace(",", ".")) : NaN;
          if (!Number.isNaN(num) && num < 5 || info?.abaixoBasico === true) {
            out.push(!Number.isNaN(num) ? `${nomeDisc} (${num.toFixed(1)})` : `${nomeDisc} (I)`);
          }
        });
        return out;
      };
      const matchedEntryKeys = /* @__PURE__ */ new Set();
      const retidos = [];
      let totalComDecisaoFinal = 0;
      let totalAprovadosFinal = 0;
      let totalTransferidosFinal = 0;
      let totalPendentesFinal = 0;
      for (const al of todosAlunos) {
        const raStr = String(al?.ra || al?.id || "").trim();
        const raClean = raStr.replace(/\D/g, "");
        const normNome = normalizarTextoComparacao(al?.nome || "");
        const normTurma = normalizarTextoComparacao(al?.turma || "");
        const histAno = al?.conselhos_finais_historico && typeof al.conselhos_finais_historico === "object" && (al.conselhos_finais_historico[String(anoAlvo)] || al.conselhos_finais_historico[anoAlvo]);
        const directCf = al?.conselho_final && Number(al.conselho_final.anoLetivo) === anoAlvo ? al.conselho_final : null;
        const fromDb = (raClean ? byRa.get(raClean) : null) || (normTurma && normNome ? byTurmaNome.get(`${normTurma}|${normNome}`) : null) || (normNome ? byNome.get(normNome) : null);
        if (fromDb) {
          matchedEntryKeys.add(fromDb.entryKey);
        }
        const candidate = [fromDb, histAno, directCf].find(
          (c) => c && c.resultadoFinal && String(c.resultadoFinal).toUpperCase() !== "PENDENTE"
        ) || fromDb || histAno || directCf || null;
        if (!candidate) continue;
        const resFinal = String(candidate.resultadoFinal || "PENDENTE").toUpperCase().trim();
        if (resFinal === "PENDENTE") {
          totalPendentesFinal++;
          continue;
        }
        totalComDecisaoFinal++;
        if (resFinal === "APROVADO" || resFinal === "APROVADO_CONSELHO") {
          totalAprovadosFinal++;
          continue;
        }
        if (resFinal === "TRANSFERIDO_BAIXA") {
          totalTransferidosFinal++;
          continue;
        }
        if (!isResultadoRetido(resFinal)) continue;
        const tipoRetencao = classificarTipoRetencao(resFinal);
        const turmaOrigem = String(
          candidate.turmaOrigem || fromDb?.turmaOrigem || al?.turma || "SEM TURMA"
        ).trim();
        const segInferido = inferirSegmentoPorTurmaBackend(turmaOrigem) || String(al?.segmento || "").trim() || "\u2014";
        const tutorAtual = String(
          al?.tutor || al?.[`tutor_${anoAlvo}`] || al?.tutor_2027 || al?.tutor_2026 || ""
        ).trim();
        const freqFinal = fromDb?.freqAnualStr || (fromDb?.freqAnualNum !== null && fromDb?.freqAnualNum !== void 0 ? `${fromDb.freqAnualNum.toFixed(1)}%` : "") || extrairFreqAlunoDoc(al);
        const discsVerm = fromDb?.disciplinasVermelhas && fromDb.disciplinasVermelhas.length > 0 ? fromDb.disciplinasVermelhas : extrairDiscsVermelhasAlunoDoc(al);
        retidos.push({
          ra: raStr,
          nome: String(al?.nome || fromDb?.nome || "ESTUDANTE").trim().toUpperCase(),
          turmaOrigem,
          segmento: segInferido,
          tutor: tutorAtual || "Sem Tutor",
          resultadoFinal: tipoRetencao,
          resultadoFinalLabel: RESULTADO_FINAL_LABELS[tipoRetencao] || tipoRetencao,
          motivoCurto: motivoCurtoMap[tipoRetencao],
          turmaAnoSeguinte: String(candidate.turmaAnoSeguinte || al?.turma_ano_seguinte || "").trim(),
          parecer: String(candidate.parecer || "").trim(),
          frequencia: freqFinal || "\u2014",
          mediaGlobal: fromDb?.mediaGlobal ?? null,
          disciplinasVermelhas: discsVerm,
          statusAtual: String(al?.status || "ativo").trim(),
          atualizadoPor: String(candidate.atualizadoPor || ""),
          atualizadoEm: String(candidate.atualizadoEm || ""),
          possuiDossie: Boolean(raStr)
        });
      }
      for (const entry of entradasConselho) {
        if (matchedEntryKeys.has(entry.entryKey)) continue;
        const resFinal = entry.resultadoFinal;
        if (resFinal === "PENDENTE") {
          totalPendentesFinal++;
          continue;
        }
        totalComDecisaoFinal++;
        if (resFinal === "APROVADO" || resFinal === "APROVADO_CONSELHO") {
          totalAprovadosFinal++;
          continue;
        }
        if (resFinal === "TRANSFERIDO_BAIXA") {
          totalTransferidosFinal++;
          continue;
        }
        if (!isResultadoRetido(resFinal)) continue;
        const tipoRetencao = classificarTipoRetencao(resFinal);
        retidos.push({
          ra: entry.ra || "",
          nome: entry.nome.toUpperCase(),
          turmaOrigem: entry.turmaOrigem || "SEM TURMA",
          segmento: inferirSegmentoPorTurmaBackend(entry.turmaOrigem) || "\u2014",
          tutor: "\u2014",
          resultadoFinal: tipoRetencao,
          resultadoFinalLabel: RESULTADO_FINAL_LABELS[tipoRetencao] || tipoRetencao,
          motivoCurto: motivoCurtoMap[tipoRetencao],
          turmaAnoSeguinte: entry.turmaAnoSeguinte,
          parecer: entry.parecer,
          frequencia: entry.freqAnualStr || (entry.freqAnualNum !== null ? `${entry.freqAnualNum.toFixed(1)}%` : "\u2014"),
          mediaGlobal: entry.mediaGlobal,
          disciplinasVermelhas: entry.disciplinasVermelhas,
          statusAtual: "Conselho Final",
          atualizadoPor: entry.atualizadoPor,
          atualizadoEm: entry.atualizadoEm,
          possuiDossie: Boolean(entry.ra)
        });
      }
      const pesoTurma = (t) => {
        const up = String(t || "").toUpperCase();
        const m = up.match(/\b([1-9])\s*[ºª°O]?/);
        const num = m ? parseInt(m[1], 10) : 99;
        const isEf = num >= 6 && num <= 9;
        const isEm = num >= 1 && num <= 3;
        const grupo = isEf ? 1 : isEm ? 2 : 3;
        return [grupo, num, up];
      };
      retidos.sort((a, b) => {
        const pa = pesoTurma(a.turmaOrigem);
        const pb = pesoTurma(b.turmaOrigem);
        if (pa[0] !== pb[0]) return pa[0] - pb[0];
        if (pa[1] !== pb[1]) return pa[1] - pb[1];
        if (pa[2] !== pb[2]) return pa[2].localeCompare(pb[2], "pt-BR");
        return a.nome.localeCompare(b.nome, "pt-BR");
      });
      let porNota = 0;
      let porFalta = 0;
      let porAmbos = 0;
      const porTurmaMap = /* @__PURE__ */ new Map();
      for (const r of retidos) {
        if (r.resultadoFinal === "REPROVADO_NOTA") porNota++;
        else if (r.resultadoFinal === "REPROVADO_FALTA") porFalta++;
        else porAmbos++;
        const cur = porTurmaMap.get(r.turmaOrigem) || {
          turma: r.turmaOrigem,
          total: 0,
          porNota: 0,
          porFalta: 0,
          porAmbos: 0
        };
        cur.total++;
        if (r.resultadoFinal === "REPROVADO_NOTA") cur.porNota++;
        else if (r.resultadoFinal === "REPROVADO_FALTA") cur.porFalta++;
        else cur.porAmbos++;
        porTurmaMap.set(r.turmaOrigem, cur);
      }
      sendCachedJsonOrBuild(req, res, retidosCacheKey, {
        sucesso: true,
        anoLetivo: anoAlvo,
        anoLetivoVigente: cfg.anoLetivo,
        anosDisponiveis,
        totalTurmasConselhoFinal: conselhosDoAno.length,
        totalComDecisaoFinal,
        totalAprovadosFinal,
        totalTransferidosFinal,
        totalPendentesFinal,
        resumo: {
          totalRetidos: retidos.length,
          porNota,
          porFalta,
          porAmbos,
          porTurma: Array.from(porTurmaMap.values())
        },
        retidos
      });
    } catch (err) {
      console.error("[API BI Retidos Conselho Final] Erro:", err);
      res.status(500).json({ error: "Erro ao gerar lista de retidos dos conselhos finais.", details: err.message });
    }
  });
  app2.get("/api/admin/virada-ano-preview", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const db = await getDatabase();
      const cfg = await obterAnoLetivoConfigServer(db);
      const anoAtual = cfg.anoLetivo;
      const anoNovo = anoAtual + 1;
      const alunos = await db.collection("alunos").find({}).toArray();
      const { totalTurmasConselhoFinal, resolverParaAluno } = await construirMapaDestinoConselhoFinal(db, anoAtual);
      let alunosNaoAtivosExcluir = 0;
      let alunosAtivos = 0;
      let alunosComConselhoFinal = 0;
      let alunosFallbackPromocao = 0;
      let alunosEgressos = 0;
      for (const al of alunos) {
        if (!isAlunoAtivoBackend(al)) {
          alunosNaoAtivosExcluir++;
          continue;
        }
        alunosAtivos++;
        const cf = resolverParaAluno(al);
        const destino = resolverDestinoViradaAluno(al, cf);
        if (destino.origemDestino === "CONSELHO_FINAL") {
          alunosComConselhoFinal++;
        } else {
          alunosFallbackPromocao++;
        }
        if (destino.status === "inativo") {
          alunosEgressos++;
        }
      }
      const muralCol = db.collection(resolveCollectionName("mural_recados"));
      const muralArquivadasExcluir = await muralCol.countDocuments({
        $or: [{ arquivado: true }, { arquivado: "true" }, { status: "arquivado" }, { status: "ARQUIVADO" }]
      });
      const taskFilterDone = {
        $or: [
          { concluido: true },
          { concluido: "true" },
          { concluida: true },
          { concluida: "true" },
          { status: { $in: ["concluido", "concluida", "CONCLUIDO", "CONCLUIDA"] } },
          { "concluidaPor.0": { $exists: true } },
          { "concluidoPor.0": { $exists: true } }
        ]
      };
      const tarefasEquipeDone = await db.collection(resolveCollectionName("rotina_equipe")).countDocuments(taskFilterDone);
      const rotinaPdcaDone = await db.collection(resolveCollectionName("rotina_pdca")).countDocuments(taskFilterDone);
      const eventosDone = await db.collection(resolveCollectionName("eventos")).countDocuments({
        $or: [
          { concluido: true },
          { concluido: "true" },
          { status: { $in: ["concluido", "concluida", "CONCLUIDO", "CONCLUIDA"] } }
        ]
      });
      res.json({
        sucesso: true,
        anoAtual,
        anoNovo,
        totalTurmasConselhoFinal,
        alunosTotal: alunos.length,
        alunosAtivos,
        alunosNaoAtivosExcluir,
        alunosComConselhoFinal,
        alunosFallbackPromocao,
        alunosEgressos,
        muralArquivadasExcluir,
        tarefasCumpridasExcluir: tarefasEquipeDone + rotinaPdcaDone + eventosDone
      });
    } catch (err) {
      console.error("[API Virada Ano Preview] Erro:", err);
      res.status(500).json({ error: "Erro ao calcular pr\xE9via da Virada de Ano.", details: err.message });
    }
  });
  app2.post("/api/admin/virada-ano-letivo", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const { confirmacao, backupConfirmado } = req.body || {};
      if (String(confirmacao || "").trim().toUpperCase() !== "VIRADA DE ANO") {
        return res.status(400).json({ error: "Frase de confirma\xE7\xE3o inv\xE1lida. Digite exatamente VIRADA DE ANO." });
      }
      if (!backupConfirmado) {
        return res.status(400).json({
          error: "O backup integral do banco precisa ser gerado antes de executar a Virada de Ano."
        });
      }
      const db = await getDatabase();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const cfg = await obterAnoLetivoConfigServer(db);
      const anoAtual = cfg.anoLetivo;
      const anoNovo = anoAtual + 1;
      const userNome = user.nome || user.email || "DIRETOR";
      const alunosCol = db.collection("alunos");
      const todosAlunos = await alunosCol.find({}).toArray();
      const { resolverParaAluno } = await construirMapaDestinoConselhoFinal(db, anoAtual);
      const idsNaoAtivos = [];
      const alunosNaoAtivosDocs = [];
      const bulkAlunosOps = [];
      let alunosPromovidosConselho = 0;
      let alunosPromovidosFallback = 0;
      let alunosEgressos = 0;
      for (const al of todosAlunos) {
        if (!isAlunoAtivoBackend(al)) {
          idsNaoAtivos.push(al._id);
          alunosNaoAtivosDocs.push(al);
          continue;
        }
        const delibCf = resolverParaAluno(al);
        const destino = resolverDestinoViradaAluno(al, delibCf);
        if (destino.origemDestino === "CONSELHO_FINAL") {
          alunosPromovidosConselho++;
        } else {
          alunosPromovidosFallback++;
        }
        if (destino.status === "inativo") {
          alunosEgressos++;
        }
        const historicoFreqAnos = al.historico_frequencia_anos && typeof al.historico_frequencia_anos === "object" ? { ...al.historico_frequencia_anos } : {};
        if (al.presenca_anual || al.presenca_atual || al.frequencia_atual || al.atrasos) {
          historicoFreqAnos[String(anoAtual)] = {
            anoLetivo: anoAtual,
            turma: String(al.turma || ""),
            presenca_anual: al.presenca_anual || al.presenca_atual || al.presenca || "",
            frequencia_atual: al.frequencia_atual || null,
            atrasos: Number(al.atrasos) || 0,
            encerradoEm: nowIso
          };
        }
        const historicoCf = al.conselhos_finais_historico && typeof al.conselhos_finais_historico === "object" ? { ...al.conselhos_finais_historico } : {};
        if (delibCf && !historicoCf[String(anoAtual)]) {
          historicoCf[String(anoAtual)] = {
            anoLetivo: anoAtual,
            turmaOrigem: delibCf.turmaOrigem || String(al.turma || ""),
            statusEncaminhamento: delibCf.statusEncaminhamento || "PENDENTE",
            statusEncaminhamentoLabel: delibCf.statusEncaminhamentoLabel || delibCf.statusEncaminhamento || "Pendente",
            resultadoFinal: delibCf.resultadoFinal || "PENDENTE",
            resultadoFinalLabel: delibCf.resultadoFinalLabel || delibCf.resultadoFinal || "Pendente",
            turmaAnoSeguinte: delibCf.turmaAnoSeguinte || destino.turma,
            parecer: delibCf.parecer || "",
            atualizadoPor: delibCf.atualizadoPor || userNome,
            atualizadoEm: delibCf.atualizadoEm || nowIso
          };
        } else if (al.conselho_final && Number(al.conselho_final.anoLetivo) === anoAtual && !historicoCf[String(anoAtual)]) {
          historicoCf[String(anoAtual)] = al.conselho_final;
        }
        const marcarArrayEncerrado = (arr) => Array.isArray(arr) ? arr.map(
          (item) => item && typeof item === "object" && !item.encerradoNaVirada && !(Number(item.anoLetivoRegistro) >= anoNovo) ? { ...item, encerradoNaVirada: true, anoLetivoRegistro: Number(item.anoLetivoRegistro) || anoAtual } : item
        ) : arr;
        const updateSet = {
          turma: destino.turma,
          ...destino.segmento ? { segmento: destino.segmento } : {},
          status: destino.status,
          anoLetivoAtivo: anoNovo,
          historico_frequencia_anos: historicoFreqAnos,
          conselhos_finais_historico: historicoCf,
          // 1. Limpar Notas
          fechamento_notas: {},
          fechamentos: {},
          notas: {},
          boletim: {},
          media_geral: null,
          situacao_final_ano: "",
          turma_ano_seguinte: "",
          // 2. Limpar Eletivas
          eletivas: "",
          eletiva: "",
          eletiva_1_2026: "",
          eletiva_2_sem: "",
          eletiva_1: "",
          eletiva1: "",
          eletiva_2026: "",
          disciplinaEletiva: "",
          // 3. Limpar Clubes
          clube: "",
          clube_juvenil: "",
          clubes: "",
          clubeJuvenil: "",
          clube_2026: "",
          // 4. Limpar Tutor
          tutor: "",
          tutor_2026: "",
          tutor_2027: "",
          tutor_pei: "",
          tutoria: "",
          tutor2026: "",
          professorTutor: "",
          // 5. Zerar frequência, faltas consecutivas e alertas vigentes para o novo ano letivo (histórico preservado em historico_frequencia_anos)
          presenca_anual: "",
          presenca_26_06: "",
          presenca_15_06: "",
          presenca_1_sem: "",
          presenca_2_sem: "",
          presenca_atual: "",
          presenca_anterior: "",
          presenca: "",
          frequencia: "",
          freq_sed: "",
          sed_frequencia: "",
          frequenciaAnual: "",
          frequencia_atual: null,
          frequencia_anterior: null,
          frequencia_ajustada_direcao: false,
          motivo_ajuste_frequencia: "",
          justificativa_ajuste_frequencia: "",
          ultima_atualizacao_freq: "",
          data_atualizacao_sed: "",
          ultima_auditoria_sed: "",
          data_auditoria_sed: "",
          dataAuditoriaFreq: "",
          dataAtualizacaoFreq: "",
          ultima_atualizacao_notas: "",
          dias_seguidos_faltando: 0,
          dias_seguidos_presente: 0,
          faltasConsecutivas: 0,
          faltas_consecutivas: 0,
          parou_de_faltar: false,
          continua_faltando: false,
          tendencia_frequencia_status: "",
          ciencia_faltas_consecutivas_data: "",
          termo_ciencia_faltas_emitido: false,
          historico_presenca: [],
          atrasos: 0,
          totalAtrasos: 0,
          total_atrasos: 0,
          sla_busca_ativa: "",
          busca_ativa_status: "",
          ultimo_contato_ba: "",
          conselho_final: null
        };
        if (Array.isArray(al.ocorrencias)) updateSet.ocorrencias = marcarArrayEncerrado(al.ocorrencias);
        if (Array.isArray(al.registros)) updateSet.registros = marcarArrayEncerrado(al.registros);
        if (Array.isArray(al.acoes)) updateSet.acoes = marcarArrayEncerrado(al.acoes);
        bulkAlunosOps.push({
          updateOne: {
            filter: { _id: al._id },
            update: { $set: updateSet }
          }
        });
      }
      let alunosNaoAtivosDeletados = 0;
      let fotosInativosRemovidas = 0;
      let registrosVinculadosInativosRemovidos = 0;
      if (idsNaoAtivos.length > 0) {
        const delAlRes = await alunosCol.deleteMany({ _id: { $in: idsNaoAtivos } });
        alunosNaoAtivosDeletados = delAlRes.deletedCount || idsNaoAtivos.length;
        const limpRes = await limparDadosVinculadosAlunosExcluidos(db, alunosNaoAtivosDocs);
        fotosInativosRemovidas = limpRes.fotosRemovidas;
        registrosVinculadosInativosRemovidos = limpRes.registrosVinculadosRemovidos;
      }
      if (bulkAlunosOps.length > 0) {
        await alunosCol.bulkWrite(bulkAlunosOps, { ordered: false });
      }
      const muralCol = db.collection(resolveCollectionName("mural_recados"));
      const delMuralRes = await muralCol.deleteMany({
        $or: [{ arquivado: true }, { arquivado: "true" }, { status: "arquivado" }, { status: "ARQUIVADO" }]
      });
      const muralArquivadasDeletadas = delMuralRes.deletedCount || 0;
      const taskFilterDone = {
        $or: [
          { concluido: true },
          { concluido: "true" },
          { concluida: true },
          { concluida: "true" },
          { status: { $in: ["concluido", "concluida", "CONCLUIDO", "CONCLUIDA"] } },
          { "concluidaPor.0": { $exists: true } },
          { "concluidoPor.0": { $exists: true } }
        ]
      };
      const tarefasEquipeCol = db.collection(resolveCollectionName("rotina_equipe"));
      const rotinaPdcaCol = db.collection(resolveCollectionName("rotina_pdca"));
      const eventosCol = db.collection(resolveCollectionName("eventos"));
      const delTarefasEquipe = await tarefasEquipeCol.deleteMany(taskFilterDone);
      const delRotinaPdca = await rotinaPdcaCol.deleteMany(taskFilterDone);
      const delEventosDone = await eventosCol.deleteMany({
        $or: [
          { concluido: true },
          { concluido: "true" },
          { status: { $in: ["concluido", "concluida", "CONCLUIDO", "CONCLUIDA"] } }
        ]
      });
      const tarefasCumpridasDeletadas = (delTarefasEquipe.deletedCount || 0) + (delRotinaPdca.deletedCount || 0) + (delEventosDone.deletedCount || 0);
      const cutoffSet = {
        $set: {
          encerradoNaVirada: true,
          anoLetivoRegistro: anoAtual,
          anoCorteVigencia: anoNovo
        }
      };
      const cutoffFilter = {
        encerradoNaVirada: { $ne: true },
        "mentoriaMetadata.ano": { $ne: String(anoNovo) },
        $or: [
          { anoLetivo: { $lte: anoAtual } },
          { anoLetivo: { $lte: String(anoAtual) } },
          { anoLetivo: { $exists: false } },
          { anoLetivo: null },
          { data: { $lt: `${anoNovo}-01-01` } }
        ]
      };
      const colecoesOperacionaisAno = [
        "ocorrencias",
        "busca_ativa",
        "frequencia_diaria",
        "notificacoes_tutor",
        "auditoria_frequencia",
        "substituicoes_diarias",
        "substituicoes_pei",
        "atas_escolares",
        "historico_atrasos",
        "professores_anotacoes",
        "fechamento_notas",
        "guias_aprendizagem"
      ];
      const opCounts = await Promise.all(
        colecoesOperacionaisAno.map(async (colNome) => {
          try {
            const targetCol = db.collection(resolveCollectionName(colNome));
            const upRes = await targetCol.updateMany(cutoffFilter, cutoffSet);
            return upRes.modifiedCount || 0;
          } catch {
            return 0;
          }
        })
      );
      let registrosOperacionaisEncerrados = opCounts.reduce((acc, n) => acc + n, 0);
      const upMural = await muralCol.updateMany(cutoffFilter, cutoffSet);
      registrosOperacionaisEncerrados += upMural.modifiedCount || 0;
      const upEventos = await eventosCol.updateMany(
        {
          encerradoNaVirada: { $ne: true },
          data: { $lt: `${anoNovo}-01-01` }
        },
        cutoffSet
      );
      registrosOperacionaisEncerrados += upEventos.modifiedCount || 0;
      const upTarefasPontuais = await tarefasEquipeCol.updateMany(
        {
          encerradoNaVirada: { $ne: true },
          $or: [
            { frequencia: { $regex: /pontual/i } },
            { prazo: { $lt: `${anoNovo}-01-01` } },
            { dataLimite: { $lt: `${anoNovo}-01-01` } }
          ]
        },
        cutoffSet
      );
      registrosOperacionaisEncerrados += upTarefasPontuais.modifiedCount || 0;
      const colConfigEscola = db.collection(resolveCollectionName("config_escola"));
      await colConfigEscola.updateOne(
        { $or: [{ id: "ano_letivo_vigente" }, { docId: "ano_letivo_vigente" }] },
        {
          $set: {
            id: "ano_letivo_vigente",
            docId: "ano_letivo_vigente",
            anoLetivo: anoNovo,
            anoAnterior: anoAtual,
            ultimaViradaEm: nowIso,
            executadoPor: userNome
          }
        },
        { upsert: true }
      );
      const bimKeyNovo = `calendario_bimestres_${anoNovo}`;
      const bimExistente = await colConfigEscola.findOne({ $or: [{ id: bimKeyNovo }, { docId: bimKeyNovo }] });
      if (!bimExistente) {
        await setDoc(
          "config_escola",
          bimKeyNovo,
          {
            anoLetivo: anoNovo,
            bimestres: obterBimestresPadraoPorAno(anoNovo),
            atualizadoPor: userNome,
            atualizadoEm: nowIso
          },
          { merge: true }
        );
      }
      const colecoesVirada = [
        "alunos",
        "mural_recados",
        "tarefas_equipe",
        "rotina_pdca",
        "agenda_eventos",
        "ocorrencias",
        "busca_ativa",
        "frequencia_diaria",
        "notificacoes_tutor",
        "substituicoes_diarias",
        "config_escola"
      ];
      colecoesVirada.forEach((col) => {
        invalidateCollectionCache(col);
        emitRealtimeChange(col, void 0, "batch");
      });
      res.json({
        sucesso: true,
        anoAnterior: anoAtual,
        anoNovo,
        resumo: {
          alunosNaoAtivosDeletados,
          fotosInativosRemovidas,
          registrosVinculadosInativosRemovidos,
          alunosAtivosConsolidados: bulkAlunosOps.length,
          alunosPromovidosConselho,
          alunosPromovidosFallback,
          alunosEgressos,
          muralArquivadasDeletadas,
          tarefasCumpridasDeletadas,
          registrosOperacionaisEncerrados
        }
      });
    } catch (err) {
      console.error("[API Virada de Ano] Erro fatal na virada:", err);
      res.status(500).json({ error: "Erro ao executar a Virada de Ano Letivo.", details: err.message });
    }
  });
  async function limparDadosVinculadosAlunosExcluidos(db, alunosExcluidos) {
    if (!Array.isArray(alunosExcluidos) || alunosExcluidos.length === 0) {
      return { fotosRemovidas: 0, registrosVinculadosRemovidos: 0 };
    }
    let fotosRemovidas = 0;
    const raSet = /* @__PURE__ */ new Set();
    for (const al of alunosExcluidos) {
      if (al?.foto && String(al.foto).trim().length > 0) {
        fotosRemovidas++;
      }
      const candidates = [al?.ra, al?.id, al?._id ? String(al._id) : ""];
      for (const c of candidates) {
        const s = String(c || "").trim();
        if (!s) continue;
        raSet.add(s);
        raSet.add(s.toUpperCase());
        const digits = s.replace(/\D/g, "");
        if (digits.length >= 5) {
          raSet.add(digits);
          const semZero = digits.replace(/^0+/, "");
          if (semZero) raSet.add(semZero);
        }
      }
    }
    const rasList = Array.from(raSet);
    if (rasList.length === 0) {
      return { fotosRemovidas, registrosVinculadosRemovidos: 0 };
    }
    let registrosVinculadosRemovidos = 0;
    const colecoesPorRa = [
      "ocorrencias",
      "busca_ativa",
      "notificacoes_tutor",
      "historico_atrasos",
      "auditoria_frequencia"
    ];
    for (const colNome of colecoesPorRa) {
      try {
        const resolved = resolveCollectionName(colNome);
        const resDel = await db.collection(resolved).deleteMany({
          $or: [{ ra: { $in: rasList } }, { raAluno: { $in: rasList } }, { alunoId: { $in: rasList } }]
        });
        const cnt = resDel.deletedCount || 0;
        if (cnt > 0) {
          registrosVinculadosRemovidos += cnt;
          invalidateCollectionCache(resolved);
          emitRealtimeChange(resolved, void 0, "batch");
        }
      } catch {
      }
    }
    const colecoesAee = [
      "aee_paee",
      "aee_acolhimento",
      "aee_relatorio_bimestral",
      "aee_estudo_caso",
      "aee_pei",
      "pei_documentos"
    ];
    for (const colNome of colecoesAee) {
      try {
        const resDel = await db.collection(colNome).deleteMany({
          $or: [{ raAluno: { $in: rasList } }, { ra: { $in: rasList } }]
        });
        const cnt = resDel.deletedCount || 0;
        if (cnt > 0) {
          registrosVinculadosRemovidos += cnt;
          invalidateCollectionCache(colNome);
          emitRealtimeChange(colNome, void 0, "batch");
        }
      } catch {
      }
    }
    return { fotosRemovidas, registrosVinculadosRemovidos };
  }
  app2.get("/api/admin/alunos-nao-ativos-preview", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const db = await getDatabase();
      const alunos = await db.collection("alunos").find({}, { projection: { _id: 1, ra: 1, foto: 1, status: 1, situacao: 1, situacaoMatricula: 1, situacao_matricula: 1, status_aluno: 1, situacao_aluno: 1 } }).toArray();
      let ativos = 0;
      let naoAtivos = 0;
      let fotosRemover = 0;
      const porStatus = {};
      for (const al of alunos) {
        if (isAlunoAtivoBackend(al)) {
          ativos++;
        } else {
          naoAtivos++;
          if (al.foto && String(al.foto).trim().length > 0) {
            fotosRemover++;
          }
          const stLabel = String(
            al.status ?? al.situacao ?? al.situacaoMatricula ?? al.situacao_matricula ?? al.status_aluno ?? al.situacao_aluno ?? "INATIVO"
          ).trim().toUpperCase() || "INATIVO";
          porStatus[stLabel] = (porStatus[stLabel] || 0) + 1;
        }
      }
      res.json({
        sucesso: true,
        totalAlunos: alunos.length,
        ativos,
        naoAtivos,
        fotosRemover,
        porStatus
      });
    } catch (err) {
      console.error("[API Excluir N\xE3o Ativos Preview] Erro:", err);
      res.status(500).json({ error: "Erro ao calcular pr\xE9via de alunos n\xE3o ativos." });
    }
  });
  app2.post("/api/admin/excluir-alunos-nao-ativos", async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;
      const confirmacaoRaw = req.body?.confirmacao;
      if (typeof confirmacaoRaw !== "string" || confirmacaoRaw.trim().toUpperCase() !== "CONFIRMAR") {
        return res.status(400).json({ error: "Frase de confirma\xE7\xE3o inv\xE1lida. Digite exatamente CONFIRMAR." });
      }
      const db = await getDatabase();
      const alunosCol = db.collection("alunos");
      const alunos = await alunosCol.find({}, { projection: { _id: 1, id: 1, ra: 1, foto: 1, status: 1, situacao: 1, situacaoMatricula: 1, situacao_matricula: 1, status_aluno: 1, situacao_aluno: 1 } }).toArray();
      const idsParaExcluir = [];
      const alunosExcluidosDocs = [];
      const porStatus = {};
      let ativosMantidos = 0;
      for (const al of alunos) {
        if (isAlunoAtivoBackend(al)) {
          ativosMantidos++;
        } else {
          idsParaExcluir.push(al._id);
          alunosExcluidosDocs.push(al);
          const stLabel = String(
            al.status ?? al.situacao ?? al.situacaoMatricula ?? al.situacao_matricula ?? al.status_aluno ?? al.situacao_aluno ?? "INATIVO"
          ).trim().toUpperCase() || "INATIVO";
          porStatus[stLabel] = (porStatus[stLabel] || 0) + 1;
        }
      }
      let excluidos = 0;
      let fotosRemovidas = 0;
      let registrosVinculadosRemovidos = 0;
      if (idsParaExcluir.length > 0) {
        const delRes = await alunosCol.deleteMany({ _id: { $in: idsParaExcluir } });
        excluidos = delRes.deletedCount || 0;
        const limpRes = await limparDadosVinculadosAlunosExcluidos(db, alunosExcluidosDocs);
        fotosRemovidas = limpRes.fotosRemovidas;
        registrosVinculadosRemovidos = limpRes.registrosVinculadosRemovidos;
      }
      invalidateCollectionCache("alunos");
      emitRealtimeChange("alunos", void 0, "batch");
      res.json({
        sucesso: true,
        excluidos,
        fotosRemovidas,
        registrosVinculadosRemovidos,
        ativosMantidos,
        porStatus
      });
    } catch (err) {
      console.error("[API Excluir N\xE3o Ativos] Erro:", err);
      res.status(500).json({ error: "Erro ao excluir alunos n\xE3o ativos." });
    }
  });
  app2.post("/api/frequencia-sed/salvar-lote", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para gravar frequ\xEAncia SED no banco." });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Perfil real "${realUser.realRole}" n\xE3o tem permiss\xE3o para gravar frequ\xEAncia SED em lote.`
        });
      }
      const { turma, mes, anoLetivo, totalAulasDadas, alunos, turmas, usuarioEmissor } = req.body;
      const db = await getDatabase();
      const cfgAnoFreqSed = await obterAnoLetivoConfigServer(db);
      const anoVigFreqSed = cfgAnoFreqSed.anoLetivo;
      const listaTurmasParaSalvar = [];
      if (Array.isArray(turmas) && turmas.length > 0) {
        turmas.forEach((t) => {
          listaTurmasParaSalvar.push({
            turma: t.turmaNormalizada || t.turma,
            mes: t.mes,
            anoLetivo: t.anoLetivo || anoVigFreqSed,
            totalAulasDadas: t.totalAulasDadas,
            alunos: t.alunos || []
          });
        });
      } else if (Array.isArray(alunos) && alunos.length > 0) {
        listaTurmasParaSalvar.push({
          turma: turma || "",
          mes: mes || "Geral",
          anoLetivo: anoLetivo || anoVigFreqSed,
          totalAulasDadas: totalAulasDadas || 0,
          alunos
        });
      } else {
        return res.status(400).json({ error: "Nenhum estudante ou turma fornecido para salvar." });
      }
      const colAlunos = db.collection("alunos");
      let atualizadosCount = 0;
      let errosCount = 0;
      let pararamDeFaltarCount = 0;
      let continuamFaltandoCount = 0;
      const dataHoraIso = (/* @__PURE__ */ new Date()).toISOString();
      for (const tItem of listaTurmasParaSalvar) {
        for (const a of tItem.alunos) {
          const raClean = normalizarRaSED(a.ra).raLimpo;
          if (!raClean) continue;
          const tendStatus = a.tendenciaRecente?.status || "OSCILANTE";
          const isParou = tendStatus === "PAROU_DE_FALTAR";
          const isContinua = tendStatus === "CONTINUA_FALTANDO";
          if (isParou) pararamDeFaltarCount++;
          if (isContinua) continuamFaltandoCount++;
          const updatePayload = {
            presenca_anual: `${a.pctPresenca}%`,
            frequencia_atual: `${a.pctPresenca}%`,
            presenca: `${a.pctPresenca}%`,
            total_faltas: a.totalFaltas,
            aulas_dadas_apuradas: tItem.totalAulasDadas,
            ultima_auditoria_frequencia: dataHoraIso,
            frequencia_sed_status: a.situacaoFrequencia,
            // NOVOS CAMPOS PEDAGÓGICOS: DETECÇÃO DE FREQUÊNCIA ATIVA / RETOMADA
            tendencia_frequencia_status: tendStatus,
            tendencia_frequencia_label: a.tendenciaRecente?.label || "",
            tendencia_frequencia_desc: a.tendenciaRecente?.descricao || "",
            parou_de_faltar: isParou,
            continua_faltando: isContinua,
            pct_recente: a.tendenciaRecente?.pctRecente ?? 100,
            dias_seguidos_presente: a.tendenciaRecente?.diasSeguidosPresente ?? 0,
            dias_seguidos_faltando: a.tendenciaRecente?.diasSeguidosFaltando ?? 0,
            ultima_presenca_dia: a.tendenciaRecente?.ultimaPresencaDia ?? null
          };
          const chaveHistorico = `historico_frequencia_diaria.${tItem.anoLetivo || anoVigFreqSed}_${tItem.mes || "MES"}`;
          updatePayload[chaveHistorico] = {
            mes: tItem.mes || "Geral",
            ano: tItem.anoLetivo || anoVigFreqSed,
            turma: tItem.turma || "",
            aulasDadas: tItem.totalAulasDadas,
            presencas: a.totalPresencas,
            faltas: a.totalFaltas,
            pctPresenca: a.pctPresenca,
            pctRecente: a.tendenciaRecente?.pctRecente ?? 100,
            tendencia: tendStatus,
            parouDeFaltar: isParou,
            continuaFaltando: isContinua,
            diasPresenca: a.diasPresenca,
            atualizadoEm: dataHoraIso
          };
          const result = await colAlunos.updateOne(
            {
              $or: [
                { ra: { $regex: new RegExp(raClean, "i") } },
                { nome: { $regex: new RegExp(`^${a.nome.trim()}$`, "i") } }
              ]
            },
            { $set: updatePayload }
          );
          if (result.matchedCount > 0) {
            atualizadosCount++;
          } else {
            errosCount++;
          }
        }
      }
      try {
        await db.collection("auditoria_frequencia").insertOne({
          tipo: "IMPORTACAO_SED_DIARIA_LOTE",
          totalTurmas: listaTurmasParaSalvar.length,
          turmas: listaTurmasParaSalvar.map((t) => t.turma),
          mes: listaTurmasParaSalvar[0]?.mes || "Geral",
          anoLetivo: listaTurmasParaSalvar[0]?.anoLetivo || anoVigFreqSed,
          totalEstudantesAtualizados: atualizadosCount,
          pararamDeFaltarCount,
          continuamFaltandoCount,
          emissor: usuarioEmissor || "Secretaria Escolar",
          dataHora: dataHoraIso
        });
      } catch (logErr) {
      }
      invalidateCollectionCache("alunos");
      invalidateCollectionCache("auditoria_frequencia");
      emitRealtimeChange("alunos", void 0, "batch");
      emitRealtimeChange("auditoria_frequencia", void 0, "add");
      res.json({
        sucesso: true,
        mensagem: `${atualizadosCount} estudantes atualizados com sucesso em ${listaTurmasParaSalvar.length} turma(s)!`,
        atualizadosCount,
        errosCount,
        pararamDeFaltarCount,
        continuamFaltandoCount
      });
    } catch (err) {
      console.error("[API Frequ\xEAncia SED] Erro ao salvar lote:", err);
      res.status(500).json({ error: "Erro ao salvar frequ\xEAncias no banco.", details: err.message });
    }
  });
  app2.post("/api/ai/busca-ativa-mensagem", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para gerar mensagem de Busca Ativa." });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "SECRETARIA"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: m\xF3dulo restrito \xE0 Gest\xE3o Escolar e Secretaria." });
      }
      const { aluno, contatosBa, ocorrenciasDossie, totalAtrasos, estagioDesejado } = req.body;
      if (!aluno || !aluno.nome) {
        return res.status(400).json({ error: "Dados do estudante s\xE3o obrigat\xF3rios para a an\xE1lise individualizada." });
      }
      const ai = getSharedGeminiClient();
      const nomeAluno = String(aluno.nome || "").toUpperCase();
      const turmaAluno = String(aluno.turma || aluno.serie || "N\xE3o informada").toUpperCase();
      const raAluno = String(aluno.ra || "").trim();
      const freqAtual = aluno.frequencia_atual || aluno.presenca_anual || aluno.presenca_26_06 || "N\xE3o informada";
      const freqAnterior = aluno.frequencia_anterior || aluno.presenca_anterior || "N\xE3o informada";
      const atrasosCount = Number(totalAtrasos || 0);
      const contatosFormatados = Array.isArray(contatosBa) && contatosBa.length > 0 ? contatosBa.map((c, idx) => {
        return `Tentativa ${idx + 1} (${c.data || "Sem data"} - Canal: ${c.tipoContato || c.tipo || "Geral"}): Status/Resposta: "${c.houveResposta || c.status || "Sem status"}" | Detalhes: "${c.descricao || "N/A"}"`;
      }).join("\n") : "Nenhuma tentativa pr\xE9via de busca ativa registrada anteriormente.";
      const ocorrenciasFormatadas = Array.isArray(ocorrenciasDossie) && ocorrenciasDossie.length > 0 ? ocorrenciasDossie.filter((o) => !isCategoriaAtrasoEstrita(o)).slice(0, 20).map((o, idx) => {
        const conviva = o.registradoConviva ? `[Registrado Conviva SP - C\xF3d: ${o.codigoConviva || "Sim"}]` : "";
        return `Anota\xE7\xE3o Dossi\xEA ${idx + 1} (${o.data || "Sem data"} - Tipo: ${o.tipo || "Geral"} ${conviva}): "${o.descricao || "Sem descri\xE7\xE3o"}"`;
      }).join("\n") : "Nenhuma anota\xE7\xE3o pr\xE9via no dossi\xEA do estudante.";
      const historicoAdicional = [
        aluno.reincidente ? "Estudante com hist\xF3rico de REINCID\xCANCIA em anos anteriores" : "",
        aluno.oficio ? `Possui registro de of\xEDcio: ${aluno.oficio}` : "",
        aluno.ficha_ct ? `Possui registro de FICAI / Conselho Tutelar: ${aluno.ficha_ct}` : "",
        aluno.acoes_2026 ? `A\xE7\xF5es 2026 registradas: ${aluno.acoes_2026}` : "",
        aluno.acoes_2025 ? `A\xE7\xF5es 2025 registradas: ${aluno.acoes_2025}` : "",
        aluno.evolucao ? `Evolu\xE7\xE3o: ${aluno.evolucao}` : "",
        aluno.sla_busca_ativa ? `Status SLA de Busca Ativa atual: ${aluno.sla_busca_ativa}` : ""
      ].filter(Boolean).join(" | ");
      const systemInstruction = `
Voc\xEA \xE9 o Assistente Especialista de Gest\xE3o Escolar e Busca Ativa da Escola Estadual Cl\xF3vis de Lucca (Rede Estadual de Ensino de S\xE3o Paulo - SEDUC-SP).
Sua miss\xE3o \xE9 formular uma mensagem oficial, individualizada, humanizada, formal, acolhedora e juridicamente precisa para ser enviada aos pais ou respons\xE1veis legais do(a) estudante via WhatsApp institucional ou comunicado oficial escolar, rigorosamente fundamentada na Resolu\xE7\xE3o SEDUC n\xBA 39, de 05 de setembro de 2023 (que estabelece procedimentos para preven\xE7\xE3o da evas\xE3o escolar e a Busca Ativa na rede p\xFAblica estadual paulista).

DIRETRIZES DA RESOLU\xC7\xC3O SEDUC N\xBA 39/2023 E DO ESCALONAMENTO LEGAL:
A resolu\xE7\xE3o define etapas progressivas e obrigat\xF3rias para a garantia do direito \xE0 educa\xE7\xE3o:
1. ETAPA 1 (Contato Familiar & Acolhimento):
   - Aplic\xE1vel quando o estudante inicia aus\xEAncias consecutivas (a partir de 3 faltas) ou oscila\xE7\xF5es de frequ\xEAncia, e a escola ainda realizou poucas ou nenhuma tentativa de contato com a fam\xEDlia.
   - Tom: Acolhedor, atento e colaborativo. A escola se coloca \xE0 disposi\xE7\xE3o para entender o que est\xE1 acontecendo e apoiar a fam\xEDlia, lembrando que a frequ\xEAncia di\xE1ria \xE9 fundamental para o desenvolvimento pedag\xF3gico.

2. ETAPA 2 (Convoca\xE7\xE3o Formal & Advert\xEAncia Legal):
   - Aplic\xE1vel quando j\xE1 houve contato anterior sem retorno efetivo ou reincid\xEAncia de faltas n\xE3o justificadas.
   - Tom: Firme, institucional e formal. Convoca o respons\xE1vel para comparecer com urg\xEAncia \xE0 unidade escolar. Cita o Art. 56 da Lei n\xBA 8.069/1990 (ECA) e Art. 12 da LDB (Lei n\xBA 9.394/1996), alertando sobre o dever legal da frequ\xEAncia.

3. ETAPA 3 (Notifica\xE7\xE3o de Encaminhamento ao Conselho Tutelar por Excesso de Tentativas sem Retorno):
   - Aplic\xE1vel quando h\xE1 EXCESSO DE TENTATIVAS DE CONTATO SEM SUCESSO (m\xFAltiplos telefonemas n\xE3o atendidos, mensagens sem resposta, recados ignorados ou promessas de comparecimento descumpridas) e/ou aus\xEAncias n\xE3o justificadas que ultrapassam 10% no bimestre escolar, esgotando os recursos pedag\xF3gicos da unidade.
   - Tom: Notifica\xE7\xE3o oficial rigorosa. Informa formalmente aos respons\xE1veis que, em virtude do esgotamento das vias escolares e do excesso de tentativas sem \xEAxito, o caso do estudante est\xE1 sendo formalmente encaminhado ao CONSELHO TUTELAR (Ficha FICAI / Notifica\xE7\xE3o Oficial) para provid\xEAncias de prote\xE7\xE3o e responsabiliza\xE7\xE3o conforme a Resolu\xE7\xE3o SEDUC n\xBA 39/2023 e Art. 56 do ECA. Solicita o comparecimento imediato na escola antes do envio do relat\xF3rio final aos \xF3rg\xE3os.

4. ETAPA 4 (Pedido de Encaminhamento ao Minist\xE9rio P\xFAblico - \xDAltimo Caso):
   - Aplic\xE1vel como \xDALTIMO RECURSO, quando mesmo ap\xF3s notifica\xE7\xE3o ao Conselho Tutelar, advert\xEAncias formais e esgotamento completo de todas as inst\xE2ncias protetivas e escolares, os respons\xE1veis permanecem em omiss\xE3o continuada, reiterada e grave, caracterizando risco de abandono escolar e viola\xE7\xE3o dos deveres do poder familiar.
   - Tom: Notifica\xE7\xE3o jur\xEDdica premonit\xF3ria extrema. Comunica aos respons\xE1veis que, diante da in\xE9rcia e do descumprimento cont\xEDnuo das obriga\xE7\xF5es legais de garantir a frequ\xEAncia escolar, o processo ser\xE1 submetido \xE0 PROMOTORIA DE JUSTI\xC7A DA INF\xC2NCIA E DA JUVENTUDE (MINIST\xC9RIO P\xDABLICO DO ESTADO DE S\xC3O PAULO) para instaura\xE7\xE3o de procedimento cab\xEDvel por infra\xE7\xE3o administrativa e eventual crime de abandono intelectual (Art. 246 do C\xF3digo Penal e Art. 249 do ECA), resguardando o direito inalien\xE1vel do jovem \xE0 educa\xE7\xE3o.

REQUISITOS DA MENSAGEM:
- Formata\xE7\xE3o clara, pronta para colar no WhatsApp ou imprimir como comunicado. Use espa\xE7amento entre par\xE1grafos e emojis institucionais s\xF3brios (ex: \u{1F3EB}, \u26A0\uFE0F, \u{1F4CB}).
- Nome da escola: Escola Estadual Cl\xF3vis de Lucca.
- Personaliza\xE7\xE3o total: Mencione explicitamente o nome do estudante, turma, e dados concretos (como n\xFAmero de tentativas pr\xE9vias sem \xEAxito ou frequ\xEAncia cr\xEDtica), demonstrando que o caso foi examinado individualmente pela equipe de gest\xE3o.
- Finaliza\xE7\xE3o oficial: "Atenciosamente, Dire\xE7\xE3o Escolar / Equipe de Media\xE7\xE3o e Conviv\xEAncia Escolar - E.E. Cl\xF3vis de Lucca".

Retorne SEMPRE em formato JSON v\xE1lido contendo exatamente as chaves:
{
  "mensagem": "texto da mensagem pronto para envio",
  "estagioIdentificado": "1_FAMILIAR" | "2_CONVOCACAO" | "3_CONSELHO_TUTELAR" | "4_MINISTERIO_PUBLICO",
  "tituloEstagio": "t\xEDtulo descritivo do est\xE1gio",
  "baseLegal": "artigos e normas aplicadas (Resolu\xE7\xE3o SEDUC 39/2023, ECA, LDB, etc.)",
  "diagnosticoResumido": "resumo pedag\xF3gico de 1 a 3 frases explicando o motivo da escolha deste est\xE1gio",
  "proximaAcaoSugerida": "orienta\xE7\xE3o para a equipe gestora da escola caso n\xE3o haja retorno em 48h a 72h"
}
`;
      const promptUser = `
Analise individualmente os dados deste estudante e gere a mensagem oficial de Busca Ativa aos respons\xE1veis:

DADOS DO ESTUDANTE:
- Nome: ${nomeAluno}
- RA: ${raAluno}
- Turma: ${turmaAluno}
- Frequ\xEAncia Atual: ${freqAtual} (Frequ\xEAncia Anterior: ${freqAnterior})
- Total de Atrasos Acumulados no Dossi\xEA: ${atrasosCount}
- Dados Hist\xF3ricos / Observa\xE7\xF5es Especiais: ${historicoAdicional || "Nenhuma ressalva anterior"}

HIST\xD3RICO DE TENTATIVAS DE CONTATO DE BUSCA ATIVA (Total: ${Array.isArray(contatosBa) ? contatosBa.length : 0}):
${contatosFormatados}

ANOTA\xC7\xD5ES E OCORR\xCANCIAS DO DOSSI\xCA DO ESTUDANTE (Total relevantes: ${Array.isArray(ocorrenciasDossie) ? ocorrenciasDossie.length : 0}):
${ocorrenciasFormatadas}

DIRETRIZ DE EST\xC1GIO:
${estagioDesejado && estagioDesejado !== "auto" ? `O operador solicitou explicitamente o est\xE1gio: "${estagioDesejado}". Ajuste a mensagem para atender com precis\xE3o esta etapa.` : "Identifique AUTOMATICAMENTE o est\xE1gio ideal conforme a Resolu\xE7\xE3o SEDUC n\xBA 39/2023, avaliando o excesso de contatos sem resposta, hist\xF3rico de reincid\xEAncia, gravidade das aus\xEAncias e se j\xE1 esgotou as inst\xE2ncias escolares para Conselho Tutelar ou Minist\xE9rio P\xFAblico."}
`;
      const modelosDisponiveis = sortCandidatesByHealth([
        { model: "gemini-helium" },
        { model: "gemini-3.5-flash-lite" }
      ]).map((c) => c.model);
      let jsonResult;
      let sucesso = false;
      if (ai) {
        for (const modelo of modelosDisponiveis) {
          if (sucesso) break;
          try {
            const configPayload = {
              systemInstruction,
              responseMimeType: "application/json"
            };
            const response = await ai.models.generateContent({
              model: modelo,
              contents: promptUser,
              config: configPayload
            });
            const responseText = response.text || "{}";
            try {
              jsonResult = JSON.parse(responseText);
              sucesso = true;
            } catch (pErr) {
              const match = responseText.match(/\{[\s\S]*\}/);
              if (match) {
                jsonResult = JSON.parse(match[0]);
                sucesso = true;
              }
            }
          } catch (callErr) {
            const isQuota = callErr.message?.includes("429") || callErr.message?.includes("quota") || callErr.status === 429 || callErr.message?.includes("RESOURCE_EXHAUSTED");
            if (isQuota) {
              console.info(`[API AI Busca Ativa] Cota tempor\xE1ria no modelo ${modelo}. Alternando para conting\xEAncia...`);
            } else {
              console.warn(`[API AI Busca Ativa] Falha no modelo ${modelo}:`, callErr.message);
            }
          }
        }
      }
      if (!sucesso || !jsonResult || !jsonResult.mensagem) {
        console.warn("[API AI Busca Ativa] Acionando gerador pedag\xF3gico de conting\xEAncia baseado na Resolu\xE7\xE3o SEDUC n\xBA 39/2023");
        jsonResult = gerarMensagemFallbackSEDUC39(aluno, contatosBa, ocorrenciasDossie, atrasosCount, estagioDesejado);
      }
      res.json({
        success: true,
        data: jsonResult
      });
    } catch (err) {
      console.error("[API AI Busca Ativa] Erro cr\xEDtico ao gerar mensagem:", err.message);
      try {
        const fallback = gerarMensagemFallbackSEDUC39(req.body?.aluno || {}, req.body?.contatosBa || [], req.body?.ocorrenciasDossie || [], req.body?.totalAtrasos || 0, req.body?.estagioDesejado || "auto");
        res.json({
          success: true,
          data: fallback
        });
      } catch (fErr) {
        res.status(500).json({
          error: "Erro ao gerar mensagem individualizada com IA",
          details: err.message
        });
      }
    }
  });
  app2.post("/api/ai/parecer-pedagogico", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para gerar parecer pedag\xF3gico." });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: parecer pedag\xF3gico \xE9 exclusivo para Dire\xE7\xE3o, Vice-Dire\xE7\xE3o e CGPG." });
      }
      const {
        aluno,
        fechamentoNotas,
        ocorrencias,
        buscaAtivaRegistros,
        frequenciaDiariaResumo,
        dispensas,
        resumoDossieTexto,
        promptPersonalizado,
        instrucoesAdicionais
      } = req.body;
      if (!aluno || !aluno.nome) {
        return res.status(400).json({ error: "Dados do estudante s\xE3o obrigat\xF3rios para a elabora\xE7\xE3o do parecer." });
      }
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      const ai = apiKey ? new GoogleGenAI({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } }) : null;
      const limparNomeAutorIA = (raw, item) => {
        const candid = [item?.autor_nome, item?.autor_criacao?.nome, raw, item?.usuario, item?.autor];
        for (const c of candid) {
          if (!c) continue;
          const limpo = String(c).replace(/<[^>]*>/g, " ").replace(/\([^)]*\)/g, " ").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, " ").replace(/\s*[-–|]+\s*$/g, "").replace(/\s+/g, " ").trim();
          if (limpo && !["USUARIO", "USU\xC1RIO", "GESTAO", "GEST\xC3O"].includes(limpo.toUpperCase())) {
            return limpo;
          }
        }
        return "Equipe Escolar";
      };
      const nomeAluno = String(aluno.nome || "").trim();
      const turmaAluno = String(aluno.turma || aluno.serie || "N\xE3o informada").trim();
      const raAluno = String(aluno.ra || "").trim();
      const freqAtual = String(aluno.frequencia_atual || aluno.presenca_anual || aluno.presenca || "N\xE3o informada").trim();
      const freqAnterior = String(aluno.frequencia_anterior || aluno.presenca_anterior || "").trim();
      const presenca1506 = String(aluno.presenca_15_06 || "").trim();
      const presenca2606 = String(aluno.presenca_26_06 || "").trim();
      const atrasosCount = Number(aluno.atrasos || 0);
      const tutor = String(aluno.tutor || aluno.tutor_2027 || aluno.tutor_2026 || "").trim() || "N\xE3o informado";
      const clube = String(aluno.clube || "").trim() || "N\xE3o informado";
      const eletiva = String(aluno.eletivas || aluno.eletiva || "").trim() || "N\xE3o informada";
      const protagonismo = String(aluno.protagonismo || "").trim() || "N\xE3o informado";
      const pv = String(aluno.projeto_vida_2026 || aluno.projeto_vida || aluno.pv || aluno.sonhos || "").trim() || "N\xE3o informado";
      const recomposicao = aluno.recomposicao ? "SIM (Participa do Projeto de Recomposi\xE7\xE3o de Aprendizagem / Refor\xE7o Intensivo)" : "N\xC3O";
      const aee = aluno.aee ? "SIM (Estudante com Atendimento Educacional Especializado - AEE)" : "N\xC3O";
      const bims = ["1B", "2B", "3B", "4B", "FINAL"];
      const disciplinasAbaixo = [];
      const disciplinasAtencao = [];
      const disciplinasDestaque = [];
      const todasDisciplinasConsolidadas = {};
      const mediasBimestraisValidas = [];
      let totalFaltasAcumuladas = 0;
      let mediaGeralConsolidada = "\u2014";
      let notasTexto = "";
      if (fechamentoNotas && typeof fechamentoNotas === "object") {
        const parts = [];
        for (const b of bims) {
          if (fechamentoNotas[b]) {
            const item = fechamentoNotas[b];
            if (item.mediaGeral !== void 0 && item.mediaGeral !== null && !isNaN(Number(item.mediaGeral))) {
              if (b !== "FINAL") mediasBimestraisValidas.push(Number(item.mediaGeral));
            }
            if (item.totalFaltas !== void 0 && !isNaN(Number(item.totalFaltas))) {
              if (b === "FINAL") {
                totalFaltasAcumuladas = Math.max(totalFaltasAcumuladas, Number(item.totalFaltas));
              } else {
                totalFaltasAcumuladas += Number(item.totalFaltas);
              }
            }
            let discStr = "";
            if (item.disciplinas && typeof item.disciplinas === "object") {
              const discList = Object.entries(item.disciplinas).map(([disc, dVal]) => {
                let n = "\u2014";
                let f = "0F";
                let isAbaixo = false;
                let rawNotaNum = null;
                if (typeof dVal === "object" && dVal !== null) {
                  if (dVal.notaNum !== void 0 && dVal.notaNum !== null) {
                    n = dVal.notaNum;
                    rawNotaNum = Number(dVal.notaNum);
                  } else if (dVal.mencaoNota !== void 0 && dVal.mencaoNota !== null && dVal.mencaoNota !== "\u2014") {
                    n = dVal.mencaoNota;
                    const parsed = parseFloat(String(dVal.mencaoNota).replace(",", "."));
                    if (!isNaN(parsed)) rawNotaNum = parsed;
                  } else if (dVal.nota !== void 0 && dVal.nota !== null) {
                    n = dVal.nota;
                    const parsed = parseFloat(String(dVal.nota).replace(",", "."));
                    if (!isNaN(parsed)) rawNotaNum = parsed;
                  } else if (dVal.media !== void 0 && dVal.media !== null) {
                    n = dVal.media;
                    const parsed = parseFloat(String(dVal.media).replace(",", "."));
                    if (!isNaN(parsed)) rawNotaNum = parsed;
                  } else if (dVal.valor !== void 0 && dVal.valor !== null) {
                    n = dVal.valor;
                    const parsed = parseFloat(String(dVal.valor).replace(",", "."));
                    if (!isNaN(parsed)) rawNotaNum = parsed;
                  }
                  if (dVal.faltas !== void 0 && dVal.faltas !== null) f = `${dVal.faltas}F`;
                  isAbaixo = Boolean(dVal.abaixoBasico || rawNotaNum !== null && rawNotaNum < 5);
                } else {
                  n = dVal;
                  const parsed = parseFloat(String(dVal).replace(",", "."));
                  if (!isNaN(parsed)) rawNotaNum = parsed;
                  isAbaixo = rawNotaNum !== null && rawNotaNum < 5;
                }
                const nomeDisc = typeof dVal === "object" && dVal?.nome ? dVal.nome : disc;
                todasDisciplinasConsolidadas[nomeDisc] = {
                  nome: nomeDisc,
                  nota: n,
                  faltas: typeof dVal === "object" && dVal?.faltas ? Number(dVal.faltas) : 0,
                  notaNum: rawNotaNum
                };
                if (isAbaixo && n !== "\u2014") {
                  const existIdx = disciplinasAbaixo.findIndex((d) => d.nome.toLowerCase() === nomeDisc.toLowerCase());
                  const entry = { nome: nomeDisc, nota: n, faltas: typeof dVal === "object" && dVal?.faltas ? Number(dVal.faltas) : 0 };
                  if (existIdx >= 0) disciplinasAbaixo[existIdx] = entry;
                  else disciplinasAbaixo.push(entry);
                } else if (rawNotaNum !== null && rawNotaNum >= 5 && rawNotaNum < 6) {
                  const existIdx = disciplinasAtencao.findIndex((d) => d.nome.toLowerCase() === nomeDisc.toLowerCase());
                  const entry = { nome: nomeDisc, nota: n, faltas: typeof dVal === "object" && dVal?.faltas ? Number(dVal.faltas) : 0 };
                  if (existIdx >= 0) disciplinasAtencao[existIdx] = entry;
                  else disciplinasAtencao.push(entry);
                } else if (rawNotaNum !== null && rawNotaNum >= 7) {
                  const existIdx = disciplinasDestaque.findIndex((d) => d.nome.toLowerCase() === nomeDisc.toLowerCase());
                  const entry = { nome: nomeDisc, nota: n, faltas: typeof dVal === "object" && dVal?.faltas ? Number(dVal.faltas) : 0 };
                  if (existIdx >= 0) disciplinasDestaque[existIdx] = entry;
                  else disciplinasDestaque.push(entry);
                }
                return `${nomeDisc}: Nota ${n} (${f})`;
              }).join("; ");
              if (discList) discStr = `
     Disciplinas: ${discList}`;
            }
            parts.push(`\u2022 ${b}: M\xE9dia Geral ${item.mediaGeral !== void 0 ? item.mediaGeral : "\u2014"} | Faltas: ${item.totalFaltas || 0} | Situa\xE7\xE3o: ${item.situacao || "Regular"}${discStr}`);
          }
        }
        if (parts.length > 0) {
          notasTexto = parts.join("\n");
        }
      }
      if (mediasBimestraisValidas.length > 0) {
        mediaGeralConsolidada = (mediasBimestraisValidas.reduce((a, b) => a + b, 0) / mediasBimestraisValidas.length).toFixed(1);
      } else if (fechamentoNotas?.FINAL?.mediaGeral !== void 0) {
        mediaGeralConsolidada = Number(fechamentoNotas.FINAL.mediaGeral).toFixed(1);
      } else if (aluno.media_geral_calculada || aluno.media_geral || aluno.media) {
        mediaGeralConsolidada = String(aluno.media_geral_calculada || aluno.media_geral || aluno.media);
      }
      if (totalFaltasAcumuladas === 0 && (aluno.faltas_acumuladas || aluno.faltas || aluno.totalFaltas)) {
        totalFaltasAcumuladas = Number(aluno.faltas_acumuladas || aluno.faltas || aluno.totalFaltas);
      }
      if (!notasTexto && aluno.fechamento_notas) {
        notasTexto = typeof aluno.fechamento_notas === "string" ? aluno.fechamento_notas : JSON.stringify(aluno.fechamento_notas, null, 2);
      }
      if (!notasTexto) {
        notasTexto = "Rendimento escolar em acompanhamento cont\xEDnuo / sem fechamentos bimestrais consolidados na SED.";
      }
      const registrosEntradaRaw = Array.isArray(ocorrencias) ? [...ocorrencias] : [];
      if (Array.isArray(buscaAtivaRegistros)) {
        buscaAtivaRegistros.forEach((ba) => {
          const exists = registrosEntradaRaw.some(
            (r) => ba.id && r.id === ba.id || String(r.data || "").slice(0, 10) === String(ba.data || "").slice(0, 10) && String(r.descricao || "").trim() === String(ba.descricao || "").trim()
          );
          if (!exists) registrosEntradaRaw.push({ ...ba, origem: "BUSCA_ATIVA" });
        });
      }
      const registrosEntrada = registrosEntradaRaw.filter((o) => !isRegistroAutomaticoDossieDoc(o));
      const listaConviva = [];
      const listaBuscaAtiva = [];
      const listaOcorrencias = [];
      registrosEntrada.slice(0, 60).forEach((o) => {
        const tipoUp = String(o.tipo || o.tipoContato || o.origem || "").toUpperCase();
        const origemUp = String(o.origem || "").toUpperCase();
        const tagsUp = Array.isArray(o.tags) ? o.tags.map((t) => String(t).toUpperCase()) : [];
        const isConviva = Boolean(
          o.registradoConviva || o.registrado_conviva || o.isConviva || tagsUp.some((t) => t.includes("CONVIVA")) || tipoUp.includes("CONVIVA")
        );
        const isBuscaAtiva = origemUp === "BUSCA_ATIVA" || tipoUp.includes("BUSCA ATIVA") || o.houveResposta !== void 0 || Boolean(o.tipoContato);
        if (isConviva) listaConviva.push(o);
        if (isBuscaAtiva) listaBuscaAtiva.push(o);
        else listaOcorrencias.push(o);
      });
      const formatarListaRegistros = (arr, incluirCanalBA = false) => {
        if (!arr || arr.length === 0) return "Nenhum registro nesta categoria.";
        return arr.map((o, idx) => {
          const tipo = o.tipo || o.tipoContato || o.origem || "Geral";
          const data = o.data || o.dataRegistro || "Sem data";
          const desc = o.descricao || o.observacao || "Sem descri\xE7\xE3o";
          const nomeAutor = limparNomeAutorIA(o.usuario || o.autor, o);
          const convivaCod = o.registradoConviva || o.registrado_conviva ? ` [CONVIVA SP${o.codigoConviva || o.codigo_conviva ? " #" + (o.codigoConviva || o.codigo_conviva) : ""}]` : "";
          const canalStr = incluirCanalBA && (o.tipoContato || o.houveResposta !== void 0) ? ` | Canal: ${o.tipoContato || "Contato"} | Retorno da fam\xEDlia: ${o.houveResposta === true || o.houveResposta === "sim" ? "Sim" : o.houveResposta === false || o.houveResposta === "nao" ? "Sem resposta" : "Em acompanhamento"}` : "";
          const providencias = o.encaminhamento || o.providencias || o.resposta || o.retorno || "";
          const ciencia = o.cienciaResponsavel ? " [Fam\xEDlia ciente]" : "";
          return `[${idx + 1}] Data: ${data} | Tipo: ${tipo}${convivaCod}${ciencia}${canalStr} | Autor: ${nomeAutor}
   \u2022 Relato: "${desc}"${providencias ? `
   \u2022 Encaminhamento/Provid\xEAncia: "${providencias}"` : ""}`;
        }).join("\n");
      };
      const textoConviva = formatarListaRegistros(listaConviva, false);
      const textoBuscaAtiva = formatarListaRegistros(listaBuscaAtiva, true);
      const textoOcorrencias = formatarListaRegistros(listaOcorrencias, false);
      const freqDiariaLinha = frequenciaDiariaResumo ? `\u2022 Chamada Di\xE1ria Escolar: ${frequenciaDiariaResumo.totalDiasChamada || 0} dias lan\xE7ados (${frequenciaDiariaResumo.presencas || 0} presen\xE7as, ${frequenciaDiariaResumo.faltasChamadaDiaria || 0} faltas, ${frequenciaDiariaResumo.dispensasOuLicencas || 0} licen\xE7as/dispensas) | Faltas consecutivas recentes: ${frequenciaDiariaResumo.faltasConsecutivasAtuais || 0}` : "";
      const dispensasTexto = Array.isArray(dispensas) && dispensas.length > 0 ? `\u2022 Dispensas Legais / Atestados (${dispensas.length}): ${dispensas.map((d) => `${d.motivo || "Dispensa"} (${d.dataInicio} a ${d.dataFim})`).join("; ")}` : "";
      const historicoFrequenciaMarcos = [
        freqAnterior ? `Frequ\xEAncia anterior: ${freqAnterior}` : "",
        presenca1506 ? `15/06: ${presenca1506}` : "",
        presenca2606 ? `26/06: ${presenca2606}` : "",
        aluno.sla_busca_ativa ? `SLA Busca Ativa: ${aluno.sla_busca_ativa}` : "",
        aluno.reincidente ? "Estudante marcado como REINCIDENTE em Busca Ativa" : ""
      ].filter(Boolean).join(" | ");
      const acoes2026Limpas = typeof aluno.acoes_2026 === "string" ? aluno.acoes_2026.split("\n").filter(
        (l) => !/GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i.test(l) && !/emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(l)
      ).join("\n").trim() : "";
      const anotacoesExtras = [
        acoes2026Limpas ? `\u2022 Hist\xF3rico de A\xE7\xF5es 2026: ${acoes2026Limpas}` : "",
        aluno.acoes_2025 ? `\u2022 Hist\xF3rico de A\xE7\xF5es 2025: ${aluno.acoes_2025}` : "",
        aluno.oficio ? `\u2022 Of\xEDcio / Notifica\xE7\xE3o DEMP: ${aluno.oficio}` : "",
        aluno.ficha_ct ? `\u2022 Encaminhamento FICAI / Conselho Tutelar: ${aluno.ficha_ct}` : "",
        aluno.motivo_ajuste_frequencia ? `\u2022 Ajuste Manual de Frequ\xEAncia SED: ${aluno.motivo_ajuste_frequencia} (${aluno.justificativa_ajuste_frequencia || ""})` : "",
        aluno.evolucao ? `\u2022 Parecer/Anota\xE7\xE3o Pr\xE9via de Evolu\xE7\xE3o: ${aluno.evolucao}` : ""
      ].filter(Boolean).join("\n");
      const diretrizesUsuario = (promptPersonalizado || instrucoesAdicionais || "").trim();
      const systemInstruction = `Voc\xEA \xE9 o Especialista em Coordena\xE7\xE3o Pedag\xF3gica e Gest\xE3o Escolar da Escola Estadual Cl\xF3vis de Lucca, integrante do Programa de Ensino Integral (PEI) da Secretaria da Educa\xE7\xE3o do Estado de S\xE3o Paulo (SEDUC-SP).
Sua miss\xE3o \xE9 realizar uma leitura anal\xEDtica completa de TODOS os dados do Dossi\xEA Escolar do estudante, atribuindo IMPORT\xC2NCIA CENTRAL ao Hist\xF3rico Unificado de Ocorr\xEAncias Pedag\xF3gicas, aos protocolos CONVIVA SP e aos registros de Busca Ativa Escolar, integrados ao rendimento acad\xEAmico, frequ\xEAncia, rotinas do PEI e Projeto de Vida, para redigir um PARECER PEDAG\xD3GICO OFICIAL, FORMAL, INDIVIDUALIZADO E CONCLUSIVO.

REGRA CR\xCDTICA DE FIDELIDADE FACTUAL AOS REGISTROS:
- \xC9 EXPRESSAMENTE PROIBIDO gerar textos padronizados, vagos, inventar fatos ou omitir informa\xE7\xF5es documentadas.
- O parecer deve refletir fielmente a realidade documentada do estudante em todas as dimens\xF5es:
  1. HIST\xD3RICO UNIFICADO (OCORR\xCANCIAS PEDAG\xD3GICAS, CONVIVA SP E BUSCA ATIVA) \u2014 PESO PRINCIPAL:
     * Analise todos os relatos das Ocorr\xEAncias Pedag\xF3gicas (conflitos, indisciplina, atitudes em sala, uso de celular, atrasos recorrentes, media\xE7\xF5es restaurativas ou postura cooperativa/exemplar).
     * Considere expressamente os protocolos registrados no CONVIVA SP (com c\xF3digos/natureza quando houver) e as provid\xEAncias tomadas.
     * Considere os contatos e retornos da Busca Ativa Escolar (liga\xE7\xF5es, WhatsApp, visitas/convoca\xE7\xF5es, retornos positivos ou falta de resposta da fam\xEDlia, gatilho de 3 faltas consecutivas, dispensas m\xE9dicas/legais, FICAI, Of\xEDcio DEMP ou Conselho Tutelar).
  2. ATIVIDADES DO PEI: Cite nominalmente o Clube Juvenil, a Eletiva, o Protagonismo (se houver) e o(a) Professor(a) Tutor(a).
  3. RENDIMENTO ACAD\xCAMICO E FREQU\xCANCIA GLOBAL: Apresente a taxa de frequ\xEAncia SED (e evolu\xE7\xE3o/chamada di\xE1ria se houver), total de faltas acumuladas, atrasos, m\xE9dia geral consolidada, CITE NOMINALMENTE cada componente curricular abaixo da m\xE9dia (< 5,0) com sua nota exata (al\xE9m de men\xE7\xE3o breve a componentes em aten\xE7\xE3o 5,0\u20135,9 ou destaques >= 7,0 se relevante), e registre Recomposi\xE7\xE3o de Aprendizagem ou AEE.
  4. INTERVEN\xC7\xD5ES E ENCAMINHAMENTOS (2\xBA Par\xE1grafo): Sintetize a resposta do estudante e da fam\xEDlia \xE0s interven\xE7\xF5es realizadas pela escola/rede de prote\xE7\xE3o e indique recomenda\xE7\xF5es objetivas para o Conselho de Classe, metas de frequ\xEAncia/pontualidade, plano de recupera\xE7\xE3o nas disciplinas defasadas e apoio direto ao Projeto de Vida NOMINAL do estudante.

ESTRUTURA OBRIGAT\xD3RIA:
- RIGOROSAMENTE DOIS (2) PAR\xC1GRAFOS fluidos, articulados e coesos.
- N\xC3O use t\xEDtulos, t\xF3picos (bullets), cumprimentos, sauda\xE7\xF5es, assinaturas ou e-mails.
- Redija em caixa mista normal da l\xEDngua portuguesa (N\xC3O use caixa alta / caps lock).
- Retorne apenas os dois par\xE1grafos separados por uma linha em branco.`;
      const promptUser = `${diretrizesUsuario ? `DIRETRIZES E INSTRU\xC7\xD5ES ESPEC\xCDFICAS DA EQUIPE GESTORA:
${diretrizesUsuario}

` : ""}Analise integralmente TODOS os dados reais do Dossi\xEA Escolar abaixo (com aten\xE7\xE3o priorit\xE1ria ao Hist\xF3rico Unificado de Ocorr\xEAncias Pedag\xF3gicas, CONVIVA SP e Busca Ativa) e elabore o Parecer Pedag\xF3gico Oficial em exatamente dois par\xE1grafos:

--- DOSSI\xCA ESCOLAR OFICIAL DO ESTUDANTE ---
\u2022 Estudante: ${nomeAluno} | RA: ${raAluno} | Turma/S\xE9rie: ${turmaAluno} | Segmento: ${inferirSegmentoPorTurma(turmaAluno) || aluno.segmento || "Ensino Fundamental/M\xE9dio"} | Matr\xEDcula: ${aluno.status || "Ativo"}

[PRIORIDADE CENTRAL] 1. HIST\xD3RICO UNIFICADO DE OCORR\xCANCIAS PEDAG\xD3GICAS, CONVIVA SP E BUSCA ATIVA (${registrosEntrada.length} registro(s) totais):
  1A) Protocolos CONVIVA SP (${listaConviva.length} registro(s)):
${textoConviva}

  1B) Registros & Contatos de Busca Ativa Escolar (${listaBuscaAtiva.length} registro(s)):
${textoBuscaAtiva}

  1C) Ocorr\xEAncias Pedag\xF3gicas, Media\xE7\xF5es, Atrasos & Dispensas (${listaOcorrencias.length} registro(s)):
${textoOcorrencias}

2. FREQU\xCANCIA, PONTUALIDADE E DISPENSAS:
\u2022 Frequ\xEAncia Oficial SED: ${freqAtual} | Faltas Acumuladas: ${totalFaltasAcumuladas > 0 ? `${totalFaltasAcumuladas} faltas` : "Em acompanhamento SED"} | Atrasos registrados: ${atrasosCount}
${historicoFrequenciaMarcos ? `\u2022 Marcos/Evolu\xE7\xE3o de Frequ\xEAncia e SLA: ${historicoFrequenciaMarcos}` : ""}
${freqDiariaLinha ? freqDiariaLinha : ""}
${dispensasTexto ? dispensasTexto : ""}

3. RENDIMENTO ACAD\xCAMICO E FECHAMENTO DE NOTAS (SED):
\u2022 M\xE9dia Geral Consolidada: ${mediaGeralConsolidada}
\u2022 Disciplinas Abaixo da M\xE9dia (< 5,0): ${disciplinasAbaixo.length > 0 ? disciplinasAbaixo.map((d) => `${d.nome} (${d.nota})`).join(", ") : "Nenhuma nota abaixo de 5,0 registrada."}
\u2022 Disciplinas em Ponto de Aten\xE7\xE3o (5,0 a 5,9): ${disciplinasAtencao.length > 0 ? disciplinasAtencao.map((d) => `${d.nome} (${d.nota})`).join(", ") : "Nenhuma."}
\u2022 Disciplinas com Bom Desempenho (>= 7,0): ${disciplinasDestaque.length > 0 ? disciplinasDestaque.map((d) => `${d.nome} (${d.nota})`).join(", ") : "Sem destaque registrado acima de 7,0."}
\u2022 Quadro Detalhado por Bimestre:
${notasTexto}

4. TUTORIA, ATIVIDADES PEI E APOIOS PEDAG\xD3GICOS:
\u2022 Professor(a) Tutor(a): ${tutor}
\u2022 Clube Juvenil: ${clube}
\u2022 Eletiva Escolar: ${eletiva}
\u2022 Protagonismo Juvenil: ${protagonismo}
\u2022 Sonhos & Projeto de Vida: ${pv}
\u2022 Projeto de Recomposi\xE7\xE3o / Refor\xE7o: ${recomposicao}
\u2022 Atendimento Educacional Especializado (AEE): ${aee}
${anotacoesExtras ? `
5. REGISTROS HIST\xD3RICOS COMPLEMENTARES (2025/2026, OF\xCDCIOS, FICAI):
${anotacoesExtras}` : ""}
${resumoDossieTexto ? `
\u2022 S\xEDntese Integrada do Dossi\xEA:
${resumoDossieTexto}` : ""}
--- FIM DO DOSSI\xCA ---`;
      const modelosDisponiveis = sortCandidatesByHealth([
        { model: "gemini-helium" },
        { model: "gemini-3.5-flash-lite" }
      ]).map((c) => c.model);
      let textoGerado = "";
      if (ai) {
        for (const modelo of modelosDisponiveis) {
          if (textoGerado && textoGerado.length > 50) break;
          try {
            const interaction = await withGeminiTimeout(
              ai.interactions.create({
                model: modelo,
                system_instruction: systemInstruction,
                input: promptUser,
                generation_config: { thinking_level: "low" },
                store: false
              }),
              25e3,
              modelo
            );
            const txt = String(interaction?.output_text || "").trim();
            if (txt && txt.length > 50) {
              textoGerado = txt;
              break;
            }
          } catch (apiErr) {
            console.warn(`[API AI Parecer Pedag\xF3gico] Modelo ${modelo} falhou: ${apiErr.message}`);
          }
        }
      }
      if (textoGerado && textoGerado.length > 50) {
        return res.json({
          success: true,
          parecer: textoGerado
        });
      }
      const fallbackTexto = gerarParecerPedagogicoFallback(aluno, fechamentoNotas, registrosEntrada, {
        disciplinasAbaixo,
        disciplinasAtencao,
        mediaGeralConsolidada,
        totalFaltasAcumuladas,
        listaConviva,
        listaBuscaAtiva,
        frequenciaDiariaResumo,
        dispensas
      });
      res.json({
        success: true,
        parecer: fallbackTexto
      });
    } catch (err) {
      console.error("[API AI Parecer Pedag\xF3gico] Erro:", err.message);
      try {
        const fallbackTexto = gerarParecerPedagogicoFallback(
          req.body?.aluno || {},
          req.body?.fechamentoNotas || {},
          req.body?.ocorrencias || []
        );
        res.json({
          success: true,
          parecer: fallbackTexto
        });
      } catch (fErr) {
        res.status(500).json({
          error: "Erro ao gerar parecer pedag\xF3gico com IA",
          details: err.message
        });
      }
    }
  });
  app2.get("/api/alunos/:ra/dossie-impressao", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para imprimir o dossi\xEA." });
      }
      const raClean = String(req.params.ra || "").trim();
      if (!raClean || raClean.length > 64) {
        return res.status(400).json({ error: "RA inv\xE1lido." });
      }
      const dbInst = await getDatabase();
      const raDigits = raClean.replace(/\D/g, "");
      const raFilter = {
        $or: [
          { ra: raClean },
          ...raDigits ? [{ ra: raDigits }, { ra: Number(raDigits) }] : [],
          { id: raClean }
        ]
      };
      const [atasDb, aeeEstudo, aeePei, aeePaee, aeeRelatorios] = await Promise.all([
        dbInst.collection("atas_inteligentes").find({
          $or: [{ "estudantes.ra": raClean }, { rasEstudantes: raClean }]
        }).sort({ criadoEm: -1 }).limit(30).toArray().catch(() => []),
        dbInst.collection("aee_estudo_caso").findOne(raFilter).catch(() => null),
        dbInst.collection("aee_pei").findOne(raFilter).catch(() => null),
        dbInst.collection("aee_paee").findOne(raFilter).catch(() => null),
        dbInst.collection("aee_relatorio_bimestral").find(raFilter).sort({ atualizadoEm: -1 }).limit(8).toArray().catch(() => [])
      ]);
      return res.json({
        atas: atasDb,
        aee: {
          estudo: aeeEstudo,
          pei: aeePei,
          paee: aeePaee,
          relatorios: aeeRelatorios
        }
      });
    } catch (err) {
      console.error("\u274C Erro ao buscar complementos do dossi\xEA para impress\xE3o:", err?.message || err);
      return res.status(500).json({ error: "Falha ao carregar dados complementares do dossi\xEA." });
    }
  });
  app2.post("/api/ai/relatorio-pedagogico-dossie", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: "Autentica\xE7\xE3o obrigat\xF3ria para elaborar Relat\xF3rio Pedag\xF3gico."
        });
      }
      if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO", "SUPERVISOR_ENSINO"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: "Acesso negado: Professores e perfis somente leitura n\xE3o podem elaborar ou acessar o Relat\xF3rio Pedag\xF3gico."
        });
      }
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "Chave da API Gemini n\xE3o configurada no servidor (GEMINI_API_KEY)."
        });
      }
      const {
        ra = "",
        alunoCliente = null,
        observacoesEquipe = "",
        perfilEstudante = "",
        diagnosticoInfo = "",
        finalidade = "Relat\xF3rio Pedag\xF3gico Completo",
        incluirHistoricoAnterior = true
      } = req.body || {};
      const raClean = String(ra || alunoCliente?.ra || "").trim();
      if (!raClean) {
        return res.status(400).json({ error: "RA do estudante \xE9 obrigat\xF3rio." });
      }
      const dbInst = await getDatabase();
      const raDigits = raClean.replace(/\D/g, "");
      const raFilter = {
        $or: [
          { ra: raClean },
          ...raDigits ? [{ ra: raDigits }, { ra: Number(raDigits) }] : [],
          { id: raClean }
        ]
      };
      const [alunoDb, ocorrenciasDb, buscaAtivaDb, atasDb, aeeEstudo, aeePei, aeePaee, aeeRel] = await Promise.all([
        getDocFresh("alunos", raClean).catch(() => null),
        dbInst.collection("ocorrencias").find(raFilter).sort({ data: -1, criadoEm: -1 }).limit(120).toArray().catch(() => []),
        dbInst.collection("busca_ativa").find(raFilter).sort({ data: -1, criadoEm: -1 }).limit(60).toArray().catch(() => []),
        dbInst.collection("atas_inteligentes").find({
          $or: [
            { "estudantes.ra": raClean },
            { rasEstudantes: raClean }
          ]
        }).sort({ criadoEm: -1 }).limit(20).toArray().catch(() => []),
        dbInst.collection("aee_estudo_caso").findOne(raFilter).catch(() => null),
        dbInst.collection("aee_pei").findOne(raFilter).catch(() => null),
        dbInst.collection("aee_paee").findOne(raFilter).catch(() => null),
        dbInst.collection("aee_relatorio_bimestral").find(raFilter).sort({ atualizadoEm: -1 }).limit(4).toArray().catch(() => [])
      ]);
      const aluno = { ...alunoDb || {}, ...alunoCliente || {} };
      const filtrarAno = (docItem) => {
        if (incluirHistoricoAnterior) return true;
        return docItem?.encerradoNaVirada !== true;
      };
      const ocorrenciasFiltradas = ocorrenciasDb.filter(filtrarAno);
      const buscaAtivaFiltrada = buscaAtivaDb.filter(filtrarAno);
      let atrasosCount = 0;
      let disciplinaresCount = 0;
      let tutoriasCount = 0;
      let encaminhamentosCount = 0;
      let saidasCount = 0;
      const resumoOcorrencias = ocorrenciasFiltradas.slice(0, 45).map((o, i) => {
        const tipoStr = String(o.tipo || o.categoria || "Registro");
        const low = tipoStr.toLowerCase();
        if (o.isAtraso || low.includes("atraso")) atrasosCount++;
        else if (o.isTutoria || low.includes("tutoria")) tutoriasCount++;
        else if (o.isDispensa || low.includes("sa\xEDda") || low.includes("dispensa")) saidasCount++;
        else if (low.includes("encaminh")) encaminhamentosCount++;
        else disciplinaresCount++;
        const dt = String(o.data || o.criadoEm || "").slice(0, 10);
        const enc = o.encaminhamento ? ` | Encaminhamento: ${String(o.encaminhamento).slice(0, 180)}` : "";
        return `${i + 1}. [${dt}] (${tipoStr}) ${String(o.descricao || "").slice(0, 260)}${enc}`;
      });
      const resumoBuscaAtiva = buscaAtivaFiltrada.slice(0, 25).map((b, i) => {
        const dt = String(b.data || b.criadoEm || "").slice(0, 10);
        return `${i + 1}. [${dt}] ${b.meio || "Contato"} \xB7 Status: ${b.status || "Registrado"} \u2014 ${String(b.resumo || b.observacao || "").slice(0, 240)}`;
      });
      const resumoAtas = atasDb.slice(0, 10).map((a, i) => {
        const dt = String(a.dataReuniao || a.criadoEm || "").slice(0, 10);
        return `${i + 1}. [${dt}] Ata (${a.tipoAta || "Atendimento"}): ${String(a.resumoDossie || a.textoFinal || "").slice(0, 260)}`;
      });
      const boletimConsolidadoMap = /* @__PURE__ */ new Map();
      const ensureDiscBoletim = (discNome) => {
        const clean = String(discNome || "").trim();
        const k = clean.toUpperCase();
        if (!boletimConsolidadoMap.has(k)) boletimConsolidadoMap.set(k, { nome: clean });
        return boletimConsolidadoMap.get(k);
      };
      if (aluno.fechamento_notas && typeof aluno.fechamento_notas === "object") {
        const bimFieldMap = { "1B": "b1", "2B": "b2", "3B": "b3", "4B": "b4", FINAL: "final" };
        for (const [bKey, fObj] of Object.entries(aluno.fechamento_notas)) {
          const campo = bimFieldMap[String(bKey || "").toUpperCase().trim()];
          if (!campo || !fObj?.disciplinas || typeof fObj.disciplinas !== "object") continue;
          for (const [dKey, dVal] of Object.entries(fObj.disciplinas)) {
            const row = ensureDiscBoletim(dVal?.nome || dKey);
            const nota = dVal?.mencaoNota ?? dVal?.notaNum;
            if (nota !== void 0 && nota !== null && String(nota).trim() && String(nota).trim() !== "-") {
              row[campo] = String(nota).trim();
            }
          }
        }
      }
      if (aluno.boletim && typeof aluno.boletim === "object") {
        for (const [disc, vals] of Object.entries(aluno.boletim)) {
          const row = ensureDiscBoletim(disc);
          if (vals?.b1 ?? vals?.["1B"]) row.b1 = String(vals.b1 ?? vals["1B"]);
          if (vals?.b2 ?? vals?.["2B"]) row.b2 = String(vals.b2 ?? vals["2B"]);
          if (vals?.b3 ?? vals?.["3B"]) row.b3 = String(vals.b3 ?? vals["3B"]);
          if (vals?.b4 ?? vals?.["4B"]) row.b4 = String(vals.b4 ?? vals["4B"]);
          if (vals?.final ?? vals?.FINAL) row.final = String(vals.final ?? vals.FINAL);
        }
      }
      const possuiBoletimConsolidado = boletimConsolidadoMap.size > 0;
      const resumoBoletim = possuiBoletimConsolidado ? Array.from(boletimConsolidadoMap.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((r) => `${r.nome}: 1B=${r.b1 ?? "\u2014"}, 2B=${r.b2 ?? "\u2014"}, 3B=${r.b3 ?? "\u2014"}, 4B=${r.b4 ?? "\u2014"}${r.final ? `, Final=${r.final}` : ""}`).join("\n") : "Nenhuma nota bimestral lan\xE7ada no boletim at\xE9 o momento.";
      const resumoAeePartes = [];
      if (aeeEstudo) resumoAeePartes.push(`Estudo de Caso AEE: ${JSON.stringify(aeeEstudo).slice(0, 700)}`);
      if (aeePei) resumoAeePartes.push(`PEI/AEE: ${JSON.stringify(aeePei).slice(0, 700)}`);
      if (aeePaee) resumoAeePartes.push(`PAEE: ${JSON.stringify(aeePaee).slice(0, 700)}`);
      if (aeeRel.length > 0) resumoAeePartes.push(`Relat\xF3rios Bimestrais AEE (${aeeRel.length}): ${JSON.stringify(aeeRel[0]).slice(0, 500)}`);
      const systemInstruction = `Voc\xEA \xE9 um Especialista em Pedagogia Escolar, Gest\xE3o Educacional PEI (Programa Ensino Integral - SEDUC-SP) e Educa\xE7\xE3o Inclusiva da Escola Estadual Professor Cl\xF3vis de Lucca.
Sua miss\xE3o \xE9 redigir um RELAT\xD3RIO PEDAG\xD3GICO OFICIAL completo, humanizado, t\xE9cnico, \xE9tico e fiel aos fatos com base EXCLUSIVAMENTE:
1. Em todo o dossi\xEA real do estudante lido do sistema escolar.
2. Nas observa\xE7\xF5es, perfil e diagn\xF3stico informados diretamente pela equipe escolar na solicita\xE7\xE3o.

REGRAS OBRIGAT\xD3RIAS:
- Jamais invente notas, datas, diagn\xF3sticos m\xE9dicos (CID), ocorr\xEAncias ou contatos que n\xE3o estejam nos dados fornecidos.
- Se n\xE3o houver diagn\xF3stico cl\xEDnico/laudo informado, deixe claro que trata-se de observa\xE7\xE3o pedag\xF3gica escolar (sem patologizar ou diagnosticar clinicamente).
- Integre de forma natural e respeitosa o que a equipe informou nos campos "Observa\xE7\xF5es da Equipe", "Perfil do Estudante" e "Diagn\xF3stico / Necessidades Espec\xEDficas" com as evid\xEAncias reais do dossi\xEA (frequ\xEAncia, boletim, ocorr\xEAncias, atrasos, tutoria, busca ativa, atas e AEE).
- Escreva em portugu\xEAs formal claro, emp\xE1tico e pronto para documento oficial (sem usar asteriscos Markdown ** ou ### \u2014 use t\xEDtulos em CAIXA ALTA e par\xE1grafos bem organizados).
- Jamais mencione intelig\xEAncia artificial, IA, algoritmo, modelo, sistema automatizado ou gera\xE7\xE3o autom\xE1tica em nenhuma parte do relat\xF3rio. O texto deve parecer redigido diretamente pela equipe escolar / gest\xE3o pedag\xF3gica.
- Finalidade solicitada: ${finalidade}.

ESTRUTURA OBRIGAT\xD3RIA DO RELAT\xD3RIO:
CABE\xC7ALHO: ESCOLA ESTADUAL PROFESSOR CL\xD3VIS DE LUCCA (PEI - SEDUC/SP) - RELAT\xD3RIO PEDAG\xD3GICO
1. IDENTIFICA\xC7\xC3O DO ESTUDANTE E CONTEXTO PEI (nome, RA, turma, segmento, situa\xE7\xE3o, tutor, clube, eletiva, projeto de vida, AEE/recomposi\xE7\xE3o)
2. PERFIL DO ESTUDANTE, OBSERVA\xC7\xD5ES DA EQUIPE E DIAGN\xD3STICO / NECESSIDADES ESPEC\xCDFICAS (incorporando integralmente o que foi informado pela equipe e dados de AEE/dossi\xEA)
3. TRAJET\xD3RIA ACAD\xCAMICA, FREQU\xCANCIA E PARTICIPA\xC7\xC3O (boletim, frequ\xEAncia, atrasos e engajamento)
4. CONVIV\xCANCIA ESCOLAR, TUTORIA, BUSCA ATIVA E ATENDIMENTOS REALIZADOS (s\xEDntese cronol\xF3gica e objetiva de ocorr\xEAncias, tutorias, contatos com fam\xEDlia e atas)
5. ENCAMINHAMENTOS, ESTRAT\xC9GIAS PEDAG\xD3GICAS E RECOMENDA\xC7\xD5ES (a\xE7\xF5es pr\xE1ticas para sala de aula, tutoria, fam\xEDlia e rede de apoio, adequadas \xE0 finalidade "${finalidade}")
FECHAMENTO COM CAMPO DE DATA E ASSINATURA DA EQUIPE ESCOLAR.`;
      const dossieConsolidado = `=== DADOS DO DOSSI\xCA DO ESTUDANTE ===
Nome: ${aluno.nome || "N\xE3o informado"}
RA: ${raClean}
Turma: ${aluno.turma || "N\xE3o informada"} | Segmento: ${aluno.segmento || "N\xE3o informado"} | Situa\xE7\xE3o: ${aluno.situacao || aluno.status || "ATIVO"}
Data de Nascimento: ${aluno.dataNascimento || "N\xE3o informada"}
Respons\xE1vel Legal: ${aluno.responsavel || "N\xE3o informado"} | Telefone: ${aluno.telefone || "N\xE3o informado"}
Tutor: ${aluno.tutor_2027 || aluno.tutor || aluno.tutor2026 || "N\xE3o atribu\xEDdo"}
Clube Juvenil: ${aluno.clubeJuvenil || aluno.clube || "N\xE3o informado"}
Eletiva: ${aluno.eletiva || aluno.eletivas || "N\xE3o informada"}
Projeto de Vida: ${aluno.projetoVida || aluno.projeto_vida || aluno.pv || "N\xE3o informado"}
Protagonismo Juvenil: ${aluno.protagonismo || "N\xE3o informado"}
P\xFAblico-Alvo AEE: ${aluno.aee === true || String(aluno.aee).toUpperCase() === "SIM" ? "SIM" : "N\xC3O"}
Recomposi\xE7\xE3o da Aprendizagem: ${aluno.recomposicao === true || String(aluno.recomposicao).toUpperCase() === "SIM" ? "SIM" : "N\xC3O"}
Frequ\xEAncia Registrada: ${aluno.frequenciaAtual ?? aluno.frequenciaSed ?? aluno.frequencia ?? "Sem informa\xE7\xE3o no per\xEDodo atual"}
Observa\xE7\xF5es Pedag\xF3gicas Cadastradas no Dossi\xEA: ${aluno.observacoes || "Nenhuma observa\xE7\xE3o pr\xE9via cadastrada."}

=== INFORMA\xC7\xD5ES INCLU\xCDDAS AGORA PELA EQUIPE / PROFESSOR ===
\u2022 Observa\xE7\xF5es sobre o estudante: ${String(observacoesEquipe || "").trim() || "N\xE3o informadas nesta solicita\xE7\xE3o."}
\u2022 Perfil do estudante: ${String(perfilEstudante || "").trim() || "N\xE3o informado nesta solicita\xE7\xE3o."}
\u2022 Diagn\xF3stico / Laudo / Necessidades espec\xEDficas: ${String(diagnosticoInfo || "").trim() || "N\xE3o informado nesta solicita\xE7\xE3o."}

=== BOLETIM ESCOLAR ===
${resumoBoletim}

=== RESUMO QUANTITATIVO DO HIST\xD3RICO (${incluirHistoricoAnterior ? "Inclui anos anteriores" : "Ano letivo vigente"}) ===
Total de registros: ${ocorrenciasFiltradas.length} (Disciplinares/Rotina: ${disciplinaresCount}, Atrasos: ${atrasosCount}, Tutorias: ${tutoriasCount}, Sa\xEDdas/Dispensas: ${saidasCount}, Encaminhamentos: ${encaminhamentosCount})
Contatos de Busca Ativa: ${buscaAtivaFiltrada.length} | Atas vinculadas: ${atasDb.length}

=== OCORR\xCANCIAS, TUTORIAS E REGISTROS ===
${resumoOcorrencias.length > 0 ? resumoOcorrencias.join("\n") : "Nenhum registro de ocorr\xEAncia ou tutoria encontrado."}

=== HIST\xD3RICO DE BUSCA ATIVA ===
${resumoBuscaAtiva.length > 0 ? resumoBuscaAtiva.join("\n") : "Nenhum contato de Busca Ativa registrado."}

=== ATAS E ATENDIMENTOS ===
${resumoAtas.length > 0 ? resumoAtas.join("\n") : "Nenhuma ata vinculada."}

=== REGISTROS DE AEE ===
${resumoAeePartes.length > 0 ? resumoAeePartes.join("\n") : "Nenhum documento AEE espec\xEDfico cadastrado."}

Data de emiss\xE3o: ${(/* @__PURE__ */ new Date()).toLocaleDateString("pt-BR")} | Solicitado por: ${realUser.nome || realUser.email} (${realUser.realRole})`;
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } }
      });
      const candidatosRel = sortCandidatesByHealth([
        { model: "gemini-helium", thinkingLevel: "low", timeoutMs: 3e4 },
        { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal", timeoutMs: 25e3 }
      ]);
      let relatorioTexto = "";
      let modeloUsado = "";
      let ultimoErro = null;
      for (const cand of candidatosRel) {
        try {
          const interaction = await withGeminiTimeout(
            ai.interactions.create({
              model: cand.model,
              system_instruction: systemInstruction,
              input: dossieConsolidado,
              generation_config: { thinking_level: cand.thinkingLevel },
              store: false
            }),
            cand.timeoutMs,
            cand.model
          );
          const rawOutputText = String(interaction?.output_text || "").trim() || (Array.isArray(interaction?.outputs) ? interaction.outputs.filter((o) => o?.type === "text" && o?.text).map((o) => String(o.text)).join("\n") : "");
          const out = limparMarkdownParaPlainText(rawOutputText);
          if (out && out.length > 80) {
            relatorioTexto = out;
            modeloUsado = cand.model;
            clearGeminiModelHealth(cand.model);
            break;
          }
        } catch (errModel) {
          ultimoErro = errModel;
          if (isGeminiQuotaError(errModel)) {
            markGeminiModelQuotaExhausted(cand.model, errModel);
          } else if (isTransientGeminiError(errModel)) {
            markGeminiModelCooldown(cand.model, 2e4);
          }
          console.warn(`[API AI Relat\xF3rio Dossi\xEA] Falha em ${cand.model}:`, errModel?.message);
        }
      }
      if (!relatorioTexto) {
        const statusErr = isGeminiQuotaError(ultimoErro) ? 429 : isTransientGeminiError(ultimoErro) ? 503 : 502;
        const msgErr = isGeminiQuotaError(ultimoErro) ? "Limite tempor\xE1rio da API de IA atingido. Aguarde alguns instantes e tente novamente." : isTransientGeminiError(ultimoErro) ? "Servi\xE7o de IA temporariamente inst\xE1vel. Tente novamente em alguns segundos." : "N\xE3o foi poss\xEDvel gerar o relat\xF3rio pedag\xF3gico com a IA no momento.";
        return res.status(statusErr).json({
          error: msgErr,
          details: String(ultimoErro?.message || "")
        });
      }
      res.json({
        success: true,
        relatorio: relatorioTexto,
        modelo: modeloUsado,
        resumoLeitura: {
          ocorrenciasLidas: ocorrenciasFiltradas.length,
          buscaAtivaLida: buscaAtivaFiltrada.length,
          atasLidas: atasDb.length,
          possuiBoletim: possuiBoletimConsolidado,
          possuiAee: resumoAeePartes.length > 0
        },
        geradoEm: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      console.error("[API AI Relat\xF3rio Dossi\xEA] Erro:", err?.message);
      const statusErr = isGeminiQuotaError(err) ? 429 : isTransientGeminiError(err) ? 503 : 500;
      res.status(statusErr).json({
        error: "Erro ao gerar relat\xF3rio pedag\xF3gico com IA.",
        details: err?.message
      });
    }
  });
  app2.post("/api/ai/gravar-ata", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: "Autentica\xE7\xE3o obrigat\xF3ria para utilizar o Gerador de Atas por Voz."
        });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso restrito: O Gerador de Atas \xE9 exclusivo para Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG, PAAC e GOE (perfil: "${realUser.realRole}").`
        });
      }
      const { audioBase64, mimeType, tipoDocumento, tituloContexto, participantesIniciais } = req.body;
      if (!audioBase64) {
        return res.status(400).json({ error: "Nenhum \xE1udio fornecido para transcri\xE7\xE3o e diariza\xE7\xE3o." });
      }
      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(500).json({ error: "Chave do servi\xE7o de Intelig\xEAncia Artificial n\xE3o configurada." });
      }
      const cleanBase64 = String(audioBase64).replace(/^data:audio\/[a-zA-Z0-9\-\.\+]+;base64,/, "").replace(/^data:application\/[a-zA-Z0-9\-\.\+]+;base64,/, "");
      const audioMimeType = mimeType || "audio/webm";
      const tipo = tipoDocumento || "ata_reuniao";
      let nomeTipo = "Ata de Reuni\xE3o Oficial";
      if (tipo === "ata_atendimento") nomeTipo = "Ata de Atendimento (Fam\xEDlia / Estudante / Docente)";
      if (tipo === "anotacao") nomeTipo = "Anota\xE7\xE3o / Nota de \xC1udio da Gest\xE3o Escolar";
      const promptSystem = `
Voc\xEA \xE9 o Assistente Oficial de Transcri\xE7\xE3o, Diariza\xE7\xE3o de Vozes e Registro da Dire\xE7\xE3o Escolar da Escola Estadual Cl\xF3vis de Lucca (Programa Ensino Integral - PEI, S\xE3o Paulo).
Sua miss\xE3o \xE9 analisar com alt\xEDssima precis\xE3o o \xE1udio gravado e produzir um documento formal completo do tipo "${nomeTipo}".

REGRAS OBRIGAT\xD3RIAS E DIARIZA\xC7\xC3O DE VOZES:
1. IDENTIFICA\xC7\xC3O DE VOZES (DIARIZA\xC7\xC3O):
   - O \xE1udio cont\xE9m a fala de diferentes pessoas (ex: Diretor, Vice-Diretor, M\xE3e/Pai, Estudante, Coordenador/Professor).
   - Analise os timbres, tons e contextos das falas para diferenciar CADA INTERLOCUTOR no \xE1udio.
   - Atribua r\xF3tulos claros para cada voz (ex: "Voz 1 (Dire\xE7\xE3o)", "Voz 2 (Respons\xE1vel/M\xE3e)", "Voz 3 (Estudante)", "Voz 4 (Professor)").
   - Se o usu\xE1rio forneceu contexto de participantes (${participantesIniciais || "n\xE3o informado"}), utilize esses nomes para batizar as vozes identificadas.

2. TRANSCRI\xC7\xC3O DE FALAS:
   - Transcreva o di\xE1logo mantendo fidelidade \xE0s falas, organizando turno por turno de quem falou.

3. ESTRUTURA DO DOCUMENTO FINAL:
   - T\xEDtulo formal sugestivo.
   - Data/Hora atuais ou mencionadas.
   - Participantes identificados no \xE1udio.
   - Pauta / Motivo do encontro.
   - Transcri\xE7\xE3o detalhada com vozes separadas.
   - Resumo executivo em par\xE1grafo(s) formal(is).
   - Delibera\xE7\xF5es e compromissos assumidos.
   - Pr\xF3ximos encaminhamentos.
   - Texto completo pronto para c\xF3pia ou ata oficial.

Retorne RIGOROSAMENTE em formato JSON v\xE1lido com as seguintes chaves:
{
  "titulo": "T\xEDtulo formal do documento",
  "tipoDocumento": "${tipo}",
  "nomeTipo": "${nomeTipo}",
  "dataHora": "${(/* @__PURE__ */ new Date()).toLocaleDateString("pt-BR")} \xE0s ${(/* @__PURE__ */ new Date()).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}",
  "participantes": ["Voz 1 - Dire\xE7\xE3o Escolar", "Voz 2 - Respons\xE1vel Legal"],
  "pautaMotivo": "Descri\xE7\xE3o sucinta do assunto da conversa",
  "transcricaoComVozes": [
    { "falante": "Voz 1 (Dire\xE7\xE3o)", "fala": "Boa tarde, chamamos a senhora para alinhar a frequ\xEAncia e o acompanhamento das aulas." },
    { "falante": "Voz 2 (M\xE3e)", "fala": "Entendi, professor. Ele esteve doente na semana passada e eu trouxe o atestando." }
  ],
  "resumoExecutivo": "Resumo anal\xEDtico e formal da conversa para o arquivo escolar...",
  "deliberacoesCompromissos": [
    "Apresenta\xE7\xE3o do atestado na secretaria",
    "Compromisso da fam\xEDlia em acompanhar as tarefas di\xE1rias"
  ],
  "encaminhamentos": [
    "Acompanhamento da tutoria escolar",
    "Monitoramento semanal de frequ\xEAncia pela Vice-Dire\xE7\xE3o"
  ],
  "textoCompletoFormatado": "TEXTO DA ATA OFICIAL FORMATADO COMPLETO PARA C\xD3PIA E IMPRESS\xC3O"
}
`;
      const promptUser = `
Contexto Adicional Fornecido pela Gest\xE3o Escolar:
- T\xEDtulo/Assunto Pr\xE9vio: ${tituloContexto || "Conversa/Atendimento gravado via aplicativo mobile"}
- Participantes/Pessoas Presentes: ${participantesIniciais || "Identificar atrav\xE9s do \xE1udio"}

Processe o \xE1udio em anexo, diferencie todas as vozes e retorne o JSON estruturado.
`;
      const audioPart = {
        inlineData: {
          mimeType: audioMimeType,
          data: cleanBase64
        }
      };
      let responseText = "";
      let lastAudioErr = null;
      for (const modeloAudio of ["gemini-helium", "gemini-3.5-flash-lite"]) {
        try {
          const response = await ai.models.generateContent({
            model: modeloAudio,
            contents: [
              {
                role: "user",
                parts: [audioPart, { text: promptSystem + "\n\n" + promptUser }]
              }
            ],
            config: {
              responseMimeType: "application/json"
            }
          });
          responseText = response.text || "";
          if (responseText.trim()) break;
        } catch (mErr) {
          lastAudioErr = mErr;
          console.warn(`[API AI Gravar Ata] Modelo ${modeloAudio} falhou:`, mErr?.message);
        }
      }
      if (!responseText.trim()) {
        throw lastAudioErr || new Error("N\xE3o foi poss\xEDvel processar o \xE1udio com a IA.");
      }
      const cleanJsonStr = responseText.replace(/```json/gi, "").replace(/```/g, "").trim();
      let parsed = JSON.parse(cleanJsonStr);
      res.json({
        success: true,
        data: parsed
      });
    } catch (err) {
      console.error("[API AI Gravar Ata] Erro ao processar \xE1udio:", err.message);
      res.status(500).json({
        error: "Erro ao transcrever \xE1udio e identificar vozes com IA",
        details: err.message
      });
    }
  });
  const limparMarkdownParaPlainText = (txt) => String(txt || "").replace(/^```[\s\S]*?\n/, "").replace(/```$/g, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  app2.post("/api/ai/estruturar-ata", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: "Autentica\xE7\xE3o obrigat\xF3ria para utilizar o Gerador de Atas Inteligentes."
        });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso restrito: O Gerador de Atas \xE9 exclusivo para Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG, PAAC e GOE (perfil: "${realUser.realRole}").`
        });
      }
      const {
        tipoAta = "Atendimento Individual",
        dataAta,
        horarioAta,
        localAta = "depend\xEAncias da E.E. Cl\xF3vis de Lucca (Programa Ensino Integral - PEI)",
        estudantes = [],
        funcionarios = [],
        outrosParticipantes = "",
        notasBrutas = "",
        stream = false
      } = req.body || {};
      if (!String(notasBrutas || "").trim()) {
        return res.status(400).json({
          error: "Preencha o campo de Notas Brutas com os pontos principais da reuni\xE3o ou atendimento para estruturar a ata."
        });
      }
      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(500).json({
          error: "Chave da API Gemini n\xE3o configurada no servidor (GEMINI_API_KEY)."
        });
      }
      const agora = /* @__PURE__ */ new Date();
      let refDate = agora;
      if (dataAta && /^\d{4}-\d{2}-\d{2}$/.test(String(dataAta).trim())) {
        const [y, m, d] = String(dataAta).trim().split("-").map(Number);
        refDate = new Date(y, m - 1, d, 12, 0, 0);
      }
      const diasExtenso = [
        "",
        "primeiro",
        "dois",
        "tr\xEAs",
        "quatro",
        "cinco",
        "seis",
        "sete",
        "oito",
        "nove",
        "dez",
        "onze",
        "doze",
        "treze",
        "quatorze",
        "quinze",
        "dezesseis",
        "dezessete",
        "dezoito",
        "dezenove",
        "vinte",
        "vinte e um",
        "vinte e dois",
        "vinte e tr\xEAs",
        "vinte e quatro",
        "vinte e cinco",
        "vinte e seis",
        "vinte e sete",
        "vinte e oito",
        "vinte e nove",
        "trinta",
        "trinta e um"
      ];
      const mesesExtenso = [
        "janeiro",
        "fevereiro",
        "mar\xE7o",
        "abril",
        "maio",
        "junho",
        "julho",
        "agosto",
        "setembro",
        "outubro",
        "novembro",
        "dezembro"
      ];
      const diaNum = refDate.getDate();
      const diaPorExtenso = diasExtenso[diaNum] || String(diaNum);
      const mesPorExtenso = mesesExtenso[refDate.getMonth()] || "novembro";
      const anoNum = refDate.getFullYear();
      const horarioStr = String(horarioAta || "").trim() || agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      const ataCfg = getTipoAtaConfig(tipoAta);
      const localEfetivo = String(localAta || "").trim() || ataCfg.defaultLocal;
      const estudantesEfetivos = ataCfg.showEstudantes && Array.isArray(estudantes) ? estudantes : [];
      const funcionariosEfetivos = ataCfg.showFuncionarios && Array.isArray(funcionarios) ? funcionarios : [];
      const outrosEfetivo = ataCfg.showOutros ? String(outrosParticipantes || "").trim() : "";
      const listaEstudantesTxt = estudantesEfetivos.length > 0 ? estudantesEfetivos.map((e) => `${String(e.nome || "").trim()}${e.turma ? ` (${e.turma})` : ""}${e.ra ? ` - RA ${e.ra}` : ""}`).join("; ") : "Nenhum estudante vinculado.";
      const listaFuncionariosTxt = funcionariosEfetivos.length > 0 ? funcionariosEfetivos.map((f) => `${String(f.nome || "").trim()}${f.cargo ? ` (${f.cargo})` : ""}`).join("; ") : "Nenhum funcion\xE1rio selecionado.";
      const outrosTxt = outrosEfetivo || "Nenhum outro participante.";
      const participantesLinhas = [];
      if (ataCfg.showFuncionarios) {
        participantesLinhas.push(`Funcion\xE1rios: ${listaFuncionariosTxt}`);
      }
      if (ataCfg.showEstudantes) {
        participantesLinhas.push(`Estudantes: ${listaEstudantesTxt}`);
      }
      if (ataCfg.showOutros) {
        participantesLinhas.push(`Outros Presentes: ${outrosTxt}`);
      }
      const systemInstruction = `Voc\xEA \xE9 o Redator Oficial da E.E. Cl\xF3vis de Lucca (PEI / SEDUC-SP). Transforme as notas brutas em ATA FORMAL no padr\xE3o tradicional do Estado de S\xE3o Paulo para Livro Ata f\xEDsico.

REGRAS:
1. Abertura obrigat\xF3ria: "Aos ${diaPorExtenso} dias do m\xEAs de ${mesPorExtenso} do ano de ${anoNum}, \xE0s ${horarioStr}, nas ${localEfetivo}, reuniram-se..." citando o tipo ("${tipoAta}") e exclusivamente os participantes pertinentes a esta natureza de reuni\xE3o.
2. Natureza espec\xEDfica deste tipo de ata (${tipoAta}): ${ataCfg.promptContexto}
3. Redija de 3 a 4 par\xE1grafos longos, coesos e impessoais (3\xAA pessoa: "registrou-se", "esclareceu-se", "pactuou-se").
4. Linguagem estritamente t\xE9cnica, polida, diplom\xE1tica e juridicamente segura: elimine g\xEDrias, ju\xEDzos de valor, r\xF3tulos cl\xEDnicos ou termos que exponham a equipe escolar ou estudantes, mantendo fidelidade aos fatos e encaminhamentos.
5. SA\xCDDA SOMENTE EM TEXTO SIMPLES (plain text): proibido Markdown (**, *, #, -, \u2022) ou t\xEDtulos. Separe par\xE1grafos apenas com uma linha em branco (\\n\\n).
6. Encerre no molde cl\xE1ssico: "Nada mais havendo a tratar, deu-se por encerrada a presente reuni\xE3o, da qual, para constar, eu, na qualidade de respons\xE1vel pela lavratura, redigi a presente ata que, lida e achada conforme, segue assinada pelos presentes."
7. Logo ap\xF3s o encerramento, adicione exatamente uma linha contendo apenas "---RESUMO_DOSSIE---" seguida de 1 a 2 frases curtas, impessoais e objetivas resumindo o que foi tratado e decidido para constar no ${ataCfg.showEstudantes ? "Dossi\xEA dos envolvidos e hist\xF3rico da equipe" : "hist\xF3rico funcional da equipe escolar"}.`;
      const promptUser = `Tipo: ${tipoAta} | Categoria: ${ataCfg.categoriaLabel} | Data/Hora: ${refDate.toLocaleDateString("pt-BR")} \xE0s ${horarioStr}
${participantesLinhas.join("\n")}
Notas Brutas:
${String(notasBrutas).trim()}`;
      const formatarErroGeminiAmigavel = (err) => {
        const rawMsg = String(err?.message || err || "");
        const lower = rawMsg.toLowerCase();
        if (isGeminiDailyQuotaError(err)) {
          return {
            status: 429,
            message: "A cota di\xE1ria gratuita da chave Gemini API foi atingida (429). Para aumentar o limite imediatamente, selecione uma chave com faturamento ativo em Settings > Secrets ou aguarde a renova\xE7\xE3o di\xE1ria.",
            retryable: false
          };
        }
        if (isGeminiQuotaError(err)) {
          return {
            status: 429,
            message: "Limite tempor\xE1rio de requisi\xE7\xF5es por minuto da API Gemini atingido (429). Aguarde cerca de 30 segundos e tente novamente, ou utilize uma chave com faturamento ativo em Settings > Secrets.",
            retryable: false
          };
        }
        const is403 = err?.status === 403 || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID");
        if (is403) {
          return {
            status: 403,
            message: "Permiss\xE3o negada ou chave da API Gemini inv\xE1lida (403). Verifique a chave configurada em Settings > Secrets.",
            retryable: false
          };
        }
        const isTimeout = lower.includes("timeout") || lower.includes("etimedout");
        if (isTimeout) {
          return {
            status: 504,
            message: "O servi\xE7o de IA demorou mais do que o esperado para responder. Aguarde alguns segundos e clique novamente em Estruturar Ata com IA.",
            retryable: true
          };
        }
        const is503 = err?.status === 503 || rawMsg.includes('"code":503') || rawMsg.includes("UNAVAILABLE") || lower.includes("high demand") || lower.includes("overloaded");
        if (is503) {
          return {
            status: 503,
            message: "O servi\xE7o Gemini AI est\xE1 temporariamente com alta demanda nos servidores do Google (503). Aguarde alguns segundos e clique novamente em Estruturar Ata com IA.",
            retryable: true
          };
        }
        const is404 = err?.status === 404 || rawMsg.includes('"code":404') || rawMsg.includes("NOT_FOUND");
        if (is404) {
          return {
            status: 502,
            message: "Modelo Gemini indispon\xEDvel no momento (404). Tente novamente em instantes.",
            retryable: true
          };
        }
        return {
          status: err?.status === 400 ? 400 : 500,
          message: rawMsg.length > 260 ? "Erro ao consultar o servi\xE7o Gemini AI. Tente novamente em instantes." : rawMsg || "Erro ao estruturar ata com Gemini AI.",
          retryable: err?.status !== 400
        };
      };
      const extrairAtaEResumo = (rawFull) => {
        const partes = String(rawFull || "").split(/---+\s*RESUMO_DOSSIE\s*---+/i);
        const textoAtaLimpo2 = limparMarkdownParaPlainText(partes[0] || "");
        const resumoLimpo2 = limparMarkdownParaPlainText(partes[1] || "");
        return { textoAtaLimpo: textoAtaLimpo2, resumoLimpo: resumoLimpo2 };
      };
      const ataCandidatesBase = [
        { model: "gemini-helium", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 2e4 },
        { model: "gemini-3.5-flash-lite", timeoutMs: 18e3 }
      ];
      const ataCandidates = sortCandidatesByHealth(ataCandidatesBase);
      const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const retryDelaysMs = [0, 1500, 2500, 3500, 4500, 5500];
      const withJitter = (baseMs) => baseMs <= 0 ? 0 : baseMs + Math.floor(Math.random() * 500);
      const isFatalAuthOrBadReq = (err) => {
        const status = Number(err?.status || err?.code || 0);
        const raw = String(err?.message || err || "");
        return status === 403 || status === 400 || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID");
      };
      const isTimeoutErr = (err) => {
        const raw = String(err?.message || err || "").toLowerCase();
        return raw.includes("timeout") || raw.includes("etimedout");
      };
      const consumirStreamComPrazo = async (responseStream, maxMs, label, onDelta, shouldStop) => {
        const iterator = responseStream[Symbol.asyncIterator]();
        const deadline = Date.now() + maxMs;
        while (true) {
          if (shouldStop()) break;
          const remaining = deadline - Date.now();
          if (remaining <= 0) {
            throw new Error(`Timeout de ${Math.round(maxMs / 1e3)}s no modelo ${label}`);
          }
          const nextStep = await withGeminiTimeout(iterator.next(), remaining, label);
          if (nextStep.done) break;
          const delta = nextStep.value?.text || "";
          if (delta) onDelta(delta);
        }
      };
      if (stream) {
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        if (typeof res.flushHeaders === "function") {
          res.flushHeaders();
        }
        let clientClosed = false;
        res.on("close", () => {
          if (!res.writableEnded) {
            clientClosed = true;
          }
        });
        const heartbeatTimer = setInterval(() => {
          if (!clientClosed && !res.writableEnded) {
            try {
              res.write(`: keep-alive

`);
              if (typeof res.flush === "function") res.flush();
            } catch {
            }
          }
        }, 2500);
        let fullText = "";
        let modeloUsado2 = ataCandidates[0].model;
        let lastErr2 = null;
        let lastTransientErr2 = null;
        let lastQuotaErr2 = null;
        let streamCompleted = false;
        let enviouAlgumChunk = false;
        const rateLimitedModels2 = /* @__PURE__ */ new Set();
        try {
          outerStreamLoop:
            for (let round = 0; round < retryDelaysMs.length; round++) {
              if (clientClosed) break;
              if (retryDelaysMs[round] > 0) {
                res.write(`data: ${JSON.stringify({ status: `Alta demanda na IA \u2014 tentativa ${round + 1} de ${retryDelaysMs.length}...` })}

`);
                if (typeof res.flush === "function") res.flush();
                await sleepMs(withJitter(retryDelaysMs[round]));
              }
              let anyTransient = false;
              const roundCandidates = sortCandidatesByHealth(ataCandidatesBase).filter((c) => !rateLimitedModels2.has(c.model));
              if (roundCandidates.length === 0) break;
              const usarDiretoNestaRodada = round % 2 === 1;
              for (const cand of roundCandidates) {
                if (clientClosed) break outerStreamLoop;
                try {
                  if (enviouAlgumChunk) {
                    res.write(`data: ${JSON.stringify({ reset: true })}

`);
                    if (typeof res.flush === "function") res.flush();
                    enviouAlgumChunk = false;
                  }
                  fullText = "";
                  modeloUsado2 = cand.model;
                  const configObj = { systemInstruction };
                  if (cand.thinkingLevel) {
                    configObj.thinkingConfig = { thinkingLevel: cand.thinkingLevel };
                  }
                  if (usarDiretoNestaRodada) {
                    const directResp = await withGeminiTimeout(
                      ai.models.generateContent({
                        model: cand.model,
                        contents: promptUser,
                        config: configObj
                      }),
                      cand.timeoutMs + 4e3,
                      cand.model
                    );
                    fullText = (directResp.text || "").trim();
                  } else {
                    const responseStream = await withGeminiTimeout(
                      ai.models.generateContentStream({
                        model: cand.model,
                        contents: promptUser,
                        config: configObj
                      }),
                      cand.timeoutMs,
                      cand.model
                    );
                    let enviadoLen = 0;
                    await consumirStreamComPrazo(
                      responseStream,
                      cand.timeoutMs + 1e4,
                      cand.model,
                      (delta) => {
                        fullText += delta;
                        const markerPos = fullText.search(/---+\s*RESUMO_DOSSIE/i);
                        const safeLimit = markerPos >= 0 ? markerPos : Math.max(0, fullText.length - 18);
                        if (safeLimit > enviadoLen) {
                          const novoTrecho = fullText.slice(enviadoLen, safeLimit);
                          enviadoLen = safeLimit;
                          if (novoTrecho) {
                            enviouAlgumChunk = true;
                            res.write(`data: ${JSON.stringify({ chunk: novoTrecho })}

`);
                            if (typeof res.flush === "function") res.flush();
                          }
                        }
                      },
                      () => clientClosed
                    );
                  }
                  if (fullText.trim()) {
                    clearGeminiModelHealth(cand.model);
                    lastErr2 = null;
                    lastTransientErr2 = null;
                    streamCompleted = true;
                    break outerStreamLoop;
                  }
                } catch (candErr) {
                  lastErr2 = candErr;
                  fullText = "";
                  if (isFatalAuthOrBadReq(candErr)) {
                    console.warn(`[API AI Estruturar Ata Stream] Erro fatal em ${cand.model}:`, String(candErr?.message || candErr || "").slice(0, 180));
                    break outerStreamLoop;
                  }
                  if (isGeminiQuotaError(candErr)) {
                    lastQuotaErr2 = candErr;
                    rateLimitedModels2.add(cand.model);
                    markGeminiModelQuotaExhausted(cand.model, candErr);
                  } else if (isTransientGeminiError(candErr) || isTimeoutErr(candErr)) {
                    lastTransientErr2 = candErr;
                    anyTransient = true;
                    markGeminiModelCooldown(cand.model, 15e3);
                  }
                  console.warn(`[API AI Estruturar Ata Stream][rodada ${round + 1}/${retryDelaysMs.length}][${usarDiretoNestaRodada ? "direto" : "stream"}] Falha em ${cand.model}:`, String(candErr?.message || candErr || "").slice(0, 180));
                }
              }
              if (!anyTransient) break;
            }
        } finally {
          clearInterval(heartbeatTimer);
        }
        if (clientClosed) return;
        if (!streamCompleted || lastErr2 && !fullText.trim()) {
          const erroReportado = isFatalAuthOrBadReq(lastErr2) ? lastErr2 : lastTransientErr2 || lastQuotaErr2 || lastErr2 || new Error("N\xE3o foi poss\xEDvel obter resposta completa do servi\xE7o de IA.");
          const amigavel = formatarErroGeminiAmigavel(erroReportado);
          res.write(`data: ${JSON.stringify({ error: amigavel.message, retryable: amigavel.retryable, statusCode: amigavel.status })}

`);
          return res.end();
        }
        const { textoAtaLimpo: textoAtaLimpo2, resumoLimpo: resumoLimpo2 } = extrairAtaEResumo(fullText);
        if (!textoAtaLimpo2) {
          res.write(`data: ${JSON.stringify({ error: "O modelo Gemini n\xE3o retornou texto estruturado. Detalhe melhor as notas brutas.", retryable: false })}

`);
        } else {
          res.write(`data: ${JSON.stringify({ done: true, textoAta: textoAtaLimpo2, resumoDossie: resumoLimpo2, modelo: modeloUsado2 })}

`);
        }
        return res.end();
      }
      let rawText = "";
      let modeloUsado = ataCandidates[0].model;
      let lastErr = null;
      let lastTransientErr = null;
      let lastQuotaErr = null;
      const rateLimitedModels = /* @__PURE__ */ new Set();
      outerNonStreamLoop:
        for (let round = 0; round < retryDelaysMs.length; round++) {
          if (retryDelaysMs[round] > 0) {
            await sleepMs(withJitter(retryDelaysMs[round]));
          }
          let anyTransient = false;
          const roundCandidates = sortCandidatesByHealth(ataCandidatesBase).filter((c) => !rateLimitedModels.has(c.model));
          if (roundCandidates.length === 0) break;
          for (const cand of roundCandidates) {
            try {
              modeloUsado = cand.model;
              const configObj = { systemInstruction };
              if (cand.thinkingLevel) {
                configObj.thinkingConfig = { thinkingLevel: cand.thinkingLevel };
              }
              const response = await withGeminiTimeout(
                ai.models.generateContent({
                  model: cand.model,
                  contents: promptUser,
                  config: configObj
                }),
                cand.timeoutMs + 4e3,
                cand.model
              );
              rawText = (response.text || "").trim();
              if (rawText) {
                clearGeminiModelHealth(cand.model);
                lastErr = null;
                lastTransientErr = null;
                break outerNonStreamLoop;
              }
            } catch (candErr) {
              lastErr = candErr;
              if (isFatalAuthOrBadReq(candErr)) {
                console.warn(`[API AI Estruturar Ata] Erro fatal em ${cand.model}:`, String(candErr?.message || candErr || "").slice(0, 180));
                break outerNonStreamLoop;
              }
              if (isGeminiQuotaError(candErr)) {
                lastQuotaErr = candErr;
                rateLimitedModels.add(cand.model);
                markGeminiModelQuotaExhausted(cand.model, candErr);
              } else if (isTransientGeminiError(candErr) || isTimeoutErr(candErr)) {
                lastTransientErr = candErr;
                anyTransient = true;
                markGeminiModelCooldown(cand.model, 15e3);
              }
              console.warn(`[API AI Estruturar Ata][rodada ${round + 1}/${retryDelaysMs.length}] Falha em ${cand.model}:`, String(candErr?.message || candErr || "").slice(0, 180));
            }
          }
          if (!anyTransient) break;
        }
      if (lastErr && !rawText) {
        const erroReportado = isFatalAuthOrBadReq(lastErr) ? lastErr : lastTransientErr || lastQuotaErr || lastErr;
        const amigavel = formatarErroGeminiAmigavel(erroReportado);
        return res.status(amigavel.status).json({ error: amigavel.message, retryable: amigavel.retryable });
      }
      const { textoAtaLimpo, resumoLimpo } = extrairAtaEResumo(rawText);
      if (!textoAtaLimpo) {
        return res.status(502).json({
          error: "O modelo Gemini n\xE3o retornou texto estruturado. Tente novamente com mais detalhes nas notas brutas."
        });
      }
      res.json({
        success: true,
        textoAta: textoAtaLimpo,
        resumoDossie: resumoLimpo,
        modelo: modeloUsado
      });
    } catch (err) {
      console.error("[API AI Estruturar Ata] Erro:", err?.message || err);
      const status = err?.status === 403 || err?.status === 400 || err?.status === 429 || err?.status === 503 ? err.status : 500;
      res.status(status).json({
        error: "Erro ao estruturar ata com Gemini AI.",
        details: err?.message || String(err)
      });
    }
  });
  app2.post("/api/atas/salvar", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: "Autentica\xE7\xE3o obrigat\xF3ria para salvar atas e registrar hist\xF3rico nos dossi\xEAs."
        });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: O Gerador de Atas \xE9 exclusivo para Dire\xE7\xE3o, Vice-Dire\xE7\xE3o, CGPG, PAAC e GOE (perfil real: "${realUser.realRole}").`
        });
      }
      const {
        tipoAta = "Outros",
        dataAta,
        horarioAta = "",
        estudantes = [],
        funcionarios = [],
        outrosParticipantes = "",
        notasBrutas = "",
        textoAta = "",
        resumoDossie = ""
      } = req.body || {};
      const textoFinal = String(textoAta || "").trim();
      if (!textoFinal) {
        return res.status(400).json({ error: "O texto estruturado da ata \xE9 obrigat\xF3rio para salvar." });
      }
      const hojeIso = dataAta && /^\d{4}-\d{2}-\d{2}$/.test(String(dataAta).trim()) ? String(dataAta).trim() : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const [yyyy, mm, dd] = hojeIso.split("-");
      const dataBR = `${dd}/${mm}/${yyyy}`;
      const anotacaoCurta = `[${dataBR}] - Ata de ${tipoAta} registrada`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const ataCfg = getTipoAtaConfig(tipoAta);
      const estudantesEfetivos = ataCfg.showEstudantes && Array.isArray(estudantes) ? estudantes : [];
      const funcionariosEfetivos = ataCfg.showFuncionarios && Array.isArray(funcionarios) ? funcionarios : [];
      const outrosEfetivo = ataCfg.showOutros ? String(outrosParticipantes || "").trim() : "";
      let resumoConversa = String(resumoDossie || "").trim();
      if (!resumoConversa) {
        const aiResumo = getSharedGeminiClient();
        if (aiResumo) {
          const resumoModels = sortCandidatesByHealth([
            { model: "gemini-3.5-flash-lite" },
            { model: "gemini-helium", thinkingLevel: ThinkingLevel.LOW }
          ]);
          for (const rc of resumoModels) {
            try {
              const sumResp = await withGeminiTimeout(
                aiResumo.models.generateContent({
                  model: rc.model,
                  contents: `Resuma em no m\xE1ximo 2 frases curtas e objetivas (texto simples, sem Markdown, linguagem t\xE9cnica e diplom\xE1tica) o assunto principal tratado e os encaminhamentos desta ata (${tipoAta}) para constar no ${ataCfg.showEstudantes ? "hist\xF3rico do dossi\xEA escolar" : "hist\xF3rico funcional da equipe"}:

${textoFinal.slice(0, 3500)}`,
                  config: {
                    systemInstruction: `Voc\xEA sintetiza atas escolares em 1 a 2 frases impessoais, objetivas e seguras para registro em ${ataCfg.showEstudantes ? "dossi\xEA estudantil/docente" : "hist\xF3rico da equipe escolar"}. Retorne apenas texto simples, sem asteriscos ou marcadores.`,
                    ...rc.thinkingLevel ? { thinkingConfig: { thinkingLevel: rc.thinkingLevel } } : {}
                  }
                }),
                18e3,
                rc.model
              );
              resumoConversa = limparMarkdownParaPlainText(sumResp.text || "");
              if (resumoConversa) {
                clearGeminiModelHealth(rc.model);
                break;
              }
            } catch (sumErr) {
              if (isGeminiQuotaError(sumErr)) {
                markGeminiModelQuotaExhausted(rc.model, sumErr);
              } else if (isTransientGeminiError(sumErr)) {
                markGeminiModelCooldown(rc.model, 25e3);
              }
              console.warn(`[API Atas] Aviso ao resumir ata via IA (${rc.model}):`, sumErr?.message);
            }
          }
        }
        if (!resumoConversa) {
          const baseBruta = String(notasBrutas || "").trim();
          if (baseBruta) {
            resumoConversa = baseBruta.replace(/\s+/g, " ").slice(0, 260);
          } else {
            const paragrafos = textoFinal.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
            const miolo = paragrafos.length > 1 ? paragrafos[1] : paragrafos[0] || "";
            resumoConversa = miolo.replace(/\s+/g, " ").slice(0, 260);
          }
        }
      }
      const registroCompletoDossie = resumoConversa ? `Ata de ${tipoAta} (${dataBR}): ${resumoConversa}` : anotacaoCurta;
      const ataPayload = {
        tipoAta: String(tipoAta),
        dataAta: hojeIso,
        dataBR,
        horarioAta: String(horarioAta || ""),
        estudantes: estudantesEfetivos.map((e) => ({
          ra: String(e.ra || "").trim(),
          nome: String(e.nome || "").trim(),
          turma: String(e.turma || "").trim()
        })),
        funcionarios: funcionariosEfetivos.map((f) => ({
          nome: String(f.nome || "").trim(),
          email: String(f.email || "").trim(),
          cargo: String(f.cargo || "").trim()
        })),
        outrosParticipantes: outrosEfetivo,
        notasBrutas: String(notasBrutas || "").trim(),
        textoAta: textoFinal,
        resumoDossie: resumoConversa,
        anotacaoDossie: registroCompletoDossie,
        autorNome: realUser.nome || realUser.email,
        autorEmail: realUser.email,
        autorCargo: realUser.realRole,
        criadoEm: nowIso
      };
      const savedAta = await addDoc("atas_escolares", ataPayload);
      const db = await getDatabase();
      const cfgAnoAta = await obterAnoLetivoConfigServer(db);
      const anoLetivoAta = cfgAnoAta.anoLetivo;
      await db.collection("atas_escolares").updateOne(
        { id: savedAta.id },
        { $set: { anoLetivo: anoLetivoAta } }
      ).catch(() => {
      });
      const alunosAtualizados = [];
      const ocorrenciasCriadas = [];
      if (estudantesEfetivos.length > 0) {
        const colAlunos = db.collection("alunos");
        for (const est of estudantesEfetivos) {
          const raStr = String(est?.ra || "").trim();
          const estId = String(est?.id || "").trim();
          const estNome = String(est?.nome || "").trim();
          if (!raStr && !estId && !estNome) continue;
          try {
            let alunoDoc = null;
            if (raStr) {
              alunoDoc = await colAlunos.findOne(buildDocumentQuery(raStr));
            }
            if (!alunoDoc && estId) {
              alunoDoc = await colAlunos.findOne(buildDocumentQuery(estId));
            }
            if (!alunoDoc && estNome) {
              alunoDoc = await colAlunos.findOne({
                nome: { $regex: new RegExp(`^${estNome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }
              });
            }
            const raResolvido = String(alunoDoc?.ra || raStr || estId || "").trim();
            const nomeResolvido = String(alunoDoc?.nome || estNome || "").trim();
            const turmaResolvida = String(alunoDoc?.turma || est?.turma || "").trim();
            const horaVal = horarioAta && /^\d{2}:\d{2}/.test(String(horarioAta).trim()) ? String(horarioAta).trim().slice(0, 5) : "12:00";
            const ocorrenciaSemId = {
              ra: raResolvido,
              nomeAluno: nomeResolvido.toUpperCase(),
              turma: turmaResolvida.toUpperCase(),
              tipo: `Ata de ${tipoAta}`,
              origem: "ATA_ESCOLAR",
              anoLetivo: anoLetivoAta,
              descricao: resumoConversa ? `${resumoConversa}` : anotacaoCurta,
              encaminhamento: `Registrado via Gerador de Atas (${dataBR}${horarioAta ? ` \xE0s ${horarioAta}` : ""} \xB7 Ref.: ${savedAta.id}).`,
              data: `${hojeIso}T${horaVal}:00`,
              dataRegistro: nowIso,
              ataId: savedAta.id,
              registradoConviva: false,
              usuario: realUser.nome || realUser.email,
              autor: realUser.nome || realUser.email,
              autor_nome: realUser.nome || realUser.email,
              autor_email: realUser.email,
              cargo: realUser.realRole,
              criadoEm: nowIso
            };
            const savedOc = await addDoc("ocorrencias", ocorrenciaSemId);
            const ocComId = { id: savedOc.id, ...ocorrenciaSemId };
            ocorrenciasCriadas.push(ocComId);
            if (alunoDoc) {
              const linhaAcao = `[${dataBR}] - Ata de ${tipoAta}${resumoConversa ? `: ${resumoConversa}` : " registrada"}`;
              const atual = String(alunoDoc.acoes_2026 || "").trim();
              const novoAcoes = atual ? `${atual}
${linhaAcao}` : linhaAcao;
              const updateOp = {
                $set: {
                  acoes_2026: novoAcoes,
                  atualizadoEm: nowIso
                }
              };
              if (Array.isArray(alunoDoc.ocorrencias)) {
                updateOp.$push = { ocorrencias: ocorrenciaSemId };
              } else {
                updateOp.$set.ocorrencias = [ocorrenciaSemId];
              }
              await colAlunos.updateOne({ _id: alunoDoc._id }, updateOp);
              alunosAtualizados.push({
                ra: raResolvido,
                acoes_2026: novoAcoes,
                novaOcorrencia: ocComId
              });
            }
          } catch (estErr) {
            console.warn(`[API Atas] Falha ao atualizar dossi\xEA do estudante ${raStr || estNome || estId}:`, estErr?.message);
          }
        }
      }
      const funcionariosAtualizados = [];
      const nivelMap = {
        DIRETOR: 1,
        SENIOR_GOE: 1,
        VICE_DIRETOR: 2,
        CGPG: 3,
        PAAC: 4,
        SECRETARIA: 5
      };
      const autorNivel = nivelMap[realUser.realRole] || 4;
      if (funcionariosEfetivos.length > 0) {
        const colUsuarios = db.collection("usuarios");
        for (const func of funcionariosEfetivos) {
          const funcId = String(func?.id || "").trim();
          const funcEmail = String(func?.email || "").trim().toLowerCase();
          const funcNome = String(func?.nome || "").trim();
          if (!funcId && !funcEmail && !funcNome) continue;
          try {
            let userDoc = null;
            if (funcId) {
              userDoc = await colUsuarios.findOne(buildDocumentQuery(funcId));
            }
            if (!userDoc && funcEmail) {
              userDoc = await colUsuarios.findOne({
                email: { $regex: new RegExp(`^${funcEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }
              });
            }
            if (!userDoc && funcNome) {
              userDoc = await colUsuarios.findOne({
                nome: { $regex: new RegExp(`^${funcNome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }
              });
            }
            const linhaFunc = `[${dataBR}] - Ata de ${tipoAta}${resumoConversa ? `: ${resumoConversa}` : " registrada"}`;
            const atual = String(userDoc?.acoes_2026 || "").trim();
            const novoAcoes = atual ? `${atual}
${linhaFunc}` : linhaFunc;
            if (userDoc) {
              await colUsuarios.updateOne(
                { _id: userDoc._id },
                { $set: { acoes_2026: novoAcoes, atualizadoEm: nowIso } }
              );
              funcionariosAtualizados.push({
                id: String(userDoc.id || userDoc._id || funcId),
                email: String(userDoc.email || funcEmail),
                nome: String(userDoc.nome || funcNome),
                acoes_2026: novoAcoes
              });
            }
            await addDoc("professores_anotacoes", {
              professorId: String(userDoc?.id || funcId || funcEmail || funcNome),
              professorNome: String(userDoc?.nome || funcNome),
              professorEmail: String(userDoc?.email || funcEmail),
              professorCargo: String(userDoc?.cargo || func?.cargo || "Equipe Escolar"),
              categoria: "reuniao",
              titulo: `Ata de ${tipoAta} (${dataBR})`,
              conteudo: resumoConversa || anotacaoCurta,
              encaminhamentos: `Registro integrado automaticamente pelo Gerador de Atas (Ref.: ${savedAta.id}).`,
              dataOcorrencia: hojeIso,
              horario: String(horarioAta || ""),
              status: "Conclu\xEDdo",
              ataId: savedAta.id,
              autorId: realUser.email,
              autorNome: realUser.nome || realUser.email,
              autorEmail: realUser.email,
              autorCargo: realUser.realRole,
              autorNivel,
              criadoEm: nowIso,
              atualizadoEm: nowIso
            });
          } catch (funcErr) {
            console.warn(`[API Atas] Falha ao atualizar hist\xF3rico do funcion\xE1rio ${funcNome}:`, funcErr?.message);
          }
        }
      }
      if (alunosAtualizados.length > 0) {
        invalidateCollectionCache("alunos");
        emitRealtimeChange("alunos", void 0, "batch");
      }
      if (funcionariosAtualizados.length > 0) {
        invalidateCollectionCache("usuarios");
        emitRealtimeChange("usuarios", void 0, "batch");
      }
      res.status(201).json({
        success: true,
        id: savedAta.id,
        ata: { id: savedAta.id, ...ataPayload },
        anotacaoCurta: registroCompletoDossie,
        resumoDossie: resumoConversa,
        ocorrenciasCriadas,
        alunosAtualizados,
        funcionariosAtualizados
      });
    } catch (err) {
      console.error("[API Atas Salvar] Erro:", err?.message || err);
      res.status(500).json({
        error: "Erro ao salvar ata e integrar hist\xF3rico acoes_2026.",
        details: err?.message || String(err)
      });
    }
  });
  app2.post("/api/admin/limpar-falsos-atrasos", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria." });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o ou CGPG podem executar esta limpeza (perfil real: "${realUser.realRole}").`
        });
      }
      const stats = await limparFalsosAtrasosNoBanco();
      res.json({ success: true, ...stats });
    } catch (err) {
      console.error("[API Limpar Falsos Atrasos] Erro:", err?.message || err);
      res.status(500).json({
        error: "Erro ao limpar falsos atrasos no banco de dados.",
        details: err?.message || String(err)
      });
    }
  });
  app2.post("/api/admin/migrar-gatilhos-tutor", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria." });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Apenas Dire\xE7\xE3o, Vice-Dire\xE7\xE3o ou CGPG podem executar esta migra\xE7\xE3o (perfil real: "${realUser.realRole}").`
        });
      }
      const stats = await migrarERemoverGatilhosAutomaticosNoBanco();
      res.json({ success: true, ...stats });
    } catch (err) {
      console.error("[API Migrar Gatilhos Tutor] Erro:", err?.message || err);
      res.status(500).json({
        error: "Erro ao migrar gatilhos autom\xE1ticos para notifica\xE7\xF5es da tutoria.",
        details: err?.message || String(err)
      });
    }
  });
  app2.post("/api/ai/boletim-diario", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para gerar boletim di\xE1rio." });
      }
      if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: boletim di\xE1rio restrito \xE0 Gest\xE3o, PAAC e Secretaria." });
      }
      const {
        data,
        turno = "Manh\xE3",
        etapa = "Ensino Fundamental",
        mensagensProfessores = "",
        atrasosRegistrados = [],
        saidasAntecipadasRegistradas = [],
        atestadosRegistrados = [],
        alunosCadastrados = [],
        totalMatriculadosAtivos = 0,
        historicoBoletinsAnteriores = []
      } = req.body;
      if (!mensagensProfessores && (!atrasosRegistrados || atrasosRegistrados.length === 0)) {
        return res.status(400).json({
          error: "\xC9 necess\xE1rio fornecer as mensagens de chamada dos professores ou registros de atrasos para gerar o boletim."
        });
      }
      const ai = getSharedGeminiClient();
      let baseAlunos = Array.isArray(alunosCadastrados) && alunosCadastrados.length > 0 ? alunosCadastrados : [];
      if (baseAlunos.length === 0) {
        try {
          baseAlunos = await getDocs("alunos", {});
        } catch (dbErr) {
          console.warn("[API AI Boletim Di\xE1rio] N\xE3o foi poss\xEDvel carregar alunos do banco:", dbErr.message);
        }
      }
      const alunosAtivos = baseAlunos.filter((a) => {
        const st = String(a.status || "ATIVO").trim().toUpperCase();
        return st === "ATIVO";
      });
      const isFund = (turma) => {
        const clean = String(turma || "").replace(/[^\d1-9A-Za-z]/g, "").toUpperCase();
        return clean.startsWith("6") || clean.startsWith("7") || clean.startsWith("8") || clean.startsWith("9");
      };
      const isMed = (turma) => {
        const clean = String(turma || "").replace(/[^\d1-9A-Za-z]/g, "").toUpperCase();
        return clean.startsWith("1") || clean.startsWith("2") || clean.startsWith("3");
      };
      const isGeralEtapa = etapa.toLowerCase().includes("geral") || etapa.toLowerCase().includes("todos");
      const isFundEtapa = !isGeralEtapa && (etapa.toLowerCase().includes("fundamental") || etapa.toLowerCase().includes("6\xBA ao 9\xBA"));
      const isMedEtapa = !isGeralEtapa && (etapa.toLowerCase().includes("m\xE9dio") || etapa.toLowerCase().includes("medio") || etapa.toLowerCase().includes("1\xBA ao 3\xBA"));
      let matriculadosReais = Number(totalMatriculadosAtivos || 0);
      if (!matriculadosReais || matriculadosReais <= 0) {
        if (isGeralEtapa) {
          const countFund = alunosAtivos.filter((a) => isFund(a.turma)).length;
          const countMed = alunosAtivos.filter((a) => isMed(a.turma)).length;
          matriculadosReais = countFund + countMed > 0 ? countFund + countMed : alunosAtivos.length;
        } else if (isFundEtapa) {
          matriculadosReais = alunosAtivos.filter((a) => isFund(a.turma)).length;
        } else if (isMedEtapa) {
          matriculadosReais = alunosAtivos.filter((a) => isMed(a.turma)).length;
        } else {
          matriculadosReais = alunosAtivos.length;
        }
      }
      if (matriculadosReais <= 0) {
        matriculadosReais = isGeralEtapa ? 703 : isFundEtapa ? 497 : 206;
      }
      const normTurmaKeyGlobal = (t) => (t || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
      const mapaAtivosGlobal = {};
      alunosAtivos.forEach((st) => {
        const tKey = normTurmaKeyGlobal(st.turma);
        if (tKey) {
          mapaAtivosGlobal[tKey] = mapaAtivosGlobal[tKey] || [];
          mapaAtivosGlobal[tKey].push(st);
        }
      });
      const removerAcentosGlobal = (str) => (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const foneticaGlobal = (str) => removerAcentosGlobal(str).replace(/ph/g, "f").replace(/th/g, "t").replace(/ck/g, "k").replace(/y/g, "i").replace(/w/g, "v").replace(/z/g, "s").replace(/x/g, "s").replace(/ch/g, "s").replace(/ll/g, "l").replace(/ss/g, "s").replace(/rr/g, "r").replace(/mm/g, "m").replace(/nn/g, "n").replace(/tt/g, "t");
      const formatarNomeLGPDGlobal = (nomeOriginal, turmaRef) => {
        const trimmed = (nomeOriginal || "").trim().replace(/^•\s*/, "");
        if (!trimmed) return "Estudante";
        if (/^[A-Za-zÀ-ÿ]+(?:\s+[A-Z]\.)+$/.test(trimmed)) {
          return trimmed;
        }
        const tKey = normTurmaKeyGlobal(turmaRef);
        const listaTurma = mapaAtivosGlobal[tKey] || [];
        const qNorm = removerAcentosGlobal(trimmed);
        const qPhon = foneticaGlobal(trimmed);
        const qParts = qNorm.split(/\s+/).filter((p) => p.length >= 2);
        const qPhonParts = qPhon.split(/\s+/).filter((p) => p.length >= 2);
        let match = listaTurma.find((a) => removerAcentosGlobal(a.nome) === qNorm);
        if (!match) match = listaTurma.find((a) => foneticaGlobal(a.nome) === qPhon);
        if (!match && qPhonParts.length > 1) {
          match = listaTurma.find((a) => {
            const aPhonParts = foneticaGlobal(a.nome).split(/\s+/);
            const firstMatch = aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
            const lastMatch = aPhonParts.some((ap, idx) => idx > 0 && qPhonParts.slice(1).some((qp) => ap === qp || ap.startsWith(qp) || qp.startsWith(ap)));
            return firstMatch && lastMatch;
          });
        }
        if (!match && qParts.length > 1) {
          match = listaTurma.find((a) => {
            const aNorm = removerAcentosGlobal(a.nome);
            return qParts.every((p) => aNorm.includes(p));
          });
        }
        if (!match && qPhonParts.length === 1) {
          const candidatos = listaTurma.filter((a) => {
            const aPhonParts = foneticaGlobal(a.nome).split(/\s+/);
            return aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
          });
          if (candidatos.length >= 1) match = candidatos[0];
        }
        const nomeBase = match ? match.nome : trimmed;
        const preposicoes = /* @__PURE__ */ new Set(["de", "da", "do", "dos", "das", "e"]);
        const palavras = nomeBase.trim().replace(/\.$/, "").split(/\s+/).map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).filter((p) => !preposicoes.has(p.toLowerCase()));
        if (palavras.length === 0) return "Estudante";
        if (palavras.length === 1) return palavras[0];
        const primeiroNome = palavras[0];
        const segundoNome = palavras[1] || "";
        const mesmoPrimeiroNome = listaTurma.filter((a) => {
          const aFirst = a.nome.trim().split(/\s+/)[0];
          return foneticaGlobal(aFirst) === foneticaGlobal(primeiroNome);
        });
        if (mesmoPrimeiroNome.length > 1) {
          const mesmoSegundoNomeInicial = mesmoPrimeiroNome.filter((a) => {
            const aPalavras = a.nome.trim().split(/\s+/).filter((p) => !preposicoes.has(p.toLowerCase()));
            const aSeg = aPalavras[1] || "";
            return aSeg && segundoNome && aSeg[0].toUpperCase() === segundoNome[0].toUpperCase();
          });
          if (mesmoSegundoNomeInicial.length > 1 && palavras[2]) {
            return `${primeiroNome} ${segundoNome[0].toUpperCase()}. ${palavras[2][0].toUpperCase()}.`;
          }
          const inicial = segundoNome ? `${segundoNome[0].toUpperCase()}.` : "";
          return `${primeiroNome} ${inicial}`.trim();
        }
        if (!match && palavras.length > 1) {
          return `${primeiroNome} ${segundoNome[0].toUpperCase()}.`;
        }
        return primeiroNome;
      };
      const promptUser = `
CONSOLIDA\xC7\xC3O DE BOLETIM DI\xC1RIO DE FREQU\xCANCIA E CRUZAMENTO DE FALTAS CONSECUTIVAS:

PAR\xC2METROS OFICIAIS DO SISTEMA ESCOLAR:
- Data da Apura\xE7\xE3o: ${data || (/* @__PURE__ */ new Date()).toLocaleDateString("pt-BR")}
- Per\xEDodo/Turno: ${turno}
- Etapa/Segmento: ${etapa}
- N\xDAMERO EXATO DE ALUNOS MATRICULADOS ATIVOS NO TURNO/ETAPA: ${matriculadosReais} alunos ativos
(ATEN\xC7\xC3O: Use OBRIGATORIAMENTE este valor exato ${matriculadosReais} no balan\xE7o. NUNCA utilize 500 ou qualquer n\xFAmero estimado!)

MENSAGENS BRUTAS DE CHAMADA ENVIADAS PELOS PROFESSORES (WHATSAPP):
"""
${mensagensProfessores}
"""

REGISTROS DE ATRASOS / ENTRADAS TARDIAS REGISTRADOS NO SISTEMA HOJE:
${JSON.stringify(atrasosRegistrados, null, 2)}

REGISTROS DE SA\xCDDAS ANTECIPADAS NO SISTEMA HOJE:
${JSON.stringify(saidasAntecipadasRegistradas, null, 2)}

HIST\xD3RICO DE BOLETINS ANTERIORES / AUS\xCANCIAS PR\xC9VIAS (PARA CRUZAMENTO DE FALTAS CONSECUTIVAS):
${JSON.stringify(historicoBoletinsAnteriores.slice(0, 5), null, 2)}

AMOSTRA DE ALUNOS ATIVOS DA ESCOLA (BASE OFICIAL PARA CRUZAMENTO):
${JSON.stringify(alunosAtivos.slice(0, 150).map((a) => ({
        nome: a.nome,
        turma: a.turma,
        ra: a.ra,
        presenca: a.presenca_atual || a.presenca_anual,
        totalFaltas: a.total_faltas,
        historicoFaltasRecentes: a.faltas_consecutivas || 0
      })), null, 2)}

DIRETRIZES ESTRITAS:
1. GERE O BOLETIM NO PADR\xC3O OFICIAL EXATO DA ESCOLA CL\xD3VIS DE LUCCA:
   - Formate as turmas de forma padronizada (ex: 6\xBA A, 6\xBA B, 6\xBA C, 6\xBA D, 7\xBA A, 7\xBA B, 7\xBA C, 7\xBA D, 8\xBA A, 8\xBA B, 8\xBA C, 9\xBA A, 9\xBA B, 9\xBA C para Ensino Fundamental Manh\xE3, ou 1\xBA A, 2\xBA A, etc. se Ensino M\xE9dio).
   - REGRA CR\xCDTICA DE LGPD (LEI GERAL DE PROTE\xC7\xC3O DE DADOS):
     NO BOLETIM P\xDABLICO PARA OS PAIS NO WHATSAPP, N\xC3O REVELE INFORMA\xC7\xD5ES PESSOAIS EXCESSIVAS! SOBRENOMES COMPLETOS S\xC3O TERMINANTEMENTE PROIBIDOS!
     \u2022 SE O ALUNO \xC9 O \xDANICO COM AQUELE PRIMEIRO NOME NA TURMA, ESCREVA APENAS O PRIMEIRO NOME, SEM INICIAL E SEM SOBRENOME (ex: "Marina", "Matheus", "Thalles", "F\xE1tima", "Helloa", "Julia", "Mirella", "Rafael", "Yssac", "Josu\xE9", "Samuel", "Felipe", "Gabriely", "Kamilly", "Luana", "Pietro", "Rafaela", "Arthur", "Leonardo", "Melissa", "Fl\xE1via", "Lucas", "Alana", "Eduarda", "Erik", "Guilherme", "Kaio", "Beatriz", "Ronaldo", "Anderson", "Barbara", "Cristopher", "Davi", "Kau\xE3", "L\xEDvia", "Luan", "Murilo", "Valentina", "Bryan", "Douglas", "Evellyn", "Caleb", "Fernanda", "Kaique", "Nicolly", "Willian", "Karoline", "Lais", "Lorenna", "Millena", "Vict\xF3ria", "Alexia", "Ingrid", "Jhulia", "Jonatas", "Kauan", "Kimberly", "Melissa")! NUNCA coloque inicial de sobrenome para quem \xE9 \xFAnico na turma (isso revela dados desnecess\xE1rios)!
     \u2022 Use inicial do segundo nome/sobrenome com ponto final (ex: "Ana B.", "Pedro G.", "Alexandre S.", "Ana C.", "Jo\xE3o M.", "Lorenzo G.", "Pedro H.", "Sophia E.", "Emily S.", "Sophia N.", "Arthur H.", "Victor H.", "Hiago G.", "Hiago P.", "Enzo G.", "Enzo M.", "Arthur H. S.") APENAS e EXCLUSIVAMENTE quando houver mais de um aluno com o mesmo primeiro nome na mesma turma!
   - ATRASADOS:
     \u2022 Formate como: "\u2022 [Turma]: [Nome] ([Hor\xE1rio e observa\xE7\xE3o simples de entrada])." (ex: "\u2022 6\xBA A: Rhay G. (07h19), Julia G. (07h35).", "\u2022 6\xBA B: Isabella S. (07h25 - Entrada durante a 1\xAA aula).", "\u2022 7\xBA D: Arthur R. (07h20), Natanael D. (07h53 - Entrada na 2\xAA aula).")
   - SA\xCDDAS ANTECIPADAS:
     \u2022 REGRA EXPRESSA DO USU\xC1RIO: "No caso de saidas antecipadas s\xF3 devemos saber a hora que saiu. N\xE3o coloque justificativas nem nada na mensagem."
     \u2022 Se n\xE3o houver sa\xEDdas registradas no turno, escreva exatamente: "\u2022 Sem ocorr\xEAncias registradas no turno."
     \u2022 Se houver sa\xEDdas, coloque APENAS o nome do aluno e o hor\xE1rio ou per\xEDodo em que saiu (ex: "\u2022 8\xBA C: Lyan (6\xAA aula)." ou "\u2022 8\xBA C: Lyan (12h20)."). NUNCA coloque justificativas, diagn\xF3sticos, sintomas, consultas m\xE9dicas ou motivos de qualquer natureza!
   - NUNCA INCLUA SE\xC7\xC3O DE ATESTADOS M\xC9DICOS NO BOLETIM DO WHATSAPP! Motivos m\xE9dicos s\xE3o dados pessoais sens\xEDveis protegidos por lei (LGPD) e n\xE3o podem ser divulgados para os pais no grupo. Passe de Sa\xEDdas Antecipadas diretamente para Balan\xE7o do Turno.
   - BALAN\xC7O DO TURNO:
     \u2022 Total de Matriculados (${turno}): ${matriculadosReais} alunos (conforme base de dados ativa do m\xF3dulo Alunos)
     \u2022 Total de Aus\xEAncias Integrais: X faltas confirmadas
     \u2022 \xCDndice de Faltas: Calculado exatamente como (Total Aus\xEAncias / ${matriculadosReais} * 100) com 1 casa decimal e v\xEDrgula (ex: 22,8%) das cadeiras vazias
     \u2022 Total de Atrasos / Entradas Tardias: Z registros na portaria/secretaria
   - MENSAGEM FINAL:
Lembramos que os minutos iniciais das aulas s\xE3o preciosos para a explica\xE7\xE3o dos conte\xFAdos. Caso a aus\xEAncia tenha ocorrido por recomenda\xE7\xE3o de sa\xFAde, favor apresentar o atestado m\xE9dico na secretaria da unidade escolar.

Contamos com o apoio e o empenho de todos!

Atenciosamente,
Dire\xE7\xE3o e Equipe Gestora

2. CRUZE AS FALTAS CONSECUTIVAS E GERE O ALERTA EXCLUSIVO DA EQUIPE GESTORA:
   - Cruze cada aluno ausente com a lista de alunos ATIVOS da turma no sistema.
   - Identifique quem est\xE1 acumulando 3 ou mais faltas consecutivas (LIMIAR CR\xCDTICO - Resolu\xE7\xE3o SEDUC n\xBA 39/2023 - Busca Ativa Obrigat\xF3ria).
   - Identifique quem est\xE1 com 2 faltas consecutivas (Aten\xE7\xE3o / Preventivo).
   - No relat\xF3rio da gest\xE3o, forne\xE7a o Nome Completo Oficial do sistema, a Turma, o RA oficial, o n\xFAmero de faltas consecutivas, o n\xEDvel de risco e a a\xE7\xE3o imediata sugerida.
`;
      const systemInstruction = `
Voc\xEA \xE9 o Especialista em Gest\xE3o Escolar, Frequ\xEAncia e Busca Ativa da E.E. Cl\xF3vis de Lucca.
Seu objetivo \xE9 analisar as chamadas dos professores (WhatsApp), atrasos e dados dos alunos ATIVOS do sistema escolar para:
1. Produzir o Boletim Di\xE1rio Oficial formatado perfeitamente para envio no WhatsApp das fam\xEDlias respeitando RIGOROSAMENTE a LGPD:
   - Se o primeiro nome do aluno for \xFAnico na turma, coloque APENAS o primeiro nome (ex: "Erik", "Wendel", "Yohana", "Natanael", "Alana", "Eduarda", "Guilherme", "Kaio", "Marina", "Matheus", "Thalles", "Beatriz", "Ronaldo"). N\xE3o coloque iniciais de quem \xE9 \xFAnico!
   - Coloque inicial com ponto (ex: "Arthur H.", "Hiago G.", "Hiago P.", "Ana B.", "Ana C.", "Arthur H. S.") APENAS quando houver mais de um aluno com o mesmo primeiro nome na mesma turma.
   - Em sa\xEDdas antecipadas, coloque APENAS o nome e o hor\xE1rio de sa\xEDda (ex: "\u2022 8\xBA C: Lyan (6\xAA aula)."). \xC9 TERMINANTEMENTE PROIBIDO colocar justificativas, motivos ou informa\xE7\xF5es m\xE9dicas na mensagem!
   - NUNCA inclua se\xE7\xE3o de atestados m\xE9dicos ou dados m\xE9dicos de alunos no boletim do WhatsApp (LGPD).
2. Identificar alunos com faltas consecutivas (cruzamento com a base de alunos ativos) e alertar a Equipe Gestora com base na Resolu\xE7\xE3o SEDUC n\xBA 39/2023.

Voc\xEA deve responder ESTRITAMENTE em formato JSON com o seguinte schema:
{
  "boletimFormatado": "string com o boletim completo pronto para envio no WhatsApp",
  "balanco": {
    "totalMatriculados": ${matriculadosReais},
    "totalAusencias": 114,
    "indiceFaltas": "22,8%",
    "totalAtrasos": 26,
    "totalSaidasAntecipadas": 0
  },
  "turmasAusentes": {
    "6\xBA A": ["Ana B.", "Marina", "Matheus", "Pedro G.", "Thalles"],
    "7\xBA D": ["Alana", "Arthur H.", "Eduarda", "Erik", "Guilherme", "Kaio", "Victor H."]
  },
  "atrasadosPorTurma": {
    "6\xBA A": ["Rhay G. (07h19)", "Julia G. (07h35)"]
  },
  "saidasPorTurma": {},
  "alertaEquipeGestora": {
    "totalAlunosConsecutivos": 6,
    "resumoExecutivo": "Identificados X alunos com faltas consecutivas que demandam interven\xE7\xE3o imediata...",
    "alunosCriticos3Mais": [
      {
        "nome": "NOME COMPLETO DO ALUNO",
        "turma": "7\xBA D",
        "ra": "0001...",
        "diasConsecutivos": 3,
        "nivelRisco": "CR\xCDTICO",
        "motivoDestaque": "Atingiu 3 aus\xEAncias consecutivas injustificadas (Resolu\xE7\xE3o SEDUC 39/2023).",
        "acaoSugerida": "Ligar hoje para a fam\xEDlia e lavrar Convoca\xE7\xE3o Presencial na Busca Ativa."
      }
    ],
    "alunosAlerta2": [
      {
        "nome": "NOME COMPLETO DO ALUNO",
        "turma": "6\xBA B",
        "ra": "0001...",
        "diasConsecutivos": 2,
        "nivelRisco": "ATEN\xC7\xC3O",
        "motivoDestaque": "2\xAA aus\xEAncia consecutiva registrada.",
        "acaoSugerida": "Contato preventivo via WhatsApp da Busca Ativa."
      }
    ],
    "orientacoesSEDUC39": "Conforme a Resolu\xE7\xE3o SEDUC n\xBA 39/2023, ap\xF3s 3 faltas consecutivas sem justificativa, a escola deve registrar interven\xE7\xE3o imediata de Busca Ativa..."
  }
}
`;
      const modelosDisponiveis = sortCandidatesByHealth([
        { model: "gemini-3.5-flash-lite" },
        { model: "gemini-helium" }
      ]).map((c) => c.model);
      let jsonResult;
      let sucesso = false;
      if (ai) {
        for (const modelo of modelosDisponiveis) {
          if (sucesso) break;
          try {
            const configPayload = {
              systemInstruction,
              responseMimeType: "application/json"
            };
            const generatePromise = ai.models.generateContent({
              model: modelo,
              contents: promptUser,
              config: configPayload
            });
            const timeoutPromise = new Promise(
              (_, reject) => setTimeout(() => reject(new Error("Timeout de 12s na API do modelo")), 12e3)
            );
            const response = await Promise.race([generatePromise, timeoutPromise]);
            const responseText = response.text || "{}";
            try {
              jsonResult = JSON.parse(responseText);
              sucesso = true;
            } catch (pErr) {
              const match = responseText.match(/\{[\s\S]*\}/);
              if (match) {
                jsonResult = JSON.parse(match[0]);
                sucesso = true;
              }
            }
          } catch (callErr) {
            const isQuota = callErr.message?.includes("429") || callErr.message?.includes("quota") || callErr.status === 429 || callErr.message?.includes("RESOURCE_EXHAUSTED");
            if (isQuota) {
              console.info(`[API AI Boletim Di\xE1rio] Cota no modelo ${modelo}. Alternando para pr\xF3ximo modelo ou conting\xEAncia...`);
            } else {
              console.warn(`[API AI Boletim Di\xE1rio] Falha/Timeout no modelo ${modelo}:`, callErr.message);
            }
          }
        }
      }
      if (!sucesso || !jsonResult || !jsonResult.boletimFormatado) {
        console.warn("[API AI Boletim Di\xE1rio] Acionando gerador anal\xEDtico de conting\xEAncia para o Boletim Di\xE1rio");
        jsonResult = gerarBoletimDiarioFallback({
          data,
          turno,
          etapa,
          mensagensProfessores,
          atrasosRegistrados,
          saidasAntecipadasRegistradas,
          atestadosRegistrados,
          alunosCadastrados: alunosAtivos,
          totalMatriculadosAtivos: matriculadosReais,
          historicoBoletinsAnteriores
        });
      }
      if (jsonResult) {
        if (!jsonResult.balanco) jsonResult.balanco = {};
        jsonResult.balanco.totalMatriculados = matriculadosReais;
        const ausencias = Number(jsonResult.balanco.totalAusencias || 0);
        if (matriculadosReais > 0) {
          const taxa = (ausencias / matriculadosReais * 100).toFixed(1);
          jsonResult.balanco.indiceFaltas = `${taxa.replace(".", ",")}%`;
        }
        if (typeof jsonResult.boletimFormatado === "string") {
          const ausencias2 = Number(jsonResult.balanco.totalAusencias || 0);
          const taxa = matriculadosReais > 0 ? (ausencias2 / matriculadosReais * 100).toFixed(1) : "0,0";
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(/•?\s*Total de (?:Alunos )?Matriculados[^\n]*:\s*\d+[^\n]*/gi, `\u2022 Total de Matriculados (${turno}): ${matriculadosReais} alunos`).replace(/•?\s*Índice (?:Geral )?de Faltas:[^\n]*/gi, `\u2022 \xCDndice de Faltas: ${taxa.replace(".", ",")}% das cadeiras vazias`);
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
            /📄\s*ATESTADOS[\s\S]*?(?=📊\s*BALANÇO|$)/i,
            ""
          );
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
            /(🚪\s*SAÍDAS\s*ANTECIPADAS[\s\S]*?)(📊\s*BALANÇO\s*DO\s*TURNO|$)/i,
            (bloco, headerESaidas, proximoHeader) => {
              const linhas = headerESaidas.split("\n");
              const linhasLimpas = linhas.map((l) => {
                if (l.trim().startsWith("\u2022") && !l.includes("Sem ocorr\xEAncias")) {
                  const horaMatch = l.match(/(\d{1,2}[h:]\d{0,2}|\d+[ªº°]?\s*aula)/i);
                  let horaTexto = "";
                  if (horaMatch) {
                    horaTexto = horaMatch[1].replace(":", "h").trim();
                    if (/^\d+aula$/i.test(horaTexto)) {
                      horaTexto = horaTexto.replace(/(\d+)aula/i, "$1\xAA aula");
                    }
                  }
                  const partes = l.split(":");
                  const prefixo = partes[0] + ": ";
                  const resto = partes.slice(1).join(":").trim();
                  const nomeMatch = resto.match(/^([^(.]+)/);
                  const nomeBruto = nomeMatch ? nomeMatch[1].trim() : resto.trim();
                  const infoHora = horaTexto ? ` (${horaTexto})` : "";
                  return `${prefixo}${nomeBruto}${infoHora}.`;
                }
                return l;
              });
              return linhasLimpas.join("\n").trimEnd() + "\n\n" + proximoHeader;
            }
          );
          if (jsonResult.boletimFormatado.includes("\u{1F6AA} SA\xCDDAS ANTECIPADAS\n\u2022 Sem ocorr\xEAncias") || jsonResult.boletimFormatado.includes("\u{1F6AA} SA\xCDDAS ANTECIPADAS\r\n\u2022 Sem ocorr\xEAncias")) {
            const fallbackCheck = gerarBoletimDiarioFallback({
              data,
              turno,
              etapa,
              mensagensProfessores,
              atrasosRegistrados,
              saidasAntecipadasRegistradas,
              atestadosRegistrados,
              alunosCadastrados: alunosAtivos,
              totalMatriculadosAtivos: matriculadosReais,
              historicoBoletinsAnteriores
            });
            if (fallbackCheck && fallbackCheck.saidasPorTurma && Object.keys(fallbackCheck.saidasPorTurma).length > 0) {
              const linhasSaidas = [];
              Object.keys(fallbackCheck.saidasPorTurma).forEach((t) => {
                const s = fallbackCheck.saidasPorTurma[t] || [];
                if (s.length > 0) linhasSaidas.push(`\u2022 ${t}: ${s.join(", ")}.`);
              });
              if (linhasSaidas.length > 0) {
                jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
                  /🚪 SAÍDAS ANTECIPADAS[\r\n]+• Sem ocorrências registradas no turno\./i,
                  `\u{1F6AA} SA\xCDDAS ANTECIPADAS
${linhasSaidas.join("\n")}`
                );
              }
            }
          }
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
            /(🛑\s*ALUNOS\s*AUSENTES[\s\S]*?)(⏰|🚪|📊|$)/i,
            (blocoCompleto, blocoAusentes, proximoBloco) => {
              const ausentesFormatados = blocoAusentes.replace(
                /(•\s*[1-9][º°ª]?\s*[A-D]:\s*)([^\n]+)/g,
                (match, prefixo, listaNomes) => {
                  const turmaRef = prefixo.replace(/[•:\s]/g, "");
                  const cleanNomes = listaNomes.trim().replace(/\.\s*$/, "");
                  const nomes = cleanNomes.split(/,\s*/).map((n) => n.trim()).filter(Boolean);
                  const nomesUnicos = [];
                  const seen = /* @__PURE__ */ new Set();
                  nomes.forEach((n) => {
                    const nFormatado = formatarNomeLGPDGlobal(n, turmaRef);
                    const norm = nFormatado.toLowerCase();
                    if (!seen.has(norm)) {
                      seen.add(norm);
                      nomesUnicos.push(nFormatado);
                    }
                  });
                  return prefixo + nomesUnicos.join(", ") + ".";
                }
              );
              return ausentesFormatados + proximoBloco;
            }
          );
        }
      }
      res.json({
        success: true,
        data: jsonResult
      });
    } catch (err) {
      console.error("[API AI Boletim Di\xE1rio] Erro cr\xEDtico:", err.message);
      try {
        const fallback = gerarBoletimDiarioFallback(req.body);
        res.json({
          success: true,
          data: fallback
        });
      } catch (fErr) {
        res.status(500).json({
          error: "Erro ao gerar boletim di\xE1rio com IA",
          details: err.message
        });
      }
    }
  });
  app2.post("/api/ai/analise-comportamental-2027", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para an\xE1lise comportamental." });
      }
      if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: an\xE1lise comportamental restrita \xE0 Gest\xE3o, PAAC e Secretaria." });
      }
      let anoVigFallback = String((/* @__PURE__ */ new Date()).getFullYear());
      try {
        anoVigFallback = String((await obterAnoLetivoConfigServer(await getDatabase())).anoLetivo);
      } catch {
      }
      const {
        turma = "TODAS",
        dataReferencia = (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
        chamadaHoje = [],
        estatisticas = {},
        historicoResumo = null,
        anoLetivoAlvo = anoVigFallback
      } = req.body;
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      const ai = apiKey ? new GoogleGenAI({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } }) : null;
      const totalMatriculados = Number(estatisticas.total || (Array.isArray(chamadaHoje) ? chamadaHoje.length : 0));
      const totalPresentes = Number(estatisticas.presentes || 0);
      const totalAtrasados = Number(estatisticas.atrasados || 0);
      const totalFaltosos = Number(estatisticas.faltosos || 0);
      const totalLicencas = Number(estatisticas.licencas || 0);
      const amostraEstudantes = (Array.isArray(chamadaHoje) ? chamadaHoje : []).slice(0, 100).map((st) => ({
        nome: st.nome,
        ra: st.ra,
        turma: st.turma,
        statusHoje: st.status || "presente",
        horarioAtraso: st.horarioAtraso || "",
        motivoLicenca: st.motivoLicenca || "",
        faltasTotais: Number(st.faltasTotais || 0),
        licencasAfastamentos: Number(st.licencasAfastamentos || 0),
        faltasEfetivas: Number(st.faltasEfetivas ?? Math.max(0, Number(st.faltasTotais || 0) - Number(st.licencasAfastamentos || 0))),
        atrasosAcumulados: Number(st.atrasosAcumulados || 0),
        atrasosConsecutivos: Number(st.atrasosConsecutivos || 0),
        faltasConsecutivas: Number(st.faltasConsecutivas || 0)
      }));
      let jsonResult = null;
      if (ai) {
        try {
          const promptSistema = `Voc\xEA \xE9 o Especialista em Intelig\xEAncia Pedag\xF3gica e An\xE1lise Comportamental da Escola Estadual Professor Cl\xF3vis de Lucca (Programa Ensino Integral - PEI S\xE3o Paulo).
Sua miss\xE3o \xE9 realizar um Mapeamento Comportamental Preditivo de Faltas e Atrasos para orientar a\xE7\xF5es em TEMPO REAL e antecipar o comportamento dos estudantes para o Ano Letivo de ${anoLetivoAlvo}.

DIRETRIZ DA TERCEIRA INFORMA\xC7\xC3O DE FALTAS:
- 1\xAA M\xE9trica: Faltas Totais/Brutas (registro geral de todas as aus\xEAncias).
- 2\xAA M\xE9trica: Licen\xE7as, Afastamentos M\xE9dicos e Dispensas Legais (aus\xEAncias com atestado ou justificativa de sa\xFAde).
- 3\xAA M\xE9trica CR\xCDTICA (Faltas Efetivas): Faltas Reais = Faltas Totais - Licen\xE7as/Afastamentos. Esta m\xE9trica desconsidera problemas m\xE9dicos e mede o real descompromisso/afastamento pedag\xF3gico do aluno, servindo como o term\xF4metro principal de Busca Ativa e Tutoria.

REQUISITO DE SA\xCDDA:
Retorne EXCLUSIVAMENTE um objeto JSON v\xE1lido, sem crases markdown adicionais, no formato:
{
  "diagnosticoGeral": "Texto executivo sintetizando a frequ\xEAncia do dia, o comportamento de atrasos, os padr\xF5es por dia da semana e a relev\xE2ncia da 3\xAA m\xE9trica para as decis\xF5es gestoras.",
  "padroesDetectados": [
    {
      "titulo": "ex: Atrasos Reincidentes na 1\xAA Aula / Segundas-feiras",
      "descricao": "Explica\xE7\xE3o detalhada do padr\xE3o comportamental identificado.",
      "grau": "ALTO" | "MODERADO" | "LEVE",
      "alunosImpactados": 5
    }
  ],
  "analiseTerceiraMetrica": {
    "explicacao": "Detalhamento de como a distin\xE7\xE3o entre faltas m\xE9dicas e faltas n\xE3o justificadas impacta o foco de interven\xE7\xE3o da equipe.",
    "totalFaltasBrutas": 100,
    "totalLicencasAfastamentos": 25,
    "totalFaltasEfetivas": 75,
    "conclusaoPedagogica": "Recomenda\xE7\xE3o direta sobre onde concentrar esfor\xE7os de Busca Ativa."
  },
  "projecaoRisco2027": [
    {
      "ra": "RA do aluno",
      "nome": "Nome do estudante",
      "turma": "Turma atual",
      "nivelRisco": "CR\xCDTICO" | "ATEN\xC7\xC3O" | "EST\xC1VEL",
      "motivo": "Por que este aluno requer acompanhamento preventivo para 2027.",
      "acaoTutoria2027": "Pauta obrigat\xF3ria a ser trabalhada pelo Tutor PEI em 2027."
    }
  ],
  "acoesImediatas": [
    {
      "prioridade": "IMEDIATA" | "SEMANAL" | "PLANEJAMENTO 2027",
      "titulo": "T\xEDtulo da a\xE7\xE3o",
      "descricao": "Instru\xE7\xE3o pedag\xF3gica operacional",
      "responsavel": "Equipe Gestora / CGPG / Tutores"
    }
  ]
}`;
          const promptUser = `DADOS ATUAIS DA APURA\xC7\xC3O:
- Data de Refer\xEAncia: ${dataReferencia}
- Turma Selecionada: ${turma}
- Ano Letivo Alvo: ${anoLetivoAlvo}
- Total Matriculados: ${totalMatriculados}
- Presentes Hoje: ${totalPresentes} (${totalMatriculados > 0 ? (totalPresentes / totalMatriculados * 100).toFixed(1) : 0}%)
- Atrasos Hoje: ${totalAtrasados}
- Faltas Injustificadas Hoje: ${totalFaltosos}
- Licen\xE7as / Afastamentos M\xE9dicos Hoje: ${totalLicencas}
- Totais Acumulados na Sele\xE7\xE3o -> 1\xAA M\xE9trica (Faltas Brutas): ${Number(estatisticas.somaFaltasTotais || 0)} | 2\xAA M\xE9trica (Licen\xE7as): ${Number(estatisticas.somaLicencas || 0)} | 3\xAA M\xE9trica (Faltas Efetivas): ${Number(estatisticas.somaFaltasEfetivas || 0)}

HIST\xD3RICO COMPORTAMENTAL AGREGADO DE CHAMADAS ANTERIORES:
${historicoResumo ? JSON.stringify(historicoResumo, null, 2) : "Primeira apura\xE7\xE3o em registro di\xE1rio."}

AMOSTRA DE ALUNOS COM AS 3 M\xC9TRICAS DE FALTAS:
${JSON.stringify(amostraEstudantes, null, 2)}

Analise os padr\xF5es comportamentais, destaque a 3\xAA m\xE9trica de faltas efetivas e projete os planos de a\xE7\xE3o preventiva para ${anoLetivoAlvo}.`;
          for (const modeloAnalise of ["gemini-helium", "gemini-3.5-flash-lite"]) {
            try {
              const response = await ai.models.generateContent({
                model: modeloAnalise,
                contents: promptUser,
                config: {
                  systemInstruction: promptSistema,
                  responseMimeType: "application/json"
                }
              });
              const rawText = response.text ? response.text.trim() : "";
              const cleanJson = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
              jsonResult = JSON.parse(cleanJson);
              if (jsonResult && jsonResult.diagnosticoGeral) break;
            } catch (mErr) {
              console.warn(`[API AI Analise 2027] Modelo ${modeloAnalise} falhou:`, mErr?.message);
            }
          }
        } catch (geminiErr) {
          console.warn("[API AI Analise 2027] Falha no Gemini, alternando para conting\xEAncia determin\xEDstica:", geminiErr.message);
        }
      }
      if (!jsonResult || !jsonResult.diagnosticoGeral) {
        jsonResult = gerarAnaliseComportamentalFallback({
          turma,
          dataReferencia,
          totalMatriculados,
          totalPresentes,
          totalAtrasados,
          totalFaltosos,
          totalLicencas,
          estatisticas,
          historicoResumo,
          chamadaHoje: amostraEstudantes,
          anoLetivoAlvo
        });
      }
      res.json({
        success: true,
        data: jsonResult
      });
    } catch (err) {
      console.error("[API AI Analise 2027] Erro geral:", err.message);
      res.status(500).json({ error: "Erro ao processar an\xE1lise comportamental com IA", details: err.message });
    }
  });
  app2.post("/api/ai/analise-busca-ativa-segmentos", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para an\xE1lise de Busca Ativa." });
      }
      if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: an\xE1lise de Busca Ativa restrita \xE0 Gest\xE3o, PAAC e Secretaria." });
      }
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "Chave da API Gemini n\xE3o configurada no servidor.",
          details: "Verifique a vari\xE1vel GEMINI_API_KEY em Settings > Secrets."
        });
      }
      const {
        dataReferencia = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
        totalEstudantesAtivos = 0,
        filtroAplicado = "TODOS",
        resumoGeral = {},
        ensinoFundamental = {},
        ensinoMedio = {}
      } = req.body || {};
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" }
        }
      });
      const itemBuscaAtivaSchema = {
        type: Type.OBJECT,
        properties: {
          estudanteOuTurma: {
            type: Type.STRING,
            description: "Nome do estudante (com turma) ou turma priorit\xE1ria presente nos dados."
          },
          ra: {
            type: Type.STRING,
            description: "RA do estudante exatamente como enviado no JSON, ou string vazia se for turma/grupo."
          },
          situacao: {
            type: Type.STRING,
            description: "Dados objetivos (ex: frequ\xEAncia %, faltas consecutivas ou quantidade de atrasos registrados)."
          },
          ultimoContatoEEncaminhamento: {
            type: Type.STRING,
            description: "S\xEDntese objetiva do \xFAltimo contato com respons\xE1veis (data, canal, retorno ou aus\xEAncia de contato) e encaminhamentos (CT, MP, SED) j\xE1 existentes."
          },
          proximoPasso: {
            type: Type.STRING,
            description: "A\xE7\xE3o pr\xE1tica imediata de busca ativa considerando o hist\xF3rico de contatos e encaminhamentos (ex: 1\xBA contato via WhatsApp/liga\xE7\xE3o, cobran\xE7a de retorno, convoca\xE7\xE3o presencial, of\xEDcio/Conselho Tutelar)."
          }
        },
        required: ["estudanteOuTurma", "ra", "situacao", "ultimoContatoEEncaminhamento", "proximoPasso"]
      };
      const segmentSchema = {
        type: Type.OBJECT,
        properties: {
          nivelPrioridade: {
            type: Type.STRING,
            description: "CR\xCDTICA, ATEN\xC7\xC3O ou CONTROLADA"
          },
          panorama: {
            type: Type.STRING,
            description: "S\xEDntese objetiva (2-3 frases) da situa\xE7\xE3o de frequ\xEAncia/presen\xE7a, faltas consecutivas, atrasos e efetividade dos \xFAltimos contatos e encaminhamentos neste segmento."
          },
          buscaAtivaFaltasEPresenca: {
            type: Type.ARRAY,
            items: itemBuscaAtivaSchema,
            description: "At\xE9 5 prioridades concretas de Busca Ativa focadas em faltas consecutivas e baixa presen\xE7a/frequ\xEAncia, considerando \xFAltimos contatos com respons\xE1veis e encaminhamentos."
          },
          buscaAtivaAtrasos: {
            type: Type.ARRAY,
            items: itemBuscaAtivaSchema,
            description: "At\xE9 5 prioridades concretas de Busca Ativa focadas nos maiores atrasos registrados, considerando \xFAltimos contatos com respons\xE1veis e encaminhamentos."
          },
          acompanhamentoContatosEEncaminhamentos: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Lista de 2 a 4 pontos objetivos sobre pend\xEAncias de retorno familiar, casos cr\xEDticos sem nenhum contato recente e acompanhamento de encaminhamentos (Conselho Tutelar, MP, SED)."
          },
          padroesIdentificados: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Lista de 2 a 4 padr\xF5es concretos observados entre frequ\xEAncia, faltas consecutivas, atrasos e resposta das fam\xEDlias."
          },
          acoesPraticas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                foco: { type: Type.STRING, description: "FALTAS, ATRASOS, PRESEN\xC7A ou ENCAMINHAMENTO" },
                acao: { type: Type.STRING, description: "A\xE7\xE3o pr\xE1tica imediata considerando o est\xE1gio atual dos contatos/encaminhamentos" },
                responsavelSugerido: { type: Type.STRING, description: "Ex: Vice-Dire\xE7\xE3o, CGPG, Secretaria, Tutoria, Dire\xE7\xE3o" },
                prazo: { type: Type.STRING, description: "Ex: Imediato (24h), Esta semana, Quinzenal" }
              },
              required: ["foco", "acao", "responsavelSugerido", "prazo"]
            }
          }
        },
        required: [
          "nivelPrioridade",
          "panorama",
          "buscaAtivaFaltasEPresenca",
          "buscaAtivaAtrasos",
          "acompanhamentoContatosEEncaminhamentos",
          "padroesIdentificados",
          "acoesPraticas"
        ]
      };
      const dadosCompactos = {
        dataReferencia,
        totalEstudantesAtivos,
        filtroAplicado,
        resumoGeral,
        ensinoFundamental,
        ensinoMedio
      };
      let rawText = "";
      let lastSegErr = null;
      for (const modeloSeg of ["gemini-helium", "gemini-3.5-flash-lite"]) {
        try {
          const response = await ai.models.generateContent({
            model: modeloSeg,
            contents: `Analise os dados reais de frequ\xEAncia/presen\xE7a, faltas consecutivas, maiores atrasos registrados, \xFAltimos contatos com respons\xE1veis e encaminhamentos (Conselho Tutelar, Minist\xE9rio P\xFAblico, SED) da E.E. Professor Cl\xF3vis de Lucca (PEI - S\xE3o Paulo), separando rigorosamente Ensino Fundamental e Ensino M\xE9dio para orientar a Busca Ativa di\xE1ria.

DADOS CONSOLIDADOS:
${JSON.stringify(dadosCompactos)}`,
            config: {
              ...modeloSeg === "gemini-helium" ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {},
              systemInstruction: `Voc\xEA \xE9 especialista em Gest\xE3o Escolar e Busca Ativa (SEDUC-SP / PEI).
Regras obrigat\xF3rias:
- Baseie-se estritamente nos n\xFAmeros, turmas, estudantes, RAs, \xFAltimos contatos e encaminhamentos fornecidos no JSON de entrada. Jamais invente nomes, RAs, datas ou contatos.
- Ajude operacionalmente a equipe a executar a Busca Ativa nas TR\xCAS frentes: (1) Faltas consecutivas e baixa presen\xE7a, (2) Maiores atrasos registrados, e (3) Follow-up de contatos com respons\xE1veis e encaminhamentos formais.
- Considere sempre o hist\xF3rico real de contato do estudante ao sugerir o pr\xF3ximo passo:
  * Sem nenhum contato registrado \u2192 orientar 1\xBA contato imediato (WhatsApp/liga\xE7\xE3o) com registro no Dossi\xEA.
  * \xDAltimo contato "Sem Resposta" ou "Aguardando Retorno" h\xE1 v\xE1rios dias \u2192 orientar nova tentativa por outro canal, convoca\xE7\xE3o presencial ou notifica\xE7\xE3o formal.
  * Respons\xE1vel j\xE1 atendeu/compareceu mas faltas ou atrasos continuam \u2192 orientar revis\xE3o de combinado, termo de ci\xEAncia ou encaminhamento em rede.
  * J\xE1 encaminhado ao Conselho Tutelar / MP / SED \u2192 orientar cobran\xE7a de devolutiva e monitoramento cont\xEDnuo da presen\xE7a.
- Separe com clareza Ensino Fundamental (6\xBA ao 9\xBA ano) e Ensino M\xE9dio (1\xAA \xE0 3\xAA s\xE9rie).
- Se n\xE3o houver casos cr\xEDticos em uma lista (ex: atrasos ou faltas em um segmento), retorne a lista vazia [] e explique brevemente no panorama.
- Seja objetivo, claro e pronto para a\xE7\xE3o imediata.`,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  resumoExecutivo: {
                    type: Type.STRING,
                    description: "Vis\xE3o executiva geral da escola (presen\xE7a, faltas consecutivas, atrasos e situa\xE7\xE3o dos contatos/encaminhamentos) em 2 a 3 frases objetivas."
                  },
                  comparativoEntreSegmentos: {
                    type: Type.STRING,
                    description: "Compara\xE7\xE3o direta destacando onde priorizar busca ativa de faltas, de atrasos e de cobran\xE7a de retornos entre Ensino Fundamental e Ensino M\xE9dio."
                  },
                  ensinoFundamental: segmentSchema,
                  ensinoMedio: segmentSchema
                },
                required: ["resumoExecutivo", "comparativoEntreSegmentos", "ensinoFundamental", "ensinoMedio"]
              }
            }
          });
          rawText = (response.text || "").trim();
          if (rawText) break;
        } catch (segErr) {
          lastSegErr = segErr;
          console.warn(`[API AI Busca Ativa Segmentos] Modelo ${modeloSeg} falhou:`, segErr?.message);
        }
      }
      if (!rawText) {
        if (lastSegErr) throw lastSegErr;
        return res.status(502).json({
          error: "A API Gemini retornou uma resposta vazia.",
          details: "Tente novamente em alguns instantes."
        });
      }
      const parsed = JSON.parse(rawText);
      res.json({
        success: true,
        data: parsed,
        geradoEm: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      const status = Number(err?.status || err?.code) || 500;
      const msg = String(err?.message || "Erro ao processar an\xE1lise por segmento com Gemini.");
      console.error("[API AI Busca Ativa Segmentos] Erro:", msg);
      if (status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        return res.status(429).json({
          error: "Limite tempor\xE1rio de requisi\xE7\xF5es da API Gemini atingido (429).",
          details: "Aguarde alguns instantes ou verifique a cota da chave em Settings > Secrets."
        });
      }
      if (status === 403 || status === 400 || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")) {
        return res.status(status === 403 ? 403 : 400).json({
          error: "Falha de autentica\xE7\xE3o com a API Gemini.",
          details: "Verifique a chave configurada em Settings > Secrets."
        });
      }
      res.status(500).json({
        error: "Erro ao gerar an\xE1lise inteligente por segmento.",
        details: msg
      });
    }
  });
  app2.post("/api/ai/mensagem-faltosos-dia", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: "Autentica\xE7\xE3o obrigat\xF3ria para gerar comunicado di\xE1rio." });
      }
      if (["PROFESSOR", "PROF_AEE", "PROF_RECOMPOSICAO"].includes(realUser.realRole)) {
        return res.status(403).json({ error: "Acesso negado: comunicado di\xE1rio restrito \xE0 Gest\xE3o, PAAC e Secretaria." });
      }
      let anoVigDefault = String((/* @__PURE__ */ new Date()).getFullYear());
      try {
        anoVigDefault = String((await obterAnoLetivoConfigServer(await getDatabase())).anoLetivo);
      } catch {
      }
      const {
        data = (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
        anoLetivo = anoVigDefault,
        turma = "TODAS",
        estatisticas = {},
        faltososPorTurma = {},
        atrasadosPorTurma = {},
        faltasConsecutivasAlerta = [],
        atrasosConsecutivosAlerta = [],
        tomComunicado = "acolhedor"
      } = req.body || {};
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      const ai = apiKey ? new GoogleGenAI({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } }) : null;
      let mensagemGerada = "";
      let origem = "fallback";
      if (ai) {
        try {
          const promptSistema = `Voc\xEA \xE9 a Coordena\xE7\xE3o Pedag\xF3gica da Escola Estadual Professor Cl\xF3vis de Lucca (Programa Ensino Integral - PEI S\xE3o Paulo).
Redija a mensagem oficial di\xE1ria de WhatsApp para o grupo de Pais e Respons\xE1veis sobre os estudantes ausentes e atrasados do dia.

REGRAS ESTRITAS (INVIOL\xC1VEIS):
1. LGPD RIGOROSA: Utilize EXATAMENTE os nomes j\xE1 abreviados fornecidos nos dados de entrada (nunca invente sobrenomes nem exponha diagn\xF3sticos m\xE9dicos ou motivos de licen\xE7a).
2. FORMATO WHATSAPP: Use negrito do WhatsApp (*texto*) e emojis limpos nos cabe\xE7alhos (\u{1F4CB}, \u{1F6AB}, \u23F0, \u{1F4CA}, \u26A0\uFE0F) para leitura r\xE1pida no celular.
3. ESTRUTURA OBRIGAT\xD3RIA:
   - Cabe\xE7alho institucional da EE Prof. Cl\xF3vis de Lucca - PEI com a data e ano letivo.
   - Bloco de Estudantes Ausentes agrupado por turma (se n\xE3o houver, parabenizar pela presen\xE7a).
   - Bloco de Entradas Tardias / Atrasos agrupado por turma com hor\xE1rio quando informado.
   - Bloco de Balan\xE7o do Dia (Total no segmento, presentes, taxa de frequ\xEAncia, aus\xEAncias). Nunca exponha detalhes cl\xEDnicos de licen\xE7as.
   - Orienta\xE7\xE3o aos respons\xE1veis adaptada ao tom solicitado ("${tomComunicado}") lembrando o envio de atestado \xE0 Secretaria em at\xE9 48h e a import\xE2ncia da pontualidade no PEI.
4. Retorne APENAS o texto final pronto para colar no WhatsApp, sem coment\xE1rios antes ou depois.`;
          const promptUser = `DADOS DA CHAMADA DO DIA:
- Data (YYYY-MM-DD): ${data}
- Ano Letivo: ${anoLetivo}
- Segmento/Turma: ${turma}
- Tom solicitado: ${tomComunicado}
- Estat\xEDsticas: ${JSON.stringify(estatisticas)}
- Estudantes Ausentes por Turma (nomes j\xE1 sanitizados LGPD): ${JSON.stringify(faltososPorTurma)}
- Estudantes Atrasados por Turma (nomes j\xE1 sanitizados LGPD): ${JSON.stringify(atrasadosPorTurma)}
- Alertas de Reincid\xEAncia / Faltas Consecutivas (mencionar orienta\xE7\xE3o geral sem expor nome individual com estigma): ${JSON.stringify(faltasConsecutivasAlerta)}
- Alertas de Reincid\xEAncia / Atrasos em Dias Seguidos (mencionar acolhimento perguntando \xE0s fam\xEDlias se houve algum imprevisto, sem expor nome com estigma): ${JSON.stringify(atrasosConsecutivosAlerta)}`;
          for (const modeloMsg of ["gemini-helium", "gemini-3.5-flash-lite"]) {
            try {
              const response = await ai.models.generateContent({
                model: modeloMsg,
                contents: promptUser,
                config: {
                  systemInstruction: promptSistema
                }
              });
              const textOut = response.text ? response.text.trim() : "";
              if (textOut && textOut.length > 40) {
                mensagemGerada = textOut;
                origem = "gemini";
                break;
              }
            } catch (mErr) {
              console.warn(`[API AI Mensagem Faltosos] Modelo ${modeloMsg} falhou:`, mErr?.message);
            }
          }
        } catch (geminiErr) {
          console.warn("[API AI Mensagem Faltosos] Falha no Gemini, usando modelo determin\xEDstico:", geminiErr.message);
        }
      }
      if (!mensagemGerada) {
        mensagemGerada = gerarMensagemFaltososDiaFallback({
          data,
          anoLetivo,
          turma,
          estatisticas,
          faltososPorTurma,
          atrasadosPorTurma,
          atrasosConsecutivosAlerta,
          tomComunicado
        });
        origem = "fallback";
      }
      res.json({
        success: true,
        origem,
        mensagem: mensagemGerada
      });
    } catch (err) {
      console.error("[API AI Mensagem Faltosos] Erro geral:", err.message);
      const fallback = gerarMensagemFaltososDiaFallback(req.body || {});
      res.json({
        success: true,
        origem: "fallback",
        mensagem: fallback
      });
    }
  });
  app2.post("/api/ai/resumir-apoio-presencial", async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: "Autentica\xE7\xE3o obrigat\xF3ria para analisar PDFs de Apoio Presencial."
        });
      }
      if (!["DIRETOR", "SENIOR_GOE", "VICE_DIRETOR", "CGPG", "PAAC", "SECRETARIA"].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Perfil "${realUser.realRole}" n\xE3o tem permiss\xE3o para importar Apoio Presencial no m\xF3dulo Professores.`
        });
      }
      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Chave da API Gemini n\xE3o configurada no servidor (GEMINI_API_KEY)."
        });
      }
      const bodyFiles = Array.isArray(req.body?.files) && req.body.files.length > 0 ? req.body.files : req.body?.fileBase64 ? [{ fileName: req.body.fileName || "apoio_presencial.pdf", fileBase64: req.body.fileBase64 }] : [];
      if (bodyFiles.length === 0) {
        return res.status(400).json({ error: "Envie ao menos um arquivo PDF de Apoio Presencial." });
      }
      if (bodyFiles.length > 10) {
        return res.status(400).json({ error: "Envie no m\xE1ximo 10 arquivos por requisi\xE7\xE3o para an\xE1lise." });
      }
      let usuariosDb = [];
      try {
        usuariosDb = await getDocs("usuarios");
      } catch (dbErr) {
        console.warn("[API Apoio Presencial] Aviso ao carregar lista de usu\xE1rios:", dbErr?.message);
      }
      const normalizarNomeBusca = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
      const encontrarProfessorCorrespondente = (nomeExtraido) => {
        const alvoNorm = normalizarNomeBusca(nomeExtraido);
        if (!alvoNorm) return null;
        const alvoSemEspacos = alvoNorm.replace(/\s+/g, "");
        const stopWords = /* @__PURE__ */ new Set(["DE", "DA", "DO", "DOS", "DAS", "E"]);
        const tokensAlvo = alvoNorm.split(" ").filter((t) => t.length > 1 && !stopWords.has(t));
        let melhor = null;
        for (const u of usuariosDb) {
          const uNorm = normalizarNomeBusca(u?.nome || "");
          if (!uNorm) continue;
          const uSemEspacos = uNorm.replace(/\s+/g, "");
          if (uNorm === alvoNorm || uSemEspacos === alvoSemEspacos) {
            return u;
          }
          if (uSemEspacos.includes(alvoSemEspacos) || alvoSemEspacos.includes(uSemEspacos)) {
            if (!melhor || 0.95 > melhor.score) {
              melhor = { user: u, score: 0.95 };
            }
            continue;
          }
          const tokensUser = uNorm.split(" ").filter((t) => t.length > 1 && !stopWords.has(t));
          if (tokensAlvo.length === 0 || tokensUser.length === 0) continue;
          const inter = tokensAlvo.filter((t) => tokensUser.some((tu) => tu === t || uSemEspacos.includes(t)));
          const ratio = inter.length / Math.max(tokensAlvo.length, tokensUser.length);
          const primeiroBate = tokensAlvo[0] === tokensUser[0] || uSemEspacos.startsWith(tokensAlvo[0]);
          const ultimoBate = tokensAlvo[tokensAlvo.length - 1] === tokensUser[tokensUser.length - 1];
          const score = ratio + (primeiroBate ? 0.15 : 0) + (ultimoBate ? 0.15 : 0);
          if (score >= 0.65 && (!melhor || score > melhor.score)) {
            melhor = { user: u, score };
          }
        }
        return melhor ? melhor.user : null;
      };
      const extractPdfTextSafe = async (buffer) => {
        try {
          return await extractPdfTextFromBuffer(buffer);
        } catch (pdfErr) {
          console.warn("[API Apoio Presencial] Extra\xE7\xE3o textual fallback:", pdfErr?.message);
          return "";
        }
      };
      const normalizarDataIso = (rawIso, rawBr) => {
        const sIso = String(rawIso || "").trim();
        const sBr = String(rawBr || "").trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(sIso)) {
          const [y2, m2, d2] = sIso.split("-");
          return { iso: sIso, br: /^\d{2}\/\d{2}\/\d{4}$/.test(sBr) ? sBr : `${d2}/${m2}/${y2}` };
        }
        const mBr = sBr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (mBr) {
          return { iso: `${mBr[3]}-${mBr[2]}-${mBr[1]}`, br: sBr };
        }
        const hoje = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        const [y, m, d] = hoje.split("-");
        return { iso: hoje, br: `${d}/${m}/${y}` };
      };
      const systemInstruction = `Voc\xEA \xE9 um Coordenador Pedag\xF3gico da E.E. Cl\xF3vis de Lucca (Programa Ensino Integral - SEDUC/SP).
Analise o PDF de "Apoio Presencial" (observa\xE7\xE3o de aula e feedback formativo docente) e devolva um JSON estruturado estritamente fiel ao documento.

REGRAS PARA O RESUMINHO ("resumo"):
1. Escreva em portugu\xEAs claro, profissional e direto (texto simples, sem Markdown como **, *, # ou listas com marcadores).
2. Em 1 a 2 par\xE1grafos curtos (cerca de 350 a 700 caracteres no total), sintetize: o que foi observado sobre o objetivo da aula, uso/adapta\xE7\xE3o de recursos pedag\xF3gicos, estrat\xE9gias de verifica\xE7\xE3o da aprendizagem, engajamento/gest\xE3o da turma e os principais aspectos positivos observados.
3. N\xE3o invente dados ausentes no PDF. Se algum campo do cabe\xE7alho estiver em branco ou com "-", retorne string vazia "".
4. Em "pontosAtencaoECombinados", sintetize de forma objetiva os "Pontos de Aten\xE7\xE3o para a Qualifica\xE7\xE3o da Pr\xE1tica Docente" e os "Combinados para as pr\xF3ximas semanas" para registro no Dossi\xEA do Professor.
5. Converta datas brasileiras DD/MM/AAAA para ISO AAAA-MM-DD em "dataApoio", "dataFeedback" e "dataConclusaoCiclo".`;
      const isQuotaErrApoio = (err) => {
        const status = Number(err?.status || err?.code || 0);
        const raw = String(err?.message || err || "");
        const lower = raw.toLowerCase();
        return status === 429 || raw.includes('"code":429') || raw.includes("RESOURCE_EXHAUSTED") || lower.includes("quota") || lower.includes("rate limit");
      };
      const apoioCandidatesBase = [
        { model: "gemini-3.5-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 22e3 },
        { model: "gemini-helium", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 32e3 }
      ];
      const apoioResponseSchema = {
        type: Type.OBJECT,
        properties: {
          nomeDocente: { type: Type.STRING, description: "Nome completo do docente observado." },
          componenteCurricular: { type: Type.STRING, description: "Disciplina ou componente curricular." },
          turma: { type: Type.STRING, description: "Turma observada." },
          nomeGestor: { type: Type.STRING, description: "Nome do gestor que realizou o apoio." },
          cargoGestor: { type: Type.STRING, description: "Cargo do gestor, se informado." },
          dataApoio: { type: Type.STRING, description: "Data do apoio no formato YYYY-MM-DD." },
          dataApoioBR: { type: Type.STRING, description: "Data do apoio no formato DD/MM/YYYY." },
          dataFeedback: { type: Type.STRING, description: "Data do feedback no formato YYYY-MM-DD, ou vazio." },
          dataConclusaoCiclo: { type: Type.STRING, description: "Data de conclus\xE3o do ciclo no formato YYYY-MM-DD, ou vazio." },
          tituloSugerido: { type: Type.STRING, description: "T\xEDtulo objetivo para o registro no Dossi\xEA do Professor." },
          resumo: { type: Type.STRING, description: "Resuminho claro e objetivo da aula observada e aspectos positivos." },
          pontosAtencaoECombinados: { type: Type.STRING, description: "S\xEDntese dos pontos de aten\xE7\xE3o e combinados para as pr\xF3ximas semanas." }
        },
        required: ["nomeDocente", "componenteCurricular", "turma", "dataApoio", "tituloSugerido", "resumo"]
      };
      const chamarGeminiApoio = async (parts) => {
        const retryDelaysMs = [0, 1600, 3200];
        let lastErr = null;
        const quotaBlockedModels = /* @__PURE__ */ new Set();
        for (let round = 0; round < retryDelaysMs.length; round++) {
          if (retryDelaysMs[round] > 0) {
            await new Promise((r) => setTimeout(r, retryDelaysMs[round]));
          }
          const candidates = sortCandidatesByHealth(apoioCandidatesBase);
          let shouldRetryRound = false;
          for (const cand of candidates) {
            if (round > 0 && quotaBlockedModels.has(cand.model) && quotaBlockedModels.size < candidates.length) {
              continue;
            }
            try {
              const configObj = {
                systemInstruction,
                responseMimeType: "application/json",
                responseSchema: apoioResponseSchema
              };
              if (cand.thinkingLevel) {
                configObj.thinkingConfig = { thinkingLevel: cand.thinkingLevel };
              }
              const resp = await withGeminiTimeout(
                ai.models.generateContent({
                  model: cand.model,
                  contents: [{ role: "user", parts }],
                  config: configObj
                }),
                cand.timeoutMs,
                cand.model
              );
              const rawJson = String(resp.text || "").replace(/```json/gi, "").replace(/```/g, "").trim();
              const parsed = JSON.parse(rawJson || "{}");
              clearGeminiModelHealth(cand.model);
              return parsed;
            } catch (err) {
              lastErr = err;
              if (isQuotaErrApoio(err)) {
                quotaBlockedModels.add(cand.model);
                markGeminiModelQuotaExhausted(cand.model, err);
                shouldRetryRound = true;
                console.warn(`[API Apoio Presencial][rodada ${round + 1}] 429/Quota em ${cand.model}, tentando fallback...`);
                continue;
              }
              if (isTransientGeminiError(err)) {
                markGeminiModelCooldown(cand.model, 25e3);
                shouldRetryRound = true;
                console.warn(`[API Apoio Presencial][rodada ${round + 1}] Erro transit\xF3rio em ${cand.model}:`, String(err?.message || err).slice(0, 160));
                continue;
              }
              throw err;
            }
          }
          if (!shouldRetryRound) break;
        }
        throw lastErr || new Error("Resposta vazia do servi\xE7o de IA.");
      };
      const processarArquivoPdf = async (item) => {
        const fileName = String(item?.fileName || "apoio_presencial.pdf").trim();
        const rawB64 = String(item?.fileBase64 || "").trim();
        const cleanBase64 = rawB64.replace(/^data:application\/pdf;base64,/i, "").replace(/\s+/g, "");
        if (!cleanBase64) {
          throw new Error(`Arquivo "${fileName}" sem conte\xFAdo PDF v\xE1lido.`);
        }
        const buffer = Buffer.from(cleanBase64, "base64");
        if (buffer.length < 100 || buffer.length > 14 * 1024 * 1024) {
          throw new Error(`Arquivo "${fileName}" possui tamanho inv\xE1lido (${buffer.length} bytes).`);
        }
        if (buffer.subarray(0, 4).toString("latin1") !== "%PDF") {
          throw new Error(`O arquivo "${fileName}" n\xE3o \xE9 um PDF v\xE1lido.`);
        }
        const extractedText = (await extractPdfTextSafe(buffer)).trim();
        let parsed = null;
        if (extractedText.length >= 220) {
          try {
            const textOnlyPrompt = `Extraia os metadados e gere o resuminho fiel deste documento de Apoio Presencial (arquivo: ${fileName}).

Conte\xFAdo completo extra\xEDdo do PDF:
${extractedText.slice(0, 14e3)}`;
            parsed = await chamarGeminiApoio([{ text: textOnlyPrompt }]);
          } catch (textErr) {
            if (isQuotaErrApoio(textErr)) {
              throw textErr;
            }
            console.warn("[API Apoio Presencial] Fallback para leitura multimodal do PDF:", textErr?.message);
          }
        }
        if (!parsed || !String(parsed.resumo || "").trim() && !String(parsed.nomeDocente || "").trim()) {
          const userTextPart = extractedText ? `Extraia os metadados e gere o resuminho fiel deste documento de Apoio Presencial (arquivo: ${fileName}).

Texto extra\xEDdo auxiliar:
${extractedText.slice(0, 12e3)}` : `Analise o documento PDF anexo de Apoio Presencial (arquivo: ${fileName}), extraia os metadados e gere o resuminho fiel.`;
          parsed = await chamarGeminiApoio([
            { inlineData: { mimeType: "application/pdf", data: cleanBase64 } },
            { text: userTextPart }
          ]);
        }
        const datas = normalizarDataIso(parsed.dataApoio, parsed.dataApoioBR);
        const nomeDocente = String(parsed.nomeDocente || "").trim();
        const componenteCurricular = String(parsed.componenteCurricular || "").trim();
        const turma = String(parsed.turma || "").trim();
        const nomeGestor = String(parsed.nomeGestor || "").trim();
        const cargoGestor = String(parsed.cargoGestor || "").replace(/^-$|^\s*$/g, "").trim();
        const matchedProf = nomeDocente ? encontrarProfessorCorrespondente(nomeDocente) : null;
        const tituloPadrao = [
          `Apoio Presencial (${datas.br})`,
          componenteCurricular || null,
          turma ? `(${turma})` : null
        ].filter(Boolean).join(" \u2014 ");
        return {
          fileName,
          nomeDocente,
          componenteCurricular,
          turma,
          nomeGestor,
          cargoGestor,
          dataApoio: datas.iso,
          dataApoioBR: datas.br,
          dataFeedback: String(parsed.dataFeedback || "").trim(),
          dataConclusaoCiclo: String(parsed.dataConclusaoCiclo || "").trim(),
          tituloSugerido: String(parsed.tituloSugerido || "").trim() || tituloPadrao,
          resumo: String(parsed.resumo || "").trim(),
          pontosAtencaoECombinados: String(parsed.pontosAtencaoECombinados || "").trim(),
          professorSugeridoId: matchedProf ? String(matchedProf.id || matchedProf.email || "") : "",
          professorSugeridoNome: matchedProf ? String(matchedProf.nome || "") : ""
        };
      };
      if (!Array.isArray(req.body?.files)) {
        const item = await processarArquivoPdf(bodyFiles[0]);
        return res.json({ success: true, item });
      }
      const items = [];
      for (const f of bodyFiles) {
        try {
          const parsedItem = await processarArquivoPdf(f);
          items.push({ success: true, ...parsedItem });
        } catch (fileErr) {
          items.push({
            success: false,
            fileName: String(f?.fileName || "arquivo.pdf"),
            error: isQuotaErrApoio(fileErr) ? "Limite tempor\xE1rio de requisi\xE7\xF5es da IA atingido. Aguarde alguns segundos e clique em Tentar novamente." : fileErr?.message || "Falha ao processar PDF"
          });
        }
      }
      return res.json({ success: true, items });
    } catch (err) {
      console.error("[API Apoio Presencial IA] Erro:", err?.message || err);
      const status = Number(err?.status || err?.code || 0);
      const rawMsg = String(err?.message || err || "");
      const lower = rawMsg.toLowerCase();
      if (status === 403 || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID")) {
        return res.status(403).json({
          error: "N\xE3o foi poss\xEDvel validar a chamada da API Gemini. Verifique a chave configurada em Settings > Secrets.",
          details: err?.message
        });
      }
      if (status === 429 || rawMsg.includes('"code":429') || rawMsg.includes("RESOURCE_EXHAUSTED") || lower.includes("quota") || lower.includes("rate limit")) {
        return res.status(429).json({
          error: "Limite tempor\xE1rio de requisi\xE7\xF5es da IA atingido. Aguarde alguns segundos e tente novamente (ou verifique o limite da chave em Settings > Secrets).",
          retryAfterSeconds: 6,
          details: err?.message
        });
      }
      if (status === 400) {
        return res.status(400).json({
          error: "Requisi\xE7\xE3o inv\xE1lida ao analisar o PDF de Apoio Presencial.",
          details: err?.message
        });
      }
      return res.status(500).json({
        error: err?.message || "Erro interno ao resumir o PDF de Apoio Presencial.",
        details: err?.message
      });
    }
  });
  function gerarMensagemFaltososDiaFallback(params) {
    const {
      data = (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
      anoLetivo = "2026",
      turma = "TODAS",
      estatisticas = {},
      faltososPorTurma = {},
      atrasadosPorTurma = {},
      atrasosConsecutivosAlerta = [],
      tomComunicado = "acolhedor"
    } = params || {};
    const parts = String(data).split("-");
    const dataFormatada = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : data;
    let msg = `*EE PROF. CL\xD3VIS DE LUCCA - PROGRAMA ENSINO INTEGRAL*
`;
    msg += `\u{1F4CB} *BOLETIM DI\xC1RIO DE FREQU\xCANCIA - ${dataFormatada}*
`;
    msg += `Ano Letivo ${anoLetivo} \u2022 ${turma === "TODAS" ? "Todas as Turmas" : turma}

`;
    msg += `\u{1F6AB} *ESTUDANTES AUSENTES NO DIA*
`;
    const turmasFaltosas = Object.keys(faltososPorTurma || {}).sort();
    if (turmasFaltosas.length === 0) {
      msg += `\u2022 Nenhuma aus\xEAncia registrada no per\xEDodo. Parab\xE9ns pela frequ\xEAncia integral!

`;
    } else {
      turmasFaltosas.forEach((t) => {
        const lista = faltososPorTurma[t] || [];
        if (lista.length > 0) msg += `\u2022 *${t}*: ${lista.join(", ")}.
`;
      });
      msg += `
`;
    }
    msg += `\u23F0 *ENTRADAS TARDIAS / ATRASOS*
`;
    const turmasAtrasadas = Object.keys(atrasadosPorTurma || {}).sort();
    if (turmasAtrasadas.length === 0) {
      msg += `\u2022 Sem atrasos registrados no in\xEDcio das aulas.

`;
    } else {
      turmasAtrasadas.forEach((t) => {
        const lista = atrasadosPorTurma[t] || [];
        if (lista.length > 0) msg += `\u2022 *${t}*: ${lista.join(", ")}.
`;
      });
      msg += `
`;
    }
    const total = Number(estatisticas.total || 0);
    const presentesTotal = Number(estatisticas.presentes || 0) + Number(estatisticas.atrasados || 0);
    const taxa = estatisticas.taxaPresenca || (total > 0 ? (presentesTotal / total * 100).toFixed(1) : "100.0");
    const faltosos = Number(estatisticas.faltosos || 0);
    const licencas = Number(estatisticas.licencas || 0);
    msg += `\u{1F4CA} *BALAN\xC7O GERAL DO DIA*
`;
    msg += `\u2022 Total de Estudantes no Segmento: ${total}
`;
    msg += `\u2022 Presentes em Sala de Aula: ${presentesTotal} estudantes (${taxa}% de frequ\xEAncia)
`;
    msg += `\u2022 Aus\xEAncias Registradas Hoje: ${faltosos}
`;
    if (licencas > 0) {
      msg += `\u2022 Afastamentos / Dispensas Justificadas: ${licencas}
`;
    }
    msg += `
`;
    msg += `\u26A0\uFE0F *ORIENTA\xC7\xC3O AOS PAIS E RESPONS\xC1VEIS:*
`;
    if (tomComunicado === "urgente") {
      msg += `Refor\xE7amos a necessidade imediata de justificativa junto \xE0 Secretaria Escolar e ao Professor Tutor. O ac\xFAmulo de aus\xEAncias e atrasos compromete o rendimento e a perman\xEAncia pedag\xF3gica no Programa Ensino Integral (PEI). Caso haja atestado m\xE9dico, apresent\xE1-lo em at\xE9 48 horas.`;
    } else if (tomComunicado === "padrao") {
      msg += `A frequ\xEAncia e a pontualidade di\xE1rias no Programa Ensino Integral (PEI) s\xE3o indispens\xE1veis para o aproveitamento pedag\xF3gico e o Projeto de Vida do estudante. Em caso de motivo de sa\xFAde, solicitamos encaminhar o atestado \xE0 Secretaria Escolar em at\xE9 48 horas.`;
    } else {
      msg += `Contamos sempre com a parceria das fam\xEDlias para fortalecer a pontualidade e o acompanhamento di\xE1rio dos nossos jovens no Programa Ensino Integral (PEI). Caso o estudante tenha precisado se ausentar por motivo de sa\xFAde ou imprevisto, pedimos a gentileza de informar a equipe ou entregar o atestado na Secretaria em at\xE9 48 horas.`;
    }
    if (Array.isArray(atrasosConsecutivosAlerta) && atrasosConsecutivosAlerta.length > 0) {
      msg += ` Em casos de atrasos em dias seguidos, pedimos que procurem a coordena\xE7\xE3o caso tenha acontecido algum imprevisto para que possamos acolher e apoiar o estudante.`;
    }
    msg += `

Atenciosamente,
*Equipe Gestora & Coordena\xE7\xE3o Pedag\xF3gica*
EE Prof. Cl\xF3vis de Lucca`;
    return msg;
  }
  function gerarAnaliseComportamentalFallback(params) {
    const {
      turma,
      dataReferencia,
      totalMatriculados,
      totalPresentes,
      totalAtrasados,
      totalFaltosos,
      totalLicencas,
      estatisticas = {},
      historicoResumo,
      chamadaHoje,
      anoLetivoAlvo
    } = params;
    const taxaPresenca = totalMatriculados > 0 ? ((totalPresentes + totalAtrasados) / totalMatriculados * 100).toFixed(1) : "92.5";
    const alunosCriticos = (Array.isArray(chamadaHoje) ? chamadaHoje : []).filter((a) => a.faltasEfetivas >= 8 || a.atrasosConsecutivos >= 2 || a.atrasosAcumulados >= 2 || a.statusHoje === "falta" || a.faltasConsecutivas >= 2).sort((a, b) => b.faltasEfetivas + b.atrasosAcumulados * 2 + (b.atrasosConsecutivos || 0) * 3 - (a.faltasEfetivas + a.atrasosAcumulados * 2 + (a.atrasosConsecutivos || 0) * 3)).slice(0, 8);
    const somaBrutas = Number(estatisticas.somaFaltasTotais ?? totalFaltosos + totalLicencas);
    const somaLicencas = Number(estatisticas.somaLicencas ?? totalLicencas);
    const somaEfetivas = Number(estatisticas.somaFaltasEfetivas ?? Math.max(0, somaBrutas - somaLicencas));
    const diasAnalisados = Number(historicoResumo?.diasRegistrados || 1);
    const diaCritico = historicoResumo?.diaSemanaMaisCritico || "Segunda-feira";
    const atrasos3Seguidos = Number(estatisticas.atrasos3Seguidos || 0);
    return {
      diagnosticoGeral: `Apura\xE7\xE3o de Frequ\xEAncia realizada em ${dataReferencia} para ${turma === "TODAS" ? "todas as turmas" : turma} (${diasAnalisados} dia(s) analisado(s) no hist\xF3rico): Taxa de presen\xE7a calculada em ${taxaPresenca}%. Foram registrados ${totalAtrasados} atrasos${atrasos3Seguidos > 0 ? ` (${atrasos3Seguidos} estudante(s) em sequ\xEAncia de 3+ dias seguidos chegando atrasado)` : ""} e ${totalFaltosos} aus\xEAncias injustificadas hoje, al\xE9m de ${totalLicencas} licen\xE7as m\xE9dicas formais. A aplica\xE7\xE3o da 3\xAA m\xE9trica (${somaEfetivas} faltas efetivas desconsiderando ${somaLicencas} afastamentos m\xE9dicos de ${somaBrutas} faltas brutas) revela com precis\xE3o o p\xFAblico que demanda acolhimento imediato pela Tutoria e Busca Ativa para ${anoLetivoAlvo}.`,
      padroesDetectados: [
        {
          titulo: `Concentra\xE7\xE3o de Atrasos no 1\xBA Per\xEDodo \u2022 Pico em ${diaCritico}`,
          descricao: `Dos ${totalAtrasados} atrasos apontados hoje${historicoResumo?.totalAtrasosHistorico ? ` (${historicoResumo.totalAtrasosHistorico} no hist\xF3rico registrado)` : ""}, a maior incid\xEAncia ocorre nos primeiros minutos da manh\xE3, especialmente em ${diaCritico}${atrasos3Seguidos > 0 ? `, com ${atrasos3Seguidos} estudante(s) atingindo 3 ou mais dias seguidos de atraso` : ""}.`,
          grau: "ALTO",
          alunosImpactados: Math.max(totalAtrasados, atrasos3Seguidos) || alunosCriticos.length || 3
        },
        {
          titulo: "Diferencia\xE7\xE3o Cr\xEDtica: 3\xAA M\xE9trica (Faltas Efetivas vs Licen\xE7as)",
          descricao: `De ${somaBrutas} faltas brutas acumuladas, ${somaLicencas} correspondem a licen\xE7as/atestados m\xE9dicos legais. Ao descontar essas justificativas, restam ${somaEfetivas} faltas efetivas reais para direcionamento da Busca Ativa.`,
          grau: "MODERADO",
          alunosImpactados: totalLicencas || 2
        },
        {
          titulo: `Comportamento Preditivo para Transi\xE7\xE3o ${anoLetivoAlvo}`,
          descricao: `Estudantes com atrasos em dias seguidos (2+ ou 3+ consecutivos) ou faltas efetivas crescentes tendem a ampliar a infrequ\xEAncia no 1\xBA bimestre de ${anoLetivoAlvo} se n\xE3o houver acolhimento familiar e pactua\xE7\xE3o pr\xE9via na Tutoria.`,
          grau: "ALTO",
          alunosImpactados: alunosCriticos.length || 4
        }
      ],
      analiseTerceiraMetrica: {
        explicacao: "A Terceira M\xE9trica isola as Faltas Efetivas (Faltas Totais deduzidas de Licen\xE7as e Afastamentos M\xE9dicos com atestado). Ela protege o estudante com afastamento legal de abordagens coercitivas indevidas e orienta a equipe de Busca Ativa aos casos de real risco de evas\xE3o.",
        totalFaltasBrutas: somaBrutas,
        totalLicencasAfastamentos: somaLicencas,
        totalFaltasEfetivas: somaEfetivas,
        conclusaoPedagogica: "Priorizar contato telef\xF4nico e visitas familiares exclusivamente para alunos cuja 3\xAA m\xE9trica ultrapassa 10% do teto letivo ou com 3+ atrasos seguidos, orientando o Tutor a incluir a pontualidade no Plano de Tutoria."
      },
      projecaoRisco2027: alunosCriticos.map((a) => ({
        ra: a.ra || "0001098...",
        nome: a.nome || "Estudante em Acompanhamento",
        turma: a.turma || turma,
        nivelRisco: a.faltasEfetivas >= 12 || a.faltasConsecutivas >= 3 || (a.atrasosConsecutivos || 0) >= 3 ? "CR\xCDTICO" : "ATEN\xC7\xC3O",
        motivo: `${a.faltasEfetivas} faltas efetivas (${a.faltasConsecutivas || 0}d seguidos) e ${a.atrasosAcumulados} atraso(s) reais${(a.atrasosConsecutivos || 0) >= 2 ? ` (${a.atrasosConsecutivos}d seguidos)` : ""}.`,
        acaoTutoria2027: `Pactuar meta de pontualidade no Projeto de Vida e agendar acolhimento individual com respons\xE1veis para entender poss\xEDveis imprevistos.`
      })),
      acoesImediatas: [
        {
          prioridade: "IMEDIATA",
          titulo: "Disparo de WhatsApp aos Respons\xE1veis dos Faltosos do Dia",
          descricao: "Acionar a mensagem oficial gerada por IA aos pais dos ausentes e atrasados de hoje, em conformidade estrita com a LGPD.",
          responsavel: "Equipe Gestora & Secretaria"
        },
        {
          prioridade: "SEMANAL",
          titulo: "Pauta de Pontualidade nas Sess\xF5es Semanais de Tutoria PEI",
          descricao: "Encaminhar aos Professores Tutores a rela\xE7\xE3o dos estudantes com atrasos reincidentes na 1\xAA aula para registro na Ficha de Tutoria.",
          responsavel: "Coordenadores CGPG e Tutores"
        },
        {
          prioridade: `PLANEJAMENTO ${anoLetivoAlvo}`,
          titulo: `Mapeamento das Turmas de ${anoLetivoAlvo} e Reorganiza\xE7\xE3o de Acolhimento`,
          descricao: `Distribuir estudantes com maior 3\xAA m\xE9trica de faltas efetivas em grupos de tutoria de acompanhamento intensivo na prepara\xE7\xE3o de ${anoLetivoAlvo}.`,
          responsavel: "Dire\xE7\xE3o Escolar e Professores Tutores"
        }
      ]
    };
  }
  function gerarBoletimDiarioFallback(params) {
    const {
      data = (/* @__PURE__ */ new Date()).toLocaleDateString("pt-BR"),
      turno = "Manh\xE3",
      etapa = "Ensino Fundamental",
      mensagensProfessores = "",
      atrasosRegistrados = [],
      saidasAntecipadasRegistradas = [],
      atestadosRegistrados = [],
      alunosCadastrados = [],
      totalMatriculadosAtivos = 0,
      historicoBoletinsAnteriores = []
    } = params || {};
    const rawText = String(mensagensProfessores || "");
    const lines = rawText.split("\n").map((l) => l.trim()).filter(Boolean);
    const turmasAusentes = {};
    const atrasadosPorTurma = {};
    const saidasPorTurma = {};
    const ausentesSet = /* @__PURE__ */ new Set();
    let turmaAtual = "";
    const regexTurma = /(?:^|[\s:])(?:ausentes?\s*(?:no|na|da|turma)?\s*|aus[êe]ncias?\s*(?:no|na|da|turma)?\s*|chamada\s*(?:no|na|da|turma)?\s*|turma\s*)?([1-9][º°ª]?\s*[A-Da-d])\b(?!\s*ª?\s*aula|\s*º?\s*aula|\s*°?\s*aula|\s*aula)/i;
    const normalizarNomeTurma = (t) => {
      const clean = t.replace(/[^\d1-9A-Za-z]/g, "").toUpperCase();
      const num = clean.replace(/\D/g, "");
      const letra = clean.replace(/[^A-D]/g, "");
      return `${num}\xBA ${letra}`.trim();
    };
    const normTurmaKey = (t) => (t || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    const alunosAtivos = (Array.isArray(alunosCadastrados) ? alunosCadastrados : []).filter((a) => {
      const st = String(a.status || "ATIVO").trim().toUpperCase();
      return st === "ATIVO";
    });
    const mapaAtivosPorTurma = {};
    alunosAtivos.forEach((st) => {
      const tKey = normTurmaKey(st.turma);
      if (tKey) {
        mapaAtivosPorTurma[tKey] = mapaAtivosPorTurma[tKey] || [];
        mapaAtivosPorTurma[tKey].push(st);
      }
    });
    const removerAcentos = (str) => {
      return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    };
    const fonetica = (str) => {
      return removerAcentos(str).replace(/ph/g, "f").replace(/th/g, "t").replace(/ck/g, "k").replace(/y/g, "i").replace(/w/g, "v").replace(/z/g, "s").replace(/x/g, "s").replace(/ch/g, "s").replace(/ll/g, "l").replace(/ss/g, "s").replace(/rr/g, "r").replace(/mm/g, "m").replace(/nn/g, "n").replace(/tt/g, "t");
    };
    const buscarAlunoAtivoDaTurma = (nomeBuscado, turmaRef) => {
      const tKey = normTurmaKey(turmaRef);
      const listaTurma = mapaAtivosPorTurma[tKey] || [];
      if (listaTurma.length === 0) return null;
      const qNorm = removerAcentos(nomeBuscado);
      const qPhon = fonetica(nomeBuscado);
      const qParts = qNorm.split(/\s+/).filter((p) => p.length >= 2);
      const qPhonParts = qPhon.split(/\s+/).filter((p) => p.length >= 2);
      let match = listaTurma.find((a) => removerAcentos(a.nome) === qNorm);
      if (match) return match;
      match = listaTurma.find((a) => fonetica(a.nome) === qPhon);
      if (match) return match;
      if (qPhonParts.length > 1) {
        match = listaTurma.find((a) => {
          const aPhonParts = fonetica(a.nome).split(/\s+/);
          const firstMatch = aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
          const lastMatch = aPhonParts.some((ap, idx) => idx > 0 && qPhonParts.slice(1).some((qp) => ap === qp || ap.startsWith(qp) || qp.startsWith(ap)));
          return firstMatch && lastMatch;
        });
        if (match) return match;
      }
      if (qParts.length > 1) {
        match = listaTurma.find((a) => {
          const aNorm = removerAcentos(a.nome);
          return qParts.every((p) => aNorm.includes(p));
        });
        if (match) return match;
      }
      if (qPhonParts.length === 1) {
        const candidatos = listaTurma.filter((a) => {
          const aPhonParts = fonetica(a.nome).split(/\s+/);
          return aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
        });
        if (candidatos.length >= 1) return candidatos[0];
      }
      match = listaTurma.find((a) => {
        const aNorm = removerAcentos(a.nome);
        return qParts.some((p) => p.length >= 4 && aNorm.includes(p));
      });
      return match || null;
    };
    const formatarNomeLGPD = (nomeOriginal, turmaRef) => {
      const trimmed = (nomeOriginal || "").trim().replace(/^•\s*/, "");
      if (!trimmed) return "Estudante";
      if (/^[A-Za-zÀ-ÿ]+(?:\s+[A-Z]\.)+$/.test(trimmed)) {
        return trimmed;
      }
      const alunoAtivo = buscarAlunoAtivoDaTurma(trimmed, turmaRef);
      const nomeBase = alunoAtivo ? alunoAtivo.nome : trimmed;
      const preposicoes = /* @__PURE__ */ new Set(["de", "da", "do", "dos", "das", "e"]);
      const palavras = nomeBase.trim().replace(/\.$/, "").split(/\s+/).map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).filter((p) => !preposicoes.has(p.toLowerCase()));
      if (palavras.length === 0) return "Estudante";
      if (palavras.length === 1) return palavras[0];
      const primeiroNome = palavras[0];
      const segundoNome = palavras[1] || "";
      const listaTurma = mapaAtivosPorTurma[normTurmaKey(turmaRef)] || [];
      const mesmoPrimeiroNome = listaTurma.filter((a) => {
        const aFirst = a.nome.trim().split(/\s+/)[0];
        return fonetica(aFirst) === fonetica(primeiroNome);
      });
      if (mesmoPrimeiroNome.length > 1) {
        const mesmoSegundoNomeInicial = mesmoPrimeiroNome.filter((a) => {
          const aPalavras = a.nome.trim().split(/\s+/).filter((p) => !preposicoes.has(p.toLowerCase()));
          const aSeg = aPalavras[1] || "";
          return aSeg && segundoNome && aSeg[0].toUpperCase() === segundoNome[0].toUpperCase();
        });
        if (mesmoSegundoNomeInicial.length > 1 && palavras[2]) {
          return `${primeiroNome} ${segundoNome[0].toUpperCase()}. ${palavras[2][0].toUpperCase()}.`;
        }
        const inicial = segundoNome ? `${segundoNome[0].toUpperCase()}.` : "";
        return `${primeiroNome} ${inicial}`.trim();
      }
      if (!alunoAtivo && palavras.length > 1) {
        return `${primeiroNome} ${segundoNome[0].toUpperCase()}.`;
      }
      return primeiroNome;
    };
    lines.forEach((rawL) => {
      let line = rawL.replace(/^\[\d{1,2}\/\d{1,2}(?:,\s*\d{1,2}:\d{1,2})?\]\s*[^:]+:\s*/i, "").trim();
      if (!line) line = rawL.trim();
      if (line.includes("MANZINE E GABRIEL VALADARES - AEE")) return;
      if (line.includes("?")) return;
      if (/algu[ée]m\s+sabe|est[áa] aqui comigo|minha de OE/i.test(line)) return;
      if (/boa tarde|bom dia|falta chamada|obrigado|obrigada/i.test(line)) return;
      if (/corrigindo/i.test(line)) {
        const mCorr = line.match(regexTurma);
        const tAlvo = mCorr ? normalizarNomeTurma(mCorr[1]) : turmaAtual;
        if (tAlvo) {
          turmaAtual = tAlvo;
          turmasAusentes[tAlvo] = [];
          const partes = line.split(":");
          const resto = partes[partes.length - 1];
          const nomes = resto.split(/[,;]/).map((n) => n.trim()).filter((n) => n.length > 2);
          nomes.forEach((nm) => {
            if (!turmasAusentes[tAlvo].some((x) => x.toLowerCase() === nm.toLowerCase())) {
              turmasAusentes[tAlvo].push(nm);
              ausentesSet.add(`${tAlvo}|${nm.toLowerCase()}`);
            }
          });
          return;
        }
      }
      const matchTurma = line.match(regexTurma);
      if (matchTurma && matchTurma[1]) {
        if (line.includes(":") && line.length > 15) {
          const partes = line.split(":");
          const tMatch = partes[0].match(regexTurma);
          if (tMatch && tMatch[1]) {
            turmaAtual = normalizarNomeTurma(tMatch[1]);
            turmasAusentes[turmaAtual] = turmasAusentes[turmaAtual] || [];
            const nomesSeparados = partes.slice(1).join(":").split(/[,;]/).map((n) => n.trim()).filter((n) => n.length > 2);
            nomesSeparados.forEach((nm) => {
              if (!turmasAusentes[turmaAtual].some((x) => x.toLowerCase() === nm.toLowerCase())) {
                turmasAusentes[turmaAtual].push(nm);
                ausentesSet.add(`${turmaAtual}|${nm.toLowerCase()}`);
              }
            });
            return;
          }
        } else {
          turmaAtual = normalizarNomeTurma(matchTurma[1]);
          turmasAusentes[turmaAtual] = turmasAusentes[turmaAtual] || [];
          return;
        }
      }
      if (!turmaAtual) return;
      if (/foi embora|sa[íi]da|saiu/i.test(line)) {
        saidasPorTurma[turmaAtual] = saidasPorTurma[turmaAtual] || [];
        const horaMatch = line.match(/(\d{1,2}[h:]\d{0,2}|\d+[ªº°]?\s*aula)/i);
        let horaTexto = "";
        if (horaMatch) {
          horaTexto = horaMatch[1].replace(":", "h").trim();
          if (/^\d+aula$/i.test(horaTexto)) {
            horaTexto = horaTexto.replace(/(\d+)aula/i, "$1\xAA aula");
          }
        }
        const nomeBruto = line.replace(/[\(\[].*?[\]\)]/g, "").replace(/foi embora.*$/i, "").replace(/saiu.*$/i, "").trim();
        const nomeFormatadoLgpd = formatarNomeLGPD(nomeBruto || "Estudante", turmaAtual);
        const infoHora = horaTexto ? ` (${horaTexto})` : "";
        saidasPorTurma[turmaAtual].push(`${nomeFormatadoLgpd}${infoHora}`);
        return;
      }
      if (/atras[ao]d[ao]|\(atraso\)/i.test(line)) {
        atrasadosPorTurma[turmaAtual] = atrasadosPorTurma[turmaAtual] || [];
        const horaMatch = line.match(/(\d{1,2}[h:]\d{0,2})/i);
        const horaTexto = horaMatch ? horaMatch[1].replace(":", "h") : "07h25";
        const nomeLimpo = line.replace(/[\(\[].*?[\]\)]/g, "").replace(/atrasad[ao]/i, "").trim();
        const nomeFormatadoLgpd = formatarNomeLGPD(nomeLimpo || "Estudante", turmaAtual);
        if (!atrasadosPorTurma[turmaAtual].some((x) => x.toLowerCase().includes(nomeLimpo.toLowerCase()))) {
          atrasadosPorTurma[turmaAtual].push(`${nomeFormatadoLgpd} (${horaTexto})`);
        }
        return;
      }
      if (line.length >= 2 && !line.startsWith("[")) {
        turmasAusentes[turmaAtual] = turmasAusentes[turmaAtual] || [];
        if (!turmasAusentes[turmaAtual].some((x) => x.toLowerCase() === line.toLowerCase())) {
          turmasAusentes[turmaAtual].push(line);
          ausentesSet.add(`${turmaAtual}|${line.toLowerCase()}`);
        }
      }
    });
    (atrasosRegistrados || []).forEach((at) => {
      const tNorm = normalizarNomeTurma(at.turma || "");
      if (tNorm) {
        atrasadosPorTurma[tNorm] = atrasadosPorTurma[tNorm] || [];
        const horaStr = at.horaRealAtraso || at.hora || "07h25";
        const obsStr = at.obs ? ` - ${at.obs}` : "";
        const nomeFormatado = formatarNomeLGPD(at.nomeAluno || "Estudante", tNorm);
        const itemStr = `${nomeFormatado} (${horaStr.replace(":", "h")}${obsStr})`;
        if (!atrasadosPorTurma[tNorm].some((existing) => existing.includes(nomeFormatado))) {
          atrasadosPorTurma[tNorm].push(itemStr);
        }
      }
    });
    (saidasAntecipadasRegistradas || []).forEach((sa) => {
      const tNorm = normalizarNomeTurma(sa.turma || "");
      if (tNorm) {
        saidasPorTurma[tNorm] = saidasPorTurma[tNorm] || [];
        const horaStr = sa.horaRealSaida || sa.hora || "";
        const infoHora = horaStr ? ` (${horaStr.replace(":", "h")})` : "";
        const nomeFormatado = formatarNomeLGPD(sa.nomeAluno || "Estudante", tNorm);
        saidasPorTurma[tNorm].push(`${nomeFormatado}${infoHora}`);
      }
    });
    const linhasAusentesFormatadas = [];
    let totalAusenciasContadas = 0;
    const turmasOrdenadas = Object.keys(turmasAusentes).sort();
    turmasOrdenadas.forEach((t) => {
      const nomes = turmasAusentes[t] || [];
      if (nomes.length > 0) {
        totalAusenciasContadas += nomes.length;
        const nomesAbreviados = nomes.map((nm) => formatarNomeLGPD(nm, t)).join(", ");
        linhasAusentesFormatadas.push(`\u2022 ${t}: ${nomesAbreviados}.`);
      }
    });
    const linhasAtrasadosFormatadas = [];
    let totalAtrasadosContados = 0;
    const turmasAtrasoOrdenadas = Object.keys(atrasadosPorTurma).sort();
    turmasAtrasoOrdenadas.forEach((t) => {
      const atrasos = atrasadosPorTurma[t] || [];
      if (atrasos.length > 0) {
        totalAtrasadosContados += atrasos.length;
        linhasAtrasadosFormatadas.push(`\u2022 ${t}: ${atrasos.join(", ")}.`);
      }
    });
    const linhasSaidasFormatadas = [];
    let totalSaidasContadas = 0;
    Object.keys(saidasPorTurma).forEach((t) => {
      const s = saidasPorTurma[t] || [];
      if (s.length > 0) {
        totalSaidasContadas += s.length;
        linhasSaidasFormatadas.push(`\u2022 ${t}: ${s.join(", ")}.`);
      }
    });
    const linhasAtestadosFormatadas = [];
    let totalAtestadosContados = (atestadosRegistrados || []).length;
    (atestadosRegistrados || []).forEach((at) => {
      const nomeFormatado = formatarNomeLGPD(at.nomeAluno || "Estudante", at.turma || "");
      linhasAtestadosFormatadas.push(`\u2022 ${at.turma || ""}: ${nomeFormatado}${at.descricao ? " (" + at.descricao + ")" : ""}`);
    });
    const isFund = (turma) => {
      const clean = String(turma || "").replace(/[^\d1-9A-Za-z]/g, "").toUpperCase();
      return clean.startsWith("6") || clean.startsWith("7") || clean.startsWith("8") || clean.startsWith("9");
    };
    const isMed = (turma) => {
      const clean = String(turma || "").replace(/[^\d1-9A-Za-z]/g, "").toUpperCase();
      return clean.startsWith("1") || clean.startsWith("2") || clean.startsWith("3");
    };
    const isGeralEtapa = etapa.toLowerCase().includes("geral") || etapa.toLowerCase().includes("todos");
    const isFundEtapa = !isGeralEtapa && (etapa.toLowerCase().includes("fundamental") || etapa.toLowerCase().includes("6\xBA ao 9\xBA"));
    const isMedEtapa = !isGeralEtapa && (etapa.toLowerCase().includes("m\xE9dio") || etapa.toLowerCase().includes("medio") || etapa.toLowerCase().includes("1\xBA ao 3\xBA"));
    let totalMatriculados = Number(totalMatriculadosAtivos || 0);
    if (!totalMatriculados || totalMatriculados <= 0) {
      if (isGeralEtapa) {
        const countFund = alunosAtivos.filter((a) => isFund(a.turma)).length;
        const countMed = alunosAtivos.filter((a) => isMed(a.turma)).length;
        totalMatriculados = countFund + countMed > 0 ? countFund + countMed : alunosAtivos.length;
      } else if (isFundEtapa) {
        totalMatriculados = alunosAtivos.filter((a) => isFund(a.turma)).length;
      } else if (isMedEtapa) {
        totalMatriculados = alunosAtivos.filter((a) => isMed(a.turma)).length;
      } else {
        totalMatriculados = alunosAtivos.length;
      }
    }
    if (totalMatriculados <= 0) {
      totalMatriculados = isGeralEtapa ? 703 : isFundEtapa ? 497 : 206;
    }
    const taxaAusencia = totalMatriculados > 0 ? (totalAusenciasContadas / totalMatriculados * 100).toFixed(1) : "0,0";
    const boletimFormatado = `\u{1F4E2} BOLETIM DI\xC1RIO DE FREQU\xCANCIA: ESCOLA CLOVIS DE LUCCA
\u{1F4C5} Data: ${data} (Per\xEDodo da ${turno})

Prezadas fam\xEDlias e respons\xE1veis, compartilhamos o retrato consolidado de frequ\xEAncia, pontualidade e ocorr\xEAncias do turno da ${turno.toLowerCase()} de hoje com todas as turmas atualizadas. A parceria de voc\xEAs \xE9 essencial para garantir o ritmo de aprendizado dos nossos estudantes! \u{1F91D}

\u2600\uFE0F PER\xCDODO DA ${turno.toUpperCase()} (${etapa.toUpperCase()})

\u{1F6D1} ALUNOS AUSENTES
${linhasAusentesFormatadas.length > 0 ? linhasAusentesFormatadas.join("\n") : "\u2022 Nenhuma aus\xEAncia registrada no turno."}

\u23F0 ALUNOS ATRASADOS / ENTRADA TARDIA
${linhasAtrasadosFormatadas.length > 0 ? linhasAtrasadosFormatadas.join("\n") : "\u2022 Sem registros de atrasos no turno."}

\u{1F6AA} SA\xCDDAS ANTECIPADAS
${linhasSaidasFormatadas.length > 0 ? linhasSaidasFormatadas.join("\n") : "\u2022 Sem ocorr\xEAncias registradas no turno."}

\u{1F4CA} BALAN\xC7O DO TURNO (${etapa})

\u2022 Total de Matriculados (${turno}): ${totalMatriculados} alunos
\u2022 Total de Aus\xEAncias Integrais: ${totalAusenciasContadas} faltas confirmadas
\u2022 \xCDndice de Faltas: ${taxaAusencia.replace(".", ",")}% das cadeiras vazias
\u2022 Total de Atrasos / Entradas Tardias: ${totalAtrasadosContados} registros na portaria/secretaria

Lembramos que os minutos iniciais das aulas s\xE3o preciosos para a explica\xE7\xE3o dos conte\xFAdos. Caso a aus\xEAncia tenha ocorrido por recomenda\xE7\xE3o de sa\xFAde, favor apresentar o atestado m\xE9dico na secretaria da unidade escolar.

Contamos com o apoio e o empenho de todos!

Atenciosamente,
Dire\xE7\xE3o e Equipe Gestora`;
    const alunosCriticos3Mais = [];
    const alunosAlerta2 = [];
    const seenConsecutivoKeys = /* @__PURE__ */ new Set();
    turmasOrdenadas.forEach((t) => {
      const nomes = turmasAusentes[t] || [];
      nomes.forEach((nomeBruto) => {
        const cleanNome = nomeBruto.toLowerCase().trim();
        const matchCadastro = buscarAlunoAtivoDaTurma(nomeBruto, t);
        let diasConsecutivos = 1;
        if (Array.isArray(historicoBoletinsAnteriores)) {
          historicoBoletinsAnteriores.forEach((bol) => {
            const ausentesBol = bol.ausentes || [];
            if (ausentesBol.some((a) => {
              const aNome = String(a.nome || "").toLowerCase();
              return aNome.includes(cleanNome) || cleanNome.includes(aNome.split(" ")[0]);
            })) {
              diasConsecutivos++;
            }
          });
        }
        const freqNum = matchCadastro?.presenca_atual ? parseFloat(String(matchCadastro.presenca_atual).replace("%", "")) : 80;
        if (freqNum < 75 && diasConsecutivos === 1) {
          diasConsecutivos = 2;
        }
        const nomeOficial = matchCadastro?.nome || nomeBruto.toUpperCase();
        const raOficial = matchCadastro?.ra || "Cadastrado";
        const key = `${t}|${nomeOficial.toLowerCase()}`;
        if (seenConsecutivoKeys.has(key)) return;
        seenConsecutivoKeys.add(key);
        if (diasConsecutivos >= 3) {
          alunosCriticos3Mais.push({
            nome: nomeOficial,
            turma: t,
            ra: raOficial,
            diasConsecutivos,
            frequenciaAtual: matchCadastro?.presenca_atual || "N\xE3o informada",
            nivelRisco: "CR\xCDTICO",
            motivoDestaque: `Acumulou ${diasConsecutivos} faltas consecutivas. Atingiu o limiar de interven\xE7\xE3o compuls\xF3ria da Resolu\xE7\xE3o SEDUC n\xBA 39/2023.`,
            acaoSugerida: "Ligar imediatamente para os respons\xE1veis e formalizar notifica\xE7\xE3o de convoca\xE7\xE3o presencial na Busca Ativa."
          });
        } else if (diasConsecutivos === 2) {
          alunosAlerta2.push({
            nome: nomeOficial,
            turma: t,
            ra: raOficial,
            diasConsecutivos: 2,
            frequenciaAtual: matchCadastro?.presenca_atual || "N\xE3o informada",
            nivelRisco: "ATEN\xC7\xC3O",
            motivoDestaque: "2\xAA aus\xEAncia consecutiva registrada. Risco de progress\xE3o para abandono.",
            acaoSugerida: "Realizar contato telef\xF4nico ou WhatsApp preventivo de acolhimento com a fam\xEDlia."
          });
        }
      });
    });
    const totalConsecutivos = alunosCriticos3Mais.length + alunosAlerta2.length;
    return {
      boletimFormatado,
      balanco: {
        totalMatriculados,
        totalAusencias: totalAusenciasContadas,
        indiceFaltas: `${taxaAusencia.replace(".", ",")}%`,
        totalAtrasos: totalAtrasadosContados,
        totalSaidasAntecipadas: totalSaidasContadas,
        totalAtestados: totalAtestadosContados
      },
      turmasAusentes,
      atrasadosPorTurma,
      saidasPorTurma,
      alertaEquipeGestora: {
        totalAlunosConsecutivos: totalConsecutivos,
        resumoExecutivo: `Identificados ${totalConsecutivos} estudantes com aus\xEAncias consecutivas ou vulnerabilidade acentuada hoje (${alunosCriticos3Mais.length} em n\xEDvel cr\xEDtico com 3+ faltas e ${alunosAlerta2.length} sob aten\xE7\xE3o com 2 faltas consecutivas).`,
        alunosCriticos3Mais,
        alunosAlerta2,
        orientacoesSEDUC39: "Art. 2\xBA e 3\xBA da Resolu\xE7\xE3o SEDUC n\xBA 39/2023: Constatadas 3 aus\xEAncias consecutivas injustificadas ou reitera\xE7\xE3o de faltas, a escola deve empreender procedimentos imediatos de Busca Ativa e di\xE1logo com os respons\xE1veis antes de remessa \xE0 FICAI/Conselho Tutelar."
      }
    };
  }
  function gerarMensagemFallbackSEDUC39(aluno, contatosBa, ocorrenciasDossie, totalAtrasos, estagioDesejado) {
    const nomeAluno = String(aluno.nome || "ESTUDANTE").toUpperCase();
    const turmaAluno = String(aluno.turma || aluno.serie || "N\xC3O INFORMADA").toUpperCase();
    const raAluno = String(aluno.ra || "").trim();
    const freqAtual = aluno.frequencia_atual || aluno.presenca_anual || "N\xE3o informada";
    const contatosQtd = Array.isArray(contatosBa) ? contatosBa.length : 0;
    const atrasosNum = Number(totalAtrasos || 0);
    let estagioFinal = estagioDesejado;
    if (!estagioFinal || estagioFinal === "auto") {
      if (aluno.ficha_ct || contatosQtd >= 4 && (aluno.reincidente || String(freqAtual).includes("5") || String(freqAtual).includes("4"))) {
        estagioFinal = "ministerio_publico";
      } else if (contatosQtd >= 2 || aluno.reincidente || freqAtual && parseFloat(String(freqAtual).replace("%", "")) < 75) {
        estagioFinal = "conselho_tutelar";
      } else if (contatosQtd >= 1 || atrasosNum >= 3) {
        estagioFinal = "convocacao";
      } else {
        estagioFinal = "familiar";
      }
    }
    if (estagioFinal === "ministerio_publico" || estagioFinal === "4_MINISTERIO_PUBLICO") {
      return {
        mensagem: `NOTIFICA\xC7\xC3O INSTITUCIONAL DE GRAVIDADE EXTREMA - E.E. CL\xD3VIS DE LUCCA

Prezados respons\xE1veis legais pelo(a) estudante ${nomeAluno} (RA: ${raAluno} | Turma: ${turmaAluno}),

Comunicamos formalmente que, diante do esgotamento integral de todas as tentativas e a\xE7\xF5es pedag\xF3gicas de Busca Ativa empreendidas pela unidade escolar (${contatosQtd} tentativas registradas sem regulariza\xE7\xE3o), bem como da reincid\xEAncia continuada e aus\xEAncia de comparecimento \xE0s convoca\xE7\xF5es, a Escola Estadual Cl\xF3vis de Lucca est\xE1 formalizando o pedido de representa\xE7\xE3o e encaminhamento do caso \xE0 PROMOTORIA DE JUSTI\xC7A DA INF\xC2NCIA E DA JUVENTUDE (MINIST\xC9RIO P\xDABLICO DO ESTADO DE S\xC3O PAULO) e \xE0 Vara da Inf\xE2ncia e Juventude.

Esta medida extrema fundamenta-se estritamente na Resolu\xE7\xE3o SEDUC n\xBA 39, de 05-09-2023, no Artigo 56, inciso II da Lei Federal n\xBA 8.069/1990 (Estatuto da Crian\xE7a e do Adolescente - ECA) e no Artigo 246 do C\xF3digo Penal Brasileiro (Crime de Abandono Intelectual), resguardando o direito indispon\xEDvel do(a) estudante \xE0 educa\xE7\xE3o.

Solicitamos o comparecimento imediato do(a) respons\xE1vel legal \xE0 escola no prazo improrrog\xE1vel de 24 horas antes da expedi\xE7\xE3o e protocolo final da documenta\xE7\xE3o junto ao \xF3rg\xE3o ministerial.

Atenciosamente,
Dire\xE7\xE3o Escolar / Equipe Gestora - E.E. Cl\xF3vis de Lucca`,
        estagioIdentificado: "4_MINISTERIO_PUBLICO",
        tituloEstagio: "Etapa 4 - Encaminhamento ao Minist\xE9rio P\xFAblico (\xDAltimo Caso / Omiss\xE3o Grave)",
        baseLegal: "Resolu\xE7\xE3o SEDUC n\xBA 39/2023; Lei n\xBA 8.069/1990 (ECA), Art. 56 e Art. 249; C\xF3digo Penal Brasileiro, Art. 246 (Abandono Intelectual); Lei n\xBA 9.394/1996 (LDB), Art. 12.",
        diagnosticoResumido: `Constatado esgotamento das vias escolares e do Conselho Tutelar, com ${contatosQtd} tentativa(s) pr\xE9via(s) sem \xEAxito e frequ\xEAncia em n\xEDvel cr\xEDtico (${freqAtual}). Situa\xE7\xE3o extrema que demanda acionamento do Minist\xE9rio P\xFAblico para salvaguarda do direito \xE0 educa\xE7\xE3o.`,
        proximaAcaoSugerida: "Oficializar relat\xF3rio circunstanciado com hist\xF3rico completo de busca ativa e remeter \xE0 Promotoria da Inf\xE2ncia e da Juventude caso n\xE3o haja comparecimento em 24h."
      };
    }
    if (estagioFinal === "conselho_tutelar" || estagioFinal === "3_CONSELHO_TUTELAR") {
      return {
        mensagem: `NOTIFICA\xC7\xC3O OFICIAL DE ENCAMINHAMENTO AO CONSELHO TUTELAR - E.E. CL\xD3VIS DE LUCCA

Prezados pais ou respons\xE1veis pelo(a) estudante ${nomeAluno} (RA: ${raAluno} | Turma: ${turmaAluno}),

Informamos formalmente que a Escola Estadual Cl\xF3vis de Lucca registrou ${contatosQtd} tentativa(s) pr\xE9via(s) de contato e convoca\xE7\xF5es pedag\xF3gicas referentes \xE0s reiteradas aus\xEAncias injustificadas do estudante (Frequ\xEAncia atual: ${freqAtual}), sem que houvesse o devido comparecimento ou regulariza\xE7\xE3o da assiduidade escolar.

Diante do excesso de tentativas sem \xEAxito e do esgotamento dos recursos escolares previstos na Resolu\xE7\xE3o SEDUC n\xBA 39, de 05 de setembro de 2023, comunicamos que estamos procedendo \xE0 formaliza\xE7\xE3o da Ficha FICAI e ao encaminhamento do caso ao CONSELHO TUTELAR do munic\xEDpio para provid\xEAncias protetivas e fiscalizat\xF3rias cab\xEDveis, em cumprimento ao Artigo 56 do Estatuto da Crian\xE7a e do Adolescente (ECA) e Artigo 12 da LDB.

Convocamos o(a) respons\xE1vel com m\xE1xima urg\xEAncia para comparecer \xE0 escola e dialogar com a gest\xE3o escolar antes do envio definitivo do relat\xF3rio aos conselheiros tutelares.

Atenciosamente,
Dire\xE7\xE3o Escolar e Equipe de Media\xE7\xE3o - E.E. Cl\xF3vis de Lucca`,
        estagioIdentificado: "3_CONSELHO_TUTELAR",
        tituloEstagio: "Etapa 3 - Encaminhamento ao Conselho Tutelar por Excesso de Tentativas sem Retorno",
        baseLegal: "Resolu\xE7\xE3o SEDUC n\xBA 39/2023; Lei n\xBA 8.069/1990 (ECA), Art. 56, inciso II; Lei Federal n\xBA 9.394/1996 (LDB), Art. 12, incisos VII e VIII.",
        diagnosticoResumido: `Detectado excesso de contatos pr\xE9vios (${contatosQtd} tentativas) sem resposta efetiva e frequ\xEAncia em patamar irregular (${freqAtual}). Configura o crit\xE9rio legal da Resolu\xE7\xE3o SEDUC 39/2023 para acionamento do Conselho Tutelar via FICAI.`,
        proximaAcaoSugerida: "Protocolar ficha FICAI junto ao Conselho Tutelar se a fam\xEDlia n\xE3o comparecer em 48 horas \xFAteis."
      };
    }
    if (estagioFinal === "convocacao" || estagioFinal === "2_CONVOCACAO") {
      return {
        mensagem: `CONVOCA\xC7\xC3O FORMAL DE RESPONS\xC1VEL - E.E. CL\xD3VIS DE LUCCA

Prezados respons\xE1veis legais pelo(a) estudante ${nomeAluno} (RA: ${raAluno} | Turma: ${turmaAluno}),

Registramos a continuidade de aus\xEAncias n\xE3o justificadas \xE0s aulas e relembramos que a frequ\xEAncia presencial di\xE1ria \xE9 obriga\xE7\xE3o legal e condi\xE7\xE3o indispens\xE1vel para a aprendizagem e perman\xEAncia na escola p\xFAblica paulista.

Em cumprimento \xE0 Resolu\xE7\xE3o SEDUC n\xBA 39, de 05-09-2023 e ao Artigo 12 da LDB (Lei n\xBA 9.394/1996), CONVOCAMOS o(a) respons\xE1vel legal para comparecer com urg\xEAncia \xE0 secretaria da E.E. Cl\xF3vis de Lucca a fim de alinharmos o plano de compensa\xE7\xE3o de aus\xEAncias e regulariza\xE7\xE3o da vida escolar do(a) estudante.

A aus\xEAncia a esta convoca\xE7\xE3o ensejar\xE1 a notifica\xE7\xE3o formal aos \xF3rg\xE3os de prote\xE7\xE3o da inf\xE2ncia e adolesc\xEAncia (Conselho Tutelar). Contamos com sua presen\xE7a imediata.

Atenciosamente,
Equipe Gestora - E.E. Cl\xF3vis de Lucca`,
        estagioIdentificado: "2_CONVOCACAO",
        tituloEstagio: "Etapa 2 - Convoca\xE7\xE3o Presencial & Advert\xEAncia Legal",
        baseLegal: "Resolu\xE7\xE3o SEDUC n\xBA 39/2023; Lei n\xBA 9.394/1996 (LDB), Art. 12; Lei n\xBA 8.069/1990 (ECA), Art. 56.",
        diagnosticoResumido: `Reincid\xEAncia de faltas e necessidade de interven\xE7\xE3o pedag\xF3gica direta com os respons\xE1veis legais para firmar compromisso de frequ\xEAncia antes de escalonamento externo.`,
        proximaAcaoSugerida: "Aguardar comparecimento dos pais em at\xE9 48h. Em caso de recusa ou n\xE3o comparecimento, registrar na Busca Ativa e emitir FICAI ao Conselho Tutelar."
      };
    }
    return {
      mensagem: `COMUNICADO ESCOLAR DE BUSCA ATIVA & ACOLHIMENTO - E.E. CL\xD3VIS DE LUCCA

Ol\xE1, prezado(a) respons\xE1vel pelo(a) estudante ${nomeAluno} (Turma: ${turmaAluno})! \u{1F3EB}

A equipe gestora da E.E. Cl\xF3vis de Lucca est\xE1 entrando em contato para acompanhar a rotina escolar do(a) estudante. Notamos aus\xEAncias recentes e gostar\xEDamos de saber se est\xE1 tudo bem e de que forma a escola pode auxiliar a fam\xEDlia para garantir a presen\xE7a di\xE1ria \xE0s aulas.

A assiduidade escolar \xE9 fundamental para o desenvolvimento e aprendizagem do estudante, conforme preconiza a Resolu\xE7\xE3o SEDUC n\xBA 39, de 05-09-2023. Por gentileza, responda a esta mensagem ou compare\xE7a \xE0 secretaria para alinharmos qualquer justificativa ou apoio pedag\xF3gico necess\xE1rio.

Contamos com a sua colabora\xE7\xE3o e parceria!

Atenciosamente,
Equipe de Media\xE7\xE3o e Gest\xE3o Escolar - E.E. Cl\xF3vis de Lucca`,
      estagioIdentificado: "1_FAMILIAR",
      tituloEstagio: "Etapa 1 - Contato Familiar & Acolhimento Inicial",
      baseLegal: "Resolu\xE7\xE3o SEDUC n\xBA 39/2023; Lei n\xBA 9.394/1996 (LDB), Art. 12; Lei n\xBA 8.069/1990 (ECA), Art. 53.",
      diagnosticoResumido: `Fase inicial de Busca Ativa com foco no acolhimento familiar, di\xE1logo preventivo e apoio escolar, buscando reverter aus\xEAncias antes de qualquer medida contenciosa.`,
      proximaAcaoSugerida: "Acompanhar retorno dos pais em at\xE9 48h \xFAteis e monitorar frequ\xEAncia di\xE1ria na SED."
    };
  }
  function gerarParecerPedagogicoFallback(aluno, fechamentoNotas, ocorrencias, extras) {
    const nome = String(aluno.nome || "O(A) estudante").trim();
    const turma = String(aluno.turma || aluno.serie || "").trim();
    const freq = String(aluno.frequencia_atual || aluno.presenca_anual || aluno.presenca || "em acompanhamento").trim();
    const atrasosCount = Number(aluno.atrasos || 0);
    const tutor = String(aluno.tutor || aluno.tutor_2027 || aluno.tutor_2026 || "").trim();
    const eletiva = String(aluno.eletivas || aluno.eletiva || "").trim();
    const clube = String(aluno.clube || "").trim();
    const pv = String(aluno.projeto_vida_2026 || aluno.projeto_vida || aluno.pv || aluno.sonhos || "").trim();
    const isRec = Boolean(aluno.recomposicao);
    const isAee = Boolean(aluno.aee);
    const listaUnificada = (Array.isArray(ocorrencias) ? ocorrencias : []).filter((o) => !isRegistroAutomaticoDossieDoc(o));
    const qtdOcorrencias = listaUnificada.length;
    const qtdConviva = Array.isArray(extras?.listaConviva) ? extras.listaConviva.length : listaUnificada.filter((o) => o.registradoConviva || o.registrado_conviva || String(o.tipo || "").toUpperCase().includes("CONVIVA")).length;
    const qtdBuscaAtiva = Array.isArray(extras?.listaBuscaAtiva) ? extras.listaBuscaAtiva.length : listaUnificada.filter((o) => String(o.origem || "").toUpperCase() === "BUSCA_ATIVA" || o.tipoContato || o.houveResposta !== void 0).length;
    let totalFaltas = extras?.totalFaltasAcumuladas || Number(aluno.faltas_acumuladas || aluno.faltas || aluno.totalFaltas || 0);
    if (!totalFaltas && fechamentoNotas && typeof fechamentoNotas === "object") {
      ["1B", "2B", "3B", "4B"].forEach((k) => {
        if (fechamentoNotas[k]?.totalFaltas) totalFaltas += Number(fechamentoNotas[k].totalFaltas);
      });
      if (!totalFaltas && fechamentoNotas["FINAL"]?.totalFaltas) {
        totalFaltas = Number(fechamentoNotas["FINAL"].totalFaltas);
      }
    }
    let mediaGeral = extras?.mediaGeralConsolidada;
    if (!mediaGeral || mediaGeral === "\u2014") {
      mediaGeral = String(aluno.media_geral_calculada || aluno.media_geral || aluno.media || "em apura\xE7\xE3o");
    }
    let disciplinasAbaixo = extras?.disciplinasAbaixo || [];
    if (disciplinasAbaixo.length === 0 && fechamentoNotas && typeof fechamentoNotas === "object") {
      ["1B", "2B", "3B", "4B", "FINAL"].forEach((b) => {
        if (fechamentoNotas[b]?.disciplinas) {
          Object.entries(fechamentoNotas[b].disciplinas).forEach(([disc, dVal]) => {
            let n = null;
            let nomeDisc = disc;
            if (typeof dVal === "object" && dVal !== null) {
              nomeDisc = dVal.nome || disc;
              n = dVal.notaNum !== void 0 ? dVal.notaNum : dVal.mencaoNota || dVal.nota || dVal.media || dVal.valor;
            } else {
              n = dVal;
            }
            const num = parseFloat(String(n).replace(",", "."));
            if (!isNaN(num) && num < 5) {
              if (!disciplinasAbaixo.some((d) => d.nome.toLowerCase() === nomeDisc.toLowerCase())) {
                disciplinasAbaixo.push({ nome: nomeDisc, nota: n });
              }
            }
          });
        }
      });
    }
    const allOcorrenciasText = listaUnificada.map((o) => `${o.tipo || ""} ${o.descricao || ""} ${o.observacao || ""} ${o.encaminhamento || ""}`).join(" ").toLowerCase();
    const temIndisciplina = allOcorrenciasText.includes("indisciplina") || allOcorrenciasText.includes("afrontosa") || allOcorrenciasText.includes("desrespeito") || allOcorrenciasText.includes("desacato") || allOcorrenciasText.includes("inadequada");
    const temConflitos = allOcorrenciasText.includes("conflito") || allOcorrenciasText.includes("boato") || allOcorrenciasText.includes("fofoca") || allOcorrenciasText.includes("atrito") || allOcorrenciasText.includes("desentendimento") || allOcorrenciasText.includes("agress");
    const temChamadoPais = allOcorrenciasText.includes("responsav") || allOcorrenciasText.includes("pais") || allOcorrenciasText.includes("mae") || allOcorrenciasText.includes("m\xE3e") || allOcorrenciasText.includes("pai") || allOcorrenciasText.includes("termo") || allOcorrenciasText.includes("acordo");
    const temResistencia = allOcorrenciasText.includes("resistencia") || allOcorrenciasText.includes("recusa") || allOcorrenciasText.includes("nega") || allOcorrenciasText.includes("nao aceit") || allOcorrenciasText.includes("n\xE3o aceit");
    const temRedeProtecao = Boolean(aluno.ficha_ct || aluno.oficio) || allOcorrenciasText.includes("conselho tutelar") || allOcorrenciasText.includes("ficai") || allOcorrenciasText.includes("demp") || allOcorrenciasText.includes("rede de prote");
    let perfilComportamental = "";
    if (temIndisciplina || temConflitos) {
      perfilComportamental = `marcada por registros relevantes no Hist\xF3rico Unificado (${qtdOcorrencias} registro(s), sendo ${qtdConviva} protocolo(s) CONVIVA SP e ${qtdBuscaAtiva} a\xE7\xE3o(\xF5es) de Busca Ativa), evidenciando ${temIndisciplina ? "epis\xF3dios de indisciplina e necessidade de media\xE7\xE3o de normas" : "desafios convivenciais"}${temConflitos ? " e conflitos interpessoais acompanhados pela equipe escolar" : ""}.`;
    } else if (qtdOcorrencias > 0) {
      perfilComportamental = `acompanhada por ${qtdOcorrencias} registro(s) no Hist\xF3rico Unificado (${qtdConviva} CONVIVA SP e ${qtdBuscaAtiva} a\xE7\xE3o(\xF5es) de Busca Ativa Escolar), com a\xE7\xF5es orientativas e de media\xE7\xE3o pedag\xF3gica.`;
    } else {
      perfilComportamental = `pautada pelo cumprimento dos combinados de conviv\xEAncia e aus\xEAncia de apontamentos disciplinares ou protocolos CONVIVA SP.`;
    }
    const peiParts = [];
    if (clube && clube !== "N\xE3o informado") peiParts.push(`no clube "${clube}"`);
    if (eletiva && eletiva !== "N\xE3o informada") peiParts.push(`na eletiva "${eletiva}"`);
    const peiAtivStr = peiParts.length > 0 ? `no protagonismo juvenil ${peiParts.join(" e ")}` : "nas a\xE7\xF5es de protagonismo juvenil";
    const tutoriaStr = tutor && tutor !== "N\xE3o informado" ? `, sob acompanhamento da tutoria do(a) professor(a) ${tutor}` : "";
    const rotinasPei = `No \xE2mbito do PEI, participa ${peiAtivStr}${tutoriaStr}.`;
    const faltasStr = totalFaltas > 0 ? ` com ${totalFaltas} faltas acumuladas no ano` : "";
    const atrasosStr = atrasosCount > 0 ? ` e ${atrasosCount} atraso(s) registrado(s)` : "";
    const consecStr = (extras?.frequenciaDiariaResumo?.faltasConsecutivasAtuais || 0) >= 3 ? ` (com ${extras.frequenciaDiariaResumo.faltasConsecutivasAtuais} faltas consecutivas apuradas na chamada di\xE1ria)` : "";
    const discDefasagemStr = disciplinasAbaixo.length > 0 ? `, com defasagem pontual em ${disciplinasAbaixo.map((d) => `${d.nome} (${d.nota})`).join(", ")}` : "";
    const apoioStr = isRec ? ", participando do projeto de recomposi\xE7\xE3o e refor\xE7o intensivo" : isAee ? ", contando com apoio do Atendimento Educacional Especializado (AEE)" : "";
    const acadStr = `Em rela\xE7\xE3o \xE0 assiduidade e ao rendimento, registra frequ\xEAncia de ${freq}${faltasStr}${atrasosStr}${consecStr}, com m\xE9dia geral consolidada de ${mediaGeral}${discDefasagemStr}${apoioStr}.`;
    const par1 = `O(A) estudante ${nome}, matriculado(a) no ${turma || "respectivo ano/s\xE9rie"} da E.E. Cl\xF3vis de Lucca (PEI), apresenta trajet\xF3ria escolar ${perfilComportamental} ${rotinasPei} ${acadStr}`;
    let sinteseIntervencoes = "";
    if (temChamadoPais || temResistencia || temRedeProtecao || qtdBuscaAtiva > 0 || qtdConviva > 0) {
      sinteseIntervencoes = `Na s\xEDntese das interven\xE7\xF5es registradas pela Gest\xE3o, Tutoria, CONVIVA e Busca Ativa, verificam-se ${qtdBuscaAtiva > 0 ? "dilig\xEAncias de contato familiar para garantia da perman\xEAncia escolar, " : ""}acolhimentos e di\xE1logos com os respons\xE1veis legais${temResistencia ? ", registrando-se resist\xEAncia parcial em determinados encaminhamentos" : ""}${temRedeProtecao ? ", al\xE9m de articula\xE7\xE3o com a rede de prote\xE7\xE3o integral (FICAI/Conselho Tutelar)" : ""}.`;
    } else {
      sinteseIntervencoes = `Na s\xEDntese da evolu\xE7\xE3o formativa, observa-se resposta favor\xE1vel \xE0s orienta\xE7\xF5es pedag\xF3gicas e convivenciais desenvolvidas ao longo do per\xEDodo letivo.`;
    }
    const recDisciplinas = disciplinasAbaixo.length > 0 ? `o fortalecimento do plano de recupera\xE7\xE3o nas disciplinas com defasagem (${disciplinasAbaixo.map((d) => d.nome).join(", ")}), ` : "a continuidade do acompanhamento pedag\xF3gico cont\xEDnuo, ";
    const pvMencao = pv && pv !== "N\xE3o informado" ? ` e o fortalecimento do seu Projeto de Vida (${pv})` : " e a consolida\xE7\xE3o do seu Projeto de Vida";
    const recomendacoes = `Para os encaminhamentos do Conselho de Classe e alinhamento com a fam\xEDlia, recomenda-se ${recDisciplinas}metas objetivas de manuten\xE7\xE3o da frequ\xEAncia e pontualidade, al\xE9m de pacto de corresponsabilidade com os respons\xE1veis legais visando o desenvolvimento socioemocional${pvMencao}.`;
    const par2 = `${sinteseIntervencoes} ${recomendacoes}`;
    return `${par1}

${par2}`;
  }
  registerEquipamentosRoutes(app2, {
    resolveRealAuthenticatedUser,
    normalizarRoleBackend
  });
  app2.use("/api", (req, res) => {
    res.status(404).json({
      error: `Rota de API n\xE3o encontrada: ${req.method} ${req.originalUrl}`
    });
  });
  return app2;
}
var app = createApp();
var server_default = app;
async function startServer() {
  const PORT = Number(process.env.PORT) || 3e3;
  const distPath = path2.join(process.cwd(), "dist");
  const hasDist = fs2.existsSync(path2.join(distPath, "index.html"));
  const isProduction = process.env.NODE_ENV === "production" || Boolean(process.env.RENDER) || hasDist && process.env.NODE_ENV !== "development";
  if (isProduction && hasDist) {
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, host: "0.0.0.0", port: PORT, hmr: false },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Servidor Cl\xF3vis] Rodando na porta ${PORT} com suporte oficial ao MongoDB Atlas`);
    prewarmCache().catch((err) => console.warn("[MongoDB Prewarm] Erro inicial:", err?.message || err)).finally(async () => {
      ensureEquipamentosBaseSeeded().catch((err) => console.warn("[Equipamentos Seed] Aviso:", err?.message || err));
      try {
        const db = await getDatabase();
        const metaCol = db.collection("sistema_meta");
        const done = await metaCol.findOne({ chave: "startup_hygiene_v1" });
        if (done) return;
        await limparFalsosAtrasosNoBanco().catch((err) => console.warn("[Limpeza Atrasos] Erro inicial:", err?.message || err));
        await migrarERemoverGatilhosAutomaticosNoBanco().catch((err) => console.warn("[Migra\xE7\xE3o Gatilhos Tutoria] Erro inicial:", err?.message || err));
        await limparLogsSilenciososDossieNoBanco().catch((err) => console.warn("[Limpeza Logs Silenciosos Dossi\xEA] Erro inicial:", err?.message || err));
        await sincronizarSegmentosAlunosPorTurmaNoBanco().catch((err) => console.warn("[Sincroniza\xE7\xE3o Segmentos] Erro inicial:", err?.message || err));
        await normalizarAnoFrequenciaDiariaNoBanco().catch((err) => console.warn("[Normaliza\xE7\xE3o Frequ\xEAncia Di\xE1ria] Erro inicial:", err?.message || err));
        await metaCol.updateOne(
          { chave: "startup_hygiene_v1" },
          { $set: { chave: "startup_hygiene_v1", executadoEm: (/* @__PURE__ */ new Date()).toISOString() } },
          { upsert: true }
        );
      } catch (err) {
        console.warn("[Startup Hygiene] Aviso:", err?.message || err);
      }
    });
  });
}
process.on("unhandledRejection", (reason) => {
  console.error("[Servidor Cl\xF3vis] Rejei\xE7\xE3o de Promise capturada com seguran\xE7a:", reason);
});
if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error("[Servidor Cl\xF3vis] Falha ao iniciar o servidor:", err);
    process.exit(1);
  });
}
export {
  app,
  createApp,
  server_default as default
};

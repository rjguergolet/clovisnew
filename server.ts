import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
import compression from 'compression';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ObjectId } from 'mongodb';

let cachedPdfParseModule: any | null | undefined = undefined;

async function loadPdfParseModule(): Promise<any | null> {
  if (cachedPdfParseModule !== undefined) {
    return cachedPdfParseModule;
  }
  try {
    // Evita falha de pdfjs-dist ao procurar @napi-rs/canvas em ambientes Serverless (Vercel)
    const g = globalThis as any;
    if (typeof g.DOMMatrix === 'undefined') {
      g.DOMMatrix = class DOMMatrixPolyfill {
        a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
        constructor(init?: number[]) {
          if (Array.isArray(init) && init.length >= 6) {
            [this.a, this.b, this.c, this.d, this.e, this.f] = init;
          }
        }
      };
    }
    if (typeof g.ImageData === 'undefined') {
      g.ImageData = class ImageDataPolyfill {
        width: number;
        height: number;
        data: Uint8ClampedArray;
        constructor(width = 0, height = 0) {
          this.width = width;
          this.height = height;
          this.data = new Uint8ClampedArray(width * height * 4);
        }
      };
    }
    if (typeof g.Path2D === 'undefined') {
      g.Path2D = class Path2DPolyfill {};
    }

    cachedPdfParseModule = await import('pdf-parse');
    return cachedPdfParseModule;
  } catch (err: any) {
    console.warn('[PDF Parser] Módulo pdf-parse/pdfjs-dist indisponível neste ambiente:', err?.message || err);
    cachedPdfParseModule = null;
    return null;
  }
}

async function extractPdfTextFromBuffer(buffer: Buffer): Promise<string> {
  const pdfParseModule = await loadPdfParseModule();
  if (!pdfParseModule) {
    return '';
  }

  const pdfParse = (pdfParseModule as any).default || pdfParseModule;
  const PDFClass = (pdfParseModule as any).PDFParse || (pdfParseModule as any).default?.PDFParse;

  if (PDFClass) {
    const standardFontDir = path.join(process.cwd(), 'node_modules', 'pdfjs-dist', 'standard_fonts');
    const standardFontDataUrl = fs.existsSync(standardFontDir) ? `${standardFontDir}${path.sep}` : undefined;
    const uint8 = new Uint8Array(buffer);
    const parser = new PDFClass({
      data: uint8,
      ...(standardFontDataUrl ? { standardFontDataUrl } : {}),
      useSystemFonts: true
    });
    try {
      await parser.load();
      const pdfData = await parser.getText();
      return typeof pdfData === 'string' ? pdfData : (pdfData?.text || '');
    } catch (err: any) {
      console.warn('[PDF Parser] Falha ao extrair texto com PDFParse:', err?.message || err);
      return '';
    } finally {
      if (typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }
  }

  if (typeof pdfParse === 'function') {
    try {
      const pdfData = await pdfParse(buffer);
      return pdfData?.text || '';
    } catch (err: any) {
      console.warn('[PDF Parser] Falha ao extrair texto com pdf-parse:', err?.message || err);
      return '';
    }
  }

  return '';
}
import { AsyncLocalStorage } from 'node:async_hooks';
import { getDatabase, pingDatabase, getDocs, getDoc, getDocFresh, setDoc, addDoc, updateDoc, deleteDoc, countDocs, executeBatch, prewarmCache, formatMongoDoc, searchAlunosInDb, resolveCollectionName, getCollectionAliases, registerDbChangeListener, buildDocumentQuery, invalidateCollectionCache, isCollectionCached, patchCollectionCacheItem, removeCollectionCacheItem } from './src/server/mongodb.ts';
import { registerEquipamentosRoutes, ensureEquipamentosBaseSeeded } from './src/server/equipamentosRoutes.ts';
import { registerRadarComportamentalRoutes } from './src/server/radarComportamentalRoutes.ts';
import { parseBoletimSEDText, limparNomeDisciplina, mesclarDisciplinaBoletim } from './src/modules/boletimPdfParser.ts';
import { parseRelatorioFrequenciaSED, normalizarNomeTurmaSED, normalizarRaSED } from './src/modules/frequenciaSedPdfParser.ts';
import {
  parseMapaoConselhoText,
  gerarChaveTurmaBimestre,
  gerarChaveAlunoConselho,
  normalizarTextoComparacao,
  normalizarTurmaMapao,
  gerarChaveTurma,
  construirConselhoTurmasDeBoletinsAlunos,
  mesclarAlunosFinalCom4B,
  DELIBERACAO_LABELS,
  RESULTADO_FINAL_LABELS
} from './src/modules/mapaoConselhoParser.ts';
import { getTipoAtaConfig } from './src/modules/atasTiposConfig.ts';
import { buildHorariosPeiIntegrationPayload } from './src/modules/horarioIntegracao.ts';
import {
  BIMESTRES_OFICIAIS_2026,
  MARCOS_OFICIAIS_CALENDARIO_2026,
  normalizarBimestres2026,
  normalizarBimestresDoAno,
  normalizarDiaSemanaParaChave,
  obterBimestresPadraoPorAno,
  obterMarcosCalendarioPorAno
} from './src/modules/calendarioEscolar2026.ts';
import { formatarSerieExibicao } from './src/modules/documentosTypes.ts';

function findEnvValueInsensitive(names: string[]): string {
  for (const name of names) {
    const direct = process.env[name];
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
  }
  const wanted = new Set(names.map((n) => n.toUpperCase()));
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string' && value.trim() && wanted.has(key.trim().toUpperCase())) {
      return value.trim();
    }
  }
  return '';
}

function getAuthSecret(): string {
  const explicit = findEnvValueInsensitive(['SESSION_SECRET', 'AUTH_SECRET', 'JWT_SECRET']);
  if (explicit) return explicit;
  // Derivação determinística via HMAC-SHA256 sobre MONGODB_URI (segredo privado do servidor)
  // evita bloqueio de login em ambientes serverless caso SESSION_SECRET ainda não tenha propagado.
  const mongoUri = findEnvValueInsensitive(['MONGODB_URI']);
  if (mongoUri) {
    return crypto.createHmac('sha256', mongoUri).update('clovis-session-signing-key-v1').digest('hex');
  }
  return '';
}

let sharedGeminiClient: GoogleGenAI | null = null;
let sharedGeminiApiKey = '';

function getGeminiApiKey(): string {
  return String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.API_KEY || '').trim();
}

const geminiModelCooldownUntil = new Map<string, number>();
const geminiModelQuotaUntil = new Map<string, number>();

function isGeminiQuotaError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const raw = String(err?.message || err || '');
  const lower = raw.toLowerCase();
  return (
    status === 429 ||
    raw.includes('"code":429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  );
}

function isGeminiDailyQuotaError(err: any): boolean {
  const raw = String(err?.message || err || '');
  const lower = raw.toLowerCase();
  return (
    isGeminiQuotaError(err) &&
    (lower.includes('per day') ||
      lower.includes('free_tier_requests') ||
      lower.includes('daily') ||
      /retry in \d+h/i.test(raw))
  );
}

function getSharedGeminiClient(): GoogleGenAI | null {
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
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return sharedGeminiClient;
}

function isTransientGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const raw = String(err?.message || err || '').toLowerCase();
  return (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    raw.includes('"code":503') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('try again later') ||
    raw.includes('timeout') ||
    raw.includes('econnreset') ||
    raw.includes('etimedout') ||
    raw.includes('fetch failed')
  );
}

function markGeminiModelCooldown(model: string, durationMs: number) {
  geminiModelCooldownUntil.set(model, Date.now() + durationMs);
}

function markGeminiModelQuotaExhausted(model: string, err?: any) {
  const durationMs = isGeminiDailyQuotaError(err) ? 30 * 60 * 1000 : 75 * 1000;
  geminiModelQuotaUntil.set(model, Date.now() + durationMs);
  geminiModelCooldownUntil.set(model, Date.now() + durationMs);
}

function clearGeminiModelHealth(model: string) {
  geminiModelCooldownUntil.delete(model);
  geminiModelQuotaUntil.delete(model);
}

function sortCandidatesByHealth<T extends { model: string }>(
  candidates: T[],
  options?: { skipQuotaExhausted?: boolean }
): T[] {
  const now = Date.now();
  const skipQuota = options?.skipQuotaExhausted !== false;
  const naoExauridos = candidates.filter(c => (geminiModelQuotaUntil.get(c.model) || 0) <= now);
  const pool = skipQuota && naoExauridos.length > 0 ? naoExauridos : candidates;
  const saudaveis = pool.filter(c => (geminiModelCooldownUntil.get(c.model) || 0) <= now);
  const emCooldown = pool
    .filter(c => (geminiModelCooldownUntil.get(c.model) || 0) > now)
    .sort((a, b) => (geminiModelCooldownUntil.get(a.model) || 0) - (geminiModelCooldownUntil.get(b.model) || 0));
  return [...saudaveis, ...emCooldown];
}

function withGeminiTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  // Evita unhandledRejection caso a promise original rejeite depois que o timeout já venceu o race
  promise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout de ${Math.round(ms / 1000)}s no modelo ${label}`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}


function normalizarRoleBackend(rawRole?: any): string {
  if (!rawRole) return 'PROFESSOR';
  const str = String(rawRole).trim().toUpperCase();
  const strSemAcento = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (
    strSemAcento === 'SUPERVISOR_ENSINO' ||
    strSemAcento === 'SUPERVISOR DE ENSINO' ||
    strSemAcento === 'SUPERVISOR' ||
    strSemAcento.includes('SUPERVISOR') ||
    strSemAcento.includes('SUPERVISAO')
  ) {
    return 'SUPERVISOR_ENSINO';
  }
  if (str === 'SENIOR_GOE' || str === 'SÊNIOR/GOE' || str === 'SENIOR/GOE' || str === 'GOE' || str === 'SÊNIOR' || str === 'SENIOR' || str.includes('SENIOR') || str.includes('SÊNIOR') || /\bGOE\b/.test(str) || str === 'EXTENDIDO' || str === 'ESTENDIDO' || str.includes('EXTENDIDO') || str.includes('ESTENDIDO')) return 'SENIOR_GOE';
  if (str === 'DIRETOR' || str === 'DIREÇÃO' || str === 'DIRECAO' || str === 'ADMIN') return 'DIRETOR';
  if (str.includes('VICE') || str === 'VICE_DIRETOR' || str === 'VICE-DIRETOR') return 'VICE_DIRETOR';
  if (str.includes('CGPG') || str.includes('COORDENA') || str.includes('CGPCG')) return 'CGPG';
  if (str.includes('SECRETARIA')) return 'SECRETARIA';
  if (str === 'PAAC' || str === 'PROFESSOR_PAAC' || str.includes('PAAC')) return 'PAAC';
  if (strSemAcento === 'PROF_AEE' || strSemAcento === 'PROFESSOR_AEE' || /\bAEE\b/.test(strSemAcento) || strSemAcento.includes('PROF_AEE') || strSemAcento.includes('PROF AEE')) return 'PROF_AEE';
  if (strSemAcento === 'PROF_RECOMPOSICAO' || strSemAcento === 'PROFESSOR_RECOMPOSICAO' || strSemAcento.includes('RECOMPOS')) return 'PROF_RECOMPOSICAO';
  if (str.includes('PROFESSOR') || str.includes('TUTOR') || str.includes('DOCENTE')) return 'PROFESSOR';
  if (str.includes('DIRETOR')) return 'DIRETOR';
  return 'PROFESSOR';
}

function isCategoriaAtrasoEstrita(oc: any): boolean {
  if (!oc || typeof oc !== 'object') return false;
  if (String(oc.origem || '').trim().toUpperCase() === 'ATA_ESCOLAR') return false;
  const tipo = String(oc.tipo || '').trim().toUpperCase();
  const cat = String(oc.categoria || '').trim().toUpperCase();
  if (
    oc.isDispensa === true ||
    tipo.includes('DISPENSA') ||
    cat.includes('DISPENSA') ||
    tipo.includes('AFASTAMENTO') ||
    cat.includes('AFASTAMENTO')
  ) {
    return false;
  }
  if (tipo || cat) {
    return tipo.includes('ATRASO') || cat.includes('ATRASO');
  }
  return oc.isAtraso === true;
}

function sanitizarObjetoOcorrenciaAtraso(oc: any): any {
  if (!oc || typeof oc !== 'object') return oc;
  const { id: _ignId, _id: _ignUnder, ...rest } = oc;
  const tipo = String(rest.tipo || '').trim().toUpperCase();
  const cat = String(rest.categoria || '').trim().toUpperCase();
  const isDisp =
    rest.isDispensa === true ||
    tipo.includes('DISPENSA') ||
    cat.includes('DISPENSA') ||
    tipo.includes('AFASTAMENTO') ||
    cat.includes('AFASTAMENTO');
  const isAta = String(rest.origem || '').trim().toUpperCase() === 'ATA_ESCOLAR';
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

function inferirSegmentoPorTurma(turma: any): '' | 'ENSINO FUNDAMENTAL' | 'ENSINO MÉDIO' {
  const turmaTrim = String(turma || '').trim();
  if (!turmaTrim) return '';
  if (/^[6789]/.test(turmaTrim)) return 'ENSINO FUNDAMENTAL';
  if (/^[123]/.test(turmaTrim)) return 'ENSINO MÉDIO';
  return '';
}

function normalizarPayloadAtrasoDb(collection: string, data: Record<string, any>): Record<string, any> {
  if (!data || typeof data !== 'object') return data;
  const realCol = resolveCollectionName(collection);
  if (realCol === 'ocorrencias' || realCol === 'registros') {
    const tipo = String(data.tipo || '').trim().toUpperCase();
    const cat = String(data.categoria || '').trim().toUpperCase();
    const isDisp =
      data.isDispensa === true ||
      tipo.includes('DISPENSA') ||
      cat.includes('DISPENSA') ||
      tipo.includes('AFASTAMENTO') ||
      cat.includes('AFASTAMENTO');
    const isAta = String(data.origem || '').trim().toUpperCase() === 'ATA_ESCOLAR';
    if (tipo || cat || isDisp || isAta) {
      const isAtr = isCategoriaAtrasoEstrita(data);
      data.isAtraso = isAtr;
      if (!isAtr) {
        data.horaRealAtraso = '';
        data.horarioAtraso = '';
      }
    }
  } else if (realCol === 'alunos') {
    if (data.turma !== undefined) {
      const segAuto = inferirSegmentoPorTurma(data.turma);
      if (segAuto) {
        data.segmento = segAuto;
      }
    }
    if (Array.isArray(data.ocorrencias)) {
      data.ocorrencias = data.ocorrencias.map(sanitizarObjetoOcorrenciaAtraso);
    } else if (data.ocorrencias && typeof data.ocorrencias === 'object' && data.ocorrencias.__arrayUnion === true && Array.isArray(data.ocorrencias.elements)) {
      data.ocorrencias = {
        ...data.ocorrencias,
        elements: data.ocorrencias.elements.map(sanitizarObjetoOcorrenciaAtraso)
      };
    }
  }
  return data;
}

function limparSufixoChegadaSintetico(texto: any, horaStored: string): string {
  const str = String(texto || '');
  if (!str || !horaStored) return str;
  const esc = horaStored.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return str.replace(new RegExp(`\\s*\\(chegada\\s+[àa]s\\s+${esc}\\)\\s*$`, 'i'), '').trim();
}

async function limparFalsosAtrasosNoBanco(): Promise<{
  ocorrenciasLimpas: number;
  itensEmbutidosLimpos: number;
  alunosAtualizados: number;
}> {
  const db = await getDatabase();
  const nowIso = new Date().toISOString();
  let ocorrenciasLimpas = 0;
  let itensEmbutidosLimpos = 0;
  let alunosAtualizados = 0;

  const temFalsoFlagAtraso = (item: any): boolean => {
    if (!item || typeof item !== 'object') return false;
    const temMarcaAtraso =
      item.isAtraso === true ||
      Boolean(String(item.horaRealAtraso || '').trim()) ||
      Boolean(String(item.horarioAtraso || '').trim());
    if (!temMarcaAtraso) return false;
    const tipo = String(item.tipo || '').trim().toUpperCase();
    const cat = String(item.categoria || '').trim().toUpperCase();
    const isDisp =
      item.isDispensa === true ||
      tipo.includes('DISPENSA') ||
      cat.includes('DISPENSA') ||
      tipo.includes('AFASTAMENTO') ||
      cat.includes('AFASTAMENTO');
    const isAta = String(item.origem || '').trim().toUpperCase() === 'ATA_ESCOLAR';
    if (!tipo && !cat && !isDisp && !isAta) return false;
    return !isCategoriaAtrasoEstrita(item);
  };

  // 1. Limpar documentos na coleção top-level 'ocorrencias'
  const colOcorrencias = db.collection('ocorrencias');
  const candidatosOc = await colOcorrencias.find({
    $or: [
      { isAtraso: true },
      { horaRealAtraso: { $exists: true, $nin: ['', null] } },
      { horarioAtraso: { $exists: true, $nin: ['', null] } }
    ]
  }).toArray();

  for (const docItem of candidatosOc) {
    if (!temFalsoFlagAtraso(docItem)) continue;
    const horaStored = String(docItem.horaRealAtraso || docItem.horarioAtraso || '').trim();
    const setFields: Record<string, any> = {
      isAtraso: false,
      atualizadoEm: nowIso
    };
    if (horaStored) {
      if (typeof docItem.descricao === 'string' && docItem.descricao) {
        const cleanedDesc = limparSufixoChegadaSintetico(docItem.descricao, horaStored);
        if (cleanedDesc !== docItem.descricao) setFields.descricao = cleanedDesc;
      }
      if (typeof docItem.observacao === 'string' && docItem.observacao) {
        const cleanedObs = limparSufixoChegadaSintetico(docItem.observacao, horaStored);
        if (cleanedObs !== docItem.observacao) setFields.observacao = cleanedObs;
      }
    }
    await colOcorrencias.updateOne(
      { _id: docItem._id },
      { $set: setFields, $unset: { horaRealAtraso: '', horarioAtraso: '' } }
    );
    ocorrenciasLimpas++;
  }

  // 2. Limpar arrays embutidos (ocorrencias / registros) na coleção 'alunos'
  const colAlunos = db.collection('alunos');
  const candidatosAlunos = await colAlunos.find({
    $or: [
      { 'ocorrencias.isAtraso': true },
      { 'ocorrencias.horaRealAtraso': { $exists: true, $nin: ['', null] } },
      { 'ocorrencias.horarioAtraso': { $exists: true, $nin: ['', null] } },
      { 'registros.isAtraso': true },
      { 'registros.horaRealAtraso': { $exists: true, $nin: ['', null] } },
      { 'registros.horarioAtraso': { $exists: true, $nin: ['', null] } }
    ]
  }).toArray();

  for (const al of candidatosAlunos) {
    let alterouAluno = false;
    const updateAlunoSet: Record<string, any> = { atualizadoEm: nowIso };

    const limparArrayEmb = (arr: any[]): any[] => {
      return arr.map((el: any) => {
        if (!el || typeof el !== 'object') return el;
        const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
        if (temFalsoFlagAtraso(cleanEl)) {
          alterouAluno = true;
          itensEmbutidosLimpos++;
          const horaStored = String(cleanEl.horaRealAtraso || cleanEl.horarioAtraso || '').trim();
          cleanEl.isAtraso = false;
          delete cleanEl.horaRealAtraso;
          delete cleanEl.horarioAtraso;
          if (horaStored) {
            if (typeof cleanEl.descricao === 'string' && cleanEl.descricao) {
              cleanEl.descricao = limparSufixoChegadaSintetico(cleanEl.descricao, horaStored);
            }
            if (typeof cleanEl.observacao === 'string' && cleanEl.observacao) {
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
      `[Limpeza Atrasos] Concluída: ${ocorrenciasLimpas} ocorrência(s) e ${itensEmbutidosLimpos} item(ns) em ${alunosAtualizados} aluno(s) removidos da categoria Atraso.`
    );
  }
  return { ocorrenciasLimpas, itensEmbutidosLimpos, alunosAtualizados };
}

function isGatilhoAutomaticoDoc(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  if (item.gatilhoAutomaticoAtraso === true || item.gatilhoAutomatico === true) return true;
  const orig = String(item.origem || '').trim().toUpperCase();
  if (orig === 'SISTEMA_PONTUALIDADE' || orig === 'SISTEMA_AUTOMATICO') return true;
  const desc = String(item.descricao || '');
  const tit = String(item.titulo || '');
  return (
    /\[GATILHO\s+AUTOM[ÁA]TICO/i.test(desc) ||
    /\[GATILHO\s+AUTOM[ÁA]TICO/i.test(tit) ||
    /PAUTA\s+OBRIGAT[ÓO]RIA\s+(?:DE\s+TUTORIA|NA\s+SESS[ÃA]O)/i.test(`${tit} ${desc}`)
  );
}

function isLogSilenciosoDocumentoDoc(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  const tipo = String(item.tipo || '').trim().toUpperCase();
  const origem = String(item.origem || '').trim().toUpperCase();
  const desc = String(item.descricao || '');
  return (
    (tipo === 'EMISSÃO DE DOCUMENTO' || tipo === 'EMISSAO DE DOCUMENTO' || origem === 'SECRETARIA') &&
    /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(desc)
  );
}

function isRegistroAutomaticoDossieDoc(item: any): boolean {
  return isGatilhoAutomaticoDoc(item) || isLogSilenciosoDocumentoDoc(item);
}

function extrairDadosGatilho(item: any, alunoFallback?: any): {
  ra: string;
  nomeAluno: string;
  turma: string;
  tutorResponsavel: string;
  qtdAtrasos: number;
  mesReferencia: string;
  mensagem: string;
  data: string;
} {
  const desc = String(item?.descricao || '');
  const tit = String(item?.titulo || '');
  const ra = String(item?.ra || alunoFallback?.ra || alunoFallback?.id || '').trim();
  const nomeAluno = String(item?.nomeAluno || alunoFallback?.nome || 'ESTUDANTE').trim().toUpperCase();
  const turma = String(item?.turma || alunoFallback?.turma || '').trim().toUpperCase();

  let tutorResponsavel = String(item?.tutorResponsavel || alunoFallback?.tutor || alunoFallback?.tutor_2027 || alunoFallback?.tutor_2026 || '').trim();
  if (!tutorResponsavel || tutorResponsavel.toUpperCase() === 'TUTORIA PEI') {
    const matchTutor = desc.match(/TUTORIA\s*\(([^)]+)\)/i);
    if (matchTutor && matchTutor[1]) {
      tutorResponsavel = matchTutor[1].trim();
    } else if (alunoFallback?.tutor || alunoFallback?.tutor_2027 || alunoFallback?.tutor_2026) {
      tutorResponsavel = String(alunoFallback.tutor || alunoFallback.tutor_2027 || alunoFallback.tutor_2026).trim();
    } else {
      tutorResponsavel = 'Tutoria PEI';
    }
  }

  let qtdAtrasos = Number(item?.qtdAtrasosGatilho || item?.qtdAtrasos || 0);
  if (!qtdAtrasos || isNaN(qtdAtrasos)) {
    const matchQtd = `${tit} ${desc}`.match(/(\d+)\s*ATRASO/i);
    qtdAtrasos = matchQtd ? parseInt(matchQtd[1], 10) : 3;
  }

  let mesReferencia = String(item?.mesReferenciaGatilho || item?.mesReferencia || '').trim();
  if (!mesReferencia) {
    const matchMes = desc.match(/(\d{4}-\d{2})/);
    if (matchMes) {
      mesReferencia = matchMes[1];
    } else if (item?.data) {
      const dt = new Date(item.data);
      if (!isNaN(dt.getTime())) {
        mesReferencia = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      }
    }
  }
  if (!mesReferencia) {
    const agora = new Date();
    mesReferencia = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
  }

  const data = String(item?.data || item?.criadoEm || new Date().toISOString());
  const mensagem = `Estudante atingiu ${qtdAtrasos} atrasos no mês (${mesReferencia}). Realizar acompanhamento de pontualidade na sessão semanal de Tutoria e providenciar ciência do Termo de Frequência.`;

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

async function migrarERemoverGatilhosAutomaticosNoBanco(): Promise<{
  ocorrenciasRemovidas: number;
  embutidosRemovidos: number;
  alunosAtualizados: number;
  notificacoesCriadas: number;
}> {
  const db = await getDatabase();
  const colOcorrencias = db.collection('ocorrencias');
  const colAlunos = db.collection('alunos');
  const colNotifTutor = db.collection('notificacoes_tutor');
  const nowIso = new Date().toISOString();

  let ocorrenciasRemovidas = 0;
  let embutidosRemovidos = 0;
  let alunosAtualizados = 0;
  let notificacoesCriadas = 0;

  // Mapa para lookup rápido do aluno pelo RA e deduplicação de notificações
  const alunosDocs = await colAlunos.find({}, {
    projection: { ra: 1, id: 1, nome: 1, turma: 1, tutor: 1, tutor_2026: 1, tutor_2027: 1 }
  }).toArray();
  const alunoPorRa = new Map<string, any>();
  for (const a of alunosDocs) {
    const r = String(a.ra || a.id || '').trim();
    const rClean = r.replace(/\D/g, '');
    if (r) alunoPorRa.set(r, a);
    if (rClean) alunoPorRa.set(rClean, a);
  }

  const existingNotifs = await colNotifTutor.find({}).toArray();
  const notifKeys = new Set<string>();
  for (const n of existingNotifs) {
    const rClean = String(n.ra || '').replace(/\D/g, '') || String(n.ra || '').trim();
    notifKeys.add(`${rClean}|${String(n.mesReferencia || '')}|${Number(n.qtdAtrasos || 3)}`);
  }

  const garantirNotificacaoTutor = async (item: any, alunoFallback?: any) => {
    const dados = extrairDadosGatilho(item, alunoFallback);
    if (!dados.ra) return;
    const rClean = dados.ra.replace(/\D/g, '') || dados.ra;
    const key = `${rClean}|${dados.mesReferencia}|${dados.qtdAtrasos}`;
    if (notifKeys.has(key)) return;
    notifKeys.add(key);

    // REGRA CRÍTICA (AGENTS.md / GEMINI.md): NUNCA incluir id ou _id no documento enviado ao banco
    await colNotifTutor.insertOne({
      ra: dados.ra,
      nomeAluno: dados.nomeAluno,
      turma: dados.turma,
      tutorResponsavel: dados.tutorResponsavel,
      tipoNotificacao: 'GATILHO_ATRASOS_TUTORIA',
      titulo: `Pauta de Tutoria — ${dados.qtdAtrasos} atrasos no mês (${dados.mesReferencia})`,
      mensagem: dados.mensagem,
      qtdAtrasos: dados.qtdAtrasos,
      mesReferencia: dados.mesReferencia,
      atendida: false,
      status: 'PENDENTE',
      atendidaPor: '',
      atendidaEm: '',
      observacaoAtendimento: '',
      data: dados.data,
      criadoEm: dados.data,
      atualizadoEm: nowIso,
      origem: 'SISTEMA_PONTUALIDADE'
    });
    notificacoesCriadas++;
  };

  // 1. Remover documentos de gatilho automático da coleção 'ocorrencias'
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
    const rStr = String(docItem.ra || '').trim();
    const alRef = alunoPorRa.get(rStr) || alunoPorRa.get(rStr.replace(/\D/g, ''));
    await garantirNotificacaoTutor(docItem, alRef);
    await colOcorrencias.deleteOne({ _id: docItem._id });
    ocorrenciasRemovidas++;
  }

  // 2. Remover gatilhos embutidos e linhas sintéticas de acoes_2026 em 'alunos'
  const alunosComGatilho = await colAlunos.find({
    $or: [
      { 'ocorrencias.gatilhoAutomaticoAtraso': true },
      { 'ocorrencias.descricao': /\[GATILHO\s+AUTOM[ÁA]TICO/i },
      { 'ocorrencias.titulo': /PAUTA\s+OBRIGAT[ÓO]RIA\s+DE\s+TUTORIA/i },
      { 'registros.gatilhoAutomaticoAtraso': true },
      { 'registros.descricao': /\[GATILHO\s+AUTOM[ÁA]TICO/i },
      { acoes_2026: /GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i },
      { pautaTutoriaObrigatoriaPendente: true },
      { ultimoGatilhoAtrasosMes: { $exists: true } }
    ]
  }).toArray();

  for (const al of alunosComGatilho) {
    let alterou = false;
    const setFields: Record<string, any> = { atualizadoEm: nowIso };

    if (Array.isArray(al.ocorrencias)) {
      const filtradas: any[] = [];
      for (const el of al.ocorrencias) {
        if (isGatilhoAutomaticoDoc(el)) {
          await garantirNotificacaoTutor(el, al);
          embutidosRemovidos++;
          alterou = true;
        } else if (el && typeof el === 'object') {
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
      const filtradosReg: any[] = [];
      let alterouReg = false;
      for (const el of al.registros) {
        if (isGatilhoAutomaticoDoc(el)) {
          await garantirNotificacaoTutor(el, al);
          embutidosRemovidos++;
          alterou = true;
          alterouReg = true;
        } else if (el && typeof el === 'object') {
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

    if (typeof al.acoes_2026 === 'string' && /GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i.test(al.acoes_2026)) {
      const linhasLimpas = al.acoes_2026
        .split('\n')
        .filter((linha: string) => !/GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i.test(linha))
        .join('\n')
        .trim();
      setFields.acoes_2026 = linhasLimpas;
      alterou = true;
    }

    const unsetFields: Record<string, any> = {};
    if (al.pautaTutoriaObrigatoriaPendente !== undefined) {
      unsetFields.pautaTutoriaObrigatoriaPendente = '';
      alterou = true;
    }
    if (al.ultimoGatilhoAtrasosMes !== undefined) {
      unsetFields.ultimoGatilhoAtrasosMes = '';
      alterou = true;
    }

    if (alterou) {
      const updateOp: Record<string, any> = { $set: setFields };
      if (Object.keys(unsetFields).length > 0) {
        updateOp.$unset = unsetFields;
      }
      await colAlunos.updateOne({ _id: al._id }, updateOp);
      alunosAtualizados++;
    }
  }

  if (ocorrenciasRemovidas > 0 || embutidosRemovidos > 0 || alunosAtualizados > 0 || notificacoesCriadas > 0) {
    console.log(
      `[Migração Gatilhos Tutoria] ${ocorrenciasRemovidas} ocorrência(s) removida(s), ${embutidosRemovidos} embutido(s) removido(s) em ${alunosAtualizados} aluno(s), ${notificacoesCriadas} notificação(ões) criada(s) em notificacoes_tutor.`
    );
  }

  return { ocorrenciasRemovidas, embutidosRemovidos, alunosAtualizados, notificacoesCriadas };
}

async function limparLogsSilenciososDossieNoBanco(): Promise<{
  ocorrenciasRemovidas: number;
  embutidosRemovidos: number;
  alunosAtualizados: number;
}> {
  const db = await getDatabase();
  const colOcorrencias = db.collection('ocorrencias');
  const colAlunos = db.collection('alunos');
  const nowIso = new Date().toISOString();

  let ocorrenciasRemovidas = 0;
  let embutidosRemovidos = 0;
  let alunosAtualizados = 0;

  // 1. Remover logs silenciosos de emissão de documentos da coleção 'ocorrencias'
  const logsTop = await colOcorrencias.find({
    $and: [
      { $or: [{ tipo: 'Emissão de Documento' }, { origem: 'SECRETARIA' }] },
      { descricao: /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i }
    ]
  }).toArray();

  for (const docItem of logsTop) {
    if (!isLogSilenciosoDocumentoDoc(docItem)) continue;
    await colOcorrencias.deleteOne({ _id: docItem._id });
    ocorrenciasRemovidas++;
  }

  // 2. Remover logs silenciosos embutidos em alunos.ocorrencias / registros e linhas em acoes_2026
  const alunosComLogs = await colAlunos.find({
    $or: [
      { 'ocorrencias.tipo': 'Emissão de Documento' },
      { 'ocorrencias.descricao': /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i },
      { 'registros.tipo': 'Emissão de Documento' },
      { 'registros.descricao': /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i },
      { acoes_2026: /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i }
    ]
  }).toArray();

  for (const al of alunosComLogs) {
    let alterou = false;
    const setFields: Record<string, any> = { atualizadoEm: nowIso };

    if (Array.isArray(al.ocorrencias)) {
      const filtradas: any[] = [];
      let remOc = false;
      for (const el of al.ocorrencias) {
        if (isLogSilenciosoDocumentoDoc(el)) {
          embutidosRemovidos++;
          alterou = true;
          remOc = true;
        } else if (el && typeof el === 'object') {
          const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
          filtradas.push(cleanEl);
        } else {
          filtradas.push(el);
        }
      }
      if (remOc) setFields.ocorrencias = filtradas;
    }

    if (Array.isArray(al.registros)) {
      const filtradosReg: any[] = [];
      let remReg = false;
      for (const el of al.registros) {
        if (isLogSilenciosoDocumentoDoc(el)) {
          embutidosRemovidos++;
          alterou = true;
          remReg = true;
        } else if (el && typeof el === 'object') {
          const { id: _ignId, _id: _ignUnder, ...cleanEl } = el;
          filtradosReg.push(cleanEl);
        } else {
          filtradosReg.push(el);
        }
      }
      if (remReg) setFields.registros = filtradosReg;
    }

    if (typeof al.acoes_2026 === 'string' && /emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(al.acoes_2026)) {
      const linhasLimpas = al.acoes_2026
        .split('\n')
        .filter((linha: string) => !/emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(linha))
        .join('\n')
        .trim();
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
      `[Limpeza Logs Silenciosos Dossiê] ${ocorrenciasRemovidas} ocorrência(s) e ${embutidosRemovidos} embutido(s) em ${alunosAtualizados} aluno(s) removidos.`
    );
  }

  return { ocorrenciasRemovidas, embutidosRemovidos, alunosAtualizados };
}

async function sincronizarSegmentosAlunosPorTurmaNoBanco(): Promise<{
  alunosAtualizados: number;
  ensinoFundamental: number;
  ensinoMedio: number;
}> {
  const db = await getDatabase();
  const colAlunos = db.collection('alunos');
  const docs = await colAlunos
    .find({}, { projection: { _id: 1, turma: 1, segmento: 1 } })
    .toArray();

  const bulkOps: any[] = [];
  let ensinoFundamental = 0;
  let ensinoMedio = 0;

  for (const a of docs) {
    const segAuto = inferirSegmentoPorTurma(a.turma);
    if (!segAuto) continue;
    const segAtual = String(a.segmento || '').trim().toUpperCase();
    if (segAtual !== segAuto) {
      bulkOps.push({
        updateOne: {
          filter: { _id: a._id },
          update: { $set: { segmento: segAuto } }
        }
      });
      if (segAuto === 'ENSINO FUNDAMENTAL') ensinoFundamental++;
      else ensinoMedio++;
    }
  }

  if (bulkOps.length > 0) {
    await colAlunos.bulkWrite(bulkOps, { ordered: false });
    console.log(
      `[Sincronização Segmentos] ${bulkOps.length} aluno(s) classificado(s) automaticamente pela Turma/Série (${ensinoFundamental} Ensino Fundamental [6º-9º], ${ensinoMedio} Ensino Médio [1ª-3ª]).`
    );
  }

  return { alunosAtualizados: bulkOps.length, ensinoFundamental, ensinoMedio };
}

async function normalizarAnoFrequenciaDiariaNoBanco(): Promise<{
  normalizados: number;
  mesclados: number;
}> {
  const db = await getDatabase();
  const col = db.collection('frequencia_diaria');
  const docs = await col.find({}).toArray();

  let normalizados = 0;
  let mesclados = 0;

  const extrairDataDoc = (d: any): string => {
    const raw = String(d?.data || d?.dataChamada || '').trim();
    const mRaw = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (mRaw) return mRaw[1];
    const idStr = String(d?.id || '').trim();
    const mId = idStr.match(/(\d{4}-\d{2}-\d{2})/);
    return mId ? mId[1] : '';
  };

  for (const d of docs) {
    if (d?.encerradoNaVirada === true || d?.arquivadoVirada === true) continue;
    const dataIso = extrairDataDoc(d);
    if (!dataIso) continue;

    const anoReal = dataIso.slice(0, 4);
    const idAtual = String(d.id || '').trim();
    const anoAtualDoc = String(d.anoLetivo || '').trim();
    const idEsperado = `chamada_${dataIso}_${anoReal}`;

    const precisaCorrigirAno = anoAtualDoc !== anoReal;
    const precisaCorrigirId = idAtual.startsWith('chamada_') && idAtual !== idEsperado;

    if (!precisaCorrigirAno && !precisaCorrigirId) continue;

    const destinoExistente = await col.findOne({
      id: idEsperado,
      _id: { $ne: d._id }
    });

    if (destinoExistente) {
      const regAntigo = d.registros && typeof d.registros === 'object' ? d.registros : {};
      const regDestino = destinoExistente.registros && typeof destinoExistente.registros === 'object' ? destinoExistente.registros : {};
      const mergedRegistros = { ...regAntigo, ...regDestino };

      const turmasSet = new Set<string>([
        ...(Array.isArray(d.turmasConcluidas) ? d.turmasConcluidas : []),
        ...(Array.isArray(destinoExistente.turmasConcluidas) ? destinoExistente.turmasConcluidas : [])
      ]);

      await col.updateOne(
        { _id: destinoExistente._id },
        {
          $set: {
            data: dataIso,
            anoLetivo: anoReal,
            registros: mergedRegistros,
            turmasConcluidas: Array.from(turmasSet),
            statusChamada:
              destinoExistente.statusChamada === 'concluida' || d.statusChamada === 'concluida'
                ? 'concluida'
                : destinoExistente.statusChamada || d.statusChamada || 'em_andamento'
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
    invalidateCollectionCache('frequencia_diaria');
    console.log(
      `[Normalização Frequência Diária] ${normalizados} chamada(s) corrigida(s) para o ano letivo da data real e ${mesclados} duplicidade(s) mesclada(s).`
    );
  }

  return { normalizados, mesclados };
}

function signSessionToken(payload: { id: string; email: string; realRole: string }): string {
  const secret = getAuthSecret();
  if (!secret) {
    throw new Error('[Configuração] Variável de ambiente obrigatória SESSION_SECRET não definida.');
  }
  const data = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000
  };
  const dataB64 = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(dataB64).digest('base64url');
  return `${dataB64}.${sigB64}`;
}

function verifySessionToken(token?: string | null): { id: string; email: string; realRole: string } | null {
  const secret = getAuthSecret();
  if (!secret || !token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [dataB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(dataB64).digest('base64url');
  try {
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.email || (parsed.exp && Date.now() > parsed.exp)) return null;
    return {
      id: String(parsed.id || ''),
      email: String(parsed.email).trim().toLowerCase(),
      realRole: normalizarRoleBackend(parsed.realRole)
    };
  } catch {
    return null;
  }
}

async function resolveRealAuthenticatedUser(req: express.Request): Promise<{ id: string; email: string; realRole: string; nome?: string } | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) return null;

  try {
    const emailLower = String(decoded.email || '').trim().toLowerCase();
    // 1. Consulta ultrarrápida em RAM (0ms) via coleção 'usuarios' (write-through em toda alteração)
    const cachedUsers = await getDocs<any>('usuarios');
    let dbUser = Array.isArray(cachedUsers)
      ? cachedUsers.find((u: any) => String(u?.email || '').trim().toLowerCase() === emailLower)
      : null;

    // 2. Fallback direto ao MongoDB apenas se o usuário não constar no cache em RAM
    if (!dbUser) {
      const db = await getDatabase();
      dbUser = await db.collection('usuarios').findOne({
        email: { $regex: new RegExp(`^${decoded.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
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
    console.warn('[API RBAC] Aviso ao validar usuário no MongoDB, usando claims assinadas:', (err as any)?.message);
  }

  return decoded;
}

async function authorizeDbOperation(
  realUser: { id: string; email: string; realRole: string } | null,
  op: { type: 'create' | 'set' | 'update' | 'delete'; collection: string; id?: string; data?: any; isBulkDelete?: boolean }
): Promise<{ allowed: boolean; status: number; message: string }> {
  const realCol = resolveCollectionName(op.collection);
  const role = realUser ? normalizarRoleBackend(realUser.realRole) : '';

  if (role === 'SUPERVISOR_ENSINO') {
    return {
      allowed: false,
      status: 403,
      message: 'Acesso somente leitura: o perfil Supervisor de Ensino não pode criar, editar ou excluir registros.'
    };
  }

  const ADMIN_ONLY_COLLECTIONS = new Set(['regras_acesso_rbac', 'config_sistema', 'configuracoes']);
  const isSensitiveAdminCol = ADMIN_ONLY_COLLECTIONS.has(realCol) || realCol === 'usuarios';
  const isConfigEscolaPermissionDoc =
    realCol === 'config_escola' &&
    (!op.id || ['regras_acesso_rbac', 'permissoes', 'rbac', 'config_geral', 'ano_letivo_vigente', 'parametros_sistema', 'identidade_visual', 'colunas_alunos'].includes(String(op.id).toLowerCase()));

  // Operações que exigem obrigatoriamente usuário real autenticado via Bearer Token
  const requiresAuth =
    op.type === 'delete' ||
    Boolean(op.isBulkDelete) ||
    isSensitiveAdminCol ||
    isConfigEscolaPermissionDoc ||
    realCol === 'config_escola' ||
    realCol === 'atas_escolares' ||
    realCol === 'conselhos_bimestre' ||
    realCol === 'aee_paee' ||
    realCol === 'aee_acolhimento' ||
    realCol === 'aee_relatorio_bimestral' ||
    realCol === 'aee_estudo_caso' ||
    realCol === 'aee_pei' ||
    realCol === 'professores_anotacoes' ||
    realCol === 'alunos';

  if (requiresAuth && !realUser) {
    return {
      allowed: false,
      status: 401,
      message: 'Autenticação obrigatória no servidor para executar esta operação. Faça login novamente.'
    };
  }

  // Bloqueio de limpeza em massa / reset de banco
  if (op.isBulkDelete && role !== 'DIRETOR') {
    return {
      allowed: false,
      status: 403,
      message: `Acesso negado: Apenas o perfil real DIRETOR pode executar exclusão em lote / limpeza de banco (seu perfil real: ${role}).`
    };
  }

  // Proteção estrita para regras de acesso, configurações administrativas e usuários
  if (ADMIN_ONLY_COLLECTIONS.has(realCol) || isConfigEscolaPermissionDoc) {
    if (role !== 'DIRETOR') {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Apenas o perfil real DIRETOR pode alterar configurações administrativas ou permissões em "${op.collection}" (seu perfil real: ${role}).`
      };
    }
    return { allowed: true, status: 200, message: 'OK' };
  }

  if (realCol === 'config_escola') {
    if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Perfil real "${role}" não autorizado a alterar configurações escolares.`
      };
    }
  }

  if (realCol === 'usuarios') {
    if (op.type === 'delete' || op.type === 'create') {
      if (role !== 'DIRETOR') {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Apenas o perfil real DIRETOR pode cadastrar ou excluir usuários (seu perfil real: ${role}).`
        };
      }
      return { allowed: true, status: 200, message: 'OK' };
    }

    // Edição de usuários
    if (role !== 'DIRETOR') {
      const incomingData = op.data && typeof op.data === 'object' ? op.data : {};
      const incomingKeys = Object.keys(incomingData);
      const FOTO_FIELDS = new Set(['foto', 'fotoAtualizadaEm', 'fotoAtualizadaPor']);
      const MENTOR_FIELDS = new Set([
        'mentorId',
        'mentorNome',
        'mentorEmail',
        'mentorCargo',
        'mentorAtualizadoEm',
        'mentorAtualizadoPor'
      ]);

      const isOnlySafeStaffMeta =
        (op.type === 'update' || op.type === 'set') &&
        incomingKeys.length > 0 &&
        incomingKeys.every((k) => FOTO_FIELDS.has(k) || MENTOR_FIELDS.has(k));

      if (isOnlySafeStaffMeta) {
        const hasMentorField = incomingKeys.some((k) => MENTOR_FIELDS.has(k));
        const hasFotoField = incomingKeys.some((k) => FOTO_FIELDS.has(k));

        if (hasMentorField && !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC'].includes(role)) {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Apenas Direção, Vice-Direção, CGPG ou PAAC podem designar mentores (seu perfil real: ${role}).`
          };
        }

        if (hasFotoField && !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC', 'SECRETARIA'].includes(role)) {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Perfil "${role}" não autorizado a atualizar foto de funcionário.`
          };
        }

        if ('foto' in incomingData && incomingData.foto !== null) {
          const fotoStr = typeof incomingData.foto === 'string' ? incomingData.foto.trim() : '';
          if (
            !fotoStr ||
            fotoStr.length > 120_000 ||
            !/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(fotoStr)
          ) {
            return {
              allowed: false,
              status: 400,
              message: 'Formato ou tamanho inválido para foto 3×4 do funcionário (limite 120 KB em base64).'
            };
          }
        }

        return { allowed: true, status: 200, message: 'OK' };
      }

      const targetId = String(op.id || '').trim();
      const targetDoc = targetId ? await getDoc<any>('usuarios', targetId) : null;
      const targetEmail = String(targetDoc?.email || '').trim().toLowerCase();
      const isSelf =
        (targetId && targetId === realUser!.id) ||
        (targetEmail && targetEmail === realUser!.email);

      if (!isSelf) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Apenas o perfil real DIRETOR pode editar outros usuários (seu perfil real: ${role}).`
        };
      }

      // Fora do perfil DIRETOR, edição no próprio documento de usuário permite APENAS alterar a própria senha
      const ALLOWED_SELF_FIELDS = new Set(['senha', 'atualizadoEm']);
      const disallowedKeys = incomingKeys.filter((k) => !ALLOWED_SELF_FIELDS.has(k));
      if (incomingKeys.length === 0 || disallowedKeys.length > 0) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Fora do perfil DIRETOR, nas configurações é permitido apenas alterar a própria senha.`
        };
      }
    }
    return { allowed: true, status: 200, message: 'OK' };
  }

  if (realCol === 'atas_escolares') {
    if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC'].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: O Gerador de Atas é exclusivo para Direção, Vice-Direção, CGPG, PAAC e GOE (perfil real: ${role}).`
      };
    }
  }

  if (realCol === 'conselhos_bimestre') {
    if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: O Módulo Especial de Conselho de Bimestre é restrito à Direção, Vice-Direção e CGPG (perfil real: ${role}).`
      };
    }
  }

  if (
    realCol === 'aee_paee' ||
    realCol === 'aee_acolhimento' ||
    realCol === 'aee_relatorio_bimestral' ||
    realCol === 'aee_estudo_caso'
  ) {
    if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PROF_AEE'].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Este documento do módulo AEE é restrito a Prof AEE, CGPG, Vice-Direção, Direção e GOE (perfil real: ${role}).`
      };
    }
  }

  if (realCol === 'aee_pei') {
    if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PROF_AEE', 'PROFESSOR', 'PROF_RECOMPOSICAO', 'PAAC'].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: O PEI (Plano Educacional Individualizado) é restrito a Professores Regentes, Prof AEE, CGPG, Vice-Direção, Direção e GOE (perfil real: ${role}).`
      };
    }
  }

  if (realCol === 'professores_anotacoes') {
    if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC', 'SECRETARIA'].includes(role)) {
      return {
        allowed: false,
        status: 403,
        message: `Acesso negado: Apenas Gestão, CGPG, PAAC e Secretaria podem registrar ou gerenciar anotações no módulo Professores (perfil real: ${role}).`
      };
    }
  }

  // Regras de FOTO e EDIÇÃO em Alunos:
  // Professores (Regente, AEE e Recomposição) podem subir/atualizar foto 3x4 do estudante e registrar data/tema de tutoria,
  // mas não podem alterar dados cadastrais gerais do aluno.
  if (realCol === 'alunos' && (op.type === 'create' || op.type === 'update' || op.type === 'set')) {
    const incomingData = op.data && typeof op.data === 'object' ? op.data : {};
    const incomingKeys = Object.keys(incomingData);

    if ('foto' in incomingData && incomingData.foto !== null && incomingData.foto !== '') {
      const fotoStr = typeof incomingData.foto === 'string' ? incomingData.foto.trim() : '';
      if (
        !fotoStr ||
        fotoStr.length > 120_000 ||
        !/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(fotoStr)
      ) {
        return {
          allowed: false,
          status: 400,
          message: 'Formato ou tamanho inválido para foto 3×4 do estudante (limite 120 KB em base64).'
        };
      }
    }

    if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(role)) {
      const ALLOWED_TEACHER_STUDENT_FIELDS = new Set([
        'ra',
        'foto',
        'fotoAtualizadaEm',
        'fotoAtualizadaPor',
        'ultima_tutoria',
        'ultimo_tema_tutoria',
        'atualizadoEm'
      ]);
      const disallowed = incomingKeys.filter((k) => !ALLOWED_TEACHER_STUDENT_FIELDS.has(k));
      if (op.type === 'create' || incomingKeys.length === 0 || disallowed.length > 0) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil "${role}" pode atualizar apenas a foto do estudante e o registro de tutoria.`
        };
      }
    }
  }

  // Regras de EDIÇÃO (PUT/PATCH) em Ocorrências / Registros:
  // Gestão/Secretaria editam qualquer tipo; Professor/PAAC editam apenas Questão Pedagógica ou Tutoria e Acolhimento.
  if (
    (realCol === 'ocorrencias' || realCol === 'registros') &&
    (op.type === 'update' || op.type === 'set')
  ) {
    if (!realUser) {
      return {
        allowed: false,
        status: 401,
        message: 'Autenticação obrigatória no servidor para editar registros. Faça login novamente.'
      };
    }

    const isGestaoOuSecretaria = ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(role);
    if (!isGestaoOuSecretaria) {
      const isPedagogicoOuTutoriaServidor = (obj: any): boolean => {
        if (!obj || typeof obj !== 'object') return false;
        const origemUpper = String(obj.origem || '').toUpperCase().trim();
        if (origemUpper === 'BUSCA_ATIVA' || origemUpper === 'ATA_ESCOLAR') return false;
        if (
          obj.isDispensa === true ||
          obj.isAtraso === true ||
          obj.registradoConviva === true ||
          obj.registrado_conviva === true ||
          obj.isConviva === true
        ) {
          return false;
        }
        const textoTipo = `${obj.tipo || ''} ${obj.categoria || ''} ${obj.subtipo || ''}`
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .trim();
        if (!textoTipo && obj.isTutoria !== true) return false;
        const termosBloqueados = [
          'DISCIPLINAR', 'ATRASO', 'DISPENSA', 'AFASTAMENTO', 'SAIDA ANTECIPADA',
          'BUSCA ATIVA', 'CONSELHO TUTELAR', 'MINISTERIO PUBLICO', 'REGISTRO NA SED',
          'CONVIVA', 'WHATSAPP', 'LIGACAO', 'OFICIO', 'EMISSAO DE DOCUMENTO'
        ];
        if (termosBloqueados.some(t => textoTipo.includes(t))) return false;
        return (
          obj.isTutoria === true ||
          textoTipo.includes('TUTORIA') ||
          textoTipo.includes('ACOLHIMENTO') ||
          textoTipo.includes('PEDAGOGIC')
        );
      };

      const incoming = op.data && typeof op.data === 'object' ? op.data : {};
      const tentouCamposRestritos =
        incoming.isDispensa === true ||
        incoming.isAtraso === true ||
        incoming.registradoConviva === true ||
        incoming.registrado_conviva === true ||
        Boolean(String(incoming.codigoConviva || incoming.protocoloConviva || '').trim());

      if (tentouCamposRestritos) {
        return {
          allowed: false,
          status: 403,
          message: 'Acesso negado: Professores não podem alterar campos de Dispensa, Atraso ou CONVIVA.'
        };
      }

      if (incoming.tipo || incoming.categoria) {
        if (!isPedagogicoOuTutoriaServidor(incoming)) {
          return {
            allowed: false,
            status: 403,
            message: 'Acesso negado: Professores podem editar apenas registros de Questão Pedagógica ou Tutoria e Acolhimento.'
          };
        }
      }

      if (op.id) {
        const existingDoc = await getDocFresh<any>(realCol, op.id);
        if (existingDoc && !isPedagogicoOuTutoriaServidor(existingDoc)) {
          return {
            allowed: false,
            status: 403,
            message: 'Acesso negado: Este registro não pertence às categorias Pedagógica ou Tutoria e não pode ser editado pelo perfil docente.'
          };
        }
      }
    }
  }

  // Regras específicas de EXCLUSÃO (DELETE) por coleção
  if (op.type === 'delete') {
    if (realCol === 'alunos') {
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(role)) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil real "${role}" não tem permissão para excluir estudantes.`
        };
      }
    } else if (realCol === 'atas_escolares') {
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(role)) {
        if (role === 'PAAC') {
          const existingAta = op.id ? await getDocFresh<any>('atas_escolares', op.id) : null;
          const autorEmail = String(existingAta?.autorEmail || '').trim().toLowerCase();
          if (!existingAta || !autorEmail || autorEmail !== realUser!.email) {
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
            message: `Acesso negado: Perfil real "${role}" não tem permissão para excluir atas.`
          };
        }
      }
    } else if (['ocorrencias', 'busca_ativa', 'registros', 'notificacoes_tutor'].includes(realCol)) {
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(role)) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil real "${role}" não tem permissão para excluir ocorrências ou registros de busca ativa.`
        };
      }
    } else if (realCol === 'professores_anotacoes') {
      if (!['DIRETOR', 'SENIOR_GOE'].includes(role)) {
        const existingAnot = op.id ? await getDocFresh<any>('professores_anotacoes', op.id) : null;
        const autorEmail = String(existingAnot?.autorEmail || '').trim().toLowerCase();
        if (!existingAnot || !autorEmail || autorEmail !== realUser!.email) {
          return {
            allowed: false,
            status: 403,
            message: `Acesso negado: Apenas a Direção ou o próprio autor pode excluir esta anotação do módulo Professores.`
          };
        }
      }
    } else {
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(role)) {
        return {
          allowed: false,
          status: 403,
          message: `Acesso negado: Perfil real "${role}" não possui autorização para excluir dados em "${op.collection}".`
        };
      }
    }
  }

  return { allowed: true, status: 200, message: 'OK' };
}

const IS_VERCEL = Boolean(process.env.VERCEL);

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // Compressão GZIP para payloads rápidos sobre a rede (desativada em rotas SSE para streaming imediato)
  app.use(compression({
    filter: (req, res) => {
      if (
        req.path === '/api/ai/estruturar-ata' ||
        req.path === '/api/realtime/events' ||
        req.headers.accept === 'text/event-stream'
      ) {
        return false;
      }
      return compression.filter(req, res);
    }
  }));
  app.use(express.json({ limit: '15mb' }));

  // ==========================================
  // BLINDAGEM GLOBAL DE AUTENTICAÇÃO EM TODAS AS ROTAS /api
  // ==========================================
  app.use('/api', async (req, res, next) => {
    try {
      const method = String(req.method || 'GET').toUpperCase();
      const normalizedPath = String(req.path || '/').replace(/\/+$/, '') || '/';

      const isPublicApiRoute =
        (method === 'POST' && normalizedPath === '/auth/login') ||
        (method === 'GET' && normalizedPath === '/db/configuracoes/identidade_visual') ||
        (method === 'GET' && normalizedPath === '/realtime/events') ||
        (method === 'GET' && normalizedPath === '/health');

      if (isPublicApiRoute) {
        return next();
      }

      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: 'Autenticação obrigatória. Token inválido ou ausente.'
        });
      }

      (req as any).authenticatedUser = realUser;
      return next();
    } catch {
      return res.status(500).json({ error: 'Falha ao validar autenticação.' });
    }
  });

  // ==========================================
  // BLINDAGEM GLOBAL SOMENTE LEITURA: SUPERVISOR DE ENSINO
  // ==========================================
  app.use('/api', async (req, res, next) => {
    try {
      const method = String(req.method || 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
        return next();
      }
      if (req.path === '/auth/login') {
        return next();
      }
      const realUser = (req as any).authenticatedUser || await resolveRealAuthenticatedUser(req);
      if (realUser && normalizarRoleBackend(realUser.realRole) === 'SUPERVISOR_ENSINO') {
        return res.status(403).json({
          error: 'Acesso somente leitura: o perfil Supervisor de Ensino não pode criar, editar ou excluir dados no sistema.',
          code: 'READ_ONLY_SUPERVISOR'
        });
      }
      return next();
    } catch {
      return res.status(500).json({ error: 'Falha ao validar permissões de escrita.' });
    }
  });

  // ==========================================
  // HUB DE SINCRONIZAÇÃO EM TEMPO REAL (SSE + VERSÕES POR COLEÇÃO)
  // ==========================================
  const requestClientContext = new AsyncLocalStorage<{ clientId?: string }>();
  app.use((req, _res, next) => {
    const rawClientId = req.headers['x-client-id'];
    const clientId = typeof rawClientId === 'string' && rawClientId.trim() ? rawClientId.trim().slice(0, 80) : undefined;
    requestClientContext.run({ clientId }, () => next());
  });

  // Cache transitório para respostas ultrarrápidas do Modo Foco (invalidado em tempo real sempre que ocorrencias/alunos mudam)
  let coldFocoOcorrenciasCache: { list: any[]; total: number; ts: number; ano?: number } | null = null;
  let coldFocoAlunosCache: { list: any[]; ts: number } | null = null;

  // Cache pré-serializado e pré-comprimido (GZIP) em RAM para rotas pesadas de leitura (/api/db/alunos, /api/home/bootstrap, conselhos, retidos)
  interface FastBufferCacheEntry {
    jsonBuf: Buffer;
    gzipBuf: Buffer;
    ts: number;
  }
  const fastApiResponseCache = new Map<string, FastBufferCacheEntry>();
  const FAST_RESPONSE_CACHE_TTL_MS = 10 * 60 * 1000;

  function sendCachedJsonOrBuild(
    req: express.Request,
    res: express.Response,
    cacheKey: string,
    payloadObj?: any
  ): boolean {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const acceptsGzip = acceptEnc.includes('gzip');
    if (payloadObj === undefined) {
      const entry = fastApiResponseCache.get(cacheKey);
      if (!entry || (Date.now() - entry.ts) > FAST_RESPONSE_CACHE_TTL_MS) return false;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      if (acceptsGzip) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.send(entry.gzipBuf);
      } else {
        res.send(entry.jsonBuf);
      }
      return true;
    }
    const jsonBuf = Buffer.from(JSON.stringify(payloadObj), 'utf8');
    const gzipBuf = zlib.gzipSync(jsonBuf, { level: 4 });
    fastApiResponseCache.set(cacheKey, { jsonBuf, gzipBuf, ts: Date.now() });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (acceptsGzip) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(gzipBuf);
    } else {
      res.send(jsonBuf);
    }
    return true;
  }

  const BOOTSTRAP_SENSITIVE_COLLECTIONS = new Set([
    'usuarios', 'mural_recados_memoria', 'tarefas_equipe', 'agenda_eventos',
    'clovis_horarios_cache', 'substituicoes_diarias', 'frequencia_diaria',
    'notificacoes_tutor', 'alunos', 'ocorrencias', 'config_escola'
  ]);

  function invalidateFastApiCachesForCollection(canonicalCol: string) {
    const colPrefix = `db_col_${canonicalCol}::`;
    const docPrefix = `db_doc_${canonicalCol}::`;
    for (const k of Array.from(fastApiResponseCache.keys())) {
      if (k.startsWith(colPrefix) || k.startsWith(docPrefix)) {
        fastApiResponseCache.delete(k);
      }
    }
    if (canonicalCol === 'alunos') {
      fastApiResponseCache.delete('db_alunos_lite');
      for (const k of Array.from(fastApiResponseCache.keys())) {
        if (k.startsWith('retidos_cf_')) fastApiResponseCache.delete(k);
      }
    }
    if (canonicalCol === 'conselhos_bimestre') {
      for (const k of Array.from(fastApiResponseCache.keys())) {
        if (k.startsWith('conselho_turmas_') || k.startsWith('retidos_cf_')) {
          fastApiResponseCache.delete(k);
        }
      }
    }
    if (BOOTSTRAP_SENSITIVE_COLLECTIONS.has(canonicalCol)) {
      for (const k of Array.from(fastApiResponseCache.keys())) {
        if (k.startsWith('home_bootstrap_')) fastApiResponseCache.delete(k);
      }
    }
  }

  interface RealtimeChangePayload {
    seq: number;
    collection: string;
    canonicalCollection: string;
    aliases: string[];
    docId?: string;
    action: string;
    originClientId?: string;
    ts: number;
  }

  let realtimeGlobalSeq = 0;
  const realtimeCollectionVersions: Record<string, number> = {};
  const realtimeRecentEvents: RealtimeChangePayload[] = [];
  const REALTIME_HISTORY_LIMIT = 300;
  const realtimeSseClients = new Set<{ id: string; res: express.Response }>();

  function emitRealtimeChange(
    collectionName: string,
    docId?: string,
    action: string = 'update',
    explicitOriginClientId?: string
  ) {
    if (!collectionName) return;
    const canonicalCollection = resolveCollectionName(collectionName);
    const aliases = getCollectionAliases(canonicalCollection);

    if (canonicalCollection === 'ocorrencias') {
      coldFocoOcorrenciasCache = null;
    } else if (canonicalCollection === 'alunos') {
      coldFocoAlunosCache = null;
    }
    invalidateFastApiCachesForCollection(canonicalCollection);

    realtimeGlobalSeq += 1;
    realtimeCollectionVersions[canonicalCollection] = realtimeGlobalSeq;

    const originClientId = explicitOriginClientId || requestClientContext.getStore()?.clientId;
    const payload: RealtimeChangePayload = {
      seq: realtimeGlobalSeq,
      collection: collectionName,
      canonicalCollection,
      aliases,
      ...(docId ? { docId: String(docId) } : {}),
      action,
      ...(originClientId ? { originClientId } : {}),
      ts: Date.now()
    };

    realtimeRecentEvents.push(payload);
    if (realtimeRecentEvents.length > REALTIME_HISTORY_LIMIT) {
      realtimeRecentEvents.splice(0, realtimeRecentEvents.length - REALTIME_HISTORY_LIMIT);
    }

    const frame = `id: ${payload.seq}\nevent: db_change\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of Array.from(realtimeSseClients)) {
      try {
        client.res.write(frame);
        if (typeof (client.res as any).flush === 'function') {
          (client.res as any).flush();
        }
      } catch {
        realtimeSseClients.delete(client);
      }
    }
  }

  registerDbChangeListener((ev) => {
    emitRealtimeChange(ev.collection, ev.docId, ev.action);
  });

  app.get('/api/realtime/events', (req, res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform, must-revalidate');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const clientId = String(req.query.clientId || `sse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    const clientEntry = { id: clientId, res };
    realtimeSseClients.add(clientEntry);

    res.write(IS_VERCEL ? 'retry: 30000\n' : 'retry: 2500\n');
    const helloPayload = {
      seq: realtimeGlobalSeq,
      versions: realtimeCollectionVersions,
      serverTime: Date.now(),
      serverless: IS_VERCEL
    };
    res.write(`event: connected\ndata: ${JSON.stringify(helloPayload)}\n\n`);

    const lastEventHeader = req.headers['last-event-id'];
    const sinceSeqRaw = Number(req.query.sinceSeq ?? lastEventHeader ?? 0);
    if (Number.isFinite(sinceSeqRaw) && sinceSeqRaw > 0 && sinceSeqRaw < realtimeGlobalSeq) {
      const oldestBufferedSeq = realtimeRecentEvents[0]?.seq ?? realtimeGlobalSeq;
      if (sinceSeqRaw >= oldestBufferedSeq - 1) {
        for (const ev of realtimeRecentEvents) {
          if (ev.seq > sinceSeqRaw) {
            res.write(`id: ${ev.seq}\nevent: db_change\ndata: ${JSON.stringify(ev)}\n\n`);
          }
        }
      } else {
        res.write(`event: resync\ndata: ${JSON.stringify({ seq: realtimeGlobalSeq, versions: realtimeCollectionVersions })}\n\n`);
      }
    }

    if (typeof (res as any).flush === 'function') {
      (res as any).flush();
    }

    // Em Serverless Functions (Vercel), encerrar o stream logo após o handshake evita timeout 504
    if (IS_VERCEL) {
      realtimeSseClients.delete(clientEntry);
      res.end();
      return;
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
        if (typeof (res as any).flush === 'function') {
          (res as any).flush();
        }
      } catch {
        clearInterval(heartbeat);
        realtimeSseClients.delete(clientEntry);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      realtimeSseClients.delete(clientEntry);
    });
  });

  app.get('/api/realtime/versions', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      seq: realtimeGlobalSeq,
      versions: realtimeCollectionVersions,
      serverTime: Date.now()
    });
  });

  const podeVerAnotacaoProfessorServer = (realRole: string, item: any): boolean => {
    if (['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'SUPERVISOR_ENSINO'].includes(realRole)) {
      return true;
    }
    const nivelPorCargo: Record<string, number> = {
      DIRETOR: 1,
      SENIOR_GOE: 1,
      VICE_DIRETOR: 2,
      CGPG: 3,
      PAAC: 4,
      SECRETARIA: 5
    };
    const cargoNorm = normalizarRoleBackend(item?.autorCargo);
    const nivelRaw = Number(item?.autorNivel);
    const nivelItem =
      Number.isFinite(nivelRaw) && nivelRaw > 0
        ? nivelRaw
        : (nivelPorCargo[cargoNorm] ?? 999);
    if (realRole === 'SECRETARIA') {
      return nivelItem === 5 || cargoNorm === 'SECRETARIA' || String(item?.autorCargo || '').toUpperCase().includes('SECRETAR');
    }
    const viewerNivel = nivelPorCargo[realRole] ?? 999;
    return nivelItem >= viewerNivel;
  };

  // ==========================================
  // GET: BACKUP COMPLETO DINÂMICO E LOSSLESS DO MONGODB ATLAS (100% DAS COLEÇÕES REAIS)
  // ==========================================
  const serializeValueForBackup = (val: any): any => {
    if (val === null || val === undefined) return val;
    if (val instanceof Date) return val.toISOString();
    if (val instanceof ObjectId) return val.toHexString();
    if (Array.isArray(val)) return val.map(serializeValueForBackup);
    if (typeof val === 'object') {
      if (typeof val.toHexString === 'function') return val.toHexString();
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = serializeValueForBackup(v);
      }
      return out;
    }
    return val;
  };

  const formatDocForLosslessBackup = (rawDoc: any, colName: string, isDiretor: boolean): Record<string, any> | null => {
    if (!rawDoc || typeof rawDoc !== 'object') return null;
    const rawIdVal = rawDoc._id;
    let rawIdType: 'objectId' | 'number' | 'string' = 'string';
    let rawIdSerialized: string | number = '';

    if (rawIdVal && typeof rawIdVal === 'object' && typeof rawIdVal.toHexString === 'function') {
      rawIdType = 'objectId';
      rawIdSerialized = rawIdVal.toHexString();
    } else if (typeof rawIdVal === 'number' && Number.isFinite(rawIdVal)) {
      rawIdType = 'number';
      rawIdSerialized = rawIdVal;
    } else if (rawIdVal !== undefined && rawIdVal !== null) {
      rawIdType = 'string';
      rawIdSerialized = String(rawIdVal);
    }

    const hadIdField = Object.prototype.hasOwnProperty.call(rawDoc, 'id') && rawDoc.id !== undefined;
    const { _id: _omitRawId, ...restRaw } = rawDoc;
    const serialized = serializeValueForBackup(restRaw) as Record<string, any>;

    // Segurança: apenas DIRETOR recebe credenciais de login em usuarios para restauração integral de desastres
    if (colName === 'usuarios' && !isDiretor) {
      delete serialized.senha;
      delete serialized.password;
      delete serialized.passwordHash;
      delete serialized.salt;
      delete serialized.resetToken;
      delete serialized.token;
    }

    // Normaliza campo cientes se houver legado __arrayUnion
    if (serialized.cientes && typeof serialized.cientes === 'object' && serialized.cientes.__arrayUnion && Array.isArray(serialized.cientes.elements)) {
      serialized.cientes = serialized.cientes.elements;
    }

    const resolvedId = hadIdField && String(serialized.id).trim() !== '' && serialized.id !== 'undefined'
      ? String(serialized.id)
      : (rawIdSerialized !== '' ? String(rawIdSerialized) : (serialized.ra ? String(serialized.ra) : ''));

    return {
      ...serialized,
      ...(serialized.ra !== undefined && serialized.ra !== null ? { ra: String(serialized.ra) } : {}),
      id: resolvedId,
      _backupMeta: {
        rawId: rawIdSerialized,
        rawIdType,
        hadIdField
      }
    };
  };

  const sanitizeRestoreObject = (val: any): any => {
    if (val === null || val === undefined) return val;
    if (Array.isArray(val)) return val.map(sanitizeRestoreObject);
    if (typeof val === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (v !== undefined) {
          out[k] = sanitizeRestoreObject(v);
        }
      }
      return out;
    }
    return val;
  };

  const CANONICAL_BACKUP_COLLECTIONS = [
    'alunos',
    'ocorrencias',
    'clovis_horarios_cache',
    'clovis_periodos_aula',
    'clovis_cadastro_professores',
    'substituicoes_diarias',
    'substituicoes_pei',
    'mural_recados_memoria',
    'usuarios',
    'rotina_pdca',
    'tarefas_equipe',
    'projetos_pei',
    'agenda_eventos',
    'busca_ativa',
    'config_escola',
    'configuracoes',
    'configuracoes_locais',
    'modelos',
    'audit_logs',
    'logs_auditoria',
    'professores_anotacoes',
    'turmas',
    'grades',
    'fechamento_notas',
    'avisos',
    'historico_atrasos',
    'conselhos_bimestre',
    'aee_paee',
    'aee_acolhimento',
    'aee_relatorio_bimestral',
    'aee_estudo_caso',
    'aee_pei',
    'guias_aprendizagem',
    'atas_escolares',
    'auditoria_frequencia',
    'boletins_frequencia',
    'notificacoes_tutor',
    'frequencia_diaria',
    'sistema_meta'
  ];

  const ORPHAN_EMPTY_CACHE_COLLECTIONS = new Set([
    'atas_reunioes_direcao',
    'usuarioLogado',
    'professores_anotacoes_cache',
    'clovis_capacidades_pei_cache',
    'colecoes'
  ]);

  app.get('/api/admin/backup-completo', async (req, res) => {
    try {
      const realUser = await requireDiretorUser(req, res);
      if (!realUser) return;

      const isDiretor = true;
      const db = await getDatabase();
      const rawCollections = await db.listCollections().toArray();
      const dbCollectionSet = new Set(
        rawCollections
          .map((c) => String(c.name || '').trim())
          .filter((name) => Boolean(name) && !name.startsWith('system.'))
      );

      // Mescla todas as coleções reais no MongoDB Atlas + coleções canônicas do sistema (incluindo Documentos/Guias e AEE completo)
      const mergedNames = new Set<string>(dbCollectionSet);
      for (const c of CANONICAL_BACKUP_COLLECTIONS) {
        mergedNames.add(c);
      }
      const collectionNames = Array.from(mergedNames).sort((a, b) => a.localeCompare(b));

      const colecoes: Record<string, any[]> = {};
      const resumoColecoes: Record<string, number> = {};
      const colecoesOmitidasPorPermissao: string[] = [];
      const colecoesVazias: string[] = [];
      let totalDocumentos = 0;

      const colecoesPermitidasParaLeitura: string[] = [];
      for (const colName of collectionNames) {
        if (colName === 'audit_logs' || colName === 'logs_auditoria') {
          continue;
        }
        if (colName === 'conselhos_bimestre' && !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(realUser.realRole)) {
          colecoesOmitidasPorPermissao.push(colName);
          continue;
        }
        if (
          (colName === 'aee_paee' ||
            colName === 'aee_acolhimento' ||
            colName === 'aee_relatorio_bimestral' ||
            colName === 'aee_estudo_caso' ||
            colName === 'aee_pei') &&
          !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PROF_AEE'].includes(realUser.realRole)
        ) {
          colecoesOmitidasPorPermissao.push(colName);
          continue;
        }
        if (colName === 'atas_escolares' && !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC'].includes(realUser.realRole)) {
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
            const rawDocs = existsInDb ? await db.collection(colName).find({}, { batchSize: 5000 }).toArray() : [];
            return { colName, rawDocs };
          })
        );

        for (const { colName, rawDocs } of batchResults) {
          // Ignora coleções legadas/órfãs quando estão realmente vazias
          if (ORPHAN_EMPTY_CACHE_COLLECTIONS.has(colName) && rawDocs.length === 0) {
            continue;
          }

          let formattedDocs = rawDocs
            .map((doc) => formatDocForLosslessBackup(doc, colName, isDiretor))
            .filter(Boolean) as Record<string, any>[];

          if (colName === 'professores_anotacoes' && !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR'].includes(realUser.realRole)) {
            formattedDocs = formattedDocs.filter((d: any) => podeVerAnotacaoProfessorServer(realUser.realRole, d));
          }

          colecoes[colName] = formattedDocs;
          resumoColecoes[colName] = formattedDocs.length;
          if (formattedDocs.length === 0) colecoesVazias.push(colName);
          totalDocumentos += formattedDocs.length;
        }
      }

      const sha256Resumo = crypto
        .createHash('sha256')
        .update(JSON.stringify(resumoColecoes))
        .digest('hex');

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json({
        sucesso: true,
        metadados: {
          dbName: db.databaseName || 'escola_clovis',
          formatoBackup: 'LOSSLESS_V23',
          geradoEm: new Date().toISOString(),
          geradoPor: realUser.nome || realUser.email,
          cargo: realUser.realRole,
          restauravel100Porcento: isDiretor && colecoesOmitidasPorPermissao.length === 0,
          usuariosIncluiCredenciais: isDiretor,
          modulosCobertos: [
            'Alunos, Dossiê, Notas e Busca Ativa',
            'Ocorrências, Atrasos e Presença Diária',
            'Mural de Recados, Agenda 2026 e Bimestres Oficiais',
            'Horários PEI, Docentes e Substituições',
            'Documentos (Guias de Aprendizagem e PEI)',
            'AEE (Estudo de Caso, PAEE, Acolhimento, Relatório Bimestral e PEI)',
            'Conselhos de Bimestre, Atas Escolares, PDCA e Auditoria',
            'Configurações Institucionais, Usuários e Permissões'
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
    } catch (err: any) {
      console.error('[API Admin Backup Completo] Erro:', err?.message || err);
      res.status(500).json({
        error: 'Erro ao gerar backup completo diretamente do MongoDB Atlas.'
      });
    }
  });

  // ==========================================
  // POST: RESTAURAÇÃO LOSSLESS EM LOTES NO SERVIDOR (SOMENTE DIRETOR)
  // ==========================================
  app.post('/api/admin/restaurar-backup-colecao', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const colecaoRaw = typeof req.body?.colecao === 'string' ? req.body.colecao.trim() : '';
      if (!colecaoRaw || !/^[a-zA-Z0-9_-]{1,80}$/.test(colecaoRaw) || colecaoRaw.startsWith('system.')) {
        return res.status(400).json({ error: 'Nome de coleção inválido para restauração.' });
      }

      const documentos = req.body?.documentos;
      if (!Array.isArray(documentos) || documentos.length > 1000) {
        return res.status(400).json({ error: 'Lote de documentos inválido (máximo de 1000 documentos por envio).' });
      }

      const modo = req.body?.modo === 'substituir' ? 'substituir' : 'mesclar';
      const chunkIndex = Number(req.body?.chunkIndex ?? 0);
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
        return res.status(400).json({ error: 'Índice de lote inválido.' });
      }

      if (modo === 'substituir') {
        const confirmacao = typeof req.body?.confirmacao === 'string' ? req.body.confirmacao.trim().toUpperCase() : '';
        if (confirmacao !== 'RESTAURAR') {
          return res.status(400).json({ error: 'Confirmação RESTAURAR obrigatória para o modo de substituição integral.' });
        }
      }

      const realCol = resolveCollectionName(colecaoRaw);
      const db = await getDatabase();
      const col = db.collection(realCol);

      // Trava de segurança: nunca apagar 'usuarios' sem garantir ao menos 1 DIRETOR válido no lote de substituição
      if (modo === 'substituir' && realCol === 'usuarios' && chunkIndex === 0) {
        const temDiretor = documentos.some((u: any) => {
          const r = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || '');
          return r === 'DIRETOR';
        });
        if (documentos.length === 0 || !temDiretor) {
          return res.status(400).json({
            error: 'Proteção de segurança: não é permitido substituir a coleção de usuários sem ao menos uma conta DIRETOR válida no backup.'
          });
        }
      }

      if (modo === 'substituir' && chunkIndex === 0) {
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

      // Prepara reconstrução lossless de cada documento + mapa de chaves naturais para mesclagem sem duplicatas
      const reconstruirIdOriginal = (item: Record<string, any>, meta: any): any => {
        if (meta && meta.rawId !== undefined && meta.rawId !== null && meta.rawId !== '') {
          if (meta.rawIdType === 'objectId' && typeof meta.rawId === 'string' && ObjectId.isValid(meta.rawId) && meta.rawId.length === 24) {
            return new ObjectId(meta.rawId);
          }
          if (meta.rawIdType === 'number') {
            const num = Number(meta.rawId);
            if (Number.isFinite(num)) return num;
          }
          return String(meta.rawId);
        }

        // Fallback inteligente para backups legados (sem _backupMeta)
        if (realCol === 'alunos') {
          const raLimpo = String(item.ra || item.id || item.docId || '').trim();
          if (raLimpo) return raLimpo;
        }
        if (realCol === 'clovis_periodos_aula') {
          const idRaw = String(item.id || '').trim();
          if (idRaw && /^\d+$/.test(idRaw)) return Number(idRaw);
          if (idRaw) return idRaw;
        }
        const candId = String(item.id || item.docId || '').trim();
        if (candId) {
          if (ObjectId.isValid(candId) && candId.length === 24) {
            return new ObjectId(candId);
          }
          return candId;
        }
        return new ObjectId();
      };

      const obterChaveNatural = (item: Record<string, any>): { field: string; value: any } | null => {
        if (realCol === 'alunos') {
          const raVal = String(item.ra || item.id || '').trim();
          return raVal ? { field: 'ra', value: raVal } : null;
        }
        if (realCol === 'conselhos_bimestre' && item.chaveTurmaBimestre) {
          return { field: 'chaveTurmaBimestre', value: String(item.chaveTurmaBimestre).trim() };
        }
        if (
          (realCol === 'aee_paee' ||
            realCol === 'aee_acolhimento' ||
            realCol === 'aee_relatorio_bimestral' ||
            realCol === 'aee_estudo_caso' ||
            realCol === 'aee_pei' ||
            realCol === 'guias_aprendizagem') &&
          item.chaveDocumento
        ) {
          return { field: 'chaveDocumento', value: String(item.chaveDocumento).trim() };
        }
        if ((realCol === 'config_escola' || realCol === 'configuracoes' || realCol === 'frequencia_diaria') && item.id) {
          return { field: 'id', value: String(item.id).trim() };
        }
        if (realCol === 'sistema_meta' && item.chave) {
          return { field: 'chave', value: String(item.chave).trim() };
        }
        if (realCol === 'usuarios' && item.email) {
          return { field: 'email', value: String(item.email).trim().toLowerCase() };
        }
        return null;
      };

      // Em modo mesclar, busca em 1 única consulta os _id existentes por chave natural para evitar duplicação ou conflito de _id imutável
      const existingByNaturalKey = new Map<string, any>();
      if (modo === 'mesclar') {
        const naturalValuesByField = new Map<string, Set<any>>();
        for (const rawItem of documentos) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const nk = obterChaveNatural(rawItem);
          if (nk && nk.value !== '' && nk.value !== undefined && nk.value !== null) {
            if (!naturalValuesByField.has(nk.field)) naturalValuesByField.set(nk.field, new Set());
            naturalValuesByField.get(nk.field)!.add(nk.value);
          }
        }
        for (const [field, valSet] of naturalValuesByField.entries()) {
          const values = Array.from(valSet);
          if (values.length === 0) continue;
          const existingDocs =
            realCol === 'usuarios' && field === 'email'
              ? await col.find({}, { projection: { _id: 1, email: 1 } }).toArray()
              : await col.find({ [field]: { $in: values } }, { projection: { _id: 1, [field]: 1 } }).toArray();
          for (const ex of existingDocs) {
            const v = ex[field];
            if (v !== undefined && v !== null) {
              const keyNorm = field === 'email' ? String(v).trim().toLowerCase() : String(v).trim();
              existingByNaturalKey.set(`${field}::${keyNorm}`, ex._id);
            }
          }
        }
      }

      const bulkOps: any[] = [];
      let ignorados = 0;

      for (const rawItem of documentos) {
        if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
          ignorados++;
          continue;
        }
        if (realCol === 'alunos' && rawItem._isResumo === true) {
          ignorados++;
          continue;
        }

        const meta = rawItem._backupMeta && typeof rawItem._backupMeta === 'object' ? rawItem._backupMeta : null;
        const cleanDoc = sanitizeRestoreObject(rawItem) as Record<string, any>;
        delete cleanDoc._backupMeta;
        delete cleanDoc._id;
        delete cleanDoc._isResumo;

        const targetOriginalId = reconstruirIdOriginal(cleanDoc, meta);
        const nk = obterChaveNatural(cleanDoc);

        // Respeita exatamente se o documento original tinha ou não o campo 'id'
        if (meta && meta.hadIdField === false) {
          delete cleanDoc.id;
        } else if (!meta && realCol === 'clovis_periodos_aula') {
          delete cleanDoc.id;
        } else if (!meta && realCol === 'ocorrencias') {
          // Mantém conformidade estrita para ocorrências sem campo id artificial
          if (!rawItem.id) delete cleanDoc.id;
        }

        let resolvedTargetId = targetOriginalId;
        if (modo === 'mesclar' && nk) {
          const nkKey = `${nk.field}::${nk.field === 'email' ? String(nk.value).trim().toLowerCase() : String(nk.value).trim()}`;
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
        } catch (bulkErr: any) {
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
    } catch (err: any) {
      console.error('[API Admin Restaurar Coleção] Erro:', err);
      res.status(500).json({ error: 'Erro ao restaurar lote da coleção no MongoDB.' });
    }
  });

  // ==========================================
  // POST: FINALIZAR RESTAURAÇÃO (INVALIDAR CACHES, BROADCAST SSE E AUDITORIA)
  // ==========================================
  app.post('/api/admin/restaurar-backup-finalizar', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const colecoesRaw = Array.isArray(req.body?.colecoes) ? req.body.colecoes : [];
      const colecoesRestauradas: string[] = colecoesRaw
        .map((c: any) => String(c || '').trim())
        .filter((c: string) => Boolean(c) && /^[a-zA-Z0-9_-]{1,80}$/.test(c));

      const modo = req.body?.modo === 'substituir' ? 'substituir' : 'mesclar';
      const totalDocumentos = Number(req.body?.totalDocumentos) || 0;
      const totalErros = Number(req.body?.totalErros) || 0;

      for (const c of colecoesRestauradas) {
        const canonical = resolveCollectionName(c);
        invalidateCollectionCache(canonical);
        emitRealtimeChange(canonical, undefined, 'batch');
      }

      res.json({ sucesso: true, colecoesSincronizadas: colecoesRestauradas.length });
    } catch (err: any) {
      console.error('[API Admin Finalizar Restauração] Erro:', err);
      res.status(500).json({ error: 'Erro ao finalizar sincronização pós-restauração.' });
    }
  });

  // ==========================================
  // SAÚDE & LIMPEZA SEGURA DO MONGODB ATLAS (ZERO PERDA DE DADOS RELEVANTES)
  // ==========================================
  const PROTECTED_CORE_COLLECTIONS = new Set([
    'alunos',
    'ocorrencias',
    'clovis_horarios_cache',
    'clovis_periodos_aula',
    'clovis_cadastro_professores',
    'substituicoes_diarias',
    'substituicoes_pei',
    'usuarios',
    'rotina_pdca',
    'tarefas_equipe',
    'projetos_pei',
    'agenda_eventos',
    'busca_ativa',
    'config_escola',
    'configuracoes',
    'professores_anotacoes',
    'conselhos_bimestre',
    'aee_paee',
    'aee_acolhimento',
    'aee_relatorio_bimestral',
    'aee_estudo_caso',
    'aee_pei',
    'guias_aprendizagem',
    'atas_escolares',
    'fechamento_notas',
    'frequencia_diaria',
    'boletins_frequencia',
    'auditoria_frequencia',
    'sistema_meta'
  ]);

  const SAFE_CLEANUP_ACTION_IDS = new Set([
    'colecoes_orfas_vazias',
    'backup_temporario_horario',
    'logs_auditoria_legado',
    'audit_logs_antigos',
    'notificacoes_tutor_lidas',
    'mural_arquivados_antigos'
  ]);

  async function diagnosticarSaudeBanco(diasRetencaoInput: number) {
    const diasRetencao = Math.min(365, Math.max(30, Math.round(Number(diasRetencaoInput) || 60)));
    const db = await getDatabase();
    const dbStats = await db.stats({ scale: 1024 });
    const colsRaw = await db.listCollections().toArray();
    const colNames = colsRaw
      .map((c) => String(c.name || '').trim())
      .filter((n) => Boolean(n) && !n.startsWith('system.'))
      .sort((a, b) => a.localeCompare(b));

    const colecoesDetalhes: Array<{
      nome: string;
      documentos: number;
      dataKB: number;
      storageKB: number;
      indexKB: number;
      protegida: boolean;
    }> = [];

    for (const nome of colNames) {
      try {
        const st: any = await db.command({ collStats: nome, scale: 1024 });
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

    const cutoffDate = new Date(Date.now() - diasRetencao * 24 * 60 * 60 * 1000);
    const cutoffIso = cutoffDate.toISOString();

    // 1. Coleções órfãs realmente vazias (0 documentos)
    const colecoesOrfasVazias = colecoesDetalhes.filter(
      (c) => ORPHAN_EMPTY_CACHE_COLLECTIONS.has(c.nome) && c.documentos === 0
    );
    const orfasStorageKB = colecoesOrfasVazias.reduce((acc, c) => acc + c.storageKB + c.indexKB, 0);

    // 2. Snapshot temporário pré-migração de horário (config_escola/backup_antes_integracao_horario)
    let backupHorarioDoc: any = null;
    if (colNames.includes('config_escola')) {
      backupHorarioDoc = await db.collection('config_escola').findOne({ _id: 'backup_antes_integracao_horario' as any });
    }
    const backupHorarioKB = backupHorarioDoc
      ? Math.max(1, Math.round(Buffer.byteLength(JSON.stringify(backupHorarioDoc), 'utf8') / 1024))
      : 0;

    // 3. Coleção legada logs_auditoria (substituída por audit_logs)
    const logsLegadoCount = colNames.includes('logs_auditoria')
      ? await db.collection('logs_auditoria').countDocuments()
      : 0;
    const logsLegadoStat = colecoesDetalhes.find((c) => c.nome === 'logs_auditoria');
    const logsLegadoKB = logsLegadoStat ? Math.max(1, logsLegadoStat.dataKB) : 0;

    // 4. Trilha antiga em audit_logs (> diasRetencao)
    const auditLogsAntigosCount = colNames.includes('audit_logs')
      ? await db.collection('audit_logs').countDocuments({
          $or: [{ data: { $lt: cutoffIso } }, { timestamp: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
        })
      : 0;
    const auditStat = colecoesDetalhes.find((c) => c.nome === 'audit_logs');
    const auditAvgKB =
      auditStat && auditStat.documentos > 0 ? Math.max(0.5, auditStat.dataKB / auditStat.documentos) : 0.8;

    // 5. Notificações de tutor já lidas/resolvidas mais antigas que diasRetencao
    const notifLidasAntigasCount = colNames.includes('notificacoes_tutor')
      ? await db.collection('notificacoes_tutor').countDocuments({
          $and: [
            { $or: [{ lida: true }, { ciente: true }, { resolvida: true }] },
            { $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }] }
          ]
        })
      : 0;

    // 6. Comunicados arquivados do mural com mais de diasRetencao
    const muralArquivadosAntigosCount = colNames.includes('mural_recados_memoria')
      ? await db.collection('mural_recados_memoria').countDocuments({
          arquivado: true,
          $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
        })
      : 0;

    const acoesDisponiveis = [
      {
        id: 'colecoes_orfas_vazias',
        titulo: 'Remover coleções vazias obsoletas de cache',
        descricao:
          colecoesOrfasVazias.length > 0
            ? `Remove ${colecoesOrfasVazias.length} coleção(ões) sem nenhum documento (${colecoesOrfasVazias.map((c) => c.nome).join(', ')}). Libera blocos alocados em disco.`
            : 'Nenhuma coleção órfã vazia encontrada no momento.',
        itensAfetados: colecoesOrfasVazias.length,
        economiaEstimadaKB: orfasStorageKB,
        risco: 'NENHUM' as const,
        recomendado: true
      },
      {
        id: 'backup_temporario_horario',
        titulo: 'Limpar rascunho antigo de pré-integração de horário',
        descricao:
          'Remove apenas o snapshot temporário "backup_antes_integracao_horario" em config_escola. Não afeta o horário vigente nem o Calendário Escolar.',
        itensAfetados: backupHorarioDoc ? 1 : 0,
        economiaEstimadaKB: backupHorarioKB,
        risco: 'NENHUM' as const,
        recomendado: true
      },
      {
        id: 'logs_auditoria_legado',
        titulo: 'Limpar coleção legada "logs_auditoria"',
        descricao:
          'Remove registros antigos do formato legado (o sistema já grava trilha oficial unificada em "audit_logs").',
        itensAfetados: logsLegadoCount,
        economiaEstimadaKB: logsLegadoCount > 0 ? logsLegadoKB : 0,
        risco: 'BAIXO' as const,
        recomendado: true
      },
      {
        id: 'audit_logs_antigos',
        titulo: `Purgar logs de auditoria com mais de ${diasRetencao} dias`,
        descricao: `Mantém integralmente os últimos ${diasRetencao} dias em "audit_logs" e remove apenas eventos antigos de sistema.`,
        itensAfetados: auditLogsAntigosCount,
        economiaEstimadaKB: Math.round(auditLogsAntigosCount * auditAvgKB),
        risco: 'BAIXO' as const,
        recomendado: true
      },
      {
        id: 'notificacoes_tutor_lidas',
        titulo: `Limpar alertas de tutoria já lidos (> ${diasRetencao} dias)`,
        descricao: `Remove apenas notificações já marcadas como lidas/resolvidas há mais de ${diasRetencao} dias. Alertas pendentes permanecem intactos.`,
        itensAfetados: notifLidasAntigasCount,
        economiaEstimadaKB: Math.round(notifLidasAntigasCount * 0.8),
        risco: 'NENHUM' as const,
        recomendado: true
      },
      {
        id: 'mural_arquivados_antigos',
        titulo: `Excluir comunicados arquivados do Mural (> ${diasRetencao} dias)`,
        descricao: `Remove apenas recados já arquivados há mais de ${diasRetencao} dias. Comunicados ativos e fixados não são tocados.`,
        itensAfetados: muralArquivadosAntigosCount,
        economiaEstimadaKB: Math.round(muralArquivadosAntigosCount * 12),
        risco: 'BAIXO' as const,
        recomendado: false
      }
    ];

    const dataSizeMB = Number((Number(dbStats?.dataSize || 0) / 1024).toFixed(2));
    const storageSizeMB = Number((Number(dbStats?.storageSize || 0) / 1024).toFixed(2));
    const indexSizeMB = Number((Number(dbStats?.indexSize || 0) / 1024).toFixed(2));
    const totalDiskMB = Number((storageSizeMB + indexSizeMB).toFixed(2));
    const quotaMB = 512;

    return {
      dbName: db.databaseName || 'escola_clovis',
      diasRetencao,
      resumo: {
        totalColecoes: colNames.length,
        totalDocumentos: Number(dbStats?.objects || 0),
        dataSizeMB,
        storageSizeMB,
        indexSizeMB,
        totalDiskMB,
        quotaMB,
        percentualUsoQuota: Number(((totalDiskMB / quotaMB) * 100).toFixed(1))
      },
      acoesDisponiveis,
      colecoesDetalhes,
      dadosProtegidos: [
        'Estudantes, Notas, Frequência e Dossiês',
        'Ocorrências, Atrasos e Busca Ativa',
        'Módulo AEE (Estudo de Caso, PAEE, Acolhimento, Relatório e PEI)',
        'Documentos (Guias de Aprendizagem e Calendário Escolar)',
        'Conselhos de Bimestre, Atas, PDCA, Horários e Usuários'
      ]
    };
  }

  app.get('/api/admin/db-health', async (req, res) => {
    try {
      const realUser = await requireDiretorUser(req, res);
      if (!realUser) return;

      const diasRetencao = Number(req.query?.diasRetencao || 60);
      const diagnostico = await diagnosticarSaudeBanco(diasRetencao);
      res.setHeader('Cache-Control', 'no-store');
      res.json(diagnostico);
    } catch (err: any) {
      console.error('[API Admin DB Health] Erro:', err?.message || err);
      res.status(500).json({ error: 'Erro ao diagnosticar o espaço do MongoDB Atlas.' });
    }
  });

  app.post('/api/admin/db-cleanup', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const acoesRaw = Array.isArray(req.body?.acoes) ? req.body.acoes : [];
      const acoes = Array.from(
        new Set(
          acoesRaw
            .map((a: any) => String(a || '').trim())
            .filter((a: string) => SAFE_CLEANUP_ACTION_IDS.has(a))
        )
      ) as string[];

      if (acoes.length === 0) {
        return res.status(400).json({ error: 'Selecione ao menos uma ação segura de limpeza válida.' });
      }

      const diasRetencao = Math.min(365, Math.max(30, Math.round(Number(req.body?.diasRetencao || 60))));
      const cutoffIso = new Date(Date.now() - diasRetencao * 24 * 60 * 60 * 1000).toISOString();

      const db = await getDatabase();
      const colsRaw = await db.listCollections().toArray();
      const existingCols = new Set(colsRaw.map((c) => String(c.name || '').trim()));

      const resultados: Array<{ acao: string; removidos: number; detalhe: string }> = [];
      let totalRemovidos = 0;

      for (const acao of acoes) {
        if (acao === 'colecoes_orfas_vazias') {
          let removidasCols = 0;
          const nomesRemovidos: string[] = [];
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
            detalhe:
              removidasCols > 0
                ? `Coleções vazias removidas: ${nomesRemovidos.join(', ')}.`
                : 'Nenhuma coleção vazia elegível encontrada.'
          });
        } else if (acao === 'backup_temporario_horario') {
          let delCount = 0;
          if (existingCols.has('config_escola')) {
            const r = await db.collection('config_escola').deleteOne({ _id: 'backup_antes_integracao_horario' as any });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache('config_escola');
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe:
              delCount > 0
                ? 'Snapshot temporário pré-integração removido de config_escola.'
                : 'Nenhum snapshot temporário encontrado.'
          });
        } else if (acao === 'logs_auditoria_legado') {
          let delCount = 0;
          if (existingCols.has('logs_auditoria')) {
            delCount = await db.collection('logs_auditoria').countDocuments();
            await db.collection('logs_auditoria').drop();
            invalidateCollectionCache('logs_auditoria');
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe:
              delCount > 0
                ? `Coleção legada logs_auditoria removida (${delCount} registro(s)).`
                : 'Coleção legada já estava limpa.'
          });
        } else if (acao === 'audit_logs_antigos') {
          let delCount = 0;
          if (existingCols.has('audit_logs')) {
            const r = await db.collection('audit_logs').deleteMany({
              $or: [{ data: { $lt: cutoffIso } }, { timestamp: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
            });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache('audit_logs');
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: `${delCount} log(s) com mais de ${diasRetencao} dias removido(s).`
          });
        } else if (acao === 'notificacoes_tutor_lidas') {
          let delCount = 0;
          if (existingCols.has('notificacoes_tutor')) {
            const r = await db.collection('notificacoes_tutor').deleteMany({
              $and: [
                { $or: [{ lida: true }, { ciente: true }, { resolvida: true }] },
                { $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }] }
              ]
            });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache('notificacoes_tutor');
            if (delCount > 0) emitRealtimeChange('notificacoes_tutor', undefined, 'batch');
          }
          totalRemovidos += delCount;
          resultados.push({
            acao,
            removidos: delCount,
            detalhe: `${delCount} alerta(s) já lido(s) (> ${diasRetencao} dias) removido(s).`
          });
        } else if (acao === 'mural_arquivados_antigos') {
          let delCount = 0;
          if (existingCols.has('mural_recados_memoria')) {
            const r = await db.collection('mural_recados_memoria').deleteMany({
              arquivado: true,
              $or: [{ data: { $lt: cutoffIso } }, { criadoEm: { $lt: cutoffIso } }]
            });
            delCount = r.deletedCount || 0;
            invalidateCollectionCache('mural_recados_memoria');
            if (delCount > 0) emitRealtimeChange('mural_recados', undefined, 'batch');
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
    } catch (err: any) {
      console.error('[API Admin DB Cleanup] Erro:', err?.message || err);
      res.status(500).json({ error: 'Erro ao executar a limpeza segura do MongoDB Atlas.' });
    }
  });

  // ==========================================
  // ROTAS DE API DO BANCO DE DADOS (MONGODB ATLAS)
  // ==========================================

  // Health Check & Status da Conexão (executa ping real no cluster sem expor detalhes internos)
  app.get('/api/health', async (_req, res) => {
    const hasExplicitSessionSecret = Boolean(findEnvValueInsensitive(['SESSION_SECRET', 'AUTH_SECRET', 'JWT_SECRET']));
    const hasAuthSecret = Boolean(getAuthSecret());
    const hasMongoUri = Boolean(findEnvValueInsensitive(['MONGODB_URI']));
    try {
      await pingDatabase(3000);
      res.json({
        status: hasAuthSecret ? 'ok' : 'warning',
        connected: true,
        configured: {
          mongodb: hasMongoUri,
          sessionSecret: hasExplicitSessionSecret,
          authReady: hasAuthSecret
        }
      });
    } catch {
      res.status(200).json({
        status: 'warning',
        connected: false,
        configured: {
          mongodb: hasMongoUri,
          sessionSecret: hasExplicitSessionSecret,
          authReady: hasAuthSecret
        }
      });
    }
  });

  // POST: Autenticação direta contra a coleção 'usuarios' do MongoDB Atlas (com Token HMAC)
  app.post('/api/auth/login', async (req, res) => {
    if (!getAuthSecret()) {
      return res.status(500).json({
        error: 'Variáveis de ambiente MONGODB_URI e SESSION_SECRET não configuradas no servidor.'
      });
    }
    const { email, password } = req.body || {};
    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: 'E-mail é obrigatório' });
    }
    const senhaBruta = String(password ?? '');
    const senhaDigitada = senhaBruta.trim();
    if (!senhaDigitada) {
      return res.status(400).json({ error: 'Senha é obrigatória' });
    }

    const normalizarEmail = (u: any) =>
      String(u?.email || u?.login || u?.usuario || '').trim().toLowerCase();

    const extrairSenhaArmazenada = (u: any) => {
      const raw = u?.senha ?? u?.password ?? '';
      return raw === null || raw === undefined ? '' : String(raw);
    };

    const senhaConfere = (u: any) => {
      const armazenadaBruta = extrairSenhaArmazenada(u);
      const armazenadaTrim = armazenadaBruta.trim();
      if (!armazenadaTrim) return false;
      return armazenadaBruta === senhaBruta || armazenadaTrim === senhaDigitada;
    };

    try {
      const emailLower = String(email).trim().toLowerCase();
      let users: any[] = [];
      let dbUnavailable = false;
      try {
        users = await getDocs<any>('usuarios');
      } catch (dbErr: any) {
        dbUnavailable = true;
        console.warn('[API Auth] Falha temporária ao consultar coleção usuarios em cache:', dbErr?.message);
      }

      let user = users.find((u: any) => normalizarEmail(u) === emailLower && senhaConfere(u));
      let candidatesByEmail = users.filter((u: any) => normalizarEmail(u) === emailLower);

      // Fallback direto no MongoDB Atlas (ignora cache em RAM) caso usuário ou senha tenham sido alterados no banco
      if (!user) {
        try {
          const db = await getDatabase();
          const emailEscaped = emailLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const emailRegex = new RegExp(`^\\s*${emailEscaped}\\s*$`, 'i');
          const directDocs = await db
            .collection('usuarios')
            .find({
              $or: [
                { email: emailRegex },
                { login: emailRegex },
                { usuario: emailRegex }
              ]
            })
            .toArray();
          const formattedDirect = directDocs
            .map((d) => formatMongoDoc<any>(d))
            .filter(Boolean);
          if (formattedDirect.length > 0) {
            candidatesByEmail = formattedDirect;
            user = formattedDirect.find((u: any) => senhaConfere(u));
            if (user) {
              invalidateCollectionCache('usuarios');
            }
          }
          dbUnavailable = false;
        } catch (directErr: any) {
          if (users.length === 0) dbUnavailable = true;
          console.warn('[API Auth] Falha ao consultar MongoDB direto no login:', directErr?.message || directErr);
        }
      }

      if (!user) {
        if (dbUnavailable) {
          return res.status(503).json({
            error: 'Não foi possível conectar ao banco de dados MongoDB Atlas (falha de autenticação ou rede). Verifique a variável MONGODB_URI.'
          });
        }
        const reason =
          candidatesByEmail.length === 0
            ? 'usuário não encontrado na coleção usuarios'
            : candidatesByEmail.every((u) => !extrairSenhaArmazenada(u).trim())
            ? 'cadastro encontrado sem senha definida (campo senha/password vazio)'
            : 'senha informada não confere com o cadastro';
        console.warn(`[API Auth] Login recusado para "${emailLower}": ${reason}.`);
        return res.status(401).json({ error: 'Credenciais inválidas' });
      }

      const { _id, senha, password: _ignPass, passwordHash: _ignHash, salt: _ignSalt, ...dadosLimpos } = user;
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
    } catch (err: any) {
      console.error('[API Auth] Erro no login:', err.message);
      res.status(500).json({ error: 'Erro ao autenticar no banco de dados', details: err.message });
    }
  });

  // POST: Alterar a própria senha (permitido a qualquer usuário autenticado, alterando APENAS sua própria senha)
  app.post('/api/auth/alterar-senha', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória. Faça login novamente para alterar sua senha.' });
      }

      const senhaAtualBruta = String(req.body?.senhaAtual ?? '');
      const senhaAtual = senhaAtualBruta.trim();
      const novaSenha = String(req.body?.novaSenha || '').trim();

      if (!senhaAtual) {
        return res.status(400).json({ error: 'Informe sua senha atual.' });
      }
      if (!novaSenha || novaSenha.length < 4) {
        return res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
      }
      if (novaSenha.length > 100) {
        return res.status(400).json({ error: 'A nova senha excede o limite permitido.' });
      }

      const users = await getDocs<any>('usuarios');
      let userDoc = users.find((u: any) => {
        const uEmail = String(u?.email || '').trim().toLowerCase();
        const uId = String(u?.id || '').trim();
        return (uEmail && uEmail === realUser.email) || (uId && uId === realUser.id);
      });

      if (!userDoc) {
        const db = await getDatabase();
        const rawDoc = await db.collection('usuarios').findOne(
          realUser.email
            ? { email: { $regex: new RegExp(`^\\s*${realUser.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') } }
            : buildDocumentQuery(realUser.id)
        );
        userDoc = formatMongoDoc<any>(rawDoc) || undefined;
      }

      if (!userDoc || !userDoc.id) {
        return res.status(404).json({ error: 'Cadastro do usuário não encontrado no banco de dados.' });
      }

      const senhaArmazenadaBruta = String(userDoc.senha ?? userDoc.password ?? '');
      const senhaArmazenada = senhaArmazenadaBruta.trim();
      const senhaAtualConfere =
        Boolean(senhaArmazenada) &&
        (senhaArmazenadaBruta === senhaAtualBruta || senhaArmazenada === senhaAtual);

      if (!senhaAtualConfere) {
        return res.status(403).json({ error: 'A senha atual informada está incorreta.' });
      }

      // REGRA CRÍTICA: Nunca incluir id ou _id no payload de atualização
      await updateDoc('usuarios', String(userDoc.id), {
        senha: novaSenha,
        atualizadoEm: new Date().toISOString()
      });
      invalidateCollectionCache('usuarios');

      res.json({
        success: true,
        message: 'Senha alterada com sucesso!'
      });
    } catch (err: any) {
      console.error('[API Auth Alterar Senha] Erro:', err?.message || err);
      res.status(500).json({ error: 'Erro ao alterar a senha no servidor.' });
    }
  });

  // POST: Executar lote de operações (writeBatch) com blindagem de cargo real
  app.post('/api/db/batch', async (req, res) => {
    const { operations } = req.body;
    if (!Array.isArray(operations)) {
      return res.status(400).json({ error: 'Array de operações obrigatório' });
    }

    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const deleteCount = operations.filter((o: any) => o && o.type === 'delete').length;
      const isBulkDelete = deleteCount > 5;

      for (const op of operations) {
        if (!op || !op.collection) continue;
        const opType = op.type === 'delete' ? 'delete' : (op.type === 'update' ? 'update' : 'set');
        const authCheck = await authorizeDbOperation(realUser, {
          type: opType,
          collection: String(op.collection),
          id: op.id ? String(op.id) : undefined,
          data: op.data,
          isBulkDelete
        });
        if (!authCheck.allowed) {
          return res.status(authCheck.status).json({ error: authCheck.message });
        }
        if (opType !== 'delete' && op.data && typeof op.data === 'object') {
          op.data = normalizarPayloadAtrasoDb(String(op.collection), { ...op.data });
        }
      }

      await executeBatch(operations);
      res.json({ success: true, count: operations.length });
    } catch (err: any) {
      console.error('[API DB] Erro no executeBatch:', err.message);
      res.status(500).json({ error: 'Erro ao executar lote no MongoDB', details: err.message });
    }
  });

  // GET: Quantidade de documentos na coleção
  app.get('/api/db/:collection/count', async (req, res) => {
    const { collection } = req.params;
    const realColCount = resolveCollectionName(collection);
    if (realColCount === 'audit_logs' || realColCount === 'logs_auditoria') {
      return res.json({ count: 0 });
    }
    try {
      const count = await countDocs(collection, req.query);
      res.json({ count });
    } catch (err: any) {
      console.error(`[API DB] Erro ao contar em '${collection}':`, err.message);
      res.status(500).json({ error: `Erro ao contar em ${collection}`, details: err.message });
    }
  });

  function isBoasVindasRecado(doc: any): boolean {
    if (!doc) return false;
    const tit = String(doc.titulo || '').toLowerCase();
    const cont = String(doc.conteudo || '').toLowerCase();
    const idStr = String(doc.id || doc._id || '').toLowerCase();
    return (
      tit.includes('boas-vinda') ||
      tit.includes('boas vinda') ||
      tit.includes('ano letivo & orientações iniciais') ||
      tit.includes('diretrizes e calendário do ano letivo') ||
      cont.includes('sejam bem-vindos ao novo período letivo') ||
      cont.includes('bem-vindos ao novo período letivo') ||
      cont.includes('o calendário letivo 2026 já está disponível na aba de planejamento') ||
      idStr.startsWith('recado-inst')
    );
  }

  // GET: Buscar documentos de uma coleção (db.collection(nome).find({}).toArray())
  app.get('/api/db/:collection', async (req, res) => {
    const { collection } = req.params;
    const queryParams = { ...req.query };

    // Extrair parâmetros especiais de paginação, projeção e ordenação
    const limit = queryParams._limit ? parseInt(String(queryParams._limit), 10) : undefined;
    delete queryParams._limit;

    const rawInclude = String(queryParams._include || '').toLowerCase().trim();
    const include: 'lite' | 'notas' | 'full' | undefined =
      rawInclude === 'notas' || rawInclude === 'full' || rawInclude === 'lite'
        ? (rawInclude as 'lite' | 'notas' | 'full')
        : undefined;
    delete queryParams._include;

    const includeHistorico = String(queryParams._includeHistorico || queryParams.includeHistorico || '').trim() === '1';
    delete queryParams._includeHistorico;
    delete queryParams.includeHistorico;

    let sort: Record<string, any> | undefined;
    if (queryParams._sort) {
      const sortField = String(queryParams._sort);
      const sortOrder = String(queryParams._order || 'asc').toLowerCase() === 'desc' ? -1 : 1;
      sort = { [sortField]: sortOrder };
      delete queryParams._sort;
      delete queryParams._order;
    }

    try {
      const realColGet = resolveCollectionName(collection);
      if (realColGet === 'audit_logs' || realColGet === 'logs_auditoria') {
        return res.json([]);
      }
      if (realColGet === 'conselhos_bimestre') {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SUPERVISOR_ENSINO'].includes(realUserGet.realRole)) {
          return res.status(403).json({
            error: 'Acesso restrito: apenas Direção, Vice-Direção, CGPG e Supervisão de Ensino podem consultar dados do Conselho de Bimestre Especial.'
          });
        }
      }

      if (
        realColGet === 'aee_paee' ||
        realColGet === 'aee_acolhimento' ||
        realColGet === 'aee_relatorio_bimestral' ||
        realColGet === 'aee_estudo_caso'
      ) {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PROF_AEE', 'SUPERVISOR_ENSINO'].includes(realUserGet.realRole)) {
          return res.status(403).json({
            error: 'Acesso restrito: apenas Prof AEE, CGPG, Vice-Direção, Direção, GOE e Supervisão de Ensino podem consultar documentos do módulo AEE.'
          });
        }
      }

      if (realColGet === 'aee_pei') {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (
          !realUserGet ||
          !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PROF_AEE', 'PROFESSOR', 'PROF_RECOMPOSICAO', 'PAAC', 'SUPERVISOR_ENSINO'].includes(
            realUserGet.realRole
          )
        ) {
          return res.status(403).json({
            error: 'Acesso restrito: apenas Professores Regentes, Prof AEE, CGPG, Vice-Direção, Direção, GOE e Supervisão podem consultar PEIs.'
          });
        }
      }

      if (realColGet === 'atas_escolares') {
        const realUserGet = await resolveRealAuthenticatedUser(req);
        if (!realUserGet || !['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC', 'SUPERVISOR_ENSINO'].includes(realUserGet.realRole)) {
          return res.status(403).json({
            error: 'Acesso restrito: apenas Direção, Vice-Direção, CGPG, PAAC, GOE e Supervisão podem consultar atas escolares.'
          });
        }
      }

      const ROLES_MODULO_PROFESSORES = ['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC', 'SECRETARIA', 'SUPERVISOR_ENSINO'];

      let realUserProfessoresGet: { id: string; email: string; realRole: string; nome?: string } | null = null;
      if (realColGet === 'professores_anotacoes') {
        realUserProfessoresGet = await resolveRealAuthenticatedUser(req);
        if (!realUserProfessoresGet) {
          return res.status(401).json({
            error: 'Autenticação obrigatória para consultar anotações do módulo Professores.'
          });
        }
        if (!ROLES_MODULO_PROFESSORES.includes(realUserProfessoresGet.realRole)) {
          return res.status(403).json({
            error: `Acesso restrito: o perfil "${realUserProfessoresGet.realRole}" não possui permissão no módulo Professores.`
          });
        }
      }

      const FAST_CACHED_COLLECTIONS = new Set([
        'alunos',
        'clovis_horarios_cache',
        'agenda_eventos',
        'tarefas_equipe',
        'mural_recados_memoria',
        'substituicoes_diarias',
        'substituicoes_pei',
        'frequencia_diaria',
        'ocorrencias',
        'busca_ativa',
        'notificacoes_tutor',
        'clovis_cadastro_professores',
        'clovis_periodos_aula',
        'configuracoes',
        'atas_escolares',
        'guias_aprendizagem',
        'modelos_documentos'
      ]);

      const isUnfilteredSimpleRead =
        !limit &&
        !sort &&
        !includeHistorico &&
        Object.keys(queryParams).length === 0 &&
        (!include || include === 'lite' || include === 'notas');

      const fastColCacheKey =
        isUnfilteredSimpleRead && FAST_CACHED_COLLECTIONS.has(realColGet)
          ? `db_col_${realColGet}::${include || 'default'}`
          : null;

      if (fastColCacheKey && sendCachedJsonOrBuild(req, res, fastColCacheKey)) {
        return;
      }

      let docs = await getDocs(collection, queryParams, { limit, sort, include, includeHistorico });

      if (fastColCacheKey && realColGet !== 'mural_recados_memoria') {
        sendCachedJsonOrBuild(req, res, fastColCacheKey, docs);
        return;
      }

      if (realColGet === 'usuarios') {
        const realUserUsuariosGet = await resolveRealAuthenticatedUser(req);
        const isDiretorCaller = realUserUsuariosGet?.realRole === 'DIRETOR';
        if (!isDiretorCaller) {
          docs = docs.map((u: any) => {
            if (!u || typeof u !== 'object') return u;
            const { senha, password, passwordHash, salt, resetToken, token, ...safeUser } = u;
            return {
              ...safeUser,
              acesso_login: Boolean(senha || safeUser.acesso_login)
            };
          });
        }
      }

      if (realColGet === 'professores_anotacoes' && realUserProfessoresGet) {
        docs = docs.filter((d: any) => podeVerAnotacaoProfessorServer(realUserProfessoresGet!.realRole, d));
      }

      if (realColGet === 'ocorrencias' || realColGet === 'registros') {
        const realUserOc = await resolveRealAuthenticatedUser(req);
        if (realUserOc && ['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(realUserOc.realRole)) {
          docs = docs.filter((d: any) => {
            if (!d || typeof d !== 'object') return false;
            if (d.isRelatorioPedagogico === true || d.isRelatorioPedagogicoIA === true) return false;
            const tipoNorm = String(d.tipo || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toUpperCase()
              .trim();
            return !tipoNorm.startsWith('RELATORIO PEDAGOGICO');
          });
        }
      }

      // Se for coleção de recados/mural, expurga qualquer resquício de boas-vindas do ano letivo
      // e garante que qualquer recado arquivado automaticamente seja desarquivado
      if (['mural_recados', 'mural_recados_memoria', 'mural'].includes(collection)) {
        const limpos: any[] = [];
        for (const d of docs) {
          if (isBoasVindasRecado(d) || d.tipo === 'ALERTA_PEDAGOGICO' || (d.titulo && String(d.titulo).startsWith('ALERTA PEDAGÓGICO:'))) {
            // Remove assincronamente do banco para que não retorne mais (silencioso para evitar loop em GET)
            deleteDoc(collection, d.id || String(d._id), { silent: true }).catch(() => {});
          } else {
            if (d.autoArquivadoEm || d.motivoAutoArquivamento || (d.arquivado && !d.arquivadoManualmente)) {
              d.arquivado = false;
              delete d.autoArquivadoEm;
              delete d.motivoAutoArquivamento;
              updateDoc(collection, d.id || String(d._id), {
                arquivado: false,
                autoArquivadoEm: null,
                motivoAutoArquivamento: null
              }, { silent: true }).catch(() => {});
            }
            limpos.push(d);
          }
        }
        docs = limpos;
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json(docs);
    } catch (err: any) {
      console.error(`[API DB] Erro ao buscar em '${collection}':`, err.message);
      res.status(500).json({
        error: `Erro ao buscar documentos da coleção ${collection}`,
        details: err.message
      });
    }
  });

  // GET: Busca inteligente de alunos diretamente no MongoDB Atlas (assíncrona, ultra-otimizada)
  app.get('/api/alunos/search', async (req, res) => {
    const q = String(req.query.q || req.query.search || req.query.termo || '').trim();
    const turma = req.query.turma ? String(req.query.turma).trim() : undefined;
    const status = req.query.status ? String(req.query.status).trim() : undefined;
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;

    try {
      const docs = await searchAlunosInDb(q, { turma, status, limit });
      res.json(docs);
    } catch (err: any) {
      console.error('[API Alunos Search] Erro ao buscar alunos no MongoDB:', err.message);
      res.status(500).json({
        error: 'Erro ao buscar alunos no MongoDB Atlas',
        details: err.message
      });
    }
  });

  // ==========================================
  // GET: BOOTSTRAP ULTRA-RÁPIDO DA TELA INICIAL (MODO FOCO vs MODO ANALÍTICO)
  // Substitui 10 requisições pesadas (~27.5MB) por 1 único pacote enxuto e comprimido (<150KB no Modo Foco)
  // ==========================================
  app.get('/api/home/bootstrap', async (req, res) => {
    const tStart = Date.now();
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para carregar a tela inicial.' });
      }
      const rawMode = String(req.query.mode || 'foco').toLowerCase().trim();
      const mode: 'foco' | 'analitico' = (rawMode === 'analitico' || rawMode === 'completo') ? 'analitico' : 'foco';
      const anoQuery = parseInt(String(req.query.ano || ''), 10);
      const anoParam = Number.isFinite(anoQuery) && anoQuery >= 2020 && anoQuery <= 2035
        ? anoQuery
        : (await obterAnoLetivoConfigServer(await getDatabase())).anoLetivo;

      const isDiretorBootstrap = realUser.realRole === 'DIRETOR';
      const bootstrapCacheKey = `home_bootstrap_${mode}_${anoParam}_${isDiretorBootstrap ? 'dir' : 'std'}`;
      if (sendCachedJsonOrBuild(req, res, bootstrapCacheKey)) {
        return;
      }

      const ehDoAno = (item: any): boolean => {
        if (!item || typeof item !== 'object') return true;
        if (item.encerradoNaVirada === true || item.arquivadoVirada === true) return false;
        if (Number(item.anoCorteVigencia) > anoParam) return false;
        const anoCampo = Number(item.anoLetivoRegistro || item.anoLetivoAlvo || item.anoLetivo || item.ano_letivo || item.ano || 0);
        if (anoCampo >= 2020 && anoCampo <= 2035) return anoCampo === anoParam;
        const dRaw = String(item.data || item.dataChamada || item.dataEvento || item.criadoEm || item.data_criacao || '').trim();
        const matchIso = dRaw.match(/^(\d{4})-/);
        if (matchIso) return Number(matchIso[1]) === anoParam;
        const matchBr = dRaw.match(/\/(\d{4})$/);
        if (matchBr) return Number(matchBr[1]) === anoParam;
        return true;
      };

    const parsePct = (v: any): number | null => {
      if (v === null || v === undefined || v === '') return null;
      if (typeof v === 'number' && !isNaN(v)) return v;
      const s = String(v).replace('%', '').replace(',', '.').trim();
      const n = parseFloat(s);
      return isNaN(n) ? null : n;
    };

    const projetarAlunoLeve = (a: any) => {
      const fn = a.fechamento_notas || a.fechamentos || a.notas;
      let fechamentoFreq: number | null = null;
      let mapaoPendente: boolean | null = null;
      if (fn && typeof fn === 'object') {
        for (const bim of ['4B', '3B', '2B', '1B']) {
          const bf = parsePct(fn[bim]?.frequencia);
          if (bf !== null) {
            fechamentoFreq = bf;
            break;
          }
        }
        const tem1B = !!(fn['1B'] && fn['1B'].disciplinas && Object.keys(fn['1B'].disciplinas).length > 0);
        const tem2B = !!(fn['2B'] && fn['2B'].disciplinas && Object.keys(fn['2B'].disciplinas).length > 0);
        const tem3B = !!(fn['3B'] && fn['3B'].disciplinas && Object.keys(fn['3B'].disciplinas).length > 0);
        mapaoPendente = !tem1B || !tem2B || !tem3B;
      }

      return {
        id: a.id || a.ra,
        ra: String(a.ra || a.id || ''),
        nome: a.nome || '',
        turma: a.turma || '',
        segmento: a.segmento || '',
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

    const projetarOcorrenciaLeve = (o: any) => ({
      id: o.id,
      ra: o.ra,
      nomeAluno: o.nomeAluno || o.alunoNome || o.aluno,
      turma: o.turma || o.alunoTurma,
      tipo: o.tipo,
      categoria: o.categoria,
      origem: o.origem,
      descricao: typeof o.descricao === 'string' && o.descricao.length > 420 ? o.descricao.slice(0, 420) + '…' : o.descricao,
      observacao: typeof o.observacao === 'string' && o.observacao.length > 260 ? o.observacao.slice(0, 260) + '…' : o.observacao,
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

    const projetarRecadoLeve = (r: any) => ({
      ...r,
      cientes: Array.isArray(r.cientes)
        ? r.cientes.map((c: any) => (
            typeof c === 'string'
              ? { nome: c }
              : { nome: c?.nome || '', email: c?.email || '', cargo: c?.cargo || '', data: c?.data || c?.dataCiencia || '' }
          ))
        : []
    });

    const projetarHorarioLeve = (h: any) => ({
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

      const agora = new Date();
      const inicioMesIso = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-01`;

      // Busca ocorrências sem bloquear o Modo Foco em 5.896 documentos se o cache ainda estiver aquecendo
      const carregarOcorrenciasParaModo = async (): Promise<{ list: any[]; total: number; parcial: boolean }> => {
        if (mode === 'analitico' || isCollectionCached('ocorrencias')) {
          const todas = await getDocs('ocorrencias');
          const doAno = todas.filter(ehDoAno);
          doAno.sort((a: any, b: any) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime());

          if (mode === 'analitico') {
            return { list: doAno.map(projetarOcorrenciaLeve), total: doAno.length, parcial: false };
          }

          // Modo Foco: alertas pedagógicos não atendidos + atrasos do mês + 40 ocorrências mais recentes
          const seen = new Set<string>();
          const focoList: any[] = [];
          const addItem = (o: any) => {
            const k = String(o.id || '');
            if (k && seen.has(k)) return;
            if (k) seen.add(k);
            focoList.push(projetarOcorrenciaLeve(o));
          };

          for (const o of doAno) {
            const isNotif = (o.notificarDirecao === true || o.notificar_direcao === true || o.notificarGestao === true) &&
              !(o.notificacaoAtendida === true || o.atendida === true || o.resolvida === true);
            const dataStr = String(o.data || o.criadoEm || '').slice(0, 10);
            const isAtrasoMes = dataStr >= inicioMesIso && (
              o.isAtraso === true ||
              String(o.tipo || '').toUpperCase().includes('ATRASO') ||
              String(o.categoria || '').toUpperCase().includes('ATRASO')
            );
            if (isNotif || isAtrasoMes) addItem(o);
          }
          for (const o of doAno.slice(0, 40)) {
            addItem(o);
          }
          return { list: focoList, total: doAno.length, parcial: true };
        }

        // Cache frio no Modo Foco: consulta ultrarrápida usando apenas índice nativo _id (-1) + projeção enxuta
        if (coldFocoOcorrenciasCache && coldFocoOcorrenciasCache.ano === anoParam && (Date.now() - coldFocoOcorrenciasCache.ts) < 60_000) {
          return { list: coldFocoOcorrenciasCache.list, total: coldFocoOcorrenciasCache.total, parcial: true };
        }
        const db = await getDatabase();
        const ocProjection = {
          id: 1, ra: 1, nomeAluno: 1, alunoNome: 1, aluno: 1, turma: 1, alunoTurma: 1,
          tipo: 1, categoria: 1, origem: 1, descricao: 1, observacao: 1, data: 1,
          criadoEm: 1, horarioAtraso: 1, motivo: 1, justificado: 1, isAtraso: 1, isDispensa: 1,
          autor: 1, autor_nome: 1, autor_cargo: 1, notificarDirecao: 1, notificar_direcao: 1,
          notificarGestao: 1, notificacaoAtendida: 1, atendida: 1, resolvida: 1, anoLetivo: 1,
          anoLetivoRegistro: 1, encerradoNaVirada: 1, arquivadoVirada: 1, anoCorteVigencia: 1
        };
        const recentesRaw = await db.collection('ocorrencias')
          .find({ encerradoNaVirada: { $ne: true }, arquivadoVirada: { $ne: true } }, { projection: ocProjection })
          .sort({ _id: -1 })
          .limit(200)
          .toArray();
        const formatted = recentesRaw
          .map(rawDoc => formatMongoDoc(rawDoc))
          .filter((fmt): fmt is Record<string, any> => Boolean(fmt && ehDoAno(fmt)));
        formatted.sort((a: any, b: any) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime());
        const projectedList = formatted.map(projetarOcorrenciaLeve);
        coldFocoOcorrenciasCache = { list: projectedList, total: projectedList.length, ts: Date.now(), ano: anoParam };
        return { list: projectedList, total: projectedList.length, parcial: true };
      };

      // Busca alunos de forma ultra-leve (~2.1 MB em RAM ou com notas se já aquecido)
      const carregarAlunosParaModo = async (): Promise<any[]> => {
        if (isCollectionCached('alunos__notas')) {
          const todosNotas = await getDocs('alunos', {}, { include: 'notas' });
          return todosNotas.map(projetarAlunoLeve);
        }
        if (mode === 'analitico' || isCollectionCached('alunos')) {
          const todos = await getDocs('alunos');
          return todos.map(projetarAlunoLeve);
        }
        if (coldFocoAlunosCache && (Date.now() - coldFocoAlunosCache.ts) < 60_000) {
          return coldFocoAlunosCache.list;
        }
        const db = await getDatabase();
        const rawDocs = await db.collection('alunos').find({}, {
          projection: {
            id: 1, ra: 1, nome: 1, turma: 1, segmento: 1, status: 1, situacao: 1, ativo: 1,
            tutor: 1, tutorNome: 1, nomeTutor: 1, tutor_2026: 1, tutor_2027: 1, anoLetivoAtivo: 1,
            presenca_anual: 1, presenca: 1, frequencia: 1, freq_sed: 1, sed_frequencia: 1,
            frequenciaAnual: 1, frequencia_atual: 1,
            faltasConsecutivas: 1, dias_seguidos_faltando: 1, faltas_consecutivas: 1,
            ultima_auditoria_sed: 1, data_auditoria_sed: 1, dataAuditoriaFreq: 1,
            dataAtualizacaoFreq: 1, atualizado_em: 1, updatedAt: 1, recomposicao: 1, aee: 1
          },
          batchSize: 1000
        }).toArray();
        const projected = rawDocs.map(d => formatMongoDoc(d)!).filter(Boolean).map(projetarAlunoLeve);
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
        getDocs('usuarios').catch(() => []),
        getDocs('mural_recados').catch(() => []),
        getDocs('rotina_equipe').catch(() => []),
        getDocs('eventos').catch(() => []),
        getDocs('horarios').catch(() => []),
        getDocs('substituicoes_diarias').catch(() => []),
        getDocs('frequencia_diaria').catch(() => []),
        getDocs('notificacoes_tutor').catch(() => []),
        carregarAlunosParaModo().catch(() => []),
        carregarOcorrenciasParaModo().catch(() => ({ list: [], total: 0, parcial: true }))
      ]);

      const recadosFiltrados = recadosRaw
        .filter((r: any) => ehDoAno(r) && !isBoasVindasRecado(r) && r.tipo !== 'ALERTA_PEDAGOGICO' && !(r.titulo && String(r.titulo).startsWith('ALERTA PEDAGÓGICO:')))
        .filter((r: any) => mode === 'analitico' ? true : !r.arquivado)
        .sort((a: any, b: any) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime())
        .map(projetarRecadoLeve);

      const tarefasFiltradas = tarefasRaw.filter(ehDoAno);
      const eventosFiltrados = eventosRaw
        .filter(ehDoAno)
        .sort((a: any, b: any) => new Date(a.data || 0).getTime() - new Date(b.data || 0).getTime());
      const substituicoesFiltradas = substituicoesRaw.filter(ehDoAno);
      const frequenciaFiltrada = frequenciaDiariaRaw.filter(ehDoAno);
      const notificacoesFiltradas = notificacoesTutorRaw
        .filter(ehDoAno)
        .sort((a: any, b: any) => new Date(b.criadoEm || b.data || 0).getTime() - new Date(a.criadoEm || a.data || 0).getTime());

      const usuariosSeguros = realUser.realRole === 'DIRETOR'
        ? usuariosRaw
        : usuariosRaw.map((u: any) => {
            if (!u || typeof u !== 'object') return u;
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
          geradoEm: new Date().toISOString()
        }
      };

      if (isCollectionCached('alunos') && isCollectionCached('ocorrencias')) {
        sendCachedJsonOrBuild(req, res, bootstrapCacheKey, bootstrapPayload);
        return;
      }
      res.json(bootstrapPayload);
    } catch (err: any) {
      console.error('[API Home Bootstrap] Erro ao montar pacote inicial:', err?.message || err);
      res.status(500).json({
        error: 'Erro ao carregar pacote inicial do banco de dados.',
        details: err?.message || String(err)
      });
    }
  });

  // GET: Buscar documento específico por ID ou RA
  app.get('/api/db/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;

    try {
      const canonicalDocCol = resolveCollectionName(collection);
      const isFreqDiaria = canonicalDocCol === 'frequencia_diaria';
      const wantFresh = String(req.query?.fresh || '') === '1';
      const fastDocCacheKey =
        !wantFresh && (canonicalDocCol === 'config_escola' || canonicalDocCol === 'configuracoes')
          ? `db_doc_${canonicalDocCol}::${String(id).trim()}`
          : null;
      if (fastDocCacheKey && sendCachedJsonOrBuild(req, res, fastDocCacheKey)) {
        return;
      }
      let doc = wantFresh ? await getDocFresh(collection, id) : await getDoc(collection, id);
      if (!doc && isFreqDiaria) {
        const matchData = String(id || '').match(/(\d{4}-\d{2}-\d{2})/);
        if (matchData) {
          const dataAlvo = matchData[1];
          const todosFreq = await getDocs<any>('frequencia_diaria');
          const candidatos = todosFreq
            .filter((item: any) => {
              if (!item || item.encerradoNaVirada === true || item.arquivadoVirada === true) return false;
              const dIso = String(item.data || item.dataChamada || '').slice(0, 10);
              return dIso === dataAlvo || String(item.id || '').includes(dataAlvo);
            })
            .sort((a: any, b: any) => String(a.atualizadoEm || '').localeCompare(String(b.atualizadoEm || '')));

          if (candidatos.length === 1) {
            doc = candidatos[0];
          } else if (candidatos.length > 1) {
            const ultimo = candidatos[candidatos.length - 1];
            const mergedRegistros: Record<string, any> = {};
            const turmasConcluidasSet = new Set<string>();
            candidatos.forEach((c: any) => {
              if (c.registros && typeof c.registros === 'object') {
                Object.assign(mergedRegistros, c.registros);
              }
              if (Array.isArray(c.turmasConcluidas)) {
                c.turmasConcluidas.forEach((t: string) => turmasConcluidasSet.add(t));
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
        return res.status(404).json({ error: 'Documento não encontrado' });
      }
      if (resolveCollectionName(collection) === 'professores_anotacoes') {
        const realUserDocGet = await resolveRealAuthenticatedUser(req);
        if (!realUserDocGet) {
          return res.status(401).json({
            error: 'Autenticação obrigatória para consultar anotações do módulo Professores.'
          });
        }
        if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC', 'SECRETARIA', 'SUPERVISOR_ENSINO'].includes(realUserDocGet.realRole)) {
          return res.status(403).json({
            error: `Acesso restrito: o perfil "${realUserDocGet.realRole}" não possui permissão no módulo Professores.`
          });
        }
        if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'SUPERVISOR_ENSINO'].includes(realUserDocGet.realRole)) {
          const nivelPorCargo: Record<string, number> = {
            DIRETOR: 1,
            SENIOR_GOE: 1,
            VICE_DIRETOR: 2,
            CGPG: 3,
            PAAC: 4,
            SECRETARIA: 5
          };
          const cargoNorm = normalizarRoleBackend((doc as any)?.autorCargo);
          const nivelRaw = Number((doc as any)?.autorNivel);
          const nivelItem =
            Number.isFinite(nivelRaw) && nivelRaw > 0
              ? nivelRaw
              : (nivelPorCargo[cargoNorm] ?? 999);
          const permitido =
            realUserDocGet.realRole === 'SECRETARIA'
              ? nivelItem === 5 || cargoNorm === 'SECRETARIA' || String((doc as any)?.autorCargo || '').toUpperCase().includes('SECRETAR')
              : nivelItem >= (nivelPorCargo[realUserDocGet.realRole] ?? 999);
          if (!permitido) {
            return res.status(403).json({
              error: 'Acesso negado: esta anotação está acima do seu nível de visibilidade no módulo Professores.'
            });
          }
        }
      }
      if (resolveCollectionName(collection) === 'usuarios' && doc && typeof doc === 'object') {
        const realUserDocGet = await resolveRealAuthenticatedUser(req);
        if (realUserDocGet?.realRole !== 'DIRETOR') {
          const { senha, password, passwordHash, salt, resetToken, token, ...safeUser } = doc as Record<string, any>;
          doc = {
            ...safeUser,
            acesso_login: Boolean(senha || safeUser.acesso_login)
          };
        }
      }
      if (['mural_recados', 'mural_recados_memoria', 'mural'].includes(collection) && isBoasVindasRecado(doc)) {
        deleteDoc(collection, id, { silent: true }).catch(() => {});
        return res.status(404).json({ error: 'Documento removido' });
      }
      if (fastDocCacheKey) {
        sendCachedJsonOrBuild(req, res, fastDocCacheKey, doc);
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json(doc);
    } catch (err: any) {
      console.error(`[API DB] Erro ao buscar documento em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao buscar documento ${id} em ${collection}`,
        details: err.message
      });
    }
  });

  // POST: Adicionar novo documento
  app.post('/api/db/:collection', async (req, res) => {
    const { collection } = req.params;
    const realColPost = resolveCollectionName(collection);
    if (realColPost === 'audit_logs' || realColPost === 'logs_auditoria') {
      return res.status(200).json({ success: true, disabled: true, id: 'audit-disabled' });
    }

    // Bloqueia categoricamente a duplicação ou inserção de mensagens de boas-vindas ao ano letivo
    if (['mural_recados', 'mural_recados_memoria', 'mural'].includes(collection) && isBoasVindasRecado(req.body)) {
      return res.status(200).json({ success: true, ignored: true, message: 'Mensagem de boas-vindas bloqueada para evitar duplicação.' });
    }

    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: 'create',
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
    } catch (err: any) {
      console.error(`[API DB] Erro ao adicionar em '${collection}':`, err.message);
      res.status(500).json({
        error: `Erro ao adicionar documento na coleção ${collection}`,
        details: err.message
      });
    }
  });

  // PUT: Salvar/Atualizar documento (setDoc com merge)
  app.put('/api/db/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: 'set',
        collection,
        id,
        data: req.body
      });
      if (!authCheck.allowed) {
        return res.status(authCheck.status).json({ error: authCheck.message });
      }

      // Cria uma cópia dos dados e remove as chaves de identificação
      const dadosLimpos = normalizarPayloadAtrasoDb(collection, { ...req.body });
      delete dadosLimpos.id;
      delete dadosLimpos._id;

      // Proteção de integridade e mesclagem atômica por RA para Chamada Diária (multi-usuário + bloqueio de cache de outro dia)
      if (resolveCollectionName(collection) === 'frequencia_diaria') {
        const idDateMatch = String(id || '').match(/(\d{4}-\d{2}-\d{2})/);
        const bodyDate = typeof dadosLimpos.data === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dadosLimpos.data)
          ? dadosLimpos.data.slice(0, 10)
          : '';
        const targetDate = idDateMatch?.[1] || bodyDate;

        if (idDateMatch?.[1] && bodyDate && idDateMatch[1] !== bodyDate) {
          return res.status(400).json({
            error: `Conflito de data detectado: documento ${idDateMatch[1]} não aceita registros de ${bodyDate}.`
          });
        }

        const existingDoc = await getDocFresh<any>('frequencia_diaria', id);
        const existingRegistros: Record<string, any> =
          existingDoc?.registros && typeof existingDoc.registros === 'object' ? existingDoc.registros : {};
        const mergedRegistros: Record<string, any> = { ...existingRegistros };

        const isSafeRaKey = (k: string) =>
          Boolean(k) &&
          !k.startsWith('$') &&
          !k.includes('.') &&
          k !== '__proto__' &&
          k !== 'constructor' &&
          k !== 'prototype';

        // 00:00 UTC equivale a 21:00 BRT do dia anterior (folga segura para fuso/relógio sem permitir dados do turno letivo anterior)
        const targetDateFloorMs = targetDate ? Date.parse(`${targetDate}T00:00:00.000Z`) : NaN;
        const isCrossDateStaleEntry = (entry: any): boolean => {
          if (!entry || typeof entry !== 'object') return true;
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

        const isDeltaMode =
          dadosLimpos.mergeMode === 'delta' &&
          dadosLimpos.registrosDelta &&
          typeof dadosLimpos.registrosDelta === 'object' &&
          !Array.isArray(dadosLimpos.registrosDelta);

        const incomingSource: Record<string, any> = isDeltaMode
          ? dadosLimpos.registrosDelta
          : dadosLimpos.registros && typeof dadosLimpos.registros === 'object' && !Array.isArray(dadosLimpos.registros)
          ? dadosLimpos.registros
          : {};

        let appliedCount = 0;
        let rejectedCrossDateCount = 0;

        for (const [raKey, rawEntry] of Object.entries(incomingSource)) {
          if (!isSafeRaKey(raKey) || !rawEntry || typeof rawEntry !== 'object') continue;
          const prev = mergedRegistros[raKey];

          // Se for registro vindo de outro dia (cache antigo), descarta para nunca atravessar a chamada atual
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
            const prevTs = String(prev.atualizadoEm || '');
            const nextTs = String(cleanEntry.atualizadoEm || '');
            const shouldReplace =
              !prevTs ||
              nextTs >= prevTs ||
              (cleanEntry.manualOverride === true && prev.manualOverride !== true);
            if (shouldReplace) {
              mergedRegistros[raKey] = cleanEntry;
              appliedCount++;
            }
          }
        }

        delete dadosLimpos.registrosDelta;
        delete dadosLimpos.mergeMode;

        // Se o dia ainda não existe no banco e não sobrou nenhum registro válido (ex: cache antigo bloqueado), não cria documento vazio/corrompido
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
          new Set([
            ...(Array.isArray(existingDoc?.turmasConcluidas) ? existingDoc.turmasConcluidas : []),
            ...(Array.isArray(dadosLimpos.turmasConcluidas) ? dadosLimpos.turmasConcluidas : [])
          ])
        );

        const agoraIso = new Date().toISOString();
        const payloadFinal = {
          ...dadosLimpos,
          ...(targetDate ? { data: targetDate, anoLetivo: dadosLimpos.anoLetivo || targetDate.slice(0, 4) } : {}),
          registros: mergedRegistros,
          turmasConcluidas: turmasConcluidasMerged,
          statusChamada:
            existingDoc?.statusChamada === 'concluida' || dadosLimpos.statusChamada === 'concluida'
              ? 'concluida'
              : dadosLimpos.statusChamada || existingDoc?.statusChamada || 'em_andamento',
          atualizadoEm: agoraIso
        };

        await setDoc(collection, id, payloadFinal, { merge: true });
        return res.json({
          success: true,
          id,
          appliedCount,
          rejectedCrossDateCount,
          doc: { ...(existingDoc || {}), ...payloadFinal, id }
        });
      }

      // Salva passando apenas os dados limpos
      await setDoc(collection, id, dadosLimpos, { merge: true });
      res.json({ success: true, id });
    } catch (err: any) {
      console.error(`[API DB] Erro ao salvar em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao salvar documento ${id} na coleção ${collection}`,
        details: err.message
      });
    }
  });

  // PATCH: Atualização parcial de documento (updateDoc)
  app.patch('/api/db/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: 'update',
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
    } catch (err: any) {
      console.error(`[API DB] Erro ao atualizar em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao atualizar documento ${id} na coleção ${collection}`,
        details: err.message
      });
    }
  });

  // DELETE: Remover documento
  app.delete('/api/db/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;

    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      const authCheck = await authorizeDbOperation(realUser, {
        type: 'delete',
        collection,
        id
      });
      if (!authCheck.allowed) {
        return res.status(authCheck.status).json({ error: authCheck.message });
      }

      await deleteDoc(collection, id);
      res.json({ success: true, id });
    } catch (err: any) {
      console.error(`[API DB] Erro ao deletar em '${collection}/${id}':`, err.message);
      res.status(500).json({
        error: `Erro ao deletar documento ${id} na coleção ${collection}`,
        details: err.message
      });
    }
  });

  // ==========================================
  // ROTA DE PARSER DE BOLETIM ESCOLAR SED (PDF)
  // Extrai notas, faltas e frequências bimestrais automaticamente para estudantes transferidos
  // ==========================================
  app.post('/api/boletim/parse-pdf', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para processar boletins em PDF.' });
      }
      const { fileBase64, text: textParam, fileName } = req.body;

      let extractedText = '';

      if (fileBase64) {
        const cleanBase64 = String(fileBase64).replace(/^data:application\/pdf;base64,/, '');
        const buffer = Buffer.from(cleanBase64, 'base64');
        extractedText = await extractPdfTextFromBuffer(buffer);
      } else if (textParam) {
        extractedText = String(textParam);
      } else {
        return res.status(400).json({ error: 'Nenhum arquivo PDF ou texto fornecido.' });
      }

      if (!extractedText.trim() && !fileBase64) {
        return res.status(400).json({ error: 'Não foi possível extrair texto legível do arquivo PDF enviado.' });
      }

      let parsedData = parseBoletimSEDText(extractedText);

      // Se o parser via Regex não detectou disciplinas ou se o texto extraído for insuficiente,
      // utiliza a IA Gemini 4 Hydrogen com o binário do PDF para leitura multimodal
      const ai = getSharedGeminiClient();
      if (ai && (!parsedData.sucesso || parsedData.totalDisciplinas === 0)) {
        try {
          const prompt = `Analise este Boletim Escolar oficial da SED (Secretaria da Educação do Estado de São Paulo) e extraia um JSON estruturado com os dados cadastrais do aluno e o quadro completo de notas e faltas dos 4 bimestres (1B, 2B, 3B, 4B).
Rigorosamente retorne APENAS um JSON válido no formato:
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

          let aiResponse: any = null;
          const boletimModels = ['gemini-3.5-flash-lite', 'gemini-helium'];
          for (const modeloBoletim of boletimModels) {
            try {
              if (fileBase64) {
                const cleanBase64 = String(fileBase64).replace(/^data:application\/pdf;base64,/, '');
                aiResponse = await ai.models.generateContent({
                  model: modeloBoletim,
                  contents: [
                    {
                      role: 'user',
                      parts: [
                        { inlineData: { mimeType: 'application/pdf', data: cleanBase64 } },
                        { text: prompt }
                      ]
                    }
                  ],
                  config: {
                    responseMimeType: 'application/json'
                  }
                });
              } else {
                aiResponse = await ai.models.generateContent({
                  model: modeloBoletim,
                  contents: [
                    {
                      role: 'user',
                      parts: [
                        { text: `${prompt}\n\nTexto Extraído do Boletim:\n${extractedText}` }
                      ]
                    }
                  ],
                  config: {
                    responseMimeType: 'application/json'
                  }
                });
              }
              if (aiResponse?.text) break;
            } catch (boletimModelErr: any) {
              console.warn(`[API Boletim PDF] Modelo ${modeloBoletim} falhou:`, boletimModelErr?.message);
            }
          }

          const responseText = aiResponse?.text || '';
          const cleanedJson = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
          const aiParsed = JSON.parse(cleanedJson);
          if (aiParsed && aiParsed.bimestres) {
            parsedData = { ...parsedData, ...aiParsed, sucesso: true };
          }
        } catch (aiErr) {
          console.warn('[API Boletim PDF] Fallback Gemini warning:', aiErr);
        }
      }

      // Sanitizar nomes e chaves de disciplinas removendo códigos numéricos SED residuais (ex: 1813)
      if (parsedData && parsedData.bimestres) {
        for (const bKey of ['1B', '2B', '3B', '4B'] as const) {
          const b = parsedData.bimestres[bKey];
          if (b && b.disciplinas) {
            const cleanDiscs: Record<string, any> = {};
            for (const [k, d] of Object.entries(b.disciplinas as Record<string, any>)) {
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
        fileName: fileName || 'boletim_escolar.pdf'
      });
    } catch (err: any) {
      console.error('[API Boletim PDF] Erro ao processar PDF:', err);
      res.status(500).json({
        error: 'Erro ao processar e ler o arquivo PDF do boletim.',
        details: err.message
      });
    }
  });

  // ==========================================
  // ROTA: PARSER E AUDITORIA DE FREQUÊNCIA DIÁRIA SED (PDF / LOTE MULTI-TURMAS)
  // Processa Relatório de Consulta de Frequência Oficial por Turma / RA em lote
  // ==========================================
  app.post('/api/frequencia-sed/parse-pdf', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para processar frequência da SED.' });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: perfil sem permissão para auditoria de frequência SED.' });
      }
      const { fileBase64, text: textParam, fileName, files } = req.body;

      // Buscar estudantes no banco uma única vez para cruzar RAs em tempo real
      let alunosDb: any[] = [];
      try {
        const db = await getDatabase();
        alunosDb = await db.collection('alunos').find({}).toArray();
      } catch (dbErr) {
        console.warn('[API Frequência SED] Banco de dados inacessível para pareamento:', dbErr);
      }

      // Função auxiliar para extrair texto de um buffer
      const extractTextFromBuffer = extractPdfTextFromBuffer;

      const turmasProcessadas: any[] = [];

      // 1. Caso de múltiplos arquivos enviados em lote
      if (Array.isArray(files) && files.length > 0) {
        for (const item of files) {
          try {
            let itemText = '';
            if (item.fileBase64) {
              const cleanBase64 = String(item.fileBase64).replace(/^data:application\/pdf;base64,/, '');
              const buffer = Buffer.from(cleanBase64, 'base64');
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
          } catch (itemErr: any) {
            console.warn(`[API Frequência SED] Falha no arquivo ${item.fileName}:`, itemErr.message);
          }
        }
      } else {
        // 2. Caso de arquivo único ou texto
        let extractedText = '';
        if (fileBase64) {
          const cleanBase64 = String(fileBase64).replace(/^data:application\/pdf;base64,/, '');
          const buffer = Buffer.from(cleanBase64, 'base64');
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
        return res.status(400).json({ error: 'Nenhum estudante ou turma válida identificada nos arquivos enviados.' });
      }

      // Totais Consolidados Gerais
      let totalEstudantesGeral = 0;
      let totalAulasDadasGeral = 0;
      let somaMedias = 0;
      let totalCriticosGeral = 0;
      let totalPararamGeral = 0;
      let totalContinuamGeral = 0;
      let total100Geral = 0;

      turmasProcessadas.forEach(t => {
        totalEstudantesGeral += t.alunos.length;
        totalAulasDadasGeral += t.totalAulasDadas;
        somaMedias += t.taxaPresencaMediaTurma;
        totalCriticosGeral += t.totais.alunosRiscoCritico;
        totalPararamGeral += t.totais.alunosPararamDeFaltar;
        totalContinuamGeral += t.totais.alunosContinuamFaltando;
        total100Geral += t.totais.alunos100Presenca;
      });

      const mediaPresencaGeral = turmasProcessadas.length > 0
        ? Number((somaMedias / turmasProcessadas.length).toFixed(1))
        : 0;

      res.json({
        sucesso: true,
        dados: turmasProcessadas[0], // Retrocompatibilidade com visualização individual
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
        fileName: fileName || (files?.length ? `${files.length}_turmas.pdf` : 'relatorio_frequencia.pdf')
      });
    } catch (err: any) {
      console.error('[API Frequência SED] Erro ao processar frequência:', err);
      res.status(500).json({
        error: 'Erro ao processar o relatório de frequência SED.',
        details: err.message
      });
    }
  });

  // ==========================================
  // MÓDULO ESPECIAL (RESTRITO): CONSELHO DE BIMESTRE (DIREÇÃO, VICE E CGPG)
  // ==========================================
  const ROLES_CONSELHO_ESPECIAL = new Set(['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG']);

  async function requireConselhoEspecialUser(req: express.Request, res: express.Response) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: 'Autenticação obrigatória para acessar o Módulo Especial do Conselho de Bimestre.' });
      return null;
    }
    const isReadOnlySupervisor = req.method === 'GET' && realUser.realRole === 'SUPERVISOR_ENSINO';
    if (!ROLES_CONSELHO_ESPECIAL.has(realUser.realRole) && !isReadOnlySupervisor) {
      res.status(403).json({
        error: `Acesso restrito: apenas Direção, Vice-Direção e CGPG podem acessar o Módulo Especial (perfil: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }

  // POST: Parsear 1 ou mais PDFs oficiais do Mapão SED ("Registro e Controle do Rendimento Escolar")
  app.post('/api/conselho-especial/parse-mapao', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      const { files, fileBase64, fileName, text: textParam } = req.body || {};

      const extractTextFromBuffer = extractPdfTextFromBuffer;

      const itens = Array.isArray(files) && files.length > 0
        ? files
        : [{ fileBase64, fileName: fileName || 'mapao_sed.pdf', text: textParam }];

      const mapoes: any[] = [];
      const erros: string[] = [];

      for (const item of itens) {
        const nomeArq = String(item?.fileName || 'mapao_sed.pdf');
        try {
          let texto = '';
          if (item?.fileBase64) {
            const cleanB64 = String(item.fileBase64).replace(/^data:[^;]+;base64,/, '');
            const buf = Buffer.from(cleanB64, 'base64');
            texto = await extractTextFromBuffer(buf);
          } else if (item?.text) {
            texto = String(item.text);
          }

          if (!texto || texto.trim().length < 20) {
            erros.push(`${nomeArq}: arquivo PDF sem texto legível.`);
            continue;
          }

          const parsed = parseMapaoConselhoText(texto, nomeArq);
          if (parsed.sucesso && parsed.alunos.length > 0) {
            mapoes.push(parsed);
          } else {
            erros.push(`${nomeArq}: ${parsed.mensagem || 'nenhum estudante localizado no Mapão.'}`);
          }
        } catch (itemErr: any) {
          erros.push(`${nomeArq}: ${itemErr?.message || 'erro ao ler PDF.'}`);
        }
      }

      if (mapoes.length === 0) {
        return res.status(400).json({
          sucesso: false,
          error: erros[0] || 'Nenhum Mapão válido foi identificado nos arquivos enviados.',
          erros
        });
      }

      res.json({
        sucesso: true,
        mapoes,
        erros
      });
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao processar Mapão:', err);
      res.status(500).json({ error: 'Erro ao processar o PDF do Mapão.', details: err.message });
    }
  });

  // GET: Listar turmas salvas do Conselho de Bimestre (consulta indexada por ano/bimestre + cache pré-comprimido em RAM)
  app.get('/api/conselho-especial/turmas', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      const bimFilter =
        req.query.bimestreKey && String(req.query.bimestreKey).toUpperCase() !== 'TODOS'
          ? String(req.query.bimestreKey).toUpperCase()
          : '';
      const anoParsed = req.query.anoLetivo ? parseInt(String(req.query.anoLetivo), 10) : NaN;
      const anoFilter = !Number.isNaN(anoParsed) ? anoParsed : null;

      const cacheKey = `conselho_turmas_${anoFilter ?? 'ALL'}_${bimFilter || 'ALL'}`;
      if (sendCachedJsonOrBuild(req, res, cacheKey)) {
        return;
      }

      let filtrados: any[] = [];
      if (anoFilter !== null || bimFilter) {
        // Consulta indexada diretamente no MongoDB — evita baixar 7+ MB de 2026 quando o usuário abre 2027 (76s -> <50ms)
        const db = await getDatabase();
        const mongoQuery: Record<string, any> = {};
        if (anoFilter !== null) {
          mongoQuery['metadata.anoLetivo'] = { $in: [anoFilter, String(anoFilter)] };
        }
        if (bimFilter) {
          mongoQuery['metadata.bimestreKey'] = bimFilter;
        }
        const rawDocs = await db.collection('conselhos_bimestre').find(mongoQuery, { batchSize: 20 }).toArray();
        filtrados = rawDocs.map((d) => formatMongoDoc(d)).filter(Boolean);
      } else {
        const allDocs = await getDocs<any>('conselhos_bimestre');
        filtrados = allDocs.filter((d) => d && typeof d === 'object');
      }

      const formatados = filtrados.map(d => {
        const { _id, id: _legacyId, ...rest } = d;
        return {
          ...rest,
          docId: rest.docId || _legacyId || _id?.toString?.() || rest.chaveTurmaBimestre
        };
      });

      sendCachedJsonOrBuild(req, res, cacheKey, { sucesso: true, turmas: formatados });
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao listar turmas:', err);
      res.status(500).json({ error: 'Erro ao carregar conselhos salvos.', details: err.message });
    }
  });

  // POST: Salvar ou atualizar Mapão de uma turma (preservando deliberações/ata e sincronizando boletim em alunos)
  app.post('/api/conselho-especial/salvar-turma', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      const { metadata, alunosRaw, observacoesGeraisTurma, sincronizarBoletimAlunos = true } = req.body || {};
      if (!metadata || !metadata.turmaNormalizada || !Array.isArray(alunosRaw)) {
        return res.status(400).json({ error: 'Dados do Mapão incompletos para gravação.' });
      }

      const db = await getDatabase();
      const cfgAnoCons = await obterAnoLetivoConfigServer(db);
      const bimKey = String(metadata.bimestreKey || '3B').toUpperCase();
      const anoNum = Number(metadata.anoLetivo) || cfgAnoCons.anoLetivo;
      const turmaNorm = normalizarTurmaMapao(String(metadata.turmaNormalizada || metadata.turmaOriginal || ''));
      const chaveTurmaBimestre = gerarChaveTurmaBimestre(
        anoNum,
        bimKey as any,
        turmaNorm
      );

      const col = db.collection('conselhos_bimestre');
      const existing = await col.findOne({ chaveTurmaBimestre });
      const nowIso = new Date().toISOString();

      // REGRA OFICIAL DO CONSELHO FINAL (5º CONCEITO):
      // Lista de alunos e TODAS as faltas/frequências vêm do 4º Bimestre (4B);
      // SOMENTE a nota final vem do último mapão (FINAL).
      let metadataFinalParaSalvar = { ...metadata, turmaNormalizada: turmaNorm, anoLetivo: anoNum };
      let alunosParaSalvar = alunosRaw;
      let alunosRawFinalOriginal: any[] | undefined = undefined;

      if (bimKey === 'FINAL') {
        alunosRawFinalOriginal = alunosRaw;
        const chave4B = gerarChaveTurmaBimestre(anoNum, '4B', turmaNorm);
        let doc4B: any = await col.findOne({ chaveTurmaBimestre: chave4B });

        // Se o 4º Bimestre ainda não foi salvo em conselhos_bimestre, busca diretamente de alunos.fechamento_notas.4B
        if (!doc4B || !Array.isArray(doc4B.alunosRaw) || doc4B.alunosRaw.length === 0) {
          const alunosCom4B = await db
            .collection('alunos')
            .find({ 'fechamento_notas.4B': { $exists: true } })
            .toArray();
          const sintetizados4B = construirConselhoTurmasDeBoletinsAlunos(alunosCom4B, anoNum, []);
          doc4B = sintetizados4B.find(
            t =>
              t.metadata?.bimestreKey === '4B' &&
              normalizarTurmaMapao(t.metadata?.turmaNormalizada || '') === turmaNorm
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
            bimestreKey: 'FINAL',
            tipoFechamento: mesclado.possuiNotasFinais
              ? 'Conselho Final (Alunos e Faltas 4ºB · Notas Mapão Final)'
              : 'Conselho Final (Base 4ºB — Aguardando Mapão Final)',
            totalAulasDadas: doc4B.metadata?.totalAulasDadas || metadata.totalAulasDadas || 0,
            totalAulasDadasEletiva: doc4B.metadata?.totalAulasDadasEletiva || metadata.totalAulasDadasEletiva || 0,
            disciplinas: mesclado.disciplinas,
            base4BConsolidada: true,
            possuiNotasMapaoFinal: mesclado.possuiNotasFinais,
            totalAlunosComNotaFinal: mesclado.totalComNotasFinais
          };
        }
      }

      // Nunca inclui campos id ou _id no payload persistido
      const payload: Record<string, any> = {
        chaveTurmaBimestre,
        metadata: metadataFinalParaSalvar,
        alunosRaw: alunosParaSalvar,
        ...(alunosRawFinalOriginal ? { alunosRawFinalOriginal } : {}),
        origemDados: 'MAPAO_UPLOAD',
        deliberacoes: existing?.deliberacoes && typeof existing.deliberacoes === 'object' ? existing.deliberacoes : {},
        observacoesGeraisTurma:
          observacoesGeraisTurma !== undefined
            ? String(observacoesGeraisTurma)
            : String(existing?.observacoesGeraisTurma || ''),
        ...(existing?.ataConselho ? { ataConselho: existing.ataConselho } : {}),
        importadoPor: user.nome || user.email,
        importadoEm: existing?.importadoEm || nowIso,
        atualizadoEm: nowIso
      };

      await col.updateOne(
        { chaveTurmaBimestre },
        { $set: payload },
        { upsert: true }
      );
      patchCollectionCacheItem('conselhos_bimestre', chaveTurmaBimestre, payload, true);

      // Se o 4º Bimestre foi atualizado e já existir um Conselho Final salvo desta turma, reconsolida automaticamente
      if (bimKey === '4B') {
        const chaveFinalExistente = gerarChaveTurmaBimestre(anoNum, 'FINAL', turmaNorm);
        const docFinalExistente = await col.findOne({ chaveTurmaBimestre: chaveFinalExistente });
        if (docFinalExistente) {
          const fonteNotasFinal = Array.isArray(docFinalExistente.alunosRawFinalOriginal)
            ? docFinalExistente.alunosRawFinalOriginal
            : docFinalExistente.alunosRaw || [];
          const reconsolidado = mesclarAlunosFinalCom4B(
            alunosParaSalvar,
            fonteNotasFinal,
            metadataFinalParaSalvar.disciplinas || [],
            docFinalExistente.metadata?.disciplinas || []
          );
          const finalReconPatch = {
            alunosRaw: reconsolidado.alunos,
            metadata: {
              ...(docFinalExistente.metadata || {}),
              totalAulasDadas: metadataFinalParaSalvar.totalAulasDadas || docFinalExistente.metadata?.totalAulasDadas || 0,
              totalAulasDadasEletiva:
                metadataFinalParaSalvar.totalAulasDadasEletiva || docFinalExistente.metadata?.totalAulasDadasEletiva || 0,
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
          patchCollectionCacheItem('conselhos_bimestre', chaveFinalExistente, finalReconPatch, true);
        }
      }

      // Sincroniza fechamento_notas.<bimKey> na coleção 'alunos' para manter o boletim escolar atualizado (mantendo cache RAM aquecido)
      let alunosBoletimSincronizados = 0;
      if (sincronizarBoletimAlunos !== false && alunosParaSalvar.length > 0) {
        try {
          const alunosCol = db.collection('alunos');
          const allAlunosDb = await getDocs<any>('alunos');

          const turmaChaveAlvo = gerarChaveTurma(String(metadata.turmaNormalizada || metadata.turmaOriginal || ''));
          const byTurma = allAlunosDb.filter(
            (a: any) => gerarChaveTurma(String(a.turma || a.serie || '')) === turmaChaveAlvo
          );

          const findAlunoMatch = (nomeMapao: string) => {
            const norm = normalizarTextoComparacao(nomeMapao);
            if (!norm) return null;
            const exMesma = byTurma.find((a: any) => normalizarTextoComparacao(a.nome) === norm);
            if (exMesma) return exMesma;
            const exEscola = allAlunosDb.find((a: any) => normalizarTextoComparacao(a.nome) === norm);
            if (exEscola) return exEscola;

            const tokens = norm.split(' ').filter(Boolean);
            if (tokens.length >= 2) {
              const pool = byTurma.length > 0 ? byTurma : allAlunosDb;
              return (
                pool.find((a: any) => {
                  const aTok = normalizarTextoComparacao(a.nome).split(' ').filter(Boolean);
                  if (aTok.length < 2) return false;
                  if (aTok[0] !== tokens[0] || aTok[aTok.length - 1] !== tokens[tokens.length - 1]) return false;
                  const setA = new Set(aTok);
                  const comuns = tokens.filter(t => setA.has(t)).length;
                  return comuns >= Math.min(aTok.length, tokens.length) * 0.7;
                }) || null
              );
            }
            return null;
          };

          const bulkOps: any[] = [];
          const cachePatches: Array<{ alunoId: string; setFields: Record<string, any> }> = [];
          for (const al of alunosParaSalvar) {
            if (!al?.nome) continue;
            const matched = findAlunoMatch(al.nome);
            const matchedKey = String(matched?.ra || matched?.id || '').trim();
            if (!matched || !matchedKey) continue;

            const disciplinasSync: Record<string, any> = {};
            if (al.disciplinas && typeof al.disciplinas === 'object') {
              for (const [dKey, dVal] of Object.entries<any>(al.disciplinas)) {
                const cleanNome = limparNomeDisciplina(dVal?.nome || dKey);
                if (!cleanNome) continue;
                disciplinasSync[cleanNome] = mesclarDisciplinaBoletim(disciplinasSync[cleanNome], {
                  nome: cleanNome,
                  codigo: String(dVal?.codigo || ''),
                  mencaoNota: String(dVal?.mencao ?? '-'),
                  notaNum: dVal?.notaNum ?? null,
                  faltas: Number(dVal?.faltas || 0) || 0,
                  ausenciaCompensada: Number(dVal?.ausenciaCompensada || 0) || 0,
                  aulasDadas: dVal?.aulasDadas ?? null,
                  numChamada: Number(al.numChamada || 0) || undefined,
                  abaixoBasico: Boolean(dVal?.notaVermelha)
                });
              }
            }

            const fechPayload = {
              bimestre: Number(metadataFinalParaSalvar.bimestre) || 3,
              bimestreKey: bimKey,
              anoLetivo: anoNum,
              turmaOriginal: String(metadataFinalParaSalvar.turmaOriginal || metadataFinalParaSalvar.turmaNormalizada || ''),
              tipoFechamento: String(metadataFinalParaSalvar.tipoFechamento || ''),
              totalAulasDadas: Number(metadataFinalParaSalvar.totalAulasDadas || 0) || 0,
              totalAulasDadasEletiva: Number(metadataFinalParaSalvar.totalAulasDadasEletiva || 0) || 0,
              totalFaltas: Number(al.totalFaltasBimestre || 0) || 0,
              frequenciaBimestre: String(al.freqBimestreStr || '—'),
              faltasTotalAno: Number(al.faltasTotalAno ?? al.totalFaltasBimestre ?? 0) || 0,
              frequenciaTotalAno: String(al.freqAnualStr || al.freqBimestreStr || '—'),
              mediaGeral: al.mediaGlobalNotas ?? null,
              qtdAbaixoBasico: Number(al.qtdNotasVermelhas || 0) || 0,
              disciplinas: disciplinasSync,
              atualizadoEm: nowIso
            };

            // Também preenche diretamente o campo `boletim` (b1/b2/b3/b4/final) para aparecer automaticamente no Dossiê e Impressão
            const campoBimMap: Record<string, 'b1' | 'b2' | 'b3' | 'b4' | 'final'> = {
              '1B': 'b1',
              '2B': 'b2',
              '3B': 'b3',
              '4B': 'b4',
              FINAL: 'final'
            };
            const campoBim = campoBimMap[bimKey];
            const novoBoletim: Record<string, any> =
              matched.boletim && typeof matched.boletim === 'object' ? { ...matched.boletim } : {};
            if (campoBim) {
              for (const [discNome, dSync] of Object.entries<any>(disciplinasSync)) {
                const atualDisc =
                  novoBoletim[discNome] && typeof novoBoletim[discNome] === 'object'
                    ? { ...novoBoletim[discNome] }
                    : {};
                const valorNota =
                  dSync?.mencaoNota && String(dSync.mencaoNota).trim() !== '-' && String(dSync.mencaoNota).trim() !== '—'
                    ? String(dSync.mencaoNota).trim()
                    : dSync?.notaNum !== null && dSync?.notaNum !== undefined
                      ? String(dSync.notaNum)
                      : '';
                if (valorNota) {
                  atualDisc[campoBim] = valorNota;
                  novoBoletim[discNome] = atualDisc;
                }
              }
            }

            const freqRawStr = String(al.freqAnualStr || al.freqBimestreStr || '').trim();
            const freqParsed = Number(freqRawStr.replace('%', '').replace(',', '.'));

            const setFields: Record<string, any> = {
              [`fechamento_notas.${bimKey}`]: fechPayload,
              ...(Object.keys(novoBoletim).length > 0 ? { boletim: novoBoletim } : {}),
              ...(Number.isFinite(freqParsed) && freqParsed >= 0 && freqParsed <= 100 && freqRawStr && freqRawStr !== '—'
                ? {
                    frequenciaAtual: freqParsed,
                    frequencia: freqParsed,
                    frequenciaAnoLetivo: anoNum
                  }
                : {}),
              ultima_atualizacao_notas: nowIso
            };
            if (bimKey === 'FINAL' && al.situacao) {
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
              patchCollectionCacheItem('alunos', cp.alunoId, cp.setFields, true);
            }
            alunosBoletimSincronizados = bulkOps.length;
          }
        } catch (syncErr: any) {
          console.warn('[API Conselho Especial] Aviso ao sincronizar fechamento_notas:', syncErr?.message || syncErr);
        }
      }

      emitRealtimeChange('conselhos_bimestre', chaveTurmaBimestre, 'set');
      if (alunosBoletimSincronizados > 0) {
        emitRealtimeChange('alunos', undefined, 'batch');
      }

      res.json({ sucesso: true, turma: payload, alunosBoletimSincronizados });
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao salvar turma:', err);
      res.status(500).json({ error: 'Erro ao salvar Mapão do Conselho no banco de dados.', details: err.message });
    }
  });

  // Helper interno: sincroniza parecer individual, resultado final e turma seguinte do Conselho Final no Dossiê do estudante ('alunos')
  // Lê da RAM aquecida (0ms) e faz write-through direto no cache RAM sem jamais invalidar os 22MB da coleção 'alunos'
  const sincronizarConselhoFinalNoDossieAlunos = async (
    db: any,
    metadata: any,
    alunosRaw: any[],
    deliberacoesMap: Record<string, any>,
    chavesAlvo: string[],
    userName: string,
    nowIso: string
  ): Promise<number> => {
    try {
      const bimKey = String(metadata?.bimestreKey || '').toUpperCase();
      if (bimKey !== 'FINAL' || !Array.isArray(chavesAlvo) || chavesAlvo.length === 0) return 0;

      const allAlunosDb = await getDocs<any>('alunos');
      if (!allAlunosDb.length) return 0;

      const alunosCol = db.collection('alunos');
      const turmaChaveAlvo = gerarChaveTurma(String(metadata?.turmaNormalizada || metadata?.turmaOriginal || ''));
      const byTurma = allAlunosDb.filter(
        (a: any) => gerarChaveTurma(String(a.turma || a.serie || '')) === turmaChaveAlvo
      );

      const findAlunoMatch = (nomeMapao: string) => {
        const norm = normalizarTextoComparacao(nomeMapao);
        if (!norm) return null;
        const exMesma = byTurma.find((a: any) => normalizarTextoComparacao(a.nome) === norm);
        if (exMesma) return exMesma;
        const exEscola = allAlunosDb.find((a: any) => normalizarTextoComparacao(a.nome) === norm);
        if (exEscola) return exEscola;

        const tokens = norm.split(' ').filter(Boolean);
        if (tokens.length >= 2) {
          const pool = byTurma.length > 0 ? byTurma : allAlunosDb;
          return (
            pool.find((a: any) => {
              const aTok = normalizarTextoComparacao(a.nome).split(' ').filter(Boolean);
              if (aTok.length < 2) return false;
              if (aTok[0] !== tokens[0] || aTok[aTok.length - 1] !== tokens[tokens.length - 1]) return false;
              const setA = new Set(aTok);
              const comuns = tokens.filter(t => setA.has(t)).length;
              return comuns >= Math.min(aTok.length, tokens.length) * 0.7;
            }) || null
          );
        }
        return null;
      };

      const cfgAnoDelib = await obterAnoLetivoConfigServer(db);
      const anoLetivo = Number(metadata?.anoLetivo) || cfgAnoDelib.anoLetivo;
      const turmaOrigem = String(metadata?.turmaNormalizada || metadata?.turmaOriginal || '');
      const rawMap = new Map<string, any>();
      (Array.isArray(alunosRaw) ? alunosRaw : []).forEach((al: any) => {
        if (al?.nome) {
          rawMap.set(gerarChaveAlunoConselho(Number(al.numChamada) || 0, String(al.nome)), al);
        }
      });

      const bulkOps: any[] = [];
      const cachePatches: Array<{ alunoId: string; setFields: Record<string, any> }> = [];

      for (const chaveAluno of chavesAlvo) {
        const delib = deliberacoesMap?.[chaveAluno];
        if (!delib || typeof delib !== 'object') continue;

        const alRaw = rawMap.get(chaveAluno);
        const nomeFallback = chaveAluno.replace(/^n\d+_/, '').replace(/_/g, ' ');
        const nomeAlvo = alRaw?.nome || nomeFallback;
        const matched = findAlunoMatch(nomeAlvo);
        const matchedKey = String(matched?.ra || matched?.id || '').trim();
        if (!matched || !matchedKey) continue;

        const statusKey = String(delib.status || 'PENDENTE');
        const resFinalKey = String(delib.resultadoFinal || 'PENDENTE');
        const statusLabel = (DELIBERACAO_LABELS as Record<string, string>)[statusKey] || statusKey;
        const resFinalLabel = (RESULTADO_FINAL_LABELS as Record<string, string>)[resFinalKey] || resFinalKey;

        // Estritamente sem id/_id conforme regra do sistema
        const registroConselhoFinal = {
          anoLetivo,
          turmaOrigem,
          statusEncaminhamento: statusKey,
          statusEncaminhamentoLabel: statusLabel,
          resultadoFinal: resFinalKey,
          resultadoFinalLabel: resFinalLabel,
          turmaAnoSeguinte: String(delib.turmaAnoSeguinte || ''),
          parecer: String(delib.parecer || ''),
          atualizadoPor: String(delib.atualizadoPor || userName),
          atualizadoEm: String(delib.atualizadoEm || nowIso)
        };

        const setFields: Record<string, any> = {
          conselho_final: registroConselhoFinal,
          [`conselhos_finais_historico.${anoLetivo}`]: registroConselhoFinal
        };
        if (registroConselhoFinal.turmaAnoSeguinte) {
          setFields.turma_ano_seguinte = registroConselhoFinal.turmaAnoSeguinte;
        }
        if (resFinalKey !== 'PENDENTE') {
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
          patchCollectionCacheItem('alunos', cp.alunoId, cp.setFields, true);
        }
        return bulkOps.length;
      }
    } catch (err: any) {
      console.warn('[API Conselho Especial] Aviso ao sincronizar Conselho Final no dossiê:', err?.message || err);
    }
    return 0;
  };

  const isSafeConselhoFieldKey = (k: string): boolean => {
    if (!k || typeof k !== 'string') return false;
    if (k.includes('.') || k.includes('$')) return false;
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
    return true;
  };

  // PATCH: Atualizar deliberação individual, observação geral ou Ata do Conselho (com merge seguro de campos e cache RAM write-through)
  app.patch('/api/conselho-especial/deliberacao', async (req, res) => {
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

      const chaveStr = String(chaveTurmaBimestre || '').trim();
      if (!chaveStr) {
        return res.status(400).json({ error: 'Chave da turma/bimestre é obrigatória.' });
      }
      const safeChaveAluno = chaveAluno ? String(chaveAluno).trim() : '';
      if (safeChaveAluno && !isSafeConselhoFieldKey(safeChaveAluno)) {
        return res.status(400).json({ error: 'Chave do estudante inválida.' });
      }

      const db = await getDatabase();
      const col = db.collection('conselhos_bimestre');
      const nowIso = new Date().toISOString();
      const userName = user.nome || user.email;

      const existing = await col.findOne({ chaveTurmaBimestre: chaveStr });
      const setPayload: Record<string, any> = { atualizadoEm: nowIso };
      let mergedDelib: Record<string, any> | undefined;

      if (safeChaveAluno && deliberacao && typeof deliberacao === 'object') {
        const atualNoBanco =
          existing?.deliberacoes && typeof existing.deliberacoes === 'object'
            ? existing.deliberacoes[safeChaveAluno] || {}
            : {};

        // Merge seguro por campo: preserva campos não enviados no patch parcial (evita perda em cliques rápidos)
        const nextDelib: Record<string, any> = {
          status:
            deliberacao.status !== undefined
              ? String(deliberacao.status || 'PENDENTE')
              : String(atualNoBanco.status || 'PENDENTE'),
          parecer:
            deliberacao.parecer !== undefined
              ? String(deliberacao.parecer ?? '')
              : String(atualNoBanco.parecer || ''),
          atualizadoPor: userName,
          atualizadoEm: nowIso
        };

        if (deliberacao.aeeManual !== undefined) {
          nextDelib.aeeManual = deliberacao.aeeManual;
        } else if (atualNoBanco.aeeManual !== undefined) {
          nextDelib.aeeManual = atualNoBanco.aeeManual;
        }

        if (deliberacao.resultadoFinal !== undefined) {
          nextDelib.resultadoFinal = String(deliberacao.resultadoFinal);
        } else if (atualNoBanco.resultadoFinal !== undefined) {
          nextDelib.resultadoFinal = String(atualNoBanco.resultadoFinal);
        }

        if (deliberacao.turmaAnoSeguinte !== undefined) {
          nextDelib.turmaAnoSeguinte = String(deliberacao.turmaAnoSeguinte);
        } else if (atualNoBanco.turmaAnoSeguinte !== undefined) {
          nextDelib.turmaAnoSeguinte = String(atualNoBanco.turmaAnoSeguinte);
        }

        mergedDelib = nextDelib;
        setPayload[`deliberacoes.${safeChaveAluno}`] = mergedDelib;
      }

      if (observacoesGeraisTurma !== undefined) {
        setPayload.observacoesGeraisTurma = String(observacoesGeraisTurma);
      }

      if (ataConselho && typeof ataConselho === 'object') {
        const { id: _ignId, _id: _ignUnder, ...cleanAta } = ataConselho;
        setPayload.ataConselho = {
          ...cleanAta,
          atualizadoPor: userName,
          atualizadoEm: nowIso
        };
      }

      if (!existing) {
        if (metadataFallback && Array.isArray(alunosRawFallback)) {
          const novoDoc: Record<string, any> = {
            chaveTurmaBimestre: chaveStr,
            metadata: metadataFallback,
            alunosRaw: alunosRawFallback,
            origemDados: 'BOLETIM_SISTEMA',
            deliberacoes: {},
            observacoesGeraisTurma: observacoesGeraisTurma !== undefined ? String(observacoesGeraisTurma) : '',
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
          patchCollectionCacheItem('conselhos_bimestre', chaveStr, novoDoc, true);

          const alunosDossieSincronizados =
            safeChaveAluno && mergedDelib
              ? await sincronizarConselhoFinalNoDossieAlunos(
                  db,
                  metadataFallback,
                  alunosRawFallback,
                  novoDoc.deliberacoes,
                  [safeChaveAluno],
                  userName,
                  nowIso
                )
              : 0;
          emitRealtimeChange('conselhos_bimestre', chaveStr, 'update');
          return res.json({
            sucesso: true,
            deliberacao: mergedDelib,
            atualizadoEm: nowIso,
            atualizadoPor: userName,
            alunosDossieSincronizados
          });
        }
        return res.status(404).json({ error: 'Turma não encontrada neste bimestre.' });
      }

      await col.updateOne({ chaveTurmaBimestre: chaveStr }, { $set: setPayload });
      patchCollectionCacheItem('conselhos_bimestre', chaveStr, setPayload, true);

      const alunosDossieSincronizados =
        safeChaveAluno && mergedDelib
          ? await sincronizarConselhoFinalNoDossieAlunos(
              db,
              existing.metadata || metadataFallback,
              existing.alunosRaw || alunosRawFallback || [],
              { [safeChaveAluno]: mergedDelib },
              [safeChaveAluno],
              userName,
              nowIso
            )
          : 0;

      emitRealtimeChange('conselhos_bimestre', chaveStr, 'update');

      res.json({
        sucesso: true,
        deliberacao: mergedDelib,
        atualizadoEm: nowIso,
        atualizadoPor: userName,
        alunosDossieSincronizados
      });
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao salvar deliberação:', err);
      res.status(500).json({ error: 'Erro ao atualizar deliberação do conselho.', details: err.message });
    }
  });

  // POST: Aplicar deliberações/resultados finais em lote para uma turma (ex: Aprovar Regulares -> Turma Ano Seguinte)
  app.post('/api/conselho-especial/deliberacoes-lote', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      const { chaveTurmaBimestre, updates, metadataFallback, alunosRawFallback } = req.body || {};
      const chaveStr = String(chaveTurmaBimestre || '').trim();
      if (!chaveStr || !updates || typeof updates !== 'object') {
        return res.status(400).json({ error: 'Chave da turma e mapa de atualizações são obrigatórios.' });
      }

      const db = await getDatabase();
      const col = db.collection('conselhos_bimestre');
      const nowIso = new Date().toISOString();
      const userName = user.nome || user.email;
      const existing = await col.findOne({ chaveTurmaBimestre: chaveStr });
      const deliberacoesAtuais =
        existing?.deliberacoes && typeof existing.deliberacoes === 'object' ? { ...existing.deliberacoes } : {};

      const chavesValidas: string[] = [];
      for (const [chaveAluno, patch] of Object.entries<any>(updates)) {
        if (!isSafeConselhoFieldKey(chaveAluno) || !patch || typeof patch !== 'object') continue;
        const atual = deliberacoesAtuais[chaveAluno] || { status: 'PENDENTE', parecer: '' };
        const merged: Record<string, any> = {
          status: String(patch.status ?? atual.status ?? 'PENDENTE'),
          parecer: String(patch.parecer ?? atual.parecer ?? ''),
          atualizadoPor: userName,
          atualizadoEm: nowIso
        };
        if (patch.aeeManual !== undefined || atual.aeeManual !== undefined) {
          merged.aeeManual = patch.aeeManual !== undefined ? patch.aeeManual : atual.aeeManual;
        }
        if (patch.resultadoFinal !== undefined || atual.resultadoFinal !== undefined) {
          merged.resultadoFinal = String(patch.resultadoFinal ?? atual.resultadoFinal);
        }
        if (patch.turmaAnoSeguinte !== undefined || atual.turmaAnoSeguinte !== undefined) {
          merged.turmaAnoSeguinte = String(patch.turmaAnoSeguinte ?? atual.turmaAnoSeguinte);
        }
        deliberacoesAtuais[chaveAluno] = merged;
        chavesValidas.push(chaveAluno);
      }

      if (!existing) {
        if (!metadataFallback || !Array.isArray(alunosRawFallback)) {
          return res.status(404).json({ error: 'Turma não encontrada para atualização em lote.' });
        }
        const novoDocLote = {
          chaveTurmaBimestre: chaveStr,
          metadata: metadataFallback,
          alunosRaw: alunosRawFallback,
          origemDados: 'BOLETIM_SISTEMA',
          deliberacoes: deliberacoesAtuais,
          observacoesGeraisTurma: '',
          importadoPor: userName,
          importadoEm: nowIso,
          atualizadoEm: nowIso
        };
        await col.updateOne(
          { chaveTurmaBimestre: chaveStr },
          { $set: novoDocLote },
          { upsert: true }
        );
        patchCollectionCacheItem('conselhos_bimestre', chaveStr, novoDocLote, true);
      } else {
        await col.updateOne(
          { chaveTurmaBimestre: chaveStr },
          { $set: { deliberacoes: deliberacoesAtuais, atualizadoEm: nowIso } }
        );
        patchCollectionCacheItem(
          'conselhos_bimestre',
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

      emitRealtimeChange('conselhos_bimestre', chaveStr, 'batch');

      res.json({
        sucesso: true,
        deliberacoes: deliberacoesAtuais,
        atualizadoEm: nowIso,
        atualizadoPor: userName,
        alunosDossieSincronizados
      });
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao salvar lote de deliberações:', err);
      res.status(500).json({ error: 'Erro ao atualizar lote do conselho.', details: err.message });
    }
  });

  // GET: Listar equipe gestora (Diretor, todos os Vices, CGPG via 'usuarios') e docentes da turma (via horário 'clovis_horarios_cache')
  app.get('/api/conselho-especial/participantes', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      const turmaParam = String(req.query.turma || '').trim();

      const extrairChaveTurmaHorario = (raw: string): string => {
        const norm = normalizarTextoComparacao(raw);
        if (!norm) return '';
        const m = norm.match(/^(\d)\s*(?:O|A|º|ª)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/);
        if (m) return `${m[1]}${m[2]}`;
        const m2 = norm.match(/^(\d)([A-Z])(?:\s|$)/);
        if (m2) return `${m2[1]}${m2[2]}`;
        return '';
      };

      const isDisciplinaNaoRegencia = (disc: string): boolean => {
        const d = normalizarTextoComparacao(disc);
        if (!d || d === '-') return true;
        return /\b(ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|FORMACAO|ATENDIMENTO|TUTORIA)\b/.test(d);
      };

      const [usuariosDocs, horariosDocs] = await Promise.all([
        getDocs<any>('usuarios'),
        getDocs<any>('clovis_horarios_cache')
      ]);

      interface UsuarioLimpo {
        nome: string;
        cargo: string;
        roleNorm: string;
        disciplina: string;
        professorVinculado: string;
        nomeNorm: string;
        vincNorm: string;
      }

      const usuariosAtivos: UsuarioLimpo[] = [];
      const seen = new Map<string, { nome: string; cargo: string; roleNorm: string; disciplina: string }>();

      for (const u of usuariosDocs) {
        if (u?.ativo === false || String(u?.status || '').trim().toUpperCase() === 'INATIVO') continue;
        const nome = String(u?.nome || '').trim();
        if (!nome || nome.length < 2) continue;
        const roleNorm = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || u?.role);
        const key = normalizarTextoComparacao(nome);
        const profVinc = String(u?.professorVinculado || '').trim();
        const disc = String(u?.disciplina || u?.componente || '').trim();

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

      // Resolve o apelido usado no horário (ex: 'RITA DE CÁSSIA', 'ALINE', 'ELISANGELA') para o nome oficial em 'usuarios'
      const resolverUsuarioPorHorario = (profHorario: string): UsuarioLimpo | null => {
        const hNorm = normalizarTextoComparacao(profHorario);
        if (!hNorm) return null;

        // 1. Match exato por professorVinculado
        const exVinc = usuariosAtivos.find(u => u.vincNorm && u.vincNorm === hNorm);
        if (exVinc) return exVinc;

        // 2. Match exato por nome completo
        const exNome = usuariosAtivos.find(u => u.nomeNorm === hNorm);
        if (exNome) return exNome;

        // 3. Nome completo começa com o nome do horário (ex: 'RITA DE CASSIA' -> 'RITA DE CASSIA MORMITO')
        const startsNome = usuariosAtivos.filter(
          u => u.nomeNorm === hNorm || u.nomeNorm.startsWith(`${hNorm} `)
        );
        if (startsNome.length === 1) return startsNome[0];

        // 4. professorVinculado é o primeiro token do nome do horário (ex: 'RITA' dentro de 'RITA DE CASSIA')
        const hFirst = hNorm.split(' ')[0];
        if (hFirst && hFirst.length >= 3) {
          const byFirstVinc = usuariosAtivos.filter(
            u => u.vincNorm && (u.vincNorm === hFirst || hNorm.startsWith(`${u.vincNorm} `))
          );
          if (byFirstVinc.length === 1) return byFirstVinc[0];
        }

        return null;
      };

      // Mapeia disciplinas gerais por professor (para enriquecer a lista de professores do sistema)
      // e os professores específicos que dão aula para a turma solicitada
      const targetTurmaKey = extrairChaveTurmaHorario(turmaParam);
      const discGeralPorProfKey = new Map<string, Set<string>>();
      const profsTurmaMap = new Map<
        string,
        { nome: string; cargo: string; roleNorm: string; apelidoHorario: string; disciplinas: Set<string> }
      >();

      for (const h of horariosDocs) {
        const profRaw = String(h?.professor || '').trim();
        const turmaRaw = String(h?.turma || '').trim();
        const discRaw = String(h?.disciplina || '').trim();
        if (!profRaw || profRaw === '-') continue;

        const slotTurmaKey = extrairChaveTurmaHorario(turmaRaw);
        if (!slotTurmaKey || isDisciplinaNaoRegencia(discRaw)) continue;

        const usuarioMatch = resolverUsuarioPorHorario(profRaw);
        const nomeFinal = usuarioMatch ? usuarioMatch.nome : profRaw;
        const nomeKey = normalizarTextoComparacao(nomeFinal);

        if (!discGeralPorProfKey.has(nomeKey)) discGeralPorProfKey.set(nomeKey, new Set());
        discGeralPorProfKey.get(nomeKey)!.add(discRaw);

        // Garante que docentes presentes no horário mesmo sem cadastro em 'usuarios' (ex: MÁRCIO, MARCELO) apareçam na lista
        if (!seen.has(nomeKey)) {
          seen.set(nomeKey, {
            nome: nomeFinal,
            cargo: 'PROFESSOR',
            roleNorm: 'PROFESSOR',
            disciplina: discRaw
          });
        }

        if (targetTurmaKey && slotTurmaKey === targetTurmaKey) {
          if (!profsTurmaMap.has(nomeKey)) {
            profsTurmaMap.set(nomeKey, {
              nome: nomeFinal,
              cargo: usuarioMatch?.cargo || 'PROFESSOR',
              roleNorm: usuarioMatch?.roleNorm || 'PROFESSOR',
              apelidoHorario: profRaw,
              disciplinas: new Set<string>()
            });
          }
          profsTurmaMap.get(nomeKey)!.disciplinas.add(discRaw);
        }
      }

      // Enriquece a disciplina dos docentes sem disciplina cadastrada em 'usuarios' usando o horário escolar
      for (const [key, item] of seen.entries()) {
        if (!item.disciplina) {
          const ds = discGeralPorProfKey.get(key);
          if (ds && ds.size > 0) {
            item.disciplina = Array.from(ds).slice(0, 3).join(', ');
          }
        }
      }

      const lista = Array.from(seen.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      const gestao = lista.filter(p => ['DIRETOR', 'VICE_DIRETOR', 'CGPG', 'SENIOR_GOE'].includes(p.roleNorm));
      const professores = lista.filter(p => ['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'PAAC'].includes(p.roleNorm));

      const diretores = lista.filter(p => p.roleNorm === 'DIRETOR');
      const vices = lista.filter(p => p.roleNorm === 'VICE_DIRETOR');
      const cgpgs = lista.filter(p => p.roleNorm === 'CGPG');

      const professoresDaTurma = Array.from(profsTurmaMap.values())
        .map(p => ({
          nome: p.nome,
          cargo: p.cargo,
          roleNorm: p.roleNorm,
          apelidoHorario: p.apelidoHorario,
          disciplina: Array.from(p.disciplinas).join(', ')
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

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
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao listar participantes:', err);
      res.status(500).json({ error: 'Erro ao carregar lista de participantes.', details: err.message });
    }
  });

  // Cache em RAM e deduplicação in-flight para sugestão de Ata via Gemini (evita consumo duplicado de cota)
  interface ConselhoAtaIaResultado {
    aberturaPanorama: string;
    oqueFoiFaladoDiscurso: string;
    oqueFoiPensadoEstrategias: string;
    decisoesEncaminhamentos: string;
    modeloUsado: string;
    fontes: {
      possuiObservacaoTurma: boolean;
      qtdPareceresIndividuais: number;
      qtdDeliberacoes: number;
      qtdBuscaAtiva: number;
      qtdOcorrencias: number;
      qtdEstudantesContexto: number;
    };
  }
  const conselhoAtaIaCache = new Map<string, { expiresAt: number; data: ConselhoAtaIaResultado }>();
  const conselhoAtaIaInFlight = new Map<string, Promise<ConselhoAtaIaResultado>>();
  const CONSELHO_ATA_IA_CACHE_TTL_MS = 20 * 60 * 1000;
  const CONSELHO_ATA_IA_CACHE_MAX = 60;

  // POST: Redigir sugestão oficial da Ata do Conselho usando Gemini com base em tudo que foi escrito sobre a turma no bimestre
  app.post('/api/conselho-especial/sugerir-ata', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Chave da API do Gemini não configurada no servidor (GEMINI_API_KEY). Configure-a em Settings > Secrets.'
        });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const chaveTurmaBimestre = String(body.chaveTurmaBimestre || '').trim();
      const metadataIn = body.metadata && typeof body.metadata === 'object' ? body.metadata : {};
      const statsIn = body.stats && typeof body.stats === 'object' ? body.stats : {};
      const obsTurmaClient = typeof body.observacoesGeraisTurma === 'string' ? body.observacoesGeraisTurma.trim() : '';
      const estudantesClient = Array.isArray(body.estudantesRelevantes) ? body.estudantesRelevantes : [];
      const rascunhoAtual = body.rascunhoAtual && typeof body.rascunhoAtual === 'object' ? body.rascunhoAtual : {};

      const [conselhosDocs, buscaAtivaDocs, ocorrenciasDocs] = await Promise.all([
        getDocs<any>('conselhos_bimestre'),
        getDocs<any>('busca_ativa'),
        getDocs<any>('ocorrencias')
      ]);

      const conselhoDoc = chaveTurmaBimestre
        ? conselhosDocs.find(
            (d: any) =>
              String(d?.chaveTurmaBimestre || d?.id || '').trim() === chaveTurmaBimestre
          ) || null
        : null;

      const meta = {
        anoLetivo: Number(metadataIn.anoLetivo || conselhoDoc?.metadata?.anoLetivo || new Date().getFullYear()),
        turmaNormalizada: String(
          metadataIn.turmaNormalizada ||
            conselhoDoc?.metadata?.turmaNormalizada ||
            metadataIn.turmaOriginal ||
            conselhoDoc?.metadata?.turmaOriginal ||
            'Turma'
        ).trim(),
        bimestreKey: String(
          metadataIn.bimestreKey || conselhoDoc?.metadata?.bimestreKey || '1B'
        )
          .trim()
          .toUpperCase(),
        tipoFechamento: String(
          metadataIn.tipoFechamento || conselhoDoc?.metadata?.tipoFechamento || 'Conselho de Bimestre'
        ).trim(),
        totalAulasDadas: Number(metadataIn.totalAulasDadas || conselhoDoc?.metadata?.totalAulasDadas || 0)
      };

      const isFinal = meta.bimestreKey === 'FINAL';
      const turmaChaveAlvo = gerarChaveTurma(meta.turmaNormalizada);

      const limparTrecho = (val: any, maxLen: number): string => {
        const s = String(val ?? '')
          .replace(/\r\n/g, '\n')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        if (!s) return '';
        return s.length > maxLen ? `${s.slice(0, maxLen - 1).trimEnd()}…` : s;
      };

      // Janela de meses aproximada por bimestre para filtrar Busca Ativa e Ocorrências do período
      const extrairDataAnoMes = (raw: any): { ano: number; mes: number; texto: string } | null => {
        if (raw instanceof Date && !isNaN(raw.getTime())) {
          const ano = raw.getFullYear();
          const mes = raw.getMonth() + 1;
          const dia = String(raw.getDate()).padStart(2, '0');
          return {
            ano,
            mes,
            texto: `${dia}/${String(mes).padStart(2, '0')}/${ano}`
          };
        }
        const str = String(raw ?? '').trim();
        if (!str) return null;
        // YYYY-MM-DD ou ISO
        const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (isoMatch) {
          return {
            ano: Number(isoMatch[1]),
            mes: Number(isoMatch[2]),
            texto: `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`
          };
        }
        // DD/MM/YYYY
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

      const registroPertenceAoBimestre = (doc: any): { ok: boolean; dataTexto: string } => {
        // Verifica menção explícita de bimestre no documento
        const bimRaw = String(doc?.bimestre || doc?.bimestreKey || '').trim().toUpperCase();
        if (!isFinal && bimRaw) {
          const numAlvo = meta.bimestreKey.replace(/[^1-4]/g, '');
          const numDoc = bimRaw.replace(/[^1-4]/g, '');
          if (numAlvo && numDoc) {
            const dInfo =
              extrairDataAnoMes(doc?.data) ||
              extrairDataAnoMes(doc?.dataRegistro) ||
              extrairDataAnoMes(doc?.dataContato) ||
              extrairDataAnoMes(doc?.criadoEm) ||
              extrairDataAnoMes(doc?.createdAt);
            if (dInfo && dInfo.ano !== meta.anoLetivo) {
              return { ok: false, dataTexto: dInfo.texto };
            }
            return { ok: numAlvo === numDoc, dataTexto: dInfo?.texto || '' };
          }
        }

        const dInfo =
          extrairDataAnoMes(doc?.data) ||
          extrairDataAnoMes(doc?.dataOcorrencia) ||
          extrairDataAnoMes(doc?.dataRegistro) ||
          extrairDataAnoMes(doc?.dataContato) ||
          extrairDataAnoMes(doc?.criadoEm) ||
          extrairDataAnoMes(doc?.createdAt) ||
          extrairDataAnoMes(doc?.atualizadoEm);

        if (!dInfo) {
          return { ok: true, dataTexto: '' };
        }
        if (dInfo.ano !== meta.anoLetivo) {
          return { ok: false, dataTexto: dInfo.texto };
        }
        if (isFinal) {
          return { ok: true, dataTexto: dInfo.texto };
        }
        const m = dInfo.mes;
        if (meta.bimestreKey === '1B') return { ok: m >= 1 && m <= 4, dataTexto: dInfo.texto };
        if (meta.bimestreKey === '2B') return { ok: m >= 5 && m <= 7, dataTexto: dInfo.texto };
        if (meta.bimestreKey === '3B') return { ok: m >= 8 && m <= 10, dataTexto: dInfo.texto };
        if (meta.bimestreKey === '4B') return { ok: m >= 10 && m <= 12, dataTexto: dInfo.texto };
        return { ok: true, dataTexto: dInfo.texto };
      };

      // 1. Síntese Geral da Turma (rascunho em tela tem prioridade; fallback para o banco)
      const observacoesGerais = limparTrecho(
        obsTurmaClient || conselhoDoc?.observacoesGeraisTurma || '',
        2600
      );

      // 2. Mescla deliberações e pareceres individuais (payload em tela + banco)
      const nomesTurmaSet = new Set<string>();
      const alunosRawDb = Array.isArray(conselhoDoc?.alunosRaw) ? conselhoDoc.alunosRaw : [];
      for (const ar of alunosRawDb) {
        const n = normalizarTextoComparacao(String(ar?.nome || ''));
        if (n) nomesTurmaSet.add(n);
      }

      interface EstudanteResumoIa {
        chaveAluno: string;
        nome: string;
        status: string;
        statusLabel: string;
        resultadoFinal: string;
        resultadoFinalLabel: string;
        turmaAnoSeguinte: string;
        parecer: string;
        isAEE: boolean;
        infoAEE: string;
        freqAnualStr: string;
        freqBimestreStr: string;
        qtdNotasVermelhas: number;
        disciplinasVermelhas: string[];
        motivosConselho: string[];
        precisaConversaConselho: boolean;
        reprovandoPorFaltasGlobal: boolean;
        possuiBuscaAtiva: boolean;
        statusBuscaAtivaLabel: string;
        totalOcorrenciasDisciplinares: number;
      }

      const estudantesMap = new Map<string, EstudanteResumoIa>();
      for (const rawEst of estudantesClient) {
        if (!rawEst || typeof rawEst !== 'object') continue;
        const nome = limparTrecho(rawEst.nome, 100);
        if (!nome) continue;
        const nomeNorm = normalizarTextoComparacao(nome);
        if (nomeNorm) nomesTurmaSet.add(nomeNorm);
        const chave = String(rawEst.chaveAluno || nomeNorm);
        const statusKey = String(rawEst.status || 'PENDENTE').trim();
        const resKey = String(rawEst.resultadoFinal || 'PENDENTE').trim();
        estudantesMap.set(chave, {
          chaveAluno: chave,
          nome,
          status: statusKey,
          statusLabel:
            String(rawEst.statusLabel || '').trim() ||
            (DELIBERACAO_LABELS as Record<string, string>)[statusKey] ||
            statusKey,
          resultadoFinal: resKey,
          resultadoFinalLabel:
            String(rawEst.resultadoFinalLabel || '').trim() ||
            (RESULTADO_FINAL_LABELS as Record<string, string>)[resKey] ||
            resKey,
          turmaAnoSeguinte: limparTrecho(rawEst.turmaAnoSeguinte, 40),
          parecer: limparTrecho(rawEst.parecer, 500),
          isAEE: Boolean(rawEst.isAEE),
          infoAEE: limparTrecho(rawEst.infoAEE, 80),
          freqAnualStr: limparTrecho(rawEst.freqAnualStr, 20),
          freqBimestreStr: limparTrecho(rawEst.freqBimestreStr, 20),
          qtdNotasVermelhas: Number(rawEst.qtdNotasVermelhas || 0) || 0,
          disciplinasVermelhas: Array.isArray(rawEst.disciplinasVermelhas)
            ? rawEst.disciplinasVermelhas.map((d: any) => limparTrecho(d, 40)).filter(Boolean).slice(0, 10)
            : [],
          motivosConselho: Array.isArray(rawEst.motivosConselho)
            ? rawEst.motivosConselho.map((m: any) => limparTrecho(m, 80)).filter(Boolean).slice(0, 5)
            : [],
          precisaConversaConselho: Boolean(rawEst.precisaConversaConselho),
          reprovandoPorFaltasGlobal: Boolean(rawEst.reprovandoPorFaltasGlobal),
          possuiBuscaAtiva: Boolean(rawEst.possuiBuscaAtiva),
          statusBuscaAtivaLabel: limparTrecho(rawEst.statusBuscaAtivaLabel, 60),
          totalOcorrenciasDisciplinares: Number(rawEst.totalOcorrenciasDisciplinares || 0) || 0
        });
      }

      // Complementa com quaisquer deliberações/pareceres salvos no documento do banco que ainda não tenham vindo no payload
      if (conselhoDoc?.deliberacoes && typeof conselhoDoc.deliberacoes === 'object') {
        const rawByChave = new Map<string, any>();
        for (const ar of alunosRawDb) {
          if (ar?.nome) {
            rawByChave.set(gerarChaveAlunoConselho(Number(ar.numChamada) || 0, String(ar.nome)), ar);
          }
        }
        for (const [chaveAl, delibObj] of Object.entries<any>(conselhoDoc.deliberacoes)) {
          if (!delibObj || typeof delibObj !== 'object') continue;
          const parecerDb = limparTrecho(delibObj.parecer, 500);
          const statusDb = String(delibObj.status || 'PENDENTE').trim();
          const resDb = String(delibObj.resultadoFinal || 'PENDENTE').trim();
          const turmaSegDb = limparTrecho(delibObj.turmaAnoSeguinte, 40);
          const temInfoDb = Boolean(parecerDb || statusDb !== 'PENDENTE' || resDb !== 'PENDENTE' || turmaSegDb);
          if (!temInfoDb) continue;

          const existing = estudantesMap.get(chaveAl);
          if (existing) {
            if (!existing.parecer && parecerDb) existing.parecer = parecerDb;
            if (existing.status === 'PENDENTE' && statusDb !== 'PENDENTE') {
              existing.status = statusDb;
              existing.statusLabel = (DELIBERACAO_LABELS as Record<string, string>)[statusDb] || statusDb;
            }
            if (existing.resultadoFinal === 'PENDENTE' && resDb !== 'PENDENTE') {
              existing.resultadoFinal = resDb;
              existing.resultadoFinalLabel =
                (RESULTADO_FINAL_LABELS as Record<string, string>)[resDb] || resDb;
            }
            if (!existing.turmaAnoSeguinte && turmaSegDb) existing.turmaAnoSeguinte = turmaSegDb;
          } else {
            const alRaw = rawByChave.get(chaveAl);
            const nomeFallback = chaveAl.replace(/^n\d+_/, '').replace(/_/g, ' ');
            const nomeAl = limparTrecho(alRaw?.nome || nomeFallback, 100);
            if (!nomeAl) continue;
            estudantesMap.set(chaveAl, {
              chaveAluno: chaveAl,
              nome: nomeAl,
              status: statusDb,
              statusLabel: (DELIBERACAO_LABELS as Record<string, string>)[statusDb] || statusDb,
              resultadoFinal: resDb,
              resultadoFinalLabel: (RESULTADO_FINAL_LABELS as Record<string, string>)[resDb] || resDb,
              turmaAnoSeguinte: turmaSegDb,
              parecer: parecerDb,
              isAEE: delibObj.aeeManual === true,
              infoAEE: '',
              freqAnualStr: limparTrecho(alRaw?.freqAnualStr, 20),
              freqBimestreStr: limparTrecho(alRaw?.freqBimestreStr, 20),
              qtdNotasVermelhas: Number(alRaw?.qtdNotasVermelhas || 0) || 0,
              disciplinasVermelhas: [],
              motivosConselho: [],
              precisaConversaConselho: false,
              reprovandoPorFaltasGlobal: false,
              possuiBuscaAtiva: false,
              statusBuscaAtivaLabel: '',
              totalOcorrenciasDisciplinares: 0
            });
          }
        }
      }

      // Prioriza estudantes com parecer escrito e deliberações, depois casos críticos em pauta
      const estudantesOrdenados = Array.from(estudantesMap.values()).sort((a, b) => {
        const score = (e: EstudanteResumoIa) =>
          (e.parecer ? 100 : 0) +
          (e.status !== 'PENDENTE' ? 40 : 0) +
          (e.resultadoFinal !== 'PENDENTE' ? 30 : 0) +
          (e.reprovandoPorFaltasGlobal ? 20 : 0) +
          (e.qtdNotasVermelhas >= 4 ? 15 : e.qtdNotasVermelhas > 0 ? 8 : 0) +
          (e.isAEE ? 5 : 0);
        const diff = score(b) - score(a);
        return diff !== 0 ? diff : a.nome.localeCompare(b.nome, 'pt-BR');
      });

      const pertenceATurma = (doc: any): boolean => {
        const turmaDoc = String(doc?.turma || doc?.serie || doc?.turmaAluno || doc?.sala || '').trim();
        if (turmaDoc && turmaChaveAlvo && gerarChaveTurma(turmaDoc) === turmaChaveAlvo) {
          return true;
        }
        const nomeDoc = normalizarTextoComparacao(
          String(doc?.alunoNome || doc?.nomeAluno || doc?.aluno || doc?.estudante || '')
        );
        if (nomeDoc && nomesTurmaSet.has(nomeDoc)) {
          return true;
        }
        return false;
      };

      // 3. Registros de Busca Ativa da turma no período
      const buscaAtivaLinhas: string[] = [];
      for (const ba of buscaAtivaDocs) {
        if (!ba || typeof ba !== 'object') continue;
        if (!pertenceATurma(ba)) continue;
        const per = registroPertenceAoBimestre(ba);
        if (!per.ok) continue;

        const nomeAl = limparTrecho(ba.alunoNome || ba.nomeAluno || ba.aluno || ba.estudante, 70);
        const situacao = limparTrecho(ba.status || ba.situacao || ba.resultado || ba.desfecho, 50);
        const texto = limparTrecho(
          [ba.motivo, ba.observacao, ba.observacoes, ba.descricao, ba.acoes, ba.encaminhamento, ba.relato]
            .filter(Boolean)
            .join(' | '),
          220
        );
        if (!nomeAl && !texto) continue;
        buscaAtivaLinhas.push(
          `- ${per.dataTexto ? `[${per.dataTexto}] ` : ''}${nomeAl || 'Estudante'}${situacao ? ` (${situacao})` : ''}${texto ? `: ${texto}` : ''}`
        );
        if (buscaAtivaLinhas.length >= 25) break;
      }

      // 4. Ocorrências disciplinares/pedagógicas da turma no período
      const ocorrenciasLinhas: string[] = [];
      for (const oc of ocorrenciasDocs) {
        if (!oc || typeof oc !== 'object') continue;
        if (oc.isAtraso === true) continue;
        if (!pertenceATurma(oc)) continue;
        const per = registroPertenceAoBimestre(oc);
        if (!per.ok) continue;

        const nomeAl = limparTrecho(oc.alunoNome || oc.nomeAluno || oc.aluno || oc.estudante, 70);
        const cat = limparTrecho(oc.categoria || oc.tipo || oc.gravidade, 40);
        const texto = limparTrecho(
          [oc.titulo, oc.descricao, oc.relato, oc.observacao, oc.encaminhamento, oc.providencias]
            .filter(Boolean)
            .join(' | '),
          220
        );
        if (!nomeAl && !texto) continue;
        ocorrenciasLinhas.push(
          `- ${per.dataTexto ? `[${per.dataTexto}] ` : ''}${nomeAl || 'Estudante'}${cat ? ` [${cat}]` : ''}${texto ? `: ${texto}` : ''}`
        );
        if (ocorrenciasLinhas.length >= 30) break;
      }

      // 5. Monta linhas individuais dos estudantes priorizando pareceres escritos e deliberações
      const pareceresLinhas: string[] = [];
      let qtdPareceresIndividuais = 0;
      let qtdDeliberacoes = 0;

      for (const e of estudantesOrdenados) {
        const temParecer = Boolean(e.parecer);
        const temDelib = e.status !== 'PENDENTE' || e.resultadoFinal !== 'PENDENTE' || Boolean(e.turmaAnoSeguinte);
        if (temParecer) qtdPareceresIndividuais++;
        if (temDelib) qtdDeliberacoes++;

        const detalhes: string[] = [];
        if (e.freqAnualStr) detalhes.push(`Freq.Anual:${e.freqAnualStr}`);
        if (!isFinal && e.freqBimestreStr) detalhes.push(`Freq.Bim:${e.freqBimestreStr}`);
        if (e.qtdNotasVermelhas > 0) {
          const discTxt = e.disciplinasVermelhas.length > 0 ? ` (${e.disciplinasVermelhas.join(', ')})` : '';
          detalhes.push(`${e.qtdNotasVermelhas} verm.${discTxt}`);
        }
        if (e.isAEE) detalhes.push(`AEE${e.infoAEE ? `: ${e.infoAEE}` : ''}`);
        if (e.status !== 'PENDENTE') detalhes.push(`Encaminhamento: ${e.statusLabel}`);
        if (isFinal && e.resultadoFinal !== 'PENDENTE') {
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

        const linha = `- ${e.nome}${detalhes.length > 0 ? ` [${detalhes.join(' | ')}]` : ''}${e.parecer ? ` — Parecer registrado: "${e.parecer}"` : ''}`;
        pareceresLinhas.push(linha);
      }

      const rascunhoLimpo = {
        aberturaPanorama: limparTrecho(rascunhoAtual.aberturaPanorama, 600),
        oqueFoiFaladoDiscurso: limparTrecho(rascunhoAtual.oqueFoiFaladoDiscurso, 900),
        oqueFoiPensadoEstrategias: limparTrecho(rascunhoAtual.oqueFoiPensadoEstrategias, 900),
        decisoesEncaminhamentos: limparTrecho(rascunhoAtual.decisoesEncaminhamentos, 900)
      };
      const possuiRascunho = Object.values(rascunhoLimpo).some(Boolean);

      // 6. Compõe dossiê compacto com limite rígido de 14.000 caracteres para proteger tokens e cota
      const secoes: string[] = [];
      secoes.push(
        [
          `ESCOLA: E.E. Prof. Clóvis de Lucca`,
          `TURMA: ${meta.turmaNormalizada} | ANO LETIVO: ${meta.anoLetivo} | PERÍODO: ${meta.tipoFechamento} (${meta.bimestreKey})`,
          `INDICADORES DO MAPÃO: Ativos=${statsIn.totalAtivos ?? '—'}, Transferidos/Inativos=${statsIn.totalTransferidos ?? '—'}, Freq.Anual Média=${statsIn.mediaFreqAnual ?? '—'}%, Média Notas=${statsIn.mediaNotasTurma != null ? Number(statsIn.mediaNotasTurma).toFixed(1) : '—'}, Em Pauta=${statsIn.pautaConselhoCount ?? '—'}, Estourados em Faltas (<75% anual)=${statsIn.reprovandoFaltasGlobalCount ?? '—'}, Notas Vermelhas no Bimestre=${statsIn.comNotaVermelhaCount ?? '—'}, Críticos (4+ vermelhas)=${statsIn.criticoNotas4MaisCount ?? '—'}${isFinal ? `, Aprovados=${statsIn.aprovadosCount ?? 0}, Aprovados pelo Conselho=${statsIn.aprovadosConselhoCount ?? 0}, Retidos=${statsIn.reprovadosCount ?? 0}, Pendentes=${statsIn.pendentesFinalCount ?? 0}` : ''}`
        ].join('\n')
      );

      if (observacoesGerais) {
        secoes.push(`SÍNTESE / OBSERVAÇÕES GERAIS ESCRITAS SOBRE A TURMA:\n${observacoesGerais}`);
      }

      if (pareceresLinhas.length > 0) {
        let blocoEstudantes = 'REGISTROS INDIVIDUAIS, PARECERES E DELIBERAÇÕES DOS ESTUDANTES:\n';
        for (const l of pareceresLinhas) {
          if (blocoEstudantes.length + l.length + 2 > 6800) {
            blocoEstudantes += `\n(... e mais estudantes da pauta já contabilizados nos indicadores acima)`;
            break;
          }
          blocoEstudantes += `${l}\n`;
        }
        secoes.push(blocoEstudantes.trimEnd());
      }

      if (buscaAtivaLinhas.length > 0) {
        let blocoBa = 'REGISTROS DE BUSCA ATIVA DA TURMA NO PERÍODO:\n';
        for (const l of buscaAtivaLinhas) {
          if (blocoBa.length + l.length + 2 > 2200) break;
          blocoBa += `${l}\n`;
        }
        secoes.push(blocoBa.trimEnd());
      }

      if (ocorrenciasLinhas.length > 0) {
        let blocoOc = 'OCORRÊNCIAS PEDAGÓGICAS/DISCIPLINARES DA TURMA NO PERÍODO:\n';
        for (const l of ocorrenciasLinhas) {
          if (blocoOc.length + l.length + 2 > 2200) break;
          blocoOc += `${l}\n`;
        }
        secoes.push(blocoOc.trimEnd());
      }

      if (possuiRascunho) {
        const blocoRasc = [
          'ANOTAÇÕES PRÉVIAS JÁ INICIADAS NA ATA (preserve e incorpore estas informações relevantes):',
          rascunhoLimpo.aberturaPanorama ? `I. Abertura: ${rascunhoLimpo.aberturaPanorama}` : '',
          rascunhoLimpo.oqueFoiFaladoDiscurso ? `II. Falado/Discutido: ${rascunhoLimpo.oqueFoiFaladoDiscurso}` : '',
          rascunhoLimpo.oqueFoiPensadoEstrategias ? `III. Pensado/Estratégias: ${rascunhoLimpo.oqueFoiPensadoEstrategias}` : '',
          rascunhoLimpo.decisoesEncaminhamentos ? `IV. Decisões: ${rascunhoLimpo.decisoesEncaminhamentos}` : ''
        ]
          .filter(Boolean)
          .join('\n');
        secoes.push(blocoRasc);
      }

      let dossieFinal = secoes.join('\n\n');
      if (dossieFinal.length > 14000) {
        dossieFinal = `${dossieFinal.slice(0, 13980)}\n[recorte por limite]`;
      }

      const fontesResumo = {
        possuiObservacaoTurma: Boolean(observacoesGerais),
        qtdPareceresIndividuais,
        qtdDeliberacoes,
        qtdBuscaAtiva: buscaAtivaLinhas.length,
        qtdOcorrencias: ocorrenciasLinhas.length,
        qtdEstudantesContexto: estudantesOrdenados.length
      };

      // 7. Hash SHA-256 do conteúdo real: se nada mudou, responde direto do cache (0 chamadas Gemini)
      const contentHash = crypto
        .createHash('sha256')
        .update(`v2|${chaveTurmaBimestre}|${dossieFinal}`)
        .digest('hex');

      const now = Date.now();
      const cached = conselhoAtaIaCache.get(contentHash);
      if (cached && cached.expiresAt > now) {
        return res.json({
          sucesso: true,
          fromCache: true,
          ...cached.data
        });
      }

      // Deduplicação in-flight para evitar 2 chamadas simultâneas para o mesmo conteúdo
      let runningPromise = conselhoAtaIaInFlight.get(contentHash);
      if (!runningPromise) {
        runningPromise = (async (): Promise<ConselhoAtaIaResultado> => {
          try {
            const systemInstruction = [
              'Você é Coordenador(a) Pedagógico(a) / Secretário(a) de Conselho de Classe da E.E. Prof. Clóvis de Lucca (Rede Estadual Paulista - PEI).',
              'Sua tarefa é redigir o texto oficial da Ata do Conselho de Classe em português formal, claro, objetivo e em terceira pessoa, pronto para constar no Livro Oficial de Atas.',
              'REGRAS INVIOLÁVEIS:',
              '1. Baseie-se EXCLUSIVAMENTE nos dados e registros reais fornecidos abaixo (síntese geral da turma, pareceres individuais, deliberações, indicadores do mapão, Busca Ativa, ocorrências e rascunho prévio).',
              '2. NUNCA invente nomes de alunos, notas, frequências, fatos, datas ou decisões que não estejam nos registros enviados.',
              '3. Considere e integre com fidelidade tudo o que foi escrito sobre a turma e sobre os estudantes no bimestre/conselho, organizando o conteúdo nos 4 campos solicitados:',
              '   - aberturaPanorama (1 parágrafo objetivo, ~70-120 palavras): abertura da sessão e panorama geral quantitativo e qualitativo da turma (incluindo síntese geral escrita pela equipe).',
              '   - oqueFoiFaladoDiscurso (2 a 3 parágrafos bem articulados, ~140-260 palavras): síntese do que foi debatido sobre rendimento, frequência global, casos em pauta, pareceres individuais registrados, ocorrências relevantes e situação de Busca Ativa.',
              '   - oqueFoiPensadoEstrategias (1 a 2 parágrafos, ~90-180 palavras): estratégias pedagógicas propostas pelo coletivo (recuperação contínua/intensiva, compensação de ausências, tutoria PEI, AEE, acompanhamento familiar e encaminhamentos sugeridos nos pareceres).',
              '   - decisoesEncaminhamentos (1 a 2 parágrafos, ~90-180 palavras): decisões coletivas oficiais, deliberações registradas, convocações, encaminhamentos de Busca Ativa/Conselho Tutelar e, no Conselho Final, consolidação de aprovações, aprovações pelo conselho, retenções e enturmação do ano seguinte.',
              '4. Não use markdown (sem asteriscos, sem hashtags, sem listas com hífen cru); escreva em texto corrido de Ata oficial, usando quebras de parágrafo simples quando necessário.'
            ].join('\n');

            const responseSchema = {
              type: 'object',
              properties: {
                aberturaPanorama: {
                  type: 'string',
                  description: 'Seção I da Ata: Abertura e Panorama Inicial da Turma.'
                },
                oqueFoiFaladoDiscurso: {
                  type: 'string',
                  description: 'Seção II da Ata: O que foi Falado e Discutido no Conselho.'
                },
                oqueFoiPensadoEstrategias: {
                  type: 'string',
                  description: 'Seção III da Ata: O que foi Pensado e Proposto (estratégias pedagógicas).'
                },
                decisoesEncaminhamentos: {
                  type: 'string',
                  description: 'Seção IV da Ata: Decisões Coletivas, Encaminhamentos e Combinados Finais.'
                }
              },
              required: [
                'aberturaPanorama',
                'oqueFoiFaladoDiscurso',
                'oqueFoiPensadoEstrategias',
                'decisoesEncaminhamentos'
              ]
            };

            const isAuthError = (err: any): boolean => {
              const status = Number(err?.status || err?.code || 0);
              const msg = String(err?.message || err || '');
              return (
                status === 401 ||
                status === 403 ||
                msg.includes('PERMISSION_DENIED') ||
                msg.includes('API_KEY_INVALID')
              );
            };

            // Prioriza gemini-3.5-flash-lite e gemini-helium (alta disponibilidade e velocidade) via Interactions API
            const candidatos: Array<{
              model: string;
              thinkingLevel: 'minimal' | 'low';
              timeoutMs: number;
            }> = sortCandidatesByHealth([
              {
                model: 'gemini-3.5-flash-lite',
                thinkingLevel: 'minimal',
                timeoutMs: 22000
              },
              {
                model: 'gemini-helium',
                thinkingLevel: 'low',
                timeoutMs: 25000
              }
            ]);

            let ultimoErro: any = null;
            let parsedJson: Record<string, any> | null = null;
            let modeloUsado = '';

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
                      type: 'text',
                      mime_type: 'application/json',
                      schema: responseSchema
                    },
                    store: false
                  } as any),
                  cand.timeoutMs,
                  cand.model
                );

                const rawText = String(
                  (interaction as any)?.output_text ||
                    (Array.isArray((interaction as any)?.outputs)
                      ? (interaction as any).outputs
                          .filter((o: any) => o && o.type === 'text' && typeof o.text === 'string')
                          .map((o: any) => o.text)
                          .join('')
                      : '') ||
                    ''
                ).trim();

                if (!rawText) {
                  throw new Error('Resposta vazia retornada pelo modelo Gemini.');
                }

                let jsonClean = rawText
                  .replace(/^```json\s*/i, '')
                  .replace(/^```\s*/i, '')
                  .replace(/\s*```$/i, '')
                  .trim();

                let candidateParsed: Record<string, any>;
                try {
                  candidateParsed = JSON.parse(jsonClean);
                } catch {
                  const firstBrace = jsonClean.indexOf('{');
                  const lastBrace = jsonClean.lastIndexOf('}');
                  if (firstBrace >= 0 && lastBrace > firstBrace) {
                    candidateParsed = JSON.parse(jsonClean.slice(firstBrace, lastBrace + 1));
                  } else {
                    throw new Error('Resposta em formato JSON inválido retornada pelo Gemini.');
                  }
                }

                if (!candidateParsed || typeof candidateParsed !== 'object') {
                  throw new Error('Estrutura JSON inesperada retornada pelo Gemini.');
                }

                parsedJson = candidateParsed;
                modeloUsado = cand.model;
                clearGeminiModelHealth(cand.model);
                break;
              } catch (err: any) {
                ultimoErro = err;
                console.warn(`[API Conselho Especial] Falha no modelo ${cand.model}:`, String(err?.message || err).slice(0, 260));
                if (isAuthError(err)) {
                  // Erro de chave/permissão não se resolve trocando de modelo
                  throw err;
                }
                if (isGeminiQuotaError(err)) {
                  markGeminiModelQuotaExhausted(cand.model, err);
                  continue;
                }
                if (isTransientGeminiError(err)) {
                  markGeminiModelCooldown(cand.model, 90 * 1000);
                  continue;
                }
                // Outros erros específicos do modelo (400/404/JSON inválido): tenta o próximo candidato
                markGeminiModelCooldown(cand.model, 45 * 1000);
                continue;
              }
            }

            if (!parsedJson) {
              throw ultimoErro || new Error('Não foi possível obter resposta do Gemini no momento.');
            }

            const resultado: ConselhoAtaIaResultado = {
              aberturaPanorama: String(parsedJson.aberturaPanorama || '').trim(),
              oqueFoiFaladoDiscurso: String(parsedJson.oqueFoiFaladoDiscurso || '').trim(),
              oqueFoiPensadoEstrategias: String(parsedJson.oqueFoiPensadoEstrategias || '').trim(),
              decisoesEncaminhamentos: String(parsedJson.decisoesEncaminhamentos || '').trim(),
              modeloUsado,
              fontes: fontesResumo
            };

            if (
              !resultado.aberturaPanorama &&
              !resultado.oqueFoiFaladoDiscurso &&
              !resultado.oqueFoiPensadoEstrategias &&
              !resultado.decisoesEncaminhamentos
            ) {
              throw new Error('O modelo retornou os campos da Ata vazios.');
            }

            // Salva no cache RAM com eviction simples FIFO/TTL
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
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao sugerir Ata com Gemini:', err);
      const rawMsg = String(err?.message || err || '');
      const statusNum = Number(err?.status || err?.code || 0);

      if (isGeminiQuotaError(err)) {
        return res.status(429).json({
          error:
            'Cota temporária da API do Gemini atingida no momento. Aguarde alguns instantes e tente novamente (ou verifique o plano da chave em Settings > Secrets).'
        });
      }
      if (
        statusNum === 401 ||
        statusNum === 403 ||
        rawMsg.includes('PERMISSION_DENIED') ||
        rawMsg.includes('API_KEY_INVALID')
      ) {
        return res.status(403).json({
          error: 'Chave da API do Gemini inválida ou sem permissão. Verifique em Settings > Secrets.'
        });
      }
      if (isTransientGeminiError(err)) {
        return res.status(503).json({
          error: 'Serviço do Gemini temporariamente instável. Tente novamente em alguns segundos.'
        });
      }

      res.status(500).json({
        error: 'Não foi possível redigir a sugestão de Ata via Gemini.',
        details: rawMsg.slice(0, 300)
      });
    }
  });

  // DELETE: Remover Mapão de uma turma do Conselho
  app.delete('/api/conselho-especial/turma/:chave', async (req, res) => {
    try {
      const user = await requireConselhoEspecialUser(req, res);
      if (!user) return;

      const chave = String(req.params.chave || '').trim();
      if (!chave) {
        return res.status(400).json({ error: 'Chave da turma obrigatória.' });
      }

      const db = await getDatabase();
      await db.collection('conselhos_bimestre').deleteOne({ chaveTurmaBimestre: chave });
      removeCollectionCacheItem('conselhos_bimestre', chave);
      emitRealtimeChange('conselhos_bimestre', chave, 'delete');
      res.json({ sucesso: true });
    } catch (err: any) {
      console.error('[API Conselho Especial] Erro ao remover turma:', err);
      res.status(500).json({ error: 'Erro ao excluir turma do conselho.', details: err.message });
    }
  });

  // ==========================================
  // MÓDULO AEE (RESTRITO: PROF_AEE, CGPG, VICE_DIRETOR, DIRETOR E GOE; PEI TAMBÉM PARA PROFESSORES REGENTES)
  // ==========================================
  const ROLES_MODULO_AEE = new Set(['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PROF_AEE']);
  const ROLES_PEI_AEE = new Set([
    'DIRETOR',
    'SENIOR_GOE',
    'VICE_DIRETOR',
    'CGPG',
    'PROF_AEE',
    'PROFESSOR',
    'PROF_RECOMPOSICAO',
    'PAAC'
  ]);

  async function requireAeeUser(req: express.Request, res: express.Response) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: 'Autenticação obrigatória para acessar o módulo AEE.' });
      return null;
    }
    const isReadOnlySupervisor = req.method === 'GET' && realUser.realRole === 'SUPERVISOR_ENSINO';
    if (!ROLES_MODULO_AEE.has(realUser.realRole) && !isReadOnlySupervisor) {
      res.status(403).json({
        error: `Acesso restrito: este documento do módulo AEE é exclusivo para Prof AEE, CGPG, Vice-Direção, Direção e GOE (perfil: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }

  async function requirePeiOrAeeUser(req: express.Request, res: express.Response) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: 'Autenticação obrigatória para acessar o PEI / módulo AEE.' });
      return null;
    }
    const isReadOnlySupervisor = req.method === 'GET' && realUser.realRole === 'SUPERVISOR_ENSINO';
    if (!ROLES_PEI_AEE.has(realUser.realRole) && !isReadOnlySupervisor) {
      res.status(403).json({
        error: `Acesso restrito: o PEI é exclusivo para Professores Regentes, Prof AEE, CGPG, Vice-Direção, Direção e GOE (perfil: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }

  const normalizarBimestreAeeGlobal = (raw: unknown): '1B' | '2B' | '3B' | '4B' => {
    const s = String(raw || '').trim().toUpperCase();
    if (s === '2B' || s === '2' || s.startsWith('2')) return '2B';
    if (s === '3B' || s === '3' || s.startsWith('3')) return '3B';
    if (s === '4B' || s === '4' || s.startsWith('4')) return '4B';
    return '1B';
  };

  const parseAeeFlag = (a: any): boolean => {
    if (!a) return false;
    if (a.aee === true || a.aee === 1) return true;
    if (typeof a.aee === 'string') {
      const s = a.aee.trim().toUpperCase();
      return s === 'SIM' || s === 'TRUE' || s === '1' || s === 'S';
    }
    return false;
  };

  // Sincroniza no dossiê do estudante (coleção alunos) o registro dos 5 documentos AEE realizados
  // REGRA CRÍTICA: nunca inclui id ou _id no payload enviado ao MongoDB ($set)
  async function sincronizarDocumentosAeeNoDossieAluno(db: any, raLimpo: string) {
    if (!raLimpo) return null;
    try {
      const [paeeDocs, acolhDocs, relBimDocs, estudoCasoDocs, peiDocs] = await Promise.all([
        getDocs<any>('aee_paee'),
        getDocs<any>('aee_acolhimento'),
        getDocs<any>('aee_relatorio_bimestral'),
        getDocs<any>('aee_estudo_caso'),
        getDocs<any>('aee_pei')
      ]);

      const raDigits = raLimpo.replace(/\D/g, '');
      const mesmoRa = (docRa: unknown): boolean => {
        const s = String(docRa || '').trim();
        if (!s) return false;
        if (s === raLimpo) return true;
        if (raDigits && s.replace(/\D/g, '') === raDigits) return true;
        return false;
      };

      const resumo: {
        estudoCaso: { salvo: boolean; atualizadoEm: string; atualizadoPor: string } | null;
        paee: Record<string, { salvo: boolean; atualizadoEm: string; atualizadoPor: string }>;
        acolhimento: Record<string, { salvo: boolean; atualizadoEm: string; atualizadoPor: string }>;
        relatorioBimestral: Record<string, { salvo: boolean; atualizadoEm: string; atualizadoPor: string }>;
        pei: Record<
          string,
          { salvo: boolean; quantidade: number; componentes: string[]; atualizadoEm: string; atualizadoPor: string }
        >;
        totalRealizados: number;
        ultimaAtualizacao: string;
      } = {
        estudoCaso: null,
        paee: {},
        acolhimento: {},
        relatorioBimestral: {},
        pei: {},
        totalRealizados: 0,
        ultimaAtualizacao: ''
      };

      const atualizarUltima = (atualizadoEm: string) => {
        if (!resumo.ultimaAtualizacao || atualizadoEm > resumo.ultimaAtualizacao) {
          resumo.ultimaAtualizacao = atualizadoEm;
        }
      };

      for (const d of estudoCasoDocs) {
        if (!d || !mesmoRa(d.raAluno)) continue;
        const atualizadoEm = String(d.updatedAt || d.createdAt || new Date().toISOString());
        const atualizadoPor = String(d.updatedBy || 'Equipe AEE');
        if (!resumo.estudoCaso || atualizadoEm >= resumo.estudoCaso.atualizadoEm) {
          resumo.estudoCaso = { salvo: true, atualizadoEm, atualizadoPor };
        }
        atualizarUltima(atualizadoEm);
      }

      const registrar = (
        destino: Record<string, { salvo: boolean; atualizadoEm: string; atualizadoPor: string }>,
        docs: any[]
      ) => {
        for (const d of docs) {
          if (!d || !mesmoRa(d.raAluno)) continue;
          const bim = normalizarBimestreAeeGlobal(d.bimestre);
          const atualizadoEm = String(d.updatedAt || d.createdAt || new Date().toISOString());
          const atualizadoPor = String(d.updatedBy || 'Equipe AEE');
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
        const atualizadoEm = String(d.updatedAt || d.createdAt || new Date().toISOString());
        const atualizadoPor = String(d.updatedBy || d.professorRegente || 'Professor Regente');
        const compLabel = String(d.componenteCurricular || d.professorRegente || 'PEI').trim();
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

      resumo.totalRealizados =
        (resumo.estudoCaso ? 1 : 0) +
        Object.keys(resumo.paee).length +
        Object.keys(resumo.acolhimento).length +
        Object.keys(resumo.relatorioBimestral).length +
        totalPeiDocs;

      const alunosCol = db.collection('alunos');
      const alunoExist = await alunosCol.findOne({
        $or: [{ ra: raLimpo }, { _id: raLimpo as any }]
      });

      if (alunoExist) {
        await alunosCol.updateOne(
          { _id: alunoExist._id },
          { $set: { documentosAee: resumo } }
        );
        const alunoAtualizado = { ...formatMongoDoc(alunoExist), documentosAee: resumo };
        const cacheId = String(alunoExist.ra || alunoExist._id || raLimpo);
        patchCollectionCacheItem('alunos', cacheId, alunoAtualizado, true);
        emitRealtimeChange('alunos', cacheId, 'set');
      }

      return resumo;
    } catch (syncErr) {
      console.warn('[API AEE] Aviso ao sincronizar resumo AEE no dossiê do aluno:', syncErr);
      return null;
    }
  }

  // GET: Contexto do Módulo AEE (com separação estrita de acesso: AEE completo vs Professores Regentes somente PEI)
  app.get('/api/aee/contexto', async (req, res) => {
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
        getDocs<any>('alunos'),
        getDocs<any>('usuarios'),
        getDocs<any>('clovis_horarios_cache'),
        getDocs<any>('aee_pei'),
        acessoCompletoAee ? getDocs<any>('aee_paee') : Promise.resolve([]),
        acessoCompletoAee ? getDocs<any>('aee_acolhimento') : Promise.resolve([]),
        acessoCompletoAee ? getDocs<any>('aee_relatorio_bimestral') : Promise.resolve([]),
        acessoCompletoAee ? getDocs<any>('aee_estudo_caso') : Promise.resolve([])
      ]);

      const isAlunoAtivoAee = (a: any): boolean => {
        if (a?.ativo === false) return false;
        const st = normalizarTextoComparacao(String(a?.status || a?.situacao || 'ATIVO'));
        if (!st || st === 'ATIVO' || st === 'ATIVA' || st === 'MATRICULADO' || st === 'CURSANDO') return true;
        return !/(TRANSFER|BAIXA|REMANEJ|ABANDON|DESIST|EVAD|CONCLU|INATIV|CANCEL|NAO COMPAREC|FALEC)/.test(st);
      };

      const extrairChaveTurmaAee = (raw: string): string => {
        const norm = normalizarTextoComparacao(raw);
        if (!norm) return '';
        const limpo = norm
          .replace(/\b(TURMA|ENSINO|MEDIO|FUNDAMENTAL|PEI|INTEGRAL|MANHA|TARDE|NOITE|REGULAR|EM|EF)\b/g, ' ')
          .replace(/[^0-9A-Z]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const m = limpo.match(/\b(\d)\s*(?:O|A)?\s*(?:ANO|SERIE)?\s*([A-Z])\b/);
        if (m) return `${m[1]}${m[2]}`;
        const m2 = limpo.match(/\b(\d)([A-Z])\b/);
        if (m2) return `${m2[1]}${m2[2]}`;
        return '';
      };

      const isDisciplinaNaoRegenciaAee = (disc: string): boolean => {
        const d = normalizarTextoComparacao(disc);
        if (!d || d === '-') return true;
        return /\b(ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|FORMACAO|ATENDIMENTO|TUTORIA)\b/.test(d);
      };

      const mapearAlunoAee = (a: any) => {
        const ra = String(a?.ra || a?.id || '').trim();
        const turma = String(a?.turma || a?.serie || '').trim();
        const dataNascRaw =
          a?.dataNascimento ||
          a?.data_nascimento ||
          a?.nascimento ||
          a?.dt_nascimento ||
          a?.dtNascimento ||
          '';
        const sexoRaw = String(a?.sexo || a?.genero || '').trim();
        const responsavelRaw = String(
          a?.responsavel || a?.mae || a?.pai || a?.filiacao_1 || a?.filiacao || ''
        ).trim();
        const turnoRaw = String(a?.turno || a?.periodo || '').trim();

        const enderecoRaw = String(
          a?.endereco || a?.enderecoResidencial || a?.logradouro || ''
        ).trim();
        const telefoneRaw = String(
          a?.telefone || a?.celular || a?.whatsapp || a?.fone || a?.telefoneResponsavel || ''
        ).trim();

        return {
          ra,
          nome: String(a?.nome || '').trim(),
          turma,
          turmaChave: extrairChaveTurmaAee(turma),
          segmento: String(a?.segmento || '').trim(),
          dataNascimento: String(dataNascRaw || '').trim(),
          sexo: sexoRaw,
          turno: turnoRaw || 'Integral (PEI 9h)',
          responsavel: responsavelRaw,
          endereco: enderecoRaw,
          telefone: telefoneRaw,
          aee: parseAeeFlag(a),
          infoAEE: String(a?.infoAEE || a?.observacoes_aee || a?.laudo || a?.deficiencia || '').trim(),
          tutor: String(a?.tutor || a?.tutorNome || a?.nomeTutor || a?.tutor_2027 || a?.tutor_2026 || '').trim()
        };
      };

      const alunosAtivos = alunosDocs
        .filter((a: any) => a && a.nome && isAlunoAtivoAee(a))
        .map(mapearAlunoAee)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const alunosAEE = alunosAtivos.filter((a) => a.aee);

      interface UsuarioLimpoAee {
        nome: string;
        cargo: string;
        roleNorm: string;
        disciplina: string;
        professorVinculado: string;
        nomeNorm: string;
        vincNorm: string;
      }

      const usuariosAtivos: UsuarioLimpoAee[] = [];
      const seenUsers = new Map<string, { nome: string; cargo: string; roleNorm: string; disciplina: string }>();

      for (const u of usuariosDocs) {
        if (u?.ativo === false || String(u?.status || '').trim().toUpperCase() === 'INATIVO') continue;
        const nome = String(u?.nome || '').trim();
        if (!nome || nome.length < 2) continue;
        const roleNorm = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || u?.role);
        const key = normalizarTextoComparacao(nome);
        const profVinc = String(u?.professorVinculado || '').trim();
        const disc = String(u?.disciplina || u?.componente || '').trim();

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

      const resolverUsuarioPorHorarioAee = (profHorario: string): UsuarioLimpoAee | null => {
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
        const hFirst = hNorm.split(' ')[0];
        if (hFirst && hFirst.length >= 3) {
          const byFirstVinc = usuariosAtivos.filter(
            (u) => u.vincNorm && (u.vincNorm === hFirst || hNorm.startsWith(`${u.vincNorm} `))
          );
          if (byFirstVinc.length === 1) return byFirstVinc[0];
        }
        return null;
      };

      const discGeralPorProf = new Map<string, Set<string>>();
      const turmaProfMap = new Map<
        string,
        Map<string, { nome: string; cargo: string; roleNorm: string; disciplinas: Set<string> }>
      >();

      for (const h of horariosDocs) {
        const profRaw = String(h?.professor || '').trim();
        const turmaRaw = String(h?.turma || '').trim();
        const discRaw = String(h?.disciplina || '').trim();
        if (!profRaw || profRaw === '-') continue;
        const slotTurmaKey = extrairChaveTurmaAee(turmaRaw);
        if (!slotTurmaKey || isDisciplinaNaoRegenciaAee(discRaw)) continue;

        const match = resolverUsuarioPorHorarioAee(profRaw);
        const nomeFinal = match ? match.nome : profRaw;
        const nomeKey = normalizarTextoComparacao(nomeFinal);

        if (!discGeralPorProf.has(nomeKey)) discGeralPorProf.set(nomeKey, new Set());
        discGeralPorProf.get(nomeKey)!.add(discRaw);

        if (!seenUsers.has(nomeKey)) {
          seenUsers.set(nomeKey, {
            nome: nomeFinal,
            cargo: 'PROFESSOR',
            roleNorm: 'PROFESSOR',
            disciplina: discRaw
          });
        }

        if (!turmaProfMap.has(slotTurmaKey)) turmaProfMap.set(slotTurmaKey, new Map());
        const profsDaTurma = turmaProfMap.get(slotTurmaKey)!;
        if (!profsDaTurma.has(nomeKey)) {
          profsDaTurma.set(nomeKey, {
            nome: nomeFinal,
            cargo: match?.cargo || 'PROFESSOR',
            roleNorm: match?.roleNorm || 'PROFESSOR',
            disciplinas: new Set<string>()
          });
        }
        profsDaTurma.get(nomeKey)!.disciplinas.add(discRaw);
      }

      for (const [key, item] of seenUsers.entries()) {
        if (!item.disciplina) {
          const ds = discGeralPorProf.get(key);
          if (ds && ds.size > 0) {
            item.disciplina = Array.from(ds).slice(0, 3).join(', ');
          }
        }
      }

      const listaUsuarios = Array.from(seenUsers.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      const diretores = listaUsuarios.filter((u) => u.roleNorm === 'DIRETOR');
      const vices = listaUsuarios.filter((u) => u.roleNorm === 'VICE_DIRETOR');
      const cgpgs = listaUsuarios.filter((u) => u.roleNorm === 'CGPG');
      const profsAee = listaUsuarios.filter((u) => u.roleNorm === 'PROF_AEE');
      const todosProfessores = listaUsuarios.filter((u) =>
        ['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'PAAC'].includes(u.roleNorm)
      );

      const professoresPorTurma: Record<string, Array<{ nome: string; disciplina: string; roleNorm: string }>> = {};
      for (const [tKey, pMap] of turmaProfMap.entries()) {
        professoresPorTurma[tKey] = Array.from(pMap.values())
          .map((p) => ({
            nome: p.nome,
            disciplina: Array.from(p.disciplinas).join(', '),
            roleNorm: p.roleNorm
          }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      }

      const limparListaDocsAee = (docs: any[], incluirBimestre = true) =>
        docs
          .map((doc: any) => {
            const { _id, id: _omitId, ...rest } = doc || {};
            if (!rest || !rest.chaveDocumento) return null;
            return incluirBimestre
              ? {
                  ...rest,
                  bimestre: normalizarBimestreAeeGlobal(rest.bimestre)
                }
              : rest;
          })
          .filter(Boolean)
          .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

      const documentosEstudoCaso = acessoCompletoAee ? limparListaDocsAee(estudoCasoDocs, false) : [];
      const documentosPaee = acessoCompletoAee ? limparListaDocsAee(paeeDocs, true) : [];
      const documentosAcolhimento = acessoCompletoAee ? limparListaDocsAee(acolhimentoDocs, true) : [];
      const documentosRelatorioBimestral = acessoCompletoAee ? limparListaDocsAee(relatorioBimestralDocs, true) : [];
      const documentosPei = limparListaDocsAee(peiDocs, true);

      res.json({
        sucesso: true,
        acessoCompletoAee,
        usuarioAtual: {
          nome: user.nome || '',
          email: user.email || '',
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
    } catch (err: any) {
      console.error('[API AEE] Erro ao carregar contexto AEE:', err);
      res.status(500).json({ error: 'Erro ao carregar dados do módulo AEE.', details: err.message });
    }
  });

  // GET: Listar todos os documentos PAEE salvos
  app.get('/api/aee/paee', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const paeeDocs = await getDocs<any>('aee_paee');
      const documentos = paeeDocs
        .map((doc: any) => {
          const { _id, id: _omitId, ...rest } = doc || {};
          if (!rest || !rest.chaveDocumento) return null;
          return { ...rest, bimestre: normalizarBimestreAeeGlobal(rest.bimestre) };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

      res.json({ sucesso: true, documentos });
    } catch (err: any) {
      console.error('[API AEE] Erro ao listar PAEE:', err);
      res.status(500).json({ error: 'Erro ao listar documentos PAEE.', details: err.message });
    }
  });

  // POST: Salvar ou atualizar documento PAEE bimestral no banco (sem campos id/_id no payload)
  app.post('/api/aee/paee', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const raLimpo = String(body.raAluno || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
      const nomeCompleto = String(body.nomeCompleto || '').trim().slice(0, 200);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);

      if (!raLimpo || !nomeCompleto) {
        return res.status(400).json({ error: 'Selecione um estudante cadastrado antes de salvar o PAEE.' });
      }

      const chaveDocumento = `PAEE_${bimestre}_${raLimpo}`;

      const str = (v: unknown, maxLen = 8000): string =>
        typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
      const strArr = (v: unknown, maxItems = 40, maxLen = 200): string[] =>
        Array.isArray(v)
          ? v
              .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxLen) : ''))
              .filter(Boolean)
              .slice(0, maxItems)
          : [];

      const profsRegentesRaw = Array.isArray(body.assinaturas?.professoresRegentes)
        ? body.assinaturas.professoresRegentes
        : [];
      const professoresRegentes = profsRegentesRaw
        .map((p: any) => ({
          nome: str(p?.nome, 160),
          disciplina: str(p?.disciplina, 180)
        }))
        .filter((p: { nome: string }) => Boolean(p.nome))
        .slice(0, 40);

      const nowIso = new Date().toISOString();
      const updatedBy = String(user.nome || user.email || 'Usuário AEE').trim();

      const paeeDocPayload = {
        chaveDocumento,
        tipoDocumento: 'PAEE',
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: str(body.cabecalho?.unidadeRegional, 200) || 'UNIDADE REGIONAL DE ENSINO – SÃO BERNARDO DO CAMPO',
          escola: str(body.cabecalho?.escola, 200) || 'E. E. Prof. Clóvis de Lucca',
          endereco:
            str(body.cabecalho?.endereco, 300) ||
            'Rua dos Vianas, 1915 – Baeta Neves – São Bernardo do Campo – SP – CEP: 09760-510'
        },
        nomeCompleto,
        dataNascimento: str(body.dataNascimento, 40),
        sexo: ['Feminino', 'Masculino', ''].includes(str(body.sexo, 20)) ? str(body.sexo, 20) : '',
        escola: str(body.escola, 200) || 'E. E. Prof. Clóvis de Lucca',
        turno: str(body.turno, 80),
        turma: str(body.turma, 80),
        anoEscolaridade: str(body.anoEscolaridade, 120),
        elegibilidade: strArr(body.elegibilidade, 15, 120),
        nivelApoio: ['Nível 1', 'Nível 2', 'Nível 3', ''].includes(str(body.nivelApoio, 20))
          ? str(body.nivelApoio, 20)
          : '',
        observacoesNivelApoio: str(body.observacoesNivelApoio, 4000),
        estudoDeCasoRelato: str(body.estudoDeCasoRelato, 12000),
        servicosApoio: strArr(body.servicosApoio, 10, 200),
        atividadesProfissionalApoio: strArr(body.atividadesProfissionalApoio, 15, 250),
        motivosIndicacaoApoio: str(body.motivosIndicacaoApoio, 8000),
        habilidadesDesenvolvidasAee: str(body.habilidadesDesenvolvidasAee, 8000),
        estrategiasAee: str(body.estrategiasAee, 8000),
        planejamentoBimestral: {
          b1: str(body.planejamentoBimestral?.b1, 6000),
          b2: str(body.planejamentoBimestral?.b2, 6000),
          b3: str(body.planejamentoBimestral?.b3, 6000),
          b4: str(body.planejamentoBimestral?.b4, 6000)
        },
        orientacoesProfessorRegente: str(body.orientacoesProfessorRegente, 8000),
        orientacoesEnsinoColaborativo: str(body.orientacoesEnsinoColaborativo, 8000),
        orientacoesEquipeGestoraOutros: str(body.orientacoesEquipeGestoraOutros, 8000),
        materiaisRecursosAcessibilidade: str(body.materiaisRecursosAcessibilidade, 8000),
        materiaisPddePaulista: str(body.materiaisPddePaulista, 8000),
        medidasSuperacaoBarreiras: str(body.medidasSuperacaoBarreiras, 8000),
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
      const col = db.collection('aee_paee');
      const filtroExistente =
        bimestre === '1B'
          ? {
              $or: [
                { chaveDocumento },
                { raAluno: raLimpo, bimestre: '1B' },
                { raAluno: raLimpo, bimestre: { $exists: false } }
              ]
            }
          : { $or: [{ chaveDocumento }, { raAluno: raLimpo, bimestre }] };

      const existing = await col.findOne(filtroExistente);
      const createdAt = existing?.createdAt || nowIso;

      const docFinal = {
        ...paeeDocPayload,
        createdAt
      };

      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal, $unset: { anoLetivo: '' } });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem('aee_paee', existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }

      patchCollectionCacheItem('aee_paee', chaveDocumento, docFinal, true);
      emitRealtimeChange('aee_paee', chaveDocumento, 'set');
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);

      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao salvar PAEE:', err);
      res.status(500).json({ error: 'Erro ao salvar o documento PAEE.', details: err.message });
    }
  });

  // DELETE: Excluir documento PAEE salvo
  app.delete('/api/aee/paee/:chave', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const chave = String(req.params.chave || '').trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: 'Chave do documento PAEE inválida.' });
      }

      const db = await getDatabase();
      const existing = await db.collection('aee_paee').findOne({ chaveDocumento: chave });
      await db.collection('aee_paee').deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem('aee_paee', chave);
      emitRealtimeChange('aee_paee', chave, 'delete');

      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }

      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao excluir PAEE:', err);
      res.status(500).json({ error: 'Erro ao excluir documento PAEE.', details: err.message });
    }
  });

  // GET: Listar todos os Relatórios de Acolhimento bimestrais salvos
  app.get('/api/aee/acolhimento', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const docs = await getDocs<any>('aee_acolhimento');
      const documentos = docs
        .map((doc: any) => {
          const { _id, id: _omitId, ...rest } = doc || {};
          if (!rest || !rest.chaveDocumento) return null;
          return { ...rest, bimestre: normalizarBimestreAeeGlobal(rest.bimestre) };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

      res.json({ sucesso: true, documentos });
    } catch (err: any) {
      console.error('[API AEE] Erro ao listar Acolhimento:', err);
      res.status(500).json({ error: 'Erro ao listar Relatórios de Acolhimento.', details: err.message });
    }
  });

  // POST: Salvar ou atualizar Relatório de Acolhimento bimestral (sem campos id/_id no payload)
  app.post('/api/aee/acolhimento', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const raLimpo = String(body.raAluno || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
      const nomeAluno = String(body.nomeAluno || '').trim().slice(0, 200);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);

      if (!raLimpo || !nomeAluno) {
        return res.status(400).json({ error: 'Selecione um estudante cadastrado antes de salvar o Relatório de Acolhimento.' });
      }

      const chaveDocumento = `ACOLHIMENTO_${bimestre}_${raLimpo}`;
      const str = (v: unknown, maxLen = 8000): string =>
        typeof v === 'string' ? v.trim().slice(0, maxLen) : '';

      const profsRegentesRaw = Array.isArray(body.assinaturas?.professoresRegentes)
        ? body.assinaturas.professoresRegentes
        : [];
      const professoresRegentes = profsRegentesRaw
        .map((p: any) => ({
          nome: str(p?.nome, 160),
          disciplina: str(p?.disciplina, 180)
        }))
        .filter((p: { nome: string }) => Boolean(p.nome))
        .slice(0, 40);

      const nowIso = new Date().toISOString();
      const updatedBy = String(user.nome || user.email || 'Usuário AEE').trim();

      const acolhimentoPayload = {
        chaveDocumento,
        tipoDocumento: 'ACOLHIMENTO',
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: str(body.cabecalho?.unidadeRegional, 200) || 'UNIDADE REGIONAL DE ENSINO – SÃO BERNARDO DO CAMPO',
          escola: str(body.cabecalho?.escola, 200) || 'E. E. Prof. Clóvis de Lucca',
          endereco:
            str(body.cabecalho?.endereco, 300) ||
            'Rua dos Vianas, 1915 – Baeta Neves – São Bernardo do Campo – SP – CEP: 09760-510'
        },
        escola: str(body.escola, 200) || 'E. E. Prof. Clóvis de Lucca',
        nomeAluno,
        serieAno: str(body.serieAno, 120),
        dataAcolhimentoInicial: str(body.dataAcolhimentoInicial, 40),
        dataRetornoBimestral: str(body.dataRetornoBimestral, 40),
        eixos: {
          relatorioEstudoCasoApresentado: Boolean(body.eixos?.relatorioEstudoCasoApresentado),
          relatorioEstudoCasoTexto: str(body.eixos?.relatorioEstudoCasoTexto, 8000),
          apoiosRecursosApresentados: Boolean(body.eixos?.apoiosRecursosApresentados),
          apoiosRecursosTexto: str(body.eixos?.apoiosRecursosTexto, 8000),
          objetivosMetasPaeeApresentados: Boolean(body.eixos?.objetivosMetasPaeeApresentados),
          objetivosMetasPaeeTexto: str(body.eixos?.objetivosMetasPaeeTexto, 8000),
          frequenciaOrganizacaoExplicada: Boolean(body.eixos?.frequenciaOrganizacaoExplicada),
          frequenciaOrganizacaoTexto: str(body.eixos?.frequenciaOrganizacaoTexto, 8000),
          orientacoesFamiliaCasa: str(body.eixos?.orientacoesFamiliaCasa, 10000)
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
      const col = db.collection('aee_acolhimento');
      const existing = await col.findOne({ $or: [{ chaveDocumento }, { raAluno: raLimpo, bimestre }] });
      const createdAt = existing?.createdAt || nowIso;

      const docFinal = {
        ...acolhimentoPayload,
        createdAt
      };

      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal, $unset: { anoLetivo: '' } });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem('aee_acolhimento', existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }

      patchCollectionCacheItem('aee_acolhimento', chaveDocumento, docFinal, true);
      emitRealtimeChange('aee_acolhimento', chaveDocumento, 'set');
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);

      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao salvar Relatório de Acolhimento:', err);
      res.status(500).json({ error: 'Erro ao salvar o Relatório de Acolhimento.', details: err.message });
    }
  });

  // DELETE: Excluir Relatório de Acolhimento salvo
  app.delete('/api/aee/acolhimento/:chave', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const chave = String(req.params.chave || '').trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: 'Chave do Relatório de Acolhimento inválida.' });
      }

      const db = await getDatabase();
      const existing = await db.collection('aee_acolhimento').findOne({ chaveDocumento: chave });
      await db.collection('aee_acolhimento').deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem('aee_acolhimento', chave);
      emitRealtimeChange('aee_acolhimento', chave, 'delete');

      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }

      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao excluir Acolhimento:', err);
      res.status(500).json({ error: 'Erro ao excluir Relatório de Acolhimento.', details: err.message });
    }
  });

  // GET: Listar todos os Relatórios Bimestrais AEE salvos
  app.get('/api/aee/relatorio-bimestral', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const docs = await getDocs<any>('aee_relatorio_bimestral');
      const documentos = docs
        .map((doc: any) => {
          const { _id, id: _omitId, ...rest } = doc || {};
          if (!rest || !rest.chaveDocumento) return null;
          return { ...rest, bimestre: normalizarBimestreAeeGlobal(rest.bimestre) };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

      res.json({ sucesso: true, documentos });
    } catch (err: any) {
      console.error('[API AEE] Erro ao listar Relatório Bimestral:', err);
      res.status(500).json({ error: 'Erro ao listar Relatórios Bimestrais.', details: err.message });
    }
  });

  // POST: Salvar ou atualizar Relatório de Orientação e Retorno Bimestral (sem campos id/_id no payload)
  app.post('/api/aee/relatorio-bimestral', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const raLimpo = String(body.raAluno || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
      const nomeAluno = String(body.nomeAluno || '').trim().slice(0, 200);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);

      if (!raLimpo || !nomeAluno) {
        return res
          .status(400)
          .json({ error: 'Selecione um estudante cadastrado antes de salvar o Relatório Bimestral.' });
      }

      const chaveDocumento = `RELATORIO_BIMESTRAL_${bimestre}_${raLimpo}`;
      const str = (v: unknown, maxLen = 10000): string =>
        typeof v === 'string' ? v.trim().slice(0, maxLen) : '';

      const profsRegentesRaw = Array.isArray(body.assinaturas?.professoresRegentes)
        ? body.assinaturas.professoresRegentes
        : [];
      const professoresRegentes = profsRegentesRaw
        .map((p: any) => ({
          nome: str(p?.nome, 160),
          disciplina: str(p?.disciplina, 180)
        }))
        .filter((p: { nome: string }) => Boolean(p.nome))
        .slice(0, 40);

      const nowIso = new Date().toISOString();
      const updatedBy = String(user.nome || user.email || 'Usuário AEE').trim();

      const relatorioPayload = {
        chaveDocumento,
        tipoDocumento: 'RELATORIO_BIMESTRAL',
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional:
            str(body.cabecalho?.unidadeRegional, 200) || 'UNIDADE REGIONAL DE ENSINO – SÃO BERNARDO DO CAMPO',
          escola: str(body.cabecalho?.escola, 200) || 'E. E. Prof. Clóvis de Lucca',
          endereco:
            str(body.cabecalho?.endereco, 300) ||
            'Rua dos Vianas, 1915 – Baeta Neves – São Bernardo do Campo – SP – CEP: 09760-510'
        },
        escola: str(body.escola, 200) || 'E. E. Prof. Clóvis de Lucca',
        nomeAluno,
        serieAno: str(body.serieAno, 120),
        dataRelatorio: str(body.dataRelatorio, 40),
        respostas: {
          q1ObjetivosAprendizagem: str(body.respostas?.q1ObjetivosAprendizagem, 10000),
          q2MetodologiasRecursos: str(body.respostas?.q2MetodologiasRecursos, 10000),
          q3ProgressosIdentificados: str(body.respostas?.q3ProgressosIdentificados, 10000),
          q4DesafiosEnfrentados: str(body.respostas?.q4DesafiosEnfrentados, 10000),
          q5IntervencoesAdaptacoes: str(body.respostas?.q5IntervencoesAdaptacoes, 10000)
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
      const col = db.collection('aee_relatorio_bimestral');
      const existing = await col.findOne({ $or: [{ chaveDocumento }, { raAluno: raLimpo, bimestre }] });
      const createdAt = existing?.createdAt || nowIso;

      const docFinal = {
        ...relatorioPayload,
        createdAt
      };

      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem('aee_relatorio_bimestral', existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }

      patchCollectionCacheItem('aee_relatorio_bimestral', chaveDocumento, docFinal, true);
      emitRealtimeChange('aee_relatorio_bimestral', chaveDocumento, 'set');
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);

      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao salvar Relatório Bimestral:', err);
      res.status(500).json({ error: 'Erro ao salvar o Relatório Bimestral.', details: err.message });
    }
  });

  // DELETE: Excluir Relatório Bimestral AEE salvo
  app.delete('/api/aee/relatorio-bimestral/:chave', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const chave = String(req.params.chave || '').trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: 'Chave do Relatório Bimestral inválida.' });
      }

      const db = await getDatabase();
      const existing = await db.collection('aee_relatorio_bimestral').findOne({ chaveDocumento: chave });
      await db.collection('aee_relatorio_bimestral').deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem('aee_relatorio_bimestral', chave);
      emitRealtimeChange('aee_relatorio_bimestral', chave, 'delete');

      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }

      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao excluir Relatório Bimestral:', err);
      res.status(500).json({ error: 'Erro ao excluir Relatório Bimestral.', details: err.message });
    }
  });

  // ==========================================
  // ESTUDO DE CASO (ANUAL - 1 VEZ POR ANO · RESTRITO AEE)
  // ==========================================
  app.get('/api/aee/estudo-caso', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;
      const docs = await getDocs<any>('aee_estudo_caso');
      const limpos = docs
        .map((doc: any) => {
          const { _id, id: _omitId, ...rest } = doc || {};
          return rest;
        })
        .filter((d: any) => d && d.chaveDocumento)
        .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      res.json({ sucesso: true, documentos: limpos });
    } catch (err: any) {
      console.error('[API AEE] Erro ao listar Estudos de Caso:', err);
      res.status(500).json({ error: 'Erro ao listar Estudos de Caso.' });
    }
  });

  // POST: Salvar ou atualizar Estudo de Caso anual (REGRA CRÍTICA: nunca inclui id ou _id)
  app.post('/api/aee/estudo-caso', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const body = req.body || {};
      const raLimpo = String(body.raAluno || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
      const nomeEstudante = String(body.nomeEstudante || '').trim().slice(0, 180);
      if (!raLimpo || !nomeEstudante) {
        return res.status(400).json({ error: 'Selecione um estudante válido antes de salvar o Estudo de Caso.' });
      }

      const cleanText = (val: unknown, maxLen = 8000) => String(val ?? '').trim().slice(0, maxLen);
      const cleanArr = (val: unknown, maxItems = 25, maxLen = 160): string[] => {
        if (!Array.isArray(val)) return [];
        return val
          .map((item) => String(item ?? '').trim().slice(0, maxLen))
          .filter(Boolean)
          .slice(0, maxItems);
      };

      const acompanhamentosClinicos = Array.isArray(body.acompanhamentosClinicos)
        ? body.acompanhamentosClinicos
            .slice(0, 15)
            .map((item: any) => ({
              especialidade: cleanText(item?.especialidade, 120),
              profissional: cleanText(item?.profissional, 140),
              contato: cleanText(item?.contato, 120),
              local: cleanText(item?.local, 160),
              horario: cleanText(item?.horario, 80),
              diasSemana: cleanText(item?.diasSemana, 120)
            }))
            .filter(
              (a: any) =>
                a.especialidade || a.profissional || a.contato || a.local || a.horario || a.diasSemana
            )
        : [];

      const nivelApoioRaw = cleanText(body.nivelApoio, 40);
      const nivelApoio = ['Nível de Apoio 1', 'Nível de Apoio 2', 'Nível de Apoio 3'].includes(nivelApoioRaw)
        ? nivelApoioRaw
        : '';

      const autorizaRaw = cleanText(body.autorizaContatoProfissionais, 10).toUpperCase();
      const autorizaContatoProfissionais =
        autorizaRaw === 'SIM' ? 'SIM' : autorizaRaw === 'NÃO' || autorizaRaw === 'NAO' ? 'NÃO' : '';

      const chaveDocumento = `ESTUDO_CASO_${raLimpo}`;
      const nowIso = new Date().toISOString();

      const estudoPayload = {
        chaveDocumento,
        tipoDocumento: 'ESTUDO_DE_CASO',
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: cleanText(
            body.cabecalho?.unidadeRegional || 'UNIDADE REGIONAL DE ENSINO – SÃO BERNARDO DO CAMPO',
            180
          ),
          escola: cleanText(body.cabecalho?.escola || 'E. E. Prof. Clóvis de Lucca', 180),
          endereco: cleanText(
            body.cabecalho?.endereco ||
              'Rua dos Vianas, 1915 – Baeta Neves – São Bernardo do Campo – SP – CEP: 09760-510',
            260
          )
        },
        nomeEstudante,
        dataNascimento: cleanText(body.dataNascimento, 40),
        idade: cleanText(body.idade, 30),
        escola: cleanText(body.escola || 'E. E. Prof. Clóvis de Lucca', 180),
        anoSerie: cleanText(body.anoSerie, 100),
        turno: cleanText(body.turno, 80),
        enderecoResidencial: cleanText(body.enderecoResidencial, 260),
        responsaveis: cleanText(body.responsaveis, 220),
        telefone: cleanText(body.telefone, 120),
        contatoEmergencia: cleanText(body.contatoEmergencia, 260),
        elegibilidade: cleanArr(body.elegibilidade, 15, 120),
        elegibilidadeOutros: cleanText(body.elegibilidadeOutros, 200),
        nivelApoio,
        informacoesSobreEstudante: cleanText(body.informacoesSobreEstudante, 10000),
        informacoesSobreEscola: cleanText(body.informacoesSobreEscola, 10000),
        informacoesSobreFamilia: cleanText(body.informacoesSobreFamilia, 10000),
        acompanhamentosClinicos,
        autorizaContatoProfissionais,
        especificarAutorizacaoContato: cleanText(body.especificarAutorizacaoContato, 500),
        justificativaNaoContato: cleanText(body.justificativaNaoContato, 1000),
        emailContatoProfissionais: cleanText(body.emailContatoProfissionais, 180),
        proficienciaLeituraEscritaNivel: cleanArr(body.proficienciaLeituraEscritaNivel, 12, 80),
        proficienciaLeituraEscritaRelato: cleanText(body.proficienciaLeituraEscritaRelato, 6000),
        operacoesMatematicasEComportamentos: cleanText(body.operacoesMatematicasEComportamentos, 6000),
        hiperfocoEComunicacao: cleanText(body.hiperfocoEComunicacao, 6000),
        desenvolvimentoMotor: cleanText(body.desenvolvimentoMotor, 4000),
        recursosAcessibilidade: cleanText(body.recursosAcessibilidade, 4000),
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
      const col = db.collection('aee_estudo_caso');
      const existing = await col.findOne({ $or: [{ chaveDocumento }, { raAluno: raLimpo }] });
      const createdAt = existing?.createdAt || nowIso;

      const docFinal = {
        ...estudoPayload,
        createdAt
      };

      if (existing?._id) {
        await col.updateOne({ _id: existing._id }, { $set: docFinal });
        if (existing.chaveDocumento && existing.chaveDocumento !== chaveDocumento) {
          removeCollectionCacheItem('aee_estudo_caso', existing.chaveDocumento);
        }
      } else {
        await col.updateOne({ chaveDocumento }, { $set: docFinal }, { upsert: true });
      }

      patchCollectionCacheItem('aee_estudo_caso', chaveDocumento, docFinal, true);
      emitRealtimeChange('aee_estudo_caso', chaveDocumento, 'set');
      const documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);

      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao salvar Estudo de Caso:', err);
      res.status(500).json({ error: 'Erro ao salvar o Estudo de Caso.', details: err.message });
    }
  });

  // DELETE: Excluir Estudo de Caso anual salvo
  app.delete('/api/aee/estudo-caso/:chave', async (req, res) => {
    try {
      const user = await requireAeeUser(req, res);
      if (!user) return;

      const chave = String(req.params.chave || '').trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(chave)) {
        return res.status(400).json({ error: 'Chave do Estudo de Caso inválida.' });
      }

      const db = await getDatabase();
      const existing = await db.collection('aee_estudo_caso').findOne({ chaveDocumento: chave });
      await db.collection('aee_estudo_caso').deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem('aee_estudo_caso', chave);
      emitRealtimeChange('aee_estudo_caso', chave, 'delete');

      let documentosAeeResumo = null;
      if (existing?.raAluno) {
        documentosAeeResumo = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
      }

      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao excluir Estudo de Caso:', err);
      res.status(500).json({ error: 'Erro ao excluir Estudo de Caso.', details: err.message });
    }
  });

  // ==========================================
  // PEI — PLANO EDUCACIONAL INDIVIDUALIZADO (BIMESTRAL · PROFESSOR REGENTE + EQUIPE AEE)
  // ==========================================
  app.get('/api/aee/pei', async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;
      const docs = await getDocs<any>('aee_pei');
      const limpos = docs
        .map((doc: any) => {
          const { _id, id: _omitId, ...rest } = doc || {};
          return rest
            ? {
                ...rest,
                bimestre: normalizarBimestreAeeGlobal(rest.bimestre)
              }
            : null;
        })
        .filter((d: any) => d && d.chaveDocumento)
        .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      res.json({ sucesso: true, documentos: limpos });
    } catch (err: any) {
      console.error('[API AEE] Erro ao listar PEIs:', err);
      res.status(500).json({ error: 'Erro ao listar PEIs.' });
    }
  });

  // POST: Salvar ou atualizar PEI bimestral (REGRA CRÍTICA: nunca inclui id ou _id)
  app.post('/api/aee/pei', async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;

      const body = req.body || {};
      const raLimpo = String(body.raAluno || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
      const nomeEstudante = String(body.nomeEstudante || '').trim().slice(0, 180);
      const professorRegente = String(body.professorRegente || user.nome || '').trim().slice(0, 140);
      const componenteCurricular = String(body.componenteCurricular || '').trim().slice(0, 120);

      if (!raLimpo || !nomeEstudante) {
        return res.status(400).json({ error: 'Selecione um estudante válido antes de salvar o PEI.' });
      }
      if (!professorRegente || !componenteCurricular) {
        return res.status(400).json({
          error: 'Informe o Nome do Professor Regente e o Componente Curricular antes de salvar o PEI.'
        });
      }

      const cleanText = (val: unknown, maxLen = 8000) => String(val ?? '').trim().slice(0, maxLen);
      const bimestre = normalizarBimestreAeeGlobal(body.bimestre);

      const slugCurto = (txt: string, maxLen: number) =>
        normalizarTextoComparacao(txt)
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, maxLen) || 'DOC';

      const incomingChave = String(body.chaveDocumento || '').trim();
      const chaveValidaExistente =
        incomingChave && /^PEI_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,85}$/.test(incomingChave) ? incomingChave : '';
      const chaveGerada = `PEI_${bimestre}_${raLimpo}_${slugCurto(professorRegente, 16)}_${slugCurto(
        componenteCurricular,
        16
      )}`.slice(0, 80);
      const chaveDocumento = chaveValidaExistente || chaveGerada;

      const db = await getDatabase();
      const col = db.collection('aee_pei');
      const existing = await col.findOne({ chaveDocumento });

      // Docentes regentes só podem alterar PEIs de própria autoria; equipe AEE/Gestão pode editar qualquer PEI
      const isEquipeAee = ROLES_MODULO_AEE.has(user.realRole);
      if (existing && !isEquipeAee) {
        const sameEmail =
          existing.createdByEmail &&
          user.email &&
          String(existing.createdByEmail).toLowerCase() === String(user.email).toLowerCase();
        const sameProfName =
          existing.professorRegente &&
          user.nome &&
          normalizarTextoComparacao(existing.professorRegente) === normalizarTextoComparacao(user.nome);
        if (!sameEmail && !sameProfName) {
          return res.status(403).json({
            error: 'Você só pode editar PEIs criados por você. Para criar o seu PEI deste componente, clique em "+ Novo PEI".'
          });
        }
      }

      const nowIso = new Date().toISOString();

      const peiPayload = {
        chaveDocumento,
        tipoDocumento: 'PEI',
        bimestre,
        raAluno: raLimpo,
        cabecalho: {
          unidadeRegional: cleanText(
            body.cabecalho?.unidadeRegional || 'UNIDADE REGIONAL DE ENSINO – SÃO BERNARDO DO CAMPO',
            180
          ),
          escola: cleanText(body.cabecalho?.escola || 'E. E. Prof. Clóvis de Lucca', 180),
          endereco: cleanText(
            body.cabecalho?.endereco ||
              'Rua dos Vianas, 1915 – Baeta Neves – São Bernardo do Campo – SP – CEP: 09760-510',
            260
          )
        },
        nomeEstudante,
        turma: cleanText(body.turma, 80),
        professorRegente,
        professorEspecializado: cleanText(body.professorEspecializado, 140),
        componenteCurricular,
        respostas: {
          q1ConteudosHabilidades: cleanText(body.respostas?.q1ConteudosHabilidades, 8000),
          q2EstrategiasRecursos: cleanText(body.respostas?.q2EstrategiasRecursos, 8000),
          q3InstrumentosAcompanhamento: cleanText(body.respostas?.q3InstrumentosAcompanhamento, 8000),
          q4AtividadesComplementares: cleanText(body.respostas?.q4AtividadesComplementares, 8000)
        },
        assinaturas: {
          diretor: cleanText(body.assinaturas?.diretor, 140),
          coordenadorGestaoPedagogica: cleanText(body.assinaturas?.coordenadorGestaoPedagogica, 140),
          professorEspecializado: cleanText(body.assinaturas?.professorEspecializado, 140),
          professorEnsinoColaborativo: cleanText(body.assinaturas?.professorEnsinoColaborativo, 140),
          professorRegente: cleanText(body.assinaturas?.professorRegente || professorRegente, 140),
          dataDocumento: cleanText(body.assinaturas?.dataDocumento, 40)
        },
        createdByEmail: existing?.createdByEmail || user.email || '',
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

      patchCollectionCacheItem('aee_pei', chaveDocumento, docFinal, true);
      emitRealtimeChange('aee_pei', chaveDocumento, 'set');
      const documentosAeeResumoCompleto = await sincronizarDocumentosAeeNoDossieAluno(db, raLimpo);
      const documentosAeeResumo =
        isEquipeAee || !documentosAeeResumoCompleto
          ? documentosAeeResumoCompleto
          : {
              pei: documentosAeeResumoCompleto.pei || {},
              totalRealizados: Object.values(documentosAeeResumoCompleto.pei || {}).reduce(
                (acc: number, item: any) => acc + (item?.salvo ? Number(item.quantidade || 1) : 0),
                0
              ),
              ultimaAtualizacao: documentosAeeResumoCompleto.ultimaAtualizacao
            };

      res.json({ sucesso: true, documento: docFinal, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao salvar PEI:', err);
      res.status(500).json({ error: 'Erro ao salvar o PEI.', details: err.message });
    }
  });

  // DELETE: Excluir PEI salvo (docentes só excluem o próprio PEI; equipe AEE pode gerenciar todos)
  app.delete('/api/aee/pei/:chave', async (req, res) => {
    try {
      const user = await requirePeiOrAeeUser(req, res);
      if (!user) return;

      const chave = String(req.params.chave || '').trim();
      if (!/^PEI_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,85}$/.test(chave)) {
        return res.status(400).json({ error: 'Chave do PEI inválida.' });
      }

      const db = await getDatabase();
      const existing = await db.collection('aee_pei').findOne({ chaveDocumento: chave });
      if (!existing) {
        return res.json({ sucesso: true, documentosAeeResumo: null });
      }

      const isEquipeAee = ROLES_MODULO_AEE.has(user.realRole);
      if (!isEquipeAee) {
        const sameEmail =
          existing.createdByEmail &&
          user.email &&
          String(existing.createdByEmail).toLowerCase() === String(user.email).toLowerCase();
        const sameProfName =
          existing.professorRegente &&
          user.nome &&
          normalizarTextoComparacao(existing.professorRegente) === normalizarTextoComparacao(user.nome);
        if (!sameEmail && !sameProfName) {
          return res.status(403).json({
            error: 'Acesso negado: você só pode excluir PEIs criados por você.'
          });
        }
      }

      await db.collection('aee_pei').deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem('aee_pei', chave);
      emitRealtimeChange('aee_pei', chave, 'delete');

      let documentosAeeResumo: any = null;
      if (existing?.raAluno) {
        const resumoCompleto = await sincronizarDocumentosAeeNoDossieAluno(db, String(existing.raAluno));
        documentosAeeResumo =
          isEquipeAee || !resumoCompleto
            ? resumoCompleto
            : {
                pei: resumoCompleto.pei || {},
                totalRealizados: Object.values(resumoCompleto.pei || {}).reduce(
                  (acc: number, item: any) => acc + (item?.salvo ? Number(item.quantidade || 1) : 0),
                  0
                ),
                ultimaAtualizacao: resumoCompleto.ultimaAtualizacao
              };
      }

      res.json({ sucesso: true, documentosAeeResumo });
    } catch (err: any) {
      console.error('[API AEE] Erro ao excluir PEI:', err);
      res.status(500).json({ error: 'Erro ao excluir PEI.', details: err.message });
    }
  });

  // ==========================================
  // CALENDÁRIO ESCOLAR DINÂMICO (BIMESTRES SEDUC-SP) & MÓDULO DOCUMENTOS (GUIA DE APRENDIZAGEM)
  // ==========================================
  const ROLES_GESTAO_CALENDARIO = new Set(['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG']);
  const ROLES_GESTAO_DOCUMENTOS = new Set(['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC']);

  async function carregarBimestresDoAnoDoBanco(anoParam?: number) {
    let anoAlvo = Number(anoParam);
    if (!Number.isFinite(anoAlvo) || anoAlvo < 2024 || anoAlvo > 2100) {
      try {
        const db = await getDatabase();
        anoAlvo = (await obterAnoLetivoConfigServer(db)).anoLetivo;
      } catch {
        anoAlvo = new Date().getFullYear();
      }
    }
    try {
      const cfg = await getDoc<any>('config_escola', `calendario_bimestres_${anoAlvo}`);
      if (cfg && Array.isArray(cfg.bimestres) && cfg.bimestres.length > 0) {
        return normalizarBimestresDoAno(cfg.bimestres, anoAlvo);
      }
    } catch {
      // fallback oficial
    }
    return obterBimestresPadraoPorAno(anoAlvo);
  }

  // GET: Bimestres oficiais do ano vigente ou solicitado (?ano=2027)
  app.get('/api/calendario/bimestres', async (req, res) => {
    try {
      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoQuery = Number(req.query?.ano || req.query?.anoLetivo);
      const anoAlvo =
        Number.isFinite(anoQuery) && anoQuery >= 2024 && anoQuery <= 2100 ? anoQuery : cfgAno.anoLetivo;
      const bimestres = await carregarBimestresDoAnoDoBanco(anoAlvo);
      res.json({
        anoLetivo: anoAlvo,
        bimestres,
        marcosOficiais: obterMarcosCalendarioPorAno(anoAlvo)
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Erro ao carregar bimestres do calendário.', details: err.message });
    }
  });

  // POST: Atualizar datas dos 4 bimestres do ano vigente ou informado no Calendário Escolar (apenas Gestão)
  app.post('/api/calendario/bimestres', async (req, res) => {
    try {
      const user = await requireGestaoCalendarioOuResponder(req, res);
      if (!user) return;

      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoReq = Number(req.body?.anoLetivo);
      const anoAlvo =
        Number.isFinite(anoReq) && anoReq >= 2024 && anoReq <= 2100 ? anoReq : cfgAno.anoLetivo;

      const bimestresNorm = normalizarBimestresDoAno(req.body?.bimestres, anoAlvo);
      const docKey = `calendario_bimestres_${anoAlvo}`;
      await setDoc(
        'config_escola',
        docKey,
        {
          anoLetivo: anoAlvo,
          bimestres: bimestresNorm,
          atualizadoPor: user.nome || user.email || user.realRole,
          atualizadoEm: new Date().toISOString()
        },
        { merge: true }
      );
      emitRealtimeChange('config_escola', docKey, 'update');

      res.json({ sucesso: true, anoLetivo: anoAlvo, bimestres: bimestresNorm });
    } catch (err: any) {
      console.error('[API Calendário] Erro ao salvar bimestres:', err);
      res.status(500).json({ error: 'Erro ao salvar bimestres do calendário.', details: err.message });
    }
  });

  async function requireGestaoCalendarioOuResponder(req: any, res: any) {
    const user = await resolveRealAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autenticação obrigatória.' });
      return null;
    }
    if (!ROLES_GESTAO_CALENDARIO.has(user.realRole)) {
      res.status(403).json({ error: 'Apenas Direção, Vice-Direção e CGPG podem alterar os bimestres.' });
      return null;
    }
    return user;
  }

  // POST: Lançar marcos oficiais dos 4 bimestres e feriados/recessos SEDUC-SP do ano vigente na coleção eventos (idempotente)
  const sincronizarMarcosCalendarioHandler = async (req: any, res: any) => {
    try {
      const user = await requireGestaoCalendarioOuResponder(req, res);
      if (!user) return;

      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoReq = Number(req.body?.anoLetivo || req.query?.ano);
      const anoAlvo =
        Number.isFinite(anoReq) && anoReq >= 2024 && anoReq <= 2100 ? anoReq : cfgAno.anoLetivo;
      const marcosAlvo = obterMarcosCalendarioPorAno(anoAlvo);

      const existentes = await getDocs<any>('eventos');
      const chavesExistentes = new Set<string>();
      for (const ev of existentes) {
        const dt = String(ev?.dataInicio || ev?.data || '').slice(0, 10);
        const tit = normalizarTextoComparacao(String(ev?.titulo || ''));
        if (dt && tit) {
          chavesExistentes.add(`${dt}|${tit.slice(0, 18)}`);
        }
      }

      let adicionados = 0;
      const agoraIso = new Date().toISOString();
      for (const marco of marcosAlvo) {
        const chave = `${marco.dataInicio}|${normalizarTextoComparacao(marco.titulo).slice(0, 18)}`;
        const jaExisteNaData = existentes.some((ev: any) => {
          const dt = String(ev?.dataInicio || ev?.data || '').slice(0, 10);
          if (dt !== marco.dataInicio) return false;
          const titEx = normalizarTextoComparacao(String(ev?.titulo || ''));
          const titM = normalizarTextoComparacao(marco.titulo);
          return (
            titEx === titM ||
            titEx.includes(titM.slice(0, 14)) ||
            titM.includes(titEx.slice(0, 14))
          );
        });
        if (chavesExistentes.has(chave) || jaExisteNaData) continue;

        await addDoc('eventos', {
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
        invalidateCollectionCache('eventos');
        emitRealtimeChange('eventos', `calendario_${anoAlvo}_sync`, 'update');
      }

      res.json({ sucesso: true, anoLetivo: anoAlvo, adicionados });
    } catch (err: any) {
      console.error('[API Calendário] Erro ao sincronizar marcos:', err);
      res.status(500).json({ error: 'Erro ao sincronizar calendário escolar.', details: err.message });
    }
  };
  app.post('/api/calendario/sincronizar-2026', sincronizarMarcosCalendarioHandler);
  app.post('/api/calendario/sincronizar-ano', sincronizarMarcosCalendarioHandler);

  // GET: Contexto completo do Módulo Documentos (Guia de Aprendizagem: professor logado + horários + calendário vigente + guias salvos)
  app.get('/api/documentos/contexto', async (req, res) => {
    try {
      const user = await resolveRealAuthenticatedUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Autenticação obrigatória para acessar o Módulo Documentos.' });
      }

      const db = await getDatabase();
      const cfgAno = await obterAnoLetivoConfigServer(db);
      const anoAtual = cfgAno.anoLetivo;
      const prefixoAno = `${anoAtual}-`;

      const [usuariosDocs, horariosDocs, eventosDocs, bimestres, guiasDocs] = await Promise.all([
        getDocs<any>('usuarios'),
        getDocs<any>('clovis_horarios_cache'),
        getDocs<any>('eventos'),
        carregarBimestresDoAnoDoBanco(anoAtual),
        getDocs<any>('guias_aprendizagem')
      ]);

      const podeVerTodosProfessores =
        ROLES_GESTAO_DOCUMENTOS.has(user.realRole) || user.realRole === 'SUPERVISOR_ENSINO';

      const isDisciplinaNaoRegenciaDoc = (disc: string, turma: string): boolean => {
        const d = normalizarTextoComparacao(disc);
        const t = normalizarTextoComparacao(turma);
        if (!d || d === '-' || !t || t === '-') return true;
        if (/\b(FORMACAO|ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|ATENDIMENTO)\b/.test(t)) {
          return true;
        }
        return /\b(ALMOCO|JANTAR|INTERVALO|ATPC|ATPCG|ATPCA|ALINHAMENTO|REUNIAO|FORMACAO|ATENDIMENTO|TUTORIA|ESTUDO)\b/.test(d);
      };

      interface UsuarioLimpoDoc {
        nome: string;
        email: string;
        cargo: string;
        roleNorm: string;
        professorVinculado: string;
        nomeNorm: string;
        vincNorm: string;
        emailLower: string;
      }

      const usuariosAtivos: UsuarioLimpoDoc[] = [];
      const seenByName = new Map<string, UsuarioLimpoDoc>();

      for (const u of usuariosDocs) {
        if (u?.ativo === false || String(u?.status || '').trim().toUpperCase() === 'INATIVO') continue;
        const nome = String(u?.nome || '').trim();
        if (!nome || nome.length < 2) continue;
        const roleNorm = normalizarRoleBackend(u?.cargo || u?.nivel || u?.nivelAcesso || u?.role);
        const nomeNorm = normalizarTextoComparacao(nome);
        const email = String(u?.email || '').trim().toLowerCase();
        const profVinc = String(u?.professorVinculado || '').trim();

        const item: UsuarioLimpoDoc = {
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

      const resolverUsuarioDoSlot = (profRaw: string): UsuarioLimpoDoc | null => {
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
        const hFirst = hNorm.split(' ')[0];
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

      // Agrega grade real por professor -> (turmaChave + disciplina) -> aulasPorDia
      type SlotAgg = {
        turma: string;
        turmaExibicao: string;
        turmaChave: string;
        ensino: 'Ensino Fundamental' | 'Ensino Médio';
        disciplina: string;
        aulasPorDia: { segunda: number; terca: number; quarta: number; quinta: number; sexta: number };
        totalAulasSemana: number;
      };

      const profGradeMap = new Map<
        string,
        {
          nome: string;
          email: string;
          cargo: string;
          roleNorm: string;
          apelidoHorario: string;
          turmasMap: Map<string, SlotAgg>;
        }
      >();

      // Inclui todos os usuários docentes ativos primeiro (mesmo se ainda não tiverem aulas na grade)
      for (const u of usuariosAtivos) {
        if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'PAAC', 'CGPG', 'VICE_DIRETOR', 'DIRETOR'].includes(u.roleNorm)) {
          profGradeMap.set(u.nomeNorm, {
            nome: u.nome,
            email: u.email,
            cargo: u.cargo,
            roleNorm: u.roleNorm,
            apelidoHorario: u.professorVinculado || '',
            turmasMap: new Map()
          });
        }
      }

      for (const h of horariosDocs) {
        const profRaw = String(h?.professor || '').trim();
        const turmaRaw = String(h?.turma || '').trim();
        const discRaw = String(h?.disciplina || '').trim();
        const diaKey = normalizarDiaSemanaParaChave(h?.dia);
        if (!profRaw || profRaw === '-' || !diaKey) continue;
        if (isDisciplinaNaoRegenciaDoc(discRaw, turmaRaw)) continue;

        const match = resolverUsuarioDoSlot(profRaw);
        const nomeFinal = match ? match.nome : profRaw;
        const nomeKey = normalizarTextoComparacao(nomeFinal);
        if (!nomeKey) continue;

        if (!profGradeMap.has(nomeKey)) {
          profGradeMap.set(nomeKey, {
            nome: nomeFinal,
            email: match?.email || '',
            cargo: match?.cargo || 'PROFESSOR',
            roleNorm: match?.roleNorm || 'PROFESSOR',
            apelidoHorario: profRaw,
            turmasMap: new Map()
          });
        } else if (!profGradeMap.get(nomeKey)!.apelidoHorario) {
          profGradeMap.get(nomeKey)!.apelidoHorario = profRaw;
        }

        const serieInfo = formatarSerieExibicao(turmaRaw);
        if (!serieInfo.chave) continue;

        const discClean = discRaw.trim();
        const comboKey = `${serieInfo.chave}|${normalizarTextoComparacao(discClean)}`;
        const entry = profGradeMap.get(nomeKey)!;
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
        const agg = entry.turmasMap.get(comboKey)!;
        agg.aulasPorDia[diaKey] = (agg.aulasPorDia[diaKey] || 0) + 1;
        agg.totalAulasSemana += 1;
      }

      const professoresGrade = Array.from(profGradeMap.values())
        .map((p) => ({
          nome: p.nome,
          email: p.email,
          cargo: p.cargo,
          roleNorm: p.roleNorm,
          apelidoHorario: p.apelidoHorario,
          turmasDisciplinas: Array.from(p.turmasMap.values()).sort((a, b) =>
            `${a.turmaExibicao} ${a.disciplina}`.localeCompare(`${b.turmaExibicao} ${b.disciplina}`, 'pt-BR')
          )
        }))
        .filter((p) => p.turmasDisciplinas.length > 0 || ['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'PAAC'].includes(p.roleNorm))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      // Permite que a Direção real simule qualquer funcionário no Módulo Documentos / Guia de Aprendizagem
      const simEmailParam =
        user.realRole === 'DIRETOR' && typeof req.query?.simularEmail === 'string'
          ? req.query.simularEmail.trim().toLowerCase()
          : '';
      const simNomeParam =
        user.realRole === 'DIRETOR' && typeof req.query?.simularNome === 'string'
          ? req.query.simularNome.trim()
          : '';
      const simCargoParam =
        user.realRole === 'DIRETOR' && typeof req.query?.simularCargo === 'string'
          ? normalizarRoleBackend(req.query.simularCargo)
          : '';
      const isSimulatingAsDiretor =
        user.realRole === 'DIRETOR' && Boolean(simEmailParam || simNomeParam || simCargoParam);

      const effectiveEmailLower = isSimulatingAsDiretor
        ? simEmailParam
        : String(user.email || '').trim().toLowerCase();
      const effectiveNomeRaw = isSimulatingAsDiretor
        ? simNomeParam || simEmailParam
        : String(user.nome || '');
      const effectiveNomeNorm = normalizarTextoComparacao(effectiveNomeRaw);
      const effectiveRole = isSimulatingAsDiretor ? simCargoParam || 'PROFESSOR' : user.realRole;
      const effectivePodeVerTodos = ROLES_GESTAO_DOCUMENTOS.has(effectiveRole);

      const matchedCurrentProf =
        professoresGrade.find((p) => p.email && effectiveEmailLower && p.email === effectiveEmailLower) ||
        professoresGrade.find((p) => effectiveNomeNorm && normalizarTextoComparacao(p.nome) === effectiveNomeNorm) ||
        professoresGrade.find(
          (p) =>
            effectiveNomeNorm &&
            (normalizarTextoComparacao(p.nome).startsWith(`${effectiveNomeNorm.split(' ')[0]} `) ||
              (p.apelidoHorario && normalizarTextoComparacao(p.apelidoHorario) === effectiveNomeNorm))
        ) ||
        null;

      const validadores = usuariosAtivos
        .filter((u) => ['CGPG', 'VICE_DIRETOR', 'DIRETOR'].includes(u.roleNorm))
        .map((u) => ({ nome: u.nome, cargo: u.cargo, roleNorm: u.roleNorm }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const eventosCalendario = eventosDocs
        .map((ev: any) => {
          const dataInicio = String(ev?.dataInicio || ev?.data || ev?.dataLimite || '').slice(0, 10);
          const dataFim = String(ev?.dataFim || dataInicio).slice(0, 10);
          return {
            id: String(ev?.id || ''),
            titulo: String(ev?.titulo || '').trim(),
            categoria: String(ev?.categoria || '').trim(),
            descricao: String(ev?.descricao || '').trim(),
            dataInicio,
            dataFim,
            diaDuplicado: String(ev?.diaDuplicado || '').trim(),
            turmasProvao: Array.isArray(ev?.turmasProvao) ? ev.turmasProvao : []
          };
        })
        .filter((ev) => Boolean(ev.dataInicio) && (ev.dataInicio.startsWith(prefixoAno) || ev.dataFim.startsWith(prefixoAno)))
        .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));

      const guiasLimpos = guiasDocs
        .map((g: any) => {
          const { id: _ignoreId, _id: _ignoreMongoId, ...rest } = g || {};
          return rest;
        })
        .filter((g: any) => {
          if (!g || !g.chaveDocumento) return false;
          if (g.encerradoNaVirada === true || g.arquivadoVirada === true) return false;
          const anoGuia = Number(g.anoLetivo || g.ano || 0);
          if (anoGuia >= 2020 && anoGuia !== anoAtual) return false;
          if (effectivePodeVerTodos) return true;
          const sameEmail =
            Boolean(g.professorEmail || g.createdByEmail) &&
            effectiveEmailLower &&
            (String(g.professorEmail || '').toLowerCase() === effectiveEmailLower ||
              String(g.createdByEmail || '').toLowerCase() === effectiveEmailLower);
          const sameName =
            Boolean(g.professorNome) &&
            ((effectiveNomeNorm && normalizarTextoComparacao(g.professorNome) === effectiveNomeNorm) ||
              (matchedCurrentProf &&
                normalizarTextoComparacao(g.professorNome) === normalizarTextoComparacao(matchedCurrentProf.nome)));
          return Boolean(sameEmail || sameName);
        })
        .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

      res.json({
        anoLetivo: anoAtual,
        usuarioAtual: {
          nome: matchedCurrentProf?.nome || effectiveNomeRaw || '',
          email: effectiveEmailLower,
          roleNorm: effectiveRole,
          professorGradeNome: matchedCurrentProf?.nome || effectiveNomeRaw || ''
        },
        podeVerTodosProfessores: effectivePodeVerTodos,
        bimestres,
        eventosCalendario,
        professoresGrade,
        validadores,
        guiasSalvos: guiasLimpos
      });
    } catch (err: any) {
      console.error('[API Documentos] Erro ao carregar contexto:', err);
      res.status(500).json({ error: 'Erro ao carregar contexto do Módulo Documentos.', details: err.message });
    }
  });

  // POST: Salvar / atualizar Guia de Aprendizagem (NUNCA inclui id/_id no payload do MongoDB)
  app.post('/api/documentos/guia-aprendizagem', async (req, res) => {
    try {
      const user = await resolveRealAuthenticatedUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Autenticação obrigatória.' });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { id: _dropId, _id: _dropMongoId, ...cleanInput } = body;

      const db = await getDatabase();
      const cfgAnoGuia = await obterAnoLetivoConfigServer(db);
      const anoLetivo = Number(cleanInput.anoLetivo || cfgAnoGuia.anoLetivo) || cfgAnoGuia.anoLetivo;
      const bimRaw = String(cleanInput.bimestre || '1B').trim().toUpperCase();
      const bimestre = (['1B', '2B', '3B', '4B'].includes(bimRaw) ? bimRaw : '1B') as '1B' | '2B' | '3B' | '4B';
      const professorNome = String(cleanInput.professorNome || user.nome || '').trim();
      const componenteCurricular = String(cleanInput.componenteCurricular || '').trim();
      const series = String(cleanInput.series || '').trim();

      if (!professorNome || !componenteCurricular || !series) {
        return res.status(400).json({
          error: 'Informe Professor, Componente Curricular e Séries/Turma para salvar o Guia de Aprendizagem.'
        });
      }

      const slug = (txt: string, maxLen: number) =>
        normalizarTextoComparacao(txt)
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, maxLen) || 'ITEM';

      let chaveDocumento = String(cleanInput.chaveDocumento || '').trim();
      if (!chaveDocumento || !/^GUIA_\d{4}_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,110}$/.test(chaveDocumento)) {
        chaveDocumento = `GUIA_${anoLetivo}_${bimestre}_${slug(professorNome, 24)}_${slug(componenteCurricular, 20)}_${slug(series, 20)}`;
      }

      const existing = await db.collection('guias_aprendizagem').findOne({ chaveDocumento });
      const isGestao = ROLES_GESTAO_DOCUMENTOS.has(user.realRole);

      if (existing && !isGestao) {
        const userEmailLower = String(user.email || '').toLowerCase();
        const sameEmail =
          Boolean(userEmailLower) &&
          (String(existing.createdByEmail || '').toLowerCase() === userEmailLower ||
            String(existing.professorEmail || '').toLowerCase() === userEmailLower);
        const sameName =
          Boolean(user.nome && existing.professorNome) &&
          normalizarTextoComparacao(String(existing.professorNome || '')) === normalizarTextoComparacao(String(user.nome || ''));
        if (!sameEmail && !sameName) {
          return res.status(403).json({ error: 'Você só pode editar Guias de Aprendizagem criados por você.' });
        }
      }

      const aulasLimpo = Array.isArray(cleanInput.aulas)
        ? cleanInput.aulas.slice(0, 120).map((r: any, idx: number) => ({
            id: String(r?.id || `linha_${idx + 1}`),
            tipo: r?.tipo === 'evento' ? 'evento' : 'aula',
            aulaLabel: String(r?.aulaLabel || '').trim(),
            tituloTema: String(r?.tituloTema || '').trim(),
            dataIso: String(r?.dataIso || '').trim().slice(0, 10),
            dataBr: String(r?.dataBr || '').trim().slice(0, 20),
            diaSemanaLabel: String(r?.diaSemanaLabel || '').trim(),
            qtdAulas: Number(r?.qtdAulas || 0) || 0,
            objetosConhecimento: String(r?.objetosConhecimento || ''),
            objetivosHabilidades: String(r?.objetivosHabilidades || ''),
            estrategiaDidatica: String(r?.estrategiaDidatica || ''),
            recursosAmbiente: String(r?.recursosAmbiente || ''),
            eventoCalendarioOrigem: String(r?.eventoCalendarioOrigem || '')
          }))
        : [];

      const agoraIso = new Date().toISOString();
      const payloadSalvar = {
        chaveDocumento,
        anoLetivo,
        bimestre,
        professorNome,
        professorEmail: String(cleanInput.professorEmail || existing?.professorEmail || user.email || '').trim().toLowerCase(),
        componenteCurricular,
        ensino: String(cleanInput.ensino || 'Ensino Médio').trim(),
        series,
        turmasChaves: Array.isArray(cleanInput.turmasChaves)
          ? cleanInput.turmasChaves.map((t: any) => String(t || '').trim()).filter(Boolean)
          : [],
        cabecalhoEscola: String(cleanInput.cabecalhoEscola || 'ESCOLA ESTADUAL PROFESSOR CLOVIS DE LUCCA').trim(),
        cabecalhoEndereco: String(
          cleanInput.cabecalhoEndereco ||
            'Rua dos Vianas, Nº1915 – Baeta Neves – CEP. 09760-510 – São Bernardo do Campo – SP'
        ).trim(),
        tituloGuia: String(cleanInput.tituloGuia || `GUIA DE APRENDIZAGEM ${anoLetivo}`).trim(),
        subtituloEscola: String(cleanInput.subtituloEscola || 'PEI PROFº CLOVIS DE LUCCA').trim(),
        temaTransversalIntro: String(cleanInput.temaTransversalIntro || '').trim(),
        temasTransversaisSelecionados: Array.isArray(cleanInput.temasTransversaisSelecionados)
          ? cleanInput.temasTransversaisSelecionados.map((x: any) => String(x || '').trim()).filter(Boolean)
          : [],
        temaTransversalTexto: String(cleanInput.temaTransversalTexto || ''),
        atividadesAdaptadas: String(cleanInput.atividadesAdaptadas || ''),
        aulas: aulasLimpo,
        valoresTrabalhados: String(cleanInput.valoresTrabalhados || ''),
        premissas: String(cleanInput.premissas || ''),
        criteriosAvaliacao: String(cleanInput.criteriosAvaliacao || ''),
        referenciasProfessor: String(cleanInput.referenciasProfessor || ''),
        referenciasEstudante: String(cleanInput.referenciasEstudante || ''),
        validadoPor: String(cleanInput.validadoPor || '').trim(),
        dataValidacao: String(cleanInput.dataValidacao || '').trim().slice(0, 10),
        createdByEmail: String(existing?.createdByEmail || user.email || '').trim().toLowerCase(),
        updatedByNome: user.nome || user.email || user.realRole,
        updatedAt: agoraIso
      };

      await db.collection('guias_aprendizagem').updateOne(
        { chaveDocumento },
        {
          $set: payloadSalvar,
          $setOnInsert: { createdAt: agoraIso }
        },
        { upsert: true }
      );
      invalidateCollectionCache('guias_aprendizagem');
      emitRealtimeChange('guias_aprendizagem', chaveDocumento, 'update');

      res.json({ sucesso: true, documento: payloadSalvar, guia: payloadSalvar });
    } catch (err: any) {
      console.error('[API Documentos] Erro ao salvar Guia de Aprendizagem:', err);
      res.status(500).json({ error: 'Erro ao salvar Guia de Aprendizagem.', details: err.message });
    }
  });

  // DELETE: Excluir Guia de Aprendizagem
  app.delete('/api/documentos/guia-aprendizagem/:chave', async (req, res) => {
    try {
      const user = await resolveRealAuthenticatedUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Autenticação obrigatória.' });
      }
      const chave = String(req.params.chave || '').trim();
      if (!/^GUIA_\d{4}_(1B|2B|3B|4B)_[A-Za-z0-9_-]{3,110}$/.test(chave)) {
        return res.status(400).json({ error: 'Chave do Guia de Aprendizagem inválida.' });
      }

      const db = await getDatabase();
      const existing = await db.collection('guias_aprendizagem').findOne({ chaveDocumento: chave });
      if (!existing) {
        return res.json({ sucesso: true });
      }

      const isGestao = ROLES_GESTAO_DOCUMENTOS.has(user.realRole);
      if (!isGestao) {
        const userEmailLower = String(user.email || '').toLowerCase();
        const sameEmail =
          Boolean(userEmailLower) &&
          (String(existing.createdByEmail || '').toLowerCase() === userEmailLower ||
            String(existing.professorEmail || '').toLowerCase() === userEmailLower);
        const sameName =
          Boolean(user.nome && existing.professorNome) &&
          normalizarTextoComparacao(String(existing.professorNome || '')) === normalizarTextoComparacao(String(user.nome || ''));
        if (!sameEmail && !sameName) {
          return res.status(403).json({ error: 'Você só pode excluir Guias de Aprendizagem criados por você.' });
        }
      }

      await db.collection('guias_aprendizagem').deleteOne({ chaveDocumento: chave });
      removeCollectionCacheItem('guias_aprendizagem', chave);
      emitRealtimeChange('guias_aprendizagem', chave, 'delete');

      res.json({ sucesso: true });
    } catch (err: any) {
      console.error('[API Documentos] Erro ao excluir Guia de Aprendizagem:', err);
      res.status(500).json({ error: 'Erro ao excluir Guia de Aprendizagem.', details: err.message });
    }
  });

  // ==========================================
  // MÓDULO ESCONDIDO (EXCLUSIVO DIREÇÃO): GERADOR DE HORÁRIOS
  // ==========================================
  const ROLES_DIRECAO_ESTRITA = new Set(['DIRETOR', 'VICE_DIRETOR']);

  async function requireDirecaoEstritaUser(req: express.Request, res: express.Response) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: 'Autenticação obrigatória para acessar o Gerador de Horários da Direção.' });
      return null;
    }
    if (!ROLES_DIRECAO_ESTRITA.has(realUser.realRole)) {
      res.status(403).json({
        error: `Acesso restrito: este módulo é exclusivo da Direção e Vice-Direção (perfil atual: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }

  app.get('/api/direcao/horario-gerador/load', async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;
      const draft = await getDoc('config_escola', 'direcao_gerador_horario_draft');
      if (!draft) {
        return res.json({ ok: true, draft: null });
      }
      const { id: _ignId, _id: _ignUnder, ...cleanDraft } = draft as Record<string, any>;
      res.json({ ok: true, draft: cleanDraft });
    } catch (err: any) {
      console.error('[API Direção Gerador Horário] Erro ao carregar rascunho:', err);
      res.status(500).json({ error: 'Erro ao carregar rascunho do gerador de horários.' });
    }
  });

  app.get('/api/direcao/horario-gerador/planilha-proposta', async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;

      const baseDir = path.resolve(process.cwd(), 'private_data');
      const targetFile = path.resolve(baseDir, 'ATRIBUI__O_proposta_c2bff73b.csv');
      if (!targetFile.startsWith(baseDir + path.sep) || !fs.existsSync(targetFile)) {
        return res.status(404).json({ error: 'Arquivo da planilha proposta não encontrado no servidor.' });
      }

      const csvText = fs.readFileSync(targetFile, 'utf8');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(csvText);
    } catch (err: any) {
      console.error('[API Direção Gerador Horário] Erro ao ler planilha proposta:', err);
      res.status(500).json({ error: 'Erro ao carregar planilha proposta.' });
    }
  });

  app.post('/api/direcao/horario-gerador/save', async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ error: 'Corpo da requisição inválido.' });
      }

      const safeSourceName = typeof body.sourceName === 'string' ? body.sourceName.slice(0, 200) : '';
      const turmas = Array.isArray(body.turmas) ? body.turmas : [];
      const teachers = Array.isArray(body.teachers) ? body.teachers : [];
      const allocations = Array.isArray(body.allocations) ? body.allocations : [];
      const parseWarnings = Array.isArray(body.parseWarnings) ? body.parseWarnings.map((w: any) => String(w)) : [];
      const atpcaDays = body.atpcaDays && typeof body.atpcaDays === 'object' && !Array.isArray(body.atpcaDays) ? body.atpcaDays : {};
      const teacherNameMap = body.teacherNameMap && typeof body.teacherNameMap === 'object' && !Array.isArray(body.teacherNameMap) ? body.teacherNameMap : {};
      const salasAmbientes = sanitizeSalasAmbientesInput(body.salasAmbientes);
      const regrasSalas = sanitizeRegrasSalasInput(body.regrasSalas);
      const timetable = body.timetable && typeof body.timetable === 'object' && !Array.isArray(body.timetable) ? body.timetable : null;

      await setDoc('config_escola', 'direcao_gerador_horario_draft', {
        sourceName: safeSourceName,
        turmas,
        teachers,
        allocations,
        parseWarnings,
        atpcaDays,
        teacherNameMap,
        ...(salasAmbientes ? { salasAmbientes } : {}),
        ...(regrasSalas ? { regrasSalas } : {}),
        preferDoubles: Boolean(body.preferDoubles),
        avoidPureLpMatThuFri: Boolean(body.avoidPureLpMatThuFri),
        clusterTecnicoDays: Boolean(body.clusterTecnicoDays),
        useSalasAmbientes: body.useSalasAmbientes !== false,
        tecnicoRoomMode:
          body.tecnicoRoomMode === 'UMA_SALA' || body.tecnicoRoomMode === 'DUAS_SALAS'
            ? body.tecnicoRoomMode
            : body.forceSameTecnicoRoom
            ? 'UMA_SALA'
            : 'LIVRE',
        forceSameTecnicoRoom:
          body.tecnicoRoomMode === 'UMA_SALA' ||
          body.tecnicoRoomMode === 'DUAS_SALAS' ||
          Boolean(body.forceSameTecnicoRoom),
        tecnicoRoomId:
          typeof body.tecnicoRoomId === 'string' && body.tecnicoRoomId.trim()
            ? body.tecnicoRoomId.trim().toUpperCase().slice(0, 40)
            : '16 HUM',
        tecnicoRoomId2:
          typeof body.tecnicoRoomId2 === 'string' && body.tecnicoRoomId2.trim()
            ? body.tecnicoRoomId2.trim().toUpperCase().slice(0, 40)
            : '14 ACESSA',
        timetable,
        updatedAt: new Date().toISOString(),
        updatedBy: user.email || user.nome || 'DIRETOR',
      });

      res.json({ ok: true });
    } catch (err: any) {
      console.error('[API Direção Gerador Horário] Erro ao salvar rascunho:', err);
      res.status(500).json({ error: 'Erro ao salvar rascunho do gerador de horários.' });
    }
  });

  function sanitizeSalasAmbientesInput(raw: any) {
    if (!Array.isArray(raw)) return undefined;
    const validTipos = new Set(['TEMATICA', 'INFORMATICA', 'QUADRA', 'LABORATORIO', 'MULTIPLA']);
    const validAreas = new Set(['LGG', 'MAT', 'CN', 'CH', 'TEC', 'OUTRAS']);
    const out: Array<{
      id: string;
      nome: string;
      tipo: 'TEMATICA' | 'INFORMATICA' | 'QUADRA' | 'LABORATORIO' | 'MULTIPLA';
      areasPreferenciais: Array<'LGG' | 'MAT' | 'CN' | 'CH' | 'TEC' | 'OUTRAS'>;
      disciplinasPreferenciais: string[];
      exclusiva: boolean;
      ativa: boolean;
      capacidadeSimultanea: number;
    }> = [];
    const seen = new Set<string>();
    for (const item of raw.slice(0, 60)) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim().toUpperCase().slice(0, 40);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const nome = String(item.nome || id).trim().slice(0, 100) || id;
      const rawTipo = String(item.tipo || 'TEMATICA').toUpperCase();
      const tipo = (validTipos.has(rawTipo) ? rawTipo : 'TEMATICA') as
        | 'TEMATICA'
        | 'INFORMATICA'
        | 'QUADRA'
        | 'LABORATORIO'
        | 'MULTIPLA';
      const areasPreferenciais = Array.isArray(item.areasPreferenciais)
        ? Array.from(
            new Set(
              item.areasPreferenciais
                .map((a: any) => String(a || '').toUpperCase().trim())
                .filter((a: string) => validAreas.has(a))
            )
          ) as Array<'LGG' | 'MAT' | 'CN' | 'CH' | 'TEC' | 'OUTRAS'>
        : [];
      const disciplinasPreferenciais: string[] = Array.isArray(item.disciplinasPreferenciais)
        ? Array.from(
            new Set<string>(
              item.disciplinasPreferenciais
                .map((d: any): string => String(d || '').toUpperCase().trim().slice(0, 60))
                .filter(Boolean)
            )
          ).slice(0, 40)
        : [];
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
        capacidadeSimultanea,
      });
    }
    return out;
  }

  function sanitizeRegrasSalasInput(raw: any) {
    if (!Array.isArray(raw)) return undefined;
    const out: Array<{
      id: string;
      nome: string;
      disciplinas: string[];
      exactMatch: boolean;
      salaIds: string[];
      modo: 'TODAS' | 'POR_SEMANA';
      minAulasSemana: number;
      maxAulasSemana: number;
      ativa: boolean;
    }> = [];
    const seen = new Set<string>();
    for (const item of raw.slice(0, 40)) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim().slice(0, 60);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const nome = String(item.nome || id).trim().slice(0, 140) || id;
      const disciplinas: string[] = Array.isArray(item.disciplinas)
        ? Array.from(
            new Set<string>(
              item.disciplinas
                .map((d: any): string => String(d || '').toUpperCase().trim().slice(0, 60))
                .filter(Boolean)
            )
          ).slice(0, 20)
        : [];
      const salaIds: string[] = Array.isArray(item.salaIds)
        ? Array.from(
            new Set<string>(
              item.salaIds
                .map((s: any): string => String(s || '').toUpperCase().trim().slice(0, 40))
                .filter(Boolean)
            )
          ).slice(0, 20)
        : [];
      if (disciplinas.length === 0 || salaIds.length === 0) continue;
      const modo = item.modo === 'POR_SEMANA' ? 'POR_SEMANA' : 'TODAS';
      const minNum = Number(item.minAulasSemana ?? 1);
      const minAulasSemana = Number.isFinite(minNum) ? Math.max(1, Math.min(10, Math.round(minNum))) : 1;
      const maxNum = Number(item.maxAulasSemana ?? Math.max(minAulasSemana, 2));
      const maxAulasSemana = Number.isFinite(maxNum)
        ? Math.max(minAulasSemana, Math.min(15, Math.round(maxNum)))
        : Math.max(minAulasSemana, 2);
      out.push({
        id,
        nome,
        disciplinas,
        exactMatch: item.exactMatch !== false,
        salaIds,
        modo,
        minAulasSemana,
        maxAulasSemana,
        ativa: item.ativa !== false,
      });
    }
    return out;
  }

  function sanitizeTeacherNameMapInput(raw: any): Record<string, string> {
    const out: Record<string, string> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
      const key = String(k || '').trim().slice(0, 120);
      const val = String(v || '').trim().slice(0, 120);
      if (key && val) out[key] = val;
    }
    return out;
  }

  async function carregarContextoLiveHorariosPei() {
    const db = await getDatabase();
    const horariosColName = resolveCollectionName('horarios');
    const [
      existingUsers,
      cadProfsDoc,
      cadBaseDoc,
      gradeCustomDoc,
      indisponibDoc,
      backupDoc,
      existingCacheSlots,
    ] = await Promise.all([
      getDocs<Record<string, any>>('usuarios'),
      getDoc<Record<string, any>>('config_escola', 'cadastro_professores'),
      getDoc<Record<string, any>>('config_escola', 'cadastros_base'),
      getDoc<Record<string, any>>('config_escola', 'grade_horarios_custom'),
      getDoc<Record<string, any>>('config_escola', 'indisponibilidade_professores'),
      getDoc<Record<string, any>>('config_escola', 'backup_antes_integracao_horario'),
      getDocs<Record<string, any>>(horariosColName),
    ]);
    const existingGradeSlots =
      existingCacheSlots.length > 0
        ? existingCacheSlots
        : Array.isArray(gradeCustomDoc?.grade)
        ? gradeCustomDoc!.grade
        : [];
    const existingCadProfs = Array.isArray(cadProfsDoc?.professores) ? cadProfsDoc!.professores : [];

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
      existingCadProfs,
    };
  }

  app.post('/api/direcao/horario-gerador/integrar-preview', async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ error: 'Dados inválidos para simulação.' });
      }
      const timetable = body.timetable;
      const teachers = Array.isArray(body.teachers) ? body.teachers : [];
      const turmas = Array.isArray(body.turmas) ? body.turmas : [];
      if (!timetable || !Array.isArray(timetable.slots) || timetable.slots.length === 0 || teachers.length === 0) {
        return res.status(400).json({ error: 'Gere uma grade completa antes de simular a integração.' });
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
        existingGradeCount: Array.isArray(ctx.gradeCustomDoc?.grade) ? ctx.gradeCustomDoc!.grade.length : 0,
        existingCacheCount: ctx.existingCacheSlots.length,
        editor: {
          nome: user.nome || 'DIREÇÃO ESCOLAR',
          email: user.email || '',
          cargo: user.realRole,
        },
      });

      const existingUsersCatalog = ctx.existingUsers
        .map((u) => ({
          id: String(u.id || ''),
          nome: String(u.nome || ''),
          email: String(u.email || ''),
          cargo: String(u.nivel || u.cargo || 'PROFESSOR'),
          professorVinculado: String(u.professorVinculado || ''),
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const existingCadProfsCatalog = ctx.existingCadProfs
        .map((p: any) => ({
          nome: String(p?.nome || ''),
          disciplina: String(p?.disciplina || ''),
          area: String(p?.area || ''),
          turno: String(p?.turno || ''),
        }))
        .filter((p: any) => p.nome)
        .sort((a: any, b: any) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const backupMeta = ctx.backupDoc
        ? {
            exists: true,
            backupAt: ctx.backupDoc.backupAt || null,
            backupBy: ctx.backupDoc.backupBy || null,
            cacheCount: Array.isArray(ctx.backupDoc.cacheDocs) ? ctx.backupDoc.cacheDocs.length : 0,
          }
        : { exists: false, backupAt: null, backupBy: null, cacheCount: 0 };

      res.json({
        ok: true,
        dryRun: true,
        ...bundle,
        existingUsersCatalog,
        existingCadProfsCatalog,
        backupMeta,
      });
    } catch (err: any) {
      console.error('[API Direção Integração Preview] Erro:', err);
      res.status(500).json({ error: 'Erro ao simular integração ao Horários PEI.' });
    }
  });

  app.post('/api/direcao/horario-gerador/integrar-aplicar', async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) || body.confirmApply !== true) {
        return res.status(400).json({ error: 'Confirmação explícita obrigatória para aplicar no banco de dados.' });
      }
      const timetable = body.timetable;
      const teachers = Array.isArray(body.teachers) ? body.teachers : [];
      const turmas = Array.isArray(body.turmas) ? body.turmas : [];
      if (!timetable || !Array.isArray(timetable.slots) || timetable.slots.length === 0 || teachers.length === 0) {
        return res.status(400).json({ error: 'Grade vazia ou inválida para publicação.' });
      }

      const teacherNameMap = sanitizeTeacherNameMapInput(body.teacherNameMap);
      const salasAmbientes = sanitizeSalasAmbientesInput(body.salasAmbientes);
      const atualizarVinculosUsuarios = body.atualizarVinculosUsuarios === true;
      const atualizarCargosPaac = body.atualizarCargosPaac === true;
      const nowIso = new Date().toISOString();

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
        existingGradeCount: Array.isArray(ctx.gradeCustomDoc?.grade) ? ctx.gradeCustomDoc!.grade.length : 0,
        existingCacheCount: ctx.existingCacheSlots.length,
        editor: {
          nome: user.nome || 'DIREÇÃO ESCOLAR',
          email: user.email || '',
          cargo: user.realRole,
        },
        nowIso,
      });

      // 1. Salvar snapshot completo de segurança antes de qualquer alteração
      const backupCacheDocs = ctx.existingCacheSlots.map(({ _id: _ign, ...rest }) => rest);
      await setDoc(
        'config_escola',
        'backup_antes_integracao_horario',
        {
          backupAt: nowIso,
          backupBy: user.email || user.nome || 'DIRETOR',
          backupCargo: user.realRole,
          cacheDocs: backupCacheDocs,
          gradeCustom: ctx.gradeCustomDoc || null,
          cadastroProfessores: ctx.cadProfsDoc || null,
          cadastrosBase: ctx.cadBaseDoc || null,
          indisponibilidade: ctx.indisponibDoc || null,
        },
        { merge: false }
      );

      // 2. Preparar novos documentos individuais para clovis_horarios_cache com ObjectIds limpos
      const docsToInsert = bundle.slots.map((slot) => {
        const oid = new ObjectId();
        const { id: _tempId, ...slotClean } = slot;
        return {
          _id: oid,
          id: oid.toHexString(),
          ...slotClean,
        };
      });
      const synchronizedSlots = docsToInsert.map(({ _id, ...rest }) => rest);

      // 3. Substituir clovis_horarios_cache com rollback automático caso insertMany falhe
      const colHorarios = ctx.db.collection(ctx.horariosColName);
      await colHorarios.deleteMany({});
      try {
        if (docsToInsert.length > 0) {
          await colHorarios.insertMany(docsToInsert);
        }
      } catch (insertErr) {
        if (ctx.cacheRawDocs.length > 0) {
          await colHorarios.insertMany(ctx.cacheRawDocs).catch(() => {});
        }
        throw insertErr;
      }

      // 4. Atualizar grade_horarios_custom, cadastro_professores, cadastros_base e indisponibilidade_professores
      await setDoc(
        'config_escola',
        'grade_horarios_custom',
        {
          grade: synchronizedSlots,
          deletedIds: [],
          initialized: true,
          atualizadoEm: nowIso,
          integradoPor: user.email || user.nome || 'DIRETOR',
        },
        { merge: false }
      );

      await setDoc(
        'config_escola',
        'cadastro_professores',
        {
          professores: bundle.cadastroProfessores,
          atualizadoEm: nowIso,
        },
        { merge: false }
      );

      await setDoc('config_escola', 'cadastros_base', bundle.cadastrosBase, { merge: false });

      await setDoc(
        'config_escola',
        'indisponibilidade_professores',
        {
          matriz: bundle.indisponibilidadeMatriz,
          atualizadoEm: nowIso,
        },
        { merge: false }
      );

      // 5. Opcionalmente sincronizar APENAS professorVinculado / cargo PAAC em contas JÁ existentes (nunca cria/deleta usuários automaticamente)
      let updatedUsersCount = 0;
      if ((atualizarVinculosUsuarios || atualizarCargosPaac) && user.realRole === 'DIRETOR') {
        for (const m of bundle.usuariosDiff.matched) {
          if (!m.id) continue;
          const patch: Record<string, any> = {};
          if (atualizarVinculosUsuarios && m.precisaAtualizarVinculo) {
            patch.professorVinculado = m.professorNomeNovo;
          }
          if (atualizarCargosPaac && !m.isGestaoComAula && m.precisaAtualizarCargo) {
            patch.cargo = m.cargoSugerido;
            patch.nivel = m.cargoSugerido;
          }
          if (Object.keys(patch).length > 0) {
            await updateDoc('usuarios', m.id, patch);
            updatedUsersCount += 1;
          }
        }
      }

      // 6. Invalidar caches em RAM (hard) e FastAPI, reaquecer horários e notificar clientes em tempo real
      invalidateCollectionCache('horarios', true);
      invalidateCollectionCache('config_escola', true);
      invalidateFastApiCachesForCollection('horarios');
      invalidateFastApiCachesForCollection(ctx.horariosColName);
      invalidateFastApiCachesForCollection('config_escola');
      if (updatedUsersCount > 0) {
        invalidateCollectionCache('usuarios', true);
        invalidateFastApiCachesForCollection('usuarios');
      }
      await getDocs('horarios').catch(() => {});
      emitRealtimeChange('horarios', undefined, 'batch');
      emitRealtimeChange('config_escola', undefined, 'batch');
      if (updatedUsersCount > 0) {
        emitRealtimeChange('usuarios', undefined, 'batch');
      }

      res.json({
        ok: true,
        applied: true,
        nowIso,
        backupSavedAt: nowIso,
        updatedUsersCount,
        synchronizedSlots,
        ...bundle,
      });
    } catch (err: any) {
      console.error('[API Direção Integração Aplicar] Erro:', err);
      res.status(500).json({ error: 'Erro ao aplicar integração ao Horários PEI.' });
    }
  });

  app.post('/api/direcao/horario-gerador/integrar-restaurar-backup', async (req, res) => {
    try {
      const user = await requireDirecaoEstritaUser(req, res);
      if (!user) return;

      const body = req.body;
      if (!body || typeof body !== 'object' || body.confirmRestore !== true) {
        return res.status(400).json({ error: 'Confirmação obrigatória para restaurar o backup anterior.' });
      }

      const backupDoc = await getDocFresh<Record<string, any>>('config_escola', 'backup_antes_integracao_horario');
      if (!backupDoc) {
        return res.status(404).json({ error: 'Nenhum backup anterior de integração foi encontrado.' });
      }

      const db = await getDatabase();
      const horariosColName = resolveCollectionName('horarios');
      const colHorarios = db.collection(horariosColName);

      const backupCacheDocs = Array.isArray(backupDoc.cacheDocs) ? backupDoc.cacheDocs : [];
      const docsToRestore = backupCacheDocs.map((slot: any) => {
        const { _id: _ign, ...rest } = slot || {};
        const oid =
          typeof rest.id === 'string' && ObjectId.isValid(rest.id) && rest.id.length === 24
            ? new ObjectId(rest.id)
            : new ObjectId();
        return {
          _id: oid,
          ...rest,
          id: rest.id || oid.toHexString(),
        };
      });

      await colHorarios.deleteMany({});
      if (docsToRestore.length > 0) {
        await colHorarios.insertMany(docsToRestore);
      }

      if (backupDoc.gradeCustom) {
        const { id: _idG, _id: _uG, ...cleanGrade } = backupDoc.gradeCustom;
        await setDoc('config_escola', 'grade_horarios_custom', cleanGrade, { merge: false });
      }
      if (backupDoc.cadastroProfessores) {
        const { id: _idP, _id: _uP, ...cleanProfs } = backupDoc.cadastroProfessores;
        await setDoc('config_escola', 'cadastro_professores', cleanProfs, { merge: false });
      }
      if (backupDoc.cadastrosBase) {
        const { id: _idB, _id: _uB, ...cleanBase } = backupDoc.cadastrosBase;
        await setDoc('config_escola', 'cadastros_base', cleanBase, { merge: false });
      }
      if (backupDoc.indisponibilidade) {
        const { id: _idI, _id: _uI, ...cleanIndisp } = backupDoc.indisponibilidade;
        await setDoc('config_escola', 'indisponibilidade_professores', cleanIndisp, { merge: false });
      }

      invalidateCollectionCache('horarios', true);
      invalidateCollectionCache('config_escola', true);
      invalidateFastApiCachesForCollection('horarios');
      invalidateFastApiCachesForCollection(horariosColName);
      invalidateFastApiCachesForCollection('config_escola');
      await getDocs('horarios').catch(() => {});
      emitRealtimeChange('horarios', undefined, 'batch');
      emitRealtimeChange('config_escola', undefined, 'batch');

      const restoredSlots = docsToRestore.map(({ _id, ...rest }) => rest);

      res.json({
        ok: true,
        restored: true,
        backupAt: backupDoc.backupAt || null,
        restoredCacheCount: restoredSlots.length,
        restoredSlots,
        restoredCadProfs: backupDoc.cadastroProfessores?.professores || [],
        restoredIndisponib: backupDoc.indisponibilidade?.matriz || {},
      });
    } catch (err: any) {
      console.error('[API Direção Integração Restaurar] Erro:', err);
      res.status(500).json({ error: 'Erro ao restaurar backup anterior do Horários PEI.' });
    }
  });

  // ==========================================
  // ANO LETIVO VIGENTE & FERRAMENTA B: VIRADA DE ANO LETIVO (EXCLUSIVO DIRETOR)
  // ==========================================
  async function requireDiretorUser(req: express.Request, res: express.Response) {
    const realUser = await resolveRealAuthenticatedUser(req);
    if (!realUser) {
      res.status(401).json({ error: 'Autenticação obrigatória para esta operação administrativa.' });
      return null;
    }
    if (realUser.realRole !== 'DIRETOR') {
      res.status(403).json({
        error: `Acesso negado: apenas o perfil real de DIRETOR pode executar a Virada de Ano Letivo (perfil atual: ${realUser.realRole}).`
      });
      return null;
    }
    return realUser;
  }

  function normalizeNomeHorarioVinculo(val: any): string {
    return String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  app.get('/api/admin/horarios-vinculos', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const db = await getDatabase();
      const horariosColName = resolveCollectionName('horarios');
      const profsColName = resolveCollectionName('professores');

      const [
        existingUsers,
        cadProfsDoc,
        cadBaseDoc,
        gradeCustomDoc,
        rawCacheSlots,
        rawProfsDocs,
      ] = await Promise.all([
        getDocs<Record<string, any>>('usuarios'),
        getDocFresh<Record<string, any>>('config_escola', 'cadastro_professores'),
        getDocFresh<Record<string, any>>('config_escola', 'cadastros_base'),
        getDocFresh<Record<string, any>>('config_escola', 'grade_horarios_custom'),
        db.collection(horariosColName).find({}).toArray(),
        db.collection(profsColName).find({}).toArray(),
      ]);

      const slotsFonte =
        rawCacheSlots.length > 0
          ? rawCacheSlots
          : Array.isArray(gradeCustomDoc?.grade)
          ? gradeCustomDoc!.grade
          : [];

      const statsMap = new Map<
        string,
        { nome: string; aulas: number; turmasSet: Set<string>; disciplinasSet: Set<string> }
      >();

      const ensureEntry = (rawName: any) => {
        const clean = String(rawName || '').replace(/\s+/g, ' ').trim();
        if (!clean || clean === '__SEM_VINCULO__') return null;
        const key = normalizeNomeHorarioVinculo(clean);
        if (!key) return null;
        let entry = statsMap.get(key);
        if (!entry) {
          entry = { nome: clean, aulas: 0, turmasSet: new Set(), disciplinasSet: new Set() };
          statsMap.set(key, entry);
        }
        return entry;
      };

      for (const slot of slotsFonte) {
        const entry = ensureEntry(slot?.professor);
        if (!entry) continue;
        entry.aulas += 1;
        const turma = String(slot?.turma || '').trim();
        if (turma) entry.turmasSet.add(turma);
        const disc = String(slot?.disciplina || '').trim();
        if (disc) entry.disciplinasSet.add(disc);
      }

      if (Array.isArray(gradeCustomDoc?.grade) && rawCacheSlots.length > 0) {
        for (const slot of gradeCustomDoc!.grade) {
          ensureEntry(slot?.professor);
        }
      }

      const existingCadProfs = Array.isArray(cadProfsDoc?.professores) ? cadProfsDoc!.professores : [];
      for (const p of existingCadProfs) {
        const entry = ensureEntry(p?.nome);
        if (entry && p?.disciplina) {
          entry.disciplinasSet.add(String(p.disciplina).trim());
        }
      }

      for (const p of rawProfsDocs) {
        const entry = ensureEntry(p?.nome);
        if (entry && p?.disciplina) {
          entry.disciplinasSet.add(String(p.disciplina).trim());
        }
      }

      const baseProfs = Array.isArray(cadBaseDoc?.professores) ? cadBaseDoc!.professores : [];
      for (const nomeBase of baseProfs) {
        ensureEntry(nomeBase);
      }

      const nomesHorario = Array.from(statsMap.values())
        .map((item) => ({
          nome: item.nome,
          aulas: item.aulas,
          turmas: item.turmasSet.size,
          disciplinas: Array.from(item.disciplinasSet).slice(0, 4),
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const usuarios = existingUsers
        .map((u) => ({
          id: String(u.id || ''),
          nome: String(u.nome || ''),
          email: String(u.email || ''),
          cargo: String(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR'),
          professorVinculado: String(u.professorVinculado || ''),
        }))
        .filter((u) => u.id)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      res.json({
        ok: true,
        usuarios,
        nomesHorario,
        totalSlotsGrade: slotsFonte.length,
      });
    } catch (err: any) {
      console.error('[API Admin Horários Vínculos GET] Erro:', err);
      res.status(500).json({ error: 'Erro ao carregar vínculos entre perfis e horário.' });
    }
  });

  app.post('/api/admin/vincular-perfil-horario', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const body = req.body;
      const operacoesRaw = Array.isArray(body?.operacoes)
        ? body.operacoes
        : body && typeof body === 'object' && typeof body.userId === 'string'
        ? [body]
        : [];
      const mesclagensRaw = Array.isArray(body?.mesclagens) ? body.mesclagens : [];

      if (
        (operacoesRaw.length === 0 && mesclagensRaw.length === 0) ||
        operacoesRaw.length + mesclagensRaw.length > 300
      ) {
        return res.status(400).json({ error: 'Lista de operações de vínculo inválida ou vazia.' });
      }

      const db = await getDatabase();
      const horariosColName = resolveCollectionName('horarios');
      const profsColName = resolveCollectionName('professores');

      const [
        existingUsers,
        cadProfsDoc,
        cadBaseDoc,
        gradeCustomDoc,
        grade2027Doc,
        indisponibDoc,
        draftGeradorDoc,
        rawCacheSlots,
        rawProfsDocs,
      ] = await Promise.all([
        getDocs<Record<string, any>>('usuarios'),
        getDocFresh<Record<string, any>>('config_escola', 'cadastro_professores'),
        getDocFresh<Record<string, any>>('config_escola', 'cadastros_base'),
        getDocFresh<Record<string, any>>('config_escola', 'grade_horarios_custom'),
        getDocFresh<Record<string, any>>('config_escola', 'grade_horarios_2027'),
        getDocFresh<Record<string, any>>('config_escola', 'indisponibilidade_professores'),
        getDocFresh<Record<string, any>>('config_escola', 'direcao_gerador_horario_draft'),
        db.collection(horariosColName).find({}).toArray(),
        db.collection(profsColName).find({}).toArray(),
      ]);

      const usersById = new Map<string, Record<string, any>>();
      for (const u of existingUsers) {
        const uid = String(u.id || '').trim();
        if (uid) usersById.set(uid, u);
      }

      const nowIso = new Date().toISOString();
      const renameByNorm = new Map<string, string>();
      const userPatchesMap = new Map<string, string>();
      const linkedFullNamesByUserId = new Map<string, string>();

      // Coletar todos os nomes atualmente presentes nas fontes do horário para detectar sobras/abreviações inequívocas
      const allExistingScheduleNames = new Set<string>();
      for (const s of rawCacheSlots) {
        const n = String(s?.professor || '').replace(/\s+/g, ' ').trim();
        if (n) allExistingScheduleNames.add(n);
      }
      if (Array.isArray(gradeCustomDoc?.grade)) {
        for (const s of gradeCustomDoc.grade) {
          const n = String(s?.professor || '').replace(/\s+/g, ' ').trim();
          if (n) allExistingScheduleNames.add(n);
        }
      }
      if (Array.isArray(cadProfsDoc?.professores)) {
        for (const p of cadProfsDoc.professores) {
          const n = String(p?.nome || '').replace(/\s+/g, ' ').trim();
          if (n) allExistingScheduleNames.add(n);
        }
      }
      for (const p of rawProfsDocs) {
        const n = String(p?.nome || '').replace(/\s+/g, ' ').trim();
        if (n) allExistingScheduleNames.add(n);
      }
      if (Array.isArray(cadBaseDoc?.professores)) {
        for (const nRaw of cadBaseDoc.professores) {
          const n = String(nRaw || '').replace(/\s+/g, ' ').trim();
          if (n) allExistingScheduleNames.add(n);
        }
      }

      const stopTokens = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'PROF', 'PROFA']);
      const tokenizeNome = (raw: any): string[] =>
        normalizeNomeHorarioVinculo(raw)
          .split(' ')
          .filter((t) => t.length >= 2 && !stopTokens.has(t));

      // 1. Operações de vínculo de perfil -> sempre que houver vínculo real com nome da grade,
      //    deixa APENAS o Nome Completo do perfil (a menos que aplicarNomeCompletoNoHorario === false explicitamente)
      for (const rawOp of operacoesRaw) {
        if (!rawOp || typeof rawOp !== 'object' || Array.isArray(rawOp)) continue;
        const userId = typeof rawOp.userId === 'string' ? rawOp.userId.trim() : '';
        if (!userId || userId.length > 120) continue;

        const targetUser = usersById.get(userId);
        if (!targetUser) continue;

        const rawVinculo =
          typeof rawOp.professorVinculado === 'string'
            ? rawOp.professorVinculado.replace(/\s+/g, ' ').trim().slice(0, 160)
            : '';
        const rawOrigem =
          typeof rawOp.nomeHorarioOrigem === 'string'
            ? rawOp.nomeHorarioOrigem.replace(/\s+/g, ' ').trim().slice(0, 160)
            : '';
        const rawVinculoAnt =
          typeof rawOp.vinculoAnterior === 'string'
            ? rawOp.vinculoAnterior.replace(/\s+/g, ' ').trim().slice(0, 160)
            : '';

        const isDesvincularOuNaoLeciona = rawVinculo === '' || rawVinculo === '__SEM_VINCULO__';
        const aplicarNomeCompleto =
          !isDesvincularOuNaoLeciona && rawOp.aplicarNomeCompletoNoHorario !== false;

        if (aplicarNomeCompleto) {
          const nomeCompletoPerfil = String(targetUser.nome || '').replace(/\s+/g, ' ').trim().slice(0, 160);
          if (!nomeCompletoPerfil) continue;

          const normNomeCompleto = normalizeNomeHorarioVinculo(nomeCompletoPerfil);
          const origensParaRenomear = new Set<string>();
          if (rawOrigem && rawOrigem !== '__SEM_VINCULO__') origensParaRenomear.add(rawOrigem);
          if (rawVinculo && rawVinculo !== '__SEM_VINCULO__') origensParaRenomear.add(rawVinculo);
          if (rawVinculoAnt && rawVinculoAnt !== '__SEM_VINCULO__') origensParaRenomear.add(rawVinculoAnt);
          const vinculoAnterior = String(targetUser.professorVinculado || '').trim();
          if (vinculoAnterior && vinculoAnterior !== '__SEM_VINCULO__') {
            origensParaRenomear.add(vinculoAnterior);
          }

          for (const origem of origensParaRenomear) {
            const normOrigem = normalizeNomeHorarioVinculo(origem);
            if (normOrigem && (normOrigem !== normNomeCompleto || origem !== nomeCompletoPerfil)) {
              renameByNorm.set(normOrigem, nomeCompletoPerfil);
            }
          }

          linkedFullNamesByUserId.set(userId, nomeCompletoPerfil);
          userPatchesMap.set(userId, nomeCompletoPerfil);
        } else {
          userPatchesMap.set(userId, rawVinculo);
        }
      }

      // 2. Mesclagens explícitas de nomes duplicados/abreviados para o Nome Completo de um perfil existente
      for (const rawMerge of mesclagensRaw) {
        if (!rawMerge || typeof rawMerge !== 'object' || Array.isArray(rawMerge)) continue;
        const userId = typeof rawMerge.userId === 'string' ? rawMerge.userId.trim() : '';
        const nomeOrigem =
          typeof rawMerge.nomeOrigem === 'string'
            ? rawMerge.nomeOrigem.replace(/\s+/g, ' ').trim().slice(0, 160)
            : '';
        if (!userId || !nomeOrigem || userId.length > 120) continue;

        const targetUser = usersById.get(userId);
        if (!targetUser) continue;

        const nomeCompletoPerfil = String(targetUser.nome || '').replace(/\s+/g, ' ').trim().slice(0, 160);
        if (!nomeCompletoPerfil) continue;

        const normOrigem = normalizeNomeHorarioVinculo(nomeOrigem);
        if (normOrigem) {
          renameByNorm.set(normOrigem, nomeCompletoPerfil);
        }

        const vinculoAnterior = String(targetUser.professorVinculado || '').trim();
        if (vinculoAnterior && vinculoAnterior !== '__SEM_VINCULO__') {
          const normAnt = normalizeNomeHorarioVinculo(vinculoAnterior);
          if (normAnt && vinculoAnterior !== nomeCompletoPerfil) {
            renameByNorm.set(normAnt, nomeCompletoPerfil);
          }
        }

        linkedFullNamesByUserId.set(userId, nomeCompletoPerfil);
        userPatchesMap.set(userId, nomeCompletoPerfil);
      }

      // 2B. Auto-detecção segura de sobras abreviadas inequívocas para os perfis vinculados nesta requisição
      // (ex: "BERNARDO" ainda sobrando em cadastros_base ou cadastro_professores quando "BERNARDO ALCANTARILHA NETO" é único)
      for (const [uid, fullName] of linkedFullNamesByUserId.entries()) {
        const normFull = normalizeNomeHorarioVinculo(fullName);
        const fullTokens = tokenizeNome(fullName);
        if (!normFull || fullTokens.length < 2) continue;

        for (const candName of allExistingScheduleNames) {
          const normCand = normalizeNomeHorarioVinculo(candName);
          if (!normCand || normCand === normFull || renameByNorm.has(normCand)) continue;
          const candTokens = tokenizeNome(candName);
          if (candTokens.length === 0 || candTokens.length >= fullTokens.length) continue;
          if (candTokens[0] !== fullTokens[0]) continue;
          const allInFull = candTokens.every((tk) => fullTokens.includes(tk));
          if (!allInFull) continue;

          // Verificar se existe OUTRO usuário ou OUTRO nome completo distinto na grade com os mesmos tokens
          const outroUsuarioComMesmosTokens = existingUsers.some((u) => {
            if (String(u.id || '').trim() === uid) return false;
            const uTokens = tokenizeNome(u.nome);
            return uTokens.length > 0 && uTokens[0] === candTokens[0] && candTokens.every((tk) => uTokens.includes(tk));
          });
          if (outroUsuarioComMesmosTokens) continue;

          const outroNomeGradeComMesmosTokens = Array.from(allExistingScheduleNames).some((other) => {
            const normOther = normalizeNomeHorarioVinculo(other);
            if (!normOther || normOther === normCand || normOther === normFull) return false;
            const oTokens = tokenizeNome(other);
            return oTokens.length > candTokens.length && oTokens[0] === candTokens[0] && candTokens.every((tk) => oTokens.includes(tk));
          });
          if (outroNomeGradeComMesmosTokens) continue;

          renameByNorm.set(normCand, fullName);
        }
      }

      if (userPatchesMap.size === 0 && renameByNorm.size === 0) {
        return res.status(400).json({ error: 'Nenhum usuário ou duplicado válido encontrado para atualizar.' });
      }

      let aulasAtualizadas = 0;
      const nomesRenomeados = renameByNorm.size;

      // Garantir também deduplicação de cadastro_professores / cadastros_base sempre que houver vínculo real
      const shouldSyncScheduleDocs = nomesRenomeados > 0 || linkedFullNamesByUserId.size > 0;

      if (shouldSyncScheduleDocs) {
        // A) Atualizar coleção real clovis_horarios_cache usando o _id BSON nativo de cada documento
        const colHorarios = db.collection(horariosColName);
        const bulkOps: any[] = [];
        for (const slot of rawCacheSlots) {
          const normProf = normalizeNomeHorarioVinculo(slot?.professor);
          const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
          if (novoNome && slot?.professor !== novoNome) {
            aulasAtualizadas += 1;
            bulkOps.push({
              updateOne: {
                filter: { _id: slot._id },
                update: {
                  $set: {
                    professor: novoNome,
                    atualizadoEm: nowIso,
                  },
                },
              },
            });
          }
        }
        if (bulkOps.length > 0) {
          await colHorarios.bulkWrite(bulkOps, { ordered: false });
        }

        // B) Atualizar config_escola/grade_horarios_custom
        if (gradeCustomDoc && Array.isArray(gradeCustomDoc.grade)) {
          let changedGradeCustom = false;
          const novaGrade = gradeCustomDoc.grade.map((slot: any) => {
            const normProf = normalizeNomeHorarioVinculo(slot?.professor);
            const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
            if (novoNome && slot?.professor !== novoNome) {
              changedGradeCustom = true;
              if (rawCacheSlots.length === 0) aulasAtualizadas += 1;
              return { ...slot, professor: novoNome, atualizadoEm: nowIso };
            }
            return slot;
          });
          if (changedGradeCustom) {
            const { id: _ignGId, _id: _ignGUnder, ...gradeRest } = gradeCustomDoc as Record<string, any>;
            await setDoc(
              'config_escola',
              'grade_horarios_custom',
              { ...gradeRest, grade: novaGrade, atualizadoEm: nowIso },
              { merge: false }
            );
          }
        }

        // B2) Atualizar config_escola/grade_horarios_2027 (se existir)
        if (grade2027Doc && Array.isArray(grade2027Doc.grade)) {
          let changedGrade2027 = false;
          const novaGrade2027 = grade2027Doc.grade.map((slot: any) => {
            const normProf = normalizeNomeHorarioVinculo(slot?.professor);
            const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
            if (novoNome && slot?.professor !== novoNome) {
              changedGrade2027 = true;
              return { ...slot, professor: novoNome, atualizadoEm: nowIso };
            }
            return slot;
          });
          if (changedGrade2027) {
            const { id: _ignG27Id, _id: _ignG27Under, ...grade27Rest } = grade2027Doc as Record<string, any>;
            await setDoc(
              'config_escola',
              'grade_horarios_2027',
              { ...grade27Rest, grade: novaGrade2027, atualizadoEm: nowIso },
              { merge: false }
            );
          }
        }

        // C) Atualizar e DEDUPLICAR config_escola/cadastro_professores (preservando metadados ricos)
        if (cadProfsDoc && Array.isArray(cadProfsDoc.professores)) {
          let changedCadProfs = false;
          const mergedMap = new Map<string, Record<string, any>>();
          for (const prof of cadProfsDoc.professores) {
            const normProf = normalizeNomeHorarioVinculo(prof?.nome);
            const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
            const nomeFinal = novoNome || String(prof?.nome || '').trim();
            if (novoNome && prof?.nome !== novoNome) {
              changedCadProfs = true;
            }
            const keyFinal = normalizeNomeHorarioVinculo(nomeFinal);
            if (!keyFinal) continue;
            const existing = mergedMap.get(keyFinal);
            if (!existing) {
              mergedMap.set(keyFinal, { ...prof, nome: nomeFinal });
            } else {
              changedCadProfs = true;
              const pickNonDefault = (a: any, b: any, defaults: string[]) => {
                const sa = String(a || '').trim();
                const sb = String(b || '').trim();
                const aIsDef = !sa || defaults.includes(sa.toUpperCase());
                const bIsDef = !sb || defaults.includes(sb.toUpperCase());
                if (!aIsDef) return sa;
                if (!bIsDef) return sb;
                return sa || sb;
              };
              mergedMap.set(keyFinal, {
                ...existing,
                ...prof,
                nome: nomeFinal,
                disciplina: pickNonDefault(existing.disciplina, prof?.disciplina, ['GERAL']),
                area: pickNonDefault(existing.area, prof?.area, ['GESTÃO/OUTROS (OUT)', 'GESTAO/OUTROS (OUT)']),
                turno: pickNonDefault(existing.turno, prof?.turno, ['INTEGRAL']),
                tipo: pickNonDefault(existing.tipo, prof?.tipo, ['EFETIVO']),
                saldoAulas: Number(existing.saldoAulas || 0) || Number(prof?.saldoAulas || 0),
              });
            }
          }
          if (changedCadProfs) {
            const { id: _ignPId, _id: _ignPUnder, ...cadProfsRest } = cadProfsDoc as Record<string, any>;
            const listaOrdenada = Array.from(mergedMap.values()).sort((a, b) =>
              String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')
            );
            await setDoc(
              'config_escola',
              'cadastro_professores',
              { ...cadProfsRest, professores: listaOrdenada, atualizadoEm: nowIso },
              { merge: false }
            );
          }
        }

        // D) Atualizar e DEDUPLICAR coleção clovis_cadastro_professores (se houver documentos)
        if (rawProfsDocs.length > 0) {
          const colProfs = db.collection(profsColName);
          const keptByNorm = new Map<string, any>();
          const profBulkOps: any[] = [];

          for (const pDoc of rawProfsDocs) {
            const normProf = normalizeNomeHorarioVinculo(pDoc?.nome);
            const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
            const nomeFinal = novoNome || String(pDoc?.nome || '').trim();
            const keyFinal = normalizeNomeHorarioVinculo(nomeFinal);
            if (!keyFinal) continue;

            if (!keptByNorm.has(keyFinal)) {
              keptByNorm.set(keyFinal, pDoc);
              if (novoNome && pDoc?.nome !== novoNome) {
                profBulkOps.push({
                  updateOne: {
                    filter: { _id: pDoc._id },
                    update: { $set: { nome: novoNome, atualizadoEm: nowIso } },
                  },
                });
              }
            } else {
              // Remove duplicata redundante que colapsou para o mesmo Nome Completo
              profBulkOps.push({
                deleteOne: { filter: { _id: pDoc._id } },
              });
            }
          }
          if (profBulkOps.length > 0) {
            await colProfs.bulkWrite(profBulkOps, { ordered: false });
          }
        }

        // E) Atualizar e DEDUPLICAR config_escola/cadastros_base
        if (cadBaseDoc && Array.isArray(cadBaseDoc.professores)) {
          let changedCadBase = false;
          const profSet = new Map<string, string>();
          for (const nomeBase of cadBaseDoc.professores) {
            const normProf = normalizeNomeHorarioVinculo(nomeBase);
            const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
            const nomeFinal = novoNome || String(nomeBase || '').trim();
            if (novoNome && nomeBase !== novoNome) {
              changedCadBase = true;
            }
            const keyFinal = normalizeNomeHorarioVinculo(nomeFinal);
            if (!keyFinal) continue;
            if (!profSet.has(keyFinal)) {
              profSet.set(keyFinal, nomeFinal);
            } else {
              changedCadBase = true;
            }
          }
          if (changedCadBase) {
            const { id: _ignBId, _id: _ignBUnder, ...cadBaseRest } = cadBaseDoc as Record<string, any>;
            await setDoc(
              'config_escola',
              'cadastros_base',
              {
                ...cadBaseRest,
                professores: Array.from(profSet.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')),
                atualizadoEm: nowIso,
              },
              { merge: false }
            );
          }
        }

        // F) Atualizar e MESCLAR config_escola/indisponibilidade_professores
        if (indisponibDoc && indisponibDoc.matriz && typeof indisponibDoc.matriz === 'object') {
          let changedIndisp = false;
          const novaMatriz: Record<string, any> = {};
          for (const [profKey, diasObj] of Object.entries(indisponibDoc.matriz)) {
            const normProf = normalizeNomeHorarioVinculo(profKey);
            const novoNome = normProf ? renameByNorm.get(normProf) : undefined;
            const destinoKey = novoNome || profKey;
            if (novoNome && profKey !== novoNome) {
              changedIndisp = true;
            }
            if (!novaMatriz[destinoKey]) {
              novaMatriz[destinoKey] = diasObj;
            } else if (diasObj && typeof diasObj === 'object') {
              changedIndisp = true;
              novaMatriz[destinoKey] = { ...novaMatriz[destinoKey], ...diasObj };
            }
          }
          if (changedIndisp) {
            const { id: _ignIId, _id: _ignIUnder, ...indispRest } = indisponibDoc as Record<string, any>;
            await setDoc(
              'config_escola',
              'indisponibilidade_professores',
              { ...indispRest, matriz: novaMatriz, atualizadoEm: nowIso },
              { merge: false }
            );
          }
        }

        // G) Atualizar rascunho do Gerador de Horários (se existir) para manter nomes sincronizados
        if (draftGeradorDoc && nomesRenomeados > 0) {
          let changedDraft = false;
          const remapName = (raw: any) => {
            const norm = normalizeNomeHorarioVinculo(raw);
            const mapped = norm ? renameByNorm.get(norm) : undefined;
            if (mapped && raw !== mapped) {
              changedDraft = true;
              return mapped;
            }
            return raw;
          };
          const nextTeachers = Array.isArray(draftGeradorDoc.teachers)
            ? draftGeradorDoc.teachers.map((t: any) => {
                if (!t || typeof t !== 'object') return t;
                const nextId = remapName(t.id);
                const nextNome = remapName(t.nome);
                return nextId !== t.id || nextNome !== t.nome ? { ...t, id: nextId, nome: nextNome } : t;
              })
            : draftGeradorDoc.teachers;
          const nextAllocations = Array.isArray(draftGeradorDoc.allocations)
            ? draftGeradorDoc.allocations.map((a: any) => {
                if (!a || typeof a !== 'object') return a;
                const nextProf = remapName(a.professor);
                return nextProf !== a.professor ? { ...a, professor: nextProf } : a;
              })
            : draftGeradorDoc.allocations;
          let nextTimetable = draftGeradorDoc.timetable;
          if (nextTimetable && Array.isArray(nextTimetable.slots)) {
            const nextSlots = nextTimetable.slots.map((s: any) => {
              if (!s || typeof s !== 'object') return s;
              const nextProf = remapName(s.professor);
              return nextProf !== s.professor ? { ...s, professor: nextProf } : s;
            });
            if (changedDraft) {
              nextTimetable = { ...nextTimetable, slots: nextSlots };
            }
          }
          if (changedDraft) {
            const { id: _ignDId, _id: _ignDUnder, ...draftRest } = draftGeradorDoc as Record<string, any>;
            await setDoc(
              'config_escola',
              'direcao_gerador_horario_draft',
              {
                ...draftRest,
                teachers: nextTeachers,
                allocations: nextAllocations,
                timetable: nextTimetable,
                atualizadoEm: nowIso,
              },
              { merge: false }
            );
          }
        }
      }

      // Atualizar professorVinculado nos usuários (nunca enviar id/_id no payload)
      let usuariosAtualizados = 0;
      for (const [userId, professorVinculado] of userPatchesMap.entries()) {
        await updateDoc('usuarios', userId, {
          professorVinculado,
          atualizadoEm: nowIso,
        });
        usuariosAtualizados += 1;
      }

      // Invalidar TODOS os caches com HARD=true (RAM + FastBufferCache) e reaquecer ANTES de notificar SSE
      invalidateCollectionCache('usuarios', true);
      invalidateFastApiCachesForCollection('usuarios');

      if (shouldSyncScheduleDocs) {
        invalidateCollectionCache('horarios', true);
        invalidateCollectionCache('config_escola', true);
        invalidateCollectionCache('professores', true);
        invalidateFastApiCachesForCollection('horarios');
        invalidateFastApiCachesForCollection(horariosColName);
        invalidateFastApiCachesForCollection('config_escola');
        invalidateFastApiCachesForCollection('professores');
        invalidateFastApiCachesForCollection(profsColName);
        await Promise.all([
          getDocs('horarios').catch(() => {}),
          getDocFresh('config_escola', 'cadastro_professores').catch(() => null),
          getDocFresh('config_escola', 'cadastros_base').catch(() => null),
          getDocFresh('config_escola', 'grade_horarios_custom').catch(() => null),
        ]);
        emitRealtimeChange('horarios', undefined, 'batch');
        emitRealtimeChange('config_escola', undefined, 'batch');
        emitRealtimeChange(profsColName, undefined, 'batch');
      }
      emitRealtimeChange('usuarios', undefined, 'batch');

      res.json({
        ok: true,
        usuariosAtualizados,
        nomesRenomeados,
        aulasAtualizadas,
        nowIso,
      });
    } catch (err: any) {
      console.error('[API Admin Horários Vínculos POST] Erro:', err);
      res.status(500).json({ error: 'Erro ao salvar vínculos entre perfis e horário.' });
    }
  });

  function isAlunoAtivoBackend(aluno: any): boolean {
    if (!aluno) return false;
    const sit = String(
      aluno.status ??
      aluno.situacao ??
      aluno.situacaoMatricula ??
      aluno.situacao_matricula ??
      aluno.status_aluno ??
      aluno.situacao_aluno ??
      'ATIVO'
    ).trim().toUpperCase();

    if (
      sit.includes('TRANSF') ||
      sit.includes('CANCEL') ||
      sit.includes('CESS') ||
      sit.includes('INATIV') ||
      sit.includes('EVAD') ||
      sit.includes('ABANDON') ||
      sit.includes('FALEC') ||
      sit.includes('CONCLU') ||
      sit.includes('DESIST') ||
      sit.includes('REMANEJ') ||
      sit.includes('NÃO FREQUENTA') ||
      sit.includes('NAO FREQUENTA') ||
      sit.includes('DESLIGADO') ||
      sit.includes('EGRESSO') ||
      sit.includes('FORMADO') ||
      sit === 'INATIVO' ||
      sit === 'INATIVA' ||
      sit === 'N' ||
      sit === 'NAO' ||
      sit === 'NÃO' ||
      sit === 'FALSE'
    ) {
      return false;
    }

    if (
      sit === 'ATIVO' ||
      sit === 'ATIVA' ||
      sit === 'REGULAR' ||
      sit === 'MATRICULADO' ||
      sit === 'MATRICULADA' ||
      sit === 'FREQUENTANDO' ||
      sit === 'SIM' ||
      sit === 'S' ||
      sit === 'TRUE' ||
      sit.startsWith('ATIV')
    ) {
      return true;
    }

    return sit === '' || sit === 'ATIVO';
  }

  function inferirSegmentoPorTurmaBackend(turmaStr: string): string {
    const t = String(turmaStr || '').toUpperCase().trim();
    if (!t || t === 'EGRESSO' || t === 'FORMADO') return 'EGRESSO';
    if (
      t.includes('EM') ||
      t.includes('MÉDIO') ||
      t.includes('MEDIO') ||
      t.includes('SÉRIE') ||
      t.includes('SERIE') ||
      /^[123][ªº°\s\-]/.test(t) ||
      /^[123][A-Z]$/.test(t)
    ) {
      return 'ENSINO MÉDIO';
    }
    if (t.includes('ANO') || /^[6789][ªº°\s\-A-Z]?/.test(t)) {
      return 'ENSINO FUNDAMENTAL';
    }
    return '';
  }

  function promoverTurmaFallbackBackend(turmaAtual: string): { turma: string; status: string; segmento: string } {
    if (!turmaAtual) return { turma: 'SEM TURMA', status: 'ativo', segmento: '' };
    const raw = String(turmaAtual).trim().toUpperCase();

    if (raw.includes('EGRESSO') || raw.includes('FORMADO') || raw.includes('CONCLU')) {
      return { turma: 'EGRESSO', status: 'inativo', segmento: 'EGRESSO' };
    }
    if (/^3([ªº°\s\-]*)(S[EÉ]RIE|EM|ANO)?\s*([A-Z0-9]+)?$/i.test(raw) || raw.startsWith('3º') || raw.startsWith('3ª') || raw.startsWith('3A') || raw.startsWith('3 EM') || raw.startsWith('3EM')) {
      return { turma: 'EGRESSO', status: 'inativo', segmento: 'EGRESSO' };
    }

    const match = raw.match(/^([1-9])([ªº°\s\-]*)(S[EÉ]RIE|ANO|EM)?\s*([A-Z0-9]+)?$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      const letter = (match[4] || '').trim();
      const suffix = letter ? ` ${letter}` : '';
      if (num >= 6 && num <= 8) {
        const turma = `${num + 1}º ANO${suffix}`.trim();
        return { turma, status: 'ativo', segmento: 'ENSINO FUNDAMENTAL' };
      }
      if (num === 9) {
        const turma = `1ª SÉRIE${suffix}`.trim();
        return { turma, status: 'ativo', segmento: 'ENSINO MÉDIO' };
      }
      if (num === 1 || num === 2) {
        const turma = `${num + 1}ª SÉRIE${suffix}`.trim();
        return { turma, status: 'ativo', segmento: 'ENSINO MÉDIO' };
      }
    }

    return { turma: raw, status: 'ativo', segmento: inferirSegmentoPorTurmaBackend(raw) };
  }

  async function obterAnoLetivoConfigServer(_db?: any) {
    const docCfg = await getDoc<any>('config_escola', 'ano_letivo_vigente');
    const anoAtual = Number(docCfg?.anoLetivo);
    const anoLetivo = Number.isFinite(anoAtual) && anoAtual >= 2024 && anoAtual <= 2100 ? anoAtual : 2026;
    return {
      anoLetivo,
      anoAnterior: docCfg?.anoAnterior ? Number(docCfg.anoAnterior) : null,
      ultimaViradaEm: docCfg?.ultimaViradaEm || null,
      executadoPor: docCfg?.executadoPor || null
    };
  }

  async function construirMapaDestinoConselhoFinal(db: any, anoAtual: number) {
    const conselhosFinalDocs = await db
      .collection('conselhos_bimestre')
      .find({
        'metadata.bimestreKey': 'FINAL',
        'metadata.anoLetivo': { $in: [anoAtual, String(anoAtual)] }
      })
      .toArray();

    const byRa = new Map<string, any>();
    const byTurmaNome = new Map<string, any>();
    const byNome = new Map<string, any>();

    for (const cDoc of conselhosFinalDocs) {
      const delibs = cDoc?.deliberacoes && typeof cDoc.deliberacoes === 'object' ? cDoc.deliberacoes : {};
      const alunosRaw = Array.isArray(cDoc?.alunosRaw) ? cDoc.alunosRaw : [];
      const turmaOrig = String(cDoc?.metadata?.turmaNormalizada || cDoc?.metadata?.turmaOriginal || '').trim();
      const normTurma = normalizarTextoComparacao(turmaOrig);

      const rawMap = new Map<string, any>();
      alunosRaw.forEach((al: any) => {
        if (al?.nome) {
          rawMap.set(gerarChaveAlunoConselho(Number(al.numChamada) || 0, String(al.nome)), al);
        }
      });

      for (const [chave, delib] of Object.entries<any>(delibs)) {
        if (!delib || typeof delib !== 'object') continue;
        const alRaw = rawMap.get(chave);
        const nomeFallback = chave.replace(/^n\d+_/, '').replace(/_/g, ' ');
        const nomeAlvo = String(alRaw?.nome || nomeFallback || '').trim();
        if (!nomeAlvo) continue;

        const normNome = normalizarTextoComparacao(nomeAlvo);
        const raClean = String(alRaw?.ra || delib?.ra || '').replace(/\D/g, '');
        const entry = {
          resultadoFinal: String(delib.resultadoFinal || 'PENDENTE').trim().toUpperCase(),
          turmaAnoSeguinte: String(delib.turmaAnoSeguinte || '').trim(),
          parecer: String(delib.parecer || '').trim(),
          statusEncaminhamento: String(delib.status || 'PENDENTE').trim().toUpperCase(),
          turmaOrigem: turmaOrig,
          atualizadoPor: String(delib.atualizadoPor || ''),
          atualizadoEm: String(delib.atualizadoEm || '')
        };

        if (raClean) byRa.set(raClean, entry);
        if (normTurma && normNome) byTurmaNome.set(`${normTurma}|${normNome}`, entry);
        if (normNome) byNome.set(normNome, entry);
      }
    }

    const resolverParaAluno = (al: any) => {
      const raClean = String(al?.ra || '').replace(/\D/g, '');
      const normNome = normalizarTextoComparacao(al?.nome || '');
      const normTurma = normalizarTextoComparacao(al?.turma || '');

      const histAno =
        al?.conselhos_finais_historico &&
        typeof al.conselhos_finais_historico === 'object' &&
        (al.conselhos_finais_historico[String(anoAtual)] || al.conselhos_finais_historico[anoAtual]);

      const directCf =
        al?.conselho_final && Number(al.conselho_final.anoLetivo) === anoAtual ? al.conselho_final : null;

      const fromDb =
        (raClean ? byRa.get(raClean) : null) ||
        (normTurma && normNome ? byTurmaNome.get(`${normTurma}|${normNome}`) : null) ||
        (normNome ? byNome.get(normNome) : null);

      const candidate = [fromDb, histAno, directCf].find(
        c => c && (String(c.turmaAnoSeguinte || '').trim() !== '' || (c.resultadoFinal && c.resultadoFinal !== 'PENDENTE'))
      ) || fromDb || histAno || directCf || null;

      return candidate;
    };

    return {
      totalTurmasConselhoFinal: conselhosFinalDocs.length,
      resolverParaAluno
    };
  }

  function resolverDestinoViradaAluno(al: any, delibCf: any): {
    turma: string;
    status: string;
    segmento: string;
    origemDestino: 'CONSELHO_FINAL' | 'FALLBACK_PROMOCAO';
  } {
    if (delibCf) {
      const resFinal = String(delibCf.resultadoFinal || 'PENDENTE').toUpperCase().trim();
      const destRaw = String(delibCf.turmaAnoSeguinte || '').trim().toUpperCase();

      if (
        resFinal === 'TRANSFERIDO_BAIXA' ||
        destRaw.includes('EGRESSO') ||
        destRaw.includes('FORMADO') ||
        destRaw.includes('CONCLU')
      ) {
        return {
          turma: 'EGRESSO',
          status: 'inativo',
          segmento: 'EGRESSO',
          origemDestino: 'CONSELHO_FINAL'
        };
      }

      if (destRaw) {
        return {
          turma: destRaw,
          status: 'ativo',
          segmento: inferirSegmentoPorTurmaBackend(destRaw) || String(al?.segmento || ''),
          origemDestino: 'CONSELHO_FINAL'
        };
      }
    }

    const fb = promoverTurmaFallbackBackend(al?.turma || '');
    return {
      ...fb,
      segmento: fb.segmento || String(al?.segmento || ''),
      origemDestino: 'FALLBACK_PROMOCAO'
    };
  }

  // GET: Consultar o ano letivo vigente atual do sistema
  app.get('/api/config/ano-letivo', async (_req, res) => {
    try {
      const db = await getDatabase();
      const cfg = await obterAnoLetivoConfigServer(db);
      res.json({ sucesso: true, ...cfg });
    } catch (err: any) {
      console.error('[API Ano Letivo] Erro ao consultar ano letivo:', err);
      res.status(500).json({ error: 'Erro ao consultar ano letivo vigente.' });
    }
  });

  // GET: Lista consolidada de estudantes RETIDOS no ano com base nos Conselhos Finais
  app.get('/api/bi/retidos-conselho-final', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para consultar a lista de retidos.' });
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      const cfg = await obterAnoLetivoConfigServer();
      const anoQuery = req.query.anoLetivo ? parseInt(String(req.query.anoLetivo), 10) : NaN;
      const anoAlvo = !Number.isNaN(anoQuery) && anoQuery >= 2024 && anoQuery <= 2100 ? anoQuery : cfg.anoLetivo;

      const retidosCacheKey = `retidos_cf_${anoAlvo}`;
      if (sendCachedJsonOrBuild(req, res, retidosCacheKey)) {
        return;
      }

      const db = await getDatabase();
      // Consulta leve para anos disponíveis (apenas projeção de 1 campo) + consulta filtrada somente do anoAlvo (evita baixar 7+ MB de outros anos)
      const [anosFinalMeta, conselhosDoAno, todosAlunos] = await Promise.all([
        db
          .collection('conselhos_bimestre')
          .find({ 'metadata.bimestreKey': 'FINAL' }, { projection: { 'metadata.anoLetivo': 1 } })
          .toArray(),
        db
          .collection('conselhos_bimestre')
          .find({
            'metadata.bimestreKey': 'FINAL',
            'metadata.anoLetivo': { $in: [anoAlvo, String(anoAlvo)] }
          })
          .toArray(),
        getDocs<any>('alunos')
      ]);

      const anosSet = new Set<number>([cfg.anoLetivo]);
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

      // Mapear deliberações e dados brutos do Mapão Final por RA, Turma+Nome e Nome
      interface EntradaConselhoFinal {
        entryKey: string;
        nome: string;
        ra: string;
        turmaOrigem: string;
        resultadoFinal: string;
        turmaAnoSeguinte: string;
        parecer: string;
        statusEncaminhamento: string;
        atualizadoPor: string;
        atualizadoEm: string;
        freqAnualStr: string;
        freqAnualNum: number | null;
        mediaGlobal: number | null;
        disciplinasVermelhas: string[];
      }

      const entradasConselho: EntradaConselhoFinal[] = [];
      const byRa = new Map<string, EntradaConselhoFinal>();
      const byTurmaNome = new Map<string, EntradaConselhoFinal>();
      const byNome = new Map<string, EntradaConselhoFinal>();

      for (const cDoc of conselhosDoAno) {
        const delibs = cDoc?.deliberacoes && typeof cDoc.deliberacoes === 'object' ? cDoc.deliberacoes : {};
        const alunosRaw = Array.isArray(cDoc?.alunosRaw) ? cDoc.alunosRaw : [];
        const turmaOrig = String(cDoc?.metadata?.turmaNormalizada || cDoc?.metadata?.turmaOriginal || '').trim();
        const normTurma = normalizarTextoComparacao(turmaOrig);

        const rawMap = new Map<string, any>();
        alunosRaw.forEach((al: any) => {
          if (al?.nome) {
            rawMap.set(gerarChaveAlunoConselho(Number(al.numChamada) || 0, String(al.nome)), al);
          }
        });

        for (const [chave, delib] of Object.entries<any>(delibs)) {
          if (!delib || typeof delib !== 'object') continue;
          const alRaw = rawMap.get(chave);
          const nomeFallback = chave.replace(/^n\d+_/, '').replace(/_/g, ' ');
          const nomeAlvo = String(alRaw?.nome || nomeFallback || '').trim();
          if (!nomeAlvo) continue;

          const normNome = normalizarTextoComparacao(nomeAlvo);
          const raClean = String(alRaw?.ra || delib?.ra || '').replace(/\D/g, '');
          const notasVermelhasArr: string[] = Array.isArray(alRaw?.notasVermelhas)
            ? alRaw.notasVermelhas
                .map((nv: any) => {
                  const nm = String(nv?.nomeCurto || nv?.nome || '').trim();
                  const nt =
                    nv?.notaNum !== null && nv?.notaNum !== undefined && !Number.isNaN(Number(nv.notaNum))
                      ? Number(nv.notaNum).toFixed(1)
                      : String(nv?.mencao || '').trim();
                  return nm ? (nt ? `${nm} (${nt})` : nm) : '';
                })
                .filter(Boolean)
            : [];

          const entry: EntradaConselhoFinal = {
            entryKey: `${normTurma}|${chave}`,
            nome: nomeAlvo,
            ra: raClean,
            turmaOrigem: turmaOrig,
            resultadoFinal: String(delib.resultadoFinal || 'PENDENTE').trim().toUpperCase(),
            turmaAnoSeguinte: String(delib.turmaAnoSeguinte || '').trim(),
            parecer: String(delib.parecer || '').trim(),
            statusEncaminhamento: String(delib.status || 'PENDENTE').trim().toUpperCase(),
            atualizadoPor: String(delib.atualizadoPor || ''),
            atualizadoEm: String(delib.atualizadoEm || ''),
            freqAnualStr: String(alRaw?.freqAnualStr || '').trim(),
            freqAnualNum:
              alRaw?.freqAnualNum !== null && alRaw?.freqAnualNum !== undefined && !Number.isNaN(Number(alRaw.freqAnualNum))
                ? Number(alRaw.freqAnualNum)
                : null,
            mediaGlobal:
              alRaw?.mediaGlobalNotas !== null && alRaw?.mediaGlobalNotas !== undefined && !Number.isNaN(Number(alRaw.mediaGlobalNotas))
                ? Number(alRaw.mediaGlobalNotas)
                : null,
            disciplinasVermelhas: notasVermelhasArr
          };

          entradasConselho.push(entry);
          if (raClean) byRa.set(raClean, entry);
          if (normTurma && normNome) byTurmaNome.set(`${normTurma}|${normNome}`, entry);
          if (normNome) byNome.set(normNome, entry);
        }
      }

      const isResultadoRetido = (resCode: string): boolean => {
        const up = String(resCode || '').toUpperCase().trim();
        if (!up || up === 'PENDENTE' || up.startsWith('APROV') || up.includes('TRANSFER')) return false;
        return (
          up === 'REPROVADO_NOTA' ||
          up === 'REPROVADO_FALTA' ||
          up === 'REPROVADO_AMBOS' ||
          up.includes('REPROV') ||
          up.includes('RETID')
        );
      };

      const classificarTipoRetencao = (resCode: string): 'REPROVADO_NOTA' | 'REPROVADO_FALTA' | 'REPROVADO_AMBOS' => {
        const up = String(resCode || '').toUpperCase().trim();
        if (up === 'REPROVADO_AMBOS' || (up.includes('NOTA') && up.includes('FALT'))) return 'REPROVADO_AMBOS';
        if (up === 'REPROVADO_FALTA' || up.includes('FALT') || up.includes('FREQ')) return 'REPROVADO_FALTA';
        return 'REPROVADO_NOTA';
      };

      const motivoCurtoMap: Record<'REPROVADO_NOTA' | 'REPROVADO_FALTA' | 'REPROVADO_AMBOS', string> = {
        REPROVADO_NOTA: 'Rendimento',
        REPROVADO_FALTA: 'Faltas',
        REPROVADO_AMBOS: 'Nota e Faltas'
      };

      const extrairFreqAlunoDoc = (al: any): string => {
        const raw =
          al?.presenca_anual ??
          al?.presenca ??
          al?.frequencia_atual?.valor ??
          al?.frequencia_atual ??
          al?.frequencia ??
          '';
        const str = String(raw || '').trim();
        if (!str) return '';
        return str.includes('%') ? str : `${str}%`;
      };

      const extrairDiscsVermelhasAlunoDoc = (al: any): string[] => {
        const fn = al?.fechamento_notas;
        if (!fn || typeof fn !== 'object') return [];
        const periodoObj = fn.FINAL || fn['4B'] || fn['3B'] || null;
        const discs = periodoObj?.disciplinas;
        if (!discs || typeof discs !== 'object') return [];
        const out: string[] = [];
        Object.entries<any>(discs).forEach(([nomeDisc, info]) => {
          const nota = info?.nota ?? info?.media ?? info?.valor;
          const num = nota !== null && nota !== undefined && nota !== '' ? Number(String(nota).replace(',', '.')) : NaN;
          if ((!Number.isNaN(num) && num < 5) || info?.abaixoBasico === true) {
            out.push(!Number.isNaN(num) ? `${nomeDisc} (${num.toFixed(1)})` : `${nomeDisc} (I)`);
          }
        });
        return out;
      };

      const matchedEntryKeys = new Set<string>();
      const retidos: any[] = [];
      let totalComDecisaoFinal = 0;
      let totalAprovadosFinal = 0;
      let totalTransferidosFinal = 0;
      let totalPendentesFinal = 0;

      for (const al of todosAlunos) {
        const raStr = String(al?.ra || al?.id || '').trim();
        const raClean = raStr.replace(/\D/g, '');
        const normNome = normalizarTextoComparacao(al?.nome || '');
        const normTurma = normalizarTextoComparacao(al?.turma || '');

        const histAno =
          al?.conselhos_finais_historico &&
          typeof al.conselhos_finais_historico === 'object' &&
          (al.conselhos_finais_historico[String(anoAlvo)] || al.conselhos_finais_historico[anoAlvo]);

        const directCf =
          al?.conselho_final && Number(al.conselho_final.anoLetivo) === anoAlvo ? al.conselho_final : null;

        const fromDb =
          (raClean ? byRa.get(raClean) : null) ||
          (normTurma && normNome ? byTurmaNome.get(`${normTurma}|${normNome}`) : null) ||
          (normNome ? byNome.get(normNome) : null);

        if (fromDb) {
          matchedEntryKeys.add(fromDb.entryKey);
        }

        const candidate: any =
          [fromDb, histAno, directCf].find(
            (c) => c && c.resultadoFinal && String(c.resultadoFinal).toUpperCase() !== 'PENDENTE'
          ) ||
          fromDb ||
          histAno ||
          directCf ||
          null;

        if (!candidate) continue;

        const resFinal = String(candidate.resultadoFinal || 'PENDENTE').toUpperCase().trim();
        if (resFinal === 'PENDENTE') {
          totalPendentesFinal++;
          continue;
        }

        totalComDecisaoFinal++;
        if (resFinal === 'APROVADO' || resFinal === 'APROVADO_CONSELHO') {
          totalAprovadosFinal++;
          continue;
        }
        if (resFinal === 'TRANSFERIDO_BAIXA') {
          totalTransferidosFinal++;
          continue;
        }

        if (!isResultadoRetido(resFinal)) continue;

        const tipoRetencao = classificarTipoRetencao(resFinal);
        const turmaOrigem = String(
          candidate.turmaOrigem || fromDb?.turmaOrigem || al?.turma || 'SEM TURMA'
        ).trim();
        const segInferido =
          inferirSegmentoPorTurmaBackend(turmaOrigem) || String(al?.segmento || '').trim() || '—';
        const tutorAtual = String(
          al?.tutor || al?.[`tutor_${anoAlvo}`] || al?.tutor_2027 || al?.tutor_2026 || ''
        ).trim();
        const freqFinal =
          fromDb?.freqAnualStr ||
          (fromDb?.freqAnualNum !== null && fromDb?.freqAnualNum !== undefined
            ? `${fromDb.freqAnualNum.toFixed(1)}%`
            : '') ||
          extrairFreqAlunoDoc(al);
        const discsVerm =
          fromDb?.disciplinasVermelhas && fromDb.disciplinasVermelhas.length > 0
            ? fromDb.disciplinasVermelhas
            : extrairDiscsVermelhasAlunoDoc(al);

        retidos.push({
          ra: raStr,
          nome: String(al?.nome || fromDb?.nome || 'ESTUDANTE').trim().toUpperCase(),
          turmaOrigem,
          segmento: segInferido,
          tutor: tutorAtual || 'Sem Tutor',
          resultadoFinal: tipoRetencao,
          resultadoFinalLabel:
            (RESULTADO_FINAL_LABELS as Record<string, string>)[tipoRetencao] || tipoRetencao,
          motivoCurto: motivoCurtoMap[tipoRetencao],
          turmaAnoSeguinte: String(candidate.turmaAnoSeguinte || al?.turma_ano_seguinte || '').trim(),
          parecer: String(candidate.parecer || '').trim(),
          frequencia: freqFinal || '—',
          mediaGlobal: fromDb?.mediaGlobal ?? null,
          disciplinasVermelhas: discsVerm,
          statusAtual: String(al?.status || 'ativo').trim(),
          atualizadoPor: String(candidate.atualizadoPor || ''),
          atualizadoEm: String(candidate.atualizadoEm || ''),
          possuiDossie: Boolean(raStr)
        });
      }

      // Incluir quaisquer retidos presentes nos documentos do Conselho Final que não estavam pareados em alunos
      for (const entry of entradasConselho) {
        if (matchedEntryKeys.has(entry.entryKey)) continue;
        const resFinal = entry.resultadoFinal;
        if (resFinal === 'PENDENTE') {
          totalPendentesFinal++;
          continue;
        }
        totalComDecisaoFinal++;
        if (resFinal === 'APROVADO' || resFinal === 'APROVADO_CONSELHO') {
          totalAprovadosFinal++;
          continue;
        }
        if (resFinal === 'TRANSFERIDO_BAIXA') {
          totalTransferidosFinal++;
          continue;
        }
        if (!isResultadoRetido(resFinal)) continue;

        const tipoRetencao = classificarTipoRetencao(resFinal);
        retidos.push({
          ra: entry.ra || '',
          nome: entry.nome.toUpperCase(),
          turmaOrigem: entry.turmaOrigem || 'SEM TURMA',
          segmento: inferirSegmentoPorTurmaBackend(entry.turmaOrigem) || '—',
          tutor: '—',
          resultadoFinal: tipoRetencao,
          resultadoFinalLabel:
            (RESULTADO_FINAL_LABELS as Record<string, string>)[tipoRetencao] || tipoRetencao,
          motivoCurto: motivoCurtoMap[tipoRetencao],
          turmaAnoSeguinte: entry.turmaAnoSeguinte,
          parecer: entry.parecer,
          frequencia:
            entry.freqAnualStr ||
            (entry.freqAnualNum !== null ? `${entry.freqAnualNum.toFixed(1)}%` : '—'),
          mediaGlobal: entry.mediaGlobal,
          disciplinasVermelhas: entry.disciplinasVermelhas,
          statusAtual: 'Conselho Final',
          atualizadoPor: entry.atualizadoPor,
          atualizadoEm: entry.atualizadoEm,
          possuiDossie: Boolean(entry.ra)
        });
      }

      // Ordenação pedagógica: 6º->9º EF, 1ª->3ª EM, depois nome A-Z
      const pesoTurma = (t: string): [number, number, string] => {
        const up = String(t || '').toUpperCase();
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
        if (pa[2] !== pb[2]) return pa[2].localeCompare(pb[2], 'pt-BR');
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });

      let porNota = 0;
      let porFalta = 0;
      let porAmbos = 0;
      const porTurmaMap = new Map<
        string,
        { turma: string; total: number; porNota: number; porFalta: number; porAmbos: number }
      >();

      for (const r of retidos) {
        if (r.resultadoFinal === 'REPROVADO_NOTA') porNota++;
        else if (r.resultadoFinal === 'REPROVADO_FALTA') porFalta++;
        else porAmbos++;

        const cur = porTurmaMap.get(r.turmaOrigem) || {
          turma: r.turmaOrigem,
          total: 0,
          porNota: 0,
          porFalta: 0,
          porAmbos: 0
        };
        cur.total++;
        if (r.resultadoFinal === 'REPROVADO_NOTA') cur.porNota++;
        else if (r.resultadoFinal === 'REPROVADO_FALTA') cur.porFalta++;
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
    } catch (err: any) {
      console.error('[API BI Retidos Conselho Final] Erro:', err);
      res.status(500).json({ error: 'Erro ao gerar lista de retidos dos conselhos finais.', details: err.message });
    }
  });

  // GET: Prévia segura da Virada de Ano Letivo (somente DIRETOR)
  app.get('/api/admin/virada-ano-preview', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const db = await getDatabase();
      const cfg = await obterAnoLetivoConfigServer(db);
      const anoAtual = cfg.anoLetivo;
      const anoNovo = anoAtual + 1;

      const alunos = await db.collection('alunos').find({}).toArray();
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
        if (destino.origemDestino === 'CONSELHO_FINAL') {
          alunosComConselhoFinal++;
        } else {
          alunosFallbackPromocao++;
        }
        if (destino.status === 'inativo') {
          alunosEgressos++;
        }
      }

      const muralCol = db.collection(resolveCollectionName('mural_recados'));
      const muralArquivadasExcluir = await muralCol.countDocuments({
        $or: [{ arquivado: true }, { arquivado: 'true' }, { status: 'arquivado' }, { status: 'ARQUIVADO' }]
      });

      const taskFilterDone = {
        $or: [
          { concluido: true },
          { concluido: 'true' },
          { concluida: true },
          { concluida: 'true' },
          { status: { $in: ['concluido', 'concluida', 'CONCLUIDO', 'CONCLUIDA'] } },
          { 'concluidaPor.0': { $exists: true } },
          { 'concluidoPor.0': { $exists: true } }
        ]
      };
      const tarefasEquipeDone = await db.collection(resolveCollectionName('rotina_equipe')).countDocuments(taskFilterDone);
      const rotinaPdcaDone = await db.collection(resolveCollectionName('rotina_pdca')).countDocuments(taskFilterDone);
      const eventosDone = await db.collection(resolveCollectionName('eventos')).countDocuments({
        $or: [
          { concluido: true },
          { concluido: 'true' },
          { status: { $in: ['concluido', 'concluida', 'CONCLUIDO', 'CONCLUIDA'] } }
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
    } catch (err: any) {
      console.error('[API Virada Ano Preview] Erro:', err);
      res.status(500).json({ error: 'Erro ao calcular prévia da Virada de Ano.', details: err.message });
    }
  });

  // POST: Executar Virada de Ano Letivo Completa (somente DIRETOR, após Backup no cliente)
  app.post('/api/admin/virada-ano-letivo', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const { confirmacao, backupConfirmado } = req.body || {};
      if (String(confirmacao || '').trim().toUpperCase() !== 'VIRADA DE ANO') {
        return res.status(400).json({ error: 'Frase de confirmação inválida. Digite exatamente VIRADA DE ANO.' });
      }
      if (!backupConfirmado) {
        return res.status(400).json({
          error: 'O backup integral do banco precisa ser gerado antes de executar a Virada de Ano.'
        });
      }

      const db = await getDatabase();
      const nowIso = new Date().toISOString();
      const cfg = await obterAnoLetivoConfigServer(db);
      const anoAtual = cfg.anoLetivo;
      const anoNovo = anoAtual + 1;
      const userNome = user.nome || user.email || 'DIRETOR';

      // 1. Buscar todos os alunos antes da limpeza e resolver destinos pelo Conselho Final
      const alunosCol = db.collection('alunos');
      const todosAlunos = await alunosCol.find({}).toArray();
      const { resolverParaAluno } = await construirMapaDestinoConselhoFinal(db, anoAtual);

      const idsNaoAtivos: any[] = [];
      const alunosNaoAtivosDocs: any[] = [];
      const bulkAlunosOps: any[] = [];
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
        if (destino.origemDestino === 'CONSELHO_FINAL') {
          alunosPromovidosConselho++;
        } else {
          alunosPromovidosFallback++;
        }
        if (destino.status === 'inativo') {
          alunosEgressos++;
        }

        // Preserva histórico de frequência e atrasos do ano que se encerra dentro do documento sem contaminar o novo ano
        const historicoFreqAnos =
          al.historico_frequencia_anos && typeof al.historico_frequencia_anos === 'object'
            ? { ...al.historico_frequencia_anos }
            : {};
        if (al.presenca_anual || al.presenca_atual || al.frequencia_atual || al.atrasos) {
          historicoFreqAnos[String(anoAtual)] = {
            anoLetivo: anoAtual,
            turma: String(al.turma || ''),
            presenca_anual: al.presenca_anual || al.presenca_atual || al.presenca || '',
            frequencia_atual: al.frequencia_atual || null,
            atrasos: Number(al.atrasos) || 0,
            encerradoEm: nowIso
          };
        }

        // Garante que o parecer individual do Conselho Final fique guardado no histórico interanual
        const historicoCf =
          al.conselhos_finais_historico && typeof al.conselhos_finais_historico === 'object'
            ? { ...al.conselhos_finais_historico }
            : {};
        if (delibCf && !historicoCf[String(anoAtual)]) {
          historicoCf[String(anoAtual)] = {
            anoLetivo: anoAtual,
            turmaOrigem: delibCf.turmaOrigem || String(al.turma || ''),
            statusEncaminhamento: delibCf.statusEncaminhamento || 'PENDENTE',
            statusEncaminhamentoLabel: delibCf.statusEncaminhamentoLabel || delibCf.statusEncaminhamento || 'Pendente',
            resultadoFinal: delibCf.resultadoFinal || 'PENDENTE',
            resultadoFinalLabel: delibCf.resultadoFinalLabel || delibCf.resultadoFinal || 'Pendente',
            turmaAnoSeguinte: delibCf.turmaAnoSeguinte || destino.turma,
            parecer: delibCf.parecer || '',
            atualizadoPor: delibCf.atualizadoPor || userNome,
            atualizadoEm: delibCf.atualizadoEm || nowIso
          };
        } else if (al.conselho_final && Number(al.conselho_final.anoLetivo) === anoAtual && !historicoCf[String(anoAtual)]) {
          historicoCf[String(anoAtual)] = al.conselho_final;
        }

        // Marca ocorrências/ações embutidas no aluno como encerradas na virada (mantidas no dossiê, ignoradas nas métricas operacionais do ano novo)
        const marcarArrayEncerrado = (arr: any) =>
          Array.isArray(arr)
            ? arr.map((item: any) =>
                item && typeof item === 'object' && !item.encerradoNaVirada && !(Number(item.anoLetivoRegistro) >= anoNovo)
                  ? { ...item, encerradoNaVirada: true, anoLetivoRegistro: Number(item.anoLetivoRegistro) || anoAtual }
                  : item
              )
            : arr;

        // Atualiza turma do ano novo e limpa SOMENTE notas, eletivas, clubes, tutor e contadores vigentes de frequência/atraso do ano encerrado
        // Preserva: AEE, recomposição, projeto de vida, protagonismo, evolução, pareceres do conselho final, contatos e histórico de dossiê
        const updateSet: Record<string, any> = {
          turma: destino.turma,
          ...(destino.segmento ? { segmento: destino.segmento } : {}),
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
          situacao_final_ano: '',
          turma_ano_seguinte: '',
          // 2. Limpar Eletivas
          eletivas: '',
          eletiva: '',
          eletiva_1_2026: '',
          eletiva_2_sem: '',
          eletiva_1: '',
          eletiva1: '',
          eletiva_2026: '',
          disciplinaEletiva: '',
          // 3. Limpar Clubes
          clube: '',
          clube_juvenil: '',
          clubes: '',
          clubeJuvenil: '',
          clube_2026: '',
          // 4. Limpar Tutor
          tutor: '',
          tutor_2026: '',
          tutor_2027: '',
          tutor_pei: '',
          tutoria: '',
          tutor2026: '',
          professorTutor: '',
          // 5. Zerar frequência, faltas consecutivas e alertas vigentes para o novo ano letivo (histórico preservado em historico_frequencia_anos)
          presenca_anual: '',
          presenca_26_06: '',
          presenca_15_06: '',
          presenca_1_sem: '',
          presenca_2_sem: '',
          presenca_atual: '',
          presenca_anterior: '',
          presenca: '',
          frequencia: '',
          freq_sed: '',
          sed_frequencia: '',
          frequenciaAnual: '',
          frequencia_atual: null,
          frequencia_anterior: null,
          frequencia_ajustada_direcao: false,
          motivo_ajuste_frequencia: '',
          justificativa_ajuste_frequencia: '',
          ultima_atualizacao_freq: '',
          data_atualizacao_sed: '',
          ultima_auditoria_sed: '',
          data_auditoria_sed: '',
          dataAuditoriaFreq: '',
          dataAtualizacaoFreq: '',
          ultima_atualizacao_notas: '',
          dias_seguidos_faltando: 0,
          dias_seguidos_presente: 0,
          faltasConsecutivas: 0,
          faltas_consecutivas: 0,
          parou_de_faltar: false,
          continua_faltando: false,
          tendencia_frequencia_status: '',
          ciencia_faltas_consecutivas_data: '',
          termo_ciencia_faltas_emitido: false,
          historico_presenca: [],
          atrasos: 0,
          totalAtrasos: 0,
          total_atrasos: 0,
          sla_busca_ativa: '',
          busca_ativa_status: '',
          ultimo_contato_ba: '',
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

      // 2. Deletar todos os alunos cujo status não seja ativo (incluindo fotos e todos os registros vinculados)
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

      // 3. Aplicar promoções e limpeza nos alunos ativos restantes
      if (bulkAlunosOps.length > 0) {
        await alunosCol.bulkWrite(bulkAlunosOps, { ordered: false });
      }

      // 4. Deletar todas as mensagens arquivadas do Mural
      const muralCol = db.collection(resolveCollectionName('mural_recados'));
      const delMuralRes = await muralCol.deleteMany({
        $or: [{ arquivado: true }, { arquivado: 'true' }, { status: 'arquivado' }, { status: 'ARQUIVADO' }]
      });
      const muralArquivadasDeletadas = delMuralRes.deletedCount || 0;

      // 5. Deletar todas as tarefas já cumpridas (rotina_equipe/tarefas_equipe, rotina_pdca e eventos concluídos)
      const taskFilterDone = {
        $or: [
          { concluido: true },
          { concluido: 'true' },
          { concluida: true },
          { concluida: 'true' },
          { status: { $in: ['concluido', 'concluida', 'CONCLUIDO', 'CONCLUIDA'] } },
          { 'concluidaPor.0': { $exists: true } },
          { 'concluidoPor.0': { $exists: true } }
        ]
      };
      const tarefasEquipeCol = db.collection(resolveCollectionName('rotina_equipe'));
      const rotinaPdcaCol = db.collection(resolveCollectionName('rotina_pdca'));
      const eventosCol = db.collection(resolveCollectionName('eventos'));

      const delTarefasEquipe = await tarefasEquipeCol.deleteMany(taskFilterDone);
      const delRotinaPdca = await rotinaPdcaCol.deleteMany(taskFilterDone);
      const delEventosDone = await eventosCol.deleteMany({
        $or: [
          { concluido: true },
          { concluido: 'true' },
          { status: { $in: ['concluido', 'concluida', 'CONCLUIDO', 'CONCLUIDA'] } }
        ]
      });
      const tarefasCumpridasDeletadas =
        (delTarefasEquipe.deletedCount || 0) +
        (delRotinaPdca.deletedCount || 0) +
        (delEventosDone.deletedCount || 0);

      // 6. Marcar como encerrados todos os registros operacionais de <= anoAtual para que NADA do ano anterior continue sendo considerado no ano novo
      const cutoffSet = {
        $set: {
          encerradoNaVirada: true,
          anoLetivoRegistro: anoAtual,
          anoCorteVigencia: anoNovo
        }
      };
      const cutoffFilter = {
        encerradoNaVirada: { $ne: true },
        'mentoriaMetadata.ano': { $ne: String(anoNovo) },
        $or: [
          { anoLetivo: { $lte: anoAtual } },
          { anoLetivo: { $lte: String(anoAtual) } },
          { anoLetivo: { $exists: false } },
          { anoLetivo: null },
          { data: { $lt: `${anoNovo}-01-01` } }
        ]
      };

      const colecoesOperacionaisAno = [
        'ocorrencias',
        'busca_ativa',
        'frequencia_diaria',
        'notificacoes_tutor',
        'auditoria_frequencia',
        'substituicoes_diarias',
        'substituicoes_pei',
        'atas_escolares',
        'historico_atrasos',
        'professores_anotacoes',
        'fechamento_notas',
        'guias_aprendizagem'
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

      // Encerrar recados restantes do mural de <= anoAtual e eventos/tarefas pontuais de <= anoAtual
      const upMural = await muralCol.updateMany(cutoffFilter, cutoffSet);
      registrosOperacionaisEncerrados += upMural.modifiedCount || 0;

      // Eventos anteriores ao ano novo (ex.: 2026-*) não são considerados no ano novo, mas eventos já agendados para >= anoNovo ficam ativos
      const upEventos = await eventosCol.updateMany(
        {
          encerradoNaVirada: { $ne: true },
          data: { $lt: `${anoNovo}-01-01` }
        },
        cutoffSet
      );
      registrosOperacionaisEncerrados += upEventos.modifiedCount || 0;

      // Tarefas pontuais pendentes do ano anterior são encerradas para não gerarem falsos atrasos no ano novo (rotinas recorrentes permanecem ativas)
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

      // 7. Atualizar o Ano Letivo Vigente em config_escola e garantir bimestres base do novo ano (sem id/_id conflituoso)
      const colConfigEscola = db.collection(resolveCollectionName('config_escola'));
      await colConfigEscola.updateOne(
        { $or: [{ id: 'ano_letivo_vigente' }, { docId: 'ano_letivo_vigente' }] },
        {
          $set: {
            id: 'ano_letivo_vigente',
            docId: 'ano_letivo_vigente',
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
          'config_escola',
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
        'alunos',
        'mural_recados',
        'tarefas_equipe',
        'rotina_pdca',
        'agenda_eventos',
        'ocorrencias',
        'busca_ativa',
        'frequencia_diaria',
        'notificacoes_tutor',
        'substituicoes_diarias',
        'config_escola'
      ];
      colecoesVirada.forEach((col) => {
        invalidateCollectionCache(col);
        emitRealtimeChange(col, undefined, 'batch');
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
    } catch (err: any) {
      console.error('[API Virada de Ano] Erro fatal na virada:', err);
      res.status(500).json({ error: 'Erro ao executar a Virada de Ano Letivo.', details: err.message });
    }
  });

  async function limparDadosVinculadosAlunosExcluidos(db: any, alunosExcluidos: any[]): Promise<{
    fotosRemovidas: number;
    registrosVinculadosRemovidos: number;
  }> {
    if (!Array.isArray(alunosExcluidos) || alunosExcluidos.length === 0) {
      return { fotosRemovidas: 0, registrosVinculadosRemovidos: 0 };
    }

    let fotosRemovidas = 0;
    const raSet = new Set<string>();
    for (const al of alunosExcluidos) {
      if (al?.foto && String(al.foto).trim().length > 0) {
        fotosRemovidas++;
      }
      const candidates = [al?.ra, al?.id, al?._id ? String(al._id) : ''];
      for (const c of candidates) {
        const s = String(c || '').trim();
        if (!s) continue;
        raSet.add(s);
        raSet.add(s.toUpperCase());
        const digits = s.replace(/\D/g, '');
        if (digits.length >= 5) {
          raSet.add(digits);
          const semZero = digits.replace(/^0+/, '');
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
      'ocorrencias',
      'busca_ativa',
      'notificacoes_tutor',
      'historico_atrasos',
      'auditoria_frequencia'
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
          emitRealtimeChange(resolved, undefined, 'batch');
        }
      } catch {
        // coleção ausente/vazia
      }
    }

    const colecoesAee = [
      'aee_paee',
      'aee_acolhimento',
      'aee_relatorio_bimestral',
      'aee_estudo_caso',
      'aee_pei',
      'pei_documentos'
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
          emitRealtimeChange(colNome, undefined, 'batch');
        }
      } catch {
        // coleção ausente/vazia
      }
    }

    return { fotosRemovidas, registrosVinculadosRemovidos };
  }

  // GET: Prévia segura da exclusão de alunos não ativos (somente DIRETOR)
  app.get('/api/admin/alunos-nao-ativos-preview', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const db = await getDatabase();
      const alunos = await db
        .collection('alunos')
        .find({}, { projection: { _id: 1, ra: 1, foto: 1, status: 1, situacao: 1, situacaoMatricula: 1, situacao_matricula: 1, status_aluno: 1, situacao_aluno: 1 } })
        .toArray();

      let ativos = 0;
      let naoAtivos = 0;
      let fotosRemover = 0;
      const porStatus: Record<string, number> = {};

      for (const al of alunos) {
        if (isAlunoAtivoBackend(al)) {
          ativos++;
        } else {
          naoAtivos++;
          if (al.foto && String(al.foto).trim().length > 0) {
            fotosRemover++;
          }
          const stLabel = String(
            al.status ?? al.situacao ?? al.situacaoMatricula ?? al.situacao_matricula ?? al.status_aluno ?? al.situacao_aluno ?? 'INATIVO'
          ).trim().toUpperCase() || 'INATIVO';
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
    } catch (err: any) {
      console.error('[API Excluir Não Ativos Preview] Erro:', err);
      res.status(500).json({ error: 'Erro ao calcular prévia de alunos não ativos.' });
    }
  });

  // POST: Excluir definitivamente todos os alunos não ativos (dados, fotos e registros vinculados) - somente DIRETOR
  app.post('/api/admin/excluir-alunos-nao-ativos', async (req, res) => {
    try {
      const user = await requireDiretorUser(req, res);
      if (!user) return;

      const confirmacaoRaw = req.body?.confirmacao;
      if (typeof confirmacaoRaw !== 'string' || confirmacaoRaw.trim().toUpperCase() !== 'CONFIRMAR') {
        return res.status(400).json({ error: 'Frase de confirmação inválida. Digite exatamente CONFIRMAR.' });
      }

      const db = await getDatabase();
      const alunosCol = db.collection('alunos');
      const alunos = await alunosCol
        .find({}, { projection: { _id: 1, id: 1, ra: 1, foto: 1, status: 1, situacao: 1, situacaoMatricula: 1, situacao_matricula: 1, status_aluno: 1, situacao_aluno: 1 } })
        .toArray();

      const idsParaExcluir: any[] = [];
      const alunosExcluidosDocs: any[] = [];
      const porStatus: Record<string, number> = {};
      let ativosMantidos = 0;

      for (const al of alunos) {
        if (isAlunoAtivoBackend(al)) {
          ativosMantidos++;
        } else {
          idsParaExcluir.push(al._id);
          alunosExcluidosDocs.push(al);
          const stLabel = String(
            al.status ?? al.situacao ?? al.situacaoMatricula ?? al.situacao_matricula ?? al.status_aluno ?? al.situacao_aluno ?? 'INATIVO'
          ).trim().toUpperCase() || 'INATIVO';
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

      invalidateCollectionCache('alunos');
      emitRealtimeChange('alunos', undefined, 'batch');

      res.json({
        sucesso: true,
        excluidos,
        fotosRemovidas,
        registrosVinculadosRemovidos,
        ativosMantidos,
        porStatus
      });
    } catch (err: any) {
      console.error('[API Excluir Não Ativos] Erro:', err);
      res.status(500).json({ error: 'Erro ao excluir alunos não ativos.' });
    }
  });

  // Salvar Frequências Processadas em Lote no Banco (Suporta Multi-Turmas e Flags de Tendência)
  app.post('/api/frequencia-sed/salvar-lote', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para gravar frequência SED no banco.' });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Perfil real "${realUser.realRole}" não tem permissão para gravar frequência SED em lote.`
        });
      }

      const { turma, mes, anoLetivo, totalAulasDadas, alunos, turmas, usuarioEmissor } = req.body;

      const db = await getDatabase();
      const cfgAnoFreqSed = await obterAnoLetivoConfigServer(db);
      const anoVigFreqSed = cfgAnoFreqSed.anoLetivo;

      // Unifica lista de turmas para salvar em lote
      const listaTurmasParaSalvar: {
        turma: string;
        mes: string;
        anoLetivo: number;
        totalAulasDadas: number;
        alunos: any[];
      }[] = [];

      if (Array.isArray(turmas) && turmas.length > 0) {
        turmas.forEach((t: any) => {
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
          turma: turma || '',
          mes: mes || 'Geral',
          anoLetivo: anoLetivo || anoVigFreqSed,
          totalAulasDadas: totalAulasDadas || 0,
          alunos
        });
      } else {
        return res.status(400).json({ error: 'Nenhum estudante ou turma fornecido para salvar.' });
      }

      const colAlunos = db.collection('alunos');

      let atualizadosCount = 0;
      let errosCount = 0;
      let pararamDeFaltarCount = 0;
      let continuamFaltandoCount = 0;
      const dataHoraIso = new Date().toISOString();

      for (const tItem of listaTurmasParaSalvar) {
        for (const a of tItem.alunos) {
          const raClean = normalizarRaSED(a.ra).raLimpo;
          if (!raClean) continue;

          const tendStatus = a.tendenciaRecente?.status || 'OSCILANTE';
          const isParou = tendStatus === 'PAROU_DE_FALTAR';
          const isContinua = tendStatus === 'CONTINUA_FALTANDO';

          if (isParou) pararamDeFaltarCount++;
          if (isContinua) continuamFaltandoCount++;

          const updatePayload: Record<string, any> = {
            presenca_anual: `${a.pctPresenca}%`,
            frequencia_atual: `${a.pctPresenca}%`,
            presenca: `${a.pctPresenca}%`,
            total_faltas: a.totalFaltas,
            aulas_dadas_apuradas: tItem.totalAulasDadas,
            ultima_auditoria_frequencia: dataHoraIso,
            frequencia_sed_status: a.situacaoFrequencia,
            // NOVOS CAMPOS PEDAGÓGICOS: DETECÇÃO DE FREQUÊNCIA ATIVA / RETOMADA
            tendencia_frequencia_status: tendStatus,
            tendencia_frequencia_label: a.tendenciaRecente?.label || '',
            tendencia_frequencia_desc: a.tendenciaRecente?.descricao || '',
            parou_de_faltar: isParou,
            continua_faltando: isContinua,
            pct_recente: a.tendenciaRecente?.pctRecente ?? 100,
            dias_seguidos_presente: a.tendenciaRecente?.diasSeguidosPresente ?? 0,
            dias_seguidos_faltando: a.tendenciaRecente?.diasSeguidosFaltando ?? 0,
            ultima_presenca_dia: a.tendenciaRecente?.ultimaPresencaDia ?? null
          };

          const chaveHistorico = `historico_frequencia_diaria.${tItem.anoLetivo || anoVigFreqSed}_${tItem.mes || 'MES'}`;
          updatePayload[chaveHistorico] = {
            mes: tItem.mes || 'Geral',
            ano: tItem.anoLetivo || anoVigFreqSed,
            turma: tItem.turma || '',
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
                { ra: { $regex: new RegExp(raClean, 'i') } },
                { nome: { $regex: new RegExp(`^${a.nome.trim()}$`, 'i') } }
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

      // Registro do Log de Auditoria
      try {
        await db.collection('auditoria_frequencia').insertOne({
          tipo: 'IMPORTACAO_SED_DIARIA_LOTE',
          totalTurmas: listaTurmasParaSalvar.length,
          turmas: listaTurmasParaSalvar.map(t => t.turma),
          mes: listaTurmasParaSalvar[0]?.mes || 'Geral',
          anoLetivo: listaTurmasParaSalvar[0]?.anoLetivo || anoVigFreqSed,
          totalEstudantesAtualizados: atualizadosCount,
          pararamDeFaltarCount,
          continuamFaltandoCount,
          emissor: usuarioEmissor || 'Secretaria Escolar',
          dataHora: dataHoraIso
        });
      } catch (logErr) {}

      invalidateCollectionCache('alunos');
      invalidateCollectionCache('auditoria_frequencia');
      emitRealtimeChange('alunos', undefined, 'batch');
      emitRealtimeChange('auditoria_frequencia', undefined, 'add');

      res.json({
        sucesso: true,
        mensagem: `${atualizadosCount} estudantes atualizados com sucesso em ${listaTurmasParaSalvar.length} turma(s)!`,
        atualizadosCount,
        errosCount,
        pararamDeFaltarCount,
        continuamFaltandoCount
      });
    } catch (err: any) {
      console.error('[API Frequência SED] Erro ao salvar lote:', err);
      res.status(500).json({ error: 'Erro ao salvar frequências no banco.', details: err.message });
    }
  });

  // ==========================================
  // ROTA DE IA: GERADOR DE MENSAGEM INDIVIDUALIZADA DE BUSCA ATIVA
  // FUNDAMENTAÇÃO: RESOLUÇÃO SEDUC Nº 39, DE 05-09-2023
  // ==========================================
  app.post('/api/ai/busca-ativa-mensagem', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para gerar mensagem de Busca Ativa.' });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'SECRETARIA'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: módulo restrito à Gestão Escolar e Secretaria.' });
      }
      const { aluno, contatosBa, ocorrenciasDossie, totalAtrasos, estagioDesejado } = req.body;

      if (!aluno || !aluno.nome) {
        return res.status(400).json({ error: 'Dados do estudante são obrigatórios para a análise individualizada.' });
      }

      const ai = getSharedGeminiClient();

      const nomeAluno = String(aluno.nome || '').toUpperCase();
      const turmaAluno = String(aluno.turma || aluno.serie || 'Não informada').toUpperCase();
      const raAluno = String(aluno.ra || '').trim();
      const freqAtual = aluno.frequencia_atual || aluno.presenca_anual || aluno.presenca_26_06 || 'Não informada';
      const freqAnterior = aluno.frequencia_anterior || aluno.presenca_anterior || 'Não informada';
      const atrasosCount = Number(totalAtrasos || 0);

      // Formatação cronológica dos contatos prévios de busca ativa
      const contatosFormatados = Array.isArray(contatosBa) && contatosBa.length > 0 ? contatosBa.map((c: any, idx: number) => {
        return `Tentativa ${idx + 1} (${c.data || 'Sem data'} - Canal: ${c.tipoContato || c.tipo || 'Geral'}): Status/Resposta: "${c.houveResposta || c.status || 'Sem status'}" | Detalhes: "${c.descricao || 'N/A'}"`;
      }).join('\n') : 'Nenhuma tentativa prévia de busca ativa registrada anteriormente.';

      // Formatação das anotações e ocorrências do dossiê (sem atrasos reais por categoria)
      const ocorrenciasFormatadas = Array.isArray(ocorrenciasDossie) && ocorrenciasDossie.length > 0 ? ocorrenciasDossie
        .filter((o: any) => !isCategoriaAtrasoEstrita(o))
        .slice(0, 20)
        .map((o: any, idx: number) => {
          const conviva = o.registradoConviva ? `[Registrado Conviva SP - Cód: ${o.codigoConviva || 'Sim'}]` : '';
          return `Anotação Dossiê ${idx + 1} (${o.data || 'Sem data'} - Tipo: ${o.tipo || 'Geral'} ${conviva}): "${o.descricao || 'Sem descrição'}"`;
        }).join('\n') : 'Nenhuma anotação prévia no dossiê do estudante.';

      const historicoAdicional = [
        aluno.reincidente ? 'Estudante com histórico de REINCIDÊNCIA em anos anteriores' : '',
        aluno.oficio ? `Possui registro de ofício: ${aluno.oficio}` : '',
        aluno.ficha_ct ? `Possui registro de FICAI / Conselho Tutelar: ${aluno.ficha_ct}` : '',
        aluno.acoes_2026 ? `Ações 2026 registradas: ${aluno.acoes_2026}` : '',
        aluno.acoes_2025 ? `Ações 2025 registradas: ${aluno.acoes_2025}` : '',
        aluno.evolucao ? `Evolução: ${aluno.evolucao}` : '',
        aluno.sla_busca_ativa ? `Status SLA de Busca Ativa atual: ${aluno.sla_busca_ativa}` : ''
      ].filter(Boolean).join(' | ');

      const systemInstruction = `
Você é o Assistente Especialista de Gestão Escolar e Busca Ativa da Escola Estadual Clóvis de Lucca (Rede Estadual de Ensino de São Paulo - SEDUC-SP).
Sua missão é formular uma mensagem oficial, individualizada, humanizada, formal, acolhedora e juridicamente precisa para ser enviada aos pais ou responsáveis legais do(a) estudante via WhatsApp institucional ou comunicado oficial escolar, rigorosamente fundamentada na Resolução SEDUC nº 39, de 05 de setembro de 2023 (que estabelece procedimentos para prevenção da evasão escolar e a Busca Ativa na rede pública estadual paulista).

DIRETRIZES DA RESOLUÇÃO SEDUC Nº 39/2023 E DO ESCALONAMENTO LEGAL:
A resolução define etapas progressivas e obrigatórias para a garantia do direito à educação:
1. ETAPA 1 (Contato Familiar & Acolhimento):
   - Aplicável quando o estudante inicia ausências consecutivas (a partir de 3 faltas) ou oscilações de frequência, e a escola ainda realizou poucas ou nenhuma tentativa de contato com a família.
   - Tom: Acolhedor, atento e colaborativo. A escola se coloca à disposição para entender o que está acontecendo e apoiar a família, lembrando que a frequência diária é fundamental para o desenvolvimento pedagógico.

2. ETAPA 2 (Convocação Formal & Advertência Legal):
   - Aplicável quando já houve contato anterior sem retorno efetivo ou reincidência de faltas não justificadas.
   - Tom: Firme, institucional e formal. Convoca o responsável para comparecer com urgência à unidade escolar. Cita o Art. 56 da Lei nº 8.069/1990 (ECA) e Art. 12 da LDB (Lei nº 9.394/1996), alertando sobre o dever legal da frequência.

3. ETAPA 3 (Notificação de Encaminhamento ao Conselho Tutelar por Excesso de Tentativas sem Retorno):
   - Aplicável quando há EXCESSO DE TENTATIVAS DE CONTATO SEM SUCESSO (múltiplos telefonemas não atendidos, mensagens sem resposta, recados ignorados ou promessas de comparecimento descumpridas) e/ou ausências não justificadas que ultrapassam 10% no bimestre escolar, esgotando os recursos pedagógicos da unidade.
   - Tom: Notificação oficial rigorosa. Informa formalmente aos responsáveis que, em virtude do esgotamento das vias escolares e do excesso de tentativas sem êxito, o caso do estudante está sendo formalmente encaminhado ao CONSELHO TUTELAR (Ficha FICAI / Notificação Oficial) para providências de proteção e responsabilização conforme a Resolução SEDUC nº 39/2023 e Art. 56 do ECA. Solicita o comparecimento imediato na escola antes do envio do relatório final aos órgãos.

4. ETAPA 4 (Pedido de Encaminhamento ao Ministério Público - Último Caso):
   - Aplicável como ÚLTIMO RECURSO, quando mesmo após notificação ao Conselho Tutelar, advertências formais e esgotamento completo de todas as instâncias protetivas e escolares, os responsáveis permanecem em omissão continuada, reiterada e grave, caracterizando risco de abandono escolar e violação dos deveres do poder familiar.
   - Tom: Notificação jurídica premonitória extrema. Comunica aos responsáveis que, diante da inércia e do descumprimento contínuo das obrigações legais de garantir a frequência escolar, o processo será submetido à PROMOTORIA DE JUSTIÇA DA INFÂNCIA E DA JUVENTUDE (MINISTÉRIO PÚBLICO DO ESTADO DE SÃO PAULO) para instauração de procedimento cabível por infração administrativa e eventual crime de abandono intelectual (Art. 246 do Código Penal e Art. 249 do ECA), resguardando o direito inalienável do jovem à educação.

REQUISITOS DA MENSAGEM:
- Formatação clara, pronta para colar no WhatsApp ou imprimir como comunicado. Use espaçamento entre parágrafos e emojis institucionais sóbrios (ex: 🏫, ⚠️, 📋).
- Nome da escola: Escola Estadual Clóvis de Lucca.
- Personalização total: Mencione explicitamente o nome do estudante, turma, e dados concretos (como número de tentativas prévias sem êxito ou frequência crítica), demonstrando que o caso foi examinado individualmente pela equipe de gestão.
- Finalização oficial: "Atenciosamente, Direção Escolar / Equipe de Mediação e Convivência Escolar - E.E. Clóvis de Lucca".

Retorne SEMPRE em formato JSON válido contendo exatamente as chaves:
{
  "mensagem": "texto da mensagem pronto para envio",
  "estagioIdentificado": "1_FAMILIAR" | "2_CONVOCACAO" | "3_CONSELHO_TUTELAR" | "4_MINISTERIO_PUBLICO",
  "tituloEstagio": "título descritivo do estágio",
  "baseLegal": "artigos e normas aplicadas (Resolução SEDUC 39/2023, ECA, LDB, etc.)",
  "diagnosticoResumido": "resumo pedagógico de 1 a 3 frases explicando o motivo da escolha deste estágio",
  "proximaAcaoSugerida": "orientação para a equipe gestora da escola caso não haja retorno em 48h a 72h"
}
`;

      const promptUser = `
Analise individualmente os dados deste estudante e gere a mensagem oficial de Busca Ativa aos responsáveis:

DADOS DO ESTUDANTE:
- Nome: ${nomeAluno}
- RA: ${raAluno}
- Turma: ${turmaAluno}
- Frequência Atual: ${freqAtual} (Frequência Anterior: ${freqAnterior})
- Total de Atrasos Acumulados no Dossiê: ${atrasosCount}
- Dados Históricos / Observações Especiais: ${historicoAdicional || 'Nenhuma ressalva anterior'}

HISTÓRICO DE TENTATIVAS DE CONTATO DE BUSCA ATIVA (Total: ${Array.isArray(contatosBa) ? contatosBa.length : 0}):
${contatosFormatados}

ANOTAÇÕES E OCORRÊNCIAS DO DOSSIÊ DO ESTUDANTE (Total relevantes: ${Array.isArray(ocorrenciasDossie) ? ocorrenciasDossie.length : 0}):
${ocorrenciasFormatadas}

DIRETRIZ DE ESTÁGIO:
${estagioDesejado && estagioDesejado !== 'auto' ? `O operador solicitou explicitamente o estágio: "${estagioDesejado}". Ajuste a mensagem para atender com precisão esta etapa.` : 'Identifique AUTOMATICAMENTE o estágio ideal conforme a Resolução SEDUC nº 39/2023, avaliando o excesso de contatos sem resposta, histórico de reincidência, gravidade das ausências e se já esgotou as instâncias escolares para Conselho Tutelar ou Ministério Público.'}
`;

      const modelosDisponiveis = sortCandidatesByHealth([
        { model: 'gemini-3.5-flash-lite' },
        { model: 'gemini-helium' }
      ]).map(c => c.model);
      let jsonResult: any;
      let sucesso = false;

      if (ai) {
        for (const modelo of modelosDisponiveis) {
          if (sucesso) break;
          try {
            const configPayload: any = {
              systemInstruction,
              responseMimeType: 'application/json'
            };
            const response = await ai.models.generateContent({
              model: modelo,
              contents: promptUser,
              config: configPayload
            });

          const responseText = response.text || '{}';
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
        } catch (callErr: any) {
          const isQuota = callErr.message?.includes('429') || callErr.message?.includes('quota') || callErr.status === 429 || callErr.message?.includes('RESOURCE_EXHAUSTED');
          if (isQuota) {
            console.info(`[API AI Busca Ativa] Cota temporária no modelo ${modelo}. Alternando para contingência...`);
          } else {
            console.warn(`[API AI Busca Ativa] Falha no modelo ${modelo}:`, callErr.message);
          }
        }
      }
    }

      // Se por alta demanda ou indisponibilidade temporária a IA não respondeu, utiliza o gerador pedagógico determinístico
      if (!sucesso || !jsonResult || !jsonResult.mensagem) {
        console.warn('[API AI Busca Ativa] Acionando gerador pedagógico de contingência baseado na Resolução SEDUC nº 39/2023');
        jsonResult = gerarMensagemFallbackSEDUC39(aluno, contatosBa, ocorrenciasDossie, atrasosCount, estagioDesejado);
      }

      res.json({
        success: true,
        data: jsonResult
      });
    } catch (err: any) {
      console.error('[API AI Busca Ativa] Erro crítico ao gerar mensagem:', err.message);
      // Fallback de segurança absoluto
      try {
        const fallback = gerarMensagemFallbackSEDUC39(req.body?.aluno || {}, req.body?.contatosBa || [], req.body?.ocorrenciasDossie || [], req.body?.totalAtrasos || 0, req.body?.estagioDesejado || 'auto');
        res.json({
          success: true,
          data: fallback
        });
      } catch (fErr: any) {
        res.status(500).json({
          error: 'Erro ao gerar mensagem individualizada com IA',
          details: err.message
        });
      }
    }
  });

  // ==========================================
  // ROTA DE IA: GERADOR DE PARECER PEDAGÓGICO DE 2 PARÁGRAFOS
  // ANALISA TODAS AS ABAS DO DOSSIÊ DO ESTUDANTE (EXCLUSIVO DIREÇÃO, VICE E CGPG)
  // ==========================================
  app.post('/api/ai/parecer-pedagogico', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para gerar parecer pedagógico.' });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: parecer pedagógico é exclusivo para Direção, Vice-Direção e CGPG.' });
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
        return res.status(400).json({ error: 'Dados do estudante são obrigatórios para a elaboração do parecer.' });
      }

      const ai = getSharedGeminiClient();

      const limparNomeAutorIA = (raw: any, item?: any): string => {
        const candid = [item?.autor_nome, item?.autor_criacao?.nome, raw, item?.usuario, item?.autor];
        for (const c of candid) {
          if (!c) continue;
          const limpo = String(c)
            .replace(/<[^>]*>/g, ' ')
            .replace(/\([^)]*\)/g, ' ')
            .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
            .replace(/\s*[-–|]+\s*$/g, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (limpo && !['USUARIO', 'USUÁRIO', 'GESTAO', 'GESTÃO'].includes(limpo.toUpperCase())) {
            return limpo;
          }
        }
        return 'Equipe Escolar';
      };

      const nomeAluno = String(aluno.nome || '').trim();
      const turmaAluno = String(aluno.turma || aluno.serie || 'Não informada').trim();
      const raAluno = String(aluno.ra || '').trim();
      const freqAtual = String(aluno.frequencia_atual || aluno.presenca_anual || aluno.presenca || 'Não informada').trim();
      const freqAnterior = String(aluno.frequencia_anterior || aluno.presenca_anterior || '').trim();
      const presenca1506 = String(aluno.presenca_15_06 || '').trim();
      const presenca2606 = String(aluno.presenca_26_06 || '').trim();
      const atrasosCount = Number(aluno.atrasos || 0);
      const tutor = String(aluno.tutor || aluno.tutor_2027 || aluno.tutor_2026 || '').trim() || 'Não informado';
      const clube = String(aluno.clube || '').trim() || 'Não informado';
      const eletiva = String(aluno.eletivas || aluno.eletiva || '').trim() || 'Não informada';
      const protagonismo = String(aluno.protagonismo || '').trim() || 'Não informado';
      const pv = String(aluno.projeto_vida_2026 || aluno.projeto_vida || aluno.pv || aluno.sonhos || '').trim() || 'Não informado';
      const recomposicao = aluno.recomposicao ? 'SIM (Participa do Projeto de Recomposição de Aprendizagem / Reforço Intensivo)' : 'NÃO';
      const aee = aluno.aee ? 'SIM (Estudante com Atendimento Educacional Especializado - AEE)' : 'NÃO';

      // 1. Processamento e Análise Profunda das Notas e Rendimento Escolar
      const bims = ['1B', '2B', '3B', '4B', 'FINAL'];
      const disciplinasAbaixo: { nome: string; nota: string | number; faltas: number }[] = [];
      const disciplinasAtencao: { nome: string; nota: string | number; faltas: number }[] = [];
      const disciplinasDestaque: { nome: string; nota: string | number; faltas: number }[] = [];
      const todasDisciplinasConsolidadas: Record<string, { nome: string; nota: any; faltas: number; notaNum: number | null }> = {};
      const mediasBimestraisValidas: number[] = [];
      let totalFaltasAcumuladas = 0;
      let mediaGeralConsolidada: number | string = '—';
      let notasTexto = '';

      if (fechamentoNotas && typeof fechamentoNotas === 'object') {
        const parts: string[] = [];
        for (const b of bims) {
          if (fechamentoNotas[b]) {
            const item = fechamentoNotas[b];
            if (item.mediaGeral !== undefined && item.mediaGeral !== null && !isNaN(Number(item.mediaGeral))) {
              if (b !== 'FINAL') mediasBimestraisValidas.push(Number(item.mediaGeral));
            }
            if (item.totalFaltas !== undefined && !isNaN(Number(item.totalFaltas))) {
              if (b === 'FINAL') {
                totalFaltasAcumuladas = Math.max(totalFaltasAcumuladas, Number(item.totalFaltas));
              } else {
                totalFaltasAcumuladas += Number(item.totalFaltas);
              }
            }

            let discStr = '';
            if (item.disciplinas && typeof item.disciplinas === 'object') {
              const discList = Object.entries(item.disciplinas)
                .map(([disc, dVal]: [string, any]) => {
                  let n: any = '—';
                  let f: any = '0F';
                  let isAbaixo = false;
                  let rawNotaNum: number | null = null;

                  if (typeof dVal === 'object' && dVal !== null) {
                    if (dVal.notaNum !== undefined && dVal.notaNum !== null) {
                      n = dVal.notaNum;
                      rawNotaNum = Number(dVal.notaNum);
                    } else if (dVal.mencaoNota !== undefined && dVal.mencaoNota !== null && dVal.mencaoNota !== '—') {
                      n = dVal.mencaoNota;
                      const parsed = parseFloat(String(dVal.mencaoNota).replace(',', '.'));
                      if (!isNaN(parsed)) rawNotaNum = parsed;
                    } else if (dVal.nota !== undefined && dVal.nota !== null) {
                      n = dVal.nota;
                      const parsed = parseFloat(String(dVal.nota).replace(',', '.'));
                      if (!isNaN(parsed)) rawNotaNum = parsed;
                    } else if (dVal.media !== undefined && dVal.media !== null) {
                      n = dVal.media;
                      const parsed = parseFloat(String(dVal.media).replace(',', '.'));
                      if (!isNaN(parsed)) rawNotaNum = parsed;
                    } else if (dVal.valor !== undefined && dVal.valor !== null) {
                      n = dVal.valor;
                      const parsed = parseFloat(String(dVal.valor).replace(',', '.'));
                      if (!isNaN(parsed)) rawNotaNum = parsed;
                    }

                    if (dVal.faltas !== undefined && dVal.faltas !== null) f = `${dVal.faltas}F`;
                    isAbaixo = Boolean(dVal.abaixoBasico || (rawNotaNum !== null && rawNotaNum < 5.0));
                  } else {
                    n = dVal;
                    const parsed = parseFloat(String(dVal).replace(',', '.'));
                    if (!isNaN(parsed)) rawNotaNum = parsed;
                    isAbaixo = rawNotaNum !== null && rawNotaNum < 5.0;
                  }

                  const nomeDisc = (typeof dVal === 'object' && dVal?.nome) ? dVal.nome : disc;
                  todasDisciplinasConsolidadas[nomeDisc] = {
                    nome: nomeDisc,
                    nota: n,
                    faltas: typeof dVal === 'object' && dVal?.faltas ? Number(dVal.faltas) : 0,
                    notaNum: rawNotaNum
                  };

                  if (isAbaixo && n !== '—') {
                    const existIdx = disciplinasAbaixo.findIndex(d => d.nome.toLowerCase() === nomeDisc.toLowerCase());
                    const entry = { nome: nomeDisc, nota: n, faltas: typeof dVal === 'object' && dVal?.faltas ? Number(dVal.faltas) : 0 };
                    if (existIdx >= 0) disciplinasAbaixo[existIdx] = entry;
                    else disciplinasAbaixo.push(entry);
                  } else if (rawNotaNum !== null && rawNotaNum >= 5.0 && rawNotaNum < 6.0) {
                    const existIdx = disciplinasAtencao.findIndex(d => d.nome.toLowerCase() === nomeDisc.toLowerCase());
                    const entry = { nome: nomeDisc, nota: n, faltas: typeof dVal === 'object' && dVal?.faltas ? Number(dVal.faltas) : 0 };
                    if (existIdx >= 0) disciplinasAtencao[existIdx] = entry;
                    else disciplinasAtencao.push(entry);
                  } else if (rawNotaNum !== null && rawNotaNum >= 7.0) {
                    const existIdx = disciplinasDestaque.findIndex(d => d.nome.toLowerCase() === nomeDisc.toLowerCase());
                    const entry = { nome: nomeDisc, nota: n, faltas: typeof dVal === 'object' && dVal?.faltas ? Number(dVal.faltas) : 0 };
                    if (existIdx >= 0) disciplinasDestaque[existIdx] = entry;
                    else disciplinasDestaque.push(entry);
                  }

                  return `${nomeDisc}: Nota ${n} (${f})`;
                })
                .join('; ');
              if (discList) discStr = `\n     Disciplinas: ${discList}`;
            }
            parts.push(`• ${b}: Média Geral ${item.mediaGeral !== undefined ? item.mediaGeral : '—'} | Faltas: ${item.totalFaltas || 0} | Situação: ${item.situacao || 'Regular'}${discStr}`);
          }
        }
        if (parts.length > 0) {
          notasTexto = parts.join('\n');
        }
      }

      if (mediasBimestraisValidas.length > 0) {
        mediaGeralConsolidada = (mediasBimestraisValidas.reduce((a, b) => a + b, 0) / mediasBimestraisValidas.length).toFixed(1);
      } else if (fechamentoNotas?.FINAL?.mediaGeral !== undefined) {
        mediaGeralConsolidada = Number(fechamentoNotas.FINAL.mediaGeral).toFixed(1);
      } else if (aluno.media_geral_calculada || aluno.media_geral || aluno.media) {
        mediaGeralConsolidada = String(aluno.media_geral_calculada || aluno.media_geral || aluno.media);
      }

      if (totalFaltasAcumuladas === 0 && (aluno.faltas_acumuladas || aluno.faltas || aluno.totalFaltas)) {
        totalFaltasAcumuladas = Number(aluno.faltas_acumuladas || aluno.faltas || aluno.totalFaltas);
      }

      if (!notasTexto && aluno.fechamento_notas) {
        notasTexto = typeof aluno.fechamento_notas === 'string' ? aluno.fechamento_notas : JSON.stringify(aluno.fechamento_notas, null, 2);
      }
      if (!notasTexto) {
        notasTexto = 'Rendimento escolar em acompanhamento contínuo / sem fechamentos bimestrais consolidados na SED.';
      }

      // 2. Consolidação e Categorização Profunda: CONVIVA SP, Busca Ativa e Ocorrências Pedagógicas (somente registros reais)
      const registrosEntradaRaw: any[] = Array.isArray(ocorrencias) ? [...ocorrencias] : [];
      if (Array.isArray(buscaAtivaRegistros)) {
        buscaAtivaRegistros.forEach((ba: any) => {
          const exists = registrosEntradaRaw.some(r =>
            (ba.id && r.id === ba.id) ||
            (String(r.data || '').slice(0, 10) === String(ba.data || '').slice(0, 10) &&
              String(r.descricao || '').trim() === String(ba.descricao || '').trim())
          );
          if (!exists) registrosEntradaRaw.push({ ...ba, origem: 'BUSCA_ATIVA' });
        });
      }
      const registrosEntrada = registrosEntradaRaw.filter((o: any) => !isRegistroAutomaticoDossieDoc(o));

      const listaConviva: any[] = [];
      const listaBuscaAtiva: any[] = [];
      const listaOcorrencias: any[] = [];

      registrosEntrada.slice(0, 60).forEach((o: any) => {
        const tipoUp = String(o.tipo || o.tipoContato || o.origem || '').toUpperCase();
        const origemUp = String(o.origem || '').toUpperCase();
        const tagsUp: string[] = Array.isArray(o.tags) ? o.tags.map((t: any) => String(t).toUpperCase()) : [];
        const isConviva = Boolean(
          o.registradoConviva || o.registrado_conviva || o.isConviva ||
          tagsUp.some((t: string) => t.includes('CONVIVA')) || tipoUp.includes('CONVIVA')
        );
        const isBuscaAtiva = origemUp === 'BUSCA_ATIVA' || tipoUp.includes('BUSCA ATIVA') || o.houveResposta !== undefined || Boolean(o.tipoContato);

        if (isConviva) listaConviva.push(o);
        if (isBuscaAtiva) listaBuscaAtiva.push(o);
        else listaOcorrencias.push(o);
      });

      const formatarListaRegistros = (arr: any[], incluirCanalBA = false) => {
        if (!arr || arr.length === 0) return 'Nenhum registro nesta categoria.';
        return arr.map((o: any, idx: number) => {
          const tipo = o.tipo || o.tipoContato || o.origem || 'Geral';
          const data = o.data || o.dataRegistro || 'Sem data';
          const desc = o.descricao || o.observacao || 'Sem descrição';
          const nomeAutor = limparNomeAutorIA(o.usuario || o.autor, o);
          const convivaCod = (o.registradoConviva || o.registrado_conviva)
            ? ` [CONVIVA SP${(o.codigoConviva || o.codigo_conviva) ? ' #' + (o.codigoConviva || o.codigo_conviva) : ''}]`
            : '';
          const canalStr = incluirCanalBA && (o.tipoContato || o.houveResposta !== undefined)
            ? ` | Canal: ${o.tipoContato || 'Contato'} | Retorno da família: ${o.houveResposta === true || o.houveResposta === 'sim' ? 'Sim' : (o.houveResposta === false || o.houveResposta === 'nao' ? 'Sem resposta' : 'Em acompanhamento')}`
            : '';
          const providencias = o.encaminhamento || o.providencias || o.resposta || o.retorno || '';
          const ciencia = o.cienciaResponsavel ? ' [Família ciente]' : '';
          return `[${idx + 1}] Data: ${data} | Tipo: ${tipo}${convivaCod}${ciencia}${canalStr} | Autor: ${nomeAutor}\n   • Relato: "${desc}"${providencias ? `\n   • Encaminhamento/Providência: "${providencias}"` : ''}`;
        }).join('\n');
      };

      const textoConviva = formatarListaRegistros(listaConviva, false);
      const textoBuscaAtiva = formatarListaRegistros(listaBuscaAtiva, true);
      const textoOcorrencias = formatarListaRegistros(listaOcorrencias, false);

      // Resumo de Frequência Diária e Dispensas
      const freqDiariaLinha = frequenciaDiariaResumo
        ? `• Chamada Diária Escolar: ${frequenciaDiariaResumo.totalDiasChamada || 0} dias lançados (${frequenciaDiariaResumo.presencas || 0} presenças, ${frequenciaDiariaResumo.faltasChamadaDiaria || 0} faltas, ${frequenciaDiariaResumo.dispensasOuLicencas || 0} licenças/dispensas) | Faltas consecutivas recentes: ${frequenciaDiariaResumo.faltasConsecutivasAtuais || 0}`
        : '';

      const dispensasTexto = Array.isArray(dispensas) && dispensas.length > 0
        ? `• Dispensas Legais / Atestados (${dispensas.length}): ${dispensas.map((d: any) => `${d.motivo || 'Dispensa'} (${d.dataInicio} a ${d.dataFim})`).join('; ')}`
        : '';

      const historicoFrequenciaMarcos = [
        freqAnterior ? `Frequência anterior: ${freqAnterior}` : '',
        presenca1506 ? `15/06: ${presenca1506}` : '',
        presenca2606 ? `26/06: ${presenca2606}` : '',
        aluno.sla_busca_ativa ? `SLA Busca Ativa: ${aluno.sla_busca_ativa}` : '',
        aluno.reincidente ? 'Estudante marcado como REINCIDENTE em Busca Ativa' : ''
      ].filter(Boolean).join(' | ');

      const acoes2026Limpas = typeof aluno.acoes_2026 === 'string'
        ? aluno.acoes_2026
            .split('\n')
            .filter((l: string) =>
              !/GATILHO\s+(?:\d+\s+ATRASOS|AUTOM[ÁA]TICO)/i.test(l) &&
              !/emitido\(a\)\s+pela\s+Secretaria\s*\/\s*Busca\s+Ativa/i.test(l)
            )
            .join('\n')
            .trim()
        : '';

      // Anotações pedagógicas complementares
      const anotacoesExtras = [
        acoes2026Limpas ? `• Histórico de Ações 2026: ${acoes2026Limpas}` : '',
        aluno.acoes_2025 ? `• Histórico de Ações 2025: ${aluno.acoes_2025}` : '',
        aluno.oficio ? `• Ofício / Notificação DEMP: ${aluno.oficio}` : '',
        aluno.ficha_ct ? `• Encaminhamento FICAI / Conselho Tutelar: ${aluno.ficha_ct}` : '',
        aluno.motivo_ajuste_frequencia ? `• Ajuste Manual de Frequência SED: ${aluno.motivo_ajuste_frequencia} (${aluno.justificativa_ajuste_frequencia || ''})` : '',
        aluno.evolucao ? `• Parecer/Anotação Prévia de Evolução: ${aluno.evolucao}` : ''
      ].filter(Boolean).join('\n');

      const diretrizesUsuario = (promptPersonalizado || instrucoesAdicionais || '').trim();

      const systemInstruction = `Você é o Especialista em Coordenação Pedagógica e Gestão Escolar da Escola Estadual Clóvis de Lucca, integrante do Programa de Ensino Integral (PEI) da Secretaria da Educação do Estado de São Paulo (SEDUC-SP).
Sua missão é realizar uma leitura analítica completa de TODOS os dados do Dossiê Escolar do estudante, atribuindo IMPORTÂNCIA CENTRAL ao Histórico Unificado de Ocorrências Pedagógicas, aos protocolos CONVIVA SP e aos registros de Busca Ativa Escolar, integrados ao rendimento acadêmico, frequência, rotinas do PEI e Projeto de Vida, para redigir um PARECER PEDAGÓGICO OFICIAL, FORMAL, INDIVIDUALIZADO E CONCLUSIVO.

REGRA CRÍTICA DE FIDELIDADE FACTUAL AOS REGISTROS:
- É EXPRESSAMENTE PROIBIDO gerar textos padronizados, vagos, inventar fatos ou omitir informações documentadas.
- O parecer deve refletir fielmente a realidade documentada do estudante em todas as dimensões:
  1. HISTÓRICO UNIFICADO (OCORRÊNCIAS PEDAGÓGICAS, CONVIVA SP E BUSCA ATIVA) — PESO PRINCIPAL:
     * Analise todos os relatos das Ocorrências Pedagógicas (conflitos, indisciplina, atitudes em sala, uso de celular, atrasos recorrentes, mediações restaurativas ou postura cooperativa/exemplar).
     * Considere expressamente os protocolos registrados no CONVIVA SP (com códigos/natureza quando houver) e as providências tomadas.
     * Considere os contatos e retornos da Busca Ativa Escolar (ligações, WhatsApp, visitas/convocações, retornos positivos ou falta de resposta da família, gatilho de 3 faltas consecutivas, dispensas médicas/legais, FICAI, Ofício DEMP ou Conselho Tutelar).
  2. ATIVIDADES DO PEI: Cite nominalmente o Clube Juvenil, a Eletiva, o Protagonismo (se houver) e o(a) Professor(a) Tutor(a).
  3. RENDIMENTO ACADÊMICO E FREQUÊNCIA GLOBAL: Apresente a taxa de frequência SED (e evolução/chamada diária se houver), total de faltas acumuladas, atrasos, média geral consolidada, CITE NOMINALMENTE cada componente curricular abaixo da média (< 5,0) com sua nota exata (além de menção breve a componentes em atenção 5,0–5,9 ou destaques >= 7,0 se relevante), e registre Recomposição de Aprendizagem ou AEE.
  4. INTERVENÇÕES E ENCAMINHAMENTOS (2º Parágrafo): Sintetize a resposta do estudante e da família às intervenções realizadas pela escola/rede de proteção e indique recomendações objetivas para o Conselho de Classe, metas de frequência/pontualidade, plano de recuperação nas disciplinas defasadas e apoio direto ao Projeto de Vida NOMINAL do estudante.

ESTRUTURA OBRIGATÓRIA:
- RIGOROSAMENTE DOIS (2) PARÁGRAFOS fluidos, articulados e coesos.
- NÃO use títulos, tópicos (bullets), cumprimentos, saudações, assinaturas ou e-mails.
- Redija em caixa mista normal da língua portuguesa (NÃO use caixa alta / caps lock).
- Retorne apenas os dois parágrafos separados por uma linha em branco.`;

      const promptUser = `${diretrizesUsuario ? `DIRETRIZES E INSTRUÇÕES ESPECÍFICAS DA EQUIPE GESTORA:\n${diretrizesUsuario}\n\n` : ''}Analise integralmente TODOS os dados reais do Dossiê Escolar abaixo (com atenção prioritária ao Histórico Unificado de Ocorrências Pedagógicas, CONVIVA SP e Busca Ativa) e elabore o Parecer Pedagógico Oficial em exatamente dois parágrafos:

--- DOSSIÊ ESCOLAR OFICIAL DO ESTUDANTE ---
• Estudante: ${nomeAluno} | RA: ${raAluno} | Turma/Série: ${turmaAluno} | Segmento: ${inferirSegmentoPorTurma(turmaAluno) || aluno.segmento || 'Ensino Fundamental/Médio'} | Matrícula: ${aluno.status || 'Ativo'}

[PRIORIDADE CENTRAL] 1. HISTÓRICO UNIFICADO DE OCORRÊNCIAS PEDAGÓGICAS, CONVIVA SP E BUSCA ATIVA (${registrosEntrada.length} registro(s) totais):
  1A) Protocolos CONVIVA SP (${listaConviva.length} registro(s)):
${textoConviva}

  1B) Registros & Contatos de Busca Ativa Escolar (${listaBuscaAtiva.length} registro(s)):
${textoBuscaAtiva}

  1C) Ocorrências Pedagógicas, Mediações, Atrasos & Dispensas (${listaOcorrencias.length} registro(s)):
${textoOcorrencias}

2. FREQUÊNCIA, PONTUALIDADE E DISPENSAS:
• Frequência Oficial SED: ${freqAtual} | Faltas Acumuladas: ${totalFaltasAcumuladas > 0 ? `${totalFaltasAcumuladas} faltas` : 'Em acompanhamento SED'} | Atrasos registrados: ${atrasosCount}
${historicoFrequenciaMarcos ? `• Marcos/Evolução de Frequência e SLA: ${historicoFrequenciaMarcos}` : ''}
${freqDiariaLinha ? freqDiariaLinha : ''}
${dispensasTexto ? dispensasTexto : ''}

3. RENDIMENTO ACADÊMICO E FECHAMENTO DE NOTAS (SED):
• Média Geral Consolidada: ${mediaGeralConsolidada}
• Disciplinas Abaixo da Média (< 5,0): ${disciplinasAbaixo.length > 0 ? disciplinasAbaixo.map(d => `${d.nome} (${d.nota})`).join(', ') : 'Nenhuma nota abaixo de 5,0 registrada.'}
• Disciplinas em Ponto de Atenção (5,0 a 5,9): ${disciplinasAtencao.length > 0 ? disciplinasAtencao.map(d => `${d.nome} (${d.nota})`).join(', ') : 'Nenhuma.'}
• Disciplinas com Bom Desempenho (>= 7,0): ${disciplinasDestaque.length > 0 ? disciplinasDestaque.map(d => `${d.nome} (${d.nota})`).join(', ') : 'Sem destaque registrado acima de 7,0.'}
• Quadro Detalhado por Bimestre:
${notasTexto}

4. TUTORIA, ATIVIDADES PEI E APOIOS PEDAGÓGICOS:
• Professor(a) Tutor(a): ${tutor}
• Clube Juvenil: ${clube}
• Eletiva Escolar: ${eletiva}
• Protagonismo Juvenil: ${protagonismo}
• Sonhos & Projeto de Vida: ${pv}
• Projeto de Recomposição / Reforço: ${recomposicao}
• Atendimento Educacional Especializado (AEE): ${aee}
${anotacoesExtras ? `\n5. REGISTROS HISTÓRICOS COMPLEMENTARES (2025/2026, OFÍCIOS, FICAI):\n${anotacoesExtras}` : ''}
${resumoDossieTexto ? `\n• Síntese Integrada do Dossiê:\n${resumoDossieTexto}` : ''}
--- FIM DO DOSSIÊ ---`;

      const candidatosParecer = sortCandidatesByHealth([
        { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' as const },
        { model: 'gemini-helium', thinkingLevel: 'low' as const }
      ]);
      let textoGerado = '';

      if (ai) {
        for (const cand of candidatosParecer) {
          if (textoGerado && textoGerado.length > 50) break;
          try {
            const interaction = await withGeminiTimeout(
              ai.interactions.create({
                model: cand.model,
                system_instruction: systemInstruction,
                input: promptUser,
                generation_config: { thinking_level: cand.thinkingLevel },
                store: false
              } as any),
              25000,
              cand.model
            );

            const txt = String((interaction as any)?.output_text || '').trim();
            if (txt && txt.length > 50) {
              textoGerado = txt;
              break;
            }
          } catch (apiErr: any) {
            console.warn(`[API AI Parecer Pedagógico] Modelo ${cand.model} falhou: ${apiErr.message}`);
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
    } catch (err: any) {
      console.error('[API AI Parecer Pedagógico] Erro:', err.message);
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
      } catch (fErr: any) {
        res.status(500).json({
          error: 'Erro ao gerar parecer pedagógico com IA',
          details: err.message
        });
      }
    }
  });

  // ==========================================
  // ROTA DE DADOS COMPLEMENTARES PARA IMPRESSÃO COMPLETA DO DOSSIÊ
  // Retorna atas inteligentes e documentos AEE (quando existirem) do estudante
  // ==========================================
  app.get('/api/alunos/:ra/dossie-impressao', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para imprimir o dossiê.' });
      }
      const raClean = String(req.params.ra || '').trim();
      if (!raClean || raClean.length > 64) {
        return res.status(400).json({ error: 'RA inválido.' });
      }
      const dbInst = await getDatabase();
      const raDigits = raClean.replace(/\D/g, '');
      const raFilter = {
        $or: [
          { ra: raClean },
          ...(raDigits ? [{ ra: raDigits }, { ra: Number(raDigits) }] : []),
          { id: raClean }
        ]
      };

      const [atasDb, aeeEstudo, aeePei, aeePaee, aeeRelatorios] = await Promise.all([
        dbInst
          .collection('atas_inteligentes')
          .find({
            $or: [{ 'estudantes.ra': raClean }, { rasEstudantes: raClean }]
          })
          .sort({ criadoEm: -1 })
          .limit(30)
          .toArray()
          .catch(() => []),
        dbInst.collection('aee_estudo_caso').findOne(raFilter).catch(() => null),
        dbInst.collection('aee_pei').findOne(raFilter).catch(() => null),
        dbInst.collection('aee_paee').findOne(raFilter).catch(() => null),
        dbInst
          .collection('aee_relatorio_bimestral')
          .find(raFilter)
          .sort({ atualizadoEm: -1 })
          .limit(8)
          .toArray()
          .catch(() => [])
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
    } catch (err: any) {
      console.error('❌ Erro ao buscar complementos do dossiê para impressão:', err?.message || err);
      return res.status(500).json({ error: 'Falha ao carregar dados complementares do dossiê.' });
    }
  });

  // ==========================================
  // ROTA DE IA: GERADOR DE RELATÓRIO PEDAGÓGICO COMPLETO DO DOSSIÊ DO ALUNO
  // Lê todo o dossiê no MongoDB (cadastro, PEI, boletim, ocorrências, busca ativa, atas, AEE)
  // + integra observações, perfil e diagnóstico informados pela equipe via Interactions API
  // ==========================================
  app.post('/api/ai/relatorio-pedagogico-dossie', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: 'Autenticação obrigatória para elaborar Relatório Pedagógico.'
        });
      }
      if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO', 'SUPERVISOR_ENSINO'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: 'Acesso negado: Professores e perfis somente leitura não podem elaborar ou acessar o Relatório Pedagógico.'
        });
      }

      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Chave da API Gemini não configurada no servidor (GEMINI_API_KEY).'
        });
      }

      const {
        ra = '',
        alunoCliente = null,
        observacoesEquipe = '',
        perfilEstudante = '',
        diagnosticoInfo = '',
        finalidade = 'Relatório Pedagógico Completo',
        incluirHistoricoAnterior = true
      } = req.body || {};

      const raClean = String(ra || alunoCliente?.ra || '').trim();
      if (!raClean) {
        return res.status(400).json({ error: 'RA do estudante é obrigatório.' });
      }

      const dbInst = await getDatabase();
      const raDigits = raClean.replace(/\D/g, '');
      const raFilter = {
        $or: [
          { ra: raClean },
          ...(raDigits ? [{ ra: raDigits }, { ra: Number(raDigits) }] : []),
          { id: raClean }
        ]
      };

      const [alunoDb, ocorrenciasDb, buscaAtivaDb, atasDb, aeeEstudo, aeePei, aeePaee, aeeRel] = await Promise.all([
        getDocFresh<any>('alunos', raClean).catch(() => null),
        dbInst.collection('ocorrencias').find(raFilter).sort({ data: -1, criadoEm: -1 }).limit(120).toArray().catch(() => []),
        dbInst.collection('busca_ativa').find(raFilter).sort({ data: -1, criadoEm: -1 }).limit(60).toArray().catch(() => []),
        dbInst.collection('atas_inteligentes').find({
          $or: [
            { 'estudantes.ra': raClean },
            { rasEstudantes: raClean }
          ]
        }).sort({ criadoEm: -1 }).limit(20).toArray().catch(() => []),
        dbInst.collection('aee_estudo_caso').findOne(raFilter).catch(() => null),
        dbInst.collection('aee_pei').findOne(raFilter).catch(() => null),
        dbInst.collection('aee_paee').findOne(raFilter).catch(() => null),
        dbInst.collection('aee_relatorio_bimestral').find(raFilter).sort({ atualizadoEm: -1 }).limit(4).toArray().catch(() => [])
      ]);

      const aluno = { ...(alunoDb || {}), ...(alunoCliente || {}) };
      const filtrarAno = (docItem: any) => {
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

      const resumoOcorrencias = ocorrenciasFiltradas.slice(0, 45).map((o: any, i: number) => {
        const tipoStr = String(o.tipo || o.categoria || 'Registro');
        const low = tipoStr.toLowerCase();
        if (o.isAtraso || low.includes('atraso')) atrasosCount++;
        else if (o.isTutoria || low.includes('tutoria')) tutoriasCount++;
        else if (o.isDispensa || low.includes('saída') || low.includes('dispensa')) saidasCount++;
        else if (low.includes('encaminh')) encaminhamentosCount++;
        else disciplinaresCount++;

        const dt = String(o.data || o.criadoEm || '').slice(0, 10);
        const enc = o.encaminhamento ? ` | Encaminhamento: ${String(o.encaminhamento).slice(0, 180)}` : '';
        return `${i + 1}. [${dt}] (${tipoStr}) ${String(o.descricao || '').slice(0, 260)}${enc}`;
      });

      const resumoBuscaAtiva = buscaAtivaFiltrada.slice(0, 25).map((b: any, i: number) => {
        const dt = String(b.data || b.criadoEm || '').slice(0, 10);
        return `${i + 1}. [${dt}] ${b.meio || 'Contato'} · Status: ${b.status || 'Registrado'} — ${String(b.resumo || b.observacao || '').slice(0, 240)}`;
      });

      const resumoAtas = atasDb.slice(0, 10).map((a: any, i: number) => {
        const dt = String(a.dataReuniao || a.criadoEm || '').slice(0, 10);
        return `${i + 1}. [${dt}] Ata (${a.tipoAta || 'Atendimento'}): ${String(a.resumoDossie || a.textoFinal || '').slice(0, 260)}`;
      });

      const boletimConsolidadoMap = new Map<string, { nome: string; b1?: string; b2?: string; b3?: string; b4?: string; final?: string }>();
      const ensureDiscBoletim = (discNome: string) => {
        const clean = String(discNome || '').trim();
        const k = clean.toUpperCase();
        if (!boletimConsolidadoMap.has(k)) boletimConsolidadoMap.set(k, { nome: clean });
        return boletimConsolidadoMap.get(k)!;
      };
      if (aluno.fechamento_notas && typeof aluno.fechamento_notas === 'object') {
        const bimFieldMap: Record<string, 'b1' | 'b2' | 'b3' | 'b4' | 'final'> = { '1B': 'b1', '2B': 'b2', '3B': 'b3', '4B': 'b4', FINAL: 'final' };
        for (const [bKey, fObj] of Object.entries<any>(aluno.fechamento_notas)) {
          const campo = bimFieldMap[String(bKey || '').toUpperCase().trim()];
          if (!campo || !fObj?.disciplinas || typeof fObj.disciplinas !== 'object') continue;
          for (const [dKey, dVal] of Object.entries<any>(fObj.disciplinas)) {
            const row = ensureDiscBoletim(dVal?.nome || dKey);
            const nota = dVal?.mencaoNota ?? dVal?.notaNum;
            if (nota !== undefined && nota !== null && String(nota).trim() && String(nota).trim() !== '-') {
              row[campo] = String(nota).trim();
            }
          }
        }
      }
      if (aluno.boletim && typeof aluno.boletim === 'object') {
        for (const [disc, vals] of Object.entries<any>(aluno.boletim)) {
          const row = ensureDiscBoletim(disc);
          if (vals?.b1 ?? vals?.['1B']) row.b1 = String(vals.b1 ?? vals['1B']);
          if (vals?.b2 ?? vals?.['2B']) row.b2 = String(vals.b2 ?? vals['2B']);
          if (vals?.b3 ?? vals?.['3B']) row.b3 = String(vals.b3 ?? vals['3B']);
          if (vals?.b4 ?? vals?.['4B']) row.b4 = String(vals.b4 ?? vals['4B']);
          if (vals?.final ?? vals?.FINAL) row.final = String(vals.final ?? vals.FINAL);
        }
      }
      const possuiBoletimConsolidado = boletimConsolidadoMap.size > 0;
      const resumoBoletim = possuiBoletimConsolidado
        ? Array.from(boletimConsolidadoMap.values())
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .map((r) => `${r.nome}: 1B=${r.b1 ?? '—'}, 2B=${r.b2 ?? '—'}, 3B=${r.b3 ?? '—'}, 4B=${r.b4 ?? '—'}${r.final ? `, Final=${r.final}` : ''}`)
            .join('\n')
        : 'Nenhuma nota bimestral lançada no boletim até o momento.';

      const resumoAeePartes: string[] = [];
      if (aeeEstudo) resumoAeePartes.push(`Estudo de Caso AEE: ${JSON.stringify(aeeEstudo).slice(0, 700)}`);
      if (aeePei) resumoAeePartes.push(`PEI/AEE: ${JSON.stringify(aeePei).slice(0, 700)}`);
      if (aeePaee) resumoAeePartes.push(`PAEE: ${JSON.stringify(aeePaee).slice(0, 700)}`);
      if (aeeRel.length > 0) resumoAeePartes.push(`Relatórios Bimestrais AEE (${aeeRel.length}): ${JSON.stringify(aeeRel[0]).slice(0, 500)}`);

      const systemInstruction = `Você é um Especialista em Pedagogia Escolar, Gestão Educacional PEI (Programa Ensino Integral - SEDUC-SP) e Educação Inclusiva da Escola Estadual Professor Clóvis de Lucca.
Sua missão é redigir um RELATÓRIO PEDAGÓGICO OFICIAL completo, humanizado, técnico, ético e fiel aos fatos com base EXCLUSIVAMENTE:
1. Em todo o dossiê real do estudante lido do sistema escolar.
2. Nas observações, perfil e diagnóstico informados diretamente pela equipe escolar na solicitação.

REGRAS OBRIGATÓRIAS:
- Jamais invente notas, datas, diagnósticos médicos (CID), ocorrências ou contatos que não estejam nos dados fornecidos.
- Se não houver diagnóstico clínico/laudo informado, deixe claro que trata-se de observação pedagógica escolar (sem patologizar ou diagnosticar clinicamente).
- Integre de forma natural e respeitosa o que a equipe informou nos campos "Observações da Equipe", "Perfil do Estudante" e "Diagnóstico / Necessidades Específicas" com as evidências reais do dossiê (frequência, boletim, ocorrências, atrasos, tutoria, busca ativa, atas e AEE).
- Escreva em português formal claro, empático e pronto para documento oficial (sem usar asteriscos Markdown ** ou ### — use títulos em CAIXA ALTA e parágrafos bem organizados).
- Jamais mencione inteligência artificial, IA, algoritmo, modelo, sistema automatizado ou geração automática em nenhuma parte do relatório. O texto deve parecer redigido diretamente pela equipe escolar / gestão pedagógica.
- Finalidade solicitada: ${finalidade}.

ESTRUTURA OBRIGATÓRIA DO RELATÓRIO:
CABEÇALHO: ESCOLA ESTADUAL PROFESSOR CLÓVIS DE LUCCA (PEI - SEDUC/SP) - RELATÓRIO PEDAGÓGICO
1. IDENTIFICAÇÃO DO ESTUDANTE E CONTEXTO PEI (nome, RA, turma, segmento, situação, tutor, clube, eletiva, projeto de vida, AEE/recomposição)
2. PERFIL DO ESTUDANTE, OBSERVAÇÕES DA EQUIPE E DIAGNÓSTICO / NECESSIDADES ESPECÍFICAS (incorporando integralmente o que foi informado pela equipe e dados de AEE/dossiê)
3. TRAJETÓRIA ACADÊMICA, FREQUÊNCIA E PARTICIPAÇÃO (boletim, frequência, atrasos e engajamento)
4. CONVIVÊNCIA ESCOLAR, TUTORIA, BUSCA ATIVA E ATENDIMENTOS REALIZADOS (síntese cronológica e objetiva de ocorrências, tutorias, contatos com família e atas)
5. ENCAMINHAMENTOS, ESTRATÉGIAS PEDAGÓGICAS E RECOMENDAÇÕES (ações práticas para sala de aula, tutoria, família e rede de apoio, adequadas à finalidade "${finalidade}")
FECHAMENTO COM CAMPO DE DATA E ASSINATURA DA EQUIPE ESCOLAR.`;

      const dossieConsolidado = `=== DADOS DO DOSSIÊ DO ESTUDANTE ===
Nome: ${aluno.nome || 'Não informado'}
RA: ${raClean}
Turma: ${aluno.turma || 'Não informada'} | Segmento: ${aluno.segmento || 'Não informado'} | Situação: ${aluno.situacao || aluno.status || 'ATIVO'}
Data de Nascimento: ${aluno.dataNascimento || 'Não informada'}
Responsável Legal: ${aluno.responsavel || 'Não informado'} | Telefone: ${aluno.telefone || 'Não informado'}
Tutor: ${aluno.tutor_2027 || aluno.tutor || aluno.tutor2026 || 'Não atribuído'}
Clube Juvenil: ${aluno.clubeJuvenil || aluno.clube || 'Não informado'}
Eletiva: ${aluno.eletiva || aluno.eletivas || 'Não informada'}
Projeto de Vida: ${aluno.projetoVida || aluno.projeto_vida || aluno.pv || 'Não informado'}
Protagonismo Juvenil: ${aluno.protagonismo || 'Não informado'}
Público-Alvo AEE: ${aluno.aee === true || String(aluno.aee).toUpperCase() === 'SIM' ? 'SIM' : 'NÃO'}
Recomposição da Aprendizagem: ${aluno.recomposicao === true || String(aluno.recomposicao).toUpperCase() === 'SIM' ? 'SIM' : 'NÃO'}
Frequência Registrada: ${aluno.frequenciaAtual ?? aluno.frequenciaSed ?? aluno.frequencia ?? 'Sem informação no período atual'}
Observações Pedagógicas Cadastradas no Dossiê: ${aluno.observacoes || 'Nenhuma observação prévia cadastrada.'}

=== INFORMAÇÕES INCLUÍDAS AGORA PELA EQUIPE / PROFESSOR ===
• Observações sobre o estudante: ${String(observacoesEquipe || '').trim() || 'Não informadas nesta solicitação.'}
• Perfil do estudante: ${String(perfilEstudante || '').trim() || 'Não informado nesta solicitação.'}
• Diagnóstico / Laudo / Necessidades específicas: ${String(diagnosticoInfo || '').trim() || 'Não informado nesta solicitação.'}

=== BOLETIM ESCOLAR ===
${resumoBoletim}

=== RESUMO QUANTITATIVO DO HISTÓRICO (${incluirHistoricoAnterior ? 'Inclui anos anteriores' : 'Ano letivo vigente'}) ===
Total de registros: ${ocorrenciasFiltradas.length} (Disciplinares/Rotina: ${disciplinaresCount}, Atrasos: ${atrasosCount}, Tutorias: ${tutoriasCount}, Saídas/Dispensas: ${saidasCount}, Encaminhamentos: ${encaminhamentosCount})
Contatos de Busca Ativa: ${buscaAtivaFiltrada.length} | Atas vinculadas: ${atasDb.length}

=== OCORRÊNCIAS, TUTORIAS E REGISTROS ===
${resumoOcorrencias.length > 0 ? resumoOcorrencias.join('\n') : 'Nenhum registro de ocorrência ou tutoria encontrado.'}

=== HISTÓRICO DE BUSCA ATIVA ===
${resumoBuscaAtiva.length > 0 ? resumoBuscaAtiva.join('\n') : 'Nenhum contato de Busca Ativa registrado.'}

=== ATAS E ATENDIMENTOS ===
${resumoAtas.length > 0 ? resumoAtas.join('\n') : 'Nenhuma ata vinculada.'}

=== REGISTROS DE AEE ===
${resumoAeePartes.length > 0 ? resumoAeePartes.join('\n') : 'Nenhum documento AEE específico cadastrado.'}

Data de emissão: ${new Date().toLocaleDateString('pt-BR')} | Solicitado por: ${realUser.nome || realUser.email} (${realUser.realRole})`;

      const candidatosRel = sortCandidatesByHealth([
        { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' as const, timeoutMs: 25000 },
        { model: 'gemini-helium', thinkingLevel: 'low' as const, timeoutMs: 30000 }
      ]);

      let relatorioTexto = '';
      let modeloUsado = '';
      let ultimoErro: any = null;

      for (const cand of candidatosRel) {
        try {
          const interaction = await withGeminiTimeout(
            ai.interactions.create({
              model: cand.model,
              system_instruction: systemInstruction,
              input: dossieConsolidado,
              generation_config: { thinking_level: cand.thinkingLevel },
              store: false
            } as any),
            cand.timeoutMs,
            cand.model
          );

          const rawOutputText =
            String((interaction as any)?.output_text || '').trim() ||
            (Array.isArray((interaction as any)?.outputs)
              ? (interaction as any).outputs
                  .filter((o: any) => o?.type === 'text' && o?.text)
                  .map((o: any) => String(o.text))
                  .join('\n')
              : '');
          const out = limparMarkdownParaPlainText(rawOutputText);
          if (out && out.length > 80) {
            relatorioTexto = out;
            modeloUsado = cand.model;
            clearGeminiModelHealth(cand.model);
            break;
          }
        } catch (errModel: any) {
          ultimoErro = errModel;
          if (isGeminiQuotaError(errModel)) {
            markGeminiModelQuotaExhausted(cand.model, errModel);
          } else if (isTransientGeminiError(errModel)) {
            markGeminiModelCooldown(cand.model, 20000);
          }
          console.warn(`[API AI Relatório Dossiê] Falha em ${cand.model}:`, errModel?.message);
        }
      }

      if (!relatorioTexto) {
        const statusErr = isGeminiQuotaError(ultimoErro)
          ? 429
          : isTransientGeminiError(ultimoErro)
            ? 503
            : 502;
        const msgErr = isGeminiQuotaError(ultimoErro)
          ? 'Limite temporário da API de IA atingido. Aguarde alguns instantes e tente novamente.'
          : isTransientGeminiError(ultimoErro)
            ? 'Serviço de IA temporariamente instável. Tente novamente em alguns segundos.'
            : 'Não foi possível gerar o relatório pedagógico com a IA no momento.';
        return res.status(statusErr).json({
          error: msgErr,
          details: String(ultimoErro?.message || '')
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
        geradoEm: new Date().toISOString()
      });
    } catch (err: any) {
      console.error('[API AI Relatório Dossiê] Erro:', err?.message);
      const statusErr = isGeminiQuotaError(err) ? 429 : isTransientGeminiError(err) ? 503 : 500;
      res.status(statusErr).json({
        error: 'Erro ao gerar relatório pedagógico com IA.',
        details: err?.message
      });
    }
  });

  // ==========================================
  // ROTA DE IA: TRANSCRIÇÃO & GERADOR DE ATAS POR VOZ (DIREÇÃO E VICE-DIREÇÃO)
  // MULTIMODAL AUDIO PROCESSING COM DIARIZAÇÃO DE VOZES (EXCLUSIVO DIREÇÃO)
  // O áudio é processado estritamente na memória e NUNCA gravado no banco de dados
  // ==========================================
  app.post('/api/ai/gravar-ata', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: 'Autenticação obrigatória para utilizar o Gerador de Atas por Voz.'
        });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso restrito: O Gerador de Atas é exclusivo para Direção, Vice-Direção, CGPG, PAAC e GOE (perfil: "${realUser.realRole}").`
        });
      }

      const { audioBase64, mimeType, tipoDocumento, tituloContexto, participantesIniciais } = req.body;

      if (!audioBase64) {
        return res.status(400).json({ error: 'Nenhum áudio fornecido para transcrição e diarização.' });
      }

      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(500).json({ error: 'Chave do serviço de Inteligência Artificial não configurada.' });
      }

      // Limpa string base64 se vier com prefixo data URL
      const cleanBase64 = String(audioBase64)
        .replace(/^data:audio\/[a-zA-Z0-9\-\.\+]+;base64,/, '')
        .replace(/^data:application\/[a-zA-Z0-9\-\.\+]+;base64,/, '');

      const audioMimeType = mimeType || 'audio/webm';

      const tipo = tipoDocumento || 'ata_reuniao';
      let nomeTipo = 'Ata de Reunião Oficial';
      if (tipo === 'ata_atendimento') nomeTipo = 'Ata de Atendimento (Família / Estudante / Docente)';
      if (tipo === 'anotacao') nomeTipo = 'Anotação / Nota de Áudio da Gestão Escolar';

      const promptSystem = `
Você é o Assistente Oficial de Transcrição, Diarização de Vozes e Registro da Direção Escolar da Escola Estadual Clóvis de Lucca (Programa Ensino Integral - PEI, São Paulo).
Sua missão é analisar com altíssima precisão o áudio gravado e produzir um documento formal completo do tipo "${nomeTipo}".

REGRAS OBRIGATÓRIAS E DIARIZAÇÃO DE VOZES:
1. IDENTIFICAÇÃO DE VOZES (DIARIZAÇÃO):
   - O áudio contém a fala de diferentes pessoas (ex: Diretor, Vice-Diretor, Mãe/Pai, Estudante, Coordenador/Professor).
   - Analise os timbres, tons e contextos das falas para diferenciar CADA INTERLOCUTOR no áudio.
   - Atribua rótulos claros para cada voz (ex: "Voz 1 (Direção)", "Voz 2 (Responsável/Mãe)", "Voz 3 (Estudante)", "Voz 4 (Professor)").
   - Se o usuário forneceu contexto de participantes (${participantesIniciais || 'não informado'}), utilize esses nomes para batizar as vozes identificadas.

2. TRANSCRIÇÃO DE FALAS:
   - Transcreva o diálogo mantendo fidelidade às falas, organizando turno por turno de quem falou.

3. ESTRUTURA DO DOCUMENTO FINAL:
   - Título formal sugestivo.
   - Data/Hora atuais ou mencionadas.
   - Participantes identificados no áudio.
   - Pauta / Motivo do encontro.
   - Transcrição detalhada com vozes separadas.
   - Resumo executivo em parágrafo(s) formal(is).
   - Deliberações e compromissos assumidos.
   - Próximos encaminhamentos.
   - Texto completo pronto para cópia ou ata oficial.

Retorne RIGOROSAMENTE em formato JSON válido com as seguintes chaves:
{
  "titulo": "Título formal do documento",
  "tipoDocumento": "${tipo}",
  "nomeTipo": "${nomeTipo}",
  "dataHora": "${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}",
  "participantes": ["Voz 1 - Direção Escolar", "Voz 2 - Responsável Legal"],
  "pautaMotivo": "Descrição sucinta do assunto da conversa",
  "transcricaoComVozes": [
    { "falante": "Voz 1 (Direção)", "fala": "Boa tarde, chamamos a senhora para alinhar a frequência e o acompanhamento das aulas." },
    { "falante": "Voz 2 (Mãe)", "fala": "Entendi, professor. Ele esteve doente na semana passada e eu trouxe o atestando." }
  ],
  "resumoExecutivo": "Resumo analítico e formal da conversa para o arquivo escolar...",
  "deliberacoesCompromissos": [
    "Apresentação do atestado na secretaria",
    "Compromisso da família em acompanhar as tarefas diárias"
  ],
  "encaminhamentos": [
    "Acompanhamento da tutoria escolar",
    "Monitoramento semanal de frequência pela Vice-Direção"
  ],
  "textoCompletoFormatado": "TEXTO DA ATA OFICIAL FORMATADO COMPLETO PARA CÓPIA E IMPRESSÃO"
}
`;

      const promptUser = `
Contexto Adicional Fornecido pela Gestão Escolar:
- Título/Assunto Prévio: ${tituloContexto || 'Conversa/Atendimento gravado via aplicativo mobile'}
- Participantes/Pessoas Presentes: ${participantesIniciais || 'Identificar através do áudio'}

Processe o áudio em anexo, diferencie todas as vozes e retorne o JSON estruturado.
`;

      const audioPart = {
        inlineData: {
          mimeType: audioMimeType,
          data: cleanBase64
        }
      };

      let responseText = '';
      let lastAudioErr: any = null;
      for (const modeloAudio of ['gemini-3.5-flash-lite', 'gemini-helium']) {
        try {
          const response = await ai.models.generateContent({
            model: modeloAudio,
            contents: [
              {
                role: 'user',
                parts: [audioPart, { text: promptSystem + '\n\n' + promptUser }]
              }
            ],
            config: {
              responseMimeType: 'application/json'
            }
          });
          responseText = response.text || '';
          if (responseText.trim()) break;
        } catch (mErr: any) {
          lastAudioErr = mErr;
          console.warn(`[API AI Gravar Ata] Modelo ${modeloAudio} falhou:`, mErr?.message);
        }
      }
      if (!responseText.trim()) {
        throw lastAudioErr || new Error('Não foi possível processar o áudio com a IA.');
      }

      const cleanJsonStr = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
      let parsed = JSON.parse(cleanJsonStr);

      res.json({
        success: true,
        data: parsed
      });
    } catch (err: any) {
      console.error('[API AI Gravar Ata] Erro ao processar áudio:', err.message);
      res.status(500).json({
        error: 'Erro ao transcrever áudio e identificar vozes com IA',
        details: err.message
      });
    }
  });

  // ==========================================
  // ROTA DE IA: GERADOR DE ATAS INTELIGENTES (ROTINA E OPERAÇÕES)
  // Restrito a Direção, Vice-Direção e CGPG. Otimizado com ThinkingLevel.LOW + SSE streaming.
  // ==========================================
  const limparMarkdownParaPlainText = (txt: string) =>
    String(txt || '')
      .replace(/^```[\s\S]*?\n/, '')
      .replace(/```$/g, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  app.post('/api/ai/estruturar-ata', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: 'Autenticação obrigatória para utilizar o Gerador de Atas Inteligentes.'
        });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso restrito: O Gerador de Atas é exclusivo para Direção, Vice-Direção, CGPG, PAAC e GOE (perfil: "${realUser.realRole}").`
        });
      }

      const {
        tipoAta = 'Atendimento Individual',
        dataAta,
        horarioAta,
        localAta = 'dependências da E.E. Clóvis de Lucca (Programa Ensino Integral - PEI)',
        estudantes = [],
        funcionarios = [],
        outrosParticipantes = '',
        notasBrutas = '',
        stream = false
      } = req.body || {};

      if (!String(notasBrutas || '').trim()) {
        return res.status(400).json({
          error: 'Preencha o campo de Notas Brutas com os pontos principais da reunião ou atendimento para estruturar a ata.'
        });
      }

      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(500).json({
          error: 'Chave da API Gemini não configurada no servidor (GEMINI_API_KEY).'
        });
      }

      const agora = new Date();
      let refDate = agora;
      if (dataAta && /^\d{4}-\d{2}-\d{2}$/.test(String(dataAta).trim())) {
        const [y, m, d] = String(dataAta).trim().split('-').map(Number);
        refDate = new Date(y, m - 1, d, 12, 0, 0);
      }

      const diasExtenso = [
        '', 'primeiro', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez',
        'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte',
        'vinte e um', 'vinte e dois', 'vinte e três', 'vinte e quatro', 'vinte e cinco', 'vinte e seis',
        'vinte e sete', 'vinte e oito', 'vinte e nove', 'trinta', 'trinta e um'
      ];
      const mesesExtenso = [
        'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
        'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
      ];

      const diaNum = refDate.getDate();
      const diaPorExtenso = diasExtenso[diaNum] || String(diaNum);
      const mesPorExtenso = mesesExtenso[refDate.getMonth()] || 'novembro';
      const anoNum = refDate.getFullYear();
      const horarioStr = String(horarioAta || '').trim() || agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

      const ataCfg = getTipoAtaConfig(tipoAta);
      const localEfetivo = String(localAta || '').trim() || ataCfg.defaultLocal;
      const estudantesEfetivos = ataCfg.showEstudantes && Array.isArray(estudantes) ? estudantes : [];
      const funcionariosEfetivos = ataCfg.showFuncionarios && Array.isArray(funcionarios) ? funcionarios : [];
      const outrosEfetivo = ataCfg.showOutros ? String(outrosParticipantes || '').trim() : '';

      const listaEstudantesTxt = estudantesEfetivos.length > 0
        ? estudantesEfetivos.map((e: any) => `${String(e.nome || '').trim()}${e.turma ? ` (${e.turma})` : ''}${e.ra ? ` - RA ${e.ra}` : ''}`).join('; ')
        : 'Nenhum estudante vinculado.';

      const listaFuncionariosTxt = funcionariosEfetivos.length > 0
        ? funcionariosEfetivos.map((f: any) => `${String(f.nome || '').trim()}${f.cargo ? ` (${f.cargo})` : ''}`).join('; ')
        : 'Nenhum funcionário selecionado.';

      const outrosTxt = outrosEfetivo || 'Nenhum outro participante.';

      const participantesLinhas: string[] = [];
      if (ataCfg.showFuncionarios) {
        participantesLinhas.push(`Funcionários: ${listaFuncionariosTxt}`);
      }
      if (ataCfg.showEstudantes) {
        participantesLinhas.push(`Estudantes: ${listaEstudantesTxt}`);
      }
      if (ataCfg.showOutros) {
        participantesLinhas.push(`Outros Presentes: ${outrosTxt}`);
      }

      const systemInstruction = `Você é o Redator Oficial da E.E. Clóvis de Lucca (PEI / SEDUC-SP). Transforme as notas brutas em ATA FORMAL no padrão tradicional do Estado de São Paulo para Livro Ata físico.

REGRAS:
1. Abertura obrigatória: "Aos ${diaPorExtenso} dias do mês de ${mesPorExtenso} do ano de ${anoNum}, às ${horarioStr}, nas ${localEfetivo}, reuniram-se..." citando o tipo ("${tipoAta}") e exclusivamente os participantes pertinentes a esta natureza de reunião.
2. Natureza específica deste tipo de ata (${tipoAta}): ${ataCfg.promptContexto}
3. Redija de 3 a 4 parágrafos longos, coesos e impessoais (3ª pessoa: "registrou-se", "esclareceu-se", "pactuou-se").
4. Linguagem estritamente técnica, polida, diplomática e juridicamente segura: elimine gírias, juízos de valor, rótulos clínicos ou termos que exponham a equipe escolar ou estudantes, mantendo fidelidade aos fatos e encaminhamentos.
5. SAÍDA SOMENTE EM TEXTO SIMPLES (plain text): proibido Markdown (**, *, #, -, •) ou títulos. Separe parágrafos apenas com uma linha em branco (\\n\\n).
6. Encerre no molde clássico: "Nada mais havendo a tratar, deu-se por encerrada a presente reunião, da qual, para constar, eu, na qualidade de responsável pela lavratura, redigi a presente ata que, lida e achada conforme, segue assinada pelos presentes."
7. Logo após o encerramento, adicione exatamente uma linha contendo apenas "---RESUMO_DOSSIE---" seguida de 1 a 2 frases curtas, impessoais e objetivas resumindo o que foi tratado e decidido para constar no ${ataCfg.showEstudantes ? 'Dossiê dos envolvidos e histórico da equipe' : 'histórico funcional da equipe escolar'}.`;

      const promptUser = `Tipo: ${tipoAta} | Categoria: ${ataCfg.categoriaLabel} | Data/Hora: ${refDate.toLocaleDateString('pt-BR')} às ${horarioStr}
${participantesLinhas.join('\n')}
Notas Brutas:
${String(notasBrutas).trim()}`;

      const formatarErroGeminiAmigavel = (err: any): { status: number; message: string; retryable: boolean } => {
        const rawMsg = String(err?.message || err || '');
        const lower = rawMsg.toLowerCase();
        if (isGeminiDailyQuotaError(err)) {
          return {
            status: 429,
            message: 'A cota diária gratuita da chave Gemini API foi atingida (429). Para aumentar o limite imediatamente, selecione uma chave com faturamento ativo em Settings > Secrets ou aguarde a renovação diária.',
            retryable: false
          };
        }
        if (isGeminiQuotaError(err)) {
          return {
            status: 429,
            message: 'Limite temporário de requisições por minuto da API Gemini atingido (429). Aguarde cerca de 30 segundos e tente novamente, ou utilize uma chave com faturamento ativo em Settings > Secrets.',
            retryable: false
          };
        }
        const is403 =
          err?.status === 403 ||
          rawMsg.includes('PERMISSION_DENIED') ||
          rawMsg.includes('API_KEY_INVALID');
        if (is403) {
          return {
            status: 403,
            message: 'Permissão negada ou chave da API Gemini inválida (403). Verifique a chave configurada em Settings > Secrets.',
            retryable: false
          };
        }
        const isTimeout = lower.includes('timeout') || lower.includes('etimedout');
        if (isTimeout) {
          return {
            status: 504,
            message: 'O serviço de IA demorou mais do que o esperado para responder. Aguarde alguns segundos e clique novamente em Estruturar Ata com IA.',
            retryable: true
          };
        }
        const is503 =
          err?.status === 503 ||
          rawMsg.includes('"code":503') ||
          rawMsg.includes('UNAVAILABLE') ||
          lower.includes('high demand') ||
          lower.includes('overloaded');
        if (is503) {
          return {
            status: 503,
            message: 'O serviço Gemini AI está temporariamente com alta demanda nos servidores do Google (503). Aguarde alguns segundos e clique novamente em Estruturar Ata com IA.',
            retryable: true
          };
        }
        const is404 = err?.status === 404 || rawMsg.includes('"code":404') || rawMsg.includes('NOT_FOUND');
        if (is404) {
          return {
            status: 502,
            message: 'Modelo Gemini indisponível no momento (404). Tente novamente em instantes.',
            retryable: true
          };
        }
        return {
          status: err?.status === 400 ? 400 : 500,
          message: rawMsg.length > 260 ? 'Erro ao consultar o serviço Gemini AI. Tente novamente em instantes.' : (rawMsg || 'Erro ao estruturar ata com Gemini AI.'),
          retryable: err?.status !== 400
        };
      };

      const extrairAtaEResumo = (rawFull: string) => {
        const partes = String(rawFull || '').split(/---+\s*RESUMO_DOSSIE\s*---+/i);
        const textoAtaLimpo = limparMarkdownParaPlainText(partes[0] || '');
        const resumoLimpo = limparMarkdownParaPlainText(partes[1] || '');
        return { textoAtaLimpo, resumoLimpo };
      };

      // Prioriza gemini-3.5-flash-lite e gemini-helium (gratuitos, alta vazão, estabilidade e velocidade)
      const ataCandidatesBase: Array<{ model: string; thinkingLevel?: ThinkingLevel; timeoutMs: number }> = [
        { model: 'gemini-3.5-flash-lite', timeoutMs: 18000 },
        { model: 'gemini-helium', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 20000 }
      ];
      const ataCandidates = sortCandidatesByHealth(ataCandidatesBase);

      const sleepMs = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      const retryDelaysMs = [0, 1500, 2500, 3500, 4500, 5500];
      const withJitter = (baseMs: number) => (baseMs <= 0 ? 0 : baseMs + Math.floor(Math.random() * 500));
      const isFatalAuthOrBadReq = (err: any): boolean => {
        const status = Number(err?.status || err?.code || 0);
        const raw = String(err?.message || err || '');
        return (
          status === 403 ||
          status === 400 ||
          raw.includes('PERMISSION_DENIED') ||
          raw.includes('API_KEY_INVALID')
        );
      };
      const isTimeoutErr = (err: any): boolean => {
        const raw = String(err?.message || err || '').toLowerCase();
        return raw.includes('timeout') || raw.includes('etimedout');
      };

      const consumirStreamComPrazo = async (
        responseStream: AsyncIterable<any>,
        maxMs: number,
        label: string,
        onDelta: (delta: string) => void,
        shouldStop: () => boolean
      ) => {
        const iterator = responseStream[Symbol.asyncIterator]();
        const deadline = Date.now() + maxMs;
        while (true) {
          if (shouldStop()) break;
          const remaining = deadline - Date.now();
          if (remaining <= 0) {
            throw new Error(`Timeout de ${Math.round(maxMs / 1000)}s no modelo ${label}`);
          }
          const nextStep = await withGeminiTimeout(iterator.next(), remaining, label);
          if (nextStep.done) break;
          const delta = nextStep.value?.text || '';
          if (delta) onDelta(delta);
        }
      };

      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof (res as any).flushHeaders === 'function') {
          (res as any).flushHeaders();
        }

        let clientClosed = false;
        res.on('close', () => {
          if (!res.writableEnded) {
            clientClosed = true;
          }
        });

        const heartbeatTimer = setInterval(() => {
          if (!clientClosed && !res.writableEnded) {
            try {
              res.write(`: keep-alive\n\n`);
              if (typeof (res as any).flush === 'function') (res as any).flush();
            } catch {}
          }
        }, 2500);

        let fullText = '';
        let modeloUsado = ataCandidates[0].model;
        let lastErr: any = null;
        let lastTransientErr: any = null;
        let lastQuotaErr: any = null;
        let streamCompleted = false;
        let enviouAlgumChunk = false;
        const rateLimitedModels = new Set<string>();

        try {
          outerStreamLoop:
          for (let round = 0; round < retryDelaysMs.length; round++) {
            if (clientClosed) break;
            if (retryDelaysMs[round] > 0) {
              res.write(`data: ${JSON.stringify({ status: `Alta demanda na IA — tentativa ${round + 1} de ${retryDelaysMs.length}...` })}\n\n`);
              if (typeof (res as any).flush === 'function') (res as any).flush();
              await sleepMs(withJitter(retryDelaysMs[round]));
            }

            let anyTransient = false;
            const roundCandidates = sortCandidatesByHealth(ataCandidatesBase).filter(c => !rateLimitedModels.has(c.model));
            if (roundCandidates.length === 0) break;

            // Alterna streaming (rodadas pares) e chamada direta não-streaming (rodadas ímpares) para contornar sobrecarga de pool SSE do Google
            const usarDiretoNestaRodada = round % 2 === 1;

            for (const cand of roundCandidates) {
              if (clientClosed) break outerStreamLoop;
              try {
                if (enviouAlgumChunk) {
                  res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
                  if (typeof (res as any).flush === 'function') (res as any).flush();
                  enviouAlgumChunk = false;
                }
                fullText = '';
                modeloUsado = cand.model;
                const configObj: any = { systemInstruction };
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
                    cand.timeoutMs + 4000,
                    cand.model
                  );
                  fullText = (directResp.text || '').trim();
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
                    cand.timeoutMs + 10000,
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
                          res.write(`data: ${JSON.stringify({ chunk: novoTrecho })}\n\n`);
                          if (typeof (res as any).flush === 'function') (res as any).flush();
                        }
                      }
                    },
                    () => clientClosed
                  );
                }

                if (fullText.trim()) {
                  clearGeminiModelHealth(cand.model);
                  lastErr = null;
                  lastTransientErr = null;
                  streamCompleted = true;
                  break outerStreamLoop;
                }
              } catch (candErr: any) {
                lastErr = candErr;
                fullText = '';
                if (isFatalAuthOrBadReq(candErr)) {
                  console.warn(`[API AI Estruturar Ata Stream] Erro fatal em ${cand.model}:`, String(candErr?.message || candErr || '').slice(0, 180));
                  break outerStreamLoop;
                }
                if (isGeminiQuotaError(candErr)) {
                  lastQuotaErr = candErr;
                  rateLimitedModels.add(cand.model);
                  markGeminiModelQuotaExhausted(cand.model, candErr);
                } else if (isTransientGeminiError(candErr) || isTimeoutErr(candErr)) {
                  lastTransientErr = candErr;
                  anyTransient = true;
                  markGeminiModelCooldown(cand.model, 15000);
                }
                console.warn(`[API AI Estruturar Ata Stream][rodada ${round + 1}/${retryDelaysMs.length}][${usarDiretoNestaRodada ? 'direto' : 'stream'}] Falha em ${cand.model}:`, String(candErr?.message || candErr || '').slice(0, 180));
              }
            }
            if (!anyTransient) break;
          }
        } finally {
          clearInterval(heartbeatTimer);
        }

        if (clientClosed) return;

        if (!streamCompleted || (lastErr && !fullText.trim())) {
          const erroReportado = isFatalAuthOrBadReq(lastErr)
            ? lastErr
            : (lastTransientErr || lastQuotaErr || lastErr || new Error('Não foi possível obter resposta completa do serviço de IA.'));
          const amigavel = formatarErroGeminiAmigavel(erroReportado);
          res.write(`data: ${JSON.stringify({ error: amigavel.message, retryable: amigavel.retryable, statusCode: amigavel.status })}\n\n`);
          return res.end();
        }

        const { textoAtaLimpo, resumoLimpo } = extrairAtaEResumo(fullText);
        if (!textoAtaLimpo) {
          res.write(`data: ${JSON.stringify({ error: 'O modelo Gemini não retornou texto estruturado. Detalhe melhor as notas brutas.', retryable: false })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ done: true, textoAta: textoAtaLimpo, resumoDossie: resumoLimpo, modelo: modeloUsado })}\n\n`);
        }
        return res.end();
      }

      let rawText = '';
      let modeloUsado = ataCandidates[0].model;
      let lastErr: any = null;
      let lastTransientErr: any = null;
      let lastQuotaErr: any = null;
      const rateLimitedModels = new Set<string>();

      outerNonStreamLoop:
      for (let round = 0; round < retryDelaysMs.length; round++) {
        if (retryDelaysMs[round] > 0) {
          await sleepMs(withJitter(retryDelaysMs[round]));
        }
        let anyTransient = false;
        const roundCandidates = sortCandidatesByHealth(ataCandidatesBase).filter(c => !rateLimitedModels.has(c.model));
        if (roundCandidates.length === 0) break;

        for (const cand of roundCandidates) {
          try {
            modeloUsado = cand.model;
            const configObj: any = { systemInstruction };
            if (cand.thinkingLevel) {
              configObj.thinkingConfig = { thinkingLevel: cand.thinkingLevel };
            }
            const response = await withGeminiTimeout(
              ai.models.generateContent({
                model: cand.model,
                contents: promptUser,
                config: configObj
              }),
              cand.timeoutMs + 4000,
              cand.model
            );
            rawText = (response.text || '').trim();
            if (rawText) {
              clearGeminiModelHealth(cand.model);
              lastErr = null;
              lastTransientErr = null;
              break outerNonStreamLoop;
            }
          } catch (candErr: any) {
            lastErr = candErr;
            if (isFatalAuthOrBadReq(candErr)) {
              console.warn(`[API AI Estruturar Ata] Erro fatal em ${cand.model}:`, String(candErr?.message || candErr || '').slice(0, 180));
              break outerNonStreamLoop;
            }
            if (isGeminiQuotaError(candErr)) {
              lastQuotaErr = candErr;
              rateLimitedModels.add(cand.model);
              markGeminiModelQuotaExhausted(cand.model, candErr);
            } else if (isTransientGeminiError(candErr) || isTimeoutErr(candErr)) {
              lastTransientErr = candErr;
              anyTransient = true;
              markGeminiModelCooldown(cand.model, 15000);
            }
            console.warn(`[API AI Estruturar Ata][rodada ${round + 1}/${retryDelaysMs.length}] Falha em ${cand.model}:`, String(candErr?.message || candErr || '').slice(0, 180));
          }
        }
        if (!anyTransient) break;
      }

      if (lastErr && !rawText) {
        const erroReportado = isFatalAuthOrBadReq(lastErr)
          ? lastErr
          : (lastTransientErr || lastQuotaErr || lastErr);
        const amigavel = formatarErroGeminiAmigavel(erroReportado);
        return res.status(amigavel.status).json({ error: amigavel.message, retryable: amigavel.retryable });
      }

      const { textoAtaLimpo, resumoLimpo } = extrairAtaEResumo(rawText);
      if (!textoAtaLimpo) {
        return res.status(502).json({
          error: 'O modelo Gemini não retornou texto estruturado. Tente novamente com mais detalhes nas notas brutas.'
        });
      }

      res.json({
        success: true,
        textoAta: textoAtaLimpo,
        resumoDossie: resumoLimpo,
        modelo: modeloUsado
      });
    } catch (err: any) {
      console.error('[API AI Estruturar Ata] Erro:', err?.message || err);
      const status = err?.status === 403 || err?.status === 400 || err?.status === 429 || err?.status === 503 ? err.status : 500;
      res.status(status).json({
        error: 'Erro ao estruturar ata com Gemini AI.',
        details: err?.message || String(err)
      });
    }
  });

  // ==========================================
  // ROTA: SALVAR ATA & INTEGRAR AUTOMATICAMENTE EM acoes_2026 (ALUNOS E FUNCIONÁRIOS)
  // ==========================================
  app.post('/api/atas/salvar', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: 'Autenticação obrigatória para salvar atas e registrar histórico nos dossiês.'
        });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: O Gerador de Atas é exclusivo para Direção, Vice-Direção, CGPG, PAAC e GOE (perfil real: "${realUser.realRole}").`
        });
      }

      const {
        tipoAta = 'Outros',
        dataAta,
        horarioAta = '',
        estudantes = [],
        funcionarios = [],
        outrosParticipantes = '',
        notasBrutas = '',
        textoAta = '',
        resumoDossie = ''
      } = req.body || {};

      const textoFinal = String(textoAta || '').trim();
      if (!textoFinal) {
        return res.status(400).json({ error: 'O texto estruturado da ata é obrigatório para salvar.' });
      }

      const hojeIso = dataAta && /^\d{4}-\d{2}-\d{2}$/.test(String(dataAta).trim())
        ? String(dataAta).trim()
        : new Date().toISOString().slice(0, 10);
      const [yyyy, mm, dd] = hojeIso.split('-');
      const dataBR = `${dd}/${mm}/${yyyy}`;

      const anotacaoCurta = `[${dataBR}] - Ata de ${tipoAta} registrada`;
      const nowIso = new Date().toISOString();

      const ataCfg = getTipoAtaConfig(tipoAta);
      const estudantesEfetivos = ataCfg.showEstudantes && Array.isArray(estudantes) ? estudantes : [];
      const funcionariosEfetivos = ataCfg.showFuncionarios && Array.isArray(funcionarios) ? funcionarios : [];
      const outrosEfetivo = ataCfg.showOutros ? String(outrosParticipantes || '').trim() : '';

      // Gera resumo objetivo e diplomático da conversa (1 a 2 frases) para o Dossiê dos envolvidos se não veio pré-preenchido
      let resumoConversa = String(resumoDossie || '').trim();
      if (!resumoConversa) {
        const aiResumo = getSharedGeminiClient();
        if (aiResumo) {
          const resumoModels = sortCandidatesByHealth<Array<{ model: string; thinkingLevel?: ThinkingLevel }>[number]>([
            { model: 'gemini-3.5-flash-lite' },
            { model: 'gemini-helium', thinkingLevel: ThinkingLevel.LOW }
          ]);
          for (const rc of resumoModels) {
            try {
              const sumResp = await withGeminiTimeout(
                aiResumo.models.generateContent({
                  model: rc.model,
                  contents: `Resuma em no máximo 2 frases curtas e objetivas (texto simples, sem Markdown, linguagem técnica e diplomática) o assunto principal tratado e os encaminhamentos desta ata (${tipoAta}) para constar no ${ataCfg.showEstudantes ? 'histórico do dossiê escolar' : 'histórico funcional da equipe'}:\n\n${textoFinal.slice(0, 3500)}`,
                  config: {
                    systemInstruction: `Você sintetiza atas escolares em 1 a 2 frases impessoais, objetivas e seguras para registro em ${ataCfg.showEstudantes ? 'dossiê estudantil/docente' : 'histórico da equipe escolar'}. Retorne apenas texto simples, sem asteriscos ou marcadores.`,
                    ...(rc.thinkingLevel ? { thinkingConfig: { thinkingLevel: rc.thinkingLevel } } : {})
                  }
                }),
                18000,
                rc.model
              );
              resumoConversa = limparMarkdownParaPlainText(sumResp.text || '');
              if (resumoConversa) {
                clearGeminiModelHealth(rc.model);
                break;
              }
            } catch (sumErr: any) {
              if (isGeminiQuotaError(sumErr)) {
                markGeminiModelQuotaExhausted(rc.model, sumErr);
              } else if (isTransientGeminiError(sumErr)) {
                markGeminiModelCooldown(rc.model, 25000);
              }
              console.warn(`[API Atas] Aviso ao resumir ata via IA (${rc.model}):`, sumErr?.message);
            }
          }
        }

        if (!resumoConversa) {
          const baseBruta = String(notasBrutas || '').trim();
          if (baseBruta) {
            resumoConversa = baseBruta.replace(/\s+/g, ' ').slice(0, 260);
          } else {
            const paragrafos = textoFinal.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
            const miolo = paragrafos.length > 1 ? paragrafos[1] : paragrafos[0] || '';
            resumoConversa = miolo.replace(/\s+/g, ' ').slice(0, 260);
          }
        }
      }

      const registroCompletoDossie = resumoConversa
        ? `Ata de ${tipoAta} (${dataBR}): ${resumoConversa}`
        : anotacaoCurta;

      // REGRA CRÍTICA: Sem campos id ou _id no payload gravado no banco
      const ataPayload = {
        tipoAta: String(tipoAta),
        dataAta: hojeIso,
        dataBR,
        horarioAta: String(horarioAta || ''),
        estudantes: estudantesEfetivos.map((e: any) => ({
          ra: String(e.ra || '').trim(),
          nome: String(e.nome || '').trim(),
          turma: String(e.turma || '').trim()
        })),
        funcionarios: funcionariosEfetivos.map((f: any) => ({
          nome: String(f.nome || '').trim(),
          email: String(f.email || '').trim(),
          cargo: String(f.cargo || '').trim()
        })),
        outrosParticipantes: outrosEfetivo,
        notasBrutas: String(notasBrutas || '').trim(),
        textoAta: textoFinal,
        resumoDossie: resumoConversa,
        anotacaoDossie: registroCompletoDossie,
        autorNome: realUser.nome || realUser.email,
        autorEmail: realUser.email,
        autorCargo: realUser.realRole,
        criadoEm: nowIso
      };

      const savedAta = await addDoc('atas_escolares', ataPayload);
      const db = await getDatabase();
      const cfgAnoAta = await obterAnoLetivoConfigServer(db);
      const anoLetivoAta = cfgAnoAta.anoLetivo;
      await db.collection('atas_escolares').updateOne(
        { id: savedAta.id },
        { $set: { anoLetivo: anoLetivoAta } }
      ).catch(() => {});

      // 1. Integração Automática no Dossiê de cada estudante envolvido (coleção ocorrencias + aluno.ocorrencias + acoes_2026)
      const alunosAtualizados: Array<{ ra: string; acoes_2026: string; novaOcorrencia: any }> = [];
      const ocorrenciasCriadas: any[] = [];
      if (estudantesEfetivos.length > 0) {
        const colAlunos = db.collection('alunos');
        for (const est of estudantesEfetivos) {
          const raStr = String(est?.ra || '').trim();
          const estId = String(est?.id || '').trim();
          const estNome = String(est?.nome || '').trim();
          if (!raStr && !estId && !estNome) continue;

          try {
            let alunoDoc: any = null;
            if (raStr) {
              alunoDoc = await colAlunos.findOne(buildDocumentQuery(raStr));
            }
            if (!alunoDoc && estId) {
              alunoDoc = await colAlunos.findOne(buildDocumentQuery(estId));
            }
            if (!alunoDoc && estNome) {
              alunoDoc = await colAlunos.findOne({
                nome: { $regex: new RegExp(`^${estNome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
              });
            }

            const raResolvido = String(alunoDoc?.ra || raStr || estId || '').trim();
            const nomeResolvido = String(alunoDoc?.nome || estNome || '').trim();
            const turmaResolvida = String(alunoDoc?.turma || est?.turma || '').trim();
            const horaVal = horarioAta && /^\d{2}:\d{2}/.test(String(horarioAta).trim())
              ? String(horarioAta).trim().slice(0, 5)
              : '12:00';

            // REGRA CRÍTICA: Sem campos id ou _id no payload gravado em ocorrencias / array embutido
            const ocorrenciaSemId = {
              ra: raResolvido,
              nomeAluno: nomeResolvido.toUpperCase(),
              turma: turmaResolvida.toUpperCase(),
              tipo: `Ata de ${tipoAta}`,
              origem: 'ATA_ESCOLAR',
              anoLetivo: anoLetivoAta,
              descricao: resumoConversa
                ? `${resumoConversa}`
                : anotacaoCurta,
              encaminhamento: `Registrado via Gerador de Atas (${dataBR}${horarioAta ? ` às ${horarioAta}` : ''} · Ref.: ${savedAta.id}).`,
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

            const savedOc = await addDoc('ocorrencias', ocorrenciaSemId);
            const ocComId = { id: savedOc.id, ...ocorrenciaSemId };
            ocorrenciasCriadas.push(ocComId);

            if (alunoDoc) {
              const linhaAcao = `[${dataBR}] - Ata de ${tipoAta}${resumoConversa ? `: ${resumoConversa}` : ' registrada'}`;
              const atual = String(alunoDoc.acoes_2026 || '').trim();
              const novoAcoes = atual ? `${atual}\n${linhaAcao}` : linhaAcao;

              const updateOp: Record<string, any> = {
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
          } catch (estErr: any) {
            console.warn(`[API Atas] Falha ao atualizar dossiê do estudante ${raStr || estNome || estId}:`, estErr?.message);
          }
        }
      }

      // 2. Integração Automática no acoes_2026 e Dossiê de cada funcionário envolvido
      const funcionariosAtualizados: Array<{ id?: string; email?: string; nome: string; acoes_2026: string }> = [];
      const nivelMap: Record<string, number> = {
        DIRETOR: 1,
        SENIOR_GOE: 1,
        VICE_DIRETOR: 2,
        CGPG: 3,
        PAAC: 4,
        SECRETARIA: 5
      };
      const autorNivel = nivelMap[realUser.realRole] || 4;

      if (funcionariosEfetivos.length > 0) {
        const colUsuarios = db.collection('usuarios');
        for (const func of funcionariosEfetivos) {
          const funcId = String(func?.id || '').trim();
          const funcEmail = String(func?.email || '').trim().toLowerCase();
          const funcNome = String(func?.nome || '').trim();
          if (!funcId && !funcEmail && !funcNome) continue;

          try {
            let userDoc: any = null;
            if (funcId) {
              userDoc = await colUsuarios.findOne(buildDocumentQuery(funcId));
            }
            if (!userDoc && funcEmail) {
              userDoc = await colUsuarios.findOne({
                email: { $regex: new RegExp(`^${funcEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
              });
            }
            if (!userDoc && funcNome) {
              userDoc = await colUsuarios.findOne({
                nome: { $regex: new RegExp(`^${funcNome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
              });
            }

            const linhaFunc = `[${dataBR}] - Ata de ${tipoAta}${resumoConversa ? `: ${resumoConversa}` : ' registrada'}`;
            const atual = String(userDoc?.acoes_2026 || '').trim();
            const novoAcoes = atual ? `${atual}\n${linhaFunc}` : linhaFunc;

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

            // Também registra uma anotação objetiva na coleção professores_anotacoes para visualização no Dossiê do Docente
            await addDoc('professores_anotacoes', {
              professorId: String(userDoc?.id || funcId || funcEmail || funcNome),
              professorNome: String(userDoc?.nome || funcNome),
              professorEmail: String(userDoc?.email || funcEmail),
              professorCargo: String(userDoc?.cargo || func?.cargo || 'Equipe Escolar'),
              categoria: 'reuniao',
              titulo: `Ata de ${tipoAta} (${dataBR})`,
              conteudo: resumoConversa || anotacaoCurta,
              encaminhamentos: `Registro integrado automaticamente pelo Gerador de Atas (Ref.: ${savedAta.id}).`,
              dataOcorrencia: hojeIso,
              horario: String(horarioAta || ''),
              status: 'Concluído',
              ataId: savedAta.id,
              autorId: realUser.email,
              autorNome: realUser.nome || realUser.email,
              autorEmail: realUser.email,
              autorCargo: realUser.realRole,
              autorNivel,
              criadoEm: nowIso,
              atualizadoEm: nowIso
            });
          } catch (funcErr: any) {
            console.warn(`[API Atas] Falha ao atualizar histórico do funcionário ${funcNome}:`, funcErr?.message);
          }
        }
      }

      if (alunosAtualizados.length > 0) {
        invalidateCollectionCache('alunos');
        emitRealtimeChange('alunos', undefined, 'batch');
      }
      if (funcionariosAtualizados.length > 0) {
        invalidateCollectionCache('usuarios');
        emitRealtimeChange('usuarios', undefined, 'batch');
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
    } catch (err: any) {
      console.error('[API Atas Salvar] Erro:', err?.message || err);
      res.status(500).json({
        error: 'Erro ao salvar ata e integrar histórico acoes_2026.',
        details: err?.message || String(err)
      });
    }
  });

  // POST: Limpeza administrativa de registros categorizados falsamente como Atraso
  app.post('/api/admin/limpar-falsos-atrasos', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória.' });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Apenas Direção, Vice-Direção ou CGPG podem executar esta limpeza (perfil real: "${realUser.realRole}").`
        });
      }
      const stats = await limparFalsosAtrasosNoBanco();
      res.json({ success: true, ...stats });
    } catch (err: any) {
      console.error('[API Limpar Falsos Atrasos] Erro:', err?.message || err);
      res.status(500).json({
        error: 'Erro ao limpar falsos atrasos no banco de dados.',
        details: err?.message || String(err)
      });
    }
  });

  // POST: Migrar e limpar gatilhos automáticos legados para notificacoes_tutor
  app.post('/api/admin/migrar-gatilhos-tutor', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória.' });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Apenas Direção, Vice-Direção ou CGPG podem executar esta migração (perfil real: "${realUser.realRole}").`
        });
      }
      const stats = await migrarERemoverGatilhosAutomaticosNoBanco();
      res.json({ success: true, ...stats });
    } catch (err: any) {
      console.error('[API Migrar Gatilhos Tutor] Erro:', err?.message || err);
      res.status(500).json({
        error: 'Erro ao migrar gatilhos automáticos para notificações da tutoria.',
        details: err?.message || String(err)
      });
    }
  });

  // POST: Gerar Boletim Diário de Frequência & Cruzamento de Faltas Consecutivas com Inteligência Artificial
  app.post('/api/ai/boletim-diario', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para gerar boletim diário.' });
      }
      if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: boletim diário restrito à Gestão, PAAC e Secretaria.' });
      }
      const {
        data,
        turno = 'Manhã',
        etapa = 'Ensino Fundamental',
        mensagensProfessores = '',
        atrasosRegistrados = [],
        saidasAntecipadasRegistradas = [],
        atestadosRegistrados = [],
        alunosCadastrados = [],
        totalMatriculadosAtivos = 0,
        historicoBoletinsAnteriores = []
      } = req.body;

      if (!mensagensProfessores && (!atrasosRegistrados || atrasosRegistrados.length === 0)) {
        return res.status(400).json({
          error: 'É necessário fornecer as mensagens de chamada dos professores ou registros de atrasos para gerar o boletim.'
        });
      }

      const ai = getSharedGeminiClient();

      // Obter base oficial de alunos caso não venha no payload
      let baseAlunos = Array.isArray(alunosCadastrados) && alunosCadastrados.length > 0 ? alunosCadastrados : [];
      if (baseAlunos.length === 0) {
        try {
          baseAlunos = await getDocs('alunos', {});
        } catch (dbErr: any) {
          console.warn('[API AI Boletim Diário] Não foi possível carregar alunos do banco:', dbErr.message);
        }
      }

      // Filtrar estritamente alunos ATIVOS (LGPD & Censo Escolar)
      const alunosAtivos = baseAlunos.filter((a: any) => {
        const st = String(a.status || 'ATIVO').trim().toUpperCase();
        return st === 'ATIVO';
      });

      // Calcular com exatidão o número real de matriculados ativos no turno / etapa
      const isFund = (turma: string) => {
        const clean = String(turma || '').replace(/[^\d1-9A-Za-z]/g, '').toUpperCase();
        return clean.startsWith('6') || clean.startsWith('7') || clean.startsWith('8') || clean.startsWith('9');
      };
      const isMed = (turma: string) => {
        const clean = String(turma || '').replace(/[^\d1-9A-Za-z]/g, '').toUpperCase();
        return clean.startsWith('1') || clean.startsWith('2') || clean.startsWith('3');
      };

      const isGeralEtapa = etapa.toLowerCase().includes('geral') || etapa.toLowerCase().includes('todos');
      const isFundEtapa = !isGeralEtapa && (etapa.toLowerCase().includes('fundamental') || etapa.toLowerCase().includes('6º ao 9º'));
      const isMedEtapa = !isGeralEtapa && (etapa.toLowerCase().includes('médio') || etapa.toLowerCase().includes('medio') || etapa.toLowerCase().includes('1º ao 3º'));

      let matriculadosReais = Number(totalMatriculadosAtivos || 0);
      if (!matriculadosReais || matriculadosReais <= 0) {
        if (isGeralEtapa) {
          const countFund = alunosAtivos.filter((a: any) => isFund(a.turma)).length;
          const countMed = alunosAtivos.filter((a: any) => isMed(a.turma)).length;
          matriculadosReais = (countFund + countMed) > 0 ? (countFund + countMed) : alunosAtivos.length;
        } else if (isFundEtapa) {
          matriculadosReais = alunosAtivos.filter((a: any) => isFund(a.turma)).length;
        } else if (isMedEtapa) {
          matriculadosReais = alunosAtivos.filter((a: any) => isMed(a.turma)).length;
        } else {
          matriculadosReais = alunosAtivos.length;
        }
      }
      if (matriculadosReais <= 0) {
        matriculadosReais = isGeralEtapa ? 703 : (isFundEtapa ? 497 : 206);
      }

      const normTurmaKeyGlobal = (t: string) => (t || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
      const mapaAtivosGlobal: Record<string, any[]> = {};
      alunosAtivos.forEach((st: any) => {
        const tKey = normTurmaKeyGlobal(st.turma);
        if (tKey) {
          mapaAtivosGlobal[tKey] = mapaAtivosGlobal[tKey] || [];
          mapaAtivosGlobal[tKey].push(st);
        }
      });

      const removerAcentosGlobal = (str: string) => (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const foneticaGlobal = (str: string) => removerAcentosGlobal(str)
        .replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck/g, 'k').replace(/y/g, 'i')
        .replace(/w/g, 'v').replace(/z/g, 's').replace(/x/g, 's').replace(/ch/g, 's')
        .replace(/ll/g, 'l').replace(/ss/g, 's').replace(/rr/g, 'r').replace(/mm/g, 'm')
        .replace(/nn/g, 'n').replace(/tt/g, 't');

      const formatarNomeLGPDGlobal = (nomeOriginal: string, turmaRef: string): string => {
        const trimmed = (nomeOriginal || '').trim().replace(/^•\s*/, '');
        if (!trimmed) return 'Estudante';
        if (/^[A-Za-zÀ-ÿ]+(?:\s+[A-Z]\.)+$/.test(trimmed)) {
          return trimmed;
        }

        const tKey = normTurmaKeyGlobal(turmaRef);
        const listaTurma = mapaAtivosGlobal[tKey] || [];
        const qNorm = removerAcentosGlobal(trimmed);
        const qPhon = foneticaGlobal(trimmed);
        const qParts = qNorm.split(/\s+/).filter(p => p.length >= 2);
        const qPhonParts = qPhon.split(/\s+/).filter(p => p.length >= 2);

        let match = listaTurma.find(a => removerAcentosGlobal(a.nome) === qNorm);
        if (!match) match = listaTurma.find(a => foneticaGlobal(a.nome) === qPhon);
        if (!match && qPhonParts.length > 1) {
          match = listaTurma.find(a => {
            const aPhonParts = foneticaGlobal(a.nome).split(/\s+/);
            const firstMatch = aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
            const lastMatch = aPhonParts.some((ap, idx) => idx > 0 && qPhonParts.slice(1).some(qp => ap === qp || ap.startsWith(qp) || qp.startsWith(ap)));
            return firstMatch && lastMatch;
          });
        }
        if (!match && qParts.length > 1) {
          match = listaTurma.find(a => {
            const aNorm = removerAcentosGlobal(a.nome);
            return qParts.every(p => aNorm.includes(p));
          });
        }
        if (!match && qPhonParts.length === 1) {
          const candidatos = listaTurma.filter(a => {
            const aPhonParts = foneticaGlobal(a.nome).split(/\s+/);
            return aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
          });
          if (candidatos.length >= 1) match = candidatos[0];
        }

        const nomeBase = match ? match.nome : trimmed;
        const preposicoes = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
        const palavras = nomeBase
          .trim()
          .replace(/\.$/, '')
          .split(/\s+/)
          .map((p: string) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
          .filter((p: string) => !preposicoes.has(p.toLowerCase()));

        if (palavras.length === 0) return 'Estudante';
        if (palavras.length === 1) return palavras[0];

        const primeiroNome = palavras[0];
        const segundoNome = palavras[1] || '';

        const mesmoPrimeiroNome = listaTurma.filter((a: any) => {
          const aFirst = a.nome.trim().split(/\s+/)[0];
          return foneticaGlobal(aFirst) === foneticaGlobal(primeiroNome);
        });

        if (mesmoPrimeiroNome.length > 1) {
          const mesmoSegundoNomeInicial = mesmoPrimeiroNome.filter((a: any) => {
            const aPalavras = a.nome.trim().split(/\s+/).filter((p: string) => !preposicoes.has(p.toLowerCase()));
            const aSeg = aPalavras[1] || '';
            return aSeg && segundoNome && aSeg[0].toUpperCase() === segundoNome[0].toUpperCase();
          });

          if (mesmoSegundoNomeInicial.length > 1 && palavras[2]) {
            return `${primeiroNome} ${segundoNome[0].toUpperCase()}. ${palavras[2][0].toUpperCase()}.`;
          }
          const inicial = segundoNome ? `${segundoNome[0].toUpperCase()}.` : '';
          return `${primeiroNome} ${inicial}`.trim();
        }

        if (!match && palavras.length > 1) {
          return `${primeiroNome} ${segundoNome[0].toUpperCase()}.`;
        }

        return primeiroNome;
      };
      
      const promptUser = `
CONSOLIDAÇÃO DE BOLETIM DIÁRIO DE FREQUÊNCIA E CRUZAMENTO DE FALTAS CONSECUTIVAS:

PARÂMETROS OFICIAIS DO SISTEMA ESCOLAR:
- Data da Apuração: ${data || new Date().toLocaleDateString('pt-BR')}
- Período/Turno: ${turno}
- Etapa/Segmento: ${etapa}
- NÚMERO EXATO DE ALUNOS MATRICULADOS ATIVOS NO TURNO/ETAPA: ${matriculadosReais} alunos ativos
(ATENÇÃO: Use OBRIGATORIAMENTE este valor exato ${matriculadosReais} no balanço. NUNCA utilize 500 ou qualquer número estimado!)

MENSAGENS BRUTAS DE CHAMADA ENVIADAS PELOS PROFESSORES (WHATSAPP):
"""
${mensagensProfessores}
"""

REGISTROS DE ATRASOS / ENTRADAS TARDIAS REGISTRADOS NO SISTEMA HOJE:
${JSON.stringify(atrasosRegistrados, null, 2)}

REGISTROS DE SAÍDAS ANTECIPADAS NO SISTEMA HOJE:
${JSON.stringify(saidasAntecipadasRegistradas, null, 2)}

HISTÓRICO DE BOLETINS ANTERIORES / AUSÊNCIAS PRÉVIAS (PARA CRUZAMENTO DE FALTAS CONSECUTIVAS):
${JSON.stringify(historicoBoletinsAnteriores.slice(0, 5), null, 2)}

AMOSTRA DE ALUNOS ATIVOS DA ESCOLA (BASE OFICIAL PARA CRUZAMENTO):
${JSON.stringify(alunosAtivos.slice(0, 150).map((a: any) => ({
  nome: a.nome,
  turma: a.turma,
  ra: a.ra,
  presenca: a.presenca_atual || a.presenca_anual,
  totalFaltas: a.total_faltas,
  historicoFaltasRecentes: a.faltas_consecutivas || 0
})), null, 2)}

DIRETRIZES ESTRITAS:
1. GERE O BOLETIM NO PADRÃO OFICIAL EXATO DA ESCOLA CLÓVIS DE LUCCA:
   - Formate as turmas de forma padronizada (ex: 6º A, 6º B, 6º C, 6º D, 7º A, 7º B, 7º C, 7º D, 8º A, 8º B, 8º C, 9º A, 9º B, 9º C para Ensino Fundamental Manhã, ou 1º A, 2º A, etc. se Ensino Médio).
   - REGRA CRÍTICA DE LGPD (LEI GERAL DE PROTEÇÃO DE DADOS):
     NO BOLETIM PÚBLICO PARA OS PAIS NO WHATSAPP, NÃO REVELE INFORMAÇÕES PESSOAIS EXCESSIVAS! SOBRENOMES COMPLETOS SÃO TERMINANTEMENTE PROIBIDOS!
     • SE O ALUNO É O ÚNICO COM AQUELE PRIMEIRO NOME NA TURMA, ESCREVA APENAS O PRIMEIRO NOME, SEM INICIAL E SEM SOBRENOME (ex: "Marina", "Matheus", "Thalles", "Fátima", "Helloa", "Julia", "Mirella", "Rafael", "Yssac", "Josué", "Samuel", "Felipe", "Gabriely", "Kamilly", "Luana", "Pietro", "Rafaela", "Arthur", "Leonardo", "Melissa", "Flávia", "Lucas", "Alana", "Eduarda", "Erik", "Guilherme", "Kaio", "Beatriz", "Ronaldo", "Anderson", "Barbara", "Cristopher", "Davi", "Kauã", "Lívia", "Luan", "Murilo", "Valentina", "Bryan", "Douglas", "Evellyn", "Caleb", "Fernanda", "Kaique", "Nicolly", "Willian", "Karoline", "Lais", "Lorenna", "Millena", "Victória", "Alexia", "Ingrid", "Jhulia", "Jonatas", "Kauan", "Kimberly", "Melissa")! NUNCA coloque inicial de sobrenome para quem é único na turma (isso revela dados desnecessários)!
     • Use inicial do segundo nome/sobrenome com ponto final (ex: "Ana B.", "Pedro G.", "Alexandre S.", "Ana C.", "João M.", "Lorenzo G.", "Pedro H.", "Sophia E.", "Emily S.", "Sophia N.", "Arthur H.", "Victor H.", "Hiago G.", "Hiago P.", "Enzo G.", "Enzo M.", "Arthur H. S.") APENAS e EXCLUSIVAMENTE quando houver mais de um aluno com o mesmo primeiro nome na mesma turma!
   - ATRASADOS:
     • Formate como: "• [Turma]: [Nome] ([Horário e observação simples de entrada])." (ex: "• 6º A: Rhay G. (07h19), Julia G. (07h35).", "• 6º B: Isabella S. (07h25 - Entrada durante a 1ª aula).", "• 7º D: Arthur R. (07h20), Natanael D. (07h53 - Entrada na 2ª aula).")
   - SAÍDAS ANTECIPADAS:
     • REGRA EXPRESSA DO USUÁRIO: "No caso de saidas antecipadas só devemos saber a hora que saiu. Não coloque justificativas nem nada na mensagem."
     • Se não houver saídas registradas no turno, escreva exatamente: "• Sem ocorrências registradas no turno."
     • Se houver saídas, coloque APENAS o nome do aluno e o horário ou período em que saiu (ex: "• 8º C: Lyan (6ª aula)." ou "• 8º C: Lyan (12h20)."). NUNCA coloque justificativas, diagnósticos, sintomas, consultas médicas ou motivos de qualquer natureza!
   - NUNCA INCLUA SEÇÃO DE ATESTADOS MÉDICOS NO BOLETIM DO WHATSAPP! Motivos médicos são dados pessoais sensíveis protegidos por lei (LGPD) e não podem ser divulgados para os pais no grupo. Passe de Saídas Antecipadas diretamente para Balanço do Turno.
   - BALANÇO DO TURNO:
     • Total de Matriculados (${turno}): ${matriculadosReais} alunos (conforme base de dados ativa do módulo Alunos)
     • Total de Ausências Integrais: X faltas confirmadas
     • Índice de Faltas: Calculado exatamente como (Total Ausências / ${matriculadosReais} * 100) com 1 casa decimal e vírgula (ex: 22,8%) das cadeiras vazias
     • Total de Atrasos / Entradas Tardias: Z registros na portaria/secretaria
   - MENSAGEM FINAL:
Lembramos que os minutos iniciais das aulas são preciosos para a explicação dos conteúdos. Caso a ausência tenha ocorrido por recomendação de saúde, favor apresentar o atestado médico na secretaria da unidade escolar.

Contamos com o apoio e o empenho de todos!

Atenciosamente,
Direção e Equipe Gestora

2. CRUZE AS FALTAS CONSECUTIVAS E GERE O ALERTA EXCLUSIVO DA EQUIPE GESTORA:
   - Cruze cada aluno ausente com a lista de alunos ATIVOS da turma no sistema.
   - Identifique quem está acumulando 3 ou mais faltas consecutivas (LIMIAR CRÍTICO - Resolução SEDUC nº 39/2023 - Busca Ativa Obrigatória).
   - Identifique quem está com 2 faltas consecutivas (Atenção / Preventivo).
   - No relatório da gestão, forneça o Nome Completo Oficial do sistema, a Turma, o RA oficial, o número de faltas consecutivas, o nível de risco e a ação imediata sugerida.
`;

      const systemInstruction = `
Você é o Especialista em Gestão Escolar, Frequência e Busca Ativa da E.E. Clóvis de Lucca.
Seu objetivo é analisar as chamadas dos professores (WhatsApp), atrasos e dados dos alunos ATIVOS do sistema escolar para:
1. Produzir o Boletim Diário Oficial formatado perfeitamente para envio no WhatsApp das famílias respeitando RIGOROSAMENTE a LGPD:
   - Se o primeiro nome do aluno for único na turma, coloque APENAS o primeiro nome (ex: "Erik", "Wendel", "Yohana", "Natanael", "Alana", "Eduarda", "Guilherme", "Kaio", "Marina", "Matheus", "Thalles", "Beatriz", "Ronaldo"). Não coloque iniciais de quem é único!
   - Coloque inicial com ponto (ex: "Arthur H.", "Hiago G.", "Hiago P.", "Ana B.", "Ana C.", "Arthur H. S.") APENAS quando houver mais de um aluno com o mesmo primeiro nome na mesma turma.
   - Em saídas antecipadas, coloque APENAS o nome e o horário de saída (ex: "• 8º C: Lyan (6ª aula)."). É TERMINANTEMENTE PROIBIDO colocar justificativas, motivos ou informações médicas na mensagem!
   - NUNCA inclua seção de atestados médicos ou dados médicos de alunos no boletim do WhatsApp (LGPD).
2. Identificar alunos com faltas consecutivas (cruzamento com a base de alunos ativos) e alertar a Equipe Gestora com base na Resolução SEDUC nº 39/2023.

Você deve responder ESTRITAMENTE em formato JSON com o seguinte schema:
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
    "6º A": ["Ana B.", "Marina", "Matheus", "Pedro G.", "Thalles"],
    "7º D": ["Alana", "Arthur H.", "Eduarda", "Erik", "Guilherme", "Kaio", "Victor H."]
  },
  "atrasadosPorTurma": {
    "6º A": ["Rhay G. (07h19)", "Julia G. (07h35)"]
  },
  "saidasPorTurma": {},
  "alertaEquipeGestora": {
    "totalAlunosConsecutivos": 6,
    "resumoExecutivo": "Identificados X alunos com faltas consecutivas que demandam intervenção imediata...",
    "alunosCriticos3Mais": [
      {
        "nome": "NOME COMPLETO DO ALUNO",
        "turma": "7º D",
        "ra": "0001...",
        "diasConsecutivos": 3,
        "nivelRisco": "CRÍTICO",
        "motivoDestaque": "Atingiu 3 ausências consecutivas injustificadas (Resolução SEDUC 39/2023).",
        "acaoSugerida": "Ligar hoje para a família e lavrar Convocação Presencial na Busca Ativa."
      }
    ],
    "alunosAlerta2": [
      {
        "nome": "NOME COMPLETO DO ALUNO",
        "turma": "6º B",
        "ra": "0001...",
        "diasConsecutivos": 2,
        "nivelRisco": "ATENÇÃO",
        "motivoDestaque": "2ª ausência consecutiva registrada.",
        "acaoSugerida": "Contato preventivo via WhatsApp da Busca Ativa."
      }
    ],
    "orientacoesSEDUC39": "Conforme a Resolução SEDUC nº 39/2023, após 3 faltas consecutivas sem justificativa, a escola deve registrar intervenção imediata de Busca Ativa..."
  }
}
`;

      const modelosDisponiveis = sortCandidatesByHealth([
        { model: 'gemini-3.5-flash-lite' },
        { model: 'gemini-helium' }
      ]).map(c => c.model);
      let jsonResult: any;
      let sucesso = false;

      if (ai) {
        for (const modelo of modelosDisponiveis) {
          if (sucesso) break;
          try {
            const configPayload: any = {
              systemInstruction,
              responseMimeType: 'application/json'
            };
            const generatePromise = ai.models.generateContent({
              model: modelo,
              contents: promptUser,
              config: configPayload
            });
            const timeoutPromise = new Promise<never>((_, reject) => 
              setTimeout(() => reject(new Error('Timeout de 12s na API do modelo')), 12000)
            );
            const response = await Promise.race([generatePromise, timeoutPromise]);

            const responseText = response.text || '{}';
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
          } catch (callErr: any) {
            const isQuota = callErr.message?.includes('429') || callErr.message?.includes('quota') || callErr.status === 429 || callErr.message?.includes('RESOURCE_EXHAUSTED');
            if (isQuota) {
              console.info(`[API AI Boletim Diário] Cota no modelo ${modelo}. Alternando para próximo modelo ou contingência...`);
            } else {
              console.warn(`[API AI Boletim Diário] Falha/Timeout no modelo ${modelo}:`, callErr.message);
            }
          }
        }
      }

      if (!sucesso || !jsonResult || !jsonResult.boletimFormatado) {
        console.warn('[API AI Boletim Diário] Acionando gerador analítico de contingência para o Boletim Diário');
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

      // Garantir integridade oficial dos dados do balanço com a base do sistema escolar
      if (jsonResult) {
        if (!jsonResult.balanco) jsonResult.balanco = {};
        jsonResult.balanco.totalMatriculados = matriculadosReais;

        const ausencias = Number(jsonResult.balanco.totalAusencias || 0);
        if (matriculadosReais > 0) {
          const taxa = ((ausencias / matriculadosReais) * 100).toFixed(1);
          jsonResult.balanco.indiceFaltas = `${taxa.replace('.', ',')}%`;
        }

        if (typeof jsonResult.boletimFormatado === 'string') {
          const ausencias = Number(jsonResult.balanco.totalAusencias || 0);
          const taxa = matriculadosReais > 0 ? ((ausencias / matriculadosReais) * 100).toFixed(1) : '0,0';
          jsonResult.boletimFormatado = jsonResult.boletimFormatado
            .replace(/•?\s*Total de (?:Alunos )?Matriculados[^\n]*:\s*\d+[^\n]*/gi, `• Total de Matriculados (${turno}): ${matriculadosReais} alunos`)
            .replace(/•?\s*Índice (?:Geral )?de Faltas:[^\n]*/gi, `• Índice de Faltas: ${taxa.replace('.', ',')}% das cadeiras vazias`);

          // 1. Remover qualquer seção de atestados médicos ou justificativas (violação da LGPD no boletim público dos pais)
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
            /📄\s*ATESTADOS[\s\S]*?(?=📊\s*BALANÇO|$)/i,
            ''
          );

          // 2. Limpar saídas antecipadas para manter EXCLUSIVAMENTE nome e hora/aula (sem justificativas!)
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
            /(🚪\s*SAÍDAS\s*ANTECIPADAS[\s\S]*?)(📊\s*BALANÇO\s*DO\s*TURNO|$)/i,
            (bloco: string, headerESaidas: string, proximoHeader: string) => {
              const linhas = headerESaidas.split('\n');
              const linhasLimpas = linhas.map(l => {
                if (l.trim().startsWith('•') && !l.includes('Sem ocorrências')) {
                  const horaMatch = l.match(/(\d{1,2}[h:]\d{0,2}|\d+[ªº°]?\s*aula)/i);
                  let horaTexto = '';
                  if (horaMatch) {
                    horaTexto = horaMatch[1].replace(':', 'h').trim();
                    if (/^\d+aula$/i.test(horaTexto)) {
                      horaTexto = horaTexto.replace(/(\d+)aula/i, '$1ª aula');
                    }
                  }
                  const partes = l.split(':');
                  const prefixo = partes[0] + ': ';
                  const resto = partes.slice(1).join(':').trim();
                  const nomeMatch = resto.match(/^([^(.]+)/);
                  const nomeBruto = nomeMatch ? nomeMatch[1].trim() : resto.trim();
                  const infoHora = horaTexto ? ` (${horaTexto})` : '';
                  return `${prefixo}${nomeBruto}${infoHora}.`;
                }
                return l;
              });
              return linhasLimpas.join('\n').trimEnd() + '\n\n' + proximoHeader;
            }
          );

          // 3. Se houver saídas detectadas pelo fallback que o modelo LLM tenha deixado passar em branco:
          if (jsonResult.boletimFormatado.includes('🚪 SAÍDAS ANTECIPADAS\n• Sem ocorrências') || jsonResult.boletimFormatado.includes('🚪 SAÍDAS ANTECIPADAS\r\n• Sem ocorrências')) {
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
              const linhasSaidas: string[] = [];
              Object.keys(fallbackCheck.saidasPorTurma).forEach(t => {
                const s = fallbackCheck.saidasPorTurma[t] || [];
                if (s.length > 0) linhasSaidas.push(`• ${t}: ${s.join(', ')}.`);
              });
              if (linhasSaidas.length > 0) {
                jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
                  /🚪 SAÍDAS ANTECIPADAS[\r\n]+• Sem ocorrências registradas no turno\./i,
                  `🚪 SAÍDAS ANTECIPADAS\n${linhasSaidas.join('\n')}`
                );
              }
            }
          }

          // 4. Formatar e deduplicar nomes por turma com estrita proteção LGPD EXCLUSIVAMENTE dentro de ALUNOS AUSENTES!
          // (NÃO aplica em atrasos ou saídas para não corromper parênteses e horários)
          jsonResult.boletimFormatado = jsonResult.boletimFormatado.replace(
            /(🛑\s*ALUNOS\s*AUSENTES[\s\S]*?)(⏰|🚪|📊|$)/i,
            (blocoCompleto: string, blocoAusentes: string, proximoBloco: string) => {
              const ausentesFormatados = blocoAusentes.replace(
                /(•\s*[1-9][º°ª]?\s*[A-D]:\s*)([^\n]+)/g,
                (match: string, prefixo: string, listaNomes: string) => {
                  const turmaRef = prefixo.replace(/[•:\s]/g, '');
                  const cleanNomes = listaNomes.trim().replace(/\.\s*$/, '');
                  const nomes = cleanNomes.split(/,\s*/).map(n => n.trim()).filter(Boolean);
                  const nomesUnicos: string[] = [];
                  const seen = new Set<string>();
                  nomes.forEach(n => {
                    const nFormatado = formatarNomeLGPDGlobal(n, turmaRef);
                    const norm = nFormatado.toLowerCase();
                    if (!seen.has(norm)) {
                      seen.add(norm);
                      nomesUnicos.push(nFormatado);
                    }
                  });
                  return prefixo + nomesUnicos.join(', ') + '.';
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
    } catch (err: any) {
      console.error('[API AI Boletim Diário] Erro crítico:', err.message);
      try {
        const fallback = gerarBoletimDiarioFallback(req.body);
        res.json({
          success: true,
          data: fallback
        });
      } catch (fErr: any) {
        res.status(500).json({
          error: 'Erro ao gerar boletim diário com IA',
          details: err.message
        });
      }
    }
  });

  // ==========================================
  // ROTA DE IA: MAPEAMENTO COMPORTAMENTAL DE ATRASOS E FALTAS & PROJEÇÃO PREDITIVA 2027
  // Cruza a 3ª métrica de faltas (desconsiderando licenças/afastamentos) para ações pedagógicas em tempo real
  // ==========================================
  app.post('/api/ai/analise-comportamental-2027', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para análise comportamental.' });
      }
      if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: análise comportamental restrita à Gestão, PAAC e Secretaria.' });
      }
      let anoVigFallback = String(new Date().getFullYear());
      try {
        anoVigFallback = String((await obterAnoLetivoConfigServer(await getDatabase())).anoLetivo);
      } catch {}
      const {
        turma = 'TODAS',
        dataReferencia = new Date().toISOString().split('T')[0],
        chamadaHoje = [],
        estatisticas = {},
        historicoResumo = null,
        anoLetivoAlvo = anoVigFallback
      } = req.body;

      const ai = getSharedGeminiClient();

      const totalMatriculados = Number(estatisticas.total || (Array.isArray(chamadaHoje) ? chamadaHoje.length : 0));
      const totalPresentes = Number(estatisticas.presentes || 0);
      const totalAtrasados = Number(estatisticas.atrasados || 0);
      const totalFaltosos = Number(estatisticas.faltosos || 0);
      const totalLicencas = Number(estatisticas.licencas || 0);

      const amostraEstudantes = (Array.isArray(chamadaHoje) ? chamadaHoje : []).slice(0, 100).map((st: any) => ({
        nome: st.nome,
        ra: st.ra,
        turma: st.turma,
        statusHoje: st.status || 'presente',
        horarioAtraso: st.horarioAtraso || '',
        motivoLicenca: st.motivoLicenca || '',
        faltasTotais: Number(st.faltasTotais || 0),
        licencasAfastamentos: Number(st.licencasAfastamentos || 0),
        faltasEfetivas: Number(st.faltasEfetivas ?? Math.max(0, Number(st.faltasTotais || 0) - Number(st.licencasAfastamentos || 0))),
        atrasosAcumulados: Number(st.atrasosAcumulados || 0),
        atrasosConsecutivos: Number(st.atrasosConsecutivos || 0),
        faltasConsecutivas: Number(st.faltasConsecutivas || 0)
      }));

      let jsonResult: any = null;

      if (ai) {
        try {
          const promptSistema = `Você é o Especialista em Inteligência Pedagógica e Análise Comportamental da Escola Estadual Professor Clóvis de Lucca (Programa Ensino Integral - PEI São Paulo).
Sua missão é realizar um Mapeamento Comportamental Preditivo de Faltas e Atrasos para orientar ações em TEMPO REAL e antecipar o comportamento dos estudantes para o Ano Letivo de ${anoLetivoAlvo}.

DIRETRIZ DA TERCEIRA INFORMAÇÃO DE FALTAS:
- 1ª Métrica: Faltas Totais/Brutas (registro geral de todas as ausências).
- 2ª Métrica: Licenças, Afastamentos Médicos e Dispensas Legais (ausências com atestado ou justificativa de saúde).
- 3ª Métrica CRÍTICA (Faltas Efetivas): Faltas Reais = Faltas Totais - Licenças/Afastamentos. Esta métrica desconsidera problemas médicos e mede o real descompromisso/afastamento pedagógico do aluno, servindo como o termômetro principal de Busca Ativa e Tutoria.

REQUISITO DE SAÍDA:
Retorne EXCLUSIVAMENTE um objeto JSON válido, sem crases markdown adicionais, no formato:
{
  "diagnosticoGeral": "Texto executivo sintetizando a frequência do dia, o comportamento de atrasos, os padrões por dia da semana e a relevância da 3ª métrica para as decisões gestoras.",
  "padroesDetectados": [
    {
      "titulo": "ex: Atrasos Reincidentes na 1ª Aula / Segundas-feiras",
      "descricao": "Explicação detalhada do padrão comportamental identificado.",
      "grau": "ALTO" | "MODERADO" | "LEVE",
      "alunosImpactados": 5
    }
  ],
  "analiseTerceiraMetrica": {
    "explicacao": "Detalhamento de como a distinção entre faltas médicas e faltas não justificadas impacta o foco de intervenção da equipe.",
    "totalFaltasBrutas": 100,
    "totalLicencasAfastamentos": 25,
    "totalFaltasEfetivas": 75,
    "conclusaoPedagogica": "Recomendação direta sobre onde concentrar esforços de Busca Ativa."
  },
  "projecaoRisco2027": [
    {
      "ra": "RA do aluno",
      "nome": "Nome do estudante",
      "turma": "Turma atual",
      "nivelRisco": "CRÍTICO" | "ATENÇÃO" | "ESTÁVEL",
      "motivo": "Por que este aluno requer acompanhamento preventivo para 2027.",
      "acaoTutoria2027": "Pauta obrigatória a ser trabalhada pelo Tutor PEI em 2027."
    }
  ],
  "acoesImediatas": [
    {
      "prioridade": "IMEDIATA" | "SEMANAL" | "PLANEJAMENTO 2027",
      "titulo": "Título da ação",
      "descricao": "Instrução pedagógica operacional",
      "responsavel": "Equipe Gestora / CGPG / Tutores"
    }
  ]
}`;

          const promptUser = `DADOS ATUAIS DA APURAÇÃO:
- Data de Referência: ${dataReferencia}
- Turma Selecionada: ${turma}
- Ano Letivo Alvo: ${anoLetivoAlvo}
- Total Matriculados: ${totalMatriculados}
- Presentes Hoje: ${totalPresentes} (${totalMatriculados > 0 ? ((totalPresentes / totalMatriculados) * 100).toFixed(1) : 0}%)
- Atrasos Hoje: ${totalAtrasados}
- Faltas Injustificadas Hoje: ${totalFaltosos}
- Licenças / Afastamentos Médicos Hoje: ${totalLicencas}
- Totais Acumulados na Seleção -> 1ª Métrica (Faltas Brutas): ${Number(estatisticas.somaFaltasTotais || 0)} | 2ª Métrica (Licenças): ${Number(estatisticas.somaLicencas || 0)} | 3ª Métrica (Faltas Efetivas): ${Number(estatisticas.somaFaltasEfetivas || 0)}

HISTÓRICO COMPORTAMENTAL AGREGADO DE CHAMADAS ANTERIORES:
${historicoResumo ? JSON.stringify(historicoResumo, null, 2) : 'Primeira apuração em registro diário.'}

AMOSTRA DE ALUNOS COM AS 3 MÉTRICAS DE FALTAS:
${JSON.stringify(amostraEstudantes, null, 2)}

Analise os padrões comportamentais, destaque a 3ª métrica de faltas efetivas e projete os planos de ação preventiva para ${anoLetivoAlvo}.`;

          for (const modeloAnalise of ['gemini-3.5-flash-lite', 'gemini-helium']) {
            try {
              const response = await ai.models.generateContent({
                model: modeloAnalise,
                contents: promptUser,
                config: {
                  systemInstruction: promptSistema,
                  responseMimeType: 'application/json'
                }
              });

              const rawText = response.text ? response.text.trim() : '';
              const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
              jsonResult = JSON.parse(cleanJson);
              if (jsonResult && jsonResult.diagnosticoGeral) break;
            } catch (mErr: any) {
              console.warn(`[API AI Analise 2027] Modelo ${modeloAnalise} falhou:`, mErr?.message);
            }
          }
        } catch (geminiErr: any) {
          console.warn('[API AI Analise 2027] Falha no Gemini, alternando para contingência determinística:', geminiErr.message);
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
    } catch (err: any) {
      console.error('[API AI Analise 2027] Erro geral:', err.message);
      res.status(500).json({ error: 'Erro ao processar análise comportamental com IA', details: err.message });
    }
  });

  // ==========================================
  // ROTA DE IA: ANÁLISE E SEPARAÇÃO DE FREQUÊNCIA E BUSCA ATIVA POR SEGMENTO (FUNDAMENTAL vs MÉDIO)
  // ==========================================
  app.post('/api/ai/analise-busca-ativa-segmentos', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para análise de Busca Ativa.' });
      }
      if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: análise de Busca Ativa restrita à Gestão, PAAC e Secretaria.' });
      }
      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Chave da API Gemini não configurada no servidor.',
          details: 'Verifique a variável GEMINI_API_KEY em Settings > Secrets.'
        });
      }

      const {
        dataReferencia = new Date().toISOString().slice(0, 10),
        totalEstudantesAtivos = 0,
        filtroAplicado = 'TODOS',
        resumoGeral = {},
        ensinoFundamental = {},
        ensinoMedio = {}
      } = req.body || {};

      const itemBuscaAtivaSchema = {
        type: Type.OBJECT,
        properties: {
          estudanteOuTurma: {
            type: Type.STRING,
            description: 'Nome do estudante (com turma) ou turma prioritária presente nos dados.'
          },
          ra: {
            type: Type.STRING,
            description: 'RA do estudante exatamente como enviado no JSON, ou string vazia se for turma/grupo.'
          },
          situacao: {
            type: Type.STRING,
            description: 'Dados objetivos (ex: frequência %, faltas consecutivas ou quantidade de atrasos registrados).'
          },
          ultimoContatoEEncaminhamento: {
            type: Type.STRING,
            description: 'Síntese objetiva do último contato com responsáveis (data, canal, retorno ou ausência de contato) e encaminhamentos (CT, MP, SED) já existentes.'
          },
          proximoPasso: {
            type: Type.STRING,
            description: 'Ação prática imediata de busca ativa considerando o histórico de contatos e encaminhamentos (ex: 1º contato via WhatsApp/ligação, cobrança de retorno, convocação presencial, ofício/Conselho Tutelar).'
          }
        },
        required: ['estudanteOuTurma', 'ra', 'situacao', 'ultimoContatoEEncaminhamento', 'proximoPasso']
      };

      const segmentSchema = {
        type: Type.OBJECT,
        properties: {
          nivelPrioridade: {
            type: Type.STRING,
            description: 'CRÍTICA, ATENÇÃO ou CONTROLADA'
          },
          panorama: {
            type: Type.STRING,
            description: 'Síntese objetiva (2-3 frases) da situação de frequência/presença, faltas consecutivas, atrasos e efetividade dos últimos contatos e encaminhamentos neste segmento.'
          },
          buscaAtivaFaltasEPresenca: {
            type: Type.ARRAY,
            items: itemBuscaAtivaSchema,
            description: 'Até 5 prioridades concretas de Busca Ativa focadas em faltas consecutivas e baixa presença/frequência, considerando últimos contatos com responsáveis e encaminhamentos.'
          },
          buscaAtivaAtrasos: {
            type: Type.ARRAY,
            items: itemBuscaAtivaSchema,
            description: 'Até 5 prioridades concretas de Busca Ativa focadas nos maiores atrasos registrados, considerando últimos contatos com responsáveis e encaminhamentos.'
          },
          acompanhamentoContatosEEncaminhamentos: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Lista de 2 a 4 pontos objetivos sobre pendências de retorno familiar, casos críticos sem nenhum contato recente e acompanhamento de encaminhamentos (Conselho Tutelar, MP, SED).'
          },
          padroesIdentificados: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Lista de 2 a 4 padrões concretos observados entre frequência, faltas consecutivas, atrasos e resposta das famílias.'
          },
          acoesPraticas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                foco: { type: Type.STRING, description: 'FALTAS, ATRASOS, PRESENÇA ou ENCAMINHAMENTO' },
                acao: { type: Type.STRING, description: 'Ação prática imediata considerando o estágio atual dos contatos/encaminhamentos' },
                responsavelSugerido: { type: Type.STRING, description: 'Ex: Vice-Direção, CGPG, Secretaria, Tutoria, Direção' },
                prazo: { type: Type.STRING, description: 'Ex: Imediato (24h), Esta semana, Quinzenal' }
              },
              required: ['foco', 'acao', 'responsavelSugerido', 'prazo']
            }
          }
        },
        required: [
          'nivelPrioridade',
          'panorama',
          'buscaAtivaFaltasEPresenca',
          'buscaAtivaAtrasos',
          'acompanhamentoContatosEEncaminhamentos',
          'padroesIdentificados',
          'acoesPraticas'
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

      let rawText = '';
      let lastSegErr: any = null;
      for (const modeloSeg of ['gemini-3.5-flash-lite', 'gemini-helium']) {
        try {
          const response = await ai.models.generateContent({
            model: modeloSeg,
            contents: `Analise os dados reais de frequência/presença, faltas consecutivas, maiores atrasos registrados, últimos contatos com responsáveis e encaminhamentos (Conselho Tutelar, Ministério Público, SED) da E.E. Professor Clóvis de Lucca (PEI - São Paulo), separando rigorosamente Ensino Fundamental e Ensino Médio para orientar a Busca Ativa diária.\n\nDADOS CONSOLIDADOS:\n${JSON.stringify(dadosCompactos)}`,
            config: {
              ...(modeloSeg === 'gemini-helium' ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              systemInstruction: `Você é especialista em Gestão Escolar e Busca Ativa (SEDUC-SP / PEI).
Regras obrigatórias:
- Baseie-se estritamente nos números, turmas, estudantes, RAs, últimos contatos e encaminhamentos fornecidos no JSON de entrada. Jamais invente nomes, RAs, datas ou contatos.
- Ajude operacionalmente a equipe a executar a Busca Ativa nas TRÊS frentes: (1) Faltas consecutivas e baixa presença, (2) Maiores atrasos registrados, e (3) Follow-up de contatos com responsáveis e encaminhamentos formais.
- Considere sempre o histórico real de contato do estudante ao sugerir o próximo passo:
  * Sem nenhum contato registrado → orientar 1º contato imediato (WhatsApp/ligação) com registro no Dossiê.
  * Último contato "Sem Resposta" ou "Aguardando Retorno" há vários dias → orientar nova tentativa por outro canal, convocação presencial ou notificação formal.
  * Responsável já atendeu/compareceu mas faltas ou atrasos continuam → orientar revisão de combinado, termo de ciência ou encaminhamento em rede.
  * Já encaminhado ao Conselho Tutelar / MP / SED → orientar cobrança de devolutiva e monitoramento contínuo da presença.
- Separe com clareza Ensino Fundamental (6º ao 9º ano) e Ensino Médio (1ª à 3ª série).
- Se não houver casos críticos em uma lista (ex: atrasos ou faltas em um segmento), retorne a lista vazia [] e explique brevemente no panorama.
- Seja objetivo, claro e pronto para ação imediata.`,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  resumoExecutivo: {
                    type: Type.STRING,
                    description: 'Visão executiva geral da escola (presença, faltas consecutivas, atrasos e situação dos contatos/encaminhamentos) em 2 a 3 frases objetivas.'
                  },
                  comparativoEntreSegmentos: {
                    type: Type.STRING,
                    description: 'Comparação direta destacando onde priorizar busca ativa de faltas, de atrasos e de cobrança de retornos entre Ensino Fundamental e Ensino Médio.'
                  },
                  ensinoFundamental: segmentSchema,
                  ensinoMedio: segmentSchema
                },
                required: ['resumoExecutivo', 'comparativoEntreSegmentos', 'ensinoFundamental', 'ensinoMedio']
              }
            }
          });
          rawText = (response.text || '').trim();
          if (rawText) break;
        } catch (segErr: any) {
          lastSegErr = segErr;
          console.warn(`[API AI Busca Ativa Segmentos] Modelo ${modeloSeg} falhou:`, segErr?.message);
        }
      }

      if (!rawText) {
        if (lastSegErr) throw lastSegErr;
        return res.status(502).json({
          error: 'A API Gemini retornou uma resposta vazia.',
          details: 'Tente novamente em alguns instantes.'
        });
      }

      const parsed = JSON.parse(rawText);
      res.json({
        success: true,
        data: parsed,
        geradoEm: new Date().toISOString()
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.code) || 500;
      const msg = String(err?.message || 'Erro ao processar análise por segmento com Gemini.');
      console.error('[API AI Busca Ativa Segmentos] Erro:', msg);
      if (status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error: 'Limite temporário de requisições da API Gemini atingido (429).',
          details: 'Aguarde alguns instantes ou verifique a cota da chave em Settings > Secrets.'
        });
      }
      if (status === 403 || status === 400 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        return res.status(status === 403 ? 403 : 400).json({
          error: 'Falha de autenticação com a API Gemini.',
          details: 'Verifique a chave configurada em Settings > Secrets.'
        });
      }
      res.status(500).json({
        error: 'Erro ao gerar análise inteligente por segmento.',
        details: msg
      });
    }
  });

  // ==========================================
  // ROTA DE IA: MENSAGEM DIÁRIA DOS FALTOSOS & ATRASADOS PARA OS PAIS (WHATSAPP + LGPD)
  // ==========================================
  app.post('/api/ai/mensagem-faltosos-dia', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para gerar comunicado diário.' });
      }
      if (['PROFESSOR', 'PROF_AEE', 'PROF_RECOMPOSICAO'].includes(realUser.realRole)) {
        return res.status(403).json({ error: 'Acesso negado: comunicado diário restrito à Gestão, PAAC e Secretaria.' });
      }
      let anoVigDefault = String(new Date().getFullYear());
      try {
        anoVigDefault = String((await obterAnoLetivoConfigServer(await getDatabase())).anoLetivo);
      } catch {}
      const {
        data = new Date().toISOString().split('T')[0],
        anoLetivo = anoVigDefault,
        turma = 'TODAS',
        estatisticas = {},
        faltososPorTurma = {},
        atrasadosPorTurma = {},
        faltasConsecutivasAlerta = [],
        atrasosConsecutivosAlerta = [],
        tomComunicado = 'acolhedor'
      } = req.body || {};

      const ai = getSharedGeminiClient();

      let mensagemGerada = '';
      let origem: 'gemini' | 'fallback' = 'fallback';

      if (ai) {
        try {
          const promptSistema = `Você é a Coordenação Pedagógica da Escola Estadual Professor Clóvis de Lucca (Programa Ensino Integral - PEI São Paulo).
Redija a mensagem oficial diária de WhatsApp para o grupo de Pais e Responsáveis sobre os estudantes ausentes e atrasados do dia.

REGRAS ESTRITAS (INVIOLÁVEIS):
1. LGPD RIGOROSA: Utilize EXATAMENTE os nomes já abreviados fornecidos nos dados de entrada (nunca invente sobrenomes nem exponha diagnósticos médicos ou motivos de licença).
2. FORMATO WHATSAPP: Use negrito do WhatsApp (*texto*) e emojis limpos nos cabeçalhos (📋, 🚫, ⏰, 📊, ⚠️) para leitura rápida no celular.
3. ESTRUTURA OBRIGATÓRIA:
   - Cabeçalho institucional da EE Prof. Clóvis de Lucca - PEI com a data e ano letivo.
   - Bloco de Estudantes Ausentes agrupado por turma (se não houver, parabenizar pela presença).
   - Bloco de Entradas Tardias / Atrasos agrupado por turma com horário quando informado.
   - Bloco de Balanço do Dia (Total no segmento, presentes, taxa de frequência, ausências). Nunca exponha detalhes clínicos de licenças.
   - Orientação aos responsáveis adaptada ao tom solicitado ("${tomComunicado}") lembrando o envio de atestado à Secretaria em até 48h e a importância da pontualidade no PEI.
4. Retorne APENAS o texto final pronto para colar no WhatsApp, sem comentários antes ou depois.`;

          const promptUser = `DADOS DA CHAMADA DO DIA:
- Data (YYYY-MM-DD): ${data}
- Ano Letivo: ${anoLetivo}
- Segmento/Turma: ${turma}
- Tom solicitado: ${tomComunicado}
- Estatísticas: ${JSON.stringify(estatisticas)}
- Estudantes Ausentes por Turma (nomes já sanitizados LGPD): ${JSON.stringify(faltososPorTurma)}
- Estudantes Atrasados por Turma (nomes já sanitizados LGPD): ${JSON.stringify(atrasadosPorTurma)}
- Alertas de Reincidência / Faltas Consecutivas (mencionar orientação geral sem expor nome individual com estigma): ${JSON.stringify(faltasConsecutivasAlerta)}
- Alertas de Reincidência / Atrasos em Dias Seguidos (mencionar acolhimento perguntando às famílias se houve algum imprevisto, sem expor nome com estigma): ${JSON.stringify(atrasosConsecutivosAlerta)}`;

          for (const modeloMsg of ['gemini-3.5-flash-lite', 'gemini-helium']) {
            try {
              const response = await ai.models.generateContent({
                model: modeloMsg,
                contents: promptUser,
                config: {
                  systemInstruction: promptSistema
                }
              });

              const textOut = response.text ? response.text.trim() : '';
              if (textOut && textOut.length > 40) {
                mensagemGerada = textOut;
                origem = 'gemini';
                break;
              }
            } catch (mErr: any) {
              console.warn(`[API AI Mensagem Faltosos] Modelo ${modeloMsg} falhou:`, mErr?.message);
            }
          }
        } catch (geminiErr: any) {
          console.warn('[API AI Mensagem Faltosos] Falha no Gemini, usando modelo determinístico:', geminiErr.message);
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
        origem = 'fallback';
      }

      res.json({
        success: true,
        origem,
        mensagem: mensagemGerada
      });
    } catch (err: any) {
      console.error('[API AI Mensagem Faltosos] Erro geral:', err.message);
      const fallback = gerarMensagemFaltososDiaFallback(req.body || {});
      res.json({
        success: true,
        origem: 'fallback',
        mensagem: fallback
      });
    }
  });

  // POST: Leitura e resumo automático de PDF(s) de Apoio Presencial via Gemini 4 Hydrogen
  app.post('/api/ai/resumir-apoio-presencial', async (req, res) => {
    try {
      const realUser = await resolveRealAuthenticatedUser(req);
      if (!realUser) {
        return res.status(401).json({
          error: 'Autenticação obrigatória para analisar PDFs de Apoio Presencial.'
        });
      }
      if (!['DIRETOR', 'SENIOR_GOE', 'VICE_DIRETOR', 'CGPG', 'PAAC', 'SECRETARIA'].includes(realUser.realRole)) {
        return res.status(403).json({
          error: `Acesso negado: Perfil "${realUser.realRole}" não tem permissão para importar Apoio Presencial no módulo Professores.`
        });
      }

      const ai = getSharedGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Chave da API Gemini não configurada no servidor (GEMINI_API_KEY).'
        });
      }

      const bodyFiles = Array.isArray(req.body?.files) && req.body.files.length > 0
        ? req.body.files
        : (req.body?.fileBase64 ? [{ fileName: req.body.fileName || 'apoio_presencial.pdf', fileBase64: req.body.fileBase64 }] : []);

      if (bodyFiles.length === 0) {
        return res.status(400).json({ error: 'Envie ao menos um arquivo PDF de Apoio Presencial.' });
      }

      if (bodyFiles.length > 10) {
        return res.status(400).json({ error: 'Envie no máximo 10 arquivos por requisição para análise.' });
      }

      let usuariosDb: any[] = [];
      try {
        usuariosDb = await getDocs('usuarios');
      } catch (dbErr: any) {
        console.warn('[API Apoio Presencial] Aviso ao carregar lista de usuários:', dbErr?.message);
      }

      const normalizarNomeBusca = (s: string) =>
        String(s || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .replace(/[^A-Z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

      const encontrarProfessorCorrespondente = (nomeExtraido: string) => {
        const alvoNorm = normalizarNomeBusca(nomeExtraido);
        if (!alvoNorm) return null;
        const alvoSemEspacos = alvoNorm.replace(/\s+/g, '');
        const stopWords = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E']);
        const tokensAlvo = alvoNorm.split(' ').filter(t => t.length > 1 && !stopWords.has(t));

        let melhor: { user: any; score: number } | null = null;
        for (const u of usuariosDb) {
          const uNorm = normalizarNomeBusca(u?.nome || '');
          if (!uNorm) continue;
          const uSemEspacos = uNorm.replace(/\s+/g, '');

          if (uNorm === alvoNorm || uSemEspacos === alvoSemEspacos) {
            return u;
          }
          if (uSemEspacos.includes(alvoSemEspacos) || alvoSemEspacos.includes(uSemEspacos)) {
            if (!melhor || 0.95 > melhor.score) {
              melhor = { user: u, score: 0.95 };
            }
            continue;
          }

          const tokensUser = uNorm.split(' ').filter(t => t.length > 1 && !stopWords.has(t));
          if (tokensAlvo.length === 0 || tokensUser.length === 0) continue;
          const inter = tokensAlvo.filter(t => tokensUser.some(tu => tu === t || uSemEspacos.includes(t)));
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

      const extractPdfTextSafe = async (buffer: Buffer): Promise<string> => {
        try {
          return await extractPdfTextFromBuffer(buffer);
        } catch (pdfErr: any) {
          console.warn('[API Apoio Presencial] Extração textual fallback:', pdfErr?.message);
          return '';
        }
      };

      const normalizarDataIso = (rawIso: string, rawBr: string): { iso: string; br: string } => {
        const sIso = String(rawIso || '').trim();
        const sBr = String(rawBr || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(sIso)) {
          const [y, m, d] = sIso.split('-');
          return { iso: sIso, br: /^\d{2}\/\d{2}\/\d{4}$/.test(sBr) ? sBr : `${d}/${m}/${y}` };
        }
        const mBr = sBr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (mBr) {
          return { iso: `${mBr[3]}-${mBr[2]}-${mBr[1]}`, br: sBr };
        }
        const hoje = new Date().toISOString().split('T')[0];
        const [y, m, d] = hoje.split('-');
        return { iso: hoje, br: `${d}/${m}/${y}` };
      };

      const systemInstruction = `Você é um Coordenador Pedagógico da E.E. Clóvis de Lucca (Programa Ensino Integral - SEDUC/SP).
Analise o PDF de "Apoio Presencial" (observação de aula e feedback formativo docente) e devolva um JSON estruturado estritamente fiel ao documento.

REGRAS PARA O RESUMINHO ("resumo"):
1. Escreva em português claro, profissional e direto (texto simples, sem Markdown como **, *, # ou listas com marcadores).
2. Em 1 a 2 parágrafos curtos (cerca de 350 a 700 caracteres no total), sintetize: o que foi observado sobre o objetivo da aula, uso/adaptação de recursos pedagógicos, estratégias de verificação da aprendizagem, engajamento/gestão da turma e os principais aspectos positivos observados.
3. Não invente dados ausentes no PDF. Se algum campo do cabeçalho estiver em branco ou com "-", retorne string vazia "".
4. Em "pontosAtencaoECombinados", sintetize de forma objetiva os "Pontos de Atenção para a Qualificação da Prática Docente" e os "Combinados para as próximas semanas" para registro no Dossiê do Professor.
5. Converta datas brasileiras DD/MM/AAAA para ISO AAAA-MM-DD em "dataApoio", "dataFeedback" e "dataConclusaoCiclo".`;

      const isQuotaErrApoio = (err: any): boolean => {
        const status = Number(err?.status || err?.code || 0);
        const raw = String(err?.message || err || '');
        const lower = raw.toLowerCase();
        return (
          status === 429 ||
          raw.includes('"code":429') ||
          raw.includes('RESOURCE_EXHAUSTED') ||
          lower.includes('quota') ||
          lower.includes('rate limit')
        );
      };

      const apoioCandidatesBase: Array<{ model: string; thinkingLevel?: ThinkingLevel; timeoutMs: number }> = [
        { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 22000 },
        { model: 'gemini-helium', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 32000 }
      ];

      const apoioResponseSchema = {
        type: Type.OBJECT,
        properties: {
          nomeDocente: { type: Type.STRING, description: 'Nome completo do docente observado.' },
          componenteCurricular: { type: Type.STRING, description: 'Disciplina ou componente curricular.' },
          turma: { type: Type.STRING, description: 'Turma observada.' },
          nomeGestor: { type: Type.STRING, description: 'Nome do gestor que realizou o apoio.' },
          cargoGestor: { type: Type.STRING, description: 'Cargo do gestor, se informado.' },
          dataApoio: { type: Type.STRING, description: 'Data do apoio no formato YYYY-MM-DD.' },
          dataApoioBR: { type: Type.STRING, description: 'Data do apoio no formato DD/MM/YYYY.' },
          dataFeedback: { type: Type.STRING, description: 'Data do feedback no formato YYYY-MM-DD, ou vazio.' },
          dataConclusaoCiclo: { type: Type.STRING, description: 'Data de conclusão do ciclo no formato YYYY-MM-DD, ou vazio.' },
          tituloSugerido: { type: Type.STRING, description: 'Título objetivo para o registro no Dossiê do Professor.' },
          resumo: { type: Type.STRING, description: 'Resuminho claro e objetivo da aula observada e aspectos positivos.' },
          pontosAtencaoECombinados: { type: Type.STRING, description: 'Síntese dos pontos de atenção e combinados para as próximas semanas.' }
        },
        required: ['nomeDocente', 'componenteCurricular', 'turma', 'dataApoio', 'tituloSugerido', 'resumo']
      };

      const chamarGeminiApoio = async (
        parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>
      ) => {
        const retryDelaysMs = [0, 1600, 3200];
        let lastErr: any = null;
        const quotaBlockedModels = new Set<string>();

        for (let round = 0; round < retryDelaysMs.length; round++) {
          if (retryDelaysMs[round] > 0) {
            await new Promise(r => setTimeout(r, retryDelaysMs[round]));
          }

          const candidates = sortCandidatesByHealth(apoioCandidatesBase);
          let shouldRetryRound = false;

          for (const cand of candidates) {
            if (round > 0 && quotaBlockedModels.has(cand.model) && quotaBlockedModels.size < candidates.length) {
              continue;
            }
            try {
              const configObj: any = {
                systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: apoioResponseSchema
              };
              if (cand.thinkingLevel) {
                configObj.thinkingConfig = { thinkingLevel: cand.thinkingLevel };
              }
              const resp = await withGeminiTimeout(
                ai.models.generateContent({
                  model: cand.model,
                  contents: [{ role: 'user', parts }],
                  config: configObj
                }),
                cand.timeoutMs,
                cand.model
              );
              const rawJson = String(resp.text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
              const parsed = JSON.parse(rawJson || '{}');
              clearGeminiModelHealth(cand.model);
              return parsed;
            } catch (err: any) {
              lastErr = err;
              if (isQuotaErrApoio(err)) {
                quotaBlockedModels.add(cand.model);
                markGeminiModelQuotaExhausted(cand.model, err);
                shouldRetryRound = true;
                console.warn(`[API Apoio Presencial][rodada ${round + 1}] 429/Quota em ${cand.model}, tentando fallback...`);
                continue;
              }
              if (isTransientGeminiError(err)) {
                markGeminiModelCooldown(cand.model, 25000);
                shouldRetryRound = true;
                console.warn(`[API Apoio Presencial][rodada ${round + 1}] Erro transitório em ${cand.model}:`, String(err?.message || err).slice(0, 160));
                continue;
              }
              throw err;
            }
          }

          if (!shouldRetryRound) break;
        }

        throw lastErr || new Error('Resposta vazia do serviço de IA.');
      };

      const processarArquivoPdf = async (item: { fileName?: string; fileBase64?: string }) => {
        const fileName = String(item?.fileName || 'apoio_presencial.pdf').trim();
        const rawB64 = String(item?.fileBase64 || '').trim();
        const cleanBase64 = rawB64.replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');

        if (!cleanBase64) {
          throw new Error(`Arquivo "${fileName}" sem conteúdo PDF válido.`);
        }

        const buffer = Buffer.from(cleanBase64, 'base64');
        if (buffer.length < 100 || buffer.length > 14 * 1024 * 1024) {
          throw new Error(`Arquivo "${fileName}" possui tamanho inválido (${buffer.length} bytes).`);
        }
        if (buffer.subarray(0, 4).toString('latin1') !== '%PDF') {
          throw new Error(`O arquivo "${fileName}" não é um PDF válido.`);
        }

        const extractedText = (await extractPdfTextSafe(buffer)).trim();
        let parsed: any = null;

        // Caminho leve (somente texto) quando o PDF já possui texto selecionável completo: reduz ~85% o consumo de tokens/cota
        if (extractedText.length >= 220) {
          try {
            const textOnlyPrompt = `Extraia os metadados e gere o resuminho fiel deste documento de Apoio Presencial (arquivo: ${fileName}).\n\nConteúdo completo extraído do PDF:\n${extractedText.slice(0, 14000)}`;
            parsed = await chamarGeminiApoio([{ text: textOnlyPrompt }]);
          } catch (textErr: any) {
            // Se falhou por erro não-cota ou veio incompleto, o fallback multimodal abaixo assume
            if (isQuotaErrApoio(textErr)) {
              throw textErr;
            }
            console.warn('[API Apoio Presencial] Fallback para leitura multimodal do PDF:', textErr?.message);
          }
        }

        // Fallback multimodal (PDF escaneado/imagem ou retorno vazio no modo somente texto)
        if (!parsed || (!String(parsed.resumo || '').trim() && !String(parsed.nomeDocente || '').trim())) {
          const userTextPart = extractedText
            ? `Extraia os metadados e gere o resuminho fiel deste documento de Apoio Presencial (arquivo: ${fileName}).\n\nTexto extraído auxiliar:\n${extractedText.slice(0, 12000)}`
            : `Analise o documento PDF anexo de Apoio Presencial (arquivo: ${fileName}), extraia os metadados e gere o resuminho fiel.`;
          parsed = await chamarGeminiApoio([
            { inlineData: { mimeType: 'application/pdf', data: cleanBase64 } },
            { text: userTextPart }
          ]);
        }

        const datas = normalizarDataIso(parsed.dataApoio, parsed.dataApoioBR);
        const nomeDocente = String(parsed.nomeDocente || '').trim();
        const componenteCurricular = String(parsed.componenteCurricular || '').trim();
        const turma = String(parsed.turma || '').trim();
        const nomeGestor = String(parsed.nomeGestor || '').trim();
        const cargoGestor = String(parsed.cargoGestor || '').replace(/^-$|^\s*$/g, '').trim();
        const matchedProf = nomeDocente ? encontrarProfessorCorrespondente(nomeDocente) : null;

        const tituloPadrao = [
          `Apoio Presencial (${datas.br})`,
          componenteCurricular || null,
          turma ? `(${turma})` : null
        ].filter(Boolean).join(' — ');

        return {
          fileName,
          nomeDocente,
          componenteCurricular,
          turma,
          nomeGestor,
          cargoGestor,
          dataApoio: datas.iso,
          dataApoioBR: datas.br,
          dataFeedback: String(parsed.dataFeedback || '').trim(),
          dataConclusaoCiclo: String(parsed.dataConclusaoCiclo || '').trim(),
          tituloSugerido: String(parsed.tituloSugerido || '').trim() || tituloPadrao,
          resumo: String(parsed.resumo || '').trim(),
          pontosAtencaoECombinados: String(parsed.pontosAtencaoECombinados || '').trim(),
          professorSugeridoId: matchedProf ? String(matchedProf.id || matchedProf.email || '') : '',
          professorSugeridoNome: matchedProf ? String(matchedProf.nome || '') : ''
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
        } catch (fileErr: any) {
          items.push({
            success: false,
            fileName: String(f?.fileName || 'arquivo.pdf'),
            error: isQuotaErrApoio(fileErr)
              ? 'Limite temporário de requisições da IA atingido. Aguarde alguns segundos e clique em Tentar novamente.'
              : fileErr?.message || 'Falha ao processar PDF'
          });
        }
      }

      return res.json({ success: true, items });
    } catch (err: any) {
      console.error('[API Apoio Presencial IA] Erro:', err?.message || err);
      const status = Number(err?.status || err?.code || 0);
      const rawMsg = String(err?.message || err || '');
      const lower = rawMsg.toLowerCase();
      if (status === 403 || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
        return res.status(403).json({
          error: 'Não foi possível validar a chamada da API Gemini. Verifique a chave configurada em Settings > Secrets.',
          details: err?.message
        });
      }
      if (
        status === 429 ||
        rawMsg.includes('"code":429') ||
        rawMsg.includes('RESOURCE_EXHAUSTED') ||
        lower.includes('quota') ||
        lower.includes('rate limit')
      ) {
        return res.status(429).json({
          error: 'Limite temporário de requisições da IA atingido. Aguarde alguns segundos e tente novamente (ou verifique o limite da chave em Settings > Secrets).',
          retryAfterSeconds: 6,
          details: err?.message
        });
      }
      if (status === 400) {
        return res.status(400).json({
          error: 'Requisição inválida ao analisar o PDF de Apoio Presencial.',
          details: err?.message
        });
      }
      return res.status(500).json({
        error: err?.message || 'Erro interno ao resumir o PDF de Apoio Presencial.',
        details: err?.message
      });
    }
  });

  function gerarMensagemFaltososDiaFallback(params: any): string {
    const {
      data = new Date().toISOString().split('T')[0],
      anoLetivo = '2026',
      turma = 'TODAS',
      estatisticas = {},
      faltososPorTurma = {},
      atrasadosPorTurma = {},
      atrasosConsecutivosAlerta = [],
      tomComunicado = 'acolhedor'
    } = params || {};

    const parts = String(data).split('-');
    const dataFormatada = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : data;

    let msg = `*EE PROF. CLÓVIS DE LUCCA - PROGRAMA ENSINO INTEGRAL*\n`;
    msg += `📋 *BOLETIM DIÁRIO DE FREQUÊNCIA - ${dataFormatada}*\n`;
    msg += `Ano Letivo ${anoLetivo} • ${turma === 'TODAS' ? 'Todas as Turmas' : turma}\n\n`;

    msg += `🚫 *ESTUDANTES AUSENTES NO DIA*\n`;
    const turmasFaltosas = Object.keys(faltososPorTurma || {}).sort();
    if (turmasFaltosas.length === 0) {
      msg += `• Nenhuma ausência registrada no período. Parabéns pela frequência integral!\n\n`;
    } else {
      turmasFaltosas.forEach(t => {
        const lista = faltososPorTurma[t] || [];
        if (lista.length > 0) msg += `• *${t}*: ${lista.join(', ')}.\n`;
      });
      msg += `\n`;
    }

    msg += `⏰ *ENTRADAS TARDIAS / ATRASOS*\n`;
    const turmasAtrasadas = Object.keys(atrasadosPorTurma || {}).sort();
    if (turmasAtrasadas.length === 0) {
      msg += `• Sem atrasos registrados no início das aulas.\n\n`;
    } else {
      turmasAtrasadas.forEach(t => {
        const lista = atrasadosPorTurma[t] || [];
        if (lista.length > 0) msg += `• *${t}*: ${lista.join(', ')}.\n`;
      });
      msg += `\n`;
    }

    const total = Number(estatisticas.total || 0);
    const presentesTotal = Number(estatisticas.presentes || 0) + Number(estatisticas.atrasados || 0);
    const taxa = estatisticas.taxaPresenca || (total > 0 ? ((presentesTotal / total) * 100).toFixed(1) : '100.0');
    const faltosos = Number(estatisticas.faltosos || 0);
    const licencas = Number(estatisticas.licencas || 0);

    msg += `📊 *BALANÇO GERAL DO DIA*\n`;
    msg += `• Total de Estudantes no Segmento: ${total}\n`;
    msg += `• Presentes em Sala de Aula: ${presentesTotal} estudantes (${taxa}% de frequência)\n`;
    msg += `• Ausências Registradas Hoje: ${faltosos}\n`;
    if (licencas > 0) {
      msg += `• Afastamentos / Dispensas Justificadas: ${licencas}\n`;
    }
    msg += `\n`;

    msg += `⚠️ *ORIENTAÇÃO AOS PAIS E RESPONSÁVEIS:*\n`;
    if (tomComunicado === 'urgente') {
      msg += `Reforçamos a necessidade imediata de justificativa junto à Secretaria Escolar e ao Professor Tutor. O acúmulo de ausências e atrasos compromete o rendimento e a permanência pedagógica no Programa Ensino Integral (PEI). Caso haja atestado médico, apresentá-lo em até 48 horas.`;
    } else if (tomComunicado === 'padrao') {
      msg += `A frequência e a pontualidade diárias no Programa Ensino Integral (PEI) são indispensáveis para o aproveitamento pedagógico e o Projeto de Vida do estudante. Em caso de motivo de saúde, solicitamos encaminhar o atestado à Secretaria Escolar em até 48 horas.`;
    } else {
      msg += `Contamos sempre com a parceria das famílias para fortalecer a pontualidade e o acompanhamento diário dos nossos jovens no Programa Ensino Integral (PEI). Caso o estudante tenha precisado se ausentar por motivo de saúde ou imprevisto, pedimos a gentileza de informar a equipe ou entregar o atestado na Secretaria em até 48 horas.`;
    }
    if (Array.isArray(atrasosConsecutivosAlerta) && atrasosConsecutivosAlerta.length > 0) {
      msg += ` Em casos de atrasos em dias seguidos, pedimos que procurem a coordenação caso tenha acontecido algum imprevisto para que possamos acolher e apoiar o estudante.`;
    }
    msg += `\n\nAtenciosamente,\n*Equipe Gestora & Coordenação Pedagógica*\nEE Prof. Clóvis de Lucca`;

    return msg;
  }

  function gerarAnaliseComportamentalFallback(params: any): any {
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
    const taxaPresenca = totalMatriculados > 0 ? (((totalPresentes + totalAtrasados) / totalMatriculados) * 100).toFixed(1) : '92.5';
    
    const alunosCriticos = (Array.isArray(chamadaHoje) ? chamadaHoje : [])
      .filter((a: any) => a.faltasEfetivas >= 8 || a.atrasosConsecutivos >= 2 || a.atrasosAcumulados >= 2 || a.statusHoje === 'falta' || a.faltasConsecutivas >= 2)
      .sort((a: any, b: any) => (b.faltasEfetivas + b.atrasosAcumulados * 2 + (b.atrasosConsecutivos || 0) * 3) - (a.faltasEfetivas + a.atrasosAcumulados * 2 + (a.atrasosConsecutivos || 0) * 3))
      .slice(0, 8);

    const somaBrutas = Number(estatisticas.somaFaltasTotais ?? (totalFaltosos + totalLicencas));
    const somaLicencas = Number(estatisticas.somaLicencas ?? totalLicencas);
    const somaEfetivas = Number(estatisticas.somaFaltasEfetivas ?? Math.max(0, somaBrutas - somaLicencas));
    const diasAnalisados = Number(historicoResumo?.diasRegistrados || 1);
    const diaCritico = historicoResumo?.diaSemanaMaisCritico || 'Segunda-feira';
    const atrasos3Seguidos = Number(estatisticas.atrasos3Seguidos || 0);

    return {
      diagnosticoGeral: `Apuração de Frequência realizada em ${dataReferencia} para ${turma === 'TODAS' ? 'todas as turmas' : turma} (${diasAnalisados} dia(s) analisado(s) no histórico): Taxa de presença calculada em ${taxaPresenca}%. Foram registrados ${totalAtrasados} atrasos${atrasos3Seguidos > 0 ? ` (${atrasos3Seguidos} estudante(s) em sequência de 3+ dias seguidos chegando atrasado)` : ''} e ${totalFaltosos} ausências injustificadas hoje, além de ${totalLicencas} licenças médicas formais. A aplicação da 3ª métrica (${somaEfetivas} faltas efetivas desconsiderando ${somaLicencas} afastamentos médicos de ${somaBrutas} faltas brutas) revela com precisão o público que demanda acolhimento imediato pela Tutoria e Busca Ativa para ${anoLetivoAlvo}.`,
      padroesDetectados: [
        {
          titulo: `Concentração de Atrasos no 1º Período • Pico em ${diaCritico}`,
          descricao: `Dos ${totalAtrasados} atrasos apontados hoje${historicoResumo?.totalAtrasosHistorico ? ` (${historicoResumo.totalAtrasosHistorico} no histórico registrado)` : ''}, a maior incidência ocorre nos primeiros minutos da manhã, especialmente em ${diaCritico}${atrasos3Seguidos > 0 ? `, com ${atrasos3Seguidos} estudante(s) atingindo 3 ou mais dias seguidos de atraso` : ''}.`,
          grau: 'ALTO',
          alunosImpactados: Math.max(totalAtrasados, atrasos3Seguidos) || alunosCriticos.length || 3
        },
        {
          titulo: 'Diferenciação Crítica: 3ª Métrica (Faltas Efetivas vs Licenças)',
          descricao: `De ${somaBrutas} faltas brutas acumuladas, ${somaLicencas} correspondem a licenças/atestados médicos legais. Ao descontar essas justificativas, restam ${somaEfetivas} faltas efetivas reais para direcionamento da Busca Ativa.`,
          grau: 'MODERADO',
          alunosImpactados: totalLicencas || 2
        },
        {
          titulo: `Comportamento Preditivo para Transição ${anoLetivoAlvo}`,
          descricao: `Estudantes com atrasos em dias seguidos (2+ ou 3+ consecutivos) ou faltas efetivas crescentes tendem a ampliar a infrequência no 1º bimestre de ${anoLetivoAlvo} se não houver acolhimento familiar e pactuação prévia na Tutoria.`,
          grau: 'ALTO',
          alunosImpactados: alunosCriticos.length || 4
        }
      ],
      analiseTerceiraMetrica: {
        explicacao: 'A Terceira Métrica isola as Faltas Efetivas (Faltas Totais deduzidas de Licenças e Afastamentos Médicos com atestado). Ela protege o estudante com afastamento legal de abordagens coercitivas indevidas e orienta a equipe de Busca Ativa aos casos de real risco de evasão.',
        totalFaltasBrutas: somaBrutas,
        totalLicencasAfastamentos: somaLicencas,
        totalFaltasEfetivas: somaEfetivas,
        conclusaoPedagogica: 'Priorizar contato telefônico e visitas familiares exclusivamente para alunos cuja 3ª métrica ultrapassa 10% do teto letivo ou com 3+ atrasos seguidos, orientando o Tutor a incluir a pontualidade no Plano de Tutoria.'
      },
      projecaoRisco2027: alunosCriticos.map((a: any) => ({
        ra: a.ra || '0001098...',
        nome: a.nome || 'Estudante em Acompanhamento',
        turma: a.turma || turma,
        nivelRisco: (a.faltasEfetivas >= 12 || a.faltasConsecutivas >= 3 || (a.atrasosConsecutivos || 0) >= 3) ? 'CRÍTICO' : 'ATENÇÃO',
        motivo: `${a.faltasEfetivas} faltas efetivas (${a.faltasConsecutivas || 0}d seguidos) e ${a.atrasosAcumulados} atraso(s) reais${(a.atrasosConsecutivos || 0) >= 2 ? ` (${a.atrasosConsecutivos}d seguidos)` : ''}.`,
        acaoTutoria2027: `Pactuar meta de pontualidade no Projeto de Vida e agendar acolhimento individual com responsáveis para entender possíveis imprevistos.`
      })),
      acoesImediatas: [
        {
          prioridade: 'IMEDIATA',
          titulo: 'Disparo de WhatsApp aos Responsáveis dos Faltosos do Dia',
          descricao: 'Acionar a mensagem oficial gerada por IA aos pais dos ausentes e atrasados de hoje, em conformidade estrita com a LGPD.',
          responsavel: 'Equipe Gestora & Secretaria'
        },
        {
          prioridade: 'SEMANAL',
          titulo: 'Pauta de Pontualidade nas Sessões Semanais de Tutoria PEI',
          descricao: 'Encaminhar aos Professores Tutores a relação dos estudantes com atrasos reincidentes na 1ª aula para registro na Ficha de Tutoria.',
          responsavel: 'Coordenadores CGPG e Tutores'
        },
        {
          prioridade: `PLANEJAMENTO ${anoLetivoAlvo}`,
          titulo: `Mapeamento das Turmas de ${anoLetivoAlvo} e Reorganização de Acolhimento`,
          descricao: `Distribuir estudantes com maior 3ª métrica de faltas efetivas em grupos de tutoria de acompanhamento intensivo na preparação de ${anoLetivoAlvo}.`,
          responsavel: 'Direção Escolar e Professores Tutores'
        }
      ]
    };
  }

  // Função Auxiliar de Contingência Analítica do Boletim Diário & Faltas Consecutivas
  function gerarBoletimDiarioFallback(params: any) {
    const {
      data = new Date().toLocaleDateString('pt-BR'),
      turno = 'Manhã',
      etapa = 'Ensino Fundamental',
      mensagensProfessores = '',
      atrasosRegistrados = [],
      saidasAntecipadasRegistradas = [],
      atestadosRegistrados = [],
      alunosCadastrados = [],
      totalMatriculadosAtivos = 0,
      historicoBoletinsAnteriores = []
    } = params || {};

    const rawText = String(mensagensProfessores || '');
    const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);

    // Mapeamento de turmas
    const turmasAusentes: Record<string, string[]> = {};
    const atrasadosPorTurma: Record<string, string[]> = {};
    const saidasPorTurma: Record<string, string[]> = {};
    const ausentesSet = new Set<string>();

    let turmaAtual = '';

    // Regex para identificar menção a turma (sem confundir com 1ª aula, 2ª aula, 6ª aula)
    const regexTurma = /(?:^|[\s:])(?:ausentes?\s*(?:no|na|da|turma)?\s*|aus[êe]ncias?\s*(?:no|na|da|turma)?\s*|chamada\s*(?:no|na|da|turma)?\s*|turma\s*)?([1-9][º°ª]?\s*[A-Da-d])\b(?!\s*ª?\s*aula|\s*º?\s*aula|\s*°?\s*aula|\s*aula)/i;

    const normalizarNomeTurma = (t: string) => {
      const clean = t.replace(/[^\d1-9A-Za-z]/g, '').toUpperCase();
      const num = clean.replace(/\D/g, '');
      const letra = clean.replace(/[^A-D]/g, '');
      return `${num}º ${letra}`.trim();
    };

    const normTurmaKey = (t: string) => (t || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

    // 1. Filtrar estritamente alunos ATIVOS
    const alunosAtivos = (Array.isArray(alunosCadastrados) ? alunosCadastrados : []).filter((a: any) => {
      const st = String(a.status || 'ATIVO').trim().toUpperCase();
      return st === 'ATIVO';
    });

    // Agrupar alunos ativos por turma para busca rápida
    const mapaAtivosPorTurma: Record<string, any[]> = {};
    alunosAtivos.forEach((st: any) => {
      const tKey = normTurmaKey(st.turma);
      if (tKey) {
        mapaAtivosPorTurma[tKey] = mapaAtivosPorTurma[tKey] || [];
        mapaAtivosPorTurma[tKey].push(st);
      }
    });

    // Funções de normalização fonética e de nomes
    const removerAcentos = (str: string) => {
      return (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    };

    const fonetica = (str: string) => {
      return removerAcentos(str)
        .replace(/ph/g, 'f')
        .replace(/th/g, 't')
        .replace(/ck/g, 'k')
        .replace(/y/g, 'i')
        .replace(/w/g, 'v')
        .replace(/z/g, 's')
        .replace(/x/g, 's')
        .replace(/ch/g, 's')
        .replace(/ll/g, 'l')
        .replace(/ss/g, 's')
        .replace(/rr/g, 'r')
        .replace(/mm/g, 'm')
        .replace(/nn/g, 'n')
        .replace(/tt/g, 't');
    };

    // Função de correspondência do aluno ativo da turma no cadastro do sistema
    const buscarAlunoAtivoDaTurma = (nomeBuscado: string, turmaRef: string): any => {
      const tKey = normTurmaKey(turmaRef);
      const listaTurma = mapaAtivosPorTurma[tKey] || [];
      if (listaTurma.length === 0) return null;

      const qNorm = removerAcentos(nomeBuscado);
      const qPhon = fonetica(nomeBuscado);
      const qParts = qNorm.split(/\s+/).filter(p => p.length >= 2);
      const qPhonParts = qPhon.split(/\s+/).filter(p => p.length >= 2);

      // 1. Correspondência exata
      let match = listaTurma.find(a => removerAcentos(a.nome) === qNorm);
      if (match) return match;

      // 2. Correspondência fonética exata
      match = listaTurma.find(a => fonetica(a.nome) === qPhon);
      if (match) return match;

      // 3. Primeiro nome fonético confere e sobrenome confere
      if (qPhonParts.length > 1) {
        match = listaTurma.find(a => {
          const aPhonParts = fonetica(a.nome).split(/\s+/);
          const firstMatch = aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
          const lastMatch = aPhonParts.some((ap, idx) => idx > 0 && qPhonParts.slice(1).some(qp => ap === qp || ap.startsWith(qp) || qp.startsWith(ap)));
          return firstMatch && lastMatch;
        });
        if (match) return match;
      }

      // 4. Todas as palavras da busca constam no nome oficial
      if (qParts.length > 1) {
        match = listaTurma.find(a => {
          const aNorm = removerAcentos(a.nome);
          return qParts.every(p => aNorm.includes(p));
        });
        if (match) return match;
      }

      // 5. Busca por nome único (ex: "Wendel", "Yohana", "Erick", "Alana", "Eduarda")
      if (qPhonParts.length === 1) {
        const candidatos = listaTurma.filter(a => {
          const aPhonParts = fonetica(a.nome).split(/\s+/);
          return aPhonParts[0] === qPhonParts[0] || aPhonParts[0].startsWith(qPhonParts[0]) || qPhonParts[0].startsWith(aPhonParts[0]);
        });
        if (candidatos.length >= 1) return candidatos[0];
      }

      // 6. Substring significativa
      match = listaTurma.find(a => {
        const aNorm = removerAcentos(a.nome);
        return qParts.some(p => p.length >= 4 && aNorm.includes(p));
      });

      return match || null;
    };

    // FORMATAÇÃO ESTRITA LGPD:
    // Nunca imprimir sobrenomes completos no WhatsApp público para os pais!
    // Se o primeiro nome do aluno é ÚNICO na turma, imprimir APENAS o primeiro nome (ex: "Marina", "Matheus", "Thalles", "Erik", "Wendel", "Yohana", "Natanael", "Alana", "Eduarda", "Guilherme", "Kaio", "Beatriz", "Ronaldo").
    // Somente se houver mais de um aluno com o mesmo primeiro nome na turma é que usamos inicial para distingui-los (ex: "Arthur H.", "Hiago G.", "Hiago P.", "Ana B.", "Ana C.", "Pedro G.", "Pedro H.").
    const formatarNomeLGPD = (nomeOriginal: string, turmaRef: string): string => {
      const trimmed = (nomeOriginal || '').trim().replace(/^•\s*/, '');
      if (!trimmed) return 'Estudante';
      if (/^[A-Za-zÀ-ÿ]+(?:\s+[A-Z]\.)+$/.test(trimmed)) {
        return trimmed;
      }

      // 1. Tentar localizar o aluno ativo na turma para garantir a correspondência precisa
      const alunoAtivo = buscarAlunoAtivoDaTurma(trimmed, turmaRef);
      const nomeBase = alunoAtivo ? alunoAtivo.nome : trimmed;

      const preposicoes = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
      const palavras = nomeBase
        .trim()
        .replace(/\.$/, '')
        .split(/\s+/)
        .map((p: string) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
        .filter((p: string) => !preposicoes.has(p.toLowerCase()));

      if (palavras.length === 0) return 'Estudante';
      if (palavras.length === 1) return palavras[0];

      const primeiroNome = palavras[0];
      const segundoNome = palavras[1] || '';

      const listaTurma = mapaAtivosPorTurma[normTurmaKey(turmaRef)] || [];
      const mesmoPrimeiroNome = listaTurma.filter((a: any) => {
        const aFirst = a.nome.trim().split(/\s+/)[0];
        return fonetica(aFirst) === fonetica(primeiroNome);
      });

      // Se há mais de 1 aluno com o mesmo primeiro nome na turma:
      if (mesmoPrimeiroNome.length > 1) {
        // Distinguir por inicial: ex "Arthur H.", "Arthur R.", "Hiago G.", "Hiago P.", "Ana B.", "Ana C."
        const mesmoSegundoNomeInicial = mesmoPrimeiroNome.filter((a: any) => {
          const aPalavras = a.nome.trim().split(/\s+/).filter((p: string) => !preposicoes.has(p.toLowerCase()));
          const aSeg = aPalavras[1] || '';
          return aSeg && segundoNome && aSeg[0].toUpperCase() === segundoNome[0].toUpperCase();
        });

        if (mesmoSegundoNomeInicial.length > 1 && palavras[2]) {
          return `${primeiroNome} ${segundoNome[0].toUpperCase()}. ${palavras[2][0].toUpperCase()}.`;
        }
        const inicial = segundoNome ? `${segundoNome[0].toUpperCase()}.` : '';
        return `${primeiroNome} ${inicial}`.trim();
      }

      // Se não foi encontrado no cadastro ativo da turma mas possui sobrenome, NUNCA revelar sobrenome completo (LGPD):
      if (!alunoAtivo && palavras.length > 1) {
        return `${primeiroNome} ${segundoNome[0].toUpperCase()}.`;
      }

      // Se o primeiro nome é ÚNICO na turma, retornar ESTRITAMENTE apenas o primeiro nome (sem revelar iniciais ou sobrenomes)
      return primeiroNome;
    };

    lines.forEach(rawL => {
      // Remover cabeçalhos do WhatsApp como "[25/09, 12:49] +55 11 97608-3663: "
      let line = rawL.replace(/^\[\d{1,2}\/\d{1,2}(?:,\s*\d{1,2}:\d{1,2})?\]\s*[^:]+:\s*/i, '').trim();
      if (!line) line = rawL.trim();

      // Ignorar menções de AEE, dúvidas, perguntas ou conversas soltas
      if (line.includes('MANZINE E GABRIEL VALADARES - AEE')) return;
      if (line.includes('?')) return; // Dúvidas entre professores como "Bernardo a Eliza foi embora na 2° aula ?" são chat
      if (/algu[ée]m\s+sabe|est[áa] aqui comigo|minha de OE/i.test(line)) return;
      if (/boa tarde|bom dia|falta chamada|obrigado|obrigada/i.test(line)) return;

      // Trata correções enviadas pelo professor: "Corrigindo: AUSENTES NO 7C : ..."
      if (/corrigindo/i.test(line)) {
        const mCorr = line.match(regexTurma);
        const tAlvo = mCorr ? normalizarNomeTurma(mCorr[1]) : turmaAtual;
        if (tAlvo) {
          turmaAtual = tAlvo;
          turmasAusentes[tAlvo] = [];
          const partes = line.split(':');
          const resto = partes[partes.length - 1];
          const nomes = resto.split(/[,;]/).map(n => n.trim()).filter(n => n.length > 2);
          nomes.forEach(nm => {
            if (!turmasAusentes[tAlvo].some(x => x.toLowerCase() === nm.toLowerCase())) {
              turmasAusentes[tAlvo].push(nm);
              ausentesSet.add(`${tAlvo}|${nm.toLowerCase()}`);
            }
          });
          return;
        }
      }

      // Procurar se a linha define uma nova turma
      const matchTurma = line.match(regexTurma);
      if (matchTurma && matchTurma[1]) {
        // Se a linha tem lista em linha única separada por vírgula (ex: "AUSENTES NO 7C : Davi , David , Eliza...")
        if (line.includes(':') && line.length > 15) {
          const partes = line.split(':');
          const tMatch = partes[0].match(regexTurma);
          if (tMatch && tMatch[1]) {
            turmaAtual = normalizarNomeTurma(tMatch[1]);
            turmasAusentes[turmaAtual] = turmasAusentes[turmaAtual] || [];
            const nomesSeparados = partes.slice(1).join(':').split(/[,;]/).map(n => n.trim()).filter(n => n.length > 2);
            nomesSeparados.forEach(nm => {
              if (!turmasAusentes[turmaAtual].some(x => x.toLowerCase() === nm.toLowerCase())) {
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

      // Detecta se a linha anota saída antecipada
      if (/foi embora|sa[íi]da|saiu/i.test(line)) {
        saidasPorTurma[turmaAtual] = saidasPorTurma[turmaAtual] || [];
        // Extrair parte do nome e horário (sem justificativa!)
        const horaMatch = line.match(/(\d{1,2}[h:]\d{0,2}|\d+[ªº°]?\s*aula)/i);
        let horaTexto = '';
        if (horaMatch) {
          horaTexto = horaMatch[1].replace(':', 'h').trim();
          if (/^\d+aula$/i.test(horaTexto)) {
            horaTexto = horaTexto.replace(/(\d+)aula/i, '$1ª aula');
          }
        }
        const nomeBruto = line.replace(/[\(\[].*?[\]\)]/g, '').replace(/foi embora.*$/i, '').replace(/saiu.*$/i, '').trim();
        const nomeFormatadoLgpd = formatarNomeLGPD(nomeBruto || 'Estudante', turmaAtual);
        const infoHora = horaTexto ? ` (${horaTexto})` : '';
        saidasPorTurma[turmaAtual].push(`${nomeFormatadoLgpd}${infoHora}`);
        return;
      }

      // Detecta se a linha anota atraso
      if (/atras[ao]d[ao]|\(atraso\)/i.test(line)) {
        atrasadosPorTurma[turmaAtual] = atrasadosPorTurma[turmaAtual] || [];
        const horaMatch = line.match(/(\d{1,2}[h:]\d{0,2})/i);
        const horaTexto = horaMatch ? horaMatch[1].replace(':', 'h') : '07h25';
        const nomeLimpo = line.replace(/[\(\[].*?[\]\)]/g, '').replace(/atrasad[ao]/i, '').trim();
        const nomeFormatadoLgpd = formatarNomeLGPD(nomeLimpo || 'Estudante', turmaAtual);
        if (!atrasadosPorTurma[turmaAtual].some(x => x.toLowerCase().includes(nomeLimpo.toLowerCase()))) {
          atrasadosPorTurma[turmaAtual].push(`${nomeFormatadoLgpd} (${horaTexto})`);
        }
        return;
      }

      // Linhas com nomes de ausentes
      if (line.length >= 2 && !line.startsWith('[')) {
        turmasAusentes[turmaAtual] = turmasAusentes[turmaAtual] || [];
        if (!turmasAusentes[turmaAtual].some(x => x.toLowerCase() === line.toLowerCase())) {
          turmasAusentes[turmaAtual].push(line);
          ausentesSet.add(`${turmaAtual}|${line.toLowerCase()}`);
        }
      }
    });

    // Incorporar atrasos registrados formalmente no sistema
    (atrasosRegistrados || []).forEach((at: any) => {
      const tNorm = normalizarNomeTurma(at.turma || '');
      if (tNorm) {
        atrasadosPorTurma[tNorm] = atrasadosPorTurma[tNorm] || [];
        const horaStr = at.horaRealAtraso || at.hora || '07h25';
        const obsStr = at.obs ? ` - ${at.obs}` : '';
        const nomeFormatado = formatarNomeLGPD(at.nomeAluno || 'Estudante', tNorm);
        const itemStr = `${nomeFormatado} (${horaStr.replace(':', 'h')}${obsStr})`;
        if (!atrasadosPorTurma[tNorm].some(existing => existing.includes(nomeFormatado))) {
          atrasadosPorTurma[tNorm].push(itemStr);
        }
      }
    });

    // Incorporar saídas antecipadas registradas
    (saidasAntecipadasRegistradas || []).forEach((sa: any) => {
      const tNorm = normalizarNomeTurma(sa.turma || '');
      if (tNorm) {
        saidasPorTurma[tNorm] = saidasPorTurma[tNorm] || [];
        const horaStr = sa.horaRealSaida || sa.hora || '';
        const infoHora = horaStr ? ` (${horaStr.replace(':', 'h')})` : '';
        const nomeFormatado = formatarNomeLGPD(sa.nomeAluno || 'Estudante', tNorm);
        saidasPorTurma[tNorm].push(`${nomeFormatado}${infoHora}`);
      }
    });

    // Formatar Ausentes por turma com estrita proteção LGPD
    const linhasAusentesFormatadas: string[] = [];
    let totalAusenciasContadas = 0;

    const turmasOrdenadas = Object.keys(turmasAusentes).sort();
    turmasOrdenadas.forEach(t => {
      const nomes = turmasAusentes[t] || [];
      if (nomes.length > 0) {
        totalAusenciasContadas += nomes.length;
        const nomesAbreviados = nomes.map(nm => formatarNomeLGPD(nm, t)).join(', ');
        linhasAusentesFormatadas.push(`• ${t}: ${nomesAbreviados}.`);
      }
    });

    // Formatar Atrasados por turma
    const linhasAtrasadosFormatadas: string[] = [];
    let totalAtrasadosContados = 0;
    const turmasAtrasoOrdenadas = Object.keys(atrasadosPorTurma).sort();
    turmasAtrasoOrdenadas.forEach(t => {
      const atrasos = atrasadosPorTurma[t] || [];
      if (atrasos.length > 0) {
        totalAtrasadosContados += atrasos.length;
        linhasAtrasadosFormatadas.push(`• ${t}: ${atrasos.join(', ')}.`);
      }
    });

    // Formatar Saídas Antecipadas
    const linhasSaidasFormatadas: string[] = [];
    let totalSaidasContadas = 0;
    Object.keys(saidasPorTurma).forEach(t => {
      const s = saidasPorTurma[t] || [];
      if (s.length > 0) {
        totalSaidasContadas += s.length;
        linhasSaidasFormatadas.push(`• ${t}: ${s.join(', ')}.`);
      }
    });

    // Formatar Atestados com LGPD
    const linhasAtestadosFormatadas: string[] = [];
    let totalAtestadosContados = (atestadosRegistrados || []).length;
    (atestadosRegistrados || []).forEach((at: any) => {
      const nomeFormatado = formatarNomeLGPD(at.nomeAluno || 'Estudante', at.turma || '');
      linhasAtestadosFormatadas.push(`• ${at.turma || ''}: ${nomeFormatado}${at.descricao ? ' (' + at.descricao + ')' : ''}`);
    });

    // Balanço: Calcular com base nos alunos ativos da escola
    const isFund = (turma: string) => {
      const clean = String(turma || '').replace(/[^\d1-9A-Za-z]/g, '').toUpperCase();
      return clean.startsWith('6') || clean.startsWith('7') || clean.startsWith('8') || clean.startsWith('9');
    };
    const isMed = (turma: string) => {
      const clean = String(turma || '').replace(/[^\d1-9A-Za-z]/g, '').toUpperCase();
      return clean.startsWith('1') || clean.startsWith('2') || clean.startsWith('3');
    };

    const isGeralEtapa = etapa.toLowerCase().includes('geral') || etapa.toLowerCase().includes('todos');
    const isFundEtapa = !isGeralEtapa && (etapa.toLowerCase().includes('fundamental') || etapa.toLowerCase().includes('6º ao 9º'));
    const isMedEtapa = !isGeralEtapa && (etapa.toLowerCase().includes('médio') || etapa.toLowerCase().includes('medio') || etapa.toLowerCase().includes('1º ao 3º'));

    let totalMatriculados = Number(totalMatriculadosAtivos || 0);
    if (!totalMatriculados || totalMatriculados <= 0) {
      if (isGeralEtapa) {
        const countFund = alunosAtivos.filter((a: any) => isFund(a.turma)).length;
        const countMed = alunosAtivos.filter((a: any) => isMed(a.turma)).length;
        totalMatriculados = (countFund + countMed) > 0 ? (countFund + countMed) : alunosAtivos.length;
      } else if (isFundEtapa) {
        totalMatriculados = alunosAtivos.filter((a: any) => isFund(a.turma)).length;
      } else if (isMedEtapa) {
        totalMatriculados = alunosAtivos.filter((a: any) => isMed(a.turma)).length;
      } else {
        totalMatriculados = alunosAtivos.length;
      }
    }
    if (totalMatriculados <= 0) {
      totalMatriculados = isGeralEtapa ? 703 : (isFundEtapa ? 497 : 206);
    }

    const taxaAusencia = totalMatriculados > 0 ? ((totalAusenciasContadas / totalMatriculados) * 100).toFixed(1) : '0,0';

    // Montar texto final oficial do WhatsApp
    const boletimFormatado = `📢 BOLETIM DIÁRIO DE FREQUÊNCIA: ESCOLA CLOVIS DE LUCCA
📅 Data: ${data} (Período da ${turno})

Prezadas famílias e responsáveis, compartilhamos o retrato consolidado de frequência, pontualidade e ocorrências do turno da ${turno.toLowerCase()} de hoje com todas as turmas atualizadas. A parceria de vocês é essencial para garantir o ritmo de aprendizado dos nossos estudantes! 🤝

☀️ PERÍODO DA ${turno.toUpperCase()} (${etapa.toUpperCase()})

🛑 ALUNOS AUSENTES
${linhasAusentesFormatadas.length > 0 ? linhasAusentesFormatadas.join('\n') : '• Nenhuma ausência registrada no turno.'}

⏰ ALUNOS ATRASADOS / ENTRADA TARDIA
${linhasAtrasadosFormatadas.length > 0 ? linhasAtrasadosFormatadas.join('\n') : '• Sem registros de atrasos no turno.'}

🚪 SAÍDAS ANTECIPADAS
${linhasSaidasFormatadas.length > 0 ? linhasSaidasFormatadas.join('\n') : '• Sem ocorrências registradas no turno.'}

📊 BALANÇO DO TURNO (${etapa})

• Total de Matriculados (${turno}): ${totalMatriculados} alunos
• Total de Ausências Integrais: ${totalAusenciasContadas} faltas confirmadas
• Índice de Faltas: ${taxaAusencia.replace('.', ',')}% das cadeiras vazias
• Total de Atrasos / Entradas Tardias: ${totalAtrasadosContados} registros na portaria/secretaria

Lembramos que os minutos iniciais das aulas são preciosos para a explicação dos conteúdos. Caso a ausência tenha ocorrido por recomendação de saúde, favor apresentar o atestado médico na secretaria da unidade escolar.

Contamos com o apoio e o empenho de todos!

Atenciosamente,
Direção e Equipe Gestora`;

    // CRUZAMENTO DE FALTAS CONSECUTIVAS PARA A EQUIPE GESTORA
    const alunosCriticos3Mais: any[] = [];
    const alunosAlerta2: any[] = [];
    const seenConsecutivoKeys = new Set<string>();

    // Cruzar cada ausente com a lista de alunos ATIVOS da turma
    turmasOrdenadas.forEach(t => {
      const nomes = turmasAusentes[t] || [];
      nomes.forEach((nomeBruto: string) => {
        const cleanNome = nomeBruto.toLowerCase().trim();
        const matchCadastro = buscarAlunoAtivoDaTurma(nomeBruto, t);

        // Verificar histórico em boletins anteriores
        let diasConsecutivos = 1;
        if (Array.isArray(historicoBoletinsAnteriores)) {
          historicoBoletinsAnteriores.forEach((bol: any) => {
            const ausentesBol = bol.ausentes || [];
            if (ausentesBol.some((a: any) => {
              const aNome = String(a.nome || '').toLowerCase();
              return aNome.includes(cleanNome) || cleanNome.includes(aNome.split(' ')[0]);
            })) {
              diasConsecutivos++;
            }
          });
        }

        // Se o aluno já tem registro de frequência baixa (< 75%) ou faltas acumuladas, potencializa o risco
        const freqNum = matchCadastro?.presenca_atual ? parseFloat(String(matchCadastro.presenca_atual).replace('%', '')) : 80;
        if (freqNum < 75 && diasConsecutivos === 1) {
          diasConsecutivos = 2; // Alerta imediato por vulnerabilidade
        }

        const nomeOficial = matchCadastro?.nome || nomeBruto.toUpperCase();
        const raOficial = matchCadastro?.ra || 'Cadastrado';
        const key = `${t}|${nomeOficial.toLowerCase()}`;

        if (seenConsecutivoKeys.has(key)) return;
        seenConsecutivoKeys.add(key);

        if (diasConsecutivos >= 3) {
          alunosCriticos3Mais.push({
            nome: nomeOficial,
            turma: t,
            ra: raOficial,
            diasConsecutivos,
            frequenciaAtual: matchCadastro?.presenca_atual || 'Não informada',
            nivelRisco: 'CRÍTICO',
            motivoDestaque: `Acumulou ${diasConsecutivos} faltas consecutivas. Atingiu o limiar de intervenção compulsória da Resolução SEDUC nº 39/2023.`,
            acaoSugerida: 'Ligar imediatamente para os responsáveis e formalizar notificação de convocação presencial na Busca Ativa.'
          });
        } else if (diasConsecutivos === 2) {
          alunosAlerta2.push({
            nome: nomeOficial,
            turma: t,
            ra: raOficial,
            diasConsecutivos: 2,
            frequenciaAtual: matchCadastro?.presenca_atual || 'Não informada',
            nivelRisco: 'ATENÇÃO',
            motivoDestaque: '2ª ausência consecutiva registrada. Risco de progressão para abandono.',
            acaoSugerida: 'Realizar contato telefônico ou WhatsApp preventivo de acolhimento com a família.'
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
        indiceFaltas: `${taxaAusencia.replace('.', ',')}%`,
        totalAtrasos: totalAtrasadosContados,
        totalSaidasAntecipadas: totalSaidasContadas,
        totalAtestados: totalAtestadosContados
      },
      turmasAusentes,
      atrasadosPorTurma,
      saidasPorTurma,
      alertaEquipeGestora: {
        totalAlunosConsecutivos: totalConsecutivos,
        resumoExecutivo: `Identificados ${totalConsecutivos} estudantes com ausências consecutivas ou vulnerabilidade acentuada hoje (${alunosCriticos3Mais.length} em nível crítico com 3+ faltas e ${alunosAlerta2.length} sob atenção com 2 faltas consecutivas).`,
        alunosCriticos3Mais,
        alunosAlerta2,
        orientacoesSEDUC39: 'Art. 2º e 3º da Resolução SEDUC nº 39/2023: Constatadas 3 ausências consecutivas injustificadas ou reiteração de faltas, a escola deve empreender procedimentos imediatos de Busca Ativa e diálogo com os responsáveis antes de remessa à FICAI/Conselho Tutelar.'
      }
    };
  }

  // Função Auxiliar de Contingência: Diagnóstico e Redação com base na Resolução SEDUC nº 39, de 05-09-2023
  function gerarMensagemFallbackSEDUC39(aluno: any, contatosBa: any[], ocorrenciasDossie: any[], totalAtrasos: number, estagioDesejado: string) {
    const nomeAluno = String(aluno.nome || 'ESTUDANTE').toUpperCase();
    const turmaAluno = String(aluno.turma || aluno.serie || 'NÃO INFORMADA').toUpperCase();
    const raAluno = String(aluno.ra || '').trim();
    const freqAtual = aluno.frequencia_atual || aluno.presenca_anual || 'Não informada';
    const contatosQtd = Array.isArray(contatosBa) ? contatosBa.length : 0;
    const atrasosNum = Number(totalAtrasos || 0);

    let estagioFinal = estagioDesejado;
    if (!estagioFinal || estagioFinal === 'auto') {
      if (aluno.ficha_ct || (contatosQtd >= 4 && (aluno.reincidente || String(freqAtual).includes('5') || String(freqAtual).includes('4')))) {
        estagioFinal = 'ministerio_publico';
      } else if (contatosQtd >= 2 || aluno.reincidente || (freqAtual && parseFloat(String(freqAtual).replace('%', '')) < 75)) {
        estagioFinal = 'conselho_tutelar';
      } else if (contatosQtd >= 1 || atrasosNum >= 3) {
        estagioFinal = 'convocacao';
      } else {
        estagioFinal = 'familiar';
      }
    }

    if (estagioFinal === 'ministerio_publico' || estagioFinal === '4_MINISTERIO_PUBLICO') {
      return {
        mensagem: `NOTIFICAÇÃO INSTITUCIONAL DE GRAVIDADE EXTREMA - E.E. CLÓVIS DE LUCCA\n\nPrezados responsáveis legais pelo(a) estudante ${nomeAluno} (RA: ${raAluno} | Turma: ${turmaAluno}),\n\nComunicamos formalmente que, diante do esgotamento integral de todas as tentativas e ações pedagógicas de Busca Ativa empreendidas pela unidade escolar (${contatosQtd} tentativas registradas sem regularização), bem como da reincidência continuada e ausência de comparecimento às convocações, a Escola Estadual Clóvis de Lucca está formalizando o pedido de representação e encaminhamento do caso à PROMOTORIA DE JUSTIÇA DA INFÂNCIA E DA JUVENTUDE (MINISTÉRIO PÚBLICO DO ESTADO DE SÃO PAULO) e à Vara da Infância e Juventude.\n\nEsta medida extrema fundamenta-se estritamente na Resolução SEDUC nº 39, de 05-09-2023, no Artigo 56, inciso II da Lei Federal nº 8.069/1990 (Estatuto da Criança e do Adolescente - ECA) e no Artigo 246 do Código Penal Brasileiro (Crime de Abandono Intelectual), resguardando o direito indisponível do(a) estudante à educação.\n\nSolicitamos o comparecimento imediato do(a) responsável legal à escola no prazo improrrogável de 24 horas antes da expedição e protocolo final da documentação junto ao órgão ministerial.\n\nAtenciosamente,\nDireção Escolar / Equipe Gestora - E.E. Clóvis de Lucca`,
        estagioIdentificado: '4_MINISTERIO_PUBLICO',
        tituloEstagio: 'Etapa 4 - Encaminhamento ao Ministério Público (Último Caso / Omissão Grave)',
        baseLegal: 'Resolução SEDUC nº 39/2023; Lei nº 8.069/1990 (ECA), Art. 56 e Art. 249; Código Penal Brasileiro, Art. 246 (Abandono Intelectual); Lei nº 9.394/1996 (LDB), Art. 12.',
        diagnosticoResumido: `Constatado esgotamento das vias escolares e do Conselho Tutelar, com ${contatosQtd} tentativa(s) prévia(s) sem êxito e frequência em nível crítico (${freqAtual}). Situação extrema que demanda acionamento do Ministério Público para salvaguarda do direito à educação.`,
        proximaAcaoSugerida: 'Oficializar relatório circunstanciado com histórico completo de busca ativa e remeter à Promotoria da Infância e da Juventude caso não haja comparecimento em 24h.'
      };
    }

    if (estagioFinal === 'conselho_tutelar' || estagioFinal === '3_CONSELHO_TUTELAR') {
      return {
        mensagem: `NOTIFICAÇÃO OFICIAL DE ENCAMINHAMENTO AO CONSELHO TUTELAR - E.E. CLÓVIS DE LUCCA\n\nPrezados pais ou responsáveis pelo(a) estudante ${nomeAluno} (RA: ${raAluno} | Turma: ${turmaAluno}),\n\nInformamos formalmente que a Escola Estadual Clóvis de Lucca registrou ${contatosQtd} tentativa(s) prévia(s) de contato e convocações pedagógicas referentes às reiteradas ausências injustificadas do estudante (Frequência atual: ${freqAtual}), sem que houvesse o devido comparecimento ou regularização da assiduidade escolar.\n\nDiante do excesso de tentativas sem êxito e do esgotamento dos recursos escolares previstos na Resolução SEDUC nº 39, de 05 de setembro de 2023, comunicamos que estamos procedendo à formalização da Ficha FICAI e ao encaminhamento do caso ao CONSELHO TUTELAR do município para providências protetivas e fiscalizatórias cabíveis, em cumprimento ao Artigo 56 do Estatuto da Criança e do Adolescente (ECA) e Artigo 12 da LDB.\n\nConvocamos o(a) responsável com máxima urgência para comparecer à escola e dialogar com a gestão escolar antes do envio definitivo do relatório aos conselheiros tutelares.\n\nAtenciosamente,\nDireção Escolar e Equipe de Mediação - E.E. Clóvis de Lucca`,
        estagioIdentificado: '3_CONSELHO_TUTELAR',
        tituloEstagio: 'Etapa 3 - Encaminhamento ao Conselho Tutelar por Excesso de Tentativas sem Retorno',
        baseLegal: 'Resolução SEDUC nº 39/2023; Lei nº 8.069/1990 (ECA), Art. 56, inciso II; Lei Federal nº 9.394/1996 (LDB), Art. 12, incisos VII e VIII.',
        diagnosticoResumido: `Detectado excesso de contatos prévios (${contatosQtd} tentativas) sem resposta efetiva e frequência em patamar irregular (${freqAtual}). Configura o critério legal da Resolução SEDUC 39/2023 para acionamento do Conselho Tutelar via FICAI.`,
        proximaAcaoSugerida: 'Protocolar ficha FICAI junto ao Conselho Tutelar se a família não comparecer em 48 horas úteis.'
      };
    }

    if (estagioFinal === 'convocacao' || estagioFinal === '2_CONVOCACAO') {
      return {
        mensagem: `CONVOCAÇÃO FORMAL DE RESPONSÁVEL - E.E. CLÓVIS DE LUCCA\n\nPrezados responsáveis legais pelo(a) estudante ${nomeAluno} (RA: ${raAluno} | Turma: ${turmaAluno}),\n\nRegistramos a continuidade de ausências não justificadas às aulas e relembramos que a frequência presencial diária é obrigação legal e condição indispensável para a aprendizagem e permanência na escola pública paulista.\n\nEm cumprimento à Resolução SEDUC nº 39, de 05-09-2023 e ao Artigo 12 da LDB (Lei nº 9.394/1996), CONVOCAMOS o(a) responsável legal para comparecer com urgência à secretaria da E.E. Clóvis de Lucca a fim de alinharmos o plano de compensação de ausências e regularização da vida escolar do(a) estudante.\n\nA ausência a esta convocação ensejará a notificação formal aos órgãos de proteção da infância e adolescência (Conselho Tutelar). Contamos com sua presença imediata.\n\nAtenciosamente,\nEquipe Gestora - E.E. Clóvis de Lucca`,
        estagioIdentificado: '2_CONVOCACAO',
        tituloEstagio: 'Etapa 2 - Convocação Presencial & Advertência Legal',
        baseLegal: 'Resolução SEDUC nº 39/2023; Lei nº 9.394/1996 (LDB), Art. 12; Lei nº 8.069/1990 (ECA), Art. 56.',
        diagnosticoResumido: `Reincidência de faltas e necessidade de intervenção pedagógica direta com os responsáveis legais para firmar compromisso de frequência antes de escalonamento externo.`,
        proximaAcaoSugerida: 'Aguardar comparecimento dos pais em até 48h. Em caso de recusa ou não comparecimento, registrar na Busca Ativa e emitir FICAI ao Conselho Tutelar.'
      };
    }

    // Padrão: Etapa 1 - Familiar & Acolhimento
    return {
      mensagem: `COMUNICADO ESCOLAR DE BUSCA ATIVA & ACOLHIMENTO - E.E. CLÓVIS DE LUCCA\n\nOlá, prezado(a) responsável pelo(a) estudante ${nomeAluno} (Turma: ${turmaAluno})! 🏫\n\nA equipe gestora da E.E. Clóvis de Lucca está entrando em contato para acompanhar a rotina escolar do(a) estudante. Notamos ausências recentes e gostaríamos de saber se está tudo bem e de que forma a escola pode auxiliar a família para garantir a presença diária às aulas.\n\nA assiduidade escolar é fundamental para o desenvolvimento e aprendizagem do estudante, conforme preconiza a Resolução SEDUC nº 39, de 05-09-2023. Por gentileza, responda a esta mensagem ou compareça à secretaria para alinharmos qualquer justificativa ou apoio pedagógico necessário.\n\nContamos com a sua colaboração e parceria!\n\nAtenciosamente,\nEquipe de Mediação e Gestão Escolar - E.E. Clóvis de Lucca`,
      estagioIdentificado: '1_FAMILIAR',
      tituloEstagio: 'Etapa 1 - Contato Familiar & Acolhimento Inicial',
      baseLegal: 'Resolução SEDUC nº 39/2023; Lei nº 9.394/1996 (LDB), Art. 12; Lei nº 8.069/1990 (ECA), Art. 53.',
      diagnosticoResumido: `Fase inicial de Busca Ativa com foco no acolhimento familiar, diálogo preventivo e apoio escolar, buscando reverter ausências antes de qualquer medida contenciosa.`,
      proximaAcaoSugerida: 'Acompanhar retorno dos pais em até 48h úteis e monitorar frequência diária na SED.'
    };
  }

  // Função Auxiliar de Contingência: Elaboração de Parecer Pedagógico Conclusivo em 2 Parágrafos
  function gerarParecerPedagogicoFallback(aluno: any, fechamentoNotas: any, ocorrencias: any[], extras?: any): string {
    const nome = String(aluno.nome || 'O(A) estudante').trim();
    const turma = String(aluno.turma || aluno.serie || '').trim();
    const freq = String(aluno.frequencia_atual || aluno.presenca_anual || aluno.presenca || 'em acompanhamento').trim();
    const atrasosCount = Number(aluno.atrasos || 0);
    const tutor = String(aluno.tutor || aluno.tutor_2027 || aluno.tutor_2026 || '').trim();
    const eletiva = String(aluno.eletivas || aluno.eletiva || '').trim();
    const clube = String(aluno.clube || '').trim();
    const pv = String(aluno.projeto_vida_2026 || aluno.projeto_vida || aluno.pv || aluno.sonhos || '').trim();
    const isRec = Boolean(aluno.recomposicao);
    const isAee = Boolean(aluno.aee);
    const listaUnificada = (Array.isArray(ocorrencias) ? ocorrencias : []).filter((o: any) => !isRegistroAutomaticoDossieDoc(o));
    const qtdOcorrencias = listaUnificada.length;
    const qtdConviva = Array.isArray(extras?.listaConviva)
      ? extras.listaConviva.length
      : listaUnificada.filter((o: any) => o.registradoConviva || o.registrado_conviva || String(o.tipo || '').toUpperCase().includes('CONVIVA')).length;
    const qtdBuscaAtiva = Array.isArray(extras?.listaBuscaAtiva)
      ? extras.listaBuscaAtiva.length
      : listaUnificada.filter((o: any) => String(o.origem || '').toUpperCase() === 'BUSCA_ATIVA' || o.tipoContato || o.houveResposta !== undefined).length;

    // Faltas acumuladas
    let totalFaltas = extras?.totalFaltasAcumuladas || Number(aluno.faltas_acumuladas || aluno.faltas || aluno.totalFaltas || 0);
    if (!totalFaltas && fechamentoNotas && typeof fechamentoNotas === 'object') {
      ['1B', '2B', '3B', '4B'].forEach(k => {
        if (fechamentoNotas[k]?.totalFaltas) totalFaltas += Number(fechamentoNotas[k].totalFaltas);
      });
      if (!totalFaltas && fechamentoNotas['FINAL']?.totalFaltas) {
        totalFaltas = Number(fechamentoNotas['FINAL'].totalFaltas);
      }
    }

    // Média Geral
    let mediaGeral = extras?.mediaGeralConsolidada;
    if (!mediaGeral || mediaGeral === '—') {
      mediaGeral = String(aluno.media_geral_calculada || aluno.media_geral || aluno.media || 'em apuração');
    }

    // Disciplinas abaixo da média (< 5.0)
    let disciplinasAbaixo: { nome: string; nota: any }[] = extras?.disciplinasAbaixo || [];
    if (disciplinasAbaixo.length === 0 && fechamentoNotas && typeof fechamentoNotas === 'object') {
      ['1B', '2B', '3B', '4B', 'FINAL'].forEach(b => {
        if (fechamentoNotas[b]?.disciplinas) {
          Object.entries(fechamentoNotas[b].disciplinas).forEach(([disc, dVal]: [string, any]) => {
            let n: any = null;
            let nomeDisc = disc;
            if (typeof dVal === 'object' && dVal !== null) {
              nomeDisc = dVal.nome || disc;
              n = dVal.notaNum !== undefined ? dVal.notaNum : (dVal.mencaoNota || dVal.nota || dVal.media || dVal.valor);
            } else {
              n = dVal;
            }
            const num = parseFloat(String(n).replace(',', '.'));
            if (!isNaN(num) && num < 5.0) {
              if (!disciplinasAbaixo.some(d => d.nome.toLowerCase() === nomeDisc.toLowerCase())) {
                disciplinasAbaixo.push({ nome: nomeDisc, nota: n });
              }
            }
          });
        }
      });
    }

    const allOcorrenciasText = listaUnificada.map((o: any) => `${o.tipo || ''} ${o.descricao || ''} ${o.observacao || ''} ${o.encaminhamento || ''}`).join(' ').toLowerCase();

    const temIndisciplina = allOcorrenciasText.includes('indisciplina') || allOcorrenciasText.includes('afrontosa') || allOcorrenciasText.includes('desrespeito') || allOcorrenciasText.includes('desacato') || allOcorrenciasText.includes('inadequada');
    const temConflitos = allOcorrenciasText.includes('conflito') || allOcorrenciasText.includes('boato') || allOcorrenciasText.includes('fofoca') || allOcorrenciasText.includes('atrito') || allOcorrenciasText.includes('desentendimento') || allOcorrenciasText.includes('agress');
    const temChamadoPais = allOcorrenciasText.includes('responsav') || allOcorrenciasText.includes('pais') || allOcorrenciasText.includes('mae') || allOcorrenciasText.includes('mãe') || allOcorrenciasText.includes('pai') || allOcorrenciasText.includes('termo') || allOcorrenciasText.includes('acordo');
    const temResistencia = allOcorrenciasText.includes('resistencia') || allOcorrenciasText.includes('recusa') || allOcorrenciasText.includes('nega') || allOcorrenciasText.includes('nao aceit') || allOcorrenciasText.includes('não aceit');
    const temRedeProtecao = Boolean(aluno.ficha_ct || aluno.oficio) || allOcorrenciasText.includes('conselho tutelar') || allOcorrenciasText.includes('ficai') || allOcorrenciasText.includes('demp') || allOcorrenciasText.includes('rede de prote');

    let perfilComportamental = '';
    if (temIndisciplina || temConflitos) {
      perfilComportamental = `marcada por registros relevantes no Histórico Unificado (${qtdOcorrencias} registro(s), sendo ${qtdConviva} protocolo(s) CONVIVA SP e ${qtdBuscaAtiva} ação(ões) de Busca Ativa), evidenciando ${temIndisciplina ? 'episódios de indisciplina e necessidade de mediação de normas' : 'desafios convivenciais'}${temConflitos ? ' e conflitos interpessoais acompanhados pela equipe escolar' : ''}.`;
    } else if (qtdOcorrencias > 0) {
      perfilComportamental = `acompanhada por ${qtdOcorrencias} registro(s) no Histórico Unificado (${qtdConviva} CONVIVA SP e ${qtdBuscaAtiva} ação(ões) de Busca Ativa Escolar), com ações orientativas e de mediação pedagógica.`;
    } else {
      perfilComportamental = `pautada pelo cumprimento dos combinados de convivência e ausência de apontamentos disciplinares ou protocolos CONVIVA SP.`;
    }

    const peiParts: string[] = [];
    if (clube && clube !== 'Não informado') peiParts.push(`no clube "${clube}"`);
    if (eletiva && eletiva !== 'Não informada') peiParts.push(`na eletiva "${eletiva}"`);
    const peiAtivStr = peiParts.length > 0 ? `no protagonismo juvenil ${peiParts.join(' e ')}` : 'nas ações de protagonismo juvenil';
    const tutoriaStr = tutor && tutor !== 'Não informado' ? `, sob acompanhamento da tutoria do(a) professor(a) ${tutor}` : '';
    const rotinasPei = `No âmbito do PEI, participa ${peiAtivStr}${tutoriaStr}.`;

    const faltasStr = totalFaltas > 0 ? ` com ${totalFaltas} faltas acumuladas no ano` : '';
    const atrasosStr = atrasosCount > 0 ? ` e ${atrasosCount} atraso(s) registrado(s)` : '';
    const consecStr = (extras?.frequenciaDiariaResumo?.faltasConsecutivasAtuais || 0) >= 3
      ? ` (com ${extras.frequenciaDiariaResumo.faltasConsecutivasAtuais} faltas consecutivas apuradas na chamada diária)`
      : '';
    const discDefasagemStr = disciplinasAbaixo.length > 0
      ? `, com defasagem pontual em ${disciplinasAbaixo.map(d => `${d.nome} (${d.nota})`).join(', ')}`
      : '';
    const apoioStr = isRec ? ', participando do projeto de recomposição e reforço intensivo' : (isAee ? ', contando com apoio do Atendimento Educacional Especializado (AEE)' : '');

    const acadStr = `Em relação à assiduidade e ao rendimento, registra frequência de ${freq}${faltasStr}${atrasosStr}${consecStr}, com média geral consolidada de ${mediaGeral}${discDefasagemStr}${apoioStr}.`;

    const par1 = `O(A) estudante ${nome}, matriculado(a) no ${turma || 'respectivo ano/série'} da E.E. Clóvis de Lucca (PEI), apresenta trajetória escolar ${perfilComportamental} ${rotinasPei} ${acadStr}`;

    let sinteseIntervencoes = '';
    if (temChamadoPais || temResistencia || temRedeProtecao || qtdBuscaAtiva > 0 || qtdConviva > 0) {
      sinteseIntervencoes = `Na síntese das intervenções registradas pela Gestão, Tutoria, CONVIVA e Busca Ativa, verificam-se ${qtdBuscaAtiva > 0 ? 'diligências de contato familiar para garantia da permanência escolar, ' : ''}acolhimentos e diálogos com os responsáveis legais${temResistencia ? ', registrando-se resistência parcial em determinados encaminhamentos' : ''}${temRedeProtecao ? ', além de articulação com a rede de proteção integral (FICAI/Conselho Tutelar)' : ''}.`;
    } else {
      sinteseIntervencoes = `Na síntese da evolução formativa, observa-se resposta favorável às orientações pedagógicas e convivenciais desenvolvidas ao longo do período letivo.`;
    }

    const recDisciplinas = disciplinasAbaixo.length > 0
      ? `o fortalecimento do plano de recuperação nas disciplinas com defasagem (${disciplinasAbaixo.map(d => d.nome).join(', ')}), `
      : 'a continuidade do acompanhamento pedagógico contínuo, ';

    const pvMencao = pv && pv !== 'Não informado'
      ? ` e o fortalecimento do seu Projeto de Vida (${pv})`
      : ' e a consolidação do seu Projeto de Vida';

    const recomendacoes = `Para os encaminhamentos do Conselho de Classe e alinhamento com a família, recomenda-se ${recDisciplinas}metas objetivas de manutenção da frequência e pontualidade, além de pacto de corresponsabilidade com os responsáveis legais visando o desenvolvimento socioemocional${pvMencao}.`;

    const par2 = `${sinteseIntervencoes} ${recomendacoes}`;

    return `${par1}\n\n${par2}`;
  }

  // ==========================================
  // MÓDULO DE EQUIPAMENTOS, KITS & EMPRÉSTIMOS
  // ==========================================
  registerEquipamentosRoutes(app, {
    resolveRealAuthenticatedUser,
    normalizarRoleBackend
  });

  // ==========================================
  // MÓDULO RADAR COMPORTAMENTAL IA & HISTÓRICO ANUAL
  // ==========================================
  registerRadarComportamentalRoutes(app, {
    resolveRealAuthenticatedUser,
    normalizarRoleBackend
  });

  // Fallback JSON explícito para rotas /api/* inexistentes
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `Rota de API não encontrada: ${req.method} ${req.originalUrl}`
    });
  });

  return app;
}

export const app = createApp();
export default app;

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  // ==========================================
  // INTEGRAÇÃO COM O VITE (DESENVOLVIMENTO E PRODUÇÃO)
  // ==========================================
  const distPath = path.join(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distPath, 'index.html'));
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER) || (hasDist && process.env.NODE_ENV !== 'development');

  if (isProduction && hasDist) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', port: PORT, hmr: false },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Servidor Clóvis] Rodando na porta ${PORT} com suporte oficial ao MongoDB Atlas`);
    // Prioridade máxima no boot: pré-aquecer o cache em RAM imediatamente para resposta instantânea na Tela Inicial
    prewarmCache()
      .catch(err => console.warn('[MongoDB Prewarm] Erro inicial:', err?.message || err))
      .finally(async () => {
        ensureEquipamentosBaseSeeded().catch((err) => console.warn('[Equipamentos Seed] Aviso:', err?.message || err));
        // Executa rotinas de higienização legada apenas uma vez (marcadas em sistema_meta) para não travar o Atlas a cada reinício
        try {
          const db = await getDatabase();
          const metaCol = db.collection('sistema_meta');
          const done = await metaCol.findOne({ chave: 'startup_hygiene_v1' });
          if (done) return;

          await limparFalsosAtrasosNoBanco().catch(err => console.warn('[Limpeza Atrasos] Erro inicial:', err?.message || err));
          await migrarERemoverGatilhosAutomaticosNoBanco().catch(err => console.warn('[Migração Gatilhos Tutoria] Erro inicial:', err?.message || err));
          await limparLogsSilenciososDossieNoBanco().catch(err => console.warn('[Limpeza Logs Silenciosos Dossiê] Erro inicial:', err?.message || err));
          await sincronizarSegmentosAlunosPorTurmaNoBanco().catch(err => console.warn('[Sincronização Segmentos] Erro inicial:', err?.message || err));
          await normalizarAnoFrequenciaDiariaNoBanco().catch(err => console.warn('[Normalização Frequência Diária] Erro inicial:', err?.message || err));
          await metaCol.updateOne(
            { chave: 'startup_hygiene_v1' },
            { $set: { chave: 'startup_hygiene_v1', executadoEm: new Date().toISOString() } },
            { upsert: true }
          );
        } catch (err: any) {
          console.warn('[Startup Hygiene] Aviso:', err?.message || err);
        }
      });
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Servidor Clóvis] Rejeição de Promise capturada com segurança:', reason);
});

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('[Servidor Clóvis] Falha ao iniciar o servidor:', err);
    process.exit(1);
  });
}

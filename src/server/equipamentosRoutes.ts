import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  getDatabase,
  formatMongoDoc,
  buildDocumentQuery,
  resolveCollectionName
} from './mongodb.ts';
import {
  EquipamentoItem,
  EquipamentoKit,
  EquipamentoKitItemResumo,
  EquipamentoEmprestimo,
  getHojeIsoSP,
  normalizarStatusEquipamento,
  parseEquipamentosCsvText
} from '../modules/equipamentosTypes.ts';
import { obterMarcosCalendarioPorAno } from '../modules/calendarioEscolar2026.ts';

interface AuthUser {
  id: string;
  email: string;
  realRole: string;
  nome?: string;
}

interface RegisterEquipamentosDeps {
  resolveRealAuthenticatedUser: (req: express.Request) => Promise<AuthUser | null>;
  normalizarRoleBackend: (rawRole: any) => string;
}

const COL_ITENS = 'equipamentos';
const COL_KITS = 'equipamentos_kits';
const COL_EMPRESTIMOS = 'equipamentos_emprestimos';
const SEED_META_KEY = 'equipamentos_seed_csv_2026_v1';

const GESTAO_ROLES = new Set(['DIRETOR', 'VICE_DIRETOR', 'CGPG', 'SENIOR_GOE']);
const OPERADOR_ROLES = new Set(['DIRETOR', 'VICE_DIRETOR', 'CGPG', 'SENIOR_GOE', 'PAAC', 'SECRETARIA']);

// Cache em RAM ultraleve para coleções de baixa mutação (itens e kits)
const CACHE_TTL_MS = 120_000;
let itensCache: { data: EquipamentoItem[]; at: number } | null = null;
let kitsCache: { data: EquipamentoKit[]; at: number } | null = null;
let seedCheckedInMemory = false;

function invalidateItensCache() {
  itensCache = null;
}

function invalidateKitsCache() {
  kitsCache = null;
}

function cleanStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function cleanDateIso(val: unknown): string {
  const s = String(val ?? '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function cleanAulasArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const nums = raw
    .map((n) => Number.parseInt(String(n), 10))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 14);
  return Array.from(new Set(nums)).sort((a, b) => a - b);
}

function normNameCompare(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(prof[aª]?\.?|professor[a]?)\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSameSolicitante(a?: string | null, b?: string | null): boolean {
  const na = normNameCompare(a);
  const nb = normNameCompare(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 5 && nb.length >= 5 && (na.includes(nb) || nb.includes(na))) return true;
  const pa = na.split(' ').filter((w) => w.length >= 3);
  const pb = nb.split(' ').filter((w) => w.length >= 3);
  if (pa.length >= 2 && pb.length >= 2 && pa[0] === pb[0] && pa[pa.length - 1] === pb[pb.length - 1]) {
    return true;
  }
  return false;
}

function sanitizeEquipamentoPayload(body: any): Omit<EquipamentoItem, 'id' | 'createdAt' | 'updatedAt'> {
  const fabricante = cleanStr(body?.fabricante, 120);
  const modelo = cleanStr(body?.modelo, 180);
  const nomeRaw = cleanStr(body?.nome, 250);
  const nome =
    nomeRaw ||
    (fabricante && modelo ? `${fabricante} ${modelo}`.trim() : modelo || fabricante || 'Equipamento');
  const patrimonio = cleanStr(body?.patrimonio || body?.numeroSerie, 120);
  const numeroSerie = cleanStr(body?.numeroSerie || body?.patrimonio, 120);
  const categoria = cleanStr(body?.categoria || 'Outros', 100) || 'Outros';
  const statusEquipamento = normalizarStatusEquipamento(body?.statusEquipamento || body?.status || 'Ativo');
  const estadoConservacao = cleanStr(body?.estadoConservacao || 'Bom', 200) || 'Bom';
  const localizacao = cleanStr(body?.localizacao, 200);
  const qtdParsed = Number.parseInt(String(body?.quantidade ?? 1), 10);
  const quantidade = Number.isFinite(qtdParsed) && qtdParsed >= 0 && qtdParsed <= 10000 ? qtdParsed : 1;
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
    responsavelPermanente: usoPermanente ? cleanStr(body?.responsavelPermanente, 200) : '',
    localPermanente: usoPermanente ? cleanStr(body?.localPermanente, 200) : '',
    motivoUsoPermanente: usoPermanente ? cleanStr(body?.motivoUsoPermanente, 500) : '',
    observacoes: cleanStr(body?.observacoes, 1500)
  };
}

function cleanItensIdsArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of raw) {
    const id = cleanStr(val, 128);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= 500) break;
    }
  }
  return out;
}

function sanitizeKitPayload(body: any): Omit<EquipamentoKit, 'id' | 'createdAt' | 'updatedAt' | 'itensResumo'> {
  const itensIds = cleanItensIdsArray(body?.itensIds);
  const totalParsed = Number.parseInt(String(body?.totalItens ?? 1), 10);
  const totalItens =
    itensIds.length > 0
      ? itensIds.length
      : Number.isFinite(totalParsed) && totalParsed > 0 && totalParsed <= 500
      ? totalParsed
      : 1;
  const status = body?.status === 'Inativo' ? 'Inativo' : 'Ativo';
  return {
    nome: cleanStr(body?.nome, 250),
    descricao: cleanStr(body?.descricao, 1000),
    categoria: cleanStr(body?.categoria || 'Chromebooks', 100) || 'Outros',
    totalItens,
    itensIds,
    status
  };
}

function enrichKitsWithItems(kits: EquipamentoKit[], itens: EquipamentoItem[]): EquipamentoKit[] {
  const itensMap = new Map<string, EquipamentoItem>();
  for (const it of itens) {
    itensMap.set(it.id, it);
  }
  return kits.map((kit) => {
    const rawIds = Array.isArray(kit.itensIds) ? kit.itensIds : [];
    const validIds: string[] = [];
    const itensResumo: EquipamentoKitItemResumo[] = [];
    for (const id of rawIds) {
      const it = itensMap.get(id);
      if (!it) continue;
      validIds.push(it.id);
      itensResumo.push({
        id: it.id,
        nome: it.nome,
        patrimonio: it.patrimonio || '',
        numeroSerie: it.numeroSerie || '',
        categoria: it.categoria || 'Outros',
        statusEquipamento: it.statusEquipamento || 'Ativo',
        estadoConservacao: it.estadoConservacao || 'Bom',
        usoPermanente: Boolean(it.usoPermanente)
      });
    }
    return {
      ...kit,
      itensIds: validIds,
      itensResumo,
      totalItens: validIds.length > 0 ? validIds.length : kit.totalItens || 1
    };
  });
}

function getEmprestimoLinkedItemIds(emp: EquipamentoEmprestimo, kitsMap: Map<string, EquipamentoKit>): string[] {
  if (emp.tipoEmprestimo === 'kit') {
    const kitRef = kitsMap.get(emp.kitId || emp.equipamentoId);
    if (kitRef && Array.isArray(kitRef.itensIds) && kitRef.itensIds.length > 0) {
      return kitRef.itensIds;
    }
    return Array.isArray(emp.itensIds) ? emp.itensIds : [];
  }
  return emp.equipamentoId ? [emp.equipamentoId] : [];
}

function buildItemDisplayLabel(item: EquipamentoItem): string {
  return item.patrimonio ? `${item.nome} [${item.patrimonio}]` : item.nome;
}

function isNonSchoolAgendaEvent(ev: any): boolean {
  const cat = String(ev?.categoria || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tit = String(ev?.titulo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (ev?.naoLetivo === true) return true;
  return (
    cat.includes('feriado') ||
    cat.includes('facultativo') ||
    cat.includes('recesso') ||
    cat.includes('sem aula') ||
    cat.includes('suspens') ||
    cat.includes('ferias') ||
    cat.includes('planejamento') ||
    tit.includes('feriado') ||
    tit.includes('recesso') ||
    tit.includes('sem aula') ||
    tit.includes('replanejamento')
  );
}

function expandRangeIso(startIso: string, endIso: string): string[] {
  const s = cleanDateIso(startIso);
  const e = cleanDateIso(endIso || startIso);
  if (!s || !e || e < s) return [];
  const out: string[] = [];
  const cur = new Date(`${s}T12:00:00Z`);
  const end = new Date(`${e}T12:00:00Z`);
  let guard = 0;
  while (cur <= end && guard < 120) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return out;
}

async function obterMapaDiasNaoLetivos(startIso: string, endIso: string): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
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

  // Cruza também com eventos não letivos cadastrados na agenda da escola
  try {
    const db = await getDatabase();
    const eventos = await db
      .collection('agenda_eventos')
      .find({ encerradoNaVirada: { $ne: true } })
      .project({ titulo: 1, categoria: 1, dataInicio: 1, dataFim: 1, data: 1, naoLetivo: 1 })
      .limit(500)
      .toArray();
    for (const ev of eventos) {
      if (!isNonSchoolAgendaEvent(ev)) continue;
      const dIni = cleanDateIso(ev.dataInicio || ev.data);
      const dFim = cleanDateIso(ev.dataFim || ev.dataInicio || ev.data);
      if (!dIni) continue;
      for (const d of expandRangeIso(dIni, dFim || dIni)) {
        if (d >= startIso && d <= endIso && !mapa.has(d)) {
          mapa.set(d, cleanStr(ev.titulo || ev.categoria || 'Dia não letivo', 120));
        }
      }
    }
  } catch {
    // fallback silencioso para marcos oficiais
  }

  return mapa;
}

function generateRecurringDates(
  startIso: string,
  endIso: string,
  weekdays: number[],
  naoLetivosMap: Map<string, string>,
  pularFeriados: boolean,
  maxOccurrences = 60
): { validDates: string[]; skippedHolidays: Array<{ data: string; motivo: string }> } {
  const start = new Date(`${startIso}T12:00:00Z`);
  const end = new Date(`${endIso}T12:00:00Z`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return { validDates: [], skippedHolidays: [] };
  }

  const validDays = new Set(weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (validDays.size === 0) return { validDates: [startIso], skippedHolidays: [] };

  const validDates: string[] = [];
  const skippedHolidays: Array<{ data: string; motivo: string }> = [];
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

function buildDedupeKey(item: { numeroSerie?: string; patrimonio?: string; nome?: string; modelo?: string; localizacao?: string }): string {
  const serial = String(item.numeroSerie || item.patrimonio || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (serial && serial.length >= 4 && !['SS01', 'SS2', 'SS03', 'SS04', 'S/N', 'SEM'].includes(serial)) {
    return `SER:${serial}`;
  }
  const nome = String(item.nome || item.modelo || '').trim().toUpperCase();
  const loc = String(item.localizacao || '').trim().toUpperCase();
  return `NM:${nome}|${serial}|${loc}`;
}

export async function ensureEquipamentosBaseSeeded(): Promise<void> {
  if (seedCheckedInMemory) return;
  seedCheckedInMemory = true;
  try {
    const db = await getDatabase();
    const metaCol = db.collection('sistema_meta');
    const already = await metaCol.findOne({ chave: SEED_META_KEY });
    if (already) return;

    const col = db.collection(COL_ITENS);
    const existingCount = await col.countDocuments();
    if (existingCount > 0) {
      await metaCol.updateOne(
        { chave: SEED_META_KEY },
        { $set: { chave: SEED_META_KEY, executadoEm: new Date().toISOString(), status: 'already_populated' } },
        { upsert: true }
      );
      return;
    }

    const baseDir = path.resolve(process.cwd(), 'private_data');
    const targetFile = path.resolve(baseDir, 'backup_equipamentos_2026-12-21_54494948.csv');
    if (!targetFile.startsWith(baseDir + path.sep) || !fs.existsSync(targetFile)) {
      return;
    }

    const csvText = fs.readFileSync(targetFile, 'utf8');
    const parsed = parseEquipamentosCsvText(csvText);
    if (parsed.length === 0) return;

    const now = new Date().toISOString();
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
    console.log(`[Equipamentos] Inventário base CSV carregado automaticamente: ${docs.length} itens.`);
  } catch (err: any) {
    seedCheckedInMemory = false;
    console.warn('[Equipamentos] Aviso ao carregar inventário base CSV:', err?.message || err);
  }
}

async function loadAllItensCached(): Promise<EquipamentoItem[]> {
  if (!seedCheckedInMemory) {
    await ensureEquipamentosBaseSeeded();
  }
  if (itensCache && Date.now() - itensCache.at < CACHE_TTL_MS) {
    return itensCache.data;
  }
  const db = await getDatabase();
  const docs = await db.collection(COL_ITENS).find({}).sort({ nome: 1 }).toArray();
  const formatted = docs
    .map((d) => formatMongoDoc<EquipamentoItem>(d))
    .filter((d): d is EquipamentoItem => Boolean(d));
  itensCache = { data: formatted, at: Date.now() };
  return formatted;
}

async function loadAllKitsCached(): Promise<EquipamentoKit[]> {
  if (kitsCache && Date.now() - kitsCache.at < CACHE_TTL_MS) {
    return kitsCache.data;
  }
  const db = await getDatabase();
  const docs = await db.collection(COL_KITS).find({}).sort({ nome: 1 }).toArray();
  const formatted = docs
    .map((d) => formatMongoDoc<EquipamentoKit>(d))
    .filter((d): d is EquipamentoKit => Boolean(d));
  kitsCache = { data: formatted, at: Date.now() };
  return formatted;
}

function hasScheduleOverlap(
  a: { dataRetirada: string; dataDevolucao: string; turno?: string; aulas?: number[] },
  b: { dataRetirada: string; dataDevolucao: string; turno?: string; aulas?: number[] }
): boolean {
  if (a.dataRetirada > b.dataDevolucao || b.dataRetirada > a.dataDevolucao) {
    return false;
  }
  const aulasA = Array.isArray(a.aulas) ? a.aulas : [];
  const aulasB = Array.isArray(b.aulas) ? b.aulas : [];
  if (aulasA.length > 0 && aulasB.length > 0) {
    return aulasA.some((x) => aulasB.includes(x));
  }
  const tA = String(a.turno || '').trim().toLowerCase();
  const tB = String(b.turno || '').trim().toLowerCase();
  if (tA && tB && tA !== 'integral' && tB !== 'integral' && tA !== tB) {
    return false;
  }
  return true;
}

export function registerEquipamentosRoutes(app: express.Express, deps: RegisterEquipamentosDeps) {
  const { resolveRealAuthenticatedUser, normalizarRoleBackend } = deps;

  async function requireAuthUser(req: express.Request, res: express.Response): Promise<AuthUser | null> {
    const user = await resolveRealAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autenticação obrigatória. Faça login novamente.' });
      return null;
    }
    return {
      ...user,
      realRole: normalizarRoleBackend(user.realRole)
    };
  }

  function ensureWritable(user: AuthUser, res: express.Response): boolean {
    if (user.realRole === 'SUPERVISOR_ENSINO') {
      res.status(403).json({ error: 'Perfil Supervisor de Ensino possui acesso somente leitura.' });
      return false;
    }
    return true;
  }

  function ensureOperador(user: AuthUser, res: express.Response): boolean {
    if (!ensureWritable(user, res)) return false;
    if (!OPERADOR_ROLES.has(user.realRole)) {
      res.status(403).json({ error: 'Acesso restrito à Gestão, PAAC ou Secretaria para esta operação.' });
      return false;
    }
    return true;
  }

  function ensureGestao(user: AuthUser, res: express.Response): boolean {
    if (!ensureWritable(user, res)) return false;
    if (!GESTAO_ROLES.has(user.realRole)) {
      res.status(403).json({ error: 'Acesso restrito à Gestão Escolar (Direção, Vice-Direção, CGPG ou GOE).' });
      return false;
    }
    return true;
  }

  // =========================================================
  // 1. RESUMO LEVE PARA PAINEL RÁPIDO & PÁGINA INICIAL
  // =========================================================
  app.get('/api/equipamentos/resumo-painel', async (req, res) => {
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
        empCol.find({ status: 'Pendente' }).sort({ dataDevolucao: 1, dataRetirada: 1 }).toArray(),
        empCol.countDocuments({ status: 'Devolvido', dataDevolucaoReal: hoje })
      ]);

      const pendentes = pendentesDocs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      let emUsoAgora = 0;
      let paraEntregarHoje = 0;
      let atrasados = 0;

      for (const e of pendentes) {
        if (e.dataDevolucao && e.dataDevolucao < hoje) {
          atrasados++;
        } else if (e.retirado) {
          emUsoAgora++;
        } else if (e.dataRetirada === hoje || (e.dataRetirada <= hoje && e.dataDevolucao >= hoje)) {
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
        } else if (it.statusEquipamento === 'Manutenção') {
          manutencao += q;
        } else if (it.statusEquipamento === 'Inativo') {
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
    } catch (err: any) {
      console.error('[Equipamentos] Erro no resumo-painel:', err);
      res.status(500).json({ error: 'Erro ao carregar resumo do módulo de equipamentos.' });
    }
  });

  // Resumo ultraleve exclusivo para a Página Inicial (1 request, sem baixar os 375 itens)
  app.get('/api/equipamentos/resumo-inicio', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;

      const hoje = getHojeIsoSP();
      const nomeRef = cleanStr(req.query.nome || user.nome || '', 150);
      const emailRef = cleanStr(req.query.email || user.email || '', 150).toLowerCase();

      const [itens, db] = await Promise.all([loadAllItensCached(), getDatabase()]);
      const empCol = db.collection(COL_EMPRESTIMOS);
      const [pendentesDocs, devolvidosHoje] = await Promise.all([
        empCol
          .find({ status: 'Pendente', dataRetirada: { $lte: hoje } })
          .sort({ dataDevolucao: 1, dataRetirada: 1 })
          .limit(200)
          .toArray(),
        empCol.countDocuments({ status: 'Devolvido', dataDevolucaoReal: hoje })
      ]);

      const pendentes = pendentesDocs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      let emUsoAgora = 0;
      let paraEntregarHoje = 0;
      let atrasados = 0;

      const atrasadosLista: EquipamentoEmprestimo[] = [];
      const hojeLista: EquipamentoEmprestimo[] = [];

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

      const manutencao = itens.filter((it) => !it.usoPermanente && it.statusEquipamento === 'Manutenção').length;

      const pertenceAoUsuario = (e: EquipamentoEmprestimo) => {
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
    } catch (err: any) {
      console.error('[Equipamentos] Erro no resumo-inicio:', err);
      res.status(500).json({ error: 'Erro ao carregar resumo inicial de equipamentos.' });
    }
  });

  // =========================================================
  // 1B. DISPONIBILIDADE POR AULA/TURNO, DIAS NÃO LETIVOS E RESERVAS DO DIA
  // =========================================================
  app.get('/api/equipamentos/disponibilidade', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;

      const data = cleanDateIso(req.query.data || getHojeIsoSP());
      const dataFim = cleanDateIso(req.query.dataFim || data) || data;
      const turno = cleanStr(req.query.turno || 'Manhã', 50);
      const excludeId = cleanStr(req.query.excludeId || '', 128);
      const aulasRaw = String(req.query.aulas || '')
        .split(',')
        .map((x) => Number.parseInt(x.trim(), 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 14);

      if (!data) return res.status(400).json({ error: 'Data inválida.' });

      const [itens, rawKits, db] = await Promise.all([
        loadAllItensCached(),
        loadAllKitsCached(),
        getDatabase()
      ]);
      const kits = enrichKitsWithItems(rawKits, itens);
      const kitsMap = new Map<string, EquipamentoKit>(kits.map((k) => [k.id, k]));
      const itensMap = new Map<string, EquipamentoItem>(itens.map((it) => [it.id, it]));

      // Mapa reverso: itemId -> kits que o contêm
      const itemToKitsMap = new Map<string, EquipamentoKit[]>();
      const kitsComPendencia: Record<string, { motivo: string; itensProblema: string[] }> = {};

      for (const k of kits) {
        const problemas: string[] = [];
        for (const itemId of k.itensIds || []) {
          const arr = itemToKitsMap.get(itemId) || [];
          arr.push(k);
          itemToKitsMap.set(itemId, arr);

          const it = itensMap.get(itemId);
          if (it && (it.usoPermanente || it.statusEquipamento !== 'Ativo')) {
            problemas.push(
              `${it.nome}${it.patrimonio ? ` [${it.patrimonio}]` : ''} (${it.usoPermanente ? 'Uso Permanente' : it.statusEquipamento})`
            );
          }
        }
        if (problemas.length > 0) {
          kitsComPendencia[k.id] = {
            motivo: `Kit possui ${problemas.length} equipamento(s) indisponível(eis). Substitua o item com defeito na aba Kits.`,
            itensProblema: problemas
          };
        }
      }

      const docs = await db
        .collection(COL_EMPRESTIMOS)
        .find({
          status: 'Pendente',
          dataRetirada: { $lte: dataFim },
          dataDevolucao: { $gte: data }
        })
        .toArray();

      const ocupados: Record<
        string,
        {
          id: string;
          solicitante: string;
          turmaOuSala: string;
          turno: string;
          aulas: number[];
          dataRetirada: string;
          viaKitId?: string;
          viaKitNome?: string;
          bloqueadoPorItemNome?: string;
        }
      > = {};

      for (const raw of docs) {
        const e = formatMongoDoc<EquipamentoEmprestimo>(raw);
        if (!e || (excludeId && e.id === excludeId)) continue;
        if (
          hasScheduleOverlap(
            { dataRetirada: data, dataDevolucao: dataFim, turno, aulas: aulasRaw },
            { dataRetirada: e.dataRetirada, dataDevolucao: e.dataDevolucao, turno: e.turno, aulas: e.aulas }
          )
        ) {
          const baseEntry = {
            id: e.id,
            solicitante: e.solicitante,
            turmaOuSala: e.turmaOuSala,
            turno: e.turno,
            aulas: Array.isArray(e.aulas) ? e.aulas : [],
            dataRetirada: e.dataRetirada
          };

          if (!ocupados[e.equipamentoId]) {
            ocupados[e.equipamentoId] = baseEntry;
          }

          if (e.tipoEmprestimo === 'kit') {
            // Bloqueia individualmente cada equipamento que compõe o kit emprestado/reservado
            const linkedIds = getEmprestimoLinkedItemIds(e, kitsMap);
            const nomeKit = e.kitNome || e.equipamentoNome;
            for (const itemId of linkedIds) {
              if (!ocupados[itemId]) {
                ocupados[itemId] = {
                  ...baseEntry,
                  viaKitId: e.kitId || e.equipamentoId,
                  viaKitNome: nomeKit
                };
              }
            }
          } else if (e.equipamentoId) {
            // Se um equipamento individual está reservado, bloqueia os kits que dependem dele neste horário
            const kitsAfetados = itemToKitsMap.get(e.equipamentoId) || [];
            for (const kitAf of kitsAfetados) {
              if (!ocupados[kitAf.id]) {
                ocupados[kitAf.id] = {
                  ...baseEntry,
                  bloqueadoPorItemNome: e.equipamentoNome
                };
              }
            }
          }
        }
      }

      res.json({ data, dataFim, turno, aulas: aulasRaw, ocupados, kitsComPendencia });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao verificar disponibilidade:', err);
      res.status(500).json({ error: 'Erro ao consultar disponibilidade.' });
    }
  });

  app.get('/api/equipamentos/dias-nao-letivos', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;

      const inicio = cleanDateIso(req.query.inicio || getHojeIsoSP());
      const fim = cleanDateIso(req.query.fim || inicio);
      if (!inicio || !fim || fim < inicio) {
        return res.json({ dias: {} });
      }

      const mapa = await obterMapaDiasNaoLetivos(inicio, fim);
      const dias: Record<string, string> = {};
      mapa.forEach((motivo, iso) => {
        dias[iso] = motivo;
      });
      res.json({ dias });
    } catch (err: any) {
      console.error('[Equipamentos] Erro em dias-nao-letivos:', err);
      res.status(500).json({ error: 'Erro ao consultar calendário escolar.' });
    }
  });

  // Usado por Substituições PEI para detectar equipamentos reservados por professores ausentes no dia
  app.get('/api/equipamentos/por-dia', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;

      const data = cleanDateIso(req.query.data || getHojeIsoSP());
      if (!data) return res.status(400).json({ error: 'Data inválida.' });

      const db = await getDatabase();
      const docs = await db
        .collection(COL_EMPRESTIMOS)
        .find({
          status: 'Pendente',
          dataRetirada: { $lte: data },
          dataDevolucao: { $gte: data }
        })
        .sort({ createdAt: -1 })
        .limit(150)
        .toArray();

      const items = docs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      res.json({ data, items });
    } catch (err: any) {
      console.error('[Equipamentos] Erro em por-dia:', err);
      res.status(500).json({ error: 'Erro ao consultar reservas do dia.' });
    }
  });

  // =========================================================
  // 2. INVENTÁRIO DE EQUIPAMENTOS (CRUD + LOTE)
  // =========================================================
  app.get('/api/equipamentos/itens', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const itens = await loadAllItensCached();
      res.json({ items: itens, total: itens.length });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao listar itens:', err);
      res.status(500).json({ error: 'Erro ao listar inventário de equipamentos.' });
    }
  });

  app.post('/api/equipamentos/itens', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const payload = sanitizeEquipamentoPayload(req.body);
      if (!payload.nome) {
        return res.status(400).json({ error: 'Nome ou modelo do equipamento é obrigatório.' });
      }

      const now = new Date().toISOString();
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
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao criar equipamento:', err);
      res.status(500).json({ error: 'Erro ao cadastrar equipamento.' });
    }
  });

  app.put('/api/equipamentos/itens/:id', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const itemId = cleanStr(req.params.id, 128);
      if (!itemId) return res.status(400).json({ error: 'ID inválido.' });

      const payload = sanitizeEquipamentoPayload(req.body);
      const now = new Date().toISOString();
      const db = await getDatabase();
      const query = buildDocumentQuery(itemId);

      const updated = await db.collection(COL_ITENS).findOneAndUpdate(
        query,
        { $set: { ...payload, updatedAt: now } },
        { returnDocument: 'after' }
      );

      if (!updated) {
        return res.status(404).json({ error: 'Equipamento não encontrado.' });
      }
      invalidateItensCache();
      res.json({ item: formatMongoDoc<EquipamentoItem>(updated) });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao atualizar equipamento:', err);
      res.status(500).json({ error: 'Erro ao atualizar equipamento.' });
    }
  });

  app.delete('/api/equipamentos/itens/:id', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;

      const itemId = cleanStr(req.params.id, 128);
      if (!itemId) return res.status(400).json({ error: 'ID inválido.' });

      const db = await getDatabase();
      const result = await db.collection(COL_ITENS).deleteOne(buildDocumentQuery(itemId));
      if (!result.deletedCount) {
        return res.status(404).json({ error: 'Equipamento não encontrado.' });
      }
      invalidateItensCache();
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao excluir equipamento:', err);
      res.status(500).json({ error: 'Erro ao excluir equipamento.' });
    }
  });

  app.post('/api/equipamentos/itens/lote-status', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((x: any) => cleanStr(x, 128)).filter(Boolean) : [];
      if (ids.length === 0 || ids.length > 500) {
        return res.status(400).json({ error: 'Selecione entre 1 e 500 itens.' });
      }

      const statusEquipamento = normalizarStatusEquipamento(req.body?.statusEquipamento);
      const now = new Date().toISOString();
      const db = await getDatabase();

      const ops = ids.map((id: string) => ({
        updateOne: {
          filter: buildDocumentQuery(id),
          update: { $set: { statusEquipamento, updatedAt: now } }
        }
      }));
      const r = await db.collection(COL_ITENS).bulkWrite(ops, { ordered: false });
      invalidateItensCache();

      res.json({ ok: true, modified: r.modifiedCount });
    } catch (err: any) {
      console.error('[Equipamentos] Erro no lote-status:', err);
      res.status(500).json({ error: 'Erro ao atualizar status em lote.' });
    }
  });

  app.post('/api/equipamentos/itens/lote-editar', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const ids = Array.from(new Set(rawIds.map((x) => cleanStr(x, 128)).filter(Boolean)));
      if (ids.length === 0 || ids.length > 2000) {
        return res.status(400).json({ error: 'Selecione entre 1 e 2000 equipamentos para edição em massa.' });
      }

      const body = req.body || {};
      const fixedSet: Record<string, any> = {};

      if (body.localizacao !== undefined && body.localizacao !== null) {
        const locVal =
          typeof body.localizacao === 'object' ? body.localizacao.valor : body.localizacao;
        fixedSet.localizacao = cleanStr(locVal, 200);
      }

      if (body.categoria !== undefined && body.categoria !== null && cleanStr(body.categoria, 100)) {
        fixedSet.categoria = cleanStr(body.categoria, 100);
      }

      if (body.estadoConservacao !== undefined && body.estadoConservacao !== null && cleanStr(body.estadoConservacao, 200)) {
        fixedSet.estadoConservacao = cleanStr(body.estadoConservacao, 200);
      }

      if (body.statusEquipamento !== undefined && body.statusEquipamento !== null && String(body.statusEquipamento).trim()) {
        fixedSet.statusEquipamento = normalizarStatusEquipamento(body.statusEquipamento);
      }

      if (body.usoPermanente && typeof body.usoPermanente === 'object' && body.usoPermanente.alterar === true) {
        const ativoPerm = Boolean(body.usoPermanente.ativo);
        fixedSet.usoPermanente = ativoPerm;
        if (ativoPerm) {
          if (body.usoPermanente.localPermanente !== undefined) {
            fixedSet.localPermanente = cleanStr(body.usoPermanente.localPermanente, 200);
          }
          if (body.usoPermanente.responsavelPermanente !== undefined) {
            fixedSet.responsavelPermanente = cleanStr(body.usoPermanente.responsavelPermanente, 200);
          }
          if (body.usoPermanente.motivoUsoPermanente !== undefined) {
            fixedSet.motivoUsoPermanente = cleanStr(body.usoPermanente.motivoUsoPermanente, 500);
          }
        } else {
          fixedSet.localPermanente = '';
          fixedSet.responsavelPermanente = '';
          fixedSet.motivoUsoPermanente = '';
        }
      }

      let obsCfg: { modo: 'substituir' | 'acrescentar' | 'limpar'; valor: string } | null = null;
      if (body.observacoes && typeof body.observacoes === 'object') {
        const modoRaw = String(body.observacoes.modo || 'substituir').toLowerCase();
        const modo =
          modoRaw === 'acrescentar'
            ? 'acrescentar'
            : modoRaw === 'limpar'
            ? 'limpar'
            : 'substituir';
        const valor = cleanStr(body.observacoes.valor, 1500);
        if (modo === 'acrescentar' && !valor) {
          return res.status(400).json({ error: 'Informe o texto a acrescentar nas observações.' });
        }
        obsCfg = { modo, valor };
        if (modo === 'substituir') {
          fixedSet.observacoes = valor;
        } else if (modo === 'limpar') {
          fixedSet.observacoes = '';
        }
      } else if (typeof body.observacoes === 'string') {
        fixedSet.observacoes = cleanStr(body.observacoes, 1500);
      }

      const hasAppendObs = obsCfg?.modo === 'acrescentar';
      if (Object.keys(fixedSet).length === 0 && !hasAppendObs) {
        return res.status(400).json({ error: 'Selecione ao menos um campo para alterar em massa.' });
      }

      const now = new Date().toISOString();
      const db = await getDatabase();
      let ops: any[] = [];

      if (hasAppendObs && obsCfg) {
        const itensAtuais = await loadAllItensCached();
        const mapaItens = new Map(itensAtuais.map((it) => [it.id, it]));
        ops = ids.map((id: string) => {
          const atual = mapaItens.get(id);
          const obsAnterior = cleanStr(atual?.observacoes, 1500);
          const novaObs = obsAnterior
            ? obsAnterior.toLowerCase().includes(obsCfg!.valor.toLowerCase())
              ? obsAnterior
              : `${obsAnterior}\n${obsCfg!.valor}`.slice(0, 1500)
            : obsCfg!.valor;
          return {
            updateOne: {
              filter: buildDocumentQuery(id),
              update: {
                $set: {
                  ...fixedSet,
                  observacoes: novaObs,
                  updatedAt: now
                }
              }
            }
          };
        });
      } else {
        ops = ids.map((id: string) => ({
          updateOne: {
            filter: buildDocumentQuery(id),
            update: { $set: { ...fixedSet, updatedAt: now } }
          }
        }));
      }

      let modifiedTotal = 0;
      for (let i = 0; i < ops.length; i += 500) {
        const r = await db.collection(COL_ITENS).bulkWrite(ops.slice(i, i + 500), { ordered: false });
        modifiedTotal += r.modifiedCount || r.matchedCount || 0;
      }
      invalidateItensCache();
      invalidateKitsCache();

      res.json({
        ok: true,
        totalSolicitados: ids.length,
        modified: modifiedTotal || ids.length
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro no lote-editar:', err);
      res.status(500).json({ error: 'Erro ao editar equipamentos em massa.' });
    }
  });

  app.post('/api/equipamentos/itens/lote-planilha', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 1000) {
        return res.status(400).json({ error: 'Envie entre 1 e 1000 linhas modificadas para salvar a planilha.' });
      }

      const now = new Date().toISOString();
      const db = await getDatabase();
      const ops: any[] = [];
      const seenIds = new Set<string>();

      for (const row of rawItems) {
        const id = cleanStr(row?.id, 128);
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);

        const setFields: Record<string, any> = {};

        if (row.nome !== undefined) {
          const nome = cleanStr(row.nome, 250);
          if (nome) setFields.nome = nome;
        }
        if (row.fabricante !== undefined) {
          setFields.fabricante = cleanStr(row.fabricante, 120);
        }
        if (row.modelo !== undefined) {
          setFields.modelo = cleanStr(row.modelo, 180);
        }
        if (row.patrimonio !== undefined) {
          setFields.patrimonio = cleanStr(row.patrimonio, 120);
        }
        if (row.numeroSerie !== undefined) {
          setFields.numeroSerie = cleanStr(row.numeroSerie, 120);
        }
        if (row.categoria !== undefined) {
          const cat = cleanStr(row.categoria, 100);
          if (cat) setFields.categoria = cat;
        }
        if (row.statusEquipamento !== undefined) {
          setFields.statusEquipamento = normalizarStatusEquipamento(row.statusEquipamento);
        }
        if (row.estadoConservacao !== undefined) {
          const cond = cleanStr(row.estadoConservacao, 200);
          if (cond) setFields.estadoConservacao = cond;
        }
        if (row.localizacao !== undefined) {
          setFields.localizacao = cleanStr(row.localizacao, 200);
        }
        if (row.quantidade !== undefined) {
          const qtdParsed = Number.parseInt(String(row.quantidade), 10);
          if (Number.isFinite(qtdParsed) && qtdParsed >= 0 && qtdParsed <= 10000) {
            setFields.quantidade = qtdParsed;
          }
        }
        if (row.observacoes !== undefined) {
          setFields.observacoes = cleanStr(row.observacoes, 1500);
        }
        if (row.usoPermanente !== undefined) {
          const perm = Boolean(row.usoPermanente);
          setFields.usoPermanente = perm;
          if (!perm) {
            setFields.localPermanente = '';
            setFields.responsavelPermanente = '';
            setFields.motivoUsoPermanente = '';
          }
        }
        if (row.localPermanente !== undefined && setFields.usoPermanente !== false) {
          setFields.localPermanente = cleanStr(row.localPermanente, 200);
        }
        if (row.responsavelPermanente !== undefined && setFields.usoPermanente !== false) {
          setFields.responsavelPermanente = cleanStr(row.responsavelPermanente, 200);
        }
        if (row.motivoUsoPermanente !== undefined && setFields.usoPermanente !== false) {
          setFields.motivoUsoPermanente = cleanStr(row.motivoUsoPermanente, 500);
        }

        if (Object.keys(setFields).length === 0) continue;

        ops.push({
          updateOne: {
            filter: buildDocumentQuery(id),
            update: { $set: { ...setFields, updatedAt: now } }
          }
        });
      }

      if (ops.length === 0) {
        return res.status(400).json({ error: 'Nenhuma alteração válida encontrada para salvar.' });
      }

      let modifiedTotal = 0;
      for (let i = 0; i < ops.length; i += 500) {
        const r = await db.collection(COL_ITENS).bulkWrite(ops.slice(i, i + 500), { ordered: false });
        modifiedTotal += r.modifiedCount || r.matchedCount || 0;
      }

      invalidateItensCache();
      invalidateKitsCache();

      res.json({
        ok: true,
        totalSolicitados: ops.length,
        modified: modifiedTotal || ops.length
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro no lote-planilha:', err);
      res.status(500).json({ error: 'Erro ao salvar alterações da planilha.' });
    }
  });

  // =========================================================
  // 3. KITS DE EQUIPAMENTOS (CRUD COM COMPOSIÇÃO REAL)
  // =========================================================
  app.get('/api/equipamentos/kits', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      const [rawKits, itens] = await Promise.all([loadAllKitsCached(), loadAllItensCached()]);
      const kits = enrichKitsWithItems(rawKits, itens);
      res.json({ kits, total: kits.length });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao listar kits:', err);
      res.status(500).json({ error: 'Erro ao listar kits.' });
    }
  });

  app.post('/api/equipamentos/kits', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const payload = sanitizeKitPayload(req.body);
      if (!payload.nome) {
        return res.status(400).json({ error: 'Nome do kit é obrigatório.' });
      }

      const itens = await loadAllItensCached();
      const itensMap = new Map(itens.map((it) => [it.id, it]));
      if (payload.itensIds && payload.itensIds.length > 0) {
        const validIds: string[] = [];
        for (const id of payload.itensIds) {
          const it = itensMap.get(id);
          if (!it) continue;
          if (it.usoPermanente) {
            return res.status(400).json({
              error: `O equipamento "${it.nome}" está em Uso Permanente e não pode compor um kit rotativo.`
            });
          }
          if (it.statusEquipamento !== 'Ativo') {
            return res.status(400).json({
              error: `O equipamento "${it.nome}" está em "${it.statusEquipamento}". Escolha outro item ativo para montar o kit.`
            });
          }
          validIds.push(it.id);
        }
        if (validIds.length === 0) {
          return res.status(400).json({ error: 'Nenhum equipamento válido selecionado para o kit.' });
        }
        payload.itensIds = validIds;
        payload.totalItens = validIds.length;
      }

      const now = new Date().toISOString();
      const db = await getDatabase();
      const docToInsert = { ...payload, createdAt: now, updatedAt: now };
      const r = await db.collection(COL_KITS).insertOne(docToInsert);
      invalidateKitsCache();

      const createdKit: EquipamentoKit = { ...docToInsert, id: r.insertedId.toHexString() };
      const [enriched] = enrichKitsWithItems([createdKit], itens);
      res.status(201).json({ kit: enriched });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao criar kit:', err);
      res.status(500).json({ error: 'Erro ao cadastrar kit.' });
    }
  });

  app.put('/api/equipamentos/kits/:id', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const kitId = cleanStr(req.params.id, 128);
      const payload = sanitizeKitPayload(req.body);
      if (!payload.nome) {
        return res.status(400).json({ error: 'Nome do kit é obrigatório.' });
      }

      const itens = await loadAllItensCached();
      const itensMap = new Map(itens.map((it) => [it.id, it]));
      if (payload.itensIds && payload.itensIds.length > 0) {
        const validIds: string[] = [];
        for (const id of payload.itensIds) {
          const it = itensMap.get(id);
          if (!it) continue;
          if (it.usoPermanente) {
            return res.status(400).json({
              error: `O equipamento "${it.nome}" está em Uso Permanente e não pode compor um kit.`
            });
          }
          validIds.push(it.id);
        }
        payload.itensIds = validIds;
        if (validIds.length > 0) {
          payload.totalItens = validIds.length;
        }
      }

      const now = new Date().toISOString();
      const db = await getDatabase();
      const updated = await db.collection(COL_KITS).findOneAndUpdate(
        buildDocumentQuery(kitId),
        { $set: { ...payload, updatedAt: now } },
        { returnDocument: 'after' }
      );
      if (!updated) return res.status(404).json({ error: 'Kit não encontrado.' });
      invalidateKitsCache();

      const kitFmt = formatMongoDoc<EquipamentoKit>(updated)!;
      // Mantém reservas pendentes sincronizadas com a composição e nome atual do kit
      if (Array.isArray(kitFmt.itensIds)) {
        const novoNomeKit = `${kitFmt.nome} (${kitFmt.totalItens} itens)`;
        await db.collection(COL_EMPRESTIMOS).updateMany(
          {
            status: 'Pendente',
            tipoEmprestimo: 'kit',
            $or: [{ kitId: kitFmt.id }, { equipamentoId: kitFmt.id }]
          },
          {
            $set: {
              itensIds: kitFmt.itensIds,
              kitNome: novoNomeKit,
              equipamentoNome: novoNomeKit,
              updatedAt: now
            }
          }
        );
      }

      const [enriched] = enrichKitsWithItems([kitFmt], itens);
      res.json({ kit: enriched });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao atualizar kit:', err);
      res.status(500).json({ error: 'Erro ao atualizar kit.' });
    }
  });

  app.delete('/api/equipamentos/kits/:id', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;

      const kitId = cleanStr(req.params.id, 128);
      const db = await getDatabase();
      const r = await db.collection(COL_KITS).deleteOne(buildDocumentQuery(kitId));
      if (!r.deletedCount) return res.status(404).json({ error: 'Kit não encontrado.' });
      invalidateKitsCache();
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao excluir kit:', err);
      res.status(500).json({ error: 'Erro ao excluir kit.' });
    }
  });

  // =========================================================
  // 4. EMPRÉSTIMOS, AGENDAMENTOS & USO FIXO RECORRENTE
  // =========================================================
  app.get('/api/equipamentos/emprestimos', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;

      const modo = cleanStr(req.query.modo || 'painel', 30);
      const mes = cleanStr(req.query.mes, 7); // YYYY-MM
      const busca = cleanStr(req.query.busca, 120);
      const limitRaw = Number.parseInt(String(req.query.limit || '200'), 10);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 500) : 200;
      const hoje = getHojeIsoSP();

      const db = await getDatabase();
      const col = db.collection(COL_EMPRESTIMOS);
      const filter: Record<string, any> = {};

      if (modo === 'painel') {
        filter.$or = [
          { status: 'Pendente', dataRetirada: { $lte: hoje } },
          { status: 'Pendente', retirado: true },
          { status: 'Devolvido', dataDevolucaoReal: hoje }
        ];
      } else if (modo === 'historico') {
        filter.status = 'Devolvido';
      } else if (modo === 'todos' && /^\d{4}-\d{2}$/.test(mes)) {
        const startMonth = `${mes}-01`;
        const endMonth = `${mes}-31`;
        filter.$or = [
          { dataRetirada: { $gte: startMonth, $lte: endMonth } },
          { dataDevolucao: { $gte: startMonth, $lte: endMonth } }
        ];
      }

      if (busca) {
        const escaped = busca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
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

      const sortSpec: Record<string, 1 | -1> =
        modo === 'historico'
          ? { dataDevolucaoReal: -1, updatedAt: -1 }
          : { dataRetirada: 1, dataDevolucao: 1, createdAt: -1 };

      const docs = await col.find(filter).sort(sortSpec).limit(limit).toArray();
      const items = docs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      res.json({ items, total: items.length, hoje });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao listar empréstimos:', err);
      res.status(500).json({ error: 'Erro ao carregar agendamentos e empréstimos.' });
    }
  });

  app.post('/api/equipamentos/emprestimos', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureWritable(user, res)) return;

      const body = req.body || {};
      const tipoEmprestimo = body.tipoEmprestimo === 'kit' ? 'kit' : body.tipoEmprestimo === 'lote' ? 'lote' : 'individual';
      const equipamentoId = cleanStr(body.equipamentoId || body.kitId, 128);
      const dataRetirada = cleanDateIso(body.dataRetirada);
      const dataDevolucao = cleanDateIso(body.dataDevolucao || body.dataRetirada);
      const turno = cleanStr(body.turno || 'Manhã', 50) || 'Manhã';
      const aulas = cleanAulasArray(body.aulas);
      const turmaOuSala = cleanStr(body.turmaOuSala, 150);
      const contato = cleanStr(body.contato, 100);
      const observacoes = cleanStr(body.observacoes, 1000);
      const isOperador = OPERADOR_ROLES.has(user.realRole);

      const solicitante = isOperador
        ? cleanStr(body.solicitante || user.nome || user.email, 200)
        : cleanStr(user.nome || user.email, 200);
      const solicitanteEmail = isOperador
        ? cleanStr(body.solicitanteEmail || '', 200).toLowerCase()
        : user.email;

      if (!equipamentoId || !solicitante || !dataRetirada || !dataDevolucao) {
        return res.status(400).json({ error: 'Informe equipamento/kit, solicitante e datas do agendamento.' });
      }
      if (dataDevolucao < dataRetirada) {
        return res.status(400).json({ error: 'A data de devolução não pode ser anterior à data de retirada.' });
      }

      const [itens, rawKits] = await Promise.all([loadAllItensCached(), loadAllKitsCached()]);
      const kits = enrichKitsWithItems(rawKits, itens);
      const kitsMap = new Map<string, EquipamentoKit>(kits.map((k) => [k.id, k]));
      const itensMap = new Map<string, EquipamentoItem>(itens.map((it) => [it.id, it]));

      let equipamentoNome = cleanStr(body.equipamentoNome, 250);
      let kitId = '';
      let kitNome = '';
      let targetItemIds: string[] = [];

      if (tipoEmprestimo === 'kit') {
        const kit = kitsMap.get(equipamentoId);
        if (!kit) return res.status(404).json({ error: 'Kit selecionado não foi encontrado.' });
        if (kit.status === 'Inativo') {
          return res.status(400).json({ error: 'Este kit está marcado como Inativo e não pode ser agendado.' });
        }

        targetItemIds = Array.isArray(kit.itensIds) ? [...kit.itensIds] : [];
        const bloqueados = targetItemIds
          .map((id) => itensMap.get(id))
          .filter((it): it is EquipamentoItem => Boolean(it && (it.usoPermanente || it.statusEquipamento !== 'Ativo')));

        if (bloqueados.length > 0) {
          const listaProb = bloqueados
            .slice(0, 4)
            .map((b) => `${b.nome} (${b.usoPermanente ? 'Uso Permanente' : b.statusEquipamento})`)
            .join(', ');
          return res.status(409).json({
            error: `Este kit contém equipamento(s) indisponível(eis): ${listaProb}. Substitua o item na aba Kits antes de agendar.`
          });
        }

        kitId = kit.id;
        kitNome = `${kit.nome} (${kit.totalItens} itens)`;
        equipamentoNome = kitNome;
      } else {
        const item = itensMap.get(equipamentoId);
        if (!item) return res.status(404).json({ error: 'Equipamento selecionado não foi encontrado.' });
        if (item.usoPermanente) {
          return res.status(400).json({
            error: `Este equipamento está em Uso Permanente (${item.localPermanente || item.localizacao || 'local fixo'}) e não pode ser emprestado.`
          });
        }
        if (item.statusEquipamento !== 'Ativo') {
          return res.status(400).json({
            error: `Este equipamento está em status "${item.statusEquipamento}" e não está liberado para agendamento.`
          });
        }
        equipamentoNome = buildItemDisplayLabel(item);
        targetItemIds = [item.id];
      }

      const recorrente = Boolean(body.recorrente);
      const pularFeriados = body.pularFeriados !== false;
      const dataFimRecorrencia = recorrente ? cleanDateIso(body.dataFimRecorrencia) : '';
      const diasSemana: number[] = Array.isArray(body.diasSemana)
        ? body.diasSemana.map((d: any) => Number(d)).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6)
        : [];

      let slots: Array<{ dataRetirada: string; dataDevolucao: string }> = [];
      let skippedHolidays: Array<{ data: string; motivo: string }> = [];
      let recorrenciaId = '';
      let recorrenciaDescricao = '';

      if (recorrente) {
        if (!dataFimRecorrencia || dataFimRecorrencia < dataRetirada) {
          return res.status(400).json({ error: 'Informe uma data final válida para o agendamento recorrente.' });
        }
        const naoLetivosMap = pularFeriados
          ? await obterMapaDiasNaoLetivos(dataRetirada, dataFimRecorrencia)
          : new Map<string, string>();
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
            error:
              skippedHolidays.length > 0
                ? 'Todas as datas selecionadas caem em feriados ou dias não letivos do calendário escolar.'
                : 'Nenhuma data correspondente aos dias da semana selecionados nesse período.'
          });
        }
        slots = generated.validDates.map((d) => ({ dataRetirada: d, dataDevolucao: d }));
        recorrenciaId = `rec_${crypto.randomBytes(6).toString('hex')}`;
        const DIAS_ABREV = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
        const diasLabel = diasSemana.sort((a, b) => a - b).map((d) => DIAS_ABREV[d]).join('/');
        const [y, m, d] = dataFimRecorrencia.split('-');
        recorrenciaDescricao = cleanStr(
          body.recorrenciaDescricao || `Toda ${diasLabel || 'semana'} até ${d}/${m}/${y}`,
          200
        );
      } else {
        slots = [{ dataRetirada, dataDevolucao }];
      }

      const db = await getDatabase();
      const empCol = db.collection(COL_EMPRESTIMOS);

      // Verificação cruzada de conflito: mesmo item/kit OU item individual pertencente a kit já reservado (e vice-versa)
      const minDate = slots[0].dataRetirada;
      const maxDate = slots[slots.length - 1].dataDevolucao;
      const existingPendingDocs = await empCol
        .find({
          status: 'Pendente',
          dataRetirada: { $lte: maxDate },
          dataDevolucao: { $gte: minDate }
        })
        .toArray();
      const existingPending = existingPendingDocs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      const targetSet = new Set(targetItemIds);
      const relevantPending = existingPending.filter((ex) => {
        if (ex.equipamentoId === equipamentoId) return true;
        if (targetSet.size === 0) return false;
        const exItemIds = getEmprestimoLinkedItemIds(ex, kitsMap);
        return exItemIds.some((id) => targetSet.has(id));
      });

      const conflitos: Array<{ desc: string; detail: string }> = [];
      const slotsLivres: Array<{ dataRetirada: string; dataDevolucao: string }> = [];

      for (const slot of slots) {
        const hit = relevantPending.find((ex) =>
          hasScheduleOverlap(
            { dataRetirada: slot.dataRetirada, dataDevolucao: slot.dataDevolucao, turno, aulas },
            { dataRetirada: ex.dataRetirada, dataDevolucao: ex.dataDevolucao, turno: ex.turno, aulas: ex.aulas }
          )
        );
        if (hit) {
          const aulasHit = Array.isArray(hit.aulas) && hit.aulas.length ? ` · aulas ${hit.aulas.map((a) => `${a}ª`).join(',')}` : '';
          let detail = '';
          if (hit.equipamentoId === equipamentoId) {
            detail = `este item/kit já está reservado em ${slot.dataRetirada} por ${hit.solicitante}${aulasHit}.`;
          } else if (hit.tipoEmprestimo === 'kit') {
            detail = `este equipamento faz parte do kit "${hit.kitNome || hit.equipamentoNome}", reservado em ${slot.dataRetirada} para ${hit.solicitante}${aulasHit}.`;
          } else {
            detail = `o equipamento "${hit.equipamentoNome}" deste kit já está emprestado individualmente em ${slot.dataRetirada} para ${hit.solicitante}${aulasHit}.`;
          }
          conflitos.push({
            desc: `${slot.dataRetirada} (${hit.solicitante}${aulasHit})`,
            detail
          });
        } else {
          slotsLivres.push(slot);
        }
      }

      if (!recorrente && conflitos.length > 0) {
        return res.status(409).json({
          error: `Conflito de horário: ${conflitos[0].detail} Selecione outro horário/aula ou outro equipamento livre.`
        });
      }

      if (slotsLivres.length === 0) {
        return res.status(409).json({
          error: 'Todas as datas letivas desta série recorrente já possuem reserva conflitante.'
        });
      }

      const now = new Date().toISOString();
      const jaRetirado = Boolean(body.retirado) && isOperador && !recorrente;
      const docsToInsert = slotsLivres.map((slot) => ({
        equipamentoId,
        equipamentoNome,
        tipoEmprestimo,
        kitId,
        kitNome,
        itensIds: targetItemIds,
        solicitante,
        solicitanteEmail,
        contato,
        turmaOuSala,
        dataRetirada: slot.dataRetirada,
        dataDevolucao: slot.dataDevolucao,
        dataRetiradaReal: jaRetirado ? getHojeIsoSP() : '',
        dataDevolucaoReal: '',
        retirado: jaRetirado,
        turno,
        aulas,
        status: 'Pendente' as const,
        observacoes,
        avariaDevolucao: '',
        recorrente,
        recorrenciaId,
        dataFimRecorrencia,
        recorrenciaDescricao,
        entreguePor: jaRetirado ? (user.nome || user.email) : '',
        recebidoPor: '',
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
        skippedConflicts: conflitos.map((c) => c.desc),
        skippedHolidays
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao criar empréstimo:', err);
      res.status(500).json({ error: 'Erro ao registrar agendamento.' });
    }
  });

  app.put('/api/equipamentos/emprestimos/:id', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureWritable(user, res)) return;

      const empId = cleanStr(req.params.id, 128);
      const db = await getDatabase();
      const empCol = db.collection(COL_EMPRESTIMOS);
      const existingRaw = await empCol.findOne(buildDocumentQuery(empId));
      const existing = formatMongoDoc<EquipamentoEmprestimo>(existingRaw);

      if (!existing) {
        return res.status(404).json({ error: 'Agendamento não encontrado.' });
      }

      const isOperador = OPERADOR_ROLES.has(user.realRole);
      const isOwner =
        existing.createdByEmail === user.email ||
        existing.solicitanteEmail === user.email;

      if (!isOperador && !isOwner) {
        return res.status(403).json({ error: 'Você só pode alterar seus próprios agendamentos.' });
      }

      const body = req.body || {};
      const acao = cleanStr(body.acao, 40);
      const now = new Date().toISOString();
      const hoje = getHojeIsoSP();

      const updateFields: Record<string, any> = { updatedAt: now };

      if (acao === 'confirmar_retirada') {
        if (!isOperador) {
          return res.status(403).json({ error: 'Apenas operadores/gestão podem confirmar retirada física.' });
        }
        updateFields.retirado = true;
        updateFields.dataRetiradaReal = hoje;
        updateFields.entreguePor = user.nome || user.email;
      } else if (acao === 'registrar_devolucao') {
        if (!isOperador) {
          return res.status(403).json({ error: 'Apenas operadores/gestão podem registrar devolução.' });
        }
        const avaria = cleanStr(body.avariaDevolucao, 600);
        const avariaItemIds = cleanItensIdsArray(body.avariaItemIds);
        updateFields.status = 'Devolvido';
        updateFields.retirado = true;
        if (!existing.dataRetiradaReal) updateFields.dataRetiradaReal = existing.dataRetirada || hoje;
        updateFields.dataDevolucaoReal = hoje;
        updateFields.recebidoPor = user.nome || user.email;
        updateFields.avariaDevolucao = avaria;

        const targetAvariaIds =
          avaria && existing.tipoEmprestimo === 'individual' && existing.equipamentoId
            ? [existing.equipamentoId]
            : avaria && existing.tipoEmprestimo === 'kit' && avariaItemIds.length > 0
            ? avariaItemIds
            : [];

        if (avaria && targetAvariaIds.length > 0) {
          const [y, m, d] = hoje.split('-');
          const notaAvaria = `Avaria registrada na devolução em ${d}/${m}/${y}: ${avaria}`;
          for (const targetItemId of targetAvariaIds) {
            await db.collection(COL_ITENS).updateOne(
              buildDocumentQuery(targetItemId),
              {
                $set: {
                  statusEquipamento: 'Manutenção',
                  estadoConservacao: 'Precisa de Reparo',
                  avaliacaoTecnica: notaAvaria,
                  updatedAt: now
                },
                $push: {
                  historicoManutencao: {
                    $each: [
                      {
                        data: hoje,
                        tipo: 'avaria_devolucao',
                        descricao: avaria,
                        responsavel: user.nome || user.email
                      }
                    ],
                    $slice: -20
                  }
                } as any
              }
            );
          }
          invalidateItensCache();
        }

        // Integração automática com Rotina PDCA quando há avaria na devolução
        if (avaria && body.criarTarefaPdca !== false) {
          try {
            const nomeRec =
              existing.tipoEmprestimo === 'kit'
                ? `[KIT] ${existing.kitNome || existing.equipamentoNome}`
                : existing.equipamentoNome;
            const dPrazo = new Date(`${hoje}T12:00:00Z`);
            dPrazo.setUTCDate(dPrazo.getUTCDate() + 3);
            const prazoIso = dPrazo.toISOString().slice(0, 10);
            const pdcaCol = db.collection(resolveCollectionName('rotina_equipe'));
            await pdcaCol.insertOne({
              titulo: `Manutenção de equipamento: ${nomeRec}`,
              descricao: `Avaria reportada na devolução (${existing.solicitante || 'Solicitante'} · ${existing.turmaOuSala || 'Sala'}): ${avaria}`,
              frequencia: 'Ação Pontual (Prazo Fixo)',
              atribuirA: 'VICE_DIRETOR',
              atribuidoA: 'VICE_DIRETOR',
              dataInicio: hoje,
              dataFim: prazoIso,
              dataLimite: prazoIso,
              concluidoPor: [],
              concluidaPor: [],
              concluido: false,
              ultimaConclusao: null,
              origemTipo: 'equipamentos_avaria',
              origemEquipamentoId: existing.equipamentoId || '',
              criadoEm: now,
              criadoPor: `${user.nome || user.email} (Equipamentos)`
            });
          } catch (pdcaErr: any) {
            console.warn('[Equipamentos] Aviso ao criar tarefa PDCA de avaria:', pdcaErr?.message || pdcaErr);
          }
        }
      } else if (acao === 'transferir_substituto') {
        if (!isOperador) {
          return res.status(403).json({ error: 'Apenas operadores/gestão podem transferir reservas em substituição.' });
        }
        const novoSolicitante = cleanStr(body.novoSolicitante, 200);
        if (!novoSolicitante) {
          return res.status(400).json({ error: 'Informe o nome do professor substituto.' });
        }
        const nota = `Transferido em substituição de ${existing.solicitante} para ${novoSolicitante} (${user.nome || user.email})`;
        updateFields.solicitante = novoSolicitante;
        updateFields.solicitanteEmail = '';
        updateFields.observacoes = existing.observacoes
          ? cleanStr(`${existing.observacoes} | ${nota}`, 1000)
          : cleanStr(nota, 1000);
      } else if (acao === 'reabrir') {
        if (!GESTAO_ROLES.has(user.realRole)) {
          return res.status(403).json({ error: 'Apenas a Gestão pode reabrir uma devolução.' });
        }
        updateFields.status = 'Pendente';
        updateFields.dataDevolucaoReal = '';
      } else {
        if (!isOperador && existing.retirado) {
          return res.status(403).json({ error: 'Não é possível editar um empréstimo que já foi retirado.' });
        }
        if (body.solicitante !== undefined && isOperador) {
          updateFields.solicitante = cleanStr(body.solicitante, 200);
        }
        if (body.turmaOuSala !== undefined) updateFields.turmaOuSala = cleanStr(body.turmaOuSala, 150);
        if (body.contato !== undefined) updateFields.contato = cleanStr(body.contato, 100);
        if (body.turno !== undefined) updateFields.turno = cleanStr(body.turno, 50);
        if (body.aulas !== undefined) updateFields.aulas = cleanAulasArray(body.aulas);
        if (body.dataRetirada !== undefined) {
          const d = cleanDateIso(body.dataRetirada);
          if (d) updateFields.dataRetirada = d;
        }
        if (body.dataDevolucao !== undefined) {
          const d = cleanDateIso(body.dataDevolucao);
          if (d) updateFields.dataDevolucao = d;
        }
        if (body.observacoes !== undefined) updateFields.observacoes = cleanStr(body.observacoes, 1000);
      }

      const updated = await empCol.findOneAndUpdate(
        buildDocumentQuery(empId),
        { $set: updateFields },
        { returnDocument: 'after' }
      );

      res.json({ item: formatMongoDoc<EquipamentoEmprestimo>(updated) });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao atualizar empréstimo:', err);
      res.status(500).json({ error: 'Erro ao atualizar agendamento.' });
    }
  });

  app.delete('/api/equipamentos/emprestimos/:id', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureWritable(user, res)) return;

      const empId = cleanStr(req.params.id, 128);
      const apagarSerie = req.query.serie === 'true';

      const db = await getDatabase();
      const empCol = db.collection(COL_EMPRESTIMOS);
      const existingRaw = await empCol.findOne(buildDocumentQuery(empId));
      const existing = formatMongoDoc<EquipamentoEmprestimo>(existingRaw);

      if (!existing) return res.status(404).json({ error: 'Agendamento não encontrado.' });

      const isOperador = OPERADOR_ROLES.has(user.realRole);
      const isOwner =
        existing.createdByEmail === user.email ||
        existing.solicitanteEmail === user.email;

      if (!isOperador && (!isOwner || existing.retirado || existing.status === 'Devolvido')) {
        return res.status(403).json({ error: 'Você só pode cancelar seus próprios agendamentos ainda pendentes.' });
      }

      if (apagarSerie && existing.recorrenciaId) {
        const r = await empCol.deleteMany({
          recorrenciaId: existing.recorrenciaId,
          status: 'Pendente',
          retirado: false
        });
        return res.json({ ok: true, deletedCount: r.deletedCount });
      }

      await empCol.deleteOne(buildDocumentQuery(empId));
      res.json({ ok: true, deletedCount: 1 });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao excluir empréstimo:', err);
      res.status(500).json({ error: 'Erro ao excluir agendamento.' });
    }
  });

  // =========================================================
  // 5. IMPORTAÇÃO (CSV / JSON / PLANILHA BASE) & BACKUP EXPORT
  // =========================================================
  async function executeBulkImport(
    rawItems: Array<Record<string, any>>,
    modo: 'acrescentar' | 'substituir',
    kitsToImport?: Array<Record<string, any>>
  ) {
    const db = await getDatabase();
    const col = db.collection(COL_ITENS);
    const now = new Date().toISOString();

    const sanitized = rawItems
      .slice(0, 3000)
      .map((raw) => sanitizeEquipamentoPayload(raw))
      .filter((it) => Boolean(it.nome));

    if (sanitized.length === 0) {
      return { inserted: 0, skippedDuplicates: 0, totalAfter: (await loadAllItensCached()).length };
    }

    if (modo === 'substituir') {
      await col.deleteMany({});
      const docs = sanitized.map((it) => ({ ...it, createdAt: now, updatedAt: now }));
      await col.insertMany(docs);
      invalidateItensCache();

      let kitsInserted = 0;
      if (Array.isArray(kitsToImport) && kitsToImport.length > 0) {
        const kitsCol = db.collection(COL_KITS);
        await kitsCol.deleteMany({});
        const kDocs = kitsToImport
          .slice(0, 200)
          .map((k) => ({ ...sanitizeKitPayload(k), createdAt: now, updatedAt: now }))
          .filter((k) => Boolean(k.nome));
        if (kDocs.length > 0) {
          await kitsCol.insertMany(kDocs);
          kitsInserted = kDocs.length;
        }
        invalidateKitsCache();
      }

      return { inserted: docs.length, skippedDuplicates: 0, kitsInserted, totalAfter: docs.length };
    }

    const existing = await loadAllItensCached();
    const existingKeys = new Set(existing.map((it) => buildDedupeKey(it)));
    const newDocs: Array<Record<string, any>> = [];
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
      const kDocs = kitsToImport
        .slice(0, 200)
        .map((k) => ({ ...sanitizeKitPayload(k), createdAt: now, updatedAt: now }))
        .filter((k) => k.nome && !existingKitNames.has(k.nome.trim().toLowerCase()));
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

  app.post('/api/equipamentos/importar', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;

      const modo = req.body?.modo === 'substituir' ? 'substituir' : 'acrescentar';
      let items: Array<Record<string, any>> = [];
      let kitsToImport: Array<Record<string, any>> | undefined;

      if (typeof req.body?.csvText === 'string' && req.body.csvText.trim()) {
        items = parseEquipamentosCsvText(req.body.csvText);
      } else if (Array.isArray(req.body?.items)) {
        items = req.body.items;
        if (Array.isArray(req.body?.kits)) {
          kitsToImport = req.body.kits;
        }
      } else {
        return res.status(400).json({ error: 'Envie um arquivo CSV ou JSON válido com equipamentos.' });
      }

      if (items.length === 0) {
        return res.status(400).json({ error: 'Nenhum equipamento válido encontrado no arquivo enviado.' });
      }

      const summary = await executeBulkImport(items, modo, kitsToImport);
      res.json({ ok: true, ...summary });
    } catch (err: any) {
      console.error('[Equipamentos] Erro na importação:', err);
      res.status(500).json({ error: 'Erro ao importar equipamentos.' });
    }
  });

  app.post('/api/equipamentos/importar-base-escola', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;

      const modo = req.body?.modo === 'substituir' ? 'substituir' : 'acrescentar';
      const baseDir = path.resolve(process.cwd(), 'private_data');
      const targetFile = path.resolve(baseDir, 'backup_equipamentos_2026-12-21_54494948.csv');

      if (!targetFile.startsWith(baseDir + path.sep) || !fs.existsSync(targetFile)) {
        return res.status(404).json({ error: 'Planilha base do inventário não localizada no servidor.' });
      }

      const csvText = fs.readFileSync(targetFile, 'utf8');
      const items = parseEquipamentosCsvText(csvText);
      const summary = await executeBulkImport(items, modo);
      res.json({ ok: true, ...summary });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao carregar planilha base:', err);
      res.status(500).json({ error: 'Erro ao carregar planilha base do inventário.' });
    }
  });

  app.get('/api/equipamentos/exportar', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const [equipamentos, kits, db] = await Promise.all([
        loadAllItensCached(),
        loadAllKitsCached(),
        getDatabase()
      ]);

      const empDocs = await db
        .collection(COL_EMPRESTIMOS)
        .find({})
        .sort({ dataRetirada: -1 })
        .limit(5000)
        .toArray();
      const emprestimos = empDocs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      res.json({
        exportadoEm: new Date().toISOString(),
        escola: 'EE Prof. Clóvis de Lucca',
        totais: {
          equipamentos: equipamentos.length,
          kits: kits.length,
          emprestimos: emprestimos.length
        },
        equipamentos,
        kits,
        emprestimos
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao exportar backup:', err);
      res.status(500).json({ error: 'Erro ao gerar backup consolidado.' });
    }
  });

  // =========================================================
  // 6. FASE 3: INDICADORES GERENCIAIS, MANUTENÇÃO & MURAL
  // =========================================================
  app.get('/api/equipamentos/indicadores', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;
      if (!OPERADOR_ROLES.has(user.realRole) && user.realRole !== 'SUPERVISOR_ENSINO') {
        return res.status(403).json({ error: 'Indicadores gerenciais restritos à Gestão, PAAC, Secretaria e Supervisão.' });
      }

      const periodo = cleanStr(req.query.periodo || '90', 20);
      const hoje = getHojeIsoSP();

      let dataCorte = '';
      if (periodo === '30' || periodo === '90' || periodo === '365') {
        const dias = Number(periodo);
        const dt = new Date(`${hoje}T12:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() - dias);
        dataCorte = dt.toISOString().slice(0, 10);
      }

      const [itens, db] = await Promise.all([loadAllItensCached(), getDatabase()]);
      const queryEmp: Record<string, any> = {};
      if (dataCorte) {
        queryEmp.dataRetirada = { $gte: dataCorte };
      }

      const empDocs = await db
        .collection(COL_EMPRESTIMOS)
        .find(queryEmp)
        .sort({ dataRetirada: -1 })
        .limit(4000)
        .toArray();

      const emprestimos = empDocs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      // 1. Saúde por Categoria
      const catMap = new Map<
        string,
        { categoria: string; totalItens: number; ativos: number; usoPermanente: number; manutencao: number; inativos: number }
      >();

      for (const it of itens) {
        const cat = it.categoria || 'Outros';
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
        else if (it.statusEquipamento === 'Manutenção') row.manutencao += q;
        else if (it.statusEquipamento === 'Inativo') row.inativos += q;
        else row.ativos += q;
        catMap.set(cat, row);
      }

      const porCategoria = Array.from(catMap.values())
        .map((c) => {
          const operacionais = c.ativos + c.usoPermanente;
          const taxaDisponibilidade = c.totalItens > 0 ? Math.round((operacionais / c.totalItens) * 100) : 0;
          return { ...c, taxaDisponibilidade };
        })
        .sort((a, b) => b.totalItens - a.totalItens);

      // 2. Indicadores de Empréstimos
      let devolvidos = 0;
      let devolvidosNoPrazo = 0;
      let pendentes = 0;
      let atrasados = 0;
      let comAvaria = 0;

      const recMap = new Map<string, { nome: string; tipo: string; total: number; avarias: number }>();
      const profMap = new Map<string, { nome: string; total: number; atrasos: number }>();
      const turmaMap = new Map<string, number>();
      const turnoMap = new Map<string, number>();
      const mesMap = new Map<string, { total: number; avarias: number }>();
      const avariasRecentes: Array<{
        id: string;
        data: string;
        equipamentoNome: string;
        solicitante: string;
        turmaOuSala: string;
        avariaDevolucao: string;
      }> = [];

      for (const e of emprestimos) {
        const hasAvaria = Boolean(e.avariaDevolucao && e.avariaDevolucao.trim());
        if (hasAvaria) {
          comAvaria++;
          if (avariasRecentes.length < 15) {
            avariasRecentes.push({
              id: e.id,
              data: e.dataDevolucaoReal || e.dataDevolucao || e.dataRetirada,
              equipamentoNome:
                e.tipoEmprestimo === 'kit' ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome,
              solicitante: e.solicitante,
              turmaOuSala: e.turmaOuSala || '—',
              avariaDevolucao: e.avariaDevolucao || ''
            });
          }
        }

        let atrasou = false;
        if (e.status === 'Devolvido') {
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

        const recNome = e.tipoEmprestimo === 'kit' ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome;
        const recRow = recMap.get(recNome) || { nome: recNome, tipo: e.tipoEmprestimo || 'individual', total: 0, avarias: 0 };
        recRow.total++;
        if (hasAvaria) recRow.avarias++;
        recMap.set(recNome, recRow);

        const profNome = (e.solicitante || 'Não informado').trim();
        const profRow = profMap.get(profNome) || { nome: profNome, total: 0, atrasos: 0 };
        profRow.total++;
        if (atrasou) profRow.atrasos++;
        profMap.set(profNome, profRow);

        const turmaRaw = (e.turmaOuSala || '').trim();
        if (turmaRaw) {
          turmaMap.set(turmaRaw, (turmaMap.get(turmaRaw) || 0) + 1);
        }

        const turnoKey = (e.turno || 'Manhã').trim();
        turnoMap.set(turnoKey, (turnoMap.get(turnoKey) || 0) + 1);

        const mesKey = (e.dataRetirada || '').slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(mesKey)) {
          const mRow = mesMap.get(mesKey) || { total: 0, avarias: 0 };
          mRow.total++;
          if (hasAvaria) mRow.avarias++;
          mesMap.set(mesKey, mRow);
        }
      }

      // Últimos 6 meses ordenados
      const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      const [anoHoje, mesHoje] = hoje.split('-').map(Number);
      const porMes: Array<{ mes: string; label: string; total: number; avarias: number }> = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(Date.UTC(anoHoje || 2026, (mesHoje || 1) - 1 - i, 1));
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const found = mesMap.get(key) || { total: 0, avarias: 0 };
        porMes.push({
          mes: key,
          label: `${MESES_CURTOS[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`,
          total: found.total,
          avarias: found.avarias
        });
      }

      const taxaDevolucaoNoPrazo = devolvidos > 0 ? Math.round((devolvidosNoPrazo / devolvidos) * 100) : 100;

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
        topRecursos: Array.from(recMap.values())
          .sort((a, b) => b.total - a.total)
          .slice(0, 8),
        topProfessores: Array.from(profMap.values())
          .sort((a, b) => b.total - a.total)
          .slice(0, 8),
        topTurmas: Array.from(turmaMap.entries())
          .map(([turma, total]) => ({ turma, total }))
          .sort((a, b) => b.total - a.total)
          .slice(0, 8),
        porMes,
        porTurno: Array.from(turnoMap.entries())
          .map(([turno, total]) => ({ turno, total }))
          .sort((a, b) => b.total - a.total),
        avariasRecentes
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro em indicadores:', err);
      res.status(500).json({ error: 'Erro ao calcular indicadores gerenciais de equipamentos.' });
    }
  });

  // Concluir reparo / manutenção ou dar baixa definitiva em item
  app.post('/api/equipamentos/itens/:id/concluir-manutencao', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const itemId = cleanStr(req.params.id, 128);
      const destino = req.body?.destino === 'Inativo' ? 'Inativo' : 'Ativo';
      const estadoConservacao = cleanStr(
        req.body?.estadoConservacao || (destino === 'Inativo' ? 'Inoperante' : 'Bom'),
        100
      );
      const parecer = cleanStr(req.body?.parecer, 600);
      if (!parecer) {
        return res.status(400).json({ error: 'Descreva o reparo realizado ou o motivo da baixa.' });
      }

      const hoje = getHojeIsoSP();
      const now = new Date().toISOString();
      const [y, m, d] = hoje.split('-');
      const db = await getDatabase();
      const col = db.collection(COL_ITENS);

      const updated = await col.findOneAndUpdate(
        buildDocumentQuery(itemId),
        {
          $set: {
            statusEquipamento: destino,
            estadoConservacao,
            avaliacaoTecnica:
              destino === 'Ativo'
                ? `Reparo concluído em ${d}/${m}/${y}: ${parecer}`
                : `Baixa para Inativo em ${d}/${m}/${y}: ${parecer}`,
            updatedAt: now
          },
          $push: {
            historicoManutencao: {
              $each: [
                {
                  data: hoje,
                  tipo: destino === 'Ativo' ? 'reparo_concluido' : 'baixa_inativo',
                  descricao: parecer,
                  responsavel: user.nome || user.email
                }
              ],
              $slice: -20
            }
          } as any
        },
        { returnDocument: 'after' }
      );

      if (!updated) {
        return res.status(404).json({ error: 'Equipamento não encontrado.' });
      }

      invalidateItensCache();
      res.json({ item: formatMongoDoc<EquipamentoItem>(updated) });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao concluir manutenção:', err);
      res.status(500).json({ error: 'Erro ao atualizar status de manutenção.' });
    }
  });

  // Consulta vínculos de um equipamento (kits que o contêm e reservas pendentes) antes de substituir
  app.get('/api/equipamentos/itens/:id/vinculos', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user) return;

      const itemId = cleanStr(req.params.id, 128);
      const [itens, rawKits, db] = await Promise.all([
        loadAllItensCached(),
        loadAllKitsCached(),
        getDatabase()
      ]);
      const kits = enrichKitsWithItems(rawKits, itens);
      const kitsAfetados = kits.filter((k) => Array.isArray(k.itensIds) && k.itensIds.includes(itemId));
      const kitIds = kitsAfetados.map((k) => k.id);

      const reservasPendentesDocs = await db
        .collection(COL_EMPRESTIMOS)
        .find({
          status: 'Pendente',
          $or: [
            { equipamentoId: itemId },
            ...(kitIds.length > 0 ? [{ kitId: { $in: kitIds } }, { equipamentoId: { $in: kitIds } }] : [])
          ]
        })
        .sort({ dataRetirada: 1 })
        .limit(200)
        .toArray();

      const reservasPendentes = reservasPendentesDocs
        .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
        .filter((d): d is EquipamentoEmprestimo => Boolean(d));

      res.json({
        itemId,
        kits: kitsAfetados.map((k) => ({ id: k.id, nome: k.nome, totalItens: k.totalItens, status: k.status })),
        reservasPendentes: reservasPendentes.map((r) => ({
          id: r.id,
          tipoEmprestimo: r.tipoEmprestimo,
          equipamentoNome: r.kitNome || r.equipamentoNome,
          solicitante: r.solicitante,
          turmaOuSala: r.turmaOuSala,
          dataRetirada: r.dataRetirada,
          dataDevolucao: r.dataDevolucao,
          turno: r.turno,
          retirado: r.retirado
        }))
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao consultar vínculos do item:', err);
      res.status(500).json({ error: 'Erro ao consultar vínculos do equipamento.' });
    }
  });

  // Substitui um equipamento avariado/inoperante por outro ativo e propaga para kits + reservas já agendadas
  app.post('/api/equipamentos/itens/:id/substituir', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureOperador(user, res)) return;

      const origemId = cleanStr(req.params.id, 128);
      const novoEquipamentoId = cleanStr(req.body?.novoEquipamentoId, 128);
      const motivo = cleanStr(req.body?.motivo, 500) || 'Substituição por avaria / falha técnica';
      const destinoRaw = cleanStr(req.body?.destinoOrigem || 'Manutenção', 30);
      const destinoOrigem: 'Manutenção' | 'Inativo' | 'Manter' =
        destinoRaw === 'Inativo' ? 'Inativo' : destinoRaw === 'Manter' ? 'Manter' : 'Manutenção';
      const estadoConservacaoOrigem = cleanStr(
        req.body?.estadoConservacaoOrigem || (destinoOrigem === 'Inativo' ? 'Inoperante' : 'Precisa de Reparo'),
        100
      );
      const atualizarKitsEReservas = req.body?.atualizarKitsEReservas !== false;
      const kitIdFiltro = cleanStr(req.body?.kitIdFiltro || '', 128);

      if (!origemId || !novoEquipamentoId) {
        return res.status(400).json({ error: 'Selecione o equipamento substituto.' });
      }
      if (origemId === novoEquipamentoId) {
        return res.status(400).json({ error: 'O equipamento substituto precisa ser diferente do equipamento atual.' });
      }

      const [itens, rawKits, db] = await Promise.all([
        loadAllItensCached(),
        loadAllKitsCached(),
        getDatabase()
      ]);

      const origemItem = itens.find((it) => it.id === origemId);
      const novoItem = itens.find((it) => it.id === novoEquipamentoId);

      if (!origemItem) {
        return res.status(404).json({ error: 'Equipamento de origem não encontrado.' });
      }
      if (!novoItem) {
        return res.status(404).json({ error: 'Equipamento substituto não encontrado.' });
      }
      if (novoItem.usoPermanente) {
        return res.status(400).json({
          error: `O substituto "${novoItem.nome}" está alocado em Uso Permanente e não pode ser usado.`
        });
      }
      if (novoItem.statusEquipamento !== 'Ativo') {
        return res.status(400).json({
          error: `O substituto "${novoItem.nome}" está em status "${novoItem.statusEquipamento}" e não está ativo para uso.`
        });
      }

      const hoje = getHojeIsoSP();
      const now = new Date().toISOString();
      const [y, m, d] = hoje.split('-');
      const origemLabel = buildItemDisplayLabel(origemItem);
      const novoLabel = buildItemDisplayLabel(novoItem);
      const responsavel = user.nome || user.email;

      // 1. Atualiza o equipamento com problema (Manutenção / Inativo + histórico)
      if (destinoOrigem !== 'Manter') {
        await db.collection(COL_ITENS).updateOne(
          buildDocumentQuery(origemId),
          {
            $set: {
              statusEquipamento: destinoOrigem,
              estadoConservacao: estadoConservacaoOrigem,
              avaliacaoTecnica: `Substituído em ${d}/${m}/${y} por ${novoLabel}: ${motivo}`,
              updatedAt: now
            },
            $push: {
              historicoManutencao: {
                $each: [
                  {
                    data: hoje,
                    tipo: destinoOrigem === 'Inativo' ? 'baixa_inativo' : 'enviado_manutencao',
                    descricao: `Substituído por ${novoLabel} — ${motivo}`,
                    responsavel
                  }
                ],
                $slice: -20
              }
            } as any
          }
        );
        invalidateItensCache();
      }

      let kitsAtualizados = 0;
      let reservasAtualizadas = 0;
      const nomesKitsAfetados: string[] = [];
      const affectedKitIds = new Set<string>();

      if (atualizarKitsEReservas) {
        // 2. Atualiza todos os kits que contêm o equipamento substituído
        for (const kit of rawKits) {
          if (kitIdFiltro && kit.id !== kitIdFiltro) continue;
          const idsAtuais = Array.isArray(kit.itensIds) ? kit.itensIds : [];
          if (!idsAtuais.includes(origemId)) continue;

          const novosIds: string[] = [];
          const seen = new Set<string>();
          for (const id of idsAtuais) {
            const target = id === origemId ? novoEquipamentoId : id;
            if (!seen.has(target)) {
              seen.add(target);
              novosIds.push(target);
            }
          }

          await db.collection(COL_KITS).updateOne(
            buildDocumentQuery(kit.id),
            {
              $set: {
                itensIds: novosIds,
                totalItens: novosIds.length > 0 ? novosIds.length : kit.totalItens,
                updatedAt: now
              }
            }
          );
          kitsAtualizados++;
          nomesKitsAfetados.push(kit.nome);
          affectedKitIds.add(kit.id);
        }

        if (kitsAtualizados > 0) {
          invalidateKitsCache();
        }

        // 3. Atualiza TODAS as reservas/empréstimos Pendentes afetados (kits já reservados + reservas individuais do item)
        const empCol = db.collection(COL_EMPRESTIMOS);
        const affectedKitIdsList = Array.from(affectedKitIds);
        const pendingDocs = await empCol
          .find({
            status: 'Pendente',
            $or: [
              ...(kitIdFiltro ? [] : [{ equipamentoId: origemId }]),
              ...(affectedKitIdsList.length > 0
                ? [{ kitId: { $in: affectedKitIdsList } }, { equipamentoId: { $in: affectedKitIdsList } }]
                : [])
            ]
          })
          .toArray();

        const regSub = {
          data: hoje,
          deId: origemId,
          deNome: origemLabel,
          paraId: novoEquipamentoId,
          paraNome: novoLabel,
          motivo,
          responsavel
        };
        const notaObs = `Substituição (${d}/${m}/${y}): ${origemLabel} → ${novoLabel} (${motivo})`;

        for (const rawEmp of pendingDocs) {
          const emp = formatMongoDoc<EquipamentoEmprestimo>(rawEmp);
          if (!emp) continue;

          const obsAtualizada = emp.observacoes
            ? cleanStr(`${emp.observacoes} | ${notaObs}`, 1000)
            : cleanStr(notaObs, 1000);

          if (emp.tipoEmprestimo === 'kit') {
            const kId = emp.kitId || emp.equipamentoId;
            if (!affectedKitIds.has(kId)) continue;
            const kitAtualizado = rawKits.find((k) => k.id === kId);
            const baseIds =
              Array.isArray(emp.itensIds) && emp.itensIds.length > 0
                ? emp.itensIds
                : Array.isArray(kitAtualizado?.itensIds)
                ? kitAtualizado!.itensIds!
                : [];
            const nextIds: string[] = [];
            const seen = new Set<string>();
            for (const id of baseIds) {
              const target = id === origemId ? novoEquipamentoId : id;
              if (!seen.has(target)) {
                seen.add(target);
                nextIds.push(target);
              }
            }
            if (!seen.has(novoEquipamentoId)) {
              nextIds.push(novoEquipamentoId);
            }

            await empCol.updateOne(
              buildDocumentQuery(emp.id),
              {
                $set: {
                  itensIds: nextIds,
                  observacoes: obsAtualizada,
                  updatedAt: now
                },
                $push: {
                  itensSubstituidos: {
                    $each: [regSub],
                    $slice: -15
                  }
                } as any
              }
            );
            reservasAtualizadas++;
          } else if (emp.equipamentoId === origemId && !kitIdFiltro) {
            await empCol.updateOne(
              buildDocumentQuery(emp.id),
              {
                $set: {
                  equipamentoId: novoEquipamentoId,
                  equipamentoNome: novoLabel,
                  itensIds: [novoEquipamentoId],
                  observacoes: obsAtualizada,
                  updatedAt: now
                },
                $push: {
                  itensSubstituidos: {
                    $each: [regSub],
                    $slice: -15
                  }
                } as any
              }
            );
            reservasAtualizadas++;
          }
        }
      }

      res.json({
        ok: true,
        origemNome: origemLabel,
        novoNome: novoLabel,
        kitsAtualizados,
        nomesKitsAfetados,
        reservasAtualizadas
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao substituir equipamento:', err);
      res.status(500).json({ error: 'Erro ao substituir equipamento.' });
    }
  });

  // Publica lembrete institucional de devolução no Mural para equipamentos atrasados (Gestão)
  app.post('/api/equipamentos/notificar-atrasos-mural', async (req, res) => {
    try {
      const user = await requireAuthUser(req, res);
      if (!user || !ensureGestao(user, res)) return;

      const hoje = getHojeIsoSP();
      const now = new Date().toISOString();
      const db = await getDatabase();
      const empIdEspecifico = cleanStr(req.body?.emprestimoId, 128);

      let atrasados: EquipamentoEmprestimo[] = [];
      if (empIdEspecifico) {
        const raw = await db.collection(COL_EMPRESTIMOS).findOne(buildDocumentQuery(empIdEspecifico));
        const fmt = formatMongoDoc<EquipamentoEmprestimo>(raw);
        if (fmt && fmt.status === 'Pendente') atrasados = [fmt];
      } else {
        const docs = await db
          .collection(COL_EMPRESTIMOS)
          .find({ status: 'Pendente', dataDevolucao: { $lt: hoje } })
          .sort({ dataDevolucao: 1 })
          .limit(20)
          .toArray();
        atrasados = docs
          .map((d) => formatMongoDoc<EquipamentoEmprestimo>(d))
          .filter((d): d is EquipamentoEmprestimo => Boolean(d));
      }

      if (atrasados.length === 0) {
        return res.status(400).json({ error: 'Não há equipamentos atrasados pendentes para notificar.' });
      }

      const linhas = atrasados.slice(0, 12).map((e) => {
        const nomeRec = e.tipoEmprestimo === 'kit' ? `[KIT] ${e.kitNome || e.equipamentoNome}` : e.equipamentoNome;
        const [y, m, d] = (e.dataDevolucao || hoje).split('-');
        return `• ${nomeRec} — ${e.solicitante} (${e.turmaOuSala || 'Sala'}) · Previsto para ${d}/${m}/${y}`;
      });
      if (atrasados.length > 12) {
        linhas.push(`• ... e mais ${atrasados.length - 12} pendência(s) no Painel de Equipamentos.`);
      }

      const titulo =
        atrasados.length === 1
          ? `Lembrete de Devolução de Equipamento (${atrasados[0].solicitante})`
          : `Lembrete de Devolução de Equipamentos (${atrasados.length} pendentes)`;

      const conteudo = [
        'Solicitamos a gentileza de conferir e regularizar a devolução dos equipamentos abaixo junto à Sala TI / PAAC para liberar os próximos agendamentos das turmas:',
        '',
        ...linhas
      ].join('\n');

      const muralCol = db.collection(resolveCollectionName('mural_recados'));
      const insertRes = await muralCol.insertOne({
        titulo,
        categoria: 'Avisos Gerais',
        prioridade: 'Importante',
        destinatarios: 'professores',
        conteudo,
        fixado: false,
        arquivado: false,
        data_criacao: now,
        autor_nome: user.nome || 'Gestão Escolar',
        autor_cargo: user.realRole,
        origemTipo: 'EQUIPAMENTOS_ATRASOS',
        cientes: []
      });

      res.status(201).json({
        ok: true,
        recadoId: String(insertRes.insertedId),
        totalNotificados: atrasados.length
      });
    } catch (err: any) {
      console.error('[Equipamentos] Erro ao publicar aviso no Mural:', err);
      res.status(500).json({ error: 'Erro ao publicar lembrete no Mural.' });
    }
  });
}

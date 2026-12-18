import { db, collection, getDocs, doc, writeBatch, setDoc, resolveClientCollectionName } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { registrarLogAuditoria } from './auditLogger';
import { obterAnoLetivoVigente } from './anoLetivoHelper';

/**
 * Módulo de Backup & Restauração Global do MongoDB Atlas e Sistema
 * Garante extração 100% integral de todas as coleções reais do banco (dinamicamente),
 * eventos da agenda, tarefas, conselhos, atas, anotações hierárquicas, configurações e CSV.
 */

export const COLECOES_SISTEMA = [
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

/**
 * Função utilitária para converter Timestamps e objetos de data do banco em valores serializáveis JSON
 */
function normalizarDadosParaJSON(val) {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch (e) {
      return new Date().toISOString();
    }
  }
  if (typeof val === 'object' && val.seconds !== undefined && val.nanoseconds !== undefined) {
    try {
      return new Date(val.seconds * 1000).toISOString();
    } catch (e) {
      return new Date().toISOString();
    }
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(normalizarDadosParaJSON);
  }
  if (typeof val === 'object') {
    const res = {};
    for (const k of Object.keys(val)) {
      res[k] = normalizarDadosParaJSON(val[k]);
    }
    return res;
  }
  return val;
}

/**
 * Remove recursivamente campos com valores undefined para gravação segura em lote no MongoDB Atlas
 */
function limparValoresUndefined(obj) {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) {
    return obj.map(limparValoresUndefined);
  }
  if (typeof obj === 'object') {
    const res = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        res[k] = limparValoresUndefined(v);
      }
    }
    return res;
  }
  return obj;
}

const LOCAL_STORAGE_SENSITIVE_OR_CACHE_KEYS = new Set([
  'clovis_auth_token',
  'usuarioLogado',
  'usuario_logado',
  'usuario_email',
  'usuario_nome',
  'usuario_nivel',
  'userRole',
  'realUserRole',
  'simulatedRole',
  'clovis_simulated_role',
  'alunos_cache',
  'ocorrencias_cache',
  'busca_ativa_cache',
  'audit_logs_cache',
  'eventos_cache',
  'tasks_cache',
  'rotina_equipe_cache',
  'tarefas_cache',
  'mural_recados_cache',
  'usuarios_cadastrados_cache',
  'professores_anotacoes_cache',
  'ultimo_snapshot_backup_alunos'
]);

const LOCAL_STORAGE_EXCLUDED_PREFIXES = [
  'smartCache_',
  'clovis_cache_'
];

function isSafeLocalStorageConfigKey(key) {
  if (!key || typeof key !== 'string') return false;
  if (LOCAL_STORAGE_SENSITIVE_OR_CACHE_KEYS.has(key)) return false;
  if (LOCAL_STORAGE_EXCLUDED_PREFIXES.some((p) => key.startsWith(p))) return false;
  return true;
}

/**
 * Captura apenas preferências e configurações locais seguras (excluindo tokens de sessão e caches voláteis)
 */
function capturarConfiguracoesLocais() {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return {};
  const dados = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!isSafeLocalStorageConfigKey(k)) continue;
    const val = localStorage.getItem(k);
    if (val !== null) {
      try {
        dados[k] = JSON.parse(val);
      } catch (e) {
        dados[k] = val;
      }
    }
  }
  return dados;
}

/**
 * Captura a configuração institucional e estrutural completa do sistema escolar
 */
export function capturarConfiguracaoCompletaSistema() {
  const locais = capturarConfiguracoesLocais();
  return {
    escola: {
      nome: 'EE Prof. Clóvis de Lucca',
      codigoCie: '045123',
      anoLetivo: obterAnoLetivoVigente(),
      versaoSistema: '20.0',
      programa: 'Programa Ensino Integral (PEI)',
      regime: 'Integral 9 Horas',
      geradoEm: new Date().toISOString()
    },
    parametros_frequencia: {
      metaMinimaPresencaPercent: 75,
      alertaAtrasosQuantidade: 3,
      criticoAtrasosQuantidade: 5,
      toleranciaEntradaMinutos: 15
    },
    regras_acesso_rbac: (typeof window !== 'undefined' && window.PERMISSOES_ABAS) || {
      DIRETOR: ['inicio', 'mural', 'documentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'busca-ativa', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial', 'gerador-horario-direcao', 'auditoria'],
      SENIOR_GOE: ['inicio', 'mural', 'documentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'busca-ativa', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'auditoria'],
      VICE_DIRETOR: ['inicio', 'mural', 'documentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'busca-ativa', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial', 'gerador-horario-direcao', 'auditoria'],
      CGPG: ['inicio', 'mural', 'documentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'busca-ativa', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas', 'conselho-especial'],
      PAAC: ['inicio', 'mural', 'documentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-docente', 'dash-governanca', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'agenda', 'admin', 'rotina-pdca', 'horarios', 'substituicao-pei', 'gerador-atas'],
      PROFESSOR: ['inicio', 'mural', 'documentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-aprovacao', 'registros', 'agenda', 'admin', 'horarios'],
      PROF_AEE: ['inicio', 'mural', 'documentos', 'aee', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-aprovacao', 'registros', 'agenda', 'admin', 'horarios'],
      PROF_RECOMPOSICAO: ['inicio', 'mural', 'documentos', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-convivencia', 'dash-pei', 'dash-aprovacao', 'registros', 'agenda', 'admin', 'horarios'],
      SECRETARIA: ['inicio', 'mural', 'alunos', 'dash-evasao', 'dash-academico', 'dash-pontualidade', 'dash-docente', 'dash-aprovacao', 'presenca-diaria', 'professores', 'registros', 'secretaria', 'busca-ativa', 'agenda', 'admin', 'horarios', 'substituicao-pei']
    },
    configuracoes_locais_chaves: Object.keys(locais),
    cadastros_base: locais.clovis_cadastros_base || {},
    periodos_aula: locais.clovis_periodos_aula || [],
    capacidades_pei: locais.clovis_capacidades_pei_cache || {},
    indisponibilidade_professores: locais.clovis_indisponibilidade_professores || locais.clovis_indisponibilidade_v2 || {},
    preferencias_backup: locais.clovis_backup_configuracoes || {
      incluirConfigEscola: true,
      incluirConfigLocais: true,
      incluirColecoes: true,
      incluirNotas: true,
      incluirAuditLogs: true,
      indentarJSON: true
    }
  };
}

/**
 * Lê preferências e opções ativas de backup da interface se disponíveis
 */
export function obterOpcoesConfiguracaoBackupUI() {
  if (typeof document === 'undefined') {
    return {
      incluirConfigEscola: true,
      incluirConfigLocais: true,
      incluirColecoes: true,
      incluirNotas: true,
      incluirAuditLogs: true,
      indentarJSON: true
    };
  }
  const chkConfigEscola = document.getElementById('cfg-backup-escola');
  const chkConfigLocais = document.getElementById('cfg-backup-locais');
  const chkColecoes = document.getElementById('cfg-backup-colecoes');
  const chkNotas = document.getElementById('cfg-backup-notas');
  const chkLogs = document.getElementById('cfg-backup-logs');
  const chkFormato = document.getElementById('cfg-backup-formatado');

  return {
    incluirConfigEscola: chkConfigEscola ? chkConfigEscola.checked : true,
    incluirConfigLocais: chkConfigLocais ? chkConfigLocais.checked : true,
    incluirColecoes: chkColecoes ? chkColecoes.checked : true,
    incluirNotas: chkNotas ? chkNotas.checked : true,
    incluirAuditLogs: chkLogs ? chkLogs.checked : true,
    indentarJSON: chkFormato ? chkFormato.checked : true
  };
}

/**
 * Obtém os documentos de uma coleção consultando o MongoDB Atlas com fallback e mesclagem
 * inteligente com caches em memória e localStorage para garantir 0% de perda de dados.
 */
export async function obterDocumentosColecao(colName) {
  const mapa = new Map();

  // 1. Tentar ler diretamente do servidor sem cache curto
  try {
    const querySnap = await getDocs(
      collection(db, colName),
      colName === 'alunos' ? { bypassCache: true, include: 'full' } : { bypassCache: true }
    );
    querySnap.forEach(docSnap => {
      const docData = normalizarDadosParaJSON(docSnap.data()) || {};
      const docId = docSnap.id;
      mapa.set(docId, { id: docId, ...docData });
    });
  } catch (err) {
    console.warn(`[BackupManager] Consulta banco para '${colName}':`, err?.message || err);
  }

  // 2. Mesclagem inteligente com dados em memória e localStorage (rejeitando projeções resumidas _isResumo)
  const mesclarItens = (itens, chaveId = 'id') => {
    if (!Array.isArray(itens)) return;
    itens.forEach(item => {
      if (!item || typeof item !== 'object') return;
      if (colName === 'alunos' && item._isResumo === true) return;
      const id = String(
        item[chaveId] || 
        item.id || 
        item.ra || 
        item.email || 
        item.codigo || 
        item.uid ||
        `local-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`
      );
      if (!mapa.has(id)) {
        mapa.set(id, normalizarDadosParaJSON({ id, ...item }));
      } else {
        const existente = mapa.get(id);
        // Preserva dados completos do servidor e apenas preenche campos ausentes
        mapa.set(id, normalizarDadosParaJSON({ ...item, ...existente }));
      }
    });
  };

  if (typeof window !== 'undefined') {
    // Alunos (somente se não for projeção resumida _isResumo)
    if (colName === 'alunos') {
      if (Array.isArray(window.allStudentsData)) mesclarItens(window.allStudentsData, 'ra');
      try {
        const raw = localStorage.getItem('alunos_cache');
        if (raw) mesclarItens(JSON.parse(raw), 'ra');
      } catch (e) {}
    }
    // Eventos & Agenda
    if (colName === 'eventos' || colName === 'agenda') {
      if (Array.isArray(window.eventosCache)) mesclarItens(window.eventosCache);
      try {
        const raw = localStorage.getItem('eventos_cache') || localStorage.getItem('agenda_eventos');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Rotina da Equipe & Tarefas & PDCA
    if (colName === 'rotina_equipe' || colName === 'rotina_pdca' || colName === 'tarefas') {
      if (Array.isArray(window.tasksCache)) mesclarItens(window.tasksCache);
      try {
        const raw = localStorage.getItem('tasks_cache') || localStorage.getItem('rotina_equipe_cache') || localStorage.getItem('tarefas_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Professores Anotações
    if (colName === 'professores_anotacoes') {
      if (Array.isArray(window.professoresAnotacoesCache)) mesclarItens(window.professoresAnotacoesCache);
      try {
        const raw = localStorage.getItem('professores_anotacoes_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Mural de Recados
    if (colName === 'mural_recados') {
      if (Array.isArray(window.muralRecadosCache)) mesclarItens(window.muralRecadosCache);
      try {
        const raw = localStorage.getItem('mural_recados_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Usuários
    if (colName === 'usuarios') {
      if (window.usuariosCacheMap && typeof window.usuariosCacheMap === 'object') {
        mesclarItens(Object.values(window.usuariosCacheMap));
      }
      if (Array.isArray(window.usuariosCache)) mesclarItens(window.usuariosCache);
      try {
        const raw = localStorage.getItem('usuarios_cadastrados_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Ocorrências
    if (colName === 'ocorrencias') {
      if (Array.isArray(window.ocorrenciasCache)) mesclarItens(window.ocorrenciasCache);
      try {
        const raw = localStorage.getItem('ocorrencias_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Horários & Grade
    if (colName === 'horarios') {
      if (Array.isArray(window.gradeCache)) mesclarItens(window.gradeCache);
      try {
        const raw = localStorage.getItem('clovis_horarios_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Projetos PEI
    if (colName === 'projetos_pei') {
      if (Array.isArray(window.projetosCache)) mesclarItens(window.projetosCache);
      try {
        const raw = localStorage.getItem('clovis_projetos_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Substituições
    if (colName === 'substituicoes_diarias' || colName === 'substituicoes_pei') {
      if (Array.isArray(window.substituicoesCache)) mesclarItens(window.substituicoesCache);
      try {
        const raw = localStorage.getItem('clovis_substituicoes_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
    // Busca Ativa
    if (colName === 'busca_ativa') {
      if (Array.isArray(window.buscaAtivaHistoricoCache)) mesclarItens(window.buscaAtivaHistoricoCache);
      if (Array.isArray(window.todosContatosBaCache)) mesclarItens(window.todosContatosBaCache);
      try {
        const raw = localStorage.getItem('busca_ativa_cache');
        if (raw) mesclarItens(JSON.parse(raw));
      } catch (e) {}
    }
  }

  return Array.from(mapa.values());
}

/**
 * Verifica se o usuário atual possui o perfil de autorização de gestão (DIRETOR, VICE_DIRETOR, CGPG, SECRETARIA)
 */
export function validarPermissaoDiretor() {
  if (typeof window !== 'undefined' && typeof window.obterRoleAtual === 'function') {
    window.obterRoleAtual();
  }
  const role = (typeof window !== 'undefined' && (window.realUserRole || window.currentUserRole || localStorage.getItem('usuario_nivel') || localStorage.getItem('userRole'))) || 'PROFESSOR';

  const roleNorm = String(role || '').toUpperCase().trim().replace(/-/g, '_');
  const permitido = roleNorm === 'DIRETOR' || roleNorm === 'VICE_DIRETOR' || roleNorm.includes('DIRETOR') || roleNorm === 'ADMIN' || roleNorm === 'SECRETARIA' || roleNorm === 'CGPG';

  if (!permitido) {
    const msg = `Acesso restrito: Apenas a equipe de Gestão e Secretaria Escolar (cargo real) possui autorização para exportar ou restaurar backups do sistema (perfil real atual: ${roleNorm}).`;
    if (typeof window !== 'undefined') {
      if (typeof window.showToast === 'function') {
        window.showToast(msg, 'warning', 6000);
      } else if (typeof window.showErrorToast === 'function') {
        window.showErrorToast(msg);
      }
    }
    return false;
  }
  return true;
}

/**
 * 1. Extrai 100% de todas as coleções reais do MongoDB Atlas (via endpoint dinâmico do servidor)
 *    com fallback resiliente cliente-a-cliente em caso de indisponibilidade.
 */
export async function extrairTodosDadosSistema(opcoes = {}) {
  const opts = { ...obterOpcoesConfiguracaoBackupUI(), ...opcoes };
  const colecoesData = {};
  let totalDocs = 0;
  let origemExtracao = 'SERVIDOR_COMPLETO_MONGODB';
  let colecoesOmitidasPorPermissao = [];
  let metadadosServidor = {};

  const isConfigCollection = (colName) =>
    colName === 'config_escola' || colName === 'configuracoes' || colName === 'configuracoes_locais';
  const isAuditCollection = (colName) =>
    colName === 'audit_logs' || colName === 'logs_auditoria';
  const isNotasCollection = (colName) =>
    colName === 'fechamento_notas' || colName === 'conselhos_bimestre';

  const deveIncluirColecao = (colName) => {
    if (isAuditCollection(colName)) return false;
    if (isConfigCollection(colName)) return opts.incluirConfigEscola !== false;
    if (isNotasCollection(colName)) return opts.incluirNotas !== false && opts.incluirColecoes !== false;
    return opts.incluirColecoes !== false;
  };

  // 1. Preferência absoluta: varredura dinâmica direta no MongoDB Atlas (db.listCollections())
  let extracaoServidorOk = false;
  if (typeof fetch === 'function') {
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      try {
        const resp = await fetch('/api/admin/backup-completo', {
          method: 'GET',
          headers: getAuthHeaders(),
          cache: 'no-store'
        });
        if (resp.ok) {
          const payload = await resp.json();
          if (payload && payload.sucesso && payload.colecoes && typeof payload.colecoes === 'object') {
            metadadosServidor = payload.metadados || {};
            colecoesOmitidasPorPermissao = Array.isArray(metadadosServidor.colecoesOmitidasPorPermissao)
              ? metadadosServidor.colecoesOmitidasPorPermissao
              : [];
            for (const [colName, docsRaw] of Object.entries(payload.colecoes)) {
              if (!deveIncluirColecao(colName)) continue;
              const docsNorm = Array.isArray(docsRaw) ? normalizarDadosParaJSON(docsRaw) : [];
              colecoesData[colName] = docsNorm;
              totalDocs += docsNorm.length;
            }
            extracaoServidorOk = true;
            break;
          }
        }
        if ((resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504) && tentativa < 3) {
          await new Promise((r) => setTimeout(r, tentativa * 2500));
          continue;
        }
        break;
      } catch (srvErr) {
        if (tentativa < 3) {
          await new Promise((r) => setTimeout(r, tentativa * 2000));
          continue;
        }
        console.warn('[BackupManager] Fallback para extração por coleção:', srvErr?.message || srvErr);
      }
    }
  }

  // 2. Fallback cliente se offline ou rota indisponível (com espaçamento para evitar HTTP 429)
  if (!extracaoServidorOk) {
    origemExtracao = 'FALLBACK_CLIENTE';
    for (const colName of COLECOES_SISTEMA) {
      if (!deveIncluirColecao(colName)) continue;
      try {
        const docs = await obterDocumentosColecao(colName);
        colecoesData[colName] = docs;
        totalDocs += docs.length;
      } catch (colErr) {
        console.warn(`[BackupManager] Aviso ao compilar coleção '${colName}':`, colErr);
        colecoesData[colName] = [];
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  const configuracoesLocais = opts.incluirConfigLocais !== false ? capturarConfiguracoesLocais() : {};
  const configuracao = opts.incluirConfigEscola !== false ? capturarConfiguracaoCompletaSistema() : {};

  return {
    colecoes: colecoesData,
    configuracao,
    configuracoes_locais: configuracoesLocais,
    totalDocs,
    origemExtracao,
    colecoesOmitidasPorPermissao,
    metadadosServidor,
    opcoes: opts
  };
}

/**
 * 2. Exporta backup completo lossless de todas as coleções reais do MongoDB Atlas em formato JSON único (sem duplicação),
 * preservando _backupMeta (_id original, tipo BSON e chaves naturais) para restauração 100% fiel.
 */
export async function exportarBackupCompleto(opcoesParam = {}) {
  if (opcoesParam && typeof opcoesParam.preventDefault === 'function') {
    opcoesParam.preventDefault();
  }
  const opcoesLimpas =
    opcoesParam && typeof opcoesParam === 'object' && typeof opcoesParam.preventDefault !== 'function'
      ? opcoesParam
      : {};

  if (!validarPermissaoDiretor()) return null;

  const btnExportar = typeof document !== 'undefined' ? document.getElementById('btn-exportar-backup-json') : null;
  const textoOriginal = btnExportar ? btnExportar.innerHTML : '';

  try {
    if (btnExportar) {
      btnExportar.disabled = true;
      btnExportar.innerHTML = `<i class="fa-solid fa-spinner animate-spin text-xs"></i><span>Exportando Backup Completo...</span>`;
    }

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast('Iniciando extração integral lossless do MongoDB Atlas (100% das coleções)...', 'info', 4000);
    }

    const {
      colecoes,
      configuracao,
      configuracoes_locais,
      totalDocs,
      origemExtracao,
      colecoesOmitidasPorPermissao,
      metadadosServidor,
      opcoes
    } = await extrairTodosDadosSistema(opcoesLimpas);

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const usuarioNome = (typeof window !== 'undefined' && (localStorage.getItem('usuario_nome') || localStorage.getItem('usuario_logado'))) || 'DIRETOR';
    const userRole = (typeof window !== 'undefined' && (window.realUserRole || window.currentUserRole || localStorage.getItem('usuario_nivel'))) || 'DIRETOR';

    const todasOpcoesAtivas =
      opcoes?.incluirColecoes !== false &&
      opcoes?.incluirConfigEscola !== false &&
      opcoes?.incluirNotas !== false &&
      opcoes?.incluirAuditLogs !== false;

    const restauravel100Porcento =
      origemExtracao === 'SERVIDOR_COMPLETO_MONGODB' &&
      metadadosServidor?.restauravel100Porcento === true &&
      todasOpcoesAtivas;

    const resumoColecoes = Object.fromEntries(Object.entries(colecoes).map(([k, v]) => [k, v.length]));
    const colecoesVazias = Object.entries(colecoes).filter(([, v]) => v.length === 0).map(([k]) => k);

    const backupData = {
      metadados: {
        sistema: 'Escola E.E. Clóvis de Lucca',
        versao: '22.0',
        formatoBackup: metadadosServidor?.formatoBackup || 'LOSSLESS_V22',
        tipoBackup: 'COMPLETO_INTEGRAL_MONGODB_LOSSLESS',
        origemExtracao,
        restauravel100Porcento,
        usuariosIncluiCredenciais: Boolean(metadadosServidor?.usuariosIncluiCredenciais),
        cobertura: restauravel100Porcento
          ? '100% Integral Lossless (Todas as coleções reais do MongoDB com IDs/tipos BSON originais + Configurações + Preferências locais)'
          : 'Parcial (verifique filtros marcados ou perfil DIRETOR para cópia 100% integral)',
        exportadoEm: now.toISOString(),
        exportadoPor: usuarioNome,
        role: userRole,
        totalColecoes: Object.keys(colecoes).length,
        totalDocumentos: totalDocs,
        colecoesOmitidasPorPermissao,
        colecoesVazias,
        integridadeSha256: metadadosServidor?.integridadeSha256 || null,
        resumoColecoes
      },
      // Configuração estrutural e parâmetros institucionais
      configuracao,
      // 100% das coleções reais do MongoDB Atlas (fonte única sem duplicação)
      colecoes,
      // Preferências locais seguras do navegador (sem tokens de autenticação nem caches voláteis)
      configuracoes_locais
    };

    // Download automático do arquivo JSON (com ou sem indentação conforme configuração)
    const jsonString = opcoes?.indentarJSON !== false ? JSON.stringify(backupData, null, 2) : JSON.stringify(backupData);
    const tamanhoMb = (new Blob([jsonString]).size / (1024 * 1024)).toFixed(2);
    const fileName = `backup_clovis_integral_${dateStr}.json`;
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    // Salvar snapshot de presença dos estudantes para comparativo de evolução na Busca Ativa
    try {
      const alunosExportados = Array.isArray(colecoes.alunos) ? colecoes.alunos : [];
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && alunosExportados.length > 0) {
        const snapshot = {
          data: now.toISOString(),
          dataFormatada: now.toLocaleDateString('pt-BR'),
          nome: `Backup ${dateStr}`,
          fileName,
          totalAlunos: alunosExportados.length,
          alunosMap: alunosExportados.map(a => ({
            ra: String(a.ra || '').trim(),
            nome: a.nome,
            turma: a.turma,
            presenca: a.presenca ?? a.presenca_anual ?? a.presenca_26_06 ?? a.frequencia ?? '0%'
          }))
        };
        localStorage.setItem('ultimo_snapshot_backup_alunos', JSON.stringify(snapshot));
      }
    } catch (snapErr) {
      console.warn('[BackupManager] Aviso ao salvar snapshot para comparativo:', snapErr);
    }

    // Registro na Trilha de Auditoria
    await registrarLogAuditoria({
      modulo: 'Backup e Restauração',
      acao: 'EXPORTAR_BACKUP_JSON',
      descricao: `Exportado backup integral JSON v22 (${totalDocs} documentos em ${Object.keys(colecoes).length} coleções, ${tamanhoMb} MB, restaurável 100%: ${restauravel100Porcento ? 'SIM' : 'PARCIAL'}).`,
      detalhes: { fileName, totalDocs, tamanhoMb, restauravel100Porcento, colecoesResumo: resumoColecoes }
    });

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      const avisoParcial = !restauravel100Porcento
        ? ' Atenção: para backup 100% integral (com senhas de usuários e conselhos), exporte como DIRETOR com todas as opções marcadas.'
        : '';
      window.showToast(
        `Backup JSON exportado com sucesso! "${fileName}" (${totalDocs} documentos em ${Object.keys(colecoes).length} coleções • ${tamanhoMb} MB).${avisoParcial}`,
        restauravel100Porcento ? 'success' : 'warning',
        8000
      );
    }

    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('clovis_ultimo_backup_virada_ts', String(Date.now()));
        sessionStorage.setItem('clovis_ultimo_backup_virada_file', fileName);
      }
    } catch (_) {}

    return backupData;
  } catch (err) {
    console.error('[BackupManager] Erro ao exportar backup completo JSON:', err);
    if (typeof window !== 'undefined' && typeof window.showErrorToast === 'function') {
      window.showErrorToast('Erro ao extrair dados do MongoDB para backup JSON!', err);
    }
    throw err;
  } finally {
    if (btnExportar) {
      btnExportar.disabled = false;
      btnExportar.innerHTML = textoOriginal || `<i class="fa-solid fa-box text-xs text-emerald-200"></i><span>📦 Baixar Backup Completo (JSON)</span>`;
    }
  }
}

/**
 * 3. Exporta TODAS as coleções do sistema e do banco de dados para um arquivo CSV mestre unificado
 */
export async function exportarBackupCompletoCSV() {
  if (!validarPermissaoDiretor()) return null;

  const btnExportarCSV = typeof document !== 'undefined' ? document.getElementById('btn-exportar-backup-csv-global') : null;
  const textoOriginal = btnExportarCSV ? btnExportarCSV.innerHTML : '';

  try {
    if (btnExportarCSV) {
      btnExportarCSV.disabled = true;
      btnExportarCSV.innerHTML = `<i class="fa-solid fa-spinner animate-spin text-xs"></i><span>Gerando CSV Global...</span>`;
    }

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast('Extraindo todas as tabelas e coleções do banco para compilar o CSV mestre...', 'info', 4000);
    }

    const { colecoes, totalDocs } = await extrairTodosDadosSistema();

    if (totalDocs === 0) {
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Nenhum dado encontrado no banco para exportação CSV.', 'warning');
      }
      return null;
    }

    // Estrutura das Colunas do CSV Mestre Unificado
    const csvHeaders = [
      'Colecao_Sistema',
      'ID_Documento',
      'Identificador_Principal',
      'Nome_Descricao',
      'Status_ou_Categoria',
      'Data_Referencia',
      'Turma_ou_Cargo_ou_Tipo',
      'Detalhes_Completos_JSON'
    ];

    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      let str = typeof val === 'object' ? JSON.stringify(val) : String(val);
      str = str.replace(/"/g, '""').replace(/\r?\n|\r/g, ' ');
      return `"${str}"`;
    };

    const rows = [csvHeaders.map(h => `"${h}"`).join(';')];

    for (const [colName, docs] of Object.entries(colecoes)) {
      docs.forEach(docItem => {
        const id = docItem.id || docItem.ra || docItem.codigo || '';
        
        // Identificador Principal baseado no tipo de coleção
        let identificador = docItem.ra || docItem.numero_serie || docItem.patrimonio || docItem.email || docItem.codigo || id;
        let nomeDescricao = docItem.nome || docItem.titulo || docItem.modelo || docItem.descricao || docItem.nomeCompleto || docItem.nome_completo || '';
        let statusCat = docItem.status || docItem.categoria || docItem.tipo || docItem.perfil || docItem.prioridade || '';
        let dataRef = docItem.data || docItem.dataUso || docItem.data_uso || docItem.criadoEm || docItem.criado_em || docItem.dataHora || docItem.dataLimite || '';
        let turmaCargo = docItem.turma || docItem.cargo || docItem.disciplina || docItem.responsavel || docItem.localizacao || '';

        const jsonCompleto = { ...docItem };

        const rowValues = [
          escapeCSV(colName),
          escapeCSV(id),
          escapeCSV(identificador),
          escapeCSV(nomeDescricao),
          escapeCSV(statusCat),
          escapeCSV(dataRef),
          escapeCSV(turmaCargo),
          escapeCSV(jsonCompleto)
        ];

        rows.push(rowValues.join(';'));
      });
    }

    const csvContent = '\uFEFF' + rows.join('\r\n'); // BOM UTF-8 para correta abertura no Excel
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const fileName = `backup_clovis_completo_${dateStr}.csv`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    // Registro de Auditoria
    await registrarLogAuditoria({
      modulo: 'Backup e Restauração',
      acao: 'EXPORTAR_BACKUP_CSV',
      descricao: `Exportado backup completo CSV do banco de dados (${totalDocs} registros em ${Object.keys(colecoes).length} coleções).`,
      detalhes: { fileName, totalDocs, totalLinhas: rows.length }
    });

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast(`Backup CSV Global exportado com sucesso! Arquivo "${fileName}" gerado com ${totalDocs} registros em todas as tabelas.`, 'success', 7000);
    }

    return fileName;
  } catch (err) {
    console.error('[BackupManager] Erro ao exportar backup CSV completo:', err);
    if (typeof window !== 'undefined' && typeof window.showErrorToast === 'function') {
      window.showErrorToast('Erro ao compilar e exportar o CSV mestre do banco!', err);
    }
    throw err;
  } finally {
    if (btnExportarCSV) {
      btnExportarCSV.disabled = false;
      btnExportarCSV.innerHTML = textoOriginal || `<i class="fa-solid fa-file-csv text-xs text-emerald-200"></i><span>📊 Baixar Backup Completo (CSV)</span>`;
    }
  }
}

/**
 * 4. EXPORTAÇÃO EXAUSTIVA DA BASE DE ESTUDANTES EM CSV
 * Contempla 100% dos dados cadastrais, pedagógicos (PEI), notas bimestrais,
 * frequência, busca ativa, ocorrências e campos dinâmicos sem qualquer omissão.
 */
export async function exportarBaseAlunosCSV(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const botoes = [
    typeof document !== 'undefined' ? document.getElementById('btn-exportar-csv') : null,
    typeof document !== 'undefined' ? document.getElementById('btn-exportar-alunos-csv-admin') : null
  ].filter(Boolean);

  const textosOriginais = botoes.map(b => b.innerHTML);

  try {
    botoes.forEach(b => {
      b.disabled = true;
      b.innerHTML = `<i class="fa-solid fa-spinner animate-spin text-xs mr-1"></i><span>Exportando Alunos...</span>`;
    });

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast('Compilando base integral de estudantes, ocorrências, busca ativa e notas...', 'info', 4000);
    }

    // 1. Obter alunos da coleção e caches
    let alunosList = await obterDocumentosColecao('alunos');
    if ((!alunosList || alunosList.length === 0) && typeof window !== 'undefined' && Array.isArray(window.allStudentsData)) {
      alunosList = [...window.allStudentsData];
    }

    if (!alunosList || alunosList.length === 0) {
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Nenhum estudante encontrado no banco de dados para exportação.', 'warning');
      }
      return;
    }

    // 2. Obter ocorrências para enriquecer cada aluno
    const ocorrencias = await obterDocumentosColecao('ocorrencias');
    const ocorrenciasPorAluno = new Map();
    ocorrencias.forEach(oc => {
      const raKey = String(oc.alunoRa || oc.ra || '').replace(/\D/g, '');
      if (!raKey) return;
      if (!ocorrenciasPorAluno.has(raKey)) ocorrenciasPorAluno.set(raKey, []);
      ocorrenciasPorAluno.get(raKey).push(oc);
    });

    // 3. Obter contatos de busca ativa para enriquecer cada aluno
    const buscaAtivaDocs = await obterDocumentosColecao('busca_ativa');
    const buscaAtivaPorAluno = new Map();
    buscaAtivaDocs.forEach(ba => {
      const raKey = String(ba.alunoRa || ba.ra || '').replace(/\D/g, '');
      if (!raKey) return;
      if (!buscaAtivaPorAluno.has(raKey)) buscaAtivaPorAluno.set(raKey, []);
      buscaAtivaPorAluno.get(raKey).push(ba);
    });

    // 4. Mapear todas as colunas canônicas do sistema
    const colunasEstaticas = [
      { key: 'ra', label: 'RA' },
      { key: 'digito', label: 'DIGITO' },
      { key: 'nome', label: 'NOME_COMPLETO' },
      { key: 'turma', label: 'TURMA' },
      { key: 'segmento', label: 'SEGMENTO' },
      { key: 'numero_chamada', label: 'NUMERO_CHAMADA' },
      { key: 'status', label: 'STATUS_MATRICULA' },
      { key: 'situacao', label: 'SITUACAO_ALUNO' },
      // Modelo PEI & Pedagógico
      { key: 'tutor_2026', label: 'TUTOR_PEDAGOGICO' },
      { key: 'projeto_vida_2026', label: 'PROJETO_DE_VIDA' },
      { key: 'sonhos', label: 'SONHOS_E_OBJETIVOS' },
      { key: 'clube', label: 'CLUBE_JUVENIL' },
      { key: 'eletivas', label: 'ELETIVAS' },
      { key: 'protagonismo', label: 'PROTAGONISMO_JUVENIL' },
      { key: 'evolucao', label: 'EVOLUCAO_PEDAGOGICA' },
      { key: 'acoes_2026', label: 'ACOES_PEDAGOGICAS' },
      { key: 'recomposicao', label: 'PROJETO_RECOMPOSICAO' },
      { key: 'aee', label: 'AEE_ATENDIMENTO_ESPECIAL' },
      { key: 'termo_responsabilidade', label: 'TERMO_RESPONSABILIDADE' },
      // Frequência & Presença
      { key: 'presenca_anual', label: 'PRESENCA_ANUAL_PCT' },
      { key: 'presenca_atual', label: 'PRESENCA_ATUAL_PCT' },
      { key: 'frequencia_1_sem', label: 'FREQUENCIA_1_SEMESTRE' },
      { key: 'frequencia_2_sem', label: 'FREQUENCIA_2_SEMESTRE' },
      { key: 'presenca_15_06', label: 'PRESENCA_MARCO_15_06' },
      { key: 'presenca_26_06', label: 'PRESENCA_MARCO_26_06' },
      { key: 'atrasos', label: 'TOTAL_ATRASOS' },
      { key: 'total_faltas', label: 'TOTAL_FALTAS' },
      // Busca Ativa
      { key: 'status_ba', label: 'STATUS_BUSCA_ATIVA' },
      { key: 'sla_busca_ativa', label: 'SLA_BUSCA_ATIVA' },
      { key: 'ficha_cta', label: 'FICHA_CTA' },
      { key: 'oficio', label: 'OFICIO_CONSELHO_TUTELAR' },
      { key: 'resumo_busca_ativa', label: 'HISTORICO_BUSCA_ATIVA_RESUMO' },
      // Contato & Família
      { key: 'telefone', label: 'TELEFONE_PRINCIPAL' },
      { key: 'celular', label: 'CELULAR_WHATSAPP' },
      { key: 'telefones_adicionais', label: 'TELEFONES_ADICIONAIS' },
      { key: 'responsavel', label: 'NOME_RESPONSAVEL' },
      { key: 'mae', label: 'NOME_MAE' },
      { key: 'pai', label: 'NOME_PAI' },
      { key: 'filiacao', label: 'FILIACAO_COMPLETA' },
      { key: 'endereco', label: 'ENDERECO_COMPLETO' },
      { key: 'bairro', label: 'BAIRRO' },
      { key: 'cep', label: 'CEP' },
      { key: 'referencia', label: 'PONTO_REFERENCIA' },
      // Rendimento Escolar / Notas Bimestrais (SED)
      { key: 'media_geral', label: 'MEDIA_GERAL_NOTAS' },
      { key: 'qtd_abaixo_basico', label: 'QTD_DISCIPLINAS_ABAIXO_BASICO' },
      { key: 'notas_1b', label: 'NOTAS_1_BIMESTRE' },
      { key: 'notas_2b', label: 'NOTAS_2_BIMESTRE' },
      { key: 'notas_3b', label: 'NOTAS_3_BIMESTRE' },
      { key: 'notas_4b', label: 'NOTAS_4_BIMESTRE' },
      { key: 'notas_final', label: 'NOTAS_RECUPERACAO_FINAL' },
      { key: 'fechamento_notas_resumo', label: 'NOTAS_BIMESTRAIS_RESUMO' },
      { key: 'ultima_atualizacao_notas', label: 'ULTIMA_ATUALIZACAO_NOTAS' },
      // Ocorrências e Histórico Integral
      { key: 'total_ocorrencias', label: 'TOTAL_OCORRENCIAS' },
      { key: 'resumo_ocorrencias', label: 'RESUMO_OCORRENCIAS' },
      { key: 'ocorrencias_detalhadas_json', label: 'OCORRENCIAS_COMPLETAS_JSON' },
      { key: 'busca_ativa_detalhada_json', label: 'BUSCA_ATIVA_COMPLETA_JSON' }
    ];

    // 5. Descobrir dinamicamente quaisquer outros campos adicionais presentes nos documentos
    const chavesFixasSet = new Set(colunasEstaticas.map(c => c.key));
    chavesFixasSet.add('id');
    chavesFixasSet.add('docId');
    chavesFixasSet.add('_temp');

    const chavesDinamicasSet = new Set();
    alunosList.forEach(aluno => {
      Object.keys(aluno).forEach(k => {
        if (!chavesFixasSet.has(k) && k !== 'fechamento_notas' && k !== 'fechamentos' && k !== 'notas' && k !== 'foto' && k !== '_fotoCarregada') {
          chavesDinamicasSet.add(k);
        }
      });
    });

    const colunasDinamicas = Array.from(chavesDinamicasSet).sort().map(k => ({
      key: k,
      label: `EXTRA_${k.toUpperCase()}`
    }));

    // Lista final de todas as colunas do CSV
    const todasColunas = [
      ...colunasEstaticas,
      ...colunasDinamicas,
      { key: '__dados_completos_json__', label: 'DADOS_COMPLETOS_JSON' }
    ];

    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      let str;
      if (typeof val === 'object') {
        try {
          str = JSON.stringify(val);
        } catch (e) {
          str = String(val);
        }
      } else {
        str = String(val);
      }
      str = str.replace(/"/g, '""').replace(/\r?\n|\r/g, ' ');
      return `"${str}"`;
    };

    // Linha de Cabeçalho com delimitador ponto e vírgula
    const headerRow = todasColunas.map(c => `"${c.label}"`).join(';');

    // Linhas de Dados
    const dataRows = alunosList.map(aluno => {
      const raLimpo = String(aluno.ra || aluno.id || '').replace(/\D/g, '');
      const ocs = ocorrenciasPorAluno.get(raLimpo) || [];
      const bas = buscaAtivaPorAluno.get(raLimpo) || [];

      // Resumos textuais inteligentes para ocorrências e busca ativa
      const resumoOcorrencias = ocs.length > 0
        ? ocs.map(o => `[${o.data || 'S/D'}] ${o.tipo || 'Ocorrência'}: ${o.descricao || ''} (${o.autor || 'Sistema'})`).join(' | ')
        : 'Nenhuma ocorrência registrada';

      const resumoBuscaAtiva = bas.length > 0
        ? bas.map(b => `[${b.data || 'S/D'}] ${b.tipoContato || b.tipo || 'Contato'}: ${b.resultado || b.descricao || ''}`).join(' | ')
        : (aluno.status_ba || aluno.sla_busca_ativa ? `Status: ${aluno.status_ba || ''}` : 'Sem pendências');

      // Fechamento de notas SED por bimestre
      let notasResumo = '';
      let notas1B = '';
      let notas2B = '';
      let notas3B = '';
      let notas4B = '';
      let notasFinal = '';
      let mediaCalc = aluno.media_geral || '';
      let qtdAbaixo = aluno.qtd_abaixo_basico || '';

      const formatarDisciplinasBimestre = (dadosBim) => {
        if (!dadosBim || typeof dadosBim !== 'object') return '';
        const discObj = dadosBim.disciplinas || dadosBim;
        if (typeof discObj !== 'object') return String(discObj);
        const list = [];
        Object.entries(discObj).forEach(([disc, det]) => {
          if (det && typeof det === 'object') {
            list.push(`${disc}: ${det.mencaoNota || det.nota || det.notaNum || '-'}`);
          } else if (det) {
            list.push(`${disc}: ${det}`);
          }
        });
        return list.join(' | ');
      };

      const fech = aluno.fechamento_notas || aluno.fechamentos || aluno.notas;
      if (fech && typeof fech === 'object') {
        const partes = [];
        Object.entries(fech).forEach(([bim, dadosBim]) => {
          const strBim = formatarDisciplinasBimestre(dadosBim);
          if (strBim) {
            partes.push(`[${bim}] ${strBim}`);
            const bimNorm = String(bim).toUpperCase().trim();
            if (bimNorm === '1B' || bimNorm === '1' || bimNorm.includes('1º') || bimNorm.includes('1O')) notas1B = strBim;
            else if (bimNorm === '2B' || bimNorm === '2' || bimNorm.includes('2º') || bimNorm.includes('2O')) notas2B = strBim;
            else if (bimNorm === '3B' || bimNorm === '3' || bimNorm.includes('3º') || bimNorm.includes('3O')) notas3B = strBim;
            else if (bimNorm === '4B' || bimNorm === '4' || bimNorm.includes('4º') || bimNorm.includes('4O')) notas4B = strBim;
            else if (bimNorm === 'FINAL' || bimNorm.includes('REC') || bimNorm.includes('FINAL')) notasFinal = strBim;
          }
        });
        notasResumo = partes.join(' || ');
      }

      return todasColunas.map(col => {
        const k = col.key;
        if (k === '__dados_completos_json__') {
          return escapeCSV(aluno);
        }
        if (k === 'total_ocorrencias') {
          return escapeCSV(ocs.length);
        }
        if (k === 'resumo_ocorrencias') {
          return escapeCSV(resumoOcorrencias);
        }
        if (k === 'ocorrencias_detalhadas_json') {
          return escapeCSV(ocs);
        }
        if (k === 'busca_ativa_detalhada_json') {
          return escapeCSV(bas);
        }
        if (k === 'resumo_busca_ativa') {
          return escapeCSV(resumoBuscaAtiva);
        }
        if (k === 'fechamento_notas_resumo') {
          return escapeCSV(notasResumo);
        }
        if (k === 'notas_1b') {
          return escapeCSV(notas1B);
        }
        if (k === 'notas_2b') {
          return escapeCSV(notas2B);
        }
        if (k === 'notas_3b') {
          return escapeCSV(notas3B);
        }
        if (k === 'notas_4b') {
          return escapeCSV(notas4B);
        }
        if (k === 'notas_final') {
          return escapeCSV(notasFinal);
        }
        if (k === 'media_geral') {
          return escapeCSV(mediaCalc);
        }
        if (k === 'qtd_abaixo_basico') {
          return escapeCSV(qtdAbaixo);
        }
        if (k === 'tutor_2026') {
          return escapeCSV(aluno.tutor || aluno.tutor_2027 || aluno.tutor_2026 || '');
        }
        if (k === 'projeto_vida_2026') {
          return escapeCSV(aluno.projeto_vida_2026 || aluno.projeto_vida || aluno.projetoDeVida || '');
        }
        if (k === 'acoes_2026') {
          return escapeCSV(aluno.acoes_2026 || aluno.acoes_2025 || aluno.acoes || '');
        }
        if (k === 'eletivas') {
          return escapeCSV(aluno.eletivas || aluno.eletiva || aluno.eletiva_1_2026 || '');
        }
        if (k === 'presenca_anual') {
          return escapeCSV(aluno.presenca_anual || aluno.presenca_atual || aluno.frequencia_atual || aluno.frequencia || '');
        }
        if (k === 'recomposicao') {
          return escapeCSV(aluno.recomposicao ? 'SIM' : 'NÃO');
        }
        if (k === 'aee') {
          return escapeCSV(aluno.aee ? 'SIM' : 'NÃO');
        }

        let val = aluno[k];
        if (val === undefined || val === null) val = '';
        return escapeCSV(val);
      }).join(';');
    });

    const csvContent = '\uFEFF' + [headerRow, ...dataRows].join('\r\n');
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const fileName = `base_alunos_clovis_completa_${dateStr}.csv`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    // Registro na Trilha de Auditoria
    await registrarLogAuditoria({
      modulo: 'Alunos',
      acao: 'EXPORTAR_BASE_ALUNOS_CSV',
      descricao: `Exportada base completa de estudantes em CSV com todos os atributos (${alunosList.length} estudantes, ${todasColunas.length} colunas).`,
      detalhes: { fileName, totalAlunos: alunosList.length, totalColunas: todasColunas.length }
    });

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast(`Base completa de estudantes exportada com sucesso! (${alunosList.length} alunos, ${todasColunas.length} colunas no arquivo "${fileName}").`, 'success', 7000);
    }

    return fileName;
  } catch (err) {
    console.error('[BackupManager] Erro ao exportar base completa de estudantes em CSV:', err);
    if (typeof window !== 'undefined' && typeof window.showErrorToast === 'function') {
      window.showErrorToast('Erro ao compilar base de alunos em CSV!', err);
    }
    throw err;
  } finally {
    botoes.forEach((b, idx) => {
      b.disabled = false;
      b.innerHTML = textosOriginais[idx] || `<i class="fa-solid fa-file-csv text-xs"></i><span>Exportar Base de Alunos (CSV)</span>`;
    });
  }
}

/**
 * Analisa e normaliza um arquivo JSON de backup (v22 lossless ou formatos legados v20/v21/array)
 * sem gravar nada no banco nem no localStorage.
 */
export function analisarBackupJSON(conteudoJSON) {
  let parsedObj;
  if (typeof conteudoJSON === 'string') {
    parsedObj = JSON.parse(conteudoJSON);
  } else if (typeof conteudoJSON === 'object' && conteudoJSON !== null) {
    parsedObj = conteudoJSON;
  } else {
    throw new Error('Formato de arquivo inválido. Deve ser um JSON válido.');
  }

  if (parsedObj.data && typeof parsedObj.data === 'object' && !Array.isArray(parsedObj.data)) {
    parsedObj = parsedObj.data;
  } else if (parsedObj.backup && typeof parsedObj.backup === 'object' && !Array.isArray(parsedObj.backup)) {
    parsedObj = parsedObj.backup;
  }

  let colecoesBrutas = {};
  if (parsedObj.colecoes && typeof parsedObj.colecoes === 'object' && !Array.isArray(parsedObj.colecoes)) {
    colecoesBrutas = { ...parsedObj.colecoes };
  } else if (Array.isArray(parsedObj)) {
    colecoesBrutas = { alunos: parsedObj };
  } else {
    Object.keys(parsedObj).forEach((k) => {
      if (Array.isArray(parsedObj[k]) && k !== 'metadados' && k !== 'configuracoes_locais') {
        colecoesBrutas[k] = parsedObj[k];
      }
    });
  }

  // Compatibilidade legada para chaves diretas quando não vieram dentro de colecoes
  const fallbackKeys = [
    ['agenda_eventos', 'agenda_eventos'],
    ['tarefas_equipe', 'tarefas_equipe'],
    ['alunos', 'alunos'],
    ['professores_anotacoes', 'professores_anotacoes'],
    ['usuarios', 'usuarios']
  ];
  for (const [colKey, topKey] of fallbackKeys) {
    if ((!colecoesBrutas[colKey] || colecoesBrutas[colKey].length === 0) && Array.isArray(parsedObj[topKey]) && parsedObj[topKey].length > 0) {
      colecoesBrutas[colKey] = parsedObj[topKey];
    }
  }

  // Deduplicar apelidos para o nome canônico real do MongoDB, preservando também coleções vazias declaradas no v22
  const colecoesMap = {};
  Object.entries(colecoesBrutas).forEach(([rawCol, list]) => {
    if (!Array.isArray(list)) return;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(rawCol) || rawCol.startsWith('system.')) return;
    const canonicalCol = resolveClientCollectionName(rawCol);
    if (!colecoesMap[canonicalCol] || list.length > colecoesMap[canonicalCol].length) {
      colecoesMap[canonicalCol] = list;
    }
  });

  let totalDocs = 0;
  const resumoPorColecao = [];
  Object.entries(colecoesMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([col, list]) => {
      totalDocs += list.length;
      resumoPorColecao.push({ colecao: col, quantidade: list.length });
    });

  return {
    parsedObj,
    colecoesMap,
    resumoPorColecao,
    totalColecoes: Object.keys(colecoesMap).length,
    totalColecoesComDados: resumoPorColecao.filter((r) => r.quantidade > 0).length,
    totalDocs,
    metadados: parsedObj.metadados || {},
    configuracoesLocais:
      parsedObj.configuracoes_locais && typeof parsedObj.configuracoes_locais === 'object'
        ? parsedObj.configuracoes_locais
        : {},
    preferenciasBackup: parsedObj.configuracao?.preferencias_backup || null
  };
}

/**
 * Divide uma lista de documentos em lotes respeitando limite seguro de bytes (3.5 MB) e máximo de 500 docs por requisição
 */
function particionarDocumentosPorBytes(docs, maxBytes = 3_500_000, maxDocs = 500) {
  if (!Array.isArray(docs) || docs.length === 0) return [[]];
  const chunks = [];
  let atual = [];
  let bytesAtual = 0;

  for (const docItem of docs) {
    let estBytes = 512;
    try {
      estBytes = JSON.stringify(docItem).length * 1.15;
    } catch (_) {}

    if (atual.length > 0 && (atual.length >= maxDocs || bytesAtual + estBytes > maxBytes)) {
      chunks.push(atual);
      atual = [];
      bytesAtual = 0;
    }
    atual.push(docItem);
    bytesAtual += estBytes;
  }

  if (atual.length > 0) chunks.push(atual);
  return chunks;
}

/**
 * 5. Restaura o backup global JSON diretamente via servidor (bulkWrite lossless, somente DIRETOR)
 *    Suporta modo 'mesclar' (padrão seguro) e 'substituir' (espelho 100% idêntico ao backup).
 */
export async function restaurarBackupCompleto(conteudoJSON, onProgress, opcoesRestore = {}) {
  if (typeof window !== 'undefined' && typeof window.obterRoleAtual === 'function') {
    window.obterRoleAtual();
  }
  const realRole = typeof window !== 'undefined' ? String(window.realUserRole || '').toUpperCase().trim() : '';
  if (realRole !== 'DIRETOR') {
    const msg = 'Acesso negado: apenas o perfil real de DIRETOR pode restaurar backups no banco de dados.';
    window.showToast?.(msg, 'error', 5000);
    return { sucesso: false, erro: msg };
  }

  try {
    const analise =
      conteudoJSON && conteudoJSON.colecoesMap && conteudoJSON.resumoPorColecao
        ? conteudoJSON
        : analisarBackupJSON(conteudoJSON);

    const { colecoesMap, totalDocs, configuracoesLocais, preferenciasBackup } = analise;
    const modo = opcoesRestore?.modo === 'substituir' ? 'substituir' : 'mesclar';
    const confirmacao = String(opcoesRestore?.confirmacao || '').trim().toUpperCase();

    if (modo === 'substituir' && confirmacao !== 'RESTAURAR') {
      throw new Error('Digite exatamente RESTAURAR para confirmar a substituição integral das coleções.');
    }

    const listaColecoes = Object.keys(colecoesMap).filter((c) => {
      const list = colecoesMap[c];
      return Array.isArray(list) && (modo === 'substituir' ? true : list.length > 0);
    });

    if (listaColecoes.length === 0 || (modo === 'mesclar' && totalDocs === 0)) {
      window.showToast?.('Nenhum registro encontrado no arquivo de backup para restaurar.', 'warning');
      return { sucesso: false, totalDocs: 0 };
    }

    let totalProcessados = 0;
    let totalUpserted = 0;
    let totalModified = 0;
    let totalErros = 0;
    const colecoesRestauradas = [];
    const colecoesComErro = [];

    for (const colName of listaColecoes) {
      const docsDaColecao = colecoesMap[colName] || [];
      const chunks = particionarDocumentosPorBytes(docsDaColecao, 3_500_000, 500);

      for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
        const lote = chunks[chunkIdx];
        const resp = await fetch('/api/admin/restaurar-backup-colecao', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            colecao: colName,
            documentos: lote,
            modo,
            chunkIndex: chunkIdx,
            ...(modo === 'substituir' ? { confirmacao: 'RESTAURAR' } : {})
          })
        });

        const resJson = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(resJson?.error || `Falha HTTP ${resp.status} ao restaurar coleção "${colName}" (lote ${chunkIdx + 1}/${chunks.length}).`);
        }

        totalProcessados += Number(resJson.processados) || 0;
        totalUpserted += Number(resJson.upserted) || 0;
        totalModified += Number(resJson.modified) || 0;
        if (Number(resJson.erros) > 0) {
          totalErros += Number(resJson.erros);
          if (!colecoesComErro.includes(colName)) colecoesComErro.push(colName);
        }

        if (typeof onProgress === 'function') {
          const percentual = totalDocs > 0 ? Math.min(99, Math.round((totalProcessados / totalDocs) * 100)) : 100;
          onProgress({
            restaurados: totalProcessados,
            total: totalDocs,
            percentual,
            colecaoAtual: colName
          });
        }
      }

      colecoesRestauradas.push(colName);
    }

    // Finaliza no servidor: invalida caches em RAM, dispara SSE para todos os usuários e registra auditoria
    const finResp = await fetch('/api/admin/restaurar-backup-finalizar', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        colecoes: colecoesRestauradas,
        modo,
        totalDocumentos: totalProcessados,
        totalErros
      })
    });
    if (!finResp.ok) {
      console.warn('[BackupManager] Aviso na finalização pós-restauração:', finResp.status);
    }

    // Restaura SOMENTE preferências locais seguras (NUNCA sobrescreve clovis_auth_token ou sessão ativa!)
    try {
      if (typeof localStorage !== 'undefined') {
        // Limpa caches voláteis antigos para forçar leitura fresca do banco recém-restaurado
        ['alunos_cache', 'ocorrencias_cache', 'busca_ativa_cache', 'mural_recados_cache', 'audit_logs_cache'].forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch (_) {}
        });

        Object.entries(configuracoesLocais || {}).forEach(([k, val]) => {
          if (!isSafeLocalStorageConfigKey(k)) return;
          try {
            localStorage.setItem(k, typeof val === 'object' ? JSON.stringify(val) : String(val));
          } catch (_) {}
        });

        if (preferenciasBackup && typeof preferenciasBackup === 'object') {
          try {
            localStorage.setItem('clovis_backup_configuracoes', JSON.stringify(preferenciasBackup));
          } catch (_) {}
        }
      }
    } catch (eCfg) {
      console.warn('[BackupManager] Aviso ao restaurar preferências locais seguras:', eCfg);
    }

    if (typeof onProgress === 'function') {
      onProgress({
        restaurados: totalProcessados,
        total: totalDocs,
        percentual: 100,
        colecaoAtual: 'Sincronizando interface...'
      });
    }

    // Recarregamento limpo de todos os módulos ativos na interface
    if (typeof window !== 'undefined') {
      const recarregadores = [
        window.carregarDadosReais,
        window.carregarMuralRecados,
        window.carregarListaUsuarios,
        window.carregarUsuarios,
        window.carregarHistoricoOcorrenciasGeral,
        window.carregarEventosGeral,
        window.carregarTodosOsContatosGeralBa,
        window.carregarModelos,
        window.carregarColunasPersonalizadas,
        window.carregarLogsAuditoria,
        window.applyStudentFilters
      ];

      for (const fn of recarregadores) {
        if (typeof fn === 'function') {
          try {
            await fn();
          } catch (eFn) {
            console.warn('[BackupManager] Aviso ao recarregar módulo pós-restauração:', eFn);
          }
        }
      }

      window.dispatchEvent(new CustomEvent('agendaeventosupdated'));
      window.dispatchEvent(new CustomEvent('tarefasupdated'));
      window.dispatchEvent(new CustomEvent('studentsdataupdated'));
      window.dispatchEvent(new CustomEvent('student-data-updated'));
      window.dispatchEvent(new CustomEvent('taborrolechange'));
    }

    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      const modoLabel = modo === 'substituir' ? 'Substituição Integral' : 'Mesclagem';
      const resumoErro = totalErros > 0 ? ` (${totalErros} erro(s) em: ${colecoesComErro.join(', ')})` : ' — 0 erros!';
      window.showToast(
        `Restauração (${modoLabel}) concluída! ${totalProcessados} documentos restaurados em ${colecoesRestauradas.length} coleções${resumoErro}`,
        totalErros > 0 ? 'warning' : 'success',
        9000
      );
    }

    return {
      sucesso: totalErros === 0,
      totalDocs: totalProcessados,
      totalColecoes: colecoesRestauradas.length,
      upserted: totalUpserted,
      modified: totalModified,
      totalErros,
      colecoesComErro
    };
  } catch (err) {
    console.error('[BackupManager] Erro ao restaurar backup:', err);
    if (typeof window !== 'undefined' && typeof window.showErrorToast === 'function') {
      window.showErrorToast('Erro ao restaurar backup JSON no banco de dados!', err);
    }
    throw err;
  }
}

// Estado temporário do modal de confirmação de restauração
let _pendingRestoreAnalise = null;
let _pendingRestoreFileName = '';

function fecharModalRestaurarBackup() {
  const modal = typeof document !== 'undefined' ? document.getElementById('modal-restaurar-backup-json') : null;
  if (modal) modal.classList.add('hidden');
  _pendingRestoreAnalise = null;
  _pendingRestoreFileName = '';
}

function atualizarModoModalRestaurarBackup() {
  if (typeof document === 'undefined') return;
  const radioSubstituir = document.getElementById('radio-restore-substituir');
  const boxConfirm = document.getElementById('restore-substituir-confirm-box');
  const inputConfirm = document.getElementById('input-confirmacao-restaurar-backup');
  const isSubstituir = Boolean(radioSubstituir && radioSubstituir.checked);
  if (boxConfirm) {
    boxConfirm.classList.toggle('hidden', !isSubstituir);
  }
  if (isSubstituir && inputConfirm) {
    inputConfirm.focus();
  }
}

async function confirmarExecucaoRestaurarBackup(e) {
  if (e) e.preventDefault();
  if (!_pendingRestoreAnalise) return;

  const radioSubstituir = document.getElementById('radio-restore-substituir');
  const inputConfirm = document.getElementById('input-confirmacao-restaurar-backup');
  const btnExec = document.getElementById('btn-confirmar-restaurar-backup');
  const btnRestaurarCard = document.getElementById('btn-restaurar-backup-json');
  const statusProgress = document.getElementById('backup-import-status');
  const modalProgressBox = document.getElementById('restore-modal-progress');
  const modalProgressText = document.getElementById('restore-modal-progress-text');
  const modalProgressBar = document.getElementById('restore-modal-progress-bar');

  const modo = radioSubstituir && radioSubstituir.checked ? 'substituir' : 'mesclar';
  const confirmacao = String(inputConfirm?.value || '').trim().toUpperCase();

  if (modo === 'substituir' && confirmacao !== 'RESTAURAR') {
    window.showToast?.('Digite exatamente RESTAURAR para confirmar o modo de substituição integral.', 'warning', 4500);
    if (inputConfirm) inputConfirm.focus();
    return;
  }

  const analiseParaExecutar = _pendingRestoreAnalise;

  try {
    if (btnExec) {
      btnExec.disabled = true;
      btnExec.innerHTML = `<i class="fa-solid fa-spinner animate-spin text-xs"></i><span>Restaurando...</span>`;
    }
    if (btnRestaurarCard) {
      btnRestaurarCard.disabled = true;
      btnRestaurarCard.innerHTML = `<i class="fa-solid fa-spinner animate-spin text-xs"></i><span>Restaurando...</span>`;
    }
    if (modalProgressBox) modalProgressBox.classList.remove('hidden');
    if (statusProgress) {
      statusProgress.classList.remove('hidden');
      statusProgress.textContent = 'Iniciando restauração lossless no servidor...';
    }

    await restaurarBackupCompleto(
      analiseParaExecutar,
      (prog) => {
        const texto = `Restaurando (${prog.percentual}%): ${prog.restaurados} de ${prog.total} documentos [${prog.colecaoAtual}]`;
        if (modalProgressText) modalProgressText.textContent = texto;
        if (modalProgressBar) modalProgressBar.style.width = `${prog.percentual}%`;
        if (statusProgress) statusProgress.textContent = texto;
      },
      { modo, confirmacao }
    );

    fecharModalRestaurarBackup();
  } catch (err) {
    console.error('[BackupManager] Erro global na restauração:', err);
  } finally {
    if (btnExec) {
      btnExec.disabled = false;
      btnExec.innerHTML = `<i class="fa-solid fa-rotate-left text-xs"></i><span>Iniciar Restauração</span>`;
    }
    if (btnRestaurarCard) {
      btnRestaurarCard.disabled = false;
      btnRestaurarCard.innerHTML = `<i class="fa-solid fa-fire-flame-curved text-xs text-rose-300"></i><span>🔥 Restaurar e Mesclar Banco de Dados (Upload JSON)</span>`;
    }
    if (modalProgressBox) modalProgressBox.classList.add('hidden');
    if (statusProgress) statusProgress.classList.add('hidden');
  }
}

// Binds globais no window para compatibilidade completa
if (typeof window !== 'undefined') {
  window.exportarBackupCompletoJSON = exportarBackupCompleto;
  window.exportarBackupCompleto = exportarBackupCompleto;
  window.exportarBackupCompletoCSV = exportarBackupCompletoCSV;
  window.exportarBaseAlunosCSV = exportarBaseAlunosCSV;
  window._exportarBaseAlunosCSVCompleto = exportarBaseAlunosCSV;
  window.fecharModalRestaurarBackup = fecharModalRestaurarBackup;
  window.atualizarModoModalRestaurarBackup = atualizarModoModalRestaurarBackup;
  window.confirmarExecucaoRestaurarBackup = confirmarExecucaoRestaurarBackup;

  window.importarBackupCompletoJSON = async function (event) {
    const inputEl = event?.target || document.getElementById('input-importar-backup-json');
    const file = inputEl?.files?.[0];
    if (!file) return;

    if (typeof window.obterRoleAtual === 'function') window.obterRoleAtual();
    if (window.realUserRole !== 'DIRETOR') {
      window.showToast?.('Acesso negado: apenas o perfil real de DIRETOR pode restaurar backups no banco.', 'error', 5000);
      if (inputEl) inputEl.value = '';
      return;
    }

    const statusProgress = document.getElementById('backup-import-status');
    try {
      if (statusProgress) {
        statusProgress.classList.remove('hidden');
        statusProgress.textContent = `Analisando arquivo "${file.name}"...`;
      }

      const content = await file.text();
      const analise = analisarBackupJSON(content);

      if (analise.totalColecoes === 0) {
        window.showToast?.('O arquivo JSON selecionado não contém coleções válidas de backup.', 'warning', 5000);
        return;
      }

      _pendingRestoreAnalise = analise;
      _pendingRestoreFileName = file.name;

      const modal = document.getElementById('modal-restaurar-backup-json');
      if (modal) {
        const elArquivo = document.getElementById('restore-preview-arquivo');
        const elDocs = document.getElementById('restore-preview-docs');
        const elCols = document.getElementById('restore-preview-cols');
        const elResumo = document.getElementById('restore-preview-resumo');
        const elAviso = document.getElementById('restore-preview-aviso');
        const radioMesclar = document.getElementById('radio-restore-mesclar');
        const radioSubstituir = document.getElementById('radio-restore-substituir');
        const inputConfirm = document.getElementById('input-confirmacao-restaurar-backup');
        const boxConfirm = document.getElementById('restore-substituir-confirm-box');
        const modalProgressBox = document.getElementById('restore-modal-progress');
        const modalProgressBar = document.getElementById('restore-modal-progress-bar');

        if (elArquivo) {
          const dataGeracao = analise.metadados?.exportadoEm
            ? new Date(analise.metadados.exportadoEm).toLocaleString('pt-BR')
            : 'Data não informada';
          const versao = analise.metadados?.versao ? `v${analise.metadados.versao}` : 'Legado';
          elArquivo.textContent = `${file.name} (${versao} • ${dataGeracao})`;
        }
        if (elDocs) elDocs.textContent = String(analise.totalDocs);
        if (elCols) elCols.textContent = String(analise.totalColecoes);
        if (elResumo) {
          elResumo.textContent = analise.resumoPorColecao
            .filter((r) => r.quantidade > 0)
            .map((r) => `${r.colecao}: ${r.quantidade}`)
            .join(' • ') || 'Apenas coleções vazias.';
        }
        if (elAviso) {
          const completo = analise.metadados?.restauravel100Porcento === true;
          elAviso.textContent = completo
            ? 'Backup integral lossless verificado (inclui IDs/tipos BSON originais, configurações da escola, horários, conselhos, atas e credenciais).'
            : 'Backup parcial ou formato legado detectado: a restauração preservará todas as coleções presentes no arquivo sem corromper o restante.';
        }
        if (radioMesclar) radioMesclar.checked = true;
        if (radioSubstituir) radioSubstituir.checked = false;
        if (inputConfirm) inputConfirm.value = '';
        if (boxConfirm) boxConfirm.classList.add('hidden');
        if (modalProgressBox) modalProgressBox.classList.add('hidden');
        if (modalProgressBar) modalProgressBar.style.width = '0%';

        modal.classList.remove('hidden');
      } else {
        // Fallback caso modal não esteja presente no DOM
        await restaurarBackupCompleto(analise, null, { modo: 'mesclar' });
      }
    } catch (e) {
      console.error('[BackupManager] Erro ao analisar arquivo de backup:', e);
      window.showErrorToast?.('Arquivo JSON inválido ou corrompido.', e);
    } finally {
      if (statusProgress) statusProgress.classList.add('hidden');
      if (inputEl) inputEl.value = '';
    }
  };

  window.restaurarBackupCompleto = restaurarBackupCompleto;
  window.analisarBackupJSON = analisarBackupJSON;
  window.obterOpcoesConfiguracaoBackupUI = obterOpcoesConfiguracaoBackupUI;
  window.capturarConfiguracaoCompletaSistema = capturarConfiguracaoCompletaSistema;
}

export default {
  exportarBackupCompleto,
  exportarBackupCompletoCSV,
  exportarBaseAlunosCSV,
  analisarBackupJSON,
  restaurarBackupCompleto,
  extrairTodosDadosSistema,
  obterDocumentosColecao,
  validarPermissaoDiretor,
  capturarConfiguracaoCompletaSistema,
  obterOpcoesConfiguracaoBackupUI,
  COLECOES_SISTEMA
};



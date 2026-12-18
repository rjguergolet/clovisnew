import React, { useMemo, useState } from 'react';
import { db, doc, setDoc, updateDoc } from '../../lib/database';
import { RotateCcw, Save, Search, X } from 'lucide-react';
import {
  RegrasTutoriaPEI,
  SEGMENTO_EF,
  SEGMENTO_EM,
  TutorSemUsuarioResolvido,
  UsuarioTutoriaConfig,
  UsuarioTutoriaResolvido
} from '../../modules/peiAnalyticsHelper';

interface ConfigurarTutoresModalProps {
  usuariosTutoria: UsuarioTutoriaResolvido[];
  tutoresSemUsuario: TutorSemUsuarioResolvido[];
  nomesTutoresEmAlunos: string[];
  totalAlunosEF: number;
  totalAlunosEM: number;
  isDiretor: boolean;
  onClose: () => void;
  onSaved: (novasRegras: RegrasTutoriaPEI) => Promise<void> | void;
}

const MOTIVOS_EXCECAO = ['Equipe Gestora', 'Carga Reduzida', 'Afastamento / Licença', 'Outro'];

function fmtCargoLabel(cargo: string): string {
  const c = String(cargo || '').toUpperCase();
  const map: Record<string, string> = {
    DIRETOR: 'Diretor',
    VICE_DIRETOR: 'Vice-Diretor',
    CGPG: 'CGPG',
    SENIOR_GOE: 'Sênior / GOE',
    PROFESSOR: 'Professor',
    PROFESSOR_PAAC: 'Professor / PAAC',
    PAAC: 'PAAC',
    PROF_AEE: 'Prof. AEE',
    PROF_RECOMPOSICAO: 'Prof. Recomposição',
    SECRETARIA: 'Secretaria',
    SUPERVISOR_ENSINO: 'Supervisor de Ensino'
  };
  return map[c] || cargo || 'Usuário';
}

function fmtMeta(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  return val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export default function ConfigurarTutoresModal({
  usuariosTutoria,
  tutoresSemUsuario,
  nomesTutoresEmAlunos,
  totalAlunosEF,
  totalAlunosEM,
  isDiretor,
  onClose,
  onSaved
}: ConfigurarTutoresModalProps) {
  const [aba, setAba] = useState<'usuarios' | 'sem_usuario'>('usuarios');
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'habilitados' | 'excecoes' | 'nao_habilitados'>('todos');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Estado editável indexado por usuarioId
  const [draftUsuarios, setDraftUsuarios] = useState<Record<string, UsuarioTutoriaConfig>>(() => {
    const init: Record<string, UsuarioTutoriaConfig> = {};
    usuariosTutoria.forEach((u) => {
      init[u.usuarioId] = { ...u.configEfetiva, segmentos: [...u.configEfetiva.segmentos] };
    });
    return init;
  });

  // Estado editável para tutores sem login em `usuarios` (indexado por norm)
  const [draftSemUsuario, setDraftSemUsuario] = useState<Record<string, UsuarioTutoriaConfig>>(() => {
    const init: Record<string, UsuarioTutoriaConfig> = {};
    tutoresSemUsuario.forEach((t) => {
      init[t.norm] = { ...t.configEfetiva, segmentos: [...t.configEfetiva.segmentos] };
    });
    return init;
  });

  const atualizarUsuario = (usuarioId: string, patch: Partial<UsuarioTutoriaConfig>) => {
    setDraftUsuarios((prev) => {
      const atual = prev[usuarioId] || {
        podeSerTutor: false,
        segmentos: [SEGMENTO_EF],
        ehExcecao: false,
        limiteExcecao: null,
        motivoExcecao: ''
      };
      const proximo: UsuarioTutoriaConfig = { ...atual, ...patch };
      // Se habilitou tutoria e ainda não tinha segmento marcado, define EF por padrão
      if (proximo.podeSerTutor && proximo.segmentos.length === 0) {
        const ref = usuariosTutoria.find((u) => u.usuarioId === usuarioId);
        if (ref && ref.qtdEM > 0 && ref.qtdEF === 0) proximo.segmentos = [SEGMENTO_EM];
        else if (ref && ref.qtdEM > 0 && ref.qtdEF > 0) proximo.segmentos = [SEGMENTO_EF, SEGMENTO_EM];
        else proximo.segmentos = [SEGMENTO_EF];
      }
      if (proximo.ehExcecao && !proximo.motivoExcecao) {
        proximo.motivoExcecao = 'Equipe Gestora';
      }
      return { ...prev, [usuarioId]: proximo };
    });
  };

  const atualizarSemUsuario = (norm: string, patch: Partial<UsuarioTutoriaConfig>) => {
    setDraftSemUsuario((prev) => {
      const atual = prev[norm] || {
        podeSerTutor: true,
        segmentos: [SEGMENTO_EF],
        ehExcecao: false,
        limiteExcecao: null,
        motivoExcecao: ''
      };
      const proximo: UsuarioTutoriaConfig = { ...atual, ...patch };
      if (proximo.podeSerTutor && proximo.segmentos.length === 0) {
        const ref = tutoresSemUsuario.find((t) => t.norm === norm);
        if (ref && ref.qtdEM > 0 && ref.qtdEF === 0) proximo.segmentos = [SEGMENTO_EM];
        else proximo.segmentos = [SEGMENTO_EF];
      }
      if (proximo.ehExcecao && !proximo.motivoExcecao) {
        proximo.motivoExcecao = 'Equipe Gestora';
      }
      return { ...prev, [norm]: proximo };
    });
  };

  const definirModoSegmento = (
    setter: (patch: Partial<UsuarioTutoriaConfig>) => void,
    modo: 'EF' | 'EM' | 'AMBOS'
  ) => {
    if (modo === 'EF') setter({ segmentos: [SEGMENTO_EF] });
    else if (modo === 'EM') setter({ segmentos: [SEGMENTO_EM] });
    else setter({ segmentos: [SEGMENTO_EF, SEGMENTO_EM] });
  };

  const obterModoSegmento = (segs: string[]): 'EF' | 'EM' | 'AMBOS' => {
    const temEF = segs.includes(SEGMENTO_EF);
    const temEM = segs.includes(SEGMENTO_EM);
    if (temEF && temEM) return 'AMBOS';
    if (temEM) return 'EM';
    return 'EF';
  };

  // Pré-visualização ao vivo das metas recalculadas por segmento
  const previewMetas = useMemo(() => {
    let profsEF = 0;
    let excEF = 0;
    let alunosExcEF = 0;
    let profsEM = 0;
    let excEM = 0;
    let alunosExcEM = 0;
    let totalHabilitados = 0;
    let totalExcecoes = 0;

    const processar = (cfg: UsuarioTutoriaConfig, qtdEF: number, qtdEM: number) => {
      if (!cfg.podeSerTutor) return;
      totalHabilitados += 1;
      if (cfg.ehExcecao) totalExcecoes += 1;

      const temEF = cfg.segmentos.includes(SEGMENTO_EF);
      const temEM = cfg.segmentos.includes(SEGMENTO_EM);

      if (cfg.ehExcecao) {
        if (temEF || qtdEF > 0) {
          excEF += 1;
          alunosExcEF += qtdEF;
        }
        if (temEM || qtdEM > 0) {
          excEM += 1;
          alunosExcEM += qtdEM;
        }
      } else {
        if (temEF) profsEF += 1;
        if (temEM) profsEM += 1;
      }
    };

    usuariosTutoria.forEach((u) => {
      const cfg = draftUsuarios[u.usuarioId] || u.configEfetiva;
      processar(cfg, u.qtdEF, u.qtdEM);
    });
    tutoresSemUsuario.forEach((t) => {
      const cfg = draftSemUsuario[t.norm] || t.configEfetiva;
      processar(cfg, t.qtdEF, t.qtdEM);
    });

    const metaEF = profsEF > 0 ? Math.max(0, totalAlunosEF - alunosExcEF) / profsEF : 0;
    const metaEM = profsEM > 0 ? Math.max(0, totalAlunosEM - alunosExcEM) / profsEM : 0;

    return {
      profsEF,
      excEF,
      alunosExcEF,
      metaEF,
      profsEM,
      excEM,
      alunosExcEM,
      metaEM,
      totalHabilitados,
      totalExcecoes
    };
  }, [usuariosTutoria, tutoresSemUsuario, draftUsuarios, draftSemUsuario, totalAlunosEF, totalAlunosEM]);

  const usuariosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return usuariosTutoria.filter((u) => {
      const cfg = draftUsuarios[u.usuarioId] || u.configEfetiva;
      if (filtroStatus === 'habilitados' && (!cfg.podeSerTutor || cfg.ehExcecao)) return false;
      if (filtroStatus === 'excecoes' && (!cfg.podeSerTutor || !cfg.ehExcecao)) return false;
      if (filtroStatus === 'nao_habilitados' && cfg.podeSerTutor) return false;
      if (q) {
        const alvo = `${u.nome} ${u.cargo} ${u.email} ${u.tutorNomeDetectado} ${cfg.nomeTutorVinculado || ''}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [usuariosTutoria, draftUsuarios, filtroStatus, busca]);

  const semUsuarioFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return tutoresSemUsuario.filter((t) => (!q ? true : t.nome.toLowerCase().includes(q)));
  }, [tutoresSemUsuario, busca]);

  const restaurarPadraoAutomatico = async () => {
    setSalvando(true);
    setErro(null);
    try {
      const agora = new Date().toISOString();
      const regrasLimpas: RegrasTutoriaPEI = {
        porUsuarioId: {},
        porTutorNorm: {},
        atualizadoEm: agora
      };
      await setDoc(doc(db, 'config_escola', 'regras_tutoria_pei'), regrasLimpas, { merge: false });

      if (isDiretor) {
        const personalizados = usuariosTutoria.filter((u) => u.ehPersonalizado);
        await Promise.all(
          personalizados.map((u) =>
            updateDoc(doc(db, 'usuarios', u.usuarioId), {
              tutoriaConfig: null,
              dataAtualizacao: agora
            }).catch(() => undefined)
          )
        );
      }

      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Regras de tutoria restauradas para a detecção automática.', 'info', 4000);
      }
      window.dispatchEvent(new CustomEvent('usuariosupdated'));
      await onSaved(regrasLimpas);
      onClose();
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível restaurar o padrão automático.');
    } finally {
      setSalvando(false);
    }
  };

  const salvarConfiguracoes = async () => {
    setSalvando(true);
    setErro(null);
    try {
      const agora = new Date().toISOString();
      const porUsuarioId: Record<string, UsuarioTutoriaConfig> = {};
      const porTutorNorm: Record<string, UsuarioTutoriaConfig & { nome?: string }> = {};

      usuariosTutoria.forEach((u) => {
        const cfg = draftUsuarios[u.usuarioId] || u.configEfetiva;
        porUsuarioId[u.usuarioId] = {
          podeSerTutor: Boolean(cfg.podeSerTutor),
          segmentos: cfg.podeSerTutor ? cfg.segmentos : [],
          ehExcecao: Boolean(cfg.podeSerTutor && cfg.ehExcecao),
          limiteExcecao:
            cfg.podeSerTutor && cfg.ehExcecao && cfg.limiteExcecao && Number(cfg.limiteExcecao) > 0
              ? Number(cfg.limiteExcecao)
              : null,
          motivoExcecao: cfg.podeSerTutor && cfg.ehExcecao ? (cfg.motivoExcecao || 'Caso Excepcional').trim() : '',
          nomeTutorVinculado: cfg.nomeTutorVinculado ? cfg.nomeTutorVinculado.trim() : undefined,
          atualizadoEm: agora
        };
      });

      tutoresSemUsuario.forEach((t) => {
        const cfg = draftSemUsuario[t.norm] || t.configEfetiva;
        porTutorNorm[t.norm] = {
          nome: t.nome,
          podeSerTutor: Boolean(cfg.podeSerTutor),
          segmentos: cfg.podeSerTutor ? cfg.segmentos : [],
          ehExcecao: Boolean(cfg.podeSerTutor && cfg.ehExcecao),
          limiteExcecao:
            cfg.podeSerTutor && cfg.ehExcecao && cfg.limiteExcecao && Number(cfg.limiteExcecao) > 0
              ? Number(cfg.limiteExcecao)
              : null,
          motivoExcecao: cfg.podeSerTutor && cfg.ehExcecao ? (cfg.motivoExcecao || 'Caso Excepcional').trim() : '',
          atualizadoEm: agora
        };
      });

      const payloadRegras: RegrasTutoriaPEI = {
        porUsuarioId,
        porTutorNorm,
        atualizadoEm: agora
      };

      // 1. Salva documento consolidado em config_escola/regras_tutoria_pei (acessível à Direção, Vice, CGPG, GOE)
      await setDoc(doc(db, 'config_escola', 'regras_tutoria_pei'), payloadRegras, { merge: false });

      // 2. Se for DIRETOR, grava tutoriaConfig diretamente nos documentos alterados da coleção `usuarios`
      if (isDiretor) {
        const alterados = usuariosTutoria.filter((u) => {
          const novo = porUsuarioId[u.usuarioId];
          const ant = u.configEfetiva;
          return (
            !u.ehPersonalizado ||
            novo.podeSerTutor !== ant.podeSerTutor ||
            novo.ehExcecao !== ant.ehExcecao ||
            (novo.limiteExcecao ?? null) !== (ant.limiteExcecao ?? null) ||
            (novo.motivoExcecao || '') !== (ant.motivoExcecao || '') ||
            (novo.nomeTutorVinculado || '') !== (ant.nomeTutorVinculado || '') ||
            novo.segmentos.join('|') !== ant.segmentos.join('|')
          );
        });

        // Persiste em lotes pequenos para não sobrecarregar
        for (let i = 0; i < alterados.length; i += 8) {
          const lote = alterados.slice(i, i + 8);
          await Promise.all(
            lote.map((u) =>
              updateDoc(doc(db, 'usuarios', u.usuarioId), {
                tutoriaConfig: porUsuarioId[u.usuarioId],
                dataAtualizacao: agora
              })
            )
          );
        }
      }

      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(
          isDiretor
            ? 'Regras de tutoria e exceções salvas e sincronizadas nos usuários!'
            : 'Regras de tutoria e exceções salvas para toda a escola!',
          'success',
          4000
        );
      }

      if (typeof (window as any).carregarListaUsuarios === 'function') {
        (window as any).carregarListaUsuarios();
      }
      window.dispatchEvent(new CustomEvent('usuariosupdated'));
      await onSaved(payloadRegras);
      onClose();
    } catch (err: any) {
      console.error('[ConfigurarTutoresModal] Erro ao salvar:', err);
      setErro(err?.message || 'Erro ao salvar configurações de tutoria no banco de dados.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-tutores-pei"
    >
      <div className="bg-white w-full max-w-5xl max-h-[90vh] rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h3 id="titulo-modal-tutores-pei" className="text-base font-bold text-slate-900">
              Configurar Tutores e Casos Excepcionais
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina por usuário quem pode fazer tutoria em cada segmento e marque exceções (como Equipe Gestora) com cota reduzida.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
            aria-label="Fechar configuração"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Faixa de pré-visualização em tempo real do recálculo das metas */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs tabular-nums">
          <div>
            <div className="text-slate-500 font-medium">Ensino Fundamental (prévia)</div>
            <div className="mt-0.5 text-slate-800">
              <strong className="font-mono text-sm text-slate-900">{fmtMeta(previewMetas.metaEF)}</strong>{' '}
              alunos/prof · {previewMetas.profsEF} profs
              {previewMetas.excEF > 0 && ` · ${previewMetas.excEF} exceções (${previewMetas.alunosExcEF} alunos)`}
            </div>
          </div>
          <div>
            <div className="text-slate-500 font-medium">Ensino Médio (prévia)</div>
            <div className="mt-0.5 text-slate-800">
              <strong className="font-mono text-sm text-slate-900">{fmtMeta(previewMetas.metaEM)}</strong>{' '}
              alunos/prof · {previewMetas.profsEM} profs
              {previewMetas.excEM > 0 && ` · ${previewMetas.excEM} exceções (${previewMetas.alunosExcEM} alunos)`}
            </div>
          </div>
          <div>
            <div className="text-slate-500 font-medium">Resumo da equipe</div>
            <div className="mt-0.5 text-slate-800">
              <strong className="font-mono text-sm text-slate-900">{previewMetas.totalHabilitados}</strong>{' '}
              habilitados · {previewMetas.totalExcecoes} casos excepcionais
            </div>
          </div>
        </div>

        {/* Barra de abas, filtros e busca */}
        <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setAba('usuarios')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  aba === 'usuarios' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Usuários cadastrados ({usuariosTutoria.length})
              </button>
              {tutoresSemUsuario.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAba('sem_usuario')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    aba === 'sem_usuario' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tutores sem usuário ({tutoresSemUsuario.length})
                </button>
              )}
            </div>

            {aba === 'usuarios' && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['todos', 'Todos'],
                    ['habilitados', 'Professores tutores'],
                    ['excecoes', 'Exceções'],
                    ['nao_habilitados', 'Não fazem tutoria']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFiltroStatus(key)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filtroStatus === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar usuário ou cargo..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none focus:bg-white focus:border-slate-400 w-56"
            />
          </div>
        </div>

        {/* Corpo com tabela de configuração */}
        <div className="flex-1 overflow-y-auto">
          {aba === 'usuarios' ? (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-white z-10 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="py-2.5 px-6">Usuário / Vínculo</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Pode ser tutor</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Segmento</th>
                  <th className="py-2.5 px-6 whitespace-nowrap">Caso Excepcional (ex.: Gestão)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {usuariosFiltrados.map((u) => {
                  const cfg = draftUsuarios[u.usuarioId] || u.configEfetiva;
                  const modoSeg = obterModoSegmento(cfg.segmentos);

                  return (
                    <tr key={u.usuarioId} className="hover:bg-slate-50/70 transition-colors align-middle">
                      <td className="py-3 px-6">
                        <div className="font-semibold text-slate-900">{u.nome}</div>
                        <div className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>{fmtCargoLabel(u.cargo)}</span>
                          {u.qtdTotal > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-slate-700 font-medium">
                                {u.qtdTotal} tutorados ({u.qtdEF > 0 ? `EF ${u.qtdEF}` : ''}
                                {u.qtdEF > 0 && u.qtdEM > 0 ? ', ' : ''}
                                {u.qtdEM > 0 ? `EM ${u.qtdEM}` : ''})
                              </span>
                            </>
                          )}
                        </div>
                        {cfg.podeSerTutor && (
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Nome nos alunos:</span>
                            <select
                              value={cfg.nomeTutorVinculado ?? u.tutorNomeDetectado ?? ''}
                              onChange={(e) =>
                                atualizarUsuario(u.usuarioId, {
                                  nomeTutorVinculado: e.target.value || undefined
                                })
                              }
                              className="text-[11px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 outline-none focus:border-slate-400 max-w-[180px]"
                            >
                              <option value="">Automático ({u.tutorNomeDetectado || u.nome.split(' ')[0]})</option>
                              {nomesTutoresEmAlunos.map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            atualizarUsuario(u.usuarioId, {
                              podeSerTutor: !cfg.podeSerTutor
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                            cfg.podeSerTutor
                              ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {cfg.podeSerTutor ? 'Sim' : 'Não'}
                        </button>
                      </td>

                      <td className="py-3 px-3">
                        {cfg.podeSerTutor ? (
                          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                            {(['EF', 'EM', 'AMBOS'] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  definirModoSegmento((patch) => atualizarUsuario(u.usuarioId, patch), m)
                                }
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                  modoSeg === m
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {m === 'AMBOS' ? 'EF + EM' : m}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-6">
                        {cfg.podeSerTutor ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(cfg.ehExcecao)}
                                onChange={(e) =>
                                  atualizarUsuario(u.usuarioId, {
                                    ehExcecao: e.target.checked,
                                    limiteExcecao: e.target.checked ? cfg.limiteExcecao ?? 8 : null,
                                    motivoExcecao: e.target.checked ? cfg.motivoExcecao || 'Equipe Gestora' : ''
                                  })
                                }
                                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
                              />
                              <span className={cfg.ehExcecao ? 'font-semibold text-amber-800' : 'text-slate-600'}>
                                Exceção
                              </span>
                            </label>

                            {cfg.ehExcecao && (
                              <>
                                <select
                                  value={
                                    MOTIVOS_EXCECAO.includes(cfg.motivoExcecao || '')
                                      ? cfg.motivoExcecao
                                      : 'Outro'
                                  }
                                  onChange={(e) =>
                                    atualizarUsuario(u.usuarioId, { motivoExcecao: e.target.value })
                                  }
                                  className="text-xs bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-slate-700 outline-none focus:border-slate-400"
                                >
                                  {MOTIVOS_EXCECAO.map((m) => (
                                    <option key={m} value={m}>
                                      {m}
                                    </option>
                                  ))}
                                </select>
                                <div className="inline-flex items-center gap-1">
                                  <span className="text-slate-500">Limite:</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={60}
                                    value={cfg.limiteExcecao ?? ''}
                                    onChange={(e) => {
                                      const val = e.target.value === '' ? null : Number(e.target.value);
                                      atualizarUsuario(u.usuarioId, {
                                        limiteExcecao: val && val > 0 ? val : null
                                      });
                                    }}
                                    placeholder="Livre"
                                    className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900 outline-none focus:bg-white focus:border-slate-400"
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Fora do cálculo da meta</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {usuariosFiltrados.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Nenhum usuário encontrado para esse filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <div>
              <div className="px-6 py-3 bg-amber-50/70 border-b border-amber-100 text-xs text-amber-900">
                Estes nomes aparecem na coluna <strong>Tutor</strong> dos estudantes, mas ainda não possuem login vinculado em <strong>Usuários</strong>. Você pode ajustar a regra deles aqui ou vinculá-los a um usuário existente na primeira aba.
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-white z-10 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="py-2.5 px-6">Nome do Tutor nos Alunos</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Pode ser tutor</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Segmento</th>
                    <th className="py-2.5 px-6 whitespace-nowrap">Caso Excepcional (ex.: Gestão)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {semUsuarioFiltrados.map((t) => {
                    const cfg = draftSemUsuario[t.norm] || t.configEfetiva;
                    const modoSeg = obterModoSegmento(cfg.segmentos);

                    return (
                      <tr key={t.norm} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-6">
                          <div className="font-semibold text-slate-900">{t.nome}</div>
                          <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                            {t.qtdTotal} tutorados ({t.qtdEF > 0 ? `EF ${t.qtdEF}` : ''}
                            {t.qtdEF > 0 && t.qtdEM > 0 ? ', ' : ''}
                            {t.qtdEM > 0 ? `EM ${t.qtdEM}` : ''})
                          </div>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => atualizarSemUsuario(t.norm, { podeSerTutor: !cfg.podeSerTutor })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                              cfg.podeSerTutor
                                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {cfg.podeSerTutor ? 'Sim' : 'Não'}
                          </button>
                        </td>

                        <td className="py-3 px-3">
                          {cfg.podeSerTutor ? (
                            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                              {(['EF', 'EM', 'AMBOS'] as const).map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() =>
                                    definirModoSegmento((patch) => atualizarSemUsuario(t.norm, patch), m)
                                  }
                                  className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                    modoSeg === m
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {m === 'AMBOS' ? 'EF + EM' : m}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="py-3 px-6">
                          {cfg.podeSerTutor ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cfg.ehExcecao)}
                                  onChange={(e) =>
                                    atualizarSemUsuario(t.norm, {
                                      ehExcecao: e.target.checked,
                                      limiteExcecao: e.target.checked ? cfg.limiteExcecao ?? 8 : null,
                                      motivoExcecao: e.target.checked ? cfg.motivoExcecao || 'Equipe Gestora' : ''
                                    })
                                  }
                                  className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
                                />
                                <span className={cfg.ehExcecao ? 'font-semibold text-amber-800' : 'text-slate-600'}>
                                  Exceção
                                </span>
                              </label>

                              {cfg.ehExcecao && (
                                <>
                                  <select
                                    value={
                                      MOTIVOS_EXCECAO.includes(cfg.motivoExcecao || '')
                                        ? cfg.motivoExcecao
                                        : 'Outro'
                                    }
                                    onChange={(e) =>
                                      atualizarSemUsuario(t.norm, { motivoExcecao: e.target.value })
                                    }
                                    className="text-xs bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-slate-700 outline-none focus:border-slate-400"
                                  >
                                    {MOTIVOS_EXCECAO.map((m) => (
                                      <option key={m} value={m}>
                                        {m}
                                      </option>
                                    ))}
                                  </select>
                                  <div className="inline-flex items-center gap-1">
                                    <span className="text-slate-500">Limite:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={60}
                                      value={cfg.limiteExcecao ?? ''}
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? null : Number(e.target.value);
                                        atualizarSemUsuario(t.norm, {
                                          limiteExcecao: val && val > 0 ? val : null
                                        });
                                      }}
                                      placeholder="Livre"
                                      className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900 outline-none focus:bg-white focus:border-slate-400"
                                    />
                                  </div>
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">Fora do cálculo da meta</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Erro se houver */}
        {erro && (
          <div className="px-6 py-2.5 bg-rose-50 border-t border-rose-200 text-xs text-rose-700 font-medium">
            {erro}
          </div>
        )}

        {/* Rodapé com ações */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={salvando}
            onClick={restaurarPadraoAutomatico}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar padrão automático
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={salvando}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvando}
              onClick={salvarConfiguracoes}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {salvando ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useMemo, useEffect } from 'react';
import { getAuthHeaders } from '../../lib/auth';
import {
  AlunoEnriquecido,
  normalizarTelefoneWhatsApp,
  formatarDataBr
} from './types';

interface CentralBuscaAtivaModalProps {
  aberto: boolean;
  onFechar: () => void;
  alunos: AlunoEnriquecido[];
  anoVigente: number;
  turmasLista: string[];
  isReadOnly: boolean;
  onAbrirDossieBuscaAtiva: (aluno: AlunoEnriquecido) => void;
  onRegistrarContatoRapido: (
    aluno: AlunoEnriquecido,
    meio: string,
    status: string,
    resumo: string
  ) => Promise<void>;
}

type AbaPrioridade = 'TODOS' | 'SEM_CONTATO' | 'FALTAS_CONSECUTIVAS' | 'FREQ_BAIXA' | 'ATRASOS';

export default function CentralBuscaAtivaModal({
  aberto,
  onFechar,
  alunos,
  anoVigente,
  turmasLista,
  isReadOnly,
  onAbrirDossieBuscaAtiva,
  onRegistrarContatoRapido
}: CentralBuscaAtivaModalProps) {
  const [aba, setAba] = useState<AbaPrioridade>('TODOS');
  const [busca, setBusca] = useState('');
  const [segmento, setSegmento] = useState('');
  const [turma, setTurma] = useState('');

  // Registro rápido inline
  const [raContatoAberto, setRaContatoAberto] = useState<string | null>(null);
  const [meio, setMeio] = useState('WhatsApp');
  const [status, setStatus] = useState('Em Acompanhamento');
  const [resumo, setResumo] = useState('');
  const [salvando, setSalvando] = useState(false);

  // Histórico Busca Ativa 2026 (opcional)
  const [verHistoricoAnterior, setVerHistoricoAnterior] = useState(false);
  const [histBaAnterior, setHistBaAnterior] = useState<any[]>([]);
  const [carregandoHist, setCarregandoHist] = useState(false);

  useEffect(() => {
    if (!aberto || !verHistoricoAnterior || histBaAnterior.length > 0) return;
    let ativo = true;
    setCarregandoHist(true);
    fetch('/api/db/busca_ativa?_includeHistorico=1', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => {
        if (!ativo) return;
        const lista = Array.isArray(arr) ? arr : [];
        lista.sort(
          (a, b) =>
            new Date(b.data || b.criadoEm || 0).getTime() -
            new Date(a.data || a.criadoEm || 0).getTime()
        );
        setHistBaAnterior(lista);
      })
      .catch(() => {})
      .finally(() => {
        if (ativo) setCarregandoHist(false);
      });
    return () => {
      ativo = false;
    };
  }, [aberto, verHistoricoAnterior, histBaAnterior.length]);

  const ativosEmAlerta = useMemo(() => {
    return alunos.filter((a) => a._ativo && a._emAlerta);
  }, [alunos]);

  const metricas = useMemo(() => {
    let semContatoSla = 0;
    let faltasConsec = 0;
    let freqBaixa = 0;
    let atrasos = 0;
    for (const a of ativosEmAlerta) {
      if (a._slaVencido || !a._ultimoContato) semContatoSla++;
      if (a._faltasConsec >= 3) faltasConsec++;
      if (a._freq !== null && a._freq < 75) freqBaixa++;
      if (a._atrasos >= 3) atrasos++;
    }
    return {
      total: ativosEmAlerta.length,
      semContatoSla,
      faltasConsec,
      freqBaixa,
      atrasos
    };
  }, [ativosEmAlerta]);

  const filaFiltrada = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const list = ativosEmAlerta.filter((a) => {
      if (segmento && a._segmento !== segmento) return false;
      if (turma && String(a.turma || '').trim() !== turma) return false;

      if (aba === 'SEM_CONTATO' && !a._slaVencido && a._ultimoContato) return false;
      if (aba === 'FALTAS_CONSECUTIVAS' && a._faltasConsec < 3) return false;
      if (aba === 'FREQ_BAIXA' && (a._freq === null || a._freq >= 75)) return false;
      if (aba === 'ATRASOS' && a._atrasos < 3) return false;

      if (q) {
        const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''} ${a._tutorAtual || ''} ${a.responsavel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pesoPrio = { CRITICO: 0, ALTO: 1, ATENCAO: 2, NORMAL: 3 };
    list.sort((a, b) => {
      const pDiff = pesoPrio[a._prioridade] - pesoPrio[b._prioridade];
      if (pDiff !== 0) return pDiff;
      const slaA = a._ultimoContato ? a._ultimoContato.diasAtras : 9999;
      const slaB = b._ultimoContato ? b._ultimoContato.diasAtras : 9999;
      if (slaB !== slaA) return slaB - slaA;
      const fa = a._freq === null ? 999 : a._freq;
      const fb = b._freq === null ? 999 : b._freq;
      return fa - fb;
    });
    return list;
  }, [ativosEmAlerta, aba, segmento, turma, busca]);

  const historicoFiltrado = useMemo(() => {
    if (!verHistoricoAnterior) return [];
    const q = busca.trim().toLowerCase();
    return histBaAnterior
      .filter((b) => {
        if (turma && String(b.turma || '').trim() !== turma) return false;
        if (q) {
          const hay = `${b.alunoNome || b.nomeAluno || ''} ${b.ra || ''} ${b.turma || ''} ${b.resumo || b.observacao || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 120);
  }, [verHistoricoAnterior, histBaAnterior, turma, busca]);

  if (!aberto) return null;

  const enviarContato = async (e: React.FormEvent, aluno: AlunoEnriquecido) => {
    e.preventDefault();
    if (!resumo.trim()) return;
    setSalvando(true);
    try {
      await onRegistrarContatoRapido(aluno, meio, status, resumo.trim());
      setResumo('');
      setRaContatoAberto(null);
    } finally {
      setSalvando(false);
    }
  };

  const exportarFilaCSV = () => {
    const header = [
      'Prioridade',
      'RA',
      'Estudante',
      'Turma',
      'Tutor',
      'Responsavel',
      'Telefone',
      'Frequencia',
      'FaltasConsecutivas',
      'Atrasos',
      'UltimoContato',
      'StatusBuscaAtiva',
      'Motivos'
    ];
    const rows = filaFiltrada.map((a) => [
      a._prioridade,
      a.ra,
      `"${String(a.nome || '').replace(/"/g, '""')}"`,
      a.turma || '',
      `"${String(a._tutorAtual || '').replace(/"/g, '""')}"`,
      `"${String(a.responsavel || '').replace(/"/g, '""')}"`,
      a.telefone || '',
      a._freq === null ? 'Sem informacao' : `${a._freq}%`,
      a._faltasConsec,
      a._atrasos,
      a._ultimoContato ? `${a._ultimoContato.dataLabel} (${a._ultimoContato.diasAtras}d)` : 'Sem contato',
      a.buscaAtivaStatus || a.busca_ativa_status || 'Pendente',
      `"${a._motivosAlerta.join('; ')}"`
    ]);
    const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fila_busca_ativa_${anoVigente}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300 flex items-center justify-center">
                <i className="fa-solid fa-tower-broadcast text-sm" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-black tracking-tight">
                  Central Operacional de Busca Ativa · {anoVigente}
                </h3>
                <p className="text-[11px] text-slate-300">
                  Fila priorizada por SLA sem contato, faltas consecutivas, frequência crítica e reincidência de atrasos
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              type="button"
              onClick={exportarFilaCSV}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-file-csv" />
              <span>Exportar Fila</span>
            </button>
            <button
              type="button"
              onClick={onFechar}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
            >
              <i className="fa-solid fa-xmark" />
            </button>
          </div>
        </div>

        {/* KPIs + Abas */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {[
              { id: 'TODOS', label: 'Todos em Alerta', count: metricas.total, ring: 'border-slate-300 text-slate-900', dot: 'bg-slate-700' },
              { id: 'SEM_CONTATO', label: 'Sem Contato / SLA >7d', count: metricas.semContatoSla, ring: 'border-rose-300 text-rose-800', dot: 'bg-rose-600' },
              { id: 'FALTAS_CONSECUTIVAS', label: 'Faltas Consecutivas (3+)', count: metricas.faltasConsec, ring: 'border-orange-300 text-orange-800', dot: 'bg-orange-500' },
              { id: 'FREQ_BAIXA', label: 'Frequência < 75%', count: metricas.freqBaixa, ring: 'border-red-300 text-red-800', dot: 'bg-red-600' },
              { id: 'ATRASOS', label: 'Maiores Atrasos (3+)', count: metricas.atrasos, ring: 'border-amber-300 text-amber-800', dot: 'bg-amber-500' }
            ].map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setVerHistoricoAnterior(false);
                  setAba(card.id as AbaPrioridade);
                }}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  !verHistoricoAnterior && aba === card.id
                    ? `bg-white shadow-xs ring-2 ring-blue-600/20 ${card.ring}`
                    : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                  <span className={`w-2 h-2 rounded-full ${card.dot}`} />
                  <span className="truncate">{card.label}</span>
                </div>
                <div className="text-xl font-black mt-1 font-mono">{card.count}</div>
              </button>
            ))}
          </div>

          <div className="flex flex-col md:flex-row gap-2 items-stretch md:items-center justify-between">
            <div className="flex flex-1 gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar fila por estudante, RA, tutor ou responsável..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                value={segmento}
                onChange={(e) => setSegmento(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
              >
                <option value="">Todos Segmentos</option>
                <option value="ENSINO FUNDAMENTAL">Ens. Fundamental</option>
                <option value="ENSINO MÉDIO">Ensino Médio</option>
              </select>

              <select
                value={turma}
                onChange={(e) => setTurma(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 uppercase"
              >
                <option value="">Todas as Turmas</option>
                {turmasLista.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={verHistoricoAnterior}
                onChange={(e) => setVerHistoricoAnterior(e.target.checked)}
                className="rounded text-blue-700"
              />
              <span>Ver contatos de anos anteriores</span>
            </label>
          </div>
        </div>

        {/* Lista da Fila ou Histórico Anterior */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5 bg-slate-50/40">
          {verHistoricoAnterior ? (
            carregandoHist ? (
              <div className="py-12 text-center text-xs font-bold text-slate-500">
                <i className="fa-solid fa-spinner animate-spin text-blue-700 text-lg mb-2 block" />
                Carregando histórico de contatos Busca Ativa de anos anteriores...
              </div>
            ) : historicoFiltrado.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 font-semibold">
                Nenhum registro encontrado no histórico de Busca Ativa.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-600 mb-2">
                  Exibindo {historicoFiltrado.length} registros do arquivo histórico de Busca Ativa:
                </div>
                {historicoFiltrado.map((b, idx) => (
                  <div
                    key={b.id || idx}
                    className="p-3.5 bg-white rounded-xl border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-900">
                          {b.alunoNome || b.nomeAluno || `RA ${b.ra || '—'}`}
                        </span>
                        {b.turma && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                            {b.turma}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold text-[10px]">
                          {b.meio || 'Contato'} · {b.status || 'Registrado'}
                        </span>
                      </div>
                      <p className="text-slate-700">{b.resumo || b.observacao || 'Sem resumo'}</p>
                      <div className="text-[11px] text-slate-500">
                        Registrado por {b.responsavelRegistro || b.autor || 'Equipe'} em {formatarDataBr(b.data || b.criadoEm)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filaFiltrada.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <i className="fa-solid fa-circle-check text-2xl" />
              </div>
              <p className="text-sm font-black text-slate-800">
                Nenhum estudante na fila de prioridade para este filtro em {anoVigente}!
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Estudantes entram automaticamente nesta central ao registrar frequência abaixo de 75%, 3+ faltas consecutivas, 3+ atrasos ou marcação manual de Busca Ativa.
              </p>
            </div>
          ) : (
            filaFiltrada.map((al) => {
              const waNum = normalizarTelefoneWhatsApp(al.telefone || al.telefone2);
              const abertoInline = raContatoAberto === al.ra;
              const prioStyle =
                al._prioridade === 'CRITICO'
                  ? 'bg-rose-600 text-white'
                  : al._prioridade === 'ALTO'
                  ? 'bg-orange-500 text-white'
                  : 'bg-amber-500 text-white';

              return (
                <div
                  key={al.id || al.ra}
                  className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
                >
                  <div className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${prioStyle}`}>
                          {al._prioridade}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onFechar();
                            onAbrirDossieBuscaAtiva(al);
                          }}
                          className="text-xs sm:text-sm font-black text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                        >
                          {al.nome}
                        </button>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-extrabold text-[10px]">
                          {al.turma || 'Sem turma'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">RA {al.ra}</span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-[11px]">
                        {al._motivosAlerta.map((m, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 font-bold"
                          >
                            {m}
                          </span>
                        ))}

                        {al._ultimoContato ? (
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold border ${
                              al._slaVencido
                                ? 'bg-amber-50 text-amber-900 border-amber-300'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            <i className="fa-solid fa-clock mr-1" />
                            Último contato: {al._ultimoContato.dataLabel} ({al._ultimoContato.diasAtras}d atrás ·{' '}
                            {al._ultimoContato.status})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-900 border border-rose-300 font-black">
                            <i className="fa-solid fa-triangle-exclamation mr-1" />
                            Sem contato registrado em {anoVigente}
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-600 flex items-center gap-3 flex-wrap">
                        <span>
                          <strong>Tutor:</strong> {al._tutorAtual || 'Não atribuído'}
                        </span>
                        <span>
                          <strong>Responsável:</strong> {al.responsavel || 'Não informado'}
                        </span>
                        <span>
                          <strong>Tel:</strong> {al.telefone || al.telefone2 || 'Sem telefone'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      {waNum && (
                        <a
                          href={`https://wa.me/${waNum}?text=${encodeURIComponent(
                            `Olá! Aqui é da EE Clóvis de Lucca. Gostaríamos de conversar sobre a frequência escolar de ${al.nome} (${al.turma || ''}).`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <i className="fa-brands fa-whatsapp" />
                          <span>WhatsApp</span>
                        </a>
                      )}

                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            if (abertoInline) {
                              setRaContatoAberto(null);
                            } else {
                              setRaContatoAberto(al.ra);
                              setMeio('WhatsApp');
                              setStatus('Em Acompanhamento');
                              setResumo('');
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="fa-solid fa-phone-volume" />
                          <span>{abertoInline ? 'Fechar Form' : 'Registrar Contato'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onFechar();
                          onAbrirDossieBuscaAtiva(al);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Dossiê
                      </button>
                    </div>
                  </div>

                  {/* Formulário inline ultrarrápido de contato */}
                  {abertoInline && !isReadOnly && (
                    <form
                      onSubmit={(e) => enviarContato(e, al)}
                      className="px-4 py-3 bg-rose-50/70 border-t border-rose-200 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
                    >
                      <select
                        value={meio}
                        onChange={(e) => setMeio(e.target.value)}
                        className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                      >
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="Ligação Telefônica">Ligação Telefônica</option>
                        <option value="Reunião Presencial">Reunião Presencial</option>
                        <option value="Visita Domiciliar">Visita Domiciliar</option>
                        <option value="Conselho Tutelar / Rede">Conselho Tutelar / Rede</option>
                      </select>

                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                        className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                      >
                        <option value="Em Acompanhamento">Em Acompanhamento</option>
                        <option value="Sem Retorno">Sem Retorno</option>
                        <option value="Encaminhado ao Conselho Tutelar">Encaminhado Conselho Tutelar</option>
                        <option value="Resolvido">Resolvido / Retornou às aulas</option>
                      </select>

                      <input
                        type="text"
                        required
                        value={resumo}
                        onChange={(e) => setResumo(e.target.value)}
                        placeholder="Resumo do contato com a família..."
                        className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                      />

                      <button
                        type="submit"
                        disabled={salvando}
                        className="px-4 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {salvando ? 'Salvando...' : 'Salvar Contato'}
                      </button>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import { db, collection, doc, writeBatch } from '../lib/database';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import { obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { showToast } from '../modules/modernRuntimeBridge';
import { isAlunoAtivo } from '../utils';

interface AtrasosMassaModalProps {
  aberto: boolean;
  onFechar: () => void;
  alunos: any[];
  onAtrasosSalvos?: (novosRegistros: any[]) => void;
}

interface LinhaAtraso {
  hora: string;
  obs: string;
}

export default function AtrasosMassaModal({
  aberto,
  onFechar,
  alunos,
  onAtrasosSalvos
}: AtrasosMassaModalProps) {
  const anoVigente = obterAnoLetivoVigente();
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  const [dataAtraso, setDataAtraso] = useState(() => new Date().toISOString().slice(0, 10));
  const [turmaSelecionada, setTurmaSelecionada] = useState('');
  const [buscaNome, setBuscaNome] = useState('');
  const [linhas, setLinhas] = useState<Record<string, LinhaAtraso>>({});
  const [salvando, setSalvando] = useState(false);

  const alunosAtivos = useMemo(() => {
    return (alunos || []).filter((a) => a && isAlunoAtivo(a));
  }, [alunos]);

  const turmasDisponiveis = useMemo(() => {
    const s = new Set<string>();
    alunosAtivos.forEach((a) => {
      if (a.turma) s.add(String(a.turma).trim());
    });
    return Array.from(s).sort();
  }, [alunosAtivos]);

  const alunosVisiveis = useMemo(() => {
    const q = buscaNome.trim().toLowerCase();
    if (!turmaSelecionada && q.length < 2) return [];
    return alunosAtivos
      .filter((a) => {
        if (turmaSelecionada && String(a.turma || '').trim().toUpperCase() !== turmaSelecionada.toUpperCase()) {
          return false;
        }
        if (q) {
          const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || '')))
      .slice(0, turmaSelecionada ? 200 : 40);
  }, [alunosAtivos, turmaSelecionada, buscaNome]);

  const preenchidosLista = useMemo(() => {
    const mapaAlunos = new Map(alunosAtivos.map((a) => [String(a.ra || a.id || '').trim(), a]));
    const result: { aluno: any; ra: string; hora: string; obs: string }[] = [];
    Object.entries(linhas).forEach(([ra, val]) => {
      const horaClean = (val?.hora || '').trim();
      if (!horaClean) return;
      const al = mapaAlunos.get(ra);
      if (al) {
        result.push({ aluno: al, ra, hora: horaClean, obs: (val?.obs || '').trim() });
      }
    });
    return result;
  }, [linhas, alunosAtivos]);

  if (!aberto) return null;

  const obterHoraAtual = () => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  };

  const setHoraAluno = (ra: string, hora: string) => {
    setLinhas((prev) => ({
      ...prev,
      [ra]: { hora, obs: prev[ra]?.obs || '' }
    }));
  };

  const setObsAluno = (ra: string, obs: string) => {
    setLinhas((prev) => ({
      ...prev,
      [ra]: { hora: prev[ra]?.hora || '', obs }
    }));
  };

  const preencherHoraAtualEmTodosVisiveis = () => {
    if (alunosVisiveis.length === 0) return;
    const h = obterHoraAtual();
    setLinhas((prev) => {
      const next = { ...prev };
      alunosVisiveis.forEach((al) => {
        const ra = String(al.ra || al.id || '').trim();
        if (!ra) return;
        next[ra] = { hora: h, obs: next[ra]?.obs || '' };
      });
      return next;
    });
    showToast(`Horário ${h} preenchido para os ${alunosVisiveis.length} estudantes listados!`, 'info', 2200);
  };

  const limparTodos = () => {
    setLinhas({});
  };

  const salvarAtrasosEmMassa = async () => {
    if (preenchidosLista.length === 0) {
      showToast('Preencha o horário de chegada para ao menos um estudante.', 'warning');
      return;
    }

    setSalvando(true);
    try {
      const autorTexto = usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar';
      const agoraIso = new Date().toISOString();
      const novosCriados: any[] = [];

      // Divide em lotes seguros de até 400 operações
      for (let i = 0; i < preenchidosLista.length; i += 400) {
        const chunk = preenchidosLista.slice(i, i + 400);
        const batch = writeBatch(db);

        for (const item of chunk) {
          const al = item.aluno;
          const descFinal = `Atraso registrado na recepção/secretaria. Horário de Chegada: ${item.hora}.${
            item.obs ? ` Obs: ${item.obs}` : ''
          }`;

          // Gera referência sem incluir id ou _id dentro do payload gravado no banco
          const novaRef = doc(collection(db, 'ocorrencias'), '');
          const payload = {
            ra: item.ra,
            alunoNome: String(al.nome || '').toUpperCase(),
            nomeAluno: String(al.nome || '').toUpperCase(),
            turma: String(al.turma || '').toUpperCase(),
            titulo: 'Atraso na Entrada',
            categoria: 'Atraso',
            tipo: 'Atraso',
            gravidade: 'Leve',
            encaminhamento: 'Monitoramento de Pontualidade / Tutoria PEI',
            descricao: descFinal,
            horario: item.hora,
            horaRealAtraso: item.hora,
            isAtraso: true,
            isDispensa: false,
            cienciaResponsavel: false,
            data: dataAtraso,
            criadoEm: agoraIso,
            anoLetivoRegistro: anoVigente,
            registradoPor: autorTexto,
            autorNome: autorTexto,
            autor: autorTexto
          };

          batch.set(novaRef, payload);
          novosCriados.push({ id: novaRef.id, ...payload });
        }

        await batch.commit();
      }

      if (typeof window !== 'undefined') {
        if (Array.isArray((window as any).ocorrenciasTopLevel)) {
          (window as any).ocorrenciasTopLevel = [...novosCriados, ...(window as any).ocorrenciasTopLevel];
        }
      }

      if (onAtrasosSalvos) {
        onAtrasosSalvos(novosCriados);
      }

      showToast(
        `${novosCriados.length} atraso(s) registrado(s) em massa com sucesso!`,
        'success',
        3000
      );
      setLinhas({});
      setBuscaNome('');
      onFechar();
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar atrasos em massa.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-amber-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-clock-rotate-left text-base" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-black">Lançar Atrasos em Massa (Modo Planilha)</h3>
              <p className="text-[11px] text-amber-200/90">
                Selecione a turma ou busque estudantes na portaria · Somente quem tiver horário preenchido será salvo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        {/* Controles */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Data do Atraso</label>
              <input
                type="date"
                value={dataAtraso}
                onChange={(e) => setDataAtraso(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Turma</label>
              <select
                value={turmaSelecionada}
                onChange={(e) => setTurmaSelecionada(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 uppercase"
              >
                <option value="">Todas / Buscar por nome</option>
                {turmasDisponiveis.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Busca Rápida (Portaria / Recepção)
              </label>
              <div className="relative">
                <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buscaNome}
                  onChange={(e) => setBuscaNome(e.target.value)}
                  placeholder="Digite o nome ou RA de qualquer estudante (mesmo de outras turmas)..."
                  className="w-full pl-8 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                />
                {buscaNome && (
                  <button
                    type="button"
                    onClick={() => setBuscaNome('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <i className="fa-solid fa-circle-xmark" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-black uppercase ${
                  preenchidosLista.length > 0
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {preenchidosLista.length} atraso(s) preenchido(s)
              </span>

              {alunosVisiveis.length > 0 && (
                <button
                  type="button"
                  onClick={preencherHoraAtualEmTodosVisiveis}
                  className="px-3 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fa-solid fa-clock" />
                  <span>Hora Atual em Todos ({alunosVisiveis.length})</span>
                </button>
              )}

              {preenchidosLista.length > 0 && (
                <button
                  type="button"
                  onClick={limparTodos}
                  className="px-3 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-slate-200 text-xs font-bold cursor-pointer"
                >
                  Limpar Horários
                </button>
              )}
            </div>

            {preenchidosLista.length > 0 && (
              <div className="text-[11px] text-slate-500 font-semibold">
                Você pode trocar de turma: os preenchidos ficam salvos até clicar em Salvar!
              </div>
            )}
          </div>
        </div>

        {/* Lista de Estudantes */}
        <div className="flex-1 overflow-y-auto p-4">
          {alunosVisiveis.length === 0 ? (
            <div className="text-center py-12 px-4 bg-slate-50 border border-dashed border-slate-300 rounded-2xl space-y-1.5">
              <i className="fa-solid fa-table text-3xl text-slate-300 block" />
              <p className="text-xs font-black text-slate-700 uppercase">
                Selecione uma turma ou digite o nome do estudante acima
              </p>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                Você pode abrir uma turma inteira no formato de planilha ou digitar os nomes dos estudantes que chegaram atrasados na portaria e salvar tudo de uma vez.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider border-b border-slate-200">
                    <th className="px-3 py-2.5 w-10 text-center">#</th>
                    <th className="px-3 py-2.5">Estudante</th>
                    <th className="px-3 py-2.5 w-52">Hora Real Chegada *</th>
                    <th className="px-3 py-2.5">Observação (Opcional)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {alunosVisiveis.map((al, idx) => {
                    const ra = String(al.ra || al.id || '').trim();
                    const row = linhas[ra] || { hora: '', obs: '' };
                    const marcado = Boolean(row.hora.trim());
                    return (
                      <tr
                        key={ra}
                        className={marcado ? 'bg-amber-50/80' : 'hover:bg-slate-50'}
                      >
                        <td className="px-3 py-2 text-center font-mono text-[11px] text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900">{String(al.nome || '').toUpperCase()}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {al.turma || '—'} · RA {ra}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              value={row.hora}
                              onChange={(e) => setHoraAluno(ra, e.target.value)}
                              className="flex-1 px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 outline-none focus:ring-2 focus:ring-amber-400"
                            />
                            <button
                              type="button"
                              onClick={() => setHoraAluno(ra, marcado ? '' : obterHoraAtual())}
                              title={marcado ? 'Limpar hora' : 'Preencher hora atual'}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-black cursor-pointer shrink-0 ${
                                marcado
                                  ? 'bg-rose-100 hover:bg-rose-200 text-rose-800'
                                  : 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                              }`}
                            >
                              {marcado ? 'Limpar' : 'Agora'}
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={row.obs}
                            onChange={(e) => setObsAluno(ra, e.target.value)}
                            placeholder="Ex: Chegou no 2º horário / Transporte..."
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 outline-none focus:ring-2 focus:ring-amber-400"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Resumo dos preenchidos quando há alunos de várias turmas */}
          {preenchidosLista.length > 0 && (
            <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[11px] font-black text-amber-950 uppercase mb-1.5">
                Prontos para salvar ({preenchidosLista.length}):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {preenchidosLista.map((item) => (
                  <span
                    key={item.ra}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-slate-800"
                  >
                    <span>
                      {String(item.aluno.nome || '').split(' ').slice(0, 2).join(' ')} ({item.aluno.turma || '—'}) ·{' '}
                      <strong className="font-mono text-amber-800">{item.hora}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setHoraAluno(item.ra, '')}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <i className="fa-solid fa-xmark" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 font-semibold">
            Data selecionada: <strong className="text-slate-800">{dataAtraso}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvando || preenchidosLista.length === 0}
              onClick={salvarAtrasosEmMassa}
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <i className={`fa-solid ${salvando ? 'fa-spinner animate-spin' : 'fa-floppy-disk'}`} />
              <span>
                {salvando
                  ? `Salvando ${preenchidosLista.length}...`
                  : `Salvar Atrasos em Massa (${preenchidosLista.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

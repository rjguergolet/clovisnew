import React, { useState, useMemo } from 'react';
import { db, collection, doc, writeBatch } from '../lib/database';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import { obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { showToast } from '../modules/modernRuntimeBridge';
import { isAlunoAtivo } from '../utils';

interface OcorrenciaColetivaModalProps {
  aberto: boolean;
  onFechar: () => void;
  alunos: any[];
  onRegistrosSalvos?: (novosRegistros: any[]) => void;
}

const TIPOS_COLETIVA = [
  'Ocorrência Disciplinar',
  'Conviva SP',
  'Encaminhamento',
  'Saída Antecipada / Dispensa',
  'Registro Pedagógico / Rotina'
];

export default function OcorrenciaColetivaModal({
  aberto,
  onFechar,
  alunos,
  onRegistrosSalvos
}: OcorrenciaColetivaModalProps) {
  const anoVigente = obterAnoLetivoVigente();
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  const [tipo, setTipo] = useState('Ocorrência Disciplinar');
  const [gravidade, setGravidade] = useState('Média');
  const [dataReg, setDataReg] = useState(() => new Date().toISOString().slice(0, 10));
  const [horaReg, setHoraReg] = useState(() => new Date().toTimeString().slice(0, 5));
  const [descricao, setDescricao] = useState('');
  const [encaminhamento, setEncaminhamento] = useState('');
  const [notificarGestao, setNotificarGestao] = useState(false);

  const [turmaFiltro, setTurmaFiltro] = useState('');
  const [busca, setBusca] = useState('');
  const [selecionados, setSelecionados] = useState<Set<string>>(() => new Set());
  const [obsIndividuais, setObsIndividuais] = useState<Record<string, string>>({});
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

  const alunosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return alunosAtivos
      .filter((a) => {
        if (turmaFiltro && String(a.turma || '').trim().toUpperCase() !== turmaFiltro.toUpperCase()) {
          return false;
        }
        if (q) {
          const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
      .slice(0, turmaFiltro || q ? 200 : 80);
  }, [alunosAtivos, turmaFiltro, busca]);

  const selecionadosLista = useMemo(() => {
    if (selecionados.size === 0) return [];
    const map = new Map(alunosAtivos.map((a) => [String(a.ra || a.id || '').trim(), a]));
    const arr: { ra: string; aluno: any }[] = [];
    selecionados.forEach((ra) => {
      const al = map.get(ra);
      if (al) arr.push({ ra, aluno: al });
    });
    return arr;
  }, [selecionados, alunosAtivos]);

  if (!aberto) return null;

  const toggleRa = (ra: string) => {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(ra)) next.delete(ra);
      else next.add(ra);
      return next;
    });
  };

  const marcarVisiveis = (marcar: boolean) => {
    setSelecionados((prev) => {
      const next = new Set(prev);
      alunosFiltrados.forEach((al) => {
        const ra = String(al.ra || al.id || '').trim();
        if (!ra) return;
        if (marcar) next.add(ra);
        else next.delete(ra);
      });
      return next;
    });
  };

  const salvarOcorrenciaColetiva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!descricao.trim()) {
      showToast('Preencha a descrição da ocorrência coletiva.', 'warning');
      return;
    }
    if (selecionadosLista.length === 0) {
      showToast('Selecione pelo menos um estudante envolvido.', 'warning');
      return;
    }

    setSalvando(true);
    try {
      const autorTexto = usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar';
      const agoraIso = new Date().toISOString();
      const isDispensa = tipo.toLowerCase().includes('saída') || tipo.toLowerCase().includes('dispensa');
      const novosCriados: any[] = [];

      for (let i = 0; i < selecionadosLista.length; i += 400) {
        const chunk = selecionadosLista.slice(i, i + 400);
        const batch = writeBatch(db);

        for (const { ra, aluno } of chunk) {
          const obsInd = (obsIndividuais[ra] || '').trim();
          const descFinal = obsInd
            ? `${descricao.trim()} | Obs. Individual: ${obsInd}`
            : descricao.trim();

          // REGRA CRÍTICA: Nunca incluir id ou _id dentro do payload enviado ao banco
          const novaRef = doc(collection(db, 'ocorrencias'), '');
          const payload = {
            ra,
            alunoNome: String(aluno.nome || '').toUpperCase(),
            nomeAluno: String(aluno.nome || '').toUpperCase(),
            turma: String(aluno.turma || 'SEM TURMA').toUpperCase(),
            titulo: tipo,
            tipo,
            categoria: tipo,
            subtipo: 'Coletiva / Múltiplos Alunos',
            gravidade,
            descricao: descFinal,
            encaminhamento: encaminhamento.trim(),
            isAtraso: false,
            isDispensa,
            notificarDirecao: notificarGestao,
            notificarGestao,
            ...(notificarGestao
              ? {
                  notificacaoAtendida: false,
                  destinatariosNotificacao: ['DIRETOR', 'VICE_DIRETOR'],
                  notificacaoSolicitadaPor: autorTexto,
                  notificacaoSolicitadaCargo: String(usuarioAtivo?.cargo || '').toUpperCase(),
                  notificacaoSolicitadaEm: agoraIso
                }
              : {}),
            cienciaResponsavel: false,
            dataCiencia: '',
            registradoConviva: tipo === 'Conviva SP',
            data: dataReg,
            horario: horaReg,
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

      if (typeof window !== 'undefined' && Array.isArray((window as any).ocorrenciasTopLevel)) {
        (window as any).ocorrenciasTopLevel = [...novosCriados, ...(window as any).ocorrenciasTopLevel];
      }

      if (onRegistrosSalvos) onRegistrosSalvos(novosCriados);

      showToast(
        notificarGestao
          ? `Ocorrência coletiva registrada para ${novosCriados.length} estudante(s) e Gestão (Diretor e Vice) notificada!`
          : `Ocorrência coletiva registrada para ${novosCriados.length} estudante(s)!`,
        'success',
        3000
      );
      setDescricao('');
      setEncaminhamento('');
      setNotificarGestao(false);
      setSelecionados(new Set());
      setObsIndividuais({});
      setBusca('');
      onFechar();
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar ocorrência coletiva.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-rose-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-users-rectangle text-base" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-black">Ocorrência Disciplinar / Coletiva em Massa</h3>
              <p className="text-[11px] text-rose-200/90">
                Selecione vários estudantes (da mesma turma ou de turmas diferentes) e registre uma ocorrência coletiva em 1 clique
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

        <form onSubmit={salvarOcorrenciaColetiva} className="flex-1 flex flex-col overflow-hidden">
          {/* Dados da ocorrência coletiva */}
          <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Tipo</label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                >
                  {TIPOS_COLETIVA.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Gravidade</label>
                <select
                  value={gravidade}
                  onChange={(e) => setGravidade(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                >
                  <option value="Leve">Leve / Informativo</option>
                  <option value="Média">Média</option>
                  <option value="Grave">Grave / Prioritária</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Data</label>
                <input
                  type="date"
                  value={dataReg}
                  onChange={(e) => setDataReg(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Horário</label>
                <input
                  type="time"
                  value={horaReg}
                  onChange={(e) => setHoraReg(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Relato / Descrição da Ocorrência Coletiva *
                </label>
                <textarea
                  rows={2}
                  required
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Descreva o fato ocorrido com o grupo..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Encaminhamento / Providência (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={encaminhamento}
                  onChange={(e) => setEncaminhamento(e.target.value)}
                  placeholder="Ex: Conversa com responsáveis, orientação pedagógica, mediação..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNotificarGestao((prev) => !prev)}
              className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                notificarGestao
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-white hover:bg-amber-50/70 border-slate-200 text-slate-700'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold">
                <i className={`fa-solid fa-bell ${notificarGestao ? 'text-rose-600' : 'text-amber-600'}`} />
                <span>
                  {notificarGestao
                    ? 'Gestão (Diretor e Vice-Diretor) será notificada sobre esta ocorrência'
                    : 'Notificar Gestão (Diretor e Vice-Diretor) se for algo importante'}
                </span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                  notificarGestao ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {notificarGestao ? 'Ativado' : 'Ativar'}
              </span>
            </button>

            {/* Filtros de Seleção de Estudantes */}
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-1">
              <select
                value={turmaFiltro}
                onChange={(e) => setTurmaFiltro(e.target.value)}
                className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold uppercase"
              >
                <option value="">Todas as Turmas</option>
                {turmasDisponiveis.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <div className="relative flex-1">
                <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar estudantes por nome, RA ou turma..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => marcarVisiveis(true)}
                  className="px-2.5 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-900 text-[11px] font-bold cursor-pointer"
                >
                  Marcar Visíveis
                </button>
                <button
                  type="button"
                  onClick={() => marcarVisiveis(false)}
                  className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  Desmarcar
                </button>
                <span
                  className={`px-3 py-1.5 rounded-full text-[11px] font-black uppercase ${
                    selecionados.size > 0 ? 'bg-rose-700 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {selecionados.size} selecionado(s)
                </span>
              </div>
            </div>
          </div>

          {/* Tabela de Estudantes */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {selecionadosLista.length > 0 && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black text-rose-900 uppercase mr-1">Envolvidos:</span>
                {selecionadosLista.map(({ ra, aluno }) => (
                  <span
                    key={ra}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-rose-200 text-[11px] font-bold text-slate-800"
                  >
                    {String(aluno.nome || '').split(' ').slice(0, 2).join(' ')} ({aluno.turma || '—'})
                    <button
                      type="button"
                      onClick={() => toggleRa(ra)}
                      className="text-slate-400 hover:text-rose-700 cursor-pointer"
                    >
                      <i className="fa-solid fa-xmark" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider border-b border-slate-200">
                    <th className="px-3 py-2.5 w-12 text-center">Sel.</th>
                    <th className="px-3 py-2.5">Estudante</th>
                    <th className="px-3 py-2.5 w-24 text-center">Turma</th>
                    <th className="px-3 py-2.5">Obs. Individual (Opcional)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {alunosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-500 font-semibold">
                        Nenhum estudante ativo encontrado com este filtro.
                      </td>
                    </tr>
                  ) : (
                    alunosFiltrados.map((al) => {
                      const ra = String(al.ra || al.id || '').trim();
                      const marcado = selecionados.has(ra);
                      return (
                        <tr
                          key={ra}
                          className={marcado ? 'bg-rose-50/70' : 'hover:bg-slate-50'}
                        >
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={marcado}
                              onChange={() => toggleRa(ra)}
                              className="w-4 h-4 rounded text-rose-600 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => toggleRa(ra)}
                              className="text-left cursor-pointer"
                            >
                              <div className="font-bold text-slate-900">{String(al.nome || '').toUpperCase()}</div>
                              <div className="text-[10px] font-mono text-slate-500">RA {ra}</div>
                            </button>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-900 border border-rose-200 font-bold text-[11px]">
                              {al.turma || '—'}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={obsIndividuais[ra] || ''}
                              onChange={(e) => {
                                const v = e.target.value;
                                setObsIndividuais((prev) => ({ ...prev, [ra]: v }));
                                if (v.trim() && !selecionados.has(ra)) {
                                  setSelecionados((prev) => new Set(prev).add(ra));
                                }
                              }}
                              placeholder="Ex: Envolvido diretamente na situação..."
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-rose-400"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || selecionados.size === 0}
              className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <i className={`fa-solid ${salvando ? 'fa-spinner animate-spin' : 'fa-floppy-disk'}`} />
              <span>
                {salvando
                  ? `Salvando ${selecionados.size}...`
                  : `Registrar Ocorrência Coletiva (${selecionados.size})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState, useMemo, useEffect } from 'react';
import { db, collection, doc, writeBatch } from '../lib/database';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import { obterUsuarioAtivoCompleto } from '../modules/authHelper';
import { showToast } from '../modules/modernRuntimeBridge';
import { isAlunoAtivo } from '../utils';

interface TutoriaColetivaModalProps {
  aberto: boolean;
  onFechar: () => void;
  alunos: any[];
  onTutoriaSalva?: (novosRegistros: any[]) => void;
}

const TUTORES_INVALIDOS = new Set([
  '',
  '-',
  '—',
  '–',
  'N/A',
  'NENHUM',
  'SEM REGISTRO',
  'NÃO INFORMADO',
  'NAO INFORMADO',
  'NÃO ATRIBUÍDO',
  'NAO ATRIBUIDO',
  'VAZIO',
  'SEM TUTOR',
  'SEM_TUTOR',
  'UNDEFINED',
  'NULL'
]);

function extrairTutorValido(aluno: any, anoVigente: number): string | null {
  if (!aluno) return null;
  const raw = String(
    aluno[`tutor_${anoVigente}`] ||
      aluno.tutor ||
      aluno.tutor_2027 ||
      aluno.tutor2026 ||
      aluno.tutor_2026 ||
      aluno.tutor_pei ||
      aluno.professorTutor ||
      ''
  ).trim();
  const up = raw.toUpperCase();
  if (!up || TUTORES_INVALIDOS.has(up)) return null;
  return up;
}

export default function TutoriaColetivaModal({
  aberto,
  onFechar,
  alunos,
  onTutoriaSalva
}: TutoriaColetivaModalProps) {
  const anoVigente = obterAnoLetivoVigente();
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), []);

  const [tutorSelecionado, setTutorSelecionado] = useState('');
  const [dataTutoria, setDataTutoria] = useState(() => new Date().toISOString().slice(0, 10));
  const [pauta, setPauta] = useState('');
  const [obsGeral, setObsGeral] = useState('');
  const [notificarGestao, setNotificarGestao] = useState(false);
  const [ausentes, setAusentes] = useState<Set<string>>(() => new Set());
  const [obsIndividuais, setObsIndividuais] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const alunosAtivos = useMemo(() => {
    return (alunos || []).filter((a) => a && isAlunoAtivo(a));
  }, [alunos]);

  const tutoresDisponiveis = useMemo(() => {
    const s = new Set<string>();
    alunosAtivos.forEach((a) => {
      const t = extrairTutorValido(a, anoVigente);
      if (t) s.add(t);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [alunosAtivos, anoVigente]);

  // Auto-seleciona o tutor logado se estiver na lista
  useEffect(() => {
    if (!aberto || tutorSelecionado) return;
    const nomeLogado = String(usuarioAtivo?.nome || '').toUpperCase().trim();
    if (nomeLogado.length >= 4) {
      const match = tutoresDisponiveis.find(
        (t) => t.length >= 4 && (nomeLogado.includes(t) || t.includes(nomeLogado))
      );
      if (match) setTutorSelecionado(match);
    }
  }, [aberto, tutorSelecionado, usuarioAtivo, tutoresDisponiveis]);

  const tutorandos = useMemo(() => {
    if (!tutorSelecionado) return [];
    const selUp = tutorSelecionado.toUpperCase().trim();
    return alunosAtivos
      .filter((a) => {
        const t = extrairTutorValido(a, anoVigente);
        if (!t) return false;
        if (t === selUp) return true;
        if (t.length >= 4 && selUp.length >= 4) {
          return t.includes(selUp) || selUp.includes(t);
        }
        return false;
      })
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
  }, [alunosAtivos, tutorSelecionado, anoVigente]);

  const presentes = useMemo(() => {
    return tutorandos.filter((a) => !ausentes.has(String(a.ra || a.id || '').trim()));
  }, [tutorandos, ausentes]);

  if (!aberto) return null;

  const alternarAusencia = (ra: string, marcarAusente: boolean) => {
    setAusentes((prev) => {
      const next = new Set(prev);
      if (marcarAusente) next.add(ra);
      else next.delete(ra);
      return next;
    });
  };

  const salvarTutoriaColetiva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutorSelecionado) {
      showToast('Selecione um tutor responsável.', 'warning');
      return;
    }
    if (!pauta.trim()) {
      showToast('Preencha o tema / pauta da tutoria coletiva.', 'warning');
      return;
    }
    if (presentes.length === 0) {
      showToast('Marque ao menos um tutorando presente para registrar.', 'warning');
      return;
    }

    setSalvando(true);
    try {
      const autorTexto = usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar';
      const agoraIso = new Date().toISOString();
      const novosCriados: any[] = [];

      for (let i = 0; i < presentes.length; i += 200) {
        const chunk = presentes.slice(i, i + 200);
        const batch = writeBatch(db);

        for (const al of chunk) {
          const ra = String(al.ra || al.id || '').trim();
          const obsInd = (obsIndividuais[ra] || '').trim();

          let descFinal = `[TUTORIA COLETIVA] Tema: ${pauta.trim()}. Tutor: ${tutorSelecionado}.`;
          if (obsGeral.trim()) descFinal += ` Pauta Geral: ${obsGeral.trim()}.`;
          if (obsInd) descFinal += ` Obs. Individual: ${obsInd}.`;

          // REGRA CRÍTICA: Nunca incluir id ou _id dentro do payload enviado ao banco
          const novaRef = doc(collection(db, 'ocorrencias'), '');
          const payload = {
            ra,
            alunoNome: String(al.nome || '').toUpperCase(),
            nomeAluno: String(al.nome || '').toUpperCase(),
            turma: String(al.turma || '—').toUpperCase(),
            titulo: `Tutoria Coletiva — ${pauta.trim()}`,
            tipo: 'Tutoria e Acolhimento',
            categoria: 'Tutoria e Acolhimento',
            subtipo: 'Tutoria Coletiva',
            gravidade: 'Leve',
            descricao: descFinal,
            encaminhamento: obsGeral.trim() || `Acompanhamento de Tutoria PEI (${tutorSelecionado})`,
            tutor: tutorSelecionado,
            tema: pauta.trim(),
            isTutoria: true,
            isTutoriaColetiva: true,
            isAtraso: false,
            isDispensa: false,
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
            data: dataTutoria,
            horario: new Date().toTimeString().slice(0, 5),
            criadoEm: agoraIso,
            anoLetivoRegistro: anoVigente,
            registradoPor: autorTexto,
            autorNome: autorTexto,
            autor: autorTexto
          };

          batch.set(novaRef, payload);

          // Atualiza último registro de tutoria no cadastro do estudante (sem id/_id)
          batch.update(doc(db, 'alunos', al.id || ra), {
            ultima_tutoria: dataTutoria,
            ultimo_tema_tutoria: pauta.trim().toUpperCase(),
            atualizadoEm: agoraIso
          });

          novosCriados.push({ id: novaRef.id, ...payload });
        }

        await batch.commit();
      }

      if (typeof window !== 'undefined' && Array.isArray((window as any).ocorrenciasTopLevel)) {
        (window as any).ocorrenciasTopLevel = [...novosCriados, ...(window as any).ocorrenciasTopLevel];
      }

      if (onTutoriaSalva) onTutoriaSalva(novosCriados);

      showToast(
        notificarGestao
          ? `Tutoria Coletiva registrada para ${novosCriados.length} tutorando(s) e Gestão (Diretor e Vice) notificada!`
          : `Tutoria Coletiva registrada para ${novosCriados.length} tutorando(s) presente(s)!`,
        'success',
        3000
      );
      setPauta('');
      setObsGeral('');
      setNotificarGestao(false);
      setAusentes(new Set());
      setObsIndividuais({});
      onFechar();
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar Tutoria Coletiva.', 'error');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-cyan-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-people-group text-base" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-black">Tutoria Coletiva em Massa (PEI)</h3>
              <p className="text-[11px] text-cyan-200/90">
                Selecione o tutor, retire quem faltou e registre a pauta de tutoria para todos os presentes de uma só vez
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

        <form onSubmit={salvarTutoriaColetiva} className="flex-1 flex flex-col overflow-hidden">
          {/* Dados da Tutoria */}
          <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Tutor Responsável ({anoVigente}) *
                </label>
                <select
                  value={tutorSelecionado}
                  onChange={(e) => {
                    setTutorSelecionado(e.target.value);
                    setAusentes(new Set());
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold uppercase"
                >
                  <option value="">-- SELECIONE O TUTOR --</option>
                  {tutoresDisponiveis.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Data do Encontro</label>
                <input
                  type="date"
                  value={dataTutoria}
                  onChange={(e) => setDataTutoria(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Tema / Pauta da Tutoria Coletiva *
                </label>
                <input
                  type="text"
                  required
                  value={pauta}
                  onChange={(e) => setPauta(e.target.value)}
                  placeholder="Ex: Metas do 1º Bimestre, Projeto de Vida, Organização de Estudos..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Observação Geral / Combinados (Opcional)
                </label>
                <input
                  type="text"
                  value={obsGeral}
                  onChange={(e) => setObsGeral(e.target.value)}
                  placeholder="Combinados coletivos da sessão de tutoria..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-cyan-500"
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
                    ? 'Gestão (Diretor e Vice-Diretor) será notificada sobre esta tutoria'
                    : 'Notificar Gestão (Diretor e Vice-Diretor) se houver ponto importante'}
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

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-black uppercase ${
                  presentes.length > 0 ? 'bg-cyan-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {presentes.length} presente(s) de {tutorandos.length} tutorando(s)
              </span>

              {tutorandos.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAusentes(new Set())}
                    className="px-3 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-[11px] font-bold cursor-pointer"
                  >
                    Restaurar Todos Presentes
                  </button>
                  <button
                    type="button"
                    onClick={() => setAusentes(new Set(tutorandos.map((a) => String(a.ra || a.id || '').trim())))}
                    className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    Desmarcar Todos
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Tabela de Tutorandos */}
          <div className="flex-1 overflow-y-auto p-4">
            {!tutorSelecionado ? (
              <div className="text-center py-12 px-4 bg-slate-50 border border-dashed border-slate-300 rounded-2xl">
                <i className="fa-solid fa-users text-3xl text-slate-300 mb-2 block" />
                <p className="text-xs font-black text-slate-700 uppercase">Nenhum Tutor Selecionado</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Escolha o tutor responsável acima para carregar a lista de tutorandos cadastrados.
                </p>
              </div>
            ) : tutorandos.length === 0 ? (
              <div className="text-center py-12 px-4 bg-slate-50 border border-dashed border-slate-300 rounded-2xl">
                <i className="fa-solid fa-user-slash text-3xl text-slate-300 mb-2 block" />
                <p className="text-xs font-black text-slate-700 uppercase">
                  Nenhum tutorando ativo vinculado a {tutorSelecionado}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Você pode vincular os tutorandos rapidamente usando o Modo Planilha ou Atribuição em Lote na aba Alunos.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider border-b border-slate-200">
                      <th className="px-3 py-2.5 w-10 text-center">#</th>
                      <th className="px-3 py-2.5 w-20 text-center">Presença</th>
                      <th className="px-3 py-2.5">Estudante (Tutorando)</th>
                      <th className="px-3 py-2.5 w-24 text-center">Turma</th>
                      <th className="px-3 py-2.5">Obs. Individual (Opcional)</th>
                      <th className="px-3 py-2.5 w-24 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {tutorandos.map((al, idx) => {
                      const ra = String(al.ra || al.id || '').trim();
                      const isAusente = ausentes.has(ra);
                      return (
                        <tr
                          key={ra}
                          className={isAusente ? 'bg-rose-50/50 opacity-65' : 'hover:bg-cyan-50/60'}
                        >
                          <td className="px-3 py-2 text-center font-mono text-[11px] text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {isAusente ? (
                              <span className="px-2 py-0.5 bg-rose-100 text-rose-700 font-extrabold text-[10px] rounded uppercase">
                                Ausente
                              </span>
                            ) : (
                              <input
                                type="checkbox"
                                checked
                                onChange={() => alternarAusencia(ra, true)}
                                className="w-4 h-4 rounded text-cyan-600 cursor-pointer"
                              />
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className={`font-bold ${isAusente ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                              {String(al.nome || '').toUpperCase()}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">RA {ra}</div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200 font-bold text-[11px]">
                              {al.turma || '—'}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {isAusente ? (
                              <span className="text-[11px] italic text-slate-400">
                                Retirado da sessão (faltou / ausente)
                              </span>
                            ) : (
                              <input
                                type="text"
                                value={obsIndividuais[ra] || ''}
                                onChange={(e) =>
                                  setObsIndividuais((prev) => ({ ...prev, [ra]: e.target.value }))
                                }
                                placeholder="Ex: Alinhou metas de estudo, dificuldade em Matemática..."
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-cyan-400"
                              />
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {isAusente ? (
                              <button
                                type="button"
                                onClick={() => alternarAusencia(ra, false)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[11px] font-bold cursor-pointer"
                              >
                                Restaurar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => alternarAusencia(ra, true)}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                              >
                                Tirar
                              </button>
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
              disabled={salvando || presentes.length === 0}
              className="px-5 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <i className={`fa-solid ${salvando ? 'fa-spinner animate-spin' : 'fa-floppy-disk'}`} />
              <span>
                {salvando
                  ? `Salvando ${presentes.length}...`
                  : `Salvar Tutoria Coletiva (${presentes.length})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

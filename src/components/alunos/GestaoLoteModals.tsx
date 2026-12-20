import React, { useState, useMemo } from 'react';
import { AlunoEnriquecido, OPCOES_PROTAGONISMO, OPCOES_STATUS } from './types';

export type CampoLote =
  | 'tutor'
  | 'eletiva'
  | 'clube'
  | 'projetoVida'
  | 'protagonismo'
  | 'status'
  | 'aee'
  | 'recomposicao';

interface ModalAtribuicaoLoteProps {
  aberto: boolean;
  onFechar: () => void;
  selecionados: AlunoEnriquecido[];
  anoVigente: number;
  sugestoes: {
    tutores: string[];
    eletivas: string[];
    clubes: string[];
    pvs: string[];
  };
  onAplicarLote: (campo: CampoLote, valor: string) => Promise<void>;
}

export function ModalAtribuicaoLote({
  aberto,
  onFechar,
  selecionados,
  anoVigente,
  sugestoes,
  onAplicarLote
}: ModalAtribuicaoLoteProps) {
  const [campo, setCampo] = useState<CampoLote>('tutor');
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);

  if (!aberto) return null;

  const isBooleanField = campo === 'aee' || campo === 'recomposicao';
  const datalistId = `lote-sugestoes-${campo}`;
  const listaSugestoes =
    campo === 'tutor'
      ? sugestoes.tutores
      : campo === 'eletiva'
      ? sugestoes.eletivas
      : campo === 'clube'
      ? sugestoes.clubes
      : campo === 'projetoVida'
      ? sugestoes.pvs
      : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const valFinal = isBooleanField ? valor || 'SIM' : valor.trim();
      await onAplicarLote(campo, valFinal);
      setValor('');
      onFechar();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-sm font-black">Atribuição em Massa (Lote)</h3>
            <p className="text-[11px] text-slate-300">
              Aplicar alteração simultânea para <strong>{selecionados.length}</strong> estudante(s) selecionado(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Campo a atualizar em massa</label>
            <select
              value={campo}
              onChange={(e) => {
                const novo = e.target.value as CampoLote;
                setCampo(novo);
                setValor(novo === 'aee' || novo === 'recomposicao' ? 'SIM' : novo === 'status' ? 'ATIVO' : '');
              }}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
            >
              <option value="tutor">Tutor {anoVigente}</option>
              <option value="eletiva">Eletiva</option>
              <option value="clube">Clube Juvenil</option>
              <option value="projetoVida">Projeto de Vida</option>
              <option value="protagonismo">Protagonismo Juvenil (PJ)</option>
              <option value="aee">Público-Alvo AEE (Sim / Não)</option>
              <option value="recomposicao">Recomposição da Aprendizagem (Sim / Não)</option>
              <option value="status">Situação de Matrícula</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Novo valor</label>
            {isBooleanField ? (
              <select
                value={valor || 'SIM'}
                onChange={(e) => setValor(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
              >
                <option value="SIM">SIM (Marcar estudantes selecionados)</option>
                <option value="NAO">NÃO (Desmarcar estudantes selecionados)</option>
              </select>
            ) : campo === 'protagonismo' ? (
              <select
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
              >
                <option value="">Nenhum (Remover protagonismo)</option>
                {OPCOES_PROTAGONISMO.filter(Boolean).map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            ) : campo === 'status' ? (
              <select
                value={valor || 'ATIVO'}
                onChange={(e) => setValor(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
              >
                {OPCOES_STATUS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  type="text"
                  list={datalistId}
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="Digite o novo valor (ou deixe vazio para limpar)..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
                {listaSugestoes.length > 0 && (
                  <datalist id={datalistId}>
                    {listaSugestoes.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                )}
              </>
            )}
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 max-h-32 overflow-y-auto">
            <div className="text-[11px] font-bold text-slate-500 mb-1.5">
              Estudantes selecionados ({selecionados.length}):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selecionados.slice(0, 30).map((al) => (
                <span
                  key={al.ra}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700"
                >
                  {al.nome.split(' ').slice(0, 2).join(' ')} ({al.turma || '—'})
                </span>
              ))}
              {selecionados.length > 30 && (
                <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-black">
                  +{selecionados.length - 30} estudantes
                </span>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || selecionados.length === 0}
              className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-black cursor-pointer disabled:opacity-60"
            >
              {salvando ? 'Aplicando em lote...' : `Aplicar a ${selecionados.length} estudante(s)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ModalGestaoRapidaTagProps {
  mode: 'aee' | 'recomposicao' | null;
  onFechar: () => void;
  alunos: AlunoEnriquecido[];
  turmasLista: string[];
  onAlternarTag: (aluno: AlunoEnriquecido, mode: 'aee' | 'recomposicao', novoValor: boolean) => Promise<void>;
  onLimparTodosTag: (mode: 'aee' | 'recomposicao') => Promise<void>;
}

export function ModalGestaoRapidaTag({
  mode,
  onFechar,
  alunos,
  turmasLista,
  onAlternarTag,
  onLimparTodosTag
}: ModalGestaoRapidaTagProps) {
  const [busca, setBusca] = useState('');
  const [turma, setTurma] = useState('');
  const [processandoRa, setProcessandoRa] = useState<string | null>(null);
  const [confirmandoLimpar, setConfirmandoLimpar] = useState(false);
  const [limpandoTodos, setLimpandoTodos] = useState(false);

  const marcados = useMemo(() => {
    if (!mode) return [];
    return alunos
      .filter((a) => (mode === 'aee' ? a._aee : a._recomposicao))
      .sort((a, b) => String(a.turma || '').localeCompare(String(b.turma || '')) || a.nome.localeCompare(b.nome));
  }, [alunos, mode]);

  const candidatos = useMemo(() => {
    if (!mode) return [];
    const q = busca.trim().toLowerCase();
    return alunos
      .filter((a) => a._ativo && !(mode === 'aee' ? a._aee : a._recomposicao))
      .filter((a) => {
        if (turma && String(a.turma || '').trim() !== turma) return false;
        if (q) {
          const hay = `${a.nome || ''} ${a.ra || ''} ${a.turma || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome))
      .slice(0, 40);
  }, [alunos, mode, busca, turma]);

  if (!mode) return null;

  const isAee = mode === 'aee';
  const titulo = isAee ? 'Gestão Rápida · Estudantes AEE' : 'Gestão Rápida · Recomposição da Aprendizagem';
  const corBadge = isAee ? 'bg-purple-100 text-purple-800 border-purple-200' : 'bg-blue-100 text-blue-800 border-blue-200';
  const corBtnAdd = isAee ? 'bg-purple-700 hover:bg-purple-800' : 'bg-blue-700 hover:bg-blue-800';

  const handleToggle = async (al: AlunoEnriquecido, novoValor: boolean) => {
    setProcessandoRa(al.ra);
    try {
      await onAlternarTag(al, mode, novoValor);
    } finally {
      setProcessandoRa(null);
    }
  };

  const handleLimparTodos = async () => {
    setLimpandoTodos(true);
    try {
      await onLimparTodosTag(mode);
      setConfirmandoLimpar(false);
    } finally {
      setLimpandoTodos(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-slate-950 text-white flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-black">{titulo}</h3>
            <p className="text-[11px] text-slate-300">
              Busque e marque ou desmarque estudantes com 1 clique · Atualização imediata no banco de dados
            </p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 flex-1 overflow-hidden">
          {/* Coluna Esquerda: Adicionar Estudantes */}
          <div className="p-4 flex flex-col overflow-hidden">
            <div className="text-xs font-black text-slate-800 uppercase mb-2">
              Adicionar Estudante ({isAee ? 'AEE' : 'Recomposição'})
            </div>
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Digite o nome ou RA do estudante..."
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={turma}
                onChange={(e) => setTurma(e.target.value)}
                className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold uppercase"
              >
                <option value="">Turma</option>
                {turmasLista.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {candidatos.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Nenhum estudante encontrado para adicionar.
                </p>
              ) : (
                candidatos.map((al) => (
                  <div
                    key={al.ra}
                    className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{al.nome}</div>
                      <div className="text-[11px] text-slate-500">
                        {al.turma || '—'} · RA {al.ra}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={processandoRa === al.ra}
                      onClick={() => handleToggle(al, true)}
                      className={`px-3 py-1.5 rounded-lg text-white font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50 ${corBtnAdd}`}
                    >
                      {processandoRa === al.ra ? '...' : '+ Marcar'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Coluna Direita: Lista Atual de Marcados */}
          <div className="p-4 flex flex-col overflow-hidden bg-slate-50/50">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-slate-800 uppercase">Marcados Atualmente</span>
                <span className={`px-2 py-0.5 rounded-md border text-xs font-black font-mono ${corBadge}`}>
                  {marcados.length}
                </span>
              </div>

              {marcados.length > 0 && !confirmandoLimpar && (
                <button
                  type="button"
                  onClick={() => setConfirmandoLimpar(true)}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                >
                  Desmarcar Todos
                </button>
              )}
            </div>

            {confirmandoLimpar && (
              <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-rose-900">
                  Desmarcar todos os {marcados.length} estudantes?
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmandoLimpar(false)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={limpandoTodos}
                    onClick={handleLimparTodos}
                    className="px-3 py-1 rounded-lg bg-rose-700 text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {limpandoTodos ? 'Desmarcando...' : 'Confirmar'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {marcados.length === 0 ? (
                <div className="py-12 text-center space-y-1">
                  <i className="fa-solid fa-list-check text-2xl text-slate-300" />
                  <p className="text-xs font-bold text-slate-600">
                    Nenhum estudante marcado em {isAee ? 'AEE' : 'Recomposição'}.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Use a busca ao lado para marcar os novos estudantes com 1 clique.
                  </p>
                </div>
              ) : (
                marcados.map((al) => (
                  <div
                    key={al.ra}
                    className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{al.nome}</div>
                      <div className="text-[11px] text-slate-500">
                        {al.turma || '—'} · RA {al.ra}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={processandoRa === al.ra}
                      onClick={() => handleToggle(al, false)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {processandoRa === al.ra ? '...' : 'Remover'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import React from 'react';
import { isRegularTeachingClass } from '../../utils';
import { DIAS_SEMANA_OPCOES, getDefaultAntecedencia } from '../GestaoRotinaPDCA';

const DIAS_SEMANA_LABELS: Record<string, string> = {
  segunda: 'Segunda-feira',
  terca: 'Terça-feira',
  quarta: 'Quarta-feira',
  quinta: 'Quinta-feira',
  sexta: 'Sexta-feira'
};

const PERIODOS_HORARIOS: Record<number, string> = {
  1: '07:00 - 07:50',
  2: '07:50 - 08:40',
  3: '08:50 - 09:40',
  4: '09:40 - 10:30',
  5: '10:30 - 11:20',
  6: '12:20 - 13:10',
  7: '13:10 - 14:00',
  8: '14:20 - 15:10',
  9: '15:10 - 16:00',
  10: '16:10 - 17:00',
  11: '17:00 - 17:50',
  12: '17:50 - 18:40',
  13: '19:40 - 20:30',
  14: '20:30 - 21:20'
};

export interface PaginaInicialModalsProps {
  activeRole: string;
  modalRecado: any | null;
  setModalRecado: (rec: any | null) => void;
  onConfirmarCiencia: (recadoId: string) => void;

  modalNovaTarefa: boolean;
  setModalNovaTarefa: (open: boolean) => void;
  novaTarefaTitulo: string;
  setNovaTarefaTitulo: (v: string) => void;
  novaTarefaDesc: string;
  setNovaTarefaDesc: (v: string) => void;
  novaTarefaFreq: string;
  setNovaTarefaFreq: (v: string) => void;
  novaTarefaPrazo: string;
  setNovaTarefaPrazo: (v: string) => void;
  novaTarefaAtribuir: string;
  setNovaTarefaAtribuir: (v: string) => void;
  novaTarefaDiaSemana: number;
  setNovaTarefaDiaSemana: (v: number) => void;
  novaTarefaDiaMes: number;
  setNovaTarefaDiaMes: (v: number) => void;
  novaTarefaHorarioLimite: string;
  setNovaTarefaHorarioLimite: (v: string) => void;
  novaTarefaAntecedencia: number;
  setNovaTarefaAntecedencia: (v: number) => void;
  onSalvarNovaTarefa: (e: React.FormEvent) => void;

  modalAula: any | null;
  setModalAula: (aula: any | null) => void;

  modalEvento: any | null;
  setModalEvento: (ev: any | null) => void;

  modalAluno: any | null;
  setModalAluno: (al: any | null) => void;
  getRealStudentFreq: (al: any) => number | null;
  getFaltasConsecutivas: (al: any) => number;

  modalOcorrencia: any | null;
  setModalOcorrencia: (oc: any | null) => void;

  onNavigate: (tab: string) => void;
}

export default function PaginaInicialModals({
  activeRole,
  modalRecado,
  setModalRecado,
  onConfirmarCiencia,
  modalNovaTarefa,
  setModalNovaTarefa,
  novaTarefaTitulo,
  setNovaTarefaTitulo,
  novaTarefaDesc,
  setNovaTarefaDesc,
  novaTarefaFreq,
  setNovaTarefaFreq,
  novaTarefaPrazo,
  setNovaTarefaPrazo,
  novaTarefaAtribuir,
  setNovaTarefaAtribuir,
  novaTarefaDiaSemana,
  setNovaTarefaDiaSemana,
  novaTarefaDiaMes,
  setNovaTarefaDiaMes,
  novaTarefaHorarioLimite,
  setNovaTarefaHorarioLimite,
  novaTarefaAntecedencia,
  setNovaTarefaAntecedencia,
  onSalvarNovaTarefa,
  modalAula,
  setModalAula,
  modalEvento,
  setModalEvento,
  modalAluno,
  setModalAluno,
  getRealStudentFreq,
  getFaltasConsecutivas,
  modalOcorrencia,
  setModalOcorrencia,
  onNavigate
}: PaginaInicialModalsProps) {
  return (
    <>
      {modalRecado && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 shrink-0">
              <div className="min-w-0 pr-3">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  {modalRecado.titulo}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {modalRecado.autor || 'Gestão'} ·{' '}
                  {new Date(modalRecado.criadoEm || modalRecado.data || Date.now()).toLocaleDateString('pt-BR')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalRecado(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar comunicado"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
              {modalRecado.conteudo || modalRecado.mensagem || modalRecado.descricao}
            </div>

            <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-slate-500 tabular-nums">
                Ciências registradas: <strong className="text-slate-800">{(modalRecado.cientes || []).length}</strong>
              </span>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setModalRecado(null)}
                  className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onConfirmarCiencia(modalRecado.id);
                    setModalRecado(null);
                  }}
                  className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-check"></i>
                  <span>Confirmar Ciência Agora</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modalNovaTarefa && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">Nova Tarefa PDCA</h3>
                <p className="text-xs text-slate-500">Crie rotinas recorrentes ou ações pontuais integradas ao ciclo.</p>
              </div>
              <button
                type="button"
                onClick={() => setModalNovaTarefa(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                aria-label="Fechar nova tarefa"
              >
                ✕
              </button>
            </div>

            <form onSubmit={onSalvarNovaTarefa} className="flex flex-col overflow-hidden">
              <div className="p-5 space-y-3.5 overflow-y-auto">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Título da Tarefa</label>
                  <input
                    type="text"
                    required
                    value={novaTarefaTitulo}
                    onChange={(e) => setNovaTarefaTitulo(e.target.value)}
                    placeholder="Ex: Conferência de frequência e Busca Ativa"
                    className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Periodicidade</label>
                    <select
                      value={novaTarefaFreq}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNovaTarefaFreq(val);
                        setNovaTarefaAntecedencia(getDefaultAntecedencia(val));
                      }}
                      className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900/15 cursor-pointer"
                    >
                      <option value="Diária">Diária</option>
                      <option value="Semanal">Semanal</option>
                      <option value="Mensal">Mensal</option>
                      <option value="Bimestral">Bimestral</option>
                      <option value="Semestral">Semestral</option>
                      <option value="Anual">Anual</option>
                      <option value="Ação Pontual (Prazo Fixo)">Ação Pontual (Prazo Fixo)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Atribuir a</label>
                    <select
                      value={novaTarefaAtribuir}
                      onChange={(e) => setNovaTarefaAtribuir(e.target.value)}
                      className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900/15 cursor-pointer"
                    >
                      <option value="">Meu Cargo ({activeRole})</option>
                      <option value="DIRETOR">Direção</option>
                      <option value="SENIOR_GOE">Sênior/GOE</option>
                      <option value="VICE_DIRETOR">Vice-Direção</option>
                      <option value="CGPG">CGPG</option>
                      <option value="PAAC">PAAC</option>
                      <option value="TODA A EQUIPE">Toda a Equipe Gestora</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  {novaTarefaFreq === 'Semanal' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">Dia da Semana</label>
                      <select
                        value={novaTarefaDiaSemana}
                        onChange={(e) => setNovaTarefaDiaSemana(Number(e.target.value))}
                        className="w-full p-2 text-xs bg-white border border-slate-200 rounded-lg outline-none cursor-pointer"
                      >
                        {DIAS_SEMANA_OPCOES.map((op: any) => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {['Mensal', 'Bimestral', 'Semestral', 'Anual'].includes(novaTarefaFreq) && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">Dia do Mês</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={novaTarefaDiaMes}
                        onChange={(e) => setNovaTarefaDiaMes(Number(e.target.value))}
                        className="w-full p-2 text-xs bg-white border border-slate-200 rounded-lg outline-none tabular-nums"
                      />
                    </div>
                  )}

                  {novaTarefaFreq === 'Diária' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">Horário Limite</label>
                      <input
                        type="time"
                        value={novaTarefaHorarioLimite}
                        onChange={(e) => setNovaTarefaHorarioLimite(e.target.value)}
                        className="w-full p-2 text-xs bg-white border border-slate-200 rounded-lg outline-none tabular-nums"
                      />
                    </div>
                  )}

                  {novaTarefaFreq === 'Ação Pontual (Prazo Fixo)' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">Data Limite</label>
                      <input
                        type="date"
                        required
                        value={novaTarefaPrazo}
                        onChange={(e) => setNovaTarefaPrazo(e.target.value)}
                        className="w-full p-2 text-xs bg-white border border-slate-200 rounded-lg outline-none"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700">Alerta (dias antes)</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={novaTarefaAntecedencia}
                      onChange={(e) => setNovaTarefaAntecedencia(Number(e.target.value))}
                      className="w-full p-2 text-xs bg-white border border-slate-200 rounded-lg outline-none tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Detalhamento (Opcional)</label>
                  <textarea
                    rows={2}
                    value={novaTarefaDesc}
                    onChange={(e) => setNovaTarefaDesc(e.target.value)}
                    placeholder="Ex: Conferir assinaturas no livro de registros e validar na SED..."
                    className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalNovaTarefa(false)}
                  className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Criar Tarefa PDCA
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalAula && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight tabular-nums">
                  {modalAula.periodoId}ª Aula · {modalAula.turma}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {modalAula.disciplina || 'Aula Regular'} · {PERIODOS_HORARIOS[Number(modalAula.periodoId)] || 'Horário PEI'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAula(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                aria-label="Fechar aula"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <div className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-xl bg-slate-50/70">
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Docente</span>
                  <span className="font-semibold text-slate-900">{modalAula.professor}</span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Dia da Semana</span>
                  <span className="font-semibold text-slate-900">
                    {DIAS_SEMANA_LABELS[String(modalAula.dia).toLowerCase()] || modalAula.dia}
                  </span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Situação</span>
                  <span className={`font-semibold ${isRegularTeachingClass(modalAula) ? 'text-emerald-700' : 'text-slate-600'}`}>
                    {isRegularTeachingClass(modalAula) ? 'Aula Ativa (Regular)' : 'Inativa / Intervalo / ATPC'}
                  </span>
                </div>
                {modalAula.sala && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Ambiente / Sala</span>
                    <span className="font-semibold text-slate-900">{modalAula.sala}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalAula(null)}
                className="w-1/2 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalAula(null);
                  onNavigate('horarios');
                }}
                className="w-1/2 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Grade Completa
              </button>
            </div>
          </div>
        </div>
      )}

      {modalEvento && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 shrink-0">
              <div className="min-w-0 pr-3">
                <p className="text-xs text-slate-500">{modalEvento.categoria || 'Agenda Escolar PEI'}</p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">{modalEvento.titulo}</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalEvento(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar evento"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              <div className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-xl bg-slate-50/70">
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Data</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {modalEvento.data ? modalEvento.data.split('-').reverse().join('/') : 'A definir'}
                    {modalEvento.dataFim && modalEvento.dataFim !== modalEvento.data
                      ? ` até ${modalEvento.dataFim.split('-').reverse().join('/')}`
                      : ''}
                  </span>
                </div>
                {(modalEvento.horaInicio || modalEvento.horario) && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Horário</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {modalEvento.horaInicio || modalEvento.horario}
                      {modalEvento.horaFim ? ` às ${modalEvento.horaFim}` : ''}
                    </span>
                  </div>
                )}
                {modalEvento.local && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Local</span>
                    <span className="font-semibold text-slate-900">{modalEvento.local}</span>
                  </div>
                )}
                {modalEvento.publicoAlvo && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Público Alvo</span>
                    <span className="font-semibold text-slate-900">{modalEvento.publicoAlvo}</span>
                  </div>
                )}
              </div>

              {modalEvento.descricao && (
                <div className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200 whitespace-pre-wrap">
                  {modalEvento.descricao}
                </div>
              )}
            </div>

            <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalEvento(null)}
                className="w-1/2 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalEvento(null);
                  onNavigate('agenda');
                }}
                className="w-1/2 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Abrir Agenda Completa
              </button>
            </div>
          </div>
        </div>
      )}

      {modalAluno && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 shrink-0">
              <div className="min-w-0 pr-3">
                <p className="text-xs text-slate-500 tabular-nums">
                  RA {modalAluno.ra} · Turma {modalAluno.turma}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">{modalAluno.nome}</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalAluno(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar dossiê do estudante"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              <div className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-xl bg-slate-50/70">
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Professor Tutor</span>
                  <span className="font-semibold text-slate-900">
                    {modalAluno.tutor || modalAluno.tutorNome || 'Não vinculado'}
                  </span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Presença Anual</span>
                  {(() => {
                    const f = getRealStudentFreq(modalAluno);
                    return (
                      <span
                        className={`tabular-nums ${
                          f !== null && f < 75 ? 'font-bold text-rose-600' : f !== null ? 'font-bold text-emerald-700' : 'font-medium italic text-slate-500'
                        }`}
                      >
                        {f !== null ? `${f.toFixed(1).replace('.', ',')}%` : 'Sem informação'}
                      </span>
                    );
                  })()}
                </div>
                {getFaltasConsecutivas(modalAluno) > 0 && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Faltas Consecutivas</span>
                    <span
                      className={`tabular-nums font-bold ${
                        getFaltasConsecutivas(modalAluno) >= 3 ? 'text-rose-600' : 'text-slate-800'
                      }`}
                    >
                      {getFaltasConsecutivas(modalAluno)} dia(s)
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Total de Faltas</span>
                  <span className="tabular-nums font-semibold text-slate-800">
                    {modalAluno.total_faltas || modalAluno.faltas || 0} aulas
                  </span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Matrícula</span>
                  <span className="font-semibold text-slate-800">
                    {modalAluno.status || modalAluno.situacao || 'ATIVO'}
                  </span>
                </div>
                {modalAluno.telefoneResponsavel && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Telefone Responsável</span>
                    <span className="tabular-nums font-semibold text-slate-900">
                      {modalAluno.telefoneResponsavel}
                    </span>
                  </div>
                )}
              </div>

              {modalAluno.projetoDeVida && (
                <div className="text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <span className="text-slate-500 font-medium block mb-1">Projeto de Vida</span>
                  <p className="text-slate-800">{modalAluno.projetoDeVida}</p>
                </div>
              )}
            </div>

            <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalAluno(null)}
                className="w-1/2 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  const ra = modalAluno.ra;
                  setModalAluno(null);
                  if (typeof (window as any).abrirFichaAluno === 'function') {
                    (window as any).abrirFichaAluno(ra);
                  } else {
                    onNavigate('alunos');
                  }
                }}
                className="w-1/2 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Abrir Dossiê Completo
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOcorrencia && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 shrink-0">
              <div className="min-w-0 pr-3">
                <p className="text-xs text-rose-700 font-semibold">
                  {modalOcorrencia.tipo || modalOcorrencia.categoria || 'Registro Pedagógico'}
                  {modalOcorrencia.turma ? ` · ${modalOcorrencia.turma}` : ''}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">
                  {modalOcorrencia.nomeAluno ||
                    (modalOcorrencia.ra ? `Estudante RA: ${modalOcorrencia.ra}` : 'Ocorrência Geral')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOcorrencia(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar ocorrência"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              <div className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-xl bg-slate-50/70">
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Data do Fato</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {(modalOcorrencia.data || modalOcorrencia.criadoEm || '')
                      .slice(0, 10)
                      .split('-')
                      .reverse()
                      .join('/')}
                  </span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-2.5">
                  <span className="text-slate-500">Registrado por</span>
                  <span className="font-semibold text-slate-900">
                    {modalOcorrencia.autor || modalOcorrencia.autor_nome || 'Equipe Escolar'}
                  </span>
                </div>
                {modalOcorrencia.motivo && (
                  <div className="flex justify-between items-center px-3.5 py-2.5">
                    <span className="text-slate-500">Motivo</span>
                    <span className="font-semibold text-slate-900">{modalOcorrencia.motivo}</span>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200 whitespace-pre-wrap max-h-48 overflow-y-auto">
                {modalOcorrencia.descricao || 'Sem descrição cadastrada'}
              </div>
            </div>

            <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalOcorrencia(null)}
                className="w-1/2 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalOcorrencia(null);
                  onNavigate('registros');
                }}
                className="w-1/2 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Ver em Ocorrências
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

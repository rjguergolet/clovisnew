import React, { useEffect, useState } from 'react';

export const MESES_MENTORIA = [
  { value: '01', label: 'Janeiro' },
  { value: '02', label: 'Fevereiro' },
  { value: '03', label: 'Março' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Maio' },
  { value: '06', label: 'Junho' },
  { value: '07', label: 'Julho' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Setembro' },
  { value: '10', label: 'Outubro' },
  { value: '11', label: 'Novembro' },
  { value: '12', label: 'Dezembro' }
];

export interface MentoriaFormPayload {
  id?: string;
  professorId: string;
  mentorId: string;
  ano: string;
  mes: string;
  quinzena: '1' | '2';
  dataOcorrencia: string;
  proximaData: string;
  statusMentoria: 'Realizada' | 'Agendada' | 'Pendente';
  titulo: string;
  pontosFortes: string;
  conteudo: string;
  encaminhamentos: string;
}

interface MentoriaRegistroModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (payload: MentoriaFormPayload) => Promise<void>;
  professores: any[];
  mentores: any[];
  initialData?: Partial<MentoriaFormPayload> | null;
  activeUser: { nome?: string; email?: string };
  hierarquiaLabel: string;
}

export default function MentoriaRegistroModal({
  open,
  onClose,
  onSave,
  professores,
  mentores,
  initialData,
  activeUser,
  hierarquiaLabel
}: MentoriaRegistroModalProps) {
  const [salvando, setSalvando] = useState(false);
  const [form, setForm] = useState<MentoriaFormPayload>({
    professorId: '',
    mentorId: '',
    ano: '2027',
    mes: '02',
    quinzena: '1',
    dataOcorrencia: new Date().toISOString().split('T')[0],
    proximaData: '',
    statusMentoria: 'Realizada',
    titulo: '',
    pontosFortes: '',
    conteudo: '',
    encaminhamentos: ''
  });

  useEffect(() => {
    if (!open) return;
    const profId = String(initialData?.professorId || '');
    const profObj = professores.find((p) => String(p.id || p.email) === profId);

    const defaultMentorId =
      String(initialData?.mentorId || '') ||
      String(profObj?.mentorId || '') ||
      String(
        mentores.find((m) =>
          activeUser?.email && String(m.email || '').toLowerCase() === activeUser.email.toLowerCase()
        )?.id || ''
      );

    const anoInit = String(initialData?.ano || '2027');
    const mesInit = String(initialData?.mes || '02').padStart(2, '0');
    const quinzenaInit: '1' | '2' = initialData?.quinzena === '2' ? '2' : '1';
    const mesNome = MESES_MENTORIA.find((m) => m.value === mesInit)?.label || mesInit;

    setForm({
      id: initialData?.id,
      professorId: profId,
      mentorId: defaultMentorId,
      ano: anoInit,
      mes: mesInit,
      quinzena: quinzenaInit,
      dataOcorrencia: initialData?.dataOcorrencia || new Date().toISOString().split('T')[0],
      proximaData: initialData?.proximaData || '',
      statusMentoria: initialData?.statusMentoria || 'Realizada',
      titulo: initialData?.titulo || `Mentoria ${quinzenaInit}ª Quinzena · ${mesNome}/${anoInit}`,
      pontosFortes: initialData?.pontosFortes || '',
      conteudo: initialData?.conteudo || '',
      encaminhamentos: initialData?.encaminhamentos || ''
    });
  }, [open, initialData, professores, mentores, activeUser]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.professorId) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Selecione o funcionário mentorado.', 'warning');
      }
      return;
    }
    if (!form.conteudo.trim()) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Descreva os pontos tratados na mentoria.', 'warning');
      }
      return;
    }
    setSalvando(true);
    try {
      await onSave(form);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-[65] flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 sm:hidden shrink-0" />

        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/70 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-handshake-angle text-base"></i>
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {form.id ? 'Editar Registro de Mentoria Quinzenal' : 'Registrar Mentoria Quinzenal'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Por <strong className="font-semibold text-slate-700">{activeUser.nome}</strong> ({hierarquiaLabel})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Funcionário / Docente (Mentorado) <span className="text-rose-500">*</span>
              </label>
              <select
                value={form.professorId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const prof = professores.find((p) => String(p.id || p.email) === nextId);
                  setForm((prev) => ({
                    ...prev,
                    professorId: nextId,
                    mentorId: prev.mentorId || String(prof?.mentorId || '')
                  }));
                }}
                className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                required
              >
                <option value="">-- Selecione o Funcionário --</option>
                {professores.map((p) => (
                  <option key={p.id || p.email} value={p.id || p.email}>
                    {p.nome} — {p.cargo || p.nivel || 'Professor'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Gestor Mentor Responsável
              </label>
              <select
                value={form.mentorId}
                onChange={(e) => setForm((prev) => ({ ...prev, mentorId: e.target.value }))}
                className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
              >
                <option value="">-- Sem mentor fixo / Outro gestor --</option>
                {mentores.map((m) => (
                  <option key={m.id || m.email} value={m.id || m.email}>
                    {m.nome} ({m.cargo || m.nivel || 'Gestão'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Ciclo Quinzenal */}
          <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Ciclo da Mentoria Quinzenal
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ano</label>
                <select
                  value={form.ano}
                  onChange={(e) => setForm((prev) => ({ ...prev, ano: e.target.value }))}
                  className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                  <option value="2028">2028</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mês</label>
                <select
                  value={form.mes}
                  onChange={(e) => setForm((prev) => ({ ...prev, mes: e.target.value }))}
                  className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  {MESES_MENTORIA.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Quinzena</label>
                <select
                  value={form.quinzena}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, quinzena: e.target.value === '2' ? '2' : '1' }))
                  }
                  className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="1">1ª Quinzena (1–15)</option>
                  <option value="2">2ª Quinzena (16–31)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Situação</label>
                <select
                  value={form.statusMentoria}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      statusMentoria: e.target.value as 'Realizada' | 'Agendada' | 'Pendente'
                    }))
                  }
                  className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="Realizada">Realizada</option>
                  <option value="Agendada">Agendada</option>
                  <option value="Pendente">Em Acompanhamento</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Data do Encontro <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={form.dataOcorrencia}
                onChange={(e) => setForm((prev) => ({ ...prev, dataOcorrencia: e.target.value }))}
                className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Previsão da Próxima Mentoria
              </label>
              <input
                type="date"
                value={form.proximaData}
                onChange={(e) => setForm((prev) => ({ ...prev, proximaData: e.target.value }))}
                className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Tema / Pauta Principal da Quinzena <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={form.titulo}
              onChange={(e) => setForm((prev) => ({ ...prev, titulo: e.target.value }))}
              placeholder="Ex: Alinhamento de rotina, plano de ação e bem-estar"
              className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Pontos Fortes &amp; Avanços Observados (Opcional)
            </label>
            <textarea
              rows={2}
              value={form.pontosFortes}
              onChange={(e) => setForm((prev) => ({ ...prev, pontosFortes: e.target.value }))}
              placeholder="Destaques positivos, entregas e conquistas desde o último encontro..."
              className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 leading-relaxed resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Síntese da Conversa / Orientações da Mentoria <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              value={form.conteudo}
              onChange={(e) => setForm((prev) => ({ ...prev, conteudo: e.target.value }))}
              placeholder="Registre a escuta ativa, reflexões pedagógicas ou operacionais e feedbacks compartilhados..."
              className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 leading-relaxed resize-y"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Combinados &amp; Próximos Passos (Para a próxima quinzena)
            </label>
            <textarea
              rows={2}
              value={form.encaminhamentos}
              onChange={(e) => setForm((prev) => ({ ...prev, encaminhamentos: e.target.value }))}
              placeholder="Ações práticas acordadas entre mentor e funcionário..."
              className="w-full p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 leading-relaxed resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={salvando}
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-2xs transition-colors flex items-center gap-2 cursor-pointer"
            >
              <i className={`fa-solid ${salvando ? 'fa-spinner animate-spin' : 'fa-floppy-disk'}`}></i>
              <span>{salvando ? 'Salvando...' : 'Salvar Mentoria'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

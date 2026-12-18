import React, { useMemo, useState } from 'react';
import { validarFotoDossieDataUrl } from '../../modules/alunoFotoHelper';
import { MESES_MENTORIA, MentoriaFormPayload } from './MentoriaRegistroModal';

interface MentoriaQuinzenalPanelProps {
  professores: any[];
  mentores: any[];
  anotacoesPermitidas: any[];
  isSomenteLeitura: boolean;
  podeDesignarMentor: boolean;
  onAtribuirMentor: (prof: any, mentorObj: any | null) => Promise<void>;
  onAtribuirMentorEmLote: (profs: any[], mentorObj: any | null) => Promise<void>;
  onAbrirNovaMentoria: (prof: any, preset?: Partial<MentoriaFormPayload>) => void;
  onAbrirDossie: (prof: any) => void;
}

function getIniciais(nome?: string): string {
  return (
    String(nome || 'F')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'F'
  );
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function MentoriaQuinzenalPanel({
  professores,
  mentores,
  anotacoesPermitidas,
  isSomenteLeitura,
  podeDesignarMentor,
  onAtribuirMentor,
  onAtribuirMentorEmLote,
  onAbrirNovaMentoria,
  onAbrirDossie
}: MentoriaQuinzenalPanelProps) {
  const anoPadrao = Math.max(2027, new Date().getFullYear());
  const [anoFiltro, setAnoFiltro] = useState<string>(String(anoPadrao));
  const [mesFiltro, setMesFiltro] = useState<string>('02');
  const [quinzenaFiltro, setQuinzenaFiltro] = useState<'1' | '2'>('1');
  const [mentorFiltroId, setMentorFiltroId] = useState<string>('TODOS');
  const [statusFiltro, setStatusFiltro] = useState<'TODOS' | 'REALIZADAS' | 'PENDENTES'>('TODOS');
  const [busca, setBusca] = useState<string>('');
  const [salvandoMentorKey, setSalvandoMentorKey] = useState<string>('');

  // Seleção em lote para designação rápida de mentores
  const [selecionadosLote, setSelecionadosLote] = useState<Record<string, boolean>>({});
  const [mentorLoteId, setMentorLoteId] = useState<string>('');
  const [aplicandoLote, setAplicandoLote] = useState<boolean>(false);

  const cicloKeySelecionado = `${anoFiltro}-${mesFiltro}-Q${quinzenaFiltro}`;
  const mesLabel = MESES_MENTORIA.find((m) => m.value === mesFiltro)?.label || mesFiltro;

  const getProfKey = (p: any) => String(p?.id || p?.email || '');

  // Mapeia mentorias visíveis no ciclo selecionado por professorId / professorEmail
  const mentoriasDoCicloPorProf = useMemo(() => {
    const mapa: Record<string, any[]> = {};
    anotacoesPermitidas.forEach((anot) => {
      if (anot.categoria !== 'mentoria') return;
      const meta = anot.mentoriaMetadata || {};
      const ciclo = meta.cicloKey || (() => {
        const dt = String(anot.dataOcorrencia || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}/.test(dt)) return '';
        const [a, m, d] = dt.split('-');
        const q = Number(d) <= 15 ? '1' : '2';
        return `${a}-${m}-Q${q}`;
      })();

      if (ciclo !== cicloKeySelecionado) return;

      const keys = [anot.professorId, anot.professorEmail].filter(Boolean).map(String);
      keys.forEach((k) => {
        if (!mapa[k]) mapa[k] = [];
        mapa[k].push(anot);
      });
    });
    return mapa;
  }, [anotacoesPermitidas, cicloKeySelecionado]);

  const getMentoriasProf = (prof: any): any[] => {
    const byId = prof?.id ? mentoriasDoCicloPorProf[String(prof.id)] || [] : [];
    const byEmail = prof?.email ? mentoriasDoCicloPorProf[String(prof.email)] || [] : [];
    if (byId.length === 0) return byEmail;
    if (byEmail.length === 0) return byId;
    const seen = new Set<string>();
    return [...byId, ...byEmail].filter((item) => {
      const k = String(item.id || item.criadoEm || Math.random());
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  // Resumo por mentor
  const resumoPorMentor = useMemo(() => {
    return mentores.map((m) => {
      const mKey = String(m.id || m.email || '');
      const mEmail = String(m.email || '').toLowerCase();
      const mentorados = professores.filter((p) => {
        const pMId = String(p.mentorId || '');
        const pMEmail = String(p.mentorEmail || '').toLowerCase();
        return (mKey && pMId === mKey) || (mEmail && pMEmail === mEmail);
      });
      const realizadas = mentorados.filter((p) =>
        getMentoriasProf(p).some((r) => (r.mentoriaMetadata?.statusMentoria || 'Realizada') === 'Realizada')
      ).length;
      return {
        mentor: m,
        key: mKey,
        totalMentorados: mentorados.length,
        realizadas
      };
    });
  }, [mentores, professores, mentoriasDoCicloPorProf]);

  const statsCiclo = useMemo(() => {
    const totalEquipe = professores.length;
    const comMentor = professores.filter((p) => Boolean(p.mentorId || p.mentorNome)).length;
    const realizadas = professores.filter((p) =>
      getMentoriasProf(p).some((r) => (r.mentoriaMetadata?.statusMentoria || 'Realizada') === 'Realizada')
    ).length;
    const pendentes = Math.max(0, totalEquipe - realizadas);
    return { totalEquipe, comMentor, realizadas, pendentes };
  }, [professores, mentoriasDoCicloPorProf]);

  const listaFiltrada = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return professores.filter((p) => {
      const nome = String(p.nome || '').toLowerCase();
      const cargo = String(p.cargo || p.nivel || '').toLowerCase();
      const disc = String(p.disciplina || '').toLowerCase();
      const mNome = String(p.mentorNome || '').toLowerCase();
      if (q && !nome.includes(q) && !cargo.includes(q) && !disc.includes(q) && !mNome.includes(q)) {
        return false;
      }

      if (mentorFiltroId === 'SEM_MENTOR') {
        if (p.mentorId || p.mentorNome) return false;
      } else if (mentorFiltroId !== 'TODOS') {
        const mObj = mentores.find((m) => String(m.id || m.email) === mentorFiltroId);
        const matchId = String(p.mentorId || '') === mentorFiltroId;
        const matchEmail =
          mObj?.email && String(p.mentorEmail || '').toLowerCase() === String(mObj.email).toLowerCase();
        if (!matchId && !matchEmail) return false;
      }

      const regs = getMentoriasProf(p);
      const jaRealizada = regs.some(
        (r) => (r.mentoriaMetadata?.statusMentoria || 'Realizada') === 'Realizada'
      );
      if (statusFiltro === 'REALIZADAS' && !jaRealizada) return false;
      if (statusFiltro === 'PENDENTES' && jaRealizada) return false;

      return true;
    });
  }, [professores, busca, mentorFiltroId, statusFiltro, mentores, mentoriasDoCicloPorProf]);

  const qtdSelecionadosLote = useMemo(
    () => listaFiltrada.filter((p) => Boolean(selecionadosLote[getProfKey(p)])).length,
    [listaFiltrada, selecionadosLote]
  );

  const handleTrocarMentorIndividual = async (prof: any, mentorIdSelecionado: string) => {
    const k = getProfKey(prof);
    setSalvandoMentorKey(k);
    try {
      const mentorObj = mentorIdSelecionado
        ? mentores.find((m) => String(m.id || m.email) === mentorIdSelecionado) || null
        : null;
      await onAtribuirMentor(prof, mentorObj);
    } finally {
      setSalvandoMentorKey('');
    }
  };

  const handleExecutarLote = async () => {
    const alvos = listaFiltrada.filter((p) => Boolean(selecionadosLote[getProfKey(p)]));
    if (alvos.length === 0) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Marque ao menos um funcionário para designar mentor em lote.', 'warning');
      }
      return;
    }
    setAplicandoLote(true);
    try {
      const mentorObj = mentorLoteId
        ? mentores.find((m) => String(m.id || m.email) === mentorLoteId) || null
        : null;
      await onAtribuirMentorEmLote(alvos, mentorObj);
      setSelecionadosLote({});
    } finally {
      setAplicandoLote(false);
    }
  };

  const handleImprimirRelatorioQuinzena = () => {
    const linhasHtml = listaFiltrada
      .map((p) => {
        const regs = getMentoriasProf(p);
        const regAtual = regs[0];
        const statusStr = regAtual
          ? regAtual.mentoriaMetadata?.statusMentoria || 'Realizada'
          : 'Pendente';
        return `
          <tr>
            <td><strong>${escapeHtml(p.nome)}</strong><div style="font-size:10px;color:#64748b;">${escapeHtml(p.cargo || p.nivel || 'Professor')}</div></td>
            <td>${escapeHtml(p.disciplina || '-')}</td>
            <td>${escapeHtml(p.mentorNome || 'Não designado')}</td>
            <td><span class="badge ${statusStr === 'Realizada' ? 'ok' : 'pend'}">${escapeHtml(statusStr)}</span></td>
            <td>${escapeHtml(regAtual ? `${regAtual.dataOcorrencia || ''} — ${regAtual.titulo || ''}` : 'Sem registro no ciclo')}</td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>Mentoria Quinzenal ${quinzenaFiltro}ª Q - ${mesLabel}/${anoFiltro}</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; padding: 20px; color: #0f172a; }
          h1 { font-size: 16px; color: #1e1b4b; margin: 0 0 4px 0; }
          .sub { font-size: 11px; color: #475569; margin-bottom: 14px; }
          .kpis { display: flex; gap: 12px; margin-bottom: 16px; font-size: 11px; }
          .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; background: #f8fafc; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; vertical-align: top; }
          th { background: #f1f5f9; font-weight: 700; }
          .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; }
          .ok { background: #dcfce7; color: #166534; }
          .pend { background: #fef3c7; color: #92400e; }
        </style>
      </head>
      <body>
        <h1>EE PROF. CLÓVIS DE LUCCA &bull; ACOMPANHAMENTO DE MENTORIA QUINZENAL</h1>
        <div class="sub">Ciclo: ${quinzenaFiltro}ª Quinzena de ${escapeHtml(mesLabel)} / ${escapeHtml(anoFiltro)} &bull; Emitido em ${new Date().toLocaleDateString('pt-BR')}</div>
        <div class="kpis">
          <div class="kpi"><strong>Equipe Filtrada:</strong> ${listaFiltrada.length}</div>
          <div class="kpi"><strong>Com Mentor:</strong> ${statsCiclo.comMentor} / ${statsCiclo.totalEquipe}</div>
          <div class="kpi"><strong>Mentorias Realizadas:</strong> ${statsCiclo.realizadas}</div>
          <div class="kpi"><strong>Pendentes no Ciclo:</strong> ${statsCiclo.pendentes}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Funcionário / Cargo</th>
              <th>Área / Disciplina</th>
              <th>Mentor Designado</th>
              <th>Situação</th>
              <th>Registro na Quinzena</th>
            </tr>
          </thead>
          <tbody>${linhasHtml}</tbody>
        </table>
      </body>
      </html>
    `;

    const existing = document.getElementById('clovis-print-frame-mentoria');
    if (existing) existing.remove();
    const iframe = document.createElement('iframe');
    iframe.id = 'clovis-print-frame-mentoria';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc) return;
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {}
      setTimeout(() => iframe.remove(), 4000);
    }, 300);
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho de Ciclo + Indicadores */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-handshake-angle text-indigo-600"></i>
              <span>Mentoria Quinzenal dos Funcionários &amp; Designação de Mentores</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina o gestor mentor de cada funcionário e acompanhe os encontros quinzenais por ciclo.
            </p>
          </div>

          {/* Seletor de Ciclo */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={anoFiltro}
              onChange={(e) => setAnoFiltro(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
              aria-label="Ano da mentoria"
            >
              <option value="2026">2026</option>
              <option value="2027">2027</option>
              <option value="2028">2028</option>
            </select>

            <select
              value={mesFiltro}
              onChange={(e) => setMesFiltro(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
              aria-label="Mês da mentoria"
            >
              {MESES_MENTORIA.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <div className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70">
              <button
                type="button"
                onClick={() => setQuinzenaFiltro('1')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  quinzenaFiltro === '1'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1ª Quinzena
              </button>
              <button
                type="button"
                onClick={() => setQuinzenaFiltro('2')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  quinzenaFiltro === '2'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2ª Quinzena
              </button>
            </div>

            <button
              type="button"
              onClick={handleImprimirRelatorioQuinzena}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-800 font-semibold text-xs rounded-xl border border-slate-200/80 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <i className="fa-solid fa-print text-slate-600"></i>
              <span>Relatório da Quinzena</span>
            </button>
          </div>
        </div>

        {/* Métricas do Ciclo */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/70">
            <div className="text-[11px] font-medium text-slate-500">Total da Equipe</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{statsCiclo.totalEquipe}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/60">
            <div className="text-[11px] font-medium text-indigo-800">Com Mentor Designado</div>
            <div className="text-xl font-bold text-indigo-950 tabular-nums mt-0.5">
              {statsCiclo.comMentor}
              <span className="text-xs font-medium text-indigo-700/80 ml-1">/ {statsCiclo.totalEquipe}</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/60">
            <div className="text-[11px] font-medium text-emerald-800">Realizadas ({quinzenaFiltro}ª Q)</div>
            <div className="text-xl font-bold text-emerald-950 tabular-nums mt-0.5">{statsCiclo.realizadas}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/60">
            <div className="text-[11px] font-medium text-amber-800">Pendentes ({quinzenaFiltro}ª Q)</div>
            <div className="text-xl font-bold text-amber-950 tabular-nums mt-0.5">{statsCiclo.pendentes}</div>
          </div>
        </div>
      </div>

      {/* Visão rápida por Gestor Mentor */}
      {resumoPorMentor.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-2">
              <i className="fa-solid fa-user-tie text-indigo-600"></i>
              <span>Distribuição por Gestor Mentor (clique para filtrar)</span>
            </span>
            {mentorFiltroId !== 'TODOS' && (
              <button
                type="button"
                onClick={() => setMentorFiltroId('TODOS')}
                className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                Mostrar todos os mentores
              </button>
            )}
          </div>

          <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setMentorFiltroId(mentorFiltroId === 'SEM_MENTOR' ? 'TODOS' : 'SEM_MENTOR')}
              className={`min-w-[165px] p-3 rounded-xl border text-left transition-colors cursor-pointer shrink-0 ${
                mentorFiltroId === 'SEM_MENTOR'
                  ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-300'
                  : 'bg-slate-50/80 border-slate-200/80 hover:bg-slate-100'
              }`}
            >
              <div className="text-xs font-semibold text-slate-800 truncate">Sem Mentor</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Aguardando designação</div>
              <div className="text-base font-bold text-amber-700 tabular-nums mt-1.5">
                {Math.max(0, statsCiclo.totalEquipe - statsCiclo.comMentor)} funcionário(s)
              </div>
            </button>

            {resumoPorMentor.map((item) => {
              const ativo = mentorFiltroId === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMentorFiltroId(ativo ? 'TODOS' : item.key)}
                  className={`min-w-[195px] p-3 rounded-xl border text-left transition-colors cursor-pointer shrink-0 ${
                    ativo
                      ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-300'
                      : 'bg-white border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 truncate">{item.mentor.nome}</div>
                  <div className="text-[11px] text-indigo-600 font-medium truncate">
                    {item.mentor.cargo || item.mentor.nivel || 'Gestor'}
                  </div>
                  <div className="flex items-center justify-between text-[11px] mt-1.5 tabular-nums">
                    <span className="font-semibold text-slate-700">{item.totalMentorados} mentorado(s)</span>
                    <span className="font-bold text-emerald-700">{item.realizadas} ok</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Barra de Filtros + Designação em Lote */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar funcionário, cargo, disciplina ou mentor..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'TODOS', label: 'Todos' },
              { id: 'PENDENTES', label: `Pendentes (${quinzenaFiltro}ª Q)` },
              { id: 'REALIZADAS', label: `Realizadas (${quinzenaFiltro}ª Q)` }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFiltro(f.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  statusFiltro === f.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Barra de Designação em Lote */}
        {!isSomenteLeitura && podeDesignarMentor && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  listaFiltrada.forEach((p) => {
                    next[getProfKey(p)] = true;
                  });
                  setSelecionadosLote(next);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
              >
                Marcar todos ({listaFiltrada.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  listaFiltrada.forEach((p) => {
                    if (!p.mentorId && !p.mentorNome) next[getProfKey(p)] = true;
                  });
                  setSelecionadosLote(next);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
              >
                Marcar sem mentor
              </button>
              {qtdSelecionadosLote > 0 && (
                <button
                  type="button"
                  onClick={() => setSelecionadosLote({})}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Limpar ({qtdSelecionadosLote})
                </button>
              )}
            </div>

            {qtdSelecionadosLote > 0 && (
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <select
                  value={mentorLoteId}
                  onChange={(e) => setMentorLoteId(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="">-- Remover mentor (deixar sem mentor) --</option>
                  {mentores.map((m) => (
                    <option key={m.id || m.email} value={m.id || m.email}>
                      Designar para: {m.nome} ({m.cargo || m.nivel})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={aplicandoLote}
                  onClick={handleExecutarLote}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <i className={`fa-solid ${aplicandoLote ? 'fa-spinner animate-spin' : 'fa-users-gear'}`}></i>
                  <span>Aplicar a {qtdSelecionadosLote} selecionado(s)</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lista de Funcionários, Mentor Designado e Status da Quinzena */}
      {listaFiltrada.length === 0 ? (
        <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-200/80 text-xs">
          Nenhum funcionário corresponde aos filtros selecionados neste ciclo.
        </div>
      ) : (
        <div className="space-y-2.5">
          {listaFiltrada.map((prof) => {
            const pKey = getProfKey(prof);
            const fotoValida = validarFotoDossieDataUrl(prof.foto);
            const mentorias = getMentoriasProf(prof);
            const ultimaMentoria = mentorias[0] || null;
            const statusAtual = ultimaMentoria
              ? ultimaMentoria.mentoriaMetadata?.statusMentoria || 'Realizada'
              : 'Pendente';
            const isRealizada = statusAtual === 'Realizada';
            const mentorAtualId =
              String(prof.mentorId || '') ||
              String(
                mentores.find(
                  (m) =>
                    prof.mentorEmail &&
                    String(m.email || '').toLowerCase() === String(prof.mentorEmail).toLowerCase()
                )?.id || ''
              );
            const salvandoEste = salvandoMentorKey === pKey;

            return (
              <div
                key={pKey}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_2px_15px_-3px_rgba(15,23,42,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                {/* Coluna 1: Checkbox + Foto + Nome */}
                <div className="flex items-center gap-3 min-w-0 lg:w-[30%]">
                  {!isSomenteLeitura && podeDesignarMentor && (
                    <input
                      type="checkbox"
                      checked={Boolean(selecionadosLote[pKey])}
                      onChange={(e) =>
                        setSelecionadosLote((prev) => ({
                          ...prev,
                          [pKey]: e.target.checked
                        }))
                      }
                      className="w-4 h-4 rounded accent-indigo-600 cursor-pointer shrink-0"
                      aria-label={`Selecionar ${prof.nome}`}
                    />
                  )}
                  <div className="w-11 h-12 rounded-xl bg-indigo-500/10 text-indigo-700 border border-slate-200/80 overflow-hidden flex items-center justify-center font-bold text-xs shrink-0">
                    {fotoValida ? (
                      <img
                        src={fotoValida}
                        alt={prof.nome}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span>{getIniciais(prof.nome)}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{prof.nome}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {prof.cargo || prof.nivel || 'Professor'} &middot; {prof.disciplina || 'Geral'}
                    </div>
                  </div>
                </div>

                {/* Coluna 2: Designação do Mentor */}
                <div className="lg:w-[28%]">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Gestor Mentor Designado
                  </label>
                  {!isSomenteLeitura && podeDesignarMentor ? (
                    <div className="flex items-center gap-2">
                      <select
                        value={mentorAtualId}
                        disabled={salvandoEste}
                        onChange={(e) => handleTrocarMentorIndividual(prof, e.target.value)}
                        className="w-full p-2 bg-slate-50/90 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 cursor-pointer disabled:opacity-60"
                      >
                        <option value="">-- Sem mentor designado --</option>
                        {mentores.map((m) => (
                          <option key={m.id || m.email} value={m.id || m.email}>
                            {m.nome} ({m.cargo || m.nivel})
                          </option>
                        ))}
                      </select>
                      {salvandoEste && (
                        <i className="fa-solid fa-spinner animate-spin text-indigo-600 text-xs shrink-0"></i>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-slate-700">
                      {prof.mentorNome || 'Não designado'}
                    </div>
                  )}
                </div>

                {/* Coluna 3: Status da Quinzena */}
                <div className="lg:w-[22%] min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                        isRealizada
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                          : ultimaMentoria
                          ? 'bg-indigo-50 text-indigo-800 border-indigo-200/80'
                          : 'bg-amber-50 text-amber-800 border-amber-200/80'
                      }`}
                    >
                      <i
                        className={`fa-solid mr-1.5 ${
                          isRealizada ? 'fa-circle-check' : ultimaMentoria ? 'fa-calendar-check' : 'fa-clock'
                        }`}
                      ></i>
                      {statusAtual}
                    </span>
                    {ultimaMentoria?.dataOcorrencia && (
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {ultimaMentoria.dataOcorrencia}
                      </span>
                    )}
                  </div>
                  {ultimaMentoria ? (
                    <p className="text-[11px] text-slate-600 truncate mt-1" title={ultimaMentoria.titulo}>
                      {ultimaMentoria.titulo}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-1">
                      Sem encontro registrado na {quinzenaFiltro}ª Q de {mesLabel}/{anoFiltro}
                    </p>
                  )}
                </div>

                {/* Coluna 4: Ações */}
                <div className="flex items-center gap-2 lg:justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => onAbrirDossie(prof)}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Dossiê
                  </button>

                  {!isSomenteLeitura && (
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirNovaMentoria(prof, {
                          ano: anoFiltro,
                          mes: mesFiltro,
                          quinzena: quinzenaFiltro,
                          mentorId: mentorAtualId
                        })
                      }
                      className={`px-3.5 py-2 font-semibold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        isRealizada
                          ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200/70'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      <i className="fa-solid fa-handshake-angle text-[11px]"></i>
                      <span>{isRealizada ? 'Nova Mentoria' : 'Registrar Mentoria'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

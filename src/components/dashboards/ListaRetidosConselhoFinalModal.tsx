import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getAuthHeaders } from '../../lib/auth';
import { obterAnoLetivoVigente } from '../../modules/anoLetivoHelper';

export interface EstudanteRetidoConselhoFinal {
  ra: string;
  nome: string;
  turmaOrigem: string;
  segmento: string;
  tutor: string;
  resultadoFinal: 'REPROVADO_NOTA' | 'REPROVADO_FALTA' | 'REPROVADO_AMBOS';
  resultadoFinalLabel: string;
  motivoCurto: string;
  turmaAnoSeguinte: string;
  parecer: string;
  frequencia: string;
  mediaGlobal: number | null;
  disciplinasVermelhas: string[];
  statusAtual: string;
  atualizadoPor: string;
  atualizadoEm: string;
  possuiDossie: boolean;
}

interface ResumoTurmaRetidos {
  turma: string;
  total: number;
  porNota: number;
  porFalta: number;
  porAmbos: number;
}

interface RespostaRetidosApi {
  sucesso: boolean;
  anoLetivo: number;
  anoLetivoVigente: number;
  anosDisponiveis: number[];
  totalTurmasConselhoFinal: number;
  totalComDecisaoFinal: number;
  totalAprovadosFinal: number;
  totalTransferidosFinal: number;
  totalPendentesFinal: number;
  resumo: {
    totalRetidos: number;
    porNota: number;
    porFalta: number;
    porAmbos: number;
    porTurma: ResumoTurmaRetidos[];
  };
  retidos: EstudanteRetidoConselhoFinal[];
}

interface ListaRetidosConselhoFinalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAbrirDossie: (ra: string) => void;
}

type FiltroMotivo = 'TODOS' | 'REPROVADO_NOTA' | 'REPROVADO_FALTA' | 'REPROVADO_AMBOS';

function escapeHtml(val: unknown): string {
  return String(val ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

export default function ListaRetidosConselhoFinalModal({
  isOpen,
  onClose,
  onAbrirDossie
}: ListaRetidosConselhoFinalModalProps) {
  const [anoSelecionado, setAnoSelecionado] = useState<number>(() => obterAnoLetivoVigente());
  const [dados, setDados] = useState<RespostaRetidosApi | null>(null);
  const [carregando, setCarregando] = useState<boolean>(false);
  const [erro, setErro] = useState<string>('');
  const [filtroMotivo, setFiltroMotivo] = useState<FiltroMotivo>('TODOS');
  const [filtroTurma, setFiltroTurma] = useState<string>('TODAS');
  const [busca, setBusca] = useState<string>('');
  const [copiado, setCopiado] = useState<boolean>(false);

  const carregarLista = useCallback(async (anoAlvo: number) => {
    setCarregando(true);
    setErro('');
    try {
      const res = await fetch(`/api/bi/retidos-conselho-final?anoLetivo=${encodeURIComponent(String(anoAlvo))}`, {
        method: 'GET',
        headers: getAuthHeaders()
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.sucesso) {
        throw new Error(json?.error || `Falha HTTP ${res.status} ao carregar retidos.`);
      }
      setDados(json as RespostaRetidosApi);
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível consultar os conselhos finais.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    carregarLista(anoSelecionado);
  }, [isOpen, anoSelecionado, carregarLista]);

  useEffect(() => {
    if (!isOpen) return;
    const onDbChange = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const col = String(detail.canonicalCollection || detail.collection || '');
      if (col === 'conselhos_bimestre' || col === 'alunos') {
        carregarLista(anoSelecionado);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('database-collection-changed', onDbChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('database-collection-changed', onDbChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, anoSelecionado, carregarLista, onClose]);

  const turmasDisponiveis = useMemo(() => {
    return (dados?.resumo?.porTurma || []).map((t) => t.turma);
  }, [dados]);

  const retidosFiltrados = useMemo(() => {
    const lista = dados?.retidos || [];
    const termo = busca.trim().toLowerCase();
    return lista.filter((item) => {
      if (filtroMotivo !== 'TODOS' && item.resultadoFinal !== filtroMotivo) return false;
      if (filtroTurma !== 'TODAS' && item.turmaOrigem !== filtroTurma) return false;
      if (termo) {
        const alvo = `${item.nome} ${item.ra} ${item.turmaOrigem} ${item.turmaAnoSeguinte} ${item.parecer}`.toLowerCase();
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
  }, [dados, filtroMotivo, filtroTurma, busca]);

  if (!isOpen) return null;

  const anosDisponiveis = dados?.anosDisponiveis?.length
    ? dados.anosDisponiveis
    : [anoSelecionado];

  const notifyToast = (msg: string, tipo: 'success' | 'warning' | 'info' | 'error' = 'info') => {
    const fn = (window as any).showToast;
    if (typeof fn === 'function') fn(msg, tipo, 3500);
  };

  const exportarCsv = () => {
    if (retidosFiltrados.length === 0) {
      notifyToast('Não há estudantes retidos na lista atual para exportar.', 'warning');
      return;
    }
    const headers = [
      'Ano_Letivo',
      'Turma_Origem',
      'Segmento',
      'RA',
      'Estudante',
      'Motivo_Retencao',
      'Classificacao_Conselho_Final',
      'Turma_Ano_Seguinte',
      'Frequencia_Anual',
      'Disciplinas_Abaixo_5',
      'Tutor_PEI',
      'Parecer_Conselho_Final',
      'Atualizado_Por'
    ];
    const linhas = retidosFiltrados.map((r) => [
      dados?.anoLetivo || anoSelecionado,
      `"${r.turmaOrigem.replace(/"/g, '""')}"`,
      `"${r.segmento.replace(/"/g, '""')}"`,
      r.ra,
      `"${r.nome.replace(/"/g, '""')}"`,
      `"${r.motivoCurto}"`,
      `"${r.resultadoFinalLabel.replace(/"/g, '""')}"`,
      `"${(r.turmaAnoSeguinte || 'A definir').replace(/"/g, '""')}"`,
      `"${r.frequencia}"`,
      `"${r.disciplinasVermelhas.join(', ').replace(/"/g, '""')}"`,
      `"${r.tutor.replace(/"/g, '""')}"`,
      `"${r.parecer.replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`,
      `"${r.atualizadoPor.replace(/"/g, '""')}"`
    ]);

    const csv = '\uFEFF' + [headers.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `retidos_conselho_final_${dados?.anoLetivo || anoSelecionado}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notifyToast(`CSV gerado com ${retidosFiltrados.length} estudante(s) retido(s).`, 'success');
  };

  const copiarListaTexto = async () => {
    if (retidosFiltrados.length === 0) {
      notifyToast('Não há estudantes retidos na lista atual para copiar.', 'warning');
      return;
    }
    const ano = dados?.anoLetivo || anoSelecionado;
    const porTurma = new Map<string, EstudanteRetidoConselhoFinal[]>();
    retidosFiltrados.forEach((r) => {
      const arr = porTurma.get(r.turmaOrigem) || [];
      arr.push(r);
      porTurma.set(r.turmaOrigem, arr);
    });

    const linhas: string[] = [
      `LISTA DE ESTUDANTES RETIDOS — CONSELHO FINAL ${ano}`,
      `EE Prof. Clóvis de Lucca · Total: ${retidosFiltrados.length} estudante(s)`,
      ''
    ];
    porTurma.forEach((alunosTurma, turma) => {
      linhas.push(`${turma} (${alunosTurma.length})`);
      alunosTurma.forEach((al, idx) => {
        const raTxt = al.ra ? `RA ${al.ra}` : 'S/ RA';
        const destTxt = al.turmaAnoSeguinte ? ` · Destino: ${al.turmaAnoSeguinte}` : '';
        linhas.push(`  ${idx + 1}. ${al.nome} (${raTxt}) — ${al.resultadoFinalLabel}${destTxt}`);
      });
      linhas.push('');
    });

    try {
      await navigator.clipboard.writeText(linhas.join('\n').trim());
      setCopiado(true);
      notifyToast('Lista de retidos copiada para a área de transferência.', 'success');
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      notifyToast('Não foi possível copiar automaticamente.', 'warning');
    }
  };

  const imprimirListaPdf = () => {
    if (retidosFiltrados.length === 0) {
      notifyToast('Não há estudantes retidos na lista atual para imprimir.', 'warning');
      return;
    }

    const ano = dados?.anoLetivo || anoSelecionado;
    const dataExtenso = new Date().toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
    const qtdNota = retidosFiltrados.filter((r) => r.resultadoFinal === 'REPROVADO_NOTA').length;
    const qtdFalta = retidosFiltrados.filter((r) => r.resultadoFinal === 'REPROVADO_FALTA').length;
    const qtdAmbos = retidosFiltrados.filter((r) => r.resultadoFinal === 'REPROVADO_AMBOS').length;

    const linhasHtml = retidosFiltrados
      .map(
        (r, i) => `
        <tr>
          <td class="center mono">${i + 1}</td>
          <td><strong>${escapeHtml(r.turmaOrigem)}</strong></td>
          <td>
            <div class="nome">${escapeHtml(r.nome)}</div>
            <div class="sub">RA: ${escapeHtml(r.ra || '—')}${r.tutor && r.tutor !== 'Sem Tutor' && r.tutor !== '—' ? ` · Tutor: ${escapeHtml(r.tutor)}` : ''}</div>
          </td>
          <td><strong>${escapeHtml(r.motivoCurto)}</strong><div class="sub">${escapeHtml(r.resultadoFinalLabel)}</div></td>
          <td class="center mono">${escapeHtml(r.frequencia || '—')}</td>
          <td>${escapeHtml(r.turmaAnoSeguinte || 'A definir')}</td>
          <td>${escapeHtml(r.parecer || (r.disciplinasVermelhas.length > 0 ? `Disc. < 5,0: ${r.disciplinasVermelhas.slice(0, 4).join(', ')}` : '—'))}</td>
        </tr>`
      )
      .join('');

    const htmlDoc = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Lista de Retidos - Conselho Final ${ano} - EE Prof. Clóvis de Lucca</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; font-size: 10.5px; line-height: 1.35; margin: 0; }
    .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
    .header h1 { font-size: 13px; margin: 0; text-transform: uppercase; letter-spacing: 0.4px; }
    .header p { font-size: 10px; margin: 2px 0 0; color: #475569; }
    .resumo { display: flex; justify-content: space-between; gap: 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; font-size: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-size: 8.5px; text-transform: uppercase; font-weight: 700; color: #334155; }
    .center { text-align: center; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .nome { font-weight: 700; color: #0f172a; }
    .sub { font-size: 8.5px; color: #64748b; margin-top: 1px; }
    .footer { margin-top: 14px; border-top: 1px solid #e2e8f0; padding-top: 6px; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <h1>Governo do Estado de São Paulo · Secretaria da Educação</h1>
    <p>EE Prof. Clóvis de Lucca · Programa Ensino Integral (PEI)</p>
    <p><strong>LISTA OFICIAL DE ESTUDANTES RETIDOS — CONSELHO FINAL ${ano}</strong></p>
  </div>
  <div class="resumo">
    <div><strong>Total de Retidos:</strong> ${retidosFiltrados.length}</div>
    <div><strong>Por Rendimento:</strong> ${qtdNota}</div>
    <div><strong>Por Faltas:</strong> ${qtdFalta}</div>
    <div><strong>Nota e Faltas:</strong> ${qtdAmbos}</div>
    <div><strong>Filtro Turma:</strong> ${escapeHtml(filtroTurma === 'TODAS' ? 'Todas' : filtroTurma)}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="center" style="width: 26px;">#</th>
        <th style="width: 68px;">Turma</th>
        <th style="width: 195px;">Estudante · RA</th>
        <th style="width: 118px;">Motivo (Conselho)</th>
        <th class="center" style="width: 56px;">Freq.</th>
        <th style="width: 78px;">Ano Seguinte</th>
        <th>Parecer / Disciplinas Críticas</th>
      </tr>
    </thead>
    <tbody>${linhasHtml}</tbody>
  </table>
  <div class="footer">
    <span>Base: Conselhos Finais ${ano} (${dados?.totalTurmasConselhoFinal || 0} turma(s) registrada(s))</span>
    <span>Emitido em ${escapeHtml(dataExtenso)}</span>
  </div>
</body>
</html>`;

    let iframe = document.getElementById('clovis-print-frame-retidos-cf') as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'clovis-print-frame-retidos-cf';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
    }
    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (frameDoc) {
      frameDoc.open();
      frameDoc.write(htmlDoc);
      frameDoc.close();
      iframe.contentWindow?.focus();
      setTimeout(() => iframe?.contentWindow?.print(), 300);
    } else {
      window.print();
    }
  };

  const estiloMotivo = (code: EstudanteRetidoConselhoFinal['resultadoFinal']) => {
    if (code === 'REPROVADO_AMBOS') return 'text-rose-800 font-bold';
    if (code === 'REPROVADO_FALTA') return 'text-red-700 font-semibold';
    return 'text-amber-800 font-semibold';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 print:hidden"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-6xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho do Modal */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-clipboard-list text-rose-700 text-base"></i>
              <h3 className="text-base font-bold text-slate-900 truncate">
                Lista de Estudantes Retidos · Conselhos Finais ({dados?.anoLetivo || anoSelecionado})
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Consolidado oficial das decisões de retenção registradas nos Conselhos Finais
              {dados
                ? ` · ${dados.totalTurmasConselhoFinal} turma(s) com Conselho Final · ${dados.totalComDecisaoFinal} estudante(s) deliberado(s)`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={anoSelecionado}
              onChange={(e) => {
                setAnoSelecionado(Number(e.target.value));
                setFiltroTurma('TODAS');
                setFiltroMotivo('TODOS');
              }}
              aria-label="Selecionar ano letivo dos conselhos finais"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none"
            >
              {anosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>
                  Ano Letivo {ano}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => carregarLista(anoSelecionado)}
              disabled={carregando}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-50"
              title="Atualizar dados dos Conselhos Finais"
            >
              <i className={`fa-solid fa-arrows-rotate ${carregando ? 'animate-spin' : ''}`}></i>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer"
              aria-label="Fechar janela"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        {/* Faixa de KPIs Clicáveis */}
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50 shrink-0">
          <button
            type="button"
            onClick={() => setFiltroMotivo('TODOS')}
            className={`px-4 py-3 text-left transition cursor-pointer ${
              filtroMotivo === 'TODOS' ? 'bg-rose-50/80' : 'hover:bg-white'
            }`}
          >
            <span className="block text-[11px] font-semibold text-rose-800">Total de Retidos</span>
            <span className="block text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
              {dados?.resumo.totalRetidos ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFiltroMotivo('REPROVADO_NOTA')}
            className={`px-4 py-3 text-left transition cursor-pointer ${
              filtroMotivo === 'REPROVADO_NOTA' ? 'bg-amber-50/80' : 'hover:bg-white'
            }`}
          >
            <span className="block text-[11px] font-semibold text-slate-700">Por Rendimento</span>
            <span className="block text-xl font-bold font-mono tabular-nums text-amber-800 mt-0.5">
              {dados?.resumo.porNota ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFiltroMotivo('REPROVADO_FALTA')}
            className={`px-4 py-3 text-left transition cursor-pointer ${
              filtroMotivo === 'REPROVADO_FALTA' ? 'bg-red-50/80' : 'hover:bg-white'
            }`}
          >
            <span className="block text-[11px] font-semibold text-slate-700">Por Faltas</span>
            <span className="block text-xl font-bold font-mono tabular-nums text-red-700 mt-0.5">
              {dados?.resumo.porFalta ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFiltroMotivo('REPROVADO_AMBOS')}
            className={`px-4 py-3 text-left transition cursor-pointer ${
              filtroMotivo === 'REPROVADO_AMBOS' ? 'bg-rose-50/80' : 'hover:bg-white'
            }`}
          >
            <span className="block text-[11px] font-semibold text-slate-700">Nota e Faltas</span>
            <span className="block text-xl font-bold font-mono tabular-nums text-rose-800 mt-0.5">
              {dados?.resumo.porAmbos ?? 0}
            </span>
          </button>

          <div className="px-4 py-3 col-span-2 sm:col-span-1">
            <span className="block text-[11px] font-semibold text-slate-600">Turmas c/ Retidos</span>
            <span className="block text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {dados?.resumo.porTurma?.length ?? 0}
            </span>
          </div>
        </div>

        {/* Barra de Filtros + Exportação */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtroTurma}
              onChange={(e) => setFiltroTurma(e.target.value)}
              aria-label="Filtrar por turma"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none"
            >
              <option value="TODAS">Todas as Turmas ({turmasDisponiveis.length})</option>
              {dados?.resumo.porTurma.map((t) => (
                <option key={t.turma} value={t.turma}>
                  {t.turma} ({t.total})
                </option>
              ))}
            </select>

            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar estudante, RA ou parecer..."
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none focus:border-slate-500 w-56 sm:w-64"
            />

            {(filtroMotivo !== 'TODOS' || filtroTurma !== 'TODAS' || busca.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setFiltroMotivo('TODOS');
                  setFiltroTurma('TODAS');
                  setBusca('');
                }}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copiarListaTexto}
              disabled={retidosFiltrados.length === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
            >
              <i className={`fa-solid ${copiado ? 'fa-check text-emerald-600' : 'fa-copy text-slate-500'} text-[11px]`}></i>
              <span>{copiado ? 'Copiado' : 'Copiar Lista'}</span>
            </button>

            <button
              type="button"
              onClick={exportarCsv}
              disabled={retidosFiltrados.length === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
            >
              <i className="fa-solid fa-file-csv text-emerald-700 text-[11px]"></i>
              <span>Exportar CSV ({retidosFiltrados.length})</span>
            </button>

            <button
              type="button"
              onClick={imprimirListaPdf}
              disabled={retidosFiltrados.length === 0}
              className="px-3 py-1.5 rounded-lg bg-[#1d2b4f] hover:bg-blue-900 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
            >
              <i className="fa-solid fa-print text-[11px]"></i>
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </div>

        {/* Corpo / Tabela */}
        <div className="flex-1 overflow-auto">
          {carregando ? (
            <div className="py-16 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <i className="fa-solid fa-spinner animate-spin text-xl text-slate-400"></i>
              <span>Consolidando decisões dos Conselhos Finais de {anoSelecionado}...</span>
            </div>
          ) : erro ? (
            <div className="m-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
              <div>
                <strong className="block font-bold">Não foi possível carregar a lista</strong>
                <span className="mt-0.5 block">{erro}</span>
              </div>
              <button
                type="button"
                onClick={() => carregarLista(anoSelecionado)}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold cursor-pointer shrink-0"
              >
                Tentar novamente
              </button>
            </div>
          ) : retidosFiltrados.length === 0 ? (
            <div className="py-14 px-6 text-center max-w-lg mx-auto">
              {dados && dados.totalComDecisaoFinal === 0 && dados.totalTurmasConselhoFinal === 0 ? (
                <>
                  <i className="fa-regular fa-folder-open text-3xl text-slate-300 mb-3 block"></i>
                  <h4 className="text-sm font-bold text-slate-800">
                    Nenhum Conselho Final registrado para {dados.anoLetivo}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    As retenções aparecem aqui automaticamente assim que as decisões forem salvas na aba{' '}
                    <strong>Conselho Final</strong> do módulo <strong>Especial · Conselho de Bimestre</strong>.
                  </p>
                </>
              ) : dados && dados.resumo.totalRetidos === 0 ? (
                <>
                  <i className="fa-solid fa-circle-check text-3xl text-emerald-500 mb-3 block"></i>
                  <h4 className="text-sm font-bold text-slate-800">
                    Nenhum estudante retido nos Conselhos Finais de {dados.anoLetivo}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Foram analisadas {dados.totalComDecisaoFinal} deliberação(ões) final(is) em{' '}
                    {dados.totalTurmasConselhoFinal} turma(s) ({dados.totalAprovadosFinal} aprovado(s)
                    {dados.totalPendentesFinal > 0 ? ` · ${dados.totalPendentesFinal} ainda pendente(s)` : ''}).
                  </p>
                </>
              ) : (
                <>
                  <i className="fa-solid fa-filter-circle-xmark text-2xl text-slate-300 mb-2 block"></i>
                  <h4 className="text-sm font-bold text-slate-800">
                    Nenhum estudante retido corresponde aos filtros aplicados
                  </h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Ajuste a turma, o motivo ou o termo de busca para visualizar todos os {dados?.resumo.totalRetidos || 0} retidos.
                  </p>
                </>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-white z-10 shadow-[inset_0_-1px_0_0_#e2e8f0]">
                <tr className="text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Turma</th>
                  <th className="py-3 px-3">Estudante · RA</th>
                  <th className="py-3 px-3">Motivo (Conselho Final)</th>
                  <th className="py-3 px-3 text-right">Freq.</th>
                  <th className="py-3 px-3">Ano Seguinte</th>
                  <th className="py-3 px-3">Parecer / Disciplinas</th>
                  <th className="py-3 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {retidosFiltrados.map((item, idx) => (
                  <tr
                    key={`${item.turmaOrigem}-${item.ra || item.nome}-${idx}`}
                    className="hover:bg-slate-50 transition"
                  >
                    <td className="py-3 px-4 whitespace-nowrap font-bold text-slate-800">
                      <div>{item.turmaOrigem}</div>
                      <div className="text-[10px] font-normal text-slate-400">{item.segmento}</div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{item.nome}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        RA {item.ra || '—'}
                        {item.tutor && item.tutor !== 'Sem Tutor' && item.tutor !== '—' ? (
                          <span className="font-sans"> · Tutor: {item.tutor}</span>
                        ) : null}
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className={estiloMotivo(item.resultadoFinal)}>{item.motivoCurto}</div>
                      <div className="text-[11px] text-slate-500">{item.resultadoFinalLabel}</div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-slate-800">
                      {item.frequencia || '—'}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-slate-700 font-medium">
                      {item.turmaAnoSeguinte || <span className="text-slate-400">A definir</span>}
                    </td>

                    <td className="py-3 px-3 max-w-[280px]">
                      {item.parecer ? (
                        <p className="text-slate-700 line-clamp-2 leading-snug" title={item.parecer}>
                          {item.parecer}
                        </p>
                      ) : item.disciplinasVermelhas.length > 0 ? (
                        <p
                          className="text-[11px] text-rose-700 line-clamp-2"
                          title={item.disciplinasVermelhas.join(', ')}
                        >
                          {item.disciplinasVermelhas.slice(0, 4).join(' · ')}
                          {item.disciplinasVermelhas.length > 4
                            ? ` +${item.disciplinasVermelhas.length - 4}`
                            : ''}
                        </p>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {item.possuiDossie ? (
                        <button
                          type="button"
                          onClick={() => onAbrirDossie(item.ra)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold transition cursor-pointer"
                        >
                          Dossiê
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Rodapé Informativo */}
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0">
          <span>
            Exibindo <strong className="text-slate-800">{retidosFiltrados.length}</strong> de{' '}
            <strong className="text-slate-800">{dados?.resumo.totalRetidos ?? 0}</strong> estudante(s) retido(s)
            {dados && dados.totalPendentesFinal > 0
              ? ` · ${dados.totalPendentesFinal} estudante(s) ainda pendente(s) no Conselho Final`
              : ''}
          </span>
          <span>Fonte: Conselhos Finais salvos + histórico do dossiê</span>
        </div>
      </div>
    </div>
  );
}

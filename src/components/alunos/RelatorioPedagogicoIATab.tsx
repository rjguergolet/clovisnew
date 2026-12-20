import React, { useState, useEffect } from 'react';
import { getAuthHeaders } from '../../lib/auth';
import { showToast } from '../../modules/modernRuntimeBridge';
import { AlunoDoc, isFlagSim, obterTutorAno } from './types';

interface ResumoLeituraIA {
  ocorrenciasLidas: number;
  buscaAtivaLida: number;
  atasLidas: number;
  possuiBoletim: boolean;
  possuiAee: boolean;
}

interface RelatorioPedagogicoIATabProps {
  aluno: AlunoDoc;
  anoVigente: number;
  ocorrenciasCount: number;
  buscaAtivaCount: number;
  isReadOnly: boolean;
  onSalvarNoHistorico: (relatorioTexto: string, finalidade: string) => Promise<void>;
}

const FINALIDADES = [
  'Relatório Pedagógico Completo',
  'Devolutiva para Família / Reunião',
  'Conselho de Classe / PEI',
  'Encaminhamento à Rede (Saúde / AEE / Conselho Tutelar)'
];

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function RelatorioPedagogicoIATab({
  aluno,
  anoVigente,
  ocorrenciasCount,
  buscaAtivaCount,
  isReadOnly,
  onSalvarNoHistorico
}: RelatorioPedagogicoIATabProps) {
  const [observacoesEquipe, setObservacoesEquipe] = useState('');
  const [perfilEstudante, setPerfilEstudante] = useState('');
  const [diagnosticoInfo, setDiagnosticoInfo] = useState('');
  const [finalidade, setFinalidade] = useState(FINALIDADES[0]);
  const [incluirHistoricoAnterior, setIncluirHistoricoAnterior] = useState(true);

  const [gerando, setGerando] = useState(false);
  const [salvandoHistorico, setSalvandoHistorico] = useState(false);
  const [salvoComSucesso, setSalvoComSucesso] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [relatorioTexto, setRelatorioTexto] = useState('');
  const [resumoLeitura, setResumoLeitura] = useState<ResumoLeituraIA | null>(null);
  const [geradoEm, setGeradoEm] = useState<string | null>(null);

  // Reinicia rascunho ao trocar de aluno no dossiê
  useEffect(() => {
    setObservacoesEquipe(aluno.observacoes ? String(aluno.observacoes) : '');
    setPerfilEstudante('');
    setDiagnosticoInfo('');
    setFinalidade(FINALIDADES[0]);
    setIncluirHistoricoAnterior(true);
    setErro(null);
    setRelatorioTexto('');
    setResumoLeitura(null);
    setGeradoEm(null);
    setSalvoComSucesso(false);
  }, [aluno.ra]);

  const handleGerarRelatorio = async () => {
    setErro(null);
    setSalvoComSucesso(false);
    setGerando(true);
    try {
      const res = await fetch('/api/ai/relatorio-pedagogico-dossie', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders()
        },
        body: JSON.stringify({
          ra: aluno.ra,
          alunoCliente: {
            ra: aluno.ra,
            nome: aluno.nome,
            turma: aluno.turma,
            segmento: aluno.segmento,
            situacao: aluno.situacao || aluno.status,
            dataNascimento: aluno.dataNascimento,
            responsavel: aluno.responsavel,
            telefone: aluno.telefone,
            tutor: obterTutorAno(aluno, anoVigente),
            clubeJuvenil: aluno.clubeJuvenil || aluno.clube,
            eletiva: aluno.eletiva || aluno.eletivas,
            projetoVida: aluno.projetoVida || aluno.projeto_vida || aluno.pv,
            protagonismo: aluno.protagonismo,
            aee: isFlagSim(aluno.aee),
            recomposicao: isFlagSim(aluno.recomposicao),
            frequenciaAtual: aluno.frequenciaAtual ?? aluno.frequenciaSed ?? aluno.frequencia,
            observacoes: aluno.observacoes,
            boletim: aluno.boletim
          },
          observacoesEquipe: observacoesEquipe.trim(),
          perfilEstudante: perfilEstudante.trim(),
          diagnosticoInfo: diagnosticoInfo.trim(),
          finalidade,
          incluirHistoricoAnterior
        })
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          throw new Error('Sua sessão expirou. Faça login novamente para gerar o relatório.');
        }
        throw new Error(payload?.error || payload?.details || `Erro HTTP ${res.status}`);
      }

      const texto = String(payload?.relatorio || '').trim();
      if (!texto) {
        throw new Error('A IA retornou um relatório vazio. Tente novamente.');
      }

      setRelatorioTexto(texto);
      setResumoLeitura(payload?.resumoLeitura || null);
      setGeradoEm(payload?.geradoEm || new Date().toISOString());
      showToast('Relatório pedagógico gerado com sucesso!', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Não foi possível gerar o relatório pedagógico.';
      setErro(msg);
      showToast(msg, 'error');
    } finally {
      setGerando(false);
    }
  };

  const handleCopiar = async () => {
    if (!relatorioTexto.trim()) return;
    try {
      await navigator.clipboard.writeText(relatorioTexto);
      showToast('Relatório copiado para a área de transferência.', 'success');
    } catch {
      showToast('Não foi possível copiar automaticamente. Selecione o texto manualmente.', 'warning');
    }
  };

  const handleImprimir = () => {
    if (!relatorioTexto.trim()) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }

    const paragrafosHtml = relatorioTexto
      .split(/\n/)
      .map((linha) => {
        const l = linha.trim();
        if (!l) return '<div style="height:8px"></div>';
        const ehTitulo =
          /^\d+\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(l) ||
          /^CABEÇALHO|^ESCOLA ESTADUAL|^RELATÓRIO PEDAGÓGICO/i.test(l) ||
          (l === l.toUpperCase() && l.length > 6 && l.length < 110);
        if (ehTitulo) {
          return `<h3 style="margin:14px 0 6px;font-size:12pt;font-weight:700;color:#0f172a;">${escapeHtml(l)}</h3>`;
        }
        return `<p style="margin:0 0 6px;text-align:justify;line-height:1.55;font-size:11pt;color:#1e293b;">${escapeHtml(l)}</p>`;
      })
      .join('');

    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório Pedagógico - ${escapeHtml(aluno.nome)}</title>
  <style>
    @page { size: A4; margin: 18mm 18mm 20mm 18mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
    .header { border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 13pt; color: #1e3a8a; letter-spacing: 0.4px; }
    .header p { margin: 3px 0 0; font-size: 9.5pt; color: #475569; }
    .meta { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 10pt; }
  </style>
</head>
<body>
  <div class="header">
    <h1>ESCOLA ESTADUAL PROFESSOR CLÓVIS DE LUCCA — PEI (SEDUC/SP)</h1>
    <p>${escapeHtml(finalidade)} · Emitido em ${new Date().toLocaleDateString('pt-BR')}</p>
  </div>
  <div class="meta">
    <strong>Estudante:</strong> ${escapeHtml(aluno.nome)} &nbsp;|&nbsp;
    <strong>RA:</strong> ${escapeHtml(aluno.ra)} &nbsp;|&nbsp;
    <strong>Turma:</strong> ${escapeHtml(aluno.turma || '—')}
  </div>
  <div>${paragrafosHtml}</div>
</body>
</html>`);
    doc.close();

    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }, 250);
  };

  const handleSalvarHistorico = async () => {
    if (!relatorioTexto.trim() || isReadOnly) return;
    setSalvandoHistorico(true);
    try {
      await onSalvarNoHistorico(relatorioTexto.trim(), finalidade);
      setSalvoComSucesso(true);
    } finally {
      setSalvandoHistorico(false);
    }
  };

  const temAee = isFlagSim(aluno.aee);
  const temRecomposicao = isFlagSim(aluno.recomposicao);
  const tutorAtual = obterTutorAno(aluno, anoVigente);

  return (
    <div className="space-y-4">
      {/* Resumo do que a IA vai ler automaticamente do dossiê */}
      <div className="bg-gradient-to-br from-indigo-50 via-blue-50/70 to-slate-50 border border-indigo-200 rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <i className="fa-solid fa-wand-magic-sparkles text-base" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-900">
                Gerador de Relatório Pedagógico com IA
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Lê automaticamente todo o dossiê de <strong>{aluno.nome}</strong> (cadastro PEI, boletim, frequência, ocorrências, atrasos, tutorias, busca ativa, atas e AEE) e combina com o que você informar abaixo.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-indigo-200/70 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-700">
          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
            <i className="fa-solid fa-clipboard-list text-blue-600 mr-1" />
            {ocorrenciasCount} ocorrência(s)/registro(s)
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
            <i className="fa-solid fa-phone-volume text-emerald-600 mr-1" />
            {buscaAtivaCount} contato(s) Busca Ativa
          </span>
          {tutorAtual && (
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
              <i className="fa-solid fa-user-tie text-indigo-600 mr-1" />
              Tutor: {tutorAtual}
            </span>
          )}
          {temAee && (
            <span className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800 border border-purple-200">
              <i className="fa-solid fa-universal-access mr-1" />
              Público AEE
            </span>
          )}
          {temRecomposicao && (
            <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-200">
              <i className="fa-solid fa-book-open-reader mr-1" />
              Recomposição
            </span>
          )}
        </div>
      </div>

      {/* Caixinha perguntando o que a equipe sabe sobre o aluno */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h5 className="text-xs font-black uppercase tracking-wide text-slate-800">
              O que você sabe sobre o estudante para incluir no relatório?
            </h5>
            <p className="text-[11px] text-slate-500">
              Preencha os campos que desejar. A IA integrará suas anotações com todos os dados reais do dossiê.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={incluirHistoricoAnterior}
              onChange={(e) => setIncluirHistoricoAnterior(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-indigo-600"
            />
            Incluir histórico de anos anteriores
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              <i className="fa-solid fa-bullseye text-indigo-600 mr-1" />
              Finalidade do Relatório
            </label>
            <select
              value={finalidade}
              onChange={(e) => setFinalidade(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {FINALIDADES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 w-full">
              O relatório só é gerado quando você clicar no botão abaixo e pode ser editado livremente antes de imprimir ou salvar.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              <i className="fa-solid fa-eye text-blue-600 mr-1" />
              Observações Pedagógicas e Comportamentais
            </label>
            <textarea
              rows={3}
              value={observacoesEquipe}
              onChange={(e) => setObservacoesEquipe(e.target.value)}
              placeholder="Ex.: Participa bem das aulas práticas, tem facilidade em oralidade, apresenta distração em atividades longas, melhorou a pontualidade após conversa com a família..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                <i className="fa-solid fa-user-check text-emerald-600 mr-1" />
                Perfil do Estudante
              </label>
              <textarea
                rows={3}
                value={perfilEstudante}
                onChange={(e) => setPerfilEstudante(e.target.value)}
                placeholder="Ex.: Comunicativo, gosta de esportes e tecnologia, cria bom vínculo com colegas e professores, demonstra interesse no Clube Juvenil..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                <i className="fa-solid fa-notes-medical text-purple-600 mr-1" />
                Diagnóstico / Laudo / Necessidades Específicas
              </label>
              <textarea
                rows={3}
                value={diagnosticoInfo}
                onChange={(e) => setDiagnosticoInfo(e.target.value)}
                placeholder="Ex.: Possui laudo de TDAH / TEA / Dislexia, em investigação clínica, acompanhamento com psicólogo/fono, ou sem diagnóstico clínico (apenas atenção pedagógica)..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {erro && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-start gap-2">
            <i className="fa-solid fa-circle-exclamation mt-0.5 text-rose-600" />
            <span>{erro}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500">
            Os dados digitados aqui são combinados com todo o histórico do dossiê no momento da geração.
          </span>
          <button
            type="button"
            disabled={gerando}
            onClick={handleGerarRelatorio}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-black shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
          >
            {gerando ? (
              <>
                <i className="fa-solid fa-spinner fa-spin" />
                <span>Lendo dossiê e gerando relatório...</span>
              </>
            ) : (
              <>
                <i className="fa-solid fa-wand-magic-sparkles" />
                <span>{relatorioTexto ? 'Gerar Novo Relatório com IA' : 'Gerar Relatório Pedagógico com IA'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Área do Relatório Gerado */}
      {relatorioTexto && (
        <div className="bg-white border border-indigo-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-black flex items-center gap-1.5">
                <i className="fa-solid fa-file-lines text-indigo-300" />
                Relatório Pedagógico Gerado (Editável)
              </h5>
              {resumoLeitura && (
                <p className="text-[10px] text-slate-300 mt-0.5">
                  Lido do dossiê: {resumoLeitura.ocorrenciasLidas} ocorrência(s) · {resumoLeitura.buscaAtivaLida} contato(s) Busca Ativa · {resumoLeitura.atasLidas} ata(s)
                  {resumoLeitura.possuiBoletim ? ' · Boletim incluído' : ''}
                  {resumoLeitura.possuiAee ? ' · Documentos AEE incluídos' : ''}
                  {geradoEm ? ` · Gerado em ${new Date(geradoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopiar}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
              >
                <i className="fa-regular fa-copy" />
                Copiar
              </button>
              <button
                type="button"
                onClick={handleImprimir}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
              >
                <i className="fa-solid fa-print" />
                Imprimir / PDF
              </button>
              {!isReadOnly && (
                <button
                  type="button"
                  disabled={salvandoHistorico}
                  onClick={handleSalvarHistorico}
                  className={`px-2.5 py-1.5 rounded-lg text-white text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-60 ${
                    salvoComSucesso
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  <i className={salvandoHistorico ? 'fa-solid fa-spinner fa-spin' : salvoComSucesso ? 'fa-solid fa-check' : 'fa-solid fa-floppy-disk'} />
                  {salvandoHistorico ? 'Salvando...' : salvoComSucesso ? 'Salvo no Dossiê' : 'Salvar no Dossiê'}
                </button>
              )}
            </div>
          </div>

          <div className="p-4">
            <textarea
              rows={18}
              value={relatorioTexto}
              onChange={(e) => {
                setRelatorioTexto(e.target.value);
                if (salvoComSucesso) setSalvoComSucesso(false);
              }}
              className="w-full px-3.5 py-3 text-xs leading-relaxed font-sans text-slate-800 bg-slate-50/70 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}

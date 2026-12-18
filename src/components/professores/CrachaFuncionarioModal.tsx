import React, { useEffect, useMemo, useState } from 'react';
import { validarFotoDossieDataUrl } from '../../modules/alunoFotoHelper';
import { obterAnoLetivoVigente } from '../../modules/anoLetivoHelper';

export interface FuncionarioCrachaItem {
  id?: string;
  nome?: string;
  email?: string;
  cargo?: string;
  nivel?: string;
  disciplina?: string;
  telefone?: string;
  foto?: string | null;
  mentorNome?: string;
  mentorCargo?: string;
}

interface CrachaFuncionarioModalProps {
  open: boolean;
  onClose: () => void;
  professores: FuncionarioCrachaItem[];
  funcionarioInicial?: FuncionarioCrachaItem | null;
  onAbrirFoto?: (prof: FuncionarioCrachaItem) => void;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getIniciais(nome?: string): string {
  return String(nome || 'F')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'F';
}

function getCargoBadgeTheme(cargoRaw?: string): {
  accentHex: string;
  accentSoftHex: string;
  accentTextHex: string;
  labelCategoria: string;
} {
  const c = String(cargoRaw || '').toUpperCase();
  if (c.includes('DIRETOR') || c.includes('VICE') || c.includes('SENIOR') || c.includes('SÊNIOR') || /\bGOE\b/.test(c)) {
    return {
      accentHex: '#1e1b4b',
      accentSoftHex: '#eef2ff',
      accentTextHex: '#312e81',
      labelCategoria: 'GESTÃO ESCOLAR'
    };
  }
  if (c.includes('CGPG') || c.includes('PAAC') || c.includes('COORD')) {
    return {
      accentHex: '#0f766e',
      accentSoftHex: '#f0fdfa',
      accentTextHex: '#115e59',
      labelCategoria: 'COORDENAÇÃO PEDAGÓGICA'
    };
  }
  if (c.includes('SECRETAR') || c.includes('AOE')) {
    return {
      accentHex: '#0369a1',
      accentSoftHex: '#f0f9ff',
      accentTextHex: '#075985',
      labelCategoria: 'ADMINISTRAÇÃO & SECRETARIA'
    };
  }
  return {
    accentHex: '#1d4ed8',
    accentSoftHex: '#eff6ff',
    accentTextHex: '#1e40af',
    labelCategoria: 'CORPO DOCENTE PEI'
  };
}

function buildCrachaHtmlCard(
  prof: FuncionarioCrachaItem,
  opts: {
    logoUrl: string;
    anoCracha: string;
    mostrarEmail: boolean;
    mostrarMentor: boolean;
  }
): string {
  const fotoValida = validarFotoDossieDataUrl(prof.foto);
  const theme = getCargoBadgeTheme(prof.cargo || prof.nivel);
  const iniciais = escapeHtml(getIniciais(prof.nome));
  const nome = escapeHtml(prof.nome || 'Funcionário');
  const cargo = escapeHtml(prof.cargo || prof.nivel || 'Professor PEI');
  const disciplina = escapeHtml(prof.disciplina || 'Equipe Escolar');
  const email = escapeHtml(prof.email || '');
  const mentorNome = escapeHtml(prof.mentorNome || '');
  const codigoId = escapeHtml(
    (prof.id && !String(prof.id).startsWith('usr-')
      ? String(prof.id).slice(-6).toUpperCase()
      : String(prof.email || 'CLV').split('@')[0].slice(0, 8).toUpperCase()) || 'PEI'
  );

  return `
    <div class="cracha-card" style="--accent:${theme.accentHex}; --accent-soft:${theme.accentSoftHex}; --accent-text:${theme.accentTextHex};">
      <div class="cracha-furo"></div>
      <div class="cracha-topo">
        <img src="${escapeHtml(opts.logoUrl)}" alt="Brasão" class="cracha-logo" onerror="this.style.display='none'" />
        <div class="cracha-escola">
          <div class="cracha-escola-nome">EE PROF. CLÓVIS DE LUCCA</div>
          <div class="cracha-escola-sub">Programa Ensino Integral &bull; DE Leste 2</div>
        </div>
      </div>

      <div class="cracha-faixa-cat">${escapeHtml(theme.labelCategoria)}</div>

      <div class="cracha-foto-wrap">
        ${
          fotoValida
            ? `<img src="${fotoValida}" alt="Foto ${nome}" class="cracha-foto" />`
            : `<div class="cracha-iniciais">${iniciais}</div>`
        }
      </div>

      <div class="cracha-dados">
        <div class="cracha-nome">${nome}</div>
        <div class="cracha-cargo">${cargo}</div>
        <div class="cracha-disc">${disciplina}</div>
        ${opts.mostrarEmail && email ? `<div class="cracha-email">${email}</div>` : ''}
        ${
          opts.mostrarMentor && mentorNome
            ? `<div class="cracha-mentor"><span>Mentor:</span> ${mentorNome}</div>`
            : ''
        }
      </div>

      <div class="cracha-rodape">
        <span>ANO ${escapeHtml(opts.anoCracha)}</span>
        <span class="cracha-reg">ID ${codigoId}</span>
      </div>
    </div>
  `;
}

export default function CrachaFuncionarioModal({
  open,
  onClose,
  professores,
  funcionarioInicial = null,
  onAbrirFoto
}: CrachaFuncionarioModalProps) {
  const [modo, setModo] = useState<'single' | 'batch'>(funcionarioInicial ? 'single' : 'batch');
  const [busca, setBusca] = useState('');
  const [selecionadosMap, setSelecionadosMap] = useState<Record<string, boolean>>({});
  const [profSelecionadoId, setProfSelecionadoId] = useState<string>('');
  const [anoCracha, setAnoCracha] = useState<string>(() => String(obterAnoLetivoVigente() || new Date().getFullYear()));
  const [mostrarEmail, setMostrarEmail] = useState(true);
  const [mostrarMentor, setMostrarMentor] = useState(true);

  const logoUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/logo-clovis.svg';
    return localStorage.getItem('clovis_custom_logo') || '/logo-clovis.svg';
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (funcionarioInicial) {
      setModo('single');
      setProfSelecionadoId(String(funcionarioInicial.id || funcionarioInicial.email || ''));
    } else {
      setModo('batch');
      if (professores.length > 0) {
        setProfSelecionadoId(String(professores[0].id || professores[0].email || ''));
      }
      const initialMap: Record<string, boolean> = {};
      professores.forEach((p) => {
        const key = String(p.id || p.email || '');
        if (key && validarFotoDossieDataUrl(p.foto)) {
          initialMap[key] = true;
        }
      });
      // Se ninguém tiver foto ainda, seleciona todos inicialmente para agilizar impressão em lote
      if (Object.keys(initialMap).length === 0) {
        professores.forEach((p) => {
          const key = String(p.id || p.email || '');
          if (key) initialMap[key] = true;
        });
      }
      setSelecionadosMap(initialMap);
    }
    setBusca('');
  }, [open, funcionarioInicial, professores]);

  const getKey = (p: FuncionarioCrachaItem) => String(p.id || p.email || '');

  const profAtual = useMemo(() => {
    return (
      professores.find((p) => getKey(p) === profSelecionadoId) ||
      funcionarioInicial ||
      professores[0] ||
      null
    );
  }, [professores, profSelecionadoId, funcionarioInicial]);

  const listaFiltrada = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return professores;
    return professores.filter((p) => {
      const n = String(p.nome || '').toLowerCase();
      const c = String(p.cargo || p.nivel || '').toLowerCase();
      const d = String(p.disciplina || '').toLowerCase();
      return n.includes(q) || c.includes(q) || d.includes(q);
    });
  }, [professores, busca]);

  const selecionadosLote = useMemo(() => {
    return professores.filter((p) => Boolean(selecionadosMap[getKey(p)]));
  }, [professores, selecionadosMap]);

  if (!open) return null;

  const imprimirCrachas = (lista: FuncionarioCrachaItem[]) => {
    if (!lista || lista.length === 0) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Selecione ao menos um funcionário para gerar o crachá.', 'warning');
      }
      return;
    }

    const cardsHtml = lista
      .map((p) =>
        buildCrachaHtmlCard(p, {
          logoUrl,
          anoCracha: anoCracha || String(obterAnoLetivoVigente()),
          mostrarEmail,
          mostrarMentor
        })
      )
      .join('\n');

    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>Crachás Funcionais - EE Clóvis de Lucca</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            margin: 0;
            padding: 12px;
            font-family: 'Inter', 'Segoe UI', Roboto, Arial, sans-serif;
            background: #ffffff;
            color: #0f172a;
          }
          .crachas-grid {
            display: grid;
            grid-template-columns: repeat(3, 54mm);
            gap: 6mm;
            justify-content: center;
          }
          .cracha-card {
            width: 54mm;
            height: 86mm;
            border: 1px dashed #cbd5e1;
            border-radius: 3.5mm;
            overflow: hidden;
            background: #ffffff;
            display: flex;
            flex-direction: column;
            align-items: center;
            position: relative;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .cracha-furo {
            position: absolute;
            top: 2.2mm;
            left: 50%;
            transform: translateX(-50%);
            width: 9mm;
            height: 2mm;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.85);
            border: 0.4pt solid rgba(15, 23, 42, 0.18);
            z-index: 3;
          }
          .cracha-topo {
            width: 100%;
            background: var(--accent, #1e1b4b);
            color: #ffffff;
            padding: 5.5mm 3mm 2.8mm 3mm;
            display: flex;
            align-items: center;
            gap: 2mm;
          }
          .cracha-logo {
            width: 7.5mm;
            height: 7.5mm;
            border-radius: 1.5mm;
            background: #ffffff;
            padding: 0.6mm;
            object-fit: contain;
            flex-shrink: 0;
          }
          .cracha-escola {
            min-width: 0;
            flex: 1;
          }
          .cracha-escola-nome {
            font-size: 6.4pt;
            font-weight: 800;
            letter-spacing: 0.2pt;
            line-height: 1.15;
          }
          .cracha-escola-sub {
            font-size: 5pt;
            opacity: 0.85;
            margin-top: 0.4mm;
          }
          .cracha-faixa-cat {
            width: 100%;
            text-align: center;
            background: var(--accent-soft, #eef2ff);
            color: var(--accent-text, #312e81);
            font-size: 5.4pt;
            font-weight: 800;
            letter-spacing: 0.5pt;
            padding: 1mm 2mm;
            border-bottom: 0.5pt solid #e2e8f0;
          }
          .cracha-foto-wrap {
            margin-top: 3mm;
            width: 24mm;
            height: 30mm;
            border-radius: 2.2mm;
            border: 1pt solid #cbd5e1;
            overflow: hidden;
            background: #f1f5f9;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }
          .cracha-foto {
            width: 100%;
            height: 100%;
            object-fit: cover;
          }
          .cracha-iniciais {
            font-size: 14pt;
            font-weight: 800;
            color: var(--accent-text, #312e81);
          }
          .cracha-dados {
            padding: 2.2mm 3mm 1.5mm 3mm;
            text-align: center;
            width: 100%;
            flex: 1;
            display: flex;
            flex-direction: column;
            justify-content: center;
          }
          .cracha-nome {
            font-size: 8.2pt;
            font-weight: 800;
            color: #0f172a;
            line-height: 1.15;
            max-height: 7mm;
            overflow: hidden;
          }
          .cracha-cargo {
            font-size: 6.5pt;
            font-weight: 700;
            color: var(--accent-text, #312e81);
            margin-top: 0.9mm;
            text-transform: uppercase;
          }
          .cracha-disc {
            font-size: 5.8pt;
            color: #475569;
            margin-top: 0.5mm;
          }
          .cracha-email {
            font-size: 5pt;
            color: #64748b;
            margin-top: 1mm;
            word-break: break-all;
          }
          .cracha-mentor {
            font-size: 5.2pt;
            color: #334155;
            background: #f8fafc;
            border: 0.4pt solid #e2e8f0;
            border-radius: 1mm;
            padding: 0.6mm 1.5mm;
            margin-top: 1.2mm;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .cracha-mentor span {
            font-weight: 700;
          }
          .cracha-rodape {
            width: 100%;
            background: #0f172a;
            color: #ffffff;
            padding: 1.5mm 3mm;
            font-size: 5.4pt;
            font-weight: 700;
            letter-spacing: 0.4pt;
            display: flex;
            align-items: center;
            justify-content: space-between;
          }
          .cracha-reg {
            font-family: monospace;
            opacity: 0.9;
          }
        </style>
      </head>
      <body>
        <div class="crachas-grid">
          ${cardsHtml}
        </div>
      </body>
      </html>
    `;

    const existing = document.getElementById('clovis-print-frame-cracha');
    if (existing) existing.remove();
    const iframe = document.createElement('iframe');
    iframe.id = 'clovis-print-frame-cracha';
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
    }, 350);
  };

  const renderPreviewCard = (prof: FuncionarioCrachaItem) => {
    const fotoValida = validarFotoDossieDataUrl(prof.foto);
    const theme = getCargoBadgeTheme(prof.cargo || prof.nivel);
    const iniciais = getIniciais(prof.nome);
    const codigoId =
      (prof.id && !String(prof.id).startsWith('usr-')
        ? String(prof.id).slice(-6).toUpperCase()
        : String(prof.email || 'CLV').split('@')[0].slice(0, 8).toUpperCase()) || 'PEI';

    return (
      <div className="w-[238px] min-h-[378px] rounded-2xl border border-slate-200 shadow-lg bg-white overflow-hidden flex flex-col items-center relative mx-auto select-none">
        {/* Furo para cordão */}
        <div className="w-10 h-2 rounded-full bg-white/85 border border-slate-300/60 absolute top-2 left-1/2 -translate-x-1/2 z-10" />

        {/* Cabeçalho institucional */}
        <div
          className="w-full px-3.5 pt-6 pb-3 flex items-center gap-2.5 text-white"
          style={{ backgroundColor: theme.accentHex }}
        >
          <img
            src={logoUrl}
            alt="Brasão da Escola"
            className="w-9 h-9 rounded-lg bg-white p-1 object-contain shrink-0"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo-clovis.svg';
            }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-extrabold tracking-wide leading-tight">
              EE PROF. CLÓVIS DE LUCCA
            </div>
            <div className="text-[9px] text-white/80 leading-tight mt-0.5">
              Programa Ensino Integral &bull; DE Leste 2
            </div>
          </div>
        </div>

        {/* Faixa categoria */}
        <div
          className="w-full text-center py-1 px-2 text-[9px] font-extrabold tracking-wider border-b border-slate-200/70"
          style={{ backgroundColor: theme.accentSoftHex, color: theme.accentTextHex }}
        >
          {theme.labelCategoria}
        </div>

        {/* Foto 3x4 */}
        <div className="mt-4 w-[102px] h-[128px] rounded-xl border-2 border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shadow-2xs relative group">
          {fotoValida ? (
            <img
              src={fotoValida}
              alt={prof.nome || 'Funcionário'}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="text-2xl font-extrabold" style={{ color: theme.accentTextHex }}>
              {iniciais}
            </span>
          )}
        </div>

        {/* Dados do Funcionário */}
        <div className="px-3.5 py-3 text-center flex-1 w-full flex flex-col justify-center">
          <div className="text-sm font-extrabold text-slate-900 leading-tight line-clamp-2">
            {prof.nome || 'Funcionário'}
          </div>
          <div
            className="text-[11px] font-bold uppercase tracking-wide mt-1"
            style={{ color: theme.accentTextHex }}
          >
            {prof.cargo || prof.nivel || 'Professor PEI'}
          </div>
          <div className="text-[10px] font-medium text-slate-500 mt-0.5 truncate">
            {prof.disciplina || 'Equipe Escolar'}
          </div>

          {mostrarEmail && prof.email && (
            <div className="text-[9px] font-mono text-slate-400 mt-1.5 truncate">
              {prof.email}
            </div>
          )}

          {mostrarMentor && prof.mentorNome && (
            <div className="mt-2 px-2 py-1 rounded-md bg-slate-50 border border-slate-200/80 text-[9px] text-slate-700 truncate">
              <span className="font-bold">Mentor:</span> {prof.mentorNome}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="w-full bg-slate-900 text-white px-3.5 py-2 flex items-center justify-between text-[10px] font-bold tracking-wider">
          <span>ANO {anoCracha}</span>
          <span className="font-mono text-slate-300">ID {codigoId}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-[65] flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/70 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
              <i className="fa-solid fa-id-badge text-lg"></i>
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Gerador de Crachá Funcional (CR-80)
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Visualização e impressão em folha A4 (54×86 mm) com foto 3×4 e identidade da escola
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

        {/* Barra de Controles */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50/90 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setModo('single')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                modo === 'single' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Crachá Individual
            </button>
            <button
              type="button"
              onClick={() => setModo('batch')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                modo === 'batch' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Impressão em Lote ({selecionadosLote.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <span>Ano:</span>
              <input
                type="text"
                value={anoCracha}
                onChange={(e) => setAnoCracha(e.target.value.slice(0, 4))}
                className="w-16 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-center tabular-nums outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </label>

            <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mostrarEmail}
                onChange={(e) => setMostrarEmail(e.target.checked)}
                className="rounded accent-indigo-600 cursor-pointer"
              />
              <span>E-mail</span>
            </label>

            <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mostrarMentor}
                onChange={(e) => setMostrarMentor(e.target.checked)}
                className="rounded accent-indigo-600 cursor-pointer"
              />
              <span>Mentor</span>
            </label>
          </div>
        </div>

        {/* Corpo */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 custom-scrollbar">
          {modo === 'single' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Selecionar Funcionário / Docente
                  </label>
                  <select
                    value={profAtual ? getKey(profAtual) : ''}
                    onChange={(e) => setProfSelecionadoId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                  >
                    {professores.map((p) => (
                      <option key={getKey(p)} value={getKey(p)}>
                        {p.nome} — {p.cargo || p.nivel || 'Professor'}
                      </option>
                    ))}
                  </select>
                </div>

                {profAtual && (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700">Status da Foto 3×4</span>
                      {validarFotoDossieDataUrl(profAtual.foto) ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <i className="fa-solid fa-circle-check"></i> Foto cadastrada
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold flex items-center gap-1">
                          <i className="fa-solid fa-circle-exclamation"></i> Sem foto (iniciais)
                        </span>
                      )}
                    </div>

                    {onAbrirFoto && (
                      <button
                        type="button"
                        onClick={() => onAbrirFoto(profAtual)}
                        className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <i className="fa-solid fa-camera text-indigo-600"></i>
                        <span>{validarFotoDossieDataUrl(profAtual.foto) ? 'Atualizar Foto 3×4' : 'Capturar / Enviar Foto 3×4'}</span>
                      </button>
                    )}

                    <div className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-200/70">
                      Medida padrão CR-80 (54 × 86 mm). Ao imprimir, selecione tamanho A4 e ative gráficos de fundo nas opções de impressão, se desejar.
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-7 flex flex-col items-center justify-center bg-slate-100/80 rounded-3xl p-6 border border-slate-200/70">
                {profAtual ? renderPreviewCard(profAtual) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Filtrar equipe para o lote..."
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      professores.forEach((p) => {
                        const k = getKey(p);
                        if (k) next[k] = true;
                      });
                      setSelecionadosMap(next);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
                  >
                    Selecionar Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      professores.forEach((p) => {
                        const k = getKey(p);
                        if (k && validarFotoDossieDataUrl(p.foto)) next[k] = true;
                      });
                      setSelecionadosMap(next);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-semibold text-xs cursor-pointer"
                  >
                    Somente com Foto
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelecionadosMap({})}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1 custom-scrollbar">
                {listaFiltrada.map((p) => {
                  const key = getKey(p);
                  const checked = Boolean(selecionadosMap[key]);
                  const foto = validarFotoDossieDataUrl(p.foto);
                  return (
                    <label
                      key={key}
                      className={`flex items-center gap-3 p-2.5 rounded-2xl border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-indigo-50/70 border-indigo-300'
                          : 'bg-white border-slate-200/80 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelecionadosMap((prev) => ({
                            ...prev,
                            [key]: e.target.checked
                          }))
                        }
                        className="w-4 h-4 rounded accent-indigo-600 cursor-pointer shrink-0"
                      />
                      <div className="w-9 h-11 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                        {foto ? (
                          <img src={foto} alt={p.nome} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <span className="text-[11px] font-bold text-slate-500">{getIniciais(p.nome)}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 truncate">{p.nome}</div>
                        <div className="text-[11px] text-slate-500 truncate">{p.cargo || p.nivel || 'Professor'}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200/70 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500 tabular-nums">
            {modo === 'single'
              ? profAtual
                ? `Crachá pronto para ${profAtual.nome}`
                : 'Selecione um funcionário'
              : `${selecionadosLote.length} crachá(s) selecionado(s) para folha A4 (até 9 por página)`}
          </span>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() =>
                imprimirCrachas(modo === 'single' ? (profAtual ? [profAtual] : []) : selecionadosLote)
              }
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl shadow-2xs transition-colors flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-print"></i>
              <span>{modo === 'single' ? 'Imprimir Crachá' : `Imprimir Lote (${selecionadosLote.length})`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

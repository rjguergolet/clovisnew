/**
 * src/utils/guiaAprendizagemPdfExport.ts
 * Exportação Oficial em PDF (A4 Paisagem) do Guia de Aprendizagem — EE Prof. Clóvis de Lucca (PEI)
 * Fiel ao modelo oficial da escola: cabeçalho com brasão, marca d'água central suave,
 * quadro de identificação (5 colunas), Tema Transversal + Atividades Adaptadas,
 * tabela cronológica de aulas (5 colunas) e quadro final de Valores, Premissas, Critérios, Referências e Validação.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CABECALHO_GUIA_PADRAO,
  GuiaAprendizagemDocumento,
  TEMAS_TRANSVERSAIS_PCN_PADRAO,
  TEXTO_TEMA_TRANSVERSAL_INTRO
} from '../modules/documentosTypes';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';

let cachedLogoHeaderDataUrl: string | null = null;
let cachedLogoWatermarkDataUrl: string | null = null;

async function carregarBrasaoClovis(opacidade: number): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  if (opacidade >= 0.9 && cachedLogoHeaderDataUrl) return cachedLogoHeaderDataUrl;
  if (opacidade < 0.5 && cachedLogoWatermarkDataUrl) return cachedLogoWatermarkDataUrl;

  const dataUrl = await new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 560;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, size, size);
        ctx.globalAlpha = opacidade;
        ctx.drawImage(img, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = '/logo-clovis.svg';
  });

  if (dataUrl) {
    if (opacidade >= 0.9) cachedLogoHeaderDataUrl = dataUrl;
    if (opacidade < 0.5) cachedLogoWatermarkDataUrl = dataUrl;
  }
  return dataUrl;
}

function formatarBimestreGuia(bim: string): string {
  switch (String(bim || '').toUpperCase()) {
    case '1B':
      return '1º BIM';
    case '2B':
      return '2º BIM';
    case '3B':
      return '3º BIM';
    case '4B':
      return '4º BIM';
    default:
      return bim || '1º BIM';
  }
}

function formatarDataGuiaBr(iso?: string): string {
  const s = String(iso || '').trim();
  if (!s) {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return s;
}

function formatarDataExtensoSBC(iso?: string): string {
  let d = new Date();
  if (iso && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [y, m, day] = iso.slice(0, 10).split('-').map((n) => parseInt(n, 10));
    d = new Date(y, (m || 1) - 1, day || 1);
  }
  const meses = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro'
  ];
  return `São Bernardo do Campo, ${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`;
}

function normalizarNomeArquivo(texto: string): string {
  return String(texto || 'guia')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 45);
}

export async function exportarGuiaAprendizagemPDF(guia: GuiaAprendizagemDocumento): Promise<void> {
  const [logoHeader, logoWatermark] = await Promise.all([
    carregarBrasaoClovis(1),
    carregarBrasaoClovis(0.14)
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 269mm

  const desenharMarcaDaguaNaPaginaAtual = () => {
    if (!logoWatermark) return;
    const wmSize = 152;
    const wmX = (pageW - wmSize) / 2;
    const wmY = (pageH - wmSize) / 2 + 2;
    try {
      doc.addImage(logoWatermark, 'PNG', wmX, wmY, wmSize, wmSize);
    } catch {
      // ignora se falhar
    }
  };

  // ================= PÁGINA 1: CAPA / IDENTIFICAÇÃO =================
  desenharMarcaDaguaNaPaginaAtual();

  // Caixa de cabeçalho institucional com brasão à esquerda
  const headerY = 18;
  const headerH = 24;
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.35);
  doc.rect(marginX, headerY, contentW, headerH);

  if (logoHeader) {
    try {
      doc.addImage(logoHeader, 'PNG', marginX + 4, headerY + 2, 20, 20);
    } catch {
      // fallback sem logo
    }
  }

  const textCenterX = marginX + 14 + (contentW - 14) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13.5);
  doc.text(
    guia.cabecalhoEscola || CABECALHO_GUIA_PADRAO.escola,
    textCenterX,
    headerY + 7.5,
    { align: 'center' }
  );

  doc.setFontSize(11.5);
  const enderecoLines = doc.splitTextToSize(
    guia.cabecalhoEndereco || CABECALHO_GUIA_PADRAO.endereco,
    contentW - 34
  );
  doc.text(enderecoLines, textCenterX, headerY + 13.5, { align: 'center', lineHeightFactor: 1.25 });

  // Título central (GUIA DE APRENDIZAGEM <ANO> / PEI PROFº CLOVIS DE LUCCA)
  const anoVigPdf = guia.anoLetivo || obterAnoLetivoVigente();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(
    guia.tituloGuia || `GUIA DE APRENDIZAGEM ${anoVigPdf}`,
    pageW / 2,
    62,
    { align: 'center' }
  );
  doc.text(
    guia.subtituloEscola || CABECALHO_GUIA_PADRAO.subtituloEscola,
    pageW / 2,
    69,
    { align: 'center' }
  );

  // Tabela de Identificação (5 colunas — igual ao PDF oficial)
  const ensinoCurto = guia.ensino
    .replace(/^Ensino\s+/i, '')
    .trim() || 'Médio';

  autoTable(doc, {
    startY: 82,
    margin: { left: marginX, right: marginX },
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 10.5,
      textColor: [15, 23, 42],
      halign: 'center',
      valign: 'middle',
      cellPadding: { top: 4, bottom: 4, left: 3, right: 3 },
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
      fillColor: false as any
    },
    columnStyles: {
      0: { cellWidth: contentW * 0.33 },
      1: { cellWidth: contentW * 0.25 },
      2: { cellWidth: contentW * 0.14 },
      3: { cellWidth: contentW * 0.14 },
      4: { cellWidth: contentW * 0.14 }
    },
    body: [
      [
        {
          content: `Professor\n${guia.professorNome || '—'}`,
          styles: { fontStyle: 'normal' }
        },
        {
          content: `Componente curricular\n${guia.componenteCurricular || '—'}`,
          styles: { fontStyle: 'normal' }
        },
        {
          content: `Ensino\n${ensinoCurto}`,
          styles: { fontStyle: 'normal' }
        },
        {
          content: `Séries\n${guia.series || '—'}`,
          styles: { fontStyle: 'normal' }
        },
        {
          content: `Bimestre\n${formatarBimestreGuia(guia.bimestre)}`,
          styles: { fontStyle: 'normal' }
        }
      ]
    ],
    didDrawCell: (data) => {
      // Deixa o rótulo superior em negrito sobrepondo apenas visualmente se desejar
      if (data.section === 'body' && data.row.index === 0) {
        const labels = ['Professor', 'Componente curricular', 'Ensino', 'Séries', 'Bimestre'];
        const values = [
          guia.professorNome || '—',
          guia.componenteCurricular || '—',
          ensinoCurto,
          guia.series || '—',
          formatarBimestreGuia(guia.bimestre)
        ];
        // Limpa o texto padrão e redesenha com rótulo em negrito + valor regular
        const cell = data.cell;
        // Apenas para garantir contraste nítido mantendo marca d'água atrás, usamos hook didParseCell abaixo
        void labels;
        void values;
        void cell;
      }
    },
    didParseCell: (data) => {
      // Remove texto da autoTable para redesenhar com bold no título da célula no didDrawCell
      if (data.section === 'body') {
        data.cell.text = [' ', ' '];
      }
    },
    willDrawCell: () => {
      // nada
    }
  });

  // Redesenha os textos da tabela de identificação (título em negrito, valor em regular) preservando a marca d'água
  const metaTableFinalY = (doc as any).lastAutoTable?.finalY || 100;
  const metaTableHeight = metaTableFinalY - 82;
  const colFracs = [0.33, 0.25, 0.14, 0.14, 0.14];
  const metaLabels = ['Professor', 'Componente curricular', 'Ensino', 'Séries', 'Bimestre'];
  const metaVals = [
    guia.professorNome || '—',
    guia.componenteCurricular || '—',
    ensinoCurto,
    guia.series || '—',
    formatarBimestreGuia(guia.bimestre)
  ];
  let cx = marginX;
  for (let i = 0; i < 5; i++) {
    const cw = contentW * colFracs[i];
    const midX = cx + cw / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(metaLabels[i], midX, 82 + 6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const valLines = doc.splitTextToSize(metaVals[i], cw - 5);
    doc.text(valLines, midX, 82 + 11.5, { align: 'center', lineHeightFactor: 1.2 });
    cx += cw;
  }
  void metaTableHeight;

  // ================= PÁGINA 2+: TEMA TRANSVERSAL + TABELA DE AULAS =================
  doc.addPage('a4', 'landscape');
  desenharMarcaDaguaNaPaginaAtual();

  // Caixa de Tema Transversal + Atividades Adaptadas
  const boxX = marginX;
  const boxY = 14;
  const pad = 4;
  const innerW = contentW - pad * 2;

  const temasLinhas: Array<{ boldPrefix: string; rest: string }> = [];
  const textoTemasManual = String(guia.temaTransversalTexto || '').trim();
  if (textoTemasManual) {
    for (const rawLine of textoTemasManual.split('\n')) {
      const l = rawLine.trim();
      if (!l) continue;
      const idxParen = l.indexOf('(');
      if (idxParen > 0 && idxParen < 28) {
        temasLinhas.push({
          boldPrefix: l.slice(0, idxParen).trim() + ' ',
          rest: l.slice(idxParen).trim()
        });
      } else {
        temasLinhas.push({ boldPrefix: '', rest: l });
      }
    }
  } else {
    const ids = guia.temasTransversaisSelecionados || TEMAS_TRANSVERSAIS_PCN_PADRAO.map((t) => t.id);
    for (const t of TEMAS_TRANSVERSAIS_PCN_PADRAO) {
      if (!ids.includes(t.id)) continue;
      const idxParen = t.texto.indexOf('(');
      temasLinhas.push({
        boldPrefix: t.texto.slice(0, idxParen).trim() + ' ',
        rest: t.texto.slice(idxParen).trim()
      });
    }
  }

  // Calcula altura dinâmica do bloco Tema Transversal + Atividades Adaptadas
  doc.setFontSize(9.5);
  const introText = guia.temaTransversalIntro || TEXTO_TEMA_TRANSVERSAL_INTRO;
  const introLines = doc.splitTextToSize(introText, innerW);
  let calcY = boxY + 5.5;
  calcY += 4.5; // "Tema Transversal:"
  calcY += introLines.length * 4.2 + 2.5;
  for (const tl of temasLinhas) {
    const full = `${tl.boldPrefix}${tl.rest}`;
    const wrapped = doc.splitTextToSize(full, innerW);
    calcY += wrapped.length * 4.1;
  }
  calcY += 3.5;
  const adaptadasFull = `ATIVIDADES ADAPTADAS: ${String(guia.atividadesAdaptadas || '').trim()}`;
  const adaptadasLines = doc.splitTextToSize(adaptadasFull, innerW);
  calcY += adaptadasLines.length * 4.1 + 4;

  const temaBoxH = Math.max(58, calcY - boxY);
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.3);
  doc.rect(boxX, boxY, contentW, temaBoxH);

  let curY = boxY + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Tema Transversal:', boxX + pad, curY);
  curY += 5;

  doc.setFont('helvetica', 'normal');
  doc.text(introLines, boxX + pad, curY, { lineHeightFactor: 1.2 });
  curY += introLines.length * 4.2 + 2.5;

  for (const tl of temasLinhas) {
    const full = `${tl.boldPrefix}${tl.rest}`;
    const wrapped = doc.splitTextToSize(full, innerW);
    if (tl.boldPrefix && wrapped.length > 0) {
      // Primeira linha com prefixo em negrito
      const firstLine = wrapped[0];
      if (firstLine.startsWith(tl.boldPrefix.trim())) {
        const pref = tl.boldPrefix;
        const after = firstLine.slice(pref.length);
        doc.setFont('helvetica', 'bold');
        doc.text(pref, boxX + pad, curY);
        const prefW = doc.getTextWidth(pref);
        doc.setFont('helvetica', 'normal');
        doc.text(after, boxX + pad + prefW, curY);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.text(firstLine, boxX + pad, curY);
      }
      curY += 4.1;
      doc.setFont('helvetica', 'normal');
      for (let i = 1; i < wrapped.length; i++) {
        doc.text(wrapped[i], boxX + pad, curY);
        curY += 4.1;
      }
    } else {
      doc.setFont('helvetica', 'normal');
      doc.text(wrapped, boxX + pad, curY, { lineHeightFactor: 1.18 });
      curY += wrapped.length * 4.1;
    }
  }

  curY += 3;
  // ATIVIDADES ADAPTADAS: (prefixo em negrito)
  if (adaptadasLines.length > 0) {
    const prefixAdapt = 'ATIVIDADES ADAPTADAS: ';
    const first = adaptadasLines[0];
    if (first.startsWith('ATIVIDADES ADAPTADAS:')) {
      doc.setFont('helvetica', 'bold');
      doc.text(prefixAdapt, boxX + pad, curY);
      const pw = doc.getTextWidth(prefixAdapt);
      doc.setFont('helvetica', 'normal');
      doc.text(first.slice(prefixAdapt.length), boxX + pad + pw, curY);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.text(first, boxX + pad, curY);
    }
    curY += 4.1;
    doc.setFont('helvetica', 'normal');
    for (let i = 1; i < adaptadasLines.length; i++) {
      doc.text(adaptadasLines[i], boxX + pad, curY);
      curY += 4.1;
    }
  }

  // ================= TABELA CRONOLÓGICA DE AULAS (5 COLUNAS) =================
  const aulasLinhas = Array.isArray(guia.aulas) ? guia.aulas : [];
  const tableBody: any[] = [];

  if (aulasLinhas.length === 0) {
    tableBody.push([
      { content: '—', styles: { fontStyle: 'bold' } },
      'Nenhuma aula cadastrada neste Guia de Aprendizagem.',
      '',
      '',
      ''
    ]);
  } else {
    for (const row of aulasLinhas) {
      const col1Partes: string[] = [];
      if (row.aulaLabel) col1Partes.push(row.aulaLabel.trim());
      if (row.tituloTema && row.tituloTema.trim()) col1Partes.push(row.tituloTema.trim());
      if (row.dataBr && row.dataBr.trim()) {
        const jaTemDataNoLabel = (row.aulaLabel || '').includes(row.dataBr.trim());
        if (!jaTemDataNoLabel) {
          col1Partes.push(row.tipo === 'evento' ? row.dataBr.trim() : `Data ${row.dataBr.trim()}`);
        }
      }
      const col1Texto = col1Partes.join('\n\n');

      const ehLinhaEventoUnica =
        row.tipo === 'evento' &&
        !String(row.objetivosHabilidades || '').trim() &&
        !String(row.estrategiaDidatica || '').trim() &&
        !String(row.recursosAmbiente || '').trim();

      if (ehLinhaEventoUnica) {
        tableBody.push([
          { content: col1Texto || row.dataBr || '—', styles: { fontStyle: 'bold' } },
          {
            content: String(row.objetosConhecimento || row.eventoCalendarioOrigem || 'Atividade Escolar').trim(),
            colSpan: 4,
            styles: { fontStyle: 'normal' }
          }
        ]);
      } else {
        tableBody.push([
          { content: col1Texto || '—', styles: { fontStyle: 'bold' } },
          String(row.objetosConhecimento || '').trim(),
          String(row.objetivosHabilidades || '').trim(),
          String(row.estrategiaDidatica || '').trim(),
          String(row.recursosAmbiente || '').trim()
        ]);
      }
    }
  }

  let ultimaPaginaMarcaDagua = doc.getNumberOfPages();

  autoTable(doc, {
    startY: boxY + temaBoxH + 8,
    margin: { top: 14, bottom: 14, left: marginX, right: marginX },
    theme: 'plain',
    showHead: 'firstPage',
    head: [
      [
        'AULA',
        'OBJETOS DO\nCONHECIMENTO',
        'OBJETIVO/HABILIDADES',
        'ESTRATÉGIA DIDÁTICA',
        'RECURSOS DIDÁTICOS\nE AMBIENTE PREVISTO'
      ]
    ],
    body: tableBody,
    headStyles: {
      font: 'helvetica',
      fontStyle: 'bold',
      fontSize: 9.5,
      textColor: [15, 23, 42],
      halign: 'center',
      valign: 'middle',
      fillColor: false as any,
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
      cellPadding: 2.5
    },
    styles: {
      font: 'helvetica',
      fontSize: 9,
      textColor: [15, 23, 42],
      valign: 'top',
      overflow: 'linebreak',
      fillColor: false as any,
      lineColor: [30, 30, 30],
      lineWidth: 0.3,
      cellPadding: 2.5
    },
    columnStyles: {
      0: { cellWidth: contentW * 0.125 },
      1: { cellWidth: contentW * 0.215 },
      2: { cellWidth: contentW * 0.27 },
      3: { cellWidth: contentW * 0.205 },
      4: { cellWidth: contentW * 0.185 }
    },
    willDrawPage: () => {
      const pagAtual = doc.getNumberOfPages();
      if (pagAtual > ultimaPaginaMarcaDagua) {
        desenharMarcaDaguaNaPaginaAtual();
        ultimaPaginaMarcaDagua = pagAtual;
      }
    }
  });

  // ================= QUADRO FINAL: VALORES, PREMISSAS, CRITÉRIOS, REFERÊNCIAS E VALIDAÇÃO =================
  const afterTableY = (doc as any).lastAutoTable?.finalY || 120;
  let footerStartY = afterTableY + 8;

  // Se sobrar pouco espaço na página atual (< 72mm), abre nova página com marca d'água
  if (footerStartY > pageH - 76) {
    doc.addPage('a4', 'landscape');
    desenharMarcaDaguaNaPaginaAtual();
    footerStartY = 18;
  }

  const valoresBloc = [
    'Valores trabalhados na disciplina:',
    String(guia.valoresTrabalhados || '').trim(),
    '',
    'Premissas:',
    String(guia.premissas || '').trim()
  ].join('\n');

  const criteriosBloc = [
    'Critérios de Avaliação:',
    String(guia.criteriosAvaliacao || '').trim()
  ].join('\n');

  const refsBloc = [
    'Referências:',
    `Para o(a) Professor(a): ${String(guia.referenciasProfessor || '').trim()}`,
    `Para o(a) Estudante: ${String(guia.referenciasEstudante || '').trim()}`
  ].join('\n');

  const dataValBr = formatarDataGuiaBr(guia.dataValidacao);
  const dataExtenso = formatarDataExtensoSBC(guia.dataValidacao);
  const validacaoTexto = `Validado por: ${guia.validadoPor ? guia.validadoPor : '__________________________________________________'}`;

  autoTable(doc, {
    startY: footerStartY,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 9.2,
      textColor: [15, 23, 42],
      valign: 'top',
      overflow: 'linebreak',
      fillColor: false as any,
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
      cellPadding: 3
    },
    columnStyles: {
      0: { cellWidth: contentW * 0.48 },
      1: { cellWidth: contentW * 0.52 }
    },
    body: [
      [valoresBloc, criteriosBloc],
      [{ content: refsBloc, colSpan: 2 }],
      [
        {
          content: `${validacaoTexto}\n\n${dataExtenso}`,
          styles: { fontStyle: 'bold', minCellHeight: 16 }
        },
        {
          content: `Data: ${dataValBr}`,
          styles: { fontStyle: 'bold', halign: 'right', minCellHeight: 16 }
        }
      ]
    ],
    willDrawPage: () => {
      const pagAtual = doc.getNumberOfPages();
      if (pagAtual > ultimaPaginaMarcaDagua) {
        desenharMarcaDaguaNaPaginaAtual();
        ultimaPaginaMarcaDagua = pagAtual;
      }
    }
  });

  // Numeração discreta de páginas no rodapé
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 118, 130);
    doc.text(
      `Guia de Aprendizagem ${anoVigPdf} · ${guia.componenteCurricular || ''} · ${guia.series || ''} · ${formatarBimestreGuia(guia.bimestre)}`,
      marginX,
      pageH - 6
    );
    doc.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
  }

  const nomeArq = `Guia_Aprendizagem_${anoVigPdf}_${guia.bimestre}_${normalizarNomeArquivo(
    guia.series
  )}_${normalizarNomeArquivo(guia.componenteCurricular)}.pdf`;
  doc.save(nomeArq);
}

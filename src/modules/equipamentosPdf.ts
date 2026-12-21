import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  EquipamentoEmprestimo,
  EquipamentoItem,
  EquipamentosIndicadores,
  EquipamentosResumoPainel,
  formatDateBR,
  getHojeIsoSP
} from './equipamentosTypes';

const ESCOLA_NOME = 'E.E. PROF. CLÓVIS DE LUCCA';
const ESCOLA_SUB = 'Programa Ensino Integral (PEI) · Diretoria de Ensino de São Bernardo do Campo';

function drawHeader(doc: jsPDF, titulo: string, subtitulo?: string) {
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(ESCOLA_NOME, 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(ESCOLA_SUB, 14, 16.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(56, 189, 248);
  doc.text(titulo, 14, 23.5);

  if (subtitulo) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(226, 232, 240);
    doc.text(subtitulo, pageW - 14, 23.5, { align: 'right' });
  }

  doc.setTextColor(15, 23, 42);
}

function drawFooter(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const emitido = `Emitido em ${formatDateBR(getHojeIsoSP())} · Controle Patrimonial e Recursos Tecnológicos`;

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageH - 14, pageW - 14, pageH - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(emitido, 14, pageH - 9);
    doc.text(`Página ${i} de ${pageCount}`, pageW - 14, pageH - 9, { align: 'right' });
  }
}

/**
 * 1. Termo de Responsabilidade e Retirada de Equipamento / Kit
 */
export function gerarTermoResponsabilidadePDF(emp: EquipamentoEmprestimo) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const protocolo = `EQ-${String(emp.id || Date.now()).slice(-6).toUpperCase()}`;
  const nomeRecurso =
    emp.tipoEmprestimo === 'kit'
      ? `[KIT] ${emp.kitNome || emp.equipamentoNome}`
      : emp.equipamentoNome;

  drawHeader(doc, 'TERMO DE RESPONSABILIDADE E RETIRADA DE EQUIPAMENTO', `Protocolo: ${protocolo}`);

  let y = 36;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. IDENTIFICAÇÃO DO EMPRÉSTIMO', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 48 },
      1: { cellWidth: 'auto' }
    },
    body: [
      ['Equipamento / Kit', nomeRecurso],
      ['Tipo de Reserva', emp.tipoEmprestimo === 'kit' ? 'Kit / Carrinho Coletivo' : 'Equipamento Individual'],
      ['Professor / Solicitante', emp.solicitante || '—'],
      ['Turma(s) ou Sala', emp.turmaOuSala || '—'],
      ['Turno / Aulas', `${emp.turno || 'Manhã'}${Array.isArray(emp.aulas) && emp.aulas.length ? ` · Aulas: ${emp.aulas.map((a) => `${a}ª`).join(', ')}` : ''}`],
      ['Data de Retirada', formatDateBR(emp.dataRetiradaReal || emp.dataRetirada)],
      ['Devolução Prevista', formatDateBR(emp.dataDevolucao)],
      ['Observações / Finalidade', emp.observacoes || 'Uso pedagógico em atividade escolar']
    ]
  });

  y = ((doc as any).lastAutoTable?.finalY || 120) + 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('2. TERMO DE COMPROMISSO E ZELO PATRIMONIAL', 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const textoClausula =
    'Declaro ter recebido o(s) equipamento(s) e/ou kit acima descrito(s) em condições adequadas de funcionamento para uso exclusivo nas atividades pedagógicas da E.E. Prof. Clóvis de Lucca. Comprometo-me a zelar pela integridade física e conservação do patrimônio público durante todo o período de utilização, comunicando imediatamente à Coordenação/PAAC ou Direção qualquer defeito, avaria ou ocorrência identificada, e efetuando a devolução integral na data e turno previstos.';
  const linhasTexto = doc.splitTextToSize(textoClausula, 182);
  doc.text(linhasTexto, 14, y);
  y += linhasTexto.length * 4.8 + 12;

  // Assinaturas da Retirada
  doc.setDrawColor(100, 116, 139);
  doc.line(18, y + 12, 96, y + 12);
  doc.line(112, y + 12, 192, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(emp.solicitante || 'Responsável pela Retirada', 57, y + 17, { align: 'center' });
  doc.text(emp.entreguePor || 'Responsável pela Entrega (Gestão / PAAC)', 152, y + 17, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Assinatura do Solicitante', 57, y + 21, { align: 'center' });
  doc.text('Visto / Conferência na Retirada', 152, y + 21, { align: 'center' });

  y += 32;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('3. CONFERÊNCIA DE DEVOLUÇÃO', 14, y);
  y += 4;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, y, 182, 42, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const devData = emp.dataDevolucaoReal ? formatDateBR(emp.dataDevolucaoReal) : '____/____/________';
  doc.text(`Data da Devolução Efetiva: ${devData}`, 20, y + 9);
  doc.text(
    `Estado na Devolução:  [${emp.status === 'Devolvido' && !emp.avariaDevolucao ? 'X' : ' '}] Devolvido OK    [${emp.avariaDevolucao ? 'X' : ' '}] Devolvido com Avaria / Pendência`,
    20,
    y + 17
  );
  doc.text(`Registro de Avaria / Observação: ${emp.avariaDevolucao || '____________________________________________________'}`, 20, y + 26);
  doc.text(`Recebido por: ${emp.recebidoPor || '______________________________'}    Visto: _________________________`, 20, y + 36);

  drawFooter(doc);
  const safeName = (emp.solicitante || 'termo').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28);
  doc.save(`Termo_Equipamento_${safeName}_${emp.dataRetirada || getHojeIsoSP()}.pdf`);
}

/**
 * 2. Termo de Alocação em Uso Permanente / Fixo
 */
export function gerarTermoUsoPermanentePDF(item: EquipamentoItem) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawHeader(doc, 'TERMO DE ALOCAÇÃO EM USO PERMANENTE / FIXO', `Patrimônio: ${item.patrimonio || item.numeroSerie || 'S/N'}`);

  let y = 36;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. DADOS DO EQUIPAMENTO ALOCADO', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 50 },
      1: { cellWidth: 'auto' }
    },
    body: [
      ['Equipamento', item.nome],
      ['Fabricante / Modelo', [item.fabricante, item.modelo].filter(Boolean).join(' · ') || '—'],
      ['Patrimônio / Nº de Série', item.patrimonio || item.numeroSerie || 'S/N'],
      ['Categoria', item.categoria || 'Outros'],
      ['Estado de Conservação', item.estadoConservacao || 'Bom'],
      ['Sala / Setor Fixo', item.localPermanente || item.localizacao || '—'],
      ['Responsável Designado', item.responsavelPermanente || '—'],
      ['Justificativa / Finalidade', item.motivoUsoPermanente || item.observacoes || 'Estação fixa de apoio escolar']
    ]
  });

  y = ((doc as any).lastAutoTable?.finalY || 125) + 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const texto =
    'O equipamento acima fica alocado em regime de Uso Permanente no setor/sala indicado, permanecendo indisponível para empréstimos rotativos comuns. O responsável designado assume o compromisso de guarda, conservação e comunicação imediata à Direção Escolar em caso de transferência de local, necessidade de manutenção ou ocorrência patrimonial.';
  const linhas = doc.splitTextToSize(texto, 182);
  doc.text(linhas, 14, y);
  y += linhas.length * 4.8 + 18;

  doc.setDrawColor(100, 116, 139);
  doc.line(18, y + 12, 96, y + 12);
  doc.line(112, y + 12, 192, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(item.responsavelPermanente || 'Responsável pelo Setor / Sala', 57, y + 17, { align: 'center' });
  doc.text('Direção Escolar / Gestão Patrimonial', 152, y + 17, { align: 'center' });

  drawFooter(doc);
  const safePat = (item.patrimonio || item.nome || 'permanente').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28);
  doc.save(`Termo_Uso_Permanente_${safePat}.pdf`);
}

/**
 * 3. Relatório Gerencial de Patrimônio e Uso de Tecnologia (Direção / Conselho / APM)
 */
export function gerarRelatorioGerencialEquipamentosPDF(
  indicadores: EquipamentosIndicadores,
  resumo: EquipamentosResumoPainel | null
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const periodoLabel =
    indicadores.periodo === '30'
      ? 'Últimos 30 dias'
      : indicadores.periodo === '90'
      ? 'Últimos 90 dias'
      : indicadores.periodo === '365'
      ? 'Últimos 12 meses'
      : 'Todo o histórico';

  drawHeader(doc, 'RELATÓRIO GERENCIAL DE EQUIPAMENTOS E PATRIMÔNIO', `Período: ${periodoLabel}`);

  let y = 35;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. RESUMO EXECUTIVO', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    head: [['Indicador', 'Valor', 'Indicador', 'Valor']],
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.8 },
    body: [
      [
        'Total em Estoque',
        String(resumo?.totalEstoque ?? indicadores.porCategoria.reduce((s, c) => s + c.totalItens, 0)),
        'Empréstimos no Período',
        String(indicadores.totais.totalEmprestimos)
      ],
      [
        'Ativos Liberados',
        String(resumo?.ativosLiberados ?? indicadores.porCategoria.reduce((s, c) => s + c.ativos, 0)),
        'Devoluções no Prazo',
        `${indicadores.totais.taxaDevolucaoNoPrazo}%`
      ],
      [
        'Uso Permanente / Fixo',
        String(resumo?.usoPermanente ?? indicadores.porCategoria.reduce((s, c) => s + c.usoPermanente, 0)),
        'Devoluções Atrasadas (Atuais)',
        String(indicadores.totais.atrasados)
      ],
      [
        'Em Manutenção / Inativos',
        `${resumo?.manutencao ?? 0} manut. / ${resumo?.inativos ?? 0} inat.`,
        'Avarias Reportadas no Período',
        String(indicadores.totais.comAvaria)
      ]
    ]
  });

  y = ((doc as any).lastAutoTable?.finalY || 80) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('2. SAÚDE DO INVENTÁRIO POR CATEGORIA', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    head: [['Categoria', 'Total', 'Liberados', 'Uso Fixo', 'Manutenção', 'Inativos', 'Disp. (%)']],
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2.2 },
    body: indicadores.porCategoria.map((c) => [
      c.categoria,
      String(c.totalItens),
      String(c.ativos),
      String(c.usoPermanente),
      String(c.manutencao),
      String(c.inativos),
      `${c.taxaDisponibilidade}%`
    ])
  });

  y = ((doc as any).lastAutoTable?.finalY || 140) + 8;
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('3. RECURSOS E KITS MAIS UTILIZADOS', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    head: [['Equipamento / Kit', 'Tipo', 'Reservas', 'Avarias']],
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2.2 },
    body:
      indicadores.topRecursos.length > 0
        ? indicadores.topRecursos.map((r) => [
            r.nome,
            r.tipo === 'kit' ? 'Kit Coletivo' : 'Individual',
            String(r.total),
            String(r.avarias)
          ])
        : [['Nenhum empréstimo registrado no período', '—', '0', '0']]
  });

  if (indicadores.avariasRecentes.length > 0) {
    y = ((doc as any).lastAutoTable?.finalY || 200) + 8;
    if (y > 235) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('4. OCORRÊNCIAS DE AVARIA / MANUTENÇÃO RECENTES', 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'striped',
      head: [['Data', 'Recurso', 'Solicitante / Turma', 'Descrição da Avaria']],
      headStyles: { fillColor: [185, 28, 28], textColor: 255, fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 2.2 },
      body: indicadores.avariasRecentes.map((a) => [
        formatDateBR(a.data),
        a.equipamentoNome,
        `${a.solicitante} (${a.turmaOuSala})`,
        a.avariaDevolucao
      ])
    });
  }

  drawFooter(doc);
  doc.save(`Relatorio_Equipamentos_Clovis_${getHojeIsoSP()}.pdf`);
}

/**
 * 4. Folha de Etiquetas de Patrimônio com Código de Barras Vetorial (A4 - 3x7 = 21 por página)
 */
function drawVisualBarcode(doc: jsPDF, code: string, x: number, y: number, w: number, h: number) {
  const clean = (code || 'CLOVIS').toUpperCase();
  const bits: number[] = [1, 0, 1];
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    for (let b = 0; b < 6; b++) {
      bits.push((c >> b) & 1);
    }
    bits.push(0);
  }
  bits.push(1, 0, 1);

  const step = w / Math.max(bits.length, 1);
  doc.setFillColor(15, 23, 42);
  bits.forEach((bit, idx) => {
    if (bit === 1) {
      doc.rect(x + idx * step, y, Math.max(step * 0.85, 0.25), h, 'F');
    }
  });
}

export function gerarEtiquetasPatrimonioPDF(itens: EquipamentoItem[]) {
  const lista = itens.slice(0, 84); // até 4 folhas A4 (21 por folha)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const cols = 3;
  const rows = 7;
  const marginX = 8;
  const marginY = 10;
  const gapX = 4;
  const gapY = 3.5;
  const cardW = (210 - marginX * 2 - gapX * (cols - 1)) / cols; // ~62mm
  const cardH = (297 - marginY * 2 - gapY * (rows - 1)) / rows; // ~36.5mm

  lista.forEach((it, idx) => {
    const posInPage = idx % (cols * rows);
    if (idx > 0 && posInPage === 0) {
      doc.addPage();
    }
    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Moldura recortável
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, cardW, cardH, 1.8, 1.8, 'S');

    // Faixa superior
    doc.setFillColor(15, 23, 42);
    doc.rect(x, y, cardW, 6.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text('EE PROF. CLÓVIS DE LUCCA · PATRIMÔNIO', x + cardW / 2, y + 4.2, { align: 'center' });

    // Nome do item e categoria
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const nomeCurto = String(it.nome || 'Equipamento').slice(0, 29);
    doc.text(nomeCurto, x + 2.5, y + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const sub = `${it.categoria || 'TI'} · ${it.usoPermanente ? `FIXO: ${it.localPermanente || it.localizacao || '-'}` : it.localizacao || 'Sala TI'}`.slice(0, 38);
    doc.text(sub, x + 2.5, y + 15.2);

    // Código de barras vetorial + código legível
    const codigo = (it.patrimonio || it.numeroSerie || it.id.slice(-8)).toUpperCase();
    drawVisualBarcode(doc, codigo, x + 4, y + 17.8, cardW - 8, 9.5);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(codigo.slice(0, 24), x + cardW / 2, y + 32.8, { align: 'center' });
  });

  doc.save(`Etiquetas_Patrimonio_Clovis_${getHojeIsoSP()}.pdf`);
}

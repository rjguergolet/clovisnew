/**
 * src/utils/paeePdfExport.ts
 * Exportação Oficial em PDF (A4 Retrato) do PAEE — Plano de Atendimento Educacional Especializado
 * Padrão SEDUC-SP · Unidade Regional de Ensino – São Bernardo do Campo · E. E. Prof. Clóvis de Lucca
 */
import { jsPDF } from 'jspdf';
import {
  AcolhimentoDocumento,
  BIMESTRES_AEE,
  CABECALHO_PADRAO_CLOVIS,
  ESTUDO_CASO_ELEGIBILIDADE,
  ESTUDO_CASO_NIVEIS_ALFABETIZACAO,
  ESTUDO_CASO_NIVEIS_APOIO,
  EstudoDeCasoAeeDocumento,
  formatarBimestreLabel,
  PAEE_ATIVIDADES_PROFISSIONAL_APOIO,
  PAEE_NIVEIS_APOIO,
  PAEE_OPCOES_ELEGIBILIDADE,
  PAEE_SERVICOS_APOIO,
  PaeeDocumento,
  PEI_PERGUNTAS,
  PeiAeeDocumento,
  RELATORIO_BIMESTRAL_PERGUNTAS,
  RelatorioBimestralAeeDocumento
} from '../modules/aeeTypes';

let cachedBrasaoSpDataUrl: string | null = null;

async function carregarBrasaoSpPng(): Promise<string | null> {
  if (cachedBrasaoSpDataUrl) return cachedBrasaoSpDataUrl;
  if (typeof document === 'undefined') return null;

  const tentarCarregar = (url: string) =>
    new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || 320;
          const h = img.naturalHeight || 362;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });

  const dataUrl = await tentarCarregar('/brasao-sp.png');
  if (dataUrl) {
    cachedBrasaoSpDataUrl = dataUrl;
    return dataUrl;
  }
  return null;
}

function formatarDataBr(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '____/____/________';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return s;
}

function formatarDataExtenso(isoDate?: string): string {
  let d = new Date();
  if (isoDate && /^\d{4}-\d{2}-\d{2}/.test(isoDate)) {
    const [y, m, day] = isoDate.slice(0, 10).split('-').map((n) => parseInt(n, 10));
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
  return `${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`;
}

function normalizarNomeArquivo(texto: string): string {
  return String(texto || 'estudante')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
}

export async function exportarPaeePDF(paee: PaeeDocumento): Promise<void> {
  const brasaoDataUrl = await carregarBrasaoSpPng();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const marginX = 16;
  const contentW = pageWidth - marginX * 2; // 178
  const headerBottomY = 38.5;
  const contentStartY = 43.5;
  const footerLimitY = pageHeight - 16;

  const cabUnidade =
    paee.cabecalho?.unidadeRegional?.trim() || CABECALHO_PADRAO_CLOVIS.unidadeRegional;
  const cabEscola =
    paee.cabecalho?.escola?.trim() || paee.escola?.trim() || CABECALHO_PADRAO_CLOVIS.escola;
  const cabEndereco =
    paee.cabecalho?.endereco?.trim() || CABECALHO_PADRAO_CLOVIS.endereco;

  const desenharCabecalhoOficial = () => {
    // Brasão do Estado de São Paulo à esquerda
    if (brasaoDataUrl) {
      doc.addImage(brasaoDataUrl, 'PNG', marginX, 10, 21, 23.8);
    }

    const textCenterX = marginX + 24 + (contentW - 24) / 2;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('GOVERNO DO ESTADO DE SÃO PAULO', textCenterX, 14.2, { align: 'center' });

    doc.setFontSize(10);
    doc.text('SECRETARIA DA EDUCAÇÃO', textCenterX, 19.2, { align: 'center' });

    doc.setFontSize(9.2);
    doc.text(cabUnidade.toUpperCase(), textCenterX, 24.0, { align: 'center' });

    doc.setFontSize(9);
    doc.text(cabEscola, textCenterX, 28.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const endLinhas = doc.splitTextToSize(`Endereço: ${cabEndereco}`, contentW - 26);
    doc.text(endLinhas.slice(0, 2), textCenterX, 32.8, { align: 'center' });

    // Linha divisória institucional
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.35);
    doc.line(marginX, headerBottomY, pageWidth - marginX, headerBottomY);
  };

  let curY = contentStartY;

  const novaPagina = () => {
    doc.addPage();
    desenharCabecalhoOficial();
    curY = contentStartY;
  };

  const garantirEspaco = (alturaNecessaria: number) => {
    if (curY + alturaNecessaria > footerLimitY) {
      novaPagina();
    }
  };

  const escreverSecaoTitulo = (titulo: string) => {
    garantirEspaco(14);
    curY += 2;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, curY - 4.3, contentW, 6.8, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(15, 23, 42);
    doc.text(titulo, marginX + 2.5, curY + 0.3);
    curY += 6.2;
  };

  const escreverSubtitulo = (texto: string) => {
    garantirEspaco(9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(30, 41, 59);
    const linhas = doc.splitTextToSize(texto, contentW);
    doc.text(linhas, marginX, curY);
    curY += linhas.length * 4.4 + 1.5;
  };

  const escreverOrientacaoItalico = (texto: string) => {
    garantirEspaco(8);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const linhas = doc.splitTextToSize(texto, contentW);
    doc.text(linhas, marginX, curY);
    curY += linhas.length * 4.0 + 1.8;
  };

  const escreverBlocoDissertativo = (pergunta: string, resposta: string, minLinhasVazias = 2) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const pergLinhas = doc.splitTextToSize(pergunta, contentW);

    const textoLimpo = String(resposta || '').trim();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const respLinhas: string[] = textoLimpo
      ? doc.splitTextToSize(textoLimpo, contentW - 5)
      : [];

    // Garante que a pergunta e ao menos 3 linhas da resposta fiquem juntas na mesma página
    const alturaMinimaInicio = pergLinhas.length * 4.3 + 2.2 + Math.max(minLinhasVazias, Math.min(3, respLinhas.length || minLinhasVazias)) * 4.4 + 5;
    garantirEspaco(Math.min(alturaMinimaInicio, 55));

    // Pergunta
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pergLinhas, marginX, curY);
    curY += pergLinhas.length * 4.3 + 1.5;

    if (!textoLimpo) {
      // Espaço em branco formal com linhas sutis caso o campo não tenha sido preenchido
      const boxH = Math.max(10, minLinhasVazias * 5.2 + 2);
      garantirEspaco(boxH + 3);
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(252, 253, 255);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, curY - 1, contentW, boxH, 1, 1, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(148, 163, 184);
      doc.text('Não informado / Sem registros.', marginX + 2.5, curY + 4);
      curY += boxH + 3.2;
      return;
    }

    // Paginação segura linha por linha com barra lateral sutil
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);

    let idx = 0;
    const lineH = 4.4;
    while (idx < respLinhas.length) {
      const espacoDisponivel = footerLimitY - curY - 4;
      const maxLinhasNestaPagina = Math.max(1, Math.floor(espacoDisponivel / lineH));
      const fatia = respLinhas.slice(idx, idx + maxLinhasNestaPagina);
      const blocoH = fatia.length * lineH + 3.4;

      doc.setFillColor(250, 251, 253);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, curY - 1.2, contentW, blocoH, 1, 1, 'FD');

      // Barra de acento institucional à esquerda
      doc.setFillColor(30, 58, 138);
      doc.rect(marginX, curY - 1.2, 1.0, blocoH, 'F');

      doc.setTextColor(15, 23, 42);
      doc.text(fatia, marginX + 3.0, curY + 2.7);
      curY += blocoH + 2.6;
      idx += fatia.length;

      if (idx < respLinhas.length) {
        novaPagina();
      }
    }
  };

  const marcaCheck = (marcado: boolean) => (marcado ? '( X )' : '(   )');

  // ============== PÁGINA 1 ==============
  desenharCabecalhoOficial();

  // Título Principal do Documento
  const bimLabel = formatarBimestreLabel(paee.bimestre);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PLANO DE ATENDIMENTO EDUCACIONAL ESPECIALIZADO / PAEE', pageWidth / 2, curY, {
    align: 'center'
  });
  curY += 2.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${bimLabel}   ·   RA: ${paee.raAluno || '—'}`,
    pageWidth / 2,
    curY + 2.2,
    { align: 'center' }
  );
  curY += 7.2;

  // I - Informações do estudante
  escreverSecaoTitulo('I - Informações do estudante');
  escreverSubtitulo('1 - Dados pessoais e escolares');
  escreverSubtitulo('a) Identificação do estudante:');

  // Caixa limpa de dados pessoais
  garantirEspaco(17);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(252, 253, 255);
  doc.setLineWidth(0.2);
  doc.roundedRect(marginX, curY - 2, contentW, 14.5, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Nome Completo:', marginX + 2.5, curY + 2.5);
  doc.setFont('helvetica', 'normal');
  doc.text(paee.nomeCompleto || '—', marginX + 31, curY + 2.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Data de Nascimento:', marginX + 2.5, curY + 8.8);
  doc.setFont('helvetica', 'normal');
  doc.text(formatarDataBr(paee.dataNascimento), marginX + 37, curY + 8.8);

  doc.setFont('helvetica', 'bold');
  doc.text('Sexo:', marginX + 92, curY + 8.8);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${marcaCheck(paee.sexo === 'Feminino')} Feminino    ${marcaCheck(paee.sexo === 'Masculino')} Masculino`,
    marginX + 104,
    curY + 8.8
  );
  curY += 16.5;

  // b) Escolaridade
  escreverSubtitulo('b) Escolaridade');
  garantirEspaco(17);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(252, 253, 255);
  doc.roundedRect(marginX, curY - 2, contentW, 14.5, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Escola:', marginX + 2.5, curY + 2.5);
  doc.setFont('helvetica', 'normal');
  doc.text(paee.escola || cabEscola, marginX + 17, curY + 2.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Turno:', marginX + 2.5, curY + 8.8);
  doc.setFont('helvetica', 'normal');
  doc.text(paee.turno || '—', marginX + 15.5, curY + 8.8);

  doc.setFont('helvetica', 'bold');
  doc.text('Turma:', marginX + 64, curY + 8.8);
  doc.setFont('helvetica', 'normal');
  doc.text(paee.turma || '—', marginX + 77.5, curY + 8.8);

  doc.setFont('helvetica', 'bold');
  doc.text('Ano de Escolaridade:', marginX + 108, curY + 8.8);
  doc.setFont('helvetica', 'normal');
  const anoEscTxt = doc.splitTextToSize(paee.anoEscolaridade || '—', 32)[0] || '—';
  doc.text(anoEscTxt, marginX + 144, curY + 8.8);
  curY += 16.5;

  // c) Estudante elegível aos serviços da Educação Especial
  escreverSubtitulo('c) Estudante elegível aos serviços da Educação Especial');
  const elegSet = new Set(paee.elegibilidade || []);
  garantirEspaco(25);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);

  const colW = contentW / 2;
  for (let i = 0; i < PAEE_OPCOES_ELEGIBILIDADE.length; i += 2) {
    const leftOp = PAEE_OPCOES_ELEGIBILIDADE[i];
    const rightOp = PAEE_OPCOES_ELEGIBILIDADE[i + 1];

    doc.setFont('helvetica', elegSet.has(leftOp) ? 'bold' : 'normal');
    doc.text(`${marcaCheck(elegSet.has(leftOp))} ${leftOp}`, marginX + 1.5, curY);

    if (rightOp) {
      doc.setFont('helvetica', elegSet.has(rightOp) ? 'bold' : 'normal');
      doc.text(`${marcaCheck(elegSet.has(rightOp))} ${rightOp}`, marginX + colW + 1.5, curY);
    }
    curY += 5.2;
  }
  curY += 1.5;

  // d) Nível de Apoio
  escreverSubtitulo('d) Nível de Apoio');
  garantirEspaco(8);
  doc.setFontSize(9);
  let xNivel = marginX + 1.5;
  for (const nv of PAEE_NIVEIS_APOIO) {
    const isSel = paee.nivelApoio === nv;
    doc.setFont('helvetica', isSel ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    const label = `${marcaCheck(isSel)} ${nv}`;
    doc.text(label, xNivel, curY);
    xNivel += 38;
  }
  curY += 6;

  escreverBlocoDissertativo('Observações:', paee.observacoesNivelApoio, 2);

  // II - Informações identificadas no Estudo de Caso
  escreverSecaoTitulo('II - Informações identificadas no Estudo de Caso');
  escreverOrientacaoItalico('Fazer um breve relato do que foi observado no Estudo de Caso.');
  escreverBlocoDissertativo('Relato do Estudo de Caso:', paee.estudoDeCasoRelato, 3);

  // III - Apoios, Recursos e Serviços
  escreverSecaoTitulo('III - Apoios, Recursos e Serviços');
  escreverOrientacaoItalico(
    'A partir do Estudo de Caso, analisar e indicar os serviços que devem ser disponibilizados conforme necessidade do estudante.'
  );

  const servSet = new Set(paee.servicosApoio || []);
  const ativSet = new Set(paee.atividadesProfissionalApoio || []);

  for (const serv of PAEE_SERVICOS_APOIO) {
    garantirEspaco(7);
    const marcado = servSet.has(serv);
    doc.setFont('helvetica', marcado ? 'bold' : 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const linhasServ = doc.splitTextToSize(`${marcaCheck(marcado)} ${serv}`, contentW - 2);
    doc.text(linhasServ, marginX + 1.5, curY);
    curY += linhasServ.length * 4.5 + 1.0;

    if (serv === 'Serviço de Profissional de Apoio Escolar') {
      for (const ativ of PAEE_ATIVIDADES_PROFISSIONAL_APOIO) {
        const ativMarcada = ativSet.has(ativ);
        const linhasAtiv = doc.splitTextToSize(`${marcaCheck(ativMarcada)} ${ativ}`, contentW - 10);
        garantirEspaco(linhasAtiv.length * 4.2 + 1.2);
        doc.setFont('helvetica', ativMarcada ? 'bold' : 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(ativMarcada ? 15 : 51, ativMarcada ? 23 : 65, ativMarcada ? 42 : 85);
        doc.text(linhasAtiv, marginX + 8.5, curY);
        curY += linhasAtiv.length * 4.2 + 0.8;
      }
      curY += 1.8;
    }
  }
  curY += 1.5;

  // Campos dissertativos da Seção III (Página 2 do modelo)
  escreverBlocoDissertativo('Descrever os motivos para indicação do Apoio:', paee.motivosIndicacaoApoio, 2);

  escreverBlocoDissertativo(
    'Descrever as habilidades que serão desenvolvidas durante o Atendimento Educacional Especializado - AEE de forma complementar ou suplementar ao currículo:',
    paee.habilidadesDesenvolvidasAee,
    2
  );

  escreverBlocoDissertativo(
    'Descrever quais estratégias serão utilizadas para desenvolvimento das habilidades descritas no Atendimento Educacional Especializado (Sala de Recursos ou Modalidade Itinerante):',
    paee.estrategiasAee,
    2
  );

  // Planejamento Bimestral
  garantirEspaco(24);
  escreverSubtitulo(
    'Descreva o planejamento bimestral, apresentando as ações pedagógicas propostas para promover o desenvolvimento da aprendizagem do estudante:'
  );
  escreverBlocoDissertativo('1º Bimestre:', paee.planejamentoBimestral?.b1 || '', 2);
  escreverBlocoDissertativo('2º Bimestre:', paee.planejamentoBimestral?.b2 || '', 2);
  escreverBlocoDissertativo('3º Bimestre:', paee.planejamentoBimestral?.b3 || '', 2);
  escreverBlocoDissertativo('4º Bimestre:', paee.planejamentoBimestral?.b4 || '', 2);

  // Articulação e Recursos (Página 3 do modelo)
  escreverBlocoDissertativo(
    'Em relação ao Professor Regente de classes e turmas ou professor de componentes curriculares, registrar as informações necessárias, contribuindo com a atuação do Professor:',
    paee.orientacoesProfessorRegente,
    2
  );

  escreverBlocoDissertativo(
    'Em relação ao Projeto Ensino Colaborativo realizado no turno escolar, registrar as informações necessárias, contribuindo com a atuação do Professor Especializado atuante:',
    paee.orientacoesEnsinoColaborativo,
    2
  );

  escreverBlocoDissertativo(
    'Em relação à equipe gestora e outros profissionais da Escola (Gerente de Organização Escolar - GOE, Profissional de Apoio Escolar, merendeira, entre outros), registrar as informações necessárias, contribuindo com a atuação dos profissionais:',
    paee.orientacoesEquipeGestoraOutros,
    2
  );

  escreverBlocoDissertativo(
    'Descreva os materiais pedagógicos, recursos de acessibilidade e tecnologias assistivas que devem ser adaptados ou disponibilizados para garantir o acesso do estudante aos conteúdos curriculares:',
    paee.materiaisRecursosAcessibilidade,
    2
  );

  escreverBlocoDissertativo(
    'Indicar materiais e equipamentos a serem adquiridos pela Escola, por meio dos recursos do PDDE-Paulista:',
    paee.materiaisPddePaulista,
    2
  );

  escreverBlocoDissertativo(
    'Quais medidas a escola deve implementar para superar as barreiras identificadas no Estudo de Caso?',
    paee.medidasSuperacaoBarreiras,
    2
  );

  // ============== ASSINATURAS ==============
  escreverSecaoTitulo('ASSINATURAS');
  curY += 2;

  const desenharBlocoAssinaturaIndividual = (rotulo: string, nomePessoa?: string) => {
    garantirEspaco(21);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.7);
    doc.setTextColor(30, 41, 59);
    doc.text(rotulo, marginX, curY);
    curY += 9.5;

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.line(marginX, curY, marginX + 125, curY);

    if (nomePessoa && nomePessoa.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(nomePessoa.trim(), marginX, curY + 4.2);
      curY += 9.2;
    } else {
      curY += 6.2;
    }
  };

  desenharBlocoAssinaturaIndividual(
    'Nome, Carimbo e Assinatura do Diretor Escolar/Diretor de Escola:',
    paee.assinaturas?.diretor
  );

  desenharBlocoAssinaturaIndividual(
    'Nome e Assinatura do Coordenador de Gestão Pedagógica:',
    paee.assinaturas?.coordenadorGestaoPedagogica
  );

  desenharBlocoAssinaturaIndividual(
    'Nome e Assinatura do Professor Especializado:',
    paee.assinaturas?.professorEspecializado
  );

  desenharBlocoAssinaturaIndividual(
    'Nome e Assinatura do Professor Especializado do Projeto Ensino Colaborativo:',
    paee.assinaturas?.professorEnsinoColaborativo
  );

  // Professores Regentes (em grade limpa de 2 colunas)
  garantirEspaco(26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.setTextColor(30, 41, 59);
  const titReg = doc.splitTextToSize(
    'Assinatura dos Professores Regentes de classes e turmas ou professores de componentes curriculares:',
    contentW
  );
  doc.text(titReg, marginX, curY);
  curY += titReg.length * 4.2 + 3.5;

  const profs = Array.isArray(paee.assinaturas?.professoresRegentes)
    ? paee.assinaturas.professoresRegentes.filter((p) => p?.nome?.trim())
    : [];

  if (profs.length > 0) {
    const colGap = 10;
    const slotW = (contentW - colGap) / 2;
    for (let i = 0; i < profs.length; i += 2) {
      garantirEspaco(17);
      const p1 = profs[i];
      const p2 = profs[i + 1];

      const desenharSlotProf = (p: { nome: string; disciplina: string }, xPos: number) => {
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.28);
        doc.line(xPos, curY + 7, xPos + slotW, curY + 7);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(15, 23, 42);
        const nomeTrunc = doc.splitTextToSize(p.nome.trim(), slotW)[0] || p.nome.trim();
        doc.text(nomeTrunc, xPos, curY + 11);
        if (p.disciplina && p.disciplina.trim()) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.4);
          doc.setTextColor(71, 85, 105);
          const discTrunc = doc.splitTextToSize(p.disciplina.trim(), slotW)[0] || p.disciplina.trim();
          doc.text(discTrunc, xPos, curY + 14.5);
        }
      };

      desenharSlotProf(p1, marginX);
      if (p2) {
        desenharSlotProf(p2, marginX + slotW + colGap);
      }
      curY += 18.5;
    }
  } else {
    // 4 linhas em branco em 2 colunas caso nenhum professor esteja listado
    const colGap = 10;
    const slotW = (contentW - colGap) / 2;
    for (let r = 0; r < 2; r++) {
      garantirEspaco(14);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.28);
      doc.line(marginX, curY + 8, marginX + slotW, curY + 8);
      doc.line(marginX + slotW + colGap, curY + 8, marginX + slotW * 2 + colGap, curY + 8);
      curY += 13;
    }
  }

  curY += 3;

  // CIÊNCIA RESPONSÁVEL LEGAL
  garantirEspaco(24);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 2, contentW, 22, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('CIÊNCIA RESPONSÁVEL LEGAL:', marginX + 3, curY + 3);

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(marginX + 3, curY + 13, marginX + 118, curY + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(30, 41, 59);
  const nomeResp = paee.assinaturas?.responsavelLegal?.trim();
  doc.text(nomeResp ? `${nomeResp} (Responsável Legal)` : 'Assinatura do Responsável Legal', marginX + 3, curY + 17.2);

  doc.text('Data: ____ / ____ / ________', marginX + 126, curY + 13);
  curY += 26;

  // Cidade e Data por extenso no final do documento
  garantirEspaco(12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `São Bernardo do Campo, ${formatarDataExtenso(paee.assinaturas?.dataDocumento)}.`,
    pageWidth - marginX,
    curY + 4,
    { align: 'right' }
  );

  // Rodapé em todas as páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12.5, pageWidth - marginX, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${cabEscola} · PAEE (${bimLabel}) — ${paee.nomeCompleto || 'Estudante'}`,
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
  }

  const fileName = `PAEE_${paee.bimestre || '1B'}_${normalizarNomeArquivo(paee.nomeCompleto)}.pdf`;
  doc.save(fileName);
}

/**
 * Exportação Oficial em PDF (A4 Retrato) do RELATÓRIO DE ACOLHIMENTO (Bimestral)
 * Padrão SEDUC-SP · Unidade Regional de Ensino – São Bernardo do Campo · E. E. Prof. Clóvis de Lucca
 */
export async function exportarAcolhimentoPDF(acolhimento: AcolhimentoDocumento): Promise<void> {
  const brasaoDataUrl = await carregarBrasaoSpPng();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageWidth - marginX * 2;
  const headerBottomY = 38.5;
  const contentStartY = 44;
  const footerLimitY = pageHeight - 16;

  const cabUnidade =
    acolhimento.cabecalho?.unidadeRegional?.trim() || CABECALHO_PADRAO_CLOVIS.unidadeRegional;
  const cabEscola =
    acolhimento.cabecalho?.escola?.trim() || acolhimento.escola?.trim() || CABECALHO_PADRAO_CLOVIS.escola;
  const cabEndereco =
    acolhimento.cabecalho?.endereco?.trim() || CABECALHO_PADRAO_CLOVIS.endereco;
  const bimLabel = formatarBimestreLabel(acolhimento.bimestre);

  const desenharCabecalhoOficial = () => {
    if (brasaoDataUrl) {
      doc.addImage(brasaoDataUrl, 'PNG', marginX, 10, 21, 23.8);
    }

    const textCenterX = marginX + 24 + (contentW - 24) / 2;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('GOVERNO DO ESTADO DE SÃO PAULO', textCenterX, 14.2, { align: 'center' });

    doc.setFontSize(10);
    doc.text('SECRETARIA DA EDUCAÇÃO', textCenterX, 19.2, { align: 'center' });

    doc.setFontSize(9.2);
    doc.text(cabUnidade.toUpperCase(), textCenterX, 24.0, { align: 'center' });

    doc.setFontSize(9);
    doc.text(cabEscola, textCenterX, 28.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const endLinhas = doc.splitTextToSize(`Endereço: ${cabEndereco}`, contentW - 26);
    doc.text(endLinhas.slice(0, 2), textCenterX, 32.8, { align: 'center' });

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.35);
    doc.line(marginX, headerBottomY, pageWidth - marginX, headerBottomY);
  };

  let curY = contentStartY;

  const novaPagina = () => {
    doc.addPage();
    desenharCabecalhoOficial();
    curY = contentStartY;
  };

  const garantirEspaco = (alturaNecessaria: number) => {
    if (curY + alturaNecessaria > footerLimitY) {
      novaPagina();
    }
  };

  const escreverTextoEmCaixaPaginada = (texto: string, minAlturaVazia = 12) => {
    const textoLimpo = String(texto || '').trim();
    if (!textoLimpo) {
      garantirEspaco(minAlturaVazia + 3);
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(252, 253, 255);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, curY - 1, contentW, minAlturaVazia, 1, 1, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(148, 163, 184);
      doc.text('Sem observações adicionais registradas.', marginX + 2.5, curY + 4.5);
      curY += minAlturaVazia + 3.5;
      return;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const linhas: string[] = doc.splitTextToSize(textoLimpo, contentW - 5.5);
    const lineH = 4.4;
    let idx = 0;

    while (idx < linhas.length) {
      const espacoDisponivel = footerLimitY - curY - 4;
      const maxLinhas = Math.max(1, Math.floor(espacoDisponivel / lineH));
      const fatia = linhas.slice(idx, idx + maxLinhas);
      const blocoH = fatia.length * lineH + 3.4;

      doc.setFillColor(250, 251, 253);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, curY - 1.2, contentW, blocoH, 1, 1, 'FD');

      doc.setFillColor(30, 58, 138);
      doc.rect(marginX, curY - 1.2, 1.0, blocoH, 'F');

      doc.setTextColor(15, 23, 42);
      doc.text(fatia, marginX + 3.2, curY + 2.7);
      curY += blocoH + 2.8;
      idx += fatia.length;

      if (idx < linhas.length) {
        novaPagina();
      }
    }
  };

  // ============== PÁGINA 1 ==============
  desenharCabecalhoOficial();

  // Título Principal
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('RELATÓRIO DE ACOLHIMENTO', pageWidth / 2, curY, { align: 'center' });
  curY += 2.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${bimLabel}   ·   RA: ${acolhimento.raAluno || '—'}`,
    pageWidth / 2,
    curY + 2.2,
    { align: 'center' }
  );
  curY += 8;

  // Bloco de Identificação (fiel ao modelo oficial)
  garantirEspaco(34);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(252, 253, 255);
  doc.setLineWidth(0.22);
  doc.roundedRect(marginX, curY - 2.5, contentW, 31, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Escola:', marginX + 3, curY + 2.5);
  doc.setFont('helvetica', 'normal');
  doc.text(acolhimento.escola || cabEscola, marginX + 18, curY + 2.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Aluno(a):', marginX + 3, curY + 9);
  doc.setFont('helvetica', 'normal');
  doc.text(acolhimento.nomeAluno || '—', marginX + 21, curY + 9);

  doc.setFont('helvetica', 'bold');
  doc.text('Série/Ano:', marginX + 3, curY + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.text(acolhimento.serieAno || '—', marginX + 23, curY + 15.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Data do acolhimento/orientação inicial:', marginX + 3, curY + 22);
  doc.setFont('helvetica', 'normal');
  doc.text(formatarDataBr(acolhimento.dataAcolhimentoInicial), marginX + 68, curY + 22);

  doc.setFont('helvetica', 'bold');
  doc.text('Data do retorno bimestral:', marginX + 106, curY + 22);
  doc.setFont('helvetica', 'normal');
  doc.text(formatarDataBr(acolhimento.dataRetornoBimestral), marginX + 150, curY + 22);

  curY += 34;

  // I. Eixos norteadores para Acolhimento e Orientação Inicial:
  garantirEspaco(14);
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 4.3, contentW, 6.8, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text('I. Eixos norteadores para Acolhimento e Orientação Inicial:', marginX + 2.5, curY + 0.3);
  curY += 7.2;

  const marca = (ok: boolean) => (ok ? '( X )' : '(   )');

  const itensEixo: Array<{ titulo: string; marcado: boolean; texto: string }> = [
    {
      titulo: 'Apresentar o relatório final do Estudo de Caso;',
      marcado: Boolean(acolhimento.eixos?.relatorioEstudoCasoApresentado),
      texto: acolhimento.eixos?.relatorioEstudoCasoTexto || ''
    },
    {
      titulo: 'Apresentar quais apoios, recursos e serviços serão disponibilizados ao estudante;',
      marcado: Boolean(acolhimento.eixos?.apoiosRecursosApresentados),
      texto: acolhimento.eixos?.apoiosRecursosTexto || ''
    },
    {
      titulo: 'Apresentar os objetivos e Metas do Plano de Atendimento Educacional Especializado - PAEE;',
      marcado: Boolean(acolhimento.eixos?.objetivosMetasPaeeApresentados),
      texto: acolhimento.eixos?.objetivosMetasPaeeTexto || ''
    },
    {
      titulo: 'Explicar sobre como se dará a frequência e organização do atendimento;',
      marcado: Boolean(acolhimento.eixos?.frequenciaOrganizacaoExplicada),
      texto: acolhimento.eixos?.frequenciaOrganizacaoTexto || ''
    }
  ];

  for (const item of itensEixo) {
    garantirEspaco(14);
    doc.setFont('helvetica', item.marcado ? 'bold' : 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    const linhasTit = doc.splitTextToSize(`${marca(item.marcado)} ${item.titulo}`, contentW);
    doc.text(linhasTit, marginX, curY);
    curY += linhasTit.length * 4.5 + 1.5;

    if (item.texto.trim()) {
      escreverTextoEmCaixaPaginada(item.texto, 10);
    } else {
      curY += 1.5;
    }
  }

  // 5º Eixo: Orientações de como a família poderá apoiar em casa:
  garantirEspaco(18);
  curY += 1;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Orientações de como a família poderá apoiar em casa:', marginX, curY);
  curY += 4.8;
  escreverTextoEmCaixaPaginada(acolhimento.eixos?.orientacoesFamiliaCasa || '', 16);

  // ============== ASSINATURAS ==============
  garantirEspaco(14);
  curY += 2;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 4.3, contentW, 6.8, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text('ASSINATURAS', marginX + 2.5, curY + 0.3);
  curY += 7.5;

  const desenharAssinaturaLinha = (rotulo: string, nomePessoa?: string) => {
    garantirEspaco(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    doc.text(rotulo, marginX, curY);
    curY += 9.2;

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.line(marginX, curY, marginX + 125, curY);

    if (nomePessoa && nomePessoa.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(nomePessoa.trim(), marginX, curY + 4.2);
      curY += 9.2;
    } else {
      curY += 6.2;
    }
  };

  desenharAssinaturaLinha(
    'Nome, Carimbo e Assinatura do Diretor Escolar/Diretor de Escola:',
    acolhimento.assinaturas?.diretor
  );

  desenharAssinaturaLinha(
    'Assinatura do Coordenador de Gestão Pedagógica:',
    acolhimento.assinaturas?.coordenadorGestaoPedagogica
  );

  desenharAssinaturaLinha(
    'Assinatura do(a) professor(a) especializado(a):',
    acolhimento.assinaturas?.professorEspecializado
  );

  // Professores Regentes
  garantirEspaco(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  const titReg = doc.splitTextToSize(
    'Assinatura dos Professores Regentes de classes e turmas ou professores de componentes curriculares:',
    contentW
  );
  doc.text(titReg, marginX, curY);
  curY += titReg.length * 4.2 + 3.2;

  const profs = Array.isArray(acolhimento.assinaturas?.professoresRegentes)
    ? acolhimento.assinaturas.professoresRegentes.filter((p) => p?.nome?.trim())
    : [];

  if (profs.length > 0) {
    const colGap = 10;
    const slotW = (contentW - colGap) / 2;
    for (let i = 0; i < profs.length; i += 2) {
      garantirEspaco(17);
      const p1 = profs[i];
      const p2 = profs[i + 1];

      const desenharSlot = (p: { nome: string; disciplina: string }, xPos: number) => {
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.28);
        doc.line(xPos, curY + 7, xPos + slotW, curY + 7);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(15, 23, 42);
        const nomeTrunc = doc.splitTextToSize(p.nome.trim(), slotW)[0] || p.nome.trim();
        doc.text(nomeTrunc, xPos, curY + 11);
        if (p.disciplina && p.disciplina.trim()) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.4);
          doc.setTextColor(71, 85, 105);
          const discTrunc = doc.splitTextToSize(p.disciplina.trim(), slotW)[0] || p.disciplina.trim();
          doc.text(discTrunc, xPos, curY + 14.5);
        }
      };

      desenharSlot(p1, marginX);
      if (p2) {
        desenharSlot(p2, marginX + slotW + colGap);
      }
      curY += 18.2;
    }
  } else {
    const colGap = 10;
    const slotW = (contentW - colGap) / 2;
    for (let r = 0; r < 2; r++) {
      garantirEspaco(13);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.28);
      doc.line(marginX, curY + 8, marginX + slotW, curY + 8);
      doc.line(marginX + slotW + colGap, curY + 8, marginX + slotW * 2 + colGap, curY + 8);
      curY += 12.5;
    }
  }

  curY += 2.5;

  // Assinatura do responsável
  garantirEspaco(23);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 2, contentW, 21, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Assinatura do responsável:', marginX + 3, curY + 3);

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(marginX + 3, curY + 12.5, marginX + 118, curY + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(30, 41, 59);
  const nomeResp = acolhimento.assinaturas?.responsavelLegal?.trim();
  doc.text(nomeResp ? `${nomeResp} (Responsável Legal)` : 'Responsável Legal pelo(a) Estudante', marginX + 3, curY + 16.8);
  doc.text('Data: ____ / ____ / ________', marginX + 126, curY + 12.5);
  curY += 25;

  // Cidade e Data por extenso no final do documento
  garantirEspaco(12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `São Bernardo do Campo, ${formatarDataExtenso(
      acolhimento.assinaturas?.dataDocumento ||
        acolhimento.dataRetornoBimestral ||
        acolhimento.dataAcolhimentoInicial
    )}.`,
    pageWidth - marginX,
    curY + 4,
    { align: 'right' }
  );

  // Rodapé em todas as páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12.5, pageWidth - marginX, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${cabEscola} · Relatório de Acolhimento (${bimLabel}) — ${acolhimento.nomeAluno || 'Estudante'}`,
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
  }

  const fileName = `Acolhimento_${acolhimento.bimestre || '1B'}_${normalizarNomeArquivo(acolhimento.nomeAluno)}.pdf`;
  doc.save(fileName);
}

/**
 * Exportação Oficial em PDF (A4 Retrato) do RELATÓRIO DE ORIENTAÇÃO E RETORNO BIMESTRAL AOS PAIS OU RESPONSÁVEIS SOBRE O PAEE
 * Padrão SEDUC-SP · Unidade Regional de Ensino – São Bernardo do Campo · E. E. Prof. Clóvis de Lucca
 */
export async function exportarRelatorioBimestralPDF(
  relatorio: RelatorioBimestralAeeDocumento
): Promise<void> {
  const brasaoDataUrl = await carregarBrasaoSpPng();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageWidth - marginX * 2;
  const headerBottomY = 38.5;
  const contentStartY = 44;
  const footerLimitY = pageHeight - 16;

  const cabUnidade =
    relatorio.cabecalho?.unidadeRegional?.trim() || CABECALHO_PADRAO_CLOVIS.unidadeRegional;
  const cabEscola =
    relatorio.cabecalho?.escola?.trim() || relatorio.escola?.trim() || CABECALHO_PADRAO_CLOVIS.escola;
  const cabEndereco =
    relatorio.cabecalho?.endereco?.trim() || CABECALHO_PADRAO_CLOVIS.endereco;
  const bimLabel = formatarBimestreLabel(relatorio.bimestre);

  const desenharCabecalhoOficial = () => {
    if (brasaoDataUrl) {
      doc.addImage(brasaoDataUrl, 'PNG', marginX, 10, 21, 23.8);
    }

    const textCenterX = marginX + 24 + (contentW - 24) / 2;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('GOVERNO DO ESTADO DE SÃO PAULO', textCenterX, 14.2, { align: 'center' });

    doc.setFontSize(10);
    doc.text('SECRETARIA DA EDUCAÇÃO', textCenterX, 19.2, { align: 'center' });

    doc.setFontSize(9.2);
    doc.text(cabUnidade.toUpperCase(), textCenterX, 24.0, { align: 'center' });

    doc.setFontSize(9);
    doc.text(cabEscola, textCenterX, 28.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const endLinhas = doc.splitTextToSize(`Endereço: ${cabEndereco}`, contentW - 26);
    doc.text(endLinhas.slice(0, 2), textCenterX, 32.8, { align: 'center' });

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.35);
    doc.line(marginX, headerBottomY, pageWidth - marginX, headerBottomY);
  };

  let curY = contentStartY;

  const novaPagina = () => {
    doc.addPage();
    desenharCabecalhoOficial();
    curY = contentStartY;
  };

  const garantirEspaco = (alturaNecessaria: number) => {
    if (curY + alturaNecessaria > footerLimitY) {
      novaPagina();
    }
  };

  const escreverPerguntaEResposta = (pergunta: string, resposta: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.1);
    const pergLinhas: string[] = doc.splitTextToSize(pergunta, contentW);

    const textoLimpo = String(resposta || '').trim();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const respLinhas: string[] = textoLimpo
      ? doc.splitTextToSize(textoLimpo, contentW - 5.5)
      : [];

    const alturaMinimaInicio =
      pergLinhas.length * 4.4 +
      2.2 +
      Math.max(2, Math.min(3, respLinhas.length || 2)) * 4.4 +
      5;
    garantirEspaco(Math.min(alturaMinimaInicio, 55));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.1);
    doc.setTextColor(15, 23, 42);
    doc.text(pergLinhas, marginX, curY);
    curY += pergLinhas.length * 4.4 + 1.6;

    if (!textoLimpo) {
      const boxH = 14;
      garantirEspaco(boxH + 3);
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(252, 253, 255);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, curY - 1, contentW, boxH, 1, 1, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(148, 163, 184);
      doc.text('Não informado / Sem registros.', marginX + 2.5, curY + 5);
      curY += boxH + 3.6;
      return;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const lineH = 4.4;
    let idx = 0;

    while (idx < respLinhas.length) {
      const espacoDisponivel = footerLimitY - curY - 4;
      const maxLinhas = Math.max(1, Math.floor(espacoDisponivel / lineH));
      const fatia = respLinhas.slice(idx, idx + maxLinhas);
      const blocoH = fatia.length * lineH + 3.4;

      doc.setFillColor(250, 251, 253);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.roundedRect(marginX, curY - 1.2, contentW, blocoH, 1, 1, 'FD');

      doc.setFillColor(30, 58, 138);
      doc.rect(marginX, curY - 1.2, 1.0, blocoH, 'F');

      doc.setTextColor(15, 23, 42);
      doc.text(fatia, marginX + 3.2, curY + 2.7);
      curY += blocoH + 3.2;
      idx += fatia.length;

      if (idx < respLinhas.length) {
        novaPagina();
      }
    }
  };

  // ============== PÁGINA 1 ==============
  desenharCabecalhoOficial();

  // Título Principal (idêntico ao modelo SEDUC-SP)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const titLinhas = doc.splitTextToSize(
    'RELATÓRIO DE ORIENTAÇÃO E RETORNO BIMESTRAL AOS PAIS OU RESPONSÁVEIS SOBRE O PLANO DE ATENDIMENTO EDUCACIONAL ESPECIALIZADO - PAEE',
    contentW
  );
  doc.text(titLinhas, pageWidth / 2, curY, { align: 'center' });
  curY += titLinhas.length * 4.8 + 1.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Alinhamento bimestral com a família', pageWidth / 2, curY, { align: 'center' });
  curY += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`${bimLabel}   ·   RA: ${relatorio.raAluno || '—'}`, pageWidth / 2, curY, { align: 'center' });
  curY += 6.5;

  // Bloco de Identificação
  garantirEspaco(29);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(252, 253, 255);
  doc.setLineWidth(0.22);
  doc.roundedRect(marginX, curY - 2.5, contentW, 25.5, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Escola:', marginX + 3, curY + 2.5);
  doc.setFont('helvetica', 'normal');
  doc.text(relatorio.escola || cabEscola, marginX + 18, curY + 2.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Aluno(a):', marginX + 3, curY + 9);
  doc.setFont('helvetica', 'normal');
  doc.text(relatorio.nomeAluno || '—', marginX + 21, curY + 9);

  doc.setFont('helvetica', 'bold');
  doc.text('Série/Ano:', marginX + 3, curY + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.text(relatorio.serieAno || '—', marginX + 23, curY + 15.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Data:', marginX + 108, curY + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.text(formatarDataBr(relatorio.dataRelatorio), marginX + 120, curY + 15.5);

  curY += 29;

  // As 5 perguntas numeradas do modelo oficial
  for (const q of RELATORIO_BIMESTRAL_PERGUNTAS) {
    escreverPerguntaEResposta(q.enunciado, relatorio.respostas?.[q.key] || '');
  }

  // ============== ASSINATURAS ==============
  garantirEspaco(14);
  curY += 2;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 4.3, contentW, 6.8, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text('ASSINATURAS', marginX + 2.5, curY + 0.3);
  curY += 7.5;

  const desenharAssinaturaLinha = (rotulo: string, nomePessoa?: string) => {
    garantirEspaco(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    doc.text(rotulo, marginX, curY);
    curY += 9.2;

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.line(marginX, curY, marginX + 125, curY);

    if (nomePessoa && nomePessoa.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(nomePessoa.trim(), marginX, curY + 4.2);
      curY += 9.2;
    } else {
      curY += 6.2;
    }
  };

  desenharAssinaturaLinha(
    'Nome, Carimbo e Assinatura do Diretor Escolar/Diretor de Escola:',
    relatorio.assinaturas?.diretor
  );

  desenharAssinaturaLinha(
    'Assinatura do Coordenador de Gestão Pedagógica:',
    relatorio.assinaturas?.coordenadorGestaoPedagogica
  );

  desenharAssinaturaLinha(
    'Assinatura do(a) professor(a) especializado(a):',
    relatorio.assinaturas?.professorEspecializado
  );

  // Professores Regentes
  garantirEspaco(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  const titReg = doc.splitTextToSize(
    'Assinatura dos Professores Regentes de classes e turmas ou professores de componentes curriculares:',
    contentW
  );
  doc.text(titReg, marginX, curY);
  curY += titReg.length * 4.2 + 3.2;

  const profs = Array.isArray(relatorio.assinaturas?.professoresRegentes)
    ? relatorio.assinaturas.professoresRegentes.filter((p) => p?.nome?.trim())
    : [];

  if (profs.length > 0) {
    const colGap = 10;
    const slotW = (contentW - colGap) / 2;
    for (let i = 0; i < profs.length; i += 2) {
      garantirEspaco(17);
      const p1 = profs[i];
      const p2 = profs[i + 1];

      const desenharSlot = (p: { nome: string; disciplina: string }, xPos: number) => {
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.28);
        doc.line(xPos, curY + 7, xPos + slotW, curY + 7);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(15, 23, 42);
        const nomeTrunc = doc.splitTextToSize(p.nome.trim(), slotW)[0] || p.nome.trim();
        doc.text(nomeTrunc, xPos, curY + 11);
        if (p.disciplina && p.disciplina.trim()) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.4);
          doc.setTextColor(71, 85, 105);
          const discTrunc = doc.splitTextToSize(p.disciplina.trim(), slotW)[0] || p.disciplina.trim();
          doc.text(discTrunc, xPos, curY + 14.5);
        }
      };

      desenharSlot(p1, marginX);
      if (p2) {
        desenharSlot(p2, marginX + slotW + colGap);
      }
      curY += 18.2;
    }
  } else {
    const colGap = 10;
    const slotW = (contentW - colGap) / 2;
    for (let r = 0; r < 2; r++) {
      garantirEspaco(13);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.28);
      doc.line(marginX, curY + 8, marginX + slotW, curY + 8);
      doc.line(marginX + slotW + colGap, curY + 8, marginX + slotW * 2 + colGap, curY + 8);
      curY += 12.5;
    }
  }

  curY += 2.5;

  // Assinatura do responsável
  garantirEspaco(23);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 2, contentW, 21, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Assinatura do responsável:', marginX + 3, curY + 3);

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(marginX + 3, curY + 12.5, marginX + 118, curY + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(30, 41, 59);
  const nomeResp = relatorio.assinaturas?.responsavelLegal?.trim();
  doc.text(
    nomeResp ? `${nomeResp} (Responsável Legal)` : 'Responsável Legal pelo(a) Estudante',
    marginX + 3,
    curY + 16.8
  );
  doc.text('Data: ____ / ____ / ________', marginX + 126, curY + 12.5);
  curY += 25;

  // Cidade e Data por extenso no final do documento
  garantirEspaco(12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `São Bernardo do Campo, ${formatarDataExtenso(
      relatorio.assinaturas?.dataDocumento || relatorio.dataRelatorio
    )}.`,
    pageWidth - marginX,
    curY + 4,
    { align: 'right' }
  );

  // Rodapé em todas as páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12.5, pageWidth - marginX, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${cabEscola} · Relatório Bimestral AEE (${bimLabel}) — ${relatorio.nomeAluno || 'Estudante'}`,
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
  }

  const fileName = `Relatorio_Bimestral_AEE_${relatorio.bimestre || '1B'}_${normalizarNomeArquivo(
    relatorio.nomeAluno
  )}.pdf`;
  doc.save(fileName);
}

/**
 * Exportação Oficial em PDF (A4 Retrato) do ESTUDO DE CASO (Anual)
 * Padrão SEDUC-SP · Unidade Regional de Ensino – São Bernardo do Campo · E. E. Prof. Clóvis de Lucca
 */
export async function exportarEstudoDeCasoPDF(estudo: EstudoDeCasoAeeDocumento): Promise<void> {
  const brasaoDataUrl = await carregarBrasaoSpPng();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageWidth - marginX * 2;
  const headerBottomY = 38.5;
  const contentStartY = 43.5;
  const footerLimitY = pageHeight - 16;

  const cabUnidade =
    estudo.cabecalho?.unidadeRegional?.trim() || CABECALHO_PADRAO_CLOVIS.unidadeRegional;
  const cabEscola =
    estudo.cabecalho?.escola?.trim() || estudo.escola?.trim() || CABECALHO_PADRAO_CLOVIS.escola;
  const cabEndereco =
    estudo.cabecalho?.endereco?.trim() || CABECALHO_PADRAO_CLOVIS.endereco;

  const desenharCabecalhoOficial = () => {
    if (brasaoDataUrl) {
      doc.addImage(brasaoDataUrl, 'PNG', marginX, 10, 21, 23.8);
    }

    const textCenterX = marginX + 24 + (contentW - 24) / 2;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('GOVERNO DO ESTADO DE SÃO PAULO', textCenterX, 14.2, { align: 'center' });

    doc.setFontSize(10);
    doc.text('SECRETARIA DA EDUCAÇÃO', textCenterX, 19.2, { align: 'center' });

    doc.setFontSize(9.2);
    doc.text(cabUnidade.toUpperCase(), textCenterX, 24.0, { align: 'center' });

    doc.setFontSize(9);
    doc.text(cabEscola, textCenterX, 28.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const endLinhas = doc.splitTextToSize(`Endereço: ${cabEndereco}`, contentW - 26);
    doc.text(endLinhas.slice(0, 2), textCenterX, 32.8, { align: 'center' });

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.35);
    doc.line(marginX, headerBottomY, pageWidth - marginX, headerBottomY);
  };

  let curY = contentStartY;

  const novaPagina = () => {
    doc.addPage();
    desenharCabecalhoOficial();
    curY = contentStartY;
  };

  const garantirEspaco = (alturaNecessaria: number) => {
    if (curY + alturaNecessaria > footerLimitY) {
      novaPagina();
    }
  };

  const escreverSecaoTitulo = (titulo: string) => {
    garantirEspaco(14);
    curY += 2;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, curY - 4.3, contentW, 6.8, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(titulo, marginX + 2.5, curY + 0.3);
    curY += 6.2;
  };

  const escreverCampoLinha = (rotulo: string, valor: string) => {
    garantirEspaco(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    const rotuloW = doc.getTextWidth(rotulo) + 1.5;
    doc.text(rotulo, marginX, curY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const valTxt = String(valor || '').trim() || '—';
    const linhas = doc.splitTextToSize(valTxt, Math.max(40, contentW - rotuloW));
    doc.text(linhas[0] || '—', marginX + rotuloW, curY);
    curY += 5.0;
    if (linhas.length > 1) {
      for (let i = 1; i < linhas.length; i++) {
        garantirEspaco(5);
        doc.text(linhas[i], marginX, curY);
        curY += 4.5;
      }
    }
  };

  const escreverBlocoDissertativo = (tituloCampo: string, resposta: string, minLinhasVazias = 3) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const titLinhas = tituloCampo ? doc.splitTextToSize(tituloCampo, contentW) : [];

    const textoLimpo = String(resposta || '').trim();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    const respLinhas: string[] = textoLimpo
      ? doc.splitTextToSize(textoLimpo, contentW - 5)
      : [];

    const lineH = 4.4;
    const neededHeader = titLinhas.length * 4.3 + (titLinhas.length ? 2.0 : 0) + 12;
    garantirEspaco(neededHeader);

    if (titLinhas.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(titLinhas, marginX, curY);
      curY += titLinhas.length * 4.3 + 1.4;
    }

    if (respLinhas.length === 0) {
      const boxH = minLinhasVazias * 5.2 + 3;
      garantirEspaco(boxH + 2);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.22);
      doc.roundedRect(marginX, curY - 1.5, contentW, boxH, 1, 1, 'S');
      for (let i = 1; i <= minLinhasVazias; i++) {
        const yLine = curY - 1.5 + i * 5.2;
        doc.setDrawColor(226, 232, 240);
        doc.line(marginX + 2.5, yLine, marginX + contentW - 2.5, yLine);
      }
      curY += boxH + 3.0;
      return;
    }

    let idx = 0;
    while (idx < respLinhas.length) {
      const espacoDisp = footerLimitY - curY - 4;
      const linhasCabem = Math.max(2, Math.floor((espacoDisp - 3.5) / lineH));
      const slice = respLinhas.slice(idx, idx + linhasCabem);
      const boxH = slice.length * lineH + 4.0;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.22);
      doc.roundedRect(marginX, curY - 1.5, contentW, boxH, 1, 1, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(slice, marginX + 2.5, curY + 2.5);

      curY += boxH + 2.5;
      idx += slice.length;

      if (idx < respLinhas.length) {
        novaPagina();
      }
    }
    curY += 1.0;
  };

  // Página 1
  desenharCabecalhoOficial();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('ESTUDO DE CASO', pageWidth / 2, curY + 2.5, { align: 'center' });
  curY += 9.5;

  // I - Das informações Gerais do Estudante
  escreverSecaoTitulo('I - Das informações Gerais do Estudante:');
  escreverCampoLinha('Nome do estudante:', estudo.nomeEstudante || '');

  // Data de nascimento + Idade na mesma linha
  garantirEspaco(7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  doc.text('Data de nascimento:', marginX, curY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(formatarDataBr(estudo.dataNascimento), marginX + 34, curY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('Idade:', marginX + 95, curY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(estudo.idade?.trim() || '—', marginX + 107, curY);
  curY += 5.2;

  escreverCampoLinha('Escola:', estudo.escola || cabEscola);

  // Ano/série + Turno
  garantirEspaco(7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  doc.text('Ano/série:', marginX, curY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(estudo.anoSerie?.trim() || '—', marginX + 18, curY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('Turno:', marginX + 95, curY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(estudo.turno?.trim() || '—', marginX + 108, curY);
  curY += 5.2;

  escreverCampoLinha('Endereço residencial:', estudo.enderecoResidencial || '');
  escreverCampoLinha('Responsáveis:', estudo.responsaveis || '');
  escreverCampoLinha('Telefone:', estudo.telefone || '');
  escreverCampoLinha(
    'Em caso de emergência, a quem contatar? (nome/telefone/WhatsApp/outros):',
    estudo.contatoEmergencia || ''
  );

  // Elegibilidade
  curY += 1.5;
  garantirEspaco(32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Estudante elegível aos serviços da Educação Especial:', marginX, curY);
  curY += 5.0;

  const elegSet = new Set((estudo.elegibilidade || []).map((e) => e.trim()));
  const colW = contentW / 2;
  for (let i = 0; i < ESTUDO_CASO_ELEGIBILIDADE.length; i += 2) {
    garantirEspaco(5.5);
    const op1 = ESTUDO_CASO_ELEGIBILIDADE[i];
    const op2 = ESTUDO_CASO_ELEGIBILIDADE[i + 1];

    const renderOp = (op: string, xPos: number) => {
      const marcado = elegSet.has(op);
      const label =
        op === 'Outros' && estudo.elegibilidadeOutros?.trim()
          ? `Outros: ${estudo.elegibilidadeOutros.trim()}`
          : op;
      doc.setFont('helvetica', marcado ? 'bold' : 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(15, 23, 42);
      const txt = doc.splitTextToSize(`${marcado ? '( X )' : '(   )'} ${label}`, colW - 3)[0] || '';
      doc.text(txt, xPos, curY);
    };

    renderOp(op1, marginX);
    if (op2) renderOp(op2, marginX + colW);
    curY += 4.8;
  }

  // II - Identificação do Nível de Apoio
  escreverSecaoTitulo('II - Identificação do Nível de Apoio:');
  for (const nivel of ESTUDO_CASO_NIVEIS_APOIO) {
    const marcado = estudo.nivelApoio === nivel.value;
    const descLinhas = doc.splitTextToSize(nivel.resumo, contentW - 6);
    garantirEspaco(6 + descLinhas.length * 4.0 + 3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${marcado ? '( X )' : '(   )'} ${nivel.titulo}`, marginX, curY);
    curY += 4.3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(descLinhas, marginX + 4, curY);
    curY += descLinhas.length * 3.9 + 2.5;
  }

  // III - Informações Coletadas do/ sobre o Estudante
  escreverSecaoTitulo('III - Informações Coletadas do/ sobre o Estudante:');
  escreverBlocoDissertativo('', estudo.informacoesSobreEstudante || '', 4);

  // IV - Informações Coletadas da/ sobre a Escola
  escreverSecaoTitulo('IV - Informações Coletadas da/ sobre a Escola:');
  escreverBlocoDissertativo('', estudo.informacoesSobreEscola || '', 4);

  // V - Informações Coletadas da/ sobre a Família e/ou Responsáveis
  escreverSecaoTitulo('V - Informações Coletadas da/ sobre a Família e/ou Responsáveis:');
  escreverBlocoDissertativo('', estudo.informacoesSobreFamilia || '', 4);

  // Tabela de Acompanhamentos Clínicos/Terapêuticos
  const acomps = Array.isArray(estudo.acompanhamentosClinicos)
    ? estudo.acompanhamentosClinicos.filter(
        (a) => a.especialidade || a.profissional || a.contato || a.local || a.horario || a.diasSemana
      )
    : [];

  garantirEspaco(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Acompanhamento clínico ou terapêutico:', marginX, curY);
  curY += 4.5;

  const colsClin = [
    { key: 'especialidade', label: 'Especialidade', w: 32 },
    { key: 'profissional', label: 'Profissional', w: 34 },
    { key: 'contato', label: 'Contato', w: 28 },
    { key: 'local', label: 'Local', w: 34 },
    { key: 'horario', label: 'Horário', w: 22 },
    { key: 'diasSemana', label: 'Dias da Semana', w: 28 }
  ] as const;

  const desenharCabecalhoTabelaClin = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.22);
    doc.rect(marginX, curY - 3.5, contentW, 6.2, 'FD');
    let cx = marginX;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);
    for (const c of colsClin) {
      doc.text(c.label, cx + 1.5, curY + 0.5);
      cx += c.w;
      if (cx < marginX + contentW - 0.5) {
        doc.line(cx, curY - 3.5, cx, curY + 2.7);
      }
    }
    curY += 2.7;
  };

  desenharCabecalhoTabelaClin();

  const linhasClin =
    acomps.length > 0
      ? acomps
      : [{ especialidade: '—', profissional: '—', contato: '—', local: '—', horario: '—', diasSemana: '—' }];

  for (const item of linhasClin) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    const cellLines = colsClin.map((c) => doc.splitTextToSize(String(item[c.key] || '—'), c.w - 2.5));
    const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
    const rowH = maxLines * 3.6 + 2.8;

    if (curY + rowH > footerLimitY) {
      novaPagina();
      curY += 2;
      desenharCabecalhoTabelaClin();
    }

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, curY, contentW, rowH, 'S');
    let cx = marginX;
    doc.setTextColor(15, 23, 42);
    colsClin.forEach((c, idx) => {
      doc.text(cellLines[idx], cx + 1.3, curY + 3.4);
      cx += c.w;
      if (cx < marginX + contentW - 0.5) {
        doc.line(cx, curY, cx, curY + rowH);
      }
    });
    curY += rowH;
  }

  curY += 4.5;
  garantirEspaco(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.setTextColor(15, 23, 42);
  const authPerg = doc.splitTextToSize(
    'A fim de desenvolver um melhor trabalho pedagógico, a Escola poderá contatar os profissionais que atendem o estudante?',
    contentW
  );
  doc.text(authPerg, marginX, curY);
  curY += authPerg.length * 4.2 + 1.5;

  const autSim = estudo.autorizaContatoProfissionais === 'SIM';
  const autNao = estudo.autorizaContatoProfissionais === 'NÃO';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.7);
  doc.text(
    `${autSim ? '( X )' : '(   )'} SIM    ${autNao ? '( X )' : '(   )'} NÃO   Especificar: ${
      estudo.especificarAutorizacaoContato?.trim() || '—'
    }`,
    marginX,
    curY
  );
  curY += 5.2;
  if (estudo.justificativaNaoContato?.trim()) {
    escreverCampoLinha('Se não, justificar:', estudo.justificativaNaoContato);
  }
  escreverCampoLinha('E-mail para contato:', estudo.emailContatoProfissionais || '');

  // VI - Informações coletadas pelo Professor Especializado da Educação Especial
  escreverSecaoTitulo(
    'VI - Informações coletadas pelo Professor Especializado da Educação Especial durante o Estudo de Caso:'
  );

  garantirEspaco(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Nível de proficiência em leitura, escrita, Libras e Braille:', marginX, curY);
  curY += 4.8;

  const alfaSet = new Set((estudo.proficienciaLeituraEscritaNivel || []).map((v) => v.trim()));
  for (let i = 0; i < ESTUDO_CASO_NIVEIS_ALFABETIZACAO.length; i += 2) {
    garantirEspaco(5.2);
    const n1 = ESTUDO_CASO_NIVEIS_ALFABETIZACAO[i];
    const n2 = ESTUDO_CASO_NIVEIS_ALFABETIZACAO[i + 1];
    doc.setFont('helvetica', alfaSet.has(n1) ? 'bold' : 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${alfaSet.has(n1) ? '( X )' : '(   )'} ${n1}`, marginX, curY);
    if (n2) {
      doc.setFont('helvetica', alfaSet.has(n2) ? 'bold' : 'normal');
      doc.text(`${alfaSet.has(n2) ? '( X )' : '(   )'} ${n2}`, marginX + colW, curY);
    }
    curY += 4.6;
  }
  curY += 1.5;

  escreverBlocoDissertativo(
    'Relato sobre leitura, escrita, Libras e/ou Braille:',
    estudo.proficienciaLeituraEscritaRelato || '',
    2
  );
  escreverBlocoDissertativo(
    'Conhecimento sobre as quatro operações matemáticas e comportamentos repetitivos ou estereotipados:',
    estudo.operacoesMatematicasEComportamentos || '',
    2
  );
  escreverBlocoDissertativo(
    'Hiperfoco, comunicação e uso de comunicação alternativa:',
    estudo.hiperfocoEComunicacao || '',
    2
  );
  escreverBlocoDissertativo(
    'Especificidades relacionadas ao desenvolvimento motor (coordenação fina ou ampla):',
    estudo.desenvolvimentoMotor || '',
    2
  );
  escreverBlocoDissertativo(
    'Necessidade de recursos de acessibilidade (materiais ampliados, contraste visual, outros):',
    estudo.recursosAcessibilidade || '',
    2
  );

  // VII - Assinaturas
  escreverSecaoTitulo('VII - Assinaturas:');
  curY += 2;

  const desenharAssinaturaLinha = (rotulo: string, nomePessoa?: string) => {
    garantirEspaco(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    doc.text(rotulo, marginX, curY);
    curY += 9.2;

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.line(marginX, curY, marginX + 125, curY);

    if (nomePessoa && nomePessoa.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(nomePessoa.trim(), marginX, curY + 4.2);
      curY += 9.2;
    } else {
      curY += 6.2;
    }
  };

  desenharAssinaturaLinha(
    'Nome, Carimbo e Assinatura do Diretor Escolar/Diretor de Escola:',
    estudo.assinaturas?.diretor
  );
  desenharAssinaturaLinha(
    'Nome e Assinatura do Coordenador de Gestão Pedagógica:',
    estudo.assinaturas?.coordenadorGestaoPedagogica
  );
  desenharAssinaturaLinha(
    'Nome e Assinatura do Professor Especializado:',
    estudo.assinaturas?.professorEspecializado
  );

  // Cidade e Data por extenso no final do documento
  garantirEspaco(12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `São Bernardo do Campo, ${formatarDataExtenso(estudo.assinaturas?.dataDocumento)}.`,
    pageWidth - marginX,
    curY + 4,
    { align: 'right' }
  );

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12.5, pageWidth - marginX, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${cabEscola} · Estudo de Caso (AEE) — ${estudo.nomeEstudante || 'Estudante'}`,
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
  }

  const fileName = `Estudo_de_Caso_AEE_${normalizarNomeArquivo(estudo.nomeEstudante)}.pdf`;
  doc.save(fileName);
}

/**
 * Exportação Oficial em PDF (A4 Retrato) do PEI — Plano Educacional Individualizado (Bimestral · Prof. Regente)
 * Padrão SEDUC-SP · Unidade Regional de Ensino – São Bernardo do Campo · E. E. Prof. Clóvis de Lucca
 */
export async function exportarPeiPDF(pei: PeiAeeDocumento): Promise<void> {
  const brasaoDataUrl = await carregarBrasaoSpPng();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageWidth - marginX * 2;
  const headerBottomY = 38.5;
  const contentStartY = 43.5;
  const footerLimitY = pageHeight - 16;

  const cabUnidade =
    pei.cabecalho?.unidadeRegional?.trim() || CABECALHO_PADRAO_CLOVIS.unidadeRegional;
  const cabEscola = pei.cabecalho?.escola?.trim() || CABECALHO_PADRAO_CLOVIS.escola;
  const cabEndereco = pei.cabecalho?.endereco?.trim() || CABECALHO_PADRAO_CLOVIS.endereco;
  const bimLabel = formatarBimestreLabel(pei.bimestre);

  const desenharCabecalhoOficial = () => {
    if (brasaoDataUrl) {
      doc.addImage(brasaoDataUrl, 'PNG', marginX, 10, 21, 23.8);
    }

    const textCenterX = marginX + 24 + (contentW - 24) / 2;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('GOVERNO DO ESTADO DE SÃO PAULO', textCenterX, 14.2, { align: 'center' });

    doc.setFontSize(10);
    doc.text('SECRETARIA DA EDUCAÇÃO', textCenterX, 19.2, { align: 'center' });

    doc.setFontSize(9.2);
    doc.text(cabUnidade.toUpperCase(), textCenterX, 24.0, { align: 'center' });

    doc.setFontSize(9);
    doc.text(cabEscola, textCenterX, 28.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const endLinhas = doc.splitTextToSize(`Endereço: ${cabEndereco}`, contentW - 26);
    doc.text(endLinhas.slice(0, 2), textCenterX, 32.8, { align: 'center' });

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.35);
    doc.line(marginX, headerBottomY, pageWidth - marginX, headerBottomY);
  };

  let curY = contentStartY;

  const novaPagina = () => {
    doc.addPage();
    desenharCabecalhoOficial();
    curY = contentStartY;
  };

  const garantirEspaco = (alturaNecessaria: number) => {
    if (curY + alturaNecessaria > footerLimitY) {
      novaPagina();
    }
  };

  const escreverCampoLinha = (rotulo: string, valor: string) => {
    garantirEspaco(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const rotuloW = doc.getTextWidth(rotulo) + 1.5;
    doc.text(rotulo, marginX, curY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const valTxt = String(valor || '').trim() || '—';
    const linhas = doc.splitTextToSize(valTxt, Math.max(40, contentW - rotuloW));
    doc.text(linhas[0] || '—', marginX + rotuloW, curY);
    curY += 5.4;
    if (linhas.length > 1) {
      for (let i = 1; i < linhas.length; i++) {
        garantirEspaco(5);
        doc.text(linhas[i], marginX, curY);
        curY += 4.6;
      }
    }
  };

  const escreverPerguntaResposta = (enunciado: string, resposta: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const pergLinhas = doc.splitTextToSize(enunciado, contentW);

    const textoLimpo = String(resposta || '').trim();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.9);
    const respLinhas: string[] = textoLimpo
      ? doc.splitTextToSize(textoLimpo, contentW - 5)
      : [];

    const lineH = 4.5;
    garantirEspaco(pergLinhas.length * 4.4 + 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pergLinhas, marginX, curY);
    curY += pergLinhas.length * 4.4 + 1.6;

    if (respLinhas.length === 0) {
      const boxH = 18;
      garantirEspaco(boxH + 3);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.22);
      doc.roundedRect(marginX, curY - 1.5, contentW, boxH, 1, 1, 'S');
      for (let i = 1; i <= 3; i++) {
        doc.setDrawColor(226, 232, 240);
        doc.line(marginX + 2.5, curY - 1.5 + i * 5.2, marginX + contentW - 2.5, curY - 1.5 + i * 5.2);
      }
      curY += boxH + 3.5;
      return;
    }

    let idx = 0;
    while (idx < respLinhas.length) {
      const espacoDisp = footerLimitY - curY - 4;
      const linhasCabem = Math.max(2, Math.floor((espacoDisp - 3.5) / lineH));
      const slice = respLinhas.slice(idx, idx + linhasCabem);
      const boxH = slice.length * lineH + 4.2;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.22);
      doc.roundedRect(marginX, curY - 1.5, contentW, boxH, 1, 1, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.9);
      doc.setTextColor(15, 23, 42);
      doc.text(slice, marginX + 2.5, curY + 2.6);

      curY += boxH + 2.6;
      idx += slice.length;

      if (idx < respLinhas.length) {
        novaPagina();
      }
    }
    curY += 1.5;
  };

  // Página 1
  desenharCabecalhoOficial();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('PLANO EDUCACIONAL INDIVIDUALIZADO – PEI', pageWidth / 2, curY + 2.5, {
    align: 'center'
  });
  curY += 10.5;

  // Bloco de identificação
  escreverCampoLinha(
    'Nome do Estudante:',
    pei.turma ? `${pei.nomeEstudante || ''} (${pei.turma})` : pei.nomeEstudante || ''
  );
  escreverCampoLinha('Nome do Professor Regente:', pei.professorRegente || '');
  escreverCampoLinha(
    'Nome do Professor Especializado da Educação Especial:',
    pei.professorEspecializado || ''
  );
  escreverCampoLinha('Componente Curricular:', pei.componenteCurricular || '');

  // Período com checkboxes
  garantirEspaco(8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text('Período:', marginX, curY);
  let px = marginX + 16;
  for (const b of BIMESTRES_AEE) {
    const marcado = pei.bimestre === b.key;
    doc.setFont('helvetica', marcado ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    const labelBim = `${marcado ? '( X )' : '(   )'} ${b.label}`;
    doc.text(labelBim, px, curY);
    px += doc.getTextWidth(labelBim) + 6.5;
  }
  curY += 8.5;

  // 4 Questões do PEI
  for (const q of PEI_PERGUNTAS) {
    escreverPerguntaResposta(q.enunciado, pei.respostas?.[q.key] || '');
  }

  // ASSINATURAS
  garantirEspaco(16);
  curY += 2;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY - 4.3, contentW, 6.8, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('ASSINATURAS', marginX + 2.5, curY + 0.3);
  curY += 8.0;

  const desenharAssinaturaLinha = (rotulo: string, nomePessoa?: string) => {
    const rotLinhas = doc.splitTextToSize(rotulo, contentW);
    garantirEspaco(17 + rotLinhas.length * 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.7);
    doc.setTextColor(30, 41, 59);
    doc.text(rotLinhas, marginX, curY);
    curY += rotLinhas.length * 4.2 + 6.0;

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.line(marginX, curY, marginX + 128, curY);

    if (nomePessoa && nomePessoa.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.7);
      doc.setTextColor(15, 23, 42);
      doc.text(nomePessoa.trim(), marginX, curY + 4.2);
      curY += 9.0;
    } else {
      curY += 6.0;
    }
  };

  desenharAssinaturaLinha(
    'Nome, Carimbo e Assinatura do Diretor Escolar/Diretor de Escola:',
    pei.assinaturas?.diretor
  );
  desenharAssinaturaLinha(
    'Nome e Assinatura do Coordenador de Gestão Pedagógica:',
    pei.assinaturas?.coordenadorGestaoPedagogica
  );
  desenharAssinaturaLinha(
    'Nome e Assinatura do Professor Especializado:',
    pei.assinaturas?.professorEspecializado || pei.professorEspecializado
  );
  desenharAssinaturaLinha(
    'Nome e Assinatura do Professor Especializado do Projeto Ensino Colaborativo:',
    pei.assinaturas?.professorEnsinoColaborativo
  );
  desenharAssinaturaLinha(
    'Nome e Assinatura do Professor Regente de classes e turmas ou professor de componentes curriculares:',
    pei.assinaturas?.professorRegente || pei.professorRegente
  );

  // Cidade e Data por extenso no final do documento
  garantirEspaco(12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `São Bernardo do Campo, ${formatarDataExtenso(pei.assinaturas?.dataDocumento)}.`,
    pageWidth - marginX,
    curY + 4,
    { align: 'right' }
  );

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12.5, pageWidth - marginX, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${cabEscola} · PEI (${bimLabel}) — ${pei.nomeEstudante || 'Estudante'}`,
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
  }

  const fileName = `PEI_${pei.bimestre || '1B'}_${normalizarNomeArquivo(
    pei.componenteCurricular || 'Componente'
  )}_${normalizarNomeArquivo(pei.nomeEstudante)}.pdf`;
  doc.save(fileName);
}

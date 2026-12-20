import {
  AlunoDoc,
  extrairBoletimConsolidado,
  extrairFreqAtualValida,
  isFlagSim,
  obterClube,
  obterEletiva,
  obterProjetoVida,
  obterTutorAno,
  formatarDataBr
} from './types';
import { validarFotoDossieDataUrl } from '../../modules/alunoFotoHelper';

interface AeeDossieExtras {
  estudo?: any;
  pei?: any;
  paee?: any;
  relatorios?: any[];
}

interface ImprimirDossieParams {
  aluno: AlunoDoc;
  anoVigente: number;
  incluirHistoricoAnos: boolean;
  ocorrencias: any[];
  tutorias: any[];
  buscaAtiva: any[];
  atas?: any[];
  aee?: AeeDossieExtras;
  emitidoPor?: string;
}

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtData(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  return formatarDataBr(s.slice(0, 10)) || s.slice(0, 10);
}

function resumirTexto(raw: unknown, max = 900): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function limparMarcadoresIA(raw: unknown): string {
  return String(raw || '')
    .replace(/\s*\((?:IA|AI|gerado\s+por\s+IA|feito\s+por\s+IA|via\s+IA|com\s+IA|intelig[eê]ncia\s+artificial)\)\s*/gi, ' ')
    .replace(/\b(?:gerado|elaborado|redigido|criado|feito)\s+(?:automaticamente\s+)?(?:por|com|via)\s+(?:IA|intelig[eê]ncia\s+artificial|gemini)\b\.?/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function imprimirDossieCompleto({
  aluno,
  anoVigente,
  incluirHistoricoAnos,
  ocorrencias,
  tutorias,
  buscaAtiva,
  atas = [],
  aee,
  emitidoPor
}: ImprimirDossieParams): void {
  if (typeof document === 'undefined' || !aluno) return;

  const foto = validarFotoDossieDataUrl(aluno.foto);
  let logoEscola = '';
  try {
    const rawLogo = localStorage.getItem('clovis_custom_logo') || '';
    if (rawLogo.startsWith('data:image/') || rawLogo.startsWith('http://') || rawLogo.startsWith('https://')) {
      logoEscola = rawLogo;
    }
  } catch {}

  const tutor = obterTutorAno(aluno, anoVigente) || 'Não atribuído';
  const clube = obterClube(aluno) || 'Não informado';
  const eletiva = obterEletiva(aluno) || 'Não informada';
  const pv = obterProjetoVida(aluno) || 'Não informado';
  const freq = extrairFreqAtualValida(aluno, anoVigente);
  const temAee = isFlagSim(aluno.aee);
  const temRecomposicao = isFlagSim(aluno.recomposicao);
  const periodoLabel = incluirHistoricoAnos ? 'Histórico Completo (Todos os Anos)' : `Ano Letivo ${anoVigente}`;

  // Contadores detalhados de ocorrências
  let atrasosCount = 0;
  let saidasCount = 0;
  for (const o of ocorrencias) {
    const t = String(o.tipo || o.categoria || '').toLowerCase();
    if (o.isAtraso || t.includes('atraso')) atrasosCount++;
    else if (o.isDispensa || t.includes('saída') || t.includes('saida') || t.includes('dispensa')) saidasCount++;
  }

  // Boletim HTML (consolida boletim + fechamento_notas vindo do Mapão do Conselho)
  const boletimLinhas = extrairBoletimConsolidado(aluno);
  const temNotaFinal = boletimLinhas.some((l) => Boolean(l.final));
  const boletimHtml =
    boletimLinhas.length > 0
      ? `
      <table>
        <thead>
          <tr>
            <th style="text-align:left">Disciplina</th>
            <th style="text-align:center;width:68px">1º Bim</th>
            <th style="text-align:center;width:68px">2º Bim</th>
            <th style="text-align:center;width:68px">3º Bim</th>
            <th style="text-align:center;width:68px">4º Bim</th>
            ${temNotaFinal ? '<th style="text-align:center;width:68px">Final</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${boletimLinhas
            .map(
              (l) => `
            <tr>
              <td><strong>${esc(l.disciplina)}</strong></td>
              <td style="text-align:center">${esc(l.b1 || '—')}</td>
              <td style="text-align:center">${esc(l.b2 || '—')}</td>
              <td style="text-align:center">${esc(l.b3 || '—')}</td>
              <td style="text-align:center">${esc(l.b4 || '—')}</td>
              ${temNotaFinal ? `<td style="text-align:center"><strong>${esc(l.final || '—')}</strong></td>` : ''}
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
      : `<p class="empty">Nenhuma nota bimestral lançada no boletim até o momento.</p>`;

  // Ocorrências HTML
  const ocorrenciasHtml =
    ocorrencias.length > 0
      ? ocorrencias
          .map((o) => {
            const notif = o.notificarDirecao === true || o.notificarGestao === true;
            const atend = o.notificacaoAtendida === true || o.atendida === true || o.resolvida === true;
            const badgeNotif = notif
              ? `<span class="badge ${atend ? 'badge-green' : 'badge-red'}">${atend ? 'Atendido pela Gestão' : 'Notificado à Gestão'}</span>`
              : '';
            return `
            <div class="item">
              <div class="item-head">
                <div>
                  <strong>${esc(limparMarcadoresIA(o.tipo || o.categoria || 'Ocorrência') || 'Ocorrência')}</strong>
                  ${o.gravidade ? `<span class="badge badge-slate">${esc(o.gravidade)}</span>` : ''}
                  ${badgeNotif}
                </div>
                <span class="date">${esc(fmtData(o.data || o.criadoEm))}${o.horario ? ` · ${esc(o.horario)}` : ''}</span>
              </div>
              <div class="item-body">${esc(limparMarcadoresIA(o.descricao || '—')).replace(/\n/g, '<br/>')}</div>
              ${o.encaminhamento ? `<div class="item-enc"><strong>Encaminhamento:</strong> ${esc(limparMarcadoresIA(o.encaminhamento))}</div>` : ''}
              ${o.registradoPor || o.autorNome ? `<div class="item-meta">Registrado por: ${esc(o.registradoPor || o.autorNome)}</div>` : ''}
            </div>`;
          })
          .join('')
      : `<p class="empty">Nenhuma ocorrência registrada neste período.</p>`;

  // Tutorias HTML
  const tutoriasHtml =
    tutorias.length > 0
      ? tutorias
          .map((t) => {
            const notif = t.notificarDirecao === true || t.notificarGestao === true;
            const atend = t.notificacaoAtendida === true || t.atendida === true || t.resolvida === true;
            const badgeNotif = notif
              ? `<span class="badge ${atend ? 'badge-green' : 'badge-red'}">${atend ? 'Atendido pela Gestão' : 'Notificado à Gestão'}</span>`
              : '';
            return `
            <div class="item item-tut">
              <div class="item-head">
                <div>
                  <strong>${esc(limparMarcadoresIA(t.titulo || t.tema || t.tipo || 'Tutoria e Acolhimento') || 'Tutoria e Acolhimento')}</strong>
                  ${t.subtipo ? `<span class="badge badge-cyan">${esc(t.subtipo)}</span>` : ''}
                  ${badgeNotif}
                </div>
                <span class="date">${esc(fmtData(t.data || t.criadoEm))}${t.horario ? ` · ${esc(t.horario)}` : ''}</span>
              </div>
              <div class="item-body">${esc(limparMarcadoresIA(t.descricao || '—')).replace(/\n/g, '<br/>')}</div>
              ${t.encaminhamento ? `<div class="item-enc"><strong>Combinados / Encaminhamento:</strong> ${esc(limparMarcadoresIA(t.encaminhamento))}</div>` : ''}
              <div class="item-meta">
                ${t.tutor ? `Tutor: ${esc(t.tutor)}` : ''}
                ${t.tutor && (t.registradoPor || t.autorNome) ? ' · ' : ''}
                ${t.registradoPor || t.autorNome ? `Registrado por: ${esc(t.registradoPor || t.autorNome)}` : ''}
              </div>
            </div>`;
          })
          .join('')
      : `<p class="empty">Nenhuma tutoria registrada neste período.</p>`;

  // Busca Ativa HTML
  const buscaAtivaHtml =
    buscaAtiva.length > 0
      ? buscaAtiva
          .map(
            (b) => `
            <div class="item item-ba">
              <div class="item-head">
                <div>
                  <strong>${esc(b.meio || 'Contato')}</strong>
                  <span class="badge badge-amber">${esc(b.status || 'Registrado')}</span>
                </div>
                <span class="date">${esc(fmtData(b.data || b.criadoEm))}</span>
              </div>
              <div class="item-body">${esc(b.resumo || b.observacao || '—').replace(/\n/g, '<br/>')}</div>
              ${b.registradoPor ? `<div class="item-meta">Registrado por: ${esc(b.registradoPor)}</div>` : ''}
            </div>`
          )
          .join('')
      : `<p class="empty">Nenhum contato de Busca Ativa registrado neste período.</p>`;

  // Atas HTML (quando houver)
  const atasHtml =
    atas.length > 0
      ? atas
          .map(
            (a) => `
            <div class="item item-ata">
              <div class="item-head">
                <div>
                  <strong>${esc(a.titulo || a.assunto || a.tipo || 'Ata de Reunião / Ocorrência')}</strong>
                  ${a.categoria ? `<span class="badge badge-slate">${esc(a.categoria)}</span>` : ''}
                </div>
                <span class="date">${esc(fmtData(a.data || a.dataReuniao || a.criadoEm))}</span>
              </div>
              <div class="item-body">${esc(resumirTexto(a.ataTexto || a.conteudo || a.resumo || a.descricao || '—', 1400)).replace(/\n/g, '<br/>')}</div>
              ${a.encaminhamentos || a.combinados ? `<div class="item-enc"><strong>Encaminhamentos:</strong> ${esc(a.encaminhamentos || a.combinados)}</div>` : ''}
              ${a.criadoPor || a.autorNome ? `<div class="item-meta">Lavrada por: ${esc(a.criadoPor || a.autorNome)}</div>` : ''}
            </div>`
          )
          .join('')
      : `<p class="empty">Nenhuma ata formal registrada para este estudante.</p>`;

  // AEE HTML (Estudo de Caso, PEI, PAEE, Relatórios Bimestrais)
  const temDocsAee = Boolean(
    aee?.estudo || aee?.pei || aee?.paee || (Array.isArray(aee?.relatorios) && aee.relatorios.length > 0)
  );
  const aeeBlocks: string[] = [];
  if (aee?.estudo) {
    const e = aee.estudo;
    const resumo = [
      e.diagnostico || e.laudo || e.cid ? `Diagnóstico / CID: ${e.diagnostico || e.laudo || e.cid}` : '',
      e.potencialidades || e.habilidades ? `Potencialidades: ${e.potencialidades || e.habilidades}` : '',
      e.barreiras || e.dificuldades ? `Barreiras / Necessidades: ${e.barreiras || e.dificuldades}` : '',
      e.observacoes || e.resumo ? `Observações: ${e.observacoes || e.resumo}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    aeeBlocks.push(`
      <div class="item item-aee">
        <div class="item-head">
          <strong>Estudo de Caso (AEE)</strong>
          <span class="date">${esc(fmtData(e.atualizadoEm || e.criadoEm || e.data))}</span>
        </div>
        <div class="item-body">${esc(resumirTexto(resumo || 'Estudo de caso registrado no módulo AEE.', 1200)).replace(/\n/g, '<br/>')}</div>
      </div>`);
  }
  if (aee?.pei) {
    const p = aee.pei;
    const resumo = [
      p.objetivos || p.metas ? `Objetivos / Metas: ${p.objetivos || p.metas}` : '',
      p.estrategias || p.adaptacoes ? `Estratégias / Adaptações Curriculares: ${p.estrategias || p.adaptacoes}` : '',
      p.avaliacao ? `Avaliação Adaptada: ${p.avaliacao}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    aeeBlocks.push(`
      <div class="item item-aee">
        <div class="item-head">
          <strong>Plano Educacional Individualizado (PEI)</strong>
          <span class="date">${esc(fmtData(p.atualizadoEm || p.criadoEm || p.data))}</span>
        </div>
        <div class="item-body">${esc(resumirTexto(resumo || 'PEI cadastrado no módulo AEE.', 1200)).replace(/\n/g, '<br/>')}</div>
      </div>`);
  }
  if (aee?.paee) {
    const pa = aee.paee;
    const resumo = [
      pa.recursos || pa.tecnologiaAssistiva ? `Recursos / Tecnologia Assistiva: ${pa.recursos || pa.tecnologiaAssistiva}` : '',
      pa.frequenciaAtendimento ? `Atendimento: ${pa.frequenciaAtendimento}` : '',
      pa.objetivos || pa.acoes ? `Ações PAEE: ${pa.objetivos || pa.acoes}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    aeeBlocks.push(`
      <div class="item item-aee">
        <div class="item-head">
          <strong>Plano de Atendimento Educacional Especializado (PAEE)</strong>
          <span class="date">${esc(fmtData(pa.atualizadoEm || pa.criadoEm || pa.data))}</span>
        </div>
        <div class="item-body">${esc(resumirTexto(resumo || 'PAEE cadastrado no módulo AEE.', 1200)).replace(/\n/g, '<br/>')}</div>
      </div>`);
  }
  if (Array.isArray(aee?.relatorios) && aee.relatorios.length > 0) {
    for (const rel of aee.relatorios) {
      aeeBlocks.push(`
        <div class="item item-aee">
          <div class="item-head">
            <strong>Relatório Bimestral AEE${rel.bimestre ? ` — ${esc(rel.bimestre)}` : ''}</strong>
            <span class="date">${esc(fmtData(rel.atualizadoEm || rel.criadoEm || rel.data))}</span>
          </div>
          <div class="item-body">${esc(resumirTexto(rel.parecer || rel.evolucao || rel.conteudo || rel.observacoes || 'Relatório registrado.', 1000)).replace(/\n/g, '<br/>')}</div>
        </div>`);
    }
  }

  const aeeSectionHtml =
    temAee || temDocsAee
      ? `
      <div class="section">
        <h3 class="section-title purple">7. Educação Especial / AEE (Estudo de Caso, PEI, PAEE e Relatórios)</h3>
        ${aeeBlocks.length > 0 ? aeeBlocks.join('') : '<p class="empty">Estudante sinalizado como Público-Alvo AEE, sem documentos complementares lançados até o momento.</p>'}
      </div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Dossiê Completo — ${esc(aluno.nome)} (RA ${esc(aluno.ra)})</title>
  <style>
    @page { size: A4; margin: 13mm 14mm 15mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      font-size: 9.2pt;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-bottom: 2.5px solid #1e3a8a;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .doc-header-left { display: flex; align-items: center; gap: 10px; }
    .doc-logo { width: 46px; height: 46px; object-fit: contain; }
    .doc-title { margin: 0; font-size: 12.5pt; font-weight: 800; color: #1e3a8a; letter-spacing: 0.3px; }
    .doc-sub { margin: 2px 0 0; font-size: 8.5pt; color: #475569; }
    .doc-meta { text-align: right; font-size: 8pt; color: #475569; }

    .hero {
      display: flex;
      gap: 14px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 12px;
      page-break-inside: avoid;
    }
    .photo {
      width: 82px;
      height: 106px;
      border-radius: 6px;
      object-fit: cover;
      border: 1.5px solid #94a3b8;
      flex-shrink: 0;
    }
    .photo-placeholder {
      width: 82px;
      height: 106px;
      border-radius: 6px;
      background: #e2e8f0;
      border: 1.5px solid #cbd5e1;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26pt;
      font-weight: 800;
      color: #475569;
      flex-shrink: 0;
    }
    .hero-info { flex: 1; min-width: 0; }
    .student-name { margin: 0 0 6px; font-size: 13pt; font-weight: 800; color: #0f172a; }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px 12px;
    }
    .field-label { display: block; font-size: 7pt; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .field-val { font-size: 8.8pt; font-weight: 600; color: #0f172a; }

    .summary-bar {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 7px;
      margin-bottom: 14px;
      page-break-inside: avoid;
    }
    .summary-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 9px;
      background: #ffffff;
    }
    .summary-card .num { font-size: 11.5pt; font-weight: 800; color: #1e3a8a; }
    .summary-card .sub { font-size: 7pt; color: #64748b; }
    .summary-card .lbl { font-size: 7pt; font-weight: 700; text-transform: uppercase; color: #64748b; }

    .section { margin-bottom: 14px; }
    .section-title {
      margin: 0 0 8px;
      padding: 5px 9px;
      background: #1e3a8a;
      color: #ffffff;
      font-size: 9pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      border-radius: 4px;
      page-break-after: avoid;
    }
    .section-title.cyan { background: #0e7490; }
    .section-title.amber { background: #b45309; }
    .section-title.slate { background: #334155; }
    .section-title.indigo { background: #4338ca; }
    .section-title.purple { background: #6d28d9; }

    .obs-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      white-space: pre-line;
      font-size: 8.8pt;
    }

    table { width: 100%; border-collapse: collapse; font-size: 8.6pt; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 8px; }
    th { background: #f1f5f9; font-weight: 700; text-transform: uppercase; font-size: 7.5pt; color: #334155; }

    .item {
      border: 1px solid #cbd5e1;
      border-left: 3.5px solid #1e3a8a;
      border-radius: 5px;
      padding: 8px 10px;
      margin-bottom: 7px;
      background: #ffffff;
      page-break-inside: avoid;
    }
    .item-tut { border-left-color: #0e7490; }
    .item-ba { border-left-color: #d97706; }
    .item-ata { border-left-color: #4338ca; }
    .item-aee { border-left-color: #6d28d9; }
    .item-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 4px;
    }
    .date { font-size: 7.8pt; font-family: monospace; color: #475569; white-space: nowrap; }
    .item-body { color: #1e293b; font-size: 8.8pt; }
    .item-enc { margin-top: 4px; color: #1e3a8a; font-size: 8.4pt; }
    .item-meta { margin-top: 3px; color: #64748b; font-size: 7.5pt; }

    .badge {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 7pt;
      font-weight: 700;
      vertical-align: middle;
    }
    .badge-slate { background: #e2e8f0; color: #334155; }
    .badge-red { background: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3; }
    .badge-green { background: #d1fae5; color: #065f46; border: 1px solid #a7f3d0; }
    .badge-cyan { background: #cffafe; color: #155e75; border: 1px solid #a5f3fc; }
    .badge-amber { background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }

    .empty { font-size: 8.4pt; color: #64748b; font-style: italic; margin: 4px 0; }

    .signatures {
      margin-top: 26px;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 20px;
      page-break-inside: avoid;
    }
    .sig-box {
      border-top: 1px solid #334155;
      padding-top: 5px;
      text-align: center;
      font-size: 8pt;
      color: #334155;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div class="doc-header-left">
      ${logoEscola ? `<img src="${esc(logoEscola)}" alt="Logo" class="doc-logo" />` : ''}
      <div>
        <h1 class="doc-title">ESCOLA ESTADUAL PROFESSOR CLÓVIS DE LUCCA</h1>
        <p class="doc-sub">Programa Ensino Integral (PEI · SEDUC-SP) — Dossiê Completo do Estudante</p>
      </div>
    </div>
    <div class="doc-meta">
      <div><strong>Período:</strong> ${esc(periodoLabel)}</div>
      <div><strong>Emissão:</strong> ${esc(new Date().toLocaleDateString('pt-BR'))} às ${esc(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))}</div>
      ${emitidoPor ? `<div><strong>Emitido por:</strong> ${esc(emitidoPor)}</div>` : ''}
    </div>
  </div>

  <div class="hero">
    ${
      foto
        ? `<img src="${esc(foto)}" alt="${esc(aluno.nome)}" class="photo" />`
        : `<div class="photo-placeholder">${esc(String(aluno.nome || 'A').slice(0, 1).toUpperCase())}</div>`
    }
    <div class="hero-info">
      <h2 class="student-name">${esc(aluno.nome)}</h2>
      <div class="grid">
        <div><span class="field-label">RA</span><span class="field-val">${esc(aluno.ra)}</span></div>
        <div><span class="field-label">Turma</span><span class="field-val">${esc(aluno.turma || '—')}</span></div>
        <div><span class="field-label">Situação</span><span class="field-val">${esc(aluno.situacao || aluno.status || 'ATIVO')}</span></div>
        <div><span class="field-label">Segmento</span><span class="field-val">${esc(aluno.segmento || '—')}</span></div>
        <div><span class="field-label">Responsável Legal</span><span class="field-val">${esc(aluno.responsavel || 'Não informado')}</span></div>
        <div><span class="field-label">Telefone(s)</span><span class="field-val">${esc([aluno.telefone, aluno.telefone2].filter(Boolean).join(' / ') || 'Não informado')}</span></div>
        <div><span class="field-label">Tutor ${anoVigente}</span><span class="field-val">${esc(tutor)}</span></div>
        <div><span class="field-label">Público-Alvo AEE</span><span class="field-val">${temAee ? 'SIM' : 'NÃO'}</span></div>
        <div><span class="field-label">Recomposição</span><span class="field-val">${temRecomposicao ? 'SIM' : 'NÃO'}</span></div>
      </div>
    </div>
  </div>

  <div class="summary-bar">
    <div class="summary-card">
      <div class="lbl">Frequência ${anoVigente}</div>
      <div class="num">${freq === null ? 'Sem info' : `${freq}%`}</div>
    </div>
    <div class="summary-card">
      <div class="lbl">Ocorrências</div>
      <div class="num">${ocorrencias.length}</div>
      <div class="sub">${atrasosCount} atraso(s) · ${saidasCount} saída(s)</div>
    </div>
    <div class="summary-card">
      <div class="lbl">Tutorias</div>
      <div class="num">${tutorias.length}</div>
    </div>
    <div class="summary-card">
      <div class="lbl">Busca Ativa</div>
      <div class="num">${buscaAtiva.length}</div>
    </div>
    <div class="summary-card">
      <div class="lbl">Atas</div>
      <div class="num">${atas.length}</div>
    </div>
  </div>

  <div class="section">
    <h3 class="section-title slate">1. Dados PEI, Identificação Complementar &amp; Observações</h3>
    <div class="grid" style="margin-bottom:8px;">
      <div><span class="field-label">Projeto de Vida</span><span class="field-val">${esc(pv)}</span></div>
      <div><span class="field-label">Eletiva</span><span class="field-val">${esc(eletiva)}</span></div>
      <div><span class="field-label">Clube Juvenil</span><span class="field-val">${esc(clube)}</span></div>
      <div><span class="field-label">Protagonismo Juvenil</span><span class="field-val">${esc(aluno.protagonismo || 'Nenhum')}</span></div>
      <div><span class="field-label">Data de Nascimento</span><span class="field-val">${esc(aluno.dataNascimento || 'Não informada')}</span></div>
      <div><span class="field-label">Endereço</span><span class="field-val">${esc((aluno as any).endereco || 'Não informado')}</span></div>
    </div>
    <div class="obs-box"><strong>Observações Pedagógicas:</strong> ${esc(aluno.observacoes || 'Nenhuma observação pedagógica cadastrada no dossiê.')}</div>
  </div>

  <div class="section">
    <h3 class="section-title">2. Boletim Escolar &amp; Frequência</h3>
    ${boletimHtml}
  </div>

  <div class="section">
    <h3 class="section-title">3. Ocorrências, Atrasos, Saídas &amp; Encaminhamentos (${ocorrencias.length})</h3>
    ${ocorrenciasHtml}
  </div>

  <div class="section">
    <h3 class="section-title cyan">4. Tutorias &amp; Acolhimentos (${tutorias.length})</h3>
    ${tutoriasHtml}
  </div>

  <div class="section">
    <h3 class="section-title amber">5. Histórico de Busca Ativa (${buscaAtiva.length})</h3>
    ${buscaAtivaHtml}
  </div>

  <div class="section">
    <h3 class="section-title indigo">6. Atas de Reunião &amp; Ocorrências Formais (${atas.length})</h3>
    ${atasHtml}
  </div>

  ${aeeSectionHtml}

  <div class="signatures">
    <div class="sig-box">Direção / Vice-Direção</div>
    <div class="sig-box">Coordenação Pedagógica (CGPG)</div>
    <div class="sig-box">Responsável Legal / Ciência</div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  let impresso = false;
  const dispararImpressao = () => {
    if (impresso) return;
    impresso = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 2000);
    }
  };

  iframe.onload = () => {
    window.setTimeout(dispararImpressao, 150);
  };

  doc.open();
  doc.write(html);
  doc.close();

  // Fallback caso onload já tenha disparado sincronamente
  window.setTimeout(dispararImpressao, 450);
}

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, collection, getDocs, setDoc, doc } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import { showToast, navigateToRoute } from '../modules/modernRuntimeBridge';
import { garantirBibliotecaDisponivel } from '../utils';

interface AlunoResumo {
  id?: string;
  ra: string;
  nome: string;
  turma?: string;
  segmento?: string;
  situacao?: string;
  status?: string;
  frequenciaAtual?: any;
  frequenciaSed?: any;
  frequencia?: any;
  frequenciaAnoLetivo?: number;
  dataNascimento?: string;
  responsavel?: string;
}

type TipoDoc = 'matricula' | 'frequencia' | 'atestado' | 'termo';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export default function SecretariaPage() {
  const anoVigente = obterAnoLetivoVigente();
  const [aba, setAba] = useState<'documentos' | 'freq-pdf' | 'importar-csv' | 'notas'>('documentos');
  const [alunos, setAlunos] = useState<AlunoResumo[]>(() =>
    typeof window !== 'undefined' && Array.isArray((window as any).allStudentsData)
      ? (window as any).allStudentsData
      : []
  );

  // Emissão de documentos
  const [buscaAluno, setBuscaAluno] = useState('');
  const [alunoSel, setAlunoSel] = useState<AlunoResumo | null>(null);
  const [docPreview, setDocPreview] = useState<TipoDoc | null>(null);

  // Frequência SED PDF
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [textoFreqColar, setTextoFreqColar] = useState('');
  const [processandoFreq, setProcessandoFreq] = useState(false);
  const [resultadoFreq, setResultadoFreq] = useState<any | null>(null);
  const [salvandoFreq, setSalvandoFreq] = useState(false);

  // Importação CSV / XLSX de Alunos
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importandoBase, setImportandoBase] = useState(false);
  const [logImportacao, setLogImportacao] = useState<string>('');

  const carregarAlunos = useCallback(async () => {
    try {
      const snap = await getDocs(collection(db, 'alunos'));
      const lista: AlunoResumo[] = [];
      snap.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        lista.push({ ...data, id: d.id || data.ra, ra: String(data.ra || d.id || '').trim() });
      });
      setAlunos(lista);
      if (typeof window !== 'undefined') (window as any).allStudentsData = lista;
    } catch {}
  }, []);

  useEffect(() => {
    if (alunos.length === 0) carregarAlunos();
  }, [alunos.length, carregarAlunos]);

  const sugestoes = useMemo(() => {
    const q = buscaAluno.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return alunos
      .filter((a) => `${a.nome || ''} ${a.ra || ''} ${a.turma || ''}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [alunos, buscaAluno]);

  const freqLabelAluno = (a: AlunoResumo | null): string => {
    if (!a) return 'Sem informação';
    const anoFreq = Number(a.frequenciaAnoLetivo || 0);
    if (anoFreq && anoFreq < anoVigente) return 'Sem informação';
    const raw = a.frequenciaAtual ?? a.frequenciaSed ?? a.frequencia;
    if (raw === null || raw === undefined || raw === '') return 'Sem informação';
    const num = Number(String(raw).replace('%', '').replace(',', '.'));
    return Number.isFinite(num) ? `${num.toFixed(1).replace('.0', '')}%` : 'Sem informação';
  };

  const processarFreqSedPdf = async () => {
    if (pdfFiles.length === 0 && !textoFreqColar.trim()) {
      showToast('Selecione pelo menos um PDF da SED ou cole o texto do relatório.', 'warning');
      return;
    }
    setProcessandoFreq(true);
    setResultadoFreq(null);
    try {
      let body: any = {};
      if (pdfFiles.length > 0) {
        const filesPayload = await Promise.all(
          pdfFiles.map(async (f) => ({
            fileName: f.name,
            fileBase64: await fileToBase64(f)
          }))
        );
        body = { files: filesPayload };
      } else {
        body = { text: textoFreqColar };
      }

      const res = await fetch('/api/frequencia-sed/parse-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao auditar PDF da SED.');
      setResultadoFreq(data);
      showToast('Relatório de frequência auditado com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao processar PDF.', 'error');
    } finally {
      setProcessandoFreq(false);
    }
  };

  const salvarFreqAuditada = async () => {
    if (!resultadoFreq) return;
    setSalvandoFreq(true);
    try {
      const turmas = Array.isArray(resultadoFreq.turmas)
        ? resultadoFreq.turmas
        : resultadoFreq.alunos
        ? [resultadoFreq]
        : [];
      const registros = turmas.flatMap((t: any) =>
        (t.alunos || []).map((al: any) => ({
          ra: al.ra,
          nome: al.nome,
          turma: t.turma || al.turma || '',
          frequencia: al.frequenciaPercentual ?? al.frequencia ?? null,
          faltas: al.totalFaltas ?? al.faltas ?? 0,
          presencas: al.totalPresencas ?? al.presencas ?? 0,
          aulasDadas: t.totalAulasDadas ?? al.aulasDadas ?? 0,
          anoLetivo: anoVigente
        }))
      );
      const res = await fetch('/api/frequencia-sed/salvar-lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ registros, turmas, anoLetivo: anoVigente })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao salvar frequência no banco.');
      showToast(`Frequência gravada para ${data.atualizados ?? registros.length} estudante(s)!`, 'success');
      carregarAlunos();
    } catch (err: any) {
      showToast(err?.message || 'Erro ao gravar frequência.', 'error');
    } finally {
      setSalvandoFreq(false);
    }
  };

  const importarPlanilhaAlunos = async () => {
    if (!importFile) {
      showToast('Selecione um arquivo .csv ou .xlsx primeiro.', 'warning');
      return;
    }
    setImportandoBase(true);
    setLogImportacao('Lendo planilha...');
    try {
      const ext = importFile.name.toLowerCase();
      let rows: Record<string, any>[] = [];

      if (ext.endsWith('.csv')) {
        const ok = await garantirBibliotecaDisponivel('Papa');
        if (!ok || !(window as any).Papa) throw new Error('Leitor CSV indisponível.');
        const txt = await importFile.text();
        const parsed = (window as any).Papa.parse(txt, { header: true, skipEmptyLines: true });
        rows = Array.isArray(parsed?.data) ? parsed.data : [];
      } else {
        const ok = await garantirBibliotecaDisponivel('XLSX');
        if (!ok || !(window as any).XLSX) throw new Error('Leitor Excel indisponível.');
        const buf = await importFile.arrayBuffer();
        const wb = (window as any).XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        rows = (window as any).XLSX.utils.sheet_to_json(sheet, { defval: '' });
      }

      if (rows.length === 0) throw new Error('A planilha está vazia ou não possui cabeçalhos reconhecíveis.');

      let gravados = 0;
      for (const r of rows) {
        const keys = Object.keys(r);
        const pick = (patterns: string[]) => {
          const found = keys.find((k) => patterns.some((p) => k.toLowerCase().includes(p)));
          return found ? String(r[found] ?? '').trim() : '';
        };
        const ra = pick(['ra', 'registro']).replace(/\s+/g, '');
        const nome = pick(['nome', 'aluno', 'estudante']);
        if (!ra || !nome) continue;
        const turma = pick(['turma', 'classe', 'serie', 'série']);
        const situacao = pick(['situacao', 'situação', 'status']) || 'ATIVO';

        // REGRA CRÍTICA: Nunca incluir id ou _id
        await setDoc(
          doc(db, 'alunos', ra),
          {
            ra,
            nome: nome.toUpperCase(),
            turma: turma.toUpperCase(),
            situacao: situacao.toUpperCase(),
            status: situacao.toUpperCase(),
            anoLetivo: anoVigente,
            atualizadoEm: new Date().toISOString()
          },
          { merge: true }
        );
        gravados++;
      }

      setLogImportacao(`Concluído: ${gravados} estudante(s) importados/atualizados com sucesso.`);
      showToast(`${gravados} estudante(s) importados!`, 'success');
      carregarAlunos();
    } catch (err: any) {
      setLogImportacao(`Erro: ${err?.message || 'Falha ao importar planilha.'}`);
      showToast(err?.message || 'Erro ao importar planilha.', 'error');
    } finally {
      setImportandoBase(false);
    }
  };

  const textoDocumento = (tipo: TipoDoc, al: AlunoResumo) => {
    const hoje = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    if (tipo === 'matricula') {
      return {
        titulo: 'DECLARAÇÃO DE MATRÍCULA',
        corpo: `Declaramos para os devidos fins que o(a) estudante ${al.nome}, portador(a) do Registro do Aluno (RA) nº ${al.ra}, encontra-se regularmente matriculado(a) nesta Unidade Escolar — EE Prof. Clóvis de Lucca, no ano letivo de ${anoVigente}, cursando a turma ${al.turma || 'em definição'} (${al.segmento || 'Ensino Regular'}), em período integral (PEI).`,
        rodape: `São Bernardo do Campo, ${hoje}.`
      };
    }
    if (tipo === 'frequencia') {
      return {
        titulo: 'DECLARAÇÃO DE FREQUÊNCIA ESCOLAR',
        corpo: `Declaramos para os devidos fins que o(a) estudante ${al.nome}, RA nº ${al.ra}, regularmente matriculado(a) na turma ${al.turma || '—'} no ano letivo de ${anoVigente}, apresenta o seguinte registro oficial de assiduidade até a presente data: ${freqLabelAluno(al)}.`,
        rodape: `São Bernardo do Campo, ${hoje}.`
      };
    }
    if (tipo === 'atestado') {
      return {
        titulo: 'ATESTADO DE COMPARECIMENTO',
        corpo: `Atestamos para os devidos fins que o responsável legal pelo(a) estudante ${al.nome}, RA nº ${al.ra}, turma ${al.turma || '—'}, compareceu a esta Unidade Escolar na data de hoje para tratar de assuntos referentes à vida escolar do(a) estudante.`,
        rodape: `São Bernardo do Campo, ${hoje}.`
      };
    }
    return {
      titulo: 'TERMO DE COMPROMISSO E CIÊNCIA DE FREQUÊNCIA',
      corpo: `Eu, responsável legal pelo(a) estudante ${al.nome}, RA nº ${al.ra}, turma ${al.turma || '—'}, declaro estar ciente da obrigatoriedade legal da frequência escolar mínima de 75% das aulas letivas do ano de ${anoVigente} (frequência registrada: ${freqLabelAluno(al)}), comprometendo-me a acompanhar diariamente a assiduidade e pontualidade do(a) estudante junto à equipe gestora e tutoria da EE Prof. Clóvis de Lucca.`,
      rodape: `São Bernardo do Campo, ${hoje}.`
    };
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Cabeçalho */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-folder-tree" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Secretaria Escolar · {anoVigente}</h2>
            <p className="text-xs text-slate-500">
              Emissão de declarações oficiais, auditoria de frequência SED em PDF, importação de planilhas e boletins.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {[
            { id: 'documentos', label: 'Documentos', icon: 'fa-solid fa-file-contract' },
            { id: 'freq-pdf', label: 'Frequência SED (PDF)', icon: 'fa-solid fa-calendar-check' },
            { id: 'importar-csv', label: 'Importar Alunos', icon: 'fa-solid fa-file-excel' },
            { id: 'notas', label: 'Boletim PDF', icon: 'fa-solid fa-graduation-cap' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                aba === t.id ? 'bg-white text-blue-950 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ABA 1: EMISSÃO DE DOCUMENTOS */}
      {aba === 'documentos' && (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 print:hidden">
            <div className="relative">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Selecionar Estudante (Nome, RA ou Turma)
              </label>
              <input
                type="text"
                value={buscaAluno}
                onChange={(e) => {
                  setBuscaAluno(e.target.value);
                  if (alunoSel) setAlunoSel(null);
                }}
                placeholder="Digite ao menos 2 caracteres..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
              />
              {!alunoSel && sugestoes.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto z-30 divide-y divide-slate-100">
                  {sugestoes.map((a) => (
                    <button
                      key={a.id || a.ra}
                      type="button"
                      onClick={() => {
                        setAlunoSel(a);
                        setBuscaAluno(a.nome);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 cursor-pointer flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900">{a.nome}</div>
                        <div className="text-[11px] text-slate-500">
                          RA {a.ra} · Turma {a.turma || '—'}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {a.situacao || a.status || 'ATIVO'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {alunoSel && (
              <div className="p-4 rounded-xl bg-cyan-50/70 border border-cyan-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-blue-950 uppercase">{alunoSel.nome}</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    RA: <strong>{alunoSel.ra}</strong> · Turma: <strong>{alunoSel.turma || '—'}</strong> · Frequência:{' '}
                    <strong>{freqLabelAluno(alunoSel)}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigateToRoute(`/alunos?ficha=${encodeURIComponent(alunoSel.ra)}`)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-cyan-300 text-blue-900 text-xs font-bold cursor-pointer"
                  >
                    Abrir Dossiê
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlunoSel(null);
                      setBuscaAluno('');
                      setDocPreview(null);
                    }}
                    className="text-xs font-bold text-rose-600 underline cursor-pointer"
                  >
                    Alterar
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { id: 'matricula', label: 'Declaração de Matrícula', icon: 'fa-solid fa-id-card', color: 'bg-blue-100 text-blue-800' },
                { id: 'frequencia', label: 'Declaração de Frequência', icon: 'fa-solid fa-chart-line', color: 'bg-emerald-100 text-emerald-800' },
                { id: 'atestado', label: 'Atestado Comparecimento', icon: 'fa-solid fa-clock', color: 'bg-amber-100 text-amber-800' },
                { id: 'termo', label: 'Termo de Compromisso', icon: 'fa-solid fa-file-signature', color: 'bg-purple-100 text-purple-800' }
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    if (!alunoSel) {
                      showToast('Selecione um estudante acima primeiro.', 'warning');
                      return;
                    }
                    setDocPreview(d.id as TipoDoc);
                  }}
                  className={`p-4 rounded-xl border text-left space-y-2.5 transition cursor-pointer ${
                    docPreview === d.id
                      ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-500'
                      : 'border-slate-200 hover:border-cyan-400 hover:bg-slate-50'
                  }`}
                >
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${d.color}`}>
                    <i className={d.icon} />
                  </span>
                  <div className="text-xs font-bold text-slate-800">{d.label}</div>
                </button>
              ))}
            </div>
          </div>

          {docPreview && alunoSel && (() => {
            const docObj = textoDocumento(docPreview, alunoSel);
            return (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4 print:hidden">
                  <span className="text-xs font-black uppercase text-slate-500">Pré-visualização Oficial (A4)</span>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer"
                  >
                    <i className="fa-solid fa-print mr-1.5" />
                    Imprimir Documento
                  </button>
                </div>

                <div className="text-center space-y-1 border-b border-slate-300 pb-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Secretaria da Educação do Estado de São Paulo
                  </div>
                  <div className="text-base font-black text-slate-900">EE PROF. CLÓVIS DE LUCCA · PROGRAMA ENSINO INTEGRAL</div>
                  <div className="text-xs text-slate-500">Diretoria de Ensino — Região de São Bernardo do Campo</div>
                </div>

                <h3 className="text-center text-base font-black uppercase tracking-wide text-slate-900 pt-2">
                  {docObj.titulo}
                </h3>

                <p className="text-sm text-slate-800 leading-loose text-justify">{docObj.corpo}</p>

                <p className="text-sm text-slate-800 pt-4 text-right">{docObj.rodape}</p>

                <div className="grid grid-cols-2 gap-8 pt-12 text-center text-xs text-slate-600">
                  <div className="border-t border-slate-400 pt-2">Secretaria Escolar / Direção</div>
                  <div className="border-t border-slate-400 pt-2">Responsável Legal</div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ABA 2: FREQUÊNCIA DIÁRIA SED (PDF) */}
      {aba === 'freq-pdf' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="text-sm font-black text-blue-950 uppercase">
              Auditoria &amp; Importação de Frequência Diária SED (PDF)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Envie um ou vários relatórios de consulta de frequência em PDF da SED para calcular automaticamente aulas dadas e presenças pelo RA.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <label className="p-6 border-2 border-dashed border-cyan-400 bg-cyan-50/40 hover:bg-cyan-50/70 rounded-2xl text-center cursor-pointer space-y-2 block">
              <input
                type="file"
                accept=".pdf,.txt"
                multiple
                className="hidden"
                onChange={(e) => setPdfFiles(Array.from(e.target.files || []))}
              />
              <i className="fa-solid fa-file-pdf text-2xl text-cyan-700" />
              <div className="text-xs font-black text-blue-950">
                {pdfFiles.length > 0
                  ? `${pdfFiles.length} arquivo(s) selecionado(s)`
                  : 'Clique para selecionar PDFs da SED (multi-turmas)'}
              </div>
              {pdfFiles.length > 0 && (
                <div className="text-[11px] text-slate-600 truncate">
                  {pdfFiles.map((f) => f.name).join(', ')}
                </div>
              )}
            </label>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">Ou cole o texto copiado da SED:</label>
              <textarea
                rows={4}
                value={textoFreqColar}
                onChange={(e) => setTextoFreqColar(e.target.value)}
                placeholder="Cole o conteúdo do Relatório de Consulta da Frequência..."
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono outline-none focus:ring-2 focus:ring-cyan-400"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={processarFreqSedPdf}
              disabled={processandoFreq}
              className="px-5 py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
            >
              {processandoFreq ? 'Auditando PDFs...' : 'Auditar Frequência SED'}
            </button>

            {resultadoFreq && (
              <button
                type="button"
                onClick={salvarFreqAuditada}
                disabled={salvandoFreq}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {salvandoFreq ? 'Gravando no Banco...' : 'Confirmar e Gravar no Banco'}
              </button>
            )}
          </div>

          {resultadoFreq && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
              <div className="font-black">Auditoria concluída com sucesso!</div>
              <div>
                Turmas identificadas:{' '}
                <strong>{Array.isArray(resultadoFreq.turmas) ? resultadoFreq.turmas.length : 1}</strong> · Estudantes
                pareados:{' '}
                <strong>
                  {Array.isArray(resultadoFreq.turmas)
                    ? resultadoFreq.turmas.reduce((acc: number, t: any) => acc + (t.alunos?.length || 0), 0)
                    : resultadoFreq.alunos?.length || 0}
                </strong>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 3: IMPORTAR ALUNOS CSV/EXCEL */}
      {aba === 'importar-csv' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 max-w-2xl">
          <div>
            <h3 className="text-sm font-black text-blue-950 uppercase">Importar / Atualizar Base de Alunos (CSV ou Excel)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Envie planilhas contendo colunas <strong>RA</strong>, <strong>Nome</strong>, <strong>Turma</strong> e{' '}
              <strong>Situação</strong> para atualizar o ano letivo {anoVigente}.
            </p>
          </div>
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => setImportFile(e.target.files?.[0] || null)}
            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs cursor-pointer"
          />
          <button
            type="button"
            onClick={importarPlanilhaAlunos}
            disabled={importandoBase}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-60"
          >
            {importandoBase ? 'Importando...' : 'Importar Planilha para o Banco'}
          </button>
          {logImportacao && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
              {logImportacao}
            </div>
          )}
        </div>
      )}

      {/* ABA 4: BOLETIM PDF */}
      {aba === 'notas' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 max-w-2xl">
          <div>
            <h3 className="text-sm font-black text-blue-950 uppercase">Importar Boletim Escolar Individual (PDF da SED)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Selecione um estudante na aba <strong>Documentos</strong> ou abra o dossiê dele na página{' '}
              <strong>Alunos</strong> para importar o boletim em PDF com pareamento automático de disciplinas e notas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigateToRoute('alunos')}
              className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer"
            >
              Ir para Alunos &amp; Dossiês
            </button>
            <button
              type="button"
              onClick={() => navigateToRoute('conselho-especial')}
              className="px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black cursor-pointer"
            >
              Ir para Conselho de Bimestre
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

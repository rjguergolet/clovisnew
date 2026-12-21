import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileJson,
  Upload
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/auth';
import {
  EquipamentoItem,
  buildEmprestimosCsv,
  buildEquipamentosCsv,
  getHojeIsoSP,
  parseEquipamentosCsvText
} from '../../modules/equipamentosTypes';

interface BackupsImportTabProps {
  itens: EquipamentoItem[];
  isGestao: boolean;
  isOperador: boolean;
  isSomenteLeitura: boolean;
  onImportConcluido: (msg: string) => void;
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function BackupsImportTab({
  itens,
  isGestao,
  isOperador,
  isSomenteLeitura,
  onImportConcluido
}: BackupsImportTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [modo, setModo] = useState<'acrescentar' | 'substituir'>('acrescentar');
  const [arquivoNome, setArquivoNome] = useState('');
  const [previewItens, setPreviewItens] = useState<Array<Record<string, any>>>([]);
  const [previewKits, setPreviewKits] = useState<Array<Record<string, any>>>([]);
  const [processando, setProcessando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setArquivoNome(file.name);

    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          setPreviewItens(parsed);
          setPreviewKits([]);
        } else if (parsed && typeof parsed === 'object') {
          setPreviewItens(Array.isArray(parsed.equipamentos) ? parsed.equipamentos : Array.isArray(parsed.items) ? parsed.items : []);
          setPreviewKits(Array.isArray(parsed.kits) ? parsed.kits : []);
        } else {
          setFeedback({ tipo: 'erro', texto: 'Formato JSON não reconhecido.' });
          setPreviewItens([]);
          setPreviewKits([]);
        }
      } else {
        const parsed = parseEquipamentosCsvText(text);
        setPreviewItens(parsed);
        setPreviewKits([]);
        if (parsed.length === 0) {
          setFeedback({ tipo: 'erro', texto: 'Nenhum equipamento válido encontrado na planilha CSV.' });
        }
      }
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro ao ler o arquivo selecionado.' });
      setPreviewItens([]);
      setPreviewKits([]);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const gravarImportacao = async () => {
    if (previewItens.length === 0) return;
    setProcessando(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/equipamentos/importar', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          modo,
          items: previewItens,
          kits: previewKits.length > 0 ? previewKits : undefined
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFeedback({ tipo: 'erro', texto: data.error || 'Erro ao gravar equipamentos.' });
        return;
      }
      const msg =
        modo === 'substituir'
          ? `Catálogo substituído com ${data.inserted} equipamento(s).`
          : `${data.inserted} novo(s) equipamento(s) gravado(s)${data.skippedDuplicates ? ` (${data.skippedDuplicates} duplicado(s) ignorado(s))` : ''}.`;
      setPreviewItens([]);
      setPreviewKits([]);
      setArquivoNome('');
      setFeedback({ tipo: 'ok', texto: msg });
      onImportConcluido(msg);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de conexão ao importar.' });
    } finally {
      setProcessando(false);
    }
  };

  const carregarPlanilhaBaseEscola = async () => {
    setProcessando(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/equipamentos/importar-base-escola', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ modo })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFeedback({ tipo: 'erro', texto: data.error || 'Erro ao carregar planilha base.' });
        return;
      }
      const msg = `Planilha base carregada: ${data.inserted} equipamento(s) inserido(s)${data.skippedDuplicates ? ` (${data.skippedDuplicates} já existiam)` : ''}.`;
      setFeedback({ tipo: 'ok', texto: msg });
      onImportConcluido(msg);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de conexão ao carregar planilha base.' });
    } finally {
      setProcessando(false);
    }
  };

  const exportarEquipamentosCsv = () => {
    const csv = buildEquipamentosCsv(itens);
    triggerDownload(csv, `backup_equipamentos_${getHojeIsoSP()}.csv`, 'text/csv;charset=utf-8;');
  };

  const exportarEquipamentosJson = () => {
    triggerDownload(
      JSON.stringify(itens, null, 2),
      `equipamentos_${getHojeIsoSP()}.json`,
      'application/json;charset=utf-8;'
    );
  };

  const exportarConsolidado = async (formato: 'emprestimos_csv' | 'backup_json') => {
    setExportando(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/equipamentos/exportar', { headers: getAuthHeaders() });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data) {
        setFeedback({ tipo: 'erro', texto: data?.error || 'Erro ao gerar backup.' });
        return;
      }
      if (formato === 'emprestimos_csv') {
        const csv = buildEmprestimosCsv(Array.isArray(data.emprestimos) ? data.emprestimos : []);
        triggerDownload(csv, `emprestimos_devolucoes_${getHojeIsoSP()}.csv`, 'text/csv;charset=utf-8;');
      } else {
        triggerDownload(
          JSON.stringify(data, null, 2),
          `backup_completo_equipamentos_${getHojeIsoSP()}.json`,
          'application/json;charset=utf-8;'
        );
      }
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            feedback.tipo === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.tipo === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{feedback.texto}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Esquerda: Subir Backup / Importar Equipamentos */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Subir Backup / Importar Equipamentos</h3>
              <p className="text-xs text-slate-500">Restaure o inventário a partir de arquivos CSV ou JSON</p>
            </div>
          </div>

          {!isGestao || isSomenteLeitura ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-600">
              A importação em massa de inventário é restrita à Gestão Escolar (Direção, Vice-Direção, CGPG ou GOE).
            </div>
          ) : (
            <>
              {/* Planilha Base em 1 clique */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-800">Carregar Planilha Base do Inventário</div>
                  <div className="text-[11px] text-slate-500">
                    Importa a lista oficial do backup CSV da escola (Chromebooks, Notebooks, Tablets, Desktops)
                  </div>
                </div>
                <button
                  type="button"
                  disabled={processando}
                  onClick={carregarPlanilhaBaseEscola}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {processando ? 'Carregando...' : 'Carregar'}
                </button>
              </div>

              {/* Dropzone / Picker de arquivo */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full p-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-cyan-500 hover:bg-cyan-50/40 transition-colors text-center space-y-2 cursor-pointer"
              >
                <Upload className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="text-xs font-extrabold text-slate-800">
                  {arquivoNome ? `Arquivo selecionado: ${arquivoNome}` : 'Clique para selecionar arquivo de backup (.csv ou .json)'}
                </div>
                <div className="text-[11px] text-slate-500">
                  Formatos suportados: Planilhas CSV exportadas (delimitadas por ; ou ,) ou Backups JSON do sistema
                </div>
              </button>

              {previewItens.length > 0 && (
                <div className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-xs font-bold text-cyan-900">
                  Pronto para gravar: {previewItens.length} equipamento(s)
                  {previewKits.length > 0 ? ` e ${previewKits.length} kit(s)` : ''} detectado(s) no arquivo.
                </div>
              )}

              {/* Modo de Inserção */}
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-700">
                <span>Modo de Inserção:</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="modo-import"
                    checked={modo === 'acrescentar'}
                    onChange={() => setModo('acrescentar')}
                    className="accent-cyan-600"
                  />
                  Acrescentar aos existentes
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-700">
                  <input
                    type="radio"
                    name="modo-import"
                    checked={modo === 'substituir'}
                    onChange={() => setModo('substituir')}
                    className="accent-amber-600"
                  />
                  Substituir catálogo completo
                </label>
              </div>

              <button
                type="button"
                disabled={processando || previewItens.length === 0}
                onClick={gravarImportacao}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Upload className="w-4 h-4" />
                {processando ? 'Gravando no banco...' : 'Gravar Equipamentos'}
              </button>
            </>
          )}
        </div>

        {/* Direita: Tirar Backup / Exportar Dados */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Tirar Backup / Exportar Dados</h3>
              <p className="text-xs text-slate-500">Baixe cópias de segurança em formatos padrão a qualquer momento</p>
            </div>
          </div>

          {!isOperador ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-600">
              A exportação de backups completos está disponível para Gestão, PAAC e Secretaria.
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900">Equipamentos (Planilha CSV)</div>
                    <div className="text-[11px] text-slate-500">Compatível com Excel, Google Planilhas e LibreOffice ({itens.length} itens)</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={exportarEquipamentosCsv}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shrink-0 cursor-pointer"
                >
                  Baixar CSV
                </button>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileJson className="w-5 h-5 text-cyan-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900">Equipamentos (Formato JSON)</div>
                    <div className="text-[11px] text-slate-500">Arquivo estruturado para restaurações e integrações</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={exportarEquipamentosJson}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold shrink-0 cursor-pointer"
                >
                  Baixar JSON
                </button>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-5 h-5 text-amber-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900">Empréstimos & Devoluções (CSV)</div>
                    <div className="text-[11px] text-slate-500">Histórico de saídas, datas, solicitantes, turmas e avarias</div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={exportando}
                  onClick={() => exportarConsolidado('emprestimos_csv')}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  Baixar CSV
                </button>
              </div>

              <div className="p-3.5 rounded-xl border border-cyan-300 bg-cyan-50/50 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Database className="w-5 h-5 text-cyan-800 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900">Backup Completo Consolidado (JSON)</div>
                    <div className="text-[11px] text-slate-600">Todos os equipamentos + kits + histórico completo de empréstimos</div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={exportando}
                  onClick={() => exportarConsolidado('backup_json')}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  Backup Geral
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

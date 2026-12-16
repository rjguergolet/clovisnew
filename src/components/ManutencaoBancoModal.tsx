import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react';

interface AcaoLimpeza {
  id: string;
  titulo: string;
  descricao: string;
  itensAfetados: number;
  economiaEstimadaKB: number;
  risco: 'NENHUM' | 'BAIXO';
  recomendado: boolean;
}

interface ColecaoDetalhe {
  nome: string;
  documentos: number;
  dataKB: number;
  storageKB: number;
  indexKB: number;
  protegida: boolean;
}

interface DbHealthResponse {
  dbName: string;
  diasRetencao: number;
  resumo: {
    totalColecoes: number;
    totalDocumentos: number;
    dataSizeMB: number;
    storageSizeMB: number;
    indexSizeMB: number;
    totalDiskMB: number;
    quotaMB: number;
    percentualUsoQuota: number;
  };
  acoesDisponiveis: AcaoLimpeza[];
  colecoesDetalhes: ColecaoDetalhe[];
  dadosProtegidos: string[];
}

interface ManutencaoBancoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('clovis_auth_token') : '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function formatarTamanhoKB(kb: number): string {
  if (!Number.isFinite(kb) || kb <= 0) return '0 KB';
  if (kb >= 1024) return `${(kb / 1024).toFixed(2)} MB`;
  return `${Math.round(kb)} KB`;
}

export default function ManutencaoBancoModal({ isOpen, onClose }: ManutencaoBancoModalProps) {
  const [diasRetencao, setDiasRetencao] = useState<number>(60);
  const [diagnostico, setDiagnostico] = useState<DbHealthResponse | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [executando, setExecutando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [confirmando, setConfirmando] = useState(false);
  const [resultadoLimpeza, setResultadoLimpeza] = useState<{
    totalRemovidos: number;
    resultados: Array<{ acao: string; removidos: number; detalhe: string }>;
  } | null>(null);
  const [mostrarTodasColecoes, setMostrarTodasColecoes] = useState(false);

  const carregarSaude = useCallback(async (dias: number) => {
    setCarregando(true);
    setErro(null);
    setConfirmando(false);
    try {
      const resp = await fetch(`/api/admin/db-health?diasRetencao=${encodeURIComponent(String(dias))}`, {
        headers: getAuthHeaders(),
        cache: 'no-store'
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível consultar a saúde do MongoDB Atlas.');
      }
      setDiagnostico(data as DbHealthResponse);
      const recomendadas = (data.acoesDisponiveis || [])
        .filter((a: AcaoLimpeza) => a.recomendado && a.itensAfetados > 0)
        .map((a: AcaoLimpeza) => a.id);
      setSelecionadas(recomendadas);
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar diagnóstico do banco.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setResultadoLimpeza(null);
      carregarSaude(diasRetencao);
    }
  }, [isOpen, diasRetencao, carregarSaude]);

  if (!isOpen) return null;

  const toggleAcao = (id: string) => {
    setConfirmando(false);
    setSelecionadas((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const economiaSelecionadaKB = (diagnostico?.acoesDisponiveis || [])
    .filter((a) => selecionadas.includes(a.id))
    .reduce((acc, a) => acc + (a.economiaEstimadaKB || 0), 0);

  const itensSelecionados = (diagnostico?.acoesDisponiveis || [])
    .filter((a) => selecionadas.includes(a.id))
    .reduce((acc, a) => acc + (a.itensAfetados || 0), 0);

  const executarLimpezaSegura = async () => {
    if (selecionadas.length === 0) return;
    setExecutando(true);
    setErro(null);
    try {
      const resp = await fetch('/api/admin/db-cleanup', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          acoes: selecionadas,
          diasRetencao
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Falha ao executar a limpeza segura do banco.');
      }
      setResultadoLimpeza({
        totalRemovidos: Number(data.totalRemovidos || 0),
        resultados: Array.isArray(data.resultados) ? data.resultados : []
      });
      if (data.diagnostico) {
        setDiagnostico(data.diagnostico as DbHealthResponse);
        const restantes = (data.diagnostico.acoesDisponiveis || [])
          .filter((a: AcaoLimpeza) => a.recomendado && a.itensAfetados > 0)
          .map((a: AcaoLimpeza) => a.id);
        setSelecionadas(restantes);
      }
      setConfirmando(false);
    } catch (e: any) {
      setErro(e?.message || 'Erro ao limpar dados seguros.');
    } finally {
      setExecutando(false);
    }
  };

  const colecoesVisiveis = mostrarTodasColecoes
    ? diagnostico?.colecoesDetalhes || []
    : (diagnostico?.colecoesDetalhes || []).slice(0, 8);

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:hidden">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Saúde &amp; Limpeza Segura do MongoDB Atlas
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Libera espaço de logs antigos, notificações lidas e caches órfãos sem perder nenhum dado escolar relevante
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => carregarSaude(diasRetencao)}
              disabled={carregando || executando}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
              <span>Reanalisar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
              aria-label="Fechar janela"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {erro && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {resultadoLimpeza && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>
                  Limpeza concluída com segurança: {resultadoLimpeza.totalRemovidos} item(ns)/coleção(ões) limpo(s).
                </span>
              </div>
              <ul className="space-y-1 text-xs text-emerald-800 pl-6 list-disc">
                {resultadoLimpeza.resultados.map((r) => (
                  <li key={r.acao}>{r.detalhe}</li>
                ))}
              </ul>
            </div>
          )}

          {carregando && !diagnostico ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
              <span>Analisando coleções e consumo em disco no MongoDB Atlas...</span>
            </div>
          ) : diagnostico ? (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <HardDrive className="w-4 h-4 text-blue-900" />
                    <span>
                      Uso real em disco ({diagnostico.dbName}):{' '}
                      <strong className="tabular-nums text-blue-950">
                        {diagnostico.resumo.totalDiskMB} MB
                      </strong>{' '}
                      de {diagnostico.resumo.quotaMB} MB ({diagnostico.resumo.percentualUsoQuota}%)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                    <span>{diagnostico.resumo.totalColecoes} coleções</span>
                    <span>·</span>
                    <span>{diagnostico.resumo.totalDocumentos.toLocaleString('pt-BR')} documentos</span>
                    <span>·</span>
                    <span>Dados lógicos: {diagnostico.resumo.dataSizeMB} MB</span>
                  </div>
                </div>
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      diagnostico.resumo.percentualUsoQuota > 80
                        ? 'bg-rose-600'
                        : diagnostico.resumo.percentualUsoQuota > 55
                        ? 'bg-amber-500'
                        : 'bg-blue-900'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(2, diagnostico.resumo.percentualUsoQuota))}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-950 space-y-1">
                  <div className="font-bold">Dados escolares 100% blindados contra remoção</div>
                  <p className="text-emerald-800 leading-relaxed">
                    {diagnostico.dadosProtegidos.join(' · ')} nunca são alterados pela rotina de limpeza.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Limpezas Seguras Disponíveis
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <label htmlFor="db-cleanup-retencao" className="text-slate-600 font-medium">
                      Preservar histórico recente de:
                    </label>
                    <select
                      id="db-cleanup-retencao"
                      value={diasRetencao}
                      onChange={(e) => setDiasRetencao(Number(e.target.value))}
                      disabled={carregando || executando}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold text-xs cursor-pointer"
                    >
                      <option value={30}>30 dias</option>
                      <option value={60}>60 dias (Recomendado)</option>
                      <option value={90}>90 dias</option>
                      <option value={180}>180 dias</option>
                    </select>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {diagnostico.acoesDisponiveis.map((acao) => {
                    const checked = selecionadas.includes(acao.id);
                    const disabled = acao.itensAfetados === 0 || executando;
                    return (
                      <label
                        key={acao.id}
                        className={`flex items-start gap-3 p-3.5 transition-colors ${
                          disabled ? 'bg-slate-50/60 opacity-60 cursor-not-allowed' : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleAcao(acao.id)}
                          className="mt-0.5 w-4 h-4 accent-blue-900 rounded cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">{acao.titulo}</span>
                            <div className="flex items-center gap-2 text-[11px] tabular-nums">
                              <span
                                className={`font-semibold ${
                                  acao.itensAfetados > 0 ? 'text-blue-900' : 'text-slate-400'
                                }`}
                              >
                                {acao.itensAfetados} item(ns)
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="font-semibold text-emerald-700">
                                ~{formatarTamanhoKB(acao.economiaEstimadaKB)}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                            {acao.descricao}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Maiores Coleções no Banco
                  </h3>
                  {diagnostico.colecoesDetalhes.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setMostrarTodasColecoes((v) => !v)}
                      className="text-xs font-semibold text-blue-900 hover:underline cursor-pointer"
                    >
                      {mostrarTodasColecoes
                        ? 'Mostrar principais'
                        : `Ver todas (${diagnostico.colecoesDetalhes.length})`}
                    </button>
                  )}
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2 font-semibold">Coleção</th>
                        <th className="px-3.5 py-2 font-semibold text-right">Documentos</th>
                        <th className="px-3.5 py-2 font-semibold text-right">Em Disco</th>
                        <th className="px-3.5 py-2 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {colecoesVisiveis.map((c) => (
                        <tr key={c.nome} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2 font-mono text-[11px] text-slate-800">{c.nome}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums text-slate-700">
                            {c.documentos.toLocaleString('pt-BR')}
                          </td>
                          <td className="px-3.5 py-2 text-right tabular-nums font-semibold text-slate-900">
                            {formatarTamanhoKB(c.storageKB + c.indexKB)}
                          </td>
                          <td className="px-3.5 py-2 text-right text-[11px]">
                            {c.protegida ? (
                              <span className="font-semibold text-emerald-700">Protegida</span>
                            ) : (
                              <span className="text-slate-500">Auxiliar / Histórico</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 tabular-nums">
            {selecionadas.length > 0 && itensSelecionados > 0 ? (
              <>
                Selecionado: <strong>{itensSelecionados} item(ns)</strong> · economia estimada de{' '}
                <strong className="text-emerald-700">~{formatarTamanhoKB(economiaSelecionadaKB)}</strong>
              </>
            ) : (
              'Selecione ao menos uma ação com itens pendentes para limpar.'
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Fechar
            </button>

            {confirmando ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmando(false)}
                  disabled={executando}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={executarLimpezaSegura}
                  disabled={executando || selecionadas.length === 0}
                  className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {executando ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirmar Limpeza Segura</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmando(true)}
                disabled={carregando || executando || selecionadas.length === 0 || itensSelecionados === 0}
                className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Itens Selecionados</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

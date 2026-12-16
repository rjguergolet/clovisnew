import React, { useState } from 'react';
import { db, collection, addDoc } from '../../lib/database';

export interface SecretariaWorkspaceProps {
  alunos: any[];
  atrasosHoje: any[];
  turmasMaisAtrasos: [string, number][];
  chamadaHojeStats: {
    registrosHoje: number;
    presentes: number;
    faltas: number;
    justificadas: number;
    turmasComChamada: number;
  };
  currentUser: { nome: string; email: string; cargo: string };
  anoLetivo: string;
  getRealStudentFreq: (aluno: any) => number | null;
  onAfterSave: () => void;
  onNavigate: (tab: string) => void;
}

export default function SecretariaWorkspace({
  alunos,
  atrasosHoje,
  turmasMaisAtrasos,
  chamadaHojeStats,
  currentUser,
  anoLetivo,
  getRealStudentFreq,
  onAfterSave,
  onNavigate
}: SecretariaWorkspaceProps) {
  const [subTab, setSubTab] = useState<'atraso' | 'documentos' | 'chamada'>('atraso');

  // Registro de Atraso
  const [buscaAlunoAtraso, setBuscaAlunoAtraso] = useState('');
  const [alunoSelecionadoAtraso, setAlunoSelecionadoAtraso] = useState<any | null>(null);
  const [horarioAtraso, setHorarioAtraso] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [motivoAtraso, setMotivoAtraso] = useState('Transporte / Trânsito');
  const [justificadoAtraso, setJustificadoAtraso] = useState(false);
  const [obsAtraso, setObsAtraso] = useState('');
  const [salvandoAtraso, setSalvandoAtraso] = useState(false);
  const [comprovanteAtraso, setComprovanteAtraso] = useState<any | null>(null);

  // Emissão de Documentos
  const [tipoDocumento, setTipoDocumento] = useState<'matricula' | 'frequencia' | 'transferencia' | 'comparecimento'>('matricula');
  const [buscaAlunoDoc, setBuscaAlunoDoc] = useState('');
  const [alunoSelecionadoDoc, setAlunoSelecionadoDoc] = useState<any | null>(null);
  const [nomeResponsavelDoc, setNomeResponsavelDoc] = useState('');
  const [periodoDoc, setPeriodoDoc] = useState('07:30 às 11:30');
  const [documentoPronto, setDocumentoPronto] = useState<any | null>(null);

  const handleRegistrarAtraso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alunoSelecionadoAtraso) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Selecione um estudante para registrar o atraso', 'warning');
      }
      return;
    }

    setSalvandoAtraso(true);
    try {
      const hoje = new Date().toISOString().slice(0, 10);
      const descCompleta = `Entrada com atraso registrada pela Secretaria às ${horarioAtraso}. Motivo: ${motivoAtraso}. Justificado: ${justificadoAtraso ? 'Sim' : 'Não'}. ${obsAtraso ? 'Observações: ' + obsAtraso : ''}`;

      // REGRA CRÍTICA: Sem id ou _id no payload enviado ao banco
      const payloadOcorrencia = {
        ra: alunoSelecionadoAtraso.ra,
        nomeAluno: alunoSelecionadoAtraso.nome,
        turma: alunoSelecionadoAtraso.turma,
        tipo: 'ATRASO',
        categoria: 'Atraso de Entrada',
        descricao: descCompleta,
        isAtraso: true,
        justificado: justificadoAtraso,
        horarioAtraso,
        motivo: motivoAtraso,
        data: hoje,
        autor: `${currentUser.nome} (${currentUser.cargo})`,
        autor_nome: currentUser.nome,
        autor_cargo: currentUser.cargo,
        autor_email: currentUser.email,
        criadoEm: new Date().toISOString(),
        atualizadoEm: new Date().toISOString()
      };

      const docRefAtraso = await addDoc(collection(db, 'ocorrencias'), payloadOcorrencia);
      if (typeof window !== 'undefined') {
        if (!Array.isArray((window as any).ocorrenciasTopLevel)) (window as any).ocorrenciasTopLevel = [];
        (window as any).ocorrenciasTopLevel.unshift({ ...payloadOcorrencia, id: docRefAtraso.id });
        if (typeof (window as any).verificarGatilhoAtrasosMes === 'function') {
          await (window as any).verificarGatilhoAtrasosMes(alunoSelecionadoAtraso);
        }
      }

      setComprovanteAtraso({
        protocolo: `ATR-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`,
        alunoNome: alunoSelecionadoAtraso.nome,
        alunoRa: alunoSelecionadoAtraso.ra,
        turma: alunoSelecionadoAtraso.turma,
        horario: horarioAtraso,
        data: new Date().toLocaleDateString('pt-BR'),
        motivo: motivoAtraso,
        justificado: justificadoAtraso,
        atendente: currentUser.nome
      });

      setAlunoSelecionadoAtraso(null);
      setBuscaAlunoAtraso('');
      setObsAtraso('');
      onAfterSave();

      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Atraso registrado com sucesso! Comprovante gerado.', 'success');
      }
    } catch (err: any) {
      console.error(err);
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Erro ao registrar atraso: ' + err.message, 'error');
      }
    } finally {
      setSalvandoAtraso(false);
    }
  };

  const handleGerarDocumento = () => {
    if (!alunoSelecionadoDoc) {
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Selecione um aluno para gerar o documento', 'warning');
      }
      return;
    }

    const hoje = new Date();
    const dataExtenso = hoje.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
    const freqReal = getRealStudentFreq(alunoSelecionadoDoc);

    let titulo = '';
    let corpo = '';

    if (tipoDocumento === 'matricula') {
      titulo = 'ATESTADO DE MATRÍCULA E FREQUÊNCIA';
      corpo = `Atestamos, para os devidos fins a pedido da parte interessada, que o(a) estudante ${alunoSelecionadoDoc.nome}, portador(a) do R.A. nº ${alunoSelecionadoDoc.ra}, encontra-se regularmente matriculado(a) e com frequência ativa no ano letivo de ${anoLetivo}, cursando a turma ${alunoSelecionadoDoc.turma}, no Regime de Turno Único do Programa Ensino Integral (PEI), nesta Unidade Escolar sob jurisdição da Diretoria de Ensino da Região Leste 4.`;
    } else if (tipoDocumento === 'frequencia') {
      titulo = 'DECLARAÇÃO DE ASSIDUIDADE E FREQUÊNCIA ESCOLAR';
      const trechoFreq =
        freqReal !== null
          ? `apresenta frequência apurada de ${freqReal.toFixed(1).replace('.', ',')}% no corrente ano letivo`
          : 'mantém frequência escolar acompanhada nos registros oficiais de prontuário do corrente ano letivo';
      corpo = `Declaramos, para os devidos fins de comprovação perante órgãos públicos e benefícios sociais, que o(a) estudante ${alunoSelecionadoDoc.nome}, R.A. nº ${alunoSelecionadoDoc.ra}, devidamente matriculado(a) na turma ${alunoSelecionadoDoc.turma}, ${trechoFreq}, nos termos da Lei Federal nº 9.394/96 (LDB).`;
    } else if (tipoDocumento === 'transferencia') {
      titulo = 'DECLARAÇÃO DE TRANSFERÊNCIA EM PROCESSO';
      corpo = `Declaramos que o(a) estudante ${alunoSelecionadoDoc.nome}, R.A. nº ${alunoSelecionadoDoc.ra}, turma ${alunoSelecionadoDoc.turma}, solicitou transferência desta Unidade Escolar nesta data, estando desvinculado(a) e com seu prontuário em processo de conferência para emissão do Histórico Escolar definitivo no prazo regulamentar de até 30 (trinta) dias.`;
    } else {
      titulo = 'DECLARAÇÃO DE COMPARECIMENTO DO RESPONSÁVEL';
      corpo = `Declaramos para os devidos fins de justificativa de ausência laboral que o(a) Sr(a). ${nomeResponsavelDoc || 'Responsável Legal'}, responsável pelo(a) estudante ${alunoSelecionadoDoc.nome} (R.A. ${alunoSelecionadoDoc.ra}, turma ${alunoSelecionadoDoc.turma}), esteve presente nesta Unidade Escolar no dia ${hoje.toLocaleDateString('pt-BR')}, no período das ${periodoDoc}, para tratar de assuntos de interesse escolar e pedagógico.`;
    }

    setDocumentoPronto({
      titulo,
      corpo,
      aluno: alunoSelecionadoDoc,
      dataExtenso,
      emissor: currentUser.nome,
      cargoEmissor: currentUser.cargo || 'Secretaria Escolar'
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('atraso')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'atraso' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Registrar Atraso
          </button>
          <button
            type="button"
            onClick={() => setSubTab('documentos')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'documentos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Emitir Declarações
          </button>
          <button
            type="button"
            onClick={() => setSubTab('chamada')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'chamada' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Chamada &amp; Portão Hoje
          </button>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('presenca-diaria')}
          className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer whitespace-nowrap"
        >
          Abrir Chamada Diária →
        </button>
      </div>

      {subTab === 'atraso' && (
        <form onSubmit={handleRegistrarAtraso} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Estudante (Nome ou RA)</label>
              <input
                type="text"
                value={buscaAlunoAtraso}
                onChange={(e) => setBuscaAlunoAtraso(e.target.value)}
                placeholder="Digite para filtrar..."
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900/15"
              />
              {buscaAlunoAtraso.length >= 2 && !alunoSelecionadoAtraso?.nome?.includes(buscaAlunoAtraso.split(' (')[0]) && (
                <div className="max-h-36 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-sm divide-y divide-slate-100">
                  {alunos
                    .filter((a) => {
                      const t = buscaAlunoAtraso.toLowerCase();
                      return String(a.nome || '').toLowerCase().includes(t) || String(a.ra || '').includes(t);
                    })
                    .slice(0, 6)
                    .map((a) => (
                      <div
                        key={a.id || a.ra}
                        onClick={() => {
                          setAlunoSelecionadoAtraso(a);
                          setBuscaAlunoAtraso(`${a.nome} (${a.turma})`);
                        }}
                        className="p-2 text-xs hover:bg-slate-50 cursor-pointer flex justify-between items-center"
                      >
                        <span className="font-semibold text-slate-800 truncate">{a.nome}</span>
                        <span className="text-[11px] tabular-nums text-slate-500 shrink-0">{a.turma}</span>
                      </div>
                    ))}
                </div>
              )}
              {alunoSelecionadoAtraso && (
                <p className="text-[11px] text-emerald-700 font-medium pt-0.5">
                  Selecionado: {alunoSelecionadoAtraso.nome} · RA {alunoSelecionadoAtraso.ra} ({alunoSelecionadoAtraso.turma})
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Horário</label>
                <input
                  type="time"
                  value={horarioAtraso}
                  onChange={(e) => setHorarioAtraso(e.target.value)}
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none tabular-nums font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Motivo</label>
                <select
                  value={motivoAtraso}
                  onChange={(e) => setMotivoAtraso(e.target.value)}
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none cursor-pointer"
                >
                  <option value="Transporte / Trânsito">Transporte / Trânsito</option>
                  <option value="Consulta Médica / Odontológica">Consulta Médica / Odontológica</option>
                  <option value="Problemas Pessoais / Familiares">Problemas Pessoais / Familiares</option>
                  <option value="Acordou Tarde">Acordou Tarde</option>
                  <option value="Sem Justificativa">Sem Justificativa</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Observação</label>
                <textarea
                  rows={2}
                  value={obsAtraso}
                  onChange={(e) => setObsAtraso(e.target.value)}
                  placeholder="Ex: Atestado médico entregue..."
                  className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none"
                />
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={justificadoAtraso}
                    onChange={(e) => setJustificadoAtraso(e.target.checked)}
                    className="rounded text-slate-900 cursor-pointer"
                  />
                  <span>Justificado com documento</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={salvandoAtraso}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-lg transition cursor-pointer disabled:opacity-50"
              >
                {salvandoAtraso ? 'Registrando...' : 'Registrar & Emitir Slip'}
              </button>
            </div>
          </div>
        </form>
      )}

      {subTab === 'documentos' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tipo de Documento</label>
              <select
                value={tipoDocumento}
                onChange={(e) => setTipoDocumento(e.target.value as any)}
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none cursor-pointer"
              >
                <option value="matricula">Atestado de Matrícula</option>
                <option value="frequencia">Declaração de Frequência</option>
                <option value="transferencia">Guia de Transferência</option>
                <option value="comparecimento">Comparecimento do Responsável</option>
              </select>
            </div>

            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Aluno Solicitante</label>
              <input
                type="text"
                value={buscaAlunoDoc}
                onChange={(e) => setBuscaAlunoDoc(e.target.value)}
                placeholder="Digite nome ou RA do aluno..."
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none"
              />
              {buscaAlunoDoc.length >= 2 && !alunoSelecionadoDoc?.nome?.includes(buscaAlunoDoc.split(' (')[0]) && (
                <div className="max-h-36 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-sm divide-y divide-slate-100">
                  {alunos
                    .filter((a) => {
                      const t = buscaAlunoDoc.toLowerCase();
                      return String(a.nome || '').toLowerCase().includes(t) || String(a.ra || '').includes(t);
                    })
                    .slice(0, 6)
                    .map((a) => (
                      <div
                        key={a.id || a.ra}
                        onClick={() => {
                          setAlunoSelecionadoDoc(a);
                          setBuscaAlunoDoc(`${a.nome} (${a.turma})`);
                        }}
                        className="p-2 text-xs hover:bg-slate-50 cursor-pointer flex justify-between items-center"
                      >
                        <span className="font-semibold text-slate-800 truncate">{a.nome}</span>
                        <span className="text-[11px] tabular-nums text-slate-500 shrink-0">{a.turma}</span>
                      </div>
                    ))}
                </div>
              )}
              {alunoSelecionadoDoc && (
                <p className="text-[11px] text-indigo-700 font-medium pt-0.5">
                  Selecionado: {alunoSelecionadoDoc.nome} · RA {alunoSelecionadoDoc.ra} ({alunoSelecionadoDoc.turma})
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleGerarDocumento}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-lg transition cursor-pointer"
            >
              Visualizar &amp; Imprimir
            </button>
          </div>

          {tipoDocumento === 'comparecimento' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Nome do Responsável</label>
                <input
                  type="text"
                  value={nomeResponsavelDoc}
                  onChange={(e) => setNomeResponsavelDoc(e.target.value)}
                  placeholder="Nome completo do responsável..."
                  className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Horário de Permanência</label>
                <input
                  type="text"
                  value={periodoDoc}
                  onChange={(e) => setPeriodoDoc(e.target.value)}
                  placeholder="Ex: 08:00 às 09:30"
                  className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'chamada' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <span className="text-[11px] text-slate-500 block">Registros Hoje</span>
              <span className="text-lg font-bold text-slate-900 tabular-nums">{chamadaHojeStats.registrosHoje}</span>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <span className="text-[11px] text-emerald-700 block">Presentes</span>
              <span className="text-lg font-bold text-emerald-700 tabular-nums">{chamadaHojeStats.presentes}</span>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <span className="text-[11px] text-rose-700 block">Faltas Hoje</span>
              <span className="text-lg font-bold text-rose-700 tabular-nums">{chamadaHojeStats.faltas}</span>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <span className="text-[11px] text-amber-800 block">Justificadas</span>
              <span className="text-lg font-bold text-amber-800 tabular-nums">{chamadaHojeStats.justificadas}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-800">
                <span>Atrasos Hoje ({atrasosHoje.length})</span>
                <button
                  type="button"
                  onClick={() => onNavigate('dash-pontualidade')}
                  className="text-indigo-700 hover:underline cursor-pointer"
                >
                  Dashboard →
                </button>
              </div>
              {atrasosHoje.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">Nenhum atraso registrado hoje.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                  {atrasosHoje.slice(0, 6).map((o, idx) => (
                    <div key={o.id || idx} className="px-3.5 py-2 flex items-center justify-between text-xs">
                      <div className="min-w-0 pr-2">
                        <p className="font-semibold text-slate-900 truncate">{o.nomeAluno || o.alunoNome || `RA ${o.ra}`}</p>
                        <p className="text-[11px] text-slate-500 truncate">{o.turma} · {o.motivo || 'Atraso'}</p>
                      </div>
                      <span className="tabular-nums font-semibold text-slate-700 shrink-0">
                        {o.horarioAtraso || o.hora || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800">
                Turmas com Mais Atrasos no Mês
              </div>
              {turmasMaisAtrasos.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">Sem dados no mês vigente.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {turmasMaisAtrasos.map(([turma, count]) => (
                    <div key={turma} className="px-3.5 py-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{turma}</span>
                      <span className="tabular-nums font-bold text-slate-900">{count} registro(s)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {comprovanteAtraso && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="text-center border-b border-slate-200 pb-3">
                <p className="text-[11px] text-slate-400">Governo do Estado de São Paulo · SEDUC-SP</p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">EE Clóvis de Lucca · PEI</h3>
                <p className="text-xs font-semibold text-amber-700 mt-0.5">Comprovante de Entrada com Atraso</p>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50 text-xs">
                <div className="flex justify-between px-3.5 py-2"><span className="text-slate-500">Protocolo</span><span className="tabular-nums font-bold text-slate-900">{comprovanteAtraso.protocolo}</span></div>
                <div className="flex justify-between px-3.5 py-2"><span className="text-slate-500">Estudante</span><span className="font-semibold text-slate-900">{comprovanteAtraso.alunoNome}</span></div>
                <div className="flex justify-between px-3.5 py-2"><span className="text-slate-500">RA / Turma</span><span className="tabular-nums text-slate-900">{comprovanteAtraso.alunoRa} · {comprovanteAtraso.turma}</span></div>
                <div className="flex justify-between px-3.5 py-2"><span className="text-slate-500">Data / Hora</span><span className="tabular-nums font-semibold text-slate-900">{comprovanteAtraso.data} às {comprovanteAtraso.horario}</span></div>
                <div className="flex justify-between px-3.5 py-2"><span className="text-slate-500">Motivo</span><span className="text-slate-900">{comprovanteAtraso.motivo}</span></div>
                <div className="flex justify-between px-3.5 py-2"><span className="text-slate-500">Situação</span><span className={comprovanteAtraso.justificado ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>{comprovanteAtraso.justificado ? 'Justificado' : 'Não Justificado'}</span></div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex gap-2.5">
              <button type="button" onClick={() => setComprovanteAtraso(null)} className="w-1/2 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer">Concluir</button>
              <button type="button" onClick={() => window.print()} className="w-1/2 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">Imprimir Slip</button>
            </div>
          </div>
        </div>
      )}

      {documentoPronto && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-6 sm:p-8 space-y-6 overflow-y-auto">
              <div className="text-center space-y-1 border-b-2 border-slate-900 pb-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">GOVERNO DO ESTADO DE SÃO PAULO · SECRETARIA DA EDUCAÇÃO</p>
                <p className="text-xs font-semibold text-slate-700">DIRETORIA DE ENSINO DA REGIÃO LESTE 4</p>
                <h2 className="text-lg font-bold text-slate-900">ESCOLA ESTADUAL CLÓVIS DE LUCCA · PROGRAMA ENSINO INTEGRAL</h2>
                <p className="text-[11px] text-slate-500 tabular-nums">CIE: 004128 · CNPJ: 48.031.918/0001-20 · Rua do Oratório, São Paulo - SP</p>
              </div>
              <div className="text-center py-2">
                <h3 className="text-base font-bold text-slate-900 uppercase tracking-wide underline underline-offset-4">{documentoPronto.titulo}</h3>
              </div>
              <div className="text-sm text-slate-800 text-justify leading-relaxed p-4 bg-slate-50 rounded-xl border border-slate-200">
                {documentoPronto.corpo}
              </div>
              <div className="text-right text-xs text-slate-600 font-medium">São Paulo, {documentoPronto.dataExtenso}.</div>
              <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
                <div className="space-y-1">
                  <div className="w-48 h-0.5 bg-slate-400 mx-auto"></div>
                  <p className="font-semibold text-slate-800">{documentoPronto.emissor}</p>
                  <p className="text-[11px] text-slate-500">{documentoPronto.cargoEmissor}</p>
                </div>
                <div className="space-y-1">
                  <div className="w-48 h-0.5 bg-slate-400 mx-auto"></div>
                  <p className="font-semibold text-slate-800">Direção Escolar</p>
                  <p className="text-[11px] text-slate-500">EE Clóvis de Lucca</p>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <button type="button" onClick={() => setDocumentoPronto(null)} className="px-5 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer">Voltar</button>
              <button type="button" onClick={() => window.print()} className="px-6 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">Imprimir Documento Oficial</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

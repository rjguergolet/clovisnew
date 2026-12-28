import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Database,
  Laptop,
  Layers,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { getAuthHeaders } from '../lib/auth';
import {
  isPerfilSomenteLeitura,
  normalizarCargo,
  obterRotuloCargoAmigavel,
  obterUsuarioAtivoCompleto
} from '../modules/authHelper';
import {
  EquipamentoEmprestimo,
  EquipamentoItem,
  EquipamentoKit,
  EquipamentosResumoPainel
} from '../modules/equipamentosTypes';
import AgendamentosTab from './equipamentos/AgendamentosTab';
import InventarioTab from './equipamentos/InventarioTab';
import KitsTab, { OcupacaoItemHoje } from './equipamentos/KitsTab';
import BackupsImportTab from './equipamentos/BackupsImportTab';
import RelatoriosManutencaoTab from './equipamentos/RelatoriosManutencaoTab';
import AgendamentoModal, { AgendamentoPrefill } from './equipamentos/AgendamentoModal';
import SubstituirEquipamentoModal from './equipamentos/SubstituirEquipamentoModal';

type MainTab = 'agendamentos' | 'inventario' | 'kits' | 'relatorios' | 'backups';

const GESTAO_SET = new Set(['DIRETOR', 'VICE_DIRETOR', 'CGPG', 'SENIOR_GOE']);
const OPERADOR_SET = new Set(['DIRETOR', 'VICE_DIRETOR', 'CGPG', 'SENIOR_GOE', 'PAAC', 'SECRETARIA']);

export default function EquipamentosPage() {
  const [usuario, setUsuario] = useState(() => obterUsuarioAtivoCompleto());
  const [abaAtiva, setAbaAtiva] = useState<MainTab>('agendamentos');

  const [resumo, setResumo] = useState<EquipamentosResumoPainel | null>(null);
  const [itens, setItens] = useState<EquipamentoItem[]>([]);
  const [kits, setKits] = useState<EquipamentoKit[]>([]);
  const [painelEmprestimos, setPainelEmprestimos] = useState<EquipamentoEmprestimo[]>([]);
  const [carregandoBase, setCarregandoBase] = useState(true);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Estado do Modal de Agendamento compartilhado entre todas as abas
  const [modalAberto, setModalAberto] = useState(false);
  const [modalRecorrente, setModalRecorrente] = useState(false);
  const [editandoEmp, setEditandoEmp] = useState<EquipamentoEmprestimo | null>(null);
  const [preItem, setPreItem] = useState<EquipamentoItem | null>(null);
  const [preKit, setPreKit] = useState<EquipamentoKit | null>(null);
  const [prefillDados, setPrefillDados] = useState<AgendamentoPrefill | null>(null);

  // Estado do Modal de Substituição de Equipamento (Avaria / Defeito)
  const [substituirState, setSubstituirState] = useState<{
    item: EquipamentoItem;
    kitIdFiltro?: string;
    motivoInicial?: string;
  } | null>(null);

  const [filtroInicial, setFiltroInicial] = useState<{
    subAba?: 'painel' | 'todos' | 'historico';
    filtro?: 'todos' | 'em_uso' | 'para_entregar' | 'atrasados';
    ts: number;
  } | null>(null);
  const [statusInventarioInicial, setStatusInventarioInicial] = useState<{ status: string; ts: number } | null>(null);

  // Sincronização em tempo real com o Simulador Global de Perfil da Direção
  useEffect(() => {
    const syncUser = () => setUsuario(obterUsuarioAtivoCompleto());
    window.addEventListener('clovis_simulated_user_changed', syncUser);
    window.addEventListener('clovis_role_changed', syncUser);
    window.addEventListener('taborrolechange', syncUser);
    return () => {
      window.removeEventListener('clovis_simulated_user_changed', syncUser);
      window.removeEventListener('clovis_role_changed', syncUser);
      window.removeEventListener('taborrolechange', syncUser);
    };
  }, []);

  const roleNorm = normalizarCargo(usuario?.cargo || 'PROFESSOR');
  const isSomenteLeitura = isPerfilSomenteLeitura(roleNorm);
  const isGestao = GESTAO_SET.has(roleNorm) && !isSomenteLeitura;
  const isOperador = OPERADOR_SET.has(roleNorm) && !isSomenteLeitura;
  const canVerRelatorios = isOperador || isSomenteLeitura;

  // Se o usuário simulado perder acesso à aba backups ou relatórios, volta para agendamentos
  useEffect(() => {
    if (abaAtiva === 'backups' && !isOperador) {
      setAbaAtiva('agendamentos');
    } else if (abaAtiva === 'relatorios' && !canVerRelatorios) {
      setAbaAtiva('agendamentos');
    }
  }, [abaAtiva, isOperador, canVerRelatorios]);

  const notificar = useCallback((msg?: string) => {
    if (!msg) return;
    if (typeof (window as any).showToast === 'function') {
      (window as any).showToast(msg, 'success');
    }
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 5500);
  }, []);

  const carregarDadosBase = useCallback(async () => {
    setCarregandoBase(true);
    try {
      const headers = getAuthHeaders();
      const [resumoResp, itensResp, kitsResp, painelResp] = await Promise.all([
        fetch('/api/equipamentos/resumo-painel', { headers }),
        fetch('/api/equipamentos/itens', { headers }),
        fetch('/api/equipamentos/kits', { headers }),
        fetch('/api/equipamentos/emprestimos?modo=painel&limit=250', { headers })
      ]);

      if (resumoResp.ok) {
        setResumo(await resumoResp.json());
      }
      if (itensResp.ok) {
        const d = await itensResp.json();
        setItens(Array.isArray(d.items) ? d.items : []);
      }
      if (kitsResp.ok) {
        const d = await kitsResp.json();
        setKits(Array.isArray(d.kits) ? d.kits : []);
      }
      if (painelResp.ok) {
        const d = await painelResp.json();
        setPainelEmprestimos(Array.isArray(d.items) ? d.items : []);
      }
    } catch {
      // mantém cache atual
    } finally {
      setCarregandoBase(false);
    }
  }, []);

  useEffect(() => {
    carregarDadosBase();
  }, [carregarDadosBase]);

  // Mapa em tempo real dos equipamentos e kits emprestados/reservados no dia (incluindo bloqueio individual de itens em kits)
  const ocupacaoHoje = useMemo<Record<string, OcupacaoItemHoje>>(() => {
    const map: Record<string, OcupacaoItemHoje> = {};
    const kitsMap = new Map(kits.map((k) => [k.id, k]));

    for (const emp of painelEmprestimos) {
      if (emp.status !== 'Pendente') continue;
      const entry: OcupacaoItemHoje = {
        solicitante: emp.solicitante,
        turmaOuSala: emp.turmaOuSala || '',
        retirado: Boolean(emp.retirado)
      };

      if (!map[emp.equipamentoId] || emp.retirado) {
        map[emp.equipamentoId] = entry;
      }

      if (emp.tipoEmprestimo === 'kit') {
        const kitRef = kitsMap.get(emp.kitId || emp.equipamentoId);
        const linkedIds =
          kitRef?.itensIds && kitRef.itensIds.length > 0
            ? kitRef.itensIds
            : Array.isArray(emp.itensIds)
            ? emp.itensIds
            : [];
        const nomeKit = emp.kitNome || emp.equipamentoNome;
        for (const itemId of linkedIds) {
          if (!map[itemId] || emp.retirado) {
            map[itemId] = {
              ...entry,
              viaKitNome: nomeKit
            };
          }
        }
      }
    }

    return map;
  }, [painelEmprestimos, kits]);

  // Consome atalhos vindos da Página Inicial (ex.: "Reservar equip." nas aulas do dia ou cliques no resumo)
  useEffect(() => {
    const win = window as any;
    const navIntent = win.__equipamentosInitialNav;
    if (navIntent && typeof navIntent === 'object') {
      delete win.__equipamentosInitialNav;
      if (navIntent.tab && ['agendamentos', 'inventario', 'kits', 'relatorios', 'backups'].includes(navIntent.tab)) {
        setAbaAtiva(navIntent.tab);
      }
      if (navIntent.filtro || navIntent.subAba) {
        setFiltroInicial({
          subAba: navIntent.subAba || 'painel',
          filtro: navIntent.filtro || 'todos',
          ts: Date.now()
        });
      }
      if (navIntent.statusInventario) {
        setStatusInventarioInicial({ status: navIntent.statusInventario, ts: Date.now() });
      }
    }

    const pre = win.__equipamentosPreAgendamento;
    if (pre && typeof pre === 'object') {
      delete win.__equipamentosPreAgendamento;
      setAbaAtiva('agendamentos');
      setEditandoEmp(null);
      setPreItem(null);
      setPreKit(null);
      setPrefillDados(pre);
      setModalRecorrente(false);
      setModalAberto(true);
    }
  }, []);

  const handleAtualizado = useCallback(
    (msg?: string) => {
      if (msg) notificar(msg);
      carregarDadosBase();
      setRefreshSignal((s) => s + 1);
    },
    [carregarDadosBase, notificar]
  );

  // Sugestões reais de turmas e professores já carregados no cache do sistema escolar
  const turmasSugeridas = useMemo(() => {
    const set = new Set<string>();
    const alunosCache = (window as any).allStudentsData;
    if (Array.isArray(alunosCache)) {
      alunosCache.forEach((a: any) => {
        if (a?.turma) set.add(String(a.turma).trim());
      });
    }
    const gradeCache = (window as any).gradeCache;
    if (Array.isArray(gradeCache)) {
      gradeCache.forEach((g: any) => {
        if (g?.turma) set.add(String(g.turma).trim());
      });
    }
    ['Sala TI', 'Laboratório', 'ACESSA', 'Biblioteca', 'Coordenação', 'Sala dos Professores'].forEach((s) => set.add(s));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, []);

  const professoresSugeridos = useMemo(() => {
    const set = new Set<string>();
    const usuariosCache = (window as any).usuariosCache;
    if (Array.isArray(usuariosCache)) {
      usuariosCache.forEach((u: any) => {
        if (u?.nome) set.add(String(u.nome).trim());
      });
    }
    const gradeCache = (window as any).gradeCache;
    if (Array.isArray(gradeCache)) {
      gradeCache.forEach((g: any) => {
        if (g?.professor) set.add(String(g.professor).trim());
      });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, []);

  const abrirNovoAgendamento = (recorrente: boolean) => {
    setEditandoEmp(null);
    setPreItem(null);
    setPreKit(null);
    setPrefillDados(null);
    setModalRecorrente(recorrente);
    setModalAberto(true);
  };

  const abrirEdicaoAgendamento = (emp: EquipamentoEmprestimo) => {
    setEditandoEmp(emp);
    setPreItem(null);
    setPreKit(null);
    setPrefillDados(null);
    setModalRecorrente(false);
    setModalAberto(true);
  };

  const abrirEmprestarItem = (item: EquipamentoItem) => {
    setEditandoEmp(null);
    setPreItem(item);
    setPreKit(null);
    setPrefillDados(null);
    setModalRecorrente(false);
    setModalAberto(true);
  };

  const abrirAgendarKit = (kit: EquipamentoKit) => {
    setEditandoEmp(null);
    setPreItem(null);
    setPreKit(kit);
    setPrefillDados(null);
    setModalRecorrente(false);
    setModalAberto(true);
  };

  const abrirSubstituirItem = (item: EquipamentoItem, kitIdFiltro?: string, motivoInicial?: string) => {
    setSubstituirState({ item, kitIdFiltro, motivoInicial });
  };

  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-7xl mx-auto space-y-5">
      {/* Cabeçalho integrado ao padrão da escola */}
      <div className="bg-slate-950 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-md shrink-0">
            <Laptop className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black tracking-tight">Equipamentos & Recursos</h1>
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 text-[10px] font-black uppercase tracking-wider">
                Aulas & Inventário
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Controle integrado de empréstimos, kits coletivos, uso fixo e patrimônio tecnológico
            </p>
          </div>
        </div>

        {/* Navegação principal do módulo */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAbaAtiva('agendamentos')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
              abaAtiva === 'agendamentos'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Agendamentos
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('inventario')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
              abaAtiva === 'inventario'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
            }`}
          >
            <Laptop className="w-3.5 h-3.5" />
            Equipamentos
            {resumo && (
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${abaAtiva === 'inventario' ? 'bg-slate-950/15 text-slate-950' : 'bg-slate-800 text-cyan-300'}`}>
                {resumo.totalEstoque}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('kits')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
              abaAtiva === 'kits'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Kits
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${abaAtiva === 'kits' ? 'bg-slate-950/15 text-slate-950' : 'bg-slate-800 text-cyan-300'}`}>
              {kits.length}
            </span>
          </button>

          {canVerRelatorios && (
            <button
              type="button"
              onClick={() => setAbaAtiva('relatorios')}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                abaAtiva === 'relatorios'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Relatórios & Manutenção
              {(resumo?.manutencao || 0) > 0 && (
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${abaAtiva === 'relatorios' ? 'bg-slate-950/15 text-slate-950' : 'bg-amber-500/20 text-amber-300'}`}>
                  {resumo?.manutencao}
                </span>
              )}
            </button>
          )}

          {isOperador && (
            <button
              type="button"
              onClick={() => setAbaAtiva('backups')}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                abaAtiva === 'backups'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              Importar & Backups
            </button>
          )}

          <button
            type="button"
            onClick={() => handleAtualizado()}
            title="Atualizar dados"
            className="p-2 rounded-xl bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-cyan-300 border border-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${carregandoBase ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Faixa de perfil / permissão */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-cyan-700" />
          <span>
            Perfil ativo: <strong className="text-slate-800">{obterRotuloCargoAmigavel(roleNorm)}</strong>
            {isGestao
              ? ' — Controle total (inventário, kits, empréstimos, exclusões e backups)'
              : isOperador
              ? ' — Operação diária (entregas, devoluções, avarias, inventário e backups)'
              : isSomenteLeitura
              ? ' — Visualização somente leitura'
              : ' — Consulta de disponibilidade e reserva para suas aulas'}
          </span>
        </div>
        {toastMsg && (
          <div className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
            {toastMsg}
          </div>
        )}
      </div>

      {/* Conteúdo da Aba Ativa */}
      {abaAtiva === 'agendamentos' && (
        <AgendamentosTab
          resumo={resumo}
          kits={kits}
          usuarioAtual={{
            nome: usuario?.nome || '',
            email: usuario?.email || '',
            cargo: roleNorm
          }}
          isOperador={isOperador}
          isGestao={isGestao}
          isSomenteLeitura={isSomenteLeitura}
          refreshSignal={refreshSignal}
          filtroInicial={filtroInicial}
          onNovoAgendamento={abrirNovoAgendamento}
          onEditarAgendamento={abrirEdicaoAgendamento}
          onAtualizado={handleAtualizado}
        />
      )}

      {abaAtiva === 'inventario' && (
        <InventarioTab
          itens={itens}
          kits={kits}
          ocupacaoHoje={ocupacaoHoje}
          totalKits={kits.length}
          carregando={carregandoBase}
          isOperador={isOperador}
          isGestao={isGestao}
          isSomenteLeitura={isSomenteLeitura}
          statusInicial={statusInventarioInicial}
          onAbrirKits={() => setAbaAtiva('kits')}
          onEmprestarItem={abrirEmprestarItem}
          onSubstituirItem={(item) => abrirSubstituirItem(item)}
          onAtualizado={handleAtualizado}
        />
      )}

      {abaAtiva === 'kits' && (
        <KitsTab
          kits={kits}
          itens={itens}
          ocupacaoHoje={ocupacaoHoje}
          isOperador={isOperador}
          isGestao={isGestao}
          isSomenteLeitura={isSomenteLeitura}
          onAgendarKit={abrirAgendarKit}
          onSubstituirItem={(item, kitIdFiltro) => abrirSubstituirItem(item, kitIdFiltro)}
          onAtualizado={handleAtualizado}
        />
      )}

      {abaAtiva === 'relatorios' && canVerRelatorios && (
        <RelatoriosManutencaoTab
          itens={itens}
          kits={kits}
          resumo={resumo}
          isOperador={isOperador}
          isGestao={isGestao}
          isSomenteLeitura={isSomenteLeitura}
          refreshSignal={refreshSignal}
          onSubstituirItem={(item) => abrirSubstituirItem(item, undefined, item.avaliacaoTecnica || '')}
          onAtualizado={handleAtualizado}
        />
      )}

      {abaAtiva === 'backups' && isOperador && (
        <BackupsImportTab
          itens={itens}
          isGestao={isGestao}
          isOperador={isOperador}
          isSomenteLeitura={isSomenteLeitura}
          onImportConcluido={handleAtualizado}
        />
      )}

      {/* Modal unificado de Agendamento */}
      <AgendamentoModal
        aberto={modalAberto}
        modoRecorrenteInicial={modalRecorrente}
        editando={editandoEmp}
        equipamentoPreSelecionado={preItem}
        kitPreSelecionado={preKit}
        prefill={prefillDados}
        itens={itens}
        kits={kits}
        turmasSugeridas={turmasSugeridas}
        professoresSugeridos={professoresSugeridos}
        usuarioAtual={{
          nome: usuario?.nome || '',
          email: usuario?.email || '',
          cargo: roleNorm
        }}
        isOperador={isOperador}
        onFechar={() => {
          setModalAberto(false);
          setPrefillDados(null);
        }}
        onSalvo={(msg) => {
          setModalAberto(false);
          setPrefillDados(null);
          handleAtualizado(msg);
        }}
      />

      {/* Modal de Substituição por Avaria / Defeito */}
      <SubstituirEquipamentoModal
        aberto={Boolean(substituirState)}
        itemOrigem={substituirState?.item || null}
        itens={itens}
        kits={kits}
        kitIdFiltro={substituirState?.kitIdFiltro}
        motivoInicial={substituirState?.motivoInicial}
        onFechar={() => setSubstituirState(null)}
        onSubstituido={(msg) => {
          setSubstituirState(null);
          handleAtualizado(msg);
        }}
      />
    </div>
  );
}

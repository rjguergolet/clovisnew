import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, RotateCcw, Users } from 'lucide-react';
import { db, collection, getDocs } from '../lib/database';
import {
  definirUsuarioSimulado,
  isDiretorReal,
  normalizarCargo,
  obterRotuloCargoAmigavel,
  obterUsuarioSimulado
} from '../modules/authHelper';

export interface FuncionarioSimulavel {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  roleNorm: string;
  professorVinculado?: string;
  disciplina?: string;
}

const CARGOS_GENERICOS: Array<{ value: string; label: string }> = [
  { value: 'SENIOR_GOE', label: 'Sênior / GOE' },
  { value: 'VICE_DIRETOR', label: 'Vice-Direção' },
  { value: 'CGPG', label: 'CGPG' },
  { value: 'PAAC', label: 'PAAC' },
  { value: 'PROFESSOR', label: 'Professor (Genérico)' },
  { value: 'PROF_AEE', label: 'Prof. AEE (Genérico)' },
  { value: 'PROF_RECOMPOSICAO', label: 'Prof. Recomposição (Genérico)' },
  { value: 'SECRETARIA', label: 'Secretaria' },
  { value: 'SUPERVISOR_ENSINO', label: 'Supervisor de Ensino (Somente Leitura)' }
];

export default function BarraSimulacaoGlobal() {
  const [ehDiretorReal, setEhDiretorReal] = useState<boolean>(() => isDiretorReal());
  const [simulado, setSimulado] = useState<any>(() => obterUsuarioSimulado());
  const [funcionarios, setFuncionarios] = useState<FuncionarioSimulavel[]>([]);
  const [expandido, setExpandido] = useState(false);

  const sincronizar = useCallback(() => {
    const nextDir = isDiretorReal();
    setEhDiretorReal((prev) => (prev === nextDir ? prev : nextDir));
    const nextSim = obterUsuarioSimulado();
    setSimulado((prev: any) => {
      if (prev === nextSim) return prev;
      if (!prev || !nextSim) return nextSim;
      if (prev.email === nextSim.email && prev.role === nextSim.role && prev.nome === nextSim.nome) return prev;
      return nextSim;
    });
  }, []);

  useEffect(() => {
    sincronizar();
    window.addEventListener('clovis_simulated_user_changed', sincronizar);
    window.addEventListener('clovis_role_changed', sincronizar);
    window.addEventListener('taborrolechange', sincronizar);
    window.addEventListener('storage', sincronizar);
    return () => {
      window.removeEventListener('clovis_simulated_user_changed', sincronizar);
      window.removeEventListener('clovis_role_changed', sincronizar);
      window.removeEventListener('taborrolechange', sincronizar);
      window.removeEventListener('storage', sincronizar);
    };
  }, [sincronizar]);

  useEffect(() => {
    if (!ehDiretorReal) return;
    let ativo = true;

    const carregarEquipe = async () => {
      try {
        let listaBruta: any[] = [];
        if (Array.isArray((window as any).usuariosCache) && (window as any).usuariosCache.length > 0) {
          listaBruta = (window as any).usuariosCache;
        } else {
          const snap = await getDocs(collection(db, 'usuarios'));
          listaBruta = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
        }

        if (!ativo) return;

        const unicos = new Map<string, FuncionarioSimulavel>();
        for (const u of listaBruta) {
          if (!u || u.ativo === false || String(u.status || '').toUpperCase() === 'INATIVO') continue;
          const nome = String(u.nome || u.nomeCompleto || '').trim();
          const email = String(u.email || '').trim().toLowerCase();
          if (!nome && !email) continue;
          const roleNorm = normalizarCargo(u.nivelAcesso || u.nivel || u.cargo || u.role || 'PROFESSOR');
          const key = email || nome.toUpperCase();
          if (!unicos.has(key)) {
            unicos.set(key, {
              id: String(u.id || email || nome),
              nome: nome || email.split('@')[0],
              email,
              cargo: String(u.cargo || u.nivel || roleNorm).trim(),
              roleNorm,
              professorVinculado: String(u.professorVinculado || '').trim(),
              disciplina: String(u.disciplina || '').trim()
            });
          }
        }

        const ordenados = Array.from(unicos.values()).sort((a, b) =>
          a.nome.localeCompare(b.nome, 'pt-BR')
        );
        setFuncionarios(ordenados);
      } catch {
        // Silencioso caso offline
      }
    };

    carregarEquipe();
    return () => {
      ativo = false;
    };
  }, [ehDiretorReal, simulado]);

  const selectValue = useMemo(() => {
    if (!simulado) return '';
    if (simulado.isGenericRole) return `ROLE::${simulado.roleNorm}`;
    return `EMP::${simulado.email || simulado.id || simulado.nome}`;
  }, [simulado]);

  if (!ehDiretorReal || typeof document === 'undefined') return null;

  const handleTrocarSimulacao = (val: string) => {
    if (!val) {
      definirUsuarioSimulado(null);
      setExpandido(false);
      return;
    }
    if (val.startsWith('ROLE::')) {
      const role = val.slice(6);
      definirUsuarioSimulado({ cargo: role, roleNorm: role, isGenericRole: true });
      return;
    }
    if (val.startsWith('EMP::')) {
      const targetKey = val.slice(5);
      const emp = funcionarios.find(
        (f) => f.email === targetKey || f.id === targetKey || f.nome === targetKey
      );
      if (emp) {
        definirUsuarioSimulado(emp);
      }
    }
  };

  if (!simulado) {
    return createPortal(
      <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 right-3 md:right-4 z-[35] md:z-[90] print:hidden">
        {expandido ? (
          <div className="bg-slate-950 text-white rounded-xl border border-slate-700 shadow-2xl p-3 w-[min(320px,calc(100vw-1.5rem))] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                <Users className="w-3.5 h-3.5" />
                <span>Simular Funcionário (Sistema Todo)</span>
              </div>
              <button
                type="button"
                onClick={() => setExpandido(false)}
                className="text-slate-400 hover:text-white text-xs min-h-[36px] px-2 py-1 cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <select
              value=""
              onChange={(e) => handleTrocarSimulacao(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-medium outline-none focus:border-cyan-400 cursor-pointer"
            >
              <option value="">Escolher funcionário ou perfil...</option>
              <optgroup label="Funcionários Cadastrados">
                {funcionarios.map((f, idx) => (
                  <option key={`${f.id}-${idx}`} value={`EMP::${f.email || f.id || f.nome}`}>
                    {f.nome} — {obterRotuloCargoAmigavel(f.roleNorm)}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Perfis Genéricos">
                {CARGOS_GENERICOS.map((c) => (
                  <option key={c.value} value={`ROLE::${c.value}`}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setExpandido(true)}
            title="Simular visão de qualquer funcionário em todo o sistema"
            className="flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-slate-900/95 hover:bg-slate-800 text-slate-200 border border-slate-700 shadow-lg text-xs font-semibold transition cursor-pointer"
          >
            <Eye className="w-4 h-4 md:w-3.5 md:h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Simular Funcionário</span>
          </button>
        )}
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-3 right-3 left-3 sm:left-auto z-[35] md:z-[95] print:hidden">
      <div className="bg-slate-950 text-white rounded-xl border border-amber-400/60 shadow-2xl px-3.5 py-2.5 flex flex-wrap items-center gap-2.5 sm:gap-3 max-w-full sm:max-w-[680px]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
            <Eye className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Simulação Global Ativa
            </div>
            <div className="text-xs font-semibold text-white truncate max-w-[200px] sm:max-w-[240px]">
              {simulado.isGenericRole
                ? `Perfil ${obterRotuloCargoAmigavel(simulado.roleNorm)}`
                : `${simulado.nome} · ${obterRotuloCargoAmigavel(simulado.roleNorm)}`}
            </div>
          </div>
        </div>

        <select
          aria-label="Trocar funcionário simulado"
          value={selectValue}
          onChange={(e) => handleTrocarSimulacao(e.target.value)}
          className="flex-1 min-w-[160px] min-h-[40px] sm:max-w-[230px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 font-medium outline-none focus:border-amber-400 cursor-pointer"
        >
          <option value="">Voltar para Meu Perfil (Direção)</option>
          <optgroup label="Funcionários Cadastrados">
            {funcionarios.map((f, idx) => (
              <option key={`${f.id}-${idx}`} value={`EMP::${f.email || f.id || f.nome}`}>
                {f.nome} ({obterRotuloCargoAmigavel(f.roleNorm)})
              </option>
            ))}
          </optgroup>
          <optgroup label="Perfis Genéricos">
            {CARGOS_GENERICOS.map((c) => (
              <option key={c.value} value={`ROLE::${c.value}`}>
                {c.label}
              </option>
            ))}
          </optgroup>
        </select>

        <button
          type="button"
          onClick={() => definirUsuarioSimulado(null)}
          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Voltar Direção</span>
        </button>
      </div>
    </div>,
    document.body
  );
}

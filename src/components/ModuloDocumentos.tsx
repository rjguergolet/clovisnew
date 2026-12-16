import React, { useEffect, useState } from 'react';
import { BookOpen, FileText, GraduationCap } from 'lucide-react';
import GuiaAprendizagemEditor from './GuiaAprendizagemEditor';
import PeiDocumentosPanel from './PeiDocumentosPanel';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';

type SubAbaDocumentos = 'guia' | 'pei';

export default function ModuloDocumentos() {
  const lerSubAbaInicial = (): SubAbaDocumentos => {
    if (typeof window !== 'undefined' && (window as any).__documentosInitialSubtab === 'pei') {
      return 'pei';
    }
    return 'guia';
  };

  const lerRaInicial = (): string => {
    if (typeof window !== 'undefined' && (window as any).__documentosInitialPeiRa) {
      return String((window as any).__documentosInitialPeiRa);
    }
    return '';
  };

  const [subAba, setSubAba] = useState<SubAbaDocumentos>(lerSubAbaInicial);
  const [initialPeiRa, setInitialPeiRa] = useState<string>(lerRaInicial);
  const [anoLetivo, setAnoLetivo] = useState<number>(() => obterAnoLetivoVigente());

  useEffect(() => {
    // Limpa flags iniciais após consumo para navegações futuras abrirem no padrão
    if (typeof window !== 'undefined') {
      if ((window as any).__documentosInitialSubtab) {
        delete (window as any).__documentosInitialSubtab;
      }
      if ((window as any).__documentosInitialPeiRa) {
        delete (window as any).__documentosInitialPeiRa;
      }
    }

    const handleSubtabEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      if (detail.subtab === 'pei' || detail.subtab === 'guia') {
        setSubAba(detail.subtab);
      }
      if (detail.ra) {
        setInitialPeiRa(String(detail.ra));
      }
    };

    const handleAnoChanged = () => {
      setAnoLetivo(obterAnoLetivoVigente());
    };

    window.addEventListener('clovis-documentos-subtab', handleSubtabEvent as EventListener);
    window.addEventListener('clovis_ano_letivo_changed', handleAnoChanged);
    return () => {
      window.removeEventListener('clovis-documentos-subtab', handleSubtabEvent as EventListener);
      window.removeEventListener('clovis_ano_letivo_changed', handleAnoChanged);
    };
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-5 space-y-5">
      {/* Cabeçalho institucional limpo + seletor segmentado */}
      <header className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Documentos Pedagógicos
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              EE Prof. Clóvis de Lucca · Guia de Aprendizagem integrado ao Horário e Calendário {anoLetivo} e PEI dos professores regentes
            </p>
          </div>
        </div>

        <nav
          aria-label="Documentos disponíveis"
          className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start md:self-auto"
        >
          <button
            type="button"
            onClick={() => setSubAba('guia')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              subAba === 'guia'
                ? 'bg-white text-blue-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Guia de Aprendizagem
          </button>
          <button
            type="button"
            onClick={() => setSubAba('pei')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              subAba === 'pei'
                ? 'bg-white text-blue-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            PEI · Plano Educacional Individualizado
          </button>
        </nav>
      </header>

      {/* Conteúdo ativo */}
      {subAba === 'guia' ? (
        <GuiaAprendizagemEditor />
      ) : (
        <PeiDocumentosPanel initialStudentRa={initialPeiRa} />
      )}
    </div>
  );
}

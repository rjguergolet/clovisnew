import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import './index.css';
import './modules/smartCache';
import './modules/fechamentoNotasManager';
import './modules/digitarBoletimModal';
import './modules/ajusteFrequenciaSedModal';
import './modules/backupManager';
import BarraSimulacaoGlobal from './components/BarraSimulacaoGlobal';
import { initSidebarFlyout } from './modules/sidebarFlyout.js';
import { garantirBibliotecaDisponivel } from './utils';

const ModalImportarBoletimPDF = lazy(() => import('./components/ModalImportarBoletimPDF'));
const ManutencaoBancoModal = lazy(() => import('./components/ManutencaoBancoModal'));

if (typeof window !== 'undefined') {
  (window as any).garantirBibliotecaDisponivel = garantirBibliotecaDisponivel;
  initSidebarFlyout();

  (window as any).toggleMobileMenuSheet = (window as any).toggleMobileMenuSheet || function (forceState?: boolean) {
    const sheet = document.getElementById('mobileMenuSheet');
    const backdrop = document.getElementById('mobileMenuSheetBackdrop');
    if (!sheet) return;
    const isClosed = sheet.classList.contains('translate-y-full') || sheet.classList.contains('hidden');
    const newState = forceState !== undefined ? Boolean(forceState) : isClosed;
    if (newState) {
      if (backdrop) backdrop.classList.remove('hidden');
      sheet.classList.remove('hidden');
      requestAnimationFrame(() => sheet.classList.remove('translate-y-full'));
      document.body.classList.add('overflow-hidden');
    } else {
      sheet.classList.add('translate-y-full');
      if (backdrop) backdrop.classList.add('hidden');
      setTimeout(() => {
        if (sheet.classList.contains('translate-y-full')) sheet.classList.add('hidden');
      }, 300);
      document.body.classList.remove('overflow-hidden');
    }
  };
}

function LegacyModalsHost() {
  const [isDbHealthModalOpen, setIsDbHealthModalOpen] = useState(false);
  const [alunoBoletimGlobal, setAlunoBoletimGlobal] = useState<any | null>(null);
  const [modalBoletimGlobalAberto, setModalBoletimGlobalAberto] = useState(false);

  useEffect(() => {
    (window as any).abrirModalManutencaoBanco = () => setIsDbHealthModalOpen(true);
    (window as any).abrirModalImportarBoletimPDFGlobal = (ra: string) => {
      const raLimpo = String(ra || '').replace(/\D/g, '');
      const alunos = (window as any).allStudentsData;
      let al = Array.isArray(alunos) ? alunos.find((a: any) => String(a.ra).replace(/\D/g, '') === raLimpo) : null;
      if (!al && (window as any).currentAlunoModalData) {
        const modalRa = String((window as any).currentAlunoModalData.ra || '').replace(/\D/g, '');
        if (modalRa === raLimpo) al = (window as any).currentAlunoModalData;
      }
      if (al) {
        setAlunoBoletimGlobal(al);
        setModalBoletimGlobalAberto(true);
      } else if (typeof (window as any).showToast === 'function') {
        (window as any).showToast('Estudante não localizado na base ativa.', 'warning');
      }
    };
    if (!(window as any).abrirModalImportarBoletimPDF) {
      (window as any).abrirModalImportarBoletimPDF = (window as any).abrirModalImportarBoletimPDFGlobal;
    }
  }, []);

  return (
    <>
      <BarraSimulacaoGlobal />
      {modalBoletimGlobalAberto && (
        <Suspense fallback={null}>
          <ModalImportarBoletimPDF
            aluno={alunoBoletimGlobal}
            aberto={modalBoletimGlobalAberto}
            aoFechar={() => {
              setModalBoletimGlobalAberto(false);
              setAlunoBoletimGlobal(null);
            }}
          />
        </Suspense>
      )}
      {isDbHealthModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <Suspense fallback={null}>
            <ManutencaoBancoModal
              isOpen={isDbHealthModalOpen}
              onClose={() => setIsDbHealthModalOpen(false)}
            />
          </Suspense>,
          document.body
        )}
    </>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<LegacyModalsHost />);
}

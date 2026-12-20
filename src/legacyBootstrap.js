// Carregador assíncrono dos modais legados extraídos do index.html (~255 KB) antes da inicialização do clovisLegacyApp
let modalsLoadedPromise = null;

export async function ensureLegacyModalsInjected() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('modal-ficha-aluno')) return;
  if (!modalsLoadedPromise) {
    modalsLoadedPromise = fetch('/legacy-modals.html', { cache: 'default' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar modais legados`);
        return res.text();
      })
      .then((html) => {
        if (document.getElementById('modal-ficha-aluno')) return;
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        document.body.appendChild(tpl.content);
      })
      .catch((err) => {
        console.error('[LegacyBootstrap] Falha ao injetar modais legados:', err);
        modalsLoadedPromise = null;
      });
  }
  await modalsLoadedPromise;
}

async function bootLegacyApp() {
  try {
    await ensureLegacyModalsInjected();
  } catch (_) {}
  await import('./clovisLegacyApp.js');
  // Como o módulo foi importado após o fetch assíncrono, garante execução dos binders de dropzone caso DOMContentLoaded já tenha ocorrido
  if (typeof document !== 'undefined' && document.readyState !== 'loading') {
    try {
      if (typeof window.inicializarDropzoneFreqSed === 'function') window.inicializarDropzoneFreqSed();
      if (typeof window.inicializarDropzoneFreqXlsx === 'function') window.inicializarDropzoneFreqXlsx();
    } catch (_) {}
  }
}

bootLegacyApp();

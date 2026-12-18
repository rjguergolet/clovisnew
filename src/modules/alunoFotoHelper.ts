import { db, doc, updateDoc, setDoc } from '../lib/database';
import { obterUsuarioAtivoCompleto } from './authHelper';

export interface FotoCompactadaResult {
  dataUrl: string;
  bytes: number;
  kbText: string;
  width: number;
  height: number;
  mime: string;
}

const VALID_DATA_URL_REGEX = /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/;
const TARGET_MAX_BYTES = 15 * 1024; // 15 KB teto para manter faces nítidas e banco ultraleve (~8–14 KB típico)

export function validarFotoDossieDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120_000) return '';
  return VALID_DATA_URL_REGEX.test(trimmed) ? trimmed : '';
}

export function estimarBytesDataUrl(dataUrl: string): number {
  const clean = validarFotoDossieDataUrl(dataUrl);
  if (!clean) return 0;
  const idx = clean.indexOf(',');
  if (idx < 0) return 0;
  const b64 = clean.slice(idx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function formatarTamanhoFotoKb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
}

function testarSuporteWebP(): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    return c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

function renderCenterCropToCanvas(
  source: HTMLImageElement | HTMLVideoElement | ImageBitmap,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexto 2D indisponível no navegador.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const targetRatio = targetW / targetH;
  const srcRatio = srcW / srcH;

  let cropW = srcW;
  let cropH = srcH;
  let cropX = 0;
  let cropY = 0;

  if (srcRatio > targetRatio) {
    // Fonte mais larga (ex: webcam 16:9 ou 4:3) -> recorta laterais mantendo o centro
    cropW = Math.round(srcH * targetRatio);
    cropX = Math.max(0, Math.round((srcW - cropW) / 2));
  } else if (srcRatio < targetRatio) {
    // Fonte mais alta (ex: celular 9:16) -> favorece o terço superior (rosto)
    cropH = Math.round(srcW / targetRatio);
    cropY = Math.max(0, Math.round((srcH - cropH) * 0.35));
  }

  ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
  return canvas;
}

function comprimirCanvasProgressivo(
  source: HTMLImageElement | HTMLVideoElement | ImageBitmap,
  srcW: number,
  srcH: number
): FotoCompactadaResult {
  const useWebP = testarSuporteWebP();
  const mime = useWebP ? 'image/webp' : 'image/jpeg';

  const tentativas: Array<{ w: number; h: number; q: number }> = [
    { w: 192, h: 240, q: 0.62 },
    { w: 192, h: 240, q: 0.50 },
    { w: 192, h: 240, q: 0.40 },
    { w: 168, h: 210, q: 0.46 },
    { w: 168, h: 210, q: 0.36 },
    { w: 144, h: 180, q: 0.38 },
    { w: 144, h: 180, q: 0.30 }
  ];

  let ultimo: FotoCompactadaResult | null = null;

  for (const t of tentativas) {
    const canvas = renderCenterCropToCanvas(source, srcW, srcH, t.w, t.h);
    const dataUrl = canvas.toDataURL(mime, t.q);
    const bytes = estimarBytesDataUrl(dataUrl);
    ultimo = {
      dataUrl,
      bytes,
      kbText: formatarTamanhoFotoKb(bytes),
      width: t.w,
      height: t.h,
      mime
    };
    if (bytes > 0 && bytes <= TARGET_MAX_BYTES) {
      return ultimo;
    }
  }

  if (!ultimo || !ultimo.dataUrl) {
    throw new Error('Não foi possível compactar a imagem.');
  }
  return ultimo;
}

export async function compactarArquivoFotoDossie(file: File | Blob): Promise<FotoCompactadaResult> {
  if (!file) throw new Error('Nenhum arquivo de imagem informado.');
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WEBP).');
  }

  // createImageBitmap preserva automaticamente a orientação EXIF de fotos tiradas no celular
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return comprimirCanvasProgressivo(bitmap, bitmap.width, bitmap.height);
      } finally {
        if (typeof bitmap.close === 'function') bitmap.close();
      }
    } catch {
      // Continua para fallback via HTMLImageElement
    }
  }

  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao decodificar a imagem selecionada.'));
      el.src = objUrl;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('Dimensões inválidas da imagem.');
    return comprimirCanvasProgressivo(img, w, h);
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export function compactarVideoParaFotoDossie(video: HTMLVideoElement): FotoCompactadaResult {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  if (!vw || !vh) {
    throw new Error('A câmera ainda não está pronta. Aguarde um instante.');
  }
  return comprimirCanvasProgressivo(video, vw, vh);
}

export async function converterFotoParaJpegPdf(rawDataUrl: string): Promise<string | null> {
  const valid = validarFotoDossieDataUrl(rawDataUrl);
  if (!valid || typeof document === 'undefined') return null;
  if (valid.startsWith('data:image/jpeg')) return valid;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao converter imagem para PDF'));
      el.src = valid;
    });
    const w = img.naturalWidth || 192;
    const h = img.naturalHeight || 240;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

export async function salvarFotoAlunoNoBanco(
  ra: string,
  fotoDataUrl: string | null
): Promise<{ foto: string | null; bytes: number }> {
  const raClean = String(ra || '').trim();
  if (!raClean) throw new Error('RA do estudante não identificado.');

  const fotoValidada = fotoDataUrl ? validarFotoDossieDataUrl(fotoDataUrl) : null;
  if (fotoDataUrl && !fotoValidada) {
    throw new Error('Formato de imagem inválido para salvamento.');
  }

  const usuarioAtivo = obterUsuarioAtivoCompleto();
  const agoraIso = new Date().toISOString();

  // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
  const payload = {
    foto: fotoValidada,
    fotoAtualizadaEm: agoraIso,
    fotoAtualizadaPor: usuarioAtivo?.nome || usuarioAtivo?.email || 'Equipe Escolar'
  };

  const alunoRef = doc(db, 'alunos', raClean);
  try {
    await updateDoc(alunoRef, payload);
  } catch {
    await setDoc(alunoRef, { ra: raClean, ...payload }, { merge: true });
  }

  // Atualizar caches em memória RAM sem estourar quota
  if (typeof window !== 'undefined') {
    const w = window as any;
    if (w.currentAlunoModalData && String(w.currentAlunoModalData.ra || '').trim() === raClean) {
      w.currentAlunoModalData = { ...w.currentAlunoModalData, ...payload };
    }
    if (Array.isArray(w.allStudentsData)) {
      const idx = w.allStudentsData.findIndex(
        (s: any) => String(s?.ra || s?.id || '').trim() === raClean
      );
      if (idx >= 0) {
        w.allStudentsData[idx] = { ...w.allStudentsData[idx], ...payload };
      }
    }
    if (typeof w.registrarLogAuditoria === 'function') {
      w.registrarLogAuditoria({
        modulo: 'Dossiê do Aluno',
        acao: fotoValidada ? 'ATUALIZAR_FOTO' : 'REMOVER_FOTO',
        descricao: fotoValidada
          ? `Foto 3x4 compactada (${formatarTamanhoFotoKb(estimarBytesDataUrl(fotoValidada))}) vinculada ao estudante RA ${raClean}`
          : `Foto removida do dossiê do estudante RA ${raClean}`,
        detalhes: { ra: raClean, tamanhoBytes: fotoValidada ? estimarBytesDataUrl(fotoValidada) : 0 }
      });
    }
  }

  return {
    foto: fotoValidada,
    bytes: fotoValidada ? estimarBytesDataUrl(fotoValidada) : 0
  };
}

export async function salvarFotoFuncionarioNoBanco(
  usuarioId: string,
  fotoDataUrl: string | null,
  contextInfo?: { nome?: string; email?: string }
): Promise<{ foto: string | null; bytes: number }> {
  const idClean = String(usuarioId || '').trim();
  if (!idClean) throw new Error('Identificador do funcionário não encontrado.');

  const fotoValidada = fotoDataUrl ? validarFotoDossieDataUrl(fotoDataUrl) : null;
  if (fotoDataUrl && !fotoValidada) {
    throw new Error('Formato de imagem inválido para salvamento.');
  }

  const usuarioAtivo = obterUsuarioAtivoCompleto();
  const agoraIso = new Date().toISOString();

  // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
  const payload = {
    foto: fotoValidada,
    fotoAtualizadaEm: agoraIso,
    fotoAtualizadaPor: usuarioAtivo?.nome || usuarioAtivo?.email || 'Gestão Escolar'
  };

  if (!idClean.startsWith('usr-')) {
    await updateDoc(doc(db, 'usuarios', idClean), payload);
  }

  if (typeof window !== 'undefined') {
    const w = window as any;
    if (Array.isArray(w.usuariosCache)) {
      w.usuariosCache = w.usuariosCache.map((u: any) =>
        String(u?.id || '').trim() === idClean ||
        (contextInfo?.email && String(u?.email || '').trim().toLowerCase() === contextInfo.email.toLowerCase())
          ? { ...u, ...payload }
          : u
      );
    }
    try {
      const raw = localStorage.getItem('usuarios_cadastrados_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const updated = parsed.map((u: any) =>
            String(u?.id || '').trim() === idClean ||
            (contextInfo?.email && String(u?.email || '').trim().toLowerCase() === contextInfo.email.toLowerCase())
              ? { ...u, ...payload }
              : u
          );
          localStorage.setItem('usuarios_cadastrados_cache', JSON.stringify(updated));
        }
      }
    } catch {}
  }

  return {
    foto: fotoValidada,
    bytes: fotoValidada ? estimarBytesDataUrl(fotoValidada) : 0
  };
}

export async function salvarMentorFuncionarioNoBanco(
  usuarioId: string,
  mentor: { id: string; nome: string; email?: string; cargo?: string } | null,
  contextInfo?: { email?: string }
): Promise<{
  mentorId: string;
  mentorNome: string;
  mentorEmail: string;
  mentorCargo: string;
  mentorAtualizadoEm: string;
  mentorAtualizadoPor: string;
}> {
  const idClean = String(usuarioId || '').trim();
  if (!idClean) throw new Error('Identificador do funcionário não encontrado.');

  const usuarioAtivo = obterUsuarioAtivoCompleto();
  const agoraIso = new Date().toISOString();

  // REGRA CRÍTICA: Nunca incluir id ou _id no payload enviado ao banco
  const payload = {
    mentorId: mentor ? String(mentor.id || '').trim() : '',
    mentorNome: mentor ? String(mentor.nome || '').trim() : '',
    mentorEmail: mentor ? String(mentor.email || '').trim().toLowerCase() : '',
    mentorCargo: mentor ? String(mentor.cargo || '').trim() : '',
    mentorAtualizadoEm: agoraIso,
    mentorAtualizadoPor: usuarioAtivo?.nome || usuarioAtivo?.email || 'Gestão Escolar'
  };

  if (!idClean.startsWith('usr-')) {
    await updateDoc(doc(db, 'usuarios', idClean), payload);
  }

  if (typeof window !== 'undefined') {
    const w = window as any;
    if (Array.isArray(w.usuariosCache)) {
      w.usuariosCache = w.usuariosCache.map((u: any) =>
        String(u?.id || '').trim() === idClean ||
        (contextInfo?.email && String(u?.email || '').trim().toLowerCase() === contextInfo.email.toLowerCase())
          ? { ...u, ...payload }
          : u
      );
    }
    try {
      const raw = localStorage.getItem('usuarios_cadastrados_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const updated = parsed.map((u: any) =>
            String(u?.id || '').trim() === idClean ||
            (contextInfo?.email && String(u?.email || '').trim().toLowerCase() === contextInfo.email.toLowerCase())
              ? { ...u, ...payload }
              : u
          );
          localStorage.setItem('usuarios_cadastrados_cache', JSON.stringify(updated));
        }
      }
    } catch {}
  }

  return payload;
}

export function abrirModalCameraFotoDossie(options: {
  nomeAluno?: string;
  nomePessoa?: string;
  tituloModal?: string;
  onCaptured: (result: FotoCompactadaResult) => Promise<void> | void;
  onFallbackFileRequest?: () => void;
}): void {
  if (typeof document === 'undefined') return;

  const existing = document.getElementById('modal-camera-foto-dossie');
  if (existing) existing.remove();

  let stream: MediaStream | null = null;
  let facingMode: 'user' | 'environment' = 'user';
  let closed = false;

  const stopStream = () => {
    if (stream) {
      stream.getTracks().forEach((tr) => {
        try {
          tr.stop();
        } catch {}
      });
      stream = null;
    }
  };

  const overlay = document.createElement('div');
  overlay.id = 'modal-camera-foto-dossie';
  overlay.className =
    'fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4';

  const nomeSeguro = String(options.nomePessoa || options.nomeAluno || 'Estudante')
    .replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c] || c));
  const tituloSeguro = String(options.tituloModal || 'Capturar Foto 3×4')
    .replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c] || c));

  overlay.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
      <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <div class="min-w-0 pr-2">
          <h4 class="text-sm font-bold text-slate-900 truncate">${tituloSeguro}</h4>
          <p class="text-[11px] text-slate-500 truncate">${nomeSeguro}</p>
        </div>
        <button type="button" id="btn-cam-fechar" class="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer" aria-label="Fechar câmera">
          <i class="fa-solid fa-xmark text-sm"></i>
        </button>
      </div>

      <div class="p-4 space-y-3">
        <div class="relative mx-auto w-full max-w-[300px] aspect-[3/4] bg-slate-900 rounded-xl overflow-hidden border border-slate-200 flex items-center justify-center">
          <video id="cam-dossie-video" autoplay playsinline muted class="w-full h-full object-cover"></video>
          <div class="pointer-events-none absolute inset-4 border-2 border-dashed border-white/60 rounded-xl flex items-end justify-center pb-2">
            <span class="px-2 py-0.5 rounded bg-slate-950/60 text-white text-[10px] font-medium">Centralize o rosto aqui</span>
          </div>
          <div id="cam-dossie-loading" class="absolute inset-0 bg-slate-900/90 text-slate-200 flex flex-col items-center justify-center gap-2 text-xs p-4 text-center">
            <i class="fa-solid fa-camera text-xl text-cyan-400"></i>
            <span>Iniciando câmera...</span>
          </div>
        </div>

        <p id="cam-dossie-erro" class="hidden text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5 text-center"></p>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button type="button" id="btn-cam-trocar" class="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer flex items-center gap-1.5">
            <i class="fa-solid fa-camera-rotate text-slate-500"></i>
            <span>Trocar Câmera</span>
          </button>
          <div class="flex items-center gap-2 ml-auto">
            <button type="button" id="btn-cam-arquivo-fallback" class="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              Subir Arquivo
            </button>
            <button type="button" id="btn-cam-capturar" disabled class="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5">
              <i class="fa-solid fa-camera"></i>
              <span>Capturar Foto</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const videoEl = overlay.querySelector('#cam-dossie-video') as HTMLVideoElement;
  const loadingEl = overlay.querySelector('#cam-dossie-loading') as HTMLElement;
  const erroEl = overlay.querySelector('#cam-dossie-erro') as HTMLElement;
  const btnCapturar = overlay.querySelector('#btn-cam-capturar') as HTMLButtonElement;
  const btnTrocar = overlay.querySelector('#btn-cam-trocar') as HTMLButtonElement;
  const btnFechar = overlay.querySelector('#btn-cam-fechar') as HTMLButtonElement;
  const btnFallback = overlay.querySelector('#btn-cam-arquivo-fallback') as HTMLButtonElement;

  const fechar = () => {
    closed = true;
    stopStream();
    overlay.remove();
  };

  const iniciarStream = async () => {
    stopStream();
    erroEl.classList.add('hidden');
    loadingEl.classList.remove('hidden');
    btnCapturar.disabled = true;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      loadingEl.classList.add('hidden');
      erroEl.textContent = 'Câmera direta indisponível neste navegador/ambiente. Use "Subir Arquivo" para escolher ou tirar foto pela galeria.';
      erroEl.classList.remove('hidden');
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      });

      if (closed) {
        stopStream();
        return;
      }

      videoEl.srcObject = stream;
      videoEl.onloadedmetadata = () => {
        if (closed) return;
        videoEl.play().catch(() => {});
        loadingEl.classList.add('hidden');
        btnCapturar.disabled = false;
      };
    } catch (err: any) {
      loadingEl.classList.add('hidden');
      erroEl.textContent =
        err?.name === 'NotAllowedError'
          ? 'Permissão da câmera negada. Libere o acesso no navegador ou clique em "Subir Arquivo".'
          : 'Não foi possível acessar a webcam/câmera. Clique em "Subir Arquivo" para enviar uma foto.';
      erroEl.classList.remove('hidden');
    }
  };

  btnFechar.onclick = fechar;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  btnTrocar.onclick = () => {
    facingMode = facingMode === 'user' ? 'environment' : 'user';
    iniciarStream();
  };

  btnFallback.onclick = () => {
    fechar();
    if (options.onFallbackFileRequest) options.onFallbackFileRequest();
  };

  btnCapturar.onclick = async () => {
    if (btnCapturar.disabled) return;
    btnCapturar.disabled = true;
    btnCapturar.innerHTML = `<i class="fa-solid fa-spinner animate-spin"></i><span>Compactando...</span>`;
    try {
      const resultado = compactarVideoParaFotoDossie(videoEl);
      await options.onCaptured(resultado);
      fechar();
    } catch (err: any) {
      btnCapturar.disabled = false;
      btnCapturar.innerHTML = `<i class="fa-solid fa-camera"></i><span>Capturar Foto</span>`;
      erroEl.textContent = err?.message || 'Erro ao capturar foto.';
      erroEl.classList.remove('hidden');
    }
  };

  iniciarStream();
}

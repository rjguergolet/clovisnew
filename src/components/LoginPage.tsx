import React, { useEffect, useState } from 'react';
import { getAuth, signInWithEmailAndPassword } from '../lib/mongoAuthBridge';
import { normalizarCargo } from '../modules/authHelper';
import { obterAnoLetivoVigente } from '../modules/anoLetivoHelper';
import { showToast } from '../modules/modernRuntimeBridge';

interface LoginPageProps {
  onLoginSuccess: () => void;
}

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('clovis_lembrar_email') || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(() => {
    try {
      return Boolean(localStorage.getItem('clovis_lembrar_email'));
    } catch {
      return true;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [customLogo, setCustomLogo] = useState<string>(() => {
    try {
      return localStorage.getItem('clovis_custom_logo') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    let active = true;
    fetch('/api/db/configuracoes/identidade_visual')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const logo = data.logoUrl || data.logo || '';
        if (logo && typeof logo === 'string') {
          setCustomLogo(logo);
          try {
            localStorage.setItem('clovis_custom_logo', logo);
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailClean = email.trim().toLowerCase();
    const passClean = password.trim();
    if (!emailClean || !passClean) {
      setErrorMsg('Por favor, preencha o e-mail e a senha.');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    try {
      const auth = getAuth();
      const cred = await signInWithEmailAndPassword(auth, emailClean, passClean);
      if (!cred?.user) {
        throw new Error('Credenciais inválidas.');
      }

      if (rememberEmail) {
        localStorage.setItem('clovis_lembrar_email', emailClean);
      } else {
        localStorage.removeItem('clovis_lembrar_email');
      }

      // Reset simuladores de cargo ao efetuar novo login
      localStorage.removeItem('clovis_usuario_simulado');
      localStorage.removeItem('clovis_simulated_role');
      localStorage.removeItem('roleSimulado');

      const roleNorm = normalizarCargo(cred.user.cargo || cred.user.nivelAcesso || cred.user.nivel || 'PROFESSOR');
      (window as any).realUserRole = roleNorm;
      (window as any).currentUserRole = roleNorm;

      showToast(`Bem-vindo(a), ${cred.user.displayName || emailClean}!`, 'success', 2800);
      onLoginSuccess();
    } catch (err: any) {
      const msg = err?.message || 'Credenciais inválidas. Verifique seu e-mail e senha.';
      setErrorMsg(msg);
      showToast(msg, 'error', 4000);
    } finally {
      setLoading(false);
    }
  };

  const anoLetivo = obterAnoLetivoVigente();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-4 sm:p-6 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-blue-900/20 via-transparent to-transparent pointer-events-none" />

      <div className="w-full max-w-md bg-white p-7 sm:p-9 rounded-2xl shadow-2xl border border-slate-200/80 relative z-10 space-y-6">
        <div className="text-center space-y-2.5">
          {customLogo ? (
            <img
              src={customLogo}
              alt="Logo EE Prof. Clóvis de Lucca"
              className="w-16 h-16 mx-auto rounded-2xl object-contain bg-slate-50 p-1.5 border border-slate-200 shadow-sm"
            />
          ) : (
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-blue-950 to-blue-800 text-cyan-300 flex items-center justify-center text-2xl shadow-lg">
              <i className="fa-solid fa-graduation-cap" />
            </div>
          )}
          <div>
            <span className="inline-block text-[10px] font-black uppercase tracking-widest text-cyan-700 bg-cyan-50 px-2.5 py-0.5 rounded-full border border-cyan-200 mb-1">
              Ano Letivo {anoLetivo} · PEI
            </span>
            <h1 className="text-xl font-black text-slate-900 tracking-tight">EE Prof. Clóvis de Lucca</h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">Sistema Integrado de Gestão Escolar</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="modern-login-email" className="block text-xs font-bold text-slate-700">
              E-mail institucional
            </label>
            <div className="relative">
              <i className="fa-regular fa-envelope absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
              <input
                id="modern-login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@prof.educacao.sp.gov.br"
                className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="modern-login-password" className="block text-xs font-bold text-slate-700">
                Senha de acesso
              </label>
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="text-[11px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer flex items-center gap-1"
              >
                <i className={showPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye'} />
                <span>{showPassword ? 'Ocultar' : 'Exibir'}</span>
              </button>
            </div>
            <div className="relative">
              <i className="fa-solid fa-lock absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
              <input
                id="modern-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberEmail}
              onChange={(e) => setRememberEmail(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>Lembrar meu e-mail neste dispositivo</span>
          </label>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
              <i className="fa-solid fa-circle-exclamation mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-extrabold shadow-md transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <i className="fa-solid fa-spinner animate-spin" />
                <span>Autenticando...</span>
              </>
            ) : (
              <>
                <i className="fa-solid fa-right-to-bracket" />
                <span>Entrar no Sistema</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 text-center text-[11px] text-slate-400 font-medium">
          Acesso restrito a docentes, equipe gestora e secretaria escolar.
        </div>
      </div>
    </div>
  );
}

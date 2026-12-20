import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, collection, getDocs, addDoc, updateDoc, deleteDoc, setDoc, doc } from '../lib/database';
import { getAuthHeaders } from '../lib/auth';
import { normalizarCargo, obterUsuarioAtivoCompleto, isDiretorReal } from '../modules/authHelper';
import {
  obterAnoLetivoVigente,
  definirAnoLetivoVigenteLocal,
  limparCachesLocaisVirada
} from '../modules/anoLetivoHelper';
import { showToast, obterRoleAtual } from '../modules/modernRuntimeBridge';

interface UsuarioDoc {
  id: string;
  nome?: string;
  email?: string;
  cargo?: string;
  nivel?: string;
  nivelAcesso?: string;
  senha?: string;
  professorVinculado?: string;
}

const CARGOS_SISTEMA = [
  { value: 'DIRETOR', label: 'Diretor' },
  { value: 'VICE_DIRETOR', label: 'Vice-Diretor' },
  { value: 'SENIOR_GOE', label: 'Sênior / GOE' },
  { value: 'CGPG', label: 'CGPG / Coordenação' },
  { value: 'PAAC', label: 'Professor PAAC' },
  { value: 'SECRETARIA', label: 'Secretaria Escolar' },
  { value: 'PROFESSOR', label: 'Professor' },
  { value: 'PROF_AEE', label: 'Professor AEE' },
  { value: 'PROF_RECOMPOSICAO', label: 'Professor Recomposição' },
  { value: 'SUPERVISOR_ENSINO', label: 'Supervisor de Ensino (Somente Leitura)' }
];

export default function AdminPage() {
  const [roleNorm, setRoleNorm] = useState(() => normalizarCargo(obterRoleAtual()));
  const ehDiretor = roleNorm === 'DIRETOR';
  const usuarioAtivo = useMemo(() => obterUsuarioAtivoCompleto(), [roleNorm]);
  const anoVigente = obterAnoLetivoVigente();

  useEffect(() => {
    const syncRole = () => setRoleNorm(normalizarCargo(obterRoleAtual()));
    window.addEventListener('taborrolechange', syncRole);
    window.addEventListener('clovis_role_changed', syncRole);
    window.addEventListener('clovis_simulated_user_changed', syncRole);
    window.addEventListener('storage', syncRole);
    return () => {
      window.removeEventListener('taborrolechange', syncRole);
      window.removeEventListener('clovis_role_changed', syncRole);
      window.removeEventListener('clovis_simulated_user_changed', syncRole);
      window.removeEventListener('storage', syncRole);
    };
  }, []);

  const [aba, setAba] = useState<'usuarios' | 'virada' | 'backup' | 'identidade'>('usuarios');
  const [usuarios, setUsuarios] = useState<UsuarioDoc[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [buscaUser, setBuscaUser] = useState('');

  // Form alteração da própria senha (todos os perfis fora do DIRETOR)
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarNovaSenha, setConfirmarNovaSenha] = useState('');
  const [mostrarSenhas, setMostrarSenhas] = useState(false);
  const [salvandoMinhaSenha, setSalvandoMinhaSenha] = useState(false);

  // Form usuário (exclusivo DIRETOR)
  const [editUserId, setEditUserId] = useState<string | null>(null);
  const [uNome, setUNome] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uSenha, setUSenha] = useState('');
  const [uCargo, setUCargo] = useState('PROFESSOR');
  const [salvandoUser, setSalvandoUser] = useState(false);

  // Virada de Ano
  const [viradaPreview, setViradaPreview] = useState<any | null>(null);
  const [carregandoPreview, setCarregandoPreview] = useState(false);
  const [backupFeitoNaSessao, setBackupFeitoNaSessao] = useState(false);
  const [fraseConfirmacao, setFraseConfirmacao] = useState('');
  const [executandoVirada, setExecutandoVirada] = useState(false);

  // Backup
  const [baixandoBackup, setBaixandoBackup] = useState(false);

  // Identidade visual
  const [logoPreview, setLogoPreview] = useState<string>(() => {
    try {
      return localStorage.getItem('clovis_custom_logo') || '';
    } catch {
      return '';
    }
  });
  const [salvandoLogo, setSalvandoLogo] = useState(false);

  const carregarUsuarios = useCallback(async () => {
    if (!ehDiretor) return;
    setLoadingUsers(true);
    try {
      const snap = await getDocs(collection(db, 'usuarios'));
      const lista: UsuarioDoc[] = [];
      snap.forEach((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d;
        lista.push({ ...data, id: d.id || data.id });
      });
      lista.sort((a, b) => String(a.nome || a.email || '').localeCompare(String(b.nome || b.email || '')));
      setUsuarios(lista);
      if (typeof window !== 'undefined') (window as any).usuariosCache = lista;
    } catch (err: any) {
      showToast(err?.message || 'Erro ao carregar usuários.', 'error');
    } finally {
      setLoadingUsers(false);
    }
  }, [ehDiretor]);

  useEffect(() => {
    if (ehDiretor) {
      carregarUsuarios();
    } else {
      setUsuarios([]);
    }
  }, [ehDiretor, carregarUsuarios]);

  const usuariosVisiveis = useMemo(() => {
    if (!ehDiretor) return [];
    const q = buscaUser.trim().toLowerCase();
    if (!q) return usuarios;
    return usuarios.filter((u) =>
      `${u.nome || ''} ${u.email || ''} ${u.cargo || u.nivelAcesso || ''}`.toLowerCase().includes(q)
    );
  }, [usuarios, ehDiretor, buscaUser]);

  const alterarMinhaSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senhaAtual.trim()) {
      showToast('Informe sua senha atual.', 'warning');
      return;
    }
    if (novaSenha.trim().length < 4) {
      showToast('A nova senha deve ter pelo menos 4 caracteres.', 'warning');
      return;
    }
    if (novaSenha.trim() !== confirmarNovaSenha.trim()) {
      showToast('A confirmação da nova senha não confere.', 'warning');
      return;
    }
    setSalvandoMinhaSenha(true);
    try {
      const res = await fetch('/api/auth/alterar-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          senhaAtual: senhaAtual.trim(),
          novaSenha: novaSenha.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Não foi possível alterar sua senha.');
      }
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarNovaSenha('');
      showToast(data?.message || 'Senha alterada com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao alterar senha.', 'error');
    } finally {
      setSalvandoMinhaSenha(false);
    }
  };

  const iniciarEdicaoUsuario = (u: UsuarioDoc) => {
    if (!ehDiretor) return;
    setEditUserId(u.id);
    setUNome(u.nome || '');
    setUEmail(u.email || '');
    setUSenha('');
    setUCargo(normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR'));
  };

  const limparFormUsuario = () => {
    setEditUserId(null);
    setUNome('');
    setUEmail('');
    setUSenha('');
    setUCargo('PROFESSOR');
  };

  const salvarUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ehDiretor) return;
    if (!uNome.trim() || !uEmail.trim()) {
      showToast('Preencha nome e e-mail.', 'warning');
      return;
    }
    if (!editUserId && !uSenha.trim()) {
      showToast('Defina uma senha inicial para o novo usuário.', 'warning');
      return;
    }
    setSalvandoUser(true);
    try {
      // REGRA CRÍTICA: Nunca incluir id ou _id
      const payload: Record<string, any> = {
        nome: uNome.trim(),
        email: uEmail.trim().toLowerCase(),
        cargo: uCargo,
        nivel: uCargo,
        nivelAcesso: uCargo,
        atualizadoEm: new Date().toISOString()
      };
      if (uSenha.trim()) {
        payload.senha = uSenha.trim();
      }

      if (editUserId) {
        await updateDoc(doc(db, 'usuarios', editUserId), payload);
        setUsuarios((prev) => prev.map((u) => (u.id === editUserId ? { ...u, ...payload } : u)));
        showToast('Usuário atualizado com sucesso!', 'success');
      } else {
        const novo = { ...payload, criadoEm: new Date().toISOString() };
        const ref = await addDoc(collection(db, 'usuarios'), novo);
        setUsuarios((prev) => [{ id: ref.id, ...novo }, ...prev]);
        showToast('Usuário cadastrado com sucesso!', 'success');
      }
      limparFormUsuario();
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar usuário.', 'error');
    } finally {
      setSalvandoUser(false);
    }
  };

  const excluirUsuario = async (u: UsuarioDoc) => {
    if (!ehDiretor) return;
    if (!window.confirm(`Deseja excluir o usuário ${u.nome || u.email}?`)) return;
    try {
      await deleteDoc(doc(db, 'usuarios', u.id));
      setUsuarios((prev) => prev.filter((item) => item.id !== u.id));
      showToast('Usuário excluído.', 'success', 2000);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao excluir usuário.', 'error');
    }
  };

  const baixarBackupCompleto = async () => {
    if (!ehDiretor) return;
    setBaixandoBackup(true);
    try {
      const res = await fetch('/api/admin/backup-completo', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao gerar backup completo.');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_clovis_${anoVigente}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupFeitoNaSessao(true);
      showToast('Backup completo JSON baixado com sucesso!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao baixar backup.', 'error');
    } finally {
      setBaixandoBackup(false);
    }
  };

  const carregarPreviaVirada = async () => {
    if (!ehDiretor) return;
    setCarregandoPreview(true);
    try {
      const res = await fetch('/api/admin/virada-ano-preview', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao calcular prévia.');
      setViradaPreview(data);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao consultar prévia da virada.', 'error');
    } finally {
      setCarregandoPreview(false);
    }
  };

  const executarViradaAno = async () => {
    if (!ehDiretor) return;
    if (!backupFeitoNaSessao) {
      showToast('Baixe primeiro o Backup Completo (JSON) antes de executar a Virada de Ano.', 'warning');
      return;
    }
    if (fraseConfirmacao.trim().toUpperCase() !== 'VIRADA DE ANO') {
      showToast('Digite exatamente VIRADA DE ANO para confirmar.', 'warning');
      return;
    }
    setExecutandoVirada(true);
    try {
      const res = await fetch('/api/admin/virada-ano-letivo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ confirmacao: fraseConfirmacao.trim(), backupConfirmado: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao consolidar Virada de Ano.');
      limparCachesLocaisVirada();
      if (data?.anoNovo) definirAnoLetivoVigenteLocal(Number(data.anoNovo));
      showToast(`Virada de Ano concluída para ${data?.anoNovo || anoVigente + 1}!`, 'success', 5000);
      setFraseConfirmacao('');
      setViradaPreview(null);
    } catch (err: any) {
      showToast(err?.message || 'Erro ao executar virada de ano.', 'error', 5000);
    } finally {
      setExecutandoVirada(false);
    }
  };

  const handleUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const salvarLogoEscola = async () => {
    if (!ehDiretor || !logoPreview) return;
    setSalvandoLogo(true);
    try {
      // REGRA CRÍTICA: Nunca incluir id ou _id
      await setDoc(
        doc(db, 'configuracoes', 'identidade_visual'),
        { logoUrl: logoPreview, atualizadoEm: new Date().toISOString() },
        { merge: true }
      );
      localStorage.setItem('clovis_custom_logo', logoPreview);
      showToast('Logotipo da escola atualizado!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao salvar logotipo.', 'error');
    } finally {
      setSalvandoLogo(false);
    }
  };

  // TODOS OS PERFIS FORA DO DIRETOR: acesso estritamente à alteração da própria senha
  if (!ehDiretor) {
    const emSimulacaoDiretor = isDiretorReal() && roleNorm !== 'DIRETOR';
    return (
      <div className="space-y-5 max-w-xl mx-auto">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-cyan-300 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-key" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">Alterar Minha Senha</h2>
            <p className="text-xs text-slate-500">
              Perfil atual: <strong>{roleNorm}</strong> · Ano Letivo <strong>{anoVigente}</strong>
            </p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="font-bold text-slate-900">{usuarioAtivo?.nome || 'Usuário'}</div>
            <div className="text-slate-600">{usuarioAtivo?.email || '—'}</div>
            <div className="text-[11px] text-slate-500 pt-1">
              As configurações administrativas do sistema são exclusivas da Direção. Neste espaço você pode atualizar apenas a sua senha de acesso.
            </div>
          </div>

          {emSimulacaoDiretor && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
              <i className="fa-solid fa-circle-info mr-1.5" />
              Visualização simulada do perfil <strong>{roleNorm}</strong>: neste perfil o usuário visualiza exclusivamente esta tela de troca de senha.
            </div>
          )}

          <form onSubmit={alterarMinhaSenha} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Senha Atual *</label>
              <input
                type={mostrarSenhas ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={senhaAtual}
                onChange={(e) => setSenhaAtual(e.target.value)}
                placeholder="Digite sua senha atual"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Nova Senha *</label>
              <input
                type={mostrarSenhas ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                placeholder="Mínimo de 4 caracteres"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Confirmar Nova Senha *</label>
              <input
                type={mostrarSenhas ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={confirmarNovaSenha}
                onChange={(e) => setConfirmarNovaSenha(e.target.value)}
                placeholder="Repita a nova senha"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mostrarSenhas}
                onChange={(e) => setMostrarSenhas(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-blue-800"
              />
              Mostrar senhas
            </label>

            <div className="pt-1">
              <button
                type="submit"
                disabled={salvandoMinhaSenha}
                className="w-full py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-black cursor-pointer disabled:opacity-60 transition-colors"
              >
                <i className="fa-solid fa-lock mr-1.5" />
                {salvandoMinhaSenha ? 'Atualizando Senha...' : 'Salvar Nova Senha'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Cabeçalho (Exclusivo DIRETOR) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-cyan-300 flex items-center justify-center text-lg shrink-0">
            <i className="fa-solid fa-sliders" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Administração, Usuários &amp; Banco de Dados
            </h2>
            <p className="text-xs text-slate-500">
              Ano Letivo Vigente: <strong>{anoVigente}</strong> · Perfil atual: <strong>{roleNorm}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {[
            { id: 'usuarios', label: 'Usuários', icon: 'fa-solid fa-users' },
            { id: 'backup', label: 'Backup & Banco', icon: 'fa-solid fa-database' },
            { id: 'virada', label: 'Virada de Ano', icon: 'fa-solid fa-calendar-plus' },
            { id: 'identidade', label: 'Identidade Visual', icon: 'fa-solid fa-image' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                aba === t.id ? 'bg-white text-blue-950 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ABA USUÁRIOS */}
      {aba === 'usuarios' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Formulário */}
          <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 h-fit">
            <h3 className="text-sm font-black text-slate-900">
              {editUserId ? 'Editar Usuário' : 'Cadastrar Novo Usuário'}
            </h3>
            <form onSubmit={salvarUsuario} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={uNome}
                  onChange={(e) => setUNome(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">E-mail de Acesso *</label>
                <input
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {editUserId ? 'Nova Senha (deixe vazio para manter)' : 'Senha Inicial *'}
                </label>
                <input
                  type="text"
                  value={uSenha}
                  onChange={(e) => setUSenha(e.target.value)}
                  placeholder="Ex: Clovis@2027"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Perfil / Cargo</label>
                <select
                  value={uCargo}
                  onChange={(e) => setUCargo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                >
                  {CARGOS_SISTEMA.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={salvandoUser}
                  className="flex-1 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-black cursor-pointer disabled:opacity-60"
                >
                  {salvandoUser ? 'Salvando...' : editUserId ? 'Salvar Alterações' : 'Cadastrar Usuário'}
                </button>
                {editUserId && (
                  <button
                    type="button"
                    onClick={limparFormUsuario}
                    className="px-3 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Lista de Usuários */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <input
                type="text"
                value={buscaUser}
                onChange={(e) => setBuscaUser(e.target.value)}
                placeholder="Filtrar usuários por nome, e-mail ou cargo..."
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
              />
              <span className="text-xs font-bold text-slate-500 shrink-0">{usuariosVisiveis.length} usuário(s)</span>
            </div>

            {loadingUsers ? (
              <div className="p-10 text-center text-xs text-slate-500">Carregando usuários...</div>
            ) : (
              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-4 py-3">Nome / E-mail</th>
                      <th className="px-3 py-3">Perfil</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usuariosVisiveis.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{u.nome || 'Sem nome'}</div>
                          <div className="text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200 text-[10px] font-extrabold">
                            {normalizarCargo(u.cargo || u.nivelAcesso || u.nivel || 'PROFESSOR')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => iniciarEdicaoUsuario(u)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-900 font-bold mr-1 cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => excluirUsuario(u)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 cursor-pointer"
                            title="Excluir"
                          >
                            <i className="fa-solid fa-trash" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA BACKUP & SAÚDE DO BANCO */}
      {ehDiretor && aba === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white p-6 rounded-2xl border border-emerald-200 shadow-xs space-y-4">
            <h3 className="text-sm font-black text-emerald-950 uppercase">Backup Completo do MongoDB Atlas (JSON)</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Exporta 100% das coleções do sistema (Alunos, Ocorrências, Grade, Substituições, Mural, Usuários, PDCA, Agenda, AEE, Conselhos e Configurações) em um único arquivo JSON seguro.
            </p>
            <button
              type="button"
              onClick={baixarBackupCompleto}
              disabled={baixandoBackup}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
            >
              <i className="fa-solid fa-download mr-1.5" />
              {baixandoBackup ? 'Gerando Backup...' : 'Baixar Backup Completo (JSON)'}
            </button>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-blue-200 shadow-xs space-y-4">
            <h3 className="text-sm font-black text-blue-950 uppercase">Saúde, Diagnóstico &amp; Limpeza do Banco</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Audite o tamanho das coleções, remova dados temporários e limpe caches locais do navegador sem perder dados escolares.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => (window as any).abrirModalManutencaoBanco?.()}
                className="px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-black cursor-pointer"
              >
                <i className="fa-solid fa-heart-pulse mr-1.5" />
                Abrir Diagnóstico do Banco
              </button>
              <button
                type="button"
                onClick={() => {
                  limparCachesLocaisVirada();
                  showToast('Cache local limpo! Os dados serão recarregados do banco.', 'success');
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Limpar Cache Local
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABA VIRADA DE ANO */}
      {ehDiretor && aba === 'virada' && (
        <div className="bg-white p-6 rounded-2xl border border-amber-200 shadow-xs space-y-5 max-w-3xl">
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase">
              Virada de Ano Letivo ({anoVigente} → {anoVigente + 1})
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Promove turmas conforme o Conselho Final, preserva o histórico dos estudantes e zera as contagens operacionais (Busca Ativa, ocorrências e frequências) para iniciar o novo ano letivo limpo.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={carregarPreviaVirada}
              disabled={carregandoPreview}
              className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {carregandoPreview ? 'Calculando Prévia...' : '1. Calcular Prévia da Virada'}
            </button>
            <button
              type="button"
              onClick={baixarBackupCompleto}
              disabled={baixandoBackup}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {backupFeitoNaSessao ? '✓ Backup Gerado' : '2. Baixar Backup Obrigatório (JSON)'}
            </button>
          </div>

          {viradaPreview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Alunos Ativos</div>
                <div className="text-lg font-black text-slate-900">{viradaPreview.alunosAtivos}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Egressos (3ª EM)</div>
                <div className="text-lg font-black text-amber-700">{viradaPreview.alunosEgressos}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Inativos p/ Limpeza</div>
                <div className="text-lg font-black text-rose-700">{viradaPreview.alunosNaoAtivosExcluir}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Conselhos Finais</div>
                <div className="text-lg font-black text-blue-800">{viradaPreview.totalTurmasConselhoFinal}</div>
              </div>
            </div>
          )}

          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
            <label className="block text-xs font-black text-rose-900">
              3. Para consolidar a virada para {anoVigente + 1}, digite exatamente: <span className="font-mono">VIRADA DE ANO</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={fraseConfirmacao}
                onChange={(e) => setFraseConfirmacao(e.target.value)}
                placeholder="VIRADA DE ANO"
                className="flex-1 px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-mono font-bold uppercase"
              />
              <button
                type="button"
                onClick={executarViradaAno}
                disabled={executandoVirada}
                className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {executandoVirada ? 'Processando Virada...' : 'Executar Virada de Ano'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABA IDENTIDADE VISUAL */}
      {ehDiretor && aba === 'identidade' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 max-w-xl">
          <h3 className="text-sm font-black text-slate-900 uppercase">Logotipo Oficial da Escola</h3>
          <div className="flex items-center gap-4">
            {logoPreview ? (
              <img src={logoPreview} alt="Logo" className="w-20 h-20 rounded-2xl object-contain border border-slate-200 p-2 bg-slate-50" />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-2xl">
                <i className="fa-solid fa-school" />
              </div>
            )}
            <div className="space-y-2 flex-1">
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadLogo}
                className="w-full text-xs text-slate-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={salvarLogoEscola}
                disabled={salvandoLogo || !logoPreview}
                className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {salvandoLogo ? 'Salvando...' : 'Salvar Logotipo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { ActiveSessionInfo, User, UserPreferences, WorkspaceItem } from '../types';
import { getSecureToken, removeKnownAccount, saveSecureToken } from '../utils/nativeBridge';

interface AccountSecurityPanelProps {
  user: User;
  onUserUpdated: (updated: User) => void;
  onAccountDeleted: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
  themeMode?: 'night' | 'day';
  onToggleTheme?: () => void;
}

export const AccountSecurityPanel: React.FC<AccountSecurityPanelProps> = ({
  user,
  onUserUpdated,
  onAccountDeleted,
  onOpenLegal,
  themeMode = 'night',
  onToggleTheme,
}) => {
  const [section, setSection] = useState<'workspace' | 'security' | 'sessions' | 'preferences' | 'delete'>('workspace');

  // Private Workspace State
  const [workspaceType, setWorkspaceType] = useState<'project' | 'calendar' | 'content' | 'file' | 'history'>('project');
  const [workspaceItems, setWorkspaceItems] = useState<WorkspaceItem[]>([]);
  const [wsTitle, setWsTitle] = useState('');
  const [wsContent, setWsContent] = useState('');
  const [wsDate, setWsDate] = useState('');
  const [wsLoading, setWsLoading] = useState(false);

  // Email Verification State
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState('');

  // Sessions State
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Preferences State
  const [prefs, setPrefs] = useState<UserPreferences>({
    theme: themeMode,
    language: user.preferences?.language || 'es',
    emailNotifications: user.preferences?.emailNotifications ?? true,
    pushNotifications: user.preferences?.pushNotifications ?? true,
    biometricEnabled: user.preferences?.biometricEnabled ?? false,
    rememberLastAccount: user.preferences?.rememberLastAccount ?? true,
    privateProfile: user.isPrivate ?? false,
  });
  const [prefsSaved, setPrefsSaved] = useState(false);

  // Delete Account State
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const authHeaders = async () => {
    const tok = await getSecureToken();
    return {
      'Content-Type': 'application/json',
      ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
    };
  };

  const loadWorkspace = async () => {
    setWsLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/workspace', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        setWorkspaceItems(data.items);
      }
    } catch {} finally {
      setWsLoading(false);
    }
  };

  const loadSessions = async () => {
    setSessionsLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/auth/sessions', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {} finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'workspace') loadWorkspace();
    if (section === 'sessions') loadSessions();
  }, [section]);

  const handleCreateWorkspaceItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsTitle.trim()) return;
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/workspace', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          itemType: workspaceType,
          title: wsTitle.trim(),
          content: wsContent.trim() || undefined,
          eventDate: wsDate || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.item) {
        setWorkspaceItems((prev) => [data.item, ...prev]);
        setWsTitle('');
        setWsContent('');
        setWsDate('');
      }
    } catch {}
  };

  const handleDeleteWorkspaceItem = async (id: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/workspace/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setWorkspaceItems((prev) => prev.filter((it) => it.id !== id));
      }
    } catch {}
  };

  const handleSendVerification = async () => {
    setVerifyMsg('');
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/auth/verify-email/send', { method: 'POST', headers });
      const data = await res.json();
      setVerifyMsg(data.message || data.error || 'Correo enviado.');
    } catch {
      setVerifyMsg('Error al enviar el correo de verificación.');
    }
  };

  const handleConfirmVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyMsg('');
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/auth/verify-email/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify({ tokenOrCode: verifyCode.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onUserUpdated(data.user);
        setVerifyMsg('¡Correo verificado correctamente!');
        setVerifyCode('');
      } else {
        setVerifyMsg(data.error || 'Código inválido.');
      }
    } catch {
      setVerifyMsg('Error de conexión.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg('');
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      setPwdMsg(data.message || data.error || 'Actualizado.');
      if (res.ok) {
        setCurrentPassword('');
        setNewPassword('');
      }
    } catch {
      setPwdMsg('Error de conexión.');
    }
  };

  const handleRevokeSession = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE', headers });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const handleRevokeOthers = async () => {
    const headers = await authHeaders();
    const res = await fetch('/api/auth/sessions/revoke-others', { method: 'POST', headers });
    if (res.ok) loadSessions();
  };

  const handleSavePreferences = async () => {
    const headers = await authHeaders();
    const res = await fetch('/api/users/preferences', {
      method: 'POST',
      headers,
      body: JSON.stringify(prefs),
    });
    const data = await res.json();
    if (res.ok && data.user) {
      onUserUpdated(data.user);
      setPrefsSaved(true);
      setTimeout(() => setPrefsSaved(false), 2500);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    if (deleteConfirmText !== 'ELIMINAR') {
      setDeleteError('Debes escribir exactamente ELIMINAR para confirmar.');
      return;
    }
    setIsDeleting(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ confirmText: deleteConfirmText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error || 'No se pudo eliminar la cuenta.');
        return;
      }
      removeKnownAccount(user.id);
      await saveSecureToken(null);
      localStorage.removeItem('kabaly_user');
      onAccountDeleted();
    } catch {
      setDeleteError('Error de conexión al eliminar la cuenta.');
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredWs = workspaceItems.filter((it) => it.itemType === workspaceType);

  return (
    <div className="space-y-4">
      {/* Sub-navigation Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'workspace', label: 'Mi Espacio Privado', icon: 'folder_shared' },
          { id: 'security', label: 'Seguridad', icon: 'shield_lock' },
          { id: 'sessions', label: 'Dispositivos', icon: 'devices' },
          { id: 'preferences', label: 'Preferencias', icon: 'tune' },
          { id: 'delete', label: 'Eliminar Cuenta', icon: 'delete_forever' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id as any)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border transition-all ${
              section === tab.id
                ? 'bg-[#231338] border-[#E5B54F] text-[#F7E7C1]'
                : 'bg-[#140B22] border-white/10 text-[#A09BAE] hover:text-white'
            }`}
          >
            <span className={`material-symbols-outlined text-sm ${section === tab.id ? 'text-[#E5B54F]' : ''}`}>
              {tab.icon}
            </span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* 1. PRIVATE MULTI-USER WORKSPACE */}
      {section === 'workspace' && (
        <div className="rounded-3xl bg-[#140B22] border border-[#E5B54F]/25 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-cinzel text-sm font-bold text-[#F7E7C1]">
                Espacio Privado Sincronizado
              </h3>
              <p className="text-[11px] text-[#A09BAE]">
                Solo visible para tu cuenta ({user.email}). Sincronizado entre ordenador, iPhone y iPad.
              </p>
            </div>
            <span className="material-symbols-outlined text-[#E5B54F]">cloud_done</span>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'project', label: 'Proyectos' },
              { id: 'calendar', label: 'Calendario' },
              { id: 'content', label: 'Contenidos' },
              { id: 'file', label: 'Archivos' },
              { id: 'history', label: 'Historial' },
            ].map((wt) => (
              <button
                key={wt.id}
                type="button"
                onClick={() => setWorkspaceType(wt.id as any)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                  workspaceType === wt.id
                    ? 'bg-[#E5B54F] text-[#0B0911] border-[#E5B54F]'
                    : 'bg-[#0B0911] text-[#A09BAE] border-white/10'
                }`}
              >
                {wt.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateWorkspaceItem} className="space-y-2.5 bg-[#0E071A] p-3 rounded-2xl border border-white/10">
            <input
              type="text"
              required
              value={wsTitle}
              onChange={(e) => setWsTitle(e.target.value)}
              placeholder={`Nuevo elemento en ${workspaceType}...`}
              className="w-full bg-transparent border-b border-white/15 pb-2 text-xs text-[#F7E7C1] outline-none focus:border-[#E5B54F]"
            />
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={wsContent}
                onChange={(e) => setWsContent(e.target.value)}
                placeholder="Notas o descripción (opcional)"
                className="flex-1 bg-transparent text-xs text-[#D8CEF0] outline-none"
              />
              {workspaceType === 'calendar' && (
                <input
                  type="date"
                  value={wsDate}
                  onChange={(e) => setWsDate(e.target.value)}
                  className="bg-[#140B22] border border-white/15 rounded-lg px-2 py-1 text-xs text-[#F7E7C1]"
                />
              )}
              <button type="submit" className="gold-gradient-btn px-4 py-1.5 rounded-full text-xs font-bold shrink-0">
                Guardar
              </button>
            </div>
          </form>

          {wsLoading ? (
            <p className="text-xs text-[#A09BAE] text-center py-4">Sincronizando...</p>
          ) : filteredWs.length === 0 ? (
            <p className="text-xs text-[#A09BAE] text-center py-4">
              No tienes elementos guardados en esta sección todavía.
            </p>
          ) : (
            <div className="space-y-2">
              {filteredWs.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl bg-[#1A0E2E] border border-white/10 flex items-start justify-between gap-2"
                >
                  <div>
                    <h4 className="text-xs font-bold text-[#F7E7C1]">{item.title}</h4>
                    {item.content && <p className="text-[11px] text-[#D8CEF0]/80 mt-0.5">{item.content}</p>}
                    <span className="text-[10px] text-[#A09BAE] block mt-1">
                      {item.eventDate ? `📅 ${item.eventDate} · ` : ''}
                      Actualizado: {new Date(item.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteWorkspaceItem(item.id)}
                    className="text-[#A09BAE] hover:text-red-400 p-1"
                    title="Eliminar"
                  >
                    <span className="material-symbols-outlined text-base">delete</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. SECURITY & EMAIL VERIFICATION */}
      {section === 'security' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[#140B22] border border-[#E5B54F]/25 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-[#F7E7C1]">Verificación de Correo Electrónico</h4>
                <p className="text-[11px] text-[#A09BAE]">{user.email}</p>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  user.emailVerified
                    ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-500/40'
                    : 'bg-amber-950/70 text-amber-300 border border-amber-500/40'
                }`}
              >
                {user.emailVerified ? '✓ Verificado' : 'Pendiente'}
              </span>
            </div>

            {!user.emailVerified && (
              <form onSubmit={handleConfirmVerification} className="space-y-2 pt-1">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="Código de 6 dígitos"
                    className="mystic-input flex-1 rounded-xl px-3 py-2 text-xs text-[#F7E7C1] outline-none"
                  />
                  <button type="submit" className="gold-gradient-btn px-4 py-2 rounded-xl text-xs font-bold">
                    Verificar
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleSendVerification}
                  className="text-[11px] text-[#E5B54F] hover:underline"
                >
                  Reenviar código de verificación
                </button>
              </form>
            )}
            {verifyMsg && <p className="text-xs text-[#E5B54F]">{verifyMsg}</p>}
          </div>

          <div className="rounded-3xl bg-[#140B22] border border-[#E5B54F]/25 p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#F7E7C1]">Métodos de Acceso Vinculados</h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#0E071A] border border-white/10 flex items-center justify-between">
                <span>Google</span>
                <span className={user.googleLinked ? 'text-emerald-400 font-bold' : 'text-[#A09BAE]'}>
                  {user.googleLinked ? 'Vinculado' : 'No vinculado'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0E071A] border border-white/10 flex items-center justify-between">
                <span>Apple ID</span>
                <span className={user.appleLinked ? 'text-emerald-400 font-bold' : 'text-[#A09BAE]'}>
                  {user.appleLinked ? 'Vinculado' : 'No vinculado'}
                </span>
              </div>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="rounded-3xl bg-[#140B22] border border-[#E5B54F]/25 p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#F7E7C1]">Cambiar Contraseña</h4>
            <div className="mystic-input rounded-xl px-3 py-2.5 flex items-center gap-2">
              <input
                type={showCurrentPwd ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Contraseña actual"
                className="bg-transparent flex-1 text-xs text-[#F7E7C1] outline-none"
              />
              <button type="button" onClick={() => setShowCurrentPwd(!showCurrentPwd)} className="text-[#A09BAE]">
                <span className="material-symbols-outlined text-base">
                  {showCurrentPwd ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            <div className="mystic-input rounded-xl px-3 py-2.5 flex items-center gap-2">
              <input
                type={showNewPwd ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nueva contraseña (mín. 8 caracteres)"
                className="bg-transparent flex-1 text-xs text-[#F7E7C1] outline-none"
              />
              <button type="button" onClick={() => setShowNewPwd(!showNewPwd)} className="text-[#A09BAE]">
                <span className="material-symbols-outlined text-base">
                  {showNewPwd ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            {pwdMsg && <p className="text-xs text-[#E5B54F]">{pwdMsg}</p>}
            <button type="submit" className="gold-gradient-btn w-full py-2.5 rounded-full text-xs font-bold">
              Actualizar Contraseña
            </button>
          </form>
        </div>
      )}

      {/* 3. ACTIVE SESSIONS MANAGEMENT */}
      {section === 'sessions' && (
        <div className="rounded-3xl bg-[#140B22] border border-[#E5B54F]/25 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-[#F7E7C1]">Dispositivos y Sesiones Activas</h4>
              <p className="text-[11px] text-[#A09BAE]">
                Último acceso: {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Ahora'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRevokeOthers}
              className="text-[11px] text-red-400 hover:underline font-bold"
            >
              Cerrar en otros dispositivos
            </button>
          </div>

          {sessionsLoading ? (
            <p className="text-xs text-[#A09BAE]">Cargando sesiones...</p>
          ) : (
            <div className="space-y-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-2xl bg-[#0E071A] border border-white/10 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[#F7E7C1] flex items-center gap-1.5">
                      <span>{s.deviceName}</span>
                      {s.isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 text-[9px]">
                          Este dispositivo
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] text-[#A09BAE]">
                      IP: {s.ip} · Activo: {new Date(s.lastActiveAt).toLocaleString()}
                    </p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      className="text-[11px] text-red-400 font-bold hover:underline"
                    >
                      Cerrar
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. PERSONAL PREFERENCES */}
      {section === 'preferences' && (
        <div className="rounded-3xl bg-[#140B22] border border-[#E5B54F]/25 p-4 space-y-3 text-xs">
          <h4 className="font-bold text-[#F7E7C1]">Preferencias Sincronizadas</h4>

          {onToggleTheme && (
            <div className="flex items-center justify-between py-2 border-b border-white/10">
              <span>Modo Visual (Día / Noche)</span>
              <button
                type="button"
                onClick={() => {
                  onToggleTheme();
                  setPrefs((p) => ({ ...p, theme: themeMode === 'day' ? 'night' : 'day' }));
                }}
                className="px-3 py-1 rounded-full bg-[#231338] border border-[#E5B54F]/40 text-[#E5B54F] font-bold"
              >
                {themeMode === 'day' ? '☀️ Modo Día' : '🌙 Modo Noche'}
              </button>
            </div>
          )}

          {[
            { key: 'emailNotifications', label: 'Notificaciones por correo electrónico' },
            { key: 'pushNotifications', label: 'Notificaciones Push (iOS / Web)' },
            { key: 'rememberLastAccount', label: 'Recordar cuenta en este dispositivo' },
            { key: 'privateProfile', label: 'Perfil privado (solo seguidores)' },
          ].map((item) => (
            <label key={item.key} className="flex items-center justify-between py-2 border-b border-white/10 cursor-pointer">
              <span className="text-[#D8CEF0]">{item.label}</span>
              <input
                type="checkbox"
                checked={Boolean((prefs as any)[item.key])}
                onChange={(e) => setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                className="rounded border-white/20 text-[#E5B54F]"
              />
            </label>
          ))}

          <div className="flex items-center justify-between pt-2">
            <div className="flex gap-3 text-[11px] text-[#A09BAE]">
              <button type="button" onClick={() => onOpenLegal?.('privacy')} className="hover:text-[#E5B54F] underline">
                Política de Privacidad
              </button>
              <button type="button" onClick={() => onOpenLegal?.('terms')} className="hover:text-[#E5B54F] underline">
                Términos y Condiciones
              </button>
            </div>
            <button type="button" onClick={handleSavePreferences} className="gold-gradient-btn px-4 py-2 rounded-full font-bold">
              {prefsSaved ? '✓ Guardado' : 'Guardar'}
            </button>
          </div>
        </div>
      )}

      {/* 5. PERMANENT ACCOUNT DELETION (App Store & GDPR Required) */}
      {section === 'delete' && (
        <form onSubmit={handleDeleteAccount} className="rounded-3xl bg-red-950/25 border border-red-500/40 p-4 space-y-3 text-xs">
          <h4 className="font-bold text-red-300 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base">warning</span>
            <span>Eliminar Cuenta Permanentemente</span>
          </h4>
          <p className="text-[#D8CEF0]/85 leading-relaxed">
            Esta acción elimina de forma irreversible tu cuenta, sesiones, proyectos privados, historial y datos personales conforme al RGPD y a las directrices de Apple App Store.
          </p>
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="Escribe ELIMINAR para confirmar"
            className="w-full bg-[#0B0911] border border-red-500/40 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
          />
          {deleteError && <p className="text-red-300 font-semibold">{deleteError}</p>}
          <button
            type="submit"
            disabled={isDeleting}
            className="w-full py-2.5 rounded-full bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-wider disabled:opacity-50"
          >
            {isDeleting ? 'Eliminando...' : 'Eliminar mi cuenta definitivamente'}
          </button>
        </form>
      )}
    </div>
  );
};

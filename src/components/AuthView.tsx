import React, { useState, useEffect } from 'react';
import { UserRole } from '../types';
import {
  getKnownAccounts,
  getLastUsedEmail,
  isNativeAppleApp,
  removeKnownAccount,
  saveKnownAccount,
  saveSecureToken,
  SavedAccountSummary,
} from '../utils/nativeBridge';

interface AuthViewProps {
  onAuthSuccess: (user: any, sessionToken?: string) => void;
  onExploreAsGuest?: () => void;
  themeMode?: 'night' | 'day';
  onToggleTheme?: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
}

const ZODIAC_SIGNS = [
  'Aries', 'Tauro', 'Géminis', 'Cáncer', 'Leo', 'Virgo',
  'Libra', 'Escorpio', 'Sagitario', 'Capricornio', 'Acuario', 'Piscis',
];

const STARS = [
  { top: '9%', left: '12%', delay: '0s', size: 10 },
  { top: '18%', left: '38%', delay: '1.1s', size: 8 },
  { top: '14%', left: '78%', delay: '2.2s', size: 11 },
  { top: '36%', left: '8%', delay: '0.6s', size: 7 },
  { top: '42%', left: '88%', delay: '1.8s', size: 9 },
  { top: '68%', left: '15%', delay: '2.6s', size: 10 },
  { top: '76%', left: '82%', delay: '0.9s', size: 8 },
  { top: '86%', left: '44%', delay: '1.5s', size: 9 },
];

const GOLD_PARTICLES = [
  { top: '24%', left: '22%', delay: '0.4s', size: 6 },
  { top: '52%', left: '10%', delay: '1.7s', size: 5 },
  { top: '30%', left: '68%', delay: '2.4s', size: 7 },
  { top: '64%', left: '46%', delay: '0.8s', size: 5 },
  { top: '78%', left: '70%', delay: '2.1s', size: 6 },
  { top: '20%', left: '54%', delay: '1.2s', size: 5 },
];

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthSuccess,
  onExploreAsGuest,
  themeMode = 'day',
  onToggleTheme,
  onOpenLegal,
}) => {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(() => getLastUsedEmail());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [lastName, setLastName] = useState('');
  const [sunSign, setSunSign] = useState('');
  const [role, setRole] = useState<UserRole>('cliente');
  const [rememberMe, setRememberMe] = useState(true);
  const [isAgeVerified, setIsAgeVerified] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isEnteringMagic, setIsEnteringMagic] = useState(false);

  // Saved accounts on this device (no passwords ever stored)
  const [knownAccounts, setKnownAccounts] = useState<SavedAccountSummary[]>(() => getKnownAccounts());
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);

  // OAuth config status from server
  const [oauthStatus, setOauthStatus] = useState<{ googleConfigured: boolean; appleConfigured: boolean }>({
    googleConfigured: false,
    appleConfigured: false,
  });

  // Password Recovery Modal states
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'reset' | 'done'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const isDay = themeMode === 'day';

  const triggerMagicEntry = async (user: any, sessionToken?: string) => {
    setIsEnteringMagic(true);
    setTimeout(() => {
      onAuthSuccess(user, sessionToken);
    }, 620);
  };

  useEffect(() => {
    fetch('/api/auth/providers')
      .then((r) => r.json())
      .then((d) => {
        setOauthStatus({
          googleConfigured: Boolean(d.googleConfigured),
          appleConfigured: Boolean(d.appleConfigured),
        });
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const authError = params.get('auth_error');
      const oauthSession = params.get('oauth_session');
      const resetToken = params.get('reset_token');
      const resetEmailParam = params.get('reset_email');
      const verifyToken = params.get('verify_token');

      if (authError) {
        setErrorMessage(authError);
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      if (oauthSession) {
        setIsLoading(true);
        fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${oauthSession}` },
        })
          .then((r) => r.json())
          .then(async (d) => {
            if (d.user) {
              await saveSecureToken(oauthSession);
              localStorage.setItem('kabaly_user', JSON.stringify(d.user));
              saveKnownAccount(d.user, oauthSession);
              triggerMagicEntry(d.user, oauthSession);
            } else {
              setErrorMessage('No se pudo completar la sesión OAuth.');
            }
          })
          .catch(() => setErrorMessage('Error al validar la sesión OAuth.'))
          .finally(() => {
            setIsLoading(false);
            window.history.replaceState({}, document.title, window.location.pathname);
          });
      }

      if (resetToken) {
        setForgotEmail(resetEmailParam || '');
        setResetCode(resetToken);
        setForgotStep('reset');
        setShowForgotModal(true);
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      if (verifyToken) {
        fetch('/api/auth/verify-email/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tokenOrCode: verifyToken }),
        })
          .then((r) => r.json())
          .then((d) => {
            if (d.success) {
              setSuccessMessage('Tu correo electrónico ha sido verificado correctamente. Ya puedes iniciar sesión.');
            } else if (d.error) {
              setErrorMessage(d.error);
            }
          })
          .catch(() => {})
          .finally(() => {
            window.history.replaceState({}, document.title, window.location.pathname);
          });
      }
    }
  }, []);

  const completeAuth = async (user: any, sessionToken?: string) => {
    if (sessionToken) {
      await saveSecureToken(sessionToken);
    }
    if (user) {
      localStorage.setItem('kabaly_user', JSON.stringify(user));
      if (rememberMe) {
        saveKnownAccount(user, sessionToken);
        setKnownAccounts(getKnownAccounts());
      }
    }

    try {
      const nav: any = navigator;
      if (nav.credentials && typeof (window as any).PasswordCredential !== 'undefined' && password) {
        const cred = new (window as any).PasswordCredential({
          id: user?.email || email.trim(),
          password,
          name: user?.name || name.trim(),
          iconURL: user?.avatar,
        });
        await nav.credentials.store(cred);
      }
    } catch {
      // Gestor de contraseñas no disponible en este contexto
    }

    await triggerMagicEntry(user, sessionToken);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          rememberMe,
          platform: isNativeAppleApp() ? 'ios' : 'web',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Credenciales incorrectas.');
        return;
      }

      await completeAuth(data.user, data.sessionToken);
    } catch {
      setErrorMessage('Error de conexión con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (password.length < 8) {
      setErrorMessage('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Las contraseñas no coinciden.');
      return;
    }

    if (!isAgeVerified) {
      setErrorMessage('Debe confirmar que es mayor de 18 años para acceder a KABALY.');
      return;
    }

    if (!acceptedTerms) {
      setErrorMessage('Debe aceptar las condiciones de uso y la política de privacidad.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          lastName: lastName.trim() || undefined,
          email: email.trim(),
          password,
          role,
          isAgeVerified,
          platform: isNativeAppleApp() ? 'ios' : 'web',
          preferences: {
            theme: themeMode,
            rememberLastAccount: rememberMe,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Error al crear la cuenta.');
        return;
      }

      if (sunSign && data.user) {
        await fetch('/api/users/profile', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(data.sessionToken ? { Authorization: `Bearer ${data.sessionToken}` } : {}),
          },
          body: JSON.stringify({
            name: data.user.name,
            handle: data.user.handle || `@${data.user.name.toLowerCase().replace(/\s+/g, '')}`,
            bio: data.user.bio || `Alma de ${sunSign} conectada al cosmos en KABALY ✨`,
            avatar: data.user.avatar,
            sunSign,
          }),
        }).catch(() => {});
        data.user.sunSign = sunSign;
      }

      await completeAuth(data.user, data.sessionToken);
    } catch {
      setErrorMessage('Error de conexión con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuthRedirect = (provider: 'google' | 'apple') => {
    setErrorMessage('');
    const configured = provider === 'google' ? oauthStatus.googleConfigured : oauthStatus.appleConfigured;
    if (!configured) {
      setErrorMessage(
        provider === 'google'
          ? 'Google OAuth aún no tiene las credenciales configuradas en el servidor.'
          : 'Sign in with Apple aún no tiene las credenciales configuradas en el servidor.'
      );
      return;
    }
    const platform = isNativeAppleApp() ? 'ios' : 'web';
    window.location.href = `/api/auth/${provider}?platform=${platform}`;
  };

  const handleSwitchToSavedAccount = async (acc: SavedAccountSummary) => {
    setErrorMessage('');
    if (acc.sessionToken) {
      setIsLoading(true);
      try {
        const res = await fetch('/api/auth/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${acc.sessionToken}`,
          },
        });
        const data = await res.json();
        if (res.ok && data.user) {
          await completeAuth(data.user, data.sessionToken);
          return;
        }
      } catch {} finally {
        setIsLoading(false);
      }
    }
    setEmail(acc.email);
    setShowAccountSwitcher(false);
    setActiveTab('login');
    setSuccessMessage(`Introduce tu contraseña o usa el llavero de tu dispositivo para entrar como ${acc.name}.`);
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setIsResetting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setForgotError(data.error || 'No se pudo procesar la solicitud.');
        return;
      }
      setForgotStep('reset');
    } catch {
      setForgotError('Error de conexión con el servidor.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    if (resetNewPassword.length < 8) {
      setForgotError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setIsResetting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim() || undefined,
          tokenOrCode: resetCode.trim(),
          newPassword: resetNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setForgotError(data.error || 'Código o enlace inválido.');
        return;
      }
      setForgotStep('done');
      if (forgotEmail.trim()) setEmail(forgotEmail.trim());
    } catch {
      setForgotError('Error de conexión con el servidor.');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div
      className={`auth-awakening-root ${
        isDay ? 'auth-awakening-day' : 'auth-awakening-night'
      } relative min-h-[100dvh] w-full overflow-x-hidden flex flex-col justify-center safe-area-pt safe-area-pb transition-colors duration-500`}
      style={{ backgroundColor: 'var(--auth-bg)', color: 'var(--auth-text)' }}
    >
      {/* 1. FONDO ANIMADO INMERSIVO — EL DESPERTAR DE LA MAGIA */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        {/* Degradado base */}
        <div
          className="absolute inset-0"
          style={{
            background: isDay
              ? 'radial-gradient(circle at 18% 18%, #E9DFF5 0%, rgba(245,223,232,0.55) 38%, #FAF7F2 78%)'
              : 'radial-gradient(circle at 20% 20%, #2D1B46 0%, #16102B 45%, #0D1024 100%)',
          }}
        />

        {/* Auroras orgánicas en movimiento lento */}
        <div
          className="auth-aurora absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full blur-3xl opacity-75"
          style={{
            background: isDay
              ? 'radial-gradient(circle, rgba(233,223,245,0.95) 0%, rgba(245,223,232,0.55) 55%, transparent 75%)'
              : 'radial-gradient(circle, rgba(121,82,157,0.45) 0%, rgba(72,49,138,0.2) 55%, transparent 75%)',
          }}
        />
        <div
          className="auth-aurora absolute top-1/3 -right-28 w-[460px] h-[460px] rounded-full blur-3xl opacity-70"
          style={{
            animationDelay: '-6s',
            background: isDay
              ? 'radial-gradient(circle, rgba(245,223,232,0.9) 0%, rgba(212,180,106,0.25) 55%, transparent 75%)'
              : 'radial-gradient(circle, rgba(66,46,120,0.45) 0%, rgba(212,180,106,0.16) 55%, transparent 75%)',
          }}
        />
        <div
          className="auth-aurora absolute -bottom-28 left-1/4 w-[440px] h-[440px] rounded-full blur-3xl opacity-65"
          style={{
            animationDelay: '-11s',
            background: isDay
              ? 'radial-gradient(circle, rgba(212,180,106,0.28) 0%, rgba(233,223,245,0.5) 55%, transparent 75%)'
              : 'radial-gradient(circle, rgba(121,82,157,0.32) 0%, rgba(20,30,68,0.35) 55%, transparent 75%)',
          }}
        />

        {/* Luna creciente con halo luminoso */}
        <div className="absolute top-8 left-8 sm:top-12 sm:left-14 opacity-85">
          <div
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center"
            style={{
              boxShadow: isDay
                ? '0 0 42px rgba(212, 180, 106, 0.42), inset 0 0 18px rgba(255,255,255,0.6)'
                : '0 0 48px rgba(226, 197, 126, 0.35)',
              background: isDay ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.05)',
            }}
          >
            <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-11 sm:h-11" fill="none">
              <path
                d="M31.5 34.2C23.1 34.2 16.3 27.4 16.3 19C16.3 14.3 18.4 10.1 21.8 7.3C14.1 8.4 8.2 15 8.2 23C8.2 31.8 15.3 39 24.2 39C29.4 39 34 36.5 36.9 32.6C35.2 33.6 33.4 34.2 31.5 34.2Z"
                fill="var(--auth-champagne)"
              />
            </svg>
          </div>
        </div>

        {/* Estrellas delicadas */}
        {STARS.map((s, idx) => (
          <span
            key={idx}
            className="auth-star absolute select-none"
            style={{
              top: s.top,
              left: s.left,
              animationDelay: s.delay,
              fontSize: `${s.size}px`,
              color: 'var(--auth-champagne)',
            }}
          >
            ✦
          </span>
        ))}

        {/* Partículas doradas flotantes */}
        {GOLD_PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="auth-gold-dust absolute rounded-full"
            style={{
              top: p.top,
              left: p.left,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDelay: p.delay,
              backgroundColor: 'var(--auth-champagne)',
              boxShadow: '0 0 12px rgba(212, 180, 106, 0.7)',
            }}
          />
        ))}
      </div>

      {/* Selector Modo Día / Modo Noche */}
      {onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          className="fixed top-4 right-4 z-40 px-3.5 py-2 rounded-full backdrop-blur-md border text-xs font-bold flex items-center gap-1.5 shadow-sm hover:scale-105 active:scale-95 transition-all"
          style={{
            backgroundColor: 'var(--auth-card-bg)',
            borderColor: 'var(--auth-card-border)',
            color: 'var(--auth-text)',
          }}
          title={isDay ? 'Cambiar a Modo Noche' : 'Cambiar a Modo Día'}
        >
          <span className="material-symbols-outlined text-base" style={{ color: 'var(--auth-amethyst)' }}>
            {isDay ? 'dark_mode' : 'light_mode'}
          </span>
          <span>{isDay ? 'Modo Noche' : 'Modo Día'}</span>
        </button>
      )}

      {/* Transición mágica breve al iniciar sesión correctamente */}
      {isEnteringMagic && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center backdrop-blur-xl transition-opacity duration-500"
          style={{
            background: isDay
              ? 'radial-gradient(circle, rgba(250,247,242,0.96) 0%, rgba(233,223,245,0.95) 100%)'
              : 'radial-gradient(circle, rgba(27,16,43,0.96) 0%, rgba(13,16,36,0.98) 100%)',
          }}
        >
          <div className="relative flex flex-col items-center gap-3 auth-card-enter">
            <img
              src="/icon-192.png"
              alt="KABALY"
              className="w-20 h-20 rounded-3xl shadow-2xl border-2 border-[#D4B46A] animate-pulse"
            />
            <p className="font-cinzel text-lg font-bold tracking-[0.2em]" style={{ color: 'var(--auth-text)' }}>
              DESPERTANDO TU MAGIA ✦
            </p>
          </div>
        </div>
      )}

      {/* CONTENIDO PRINCIPAL RESPONSIVE (2 COLUMNAS EN ESCRITORIO · PANTALLA COMPLETA EN MÓVIL) */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-10 lg:py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* COLUMNA VISUAL: LOGOTIPO ANIMADO + MASCOTAS 3D + IDENTIDAD */}
        <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left space-y-5">
          {/* Logotipo original con partículas y destello */}
          <div className="relative inline-flex items-center gap-3.5">
            <div className="relative">
              <div
                className="absolute -inset-2 rounded-3xl blur-xl opacity-55 pointer-events-none"
                style={{ background: 'linear-gradient(135deg, #D4B46A, #79529D)' }}
              />
              <img
                src="/icon-192.png"
                alt="Logotipo oficial de KABALY"
                className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-[#D4B46A]/80 shadow-xl"
              />
              <span className="auth-star absolute -top-2 -right-2 text-sm text-[#D4B46A]">✦</span>
              <span
                className="auth-star absolute -bottom-1.5 -left-2 text-xs text-[#D4B46A]"
                style={{ animationDelay: '1.3s' }}
              >
                ✦
              </span>
            </div>

            <div className="text-left">
              <h1
                className="font-cinzel text-3xl sm:text-4xl lg:text-5xl font-black tracking-[0.22em] auth-logo-shimmer"
                style={{ color: 'var(--auth-text)' }}
              >
                KABALY
              </h1>
              <p
                className="text-xs sm:text-sm font-semibold uppercase tracking-[0.34em] mt-0.5"
                style={{ color: 'var(--auth-amethyst)' }}
              >
                Tu destino, tu magia
              </p>
            </div>
          </div>

          <p
            className="text-sm sm:text-base max-w-md leading-relaxed hidden sm:block"
            style={{ color: 'var(--auth-text-muted)' }}
          >
            Un espacio cálido, luminoso y seguro para conectar en directo con guías espirituales, tarotistas y una comunidad mágica real.
          </p>

          {/* Mascotas 3D exclusivas de KABALY (Brujita y Brujito con animación ambiental) */}
          <div className="flex items-center justify-center lg:justify-start gap-4 sm:gap-6 pt-1">
            <div className="relative flex flex-col items-center">
              <div className="auth-mascot-float relative">
                <div
                  className="absolute -inset-1.5 rounded-full blur-md opacity-45"
                  style={{ background: 'linear-gradient(135deg, #D4B46A, #79529D)' }}
                />
                <img
                  src="/avatars/kabaly-witch.jpg"
                  alt="Brujita adorable de KABALY"
                  width={88}
                  height={88}
                  className="relative w-16 h-16 sm:w-22 sm:h-22 rounded-full object-cover border-2 border-[#D4B46A] shadow-lg"
                />
                <span className="auth-star absolute -top-1 right-0 text-xs text-[#D4B46A]">✨</span>
              </div>
            </div>

            <div className="relative flex flex-col items-center">
              <div className="auth-mascot-float relative" style={{ animationDelay: '-2.6s' }}>
                <div
                  className="absolute -inset-1.5 rounded-full blur-md opacity-45"
                  style={{ background: 'linear-gradient(135deg, #79529D, #D4B46A)' }}
                />
                <img
                  src="/avatars/kabaly-wizard.jpg"
                  alt="Pequeño brujo adorable de KABALY"
                  width={88}
                  height={88}
                  className="relative w-16 h-16 sm:w-22 sm:h-22 rounded-full object-cover border-2 border-[#D4B46A] shadow-lg"
                />
                <span
                  className="auth-star absolute -top-1 left-0 text-xs text-[#D4B46A]"
                  style={{ animationDelay: '1.6s' }}
                >
                  ✦
                </span>
              </div>
            </div>
          </div>

          {/* Pilares discretos en escritorio */}
          <div className="hidden lg:grid grid-cols-3 gap-3 w-full max-w-md pt-2">
            {[
              { icon: 'live_tv', label: 'Directos en vivo' },
              { icon: 'auto_awesome', label: 'Reacciones Aura' },
              { icon: 'verified_user', label: 'Privacidad RGPD' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl px-3 py-2.5 border backdrop-blur-md flex flex-col items-center text-center gap-1"
                style={{
                  backgroundColor: 'var(--auth-card-bg)',
                  borderColor: 'var(--auth-card-border)',
                }}
              >
                <span className="material-symbols-outlined text-lg" style={{ color: 'var(--auth-amethyst)' }}>
                  {item.icon}
                </span>
                <span className="text-[11px] font-semibold" style={{ color: 'var(--auth-text)' }}>
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* COLUMNA FORMULARIO: TARJETA CRISTAL ESMERILADO */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto">
          <div
            className="auth-card-enter rounded-3xl p-6 sm:p-8 border backdrop-blur-2xl shadow-[0_20px_60px_rgba(48,38,60,0.12)]"
            style={{
              backgroundColor: 'var(--auth-card-bg)',
              borderColor: 'var(--auth-card-border)',
            }}
          >
            {/* Pestañas Iniciar Sesión / Crear Cuenta */}
            <div
              className="grid grid-cols-2 p-1 rounded-2xl mb-6"
              style={{ backgroundColor: 'var(--auth-pill-bg)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setErrorMessage('');
                  setSuccessMessage('');
                }}
                className="py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all"
                style={
                  activeTab === 'login'
                    ? {
                        backgroundColor: 'var(--auth-amethyst)',
                        color: '#FFFFFF',
                        boxShadow: '0 4px 14px rgba(121,82,157,0.32)',
                      }
                    : { color: 'var(--auth-text-muted)' }
                }
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setErrorMessage('');
                  setSuccessMessage('');
                }}
                className="py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all"
                style={
                  activeTab === 'register'
                    ? {
                        backgroundColor: 'var(--auth-amethyst)',
                        color: '#FFFFFF',
                        boxShadow: '0 4px 14px rgba(121,82,157,0.32)',
                      }
                    : { color: 'var(--auth-text-muted)' }
                }
              >
                Crear cuenta
              </button>
            </div>

            {/* Cuentas guardadas en este dispositivo */}
            {activeTab === 'login' && knownAccounts.length > 0 && (
              <div className="mb-4">
                <button
                  type="button"
                  onClick={() => setShowAccountSwitcher((v) => !v)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: 'var(--auth-input-bg)',
                    borderColor: 'var(--auth-input-border)',
                    color: 'var(--auth-text)',
                  }}
                >
                  <span className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-base" style={{ color: 'var(--auth-amethyst)' }}>
                      switch_account
                    </span>
                    <span>Cuentas en este dispositivo ({knownAccounts.length})</span>
                  </span>
                  <span className="material-symbols-outlined text-base">
                    {showAccountSwitcher ? 'expand_less' : 'expand_more'}
                  </span>
                </button>

                {showAccountSwitcher && (
                  <div
                    className="mt-2 space-y-1.5 p-2 rounded-2xl border"
                    style={{
                      backgroundColor: 'var(--auth-input-bg)',
                      borderColor: 'var(--auth-input-border)',
                    }}
                  >
                    {knownAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-black/5 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleSwitchToSavedAccount(acc)}
                          className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                        >
                          <img
                            src={acc.avatar}
                            alt={acc.name}
                            className="w-8 h-8 rounded-full object-cover border border-[#D4B46A]"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate" style={{ color: 'var(--auth-text)' }}>
                              {acc.name}
                            </p>
                            <p className="text-[11px] truncate" style={{ color: 'var(--auth-text-muted)' }}>
                              {acc.email}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            removeKnownAccount(acc.id);
                            setKnownAccounts(getKnownAccounts());
                          }}
                          className="p-1.5 rounded-lg opacity-60 hover:opacity-100"
                          style={{ color: 'var(--auth-text-muted)' }}
                          title="Quitar de este dispositivo"
                        >
                          <span className="material-symbols-outlined text-sm">close</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Mensajes de error / éxito */}
            {errorMessage && (
              <div className="mb-4 p-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-medium flex items-start gap-2">
                <span className="material-symbols-outlined text-base shrink-0 text-rose-600">error</span>
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div className="mb-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-medium flex items-start gap-2">
                <span className="material-symbols-outlined text-base shrink-0 text-emerald-600">check_circle</span>
                <span>{successMessage}</span>
              </div>
            )}

            {/* FORMULARIO LOGIN */}
            {activeTab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold block" style={{ color: 'var(--auth-text)' }}>
                    Correo electrónico o usuario
                  </label>
                  <div className="relative">
                    <span
                      className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-lg"
                      style={{ color: 'var(--auth-text-muted)' }}
                    >
                      mail
                    </span>
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.com o @usuario"
                      className="auth-input-field w-full rounded-xl pl-11 pr-4 py-3 text-sm border outline-none transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold" style={{ color: 'var(--auth-text)' }}>
                      Contraseña
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(email.includes('@') ? email : '');
                        setForgotStep('request');
                        setForgotError('');
                        setShowForgotModal(true);
                      }}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: 'var(--auth-amethyst)' }}
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  </div>
                  <div className="relative">
                    <span
                      className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-lg"
                      style={{ color: 'var(--auth-text-muted)' }}
                    >
                      lock
                    </span>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Tu contraseña"
                      className="auth-input-field w-full rounded-xl pl-11 pr-11 py-3 text-sm border outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg transition-transform active:scale-90"
                      style={{ color: 'var(--auth-text-muted)' }}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      <span className="material-symbols-outlined text-lg">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#79529D]"
                  />
                  <span style={{ color: 'var(--auth-text-muted)' }}>Mantener mi sesión iniciada en este dispositivo</span>
                </label>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="auth-btn-amethyst w-full py-3.5 rounded-2xl text-sm font-bold tracking-wide shadow-[0_10px_28px_rgba(121,82,157,0.34)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                  style={{ backgroundColor: '#79529D', color: '#FFFFFF' }}
                >
                  {isLoading ? (
                    <span>Conectando...</span>
                  ) : (
                    <>
                      <span>Entrar en KABALY</span>
                      <span className="text-[#F5E2B3]">✦</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              /* FORMULARIO REGISTRO */
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                      Nombre *
                    </label>
                    <input
                      type="text"
                      name="given-name"
                      autoComplete="given-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Tu nombre"
                      className="auth-input-field w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                      Apellidos
                    </label>
                    <input
                      type="text"
                      name="family-name"
                      autoComplete="family-name"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Opcional"
                      className="auth-input-field w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                    Correo electrónico *
                  </label>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="auth-input-field w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none transition-all"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                      Contraseña *
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        name="new-password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mín. 8 caracteres"
                        className="auth-input-field w-full rounded-xl pl-3.5 pr-10 py-2.5 text-sm border outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1"
                        style={{ color: 'var(--auth-text-muted)' }}
                      >
                        <span className="material-symbols-outlined text-base">
                          {showPassword ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                      Confirmar *
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repite contraseña"
                        className="auth-input-field w-full rounded-xl pl-3.5 pr-10 py-2.5 text-sm border outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1"
                        style={{ color: 'var(--auth-text-muted)' }}
                      >
                        <span className="material-symbols-outlined text-base">
                          {showConfirmPassword ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                      Perfil
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="auth-input-field w-full rounded-xl px-3 py-2.5 text-xs border outline-none"
                    >
                      <option value="cliente">Explorador / Usuario</option>
                      <option value="tarotista">Guía / Tarotista</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1" style={{ color: 'var(--auth-text)' }}>
                      Signo solar
                    </label>
                    <select
                      value={sunSign}
                      onChange={(e) => setSunSign(e.target.value)}
                      className="auth-input-field w-full rounded-xl px-3 py-2.5 text-xs border outline-none"
                    >
                      <option value="">Opcional</option>
                      {ZODIAC_SIGNS.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-start gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAgeVerified}
                      onChange={(e) => setIsAgeVerified(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#79529D]"
                    />
                    <span style={{ color: 'var(--auth-text-muted)' }}>Confirmo que soy mayor de 18 años.</span>
                  </label>
                  <label className="flex items-start gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#79529D]"
                    />
                    <span style={{ color: 'var(--auth-text-muted)' }}>
                      Acepto los{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegal?.('terms')}
                        className="underline font-semibold"
                        style={{ color: 'var(--auth-amethyst)' }}
                      >
                        Términos
                      </button>{' '}
                      y la{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegal?.('privacy')}
                        className="underline font-semibold"
                        style={{ color: 'var(--auth-amethyst)' }}
                      >
                        Política de Privacidad
                      </button>
                      .
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="auth-btn-amethyst w-full py-3.5 rounded-2xl text-sm font-bold tracking-wide shadow-[0_10px_28px_rgba(121,82,157,0.34)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-60"
                  style={{ backgroundColor: '#79529D', color: '#FFFFFF' }}
                >
                  {isLoading ? 'Creando tu cuenta...' : 'Crear cuenta en KABALY ✦'}
                </button>
              </form>
            )}

            {/* SEPARADOR */}
            <div className="my-5 flex items-center gap-3">
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--auth-card-border)' }} />
              <span
                className="text-[11px] font-semibold uppercase tracking-widest"
                style={{ color: 'var(--auth-text-muted)' }}
              >
                o continúa con
              </span>
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--auth-card-border)' }} />
            </div>

            {/* BOTONES OFICIALES GOOGLE Y APPLE */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleOAuthRedirect('google')}
                className="auth-btn-google w-full py-3 px-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2.5 shadow-sm hover:shadow-md active:scale-[0.98] transition-all"
                style={{ backgroundColor: '#FFFFFF', color: '#30263C', borderColor: 'rgba(48,38,60,0.16)' }}
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                <span>Google</span>
              </button>

              <button
                type="button"
                onClick={() => handleOAuthRedirect('apple')}
                className="auth-btn-apple w-full py-3 px-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2.5 shadow-sm hover:opacity-90 active:scale-[0.98] transition-all"
                style={{ backgroundColor: '#000000', color: '#FFFFFF', borderColor: '#000000' }}
              >
                <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                </svg>
                <span>Apple</span>
              </button>
            </div>

            {/* Explorar como invitado */}
            {onExploreAsGuest && (
              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={onExploreAsGuest}
                  className="text-xs font-bold hover:underline inline-flex items-center gap-1.5"
                  style={{ color: 'var(--auth-amethyst)' }}
                >
                  <span>Explorar KABALY como invitado</span>
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL DE RECUPERACIÓN DE CONTRASEÑA */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-md flex items-center justify-center p-4">
          <div
            className="auth-card-enter w-full max-w-md rounded-3xl p-6 sm:p-7 border shadow-2xl space-y-4"
            style={{
              backgroundColor: isDay ? '#FFFFFF' : '#1C112E',
              borderColor: 'var(--auth-card-border)',
              color: 'var(--auth-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-cinzel text-lg font-bold" style={{ color: 'var(--auth-text)' }}>
                Recuperar contraseña
              </h2>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="p-1.5 rounded-full hover:bg-black/5"
                style={{ color: 'var(--auth-text-muted)' }}
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            {forgotError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-medium">
                {forgotError}
              </div>
            )}

            {forgotStep === 'request' && (
              <form onSubmit={handleRequestPasswordReset} className="space-y-4">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--auth-text-muted)' }}>
                  Introduce el correo electrónico asociado a tu cuenta y te enviaremos un código seguro de recuperación.
                </p>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="auth-input-field w-full rounded-xl px-4 py-3 text-sm border outline-none"
                />
                <button
                  type="submit"
                  disabled={isResetting}
                  className="auth-btn-amethyst w-full py-3 rounded-2xl text-sm font-bold"
                  style={{ backgroundColor: '#79529D', color: '#FFFFFF' }}
                >
                  {isResetting ? 'Enviando...' : 'Enviar código de recuperación'}
                </button>
              </form>
            )}

            {forgotStep === 'reset' && (
              <form onSubmit={handleConfirmPasswordReset} className="space-y-3.5">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--auth-text-muted)' }}>
                  Introduce el código que has recibido en tu correo y elige tu nueva contraseña.
                </p>
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="Código o token de verificación"
                  className="auth-input-field w-full rounded-xl px-4 py-3 text-sm border outline-none"
                />
                <div className="relative">
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Nueva contraseña (mín. 8 caracteres)"
                    className="auth-input-field w-full rounded-xl pl-4 pr-11 py-3 text-sm border outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--auth-text-muted)' }}
                  >
                    <span className="material-symbols-outlined text-lg">
                      {showResetPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isResetting}
                  className="auth-btn-amethyst w-full py-3 rounded-2xl text-sm font-bold"
                  style={{ backgroundColor: '#79529D', color: '#FFFFFF' }}
                >
                  {isResetting ? 'Actualizando...' : 'Guardar nueva contraseña'}
                </button>
              </form>
            )}

            {forgotStep === 'done' && (
              <div className="text-center space-y-4 py-2">
                <span className="material-symbols-outlined text-4xl text-emerald-600">check_circle</span>
                <p className="text-sm font-semibold" style={{ color: 'var(--auth-text)' }}>
                  Tu contraseña se ha actualizado correctamente.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotModal(false);
                    setActiveTab('login');
                  }}
                  className="auth-btn-amethyst w-full py-3 rounded-2xl text-sm font-bold"
                  style={{ backgroundColor: '#79529D', color: '#FFFFFF' }}
                >
                  Volver a Iniciar sesión
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { 
  User, 
  TarotistaProfile, 
  Video, 
  LiveStream, 
  Consultation, 
  LedgerTransaction, 
  Review, 
  Report, 
  WithdrawalRequest, 
  CoinPackage, 
  Gift, 
  Category 
} from './types';

// Components
import { Navbar } from './components/Navbar';
import { BottomNav, MainTab } from './components/BottomNav';
import { FeedView } from './components/FeedView';
const LiveStreamView = React.lazy(() => import('./components/LiveStreamView').then((m) => ({ default: m.LiveStreamView })));
const TarotistaProfileView = React.lazy(() => import('./components/TarotistaProfileView').then((m) => ({ default: m.TarotistaProfileView })));
const ConsultationRoomView = React.lazy(() => import('./components/ConsultationRoomView').then((m) => ({ default: m.ConsultationRoomView })));
const WalletView = React.lazy(() => import('./components/WalletView').then((m) => ({ default: m.WalletView })));
const UserProfileView = React.lazy(() => import('./components/UserProfileView').then((m) => ({ default: m.UserProfileView })));
const AstraAiView = React.lazy(() => import('./components/AstraAiView').then((m) => ({ default: m.AstraAiView })));
const AdminPanel = React.lazy(() => import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel })));
import { AuthModal } from './components/AuthModal';
import { AuthView } from './components/AuthView';
import { FollowProvider } from './context/FollowContext';
const SpendingLimitsModal = React.lazy(() => import('./components/SpendingLimitsModal').then((m) => ({ default: m.SpendingLimitsModal })));
const BookConsultationModal = React.lazy(() => import('./components/BookConsultationModal').then((m) => ({ default: m.BookConsultationModal })));
const CreatePostModal = React.lazy(() => import('./components/CreatePostModal').then((m) => ({ default: m.CreatePostModal })));
const MessagesView = React.lazy(() => import('./components/MessagesView').then((m) => ({ default: m.MessagesView })));
import { NotificationsDrawer } from './components/NotificationsDrawer';
const PublicUserProfileView = React.lazy(() => import('./components/PublicUserProfileView').then((m) => ({ default: m.PublicUserProfileView })));
import { LegalModal, LegalTab } from './components/LegalModal';
import { SacredFlameIcon, CrystalBallIcon, AstralCompassIcon, SolomonStarIcon } from './components/EsotericIcons';
import { getSecureToken, initNativeShell, saveKnownAccount, saveSecureToken } from './utils/nativeBridge';
import { LiveStatusProvider } from './context/LiveStatusContext';
import { LiveAvatar } from './components/LiveAvatar';
import { realtimeClient } from './services/realtimeClient';

export const App: React.FC = () => {
  // App state
  const [tarotistaProfiles, setTarotistaProfiles] = useState<TarotistaProfile[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ledger, setLedger] = useState<LedgerTransaction[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [gifts, setGifts] = useState<Gift[]>([]);

  // Navigation & View state (Persistido en localStorage para que al recargar se quede abierto donde estabas)
  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('kabaly_active_tab') as MainTab | null;
      if (saved && ['feed', 'explore', 'live', 'messages', 'astra_ai', 'profile'].includes(saved)) {
        return saved;
      }
    }
    return 'feed';
  });
  const [autoOpenGoLive, setAutoOpenGoLive] = useState<boolean>(false);
  const [profileSubTab, setProfileSubTab] = useState<'publicaciones' | 'guardados' | 'estadisticas' | 'monedero' | 'consultas' | 'compras'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('kabaly_profile_subtab') as any;
      if (saved) return saved;
    }
    return 'publicaciones';
  });
  const [activeCategory, setActiveCategory] = useState<Category>('Para ti');
  const [selectedTarotistaId, setSelectedTarotistaId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('kabaly_selected_profile_id') || null;
    }
    return null;
  });
  const [activeConsultationId, setActiveConsultationId] = useState<string | null>(null);

  // Modo Día (predeterminado) / Modo Noche (opcional, persistido en localStorage)
  const [themeMode, setThemeMode] = useState<'night' | 'day'>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('kabaly_theme') === 'night' ? 'night' : 'day';
    }
    return 'day';
  });

  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('theme-day', themeMode === 'day');
      localStorage.setItem('kabaly_theme', themeMode);
    }
  }, [themeMode]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    initNativeShell(themeMode, (connected) => setIsOnline(connected)).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, [themeMode]);

  const handleToggleTheme = () => {
    setThemeMode((prev) => (prev === 'night' ? 'day' : 'night'));
  };

  // Authenticated User State (Restaurado sincrónicamente de localStorage para no cerrar sesión nunca al recargar)
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('kabaly_user');
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return null;
  });
  const [isGuestExploring, setIsGuestExploring] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('kabaly_guest_exploring') === '1';
    }
    return false;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('kabaly_active_tab', activeTab);
    }
  }, [activeTab]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('kabaly_profile_subtab', profileSubTab);
    }
  }, [profileSubTab]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (selectedTarotistaId) {
        localStorage.setItem('kabaly_selected_profile_id', selectedTarotistaId);
      } else {
        localStorage.removeItem('kabaly_selected_profile_id');
      }
    }
  }, [selectedTarotistaId]);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [showSpendingLimits, setShowSpendingLimits] = useState<boolean>(false);
  const [showCreatePostModal, setShowCreatePostModal] = useState<boolean>(false);
  const [bookingTarotista, setBookingTarotista] = useState<TarotistaProfile | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [exploreSubTab, setExploreSubTab] = useState<'todo' | 'videntes' | 'buscadores' | 'visiones' | 'hashtags'>('todo');
  const [socialSearchResults, setSocialSearchResults] = useState<{
    users: any[];
    tarotistas: TarotistaProfile[];
    posts: Video[];
    hashtags: { tag: string; count: number }[];
  }>({ users: [], tarotistas: [], posts: [], hashtags: [] });
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState<boolean>(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [initialChatUserId, setInitialChatUserId] = useState<string | null>(null);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState<number>(0);
  const [dailyCardRevealed, setDailyCardRevealed] = useState<boolean>(false);
  const [realtimeToast, setRealtimeToast] = useState<{ title: string; body: string } | null>(null);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<any>(null);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [cookieAccepted, setCookieAccepted] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('kabaly_cookies_accepted') === '1';
    }
    return false;
  });
  const [legalModal, setLegalModal] = useState<{ isOpen: boolean; tab: LegalTab }>({
    isOpen: false,
    tab: 'terms',
  });
  const [initialPostId, setInitialPostId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('post');
    }
    return null;
  });

  // Capturar evento PWA beforeinstallprompt
  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPwaPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Sincronización en tiempo real del estado de directos (Ably `kabaly:global` con fallback SSE)
  useEffect(() => {
    const unsubStart = realtimeClient.subscribeGlobal('live_stream_started', (data: any) => {
      if (data?.stream) {
        setLiveStreams((prev) => [
          data.stream,
          ...prev.filter((s) => s.id !== data.stream.id && s.tarotistaId !== data.stream.tarotistaId),
        ]);
      }
    });

    const unsubEnd = realtimeClient.subscribeGlobal('live_stream_ended', (data: any) => {
      if (data?.streamId) {
        setLiveStreams((prev) => prev.filter((s) => s.id !== data.streamId));
      }
    });

    return () => {
      unsubStart();
      unsubEnd();
    };
  }, []);

  // Conexión unificada en tiempo real (Ably `kabaly:user:*` + Notificaciones Push del Navegador)
  useEffect(() => {
    if (!currentUser?.id) return;
    realtimeClient.refreshAuth(currentUser.id);

    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }

    const unsubMsg = realtimeClient.subscribeUser(currentUser.id, 'new_message', (data: any) => {
      setUnreadMessagesCount((prev) => prev + 1);
      const title = `✦ Nuevo susurro de ${data?.senderName || 'un alma'}`;
      const body = data?.message?.content || 'Te ha enviado un mensaje privado.';
      setRealtimeToast({ title, body });
      setTimeout(() => setRealtimeToast(null), 4500);

      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        new Notification(title, { body, icon: '/icon-192.png' });
      }
    });

    const unsubNotif = realtimeClient.subscribeUser(currentUser.id, 'new_notification', (data: any) => {
      setUnreadNotificationsCount((prev) => prev + 1);
      const title = '✦ Eco del Cosmos';
      const body = data?.message || 'Nueva interacción en tu templo.';
      setRealtimeToast({ title, body });
      setTimeout(() => setRealtimeToast(null), 4500);

      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        new Notification(title, { body, icon: '/icon-192.png' });
      }
    });

    return () => {
      unsubMsg();
      unsubNotif();
    };
  }, [currentUser?.id]);

  // Load state from backend server (preserva sesión permanente: NUNCA cierra sesión por errores de red o reinicios 502/503)
  const fetchState = async () => {
    try {
      const savedToken = await getSecureToken();
      const res = await fetch('/api/state', {
        headers: savedToken ? { Authorization: `Bearer ${savedToken}` } : {},
      });
      if (!res.ok) {
        // Error temporal de red o reinicio del servidor: conservar sesión local intacta
        return;
      }
      const data = await res.json();

      if (data.currentUser) {
        setCurrentUser(data.currentUser);
        localStorage.setItem('kabaly_user', JSON.stringify(data.currentUser));
        saveKnownAccount(data.currentUser, savedToken || undefined);
      } else if (savedToken) {
        try {
          const restRes = await fetch('/api/auth/restore', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${savedToken}`,
            },
          });
          const restData = await restRes.json().catch(() => ({}));
          if (restRes.ok && restData.user) {
            if (restData.sessionToken) {
              await saveSecureToken(restData.sessionToken);
            }
            localStorage.setItem('kabaly_user', JSON.stringify(restData.user));
            setCurrentUser(restData.user);
            saveKnownAccount(restData.user, restData.sessionToken || savedToken);
          } else if (restRes.status === 401 || restRes.status === 403) {
            // Únicamente cerrar sesión si el servidor confirma explícitamente que fue revocada o expiró (401/403)
            await saveSecureToken(null);
            localStorage.removeItem('kabaly_user');
            setCurrentUser(null);
          }
        } catch {
          // Conservar sesión si la red cae momentáneamente
        }
      }

      setTarotistaProfiles(data.tarotistaProfiles || []);
      setVideos(data.videos || []);
      setLiveStreams(data.liveStreams || []);
      setConsultations(data.consultations || []);
      setReviews(data.reviews || []);
      setLedger(data.ledger || []);
      setReports(data.reports || []);
      setWithdrawals(data.withdrawals || []);
      setCoinPackages(data.coinPackages || []);
      setGifts(data.gifts || []);
    } catch (err) {
      console.error('Error fetching state:', err);
    }
  };

  useEffect(() => {
    fetchState();
    const handleReconnect = () => {
      if (navigator.onLine) {
        fetchState();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchState();
      }
    };
    window.addEventListener('online', handleReconnect);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleReconnect);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const handleAuthSuccess = async (user: User, sessionToken?: string) => {
    setCurrentUser(user);
    localStorage.setItem('kabaly_user', JSON.stringify(user));
    if (sessionToken) {
      await saveSecureToken(sessionToken);
    }
    saveKnownAccount(user, sessionToken);
    fetchState();
  };

  const handleLogout = async () => {
    try {
      const tok = await getSecureToken();
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
    } catch (e) {
      console.error(e);
    }
    await saveSecureToken(null);
    localStorage.removeItem('kabaly_user');
    localStorage.removeItem('kabaly_active_tab');
    localStorage.removeItem('kabaly_selected_profile_id');
    localStorage.removeItem('kabaly_guest_exploring');
    setCurrentUser(null);
    setIsGuestExploring(false);
    setSelectedTarotistaId(null);
    setActiveTab('feed');
  };

  // Video Actions
  const handleLikeVideo = async (videoId: string) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }

    try {
      const res = await fetch(`/api/videos/${videoId}/like`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setVideos(prev => prev.map(v => v.id === videoId ? { ...v, likes: data.likes, isLikedByCurrentUser: data.isLikedByCurrentUser } : v));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUnlockVideo = async (videoId: string) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }

    try {
      const res = await fetch(`/api/videos/${videoId}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
      } else if (data.error) {
        alert(data.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Stream Actions
  const handleSendGift = async (_streamId: string, _giftId: string) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    await fetchState();
  };

  const handleJoinQueue = async (streamId: string, durationMinutes: number, type: 'chat' | 'audio' | 'video') => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }

    try {
      const res = await fetch(`/api/streams/${streamId}/queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ durationMinutes, consultationType: type }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
        alert(`¡Añadido a la cola celestial en posición #${data.position}!`);
      } else if (data.error) {
        alert(data.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Consultation Actions
  const handleBookConsultation = async (type: 'chat' | 'audio' | 'video', durationMinutes: number) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    if (!bookingTarotista) return;

    try {
      const res = await fetch('/api/consultations/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tarotistaId: bookingTarotista.id,
          duration: durationMinutes,
          durationMinutes,
          type,
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
        setBookingTarotista(null);
        setSelectedTarotistaId(null);
        if (data.consultation?.id) {
          setActiveConsultationId(data.consultation.id);
        }
      } else if (data.error) {
        alert(data.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleTransitionStatus = async (consultationId: string, targetStatus: string, reason?: string) => {
    try {
      const res = await fetch(`/api/consultations/${consultationId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetStatus, reason }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmitReview = async (consultationId: string, rating: number, comment: string) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }

    try {
      const res = await fetch('/api/reviews/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consultationId, rating, comment }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
        alert('¡Gracias por tu reseña verificada!');
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Wallet Actions (Recarga de monedas bloqueada y protegida)
  const handleTopupCoins = async (packageId: string, paymentMethod: 'apple_pay' | 'stripe') => {
    try {
      const res = await fetch('/api/coins/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageId, paymentMethod }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'La pasarela de pago seguro aún no está disponible.');
      }
    } catch (err) {
      alert('La pasarela de pago seguro aún no está disponible.');
    }
  };

  const handleRequestWithdrawal = async (amountEur: number, vatNumber: string, bankIban: string) => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/tarotistas/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountEur, vatNumber, bankIban }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
        alert('Solicitud de retiro procesada correctamente.');
      } else if (data.error) {
        alert(data.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateProfile = async (updatedData: {
    name: string;
    handle: string;
    bio: string;
    avatar: string;
    coverImage: string;
    sunSign?: string;
    moonSign?: string;
    risingSign?: string;
    rulingArcana?: string;
    spiritualGift?: string;
    isPrivate?: boolean;
    gender?: string;
  }) => {
    if (!currentUser) return;
    try {
      const tok = await getSecureToken();
      const res = await fetch('/api/users/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify(updatedData),
      });
      const data = await res.json();
      if (data.success && data.user) {
        setCurrentUser(data.user);
        localStorage.setItem('kabaly_user', JSON.stringify(data.user));
        saveKnownAccount(data.user, tok || undefined);
        await fetchState();
        alert('Perfil e identidad astral actualizados correctamente.');
      } else if (data.error) {
        alert(data.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Admin Actions
  const handleApproveTarotista = async (profileId: string, approve: boolean) => {
    try {
      const res = await fetch('/api/admin/approve-tarotista', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId, approve }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleResolveDispute = async (consultationId: string, refundClient: boolean) => {
    try {
      const res = await fetch('/api/admin/resolve-dispute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consultationId, refundClient }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchState();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Búsqueda Global en Red Social (Usuarios, Videntes, Visiones y #Hashtags)
  useEffect(() => {
    if (activeTab !== 'explore') return;
    let isMounted = true;
    (async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setSocialSearchResults({
              users: data.users || [],
              tarotistas: data.tarotistas || [],
              posts: data.posts || [],
              hashtags: data.hashtags || [],
            });
          }
        }
      } catch (e) {
        console.error(e);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [activeTab, searchQuery]);

  const [selectedLiveStreamId, setSelectedLiveStreamId] = useState<string | null>(null);
  const activeStream =
    (selectedLiveStreamId && liveStreams.find((s) => s.id === selectedLiveStreamId)) ||
    liveStreams[0] ||
    null;

  // Contador de mensajes y notificaciones sin leer (Polling cada 10s cuando está autenticado)
  const fetchUnreadCount = async () => {
    if (!currentUser) {
      setUnreadMessagesCount(0);
      setUnreadNotificationsCount(0);
      return;
    }
    try {
      const [msgRes, notifRes] = await Promise.all([
        fetch('/api/unread-count'),
        fetch('/api/notifications'),
      ]);
      if (msgRes.ok) {
        const data = await msgRes.json();
        setUnreadMessagesCount(data.unreadCount || 0);
      }
      if (notifRes.ok) {
        const nData = await notifRes.json();
        setUnreadNotificationsCount(nData.unreadCount || 0);
      }
    } catch {
      // Silencioso
    }
  };

  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(() => {
      if (!document.hidden && currentUser) {
        fetchUnreadCount();
      }
    }, 10000);
    return () => clearInterval(interval);
  }, [currentUser]);

  // Conectar inicio de conversación desde perfiles
  const handleStartConversation = (targetUserId: string) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    setInitialChatUserId(targetUserId);
    setSelectedTarotistaId(null);
    setActiveTab('messages');
  };
  const activeConsultation = consultations.find(c => c.id === activeConsultationId);

  return (
    <FollowProvider currentUserId={currentUser?.id}>
    <LiveStatusProvider
      liveStreams={liveStreams}
      tarotistaProfiles={tarotistaProfiles}
      onOpenLiveStream={(stream) => {
        setSelectedLiveStreamId(stream.id);
        setSelectedTarotistaId(null);
        setActiveTab('live');
      }}
    >
    <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-[#7854A3] font-cinzel text-sm">Cargando KABALY ✦</div>}>
    <div className="min-h-screen bg-[#0B0911] text-[#F7E7C1] font-manrope selection:bg-[#D4AF37] selection:text-[#0B0911] relative overflow-x-hidden">
      {/* Top Navigation (oculta en modo inmersivo Directos o Estudio de Creación) */}
      {(currentUser || isGuestExploring) && !selectedTarotistaId && activeTab !== 'live' && !showCreatePostModal && (
        <Navbar
          activeCategory={activeCategory}
          onSelectCategory={(cat) => {
            setActiveCategory(cat);
            setActiveTab('feed');
            setSelectedTarotistaId(null);
          }}
          currentUser={currentUser}
          onOpenAuthModal={() => {
            setIsGuestExploring(false);
            setShowAuthModal(true);
          }}
          onLogout={handleLogout}
          onOpenWallet={() => {
            if (!currentUser) {
              setShowAuthModal(true);
              return;
            }
            setProfileSubTab('monedero');
            setActiveTab('profile');
            setSelectedTarotistaId(null);
          }}
          onOpenSearch={() => {
            setSelectedTarotistaId(null);
            setActiveTab('explore');
          }}
          onOpenAdmin={() => {
            if (currentUser?.role === 'admin') {
              setActiveTab('profile');
              setSelectedTarotistaId(null);
            }
          }}
          onOpenCreatePost={() => setShowCreatePostModal(true)}
          onOpenAstraAi={() => {
            setSelectedTarotistaId(null);
            setActiveTab('astra_ai');
          }}
          onOpenNotifications={() => {
            if (!currentUser) {
              setShowAuthModal(true);
              return;
            }
            setShowNotificationsDrawer(true);
          }}
          onOpenMessages={() => {
            if (!currentUser) {
              setShowAuthModal(true);
              return;
            }
            setSelectedTarotistaId(null);
            setActiveTab('messages');
          }}
          unreadMessagesCount={unreadMessagesCount}
          unreadNotificationsCount={unreadNotificationsCount}
          themeMode={themeMode}
          onToggleTheme={handleToggleTheme}
          onDownloadApp={() => {
            if (deferredPwaPrompt) {
              deferredPwaPrompt.prompt();
              deferredPwaPrompt.userChoice?.catch(() => {});
            } else {
              setShowDownloadModal(true);
            }
          }}
        />
      )}

      {/* Main Body Layout Container */}
      <div className={`${activeTab === 'live' ? 'p-0 max-w-none' : (currentUser || isGuestExploring) && !selectedTarotistaId ? 'pt-16 pb-16 px-2 sm:px-4 max-w-5xl' : selectedTarotistaId ? 'pt-3 pb-16 px-2 sm:px-4 max-w-5xl' : 'p-0 max-w-5xl'} mx-auto min-h-screen safe-area-pt safe-area-pb`}>
        {!isOnline && (
          <div className="mb-3 px-4 py-2.5 rounded-2xl bg-red-950/90 border border-red-500/50 text-red-200 text-xs font-semibold flex items-center justify-between gap-2 shadow-xl">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-base text-red-400">wifi_off</span>
              <span>Sin conexión a internet. Algunas funciones en tiempo real se reanudarán al reconectar.</span>
            </div>
            <button
              type="button"
              onClick={() => fetchState()}
              className="px-3 py-1 rounded-full bg-red-500/20 border border-red-400/40 text-white text-[11px] font-bold shrink-0"
            >
              Reintentar
            </button>
          </div>
        )}
        {/* VIEW 1: Active 1:1 Consultation Room */}
        {activeConsultation ? (
          <ConsultationRoomView
            consultation={activeConsultation}
            currentUser={currentUser || undefined}
            tarotistaProfiles={tarotistaProfiles}
            onTransitionStatus={handleTransitionStatus}
            onSubmitReview={handleSubmitReview}
            onClose={() => setActiveConsultationId(null)}
          />
        ) : selectedTarotistaId ? (
          /* VIEW 2: Universal Public Profile Detail (Clientes & Tarotistas) */
          <PublicUserProfileView
            userId={selectedTarotistaId}
            currentUser={currentUser}
            reviews={reviews}
            onBack={() => setSelectedTarotistaId(null)}
            onOpenAuthModal={() => setShowAuthModal(true)}
            onStartConversation={handleStartConversation}
            onBookConsultation={(tarotistaProfileId) => {
              if (!currentUser) {
                setShowAuthModal(true);
                return;
              }
              const tar = tarotistaProfiles.find(t => t.id === tarotistaProfileId || t.userId === tarotistaProfileId);
              if (tar) setBookingTarotista(tar);
            }}
            onLikeVideo={handleLikeVideo}
            onUnlockVideo={handleUnlockVideo}
          />
        ) : (
          /* VIEW 3: Main Tabs or Full Auth View */
          !currentUser && !isGuestExploring ? (
            <AuthView
              onAuthSuccess={(user, token) => {
                handleAuthSuccess(user, token);
              }}
              onExploreAsGuest={() => {
                localStorage.setItem('kabaly_guest_exploring', '1');
                setIsGuestExploring(true);
              }}
              themeMode={themeMode}
              onToggleTheme={handleToggleTheme}
              onOpenLegal={(tab) => setLegalModal({ isOpen: true, tab })}
            />
          ) : (
            <>
              {activeTab === 'feed' && (
                <FeedView
                  videos={videos}
                  currentUser={currentUser}
                  tarotistaProfiles={tarotistaProfiles}
                  activeCategory={activeCategory}
                  initialPostId={initialPostId}
                  onLikeVideo={handleLikeVideo}
                  onUnlockVideo={handleUnlockVideo}
                  onBookConsultation={(tarotistaId) => {
                    if (!currentUser) {
                      setShowAuthModal(true);
                      return;
                    }
                    const tar = tarotistaProfiles.find(t => t.id === tarotistaId || t.userId === tarotistaId);
                    if (tar) setBookingTarotista(tar);
                  }}
                  onViewTarotistaProfile={(tarotistaId) => setSelectedTarotistaId(tarotistaId)}
                  onOpenWallet={() => {
                    if (!currentUser) {
                      setShowAuthModal(true);
                      return;
                    }
                    setProfileSubTab('monedero');
                    setActiveTab('profile');
                  }}
                  onOpenAuthModal={() => setShowAuthModal(true)}
                  onOpenCreatePost={() => setShowCreatePostModal(true)}
                  onOpenLive={(autoGoLive) => {
                    setAutoOpenGoLive(!!autoGoLive);
                    setSelectedTarotistaId(null);
                    setActiveTab('live');
                  }}
                  onSelectHashtag={(tag) => {
                    setSearchQuery(tag);
                    setSelectedTarotistaId(null);
                    setActiveTab('explore');
                  }}
                />
              )}

            {activeTab === 'explore' && (
              <div className="space-y-6 max-w-3xl mx-auto pb-14">
                {/* Search Input */}
                <div className="bg-[#1A1026] border border-[#D4AF37]/35 rounded-full px-4 py-3 flex items-center gap-2.5 shadow-lg">
                  <AstralCompassIcon className="w-5 h-5 text-[#D4AF37]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar videntes, @usuarios, #hashtags, signos, tarot..."
                    className="bg-transparent flex-1 text-xs sm:text-sm text-[#F7E7C1] placeholder-[#A09BAE] outline-none"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="text-xs text-[#A09BAE] hover:text-white px-2"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Banner Interactivo: Carta del Día Colectiva + Frecuencia Astral */}
                {!searchQuery && (
                  <div className="bg-gradient-to-r from-[#1A1026] via-[#241438] to-[#120D1D] border border-[#D4AF37]/40 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl relative overflow-hidden">
                    <div className="space-y-1.5 text-center sm:text-left">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-[#D4AF37] flex items-center justify-center sm:justify-start gap-1">
                        ✦ Sincronicidad Colectiva de Hoy
                      </span>
                      <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#F7E7C1]">
                        {dailyCardRevealed ? '🎴 XVII · La Estrella (Renovación & Claridad)' : '🎴 Descubre el Arcano Colectivo del Día'}
                      </h3>
                      <p className="text-xs text-[#A09BAE] max-w-md leading-relaxed">
                        {dailyCardRevealed
                          ? 'La energía colectiva vibra hoy en Acuario y el elemento Aire: momento ideal para manifestar intenciones, sanar vínculos y escuchar tu intuición.'
                          : 'Toca la carta sagrada para sintonizar con la frecuencia astrológica que guía hoy a la comunidad de KABALY.'}
                      </p>
                    </div>
                    <button
                      onClick={() => setDailyCardRevealed(!dailyCardRevealed)}
                      className={`px-5 py-3 rounded-2xl border font-cinzel text-xs font-bold uppercase tracking-wider shrink-0 transition-all ${
                        dailyCardRevealed
                          ? 'bg-[#0B0911]/90 border-[#D4AF37] text-[#D4AF37] shadow-[0_0_20px_rgba(212,175,55,0.3)]'
                          : 'bg-gradient-to-r from-[#D4AF37] to-[#F7E7C1] text-[#0B0911] border-transparent hover:scale-105 gold-glow'
                      }`}
                    >
                      {dailyCardRevealed ? '✦ Carta Revelada' : '🔮 Revelar Carta'}
                    </button>
                  </div>
                )}

                {/* Carrusel de Videntes en Línea Ahora Mismo */}
                {!searchQuery && tarotistaProfiles.filter(t => t.availability === 'online').length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                        Videntes Conectados Ahora Mismo
                      </span>
                    </div>
                    <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
                      {tarotistaProfiles
                        .filter(t => t.availability === 'online')
                        .map((tar) => (
                          <div
                            key={tar.id}
                            onClick={() => setSelectedTarotistaId(tar.id)}
                            className="bg-[#120D1D]/90 border border-emerald-500/30 hover:border-[#D4AF37] rounded-2xl p-2.5 flex items-center gap-2.5 shrink-0 cursor-pointer transition-all"
                          >
                            <div className="relative">
                              <img src={tar.avatar} alt={tar.name} className="w-10 h-10 rounded-full object-cover border border-[#D4AF37]" />
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0B0911] absolute bottom-0 right-0" />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-[#F7E7C1]">{tar.name}</p>
                              <span className="text-[10px] text-[#D4AF37] font-semibold">{tar.pricePerMinCoins} 🪙/min</span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Trending Hashtags Pills */}
                {socialSearchResults.hashtags.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#D4AF37] shrink-0">
                      ✦ Tendencias:
                    </span>
                    {socialSearchResults.hashtags.slice(0, 10).map((h) => (
                      <button
                        key={h.tag}
                        onClick={() => setSearchQuery(h.tag)}
                        className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 border transition-all ${
                          searchQuery.toLowerCase() === h.tag.toLowerCase()
                            ? 'bg-[#D4AF37] text-[#0B0911] font-bold border-[#D4AF37]'
                            : 'bg-[#1A1026]/80 text-[#F7E7C1]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
                        }`}
                      >
                        {h.tag} <span className="opacity-60 text-[10px]">({h.count})</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Sub-tabs de Exploración Social */}
                <div className="flex border-b border-white/10 gap-2 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'todo', label: 'Todo el Cosmos' },
                    { id: 'videntes', label: `Videntes (${socialSearchResults.tarotistas.length})` },
                    { id: 'buscadores', label: `Comunidad (${socialSearchResults.users.length})` },
                    { id: 'visiones', label: `Visiones (${socialSearchResults.posts.length})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setExploreSubTab(t.id as any)}
                      className={`pb-2.5 px-3.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all shrink-0 ${
                        exploreSubTab === t.id
                          ? 'border-[#D4AF37] text-[#D4AF37]'
                          : 'border-transparent text-[#A09BAE] hover:text-[#F7E7C1]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Sección 1: Videntes Verificados */}
                {(exploreSubTab === 'todo' || exploreSubTab === 'videntes') && socialSearchResults.tarotistas.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="font-cinzel text-sm font-bold text-[#D4AF37] uppercase tracking-widest flex items-center gap-1.5">
                      <SolomonStarIcon className="w-4 h-4" />
                      <span>Videntes y Oráculos Verificados</span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {socialSearchResults.tarotistas.map((t) => (
                        <div
                          key={t.id}
                          onClick={() => setSelectedTarotistaId(t.id)}
                          className="glass-card p-4 rounded-3xl border border-[#D4AF37]/30 flex items-center gap-4 cursor-pointer hover:border-[#D4AF37] transition-all group"
                        >
                          <LiveAvatar
                            userId={t.userId || t.id}
                            src={t.avatar}
                            alt={t.professionalName}
                            sizeClass="w-16 h-16"
                            badgeSize="xs"
                            imgClassName="border-2 border-[#D4AF37] group-hover:scale-105 transition-transform"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="font-playfair font-bold text-sm text-[#F7E7C1] truncate">{t.professionalName}</h3>
                              {t.isVerified && (
                                <span className="material-symbols-outlined text-xs text-[#D4AF37] filled" title="Verificado">verified</span>
                              )}
                            </div>
                            <p className="text-[10px] text-[#D4AF37] truncate">{t.specialties.slice(0, 3).join(' • ')}</p>
                            <div className="flex items-center gap-2 mt-2 text-[10px] text-[#A7A7A7]">
                              <span className="flex items-center gap-0.5 text-[#D4AF37]">
                                ✦ {t.ratingAverage}
                              </span>
                              <span>({t.totalReviews} reseñas)</span>
                              <span className="ml-auto font-bold text-[#F7E7C1]">{t.pricePerMinCoins} Mon/min</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sección 2: Comunidad y Buscadores Astrales (Cualquier usuario) */}
                {(exploreSubTab === 'todo' || exploreSubTab === 'buscadores') && socialSearchResults.users.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="font-cinzel text-sm font-bold text-[#F7E7C1] uppercase tracking-widest flex items-center gap-1.5">
                      <span>✦ Almas y Buscadores de la Comunidad</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {socialSearchResults.users.map((u) => (
                        <div
                          key={u.id}
                          onClick={() => setSelectedTarotistaId(u.id)}
                          className="bg-[#120D1D]/90 p-3.5 rounded-2xl border border-white/10 hover:border-[#D4AF37]/50 flex items-center gap-3 cursor-pointer transition-all"
                        >
                          <LiveAvatar
                            userId={u.id}
                            src={u.avatar}
                            alt={u.name}
                            sizeClass="w-12 h-12"
                            badgeSize="xs"
                            imgClassName="border border-[#D4AF37]/50"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-bold text-[#F7E7C1] truncate">{u.name}</p>
                              <span className="text-[10px] text-[#D4AF37] font-mono truncate">{u.handle}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-[#A09BAE]">
                              {u.sunSign && <span className="text-[#D4AF37]">☉ {u.sunSign}</span>}
                              {u.rulingArcana && <span>• 🎴 {u.rulingArcana}</span>}
                              <span className="ml-auto text-[10px] text-[#F7E7C1]/60">{u.followersCount} seg.</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sección 3: Visiones (Posts & Reels) */}
                {(exploreSubTab === 'todo' || exploreSubTab === 'visiones') && socialSearchResults.posts.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="font-cinzel text-sm font-bold text-[#D4AF37] uppercase tracking-widest">
                      ✦ Visiones y Publicaciones Recientes
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {socialSearchResults.posts.map((post) => (
                        <div
                          key={post.id}
                          onClick={() => setSelectedTarotistaId(post.tarotistaId)}
                          className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#120D1D] border border-white/10 hover:border-[#D4AF37] cursor-pointer group"
                        >
                          {post.mediaType === 'image' ? (
                            <img src={post.videoUrl || post.thumbnailUrl} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                          ) : (
                            <video src={post.videoUrl} poster={post.thumbnailUrl} muted playsInline className="w-full h-full object-cover" />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                          <div className="absolute bottom-2 left-2.5 right-2.5">
                            <p className="text-[11px] font-bold text-[#F7E7C1] line-clamp-1">{post.title}</p>
                            <div className="flex items-center justify-between text-[10px] text-[#D4AF37] mt-0.5">
                              <span className="truncate">{post.tarotistaName}</span>
                              <span className="flex items-center gap-0.5 shrink-0">
                                <SacredFlameIcon className="w-3 h-3" filled />
                                {post.likes}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'live' && (
              <LiveStreamView
                stream={activeStream}
                liveStreams={liveStreams}
                autoOpenGoLive={autoOpenGoLive}
                onClearAutoOpenGoLive={() => setAutoOpenGoLive(false)}
                currentUser={currentUser || {
                  id: 'anon',
                  name: 'Invitado',
                  email: '',
                  role: 'cliente',
                  avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=200',
                  coinsBalance: 0,
                  isAgeVerified: false,
                  spentToday: 0,
                  spentThisWeek: 0,
                  createdAt: '',
                }}
                tarotistaProfiles={tarotistaProfiles}
                gifts={gifts}
                onSendGift={handleSendGift}
                onJoinQueue={handleJoinQueue}
                onViewProfile={(uid) => setSelectedTarotistaId(uid)}
                onOpenAuthModal={() => setShowAuthModal(true)}
                onStreamStarted={() => fetchState()}
                onStreamEnded={() => fetchState()}
                onClose={() => setActiveTab('feed')}
                onBookConsultation={(tarotistaId) => {
                  if (!currentUser) {
                    setShowAuthModal(true);
                    return;
                  }
                  const tar = tarotistaProfiles.find(t => t.id === tarotistaId || t.userId === tarotistaId);
                  if (tar) setBookingTarotista(tar);
                }}
                onOpenWallet={() => {
                  if (!currentUser) {
                    setShowAuthModal(true);
                    return;
                  }
                  setProfileSubTab('monedero');
                  setActiveTab('profile');
                }}
              />
            )}

            {activeTab === 'astra_ai' && (
              <AstraAiView
                currentUser={currentUser || {
                  id: 'anon',
                  name: 'Invitado',
                  email: '',
                  role: 'cliente',
                  avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=200',
                  coinsBalance: 0,
                  isAgeVerified: false,
                  spentToday: 0,
                  spentThisWeek: 0,
                  createdAt: '',
                }}
                tarotistaProfiles={tarotistaProfiles}
                onViewProfile={(id) => setSelectedTarotistaId(id)}
                onBookConsultation={(id) => {
                  if (!currentUser) {
                    setShowAuthModal(true);
                    return;
                  }
                  const tar = tarotistaProfiles.find(t => t.id === id);
                  if (tar) setBookingTarotista(tar);
                }}
              />
            )}

            {activeTab === 'messages' && (
              currentUser ? (
                <MessagesView
                  currentUser={currentUser}
                  initialTargetUserId={initialChatUserId}
                  onClearInitialTargetUser={() => setInitialChatUserId(null)}
                  onOpenProfile={(uid) => {
                    setSelectedTarotistaId(uid);
                  }}
                  onBookConsultation={(tarotistaUserId) => {
                    const tar = tarotistaProfiles.find(t => t.id === tarotistaUserId || t.userId === tarotistaUserId);
                    if (tar) setBookingTarotista(tar);
                    else setSelectedTarotistaId(tarotistaUserId);
                  }}
                  onOpenPost={(postId) => {
                    setInitialPostId(postId);
                    setActiveTab('feed');
                  }}
                />
              ) : (
                <div className="glass-card max-w-md mx-auto p-8 rounded-3xl border border-[#D4AF37]/30 text-center space-y-4 my-12">
                  <span className="material-symbols-outlined text-5xl text-[#D4AF37] gold-glow">forum</span>
                  <h3 className="font-cinzel text-xl font-bold text-[#F7E7C1]">Mensajería Privada</h3>
                  <p className="text-xs text-[#A09BAE] leading-relaxed">
                    Inicia sesión o crea tu cuenta para conectar de forma privada y segura con tarotistas y usuarios de KABALY.
                  </p>
                  <button
                    onClick={() => setShowAuthModal(true)}
                    className="w-full bg-[#D4AF37] text-[#0B0911] font-bold py-3 rounded-full text-xs uppercase tracking-wider gold-glow hover:scale-105 transition-all"
                  >
                    Acceder o Registrarse
                  </button>
                </div>
              )
            )}

            {activeTab === 'profile' && (
              currentUser ? (
                currentUser.role === 'admin' ? (
                  <AdminPanel
                    tarotistaProfiles={tarotistaProfiles}
                    consultations={consultations}
                    ledger={ledger}
                    reports={reports}
                    withdrawals={withdrawals}
                    onApproveTarotista={handleApproveTarotista}
                    onResolveDispute={handleResolveDispute}
                    onBack={() => setActiveTab('feed')}
                  />
                ) : (
                  <UserProfileView
                    currentUser={currentUser}
                    tarotistaProfiles={tarotistaProfiles}
                    videos={videos}
                    consultations={consultations}
                    initialSubTab={profileSubTab}
                    onSwitchUserRole={() => {}}
                    onOpenAdmin={() => {}}
                    onOpenWallet={() => setProfileSubTab('monedero')}
                    onOpenLimitsModal={() => setShowSpendingLimits(true)}
                    onUpdateProfile={handleUpdateProfile}
                    onRefreshUser={fetchState}
                    onLogout={handleLogout}
                    onUserUpdated={(updated) => {
                      setCurrentUser(updated);
                      localStorage.setItem('kabaly_user', JSON.stringify(updated));
                    }}
                    onOpenLegal={(tab) => setLegalModal({ isOpen: true, tab })}
                    themeMode={themeMode}
                    onToggleTheme={handleToggleTheme}
                    onCreatePost={async () => {}}
                    onSelectConsultation={(id) => setActiveConsultationId(id)}
                    onViewPublicProfile={(uid) => setSelectedTarotistaId(uid)}
                    onSelectVideo={(id) => {
                      const v = videos.find(x => x.id === id);
                      if (v) {
                        setActiveCategory(v.category);
                        setActiveTab('feed');
                      }
                    }}
                  />
                )
              ) : (
                <div className="glass-card max-w-md mx-auto p-8 rounded-3xl border border-[#D4AF37]/30 text-center space-y-4 my-12">
                  <span className="material-symbols-outlined text-5xl text-[#D4AF37] gold-glow">lock</span>
                  <h3 className="font-cinzel text-xl font-bold text-[#F7E7C1]">Acceso a Perfil y Monedero</h3>
                  <p className="text-xs text-[#A7A7A7] leading-relaxed">
                    Inicia sesión o crea tu cuenta para acceder a tus consultas privadas, historial de saldo, recargas y configuración personal.
                  </p>
                  <button
                    onClick={() => setShowAuthModal(true)}
                    className="w-full bg-[#D4AF37] text-[#0B0911] font-bold py-3 rounded-full text-xs uppercase tracking-wider gold-glow hover:scale-105 transition-all"
                  >
                    Iniciar Sesión o Registrarse
                  </button>
                </div>
              )
            )}
          </>
          )
        )}
      </div>

      {/* Bottom Navigation (oculta en modo inmersivo Directos o Estudio de Creación) */}
      {(currentUser || isGuestExploring) && activeTab !== 'live' && !showCreatePostModal && (
        <BottomNav
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if ((tab === 'profile' || tab === 'messages') && !currentUser) {
              setIsGuestExploring(false);
              setShowAuthModal(true);
              return;
            }
            setSelectedTarotistaId(null);
            setActiveConsultationId(null);
            setActiveTab(tab);
          }}
          hasActiveLiveStream={!!activeStream}
          unreadMessagesCount={unreadMessagesCount}
          onOpenCreatePost={() => {
            if (!currentUser) {
              setShowAuthModal(true);
              return;
            }
            setShowCreatePostModal(true);
          }}
          currentUserAvatar={currentUser?.avatar}
        />
      )}

      {/* Modal: Autenticación Real (Login / Registro) */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Modal: Límites de Gasto Responsable */}
      {showSpendingLimits && currentUser && (
        <SpendingLimitsModal
          currentUser={currentUser}
          onClose={() => setShowSpendingLimits(false)}
          onSaveLimits={async () => {
            setShowSpendingLimits(false);
            await fetchState();
          }}
        />
      )}

      {/* Modal: Reservar Consulta 1:1 */}
      {bookingTarotista && (
        <BookConsultationModal
          tarotista={bookingTarotista}
          currentUser={currentUser || {
            id: 'anon',
            name: 'Invitado',
            email: '',
            role: 'cliente',
            avatar: '',
            coinsBalance: 0,
            isAgeVerified: false,
            spentToday: 0,
            spentThisWeek: 0,
            createdAt: '',
          }}
          onClose={() => setBookingTarotista(null)}
          onConfirmBooking={handleBookConsultation}
          onOpenWallet={() => {
            setBookingTarotista(null);
            if (!currentUser) {
              setShowAuthModal(true);
              return;
            }
            setProfileSubTab('monedero');
            setActiveTab('profile');
          }}
        />
      )}

      {/* Modal: Crear Publicación / Reel / Historia / LIVE con Cámara Selfie & Trasera */}
      <CreatePostModal
        isOpen={showCreatePostModal}
        onClose={() => setShowCreatePostModal(false)}
        onPostCreated={() => {
          setShowCreatePostModal(false);
          fetchState();
        }}
        onStoryCreated={() => {
          fetchState();
          setActiveTab('feed');
        }}
        onStartLive={() => {
          setShowCreatePostModal(false);
          setAutoOpenGoLive(true);
          setSelectedTarotistaId(null);
          setActiveTab('live');
        }}
      />

      {/* Drawer: Ecos del Cosmos (Centro de Notificaciones) */}
      <NotificationsDrawer
        isOpen={showNotificationsDrawer}
        onClose={() => {
          setShowNotificationsDrawer(false);
          fetchUnreadCount();
        }}
        onOpenUserProfile={(uid) => {
          setShowNotificationsDrawer(false);
          setSelectedTarotistaId(uid);
        }}
        onOpenPost={(postId) => {
          setShowNotificationsDrawer(false);
          const v = videos.find(x => x.id === postId);
          if (v) {
            setSelectedTarotistaId(v.tarotistaId);
          }
        }}
      />

      {/* Toast en Tiempo Real (SSE) */}
      {realtimeToast && (
        <div
          onClick={() => {
            setRealtimeToast(null);
            setActiveTab('messages');
          }}
          className="fixed top-16 right-4 z-50 max-w-xs bg-[#160B24]/95 backdrop-blur-xl border border-[#E5B54F] rounded-2xl p-3.5 shadow-[0_10px_35px_rgba(0,0,0,0.8)] cursor-pointer animate-fade-in"
        >
          <p className="text-xs font-bold text-[#E5B54F]">{realtimeToast.title}</p>
          <p className="text-xs text-[#F7E7C1] line-clamp-2 mt-0.5">{realtimeToast.body}</p>
        </div>
      )}

      {/* Botón Flotante Instalar App Móvil (PWA) */}
      {deferredPwaPrompt && (
        <div className="fixed bottom-16 right-4 z-40">
          <button
            onClick={async () => {
              deferredPwaPrompt.prompt();
              await deferredPwaPrompt.userChoice;
              setDeferredPwaPrompt(null);
            }}
            className="gold-gradient-btn px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-xl"
          >
            <span className="material-symbols-outlined text-sm">install_mobile</span>
            <span>Instalar App KABALY</span>
          </button>
        </div>
      )}

      {/* Banner de Cookies, RGPD y Enlaces Legales (+18) */}
      {!cookieAccepted && (
        <div className="fixed bottom-14 left-0 right-0 z-40 p-3 flex justify-center pointer-events-none">
          <div className="pointer-events-auto max-w-xl w-full bg-[#140B22]/95 backdrop-blur-xl border border-[#E5B54F]/35 rounded-2xl p-3.5 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-[11px] text-[#D8CEF0] leading-snug text-center sm:text-left">
              <span>✦ KABALY (+18) utiliza cookies técnicas de sesión seguras (RGPD). Consulta nuestras </span>
              <button
                onClick={() => setLegalModal({ isOpen: true, tab: 'terms' })}
                className="text-[#E5B54F] underline font-semibold hover:text-white"
              >
                Condiciones
              </button>
              <span> y </span>
              <button
                onClick={() => setLegalModal({ isOpen: true, tab: 'privacy' })}
                className="text-[#E5B54F] underline font-semibold hover:text-white"
              >
                Privacidad
              </button>
              <span>.</span>
            </div>
            <button
              onClick={() => {
                localStorage.setItem('kabaly_cookies_accepted', '1');
                setCookieAccepted(true);
              }}
              className="gold-gradient-btn px-4 py-1.5 rounded-full text-xs font-bold shrink-0"
            >
              Aceptar ✦
            </button>
          </div>
        </div>
      )}

      {/* Modal Legal (+18, RGPD, Cookies) */}
      <LegalModal
        isOpen={legalModal.isOpen}
        initialTab={legalModal.tab}
        onClose={() => setLegalModal({ ...legalModal, isOpen: false })}
      />

      {/* Modal Descargar App KABALY */}
      {showDownloadModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="mystic-card rounded-3xl p-6 max-w-sm w-full border border-[#E5B54F]/40 text-center space-y-4 shadow-2xl">
            <img
              src="/icon-192.png"
              alt="KABALY App"
              className="w-20 h-20 rounded-2xl mx-auto shadow-lg border border-[#E5B54F]/50"
            />
            <div>
              <h3 className="font-cinzel text-lg font-bold text-[#F7E7C1]">Descargar App KABALY</h3>
              <p className="text-xs text-[#A09BAE] mt-1">
                Lleva KABALY en tu iPhone, iPad, Android u ordenador con sincronización automática.
              </p>
            </div>
            <div className="text-left space-y-2.5 text-xs bg-[#160B24] p-3.5 rounded-2xl border border-white/10">
              <p><strong className="text-[#E5B54F]">📱 iPhone y iPad (Safari):</strong> Pulsa el botón <strong>Compartir</strong> (cuadrado con flecha hacia arriba) y elige <strong>"Añadir a pantalla de inicio"</strong>.</p>
              <p><strong className="text-[#E5B54F]">🤖 Android / Chrome / Edge:</strong> Pulsa el menú <strong>⋮</strong> del navegador y selecciona <strong>"Instalar aplicación"</strong>.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowDownloadModal(false)}
              className="gold-gradient-btn w-full py-2.5 rounded-full text-xs font-bold"
            >
              Entendido ✦
            </button>
          </div>
        </div>
      )}
    </div>
    </React.Suspense>
    </LiveStatusProvider>
    </FollowProvider>
  );
};

export default App;

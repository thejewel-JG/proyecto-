import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { LiveStream, User, Gift, GiftEvent, ChatMessage, TarotistaProfile } from '../types';
import { getSecureToken } from '../utils/nativeBridge';
import { useFollow } from '../context/FollowContext';
import { PixiCosmicOverlay } from './PixiCosmicOverlay';
import { LottieGiftPlayer } from './LottieGiftPlayer';
import { playLiveStartBell, playMysticChime, playLikePop } from '../utils/soundEffects';
import { realtimeClient } from '../services/realtimeClient';

const LIVE_ARCANA_DECK = [
  { name: 'XVII · La Estrella', meaning: 'Renovación espiritual, fe, sanación y bendición astral en tu camino ✨' },
  { name: 'XIX · El Sol', meaning: 'Triunfo, plenitud, claridad absoluta y éxito iluminado por la luz solar ☀️' },
  { name: 'XVIII · La Luna', meaning: 'Intuición profunda, revelación de secretos ocultos y poder psíquico 🌙' },
  { name: 'X · La Rueda de la Fortuna', meaning: 'Giro favorable del destino, sincronicidad y apertura de ciclos 🎡' },
  { name: 'I · El Mago', meaning: 'Manifestación consciente, dominio de los elementos y nuevo inicio 🔮' },
  { name: 'II · La Sacerdotisa', meaning: 'Sabiduría interior, misterio sagrado y conexión con el velo astral 📜' },
  { name: 'VI · Los Enamorados', meaning: 'Alianza de almas, armonía afectiva y decisión guiada por el corazón 💜' },
  { name: 'XXI · El Mundo', meaning: 'Realización total, culminación gloriosa y plenitud cósmica 🌍' },
];

const AURA_FILTERS: { id: string; label: string; css: string }[] = [
  { id: 'natural', label: 'Natural', css: '' },
  { id: 'oro', label: 'Oro Solar', css: 'sepia(0.35) saturate(1.6) contrast(1.08) brightness(1.05)' },
  { id: 'amatista', label: 'Amatista', css: 'hue-rotate(25deg) saturate(1.4) contrast(1.1)' },
  { id: 'luna', label: 'Plenilunio', css: 'contrast(1.15) brightness(1.08) saturate(0.85)' },
];

interface LiveStreamViewProps {
  stream: LiveStream | null | undefined;
  liveStreams?: LiveStream[];
  currentUser: User;
  tarotistaProfiles: TarotistaProfile[];
  gifts: Gift[];
  autoOpenGoLive?: boolean;
  onClearAutoOpenGoLive?: () => void;
  onSendGift: (streamId: string, giftId: string) => void;
  onJoinQueue: (streamId: string, durationMinutes: number, type: 'chat' | 'audio' | 'video') => void;
  onBookConsultation?: (tarotistaId: string) => void;
  onOpenWallet: () => void;
  onOpenAuthModal?: () => void;
  onCallNextQueueUser?: (streamId: string) => void;
  onViewProfile?: (userId: string) => void;
  onStreamStarted?: (newStream: LiveStream) => void;
  onStreamEnded?: (streamId: string) => void;
  onClose?: () => void;
}

export const LiveStreamView: React.FC<LiveStreamViewProps> = ({
  stream,
  liveStreams = [],
  currentUser,
  tarotistaProfiles,
  gifts,
  autoOpenGoLive,
  onClearAutoOpenGoLive,
  onSendGift,
  onJoinQueue,
  onBookConsultation,
  onOpenWallet,
  onOpenAuthModal,
  onCallNextQueueUser,
  onViewProfile,
  onStreamStarted,
  onStreamEnded,
  onClose,
}) => {
  const [hideOverlays, setHideOverlays] = useState(false);
  const [tapTapBurst, setTapTapBurst] = useState(false);
  const [activeStream, setActiveStream] = useState<LiveStream | null>(stream || null);
  const [allStreams, setAllStreams] = useState<LiveStream[]>(liveStreams.length > 0 ? liveStreams : stream ? [stream] : []);
  const [showGiftDrawer, setShowGiftDrawer] = useState(false);
  const [confirmingGift, setConfirmingGift] = useState<Gift | null>(null);
  const [isSendingGift, setIsSendingGift] = useState(false);
  const [giftCatalog, setGiftCatalog] = useState<Gift[]>(gifts || []);
  const [processedEvents] = useState<Set<string>>(() => new Set());
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const { isFollowing, isLoadingFollow, ensureRelationship, toggleFollow } = useFollow();
  const [liveFlamesCount, setLiveFlamesCount] = useState(0);
  const [flameBurst, setFlameBurst] = useState(false);

  // TikTok LIVE Studio & Broadcaster States
  const [showGoLiveModal, setShowGoLiveModal] = useState(false);
  const [liveTitle, setLiveTitle] = useState('Tirada Abierta de Tarot & Respuestas en Vivo ✨');
  const [liveCategory, setLiveCategory] = useState('Tarot');
  const [useCameraMode, setUseCameraMode] = useState(true);
  const [auraFilter, setAuraFilter] = useState<string>('natural');
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isStartingBroadcast, setIsStartingBroadcast] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [broadcastSeconds, setBroadcastSeconds] = useState(0);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [activeDrawnCard, setActiveDrawnCard] = useState<{
    cardName: string;
    cardMeaning: string;
    hostName: string;
  } | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const livekitRoomRef = useRef<Room | null>(null);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [livekitConnected, setLivekitConnected] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [confirmEndBroadcast, setConfirmEndBroadcast] = useState(false);
  const [streamEndedNotice, setStreamEndedNotice] = useState<string | null>(null);

  // Sistema de Reacciones «Aura» (Tap Tap) y Like tradicional independiente
  const [auraTotalCount, setAuraTotalCount] = useState(0);
  const [auraCombo, setAuraCombo] = useState(0);
  const [auraParticles, setAuraParticles] = useState<
    { id: number; x: number; y: number; dx: number; color: string; size: number }[]
  >([]);
  const [streamLikesCount, setStreamLikesCount] = useState(0);
  const [hasLikedStream, setHasLikedStream] = useState(false);
  const [isTogglingLike, setIsTogglingLike] = useState(false);

  const pendingAuraRef = useRef(0);
  const auraFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapTsRef = useRef(0);
  const lastComboTapTsRef = useRef(0);
  const auraComboRef = useRef(0);
  const auraComboResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentBatchIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isBroadcasting) {
      setActiveStream(stream || null);
    }
  }, [stream, isBroadcasting]);

  useEffect(() => {
    setAllStreams(liveStreams.length > 0 ? liveStreams : stream ? [stream] : []);
  }, [liveStreams, stream]);

  useEffect(() => {
    if (autoOpenGoLive) {
      handleOpenGoLiveStudio();
      onClearAutoOpenGoLive?.();
    }
  }, [autoOpenGoLive]);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [activeGiftAnim, setActiveGiftAnim] = useState<GiftEvent | null>(null);

  // Detectar preferencia de movimiento reducido
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Cargar catálogo de regalos oficial desde el servidor
  useEffect(() => {
    fetch('/api/gifts')
      .then(res => res.json())
      .then(data => {
        if (data.gifts && Array.isArray(data.gifts)) {
          setGiftCatalog(data.gifts);
        }
      })
      .catch(() => {});
  }, []);

  const currentStream = activeStream || stream;

  // Cronómetro de emisión en directo + latido de presencia y limpieza al cerrar pestaña
  useEffect(() => {
    if (!isBroadcasting || !currentStream?.id) {
      setBroadcastSeconds(0);
      return;
    }
    const streamId = currentStream.id;
    const timer = setInterval(() => {
      setBroadcastSeconds((s) => s + 1);
    }, 1000);

    const sendHeartbeat = async () => {
      const tok = await getSecureToken();
      fetch(`/api/streams/${encodeURIComponent(streamId)}/heartbeat`, {
        method: 'POST',
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      }).catch(() => {});
    };
    sendHeartbeat();
    const hbInterval = setInterval(sendHeartbeat, 15000);

    const handleUnload = () => {
      fetch(`/api/streams/${encodeURIComponent(streamId)}/end`, {
        method: 'POST',
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(timer);
      clearInterval(hbInterval);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [isBroadcasting, currentStream?.id]);

  // Vincular stream de cámara WebRTC al elemento <video> activo y asegurar reproducción
  useEffect(() => {
    const streamToAttach = mediaStream || localStreamRef.current;
    if (!streamToAttach) return;

    if (previewVideoRef.current && previewVideoRef.current.srcObject !== streamToAttach) {
      previewVideoRef.current.srcObject = streamToAttach;
      previewVideoRef.current.play().catch(() => {});
    }
    if (liveVideoRef.current && liveVideoRef.current.srcObject !== streamToAttach) {
      liveVideoRef.current.srcObject = streamToAttach;
      liveVideoRef.current.play().catch(() => {});
    }
  }, [mediaStream, showGoLiveModal, isBroadcasting, useCameraMode, isCameraOff]);

  const attachPreviewVideoRef = useCallback((el: HTMLVideoElement | null) => {
    previewVideoRef.current = el;
    const s = localStreamRef.current;
    if (el && s) {
      el.muted = true;
      el.playsInline = true;
      el.setAttribute('webkit-playsinline', 'true');
      if (el.srcObject !== s) {
        el.srcObject = s;
      }
      el.play().catch(() => {});
    }
  }, []);

  const attachLiveVideoRef = useCallback((el: HTMLVideoElement | null) => {
    liveVideoRef.current = el;
    const s = localStreamRef.current;
    if (el && s) {
      el.muted = true;
      el.playsInline = true;
      el.setAttribute('webkit-playsinline', 'true');
      if (el.srcObject !== s) {
        el.srcObject = s;
      }
      el.play().catch(() => {});
    }
  }, []);

  const disconnectLiveKit = useCallback(() => {
    if (livekitRoomRef.current) {
      try {
        livekitRoomRef.current.disconnect();
      } catch {}
      livekitRoomRef.current = null;
    }
    if (remoteAudioRef.current) {
      try {
        remoteAudioRef.current.pause();
        remoteAudioRef.current.srcObject = null;
      } catch {}
    }
    if (remoteVideoRef.current) {
      try {
        remoteVideoRef.current.srcObject = null;
      } catch {}
    }
    setHasRemoteVideo(false);
    setLivekitConnected(false);
    setAudioPlaybackBlocked(false);
    setIsReconnecting(false);
  }, []);

  const handleUnlockAudio = useCallback(async () => {
    try {
      if (livekitRoomRef.current) {
        await livekitRoomRef.current.startAudio();
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = false;
        remoteAudioRef.current.volume = 1;
        await remoteAudioRef.current.play();
      }
      setAudioPlaybackBlocked(false);
    } catch {
      setAudioPlaybackBlocked(true);
    }
  }, []);

  const connectLiveKitRoom = useCallback(
    async (streamId: string, asHost: boolean) => {
      try {
        disconnectLiveKit();
        const tok = await getSecureToken();
        const res = await fetch(`/api/streams/${encodeURIComponent(streamId)}/livekit-token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
          },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.token || !data.url) return;

        const room = new Room({ adaptiveStream: false, dynacast: true });
        livekitRoomRef.current = room;

        const attachTrack = (track: any) => {
          if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
            const vEl = remoteVideoRef.current;
            vEl.muted = true;
            vEl.playsInline = true;
            vEl.setAttribute('webkit-playsinline', 'true');
            track.detach(vEl);
            track.attach(vEl);
            setHasRemoteVideo(true);
            vEl.play().catch(() => {});
          } else if (track.kind === Track.Kind.Audio && remoteAudioRef.current) {
            track.detach(remoteAudioRef.current);
            track.attach(remoteAudioRef.current);
            remoteAudioRef.current.muted = false;
            remoteAudioRef.current.volume = 1;
            remoteAudioRef.current.play().catch(() => {
              setAudioPlaybackBlocked(true);
            });
          }
        };

        room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
          if (participant.isLocal) return;
          attachTrack(track);
        });
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
            track.detach(remoteVideoRef.current);
            setHasRemoteVideo(false);
          } else if (track.kind === Track.Kind.Audio && remoteAudioRef.current) {
            track.detach(remoteAudioRef.current);
          } else {
            track.detach();
          }
        });
        room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          setAudioPlaybackBlocked(!room.canPlaybackAudio);
        });
        room.on(RoomEvent.Reconnecting, () => setIsReconnecting(true));
        room.on(RoomEvent.Reconnected, () => {
          setIsReconnecting(false);
          room.remoteParticipants.forEach((participant) => {
            participant.trackPublications.forEach((pub) => {
              if (pub.isSubscribed && pub.track) {
                attachTrack(pub.track);
              }
            });
          });
        });
        room.on(RoomEvent.Disconnected, () => {
          setHasRemoteVideo(false);
          setLivekitConnected(false);
          setIsReconnecting(false);
        });

        await room.connect(data.url, data.token);
        setLivekitConnected(true);
        setAudioPlaybackBlocked(!room.canPlaybackAudio);

        // Suscribirse a pistas ya publicadas por el emisor al entrar como espectador
        room.remoteParticipants.forEach((participant) => {
          participant.trackPublications.forEach((pub) => {
            if (pub.isSubscribed && pub.track) {
              attachTrack(pub.track);
            }
          });
        });

        // Si somos el emisor, publicar cámara y micrófono en LiveKit WebRTC sin detener la vista previa local
        if (asHost && data.isHost) {
          const localMedia = localStreamRef.current;
          if (localMedia) {
            for (const track of localMedia.getVideoTracks()) {
              await room.localParticipant
                .publishTrack(track.clone(), { source: Track.Source.Camera })
                .catch(() => {});
            }
            for (const track of localMedia.getAudioTracks()) {
              await room.localParticipant
                .publishTrack(track.clone(), { source: Track.Source.Microphone })
                .catch(() => {});
            }
          } else {
            await room.localParticipant.setCameraEnabled(true).catch(() => {});
            await room.localParticipant.setMicrophoneEnabled(true).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('[LiveKit]', err);
      }
    },
    [disconnectLiveKit]
  );

  // Limpiar cámara y sala LiveKit al desmontar
  useEffect(() => {
    return () => {
      disconnectLiveKit();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [disconnectLiveKit]);

  // Conectar automáticamente como espectador LiveKit cuando se abre un directo ajeno
  useEffect(() => {
    if (!currentStream?.id || isBroadcasting) return;
    connectLiveKitRoom(currentStream.id, false);
    return () => {
      if (!isBroadcasting) disconnectLiveKit();
    };
  }, [currentStream?.id, isBroadcasting, connectLiveKitRoom, disconnectLiveKit]);

  // Cargar reacciones reales («Aura» y Likes independientes) al abrir o cambiar de directo
  useEffect(() => {
    if (!currentStream?.id) return;
    let cancelled = false;
    setAuraTotalCount((currentStream as any).auraCount || 0);
    setStreamLikesCount((currentStream as any).likesCount || 0);
    setAuraCombo(0);
    auraComboRef.current = 0;

    (async () => {
      try {
        const tok = await getSecureToken();
        const res = await fetch(`/api/streams/${encodeURIComponent(currentStream.id)}/reactions`, {
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        setAuraTotalCount(Number(data.auraCount || 0));
        setStreamLikesCount(Number(data.likesCount || 0));
        setHasLikedStream(Boolean(data.viewerHasLiked));
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [currentStream?.id]);

  const flushAuraBatch = useCallback(async () => {
    const streamId = currentStream?.id;
    const count = pendingAuraRef.current;
    if (!streamId || count <= 0) return;

    const toSend = Math.min(25, count);
    pendingAuraRef.current -= toSend;

    const batchId = `aura_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sentBatchIdsRef.current.add(batchId);
    if (sentBatchIdsRef.current.size > 100) {
      const first = sentBatchIdsRef.current.values().next().value;
      if (first) sentBatchIdsRef.current.delete(first);
    }

    try {
      const tok = await getSecureToken();
      const res = await fetch(`/api/streams/${encodeURIComponent(streamId)}/aura`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify({ count: toSend, batchId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.auraCount === 'number') {
          setAuraTotalCount((prev) => Math.max(prev, data.auraCount));
        }
      }
    } catch {}

    if (pendingAuraRef.current > 0) {
      auraFlushTimerRef.current = setTimeout(() => {
        flushAuraBatch();
      }, 350);
    } else {
      auraFlushTimerRef.current = null;
    }
  }, [currentStream?.id]);

  useEffect(() => {
    return () => {
      if (auraFlushTimerRef.current) clearTimeout(auraFlushTimerRef.current);
      if (auraComboResetTimerRef.current) clearTimeout(auraComboResetTimerRef.current);
      if (pendingAuraRef.current > 0) {
        flushAuraBatch();
      }
    };
  }, [flushAuraBatch]);

  const spawnAuraParticle = useCallback((x: number, y: number, comboLevel: number) => {
    const colors = ['#E5B54F', '#F7E7C1', '#8B5CF6', '#C084FC'];
    const burstCount = prefersReducedMotion ? 1 : comboLevel >= 50 ? 3 : comboLevel >= 10 ? 2 : 1;
    const items = Array.from({ length: burstCount }).map((_, idx) => ({
      id: Date.now() + Math.random() + idx,
      x: x + (Math.random() * 34 - 17),
      y: y + (Math.random() * 20 - 10),
      dx: Math.round(Math.random() * 54 - 27),
      color: colors[Math.floor(Math.random() * colors.length)],
      size: comboLevel >= 50 ? 26 : comboLevel >= 20 ? 22 : 18,
    }));
    setAuraParticles((prev) => [...prev.slice(-11), ...items]);
    setTimeout(() => {
      setAuraParticles((prev) => prev.filter((p) => !items.some((it) => it.id === p.id)));
    }, 980);
  }, [prefersReducedMotion]);

  const handleStageTap = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, textarea, form, a, select, [data-no-taptap]')) {
        return;
      }
      if (!currentStream?.id || streamEndedNotice) return;

      const now = Date.now();
      const isDoubleTap = now - lastTapTsRef.current < 340;
      const isContinuousCombo = auraComboRef.current >= 1 && now - lastComboTapTsRef.current < 900;

      if (!isDoubleTap && !isContinuousCombo) {
        lastTapTsRef.current = now;
        return;
      }

      lastTapTsRef.current = 0;
      lastComboTapTsRef.current = now;

      const nextCombo = auraComboRef.current + 1;
      auraComboRef.current = nextCombo;
      setAuraCombo(nextCombo);
      setAuraTotalCount((prev) => prev + 1);

      if (auraComboResetTimerRef.current) clearTimeout(auraComboResetTimerRef.current);
      auraComboResetTimerRef.current = setTimeout(() => {
        auraComboRef.current = 0;
        setAuraCombo(0);
      }, 2200);

      const rect = e.currentTarget.getBoundingClientRect();
      spawnAuraParticle(e.clientX - rect.left, e.clientY - rect.top, nextCombo);
      playLikePop();

      pendingAuraRef.current += 1;
      if (!auraFlushTimerRef.current) {
        auraFlushTimerRef.current = setTimeout(() => {
          flushAuraBatch();
        }, 400);
      }
    },
    [currentStream?.id, streamEndedNotice, spawnAuraParticle, flushAuraBatch]
  );

  const handleToggleStreamLike = async () => {
    if (!currentStream?.id || isTogglingLike) return;
    if (!currentUser || currentUser.id === 'anon') {
      alert('Inicia sesión para dar Like a este directo.');
      return;
    }
    setIsTogglingLike(true);
    const optimisticLiked = !hasLikedStream;
    setHasLikedStream(optimisticLiked);
    setStreamLikesCount((prev) => Math.max(0, prev + (optimisticLiked ? 1 : -1)));
    if (optimisticLiked) playLikePop();

    try {
      const tok = await getSecureToken();
      const res = await fetch(`/api/streams/${encodeURIComponent(currentStream.id)}/like`, {
        method: 'POST',
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setHasLikedStream(Boolean(data.liked));
        setStreamLikesCount(Number(data.likesCount || 0));
      }
    } catch {
      setHasLikedStream(!optimisticLiked);
    } finally {
      setIsTogglingLike(false);
    }
  };

  // Escuchar chat en vivo, Auras, likes, cartas y cierre vía Ably (`kabaly:live:<streamId>`)
  useEffect(() => {
    if (!currentStream?.id) return;
    const streamId = currentStream.id;

    const unsubChat = realtimeClient.subscribeLive(streamId, 'live_stream_chat', (data: any) => {
      if (data?.streamId === streamId && data.message) {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) return prev;
          return [...prev, data.message];
        });
      }
    });

    const unsubCard = realtimeClient.subscribeLive(streamId, 'live_stream_card', (data: any) => {
      if (data?.streamId === streamId) {
        setActiveDrawnCard({
          cardName: data.cardName,
          cardMeaning: data.cardMeaning,
          hostName: data.hostName,
        });
        setChatMessages((prev) => [
          ...prev,
          {
            id: `card_${data.id || Date.now()}`,
            channelId: streamId,
            senderId: data.hostId || 'host',
            senderName: data.hostName || currentStream.tarotistaName,
            senderAvatar: currentStream.tarotistaAvatar,
            senderRole: 'tarotista',
            text: `🎴 Ha revelado la carta: ${data.cardName} — "${data.cardMeaning}"`,
            timestamp: data.timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isGift: true,
            giftIcon: 'style',
          },
        ]);
        setTimeout(() => setActiveDrawnCard(null), 8500);
      }
    });

    const unsubEnd = realtimeClient.subscribeLive(streamId, 'live_stream_ended', (data: any) => {
      if (data?.streamId === streamId && !isBroadcasting) {
        disconnectLiveKit();
        setStreamEndedNotice('La retransmisión en directo ha finalizado.');
      }
    });

    const unsubAura = realtimeClient.subscribeLive(streamId, 'live_stream_aura', (data: any) => {
      if (data?.streamId === streamId) {
        if (data.batchId && sentBatchIdsRef.current.has(data.batchId)) {
          return;
        }
        if (typeof data.totalAuraCount === 'number') {
          setAuraTotalCount((prev) => Math.max(prev, data.totalAuraCount));
        }
        if (data.senderId !== currentUser?.id) {
          spawnAuraParticle(
            window.innerWidth * (0.45 + Math.random() * 0.35),
            window.innerHeight * 0.65,
            Number(data.delta || 1) >= 10 ? 20 : 5
          );
        }
      }
    });

    const unsubLike = realtimeClient.subscribeLive(streamId, 'live_stream_like', (data: any) => {
      if (data?.streamId === streamId && typeof data.totalLikes === 'number') {
        setStreamLikesCount(data.totalLikes);
        if (data.userId === currentUser?.id) {
          setHasLikedStream(Boolean(data.liked));
        }
      }
    });

    return () => {
      unsubChat();
      unsubCard();
      unsubEnd();
      unsubAura();
      unsubLike();
    };
  }, [currentStream?.id, isBroadcasting, disconnectLiveKit, currentUser?.id, spawnAuraParticle]);

  const startCameraPreview = async (preferredDeviceId?: string) => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Tu navegador no permite acceso a cámara en este contexto. Se activará el Altar Místico en Vivo.');
      setUseCameraMode(false);
      return;
    }

    try {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }

      const targetDeviceId = preferredDeviceId ?? selectedDeviceId;
      const videoConstraint: any = targetDeviceId
        ? { deviceId: { exact: targetDeviceId } }
        : { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } };

      let media: MediaStream | null = null;

      // Intento 1: Vídeo + Audio con cancelación de eco y supresión de ruido
      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        // Intento 2: Solo Vídeo (por si el dispositivo no tiene micrófono o está ocupado)
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: videoConstraint,
            audio: false,
          });
        } catch {
          // Intento 3: Cualquier cámara disponible sin restricciones de resolución
          media = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }

      if (!media) {
        throw new Error('No se pudo obtener señal de vídeo.');
      }

      // Restablecer zoom de hardware al mínimo natural (1.0x) si el dispositivo lo soporta
      const vTrack = media.getVideoTracks()[0];
      if (vTrack && typeof vTrack.getCapabilities === 'function') {
        try {
          const caps: any = vTrack.getCapabilities();
          if (caps?.zoom && typeof caps.zoom.min === 'number') {
            await vTrack.applyConstraints({ advanced: [{ zoom: Math.max(1, caps.zoom.min) } as any] }).catch(() => {});
          }
        } catch {}
      }

      localStreamRef.current = media;
      setMediaStream(media);
      setUseCameraMode(true);
      setIsCameraOff(false);
      setIsMicMuted(media.getAudioTracks().length === 0);

      // Enumerar cámaras disponibles (ej. Webcam HD vs OBS Virtual Camera)
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const cams = devices.filter((d) => d.kind === 'videoinput');
        setVideoDevices(cams);
        const activeTrack = media.getVideoTracks()[0];
        const activeDevId = activeTrack?.getSettings?.()?.deviceId;
        if (activeDevId) {
          setSelectedDeviceId(activeDevId);
        } else if (cams.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(cams[0].deviceId);
        }
      } catch {}

      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = media;
        previewVideoRef.current.play().catch(() => {});
      }
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = media;
        liveVideoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      setCameraError(
        `No se pudo acceder a la cámara (${err?.name || 'Permiso denegado o cámara ocupada por otra app'}). Revisa el icono de cámara en la barra de direcciones del navegador o usa el Modo Altar Místico.`
      );
      setUseCameraMode(false);
    }
  };

  const handleOpenGoLiveStudio = () => {
    const hostName = currentUser && currentUser.id !== 'anon' ? currentUser.name : 'Oráculo KABALY';
    setLiveTitle(`Directo de ${hostName}: Tarot & Respuestas ✨`);
    setShowGoLiveModal(true);
    startCameraPreview();
  };

  const handleQuickCameraLive = async () => {
    if (mediaStream && useCameraMode && !isCameraOff) {
      handleToggleCamera();
      return;
    }
    await startCameraPreview();
    if (!isBroadcasting) {
      setIsBroadcasting(true);
    }
  };

  const handleStartLiveBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isStartingBroadcast) return;
    setIsStartingBroadcast(true);
    try {
      if (useCameraMode && !localStreamRef.current) {
        await startCameraPreview();
      }

      const hostName = currentUser && currentUser.id !== 'anon' ? currentUser.name : 'Oráculo KABALY';
      const tok = await getSecureToken();
      const res = await fetch('/api/streams/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        body: JSON.stringify({
          title: liveTitle.trim() || `Directo Espiritual de ${hostName} ✨`,
          category: liveCategory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.stream) {
        throw new Error(data.error || 'No se pudo iniciar la retransmisión en el servidor.');
      }
      const createdStream: LiveStream = data.stream;

      setActiveStream(createdStream);
      setAllStreams((prev) => [createdStream, ...prev.filter((s) => s.id !== createdStream.id)]);
      setIsBroadcasting(true);
      setShowGoLiveModal(false);
      onStreamStarted?.(createdStream);
      playLiveStartBell();
      connectLiveKitRoom(createdStream.id, true);

      setChatMessages([
        {
          id: `sys_${Date.now()}`,
          channelId: createdStream.id,
          senderId: currentUser.id,
          senderName: 'KABALY LIVE',
          senderAvatar: currentUser.avatar,
          senderRole: 'tarotista',
          text: `🔴 ¡Estás en directo! Tus seguidores y la comunidad pueden entrar, chatear y enviarte regalos en tiempo real.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isGift: true,
        },
      ]);
    } catch (err: any) {
      alert(err.message || 'Error al iniciar transmisión en directo.');
    } finally {
      setIsStartingBroadcast(false);
    }
  };

  const handleStopLiveBroadcast = async () => {
    if (!currentStream) return;
    setConfirmEndBroadcast(false);
    const endingId = currentStream.id;
    disconnectLiveKit();
    try {
      const tok = await getSecureToken();
      await fetch(`/api/streams/${encodeURIComponent(endingId)}/end`, {
        method: 'POST',
        headers: {
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
      });
    } catch {}
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setMediaStream(null);
    setIsBroadcasting(false);
    onStreamEnded?.(endingId);
    const remaining = allStreams.filter((s) => s.id !== endingId);
    setAllStreams(remaining);
    setActiveStream(remaining.length > 0 ? remaining[0] : null);
  };

  const handleToggleMic = async () => {
    const nextMuted = !isMicMuted;
    if (!nextMuted && (!localStreamRef.current || localStreamRef.current.getAudioTracks().length === 0)) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const newAudioTrack = audioStream.getAudioTracks()[0];
        if (newAudioTrack) {
          if (!localStreamRef.current) {
            localStreamRef.current = audioStream;
          } else {
            localStreamRef.current.addTrack(newAudioTrack);
          }
          if (livekitRoomRef.current) {
            await livekitRoomRef.current.localParticipant
              .publishTrack(newAudioTrack, { source: Track.Source.Microphone })
              .catch(() => {});
          }
          setIsMicMuted(false);
          return;
        }
      } catch {
        setCameraError('No se pudo acceder al micrófono. Verifica los permisos en tu dispositivo.');
        return;
      }
    }

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setMicrophoneEnabled(!nextMuted).catch(() => {});
    }
    setIsMicMuted(nextMuted);
  };

  const handleToggleCamera = async () => {
    if (!localStreamRef.current || localStreamRef.current.getVideoTracks().length === 0) {
      await startCameraPreview();
      return;
    }
    const nextOff = !isCameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
    setUseCameraMode(!nextOff);
  };

  const handleSwitchCameraDevice = async (newDeviceId: string) => {
    setSelectedDeviceId(newDeviceId);
    await startCameraPreview(newDeviceId);
  };

  const handleDrawLiveTarotCard = async () => {
    if (!currentStream) return;
    const randomCard = LIVE_ARCANA_DECK[Math.floor(Math.random() * LIVE_ARCANA_DECK.length)];
    setActiveDrawnCard({
      cardName: randomCard.name,
      cardMeaning: randomCard.meaning,
      hostName: currentUser.name,
    });
    setTimeout(() => setActiveDrawnCard(null), 8500);

    try {
      await fetch(`/api/streams/${encodeURIComponent(currentStream.id)}/card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardName: randomCard.name,
          cardMeaning: randomCard.meaning,
        }),
      });
    } catch {}
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // Polling recuperable de eventos de regalo con deduplicación por transactionId
  useEffect(() => {
    if (!currentStream?.id) return;
    let mounted = true;
    const fetchGiftEvents = async () => {
      try {
        const res = await fetch(`/api/streams/${encodeURIComponent(currentStream.id)}/gifts?limit=20`);
        if (!res.ok) return;
        const data = await res.json();
        const events = data.events || [];

        if (!mounted) return;

        events.forEach((evt: any) => {
          const key = evt.transactionId || evt.id;
          if (!processedEvents.has(key)) {
            processedEvents.add(key);

            // Registro visible y permanente en el feed del chat
            setChatMessages(prev => {
              if (prev.some(m => m.id === `gift_${key}`)) return prev;
              return [
                ...prev,
                {
                  id: `gift_${key}`,
                  channelId: currentStream.id,
                  senderId: evt.senderId || 'anon',
                  senderName: evt.senderName,
                  senderAvatar: evt.senderAvatar,
                  senderRole: 'cliente',
                  text: `ha enviado un regalo: ${evt.giftName} (${evt.giftCost} 🪙)`,
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  isGift: true,
                  giftIcon: evt.giftIcon,
                }
              ];
            });

            // Reproducir animación flotante solo para eventos recientes (< 15 segundos)
            const eventAgeSec = (Date.now() - new Date(evt.timestamp || Date.now()).getTime()) / 1000;
            if (eventAgeSec < 15) {
              setActiveGiftAnim({
                id: evt.id,
                streamId: currentStream.id,
                senderId: evt.senderId,
                senderName: evt.senderName,
                senderAvatar: evt.senderAvatar,
                giftId: evt.giftId,
                giftName: evt.giftName,
                giftIcon: evt.giftIcon,
                giftCost: evt.giftCost,
                transactionId: evt.transactionId,
                timestamp: evt.timestamp,
              });
              setTimeout(() => {
                if (mounted) setActiveGiftAnim(null);
              }, prefersReducedMotion ? 1500 : 3500);
            }
          }
        });
      } catch (e) {
        // mecanismo recuperable: reintenta en el siguiente ciclo sin perder eventos ya cobrados
      }
    };

    fetchGiftEvents();
    const interval = setInterval(fetchGiftEvents, 4000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [currentStream?.id, processedEvents, prefersReducedMotion]);

  const activeAuraCss = AURA_FILTERS.find((a) => a.id === auraFilter)?.css || '';

  const goLiveStudioModal = showGoLiveModal ? (
    <div className="story-viewer-root fixed inset-0 z-[90] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-[#140B22] border-2 border-[#E5B54F] rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-[0_15px_55px_rgba(0,0,0,0.9)] space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-red-600 animate-ping" />
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#F7E7C1]">
              Estudio de Directo KABALY LIVE
            </h3>
          </div>
          <button
            onClick={() => {
              setShowGoLiveModal(false);
              if (!isBroadcasting && localStreamRef.current) {
                localStreamRef.current.getTracks().forEach((t) => t.stop());
              }
            }}
            className="w-8 h-8 rounded-full bg-white/5 text-[#A09BAE] hover:text-white flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        {/* Vista Previa de Cámara WebRTC o Altar Místico */}
        <div className="relative aspect-[16/10] w-full rounded-2xl overflow-hidden bg-black border border-[#E5B54F]/35">
          {useCameraMode && mediaStream ? (
            <video
              ref={attachPreviewVideoRef}
              autoPlay
              muted
              playsInline
              style={{ filter: activeAuraCss }}
              className="w-full h-full object-cover scale-x-[-1]"
            />
          ) : (
            <video
              src="https://assets.mixkit.co/videos/preview/mixkit-hands-shuffling-a-deck-of-tarot-cards-43403-large.mp4"
              autoPlay
              loop
              muted
              playsInline
              style={{ filter: activeAuraCss }}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />

          <div className="absolute top-2.5 left-2.5 bg-red-600 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span>VISTA PREVIA LIVE</span>
          </div>

          {/* Selector Cámara WebRTC vs Altar Místico */}
          <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!useCameraMode) startCameraPreview();
                else setUseCameraMode(false);
              }}
              className="bg-black/70 backdrop-blur-md border border-[#E5B54F]/40 text-[#F7E7C1] px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 hover:border-[#E5B54F]"
            >
              <span className="material-symbols-outlined text-sm text-[#E5B54F]">
                {useCameraMode ? 'videocam' : 'auto_awesome'}
              </span>
              <span>{useCameraMode ? 'Cámara Web Activa' : 'Modo Altar Místico'}</span>
            </button>

            <div className="flex items-center gap-1">
              {AURA_FILTERS.map((af) => (
                <button
                  key={af.id}
                  type="button"
                  onClick={() => setAuraFilter(af.id)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                    auraFilter === af.id
                      ? 'bg-[#E5B54F] text-[#0B0911] border-[#E5B54F]'
                      : 'bg-black/60 text-[#D8CEF0] border-white/15'
                  }`}
                >
                  {af.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {cameraError && (
          <div className="p-2.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[11px] flex items-center justify-between gap-2">
            <span>{cameraError}</span>
            <button
              type="button"
              onClick={() => startCameraPreview()}
              className="px-2.5 py-1 rounded-lg bg-[#E5B54F] text-[#0B0911] font-bold shrink-0"
            >
              Reintentar Cámara
            </button>
          </div>
        )}

        {/* Selector de Dispositivo de Cámara si hay varias cámaras en el PC/Móvil */}
        {videoDevices.length > 1 && (
          <div>
            <label className="text-[10px] uppercase tracking-wider text-[#E5B54F] font-bold block mb-1">
              Seleccionar Cámara ({videoDevices.length} detectadas)
            </label>
            <select
              value={selectedDeviceId}
              onChange={(e) => handleSwitchCameraDevice(e.target.value)}
              className="w-full bg-[#0B0911] border border-[#E5B54F]/35 rounded-xl px-3 py-2 text-xs text-[#F7E7C1] outline-none focus:border-[#E5B54F]"
            >
              {videoDevices.map((dev, i) => (
                <option key={dev.deviceId || i} value={dev.deviceId}>
                  📷 {dev.label || `Cámara ${i + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        <form onSubmit={handleStartLiveBroadcast} className="space-y-3">
          <div>
            <label className="text-[10px] uppercase tracking-wider text-[#E5B54F] font-bold block mb-1">
              Título de tu Directo
            </label>
            <input
              type="text"
              required
              value={liveTitle}
              onChange={(e) => setLiveTitle(e.target.value)}
              placeholder="Ej. Lectura de Tarot en Vivo & Preguntas Gratis ✨"
              className="w-full bg-[#0B0911] border border-[#E5B54F]/35 rounded-xl px-3.5 py-2.5 text-xs text-[#F7E7C1] outline-none focus:border-[#E5B54F]"
            />
          </div>

          <div>
            <label className="text-[10px] uppercase tracking-wider text-[#E5B54F] font-bold block mb-1">
              Categoría Espiritual
            </label>
            <div className="flex flex-wrap gap-1.5">
              {['Tarot', 'Astrología', 'Rituales', 'Runas', 'Numerología', 'Videncia'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setLiveCategory(cat)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                    liveCategory === cat
                      ? 'bg-[#231338] border-[#E5B54F] text-[#E5B54F] font-bold'
                      : 'bg-[#0B0911] border-white/10 text-[#A09BAE] hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setShowGoLiveModal(false)}
              className="px-4 py-3 rounded-full border border-white/15 text-xs font-bold text-[#A09BAE] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isStartingBroadcast}
              className="flex-1 gold-gradient-btn py-3 rounded-full text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
              <span>{isStartingBroadcast ? 'Iniciando Sala LIVE...' : '🔴 Emitir en Directo Ahora'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  ) : null;

  const profile = currentStream
    ? tarotistaProfiles.find((p) => p.id === currentStream.tarotistaId || p.userId === currentStream.tarotistaId)
    : undefined;
  const hostFollowTargetId = currentStream ? profile?.userId || currentStream.tarotistaId : '';
  const isOwnStream =
    isBroadcasting ||
    (Boolean(currentStream && currentUser && currentUser.id !== 'anon') &&
      (hostFollowTargetId === currentUser.id || currentStream?.tarotistaId === currentUser.id));
  const isFollowingHost = hostFollowTargetId ? isFollowing(hostFollowTargetId) : false;
  const isFollowCheckLoading = hostFollowTargetId ? isLoadingFollow(hostFollowTargetId) : false;

  useEffect(() => {
    if (hostFollowTargetId && !isOwnStream && currentUser && currentUser.id !== 'anon') {
      ensureRelationship(hostFollowTargetId);
    }
  }, [hostFollowTargetId, isOwnStream, currentUser?.id, ensureRelationship]);

  if (!currentStream) {
    return (
      <>
        <div className="story-viewer-root fixed inset-0 z-50 w-full h-[100dvh] bg-[#0B0911] overflow-hidden flex flex-col items-center justify-center p-6 text-center safe-area-pt safe-area-pb">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute top-4 left-4 z-20 w-10 h-10 rounded-full bg-black/55 border border-white/15 text-white flex items-center justify-center hover:border-[#E5B54F]"
              title="Salir de Directos"
            >
              <span className="material-symbols-outlined text-xl">arrow_back</span>
            </button>
          )}
          <div className="flex flex-col items-center gap-3">
            <span className="material-symbols-outlined text-5xl text-[#D4AF37]">videocam_off</span>
            <p className="text-base text-white font-cinzel font-bold">No hay directos activos en este momento</p>
            <p className="text-xs text-white/75 max-w-xs">
              Sé la primera persona en iniciar una transmisión en directo con tu cámara en KABALY LIVE.
            </p>
            <button
              onClick={() => {
                if (!currentUser || currentUser.id === 'anon') {
                  onOpenAuthModal?.();
                  return;
                }
                handleOpenGoLiveStudio();
              }}
              className="gold-gradient-btn px-6 py-3 rounded-full text-xs font-bold flex items-center gap-1.5 mt-2 shadow-xl"
            >
              <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
              <span>Emitir en Directo Ahora</span>
            </button>
          </div>
        </div>
        {goLiveStudioModal}
      </>
    );
  }
  const queueUsers = currentStream.queueUsers || [];
  const isInQueue = queueUsers.some(q => q.id === currentUser.id);
  const userQueueIndex = queueUsers.findIndex(q => q.id === currentUser.id);

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const textToSend = chatInput.trim();
    setChatInput('');

    const optimisticMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      channelId: currentStream.id,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages(prev => [...prev, optimisticMsg]);

    if (currentUser && currentUser.id !== 'anon') {
      try {
        const tok = await getSecureToken();
        await fetch(`/api/streams/${encodeURIComponent(currentStream.id)}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
          },
          body: JSON.stringify({ text: textToSend }),
        });
      } catch {}
    }
  };

  // Solicitar confirmación explícita con coste y acción antes de enviar
  const handleInitiateGift = (gift: Gift) => {
    if (currentUser.role === 'tarotista' && profile?.userId === currentUser.id) {
      alert('No es posible enviarte regalos a ti mismo.');
      return;
    }

    if (currentUser.coinsBalance < gift.costCoins) {
      alert(`Saldo insuficiente. Necesitas ${gift.costCoins} monedas para enviar ${gift.name}.`);
      onOpenWallet();
      return;
    }

    setConfirmingGift(gift);
  };

  const handleConfirmSendGift = async () => {
    if (!confirmingGift || isSendingGift) return;

    setIsSendingGift(true);
    const idempotencyKey = `gift_send_${Date.now()}_${Math.random().toString(36).slice(2)}`;

    try {
      const res = await fetch(`/api/streams/${encodeURIComponent(currentStream.id)}/gift`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          giftId: confirmingGift.id,
          idempotencyKey,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al procesar el envío del regalo.');
      }

      onSendGift(currentStream.id, confirmingGift.id);
      setShowGiftDrawer(false);
      setConfirmingGift(null);

      // Descontar monedas en UI local inmediatamente
      currentUser.coinsBalance = data.newBalance !== undefined ? data.newBalance : Math.max(0, currentUser.coinsBalance - confirmingGift.costCoins);

      // Registrar evento en procesados para no duplicar
      if (data.transactionId) {
        processedEvents.add(data.transactionId);
      }

      const giftEvt: GiftEvent = {
        id: `evt_${Date.now()}`,
        streamId: currentStream.id,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        giftId: confirmingGift.id,
        giftName: confirmingGift.name,
        giftIcon: confirmingGift.icon,
        giftCost: confirmingGift.costCoins,
        transactionId: data.transactionId,
        timestamp: new Date().toLocaleTimeString(),
      };

      setActiveGiftAnim(giftEvt);
      playMysticChime();

      // Conservar un registro visible en el chat
      setChatMessages(prev => [
        ...prev,
        {
          id: `msg_gift_${data.transactionId || Date.now()}`,
          channelId: currentStream.id,
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderAvatar: currentUser.avatar,
          senderRole: currentUser.role,
          text: `ha enviado un regalo: ${confirmingGift.name} (${confirmingGift.costCoins} 🪙)`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isGift: true,
          giftIcon: confirmingGift.icon,
        }
      ]);

      setTimeout(() => {
        setActiveGiftAnim(null);
      }, prefersReducedMotion ? 1500 : 3500);
    } catch (err: any) {
      alert(err.message || 'Error al enviar el regalo celestial.');
    } finally {
      setIsSendingGift(false);
    }
  };

  const isTarotistaOwner =
    isBroadcasting ||
    currentStream.tarotistaId === currentUser.id ||
    (currentUser.role === 'tarotista' && profile?.userId === currentUser.id);

  return (
    <div className="story-viewer-root fixed inset-0 z-[80] w-full h-[100dvh] bg-[#0B0911] overflow-hidden flex flex-col justify-between select-none">
      {/* Main 100% Full-Screen Immersive Video Background with Continuous Tap-Tap Aura */}
      <div
        onPointerUp={handleStageTap}
        className="relative w-full h-full flex flex-col justify-between safe-area-pt safe-area-pb"
      >
        {/* Background Video: Local WebRTC Camera (Broadcaster) -> Remote LiveKit Stream (Viewer) -> Ambient Fallback */}
        <div className="absolute inset-0 z-0 bg-[#08040E]">
          <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
          <video
            ref={remoteVideoRef}
            autoPlay
            muted
            playsInline
            style={{ filter: activeAuraCss }}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
              !(mediaStream && useCameraMode && !isCameraOff) && hasRemoteVideo
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          />
          {mediaStream && useCameraMode && !isCameraOff ? (
            <video
              ref={attachLiveVideoRef}
              autoPlay
              muted
              playsInline
              style={{ filter: activeAuraCss }}
              className="w-full h-full object-cover scale-x-[-1]"
            />
          ) : !hasRemoteVideo ? (
            <video
              src={currentStream.streamVideoUrl || 'https://assets.mixkit.co/videos/preview/mixkit-hands-shuffling-a-deck-of-tarot-cards-43403-large.mp4'}
              autoPlay
              loop
              muted
              playsInline
              style={{ filter: activeAuraCss }}
              className="w-full h-full object-cover brightness-75"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0911]/85 via-transparent to-black/55 pointer-events-none" />
          <PixiCosmicOverlay active={!prefersReducedMotion} burst={Boolean(activeGiftAnim) || flameBurst} />
        </div>

        {/* Partículas luminosas Aura (GPU-accelerated) */}
        {auraParticles.map((p) => (
          <div
            key={p.id}
            style={{
              left: `${p.x}px`,
              top: `${p.y}px`,
              '--aura-dx': `${p.dx}px`,
              color: p.color,
              fontSize: `${p.size}px`,
              textShadow: `0 0 14px ${p.color}`,
            } as React.CSSProperties}
            className="absolute z-30 kabaly-aura-particle select-none"
          >
            ✦
          </div>
        ))}

        {/* Badge flotante de Combo Aura (×10, ×20, ×50, ×100...) */}
        {auraCombo >= 2 && (
          <div
            className={`absolute right-4 bottom-36 z-30 pointer-events-none px-4 py-1.5 rounded-full backdrop-blur-md border font-cinzel font-extrabold tracking-wider transition-transform ${
              auraCombo >= 100
                ? 'bg-gradient-to-r from-[#E5B54F] via-[#F7E7C1] to-[#8B5CF6] text-[#0B0911] border-white scale-125 shadow-[0_0_28px_rgba(229,181,79,0.95)]'
                : auraCombo >= 50
                ? 'bg-[#5A2D82]/90 text-[#F7E7C1] border-[#E5B54F] scale-115 shadow-[0_0_22px_rgba(139,92,246,0.85)]'
                : auraCombo >= 10
                ? 'bg-[#24133A]/90 text-[#E5B54F] border-[#E5B54F]/80 scale-105 shadow-[0_0_14px_rgba(229,181,79,0.65)]'
                : 'bg-black/65 text-[#F7E7C1] border-[#E5B54F]/45 text-xs'
            }`}
          >
            ✦ Aura ×{auraCombo}
          </div>
        )}

        {/* Clean View Floating Toggle when overlays are hidden */}
        {hideOverlays && (
          <button
            type="button"
            onClick={() => setHideOverlays(false)}
            className="absolute top-4 right-4 z-40 px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base text-[#E5B54F]">visibility</span>
            <span>Mostrar interfaz</span>
          </button>
        )}

        {/* Top Floating Controls Bar (Exit, Room Pills, Camera/GoLive, Hide Overlays) */}
        {!hideOverlays && (
          <div className="relative z-20 flex items-center justify-between gap-2 px-3 pt-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {onClose && (
                <button
                  type="button"
                  onClick={() => {
                    if (isBroadcasting) {
                      setConfirmEndBroadcast(true);
                    } else {
                      disconnectLiveKit();
                      onClose();
                    }
                  }}
                  className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:border-[#E5B54F] shrink-0"
                  title={isBroadcasting ? 'Finalizar directo' : 'Salir del Directo'}
                >
                  <span className="material-symbols-outlined text-lg">arrow_back</span>
                </button>
              )}
              {allStreams.map((s) => {
                const isSel = s.id === currentStream.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setActiveStream(s)}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border transition-all ${
                      isSel
                        ? 'bg-[#24133A]/90 border-[#E5B54F] text-[#F7E7C1]'
                        : 'bg-black/50 border-white/15 text-white/80 hover:text-white'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span>{s.tarotistaName}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setHideOverlays(true)}
                className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:border-[#E5B54F]"
                title="Ocultar interfaz (Vista limpia)"
              >
                <span className="material-symbols-outlined text-base">visibility_off</span>
              </button>

              {isBroadcasting ? (
                <button
                  onClick={() => setConfirmEndBroadcast(true)}
                  className="bg-red-600 hover:bg-red-500 text-white px-3 py-1.5 rounded-full text-[11px] font-extrabold flex items-center gap-1 shrink-0 shadow-lg"
                >
                  <span className="material-symbols-outlined text-sm">stop_circle</span>
                  <span>Fin ({formatTimer(broadcastSeconds)})</span>
                </button>
              ) : (
                <button
                  onClick={handleOpenGoLiveStudio}
                  className="gold-gradient-btn px-3 py-1.5 rounded-full text-[11px] font-extrabold flex items-center gap-1 shrink-0 shadow-lg"
                >
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                  <span>Emitir LIVE</span>
                </button>
              )}
            </div>
          </div>
        )}

        {audioPlaybackBlocked && !isBroadcasting && (
          <div className="relative z-30 mx-3 mt-1 flex justify-center">
            <button
              type="button"
              onClick={handleUnlockAudio}
              className="px-4 py-2 rounded-full bg-[#E5B54F] text-[#0B0911] text-xs font-extrabold flex items-center gap-1.5 shadow-[0_0_20px_rgba(229,181,79,0.7)] animate-pulse"
            >
              <span className="material-symbols-outlined text-base">volume_up</span>
              <span>Activar sonido del directo</span>
            </button>
          </div>
        )}

        {isReconnecting && (
          <div className="relative z-30 mx-3 mt-1 flex justify-center">
            <div className="px-3.5 py-1 rounded-full bg-amber-950/90 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span>Reconectando audio y vídeo...</span>
            </div>
          </div>
        )}

        {cameraError && !showGoLiveModal && !hideOverlays && (
          <div className="relative z-20 mx-3 p-2.5 rounded-2xl bg-amber-950/80 border border-amber-500/40 text-amber-200 text-xs flex items-center justify-between gap-2">
            <span>{cameraError}</span>
            <button
              onClick={() => startCameraPreview()}
              className="px-3 py-1 rounded-full bg-[#E5B54F] text-[#0B0911] font-bold shrink-0"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Interactive Drawn Tarot Card Overlay in Center of Live Stream */}
        {activeDrawnCard && (
          <div className="absolute inset-x-6 top-1/4 z-30 bg-gradient-to-b from-[#23123B]/95 to-[#0E071A]/95 backdrop-blur-xl border-2 border-[#E5B54F] rounded-3xl p-5 text-center shadow-[0_0_45px_rgba(229,181,79,0.65)] animate-fade-in">
            <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#E5B54F] block">
              ✦ Arcano Revelado en Directo por {activeDrawnCard.hostName} ✦
            </span>
            <div className="my-2 text-4xl">🎴</div>
            <h3 className="font-cinzel text-lg font-bold text-[#F7E7C1] text-gold-glow">
              {activeDrawnCard.cardName}
            </h3>
            <p className="text-xs text-[#D8CEF0] mt-1.5 leading-relaxed">
              "{activeDrawnCard.cardMeaning}"
            </p>
          </div>
        )}

      {/* Floating Animated Gift Banner Event (Lottie + Web Audio) */}
      {activeGiftAnim && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 bg-[#5A2D82]/90 backdrop-blur-md border-2 border-[#D4AF37] text-[#F7E7C1] px-4 py-2 rounded-full flex items-center gap-2 gold-glow animate-bounce">
          <LottieGiftPlayer className="w-10 h-10 shrink-0" />
          <span className="material-symbols-outlined text-2xl text-[#D4AF37] filled">
            {activeGiftAnim.giftIcon}
          </span>
          <div>
            <span className="text-xs font-bold text-[#D4AF37] block">{activeGiftAnim.senderName}</span>
            <span className="text-[10px] text-[#F7E7C1]">¡Envió {activeGiftAnim.giftName}!</span>
          </div>
        </div>
      )}

      {/* Modo Pausa / Private Consultation Overlay Banner */}
      {currentStream.inPrivateConsultation && (
        <div className="absolute top-20 inset-x-3 z-30 bg-[#1A1026]/90 backdrop-blur-xl border border-[#D4AF37] rounded-2xl p-4 text-center gold-glow animate-pulse-glow">
          <div className="flex items-center justify-center gap-2 text-[#D4AF37] mb-1">
            <span className="material-symbols-outlined text-xl">lock</span>
            <span className="font-playfair text-sm font-bold uppercase tracking-wider">Consulta Privada 1:1 en Curso</span>
          </div>
          <p className="text-xs text-[#F7E7C1]">
            {currentStream.pauseMessage || `${currentStream.tarotistaName} está realizando una consulta privada 1:1 en curso.`}
          </p>
          <div className="mt-2 text-[10px] text-[#A7A7A7]">
            El chat en vivo sigue abierto. Apúntate a la cola para tu turno.
          </div>
        </div>
      )}

      {/* Top Header Controls */}
      {!hideOverlays && (
      <header className="live-immersive-hud live-immersive-header relative z-20 flex justify-between items-center px-3 py-2">
        {/* Profile Mini Card */}
        <div className="glass-card rounded-full pl-1.5 pr-4 py-1 flex items-center gap-2.5">
          <div
            onClick={() => onViewProfile && onViewProfile(currentStream.tarotistaId)}
            className="relative cursor-pointer"
          >
            <img
              src={currentStream.tarotistaAvatar}
              alt={currentStream.tarotistaName}
              className="w-9 h-9 rounded-full object-cover border border-[#D4AF37]/40"
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border border-black" />
          </div>
          <div
            onClick={() => onViewProfile && onViewProfile(currentStream.tarotistaId)}
            className="flex flex-col cursor-pointer"
          >
            <span className="text-xs font-bold text-[#F7E7C1] hover:text-[#D4AF37] flex items-center gap-1">
              {currentStream.tarotistaName}
              <span className="material-symbols-outlined text-[#D4AF37] text-xs filled">verified</span>
            </span>
            <span className="text-[9px] text-[#D4AF37] font-bold uppercase tracking-widest">
              {isBroadcasting ? `EN VIVO • ${formatTimer(broadcastSeconds)}` : 'DIRECTO EN VIVO'}
            </span>
          </div>
          {!isOwnStream && (
            <button
              type="button"
              disabled={isFollowCheckLoading}
              onClick={async () => {
                if (!currentUser || currentUser.id === 'anon') {
                  alert('Inicia sesión para seguir a este creador.');
                  return;
                }
                await toggleFollow(hostFollowTargetId);
              }}
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border transition disabled:opacity-60 ${
                isFollowCheckLoading
                  ? 'bg-black/40 text-[#A7A7A7] border-white/15'
                  : isFollowingHost
                  ? 'bg-[#1A1026] text-[#F7E7C1]/85 border-[#D4AF37]/40'
                  : 'bg-[#5A2D82] text-[#D4AF37] border-[#D4AF37]/30 hover:brightness-110'
              }`}
            >
              {isFollowCheckLoading ? '···' : isFollowingHost ? '✓ Siguiendo' : 'Seguir'}
            </button>
          )}
        </div>

        {/* Viewer count, Total Aura Badge & Queue Badge */}
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <div
            className="glass-card px-2.5 py-1 rounded-full flex items-center gap-1 text-xs text-[#E5B54F] border border-[#E5B54F]/35"
            title="Auras recibidas en este directo (doble toque en pantalla)"
          >
            <span className="material-symbols-outlined text-sm filled">auto_awesome</span>
            <span className="font-bold">{auraTotalCount.toLocaleString()}</span>
          </div>

          <div className="glass-card px-2.5 py-1 rounded-full flex items-center gap-1 text-xs text-[#F7E7C1]">
            <span className="material-symbols-outlined text-red-500 text-sm filled">visibility</span>
            <span className="font-bold">{currentStream.viewersCount || 1}</span>
          </div>

          {/* Queue Indicator Badge */}
          <div className="glass-card px-2.5 py-1 rounded-full flex items-center gap-1 text-xs text-[#D4AF37]">
            <span className="material-symbols-outlined text-sm">groups</span>
            <span className="font-bold">Cola: {queueUsers.length}</span>
          </div>
        </div>
      </header>
      )}

      {/* Main Content Area: Floating Live Chat */}
      {!hideOverlays && (
      <main className="relative z-10 flex-1 flex flex-col justify-end px-3 pb-2 overflow-hidden">
        {/* Floating Chat Box */}
        <div className="max-w-[300px] max-h-[220px] overflow-y-auto no-scrollbar space-y-2 mb-2">
          {chatMessages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-2 p-2 rounded-2xl text-xs backdrop-blur-md border ${
                msg.isGift
                  ? 'bg-[#5A2D82]/60 border-[#D4AF37]/50 text-[#D4AF37]'
                  : 'bg-black/40 border-white/10 text-[#F7E7C1]'
              }`}
            >
              <div className="w-6 h-6 rounded-full bg-[#5A2D82] flex-shrink-0 overflow-hidden">
                <img src={msg.senderAvatar} alt={msg.senderName} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1">
                <span className="text-[10px] font-bold text-[#D4AF37] block">
                  {msg.senderName}
                </span>
                <p className="text-xs leading-snug">{msg.text}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Queue Position Status Box for current user */}
        {isInQueue && (
          <div className="bg-[#5A2D82]/90 border border-[#D4AF37] rounded-xl p-2.5 mb-2 flex justify-between items-center text-xs text-[#F7E7C1]">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#D4AF37]">hourglass_top</span>
              <div>
                <span className="font-bold text-[#D4AF37] block">Estás en la cola de esperas</span>
                <span className="text-[10px] text-[#A7A7A7]">Tu posición actual: #{userQueueIndex + 1}</span>
              </div>
            </div>
            <button
              onClick={() => onJoinQueue(currentStream.id, 10, 'chat')}
              className="text-[10px] text-red-400 font-bold hover:underline"
            >
              Salir de cola
            </button>
          </div>
        )}
      </main>
      )}

      {/* Bottom Floating Interaction Bar */}
      {!hideOverlays && (
      <footer className="live-immersive-hud relative z-20 p-3 pb-4 bg-gradient-to-t from-black/85 via-black/50 to-transparent flex flex-col gap-2">
        {/* Broadcaster Live Studio Controls Bar (Visible when YOU are broadcasting) */}
        {isTarotistaOwner && (
          <div className="flex items-center justify-between gap-1.5 bg-[#1A0E2E]/90 border border-[#E5B54F]/40 rounded-2xl p-2 mb-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`w-8 h-8 rounded-xl flex items-center justify-center border text-xs transition-all ${
                  isMicMuted
                    ? 'bg-red-950/80 border-red-500 text-red-300'
                    : 'bg-black/40 border-white/15 text-[#F7E7C1] hover:border-[#E5B54F]'
                }`}
                title={isMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
              >
                <span className="material-symbols-outlined text-base">
                  {isMicMuted ? 'mic_off' : 'mic'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleCamera}
                className={`w-8 h-8 rounded-xl flex items-center justify-center border text-xs transition-all ${
                  isCameraOff || !useCameraMode
                    ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                    : 'bg-black/40 border-white/15 text-[#F7E7C1] hover:border-[#E5B54F]'
                }`}
                title="Alternar Cámara / Altar Místico"
              >
                <span className="material-symbols-outlined text-base">
                  {isCameraOff || !useCameraMode ? 'auto_awesome' : 'videocam'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const idx = AURA_FILTERS.findIndex((a) => a.id === auraFilter);
                  const next = AURA_FILTERS[(idx + 1) % AURA_FILTERS.length];
                  setAuraFilter(next.id);
                }}
                className="px-2.5 h-8 rounded-xl bg-black/40 border border-white/15 text-[10px] font-bold text-[#E5B54F] hover:border-[#E5B54F] flex items-center gap-1"
                title="Cambiar Filtro de Aura"
              >
                <span className="material-symbols-outlined text-sm">flare</span>
                <span>Aura</span>
              </button>
            </div>

            {/* Interactive Draw Tarot Card on Live Screen Button */}
            <button
              type="button"
              onClick={handleDrawLiveTarotCard}
              className="gold-gradient-btn px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 shadow-md"
            >
              <span>🎴 Sacar Carta en Vivo</span>
            </button>
          </div>
        )}

        {/* Tarotista Call Next Queue User Button */}
        {isTarotistaOwner && queueUsers.length > 0 && (
          <button
            onClick={() => onCallNextQueueUser && onCallNextQueueUser(currentStream.id)}
            className="w-full bg-[#D4AF37] text-[#0B0911] font-bold py-2 rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 gold-glow"
          >
            <span className="material-symbols-outlined text-sm">person_add</span>
            Siguiente Consulta en Cola ({queueUsers[0].name})
          </button>
        )}

        <div className="flex items-center gap-2">
          {/* Chat input */}
          <form onSubmit={handleSendChatMessage} className="flex-1 flex items-center relative">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Envía un mensaje místico..."
              className="w-full bg-black/50 border border-[#D4AF37]/30 rounded-full pl-4 pr-9 py-2.5 text-xs text-[#F7E7C1] outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              className="absolute right-2 text-[#D4AF37] hover:scale-110 transition-transform"
            >
              <span className="material-symbols-outlined text-lg">send</span>
            </button>
          </form>

          {/* Join Queue Toggle */}
          <button
            onClick={() => onJoinQueue(currentStream.id, 10, 'video')}
            className={`px-3 py-2.5 rounded-full border text-xs font-bold transition-all flex items-center gap-1 ${
              isInQueue
                ? 'bg-red-500/20 border-red-500 text-red-400'
                : 'bg-[#2E1B47] border-[#D4AF37]/40 text-[#D4AF37] hover:border-[#D4AF37]'
            }`}
            title="Unirse a la cola para consultar durante el directo"
          >
            <span className="material-symbols-outlined text-sm">confirmation_number</span>
            <span>{isInQueue ? 'En Cola' : '+ Cola'}</span>
          </button>

          {/* Independent Traditional Like Button */}
          <button
            type="button"
            onClick={handleToggleStreamLike}
            disabled={isTogglingLike}
            className={`px-3 py-2 rounded-full border text-xs font-bold flex items-center gap-1 transition-all ${
              hasLikedStream
                ? 'bg-rose-600/25 border-rose-400 text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.45)]'
                : 'bg-[#1A1026] border-[#D4AF37]/40 text-[#F7E7C1] hover:border-rose-400/60'
            }`}
            title={hasLikedStream ? 'Quitar Me gusta' : 'Dar Me gusta'}
          >
            <span className={`material-symbols-outlined text-sm ${hasLikedStream ? 'filled text-rose-400' : ''}`}>
              favorite
            </span>
            <span>{streamLikesCount}</span>
          </button>

          {/* Gift Drawer Trigger */}
          <button
            onClick={() => setShowGiftDrawer(true)}
            className="p-2.5 rounded-full bg-gradient-to-tr from-[#5A2D82] to-[#D4AF37] text-[#0B0911] font-bold gold-glow hover:scale-110 active:scale-95 transition-all"
            title="Enviar regalo animado"
          >
            <span className="material-symbols-outlined text-lg filled">card_giftcard</span>
          </button>
        </div>

        {/* Main CTA: Book Private Reading */}
        <button
          onClick={() => onBookConsultation && onBookConsultation(currentStream.tarotistaId)}
          className="kabaly-purple-btn w-full bg-[#7854A3] border border-[#7854A3] text-white font-bold py-3 rounded-xl text-xs uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg hover:brightness-110 active:scale-95 transition-all"
        >
          <span className="material-symbols-outlined text-white filled">bolt</span>
          <span>Reservar Consulta Privada 1:1 (€{(profile?.pricePerMinEur ?? 1.50).toFixed(2)}/min)</span>
        </button>
      </footer>
      )}

      {/* Gift Drawer Modal */}
      {showGiftDrawer && (
        <div className="absolute inset-0 z-50 bg-[#0B0911]/80 backdrop-blur-xl flex flex-col justify-end animate-in slide-in-from-bottom duration-300">
          <div className="bg-[#1A1026] border-t border-[#D4AF37]/30 rounded-t-3xl p-5 flex flex-col gap-4">
            <div className="flex justify-between items-center border-b border-[#D4AF37]/20 pb-3">
              <div>
                <span className="font-playfair text-sm text-[#D4AF37] font-bold block">Enviar Regalo Celestial</span>
                <span className="text-[10px] text-[#A7A7A7]">Tu saldo disponible: {currentUser.coinsBalance} 🪙</span>
              </div>
              <button onClick={() => setShowGiftDrawer(false)} className="text-[#A7A7A7] hover:text-[#F7E7C1]">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 max-h-[280px] overflow-y-auto no-scrollbar">
              {(giftCatalog.length > 0 ? giftCatalog : gifts).map((g) => (
                <button
                  key={g.id}
                  onClick={() => handleInitiateGift(g)}
                  className="bg-[#2E1B47]/50 border border-[#D4AF37]/20 hover:border-[#D4AF37] p-3 rounded-2xl flex flex-col items-center text-center transition-all hover:scale-105 active:scale-95 group"
                >
                  <span className="material-symbols-outlined text-3xl text-[#D4AF37] mb-1 group-hover:scale-110 transition-transform">
                    {g.icon}
                  </span>
                  <span className="text-xs font-bold text-[#F7E7C1]">{g.name}</span>
                  <span className="text-[10px] text-[#A7A7A7] mb-2">{g.description}</span>
                  <div className="bg-[#5A2D82] text-[#D4AF37] px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs filled">stars</span>
                    {g.costCoins}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmación para Finalizar el Directo (Solo Anfitrión) */}
      {confirmEndBroadcast && (
        <div className="absolute inset-0 z-50 bg-[#0B0911]/90 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="bg-[#1A1026] border-2 border-red-500/60 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-full bg-red-600/20 border border-red-500/50 mx-auto flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl text-red-400">stop_circle</span>
            </div>
            <div>
              <h3 className="font-cinzel text-base font-bold text-[#F7E7C1]">
                ¿Finalizar retransmisión en directo?
              </h3>
              <p className="text-xs text-[#A7A7A7] mt-1.5 leading-relaxed">
                Se desconectará a todos los espectadores, se apagará tu cámara y micrófono y desaparecerá el indicador «EN DIRECTO».
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmEndBroadcast(false)}
                className="flex-1 py-2.5 rounded-xl border border-white/20 text-xs font-bold text-white/85 hover:text-white"
              >
                Seguir emitiendo
              </button>
              <button
                type="button"
                onClick={handleStopLiveBroadcast}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold uppercase tracking-wider shadow-lg"
              >
                Finalizar Directo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aviso de Directo Finalizado para Espectadores */}
      {streamEndedNotice && !isBroadcasting && (
        <div className="absolute inset-0 z-50 bg-[#0B0911]/92 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="bg-[#1A1026] border border-[#E5B54F]/50 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <span className="material-symbols-outlined text-4xl text-[#E5B54F]">sensors_off</span>
            <div>
              <h3 className="font-cinzel text-base font-bold text-[#F7E7C1]">Directo finalizado</h3>
              <p className="text-xs text-[#A7A7A7] mt-1.5 leading-relaxed">{streamEndedNotice}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const endedId = currentStream.id;
                setStreamEndedNotice(null);
                const remaining = allStreams.filter((s) => s.id !== endedId);
                setAllStreams(remaining);
                if (remaining.length > 0) {
                  setActiveStream(remaining[0]);
                } else {
                  setActiveStream(null);
                  onClose?.();
                }
              }}
              className="gold-gradient-btn w-full py-2.5 rounded-full text-xs font-extrabold uppercase tracking-wider"
            >
              Continuar
            </button>
          </div>
        </div>
      )}

      {/* Modal de Confirmación Explícita de Envío de Regalo */}
      {confirmingGift && (
        <div className="absolute inset-0 z-50 bg-[#0B0911]/90 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="bg-[#1A1026] border-2 border-[#D4AF37] rounded-3xl p-6 max-w-sm w-full text-center gold-glow space-y-4">
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#5A2D82] to-[#D4AF37] p-0.5 mx-auto gold-glow">
              <div className="w-full h-full bg-[#1A1026] rounded-full flex items-center justify-center">
                <span className="material-symbols-outlined text-3xl text-[#D4AF37] filled">
                  {confirmingGift.icon}
                </span>
              </div>
            </div>

            <div>
              <h3 className="font-cinzel text-base font-bold text-[#F7E7C1]">
                ¿Confirmar envío de {confirmingGift.name}?
              </h3>
              <p className="text-xs text-[#A7A7A7] mt-1">
                Destinatario: <strong className="text-[#D4AF37]">{currentStream.tarotistaName}</strong>
              </p>
            </div>

            <div className="bg-[#0B0911]/60 rounded-xl p-3 border border-[#D4AF37]/30 text-xs space-y-1.5 text-left">
              <div className="flex justify-between text-[#F7E7C1]">
                <span>Coste del regalo:</span>
                <span className="font-bold text-[#D4AF37]">{confirmingGift.costCoins} Monedas</span>
              </div>
              <div className="flex justify-between text-[#A7A7A7]">
                <span>Tu saldo actual:</span>
                <span>{currentUser.coinsBalance} Monedas</span>
              </div>
              <div className="flex justify-between text-[#A7A7A7] pt-1 border-t border-white/10">
                <span>Saldo resultante:</span>
                <span className="text-[#F7E7C1]">{currentUser.coinsBalance - confirmingGift.costCoins} Monedas</span>
              </div>
            </div>

            <p className="text-[10px] text-[#A7A7A7] italic">
              Esta operación descuenta las monedas inmediatamente y es definitiva. El profesional recibirá sus ganancias correspondientes.
            </p>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmingGift(null)}
                disabled={isSendingGift}
                className="flex-1 py-2.5 rounded-xl border border-[#D4AF37]/40 text-xs font-bold text-[#A7A7A7] hover:text-[#F7E7C1]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSendGift}
                disabled={isSendingGift}
                className="flex-1 bg-gradient-to-r from-[#D4AF37] to-[#F7E7C1] text-[#0B0911] font-bold py-2.5 rounded-xl text-xs uppercase tracking-wider gold-glow hover:scale-105 active:scale-95 transition-all disabled:opacity-50"
              >
                {isSendingGift ? 'Enviando...' : `Confirmar (${confirmingGift.costCoins} 🪙)`}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Modal de Configuración "Emitir en Directo LIVE" (Estilo TikTok LIVE Studio) */}
      {goLiveStudioModal}
    </div>
  );
};

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Story, StoryGroup, User } from '../types';
import { StoryViewersModal } from './StoryViewersModal';
import { optimizeImageUrl, optimizeVideoUrl, getVideoPosterUrl } from '../utils/mediaOptimize';

interface StoryViewerModalProps {
  isOpen: boolean;
  storyGroup: StoryGroup | null;
  allGroups?: StoryGroup[];
  currentUser: User | null;
  onClose: () => void;
  onSelectGroup?: (group: StoryGroup) => void;
  onStoryDeleted?: (storyId: string) => void;
  onStoryViewed?: (storyId: string) => void;
  onViewersRequested?: (storyId: string) => void;
  onOpenUserProfile?: (userId: string) => void;
}

const ORACLE_CARDS = [
  { id: 0, numeral: 'I', arcana: 'La Estrella (XVII)', msg: 'Un ciclo de sanación y claridad estelar se abre ante ti hoy.' },
  { id: 1, numeral: 'II', arcana: 'La Rueda de la Fortuna (X)', msg: 'Un giro inesperado a tu favor está en marcha. Confía en el sincronismo.' },
  { id: 2, numeral: 'III', arcana: 'La Sacerdotisa (II)', msg: 'Tu intuición ya conoce la respuesta. Escucha tus sueños esta noche.' },
];

function formatRelativeTime(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Ahora mismo';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Hace ${days} d`;
}

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  isOpen,
  storyGroup,
  allGroups = [],
  currentUser,
  onClose,
  onSelectGroup,
  onStoryDeleted,
  onStoryViewed,
  onOpenUserProfile,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMediaLoading, setIsMediaLoading] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const [mediaRetryKey, setMediaRetryKey] = useState(0);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [videoDurationMs, setVideoDurationMs] = useState(15000);

  const [showViewersModal, setShowViewersModal] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archivedStories, setArchivedStories] = useState<Story[]>([]);
  const [loadingArchive, setLoadingArchive] = useState(false);

  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likesCountMap, setLikesCountMap] = useState<Record<string, number>>({});
  const [replyText, setReplyText] = useState('');
  const [replyToast, setReplyToast] = useState<string | null>(null);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [showOracleSticker, setShowOracleSticker] = useState(false);
  const [revealedCardIndex, setRevealedCardIndex] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasHoldingRef = useRef(false);

  const stories = storyGroup?.stories || [];
  const safeIndex = Math.min(currentIndex, Math.max(0, stories.length - 1));
  const currentStory: Story | undefined = stories[safeIndex];
  const isAuthor = Boolean(currentUser && currentStory && currentUser.id === currentStory.userId);

  // Resetear índice y estados al cambiar de usuario o abrir el visor
  useEffect(() => {
    if (!isOpen || !storyGroup) return;
    const firstUnseenIdx = storyGroup.stories.findIndex((s) => !s.hasViewed);
    setCurrentIndex(firstUnseenIdx >= 0 ? firstUnseenIdx : 0);
    setProgress(0);
    setIsPaused(false);
    setMediaError(false);
    setIsMediaLoading(true);
    setShowOracleSticker(false);
    setShowArchiveModal(false);
  }, [isOpen, storyGroup?.userId]);

  // Resetear carga al cambiar de historia dentro del mismo grupo
  useEffect(() => {
    if (!currentStory) return;
    setProgress(0);
    setMediaError(false);
    setIsMediaLoading(true);
    setVideoDurationMs(15000);
    setLikedMap((prev) => ({
      ...prev,
      [currentStory.id]: prev[currentStory.id] ?? Boolean(currentStory.hasLiked),
    }));
    setLikesCountMap((prev) => ({
      ...prev,
      [currentStory.id]: prev[currentStory.id] ?? Number(currentStory.likesCount || 0),
    }));
  }, [currentStory?.id]);

  // Registrar visualización única en BD
  useEffect(() => {
    if (!currentStory || !isOpen) return;
    if (!currentStory.hasViewed && currentUser && currentUser.id !== currentStory.userId) {
      fetch(`/api/stories/${encodeURIComponent(currentStory.id)}/view`, {
        method: 'POST',
      })
        .then(() => {
          onStoryViewed?.(currentStory.id);
        })
        .catch(() => {});
    }
  }, [currentStory?.id, isOpen, currentUser?.id, onStoryViewed]);

  const switchToAdjacentGroup = useCallback(
    (direction: 1 | -1): boolean => {
      if (!storyGroup || !onSelectGroup || allGroups.length <= 1) return false;
      const idx = allGroups.findIndex((g) => g.userId === storyGroup.userId);
      if (idx < 0) return false;
      const nextIdx = idx + direction;
      if (nextIdx >= 0 && nextIdx < allGroups.length) {
        onSelectGroup(allGroups[nextIdx]);
        return true;
      }
      return false;
    },
    [storyGroup, onSelectGroup, allGroups]
  );

  const handleNext = useCallback(() => {
    if (safeIndex < stories.length - 1) {
      setCurrentIndex(safeIndex + 1);
      setProgress(0);
    } else if (!switchToAdjacentGroup(1)) {
      onClose();
    }
  }, [safeIndex, stories.length, switchToAdjacentGroup, onClose]);

  const handlePrev = useCallback(() => {
    if (safeIndex > 0) {
      setCurrentIndex(safeIndex - 1);
      setProgress(0);
    } else {
      switchToAdjacentGroup(-1);
    }
  }, [safeIndex, switchToAdjacentGroup]);

  // Reproducir vídeo con sonido (con fallback seguro si autoplay móvil lo bloquea)
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !currentStory || currentStory.mediaType !== 'video' || !isOpen) return;
    if (isPaused || showViewersModal || showArchiveModal || showOracleSticker) {
      v.pause();
      return;
    }
    v.muted = isVideoMuted;
    v.play().catch(() => {
      // Si el navegador bloquea autoplay con sonido, reproducir silenciado y mostrar botón de sonido
      v.muted = true;
      setIsVideoMuted(true);
      v.play().catch(() => {});
    });
  }, [currentStory?.id, currentStory?.mediaType, isOpen, isPaused, isVideoMuted, showViewersModal, showArchiveModal, showOracleSticker, mediaRetryKey]);

  // Barra de progreso
  useEffect(() => {
    if (!isOpen || !currentStory || isPaused || showViewersModal || showArchiveModal || showOracleSticker || isMediaLoading || mediaError) {
      return;
    }
    const totalDurationMs = currentStory.mediaType === 'video' ? videoDurationMs : 5500;
    const intervalMs = 50;
    const step = (intervalMs / totalDurationMs) * 100;

    progressTimerRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          if (progressTimerRef.current) clearInterval(progressTimerRef.current);
          handleNext();
          return 0;
        }
        return prev + step;
      });
    }, intervalMs);

    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, [isOpen, safeIndex, currentStory?.id, currentStory?.mediaType, isPaused, showViewersModal, showArchiveModal, showOracleSticker, isMediaLoading, mediaError, videoDurationMs, handleNext]);

  // Pausar si la pestaña pierde visibilidad
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        setIsPaused(true);
        videoRef.current?.pause();
      } else {
        setIsPaused(false);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const handleToggleLike = async () => {
    if (!currentStory || !currentUser) return;
    const prevLiked = Boolean(likedMap[currentStory.id]);
    const prevCount = Number(likesCountMap[currentStory.id] || 0);
    setLikedMap((m) => ({ ...m, [currentStory.id]: !prevLiked }));
    setLikesCountMap((m) => ({ ...m, [currentStory.id]: Math.max(0, prevCount + (prevLiked ? -1 : 1)) }));
    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(currentStory.id)}/like`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setLikedMap((m) => ({ ...m, [currentStory.id]: Boolean(data.liked) }));
        setLikesCountMap((m) => ({ ...m, [currentStory.id]: Number(data.likesCount || 0) }));
      }
    } catch {
      setLikedMap((m) => ({ ...m, [currentStory.id]: prevLiked }));
      setLikesCountMap((m) => ({ ...m, [currentStory.id]: prevCount }));
    }
  };

  const handleOpenArchive = async () => {
    setIsPaused(true);
    setShowArchiveModal(true);
    setLoadingArchive(true);
    try {
      const res = await fetch('/api/stories/me/archive');
      if (res.ok) {
        const data = await res.json();
        setArchivedStories(data.stories || []);
      }
    } catch {} finally {
      setLoadingArchive(false);
    }
  };

  const handleDeleteStory = async () => {
    if (!currentStory || !confirm('¿Eliminar esta historia antes de que caduque?')) return;
    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(currentStory.id)}`, { method: 'DELETE' });
      if (res.ok) {
        onStoryDeleted?.(currentStory.id);
        if (stories.length <= 1) {
          onClose();
        } else {
          handleNext();
        }
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'No se pudo eliminar la historia.');
      }
    } catch {
      alert('Error de conexión.');
    }
  };

  const handleSaveToHighlights = async () => {
    if (!currentStory) return;
    const title = prompt('Título para guardar en tus Historias Destacadas:', currentStory.caption?.slice(0, 24) || 'Destacada ✦');
    if (!title) return;
    try {
      const res = await fetch('/api/highlights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          coverUrl: currentStory.mediaUrl,
          storyId: currentStory.id,
        }),
      });
      if (res.ok) {
        setReplyToast('✦ Guardada en tus Historias Destacadas');
        setTimeout(() => setReplyToast(null), 2400);
      }
    } catch {}
  };

  const handleSendStoryReply = async (customText?: string) => {
    if (!currentStory || !currentUser || isSendingReply) return;
    const messageToSend = (customText ?? replyText).trim();
    if (!messageToSend) return;

    setIsSendingReply(true);
    try {
      const convRes = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: currentStory.userId }),
      });
      const convData = await convRes.json();
      if (!convRes.ok || !convData.conversation?.id) {
        throw new Error('No se pudo iniciar conversación');
      }

      const msgRes = await fetch(`/api/conversations/${encodeURIComponent(convData.conversation.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `✨ Respuesta a tu historia: ${messageToSend}`,
          clientMessageId: `story_reply_${Date.now()}`,
        }),
      });
      if (!msgRes.ok) throw new Error('Error al enviar');

      setReplyText('');
      setReplyToast(`✦ Mensaje enviado a ${storyGroup?.userName}`);
      setTimeout(() => setReplyToast(null), 2400);
    } catch {
      alert('No se pudo enviar la respuesta a esta historia.');
    } finally {
      setIsSendingReply(false);
    }
  };

  // Gestos táctiles y ratón: mantener para pausar, swipe lados (cambiar usuario), swipe abajo (cerrar), tap izq/der
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, form, a, [data-story-control]')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    wasHoldingRef.current = false;
    holdTimerRef.current = setTimeout(() => {
      wasHoldingRef.current = true;
      setIsPaused(true);
    }, 180);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const start = pointerStartRef.current;
    pointerStartRef.current = null;

    if (wasHoldingRef.current) {
      wasHoldingRef.current = false;
      setIsPaused(false);
      return;
    }
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Swipe hacia abajo -> cerrar visor
    if (dy > 85 && Math.abs(dy) > Math.abs(dx)) {
      onClose();
      return;
    }
    // Swipe horizontal -> cambiar de usuario
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        if (!switchToAdjacentGroup(1)) onClose();
      } else {
        switchToAdjacentGroup(-1);
      }
      return;
    }
    // Tap izquierda / derecha -> retroceder / avanzar
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.35) {
      handlePrev();
    } else {
      handleNext();
    }
  };

  if (!isOpen || !storyGroup || stories.length === 0 || !currentStory) return null;

  const isLiked = Boolean(likedMap[currentStory.id]);
  const likesCount = Number(likesCountMap[currentStory.id] ?? currentStory.likesCount ?? 0);

  return (
    <div className="story-viewer-root fixed inset-0 z-[80] w-full h-[100dvh] bg-black flex items-center justify-center select-none safe-area-pt safe-area-pb overflow-hidden">
      {/* Contenedor vertical 9:16 inmersivo (100% en móvil, 9:16 centrado en escritorio) */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        className="relative w-full h-full sm:w-auto sm:aspect-[9/16] sm:max-h-[96dvh] bg-black sm:rounded-3xl overflow-hidden flex flex-col justify-between shadow-2xl touch-none"
      >
        {/* Barras superiores de progreso */}
        <div className="absolute top-3 left-3 right-3 z-30 flex items-center gap-1.5 pointer-events-none">
          {stories.map((story, idx) => (
            <div key={story.id} className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#E9DFF5] via-[#D4B46A] to-white transition-[width] duration-75"
                style={{
                  width: idx < safeIndex ? '100%' : idx === safeIndex ? `${progress}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Header: Autor, tiempo transcurrido y acciones */}
        <div
          data-story-control="true"
          className="absolute top-6 left-3 right-3 z-30 flex justify-between items-center bg-gradient-to-b from-black/75 via-black/40 to-transparent px-2 py-2 rounded-2xl gap-2"
        >
          <button
            type="button"
            onClick={() => {
              if (onOpenUserProfile) {
                onClose();
                onOpenUserProfile(storyGroup.userId);
              }
            }}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <img
              src={storyGroup.userAvatar || '/avatars/kabaly-spirit.jpg'}
              alt={storyGroup.userName}
              className="w-9 h-9 rounded-full object-cover border-2 border-[#D4B46A] shrink-0"
            />
            <div className="min-w-0">
              <p className="story-hud-text text-xs font-bold text-white truncate">{storyGroup.userName}</p>
              <span className="story-hud-muted text-[10px] text-white/80 block">
                {formatRelativeTime(currentStory.createdAt)}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {currentStory.mediaType === 'video' && (
              <button
                type="button"
                onClick={() => setIsVideoMuted((m) => !m)}
                className="w-8 h-8 rounded-full bg-black/55 border border-white/20 text-white flex items-center justify-center"
                title={isVideoMuted ? 'Activar sonido' : 'Silenciar'}
              >
                <span className="material-symbols-outlined text-base">
                  {isVideoMuted ? 'volume_off' : 'volume_up'}
                </span>
              </button>
            )}

            {isAuthor && (
              <>
                <button
                  type="button"
                  onClick={handleSaveToHighlights}
                  className="px-2 py-1 rounded-full bg-black/55 border border-[#D4B46A]/60 text-[#FDE68A] text-[10px] font-bold"
                  title="Guardar en Historias Destacadas"
                >
                  ✦ Destacar
                </button>
                <button
                  type="button"
                  onClick={handleOpenArchive}
                  className="w-8 h-8 rounded-full bg-black/55 border border-white/20 text-white flex items-center justify-center"
                  title="Archivo de historias"
                >
                  <span className="material-symbols-outlined text-base">inventory_2</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteStory}
                  className="w-8 h-8 rounded-full bg-black/55 border border-red-400/50 text-red-300 flex items-center justify-center"
                  title="Eliminar historia"
                >
                  <span className="material-symbols-outlined text-base">delete</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-black/55 border border-white/25 text-white flex items-center justify-center"
              title="Cerrar"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        </div>

        {/* Toast de confirmación */}
        {replyToast && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 z-40 bg-[#30233E]/95 border border-[#D4B46A] text-white px-4 py-1.5 rounded-full text-xs font-bold shadow-2xl whitespace-nowrap">
            {replyToast}
          </div>
        )}

        {/* Contenido Media a pantalla completa 9:16 */}
        <div className="relative w-full h-full flex items-center justify-center bg-black">
          {isMediaLoading && !mediaError && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/70">
              <span className="text-2xl text-[#D4B46A] animate-spin">✦</span>
              <span className="text-xs text-white/80">Cargando historia...</span>
            </div>
          )}

          {mediaError ? (
            <div className="z-20 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <span className="material-symbols-outlined text-4xl text-[#D4B46A]">broken_image</span>
              <p className="text-xs text-white/90 max-w-xs">
                No se pudo cargar el archivo multimedia de esta historia.
              </p>
              <button
                type="button"
                data-story-control="true"
                onClick={() => {
                  setMediaError(false);
                  setIsMediaLoading(true);
                  setMediaRetryKey((k) => k + 1);
                }}
                className="px-4 py-2 rounded-full bg-[#79529D] text-white text-xs font-bold"
              >
                Reintentar
              </button>
            </div>
          ) : currentStory.mediaType === 'image' ? (
            <img
              key={`${currentStory.id}-${mediaRetryKey}`}
              src={optimizeImageUrl(currentStory.mediaUrl, { width: 1080 })}
              alt={currentStory.caption || 'Historia'}
              decoding="async"
              onLoad={() => setIsMediaLoading(false)}
              onError={() => {
                setIsMediaLoading(false);
                setMediaError(true);
              }}
              className="w-full h-full object-contain bg-black"
            />
          ) : (
            <video
              key={`${currentStory.id}-${mediaRetryKey}`}
              ref={videoRef}
              src={optimizeVideoUrl(currentStory.mediaUrl)}
              poster={getVideoPosterUrl(currentStory.mediaUrl)}
              preload="auto"
              autoPlay
              playsInline
              muted={isVideoMuted}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setVideoDurationMs(Math.min(Math.max(dur * 1000, 3000), 60000));
                }
              }}
              onLoadedData={() => setIsMediaLoading(false)}
              onCanPlay={() => setIsMediaLoading(false)}
              onError={() => {
                setIsMediaLoading(false);
                setMediaError(true);
              }}
              onEnded={handleNext}
              className="w-full h-full object-contain bg-black"
            />
          )}

          {/* Aviso de desbloqueo de sonido si el navegador silenció el vídeo */}
          {currentStory.mediaType === 'video' && isVideoMuted && !isMediaLoading && !mediaError && (
            <button
              type="button"
              data-story-control="true"
              onClick={() => {
                setIsVideoMuted(false);
                if (videoRef.current) {
                  videoRef.current.muted = false;
                  videoRef.current.play().catch(() => {});
                }
              }}
              className="absolute bottom-28 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full bg-[#79529D] text-white text-xs font-bold flex items-center gap-1.5 shadow-xl"
            >
              <span className="material-symbols-outlined text-sm">volume_up</span>
              <span>Activar sonido</span>
            </button>
          )}
        </div>

        {/* Footer: Caption, Likes, Vistas (propietario) o Respuesta DM (espectador) */}
        <div
          data-story-control="true"
          className="absolute bottom-3 left-3 right-3 z-30 space-y-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-4"
        >
          {currentStory.caption && (
            <div className="bg-black/65 backdrop-blur-md border border-white/15 rounded-2xl px-3.5 py-2 text-center">
              <p className="story-hud-text text-xs text-white font-medium leading-relaxed">
                {currentStory.caption}
              </p>
            </div>
          )}

          {isAuthor ? (
            <div className="flex items-center justify-between gap-2 bg-black/70 backdrop-blur-md border border-white/15 rounded-2xl px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setShowViewersModal(true)}
                className="flex items-center gap-1.5 text-xs font-bold text-white"
              >
                <span className="material-symbols-outlined text-base text-[#D4B46A]">visibility</span>
                <span>{currentStory.viewsCount || 0} visualizaciones</span>
              </button>
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-300">
                <span className="material-symbols-outlined text-base filled text-rose-400">favorite</span>
                <span>{likesCount} likes</span>
              </div>
            </div>
          ) : (
            currentUser && (
              <div className="flex items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendStoryReply();
                  }}
                  className="flex-1 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={replyText}
                    onFocus={() => setIsPaused(true)}
                    onBlur={() => setIsPaused(false)}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Responder a ${storyGroup.userName}...`}
                    className="flex-1 rounded-full px-4 py-2.5 text-xs bg-black/70 border border-white/25 text-white placeholder-white/70 outline-none focus:border-[#D4B46A]"
                  />
                  {replyText.trim() && (
                    <button
                      type="submit"
                      disabled={isSendingReply}
                      className="px-3.5 py-2.5 rounded-full bg-[#79529D] text-white text-xs font-bold shrink-0"
                    >
                      Enviar
                    </button>
                  )}
                </form>

                {/* Botón de Like independiente */}
                <button
                  type="button"
                  onClick={handleToggleLike}
                  className={`px-3 py-2.5 rounded-full border flex items-center gap-1 text-xs font-bold transition-transform active:scale-90 ${
                    isLiked
                      ? 'bg-rose-600/30 border-rose-400 text-rose-300'
                      : 'bg-black/70 border-white/25 text-white'
                  }`}
                  title={isLiked ? 'Quitar me gusta' : 'Me gusta'}
                >
                  <span className={`material-symbols-outlined text-base ${isLiked ? 'filled text-rose-400' : ''}`}>
                    favorite
                  </span>
                  {likesCount > 0 && <span>{likesCount}</span>}
                </button>
              </div>
            )
          )}
        </div>

        {/* Sticker interactivo Oráculo (si se activa) */}
        {showOracleSticker && (
          <div
            data-story-control="true"
            className="absolute inset-x-4 top-24 z-40 bg-[#1A1026]/95 border border-[#D4B46A] rounded-3xl p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#D4B46A]">
                ✦ Oráculo de {storyGroup.userName}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowOracleSticker(false);
                  setIsPaused(false);
                }}
                className="text-white/80 text-xs"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ORACLE_CARDS.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setRevealedCardIndex(idx)}
                  className="aspect-[2/3] rounded-2xl border border-[#D4B46A]/60 bg-[#2E1B47] p-2 flex flex-col items-center justify-center text-white text-[10px] font-bold"
                >
                  <span>{card.numeral}</span>
                  <span className="text-base my-1">{revealedCardIndex === idx ? '🔮' : '✦'}</span>
                  <span className="text-center leading-tight">
                    {revealedCardIndex === idx ? card.arcana : 'Revelar'}
                  </span>
                </button>
              ))}
            </div>
            {revealedCardIndex !== null && (
              <p className="text-xs text-white/90 text-center">{ORACLE_CARDS[revealedCardIndex].msg}</p>
            )}
          </div>
        )}

        {/* Modal de Archivo de Historias del Propietario */}
        {showArchiveModal && (
          <div
            data-story-control="true"
            className="absolute inset-0 z-50 bg-black/92 backdrop-blur-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <h3 className="font-cinzel text-sm font-bold text-white">Archivo de tus Historias</h3>
              <button
                type="button"
                onClick={() => {
                  setShowArchiveModal(false);
                  setIsPaused(false);
                }}
                className="text-white/80 hover:text-white text-sm font-bold"
              >
                Cerrar ✕
              </button>
            </div>
            {loadingArchive ? (
              <p className="text-xs text-white/75 text-center py-8">Cargando archivo...</p>
            ) : archivedStories.length === 0 ? (
              <p className="text-xs text-white/75 text-center py-8">Aún no tienes historias archivadas.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 overflow-y-auto flex-1">
                {archivedStories.map((st) => (
                  <div key={st.id} className="relative aspect-[9/16] rounded-xl overflow-hidden border border-white/15 bg-black">
                    {st.mediaType === 'video' ? (
                      <video src={st.mediaUrl} muted playsInline className="w-full h-full object-cover" />
                    ) : (
                      <img src={st.mediaUrl} alt="" className="w-full h-full object-cover" />
                    )}
                    <div className="absolute bottom-1 left-1 right-1 bg-black/70 rounded-lg px-1.5 py-0.5 text-[9px] text-white flex justify-between">
                      <span>👁 {st.viewsCount || 0}</span>
                      <span>♥ {st.likesCount || 0}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal de Visualizadores */}
      {showViewersModal && (
        <StoryViewersModal
          isOpen={showViewersModal}
          storyId={currentStory.id}
          onClose={() => {
            setShowViewersModal(false);
            setIsPaused(false);
          }}
        />
      )}
    </div>
  );
};

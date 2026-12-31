import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveAudioEngine,
  KABALY_AUDIO_TRACKS,
  KabalyAudioTrack,
  loadFavoriteTrackIds,
  MusicCategory,
  saveFavoriteTrackIds,
  startKabalyTrackPlayback,
} from '../utils/kabalyAudioLibrary';

interface MusicLibraryDrawerProps {
  isOpen: boolean;
  selectedTrackId: string | null;
  musicVolume: number;
  originalVolume: number;
  musicStartSec: number;
  onSelectTrack: (track: KabalyAudioTrack | null) => void;
  onChangeMusicVolume: (vol: number) => void;
  onChangeOriginalVolume: (vol: number) => void;
  onChangeMusicStartSec: (sec: number) => void;
  onClose: () => void;
}

const CATEGORY_TABS: { id: MusicCategory; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'originales', label: 'Originales Kabaly' },
  { id: 'ambiental', label: 'Ambiental' },
  { id: 'fantasia', label: 'Fantasía' },
  { id: 'favoritos', label: 'Favoritos' },
];

export const MusicLibraryDrawer: React.FC<MusicLibraryDrawerProps> = ({
  isOpen,
  selectedTrackId,
  musicVolume,
  originalVolume,
  musicStartSec,
  onSelectTrack,
  onChangeMusicVolume,
  onChangeOriginalVolume,
  onChangeMusicStartSec,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<MusicCategory>('todos');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteTrackIds());
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const engineRef = useRef<ActiveAudioEngine | null>(null);

  const stopPreview = () => {
    if (engineRef.current) {
      engineRef.current.stop();
      engineRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setPreviewTrackId(null);
  };

  useEffect(() => {
    if (!isOpen) stopPreview();
    return () => stopPreview();
  }, [isOpen]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setVolume(musicVolume);
    }
  }, [musicVolume]);

  const togglePreview = (track: KabalyAudioTrack) => {
    if (previewTrackId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      engineRef.current = startKabalyTrackPlayback(ctx, track, ctx.destination, musicVolume, musicStartSec);
      setPreviewTrackId(track.id);
    } catch {
      stopPreview();
    }
  };

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = favoriteIds.includes(id)
      ? favoriteIds.filter((x) => x !== id)
      : [...favoriteIds, id];
    setFavoriteIds(next);
    saveFavoriteTrackIds(next);
  };

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return KABALY_AUDIO_TRACKS.filter((t) => {
      if (activeCategory === 'favoritos' && !favoriteIds.includes(t.id)) return false;
      if (activeCategory !== 'todos' && activeCategory !== 'favoritos' && t.category !== activeCategory) {
        return false;
      }
      if (q) {
        return (
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.mood.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [search, activeCategory, favoriteIds]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#181124] border border-[#D4B46A]/35 text-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[#E5B54F] text-lg">music_note</span>
              Biblioteca Musical de Kabaly
            </h3>
            <p className="text-[11px] text-white/70">
              Audios originales libres de derechos autorizados para tus publicaciones
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
            aria-label="Cerrar biblioteca musical"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Buscador y categorías */}
        <div className="p-3.5 space-y-2.5 border-b border-white/10">
          <div className="relative">
            <span className="material-symbols-outlined text-white/60 text-base absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar canción, estilo o ambiente..."
              className="w-full bg-white/10 border border-white/20 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-white/55 outline-none focus:border-[#E5B54F]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                  activeCategory === tab.id
                    ? 'bg-[#E5B54F] text-[#1C102E]'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Listado de canciones */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {selectedTrackId && (
            <button
              type="button"
              onClick={() => {
                stopPreview();
                onSelectTrack(null);
              }}
              className="w-full px-3 py-2 rounded-xl bg-red-500/20 border border-red-400/40 text-red-100 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-red-500/30"
            >
              <span className="material-symbols-outlined text-base">volume_off</span>
              Quitar música (usar solo audio original)
            </button>
          )}

          {filteredTracks.length === 0 ? (
            <div className="py-10 text-center text-xs text-white/65">
              No se encontraron audios con ese filtro.
            </div>
          ) : (
            filteredTracks.map((track) => {
              const isSelected = selectedTrackId === track.id;
              const isPlaying = previewTrackId === track.id;
              const isFav = favoriteIds.includes(track.id);
              return (
                <div
                  key={track.id}
                  onClick={() => togglePreview(track)}
                  className={`p-3 rounded-2xl border flex items-center gap-3 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#79529D]/35 border-[#E5B54F]'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePreview(track);
                    }}
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isPlaying ? 'bg-[#E5B54F] text-[#1C102E]' : 'bg-[#79529D] text-white'
                    }`}
                    title={isPlaying ? 'Detener vista previa' : 'Escuchar vista previa'}
                  >
                    <span className="material-symbols-outlined text-xl">
                      {isPlaying ? 'stop' : 'play_arrow'}
                    </span>
                  </button>

                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-white truncate">{track.title}</p>
                    <p className="text-[11px] text-white/70 truncate">
                      {track.artist} · {track.mood} · {track.durationSec}s
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => toggleFavorite(track.id, e)}
                    className="p-1.5 text-white/80 hover:text-[#E5B54F]"
                    title={isFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                  >
                    <span className="material-symbols-outlined text-lg">
                      {isFav ? 'star' : 'star_outline'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      stopPreview();
                      onSelectTrack(track);
                      onClose();
                    }}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                      isSelected
                        ? 'bg-[#E5B54F] text-[#1C102E]'
                        : 'bg-white/15 hover:bg-[#E5B54F] text-white hover:text-[#1C102E]'
                    }`}
                  >
                    {isSelected ? 'Activa ✓' : 'Usar'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Controles de fragmento y mezcla de volumen */}
        <div className="p-3.5 border-t border-white/10 bg-black/40 space-y-2.5">
          <div className="flex items-center justify-between gap-3 text-[11px] text-white">
            <span className="font-semibold shrink-0">Fragmento inicio: {musicStartSec}s</span>
            <input
              type="range"
              min={0}
              max={45}
              step={1}
              value={musicStartSec}
              onChange={(e) => onChangeMusicStartSec(Number(e.target.value))}
              className="w-full accent-[#E5B54F]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-[11px] text-white">
            <label className="space-y-1">
              <span className="flex justify-between font-semibold">
                <span>Música</span>
                <span className="text-[#E5B54F]">{Math.round(musicVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicVolume}
                onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
                className="w-full accent-[#E5B54F]"
              />
            </label>
            <label className="space-y-1">
              <span className="flex justify-between font-semibold">
                <span>Audio original</span>
                <span className="text-[#E5B54F]">{Math.round(originalVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={originalVolume}
                onChange={(e) => onChangeOriginalVolume(Number(e.target.value))}
                className="w-full accent-[#E5B54F]"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Category, Video } from '../types';
import { getSecureToken } from '../utils/nativeBridge';
import { FabricPhotoEditor } from './FabricPhotoEditor';
import { KabalyEffectCanvas } from './KabalyEffectCanvas';
import { MusicLibraryDrawer } from './MusicLibraryDrawer';
import { playShutterSound } from '../utils/soundEffects';
import {
  ActiveAudioEngine,
  KabalyAudioTrack,
  startKabalyTrackPlayback,
} from '../utils/kabalyAudioLibrary';
import {
  computeFilterCss,
  KABALY_ANIMATED_EFFECTS,
  KABALY_VISUAL_FILTERS,
  KabalyEffectId,
} from '../utils/kabalyFiltersAndEffects';
import {
  captureVideoCoverFrame,
  exportEditedPhoto,
  exportEditedVideo,
  MediaEditOptions,
  TransitionType,
} from '../utils/mediaExportPipeline';

const QUICK_STICKERS = ['✨', '🌙', '🔮', '🪐', '🕯️', '💫', '🦋', '🧿', '💜', '🌟'];
const TEXT_COLORS = ['#FFFFFF', '#E5B54F', '#E9DFF5', '#F5DFE8', '#30233E'];
const SPEED_OPTIONS = [0.5, 1, 1.5, 2];
const TIMER_OPTIONS: (0 | 3 | 10)[] = [0, 3, 10];
const TRANSITIONS: { id: TransitionType; label: string }[] = [
  { id: 'none', label: 'Ninguna' },
  { id: 'fade', label: 'Fundido' },
  { id: 'gold_flash', label: 'Destello dorado' },
  { id: 'zoom', label: 'Zoom suave' },
];

export type StudioMode = 'foto' | 'reels' | 'historia' | 'live';
type EditorPanel = 'none' | 'filters' | 'effects' | 'clips' | 'text' | 'framing' | 'publish';

interface CreatePostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPostCreated: (post: Video) => void;
  onStoryCreated?: () => void;
  onStartLive?: () => void;
  initialMode?: StudioMode;
}

const CATEGORIES: Category[] = [
  'Tarot',
  'Astrología',
  'Horóscopo',
  'Runas',
  'Péndulo',
  'Numerología',
  'Reiki',
  'Lunas',
  'Rituales',
];

export const CreatePostModal: React.FC<CreatePostModalProps> = ({
  isOpen,
  onClose,
  onPostCreated,
  onStoryCreated,
  onStartLive,
  initialMode = 'reels',
}) => {
  const [studioMode, setStudioMode] = useState<StudioMode>(initialMode);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [countdownTimer, setCountdownTimer] = useState<0 | 3 | 10>(0);
  const [countdownRemaining, setCountdownRemaining] = useState<number>(0);

  // Zoom natural (1.0x sin ampliación involuntaria; pellizco habilitado si el usuario hace zoom)
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; hardware: boolean }>({
    min: 1,
    max: 3,
    hardware: false,
  });
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);

  // Contenido capturado / seleccionado y editor a pantalla completa
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [mediaType, setMediaType] = useState<'image' | 'video'>('video');
  const [showEditor, setShowEditor] = useState(false);
  const [activeEditorPanel, setActiveEditorPanel] = useState<EditorPanel>('none');

  // Filtros visuales reales (11) + intensidad (0-100%)
  const [filterId, setFilterId] = useState<string>('natural');
  const [filterIntensity, setFilterIntensity] = useState<number>(80);

  // Efectos animados exclusivos de Kabaly (9 ambientales)
  const [effectId, setEffectId] = useState<KabalyEffectId>('none');

  // Biblioteca musical real de Kabaly
  const [selectedTrack, setSelectedTrack] = useState<KabalyAudioTrack | null>(null);
  const [showMusicDrawer, setShowMusicDrawer] = useState(false);
  const [musicVolume, setMusicVolume] = useState<number>(0.75);
  const [originalVolume, setOriginalVolume] = useState<number>(1);
  const [musicStartSec, setMusicStartSec] = useState<number>(0);

  // Herramientas de edición de vídeo
  const [videoDurationSec, setVideoDurationSec] = useState<number>(15);
  const [trimStartSec, setTrimStartSec] = useState<number>(0);
  const [trimEndSec, setTrimEndSec] = useState<number>(15);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [transition, setTransition] = useState<TransitionType>('none');
  const [coverTimeSec, setCoverTimeSec] = useState<number>(0);
  const [splitMarkers, setSplitMarkers] = useState<number[]>([]);

  // Textos, stickers, encuadre y flash
  const [overlayText, setOverlayText] = useState('');
  const [overlayTextColor, setOverlayTextColor] = useState('#FFFFFF');
  const [selectedStickers, setSelectedStickers] = useState<string[]>([]);
  const [framingMode, setFramingMode] = useState<'contain' | 'cover'>('contain');
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [screenFlash, setScreenFlash] = useState(false);
  const [showFabricEditor, setShowFabricEditor] = useState(false);

  // Metadatos de publicación
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('Tarot');
  const [isExclusive, setIsExclusive] = useState(false);
  const [priceCoins, setPriceCoins] = useState(100);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `idemp_${Date.now()}_${Math.random().toString(36).slice(2)}`
  );

  // Estado de exportación y subida
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'processing' | 'uploading' | 'saving' | 'done' | 'error'>('idle');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [publishSuccessToast, setPublishSuccessToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const editorVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appendClipInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioEngineRef = useRef<ActiveAudioEngine | null>(null);

  const stopPreviewMusic = useCallback(() => {
    if (previewAudioEngineRef.current) {
      previewAudioEngineRef.current.stop();
      previewAudioEngineRef.current = null;
    }
    if (previewAudioCtxRef.current) {
      previewAudioCtxRef.current.close().catch(() => {});
      previewAudioCtxRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    stopPreviewMusic();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setCameraStream(null);
    setIsRecording(false);
    setCountdownRemaining(0);
  }, [stopPreviewMusic]);

  const applyCameraZoom = useCallback(
    (targetZoom: number) => {
      const clamped = Math.max(zoomRange.min, Math.min(zoomRange.max, Number(targetZoom.toFixed(2))));
      setZoomLevel(clamped);
      const track = mediaStreamRef.current?.getVideoTracks()?.[0];
      if (track && zoomRange.hardware) {
        try {
          track.applyConstraints({ advanced: [{ zoom: clamped } as any] }).catch(() => {});
        } catch {}
      }
    },
    [zoomRange]
  );

  const startCamera = useCallback(async (targetFacing: 'user' | 'environment') => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Tu navegador no permite acceso directo a la cámara. Puedes subir fotos o vídeos desde tu galería.');
      return;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    // Encuadre natural sin forzar recortes verticales que provocan zoom digital en móviles
    const videoConstraint: MediaTrackConstraints = {
      facingMode: { ideal: targetFacing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    };

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: true });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (err: any) {
          setCameraError(
            `No se pudo abrir la cámara (${err?.name || 'permiso denegado'}). Usa el botón de Galería o concede permiso en tu navegador.`
          );
          return;
        }
      }
    }

    // Restablecer zoom de hardware al mínimo natural (1.0x) para evitar ampliación involuntaria
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
      try {
        const caps: any = videoTrack.getCapabilities();
        if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
          const minZ = Math.max(1, caps.zoom.min);
          const maxZ = Math.min(5, Math.max(minZ + 1, caps.zoom.max));
          setZoomRange({ min: minZ, max: maxZ, hardware: true });
          setZoomLevel(minZ);
          await videoTrack.applyConstraints({ advanced: [{ zoom: minZ } as any] }).catch(() => {});
        } else {
          setZoomRange({ min: 1, max: 3, hardware: false });
          setZoomLevel(1);
        }
      } catch {
        setZoomRange({ min: 1, max: 3, hardware: false });
        setZoomLevel(1);
      }
    } else {
      setZoomRange({ min: 1, max: 3, hardware: false });
      setZoomLevel(1);
    }

    mediaStreamRef.current = stream;
    setCameraStream(stream);

    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = stream;
      videoPreviewRef.current.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setStudioMode(initialMode);
    setFacingMode('user');
    setShowEditor(false);
    setActiveEditorPanel('none');
    setErrorMessage('');
    setFramingMode('contain');
    startCamera('user');

    return () => {
      stopCamera();
    };
  }, [isOpen, initialMode, startCamera, stopCamera]);

  // Sincronizar velocidad y volumen en la vista previa del editor
  useEffect(() => {
    const vid = editorVideoRef.current;
    if (!vid || !showEditor || mediaType !== 'video') return;
    vid.playbackRate = playbackSpeed;
    vid.volume = Math.max(0, Math.min(1, originalVolume));
  }, [playbackSpeed, originalVolume, showEditor, mediaType]);

  // Sincronizar música seleccionada en la vista previa del editor
  useEffect(() => {
    stopPreviewMusic();
    if (!showEditor || !selectedTrack || showMusicDrawer) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      previewAudioCtxRef.current = ctx;
      previewAudioEngineRef.current = startKabalyTrackPlayback(
        ctx,
        selectedTrack,
        ctx.destination,
        musicVolume,
        musicStartSec
      );
    } catch {}
    return () => stopPreviewMusic();
  }, [showEditor, selectedTrack, musicStartSec, showMusicDrawer, stopPreviewMusic]);

  useEffect(() => {
    if (previewAudioEngineRef.current) {
      previewAudioEngineRef.current.setVolume(musicVolume);
    }
  }, [musicVolume]);

  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const timer = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  if (!isOpen) return null;

  const activeFilterCss = computeFilterCss(filterId, filterIntensity);

  const attachVideoRef = (el: HTMLVideoElement | null) => {
    videoPreviewRef.current = el;
    const s = cameraStream || mediaStreamRef.current;
    if (el && s && el.srcObject !== s) {
      el.srcObject = s;
      el.play().catch(() => {});
    }
  };

  // Gesto de pellizco (pinch-to-zoom) en cámara
  const handleCameraTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoomLevel;
    }
  };

  const handleCameraTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      applyCameraZoom(pinchStartZoomRef.current * ratio);
    }
  };

  const handleCameraTouchEnd = () => {
    pinchStartDistRef.current = null;
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    startCamera(nextFacing);
  };

  const handleToggleFlash = async () => {
    const next = !flashEnabled;
    setFlashEnabled(next);
    const track = mediaStreamRef.current?.getVideoTracks()?.[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({ advanced: [{ torch: next } as any] });
      } catch {}
    }
  };

  const handleCapturePhoto = () => {
    const videoEl = videoPreviewRef.current;
    if (!videoEl || !videoEl.videoWidth) {
      fileInputRef.current?.click();
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    playShutterSound();
    if (flashEnabled) {
      setScreenFlash(true);
      setTimeout(() => setScreenFlash(false), 180);
    }

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `kabaly_foto_${Date.now()}.jpg`, { type: 'image/jpeg' });
        previewUrls.forEach((u) => URL.revokeObjectURL(u));
        setSelectedFiles([file]);
        setMediaType('image');
        setPreviewUrls([URL.createObjectURL(file)]);
        setShowEditor(true);
        setActiveEditorPanel('filters');
      },
      'image/jpeg',
      0.94
    );
  };

  const beginActualRecording = () => {
    const stream = mediaStreamRef.current;
    if (!stream) {
      fileInputRef.current?.click();
      return;
    }
    recordedChunksRef.current = [];
    const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    try {
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'video/webm' });
        if (blob.size > 0) {
          const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
          const file = new File([blob], `kabaly_${studioMode}_${Date.now()}.${ext}`, {
            type: blob.type || 'video/webm',
          });
          previewUrls.forEach((u) => URL.revokeObjectURL(u));
          setSelectedFiles([file]);
          setMediaType('video');
          setPreviewUrls([URL.createObjectURL(file)]);
          setShowEditor(true);
          setActiveEditorPanel('filters');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
    } catch {
      setErrorMessage('Tu navegador no soporta grabación directa. Puedes subir el vídeo desde tu galería.');
    }
  };

  const handleToggleRecording = () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    if (countdownTimer > 0) {
      setCountdownRemaining(countdownTimer);
      let rem = countdownTimer;
      const iv = window.setInterval(() => {
        rem -= 1;
        setCountdownRemaining(rem);
        if (rem <= 0) {
          window.clearInterval(iv);
          beginActualRecording();
        }
      }, 1000);
      return;
    }

    beginActualRecording();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const first = files[0];
    const isVideo = first.type.startsWith('video');
    const validFiles = isVideo ? [first] : files.slice(0, 10);

    for (const f of validFiles) {
      if (f.size > 50 * 1024 * 1024) {
        setErrorMessage(`El archivo ${f.name} supera el límite de 50MB.`);
        return;
      }
    }

    setErrorMessage('');
    previewUrls.forEach((u) => URL.revokeObjectURL(u));
    setSelectedFiles(validFiles);
    setMediaType(isVideo ? 'video' : 'image');
    setPreviewUrls(validFiles.map((f) => URL.createObjectURL(f)));
    setShowEditor(true);
    setActiveEditorPanel('filters');
  };

  const handleAppendClip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('video')) return;
    if (file.size > 50 * 1024 * 1024) {
      setErrorMessage('El clip adicional supera el límite de 50MB.');
      return;
    }
    setSelectedFiles((prev) => [...prev, file]);
    setPreviewUrls((prev) => [...prev, URL.createObjectURL(file)]);
    if (appendClipInputRef.current) appendClipInputRef.current.value = '';
  };

  const handleDiscardCapture = () => {
    stopPreviewMusic();
    setSelectedFiles([]);
    previewUrls.forEach((u) => URL.revokeObjectURL(u));
    setPreviewUrls([]);
    setShowEditor(false);
    setActiveEditorPanel('none');
    setSplitMarkers([]);
    setTrimStartSec(0);
    setErrorMessage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const uploadSingleFile = (
    file: File,
    uploadCategory: string,
    authToken: string | null,
    onChunkProgress: (pct: number) => void
  ): Promise<any> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/upload?category=${encodeURIComponent(uploadCategory)}`);
      if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onChunkProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            onChunkProgress(100);
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || 'Fallo al subir el archivo multimedia.'));
          }
        } catch {
          reject(new Error('Respuesta inválida del servidor al subir el archivo.'));
        }
      };
      xhr.onerror = () => reject(new Error('Error de red al subir el archivo multimedia.'));
      const formData = new FormData();
      formData.append('file', file);
      xhr.send(formData);
    });

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) return;

    if (studioMode !== 'historia' && title.trim().length < 3) {
      setErrorMessage('Escribe un título de al menos 3 caracteres.');
      return;
    }

    stopPreviewMusic();
    setErrorMessage('');
    setUploadStatus('processing');
    setUploadProgress(5);
    setPublishSuccessToast(null);

    const editOptions: MediaEditOptions = {
      filterId,
      filterIntensity,
      effectId,
      overlayText,
      overlayTextColor,
      stickers: selectedStickers,
      framingMode,
      trimStartSec,
      trimEndSec,
      playbackSpeed,
      transition,
      originalVolume,
      musicTrackId: selectedTrack?.id || null,
      musicVolume,
      musicStartSec,
      coverTimeSec,
    };

    try {
      const token = await getSecureToken();
      const uploadCategory =
        studioMode === 'historia' ? 'stories' : studioMode === 'reels' ? 'reels' : 'posts';

      // 1. Exportar realmente filtros, efectos, textos, stickers, recorte, velocidad y música
      let filesToUpload: File[] = [];
      let customCoverFile: File | null = null;

      if (mediaType === 'image') {
        const processed: File[] = [];
        for (let i = 0; i < previewUrls.length; i++) {
          const hasEdits =
            (filterId !== 'natural' && filterIntensity > 0) ||
            effectId !== 'none' ||
            Boolean(overlayText.trim()) ||
            selectedStickers.length > 0;
          if (hasEdits) {
            const edited = await exportEditedPhoto(previewUrls[i], editOptions);
            processed.push(edited);
          } else {
            processed.push(selectedFiles[i]);
          }
          setUploadProgress(Math.round(((i + 1) / previewUrls.length) * 35));
        }
        filesToUpload = processed;
      } else {
        const editedVideo = await exportEditedVideo(previewUrls, editOptions, (pct) => {
          setUploadProgress(Math.round(pct * 0.4));
        });
        filesToUpload = [editedVideo];
        if (coverTimeSec > 0.05) {
          customCoverFile = await captureVideoCoverFrame(previewUrls[0], coverTimeSec, editOptions);
        }
      }

      // 2. Subir archivos procesados a Cloudinary (`kabaly/<categoría>`) o servidor
      setUploadStatus('uploading');
      const uploadedUrls: string[] = [];
      let detectedType: 'image' | 'video' = mediaType;
      let firstThumb = '';

      for (let i = 0; i < filesToUpload.length; i++) {
        const uploadData = await uploadSingleFile(filesToUpload[i], uploadCategory, token, (pct) => {
          const overall = 40 + Math.round(((i + pct / 100) / filesToUpload.length) * 55);
          setUploadProgress(Math.min(96, overall));
        });
        uploadedUrls.push(uploadData.url);
        detectedType = uploadData.mediaType || detectedType;
        if (!firstThumb) firstThumb = uploadData.thumbnailUrl || uploadData.url;
      }

      if (customCoverFile) {
        const coverUp = await uploadSingleFile(customCoverFile, 'thumbnails', token, () => {});
        if (coverUp?.url) firstThumb = coverUp.url;
      }

      setUploadProgress(100);
      setUploadStatus('saving');

      const extraCaptionParts: string[] = [];
      if (selectedTrack) extraCaptionParts.push(`🎵 ${selectedTrack.title} — ${selectedTrack.artist}`);
      const extraMeta = extraCaptionParts.join(' · ');

      if (studioMode === 'historia') {
        const finalCaption = [title.trim() || description.trim(), extraMeta].filter(Boolean).join(' · ');
        const storyRes = await fetch('/api/stories', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            mediaUrl: uploadedUrls[0],
            mediaType: detectedType,
            caption: finalCaption || undefined,
          }),
        });
        const storyData = await storyRes.json();
        if (!storyRes.ok) throw new Error(storyData.error || 'Error al publicar la historia.');

        setUploadStatus('done');
        setPublishSuccessToast('¡Historia publicada con éxito ✦!');
        onStoryCreated?.();
        setTimeout(() => {
          handleDiscardCapture();
          setTitle('');
          setDescription('');
          setUploadStatus('idle');
          setUploadProgress(0);
          setPublishSuccessToast(null);
          stopCamera();
          onClose();
        }, 900);
        return;
      }

      const postRes = await fetch('/api/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title: title.trim(),
          description: [description.trim(), extraMeta].filter(Boolean).join('\n'),
          category,
          videoUrl: uploadedUrls[0],
          mediaUrls: uploadedUrls.length > 1 ? uploadedUrls : undefined,
          thumbnailUrl: firstThumb,
          mediaType: detectedType,
          isExclusive,
          priceCoins: isExclusive ? Math.max(1, priceCoins) : 0,
        }),
      });
      const postData = await postRes.json();
      if (!postRes.ok) throw new Error(postData.error || 'No se pudo publicar.');

      onPostCreated(postData.post);
      setUploadStatus('done');
      setPublishSuccessToast('¡Publicación compartida con éxito ✦!');
      setTimeout(() => {
        handleDiscardCapture();
        setTitle('');
        setDescription('');
        setIsExclusive(false);
        setIdempotencyKey(`idemp_${Date.now()}_${Math.random().toString(36).slice(2)}`);
        setUploadStatus('idle');
        setUploadProgress(0);
        setPublishSuccessToast(null);
        stopCamera();
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMessage(err.message || 'Ocurrió un error al procesar y publicar.');
      setUploadStatus('error');
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Escala visual solo cuando el dispositivo no soporta zoom de hardware
  const digitalScale = !zoomRange.hardware && zoomLevel > 1 ? zoomLevel : 1;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black flex flex-col w-full h-[100dvh] overflow-hidden select-none text-white"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple={studioMode === 'foto'}
        accept={studioMode === 'reels' ? 'video/*' : 'video/*,image/*'}
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={appendClipInputRef}
        type="file"
        accept="video/*"
        onChange={handleAppendClip}
        className="hidden"
      />

      {/* FULLSCREEN VIEWPORT (CAMERA OR EDITOR PREVIEW) */}
      <div
        className="relative flex-1 w-full h-full bg-black overflow-hidden flex flex-col justify-between"
        onTouchStart={!showEditor ? handleCameraTouchStart : undefined}
        onTouchMove={!showEditor ? handleCameraTouchMove : undefined}
        onTouchEnd={!showEditor ? handleCameraTouchEnd : undefined}
      >
        {/* LIVE CAMERA OR CAPTURED MEDIA */}
        {!showEditor ? (
          <>
            {cameraStream && !cameraError ? (
              <video
                ref={attachVideoRef}
                autoPlay
                playsInline
                muted
                className={`absolute inset-0 w-full h-full ${
                  framingMode === 'cover' ? 'object-cover' : 'object-contain'
                } bg-black transition-transform duration-150`}
                style={{
                  transform: `${facingMode === 'user' ? 'scaleX(-1)' : ''} scale(${digitalScale})`.trim(),
                  filter: activeFilterCss,
                }}
              />
            ) : (
              <div className="absolute inset-0 bg-[#140B22] flex flex-col items-center justify-center p-6 text-center gap-4">
                <div className="w-20 h-20 rounded-full bg-[#79529D]/30 border border-[#E5B54F]/50 flex items-center justify-center">
                  <span className="material-symbols-outlined text-4xl text-[#E5B54F]">photo_camera</span>
                </div>
                <p className="text-sm font-bold text-white max-w-xs">
                  {cameraError || 'Activando cámara de Kabaly...'}
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode)}
                    className="px-4 py-2 rounded-full bg-[#79529D] text-white text-xs font-bold"
                  >
                    Reintentar cámara
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-full bg-[#E5B54F] text-[#1C102E] text-xs font-extrabold"
                  >
                    Elegir de Galería
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="absolute inset-0 bg-black flex items-center justify-center">
            {mediaType === 'video' ? (
              <video
                ref={editorVideoRef}
                src={previewUrls[0]}
                autoPlay
                loop
                playsInline
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0) {
                    const rounded = Math.max(1, Number(dur.toFixed(1)));
                    setVideoDurationSec(rounded);
                    setTrimEndSec(rounded);
                  }
                }}
                onTimeUpdate={(e) => {
                  if (e.currentTarget.currentTime >= trimEndSec && trimEndSec > trimStartSec) {
                    e.currentTarget.currentTime = trimStartSec;
                  }
                }}
                className={`w-full h-full ${framingMode === 'cover' ? 'object-cover' : 'object-contain'} bg-black`}
                style={{ filter: activeFilterCss }}
              />
            ) : (
              <img
                src={previewUrls[0]}
                alt="Vista previa"
                className={`w-full h-full ${framingMode === 'cover' ? 'object-cover' : 'object-contain'} bg-black`}
                style={{ filter: activeFilterCss }}
              />
            )}
          </div>
        )}

        {/* EFECTO ANIMADO EN VIVO (idéntico al que se incrusta al exportar) */}
        <KabalyEffectCanvas effectId={effectId} />

        {/* TEXTO Y STICKERS SUPERPUESTOS EN PREVIEW */}
        {overlayText.trim() && (
          <div className="pointer-events-none absolute top-[18%] inset-x-6 z-20 flex justify-center">
            <div
              className="px-4 py-2 rounded-2xl bg-[#140B22]/75 border border-[#D4B46A]/60 text-sm sm:text-base font-bold text-center shadow-2xl max-w-full break-words"
              style={{ color: overlayTextColor }}
            >
              {overlayText}
            </div>
          </div>
        )}
        {selectedStickers.length > 0 && (
          <div className="pointer-events-none absolute bottom-[28%] inset-x-6 z-20 flex justify-center gap-3 flex-wrap">
            {selectedStickers.map((st, idx) => (
              <span key={`${st}-${idx}`} className="text-4xl drop-shadow-xl">
                {st}
              </span>
            ))}
          </div>
        )}

        {/* FLASH DE PANTALLA */}
        {screenFlash && <div className="pointer-events-none absolute inset-0 z-50 bg-white/90" />}

        {/* CUENTA ATRÁS DEL TEMPORIZADOR */}
        {countdownRemaining > 0 && (
          <div className="absolute inset-0 z-50 bg-black/45 flex items-center justify-center">
            <span className="text-8xl font-black text-[#E5B54F] drop-shadow-[0_0_25px_rgba(229,181,79,0.9)] animate-ping">
              {countdownRemaining}
            </span>
          </div>
        )}

        {/* TOP BAR */}
        <div className="relative z-30 flex items-center justify-between px-3.5 pt-3 pb-2 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
          <button
            type="button"
            onClick={() => {
              if (showEditor) {
                handleDiscardCapture();
              } else {
                stopCamera();
                onClose();
              }
            }}
            className="w-10 h-10 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center hover:bg-black/85"
            aria-label={showEditor ? 'Descartar y volver' : 'Cerrar estudio'}
          >
            <span className="material-symbols-outlined text-xl">{showEditor ? 'arrow_back' : 'close'}</span>
          </button>

          {/* Indicador de música activa / botón rápido de música */}
          <button
            type="button"
            onClick={() => setShowMusicDrawer(true)}
            className="max-w-[56%] px-3.5 py-1.5 rounded-full bg-black/70 border border-[#E5B54F]/50 text-white text-xs font-bold flex items-center gap-1.5 truncate hover:bg-black/85"
          >
            <span className="material-symbols-outlined text-[#E5B54F] text-base">music_note</span>
            <span className="truncate">
              {selectedTrack ? selectedTrack.title : 'Añadir música'}
            </span>
          </button>

          {!showEditor ? (
            <button
              type="button"
              onClick={handleFlipCamera}
              className="w-10 h-10 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center hover:bg-black/85"
              title="Cambiar cámara frontal / trasera"
            >
              <span className="material-symbols-outlined text-xl">flip_camera_ios</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveEditorPanel('publish')}
              className="px-4 py-2 rounded-full bg-[#79529D] hover:bg-[#6a448c] border border-[#E5B54F]/60 text-white text-xs font-extrabold shadow-lg"
            >
              Siguiente →
            </button>
          )}
        </div>

        {/* RECORDING BADGE OR ZOOM PILL */}
        <div className="relative z-30 flex items-center justify-center gap-2 pointer-events-none">
          {isRecording && (
            <div className="px-3.5 py-1 rounded-full bg-red-600/90 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              REC {formatTimer(recordSeconds)}
            </div>
          )}
          {!showEditor && zoomLevel > 1.02 && (
            <button
              type="button"
              onClick={() => applyCameraZoom(zoomRange.min)}
              className="pointer-events-auto px-3 py-1 rounded-full bg-black/70 border border-[#E5B54F]/50 text-white text-[11px] font-bold"
            >
              {zoomLevel.toFixed(1)}× · Restablecer
            </button>
          )}
        </div>

        {/* RIGHT FLOATING TOOLBAR (CAMERA MODE) */}
        {!showEditor && (
          <div className="absolute right-3 top-20 z-30 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleToggleFlash}
              className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                flashEnabled
                  ? 'bg-[#E5B54F] text-[#1C102E] border-[#E5B54F]'
                  : 'bg-black/65 text-white border-white/25'
              }`}
              title="Flash"
            >
              <span className="material-symbols-outlined text-lg">{flashEnabled ? 'flash_on' : 'flash_off'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const idx = TIMER_OPTIONS.indexOf(countdownTimer);
                setCountdownTimer(TIMER_OPTIONS[(idx + 1) % TIMER_OPTIONS.length]);
              }}
              className={`w-10 h-10 rounded-full border flex flex-col items-center justify-center text-[10px] font-extrabold ${
                countdownTimer > 0
                  ? 'bg-[#E5B54F] text-[#1C102E] border-[#E5B54F]'
                  : 'bg-black/65 text-white border-white/25'
              }`}
              title="Temporizador de grabación"
            >
              <span className="material-symbols-outlined text-base leading-none">timer</span>
              {countdownTimer > 0 && <span className="leading-none">{countdownTimer}s</span>}
            </button>

            <button
              type="button"
              onClick={() => setFramingMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
              className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                framingMode === 'cover'
                  ? 'bg-[#79529D] text-white border-[#E5B54F]'
                  : 'bg-black/65 text-white border-white/25'
              }`}
              title={framingMode === 'contain' ? 'Encuadre natural (sin recorte)' : 'Llenar pantalla'}
            >
              <span className="material-symbols-outlined text-lg">
                {framingMode === 'contain' ? 'fit_screen' : 'crop_free'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveEditorPanel((p) => (p === 'filters' ? 'none' : 'filters'))}
              className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                filterId !== 'natural' || activeEditorPanel === 'filters'
                  ? 'bg-[#79529D] text-white border-[#E5B54F]'
                  : 'bg-black/65 text-white border-white/25'
              }`}
              title="Filtros reales"
            >
              <span className="material-symbols-outlined text-lg">auto_fix_high</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveEditorPanel((p) => (p === 'effects' ? 'none' : 'effects'))}
              className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                effectId !== 'none' || activeEditorPanel === 'effects'
                  ? 'bg-[#79529D] text-white border-[#E5B54F]'
                  : 'bg-black/65 text-white border-white/25'
              }`}
              title="Efectos animados Kabaly"
            >
              <span className="material-symbols-outlined text-lg">flare</span>
            </button>
          </div>
        )}

        {/* BOTTOM AREA: CAMERA CONTROLS OR FULL-SCREEN EDITOR PANELS */}
        <div className="relative z-30 bg-gradient-to-t from-black/90 via-black/70 to-transparent px-3.5 pt-3 pb-4 space-y-3">
          {errorMessage && (
            <div className="p-2.5 rounded-xl bg-red-950/90 border border-red-400/50 text-white text-xs text-center font-semibold">
              {errorMessage}
            </div>
          )}

          {/* PANEL DE FILTROS REALES (11 + INTENSIDAD) */}
          {activeEditorPanel === 'filters' && (
            <div className="bg-black/80 backdrop-blur-xl border border-white/15 rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-white">
                <span className="font-bold">Filtro visual · {KABALY_VISUAL_FILTERS.find((f) => f.id === filterId)?.label}</span>
                {filterId !== 'natural' && (
                  <span className="text-[#E5B54F] font-bold">{filterIntensity}%</span>
                )}
              </div>
              {filterId !== 'natural' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={filterIntensity}
                  onChange={(e) => setFilterIntensity(Number(e.target.value))}
                  className="w-full accent-[#E5B54F]"
                />
              )}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {KABALY_VISUAL_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterId(f.id)}
                    className={`flex flex-col items-center gap-1 shrink-0 px-2 py-1 rounded-xl border transition-all ${
                      filterId === f.id
                        ? 'border-[#E5B54F] bg-[#79529D]/40'
                        : 'border-white/15 bg-white/5'
                    }`}
                  >
                    <span
                      className="w-9 h-9 rounded-full border border-white/30 block"
                      style={{ background: f.swatch }}
                    />
                    <span className="text-[10px] font-bold text-white whitespace-nowrap">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* PANEL DE EFECTOS ANIMADOS EXCLUSIVOS DE KABALY */}
          {activeEditorPanel === 'effects' && (
            <div className="bg-black/80 backdrop-blur-xl border border-white/15 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">Efectos ambientales de Kabaly</span>
                <span className="text-[10px] text-white/65">Se incrustan en el archivo final</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {KABALY_ANIMATED_EFFECTS.map((ef) => (
                  <button
                    key={ef.id}
                    type="button"
                    onClick={() => setEffectId(ef.id)}
                    className={`px-3 py-2 rounded-xl border flex flex-col items-center gap-1 shrink-0 min-w-[78px] ${
                      effectId === ef.id
                        ? 'border-[#E5B54F] bg-[#79529D]/50 text-white'
                        : 'border-white/15 bg-white/10 text-white'
                    }`}
                  >
                    <span className="material-symbols-outlined text-lg text-[#E5B54F]">{ef.icon}</span>
                    <span className="text-[10px] font-bold whitespace-nowrap">{ef.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* PANEL DE RECORTAR, DIVIDIR, UNIR CLIPS, VELOCIDAD Y TRANSICIONES */}
          {showEditor && activeEditorPanel === 'clips' && mediaType === 'video' && (
            <div className="bg-black/85 backdrop-blur-xl border border-white/15 rounded-2xl p-3 space-y-3 text-xs text-white">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="flex justify-between font-bold">
                    <span>Inicio</span>
                    <span className="text-[#E5B54F]">{trimStartSec.toFixed(1)}s</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.5, trimEndSec - 0.5)}
                    step={0.1}
                    value={trimStartSec}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setTrimStartSec(v);
                      if (editorVideoRef.current) editorVideoRef.current.currentTime = v;
                    }}
                    className="w-full accent-[#E5B54F]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between font-bold">
                    <span>Fin</span>
                    <span className="text-[#E5B54F]">{trimEndSec.toFixed(1)}s</span>
                  </span>
                  <input
                    type="range"
                    min={Math.min(videoDurationSec, trimStartSec + 0.5)}
                    max={videoDurationSec}
                    step={0.1}
                    value={trimEndSec}
                    onChange={(e) => setTrimEndSec(Number(e.target.value))}
                    className="w-full accent-[#E5B54F]"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-white/80">Velocidad:</span>
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setPlaybackSpeed(sp)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                        playbackSpeed === sp ? 'bg-[#E5B54F] text-[#1C102E]' : 'bg-white/15 text-white'
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = editorVideoRef.current?.currentTime || 0;
                      if (cur > 0.2 && cur < videoDurationSec - 0.2) {
                        setSplitMarkers((prev) => [...prev, Number(cur.toFixed(1))]);
                      }
                    }}
                    className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-sm">content_cut</span>
                    Dividir ({splitMarkers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => appendClipInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-full bg-[#79529D] hover:bg-[#6a448c] text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-sm">add_to_queue</span>
                    Unir clip ({previewUrls.length})
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] font-bold text-white/80 shrink-0">Transición:</span>
                {TRANSITIONS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setTransition(tr.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                      transition === tr.id ? 'bg-[#E5B54F] text-[#1C102E]' : 'bg-white/15 text-white'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* PANEL DE TEXTO PERSONALIZABLE Y STICKERS */}
          {showEditor && activeEditorPanel === 'text' && (
            <div className="bg-black/85 backdrop-blur-xl border border-white/15 rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="Escribe un texto sobre tu foto o vídeo..."
                  className="flex-1 bg-white/10 border border-white/25 rounded-xl px-3 py-2 text-xs text-white placeholder-white/60 outline-none focus:border-[#E5B54F]"
                />
                {overlayText && (
                  <button
                    type="button"
                    onClick={() => setOverlayText('')}
                    className="px-2.5 py-2 rounded-xl bg-white/15 text-white text-xs font-bold"
                  >
                    Borrar
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-white/80 font-semibold">Color:</span>
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setOverlayTextColor(c)}
                      className={`w-6 h-6 rounded-full border-2 ${
                        overlayTextColor === c ? 'border-[#E5B54F] scale-110' : 'border-white/40'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                {selectedStickers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedStickers([])}
                    className="text-[11px] text-[#E5B54F] font-bold"
                  >
                    Limpiar stickers
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {QUICK_STICKERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSelectedStickers((prev) => [...prev.slice(-5), st])}
                    className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-2xl flex items-center justify-center shrink-0"
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* PANEL DE ENCUADRE Y PORTADA */}
          {showEditor && activeEditorPanel === 'framing' && (
            <div className="bg-black/85 backdrop-blur-xl border border-white/15 rounded-2xl p-3 space-y-3 text-xs text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">Encuadre sin deformar:</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFramingMode('contain')}
                    className={`px-3 py-1.5 rounded-full font-bold ${
                      framingMode === 'contain' ? 'bg-[#E5B54F] text-[#1C102E]' : 'bg-white/15 text-white'
                    }`}
                  >
                    Natural
                  </button>
                  <button
                    type="button"
                    onClick={() => setFramingMode('cover')}
                    className={`px-3 py-1.5 rounded-full font-bold ${
                      framingMode === 'cover' ? 'bg-[#E5B54F] text-[#1C102E]' : 'bg-white/15 text-white'
                    }`}
                  >
                    Llenar
                  </button>
                </div>
              </div>

              {mediaType === 'video' ? (
                <label className="block space-y-1">
                  <span className="flex justify-between font-bold">
                    <span>Seleccionar portada (fotograma)</span>
                    <span className="text-[#E5B54F]">{coverTimeSec.toFixed(1)}s</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={videoDurationSec}
                    step={0.1}
                    value={coverTimeSec}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      setCoverTimeSec(sec);
                      if (editorVideoRef.current) editorVideoRef.current.currentTime = sec;
                    }}
                    className="w-full accent-[#E5B54F]"
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowFabricEditor(true)}
                  className="w-full py-2 rounded-xl bg-[#79529D] text-white font-bold flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">brush</span>
                  Abrir editor avanzado de dibujo / recorte
                </button>
              )}
            </div>
          )}

          {/* FORMULARIO FINAL DE PUBLICACIÓN */}
          {showEditor && activeEditorPanel === 'publish' && (
            <form
              onSubmit={handlePublish}
              className="bg-[#181124]/95 backdrop-blur-xl border border-[#D4B46A]/40 rounded-2xl p-3.5 space-y-2.5 text-white"
            >
              <input
                type="text"
                required={studioMode !== 'historia'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  studioMode === 'historia'
                    ? 'Texto breve en tu historia (opcional)...'
                    : 'Título de tu publicación *'
                }
                className="w-full bg-white/10 border border-white/25 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/60 outline-none focus:border-[#E5B54F]"
              />

              {studioMode !== 'historia' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as Category)}
                      className="bg-[#231936] border border-white/25 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c} className="bg-[#181124] text-white">
                          {c}
                        </option>
                      ))}
                    </select>

                    <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/10 border border-white/25 text-xs text-white cursor-pointer">
                      <span>De pago</span>
                      <input
                        type="checkbox"
                        checked={isExclusive}
                        onChange={(e) => setIsExclusive(e.target.checked)}
                        className="rounded accent-[#E5B54F]"
                      />
                    </label>
                  </div>

                  {isExclusive && (
                    <div className="flex items-center justify-between gap-2 bg-white/10 border border-white/25 rounded-xl px-3 py-2 text-xs text-white">
                      <span>Precio en monedas:</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={priceCoins}
                        onChange={(e) => setPriceCoins(Number(e.target.value) || 1)}
                        className="w-24 bg-[#181124] border border-[#E5B54F]/50 rounded-lg px-2 py-1 text-right text-[#E5B54F] font-bold"
                      />
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Descripción o mensaje (opcional)..."
                    className="w-full bg-white/10 border border-white/25 rounded-xl px-3.5 py-2 text-xs text-white placeholder-white/60 outline-none resize-none"
                  />
                </>
              )}

              {(uploadStatus === 'processing' || uploadStatus === 'uploading' || uploadStatus === 'saving') && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-white">
                    <span>
                      {uploadStatus === 'processing'
                        ? 'Aplicando filtros, efectos y música...'
                        : uploadStatus === 'uploading'
                        ? 'Subiendo contenido optimizado...'
                        : 'Publicando en Kabaly...'}
                    </span>
                    <span className="text-[#E5B54F]">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#E9DFF5] via-[#79529D] to-[#E5B54F] transition-all duration-150"
                      style={{ width: `${Math.max(8, uploadProgress)}%` }}
                    />
                  </div>
                </div>
              )}

              {publishSuccessToast && (
                <div className="p-2.5 rounded-xl bg-emerald-900/90 border border-emerald-400/50 text-white text-xs font-bold text-center flex items-center justify-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-emerald-300">check_circle</span>
                  <span>{publishSuccessToast}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  uploadStatus === 'processing' ||
                  uploadStatus === 'uploading' ||
                  uploadStatus === 'saving' ||
                  uploadStatus === 'done'
                }
                className="w-full py-3 rounded-full bg-[#79529D] hover:bg-[#6a448c] border border-[#E5B54F]/60 text-white text-xs font-extrabold uppercase tracking-wider disabled:opacity-50"
              >
                {uploadStatus === 'processing'
                  ? `Procesando ${uploadProgress}%...`
                  : uploadStatus === 'uploading'
                  ? `Subiendo ${uploadProgress}%...`
                  : uploadStatus === 'saving'
                  ? 'Publicando...'
                  : uploadStatus === 'done'
                  ? '¡Publicado ✦!'
                  : studioMode === 'historia'
                  ? 'Publicar Historia ✦'
                  : 'Publicar Ahora ✦'}
              </button>
            </form>
          )}

          {/* BARRA INFERIOR: CAPTURA DE CÁMARA O BARRA DE HERRAMIENTAS DEL EDITOR */}
          {!showEditor ? (
            <>
              {studioMode === 'live' ? (
                <div className="bg-black/75 backdrop-blur-xl border border-[#E5B54F]/45 rounded-3xl p-4 text-center space-y-3">
                  <p className="text-xs text-white font-semibold">
                    Transmite en directo con tu cámara {facingMode === 'user' ? 'frontal (Selfie)' : 'trasera'} con encuadre natural.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      onClose();
                      onStartLive?.();
                    }}
                    className="w-full py-3 rounded-full bg-[#79529D] border border-[#E5B54F] text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                    <span>Iniciar Directo EN VIVO</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-8">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center gap-1 text-white"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-black/70 border border-white/25 flex items-center justify-center">
                      <span className="material-symbols-outlined text-xl text-white">photo_library</span>
                    </div>
                    <span className="text-[10px] font-bold">Galería</span>
                  </button>

                  {studioMode === 'foto' ? (
                    <button
                      type="button"
                      onClick={handleCapturePhoto}
                      className="w-20 h-20 rounded-full border-4 border-white p-1 flex items-center justify-center active:scale-90 transition-transform shadow-2xl"
                      title="Hacer Foto"
                    >
                      <span className="w-full h-full rounded-full bg-white block" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleToggleRecording}
                      className={`w-20 h-20 rounded-full border-4 p-1.5 flex items-center justify-center active:scale-90 transition-all shadow-2xl ${
                        isRecording ? 'border-red-500' : 'border-white'
                      }`}
                      title={isRecording ? 'Detener grabación' : 'Grabar vídeo'}
                    >
                      <span
                        className={`block transition-all ${
                          isRecording ? 'w-8 h-8 rounded-lg bg-red-500' : 'w-full h-full rounded-full bg-red-500'
                        }`}
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => (studioMode === 'historia' ? handleCapturePhoto() : setShowMusicDrawer(true))}
                    className="flex flex-col items-center gap-1 text-white"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-black/70 border border-white/25 flex items-center justify-center">
                      <span className="material-symbols-outlined text-xl text-[#E5B54F]">
                        {studioMode === 'historia' ? 'photo_camera' : 'music_note'}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold">
                      {studioMode === 'historia' ? 'Foto' : 'Música'}
                    </span>
                  </button>
                </div>
              )}

              {/* Selector de modo: Historia / Reels / Foto / Live */}
              <div className="flex items-center justify-center gap-4 pt-1">
                {(
                  [
                    { id: 'historia', label: 'HISTORIA' },
                    { id: 'reels', label: 'REELS' },
                    { id: 'foto', label: 'FOTO' },
                    { id: 'live', label: 'LIVE' },
                  ] as { id: StudioMode; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStudioMode(tab.id)}
                    className={`text-xs font-extrabold tracking-wider pb-1 border-b-2 transition-all ${
                      studioMode === tab.id
                        ? 'text-[#E5B54F] border-[#E5B54F]'
                        : 'text-white/75 border-transparent hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            /* BARRA DE HERRAMIENTAS DEL EDITOR A PANTALLA COMPLETA */
            <div className="flex items-center justify-around gap-1 pt-1 overflow-x-auto">
              {(
                [
                  { id: 'filters', icon: 'auto_fix_high', label: 'Filtros' },
                  { id: 'effects', icon: 'flare', label: 'Efectos' },
                  { id: 'music', icon: 'music_note', label: 'Música' },
                  ...(mediaType === 'video' ? [{ id: 'clips', icon: 'content_cut', label: 'Clips' }] : []),
                  { id: 'text', icon: 'title', label: 'Texto' },
                  { id: 'framing', icon: 'crop', label: 'Encuadre' },
                ] as { id: string; icon: string; label: string }[]
              ).map((tool) => {
                const active = activeEditorPanel === tool.id || (tool.id === 'music' && Boolean(selectedTrack));
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      if (tool.id === 'music') {
                        setShowMusicDrawer(true);
                      } else {
                        setActiveEditorPanel((p) => (p === tool.id ? 'none' : (tool.id as EditorPanel)));
                      }
                    }}
                    className={`flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl transition-colors ${
                      active ? 'bg-[#79529D] text-white' : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    <span className="material-symbols-outlined text-lg text-[#E5B54F]">{tool.icon}</span>
                    <span className="text-[10px] font-bold whitespace-nowrap">{tool.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* BIBLIOTECA MUSICAL REAL DE KABALY */}
      <MusicLibraryDrawer
        isOpen={showMusicDrawer}
        selectedTrackId={selectedTrack?.id || null}
        musicVolume={musicVolume}
        originalVolume={originalVolume}
        musicStartSec={musicStartSec}
        onSelectTrack={(t) => setSelectedTrack(t)}
        onChangeMusicVolume={setMusicVolume}
        onChangeOriginalVolume={setOriginalVolume}
        onChangeMusicStartSec={setMusicStartSec}
        onClose={() => setShowMusicDrawer(false)}
      />

      {/* EDITOR AVANZADO DE DIBUJO/RECORTE PARA FOTOS */}
      {showFabricEditor && previewUrls.length > 0 && (
        <FabricPhotoEditor
          imageUrl={previewUrls[0]}
          onCancel={() => setShowFabricEditor(false)}
          onSaveEdited={(editedFile) => {
            previewUrls.forEach((u) => URL.revokeObjectURL(u));
            setSelectedFiles([editedFile]);
            setPreviewUrls([URL.createObjectURL(editedFile)]);
            setShowFabricEditor(false);
          }}
        />
      )}
    </div>
  );
};

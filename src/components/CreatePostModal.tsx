import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Category, Video } from '../types';
import { getSecureToken } from '../utils/nativeBridge';
import { FabricPhotoEditor } from './FabricPhotoEditor';
import { PixiCosmicOverlay } from './PixiCosmicOverlay';
import { playShutterSound } from '../utils/soundEffects';

const STUDIO_SOUNDS: { id: string; label: string }[] = [
  { id: 'original', label: 'Audio Original' },
  { id: '432hz', label: 'Sintonía Cósmica 432Hz' },
  { id: 'cuencos', label: 'Cuencos Tibetanos 528Hz' },
  { id: 'astral', label: 'Lluvia Astral Nocturna' },
];

const QUICK_STICKERS = ['✨', '🌙', '🔮', '🪐', '🕯️', '💫', '🦋', '🧿'];

const BEAUTY_FILTERS: { id: string; label: string; css: string }[] = [
  { id: 'natural', label: 'Natural', css: '' },
  { id: 'beauty', label: 'Belleza ✨', css: 'brightness(1.06) contrast(0.96) saturate(1.12) blur(0.3px)' },
  { id: 'gold', label: 'Oro Solar', css: 'sepia(0.22) saturate(1.4) brightness(1.05)' },
  { id: 'mystic', label: 'Amatista', css: 'hue-rotate(15deg) saturate(1.28) contrast(1.06)' },
];

export type StudioMode = 'foto' | 'reels' | 'historia' | 'live';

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
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceIndex, setDeviceIndex] = useState(0);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  // Captured / selected media & publish form
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [mediaType, setMediaType] = useState<'image' | 'video'>('video');
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [beautyFilter, setBeautyFilter] = useState<string>('natural');
  const [showFabricEditor, setShowFabricEditor] = useState(false);
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [screenFlash, setScreenFlash] = useState(false);
  const [framingMode, setFramingMode] = useState<'cover' | 'contain'>('cover');
  const [effectsActive, setEffectsActive] = useState(false);
  const [selectedSound, setSelectedSound] = useState(STUDIO_SOUNDS[0]);
  const [showSoundPicker, setShowSoundPicker] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [selectedStickers, setSelectedStickers] = useState<string[]>([]);
  const [overlayText, setOverlayText] = useState('');
  const [showTextOverlayInput, setShowTextOverlayInput] = useState(false);
  const [showPublishDrawer, setShowPublishDrawer] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('Tarot');
  const [isExclusive, setIsExclusive] = useState(false);
  const [priceCoins, setPriceCoins] = useState(100);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `idemp_${Date.now()}_${Math.random().toString(36).slice(2)}`
  );

  const [uploadStatus, setUploadStatus] = useState<'idle' | 'uploading' | 'saving' | 'done' | 'error'>('idle');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [publishSuccessToast, setPublishSuccessToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraStream(null);
    setIsRecording(false);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: 'user' | 'environment', explicitDeviceId?: string) => {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Tu navegador no permite acceso directo a la cámara. Puedes subir fotos o vídeos desde tu galería.');
        return;
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }

      const videoConstraint: MediaTrackConstraints = explicitDeviceId
        ? { deviceId: { exact: explicitDeviceId } }
        : { facingMode: { ideal: targetFacing }, width: { ideal: 1080 }, height: { ideal: 1920 } };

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

      mediaStreamRef.current = stream;
      setCameraStream(stream);

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
      } catch {}

      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        videoPreviewRef.current.play().catch(() => {});
      }
    },
    []
  );

  // Abrir cámara automáticamente en modo Selfie al abrir el estudio
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setStudioMode(initialMode);
    setFacingMode('user');
    setShowPublishForm(false);
    setErrorMessage('');
    startCamera('user');

    return () => {
      stopCamera();
    };
  }, [isOpen, initialMode, startCamera, stopCamera]);

  // Vincular stream al elemento <video> cuando aparece
  const attachVideoRef = (el: HTMLVideoElement | null) => {
    videoPreviewRef.current = el;
    const s = cameraStream || mediaStreamRef.current;
    if (el && s && el.srcObject !== s) {
      el.srcObject = s;
      el.play().catch(() => {});
    }
  };

  // Cronómetro de grabación
  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const timer = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  if (!isOpen) return null;

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (videoDevices.length > 1) {
      const nextIdx = (deviceIndex + 1) % videoDevices.length;
      setDeviceIndex(nextIdx);
      startCamera(nextFacing, videoDevices[nextIdx].deviceId);
    } else {
      startCamera(nextFacing);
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
    const activeCss = BEAUTY_FILTERS.find((f) => f.id === beautyFilter)?.css || '';
    if (activeCss) {
      ctx.filter = activeCss;
    }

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
        setShowPublishForm(true);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleToggleRecording = () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const stream = mediaStreamRef.current || cameraStream;
    if (!stream) {
      fileInputRef.current?.click();
      return;
    }

    recordedChunksRef.current = [];
    const mimeCandidates = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    try {
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || 'video/webm';
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        if (blob.size > 0) {
          const file = new File([blob], `kabaly_reel_${Date.now()}.${ext}`, { type: mime });
          previewUrls.forEach((u) => URL.revokeObjectURL(u));
          setSelectedFiles([file]);
          setMediaType('video');
          setPreviewUrls([URL.createObjectURL(file)]);
          setShowPublishForm(true);
        }
      };

      recorder.start(250);
      setIsRecording(true);
    } catch {
      setErrorMessage('Tu navegador no soporta grabación directa. Usa el botón de Galería para subir un vídeo.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList: File[] = e.target.files ? Array.from<File>(e.target.files) : [];
    if (fileList.length === 0) return;

    const firstFile = fileList[0];
    const isVideo = firstFile.type.startsWith('video');
    const isImage = firstFile.type.startsWith('image');

    if (!isVideo && !isImage) {
      setErrorMessage('Formato no admitido. Válidos: JPG, PNG, WEBP, MP4, WEBM, MOV.');
      return;
    }

    const validFiles = isVideo ? [firstFile] : fileList.slice(0, 10);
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
    setShowPublishForm(true);
  };

  const handleDiscardCapture = () => {
    setSelectedFiles([]);
    previewUrls.forEach((u) => URL.revokeObjectURL(u));
    setPreviewUrls([]);
    setShowPublishForm(false);
    setErrorMessage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) return;

    if (studioMode !== 'historia' && title.trim().length < 3) {
      setErrorMessage('Escribe un título de al menos 3 caracteres.');
      return;
    }

    setErrorMessage('');
    setUploadStatus('uploading');
    setUploadProgress(0);
    setPublishSuccessToast(null);

    const uploadSingleFile = (
      file: File,
      authToken: string | null,
      onChunkProgress: (pct: number) => void
    ): Promise<any> =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/upload');
        if (authToken) {
          xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
        }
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

    try {
      const token = await getSecureToken();
      const uploadedUrls: string[] = [];
      let detectedType: 'image' | 'video' = mediaType;
      let firstThumb = '';

      const totalFiles = selectedFiles.length;
      for (let i = 0; i < totalFiles; i++) {
        const file = selectedFiles[i];
        const uploadData = await uploadSingleFile(file, token, (pct) => {
          const overall = Math.round(((i + pct / 100) / totalFiles) * 100);
          setUploadProgress(overall);
        });
        uploadedUrls.push(uploadData.url);
        detectedType = uploadData.mediaType || detectedType;
        if (!firstThumb) firstThumb = uploadData.thumbnailUrl || uploadData.url;
      }

      setUploadProgress(100);
      setUploadStatus('saving');

      const extraCaptionParts: string[] = [];
      if (overlayText.trim()) extraCaptionParts.push(overlayText.trim());
      if (selectedStickers.length > 0) extraCaptionParts.push(selectedStickers.join(' '));
      if (selectedSound.id !== 'original') extraCaptionParts.push(`🎵 ${selectedSound.label}`);
      const extraMeta = extraCaptionParts.join(' · ');

      if (studioMode === 'historia') {
        const finalCaption = [title.trim() || description.trim(), extraMeta].filter(Boolean).join(' — ');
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
        if (!storyRes.ok) {
          throw new Error(storyData.error || 'Error al publicar la historia.');
        }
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
          onClose();
        }, 950);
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
          idempotencyKey,
          isPremium: isExclusive,
          priceCoins: isExclusive ? Math.max(1, priceCoins) : null,
        }),
      });

      const postData = await postRes.json();
      if (!postRes.ok) {
        throw new Error(postData.error || 'Error al guardar la publicación.');
      }

      onPostCreated(postData.post);
      handleDiscardCapture();
      setTitle('');
      setDescription('');
      setIsExclusive(false);
      setIdempotencyKey(`idemp_${Date.now()}_${Math.random().toString(36).slice(2)}`);
      setUploadStatus('idle');
    } catch (err: any) {
      setErrorMessage(err.message || 'Ocurrió un error al publicar.');
      setUploadStatus('error');
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleToggleFlash = async () => {
    const nextFlash = !flashEnabled;
    setFlashEnabled(nextFlash);
    const track = mediaStreamRef.current?.getVideoTracks()?.[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({ advanced: [{ torch: nextFlash } as any] });
      } catch {
        // Fallback: screen flash on photo capture if hardware torch is unavailable
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[70] w-full h-[100dvh] bg-black overflow-hidden flex flex-col justify-between safe-area-pt safe-area-pb">
      <input
        ref={fileInputRef}
        type="file"
        multiple={studioMode === 'foto'}
        accept={studioMode === 'reels' ? 'video/*' : studioMode === 'foto' ? 'image/*' : 'image/*,video/*'}
        onChange={handleFileChange}
        className="hidden"
      />

      {screenFlash && (
        <div className="fixed inset-0 z-50 bg-white pointer-events-none animate-pulse" />
      )}

      <div className="relative w-full h-full overflow-hidden bg-[#0B0614] flex flex-col justify-between">
        {/* LIVE CAMERA OR CAPTURED PREVIEW (100% FULL SCREEN) */}
        <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
          {showPublishForm && previewUrls.length > 0 ? (
            mediaType === 'video' ? (
              <video
                src={previewUrls[0]}
                autoPlay
                loop
                playsInline
                controls={!showPublishDrawer}
                style={{ filter: BEAUTY_FILTERS.find((f) => f.id === beautyFilter)?.css || '' }}
                className={`w-full h-full ${framingMode === 'cover' ? 'object-cover' : 'object-contain'}`}
              />
            ) : (
              <img
                src={previewUrls[0]}
                alt="Vista previa"
                style={{ filter: BEAUTY_FILTERS.find((f) => f.id === beautyFilter)?.css || '' }}
                className={`w-full h-full ${framingMode === 'cover' ? 'object-cover' : 'object-contain'}`}
              />
            )
          ) : cameraStream ? (
            <video
              ref={attachVideoRef}
              autoPlay
              muted
              playsInline
              style={{ filter: BEAUTY_FILTERS.find((f) => f.id === beautyFilter)?.css || '' }}
              className={`w-full h-full ${framingMode === 'cover' ? 'object-cover' : 'object-contain'} ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#1A0E2E] to-[#0B0614] space-y-4">
              <span className="material-symbols-outlined text-5xl text-[#E5B54F]">photo_camera</span>
              <p className="text-xs text-[#F7E7C1] max-w-xs leading-relaxed">
                {cameraError || 'Activando cámara en modo Selfie...'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="px-4 py-2 rounded-full bg-[#24133A] border border-[#E5B54F]/50 text-[#E5B54F] text-xs font-bold"
                >
                  Reintentar Cámara
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="gold-gradient-btn px-4 py-2 rounded-full text-xs font-bold"
                >
                  Subir de Galería
                </button>
              </div>
            </div>
          )}

          {/* PIXI COSMIC VISUAL EFFECTS OVERLAY */}
          <PixiCosmicOverlay active={effectsActive} />

          {/* FLOATING TEXT & STICKERS PREVIEW LAYER */}
          {(overlayText || selectedStickers.length > 0) && (
            <div className="absolute inset-0 z-10 pointer-events-none flex flex-col items-center justify-center gap-3 p-6">
              {selectedStickers.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-4xl drop-shadow-lg">
                  {selectedStickers.map((st, idx) => (
                    <span key={`${st}-${idx}`}>{st}</span>
                  ))}
                </div>
              )}
              {overlayText && (
                <div className="px-4 py-2 rounded-2xl bg-black/55 backdrop-blur-md border border-[#E5B54F]/40 text-white font-cinzel text-lg font-bold text-center shadow-2xl max-w-[85%]">
                  {overlayText}
                </div>
              )}
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/75 pointer-events-none" />
        </div>

        {/* TOP BAR (Close, Recording Timer / Mode Pill + Sound Pill, Framing & Flip) */}
        <div className="relative z-20 flex items-center justify-between px-4 pt-3 gap-2">
          <button
            type="button"
            onClick={() => {
              if (showPublishForm) {
                setShowPublishDrawer(false);
                handleDiscardCapture();
              } else {
                stopCamera();
                onClose();
              }
            }}
            className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:border-[#E5B54F] shrink-0"
            title={showPublishForm ? 'Volver a la cámara' : 'Cerrar'}
          >
            <span className="material-symbols-outlined text-xl">
              {showPublishForm ? 'arrow_back' : 'close'}
            </span>
          </button>

          {isRecording ? (
            <div className="px-3.5 py-1 rounded-full bg-red-600 text-white text-xs font-extrabold flex items-center gap-2 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span>REC {formatTimer(recordSeconds)}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowSoundPicker((v) => !v)}
              className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-[#E5B54F]/40 text-[#F7E7C1] text-[11px] font-bold tracking-wide flex items-center gap-1.5 max-w-[55vw] truncate"
              title="Seleccionar música o sonido"
            >
              <span className="material-symbols-outlined text-sm text-[#E5B54F]">music_note</span>
              <span className="truncate">{selectedSound.label}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setFramingMode((m) => (m === 'cover' ? 'contain' : 'cover'))}
            className="px-2.5 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center gap-1 hover:border-[#E5B54F] text-[11px] font-bold shrink-0"
            title="Ajustar encuadre sin deformar"
          >
            <span className="material-symbols-outlined text-base text-[#E5B54F]">
              {framingMode === 'cover' ? 'fit_screen' : 'fullscreen'}
            </span>
            <span className="hidden sm:inline">{framingMode === 'cover' ? 'Llenar' : 'Encajar'}</span>
          </button>
        </div>

        {/* FLOATING RIGHT SIDE STUDIO TOOLBAR (Flash, Flip, Effects, Text, Stickers, Editor) */}
        <div className="absolute right-3 top-20 z-20 flex flex-col items-center gap-2.5">
          {!showPublishForm && (
            <>
              <button
                type="button"
                onClick={handleFlipCamera}
                className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:border-[#E5B54F]"
                title="Cambiar cámara Selfie / Trasera"
              >
                <span className="material-symbols-outlined text-lg text-[#E5B54F]">flip_camera_ios</span>
              </button>
              <button
                type="button"
                onClick={handleToggleFlash}
                className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                  flashEnabled ? 'bg-[#E5B54F] border-[#E5B54F] text-[#0B0911]' : 'bg-black/55 border-white/20 text-white'
                }`}
                title="Flash"
              >
                <span className="material-symbols-outlined text-lg">
                  {flashEnabled ? 'flash_on' : 'flash_off'}
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setEffectsActive((v) => !v)}
            className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
              effectsActive ? 'bg-[#E5B54F] border-[#E5B54F] text-[#0B0911]' : 'bg-black/55 border-white/20 text-white'
            }`}
            title="Efectos Cósmicos"
          >
            <span className="material-symbols-outlined text-lg">auto_awesome</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTextOverlayInput((v) => !v)}
            className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
              overlayText ? 'bg-[#E5B54F] border-[#E5B54F] text-[#0B0911]' : 'bg-black/55 border-white/20 text-white'
            }`}
            title="Añadir Texto"
          >
            <span className="material-symbols-outlined text-lg">title</span>
          </button>

          <button
            type="button"
            onClick={() => setShowStickerPicker((v) => !v)}
            className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
              selectedStickers.length > 0 ? 'bg-[#E5B54F] border-[#E5B54F] text-[#0B0911]' : 'bg-black/55 border-white/20 text-white'
            }`}
            title="Stickers"
          >
            <span className="material-symbols-outlined text-lg">sentiment_satisfied</span>
          </button>

          {showPublishForm && mediaType === 'image' && previewUrls.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFabricEditor(true)}
              className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-[#E5B54F]/50 text-[#E5B54F] flex items-center justify-center"
              title="Editor Avanzado (Dibujo, Stickers, Texto)"
            >
              <span className="material-symbols-outlined text-lg">brush</span>
            </button>
          )}
        </div>

        {/* FLOATING SOUND PICKER */}
        {showSoundPicker && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[90%] max-w-sm bg-[#140B22]/95 backdrop-blur-xl border border-[#E5B54F]/45 rounded-2xl p-3 space-y-2 shadow-2xl">
            <div className="flex items-center justify-between text-xs font-bold text-[#F7E7C1]">
              <span>🎵 Música y Frecuencias</span>
              <button type="button" onClick={() => setShowSoundPicker(false)} className="text-[#E5B54F]">Cerrar</button>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {STUDIO_SOUNDS.map((snd) => (
                <button
                  key={snd.id}
                  type="button"
                  onClick={() => {
                    setSelectedSound(snd);
                    setShowSoundPicker(false);
                  }}
                  className={`text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between ${
                    selectedSound.id === snd.id
                      ? 'bg-[#E5B54F] text-[#0B0911]'
                      : 'bg-white/5 text-white hover:bg-white/10'
                  }`}
                >
                  <span>{snd.label}</span>
                  {selectedSound.id === snd.id && <span className="material-symbols-outlined text-sm">check</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* FLOATING STICKER PICKER */}
        {showStickerPicker && (
          <div className="absolute right-16 top-44 z-30 bg-[#140B22]/95 backdrop-blur-xl border border-[#E5B54F]/45 rounded-2xl p-3 shadow-2xl space-y-2">
            <div className="flex items-center justify-between gap-4 text-[11px] font-bold text-[#F7E7C1]">
              <span>Stickers</span>
              {selectedStickers.length > 0 && (
                <button type="button" onClick={() => setSelectedStickers([])} className="text-red-300">Limpiar</button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {QUICK_STICKERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setSelectedStickers((prev) => [...prev.slice(-5), st]);
                    setShowStickerPicker(false);
                  }}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-[#E5B54F]/30 text-xl flex items-center justify-center"
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* FLOATING TEXT OVERLAY INPUT */}
        {showTextOverlayInput && (
          <div className="absolute top-28 left-1/2 -translate-x-1/2 z-30 w-[88%] max-w-sm bg-[#140B22]/95 backdrop-blur-xl border border-[#E5B54F]/45 rounded-2xl p-3 flex items-center gap-2 shadow-2xl">
            <input
              type="text"
              value={overlayText}
              onChange={(e) => setOverlayText(e.target.value)}
              placeholder="Escribe texto sobre tu escena..."
              className="flex-1 bg-black/40 border border-white/20 rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-[#E5B54F]"
            />
            <button
              type="button"
              onClick={() => setShowTextOverlayInput(false)}
              className="px-3 py-1.5 rounded-xl bg-[#E5B54F] text-[#0B0911] text-xs font-bold"
            >
              OK
            </button>
          </div>
        )}

        {/* BOTTOM CONTROLS: EITHER CAMERA CAPTURE + MODE TABS, OR PUBLISH SHEET */}
        {!showPublishForm ? (
          <div className="relative z-20 px-4 pb-6 space-y-5">
            {errorMessage && (
              <div className="p-2.5 rounded-xl bg-red-950/85 border border-red-500/50 text-red-200 text-xs text-center">
                {errorMessage}
              </div>
            )}

            {/* LIVE MODE CALL TO ACTION */}
            {studioMode === 'live' ? (
              <div className="bg-black/65 backdrop-blur-xl border border-[#E5B54F]/40 rounded-3xl p-4 text-center space-y-3">
                <p className="text-xs text-[#F7E7C1] font-semibold">
                  Transmite en directo con tu cámara {facingMode === 'user' ? 'frontal (Selfie)' : 'trasera'} para interactuar con tu comunidad en tiempo real.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onClose();
                    onStartLive?.();
                  }}
                  className="gold-gradient-btn w-full py-3 rounded-full text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
                  <span>🔴 Iniciar Directo LIVE</span>
                </button>
              </div>
            ) : (
              /* SHUTTER / RECORD + GALLERY ROW */
              <div className="flex items-center justify-center gap-8">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center gap-1 text-white/90 hover:text-[#E5B54F]"
                >
                  <div className="w-11 h-11 rounded-2xl bg-black/60 border border-white/25 flex items-center justify-center">
                    <span className="material-symbols-outlined text-xl">photo_library</span>
                  </div>
                  <span className="text-[10px] font-semibold">Galería</span>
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
                ) : studioMode === 'reels' ? (
                  <button
                    type="button"
                    onClick={handleToggleRecording}
                    className="w-20 h-20 rounded-full border-4 border-white p-1.5 flex items-center justify-center active:scale-95 transition-transform shadow-2xl"
                    title={isRecording ? 'Detener grabación' : 'Grabar Reel'}
                  >
                    <span
                      className={`transition-all block ${
                        isRecording ? 'w-8 h-8 rounded-lg bg-red-600' : 'w-full h-full rounded-full bg-red-600'
                      }`}
                    />
                  </button>
                ) : (
                  /* HISTORIA: tap for photo OR hold/toggle record */
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleCapturePhoto}
                      className="w-16 h-16 rounded-full border-4 border-[#E5B54F] p-1 flex items-center justify-center active:scale-90 transition-transform shadow-2xl"
                      title="Foto para Historia"
                    >
                      <span className="w-full h-full rounded-full bg-white block" />
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleRecording}
                      className="w-16 h-16 rounded-full border-4 border-red-400 p-1 flex items-center justify-center active:scale-90 transition-transform shadow-2xl"
                      title={isRecording ? 'Detener vídeo Historia' : 'Grabar vídeo Historia'}
                    >
                      <span
                        className={`transition-all block ${
                          isRecording ? 'w-6 h-6 rounded-md bg-red-600' : 'w-full h-full rounded-full bg-red-600'
                        }`}
                      />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleFlipCamera}
                  className="flex flex-col items-center gap-1 text-white/90 hover:text-[#E5B54F]"
                >
                  <div className="w-11 h-11 rounded-2xl bg-black/60 border border-white/25 flex items-center justify-center">
                    <span className="material-symbols-outlined text-xl">cameraswitch</span>
                  </div>
                  <span className="text-[10px] font-semibold">Girar</span>
                </button>
              </div>
            )}

            {/* BEAUTY & AURA FILTERS BAR (MediaPipe / Canvas) */}
            {studioMode !== 'live' && (
              <div className="flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar">
                {BEAUTY_FILTERS.map((bf) => (
                  <button
                    key={bf.id}
                    type="button"
                    onClick={() => setBeautyFilter(bf.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap transition-all ${
                      beautyFilter === bf.id
                        ? 'bg-[#E5B54F] text-[#0B0911] border-[#E5B54F]'
                        : 'bg-black/55 text-white/85 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {bf.label}
                  </button>
                ))}
              </div>
            )}

            {/* TIKTOK / INSTAGRAM BOTTOM MODE TABS */}
            <div className="flex items-center justify-center gap-2 bg-black/60 backdrop-blur-md rounded-full p-1.5 border border-white/10">
              {[
                { id: 'foto', label: 'Foto' },
                { id: 'reels', label: 'Reels' },
                { id: 'historia', label: 'Historia' },
                { id: 'live', label: 'LIVE' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (isRecording) return;
                    setStudioMode(m.id as StudioMode);
                    setErrorMessage('');
                  }}
                  className={`flex-1 py-1.5 rounded-full text-xs font-bold transition-all ${
                    studioMode === m.id
                      ? 'bg-[#E5B54F] text-[#0B0911] shadow'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        ) : !showPublishDrawer ? (
          /* FULL-SCREEN PREVIEW FLOATING ACTION BAR BEFORE PUBLISH */
          <div className="relative z-20 px-4 pb-6 flex flex-col gap-3">
            <div className="flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar">
              {BEAUTY_FILTERS.map((bf) => (
                <button
                  key={bf.id}
                  type="button"
                  onClick={() => setBeautyFilter(bf.id)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap transition-all ${
                    beautyFilter === bf.id
                      ? 'bg-[#E5B54F] text-[#0B0911] border-[#E5B54F]'
                      : 'bg-black/55 text-white/85 border-white/15 hover:border-white/40'
                  }`}
                >
                  {bf.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleDiscardCapture}
                className="px-4 py-3 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white text-xs font-bold"
              >
                Repetir toma
              </button>
              <button
                type="button"
                onClick={() => setShowPublishDrawer(true)}
                className="gold-gradient-btn flex-1 py-3 rounded-full text-xs font-extrabold uppercase tracking-wider shadow-xl"
              >
                Siguiente · Publicar ✦
              </button>
            </div>
          </div>
        ) : (
          /* PUBLISH SHEET OVER CAPTURED MEDIA */
          <form
            onSubmit={handlePublish}
            className="relative z-20 bg-[#140B22]/95 backdrop-blur-xl border-t border-[#E5B54F]/40 rounded-t-3xl p-5 space-y-3 max-h-[65dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-cinzel text-sm font-bold text-[#F7E7C1]">
                {studioMode === 'historia'
                  ? 'Publicar Historia (24h)'
                  : studioMode === 'foto'
                  ? `Publicar Foto${selectedFiles.length > 1 ? ` (${selectedFiles.length})` : ''}`
                  : 'Publicar Reel'}
              </h3>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowPublishDrawer(false)}
                  className="text-xs text-white/80 hover:text-white"
                >
                  Ver pantalla completa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPublishDrawer(false);
                    handleDiscardCapture();
                  }}
                  className="text-xs text-[#E5B54F] font-semibold hover:underline"
                >
                  Repetir toma
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="p-2.5 rounded-xl bg-red-950/80 border border-red-500/40 text-red-200 text-xs">
                {errorMessage}
              </div>
            )}

            <div>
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
                className="w-full bg-[#0B0911] border border-[#E5B54F]/35 rounded-xl px-3.5 py-2.5 text-xs text-[#F7E7C1] placeholder-[#A09BAE] outline-none focus:border-[#E5B54F]"
              />
            </div>

            {studioMode !== 'historia' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Category)}
                    className="bg-[#0B0911] border border-[#E5B54F]/35 rounded-xl px-3 py-2 text-xs text-[#F7E7C1] outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-[#140B22]">
                        {c}
                      </option>
                    ))}
                  </select>

                  <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0B0911] border border-[#E5B54F]/35 text-xs text-[#F7E7C1] cursor-pointer">
                    <span>De pago</span>
                    <input
                      type="checkbox"
                      checked={isExclusive}
                      onChange={(e) => setIsExclusive(e.target.checked)}
                      className="rounded text-[#E5B54F]"
                    />
                  </label>
                </div>

                {isExclusive && (
                  <div className="flex items-center justify-between gap-2 bg-[#0B0911] border border-[#E5B54F]/35 rounded-xl px-3 py-2 text-xs text-[#F7E7C1]">
                    <span>Precio en monedas:</span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={priceCoins}
                      onChange={(e) => setPriceCoins(Number(e.target.value) || 1)}
                      className="w-24 bg-[#140B22] border border-[#E5B54F]/40 rounded-lg px-2 py-1 text-right text-[#E5B54F] font-bold"
                    />
                  </div>
                )}

                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descripción o mensaje (opcional)..."
                  className="w-full bg-[#0B0911] border border-[#E5B54F]/35 rounded-xl px-3.5 py-2 text-xs text-[#F7E7C1] placeholder-[#A09BAE] outline-none resize-none"
                />
              </>
            )}

            {(uploadStatus === 'uploading' || uploadStatus === 'saving') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#F7E7C1]">
                  <span>
                    {uploadStatus === 'uploading'
                      ? 'Subiendo archivo multimedia...'
                      : 'Publicando en tu altar...'}
                  </span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#E9DFF5] via-[#79529D] to-[#D4B46A] transition-all duration-150"
                    style={{ width: `${Math.max(6, uploadProgress)}%` }}
                  />
                </div>
              </div>
            )}

            {publishSuccessToast && (
              <div className="p-2.5 rounded-xl bg-emerald-950/90 border border-emerald-400/50 text-emerald-100 text-xs font-bold text-center flex items-center justify-center gap-2">
                <span className="material-symbols-outlined text-base text-emerald-300">check_circle</span>
                <span>{publishSuccessToast}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={uploadStatus === 'uploading' || uploadStatus === 'saving' || uploadStatus === 'done'}
              className="gold-gradient-btn w-full py-3 rounded-full text-xs font-extrabold uppercase tracking-wider disabled:opacity-50"
            >
              {uploadStatus === 'uploading'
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
      </div>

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

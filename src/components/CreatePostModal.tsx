import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Category, Video } from '../types';
import { getSecureToken } from '../utils/nativeBridge';
import { FabricPhotoEditor } from './FabricPhotoEditor';
import { playShutterSound } from '../utils/soundEffects';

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

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('Tarot');
  const [isExclusive, setIsExclusive] = useState(false);
  const [priceCoins, setPriceCoins] = useState(100);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `idemp_${Date.now()}_${Math.random().toString(36).slice(2)}`
  );

  const [uploadStatus, setUploadStatus] = useState<'idle' | 'uploading' | 'saving' | 'error'>('idle');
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

    try {
      const token = await getSecureToken();
      const uploadedUrls: string[] = [];
      let detectedType: 'image' | 'video' = mediaType;
      let firstThumb = '';

      for (const file of selectedFiles) {
        const formData = new FormData();
        formData.append('file', file);

        const uploadRes = await fetch('/api/upload', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok) {
          throw new Error(uploadData.error || 'Fallo al subir el archivo multimedia.');
        }
        uploadedUrls.push(uploadData.url);
        detectedType = uploadData.mediaType || detectedType;
        if (!firstThumb) firstThumb = uploadData.thumbnailUrl || uploadData.url;
      }

      setUploadStatus('saving');

      if (studioMode === 'historia') {
        const storyRes = await fetch('/api/stories', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            mediaUrl: uploadedUrls[0],
            mediaType: detectedType,
            caption: title.trim() || description.trim() || undefined,
          }),
        });
        const storyData = await storyRes.json();
        if (!storyRes.ok) {
          throw new Error(storyData.error || 'Error al publicar la historia.');
        }
        handleDiscardCapture();
        setTitle('');
        setDescription('');
        setUploadStatus('idle');
        onStoryCreated?.();
        onClose();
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
          description: description.trim(),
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

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center sm:p-4">
      <input
        ref={fileInputRef}
        type="file"
        multiple={studioMode === 'foto'}
        accept={studioMode === 'reels' ? 'video/*' : studioMode === 'foto' ? 'image/*' : 'image/*,video/*'}
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="relative w-full h-full sm:max-w-md sm:h-[90vh] sm:rounded-3xl overflow-hidden bg-[#0B0614] border border-[#E5B54F]/35 shadow-2xl flex flex-col justify-between">
        {/* LIVE CAMERA OR CAPTURED PREVIEW */}
        <div className="absolute inset-0 z-0 bg-black">
          {showPublishForm && previewUrls.length > 0 ? (
            mediaType === 'video' ? (
              <video src={previewUrls[0]} autoPlay loop playsInline controls className="w-full h-full object-cover" />
            ) : (
              <img src={previewUrls[0]} alt="Vista previa" className="w-full h-full object-cover" />
            )
          ) : cameraStream ? (
            <video
              ref={attachVideoRef}
              autoPlay
              muted
              playsInline
              style={{ filter: BEAUTY_FILTERS.find((f) => f.id === beautyFilter)?.css || '' }}
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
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
          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/80 pointer-events-none" />
        </div>

        {/* TOP BAR (Close, Recording Timer / Mode Pill, Flip Camera) */}
        <div className="relative z-20 flex items-center justify-between px-4 pt-4">
          <button
            type="button"
            onClick={() => {
              if (showPublishForm) {
                handleDiscardCapture();
              } else {
                stopCamera();
                onClose();
              }
            }}
            className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:border-[#E5B54F]"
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
            <div className="px-3.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-[#E5B54F]/40 text-[#F7E7C1] text-[11px] font-bold tracking-wider uppercase">
              {studioMode === 'foto' && '📸 Publicación Foto'}
              {studioMode === 'reels' && '🎬 Crear Reel'}
              {studioMode === 'historia' && '✨ Historia 24h'}
              {studioMode === 'live' && '🔴 Estudio LIVE'}
            </div>
          )}

          {!showPublishForm ? (
            <button
              type="button"
              onClick={handleFlipCamera}
              className="px-3 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center gap-1.5 hover:border-[#E5B54F] text-xs font-bold"
              title="Cambiar cámara Selfie / Trasera"
            >
              <span className="material-symbols-outlined text-lg text-[#E5B54F]">flip_camera_ios</span>
              <span>{facingMode === 'user' ? 'Selfie' : 'Trasera'}</span>
            </button>
          ) : (
            <div className="w-10" />
          )}
        </div>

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
        ) : (
          /* PUBLISH SHEET OVER CAPTURED MEDIA */
          <form
            onSubmit={handlePublish}
            className="relative z-20 bg-[#140B22]/95 backdrop-blur-xl border-t border-[#E5B54F]/40 rounded-t-3xl p-5 space-y-3 max-h-[65vh] overflow-y-auto"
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
                {mediaType === 'image' && previewUrls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowFabricEditor(true)}
                    className="text-xs px-3 py-1 rounded-full bg-[#231338] border border-[#E5B54F]/50 text-[#E5B54F] font-bold"
                  >
                    ✏️ Editar Foto
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDiscardCapture}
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

            <button
              type="submit"
              disabled={uploadStatus === 'uploading' || uploadStatus === 'saving'}
              className="gold-gradient-btn w-full py-3 rounded-full text-xs font-extrabold uppercase tracking-wider disabled:opacity-50"
            >
              {uploadStatus === 'uploading'
                ? 'Subiendo...'
                : uploadStatus === 'saving'
                ? 'Publicando...'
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

import React, { useEffect, useRef, useState } from 'react';
import { Canvas, FabricImage, IText, PencilBrush } from 'fabric';

interface FabricPhotoEditorProps {
  imageUrl: string;
  onSaveEdited: (file: File) => void;
  onCancel: () => void;
}

export const FabricPhotoEditor: React.FC<FabricPhotoEditorProps> = ({
  imageUrl,
  onSaveEdited,
  onCancel,
}) => {
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [textInput, setTextInput] = useState('');

  useEffect(() => {
    if (!canvasElRef.current) return;
    const canvas = new Canvas(canvasElRef.current, {
      width: 340,
      height: 460,
      backgroundColor: '#0B0614',
    });
    fabricRef.current = canvas;

    FabricImage.fromURL(imageUrl, { crossOrigin: 'anonymous' })
      .then((img) => {
        const scale = Math.min(340 / (img.width || 340), 460 / (img.height || 460));
        img.scale(scale);
        img.set({
          left: (340 - (img.width || 340) * scale) / 2,
          top: (460 - (img.height || 460) * scale) / 2,
          selectable: false,
          evented: false,
        });
        canvas.add(img);
        canvas.sendObjectToBack(img);
        canvas.renderAll();
      })
      .catch(() => {});

    return () => {
      canvas.dispose();
      fabricRef.current = null;
    };
  }, [imageUrl]);

  useEffect(() => {
    const c = fabricRef.current;
    if (!c) return;
    c.isDrawingMode = drawMode;
    if (drawMode) {
      const brush = new PencilBrush(c);
      brush.color = '#E5B54F';
      brush.width = 4;
      c.freeDrawingBrush = brush;
    }
  }, [drawMode]);

  const handleAddText = () => {
    const c = fabricRef.current;
    if (!c || !textInput.trim()) return;
    const txt = new IText(textInput.trim(), {
      left: 60,
      top: 190,
      fill: '#F7E7C1',
      stroke: '#0B0614',
      strokeWidth: 1.5,
      fontSize: 24,
      fontWeight: 'bold',
      fontFamily: 'Cinzel, serif',
    });
    c.add(txt);
    c.setActiveObject(txt);
    c.renderAll();
    setTextInput('');
  };

  const handleAddSticker = (symbol: string) => {
    const c = fabricRef.current;
    if (!c) return;
    const txt = new IText(symbol, {
      left: 140,
      top: 140,
      fontSize: 44,
    });
    c.add(txt);
    c.setActiveObject(txt);
    c.renderAll();
  };

  const handleExport = () => {
    const c = fabricRef.current;
    if (!c) return;
    const dataUrl = c.toDataURL({ format: 'jpeg', quality: 0.92, multiplier: 2 });
    fetch(dataUrl)
      .then((r) => r.blob())
      .then((blob) => {
        const file = new File([blob], `kabaly_edit_${Date.now()}.jpg`, { type: 'image/jpeg' });
        onSaveEdited(file);
      });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center p-3 space-y-3">
      <div className="w-full max-w-sm flex items-center justify-between text-xs">
        <button type="button" onClick={onCancel} className="text-[#A09BAE] hover:text-white font-bold">
          ← Volver
        </button>
        <span className="font-cinzel text-[#E5B54F] font-bold">Editor KABALY (Fabric.js)</span>
        <button type="button" onClick={handleExport} className="gold-gradient-btn px-4 py-1.5 rounded-full font-bold">
          Guardar ✓
        </button>
      </div>

      <div className="rounded-2xl overflow-hidden border border-[#E5B54F]/40 shadow-2xl">
        <canvas ref={canvasElRef} />
      </div>

      <div className="w-full max-w-sm space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Añadir texto dorado..."
            className="flex-1 bg-[#140B22] border border-[#E5B54F]/35 rounded-xl px-3 py-2 text-xs text-[#F7E7C1] outline-none"
          />
          <button
            type="button"
            onClick={handleAddText}
            className="px-3 py-2 rounded-xl bg-[#231338] border border-[#E5B54F]/40 text-[#E5B54F] text-xs font-bold"
          >
            + Texto
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDrawMode(!drawMode)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
              drawMode ? 'bg-[#E5B54F] text-[#0B0911] border-[#E5B54F]' : 'bg-[#140B22] text-[#F7E7C1] border-white/15'
            }`}
          >
            ✏️ {drawMode ? 'Dibujando' : 'Dibujar'}
          </button>
          <div className="flex gap-1.5">
            {['✦', '🔮', '🌙', '✨', '🕯️'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleAddSticker(s)}
                className="w-8 h-8 rounded-full bg-[#140B22] border border-white/15 flex items-center justify-center text-sm hover:border-[#E5B54F]"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

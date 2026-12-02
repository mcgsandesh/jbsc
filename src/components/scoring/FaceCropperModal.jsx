// src/components/scoring/FaceCropperModal.jsx
import React, { useState, useEffect, useRef } from "react";
import { Crop, ZoomIn, MoveHorizontal, MoveVertical } from "lucide-react";

export default function FaceCropperModal({
  file,
  title = "Face Crop & Zoom",
  onCancel,
  onConfirm
}) {
  const [imgSrc, setImgSrc] = useState("");
  const [zoom, setZoom] = useState(1.2);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(-10);
  const [processing, setProcessing] = useState(false);
  const imgRef = useRef(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImgSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleApplyCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    setProcessing(true);

    try {
      const canvasSize = 400;
      const canvas = document.createElement("canvas");
      canvas.width = canvasSize;
      canvas.height = canvasSize;
      const ctx = canvas.getContext("2d");

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvasSize, canvasSize);

      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const baseScale = Math.max(canvasSize / nw, canvasSize / nh);
      const finalScale = baseScale * zoom;

      const drawW = nw * finalScale;
      const drawH = nh * finalScale;

      const maxShiftX = Math.max(0, (drawW - canvasSize) / 2);
      const maxShiftY = Math.max(0, (drawH - canvasSize) / 2);

      const dx = (canvasSize - drawW) / 2 + (offsetX / 100) * maxShiftX;
      const dy = (canvasSize - drawH) / 2 + (offsetY / 100) * maxShiftY;

      ctx.drawImage(img, dx, dy, drawW, drawH);

      canvas.toBlob(
        (blob) => {
          setProcessing(false);
          if (blob) {
            const croppedFile = new File(
              [blob],
              file.name || "cropped_face.jpg",
              { type: "image/jpeg" }
            );
            onConfirm(croppedFile);
          }
        },
        "image/jpeg",
        0.88
      );
    } catch (err) {
      setProcessing(false);
      console.warn("[FACE_CROP_ERROR]", err);
      onConfirm(file);
    }
  };

  if (!file) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-4 space-y-3.5 text-xs text-white">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <span className="inline-flex items-center gap-1.5 font-black text-sm text-amber-300">
            <Crop className="w-4 h-4" />
            <span>{title}</span>
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold cursor-pointer"
          >
            रद्द
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          <div className="w-48 h-48 rounded-full overflow-hidden border-4 border-amber-400/80 bg-slate-950 relative shadow-lg">
            {imgSrc && (
              <img
                ref={imgRef}
                src={imgSrc}
                alt="Crop preview"
                style={{
                  transform: `translate(${offsetX * 0.45}%, ${
                    offsetY * 0.45
                  }%) scale(${zoom})`,
                  transformOrigin: "center center"
                }}
                className="w-full h-full object-cover select-none pointer-events-none transition-transform duration-75"
              />
            )}
          </div>
          <span className="text-[10px] text-slate-400">
            गोल फ्रेममध्ये चेहरा मध्यभागी सेट करा
          </span>
        </div>

        <div className="space-y-2.5 bg-slate-950 p-3 rounded-xl border border-slate-800">
          <div>
            <div className="flex justify-between text-[10px] text-slate-300 font-bold mb-1">
              <span className="inline-flex items-center gap-1">
                <ZoomIn className="w-3 h-3 text-amber-300" /> Zoom
              </span>
              <span>{zoom.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min="1"
              max="3"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-slate-300 font-bold mb-1">
              <span className="inline-flex items-center gap-1">
                <MoveHorizontal className="w-3 h-3 text-sky-300" /> Left / Right
              </span>
              <span>{offsetX}%</span>
            </div>
            <input
              type="range"
              min="-100"
              max="100"
              step="2"
              value={offsetX}
              onChange={(e) => setOffsetX(Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-slate-300 font-bold mb-1">
              <span className="inline-flex items-center gap-1">
                <MoveVertical className="w-3 h-3 text-emerald-300" /> Up / Down
              </span>
              <span>{offsetY}%</span>
            </div>
            <input
              type="range"
              min="-100"
              max="100"
              step="2"
              value={offsetY}
              onChange={(e) => setOffsetY(Number(e.target.value))}
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setZoom(1.2);
              setOffsetX(0);
              setOffsetY(-10);
            }}
            className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={handleApplyCrop}
            className="py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-50"
          >
            {processing ? "Processing..." : "Crop & Upload"}
          </button>
        </div>
      </div>
    </div>
  );
}
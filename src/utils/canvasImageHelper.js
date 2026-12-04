// src/utils/canvasImageHelper.js

export function loadImageSafe(src, fallbackSrc = "") {
  return new Promise((resolve) => {
    if (!src && !fallbackSrc) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (!fallbackSrc || img.src === fallbackSrc) {
        resolve(null);
        return;
      }
      const fb = new Image();
      fb.crossOrigin = "anonymous";
      fb.onload = () => resolve(fb);
      fb.onerror = () => resolve(null);
      fb.src = fallbackSrc;
    };
    img.src = src || fallbackSrc;
  });
}

export function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export function downloadCanvasAsPng(canvas, fileName) {
  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.download = fileName;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * मोबाईल/ब्राउझरवर थेट WhatsApp/Apps Share (Web Share API) चालवतो;
 * सपोर्ट नसल्यास आपोआप PNG Download करतो.
 */
export async function shareOrDownloadCanvasImage(
  canvas,
  { fileName = "image.png", title = "", text = "" } = {}
) {
  const blob = await canvasToBlob(canvas);
  if (blob && typeof navigator !== "undefined" && navigator.canShare) {
    const file = new File([blob], fileName, { type: "image/png" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title,
          text
        });
        return "shared";
      } catch (err) {
        if (err?.name === "AbortError") return "cancelled";
      }
    }
  }

  downloadCanvasAsPng(canvas, fileName);
  return "downloaded";
}
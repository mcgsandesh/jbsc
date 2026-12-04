// src/utils/playerCropHelper.js

export function getPlayerCropStyle(player = {}) {
  const rect = player?.cropRect;

  if (
    rect &&
    typeof rect === "object" &&
    rect.w !== undefined &&
    rect.h !== undefined
  ) {
    const x = Math.max(0, Math.min(90, Number(rect.x ?? 0)));
    const y = Math.max(0, Math.min(90, Number(rect.y ?? 0)));
    const w = Math.max(15, Math.min(100 - x, Number(rect.w ?? 100)));
    const h = Math.max(15, Math.min(100 - y, Number(rect.h ?? 100)));

    // क्रॉप बॉक्सचा केंद्रबिंदू (%)
    const cx = x + w / 2;
    const cy = y + h / 2;

    // सुरक्षित झूम (खूप जास्त झूम होऊन चेहरा कापला जाऊ नये म्हणून मर्यादित)
    const rawZoom = Math.min(100 / w, 100 / h);
    const scale = Math.max(1.15, Math.min(2.4, rawZoom));

    // केंद्रबिंदू (cx, cy) मध्यभागी (50, 50) आणण्यासाठी ऑफसेट (%)
    // CSS मध्ये translate % हे आधी येणाऱ्या scale मुळे स्केल झालेल्या आकारावर मोजले जाते,
    // म्हणून (50 - cx) ला सरळ (50 - cx) ठेवून transformOrigin (cx%, cy%) वापरणे अचूक ठरते.
    const tx = 50 - cx;
    const ty = 50 - cy;

    return {
      transform: `translate(${tx}%, ${ty}%) scale(${scale})`,
      transformOrigin: `${cx}% ${cy}%`
    };
  }

  const zoom = Number(player?.photoZoom ?? 1);
  const px = Number(player?.photoX ?? 0);
  const py = Number(player?.photoY ?? 0);

  if (zoom !== 1 || px !== 0 || py !== 0) {
    return {
      transform: `translate(${px * 0.4}%, ${py * 0.4}%) scale(${zoom})`,
      transformOrigin: "center center"
    };
  }

  return undefined;
}
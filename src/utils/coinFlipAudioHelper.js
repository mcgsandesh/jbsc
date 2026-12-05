// src/utils/coinFlipAudioHelper.js

// #region SECTION 01: AUDIO CONTEXT & COIN SOUND SYNTHESIZER
// === SECTION 01: AUDIO CONTEXT & COIN SOUND SYNTHESIZER START ===
let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * नाणे हवेत फिरताना येणारा हलका धातूचा 'flip' आवाज
 */
export function playCoinSpinTick(stepIndex = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    const baseFreq = 1450 + (stepIndex % 5) * 140;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // ignore audio block errors
  }
}

/**
 * नाणे खाली पडून HEAD/TAIL वर स्थिर झाल्यावर येणारा खणखणीत 'coin chink' आवाज
 */
export function playCoinLandChink(outcome = "HEAD") {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const isHead = String(outcome).toUpperCase() === "HEAD";
    const freqs = isHead ? [2180, 3290, 4410] : [1860, 2790, 3740];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.035);
      osc.frequency.exponentialRampToValueAtTime(
        freq * 0.96,
        now + idx * 0.035 + 0.24
      );

      const peak = idx === 0 ? 0.14 : 0.07;
      gain.gain.setValueAtTime(0.0008, now + idx * 0.035);
      gain.gain.linearRampToValueAtTime(peak, now + idx * 0.035 + 0.01);
      gain.gain.exponentialRampToValueAtTime(
        0.0005,
        now + idx * 0.035 + 0.26
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.28);
    });
  } catch {
    // ignore audio block errors
  }
}
// === SECTION 01: AUDIO CONTEXT & COIN SOUND SYNTHESIZER END ===
// #endregion
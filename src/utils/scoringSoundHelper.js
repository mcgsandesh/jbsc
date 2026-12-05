// src/utils/scoringSoundHelper.js

// #region SECTION 01: SPEECH SYNTHESIS & CRICKET CALLOUT BUILDER
// === SECTION 01: SPEECH SYNTHESIS & CRICKET CALLOUT BUILDER START ===
export function stopScoringCallout() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech errors
  }
}

function numberToEnglishWord(num = 0, singular = "", plural = "") {
  const n = Number(num || 0);
  const words = {
    1: "one",
    2: "two",
    3: "three",
    4: "four",
    5: "five",
    6: "six"
  };
  const label = words[n] || String(n);
  if (!singular) return label;
  return `${label} ${n === 1 ? singular : plural || `${singular}s`}`;
}

export function buildBallCalloutText(ballMeta = {}) {
  if (!ballMeta || typeof ballMeta !== "object") return "";

  const extrasType = String(
    ballMeta.extrasType ||
      ballMeta.extraType ||
      ballMeta.ballType ||
      ballMeta.type ||
      "none"
  )
    .toLowerCase()
    .trim();

  const extrasRuns = Number(
    ballMeta.extrasRuns ?? ballMeta.extraRuns ?? ballMeta.extras ?? 0
  );
  const runs = Number(ballMeta.runs ?? ballMeta.batsmanRuns ?? 0);
  const isWicket = Boolean(
    ballMeta.isWicket ?? ballMeta.wicket ?? ballMeta.out ?? false
  );
  const dismissalType = String(
    ballMeta.dismissalType ||
      ballMeta.wicketType ||
      ballMeta.outType ||
      ballMeta.howOut ||
      ""
  )
    .toLowerCase()
    .trim();

  // 1. Wicket
  if (isWicket) {
    if (dismissalType.includes("bowled")) return "Wicket bowled";
    if (dismissalType.includes("caught") || dismissalType.includes("catch")) {
      return "Wicket caught out";
    }
    return "Wicket";
  }

  // 2. Wide ("wd") -> extrasRuns: 1 म्हणजे फक्त Wide; extrasRuns: 2 म्हणजे Wide plus one
  if (extrasType === "wd" || extrasType === "wide") {
    const plusRuns = Math.max(0, (Number.isFinite(extrasRuns) ? extrasRuns : 1) - 1);
    if (plusRuns > 0) {
      return `Wide plus ${numberToEnglishWord(plusRuns)}`;
    }
    return "Wide";
  }

  // 3. No Ball ("nb") -> bat/extras runs नुसार "No Ball" किंवा "No plus one"
  if (extrasType === "nb" || extrasType === "noball" || extrasType === "no_ball") {
    const plusRuns =
      runs > 0
        ? runs
        : Math.max(0, (Number.isFinite(extrasRuns) ? extrasRuns : 1) - 1);
    if (plusRuns > 0) {
      return `No plus ${numberToEnglishWord(plusRuns)}`;
    }
    return "No Ball";
  }

  // 4. Bye ("b")
  if (extrasType === "b" || extrasType === "bye" || extrasType === "byes") {
    const bRuns = Math.max(
      1,
      Number.isFinite(extrasRuns) && extrasRuns > 0 ? extrasRuns : runs
    );
    return numberToEnglishWord(bRuns, "Bye", "Byes");
  }

  // 5. Leg Bye ("lb")
  if (
    extrasType === "lb" ||
    extrasType === "legbye" ||
    extrasType === "leg_bye"
  ) {
    const lbRuns = Math.max(
      1,
      Number.isFinite(extrasRuns) && extrasRuns > 0 ? extrasRuns : runs
    );
    return numberToEnglishWord(lbRuns, "Leg Bye", "Leg Byes");
  }

  // 6. Normal Ball ("none")
  if (runs === 0) return "Dot Ball";
  if (runs === 1) return "One Run";
  if (runs === 2) return "Two Runs";
  if (runs === 3) return "Three Runs";
  if (runs === 4) return "Four runs";
  if (runs === 6) return "Six runs";
  return `${runs} runs`;
}

export function buildOverCompletedCalloutText({
  runs = 0,
  wickets = 0,
  oversCompleted = 1
} = {}) {
  const r = Number(runs || 0);
  const w = Number(wickets || 0);
  const ov = Number(oversCompleted || 1);

  const runPart = `${r} ${r === 1 ? "run" : "runs"}`;
  const wicketPart = `${w} ${w === 1 ? "wicket" : "wickets"}`;
  const overPart = `${ov} ${ov === 1 ? "over" : "overs"}`;

  return `${runPart}, ${wicketPart}, ${overPart}`;
}

export function speakTextCallout(phrase = "", { enabled = true } = {}) {
  if (!enabled || !phrase) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    setTimeout(() => {
      try {
        const utter = new SpeechSynthesisUtterance(String(phrase));
        const voices = synth.getVoices ? synth.getVoices() : [];
        const preferredVoice =
          voices.find((v) => /en[-_](IN|GB|US)/i.test(v.lang)) || voices[0];
        if (preferredVoice) {
          utter.voice = preferredVoice;
          utter.lang = preferredVoice.lang;
        } else {
          utter.lang = "en-IN";
        }
        utter.rate = 1.02;
        utter.pitch = 1.0;
        utter.volume = 1.0;
        synth.speak(utter);
      } catch {
        // ignore speech synthesis restrictions
      }
    }, 30);
  } catch {
    // ignore speech synthesis restrictions
  }
}

export function speakScoringCallout(ballMeta = {}, { enabled = true } = {}) {
  if (!enabled) return;
  const phrase = buildBallCalloutText(ballMeta);
  if (!phrase) return;
  speakTextCallout(phrase, { enabled: true });
}
// === SECTION 01: SPEECH SYNTHESIS & CRICKET CALLOUT BUILDER END ===
// #endregion
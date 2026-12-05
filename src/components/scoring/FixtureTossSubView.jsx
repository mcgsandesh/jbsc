// src/components/scoring/FixtureTossSubView.jsx
import React, { useState, useEffect, useRef } from "react";
import { ArrowLeft, Coins, Gavel, Volume2, VolumeX } from "lucide-react";
import { MATCH_FORMATS } from "../../services/scoringLocalEngine";
import {
  resolveTeamFromMaster,
  getTeamDisplayName,
  renderTeamLogoBadge,
  getMatchSerialNumber
} from "../../utils/fixtureTeamHelper";
import {
  playCoinSpinTick,
  playCoinLandChink
} from "../../utils/coinFlipAudioHelper";

// #region SECTION 01: 3D COIN STYLE & SOUND STATE
// === SECTION 01: 3D COIN STYLE & SOUND STATE START ===
const COIN_PERSPECTIVE_STYLE = {
  perspective: "900px"
};

const COIN_INNER_BASE_STYLE = {
  transformStyle: "preserve-3d",
  transition: "transform 1100ms cubic-bezier(0.18, 0.85, 0.28, 1)"
};

const COIN_FACE_STYLE = {
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden"
};

const COIN_BACK_STYLE = {
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
  transform: "rotateY(180deg)"
};
// === SECTION 01: 3D COIN STYLE & SOUND STATE END ===
// #endregion

export default function FixtureTossSubView({
  tossMatch,
  matches = [],
  masterTeams = [],
  teams = [],
  tossWonByTeamId,
  setTossWonByTeamId,
  tossDecision,
  setTossDecision,
  coinSide,
  setCoinSide,
  onSubmitToss,
  onBack
}) {
  // #region SECTION 02: 3D FLIP ANIMATION & AUDIO STATE
  // === SECTION 02: 3D FLIP ANIMATION & AUDIO STATE START ===
  const [isFlipping, setIsFlipping] = useState(false);
  const [spinDeg, setSpinDeg] = useState(0);
  const [liftPx, setLiftPx] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const tickTimersRef = useRef([]);

  useEffect(() => {
    return () => {
      tickTimersRef.current.forEach((id) => clearTimeout(id));
    };
  }, []);

  if (!tossMatch) return null;

  const tA = resolveTeamFromMaster(tossMatch.teamAId, masterTeams, teams);
  const tB = resolveTeamFromMaster(tossMatch.teamBId, masterTeams, teams);
  const nameA = getTeamDisplayName(tA, tossMatch.teamAName, "Team 1");
  const nameB = getTeamDisplayName(tB, tossMatch.teamBName, "Team 2");
  const tossMatchNo = getMatchSerialNumber(tossMatch, matches);

  const handleTrigger3DCoinFlip = () => {
    if (isFlipping) return;

    tickTimersRef.current.forEach((id) => clearTimeout(id));
    tickTimersRef.current = [];

    const outcome = Math.random() < 0.5 ? "HEAD" : "TAIL";
    const extraTurns = 6 * 360;
    const baseCurrent = Math.ceil(spinDeg / 360) * 360;
    const targetOffset = outcome === "HEAD" ? 0 : 180;
    const nextDeg = baseCurrent + extraTurns + targetOffset;

    setIsFlipping(true);
    setLiftPx(-28);
    setSpinDeg(nextDeg);

    // नाणे फिरताना ठराविक अंतरावर हलके 'flip' ticks
    const tickDelays = [70, 170, 290, 430, 590, 770, 960];
    tickDelays.forEach((delay, idx) => {
      const tId = setTimeout(() => {
        if (soundEnabled) playCoinSpinTick(idx);
        if (delay >= 590) setLiftPx(-8);
      }, delay);
      tickTimersRef.current.push(tId);
    });

    // नाणे खाली पडून स्थिर झाल्यावर निकाल व 'chink' आवाज
    const landTimer = setTimeout(() => {
      setLiftPx(0);
      setIsFlipping(false);
      setCoinSide?.(outcome);
      if (soundEnabled) playCoinLandChink(outcome);
    }, 1120);

    tickTimersRef.current.push(landTimer);
  };
  // === SECTION 02: 3D FLIP ANIMATION & AUDIO STATE END ===
  // #endregion

  return (
    <div className="space-y-3.5 text-white">
      {/* #region SECTION 03: TOSS HEADER BAR */}
      {/* === SECTION 03: TOSS HEADER BAR START === */}
      <div className="flex items-center justify-between bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm sm:text-base font-black">
            Toss • Match {tossMatchNo} ({tossMatch.matchTitle})
          </h2>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>मागे</span>
        </button>
      </div>
      {/* === SECTION 03: TOSS HEADER BAR END === */}
      {/* #endregion */}

      <form
        onSubmit={onSubmitToss}
        className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4"
      >
        {/* #region SECTION 04: TEAMS VS BANNER */}
        {/* === SECTION 04: TEAMS VS BANNER START === */}
        <div className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col items-center gap-1.5 flex-1 min-w-0">
              {renderTeamLogoBadge(tA, "w-14 h-14", "text-sm", nameA)}
              <span className="text-xs sm:text-sm font-black text-white truncate max-w-full">
                {nameA}
              </span>
            </div>

            <span className="text-xs font-black text-amber-400 px-2">VS</span>

            <div className="flex flex-col items-center gap-1.5 flex-1 min-w-0">
              {renderTeamLogoBadge(tB, "w-14 h-14", "text-sm", nameB)}
              <span className="text-xs sm:text-sm font-black text-white truncate max-w-full">
                {nameB}
              </span>
            </div>
          </div>

          <div className="text-center text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
            Match {tossMatchNo} • {tossMatch.tournamentName} •{" "}
            {tossMatch.format === MATCH_FORMATS.TEST
              ? "Test"
              : `${tossMatch.overs} Ov`}{" "}
            • {tossMatch.ballsPerOver}b/ov • {tossMatch.playersPerSide}P
          </div>
        </div>
        {/* === SECTION 04: TEAMS VS BANNER END === */}
        {/* #endregion */}

        {/* #region SECTION 05: 3D CRICKET COIN FLIP STAGE & SOUND TOGGLE */}
        {/* === SECTION 05: 3D CRICKET COIN FLIP STAGE START === */}
        <div className="bg-gradient-to-b from-slate-950 to-slate-900/90 p-4 rounded-2xl border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-black text-amber-300">
                3D Match Coin Flip
              </div>
              <div className="text-[11px] text-slate-400">
                {isFlipping
                  ? "नाणे हवेत फिरत आहे..."
                  : coinSide
                  ? `निकाल: ${coinSide}`
                  : "नाणेफेक करण्यासाठी Flip Coin दाबा"}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer"
              title={soundEnabled ? "Sound बंद करा" : "Sound सुरू करा"}
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Sound On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col items-center justify-center py-2 space-y-2">
            <div
              onClick={handleTrigger3DCoinFlip}
              style={COIN_PERSPECTIVE_STYLE}
              className="w-24 h-24 flex items-center justify-center cursor-pointer select-none"
              title="नाणे फिरवण्यासाठी क्लिक करा"
            >
              <div
                style={{
                  ...COIN_INNER_BASE_STYLE,
                  transform: `translateY(${liftPx}px) rotateY(${spinDeg}deg) scale(${
                    isFlipping ? 1.08 : 1
                  })`
                }}
                className="relative w-20 h-20 rounded-full"
              >
                {/* HEAD FACE */}
                <div
                  style={COIN_FACE_STYLE}
                  className="absolute inset-0 rounded-full bg-gradient-to-br from-amber-300 via-yellow-500 to-amber-700 border-4 border-amber-200 shadow-lg shadow-amber-500/25 flex flex-col items-center justify-center text-slate-950"
                >
                  <div className="w-16 h-16 rounded-full border border-dashed border-amber-900/50 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-black tracking-wider uppercase opacity-80">
                      COIN
                    </span>
                    <span className="text-sm font-black leading-tight">
                      HEAD
                    </span>
                  </div>
                </div>

                {/* TAIL FACE */}
                <div
                  style={COIN_BACK_STYLE}
                  className="absolute inset-0 rounded-full bg-gradient-to-br from-amber-500 via-amber-600 to-yellow-800 border-4 border-amber-300 shadow-lg shadow-amber-600/25 flex flex-col items-center justify-center text-white"
                >
                  <div className="w-16 h-16 rounded-full border border-dashed border-amber-100/50 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-black tracking-wider uppercase opacity-85">
                      COIN
                    </span>
                    <span className="text-sm font-black leading-tight">
                      TAIL
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* नाण्याखालील सावली */}
            <div
              className={`h-2.5 rounded-full bg-black/60 blur-[2px] transition-all duration-300 ${
                isFlipping ? "w-12 opacity-40" : "w-16 opacity-80"
              }`}
            />

            <button
              type="button"
              onClick={handleTrigger3DCoinFlip}
              disabled={isFlipping}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-black cursor-pointer transition"
            >
              {isFlipping ? "Flipping Coin..." : "Flip Coin"}
            </button>
          </div>
        </div>
        {/* === SECTION 05: 3D CRICKET COIN FLIP STAGE END === */}
        {/* #endregion */}

        {/* #region SECTION 06: TOSS WINNER & BAT/BOWL DECISION */}
        {/* === SECTION 06: TOSS WINNER & BAT/BOWL DECISION START === */}
        <div className="space-y-2">
          <label className="block text-xs font-black text-slate-200">
            १. Toss कोणी जिंकला? *
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {[tA, tB].filter(Boolean).map((tm) => {
              const selected = tossWonByTeamId === tm.id;
              return (
                <button
                  key={tm.id}
                  type="button"
                  onClick={() => setTossWonByTeamId(tm.id)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer transition min-w-0 ${
                    selected
                      ? "bg-amber-400 text-slate-950 border-amber-300"
                      : "bg-slate-950 hover:bg-slate-800 text-white border-slate-700"
                  }`}
                >
                  {renderTeamLogoBadge(tm, "w-9 h-9", "text-[11px]")}
                  <span className="text-xs sm:text-sm font-black truncate">
                    {getTeamDisplayName(tm, "", "Team")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-black text-slate-200">
            २. काय निवडले? *
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setTossDecision("bat")}
              className={`py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-black cursor-pointer ${
                tossDecision === "bat"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-950 hover:bg-slate-800 text-white border-slate-700"
              }`}
            >
              🏏 Bat
            </button>
            <button
              type="button"
              onClick={() => setTossDecision("bowl")}
              className={`py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-black cursor-pointer ${
                tossDecision === "bowl"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-950 hover:bg-slate-800 text-white border-slate-700"
              }`}
            >
              ⚾ Bowl
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2"
        >
          <Gavel className="w-4 h-4" />
          <span>Start Scoring</span>
        </button>
        {/* === SECTION 06: TOSS WINNER & BAT/BOWL DECISION END === */}
        {/* #endregion */}
      </form>
    </div>
  );
}
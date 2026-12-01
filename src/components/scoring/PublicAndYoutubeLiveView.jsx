// src/components/scoring/PublicAndYoutubeLiveView.jsx
import React, { useState, useEffect } from "react";
import { Tv, Radio, Sparkles } from "lucide-react";
import { liveSocket } from "../../services/liveBroadcastAndBackup";

// === SECTION 01: BALL BADGE FORMATTER FOR PUBLIC & YOUTUBE BAR START ===
// प्रत्येक बॉलसाठी लहान टॅग ("W", "2W", "4", "6", "1Wd", "NB", "0") तयार करते
function formatCompactBallTag(bl) {
  if (!bl) return "0";
  if (bl.isWicket) return bl.isMagicBall ? "2W" : "W";
  if (bl.extrasType === "wd") {
    const ext = Number(bl.extrasRuns || 1);
    return ext > 1 ? `${ext}Wd` : "Wd";
  }
  if (bl.extrasType === "nb") {
    const bat = Number(bl.runs || 0);
    return bat > 0 ? `NB+${bat}` : "NB";
  }
  if (bl.extrasType === "bye") return `${Number(bl.extrasRuns || 1)}B`;
  if (bl.extrasType === "lb") return `${Number(bl.extrasRuns || 1)}LB`;
  const r = Number(bl.runs || 0);
  return `${r}${bl.isDeclare ? "D" : ""}`;
}
// === SECTION 01: BALL BADGE FORMATTER FOR PUBLIC & YOUTUBE BAR END ===

// === SECTION 02: TEAM LOGO RENDERER (NO EDIT CONTROLS) START ===
function LiveTeamLogo({ team, sizeClass = "w-8 h-8" }) {
  if (team?.logoUrl) {
    return (
      <img
        src={team.logoUrl}
        alt={team.name || "Team"}
        className={`${sizeClass} rounded-full object-contain bg-black border border-slate-700 p-0.5 shrink-0`}
      />
    );
  }
  const code = (team?.shortName || team?.name || "TM").slice(0, 2).toUpperCase();
  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border border-slate-700 text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {code}
    </span>
  );
}
// === SECTION 02: TEAM LOGO RENDERER (NO EDIT CONTROLS) END ===

export default function PublicAndYoutubeLiveView({
  matchId = "",
  initialMode = "public", // "public" | "youtube"
  wsUrl = ""
}) {
  // === SECTION 03: STATE & LIVE SUBSCRIPTION (WS + LOCAL CACHE, ZERO FIREBASE READS) START ===
  const [mode, setMode] = useState(initialMode === "youtube" ? "youtube" : "public");
  const [liveData, setLiveData] = useState(null);
  const [sourceLabel, setSourceLabel] = useState("waiting");

  useEffect(() => {
    setMode(initialMode === "youtube" ? "youtube" : "public");
  }, [initialMode]);

  useEffect(() => {
    console.log("[PUBLIC_LIVE_LOG][mount/subscribe]", { matchId, wsUrl });
    if (!matchId) {
      console.warn("[PUBLIC_LIVE_LOG] missing matchId");
      return;
    }

    if (wsUrl) {
      liveSocket.setUrl(wsUrl);
    }

    // आधी localStorage मधील लेटेस्ट स्कोअर त्वरित दाखवणे (Firebase Read नाही)
    try {
      const rawLocal = localStorage.getItem(`jbsc_live_latest_${matchId}`);
      if (rawLocal) {
        const parsedLocal = JSON.parse(rawLocal);
        console.log("[PUBLIC_LIVE_LOG] loaded local cache", parsedLocal);
        setLiveData(parsedLocal);
        setSourceLabel("local-cache");
      }
    } catch (err) {
      console.error("[PUBLIC_LIVE_LOG] local cache read error:", err);
    }

    const unsubscribe = liveSocket.subscribe((msg) => {
      const incomingPayload = msg?.payload || (msg?.matchId === matchId ? msg : null);
      if (!incomingPayload || incomingPayload.matchId !== matchId) return;
      console.log("[PUBLIC_LIVE_LOG] received live update", incomingPayload);
      setLiveData(incomingPayload);
      setSourceLabel(msg?.type ? "websocket" : "local-bus");
    });

    // दुसऱ्या टॅबमध्ये localStorage अपडेट झाल्यास लगेच प्रतिसाद
    const onStorage = (e) => {
      if (e.key === `jbsc_live_latest_${matchId}` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          console.log("[PUBLIC_LIVE_LOG] storage event update", parsed);
          setLiveData(parsed);
          setSourceLabel("storage-sync");
        } catch (err) {
          console.error("[PUBLIC_LIVE_LOG] storage parse error:", err);
        }
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }

    liveSocket.joinLiveRoom(matchId);

    return () => {
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }, [matchId, wsUrl]);
  // === SECTION 03: STATE & LIVE SUBSCRIPTION (WS + LOCAL CACHE, ZERO FIREBASE READS) END ===

  // === SECTION 04: EMPTY / WAITING STATE START ===
  if (!liveData) {
    return (
      <div className="bg-slate-950 text-slate-300 border border-slate-800 rounded-2xl p-5 text-center space-y-1.5 text-xs">
        <div className="font-black text-amber-300">
          Live Score ची वाट पाहत आहे...
        </div>
        <div className="text-[11px] text-slate-400">
          Match ID: <span className="font-mono">{matchId || "—"}</span> •{" "}
          {sourceLabel}
        </div>
      </div>
    );
  }
  // === SECTION 04: EMPTY / WAITING STATE END ===

  // === SECTION 05: YOUTUBE LIVE SCORE LINE (COMPACT OBS / STREAM TICKER) START ===
  if (mode === "youtube") {
    const recent = Array.isArray(liveData.recentBalls) ? liveData.recentBalls.slice(-6) : [];

    return (
      <div className="w-full bg-slate-950/95 text-white border-y-2 border-amber-400 px-3 py-2 flex items-center justify-between gap-3 overflow-hidden select-none">
        {/* डावी बाजू: Match/Round + Batting Team + Score + Overs */}
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase tracking-wide shrink-0">
            LIVE
          </span>

          <LiveTeamLogo team={liveData.battingTeam} sizeClass="w-7 h-7" />

          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-xs sm:text-sm font-black text-white uppercase truncate">
              {liveData.battingTeam?.shortName || liveData.battingTeam?.name || "Team"}
            </span>
            <span className="text-base sm:text-lg font-black text-amber-400 leading-none shrink-0">
              {liveData.score}
            </span>
            <span className="text-[11px] font-mono text-slate-300 shrink-0">
              ({liveData.oversFormatted}/{liveData.maxOvers})
            </span>
          </div>

          {typeof liveData.target === "number" && (
            <span className="hidden md:inline-block px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[10px] font-black shrink-0">
              Target {liveData.target}
            </span>
          )}
        </div>

        {/* मधला भाग: Striker & Bowler */}
        <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-200 min-w-0">
          {liveData.striker && (
            <span className="truncate font-bold">
              🏏 {liveData.striker.name}*{" "}
              <strong className="text-amber-300">
                {liveData.striker.runs}({liveData.striker.balls})
              </strong>
            </span>
          )}
          {liveData.bowler && (
            <span className="truncate text-slate-300">
              ⚾ {liveData.bowler.name}{" "}
              <strong className="text-white">
                {liveData.bowler.wickets}/{liveData.bowler.runsConceded}
              </strong>
            </span>
          )}
        </div>

        {/* उजवी बाजू: Recent Balls */}
        <div className="flex items-center gap-1 shrink-0">
          {recent.map((bl) => {
            const tag = formatCompactBallTag(bl);
            return (
              <span
                key={bl.id}
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                  bl.isWicket
                    ? "bg-rose-600 text-white"
                    : bl.isMagicBall
                    ? "bg-purple-600 text-white"
                    : "bg-slate-800 text-slate-200 border border-slate-700"
                }`}
              >
                {tag}
              </span>
            );
          })}
        </div>
      </div>
    );
  }
  // === SECTION 05: YOUTUBE LIVE SCORE LINE (COMPACT OBS / STREAM TICKER) END ===

  // === SECTION 06: PUBLIC LIVE SCORE SCREEN (READ-ONLY VIEWER SCREEN) START ===
  const recentBalls = Array.isArray(liveData.recentBalls)
    ? liveData.recentBalls.slice(-8)
    : [];

  return (
    <div className="max-w-xl mx-auto space-y-3 text-white">
      {/* Top Mode Switcher (Public vs YouTube Bar Preview) */}
      <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded-2xl border border-slate-800 text-[11px]">
        <span className="font-bold text-slate-400 truncate">
          {[liveData.tournamentName, liveData.matchLabel, liveData.roundLabel]
            .filter(Boolean)
            .join(" • ")}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMode("public")}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-black cursor-pointer ${
              mode === "public"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <Tv className="w-3 h-3" />
            <span>Public</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("youtube")}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-black cursor-pointer ${
              mode === "youtube"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <Radio className="w-3 h-3" />
            <span>YouTube Line</span>
          </button>
        </div>
      </div>

      {/* Main Score Card */}
      <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <LiveTeamLogo team={liveData.battingTeam} sizeClass="w-8 h-8" />
            <span className="text-xs font-black text-slate-200 uppercase truncate">
              {liveData.battingTeam?.name || "Team A"}
            </span>
          </div>

          <span className="text-[10px] font-black px-2.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 shrink-0">
            {liveData.status === "completed"
              ? "Finished"
              : liveData.isSuperOver
              ? "Super Over"
              : `Innings ${liveData.inningsNumber || 1}`}
          </span>
        </div>

        <div className="text-center space-y-1 py-1">
          <div className="text-4xl font-black text-amber-400 leading-none">
            {liveData.score}
          </div>
          <div className="text-xs text-slate-300">
            Overs:{" "}
            <strong className="text-white">{liveData.oversFormatted}</strong> /{" "}
            {liveData.maxOvers}
            {typeof liveData.target === "number" && (
              <span className="ml-2 text-amber-300 font-black">
                • Target {liveData.target}
              </span>
            )}
          </div>
        </div>

        {liveData.status === "completed" && liveData.resultText && (
          <div className="bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-center text-xs font-black text-emerald-300">
            {liveData.resultText}
          </div>
        )}
      </div>

      {/* Striker, Non-Striker & Bowler */}
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2 text-xs">
        <div className="flex items-center justify-between bg-slate-950 px-3 py-2 rounded-xl border border-amber-400/30">
          <span className="font-black text-amber-300 truncate">
            {liveData.striker ? `${liveData.striker.name} *` : "Striker —"}
          </span>
          <span className="font-mono font-black text-white shrink-0">
            {liveData.striker
              ? `${liveData.striker.runs} (${liveData.striker.balls})`
              : "0 (0)"}
          </span>
        </div>

        <div className="flex items-center justify-between bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800">
          <span className="font-bold text-slate-200 truncate">
            {liveData.nonStriker ? liveData.nonStriker.name : "Non-Striker —"}
          </span>
          <span className="font-mono text-slate-300 shrink-0">
            {liveData.nonStriker
              ? `${liveData.nonStriker.runs} (${liveData.nonStriker.balls})`
              : "0 (0)"}
          </span>
        </div>

        <div className="flex items-center justify-between bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800 pt-2">
          <span className="font-bold text-slate-300 truncate">
            Bowler: {liveData.bowler?.name || "—"}
          </span>
          <span className="font-mono font-black text-amber-300 shrink-0">
            {liveData.bowler
              ? `${liveData.bowler.wickets}/${liveData.bowler.runsConceded} (${liveData.bowler.oversFormatted})`
              : "0/0 (0.0)"}
          </span>
        </div>
      </div>

      {/* Recent Balls */}
      <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-black text-amber-300">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Recent Balls</span>
          </span>
          <span className="text-[10px] font-normal text-slate-400">
            {sourceLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {recentBalls.length > 0 ? (
            recentBalls.map((bl) => {
              const tag = formatCompactBallTag(bl);
              return (
                <span
                  key={bl.id}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                    bl.isWicket
                      ? "bg-rose-600 text-white"
                      : bl.isMagicBall
                      ? "bg-purple-600 text-white"
                      : "bg-slate-800 text-slate-200 border border-slate-700"
                  }`}
                >
                  {tag}
                </span>
              );
            })
          ) : (
            <span className="text-xs text-slate-400">अद्याप चेंडू नाहीत.</span>
          )}
        </div>
      </div>
    </div>
  );
  // === SECTION 06: PUBLIC LIVE SCORE SCREEN (READ-ONLY VIEWER SCREEN) END ===
}
// src/components/auction/AuctionStageDisplayView.jsx
import React, { useMemo } from "react";
import { Gavel } from "lucide-react";
import { StagePlayerPhoto } from "./LiveAuctionStage";
import { getDisplayCareerStats } from "./AuctionStageControlView";

// ============================================================================
// SECTION 01: CONSTANTS
// ============================================================================
const PLAYER_BG_STYLES = {
  "studio-dark":
    "bg-gradient-to-b from-slate-800 via-slate-900 to-black border-slate-700",
  "warm-amber":
    "bg-gradient-to-b from-amber-900/70 via-orange-950 to-slate-950 border-amber-500/40",
  "clean-slate":
    "bg-gradient-to-b from-slate-200 via-slate-100 to-white border-slate-300"
};

// ============================================================================
// SECTION 02: LIVE PROJECTOR / DISPLAY SCREEN VIEW
// ============================================================================
export default function AuctionStageDisplayView({
  activePlayer = null,
  leadingTeam = null,
  currentBid = 0,
  nextIncrement = 500,
  upcomingPreviewPlayers = [],
  pendingCount = 0,
  unsoldCount = 0,
  stageBgUrl = "",
  dummyPlayerPhoto = "",
  base = "/"
}) {
  const activeBgClass =
    PLAYER_BG_STYLES[activePlayer?.photoBgTheme || "studio-dark"] ||
    PLAYER_BG_STYLES["studio-dark"];

  const cleanBgUrl = String(stageBgUrl || "").trim();

  const activeStats = useMemo(
    () => getDisplayCareerStats(activePlayer || {}),
    [activePlayer]
  );

  return (
    <div className="relative overflow-hidden bg-slate-950 rounded-3xl p-5 sm:p-8 border-2 border-amber-500/40 shadow-2xl">
      {/* ====================================================================
          SECTION 03: CRICKET + TRANSPARENT AUCTION + GAVEL BACKDROP LAYER
         ==================================================================== */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        {cleanBgUrl ? (
          <img
            src={cleanBgUrl}
            alt="Auction Stage Backdrop"
            className="w-full h-full object-cover object-center opacity-60 scale-105"
          />
        ) : (
          <div className="w-full h-full bg-[radial-gradient(circle_at_top,#1e293b_0%,#090d16_65%,#020617_100%)]" />
        )}

        {/* Transparent AUCTION Watermark */}
        <div className="absolute inset-0 flex items-center justify-center select-none overflow-hidden">
          <span className="text-6xl sm:text-8xl lg:text-9xl font-black tracking-[0.22em] text-amber-300/[0.08] uppercase whitespace-nowrap -rotate-6">
            AUCTION
          </span>
        </div>

        {/* Subtle Auction Hammer (Gavel) Accent on Bottom Right */}
        <div className="hidden sm:flex items-center justify-center absolute -right-6 -bottom-6 w-52 h-52 rounded-full border border-amber-400/15 bg-amber-400/[0.05] text-amber-300/[0.15]">
          <Gavel className="w-28 h-28 -rotate-12" />
        </div>

        {/* Readability Vignette Overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/35 to-slate-950/75" />
      </div>

      {/* ====================================================================
          SECTION 04: FOREGROUND STAGE CONTENT (ACTIVE PLAYER & BID CARD)
         ==================================================================== */}
      <div className="relative z-10">
        {activePlayer ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            {/* Active Player Photo Frame with Crop Support */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <StagePlayerPhoto
                player={activePlayer}
                dummyPlayerPhoto={dummyPlayerPhoto}
                base={base}
                bgClass={activeBgClass}
                className="w-60 sm:w-68 lg:w-76 h-72 sm:h-84 lg:h-92 rounded-3xl border-2 shadow-2xl"
              />
            </div>

            {/* Player Details, Current Bid & Career Stats */}
            <div className="lg:col-span-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3.5 py-1 rounded-full bg-orange-500/20 text-orange-300 text-xs sm:text-sm font-black border border-orange-500/30 backdrop-blur-xs">
                    Pool {activePlayer.pool || "A"} • {activePlayer.role}
                  </span>
                  {activePlayer.status === "unsold" && (
                    <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-black border border-amber-500/30">
                      Re-Auction
                    </span>
                  )}
                </div>
                <span className="text-xs sm:text-sm text-slate-200 font-bold bg-slate-900/75 px-3 py-1 rounded-full border border-slate-700/70">
                  Base Price: ₹{Number(activePlayer.basePrice || 0).toLocaleString()}
                </span>
              </div>

              <div>
                <h3 className="text-3xl sm:text-5xl font-black text-white tracking-tight drop-shadow-md">
                  {activePlayer.name}
                </h3>
                <div className="text-sm text-slate-300 font-semibold mt-1">
                  {activePlayer.specialty || activePlayer.role} • पुढील वाढ: +₹
                  {nextIncrement.toLocaleString()}
                </div>
              </div>

              <div className="bg-slate-950/90 backdrop-blur-xs rounded-3xl p-5 sm:p-6 border-2 border-amber-400/50 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl">
                <div className="text-center sm:text-left">
                  <div className="text-xs uppercase tracking-wider text-amber-300 font-black">
                    सध्याची सर्वाधिक बोली
                  </div>
                  <div className="text-4xl sm:text-6xl font-black text-amber-400 mt-1">
                    ₹{currentBid.toLocaleString()}
                  </div>
                </div>

                <div className="text-center sm:text-right bg-slate-900/90 px-4 py-3 rounded-2xl border border-slate-800 min-w-[210px]">
                  <div className="text-[11px] text-slate-400 font-bold">
                    आघाडीवर असलेला संघ
                  </div>
                  <div className="flex items-center justify-center sm:justify-end gap-2 mt-1">
                    {leadingTeam?.logoUrl && (
                      <img
                        src={leadingTeam.logoUrl}
                        alt={leadingTeam.name}
                        className="w-7 h-7 rounded-lg object-contain bg-black p-0.5"
                      />
                    )}
                    <span className="text-lg sm:text-xl font-black text-emerald-400">
                      {leadingTeam ? leadingTeam.name : "बोली प्रतीक्षेत..."}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="bg-slate-950/85 backdrop-blur-xs rounded-2xl p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">सामने (Matches)</div>
                  <div className="text-lg font-black text-white mt-0.5">
                    {activeStats.matches}
                  </div>
                </div>
                <div className="bg-slate-950/85 backdrop-blur-xs rounded-2xl p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">धावा (Runs)</div>
                  <div className="text-lg font-black text-amber-400 mt-0.5">
                    {activeStats.runs}
                  </div>
                </div>
                <div className="bg-slate-950/85 backdrop-blur-xs rounded-2xl p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">बळी (Wickets)</div>
                  <div className="text-lg font-black text-emerald-400 mt-0.5">
                    {activeStats.wickets}
                  </div>
                </div>
                <div className="bg-slate-950/85 backdrop-blur-xs rounded-2xl p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">स्ट्राईक रेट</div>
                  <div className="text-lg font-black text-sky-400 mt-0.5">
                    {activeStats.srOrEco}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-14 text-center space-y-2">
            <Gavel className="w-12 h-12 text-amber-400 mx-auto" />
            <div className="text-2xl font-black text-white">
              पुढील खेळाडू लवकरच स्टेजवर येत आहे...
            </div>
            <p className="text-sm text-slate-300">
              कृपया प्रतीक्षा करा, लाईव्ह बोली सुरू होत आहे.
            </p>
          </div>
        )}

        {/* ====================================================================
            SECTION 05: UPCOMING PLAYERS STRIP
           ==================================================================== */}
        {upcomingPreviewPlayers.length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-amber-300 uppercase tracking-wider">
                पुढील संभाव्य खेळाडू (
                {activePlayer?.pool ? `Pool ${activePlayer.pool}` : "Upcoming"})
              </span>
              <span className="text-slate-300">
                बाकी: {pendingCount + unsoldCount} खेळाडू
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {upcomingPreviewPlayers.map((up) => (
                <div
                  key={up.id}
                  className="bg-slate-950/90 backdrop-blur-xs border border-slate-800 rounded-2xl p-2.5 flex items-center gap-2.5 min-w-0"
                >
                  <StagePlayerPhoto
                    player={up}
                    dummyPlayerPhoto={dummyPlayerPhoto}
                    base={base}
                    className="w-10 h-10 rounded-xl"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {up.name}
                    </div>
                    <div className="text-[10px] text-amber-300/90 truncate">
                      {up.role} • {up.pool || "A"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

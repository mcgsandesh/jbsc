// src/components/auction/AuctionStageSquadsView.jsx
import React, { useState } from "react";
import { FileText, ImageDown, Share2 } from "lucide-react";
import { getMaxAllowedBid } from "../../services/auctionService";
import {
  downloadTeamSquadImageCard,
  shareTeamSquadImageCard,
  printTeamSquadPdf
} from "../../utils/squadExportHelper";
import { getPlayerCropStyle } from "../../utils/playerCropHelper";
import { showSuccess, showError } from "../../utils/alert";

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
// SECTION 02: AUCTION STAGE SQUADS VIEW COMPONENT
// ============================================================================
export default function AuctionStageSquadsView({
  auction,
  teams = [],
  players = [],
  activePlayer = null,
  selectedSquadTeamId = null,
  onSelectSquadTeamId,
  shouldMaskPublicPurse = false,
  dummyPlayerPhoto = "",
  base = "/"
}) {
  const [sharingCard, setSharingCard] = useState(false);

  const currentTeam =
    teams.find((t) => t.id === (selectedSquadTeamId || teams[0]?.id)) || null;

  if (!currentTeam) return null;

  const squadList = players.filter((p) => p.soldToTeamId === currentTeam.id);
  const totalPurse = Number(
    currentTeam.totalPurse ?? auction?.purseAmount ?? 0
  );
  const remaining = Number(currentTeam.remainingPurse ?? 0);
  const spent = Math.max(0, totalPurse - remaining);
  const maxBid = getMaxAllowedBid(
    currentTeam,
    auction,
    activePlayer?.basePrice || auction?.basePrice
  );

  const handleShareSquadCard = async () => {
    if (sharingCard) return;
    setSharingCard(true);
    try {
      const outcome = await shareTeamSquadImageCard({
        auction,
        team: currentTeam,
        squadPlayers: squadList,
        dummyPlayerPhoto,
        hidePurse: shouldMaskPublicPurse
      });
      if (outcome === "shared") {
        showSuccess(
          "शेअर केले",
          `${currentTeam.name} चे Squad Card शेअर झाले आहे.`
        );
      } else if (outcome === "downloaded") {
        showSuccess(
          "Image डाउनलोड झाली",
          "या ब्राउझरवर थेट शेअर उपलब्ध नसल्याने Squad Card PNG डाउनलोड झाले आहे."
        );
      }
    } catch (err) {
      showError("Share त्रुटी", err.message || "इमेज शेअर करता आली नाही.");
    } finally {
      setSharingCard(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* ====================================================================
          SECTION 03: TEAM PILLS & ALL TEAMS PDF
         ==================================================================== */}
      <div className="bg-slate-900/90 p-2.5 sm:p-4 rounded-2xl border border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {teams.map((t, idx) => {
            const isSelected = t.id === currentTeam.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectSquadTeamId(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-black border transition cursor-pointer ${
                  isSelected
                    ? "bg-orange-600 text-white border-orange-400 shadow-md"
                    : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600"
                }`}
              >
                {t.logoUrl ? (
                  <img
                    src={t.logoUrl}
                    alt={t.name}
                    className="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-contain bg-black p-0.5"
                  />
                ) : (
                  <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] flex items-center justify-center">
                    {idx + 1}
                  </span>
                )}
                <span>{t.shortName || t.name}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            printTeamSquadPdf({
              auction,
              teams,
              players,
              selectedTeamId: null,
              hidePurse: shouldMaskPublicPurse
            })
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-black cursor-pointer shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>All PDF</span>
        </button>
      </div>

      {/* ====================================================================
          SECTION 04: SELECTED TEAM HEADER (FULL NAME), COMPACT BUTTONS & STATS
         ==================================================================== */}
      <div className="space-y-4">
        <div className="bg-slate-900 rounded-3xl p-3.5 sm:p-6 border border-slate-800 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {currentTeam.logoUrl ? (
                <img
                  src={currentTeam.logoUrl}
                  alt={currentTeam.name}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-contain bg-black p-1 border border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-orange-500/20 text-orange-300 font-black text-base sm:text-lg flex items-center justify-center shrink-0">
                  {currentTeam.shortName || "TM"}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-lg sm:text-2xl font-black text-white leading-tight break-words">
                  {currentTeam.name}
                </h3>
                <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                  प्रतिनिधी: {currentTeam.ownerName || "-"} • मर्यादा:{" "}
                  {squadList.length}/{auction?.maxPlayers}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={sharingCard}
                onClick={handleShareSquadCard}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 text-[11px] font-black cursor-pointer"
              >
                <Share2 className="w-3 h-3" />
                <span>{sharingCard ? "..." : "Share"}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await downloadTeamSquadImageCard({
                      auction,
                      team: currentTeam,
                      squadPlayers: squadList,
                      dummyPlayerPhoto,
                      hidePurse: shouldMaskPublicPurse
                    });
                    showSuccess(
                      "Image तयार झाली",
                      `${currentTeam.name} चे Squad Card PNG डाउनलोड झाले आहे.`
                    );
                  } catch (err) {
                    showError("Image त्रुटी", err.message);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-black cursor-pointer"
              >
                <ImageDown className="w-3 h-3" />
                <span>Image</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  printTeamSquadPdf({
                    auction,
                    teams,
                    players,
                    selectedTeamId: currentTeam.id,
                    hidePurse: shouldMaskPublicPurse
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-[11px] font-black cursor-pointer"
              >
                <FileText className="w-3 h-3 text-emerald-400" />
                <span>PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left sm:text-right">
            <div className="bg-slate-950 px-3 py-2 rounded-2xl border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400 font-bold">
                SPENT (खर्च)
              </div>
              <div className="text-sm sm:text-base font-black text-rose-400">
                {shouldMaskPublicPurse
                  ? "🔒 PIN Only"
                  : `₹${spent.toLocaleString()}`}
              </div>
            </div>

            <div className="bg-slate-950 px-3 py-2 rounded-2xl border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400 font-bold">
                BOUGHT (खेळाडू)
              </div>
              <div className="text-sm sm:text-base font-black text-white">
                {squadList.length}
              </div>
            </div>

            <div className="bg-slate-950 px-3 py-2 rounded-2xl border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400 font-bold">
                MAX BID
              </div>
              <div className="text-sm sm:text-base font-black text-sky-400">
                {shouldMaskPublicPurse
                  ? "🔒 PIN Only"
                  : `₹${maxBid.toLocaleString()}`}
              </div>
            </div>

            <div className="bg-slate-950 px-3 py-2 rounded-2xl border border-emerald-500/30">
              <div className="text-[10px] uppercase text-emerald-300 font-bold">
                REMAINING (शिल्लक)
              </div>
              <div className="text-sm sm:text-base font-black text-emerald-400">
                {shouldMaskPublicPurse
                  ? "🔒 PIN Only"
                  : `₹${remaining.toLocaleString()}`}
              </div>
            </div>
          </div>
        </div>

        {/* ====================================================================
            SECTION 05: SQUAD PLAYERS TABLE WITH CROPPED AVATARS
           ==================================================================== */}
        <div className="bg-slate-900 rounded-3xl border border-slate-800 overflow-hidden">
          <div className="grid grid-cols-12 gap-2 px-4 py-3 bg-slate-950 text-[11px] font-black uppercase text-slate-400 border-b border-slate-800">
            <div className="col-span-6 sm:col-span-5">Player</div>
            <div className="col-span-3 sm:col-span-2">Pool</div>
            <div className="hidden sm:block sm:col-span-3">Role</div>
            <div className="col-span-3 sm:col-span-2 text-right">Price</div>
          </div>

          {squadList.length > 0 ? (
            <div className="divide-y divide-slate-800/80">
              {squadList.map((sp, i) => {
                const bgClass =
                  PLAYER_BG_STYLES[sp.photoBgTheme || "studio-dark"] ||
                  PLAYER_BG_STYLES["studio-dark"];
                const cropStyle = getPlayerCropStyle(sp);

                return (
                  <div
                    key={sp.id}
                    className="grid grid-cols-12 gap-2 items-center px-4 py-3 hover:bg-slate-800/40 transition"
                  >
                    <div className="col-span-6 sm:col-span-5 flex items-center gap-3 min-w-0">
                      <span className="text-xs font-bold text-slate-500 w-4 shrink-0">
                        {i + 1}
                      </span>
                      <div
                        className={`w-11 h-11 rounded-xl border overflow-hidden shrink-0 ${bgClass}`}
                      >
                        <img
                          src={(sp.photoUrl || "").trim() || dummyPlayerPhoto}
                          alt={sp.name}
                          style={cropStyle}
                          className={`w-full h-full object-cover ${
                            cropStyle ? "object-center" : "object-top"
                          }`}
                          onError={(e) => {
                            if (!e.target.dataset.triedPng) {
                              e.target.dataset.triedPng = "true";
                              e.target.src = `${base}players/1.png`;
                            }
                          }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-black text-white truncate">
                          {sp.name}
                        </div>
                        <div className="text-[10px] text-slate-400 sm:hidden">
                          {sp.role}
                        </div>
                      </div>
                    </div>

                    <div className="col-span-3 sm:col-span-2">
                      <span className="inline-block px-2.5 py-0.5 rounded-md text-[10px] font-black bg-sky-500/15 text-sky-300 border border-sky-500/30">
                        Pool {sp.pool || "A"}
                      </span>
                    </div>

                    <div className="hidden sm:block sm:col-span-3 text-xs font-semibold text-slate-300">
                      {sp.role}
                    </div>

                    <div className="col-span-3 sm:col-span-2 text-right text-xs sm:text-sm font-black text-emerald-400">
                      {shouldMaskPublicPurse
                        ? "🔒 PIN Only"
                        : `₹${Number(sp.soldPrice || 0).toLocaleString()}`}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              या संघाने अद्याप कोणताही खेळाडू खरेदी केलेला नाही.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
// src/components/auction/LiveAuctionStage.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Tv,
  Sliders,
  Wallet,
  Users,
  X,
  ExternalLink,
  Copy,
  Check,
  KeyRound,
  Lock,
  Image as ImageIcon
} from "lucide-react";
import {
  subscribeToAuction,
  subscribeToAuctionTeams,
  subscribeToAuctionPlayers,
  updateAuction,
  getBidIncrement,
  getMaxAllowedBid
} from "../../services/auctionService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { getPlayerCropStyle } from "../../utils/playerCropHelper";
import { showSuccess, showError } from "../../utils/alert";
import AuctionStageControlView from "./AuctionStageControlView";
import AuctionStageDisplayView from "./AuctionStageDisplayView";
import AuctionStageSquadsView from "./AuctionStageSquadsView";

// ============================================================================
// SECTION 01: CONSTANTS & STAGE PLAYER PHOTO COMPONENT
// ============================================================================
const PLAYER_BG_STYLES = {
  "studio-dark":
    "bg-gradient-to-b from-slate-800 via-slate-900 to-black border-slate-700",
  "warm-amber":
    "bg-gradient-to-b from-amber-900/70 via-orange-950 to-slate-950 border-amber-500/40",
  "clean-slate":
    "bg-gradient-to-b from-slate-200 via-slate-100 to-white border-slate-300"
};

/**
 * ऑक्शन स्टेजवर खेळाडूचा फोटो कॉमन getPlayerCropStyle व fallback सह दाखवणारा कॉम्पोनंट
 */
export function StagePlayerPhoto({
  player = {},
  dummyPlayerPhoto = "",
  base = "/",
  className = "w-12 h-12 rounded-xl",
  bgClass = ""
}) {
  const [triedPng, setTriedPng] = useState(false);
  const rawPhoto = String(player?.photoUrl || "").trim();
  const src = rawPhoto || dummyPlayerPhoto;
  const cropStyle = getPlayerCropStyle(player);
  const hasCustomCrop = Boolean(cropStyle);

  useEffect(() => {
    setTriedPng(false);
  }, [src]);

  const resolvedBg =
    bgClass ||
    PLAYER_BG_STYLES[player?.photoBgTheme || "studio-dark"] ||
    PLAYER_BG_STYLES["studio-dark"];

  return (
    <div
      className={`border overflow-hidden flex items-center justify-center shrink-0 ${resolvedBg} ${className}`}
    >
      <img
        src={src}
        alt={player?.name || "Player"}
        style={cropStyle}
        onError={(e) => {
          if (!triedPng && base) {
            setTriedPng(true);
            e.currentTarget.src = `${base}players/1.png`;
          }
        }}
        className={`w-full h-full object-cover ${
          hasCustomCrop ? "object-center" : "object-top"
        }`}
      />
    </div>
  );
}

// ============================================================================
// SECTION 02: MAIN LIVE AUCTION STAGE COMPONENT
// ============================================================================
export default function LiveAuctionStage({
  auctionId,
  initialMode = "display",
  allowControl = false
}) {
  const base = import.meta.env.BASE_URL;
  const dummyPlayerPhoto = `${base}players/1.jpg`;

  const safeInitialMode =
    !allowControl && initialMode === "control" ? "display" : initialMode;

  // --- Core Stage & Firestore Subscriptions State ---
  const [mode, setMode] = useState(safeInitialMode); // 'control' | 'display' | 'squads'
  const [auction, setAuction] = useState(null);
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [copiedLink, setCopiedLink] = useState(false);

  // --- Live Screen Background Upload & URL State ---
  const [showBgEditor, setShowBgEditor] = useState(false);
  const [bgUrlInput, setBgUrlInput] = useState("");
  const [uploadingBg, setUploadingBg] = useState(false);
  const [savingBg, setSavingBg] = useState(false);

  // --- Selected Team Squad Modal State ---
  const [selectedSquadTeamId, setSelectedSquadTeamId] = useState(null);

  // --- Effects: Mode Sync, Background Sync & Real-Time Listeners ---
  useEffect(() => {
    if (!allowControl && initialMode === "control") {
      setMode("display");
    } else {
      setMode(initialMode);
    }
  }, [initialMode, allowControl]);

  useEffect(() => {
    setBgUrlInput(String(auction?.stageBgUrl || ""));
  }, [auction?.stageBgUrl, auction?.id]);

  useEffect(() => {
    if (!auctionId) return;
    const unsubAuction = subscribeToAuction(auctionId, setAuction);
    const unsubTeams = subscribeToAuctionTeams(auctionId, setTeams);
    const unsubPlayers = subscribeToAuctionPlayers(auctionId, (list) => {
      console.log(
        "%c[CROP_DEBUG] Auction Players Snapshot:",
        "color: #38bdf8; font-weight: bold;",
        list.map((p) => ({
          id: p.id,
          name: p.name,
          photoUrl: p.photoUrl,
          cropRect: p.cropRect
        }))
      );
      setPlayers(list);
    });

    return () => {
      unsubAuction();
      unsubTeams();
      unsubPlayers();
    };
  }, [auctionId]);

  // --- Derived / Memoized Auction Data ---
  const activePlayer = useMemo(
    () => players.find((p) => p.id === auction?.activePlayerId) || null,
    [players, auction?.activePlayerId]
  );

  const leadingTeam = useMemo(
    () => teams.find((t) => t.id === auction?.currentBidderTeamId) || null,
    [teams, auction?.currentBidderTeamId]
  );

  const unsoldCount = useMemo(
    () => players.filter((p) => p.status === "unsold").length,
    [players]
  );

  const pendingCount = useMemo(
    () => players.filter((p) => p.status === "pending").length,
    [players]
  );

  const upcomingPreviewPlayers = useMemo(() => {
    const poolTarget = activePlayer?.pool || "A";
    const available = players.filter(
      (p) =>
        p.id !== activePlayer?.id &&
        (p.status === "pending" || p.status === "unsold")
    );
    const samePool = available.filter((p) => (p.pool || "A") === poolTarget);
    const others = available.filter((p) => (p.pool || "A") !== poolTarget);
    return [...samePool, ...others].slice(0, 5);
  }, [players, activePlayer?.id, activePlayer?.pool]);

  const selectedSquadTeam = useMemo(
    () => teams.find((t) => t.id === selectedSquadTeamId) || null,
    [teams, selectedSquadTeamId]
  );

  const selectedSquadPlayers = useMemo(() => {
    if (!selectedSquadTeamId) return [];
    return players.filter((p) => p.soldToTeamId === selectedSquadTeamId);
  }, [players, selectedSquadTeamId]);

  const projectorFullUrl = useMemo(() => {
    const origin = window.location.origin;
    const cleanBase = base.endsWith("/") ? base : `${base}/`;
    return `${origin}${cleanBase}#/auction-live/${auctionId}`;
  }, [base, auctionId]);

  // --- Event Handlers: Link & Stage Background ---
  const handleCopyProjectorLink = async () => {
    try {
      await navigator.clipboard.writeText(projectorFullUrl);
      setCopiedLink(true);
      showSuccess(
        "लिंक कॉपी झाली",
        "प्रोजेक्टर / लाईव्ह स्क्रीन लिंक कॉपी केली आहे."
      );
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showError("कॉपी त्रुटी", "लिंक कॉपी करता आली नाही.");
    }
  };

  const handleUploadStageBg = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !auction?.id) return;
    setUploadingBg(true);
    try {
      const url = await uploadToImgbb(file, {
        maxWidth: 1600,
        quality: 0.82,
        namePrefix: `${auction.title || "AUCTION"}_STAGE_BG`
      });
      setBgUrlInput(url);
      await updateAuction(auction.id, { stageBgUrl: url });
      showSuccess(
        "बॅकग्राउंड अपलोड झाले",
        "Live Screen साठी नवीन बॅकग्राउंड सेव्ह झाले आहे."
      );
    } catch (err) {
      showError("अपलोड त्रुटी", err.message);
    } finally {
      setUploadingBg(false);
    }
  };

  const handleSaveStageBgUrl = async (e) => {
    e.preventDefault();
    if (!auction?.id) return;
    setSavingBg(true);
    try {
      const cleanUrl = bgUrlInput.trim();
      await updateAuction(auction.id, { stageBgUrl: cleanUrl });
      showSuccess(
        "अपडेट झाले",
        cleanUrl
          ? "बॅकग्राउंड URL Live Screen वर लागू केला आहे."
          : "डिफॉल्ट बॅकग्राउंड सेट केले आहे."
      );
    } catch (err) {
      showError("त्रुटी", err.message || "बॅकग्राउंड URL सेव्ह करता आला नाही.");
    } finally {
      setSavingBg(false);
    }
  };

  if (!auction) {
    return (
      <div className="p-6 text-center text-sm text-slate-500">
        लाईव्ह ऑक्शन डेटा लोड होत आहे...
      </div>
    );
  }

  const isControlActive = allowControl && mode === "control";
  const shouldMaskPublicPurse =
    Boolean(auction.hidePurseOnPublic) && !allowControl;
  const currentBid = Number(auction.currentBid || 0);
  const nextIncrement = getBidIncrement(currentBid, auction.incrementSlabs);
  const nextBidPreview = auction.currentBidderTeamId
    ? currentBid + nextIncrement
    : currentBid;

  return (
    <div className="space-y-5 bg-slate-950 text-white p-3 sm:p-6 rounded-3xl border border-slate-800 shadow-2xl">
      {/* ====================================================================
          SECTION 03: TOP HEADER & VIEW / PROJECTOR CONTROLS
         ==================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 border-b border-slate-800 pb-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              {(auction.status || "draft").toUpperCase()}
            </span>
            <span className="text-[11px] text-slate-400 font-bold truncate">
              {auction.organizer} • {auction.id}
            </span>
            {shouldMaskPublicPurse && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                <Lock className="w-2.5 h-2.5" />
                <span>Purse Hidden (Owner PIN)</span>
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-2xl font-black text-white mt-0.5 truncate">
            {auction.title}
          </h2>
        </div>

        {/* Mode Buttons + Owner PIN Link + Projector Link & Copy */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
          <div
            className={`${
              allowControl ? "grid grid-cols-3" : "grid grid-cols-2"
            } sm:flex items-center gap-1 sm:gap-2 w-full sm:w-auto`}
          >
            {allowControl && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSquadTeamId(null);
                  setMode("control");
                }}
                className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-black whitespace-nowrap cursor-pointer ${
                  isControlActive
                    ? "bg-orange-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <Sliders className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Control</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectedSquadTeamId(null);
                setMode("display");
              }}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-black whitespace-nowrap cursor-pointer ${
                mode === "display"
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <Tv className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Live Screen</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedSquadTeamId(null);
                setMode("squads");
              }}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-black whitespace-nowrap cursor-pointer ${
                mode === "squads"
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Squads</span>
            </button>
          </div>

          {allowControl && (
            <button
              type="button"
              onClick={() => setShowBgEditor((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl bg-slate-900 hover:bg-slate-800 text-sky-300 border border-sky-500/30 text-[10px] sm:text-xs font-black whitespace-nowrap cursor-pointer"
            >
              <ImageIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>BG Photo/URL</span>
            </button>
          )}

          {!allowControl && (
            <a
              href={`#/auction-team/${auctionId}`}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[10px] sm:text-xs font-black whitespace-nowrap"
            >
              <KeyRound className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Owner PIN</span>
            </a>
          )}

          {allowControl && (
            <div className="grid grid-cols-2 sm:flex items-center gap-1 sm:gap-1.5 w-full sm:w-auto">
              <a
                href={`#/auction-live/${auctionId}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/30 text-[10px] sm:text-xs font-black whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Projector</span>
              </a>

              <button
                type="button"
                onClick={handleCopyProjectorLink}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[10px] sm:text-xs font-black whitespace-nowrap cursor-pointer"
              >
                {copiedLink ? (
                  <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                )}
                <span>{copiedLink ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ====================================================================
          SECTION 04: LIVE SCREEN BACKGROUND UPLOAD & URL EDITOR
         ==================================================================== */}
      {allowControl && showBgEditor && (
        <form
          onSubmit={handleSaveStageBgUrl}
          className="bg-slate-900/95 border border-sky-500/30 rounded-2xl p-3.5 sm:p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-sky-300">
              Live Screen बॅकग्राउंड फोटो अपलोड किंवा URL सेट करा
            </span>
            <button
              type="button"
              onClick={() => setShowBgEditor(false)}
              className="text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
            >
              बंद करा
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold cursor-pointer shrink-0">
              <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
              <span>{uploadingBg ? "अपलोड होत आहे..." : "फोटो अपलोड"}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadStageBg}
                className="hidden"
              />
            </label>

            <input
              type="text"
              value={bgUrlInput}
              onChange={(e) => setBgUrlInput(e.target.value)}
              placeholder="बॅकग्राउंड Image URL (रिक्त ठेवल्यास डिफॉल्ट AUCTION + Hammer BG येईल)"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />

            <button
              type="submit"
              disabled={savingBg || uploadingBg}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer shrink-0"
            >
              {savingBg ? "सेव्ह..." : "URL सेव्ह करा"}
            </button>
          </div>
        </form>
      )}

      {/* ====================================================================
          SECTION 05: ACTIVE MODE VIEW (SQUADS / LIVE SCREEN / CONTROL)
         ==================================================================== */}
      {mode === "squads" ? (
        <AuctionStageSquadsView
          auction={auction}
          teams={teams}
          players={players}
          activePlayer={activePlayer}
          selectedSquadTeamId={selectedSquadTeamId}
          onSelectSquadTeamId={setSelectedSquadTeamId}
          shouldMaskPublicPurse={shouldMaskPublicPurse}
          dummyPlayerPhoto={dummyPlayerPhoto}
          base={base}
        />
      ) : !isControlActive ? (
        <AuctionStageDisplayView
          activePlayer={activePlayer}
          leadingTeam={leadingTeam}
          currentBid={currentBid}
          nextIncrement={nextIncrement}
          upcomingPreviewPlayers={upcomingPreviewPlayers}
          pendingCount={pendingCount}
          unsoldCount={unsoldCount}
          stageBgUrl={auction.stageBgUrl || ""}
          dummyPlayerPhoto={dummyPlayerPhoto}
          base={base}
        />
      ) : (
        <AuctionStageControlView
          auction={auction}
          teams={teams}
          players={players}
          activePlayer={activePlayer}
          leadingTeam={leadingTeam}
          currentBid={currentBid}
          nextIncrement={nextIncrement}
          nextBidPreview={nextBidPreview}
          pendingCount={pendingCount}
          unsoldCount={unsoldCount}
          dummyPlayerPhoto={dummyPlayerPhoto}
          base={base}
        />
      )}

      {/* ====================================================================
          SECTION 06: ALL TEAMS PURSE, MAX BID & SQUAD SUMMARY STRIP
         ==================================================================== */}
      <div className="space-y-3 pt-2 border-t border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <Wallet className="w-4 h-4 text-amber-400" />
            <span>
              {shouldMaskPublicPurse
                ? "संघांचे खेळाडू व स्थिती (बजेट Owner PIN वर)"
                : "संघांचे शिल्लक बजेट, Max Bid आणि खेळाडू"}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            कार्डवर क्लिक करून Squad पहा
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {teams.map((t) => {
            const teamPlayers = players.filter((p) => p.soldToTeamId === t.id);
            const isLeading = auction.currentBidderTeamId === t.id;
            const maxBid = getMaxAllowedBid(
              t,
              auction,
              activePlayer?.basePrice || auction.basePrice
            );

            return (
              <div
                key={t.id}
                onClick={() => setSelectedSquadTeamId(t.id)}
                className={`rounded-2xl p-3 border space-y-2 transition cursor-pointer ${
                  isLeading
                    ? "bg-emerald-950/60 border-emerald-500"
                    : "bg-slate-900 hover:border-slate-700 border-slate-800"
                }`}
              >
                <div className="flex items-center gap-2">
                  {t.logoUrl ? (
                    <img
                      src={t.logoUrl}
                      alt={t.name}
                      className="w-8 h-8 rounded-lg object-contain bg-black p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-orange-500/20 text-orange-300 font-black text-xs flex items-center justify-center shrink-0">
                      {t.shortName || "TM"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {t.name}
                    </div>
                    <div className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      <span>
                        {t.playersCount || 0}/{auction.maxPlayers}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  {shouldMaskPublicPurse ? (
                    <div className="text-[11px] font-black text-amber-300 py-1">
                      🔒 Team PIN Only
                    </div>
                  ) : (
                    <>
                      <div className="text-[10px] text-slate-400">
                        शिल्लक बजेट
                      </div>
                      <div className="text-sm font-black text-amber-400">
                        ₹{Number(t.remainingPurse || 0).toLocaleString()}
                      </div>
                      <div className="text-[11px] font-bold text-emerald-400 mt-0.5">
                        Max Bid: ₹{maxBid.toLocaleString()}
                      </div>
                    </>
                  )}
                </div>

                <div className="text-[10px] text-slate-400 line-clamp-2">
                  {teamPlayers.length > 0
                    ? teamPlayers.map((tp) => tp.name).join(", ")
                    : "अद्याप खेळाडू नाहीत"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ====================================================================
          SECTION 07: SELECTED TEAM FULL SQUAD DETAIL MODAL
         ==================================================================== */}
      {selectedSquadTeam && mode !== "squads" && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-2xl max-h-[85vh] rounded-3xl border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  {selectedSquadTeam.name} — Squad ({selectedSquadPlayers.length}/
                  {auction.maxPlayers})
                </h3>
                <div className="text-xs text-slate-400 mt-0.5">
                  {shouldMaskPublicPurse ? (
                    <span className="text-amber-300 font-bold">
                      🔒 बजेट व Max Bid पाहण्यासाठी Team Owner PIN वापरा
                    </span>
                  ) : (
                    <>
                      शिल्लक: ₹
                      {Number(
                        selectedSquadTeam.remainingPurse || 0
                      ).toLocaleString()}{" "}
                      • Max Bid: ₹
                      {getMaxAllowedBid(
                        selectedSquadTeam,
                        auction,
                        activePlayer?.basePrice || auction.basePrice
                      ).toLocaleString()}
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSquadTeamId(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5">
              {selectedSquadPlayers.length > 0 ? (
                selectedSquadPlayers.map((sp) => (
                  <div
                    key={sp.id}
                    className="flex items-center justify-between gap-3 bg-slate-950 p-3 rounded-2xl border border-slate-800"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StagePlayerPhoto
                        player={sp}
                        dummyPlayerPhoto={dummyPlayerPhoto}
                        base={base}
                        bgClass={
                          PLAYER_BG_STYLES[sp.photoBgTheme || "studio-dark"] ||
                          PLAYER_BG_STYLES["studio-dark"]
                        }
                        className="w-12 h-12 rounded-xl"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white truncate">
                          {sp.name}
                        </div>
                        <div className="text-xs text-amber-300 font-bold">
                          {sp.role} • Pool {sp.pool || "A"}
                        </div>
                      </div>
                    </div>

                    <div className="text-sm font-black text-emerald-400 shrink-0">
                      {shouldMaskPublicPurse
                        ? "🔒 PIN Only"
                        : `₹${Number(sp.soldPrice || 0).toLocaleString()}`}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-xs text-slate-400">
                  या संघाने अद्याप कोणताही खेळाडू खरेदी केलेला नाही.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
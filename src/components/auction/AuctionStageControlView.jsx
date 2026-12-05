// src/components/auction/AuctionStageControlView.jsx
import React, { useState, useMemo } from "react";
import {
  Gavel,
  Undo2,
  CheckCircle2,
  XCircle,
  Search,
  ListFilter,
  ChevronDown,
  ChevronUp,
  RotateCcw
} from "lucide-react";
import {
  getMaxAllowedBid,
  placeTeamBid,
  undoLastBid,
  markPlayerSold,
  markPlayerUnsold,
  setLivePlayerForAuction
} from "../../services/auctionService";
import { showSuccess, showError } from "../../utils/alert";
import { StagePlayerPhoto } from "./LiveAuctionStage";

// ============================================================================
// SECTION 01: CONSTANTS & CAREER STATS DISPLAY HELPER
// ============================================================================
const PLAYER_BG_STYLES = {
  "studio-dark":
    "bg-gradient-to-b from-slate-800 via-slate-900 to-black border-slate-700",
  "warm-amber":
    "bg-gradient-to-b from-amber-900/70 via-orange-950 to-slate-950 border-amber-500/40",
  "clean-slate":
    "bg-gradient-to-b from-slate-200 via-slate-100 to-white border-slate-300"
};

export function getDisplayCareerStats(player = {}) {
  const cs =
    player?.careerStats && typeof player.careerStats === "object"
      ? player.careerStats
      : player?.stats && typeof player.stats === "object"
      ? player.stats
      : {};

  const matchesVal = cs.matches ?? player?.matches;
  const runsVal = cs.runs ?? player?.runs;
  const wicketsVal = cs.wickets ?? player?.wickets;
  const srVal =
    cs.strikeRate ??
    player?.strikeRate ??
    cs.economy ??
    cs.economyRate ??
    player?.economy ??
    "";

  const hasAny =
    (matchesVal !== undefined && matchesVal !== null && matchesVal !== "") ||
    (runsVal !== undefined && runsVal !== null && runsVal !== "") ||
    (wicketsVal !== undefined && wicketsVal !== null && wicketsVal !== "") ||
    String(srVal || "").trim() !== "";

  return {
    matches:
      hasAny && matchesVal !== undefined && matchesVal !== null && matchesVal !== ""
        ? matchesVal
        : "-",
    runs:
      hasAny && runsVal !== undefined && runsVal !== null && runsVal !== ""
        ? runsVal
        : "-",
    wickets:
      hasAny && wicketsVal !== undefined && wicketsVal !== null && wicketsVal !== ""
        ? wicketsVal
        : "-",
    srOrEco: String(srVal || "").trim() || "-"
  };
}

// ============================================================================
// SECTION 02: AUCTIONEER CONTROL VIEW COMPONENT
// ============================================================================
export default function AuctionStageControlView({
  auction,
  teams = [],
  players = [],
  activePlayer = null,
  leadingTeam = null,
  currentBid = 0,
  nextIncrement = 500,
  nextBidPreview = 0,
  pendingCount = 0,
  unsoldCount = 0,
  dummyPlayerPhoto = "",
  base = "/"
}) {
  // --- Action Busy & Player Queue Filter State ---
  const [busy, setBusy] = useState(false);
  const [showPlayerPicker, setShowPlayerPicker] = useState(!activePlayer);
  const [statusFilter, setStatusFilter] = useState("ALL_AVAILABLE");
  const [poolFilter, setPoolFilter] = useState("ALL");
  const [playerSearch, setPlayerSearch] = useState("");

  // --- Pools & Filtered Queue Players ---
  const availablePools = useMemo(() => {
    const set = new Set(players.map((p) => p.pool || "A"));
    return ["ALL", ...Array.from(set)];
  }, [players]);

  const queuePlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return players.filter((p) => {
      const isAvailableStatus =
        p.status === "pending" || p.status === "unsold" || p.status === "live";
      if (!isAvailableStatus) return false;

      if (statusFilter === "unsold" && p.status !== "unsold") return false;
      if (statusFilter === "pending" && p.status !== "pending") return false;

      const matchesPool =
        poolFilter === "ALL" || (p.pool || "A") === poolFilter;
      if (!matchesPool) return false;

      if (!q) return true;
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.role || "").toLowerCase().includes(q) ||
        (p.pool || "").toLowerCase().includes(q)
      );
    });
  }, [players, statusFilter, poolFilter, playerSearch]);

  // --- Auction Stage & Bid Action Handlers ---
  const handlePickPlayer = async (player) => {
    if (!auction?.id) return;
    setBusy(true);
    try {
      await setLivePlayerForAuction(auction.id, player);
      setShowPlayerPicker(false);
      showSuccess(
        player.status === "unsold" ? "Re-Auction Live" : "Live खेळाडू",
        `${player.name} लिलावासाठी आला आहे.`
      );
    } catch (err) {
      showError("त्रुटी", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBid = async (teamId) => {
    if (!auction?.id) return;
    setBusy(true);
    try {
      await placeTeamBid(auction.id, teamId);
    } catch (err) {
      showError("बोली लागू शकली नाही", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!auction?.id) return;
    setBusy(true);
    try {
      await undoLastBid(auction.id);
      showSuccess("Undo", "शेवटची बोली रद्द केली आहे.");
    } catch (err) {
      showError("त्रुटी", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSold = async () => {
    if (!auction?.id) return;
    setBusy(true);
    try {
      await markPlayerSold(auction.id);
      setShowPlayerPicker(true);
      showSuccess("SOLD!", "खेळाडू विकला गेला आणि बजेट अपडेट झाले.");
    } catch (err) {
      showError("SOLD शक्य नाही", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUnsold = async () => {
    if (!auction?.id) return;
    setBusy(true);
    try {
      await markPlayerUnsold(auction.id);
      setShowPlayerPicker(true);
      showSuccess("UNSOLD", "खेळाडू Unsold म्हणून नोंदवला आहे.");
    } catch (err) {
      showError("त्रुटी", err.message);
    } finally {
      setBusy(false);
    }
  };

  const activeBgClass =
    PLAYER_BG_STYLES[activePlayer?.photoBgTheme || "studio-dark"] ||
    PLAYER_BG_STYLES["studio-dark"];

  const activeStats = useMemo(
    () => getDisplayCareerStats(activePlayer || {}),
    [activePlayer]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* ====================================================================
          SECTION 03: ACTIVE PLAYER CARD, STATS, BID & SOLD/UNSOLD ACTIONS
         ==================================================================== */}
      <div className="lg:col-span-5 bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-800 space-y-4">
        {activePlayer ? (
          <>
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span className="px-3 py-1 rounded-full bg-orange-500/20 text-orange-300 font-black border border-orange-500/30">
                  Pool {activePlayer.pool || "A"} • {activePlayer.role}
                </span>
                {activePlayer.status === "unsold" && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/30">
                    Re-Auction
                  </span>
                )}
              </div>
              <span className="text-slate-400 font-bold">
                Base: ₹{Number(activePlayer.basePrice || 0).toLocaleString()}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-4">
              <StagePlayerPhoto
                player={activePlayer}
                dummyPlayerPhoto={dummyPlayerPhoto}
                base={base}
                bgClass={activeBgClass}
                className="w-44 sm:w-38 h-48 rounded-2xl mx-auto sm:mx-0 shadow-lg"
              />

              <div className="flex-1 w-full bg-slate-950/90 rounded-2xl p-3.5 border border-slate-800 flex flex-col justify-between space-y-3">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-orange-400 font-black">
                    Player Profile & Stats
                  </div>
                  <h3 className="text-lg font-black text-white leading-snug mt-0.5">
                    {activePlayer.name}
                  </h3>
                  <div className="text-xs text-slate-400 font-semibold mt-0.5">
                    {activePlayer.specialty || activePlayer.role}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">सामने</div>
                    <div className="text-sm font-black text-white">
                      {activeStats.matches}
                    </div>
                  </div>
                  <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">धावा</div>
                    <div className="text-sm font-black text-amber-400">
                      {activeStats.runs}
                    </div>
                  </div>
                  <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">बळी</div>
                    <div className="text-sm font-black text-emerald-400">
                      {activeStats.wickets}
                    </div>
                  </div>
                  <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">SR / Eco</div>
                    <div className="text-sm font-black text-sky-400">
                      {activeStats.srOrEco}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 flex items-center justify-between border-t border-slate-800 pt-2">
                  <span>पुढील वाढ स्लॅब:</span>
                  <span className="font-black text-amber-300">
                    +₹{nextIncrement.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-slate-950 rounded-2xl p-4 border border-amber-500/30 text-center space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold">
                सध्याची बोली
              </div>
              <div className="text-3xl sm:text-4xl font-black text-amber-400">
                ₹{currentBid.toLocaleString()}
              </div>
              <div className="text-sm font-black text-emerald-400 pt-1">
                {leadingTeam
                  ? `आघाडीवर: ${leadingTeam.name}`
                  : "सुरुवातीची बोली प्रतीक्षेत..."}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                disabled={busy || !(auction?.bidHistory?.length > 0)}
                onClick={handleUndo}
                className="inline-flex items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-black cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
                <span>Undo</span>
              </button>

              <button
                type="button"
                disabled={busy || !leadingTeam}
                onClick={handleSold}
                className="inline-flex items-center justify-center gap-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>SOLD</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleUnsold}
                className="inline-flex items-center justify-center gap-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>UNSOLD</span>
              </button>
            </div>
          </>
        ) : (
          <div className="py-16 text-center space-y-2">
            <Gavel className="w-10 h-10 text-orange-400 mx-auto" />
            <div className="text-base font-black text-white">
              पुढचा खेळाडू निवडा
            </div>
            <p className="text-xs text-slate-400">
              उजव्या/खालच्या खेळाडू यादीतून खेळाडूवर क्लिक करून Live स्टेजवर आणा.
            </p>
          </div>
        )}
      </div>

      {/* ====================================================================
          SECTION 04: TEAM BID BUTTONS & PLAYER QUEUE PICKER
         ==================================================================== */}
      <div className="lg:col-span-7 space-y-5">
        {activePlayer && (
          <div className="bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-white">
                बोली लावा (Next Bid: ₹{nextBidPreview.toLocaleString()})
              </h4>
              <span className="text-[11px] text-slate-400">
                Min Players: {auction?.minPlayers} | Max: {auction?.maxPlayers}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {teams.map((t) => {
                const maxAllowed = getMaxAllowedBid(
                  t,
                  auction,
                  activePlayer.basePrice
                );
                const isLeading = auction?.currentBidderTeamId === t.id;
                const canBid =
                  !busy &&
                  !isLeading &&
                  Number(t.playersCount || 0) <
                    Number(auction?.maxPlayers || 12) &&
                  nextBidPreview <= maxAllowed;

                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!canBid}
                    onClick={() => handleBid(t.id)}
                    className={`p-3 rounded-2xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                      isLeading
                        ? "bg-emerald-950/70 border-emerald-500 text-white"
                        : canBid
                        ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-white"
                        : "bg-slate-900/60 border-slate-800 text-slate-500 opacity-60 cursor-not-allowed"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-black text-xs sm:text-sm truncate">
                        {t.name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        शिल्लक: ₹
                        {Number(t.remainingPurse || 0).toLocaleString()} • Max: ₹
                        {maxAllowed.toLocaleString()}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-orange-600 text-white text-[11px] font-black shrink-0">
                      {isLeading
                        ? "Leading"
                        : `₹${nextBidPreview.toLocaleString()}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowPlayerPicker((prev) => !prev)}
              className="flex items-center gap-2 text-sm font-black text-white cursor-pointer"
            >
              <ListFilter className="w-4 h-4 text-orange-400" />
              <span>
                खेळाडू निवडा ({queuePlayers.length} उपलब्ध • Unsold:{" "}
                {unsoldCount})
              </span>
              {showPlayerPicker ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {unsoldCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowPlayerPicker(true);
                  setStatusFilter("unsold");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-black cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Unsold ({unsoldCount})</span>
              </button>
            )}
          </div>

          {showPlayerPicker && (
            <>
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="खेळाडूचे नाव, रोल किंवा Pool शोधा..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStatusFilter("ALL_AVAILABLE")}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        statusFilter === "ALL_AVAILABLE"
                          ? "bg-orange-600 text-white"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      सर्व ({pendingCount + unsoldCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("pending")}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        statusFilter === "pending"
                          ? "bg-orange-600 text-white"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      Pending ({pendingCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("unsold")}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        statusFilter === "unsold"
                          ? "bg-amber-500 text-slate-950"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      Unsold ({unsoldCount})
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {availablePools.map((pool) => (
                      <button
                        key={pool}
                        type="button"
                        onClick={() => setPoolFilter(pool)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          poolFilter === pool
                            ? "bg-slate-200 text-slate-950"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {pool === "ALL" ? "All Pools" : `Pool ${pool}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {queuePlayers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handlePickPlayer(p)}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left text-xs transition cursor-pointer ${
                      p.id === auction?.activePlayerId
                        ? "bg-orange-600/20 border-orange-500 text-white"
                        : p.status === "unsold"
                        ? "bg-amber-950/40 hover:bg-amber-950/70 border-amber-500/40 text-amber-100"
                        : "bg-slate-800/70 hover:bg-slate-800 border-slate-700 text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <StagePlayerPhoto
                        player={p}
                        dummyPlayerPhoto={dummyPlayerPhoto}
                        base={base}
                        bgClass={
                          PLAYER_BG_STYLES[p.photoBgTheme || "studio-dark"] ||
                          PLAYER_BG_STYLES["studio-dark"]
                        }
                        className="w-9 h-9 rounded-lg"
                      />
                      <div className="min-w-0">
                        <div className="font-bold truncate">{p.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {p.role} • Pool {p.pool || "A"} • ₹
                          {Number(p.basePrice || 0).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-950 text-amber-300 shrink-0">
                      {p.status === "unsold" ? "Re-Bid" : p.status}
                    </span>
                  </button>
                ))}
                {queuePlayers.length === 0 && (
                  <div className="col-span-full text-center py-6 text-xs text-slate-500">
                    या फिल्टरमध्ये कोणताही खेळाडू सापडला नाही.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
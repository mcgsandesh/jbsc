// src/components/scoring/EndTournamentPopupModal.jsx
import React, { useState, useEffect, useMemo } from "react";
import { X, Trophy, Award, CheckCircle2 } from "lucide-react";
import { buildTournamentStatsAndAwardLists } from "../../services/tournamentAwardsAndSync";

// === SECTION 01: AVATAR & LOGO HELPERS START ===
function resolvePhotoSrc(obj = {}) {
  return (
    obj?.photoUrl ||
    obj?.avatarUrl ||
    obj?.imageUrl ||
    obj?.logoUrl ||
    obj?.photo ||
    obj?.avatar ||
    obj?.image ||
    obj?.logo ||
    ""
  );
}

function CircleBadge({ name = "", obj = null, sizeClass = "w-14 h-14" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = resolvePhotoSrc(obj || {});

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const initials =
    String(name || obj?.name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "?";

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name || obj?.name || "Item"}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-slate-900 border-2 border-amber-400/50 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-slate-800 border-2 border-slate-700 text-amber-300 text-xs font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}
// === SECTION 01: AVATAR & LOGO HELPERS END ===

export default function EndTournamentPopupModal({
  isOpen = false,
  tournament = null,
  teams = [],
  players = [],
  matches = [],
  initialSelection = null,
  onClose,
  onSaveEndTournament
}) {
  // === SECTION 02: STATE & DERIVED LISTS START ===
  const [winnerTeamId, setWinnerTeamId] = useState("");
  const [runnerTeamId, setRunnerTeamId] = useState("");
  const [potPlayerId, setPotPlayerId] = useState("");
  const [bestBatsmanId, setBestBatsmanId] = useState("");
  const [bestBowlerId, setBestBowlerId] = useState("");

  // null | "winner" | "runner" | "pot" | "best_batsman" | "best_bowler"
  const [pickerModalType, setPickerModalType] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setWinnerTeamId(
      initialSelection?.winnerTeamId || tournament?.winnerTeamId || ""
    );
    setRunnerTeamId(
      initialSelection?.runnerTeamId || tournament?.runnerTeamId || ""
    );
    setPotPlayerId(
      initialSelection?.playerOfTournament?.playerId ||
        tournament?.playerOfTournament?.playerId ||
        ""
    );
    setBestBatsmanId(
      initialSelection?.bestBatsman?.playerId ||
        tournament?.bestBatsman?.playerId ||
        ""
    );
    setBestBowlerId(
      initialSelection?.bestBowler?.playerId ||
        tournament?.bestBowler?.playerId ||
        ""
    );
    setPickerModalType(null);
  }, [isOpen, initialSelection, tournament]);

  const playerMap = useMemo(
    () => Object.fromEntries((players || []).map((p) => [p.id, p])),
    [players]
  );

  const teamMap = useMemo(
    () => Object.fromEntries((teams || []).map((t) => [t.id, t])),
    [teams]
  );

  const eligibleTeams = useMemo(() => {
    const tIds = Array.isArray(tournament?.tournamentTeamIds)
      ? tournament.tournamentTeamIds
      : [];
    if (tIds.length > 0) {
      return tIds.map((id) => teamMap[id]).filter(Boolean);
    }
    return teams || [];
  }, [tournament, teamMap, teams]);

  const tournamentMatches = useMemo(() => {
    if (!tournament?.id) return matches || [];
    return (matches || []).filter((m) => m.tournamentId === tournament.id);
  }, [matches, tournament?.id]);

  const statsBundle = useMemo(() => {
    const bundle = buildTournamentStatsAndAwardLists(
      tournamentMatches,
      playerMap
    );
    const fallbackList = (players || []).map((pl) => ({
      playerId: pl.id,
      name: pl.name,
      runs: 0,
      twos: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      wickets: 0,
      economy: 0,
      dotBallsBowled: 0,
      totalMvpPoints: 0
    }));

    return {
      potList:
        bundle.seriesMvpCandidates?.length > 0
          ? bundle.seriesMvpCandidates
          : fallbackList,
      batList:
        bundle.batsmanCandidates?.length > 0
          ? bundle.batsmanCandidates
          : fallbackList,
      bowlList:
        bundle.bowlerCandidates?.length > 0
          ? bundle.bowlerCandidates
          : fallbackList
    };
  }, [tournamentMatches, playerMap, players]);

  const winnerTeamObj = winnerTeamId ? teamMap[winnerTeamId] : null;
  const runnerTeamObj = runnerTeamId ? teamMap[runnerTeamId] : null;

  const potCandidateObj = useMemo(
    () => statsBundle.potList.find((p) => p.playerId === potPlayerId) || null,
    [statsBundle.potList, potPlayerId]
  );
  const bestBatCandidateObj = useMemo(
    () => statsBundle.batList.find((p) => p.playerId === bestBatsmanId) || null,
    [statsBundle.batList, bestBatsmanId]
  );
  const bestBowlCandidateObj = useMemo(
    () => statsBundle.bowlList.find((p) => p.playerId === bestBowlerId) || null,
    [statsBundle.bowlList, bestBowlerId]
  );

  const potPlayerRaw = potPlayerId ? playerMap[potPlayerId] : null;
  const bestBatRaw = bestBatsmanId ? playerMap[bestBatsmanId] : null;
  const bestBowlRaw = bestBowlerId ? playerMap[bestBowlerId] : null;
  // === SECTION 02: STATE & DERIVED LISTS END ===

  if (!isOpen || !tournament) return null;

  // === SECTION 03: SAVE HANDLER START ===
  const handleSaveClick = async () => {
    setSaving(true);
    try {
      const payload = {
        tournamentId: tournament.id,
        winnerTeamId: winnerTeamId || "",
        winnerTeamName: winnerTeamObj?.name || "",
        runnerTeamId: runnerTeamId || "",
        runnerTeamName: runnerTeamObj?.name || "",
        playerOfTournament: potCandidateObj
          ? {
              playerId: potCandidateObj.playerId,
              name: potCandidateObj.name,
              runs: Number(potCandidateObj.runs || 0),
              wickets: Number(potCandidateObj.wickets || 0),
              totalMvpPoints: Number(potCandidateObj.totalMvpPoints || 0)
            }
          : null,
        bestBatsman: bestBatCandidateObj
          ? {
              playerId: bestBatCandidateObj.playerId,
              name: bestBatCandidateObj.name,
              runs: Number(bestBatCandidateObj.runs || 0),
              twos: Number(bestBatCandidateObj.twos || 0),
              fours: Number(bestBatCandidateObj.fours || 0),
              sixes: Number(bestBatCandidateObj.sixes || 0),
              strikeRate: Number(bestBatCandidateObj.strikeRate || 0)
            }
          : null,
        bestBowler: bestBowlCandidateObj
          ? {
              playerId: bestBowlCandidateObj.playerId,
              name: bestBowlCandidateObj.name,
              wickets: Number(bestBowlCandidateObj.wickets || 0),
              economy: Number(bestBowlCandidateObj.economy || 0),
              dotBallsBowled: Number(bestBowlCandidateObj.dotBallsBowled || 0)
            }
          : null,
        endedAt: new Date().toISOString()
      };

      if (typeof onSaveEndTournament === "function") {
        await onSaveEndTournament(payload);
      }
      if (typeof onClose === "function") {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };
  // === SECTION 03: SAVE HANDLER END ===

  // === SECTION 04: SUB-POPUP PICKER FOR TEAM / PLAYER AWARDS START ===
  if (pickerModalType) {
    const isTeamPicker =
      pickerModalType === "winner" || pickerModalType === "runner";

    const activePlayerList =
      pickerModalType === "best_batsman"
        ? statsBundle.batList
        : pickerModalType === "best_bowler"
        ? statsBundle.bowlList
        : statsBundle.potList;

    const selectedPlayerIdForPicker =
      pickerModalType === "best_batsman"
        ? bestBatsmanId
        : pickerModalType === "best_bowler"
        ? bestBowlerId
        : potPlayerId;

    const modalTitle =
      pickerModalType === "winner"
        ? "Winner Team निवडा"
        : pickerModalType === "runner"
        ? "Runner Team निवडा"
        : pickerModalType === "best_batsman"
        ? "Best Batsman निवडा"
        : pickerModalType === "best_bowler"
        ? "Best Bowler निवडा"
        : "Player Of Tournament निवडा";

    return (
      <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden text-white">
          <div className="flex items-center justify-between px-4 py-3 bg-slate-950 border-b border-slate-800">
            <span className="text-sm font-black text-amber-300">
              {modalTitle}
            </span>
            <button
              type="button"
              onClick={() => setPickerModalType(null)}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isTeamPicker && (
            <div className="grid grid-cols-12 px-4 py-2 bg-slate-900/90 border-b border-slate-800 text-[10px] font-black uppercase text-slate-400">
              <span className="col-span-7">Player</span>
              <span className="col-span-2 text-right">Run</span>
              <span className="col-span-1 text-right">Wkt</span>
              <span className="col-span-2 text-right text-amber-300">MVP</span>
            </div>
          )}

          <div className="overflow-y-auto divide-y divide-slate-800/80 p-2 space-y-1 flex-1">
            {isTeamPicker ? (
              eligibleTeams.length > 0 ? (
                eligibleTeams.map((tm) => {
                  const isSelected =
                    (pickerModalType === "winner" && tm.id === winnerTeamId) ||
                    (pickerModalType === "runner" && tm.id === runnerTeamId);

                  return (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => {
                        if (pickerModalType === "winner") {
                          setWinnerTeamId(tm.id);
                        } else {
                          setRunnerTeamId(tm.id);
                        }
                        setPickerModalType(null);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer transition ${
                        isSelected
                          ? "bg-amber-400/20 border border-amber-400"
                          : "bg-slate-950/70 hover:bg-slate-800/80 border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CircleBadge
                          name={tm.name}
                          obj={tm}
                          sizeClass="w-10 h-10"
                        />
                        <span className="text-xs font-black text-white truncate">
                          {tm.name}
                        </span>
                      </div>
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              ) : (
                <div className="text-center py-8 text-xs text-slate-400">
                  संघ उपलब्ध नाहीत.
                </div>
              )
            ) : activePlayerList.length > 0 ? (
              activePlayerList.map((cand, idx) => {
                const rawPl = playerMap[cand.playerId] || {};
                const isSelected = cand.playerId === selectedPlayerIdForPicker;

                return (
                  <button
                    key={cand.playerId}
                    type="button"
                    onClick={() => {
                      if (pickerModalType === "best_batsman") {
                        setBestBatsmanId(cand.playerId);
                      } else if (pickerModalType === "best_bowler") {
                        setBestBowlerId(cand.playerId);
                      } else {
                        setPotPlayerId(cand.playerId);
                      }
                      setPickerModalType(null);
                    }}
                    className={`w-full grid grid-cols-12 items-center gap-1 px-2.5 py-2 rounded-xl text-left cursor-pointer transition ${
                      isSelected
                        ? "bg-amber-400/20 border border-amber-400"
                        : "bg-slate-950/70 hover:bg-slate-800/80 border border-transparent"
                    }`}
                  >
                    <div className="col-span-7 flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-black text-slate-400 w-4 shrink-0">
                        {idx + 1}
                      </span>
                      <CircleBadge
                        name={cand.name}
                        obj={rawPl}
                        sizeClass="w-9 h-9"
                      />
                      <span className="text-xs font-black text-white truncate">
                        {cand.name}
                      </span>
                    </div>
                    <span className="col-span-2 text-right font-mono text-xs text-slate-200">
                      {cand.runs}
                    </span>
                    <span className="col-span-1 text-right font-mono text-xs text-emerald-300">
                      {cand.wickets}
                    </span>
                    <span className="col-span-2 text-right font-black text-xs text-amber-300">
                      {cand.totalMvpPoints}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="text-center py-8 text-xs text-slate-400">
                No data to show
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
  // === SECTION 04: SUB-POPUP PICKER FOR TEAM / PLAYER AWARDS END ===

  // === SECTION 05: MAIN END TOURNAMENT MODAL VIEW START ===
  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto text-white space-y-3.5">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-black text-white">
              Tournament Winners & Awards
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Winner & Runner Row */}
        <div className="grid grid-cols-2 gap-3 px-4 pt-1">
          <button
            type="button"
            onClick={() => setPickerModalType("winner")}
            className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-slate-950/90 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-400/50 cursor-pointer transition"
          >
            <span className="text-xs font-black text-amber-300">Winner</span>
            <CircleBadge
              name={winnerTeamObj?.name || "Select Team"}
              obj={winnerTeamObj}
              sizeClass="w-14 h-14"
            />
            <span className="text-[11px] font-black text-white text-center line-clamp-1">
              {winnerTeamObj?.name || "Select Team"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPickerModalType("runner")}
            className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-slate-950/90 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-400/50 cursor-pointer transition"
          >
            <span className="text-xs font-black text-slate-300">Runner</span>
            <CircleBadge
              name={runnerTeamObj?.name || "Select Team"}
              obj={runnerTeamObj}
              sizeClass="w-14 h-14"
            />
            <span className="text-[11px] font-black text-white text-center line-clamp-1">
              {runnerTeamObj?.name || "Select Team"}
            </span>
          </button>
        </div>

        {/* Player Of Tournament (POT) */}
        <div className="px-4">
          <button
            type="button"
            onClick={() => setPickerModalType("pot")}
            className="w-full flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-950/90 hover:bg-slate-800/80 border border-slate-800 hover:border-purple-400/50 cursor-pointer transition"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-purple-300">
              <Award className="w-4 h-4" />
              <span>Player Of Tournament (POT)</span>
            </span>
            <CircleBadge
              name={potCandidateObj?.name || potPlayerRaw?.name || "Select Player"}
              obj={potPlayerRaw || { name: potCandidateObj?.name }}
              sizeClass="w-14 h-14"
            />
            <div className="text-center">
              <div className="text-xs font-black text-white">
                {potCandidateObj?.name || potPlayerRaw?.name || "Select Player"}
              </div>
              {potCandidateObj && (
                <div className="text-[10px] font-bold text-amber-300">
                  MVP {potCandidateObj.totalMvpPoints} •{" "}
                  {potCandidateObj.runs}R / {potCandidateObj.wickets}W
                </div>
              )}
            </div>
          </button>
        </div>

        {/* Best Batsman & Best Bowler Row */}
        <div className="grid grid-cols-2 gap-3 px-4">
          <button
            type="button"
            onClick={() => setPickerModalType("best_batsman")}
            className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-950/90 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-400/50 cursor-pointer transition"
          >
            <span className="text-[11px] font-black text-amber-300">
              Best Batsman
            </span>
            <CircleBadge
              name={
                bestBatCandidateObj?.name ||
                bestBatRaw?.name ||
                "Select Batsman"
              }
              obj={bestBatRaw || { name: bestBatCandidateObj?.name }}
              sizeClass="w-12 h-12"
            />
            <span className="text-[11px] font-black text-white text-center line-clamp-1">
              {bestBatCandidateObj?.name ||
                bestBatRaw?.name ||
                "Select Batsman"}
            </span>
            {bestBatCandidateObj && (
              <span className="text-[10px] font-bold text-slate-400">
                {bestBatCandidateObj.runs}R • SR {bestBatCandidateObj.strikeRate}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPickerModalType("best_bowler")}
            className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-950/90 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-400/50 cursor-pointer transition"
          >
            <span className="text-[11px] font-black text-emerald-300">
              Best Bowler
            </span>
            <CircleBadge
              name={
                bestBowlCandidateObj?.name ||
                bestBowlRaw?.name ||
                "Select Bowler"
              }
              obj={bestBowlRaw || { name: bestBowlCandidateObj?.name }}
              sizeClass="w-12 h-12"
            />
            <span className="text-[11px] font-black text-white text-center line-clamp-1">
              {bestBowlCandidateObj?.name ||
                bestBowlRaw?.name ||
                "Select Bowler"}
            </span>
            {bestBowlCandidateObj && (
              <span className="text-[10px] font-bold text-slate-400">
                {bestBowlCandidateObj.wickets}W • Eco{" "}
                {bestBowlCandidateObj.economy}
              </span>
            )}
          </button>
        </div>

        {/* SAVE Button */}
        <div className="px-4 pb-4">
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveClick}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer transition"
          >
            {saving ? "SAVING..." : "SAVE"}
          </button>
        </div>
      </div>
    </div>
  );
  // === SECTION 05: MAIN END TOURNAMENT MODAL VIEW END ===
}
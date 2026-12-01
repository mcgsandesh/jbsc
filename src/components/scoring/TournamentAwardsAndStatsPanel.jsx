// src/components/scoring/TournamentAwardsAndStatsPanel.jsx
import React, { useState, useEffect, useMemo } from "react";
import { BarChart3, Flame, Info, X } from "lucide-react";
import {
  buildTournamentStatsAndAwardLists,
  computeMatchStatsAndMvpCandidates,
  detectMatchStage,
  MVP_RULES_META
} from "../../services/tournamentAwardsAndSync";

// === SECTION 01: STAGE & STUMPS STATISTICS TABS CONFIG START ===
const STAGE_TABS = [
  { id: "all", label: "All Stages" },
  { id: "league", label: "League" },
  { id: "semi", label: "Semi" },
  { id: "final", label: "Final" }
];

const STUMPS_STAT_TABS = [
  { id: "most_runs", label: "Most Runs" },
  { id: "most_wickets", label: "Most Wickets" },
  { id: "highest_score", label: "Highest Score" },
  { id: "best_bowl", label: "Best Bowl" },
  { id: "most_sixes", label: "Most Sixes" },
  { id: "most_fours", label: "Most Fours" },
  { id: "mvp", label: "MVP" }
];
// === SECTION 01: STAGE & STUMPS STATISTICS TABS CONFIG END ===

// === SECTION 02: PLAYER AVATAR BADGE WITH MULTI-KEY PHOTO SUPPORT START ===
function resolvePlayerPhoto(player = {}) {
  return (
    player.photoUrl ||
    player.avatarUrl ||
    player.imageUrl ||
    player.photo ||
    player.avatar ||
    player.image ||
    player.profileUrl ||
    player.profilePhoto ||
    player.profileImage ||
    player.imgUrl ||
    ""
  );
}

function StatsPlayerAvatar({
  name = "",
  player = null,
  photoUrl = "",
  sizeClass = "w-9 h-9"
}) {
  const [imgErr, setImgErr] = useState(false);
  const resolvedSrc = photoUrl || resolvePlayerPhoto(player || {});

  useEffect(() => {
    setImgErr(false);
  }, [resolvedSrc]);

  const initials =
    String(name || player?.name || "P")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "P";

  if (resolvedSrc && !imgErr) {
    return (
      <img
        src={resolvedSrc}
        alt={name || player?.name || "Player"}
        onError={() => setImgErr(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-slate-800 border-2 border-amber-400/40 shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border border-slate-700 text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}
// === SECTION 02: PLAYER AVATAR BADGE WITH MULTI-KEY PHOTO SUPPORT END ===

export default function TournamentAwardsAndStatsPanel({
  tournamentId = "",
  matches = [],
  players = [],
  teams = []
}) {
  // === SECTION 03: STATE & DATA DERIVATION START ===
  const [scopeMode, setScopeMode] = useState("tournament"); // "tournament" | "match"
  const [stageFilter, setStageFilter] = useState("all"); // "all" | "league" | "semi" | "final"
  const [stumpsTab, setStumpsTab] = useState("most_runs");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [showMvpRulesModal, setShowMvpRulesModal] = useState(false);

  const playerMap = useMemo(
    () => Object.fromEntries((players || []).map((p) => [p.id, p])),
    [players]
  );

  const teamMap = useMemo(
    () => Object.fromEntries((teams || []).map((t) => [t.id, t])),
    [teams]
  );

  const tournamentMatches = useMemo(() => {
    const list = Array.isArray(matches) ? matches : [];
    if (!tournamentId) return list;
    return list.filter((m) => m.tournamentId === tournamentId);
  }, [matches, tournamentId]);

  useEffect(() => {
    if (!selectedMatchId && tournamentMatches.length > 0) {
      setSelectedMatchId(tournamentMatches[0].id);
    }
  }, [tournamentMatches, selectedMatchId]);
  // === SECTION 03: STATE & DATA DERIVATION END ===

  // === SECTION 04: STUMPS-STYLE STATISTICS LIST DERIVATION START ===
  const stumpsLeaderboard = useMemo(() => {
    const stageMatches =
      stageFilter === "all"
        ? tournamentMatches
        : tournamentMatches.filter(
            (m) => detectMatchStage(m) === stageFilter
          );

    if (stumpsTab === "highest_score") {
      const inningsScores = [];
      stageMatches.forEach((m) => {
        (m.innings || []).forEach((inn) => {
          Object.entries(inn.playerStats || {}).forEach(([pid, st]) => {
            const r = Number(st?.runs || 0);
            const b = Number(st?.balls || 0);
            if (r > 0 || b > 0) {
              inningsScores.push({
                id: `${m.id}_${inn.inningsNumber || 1}_${pid}`,
                playerId: pid,
                name: playerMap[pid]?.name || pid,
                subLabel:
                  teamMap[playerMap[pid]?.teamId]?.name ||
                  m.matchTitle ||
                  "Match",
                valueText: st?.out ? `${r}` : `${r}*`,
                sortNum: r
              });
            }
          });
        });
      });
      return inningsScores.sort((a, b) => b.sortNum - a.sortNum);
    }

    if (stumpsTab === "best_bowl") {
      const spells = [];
      stageMatches.forEach((m) => {
        (m.innings || []).forEach((inn) => {
          Object.entries(inn.playerStats || {}).forEach(([pid, st]) => {
            const w = Number(st?.wickets || 0);
            const rc = Number(st?.runsConceded || 0);
            const bb = Number(st?.ballsBowled || 0);
            if (bb > 0 || w > 0) {
              spells.push({
                id: `${m.id}_${inn.inningsNumber || 1}_${pid}`,
                playerId: pid,
                name: playerMap[pid]?.name || pid,
                subLabel:
                  teamMap[playerMap[pid]?.teamId]?.name ||
                  m.matchTitle ||
                  "Match",
                valueText: `${w}-${rc}`,
                wSort: w,
                rSort: rc
              });
            }
          });
        });
      });
      return spells.sort((a, b) => {
        if (b.wSort !== a.wSort) return b.wSort - a.wSort;
        return a.rSort - b.rSort;
      });
    }

    const bundle = buildTournamentStatsAndAwardLists(stageMatches, playerMap);
    const rows = bundle.fullStats || [];

    if (stumpsTab === "most_wickets") {
      return [...rows]
        .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          subLabel: teamMap[playerMap[r.playerId]?.teamId]?.name || "",
          valueText: `${r.wickets}`,
          extraText: `Dots: ${r.dotBallsBowled} • Eco: ${r.economy}`
        }));
    }

    if (stumpsTab === "most_sixes") {
      return [...rows]
        .sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          subLabel: teamMap[playerMap[r.playerId]?.teamId]?.name || "",
          valueText: `${r.sixes}`,
          extraText: `Runs: ${r.runs} • 2s: ${r.twos}`
        }));
    }

    if (stumpsTab === "most_fours") {
      return [...rows]
        .sort((a, b) => b.fours - a.fours || b.runs - a.runs)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          subLabel: teamMap[playerMap[r.playerId]?.teamId]?.name || "",
          valueText: `${r.fours}`,
          extraText: `Runs: ${r.runs} • 2s: ${r.twos}`
        }));
    }

    if (stumpsTab === "mvp") {
      return [...rows]
        .sort((a, b) => b.totalMvpPoints - a.totalMvpPoints)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          subLabel: teamMap[playerMap[r.playerId]?.teamId]?.name || "",
          valueText: `${r.totalMvpPoints}`,
          extraText: `Bat ${r.runs}R • Bowl ${r.wickets}W • Dots ${r.dotBallsBowled}`
        }));
    }

    return [...rows]
      .sort((a, b) => b.runs - a.runs || b.sixes - a.sixes)
      .map((r) => ({
        id: r.playerId,
        playerId: r.playerId,
        name: r.name,
        subLabel: teamMap[playerMap[r.playerId]?.teamId]?.name || "",
        valueText: `${r.runs}`,
        extraText: `2s: ${r.twos} • 4s: ${r.fours} • 6s: ${r.sixes}`
      }));
  }, [tournamentMatches, stageFilter, stumpsTab, playerMap, teamMap]);
  // === SECTION 04: STUMPS-STYLE STATISTICS LIST DERIVATION END ===

  // === SECTION 05: MATCH-WISE STATS DERIVATION START ===
  const activeMatchObj = useMemo(
    () =>
      tournamentMatches.find((m) => m.id === selectedMatchId) ||
      tournamentMatches[0] ||
      null,
    [tournamentMatches, selectedMatchId]
  );

  const singleMatchData = useMemo(() => {
    if (!activeMatchObj) return { stageType: "league", playerStatsList: [] };
    return computeMatchStatsAndMvpCandidates(activeMatchObj, playerMap);
  }, [activeMatchObj, playerMap]);
  // === SECTION 05: MATCH-WISE STATS DERIVATION END ===

  // === SECTION 06: RENDER CLEAN TOURNAMENT & MATCH STATISTICS START ===
  return (
    <div className="space-y-3.5 text-white text-xs">
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-black text-white">Statistics</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMvpRulesModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/30 text-[10px] font-black cursor-pointer"
            >
              <Info className="w-3 h-3" />
              <span>MVP Rules</span>
            </button>

            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setScopeMode("tournament")}
                className={`px-3 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  scopeMode === "tournament"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300"
                }`}
              >
                Tournament
              </button>
              <button
                type="button"
                onClick={() => setScopeMode("match")}
                className={`px-3 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  scopeMode === "match"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300"
                }`}
              >
                Match-wise
              </button>
            </div>
          </div>
        </div>

        {scopeMode === "tournament" ? (
          <>
            {/* Stage Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {STAGE_TABS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStageFilter(st.id)}
                  className={`shrink-0 px-3 py-1 rounded-xl text-[11px] font-black cursor-pointer ${
                    stageFilter === st.id
                      ? "bg-orange-600 text-white"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Stumps-style Category Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800 pb-2">
              {STUMPS_STAT_TABS.map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setStumpsTab(tabItem.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                    stumpsTab === tabItem.id
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-950 text-slate-300 border border-slate-800"
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>

            {/* Ranked List */}
            <div className="space-y-1.5">
              {stumpsLeaderboard.length > 0 ? (
                stumpsLeaderboard.map((item, idx) => {
                  const pl = playerMap[item.playerId] || {};
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 bg-slate-950/90 px-3 py-2.5 rounded-xl border border-slate-800"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-slate-800 text-amber-300 text-[11px] font-black flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <StatsPlayerAvatar
                          name={item.name}
                          player={pl}
                          sizeClass="w-9 h-9"
                        />
                        <div className="min-w-0">
                          <div className="font-black text-white text-xs truncate">
                            {item.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {[item.subLabel, item.extraText]
                              .filter(Boolean)
                              .join(" • ")}
                          </div>
                        </div>
                      </div>

                      <span className="text-base font-black text-amber-400 shrink-0">
                        {item.valueText}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-6 text-slate-400">
                  या कॅटेगरीसाठी आकडेवारी उपलब्ध नाही.
                </div>
              )}
            </div>
          </>
        ) : (
          /* Match-wise Stats View */
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                value={activeMatchObj?.id || ""}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white"
              >
                {tournamentMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.matchTitle || `Match #${m.matchNumber || 1}`} •{" "}
                    {teamMap[m.teamAId]?.name || "A"} vs{" "}
                    {teamMap[m.teamBId]?.name || "B"} (
                    {detectMatchStage(m).toUpperCase()})
                  </option>
                ))}
              </select>

              {activeMatchObj?.manOfTheMatch?.name && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-black">
                  <Flame className="w-3.5 h-3.5" />
                  <span>MOTM: {activeMatchObj.manOfTheMatch.name}</span>
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-2">Player</th>
                    <th className="py-2 px-1.5 text-right">R(B)</th>
                    <th className="py-2 px-1.5 text-right text-amber-300">2s</th>
                    <th className="py-2 px-1.5 text-right">4s/6s</th>
                    <th className="py-2 px-1.5 text-right text-emerald-300">W</th>
                    <th className="py-2 pl-1.5 text-right text-purple-300">MVP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {(singleMatchData.playerStatsList || []).map((row) => (
                    <tr key={row.playerId}>
                      <td className="py-2 pr-2 font-black text-white">
                        {row.name}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono">
                        {row.runs}({row.ballsFaced})
                      </td>
                      <td className="py-2 px-1.5 text-right font-bold text-amber-300">
                        {row.twos}
                      </td>
                      <td className="py-2 px-1.5 text-right text-slate-300">
                        {row.fours}/{row.sixes}
                      </td>
                      <td className="py-2 px-1.5 text-right font-black text-emerald-300">
                        {row.wickets}
                      </td>
                      <td className="py-2 pl-1.5 text-right font-black text-purple-300">
                        {row.mvpPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* MVP Rules (i) Modal */}
      {showMvpRulesModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-4 space-y-3 text-xs text-slate-200 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="font-black text-sm text-amber-300">
                {MVP_RULES_META.title}
              </span>
              <button
                type="button"
                onClick={() => setShowMvpRulesModal(false)}
                className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="font-black text-amber-300">Batting Points</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
                {MVP_RULES_META.batting.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="font-black text-emerald-300">Bowling Points</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
                {MVP_RULES_META.bowling.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="font-black text-purple-300">Fielding Points</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
                {MVP_RULES_META.fielding.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
  // === SECTION 06: RENDER CLEAN TOURNAMENT & MATCH STATISTICS END ===
}
// src/components/scoring/TeamDetailSubView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  UserPlus,
  ArrowLeft,
  Trash2,
  Search,
  Trophy,
  BarChart3,
  Share2,
  Sparkles,
  MapPin,
  ArrowUpDown
} from "lucide-react";
import { formatOversFromBalls } from "../../services/scoringLocalEngine";
import { showSuccess } from "../../utils/alert";

// === SECTION 01: AVATAR & TEAM LOGO HELPERS START ===
function getMediaSrc(obj = {}) {
  return (
    obj?.photoUrl ||
    obj?.logoUrl ||
    obj?.avatarUrl ||
    obj?.imageUrl ||
    obj?.photo ||
    obj?.logo ||
    ""
  );
}

function buildBadgePhotoStyle(obj = {}) {
  const rect = obj?.cropRect;
  if (
    rect &&
    typeof rect === "object" &&
    rect.w !== undefined &&
    rect.h !== undefined
  ) {
    const x = Math.max(0, Math.min(95, Number(rect.x ?? 0)));
    const y = Math.max(0, Math.min(95, Number(rect.y ?? 0)));
    const w = Math.max(10, Math.min(100 - x, Number(rect.w ?? 100)));
    const h = Math.max(10, Math.min(100 - y, Number(rect.h ?? 100)));

    const cx = x + w / 2;
    const cy = y + h / 2;
    const zoom = Math.min(100 / w, 100 / h);
    const tx = (50 - cx) * zoom;
    const ty = (50 - cy) * zoom;

    return {
      transform: `translate(${tx}%, ${ty}%) scale(${zoom})`,
      transformOrigin: "center center"
    };
  }

  const zoom = Number(obj?.photoZoom ?? 1);
  const px = Number(obj?.photoX ?? 0);
  const py = Number(obj?.photoY ?? 0);
  if (zoom !== 1 || px !== 0 || py !== 0) {
    return {
      transform: `translate(${px * 0.4}%, ${py * 0.4}%) scale(${zoom})`,
      transformOrigin: "center center"
    };
  }

  return undefined;
}

export function EntityCircleBadge({
  obj = null,
  label = "?",
  sizeClass = "w-9 h-9",
  ringClass = "border-slate-700"
}) {
  const [failed, setFailed] = useState(false);
  const src = getMediaSrc(obj || {});
  const cropStyle = buildBadgePhotoStyle(obj || {});
  const hasCustomCrop = Boolean(cropStyle);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials =
    String(label || obj?.name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "?";

  if (src && !failed) {
    return (
      <span
        className={`${sizeClass} rounded-full overflow-hidden bg-black border ${ringClass} shrink-0 inline-flex items-center justify-center`}
      >
        <img
          src={src}
          alt={label || obj?.name || "Avatar"}
          style={cropStyle}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover ${
            hasCustomCrop ? "object-center" : "object-top"
          }`}
        />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border ${ringClass} text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}
// === SECTION 01: AVATAR & TEAM LOGO HELPERS END ===

// === SECTION 02: TEAM OUTCOME & PLAYER ANALYTICS HELPERS START ===
function getTeamMatchOutcome(matchObj, teamId) {
  if (!matchObj || !teamId) {
    return { code: "S", label: "Scheduled", tone: "upcoming" };
  }
  if (matchObj.status !== "completed") {
    return {
      code: matchObj.status === "live" ? "LIVE" : "S",
      label: matchObj.status === "live" ? "Live" : "Scheduled",
      tone: matchObj.status === "live" ? "live" : "upcoming"
    };
  }
  if (matchObj.isTied || !matchObj.winnerTeamId) {
    return { code: "T", label: "Tied", tone: "tied" };
  }
  if (matchObj.winnerTeamId === teamId) {
    return { code: "W", label: "Won", tone: "win" };
  }
  return { code: "L", label: "Lost", tone: "loss" };
}

function buildTeamPlayerAnalytics(teamId, scopedMatches = [], playerMap = {}) {
  const map = {};

  (scopedMatches || []).forEach((m) => {
    if (!m || (m.teamAId !== teamId && m.teamBId !== teamId)) return;
    const bpo = Math.max(1, Number(m.ballsPerOver || 6));

    (m.innings || []).forEach((inn) => {
      Object.entries(inn.playerStats || {}).forEach(([pid, st]) => {
        if (!map[pid]) {
          const pObj = playerMap[pid] || { id: pid, name: pid };
          map[pid] = {
            playerId: pid,
            name: pObj.name || pid,
            role: pObj.role || "",
            playerObj: pObj,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            wickets: 0,
            ballsBowled: 0,
            runsConceded: 0,
            dotBallsBowled: 0,
            bpo,
            impactScore: 0
          };
        }

        const item = map[pid];
        item.runs += Number(st.runs || 0);
        item.balls += Number(st.balls || 0);
        item.fours += Number(st.fours || 0);
        item.sixes += Number(st.sixes || 0);
        item.wickets += Number(st.wickets || 0);
        item.ballsBowled += Number(st.ballsBowled || 0);
        item.runsConceded += Number(st.runsConceded || 0);
        item.dotBallsBowled += Number(st.dotBallsBowled || 0);

        item.impactScore = Number(
          (
            item.runs * 1 +
            item.fours * 1 +
            item.sixes * 2 +
            item.wickets * 20 +
            item.dotBallsBowled * 1
          ).toFixed(1)
        );
      });
    });
  });

  return Object.values(map).map((row) => ({
    ...row,
    strikeRate:
      row.balls > 0 ? ((row.runs / row.balls) * 100).toFixed(1) : "0.0",
    economy:
      row.ballsBowled > 0
        ? (row.runsConceded / (row.ballsBowled / row.bpo)).toFixed(1)
        : "0.0"
  }));
}
// === SECTION 02: TEAM OUTCOME & PLAYER ANALYTICS HELPERS END ===

export default function TeamDetailSubView({
  currentTeam,
  teamMap = {},
  playerMap = {},
  playingPlayers = [],
  benchPlayers = [],
  squadPlayerIds = [],
  squadFilterQuery = "",
  setSquadFilterQuery,
  sortAzEnabled = false,
  setSortAzEnabled,
  currentTeamAllMatches = [],
  currentTeamFilteredMatches = [],
  currentTeamTournaments = [],
  teamDetailTab = "overview",
  setTeamDetailTab,
  teamScope = "tournament",
  setTeamScope,
  onBackToTeamsList,
  onOpenAddPlayer,
  onOpenCreatePlayer,
  onToggleLineStatus,
  onRemovePlayer,
  onOpenMatchDetails = null,
  onOpenPlayerProfile = null
}) {
  // === SECTION 03: CONFIRMATION & DERIVED MEMOS START ===
  const [pendingRemovePlayer, setPendingRemovePlayer] = useState(null);

  const completedAll = useMemo(
    () => currentTeamAllMatches.filter((m) => m.status === "completed"),
    [currentTeamAllMatches]
  );

  const wonCount = useMemo(
    () =>
      completedAll.filter((m) => m.winnerTeamId === currentTeam?.id).length,
    [completedAll, currentTeam?.id]
  );

  const lostCount = useMemo(
    () =>
      completedAll.filter(
        (m) => m.winnerTeamId && m.winnerTeamId !== currentTeam?.id
      ).length,
    [completedAll, currentTeam?.id]
  );

  const winPct =
    completedAll.length > 0
      ? ((wonCount / completedAll.length) * 100).toFixed(1)
      : "0.0";
  const lossPct =
    completedAll.length > 0
      ? ((lostCount / completedAll.length) * 100).toFixed(1)
      : "0.0";

  const last5Form = useMemo(
    () =>
      [...completedAll]
        .slice(-5)
        .reverse()
        .map((m) => getTeamMatchOutcome(m, currentTeam?.id)),
    [completedAll, currentTeam?.id]
  );

  const upcomingMatches = useMemo(
    () =>
      currentTeamAllMatches.filter(
        (m) => m.status === "scheduled" || m.status === "live"
      ),
    [currentTeamAllMatches]
  );

  const recentRunsBars = useMemo(() => {
    const slice = [...completedAll].slice(-5);
    return slice.map((m, idx) => {
      const runs = (m.innings || [])
        .filter((inn) => inn.battingTeamId === currentTeam?.id)
        .reduce((sum, inn) => sum + Number(inn.runs || 0), 0);
      const oppId =
        m.teamAId === currentTeam?.id ? m.teamBId : m.teamAId;
      const opp = teamMap[oppId];
      return {
        id: m.id || `r_${idx}`,
        runs,
        label: opp?.shortName || opp?.name?.slice(0, 3) || `M${idx + 1}`
      };
    });
  }, [completedAll, currentTeam?.id, teamMap]);

  const maxBarRuns = Math.max(
    10,
    ...recentRunsBars.map((b) => Number(b.runs || 0))
  );

  const scopedPlayerStats = useMemo(
    () =>
      buildTeamPlayerAnalytics(
        currentTeam?.id,
        currentTeamFilteredMatches,
        playerMap
      ),
    [currentTeam?.id, currentTeamFilteredMatches, playerMap]
  );

  const overallPlayerStats = useMemo(
    () =>
      buildTeamPlayerAnalytics(
        currentTeam?.id,
        currentTeamAllMatches,
        playerMap
      ),
    [currentTeam?.id, currentTeamAllMatches, playerMap]
  );

  const top3Performers = useMemo(
    () =>
      [...overallPlayerStats]
        .sort((a, b) => b.impactScore - a.impactScore || b.runs - a.runs)
        .slice(0, 3),
    [overallPlayerStats]
  );

  const sortedStatsRows = useMemo(
    () =>
      [...scopedPlayerStats].sort(
        (a, b) => b.runs - a.runs || b.wickets - a.wickets
      ),
    [scopedPlayerStats]
  );
  // === SECTION 03: CONFIRMATION & DERIVED MEMOS END ===

  if (!currentTeam) return null;

  // === SECTION 04: SHARE & PLAYER PROFILE TRIGGER START ===
  const triggerPlayerProfile = (playerObj) => {
    if (!playerObj || typeof onOpenPlayerProfile !== "function") return;
    onOpenPlayerProfile(playerObj.id || playerObj.playerCode || playerObj.name);
  };

  const handleShareProfile = async () => {
    const topStr = top3Performers
      .map((p) => `${p.name} (${p.runs}R, ${p.wickets}W)`)
      .join(", ");
    const text = [
      `🏏 ${currentTeam.name} (${currentTeam.shortName || currentTeam.teamCode})`,
      currentTeam.slogan ? `“${currentTeam.slogan}”` : "",
      `Played: ${completedAll.length} | Won: ${wonCount} | Lost: ${lostCount}`,
      topStr ? `Top Performers: ${topStr}` : ""
    ]
      .filter(Boolean)
      .join("\n");

    try {
      if (navigator.share) {
        await navigator.share({ title: currentTeam.name, text });
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        showSuccess("प्रोफाइल कॉपी झाले", "संघाची माहिती क्लिपबोर्डवर कॉपी केली आहे.");
      }
    } catch {
      showSuccess("माहिती तयार", text);
    }
  };
  // === SECTION 04: SHARE & PLAYER PROFILE TRIGGER END ===

  return (
    <div className="space-y-3.5 text-white">
      {/* === SECTION 05: HEADER & SUB-TABS START === */}
      <div className="bg-slate-900 p-3.5 rounded-2xl border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToTeamsList}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>संघ</span>
            </button>

            <EntityCircleBadge
              obj={currentTeam}
              label={currentTeam.name}
              sizeClass="w-10 h-10"
              ringClass="border-amber-400/50"
            />

            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-base font-black text-white truncate">
                {currentTeam.name}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span>{currentTeam.shortName || currentTeam.teamCode}</span>
                {currentTeam.place && (
                  <span className="inline-flex items-center gap-0.5">
                    • <MapPin className="w-3 h-3 inline" /> {currentTeam.place}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleShareProfile}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border border-amber-400/35 text-xs font-black cursor-pointer shrink-0"
            title="Share Team Profile"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pt-1 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {[
            { id: "overview", label: "Team Overview" },
            { id: "players", label: `Players (${squadPlayerIds.length})` },
            { id: "matches", label: `Matches (${currentTeamAllMatches.length})` },
            {
              id: "tournaments",
              label: `Tournaments (${currentTeamTournaments.length})`
            },
            { id: "statistics", label: "Statistics" }
          ].map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTeamDetailTab(tb.id)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                teamDetailTab === tb.id
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>
      </div>
      {/* === SECTION 05: HEADER & SUB-TABS END === */}

      {/* === SECTION 06: TAB 1 — TEAM OVERVIEW START === */}
      {teamDetailTab === "overview" && (
        <div className="space-y-3 text-xs">
          {/* Slogan + Last 5 Form (W light green, L light red) + Ratio */}
          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-black text-amber-300 uppercase">
                  संघ माहिती
                </div>
                {currentTeam.slogan && (
                  <div className="text-xs italic text-slate-300 mt-0.5">
                    “{currentTeam.slogan}”
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 mr-0.5">
                  Last 5:
                </span>
                {last5Form.length > 0 ? (
                  last5Form.map((f, i) => (
                    <span
                      key={i}
                      className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center border ${
                        f.tone === "win"
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                          : f.tone === "loss"
                          ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                          : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                      }`}
                    >
                      {f.code}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-500">-</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">
                  Played
                </div>
                <div className="text-lg font-black text-white">
                  {completedAll.length}
                </div>
              </div>
              <div className="bg-emerald-950/30 p-3 rounded-xl border border-emerald-500/30">
                <div className="text-[10px] text-emerald-300 uppercase font-bold">
                  Won
                </div>
                <div className="text-lg font-black text-emerald-300">
                  {wonCount}
                </div>
              </div>
              <div className="bg-rose-950/30 p-3 rounded-xl border border-rose-500/30">
                <div className="text-[10px] text-rose-300 uppercase font-bold">
                  Lost
                </div>
                <div className="text-lg font-black text-rose-400">
                  {lostCount}
                </div>
              </div>
            </div>

            {/* Win / Loss Percentage Bar */}
            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 space-y-1.5">
              <div className="flex justify-between text-[11px] font-bold">
                <span className="text-emerald-300">Won - {winPct}%</span>
                <span className="text-rose-300">Lost - {lossPct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden flex">
                <div
                  style={{ width: `${Math.min(100, Number(winPct))}%` }}
                  className="bg-emerald-400 h-full"
                />
                <div
                  style={{ width: `${Math.min(100, Number(lossPct))}%` }}
                  className="bg-rose-400 h-full"
                />
              </div>
            </div>

            <div className="text-[11px] text-slate-400">
              Club:{" "}
              <strong className="text-slate-200">
                {currentTeam.club || "-"}
              </strong>{" "}
              • Squad:{" "}
              <strong className="text-slate-200">
                {squadPlayerIds.length}
              </strong>{" "}
              (Playing: {playingPlayers.length}, Bench: {benchPlayers.length})
            </div>
          </div>

          {/* Top 3 Performers with Photo */}
          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-black text-amber-300 uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Top 3 Performers</span>
              </span>
              <span className="text-[10px] text-slate-400">Impact Points</span>
            </div>

            {top3Performers.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {top3Performers.map((pf, idx) => (
                  <div
                    key={pf.playerId}
                    onClick={() => triggerPlayerProfile(pf.playerObj || { id: pf.playerId })}
                    className="bg-slate-950 hover:border-amber-400/60 rounded-xl p-3 border border-slate-800 flex items-center sm:flex-col sm:text-center gap-2.5 cursor-pointer transition"
                  >
                    <div className="relative">
                      <EntityCircleBadge
                        obj={pf.playerObj}
                        label={pf.name}
                        sizeClass="w-12 h-12"
                        ringClass={
                          idx === 0
                            ? "border-amber-400"
                            : idx === 1
                            ? "border-slate-400"
                            : "border-amber-700"
                        }
                      />
                      <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center">
                        #{idx + 1}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 sm:w-full">
                      <div className="font-black text-white truncate">
                        {pf.name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {pf.runs}R • {pf.wickets}W
                      </div>
                      <div className="text-[11px] font-black text-amber-300 mt-0.5">
                        {pf.impactScore} pts
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-3 text-slate-400">
                अद्याप खेळाडूंची कामगिरी नोंदलेली नाही.
              </div>
            )}
          </div>

          {/* Upcoming / Scheduled Matches */}
          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300 uppercase">
              Upcoming / Scheduled Matches ({upcomingMatches.length})
            </div>

            {upcomingMatches.length > 0 ? (
              <div className="space-y-2">
                {upcomingMatches.map((um) => {
                  const oppId =
                    um.teamAId === currentTeam.id ? um.teamBId : um.teamAId;
                  const opp = teamMap[oppId];
                  return (
                    <div
                      key={um.id}
                      onClick={() =>
                        typeof onOpenMatchDetails === "function" &&
                        onOpenMatchDetails(um.id)
                      }
                      className="bg-slate-950 hover:border-amber-400/60 rounded-xl p-2.5 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <EntityCircleBadge
                          obj={currentTeam}
                          label={currentTeam.name}
                          sizeClass="w-7 h-7"
                        />
                        <span className="text-[10px] font-black text-amber-400">
                          VS
                        </span>
                        <EntityCircleBadge
                          obj={opp}
                          label={opp?.name || "Opponent"}
                          sizeClass="w-7 h-7"
                        />
                        <div className="min-w-0">
                          <div className="font-black text-white truncate">
                            {currentTeam.name} vs {opp?.name || "Opponent"}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {um.tournamentName}
                            {um.date ? ` • ${um.date}` : ""}
                            {um.time ? ` ${um.time}` : ""}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[10px] font-black uppercase shrink-0">
                        {um.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-2.5 text-slate-400">
                कोणताही आगामी सामना शेड्यूल केलेला नाही.
              </div>
            )}
          </div>

          {/* Recent Matches Runs Bar */}
          {recentRunsBars.length > 0 && (
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
              <div className="font-black text-amber-300 uppercase">
                Runs Scored In Recent Matches
              </div>
              <div className="grid grid-cols-5 gap-2 items-end h-24 bg-slate-950 p-3 rounded-xl border border-slate-800">
                {recentRunsBars.map((bar) => {
                  const pct = Math.max(
                    12,
                    Math.round((bar.runs / maxBarRuns) * 100)
                  );
                  return (
                    <div
                      key={bar.id}
                      className="flex flex-col items-center justify-end h-full gap-1"
                    >
                      <span className="text-[10px] font-black text-amber-300">
                        {bar.runs}
                      </span>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-full rounded-t bg-sky-500/80 border border-sky-400/50"
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 truncate max-w-full">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      {/* === SECTION 06: TAB 1 — TEAM OVERVIEW END === */}

      {/* === SECTION 07: TAB 2 — PLAYERS (WITH PHOTOS & PROFILE CLICK) START === */}
      {teamDetailTab === "players" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenAddPlayer}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Player</span>
            </button>

            <button
              type="button"
              onClick={onOpenCreatePlayer}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Create Player</span>
            </button>
          </div>

          <div className="flex items-center gap-2 bg-slate-900 p-2.5 rounded-2xl border border-slate-800">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={squadFilterQuery}
                onChange={(e) => setSquadFilterQuery(e.target.value)}
                placeholder="Squad मध्ये खेळाडू शोधा..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white"
              />
            </div>

            <button
              type="button"
              onClick={() => setSortAzEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-black border shrink-0 cursor-pointer ${
                sortAzEnabled
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700"
              }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>A–Z</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Playing */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3.5 space-y-2">
              <div className="text-xs font-black text-amber-300">
                Playing ({playingPlayers.length})
              </div>
              {playingPlayers.length > 0 ? (
                <div className="space-y-1.5">
                  {playingPlayers.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => triggerPlayerProfile(p)}
                      className="flex items-center justify-between gap-2 bg-slate-950 hover:border-amber-400/60 px-3 py-2 rounded-xl border border-slate-800 text-xs cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EntityCircleBadge
                          obj={p}
                          label={p.name}
                          sizeClass="w-8 h-8"
                        />
                        <div className="min-w-0">
                          <span className="font-bold text-white truncate block hover:text-amber-300">
                            {p.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {p.role}
                            {p.playerCode ? ` • ${p.playerCode}` : ""}
                          </span>
                        </div>
                      </div>
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleLineStatus(p.id, "bench")}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[10px] font-black cursor-pointer"
                        >
                          → Bench
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingRemovePlayer(p)}
                          className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 py-4 text-center">
                  Playing मध्ये खेळाडू नाहीत.
                </div>
              )}
            </div>

            {/* Bench */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3.5 space-y-2">
              <div className="text-xs font-black text-slate-300">
                Bench ({benchPlayers.length})
              </div>
              {benchPlayers.length > 0 ? (
                <div className="space-y-1.5">
                  {benchPlayers.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => triggerPlayerProfile(p)}
                      className="flex items-center justify-between gap-2 bg-slate-950 hover:border-amber-400/60 px-3 py-2 rounded-xl border border-slate-800 text-xs cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EntityCircleBadge
                          obj={p}
                          label={p.name}
                          sizeClass="w-8 h-8"
                        />
                        <div className="min-w-0">
                          <span className="font-bold text-white truncate block hover:text-amber-300">
                            {p.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {p.role}
                            {p.playerCode ? ` • ${p.playerCode}` : ""}
                          </span>
                        </div>
                      </div>
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleLineStatus(p.id, "playing")}
                          className="px-2 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/30 text-[10px] font-black cursor-pointer"
                        >
                          → Playing
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingRemovePlayer(p)}
                          className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 py-4 text-center">
                  Bench मध्ये खेळाडू नाहीत.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* === SECTION 07: TAB 2 — PLAYERS (WITH PHOTOS & PROFILE CLICK) END === */}

      {/* === SECTION 08: TAB 3 — MATCHES (LOGOS + WIN/LOSS LIGHT HIGHLIGHT + CLICK FOR DETAILS) START === */}
      {teamDetailTab === "matches" && (
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-black text-white">
              संघाचे सामने ({currentTeamFilteredMatches.length})
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTeamScope("tournament")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  teamScope === "tournament"
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                या स्पर्धेत
              </button>
              <button
                type="button"
                onClick={() => setTeamScope("overall")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  teamScope === "overall"
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                Overall
              </button>
            </div>
          </div>

          {currentTeamFilteredMatches.length > 0 ? (
            <div className="space-y-2">
              {currentTeamFilteredMatches.map((m) => {
                const tA = teamMap[m.teamAId];
                const tB = teamMap[m.teamBId];
                const outcome = getTeamMatchOutcome(m, currentTeam.id);
                const inn =
                  m.innings?.[m.activeInningsIndex || 0] || m.innings?.[0];

                const cardShade =
                  outcome.tone === "win"
                    ? "bg-emerald-950/25 border-emerald-500/40"
                    : outcome.tone === "loss"
                    ? "bg-rose-950/25 border-rose-500/40"
                    : outcome.tone === "tied"
                    ? "bg-amber-950/20 border-amber-500/35"
                    : "bg-slate-950 border-slate-800";

                const badgeShade =
                  outcome.tone === "win"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                    : outcome.tone === "loss"
                    ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                    : "bg-amber-400/15 text-amber-300 border-amber-400/30";

                return (
                  <div
                    key={m.id}
                    onClick={() =>
                      typeof onOpenMatchDetails === "function" &&
                      onOpenMatchDetails(m.id)
                    }
                    className={`px-3 py-2.5 rounded-xl border text-xs space-y-1.5 cursor-pointer hover:border-amber-400/70 transition ${cardShade}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <EntityCircleBadge
                          obj={tA}
                          label={tA?.name || "Team 1"}
                          sizeClass="w-6 h-6"
                        />
                        <span className="font-black text-white truncate">
                          {tA?.name || "Team 1"}
                        </span>
                        <span className="text-[10px] font-black text-amber-400">
                          vs
                        </span>
                        <span className="font-black text-white truncate">
                          {tB?.name || "Team 2"}
                        </span>
                        <EntityCircleBadge
                          obj={tB}
                          label={tB?.name || "Team 2"}
                          sizeClass="w-6 h-6"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-amber-300 font-black">
                          {inn && m.status !== "scheduled"
                            ? `${inn.runs}/${inn.wickets} (${formatOversFromBalls(
                                inn.legalBalls,
                                m.ballsPerOver
                              )})`
                            : m.status}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${badgeShade}`}
                        >
                          {outcome.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {m.tournamentName} • {m.date || "Date TBA"}
                      </span>
                      {m.resultText && (
                        <span
                          className={`font-bold ${
                            outcome.tone === "win"
                              ? "text-emerald-300"
                              : outcome.tone === "loss"
                              ? "text-rose-300"
                              : "text-slate-300"
                          }`}
                        >
                          {m.resultText}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-4 text-center">
              या निवडीसाठी सामने आढळले नाहीत.
            </div>
          )}
        </div>
      )}
      {/* === SECTION 08: TAB 3 — MATCHES (LOGOS + WIN/LOSS LIGHT HIGHLIGHT + CLICK FOR DETAILS) END === */}

      {/* === SECTION 09: TAB 4 — TOURNAMENTS START === */}
      {teamDetailTab === "tournaments" && (
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-black text-amber-300">
            <Trophy className="w-4 h-4" />
            <span>सहभागी स्पर्धा ({currentTeamTournaments.length})</span>
          </div>

          {currentTeamTournaments.length > 0 ? (
            <div className="space-y-2">
              {currentTeamTournaments.map((trn) => (
                <div
                  key={trn.id}
                  className="flex items-center justify-between bg-slate-950 px-3.5 py-2.5 rounded-xl border border-slate-800 text-xs"
                >
                  <div>
                    <div className="font-black text-white">{trn.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {trn.club} • Season {trn.season}
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                    {trn.format === "test" ? "Test" : "One Day"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-4 text-center">
              स्पर्धांची नोंद नाही.
            </div>
          )}
        </div>
      )}
      {/* === SECTION 09: TAB 4 — TOURNAMENTS END === */}

      {/* === SECTION 10: TAB 5 — STATISTICS TABLE START === */}
      {teamDetailTab === "statistics" && (
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-black text-amber-300">
              <BarChart3 className="w-4 h-4" />
              <span>संघाची आकडेवारी</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTeamScope("tournament")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  teamScope === "tournament"
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                या स्पर्धेत
              </button>
              <button
                type="button"
                onClick={() => setTeamScope("overall")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  teamScope === "overall"
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                Overall
              </button>
            </div>
          </div>

          {sortedStatsRows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 px-2">Player</th>
                    <th className="py-2 px-1.5 text-right text-amber-300">
                      R(B)
                    </th>
                    <th className="py-2 px-1.5 text-right text-emerald-300">
                      W
                    </th>
                    <th className="py-2 px-1.5 text-right">4s</th>
                    <th className="py-2 px-1.5 text-right">6s</th>
                    <th className="py-2 px-1.5 text-right">SR</th>
                    <th className="py-2 pl-1.5 text-right">Eco</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {sortedStatsRows.map((row, idx) => (
                    <tr
                      key={row.playerId}
                      onClick={() =>
                        triggerPlayerProfile(row.playerObj || { id: row.playerId })
                      }
                      className="cursor-pointer hover:bg-slate-950/70"
                    >
                      <td className="py-2 pr-2 font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <EntityCircleBadge
                            obj={row.playerObj}
                            label={row.name}
                            sizeClass="w-7 h-7"
                          />
                          <div className="min-w-0">
                            <div className="font-black text-white truncate">
                              {row.name}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {row.role || "Player"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right font-black text-amber-300">
                        {row.runs}({row.balls})
                      </td>
                      <td className="py-2 px-1.5 text-right font-black text-emerald-300">
                        {row.wickets}
                      </td>
                      <td className="py-2 px-1.5 text-right text-slate-300">
                        {row.fours}
                      </td>
                      <td className="py-2 px-1.5 text-right text-slate-300">
                        {row.sixes}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono text-slate-200">
                        {row.strikeRate}
                      </td>
                      <td className="py-2 pl-1.5 text-right font-mono text-slate-200">
                        {row.economy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-4 text-center">
              अद्याप आकडेवारी उपलब्ध नाही.
            </div>
          )}
        </div>
      )}
      {/* === SECTION 10: TAB 5 — STATISTICS TABLE END === */}

      {/* === SECTION 11: YES / NO REMOVE PLAYER CONFIRMATION MODAL START === */}
      {pendingRemovePlayer && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-4 space-y-3 text-xs text-white">
            <div className="font-black text-sm text-rose-300">
              खेळाडू काढायचा का? (Yes / No)
            </div>
            <div className="text-slate-300 leading-relaxed">
              <strong className="text-white">{pendingRemovePlayer.name}</strong>{" "}
              या खेळाडूला{" "}
              <strong className="text-amber-300">{currentTeam.name}</strong>{" "}
              संघातून काढायचे आहे का?
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingRemovePlayer(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  const pid = pendingRemovePlayer.id;
                  setPendingRemovePlayer(null);
                  if (typeof onRemovePlayer === "function") {
                    onRemovePlayer(pid);
                  }
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black cursor-pointer"
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>
      )}
      {/* === SECTION 11: YES / NO REMOVE PLAYER CONFIRMATION MODAL END === */}
    </div>
  );
}
// src/modules/public/components/TournamentDetailView.jsx
import React, { useState, useEffect, useMemo } from "react";
import { ArrowLeft, BarChart3, Layers } from "lucide-react";
import {
  MATCH_FORMATS,
  computeGroupPointsTable
} from "../../../services/scoringLocalEngine";
import { buildTournamentStatsAndAwardLists } from "../../../services/tournamentAwardsAndSync";
import PublicCircleMedia from "./PublicCircleMedia";
import PublicMatchCard from "./PublicMatchCard";

export default function TournamentDetailView({
  tournament,
  allMatches,
  teams,
  teamMap,
  playerMap,
  onBackAllTournaments,
  onSelectMatch
}) {
  const [tournamentTab, setTournamentTab] = useState("home");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [statsCategory, setStatsCategory] = useState("runs");

  const groupNames = tournament?.groups || [];

  useEffect(() => {
    if (groupNames.length > 0) {
      setSelectedGroup((prev) =>
        groupNames.includes(prev) ? prev : groupNames[0]
      );
    } else {
      setSelectedGroup("");
    }
  }, [tournament]);

  const activeTournamentMatches = useMemo(() => {
    if (!tournament) return [];
    return (allMatches || []).filter((m) => m.tournamentId === tournament.id);
  }, [allMatches, tournament]);

  const pointsByGroup = useMemo(() => {
    if (!tournament) return {};
    return computeGroupPointsTable(tournament, allMatches, teams);
  }, [tournament, allMatches, teams]);

  const tournamentStatsBundle = useMemo(() => {
    return buildTournamentStatsAndAwardLists(activeTournamentMatches, playerMap);
  }, [activeTournamentMatches, playerMap]);

  if (!tournament) return null;

  const currentGroupRows = pointsByGroup[selectedGroup] || [];
  const winnerTeam = tournament.winnerTeamId
    ? teamMap[tournament.winnerTeamId]
    : null;
  const runnerTeam = tournament.runnerTeamId
    ? teamMap[tournament.runnerTeamId]
    : null;
  const potData = tournament.playerOfTournament || null;
  const potPlayer = potData?.playerId ? playerMap[potData.playerId] : null;

  const topBatter = tournamentStatsBundle.batsmanCandidates?.[0] || null;
  const topBowler = tournamentStatsBundle.bowlerCandidates?.[0] || null;

  const rankedStatsRows = (() => {
    const rows = tournamentStatsBundle.fullStats || [];
    if (statsCategory === "wickets") {
      return [...rows]
        .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          sub: `${r.dotBallsBowled} Dots • Eco ${r.economy}`,
          val: `${r.wickets}`
        }));
    }
    if (statsCategory === "sixes") {
      return [...rows]
        .sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          sub: `${r.runs} Runs • ${r.fours} 4s`,
          val: `${r.sixes}`
        }));
    }
    if (statsCategory === "fours") {
      return [...rows]
        .sort((a, b) => b.fours - a.fours || b.runs - a.runs)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          sub: `${r.runs} Runs • ${r.sixes} 6s`,
          val: `${r.fours}`
        }));
    }
    if (statsCategory === "mvp") {
      return [...rows]
        .sort((a, b) => b.totalMvpPoints - a.totalMvpPoints)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          sub: `${r.runs}R • ${r.wickets}W • ${r.dotBallsBowled} Dots`,
          val: `${r.totalMvpPoints}`
        }));
    }
    return [...rows]
      .sort((a, b) => b.runs - a.runs || b.sixes - a.sixes)
      .map((r) => ({
        id: r.playerId,
        playerId: r.playerId,
        name: r.name,
        sub: `${r.fours} 4s • ${r.sixes} 6s`,
        val: `${r.runs}`
      }));
  })();

  return (
    <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-3.5">
        <div className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={onBackAllTournaments}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>सर्व स्पर्धा</span>
          </button>

          <span className="text-xs font-black text-amber-300 truncate">
            {tournament.name}
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
          {[
            { id: "home", label: "Home" },
            {
              id: "matches",
              label: `Matches (${activeTournamentMatches.length})`
            },
            { id: "points", label: "Points Table" },
            { id: "stats", label: "Statistics" }
          ].map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTournamentTab(tb.id)}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
                tournamentTab === tb.id
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-800/80 text-slate-300 hover:text-white"
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>

        {tournamentTab === "home" && (
          <div className="space-y-3.5">
            <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
              {tournament.bannerUrl && (
                <div className="w-full h-28 bg-black overflow-hidden">
                  <img
                    src={tournament.bannerUrl}
                    alt={tournament.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
                    {tournament.club || "JBSC"} • Season{" "}
                    {tournament.season || "2026"}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                    {tournament.format === MATCH_FORMATS.TEST
                      ? "Test"
                      : "One Day"}
                  </span>
                </div>

                <h1 className="text-lg sm:text-xl font-black text-white">
                  {tournament.name}
                </h1>

                <div className="grid grid-cols-3 items-end gap-2 bg-slate-950 p-3 rounded-2xl border border-slate-800 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/40 text-[9px] font-black uppercase">
                      POT
                    </span>
                    <PublicCircleMedia
                      name={potData?.name || potPlayer?.name || "POT"}
                      obj={potPlayer || { name: potData?.name }}
                      sizeClass="w-12 h-12"
                      ringClass="border-purple-400/60"
                    />
                    <span className="text-[11px] font-black text-white truncate max-w-full">
                      {potData?.name || potPlayer?.name || "-"}
                    </span>
                  </div>

                  <div className="flex flex-col items-center gap-1">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                      WINNER
                    </span>
                    <PublicCircleMedia
                      name={winnerTeam?.name || "Winner"}
                      obj={winnerTeam}
                      sizeClass="w-15 h-15"
                      ringClass="border-amber-400"
                    />
                    <span className="text-xs font-black text-amber-300 truncate max-w-full">
                      {winnerTeam?.name || "TBD"}
                    </span>
                  </div>

                  <div className="flex flex-col items-center gap-1">
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 text-[9px] font-black uppercase">
                      RUNNER
                    </span>
                    <PublicCircleMedia
                      name={runnerTeam?.name || "Runner"}
                      obj={runnerTeam}
                      sizeClass="w-12 h-12"
                      ringClass="border-slate-600"
                    />
                    <span className="text-[11px] font-black text-slate-200 truncate max-w-full">
                      {runnerTeam?.name || "TBD"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 flex flex-col items-center text-center gap-1.5">
                <span className="text-[10px] font-black uppercase text-amber-300">
                  Most Runs
                </span>
                <span className="text-xl font-black text-white">
                  {topBatter?.runs ?? 0}
                </span>
                <PublicCircleMedia
                  name={topBatter?.name || "Batter"}
                  obj={topBatter ? playerMap[topBatter.playerId] : null}
                  sizeClass="w-11 h-11"
                  ringClass="border-amber-400/50"
                />
                <span className="text-xs font-black text-white truncate max-w-full">
                  {topBatter?.name || "-"}
                </span>
              </div>

              <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 flex flex-col items-center text-center gap-1.5">
                <span className="text-[10px] font-black uppercase text-emerald-300">
                  Most Wickets
                </span>
                <span className="text-xl font-black text-white">
                  {topBowler?.wickets ?? 0}
                </span>
                <PublicCircleMedia
                  name={topBowler?.name || "Bowler"}
                  obj={topBowler ? playerMap[topBowler.playerId] : null}
                  sizeClass="w-11 h-11"
                  ringClass="border-emerald-400/50"
                />
                <span className="text-xs font-black text-white truncate max-w-full">
                  {topBowler?.name || "-"}
                </span>
              </div>
            </div>

            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-amber-300">
                  Matches ({activeTournamentMatches.length})
                </span>
                <button
                  type="button"
                  onClick={() => setTournamentTab("matches")}
                  className="text-[11px] font-black text-amber-300 hover:underline cursor-pointer"
                >
                  सर्व सामने →
                </button>
              </div>

              <div className="space-y-2.5">
                {activeTournamentMatches.slice(0, 4).map((m) => (
                  <PublicMatchCard
                    key={m.id}
                    matchObj={m}
                    teamMap={teamMap}
                    onSelectMatch={onSelectMatch}
                  />
                ))}
                {activeTournamentMatches.length === 0 && (
                  <div className="text-xs text-slate-400 py-3 text-center">
                    या स्पर्धेत अद्याप सामने नाहीत.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tournamentTab === "matches" && (
          <div className="space-y-2.5">
            {activeTournamentMatches.length > 0 ? (
              activeTournamentMatches.map((m) => (
                <PublicMatchCard
                  key={m.id}
                  matchObj={m}
                  teamMap={teamMap}
                  onSelectMatch={onSelectMatch}
                />
              ))
            ) : (
              <div className="bg-slate-900 rounded-2xl p-8 border border-slate-800 text-center text-xs text-slate-400">
                या स्पर्धेसाठी अद्याप कोणतेही सामने नाहीत.
              </div>
            )}
          </div>
        )}

        {tournamentTab === "points" && (
          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-4">
            {groupNames.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {groupNames.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setSelectedGroup(g)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                        selectedGroup === g
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 px-2">Team</th>
                        <th className="py-2 px-2 text-center">M</th>
                        <th className="py-2 px-2 text-center">W</th>
                        <th className="py-2 px-2 text-center">L</th>
                        <th className="py-2 px-2 text-center">P</th>
                        <th className="py-2 pl-2 text-right">NRR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {currentGroupRows.map((row, index) => {
                        const tmObj = teamMap[row.teamId] || {
                          name: row.teamName
                        };
                        return (
                          <tr key={row.teamId}>
                            <td className="py-2.5 pr-2 font-bold text-slate-400">
                              {index + 1}
                            </td>
                            <td className="py-2.5 px-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <PublicCircleMedia
                                  name={row.teamName}
                                  obj={tmObj}
                                  sizeClass="w-7 h-7"
                                />
                                <span className="font-black text-white truncate">
                                  {row.teamName}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {row.played}
                            </td>
                            <td className="py-2.5 px-2 text-center text-emerald-400 font-bold">
                              {row.won}
                            </td>
                            <td className="py-2.5 px-2 text-center text-rose-400">
                              {row.lost}
                            </td>
                            <td className="py-2.5 px-2 text-center font-black text-amber-400">
                              {row.points}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-bold text-sky-300">
                              {row.nrr > 0 ? `+${row.nrr}` : row.nrr}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="text-center py-6 text-xs text-slate-400">
                <Layers className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                या स्पर्धेसाठी Points Table Groups उपलब्ध नाहीत.
              </div>
            )}
          </div>
        )}

        {tournamentTab === "stats" && (
          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: "runs", label: "Most Runs" },
                { id: "wickets", label: "Most Wickets" },
                { id: "sixes", label: "Most Sixes" },
                { id: "fours", label: "Most Fours" },
                { id: "mvp", label: "MVP" }
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setStatsCategory(cat.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                    statsCategory === cat.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              {rankedStatsRows.length > 0 ? (
                rankedStatsRows.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2.5 bg-slate-950/90 px-3 py-2.5 rounded-xl border border-slate-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-[11px] font-black text-slate-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <PublicCircleMedia
                        name={item.name}
                        obj={playerMap[item.playerId] || { name: item.name }}
                        sizeClass="w-8 h-8"
                      />
                      <div className="min-w-0">
                        <div className="font-black text-white truncate">
                          {item.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.sub}
                        </div>
                      </div>
                    </div>

                    <span className="text-sm font-black text-amber-400 shrink-0">
                      {item.val}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-center py-6 text-slate-400">
                  <BarChart3 className="w-7 h-7 text-slate-600 mx-auto mb-1.5" />
                  आकडेवारी उपलब्ध नाही.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
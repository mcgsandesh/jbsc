// src/modules/public/LiveScoreboard.jsx
import React, { useState, useEffect, useMemo } from "react";
import { Trophy, ArrowLeft, Radio, Award } from "lucide-react";
import {
  MATCH_FORMATS,
  getTournaments,
  getTeams,
  getPlayers,
  getMatches,
  formatOversFromBalls
} from "../../services/scoringLocalEngine";
import { db } from "../../config/firebase";
import { liveSocket } from "../../services/liveBroadcastAndBackup";
import PublicCircleMedia from "./components/PublicCircleMedia";
import PublicMatchCard from "./components/PublicMatchCard";
import PublicMatchDetailPanel from "./components/PublicMatchDetailPanel";
import TournamentDetailView from "./components/TournamentDetailView";

const SB_BADGE = {
  OK: "background:#064e3b;color:#34d399;font-weight:bold;padding:2px 6px;border-radius:4px;",
  INFO: "background:#1e3a8a;color:#93c5fd;font-weight:bold;padding:2px 6px;border-radius:4px;",
  ERR: "background:#7f1d1d;color:#f87171;font-weight:bold;padding:2px 6px;border-radius:4px;"
};

function readLivePayloadsFromStorage() {
  const list = [];
  if (typeof window === "undefined") return list;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("jbsc_live_latest_")) {
        const raw = window.localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.matchId) list.push(parsed);
        }
      }
    }
  } catch (err) {
    console.error("%c[SCOREBOARD][LIVE_CACHE_ERR]%c", SB_BADGE.ERR, "", err);
  }
  return list;
}

function livePayloadToMatchRecord(payload, existingMatch = null) {
  if (!payload?.matchId) return existingMatch;
  if (payload.fullMatch && typeof payload.fullMatch === "object") {
    return {
      ...(existingMatch || {}),
      ...payload.fullMatch,
      id: payload.fullMatch.id || payload.matchId,
      tournamentId:
        payload.fullMatch.tournamentId ||
        payload.tournamentId ||
        existingMatch?.tournamentId ||
        "",
      tournamentName:
        payload.fullMatch.tournamentName ||
        payload.tournamentName ||
        existingMatch?.tournamentName ||
        "",
      status: payload.status || payload.fullMatch.status || "live"
    };
  }

  return {
    ...(existingMatch || {}),
    id: payload.matchId,
    tournamentId: payload.tournamentId || existingMatch?.tournamentId || "",
    tournamentName:
      payload.tournamentName || existingMatch?.tournamentName || "",
    matchLabel: payload.matchLabel || existingMatch?.matchLabel || "",
    matchTitle: payload.roundLabel || existingMatch?.matchTitle || "Match",
    status: payload.status || existingMatch?.status || "live",
    overs: payload.maxOvers || existingMatch?.overs || 6,
    ballsPerOver: existingMatch?.ballsPerOver || 6,
    resultText: payload.resultText || existingMatch?.resultText || "",
    _liveSummary: {
      battingTeam: payload.battingTeam,
      bowlingTeam: payload.bowlingTeam,
      score: payload.score,
      oversFormatted: payload.oversFormatted
    }
  };
}

export default function LiveScoreboard({
  initialTournamentId = "",
  onBackHome
}) {
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [extraTeamsMap, setExtraTeamsMap] = useState({});
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [wsLiveOverride, setWsLiveOverride] = useState(null);

  const [selectedTournamentId, setSelectedTournamentId] = useState(
    initialTournamentId || ""
  );
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [detailSubTab, setDetailSubTab] = useState("scorecard");

  const hydrateTournamentsFromFirebaseIfEmpty = async (currentTrns = []) => {
    if (!db) return;
    if (Array.isArray(currentTrns) && currentTrns.length > 0) return;

    try {
      const { collection, getDocs } = await import("firebase/firestore");
      const snap = await getDocs(collection(db, "tournaments"));
      const cloudTrns = [];

      snap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const tid = String(data.id || docSnap.id || "").trim();
        if (tid) {
          cloudTrns.push({
            ...data,
            id: tid,
            name: data.name || data.tournamentName || tid,
            season: data.season || "2026"
          });
        }
      });

      console.log("%c[SCOREBOARD][FB_TRN_HYDRATE]%c", SB_BADGE.OK, "", {
        fetchedTournaments: cloudTrns.length
      });

      if (cloudTrns.length > 0) {
        try {
          localStorage.setItem(
            "jbsc_score_tournaments_v1",
            JSON.stringify(cloudTrns)
          );
        } catch {
          // ignore
        }
        setTournaments((prev) => (prev.length > 0 ? prev : cloudTrns));
      }
    } catch (err) {
      console.error("%c[SCOREBOARD][FB_TRN_ERR]%c", SB_BADGE.ERR, "", err);
    }
  };

  const loadBoardData = (extraPayloads = []) => {
    const baseTrns = getTournaments();
    const tmList = getTeams();
    const plList = getPlayers();
    const baseMatches = getMatches();

    const mergedMap = new Map();
    baseMatches.forEach((m) => {
      if (m?.id) mergedMap.set(m.id, m);
    });

    const collectedTeams = {};
    tmList.forEach((t) => {
      if (t?.id) collectedTeams[t.id] = t;
    });

    const storageLiveList = readLivePayloadsFromStorage();
    const allPayloads = [
      ...storageLiveList,
      ...(Array.isArray(extraPayloads) ? extraPayloads : [])
    ];

    allPayloads.forEach((pld) => {
      if (!pld?.matchId) return;

      if (pld.teamMap && typeof pld.teamMap === "object") {
        Object.entries(pld.teamMap).forEach(([tid, tObj]) => {
          if (tid && tObj) {
            collectedTeams[tid] = { ...(collectedTeams[tid] || {}), ...tObj };
          }
        });
      }
      if (pld.battingTeam?.id) {
        collectedTeams[pld.battingTeam.id] = {
          ...(collectedTeams[pld.battingTeam.id] || {}),
          ...pld.battingTeam
        };
      }
      if (pld.bowlingTeam?.id) {
        collectedTeams[pld.bowlingTeam.id] = {
          ...(collectedTeams[pld.bowlingTeam.id] || {}),
          ...pld.bowlingTeam
        };
      }

      const prev = mergedMap.get(pld.matchId) || null;
      mergedMap.set(pld.matchId, livePayloadToMatchRecord(pld, prev));
    });

    const mtList = Array.from(mergedMap.values());

    // लोकल/WS मॅचेसमधून जर एखादी स्पर्धा ID/नावासह आली तर तीही स्पर्धांमध्ये जोडा
    const trnMap = new Map();
    baseTrns.forEach((t) => {
      if (t?.id) trnMap.set(t.id, t);
    });
    [...mtList, ...allPayloads].forEach((item) => {
      const tid = String(item?.tournamentId || "").trim();
      const tName = String(item?.tournamentName || "").trim();
      if (tid && !trnMap.has(tid)) {
        trnMap.set(tid, {
          id: tid,
          name: tName || tid,
          season: item?.season || "2026",
          club: item?.club || "JBSC",
          format: item?.format || MATCH_FORMATS.ONE_DAY,
          groups: item?.groupName ? [item.groupName] : []
        });
      }
    });

    const finalTrns = Array.from(trnMap.values());

    setTournaments(finalTrns);
    setTeams(tmList);
    setExtraTeamsMap(collectedTeams);
    setPlayers(plList);
    setMatches(mtList);

    console.log("%c[SCOREBOARD][LOADED]%c", SB_BADGE.INFO, "", {
      tournaments: finalTrns.length,
      matches: mtList.length,
      teamsResolved: Object.keys(collectedTeams).length,
      liveCacheKeys: storageLiveList.length
    });

    if (finalTrns.length === 0) {
      hydrateTournamentsFromFirebaseIfEmpty(finalTrns);
    }

    if (initialTournamentId) {
      setSelectedTournamentId(initialTournamentId);
    }
  };

  useEffect(() => {
    loadBoardData();
    liveSocket.connect();
    const timer = setInterval(() => loadBoardData(), 2500);

    const unsubSocket = liveSocket.subscribe((msg) => {
      const batch = Array.isArray(msg?.matches)
        ? msg.matches.map((x) => x?.payload || x).filter((x) => x?.matchId)
        : [];
      const payload = msg?.payload || (msg?.matchId ? msg : null);

      console.log("%c[SCOREBOARD][WS_EVENT]%c", SB_BADGE.OK, "", {
        type: msg?.type || "PAYLOAD",
        matchId: payload?.matchId || null,
        batchCount: batch.length
      });

      if (payload?.matchId) {
        setWsLiveOverride(payload);
        loadBoardData([...batch, payload]);
      } else if (batch.length > 0) {
        loadBoardData(batch);
      }
    });

    const onStorage = (e) => {
      if (
        e.key &&
        (e.key.startsWith("jbsc_live_latest_") ||
          e.key.startsWith("jbsc_score_"))
      ) {
        loadBoardData();
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }

    return () => {
      clearInterval(timer);
      unsubSocket();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }, [initialTournamentId]);

  useEffect(() => {
    if (selectedMatchId) {
      liveSocket.joinLiveRoom(selectedMatchId);
    }
  }, [selectedMatchId]);

  const teamMap = useMemo(() => {
    const base = Object.fromEntries(teams.map((t) => [t.id, t]));
    return {
      ...base,
      ...extraTeamsMap,
      ...(wsLiveOverride?.teamMap || {})
    };
  }, [teams, extraTeamsMap, wsLiveOverride]);

  const playerMap = useMemo(() => {
    const base = Object.fromEntries(players.map((p) => [p.id, p]));
    if (wsLiveOverride?.playerMap) {
      return { ...base, ...wsLiveOverride.playerMap };
    }
    return base;
  }, [players, wsLiveOverride]);

  const horizontalFeaturedMatches = useMemo(() => {
    const liveList = matches.filter((m) => m.status === "live");
    const nonLiveList = matches.filter((m) => m.status !== "live");
    return [...liveList, ...nonLiveList].slice(0, 10);
  }, [matches]);

  const activeDetailMatch = useMemo(() => {
    const found = matches.find((m) => m.id === selectedMatchId) || null;
    if (
      wsLiveOverride?.fullMatch &&
      wsLiveOverride.fullMatch.id === selectedMatchId
    ) {
      return wsLiveOverride.fullMatch;
    }
    return found;
  }, [matches, selectedMatchId, wsLiveOverride]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedTournamentId) || null,
    [tournaments, selectedTournamentId]
  );

  if (activeDetailMatch) {
    const tA = teamMap[activeDetailMatch.teamAId];
    const tB = teamMap[activeDetailMatch.teamBId];
    const currentInn =
      activeDetailMatch.innings?.[activeDetailMatch.activeInningsIndex || 0] ||
      activeDetailMatch.innings?.[0];
    const batTeamObj = currentInn ? teamMap[currentInn.battingTeamId] : null;
    const strikerObj = currentInn?.strikerId
      ? playerMap[currentInn.strikerId]
      : null;
    const nonStrikerObj = currentInn?.nonStrikerId
      ? playerMap[currentInn.nonStrikerId]
      : null;
    const bowlerObj = currentInn?.bowlerId
      ? playerMap[currentInn.bowlerId]
      : null;

    const sStat = currentInn?.playerStats?.[currentInn?.strikerId] || {
      runs: 0,
      balls: 0
    };
    const nsStat = currentInn?.playerStats?.[currentInn?.nonStrikerId] || {
      runs: 0,
      balls: 0
    };
    const bwStat = currentInn?.playerStats?.[currentInn?.bowlerId] || {
      ballsBowled: 0,
      runsConceded: 0,
      wickets: 0
    };

    return (
      <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="flex items-center justify-between bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setSelectedMatchId("")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>मागे</span>
            </button>

            {activeDetailMatch.status === "live" ? (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-600 text-white">
                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                <span>LIVE</span>
              </span>
            ) : (
              <span className="text-[11px] font-black text-amber-300 uppercase">
                {activeDetailMatch.matchTitle} • {activeDetailMatch.status}
              </span>
            )}
          </div>

          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
            <div className="text-xs text-slate-400 font-bold">
              {activeDetailMatch.tournamentName} • Season{" "}
              {activeDetailMatch.season}
              {activeDetailMatch.groupName
                ? ` • ${activeDetailMatch.groupName}`
                : ""}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PublicCircleMedia
                  name={tA?.name || "Team A"}
                  obj={tA}
                  sizeClass="w-8 h-8"
                />
                <span className="text-base sm:text-xl font-black text-white truncate">
                  {tA?.name || "Team A"}
                </span>
              </div>

              <span className="text-xs font-black text-amber-400 shrink-0">
                VS
              </span>

              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base sm:text-xl font-black text-white truncate">
                  {tB?.name || "Team B"}
                </span>
                <PublicCircleMedia
                  name={tB?.name || "Team B"}
                  obj={tB}
                  sizeClass="w-8 h-8"
                />
              </div>
            </div>

            {currentInn && (
              <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 text-center space-y-1">
                <div className="text-xs font-bold text-slate-300">
                  {batTeamObj?.name || "Batting Team"}
                </div>
                <div className="text-2xl sm:text-3xl font-black text-amber-400 leading-none">
                  {currentInn.runs}/{currentInn.wickets}
                </div>
                <div className="text-xs text-slate-300">
                  Overs:{" "}
                  <strong className="text-white">
                    {formatOversFromBalls(
                      currentInn.legalBalls,
                      activeDetailMatch.ballsPerOver
                    )}
                  </strong>{" "}
                  / {activeDetailMatch.overs}
                  {currentInn.declared ? " • DECLARED" : ""}
                </div>
              </div>
            )}

            {activeDetailMatch.status !== "completed" && currentInn && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-amber-400/30 flex items-center justify-between">
                  <span className="font-black text-amber-300 truncate">
                    {strikerObj ? `${strikerObj.name} *` : "Striker —"}
                  </span>
                  <span className="font-mono font-bold text-white shrink-0">
                    {Number(sStat.runs || 0)}({Number(sStat.balls || 0)})
                  </span>
                </div>

                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-slate-200 truncate">
                    {nonStrikerObj ? nonStrikerObj.name : "Non-Striker —"}
                  </span>
                  <span className="font-mono text-slate-300 shrink-0">
                    {Number(nsStat.runs || 0)}({Number(nsStat.balls || 0)})
                  </span>
                </div>

                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-slate-300 truncate">
                    {bowlerObj ? bowlerObj.name : "Bowler —"}
                  </span>
                  <span className="font-mono font-bold text-amber-300 shrink-0">
                    {Number(bwStat.wickets || 0)}/
                    {Number(bwStat.runsConceded || 0)} (
                    {formatOversFromBalls(
                      bwStat.ballsBowled || 0,
                      activeDetailMatch.ballsPerOver
                    )}
                    )
                  </span>
                </div>
              </div>
            )}

            {activeDetailMatch.resultText && (
              <div className="bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-center text-xs font-black text-emerald-300">
                {activeDetailMatch.resultText}
              </div>
            )}
          </div>

          <PublicMatchDetailPanel
            matchObj={activeDetailMatch}
            teamMap={teamMap}
            playerMap={playerMap}
            detailSubTab={detailSubTab}
            setDetailSubTab={setDetailSubTab}
          />
        </div>
      </div>
    );
  }

  if (activeTournament) {
    return (
      <TournamentDetailView
        tournament={activeTournament}
        allMatches={matches}
        teams={teams}
        teamMap={teamMap}
        playerMap={playerMap}
        onBackAllTournaments={() => setSelectedTournamentId("")}
        onSelectMatch={(mid) => {
          setSelectedMatchId(mid);
          setDetailSubTab("scorecard");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {onBackHome && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>मुख्य पान</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                <Radio className="w-3 h-3" />
                <span>Live Scoreboard</span>
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-white mt-1">
              लाईव्ह क्रिकेट स्कोअर व स्पर्धा
            </h1>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase text-rose-400 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5" />
              <span>Live & Matches</span>
            </span>
            <span className="text-[11px] text-slate-400">Swipe →</span>
          </div>

          {horizontalFeaturedMatches.length > 0 ? (
            <div className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pb-2 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
              {horizontalFeaturedMatches.map((m) => (
                <PublicMatchCard
                  key={m.id}
                  matchObj={m}
                  teamMap={teamMap}
                  compactHorizontal
                  onSelectMatch={(mid) => {
                    setSelectedMatchId(mid);
                    setDetailSubTab("scorecard");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-xs text-slate-400">
              सध्या कोणतेही सामने उपलब्ध नाहीत.
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" />
              <span>Tournaments ({tournaments.length})</span>
            </span>
            <span className="text-[11px] text-slate-400">
              स्पर्धेवर क्लिक करा
            </span>
          </div>

          {tournaments.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {tournaments.map((trn) => {
                const trnMatchCount = matches.filter(
                  (m) => m.tournamentId === trn.id
                ).length;
                const trnLiveCount = matches.filter(
                  (m) => m.tournamentId === trn.id && m.status === "live"
                ).length;

                return (
                  <div
                    key={trn.id}
                    onClick={() => {
                      setSelectedTournamentId(trn.id);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="bg-slate-900 hover:border-amber-400/60 rounded-2xl border border-slate-800 overflow-hidden cursor-pointer transition"
                  >
                    {trn.bannerUrl && (
                      <div className="w-full h-24 bg-black overflow-hidden">
                        <img
                          src={trn.bannerUrl}
                          alt={trn.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                          {trn.club || "JBSC"} • {trn.season || "2026"}
                        </span>

                        {trnLiveCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                            <span>{trnLiveCount} LIVE</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {trnMatchCount} Matches
                          </span>
                        )}
                      </div>

                      <div className="text-base font-black text-white truncate">
                        {trn.name}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>
                          {trn.format === MATCH_FORMATS.TEST
                            ? "Test Format"
                            : "One Day"}
                        </span>
                        <span className="font-black text-amber-300">
                          Home / Matches / Points →
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-slate-900 rounded-2xl p-8 border border-slate-800 text-center text-xs text-slate-400">
              <Trophy className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              अद्याप कोणत्याही स्पर्धा उपलब्ध नाहीत.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
// src/modules/public/LiveScoreboard.jsx
import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Trophy,
  ArrowLeft,
  Radio,
  Award,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCcw,
  Volume2,
  VolumeX,
  Trash2
} from "lucide-react";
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
import {
  speakScoringCallout,
  speakTextCallout,
  buildOverCompletedCalloutText,
  stopScoringCallout
} from "../../utils/scoringSoundHelper";
import { formatBonusAdjustmentsForSummary } from "../../utils/bonusRunsHelper";
import PublicCircleMedia from "./components/PublicCircleMedia";
import PublicMatchCard from "./components/PublicMatchCard";
import PublicMatchDetailPanel from "./components/PublicMatchDetailPanel";
import TournamentDetailView from "./components/TournamentDetailView";

// #region SECTION 01: LOG BADGES, CLEARED IDS & STORAGE / PAYLOAD PARSERS
// === SECTION 01: LOG BADGES, CLEARED IDS & STORAGE / PAYLOAD PARSERS START ===
const SB_BADGE = {
  OK: "background:#064e3b;color:#34d399;font-weight:bold;padding:2px 6px;border-radius:4px;",
  INFO: "background:#1e3a8a;color:#93c5fd;font-weight:bold;padding:2px 6px;border-radius:4px;",
  ERR: "background:#7f1d1d;color:#f87171;font-weight:bold;padding:2px 6px;border-radius:4px;"
};

const CLEARED_MATCH_IDS_KEY = "jbsc_cleared_match_ids_v1";

function getClearedMatchIds() {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(CLEARED_MATCH_IDS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map((x) => String(x).trim()) : []);
  } catch {
    return new Set();
  }
}

function addClearedMatchIds(ids = []) {
  if (typeof window === "undefined") return;
  try {
    const idSet = new Set(
      (Array.isArray(ids) ? ids : [])
        .map((x) => String(x || "").trim())
        .filter(Boolean)
    );
    if (idSet.size === 0) return;

    const current = getClearedMatchIds();
    idSet.forEach((id) => current.add(id));
    window.localStorage.setItem(
      CLEARED_MATCH_IDS_KEY,
      JSON.stringify(Array.from(current))
    );

    try {
      const rawMatches = window.localStorage.getItem("jbsc_score_matches_v1");
      if (rawMatches) {
        const parsedMatches = JSON.parse(rawMatches);
        if (Array.isArray(parsedMatches)) {
          const filtered = parsedMatches.filter(
            (m) => !idSet.has(String(m?.id || m?.matchId || "").trim())
          );
          window.localStorage.setItem(
            "jbsc_score_matches_v1",
            JSON.stringify(filtered)
          );
        }
      }
    } catch {
      // ignore match list cleanup errors
    }

    try {
      const rawTrns = window.localStorage.getItem("jbsc_score_tournaments_v1");
      if (rawTrns) {
        const parsedTrns = JSON.parse(rawTrns);
        if (Array.isArray(parsedTrns)) {
          const cleanedTrns = parsedTrns.map((trn) => {
            if (!Array.isArray(trn?.fixtures)) return trn;
            return {
              ...trn,
              fixtures: trn.fixtures.filter(
                (fx) => !idSet.has(String(fx?.id || fx?.matchId || "").trim())
              )
            };
          });
          window.localStorage.setItem(
            "jbsc_score_tournaments_v1",
            JSON.stringify(cleanedTrns)
          );
        }
      }
    } catch {
      // ignore tournament fixtures cleanup errors
    }
  } catch {
    // ignore storage errors
  }
}

function removeClearedMatchIds(ids = []) {
  if (typeof window === "undefined") return;
  try {
    const current = getClearedMatchIds();
    let changed = false;
    (Array.isArray(ids) ? ids : []).forEach((id) => {
      const clean = String(id || "").trim();
      if (clean && current.has(clean)) {
        current.delete(clean);
        changed = true;
      }
    });
    if (changed) {
      window.localStorage.setItem(
        CLEARED_MATCH_IDS_KEY,
        JSON.stringify(Array.from(current))
      );
    }
  } catch {
    // ignore storage errors
  }
}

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

  const batId =
    payload.battingTeam?.id ||
    payload.battingTeamId ||
    existingMatch?.battingTeamId ||
    "";
  const bowlId =
    payload.bowlingTeam?.id ||
    payload.bowlingTeamId ||
    existingMatch?.bowlingTeamId ||
    "";
  const teamAId =
    payload.fullMatch?.teamAId ||
    payload.teamAId ||
    existingMatch?.teamAId ||
    batId ||
    "";
  const teamBId =
    payload.fullMatch?.teamBId ||
    payload.teamBId ||
    existingMatch?.teamBId ||
    bowlId ||
    "";

  if (payload.fullMatch && typeof payload.fullMatch === "object") {
    return {
      ...(existingMatch || {}),
      ...payload.fullMatch,
      id: payload.fullMatch.id || payload.matchId,
      teamAId: payload.fullMatch.teamAId || teamAId,
      teamBId: payload.fullMatch.teamBId || teamBId,
      teamAName:
        payload.fullMatch.teamAName ||
        payload.teamAName ||
        payload.battingTeam?.name ||
        existingMatch?.teamAName ||
        "",
      teamBName:
        payload.fullMatch.teamBName ||
        payload.teamBName ||
        payload.bowlingTeam?.name ||
        existingMatch?.teamBName ||
        "",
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
    teamAId,
    teamBId,
    teamAName:
      payload.teamAName ||
      payload.battingTeam?.name ||
      existingMatch?.teamAName ||
      "Team 1",
    teamBName:
      payload.teamBName ||
      payload.bowlingTeam?.name ||
      existingMatch?.teamBName ||
      "Team 2",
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

function getRecentBallBadgeInfo(ball = {}) {
  if (ball?.type === "bonus_adjustment") {
    const delta = Number(ball.deltaRuns || 0);
    return {
      text: delta > 0 ? `+${delta}` : `${delta}`,
      cls:
        delta < 0
          ? "bg-rose-600 text-white border-rose-400"
          : "bg-emerald-600 text-white border-emerald-400"
    };
  }

  const isWicket = Boolean(ball.isWicket ?? ball.wicket ?? ball.out);
  const isWide = Boolean(ball.isWide ?? ball.wide) || ball.extrasType === "wd";
  const isNoBall =
    Boolean(ball.isNoBall ?? ball.noBall ?? ball.noball) ||
    ball.extrasType === "nb";
  const runs = Number(ball.batsmanRuns ?? ball.batRuns ?? ball.runs ?? 0);

  if (isWicket) {
    return {
      text: runs > 0 ? `${runs}W` : "W",
      cls: "bg-rose-600 text-white border-rose-500"
    };
  }
  if (isWide) {
    const extra = Math.max(0, Number(ball.extrasRuns ?? ball.extraRuns ?? 1) - 1);
    return {
      text: extra > 0 ? `${extra}WD` : "WD",
      cls: "bg-sky-600 text-white border-sky-500"
    };
  }
  if (isNoBall) {
    return {
      text: runs > 0 ? `${runs}NB` : "NB",
      cls: "bg-amber-500 text-slate-950 border-amber-400"
    };
  }
  if (runs === 6) {
    return {
      text: "6",
      cls: "bg-purple-600 text-white border-purple-500"
    };
  }
  if (runs === 4) {
    return {
      text: "4",
      cls: "bg-emerald-600 text-white border-emerald-500"
    };
  }
  if (runs > 0) {
    return {
      text: String(runs),
      cls: "bg-slate-800 text-white border-slate-700"
    };
  }
  return {
    text: "0",
    cls: "bg-slate-900 text-slate-300 border-slate-700"
  };
}
// === SECTION 01: LOG BADGES, CLEARED IDS & STORAGE / PAYLOAD PARSERS END ===
// #endregion

export default function LiveScoreboard({
  initialTournamentId = "",
  onBackHome
}) {
  // #region SECTION 02: COMPONENT STATE, REFS & AUDIO CALLOUT TRACKERS
  // === SECTION 02: COMPONENT STATE, REFS & AUDIO CALLOUT TRACKERS START ===
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [extraTeamsMap, setExtraTeamsMap] = useState({});
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [wsLiveOverride, setWsLiveOverride] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [selectedTournamentId, setSelectedTournamentId] = useState(
    initialTournamentId || ""
  );
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [detailSubTab, setDetailSubTab] = useState("scorecard");

  const [liveCalloutEnabled, setLiveCalloutEnabled] = useState(false);
  const lastSpokenEventKeyRef = useRef("");
  const lastLegalBallsRef = useRef(0);
  const prevBallCountRef = useRef(0);
  const overSummaryTimerRef = useRef(null);

  const liveRowRef = useRef(null);
  const upcomingRowRef = useRef(null);
  // === SECTION 02: COMPONENT STATE, REFS & AUDIO CALLOUT TRACKERS END ===
  // #endregion

  // #region SECTION 03: DATA HYDRATION, REFRESH & DERIVED LISTS
  // === SECTION 03: DATA HYDRATION, REFRESH & DERIVED LISTS START ===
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

      if (cloudTrns.length > 0) {
        const clearedIds = getClearedMatchIds();
        const sanitizedCloudTrns = cloudTrns.map((trn) => {
          if (!Array.isArray(trn?.fixtures)) return trn;
          return {
            ...trn,
            fixtures: trn.fixtures.filter(
              (fx) => !clearedIds.has(String(fx?.id || fx?.matchId || "").trim())
            )
          };
        });

        try {
          localStorage.setItem(
            "jbsc_score_tournaments_v1",
            JSON.stringify(sanitizedCloudTrns)
          );
        } catch {
          // ignore storage errors
        }
        setTournaments((prev) =>
          prev.length > 0 ? prev : sanitizedCloudTrns
        );
      }
    } catch (err) {
      console.error("%c[SCOREBOARD][FB_TRN_ERR]%c", SB_BADGE.ERR, "", err);
    }
  };

  const loadBoardData = (extraPayloads = []) => {
    const incomingList = Array.isArray(extraPayloads) ? extraPayloads : [];
    const incomingIds = incomingList
      .map((p) => p?.matchId || p?.id)
      .filter(Boolean);

    if (incomingIds.length > 0) {
      removeClearedMatchIds(incomingIds);
    }

    const clearedIds = getClearedMatchIds();
    const baseTrns = getTournaments();
    const tmList = getTeams();
    const plList = getPlayers();
    const baseMatches = getMatches();

    const mergedMap = new Map();
    baseMatches.forEach((m) => {
      if (m?.id && !clearedIds.has(String(m.id).trim())) {
        mergedMap.set(m.id, m);
      }
    });

    const collectedTeams = {};
    tmList.forEach((t) => {
      if (t?.id) collectedTeams[t.id] = t;
    });

    const storageLiveList = readLivePayloadsFromStorage();
    const allPayloads = [...storageLiveList, ...incomingList];

    allPayloads.forEach((pld) => {
      const rawId = pld?.matchId || pld?.id;
      if (!rawId) return;
      const mid = String(rawId).trim();
      const isFreshIncoming = incomingIds.includes(mid);
      if (!isFreshIncoming && clearedIds.has(mid)) return;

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

      const prev = mergedMap.get(mid) || null;
      mergedMap.set(mid, livePayloadToMatchRecord({ ...pld, matchId: mid }, prev));
    });

    const mtList = Array.from(mergedMap.values()).filter((m) => {
      if (!m?.id) return false;
      const mid = String(m.id).trim();
      if (incomingIds.includes(mid)) return true;
      return !clearedIds.has(mid);
    });

    const trnMap = new Map();
    baseTrns.forEach((t) => {
      if (!t?.id) return;
      const cleanFixtures = Array.isArray(t.fixtures)
        ? t.fixtures.filter(
            (fx) => !clearedIds.has(String(fx?.id || fx?.matchId || "").trim())
          )
        : t.fixtures;
      trnMap.set(t.id, { ...t, fixtures: cleanFixtures });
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

    if (finalTrns.length === 0) {
      hydrateTournamentsFromFirebaseIfEmpty(finalTrns);
    }

    if (initialTournamentId) {
      setSelectedTournamentId(initialTournamentId);
    }
  };

  const handleRefreshBoard = async ({ clearLiveCache = false } = {}) => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (clearLiveCache && typeof window !== "undefined") {
        const idsToBlock = matches.map((m) => m?.id).filter(Boolean);

        try {
          const keysToRemove = [];
          for (let i = 0; i < window.localStorage.length; i += 1) {
            const k = window.localStorage.key(i);
            if (k && k.startsWith("jbsc_live_latest_")) {
              try {
                const raw = window.localStorage.getItem(k);
                const parsed = raw ? JSON.parse(raw) : null;
                if (parsed?.matchId) idsToBlock.push(parsed.matchId);
              } catch {
                // ignore parse error
              }
              keysToRemove.push(k);
            }
          }
          keysToRemove.forEach((k) => window.localStorage.removeItem(k));
        } catch {
          // ignore storage errors
        }

        addClearedMatchIds(idsToBlock);
        setWsLiveOverride(null);
      }

      loadBoardData();
      await hydrateTournamentsFromFirebaseIfEmpty([]);
    } finally {
      setTimeout(() => setIsRefreshing(false), 250);
    }
  };

  const handleClearUpcomingMatches = () => {
    const scheduledIds = matches
      .filter((m) => m?.status === "scheduled" && m?.id)
      .map((m) => m.id);
    if (scheduledIds.length === 0) return;
    addClearedMatchIds(scheduledIds);
    loadBoardData();
  };

  useEffect(() => {
    loadBoardData();
    liveSocket.connect();
    const timer = setInterval(() => loadBoardData(), 2500);

    const unsubSocket = liveSocket.subscribe((msg) => {
      const clearedSet = getClearedMatchIds();
      const rawBatch =
        msg?.matches || msg?.activeMatches || msg?.data?.matches || [];

      const batch = Array.isArray(rawBatch)
        ? rawBatch
            .map((x) => x?.payload || x)
            .filter((x) => {
              const mid = String(x?.matchId || x?.id || "").trim();
              if (!mid) return false;
              const isLiveNow =
                String(x?.status || x?.fullMatch?.status || "").toLowerCase() ===
                "live";
              return isLiveNow || !clearedSet.has(mid);
            })
        : [];

      const rawPayload = msg?.payload || (msg?.matchId ? msg : null);
      const payloadId = String(rawPayload?.matchId || rawPayload?.id || "").trim();
      const isPayloadLive =
        String(
          rawPayload?.status || rawPayload?.fullMatch?.status || ""
        ).toLowerCase() === "live";

      const payload =
        payloadId && (isPayloadLive || !clearedSet.has(payloadId))
          ? { ...rawPayload, matchId: payloadId }
          : null;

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
          e.key.startsWith("jbsc_score_") ||
          e.key === CLEARED_MATCH_IDS_KEY)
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

  const liveScoringMatches = useMemo(
    () => matches.filter((m) => m.status === "live"),
    [matches]
  );

  const upcomingScheduledMatches = useMemo(
    () => matches.filter((m) => m.status === "scheduled"),
    [matches]
  );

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
  // === SECTION 03: DATA HYDRATION, REFRESH & DERIVED LISTS END ===
  // #endregion

  // #region SECTION 04: LIVE MATCH BALL & OVER COMPLETE AUDIO WATCHER (NO SOUND ON UNDO)
  // === SECTION 04: LIVE MATCH BALL & OVER COMPLETE AUDIO WATCHER START ===
  useEffect(() => {
    if (!activeDetailMatch || activeDetailMatch.status !== "live") {
      lastSpokenEventKeyRef.current = "";
      lastLegalBallsRef.current = 0;
      prevBallCountRef.current = 0;
      if (overSummaryTimerRef.current) {
        clearTimeout(overSummaryTimerRef.current);
        overSummaryTimerRef.current = null;
      }
      stopScoringCallout();
    }
  }, [activeDetailMatch]);

  useEffect(() => {
    return () => {
      if (overSummaryTimerRef.current) {
        clearTimeout(overSummaryTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeDetailMatch || activeDetailMatch.status !== "live") return;

    const inn =
      activeDetailMatch.innings?.[activeDetailMatch.activeInningsIndex || 0] ||
      activeDetailMatch.innings?.[0];
    if (!inn) return;

    const historyArr = Array.isArray(inn.ballHistory)
      ? inn.ballHistory
      : Array.isArray(inn.balls)
      ? inn.balls
      : [];
    const latestBall =
      historyArr.length > 0 ? historyArr[historyArr.length - 1] : null;
    const currentLegalBalls = Number(inn.legalBalls || 0);
    const currentBallCount = historyArr.length;
    const bpo = Math.max(1, Number(activeDetailMatch.ballsPerOver || 6));

    const eventKey = latestBall
      ? `${activeDetailMatch.id}:${currentBallCount}:${currentLegalBalls}:${
          inn.runs || 0
        }:${inn.wickets || 0}:${
          latestBall.id || latestBall.ballNumber || currentBallCount
        }`
      : `${activeDetailMatch.id}:${currentBallCount}:${currentLegalBalls}:${
          inn.runs || 0
        }:${inn.wickets || 0}`;

    if (!lastSpokenEventKeyRef.current) {
      lastSpokenEventKeyRef.current = eventKey;
      lastLegalBallsRef.current = currentLegalBalls;
      prevBallCountRef.current = currentBallCount;
      return;
    }

    if (lastSpokenEventKeyRef.current !== eventKey) {
      const prevLegalBalls = lastLegalBallsRef.current;
      const prevCount = prevBallCountRef.current;

      lastSpokenEventKeyRef.current = eventKey;
      lastLegalBallsRef.current = currentLegalBalls;
      prevBallCountRef.current = currentBallCount;

      if (
        currentBallCount < prevCount ||
        currentLegalBalls < prevLegalBalls
      ) {
        if (overSummaryTimerRef.current) {
          clearTimeout(overSummaryTimerRef.current);
          overSummaryTimerRef.current = null;
        }
        stopScoringCallout();
        return;
      }

      if (liveCalloutEnabled && latestBall) {
        speakScoringCallout(latestBall, { enabled: true });

        const overCompletedNow =
          currentLegalBalls > prevLegalBalls &&
          currentLegalBalls > 0 &&
          currentLegalBalls % bpo === 0;

        if (overCompletedNow) {
          const completedOvers = Math.floor(currentLegalBalls / bpo);
          const overPhrase = buildOverCompletedCalloutText({
            runs: inn.runs || 0,
            wickets: inn.wickets || 0,
            oversCompleted: completedOvers
          });

          if (overSummaryTimerRef.current) {
            clearTimeout(overSummaryTimerRef.current);
          }
          overSummaryTimerRef.current = setTimeout(() => {
            speakTextCallout(overPhrase, { enabled: true });
          }, 950);
        }
      }
    }
  }, [activeDetailMatch, liveCalloutEnabled]);
  // === SECTION 04: LIVE MATCH BALL & OVER COMPLETE AUDIO WATCHER END ===
  // #endregion

  // #region SECTION 05: DESKTOP ARROW CLICK & KEYBOARD SCROLL HANDLERS
  // === SECTION 05: DESKTOP ARROW CLICK & KEYBOARD SCROLL HANDLERS START ===
  const scrollRowByDirection = (rowRef, direction = 1) => {
    const el = rowRef?.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.75));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);

    if (direction < 0 && el.scrollLeft <= 2) {
      el.scrollTo({ left: maxScroll, behavior: "smooth" });
      return;
    }
    if (direction > 0 && el.scrollLeft >= maxScroll - 2) {
      el.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }

    el.scrollBy({
      left: direction * step,
      behavior: "smooth"
    });
  };

  useEffect(() => {
    if (activeDetailMatch || activeTournament) return;

    const handleKeyDown = (e) => {
      const tag = String(e.target?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        const targetRef =
          liveScoringMatches.length > 0 ? liveRowRef : upcomingRowRef;
        scrollRowByDirection(targetRef, 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const targetRef =
          liveScoringMatches.length > 0 ? liveRowRef : upcomingRowRef;
        scrollRowByDirection(targetRef, -1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeDetailMatch,
    activeTournament,
    liveScoringMatches.length,
    upcomingScheduledMatches.length
  ]);
  // === SECTION 05: DESKTOP ARROW CLICK & KEYBOARD SCROLL HANDLERS END ===
  // #endregion

  // #region SECTION 06: MATCH DETAIL VIEW (1ST INN, TARGET, NEED RUNS IN BALLS & SIDE-BY-SIDE)
  // === SECTION 06: MATCH DETAIL VIEW START ===
  if (activeDetailMatch) {
    const tA = teamMap[activeDetailMatch.teamAId];
    const tB = teamMap[activeDetailMatch.teamBId];
    const inningsList = Array.isArray(activeDetailMatch.innings)
      ? activeDetailMatch.innings
      : [];
    const activeInnIdx =
      typeof activeDetailMatch.activeInningsIndex === "number"
        ? activeDetailMatch.activeInningsIndex
        : 0;
    const currentInn = inningsList[activeInnIdx] || inningsList[0];
    const firstInn =
      activeInnIdx >= 1
        ? inningsList[activeInnIdx - 1] || inningsList[0]
        : null;

    const batTeamObj = currentInn ? teamMap[currentInn.battingTeamId] : null;
    const bowlTeamObj = currentInn ? teamMap[currentInn.bowlingTeamId] : null;
    const firstInnTeamObj = firstInn ? teamMap[firstInn.battingTeamId] : null;

    const strikerObj = currentInn?.strikerId
      ? playerMap[currentInn.strikerId]
      : null;
    const nonStrikerObj = currentInn?.nonStrikerId
      ? playerMap[currentInn.nonStrikerId]
      : null;

    const sStat = currentInn?.playerStats?.[currentInn?.strikerId] || {
      runs: 0,
      balls: 0
    };
    const nsStat = currentInn?.playerStats?.[currentInn?.nonStrikerId] || {
      runs: 0,
      balls: 0
    };

    const ballList = Array.isArray(currentInn?.ballHistory)
      ? currentInn.ballHistory
      : Array.isArray(currentInn?.balls)
      ? currentInn.balls
      : [];

    const bpo = Math.max(1, Number(activeDetailMatch.ballsPerOver || 6));
    const maxOvers = Math.max(1, Number(activeDetailMatch.overs || 6));
    const totalMatchBalls = maxOvers * bpo;

    const isSecondInningsLive =
      activeInnIdx >= 1 && Boolean(firstInn) && !currentInn?.isSuperOver;
    const firstInnRuns = Number(firstInn?.runs || 0);
    const firstInnWickets = Number(firstInn?.wickets || 0);
    const firstInnBalls = Number(firstInn?.legalBalls || 0);
    const targetRuns = firstInnRuns + 1;
    const currentRuns = Number(currentInn?.runs || 0);
    const currentLegalBalls = Number(currentInn?.legalBalls || 0);
    const runsNeeded = Math.max(1, targetRuns - currentRuns);
    const ballsRemaining = Math.max(0, totalMatchBalls - currentLegalBalls);

    const crr =
      currentLegalBalls > 0
        ? ((currentRuns / currentLegalBalls) * bpo).toFixed(2)
        : "0.00";
    const rrr =
      ballsRemaining > 0
        ? ((runsNeeded / ballsRemaining) * bpo).toFixed(2)
        : "—";

    const activeBowlerId = currentInn?.bowlerId || "";
    const recentBowlerIds = [];
    if (activeBowlerId) recentBowlerIds.push(activeBowlerId);
    for (let i = ballList.length - 1; i >= 0; i -= 1) {
      const bid = ballList[i]?.bowlerId;
      if (bid && !recentBowlerIds.includes(bid)) {
        recentBowlerIds.push(bid);
        if (recentBowlerIds.length >= 2) break;
      }
    }
    if (recentBowlerIds.length < 2 && currentInn?.playerStats) {
      Object.keys(currentInn.playerStats).forEach((pid) => {
        const st = currentInn.playerStats[pid];
        if (
          !recentBowlerIds.includes(pid) &&
          Number(st?.ballsBowled || 0) > 0 &&
          recentBowlerIds.length < 2
        ) {
          recentBowlerIds.push(pid);
        }
      });
    }

    const bowlerSlots = [0, 1].map((slotIdx) => {
      const pid = recentBowlerIds[slotIdx] || "";
      const pObj = pid ? playerMap[pid] : null;
      const st = (pid && currentInn?.playerStats?.[pid]) || {
        ballsBowled: 0,
        runsConceded: 0,
        wickets: 0
      };
      return {
        slotIdx,
        id: pid || `bw_slot_${slotIdx}`,
        name: pObj?.name || (slotIdx === 0 ? "Bowler 1" : "Bowler 2"),
        isCurrent: Boolean(pid && pid === activeBowlerId),
        wickets: Number(st.wickets || 0),
        runsConceded: Number(st.runsConceded || 0),
        ballsBowled: Number(st.ballsBowled || 0)
      };
    });

    const bonusList = Array.isArray(currentInn?.bonusAdjustments)
      ? currentInn.bonusAdjustments
      : [];
    const recentBalls = [
      ...ballList,
      ...bonusList.map((b) => ({
        ...b,
        type: "bonus_adjustment"
      }))
    ].slice(-8);

    const currentOverNumber = Math.floor(currentLegalBalls / bpo) + 1;

    const bonusSummaryText = formatBonusAdjustmentsForSummary(
      currentInn?.bonusAdjustments || activeDetailMatch.bonusAdjustments || []
    );

    return (
      <div className="min-h-screen bg-slate-950 text-white p-2.5 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-3">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2.5 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                stopScoringCallout();
                setSelectedMatchId("");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>मागे</span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeDetailMatch.status === "live" && (
                <button
                  type="button"
                  onClick={() => {
                    setLiveCalloutEnabled((prev) => {
                      const next = !prev;
                      if (!next) stopScoringCallout();
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-black cursor-pointer ${
                    liveCalloutEnabled
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700"
                  }`}
                >
                  {liveCalloutEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Sound On</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Sound Off</span>
                    </>
                  )}
                </button>
              )}

              {activeDetailMatch.status === "live" ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-rose-600 text-white">
                  <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                  <span>LIVE</span>
                </span>
              ) : (
                <span className="text-[10px] font-black text-amber-300 uppercase px-2 py-1 rounded bg-slate-800">
                  {activeDetailMatch.status}
                </span>
              )}
            </div>
          </div>

          {/* IPL Style Compact Score Card */}
          <div className="bg-slate-900 rounded-2xl p-3 sm:p-4 border border-slate-800 space-y-2.5">
            <div className="text-[11px] text-slate-400 font-bold truncate">
              {activeDetailMatch.tournamentName} • {activeDetailMatch.season}
              {activeDetailMatch.groupName
                ? ` • ${activeDetailMatch.groupName}`
                : ""}
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <PublicCircleMedia
                  name={tA?.name || activeDetailMatch.teamAName || "Team A"}
                  obj={tA}
                  sizeClass="w-7 h-7 shrink-0"
                />
                <span className="text-xs sm:text-base font-black text-white truncate">
                  {tA?.name || activeDetailMatch.teamAName || "Team A"}
                </span>
              </div>

              <span className="text-[11px] font-black text-amber-400 px-1">
                VS
              </span>

              <div className="flex items-center justify-end gap-1.5 min-w-0 text-right">
                <span className="text-xs sm:text-base font-black text-white truncate">
                  {tB?.name || activeDetailMatch.teamBName || "Team B"}
                </span>
                <PublicCircleMedia
                  name={tB?.name || activeDetailMatch.teamBName || "Team B"}
                  obj={tB}
                  sizeClass="w-7 h-7 shrink-0"
                />
              </div>
            </div>

            {/* 1st Innings Summary Strip when in 2nd Innings */}
            {isSecondInningsLive && (
              <div className="bg-slate-950/70 px-3 py-1.5 rounded-xl border border-slate-800/90 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-300 font-bold truncate">
                  1st Inn ({firstInnTeamObj?.name || "Team 1"}):{" "}
                  <strong className="text-white">
                    {firstInnRuns}/{firstInnWickets}
                  </strong>{" "}
                  ({formatOversFromBalls(firstInnBalls, bpo)})
                </span>
                <span className="font-black text-amber-300 shrink-0">
                  Target: {targetRuns}
                </span>
              </div>
            )}

            {currentInn && (
              <div className="bg-slate-950 rounded-xl px-3 py-2.5 border border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-black text-emerald-300 truncate">
                    Batting: {batTeamObj?.name || "Batting"}
                  </div>
                  <div className="text-xs text-slate-300 font-bold">
                    Overs:{" "}
                    <span className="text-white font-black">
                      {formatOversFromBalls(currentLegalBalls, bpo)}
                    </span>{" "}
                    / {maxOvers}
                  </div>
                </div>

                <div className="text-2xl sm:text-3xl font-black text-amber-400 leading-none shrink-0">
                  {currentRuns}/{Number(currentInn.wickets || 0)}
                </div>
              </div>
            )}

            {/* Chase Situation Line (Need X runs in Y balls • CRR • RRR) */}
            {isSecondInningsLive && activeDetailMatch.status !== "completed" && (
              <div className="bg-amber-400/10 border border-amber-400/30 rounded-xl px-3 py-1.5 text-center space-y-0.5">
                <div className="text-xs font-black text-amber-300">
                  {batTeamObj?.name || "Team"} need{" "}
                  <span className="text-white">{runsNeeded}</span>{" "}
                  {runsNeeded === 1 ? "run" : "runs"} in{" "}
                  <span className="text-white">{ballsRemaining}</span>{" "}
                  {ballsRemaining === 1 ? "ball" : "balls"} to win
                </div>
                <div className="text-[10px] font-bold text-slate-300">
                  CRR: <strong className="text-white">{crr}</strong> • RRR:{" "}
                  <strong className="text-amber-300">{rrr}</strong>
                </div>
              </div>
            )}

            {/* BATTING SIDE-BY-SIDE + DIVIDER + BOWLING SIDE-BY-SIDE */}
            {activeDetailMatch.status !== "completed" && currentInn && (
              <div className="bg-slate-950 rounded-xl p-2.5 border border-slate-800 space-y-2.5">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-black uppercase tracking-wide text-emerald-300 px-0.5">
                    Batting • {batTeamObj?.name || "Team"}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <div className="bg-slate-900 px-2.5 py-2 rounded-lg border border-amber-400/40 flex items-center justify-between gap-1.5 min-w-0">
                      <span className="font-black text-amber-300 truncate">
                        {strikerObj ? `${strikerObj.name} *` : "Striker *"}
                      </span>
                      <span className="font-mono font-bold text-white shrink-0 text-[11px]">
                        {Number(sStat.runs || 0)}({Number(sStat.balls || 0)})
                      </span>
                    </div>

                    <div className="bg-slate-900 px-2.5 py-2 rounded-lg border border-slate-800 flex items-center justify-between gap-1.5 min-w-0">
                      <span className="font-bold text-slate-200 truncate">
                        {nonStrikerObj ? nonStrikerObj.name : "Non-Striker"}
                      </span>
                      <span className="font-mono text-slate-300 shrink-0 text-[11px]">
                        {Number(nsStat.runs || 0)}({Number(nsStat.balls || 0)})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-800" />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[10px] font-black uppercase tracking-wide text-sky-300 truncate">
                      Bowling • {bowlTeamObj?.name || "Team"}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 shrink-0">
                      Current Over: {currentOverNumber}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {bowlerSlots.map((bw) => (
                      <div
                        key={bw.id}
                        className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-1.5 min-w-0 ${
                          bw.isCurrent
                            ? "bg-slate-900 border-sky-400/40"
                            : "bg-slate-900/70 border-slate-800"
                        }`}
                      >
                        <div className="min-w-0">
                          <div
                            className={`font-bold truncate text-[11px] ${
                              bw.isCurrent ? "text-sky-300" : "text-slate-300"
                            }`}
                          >
                            {bw.name}
                            {bw.isCurrent ? " •" : ""}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            Ov:{" "}
                            <span className="text-white font-bold">
                              {formatOversFromBalls(bw.ballsBowled, bpo)}
                            </span>
                          </div>
                        </div>

                        <div className="font-mono font-black text-amber-300 text-[11px] shrink-0">
                          {bw.wickets}/{bw.runsConceded}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Recent Balls Strip */}
            <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center gap-2 overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
              <span className="text-[11px] font-black text-slate-400 shrink-0">
                Over {currentOverNumber} •
              </span>
              <span className="text-[11px] font-black text-amber-300 shrink-0">
                Recent:
              </span>
              {recentBalls.length > 0 ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  {recentBalls.map((b, idx) => {
                    const badge = getRecentBallBadgeInfo(b);
                    return (
                      <span
                        key={b.id || idx}
                        title={b.reason || ""}
                        className={`min-w-6 h-6 px-1.5 rounded-full border text-[11px] font-black inline-flex items-center justify-center ${badge.cls}`}
                      >
                        {badge.text}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  अद्याप कोणताही बॉल नाही
                </span>
              )}
            </div>

            {/* Bonus +/- Note in Summary */}
            {bonusSummaryText && (
              <div className="bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2 text-[11px] text-amber-200">
                <strong className="text-amber-300">Bonus / Penalty Note: </strong>
                {bonusSummaryText}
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
  // === SECTION 06: MATCH DETAIL VIEW END ===
  // #endregion

  // #region SECTION 07: TOURNAMENT DETAIL VIEW
  // === SECTION 07: TOURNAMENT DETAIL VIEW START ===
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
  // === SECTION 07: TOURNAMENT DETAIL VIEW END ===
  // #endregion

  // #region SECTION 08: MAIN PUBLIC BOARD (LIVE MATCHES, UPCOMING ROW & TOURNAMENTS)
  // === SECTION 08: MAIN PUBLIC BOARD START ===
  return (
    <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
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

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleRefreshBoard({ clearLiveCache: false })}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-black text-amber-300 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => handleRefreshBoard({ clearLiveCache: true })}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-black text-rose-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Live Cache</span>
            </button>
          </div>
        </div>

        {/* 1. LIVE MATCHES ROW */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase text-rose-400 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5" />
              <span>Live Matches ({liveScoringMatches.length})</span>
            </span>

            {liveScoringMatches.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollRowByDirection(liveRowRef, -1)}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollRowByDirection(liveRowRef, 1)}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {liveScoringMatches.length > 0 ? (
            <div
              ref={liveRowRef}
              className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pb-1 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
            >
              {liveScoringMatches.map((m) => (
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
            <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 text-center text-xs text-slate-400">
              सध्या कोणत्याही सामन्याचे Live Scoring सुरू नाही.
            </div>
          )}
        </div>

        {/* 2. UPCOMING ROW */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1 gap-2">
            <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Upcoming ({upcomingScheduledMatches.length})</span>
            </span>

            <div className="flex items-center gap-1.5">
              {upcomingScheduledMatches.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearUpcomingMatches}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-[11px] font-bold text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear Upcoming</span>
                </button>
              )}

              {upcomingScheduledMatches.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => scrollRowByDirection(upcomingRowRef, -1)}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollRowByDirection(upcomingRowRef, 1)}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {upcomingScheduledMatches.length > 0 ? (
            <div
              ref={upcomingRowRef}
              className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pb-1 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
            >
              {upcomingScheduledMatches.map((m) => (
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
            <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 text-center text-xs text-slate-400">
              सध्या कोणतेही Scheduled सामने नाहीत.
            </div>
          )}
        </div>

        {/* 3. TOURNAMENTS SECTION */}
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
  // === SECTION 08: MAIN PUBLIC BOARD END ===
  // #endregion
}
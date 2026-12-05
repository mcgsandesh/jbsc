// src/components/scoring/FixtureAndTossView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Gavel,
  ArrowLeft,
  CheckCircle2,
  Trash2,
  Pencil,
  Share2,
  Layers
} from "lucide-react";
import {
  MATCH_FORMATS,
  getTournaments,
  getTeams,
  getPlayers,
  getMatches,
  saveMatchFixture,
  deleteMatch,
  applyMatchToss,
  addTournamentGroup,
  addTeamToTournament,
  formatOversFromBalls
} from "../../services/scoringLocalEngine";
import { db } from "../../config/firebase";
import { liveSocket } from "../../services/liveBroadcastAndBackup";
import { shareTournamentFixtureImage } from "../../utils/fixtureExportHelper";
import {
  getCachedMasterTeams,
  fetchMasterTeamsFromCloud,
  resolveTeamFromMaster,
  getTeamDisplayName,
  renderTeamLogoBadge,
  getMatchSerialNumber,
  buildCompactFixtureItem,
  syncFixtureIntoTournamentDoc
} from "../../utils/fixtureTeamHelper";
import FixtureFormSubView from "./FixtureFormSubView";
import FixtureTossSubView from "./FixtureTossSubView";
import BulkLeagueFixtureSubView from "./BulkLeagueFixtureSubView";
import { showSuccess, showError } from "../../utils/alert";

// #region SECTION 01: LOG BADGES & WEBSOCKET BROADCAST HELPER
// === SECTION 01: LOG BADGES & WEBSOCKET BROADCAST HELPER START ===
const FIX_BADGE = {
  OK: "background:#064e3b;color:#34d399;font-weight:bold;padding:2px 6px;border-radius:4px;",
  INFO: "background:#312e81;color:#a5b4fc;font-weight:bold;padding:2px 6px;border-radius:4px;",
  WARN: "background:#78350f;color:#fbbf24;font-weight:bold;padding:2px 6px;border-radius:4px;",
  ERR: "background:#7f1d1d;color:#f87171;font-weight:bold;padding:2px 6px;border-radius:4px;"
};

function publishMatchesToWebSocket(matchesToSend = [], tmList = [], plList = []) {
  if (!Array.isArray(matchesToSend) || matchesToSend.length === 0) return;
  const tMap = Object.fromEntries((tmList || []).map((t) => [t.id, t]));
  const pMap = Object.fromEntries((plList || []).map((p) => [p.id, p]));

  matchesToSend.forEach((mObj) => {
    if (!mObj?.id) return;
    try {
      liveSocket.publishFromLocalMatch(mObj, tMap, pMap);
    } catch {
      // ignore websocket broadcast errors
    }
  });
}
// === SECTION 01: LOG BADGES & WEBSOCKET BROADCAST HELPER END ===
// #endregion

export default function FixtureAndTossView({
  tournamentId = "",
  onBackToTournaments,
  onStartScoring
}) {
  // #region SECTION 02: COMPONENT STATE (DATA, SUB-VIEWS, FORM & TOSS)
  // === SECTION 02: COMPONENT STATE START ===
  const [tournaments, setTournaments] = useState([]);
  const [activeTournamentId, setActiveTournamentId] = useState(tournamentId);
  const [teams, setTeams] = useState([]);
  const [masterTeams, setMasterTeams] = useState(() => getCachedMasterTeams());
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);

  // subView: "list" | "form" | "bulk_league" | "toss" | "pick_team_a" | "pick_team_b"
  const [subView, setSubView] = useState("list");
  const [editingMatchId, setEditingMatchId] = useState("");
  const [tossMatchId, setTossMatchId] = useState("");
  const [pendingDeleteMatchId, setPendingDeleteMatchId] = useState("");
  const [sharingFixture, setSharingFixture] = useState(false);

  const [matchCategory, setMatchCategory] = useState("points_table");
  const [groupName, setGroupName] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [teamToAddInGroup, setTeamToAddInGroup] = useState("");
  const [matchTitle, setMatchTitle] = useState("Match");
  const [teamAId, setTeamAId] = useState("");
  const [teamBId, setTeamBId] = useState("");
  const [venue, setVenue] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [overs, setOvers] = useState(6);
  const [ballsPerOver, setBallsPerOver] = useState(6);
  const [playersPerSide, setPlayersPerSide] = useState(8);
  const [scorerName, setScorerName] = useState("");

  const [tossWonByTeamId, setTossWonByTeamId] = useState("");
  const [tossDecision, setTossDecision] = useState("bat");
  const [coinSide, setCoinSide] = useState("");
  const [isFlippingCoin, setIsFlippingCoin] = useState(false);
  // === SECTION 02: COMPONENT STATE END ===
  // #endregion

  // #region SECTION 03: DATA HYDRATION & DERIVED TOURNAMENT/MATCH MEMOS
  // === SECTION 03: DATA HYDRATION & DERIVED MEMOS START ===
  const hydrateMatchesFromFirebaseForTournament = async (
    trnId = "",
    currentLocalMatches = [],
    tmList = [],
    plList = []
  ) => {
    const cleanTrnId = String(trnId || "").trim();
    if (!db || !cleanTrnId) return;

    try {
      const { collection, getDocs } = await import("firebase/firestore");
      const snap = await getDocs(
        collection(db, "tournamentMatches", cleanTrnId, "matches")
      );
      const cloudMatches = [];
      snap.forEach((d) => {
        const data = d.data() || {};
        const mid = String(data.id || data.matchId || d.id).trim();
        if (mid) {
          cloudMatches.push({
            ...data,
            id: mid,
            matchId: mid,
            tournamentId: String(data.tournamentId || cleanTrnId).trim()
          });
        }
      });

      if (cloudMatches.length === 0) return;

      const mergedMap = new Map();
      (currentLocalMatches || []).forEach((m) => {
        if (m?.id) mergedMap.set(m.id, m);
      });
      cloudMatches.forEach((cm) => {
        const prev = mergedMap.get(cm.id);
        mergedMap.set(cm.id, prev ? { ...prev, ...cm } : cm);
      });

      const mergedAll = Array.from(mergedMap.values());
      try {
        localStorage.setItem("jbsc_score_matches_v1", JSON.stringify(mergedAll));
      } catch {
        // ignore storage errors
      }

      setMatches(mergedAll);
      publishMatchesToWebSocket(cloudMatches, tmList, plList);
    } catch (err) {
      console.warn("%c[FIXTURE][FB_HYDRATE_WARN]%c", FIX_BADGE.WARN, "", err);
    }
  };

  const reloadAll = ({ broadcastFixtures = false } = {}) => {
    const trnList = getTournaments();
    const tmList = getTeams();
    const plList = getPlayers();
    const mtList = getMatches();

    setTournaments(trnList);
    setTeams(tmList);
    setPlayers(plList);
    setMatches(mtList);

    const targetTrnId =
      tournamentId || activeTournamentId || (trnList[0]?.id ?? "");
    setActiveTournamentId(targetTrnId);

    if (broadcastFixtures && mtList.length > 0) {
      const scoped = targetTrnId
        ? mtList.filter((m) => m.tournamentId === targetTrnId)
        : mtList;
      publishMatchesToWebSocket(scoped, tmList, plList);
    }

    if (targetTrnId) {
      hydrateMatchesFromFirebaseForTournament(
        targetTrnId,
        mtList,
        tmList,
        plList
      );
    }
  };

  useEffect(() => {
    fetchMasterTeamsFromCloud().then((list) => {
      if (Array.isArray(list) && list.length > 0) setMasterTeams(list);
    });
    reloadAll({ broadcastFixtures: true });
  }, [tournamentId]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || null,
    [tournaments, activeTournamentId]
  );

  const tournamentFormat =
    activeTournament?.format === MATCH_FORMATS.TEST
      ? MATCH_FORMATS.TEST
      : MATCH_FORMATS.ONE_DAY;

  const tournamentTeams = useMemo(() => {
    if (!activeTournament) return masterTeams.length > 0 ? masterTeams : teams;
    const ids = activeTournament.tournamentTeamIds || [];
    if (ids.length === 0) return [];
    return ids
      .map((id) => resolveTeamFromMaster(id, masterTeams, teams))
      .filter(Boolean);
  }, [activeTournament, teams, masterTeams]);

  const selectableTeamsForMatch = useMemo(() => {
    if (matchCategory === "points_table" && groupName) {
      const grpIds = Array.isArray(activeTournament?.groupTeams?.[groupName])
        ? activeTournament.groupTeams[groupName]
        : [];
      if (grpIds.length > 0) {
        return grpIds
          .map((id) => resolveTeamFromMaster(id, masterTeams, teams))
          .filter(Boolean);
      }
    }
    return tournamentTeams;
  }, [
    matchCategory,
    groupName,
    activeTournament,
    teams,
    masterTeams,
    tournamentTeams
  ]);

  const tournamentMatches = useMemo(() => {
    const mergedMap = new Map();
    const docFixtures = Array.isArray(activeTournament?.fixtures)
      ? activeTournament.fixtures
      : [];
    docFixtures.forEach((fm) => {
      if (fm?.id) mergedMap.set(fm.id, fm);
    });

    const localScoped = activeTournamentId
      ? matches.filter((m) => m.tournamentId === activeTournamentId)
      : matches;

    localScoped.forEach((lm) => {
      if (!lm?.id) return;
      const prev = mergedMap.get(lm.id);
      const hasProgress =
        (Array.isArray(lm.innings) && lm.innings.length > 0) ||
        lm.status === "live" ||
        lm.status === "completed";
      mergedMap.set(
        lm.id,
        hasProgress ? { ...prev, ...lm } : { ...lm, ...prev }
      );
    });

    return Array.from(mergedMap.values());
  }, [matches, activeTournamentId, activeTournament]);

  const tossMatch = useMemo(
    () => tournamentMatches.find((m) => m.id === tossMatchId) || null,
    [tournamentMatches, tossMatchId]
  );

  const teamMap = useMemo(() => {
    const map = {};
    [...teams, ...masterTeams].forEach((t) => {
      if (!t) return;
      [t.id, t.docId, t.teamId, t.teamCode, t.code]
        .filter(Boolean)
        .forEach((k) => {
          map[k] = resolveTeamFromMaster(k, masterTeams, teams) || t;
        });
    });
    return map;
  }, [teams, masterTeams]);

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );
  // === SECTION 03: DATA HYDRATION & DERIVED MEMOS END ===
  // #endregion

  // #region SECTION 04: GROUP, FORM & TEAM PICKER HANDLERS
  // === SECTION 04: GROUP, FORM & TEAM PICKER HANDLERS START ===
  const handleCreateGroup = () => {
    if (!activeTournament || !newGroupName.trim()) {
      showError("ग्रुप नाव आवश्यक", "कृपया नवीन ग्रुप नाव लिहा (उदा. Group C).");
      return;
    }
    const clean = newGroupName.trim();
    addTournamentGroup(activeTournament.id, clean);
    setNewGroupName("");
    setGroupName(clean);
    setTeamAId("");
    setTeamBId("");
    reloadAll();
    showSuccess("ग्रुप तयार", `"${clean}" ग्रुप जोडला आहे.`);
  };

  const handleAssignTeamToGroup = () => {
    if (!activeTournament || !groupName || !teamToAddInGroup) {
      showError("निवड अपूर्ण", "कृपया ग्रुप आणि संघ निवडा.");
      return;
    }
    addTeamToTournament(activeTournament.id, teamToAddInGroup, groupName);
    setTeamToAddInGroup("");
    reloadAll();
    showSuccess("संघ जोडला", `${groupName} मध्ये संघ जोडला.`);
  };

  const resetFixtureForm = () => {
    setEditingMatchId("");
    setMatchCategory(
      activeTournament?.mode === "single" ? "other" : "points_table"
    );
    setGroupName("");
    setNewGroupName("");
    setTeamToAddInGroup("");
    setMatchTitle("Match");
    setTeamAId("");
    setTeamBId("");
    setVenue("");
    setDate("");
    setTime("");
    setOvers(tournamentFormat === MATCH_FORMATS.TEST ? 90 : 6);
    setBallsPerOver(6);
    setPlayersPerSide(11);
    setScorerName("");
  };

  const openNewFixtureSubView = () => {
    resetFixtureForm();
    setSubView("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openBulkLeagueSubView = () => {
    setSubView("bulk_league");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openEditScheduledMatch = (matchObj) => {
    if (matchObj.status !== "scheduled") {
      showError(
        "Edit बंद",
        "Toss होऊन सामना सुरू झाल्यावर Edit करता येणार नाही."
      );
      return;
    }
    setEditingMatchId(matchObj.id);
    setMatchCategory(matchObj.matchCategory || "points_table");
    setGroupName(matchObj.groupName || "");
    setNewGroupName("");
    setTeamToAddInGroup("");
    setMatchTitle(matchObj.matchTitle || "Match");
    setTeamAId(matchObj.teamAId || "");
    setTeamBId(matchObj.teamBId || "");
    setVenue(matchObj.venue || "");
    setDate(matchObj.date || "");
    setTime(matchObj.time || "");
    setOvers(Number(matchObj.overs || 6));
    setBallsPerOver(Number(matchObj.ballsPerOver || 6));
    setPlayersPerSide(Number(matchObj.playersPerSide || 11));
    setScorerName(matchObj.scorerName || "");
    setSubView("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectTeamSlot = (slot, clickedTeamId) => {
    if (slot === "A" && clickedTeamId === teamBId) {
      showError(
        "समान संघ नको",
        "Team 1 आणि Team 2 हे दोन वेगवेगळे संघ असावेत."
      );
      return;
    }
    if (slot === "B" && clickedTeamId === teamAId) {
      showError(
        "समान संघ नको",
        "Team 1 आणि Team 2 हे दोन वेगवेगळे संघ असावेत."
      );
      return;
    }
    if (slot === "A") setTeamAId(clickedTeamId);
    else setTeamBId(clickedTeamId);
    setSubView("form");
  };
  // === SECTION 04: GROUP, FORM & TEAM PICKER HANDLERS END ===
  // #endregion

  // #region SECTION 05: BULK LEAGUE CONFIRM SAVE, TOSS, SHARE & DELETE HANDLERS
  // === SECTION 05: BULK LEAGUE CONFIRM SAVE, TOSS, SHARE & DELETE HANDLERS START ===
  const handleConfirmSaveBulkFixtures = async (previewItems = []) => {
    if (!Array.isArray(previewItems) || previewItems.length === 0) return;

    const existingCount = tournamentMatches.length;
    const savedMatches = [];

    for (let i = 0; i < previewItems.length; i++) {
      const item = previewItems[i];
      const matchNo = existingCount + i + 1;

      const saved = saveMatchFixture({
        id: item.tempId || undefined,
        matchNumber: matchNo,
        tournamentId: activeTournament?.id || "",
        tournamentName: activeTournament?.name || "Standalone Match",
        club: activeTournament?.club || "",
        clubId: activeTournament?.clubId || "",
        season: activeTournament?.season || "2026",
        matchCategory: item.matchCategory || "points_table",
        groupName: item.groupName || "",
        matchTitle: item.matchTitle || "League Match",
        format: tournamentFormat,
        teamAId: item.teamAId,
        teamBId: item.teamBId,
        venue: item.venue || "",
        date: item.date || "",
        time: item.time || "",
        overs: Math.max(1, Number(item.overs || 6)),
        ballsPerOver: Math.max(1, Number(item.ballsPerOver || 6)),
        playersPerSide: Math.max(2, Number(item.playersPerSide || 11)),
        scorerName: item.scorerName || "",
        status: "scheduled"
      });

      if (saved) {
        savedMatches.push({
          ...saved,
          matchNumber: matchNo,
          time: item.time || saved.time || ""
        });
      }
    }

    if (savedMatches.length > 0) {
      publishMatchesToWebSocket(savedMatches, teams, players);
      if (activeTournament?.id) {
        for (const sm of savedMatches) {
          await syncFixtureIntoTournamentDoc(
            activeTournament.id,
            buildCompactFixtureItem(sm, masterTeams, teams),
            "upsert"
          );
        }
      }
    }

    reloadAll();
    setSubView("list");
    showSuccess(
      "League Fixtures सेव्ह झाले",
      `${savedMatches.length} लीग सामने सेव्ह झाले आहेत.`
    );
  };

  const openTossSubView = (matchObj) => {
    setTossMatchId(matchObj.id);
    setTossWonByTeamId(matchObj.toss?.wonByTeamId || matchObj.teamAId || "");
    setTossDecision(matchObj.toss?.decision || "bat");
    setCoinSide("");
    setIsFlippingCoin(false);
    setSubView("toss");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleFlipCoin = () => {
    if (isFlippingCoin) return;
    setIsFlippingCoin(true);
    setTimeout(() => {
      setCoinSide(Math.random() < 0.5 ? "HEAD" : "TAIL");
      setIsFlippingCoin(false);
    }, 320);
  };

  const buildAndPersistMatch = (nextStatus = "scheduled") => {
    if (!teamAId || !teamBId || teamAId === teamBId) {
      showError(
        "संघ निवडा",
        "कृपया दोन वेगवेगळे संघ (Team 1 व Team 2) निवडा; दोन्ही संघ सारखे नसावेत."
      );
      return null;
    }

    const existingMatch = editingMatchId
      ? matches.find((m) => m.id === editingMatchId)
      : null;

    const saved = saveMatchFixture({
      id: editingMatchId || undefined,
      matchNumber: existingMatch?.matchNumber,
      tournamentId: activeTournament?.id || "",
      tournamentName: activeTournament?.name || "Standalone Match",
      club: activeTournament?.club || "",
      clubId: activeTournament?.clubId || "",
      season: activeTournament?.season || "2026",
      matchCategory,
      groupName: matchCategory === "points_table" ? groupName : "",
      matchTitle: matchCategory === "points_table" ? "Group Match" : matchTitle,
      format: tournamentFormat,
      teamAId,
      teamBId,
      venue: venue.trim(),
      date,
      time,
      overs: Math.max(1, Number(overs || 6)),
      ballsPerOver: Math.max(1, Number(ballsPerOver || 6)),
      playersPerSide: Math.max(2, Number(playersPerSide || 11)),
      scorerName: scorerName.trim(),
      status:
        existingMatch && existingMatch.status !== "scheduled"
          ? existingMatch.status
          : nextStatus
    });

    if (saved) {
      liveSocket.publishFromLocalMatch(saved, teamMap, playerMap);
      if (saved.tournamentId) {
        syncFixtureIntoTournamentDoc(
          saved.tournamentId,
          buildCompactFixtureItem(saved, masterTeams, teams),
          "upsert"
        );
      }
    }

    reloadAll();
    return saved;
  };

  const handleSaveFixtureOnly = (e) => {
    e.preventDefault();
    const saved = buildAndPersistMatch("scheduled");
    if (!saved) return;
    setSubView("list");
    showSuccess("Fixture सेव्ह झाले", "सामन्याचे वेळापत्रक सेव्ह झाले आहे.");
  };

  const handleStartMatchToToss = (e) => {
    e.preventDefault();
    const saved = buildAndPersistMatch("scheduled");
    if (!saved) return;
    openTossSubView(saved);
  };

  const handleShareFixtureImage = async () => {
    if (!tournamentMatches.length || sharingFixture) return;
    setSharingFixture(true);
    try {
      const normalizedMatches = tournamentMatches.map((m) => {
        const rawA = resolveTeamFromMaster(m.teamAId, masterTeams, teams);
        const rawB = resolveTeamFromMaster(m.teamBId, masterTeams, teams);
        return {
          ...m,
          teamAName: getTeamDisplayName(rawA, m.teamAName, "Team 1"),
          teamBName: getTeamDisplayName(rawB, m.teamBName, "Team 2")
        };
      });

      const outcome = await shareTournamentFixtureImage({
        tournament: activeTournament || { name: "Tournament" },
        teams: tournamentTeams.length > 0 ? tournamentTeams : teams,
        matches: normalizedMatches
      });
      if (outcome === "shared") {
        showSuccess("Fixture शेअर झाले", "मॅच वेळापत्रक शेअर झाले आहे.");
      } else if (outcome === "downloaded") {
        showSuccess("Image तयार झाली", "Fixture PNG डाउनलोड झाले आहे.");
      }
    } catch (err) {
      showError(
        "Share त्रुटी",
        err.message || "Fixture इमेज शेअर करता आली नाही."
      );
    } finally {
      setSharingFixture(false);
    }
  };

  const handleStartScoringFromToss = (e) => {
    e.preventDefault();
    if (!tossMatch || !tossWonByTeamId) {
      showError("Toss निवडा", "कृपया Toss कोणी जिंकला ते निवडा.");
      return;
    }

    const liveMatch = applyMatchToss(tossMatch.id, tossWonByTeamId, tossDecision);
    if (liveMatch) {
      liveSocket.publishFromLocalMatch(liveMatch, teamMap, playerMap);
      if (liveMatch.tournamentId) {
        syncFixtureIntoTournamentDoc(
          liveMatch.tournamentId,
          buildCompactFixtureItem(liveMatch, masterTeams, teams),
          "upsert"
        );
      }
    }

    reloadAll();
    showSuccess(
      "Scoring सुरू!",
      `${getTeamDisplayName(
        teamMap[tossWonByTeamId],
        "",
        "Team"
      )} ने Toss जिंकून ${
        tossDecision === "bat" ? "Batting" : "Bowling"
      } निवडली आहे.`
    );

    if (liveMatch && onStartScoring) {
      onStartScoring(liveMatch.id, "scoring");
    }
  };

  const handleConfirmDeleteMatch = async (matchId) => {
    const targetObj = matches.find((m) => m.id === matchId) || null;
    const trnId = String(
      targetObj?.tournamentId || activeTournament?.id || ""
    ).trim();
    await deleteMatch(matchId, trnId);
    if (trnId && matchId) {
      await syncFixtureIntoTournamentDoc(trnId, { id: matchId }, "delete");
    }
    setPendingDeleteMatchId("");
    reloadAll();
    showSuccess("डिलीट झाले", "सामन्याची नोंद काढून टाकली आहे.");
  };
  // === SECTION 05: BULK LEAGUE CONFIRM SAVE, TOSS, SHARE & DELETE HANDLERS END ===
  // #endregion

  // #region SECTION 06: SUB-VIEW TEAM 1 / TEAM 2 PICKER
  // === SECTION 06: SUB-VIEW TEAM 1 / TEAM 2 PICKER START ===
  if (subView === "pick_team_a" || subView === "pick_team_b") {
    const isSlotA = subView === "pick_team_a";
    const forbiddenId = isSlotA ? teamBId : teamAId;

    return (
      <div className="space-y-3.5 text-white">
        <div className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
          <h2 className="text-sm sm:text-base font-black">
            {isSlotA ? "Team 1 निवडा" : "Team 2 निवडा"}{" "}
            {matchCategory === "points_table" && groupName ? `(${groupName})` : ""}
          </h2>
          <button
            type="button"
            onClick={() => setSubView("form")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>मागे</span>
          </button>
        </div>

        <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
          {selectableTeamsForMatch.map((tm) => {
            const tmId = tm.teamId || tm.id || tm.docId;
            const isSame = tmId === forbiddenId;
            const isSel =
              (isSlotA && tmId === teamAId) || (!isSlotA && tmId === teamBId);
            const tmName = getTeamDisplayName(tm, "", "Team");

            return (
              <button
                key={tmId}
                type="button"
                disabled={isSame}
                onClick={() => handleSelectTeamSlot(isSlotA ? "A" : "B", tmId)}
                className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition ${
                  isSame
                    ? "bg-slate-950/50 border-slate-800/60 opacity-40 cursor-not-allowed"
                    : isSel
                    ? "bg-amber-400/15 border-amber-400 text-white cursor-pointer"
                    : "bg-slate-950 hover:bg-slate-800 border-slate-800 text-white cursor-pointer"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {renderTeamLogoBadge(tm, "w-10 h-10", "text-xs")}
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate">{tmName}</div>
                    <div className="text-[11px] text-slate-400">
                      {tm.shortName || tm.teamCode || tmId}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-black text-amber-300 shrink-0">
                  {isSame ? "दुसरा संघ" : isSel ? "निवडलेला ✓" : "निवडा"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  // === SECTION 06: SUB-VIEW TEAM 1 / TEAM 2 PICKER END ===
  // #endregion

  // #region SECTION 07: SUB-VIEW DELEGATION (BULK LEAGUE, TOSS & FORM)
  // === SECTION 07: SUB-VIEW DELEGATION START ===
  if (subView === "bulk_league") {
    return (
      <BulkLeagueFixtureSubView
        activeTournament={activeTournament}
        tournamentTeams={tournamentTeams}
        masterTeams={masterTeams}
        teams={teams}
        onConfirmSaveFixtures={handleConfirmSaveBulkFixtures}
        onBack={() => setSubView("list")}
      />
    );
  }

 if (subView === "toss" && tossMatch) {
    return (
      <FixtureTossSubView
        tossMatch={tossMatch}
        matches={tournamentMatches}
        masterTeams={masterTeams}
        teams={teams}
        tossWonByTeamId={tossWonByTeamId}
        setTossWonByTeamId={setTossWonByTeamId}
        tossDecision={tossDecision}
        setTossDecision={setTossDecision}
        coinSide={coinSide}
        setCoinSide={setCoinSide}
        onSubmitToss={handleStartScoringFromToss}
        onBack={() => setSubView("list")}
      />
    );
  }

  if (subView === "form") {
    return (
      <FixtureFormSubView
        activeTournament={activeTournament}
        tournamentFormat={tournamentFormat}
        tournamentTeams={tournamentTeams}
        tournamentMatches={tournamentMatches}
        matches={tournamentMatches}
        masterTeams={masterTeams}
        teams={teams}
        editingMatchId={editingMatchId}
        matchCategory={matchCategory}
        setMatchCategory={setMatchCategory}
        groupName={groupName}
        setGroupName={setGroupName}
        newGroupName={newGroupName}
        setNewGroupName={setNewGroupName}
        teamToAddInGroup={teamToAddInGroup}
        setTeamToAddInGroup={setTeamToAddInGroup}
        matchTitle={matchTitle}
        setMatchTitle={setMatchTitle}
        teamAId={teamAId}
        setTeamAId={setTeamAId}
        teamBId={teamBId}
        setTeamBId={setTeamBId}
        venue={venue}
        setVenue={setVenue}
        date={date}
        setDate={setDate}
        time={time}
        setTime={setTime}
        overs={overs}
        setOvers={setOvers}
        ballsPerOver={ballsPerOver}
        setBallsPerOver={setBallsPerOver}
        playersPerSide={playersPerSide}
        setPlayersPerSide={setPlayersPerSide}
        scorerName={scorerName}
        setScorerName={setScorerName}
        onCreateGroup={handleCreateGroup}
        onAssignTeamToGroup={handleAssignTeamToGroup}
        onOpenPickTeamA={() => setSubView("pick_team_a")}
        onOpenPickTeamB={() => setSubView("pick_team_b")}
        onSaveFixtureOnly={handleSaveFixtureOnly}
        onStartMatchToToss={handleStartMatchToToss}
        onBack={() => setSubView("list")}
      />
    );
  }
  // === SECTION 07: SUB-VIEW DELEGATION END ===
  // #endregion

  // #region SECTION 08: MAIN TOURNAMENT HEADER, ACTIONS & MATCH LIST
  // === SECTION 08: MAIN TOURNAMENT HEADER, ACTIONS & MATCH LIST START ===
  return (
    <div className="space-y-3.5 text-white">
      <div className="bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            {onBackToTournaments && (
              <button
                type="button"
                onClick={onBackToTournaments}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>स्पर्धा</span>
              </button>
            )}
            <h1 className="text-sm sm:text-xl font-black text-white truncate">
              सामने व Toss
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {tournamentMatches.length > 0 && (
              <button
                type="button"
                disabled={sharingFixture}
                onClick={handleShareFixtureImage}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-[11px] sm:text-xs font-black whitespace-nowrap cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{sharingFixture ? "..." : "Share"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={openBulkLeagueSubView}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 text-[11px] sm:text-xs font-black whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>League Bulk</span>
            </button>

            <button
              type="button"
              onClick={openNewFixtureSubView}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] sm:text-sm font-black whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Match</span>
            </button>
          </div>
        </div>

        {tournaments.length > 0 && (
          <select
            value={activeTournamentId}
            onChange={(e) => {
              setActiveTournamentId(e.target.value);
              reloadAll({ broadcastFixtures: true });
            }}
            className="w-full sm:w-auto px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs font-bold text-white"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.season})
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="space-y-2.5">
        {tournamentMatches.length > 0 ? (
          tournamentMatches.map((m) => {
            const tA = resolveTeamFromMaster(m.teamAId, masterTeams, teams);
            const tB = resolveTeamFromMaster(m.teamBId, masterTeams, teams);
            const nameA = getTeamDisplayName(tA, m.teamAName, "Team 1");
            const nameB = getTeamDisplayName(tB, m.teamBName, "Team 2");
            const matchNo = getMatchSerialNumber(m, tournamentMatches);
            const currentInn =
              m.innings?.[m.activeInningsIndex || 0] || m.innings?.[0];
            const isScheduled = m.status === "scheduled";
            const isLive = m.status === "live";
            const isFinished = m.status === "completed";
            const dateTimeLabel = [m.date, m.time].filter(Boolean).join(" • ");

            const handleOpenMatchCard = () => {
              if (isFinished) onStartScoring?.(m.id, "scorecard");
              else if (isLive) onStartScoring?.(m.id, "scoring");
              else openTossSubView(m);
            };

            return (
              <div
                key={m.id}
                onClick={handleOpenMatchCard}
                className="bg-slate-900 hover:border-amber-400/60 rounded-2xl p-3.5 border border-slate-800 space-y-2.5 cursor-pointer transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 text-[10px] font-black">
                        Match {matchNo}
                      </span>
                      <span className="text-[11px] font-bold text-slate-300 truncate">
                        {m.groupName ? `${m.groupName} • ` : ""}
                        {m.matchTitle}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {dateTimeLabel || "Date TBA"}
                      {m.venue ? ` • ${m.venue}` : ""}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                        isLive
                          ? "bg-amber-400 text-slate-950"
                          : isFinished
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-slate-800 text-amber-300"
                      }`}
                    >
                      {isLive
                        ? "Live"
                        : isFinished
                        ? "Finished"
                        : "Scheduled"}
                    </span>
                    {currentInn && !isScheduled && (
                      <div className="text-xs font-black text-amber-300 mt-0.5">
                        {currentInn.runs}/{currentInn.wickets} (
                        {formatOversFromBalls(
                          currentInn.legalBalls,
                          m.ballsPerOver
                        )}
                        )
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 pt-0.5">
                  {[
                    { tm: tA, label: nameA, key: m.teamAId || "a" },
                    { tm: tB, label: nameB, key: m.teamBId || "b" }
                  ].map(({ tm, label, key }) => (
                    <div
                      key={key}
                      className="flex items-center gap-2.5 min-w-0"
                    >
                      {renderTeamLogoBadge(tm, "w-7 h-7", "text-[10px]", label)}
                      <span className="text-sm font-black text-white truncate">
                        {label}
                      </span>
                    </div>
                  ))}
                </div>

                {pendingDeleteMatchId === m.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="bg-rose-950/80 border border-rose-500/50 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs cursor-default"
                  >
                    <span className="font-black text-rose-200">
                      हा सामना कायमचा Delete करायचा का?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingDeleteMatchId("")}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteMatch(m.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-black cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                )}

                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 cursor-default"
                >
                  <span className="text-[10px] font-bold text-slate-400 truncate">
                    Match {matchNo} • {activeTournament?.club || "JBSC"} •{" "}
                    {m.format === MATCH_FORMATS.TEST
                      ? "Test"
                      : `${m.overs} Ov`}{" "}
                    • {m.playersPerSide}P
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isScheduled && (
                      <button
                        type="button"
                        onClick={() => openEditScheduledMatch(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-amber-300" />
                        <span>Edit</span>
                      </button>
                    )}

                    {isFinished ? (
                      <button
                        type="button"
                        onClick={() => onStartScoring?.(m.id, "scorecard")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Scorecard</span>
                      </button>
                    ) : isLive ? (
                      <button
                        type="button"
                        onClick={() => onStartScoring?.(m.id, "scoring")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Scoring</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openTossSubView(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        <Gavel className="w-3.5 h-3.5" />
                        <span>Toss करा</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPendingDeleteMatchId(m.id)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                      title="Delete Match"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="bg-slate-900 rounded-2xl p-8 border border-slate-800 text-center text-xs text-slate-400">
            या स्पर्धेसाठी अद्याप कोणताही सामना तयार केलेला नाही. &ldquo;New
            Match&rdquo; किंवा &ldquo;League Bulk&rdquo; वर क्लिक करा.
          </div>
        )}
      </div>
    </div>
  );
  // === SECTION 08: MAIN TOURNAMENT HEADER, ACTIONS & MATCH LIST END ===
  // #endregion
}
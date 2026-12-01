// src/services/tournamentAwardsAndSync.js
import { calculateSingleBallImpact } from "./matchRulesHelper";

// === SECTION 01: MVP RULES METADATA FOR (i) MODAL START ===
export const MVP_RULES_META = {
  title: "MVP Points System (Bat & Bowl Balance)",
  minBallsForSr: 4,
  minBallsForEco: 6,
  batting: [
    "Per Run: +1.0 pt",
    "2s Bonus (Box): +0.5 pt per 2-run shot",
    "4s Bonus: +1.0 pt per four | 6s Bonus: +2.0 pts per six",
    "Milestones (Highest slab only): 15+ (+2), 25+ (+3), 30+ (+4), 50+ (+5)",
    "Strike Rate (min 4 balls): 130+ (+0.5), 150+ (+1.0), 200+ (+1.5), 300+ (+2.0)"
  ],
  bowling: [
    "Per Wicket: +15.0 pts",
    "Multi-wicket Bonus: 3+ Wickets (+5.0), 5+ Wickets (+10.0)",
    "Maiden Over: +5.0 bonus pts",
    "Dot Balls: +0.5 pt per dot ball (no 6-ball condition)",
    "Economy Bonus (min 1 full over): < 4.00 (+1.0), < 3.00 (+2.0), <= 2.00 (+3.0)"
  ],
  fielding: [
    "Catch: +4.0 pts | Run Out: +5.0 pts | Stumping: +5.0 pts"
  ]
};
// === SECTION 01: MVP RULES METADATA FOR (i) MODAL END ===

// === SECTION 02: MATCH STAGE DETECTOR (LEAGUE / SEMI / FINAL) START ===
export function detectMatchStage(matchObj = {}) {
  const explicit = String(matchObj.stageType || matchObj.stage || "")
    .toLowerCase()
    .trim();
  if (["final", "semi", "league"].includes(explicit)) {
    return explicit;
  }

  const text = [
    matchObj.matchTitle,
    matchObj.roundName,
    matchObj.stageName,
    matchObj.round,
    matchObj.groupName
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (text.includes("final") && !text.includes("semi")) {
    return "final";
  }
  if (
    text.includes("semi") ||
    text.includes("qualifier") ||
    text.includes("eliminator")
  ) {
    return "semi";
  }
  return "league";
}
// === SECTION 02: MATCH STAGE DETECTOR (LEAGUE / SEMI / FINAL) END ===

// === SECTION 03: BALANCED BATTING & BOWLING BONUS HELPERS START ===
export function getBattingMilestoneBonus(runs) {
  const r = Number(runs || 0);
  if (r >= 50) return 5;
  if (r >= 30) return 4;
  if (r >= 25) return 3;
  if (r >= 15) return 2;
  return 0;
}

export function getStrikeRateBonus(runs, ballsFaced, minBalls = 4) {
  const b = Number(ballsFaced || 0);
  if (b < minBalls) return 0;
  const sr = (Number(runs || 0) / b) * 100;
  if (sr >= 300) return 2;
  if (sr >= 200) return 1.5;
  if (sr >= 150) return 1;
  if (sr >= 130) return 0.5;
  return 0;
}

export function getEconomyBonus(runsConceded, ballsBowled, bpo = 6) {
  const safeBpo = Math.max(1, Number(bpo || 6));
  const balls = Number(ballsBowled || 0);
  if (balls < safeBpo) return 0;
  const overs = balls / safeBpo;
  const eco = Number(runsConceded || 0) / overs;
  if (eco <= 2) return 3;
  if (eco < 3) return 2;
  if (eco < 4) return 1;
  return 0;
}

export function getWicketMilestoneBonus(wickets) {
  const w = Number(wickets || 0);
  let bonus = 0;
  if (w >= 5) bonus += 10;
  if (w >= 3) bonus += 5;
  return bonus;
}
// === SECTION 03: BALANCED BATTING & BOWLING BONUS HELPERS END ===

// === SECTION 04: SINGLE MATCH PLAYER STATS & MVP CANDIDATES START ===
export function computeMatchStatsAndMvpCandidates(matchObj, playerMap = {}) {
  const bpo = Math.max(1, Number(matchObj?.ballsPerOver || 6));
  const statsByPlayer = {};

  const ensurePlayer = (pid) => {
    if (!pid) return null;
    if (!statsByPlayer[pid]) {
      statsByPlayer[pid] = {
        playerId: pid,
        name: playerMap?.[pid]?.name || pid,
        teamId: playerMap?.[pid]?.teamId || "",
        runs: 0,
        ballsFaced: 0,
        ones: 0,
        twos: 0,
        fours: 0,
        sixes: 0,
        dotBallsFaced: 0,
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        dotBallsBowled: 0,
        maidens: 0,
        wides: 0,
        noBalls: 0,
        catches: 0,
        runOuts: 0,
        stumpings: 0,
        mvpPoints: 0
      };
    }
    return statsByPlayer[pid];
  };

  const inningsList = Array.isArray(matchObj?.innings) ? matchObj.innings : [];
  inningsList.forEach((inn) => {
    const pStats = inn?.playerStats || {};
    Object.entries(pStats).forEach(([pid, st]) => {
      const row = ensurePlayer(pid);
      if (!row) return;
      row.runs += Number(st?.runs || 0);
      row.ballsFaced += Number(st?.balls || 0);
      row.fours += Number(st?.fours || 0);
      row.sixes += Number(st?.sixes || 0);
      row.wickets += Number(st?.wickets || 0);
      row.ballsBowled += Number(st?.ballsBowled || 0);
      row.runsConceded += Number(st?.runsConceded || 0);
    });

    const ballsArr = Array.isArray(inn?.balls) ? inn.balls : [];
    // Maiden over detection per bowler per over
    let legalCount = 0;
    let overStartIdx = 0;
    const checkOverMaiden = (slice) => {
      if (!slice.length) return;
      const legalInSlice = slice.filter(
        (b) => b.extrasType !== "wd" && b.extrasType !== "nb"
      ).length;
      if (legalInSlice < bpo) return;
      const runsInSlice = slice.reduce((sum, b) => {
        const imp = calculateSingleBallImpact(b, matchObj);
        return sum + Number(imp.totalRuns || 0);
      }, 0);
      const lastBowlerId = slice[slice.length - 1]?.bowlerId;
      if (runsInSlice === 0 && lastBowlerId) {
        const bRow = ensurePlayer(lastBowlerId);
        if (bRow) bRow.maidens += 1;
      }
    };

    ballsArr.forEach((bl, idx) => {
      const imp = calculateSingleBallImpact(bl, matchObj);
      const batRuns = Number(bl.runs || 0);
      const isLegal = bl.extrasType !== "wd" && bl.extrasType !== "nb";
      if (isLegal) legalCount += 1;

      if (bl.strikerId) {
        const sRow = ensurePlayer(bl.strikerId);
        if (sRow && isLegal) {
          if (batRuns === 1) sRow.ones += 1;
          else if (batRuns === 2) sRow.twos += 1;
          else if (batRuns === 0 && !bl.isWicket && bl.extrasType === "none") {
            sRow.dotBallsFaced += 1;
          }
        }
      }

      if (bl.bowlerId) {
        const bRow = ensurePlayer(bl.bowlerId);
        if (bRow) {
          if (bl.extrasType === "wd") bRow.wides += 1;
          if (bl.extrasType === "nb") bRow.noBalls += 1;
          if (isLegal && batRuns === 0 && Number(bl.extrasRuns || 0) === 0) {
            bRow.dotBallsBowled += 1;
          }
          if (imp?.isMagic) {
            bRow.mvpPoints += 10;
          }
        }
      }

      if (bl.isWicket && bl.fielderId) {
        const fRow = ensurePlayer(bl.fielderId);
        if (fRow) {
          const wTypeLow = String(bl.wicketType || "").toLowerCase();
          if (wTypeLow.includes("run out")) fRow.runOuts += 1;
          else if (wTypeLow.includes("stumped")) fRow.stumpings += 1;
          else fRow.catches += 1;
        }
      }

      if (isLegal && legalCount > 0 && legalCount % bpo === 0) {
        checkOverMaiden(ballsArr.slice(overStartIdx, idx + 1));
        overStartIdx = idx + 1;
      }
    });
  });

  const rankedList = Object.values(statsByPlayer).map((r) => {
    const strikeRate =
      r.ballsFaced > 0 ? Number(((r.runs / r.ballsFaced) * 100).toFixed(1)) : 0;
    const economy =
      r.ballsBowled > 0
        ? Number((r.runsConceded / (r.ballsBowled / bpo)).toFixed(1))
        : 0;

    let pts = Number(r.mvpPoints || 0);
    // Batting
    pts += r.runs * 1;
    pts += r.twos * 0.5;
    pts += r.fours * 1;
    pts += r.sixes * 2;
    pts += getBattingMilestoneBonus(r.runs);
    pts += getStrikeRateBonus(r.runs, r.ballsFaced, MVP_RULES_META.minBallsForSr);

    // Bowling
    pts += r.wickets * 15;
    pts += getWicketMilestoneBonus(r.wickets);
    pts += r.maidens * 5;
    pts += r.dotBallsBowled * 0.5;
    pts += getEconomyBonus(r.runsConceded, r.ballsBowled, bpo);

    // Fielding
    pts += r.catches * 4;
    pts += r.runOuts * 5;
    pts += r.stumpings * 5;

    return {
      ...r,
      strikeRate,
      economy,
      mvpPoints: Number(pts.toFixed(1))
    };
  });

  rankedList.sort((a, b) => {
    if (b.mvpPoints !== a.mvpPoints) return b.mvpPoints - a.mvpPoints;
    if (b.runs !== a.runs) return b.runs - a.runs;
    return b.wickets - a.wickets;
  });

  return {
    stageType: detectMatchStage(matchObj),
    playerStatsList: rankedList,
    mvpCandidates: rankedList
  };
}
// === SECTION 04: SINGLE MATCH PLAYER STATS & MVP CANDIDATES END ===

// === SECTION 05: SAFER FIREBASE SYNC (1+ INNINGS OR MATCH COMPLETED) START ===
export async function syncSaferMatchToFirebase(
  firestoreDb,
  matchObj,
  playerMap = {},
  triggerReason = "innings_1_safer"
) {
  if (!firestoreDb || !matchObj?.id || !matchObj?.tournamentId) {
    return { ok: false, reason: "missing_params" };
  }

  const inningsList = Array.isArray(matchObj.innings) ? matchObj.innings : [];
  const hasProgress = inningsList.some(
    (inn) =>
      Boolean(inn?.completed) ||
      Number(inn?.legalBalls || 0) > 0 ||
      (Array.isArray(inn?.balls) && inn.balls.length > 0)
  );
  const isCompleted = matchObj.status === "completed";
  const secondInnStarted =
    inningsList.length >= 2 &&
    (Boolean(inningsList[1]?.completed) ||
      Number(inningsList[1]?.legalBalls || 0) > 0 ||
      (Array.isArray(inningsList[1]?.balls) && inningsList[1].balls.length > 0));
  const firstInningsDone =
    Boolean(inningsList[0]?.completed) || secondInnStarted || isCompleted;

  if (!hasProgress || (!firstInningsDone && !isCompleted)) {
    return { skipped: true, reason: "waiting_first_innings_complete" };
  }

  try {
    const { doc, setDoc } = await import("firebase/firestore");
    const tId = String(matchObj.tournamentId);
    const mId = String(matchObj.id);
    const { stageType, playerStatsList, mvpCandidates } =
      computeMatchStatsAndMvpCandidates(matchObj, playerMap);

    const matchDocRef = doc(firestoreDb, "tournamentMatches", tId, "matches", mId);
    await setDoc(
      matchDocRef,
      {
        id: mId,
        tournamentId: tId,
        tournamentName: matchObj.tournamentName || "",
        matchNumber: Number(matchObj.matchNumber || 1),
        matchTitle: matchObj.matchTitle || "",
        stageType,
        status: matchObj.status || "live",
        teamAId: matchObj.teamAId || "",
        teamBId: matchObj.teamBId || "",
        winnerTeamId: matchObj.winnerTeamId || "",
        resultText: matchObj.resultText || "",
        innings: inningsList,
        matchPlayerStats: playerStatsList,
        motmCandidates: mvpCandidates,
        saferBackup: {
          savedAt: new Date().toISOString(),
          reason: triggerReason,
          inningsCount: inningsList.length,
          firstInningsCompleted: firstInningsDone,
          isMatchCompleted: isCompleted
        }
      },
      { merge: true }
    );

    return { ok: true, stageType, playerStatsList, mvpCandidates };
  } catch (err) {
    console.error("[AWARDS_SYNC_LOG] ERROR safer sync:", err);
    return { ok: false, error: String(err?.message || err) };
  }
}
// === SECTION 05: SAFER FIREBASE SYNC (1+ INNINGS OR MATCH COMPLETED) END ===

// === SECTION 06: USER-SELECTED MOTM & TOURNAMENT AWARDS SAVE START ===
export async function saveUserSelectedMotm(
  firestoreDb,
  tournamentId,
  matchId,
  selectedPlayerObj
) {
  if (!firestoreDb || !tournamentId || !matchId || !selectedPlayerObj?.playerId) {
    return { ok: false, reason: "missing_selection" };
  }
  try {
    const { doc, setDoc } = await import("firebase/firestore");
    const matchDocRef = doc(
      firestoreDb,
      "tournamentMatches",
      String(tournamentId),
      "matches",
      String(matchId)
    );
    await setDoc(
      matchDocRef,
      {
        manOfTheMatch: {
          playerId: selectedPlayerObj.playerId,
          name: selectedPlayerObj.name || "",
          mvpPoints: Number(selectedPlayerObj.mvpPoints || 0),
          runs: Number(selectedPlayerObj.runs || 0),
          twos: Number(selectedPlayerObj.twos || 0),
          wickets: Number(selectedPlayerObj.wickets || 0),
          selectedByUser: true,
          selectedAt: new Date().toISOString()
        }
      },
      { merge: true }
    );
    return { ok: true };
  } catch (err) {
    console.error("[AWARDS_SYNC_LOG] ERROR saving MOTM:", err);
    return { ok: false, error: String(err?.message || err) };
  }
}

export function buildTournamentStatsAndAwardLists(matchesList = [], playerMap = {}) {
  const byPlayer = {};
  const ensureAgg = (pid) => {
    if (!pid) return null;
    if (!byPlayer[pid]) {
      byPlayer[pid] = {
        playerId: pid,
        name: playerMap?.[pid]?.name || pid,
        matchesPlayed: 0,
        runs: 0,
        ballsFaced: 0,
        ones: 0,
        twos: 0,
        fours: 0,
        sixes: 0,
        dotBallsFaced: 0,
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        dotBallsBowled: 0,
        maidens: 0,
        wides: 0,
        noBalls: 0,
        catches: 0,
        runOuts: 0,
        stumpings: 0,
        motmSelections: 0,
        totalMvpPoints: 0,
        byStage: {
          league: { runs: 0, twos: 0, fours: 0, sixes: 0, wickets: 0, mvp: 0 },
          semi: { runs: 0, twos: 0, fours: 0, sixes: 0, wickets: 0, mvp: 0 },
          final: { runs: 0, twos: 0, fours: 0, sixes: 0, wickets: 0, mvp: 0 }
        }
      };
    }
    return byPlayer[pid];
  };

  matchesList.forEach((m) => {
    const { stageType, playerStatsList } = computeMatchStatsAndMvpCandidates(
      m,
      playerMap
    );
    const stageKey = ["league", "semi", "final"].includes(stageType)
      ? stageType
      : "league";

    if (m?.manOfTheMatch?.playerId) {
      const motmRow = ensureAgg(m.manOfTheMatch.playerId);
      if (motmRow) motmRow.motmSelections += 1;
    }

    playerStatsList.forEach((ps) => {
      const row = ensureAgg(ps.playerId);
      if (!row) return;
      row.matchesPlayed += 1;
      row.runs += Number(ps.runs || 0);
      row.ballsFaced += Number(ps.ballsFaced || 0);
      row.ones += Number(ps.ones || 0);
      row.twos += Number(ps.twos || 0);
      row.fours += Number(ps.fours || 0);
      row.sixes += Number(ps.sixes || 0);
      row.dotBallsFaced += Number(ps.dotBallsFaced || 0);
      row.wickets += Number(ps.wickets || 0);
      row.ballsBowled += Number(ps.ballsBowled || 0);
      row.runsConceded += Number(ps.runsConceded || 0);
      row.dotBallsBowled += Number(ps.dotBallsBowled || 0);
      row.maidens += Number(ps.maidens || 0);
      row.wides += Number(ps.wides || 0);
      row.noBalls += Number(ps.noBalls || 0);
      row.catches += Number(ps.catches || 0);
      row.runOuts += Number(ps.runOuts || 0);
      row.stumpings += Number(ps.stumpings || 0);
      row.totalMvpPoints = Number(
        (row.totalMvpPoints + Number(ps.mvpPoints || 0)).toFixed(1)
      );

      row.byStage[stageKey].runs += Number(ps.runs || 0);
      row.byStage[stageKey].twos += Number(ps.twos || 0);
      row.byStage[stageKey].fours += Number(ps.fours || 0);
      row.byStage[stageKey].sixes += Number(ps.sixes || 0);
      row.byStage[stageKey].wickets += Number(ps.wickets || 0);
      row.byStage[stageKey].mvp = Number(
        (row.byStage[stageKey].mvp + Number(ps.mvpPoints || 0)).toFixed(1)
      );
    });
  });

  const fullStats = Object.values(byPlayer).map((p) => ({
    ...p,
    strikeRate:
      p.ballsFaced > 0 ? Number(((p.runs / p.ballsFaced) * 100).toFixed(1)) : 0,
    economy:
      p.ballsBowled > 0
        ? Number((p.runsConceded / (p.ballsBowled / 6)).toFixed(1))
        : 0
  }));

  const batsmanCandidates = [...fullStats].sort((a, b) => {
    if (b.runs !== a.runs) return b.runs - a.runs;
    if (b.sixes !== a.sixes) return b.sixes - a.sixes;
    if (b.twos !== a.twos) return b.twos - a.twos;
    return b.strikeRate - a.strikeRate;
  });

  const bowlerCandidates = [...fullStats].sort((a, b) => {
    if (b.wickets !== a.wickets) return b.wickets - a.wickets;
    if (b.dotBallsBowled !== a.dotBallsBowled)
      return b.dotBallsBowled - a.dotBallsBowled;
    return a.economy - b.economy;
  });

  const seriesMvpCandidates = [...fullStats].sort((a, b) => {
    if (b.totalMvpPoints !== a.totalMvpPoints)
      return b.totalMvpPoints - a.totalMvpPoints;
    if (b.motmSelections !== a.motmSelections)
      return b.motmSelections - a.motmSelections;
    return b.runs - a.runs;
  });

  return { fullStats, batsmanCandidates, bowlerCandidates, seriesMvpCandidates };
}

export async function saveUserSelectedTournamentAwards(
  firestoreDb,
  tournamentId,
  tournamentName = "",
  selectedAwards = {},
  statsBundle = {}
) {
  if (!firestoreDb || !tournamentId) {
    return { ok: false, reason: "missing_tournamentId" };
  }
  try {
    const { doc, setDoc } = await import("firebase/firestore");
    const awardsDocRef = doc(firestoreDb, "tournamentAwards", String(tournamentId));
    await setDoc(
      awardsDocRef,
      {
        tournamentId: String(tournamentId),
        tournamentName: tournamentName || "",
        selectedAwards: {
          bestBatsman: selectedAwards.bestBatsman || null,
          bestBowler: selectedAwards.bestBowler || null,
          manOfTheSeries: selectedAwards.manOfTheSeries || null
        },
        candidates: {
          batsmanCandidates: (statsBundle.batsmanCandidates || []).slice(0, 10),
          bowlerCandidates: (statsBundle.bowlerCandidates || []).slice(0, 10),
          seriesMvpCandidates: (statsBundle.seriesMvpCandidates || []).slice(0, 10)
        },
        fullStats: statsBundle.fullStats || [],
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
    return { ok: true };
  } catch (err) {
    console.error("[AWARDS_SYNC_LOG] ERROR saving Tournament Awards:", err);
    return { ok: false, error: String(err?.message || err) };
  }
}
// === SECTION 06: USER-SELECTED MOTM & TOURNAMENT AWARDS SAVE END ===

// === SECTION 07: FETCH SAVED TOURNAMENT AWARDS ONCE (LOW READS) START ===
export async function fetchTournamentAwardsOnce(firestoreDb, tournamentId) {
  if (!firestoreDb || !tournamentId) return null;
  try {
    const { doc, getDoc } = await import("firebase/firestore");
    const awardsDocRef = doc(firestoreDb, "tournamentAwards", String(tournamentId));
    const snap = await getDoc(awardsDocRef);
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    console.error("[AWARDS_SYNC_LOG] ERROR fetching Tournament Awards:", err);
    return null;
  }
}
// === SECTION 07: FETCH SAVED TOURNAMENT AWARDS ONCE (LOW READS) END ===
// src/utils/bulkLeagueFixtureHelper.js
import { getTeamDisplayName } from "./fixtureTeamHelper";

// #region SECTION 01: TIME PARSING & FORMAT HELPERS
// === SECTION 01: TIME PARSING & FORMAT HELPERS START ===
export function parseTimeToMinutes(timeStr = "09:00") {
  const raw = String(timeStr || "").trim();
  if (!raw) return 9 * 60;

  const amPmMatch = raw.toUpperCase().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (amPmMatch) {
    let hrs = parseInt(amPmMatch[1], 10);
    const mins = parseInt(amPmMatch[2], 10);
    const mer = amPmMatch[3];
    if (mer === "PM" && hrs < 12) hrs += 12;
    if (mer === "AM" && hrs === 12) hrs = 0;
    return hrs * 60 + mins;
  }

  const twentyFourMatch = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (twentyFourMatch) {
    const hrs = Math.min(23, Math.max(0, parseInt(twentyFourMatch[1], 10)));
    const mins = Math.min(59, Math.max(0, parseInt(twentyFourMatch[2], 10)));
    return hrs * 60 + mins;
  }

  return 9 * 60;
}

export function formatMinutesTo24Hr(totalMinutes = 0) {
  const safe = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function recalculateMatchTimes(
  items = [],
  { startTime = "09:00", matchMinutes = 20, preserveCustomTimes = false } = {}
) {
  const baseMins = parseTimeToMinutes(startTime);
  const step = Math.max(1, Number(matchMinutes) || 20);

  return (Array.isArray(items) ? items : []).map((item, idx) => {
    const computedTime = formatMinutesTo24Hr(baseMins + idx * step);
    const nextTime =
      preserveCustomTimes && item.customTime && item.time
        ? item.time
        : computedTime;

    return {
      ...item,
      matchNumber: idx + 1,
      time: nextTime,
      customTime: Boolean(preserveCustomTimes && item.customTime)
    };
  });
}
// === SECTION 01: TIME PARSING & FORMAT HELPERS END ===
// #endregion

// #region SECTION 02: SESSION & NON-CONSECUTIVE LEAGUE PAIR ORDERING
// === SECTION 02: SESSION & NON-CONSECUTIVE LEAGUE PAIR ORDERING START ===
// 6 संघांसाठी तुझा 5-Session क्रम (0-indexed: 0..5)
const SIX_TEAM_SESSION_SCHEDULE = [
  // Session 1
  { session: 1, a: 0, b: 1 }, // T1 vs T2
  { session: 1, a: 2, b: 3 }, // T3 vs T4
  { session: 1, a: 4, b: 5 }, // T5 vs T6
  // Session 2
  { session: 2, a: 0, b: 2 }, // T1 vs T3
  { session: 2, a: 1, b: 5 }, // T2 vs T6
  { session: 2, a: 4, b: 3 }, // T5 vs T4
  // Session 3
  { session: 3, a: 1, b: 2 }, // T2 vs T3
  { session: 3, a: 4, b: 0 }, // T5 vs T1
  { session: 3, a: 5, b: 3 }, // T6 vs T4
  // Session 4
  { session: 4, a: 2, b: 4 }, // T3 vs T5
  { session: 4, a: 5, b: 0 }, // T6 vs T1
  { session: 4, a: 3, b: 1 }, // T4 vs T2
  // Session 5
  { session: 5, a: 5, b: 2 }, // T6 vs T3
  { session: 5, a: 0, b: 3 }, // T1 vs T4
  { session: 5, a: 1, b: 4 }  // T2 vs T5
];

function generateAllPairs(teamList = []) {
  const pairs = [];
  for (let i = 0; i < teamList.length; i++) {
    for (let j = i + 1; j < teamList.length; j++) {
      const swapSides = (i + j) % 2 === 1;
      pairs.push({
        session: null,
        teamA: swapSides ? teamList[j] : teamList[i],
        teamB: swapSides ? teamList[i] : teamList[j]
      });
    }
  }
  return pairs;
}

function getPairTeamIds(pair) {
  const idA = String(
    pair?.teamA?.teamId || pair?.teamA?.id || pair?.teamA?.docId || ""
  );
  const idB = String(
    pair?.teamB?.teamId || pair?.teamB?.id || pair?.teamB?.docId || ""
  );
  return [idA, idB].filter(Boolean);
}

/**
 * 6 संघांसाठी 5-Session क्रम वापरतो; इतर संख्येसाठी सलग सामन्यांत संघ रिपीट न होणारा क्रम लावतो.
 */
export function orderLeaguePairsWithoutConsecutiveRepeat(
  teamList = [],
  seedSalt = 0
) {
  if (!Array.isArray(teamList) || teamList.length <= 1) {
    return (teamList || []).length === 0 ? [] : [];
  }

  if (teamList.length === 6) {
    const basePairs = SIX_TEAM_SESSION_SCHEDULE.map((slot) => ({
      session: slot.session,
      teamA: teamList[slot.a],
      teamB: teamList[slot.b]
    }));

    // Recreate केल्यास सेशनचा क्रम बदलता येतो पण प्रत्येक सेशनमधील ३ सामने व नो-रिपीट टिकतो
    if (seedSalt % 2 === 1) {
      const sessions = [1, 2, 3, 4, 5].reverse();
      return sessions.flatMap((sNum) =>
        basePairs.filter((p) => p.session === sNum)
      );
    }
    return basePairs;
  }

  const remaining = generateAllPairs(teamList);
  if (remaining.length <= 1) return remaining;

  if (seedSalt % 2 === 1) {
    remaining.reverse();
  }

  const ordered = [remaining.shift()];

  while (remaining.length > 0) {
    const prevIds = new Set(getPairTeamIds(ordered[ordered.length - 1]));
    const beforePrevIds =
      ordered.length >= 2
        ? new Set(getPairTeamIds(ordered[ordered.length - 2]))
        : new Set();

    let bestIdx = remaining.findIndex((cand) => {
      const candIds = getPairTeamIds(cand);
      return candIds.every((id) => !prevIds.has(id));
    });

    if (bestIdx === -1) {
      let bestScore = Infinity;
      remaining.forEach((cand, idx) => {
        const candIds = getPairTeamIds(cand);
        const overlapPrev = candIds.filter((id) => prevIds.has(id)).length;
        const overlapBeforePrev = candIds.filter((id) =>
          beforePrevIds.has(id)
        ).length;
        const score = overlapPrev * 10 + overlapBeforePrev;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });
    }

    const [picked] = remaining.splice(Math.max(0, bestIdx), 1);
    const pickedAId = String(
      picked.teamA?.teamId || picked.teamA?.id || picked.teamA?.docId || ""
    );
    const pickedBId = String(
      picked.teamB?.teamId || picked.teamB?.id || picked.teamB?.docId || ""
    );

    if (prevIds.has(pickedAId) && !prevIds.has(pickedBId)) {
      ordered.push({ ...picked, teamA: picked.teamB, teamB: picked.teamA });
    } else {
      ordered.push(picked);
    }
  }

  return ordered;
}
// === SECTION 02: SESSION & NON-CONSECUTIVE LEAGUE PAIR ORDERING END ===
// #endregion

// #region SECTION 03: BULK FIXTURE BUILDER & PREVIEW EDIT HELPERS
// === SECTION 03: BULK FIXTURE BUILDER & PREVIEW EDIT HELPERS START ===
function makeUniqueFixtureTempId(tournamentId = "", matchNo = 1) {
  const trnPrefix =
    String(tournamentId || "TRN")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "")
      .slice(0, 14) || "TRN";
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  return `${trnPrefix}-M${matchNo}-${stamp}${rand}`;
}

export function buildBulkLeaguePreviewMatches({
  teams = [],
  tournament = null,
  matchCategory = "points_table",
  groupName = "",
  matchTitle = "League Match",
  venue = "",
  date = "",
  startTime = "09:00",
  matchMinutes = 20,
  overs = 6,
  ballsPerOver = 6,
  playersPerSide = 8,
  scorerName = "",
  seedSalt = 0
}) {
  const orderedPairs = orderLeaguePairsWithoutConsecutiveRepeat(
    teams,
    seedSalt
  );

  const rawItems = orderedPairs.map((pair, idx) => {
    const matchNo = idx + 1;
    const idA = String(
      pair.teamA?.teamId || pair.teamA?.id || pair.teamA?.docId || ""
    ).trim();
    const idB = String(
      pair.teamB?.teamId || pair.teamB?.id || pair.teamB?.docId || ""
    ).trim();

    return {
      tempId: makeUniqueFixtureTempId(tournament?.id, matchNo),
      matchNumber: matchNo,
      sessionNumber: pair.session || null,
      tournamentId: tournament?.id || "",
      tournamentName: tournament?.name || "Standalone Match",
      club: tournament?.club || "",
      clubId: tournament?.clubId || "",
      season: tournament?.season || "2026",
      matchCategory,
      groupName: matchCategory === "points_table" ? groupName : "",
      matchTitle: matchCategory === "points_table" ? "Group Match" : matchTitle || "Match",
      format: tournament?.format || "one_day",
      teamAId: idA,
      teamBId: idB,
      teamAName: getTeamDisplayName(pair.teamA, "", "Team 1"),
      teamBName: getTeamDisplayName(pair.teamB, "", "Team 2"),
      venue: String(venue || "").trim(),
      date: date || "",
      time: "",
      customTime: false,
      overs: Math.max(1, Number(overs || 6)),
      ballsPerOver: Math.max(1, Number(ballsPerOver || 6)),
      playersPerSide: Math.max(2, Number(playersPerSide || 8)),
      scorerName: String(scorerName || "").trim(),
      status: "scheduled"
    };
  });

  return recalculateMatchTimes(rawItems, {
    startTime,
    matchMinutes,
    preserveCustomTimes: false
  });
}

export function movePreviewMatchRow(
  items = [],
  fromIndex,
  toIndex,
  { startTime = "09:00", matchMinutes = 20 } = {}
) {
  if (
    !Array.isArray(items) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);

  return recalculateMatchTimes(next, {
    startTime,
    matchMinutes,
    preserveCustomTimes: false
  });
}

export function updatePreviewMatchTime(items = [], index, newTimeStr = "") {
  if (!Array.isArray(items) || index < 0 || index >= items.length) {
    return items;
  }
  const next = [...items];
  next[index] = {
    ...next[index],
    time: newTimeStr,
    customTime: true
  };
  return next;
}
// === SECTION 03: BULK FIXTURE BUILDER & PREVIEW EDIT HELPERS END ===
// #endregion
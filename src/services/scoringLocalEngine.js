// src/services/scoringLocalEngine.js
import { db } from "../config/firebase";
import {
  MATCH_FORMATS,
  calculateSingleBallImpact,
  computeNextStrikeAfterBall,
  formatOversFromBalls
} from "./matchRulesHelper";

export { MATCH_FORMATS, formatOversFromBalls };

// #region SECTION 01: STORAGE, CONSTANTS & UTILITIES
// === SECTION 01: STORAGE, CONSTANTS & UTILITIES START ===
const STORAGE_KEYS = {
  TOURNAMENTS: "jbsc_score_tournaments_v1",
  TEAMS: "jbsc_score_teams_v1",
  PLAYERS: "jbsc_score_players_v1",
  MATCHES: "jbsc_score_matches_v1",
  MASTER_TEAMS_CACHE: "jbsc_master_teams_cache_v1"
};

export const TOURNAMENTS_COLLECTION = "tournaments";
export const TOURNAMENT_MATCHES_COLLECTION = "tournamentMatches";

export const MATCH_TITLES = [
  "Match",
  "Series Match",
  "Knockout",
  "Qualifier",
  "Eliminator",
  "Quarter Final",
  "Semi Final",
  "Final"
];

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

// सोपा सिरीयल Tournament ID तयार करतो: TRN-101, TRN-102, TRN-103...
function buildSimpleTournamentId(existingTournaments = []) {
  let maxSeq = 100;
  (existingTournaments || []).forEach((t) => {
    const rawId = String(t?.id || t?.tournamentId || "").trim().toUpperCase();
    const match = rawId.match(/^TRN-(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  });

  const usedIds = new Set(
    (existingTournaments || []).map((t) =>
      String(t?.id || t?.tournamentId || "").trim().toUpperCase()
    )
  );

  let candidateNum = maxSeq + 1;
  let candidateId = `TRN-${candidateNum}`;
  while (usedIds.has(candidateId)) {
    candidateNum += 1;
    candidateId = `TRN-${candidateNum}`;
  }
  return candidateId;
}

// Tournament ID सोबत जोडलेला सोपा Match ID तयार करतो: उदा. TRN-101-M1, TRN-101-M2
function buildSimpleMatchId(tournamentId = "", matchNumber = 1, existingMatches = []) {
  const cleanTrn = String(tournamentId || "").trim().toUpperCase();
  const basePrefix = cleanTrn ? `${cleanTrn}-M` : "M-";
  const usedIds = new Set(
    (existingMatches || []).map((m) => String(m?.id || "").trim().toUpperCase())
  );

  let num = Math.max(1, Number(matchNumber || 1));
  let candidate = `${basePrefix}${num}`;
  while (usedIds.has(candidate)) {
    num += 1;
    candidate = `${basePrefix}${num}`;
  }
  return candidate;
}

function readList(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readMasterTeamsCacheList() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MASTER_TEAMS_CACHE);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed?.list) ? parsed.list : [];
  } catch {
    return [];
  }
}

function writeList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.isArray(list) ? list : []));
  } catch (err) {
    console.warn("localStorage write failed:", err);
  }
}

function matchesClubIdentifier(candidateVal = "", targetClubVal = "") {
  const cand = String(candidateVal || "").trim().toLowerCase();
  const target = String(targetClubVal || "").trim().toLowerCase();
  if (!target) return true;
  if (!cand) return false;
  if (cand === target) return true;

  const candPrefix = cand.split(/[-_]/)[0]?.trim();
  const targetPrefix = target.split(/[-_]/)[0]?.trim();

  return Boolean(
    candPrefix &&
      targetPrefix &&
      (candPrefix === targetPrefix ||
        target.startsWith(`${candPrefix}-`) ||
        cand.startsWith(`${targetPrefix}-`))
  );
}

// Tournament डॉक्युमेंट Firebase 'tournaments' कलेक्शनमध्ये सोप्या ID ने सेव्ह करतो
export async function saveTournamentToFirebase(tournamentObj) {
  const cleanId = String(
    tournamentObj?.id || tournamentObj?.tournamentId || ""
  ).trim();
  if (!db || !cleanId) return { ok: false, reason: "NO_DB_OR_ID" };

  try {
    const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
    const docPayload = {
      ...tournamentObj,
      id: cleanId,
      tournamentId: cleanId,
      tournamentTeamIds: Array.isArray(tournamentObj.tournamentTeamIds)
        ? tournamentObj.tournamentTeamIds
        : [],
      teamMappings: Array.isArray(tournamentObj.teamMappings)
        ? tournamentObj.teamMappings
        : [],
      updatedAtServer: serverTimestamp()
    };

    await setDoc(doc(db, TOURNAMENTS_COLLECTION, cleanId), docPayload, {
      merge: true
    });
    return { ok: true, id: cleanId };
  } catch (err) {
    console.error(
      "[TOURNAMENT_FIREBASE_SAVE_ERR]",
      err?.code || "",
      err?.message || err
    );
    return {
      ok: false,
      code: err?.code || "unknown",
      error: String(err?.message || err)
    };
  }
}

// लोकल रिकामा असेल किंवा force=true असेल तर Firebase 'tournaments' मधून वाचून लोकलमध्ये कॅश करतो
export async function syncTournamentsFromFirebase({ force = false } = {}) {
  const localList = getTournaments();
  if (!force && localList.length > 0) {
    return { ok: true, fromCache: true, tournaments: localList };
  }
  if (!db) {
    return { ok: false, fromCache: true, tournaments: localList };
  }
  try {
    const { collection, getDocs } = await import("firebase/firestore");
    const snap = await getDocs(collection(db, TOURNAMENTS_COLLECTION));
    const cloudList = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const tid = String(data.id || data.tournamentId || d.id).trim();
      cloudList.push({
        ...data,
        id: tid,
        tournamentId: tid,
        tournamentTeamIds: Array.isArray(data.tournamentTeamIds)
          ? data.tournamentTeamIds
          : []
      });
    });

    const mergedMap = new Map();
    cloudList.forEach((item) => {
      if (item?.id) mergedMap.set(item.id, item);
    });
    localList.forEach((item) => {
      if (item?.id && !mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    });

    const merged = Array.from(mergedMap.values());
    writeList(STORAGE_KEYS.TOURNAMENTS, merged);
    return { ok: true, fromCache: false, tournaments: merged };
  } catch (err) {
    console.error(
      "[TOURNAMENT_FIREBASE_FETCH_ERR]",
      err?.code || "",
      err?.message || err
    );
    return { ok: false, fromCache: true, tournaments: localList };
  }
}
// === SECTION 01: STORAGE, CONSTANTS & UTILITIES END ===
// #endregion

// #region SECTION 02: TOURNAMENTS & GROUP POINTS CONFIG
// === SECTION 02: TOURNAMENTS & GROUP POINTS CONFIG START ===
export function getTournaments() {
  return readList(STORAGE_KEYS.TOURNAMENTS);
}

export function createTournament(input = {}) {
  const list = getTournaments();
  const mode = input.mode === "single" ? "single" : "league";
  const format =
    input.format === MATCH_FORMATS.TEST
      ? MATCH_FORMATS.TEST
      : MATCH_FORMATS.ONE_DAY;

  const resolvedClubId = String(input.clubId || input.club || "").trim();
  const resolvedClubName = String(input.club || input.clubId || "").trim();
  const simpleId =
    String(input.id || input.tournamentId || "").trim() ||
    buildSimpleTournamentId(list);

  const defaultGroups =
    mode === "league"
      ? Array.isArray(input.groups) && input.groups.length > 0
        ? input.groups
        : ["Group A", "Group B"]
      : [];

  const initialGroupTeams = {};
  const initialGroupPointsConfig = {};

  defaultGroups.forEach((g) => {
    initialGroupTeams[g] = Array.isArray(input.groupTeams?.[g])
      ? input.groupTeams[g]
      : [];
    initialGroupPointsConfig[g] = {
      winPoints: Number(
        input.groupPointsConfig?.[g]?.winPoints ?? input.pointsConfig?.win ?? 2
      ),
      lossPoints: Number(
        input.groupPointsConfig?.[g]?.lossPoints ?? input.pointsConfig?.loss ?? 0
      ),
      tiePoints: Number(
        input.groupPointsConfig?.[g]?.tiePoints ?? input.pointsConfig?.tie ?? 1
      )
    };
  });

  const initialTeamIds = Array.isArray(input.tournamentTeamIds)
    ? Array.from(
        new Set(
          input.tournamentTeamIds.map((x) => String(x).trim()).filter(Boolean)
        )
      )
    : [];

  const tournament = {
    id: simpleId,
    tournamentId: simpleId,
    name: String(input.name || "").trim(),
    club: resolvedClubName,
    clubId: resolvedClubId,
    season: String(input.season || "2026").trim(),
    startDate: String(input.startDate || "").trim(),
    endDate: String(input.endDate || "").trim(),
    bannerUrl: String(input.bannerUrl || "").trim(),
    mode,
    format,
    groups: defaultGroups,
    groupTeams: initialGroupTeams,
    groupPointsConfig: initialGroupPointsConfig,
    tournamentTeamIds: initialTeamIds,
    teamMappings: initialTeamIds.map((masterTeamId) => ({
      tournamentId: simpleId,
      masterTeamId
    })),
    pointsConfig: {
      win: Number(input.pointsConfig?.win ?? 2),
      tie: Number(input.pointsConfig?.tie ?? 1),
      noResult: Number(input.pointsConfig?.noResult ?? 1),
      loss: Number(input.pointsConfig?.loss ?? 0)
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  writeList(STORAGE_KEYS.TOURNAMENTS, [tournament, ...list]);
  saveTournamentToFirebase(tournament);
  return tournament;
}

export function updateTournament(tournamentId, patch = {}) {
  const list = getTournaments();
  let updatedItem = null;
  const next = list.map((t) => {
    if (t.id !== tournamentId) return t;
    const nextClubId =
      patch.clubId !== undefined
        ? String(patch.clubId || "").trim()
        : t.clubId || t.club || "";
    const nextClub =
      patch.club !== undefined
        ? String(patch.club || "").trim()
        : t.club || nextClubId;

    const nextTeamIds = Array.isArray(patch.tournamentTeamIds)
      ? Array.from(
          new Set(
            patch.tournamentTeamIds.map((x) => String(x).trim()).filter(Boolean)
          )
        )
      : Array.isArray(t.tournamentTeamIds)
      ? t.tournamentTeamIds
      : [];

    const cleanId = String(t.id || t.tournamentId || "").trim();

    updatedItem = {
      ...t,
      ...patch,
      id: cleanId,
      tournamentId: cleanId,
      club: nextClub,
      clubId: nextClubId,
      tournamentTeamIds: nextTeamIds,
      teamMappings: nextTeamIds.map((masterTeamId) => ({
        tournamentId: cleanId,
        masterTeamId
      })),
      format:
        patch.format === MATCH_FORMATS.TEST
          ? MATCH_FORMATS.TEST
          : patch.format === MATCH_FORMATS.ONE_DAY
          ? MATCH_FORMATS.ONE_DAY
          : t.format || MATCH_FORMATS.ONE_DAY,
      groupPointsConfig: {
        ...(t.groupPointsConfig || {}),
        ...(patch.groupPointsConfig || {})
      },
      pointsConfig: {
        ...(t.pointsConfig || { win: 2, tie: 1, noResult: 1, loss: 0 }),
        ...(patch.pointsConfig || {})
      },
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  writeList(STORAGE_KEYS.TOURNAMENTS, next);
  if (updatedItem) {
    saveTournamentToFirebase(updatedItem);
  }
  return updatedItem;
}

export function deleteTournament(tournamentId) {
  writeList(
    STORAGE_KEYS.TOURNAMENTS,
    getTournaments().filter((t) => t.id !== tournamentId)
  );
  if (db && tournamentId) {
    import("firebase/firestore")
      .then(({ doc, deleteDoc }) =>
        deleteDoc(doc(db, TOURNAMENTS_COLLECTION, tournamentId))
      )
      .catch((err) =>
        console.warn("[TOURNAMENT_FIREBASE_DELETE_ERR]", err?.message || err)
      );
  }
}

export function addTournamentGroup(tournamentId, groupName, pointsCfg = null) {
  const clean = String(groupName || "").trim();
  const t = getTournaments().find((item) => item.id === tournamentId);
  if (!t || !clean) return t;

  const groups = Array.from(new Set([...(t.groups || []), clean]));
  const groupTeams = {
    ...(t.groupTeams || {}),
    [clean]: Array.isArray(t.groupTeams?.[clean]) ? t.groupTeams[clean] : []
  };
  const groupPointsConfig = {
    ...(t.groupPointsConfig || {}),
    [clean]: {
      winPoints: Number(
        pointsCfg?.winPoints ??
          t.groupPointsConfig?.[clean]?.winPoints ??
          t.pointsConfig?.win ??
          2
      ),
      lossPoints: Number(
        pointsCfg?.lossPoints ??
          t.groupPointsConfig?.[clean]?.lossPoints ??
          t.pointsConfig?.loss ??
          0
      ),
      tiePoints: Number(
        pointsCfg?.tiePoints ??
          t.groupPointsConfig?.[clean]?.tiePoints ??
          t.pointsConfig?.tie ??
          1
      )
    }
  };

  return updateTournament(tournamentId, {
    groups,
    groupTeams,
    groupPointsConfig
  });
}

export function setGroupPointsConfig(tournamentId, groupName, config = {}) {
  const clean = String(groupName || "").trim();
  const t = getTournaments().find((item) => item.id === tournamentId);
  if (!t || !clean) return t;

  const prev = t.groupPointsConfig?.[clean] || {};
  const nextGroupPointsConfig = {
    ...(t.groupPointsConfig || {}),
    [clean]: {
      winPoints: Number(
        config.winPoints ?? prev.winPoints ?? t.pointsConfig?.win ?? 2
      ),
      lossPoints: Number(
        config.lossPoints ?? prev.lossPoints ?? t.pointsConfig?.loss ?? 0
      ),
      tiePoints: Number(
        config.tiePoints ?? prev.tiePoints ?? t.pointsConfig?.tie ?? 1
      )
    }
  };

  return updateTournament(tournamentId, {
    groupPointsConfig: nextGroupPointsConfig
  });
}

export function addTeamToTournament(tournamentId, masterTeamId, groupName = "") {
  const t = getTournaments().find((item) => item.id === tournamentId);
  const cleanTeamId = String(masterTeamId || "").trim();
  if (!t || !cleanTeamId) return t;

  const tournamentClubScope = String(t.clubId || t.club || "").trim();
  const tmObj = getTeams().find((item) => item.id === cleanTeamId);
  const tmClubScope = String(tmObj?.clubId || tmObj?.club || "").trim();

  if (
    tournamentClubScope &&
    tmObj &&
    !matchesClubIdentifier(tmClubScope, tournamentClubScope)
  ) {
    console.warn("[ADD_TEAM_BLOCKED_OTHER_CLUB]", {
      tournamentId,
      tournamentClubScope,
      masterTeamId: cleanTeamId,
      tmClubScope
    });
    return t;
  }

  const tournamentTeamIds = Array.from(
    new Set([...(t.tournamentTeamIds || []), cleanTeamId])
  );
  const nextPatch = { tournamentTeamIds };

  if (groupName) {
    const groups = Array.from(new Set([...(t.groups || []), groupName]));
    const currentGroupList = t.groupTeams?.[groupName] || [];
    nextPatch.groups = groups;
    nextPatch.groupTeams = {
      ...(t.groupTeams || {}),
      [groupName]: Array.from(new Set([...currentGroupList, cleanTeamId]))
    };
  }

  return updateTournament(tournamentId, nextPatch);
}

export function removeTeamFromTournament(tournamentId, teamId, groupName = "") {
  const t = getTournaments().find((item) => item.id === tournamentId);
  if (!t || !teamId) return t;

  if (groupName) {
    const nextGroupTeams = {
      ...(t.groupTeams || {}),
      [groupName]: (t.groupTeams?.[groupName] || []).filter(
        (id) => id !== teamId
      )
    };
    return updateTournament(tournamentId, { groupTeams: nextGroupTeams });
  }

  const tournamentTeamIds = (t.tournamentTeamIds || []).filter(
    (id) => id !== teamId
  );
  const cleanedGroups = {};
  Object.entries(t.groupTeams || {}).forEach(([g, ids]) => {
    cleanedGroups[g] = (ids || []).filter((id) => id !== teamId);
  });

  return updateTournament(tournamentId, {
    tournamentTeamIds,
    groupTeams: cleanedGroups
  });
}

export function getTournamentTeamsByMasterId(tournamentId = "") {
  const trn = getTournaments().find((t) => t.id === tournamentId);
  if (!trn) return [];
  const allTeams = getTeams();
  const ids = Array.isArray(trn.tournamentTeamIds)
    ? trn.tournamentTeamIds
    : [];
  return ids
    .map((tid) => allTeams.find((tm) => tm.id === tid))
    .filter(Boolean);
}
// === SECTION 02: TOURNAMENT & GROUP POINTS CONFIG END ===
// #endregion

// #region SECTION 03: TEAMS & PLAYERS MANAGEMENT
// === SECTION 03: TEAMS & PLAYERS MANAGEMENT START ===
export function getTeams() {
  const localTeams = readList(STORAGE_KEYS.TEAMS);
  const masterTeams = readMasterTeamsCacheList();

  const merged = new Map();
  masterTeams.forEach((tm) => {
    if (tm && tm.id) merged.set(tm.id, tm);
  });
  localTeams.forEach((tm) => {
    if (tm && tm.id) {
      const prev = merged.get(tm.id);
      merged.set(tm.id, {
        ...prev,
        ...tm,
        squadRoster: {
          ...(prev?.squadRoster || {}),
          ...(tm?.squadRoster || {})
        }
      });
    }
  });

  return Array.from(merged.values());
}

export function createTeam(input = {}) {
  const list = readList(STORAGE_KEYS.TEAMS);
  const seq = list.length + 101;
  const resolvedId = String(input.id || uid("tm")).trim();
  const resolvedClub = String(input.club || input.clubId || "").trim();
  const team = {
    id: resolvedId,
    teamCode: String(input.teamCode || resolvedId || `TM-${seq}`).trim(),
    shortName: String(input.shortName || "").trim().toUpperCase(),
    name: String(input.name || "").trim(),
    place: String(input.place || "").trim(),
    logoUrl: String(input.logoUrl || "").trim(),
    club: resolvedClub,
    clubId: resolvedClub,
    slogan: String(input.slogan || "").trim(),
    squadRoster: input.squadRoster || {},
    createdAt: new Date().toISOString()
  };
  writeList(STORAGE_KEYS.TEAMS, [team, ...list]);
  return team;
}

export function updateTeam(teamId, patch = {}) {
  const rawList = readList(STORAGE_KEYS.TEAMS);
  const mergedTeam = getTeams().find((t) => t.id === teamId);
  if (!mergedTeam) return null;

  const nextClub =
    patch.club !== undefined
      ? String(patch.club || "").trim()
      : patch.clubId !== undefined
      ? String(patch.clubId || "").trim()
      : mergedTeam.club || mergedTeam.clubId || "";
  const nextClubId =
    patch.clubId !== undefined
      ? String(patch.clubId || "").trim()
      : patch.club !== undefined
      ? String(patch.club || "").trim()
      : mergedTeam.clubId || mergedTeam.club || "";

  const updated = {
    ...mergedTeam,
    ...patch,
    club: nextClub,
    clubId: nextClubId,
    updatedAt: new Date().toISOString()
  };

  const existsInRaw = rawList.some((tm) => tm.id === teamId);
  const next = existsInRaw
    ? rawList.map((tm) => (tm.id === teamId ? updated : tm))
    : [updated, ...rawList];

  writeList(STORAGE_KEYS.TEAMS, next);
  return updated;
}

export function deleteTeam(teamId) {
  writeList(
    STORAGE_KEYS.TEAMS,
    readList(STORAGE_KEYS.TEAMS).filter((tm) => tm.id !== teamId)
  );
}

export function getPlayers() {
  return readList(STORAGE_KEYS.PLAYERS);
}

export function createPlayer(input = {}) {
  const list = getPlayers();
  const cleanName = String(input.name || "").trim();
  const cleanMobile = String(input.mobile || "")
    .replace(/\D/g, "")
    .slice(-10);
  const incomingCode = String(input.playerCode || "")
    .trim()
    .toUpperCase();

  const existing = list.find((p) => {
    const pCode = String(p.playerCode || "").trim().toUpperCase();
    const pMob = String(p.mobile || "").replace(/\D/g, "").slice(-10);
    const pName = String(p.name || "").trim().toLowerCase();

    if (incomingCode && pCode === incomingCode) return true;
    if (cleanMobile.length === 10 && pMob === cleanMobile) return true;
    if (cleanName && pName === cleanName.toLowerCase()) return true;
    return false;
  });

  if (existing) return existing;

  const seq = list.length + 101;
  const player = {
    id: uid("pl"),
    playerCode: incomingCode || `PL-${seq}`,
    name: cleanName,
    mobile: cleanMobile,
    role: String(input.role || "All-rounder").trim(),
    photoUrl: String(input.photoUrl || "").trim(),
    createdAt: new Date().toISOString()
  };
  writeList(STORAGE_KEYS.PLAYERS, [player, ...list]);
  return player;
}

export function addPlayerToTeam(teamId, playerId, lineStatus = "playing") {
  const tm = getTeams().find((t) => t.id === teamId);
  if (!tm || !playerId) return tm;

  const roster = {
    ...(tm.squadRoster || {}),
    [playerId]: { status: lineStatus === "bench" ? "bench" : "playing" }
  };
  return updateTeam(teamId, { squadRoster: roster });
}

export function removePlayerFromTeam(teamId, playerId) {
  const tm = getTeams().find((t) => t.id === teamId);
  if (!tm || !playerId) return tm;

  const nextRoster = { ...(tm.squadRoster || {}) };
  delete nextRoster[playerId];
  return updateTeam(teamId, { squadRoster: nextRoster });
}

export function setTeamPlayerLineStatus(teamId, playerId, lineStatus) {
  const tm = getTeams().find((t) => t.id === teamId);
  if (!tm || !playerId) return tm;

  const roster = {
    ...(tm.squadRoster || {}),
    [playerId]: { status: lineStatus === "bench" ? "bench" : "playing" }
  };
  return updateTeam(teamId, { squadRoster: roster });
}
// === SECTION 03: TEAMS & PLAYERS MANAGEMENT END ===
// #endregion

// #region SECTION 04: EMPTY INNINGS FACTORY
// === SECTION 04: EMPTY INNINGS FACTORY START ===
function createEmptyInnings(
  inningsNumber,
  battingTeamId,
  bowlingTeamId,
  isSuperOver = false
) {
  return {
    inningsNumber,
    isSuperOver: Boolean(isSuperOver),
    battingTeamId,
    bowlingTeamId,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    bonusRuns: 0,
    declared: false,
    declaredRuns: null,
    balls: [],
    strikerId: "",
    nonStrikerId: "",
    bowlerId: "",
    playerStats: {},
    outPlayerIds: []
  };
}
// === SECTION 04: EMPTY INNINGS FACTORY END ===
// #endregion

// #region SECTION 05: MATCH FIXTURES & AUTO MATCH NUMBERING (Match 1, Match 2...)
// === SECTION 05: MATCH FIXTURES & AUTO MATCH NUMBERING (Match 1, Match 2...) START ===
function resolveNextMatchNumber(input, existingMatches = [], existingMatchObj = null) {
  const explicitNum = Number(
    input.matchNumber ??
      input.matchNo ??
      existingMatchObj?.matchNumber ??
      existingMatchObj?.matchNo ??
      0
  );
  if (explicitNum > 0) return explicitNum;

  const targetTourId =
    input.tournamentId || existingMatchObj?.tournamentId || "";
  const targetId = input.id || existingMatchObj?.id || "";

  const sameTournamentMatches = (Array.isArray(existingMatches) ? existingMatches : []).filter(
    (m) => m && m.id !== targetId && (m.tournamentId || "") === targetTourId
  );

  const highestNum = sameTournamentMatches.reduce((maxVal, m) => {
    const n = Number(m.matchNumber ?? m.matchNo ?? 0);
    return n > maxVal ? n : maxVal;
  }, 0);

  return Math.max(sameTournamentMatches.length + 1, highestNum + 1);
}

export function getMatches() {
  const rawList = readList(STORAGE_KEYS.MATCHES);
  const perTourneyCounter = {};

  return rawList.map((m) => {
    const tKey = m?.tournamentId || "__standalone__";
    perTourneyCounter[tKey] = (perTourneyCounter[tKey] || 0) + 1;
    const num = Number(m?.matchNumber ?? m?.matchNo ?? 0) || perTourneyCounter[tKey];
    return {
      ...m,
      matchNumber: num,
      matchLabel: m?.matchLabel || `Match ${num}`
    };
  });
}

export function saveMatchFixture(input = {}) {
  const matches = getMatches();
  const existingMatchObj = input.id
    ? matches.find((m) => m.id === input.id) || null
    : null;

  const tournament = input.tournamentId
    ? getTournaments().find((t) => t.id === input.tournamentId)
    : null;

  const format =
    tournament?.format ||
    (input.format === MATCH_FORMATS.TEST
      ? MATCH_FORMATS.TEST
      : MATCH_FORMATS.ONE_DAY);

  const ballsPerOver = Math.max(1, Number(input.ballsPerOver || 6));
  const overs = Math.max(
    1,
    Number(input.overs || (format === MATCH_FORMATS.TEST ? 90 : 6))
  );
  const playersPerSide = Math.max(2, Number(input.playersPerSide || 11));

  const teamAId = input.teamAId || "";
  const teamBId = input.teamBId || "";

  const firstInnings = createEmptyInnings(1, teamAId, teamBId, false);
  const matchNumber = resolveNextMatchNumber(input, matches, existingMatchObj);
  const resolvedTournamentId = tournament?.id || input.tournamentId || "";
  const resolvedMatchId =
    existingMatchObj?.id ||
    String(input.id || "").trim() ||
    buildSimpleMatchId(resolvedTournamentId, matchNumber, matches);

  const match = {
    id: resolvedMatchId,
    matchId: resolvedMatchId,
    matchNumber,
    matchLabel: `Match ${matchNumber}`,
    tournamentId: resolvedTournamentId,
    tournamentName:
      tournament?.name || input.tournamentName || "Standalone Match",
    season: tournament?.season || input.season || "2026",
    matchCategory:
      input.matchCategory === "other" ? "other" : "points_table",
    groupName: String(input.groupName || "").trim(),
    matchTitle: String(input.matchTitle || "Match").trim(),
    format,
    teamAId,
    teamBId,
    venue: String(input.venue || "").trim(),
    date: String(input.date || "").trim(),
    time: String(input.time || "").trim(),
    overs,
    ballsPerOver,
    countWideAsBall: Boolean(input.countWideAsBall ?? false),
    countNoBallAsBall: Boolean(input.countNoBallAsBall ?? false),
    playersPerSide,
    scorerName: String(input.scorerName || "").trim(),
    status: input.status || "scheduled",
    toss: input.toss || { wonByTeamId: "", decision: "" },
    activeInningsIndex:
      typeof input.activeInningsIndex === "number"
        ? input.activeInningsIndex
        : 0,
    innings: input.innings?.length ? input.innings : [firstInnings],
    resultText: input.resultText || "",
    winnerTeamId: input.winnerTeamId || "",
    isTied: Boolean(input.isTied ?? false),
    updatedAt: new Date().toISOString()
  };

  const exists = matches.some((m) => m.id === match.id);
  const nextMatches = exists
    ? matches.map((m) => (m.id === match.id ? match : m))
    : [match, ...matches];

  writeList(STORAGE_KEYS.MATCHES, nextMatches);
  console.log("[MATCH_SAVED_LOCAL]", {
    matchId: match.id,
    tournamentId: match.tournamentId,
    matchNumber: match.matchNumber
  });
  return match;
}

export async function deleteMatch(matchId, forcedTournamentId = "") {
  const existingMatches = getMatches();
  const targetObj =
    existingMatches.find((m) => m.id === matchId) || null;
  const trnId = String(
    forcedTournamentId || targetObj?.tournamentId || ""
  ).trim();

  writeList(
    STORAGE_KEYS.MATCHES,
    existingMatches.filter((m) => m.id !== matchId)
  );
  console.log("[MATCH_DELETED_LOCAL]", { matchId, tournamentId: trnId });

  if (db && matchId) {
    try {
      const { doc, deleteDoc, updateDoc, arrayRemove } = await import(
        "firebase/firestore"
      );
      if (trnId) {
        await deleteDoc(
          doc(db, TOURNAMENT_MATCHES_COLLECTION, trnId, "matches", matchId)
        );
        console.log("[MATCH_FIREBASE_DELETE_OK]", {
          path: `${TOURNAMENT_MATCHES_COLLECTION}/${trnId}/matches/${matchId}`
        });

        try {
          await updateDoc(doc(db, TOURNAMENTS_COLLECTION, trnId), {
            tournamentMatchIds: arrayRemove(matchId)
          });
          console.log("[TOURNAMENT_MATCH_ID_REMOVED_OK]", {
            path: `${TOURNAMENTS_COLLECTION}/${trnId}`,
            removedMatchId: matchId
          });
        } catch (tourneyErr) {
          console.warn(
            "[TOURNAMENT_MATCH_ID_REMOVE_WARN]",
            tourneyErr?.code || "",
            tourneyErr?.message || tourneyErr
          );
        }
      } else {
        console.warn("[MATCH_FIREBASE_DELETE_SKIPPED_NO_TOURNAMENT_ID]", {
          matchId
        });
      }
    } catch (err) {
      console.error("[MATCH_FIREBASE_DELETE_ERR]", {
        matchId,
        tournamentId: trnId,
        code: err?.code || "unknown",
        message: err?.message || String(err)
      });
    }
  }
}

export function applyMatchToss(matchId, wonByTeamId, decision) {
  const matches = getMatches();
  const target = matches.find((m) => m.id === matchId);
  if (!target) return null;

  const cleanDecision = decision === "bowl" ? "bowl" : "bat";
  const otherTeamId =
    wonByTeamId === target.teamAId ? target.teamBId : target.teamAId;

  const battingFirstId = cleanDecision === "bat" ? wonByTeamId : otherTeamId;
  const bowlingFirstId =
    battingFirstId === target.teamAId ? target.teamBId : target.teamAId;

  const updatedMatch = {
    ...target,
    status: "live",
    toss: { wonByTeamId, decision: cleanDecision },
    activeInningsIndex: 0,
    innings: [createEmptyInnings(1, battingFirstId, bowlingFirstId, false)],
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}
// === SECTION 05: MATCH FIXTURES & AUTO MATCH NUMBERING (Match 1, Match 2...) END ===
// #endregion

// #region SECTION 06: RECOMPUTE INNINGS, BALL RECORDING & UNDO
// === SECTION 06: RECOMPUTE INNINGS, BALL RECORDING & UNDO START ===
export function recomputeInningsState(
  innings,
  ballsPerOver,
  countWideAsBall,
  countNoBallAsBall,
  playerMap = {}
) {
  let runs = Number(innings.bonusRuns || 0);
  let wickets = 0;
  let legalBalls = 0;
  const playerStats = {};
  const outPlayerIds = new Set();

  const ensureStat = (pid) => {
    if (!pid) return null;
    if (!playerStats[pid]) {
      playerStats[pid] = {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissalText: "",
        runsConceded: 0,
        maidens: 0,
        wickets: 0,
        ballsBowled: 0
      };
    }
    return playerStats[pid];
  };

  let currentStrikerId = innings.strikerId || "";
  let currentNonStrikerId = innings.nonStrikerId || "";
  const currentBowlerId = innings.bowlerId || "";
  const ballsList = Array.isArray(innings.balls) ? innings.balls : [];

  ballsList.forEach((b, idx) => {
    const isLastBall = idx === ballsList.length - 1;
    const imp = calculateSingleBallImpact(b, {
      countWideAsBall,
      countNoBallAsBall
    });

    runs += imp.totalRuns;
    wickets += imp.wicketsInc;
    legalBalls += imp.legalBallsInc;

    const runOutVictimId = b.runOutPlayerId || b.strikerId || "";
    const sStat = ensureStat(b.strikerId);
    const bStat = ensureStat(b.bowlerId);

    if (sStat) {
      if (imp.extType !== "wd") {
        sStat.balls +=
          imp.isMagic &&
          imp.extType === "none" &&
          imp.baseBat === 0 &&
          !b.isWicket
            ? 2
            : 1;
      }
      if (imp.extType === "none" || imp.extType === "nb") {
        sStat.runs += imp.effBat;
        if (imp.effBat === 4) sStat.fours += 1;
        if (imp.effBat === 6) sStat.sixes += 1;
      }
    }

    if (b.isWicket) {
      const bowlerName = playerMap?.[b.bowlerId]?.name || "";
      const fielderName = playerMap?.[b.fielderId]?.name || "";

      if (imp.isRunOut) {
        const roStat = ensureStat(runOutVictimId);
        if (roStat) {
          roStat.out = true;
          roStat.dismissalText = `run out (${imp.baseBat}r)${
            imp.isNoBall ? " NB" : ""
          }`;
        }
        if (runOutVictimId) outPlayerIds.add(runOutVictimId);
      } else if (b.strikerId && sStat) {
        sStat.out = true;
        if (imp.isMagic) {
          sStat.dismissalText = "out in magic";
        } else if (b.wicketType === "Caught" && fielderName) {
          sStat.dismissalText = bowlerName
            ? `c ${fielderName} b ${bowlerName}`
            : `c ${fielderName}`;
        } else if (b.wicketType === "Stumped" && fielderName) {
          sStat.dismissalText = bowlerName
            ? `st ${fielderName} b ${bowlerName}`
            : `st ${fielderName}`;
        } else {
          sStat.dismissalText = b.wicketType || "out";
        }
        outPlayerIds.add(b.strikerId);
      }
    }

    if (b.isWicket && imp.isMagic && b.magicTargetPlayerId) {
      const mStat = ensureStat(b.magicTargetPlayerId);
      if (mStat) {
        mStat.out = true;
        mStat.dismissalText = "out in magic";
        outPlayerIds.add(b.magicTargetPlayerId);
      }
    }

    if (bStat) {
      if (imp.extType !== "bye" && imp.extType !== "lb") {
        bStat.runsConceded += imp.totalRuns;
      }
      if (imp.legalBallsInc > 0) {
        bStat.ballsBowled += imp.legalBallsInc;
      }
      if (b.isWicket && !imp.isRunOut && !imp.isNoBall) {
        bStat.wickets += imp.wicketsInc;
      }
    }

    if (isLastBall) {
      const nextStrike = computeNextStrikeAfterBall(
        b,
        imp,
        legalBalls,
        ballsPerOver,
        currentStrikerId,
        currentNonStrikerId
      );
      currentStrikerId = nextStrike.strikerId;
      currentNonStrikerId = nextStrike.nonStrikerId;
    }
  });

  const finalOutIds = Array.from(outPlayerIds);
  if (finalOutIds.includes(currentStrikerId)) currentStrikerId = "";
  if (finalOutIds.includes(currentNonStrikerId)) currentNonStrikerId = "";

  return {
    ...innings,
    runs: Math.max(0, runs),
    wickets,
    legalBalls,
    strikerId: currentStrikerId,
    nonStrikerId: currentNonStrikerId,
    bowlerId: currentBowlerId,
    playerStats,
    outPlayerIds: finalOutIds
  };
}

export function recordMatchBall(matchId, ballInput = {}) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const currentInn = match.innings[idx];
  if (!currentInn || currentInn.declared) return match;

  const bpo = Math.max(1, Number(match.ballsPerOver || 6));
  const legalCount = Number(currentInn.legalBalls || 0);
  const overIndex = Math.floor(legalCount / bpo);
  const legalBallInOver = (legalCount % bpo) + 1;

  const newBall = {
    id: uid("bl"),
    overIndex,
    legalBallInOver,
    runs: Number(ballInput.runs || 0),
    extrasType: ballInput.extrasType || "none",
    extrasRuns: Number(ballInput.extrasRuns || 0),
    isNoBall: Boolean(ballInput.isNoBall || ballInput.extrasType === "nb"),
    isWicket: Boolean(ballInput.isWicket),
    isRunOut: Boolean(ballInput.isRunOut || ballInput.wicketType === "Run Out"),
    wicketType: ballInput.wicketType || "",
    fielderId: ballInput.fielderId || "",
    runOutPlayerId: ballInput.runOutPlayerId || "",
    runOutRunNumber: Number(ballInput.runOutRunNumber || 0),
    isMagicBall: Boolean(ballInput.isMagicBall),
    magicTargetPlayerId: ballInput.magicTargetPlayerId || "",
    isDeclare: Boolean(ballInput.isDeclare),
    ranBetweenWickets: Boolean(ballInput.ranBetweenWickets),
    strikerId: ballInput.strikerId || currentInn.strikerId || "",
    nonStrikerId: ballInput.nonStrikerId || currentInn.nonStrikerId || "",
    beforeBallStrikerId: currentInn.strikerId || "",
    beforeBallNonStrikerId: currentInn.nonStrikerId || "",
    bowlerId: ballInput.bowlerId || currentInn.bowlerId || "",
    timestamp: new Date().toISOString()
  };

  const recomputedInn = recomputeInningsState(
    { ...currentInn, balls: [...(currentInn.balls || []), newBall] },
    bpo,
    Boolean(match.countWideAsBall),
    Boolean(match.countNoBallAsBall)
  );

  const updatedMatch = {
    ...match,
    innings: match.innings.map((item, i) => (i === idx ? recomputedInn : item)),
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}

export function undoLastMatchBall(matchId) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const currentInn = match.innings[idx];
  if (!currentInn || !(currentInn.balls || []).length) return match;

  const lastBall = currentInn.balls[currentInn.balls.length - 1];
  const remainingBalls = currentInn.balls.slice(0, -1);

  const recomputedInn = recomputeInningsState(
    {
      ...currentInn,
      declared: false,
      declaredRuns: null,
      balls: remainingBalls,
      strikerId: lastBall?.beforeBallStrikerId || currentInn.strikerId || "",
      nonStrikerId:
        lastBall?.beforeBallNonStrikerId || currentInn.nonStrikerId || ""
    },
    Math.max(1, Number(match.ballsPerOver || 6)),
    Boolean(match.countWideAsBall),
    Boolean(match.countNoBallAsBall)
  );

  const restoredInn = {
    ...recomputedInn,
    strikerId: lastBall?.beforeBallStrikerId || recomputedInn.strikerId || "",
    nonStrikerId:
      lastBall?.beforeBallNonStrikerId || recomputedInn.nonStrikerId || ""
  };

  const updatedMatch = {
    ...match,
    status: "live",
    innings: match.innings.map((item, i) => (i === idx ? restoredInn : item)),
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}
// === SECTION 06: RECOMPUTE INNINGS, BALL RECORDING & UNDO END ===
// #endregion

// #region SECTION 07: BONUS RUNS, SUPER OVER & INNINGS FLOW
// === SECTION 07: BONUS RUNS, SUPER OVER & INNINGS FLOW START ===
export function applyBonusRuns(matchId, signedDelta) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const currentInn = match.innings[idx];
  if (!currentInn) return match;

  const recomputedInn = recomputeInningsState(
    {
      ...currentInn,
      bonusRuns: Number(currentInn.bonusRuns || 0) + Number(signedDelta || 0)
    },
    Math.max(1, Number(match.ballsPerOver || 6)),
    Boolean(match.countWideAsBall),
    Boolean(match.countNoBallAsBall)
  );

  const updatedMatch = {
    ...match,
    innings: match.innings.map((inn, i) => (i === idx ? recomputedInn : inn)),
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}

export function startSuperOverInnings(matchId, forcedBatId = "", forcedBowlId = "") {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const curr = match.innings[idx];
  if (!curr) return match;

  const batId = forcedBatId || curr.bowlingTeamId || match.teamBId;
  const bowlId =
    forcedBowlId || (batId === match.teamAId ? match.teamBId : match.teamAId);

  const superOverInn = createEmptyInnings(
    (match.innings?.length || 0) + 1,
    batId,
    bowlId,
    true
  );

  const nextInningsArr = [...(match.innings || []), superOverInn];
  const updatedMatch = {
    ...match,
    status: "live",
    winnerTeamId: "",
    isTied: false,
    overs: 1,
    activeInningsIndex: nextInningsArr.length - 1,
    innings: nextInningsArr,
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}

export function declareMatchInnings(matchId) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const currentInn = match.innings[idx];
  if (!currentInn) return match;

  const updatedMatch = {
    ...match,
    innings: match.innings.map((item, i) =>
      i === idx
        ? { ...item, declared: true, declaredRuns: Number(item.runs || 0) }
        : item
    ),
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}

export function startNextInnings(matchId) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const maxInnings = match.format === MATCH_FORMATS.TEST ? 4 : 2;
  const currentIdx = match.activeInningsIndex || 0;
  const nextNumber = currentIdx + 2;

  if (nextNumber > maxInnings) {
    const completed = {
      ...match,
      status: "completed",
      updatedAt: new Date().toISOString()
    };
    writeList(
      STORAGE_KEYS.MATCHES,
      matches.map((m) => (m.id === matchId ? completed : m))
    );
    return completed;
  }

  const prevInn = match.innings[currentIdx];
  const nextBattingId = prevInn?.bowlingTeamId || match.teamBId;
  const nextBowlingId = prevInn?.battingTeamId || match.teamAId;
  const nextInn = createEmptyInnings(
    nextNumber,
    nextBattingId,
    nextBowlingId,
    false
  );

  const updatedMatch = {
    ...match,
    status: "live",
    activeInningsIndex: match.innings.length,
    innings: [...match.innings, nextInn],
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}

export function setActiveBattersAndBowler(
  matchId,
  { strikerId, nonStrikerId, bowlerId }
) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const currentInn = match.innings[idx];
  if (!currentInn) return match;

  const outSet = new Set(currentInn.outPlayerIds || []);
  const safeStriker =
    strikerId !== undefined
      ? outSet.has(strikerId)
        ? ""
        : strikerId
      : currentInn.strikerId;
  const safeNonStriker =
    nonStrikerId !== undefined
      ? outSet.has(nonStrikerId)
        ? ""
        : nonStrikerId
      : currentInn.nonStrikerId;

  const updatedMatch = {
    ...match,
    innings: match.innings.map((item, i) =>
      i === idx
        ? {
            ...item,
            strikerId: safeStriker,
            nonStrikerId: safeNonStriker,
            bowlerId: bowlerId !== undefined ? bowlerId : item.bowlerId
          }
        : item
    ),
    updatedAt: new Date().toISOString()
  };

  writeList(
    STORAGE_KEYS.MATCHES,
    matches.map((m) => (m.id === matchId ? updatedMatch : m))
  );
  return updatedMatch;
}

export function swapOnFieldStrikers(matchId) {
  const matches = getMatches();
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  const idx = match.activeInningsIndex || 0;
  const currentInn = match.innings[idx];
  if (!currentInn) return match;

  return setActiveBattersAndBowler(matchId, {
    strikerId: currentInn.nonStrikerId,
    nonStrikerId: currentInn.strikerId,
    bowlerId: currentInn.bowlerId
  });
}
// === SECTION 07: BONUS RUNS, SUPER OVER & INNINGS FLOW END ===
// #endregion

// #region SECTION 08: GROUP POINTS TABLE & NRR ENGINE
// === SECTION 08: GROUP POINTS TABLE & NRR ENGINE START ===
function ballsToDecimalOvers(legalBalls, ballsPerOver = 6) {
  const bpo = Math.max(1, Number(ballsPerOver || 6));
  return Math.max(0, Number(legalBalls || 0)) / bpo;
}

export function computeGroupPointsTable(tournament, matches, teams) {
  if (!tournament) return {};

  const groups = Array.isArray(tournament.groups) ? tournament.groups : [];
  const teamMap = Object.fromEntries((teams || []).map((t) => [t.id, t]));
  const resultByGroup = {};

  groups.forEach((groupName) => {
    const grpCfg = tournament.groupPointsConfig?.[groupName] || {};
    const ptsWin = Number(
      grpCfg.winPoints ?? tournament.pointsConfig?.win ?? 2
    );
    const ptsTie = Number(
      grpCfg.tiePoints ?? tournament.pointsConfig?.tie ?? 1
    );
    const ptsNr = Number(tournament.pointsConfig?.noResult ?? 1);
    const ptsLoss = Number(
      grpCfg.lossPoints ?? tournament.pointsConfig?.loss ?? 0
    );

    const groupTeamIds = Array.isArray(tournament.groupTeams?.[groupName])
      ? tournament.groupTeams[groupName]
      : [];

    const tableRows = {};
    groupTeamIds.forEach((tid) => {
      const tm = teamMap[tid];
      tableRows[tid] = {
        teamId: tid,
        teamName: tm?.name || "Team",
        shortName: tm?.shortName || tm?.teamCode || "",
        logoUrl: tm?.logoUrl || "",
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        noResult: 0,
        points: 0,
        runsFor: 0,
        ballsFaced: 0,
        runsAgainst: 0,
        ballsBowled: 0,
        nrr: 0
      };
    });

    const groupCompletedMatches = (matches || []).filter(
      (m) =>
        m.tournamentId === tournament.id &&
        m.groupName === groupName &&
        m.status === "completed"
    );

    groupCompletedMatches.forEach((m) => {
      const rowA = tableRows[m.teamAId];
      const rowB = tableRows[m.teamBId];
      if (!rowA && !rowB) return;

      const bpo = Math.max(1, Number(m.ballsPerOver || 6));
      const maxLegalBalls = Math.max(1, Number(m.overs || 6)) * bpo;

      const teamRuns = { [m.teamAId]: 0, [m.teamBId]: 0 };
      const teamBalls = { [m.teamAId]: 0, [m.teamBId]: 0 };

      (m.innings || []).forEach((inn) => {
        if (!inn?.battingTeamId) return;
        teamRuns[inn.battingTeamId] =
          (teamRuns[inn.battingTeamId] || 0) + Number(inn.runs || 0);
        const effectiveBalls =
          Number(inn.wickets || 0) >= Number(m.playersPerSide || 11) - 1
            ? maxLegalBalls
            : Number(inn.legalBalls || 0);
        teamBalls[inn.battingTeamId] =
          (teamBalls[inn.battingTeamId] || 0) + effectiveBalls;
      });

      if (rowA) {
        rowA.played += 1;
        rowA.runsFor += teamRuns[m.teamAId] || 0;
        rowA.ballsFaced += teamBalls[m.teamAId] || 0;
        rowA.runsAgainst += teamRuns[m.teamBId] || 0;
        rowA.ballsBowled += teamBalls[m.teamBId] || 0;
      }

      if (rowB) {
        rowB.played += 1;
        rowB.runsFor += teamRuns[m.teamBId] || 0;
        rowB.ballsFaced += teamBalls[m.teamBId] || 0;
        rowB.runsAgainst += teamRuns[m.teamAId] || 0;
        rowB.ballsBowled += teamBalls[m.teamAId] || 0;
      }

      if (!m.winnerTeamId) {
        if (rowA) {
          rowA.tied += 1;
          rowA.points += ptsTie;
        }
        if (rowB) {
          rowB.tied += 1;
          rowB.points += ptsTie;
        }
      } else if (m.winnerTeamId === m.teamAId) {
        if (rowA) {
          rowA.won += 1;
          rowA.points += ptsWin;
        }
        if (rowB) {
          rowB.lost += 1;
          rowB.points += ptsLoss;
        }
      } else if (m.winnerTeamId === m.teamBId) {
        if (rowB) {
          rowB.won += 1;
          rowB.points += ptsWin;
        }
        if (rowA) {
          rowA.lost += 1;
          rowA.points += ptsLoss;
        }
      } else {
        if (rowA) {
          rowA.noResult += 1;
          rowA.points += ptsNr;
        }
        if (rowB) {
          rowB.noResult += 1;
          rowB.points += ptsNr;
        }
      }

      [rowA, rowB].forEach((r) => {
        if (!r) return;
        const ovFor = ballsToDecimalOvers(r.ballsFaced, bpo);
        const ovAgainst = ballsToDecimalOvers(r.ballsBowled, bpo);
        const rrFor = ovFor > 0 ? r.runsFor / ovFor : 0;
        const rrAgainst = ovAgainst > 0 ? r.runsAgainst / ovAgainst : 0;
        r.nrr = Number((rrFor - rrAgainst).toFixed(3));
      });
    });

    resultByGroup[groupName] = Object.values(tableRows).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.nrr !== a.nrr) return b.nrr - a.nrr;
      return b.runsFor - a.runsFor;
    });
  });

  return resultByGroup;
}
// === SECTION 08: GROUP POINTS TABLE & NRR ENGINE END ===
// #endregion

// #region SECTION 09: TOURNAMENT PLAYER STATS
// === SECTION 09: TOURNAMENT PLAYER STATS START ===
export function computeTournamentStats(tournamentId, matches, players) {
  const trnMatches = (matches || []).filter(
    (m) => m.tournamentId === tournamentId
  );
  const playerMap = Object.fromEntries((players || []).map((p) => [p.id, p]));
  const statsByPlayer = {};

  trnMatches.forEach((m) => {
    (m.innings || []).forEach((inn) => {
      Object.entries(inn.playerStats || {}).forEach(([pid, st]) => {
        if (!statsByPlayer[pid]) {
          statsByPlayer[pid] = {
            playerId: pid,
            playerName: playerMap[pid]?.name || pid,
            playerCode: playerMap[pid]?.playerCode || "",
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            highestScore: 0,
            wickets: 0,
            runsConceded: 0
          };
        }
        const entry = statsByPlayer[pid];
        const r = Number(st.runs || 0);
        entry.runs += r;
        entry.balls += Number(st.balls || 0);
        entry.fours += Number(st.fours || 0);
        entry.sixes += Number(st.sixes || 0);
        if (r > entry.highestScore) entry.highestScore = r;
        entry.wickets += Number(st.wickets || 0);
        entry.runsConceded += Number(st.runsConceded || 0);
      });
    });
  });

  const allRows = Object.values(statsByPlayer);
  const topBatters = [...allRows]
    .filter((x) => x.runs > 0 || x.balls > 0)
    .sort((a, b) => b.runs - a.runs || b.sixes - a.sixes);

  const topBowlers = [...allRows]
    .filter((x) => x.wickets > 0 || x.runsConceded > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);

  return { topBatters, topBowlers };
}
// === SECTION 09: TOURNAMENT PLAYER STATS END ===
// #endregion

// #region SECTION 10: CLUB REUSE SEARCH & CLOUD BUNDLE HYDRATION
// === SECTION 10: CLUB REUSE SEARCH & CLOUD BUNDLE HYDRATION START ===
export function searchReusableTeams({
  club = "",
  query = "",
  excludeTeamIds = []
} = {}) {
  const cleanClub = String(club || "").trim();
  const cleanQuery = String(query || "").trim().toLowerCase();
  const excluded = new Set(Array.isArray(excludeTeamIds) ? excludeTeamIds : []);

  return getTeams().filter((tm) => {
    if (!tm || excluded.has(tm.id)) return false;
    const tmClub = String(tm.clubId || tm.club || "").trim();
    const clubMatch = !cleanClub || matchesClubIdentifier(tmClub, cleanClub);
    if (!clubMatch) return false;

    if (!cleanQuery) return true;
    const hay = `${tm.name || ""} ${tm.shortName || ""} ${tm.teamCode || ""} ${
      tm.place || ""
    } ${tm.club || ""} ${tm.clubId || ""}`.toLowerCase();
    return hay.includes(cleanQuery);
  });
}

export function searchReusablePlayers({
  club = "",
  query = "",
  excludePlayerIds = []
} = {}) {
  const cleanClub = String(club || "").trim();
  const cleanQuery = String(query || "").trim().toLowerCase();
  const excluded = new Set(
    Array.isArray(excludePlayerIds) ? excludePlayerIds : []
  );

  return getPlayers().filter((pl) => {
    if (!pl || excluded.has(pl.id)) return false;
    const plClub = String(pl.clubId || pl.club || "").trim();
    const clubMatch =
      !cleanClub || !plClub || matchesClubIdentifier(plClub, cleanClub);
    if (!clubMatch) return false;

    if (!cleanQuery) return true;
    const hay = `${pl.name || ""} ${pl.playerCode || ""} ${pl.mobile || ""} ${
      pl.role || ""
    }`.toLowerCase();
    return hay.includes(cleanQuery);
  });
}

export function applyCloudBundleToLocal({
  tournaments = [],
  teams = [],
  players = []
} = {}) {
  const mergeList = (localArr = [], incomingArr = []) => {
    const map = new Map();
    localArr.forEach((item) => {
      if (item && item.id) map.set(item.id, item);
    });
    incomingArr.forEach((item) => {
      if (item && item.id) {
        const prev = map.get(item.id);
        map.set(item.id, { ...prev, ...item });
      }
    });
    return Array.from(map.values());
  };

  if (Array.isArray(tournaments) && tournaments.length > 0) {
    writeList(
      STORAGE_KEYS.TOURNAMENTS,
      mergeList(getTournaments(), tournaments)
    );
  }
  if (Array.isArray(teams) && teams.length > 0) {
    writeList(STORAGE_KEYS.TEAMS, mergeList(getTeams(), teams));
  }
  if (Array.isArray(players) && players.length > 0) {
    writeList(STORAGE_KEYS.PLAYERS, mergeList(getPlayers(), players));
  }

  return {
    tournaments: getTournaments(),
    teams: getTeams(),
    players: getPlayers()
  };
}
// === SECTION 10: CLUB REUSE SEARCH & CLOUD BUNDLE HYDRATION END ===
// #endregion
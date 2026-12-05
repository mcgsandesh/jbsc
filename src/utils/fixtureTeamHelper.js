// src/utils/fixtureTeamHelper.js
import React from "react";
import { db } from "../config/firebase";

// #region SECTION 01: MASTER_TEAMS CACHE & FIRESTORE LOADER
// === SECTION 01: MASTER_TEAMS CACHE & FIRESTORE LOADER START ===
const MASTER_TEAMS_CACHE_KEY = "jbsc_master_teams_cache_v1";

export function getCachedMasterTeams() {
  try {
    const raw = localStorage.getItem(MASTER_TEAMS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    return Array.isArray(parsed?.list) ? parsed.list : [];
  } catch {
    return [];
  }
}

export function saveCachedMasterTeams(list = []) {
  try {
    localStorage.setItem(
      MASTER_TEAMS_CACHE_KEY,
      JSON.stringify({ updatedAt: Date.now(), list })
    );
  } catch {
    // ignore storage errors
  }
}

export async function fetchMasterTeamsFromCloud() {
  if (!db) return null;
  try {
    const { collection, getDocs } = await import("firebase/firestore");
    const snap = await getDocs(collection(db, "master_teams"));
    const list = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      list.push({
        docId: d.id,
        id: data.teamId || data.id || d.id,
        ...data
      });
    });
    if (list.length > 0) {
      saveCachedMasterTeams(list);
    }
    return list;
  } catch {
    return null;
  }
}
// === SECTION 01: MASTER_TEAMS CACHE & FIRESTORE LOADER END ===
// #endregion

// #region SECTION 02: TEAM LOOKUP, NAME & LOGO BADGE HELPERS
// === SECTION 02: TEAM LOOKUP, NAME & LOGO BADGE HELPERS START ===
function normalizeLookupId(val = "") {
  return String(val || "").trim().toUpperCase();
}

export function resolveTeamFromMaster(teamId, masterTeams = [], localTeams = []) {
  const cleanId = String(teamId || "").trim();
  const target = normalizeLookupId(cleanId);
  if (!target) return null;

  const hasId = (t) => {
    if (!t) return false;
    const keys = [
      t.id,
      t.docId,
      t.teamId,
      t.teamCode,
      t.code,
      t.jbscTeamId
    ]
      .map(normalizeLookupId)
      .filter(Boolean);
    return keys.includes(target);
  };

  const mTeam = (masterTeams || []).find(hasId);
  const lTeam = (localTeams || []).find(hasId);

  const resolvedName = String(
    mTeam?.teamName ||
      mTeam?.name ||
      mTeam?.fullName ||
      mTeam?.title ||
      lTeam?.teamName ||
      lTeam?.name ||
      cleanId
  ).trim();

  return {
    ...(lTeam || {}),
    ...(mTeam || {}),
    id: cleanId || mTeam?.teamId || mTeam?.id || lTeam?.id,
    name: resolvedName,
    shortName: mTeam?.shortName || lTeam?.shortName || resolvedName,
    logoUrl: mTeam?.logoUrl || lTeam?.logoUrl || ""
  };
}

export function getTeamDisplayName(team, fallbackName = "", defaultLabel = "Team") {
  const looksLikeId = (val) => /^[A-Z]{2,5}[-_][A-Z0-9]{2,6}$/i.test(val);
  const candidates = [
    team?.teamName,
    team?.fullName,
    team?.name,
    team?.title,
    fallbackName,
    team?.shortName
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);

  if (candidates.length === 0) return defaultLabel;
  const realName = candidates.find((c) => !looksLikeId(c));
  return realName || candidates[0];
}

export function renderTeamLogoBadge(
  team,
  sizeClass = "w-11 h-11",
  textClass = "text-xs",
  fallbackName = ""
) {
  const displayName = getTeamDisplayName(team, fallbackName, "Team");
  if (team?.logoUrl) {
    return React.createElement("img", {
      src: team.logoUrl,
      alt: displayName,
      className: `${sizeClass} rounded-full object-contain bg-black border border-slate-700 p-0.5 shrink-0`
    });
  }

  const label = (team?.shortName || displayName || "TM")
    .slice(0, 2)
    .toUpperCase();

  return React.createElement(
    "div",
    {
      className: `${sizeClass} rounded-full bg-slate-800 text-amber-300 font-black ${textClass} flex items-center justify-center border border-slate-700 shrink-0`
    },
    label
  );
}
// === SECTION 02: TEAM LOOKUP, NAME & LOGO BADGE HELPERS END ===
// #endregion

// #region SECTION 03: MATCH SERIAL & TOURNAMENT FIXTURE DOC SYNC
// === SECTION 03: MATCH SERIAL & TOURNAMENT FIXTURE DOC SYNC START ===
export function getMatchSerialNumber(matchObj, allMatches = []) {
  if (!matchObj) return 1;
  const savedNum = Number(matchObj.matchNumber ?? matchObj.matchNo ?? 0);
  if (savedNum > 0) return savedNum;

  const sameTourney = (Array.isArray(allMatches) ? allMatches : []).filter(
    (m) => m && (m.tournamentId || "") === (matchObj.tournamentId || "")
  );
  const idx = sameTourney.findIndex((m) => m.id === matchObj.id);
  return idx >= 0 ? idx + 1 : 1;
}

export function buildCompactFixtureItem(mObj, masterTeams = [], localTeams = []) {
  const rawA = resolveTeamFromMaster(mObj.teamAId, masterTeams, localTeams);
  const rawB = resolveTeamFromMaster(mObj.teamBId, masterTeams, localTeams);
  return {
    id: mObj.id,
    matchNumber: Number(mObj.matchNumber ?? mObj.matchNo ?? 1),
    tournamentId: mObj.tournamentId || "",
    tournamentName: mObj.tournamentName || "",
    matchCategory: mObj.matchCategory || "points_table",
    groupName: mObj.groupName || "",
    matchTitle: mObj.matchTitle || "Match",
    format: mObj.format || "one_day",
    teamAId: mObj.teamAId || "",
    teamBId: mObj.teamBId || "",
    teamAName: getTeamDisplayName(rawA, mObj.teamAName, "Team 1"),
    teamBName: getTeamDisplayName(rawB, mObj.teamBName, "Team 2"),
    venue: mObj.venue || "",
    date: mObj.date || "",
    time: mObj.time || "",
    overs: Number(mObj.overs || 6),
    ballsPerOver: Number(mObj.ballsPerOver || 6),
    playersPerSide: Number(mObj.playersPerSide || 8),
    scorerName: mObj.scorerName || "",
    status: mObj.status || "scheduled"
  };
}

export async function syncFixtureIntoTournamentDoc(trnId, fixtureItem, action = "upsert") {
  const cleanTrnId = String(trnId || "").trim();
  if (!db || !cleanTrnId || !fixtureItem?.id) return;

  try {
    const { doc, getDoc, setDoc } = await import("firebase/firestore");
    const trnRef = doc(db, "tournaments", cleanTrnId);
    const snap = await getDoc(trnRef);
    const prevList = Array.isArray(snap.data()?.fixtures) ? snap.data().fixtures : [];

    let nextList;
    if (action === "delete") {
      nextList = prevList.filter((item) => item?.id !== fixtureItem.id);
    } else {
      const idx = prevList.findIndex((item) => item?.id === fixtureItem.id);
      if (idx >= 0) {
        nextList = [...prevList];
        nextList[idx] = { ...prevList[idx], ...fixtureItem };
      } else {
        nextList = [...prevList, fixtureItem];
      }
    }

    await setDoc(trnRef, { fixtures: nextList }, { merge: true });
  } catch {
    // ignore offline errors
  }
}
// === SECTION 03: MATCH SERIAL & TOURNAMENT FIXTURE DOC SYNC END ===
// #endregion
//src/utils/fixtureTeamHelper.js (Helper): master_teams cache/Firestore lookup, getTeamDisplayName, renderTeamLogoBadge, getMatchSerialNumber आणि tournaments डॉक्युमेंटमध्ये fixtures अ‍ॅरे सेव्ह/मर्ज करण्याचे हेल्पर फंक्शन्स येथे राहतील.
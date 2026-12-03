// src/services/teamMasterService.js
import { db } from "../config/firebase";
import {
  getTeams as getScoringLocalTeams,
  createTeam as createScoringLocalTeam,
  updateTeam as updateScoringLocalTeam
} from "./scoringLocalEngine";

// #region SECTION 01: CONSTANTS, NORMALIZERS & CACHE HELPERS
// === SECTION 01: CONSTANTS, NORMALIZERS & CACHE HELPERS START ===
export const MASTER_TEAMS_CACHE_KEY = "jbsc_master_teams_cache_v1";
export const MASTER_TEAMS_COLLECTION = "master_teams";

// क्लब आयडी प्रमाणित करतो (कोणताही हार्डकोड केलेला डिफॉल्ट क्लब वापरत नाही)
export function normalizeClubId(clubId = "", fallback = "") {
  return String(clubId || fallback || "").trim();
}

// डुप्लिकेट तपासण्यासाठी संघाचे नाव स्वच्छ करतो
export function normalizeTeamNameKey(name = "") {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

// Short Name तयार करतो किंवा प्रमाणित करतो
export function resolveTeamShortCode(shortName = "", name = "") {
  const cleanShort = String(shortName || "").trim().toUpperCase();
  if (cleanShort) return cleanShort.slice(0, 5);
  const cleanName = String(name || "").trim().toUpperCase();
  return cleanName.slice(0, 3) || "TM";
}

// सोपा Team ID तयार करतो: उदा. LL-T101, JBSC-T102
function buildSimpleTeamId(shortCode = "", existingTeams = []) {
  const cleanShort =
    String(shortCode || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 5) || "TM";

  const existingIds = new Set(
    (existingTeams || []).map((t) => String(t?.id || "").trim().toUpperCase())
  );

  let seq = 101 + (existingTeams || []).length;
  let candidate = `${cleanShort}-T${seq}`;
  while (existingIds.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `${cleanShort}-T${seq}`;
  }
  return candidate;
}

// localStorage मधून कॅश केलेले Master Teams वाचतो (0 Firestore Reads)
export function readMasterTeamsCache() {
  try {
    const raw = localStorage.getItem(MASTER_TEAMS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.list)) {
      return {
        list: parsed.list,
        syncedAt: Number(parsed.syncedAt || 0)
      };
    }
  } catch {}
  return null;
}

// Master Teams यादी localStorage कॅशमध्ये सेव्ह करतो
export function writeMasterTeamsCache(list = []) {
  try {
    localStorage.setItem(
      MASTER_TEAMS_CACHE_KEY,
      JSON.stringify({
        list: Array.isArray(list) ? list : [],
        syncedAt: Date.now()
      })
    );
  } catch (err) {
    console.warn("[TEAM_MASTER_CACHE_WRITE]", err);
  }
}
// === SECTION 01: CONSTANTS, NORMALIZERS & CACHE HELPERS END ===
// #endregion

// #region SECTION 02: CLUB-WISE QUERIES & DUPLICATE CHECK
// === SECTION 02: CLUB-WISE QUERIES & DUPLICATE CHECK START ===
// विशिष्ट क्लबचे सर्व संघ (डुप्लिकेट कार्ड टाळून Master Cache + Local Scoring Teams एकत्र करून) देतो
export function getClubTeams(clubId = "", { includeAllClubs = false } = {}) {
  const targetClub = normalizeClubId(clubId);
  const cached = readMasterTeamsCache()?.list || [];
  const localTeams = getScoringLocalTeams() || [];

  const mergedByClubName = new Map();
  const idToCanonicalKey = new Map();

  [...cached, ...localTeams].forEach((tm) => {
    if (!tm) return;
    const tmClub = normalizeClubId(tm.club || tm.clubId || "");
    if (
      !includeAllClubs &&
      targetClub &&
      tmClub.toLowerCase() !== targetClub.toLowerCase()
    ) {
      return;
    }

    const idKey = String(tm.id || tm.teamId || "").trim();
    const namePart = normalizeTeamNameKey(tm.name);
    if (!idKey && !namePart) return;

    const canonicalKey =
      idToCanonicalKey.get(idKey) ||
      `${tmClub.toLowerCase()}::${namePart || idKey.toLowerCase()}`;

    if (idKey) {
      idToCanonicalKey.set(idKey, canonicalKey);
    }

    const existing = mergedByClubName.get(canonicalKey);
    const resolvedId =
      existing?.id &&
      (existing.id.includes("-") || !idKey.startsWith("tm_"))
        ? existing.id
        : idKey || existing?.id || buildSimpleTeamId(tm.shortName || tm.name, []);

    mergedByClubName.set(canonicalKey, {
      ...existing,
      ...tm,
      id: resolvedId,
      teamCode: resolvedId,
      club: tmClub || existing?.club || "",
      clubId: tmClub || existing?.clubId || "",
      shortName: resolveTeamShortCode(tm.shortName, tm.name)
    });
  });

  return Array.from(mergedByClubName.values());
}

// एकाच क्लबमध्ये (फक्त त्याच clubId मध्ये) या नावाचा संघ आधीच आहे का ते तपासतो
export function findDuplicateTeamInClub(clubId = "", name = "", excludeTeamId = "") {
  const targetNameKey = normalizeTeamNameKey(name);
  if (!targetNameKey) return null;

  const clubTeams = getClubTeams(clubId);
  return (
    clubTeams.find((tm) => {
      if (excludeTeamId && String(tm.id) === String(excludeTeamId)) return false;
      return normalizeTeamNameKey(tm.name) === targetNameKey;
    }) || null
  );
}
// === SECTION 02: CLUB-WISE QUERIES & DUPLICATE CHECK END ===
// #endregion

// #region SECTION 03: UPSERT TO CLUB MASTER (AUCTION / TOURNAMENT / ADMIN)
// === SECTION 03: UPSERT TO CLUB MASTER (AUCTION / TOURNAMENT / ADMIN) START ===
// नवीन संघ तयार किंवा अपडेट करून Master (Cache + Firestore 'master_teams' + Scoring Local) मध्ये सेव्ह करतो
export async function upsertClubMasterTeam(
  clubId = "",
  teamInput = {},
  { source = "master", preventDuplicateInClub = true, syncFirestore = true } = {}
) {
  const resolvedClub = normalizeClubId(
    teamInput?.club || teamInput?.clubId || clubId
  );
  const cleanName = String(teamInput?.name || teamInput?.teamName || "").trim();

  if (!cleanName) {
    return { ok: false, reason: "MISSING_NAME", team: null };
  }

  const existingId = String(teamInput?.id || teamInput?.teamId || "").trim();
  if (preventDuplicateInClub) {
    const dup = findDuplicateTeamInClub(resolvedClub, cleanName, existingId);
    if (dup) {
      return {
        ok: false,
        reason: "DUPLICATE_IN_CLUB",
        existingTeam: dup,
        team: dup
      };
    }
  }

  const shortName = resolveTeamShortCode(teamInput?.shortName, cleanName);
  const nowIso = new Date().toISOString();
  const prevCache = readMasterTeamsCache()?.list || [];
  const allLocal = getScoringLocalTeams() || [];

  const isSameClubAndName = (item) =>
    normalizeClubId(item?.club || item?.clubId).toLowerCase() ===
      resolvedClub.toLowerCase() &&
    normalizeTeamNameKey(item?.name) === normalizeTeamNameKey(cleanName);

  const matchedCache = existingId
    ? prevCache.find((t) => String(t.id) === existingId) ||
      prevCache.find(isSameClubAndName)
    : prevCache.find(isSameClubAndName);

  const matchedLocal = existingId
    ? allLocal.find((t) => String(t.id) === existingId) ||
      allLocal.find(isSameClubAndName)
    : allLocal.find(isSameClubAndName);

  const generatedTeamId =
    existingId ||
    matchedCache?.id ||
    matchedLocal?.id ||
    buildSimpleTeamId(shortName, [...prevCache, ...allLocal]);

  // Scoring local engine मध्ये संघ तयार किंवा अपडेट करा
  let localTeam = null;
  try {
    if (matchedLocal) {
      localTeam = updateScoringLocalTeam(matchedLocal.id, {
        ...teamInput,
        id: generatedTeamId,
        teamCode: generatedTeamId,
        name: cleanName,
        shortName,
        club: resolvedClub,
        clubId: resolvedClub,
        updatedAt: nowIso
      });
    } else {
      localTeam = createScoringLocalTeam({
        ...teamInput,
        id: generatedTeamId,
        teamCode: generatedTeamId,
        name: cleanName,
        shortName,
        club: resolvedClub,
        clubId: resolvedClub,
        source
      });
    }
  } catch (err) {
    console.warn("[TEAM_MASTER_LOCAL_SAVE]", err?.message || err);
  }

  const resolvedLogo = String(
    teamInput?.logoUrl ||
      teamInput?.logo ||
      matchedCache?.logoUrl ||
      localTeam?.logoUrl ||
      ""
  ).trim();

  const masterRecord = {
    ...(matchedLocal || {}),
    ...(matchedCache || {}),
    ...(localTeam || {}),
    ...teamInput,
    id: generatedTeamId,
    teamCode: generatedTeamId,
    name: cleanName,
    shortName,
    place: String(teamInput?.place || teamInput?.city || "").trim(),
    slogan: String(teamInput?.slogan || "").trim(),
    logoUrl: resolvedLogo,
    club: resolvedClub,
    clubId: resolvedClub,
    source,
    updatedAt: nowIso
  };

  // Master Cache मध्ये लगेच सेव्ह करा (0 extra Reads) — जुन्या डुप्लिकेट की काढून टाकून
  const nextCache = prevCache.filter(
    (item) =>
      String(item.id) !== String(generatedTeamId) && !isSameClubAndName(item)
  );
  nextCache.push(masterRecord);
  writeMasterTeamsCache(nextCache);

  // Firestore 'master_teams' कलेक्शनमध्ये सेव्ह करा
  if (syncFirestore && db && masterRecord.id) {
    try {
      const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
      await setDoc(
        doc(db, MASTER_TEAMS_COLLECTION, masterRecord.id),
        {
          ...masterRecord,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      console.log("[TEAM_MASTER_FIRESTORE_SAVED]", masterRecord.id, {
        clubId: resolvedClub
      });
    } catch (err) {
      console.error("[TEAM_MASTER_FIRESTORE_SAVE_ERR]", err?.message || err);
    }
  }

  return { ok: true, team: masterRecord };
}
// === SECTION 03: UPSERT TO CLUB MASTER (AUCTION / TOURNAMENT / ADMIN) END ===
// #endregion

// #region SECTION 04: CLOUD HYDRATION FOR MASTER TEAMS (CACHE FIRST)
// === SECTION 04: CLOUD HYDRATION FOR MASTER TEAMS (CACHE FIRST) START ===
// आवश्यक तेव्हा किंवा force=true दिल्यावरच Firestore 'master_teams' मधून संघ आणतो
export async function hydrateMasterTeamsLocalFirst(
  clubId = "",
  { force = false } = {}
) {
  const cached = readMasterTeamsCache();
  if (!force && cached && cached.list.length > 0) {
    const filtered = clubId
      ? cached.list.filter(
          (t) =>
            normalizeClubId(t.club || t.clubId).toLowerCase() ===
            normalizeClubId(clubId).toLowerCase()
        )
      : cached.list;
    return { ok: true, teams: filtered, fromCache: true };
  }

  if (!db) {
    return { ok: false, teams: cached?.list || [], fromCache: true };
  }

  try {
    const { collection, getDocs } = await import("firebase/firestore");
    const snap = await getDocs(collection(db, MASTER_TEAMS_COLLECTION));
    const list = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const clubVal = normalizeClubId(d.club || d.clubId || "");
      const docId = String(d.id || docSnap.id).trim();
      list.push({
        id: docId,
        teamCode: docId,
        ...d,
        club: clubVal,
        clubId: clubVal
      });
    });

    writeMasterTeamsCache(list);

    const filtered = clubId
      ? list.filter(
          (t) =>
            normalizeClubId(t.club || t.clubId).toLowerCase() ===
            normalizeClubId(clubId).toLowerCase()
        )
      : list;

    return { ok: true, teams: filtered, fromCache: false };
  } catch (err) {
    console.warn("[TEAM_MASTER_HYDRATE_ERR]", err?.message || err);
    return { ok: false, teams: cached?.list || [], fromCache: true };
  }
}
// === SECTION 04: CLOUD HYDRATION FOR MASTER TEAMS (CACHE FIRST) END ===
// #endregion
// src/services/scoringCloudSync.js

// #region SECTION 01: STORAGE KEYS & CLUB BUNDLE HELPERS
// === SECTION 01: STORAGE KEYS & CLUB BUNDLE HELPERS START ===
const STORAGE_KEYS = {
  TOURNAMENTS: "jbsc_score_tournaments_v1",
  TEAMS: "jbsc_score_teams_v1",
  PLAYERS: "jbsc_score_players_v1",
  MATCHES: "jbsc_score_matches_v1"
};

function sanitizeClubBundleKey(clubId = "") {
  const clean = String(clubId || "").trim();
  return clean || "default_club";
}

function getHydratedFlagKey(clubId) {
  return `jbsc_club_hydrated_${sanitizeClubBundleKey(clubId)}`;
}

export function resolveClubId(userObj = null, fallbackClub = "") {
  return String(
    userObj?.clubId ||
      userObj?.mandalId ||
      userObj?.orgId ||
      userObj?.club ||
      fallbackClub ||
      ""
  ).trim();
}

function readLocalArray(key) {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalArray(key, arr) {
  if (typeof window === "undefined" || !Array.isArray(arr)) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(arr));
  } catch (err) {
    console.warn("[SCORING_CLOUD_SYNC] localStorage write warning:", err);
  }
}

function toTimestampMs(val) {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val?.toMillis === "function") return Number(val.toMillis()) || 0;
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function mergeById(localArr = [], cloudArr = []) {
  const map = new Map();
  localArr.forEach((item) => {
    if (item && item.id) map.set(item.id, item);
  });
  cloudArr.forEach((item) => {
    if (item && item.id) {
      const existing = map.get(item.id);
      const localTs = toTimestampMs(existing?.updatedAt);
      const cloudTs = toTimestampMs(item?.updatedAt);
      if (!existing || cloudTs >= localTs) {
        map.set(item.id, { ...existing, ...item });
      }
    }
  });
  return Array.from(map.values());
}
// === SECTION 01: STORAGE KEYS & CLUB BUNDLE HELPERS END ===
// #endregion

// #region SECTION 02: LOCAL-FIRST + 1-TIME CLUB FETCH (TOURNAMENTS, TEAMS, PLAYERS)
// === SECTION 02: LOCAL-FIRST + 1-TIME CLUB FETCH (TOURNAMENTS, TEAMS, PLAYERS) START ===
/**
 * आधी localStorage मध्ये डेटा तपासतो.
 * लोकल रिकामा असेल तरच (किंवा force=true म्हणजे Manual Sync असताना)
 * Firestore मधून 1-Time Fetch करून लोकलमध्ये सेव्ह करतो.
 */
export async function hydrateClubDataLocalFirst(
  firestoreDb,
  clubId = "",
  { force = false } = {}
) {
  const cleanClubId = sanitizeClubBundleKey(clubId);
  const localTournaments = readLocalArray(STORAGE_KEYS.TOURNAMENTS);
  const localTeams = readLocalArray(STORAGE_KEYS.TEAMS);
  const localPlayers = readLocalArray(STORAGE_KEYS.PLAYERS);

  const hasLocalData =
    localTournaments.length > 0 || localTeams.length > 0 || localPlayers.length > 0;

  const alreadyHydrated =
    typeof window !== "undefined" &&
    window.localStorage.getItem(getHydratedFlagKey(cleanClubId)) === "true";

  // लोकलमध्ये डेटा आधीच असेल आणि force नसेल तर 0 Firebase Reads
  if (hasLocalData && alreadyHydrated && !force) {
    return {
      ok: true,
      source: "local_cache",
      readsUsed: 0,
      tournaments: localTournaments,
      teams: localTeams,
      players: localPlayers
    };
  }

  if (!firestoreDb) {
    return {
      ok: true,
      source: "local_only",
      readsUsed: 0,
      tournaments: localTournaments,
      teams: localTeams,
      players: localPlayers
    };
  }

  try {
    const { doc, getDoc } = await import("firebase/firestore");
    const bundleRef = doc(firestoreDb, "scoring_club_bundles", cleanClubId);
    const snap = await getDoc(bundleRef);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(getHydratedFlagKey(cleanClubId), "true");
    }

    if (!snap.exists()) {
      return {
        ok: true,
        source: "cloud_empty",
        readsUsed: 1,
        tournaments: localTournaments,
        teams: localTeams,
        players: localPlayers
      };
    }

    const data = snap.data() || {};
    const mergedTournaments = mergeById(
      localTournaments,
      Array.isArray(data.tournaments) ? data.tournaments : []
    );
    const mergedTeams = mergeById(
      localTeams,
      Array.isArray(data.teams) ? data.teams : []
    );
    const mergedPlayers = mergeById(
      localPlayers,
      Array.isArray(data.players) ? data.players : []
    );

    writeLocalArray(STORAGE_KEYS.TOURNAMENTS, mergedTournaments);
    writeLocalArray(STORAGE_KEYS.TEAMS, mergedTeams);
    writeLocalArray(STORAGE_KEYS.PLAYERS, mergedPlayers);

    return {
      ok: true,
      source: force ? "manual_cloud_sync" : "one_time_cloud_hydrate",
      readsUsed: 1,
      tournaments: mergedTournaments,
      teams: mergedTeams,
      players: mergedPlayers
    };
  } catch (err) {
    if (err?.code === "permission-denied" || err?.code === "unavailable") {
      return {
        ok: true,
        source: "local_fallback",
        readsUsed: 0,
        tournaments: localTournaments,
        teams: localTeams,
        players: localPlayers
      };
    }
    console.warn("[SCORING_CLOUD_SYNC] hydrate skipped:", err?.message || err);
    return {
      ok: false,
      source: "error",
      readsUsed: 0,
      tournaments: localTournaments,
      teams: localTeams,
      players: localPlayers
    };
  }
}
// === SECTION 02: LOCAL-FIRST + 1-TIME CLUB FETCH (TOURNAMENTS, TEAMS, PLAYERS) END ===
// #endregion

// #region SECTION 03: CLUB BUNDLE WRITE (ON SAVE / MILESTONE ONLY)
// === SECTION 03: CLUB BUNDLE WRITE (ON SAVE / MILESTONE ONLY) START ===
/**
 * प्रत्येक बॉलवर न चालवता फक्त Tournament/Team/Player सेव्ह करताना
 * किंवा 1st Innings End / Match End वेळी Cloud बंडल अपडेट करतो.
 */
export async function pushClubBundleToFirebase(
  firestoreDb,
  clubId = "",
  payload = {}
) {
  if (!firestoreDb) return { ok: false, skipped: true };
  const cleanClubId = sanitizeClubBundleKey(clubId);

  try {
    const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
    const bundleRef = doc(firestoreDb, "scoring_club_bundles", cleanClubId);

    const docBody = {
      clubId: cleanClubId,
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp()
    };

    if (Array.isArray(payload.tournaments)) {
      docBody.tournaments = payload.tournaments;
    }
    if (Array.isArray(payload.teams)) {
      docBody.teams = payload.teams;
    }
    if (Array.isArray(payload.players)) {
      docBody.players = payload.players;
    }

    await setDoc(bundleRef, docBody, { merge: true });
    return { ok: true };
  } catch (err) {
    if (err?.code === "permission-denied" || err?.code === "unavailable") {
      return { ok: true, localOnly: true };
    }
    console.warn("[SCORING_CLOUD_SYNC] push skipped:", err?.message || err);
    return { ok: false, error: String(err?.message || err) };
  }
}
// === SECTION 03: CLUB BUNDLE WRITE (ON SAVE / MILESTONE ONLY) END ===
// #endregion

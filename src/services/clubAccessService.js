// src/services/clubAccessService.js
import { db } from "../config/firebase";
import { USER_ROLES } from "../config/constants";

// #region SECTION 01: CONSTANTS, LOGS & CACHE HELPERS
// === SECTION 01: CONSTANTS, LOGS & CACHE HELPERS START ===
const CLUBS_CACHE_KEY = "jbsc_scoring_clubs_cache_v1";
const ROLE_ASSIGNMENTS_KEY = "jbsc_scoring_role_assignments_v1";
const CLUBS_COLLECTION = "scoring_clubs";
const USERS_COLLECTION = "users";

// Club ID प्रमाणित करतो (कोणताही हार्डकोड केलेला डिफॉल्ट क्लब वापरत नाही)
export function normalizeClubId(clubId = "", fallback = "") {
  const clean = String(clubId || fallback || "").trim();
  return clean;
}

// localStorage मधून Clubs वाचतो (0 Firestore Reads)
export function readClubsCache() {
  try {
    const raw = localStorage.getItem(CLUBS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Clubs यादी localStorage कॅशमध्ये सेव्ह करतो
export function writeClubsCache(clubs = []) {
  try {
    localStorage.setItem(
      CLUBS_CACHE_KEY,
      JSON.stringify(Array.isArray(clubs) ? clubs : [])
    );
  } catch (err) {
    console.warn("[CLUB_CACHE_WRITE]", err);
  }
}

// कॅश नसल्यास किंवा force=true असल्यावरच 'scoring_clubs' मधून Clubs वाचतो
export async function hydrateClubsLocalFirst({ force = false } = {}) {
  const cached = readClubsCache();
  console.log("[CLUB_HYDRATE] start", { force, cachedCount: cached.length });

  if (!force && cached.length > 0) {
    console.log("[CLUB_HYDRATE] served from cache (0 reads)", cached.length);
    return { ok: true, clubs: cached, fromCache: true };
  }

  if (!db) {
    console.warn("[CLUB_HYDRATE] db missing, returning cache");
    return { ok: false, clubs: cached, fromCache: true };
  }

  try {
    const { collection, getDocs } = await import("firebase/firestore");
    const snap = await getDocs(collection(db, CLUBS_COLLECTION));
    const list = [];
    snap.forEach((d) => {
      list.push({ id: d.id, ...(d.data() || {}) });
    });
    writeClubsCache(list);
    console.log("[CLUB_HYDRATE] fetched from firestore 'scoring_clubs'", {
      count: list.length
    });
    return { ok: true, clubs: list, fromCache: false };
  } catch (err) {
    console.error("[CLUB_HYDRATE_ERR]", err?.message || err);
    return { ok: false, clubs: cached, fromCache: true };
  }
}
// === SECTION 01: CONSTANTS, LOGS & CACHE HELPERS END ===
// #endregion

// #region SECTION 02: FIRESTORE 'users' COLLECTION ROLE LOOKUP
// === SECTION 02: FIRESTORE 'users' COLLECTION ROLE LOOKUP START ===
// Firestore 'users' कलेक्शनमधून युझरचा role (आणि clubId) वाचतो
export async function fetchUserRoleFromUsersCollection(email = "", uid = "") {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanUid = String(uid || "").trim();
  console.log("[USER_ROLE_LOOKUP] start", { cleanEmail, cleanUid });

  if (!db || (!cleanEmail && !cleanUid)) {
    console.warn("[USER_ROLE_LOOKUP] missing db or email/uid");
    return null;
  }

  try {
    const { collection, query, where, getDocs, doc, getDoc } = await import(
      "firebase/firestore"
    );

    if (cleanUid) {
      const uidSnap = await getDoc(doc(db, USERS_COLLECTION, cleanUid));
      if (uidSnap.exists()) {
        const data = uidSnap.data() || {};
        console.log("[USER_ROLE_LOOKUP] found by uid", {
          id: uidSnap.id,
          role: data.role
        });
        return { id: uidSnap.id, ...data };
      }
    }

    if (cleanEmail) {
      const q = query(
        collection(db, USERS_COLLECTION),
        where("email", "==", cleanEmail)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const first = snap.docs[0];
        const data = first.data() || {};
        console.log("[USER_ROLE_LOOKUP] found by email", {
          id: first.id,
          role: data.role
        });
        return { id: first.id, ...data };
      }
    }

    console.log("[USER_ROLE_LOOKUP] no matching doc in 'users'");
    return null;
  } catch (err) {
    console.error("[USER_ROLE_LOOKUP_ERR]", err?.message || err);
    return null;
  }
}
// === SECTION 02: FIRESTORE 'users' COLLECTION ROLE LOOKUP END ===
// #endregion

// #region SECTION 03: CLUB CRUD (SUPERADMIN ONLY)
// === SECTION 03: CLUB CRUD (SUPERADMIN ONLY) START ===
// सोपा Club ID तयार करतो: उदा. JBSC-C101, JBSS-C102
function buildSimpleClubId(shortCode = "", existingClubs = []) {
  const cleanShort =
    String(shortCode || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "") || "CLB";

  const existingIds = new Set(
    (existingClubs || []).map((c) => String(c?.id || "").trim().toUpperCase())
  );

  let seq = 101 + (existingClubs || []).length;
  let candidate = `${cleanShort}-C${seq}`;
  while (existingIds.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `${cleanShort}-C${seq}`;
  }
  return candidate;
}

// नवीन Club तयार करतो (फक्त SuperAdmin)
export async function createClubBySuperAdmin(isSuperAdmin, clubInput = {}) {
  console.log("[CREATE_CLUB] attempt", { isSuperAdmin, clubInput });
  if (!isSuperAdmin) {
    console.warn("[CREATE_CLUB] blocked: not superadmin");
    return { ok: false, reason: "ONLY_SUPERADMIN_CAN_CREATE_CLUB" };
  }

  const name = String(clubInput?.name || "").trim();
  if (!name) return { ok: false, reason: "MISSING_CLUB_NAME" };

  const currentCache = readClubsCache();
  const shortName = String(
    clubInput?.shortName ||
      name
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 4)
  )
    .trim()
    .toUpperCase();

  const id = String(
    clubInput?.id || buildSimpleClubId(shortName, currentCache)
  ).trim();

  const newClub = {
    id,
    name,
    shortName,
    city: String(clubInput?.city || "").trim(),
    estabYear: String(clubInput?.estabYear || "").trim(),
    logoUrl: String(clubInput?.logoUrl || "").trim(),
    active: true,
    createdAt: new Date().toISOString()
  };

  const next = [...currentCache.filter((c) => c.id !== id), newClub];
  writeClubsCache(next);

  if (db) {
    try {
      const { doc, setDoc } = await import("firebase/firestore");
      await setDoc(doc(db, CLUBS_COLLECTION, id), newClub, { merge: true });
      console.log("[CREATE_CLUB] saved to firestore 'scoring_clubs'", id);
    } catch (err) {
      console.error("[CREATE_CLUB_FIRESTORE_ERR]", err?.message || err);
    }
  }

  return { ok: true, club: newClub, clubs: next };
}

// विद्यमान Club माहिती अपडेट करतो (फक्त SuperAdmin)
export async function updateClubBySuperAdmin(isSuperAdmin, clubId, patch = {}) {
  console.log("[UPDATE_CLUB] attempt", { isSuperAdmin, clubId });
  if (!isSuperAdmin) return { ok: false, reason: "ONLY_SUPERADMIN_CAN_EDIT_CLUB" };

  const targetId = String(clubId || "").trim();
  if (!targetId) return { ok: false, reason: "MISSING_CLUB_ID" };

  const current = readClubsCache();
  const existing = current.find((c) => c.id === targetId) || { id: targetId };
  const updatedClub = {
    ...existing,
    ...patch,
    id: targetId,
    updatedAt: new Date().toISOString()
  };

  const next = current.map((c) => (c.id === targetId ? updatedClub : c));
  writeClubsCache(next);

  if (db) {
    try {
      const { doc, setDoc } = await import("firebase/firestore");
      await setDoc(doc(db, CLUBS_COLLECTION, targetId), updatedClub, {
        merge: true
      });
      console.log("[UPDATE_CLUB] saved to firestore", targetId);
    } catch (err) {
      console.error("[UPDATE_CLUB_FIRESTORE_ERR]", err?.message || err);
    }
  }

  return { ok: true, club: updatedClub, clubs: next };
}

// Club कॅश व Firestore मधून हटवतो (फक्त SuperAdmin)
export async function deleteClubBySuperAdmin(isSuperAdmin, clubId) {
  console.log("[DELETE_CLUB] attempt", { isSuperAdmin, clubId });
  if (!isSuperAdmin) return { ok: false, reason: "ONLY_SUPERADMIN_CAN_DELETE_CLUB" };

  const targetId = String(clubId || "").trim();
  const next = readClubsCache().filter((c) => c.id !== targetId);
  writeClubsCache(next);

  if (db) {
    try {
      const { doc, deleteDoc } = await import("firebase/firestore");
      await deleteDoc(doc(db, CLUBS_COLLECTION, targetId));
      console.log("[DELETE_CLUB] deleted from firestore", targetId);
    } catch (err) {
      console.error("[DELETE_CLUB_FIRESTORE_ERR]", err?.message || err);
    }
  }

  return { ok: true, clubs: next };
}
// === SECTION 03: CLUB CRUD (SUPERADMIN ONLY) END ===
// #endregion

// #region SECTION 04: ROLE ASSIGNMENTS & PERMISSIONS
// === SECTION 04: ROLE ASSIGNMENTS & PERMISSIONS START ===
export function readScoringRoleAssignments() {
  try {
    const raw = localStorage.getItem(ROLE_ASSIGNMENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeScoringRoleAssignments(list = []) {
  try {
    localStorage.setItem(
      ROLE_ASSIGNMENTS_KEY,
      JSON.stringify(Array.isArray(list) ? list : [])
    );
  } catch (err) {
    console.warn("[ROLE_ASSIGNMENTS_WRITE]", err);
  }
}

export function assignClubUserByEmail({
  isSuperAdmin = false,
  isClubAdmin = false,
  actorClubId = "",
  email = "",
  role = USER_ROLES.SCORER,
  clubId = "",
  tournamentIds = []
}) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { ok: false, reason: "INVALID_EMAIL" };
  }

  const targetClub = normalizeClubId(clubId);
  const requestedRole =
    role === USER_ROLES.CLUB_ADMIN ? USER_ROLES.CLUB_ADMIN : USER_ROLES.SCORER;

  if (!isSuperAdmin) {
    if (
      !isClubAdmin ||
      requestedRole !== USER_ROLES.SCORER ||
      normalizeClubId(actorClubId).toLowerCase() !== targetClub.toLowerCase()
    ) {
      return { ok: false, reason: "FORBIDDEN_ROLE_ASSIGNMENT" };
    }
  }

  const entry = {
    email: cleanEmail,
    role: requestedRole,
    clubId: targetClub,
    tournamentIds:
      requestedRole === USER_ROLES.SCORER && Array.isArray(tournamentIds)
        ? tournamentIds.map((t) => String(t).trim()).filter(Boolean)
        : [],
    updatedAt: new Date().toISOString()
  };

  const remaining = readScoringRoleAssignments().filter(
    (item) =>
      !(
        String(item.email || "").toLowerCase() === cleanEmail &&
        normalizeClubId(item.clubId).toLowerCase() === targetClub.toLowerCase()
      )
  );

  const next = [...remaining, entry];
  writeScoringRoleAssignments(next);
  return { ok: true, assignment: entry, assignments: next };
}

export function removeClubUserByEmail({
  isSuperAdmin = false,
  isClubAdmin = false,
  actorClubId = "",
  email = "",
  clubId = ""
}) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const targetClub = normalizeClubId(clubId);

  if (
    !isSuperAdmin &&
    !(
      isClubAdmin &&
      normalizeClubId(actorClubId).toLowerCase() === targetClub.toLowerCase()
    )
  ) {
    return { ok: false, reason: "FORBIDDEN" };
  }

  const next = readScoringRoleAssignments().filter(
    (item) =>
      !(
        String(item.email || "").toLowerCase() === cleanEmail &&
        normalizeClubId(item.clubId).toLowerCase() === targetClub.toLowerCase()
      )
  );
  writeScoringRoleAssignments(next);
  return { ok: true, assignments: next };
}

export function resolveScoringPermissions({
  isSuperAdmin = false,
  firestoreRole = "",
  userEmail = "",
  activeClubId = "",
  targetTournamentId = ""
}) {
  const normFirestoreRole = String(firestoreRole || "").trim().toLowerCase();
  const effectiveSuper =
    Boolean(isSuperAdmin) || normFirestoreRole === USER_ROLES.SUPERADMIN;

  console.log("[RESOLVE_SCORING_PERMS]", {
    isSuperAdmin,
    firestoreRole,
    effectiveSuper,
    userEmail,
    activeClubId
  });

  if (effectiveSuper) {
    return {
      role: USER_ROLES.SUPERADMIN,
      assignedClubId: "",
      assignedTournamentIds: [],
      canRegisterClub: true,
      canAssignClubAdmin: true,
      canAssignScorer: true,
      canCreateTournament: true,
      canCreateMatch: true,
      canScoreMatch: true
    };
  }

  const emailLower = String(userEmail || "").trim().toLowerCase();
  const matched = readScoringRoleAssignments().find(
    (a) => String(a.email || "").toLowerCase() === emailLower
  );

  const role =
    matched?.role ||
    (normFirestoreRole === USER_ROLES.CLUB_ADMIN
      ? USER_ROLES.CLUB_ADMIN
      : normFirestoreRole === USER_ROLES.SCORER
      ? USER_ROLES.SCORER
      : "");

  const assignedClubId = matched?.clubId ? normalizeClubId(matched.clubId) : "";
  const assignedTournamentIds = Array.isArray(matched?.tournamentIds)
    ? matched.tournamentIds
    : [];

  const sameClub =
    !assignedClubId ||
    normalizeClubId(activeClubId).toLowerCase() === assignedClubId.toLowerCase();

  const tournamentAllowed =
    assignedTournamentIds.length === 0 ||
    !targetTournamentId ||
    assignedTournamentIds.includes(String(targetTournamentId).trim());

  if (role === USER_ROLES.CLUB_ADMIN) {
    return {
      role: USER_ROLES.CLUB_ADMIN,
      assignedClubId,
      assignedTournamentIds,
      canRegisterClub: false,
      canAssignClubAdmin: false,
      canAssignScorer: sameClub,
      canCreateTournament: sameClub,
      canCreateMatch: sameClub,
      canScoreMatch: sameClub
    };
  }

  if (role === USER_ROLES.SCORER) {
    return {
      role: USER_ROLES.SCORER,
      assignedClubId,
      assignedTournamentIds,
      canRegisterClub: false,
      canAssignClubAdmin: false,
      canAssignScorer: false,
      canCreateTournament: false,
      canCreateMatch: sameClub && tournamentAllowed,
      canScoreMatch: sameClub && tournamentAllowed
    };
  }

  return {
    role: "none",
    assignedClubId,
    assignedTournamentIds,
    canRegisterClub: false,
    canAssignClubAdmin: false,
    canAssignScorer: false,
    canCreateTournament: false,
    canCreateMatch: false,
    canScoreMatch: false
  };
}

export function mergePlayerDataByClub(
  existingPlayer = {},
  clubId = "",
  clubPatch = {}
) {
  const cId = normalizeClubId(clubId);
  const clubIds = Array.from(
    new Set(
      [
        ...(Array.isArray(existingPlayer?.clubIds) ? existingPlayer.clubIds : []),
        cId
      ].filter(Boolean)
    )
  );
  const prevProfiles =
    existingPlayer?.clubProfiles && typeof existingPlayer.clubProfiles === "object"
      ? existingPlayer.clubProfiles
      : {};

  return {
    ...existingPlayer,
    clubIds,
    clubProfiles: cId
      ? {
          ...prevProfiles,
          [cId]: {
            ...(prevProfiles[cId] || {}),
            ...clubPatch,
            clubId: cId,
            updatedAt: new Date().toISOString()
          }
        }
      : prevProfiles
  };
}
// === SECTION 04: ROLE ASSIGNMENTS & PERMISSIONS END ===
// #endregion

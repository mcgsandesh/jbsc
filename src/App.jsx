// src/App.jsx
import React, { useEffect, useState } from "react";
import { HashRouter, Routes, Route, Navigate, useParams, useNavigate } from "react-router-dom";
import PublicLayout from "./layouts/PublicLayout";
import AdminLayout from "./layouts/AdminLayout";
import Home from "./modules/public/Home";
import Registration from "./modules/public/Registration";
import PublicList from "./modules/public/PublicList";
import Login from "./modules/admin/Login";
import Dashboard from "./modules/admin/Dashboard";
import Events from "./modules/admin/Events";
import Users from "./modules/admin/Users";
import ManageRegistrations from "./modules/admin/ManageRegistrations";
import FinanceModule from "./modules/admin/FinanceModule";
import Gallery from "./modules/public/Gallery";
import QrScanner from "./modules/admin/QrScanner";
import LuckyDrawAdmin from "./modules/admin/LuckyDrawAdmin";
import { requestNotificationPermission, onForegroundMessage } from "./services/fcmService";
import NotificationModule from "./modules/admin/NotificationModule";
import AuctionSetupManager from "./modules/admin/AuctionSetupManager";
import PublicAuctionScreen from "./modules/public/PublicAuctionScreen";
import TeamOwnerPortal from "./modules/public/TeamOwnerPortal";
import TournamentHubView from "./components/scoring/TournamentHubView";
import TournamentTeamsView from "./components/scoring/TournamentTeamsView";
import FixtureAndTossView from "./components/scoring/FixtureAndTossView";
import MatchScoringView from "./components/scoring/MatchScoringView";
import LiveScoreboard from "./modules/public/LiveScoreboard";
import ManagementMaster from "./components/scoring/ManagementMaster";
import PlayerProfileView from "./components/scoring/PlayerProfileView";

// #region SECTION 01: IMPORTS (SCORING ENGINE, CLOUD SYNC & ALERTS)
// === SECTION 01: IMPORTS (SCORING ENGINE, CLOUD SYNC & ALERTS) START ===
import PublicAndYoutubeLiveView from "./components/scoring/PublicAndYoutubeLiveView";
import {
  getTournaments,
  getTeams,
  getPlayers,
  getMatches,
  applyCloudBundleToLocal
} from "./services/scoringLocalEngine";
import { exportAllScoringBackupJson } from "./services/liveBroadcastAndBackup";
import { db } from "./config/firebase";
import {
  hydrateClubDataLocalFirst,
  resolveClubId
} from "./services/scoringCloudSync";
import { showSuccess, showError } from "./utils/alert";
// === SECTION 01: IMPORTS (SCORING ENGINE, CLOUD SYNC & ALERTS) END ===
// #endregion

// #region SECTION 02: SUPERADMIN ROLE CHECK & LOCAL CACHE HELPERS
// === SECTION 02: SUPERADMIN ROLE CHECK & LOCAL CACHE HELPERS START ===
const SUPERADMIN_CACHE_KEY = "jbsc_superadmin_role_cache_v1";

// localStorage मधील संभाव्य user ऑब्जेक्ट्समधून सध्याचा uid, email आणि cached role काढते
function getCurrentUserUidAndEmail() {
  let uid = "";
  let email = "";

  try {
    const keys = [
      "jbsc_user",
      "jbsc_auth_user",
      "currentUser",
      "authUser",
      "loggedInUser",
      "user"
    ];
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!uid && parsed?.uid) uid = String(parsed.uid).trim();
      if (!email && (parsed?.email || parsed?.gmail)) {
        email = String(parsed.email || parsed.gmail).trim().toLowerCase();
      }
      const directRole = String(
        parsed?.role || parsed?.userRole || ""
      ).toLowerCase();
      if (directRole === "superadmin") {
        return { uid, email, cachedRole: "superadmin" };
      }
    }
  } catch {}

  return { uid, email, cachedRole: "" };
}

// sessionStorage ("jbsc_admin_user") किंवा localStorage मधून सध्याचा युझर व रोल काढते
function getSessionAndStorageUser() {
  try {
    const rawSession = sessionStorage.getItem("jbsc_admin_user");
    if (rawSession) {
      const parsed = JSON.parse(rawSession);
      if (parsed && (parsed.email || parsed.uid || parsed.role)) {
        return {
          uid: String(parsed.uid || "").trim(),
          email: String(parsed.email || "").trim().toLowerCase(),
          role: String(parsed.role || "").trim().toLowerCase(),
          userObj: parsed
        };
      }
    }
  } catch {}

  const { uid, email, cachedRole } = getCurrentUserUidAndEmail();
  return {
    uid,
    email,
    role: cachedRole,
    userObj: uid || email ? { uid, email, role: cachedRole } : null
  };
}

// localStorage कॅशमधून superadmin परवानगी वाचते (0 Firestore Reads)
function readCachedSuperAdmin(uid = "", email = "") {
  try {
    const raw = localStorage.getItem(SUPERADMIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const matchesUser =
      (uid && parsed?.uid === uid) ||
      (email && parsed?.email === email) ||
      (!uid && !email);
    if (matchesUser && typeof parsed?.isSuperAdmin === "boolean") {
      return parsed.isSuperAdmin;
    }
  } catch {}
  return null;
}

// superadmin चेकचा निकाल localStorage कॅशमध्ये सेव्ह करते
function writeCachedSuperAdmin(uid = "", email = "", isSuperAdmin = false) {
  try {
    localStorage.setItem(
      SUPERADMIN_CACHE_KEY,
      JSON.stringify({
        uid,
        email,
        isSuperAdmin: Boolean(isSuperAdmin),
        checkedAt: Date.now()
      })
    );
  } catch {}
}

// Firestore च्या 'users' कलेक्शनमधून (uid किंवा email वरून) role === "superadmin" तपासते
async function fetchSuperAdminRoleFromUsersCollection(firestoreDb) {
  let { uid, email, role: sessionRole } = getSessionAndStorageUser();

  if (sessionRole === "superadmin") {
    writeCachedSuperAdmin(uid, email, true);
    return true;
  }

  try {
    const { getAuth } = await import("firebase/auth");
    const authUser = getAuth()?.currentUser;
    if (authUser) {
      uid = uid || authUser.uid || "";
      email = email || (authUser.email ? authUser.email.toLowerCase() : "");
    }
  } catch {}

  if (!firestoreDb || (!uid && !email)) return false;

  try {
    const {
      doc,
      getDoc,
      collection,
      query,
      where,
      limit,
      getDocs
    } = await import("firebase/firestore");

    // 'users' कलेक्शनमध्ये email हाच doc ID असल्यास आधी तो तपासा
    if (email) {
      const emailDocSnap = await getDoc(doc(firestoreDb, "users", email));
      if (emailDocSnap.exists()) {
        const roleVal = String(emailDocSnap.data()?.role || "")
          .trim()
          .toLowerCase();
        const allowed = roleVal === "superadmin";
        writeCachedSuperAdmin(uid, email, allowed);
        return allowed;
      }
    }

    if (uid) {
      const userSnap = await getDoc(doc(firestoreDb, "users", uid));
      if (userSnap.exists()) {
        const roleVal = String(userSnap.data()?.role || "")
          .trim()
          .toLowerCase();
        const allowed = roleVal === "superadmin";
        writeCachedSuperAdmin(uid, email, allowed);
        return allowed;
      }
    }

    if (email) {
      const q = query(
        collection(firestoreDb, "users"),
        where("email", "==", email),
        limit(1)
      );
      const querySnap = await getDocs(q);
      if (!querySnap.empty) {
        const docData = querySnap.docs[0].data() || {};
        const roleVal = String(docData.role || "").trim().toLowerCase();
        const allowed = roleVal === "superadmin";
        writeCachedSuperAdmin(uid, email, allowed);
        return allowed;
      }
    }

    writeCachedSuperAdmin(uid, email, false);
    return false;
  } catch (err) {
    console.warn("[SUPERADMIN_USERS_CHECK]", err?.message || err);
    return false;
  }
}
// === SECTION 02: SUPERADMIN ROLE CHECK & LOCAL CACHE HELPERS END ===
// #endregion

// #region SECTION 03: FIRESTORE 'tournamentMatches' FALLBACK HELPER
// === SECTION 03: FIRESTORE 'tournamentMatches' FALLBACK HELPER START ===
// 'tournamentMatches/{trnId}/matches/{matchId}' मधून सर्व डेटा, खेळाडूंची नावे व संघांची नावे अचूक रिकव्हर करते
async function fetchFromTournamentMatchesFallback(firestoreDb) {
  if (!firestoreDb) {
    return { tournaments: [], teams: [], players: [], matches: [] };
  }

  try {
    const { collectionGroup, getDocs } = await import("firebase/firestore");
    const matchesSnap = await getDocs(collectionGroup(firestoreDb, "matches"));
    console.log("[TM_FALLBACK] collectionGroup('matches') size:", matchesSnap.size);

    const tournamentMap = new Map();
    const matches = [];
    const teamMap = new Map();
    const playerMap = new Map();

    matchesSnap.forEach((mDoc) => {
      const fullPath = mDoc.ref.path || "";
      const pathParts = fullPath.split("/");
      const tmIndex = pathParts.indexOf("tournamentMatches");
      const pathTrnId =
        tmIndex !== -1 && pathParts[tmIndex + 1] ? pathParts[tmIndex + 1] : "";

      const m = mDoc.data() || {};
      const sb = m.saferBackup || {};

      const trnId = String(
        m.tournamentId || sb.tournamentId || pathTrnId || "default_tournament"
      ).trim();
      const rawTrnName = String(
        m.tournamentName || sb.tournamentName || ""
      ).trim();
      const clubName = String(m.club || m.clubId || "JBSC").trim();

      const tAId = m.teamAId || sb.teamAId || m.teamA?.id || "";
      const tBId = m.teamBId || sb.teamBId || m.teamB?.id || "";
      const winnerId = m.winnerTeamId || sb.winnerTeamId || "";
      const resultStr = String(m.resultText || "").trim();

      // resultText (उदा. "Lohgad Lions Won") आणि winnerTeamId वरून विजेत्या संघाचे नाव काढणे
      let inferredWinnerName = "";
      if (resultStr && /\bwon\b/i.test(resultStr)) {
        inferredWinnerName = resultStr.replace(/\s+won.*$/i, "").trim();
      }

      const resolvedStatus =
        m.status ||
        (sb.isMatchCompleted || sb.status === "completed"
          ? "finished"
          : "scheduled");

      const matchObj = {
        id: mDoc.id,
        ...m,
        tournamentId: trnId,
        tournamentName: rawTrnName || trnId,
        teamAId: tAId,
        teamBId: tBId,
        winnerTeamId: winnerId,
        matchType: m.matchType || m.matchTitle || sb.stageType || "",
        status: resolvedStatus
      };
      matches.push(matchObj);

      // Tournament नोंद तयार/अपडेट करणे
      if (!tournamentMap.has(trnId)) {
        tournamentMap.set(trnId, {
          id: trnId,
          name: rawTrnName || trnId,
          tournamentName: rawTrnName || trnId,
          club: clubName,
          season: m.season || "2026",
          tournamentTeamIds: []
        });
      } else {
        const existingTrn = tournamentMap.get(trnId);
        const currentIsIdLike =
          !existingTrn.name ||
          existingTrn.name === trnId ||
          existingTrn.name.startsWith("trn_");
        if (rawTrnName && currentIsIdLike) {
          existingTrn.name = rawTrnName;
          existingTrn.tournamentName = rawTrnName;
        }
      }

      const trnEntry = tournamentMap.get(trnId);
      const teamIdSet = new Set(trnEntry.tournamentTeamIds || []);

      // Team A आणि Team B नावे मॅप करणे
      const registerTeam = (tid, explicitName, shortCode, rawObj) => {
        if (!tid) return;
        teamIdSet.add(tid);
        const winFallback =
          winnerId && tid === winnerId && inferredWinnerName
            ? inferredWinnerName
            : "";
        const bestName = String(explicitName || winFallback || "").trim();
        const prev = teamMap.get(tid);

        if (!prev) {
          const finalName = bestName || tid;
          teamMap.set(tid, {
            id: tid,
            name: finalName,
            shortName:
              shortCode ||
              String(finalName).slice(0, 3).toUpperCase(),
            club: clubName,
            ...(typeof rawObj === "object" ? rawObj : {})
          });
        } else if (
          bestName &&
          (prev.name === tid || prev.name.startsWith("tm_"))
        ) {
          prev.name = bestName;
          if (!shortCode) {
            prev.shortName = bestName.slice(0, 3).toUpperCase();
          }
        }
      };

      registerTeam(
        tAId,
        m.teamAName || m.teamA?.name,
        m.teamAShort || m.teamA?.shortName,
        m.teamA
      );
      registerTeam(
        tBId,
        m.teamBName || m.teamB?.name,
        m.teamBShort || m.teamB?.shortName,
        m.teamB
      );

      trnEntry.tournamentTeamIds = Array.from(teamIdSet);

      // matchPlayerStats, motmCandidates व manOfTheMatch मधून खरी खेळाडूंची नावे काढणे
      const namedStatsList = [
        ...(Array.isArray(m.matchPlayerStats) ? m.matchPlayerStats : []),
        ...(Array.isArray(m.motmCandidates) ? m.motmCandidates : []),
        ...(m.manOfTheMatch ? [m.manOfTheMatch] : [])
      ];

      namedStatsList.forEach((pItem) => {
        const pid = String(pItem?.playerId || pItem?.id || "").trim();
        const pName = String(pItem?.name || pItem?.playerName || "").trim();
        if (!pid) return;
        const prev = playerMap.get(pid);
        if (!prev) {
          playerMap.set(pid, {
            id: pid,
            name: pName || pid,
            role: pItem?.role || "All-rounder",
            club: clubName
          });
        } else if (
          pName &&
          (prev.name === pid || prev.name.startsWith("pl_"))
        ) {
          prev.name = pName;
        }
      });

      // उरलेले खेळाडू innings.playerStats मधून जोडणे
      (m.innings || []).forEach((inn) => {
        Object.entries(inn?.playerStats || {}).forEach(([pid, st]) => {
          if (!pid || playerMap.has(pid)) return;
          playerMap.set(pid, {
            id: pid,
            name: st?.name || st?.playerName || pid,
            role: st?.role || "All-rounder",
            club: clubName
          });
        });
      });
    });

    return {
      tournaments: Array.from(tournamentMap.values()),
      teams: Array.from(teamMap.values()),
      players: Array.from(playerMap.values()),
      matches
    };
  } catch (err) {
    console.error("[TM_FALLBACK_ERR]", err);
    return { tournaments: [], teams: [], players: [], matches: [] };
  }
}
// === SECTION 03: FIRESTORE 'tournamentMatches' FALLBACK HELPER END ===
// #endregion

// #region SECTION 04: SCORING ADMIN WORKSPACE
// === SECTION 04: SCORING ADMIN WORKSPACE START ===
function ScoringAdminWorkspace() {
  // --- SUB-SECTION 04A: NAVIGATION, ROLE & SYNC STATE ---
  const [step, setStep] = useState("tournaments");
  const [selectedTournamentId, setSelectedTournamentId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [selectedProfilePlayerId, setSelectedProfilePlayerId] = useState("");
  const [profileReturnStep, setProfileReturnStep] = useState("teams");
  const [insideDetailScope, setInsideDetailScope] = useState(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);

  const initialUserInfo = getSessionAndStorageUser();
  const [currentUser, setCurrentUser] = useState(() => initialUserInfo.userObj);
  const [userRole, setUserRole] = useState(() => initialUserInfo.role);
  const [isSuperAdmin, setIsSuperAdmin] = useState(() => {
    if (initialUserInfo.role === "superadmin") return true;
    return readCachedSuperAdmin(initialUserInfo.uid, initialUserInfo.email) === true;
  });

  // माउंट झाल्यावर session व Firestore 'users' कलेक्शनमधून रोल अद्ययावत करते
  useEffect(() => {
    let active = true;
    (async () => {
      const latestSession = getSessionAndStorageUser();
      if (active && latestSession.userObj) {
        setCurrentUser(latestSession.userObj);
        if (latestSession.role) setUserRole(latestSession.role);
      }

      const allowed = await fetchSuperAdminRoleFromUsersCollection(db);
      if (!active) return;

      const afterCheckSession = getSessionAndStorageUser();
      if (afterCheckSession.userObj) {
        setCurrentUser(afterCheckSession.userObj);
      }

      if (allowed) {
        setIsSuperAdmin(true);
        setUserRole("superadmin");
      } else if (afterCheckSession.role) {
        setUserRole(afterCheckSession.role);
        setIsSuperAdmin(afterCheckSession.role === "superadmin");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // --- SUB-SECTION 04B: VIEW NAVIGATION HANDLERS ---
  // स्पर्धेची Teams व्ह्यू उघडते
  const openTeams = (trnId, teamId = "") => {
    if (trnId) setSelectedTournamentId(trnId);
    if (teamId) {
      setSelectedTeamId(teamId);
      setInsideDetailScope(true);
    } else {
      setInsideDetailScope(false);
    }
    setStep("teams");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // थेट विशिष्ट संघाचा Overview उघडते
  const openTeamOverviewDirect = (teamId, trnId = "") => {
    if (trnId) setSelectedTournamentId(trnId);
    setSelectedTeamId(teamId);
    setInsideDetailScope(true);
    setStep("teams");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // स्पर्धेचे Fixtures / Matches व्ह्यू उघडते
  const openFixtures = (trnId) => {
    if (trnId) setSelectedTournamentId(trnId);
    setInsideDetailScope(true);
    setStep("matches");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // निवडलेल्या मॅचचे Live Scoring व्ह्यू उघडते
  const openScoring = (mtId) => {
    if (mtId) setSelectedMatchId(mtId);
    setInsideDetailScope(true);
    setStep("scoring");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // खेळाडूचे PlayerProfileView उघडते
  const openPlayerProfileView = (playerId, fromStep = "teams") => {
    if (!playerId) return;
    setSelectedProfilePlayerId(playerId);
    setProfileReturnStep(fromStep);
    setInsideDetailScope(true);
    setStep("player_profile");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Public Live किंवा YouTube Overlay व्ह्यू उघडते
  const openLivePreview = (mode) => {
    const allMt = getMatches();
    if (!selectedMatchId && allMt.length > 0) {
      const liveFirst = allMt.find((m) => m.status === "live") || allMt[0];
      if (liveFirst?.id) setSelectedMatchId(liveFirst.id);
    }
    setInsideDetailScope(false);
    setStep(mode === "youtube" ? "live_youtube" : "live_public");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // मुख्य Tournaments यादीत परत आणते
  const backToMainList = () => {
    setInsideDetailScope(false);
    setSelectedTeamId("");
    setStep("tournaments");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // --- SUB-SECTION 04C: BACKUP & CLOUD HYDRATION HANDLERS ---
  // सर्व स्कोअरिंग डेटाचा JSON बॅकअप फाइल डाउनलोड करते
  const handleQuickJsonBackup = () => {
    exportAllScoringBackupJson({
      tournaments: getTournaments(),
      teams: getTeams(),
      players: getPlayers(),
      matches: getMatches()
    });
    showSuccess(
      "Backup डाउनलोड",
      "सर्व मॅच व स्कोअर डेटाची JSON फाईल सेव्ह झाली आहे."
    );
  };

  // क्लाउड (hydrateClubDataLocalFirst + tournamentMatches fallback) वरून डेटा आणून लोकलमध्ये सेव्ह करते
  const runCloudHydrate = async (notifyUser = false) => {
    console.log("[STEP 1] runCloudHydrate start", {
      notifyUser,
      selectedTournamentId,
      localTrns: getTournaments().length,
      localTeams: getTeams().length,
      localPlayers: getPlayers().length,
      localMatches: getMatches().length
    });

    const allTrns = getTournaments();
    const activeTrn =
      allTrns.find((t) => t.id === selectedTournamentId) || allTrns[0];
    const clubId = resolveClubId(null, activeTrn?.club || "JBSC");
    console.log("[STEP 2] resolved clubId:", clubId, "db exists:", Boolean(db));

    setIsCloudSyncing(true);
    try {
      console.log("[STEP 3] calling hydrateClubDataLocalFirst...");
      const res = await hydrateClubDataLocalFirst(db, clubId, { force: true });
      console.log("[STEP 4] hydrateClubDataLocalFirst result:", {
        ok: res?.ok,
        tournamentsCount: res?.tournaments?.length || 0,
        teamsCount: res?.teams?.length || 0,
        playersCount: res?.players?.length || 0,
        matchesCount: res?.matches?.length || 0
      });

      let finalTrns = res?.tournaments || [];
      let finalTeams = res?.teams || [];
      let finalPlayers = res?.players || [];
      let finalMatches = res?.matches || [];

      if (finalTrns.length === 0 && finalMatches.length === 0) {
        const fb = await fetchFromTournamentMatchesFallback(db);
        finalTrns = fb.tournaments;
        if (fb.teams.length > 0) finalTeams = fb.teams;
        if (fb.players.length > 0) finalPlayers = fb.players;
        finalMatches = fb.matches;
      }

      if (
        finalTrns.length > 0 ||
        finalTeams.length > 0 ||
        finalMatches.length > 0
      ) {
        applyCloudBundleToLocal({
          tournaments: finalTrns,
          teams: finalTeams,
          players: finalPlayers,
          matches: finalMatches
        });

        if (finalMatches.length > 0 && getMatches().length === 0) {
          localStorage.setItem(
            "jbsc_score_matches_v1",
            JSON.stringify(finalMatches)
          );
        }

        console.log("[STEP 5] applied to local. Counts now:", {
          trns: getTournaments().length,
          teams: getTeams().length,
          players: getPlayers().length,
          matches: getMatches().length
        });

        if (finalTrns.length > 0) {
          setSelectedTournamentId((prev) => prev || finalTrns[0].id);
        }

        setSyncVersion((v) => {
          const next = v + 1;
          console.log("[STEP 6] syncVersion updated to:", next);
          return next;
        });

        if (notifyUser) {
          showSuccess(
            "Cloud Sync पूर्ण",
            `${finalTrns.length} स्पर्धा, ${finalTeams.length} संघ व ${finalMatches.length} सामने सिंक झाले.`
          );
        }
      } else if (notifyUser) {
        showError(
          "डेटा आढळला नाही",
          "Firebase वर स्पर्धा किंवा सामने सापडले नाहीत."
        );
      }
    } catch (err) {
      console.error("[STEP-ERR] runCloudHydrate failed:", err);
      if (notifyUser) {
        showError("Sync त्रुटी", "नेटवर्क किंवा परवानगी तपासा.");
      }
    } finally {
      setIsCloudSyncing(false);
      console.log("[STEP 7] runCloudHydrate finished");
    }
  };

  // लोकलमध्ये डेटा नसल्यास पहिल्या लोडला Firebase वरून ऑटोमॅटिक डेटा आणते
  useEffect(() => {
    const hasLocal =
      getTournaments().length > 0 ||
      getTeams().length > 0 ||
      getPlayers().length > 0 ||
      getMatches().length > 0;
    if (!hasLocal) {
      runCloudHydrate(false);
    }
  }, []);

  // वापरकर्त्याने मॅन्युअली '☁️ Sync' बटण दाबल्यावर क्लाउड सिंक चालवते
  const handleManualCloudSync = async () => {
    if (isCloudSyncing) return;
    await runCloudHydrate(true);
  };

  const availableMatches = getMatches();
  const activeLiveMatchId =
    selectedMatchId ||
    availableMatches.find((m) => m.status === "live")?.id ||
    availableMatches[0]?.id ||
    "";

  const canAccessMaster = isSuperAdmin || userRole === "club_admin";

  return (
    <div className="space-y-3">
      {/* --- SUB-SECTION 04D: TOP NAVIGATION BAR --- */}
      {!insideDetailScope && (
        <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap bg-slate-900 p-1.5 rounded-2xl border border-slate-800 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {[
            { id: "tournaments", label: "Tournaments" },
            { id: "teams", label: "Teams" },
            { id: "matches", label: "Matches" },
            { id: "live_public", label: "Public Live" },
            { id: "live_youtube", label: "YouTube Line" }
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === "live_public") {
                  openLivePreview("public");
                  return;
                }
                if (item.id === "live_youtube") {
                  openLivePreview("youtube");
                  return;
                }
                setSelectedTeamId("");
                setStep(item.id);
              }}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer transition ${
                step === item.id
                  ? "bg-amber-400 text-slate-950 shadow-xs"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}

          <button
            type="button"
            onClick={handleQuickJsonBackup}
            className="shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
          >
            Backup JSON
          </button>

          <button
            type="button"
            disabled={isCloudSyncing}
            onClick={handleManualCloudSync}
            className="shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 disabled:opacity-50"
            title="Cloud मधून Tournaments, Teams व Players सिंक करा"
          >
            {isCloudSyncing ? "Syncing..." : "☁️ Sync"}
          </button>

          {canAccessMaster && (
            <button
              type="button"
              onClick={() => {
                setSelectedTeamId("");
                setStep("master_management");
              }}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer transition ${
                step === "master_management"
                  ? "bg-purple-400 text-slate-950 shadow-xs"
                  : "bg-purple-500/15 text-purple-300 border border-purple-400/35 hover:bg-purple-500/25"
              }`}
              title="Club, Teams व Players Master Management"
            >
              Management
            </button>
          )}
        </div>
      )}

      {/* --- SUB-SECTION 04E: ACTIVE SUB-VIEWS --- */}
      {step === "tournaments" && (
        <TournamentHubView
          key={`trn_hub_${syncVersion}`}
          selectedTournamentId={selectedTournamentId}
          onSelectTournament={(id) => setSelectedTournamentId(id)}
          onTournamentScopeChange={(active) => setInsideDetailScope(active)}
          onOpenTeamsView={(trnId) => openTeams(trnId, "")}
          onOpenTeamOverview={openTeamOverviewDirect}
          onOpenMatchesView={openFixtures}
        />
      )}

      {step === "teams" && (
        <TournamentTeamsView
          key={`trn_teams_${syncVersion}`}
          tournamentId={selectedTournamentId}
          initialTeamId={selectedTeamId}
          initialTab="overview"
          onBackToTournaments={backToMainList}
          onScopeChange={(active) => setInsideDetailScope(active)}
          onProceedToMatches={openFixtures}
          onOpenPlayerProfile={(pid) => openPlayerProfileView(pid, "teams")}
        />
      )}

      {step === "master_management" && canAccessMaster && (
        <ManagementMaster
          key={`trn_mgmt_${syncVersion}`}
          isSuperAdmin={isSuperAdmin}
          currentUser={currentUser}
          onBack={() => {
            setInsideDetailScope(false);
            setStep("tournaments");
          }}
          onOpenPlayerProfile={(pid) =>
            openPlayerProfileView(pid, "master_management")
          }
        />
      )}

      {step === "player_profile" && (
        <PlayerProfileView
          key={`trn_profile_${selectedProfilePlayerId}_${syncVersion}`}
          playerId={selectedProfilePlayerId}
          onBack={() => {
            const target = profileReturnStep || "teams";
            setInsideDetailScope(target === "teams");
            setStep(target);
          }}
          onOpenMatch={(mtId) => openScoring(mtId)}
        />
      )}

      {step === "matches" && (
        <FixtureAndTossView
          key={`trn_matches_${syncVersion}`}
          tournamentId={selectedTournamentId}
          onBackToTournaments={backToMainList}
          onOpenTeamOverview={openTeamOverviewDirect}
          onStartScoring={openScoring}
        />
      )}

      {step === "scoring" && (
        <MatchScoringView
          key={`trn_scoring_${syncVersion}`}
          matchId={selectedMatchId}
          onBackToFixtures={() => {
            setInsideDetailScope(false);
            setStep("matches");
          }}
        />
      )}

      {(step === "live_public" || step === "live_youtube") && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800 text-xs text-white">
            <span className="font-black text-amber-300">
              {step === "live_youtube"
                ? "YouTube / OBS Live Score Line"
                : "Public Live Score Screen (Zero Firebase Reads)"}
            </span>

            {availableMatches.length > 0 && (
              <select
                value={activeLiveMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white max-w-[230px] truncate"
              >
                {availableMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.matchLabel || `Match ${m.matchNumber || 1}`} •{" "}
                    {m.tournamentName || "Match"}
                  </option>
                ))}
              </select>
            )}
          </div>

          <PublicAndYoutubeLiveView
            key={`trn_live_${syncVersion}`}
            matchId={activeLiveMatchId}
            initialMode={step === "live_youtube" ? "youtube" : "public"}
          />
        </div>
      )}
    </div>
  );
}
// === SECTION 04: SCORING ADMIN WORKSPACE END ===
// #endregion

// #region SECTION 05: STANDALONE PUBLIC & OBS ROUTES
// === SECTION 05: STANDALONE PUBLIC & OBS ROUTES START ===
// URL पॅरामीटरनुसार Public Live Scoreboard रेंडर करते
function PublicLiveScoreboardRoute() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();

  return (
    <LiveScoreboard
      initialTournamentId={tournamentId || ""}
      onBackHome={() => navigate("/")}
    />
  );
}

// OBS / YouTube Overlay साठी स्वतंत्र स्कोअर लाइन रेंडर करते
function YoutubeLineStandaloneRoute() {
  const { matchId } = useParams();
  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-end p-2">
      <PublicAndYoutubeLiveView matchId={matchId || ""} initialMode="youtube" />
    </div>
  );
}
// === SECTION 05: STANDALONE PUBLIC & OBS ROUTES END ===
// #endregion

// #region SECTION 06: APP ROUTER & NOTIFICATION LIFECYCLE
// === SECTION 06: APP ROUTER & NOTIFICATION LIFECYCLE START ===
// मुख्य App कॉम्पोनंट: FCM नोटिफिकेशन्स सुरू करून Public व Admin Routes रेंडर करते
export default function App() {
  useEffect(() => {
    requestNotificationPermission();
    onForegroundMessage();
  }, []);

  return (
    <HashRouter>
      <Routes>
        {/* Standalone Projector / Public Live Auction Screen */}
        <Route path="/auction-live/:auctionId" element={<PublicAuctionScreen />} />
        <Route path="/auction-team" element={<TeamOwnerPortal />} />
        <Route path="/auction-team/:auctionId" element={<TeamOwnerPortal />} />

        {/* Standalone Public Live Cricket Scoreboard & OBS YouTube Score Line */}
        <Route path="/live-score" element={<PublicLiveScoreboardRoute />} />
        <Route path="/live-score/:tournamentId" element={<PublicLiveScoreboardRoute />} />
        <Route path="/youtube-line/:matchId" element={<YoutubeLineStandaloneRoute />} />

        {/* Public Routes */}
        <Route path="/" element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="register" element={<Registration />} />
          <Route path="register/:slug" element={<Registration />} />
          <Route path=":slug" element={<Registration />} />
          <Route path="public-list" element={<PublicList />} />
          <Route path="list/:slug" element={<PublicList />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="admin/login" element={<Login />} />
          <Route path="/live-score" element={<PublicLiveScoreboardRoute />} />
          <Route path="/live-score/:tournamentId" element={<PublicLiveScoreboardRoute />} />
        </Route>

        {/* Protected Admin Routes */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="events" element={<Events />} />
          <Route path="registrations" element={<ManageRegistrations />} />
          <Route path="scanner" element={<QrScanner />} />
          <Route path="lucky-draw" element={<LuckyDrawAdmin />} />
          <Route path="finance" element={<FinanceModule />} />
          <Route path="users" element={<Users />} />
          <Route path="notifications" element={<NotificationModule />} />
          <Route path="auction" element={<AuctionSetupManager />} />
          <Route path="scoring" element={<ScoringAdminWorkspace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
// === SECTION 06: APP ROUTER & NOTIFICATION LIFECYCLE END ===
// #endregion
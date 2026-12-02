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
import SuperAdminMasterManagementView from "./components/scoring/SuperAdminMasterManagementView";
import PlayerProfileView from "./components/scoring/PlayerProfileView";

// === SECTION 01: LIVE SCORE, BACKUP & CLOUD SYNC IMPORTS START ===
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
// === SECTION 01: LIVE SCORE, BACKUP & CLOUD SYNC IMPORTS END ===

// === SECTION 01B: SUPERADMIN CHECK FROM FIRESTORE 'users' COLLECTION (WITH LOCAL CACHE) START ===
const SUPERADMIN_CACHE_KEY = "jbsc_superadmin_role_cache_v1";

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

async function fetchSuperAdminRoleFromUsersCollection(firestoreDb) {
  let { uid, email, cachedRole } = getCurrentUserUidAndEmail();

  if (cachedRole === "superadmin") {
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
// === SECTION 01B: SUPERADMIN CHECK FROM FIRESTORE 'users' COLLECTION (WITH LOCAL CACHE) END ===

// === SECTION 02: SCORING ADMIN SUB-VIEW WORKSPACE START ===
function ScoringAdminWorkspace() {
  // --- SUB-SECTION 02A: WORKSPACE NAVIGATION, ROLE & SYNC STATE ---
  // Main top tabs: "tournaments" | "teams" | "matches" | "live_public" | "live_youtube" | "master_management" | "player_profile"
  const [step, setStep] = useState("tournaments");
  const [selectedTournamentId, setSelectedTournamentId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [selectedProfilePlayerId, setSelectedProfilePlayerId] = useState("");
  const [profileReturnStep, setProfileReturnStep] = useState("teams");
  const [insideDetailScope, setInsideDetailScope] = useState(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);

  const [isSuperAdmin, setIsSuperAdmin] = useState(() => {
    const { uid, email, cachedRole } = getCurrentUserUidAndEmail();
    if (cachedRole === "superadmin") return true;
    const cachedBool = readCachedSuperAdmin(uid, email);
    return cachedBool === true;
  });

  useEffect(() => {
    let active = true;
    fetchSuperAdminRoleFromUsersCollection(db).then((allowed) => {
      if (active) setIsSuperAdmin(Boolean(allowed));
    });
    return () => {
      active = false;
    };
  }, []);

  // --- SUB-SECTION 02B: VIEW NAVIGATION HANDLERS ---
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

  const openTeamOverviewDirect = (teamId, trnId = "") => {
    if (trnId) setSelectedTournamentId(trnId);
    setSelectedTeamId(teamId);
    setInsideDetailScope(true);
    setStep("teams");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openFixtures = (trnId) => {
    if (trnId) setSelectedTournamentId(trnId);
    setInsideDetailScope(true);
    setStep("matches");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openScoring = (mtId) => {
    if (mtId) setSelectedMatchId(mtId);
    setInsideDetailScope(true);
    setStep("scoring");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openPlayerProfileView = (playerId, fromStep = "teams") => {
    if (!playerId) return;
    setSelectedProfilePlayerId(playerId);
    setProfileReturnStep(fromStep);
    setInsideDetailScope(true);
    setStep("player_profile");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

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

  // --- SUB-SECTION 02C: JSON BACKUP & MANUAL CLOUD SYNC HANDLERS ---
  const handleQuickJsonBackup = () => {
    exportAllScoringBackupJson({
      tournaments: getTournaments(),
      teams: getTeams(),
      players: getPlayers(),
      matches: getMatches()
    });
    showSuccess("Backup डाउनलोड", "सर्व मॅच व स्कोअर डेटाची JSON फाईल सेव्ह झाली आहे.");
  };

  const handleManualCloudSync = async () => {
    if (isCloudSyncing) return;
    const allTrns = getTournaments();
    const activeTrn = allTrns.find((t) => t.id === selectedTournamentId) || allTrns[0];
    const clubId = resolveClubId(null, activeTrn?.club || "JBSC");

    setIsCloudSyncing(true);
    try {
      const res = await hydrateClubDataLocalFirst(db, clubId, { force: true });
      if (res?.ok) {
        applyCloudBundleToLocal({
          tournaments: res.tournaments,
          teams: res.teams,
          players: res.players
        });
        setSyncVersion((v) => v + 1);
        showSuccess(
          "Cloud Sync पूर्ण",
          `${clubId} साठी Tournaments, Teams व Players सिंक झाले.`
        );
      } else {
        showError("Sync अपूर्ण", "Cloud वरून डेटा आणताना अडचण आली.");
      }
    } catch (err) {
      console.warn("[SCORING_CLOUD_SYNC] manual sync error:", err);
      showError("Sync त्रुटी", "नेटवर्क किंवा परवानगी तपासा.");
    } finally {
      setIsCloudSyncing(false);
    }
  };

  const backToMainList = () => {
    setInsideDetailScope(false);
    setSelectedTeamId("");
    setStep("tournaments");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const availableMatches = getMatches();
  const activeLiveMatchId =
    selectedMatchId ||
    availableMatches.find((m) => m.status === "live")?.id ||
    availableMatches[0]?.id ||
    "";

  return (
    <div className="space-y-3">
      {/* --- SUB-SECTION 02D: TOP MENU BAR (TABS, BACKUP JSON, CLOUD SYNC & SUPERADMIN MANAGEMENT) --- */}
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

          {isSuperAdmin && (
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
              title="SuperAdmin Players & Teams Master Management"
            >
              Management
            </button>
          )}
        </div>
      )}

      {/* --- SUB-SECTION 02E: ACTIVE SCORING SUB-VIEWS --- */}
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

      {step === "master_management" && isSuperAdmin && (
        <SuperAdminMasterManagementView
          key={`trn_mgmt_${syncVersion}`}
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
// === SECTION 02: SCORING ADMIN SUB-VIEW WORKSPACE END ===

// === SECTION 03: STANDALONE PUBLIC & OBS YOUTUBE ROUTES START ===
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

function YoutubeLineStandaloneRoute() {
  const { matchId } = useParams();
  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-end p-2">
      <PublicAndYoutubeLiveView matchId={matchId || ""} initialMode="youtube" />
    </div>
  );
}
// === SECTION 03: STANDALONE PUBLIC & OBS YOUTUBE ROUTES END ===

// === SECTION 04: APP ROUTER & NOTIFICATION LIFECYCLE START ===
export default function App() {
  useEffect(() => {
    // ॲप सुरू झाल्यावर नोटिफिकेशन परवानगीसाठी विचारणे
    requestNotificationPermission();

    // फॉरग्राउंड मेसेज ऐकणे
    onForegroundMessage();
  }, []);

  return (
    <HashRouter>
      <Routes>
        {/* Standalone Projector / Public Live Auction Screen (No PublicLayout Navbar) */}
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
// === SECTION 04: APP ROUTER & NOTIFICATION LIFECYCLE END ===
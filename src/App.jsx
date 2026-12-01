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

// === SECTION 01: LIVE SCORE & BACKUP IMPORTS START ===
import PublicAndYoutubeLiveView from "./components/scoring/PublicAndYoutubeLiveView";
import {
  getTournaments,
  getTeams,
  getPlayers,
  getMatches
} from "./services/scoringLocalEngine";
import { exportAllScoringBackupJson } from "./services/liveBroadcastAndBackup";
import { showSuccess } from "./utils/alert";
// === SECTION 01: LIVE SCORE & BACKUP IMPORTS END ===

// === SECTION 02: SCORING ADMIN SUB-VIEW WORKSPACE (WITH PUBLIC LIVE, YOUTUBE LINE & BACKUP) START ===
function ScoringAdminWorkspace() {
  // Main top tabs: "tournaments" | "teams" | "matches" | "live_public" | "live_youtube"
  const [step, setStep] = useState("tournaments");
  const [selectedTournamentId, setSelectedTournamentId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [insideDetailScope, setInsideDetailScope] = useState(false);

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

  const handleQuickJsonBackup = () => {
    exportAllScoringBackupJson({
      tournaments: getTournaments(),
      teams: getTeams(),
      players: getPlayers(),
      matches: getMatches()
    });
    showSuccess("Backup डाउनलोड", "सर्व मॅच व स्कोअर डेटाची JSON फाईल सेव्ह झाली आहे.");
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
      {/* एकाच मेनूमध्ये Tournaments, Teams, Matches, Public Live, YouTube Line आणि JSON Backup */}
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
        </div>
      )}

      {step === "tournaments" && (
        <TournamentHubView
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
          tournamentId={selectedTournamentId}
          initialTeamId={selectedTeamId}
          initialTab="overview"
          onBackToTournaments={backToMainList}
          onScopeChange={(active) => setInsideDetailScope(active)}
          onProceedToMatches={openFixtures}
        />
      )}

      {step === "matches" && (
        <FixtureAndTossView
          tournamentId={selectedTournamentId}
          onBackToTournaments={backToMainList}
          onOpenTeamOverview={openTeamOverviewDirect}
          onStartScoring={openScoring}
        />
      )}

      {step === "scoring" && (
        <MatchScoringView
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
            matchId={activeLiveMatchId}
            initialMode={step === "live_youtube" ? "youtube" : "public"}
          />
        </div>
      )}
    </div>
  );
}
// === SECTION 02: SCORING ADMIN SUB-VIEW WORKSPACE (WITH PUBLIC LIVE, YOUTUBE LINE & BACKUP) END ===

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
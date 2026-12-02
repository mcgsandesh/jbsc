// src/components/scoring/PlayerProfileView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Edit3,
  Save,
  X,
  Mail,
  Shield,
  Trophy,
  Users,
  Calendar,
  Award,
  Activity
} from "lucide-react";
import {
  getTournaments,
  getTeams,
  getPlayers,
  getMatches,
  formatOversFromBalls
} from "../../services/scoringLocalEngine";
import { showSuccess, showError } from "../../utils/alert";

// === SECTION 01: STORAGE, PHOTO & GMAIL MAPPING HELPERS START ===
const PLAYERS_STORAGE_KEY = "jbsc_score_players_v1";
const MASTER_PLAYERS_CACHE_KEY = "jbsc_master_players_cache_v1";

function normalizeEmail(val = "") {
  return String(val || "").trim().toLowerCase();
}

function getPlayerPhoto(player = {}) {
  return (
    player?.photoUrl ||
    player?.avatarUrl ||
    player?.imageUrl ||
    player?.photo ||
    player?.avatar ||
    ""
  );
}

function getCachedMasterPlayers() {
  try {
    const raw = localStorage.getItem(MASTER_PLAYERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.list) ? parsed.list : [];
  } catch {
    return [];
  }
}

function resolveTargetPlayer(
  localPlayers = [],
  masterPlayers = [],
  { playerId = "", email = "", currentUserEmail = "" } = {}
) {
  const cleanId = String(playerId || "").trim();
  const cleanIdLower = cleanId.toLowerCase();
  const targetEmail = normalizeEmail(email || currentUserEmail);

  if (cleanId) {
    const byLocal = (localPlayers || []).find((p) => {
      if (!p) return false;
      const pId = String(p.id || "").trim().toLowerCase();
      const pCode = String(p.playerCode || "").trim().toLowerCase();
      const pName = String(p.name || "").trim().toLowerCase();
      return (
        pId === cleanIdLower ||
        (pCode && pCode === cleanIdLower) ||
        pName === cleanIdLower
      );
    });
    if (byLocal) return byLocal;

    const byMaster = (masterPlayers || []).find((mp) => {
      if (!mp) return false;
      const mDoc = String(mp.docId || "").trim().toLowerCase();
      const mCode = String(
        mp.playerId || mp.playerCode || ""
      ).trim().toLowerCase();
      const mName = String(mp.fullName || mp.name || "").trim().toLowerCase();
      return (
        mDoc === cleanIdLower ||
        (mCode && mCode === cleanIdLower) ||
        mName === cleanIdLower
      );
    });

    if (byMaster) {
      return {
        id: byMaster.playerId || byMaster.docId || cleanId,
        playerCode: byMaster.playerId || byMaster.playerCode || "",
        name: byMaster.fullName || byMaster.name || cleanId,
        role: byMaster.role || "All-rounder",
        mobile: byMaster.mobile || "",
        email: byMaster.email || byMaster.gmail || "",
        club: byMaster.club || byMaster.clubId || "JBSC",
        photoUrl: byMaster.photoUrl || byMaster.photo || "",
        photoZoom: Number(byMaster.photoZoom ?? 1),
        photoX: Number(byMaster.photoX ?? 0),
        photoY: Number(byMaster.photoY ?? 0)
      };
    }

    return null;
  }

  if (targetEmail) {
    const byEmail = (localPlayers || []).find(
      (p) =>
        p &&
        (normalizeEmail(p.email) === targetEmail ||
          normalizeEmail(p.gmail) === targetEmail ||
          normalizeEmail(p.linkedEmail) === targetEmail)
    );
    if (byEmail) return byEmail;
  }

  return null;
}

function savePlayerProfileLocal(playerId, patch = {}) {
  try {
    const raw = localStorage.getItem(PLAYERS_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return null;

    let updated = null;
    const next = list.map((pl) => {
      if (!pl || pl.id !== playerId) return pl;
      const cleanEmail = normalizeEmail(patch.email ?? pl.email ?? "");
      updated = {
        ...pl,
        ...patch,
        email: cleanEmail,
        gmail: cleanEmail,
        linkedEmail: cleanEmail,
        updatedAt: new Date().toISOString()
      };
      return updated;
    });

    localStorage.setItem(PLAYERS_STORAGE_KEY, JSON.stringify(next));
    return updated;
  } catch (err) {
    console.warn("[PLAYER_PROFILE_SAVE]", err);
    return null;
  }
}
// === SECTION 01: STORAGE, PHOTO & GMAIL MAPPING HELPERS END ===

// === SECTION 02: PLAYER CAREER & MATCH-WISE STATS AGGREGATOR START ===
function computePlayerComprehensiveStats(
  playerId,
  matches = [],
  teams = [],
  tournaments = []
) {
  const teamMap = Object.fromEntries((teams || []).map((t) => [t.id, t]));
  const trnMap = Object.fromEntries((tournaments || []).map((t) => [t.id, t]));

  const summary = {
    matchesPlayed: 0,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    notOuts: 0,
    highestScore: 0,
    wickets: 0,
    ballsBowled: 0,
    runsConceded: 0,
    dotBallsBowled: 0,
    catches: 0,
    runOuts: 0,
    stumpings: 0,
    bestBowlingWickets: 0,
    bestBowlingRuns: 999,
    recentBatBadges: [],
    recentBowlBadges: [],
    bestOpponent: "-",
    matchWiseRows: []
  };

  const runsByOpponent = {};

  (matches || []).forEach((m) => {
    if (!m) return;
    let playedInMatch = false;
    let mRuns = 0;
    let mBalls = 0;
    let mFours = 0;
    let mSixes = 0;
    let mWickets = 0;
    let mBallsBowled = 0;
    let mRunsConceded = 0;
    let mDotsBowl = 0;
    let mCatches = 0;
    let mRunOuts = 0;
    let mStumpings = 0;
    const bpo = Math.max(1, Number(m.ballsPerOver || 6));

    const oppTeamObj =
      m.teamAId && teamMap[m.teamAId]?.squadRoster?.[playerId]
        ? teamMap[m.teamBId]
        : m.teamBId && teamMap[m.teamBId]?.squadRoster?.[playerId]
        ? teamMap[m.teamAId]
        : null;

    (m.innings || []).forEach((inn) => {
      const st = inn?.playerStats?.[playerId];
      if (st) {
        const hasAction =
          Number(st.balls || 0) > 0 ||
          Number(st.runs || 0) > 0 ||
          Number(st.ballsBowled || 0) > 0 ||
          Number(st.wickets || 0) > 0 ||
          Boolean(st.out);
        if (hasAction) playedInMatch = true;

        mRuns += Number(st.runs || 0);
        mBalls += Number(st.balls || 0);
        mFours += Number(st.fours || 0);
        mSixes += Number(st.sixes || 0);
        if (!st.out && (Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0)) {
          summary.notOuts += 1;
        }

        mWickets += Number(st.wickets || 0);
        mBallsBowled += Number(st.ballsBowled || 0);
        mRunsConceded += Number(st.runsConceded || 0);
        mDotsBowl += Number(st.dotBallsBowled || 0);
      }

      (inn?.balls || []).forEach((bl) => {
        if (bl.fielderId === playerId) {
          playedInMatch = true;
          if (bl.wicketType === "Caught") mCatches += 1;
          else if (bl.wicketType === "Stumped") mStumpings += 1;
          else if (bl.wicketType === "Run Out") mRunOuts += 1;
        }
      });
    });

    if (!playedInMatch) return;

    summary.matchesPlayed += 1;
    summary.runs += mRuns;
    summary.balls += mBalls;
    summary.fours += mFours;
    summary.sixes += mSixes;
    if (mRuns > summary.highestScore) summary.highestScore = mRuns;

    summary.wickets += mWickets;
    summary.ballsBowled += mBallsBowled;
    summary.runsConceded += mRunsConceded;
    summary.dotBallsBowled += mDotsBowl;

    summary.catches += mCatches;
    summary.runOuts += mRunOuts;
    summary.stumpings += mStumpings;

    if (
      mWickets > summary.bestBowlingWickets ||
      (mWickets === summary.bestBowlingWickets &&
        mWickets > 0 &&
        mRunsConceded < summary.bestBowlingRuns)
    ) {
      summary.bestBowlingWickets = mWickets;
      summary.bestBowlingRuns = mRunsConceded;
    }

    const oppName = oppTeamObj?.name || teamMap[m.teamBId]?.name || "Opponent";
    runsByOpponent[oppName] = (runsByOpponent[oppName] || 0) + mRuns;

    if (mBalls > 0 || mRuns > 0) {
      summary.recentBatBadges.push(`${mRuns}(${mBalls})`);
    }
    if (mBallsBowled > 0 || mWickets > 0) {
      summary.recentBowlBadges.push(`${mWickets}/${mRunsConceded}`);
    }

    summary.matchWiseRows.push({
      matchId: m.id,
      tournamentName: trnMap[m.tournamentId]?.name || m.tournamentName || "Match",
      vsLabel: `${teamMap[m.teamAId]?.name || "Team A"} vs ${
        teamMap[m.teamBId]?.name || "Team B"
      }`,
      date: m.date || "-",
      runs: mRuns,
      balls: mBalls,
      wickets: mWickets,
      runsConceded: mRunsConceded,
      ballsBowled: mBallsBowled,
      bpo,
      catches: mCatches,
      runOuts: mRunOuts
    });
  });

  summary.recentBatBadges = summary.recentBatBadges.slice(-5).reverse();
  summary.recentBowlBadges = summary.recentBowlBadges.slice(-5).reverse();

  const bestOppEntry = Object.entries(runsByOpponent).sort((a, b) => b[1] - a[1])[0];
  if (bestOppEntry && bestOppEntry[1] > 0) {
    summary.bestOpponent = `${bestOppEntry[0]} (${bestOppEntry[1]}R)`;
  }

  summary.strikeRate =
    summary.balls > 0 ? ((summary.runs / summary.balls) * 100).toFixed(1) : "0.0";
  summary.battingAvg =
    summary.matchesPlayed > 0
      ? (summary.runs / Math.max(1, summary.matchesPlayed - summary.notOuts)).toFixed(1)
      : "0.0";
  summary.economy =
    summary.ballsBowled > 0
      ? (summary.runsConceded / (summary.ballsBowled / 6)).toFixed(1)
      : "0.0";
  summary.bestBowlingText =
    summary.bestBowlingWickets > 0 || summary.ballsBowled > 0
      ? `${summary.bestBowlingWickets}/${
          summary.bestBowlingRuns === 999 ? 0 : summary.bestBowlingRuns
        }`
      : "-";

  return summary;
}
// === SECTION 02: PLAYER CAREER & MATCH-WISE STATS AGGREGATOR END ===

export default function PlayerProfileView({
  playerId = "",
  email = "",
  currentUserEmail = "",
  isNormalUserView = false,
  onBack = null,
  onOpenMatch = null
}) {
  // === SECTION 03: COMPONENT STATE & DATA HYDRATION START ===
  const [players, setPlayers] = useState([]);
  const [masterPlayers, setMasterPlayers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [matches, setMatches] = useState([]);

  const [mainTab, setMainTab] = useState("overview"); // "overview" | "stats" | "linked"
  const [statsSubTab, setStatsSubTab] = useState("bat"); // "bat" | "bowl" | "field" | "matches"
  const [imgFailed, setImgFailed] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("All-rounder");
  const [editEmail, setEditEmail] = useState("");
  const [editPhotoUrl, setEditPhotoUrl] = useState("");

  const reloadStore = () => {
    setPlayers(getPlayers());
    setMasterPlayers(getCachedMasterPlayers());
    setTeams(getTeams());
    setTournaments(getTournaments());
    setMatches(getMatches());
  };

  useEffect(() => {
    reloadStore();
  }, [playerId, email, currentUserEmail]);

  const activePlayer = useMemo(
    () =>
      resolveTargetPlayer(players, masterPlayers, {
        playerId,
        email,
        currentUserEmail
      }),
    [players, masterPlayers, playerId, email, currentUserEmail]
  );

  useEffect(() => {
    setImgFailed(false);
    if (activePlayer) {
      setEditName(activePlayer.name || "");
      setEditRole(activePlayer.role || "All-rounder");
      setEditEmail(
        activePlayer.email || activePlayer.gmail || activePlayer.linkedEmail || ""
      );
      setEditPhotoUrl(getPlayerPhoto(activePlayer));
    }
  }, [activePlayer]);
  // === SECTION 03: COMPONENT STATE & DATA HYDRATION END ===

  if (!activePlayer) {
    return (
      <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 text-xs text-slate-300 space-y-3">
        <div className="font-black text-amber-300">Player Profile</div>
        <div>खेळाडूची माहिती उपलब्ध नाही.</div>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl bg-slate-800 text-white font-bold cursor-pointer"
          >
            मागे जा
          </button>
        )}
      </div>
    );
  }

  // === SECTION 04: ASSOCIATED CLUBS, TEAMS, TOURNAMENTS & MATCHES START ===
  const playerEmailNorm = normalizeEmail(
    activePlayer.email || activePlayer.gmail || activePlayer.linkedEmail || ""
  );

  const associatedTeams = teams.filter((tm) => {
    const inRoster = Boolean(tm?.squadRoster?.[activePlayer.id]);
    const inMembers =
      Array.isArray(tm?.memberUids) && tm.memberUids.includes(activePlayer.id);
    const inEmails =
      playerEmailNorm &&
      Array.isArray(tm?.memberEmails) &&
      tm.memberEmails.map(normalizeEmail).includes(playerEmailNorm);
    return inRoster || inMembers || inEmails;
  });

  const associatedTeamIds = new Set(associatedTeams.map((t) => t.id));

  const associatedClubs = Array.from(
    new Set(
      [
        activePlayer.club,
        activePlayer.clubId,
        ...associatedTeams.map((t) => t.club || t.clubId)
      ]
        .map((c) => String(c || "").trim())
        .filter(Boolean)
    )
  );

  const associatedTournaments = tournaments.filter((trn) => {
    const hasTeam = (trn?.tournamentTeamIds || []).some((tid) =>
      associatedTeamIds.has(tid)
    );
    const inMembers =
      Array.isArray(trn?.memberUids) && trn.memberUids.includes(activePlayer.id);
    const inEmails =
      playerEmailNorm &&
      Array.isArray(trn?.memberEmails) &&
      trn.memberEmails.map(normalizeEmail).includes(playerEmailNorm);
    return hasTeam || inMembers || inEmails;
  });

  const associatedMatches = matches.filter((m) => {
    const involvesTeam =
      associatedTeamIds.has(m.teamAId) || associatedTeamIds.has(m.teamBId);
    const inStats = (m.innings || []).some(
      (inn) =>
        Boolean(inn?.playerStats?.[activePlayer.id]) ||
        (inn?.balls || []).some(
          (bl) =>
            bl.strikerId === activePlayer.id ||
            bl.bowlerId === activePlayer.id ||
            bl.fielderId === activePlayer.id
        )
    );
    return involvesTeam || inStats;
  });

  const liveMatches = matches.filter((m) => m.status === "live");

  const stats = computePlayerComprehensiveStats(
    activePlayer.id,
    associatedMatches.length > 0 ? associatedMatches : matches,
    teams,
    tournaments
  );

  const photoSrc = getPlayerPhoto(activePlayer);
  const pZoom = Number(activePlayer?.photoZoom ?? 1);
  const pPosX = Number(activePlayer?.photoX ?? 0);
  const pPosY = Number(activePlayer?.photoY ?? 0);

  const initials =
    String(activePlayer.name || "P")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "P";

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      showError("नाव आवश्यक", "कृपया खेळाडूचे नाव लिहा.");
      return;
    }
    const updated = savePlayerProfileLocal(activePlayer.id, {
      name: editName.trim(),
      role: editRole.trim() || "All-rounder",
      email: normalizeEmail(editEmail),
      photoUrl: editPhotoUrl.trim()
    });
    if (updated) {
      setIsEditing(false);
      reloadStore();
      showSuccess(
        "प्रोफाइल सेव्ह झाले",
        "खेळाडूची माहिती व Gmail मॅपिंग अपडेट झाले आहे."
      );
    }
  };
  // === SECTION 04: ASSOCIATED CLUBS, TEAMS, TOURNAMENTS & MATCHES END ===

  return (
    <div className="space-y-3.5 text-white text-xs">
      {/* === SECTION 05: PROFILE HEADER CARD & EDIT MODE START === */}
      <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}

            {photoSrc && !imgFailed ? (
              <div className="w-14 h-14 rounded-full overflow-hidden bg-slate-800 border-2 border-amber-400/60 shrink-0">
                <img
                  src={photoSrc}
                  alt={activePlayer.name}
                  onError={() => setImgFailed(true)}
                  style={{
                    transform: `translate(${pPosX * 0.4}%, ${
                      pPosY * 0.4
                    }%) scale(${pZoom})`,
                    transformOrigin: "center center"
                  }}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-800 border-2 border-amber-400/60 text-amber-300 text-base font-black flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}

            <div className="min-w-0">
              <div className="text-base sm:text-lg font-black text-white truncate">
                {activePlayer.name}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                {activePlayer.playerCode && (
                  <span className="font-mono text-amber-300 bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/25">
                    {activePlayer.playerCode}
                  </span>
                )}
                <span>• {activePlayer.role || "All-rounder"}</span>
              </div>
              {playerEmailNorm && (
                <div className="inline-flex items-center gap-1 text-[11px] text-sky-300 mt-1 truncate">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span className="truncate">{playerEmailNorm}</span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsEditing((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-black cursor-pointer shrink-0"
          >
            {isEditing ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>रद्द</span>
              </>
            ) : (
              <>
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </>
            )}
          </button>
        </div>

        {isEditing && (
          <form
            onSubmit={handleSaveEdit}
            className="bg-slate-950 rounded-2xl p-3.5 border border-amber-400/35 space-y-2.5"
          >
            <div className="text-[11px] font-black text-amber-300">
              Edit Profile & Gmail Login Mapping
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  खेळाडूचे नाव
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  Role
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="Batsman">Batsman</option>
                  <option value="Bowler">Bowler</option>
                  <option value="All-rounder">All-rounder</option>
                  <option value="Wicket-keeper">Wicket-keeper</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-sky-300 mb-1">
                  Gmail ID (Login Mapping)
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="player@gmail.com"
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  Photo URL
                </label>
                <input
                  type="text"
                  value={editPhotoUrl}
                  onChange={(e) => setEditPhotoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>सेव्ह करा</span>
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
          {[
            { id: "overview", label: "Overview" },
            { id: "stats", label: "Statistics" },
            { id: "linked", label: "Clubs & Teams" }
          ].map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setMainTab(tb.id)}
              className={`py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                mainTab === tb.id
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>
      </div>
      {/* === SECTION 05: PROFILE HEADER CARD & EDIT MODE END === */}

      {/* === SECTION 06: TAB 1 — PLAYER OVERVIEW (FORM, STATS & BEST AGAINST) START === */}
      {mainTab === "overview" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Matches
              </div>
              <div className="text-lg font-black text-white mt-0.5">
                {stats.matchesPlayed}
              </div>
            </div>
            <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800">
              <div className="text-[10px] font-bold uppercase text-amber-300">
                Total Runs
              </div>
              <div className="text-lg font-black text-amber-300 mt-0.5">
                {stats.runs}
              </div>
            </div>
            <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800">
              <div className="text-[10px] font-bold uppercase text-emerald-300">
                Wickets
              </div>
              <div className="text-lg font-black text-emerald-300 mt-0.5">
                {stats.wickets}
              </div>
            </div>
            <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800">
              <div className="text-[10px] font-bold uppercase text-purple-300">
                Best Bowl
              </div>
              <div className="text-lg font-black text-purple-300 mt-0.5">
                {stats.bestBowlingText}
              </div>
            </div>
          </div>

          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
            <div className="font-black text-amber-300 uppercase flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              <span>Recent Form</span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-300">
                  Bat (Recent)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {stats.recentBatBadges.length > 0 ? (
                    stats.recentBatBadges.map((b, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 text-[11px] font-black"
                      >
                        {b}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-500">-</span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-300">
                  Bowl (Recent)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {stats.recentBowlBadges.length > 0 ? (
                    stats.recentBowlBadges.map((w, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-black"
                      >
                        {w}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-500">-</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300 uppercase flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" />
              <span>Performance Highlights</span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Best Against</span>
              <strong className="text-white">{stats.bestOpponent}</strong>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Highest Score</span>
              <strong className="text-amber-300">{stats.highestScore}</strong>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Strike Rate / Economy</span>
              <strong className="text-slate-100">
                SR {stats.strikeRate} • Eco {stats.economy}
              </strong>
            </div>
          </div>

          {isNormalUserView && liveMatches.length > 0 && (
            <div className="bg-slate-900 rounded-2xl p-4 border border-emerald-500/30 space-y-2">
              <div className="font-black text-emerald-300 uppercase">
                Live Matches ({liveMatches.length})
              </div>
              {liveMatches.map((lm) => (
                <div
                  key={lm.id}
                  onClick={() =>
                    typeof onOpenMatch === "function" && onOpenMatch(lm.id)
                  }
                  className="bg-slate-950 rounded-xl p-2.5 border border-slate-800 flex items-center justify-between cursor-pointer hover:border-emerald-400/50"
                >
                  <span className="font-black text-white truncate">
                    {lm.tournamentName} • Match #{lm.matchNumber || 1}
                  </span>
                  <span className="text-[10px] font-black text-emerald-300 uppercase">
                    LIVE →
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* === SECTION 06: TAB 1 — PLAYER OVERVIEW (FORM, STATS & BEST AGAINST) END === */}

      {/* === SECTION 07: TAB 2 — STATISTICS (BAT | BOWL | FIELD | MATCH-WISE) START === */}
      {mainTab === "stats" && (
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
          <div className="grid grid-cols-4 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {[
              { id: "bat", label: "Bat" },
              { id: "bowl", label: "Bowl" },
              { id: "field", label: "Field" },
              { id: "matches", label: "Matches" }
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatsSubTab(st.id)}
                className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${
                  statsSubTab === st.id
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {statsSubTab === "bat" && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Runs</div>
                <div className="text-base font-black text-amber-300">
                  {stats.runs}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Balls</div>
                <div className="text-base font-black text-white">
                  {stats.balls}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Strike Rate</div>
                <div className="text-base font-black text-sky-300">
                  {stats.strikeRate}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">4s</div>
                <div className="text-base font-black text-white">
                  {stats.fours}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">6s</div>
                <div className="text-base font-black text-amber-300">
                  {stats.sixes}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Avg</div>
                <div className="text-base font-black text-white">
                  {stats.battingAvg}
                </div>
              </div>
            </div>
          )}

          {statsSubTab === "bowl" && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Wickets</div>
                <div className="text-base font-black text-emerald-300">
                  {stats.wickets}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Overs</div>
                <div className="text-base font-black text-white">
                  {formatOversFromBalls(stats.ballsBowled, 6)}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Economy</div>
                <div className="text-base font-black text-amber-300">
                  {stats.economy}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Runs Given</div>
                <div className="text-base font-black text-white">
                  {stats.runsConceded}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Dot Balls</div>
                <div className="text-base font-black text-sky-300">
                  {stats.dotBallsBowled}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Best</div>
                <div className="text-base font-black text-purple-300">
                  {stats.bestBowlingText}
                </div>
              </div>
            </div>
          )}

          {statsSubTab === "field" && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Catches</div>
                <div className="text-base font-black text-white">
                  {stats.catches}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Run Outs</div>
                <div className="text-base font-black text-amber-300">
                  {stats.runOuts}
                </div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Stumpings</div>
                <div className="text-base font-black text-emerald-300">
                  {stats.stumpings}
                </div>
              </div>
            </div>
          )}

          {statsSubTab === "matches" && (
            <div className="space-y-2">
              {stats.matchWiseRows.length > 0 ? (
                stats.matchWiseRows.map((mw) => (
                  <div
                    key={mw.matchId}
                    onClick={() =>
                      typeof onOpenMatch === "function" && onOpenMatch(mw.matchId)
                    }
                    className="bg-slate-950 rounded-xl p-2.5 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer hover:border-amber-400/40"
                  >
                    <div className="min-w-0">
                      <div className="font-black text-white truncate">
                        {mw.vsLabel}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {mw.tournamentName} • {mw.date}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className="text-amber-300 font-black">
                        {mw.runs}({mw.balls})
                      </div>
                      <div className="text-[10px] text-emerald-300">
                        {mw.wickets}W / {mw.runsConceded}R
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-slate-400">
                  मॅच-वाईज नोंद उपलब्ध नाही.
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {/* === SECTION 07: TAB 2 — STATISTICS (BAT | BOWL | FIELD | MATCH-WISE) END === */}

      {/* === SECTION 08: TAB 3 — ASSOCIATED CLUBS, TEAMS, TOURNAMENTS & MATCHES START === */}
      {mainTab === "linked" && (
        <div className="space-y-3">
          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              <span>Clubs ({associatedClubs.length})</span>
            </div>
            {associatedClubs.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {associatedClubs.map((cName) => (
                  <span
                    key={cName}
                    className="px-3 py-1 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  >
                    {cName}
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">कोणत्याही क्लबशी जोडलेले नाही.</div>
            )}
          </div>

          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>Teams ({associatedTeams.length})</span>
            </div>
            {associatedTeams.length > 0 ? (
              <div className="space-y-1.5">
                {associatedTeams.map((tm) => (
                  <div
                    key={tm.id}
                    className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between"
                  >
                    <span className="font-black text-white">{tm.name}</span>
                    <span className="text-[10px] text-slate-400">
                      {tm.shortName || tm.teamCode}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">कोणत्याही संघात जोडलेले नाही.</div>
            )}
          </div>

          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" />
              <span>Tournaments ({associatedTournaments.length})</span>
            </div>
            {associatedTournaments.length > 0 ? (
              <div className="space-y-1.5">
                {associatedTournaments.map((trn) => (
                  <div
                    key={trn.id}
                    className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between"
                  >
                    <span className="font-black text-white">{trn.name}</span>
                    <span className="text-[10px] text-slate-400">
                      {trn.season}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">कोणत्याही स्पर्धेत जोडलेले नाही.</div>
            )}
          </div>

          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Matches ({associatedMatches.length})</span>
            </div>
            {associatedMatches.length > 0 ? (
              <div className="space-y-1.5">
                {associatedMatches.map((m) => (
                  <div
                    key={m.id}
                    onClick={() =>
                      typeof onOpenMatch === "function" && onOpenMatch(m.id)
                    }
                    className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between cursor-pointer hover:border-amber-400/40"
                  >
                    <span className="font-black text-white truncate">
                      {m.tournamentName} • Match #{m.matchNumber || 1}
                    </span>
                    <span className="text-[10px] uppercase font-bold text-amber-300">
                      {m.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">कोणत्याही सामन्यांची नोंद नाही.</div>
            )}
          </div>
        </div>
      )}
      {/* === SECTION 08: TAB 3 — ASSOCIATED CLUBS, TEAMS, TOURNAMENTS & MATCHES END === */}
    </div>
  );
}



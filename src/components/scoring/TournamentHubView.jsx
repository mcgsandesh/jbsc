// src/components/scoring/TournamentHubView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Trophy,
  Plus,
  Pencil,
  Trash2,
  ArrowLeft,
  Calendar,
  Users,
  Gavel,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Award
} from "lucide-react";
import {
  MATCH_FORMATS,
  getTournaments,
  createTournament,
  updateTournament,
  deleteTournament,
  addTournamentGroup,
  addTeamToTournament,
  removeTeamFromTournament,
  getTeams,
  getPlayers,
  getMatches,
  computeGroupPointsTable,
  formatOversFromBalls
} from "../../services/scoringLocalEngine";
import { readClubsCache, normalizeClubId } from "../../services/clubAccessService";
import { pushClubBundleToFirebase } from "../../services/scoringCloudSync";
import { uploadToImgbb } from "../../services/imageUploadService";
import { showSuccess, showError } from "../../utils/alert";
import { db } from "../../config/firebase";
import {
  fetchTournamentAwardsOnce,
  buildTournamentStatsAndAwardLists,
  saveUserSelectedTournamentAwards
} from "../../services/tournamentAwardsAndSync";
import TournamentAwardsAndStatsPanel from "./TournamentAwardsAndStatsPanel";
import EndTournamentPopupModal from "./EndTournamentPopupModal";

const PRESET_GROUPS = ["Group A", "Group B", "Group C", "Group D"];

// === SECTION 01: AVATAR & LOGO CIRCLE HELPER FOR HOME PODIUM & MATCHES START ===
function getMediaUrl(obj = {}) {
  return (
    obj?.photoUrl ||
    obj?.avatarUrl ||
    obj?.imageUrl ||
    obj?.logoUrl ||
    obj?.photo ||
    obj?.avatar ||
    obj?.image ||
    obj?.logo ||
    ""
  );
}

function HomeCircleMedia({
  name = "",
  obj = null,
  sizeClass = "w-14 h-14",
  ringClass = "border-amber-400/50"
}) {
  const [imgErr, setImgErr] = useState(false);
  const src = getMediaUrl(obj || {});

  useEffect(() => {
    setImgErr(false);
  }, [src]);

  const initials =
    String(name || obj?.name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "?";

  if (src && !imgErr) {
    return (
      <img
        src={src}
        alt={name || obj?.name || "Media"}
        onError={() => setImgErr(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-slate-950 border-2 ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-slate-800 border-2 ${ringClass} text-amber-300 text-xs font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}
// === SECTION 01: AVATAR & LOGO CIRCLE HELPER FOR HOME PODIUM & MATCHES END ===

export default function TournamentHubView({
  selectedTournamentId = "",
  onSelectTournament,
  onTournamentScopeChange,
  onOpenTeamsView,
  onOpenMatchesView
}) {
  // === SECTION 02: COMPONENT STATE START ===
  const [tournaments, setTournaments] = useState([]);
  const [clubs, setClubs] = useState(() => readClubsCache());
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [savedAwardsDoc, setSavedAwardsDoc] = useState(null);
  const [endTournamentModalOpen, setEndTournamentModalOpen] = useState(false);
  const [pendingDeleteTournamentId, setPendingDeleteTournamentId] = useState("");

  const [groupManageModalOpen, setGroupManageModalOpen] = useState(false);

  // Top level: "list" | "form" | "tournament_detail"
  const [viewMode, setViewMode] = useState("list");
  const [activeTournamentId, setActiveTournamentId] = useState(
    selectedTournamentId || ""
  );

  // Inside Tournament Detail: "home" | "points" | "statistics"
  const [detailTab, setDetailTab] = useState("home");

  // Tournament Create/Edit Form State
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [club, setClub] = useState("JBSC");
  const [clubIdInput, setClubIdInput] = useState("");
  const [season, setSeason] = useState("2026");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [mode, setMode] = useState("league"); // "league" | "single"
  const [format, setFormat] = useState(MATCH_FORMATS.ONE_DAY); // "one_day" | "test"
  const [selectedGroups, setSelectedGroups] = useState(["Group A", "Group B"]);
  const [customGroupInput, setCustomGroupInput] = useState("");

  // Points Sub-View State (Create Group + Add/Remove Team in Group)
  const [newPointGroupName, setNewPointGroupName] = useState("");
  const [selectedPointGroup, setSelectedPointGroup] = useState("");
  const [teamToAddInPointGroup, setTeamToAddInPointGroup] = useState("");
  // === SECTION 02: COMPONENT STATE END ===

  // #region SECTION 03: DATA LOAD & DERIVED STATE
  // === SECTION 03: DATA LOAD & DERIVED STATE START ===
  const syncTournamentBundleToCloud = async (targetClubId, nextTournaments) => {
    const cleanCid = normalizeClubId(targetClubId || "", "");
    console.log("[LOG][TournamentHubView] syncTournamentBundleToCloud:", {
      targetClubId,
      cleanCid,
      hasDb: Boolean(db),
      tournamentsCount: Array.isArray(nextTournaments) ? nextTournaments.length : 0
    });
    if (!db || !cleanCid) return;
    try {
      const res = await pushClubBundleToFirebase(db, cleanCid, {
        tournaments: nextTournaments
      });
      console.log("[LOG][TournamentHubView] pushClubBundleToFirebase result:", res);
    } catch (err) {
      console.warn("[TOURNAMENT_BUNDLE_SYNC]", err?.message || err);
    }
  };

  const refreshAll = () => {
    const trnList = getTournaments();
    const clubList = readClubsCache();
    const tmList = getTeams();
    const plList = getPlayers();
    const mtList = getMatches();

    console.log("[LOG][TournamentHubView] refreshAll:", {
      tournamentsCount: trnList.length,
      clubsCount: clubList.length,
      teamsCount: tmList.length,
      playersCount: plList.length,
      matchesCount: mtList.length
    });

    setTournaments(trnList);
    setClubs(clubList);
    setTeams(tmList);
    setPlayers(plList);
    setMatches(mtList);

    if (
      selectedTournamentId &&
      trnList.some((t) => t.id === selectedTournamentId)
    ) {
      setActiveTournamentId(selectedTournamentId);
    }
  };

  useEffect(() => {
    let active = true;
    refreshAll();

    const hydrateTournamentsFromCloudIfEmpty = async () => {
      const localTrns = getTournaments();
      console.log("[LOG][TournamentHubView] hydrateCheck:", {
        localTournamentsCount: localTrns.length,
        hasDb: Boolean(db)
      });
      if (localTrns.length > 0 || !db) return;

      try {
        const { syncTournamentsFromFirebase } = await import(
          "../../services/scoringLocalEngine"
        );
        const res = await syncTournamentsFromFirebase({ force: true });
        console.log("[LOG][TournamentHubView] hydrateResult:", {
          ok: Boolean(res?.ok),
          fetchedCount: Array.isArray(res?.tournaments) ? res.tournaments.length : 0
        });
        if (active && res?.ok && Array.isArray(res.tournaments)) {
          setTournaments(res.tournaments);
        }
      } catch (err) {
        console.warn("[LOG][TournamentHubView] hydrateErr:", err?.message || err);
      }
    };

    hydrateTournamentsFromCloudIfEmpty();
    return () => {
      active = false;
    };
  }, [selectedTournamentId]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || null,
    [tournaments, activeTournamentId]
  );

  useEffect(() => {
    let active = true;
    const loadSavedAwards = async () => {
      if (!activeTournament?.id || !db) {
        if (active) setSavedAwardsDoc(null);
        return;
      }
      const docData = await fetchTournamentAwardsOnce(db, activeTournament.id);
      if (active) setSavedAwardsDoc(docData);
    };
    loadSavedAwards();
    return () => {
      active = false;
    };
  }, [activeTournament?.id]);

  useEffect(() => {
    if (activeTournament?.groups?.length > 0) {
      setSelectedPointGroup((prev) =>
        activeTournament.groups.includes(prev)
          ? prev
          : activeTournament.groups[0]
      );
    } else {
      setSelectedPointGroup("");
    }
  }, [activeTournament]);

  const teamMap = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t])),
    [teams]
  );

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const tournamentTeams = useMemo(() => {
    if (!activeTournament) return [];
    const list = (activeTournament.tournamentTeamIds || [])
      .map((id) => teamMap[id])
      .filter(Boolean);
    console.log("[LOG][TournamentHubView] tournamentTeams:", {
      tournamentId: activeTournament.id,
      club: activeTournament.club,
      clubId: activeTournament.clubId,
      rawIds: activeTournament.tournamentTeamIds || [],
      resolvedCount: list.length
    });
    return list;
  }, [activeTournament, teamMap]);

  const tournamentMatches = useMemo(() => {
    if (!activeTournament) return [];
    return matches.filter((m) => m.tournamentId === activeTournament.id);
  }, [matches, activeTournament]);

  const pointsByGroup = useMemo(() => {
    if (!activeTournament) return {};
    return computeGroupPointsTable(activeTournament, matches, teams);
  }, [activeTournament, matches, teams]);

  const homeSummaryBundle = useMemo(() => {
    const { fullStats, batsmanCandidates, bowlerCandidates } =
      buildTournamentStatsAndAwardLists(tournamentMatches, playerMap);

    const topBatter = batsmanCandidates?.[0] || null;
    const topBowler = bowlerCandidates?.[0] || null;
    const totalSixes = (fullStats || []).reduce(
      (s, r) => s + Number(r.sixes || 0),
      0
    );
    const totalFours = (fullStats || []).reduce(
      (s, r) => s + Number(r.fours || 0),
      0
    );

    return { topBatter, topBowler, totalSixes, totalFours };
  }, [tournamentMatches, playerMap]);
  // === SECTION 03: DATA LOAD & DERIVED STATE END ===
  // #endregion

  // === SECTION 04: FORM, END-TOURNAMENT & TOURNAMENT HANDLERS START ===
  const resetForm = () => {
    const cachedClubs = readClubsCache();
    const firstClub = cachedClubs[0] || null;
    setEditingId(null);
    setName("");
    setClub(firstClub?.name || firstClub?.id || "JBSC");
    setClubIdInput(firstClub?.id || "");
    setSeason("2026");
    setStartDate("");
    setEndDate("");
    setBannerUrl("");
    setUploadingBanner(false);
    setMode("league");
    setFormat(MATCH_FORMATS.ONE_DAY);
    setSelectedGroups(["Group A", "Group B"]);
    setCustomGroupInput("");
  };

  const openCreateSubView = () => {
    resetForm();
    setViewMode("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openEditSubView = (trn) => {
    setEditingId(trn.id);
    setName(trn.name || "");
    setClub(trn.club || trn.clubId || "JBSC");
    setClubIdInput(trn.clubId || trn.club || "");
    setSeason(trn.season || "2026");
    setStartDate(trn.startDate || "");
    setEndDate(trn.endDate || "");
    setBannerUrl(trn.bannerUrl || "");
    setUploadingBanner(false);
    setMode(trn.mode === "single" ? "single" : "league");
    setFormat(
      trn.format === MATCH_FORMATS.TEST
        ? MATCH_FORMATS.TEST
        : MATCH_FORMATS.ONE_DAY
    );
    setSelectedGroups(
      Array.isArray(trn.groups) && trn.groups.length > 0
        ? trn.groups
        : ["Group A", "Group B"]
    );
    setCustomGroupInput("");
    setViewMode("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openTournamentDetail = (trnId, initialTab = "home") => {
    setActiveTournamentId(trnId);
    setDetailTab(initialTab);
    setViewMode("tournament_detail");
    if (onSelectTournament) onSelectTournament(trnId);
    if (onTournamentScopeChange) onTournamentScopeChange(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleGroupSelection = (grpName) => {
    setSelectedGroups((prev) => {
      if (prev.includes(grpName)) {
        return prev.length > 1 ? prev.filter((g) => g !== grpName) : prev;
      }
      return [...prev, grpName];
    });
  };

  const handleAddQuickGroup = () => {
    const clean = customGroupInput.trim();
    if (!clean) return;
    if (!selectedGroups.includes(clean)) {
      setSelectedGroups((prev) => [...prev, clean]);
    }
    setCustomGroupInput("");
  };

  const handleBannerUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    try {
      const prefix = `BANNER_${name || club || "TOURNAMENT"}`;
      const url = await uploadToImgbb(file, {
        maxWidth: 1000,
        quality: 0.78,
        namePrefix: prefix
      });
      setBannerUrl(url);
      showSuccess("बॅनर अपलोड झाले", "बॅनर कॉम्प्रेस होऊन सेव्ह झाले आहे.");
    } catch (err) {
      console.error(err);
      showError("अपलोड त्रुटी", err.message || "बॅनर अपलोड करता आले नाही.");
    } finally {
      setUploadingBanner(false);
    }
  };

  const resolveSelectedClubPair = () => {
    const rawCid = String(clubIdInput || "").trim();
    const rawClub = String(club || "").trim();
    const matchedClubObj = (clubs || []).find((c) => {
      const cId = String(c?.id || "").trim().toLowerCase();
      const cName = String(c?.name || "").trim().toLowerCase();
      const cShort = String(c?.shortName || "").trim().toLowerCase();
      return (
        (rawCid && (cId === rawCid.toLowerCase() || cName === rawCid.toLowerCase() || cShort === rawCid.toLowerCase())) ||
        (rawClub && (cId === rawClub.toLowerCase() || cName === rawClub.toLowerCase() || cShort === rawClub.toLowerCase()))
      );
    });

    const resolvedClubId = normalizeClubId(
      matchedClubObj?.id || rawCid || rawClub || "JBSC",
      "JBSC"
    );
    const resolvedClubName = String(
      matchedClubObj?.name || rawClub || resolvedClubId
    ).trim();

    return { resolvedClubId, resolvedClubName };
  };

  const handleSaveTournament = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      showError("नाव आवश्यक आहे", "कृपया स्पर्धेचे नाव लिहा.");
      return;
    }

    const { resolvedClubId, resolvedClubName } = resolveSelectedClubPair();
    const finalGroups =
      mode === "league"
        ? selectedGroups.length > 0
          ? selectedGroups
          : ["Group A", "Group B"]
        : [];

    console.log("[LOG][TournamentHubView] handleSaveTournament start:", {
      editingId,
      name: name.trim(),
      resolvedClubId,
      resolvedClubName,
      finalGroups
    });

    if (editingId) {
      const existing = tournaments.find((t) => t.id === editingId);
      const nextGroupTeams = { ...(existing?.groupTeams || {}) };
      finalGroups.forEach((g) => {
        if (!nextGroupTeams[g]) nextGroupTeams[g] = [];
      });

      const updated = updateTournament(editingId, {
        name: name.trim(),
        club: resolvedClubName,
        clubId: resolvedClubId,
        season: season.trim() || "2026",
        startDate,
        endDate,
        bannerUrl: bannerUrl.trim(),
        mode,
        format,
        groups: finalGroups,
        groupTeams: nextGroupTeams
      });
      console.log("[LOG][TournamentHubView] updated tournament:", updated);

      refreshAll();
      await syncTournamentBundleToCloud(resolvedClubId, getTournaments());
      setViewMode(updated ? "tournament_detail" : "list");
      setDetailTab("home");
      resetForm();
      showSuccess("अपडेट झाले", "स्पर्धेची माहिती अपडेट केली आहे.");
    } else {
      const created = createTournament({
        name: name.trim(),
        club: resolvedClubName,
        clubId: resolvedClubId,
        season: season.trim() || "2026",
        startDate,
        endDate,
        bannerUrl: bannerUrl.trim(),
        mode,
        format,
        groups: finalGroups
      });
      console.log("[LOG][TournamentHubView] created tournament:", created);

      refreshAll();
      await syncTournamentBundleToCloud(resolvedClubId, getTournaments());
      if (created) {
        setActiveTournamentId(created.id);
        if (onSelectTournament) onSelectTournament(created.id);
        setDetailTab("home");
        setViewMode("tournament_detail");
      } else {
        setViewMode("list");
      }
      resetForm();
      showSuccess("स्पर्धा तयार झाली", "नवीन स्पर्धा यशस्वीपणे सेव्ह झाली आहे.");
    }
  };

  const handleSaveEndTournamentSelection = async (payload) => {
    if (!activeTournament?.id) return;

    updateTournament(activeTournament.id, {
      winnerTeamId: payload.winnerTeamId || "",
      runnerTeamId: payload.runnerTeamId || "",
      playerOfTournament: payload.playerOfTournament || null,
      bestBatsman: payload.bestBatsman || null,
      bestBowler: payload.bestBowler || null,
      status: "completed"
    });

    if (db) {
      const bundle = buildTournamentStatsAndAwardLists(
        tournamentMatches,
        playerMap
      );
      await saveUserSelectedTournamentAwards(
        db,
        activeTournament.id,
        activeTournament.name || "",
        {
          winnerTeam: payload.winnerTeamId
            ? {
                teamId: payload.winnerTeamId,
                name: payload.winnerTeamName
              }
            : null,
          runnerTeam: payload.runnerTeamId
            ? {
                teamId: payload.runnerTeamId,
                name: payload.runnerTeamName
              }
            : null,
          manOfTheSeries: payload.playerOfTournament || null,
          bestBatsman: payload.bestBatsman || null,
          bestBowler: payload.bestBowler || null
        },
        bundle
      );
      await syncTournamentBundleToCloud(
        activeTournament.clubId || activeTournament.club,
        getTournaments()
      );
    }

    setSavedAwardsDoc((prev) => ({
      ...(prev || {}),
      winnerTeamId: payload.winnerTeamId || "",
      runnerTeamId: payload.runnerTeamId || "",
      playerOfTournament: payload.playerOfTournament || null,
      selectedAwards: {
        ...(prev?.selectedAwards || {}),
        manOfTheSeries: payload.playerOfTournament || null
      },
      updatedAt: new Date().toISOString()
    }));

    refreshAll();
    showSuccess(
      "सेव्ह झाले",
      "Winner, Runner आणि Player Of Tournament सेव्ह केले आहेत."
    );
  };

  const handleDeleteTournament = (trn) => {
    if (!trn?.id) return;
    setPendingDeleteTournamentId(trn.id);
  };

  const confirmDeleteTournamentNow = async (trn) => {
    if (!trn?.id) return;
    const targetCid = trn.clubId || trn.club;
    deleteTournament(trn.id);
    if (activeTournamentId === trn.id) {
      setActiveTournamentId("");
      setViewMode("list");
    }
    if (selectedTournamentId === trn.id && onSelectTournament) {
      onSelectTournament("");
    }
    refreshAll();
    await syncTournamentBundleToCloud(targetCid, getTournaments());
    showSuccess("डिलीट झाले", `"${trn.name}" स्पर्धा काढून टाकली आहे.`);
  };

  const handleCreatePointGroup = async () => {
    if (!activeTournament || !newPointGroupName.trim()) {
      showError("ग्रुप नाव आवश्यक", "कृपया नवीन ग्रुप नाव लिहा (उदा. Group C).");
      return;
    }
    const clean = newPointGroupName.trim();
    addTournamentGroup(activeTournament.id, clean);
    setNewPointGroupName("");
    setSelectedPointGroup(clean);
    refreshAll();
    await syncTournamentBundleToCloud(
      activeTournament.clubId || activeTournament.club,
      getTournaments()
    );
    showSuccess("ग्रुप तयार", `"${clean}" ग्रुप तयार केला आहे.`);
  };

  const handleAddTeamInPointGroup = async () => {
    if (!activeTournament || !selectedPointGroup || !teamToAddInPointGroup) {
      showError("निवड अपूर्ण", "कृपया ग्रुप आणि संघ निवडा.");
      return;
    }
    addTeamToTournament(
      activeTournament.id,
      teamToAddInPointGroup,
      selectedPointGroup
    );
    setTeamToAddInPointGroup("");
    refreshAll();
    await syncTournamentBundleToCloud(
      activeTournament.clubId || activeTournament.club,
      getTournaments()
    );
    showSuccess("संघ जोडला", `${selectedPointGroup} मध्ये संघ जोडला.`);
  };

  const handleRemoveTeamFromPointGroup = async (tid) => {
    if (!activeTournament || !selectedPointGroup) return;
    removeTeamFromTournament(activeTournament.id, tid, selectedPointGroup);
    refreshAll();
    await syncTournamentBundleToCloud(
      activeTournament.clubId || activeTournament.club,
      getTournaments()
    );
    showSuccess("संघ काढला", `${selectedPointGroup} मधून संघ काढला.`);
  };
  // === SECTION 04: FORM, END-TOURNAMENT & TOURNAMENT HANDLERS END ===

  // === SECTION 05: SUB-VIEW CREATE / EDIT TOURNAMENT START ===
  if (viewMode === "form") {
    return (
      <div className="space-y-3.5 text-white">
        <div className="flex items-center justify-between bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm sm:text-base font-black">
              {editingId ? "स्पर्धा माहिती एडिट करा" : "नवीन स्पर्धा तयार करा"}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewMode("list");
              resetForm();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>मागे</span>
          </button>
        </div>

        <form
          onSubmit={handleSaveTournament}
          className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Tournament Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="उदा. BOXT20 League 2026"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Club / Organizer
              </label>
              <input
                type="text"
                list="tournament-hub-clubs-list"
                value={club}
                onChange={(e) => {
                  const val = e.target.value;
                  setClub(val);
                  const matched = (clubs || []).find(
                    (c) =>
                      String(c?.name || "").toLowerCase() === val.trim().toLowerCase() ||
                      String(c?.id || "").toLowerCase() === val.trim().toLowerCase()
                  );
                  if (matched?.id) setClubIdInput(matched.id);
                }}
                placeholder="उदा. JBSC"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
              <datalist id="tournament-hub-clubs-list">
                {(clubs || []).map((c) => (
                  <option key={c.id || c.name} value={c.name || c.id}>
                    {c.id || ""}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Club ID (उदा. JBSC-C101)
              </label>
              <input
                type="text"
                list="tournament-hub-clubids-list"
                value={clubIdInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setClubIdInput(val);
                  const matched = (clubs || []).find(
                    (c) =>
                      String(c?.id || "").toLowerCase() === val.trim().toLowerCase()
                  );
                  if (matched?.name && !club.trim()) setClub(matched.name);
                }}
                placeholder="उदा. JBSC-C101"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm font-mono text-amber-300"
              />
              <datalist id="tournament-hub-clubids-list">
                {(clubs || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name || ""}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Season
              </label>
              <input
                type="text"
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                placeholder="उदा. 2026"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>

            <div className="sm:col-span-2 space-y-2 bg-slate-950/80 p-3 rounded-2xl border border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-200">
                  Tournament Banner (Auto-Compress)
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer shrink-0">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>
                    {uploadingBanner
                      ? "अपलोड..."
                      : bannerUrl
                      ? "फोटो बदला"
                      : "फोटो अपलोड करा"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingBanner}
                    onChange={handleBannerUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {bannerUrl && (
                <div className="relative w-full h-28 rounded-xl overflow-hidden border border-slate-700 bg-black">
                  <img
                    src={bannerUrl}
                    alt="Banner preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
            <div className="text-xs font-black text-amber-300">
              स्पर्धेचा डाव प्रकार (One Day / Test)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormat(MATCH_FORMATS.ONE_DAY)}
                className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                  format === MATCH_FORMATS.ONE_DAY
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-900 text-slate-300 border-slate-700"
                }`}
              >
                One Day
              </button>
              <button
                type="button"
                onClick={() => setFormat(MATCH_FORMATS.TEST)}
                className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                  format === MATCH_FORMATS.TEST
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-900 text-slate-300 border-slate-700"
                }`}
              >
                Test (2 Innings/Side)
              </button>
            </div>
          </div>

          <div className="space-y-3 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
            <div className="text-xs font-black text-amber-300">
              स्पर्धेचा रचना प्रकार (Mode)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("league")}
                className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                  mode === "league"
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-900 text-slate-300 border-slate-700"
                }`}
              >
                League (Groups + NRR)
              </button>
              <button
                type="button"
                onClick={() => setMode("single")}
                className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                  mode === "single"
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-900 text-slate-300 border-slate-700"
                }`}
              >
                Single / Knockout
              </button>
            </div>

            {mode === "league" && (
              <div className="space-y-2 pt-1">
                <div className="text-[11px] font-bold text-slate-300">
                  Groups निवडा (Tap to Toggle):
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...PRESET_GROUPS, ...selectedGroups])).map(
                    (grp) => {
                      const active = selectedGroups.includes(grp);
                      return (
                        <button
                          key={grp}
                          type="button"
                          onClick={() => toggleGroupSelection(grp)}
                          className={`px-3 py-1 rounded-full text-xs font-black border cursor-pointer transition ${
                            active
                              ? "bg-amber-400 text-slate-950 border-amber-300"
                              : "bg-slate-900 text-slate-400 border-slate-700 hover:text-white"
                          }`}
                        >
                          {active ? `✓ ${grp}` : grp}
                        </button>
                      );
                    }
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={customGroupInput}
                    onChange={(e) => setCustomGroupInput(e.target.value)}
                    placeholder="नवीन नाव (उदा. Group E)"
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddQuickGroup}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setViewMode("list");
                resetForm();
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
            >
              रद्द करा
            </button>
            <button
              type="submit"
              disabled={uploadingBanner}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingId ? "बदल सेव्ह करा" : "स्पर्धा सेव्ह करा"}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }
  // === SECTION 05: SUB-VIEW CREATE / EDIT TOURNAMENT END ===

  // === SECTION 06: SUB-VIEW TOURNAMENT DETAIL (HOME | TEAMS | MATCHES | POINTS | STATISTICS) START ===
  if (viewMode === "tournament_detail" && activeTournament) {
    const pointGroupNames = activeTournament.groups || [];
    const activePointRows = pointsByGroup[selectedPointGroup] || [];
    const activePointTeamIds =
      activeTournament.groupTeams?.[selectedPointGroup] || [];

    const winnerTeamObj = activeTournament.winnerTeamId
      ? teamMap[activeTournament.winnerTeamId]
      : null;
    const runnerTeamObj = activeTournament.runnerTeamId
      ? teamMap[activeTournament.runnerTeamId]
      : null;
    const potData =
      activeTournament.playerOfTournament ||
      savedAwardsDoc?.playerOfTournament ||
      savedAwardsDoc?.selectedAwards?.manOfTheSeries ||
      null;
    const potPlayerObj = potData?.playerId ? playerMap[potData.playerId] : null;

    return (
      <div className="space-y-3.5 text-white">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setViewMode("list");
              if (onTournamentScopeChange) onTournamentScopeChange(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>स्पर्धा यादी</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEndTournamentModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border border-amber-400/40 text-xs font-black cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Winner / POT</span>
            </button>

            <button
              type="button"
              onClick={() => openEditSubView(activeTournament)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </div>

        {/* Context-Aware Tournament Sub-View Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap bg-slate-900 p-1.5 rounded-2xl border border-slate-800 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => setDetailTab("home")}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
              detailTab === "home"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800/80 text-slate-300 hover:text-white"
            }`}
          >
            Home
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenTeamsView && onOpenTeamsView(activeTournament.id)
            }
            className="shrink-0 px-3.5 py-2 rounded-xl text-xs font-black bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            Teams ({tournamentTeams.length})
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenMatchesView && onOpenMatchesView(activeTournament.id)
            }
            className="shrink-0 px-3.5 py-2 rounded-xl text-xs font-black bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            Matches ({tournamentMatches.length})
          </button>

          <button
            type="button"
            onClick={() => setDetailTab("points")}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
              detailTab === "points"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800/80 text-slate-300 hover:text-white"
            }`}
          >
            Points
          </button>

          <button
            type="button"
            onClick={() => setDetailTab("statistics")}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
              detailTab === "statistics"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800/80 text-slate-300 hover:text-white"
            }`}
          >
            Statistics
          </button>
        </div>

        {/* 1.1 HOME SUB-VIEW (PODIUM + TOP PLAYERS + BOUNDARIES + RECENT MATCHES) */}
        {detailTab === "home" && (
          <div className="space-y-3.5">
            {/* Banner + Title + Winner / POT / Runner Podium */}
            <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
              {activeTournament.bannerUrl && (
                <div className="w-full h-28 bg-black overflow-hidden">
                  <img
                    src={activeTournament.bannerUrl}
                    alt={activeTournament.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
                      {activeTournament.clubId || activeTournament.club} • Season {activeTournament.season}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                      {activeTournament.format === MATCH_FORMATS.TEST
                        ? "Test"
                        : "One Day"}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setEndTournamentModalOpen(true)}
                    className="text-[11px] font-black text-amber-300 hover:underline cursor-pointer"
                  >
                    {winnerTeamObj || potData
                      ? "बदला (Winner / POT)"
                      : "+ Winner & POT निवडा"}
                  </button>
                </div>

                <h1 className="text-lg sm:text-xl font-black text-white">
                  {activeTournament.name}
                </h1>

                {/* Podium Row: PLAYER (POT) | WINNER | RUNNER */}
                <div className="grid grid-cols-3 items-end gap-2 bg-slate-950/90 p-3 rounded-2xl border border-slate-800">
                  {/* Left: PLAYER (POT) */}
                  <button
                    type="button"
                    onClick={() => setEndTournamentModalOpen(true)}
                    className="flex flex-col items-center gap-1.5 text-center cursor-pointer group"
                  >
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/40 text-[9px] font-black uppercase">
                      PLAYER
                    </span>
                    <HomeCircleMedia
                      name={potData?.name || potPlayerObj?.name || "POT"}
                      obj={potPlayerObj || { name: potData?.name }}
                      sizeClass="w-12 h-12"
                      ringClass="border-purple-400/60"
                    />
                    <span className="text-[11px] font-black text-white line-clamp-1 group-hover:text-amber-300">
                      {potData?.name || potPlayerObj?.name || "Select Player"}
                    </span>
                  </button>

                  {/* Center: WINNER */}
                  <button
                    type="button"
                    onClick={() => setEndTournamentModalOpen(true)}
                    className="flex flex-col items-center gap-1.5 text-center cursor-pointer group"
                  >
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                      WINNER
                    </span>
                    <HomeCircleMedia
                      name={winnerTeamObj?.name || "Winner"}
                      obj={winnerTeamObj}
                      sizeClass="w-16 h-16"
                      ringClass="border-amber-400"
                    />
                    <span className="text-xs font-black text-amber-300 line-clamp-1">
                      {winnerTeamObj?.name || "Select Team"}
                    </span>
                  </button>

                  {/* Right: RUNNER */}
                  <button
                    type="button"
                    onClick={() => setEndTournamentModalOpen(true)}
                    className="flex flex-col items-center gap-1.5 text-center cursor-pointer group"
                  >
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 text-[9px] font-black uppercase">
                      RUNNER
                    </span>
                    <HomeCircleMedia
                      name={runnerTeamObj?.name || "Runner"}
                      obj={runnerTeamObj}
                      sizeClass="w-12 h-12"
                      ringClass="border-slate-600"
                    />
                    <span className="text-[11px] font-black text-slate-200 line-clamp-1 group-hover:text-amber-300">
                      {runnerTeamObj?.name || "Select Team"}
                    </span>
                  </button>
                </div>

                {/* Best Batsman & Best Bowler Badges under Podium */}
                <div className="grid grid-cols-2 gap-2">
                  {(() => {
                    const bestBatData =
                      activeTournament.bestBatsman ||
                      savedAwardsDoc?.selectedAwards?.bestBatsman ||
                      null;
                    const bestBatPl = bestBatData?.playerId
                      ? playerMap[bestBatData.playerId]
                      : null;

                    const bestBowlData =
                      activeTournament.bestBowler ||
                      savedAwardsDoc?.selectedAwards?.bestBowler ||
                      null;
                    const bestBowlPl = bestBowlData?.playerId
                      ? playerMap[bestBowlData.playerId]
                      : null;

                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => setEndTournamentModalOpen(true)}
                          className="flex items-center gap-2.5 bg-slate-950/90 hover:border-amber-400/50 p-2.5 rounded-xl border border-slate-800 text-left cursor-pointer"
                        >
                          <HomeCircleMedia
                            name={bestBatData?.name || "Batsman"}
                            obj={bestBatPl || { name: bestBatData?.name }}
                            sizeClass="w-9 h-9"
                            ringClass="border-amber-400/50"
                          />
                          <div className="min-w-0">
                            <div className="text-[9px] font-black uppercase text-amber-300">
                              Best Batsman
                            </div>
                            <div className="text-xs font-black text-white truncate">
                              {bestBatData?.name || "Select Player"}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEndTournamentModalOpen(true)}
                          className="flex items-center gap-2.5 bg-slate-950/90 hover:border-emerald-400/50 p-2.5 rounded-xl border border-slate-800 text-left cursor-pointer"
                        >
                          <HomeCircleMedia
                            name={bestBowlData?.name || "Bowler"}
                            obj={bestBowlPl || { name: bestBowlData?.name }}
                            sizeClass="w-9 h-9"
                            ringClass="border-emerald-400/50"
                          />
                          <div className="min-w-0">
                            <div className="text-[9px] font-black uppercase text-emerald-300">
                              Best Bowler
                            </div>
                            <div className="text-xs font-black text-white truncate">
                              {bestBowlData?.name || "Select Player"}
                            </div>
                          </div>
                        </button>
                      </>
                    );
                  })()}
                </div>

                {/* Shortcut Buttons */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenMatchesView &&
                      onOpenMatchesView(activeTournament.id)
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
                  >
                    <Gavel className="w-3.5 h-3.5" />
                    <span>Start / Schedule Match</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailTab("points")}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Create Group</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Top Players (Most Runs & Most Wickets) */}
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
              <div className="text-xs font-black text-amber-300 uppercase">
                Top Players
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-950/90 p-3 rounded-2xl border border-slate-800 flex flex-col items-center text-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400">
                    Most Runs
                  </span>
                  <span className="text-2xl font-black text-white">
                    {homeSummaryBundle.topBatter?.runs ?? 0}
                  </span>
                  <HomeCircleMedia
                    name={homeSummaryBundle.topBatter?.name || "Batter"}
                    obj={
                      homeSummaryBundle.topBatter
                        ? playerMap[homeSummaryBundle.topBatter.playerId]
                        : null
                    }
                    sizeClass="w-11 h-11"
                  />
                  <span className="text-xs font-black text-amber-300 truncate max-w-full">
                    {homeSummaryBundle.topBatter?.name || "-"}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate max-w-full">
                    {homeSummaryBundle.topBatter
                      ? teamMap[
                          playerMap[homeSummaryBundle.topBatter.playerId]?.teamId
                        ]?.name || ""
                      : ""}
                  </span>
                </div>

                <div className="bg-slate-950/90 p-3 rounded-2xl border border-slate-800 flex flex-col items-center text-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400">
                    Most Wickets
                  </span>
                  <span className="text-2xl font-black text-white">
                    {homeSummaryBundle.topBowler?.wickets ?? 0}
                  </span>
                  <HomeCircleMedia
                    name={homeSummaryBundle.topBowler?.name || "Bowler"}
                    obj={
                      homeSummaryBundle.topBowler
                        ? playerMap[homeSummaryBundle.topBowler.playerId]
                        : null
                    }
                    sizeClass="w-11 h-11"
                    ringClass="border-emerald-400/50"
                  />
                  <span className="text-xs font-black text-emerald-300 truncate max-w-full">
                    {homeSummaryBundle.topBowler?.name || "-"}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate max-w-full">
                    {homeSummaryBundle.topBowler
                      ? teamMap[
                          playerMap[homeSummaryBundle.topBowler.playerId]?.teamId
                        ]?.name || ""
                      : ""}
                  </span>
                </div>
              </div>
            </div>

            {/* Tournament Boundaries (Sixes & Fours) */}
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
              <div className="text-xs font-black text-amber-300 uppercase">
                Tournament Boundaries
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-950/90 p-3 rounded-2xl border border-slate-800 text-center space-y-1">
                  <div className="text-[11px] font-bold text-slate-400">
                    Sixes
                  </div>
                  <div className="text-2xl font-black text-amber-400">
                    {homeSummaryBundle.totalSixes}
                  </div>
                </div>

                <div className="bg-slate-950/90 p-3 rounded-2xl border border-slate-800 text-center space-y-1">
                  <div className="text-[11px] font-bold text-slate-400">
                    Fours
                  </div>
                  <div className="text-2xl font-black text-emerald-400">
                    {homeSummaryBundle.totalFours}
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Matches Cards (Reference Style) */}
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black text-amber-300 uppercase">
                  Recent Matches ({tournamentMatches.length})
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    onOpenMatchesView &&
                    onOpenMatchesView(activeTournament.id)
                  }
                  className="text-[11px] font-black text-amber-300 hover:underline cursor-pointer"
                >
                  सर्व सामने →
                </button>
              </div>

              {tournamentMatches.length > 0 ? (
                <div className="space-y-2.5">
                  {tournamentMatches.slice(0, 5).map((m) => {
                    const tA = teamMap[m.teamAId];
                    const tB = teamMap[m.teamBId];
                    const inn1 = m.innings?.[0];
                    const inn2 = m.innings?.[1];
                    const statusBadge =
                      m.status === "completed"
                        ? "Completed"
                        : m.status === "live"
                        ? "LIVE"
                        : "Scheduled";

                    const metaLine = [
                      m.roundName || m.stageName || m.groupName || "Match",
                      activeTournament.format === MATCH_FORMATS.TEST
                        ? "Test"
                        : "One Day",
                      m.matchDate || m.date || ""
                    ]
                      .filter(Boolean)
                      .join(", ");

                    return (
                      <div
                        key={m.id}
                        onClick={() =>
                          onOpenMatchesView &&
                          onOpenMatchesView(activeTournament.id, m.id)
                        }
                        className="bg-slate-950/90 hover:border-amber-400/50 p-3 rounded-2xl border border-slate-800 space-y-2 cursor-pointer transition"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span className="truncate">{metaLine}</span>
                          <span
                            className={`font-black shrink-0 ${
                              statusBadge === "LIVE"
                                ? "text-rose-400"
                                : statusBadge === "Completed"
                                ? "text-emerald-400"
                                : "text-amber-300"
                            }`}
                          >
                            {statusBadge}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <HomeCircleMedia
                              name={tA?.name || "Team A"}
                              obj={tA}
                              sizeClass="w-7 h-7"
                              ringClass="border-slate-700"
                            />
                            <span className="text-xs font-black text-white truncate">
                              {tA?.name || "Team A"}
                            </span>
                          </div>
                          <span className="text-xs font-black text-amber-300 shrink-0">
                            {inn1 && m.status !== "scheduled"
                              ? `${inn1.runs}-${inn1.wickets} (${formatOversFromBalls(
                                  inn1.legalBalls,
                                  m.ballsPerOver
                                )})`
                              : "-"}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <HomeCircleMedia
                              name={tB?.name || "Team B"}
                              obj={tB}
                              sizeClass="w-7 h-7"
                              ringClass="border-slate-700"
                            />
                            <span className="text-xs font-black text-white truncate">
                              {tB?.name || "Team B"}
                            </span>
                          </div>
                          <span className="text-xs font-black text-slate-200 shrink-0">
                            {inn2 && m.status !== "scheduled"
                              ? `${inn2.runs}-${inn2.wickets} (${formatOversFromBalls(
                                  inn2.legalBalls,
                                  m.ballsPerOver
                                )})`
                              : "-"}
                          </span>
                        </div>

                        {m.resultText && (
                          <div className="text-[11px] font-black text-emerald-300 pt-0.5">
                            {m.resultText}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  अद्याप सामने नाहीत.
                </div>
              )}
            </div>
          </div>
        )}

        {/* 1.4 POINTS SUB-VIEW (DIRECT POINTS TABLE TOP + MANAGE GROUPS POPUP) */}
        {detailTab === "points" && (
          <div className="space-y-3.5">
            {/* Group Switcher + Manage Groups Popup Trigger */}
            <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {pointGroupNames.length > 0 ? (
                  pointGroupNames.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setSelectedPointGroup(g)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                        selectedPointGroup === g
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-800 text-slate-300 hover:text-white"
                      }`}
                    >
                      {g}
                    </button>
                  ))
                ) : (
                  <span className="text-xs text-slate-400 font-bold">
                    अद्याप ग्रुप तयार केलेले नाहीत.
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setGroupManageModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Manage Groups</span>
              </button>
            </div>

            {/* Direct Points Table with NRR */}
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
              <div className="text-sm font-black text-white">
                {selectedPointGroup || "Points Table"} (M, W, L, P, NRR)
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 px-2">Team</th>
                      <th className="py-2 px-2 text-center">M</th>
                      <th className="py-2 px-2 text-center">W</th>
                      <th className="py-2 px-2 text-center">L</th>
                      <th className="py-2 px-2 text-center">P</th>
                      <th className="py-2 pl-2 text-right">NRR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {activePointRows.length > 0 ? (
                      activePointRows.map((row, idx) => {
                        const tmObj = teamMap[row.teamId] || {
                          id: row.teamId,
                          name: row.teamName
                        };
                        return (
                          <tr key={row.teamId}>
                            <td className="py-2.5 pr-2 text-slate-400 font-bold">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <HomeCircleMedia
                                  name={row.teamName}
                                  obj={tmObj}
                                  sizeClass="w-7 h-7"
                                  ringClass="border-slate-700"
                                />
                                <span className="font-black text-white truncate">
                                  {row.teamName}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-center">{row.played}</td>
                            <td className="py-2.5 px-2 text-center text-amber-300 font-bold">
                              {row.won}
                            </td>
                            <td className="py-2.5 px-2 text-center text-rose-400">
                              {row.lost}
                            </td>
                            <td className="py-2.5 px-2 text-center font-black text-amber-400">
                              {row.points}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono text-slate-200">
                              {row.nrr > 0 ? `+${row.nrr}` : row.nrr}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-5 text-center text-xs text-slate-400"
                        >
                          या ग्रुपसाठी अद्याप डेटा नाही.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Create Group & Group Teams Popup Modal */}
            {groupManageModalOpen && (
              <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-4 space-y-3.5 text-white">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <span className="text-sm font-black text-amber-300">
                      Create Group & Group Teams
                    </span>
                    <button
                      type="button"
                      onClick={() => setGroupManageModalOpen(false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                    >
                      बंद करा
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newPointGroupName}
                      onChange={(e) => setNewPointGroupName(e.target.value)}
                      placeholder="नवीन ग्रुप नाव (उदा. Group C)"
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleCreatePointGroup}
                      className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer shrink-0"
                    >
                      + Create Group
                    </button>
                  </div>

                  {pointGroupNames.length > 0 && (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        {pointGroupNames.map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setSelectedPointGroup(g)}
                            className={`px-3 py-1 rounded-xl text-xs font-black cursor-pointer ${
                              selectedPointGroup === g
                                ? "bg-amber-400 text-slate-950"
                                : "bg-slate-800 text-slate-300 hover:text-white"
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={teamToAddInPointGroup}
                          onChange={(e) =>
                            setTeamToAddInPointGroup(e.target.value)
                          }
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                        >
                          <option value="">
                            ग्रुपमध्ये जोडण्यासाठी संघ निवडा...
                          </option>
                          {tournamentTeams.map((tm) => (
                            <option key={tm.id} value={tm.id}>
                              {tm.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleAddTeamInPointGroup}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer shrink-0"
                        >
                          Add Team
                        </button>
                      </div>

                      {activePointTeamIds.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {activePointTeamIds.map((tid) => (
                            <span
                              key={tid}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
                            >
                              <span>{teamMap[tid]?.name || tid}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveTeamFromPointGroup(tid)
                                }
                                className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                title="Remove from Group"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 1.5 STATISTICS SUB-VIEW */}
        {detailTab === "statistics" && (
          <TournamentAwardsAndStatsPanel
            tournamentId={activeTournament.id}
            tournamentName={activeTournament.name}
            matches={tournamentMatches}
            players={players}
            teams={teams}
            savedAwardsDoc={savedAwardsDoc}
            onAwardsSaved={(updatedAwards) => {
              setSavedAwardsDoc((prev) => ({
                ...(prev || {}),
                selectedAwards: updatedAwards,
                updatedAt: new Date().toISOString()
              }));
            }}
          />
        )}

        {/* End Tournament / Winner / POT Popup Modal */}
        <EndTournamentPopupModal
          isOpen={endTournamentModalOpen}
          tournament={activeTournament}
          teams={teams}
          players={players}
          matches={tournamentMatches}
          initialSelection={{
            winnerTeamId: activeTournament.winnerTeamId || "",
            runnerTeamId: activeTournament.runnerTeamId || "",
            playerOfTournament: potData,
            bestBatsman:
              activeTournament.bestBatsman ||
              savedAwardsDoc?.selectedAwards?.bestBatsman ||
              null,
            bestBowler:
              activeTournament.bestBowler ||
              savedAwardsDoc?.selectedAwards?.bestBowler ||
              null
          }}
          onClose={() => setEndTournamentModalOpen(false)}
          onSaveEndTournament={handleSaveEndTournamentSelection}
        />
      </div>
    );
  }
  // === SECTION 06: SUB-VIEW TOURNAMENT DETAIL (HOME | TEAMS | MATCHES | POINTS | STATISTICS) END ===

  // === SECTION 07: MAIN TOURNAMENT LIST VIEW START ===
  const pendingDeleteTournamentObj = pendingDeleteTournamentId
    ? tournaments.find((t) => t.id === pendingDeleteTournamentId) || null
    : null;

  return (
    <div className="space-y-3.5 text-white">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-900 p-4 rounded-2xl border border-slate-800">
        <div>
          <h1 className="text-base sm:text-xl font-black text-white">
            स्पर्धा (Tournaments)
          </h1>
          <p className="text-xs text-slate-400">
            स्पर्धेवर क्लिक करून Home, Teams, Matches, Points आणि Statistics पहा.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateSubView}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>नवीन स्पर्धा</span>
        </button>
      </div>

      {tournaments.length === 0 ? (
        <div className="bg-slate-900 rounded-2xl p-8 border border-slate-800 text-center space-y-2">
          <Trophy className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="text-sm font-black text-slate-200">
            अद्याप कोणतीही स्पर्धा तयार केलेली नाही
          </div>
          <p className="text-xs text-slate-400">
            वरच्या &ldquo;नवीन स्पर्धा&rdquo; बटणावर क्लिक करून पहिली स्पर्धा तयार करा.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {tournaments.map((trn) => {
            const teamCount = Array.isArray(trn.tournamentTeamIds)
              ? trn.tournamentTeamIds.length
              : 0;
            const matchCount = matches.filter(
              (m) => m.tournamentId === trn.id
            ).length;

            return (
              <div
                key={trn.id}
                onClick={() => openTournamentDetail(trn.id, "home")}
                className="bg-slate-900 rounded-2xl border border-slate-800 hover:border-amber-400/60 overflow-hidden transition cursor-pointer flex flex-col justify-between"
              >
                <div>
                  {trn.bannerUrl && (
                    <div className="w-full h-28 bg-black overflow-hidden">
                      <img
                        src={trn.bannerUrl}
                        alt={trn.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                        {trn.clubId || trn.club || "JBSC"} • {trn.season || "2026"}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                        {trn.format === MATCH_FORMATS.TEST ? "Test" : "One Day"}
                      </span>
                    </div>

                    <h3 className="text-base font-black text-white leading-snug">
                      {trn.name}
                    </h3>

                    {(trn.startDate || trn.endDate) && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>
                          {trn.startDate || "-"} ते {trn.endDate || "-"}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTournament && onSelectTournament(trn.id);
                          onOpenTeamsView && onOpenTeamsView(trn.id);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 text-amber-400" />
                        <span>संघ ({teamCount})</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTournament && onSelectTournament(trn.id);
                          onOpenMatchesView && onOpenMatchesView(trn.id);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        <Gavel className="w-3.5 h-3.5" />
                        <span>सामने ({matchCount})</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2.5 bg-slate-950/70 border-t border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-300">
                    Home / Points / Stats साठी क्लिक करा →
                  </span>

                  <div
                    className="flex items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openEditSubView(trn)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 cursor-pointer"
                      title="Edit स्पर्धा"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTournament(trn)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                      title="Delete स्पर्धा"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pendingDeleteTournamentObj && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-4 space-y-3 text-xs text-white">
            <div className="font-black text-sm text-rose-300">
              स्पर्धा डिलीट करायची का? (Yes / No)
            </div>
            <div className="text-slate-300 leading-relaxed">
              <strong className="text-white">
                {pendingDeleteTournamentObj.name}
              </strong>{" "}
              ही स्पर्धा आणि तिचा डेटा काढून टाकायचा आहे का?
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteTournamentId("")}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  const trnToDel = pendingDeleteTournamentObj;
                  setPendingDeleteTournamentId("");
                  confirmDeleteTournamentNow(trnToDel);
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
  // === SECTION 07: MAIN TOURNAMENT LIST VIEW END ===
}

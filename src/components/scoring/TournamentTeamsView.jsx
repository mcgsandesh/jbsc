// src/components/scoring/TournamentTeamsView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Users,
  UserPlus,
  Search,
  Plus,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  Shield,
  Image as ImageIcon
} from "lucide-react";
import {
  getTournaments,
  getTeams,
  createTeam,
  addTeamToTournament,
  removeTeamFromTournament,
  getPlayers,
  createPlayer,
  addPlayerToTeam,
  removePlayerFromTeam,
  setTeamPlayerLineStatus,
  getMatches
} from "../../services/scoringLocalEngine";
import {
  searchJbscMasterPlayers,
  lookupJbscPlayerByMobile,
  upsertJbscMasterPlayer,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { showSuccess, showError } from "../../utils/alert";
import TeamDetailSubView, { EntityCircleBadge } from "./TeamDetailSubView";
import MatchCentreTabsView from "./MatchCentreTabsView";

function deriveShortName(fullName = "") {
  const words = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 4)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export default function TournamentTeamsView({
  tournamentId = "",
  initialTeamId = "",
  initialTab = "overview",
  onBackToTournaments,
  onScopeChange,
  onProceedToMatches,
  onOpenPlayerProfile = null
}) {
  // === SECTION 01: COMPONENT STATE START ===
  const [tournaments, setTournaments] = useState([]);
  const [activeTournamentId, setActiveTournamentId] = useState(tournamentId);
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [selectedDetailMatchId, setSelectedDetailMatchId] = useState("");
  const [matchDetailTab, setMatchDetailTab] = useState("summary");
  const [pendingRemoveTeamId, setPendingRemoveTeamId] = useState("");

  // "teams_list" | "team_detail" | "add_player" | "create_team" | "create_player"
  const [subView, setSubView] = useState(
    initialTeamId ? "team_detail" : "teams_list"
  );
  const [teamDetailTab, setTeamDetailTab] = useState(initialTab || "overview");
  const [teamScope, setTeamScope] = useState("tournament");

  const [teamSearch, setTeamSearch] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId || "");

  // Create New Team State
  const [newTeamName, setNewTeamName] = useState("");
  const [newShortName, setNewShortName] = useState("");
  const [shortNameTouched, setShortNameTouched] = useState(false);
  const [newTeamPlace, setNewTeamPlace] = useState("");
  const [newTeamLogo, setNewTeamLogo] = useState("");
  const [newTeamClub, setNewTeamClub] = useState("");
  const [newTeamSlogan, setNewTeamSlogan] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [autoAddCreatedTeam, setAutoAddCreatedTeam] = useState(true);

  // Squad Search & Sort
  const [squadFilterQuery, setSquadFilterQuery] = useState("");
  const [sortAzEnabled, setSortAzEnabled] = useState(false);

  // Add Player Search
  const [playerSearch, setPlayerSearch] = useState("");
  const [masterSearchResults, setMasterSearchResults] = useState([]);
  const [searchingMaster, setSearchingMaster] = useState(false);

  // Create Player State
  const [newPlayerCodeInput, setNewPlayerCodeInput] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerMobile, setNewPlayerMobile] = useState("");
  const [newPlayerRole, setNewPlayerRole] = useState("All-rounder");
  const [newPlayerLineStatus, setNewPlayerLineStatus] = useState("playing");
  // === SECTION 01: COMPONENT STATE END ===

  // === SECTION 02: DATA LOAD & DERIVED LISTS START ===
  const reloadAll = () => {
    const trnList = getTournaments();
    const tmList = getTeams();
    const plList = getPlayers();
    const mtList = getMatches();

    setTournaments(trnList);
    setTeams(tmList);
    setPlayers(plList);
    setMatches(mtList);

    const targetTrnId =
      tournamentId || activeTournamentId || (trnList[0]?.id ?? "");
    setActiveTournamentId(targetTrnId);
  };

  useEffect(() => {
    reloadAll();
  }, [tournamentId]);

  useEffect(() => {
    if (initialTeamId) {
      setSelectedTeamId(initialTeamId);
      setTeamDetailTab(initialTab || "overview");
      setSubView("team_detail");
    }
  }, [initialTeamId, initialTab]);

  useEffect(() => {
    if (typeof onScopeChange === "function") {
      onScopeChange(subView !== "teams_list");
    }
  }, [subView, onScopeChange]);

  useEffect(() => {
    let cancelled = false;
    const q = playerSearch.trim();
    if (!q) {
      setMasterSearchResults([]);
      setSearchingMaster(false);
      return;
    }

    setSearchingMaster(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchJbscMasterPlayers(q);
        if (!cancelled) {
          setMasterSearchResults(Array.isArray(res) ? res : []);
        }
      } catch (err) {
        console.error("[AddPlayer Master Search Error]", err);
      } finally {
        if (!cancelled) setSearchingMaster(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [playerSearch]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || null,
    [tournaments, activeTournamentId]
  );

  const tournamentTeamIds = useMemo(
    () =>
      Array.isArray(activeTournament?.tournamentTeamIds)
        ? activeTournament.tournamentTeamIds
        : [],
    [activeTournament]
  );

  const tournamentTeams = useMemo(
    () =>
      tournamentTeamIds
        .map((id) => teams.find((tm) => tm.id === id))
        .filter(Boolean),
    [tournamentTeamIds, teams]
  );

  const teamMap = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t])),
    [teams]
  );

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  const searchableAvailableTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return teams.filter((tm) => {
      if (tournamentTeamIds.includes(tm.id)) return false;
      if (!q) return true;
      return (
        String(tm.teamCode || "").toLowerCase().includes(q) ||
        String(tm.shortName || "").toLowerCase().includes(q) ||
        String(tm.name || "").toLowerCase().includes(q) ||
        String(tm.place || "").toLowerCase().includes(q) ||
        String(tm.club || "").toLowerCase().includes(q)
      );
    });
  }, [teams, tournamentTeamIds, teamSearch]);

  const currentTeam = useMemo(
    () => teams.find((tm) => tm.id === selectedTeamId) || null,
    [teams, selectedTeamId]
  );

  const rosterMap = useMemo(
    () => currentTeam?.squadRoster || {},
    [currentTeam]
  );

  const squadPlayerIds = useMemo(() => Object.keys(rosterMap), [rosterMap]);

  const filterAndSortRosterPlayers = (statusFilter) => {
    const q = squadFilterQuery.trim().toLowerCase();
    const list = squadPlayerIds
      .filter((pid) => {
        const st = rosterMap[pid]?.status || "playing";
        return statusFilter === "playing" ? st === "playing" : st === "bench";
      })
      .map((pid) => players.find((p) => p.id === pid))
      .filter((p) => {
        if (!p) return false;
        if (!q) return true;
        return (
          String(p.name || "").toLowerCase().includes(q) ||
          String(p.role || "").toLowerCase().includes(q) ||
          String(p.playerCode || "").toLowerCase().includes(q)
        );
      });

    if (sortAzEnabled) {
      return [...list].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base"
        })
      );
    }
    return list;
  };

  const playingPlayers = useMemo(
    () => filterAndSortRosterPlayers("playing"),
    [squadPlayerIds, rosterMap, players, squadFilterQuery, sortAzEnabled]
  );

  const benchPlayers = useMemo(
    () => filterAndSortRosterPlayers("bench"),
    [squadPlayerIds, rosterMap, players, squadFilterQuery, sortAzEnabled]
  );

  const availableLocalPlayersToAdd = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const normCode = normalizePlayerIdCode(playerSearch).toLowerCase();
    return players.filter((p) => {
      if (squadPlayerIds.includes(p.id)) return false;
      if (!q) return true;
      const codeLower = String(p.playerCode || "").toLowerCase();
      const nameLower = String(p.name || "").toLowerCase();
      const roleLower = String(p.role || "").toLowerCase();
      return (
        codeLower.includes(q) ||
        (normCode && codeLower.includes(normCode)) ||
        nameLower.includes(q) ||
        roleLower.includes(q)
      );
    });
  }, [players, squadPlayerIds, playerSearch]);

  const combinedCandidatesToAdd = useMemo(() => {
    const mapByKey = new Map();

    availableLocalPlayersToAdd.forEach((lp) => {
      const key =
        String(lp.playerCode || "").toUpperCase() ||
        String(lp.name || "").toLowerCase();
      mapByKey.set(key, {
        source: "local",
        localPlayerId: lp.id,
        playerCode: lp.playerCode || "",
        name: lp.name,
        role: lp.role || "All-rounder",
        mobile: lp.mobile || "",
        photoUrl: lp.photoUrl || ""
      });
    });

    masterSearchResults.forEach((mp) => {
      const mpName = mp.fullName || mp.name || "";
      if (!mpName) return;
      const key =
        String(mp.playerId || "").toUpperCase() || mpName.toLowerCase();
      if (!mapByKey.has(key)) {
        mapByKey.set(key, {
          source: "master",
          localPlayerId: null,
          playerCode: mp.playerId || "",
          name: mpName,
          role: mp.role || "All-rounder",
          mobile: normalizeMobile10(mp.mobile || ""),
          photoUrl: mp.photoUrl || ""
        });
      }
    });

    return Array.from(mapByKey.values());
  }, [availableLocalPlayersToAdd, masterSearchResults]);

  const currentTeamAllMatches = useMemo(() => {
    if (!currentTeam) return [];
    return matches.filter(
      (m) => m.teamAId === currentTeam.id || m.teamBId === currentTeam.id
    );
  }, [currentTeam, matches]);

  const currentTeamFilteredMatches = useMemo(() => {
    if (teamScope === "tournament" && activeTournamentId) {
      return currentTeamAllMatches.filter(
        (m) => m.tournamentId === activeTournamentId
      );
    }
    return currentTeamAllMatches;
  }, [currentTeamAllMatches, teamScope, activeTournamentId]);

  const currentTeamTournaments = useMemo(() => {
    if (!currentTeam) return [];
    const fromRoster = tournaments.filter((t) =>
      (t.tournamentTeamIds || []).includes(currentTeam.id)
    );
    const fromMatches = tournaments.filter((t) =>
      currentTeamAllMatches.some((m) => m.tournamentId === t.id)
    );
    const mergedMap = new Map();
    [...fromRoster, ...fromMatches].forEach((t) => mergedMap.set(t.id, t));
    return Array.from(mergedMap.values());
  }, [currentTeam, tournaments, currentTeamAllMatches]);
  // === SECTION 02: DATA LOAD & DERIVED LISTS END ===

  // === SECTION 03: TEAM & SQUAD HANDLERS START ===
  const openTeamDetailSubView = (teamId, initialTabName = "overview") => {
    setSelectedTeamId(teamId);
    setTeamDetailTab(initialTabName);
    setTeamScope("tournament");
    setPlayerSearch("");
    setSquadFilterQuery("");
    setSubView("team_detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddExistingTeam = (teamId) => {
    if (!activeTournament) {
      showError("स्पर्धा निवडा", "कृपया आधी स्पर्धा निवडा किंवा तयार करा.");
      return;
    }
    addTeamToTournament(activeTournament.id, teamId);
    setSelectedTeamId(teamId);
    reloadAll();
    showSuccess("संघ जोडला", "संघ स्पर्धेत समाविष्ट केला आहे.");
  };

  const handleRemoveTeam = (teamId) => {
    if (!activeTournament) return;
    removeTeamFromTournament(activeTournament.id, teamId);
    if (selectedTeamId === teamId) {
      setSelectedTeamId("");
      setSubView("teams_list");
    }
    reloadAll();
    showSuccess("संघ काढला", "संघ स्पर्धेतून काढून टाकला आहे.");
  };

  const handleTeamNameChange = (val) => {
    setNewTeamName(val);
    if (!shortNameTouched) {
      setNewShortName(deriveShortName(val));
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const prefix = `LOGO_${newShortName || newTeamName || "TEAM"}`;
      const url = await uploadToImgbb(file, {
        maxWidth: 400,
        quality: 0.78,
        namePrefix: prefix
      });
      setNewTeamLogo(url);
      showSuccess("लोगो अपलोड", "टीम लोगो कॉम्प्रेस होऊन सेव्ह झाला.");
    } catch (err) {
      console.error(err);
      showError("अपलोड त्रुटी", err.message || "लोगो अपलोड करता आला नाही.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCreateTeamSubmit = (e) => {
    e.preventDefault();
    if (!newTeamName.trim()) {
      showError("संघाचे नाव आवश्यक", "कृपया Team Name लिहा.");
      return;
    }

    const finalShort =
      newShortName.trim().toUpperCase() || deriveShortName(newTeamName);

    const created = createTeam({
      name: newTeamName.trim(),
      shortName: finalShort,
      place: newTeamPlace.trim(),
      logoUrl: newTeamLogo.trim(),
      club: newTeamClub.trim() || activeTournament?.club || "",
      slogan: newTeamSlogan.trim()
    });

    if (autoAddCreatedTeam && activeTournament && created) {
      addTeamToTournament(activeTournament.id, created.id);
      setSelectedTeamId(created.id);
    }

    setNewTeamName("");
    setNewShortName("");
    setShortNameTouched(false);
    setNewTeamPlace("");
    setNewTeamLogo("");
    setNewTeamClub("");
    setNewTeamSlogan("");
    setSubView("teams_list");
    reloadAll();
    showSuccess("नवीन संघ तयार", `"${created.name}" संघ तयार झाला आहे.`);
  };

  const handleAddCandidateToCurrentTeam = (candidate, status = "playing") => {
    if (!currentTeam) return;
    const ensuredPlayer = candidate.localPlayerId
      ? players.find((p) => p.id === candidate.localPlayerId)
      : createPlayer({
          playerCode: candidate.playerCode || undefined,
          name: candidate.name,
          mobile: candidate.mobile || "",
          role: candidate.role || "All-rounder",
          photoUrl: candidate.photoUrl || ""
        });

    if (!ensuredPlayer) return;
    addPlayerToTeam(currentTeam.id, ensuredPlayer.id, status);
    reloadAll();
    showSuccess(
      "खेळाडू जोडला",
      `"${ensuredPlayer.name}" ${currentTeam.name} मध्ये जोडला आहे.`
    );
  };

  const handleCreatePlayerSubmit = async (e) => {
    e.preventDefault();
    const cleanName = newPlayerName.trim();
    const cleanMob = normalizeMobile10(newPlayerMobile);

    if (!cleanName) {
      showError("नाव आवश्यक", "कृपया खेळाडूचे पूर्ण नाव लिहा.");
      return;
    }

    if (cleanMob.length !== 10) {
      showError(
        "मोबाईल नंबर आवश्यक",
        "Master Player सोबत मॅप करण्यासाठी वैध १० अंकी मोबाईल नंबर टाका."
      );
      return;
    }

    let masterProfile = null;
    try {
      masterProfile = await lookupJbscPlayerByMobile(cleanMob);
      if (!masterProfile) {
        await upsertJbscMasterPlayer({
          mobile: cleanMob,
          fullName: cleanName,
          role: newPlayerRole
        });
        masterProfile = await lookupJbscPlayerByMobile(cleanMob);
      }
    } catch (err) {
      console.error("[CreatePlayer Master Sync Error]", err);
      showError(
        "Master Sync त्रुटी",
        err.message || "Master Player सोबत सेव्ह करता आले नाही."
      );
      return;
    }

    const resolvedCode =
      masterProfile?.playerId ||
      (newPlayerCodeInput.trim()
        ? normalizePlayerIdCode(newPlayerCodeInput)
        : "");
    const resolvedName =
      masterProfile?.fullName || masterProfile?.name || cleanName;
    const resolvedRole = masterProfile?.role || newPlayerRole;
    const resolvedPhoto = masterProfile?.photoUrl || "";

    const createdPlayer = createPlayer({
      playerCode: resolvedCode || undefined,
      name: resolvedName,
      mobile: cleanMob,
      role: resolvedRole,
      photoUrl: resolvedPhoto
    });

    if (currentTeam && createdPlayer) {
      addPlayerToTeam(currentTeam.id, createdPlayer.id, newPlayerLineStatus);
    }

    setNewPlayerCodeInput("");
    setNewPlayerName("");
    setNewPlayerMobile("");
    setNewPlayerRole("All-rounder");
    setNewPlayerLineStatus("playing");
    setTeamDetailTab("players");
    setSubView(currentTeam ? "team_detail" : "teams_list");
    reloadAll();
    showSuccess(
      "खेळाडू मॅप झाला",
      `"${createdPlayer.name}" (${createdPlayer.playerCode}) Master शी जोडला गेला आहे.`
    );
  };
  // === SECTION 03: TEAM & SQUAD HANDLERS END ===

  // === SECTION 04: ACTIVE VIEW BODY RENDERER START ===
  const renderActiveViewBody = () => {
    if (subView === "create_team") {
      return (
        <div className="space-y-3.5 text-white">
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-black truncate">
                नवीन संघ तयार करा
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setSubView("teams_list")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>मागे</span>
            </button>
          </div>

          <form
            onSubmit={handleCreateTeamSubmit}
            className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Team Name *
                </label>
                <input
                  type="text"
                  value={newTeamName}
                  onChange={(e) => handleTeamNameChange(e.target.value)}
                  placeholder="उदा. Mumbai Indians / Lohgad Lions"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Short Name (उदा. MI)
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={newShortName}
                  onChange={(e) => {
                    setShortNameTouched(true);
                    setNewShortName(e.target.value.toUpperCase());
                  }}
                  placeholder="MI"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm font-mono font-bold uppercase text-amber-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Place (ठिकाण)
                </label>
                <input
                  type="text"
                  value={newTeamPlace}
                  onChange={(e) => setNewTeamPlace(e.target.value)}
                  placeholder="उदा. Mumbai / Pune"
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Club
                </label>
                <input
                  type="text"
                  value={newTeamClub}
                  onChange={(e) => setNewTeamClub(e.target.value)}
                  placeholder="उदा. JBSC"
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Slogan / Tagline (पर्यायी)
              </label>
              <input
                type="text"
                value={newTeamSlogan}
                onChange={(e) => setNewTeamSlogan(e.target.value)}
                placeholder="उदा. खेळ जिद्दीचा • Play Bold"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>

            <div className="bg-slate-950/80 p-3 rounded-2xl border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {newTeamLogo ? (
                  <img
                    src={newTeamLogo}
                    alt="Logo preview"
                    className="w-12 h-12 rounded-full object-contain bg-black border border-slate-700 p-1 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-300 font-black text-xs shrink-0">
                    {newShortName || "TM"}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-200 truncate">
                    Team Logo (Round Preview)
                  </div>
                  <div className="text-[10px] text-slate-400">
                    ऑटो कॉम्प्रेस होऊन अपलोड होईल
                  </div>
                </div>
              </div>

              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer shrink-0">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>
                  {uploadingLogo
                    ? "अपलोड..."
                    : newTeamLogo
                    ? "फोटो बदला"
                    : "लोगो निवडा"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingLogo}
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            </div>

            {activeTournament && (
              <label className="flex items-center gap-2 text-xs font-bold text-slate-200 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAddCreatedTeam}
                  onChange={(e) => setAutoAddCreatedTeam(e.target.checked)}
                  className="w-4 h-4 accent-amber-400"
                />
                <span className="truncate">
                  लगेच &ldquo;{activeTournament.name}&rdquo; मध्ये जोडा
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSubView("teams_list")}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={uploadingLogo}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>संघ सेव्ह करा</span>
              </button>
            </div>
          </form>
        </div>
      );
    }

    if (subView === "add_player") {
      return (
        <div className="space-y-3.5 text-white">
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Plus className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-black truncate">
                Add Player • {currentTeam?.name || "Squad"}
              </h2>
            </div>

            <button
              type="button"
              onClick={() =>
                setSubView(currentTeam ? "team_detail" : "teams_list")
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>मागे</span>
            </button>
          </div>

          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={playerSearch}
                onChange={(e) => setPlayerSearch(e.target.value)}
                placeholder="नाव (उदा. Prashant Gaonkar) किंवा ID (153 / JBSC-153)..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-xs sm:text-sm text-white"
              />
            </div>

            {searchingMaster && (
              <div className="text-[11px] text-amber-300">
                Master Players शोधत आहे...
              </div>
            )}

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {combinedCandidatesToAdd.length > 0 ? (
                combinedCandidatesToAdd.map((item, idx) => (
                  <div
                    key={`${item.playerCode || item.name}_${idx}`}
                    className="flex items-center justify-between gap-3 bg-slate-950 px-3 py-2.5 rounded-xl border border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <EntityCircleBadge
                        obj={item}
                        label={item.name}
                        sizeClass="w-8 h-8"
                      />
                      <div className="min-w-0">
                        <div className="font-black text-white truncate">
                          {item.name}
                          {item.playerCode && (
                            <span className="ml-2 font-mono text-[10px] text-amber-300 bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/20">
                              {item.playerCode}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {item.role} •{" "}
                          {item.source === "master"
                            ? "JBSC Master"
                            : "Local Squad"}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleAddCandidateToCurrentTeam(item, "playing")
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                ))
              ) : (
                <div className="text-center py-6 space-y-2">
                  <div className="text-xs text-slate-400">
                    जोडण्यासारखे खेळाडू सापडले नाहीत.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPlayerName(playerSearch.trim());
                      setSubView("create_player");
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Player</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (subView === "create_player") {
      return (
        <div className="space-y-3.5 text-white">
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-black truncate">
                नवीन खेळाडू {currentTeam ? `(${currentTeam.name})` : ""}
              </h2>
            </div>

            <button
              type="button"
              onClick={() =>
                setSubView(currentTeam ? "team_detail" : "teams_list")
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>मागे</span>
            </button>
          </div>

          <form
            onSubmit={handleCreatePlayerSubmit}
            className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3.5"
          >
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                खेळाडूचे पूर्ण नाव *
              </label>
              <input
                type="text"
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="उदा. Sameet Borde"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-amber-300 mb-1">
                  मोबाईल नंबर (१० अंक) *
                </label>
                <input
                  type="tel"
                  maxLength={12}
                  value={newPlayerMobile}
                  onChange={(e) => setNewPlayerMobile(e.target.value)}
                  placeholder="98XXXXXXXX"
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Role
                </label>
                <select
                  value={newPlayerRole}
                  onChange={(e) => setNewPlayerRole(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="All-rounder">All-rounder</option>
                  <option value="Batsman">Batsman</option>
                  <option value="Bowler">Bowler</option>
                  <option value="Wicket-keeper">Wicket-keeper</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                सुरुवातीची स्थिती
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewPlayerLineStatus("playing")}
                  className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                    newPlayerLineStatus === "playing"
                      ? "bg-amber-400 text-slate-950 border-amber-300"
                      : "bg-slate-950 text-slate-300 border-slate-700"
                  }`}
                >
                  Playing
                </button>
                <button
                  type="button"
                  onClick={() => setNewPlayerLineStatus("bench")}
                  className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                    newPlayerLineStatus === "bench"
                      ? "bg-amber-400 text-slate-950 border-amber-300"
                      : "bg-slate-950 text-slate-300 border-slate-700"
                  }`}
                >
                  Bench
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  setSubView(currentTeam ? "team_detail" : "teams_list")
                }
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Master मध्ये सेव्ह करा</span>
              </button>
            </div>
          </form>
        </div>
      );
    }

    if (subView === "team_detail" && currentTeam) {
      return (
        <TeamDetailSubView
          currentTeam={currentTeam}
          teamMap={teamMap}
          playerMap={playerMap}
          playingPlayers={playingPlayers}
          benchPlayers={benchPlayers}
          squadPlayerIds={squadPlayerIds}
          squadFilterQuery={squadFilterQuery}
          setSquadFilterQuery={setSquadFilterQuery}
          sortAzEnabled={sortAzEnabled}
          setSortAzEnabled={setSortAzEnabled}
          currentTeamAllMatches={currentTeamAllMatches}
          currentTeamFilteredMatches={currentTeamFilteredMatches}
          currentTeamTournaments={currentTeamTournaments}
          teamDetailTab={teamDetailTab}
          setTeamDetailTab={setTeamDetailTab}
          teamScope={teamScope}
          setTeamScope={setTeamScope}
          onBackToTeamsList={() => setSubView("teams_list")}
          onOpenAddPlayer={() => {
            setPlayerSearch("");
            setSubView("add_player");
          }}
          onOpenCreatePlayer={() => setSubView("create_player")}
          onToggleLineStatus={(pid, nextSt) => {
            setTeamPlayerLineStatus(currentTeam.id, pid, nextSt);
            reloadAll();
          }}
          onRemovePlayer={(pid) => {
            removePlayerFromTeam(currentTeam.id, pid);
            reloadAll();
            showSuccess("खेळाडू काढला", "खेळाडू संघातून काढून टाकला आहे.");
          }}
          onOpenMatchDetails={(mid) => {
            setSelectedDetailMatchId(mid);
            setMatchDetailTab("summary");
          }}
          onOpenPlayerProfile={(pid) => {
            if (typeof onOpenPlayerProfile === "function") {
              onOpenPlayerProfile(pid);
            }
          }}
        />
      );
    }

    return (
      <div className="space-y-3.5 text-white">
        <div className="bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {onBackToTournaments && (
                <button
                  type="button"
                  onClick={onBackToTournaments}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>स्पर्धा</span>
                </button>
              )}
              <h1 className="text-sm sm:text-xl font-black text-white truncate">
                संघ (Teams)
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSubView("create_team")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] sm:text-xs font-black whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>New Team</span>
              </button>

              {onProceedToMatches && activeTournament && (
                <button
                  type="button"
                  onClick={() => onProceedToMatches(activeTournament.id)}
                  className="hidden sm:inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black whitespace-nowrap cursor-pointer"
                >
                  <span>पुढे: सामने →</span>
                </button>
              )}
            </div>
          </div>

          {tournaments.length > 0 && (
            <select
              value={activeTournamentId}
              onChange={(e) => {
                setActiveTournamentId(e.target.value);
                reloadAll();
              }}
              className="w-full sm:w-auto px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs font-bold text-white"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.season})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-black text-white">
                स्पर्धेतील संघ ({tournamentTeams.length})
              </h2>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="जुना संघ ID / Name सर्च करा..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white"
              />
            </div>
          </div>

          {teamSearch.trim() && (
            <div className="bg-slate-950 border border-amber-400/30 rounded-xl p-2.5 space-y-1.5">
              <div className="text-[11px] font-black text-amber-300">
                आधीच्या संघांमधून जोडा:
              </div>
              {searchableAvailableTeams.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {searchableAvailableTeams.map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => handleAddExistingTeam(tm.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-xs font-bold text-white cursor-pointer transition"
                    >
                      <EntityCircleBadge
                        obj={tm}
                        label={tm.name}
                        sizeClass="w-5 h-5"
                      />
                      <span className="font-mono text-[10px] text-amber-300">
                        {tm.shortName || tm.teamCode}
                      </span>
                      <span>{tm.name}</span>
                      <Plus className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">
                  जुळणारा संघ सापडला नाही. &ldquo;New Team&rdquo; वापरून तयार करा.
                </div>
              )}
            </div>
          )}

          {tournamentTeams.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {tournamentTeams.map((tm) => {
                const pCount = Object.keys(tm.squadRoster || {}).length;
                return (
                  <div
                    key={tm.id}
                    onClick={() => openTeamDetailSubView(tm.id, "overview")}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-2xl border border-slate-800 bg-slate-950 hover:border-amber-400/60 transition cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <EntityCircleBadge
                        obj={tm}
                        label={tm.name}
                        sizeClass="w-9 h-9"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white truncate">
                          {tm.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {tm.shortName || tm.teamCode} • {pCount} Players
                          {tm.place ? (
                            <span className="hidden sm:inline">
                              {" "}
                              • {tm.place}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingRemoveTeamId(tm.id);
                      }}
                      className="p-1 text-slate-500 hover:text-rose-400 shrink-0 cursor-pointer"
                      title="Remove Team"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-3 text-center">
              अद्याप कोणताही संघ जोडलेला नाही. वर सर्च करा किंवा &ldquo;New Team&rdquo; वर क्लिक करा.
            </div>
          )}
        </div>
      </div>
    );
  };
  // === SECTION 04: ACTIVE VIEW BODY RENDERER END ===

  // === SECTION 05: MATCH DETAILS MODAL, TEAM REMOVE CONFIRM & ROOT RETURN START ===
  const detailMatch = selectedDetailMatchId
    ? matches.find((m) => m.id === selectedDetailMatchId) || null
    : null;

  const detailInnIdx = detailMatch
    ? typeof detailMatch.activeInningsIndex === "number"
      ? detailMatch.activeInningsIndex
      : Math.max(0, (detailMatch.innings?.length || 1) - 1)
    : 0;

  const detailCurrentInn = detailMatch
    ? detailMatch.innings?.[detailInnIdx] || detailMatch.innings?.[0] || null
    : null;

  const detailBpo = detailMatch
    ? Math.max(1, Number(detailMatch.ballsPerOver || 6))
    : 6;

  const pendingTeamObj = pendingRemoveTeamId
    ? teams.find((t) => t.id === pendingRemoveTeamId) || null
    : null;

  return (
    <>
      {renderActiveViewBody()}

      {pendingTeamObj && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-4 space-y-3 text-xs text-white">
            <div className="font-black text-sm text-rose-300">
              संघ काढायचा का? (Yes / No)
            </div>
            <div className="text-slate-300 leading-relaxed">
              <strong className="text-white">{pendingTeamObj.name}</strong>{" "}
              स्पर्धेतून काढायचा आहे का?
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingRemoveTeamId("")}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  const tid = pendingTeamObj.id;
                  setPendingRemoveTeamId("");
                  handleRemoveTeam(tid);
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black cursor-pointer"
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {detailMatch && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-950 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-xs text-white">
            <div className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-900 border-b border-slate-800">
              <div className="min-w-0">
                <div className="font-black text-sm text-amber-300 truncate">
                  {detailMatch.tournamentName || "Match"} • Match #
                  {detailMatch.matchNumber || 1}
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {teamMap[detailMatch.teamAId]?.name || "Team A"} vs{" "}
                  {teamMap[detailMatch.teamBId]?.name || "Team B"}
                  {detailMatch.resultText ? ` • ${detailMatch.resultText}` : ""}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDetailMatchId("")}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-black cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>बंद करा</span>
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1 bg-slate-900/80 px-3 py-2 border-b border-slate-800">
              {[
                { id: "summary", label: "Summary" },
                { id: "scorecard", label: "Scorecard" },
                { id: "balls", label: "Balls" },
                { id: "stats", label: "Stats" },
                { id: "info", label: "Info" }
              ].map((mtTab) => (
                <button
                  key={mtTab.id}
                  type="button"
                  onClick={() => setMatchDetailTab(mtTab.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${
                    matchDetailTab === mtTab.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800/80 text-slate-300 hover:text-white"
                  }`}
                >
                  {mtTab.label}
                </button>
              ))}
            </div>

            <div className="p-3 overflow-y-auto flex-1">
              <MatchCentreTabsView
                tab={matchDetailTab}
                match={detailMatch}
                currentInn={detailCurrentInn}
                teamMap={teamMap}
                playerMap={playerMap}
                bpo={detailBpo}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
  // === SECTION 05: MATCH DETAILS MODAL, TEAM REMOVE CONFIRM & ROOT RETURN END ===
}
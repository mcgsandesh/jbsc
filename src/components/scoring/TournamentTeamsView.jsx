// src/components/scoring/TournamentTeamsView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Users,
  Search,
  Plus,
  Trash2,
  ArrowLeft
} from "lucide-react";
import {
  getTournaments,
  addTeamToTournament,
  removeTeamFromTournament,
  getPlayers,
  removePlayerFromTeam,
  setTeamPlayerLineStatus,
  getMatches
} from "../../services/scoringLocalEngine";
import {
  getClubTeams,
  hydrateMasterTeamsLocalFirst,
  normalizeClubId
} from "../../services/teamMasterService";
import { readClubsCache } from "../../services/clubAccessService";
import { pushClubBundleToFirebase } from "../../services/scoringCloudSync";
import { db } from "../../config/firebase";
import { showSuccess, showError } from "../../utils/alert";
import TeamDetailSubView, { EntityCircleBadge } from "./TeamDetailSubView";
import MatchCentreTabsView from "./MatchCentreTabsView";
import CreateTeamSubView from "./CreateTeamSubView";
import AddPlayerSubView from "./AddPlayerSubView";
import CreatePlayerSubView from "./CreatePlayerSubView";

function isTeamBelongingToTournamentClub(teamObj = {}, tournamentObj = null) {
  const targetClubId = normalizeClubId(
    tournamentObj?.clubId || tournamentObj?.club || "",
    ""
  ).toLowerCase();

  if (!targetClubId) return true;

  const teamClubVal = normalizeClubId(
    teamObj?.clubId || teamObj?.club || "",
    ""
  ).toLowerCase();

  if (!teamClubVal) return false;
  if (teamClubVal === targetClubId) return true;

  const targetPrefix = targetClubId.split(/[-_]/)[0]?.trim();
  const teamPrefix = teamClubVal.split(/[-_]/)[0]?.trim();

  return Boolean(
    targetPrefix &&
      teamPrefix &&
      (targetPrefix === teamPrefix ||
        targetClubId.startsWith(`${teamPrefix}-`) ||
        teamClubVal.startsWith(`${targetPrefix}-`))
  );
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
  // #region SECTION 01: COMPONENT STATE
  // === SECTION 01: COMPONENT STATE START ===
  const [tournaments, setTournaments] = useState([]);
  const [activeTournamentId, setActiveTournamentId] = useState(tournamentId);
  const [clubs, setClubs] = useState(() => readClubsCache());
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
  const [createPlayerInitialName, setCreatePlayerInitialName] = useState("");

  // Squad Search & Sort
  const [squadFilterQuery, setSquadFilterQuery] = useState("");
  const [sortAzEnabled, setSortAzEnabled] = useState(false);
  // === SECTION 01: COMPONENT STATE END ===
  // #endregion

  // #region SECTION 02: DATA LOAD & DERIVED LISTS
  // === SECTION 02: DATA LOAD & DERIVED LISTS START ===
  const reloadAll = () => {
    const trnList = getTournaments();
    const clubList = readClubsCache();
    const tmList = getClubTeams("", { includeAllClubs: true });
    const plList = getPlayers();
    const mtList = getMatches();

    setTournaments(trnList);
    setClubs(clubList);
    setTeams(tmList);
    setPlayers(plList);
    setMatches(mtList);

    const targetTrnId =
      tournamentId || activeTournamentId || (trnList[0]?.id ?? "");
    setActiveTournamentId(targetTrnId);
  };

  useEffect(() => {
    reloadAll();
    hydrateMasterTeamsLocalFirst("", { force: false }).then(() => {
      setTeams(getClubTeams("", { includeAllClubs: true }));
    });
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

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || null,
    [tournaments, activeTournamentId]
  );

  const effectiveTournamentClubId = useMemo(
    () =>
      normalizeClubId(
        activeTournament?.clubId || activeTournament?.club || "",
        ""
      ),
    [activeTournament]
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
        .filter(
          (tm) => tm && isTeamBelongingToTournamentClub(tm, activeTournament)
        ),
    [tournamentTeamIds, teams, activeTournament]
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
      if (!isTeamBelongingToTournamentClub(tm, activeTournament)) return false;
      if (!q) return true;
      return (
        String(tm.teamCode || "").toLowerCase().includes(q) ||
        String(tm.shortName || "").toLowerCase().includes(q) ||
        String(tm.name || "").toLowerCase().includes(q) ||
        String(tm.place || "").toLowerCase().includes(q) ||
        String(tm.club || "").toLowerCase().includes(q) ||
        String(tm.clubId || "").toLowerCase().includes(q)
      );
    });
  }, [teams, tournamentTeamIds, activeTournament, teamSearch]);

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
  // #endregion

  // #region SECTION 03: TEAM & SQUAD HANDLERS
  // === SECTION 03: TEAM & SQUAD HANDLERS START ===
  const syncTournamentTeamsBundle = async (targetClubId) => {
    const cleanCid = normalizeClubId(targetClubId || "", "");
    if (!db || !cleanCid) return;
    try {
      await pushClubBundleToFirebase(db, cleanCid, {
        tournaments: getTournaments(),
        teams: getClubTeams("", { includeAllClubs: true })
      });
    } catch (err) {
      console.warn("[TOURNAMENT_TEAMS_BUNDLE_SYNC]", err?.message || err);
    }
  };

  const openTeamDetailSubView = (teamId, initialTabName = "overview") => {
    setSelectedTeamId(teamId);
    setTeamDetailTab(initialTabName);
    setTeamScope("tournament");
    setSquadFilterQuery("");
    setSubView("team_detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddExistingTeam = async (teamId) => {
    if (!activeTournament) {
      showError("स्पर्धा निवडा", "कृपया आधी स्पर्धा निवडा किंवा तयार करा.");
      return;
    }

    const tmObj = teamMap[teamId];
    if (tmObj && !isTeamBelongingToTournamentClub(tmObj, activeTournament)) {
      showError(
        "वेगळा Club",
        `हा संघ "${effectiveTournamentClubId}" या स्पर्धेच्या Club चा नाही.`
      );
      return;
    }

    addTeamToTournament(activeTournament.id, teamId);
    setSelectedTeamId(teamId);
    reloadAll();
    await syncTournamentTeamsBundle(effectiveTournamentClubId);
    showSuccess("संघ जोडला", "संघ स्पर्धेत समाविष्ट केला आहे.");
  };

  const handleRemoveTeam = async (teamId) => {
    if (!activeTournament) return;
    removeTeamFromTournament(activeTournament.id, teamId);
    if (selectedTeamId === teamId) {
      setSelectedTeamId("");
      setSubView("teams_list");
    }
    reloadAll();
    await syncTournamentTeamsBundle(effectiveTournamentClubId);
    showSuccess("संघ काढला", "संघ स्पर्धेतून काढून टाकला आहे.");
  };
  // === SECTION 03: TEAM & SQUAD HANDLERS END ===
  // #endregion

  // #region SECTION 04: ACTIVE VIEW BODY RENDERER
  // === SECTION 04: ACTIVE VIEW BODY RENDERER START ===
  const renderActiveViewBody = () => {
    if (subView === "create_team") {
      return (
        <CreateTeamSubView
          activeTournament={activeTournament}
          effectiveTournamentClubId={effectiveTournamentClubId}
          clubs={clubs}
          onBack={() => setSubView("teams_list")}
          onTeamCreated={async (created, resolvedClub, addedToTrn) => {
            if (addedToTrn && created?.id) {
              setSelectedTeamId(created.id);
            }
            setSubView("teams_list");
            reloadAll();
            await syncTournamentTeamsBundle(resolvedClub);
          }}
        />
      );
    }

    if (subView === "add_player") {
      return (
        <AddPlayerSubView
          currentTeam={currentTeam}
          tournamentTeams={tournamentTeams}
          players={players}
          playerMap={playerMap}
          onBack={() =>
            setSubView(currentTeam ? "team_detail" : "teams_list")
          }
          onOpenCreatePlayer={(prefillName = "") => {
            setCreatePlayerInitialName(prefillName);
            setSubView("create_player");
          }}
          onPlayerAdded={() => {
            reloadAll();
          }}
        />
      );
    }

    if (subView === "create_player") {
      return (
        <CreatePlayerSubView
          currentTeam={currentTeam}
          initialName={createPlayerInitialName}
          onBack={() =>
            setSubView(currentTeam ? "team_detail" : "teams_list")
          }
          onPlayerCreated={() => {
            setCreatePlayerInitialName("");
            setTeamDetailTab("players");
            setSubView(currentTeam ? "team_detail" : "teams_list");
            reloadAll();
          }}
        />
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
          onOpenAddPlayer={() => setSubView("add_player")}
          onOpenCreatePlayer={() => {
            setCreatePlayerInitialName("");
            setSubView("create_player");
          }}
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
              <div className="min-w-0">
                <h1 className="text-sm sm:text-xl font-black text-white truncate">
                  संघ (Teams)
                </h1>
                {effectiveTournamentClubId && (
                  <div className="text-[10px] font-mono text-amber-300 truncate">
                    Club ID: {effectiveTournamentClubId}
                  </div>
                )}
              </div>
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
                placeholder={`${
                  effectiveTournamentClubId || "Club"
                } संघ ID / Name सर्च करा...`}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white"
              />
            </div>
          </div>

          {teamSearch.trim() && (
            <div className="bg-slate-950 border border-amber-400/30 rounded-xl p-2.5 space-y-1.5">
              <div className="text-[11px] font-black text-amber-300">
                {effectiveTournamentClubId
                  ? `${effectiveTournamentClubId} क्लबच्या संघांमधून जोडा:`
                  : "आधीच्या संघांमधून जोडा:"}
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
                  या Club मध्ये जुळणारा संघ सापडला नाही. &ldquo;New Team&rdquo; वापरून तयार करा.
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
  // #endregion

  // #region SECTION 05: MATCH DETAILS MODAL, TEAM REMOVE CONFIRM & ROOT RETURN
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
  // #endregion
}
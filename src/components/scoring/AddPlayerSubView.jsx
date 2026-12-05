// src/components/scoring/AddPlayerSubView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Plus,
  Search,
  UserPlus
} from "lucide-react";
import { createPlayer, addPlayerToTeam } from "../../services/scoringLocalEngine";
import {
  searchJbscMasterPlayers,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import { showSuccess } from "../../utils/alert";
import { EntityCircleBadge } from "./TeamDetailSubView";

export default function AddPlayerSubView({
  currentTeam,
  tournamentTeams = [],
  players = [],
  playerMap = {},
  onBack,
  onOpenCreatePlayer,
  onPlayerAdded
}) {
  const [playerSearch, setPlayerSearch] = useState("");
  const [masterSearchResults, setMasterSearchResults] = useState([]);
  const [searchingMaster, setSearchingMaster] = useState(false);

  const rosterMap = useMemo(
    () => currentTeam?.squadRoster || {},
    [currentTeam]
  );
  const squadPlayerIds = useMemo(() => Object.keys(rosterMap), [rosterMap]);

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
        console.error("[AddPlayerSubView Master Search Error]", err);
      } finally {
        if (!cancelled) setSearchingMaster(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [playerSearch]);

  // त्याच स्पर्धेतील इतर संघांमध्ये कोणता खेळाडू जोडलेला आहे याचा मॅप
  const tournamentAssignedTeamsByPlayer = useMemo(() => {
    const map = new Map();
    const registerKey = (key, teamInfo) => {
      if (!key) return;
      const cleanKey = String(key).trim().toLowerCase();
      if (!cleanKey) return;
      const existing = map.get(cleanKey) || [];
      if (!existing.some((x) => x.teamId === teamInfo.teamId)) {
        map.set(cleanKey, [...existing, teamInfo]);
      }
    };

    (tournamentTeams || []).forEach((tm) => {
      const roster = tm?.squadRoster || {};
      Object.keys(roster).forEach((pid) => {
        const pObj = playerMap[pid];
        const info = {
          teamId: tm.id,
          teamName: tm.name || tm.shortName || "Team"
        };
        registerKey(pid, info);
        if (pObj?.id) registerKey(pObj.id, info);
        if (pObj?.playerCode) registerKey(pObj.playerCode, info);
        if (pObj?.name) registerKey(pObj.name, info);
      });
    });

    return map;
  }, [tournamentTeams, playerMap]);

  const combinedCandidatesToAdd = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const normCode = normalizePlayerIdCode(playerSearch).toLowerCase();
    const mapByKey = new Map();

    const matchesQuery = (name = "", code = "", role = "") => {
      if (!q) return true;
      const nLower = String(name || "").toLowerCase();
      const cLower = String(code || "").toLowerCase();
      const rLower = String(role || "").toLowerCase();
      return (
        nLower.includes(q) ||
        cLower.includes(q) ||
        (normCode && cLower.includes(normCode)) ||
        rLower.includes(q)
      );
    };

    (players || []).forEach((lp) => {
      if (!matchesQuery(lp.name, lp.playerCode, lp.role)) return;
      const key =
        String(lp.playerCode || "").toUpperCase() ||
        String(lp.name || "").toLowerCase();
      const alreadyInCurrentTeam = squadPlayerIds.includes(lp.id);

      const otherTeamsInTournament = (
        tournamentAssignedTeamsByPlayer.get(String(lp.id).toLowerCase()) ||
        tournamentAssignedTeamsByPlayer.get(
          String(lp.playerCode || "").toLowerCase()
        ) ||
        tournamentAssignedTeamsByPlayer.get(
          String(lp.name || "").toLowerCase()
        ) ||
        []
      ).filter((tInfo) => tInfo.teamId !== currentTeam?.id);

      mapByKey.set(key, {
        source: "local",
        localPlayerId: lp.id,
        playerCode: lp.playerCode || "",
        name: lp.name,
        role: lp.role || "All-rounder",
        mobile: lp.mobile || "",
        photoUrl: lp.photoUrl || "",
        alreadyInCurrentTeam,
        otherTeamsInTournament
      });
    });

    (masterSearchResults || []).forEach((mp) => {
      const mpName = mp.fullName || mp.name || "";
      if (!mpName || !matchesQuery(mpName, mp.playerId, mp.role)) return;
      const key =
        String(mp.playerId || "").toUpperCase() || mpName.toLowerCase();
      if (!mapByKey.has(key)) {
        const otherTeamsInTournament = (
          tournamentAssignedTeamsByPlayer.get(
            String(mp.playerId || "").toLowerCase()
          ) ||
          tournamentAssignedTeamsByPlayer.get(mpName.toLowerCase()) ||
          []
        ).filter((tInfo) => tInfo.teamId !== currentTeam?.id);

        mapByKey.set(key, {
          source: "master",
          localPlayerId: null,
          playerCode: mp.playerId || "",
          name: mpName,
          role: mp.role || "All-rounder",
          mobile: normalizeMobile10(mp.mobile || ""),
          photoUrl: mp.photoUrl || "",
          alreadyInCurrentTeam: false,
          otherTeamsInTournament
        });
      }
    });

    return Array.from(mapByKey.values());
  }, [
    players,
    playerSearch,
    masterSearchResults,
    squadPlayerIds,
    tournamentAssignedTeamsByPlayer,
    currentTeam?.id
  ]);

  const handleAddCandidate = (candidate, status = "playing") => {
    if (!currentTeam) return;
    const ensuredPlayer = candidate.localPlayerId
      ? (players || []).find((p) => p.id === candidate.localPlayerId)
      : createPlayer({
          playerCode: candidate.playerCode || undefined,
          name: candidate.name,
          mobile: candidate.mobile || "",
          role: candidate.role || "All-rounder",
          photoUrl: candidate.photoUrl || ""
        });

    if (!ensuredPlayer) return;
    addPlayerToTeam(currentTeam.id, ensuredPlayer.id, status);
    showSuccess(
      "खेळाडू जोडला",
      `"${ensuredPlayer.name}" ${currentTeam.name} मध्ये जोडला आहे.`
    );
    if (typeof onPlayerAdded === "function") {
      onPlayerAdded(ensuredPlayer);
    }
  };

  return (
    <div className="space-y-3.5 text-white min-h-[calc(100vh-140px)] flex flex-col">
      <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Plus className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-black truncate">
            Add Player • {currentTeam?.name || "Squad"}
          </h2>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>मागे</span>
        </button>
      </div>

      <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3 flex-1 flex flex-col min-h-0">
        <div className="relative shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={playerSearch}
            onChange={(e) => setPlayerSearch(e.target.value)}
            placeholder="नाव (उदा. Sandesh) किंवा ID (153 / JBSC-153)..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-xs sm:text-sm text-white"
          />
        </div>

        {searchingMaster && (
          <div className="text-[11px] text-amber-300 shrink-0">
            Master Players शोधत आहे...
          </div>
        )}

        <div className="space-y-2 flex-1 overflow-y-auto pr-0.5">
          {combinedCandidatesToAdd.length > 0 ? (
            combinedCandidatesToAdd.map((item, idx) => {
              const otherTeamNames = (item.otherTeamsInTournament || [])
                .map((t) => t.teamName)
                .filter(Boolean);

              return (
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
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-white truncate">
                          {item.name}
                        </span>
                        {item.playerCode && (
                          <span className="font-mono text-[10px] text-amber-300 bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/20">
                            {item.playerCode}
                          </span>
                        )}
                        {item.alreadyInCurrentTeam && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>जोडला आहे</span>
                          </span>
                        )}
                        {!item.alreadyInCurrentTeam &&
                          otherTeamNames.length > 0 && (
                            <span className="text-[10px] font-bold text-amber-300 bg-amber-400/15 px-2 py-0.5 rounded-full border border-amber-400/30">
                              {otherTeamNames.join(", ")} मध्ये जोडला आहे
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

                  {item.alreadyInCurrentTeam ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-black shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>जोडला आहे</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAddCandidate(item, "playing")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {otherTeamNames.length > 0 ? "तरीही जोडा" : "Add"}
                      </span>
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <div className="text-center py-6 space-y-2">
              <div className="text-xs text-slate-400">
                जोडण्यासारखे खेळाडू सापडले नाहीत.
              </div>
              <button
                type="button"
                onClick={() => onOpenCreatePlayer?.(playerSearch.trim())}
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
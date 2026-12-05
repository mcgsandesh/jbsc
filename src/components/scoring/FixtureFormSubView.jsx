// src/components/scoring/FixtureFormSubView.jsx
import React from "react";
import { Calendar, ArrowLeft, Save, Gavel } from "lucide-react";
import {
  MATCH_FORMATS,
  MATCH_TITLES
} from "../../services/scoringLocalEngine";
import {
  resolveTeamFromMaster,
  getTeamDisplayName,
  renderTeamLogoBadge,
  getMatchSerialNumber
} from "../../utils/fixtureTeamHelper";

// #region SECTION 01: MATCH CONFIGURATION PRESETS
// === SECTION 01: MATCH CONFIGURATION PRESETS START ===
const PRESET_OVERS = [4, 5, 6, 8, 10, 15, 20];
const PRESET_BALLS_PER_OVER = [4, 5, 6, 8];
const PRESET_PLAYERS_PER_SIDE = [8, 9, 10, 11];
// === SECTION 01: MATCH CONFIGURATION PRESETS END ===
// #endregion

export default function FixtureFormSubView({
  activeTournament,
  tournamentFormat,
  tournamentTeams = [],
  tournamentMatches = [],
  matches = [],
  masterTeams = [],
  teams = [],
  editingMatchId = "",
  matchCategory,
  setMatchCategory,
  groupName,
  setGroupName,
  newGroupName,
  setNewGroupName,
  teamToAddInGroup,
  setTeamToAddInGroup,
  matchTitle,
  setMatchTitle,
  teamAId,
  setTeamAId,
  teamBId,
  setTeamBId,
  venue,
  setVenue,
  date,
  setDate,
  time,
  setTime,
  overs,
  setOvers,
  ballsPerOver,
  setBallsPerOver,
  playersPerSide,
  setPlayersPerSide,
  scorerName,
  setScorerName,
  onCreateGroup,
  onAssignTeamToGroup,
  onOpenPickTeamA,
  onOpenPickTeamB,
  onSaveFixtureOnly,
  onStartMatchToToss,
  onBack
}) {
  // #region SECTION 02: DERIVED TOURNAMENT & MATCH FORM VALUES
  // === SECTION 02: DERIVED TOURNAMENT & MATCH FORM VALUES START ===
  const teamA = teamAId
    ? resolveTeamFromMaster(teamAId, masterTeams, teams)
    : null;
  const teamB = teamBId
    ? resolveTeamFromMaster(teamBId, masterTeams, teams)
    : null;

  const autoSeason = activeTournament?.season || "2026";
  const availableGroups = activeTournament?.groups || [];
  const assignedGroupTeamIds =
    matchCategory === "points_table" && groupName
      ? activeTournament?.groupTeams?.[groupName] || []
      : [];

  const readyForTeamAndMatchDetails =
    matchCategory === "other" ? Boolean(matchTitle) : Boolean(groupName);

  const editingMatchObj = editingMatchId
    ? matches.find((m) => m.id === editingMatchId)
    : null;

  const previewMatchNo = editingMatchObj
    ? getMatchSerialNumber(editingMatchObj, matches)
    : tournamentMatches.length + 1;
  // === SECTION 02: DERIVED TOURNAMENT & MATCH FORM VALUES END ===
  // #endregion

  return (
    <div className="space-y-3.5 text-white">
      {/* #region SECTION 03: TOP FORM HEADER & BACK BUTTON */}
      {/* === SECTION 03: TOP FORM HEADER & BACK BUTTON START === */}
      <div className="flex items-center justify-between bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm sm:text-base font-black">
            {editingMatchId
              ? `सामना एडिट करा • Match ${previewMatchNo}`
              : `नवीन सामना • Match ${previewMatchNo}`}
          </h2>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>मागे</span>
        </button>
      </div>
      {/* === SECTION 03: TOP FORM HEADER & BACK BUTTON END === */}
      {/* #endregion */}

      <form className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4">
        {/* #region SECTION 04: MATCH SUMMARY STRIP (NUMBER, TOURNAMENT & SEASON) */}
        {/* === SECTION 04: MATCH SUMMARY STRIP START === */}
        <div className="bg-slate-950 px-3.5 py-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 truncate">
            Match {previewMatchNo} •{" "}
            {activeTournament?.name || "Standalone"} •{" "}
            {tournamentFormat === MATCH_FORMATS.TEST ? "Test" : "One Day"}
          </span>
          <span className="font-black text-amber-300 bg-amber-400/10 px-2.5 py-0.5 rounded border border-amber-400/30 shrink-0">
            Season {autoSeason}
          </span>
        </div>
        {/* === SECTION 04: MATCH SUMMARY STRIP END === */}
        {/* #endregion */}

        {/* #region SECTION 05: MATCH CATEGORY, GROUP & TITLE SELECTOR */}
        {/* === SECTION 05: MATCH CATEGORY, GROUP & TITLE SELECTOR START === */}
        <div className="space-y-2.5 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
          <div className="text-xs font-black text-amber-300">
            १. सामना प्रकार निवडा
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMatchCategory("points_table");
                setGroupName("");
                setTeamAId("");
                setTeamBId("");
              }}
              className={`py-2.5 px-3 rounded-xl border text-xs font-black cursor-pointer ${
                matchCategory === "points_table"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-900 text-slate-300 border-slate-700"
              }`}
            >
              Points Table (Group)
            </button>
            <button
              type="button"
              onClick={() => {
                setMatchCategory("other");
                setGroupName("");
                setTeamAId("");
                setTeamBId("");
              }}
              className={`py-2.5 px-3 rounded-xl border text-xs font-black cursor-pointer ${
                matchCategory === "other"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-900 text-slate-300 border-slate-700"
              }`}
            >
              Other Matches
            </button>
          </div>

          {matchCategory === "points_table" && (
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <div className="text-xs font-bold text-slate-200">
                Group निवडा (नसेल तर तयार करा):
              </div>

              {availableGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {availableGroups.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setGroupName(g);
                        setTeamAId("");
                        setTeamBId("");
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                        groupName === g
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-slate-900 text-slate-300 border-slate-700 hover:text-white"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="नवीन ग्रुप नाव (उदा. Group A)"
                  className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={onCreateGroup}
                  className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer shrink-0"
                >
                  + Create Group
                </button>
              </div>

              {groupName && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2">
                    <select
                      value={teamToAddInGroup}
                      onChange={(e) => setTeamToAddInGroup(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs text-white"
                    >
                      <option value="">{groupName} मध्ये संघ जोडा...</option>
                      {tournamentTeams.map((tm) => {
                        const tmId = tm.teamId || tm.id || tm.docId;
                        return (
                          <option key={tmId} value={tmId}>
                            {getTeamDisplayName(tm, "", "Team")}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="button"
                      onClick={onAssignTeamToGroup}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer shrink-0"
                    >
                      जोडा
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {groupName} संघ ({assignedGroupTeamIds.length}):{" "}
                    {assignedGroupTeamIds.length > 0
                      ? assignedGroupTeamIds
                          .map((id) => {
                            const resolved = resolveTeamFromMaster(
                              id,
                              masterTeams,
                              teams
                            );
                            return resolved
                              ? getTeamDisplayName(resolved, "", "")
                              : "";
                          })
                          .filter(Boolean)
                          .join(", ")
                      : "अद्याप कोणताही संघ नाही."}
                  </div>
                </div>
              )}
            </div>
          )}

          {matchCategory === "other" && (
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-xs font-bold text-slate-200">
                Match Title निवडा:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MATCH_TITLES.map((titleOpt) => (
                  <button
                    key={titleOpt}
                    type="button"
                    onClick={() => setMatchTitle(titleOpt)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                      matchTitle === titleOpt
                        ? "bg-amber-400 text-slate-950 border-amber-300"
                        : "bg-slate-900 text-slate-300 border-slate-700 hover:text-white"
                    }`}
                  >
                    {titleOpt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {/* === SECTION 05: MATCH CATEGORY, GROUP & TITLE SELECTOR END === */}
        {/* #endregion */}

        {readyForTeamAndMatchDetails && (
          <>
            {/* #region SECTION 06: TEAM 1 & TEAM 2 SLOT BUTTONS */}
            {/* === SECTION 06: TEAM 1 & TEAM 2 SLOT BUTTONS START === */}
            <div className="grid grid-cols-2 gap-3 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
              <button
                type="button"
                onClick={onOpenPickTeamA}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 cursor-pointer"
              >
                {teamA ? (
                  renderTeamLogoBadge(teamA, "w-14 h-14", "text-sm")
                ) : (
                  <div className="w-14 h-14 rounded-full bg-slate-950 border border-dashed border-slate-600 flex items-center justify-center text-xs font-black text-slate-400">
                    Team A
                  </div>
                )}
                <span className="text-xs font-black text-white truncate max-w-full">
                  {teamA
                    ? getTeamDisplayName(teamA, "", "Team 1")
                    : "Team 1 निवडा"}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenPickTeamB}
                className="flex flex-col items-center justify-center gap-2 p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 cursor-pointer"
              >
                {teamB ? (
                  renderTeamLogoBadge(teamB, "w-14 h-14", "text-sm")
                ) : (
                  <div className="w-14 h-14 rounded-full bg-slate-950 border border-dashed border-slate-600 flex items-center justify-center text-xs font-black text-slate-400">
                    Team B
                  </div>
                )}
                <span className="text-xs font-black text-white truncate max-w-full">
                  {teamB
                    ? getTeamDisplayName(teamB, "", "Team 2")
                    : "Team 2 निवडा"}
                </span>
              </button>
            </div>
            {/* === SECTION 06: TEAM 1 & TEAM 2 SLOT BUTTONS END === */}
            {/* #endregion */}

            {/* #region SECTION 07: VENUE, DATE & TIME INPUTS */}
            {/* === SECTION 07: VENUE, DATE & TIME INPUTS START === */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Venue (ठिकाण)
                </label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="मैदानाचे नाव..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs sm:text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Time
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs text-white"
                  />
                </div>
              </div>
            </div>
            {/* === SECTION 07: VENUE, DATE & TIME INPUTS END === */}
            {/* #endregion */}

            {/* #region SECTION 08: OVERS & BALLS PER OVER PRESETS */}
            {/* === SECTION 08: OVERS & BALLS PER OVER PRESETS START === */}
            <div className="grid grid-cols-2 gap-2.5 bg-slate-950/70 p-3 rounded-2xl border border-slate-800">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-amber-300">
                  Overs
                </label>
                <input
                  type="number"
                  min="1"
                  value={overs}
                  onChange={(e) => setOvers(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
                />
                <div className="flex flex-wrap gap-1">
                  {PRESET_OVERS.map((ov) => (
                    <button
                      key={ov}
                      type="button"
                      onClick={() => setOvers(ov)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer ${
                        Number(overs) === ov
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {ov}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-amber-300">
                  Balls / Over
                </label>
                <input
                  type="number"
                  min="1"
                  max="12"
                  value={ballsPerOver}
                  onChange={(e) => setBallsPerOver(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
                />
                <div className="flex flex-wrap gap-1">
                  {PRESET_BALLS_PER_OVER.map((bpo) => (
                    <button
                      key={bpo}
                      type="button"
                      onClick={() => setBallsPerOver(bpo)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer ${
                        Number(ballsPerOver) === bpo
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {bpo}b
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {/* === SECTION 08: OVERS & BALLS PER OVER PRESETS END === */}
            {/* #endregion */}

            {/* #region SECTION 09: PLAYERS PER SIDE & SCORER INPUT */}
            {/* === SECTION 09: PLAYERS PER SIDE & SCORER INPUT START === */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/70 p-3 rounded-2xl border border-slate-800">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-200">
                  Players per Side
                </label>
                <input
                  type="number"
                  min="2"
                  max="15"
                  value={playersPerSide}
                  onChange={(e) => setPlayersPerSide(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_PLAYERS_PER_SIDE.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPlayersPerSide(cnt)}
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-black cursor-pointer ${
                        Number(playersPerSide) === cnt
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Scorer Name (पर्यायी)
                </label>
                <input
                  type="text"
                  value={scorerName}
                  onChange={(e) => setScorerName(e.target.value)}
                  placeholder="स्कोअररचे नाव..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs sm:text-sm text-white"
                />
              </div>
            </div>
            {/* === SECTION 09: PLAYERS PER SIDE & SCORER INPUT END === */}
            {/* #endregion */}

            {/* #region SECTION 10: SAVE FIXTURE & TOSS ACTION BUTTONS */}
            {/* === SECTION 10: SAVE FIXTURE & TOSS ACTION BUTTONS START === */}
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onSaveFixtureOnly}
                className="inline-flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-black cursor-pointer"
              >
                <Save className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Save Fixture</span>
              </button>

              <button
                type="button"
                onClick={onStartMatchToToss}
                className="inline-flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
              >
                <Gavel className="w-4 h-4 shrink-0" />
                <span>Toss करा</span>
              </button>
            </div>
            {/* === SECTION 10: SAVE FIXTURE & TOSS ACTION BUTTONS END === */}
            {/* #endregion */}
          </>
        )}
      </form>
    </div>
  );
}

//src/components/scoring/FixtureFormSubView.jsx (Sub-component): Group/Title निवड, Team 1/Team 2 पिकर, Date/Time/Venue/Overs आणि Save Fixture / Toss करा फॉर्म.
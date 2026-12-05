// src/components/scoring/BulkLeagueFixtureSubView.jsx
import React, { useState, useMemo } from "react";
import {
  Calendar,
  ArrowLeft,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Clock,
  MapPin,
  Layers
} from "lucide-react";
import { MATCH_TITLES } from "../../services/scoringLocalEngine";
import {
  resolveTeamFromMaster,
  getTeamDisplayName,
  renderTeamLogoBadge
} from "../../utils/fixtureTeamHelper";
import {
  buildBulkLeaguePreviewMatches,
  movePreviewMatchRow,
  updatePreviewMatchTime,
  recalculateMatchTimes
} from "../../utils/bulkLeagueFixtureHelper";
import { showError, showSuccess } from "../../utils/alert";

// #region SECTION 01: PRESET CONSTANTS
// === SECTION 01: PRESET CONSTANTS START ===
const PRESET_TEAM_COUNTS = [4, 5, 6, 8, 10, 12];
const PRESET_GAP_MINUTES = [15, 20, 25, 30];
const PRESET_OVERS = [4, 5, 6, 8, 10];
const PRESET_BALLS_PER_OVER = [4, 5, 6, 8];
const PRESET_PLAYERS_PER_SIDE = [6, 7, 8, 11];
// === SECTION 01: PRESET CONSTANTS END ===
// #endregion

export default function BulkLeagueFixtureSubView({
  activeTournament,
  tournamentTeams = [],
  masterTeams = [],
  teams = [],
  onConfirmSaveFixtures,
  onBack
}) {
  // #region SECTION 02: FORM, PREVIEW & RECREATE STATE
  // === SECTION 02: FORM, PREVIEW & RECREATE STATE START ===
  const availableGroups = activeTournament?.groups || [];

  const [step, setStep] = useState("setup"); // "setup" | "preview"
  const [matchCategory, setMatchCategory] = useState(
    availableGroups.length > 0 ? "points_table" : "other"
  );
  const [groupName, setGroupName] = useState(availableGroups[0] || "");
  const [matchTitle, setMatchTitle] = useState("League Match");

  const initialGroupCount = useMemo(() => {
    if (availableGroups.length > 0 && availableGroups[0]) {
      const ids = activeTournament?.groupTeams?.[availableGroups[0]] || [];
      return ids.length > 0 ? ids.length : 6;
    }
    return tournamentTeams.length >= 2 ? tournamentTeams.length : 6;
  }, [activeTournament, availableGroups, tournamentTeams]);

  const [expectedTeamCount, setExpectedTeamCount] = useState(initialGroupCount);
  const [date, setDate] = useState(activeTournament?.startDate || "");
  const [startTime, setStartTime] = useState("09:00");
  const [matchMinutes, setMatchMinutes] = useState(20);
  const [venue, setVenue] = useState(activeTournament?.venue || "");
  const [overs, setOvers] = useState(6);
  const [ballsPerOver, setBallsPerOver] = useState(6);
  const [playersPerSide, setPlayersPerSide] = useState(8);
  const [scorerName, setScorerName] = useState("");

  const [previewMatches, setPreviewMatches] = useState([]);
  const [recreateSalt, setRecreateSalt] = useState(0);
  const [savingBulk, setSavingBulk] = useState(false);
  // === SECTION 02: FORM, PREVIEW & RECREATE STATE END ===
  // #endregion

  // #region SECTION 03: GROUP TEAM RESOLUTION & MISMATCH NOTIFICATION
  // === SECTION 03: GROUP TEAM RESOLUTION & MISMATCH NOTIFICATION START ===
  const activePoolTeams = useMemo(() => {
    if (matchCategory === "points_table" && groupName) {
      const grpIds = Array.isArray(activeTournament?.groupTeams?.[groupName])
        ? activeTournament.groupTeams[groupName]
        : [];
      return grpIds
        .map((id) => resolveTeamFromMaster(id, masterTeams, teams))
        .filter(Boolean);
    }
    return tournamentTeams;
  }, [matchCategory, groupName, activeTournament, tournamentTeams, masterTeams, teams]);

  const actualTeamCount = activePoolTeams.length;
  const numericExpectedTeams = Math.max(2, Number(expectedTeamCount || 2));
  const hasTeamCountMismatch = actualTeamCount !== numericExpectedTeams;
  const totalPossiblePairs = (actualTeamCount * (actualTeamCount - 1)) / 2;
  // === SECTION 03: GROUP TEAM RESOLUTION & MISMATCH NOTIFICATION END ===
  // #endregion

  // #region SECTION 04: GENERATE, RECREATE, REORDER & SAVE HANDLERS
  // === SECTION 04: GENERATE, RECREATE, REORDER & SAVE HANDLERS START ===
  const handleGeneratePreview = (e, customSalt = recreateSalt) => {
    if (e) e.preventDefault();

    if (matchCategory === "points_table" && !groupName) {
      showError("ग्रुप निवडा", "कृपया लीगसाठी Group निवडा.");
      return;
    }

    if (actualTeamCount < 2) {
      showError(
        "पुरेसे संघ नाहीत",
        "लीग सामने तयार करण्यासाठी किमान २ संघ आवश्यक आहेत."
      );
      return;
    }

    const generated = buildBulkLeaguePreviewMatches({
      teams: activePoolTeams,
      tournament: activeTournament,
      matchCategory,
      groupName,
      matchTitle,
      venue,
      date,
      startTime,
      matchMinutes,
      overs,
      ballsPerOver,
      playersPerSide,
      scorerName,
      seedSalt: customSalt
    });

    setPreviewMatches(generated);
    setStep("preview");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleRecreatePreview = () => {
    const nextSalt = recreateSalt + 1;
    setRecreateSalt(nextSalt);
    handleGeneratePreview(null, nextSalt);
    showSuccess(
      "पुन्हा तयार केले (Recreated)",
      "सलग मॅचमध्ये संघ रिपीट न होता नवीन क्रम व टाइम-टेबल तयार केले आहे."
    );
  };

  const handleMoveRow = (fromIdx, toIdx) => {
    const reordered = movePreviewMatchRow(previewMatches, fromIdx, toIdx, {
      startTime,
      matchMinutes
    });
    setPreviewMatches(reordered);
  };

  const handleTimeChangeAtIndex = (idx, nextVal) => {
    setPreviewMatches((prev) => updatePreviewMatchTime(prev, idx, nextVal));
  };

  const handleAutoRecalcAllTimes = () => {
    setPreviewMatches((prev) =>
      recalculateMatchTimes(prev, {
        startTime,
        matchMinutes,
        preserveCustomTimes: false
      })
    );
    showSuccess(
      "वेळ री-सेट झाली",
      `${startTime} पासून प्रत्येक सामन्याची ${matchMinutes} मिनिटांची वेळ पुन्हा मोजली आहे.`
    );
  };

  const handleConfirmAndSave = async () => {
    if (!previewMatches.length || savingBulk) return;
    setSavingBulk(true);
    try {
      await onConfirmSaveFixtures?.(previewMatches);
    } finally {
      setSavingBulk(false);
    }
  };
  // === SECTION 04: GENERATE, RECREATE, REORDER & SAVE HANDLERS END ===
  // #endregion

  // #region SECTION 05: PREVIEW & CONFIRMATION VIEW
  // === SECTION 05: PREVIEW & CONFIRMATION VIEW START ===
  if (step === "preview") {
    return (
      <div className="space-y-3.5 text-white">
        <div className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-black truncate">
              League Preview ({previewMatches.length} Matches)
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setStep("setup")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>बदल करा</span>
          </button>
        </div>

        <div className="bg-amber-500/10 border border-amber-400/40 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <div className="font-black text-amber-300">
              डेटा अद्याप Database मध्ये Save झालेला नाही — आधी तपासून घ्या!
            </div>
            <div className="text-slate-300">
              {matchCategory === "points_table" && groupName
                ? `${groupName} • `
                : ""}
              {actualTeamCount} संघ • {previewMatches.length} सामने •{" "}
              {date || "Date TBA"} • Start {startTime} (+{matchMinutes} min)
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAutoRecalcAllTimes}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold cursor-pointer"
              title="Start Time व Gap नुसार सर्व वेळा पुन्हा मोजा"
            >
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>Reset Times</span>
            </button>

            <button
              type="button"
              onClick={handleRecreatePreview}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 text-xs font-black cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Recreate</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {previewMatches.map((item, idx) => {
            const tA = resolveTeamFromMaster(item.teamAId, masterTeams, teams);
            const tB = resolveTeamFromMaster(item.teamBId, masterTeams, teams);
            const prevItem = idx > 0 ? previewMatches[idx - 1] : null;
            const repeatsConsecutive =
              prevItem &&
              ([prevItem.teamAId, prevItem.teamBId].includes(item.teamAId) ||
                [prevItem.teamAId, prevItem.teamBId].includes(item.teamBId));

            return (
              <div
                key={item.tempId}
                className="bg-slate-900 rounded-2xl p-3 border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 text-[11px] font-black">
                      Match {idx + 1}
                    </span>
                    {repeatsConsecutive && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                        सलग संघ रिपीट
                      </span>
                    )}
                    {item.venue && (
                      <span className="text-[11px] text-slate-400">
                        • {item.venue}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={item.time}
                      onChange={(e) =>
                        handleTimeChangeAtIndex(idx, e.target.value)
                      }
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-bold text-amber-300"
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveRow(idx, idx - 1)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 cursor-pointer"
                      title="वर घ्या"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === previewMatches.length - 1}
                      onClick={() => handleMoveRow(idx, idx + 1)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 cursor-pointer"
                      title="खाली घ्या"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {renderTeamLogoBadge(
                      tA,
                      "w-7 h-7",
                      "text-[10px]",
                      item.teamAName
                    )}
                    <span className="text-xs sm:text-sm font-black text-white truncate">
                      {item.teamAName}
                    </span>
                  </div>

                  <span className="text-xs font-black text-amber-400 px-2 shrink-0">
                    VS
                  </span>

                  <div className="flex items-center justify-end gap-2 min-w-0 flex-1 text-right">
                    <span className="text-xs sm:text-sm font-black text-white truncate">
                      {item.teamBName}
                    </span>
                    {renderTeamLogoBadge(
                      tB,
                      "w-7 h-7",
                      "text-[10px]",
                      item.teamBName
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleRecreatePreview}
            className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs sm:text-sm font-black cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Recreate (बदल असल्यास पुन्हा करा)</span>
          </button>

          <button
            type="button"
            disabled={savingBulk}
            onClick={handleConfirmAndSave}
            className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {savingBulk
                ? "Saving..."
                : `Confirm & Save (${previewMatches.length} Matches)`}
            </span>
          </button>
        </div>
      </div>
    );
  }
  // === SECTION 05: PREVIEW & CONFIRMATION VIEW END ===
  // #endregion

  // #region SECTION 06: BULK LEAGUE SETUP FORM
  // === SECTION 06: BULK LEAGUE SETUP FORM START ===
  return (
    <div className="space-y-3.5 text-white">
      <div className="flex items-center justify-between bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm sm:text-base font-black">
            Bulk League Fixtures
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

      <form
        onSubmit={(e) => handleGeneratePreview(e, recreateSalt)}
        className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4"
      >
        <div className="space-y-2.5 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
          <div className="text-xs font-black text-amber-300">
            १. ग्रुप व संघ संख्या (Group & Teams)
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMatchCategory("points_table")}
              className={`py-2 px-3 rounded-xl border text-xs font-black cursor-pointer ${
                matchCategory === "points_table"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-900 text-slate-300 border-slate-700"
              }`}
            >
              Group League
            </button>
            <button
              type="button"
              onClick={() => setMatchCategory("other")}
              className={`py-2 px-3 rounded-xl border text-xs font-black cursor-pointer ${
                matchCategory === "other"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-900 text-slate-300 border-slate-700"
              }`}
            >
              All Tournament Teams
            </button>
          </div>

          {matchCategory === "points_table" ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {availableGroups.length > 0 ? (
                availableGroups.map((g) => {
                  const cnt = (activeTournament?.groupTeams?.[g] || []).length;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setGroupName(g);
                        if (cnt >= 2) setExpectedTeamCount(cnt);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                        groupName === g
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-slate-900 text-slate-300 border-slate-700"
                      }`}
                    >
                      {g} ({cnt})
                    </button>
                  );
                })
              ) : (
                <div className="text-xs text-slate-400">
                  स्पर्धेत अद्याप Group तयार केलेला नाही.
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {MATCH_TITLES.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setMatchTitle(opt)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                    matchTitle === opt
                      ? "bg-amber-400 text-slate-950 border-amber-300"
                      : "bg-slate-900 text-slate-300 border-slate-700"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label className="font-bold text-slate-200">
                No. of Teams (अपेक्षित संघ संख्या)
              </label>
              <span className="text-amber-300 font-black">
                Group मध्ये: {actualTeamCount} संघ ({totalPossiblePairs} सामने)
              </span>
            </div>
            <input
              type="number"
              min="2"
              max="32"
              value={expectedTeamCount}
              onChange={(e) => setExpectedTeamCount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
            />
            <div className="flex flex-wrap gap-1">
              {PRESET_TEAM_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setExpectedTeamCount(n)}
                  className={`px-2.5 py-0.5 rounded-md text-[10px] font-black cursor-pointer ${
                    Number(expectedTeamCount) === n
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {n} Teams
                </button>
              ))}
            </div>
          </div>

          {hasTeamCountMismatch && (
            <div className="bg-amber-500/15 border border-amber-400/50 rounded-xl p-2.5 flex items-start gap-2 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                तुम्ही <strong>{numericExpectedTeams}</strong> संघ अपेक्षित केले
                आहेत, पण{" "}
                <strong>
                  {matchCategory === "points_table" && groupName
                    ? `${groupName} मध्ये`
                    : "निवडीत"}
                </strong>{" "}
                सध्या <strong>{actualTeamCount}</strong> संघ आहेत. उपलब्ध{" "}
                <strong>{actualTeamCount}</strong> संघांचे {totalPossiblePairs}{" "}
                सामने तयार करता येतील.
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Date (तारीख)
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-amber-300 mb-1">
              Start Time (सुरुवात)
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-amber-300">
              Match Gap (मिनिटे)
            </label>
            <input
              type="number"
              min="5"
              max="180"
              value={matchMinutes}
              onChange={(e) => setMatchMinutes(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
            />
            <div className="flex flex-wrap gap-1">
              {PRESET_GAP_MINUTES.map((gMin) => (
                <button
                  key={gMin}
                  type="button"
                  onClick={() => setMatchMinutes(gMin)}
                  className={`px-2 py-0.5 rounded text-[10px] font-black cursor-pointer ${
                    Number(matchMinutes) === gMin
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {gMin}m
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
          <div>
            <label className="flex items-center gap-1 text-xs font-bold text-slate-300 mb-1">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>Place / Venue (ठिकाण)</span>
            </label>
            <input
              type="text"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="मैदानाचे नाव..."
              className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Scorer Name (पर्यायी)
            </label>
            <input
              type="text"
              value={scorerName}
              onChange={(e) => setScorerName(e.target.value)}
              placeholder="स्कोअररचे नाव..."
              className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
          <div className="space-y-1">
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
                  className={`px-2 py-0.5 rounded text-[10px] font-black cursor-pointer ${
                    Number(overs) === ov
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {ov}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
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
                  className={`px-2 py-0.5 rounded text-[10px] font-black cursor-pointer ${
                    Number(ballsPerOver) === bpo
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {bpo}b
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-200">
              Players / Side
            </label>
            <input
              type="number"
              min="2"
              max="15"
              value={playersPerSide}
              onChange={(e) => setPlayersPerSide(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white"
            />
            <div className="flex flex-wrap gap-1">
              {PRESET_PLAYERS_PER_SIDE.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setPlayersPerSide(cnt)}
                  className={`px-2 py-0.5 rounded text-[10px] font-black cursor-pointer ${
                    Number(playersPerSide) === cnt
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {cnt}P
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2"
        >
          <Layers className="w-4 h-4" />
          <span>Generate League Preview ({totalPossiblePairs} Matches)</span>
        </button>
      </form>
    </div>
  );
  // === SECTION 06: BULK LEAGUE SETUP FORM END ===
  // #endregion
}
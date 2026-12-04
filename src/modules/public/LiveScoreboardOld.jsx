// src/modules/public/LiveScoreboard.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  Trophy,
  ArrowLeft,
  Radio,
  CheckCircle2,
  Calendar,
  MapPin,
  BarChart3,
  Layers,
  Award
} from "lucide-react";
import {
  MATCH_FORMATS,
  getTournaments,
  getTeams,
  getPlayers,
  getMatches,
  computeGroupPointsTable,
  formatOversFromBalls
} from "../../services/scoringLocalEngine";
import { buildTournamentStatsAndAwardLists } from "../../services/tournamentAwardsAndSync";
import { liveSocket } from "../../services/liveBroadcastAndBackup";

const SB_BADGE = {
  OK: "background:#064e3b;color:#34d399;font-weight:bold;padding:2px 6px;border-radius:4px;",
  INFO: "background:#1e3a8a;color:#93c5fd;font-weight:bold;padding:2px 6px;border-radius:4px;",
  WARN: "background:#78350f;color:#fbbf24;font-weight:bold;padding:2px 6px;border-radius:4px;",
  ERR: "background:#7f1d1d;color:#f87171;font-weight:bold;padding:2px 6px;border-radius:4px;"
};

// localStorage मधील jbsc_live_latest_* कीजमधून लाइव्ह/शेड्युल्ड मॅचेस वाचतो
function readLivePayloadsFromStorage() {
  const list = [];
  if (typeof window === "undefined") return list;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("jbsc_live_latest_")) {
        const raw = window.localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.matchId) list.push(parsed);
        }
      }
    }
  } catch (err) {
    console.error("%c[SCOREBOARD][LIVE_CACHE_ERR]%c", SB_BADGE.ERR, "", err);
  }
  return list;
}

// Live payload ला matchCard साठी सुसंगत Match ऑब्जेक्टमध्ये रूपांतरित करतो
function livePayloadToMatchRecord(payload, existingMatch = null) {
  if (!payload?.matchId) return existingMatch;
  if (payload.fullMatch && typeof payload.fullMatch === "object") {
    return {
      ...(existingMatch || {}),
      ...payload.fullMatch,
      id: payload.fullMatch.id || payload.matchId,
      tournamentId:
        payload.fullMatch.tournamentId ||
        payload.tournamentId ||
        existingMatch?.tournamentId ||
        "",
      tournamentName:
        payload.fullMatch.tournamentName ||
        payload.tournamentName ||
        existingMatch?.tournamentName ||
        "",
      status: payload.status || payload.fullMatch.status || "live"
    };
  }

  return {
    ...(existingMatch || {}),
    id: payload.matchId,
    tournamentId: payload.tournamentId || existingMatch?.tournamentId || "",
    tournamentName:
      payload.tournamentName || existingMatch?.tournamentName || "",
    matchLabel: payload.matchLabel || existingMatch?.matchLabel || "",
    matchTitle: payload.roundLabel || existingMatch?.matchTitle || "Match",
    status: payload.status || existingMatch?.status || "live",
    overs: payload.maxOvers || existingMatch?.overs || 6,
    ballsPerOver: existingMatch?.ballsPerOver || 6,
    resultText: payload.resultText || existingMatch?.resultText || "",
    _liveSummary: {
      battingTeam: payload.battingTeam,
      bowlingTeam: payload.bowlingTeam,
      score: payload.score,
      oversFormatted: payload.oversFormatted
    }
  };
}

// #region SECTION 01: AVATAR & TEAM LOGO HELPERS
// === SECTION 01: AVATAR & TEAM LOGO HELPERS START ===
function getMediaSrc(obj = {}) {
  return (
    obj?.logoUrl ||
    obj?.photoUrl ||
    obj?.avatarUrl ||
    obj?.imageUrl ||
    obj?.logo ||
    obj?.photo ||
    obj?.avatar ||
    obj?.image ||
    ""
  );
}

function PublicCircleMedia({
  name = "",
  obj = null,
  sizeClass = "w-8 h-8",
  ringClass = "border-slate-700"
}) {
  const [imgErr, setImgErr] = useState(false);
  const src = getMediaSrc(obj || {});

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
        className={`${sizeClass} rounded-full object-cover object-top bg-black border ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border ${ringClass} text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}
// === SECTION 01: AVATAR & TEAM LOGO HELPERS END ===
// #endregion

// #region SECTION 02: MATCH DETAIL SCORECARD & BALL-BY-BALL PANEL
// === SECTION 02: MATCH DETAIL SCORECARD & BALL-BY-BALL PANEL START ===
function PublicMatchDetailPanel({
  matchObj,
  teamMap,
  playerMap,
  detailSubTab,
  setDetailSubTab
}) {
  const inningsList = Array.isArray(matchObj?.innings) ? matchObj.innings : [];
  const defaultInnIdx =
    typeof matchObj?.activeInningsIndex === "number"
      ? matchObj.activeInningsIndex
      : Math.max(0, inningsList.length - 1);

  const [selectedInnIdx, setSelectedInnIdx] = useState(defaultInnIdx);

  useEffect(() => {
    setSelectedInnIdx(defaultInnIdx);
  }, [defaultInnIdx, matchObj?.id]);

  if (!matchObj || inningsList.length === 0) {
    return (
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-xs text-slate-400">
        अद्याप इनिंग्स डेटा उपलब्ध नाही.
      </div>
    );
  }

  const inn = inningsList[selectedInnIdx] || inningsList[0];
  const batTeam = teamMap[inn.battingTeamId] || { name: "Batting Team" };
  const bowlTeam = teamMap[inn.bowlingTeamId] || { name: "Bowling Team" };
  const bpo = Math.max(1, Number(matchObj.ballsPerOver || 6));
  const pStats = inn.playerStats || {};
  const outSet = new Set(Array.isArray(inn.outPlayerIds) ? inn.outPlayerIds : []);

  const dismissalByPlayer = {};
  (inn.balls || []).forEach((bl) => {
    if (bl.isWicket) {
      const victimId = bl.runOutPlayerId || bl.strikerId;
      const bowlerName = playerMap[bl.bowlerId]?.name || "Bowler";
      const fielderName = playerMap[bl.fielderId]?.name || "";
      let reason = bl.wicketType || "Out";

      if (bl.wicketType === "Caught") {
        reason = fielderName
          ? `c ${fielderName} b ${bowlerName}`
          : `Caught b ${bowlerName}`;
      } else if (bl.wicketType === "Stumped") {
        reason = fielderName
          ? `st ${fielderName} b ${bowlerName}`
          : `Stumped b ${bowlerName}`;
      } else if (bl.wicketType === "Run Out") {
        reason = fielderName ? `Run Out (${fielderName})` : "Run Out";
      } else if (bl.wicketType === "Bowled" || bl.wicketType === "LBW") {
        reason = `${bl.wicketType} b ${bowlerName}`;
      }

      if (victimId) dismissalByPlayer[victimId] = reason;
      if (bl.isMagicBall && bl.magicTargetPlayerId) {
        dismissalByPlayer[bl.magicTargetPlayerId] = `Magic Ball b ${bowlerName}`;
      }
    }
  });

  const rosterIds = Object.keys(batTeam.squadRoster || {});
  const allBatIds = Array.from(
    new Set(
      [
        ...rosterIds,
        ...Object.keys(pStats),
        inn.strikerId,
        inn.nonStrikerId
      ].filter(Boolean)
    )
  );

  const battedPlayers = allBatIds.filter((pid) => {
    const st = pStats[pid];
    return (
      pid === inn.strikerId ||
      pid === inn.nonStrikerId ||
      outSet.has(pid) ||
      Boolean(dismissalByPlayer[pid]) ||
      Number(st?.balls || 0) > 0 ||
      Number(st?.runs || 0) > 0
    );
  });

  const yetToBatNames = allBatIds
    .filter((pid) => !battedPlayers.includes(pid))
    .map((pid) => playerMap[pid]?.name)
    .filter(Boolean);

  let wdRuns = 0;
  let nbRuns = 0;
  let bRuns = 0;
  let lbRuns = 0;
  let totalExtras = 0;

  (inn.balls || []).forEach((bl) => {
    const ext = Number(bl.extrasRuns || 0);
    if (bl.extrasType === "wd") {
      const val = ext > 0 ? ext : 1;
      wdRuns += val;
      totalExtras += val;
    } else if (bl.extrasType === "nb") {
      const val = ext > 0 ? ext : 1;
      nbRuns += val;
      totalExtras += val;
    } else if (bl.extrasType === "bye") {
      const val = ext > 0 ? ext : 1;
      bRuns += val;
      totalExtras += val;
    } else if (bl.extrasType === "lb") {
      const val = ext > 0 ? ext : 1;
      lbRuns += val;
      totalExtras += val;
    }
  });

  const bowlerIds = Array.from(
    new Set(
      [...(inn.balls || []).map((b) => b.bowlerId), inn.bowlerId].filter(Boolean)
    )
  );

  let runAcc = Number(inn.bonusRuns || 0);
  let wktAcc = 0;
  let legalAcc = 0;
  let overStartIdx = 0;
  const feedItems = [];

  (inn.balls || []).forEach((bl, idx) => {
    const batR = Number(bl.runs || 0);
    const extR = Number(bl.extrasRuns || 0);
    const addR =
      bl.extrasType === "nb" || bl.extrasType === "wd"
        ? (extR > 0 ? extR : 1) + batR
        : batR + extR;
    const isLegal = bl.extrasType !== "wd" && bl.extrasType !== "nb";
    const addW = bl.isWicket
      ? bl.isMagicBall && bl.magicTargetPlayerId
        ? 2
        : 1
      : 0;

    runAcc += addR;
    wktAcc += addW;
    if (isLegal) legalAcc += 1;

    const strikerName = playerMap[bl.strikerId]?.name || "Batter";
    const bowlerName = playerMap[bl.bowlerId]?.name || "Bowler";
    const ovStr = formatOversFromBalls(legalAcc, bpo);

    let desc = `${bowlerName} to ${strikerName}, `;
    if (bl.isWicket) {
      desc += `OUT! (${bl.wicketType || "Wicket"})`;
    } else if (bl.extrasType === "wd") {
      desc += `Wide${extR > 1 ? ` +${extR - 1}` : ""}`;
    } else if (bl.extrasType === "nb") {
      desc += `No Ball${batR > 0 ? ` + ${batR} runs` : ""}`;
    } else if (addR === 6) {
      desc += "SIX! 6 runs";
    } else if (addR === 4) {
      desc += "FOUR! 4 runs";
    } else if (addR === 0) {
      desc += "dot ball (0 runs)";
    } else {
      desc += `${addR} run${addR > 1 ? "s" : ""}`;
    }

    feedItems.push({
      kind: bl.isWicket ? "wicket" : "ball",
      id: bl.id || `bl_${idx}`,
      ovStr,
      scoreAfter: `${runAcc}-${wktAcc}`,
      desc,
      strikerName,
      bowlerName,
      badgeText: bl.isWicket
        ? "W"
        : bl.extrasType === "wd"
        ? "Wd"
        : bl.extrasType === "nb"
        ? "NB"
        : `${addR}`
    });

    if (isLegal && legalAcc > 0 && legalAcc % bpo === 0) {
      const ovNum = legalAcc / bpo;
      const slice = (inn.balls || []).slice(overStartIdx, idx + 1);
      const ovRuns = slice.reduce((sum, item) => {
        const er = Number(item.extrasRuns || 0);
        const br = Number(item.runs || 0);
        if (item.extrasType === "nb" || item.extrasType === "wd") {
          return sum + (er > 0 ? er : 1) + br;
        }
        return sum + br + er;
      }, 0);

      feedItems.push({
        kind: "over_summary",
        id: `ov_sum_${ovNum}`,
        ovNum,
        ovRuns,
        scoreAtEnd: `${runAcc}-${wktAcc}`,
        bowlerName,
        strikerName
      });
      overStartIdx = idx + 1;
    }
  });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
        <button
          type="button"
          onClick={() => setDetailSubTab("scorecard")}
          className={`py-2 rounded-xl text-xs font-black cursor-pointer ${
            detailSubTab === "scorecard"
              ? "bg-amber-400 text-slate-950"
              : "text-slate-300 hover:text-white"
          }`}
        >
          Scorecard
        </button>
        <button
          type="button"
          onClick={() => setDetailSubTab("balls")}
          className={`py-2 rounded-xl text-xs font-black cursor-pointer ${
            detailSubTab === "balls"
              ? "bg-amber-400 text-slate-950"
              : "text-slate-300 hover:text-white"
          }`}
        >
          Ball-by-Ball ({(inn.balls || []).length})
        </button>
      </div>

      {inningsList.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto">
          {inningsList.map((item, i) => {
            const tName =
              teamMap[item.battingTeamId]?.name || `Innings ${i + 1}`;
            return (
              <button
                key={i}
                type="button"
                onClick={() => setSelectedInnIdx(i)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer border ${
                  selectedInnIdx === i
                    ? "bg-amber-400 text-slate-950 border-amber-400"
                    : "bg-slate-900 text-slate-200 border-slate-700"
                }`}
              >
                {i + 1}Inn • {tName} ({Number(item.runs || 0)}-
                {Number(item.wickets || 0)})
              </button>
            );
          })}
        </div>
      )}

      {detailSubTab === "scorecard" ? (
        <div className="bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-800 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <span className="font-black text-amber-300">
              Batting: {batTeam.name}
            </span>
            <span className="font-bold text-slate-300">
              Bowling: {bowlTeam.name}
            </span>
          </div>

          <div className="grid grid-cols-7 text-[10px] text-slate-400 font-bold px-2">
            <span className="col-span-2">Batsman</span>
            <span className="text-right">R</span>
            <span className="text-right">B</span>
            <span className="text-right">4s</span>
            <span className="text-right">6s</span>
            <span className="text-right">SR</span>
          </div>

          <div className="space-y-1.5">
            {battedPlayers.length > 0 ? (
              battedPlayers.map((pid) => {
                const pl = playerMap[pid] || { name: "Player" };
                const st = pStats[pid] || {
                  runs: 0,
                  balls: 0,
                  fours: 0,
                  sixes: 0
                };
                const isStriker = pid === inn.strikerId;
                const isOut =
                  outSet.has(pid) || Boolean(dismissalByPlayer[pid]);
                const sr =
                  Number(st.balls || 0) > 0
                    ? (
                        (Number(st.runs || 0) / Number(st.balls || 0)) *
                        100
                      ).toFixed(1)
                    : "0.0";

                return (
                  <div
                    key={pid}
                    className="grid grid-cols-7 items-center bg-slate-950/90 px-2 py-2 rounded-xl border border-slate-800/90"
                  >
                    <div className="col-span-2 flex items-center gap-2 min-w-0">
                      <PublicCircleMedia
                        name={pl.name}
                        obj={pl}
                        sizeClass="w-7 h-7"
                      />
                      <div className="min-w-0">
                        <div className="font-black text-white truncate">
                          {pl.name}
                          {isStriker ? " *" : ""}
                        </div>
                        <div
                          className={`text-[10px] truncate ${
                            isOut ? "text-rose-400" : "text-emerald-400"
                          }`}
                        >
                          {isOut ? dismissalByPlayer[pid] || "Out" : "not out"}
                        </div>
                      </div>
                    </div>

                    <span className="text-right font-black text-amber-300">
                      {Number(st.runs || 0)}
                    </span>
                    <span className="text-right text-slate-300">
                      {Number(st.balls || 0)}
                    </span>
                    <span className="text-right text-slate-300">
                      {Number(st.fours || 0)}
                    </span>
                    <span className="text-right text-slate-300">
                      {Number(st.sixes || 0)}
                    </span>
                    <span className="text-right font-mono text-slate-200">
                      {sr}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="text-slate-400 text-center py-3">
                अद्याप बॅट्समन आकडेवारी नाही.
              </div>
            )}
          </div>

          <div className="bg-slate-950 rounded-xl p-2.5 border border-slate-800 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-300">
              <span>Extras</span>
              <span>
                <strong className="text-white">{totalExtras}</strong> (WD{" "}
                {wdRuns}, NB {nbRuns}, B {bRuns}, LB {lbRuns})
              </span>
            </div>
            <div className="flex items-center justify-between font-black text-amber-300 pt-1 border-t border-slate-800">
              <span>Total</span>
              <span>
                {Number(inn.runs || 0)}/{Number(inn.wickets || 0)} (
                {formatOversFromBalls(inn.legalBalls || 0, bpo)} Ov)
              </span>
            </div>
          </div>

          {yetToBatNames.length > 0 && (
            <div className="text-[11px] text-slate-400">
              <strong className="text-slate-300">Yet To Bat:</strong>{" "}
              {yetToBatNames.join(", ")}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="grid grid-cols-6 text-[10px] text-slate-400 font-bold px-2">
              <span className="col-span-2 text-amber-300">Bowler</span>
              <span className="text-right">O</span>
              <span className="text-right">R</span>
              <span className="text-right">W</span>
              <span className="text-right">Eco</span>
            </div>

            {bowlerIds.length > 0 ? (
              bowlerIds.map((bid) => {
                const bw = playerMap[bid] || { name: "Bowler" };
                const bSt = pStats[bid] || {
                  ballsBowled: 0,
                  runsConceded: 0,
                  wickets: 0
                };
                const bBalls = Number(bSt.ballsBowled || 0);
                const bRuns = Number(bSt.runsConceded || 0);
                const eco =
                  bBalls > 0 ? (bRuns / (bBalls / bpo)).toFixed(1) : "0.0";

                return (
                  <div
                    key={bid}
                    className="grid grid-cols-6 items-center bg-slate-950/90 px-2 py-2 rounded-xl border border-slate-800/90"
                  >
                    <span className="col-span-2 font-bold text-white truncate">
                      {bw.name} {bid === inn.bowlerId ? "⚾" : ""}
                    </span>
                    <span className="text-right font-mono text-slate-300">
                      {formatOversFromBalls(bBalls, bpo)}
                    </span>
                    <span className="text-right text-slate-300">{bRuns}</span>
                    <span className="text-right font-black text-amber-300">
                      {Number(bSt.wickets || 0)}
                    </span>
                    <span className="text-right font-mono text-slate-300">
                      {eco}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="text-slate-400 text-center py-2">
                अद्याप गोलंदाज आकडेवारी नाही.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-800 space-y-2.5 text-xs">
          <div className="flex items-center justify-between font-black text-amber-300">
            <span>Ball-by-Ball Score ({(inn.balls || []).length} Balls)</span>
            <span className="text-white">
              {Number(inn.runs || 0)}/{Number(inn.wickets || 0)} (
              {formatOversFromBalls(inn.legalBalls || 0, bpo)} Ov)
            </span>
          </div>

          {feedItems.length === 0 ? (
            <div className="text-slate-400 text-center py-6">
              अद्याप बॉल लॉग नाही.
            </div>
          ) : (
            <div className="space-y-2">
              {[...feedItems].reverse().map((item) => {
                if (item.kind === "wicket") {
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-rose-600 text-white p-3 border border-rose-400 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-wider text-rose-100">
                          FALL OF WICKET
                        </div>
                        <div className="text-sm font-black">
                          {item.strikerName}
                        </div>
                        <div className="text-[11px] text-rose-100">
                          {item.ovStr}: {item.desc}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-flex w-7 h-7 rounded-lg bg-white text-rose-600 font-black items-center justify-center">
                          W
                        </span>
                        <div className="text-xs font-black mt-1">
                          {item.scoreAfter}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (item.kind === "over_summary") {
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-slate-950 border border-amber-400/40 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-black text-amber-300">
                          Over {item.ovNum} Summary
                        </span>
                        <span className="font-black text-white">
                          Runs: {item.ovRuns} • Score: {item.scoreAtEnd}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>Batter: {item.strikerName}</span>
                        <span>Bowler: {item.bowlerName}</span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-slate-950/90 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-black shrink-0 ${
                          item.badgeText === "6"
                            ? "bg-emerald-600 text-white"
                            : item.badgeText === "4"
                            ? "bg-amber-400 text-slate-950"
                            : "bg-slate-800 text-slate-200 border border-slate-700"
                        }`}
                      >
                        {item.badgeText}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-200 truncate">
                          <span className="text-amber-300 font-mono mr-1">
                            {item.ovStr}:
                          </span>
                          {item.desc}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-black text-amber-300 shrink-0">
                      {item.scoreAfter}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
// === SECTION 02: MATCH DETAIL SCORECARD & BALL-BY-BALL PANEL END ===
// #endregion

// #region SECTION 03: REUSABLE MATCH CARD
// === SECTION 03: REUSABLE MATCH CARD (WITH LOGOS & RED LIVE BADGE) START ===
function PublicMatchCard({
  matchObj,
  teamMap,
  onSelectMatch,
  compactHorizontal = false
}) {
  const tA = teamMap[matchObj.teamAId] || matchObj._liveSummary?.battingTeam;
  const tB = teamMap[matchObj.teamBId] || matchObj._liveSummary?.bowlingTeam;
  const inn =
    matchObj.innings?.[matchObj.activeInningsIndex || 0] ||
    matchObj.innings?.[0];
  const isLive = matchObj.status === "live";
  const isCompleted = matchObj.status === "completed";

  const inn1Score = matchObj.innings?.[0]
    ? `${matchObj.innings[0].runs}/${matchObj.innings[0].wickets} (${formatOversFromBalls(
        matchObj.innings[0].legalBalls,
        matchObj.ballsPerOver
      )})`
    : matchObj._liveSummary?.score
    ? `${matchObj._liveSummary.score} (${matchObj._liveSummary.oversFormatted || "0.0"})`
    : "-";

  const inn2Score = matchObj.innings?.[1]
    ? `${matchObj.innings[1].runs}/${matchObj.innings[1].wickets} (${formatOversFromBalls(
        matchObj.innings[1].legalBalls,
        matchObj.ballsPerOver
      )})`
    : matchObj.status === "scheduled"
    ? "-"
    : "";

  return (
    <div
      onClick={() => onSelectMatch(matchObj.id)}
      className={`${
        compactHorizontal
          ? "w-72 sm:w-80 shrink-0 snap-start"
          : "w-full"
      } bg-slate-900 rounded-2xl p-3.5 border transition cursor-pointer space-y-2.5 ${
        isLive
          ? "border-rose-500/70 hover:border-rose-400 shadow-lg shadow-rose-950/20"
          : "border-slate-800 hover:border-amber-400/50"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300 truncate">
            {matchObj.tournamentName || matchObj.matchTitle}
          </span>
          {matchObj.groupName && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 shrink-0">
              {matchObj.groupName}
            </span>
          )}
        </div>

        {isLive ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-600 text-white shrink-0">
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
            <span>LIVE</span>
          </span>
        ) : isCompleted ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
            <CheckCircle2 className="w-2.5 h-2.5" />
            <span>FINISHED</span>
          </span>
        ) : (
          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300 shrink-0">
            UPCOMING
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PublicCircleMedia
            name={tA?.name || "Team A"}
            obj={tA}
            sizeClass="w-7 h-7"
            ringClass={isLive ? "border-rose-400/60" : "border-slate-700"}
          />
          <span className="text-xs sm:text-sm font-black text-white truncate">
            {tA?.name || "Team A"}
          </span>
        </div>
        <span className="text-xs font-black text-amber-300 shrink-0">
          {matchObj.status !== "scheduled" ? inn1Score : ""}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PublicCircleMedia
            name={tB?.name || "Team B"}
            obj={tB}
            sizeClass="w-7 h-7"
            ringClass={isLive ? "border-rose-400/60" : "border-slate-700"}
          />
          <span className="text-xs sm:text-sm font-black text-white truncate">
            {tB?.name || "Team B"}
          </span>
        </div>
        <span className="text-xs font-black text-slate-200 shrink-0">
          {inn2Score}
        </span>
      </div>

      {matchObj.resultText ? (
        <div className="text-[11px] font-black text-emerald-300 truncate pt-0.5">
          {matchObj.resultText}
        </div>
      ) : inn && isLive ? (
        <div className="text-[11px] font-bold text-rose-300 truncate pt-0.5">
          Batting: {teamMap[inn.battingTeamId]?.name || "Team"} •{" "}
          {inn.runs}/{inn.wickets} (
          {formatOversFromBalls(inn.legalBalls, matchObj.ballsPerOver)})
        </div>
      ) : matchObj._liveSummary && isLive ? (
        <div className="text-[11px] font-bold text-rose-300 truncate pt-0.5">
          Live: {matchObj._liveSummary.score} (
          {matchObj._liveSummary.oversFormatted || "0.0"})
        </div>
      ) : (
        <div className="text-[10px] text-slate-400 flex items-center gap-2 truncate pt-0.5">
          {matchObj.venue && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              {matchObj.venue}
            </span>
          )}
          {(matchObj.date || matchObj.time) && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {matchObj.date} {matchObj.time}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
// === SECTION 03: REUSABLE MATCH CARD (WITH LOGOS & RED LIVE BADGE) END ===
// #endregion

export default function LiveScoreboard({
  initialTournamentId = "",
  onBackHome
}) {
  // #region SECTION 04: COMPONENT STATE
  // === SECTION 04: COMPONENT STATE START ===
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [wsLiveOverride, setWsLiveOverride] = useState(null);

  const [selectedTournamentId, setSelectedTournamentId] = useState(
    initialTournamentId || ""
  );
  const [tournamentTab, setTournamentTab] = useState("home");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [detailSubTab, setDetailSubTab] = useState("scorecard");
  const [statsCategory, setStatsCategory] = useState("runs");
  // === SECTION 04: COMPONENT STATE END ===
  // #endregion

 // #region SECTION 05: DATA LOAD & LIVE SOCKET / STORAGE SUBSCRIPTION
  // === SECTION 05: DATA LOAD & LIVE SOCKET / STORAGE SUBSCRIPTION START ===
  const hydrateTournamentsFromFirebaseIfEmpty = async (currentTrns = []) => {
    if (!db) return;
    if (Array.isArray(currentTrns) && currentTrns.length > 0) return;

    try {
      const { collection, getDocs } = await import("firebase/firestore");
      const snap = await getDocs(collection(db, "tournaments"));
      const cloudTrns = [];

      snap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const tid = String(data.id || docSnap.id || "").trim();
        if (tid) {
          cloudTrns.push({
            ...data,
            id: tid,
            name: data.name || data.tournamentName || tid,
            season: data.season || "2026"
          });
        }
      });

      console.log("%c[SCOREBOARD][FB_TRN_HYDRATE]%c", SB_BADGE.OK, "", {
        fetchedTournaments: cloudTrns.length
      });

      if (cloudTrns.length > 0) {
        try {
          localStorage.setItem(
            "jbsc_score_tournaments_v1",
            JSON.stringify(cloudTrns)
          );
        } catch {
          // ignore storage quota
        }
        setTournaments(cloudTrns);
      }
    } catch (err) {
      console.error("%c[SCOREBOARD][FB_TRN_ERR]%c", SB_BADGE.ERR, "", err);
    }
  };

  const loadBoardData = (extraPayloads = []) => {
    const baseTrns = getTournaments();
    const tmList = getTeams();
    const plList = getPlayers();
    const baseMatches = getMatches();

    const mergedMap = new Map();
    baseMatches.forEach((m) => {
      if (m?.id) mergedMap.set(m.id, m);
    });

    const storageLiveList = readLivePayloadsFromStorage();
    const allPayloads = [
      ...storageLiveList,
      ...(Array.isArray(extraPayloads) ? extraPayloads : [])
    ];

    allPayloads.forEach((pld) => {
      if (!pld?.matchId) return;
      const prev = mergedMap.get(pld.matchId) || null;
      mergedMap.set(pld.matchId, livePayloadToMatchRecord(pld, prev));
    });

    const mtList = Array.from(mergedMap.values());

    // लोकल/WS मॅचेसमधून जर एखादी स्पर्धा ID/नावासह आली तर तीही स्पर्धांमध्ये जोडा
    const trnMap = new Map();
    baseTrns.forEach((t) => {
      if (t?.id) trnMap.set(t.id, t);
    });
    [...mtList, ...allPayloads].forEach((item) => {
      const tid = String(item?.tournamentId || "").trim();
      const tName = String(item?.tournamentName || "").trim();
      if (tid && !trnMap.has(tid)) {
        trnMap.set(tid, {
          id: tid,
          name: tName || tid,
          season: item?.season || "2026",
          club: item?.club || "JBSC",
          format: item?.format || MATCH_FORMATS.ONE_DAY,
          groups: item?.groupName ? [item.groupName] : []
        });
      }
    });

    const finalTrns = Array.from(trnMap.values());

    setTournaments(finalTrns);
    setTeams(tmList);
    setPlayers(plList);
    setMatches(mtList);

    console.log("%c[SCOREBOARD][LOADED]%c", SB_BADGE.INFO, "", {
      tournaments: finalTrns.length,
      matches: mtList.length,
      liveCacheKeys: storageLiveList.length
    });

    if (finalTrns.length === 0) {
      hydrateTournamentsFromFirebaseIfEmpty(finalTrns);
    }

    if (initialTournamentId) {
      setSelectedTournamentId(initialTournamentId);
    }
  };

  useEffect(() => {
    loadBoardData();
    liveSocket.connect();
    const timer = setInterval(() => loadBoardData(), 2500);

    const unsubSocket = liveSocket.subscribe((msg) => {
      const batch = Array.isArray(msg?.matches)
        ? msg.matches.map((x) => x?.payload || x).filter((x) => x?.matchId)
        : [];
      const payload = msg?.payload || (msg?.matchId ? msg : null);

      console.log("%c[SCOREBOARD][WS_EVENT]%c", SB_BADGE.OK, "", {
        type: msg?.type || "PAYLOAD",
        matchId: payload?.matchId || null,
        batchCount: batch.length
      });

      if (payload?.matchId) {
        setWsLiveOverride(payload);
        loadBoardData([...batch, payload]);
      } else if (batch.length > 0) {
        loadBoardData(batch);
      }
    });

    const onStorage = (e) => {
      if (
        e.key &&
        (e.key.startsWith("jbsc_live_latest_") ||
          e.key.startsWith("jbsc_score_"))
      ) {
        console.log("%c[SCOREBOARD][STORAGE_SYNC]%c", SB_BADGE.INFO, "", {
          key: e.key
        });
        loadBoardData();
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }

    return () => {
      clearInterval(timer);
      unsubSocket();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }, [initialTournamentId]);

  useEffect(() => {
    if (selectedMatchId) {
      console.log("%c[SCOREBOARD][JOIN_MATCH]%c", SB_BADGE.INFO, "", {
        matchId: selectedMatchId
      });
      liveSocket.joinLiveRoom(selectedMatchId);
    }
  }, [selectedMatchId]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedTournamentId) || null,
    [tournaments, selectedTournamentId]
  );

  useEffect(() => {
    if (activeTournament?.groups?.length > 0) {
      setSelectedGroup((prev) =>
        activeTournament.groups.includes(prev)
          ? prev
          : activeTournament.groups[0]
      );
    } else {
      setSelectedGroup("");
    }
  }, [activeTournament]);

  const teamMap = useMemo(() => {
    const base = Object.fromEntries(teams.map((t) => [t.id, t]));
    if (wsLiveOverride?.teamMap) {
      return { ...base, ...wsLiveOverride.teamMap };
    }
    return base;
  }, [teams, wsLiveOverride]);

  const playerMap = useMemo(() => {
    const base = Object.fromEntries(players.map((p) => [p.id, p]));
    if (wsLiveOverride?.playerMap) {
      return { ...base, ...wsLiveOverride.playerMap };
    }
    return base;
  }, [players, wsLiveOverride]);

  const horizontalFeaturedMatches = useMemo(() => {
    const liveList = matches.filter((m) => m.status === "live");
    const nonLiveList = matches.filter((m) => m.status !== "live");
    return [...liveList, ...nonLiveList].slice(0, 10);
  }, [matches]);

  const activeTournamentMatches = useMemo(() => {
    if (!activeTournament) return [];
    return matches.filter((m) => m.tournamentId === activeTournament.id);
  }, [matches, activeTournament]);

  const pointsByGroup = useMemo(() => {
    if (!activeTournament) return {};
    return computeGroupPointsTable(activeTournament, matches, teams);
  }, [activeTournament, matches, teams]);

  const tournamentStatsBundle = useMemo(() => {
    return buildTournamentStatsAndAwardLists(activeTournamentMatches, playerMap);
  }, [activeTournamentMatches, playerMap]);

  const activeDetailMatch = useMemo(() => {
    const found = matches.find((m) => m.id === selectedMatchId) || null;
    if (
      wsLiveOverride?.fullMatch &&
      wsLiveOverride.fullMatch.id === selectedMatchId
    ) {
      return wsLiveOverride.fullMatch;
    }
    return found;
  }, [matches, selectedMatchId, wsLiveOverride]);
  // === SECTION 05: DATA LOAD & LIVE SOCKET / STORAGE SUBSCRIPTION END ===
  // #endregion
  
  // #region SECTION 06: SUB-VIEW 1 — MATCH SCORECARD & BALLS
  // === SECTION 06: SUB-VIEW 1 — MATCH SCORECARD & BALLS START ===
  if (activeDetailMatch) {
    const tA = teamMap[activeDetailMatch.teamAId];
    const tB = teamMap[activeDetailMatch.teamBId];
    const currentInn =
      activeDetailMatch.innings?.[activeDetailMatch.activeInningsIndex || 0] ||
      activeDetailMatch.innings?.[0];
    const batTeamObj = currentInn ? teamMap[currentInn.battingTeamId] : null;
    const strikerObj = currentInn?.strikerId
      ? playerMap[currentInn.strikerId]
      : null;
    const nonStrikerObj = currentInn?.nonStrikerId
      ? playerMap[currentInn.nonStrikerId]
      : null;
    const bowlerObj = currentInn?.bowlerId
      ? playerMap[currentInn.bowlerId]
      : null;

    const sStat = currentInn?.playerStats?.[currentInn?.strikerId] || {
      runs: 0,
      balls: 0
    };
    const nsStat = currentInn?.playerStats?.[currentInn?.nonStrikerId] || {
      runs: 0,
      balls: 0
    };
    const bwStat = currentInn?.playerStats?.[currentInn?.bowlerId] || {
      ballsBowled: 0,
      runsConceded: 0,
      wickets: 0
    };

    return (
      <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="flex items-center justify-between bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setSelectedMatchId("")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>मागे</span>
            </button>

            {activeDetailMatch.status === "live" ? (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-600 text-white">
                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                <span>LIVE</span>
              </span>
            ) : (
              <span className="text-[11px] font-black text-amber-300 uppercase">
                {activeDetailMatch.matchTitle} • {activeDetailMatch.status}
              </span>
            )}
          </div>

          <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
            <div className="text-xs text-slate-400 font-bold">
              {activeDetailMatch.tournamentName} • Season{" "}
              {activeDetailMatch.season}
              {activeDetailMatch.groupName
                ? ` • ${activeDetailMatch.groupName}`
                : ""}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PublicCircleMedia
                  name={tA?.name || "Team A"}
                  obj={tA}
                  sizeClass="w-8 h-8"
                />
                <span className="text-base sm:text-xl font-black text-white truncate">
                  {tA?.name || "Team A"}
                </span>
              </div>

              <span className="text-xs font-black text-amber-400 shrink-0">
                VS
              </span>

              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base sm:text-xl font-black text-white truncate">
                  {tB?.name || "Team B"}
                </span>
                <PublicCircleMedia
                  name={tB?.name || "Team B"}
                  obj={tB}
                  sizeClass="w-8 h-8"
                />
              </div>
            </div>

            {currentInn && (
              <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 text-center space-y-1">
                <div className="text-xs font-bold text-slate-300">
                  {batTeamObj?.name || "Batting Team"}
                </div>
                <div className="text-2xl sm:text-3xl font-black text-amber-400 leading-none">
                  {currentInn.runs}/{currentInn.wickets}
                </div>
                <div className="text-xs text-slate-300">
                  Overs:{" "}
                  <strong className="text-white">
                    {formatOversFromBalls(
                      currentInn.legalBalls,
                      activeDetailMatch.ballsPerOver
                    )}
                  </strong>{" "}
                  / {activeDetailMatch.overs}
                  {currentInn.declared ? " • DECLARED" : ""}
                </div>
              </div>
            )}

            {activeDetailMatch.status !== "completed" && currentInn && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-amber-400/30 flex items-center justify-between">
                  <span className="font-black text-amber-300 truncate">
                    {strikerObj ? `${strikerObj.name} *` : "Striker —"}
                  </span>
                  <span className="font-mono font-bold text-white shrink-0">
                    {Number(sStat.runs || 0)}({Number(sStat.balls || 0)})
                  </span>
                </div>

                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-slate-200 truncate">
                    {nonStrikerObj ? nonStrikerObj.name : "Non-Striker —"}
                  </span>
                  <span className="font-mono text-slate-300 shrink-0">
                    {Number(nsStat.runs || 0)}({Number(nsStat.balls || 0)})
                  </span>
                </div>

                <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-slate-300 truncate">
                    {bowlerObj ? bowlerObj.name : "Bowler —"}
                  </span>
                  <span className="font-mono font-bold text-amber-300 shrink-0">
                    {Number(bwStat.wickets || 0)}/
                    {Number(bwStat.runsConceded || 0)} (
                    {formatOversFromBalls(
                      bwStat.ballsBowled || 0,
                      activeDetailMatch.ballsPerOver
                    )}
                    )
                  </span>
                </div>
              </div>
            )}

            {activeDetailMatch.resultText && (
              <div className="bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-center text-xs font-black text-emerald-300">
                {activeDetailMatch.resultText}
              </div>
            )}
          </div>

          <PublicMatchDetailPanel
            matchObj={activeDetailMatch}
            teamMap={teamMap}
            playerMap={playerMap}
            detailSubTab={detailSubTab}
            setDetailSubTab={setDetailSubTab}
          />
        </div>
      </div>
    );
  }
  // === SECTION 06: SUB-VIEW 1 — MATCH SCORECARD & BALLS END ===
  // #endregion

  // #region SECTION 07: SUB-VIEW 2 — SELECTED TOURNAMENT
  // === SECTION 07: SUB-VIEW 2 — SELECTED TOURNAMENT (HOME | MATCHES | POINTS | STATS) START ===
  if (activeTournament) {
    const groupNames = activeTournament.groups || [];
    const currentGroupRows = pointsByGroup[selectedGroup] || [];
    const winnerTeam = activeTournament.winnerTeamId
      ? teamMap[activeTournament.winnerTeamId]
      : null;
    const runnerTeam = activeTournament.runnerTeamId
      ? teamMap[activeTournament.runnerTeamId]
      : null;
    const potData = activeTournament.playerOfTournament || null;
    const potPlayer = potData?.playerId ? playerMap[potData.playerId] : null;

    const topBatter = tournamentStatsBundle.batsmanCandidates?.[0] || null;
    const topBowler = tournamentStatsBundle.bowlerCandidates?.[0] || null;

    const rankedStatsRows = (() => {
      const rows = tournamentStatsBundle.fullStats || [];
      if (statsCategory === "wickets") {
        return [...rows]
          .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
          .map((r) => ({
            id: r.playerId,
            playerId: r.playerId,
            name: r.name,
            sub: `${r.dotBallsBowled} Dots • Eco ${r.economy}`,
            val: `${r.wickets}`
          }));
      }
      if (statsCategory === "sixes") {
        return [...rows]
          .sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)
          .map((r) => ({
            id: r.playerId,
            playerId: r.playerId,
            name: r.name,
            sub: `${r.runs} Runs • ${r.fours} 4s`,
            val: `${r.sixes}`
          }));
      }
      if (statsCategory === "fours") {
        return [...rows]
          .sort((a, b) => b.fours - a.fours || b.runs - a.runs)
          .map((r) => ({
            id: r.playerId,
            playerId: r.playerId,
            name: r.name,
            sub: `${r.runs} Runs • ${r.sixes} 6s`,
            val: `${r.fours}`
          }));
      }
      if (statsCategory === "mvp") {
        return [...rows]
          .sort((a, b) => b.totalMvpPoints - a.totalMvpPoints)
          .map((r) => ({
            id: r.playerId,
            playerId: r.playerId,
            name: r.name,
            sub: `${r.runs}R • ${r.wickets}W • ${r.dotBallsBowled} Dots`,
            val: `${r.totalMvpPoints}`
          }));
      }
      return [...rows]
        .sort((a, b) => b.runs - a.runs || b.sixes - a.sixes)
        .map((r) => ({
          id: r.playerId,
          playerId: r.playerId,
          name: r.name,
          sub: `${r.fours} 4s • ${r.sixes} 6s`,
          val: `${r.runs}`
        }));
    })();

    return (
      <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-3.5">
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-3 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setSelectedTournamentId("");
                setTournamentTab("home");
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>सर्व स्पर्धा</span>
            </button>

            <span className="text-xs font-black text-amber-300 truncate">
              {activeTournament.name}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
            {[
              { id: "home", label: "Home" },
              {
                id: "matches",
                label: `Matches (${activeTournamentMatches.length})`
              },
              { id: "points", label: "Points Table" },
              { id: "stats", label: "Statistics" }
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setTournamentTab(tb.id)}
                className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
                  tournamentTab === tb.id
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800/80 text-slate-300 hover:text-white"
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>

          {tournamentTab === "home" && (
            <div className="space-y-3.5">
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
                      {activeTournament.club || "JBSC"} • Season{" "}
                      {activeTournament.season || "2026"}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                      {activeTournament.format === MATCH_FORMATS.TEST
                        ? "Test"
                        : "One Day"}
                    </span>
                  </div>

                  <h1 className="text-lg sm:text-xl font-black text-white">
                    {activeTournament.name}
                  </h1>

                  <div className="grid grid-cols-3 items-end gap-2 bg-slate-950 p-3 rounded-2xl border border-slate-800 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/40 text-[9px] font-black uppercase">
                        POT
                      </span>
                      <PublicCircleMedia
                        name={potData?.name || potPlayer?.name || "POT"}
                        obj={potPlayer || { name: potData?.name }}
                        sizeClass="w-12 h-12"
                        ringClass="border-purple-400/60"
                      />
                      <span className="text-[11px] font-black text-white truncate max-w-full">
                        {potData?.name || potPlayer?.name || "-"}
                      </span>
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                        WINNER
                      </span>
                      <PublicCircleMedia
                        name={winnerTeam?.name || "Winner"}
                        obj={winnerTeam}
                        sizeClass="w-15 h-15"
                        ringClass="border-amber-400"
                      />
                      <span className="text-xs font-black text-amber-300 truncate max-w-full">
                        {winnerTeam?.name || "TBD"}
                      </span>
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 text-[9px] font-black uppercase">
                        RUNNER
                      </span>
                      <PublicCircleMedia
                        name={runnerTeam?.name || "Runner"}
                        obj={runnerTeam}
                        sizeClass="w-12 h-12"
                        ringClass="border-slate-600"
                      />
                      <span className="text-[11px] font-black text-slate-200 truncate max-w-full">
                        {runnerTeam?.name || "TBD"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 flex flex-col items-center text-center gap-1.5">
                  <span className="text-[10px] font-black uppercase text-amber-300">
                    Most Runs
                  </span>
                  <span className="text-xl font-black text-white">
                    {topBatter?.runs ?? 0}
                  </span>
                  <PublicCircleMedia
                    name={topBatter?.name || "Batter"}
                    obj={topBatter ? playerMap[topBatter.playerId] : null}
                    sizeClass="w-11 h-11"
                    ringClass="border-amber-400/50"
                  />
                  <span className="text-xs font-black text-white truncate max-w-full">
                    {topBatter?.name || "-"}
                  </span>
                </div>

                <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 flex flex-col items-center text-center gap-1.5">
                  <span className="text-[10px] font-black uppercase text-emerald-300">
                    Most Wickets
                  </span>
                  <span className="text-xl font-black text-white">
                    {topBowler?.wickets ?? 0}
                  </span>
                  <PublicCircleMedia
                    name={topBowler?.name || "Bowler"}
                    obj={topBowler ? playerMap[topBowler.playerId] : null}
                    sizeClass="w-11 h-11"
                    ringClass="border-emerald-400/50"
                  />
                  <span className="text-xs font-black text-white truncate max-w-full">
                    {topBowler?.name || "-"}
                  </span>
                </div>
              </div>

              <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-amber-300">
                    Matches ({activeTournamentMatches.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setTournamentTab("matches")}
                    className="text-[11px] font-black text-amber-300 hover:underline cursor-pointer"
                  >
                    सर्व सामने →
                  </button>
                </div>

                <div className="space-y-2.5">
                  {activeTournamentMatches.slice(0, 4).map((m) => (
                    <PublicMatchCard
                      key={m.id}
                      matchObj={m}
                      teamMap={teamMap}
                      onSelectMatch={(mid) => {
                        setSelectedMatchId(mid);
                        setDetailSubTab("scorecard");
                      }}
                    />
                  ))}
                  {activeTournamentMatches.length === 0 && (
                    <div className="text-xs text-slate-400 py-3 text-center">
                      या स्पर्धेत अद्याप सामने नाहीत.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tournamentTab === "matches" && (
            <div className="space-y-2.5">
              {activeTournamentMatches.length > 0 ? (
                activeTournamentMatches.map((m) => (
                  <PublicMatchCard
                    key={m.id}
                    matchObj={m}
                    teamMap={teamMap}
                    onSelectMatch={(mid) => {
                      setSelectedMatchId(mid);
                      setDetailSubTab("scorecard");
                    }}
                  />
                ))
              ) : (
                <div className="bg-slate-900 rounded-2xl p-8 border border-slate-800 text-center text-xs text-slate-400">
                  या स्पर्धेसाठी अद्याप कोणतेही सामने नाहीत.
                </div>
              )}
            </div>
          )}

          {tournamentTab === "points" && (
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-4">
              {groupNames.length > 0 ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {groupNames.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setSelectedGroup(g)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                          selectedGroup === g
                            ? "bg-amber-400 text-slate-950"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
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
                        {currentGroupRows.map((row, index) => {
                          const tmObj = teamMap[row.teamId] || {
                            name: row.teamName
                          };
                          return (
                            <tr key={row.teamId}>
                              <td className="py-2.5 pr-2 font-bold text-slate-400">
                                {index + 1}
                              </td>
                              <td className="py-2.5 px-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <PublicCircleMedia
                                    name={row.teamName}
                                    obj={tmObj}
                                    sizeClass="w-7 h-7"
                                  />
                                  <span className="font-black text-white truncate">
                                    {row.teamName}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                {row.played}
                              </td>
                              <td className="py-2.5 px-2 text-center text-emerald-400 font-bold">
                                {row.won}
                              </td>
                              <td className="py-2.5 px-2 text-center text-rose-400">
                                {row.lost}
                              </td>
                              <td className="py-2.5 px-2 text-center font-black text-amber-400">
                                {row.points}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono font-bold text-sky-300">
                                {row.nrr > 0 ? `+${row.nrr}` : row.nrr}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="text-center py-6 text-xs text-slate-400">
                  <Layers className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                  या स्पर्धेसाठी Points Table Groups उपलब्ध नाहीत.
                </div>
              )}
            </div>
          )}

          {tournamentTab === "stats" && (
            <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {[
                  { id: "runs", label: "Most Runs" },
                  { id: "wickets", label: "Most Wickets" },
                  { id: "sixes", label: "Most Sixes" },
                  { id: "fours", label: "Most Fours" },
                  { id: "mvp", label: "MVP" }
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setStatsCategory(cat.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                      statsCategory === cat.id
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {rankedStatsRows.length > 0 ? (
                  rankedStatsRows.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2.5 bg-slate-950/90 px-3 py-2.5 rounded-xl border border-slate-800"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 text-[11px] font-black text-slate-400 shrink-0">
                          {idx + 1}.
                        </span>
                        <PublicCircleMedia
                          name={item.name}
                          obj={playerMap[item.playerId] || { name: item.name }}
                          sizeClass="w-8 h-8"
                        />
                        <div className="min-w-0">
                          <div className="font-black text-white truncate">
                            {item.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {item.sub}
                          </div>
                        </div>
                      </div>

                      <span className="text-sm font-black text-amber-400 shrink-0">
                        {item.val}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-6 text-slate-400">
                    <BarChart3 className="w-7 h-7 text-slate-600 mx-auto mb-1.5" />
                    आकडेवारी उपलब्ध नाही.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
  // === SECTION 07: SUB-VIEW 2 — SELECTED TOURNAMENT (HOME | MATCHES | POINTS | STATS) END ===
  // #endregion

  // #region SECTION 08: MAIN PUBLIC HOME
  // === SECTION 08: MAIN PUBLIC HOME (HORIZONTAL LIVE/RECENT CARDS + TOURNAMENT CARDS) START ===
  return (
    <div className="min-h-screen bg-slate-950 text-white p-3 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {onBackHome && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>मुख्य पान</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                <Radio className="w-3 h-3" />
                <span>Live Scoreboard</span>
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-white mt-1">
              लाईव्ह क्रिकेट स्कोअर व स्पर्धा
            </h1>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase text-rose-400 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5" />
              <span>Live & Matches</span>
            </span>
            <span className="text-[11px] text-slate-400">Swipe →</span>
          </div>

          {horizontalFeaturedMatches.length > 0 ? (
            <div className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pb-2 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
              {horizontalFeaturedMatches.map((m) => (
                <PublicMatchCard
                  key={m.id}
                  matchObj={m}
                  teamMap={teamMap}
                  compactHorizontal
                  onSelectMatch={(mid) => {
                    setSelectedMatchId(mid);
                    setDetailSubTab("scorecard");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-xs text-slate-400">
              सध्या कोणतेही सामने उपलब्ध नाहीत.
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" />
              <span>Tournaments ({tournaments.length})</span>
            </span>
            <span className="text-[11px] text-slate-400">
              स्पर्धेवर क्लिक करा
            </span>
          </div>

          {tournaments.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {tournaments.map((trn) => {
                const trnMatchCount = matches.filter(
                  (m) => m.tournamentId === trn.id
                ).length;
                const trnLiveCount = matches.filter(
                  (m) => m.tournamentId === trn.id && m.status === "live"
                ).length;

                return (
                  <div
                    key={trn.id}
                    onClick={() => {
                      setSelectedTournamentId(trn.id);
                      setTournamentTab("home");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="bg-slate-900 hover:border-amber-400/60 rounded-2xl border border-slate-800 overflow-hidden cursor-pointer transition"
                  >
                    {trn.bannerUrl && (
                      <div className="w-full h-24 bg-black overflow-hidden">
                        <img
                          src={trn.bannerUrl}
                          alt={trn.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                          {trn.club || "JBSC"} • {trn.season || "2026"}
                        </span>

                        {trnLiveCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                            <span>{trnLiveCount} LIVE</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {trnMatchCount} Matches
                          </span>
                        )}
                      </div>

                      <div className="text-base font-black text-white truncate">
                        {trn.name}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>
                          {trn.format === MATCH_FORMATS.TEST
                            ? "Test Format"
                            : "One Day"}
                        </span>
                        <span className="font-black text-amber-300">
                          Home / Matches / Points →
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-slate-900 rounded-2xl p-8 border border-slate-800 text-center text-xs text-slate-400">
              <Trophy className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              अद्याप कोणत्याही स्पर्धा उपलब्ध नाहीत.
            </div>
          )}
        </div>
      </div>
    </div>
  );
  // === SECTION 08: MAIN PUBLIC HOME (HORIZONTAL LIVE/RECENT CARDS + TOURNAMENT CARDS) END ===
  // #endregion
}
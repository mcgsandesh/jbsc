// src/modules/public/components/PublicMatchDetailPanel.jsx
import React, { useState, useEffect } from "react";
import { formatOversFromBalls } from "../../../services/scoringLocalEngine";
import PublicCircleMedia from "./PublicCircleMedia";

export default function PublicMatchDetailPanel({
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
// src/components/scoring/PublicAndYoutubeLiveView.jsx
import React, { useState, useEffect } from "react";
import { Tv, Radio, Sparkles } from "lucide-react";
import { liveSocket } from "../../services/liveBroadcastAndBackup";
import { formatOversFromBalls } from "../../services/matchRulesHelper";

const PUB_BADGE = {
  OK: "background:#064e3b;color:#34d399;font-weight:bold;padding:2px 6px;border-radius:4px;",
  INFO: "background:#1e3a8a;color:#93c5fd;font-weight:bold;padding:2px 6px;border-radius:4px;",
  WARN: "background:#78350f;color:#fbbf24;font-weight:bold;padding:2px 6px;border-radius:4px;",
  ERR: "background:#7f1d1d;color:#f87171;font-weight:bold;padding:2px 6px;border-radius:4px;"
};

// localStorage मधून सर्व सेव्ह झालेले live payloads वाचतो (१वी इनिंग संपण्याआधीही काम करतो)
function readAllLocalLivePayloads() {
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
    console.error("%c[PUBLIC_LIVE][LOCAL_SCAN_ERR]%c", PUB_BADGE.ERR, "", err);
  }
  return list.sort((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
  );
}

// #region SECTION 01: BALL BADGE FORMATTER FOR PUBLIC & YOUTUBE BAR
// === SECTION 01: BALL BADGE FORMATTER FOR PUBLIC & YOUTUBE BAR START ===
function formatCompactBallTag(bl) {
  if (!bl) return "0";
  if (bl.isWicket) return bl.isMagicBall ? "2W" : "W";
  if (bl.extrasType === "wd") {
    const ext = Number(bl.extrasRuns || 1);
    return ext > 1 ? `${ext}Wd` : "Wd";
  }
  if (bl.extrasType === "nb") {
    const bat = Number(bl.runs || 0);
    return bat > 0 ? `NB+${bat}` : "NB";
  }
  if (bl.extrasType === "bye") return `${Number(bl.extrasRuns || 1)}B`;
  if (bl.extrasType === "lb") return `${Number(bl.extrasRuns || 1)}LB`;
  const r = Number(bl.runs || 0);
  return `${r}${bl.isDeclare ? "D" : ""}`;
}
// === SECTION 01: BALL BADGE FORMATTER FOR PUBLIC & YOUTUBE BAR END ===
// #endregion

// #region SECTION 02: TEAM / PLAYER LOGO RENDERER
// === SECTION 02: TEAM / PLAYER LOGO RENDERER START ===
function LiveTeamLogo({ team, sizeClass = "w-8 h-8" }) {
  if (team?.logoUrl) {
    return (
      <img
        src={team.logoUrl}
        alt={team.name || "Team"}
        className={`${sizeClass} rounded-full object-contain bg-black border border-slate-700 p-0.5 shrink-0`}
      />
    );
  }
  const code = (team?.shortName || team?.name || "TM").slice(0, 2).toUpperCase();
  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border border-slate-700 text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {code}
    </span>
  );
}
// === SECTION 02: TEAM / PLAYER LOGO RENDERER END ===
// #endregion

// #region SECTION 06A: ADMIN-STYLE SCORECARD & BALL-BY-BALL RENDERER FOR PUBLIC LIVE
// === SECTION 06A: ADMIN-STYLE SCORECARD & BALL-BY-BALL RENDERER FOR PUBLIC LIVE START ===
function AdminStylePublicTabs({ liveData }) {
  const [subTab, setSubTab] = useState("scorecard"); // "scorecard" | "balls"
  const fullMatch = liveData?.fullMatch || null;
  const inningsList = Array.isArray(fullMatch?.innings)
    ? fullMatch.innings
    : [];
  const defaultInnIdx =
    typeof fullMatch?.activeInningsIndex === "number"
      ? fullMatch.activeInningsIndex
      : Math.max(0, inningsList.length - 1);
  const [selectedInnIdx, setSelectedInnIdx] = useState(defaultInnIdx);

  useEffect(() => {
    setSelectedInnIdx(defaultInnIdx);
  }, [defaultInnIdx, liveData?.matchId]);

  if (!fullMatch || inningsList.length === 0) {
    return (
      <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 text-xs text-slate-400 text-center">
        सविस्तर Scorecard / Ball-by-Ball साठी स्कोअररकडून नवीन बॉल अपडेट येण्याची वाट पहा.
      </div>
    );
  }

  const inn = inningsList[selectedInnIdx] || inningsList[0];
  const teamMap = liveData?.teamMap || {};
  const playerMap = liveData?.playerMap || {};
  const batTeam = teamMap[inn.battingTeamId] || { name: "Batting Team" };
  const bowlTeam = teamMap[inn.bowlingTeamId] || { name: "Bowling Team" };
  const bpo = Math.max(1, Number(fullMatch.ballsPerOver || 6));

  const pStats = inn.playerStats || {};
  const outSet = new Set(Array.isArray(inn.outPlayerIds) ? inn.outPlayerIds : []);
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

  const dismissalByPlayer = {};
  (inn.balls || []).forEach((bl) => {
    if (bl.isWicket) {
      const victimId = bl.runOutPlayerId || bl.strikerId;
      const bowlerName = playerMap[bl.bowlerId]?.name || "Bowler";
      const fielderName = playerMap[bl.fielderId]?.name || "";
      let reasonText = bl.wicketType || "Out";
      if (bl.wicketType === "Caught") {
        reasonText = fielderName
          ? `c ${fielderName} b ${bowlerName}`
          : `Caught b ${bowlerName}`;
      } else if (bl.wicketType === "Stumped") {
        reasonText = fielderName
          ? `st ${fielderName} b ${bowlerName}`
          : `Stumped b ${bowlerName}`;
      } else if (bl.wicketType === "Run Out") {
        reasonText = fielderName ? `Run Out (${fielderName})` : "Run Out";
      } else if (bl.wicketType === "Bowled" || bl.wicketType === "LBW") {
        reasonText = `${bl.wicketType} b ${bowlerName}`;
      }
      if (victimId) dismissalByPlayer[victimId] = reasonText;

      if (bl.isMagicBall && bl.magicTargetPlayerId) {
        dismissalByPlayer[bl.magicTargetPlayerId] = `Magic Ball b ${bowlerName}`;
      }
    }
  });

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

  const yetToBatPlayers = allBatIds
    .filter((pid) => !battedPlayers.includes(pid))
    .map((pid) => playerMap[pid]?.name)
    .filter(Boolean);

  let wdCount = 0,
    nbCount = 0,
    bCount = 0,
    lbCount = 0,
    totalExtras = 0;
  (inn.balls || []).forEach((bl) => {
    const ext = Number(bl.extrasRuns || 0);
    if (bl.extrasType === "wd") {
      wdCount += ext || 1;
      totalExtras += ext || 1;
    } else if (bl.extrasType === "nb") {
      nbCount += ext || 1;
      totalExtras += ext || 1;
    } else if (bl.extrasType === "bye") {
      bCount += ext || 1;
      totalExtras += ext || 1;
    } else if (bl.extrasType === "lb") {
      lbCount += ext || 1;
      totalExtras += ext || 1;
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
  const ballEntries = [];

  (inn.balls || []).forEach((bl, idx) => {
    const batRuns = Number(bl.runs || 0);
    const extRuns = Number(bl.extrasRuns || 0);
    const addRuns =
      bl.extrasType === "nb" || bl.extrasType === "wd"
        ? (extRuns || 1) + batRuns
        : batRuns + extRuns;
    const isLegal = bl.extrasType !== "wd" && bl.extrasType !== "nb";
    const addWkt = bl.isWicket
      ? bl.isMagicBall && bl.magicTargetPlayerId
        ? 2
        : 1
      : 0;

    runAcc += addRuns;
    wktAcc += addWkt;
    if (isLegal) legalAcc += 1;

    const strikerName = playerMap[bl.strikerId]?.name || "Batter";
    const bowlerName = playerMap[bl.bowlerId]?.name || "Bowler";
    const ovStr = formatOversFromBalls(legalAcc, bpo);

    let commentary = `${bowlerName} to ${strikerName}, `;
    if (bl.isWicket) {
      commentary += `OUT! (${bl.wicketType || "Wicket"})`;
    } else if (bl.extrasType === "wd") {
      commentary += `Wide${extRuns > 1 ? ` +${extRuns - 1}` : ""}`;
    } else if (bl.extrasType === "nb") {
      commentary += `No Ball${batRuns > 0 ? ` + ${batRuns} runs` : ""}`;
    } else if (addRuns === 6) {
      commentary += `SIX! 6 runs`;
    } else if (addRuns === 4) {
      commentary += `FOUR! 4 runs`;
    } else if (addRuns === 0) {
      commentary += `no run (dot ball)`;
    } else {
      commentary += `${addRuns} run${addRuns > 1 ? "s" : ""}`;
    }

    ballEntries.push({
      kind: bl.isWicket ? "wicket" : "ball",
      id: bl.id || `ball_${idx}`,
      ovStr,
      scoreAfter: `${runAcc}-${wktAcc}`,
      commentary,
      strikerName,
      bowlerName,
      badgeText: bl.isWicket
        ? "W"
        : bl.extrasType === "wd"
        ? "Wd"
        : bl.extrasType === "nb"
        ? "NB"
        : `${addRuns}`
    });

    if (isLegal && legalAcc > 0 && legalAcc % bpo === 0) {
      const ovNum = legalAcc / bpo;
      const slice = (inn.balls || []).slice(overStartIdx, idx + 1);
      const ovRuns = slice.reduce((sum, item) => {
        const er = Number(item.extrasRuns || 0);
        const br = Number(item.runs || 0);
        if (item.extrasType === "nb" || item.extrasType === "wd") {
          return sum + (er || 1) + br;
        }
        return sum + br + er;
      }, 0);

      ballEntries.push({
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
      <div className="flex items-center gap-2 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab("scorecard")}
          className={`flex-1 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
            subTab === "scorecard"
              ? "bg-amber-400 text-slate-950"
              : "bg-slate-800 text-slate-300"
          }`}
        >
          Scorecard
        </button>
        <button
          type="button"
          onClick={() => setSubTab("balls")}
          className={`flex-1 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
            subTab === "balls"
              ? "bg-amber-400 text-slate-950"
              : "bg-slate-800 text-slate-300"
          }`}
        >
          Balls ({(inn.balls || []).length})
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

      {subTab === "scorecard" ? (
        <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-black text-amber-300">
              Batting: {batTeam.name}
            </span>
            <span className="text-slate-300 font-bold">
              Bowling: {bowlTeam.name}
            </span>
          </div>

          <div className="grid grid-cols-7 text-[10px] text-slate-400 font-bold px-1">
            <span className="col-span-2">Batsman</span>
            <span className="text-right">R</span>
            <span className="text-right">B</span>
            <span className="text-right">4s</span>
            <span className="text-right">6s</span>
            <span className="text-right">SR</span>
          </div>

          <div className="space-y-1.5">
            {battedPlayers.map((pid) => {
              const pl = playerMap[pid] || { name: "Player" };
              const st = pStats[pid] || {
                runs: 0,
                balls: 0,
                fours: 0,
                sixes: 0
              };
              const isStriker = pid === inn.strikerId;
              const isOut = outSet.has(pid) || Boolean(dismissalByPlayer[pid]);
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
                    <LiveTeamLogo
                      team={{
                        name: pl.name,
                        logoUrl: pl.photoUrl || pl.avatarUrl
                      }}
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
            })}
          </div>

          <div className="bg-slate-950 rounded-xl p-2.5 border border-slate-800 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-300">
              <span>Extras</span>
              <span>
                <strong className="text-white">{totalExtras}</strong> (WD{" "}
                {wdCount}, NB {nbCount}, B {bCount}, LB {lbCount})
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

          {yetToBatPlayers.length > 0 && (
            <div className="text-[11px] text-slate-400">
              <strong className="text-slate-300">Yet To Bat:</strong>{" "}
              {yetToBatPlayers.join(", ")}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="grid grid-cols-6 text-[10px] text-slate-400 font-bold px-1">
              <span className="col-span-2 text-amber-300">Bowler</span>
              <span className="text-right">O</span>
              <span className="text-right">R</span>
              <span className="text-right">W</span>
              <span className="text-right">Eco</span>
            </div>

            {bowlerIds.map((bid) => {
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
            })}
          </div>
        </div>
      ) : (
        <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2.5 text-xs">
          <div className="flex items-center justify-between font-black text-amber-300">
            <span>Ball-by-Ball Score ({(inn.balls || []).length} Balls)</span>
            <span className="text-white">
              {Number(inn.runs || 0)}/{Number(inn.wickets || 0)} (
              {formatOversFromBalls(inn.legalBalls || 0, bpo)} Ov)
            </span>
          </div>

          {ballEntries.length === 0 ? (
            <div className="text-slate-400 text-center py-4">
              अद्याप चेंडू नोंदवलेले नाहीत.
            </div>
          ) : (
            <div className="space-y-2">
              {[...ballEntries].reverse().map((item) => {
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
                          {item.ovStr}: {item.commentary}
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
                      className="rounded-2xl bg-slate-950 border border-amber-400/40 p-3 space-y-1.5"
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
                          {item.commentary}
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
// === SECTION 06A: ADMIN-STYLE SCORECARD & BALL-BY-BALL RENDERER FOR PUBLIC LIVE END ===
// #endregion

export default function PublicAndYoutubeLiveView({
  matchId = "",
  initialMode = "public",
  wsUrl = ""
}) {
  // #region SECTION 03: STATE & LIVE SUBSCRIPTION
  // === SECTION 03: STATE & LIVE SUBSCRIPTION START ===
  const [mode, setMode] = useState(
    initialMode === "youtube" ? "youtube" : "public"
  );
  const [availablePayloads, setAvailablePayloads] = useState(() =>
    readAllLocalLivePayloads()
  );
  const [resolvedMatchId, setResolvedMatchId] = useState(() => {
    if (matchId) return matchId;
    const all = readAllLocalLivePayloads();
    const liveFirst = all.find((x) => x.status === "live") || all[0];
    return liveFirst?.matchId || "";
  });
  const [liveData, setLiveData] = useState(null);
  const [sourceLabel, setSourceLabel] = useState("waiting");

  useEffect(() => {
    setMode(initialMode === "youtube" ? "youtube" : "public");
  }, [initialMode]);

  useEffect(() => {
    if (matchId) {
      setResolvedMatchId(matchId);
      return;
    }
    const all = readAllLocalLivePayloads();
    setAvailablePayloads(all);
    const liveFirst = all.find((x) => x.status === "live") || all[0];
    if (liveFirst?.matchId) {
      setResolvedMatchId(liveFirst.matchId);
    }
  }, [matchId]);

  useEffect(() => {
    console.log("%c[PUBLIC_LIVE][EFFECT]%c", PUB_BADGE.INFO, "", {
      propMatchId: matchId || null,
      resolvedMatchId: resolvedMatchId || null,
      hasWsUrl: Boolean(wsUrl)
    });

    if (wsUrl) liveSocket.setUrl(wsUrl);
    liveSocket.connect();

    if (resolvedMatchId) {
      try {
        const rawLocal = localStorage.getItem(
          `jbsc_live_latest_${resolvedMatchId}`
        );
        if (rawLocal) {
          setLiveData(JSON.parse(rawLocal));
          setSourceLabel("local-cache");
        }
      } catch (err) {
        console.error("%c[PUBLIC_LIVE][CACHE_ERR]%c", PUB_BADGE.ERR, "", err);
      }
      liveSocket.joinLiveRoom(resolvedMatchId);
    }

    const unsubscribe = liveSocket.subscribe((msg) => {
      // जर सर्व्हरकडून अनेक मॅचेसची यादी आली तर
      if (Array.isArray(msg?.matches) && msg.matches.length > 0) {
        const items = msg.matches.map((x) => x?.payload || x).filter((x) => x?.matchId);
        if (items.length > 0) {
          setAvailablePayloads(items);
          if (!resolvedMatchId) {
            const pick = items.find((x) => x.status === "live") || items[0];
            if (pick?.matchId) setResolvedMatchId(pick.matchId);
          }
        }
      }

      const incomingPayload =
        msg?.payload || (msg?.matchId ? msg : null);
      if (!incomingPayload?.matchId) return;

      setAvailablePayloads((prev) => {
        const map = new Map(prev.map((p) => [p.matchId, p]));
        map.set(incomingPayload.matchId, incomingPayload);
        return Array.from(map.values());
      });

      if (!resolvedMatchId) {
        setResolvedMatchId(incomingPayload.matchId);
        setLiveData(incomingPayload);
        setSourceLabel(msg?.type ? "websocket" : "local-bus");
        return;
      }

      if (incomingPayload.matchId === resolvedMatchId) {
        setLiveData(incomingPayload);
        setSourceLabel(msg?.type ? "websocket" : "local-bus");
      }
    });

    const onStorage = (e) => {
      if (e.key && e.key.startsWith("jbsc_live_latest_") && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed?.matchId) {
            setAvailablePayloads(readAllLocalLivePayloads());
            if (!resolvedMatchId || parsed.matchId === resolvedMatchId) {
              setResolvedMatchId(parsed.matchId);
              setLiveData(parsed);
              setSourceLabel("storage-sync");
            }
          }
        } catch (err) {
          console.error("%c[PUBLIC_LIVE][STORAGE_ERR]%c", PUB_BADGE.ERR, "", err);
        }
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }

    return () => {
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }, [resolvedMatchId, matchId, wsUrl]);
  // === SECTION 03: STATE & LIVE SUBSCRIPTION END ===
  // #endregion

  // #region SECTION 04: EMPTY STATE
  // === SECTION 04: EMPTY STATE START ===
  if (!liveData) {
    return (
      <div className="bg-slate-950 text-slate-300 border border-slate-800 rounded-2xl p-5 text-center space-y-2 text-xs">
        <div className="font-black text-amber-300">
          Live Score ची वाट पाहत आहे...
        </div>
        <div className="text-[11px] text-slate-400">
          Match ID: <span className="font-mono">{resolvedMatchId || "—"}</span> •{" "}
          {sourceLabel}
        </div>
      </div>
    );
  }
  // === SECTION 04: EMPTY STATE END ===
  // #endregion

  // #region SECTION 05: YOUTUBE LIVE SCORE LINE
  // === SECTION 05: YOUTUBE LIVE SCORE LINE START ===
  if (mode === "youtube") {
    const recent = Array.isArray(liveData.recentBalls)
      ? liveData.recentBalls.slice(-6)
      : [];

    return (
      <div className="w-full bg-slate-950/95 text-white border-y-2 border-amber-400 px-3 py-2 flex items-center justify-between gap-3 overflow-hidden select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase tracking-wide shrink-0">
            LIVE
          </span>

          <LiveTeamLogo team={liveData.battingTeam} sizeClass="w-7 h-7" />

          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-xs sm:text-sm font-black text-white uppercase truncate">
              {liveData.battingTeam?.shortName ||
                liveData.battingTeam?.name ||
                "Team"}
            </span>
            <span className="text-base sm:text-lg font-black text-amber-400 leading-none shrink-0">
              {liveData.score}
            </span>
            <span className="text-[11px] font-mono text-slate-300 shrink-0">
              ({liveData.oversFormatted}/{liveData.maxOvers})
            </span>
          </div>

          {typeof liveData.target === "number" && (
            <span className="hidden md:inline-block px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[10px] font-black shrink-0">
              Target {liveData.target}
            </span>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-200 min-w-0">
          {liveData.striker && (
            <span className="truncate font-bold">
              🏏 {liveData.striker.name}*{" "}
              <strong className="text-amber-300">
                {liveData.striker.runs}({liveData.striker.balls})
              </strong>
            </span>
          )}
          {liveData.bowler && (
            <span className="truncate text-slate-300">
              ⚾ {liveData.bowler.name}{" "}
              <strong className="text-white">
                {liveData.bowler.wickets}/{liveData.bowler.runsConceded}
              </strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {recent.map((bl) => {
            const tag = formatCompactBallTag(bl);
            return (
              <span
                key={bl.id}
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                  bl.isWicket
                    ? "bg-rose-600 text-white"
                    : bl.isMagicBall
                    ? "bg-purple-600 text-white"
                    : "bg-slate-800 text-slate-200 border border-slate-700"
                }`}
              >
                {tag}
              </span>
            );
          })}
        </div>
      </div>
    );
  }
  // === SECTION 05: YOUTUBE LIVE SCORE LINE END ===
  // #endregion

  // #region SECTION 06: PUBLIC LIVE SCORE SCREEN
  // === SECTION 06: PUBLIC LIVE SCORE SCREEN START ===
  const recentBalls = Array.isArray(liveData.recentBalls)
    ? liveData.recentBalls.slice(-8)
    : [];

  return (
    <div className="max-w-xl mx-auto space-y-3 text-white">
      {availablePayloads.length > 1 && (
        <div className="bg-slate-900 px-3 py-2 rounded-2xl border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 font-bold shrink-0">Match निवडा:</span>
          <select
            value={resolvedMatchId}
            onChange={(e) => setResolvedMatchId(e.target.value)}
            className="flex-1 px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
          >
            {availablePayloads.map((item) => (
              <option key={item.matchId} value={item.matchId}>
                {item.matchLabel || item.matchId} •{" "}
                {item.battingTeam?.name || "Team A"} vs{" "}
                {item.bowlingTeam?.name || "Team B"} ({item.score || "0-0"})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded-2xl border border-slate-800 text-[11px]">
        <span className="font-bold text-slate-400 truncate">
          {[
            liveData.tournamentName,
            liveData.matchLabel,
            liveData.roundLabel
          ]
            .filter(Boolean)
            .join(" • ")}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMode("public")}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-black cursor-pointer ${
              mode === "public"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <Tv className="w-3 h-3" />
            <span>Public</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("youtube")}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-black cursor-pointer ${
              mode === "youtube"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <Radio className="w-3 h-3" />
            <span>YouTube Line</span>
          </button>
        </div>
      </div>

      <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <LiveTeamLogo team={liveData.battingTeam} sizeClass="w-8 h-8" />
            <span className="text-xs font-black text-slate-200 uppercase truncate">
              {liveData.battingTeam?.name || "Team A"}
            </span>
          </div>

          <span className="text-[10px] font-black px-2.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 shrink-0">
            {liveData.status === "completed"
              ? "Finished"
              : liveData.isSuperOver
              ? "Super Over"
              : `Innings ${liveData.inningsNumber || 1}`}
          </span>
        </div>

        <div className="text-center space-y-1 py-1">
          <div className="text-4xl font-black text-amber-400 leading-none">
            {liveData.score}
          </div>
          <div className="text-xs text-slate-300">
            Overs:{" "}
            <strong className="text-white">{liveData.oversFormatted}</strong> /{" "}
            {liveData.maxOvers}
            {typeof liveData.target === "number" && (
              <span className="ml-2 text-amber-300 font-black">
                • Target {liveData.target}
              </span>
            )}
          </div>
        </div>

        {liveData.status === "completed" && liveData.resultText && (
          <div className="bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-center text-xs font-black text-emerald-300">
            {liveData.resultText}
          </div>
        )}
      </div>

      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2 text-xs">
        <div className="flex items-center justify-between bg-slate-950 px-3 py-2 rounded-xl border border-amber-400/30">
          <span className="font-black text-amber-300 truncate">
            {liveData.striker ? `${liveData.striker.name} *` : "Striker —"}
          </span>
          <span className="font-mono font-black text-white shrink-0">
            {liveData.striker
              ? `${liveData.striker.runs} (${liveData.striker.balls})`
              : "0 (0)"}
          </span>
        </div>

        <div className="flex items-center justify-between bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800">
          <span className="font-bold text-slate-200 truncate">
            {liveData.nonStriker ? liveData.nonStriker.name : "Non-Striker —"}
          </span>
          <span className="font-mono text-slate-300 shrink-0">
            {liveData.nonStriker
              ? `${liveData.nonStriker.runs} (${liveData.nonStriker.balls})`
              : "0 (0)"}
          </span>
        </div>

        <div className="flex items-center justify-between bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800 pt-2">
          <span className="font-bold text-slate-300 truncate">
            Bowler: {liveData.bowler?.name || "—"}
          </span>
          <span className="font-mono font-black text-amber-300 shrink-0">
            {liveData.bowler
              ? `${liveData.bowler.wickets}/${liveData.bowler.runsConceded} (${liveData.bowler.oversFormatted})`
              : "0/0 (0.0)"}
          </span>
        </div>
      </div>

      <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-black text-amber-300">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Recent Balls</span>
          </span>
          <span className="text-[10px] font-normal text-slate-400">
            {sourceLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {recentBalls.length > 0 ? (
            recentBalls.map((bl) => {
              const tag = formatCompactBallTag(bl);
              return (
                <span
                  key={bl.id}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                    bl.isWicket
                      ? "bg-rose-600 text-white"
                      : bl.isMagicBall
                      ? "bg-purple-600 text-white"
                      : "bg-slate-800 text-slate-200 border border-slate-700"
                  }`}
                >
                  {tag}
                </span>
              );
            })
          ) : (
            <span className="text-xs text-slate-400">अद्याप चेंडू नाहीत.</span>
          )}
        </div>
      </div>

      {/* Admin प्रमाणेच Scorecard आणि Ball-by-Ball टॅब्स */}
      <AdminStylePublicTabs liveData={liveData} />
    </div>
  );
  // === SECTION 06: PUBLIC LIVE SCORE SCREEN END ===
  // #endregion
}
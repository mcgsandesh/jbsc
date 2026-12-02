// src/components/scoring/MatchCentreTabsView.jsx
import React, { useState, useEffect, useMemo } from "react";
import { Info, X, ImageDown, Share2, FileText } from "lucide-react";
import {
  calculateSingleBallImpact,
  formatOversFromBalls
} from "../../services/matchRulesHelper";
import {
  computeMatchStatsAndMvpCandidates,
  MVP_RULES_META
} from "../../services/tournamentAwardsAndSync";
import { exportFullMatchReportPdf } from "../../services/matchExportService";

// === SECTION 01: WICKET DISMISSAL & PLAYER PHOTO HELPERS START ===
// --- SUB-SECTION 01A: WICKET DISMISSAL TEXT FORMATTER ---
function formatWicketDismissal(wicketType, fielderId, bowlerId, isMagicBall, playerMap) {
  const bowlerName = playerMap?.[bowlerId]?.name || "Bowler";
  const fielderName = fielderId ? playerMap?.[fielderId]?.name || "" : "";
  const wType = wicketType || "Wicket";

  if (isMagicBall) return "out in magic";
  if (wType === "Caught") {
    return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
  }
  if (wType === "Stumped") {
    return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
  }
  if (wType === "Run Out") {
    return fielderName ? `run out (${fielderName})` : "run out";
  }
  if (wType === "Bowled") {
    return `b ${bowlerName}`;
  }
  return `${wType.toLowerCase()} b ${bowlerName}`;
}

// --- SUB-SECTION 01B: PLAYER PHOTO HELPER (SAFE URL + INITIALS FALLBACK) ---
function getPlayerPhotoSrc(player) {
  if (!player) return "";
  return (
    player.photoUrl ||
    player.avatarUrl ||
    player.imageUrl ||
    player.photo ||
    player.avatar ||
    player.image ||
    player.profileUrl ||
    player.profilePhoto ||
    player.profileImage ||
    player.imgUrl ||
    ""
  );
}

function PlayerMiniAvatar({ player, sizeClass = "w-7 h-7" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = getPlayerPhotoSrc(player);
  const initials =
    String(player?.name || "P")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "P";

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={player?.name || "Player"}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-slate-800 border border-slate-700 shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border border-slate-700 text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}
// === SECTION 01: WICKET DISMISSAL & PLAYER PHOTO HELPERS END ===

// === SECTION 02: INNINGS BALLS & EXTRAS BREAKDOWN BUILDER START ===
function analyzeInningsBalls(innObj, innIdx, matchObj, bpoVal, playerMap, teamMap) {
  if (!innObj || !matchObj) {
    return { feedRows: [], extrasBreakdown: { total: 0, wd: 0, nb: 0, bye: 0, lb: 0 } };
  }

  const safeBpo = Math.max(1, Number(bpoVal || matchObj.ballsPerOver || 6));
  let runs = Number(innObj.bonusRuns || 0);
  let wickets = 0;
  let legal = 0;
  let overStart = 0;

  let wdRuns = 0;
  let nbRuns = 0;
  let byeRuns = 0;
  let lbRuns = 0;

  const rows = [];
  const batName = teamMap?.[innObj.battingTeamId]?.name || `Team ${innIdx + 1}`;
  const ballsArr = Array.isArray(innObj.balls) ? innObj.balls : [];

  ballsArr.forEach((bl, idx) => {
    const imp = calculateSingleBallImpact(bl, matchObj);
    runs += imp.totalRuns;
    wickets += imp.wicketsInc;
    legal += imp.legalBallsInc;

    if (imp.extType === "wd") wdRuns += imp.effExt;
    else if (imp.extType === "nb") nbRuns += imp.effExt;
    else if (imp.extType === "bye") byeRuns += imp.effExt;
    else if (imp.extType === "lb") lbRuns += imp.effExt;

    const overDone = imp.legalBallsInc > 0 && legal > 0 && legal % safeBpo === 0;
    const ovNum = legal / safeBpo;

    rows.push({
      type: "ball",
      id: bl.id || `b_${innIdx}_${idx}`,
      batName,
      effBat: imp.effBat,
      effExt: imp.effExt,
      extrasType: imp.extType,
      isWicket: Boolean(bl.isWicket),
      wicketType: bl.wicketType || "",
      fielderId: bl.fielderId || "",
      runOutPlayerId: bl.runOutPlayerId || "",
      isMagicBall: imp.isMagic,
      isDeclare: imp.isDeclare,
      strikerId: bl.strikerId,
      bowlerId: bl.bowlerId,
      overCompletedNow: overDone,
      completedOverNumber: ovNum,
      scoreAfter: `${runs}-${wickets}`,
      oversAfter: formatOversFromBalls(legal, safeBpo)
    });

    if (overDone) {
      const slice = ballsArr.slice(overStart, idx + 1);
      const overRuns = slice.reduce(
        (sum, b) => sum + calculateSingleBallImpact(b, matchObj).totalRuns,
        0
      );
      rows.push({
        type: "over_summary",
        id: `ov_${innIdx}_${ovNum}`,
        batName,
        overNumber: ovNum,
        overRuns,
        scoreAtEnd: `${runs}-${wickets}`,
        bowlerName: playerMap?.[bl.bowlerId]?.name || "Bowler",
        strikerName: playerMap?.[bl.strikerId]?.name || "Batter",
        balls: slice
      });
      overStart = idx + 1;
    }
  });

  const totalExtras = Math.max(
    0,
    wdRuns + nbRuns + byeRuns + lbRuns + Number(innObj.bonusRuns || 0)
  );

  return {
    feedRows: rows,
    extrasBreakdown: {
      total: totalExtras,
      wd: wdRuns,
      nb: nbRuns,
      bye: byeRuns,
      lb: lbRuns
    }
  };
}
// === SECTION 02: INNINGS BALLS & EXTRAS BREAKDOWN BUILDER END ===

// === SECTION 02B: SUMMARY IMAGE DOWNLOAD & SHARE HELPER START ===
function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function generateAndExportSummaryImage(
  match,
  teamMap,
  playerMap,
  motmName,
  winnerHeadline,
  shareMode = false
) {
  const bpo = Math.max(1, Number(match?.ballsPerOver || 6));
  const inningsList = Array.isArray(match?.innings)
    ? match.innings.slice(0, 2)
    : [];
  const tAName = (teamMap?.[match?.teamAId]?.name || "TEAM A").toUpperCase();
  const tBName = (teamMap?.[match?.teamBId]?.name || "TEAM B").toUpperCase();
  const clubName =
    match?.clubName || match?.club || "Jagewala Baba Sports Club";
  const matchNumberText = `MATCH #${match?.matchNumber || 1}`;
  const matchTypeText = String(
    match?.matchType ||
      match?.stage ||
      match?.roundName ||
      match?.category ||
      ""
  ).trim();

  const cleanMotm = String(motmName || "").trim();
  const hasMotm =
    Boolean(cleanMotm) && cleanMotm.toLowerCase() !== "not selected";

  const dateLabel =
    match?.date ||
    new Date().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });

  const width = 1280;
  const innBlockH = 225;
  const topHeaderH = 150;
  const winnerBannerH = 74;
  const footerGap = 22;
  const footerH = 78;
  const mainCardH = topHeaderH + inningsList.length * innBlockH + winnerBannerH;
  const height = 28 + mainCardH + footerGap + footerH + 28;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Outer dark backdrop
  ctx.fillStyle = "#080c12";
  ctx.fillRect(0, 0, width, height);

  // Main card with dark teal-slate gradient
  ctx.save();
  drawRoundedRect(ctx, 28, 28, width - 56, mainCardH, 26);
  ctx.clip();

  const bgGrad = ctx.createLinearGradient(0, 28, width, 28 + mainCardH);
  bgGrad.addColorStop(0, "#102830");
  bgGrad.addColorStop(0.55, "#0d1721");
  bgGrad.addColorStop(1, "#09111a");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(28, 28, width - 56, mainCardH);

  // Subtle decorative teal highlights
  ctx.fillStyle = "rgba(45, 212, 191, 0.08)";
  ctx.beginPath();
  ctx.moveTo(28, 28);
  ctx.lineTo(420, 28);
  ctx.lineTo(28, 240);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(20, 184, 166, 0.09)";
  ctx.beginPath();
  ctx.moveTo(width - 28, 28);
  ctx.lineTo(width - 28, 210);
  ctx.lineTo(540, 28);
  ctx.closePath();
  ctx.fill();

  // Top-Left: SUMMARY + Tournament + Match Number (No Document ID)
  ctx.fillStyle = "#f1f5f9";
  ctx.font = "900 44px sans-serif";
  ctx.fillText("SUMMARY", 86, 90);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "800 17px sans-serif";
  ctx.fillText(
    `${(match?.tournamentName || "CRICKET MATCH").toUpperCase()}`,
    86,
    118
  );

  ctx.fillStyle = "#fbbf24";
  ctx.font = "900 18px sans-serif";
  ctx.fillText(matchNumberText, 86, 142);

  // Top-Right: Teams VS + Match Type (if available)
  ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
  ctx.font = "800 18px sans-serif";
  const vsLabel = `${tAName} VS ${tBName}`;
  const vsW = ctx.measureText(vsLabel).width;
  ctx.fillText(vsLabel, width - 86 - vsW, 84);

  if (matchTypeText) {
    ctx.fillStyle = "#2dd4bf";
    ctx.font = "900 22px sans-serif";
    const mtLabel = matchTypeText.toUpperCase();
    const mtW = ctx.measureText(mtLabel).width;
    ctx.fillText(mtLabel, width - 86 - mtW, 118);
  }

  let yPos = 28 + topHeaderH;

  inningsList.forEach((innItem, idx) => {
    const bTeamName = (
      teamMap?.[innItem.battingTeamId]?.name || `INNINGS ${idx + 1}`
    ).toUpperCase();
    const oversStr = `Overs ${formatOversFromBalls(innItem.legalBalls, bpo)}`;
    const scoreStr = `${innItem.runs}-${innItem.wickets}`;

    ctx.fillStyle = "#2dd4bf";
    ctx.font = "900 28px sans-serif";
    ctx.fillText(bTeamName, 86, yPos + 36);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 22px sans-serif";
    const ovW = ctx.measureText(oversStr).width;
    ctx.fillText(oversStr, width - 250 - ovW, yPos + 36);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "900 32px sans-serif";
    const scW = ctx.measureText(scoreStr).width;
    ctx.fillText(scoreStr, width - 86 - scW, yPos + 36);

    const statsEntries = Object.entries(innItem.playerStats || {});
    const topBat = statsEntries
      .filter(
        ([, st]) => Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0
      )
      .sort((a, b) => Number(b[1].runs || 0) - Number(a[1].runs || 0))
      .slice(0, 3);

    const topBowl = statsEntries
      .filter(([, st]) => Number(st.ballsBowled || 0) > 0)
      .sort(
        (a, b) =>
          Number(b[1].wickets || 0) - Number(a[1].wickets || 0) ||
          Number(a[1].runsConceded || 0) - Number(b[1].runsConceded || 0)
      )
      .slice(0, 3);

    const maxRows = Math.max(topBat.length, topBowl.length, 1);
    for (let rIdx = 0; rIdx < maxRows; rIdx++) {
      const rowY = yPos + 54 + rIdx * 46;
      ctx.fillStyle =
        rIdx % 2 === 0
          ? "rgba(255, 255, 255, 0.05)"
          : "rgba(255, 255, 255, 0.02)";
      ctx.fillRect(82, rowY, width - 164, 42);

      const batEntry = topBat[rIdx];
      if (batEntry) {
        const [pid, st] = batEntry;
        const pName = playerMap?.[pid]?.name || pid;
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "700 21px sans-serif";
        ctx.fillText(pName, 102, rowY + 28);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "800 21px sans-serif";
        const batScore = `${st.runs}${!st.out ? "*" : ""} (${st.balls})`;
        const bsW = ctx.measureText(batScore).width;
        ctx.fillText(batScore, width / 2 - 45 - bsW, rowY + 28);
      }

      const bowlEntry = topBowl[rIdx];
      if (bowlEntry) {
        const [pid, st] = bowlEntry;
        const pName = playerMap?.[pid]?.name || pid;
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "700 21px sans-serif";
        ctx.fillText(pName, width / 2 + 45, rowY + 28);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "800 21px sans-serif";
        const bowlScore = `${st.wickets} - ${st.runsConceded}`;
        const bwW = ctx.measureText(bowlScore).width;
        ctx.fillText(bowlScore, width - 102 - bwW, rowY + 28);
      }
    }

    yPos += innBlockH;
  });

  // Winner teal-cyan ribbon bar
  const bannerGrad = ctx.createLinearGradient(
    86,
    yPos,
    width - 86,
    yPos + winnerBannerH
  );
  bannerGrad.addColorStop(0, "#134e4a");
  bannerGrad.addColorStop(0.5, "#1f7a74");
  bannerGrad.addColorStop(1, "#0f3d42");
  ctx.fillStyle = bannerGrad;
  ctx.fillRect(72, yPos + 6, width - 144, winnerBannerH - 12);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 28px sans-serif";
  const winText = winnerHeadline || "Match Completed";
  const winW = ctx.measureText(winText).width;
  ctx.fillText(winText, (width - winW) / 2, yPos + 46);

  ctx.restore();

  // Bottom strip: Left Club & Date | Center MOTM (if set) | Right Tournament & Overs
  const footerY = 28 + mainCardH + footerGap;
  drawRoundedRect(ctx, 28, footerY, width - 56, footerH, 10);
  ctx.fillStyle = "#0e151f";
  ctx.fill();

  const accentGrad = ctx.createLinearGradient(
    260,
    footerY,
    width - 340,
    footerY
  );
  accentGrad.addColorStop(0, "#145352");
  accentGrad.addColorStop(0.5, "#2dd4bf");
  accentGrad.addColorStop(1, "#134e4a");
  ctx.fillStyle = accentGrad;
  ctx.beginPath();
  ctx.moveTo(270, footerY + footerH);
  ctx.lineTo(310, footerY);
  ctx.lineTo(width - 310, footerY);
  ctx.lineTo(width - 270, footerY + footerH);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 21px sans-serif";
  ctx.fillText(clubName, 56, footerY + 34);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 15px sans-serif";
  ctx.fillText(dateLabel, 56, footerY + 58);

  if (hasMotm) {
    ctx.fillStyle = "#042f2e";
    ctx.font = "800 13px sans-serif";
    const motmTag = "MAN OF THE MATCH";
    const tagW = ctx.measureText(motmTag).width;
    ctx.fillText(motmTag, (width - tagW) / 2, footerY + 26);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 22px sans-serif";
    const mNameW = ctx.measureText(cleanMotm).width;
    ctx.fillText(cleanMotm, (width - mNameW) / 2, footerY + 56);
  }

  const rightFooterText = `${match?.tournamentName || "JBSC"} • ${
    match?.overs ? `${match.overs} Overs` : `${bpo} Balls/Ov`
  }`;
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "800 20px sans-serif";
  const rfW = ctx.measureText(rightFooterText).width;
  ctx.fillText(rightFooterText, width - 56 - rfW, footerY + 46);

  const fileName = `${(match?.tournamentName || "Match").replace(
    /\s+/g,
    "_"
  )}_Match_${match?.matchNumber || 1}_Summary.png`;

  if (shareMode && navigator.share && navigator.canShare) {
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (blob) {
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${tAName} vs ${tBName} Summary`,
          files: [file]
        });
        return;
      }
    }
  }

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
// === SECTION 02B: SUMMARY IMAGE DOWNLOAD & SHARE HELPER END ===

export default function MatchCentreTabsView({
  tab,
  match,
  currentInn,
  teamMap = {},
  playerMap = {},
  ballsFeedItems = [],
  bpo = 6,
  onOpenMotmPopup = null
}) {
  // === SECTION 03: STATE & INNINGS SELECTION START ===
  const safeBpo = Math.max(1, Number(bpo || match?.ballsPerOver || 6));
  const inningsList = Array.isArray(match?.innings) ? match.innings : [];
  const activeMatchInnIdx =
    typeof match?.activeInningsIndex === "number"
      ? match.activeInningsIndex
      : Math.max(0, inningsList.length - 1);

  const [selectedInnIdx, setSelectedInnIdx] = useState(activeMatchInnIdx);
  const [showMvpRulesModal, setShowMvpRulesModal] = useState(false);
  const [statsSubTab, setStatsSubTab] = useState("bat"); // "bat" | "bowl" | "mvp"

  useEffect(() => {
    setSelectedInnIdx(activeMatchInnIdx);
  }, [activeMatchInnIdx, match?.id]);

  const viewedInn = inningsList[selectedInnIdx] || currentInn;

  const analyzed = useMemo(() => {
    if (!viewedInn || !match) {
      return {
        feedRows: Array.isArray(ballsFeedItems) ? ballsFeedItems : [],
        extrasBreakdown: { total: 0, wd: 0, nb: 0, bye: 0, lb: 0 }
      };
    }
    return analyzeInningsBalls(
      viewedInn,
      selectedInnIdx,
      match,
      safeBpo,
      playerMap,
      teamMap
    );
  }, [viewedInn, selectedInnIdx, match, safeBpo, playerMap, teamMap, ballsFeedItems]);

  const activeBallsFeed = analyzed.feedRows;
  const extras = analyzed.extrasBreakdown;
  // === SECTION 03: STATE & INNINGS SELECTION END ===

  if (!match || !currentInn || !viewedInn) return null;

  // === SECTION 04: TEAM ROSTERS, BATSMEN, BOWLERS & FOW START ===
  const innBattingTeam = teamMap?.[viewedInn.battingTeamId];
  const innBowlingTeam = teamMap?.[viewedInn.bowlingTeamId];

  const getTeamPlayers = (tm) => {
    if (!tm) return [];
    const ids = Object.keys(tm.squadRoster || {});
    if (ids.length > 0) {
      return ids.map((pid) => playerMap?.[pid]).filter(Boolean);
    }
    return Object.values(playerMap || {}).filter((p) => p && p.teamId === tm.id);
  };

  const batSidePlayers = getTeamPlayers(innBattingTeam);
  const bowlSidePlayers = getTeamPlayers(innBowlingTeam);

  const isThisInningsEnded =
    match.status === "completed" ||
    Boolean(viewedInn.declared) ||
    selectedInnIdx < activeMatchInnIdx;

  const activeOrBattedBatters = batSidePlayers.filter((pl) => {
    const st = viewedInn.playerStats?.[pl.id];
    const hasBatted =
      st &&
      (Number(st.balls || 0) > 0 ||
        Number(st.runs || 0) > 0 ||
        Boolean(st.out));
    const atCrease =
      viewedInn.strikerId === pl.id || viewedInn.nonStrikerId === pl.id;
    return Boolean(hasBatted || atCrease);
  });

  const yetToBat = batSidePlayers.filter(
    (pl) => !activeOrBattedBatters.some((b) => b.id === pl.id)
  );

  const activeOrUsedBowlers = bowlSidePlayers.filter((pl) => {
    const st = viewedInn.playerStats?.[pl.id];
    const hasBowled = st && Number(st.ballsBowled || 0) > 0;
    const isCurrentBowler = viewedInn.bowlerId === pl.id;
    return Boolean(hasBowled || isCurrentBowler);
  });

  const fallOfWickets = (() => {
    let accRuns = Number(viewedInn.bonusRuns || 0);
    let accWkts = 0;
    let accLegal = 0;
    const fowList = [];

    (viewedInn.balls || []).forEach((bl, idx) => {
      const imp = calculateSingleBallImpact(bl, match);
      accRuns += imp.totalRuns;
      accLegal += imp.legalBallsInc;

      if (bl.isWicket) {
        accWkts += imp.wicketsInc;
        const victimId = bl.runOutPlayerId || bl.strikerId;
        const primaryOutName = playerMap?.[victimId]?.name || "Batter";
        const secondOutName =
          imp.isMagic && bl.magicTargetPlayerId
            ? ` & ${playerMap?.[bl.magicTargetPlayerId]?.name || "2nd"}`
            : "";

        fowList.push({
          id: bl.id || `fow_${idx}`,
          wicketNo: accWkts,
          runsAtFall: accRuns,
          overAtFall: formatOversFromBalls(accLegal, safeBpo),
          playerLabel: `${primaryOutName}${secondOutName}`,
          dismissalLabel: formatWicketDismissal(
            bl.wicketType,
            bl.fielderId,
            bl.bowlerId,
            imp.isMagic,
            playerMap
          )
        });
      }
    });

    return fowList;
  })();

  const calcSr = (st) =>
    st.balls > 0 ? ((st.runs / st.balls) * 100).toFixed(1) : "0.0";
  const calcEco = (st) =>
    st.ballsBowled > 0
      ? (st.runsConceded / (st.ballsBowled / safeBpo)).toFixed(1)
      : "0.0";

  const runRateVal =
    viewedInn.legalBalls > 0
      ? (
          (Number(viewedInn.runs || 0) / Number(viewedInn.legalBalls)) *
          safeBpo
        ).toFixed(1)
      : "0.0";
  // === SECTION 04: TEAM ROSTERS, BATSMERS, BOWLERS & FOW END ===

  // === SECTION 05: TWO-INNINGS SWITCHER TABS BAR START ===
  const renderInningsSwitcher = () => {
    if (inningsList.length <= 1) return null;
    return (
      <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
        {inningsList.map((innItem, i) => {
          const bTeamName =
            teamMap?.[innItem.battingTeamId]?.name || `Inn ${i + 1}`;
          const innPrefix = innItem.isSuperOver ? `SO ${i + 1}` : `${i + 1}Inn`;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setSelectedInnIdx(i)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-black truncate cursor-pointer ${
                selectedInnIdx === i
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300"
              }`}
            >
              {innPrefix} • {bTeamName} ({innItem.runs}-{innItem.wickets})
            </button>
          );
        })}
      </div>
    );
  };
  // === SECTION 05: TWO-INNINGS SWITCHER TABS BAR END ===

  // === SECTION 06: SUMMARY TAB (2 INNINGS + WINNER & MOTM + IMAGE & PDF BELOW) START ===
  if (tab === "summary") {
    const winnerTeam = match.winnerTeamId ? teamMap?.[match.winnerTeamId] : null;
    const winnerHeadline = (() => {
      if (match.resultText) return match.resultText;
      if (match.isTied) return "Match Tied";
      if (match.status === "completed" && winnerTeam && inningsList.length >= 2) {
        const inn1 = inningsList[0];
        const inn2 = inningsList[1];
        const r1 = Number(inn1?.runs || 0);
        const r2 = Number(inn2?.runs || 0);
        if (winnerTeam.id === inn1?.battingTeamId && r1 > r2) {
          return `${winnerTeam.name} won by ${r1 - r2} run${
            r1 - r2 === 1 ? "" : "s"
          }`;
        }
        if (winnerTeam.id === inn2?.battingTeamId && r2 > r1) {
          const maxWkts = Math.max(1, Number(match.playersPerSide || 11) - 1);
          const wktsLeft = Math.max(1, maxWkts - Number(inn2?.wickets || 0));
          return `${winnerTeam.name} won by ${wktsLeft} wicket${
            wktsLeft === 1 ? "" : "s"
          }`;
        }
      }
      if (winnerTeam) return `${winnerTeam.name} Won`;
      return match.status === "completed"
        ? "Match Completed"
        : "Match In Progress";
    })();

    const persistedFallbackMotm = (() => {
      if (typeof window === "undefined" || !match?.id) return null;
      try {
        const raw = window.localStorage.getItem(`jbsc_motm_${match.id}`);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    })();

    const motmObj =
      match?.manOfTheMatch ||
      match?.motm ||
      match?.playerOfTheMatch ||
      persistedFallbackMotm ||
      null;

    const motmDisplayName =
      motmObj?.name ||
      motmObj?.playerName ||
      (motmObj?.playerId ? playerMap?.[motmObj.playerId]?.name : "") ||
      "";

    const motmPlayerRaw = motmObj?.playerId
      ? playerMap?.[motmObj.playerId] || { name: motmDisplayName }
      : motmDisplayName
      ? { name: motmDisplayName }
      : null;

    return (
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-3 text-xs">
        {/* --- SUB-SECTION 06A: 2 INNINGS SUMMARY CARDS --- */}
        {inningsList.slice(0, 2).map((innItem, i) => {
          const bTeam = teamMap?.[innItem.battingTeamId];
          const innStats = innItem.playerStats || {};
          const topBatters = Object.entries(innStats)
            .filter(
              ([, st]) => Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0
            )
            .sort((a, b) => Number(b[1].runs || 0) - Number(a[1].runs || 0))
            .slice(0, 3);

          const topBowlers = Object.entries(innStats)
            .filter(([, st]) => Number(st.ballsBowled || 0) > 0)
            .sort(
              (a, b) =>
                Number(b[1].wickets || 0) - Number(a[1].wickets || 0) ||
                Number(a[1].runsConceded || 0) - Number(b[1].runsConceded || 0)
            )
            .slice(0, 3);

          return (
            <div
              key={i}
              className="bg-slate-950/90 border border-slate-800 rounded-2xl p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2 min-w-0">
                  {bTeam?.logoUrl && (
                    <img
                      src={bTeam.logoUrl}
                      alt={bTeam.name}
                      className="w-6 h-6 rounded-full object-contain bg-black border border-slate-700 p-0.5 shrink-0"
                    />
                  )}
                  <span className="font-black text-white truncate">
                    {bTeam?.name || `Team ${i + 1}`}
                  </span>
                </div>
                <span className="font-black text-amber-300 shrink-0">
                  {innItem.runs}/{innItem.wickets} (
                  {formatOversFromBalls(innItem.legalBalls, safeBpo)})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div className="space-y-1.5">
                  {topBatters.length > 0 ? (
                    topBatters.map(([pid, st]) => {
                      const plObj = playerMap?.[pid] || { id: pid, name: pid };
                      return (
                        <div key={pid} className="flex items-center gap-2 min-w-0">
                          <PlayerMiniAvatar player={plObj} sizeClass="w-6 h-6" />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-200 truncate">
                              {plObj.name}
                              {!st.out ? "*" : ""}
                            </div>
                            <div className="text-slate-400 font-mono">
                              {st.runs} ({st.balls})
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-slate-500">No batting data</div>
                  )}
                </div>

                <div className="space-y-1.5 text-right">
                  {topBowlers.length > 0 ? (
                    topBowlers.map(([pid, st]) => {
                      const plObj = playerMap?.[pid] || { id: pid, name: pid };
                      return (
                        <div
                          key={pid}
                          className="flex items-center justify-end gap-2 min-w-0"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-200 truncate">
                              {plObj.name}
                            </div>
                            <div className="text-slate-400 font-mono">
                              {st.wickets}/{st.runsConceded} (
                              {formatOversFromBalls(st.ballsBowled, safeBpo)})
                            </div>
                          </div>
                          <PlayerMiniAvatar player={plObj} sizeClass="w-6 h-6" />
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-slate-500">No bowling data</div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* --- SUB-SECTION 06B: WINNER CARD, MOTM SELECTION BUTTON & IMAGE / PDF ACTIONS BELOW --- */}
        <div className="space-y-2.5 pt-1">
          <div className="bg-slate-950/90 border border-amber-400/35 rounded-2xl p-3 flex items-center gap-3 min-w-0">
            {winnerTeam?.logoUrl ? (
              <img
                src={winnerTeam.logoUrl}
                alt={winnerTeam.name}
                className="w-10 h-10 rounded-full object-contain bg-black border border-amber-400/50 p-0.5 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 font-black text-xs flex items-center justify-center shrink-0">
                W
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase text-amber-300">
                Winner
              </div>
              <div className="text-xs font-black text-white truncate">
                {winnerTeam?.name || "Pending"}
              </div>
              <div className="text-[11px] font-bold text-emerald-300 truncate">
                {winnerHeadline}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              typeof onOpenMotmPopup === "function" && onOpenMotmPopup()
            }
            className="w-full bg-slate-950/90 hover:border-purple-400/60 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2.5 min-w-0 cursor-pointer transition text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <PlayerMiniAvatar
                player={motmPlayerRaw || { name: "MOTM" }}
                sizeClass="w-10 h-10"
              />
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase text-purple-300">
                  Man of the Match
                </div>
                <div className="text-xs font-black text-white truncate">
                  {motmDisplayName || "Popup मधून निवडा"}
                </div>
                {motmDisplayName && (
                  <div className="text-[10px] font-bold text-amber-300 truncate">
                    MVP {motmObj?.mvpPoints ?? 0} • {motmObj?.runs ?? 0}R /{" "}
                    {motmObj?.wickets ?? 0}W
                  </div>
                )}
              </div>
            </div>
            <span className="text-[10px] font-black text-amber-300 shrink-0">
              {motmDisplayName ? "बदला" : "निवडा"}
            </span>
          </button>

          {/* Download / Share Summary Image Buttons right below MOTM button */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                generateAndExportSummaryImage(
                  match,
                  teamMap,
                  playerMap,
                  motmDisplayName,
                  winnerHeadline,
                  false
                )
              }
              className="w-full py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <ImageDown className="w-4 h-4 shrink-0" />
              <span>Download Image</span>
            </button>

            <button
              type="button"
              onClick={() =>
                generateAndExportSummaryImage(
                  match,
                  teamMap,
                  playerMap,
                  motmDisplayName,
                  winnerHeadline,
                  true
                )
              }
              className="w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>Share Image</span>
            </button>
          </div>

          {/* Full Match 4-Page PDF Button right below Image buttons */}
          <button
            type="button"
            onClick={() => exportFullMatchReportPdf(match, teamMap, playerMap)}
            className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Export Full PDF (4 Pages)</span>
          </button>
        </div>
      </div>
    );
  }
  // === SECTION 06: SUMMARY TAB (2 INNINGS + WINNER & MOTM + IMAGE & PDF BELOW) END ===

  // === SECTION 07: SCORECARD TAB — BATTING, EXTRAS & TOTAL START ===
  if (tab === "scorecard") {
    return (
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-3 text-xs">
        {renderInningsSwitcher()}

        <div className="flex items-center justify-between text-[11px] text-slate-300 px-1">
          <span>
            Batting:{" "}
            <strong className="text-amber-300">
              {innBattingTeam?.name || "Team"}
            </strong>
          </span>
          <span>
            Bowling:{" "}
            <strong className="text-white">
              {innBowlingTeam?.name || "Team"}
            </strong>
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="grid grid-cols-7 text-[11px] font-black text-amber-300 border-b border-slate-800 pb-1">
            <span className="col-span-2">Batsman</span>
            <span className="text-right">R</span>
            <span className="text-right">B</span>
            <span className="text-right">4s</span>
            <span className="text-right">6s</span>
            <span className="text-right">SR</span>
          </div>

          {activeOrBattedBatters.length > 0 ? (
            activeOrBattedBatters.map((pl) => {
              const st = viewedInn.playerStats?.[pl.id] || {
                runs: 0,
                balls: 0,
                fours: 0,
                sixes: 0,
                out: false,
                dismissalText: ""
              };
              const atCrease =
                viewedInn.strikerId === pl.id ||
                viewedInn.nonStrikerId === pl.id;

              const sub = st.out
                ? st.dismissalText || "out"
                : isThisInningsEnded || !atCrease
                ? "not out"
                : "batting";

              return (
                <div
                  key={pl.id}
                  className="grid grid-cols-7 items-center py-1.5 border-b border-slate-800/60"
                >
                  <div className="col-span-2 min-w-0 pr-1 flex items-center gap-2">
                    <PlayerMiniAvatar player={pl} sizeClass="w-7 h-7" />
                    <div className="min-w-0">
                      <div className="font-black text-white truncate">
                        {pl.name}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {sub}
                      </div>
                    </div>
                  </div>
                  <span className="text-right font-black text-white">
                    {st.runs}
                  </span>
                  <span className="text-right text-slate-300">{st.balls}</span>
                  <span className="text-right text-slate-300">{st.fours}</span>
                  <span className="text-right text-slate-300">{st.sixes}</span>
                  <span className="text-right font-mono text-slate-300">
                    {calcSr(st)}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="text-slate-400 py-2">
              {innBattingTeam?.name || "या संघाची"} फलंदाजी अद्याप सुरू झालेली नाही.
            </div>
          )}
        </div>

        <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between gap-2 text-slate-300">
            <span>Extras</span>
            <span className="font-bold text-white">
              {extras.total}{" "}
              <span className="text-slate-400 font-normal">
                (WD {extras.wd}, NB {extras.nb}, B {extras.bye}, LB {extras.lb})
              </span>
            </span>
          </div>
          <div className="flex justify-between font-black pt-1 border-t border-slate-800/80">
            <span className="text-amber-300">Total</span>
            <span className="text-white">
              {viewedInn.runs}/{viewedInn.wickets}
            </span>
          </div>
          <div className="flex justify-between text-slate-300">
            <span>
              Overs: {formatOversFromBalls(viewedInn.legalBalls, safeBpo)}
            </span>
            <span>Run Rate: {runRateVal}</span>
          </div>
        </div>

        {yetToBat.length > 0 && (
          <div className="text-[11px] text-slate-400">
            <strong className="text-slate-200">Yet To Bat:</strong>{" "}
            {yetToBat.map((p) => p.name).join(", ")}
          </div>
        )}
        {/* === SECTION 07: SCORECARD TAB — BATTING, EXTRAS & TOTAL END === */}

        {/* === SECTION 08: SCORECARD TAB — BOWLERS & FALL OF WICKETS START === */}
        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <div className="grid grid-cols-7 text-[11px] font-black text-amber-300 border-b border-slate-800 pb-1">
            <span className="col-span-2">Bowler</span>
            <span className="text-right">O</span>
            <span className="text-right">M</span>
            <span className="text-right">R</span>
            <span className="text-right">W</span>
            <span className="text-right">Eco</span>
          </div>

          {activeOrUsedBowlers.length > 0 ? (
            activeOrUsedBowlers.map((pl) => {
              const st = viewedInn.playerStats?.[pl.id] || {
                ballsBowled: 0,
                runsConceded: 0,
                wickets: 0
              };
              return (
                <div
                  key={pl.id}
                  className="grid grid-cols-7 items-center py-1.5 border-b border-slate-800/60"
                >
                  <div className="col-span-2 min-w-0 pr-1 flex items-center gap-2">
                    <PlayerMiniAvatar player={pl} sizeClass="w-6 h-6" />
                    <span className="font-bold text-white truncate">
                      {pl.name}
                    </span>
                  </div>
                  <span className="text-right font-mono text-slate-300">
                    {formatOversFromBalls(st.ballsBowled, safeBpo)}
                  </span>
                  <span className="text-right text-slate-400">0</span>
                  <span className="text-right text-slate-300">
                    {st.runsConceded}
                  </span>
                  <span className="text-right font-black text-amber-300">
                    {st.wickets}
                  </span>
                  <span className="text-right font-mono text-slate-300">
                    {calcEco(st)}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="text-slate-400 py-2">
              गोलंदाजीची नोंद झालेली नाही.
            </div>
          )}
        </div>

        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <div className="text-[11px] font-black text-amber-300">
            Fall of Wickets
          </div>
          {fallOfWickets.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {fallOfWickets.map((f) => (
                <span
                  key={f.id}
                  className="bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg text-slate-200"
                >
                  <strong className="text-amber-300">
                    {f.wicketNo}-{f.runsAtFall}
                  </strong>{" "}
                  ({f.playerLabel} • {f.dismissalLabel}, {f.overAtFall} ov)
                </span>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-slate-400">
              अद्याप कोणतीही विकेट पडलेली नाही.
            </div>
          )}
        </div>
      </div>
    );
  }
  // === SECTION 08: SCORECARD TAB — BOWLERS & FALL OF WICKETS END ===

  // === SECTION 09: BALLS TAB — TWO INNINGS TABS + OVER SUMMARY + RED WICKET START ===
  if (tab === "balls") {
    const onlyBalls = activeBallsFeed.filter((x) => x.type === "ball");

    return (
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2.5 text-xs">
        {renderInningsSwitcher()}

        <div className="flex items-center justify-between">
          <span className="font-black text-amber-300">
            Ball-by-Ball Score ({onlyBalls.length} Balls)
          </span>
          <span className="text-[11px] font-bold text-slate-300">
            {viewedInn.runs}/{viewedInn.wickets} (
            {formatOversFromBalls(viewedInn.legalBalls, safeBpo)} Ov)
          </span>
        </div>

        {activeBallsFeed.length > 0 ? (
          <div className="space-y-2 max-h-[28rem] overflow-y-auto">
            {[...activeBallsFeed].reverse().map((item) => {
              if (item.type === "over_summary") {
                return (
                  <div
                    key={item.id}
                    className="bg-slate-950 p-3 rounded-2xl border border-amber-400/40 space-y-2"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {item.balls.map((ob, oi) => {
                        const tag = ob.isWicket
                          ? ob.isMagicBall
                            ? "2W"
                            : "W"
                          : ob.extrasType === "wd"
                          ? "Wd"
                          : ob.extrasType === "nb"
                          ? "NB"
                          : ob.extrasType === "bye"
                          ? "B"
                          : ob.extrasType === "lb"
                          ? "LB"
                          : `${ob.runs}`;
                        return (
                          <span
                            key={ob.id || `ob_${oi}`}
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                              ob.isWicket
                                ? "bg-rose-600 text-white"
                                : "bg-slate-800 text-slate-200 border border-slate-700"
                            }`}
                          >
                            {tag}
                          </span>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-200 border-t border-slate-800 pt-1.5">
                      <span className="font-bold truncate">
                        {item.strikerName}
                      </span>
                      <span className="font-black text-white">
                        Bowler: {item.bowlerName}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 text-[11px] font-black pt-1 border-t border-slate-800/80">
                      <span className="text-amber-300">
                        Overs {item.overNumber}
                      </span>
                      <span className="text-center text-white">
                        Runs {item.overRuns}
                      </span>
                      <span className="text-right text-amber-400">
                        Score {item.scoreAtEnd}
                      </span>
                    </div>
                  </div>
                );
              }

              const bowlerName = playerMap?.[item.bowlerId]?.name || "Bowler";
              const batterName =
                playerMap?.[item.runOutPlayerId || item.strikerId]?.name ||
                "Batter";

              if (item.isWicket) {
                const dismissalDesc = formatWicketDismissal(
                  item.wicketType,
                  item.fielderId,
                  item.bowlerId,
                  item.isMagicBall,
                  playerMap
                );
                return (
                  <div
                    key={item.id}
                    className="space-y-1.5 bg-slate-950/90 p-2.5 rounded-xl border border-rose-500/50"
                  >
                    <div className="bg-rose-600 text-white px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-wide opacity-90">
                          Fall of Wicket
                        </div>
                        <div className="text-xs font-black truncate">
                          {batterName}
                        </div>
                        <div className="text-[11px] font-bold opacity-95 truncate">
                          {dismissalDesc}
                        </div>
                      </div>
                      <span className="px-2 py-1 rounded bg-white text-rose-600 text-xs font-black shrink-0">
                        {item.isMagicBall ? "2W" : "W"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-1">
                      <div className="text-[11px] font-bold text-slate-200 truncate">
                        <span className="font-mono text-rose-400 font-black">
                          {item.oversAfter}:
                        </span>{" "}
                        {bowlerName} to {batterName}, OUT! {dismissalDesc}
                      </div>
                      <span className="text-xs font-black text-white shrink-0">
                        {item.scoreAfter}
                      </span>
                    </div>
                  </div>
                );
              }

              const runDesc =
                item.extrasType === "nb"
                  ? `NB +${item.effExt + item.effBat}`
                  : item.extrasType !== "none"
                  ? `${item.extrasType.toUpperCase()} +${item.effExt}`
                  : item.effBat === 0
                  ? "No run"
                  : `${item.effBat} Run${item.effBat === 1 ? "" : "s"}${
                      item.isDeclare ? " • Declare" : ""
                    }${item.isMagicBall ? " • Magic" : ""}`;

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 bg-slate-950/70 px-3 py-2 rounded-xl border border-slate-800"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`min-w-7 h-7 px-1 rounded-md flex items-center justify-center text-[10px] font-black shrink-0 ${
                        item.extrasType !== "none"
                          ? "bg-blue-600 text-white"
                          : item.effBat === 4 || item.effBat === 6
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-800 text-slate-200"
                      }`}
                    >
                      {item.extrasType !== "none"
                        ? `${item.effExt}${item.extrasType.toUpperCase()}`
                        : item.effBat}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-slate-200 truncate">
                        <span className="font-mono text-amber-300 font-black">
                          {item.oversAfter}:
                        </span>{" "}
                        {bowlerName} to {batterName}, {runDesc}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs font-black text-white">
                      {item.scoreAfter}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      ({item.oversAfter})
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400">
            अद्याप कोणताही चेंडू नोंदवलेला नाही.
          </div>
        )}
      </div>
    );
  }
  // === SECTION 09: BALLS TAB — TWO INNINGS TABS + OVER SUMMARY + RED WICKET END ===

  // === SECTION 10: MATCH-WISE STATS (3 SUB-TABS: BAT | BOWL | MVP + (i) RULES) & INFO TAB START ===
  if (tab === "stats") {
    const { playerStatsList, mvpCandidates, stageType } =
      computeMatchStatsAndMvpCandidates(match, playerMap);

    const battingSorted = [...playerStatsList]
      .filter(
        (p) =>
          Number(p.ballsFaced || 0) > 0 ||
          Number(p.runs || 0) > 0 ||
          Number(p.twos || 0) > 0 ||
          Number(p.fours || 0) > 0 ||
          Number(p.sixes || 0) > 0
      )
      .sort((a, b) => {
        if (b.runs !== a.runs) return b.runs - a.runs;
        if (b.sixes !== a.sixes) return b.sixes - a.sixes;
        if (b.twos !== a.twos) return b.twos - a.twos;
        return b.strikeRate - a.strikeRate;
      });

    const bowlingSorted = [...playerStatsList]
      .filter(
        (p) =>
          Number(p.ballsBowled || 0) > 0 ||
          Number(p.wickets || 0) > 0 ||
          Number(p.dotBallsBowled || 0) > 0
      )
      .sort((a, b) => {
        if (b.wickets !== a.wickets) return b.wickets - a.wickets;
        if (b.dotBallsBowled !== a.dotBallsBowled)
          return b.dotBallsBowled - a.dotBallsBowled;
        return a.economy - b.economy;
      });

    return (
      <div className="space-y-3 text-xs">
        <div className="bg-slate-900 rounded-2xl p-3 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-black text-amber-300 uppercase">
                Match Stats
              </div>
              <div className="text-[10px] text-slate-400">
                {[match.tournamentName, match.matchTitle, stageType?.toUpperCase()]
                  .filter(Boolean)
                  .join(" • ")}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMvpRulesModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/35 text-[11px] font-black cursor-pointer shrink-0"
            >
              <Info className="w-3.5 h-3.5" />
              <span>MVP Rules</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {[
              { id: "bat", label: "Bat" },
              { id: "bowl", label: "Bowl" },
              { id: "mvp", label: "MVP" }
            ].map((stTab) => (
              <button
                key={stTab.id}
                type="button"
                onClick={() => setStatsSubTab(stTab.id)}
                className={`py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                  statsSubTab === stTab.id
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {stTab.label}
              </button>
            ))}
          </div>
        </div>

        {statsSubTab === "bat" && (
          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="font-black text-amber-300">
              Batting (Highest Runs First)
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 px-2">Batsman</th>
                    <th className="py-2 px-1.5 text-right">R(B)</th>
                    <th className="py-2 px-1.5 text-right text-amber-300">2s</th>
                    <th className="py-2 px-1.5 text-right">4s</th>
                    <th className="py-2 px-1.5 text-right">6s</th>
                    <th className="py-2 px-1.5 text-right">Dots</th>
                    <th className="py-2 pl-1.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {battingSorted.length > 0 ? (
                    battingSorted.map((row, idx) => (
                      <tr key={row.playerId}>
                        <td className="py-2 pr-2 font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlayerMiniAvatar
                              player={
                                playerMap?.[row.playerId] || { name: row.name }
                              }
                              sizeClass="w-6 h-6"
                            />
                            <span className="font-black text-white truncate">
                              {row.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-1.5 text-right font-black text-amber-300">
                          {row.runs}({row.ballsFaced})
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold text-amber-200">
                          {row.twos}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-300">
                          {row.fours}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-300">
                          {row.sixes}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-300">
                          {row.dotBallsFaced}
                        </td>
                        <td className="py-2 pl-1.5 text-right font-mono text-slate-200">
                          {row.strikeRate}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="py-4 text-center text-slate-400">
                        फलंदाजीची आकडेवारी उपलब्ध नाही.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {statsSubTab === "bowl" && (
          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="font-black text-emerald-300">
              Bowling (Most Wickets First)
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 px-2">Bowler</th>
                    <th className="py-2 px-1.5 text-right text-emerald-300">W</th>
                    <th className="py-2 px-1.5 text-right text-amber-300">Dots</th>
                    <th className="py-2 px-1.5 text-right">Runs</th>
                    <th className="py-2 px-1.5 text-right">Ov</th>
                    <th className="py-2 pl-1.5 text-right">Eco</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {bowlingSorted.length > 0 ? (
                    bowlingSorted.map((row, idx) => (
                      <tr key={row.playerId}>
                        <td className="py-2 pr-2 font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlayerMiniAvatar
                              player={
                                playerMap?.[row.playerId] || { name: row.name }
                              }
                              sizeClass="w-6 h-6"
                            />
                            <span className="font-black text-white truncate">
                              {row.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-1.5 text-right font-black text-emerald-300">
                          {row.wickets}
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold text-amber-300">
                          {row.dotBallsBowled}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-300">
                          {row.runsConceded}
                        </td>
                        <td className="py-2 px-1.5 text-right font-mono text-slate-300">
                          {formatOversFromBalls(row.ballsBowled, safeBpo)}
                        </td>
                        <td className="py-2 pl-1.5 text-right font-mono text-slate-200">
                          {row.economy}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-slate-400">
                        गोलंदाजीची आकडेवारी उपलब्ध नाही.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {statsSubTab === "mvp" && (
          <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-black text-purple-300">MVP Standings</span>
              <button
                type="button"
                onClick={() => setShowMvpRulesModal(true)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
                <span>MVP Rules (i)</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {mvpCandidates.length > 0 ? (
                mvpCandidates.map((row, idx) => (
                  <div
                    key={row.playerId}
                    className="flex items-center justify-between gap-2 bg-slate-950/90 px-3 py-2 rounded-xl border border-slate-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-[11px] font-black text-slate-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <PlayerMiniAvatar
                        player={
                          playerMap?.[row.playerId] || { name: row.name }
                        }
                        sizeClass="w-7 h-7"
                      />
                      <div className="min-w-0">
                        <div className="font-black text-white truncate">
                          {row.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          Bat {row.runs}({row.ballsFaced}) • Bowl {row.wickets}W (
                          {formatOversFromBalls(row.ballsBowled, safeBpo)}) • Dots{" "}
                          {row.dotBallsBowled}
                        </div>
                      </div>
                    </div>

                    <span className="text-sm font-black text-purple-300 shrink-0">
                      {row.mvpPoints}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-slate-400">
                  MVP गुण उपलब्ध नाहीत.
                </div>
              )}
            </div>
          </div>
        )}

        {showMvpRulesModal && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-4 space-y-3 text-xs text-slate-200 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-black text-sm text-amber-300">
                  {MVP_RULES_META.title}
                </span>
                <button
                  type="button"
                  onClick={() => setShowMvpRulesModal(false)}
                  className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="font-black text-amber-300">Batting Points</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-300">
                  {MVP_RULES_META.batting.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="font-black text-emerald-300">Bowling Points</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-300">
                  {MVP_RULES_META.bowling.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="font-black text-purple-300">Fielding Points</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-300">
                  {MVP_RULES_META.fielding.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-2 text-xs">
      <div className="font-black text-amber-300 uppercase">
        {String(tab || "info").replace("_", " ")}
      </div>
      <div className="text-slate-300 space-y-1">
        <div>Tournament: {match.tournamentName}</div>
        <div>
          Teams: {teamMap?.[match.teamAId]?.name || "Team 1"} vs{" "}
          {teamMap?.[match.teamBId]?.name || "Team 2"}
        </div>
        <div>
          Overs: {match.overs} • Balls/Over: {safeBpo} • Players:{" "}
          {match.playersPerSide}
        </div>
        {match.venue && <div>Venue: {match.venue}</div>}
      </div>
    </div>
  );
  // === SECTION 10: MATCH-WISE STATS (3 SUB-TABS: BAT | BOWL | MVP + (i) RULES) & INFO TAB END ===
}
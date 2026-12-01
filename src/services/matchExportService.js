// src/services/matchExportService.js
import {
  calculateSingleBallImpact,
  formatOversFromBalls
} from "./matchRulesHelper";

// === SECTION 00: INTERNAL MEDIA, MOTM & WINNER HELPERS START ===
function getEntityMediaUrl(obj = {}) {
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

function getEntityInitials(name = "?") {
  return (
    String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "?"
  );
}

function renderHtmlCircleAvatar(obj = null, name = "?", sizePx = 28) {
  const src = getEntityMediaUrl(obj || {});
  const initials = getEntityInitials(name || obj?.name);
  if (src) {
    return `<img src="${src}" alt="${initials}" style="width:${sizePx}px;height:${sizePx}px;border-radius:50%;object-fit:cover;object-position:top;border:1.5px solid #94a3b8;background:#0f172a;vertical-align:middle;flex-shrink:0;" onerror="this.style.display='none'" />`;
  }
  return `<span style="display:inline-flex;align-items:center;justify-content:center;width:${sizePx}px;height:${sizePx}px;border-radius:50%;background:#1e293b;color:#fbbf24;font-weight:800;font-size:${Math.max(
    9,
    Math.floor(sizePx * 0.38)
  )}px;border:1px solid #475569;vertical-align:middle;flex-shrink:0;">${initials}</span>`;
}

function resolveSavedMotm(match, playerMap = {}) {
  let persistedMotm = null;
  if (typeof window !== "undefined" && match?.id) {
    try {
      const raw = window.localStorage.getItem(`jbsc_motm_${match.id}`);
      persistedMotm = raw ? JSON.parse(raw) : null;
    } catch {
      persistedMotm = null;
    }
  }

  const motmObj =
    match?.manOfTheMatch ||
    match?.motm ||
    match?.playerOfTheMatch ||
    persistedMotm ||
    null;

  const motmName =
    motmObj?.name ||
    motmObj?.playerName ||
    (motmObj?.playerId ? playerMap?.[motmObj.playerId]?.name : "") ||
    "Not Selected";

  const motmPlayerObj = motmObj?.playerId
    ? playerMap?.[motmObj.playerId] || { name: motmName }
    : motmName !== "Not Selected"
    ? { name: motmName }
    : null;

  return { motmObj, motmName, motmPlayerObj };
}

function resolveWinnerHeadline(match, teamMap = {}) {
  const inningsList = Array.isArray(match?.innings) ? match.innings : [];
  const winnerTeam = match?.winnerTeamId ? teamMap?.[match.winnerTeamId] : null;

  if (match?.resultText) return match.resultText;
  if (match?.isTied) return "Match Tied";
  if (match?.status === "completed" && winnerTeam && inningsList.length >= 2) {
    const inn1 = inningsList[0];
    const inn2 = inningsList[1];
    const r1 = Number(inn1?.runs || 0);
    const r2 = Number(inn2?.runs || 0);
    if (winnerTeam.id === inn1?.battingTeamId && r1 > r2) {
      return `${winnerTeam.name} won by ${r1 - r2} run${r1 - r2 === 1 ? "" : "s"}`;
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
  return match?.status === "completed" ? "Match Completed" : "In Progress";
}

function loadImageSafe(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawCanvasCircleMedia(ctx, img, fallbackName, cx, cy, radius, strokeColor = "#fbbf24") {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = "#1e293b";
  ctx.fill();

  if (img) {
    ctx.clip();
    ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = "#fbbf24";
    ctx.font = `900 ${Math.max(12, Math.floor(radius * 0.75))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(getEntityInitials(fallbackName), cx, cy);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
  ctx.restore();
}
// === SECTION 00: INTERNAL MEDIA, MOTM & WINNER HELPERS END ===

// === SECTION 01: SUMMARY PNG IMAGE GENERATOR (WITH TEAM LOGOS & PLAYER PHOTOS) START ===
function roundRectPath(ctx, x, y, w, h, r) {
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

export async function downloadMatchSummaryImage(match, teamMap = {}, playerMap = {}) {
  if (!match) return;

  const bpo = Math.max(1, Number(match.ballsPerOver || 6));
  const inningsList = Array.isArray(match.innings) ? match.innings.slice(0, 2) : [];
  const teamAObj = teamMap[match.teamAId] || null;
  const teamBObj = teamMap[match.teamBId] || null;
  const winnerTeam = match.winnerTeamId ? teamMap[match.winnerTeamId] : null;
  const winnerHeadline = resolveWinnerHeadline(match, teamMap);
  const { motmName, motmPlayerObj } = resolveSavedMotm(match, playerMap);

  // Preload Team Logos & MOTM Photo safely
  const [logoAImg, logoBImg, winnerImg, motmImg] = await Promise.all([
    loadImageSafe(getEntityMediaUrl(teamAObj)),
    loadImageSafe(getEntityMediaUrl(teamBObj)),
    loadImageSafe(getEntityMediaUrl(winnerTeam)),
    loadImageSafe(getEntityMediaUrl(motmPlayerObj))
  ]);

  const width = 1080;
  const height = 1340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "#020617";
  ctx.fillRect(0, 0, width, height);

  // Outer Card
  roundRectPath(ctx, 40, 40, width - 80, height - 80, 36);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#334155";
  ctx.stroke();

  // Header Banner
  roundRectPath(ctx, 70, 70, width - 140, 165, 24);
  ctx.fillStyle = "#1e293b";
  ctx.fill();

  ctx.fillStyle = "#fbbf24";
  ctx.font = "900 30px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    `${match.tournamentName || "CRICKET MATCH"} • MATCH #${match.matchNumber || 1}`,
    105,
    122
  );

  // Team A Logo + Name VS Team B Name + Logo
  const tAName = teamAObj?.name || "Team A";
  const tBName = teamBObj?.name || "Team B";
  drawCanvasCircleMedia(ctx, logoAImg, tAName, 130, 182, 26, "#fbbf24");
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 25px sans-serif";
  ctx.fillText(`${tAName}  VS  ${tBName}`, 170, 190);
  const vsTextWidth = ctx.measureText(`${tAName}  VS  ${tBName}`).width;
  drawCanvasCircleMedia(
    ctx,
    logoBImg,
    tBName,
    Math.min(width - 130, 170 + vsTextWidth + 42),
    182,
    26,
    "#fbbf24"
  );

  // Innings Boxes
  let yCursor = 260;
  inningsList.forEach((inn, idx) => {
    const batTeamObj = teamMap[inn.battingTeamId] || null;
    const batTeamName = batTeamObj?.name || `Innings ${idx + 1}`;
    const batLogoImg =
      inn.battingTeamId === match.teamAId
        ? logoAImg
        : inn.battingTeamId === match.teamBId
        ? logoBImg
        : null;

    const scoreStr = `${inn.runs}/${inn.wickets} (${formatOversFromBalls(
      inn.legalBalls,
      bpo
    )} Ov)`;

    roundRectPath(ctx, 70, yCursor, width - 140, 340, 24);
    ctx.fillStyle = "#020617";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1e293b";
    ctx.stroke();

    // Team Logo + Name & Total Score
    drawCanvasCircleMedia(ctx, batLogoImg, batTeamName, 125, yCursor + 46, 22, "#475569");
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 28px sans-serif";
    ctx.fillText(batTeamName, 160, yCursor + 55);

    ctx.fillStyle = "#fbbf24";
    ctx.font = "900 28px sans-serif";
    const scoreWidth = ctx.measureText(scoreStr).width;
    ctx.fillText(scoreStr, width - 105 - scoreWidth, yCursor + 55);

    ctx.strokeStyle = "#1e293b";
    ctx.beginPath();
    ctx.moveTo(105, yCursor + 80);
    ctx.lineTo(width - 105, yCursor + 80);
    ctx.stroke();

    const statsEntries = Object.entries(inn.playerStats || {});
    const topBat = statsEntries
      .filter(([, st]) => Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0)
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

    topBat.forEach(([pid, st], bIdx) => {
      const pName = playerMap[pid]?.name || pid;
      const lineY = yCursor + 130 + bIdx * 64;
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 23px sans-serif";
      ctx.fillText(`${pName}${!st.out ? "*" : ""}`, 105, lineY);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 21px monospace";
      ctx.fillText(`${st.runs} (${st.balls})`, 105, lineY + 27);
    });

    topBowl.forEach(([pid, st], wIdx) => {
      const pName = playerMap[pid]?.name || pid;
      const lineY = yCursor + 130 + wIdx * 64;
      const bowlStatStr = `${st.wickets}/${st.runsConceded} (${formatOversFromBalls(
        st.ballsBowled,
        bpo
      )})`;

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 23px sans-serif";
      const nw = ctx.measureText(pName).width;
      ctx.fillText(pName, width - 105 - nw, lineY);

      ctx.fillStyle = "#34d399";
      ctx.font = "700 21px monospace";
      const sw = ctx.measureText(bowlStatStr).width;
      ctx.fillText(bowlStatStr, width - 105 - sw, lineY + 27);
    });

    yCursor += 365;
  });

  // Winner Box with Team Logo
  roundRectPath(ctx, 70, yCursor, width - 140, 115, 22);
  ctx.fillStyle = "#064e3b";
  ctx.fill();
  drawCanvasCircleMedia(
    ctx,
    winnerImg,
    winnerTeam?.name || "W",
    130,
    yCursor + 58,
    34,
    "#6ee7b7"
  );
  ctx.fillStyle = "#6ee7b7";
  ctx.font = "900 20px sans-serif";
  ctx.fillText("WINNER", 182, yCursor + 44);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 28px sans-serif";
  ctx.fillText(winnerHeadline, 182, yCursor + 84);

  yCursor += 135;

  // Man of the Match Box with Player Photo
  roundRectPath(ctx, 70, yCursor, width - 140, 115, 22);
  ctx.fillStyle = "#3b0764";
  ctx.fill();
  drawCanvasCircleMedia(ctx, motmImg, motmName, 130, yCursor + 58, 34, "#d8b4fe");
  ctx.fillStyle = "#d8b4fe";
  ctx.font = "900 20px sans-serif";
  ctx.fillText("MAN OF THE MATCH", 182, yCursor + 44);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 28px sans-serif";
  ctx.fillText(motmName, 182, yCursor + 84);

  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `${(match.tournamentName || "Match")
    .replace(/\s+/g, "_")}_Match_${match.matchNumber || 1}_Summary.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
// === SECTION 01: SUMMARY PNG IMAGE GENERATOR (WITH TEAM LOGOS & PLAYER PHOTOS) END ===

// === SECTION 02: FULL MULTI-PAGE MATCH PDF (4 SEPARATE PAGES WITH LOGOS & PHOTOS) START ===
export function exportFullMatchReportPdf(match, teamMap = {}, playerMap = {}) {
  if (!match) return;

  const bpo = Math.max(1, Number(match.ballsPerOver || 6));
  const inningsList = Array.isArray(match.innings) ? match.innings : [];
  const teamAObj = teamMap?.[match.teamAId] || null;
  const teamBObj = teamMap?.[match.teamBId] || null;
  const tAName = teamAObj?.name || "Team A";
  const tBName = teamBObj?.name || "Team B";
  const winnerTeam = match.winnerTeamId ? teamMap?.[match.winnerTeamId] : null;
  const winnerHeadline = resolveWinnerHeadline(match, teamMap);
  const { motmName, motmPlayerObj } = resolveSavedMotm(match, playerMap);

  const activeInnIdx =
    typeof match.activeInningsIndex === "number"
      ? match.activeInningsIndex
      : Math.max(0, inningsList.length - 1);
  const activeInn = inningsList[activeInnIdx] || inningsList[0] || null;
  const activeBatTeamObj = activeInn
    ? teamMap?.[activeInn.battingTeamId] || null
    : teamAObj;
  const activeBatTeamName = activeBatTeamObj?.name || tAName;

  // --- SUB-SECTION 02A: PAGE 2 — SCORECARD (2 INNINGS WITH LOGOS & PLAYER PHOTOS) ---
  const scorecardPagesHtml = inningsList
    .slice(0, 2)
    .map((inn, idx) => {
      const batTeamObj = teamMap?.[inn.battingTeamId] || null;
      const batTeam = batTeamObj?.name || `Innings ${idx + 1}`;
      const bowlTeam = teamMap?.[inn.bowlingTeamId]?.name || "Bowling Team";
      const pStats = inn.playerStats || {};

      const batRows = Object.entries(pStats)
        .filter(
          ([, st]) =>
            Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0 || st.out
        )
        .map(([pid, st]) => {
          const plObj = playerMap?.[pid] || { name: pid };
          const pName = plObj.name || pid;
          const sr =
            Number(st.balls || 0) > 0
              ? ((Number(st.runs || 0) / Number(st.balls || 0)) * 100).toFixed(1)
              : "0.0";
          return `
            <tr>
              <td>
                <div class="entity-cell">
                  ${renderHtmlCircleAvatar(plObj, pName, 24)}
                  <div>
                    <strong>${pName}</strong><br/>
                    <small>${st.out ? st.dismissalText || "out" : "not out"}</small>
                  </div>
                </div>
              </td>
              <td class="num"><strong>${Number(st.runs || 0)}</strong></td>
              <td class="num">${Number(st.balls || 0)}</td>
              <td class="num">${Number(st.fours || 0)}</td>
              <td class="num">${Number(st.sixes || 0)}</td>
              <td class="num">${sr}</td>
            </tr>`;
        })
        .join("");

      const bowlRows = Object.entries(pStats)
        .filter(
          ([, st]) =>
            Number(st.ballsBowled || 0) > 0 || Number(st.wickets || 0) > 0
        )
        .map(([pid, st]) => {
          const plObj = playerMap?.[pid] || { name: pid };
          const pName = plObj.name || pid;
          const eco =
            Number(st.ballsBowled || 0) > 0
              ? (
                  Number(st.runsConceded || 0) /
                  (Number(st.ballsBowled || 0) / bpo)
                ).toFixed(1)
              : "0.0";
          return `
            <tr>
              <td>
                <div class="entity-cell">
                  ${renderHtmlCircleAvatar(plObj, pName, 22)}
                  <strong>${pName}</strong>
                </div>
              </td>
              <td class="num">${formatOversFromBalls(st.ballsBowled || 0, bpo)}</td>
              <td class="num">${Number(st.runsConceded || 0)}</td>
              <td class="num"><strong>${Number(st.wickets || 0)}</strong></td>
              <td class="num">${eco}</td>
            </tr>`;
        })
        .join("");

      return `
        <div class="block">
          <div class="block-head">
            <span class="entity-cell">
              ${renderHtmlCircleAvatar(batTeamObj, batTeam, 24)}
              <span>Innings ${idx + 1}: ${batTeam} (vs ${bowlTeam})</span>
            </span>
            <span>${Number(inn.runs || 0)}/${Number(
        inn.wickets || 0
      )} (${formatOversFromBalls(inn.legalBalls || 0, bpo)} Ov)</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Batsman</th>
                <th class="num">R</th>
                <th class="num">B</th>
                <th class="num">4s</th>
                <th class="num">6s</th>
                <th class="num">SR</th>
              </tr>
            </thead>
            <tbody>${
              batRows || '<tr><td colspan="6">No batting data</td></tr>'
            }</tbody>
          </table>
          <table class="sub-table">
            <thead>
              <tr>
                <th>Bowler</th>
                <th class="num">O</th>
                <th class="num">R</th>
                <th class="num">W</th>
                <th class="num">Eco</th>
              </tr>
            </thead>
            <tbody>${
              bowlRows || '<tr><td colspan="5">No bowling data</td></tr>'
            }</tbody>
          </table>
        </div>`;
    })
    .join("");

  // --- SUB-SECTION 02B: PAGE 3 — BALL-BY-BALL (2 INNINGS WITH LOGOS) ---
  const ballsPagesHtml = inningsList
    .slice(0, 2)
    .map((inn, idx) => {
      const batTeamObj = teamMap?.[inn.battingTeamId] || null;
      const batTeam = batTeamObj?.name || `Innings ${idx + 1}`;
      let runAcc = Number(inn.bonusRuns || 0);
      let wktAcc = 0;
      let legalAcc = 0;

      const ballRows = (inn.balls || [])
        .map((bl, bIdx) => {
          const imp = calculateSingleBallImpact(bl, match);
          runAcc += imp.totalRuns;
          wktAcc += imp.wicketsInc;
          legalAcc += imp.legalBallsInc;

          const bowlerName = playerMap?.[bl.bowlerId]?.name || "Bowler";
          const strikerName = playerMap?.[bl.strikerId]?.name || "Batter";
          const ovStr = formatOversFromBalls(legalAcc, bpo);

          const outcomeTag = bl.isWicket
            ? imp.isMagic
              ? "2W (Magic)"
              : `W (${bl.wicketType || "Out"})`
            : imp.extType !== "none"
            ? `${imp.extType.toUpperCase()} +${imp.effExt}${
                imp.effBat > 0 ? ` & ${imp.effBat}b` : ""
              }`
            : `${imp.effBat} run${imp.effBat === 1 ? "" : "s"}${
                imp.isDeclare ? " [Declare]" : ""
              }${imp.isMagic ? " [Magic]" : ""}`;

          return `
            <tr>
              <td>${bIdx + 1}</td>
              <td><strong>${ovStr}</strong></td>
              <td>${bowlerName}</td>
              <td>${strikerName}</td>
              <td><strong>${outcomeTag}</strong></td>
              <td class="num"><strong>${runAcc}-${wktAcc}</strong></td>
            </tr>`;
        })
        .join("");

      return `
        <div class="block">
          <div class="block-head">
            <span class="entity-cell">
              ${renderHtmlCircleAvatar(batTeamObj, batTeam, 22)}
              <span>Innings ${idx + 1} Ball-by-Ball • ${batTeam}</span>
            </span>
            <span>Total: ${Number(inn.runs || 0)}/${Number(
        inn.wickets || 0
      )} (${formatOversFromBalls(inn.legalBalls || 0, bpo)} Ov)</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Over</th>
                <th>Bowler</th>
                <th>Batsman</th>
                <th>Ball Detail</th>
                <th class="num">Score</th>
              </tr>
            </thead>
            <tbody>${
              ballRows || '<tr><td colspan="6">No balls recorded</td></tr>'
            }</tbody>
          </table>
        </div>`;
    })
    .join("");

  // --- SUB-SECTION 02C: PAGE 4 — SUMMARY (WITH LOGOS & PLAYER PHOTOS) ---
  const summaryCardsHtml = inningsList
    .slice(0, 2)
    .map((innItem, idx) => {
      const bTeamObj = teamMap?.[innItem.battingTeamId] || null;
      const bTeam = bTeamObj?.name || `Innings ${idx + 1}`;
      const innStats = innItem.playerStats || {};

      const topBat = Object.entries(innStats)
        .filter(
          ([, st]) => Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0
        )
        .sort((a, b) => Number(b[1].runs || 0) - Number(a[1].runs || 0))
        .slice(0, 3)
        .map(([pid, st]) => {
          const pl = playerMap?.[pid] || { name: pid };
          return `<li class="entity-li">${renderHtmlCircleAvatar(
            pl,
            pl.name,
            20
          )} <span><strong>${pl.name}${!st.out ? "*" : ""}</strong> — ${
            st.runs || 0
          } (${st.balls || 0})</span></li>`;
        })
        .join("");

      const topBowl = Object.entries(innStats)
        .filter(([, st]) => Number(st.ballsBowled || 0) > 0)
        .sort(
          (a, b) =>
            Number(b[1].wickets || 0) - Number(a[1].wickets || 0) ||
            Number(a[1].runsConceded || 0) - Number(b[1].runsConceded || 0)
        )
        .slice(0, 3)
        .map(([pid, st]) => {
          const pl = playerMap?.[pid] || { name: pid };
          return `<li class="entity-li">${renderHtmlCircleAvatar(
            pl,
            pl.name,
            20
          )} <span><strong>${pl.name}</strong> — ${st.wickets || 0}/${
            st.runsConceded || 0
          } (${formatOversFromBalls(st.ballsBowled || 0, bpo)})</span></li>`;
        })
        .join("");

      return `
        <div class="block">
          <div class="block-head">
            <span class="entity-cell">
              ${renderHtmlCircleAvatar(bTeamObj, bTeam, 24)}
              <span>${bTeam}</span>
            </span>
            <span>${Number(innItem.runs || 0)}/${Number(
        innItem.wickets || 0
      )} (${formatOversFromBalls(innItem.legalBalls || 0, bpo)} Ov)</span>
          </div>
          <div class="two-col">
            <div>
              <div class="col-title">Top Batting</div>
              <ul class="mini-list">${topBat || "<li>-</li>"}</ul>
            </div>
            <div>
              <div class="col-title">Top Bowling</div>
              <ul class="mini-list">${topBowl || "<li>-</li>"}</ul>
            </div>
          </div>
        </div>`;
    })
    .join("");

  const html = `
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${match.tournamentName || "Match"} - Full Report</title>
        <style>
          * { box-sizing: border-box; }
          body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 18px; }
          .page { page-break-after: always; break-after: page; }
          .page:last-child { page-break-after: auto; break-after: auto; }
          .page-tag { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #b45309; letter-spacing: 0.6px; margin-bottom: 8px; }
          .hero-card { border: 2px solid #0f172a; border-radius: 12px; padding: 18px; background: #f8fafc; }
          .tourney-title { font-size: 18px; font-weight: 900; color: #0f172a; }
          .meta-line { font-size: 12px; color: #475569; margin-top: 4px; }
          .vs-box { display: flex; justify-content: space-between; align-items: center; margin: 16px 0; padding: 12px 16px; background: #0f172a; color: #ffffff; border-radius: 10px; font-size: 16px; font-weight: 800; }
          .vs-mid { color: #fbbf24; font-size: 12px; }
          .entity-cell { display: inline-flex; align-items: center; gap: 8px; }
          .score-box { text-align: center; padding: 14px; border: 1px solid #cbd5e1; border-radius: 10px; background: #ffffff; }
          .score-big { font-size: 28px; font-weight: 900; color: #0f172a; margin-top: 6px; }
          .award-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px; }
          .award-box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; background: #ffffff; display: flex; align-items: center; gap: 10px; }
          .award-label { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #64748b; }
          .award-val { font-size: 14px; font-weight: 800; color: #047857; margin-top: 3px; }
          .block { border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; background: #ffffff; }
          .block-head { display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 13px; background: #f1f5f9; padding: 7px 10px; border-radius: 6px; margin-bottom: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          .sub-table { margin-top: 8px; }
          th, td { border-bottom: 1px solid #e2e8f0; padding: 5px 6px; text-align: left; }
          th { background: #f8fafc; font-weight: 800; }
          .num { text-align: right; }
          small { color: #64748b; }
          .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px; }
          .col-title { font-weight: 800; color: #334155; margin-bottom: 6px; }
          .mini-list { margin: 0; padding: 0; list-style: none; }
          .entity-li { display: flex; align-items: center; gap: 6px; margin-bottom: 5px; }
          @media print {
            body { padding: 0; }
            .page { page-break-after: always; break-after: page; }
            .page:last-child { page-break-after: auto; break-after: auto; }
          }
        </style>
      </head>
      <body>
        <!-- PAGE 1: MATCH MAIN SCREEN -->
        <section class="page">
          <div class="page-tag">Page 1 • Match Main Screen</div>
          <div class="hero-card">
            <div class="tourney-title">${
              match.tournamentName || "Cricket Match"
            } • Match #${match.matchNumber || 1}</div>
            <div class="meta-line">${
              [match.matchTitle, match.groupName, match.venue, match.date, match.time]
                .filter(Boolean)
                .join(" • ") || "Match Details"
            }</div>

            <div class="vs-box">
              <span class="entity-cell">
                ${renderHtmlCircleAvatar(teamAObj, tAName, 36)}
                <span>${tAName}</span>
              </span>
              <span class="vs-mid">VS</span>
              <span class="entity-cell">
                <span>${tBName}</span>
                ${renderHtmlCircleAvatar(teamBObj, tBName, 36)}
              </span>
            </div>

            <div class="score-box">
              <div class="entity-cell" style="justify-content:center;font-size:13px;font-weight:800;color:#334155;">
                ${renderHtmlCircleAvatar(activeBatTeamObj, activeBatTeamName, 26)}
                <span>${activeBatTeamName}</span>
              </div>
              <div class="score-big">${
                activeInn
                  ? `${Number(activeInn.runs || 0)}/${Number(
                      activeInn.wickets || 0
                    )}`
                  : "0/0"
              }</div>
              <div class="meta-line">Overs: <strong>${
                activeInn
                  ? formatOversFromBalls(activeInn.legalBalls || 0, bpo)
                  : "0.0"
              }</strong> / ${match.overs} • Status: <strong>${String(
    match.status || ""
  ).toUpperCase()}</strong></div>
            </div>

            <div class="award-grid">
              <div class="award-box">
                ${renderHtmlCircleAvatar(winnerTeam, winnerTeam?.name || "W", 36)}
                <div>
                  <div class="award-label">Match Result</div>
                  <div class="award-val">${winnerHeadline}</div>
                </div>
              </div>
              <div class="award-box">
                ${renderHtmlCircleAvatar(motmPlayerObj, motmName, 36)}
                <div>
                  <div class="award-label">Man of the Match</div>
                  <div class="award-val" style="color:#6d28d9;">${motmName}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- PAGE 2: SCORECARD (2 INNINGS) -->
        <section class="page">
          <div class="page-tag">Page 2 • Scorecard (2 Innings)</div>
          ${scorecardPagesHtml || '<div class="block">No innings data</div>'}
        </section>

        <!-- PAGE 3: BALL-BY-BALL (2 INNINGS) -->
        <section class="page">
          <div class="page-tag">Page 3 • Ball-by-Ball (2 Innings)</div>
          ${ballsPagesHtml || '<div class="block">No ball data</div>'}
        </section>

        <!-- PAGE 4: SUMMARY -->
        <section class="page">
          <div class="page-tag">Page 4 • Match Summary</div>
          ${summaryCardsHtml || '<div class="block">No summary data</div>'}
          <div class="award-grid">
            <div class="award-box">
              ${renderHtmlCircleAvatar(winnerTeam, winnerTeam?.name || "W", 36)}
              <div>
                <div class="award-label">Winner</div>
                <div class="award-val">${winnerHeadline}</div>
              </div>
            </div>
            <div class="award-box">
              ${renderHtmlCircleAvatar(motmPlayerObj, motmName, 36)}
              <div>
                <div class="award-label">Man of the Match</div>
                <div class="award-val" style="color:#6d28d9;">${motmName}</div>
              </div>
            </div>
          </div>
        </section>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 350);
          };
        </script>
      </body>
    </html>
  `;

  const win = window.open("", "_blank", "width=960,height=760");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}

export function printMatchScorecardPdf(match, teamMap = {}, playerMap = {}) {
  exportFullMatchReportPdf(match, teamMap, playerMap);
}
// === SECTION 02: FULL MULTI-PAGE MATCH PDF (4 SEPARATE PAGES WITH LOGOS & PHOTOS) END ===

// === SECTION 03: EXPORT MATCH BACKUP TO MULTI-SHEET EXCEL (NO EXTERNAL LIB NEEDED) START ===
function escapeXml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildWorksheetXml(sheetName, rows) {
  const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [{ Info: "No Data" }];
  const headers = Object.keys(safeRows[0]);

  const headerRowXml = `<Row>${headers
    .map(
      (h) =>
        `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`
    )
    .join("")}</Row>`;

  const dataRowsXml = safeRows
    .map((r) => {
      const cells = headers
        .map((h) => {
          const raw = r[h];
          const isNum = typeof raw === "number" && !Number.isNaN(raw);
          return `<Cell><Data ss:Type="${
            isNum ? "Number" : "String"
          }">${escapeXml(raw)}</Data></Cell>`;
        })
        .join("");
      return `<Row>${cells}</Row>`;
    })
    .join("");

  return `<Worksheet ss:Name="${escapeXml(sheetName)}"><Table>${headerRowXml}${dataRowsXml}</Table></Worksheet>`;
}

export function exportMatchToExcelBackup(match, teamMap = {}, playerMap = {}) {
  if (!match) return;
  const bpo = Math.max(1, Number(match.ballsPerOver || 6));
  const inningsList = Array.isArray(match.innings) ? match.innings : [];
  const { motmName } = resolveSavedMotm(match, playerMap);

  // Sheet 1: Match Summary
  const summaryRows = [
    {
      Tournament: match.tournamentName || "",
      MatchNo: Number(match.matchNumber || 1),
      MatchTitle: match.matchTitle || "",
      Group: match.groupName || "",
      Date: match.date || "",
      Time: match.time || "",
      Venue: match.venue || "",
      TeamA: teamMap[match.teamAId]?.name || "",
      TeamB: teamMap[match.teamBId]?.name || "",
      Overs: Number(match.overs || 0),
      BallsPerOver: bpo,
      Status: match.status || "",
      Result: resolveWinnerHeadline(match, teamMap),
      ManOfTheMatch: motmName
    }
  ];

  // Sheet 2: Batting Scorecard
  const battingRows = [];
  inningsList.forEach((inn, idx) => {
    const batTeam = teamMap[inn.battingTeamId]?.name || `Innings ${idx + 1}`;
    Object.entries(inn.playerStats || {}).forEach(([pid, st]) => {
      if (Number(st.balls || 0) > 0 || Number(st.runs || 0) > 0 || st.out) {
        const sr =
          st.balls > 0 ? Number(((st.runs / st.balls) * 100).toFixed(1)) : 0;
        battingRows.push({
          Innings: idx + 1,
          Team: batTeam,
          Batsman: playerMap[pid]?.name || pid,
          Status: st.out ? st.dismissalText || "out" : "not out",
          Runs: Number(st.runs || 0),
          Balls: Number(st.balls || 0),
          Twos: Number(st.twos || 0),
          Fours: Number(st.fours || 0),
          Sixes: Number(st.sixes || 0),
          StrikeRate: sr
        });
      }
    });
  });

  // Sheet 3: Bowling Scorecard
  const bowlingRows = [];
  inningsList.forEach((inn, idx) => {
    const bowlTeam = teamMap[inn.bowlingTeamId]?.name || `Innings ${idx + 1}`;
    Object.entries(inn.playerStats || {}).forEach(([pid, st]) => {
      if (Number(st.ballsBowled || 0) > 0 || Number(st.wickets || 0) > 0) {
        const eco =
          st.ballsBowled > 0
            ? Number((st.runsConceded / (st.ballsBowled / bpo)).toFixed(2))
            : 0;
        bowlingRows.push({
          Innings: idx + 1,
          Team: bowlTeam,
          Bowler: playerMap[pid]?.name || pid,
          Overs: formatOversFromBalls(st.ballsBowled, bpo),
          BallsBowled: Number(st.ballsBowled || 0),
          RunsConceded: Number(st.runsConceded || 0),
          Wickets: Number(st.wickets || 0),
          DotBalls: Number(st.dotBallsBowled || 0),
          Economy: eco
        });
      }
    });
  });

  // Sheet 4: Ball-by-Ball Backup
  const ballRows = [];
  inningsList.forEach((inn, idx) => {
    const batTeam = teamMap[inn.battingTeamId]?.name || `Innings ${idx + 1}`;
    let runAcc = Number(inn.bonusRuns || 0);
    let wktAcc = 0;
    let legalAcc = 0;

    (inn.balls || []).forEach((bl, bIdx) => {
      const imp = calculateSingleBallImpact(bl, match);
      runAcc += imp.totalRuns;
      wktAcc += imp.wicketsInc;
      legalAcc += imp.legalBallsInc;

      ballRows.push({
        Innings: idx + 1,
        BattingTeam: batTeam,
        BallNo: bIdx + 1,
        Over: formatOversFromBalls(legalAcc, bpo),
        Bowler: playerMap[bl.bowlerId]?.name || bl.bowlerId || "",
        Striker: playerMap[bl.strikerId]?.name || bl.strikerId || "",
        RunsBat: imp.effBat,
        ExtrasType: imp.extType,
        ExtrasRuns: imp.effExt,
        TotalBallRuns: imp.totalRuns,
        IsWicket: bl.isWicket ? "YES" : "NO",
        WicketType: bl.wicketType || "",
        IsMagicBall: imp.isMagic ? "YES" : "NO",
        ScoreAfter: `${runAcc}-${wktAcc}`
      });
    });
  });

  const workbookXml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  ${buildWorksheetXml("Match_Summary", summaryRows)}
  ${buildWorksheetXml("Batting_Scorecard", battingRows)}
  ${buildWorksheetXml("Bowling_Scorecard", bowlingRows)}
  ${buildWorksheetXml("Ball_By_Ball", ballRows)}
</Workbook>`;

  const blob = new Blob([workbookXml], {
    type: "application/vnd.ms-excel;charset=utf-8;"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(match.tournamentName || "Match")
    .replace(/\s+/g, "_")}_Match_${match.matchNumber || 1}_Backup.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
// === SECTION 03: EXPORT MATCH BACKUP TO MULTI-SHEET EXCEL (NO EXTERNAL LIB NEEDED) END ===
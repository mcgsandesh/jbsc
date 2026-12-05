// src/utils/fixtureExportHelper.js
import {
  loadImageSafe,
  drawRoundedRect,
  shareOrDownloadCanvasImage
} from "./canvasImageHelper";

function sanitizeFileName(raw, fallback = "Tournament_Fixtures") {
  return (
    String(raw || fallback)
      .replace(/[^a-zA-Z0-9\u0900-\u097F_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || fallback
  );
}

function getStatusBadgeMeta(status = "") {
  if (status === "live") {
    return { label: "LIVE", bg: "#f59e0b", fg: "#090d16" };
  }
  if (status === "completed") {
    return { label: "FINISHED", bg: "#064e3b", fg: "#34d399" };
  }
  return { label: "SCHEDULED", bg: "#1e293b", fg: "#fbbf24" };
}

function resolveTeamDisplayName(teamObj, fallbackName, defaultLabel) {
  const candidate = String(
    teamObj?.name || teamObj?.teamName || teamObj?.title || fallbackName || ""
  ).trim();
  return candidate || defaultLabel;
}

function drawTeamCircleOrLogo(ctx, team, logoImg, x, y, size) {
  drawRoundedRect(ctx, x, y, size, size, size / 2);
  ctx.fillStyle = "#020617";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#334155";
  ctx.stroke();

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, x + 4, y + 4, size - 8, size - 8, (size - 8) / 2);
    ctx.clip();
    ctx.drawImage(logoImg, x + 4, y + 4, size - 8, size - 8);
    ctx.restore();
  } else {
    ctx.fillStyle = "#fbbf24";
    ctx.font = `900 ${Math.round(size * 0.34)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      String(team?.shortName || team?.name || "TM")
        .slice(0, 2)
        .toUpperCase(),
      x + size / 2,
      y + size / 2
    );
  }
}

/**
 * स्क्रीनवर दिसणाऱ्या सामन्यांचे Squad Card सारखे स्वच्छ व आकर्षक Fixture Poster तयार करतो
 */
export async function buildTournamentFixtureCanvas({
  tournament = {},
  teams = [],
  matches = []
}) {
  const matchesList = Array.isArray(matches) ? matches : [];

  // =========================================================================
  // ORDER FOR POSTER: स्क्रीनवर शेवटचा सामना आधी दिसत असला तरी
  // शेअर इमेजमध्ये Match 1, Match 2... या चढत्या क्रमाने दिसावा म्हणून सॉर्टिंग
  // =========================================================================
  const orderedForPoster = [...matchesList].sort((a, b) => {
    const numA = Number(a?.matchNumber ?? a?.matchNo ?? 0);
    const numB = Number(b?.matchNumber ?? b?.matchNo ?? 0);
    if (numA > 0 && numB > 0 && numA !== numB) {
      return numA - numB; // Match 1 आधी, त्यानंतर Match 2, 3...
    }
    return 0;
  });

  const teamMap = Object.fromEntries((teams || []).map((t) => [t.id, t]));

  const logoCache = new Map();
  const urlsToLoad = new Set();
  if (tournament?.logoUrl) urlsToLoad.add(tournament.logoUrl);
  (teams || []).forEach((t) => {
    if (t?.logoUrl) urlsToLoad.add(t.logoUrl);
  });
  orderedForPoster.forEach((m) => {
    if (m.teamALogoUrl) urlsToLoad.add(m.teamALogoUrl);
    if (m.teamBLogoUrl) urlsToLoad.add(m.teamBLogoUrl);
  });

  for (const u of urlsToLoad) {
    const img = await loadImageSafe(u);
    logoCache.set(u, img);
  }

  const width = 1080;
  const headerHeight = 228;
  const cardGap = 16;
  const cardHeight = 136;
  const footerHeight = 72;
  const sideMargin = 48;

  const listBodyHeight =
    orderedForPoster.length > 0
      ? orderedForPoster.length * (cardHeight + cardGap) - cardGap
      : 110;

  const height = headerHeight + listBodyHeight + footerHeight + 36;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // 1. Squad Card सारखे डार्क बॅकग्राउंड व टॉप अ‍ॅक्सेंट बार
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#090d16");
  bgGrad.addColorStop(0.5, "#0f172a");
  bgGrad.addColorStop(1, "#020617");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const accentGrad = ctx.createLinearGradient(0, 0, width, 0);
  accentGrad.addColorStop(0, "#ea580c");
  accentGrad.addColorStop(0.5, "#f59e0b");
  accentGrad.addColorStop(1, "#10b981");
  ctx.fillStyle = accentGrad;
  ctx.fillRect(0, 0, width, 10);

  // 2. TOP TOURNAMENT INFO SECTION (Name, ID in brackets, Date & Meta)
  const trnLogoSize = 104;
  const trnLogoX = sideMargin;
  const trnLogoY = 44;
  const trnLogoImg = tournament?.logoUrl
    ? logoCache.get(tournament.logoUrl)
    : null;

  drawRoundedRect(ctx, trnLogoX, trnLogoY, trnLogoSize, trnLogoSize, 22);
  ctx.fillStyle = "#020617";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#334155";
  ctx.stroke();

  if (trnLogoImg) {
    ctx.save();
    drawRoundedRect(
      ctx,
      trnLogoX + 6,
      trnLogoY + 6,
      trnLogoSize - 12,
      trnLogoSize - 12,
      16
    );
    ctx.clip();
    ctx.drawImage(
      trnLogoImg,
      trnLogoX + 6,
      trnLogoY + 6,
      trnLogoSize - 12,
      trnLogoSize - 12
    );
    ctx.restore();
  } else {
    ctx.fillStyle = "#fb923c";
    ctx.font = "900 30px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TRN", trnLogoX + trnLogoSize / 2, trnLogoY + trnLogoSize / 2);
  }

  const infoX = trnLogoX + trnLogoSize + 24;
  const maxInfoW = width - infoX - sideMargin;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  ctx.fillStyle = "#f59e0b";
  ctx.font = "800 18px sans-serif";
  const clubSeason = [
    tournament?.club || tournament?.organizer || "JBSC",
    tournament?.season ? `Season ${tournament.season}` : ""
  ]
    .filter(Boolean)
    .join(" • ");
  ctx.fillText(clubSeason.toUpperCase(), infoX, 42, maxInfoW);

  // मुख्य Heading: स्पर्धेचे नाव + लहान कंसात Tournament ID
  const trnTitle = tournament?.name || "Tournament Fixtures";
  const trnIdText = tournament?.id ? ` (${tournament.id})` : "";

  ctx.font = "900 38px sans-serif";
  ctx.fillStyle = "#ffffff";
  const titleWidth = Math.min(ctx.measureText(trnTitle).width, maxInfoW - 140);
  ctx.fillText(trnTitle, infoX, 70, maxInfoW - 120);

  if (trnIdText) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 22px sans-serif";
    ctx.fillText(
      trnIdText,
      infoX + titleWidth + 10,
      82,
      Math.max(80, maxInfoW - titleWidth - 10)
    );
  }

  const tournamentDate =
    tournament?.startDate ||
    tournament?.date ||
    tournament?.tournamentDate ||
    "";
  const metaParts = [`Total Matches: ${orderedForPoster.length}`];
  if (tournamentDate) metaParts.push(`Date: ${tournamentDate}`);
  if (tournament?.format) metaParts.push(String(tournament.format).toUpperCase());
  if (tournament?.venue) metaParts.push(tournament.venue);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "700 19px sans-serif";
  ctx.fillText(metaParts.join("  •  "), infoX, 124, maxInfoW);

  // 3. SCREEN MATCHES LIST (Match 1 पासून क्रमवार कार्ड्स)
  let y = headerHeight;

  if (orderedForPoster.length === 0) {
    drawRoundedRect(ctx, sideMargin, y, width - sideMargin * 2, 100, 20);
    ctx.fillStyle = "#111827";
    ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("कोणतेही सामने उपलब्ध नाहीत.", width / 2, y + 50);
  } else {
    // क्रम लावलेला orderedForPoster वापरून Match 1 पहिल्यांदा काढला जातो
    for (let i = 0; i < orderedForPoster.length; i++) {
      const m = orderedForPoster[i];
      const matchNo = Number(m.matchNumber ?? m.matchNo ?? i + 1);

      const rawTeamA = teamMap[m.teamAId] || null;
      const rawTeamB = teamMap[m.teamBId] || null;

      const teamAName = resolveTeamDisplayName(
        rawTeamA,
        m.teamAName,
        "Team 1"
      );
      const teamBName = resolveTeamDisplayName(
        rawTeamB,
        m.teamBName,
        "Team 2"
      );

      const tA = {
        ...(rawTeamA || {}),
        name: teamAName,
        logoUrl: rawTeamA?.logoUrl || m.teamALogoUrl || ""
      };
      const tB = {
        ...(rawTeamB || {}),
        name: teamBName,
        logoUrl: rawTeamB?.logoUrl || m.teamBLogoUrl || ""
      };

      const cardW = width - sideMargin * 2;
      drawRoundedRect(ctx, sideMargin, y, cardW, cardHeight, 20);
      ctx.fillStyle = "#111827";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#1f2937";
      ctx.stroke();

      // वरची ओळ: Match #, Group/Title, Date/Time/Venue + Status Badge
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fbbf24";
      ctx.font = "900 17px sans-serif";
      const subBits = [`MATCH ${matchNo}`];
      if (m.groupName) subBits.push(m.groupName);
      if (m.matchTitle && m.matchTitle !== "Match") subBits.push(m.matchTitle);
      const dtVenue = [m.date, m.time, m.venue].filter(Boolean).join(" • ");
      if (dtVenue) subBits.push(dtVenue);
      ctx.fillText(subBits.join("  •  "), sideMargin + 20, y + 24, cardW - 180);

      const badge = getStatusBadgeMeta(m.status);
      const badgeW = 126;
      const badgeH = 26;
      const badgeX = sideMargin + cardW - badgeW - 18;
      const badgeY = y + 11;
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 13);
      ctx.fillStyle = badge.bg;
      ctx.fill();
      ctx.fillStyle = badge.fg;
      ctx.font = "900 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(badge.label, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

      // खालची ओळ: Team A (Logo + Name) --- VS --- Team B (Name + Logo)
      const rowCenterY = y + 84;
      const logoSize = 48;

      const logoA = tA.logoUrl ? logoCache.get(tA.logoUrl) : null;
      const logoB = tB.logoUrl ? logoCache.get(tB.logoUrl) : null;

      drawTeamCircleOrLogo(
        ctx,
        tA,
        logoA,
        sideMargin + 20,
        rowCenterY - logoSize / 2,
        logoSize
      );

      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 24px sans-serif";
      ctx.fillText(teamAName, sideMargin + 80, rowCenterY, 310);

      ctx.textAlign = "center";
      ctx.fillStyle = "#f59e0b";
      ctx.font = "900 20px sans-serif";
      ctx.fillText("VS", width / 2, rowCenterY);

      ctx.textAlign = "right";
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 24px sans-serif";
      ctx.fillText(teamBName, sideMargin + cardW - 80, rowCenterY, 310);

      drawTeamCircleOrLogo(
        ctx,
        tB,
        logoB,
        sideMargin + cardW - 20 - logoSize,
        rowCenterY - logoSize / 2,
        logoSize
      );

      y += cardHeight + cardGap;
    }
  }

  // 4. FOOTER
  ctx.fillStyle = "#64748b";
  ctx.font = "700 16px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `${tournament?.club || tournament?.organizer || "JBSC"} • Official Match Schedule`,
    width / 2,
    height - 38
  );

  return canvas;
}

/**
 * स्क्रीनवर दिसणारी Fixture इमेज Share (किंवा fallback Download) करतो
 */
export async function shareTournamentFixtureImage(params) {
  const canvas = await buildTournamentFixtureCanvas(params);
  const safeName = sanitizeFileName(
    params?.tournament?.name,
    "Tournament_Fixtures"
  );
  return shareOrDownloadCanvasImage(canvas, {
    fileName: `${safeName}_Fixtures.png`,
    title: `${params?.tournament?.name || "Tournament"} Fixtures`,
    text: `${params?.tournament?.name || "Tournament"} — Match Schedule`
  });
}
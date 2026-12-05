// src/utils/bonusRunsHelper.js

// #region SECTION 01: BONUS (+/-) RUNS LOG & SUMMARY NOTE BUILDER
// === SECTION 01: BONUS (+/-) RUNS LOG & SUMMARY NOTE BUILDER START ===
export function createBonusAdjustmentRecord({
  deltaRuns = 0,
  reason = "",
  overLabel = "",
  teamName = ""
} = {}) {
  const numericDelta = Number(deltaRuns || 0);
  const cleanReason = String(reason || "").trim();
  const signLabel = numericDelta >= 0 ? `+${numericDelta}` : `${numericDelta}`;
  const kindLabel = numericDelta >= 0 ? "Bonus Runs" : "Penalty Runs";

  return {
    id: `bonus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    deltaRuns: numericDelta,
    kindLabel,
    signLabel,
    reason: cleanReason || (numericDelta >= 0 ? "Bonus adjustment" : "Penalty adjustment"),
    overLabel: String(overLabel || "").trim(),
    teamName: String(teamName || "").trim(),
    createdAt: new Date().toISOString()
  };
}

export function formatBonusAdjustmentsForSummary(adjustments = []) {
  if (!Array.isArray(adjustments) || adjustments.length === 0) return "";
  return adjustments
    .map((adj) => {
      const prefix = `${adj.kindLabel} (${adj.signLabel})`;
      const meta = [
        adj.teamName,
        adj.overLabel ? `Over ${adj.overLabel}` : "",
        adj.reason ? `Reason: ${adj.reason}` : ""
      ]
        .filter(Boolean)
        .join(" • ");
      return meta ? `${prefix} — ${meta}` : prefix;
    })
    .join(" | ");
}
// === SECTION 01: BONUS (+/-) RUNS LOG & SUMMARY NOTE BUILDER END ===
// #endregion
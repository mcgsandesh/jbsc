// src/services/liveBroadcastAndBackup.js
import { formatOversFromBalls } from "./matchRulesHelper";

// #region SECTION 00: AUTO-SWITCH WEBSOCKET URL (.env DEV / PROD)
// === SECTION 00: AUTO-SWITCH WEBSOCKET URL (.env DEV / PROD) START ===
function resolveDefaultWsUrl() {
  const env =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env
      : {};

  const directOverride = String(env.VITE_LIVE_WS_URL || "").trim();
  const localUrl = String(env.VITE_LOCAL_WS_URL || "").trim();
  const prodUrl = String(env.VITE_PROD_WS_URL || "").trim();
  const isDev = Boolean(env.DEV);

  let chosenUrl = "";
  let mode = "none";

  if (directOverride) {
    chosenUrl = directOverride;
    mode = "override(VITE_LIVE_WS_URL)";
  } else if (isDev) {
    chosenUrl = localUrl || prodUrl || "";
    mode = localUrl ? "dev(VITE_LOCAL_WS_URL)" : "dev-fallback(VITE_PROD_WS_URL)";
  } else {
    chosenUrl = prodUrl || localUrl || "";
    mode = prodUrl ? "prod(VITE_PROD_WS_URL)" : "prod-fallback(VITE_LOCAL_WS_URL)";
  }

  return { chosenUrl, mode, isDev };
}

const WS_RESOLVED = resolveDefaultWsUrl();
const WS_DEFAULT_URL = WS_RESOLVED.chosenUrl;
// === SECTION 00: AUTO-SWITCH WEBSOCKET URL (.env DEV / PROD) END ===
// #endregion

// रंगीत कन्सोल लॉग हेल्पर (डिप्लोय केल्यावर किंवा लोकलवर लगेच ओळखण्यासाठी)
const WS_BADGE = {
  OK: "background:#064e3b;color:#34d399;font-weight:bold;padding:2px 6px;border-radius:4px;",
  INFO: "background:#0c4a6e;color:#38bdf8;font-weight:bold;padding:2px 6px;border-radius:4px;",
  WARN: "background:#78350f;color:#fbbf24;font-weight:bold;padding:2px 6px;border-radius:4px;",
  ERR: "background:#7f1d1d;color:#f87171;font-weight:bold;padding:2px 6px;border-radius:4px;"
};

// #region SECTION 01: RICH + COMPACT LIVE PAYLOAD BUILDER
// === SECTION 01: RICH + COMPACT LIVE PAYLOAD BUILDER (FROM LOCALSTORAGE / WS, ZERO FIREBASE READS) START ===
export function buildCompactLivePayload(
  matchObj,
  teamMap = {},
  playerMap = {},
  teamsList = [],
  playersList = []
) {
  if (!matchObj) {
    console.warn("%c[LIVE_WS][PAYLOAD_SKIP]%c matchObj null", WS_BADGE.WARN, "");
    return null;
  }

  try {
    const inningsList = Array.isArray(matchObj.innings) ? matchObj.innings : [];
    const activeIdx =
      typeof matchObj.activeInningsIndex === "number"
        ? matchObj.activeInningsIndex
        : 0;
    const currentInn = inningsList[activeIdx] || inningsList[0] || {};
    const firstInn = inningsList[0] || null;
    const bpo = Math.max(1, Number(matchObj.ballsPerOver || 6));

    const batTeam =
      teamMap?.[currentInn.battingTeamId] || teamMap?.[matchObj.teamAId] || {};
    const bowlTeam =
      teamMap?.[currentInn.bowlingTeamId] || teamMap?.[matchObj.teamBId] || {};
    const striker = playerMap?.[currentInn.strikerId] || null;
    const nonStriker = playerMap?.[currentInn.nonStrikerId] || null;
    const bowler = playerMap?.[currentInn.bowlerId] || null;

    const sStat = currentInn.playerStats?.[currentInn.strikerId] || {
      runs: 0,
      balls: 0
    };
    const nsStat = currentInn.playerStats?.[currentInn.nonStrikerId] || {
      runs: 0,
      balls: 0
    };
    const bwStat = currentInn.playerStats?.[currentInn.bowlerId] || {
      ballsBowled: 0,
      runsConceded: 0,
      wickets: 0
    };

    const recentBalls = (Array.isArray(currentInn.balls) ? currentInn.balls : [])
      .slice(-8)
      .map((bl, idx) => ({
        id: bl.id || `rb_${idx}`,
        runs: Number(bl.runs || 0),
        extrasType: bl.extrasType || "none",
        extrasRuns: Number(bl.extrasRuns || 0),
        isWicket: Boolean(bl.isWicket),
        wicketType: bl.wicketType || "",
        isMagicBall: Boolean(bl.isMagicBall),
        isDeclare: Boolean(bl.isDeclare)
      }));

    const isSecondInn =
      activeIdx >= 1 && Boolean(firstInn) && !currentInn.isSuperOver;
    const target = isSecondInn ? Number(firstInn?.runs || 0) + 1 : null;

    const fullMatchSnapshot = {
      ...matchObj,
      innings: inningsList
    };

    const payload = {
      type: "LIVE_SCORE_UPDATE",
      matchId: matchObj.id,
      tournamentId: matchObj.tournamentId || "",
      matchNumber: Number(matchObj.matchNumber || 1),
      matchLabel: matchObj.matchLabel || `Match ${matchObj.matchNumber || 1}`,
      tournamentName: matchObj.tournamentName || "",
      roundLabel:
        matchObj.roundName || matchObj.matchTitle || matchObj.groupName || "",
      status: matchObj.status || "scheduled",
      inningsNumber: activeIdx + 1,
      isSuperOver: Boolean(currentInn.isSuperOver),
      battingTeam: {
        id: batTeam.id || "",
        name: batTeam.name || "Team A",
        shortName: batTeam.shortName || "",
        logoUrl: batTeam.logoUrl || ""
      },
      bowlingTeam: {
        id: bowlTeam.id || "",
        name: bowlTeam.name || "Team B",
        shortName: bowlTeam.shortName || "",
        logoUrl: bowlTeam.logoUrl || ""
      },
      score: `${Number(currentInn.runs || 0)}-${Number(currentInn.wickets || 0)}`,
      runs: Number(currentInn.runs || 0),
      wickets: Number(currentInn.wickets || 0),
      oversFormatted: formatOversFromBalls(currentInn.legalBalls || 0, bpo),
      maxOvers: Number(matchObj.overs || 6),
      target,
      striker: striker
        ? {
            id: striker.id,
            name: striker.name,
            runs: Number(sStat.runs || 0),
            balls: Number(sStat.balls || 0)
          }
        : null,
      nonStriker: nonStriker
        ? {
            id: nonStriker.id,
            name: nonStriker.name,
            runs: Number(nsStat.runs || 0),
            balls: Number(nsStat.balls || 0)
          }
        : null,
      bowler: bowler
        ? {
            id: bowler.id,
            name: bowler.name,
            wickets: Number(bwStat.wickets || 0),
            runsConceded: Number(bwStat.runsConceded || 0),
            oversFormatted: formatOversFromBalls(bwStat.ballsBowled || 0, bpo)
          }
        : null,
      recentBalls,
      resultText: matchObj.resultText || "",
      winnerTeamId: matchObj.winnerTeamId || "",
      fullMatch: fullMatchSnapshot,
      teamMap:
        Object.keys(teamMap || {}).length > 0
          ? teamMap
          : Object.fromEntries((teamsList || []).map((t) => [t.id, t])),
      playerMap:
        Object.keys(playerMap || {}).length > 0
          ? playerMap
          : Object.fromEntries((playersList || []).map((p) => [p.id, p])),
      updatedAt: new Date().toISOString()
    };

    console.log("%c[LIVE_WS][PAYLOAD_BUILT]%c", WS_BADGE.OK, "", {
      matchId: payload.matchId,
      status: payload.status,
      score: payload.score,
      overs: payload.oversFormatted
    });
    return payload;
  } catch (err) {
    console.error("%c[LIVE_WS][PAYLOAD_ERR]%c", WS_BADGE.ERR, "", err);
    return null;
  }
}
// === SECTION 01: RICH + COMPACT LIVE PAYLOAD BUILDER (FROM LOCALSTORAGE / WS, ZERO FIREBASE READS) END ===
// #endregion

// #region SECTION 02: WEBSOCKET CLIENT MANAGER
// === SECTION 02: WEBSOCKET CLIENT MANAGER (AUTO-RECONNECT + LOCALSTORAGE SOURCE) START ===
class LiveScoreSocketClient {
  constructor(url = WS_DEFAULT_URL) {
    this.url = url;
    this.socket = null;
    this.reconnectTimer = null;
    this.listeners = new Set();
    this.lastPayloadByMatch = {};
    this.joinedRooms = new Set();
    console.log("%c[LIVE_WS][INIT]%c", WS_BADGE.INFO, "", {
      autoSwitchMode: WS_RESOLVED.mode,
      isDev: WS_RESOLVED.isDev,
      hasUrl: Boolean(this.url),
      url: this.url || "(empty - local tab/storage mode)"
    });
  }

  setUrl(nextUrl) {
    if (!nextUrl || nextUrl === this.url) return;
    console.log("%c[LIVE_WS][SET_URL]%c", WS_BADGE.INFO, "", {
      prevUrl: this.url,
      nextUrl
    });
    this.url = nextUrl;
    this.disconnect();
    this.connect();
  }

  subscribe(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  notifyListeners(data) {
    this.listeners.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error("%c[LIVE_WS][LISTENER_ERR]%c", WS_BADGE.ERR, "", e);
      }
    });
  }

  connect() {
    if (!this.url) {
      console.warn(
        "%c[LIVE_WS][NO_URL]%c WS URL रिकामी आहे — फक्त localStorage चालेल",
        WS_BADGE.WARN,
        ""
      );
      return;
    }
    if (typeof WebSocket === "undefined") return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    try {
      console.log("%c[LIVE_WS][CONNECTING]%c", WS_BADGE.INFO, "", this.url);
      this.socket = new WebSocket(this.url);

      this.socket.onopen = () => {
        console.log("%c[LIVE_WS][CONNECTED]%c", WS_BADGE.OK, "", this.url);

        Object.values(this.lastPayloadByMatch).forEach((payload) => {
          this.sendRaw({
            type: "JOIN_OR_PUBLISH_MATCH",
            matchId: payload.matchId,
            payload
          });
        });

        this.joinedRooms.forEach((mId) => {
          this.sendRaw({ type: "JOIN_LIVE_ROOM", matchId: mId });
        });

        this.sendRaw({ type: "GET_ACTIVE_MATCHES" });
      };

      this.socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          console.log(
            "%c[LIVE_WS][MSG_RECEIVED]%c",
            WS_BADGE.OK,
            "",
            parsed?.type || "RAW",
            parsed?.matchId || ""
          );

          if (parsed?.matchId) {
            const pObj = parsed.payload || parsed;
            this.lastPayloadByMatch[parsed.matchId] = pObj;
            try {
              localStorage.setItem(
                `jbsc_live_latest_${parsed.matchId}`,
                JSON.stringify(pObj)
              );
            } catch {
              // ignore storage quota
            }
          }

          if (Array.isArray(parsed?.matches)) {
            parsed.matches.forEach((mItem) => {
              const pObj = mItem?.payload || mItem;
              if (pObj?.matchId) {
                this.lastPayloadByMatch[pObj.matchId] = pObj;
                try {
                  localStorage.setItem(
                    `jbsc_live_latest_${pObj.matchId}`,
                    JSON.stringify(pObj)
                  );
                } catch {
                  // ignore
                }
              }
            });
          }

          this.notifyListeners(parsed);
        } catch (err) {
          console.warn("%c[LIVE_WS][MSG_PARSE_WARN]%c", WS_BADGE.WARN, "", err);
        }
      };

      this.socket.onclose = (ev) => {
        console.warn("%c[LIVE_WS][CLOSED]%c", WS_BADGE.WARN, "", {
          code: ev?.code,
          reason: ev?.reason || "closed",
          url: this.url
        });
        this.socket = null;
        if (this.url && !this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
          }, 2500);
        }
      };

      this.socket.onerror = (err) => {
        console.error("%c[LIVE_WS][SOCKET_ERR]%c", WS_BADGE.ERR, "", err);
      };
    } catch (err) {
      console.error("%c[LIVE_WS][CONNECT_ERR]%c", WS_BADGE.ERR, "", err);
    }
  }

  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
  }

  sendRaw(obj) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(obj));
        console.log("%c[LIVE_WS][SENT]%c", WS_BADGE.OK, "", {
          type: obj?.type,
          matchId: obj?.matchId || "ALL"
        });
        return true;
      } catch (err) {
        console.error("%c[LIVE_WS][SEND_ERR]%c", WS_BADGE.ERR, "", err);
        return false;
      }
    }
    console.warn("%c[LIVE_WS][QUEUED_NOT_OPEN]%c", WS_BADGE.WARN, "", {
      readyState: this.socket?.readyState ?? null,
      type: obj?.type,
      matchId: obj?.matchId || "ALL"
    });
    return false;
  }

  publishFromLocalMatch(matchObj, teamMap = {}, playerMap = {}) {
    const payload = buildCompactLivePayload(matchObj, teamMap, playerMap);
    if (!payload) return null;

    this.lastPayloadByMatch[payload.matchId] = payload;

    try {
      localStorage.setItem(
        `jbsc_live_latest_${payload.matchId}`,
        JSON.stringify(payload)
      );
    } catch (err) {
      console.error("%c[LIVE_WS][LOCAL_SAVE_ERR]%c", WS_BADGE.ERR, "", err);
    }

    if (this.url) {
      this.connect();
      this.sendRaw({
        type: "PUBLISH_LIVE_SCORE",
        matchId: payload.matchId,
        payload
      });
    }

    this.notifyListeners({ matchId: payload.matchId, payload });
    return payload;
  }

  joinLiveRoom(matchId) {
    if (!matchId) {
      console.warn(
        "%c[LIVE_WS][JOIN_SKIPPED]%c matchId रिकामे आहे",
        WS_BADGE.WARN,
        ""
      );
      return;
    }
    this.joinedRooms.add(matchId);
    console.log("%c[LIVE_WS][JOIN_ROOM]%c", WS_BADGE.INFO, "", {
      matchId,
      hasUrl: Boolean(this.url)
    });

    if (this.url) {
      this.connect();
      this.sendRaw({ type: "JOIN_LIVE_ROOM", matchId });
    }
    try {
      const cached = localStorage.getItem(`jbsc_live_latest_${matchId}`);
      if (cached) {
        const payload = JSON.parse(cached);
        this.notifyListeners({ matchId, payload });
      }
    } catch (err) {
      console.error("%c[LIVE_WS][JOIN_CACHE_ERR]%c", WS_BADGE.ERR, "", err);
    }
  }
}

export const liveSocket = new LiveScoreSocketClient();
// === SECTION 02: WEBSOCKET CLIENT MANAGER (AUTO-RECONNECT + LOCALSTORAGE SOURCE) END ===
// #endregion

// #region SECTION 03: CHECKPOINT SNAPSHOT & JSON BACKUP / RESTORE
// === SECTION 03: CHECKPOINT SNAPSHOT & JSON BACKUP / RESTORE (CRASH & BATTERY RECOVERY) START ===
const CHECKPOINT_STORAGE_KEY = "jbsc_score_checkpoints_v1";

export function saveMatchCheckpoint(matchObj, reason = "checkpoint") {
  if (!matchObj?.id) return null;
  try {
    const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const entry = {
      matchId: matchObj.id,
      reason,
      savedAt: new Date().toISOString(),
      snapshot: matchObj
    };
    map[matchObj.id] = entry;
    localStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(map));
    console.log("%c[CHECKPOINT][SAVED]%c", WS_BADGE.OK, "", {
      matchId: matchObj.id,
      reason
    });
    return entry;
  } catch (err) {
    console.error("%c[CHECKPOINT][SAVE_ERR]%c", WS_BADGE.ERR, "", err);
    return null;
  }
}

export function getMatchCheckpoint(matchId) {
  if (!matchId) return null;
  try {
    const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return map?.[matchId] || null;
  } catch (err) {
    console.error("%c[CHECKPOINT][READ_ERR]%c", WS_BADGE.ERR, "", err);
    return null;
  }
}

export function exportAllScoringBackupJson(payloadBundle = {}) {
  try {
    const bundle = {
      app: "JBSC_SCORING",
      exportedAt: new Date().toISOString(),
      ...payloadBundle
    };
    const jsonStr = JSON.stringify(bundle, null, 2);

    if (typeof Blob !== "undefined" && typeof document !== "undefined") {
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `jbsc-scoring-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    console.log("%c[BACKUP][EXPORTED]%c", WS_BADGE.OK, "", {
      keys: Object.keys(bundle)
    });
    return jsonStr;
  } catch (err) {
    console.error("%c[BACKUP][EXPORT_ERR]%c", WS_BADGE.ERR, "", err);
    return "";
  }
}

export async function parseBackupJsonFile(file) {
  if (!file || typeof file.text !== "function") {
    throw new Error("Invalid backup file");
  }
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid JSON structure");
  }
  return parsed;
}
// === SECTION 03: CHECKPOINT SNAPSHOT & JSON BACKUP / RESTORE (CRASH & BATTERY RECOVERY) END ===
// #endregion

// #region SECTION 04: OPTIONAL FIREBASE MILESTONE SYNC
// === SECTION 04: OPTIONAL FIREBASE MILESTONE SYNC (ONLY INNINGS END / MATCH END) START ===
export async function syncMilestoneToFirebase(
  firestoreDb,
  matchObj,
  milestone = "match_end"
) {
  if (!firestoreDb || !matchObj?.id) {
    console.warn(
      "%c[MILESTONE_FB][SKIPPED]%c missing db or matchId",
      WS_BADGE.WARN,
      ""
    );
    return { skipped: true };
  }
  if (milestone !== "first_innings_end" && milestone !== "match_end") {
    return { skipped: true, reason: "milestone_only" };
  }

  try {
    const { doc, setDoc } = await import("firebase/firestore");
    const ref = doc(firestoreDb, "completedMatches", matchObj.id);
    await setDoc(
      ref,
      {
        id: matchObj.id,
        matchNumber: Number(matchObj.matchNumber || 1),
        tournamentId: matchObj.tournamentId || "",
        tournamentName: matchObj.tournamentName || "",
        teamAId: matchObj.teamAId || "",
        teamBId: matchObj.teamBId || "",
        status: matchObj.status || "live",
        winnerTeamId: matchObj.winnerTeamId || "",
        resultText: matchObj.resultText || "",
        milestone,
        innings: matchObj.innings || [],
        syncedAt: new Date().toISOString()
      },
      { merge: true }
    );
    console.log("%c[MILESTONE_FB][SYNCED_OK]%c", WS_BADGE.OK, "", {
      matchId: matchObj.id,
      milestone
    });
    return { ok: true, milestone };
  } catch (err) {
    console.error("%c[MILESTONE_FB][ERROR]%c", WS_BADGE.ERR, "", err);
    return { ok: false, error: String(err?.message || err) };
  }
}
// === SECTION 04: OPTIONAL FIREBASE MILESTONE SYNC (ONLY INNINGS END / MATCH END) END ===
// #endregion
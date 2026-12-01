// src/services/liveBroadcastAndBackup.js
import { formatOversFromBalls } from "./matchRulesHelper";

const WS_DEFAULT_URL =
  (typeof import.meta !== "undefined" &&
    import.meta.env &&
    import.meta.env.VITE_LIVE_WS_URL) ||
  "";

// === SECTION 01: RICH + COMPACT LIVE PAYLOAD BUILDER (FROM LOCALSTORAGE / WS, ZERO FIREBASE READS) START ===
export function buildCompactLivePayload(
  matchObj,
  teamMap = {},
  playerMap = {},
  teamsList = [],
  playersList = []
) {
  console.log("[LIVE_WS_LOG][buildCompactLivePayload] start", {
    hasMatch: Boolean(matchObj),
    matchId: matchObj?.id || null,
    status: matchObj?.status || null,
    activeInningsIndex: matchObj?.activeInningsIndex
  });

  if (!matchObj) {
    console.warn("[LIVE_WS_LOG][buildCompactLivePayload] skipped - matchObj null");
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

    const batTeam = teamMap?.[currentInn.battingTeamId] || {};
    const bowlTeam = teamMap?.[currentInn.bowlingTeamId] || {};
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

    // Admin Scorecard आणि Ball-by-Ball साठी पूर्ण मॅच, इनिंग्स व खेळाडू/संघ नकाशे
    const fullMatchSnapshot = {
      ...matchObj,
      innings: inningsList
    };

    const payload = {
      type: "LIVE_SCORE_UPDATE",
      matchId: matchObj.id,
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
      // Admin सारखा Scorecard आणि Balls दाखवण्यासाठी अतिरिक्त फील्ड्स:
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

    console.log("[LIVE_WS_LOG][buildCompactLivePayload] built with fullMatch", {
      matchId: payload.matchId,
      inningsCount: inningsList.length
    });
    return payload;
  } catch (err) {
    console.error("[LIVE_WS_LOG][buildCompactLivePayload] ERROR:", err);
    return null;
  }
}
// === SECTION 01: RICH + COMPACT LIVE PAYLOAD BUILDER (FROM LOCALSTORAGE / WS, ZERO FIREBASE READS) END ===

// === SECTION 02: WEBSOCKET CLIENT MANAGER (AUTO-RECONNECT + LOCALSTORAGE SOURCE) START ===
// localStorage मधून तयार झालेला पेलोड WebSocket सर्व्हरवर पाठवतो; सर्व्हर नसल्यास शांतपणे fallback होतो
class LiveScoreSocketClient {
  constructor(url = WS_DEFAULT_URL) {
    this.url = url;
    this.socket = null;
    this.reconnectTimer = null;
    this.listeners = new Set();
    this.lastPayloadByMatch = {};
    console.log("[LIVE_WS_LOG][LiveScoreSocketClient] init", {
      hasUrl: Boolean(this.url),
      url: this.url || "(empty - local tab/storage mode)"
    });
  }

  setUrl(nextUrl) {
    console.log("[LIVE_WS_LOG][setUrl]", { prevUrl: this.url, nextUrl });
    if (!nextUrl || nextUrl === this.url) return;
    this.url = nextUrl;
    this.disconnect();
    this.connect();
  }

  subscribe(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  notifyListeners(data) {
    console.log("[LIVE_WS_LOG][notifyListeners]", {
      listenersCount: this.listeners.size,
      matchId: data?.matchId || null,
      type: data?.type || null
    });
    this.listeners.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error("[LIVE_WS_LOG][notifyListeners] listener error:", e);
      }
    });
  }

  connect() {
    if (!this.url) {
      console.log("[LIVE_WS_LOG][connect] skipped - WS URL not configured");
      return;
    }
    if (typeof WebSocket === "undefined") {
      console.error("[LIVE_WS_LOG][connect] WebSocket API unavailable");
      return;
    }
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      console.log("[LIVE_WS_LOG][connect] already open/connecting", {
        readyState: this.socket.readyState
      });
      return;
    }

    try {
      console.log("[LIVE_WS_LOG][connect] opening socket to", this.url);
      this.socket = new WebSocket(this.url);

      this.socket.onopen = () => {
        console.log("[LIVE_WS_LOG][socket.onopen] connected to", this.url);
        Object.values(this.lastPayloadByMatch).forEach((payload) => {
          this.sendRaw({
            type: "JOIN_OR_PUBLISH_MATCH",
            matchId: payload.matchId,
            payload
          });
        });
      };

      this.socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          console.log("[LIVE_WS_LOG][socket.onmessage]", parsed);
          if (parsed?.matchId) {
            this.lastPayloadByMatch[parsed.matchId] = parsed.payload || parsed;
          }
          this.notifyListeners(parsed);
        } catch (err) {
          console.warn("[LIVE_WS_LOG][socket.onmessage] non-JSON / parse warn:", err);
        }
      };

      this.socket.onclose = (ev) => {
        console.warn("[LIVE_WS_LOG][socket.onclose]", {
          code: ev?.code,
          reason: ev?.reason,
          willReconnect: Boolean(this.url)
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
        console.error("[LIVE_WS_LOG][socket.onerror]", err);
      };
    } catch (err) {
      console.error("[LIVE_WS_LOG][connect] exception:", err);
    }
  }

  disconnect() {
    console.log("[LIVE_WS_LOG][disconnect]");
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      try {
        this.socket.close();
      } catch (err) {
        console.error("[LIVE_WS_LOG][disconnect] close error:", err);
      }
      this.socket = null;
    }
  }

  sendRaw(obj) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(obj));
        console.log("[LIVE_WS_LOG][sendRaw] sent", {
          type: obj?.type,
          matchId: obj?.matchId
        });
        return true;
      } catch (err) {
        console.error("[LIVE_WS_LOG][sendRaw] send failed:", err);
        return false;
      }
    }
    console.warn("[LIVE_WS_LOG][sendRaw] socket not OPEN", {
      readyState: this.socket?.readyState ?? null,
      type: obj?.type,
      matchId: obj?.matchId
    });
    return false;
  }

  // फक्त localStorage मधील मॅच डेटावरून तयार केलेला स्कोअर WebSocket वर पाठवणे
  publishFromLocalMatch(matchObj, teamMap = {}, playerMap = {}) {
    console.log("[LIVE_WS_LOG][publishFromLocalMatch] called", {
      matchId: matchObj?.id || null
    });
    const payload = buildCompactLivePayload(matchObj, teamMap, playerMap);
    if (!payload) return null;

    this.lastPayloadByMatch[payload.matchId] = payload;

    try {
      localStorage.setItem(
        `jbsc_live_latest_${payload.matchId}`,
        JSON.stringify(payload)
      );
      console.log("[LIVE_WS_LOG][publishFromLocalMatch] saved latest local key", {
        key: `jbsc_live_latest_${payload.matchId}`,
        score: payload.score,
        overs: payload.oversFormatted
      });
    } catch (err) {
      console.error("[LIVE_WS_LOG][publishFromLocalMatch] localStorage write error:", err);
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
    console.log("[LIVE_WS_LOG][joinLiveRoom]", { matchId, hasUrl: Boolean(this.url) });
    if (!matchId) {
      console.warn("[LIVE_WS_LOG][joinLiveRoom] missing matchId");
      return;
    }
    if (this.url) {
      this.connect();
      this.sendRaw({ type: "JOIN_LIVE_ROOM", matchId });
    }
    try {
      const cached = localStorage.getItem(`jbsc_live_latest_${matchId}`);
      if (cached) {
        const payload = JSON.parse(cached);
        console.log("[LIVE_WS_LOG][joinLiveRoom] hydrated from localStorage", payload);
        this.notifyListeners({ matchId, payload });
      } else {
        console.log("[LIVE_WS_LOG][joinLiveRoom] no local cached payload yet", { matchId });
      }
    } catch (err) {
      console.error("[LIVE_WS_LOG][joinLiveRoom] localStorage read error:", err);
    }
  }
}

export const liveSocket = new LiveScoreSocketClient();
// === SECTION 02: WEBSOCKET CLIENT MANAGER (AUTO-RECONNECT + LOCALSTORAGE SOURCE) END ===

// === SECTION 03: CHECKPOINT SNAPSHOT & JSON BACKUP / RESTORE (CRASH & BATTERY RECOVERY) START ===
// बॅटरी संपल्यास किंवा ब्राउझर क्रॅश झाल्यास मॅचचा संपूर्ण डेटा सेव्ह/रिस्टोअर करण्यासाठी
const CHECKPOINT_STORAGE_KEY = "jbsc_score_checkpoints_v1";

export function saveMatchCheckpoint(matchObj, reason = "checkpoint") {
  if (!matchObj?.id) {
    console.warn("[CHECKPOINT_LOG][saveMatchCheckpoint] skipped - no matchObj.id");
    return null;
  }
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
    console.log("[CHECKPOINT_LOG][saveMatchCheckpoint] saved", {
      matchId: matchObj.id,
      reason,
      savedAt: entry.savedAt
    });
    return entry;
  } catch (err) {
    console.error("[CHECKPOINT_LOG][saveMatchCheckpoint] ERROR:", err);
    return null;
  }
}

export function getMatchCheckpoint(matchId) {
  if (!matchId) return null;
  try {
    const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const found = map?.[matchId] || null;
    console.log("[CHECKPOINT_LOG][getMatchCheckpoint]", {
      matchId,
      found: Boolean(found),
      savedAt: found?.savedAt || null
    });
    return found;
  } catch (err) {
    console.error("[CHECKPOINT_LOG][getMatchCheckpoint] ERROR:", err);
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

    console.log("[CHECKPOINT_LOG][exportAllScoringBackupJson] exported", {
      exportedAt: bundle.exportedAt,
      keys: Object.keys(bundle)
    });
    return jsonStr;
  } catch (err) {
    console.error("[CHECKPOINT_LOG][exportAllScoringBackupJson] ERROR:", err);
    return "";
  }
}

export async function parseBackupJsonFile(file) {
  if (!file || typeof file.text !== "function") {
    const err = new Error("Invalid backup file");
    console.error("[CHECKPOINT_LOG][parseBackupJsonFile] ERROR:", err);
    throw err;
  }
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid JSON structure");
    }
    console.log("[CHECKPOINT_LOG][parseBackupJsonFile] parsed ok", {
      keys: Object.keys(parsed)
    });
    return parsed;
  } catch (err) {
    console.error("[CHECKPOINT_LOG][parseBackupJsonFile] ERROR:", err);
    throw err;
  }
}
// === SECTION 03: CHECKPOINT SNAPSHOT & JSON BACKUP / RESTORE (CRASH & BATTERY RECOVERY) END ===

// === SECTION 04: OPTIONAL FIREBASE MILESTONE SYNC (ONLY INNINGS END / MATCH END) START ===
// पब्लिक युझर्ससाठी नाही—फक्त 1st Innings संपल्यावर किंवा Match संपल्यावर अंतिम/माइलस्टोन रेकॉर्डसाठी
export async function syncMilestoneToFirebase(
  firestoreDb,
  matchObj,
  milestone = "match_end"
) {
  console.log("[LIVE_WS_LOG][syncMilestoneToFirebase] called", {
    hasDb: Boolean(firestoreDb),
    matchId: matchObj?.id || null,
    milestone
  });

  if (!firestoreDb || !matchObj?.id) {
    console.warn("[LIVE_WS_LOG][syncMilestoneToFirebase] skipped - missing db or matchId");
    return { skipped: true };
  }
  if (milestone !== "first_innings_end" && milestone !== "match_end") {
    console.log("[LIVE_WS_LOG][syncMilestoneToFirebase] skipped - non-milestone", {
      milestone
    });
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
    console.log("[LIVE_WS_LOG][syncMilestoneToFirebase] synced ok", {
      matchId: matchObj.id,
      milestone
    });
    return { ok: true, milestone };
  } catch (err) {
    console.error("[LIVE_WS_LOG][syncMilestoneToFirebase] ERROR:", err);
    return { ok: false, error: String(err?.message || err) };
  }
}
// === SECTION 04: OPTIONAL FIREBASE MILESTONE SYNC (ONLY INNINGS END / MATCH END) END ===

// === SECTION 05: MINIMAL NODE + WS SERVER REFERENCE (IN-MEMORY LATEST STATE) START ===
/*
// server/liveServer.js (मोफत Node.js + ws सर्व्हर उदाहरण — पब्लिक युझर्सना थेट WS वरून लाइव्ह स्कोअर)
import { WebSocketServer } from "ws";

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });
const latestByMatch = new Map();
const roomsByMatch = new Map();

wss.on("connection", (ws) => {
  ws.joinedMatchId = "";
  console.log("[WS_SERVER] client connected");

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      console.log("[WS_SERVER] message:", msg?.type, msg?.matchId || "");

      if (msg.type === "JOIN_LIVE_ROOM" && msg.matchId) {
        ws.joinedMatchId = msg.matchId;
        if (!roomsByMatch.has(msg.matchId)) roomsByMatch.set(msg.matchId, new Set());
        roomsByMatch.get(msg.matchId).add(ws);

        const cached = latestByMatch.get(msg.matchId);
        if (cached) {
          ws.send(JSON.stringify({ type: "LIVE_SCORE_UPDATE", matchId: msg.matchId, payload: cached }));
        }
      }

      if ((msg.type === "PUBLISH_LIVE_SCORE" || msg.type === "JOIN_OR_PUBLISH_MATCH") && msg.matchId && msg.payload) {
        latestByMatch.set(msg.matchId, msg.payload);
        const set = roomsByMatch.get(msg.matchId);
        if (set) {
          const out = JSON.stringify({ type: "LIVE_SCORE_UPDATE", matchId: msg.matchId, payload: msg.payload });
          set.forEach((client) => {
            if (client.readyState === 1) client.send(out);
          });
        }
      }
    } catch (err) {
      console.error("[WS_SERVER] message parse/handle error:", err);
    }
  });

  ws.on("close", () => {
    console.log("[WS_SERVER] client disconnected", ws.joinedMatchId || "");
    if (ws.joinedMatchId && roomsByMatch.has(ws.joinedMatchId)) {
      roomsByMatch.get(ws.joinedMatchId).delete(ws);
    }
  });
});
*/
// === SECTION 05: MINIMAL NODE + WS SERVER REFERENCE (IN-MEMORY LATEST STATE) END ===
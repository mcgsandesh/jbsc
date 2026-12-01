// D:\AI\jbsc\server\liveServer.js
import http from "http";
import { WebSocketServer } from "ws";

// === SECTION 01: SERVER CONFIG & IN-MEMORY ROOM STORE START ===
const PORT = process.env.PORT || 8080;
const latestPayloadByMatch = new Map();
const clientsByMatch = new Map();
// === SECTION 01: SERVER CONFIG & IN-MEMORY ROOM STORE END ===

// === SECTION 02: HTTP HEALTH ENDPOINT START ===
const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "JBSC_LIVE_WS_SERVER",
        activeMatches: latestPayloadByMatch.size,
        timestamp: new Date().toISOString()
      })
    );
    return;
  }
  res.writeHead(404);
  res.end("Not Found");
});
// === SECTION 02: HTTP HEALTH ENDPOINT END ===

// === SECTION 03: WEBSOCKET ROOM JOIN & LIVE BROADCAST START ===
const wss = new WebSocketServer({ server });

function broadcastToRoom(matchId, payload) {
  if (!matchId || !payload) return;
  latestPayloadByMatch.set(matchId, payload);

  const roomSet = clientsByMatch.get(matchId);
  if (!roomSet || roomSet.size === 0) {
    console.log("[WS_SERVER] stored latest payload (0 viewers)", { matchId });
    return;
  }

  const outMsg = JSON.stringify({
    type: "LIVE_SCORE_UPDATE",
    matchId,
    payload
  });

  let sentCount = 0;
  roomSet.forEach((client) => {
    if (client.readyState === 1) {
      client.send(outMsg);
      sentCount += 1;
    }
  });

  console.log("[WS_SERVER] broadcasted", {
    matchId,
    sentCount,
    score: payload.score,
    overs: payload.oversFormatted
  });
}

wss.on("connection", (ws) => {
  ws.joinedMatchId = "";
  console.log("[WS_SERVER] client connected");

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      console.log("[WS_SERVER] recv:", msg?.type, msg?.matchId || "");

      if (msg.type === "JOIN_LIVE_ROOM" && msg.matchId) {
        const mId = String(msg.matchId);
        ws.joinedMatchId = mId;

        if (!clientsByMatch.has(mId)) {
          clientsByMatch.set(mId, new Set());
        }
        clientsByMatch.get(mId).add(ws);

        const cached = latestPayloadByMatch.get(mId);
        if (cached && ws.readyState === 1) {
          ws.send(
            JSON.stringify({
              type: "LIVE_SCORE_UPDATE",
              matchId: mId,
              payload: cached
            })
          );
          console.log("[WS_SERVER] sent cached snapshot", { matchId: mId });
        }
      }

      if (
        (msg.type === "PUBLISH_LIVE_SCORE" ||
          msg.type === "JOIN_OR_PUBLISH_MATCH") &&
        msg.matchId &&
        msg.payload
      ) {
        const mId = String(msg.matchId);
        if (!ws.joinedMatchId) {
          ws.joinedMatchId = mId;
          if (!clientsByMatch.has(mId)) {
            clientsByMatch.set(mId, new Set());
          }
          clientsByMatch.get(mId).add(ws);
        }
        broadcastToRoom(mId, msg.payload);
      }
    } catch (err) {
      console.error("[WS_SERVER] message error:", err);
    }
  });

  ws.on("close", () => {
    const mId = ws.joinedMatchId;
    console.log("[WS_SERVER] client disconnected", { matchId: mId || null });
    if (mId && clientsByMatch.has(mId)) {
      clientsByMatch.get(mId).delete(ws);
      if (clientsByMatch.get(mId).size === 0) {
        clientsByMatch.delete(mId);
      }
    }
  });
});
// === SECTION 03: WEBSOCKET ROOM JOIN & LIVE BROADCAST END ===

// === SECTION 04: START SERVER START ===
server.listen(PORT, () => {
  console.log(`[WS_SERVER] running on port ${PORT}`);
});
// === SECTION 04: START SERVER END ===
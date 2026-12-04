// D:\AI\jbsc\server\liveServer.js
import http from "http";
import { WebSocketServer } from "ws";

// #region SECTION 01: SERVER CONFIG & IN-MEMORY ROOM STORE
// === SECTION 01: SERVER CONFIG & IN-MEMORY ROOM STORE START ===
const PORT = process.env.PORT || 8080;
const latestPayloadByMatch = new Map();
const clientsByMatch = new Map();
// === SECTION 01: SERVER CONFIG & IN-MEMORY ROOM STORE END ===
// #endregion

// #region SECTION 02: HTTP HEALTH ENDPOINT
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
// #endregion

// #region SECTION 03: WEBSOCKET ROOM JOIN, ACTIVE LIST & LIVE BROADCAST
// === SECTION 03: WEBSOCKET ROOM JOIN & LIVE BROADCAST START ===
const wss = new WebSocketServer({ server });

function sendActiveMatchesList(ws) {
  if (!ws || ws.readyState !== 1) return;
  const list = Array.from(latestPayloadByMatch.values()).map((payload) => ({
    matchId: payload.matchId,
    payload
  }));

  ws.send(
    JSON.stringify({
      type: "ACTIVE_MATCHES_LIST",
      matches: list
    })
  );

  console.log("[WS_SERVER][ACTIVE_LIST_SENT]", {
    count: list.length,
    matchIds: list.map((x) => x.matchId)
  });
}

function broadcastToRoom(matchId, payload) {
  if (!matchId || !payload) return;
  latestPayloadByMatch.set(matchId, payload);

  const outMsg = JSON.stringify({
    type: "LIVE_SCORE_UPDATE",
    matchId,
    payload
  });

  let totalSent = 0;
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(outMsg);
      totalSent += 1;
    }
  });

  const roomSize = clientsByMatch.get(matchId)?.size || 0;
  console.log("[WS_SERVER][BROADCASTED]", {
    matchId,
    totalSent,
    roomViewers: roomSize,
    status: payload.status || "live",
    score: payload.score,
    overs: payload.oversFormatted
  });
}

wss.on("connection", (ws) => {
  ws.joinedMatchId = "";
  console.log("[WS_SERVER][CONNECTED] client connected");

  // कनेक्ट होताच आधीपासून साठवलेले अ‍ॅक्टिव्ह मॅचेस पाठवा
  sendActiveMatchesList(ws);

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      console.log("[WS_SERVER][RECV]", {
        type: msg?.type || "UNKNOWN",
        matchId: msg?.matchId || null
      });

      if (msg.type === "GET_ACTIVE_MATCHES") {
        sendActiveMatchesList(ws);
        return;
      }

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
          console.log("[WS_SERVER][CACHED_SNAPSHOT_SENT]", { matchId: mId });
        } else {
          console.log("[WS_SERVER][NO_CACHED_SNAPSHOT]", { matchId: mId });
        }
        return;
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
      console.error("[WS_SERVER][MSG_ERR]", err);
    }
  });

  ws.on("close", () => {
    const mId = ws.joinedMatchId;
    console.log("[WS_SERVER][DISCONNECTED]", { matchId: mId || null });
    if (mId && clientsByMatch.has(mId)) {
      clientsByMatch.get(mId).delete(ws);
      if (clientsByMatch.get(mId).size === 0) {
        clientsByMatch.delete(mId);
      }
    }
  });
});
// === SECTION 03: WEBSOCKET ROOM JOIN & LIVE BROADCAST END ===
// #endregion

// #region SECTION 04: START SERVER
// === SECTION 04: START SERVER START ===
server.listen(PORT, () => {
  console.log(`[WS_SERVER][STARTED] running on port ${PORT}`);
});
// === SECTION 04: START SERVER END ===
// #endregion
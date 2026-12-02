// src/components/scoring/masterManagementHelpers.js
import { db } from "../config/firebase";

export const LOCAL_PLAYERS_KEY = "jbsc_score_players_v1";
export const MASTER_PLAYERS_CACHE_KEY = "jbsc_master_players_cache_v1";
export const PAGE_SIZE = 20;

export function readMasterPlayersCache() {
  try {
    const raw = localStorage.getItem(MASTER_PLAYERS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.list)) {
      return {
        list: parsed.list,
        syncedAt: Number(parsed.syncedAt || 0)
      };
    }
  } catch {}
  return null;
}

export function writeMasterPlayersCache(list = []) {
  try {
    localStorage.setItem(
      MASTER_PLAYERS_CACHE_KEY,
      JSON.stringify({
        list: Array.isArray(list) ? list : [],
        syncedAt: Date.now()
      })
    );
  } catch (err) {
    console.warn("[MASTER_CACHE_WRITE]", err);
  }
}

export function updateLocalPlayerRecord(playerId, patch = {}) {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYERS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return null;

    let updated = null;
    const next = list.map((pl) => {
      if (!pl || pl.id !== playerId) return pl;
      const cleanEmail = String(patch.email ?? pl.email ?? "")
        .trim()
        .toLowerCase();
      updated = {
        ...pl,
        ...patch,
        email: cleanEmail,
        gmail: cleanEmail,
        linkedEmail: cleanEmail,
        updatedAt: new Date().toISOString()
      };
      return updated;
    });

    localStorage.setItem(LOCAL_PLAYERS_KEY, JSON.stringify(next));
    return updated;
  } catch (err) {
    console.warn("[MASTER_MGMT_PLAYER_UPDATE]", err);
    return null;
  }
}

export function collectAvailableClubs(
  tournaments = [],
  teams = [],
  players = []
) {
  const set = new Set(["JBSC"]);
  (tournaments || []).forEach((t) => {
    if (t?.club) set.add(String(t.club).trim());
    if (t?.clubId) set.add(String(t.clubId).trim());
  });
  (teams || []).forEach((tm) => {
    if (tm?.club) set.add(String(tm.club).trim());
    if (tm?.clubId) set.add(String(tm.clubId).trim());
  });
  (players || []).forEach((pl) => {
    if (pl?.club) set.add(String(pl.club).trim());
    if (pl?.clubId) set.add(String(pl.clubId).trim());
  });
  return Array.from(set).filter(Boolean);
}

export async function fetchAllMasterPlayersCollection() {
  if (!db) return [];
  try {
    const { collection, getDocs } = await import("firebase/firestore");
    const snap = await getDocs(collection(db, "master_players"));
    const rows = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      rows.push({
        docId: docSnap.id,
        ...d
      });
    });
    return rows;
  } catch (err) {
    console.warn("[MASTER_PLAYERS_FETCH]", err?.message || err);
    return [];
  }
}

export async function updateMasterPlayerDocDirect(docId, patch = {}) {
  if (!db || !docId) return false;
  try {
    const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
    await setDoc(
      doc(db, "master_players", docId),
      {
        ...patch,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn("[MASTER_PLAYERS_DIRECT_SAVE]", err?.message || err);
    return false;
  }
}
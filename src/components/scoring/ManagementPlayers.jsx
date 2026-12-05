// src/components/scoring/ManagementPlayers.jsx
import React, { useState, useRef } from "react";
import { Edit3, Save, X, Image as ImageIcon, Crop } from "lucide-react";
import { createPlayer } from "../../services/scoringLocalEngine";
import {
  upsertJbscMasterPlayer,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import {
  mergePlayerDataByClub,
  normalizeClubId
} from "../../services/clubAccessService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { EntityCircleBadge } from "./TeamDetailSubView";
import {
  writeMasterPlayersCache,
  updateLocalPlayerRecord,
  updateMasterPlayerDocDirect
} from "../../services/masterManagementHelpers";
import { showSuccess, showError } from "../../utils/alert";

// ============================================================================
// SECTION 01: CONSTANTS & CAREER STATS / CROP HELPERS
// ============================================================================
const DEFAULT_CROP_RECT = { x: 15, y: 10, w: 70, h: 75 };

const EMPTY_CAREER_STATS = {
  matches: 0,
  innings: 0,
  runs: 0,
  ballsFaced: 0,
  fours: 0,
  sixes: 0,
  highestScore: 0,
  strikeRate: "",
  wickets: 0,
  ballsBowled: 0,
  runsConceded: 0,
  bestBowling: "",
  mvpPoints: 0
};

function hasMeaningfulStats(obj = {}) {
  if (!obj || typeof obj !== "object") return false;
  return Boolean(
    Number(obj.matches || 0) > 0 ||
      Number(obj.runs || 0) > 0 ||
      Number(obj.wickets || 0) > 0 ||
      Number(obj.highestScore || 0) > 0 ||
      Number(obj.ballsFaced || obj.balls || 0) > 0 ||
      Number(obj.ballsBowled || 0) > 0 ||
      Number(obj.runsConceded || 0) > 0 ||
      Number(obj.fours || 0) > 0 ||
      Number(obj.sixes || 0) > 0 ||
      Number(obj.mvpPoints || 0) > 0 ||
      String(obj.bestBowling || "").trim() ||
      String(obj.strikeRate || "").trim()
  );
}

function resolvePlayerCareerStats(pl = {}, masterPlayers = []) {
  const matchedMaster = (masterPlayers || []).find((mp) => {
    if (!mp) return false;
    if (pl.masterDocId && mp.docId && pl.masterDocId === mp.docId) return true;
    if (
      pl.playerCode &&
      (mp.playerId || mp.playerCode) &&
      normalizePlayerIdCode(pl.playerCode) ===
        normalizePlayerIdCode(mp.playerId || mp.playerCode)
    ) {
      return true;
    }
    const pMob = normalizeMobile10(pl.mobile || "");
    const mMob = normalizeMobile10(mp.mobile || "");
    if (pMob && mMob && pMob === mMob) return true;
    const pName = String(pl.name || "").trim().toLowerCase();
    const mName = String(mp.fullName || mp.name || "").trim().toLowerCase();
    return Boolean(pName && mName && pName === mName);
  });

  const candidates = [
    pl?.careerStats,
    matchedMaster?.careerStats,
    pl?.stats,
    matchedMaster?.stats,
    matchedMaster
  ].filter((c) => c && typeof c === "object");

  const richSource =
    candidates.find((c) => hasMeaningfulStats(c)) ||
    pl?.careerStats ||
    matchedMaster?.careerStats ||
    pl?.stats ||
    {};

  return {
    matches: Number(richSource.matches ?? pl.matches ?? 0) || 0,
    innings: Number(richSource.innings ?? pl.innings ?? 0) || 0,
    runs: Number(richSource.runs ?? pl.runs ?? 0) || 0,
    ballsFaced:
      Number(
        richSource.ballsFaced ?? richSource.balls ?? pl.ballsFaced ?? 0
      ) || 0,
    fours: Number(richSource.fours ?? pl.fours ?? 0) || 0,
    sixes: Number(richSource.sixes ?? pl.sixes ?? 0) || 0,
    highestScore:
      Number(richSource.highestScore ?? pl.highestScore ?? 0) || 0,
    strikeRate: String(
      richSource.strikeRate ?? pl.strikeRate ?? ""
    ).trim(),
    wickets: Number(richSource.wickets ?? pl.wickets ?? 0) || 0,
    ballsBowled: Number(richSource.ballsBowled ?? pl.ballsBowled ?? 0) || 0,
    runsConceded:
      Number(richSource.runsConceded ?? pl.runsConceded ?? 0) || 0,
    bestBowling: String(
      richSource.bestBowling ?? pl.bestBowling ?? ""
    ).trim(),
    mvpPoints: Number(richSource.mvpPoints ?? pl.mvpPoints ?? 0) || 0
  };
}

export function getImageRelativeCropStyle(cropRect) {
  if (
    !cropRect ||
    typeof cropRect !== "object" ||
    cropRect.w === undefined ||
    cropRect.h === undefined
  ) {
    return undefined;
  }

  const x = Math.max(0, Math.min(90, Number(cropRect.x ?? 0)));
  const y = Math.max(0, Math.min(90, Number(cropRect.y ?? 0)));
  const w = Math.max(10, Math.min(100 - x, Number(cropRect.w ?? 100)));
  const h = Math.max(10, Math.min(100 - y, Number(cropRect.h ?? 100)));

  const scale = Math.max(100 / w, 100 / h);
  const cx = x + w / 2;
  const cy = y + h / 2;

  const translateX = (50 - cx) * scale;
  const translateY = (50 - cy) * scale;

  return {
    transform: `translate(${translateX}%, ${translateY}%) scale(${scale})`,
    transformOrigin: "center center"
  };
}

// ============================================================================
// SECTION 02: MANAGEMENT PLAYERS COMPONENT
// ============================================================================
export default function ManagementPlayers({
  players = [],
  masterPlayers = [],
  onUpdateMasterPlayersCache = null,
  startIndex = 0,
  defaultClub = "JBSC",
  onOpenPlayerProfile = null,
  onReload = null
}) {
  // --- Player Edit Form State ---
  const [editingPlayerKey, setEditingPlayerKey] = useState("");
  const [pEditName, setPEditName] = useState("");
  const [pEditCode, setPEditCode] = useState("");
  const [pEditMobile, setPEditMobile] = useState("");
  const [pEditRole, setPEditRole] = useState("All-rounder");
  const [pEditEmail, setPEditEmail] = useState("");
  const [pEditClub, setPEditClub] = useState(defaultClub || "JBSC");
  const [pEditPhotoUrl, setPEditPhotoUrl] = useState("");
  const [pEditCropRect, setPEditCropRect] = useState(DEFAULT_CROP_RECT);
  const [pEditCareerStats, setPEditCareerStats] = useState(EMPTY_CAREER_STATS);
  const [uploadingPlayerPhoto, setUploadingPlayerPhoto] = useState(false);

  // --- Image-Relative Free Crop Box State ---
  const [cropBoxOpen, setCropBoxOpen] = useState(false);
  const [draftRect, setDraftRect] = useState(DEFAULT_CROP_RECT);
  const [dragState, setDragState] = useState(null);
  const cropImgRef = useRef(null);

  const beginEditPlayer = (pl) => {
    setEditingPlayerKey(pl.rowKey);
    setPEditName(pl.name || "");
    setPEditCode(pl.playerCode || "");
    setPEditMobile(pl.mobile || "");
    setPEditRole(pl.role || "All-rounder");
    setPEditEmail(pl.email || "");
    setPEditClub(normalizeClubId(pl.club, defaultClub || "JBSC"));
    setPEditPhotoUrl(pl.photoUrl || "");
    setPEditCropRect(pl.cropRect || DEFAULT_CROP_RECT);
    setPEditCareerStats(resolvePlayerCareerStats(pl, masterPlayers));
    setCropBoxOpen(false);
  };

  const updateCareerStatField = (field, rawVal, isText = false) => {
    setPEditCareerStats((prev) => ({
      ...prev,
      [field]: isText ? rawVal : Math.max(0, Number(rawVal || 0) || 0)
    }));
  };

  const openFreeCropBox = () => {
    if (!pEditPhotoUrl.trim()) return;
    setDraftRect(pEditCropRect || DEFAULT_CROP_RECT);
    setCropBoxOpen(true);
  };

  const handlePointerDownBox = (e, mode = "move") => {
    e.stopPropagation();
    const imgEl = cropImgRef.current;
    if (!imgEl) return;
    const imgBounds = imgEl.getBoundingClientRect();
    if (!imgBounds.width || !imgBounds.height) return;

    setDragState({
      mode,
      startX: e.clientX,
      startY: e.clientY,
      imgW: imgBounds.width,
      imgH: imgBounds.height,
      initial: { ...draftRect }
    });
  };

  const handlePointerMoveBox = (e) => {
    if (!dragState) return;
    const dxPct = ((e.clientX - dragState.startX) / dragState.imgW) * 100;
    const dyPct = ((e.clientY - dragState.startY) / dragState.imgH) * 100;
    const init = dragState.initial;

    if (dragState.mode === "move") {
      const nextX = Math.max(0, Math.min(100 - init.w, init.x + dxPct));
      const nextY = Math.max(0, Math.min(100 - init.h, init.y + dyPct));
      setDraftRect({
        ...init,
        x: Math.round(nextX),
        y: Math.round(nextY)
      });
    } else if (dragState.mode === "resize-br") {
      const nextW = Math.max(15, Math.min(100 - init.x, init.w + dxPct));
      const nextH = Math.max(15, Math.min(100 - init.y, init.h + dyPct));
      setDraftRect({
        ...init,
        w: Math.round(nextW),
        h: Math.round(nextH)
      });
    }
  };

  const handlePointerUpBox = () => {
    if (dragState) setDragState(null);
  };

  const handleApplyFreeCrop = () => {
    setPEditCropRect(draftRect);
    setCropBoxOpen(false);
    showSuccess(
      "Crop Box सेट झाले",
      `X:${draftRect.x}%, Y:${draftRect.y}%, W:${draftRect.w}%, H:${draftRect.h}%`
    );
  };

  const handlePhotoFileSelected = async (file) => {
    if (!file) return;
    setUploadingPlayerPhoto(true);
    try {
      const url = await uploadToImgbb(file, {
        maxWidth: 700,
        quality: 0.85,
        namePrefix: `PL_${pEditCode || pEditName || "PLAYER"}`
      });
      setPEditPhotoUrl(url);
      setPEditCropRect(DEFAULT_CROP_RECT);
      showSuccess(
        "मूळ फोटो अपलोड",
        "मूळ फोटो अपलोड झाला; आता Free Crop Box ने हवा तो भाग निवडा."
      );
    } catch (err) {
      showError("अपलोड त्रुटी", err.message || "फोटो अपलोड करता आला नाही.");
    } finally {
      setUploadingPlayerPhoto(false);
    }
  };

  const handleSavePlayerEdit = async (pl) => {
    const cleanName = pEditName.trim();
    if (!cleanName) {
      showError("नाव आवश्यक", "खेळाडूचे नाव लिहा.");
      return;
    }

    const cleanMob = normalizeMobile10(pEditMobile);
    const cleanCode = normalizePlayerIdCode(pEditCode) || pl.playerCode || "";
    const cleanEmail = String(pEditEmail || "")
      .trim()
      .toLowerCase();
    const cleanClub = normalizeClubId(pEditClub, defaultClub || "JBSC");
    const cleanPhoto = pEditPhotoUrl.trim();

    const normalizedStats = {
      matches: Number(pEditCareerStats.matches || 0) || 0,
      innings: Number(pEditCareerStats.innings || 0) || 0,
      runs: Number(pEditCareerStats.runs || 0) || 0,
      ballsFaced: Number(pEditCareerStats.ballsFaced || 0) || 0,
      fours: Number(pEditCareerStats.fours || 0) || 0,
      sixes: Number(pEditCareerStats.sixes || 0) || 0,
      highestScore: Number(pEditCareerStats.highestScore || 0) || 0,
      strikeRate: String(pEditCareerStats.strikeRate || "").trim(),
      wickets: Number(pEditCareerStats.wickets || 0) || 0,
      ballsBowled: Number(pEditCareerStats.ballsBowled || 0) || 0,
      runsConceded: Number(pEditCareerStats.runsConceded || 0) || 0,
      bestBowling: String(pEditCareerStats.bestBowling || "").trim(),
      mvpPoints: Number(pEditCareerStats.mvpPoints || 0) || 0,
      manualOverride: true,
      updatedAt: new Date().toISOString()
    };

    const cropMeta = {
      photoUrl: cleanPhoto,
      cropRect: pEditCropRect
    };

    const mergedClubFields = mergePlayerDataByClub(pl, cleanClub, {
      role: pEditRole,
      club: cleanClub,
      careerStats: normalizedStats,
      ...cropMeta
    });

    const basePatch = {
      name: cleanName,
      playerCode: cleanCode,
      mobile: cleanMob,
      role: pEditRole,
      email: cleanEmail,
      club: cleanClub,
      clubIds: mergedClubFields.clubIds,
      clubProfiles: mergedClubFields.clubProfiles,
      careerStats: normalizedStats,
      stats: normalizedStats,
      matches: normalizedStats.matches,
      runs: normalizedStats.runs,
      wickets: normalizedStats.wickets,
      mvpPoints: normalizedStats.mvpPoints,
      ...cropMeta
    };

    if (pl.localId) {
      updateLocalPlayerRecord(pl.localId, basePatch);
    } else {
      const created = createPlayer({
        name: cleanName,
        playerCode: cleanCode,
        mobile: cleanMob,
        role: pEditRole,
        ...cropMeta
      });
      if (created?.id) {
        updateLocalPlayerRecord(created.id, basePatch);
      }
    }

    if (pl.masterDocId) {
      const patchObj = {
        fullName: cleanName,
        ...basePatch,
        playerId: cleanCode,
        gmail: cleanEmail
      };
      await updateMasterPlayerDocDirect(pl.masterDocId, patchObj);

      const nextCache = (masterPlayers || []).map((item) =>
        item.docId === pl.masterDocId ? { ...item, ...patchObj } : item
      );
      if (typeof onUpdateMasterPlayersCache === "function") {
        onUpdateMasterPlayersCache(nextCache);
      }
      writeMasterPlayersCache(nextCache);
    } else if (cleanMob.length === 10) {
      try {
        await upsertJbscMasterPlayer({
          playerId: cleanCode || undefined,
          mobile: cleanMob,
          fullName: cleanName,
          role: pEditRole,
          email: cleanEmail,
          club: cleanClub,
          clubIds: mergedClubFields.clubIds,
          clubProfiles: mergedClubFields.clubProfiles,
          careerStats: normalizedStats,
          stats: normalizedStats,
          ...cropMeta
        });
      } catch (err) {
        console.warn("[MASTER_MGMT_UPSERT_PLAYER]", err);
      }
    }

    setEditingPlayerKey("");
    if (typeof onReload === "function") onReload();
    showSuccess(
      "अपडेट झाले",
      `${cleanName} (${cleanClub}) ची माहिती व Career Stats सेव्ह झाले.`
    );
  };

  if (!players || players.length === 0) {
    return (
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-slate-400">
        निवडलेल्या Filter/Search साठी खेळाडू सापडले नाहीत.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* ====================================================================
          SECTION 03: PLAYERS LIST & INLINE EDIT FORM
         ==================================================================== */}
      {players.map((pl, idx) => {
        const isEditing = editingPlayerKey === pl.rowKey;
        const serialNo = startIndex + idx + 1;
        const cardStats = resolvePlayerCareerStats(pl, masterPlayers);

        return (
          <div
            key={pl.rowKey || serialNo}
            className="bg-slate-900 rounded-2xl p-3 border border-slate-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div
                onClick={() =>
                  typeof onOpenPlayerProfile === "function" &&
                  onOpenPlayerProfile(pl.localId || pl.playerCode || pl.name)
                }
                className="flex items-center gap-2.5 min-w-0 cursor-pointer"
              >
                <span className="text-[10px] font-bold text-slate-500 w-6 shrink-0">
                  {serialNo}.
                </span>
                <EntityCircleBadge
                  obj={pl}
                  label={pl.name}
                  sizeClass="w-10 h-10"
                  ringClass="border-amber-400/40"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-black text-white truncate hover:text-amber-300">
                      {pl.name}
                    </span>
                    {pl.inMaster && (
                      <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[9px] font-black shrink-0">
                        MASTER
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {pl.playerCode ? `${pl.playerCode} • ` : ""}
                    {pl.role} • {pl.club || "JBSC"} • {cardStats.matches}M •{" "}
                    {cardStats.runs}R • {cardStats.wickets}W
                    {cardStats.bestBowling ? ` (${cardStats.bestBowling})` : ""}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  isEditing ? setEditingPlayerKey("") : beginEditPlayer(pl)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer shrink-0"
              >
                {isEditing ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>रद्द</span>
                  </>
                ) : (
                  <>
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </>
                )}
              </button>
            </div>

            {isEditing && (
              <div className="bg-slate-950 rounded-xl p-3 border border-amber-400/35 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      नाव
                    </label>
                    <input
                      type="text"
                      value={pEditName}
                      onChange={(e) => setPEditName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Player ID / Code
                    </label>
                    <input
                      type="text"
                      value={pEditCode}
                      onChange={(e) => setPEditCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Mobile (१० अंक)
                    </label>
                    <input
                      type="tel"
                      value={pEditMobile}
                      onChange={(e) => setPEditMobile(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Role
                    </label>
                    <select
                      value={pEditRole}
                      onChange={(e) => setPEditRole(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      <option value="All-rounder">All-rounder</option>
                      <option value="Batsman">Batsman</option>
                      <option value="Bowler">Bowler</option>
                      <option value="Wicket-keeper">Wicket-keeper</option>
                      <option value="Management">Management</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-sky-300 mb-1">
                      Gmail ID
                    </label>
                    <input
                      type="email"
                      value={pEditEmail}
                      onChange={(e) => setPEditEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Club
                    </label>
                    <input
                      type="text"
                      value={pEditClub}
                      onChange={(e) => setPEditClub(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                </div>

                {/* Career Stats Manual Edit Box */}
                <div className="bg-slate-900 rounded-xl p-2.5 border border-slate-800 space-y-2">
                  <div className="text-[11px] font-black text-amber-300">
                    Career Stats Edit (Auction मध्येही दिसतील)
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-[11px]">
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Matches
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.matches}
                        onChange={(e) =>
                          updateCareerStatField("matches", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Runs
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.runs}
                        onChange={(e) =>
                          updateCareerStatField("runs", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-amber-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Highest (HS)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.highestScore}
                        onChange={(e) =>
                          updateCareerStatField("highestScore", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Strike Rate
                      </label>
                      <input
                        type="text"
                        value={pEditCareerStats.strikeRate}
                        onChange={(e) =>
                          updateCareerStatField(
                            "strikeRate",
                            e.target.value,
                            true
                          )
                        }
                        placeholder="128.5"
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Wickets
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.wickets}
                        onChange={(e) =>
                          updateCareerStatField("wickets", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-emerald-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Best Bowling
                      </label>
                      <input
                        type="text"
                        value={pEditCareerStats.bestBowling}
                        onChange={(e) =>
                          updateCareerStatField(
                            "bestBowling",
                            e.target.value,
                            true
                          )
                        }
                        placeholder="3-3"
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Balls Faced
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.ballsFaced}
                        onChange={(e) =>
                          updateCareerStatField("ballsFaced", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        4s / 6s
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        <input
                          type="number"
                          min={0}
                          value={pEditCareerStats.fours}
                          onChange={(e) =>
                            updateCareerStatField("fours", e.target.value)
                          }
                          placeholder="4s"
                          className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                        />
                        <input
                          type="number"
                          min={0}
                          value={pEditCareerStats.sixes}
                          onChange={(e) =>
                            updateCareerStatField("sixes", e.target.value)
                          }
                          placeholder="6s"
                          className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Balls Bowled
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.ballsBowled}
                        onChange={(e) =>
                          updateCareerStatField("ballsBowled", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        Runs Conceded
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.runsConceded}
                        onChange={(e) =>
                          updateCareerStatField("runsConceded", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-400 mb-0.5">
                        MVP Points
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pEditCareerStats.mvpPoints}
                        onChange={(e) =>
                          updateCareerStatField("mvpPoints", e.target.value)
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-purple-300 font-mono"
                      />
                    </div>
                  </div>
                </div>

                {pEditPhotoUrl && (
                  <div className="bg-slate-900 rounded-xl p-2.5 border border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-amber-400/70 bg-slate-950 shrink-0">
                        <img
                          src={pEditPhotoUrl}
                          alt={pEditName || "Preview"}
                          style={getImageRelativeCropStyle(pEditCropRect)}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="text-[10px] text-slate-300 space-y-0.5 truncate">
                        <div className="font-black text-amber-300">
                          Crop Box: X {pEditCropRect?.x ?? 0}% • Y{" "}
                          {pEditCropRect?.y ?? 0}%
                        </div>
                        <div className="text-slate-400 font-mono">
                          W: {pEditCropRect?.w ?? 100}% • H:{" "}
                          {pEditCropRect?.h ?? 100}%
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={openFreeCropBox}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border border-amber-400/40 text-xs font-black cursor-pointer shrink-0"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>Free Crop Box</span>
                    </button>
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Photo URL
                    </label>
                    <input
                      type="text"
                      value={pEditPhotoUrl}
                      onChange={(e) => setPEditPhotoUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer text-xs">
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {uploadingPlayerPhoto ? "Uploading..." : "Photo Upload"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPlayerPhoto}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          handlePhotoFileSelected(file);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleSavePlayerEdit(pl)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer text-xs"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>Save Player</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* ====================================================================
          SECTION 04: IMAGE-BOUNDED FREE CROP BOX MODAL
         ==================================================================== */}
      {cropBoxOpen && pEditPhotoUrl && (
        <div
          onPointerMove={handlePointerMoveBox}
          onPointerUp={handlePointerUpBox}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 select-none"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-4 space-y-3 text-xs text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="inline-flex items-center gap-1.5 font-black text-sm text-amber-300">
                <Crop className="w-4 h-4" />
                <span>Free Crop Box ({pEditName || "Player"})</span>
              </span>
              <button
                type="button"
                onClick={() => setCropBoxOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold cursor-pointer"
              >
                रद्द
              </button>
            </div>

            <div className="w-full h-64 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center overflow-hidden p-2">
              <div className="relative inline-block max-w-full max-h-full">
                <img
                  ref={cropImgRef}
                  src={pEditPhotoUrl}
                  alt="Free crop source"
                  draggable={false}
                  className="max-w-full max-h-60 object-contain block pointer-events-none"
                />

                <div
                  onPointerDown={(e) => handlePointerDownBox(e, "move")}
                  style={{
                    left: `${draftRect.x}%`,
                    top: `${draftRect.y}%`,
                    width: `${draftRect.w}%`,
                    height: `${draftRect.h}%`
                  }}
                  className="absolute border-2 border-amber-400 bg-amber-400/15 cursor-move shadow-[0_0_0_9999px_rgba(2,6,23,0.55)]"
                >
                  <div
                    onPointerDown={(e) => handlePointerDownBox(e, "resize-br")}
                    title="Resize Box"
                    className="w-4 h-4 rounded-xs bg-amber-400 border border-slate-950 absolute -right-1.5 -bottom-1.5 cursor-nwse-resize"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] text-slate-300 font-mono bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
              <span>
                X: {draftRect.x}% • Y: {draftRect.y}%
              </span>
              <span>
                W: {draftRect.w}% • H: {draftRect.h}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDraftRect(DEFAULT_CROP_RECT)}
                className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black cursor-pointer"
              >
                Reset Box
              </button>
              <button
                type="button"
                onClick={handleApplyFreeCrop}
                className="py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                Apply Crop
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
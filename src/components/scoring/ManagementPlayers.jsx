// src/components/scoring/ManagementPlayers.jsx
import React, { useState } from "react";
import { Edit3, Save, X, Image as ImageIcon } from "lucide-react";
import { createPlayer } from "../../services/scoringLocalEngine";
import {
  upsertJbscMasterPlayer,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import { mergePlayerDataByClub, normalizeClubId } from "../../services/clubAccessService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { EntityCircleBadge } from "./TeamDetailSubView";
import {
  writeMasterPlayersCache,
  updateLocalPlayerRecord,
  updateMasterPlayerDocDirect
} from "../../services/masterManagementHelpers";
import { showSuccess, showError } from "../../utils/alert";

// खेळाडू यादी, Club-wise डेटा मर्ज व Photo Zoom/Crop एडिटर कॉम्पोनंट
export default function ManagementPlayers({
  players = [],
  masterPlayers = [],
  onUpdateMasterPlayersCache = null,
  startIndex = 0,
  defaultClub = "JBSC",
  onOpenPlayerProfile = null,
  onRequestCrop = null,
  onReload = null
}) {
  const [editingPlayerKey, setEditingPlayerKey] = useState("");
  const [pEditName, setPEditName] = useState("");
  const [pEditCode, setPEditCode] = useState("");
  const [pEditMobile, setPEditMobile] = useState("");
  const [pEditRole, setPEditRole] = useState("All-rounder");
  const [pEditEmail, setPEditEmail] = useState("");
  const [pEditClub, setPEditClub] = useState(defaultClub || "JBSC");
  const [pEditPhotoUrl, setPEditPhotoUrl] = useState("");
  const [pEditPhotoZoom, setPEditPhotoZoom] = useState(1);
  const [pEditPhotoX, setPEditPhotoX] = useState(0);
  const [pEditPhotoY, setPEditPhotoY] = useState(0);
  const [uploadingPlayerPhoto, setUploadingPlayerPhoto] = useState(false);

  // खेळाडूचे तपशील एडिट फॉर्ममध्ये भरते
  const beginEditPlayer = (pl) => {
    setEditingPlayerKey(pl.rowKey);
    setPEditName(pl.name || "");
    setPEditCode(pl.playerCode || "");
    setPEditMobile(pl.mobile || "");
    setPEditRole(pl.role || "All-rounder");
    setPEditEmail(pl.email || "");
    setPEditClub(normalizeClubId(pl.club, defaultClub || "JBSC"));
    setPEditPhotoUrl(pl.photoUrl || "");
    setPEditPhotoZoom(Number(pl.photoZoom ?? 1));
    setPEditPhotoX(Number(pl.photoX ?? 0));
    setPEditPhotoY(Number(pl.photoY ?? 0));
  };

  // क्रॉप केलेला खेळाडूचा फोटो ImgBB वर अपलोड करते
  const handlePhotoFileSelected = async (file) => {
    if (!file) return;
    if (typeof onRequestCrop === "function") {
      onRequestCrop(file, async (croppedFile) => {
        if (!croppedFile) return;
        setUploadingPlayerPhoto(true);
        try {
          const url = await uploadToImgbb(croppedFile, {
            maxWidth: 400,
            quality: 0.82,
            namePrefix: `PL_${pEditCode || pEditName || "PLAYER"}`
          });
          setPEditPhotoUrl(url);
          setPEditPhotoZoom(1);
          setPEditPhotoX(0);
          setPEditPhotoY(0);
          showSuccess("फोटो अपलोड", "क्रॉप केलेला फोटो अपलोड झाला.");
        } catch (err) {
          showError("अपलोड त्रुटी", err.message || "फोटो अपलोड करता आला नाही.");
        } finally {
          setUploadingPlayerPhoto(false);
        }
      });
    }
  };

  // खेळाडूचे बदल सेव्ह करते (२ ID न बनवता clubId नुसार डेटा मर्ज करून)
  const handleSavePlayerEdit = async (pl) => {
    const cleanName = pEditName.trim();
    if (!cleanName) {
      showError("नाव आवश्यक", "खेळाडूचे नाव लिहा.");
      return;
    }

    const cleanMob = normalizeMobile10(pEditMobile);
    const cleanCode = normalizePlayerIdCode(pEditCode) || pl.playerCode || "";
    const cleanEmail = String(pEditEmail || "").trim().toLowerCase();
    const cleanClub = normalizeClubId(pEditClub, defaultClub || "JBSC");
    const cleanPhoto = pEditPhotoUrl.trim();
    const photoMeta = {
      photoUrl: cleanPhoto,
      photoZoom: Number(pEditPhotoZoom || 1),
      photoX: Number(pEditPhotoX || 0),
      photoY: Number(pEditPhotoY || 0)
    };

    const mergedClubFields = mergePlayerDataByClub(pl, cleanClub, {
      role: pEditRole,
      club: cleanClub,
      ...photoMeta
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
      ...photoMeta
    };

    if (pl.localId) {
      updateLocalPlayerRecord(pl.localId, basePatch);
    } else {
      const created = createPlayer({
        name: cleanName,
        playerCode: cleanCode,
        mobile: cleanMob,
        role: pEditRole,
        ...photoMeta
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
          ...photoMeta
        });
      } catch (err) {
        console.warn("[MASTER_MGMT_UPSERT_PLAYER]", err);
      }
    }

    setEditingPlayerKey("");
    if (typeof onReload === "function") onReload();
    showSuccess("अपडेट झाले", `${cleanName} (${cleanClub}) ची माहिती सेव्ह झाली.`);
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
      {players.map((pl, idx) => {
        const isEditing = editingPlayerKey === pl.rowKey;
        const serialNo = startIndex + idx + 1;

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
                    {pl.role} • {pl.club || "JBSC"}
                    {pl.mobile ? ` • ${pl.mobile}` : ""}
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

                {pEditPhotoUrl && (
                  <div className="bg-slate-900 rounded-xl p-2.5 border border-slate-800 flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-amber-400/70 bg-slate-950 shrink-0">
                      <img
                        src={pEditPhotoUrl}
                        alt={pEditName || "Preview"}
                        style={{
                          transform: `translate(${pEditPhotoX * 0.4}%, ${
                            pEditPhotoY * 0.4
                          }%) scale(${pEditPhotoZoom})`,
                          transformOrigin: "center center"
                        }}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 space-y-1 text-[10px]">
                      <div className="flex justify-between text-slate-300 font-bold">
                        <span>Zoom: {Number(pEditPhotoZoom).toFixed(2)}x</span>
                        <span>
                          X: {pEditPhotoX}% • Y: {pEditPhotoY}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="2.5"
                        step="0.05"
                        value={pEditPhotoZoom}
                        onChange={(e) => setPEditPhotoZoom(Number(e.target.value))}
                        className="w-full accent-amber-400 cursor-pointer"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="range"
                          min="-60"
                          max="60"
                          step="2"
                          value={pEditPhotoX}
                          onChange={(e) => setPEditPhotoX(Number(e.target.value))}
                          className="w-full accent-sky-400 cursor-pointer"
                        />
                        <input
                          type="range"
                          min="-60"
                          max="60"
                          step="2"
                          value={pEditPhotoY}
                          onChange={(e) => setPEditPhotoY(Number(e.target.value))}
                          className="w-full accent-emerald-400 cursor-pointer"
                        />
                      </div>
                    </div>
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
                        {uploadingPlayerPhoto ? "Uploading..." : "Photo & Crop"}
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
    </div>
  );
}
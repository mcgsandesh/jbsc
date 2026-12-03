// src/components/scoring/ManagementTeams.jsx
import React, { useState } from "react";
import { Edit3, Save, X, Image as ImageIcon } from "lucide-react";
import { deleteTeam } from "../../services/scoringLocalEngine";
import {
  findDuplicateTeamInClub,
  upsertClubMasterTeam,
  normalizeClubId
} from "../../services/teamMasterService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { EntityCircleBadge } from "./TeamDetailSubView";
import { showSuccess, showError } from "../../utils/alert";

// #region SECTION 01: COMPONENT STATE, LOGO UPLOAD & TEAM EDIT HANDLERS
// === SECTION 01: COMPONENT STATE, LOGO UPLOAD & TEAM EDIT HANDLERS START ===
// Club-wise Teams यादी, Inline Edit व Logo Crop कॉम्पोनंट
export default function ManagementTeams({
  teams = [],
  startIndex = 0,
  defaultClub = "",
  onRequestCrop = null,
  onReload = null
}) {
  const [editingTeamId, setEditingTeamId] = useState("");
  const [tEditName, setTEditName] = useState("");
  const [tEditShortName, setTEditShortName] = useState("");
  const [tEditPlace, setTEditPlace] = useState("");
  const [tEditClub, setTEditClub] = useState(defaultClub || "");
  const [tEditSlogan, setTEditSlogan] = useState("");
  const [tEditLogoUrl, setTEditLogoUrl] = useState("");
  const [uploadingTeamLogo, setUploadingTeamLogo] = useState(false);

  // संघाचे तपशील एडिट फॉर्ममध्ये भरते (कोणताही हार्डकोड केलेला डिफॉल्ट क्लब नाही)
  const beginEditTeam = (tm) => {
    setEditingTeamId(tm.id);
    setTEditName(tm.name || "");
    setTEditShortName(tm.shortName || "");
    setTEditPlace(tm.place || "");
    setTEditClub(normalizeClubId(tm.club || tm.clubId, defaultClub || ""));
    setTEditSlogan(tm.slogan || "");
    setTEditLogoUrl(tm.logoUrl || "");
  };

  // क्रॉप केलेला संघाचा लोगो ImgBB वर अपलोड करते
  const handleLogoFileSelected = async (file) => {
    if (!file) return;
    if (typeof onRequestCrop === "function") {
      onRequestCrop(file, async (croppedFile) => {
        if (!croppedFile) return;
        setUploadingTeamLogo(true);
        try {
          const url = await uploadToImgbb(croppedFile, {
            maxWidth: 400,
            quality: 0.82,
            namePrefix: `LOGO_${tEditShortName || tEditName || "TEAM"}`
          });
          setTEditLogoUrl(url);
          showSuccess("लोगो अपलोड", "क्रॉप केलेला लोगो अपलोड झाला.");
        } catch (err) {
          showError("अपलोड त्रुटी", err.message || "लोगो अपलोड करता आला नाही.");
        } finally {
          setUploadingTeamLogo(false);
        }
      });
    }
  };

  // संघाचे बदल Club Master मध्ये सेव्ह करते (त्याच क्लबमध्ये डुप्लिकेट नावासह)
  const handleSaveTeamEdit = async (teamId) => {
    const cleanName = tEditName.trim();
    if (!cleanName) {
      showError("नाव आवश्यक", "संघाचे नाव लिहा.");
      return;
    }

    const targetClub = normalizeClubId(tEditClub, defaultClub || "");
    const dup = findDuplicateTeamInClub(targetClub, cleanName, teamId);
    if (dup) {
      showError(
        "डुप्लिकेट संघ नाव",
        `"${targetClub || "क्लब"}" मध्ये "${cleanName}" हा संघ आधीच अस्तित्वात आहे.`
      );
      return;
    }

    await upsertClubMasterTeam(
      targetClub,
      {
        id: teamId,
        name: cleanName,
        shortName: tEditShortName.trim().toUpperCase(),
        place: tEditPlace.trim(),
        club: targetClub,
        clubId: targetClub,
        slogan: tEditSlogan.trim(),
        logoUrl: tEditLogoUrl.trim()
      },
      { source: "master_edit", preventDuplicateInClub: true, syncFirestore: true }
    );

    setEditingTeamId("");
    if (typeof onReload === "function") onReload();
    showSuccess("संघ अपडेट झाला", `${cleanName} सेव्ह झाला.`);
  };
  // === SECTION 01: COMPONENT STATE, LOGO UPLOAD & TEAM EDIT HANDLERS END ===
  // #endregion

  // #region SECTION 02: EMPTY STATE & TEAMS LIST RENDER
  // === SECTION 02: EMPTY STATE & TEAMS LIST RENDER START ===
  if (!teams || teams.length === 0) {
    return (
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-slate-400">
        निवडलेल्या Filter/Search साठी संघ सापडले नाहीत.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {teams.map((tm, idx) => {
        const isEditing = editingTeamId === tm.id;
        const serialNo = startIndex + idx + 1;
        const teamClubLabel = String(tm.club || tm.clubId || "").trim();

        return (
          <div
            key={tm.id}
            className="bg-slate-900 rounded-2xl p-3 border border-slate-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[10px] font-bold text-slate-500 w-6 shrink-0">
                  {serialNo}.
                </span>
                <EntityCircleBadge
                  obj={tm}
                  label={tm.name}
                  sizeClass="w-10 h-10"
                  ringClass="border-amber-400/40"
                />
                <div className="min-w-0">
                  <div className="font-black text-white truncate">{tm.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {tm.shortName || tm.teamCode}
                    {tm.place ? ` • ${tm.place}` : ""}
                    {teamClubLabel ? ` • ${teamClubLabel}` : ""}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    isEditing ? setEditingTeamId("") : beginEditTeam(tm)
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer"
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

                <button
                  type="button"
                  onClick={() => {
                    deleteTeam(tm.id);
                    if (typeof onReload === "function") onReload();
                    showSuccess("संघ हटवला", `${tm.name} हटवला गेला.`);
                  }}
                  className="px-2 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-black cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>

            {isEditing && (
              <div className="bg-slate-950 rounded-xl p-3 border border-amber-400/35 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Team Name
                    </label>
                    <input
                      type="text"
                      value={tEditName}
                      onChange={(e) => setTEditName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Short Name
                    </label>
                    <input
                      type="text"
                      value={tEditShortName}
                      onChange={(e) =>
                        setTEditShortName(e.target.value.toUpperCase())
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Club (उदा. JBSC-C101)
                    </label>
                    <input
                      type="text"
                      value={tEditClub}
                      onChange={(e) => setTEditClub(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Place
                    </label>
                    <input
                      type="text"
                      value={tEditPlace}
                      onChange={(e) => setTEditPlace(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Slogan
                    </label>
                    <input
                      type="text"
                      value={tEditSlogan}
                      onChange={(e) => setTEditSlogan(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Logo URL
                    </label>
                    <input
                      type="text"
                      value={tEditLogoUrl}
                      onChange={(e) => setTEditLogoUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer text-xs">
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {uploadingTeamLogo ? "Uploading..." : "Logo & Crop"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingTeamLogo}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          handleLogoFileSelected(file);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleSaveTeamEdit(tm.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer text-xs"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>Save Team</span>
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
// === SECTION 02: EMPTY STATE & TEAMS LIST RENDER END ===
// #endregion
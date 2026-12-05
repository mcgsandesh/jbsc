// src/components/scoring/CreateTeamSubView.jsx
import React, { useState, useEffect } from "react";
import { ArrowLeft, CheckCircle2, Shield, Image as ImageIcon } from "lucide-react";
import { addTeamToTournament } from "../../services/scoringLocalEngine";
import {
  upsertClubMasterTeam,
  normalizeClubId
} from "../../services/teamMasterService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { showSuccess, showError } from "../../utils/alert";

function deriveShortName(fullName = "") {
  const words = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 4)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export default function CreateTeamSubView({
  activeTournament,
  effectiveTournamentClubId = "",
  clubs = [],
  onBack,
  onTeamCreated
}) {
  const [newTeamName, setNewTeamName] = useState("");
  const [newShortName, setNewShortName] = useState("");
  const [shortNameTouched, setShortNameTouched] = useState(false);
  const [newTeamPlace, setNewTeamPlace] = useState("");
  const [newTeamLogo, setNewTeamLogo] = useState("");
  const [newTeamClub, setNewTeamClub] = useState(effectiveTournamentClubId);
  const [newTeamSlogan, setNewTeamSlogan] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingTeam, setSavingTeam] = useState(false);
  const [autoAddCreatedTeam, setAutoAddCreatedTeam] = useState(true);

  useEffect(() => {
    if (effectiveTournamentClubId) {
      setNewTeamClub(effectiveTournamentClubId);
    }
  }, [effectiveTournamentClubId]);

  const handleTeamNameChange = (val) => {
    setNewTeamName(val);
    if (!shortNameTouched) {
      setNewShortName(deriveShortName(val));
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const prefix = `LOGO_${newShortName || newTeamName || "TEAM"}`;
      const url = await uploadToImgbb(file, {
        maxWidth: 400,
        quality: 0.78,
        namePrefix: prefix
      });
      setNewTeamLogo(url);
      showSuccess("लोगो अपलोड", "टीम लोगो कॉम्प्रेस होऊन सेव्ह झाला.");
    } catch (err) {
      console.error(err);
      showError("अपलोड त्रुटी", err.message || "लोगो अपलोड करता आला नाही.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCreateTeamSubmit = async (e) => {
    e.preventDefault();
    if (!newTeamName.trim()) {
      showError("संघाचे नाव आवश्यक", "कृपया Team Name लिहा.");
      return;
    }

    const finalShort =
      newShortName.trim().toUpperCase() || deriveShortName(newTeamName);
    const resolvedClub = normalizeClubId(
      effectiveTournamentClubId || newTeamClub.trim(),
      ""
    );

    setSavingTeam(true);
    try {
      const res = await upsertClubMasterTeam(
        resolvedClub,
        {
          name: newTeamName.trim(),
          shortName: finalShort,
          place: newTeamPlace.trim(),
          logoUrl: newTeamLogo.trim(),
          club: resolvedClub,
          clubId: resolvedClub,
          slogan: newTeamSlogan.trim()
        },
        {
          source: "tournament_create_team",
          preventDuplicateInClub: true,
          syncFirestore: true
        }
      );

      if (!res?.ok && res?.reason === "DUPLICATE_IN_CLUB") {
        showError(
          "डुप्लिकेट संघ नाव",
          `"${resolvedClub || "क्लब"}" मध्ये "${newTeamName.trim()}" हा संघ आधीच आहे.`
        );
        return;
      }

      const created = res?.team;
      if (autoAddCreatedTeam && activeTournament && created?.id) {
        addTeamToTournament(activeTournament.id, created.id);
      }

      showSuccess(
        "नवीन संघ तयार",
        `"${created?.name || newTeamName.trim()}" (${created?.id || ""}) ${
          resolvedClub ? `[${resolvedClub}] ` : ""
        }Master मध्ये सेव्ह झाला.`
      );

      if (typeof onTeamCreated === "function") {
        await onTeamCreated(created, resolvedClub, autoAddCreatedTeam);
      }
    } finally {
      setSavingTeam(false);
    }
  };

  return (
    <div className="space-y-3.5 text-white">
      <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <Shield className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-black truncate">
            नवीन संघ तयार करा
          </h2>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>मागे</span>
        </button>
      </div>

      <form
        onSubmit={handleCreateTeamSubmit}
        className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Team Name *
            </label>
            <input
              type="text"
              value={newTeamName}
              onChange={(e) => handleTeamNameChange(e.target.value)}
              placeholder="उदा. Mumbai Indians / Lohgad Lions"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Short Name (उदा. MI)
            </label>
            <input
              type="text"
              maxLength={6}
              value={newShortName}
              onChange={(e) => {
                setShortNameTouched(true);
                setNewShortName(e.target.value.toUpperCase());
              }}
              placeholder="MI"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm font-mono font-bold uppercase text-amber-300"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Place (ठिकाण)
            </label>
            <input
              type="text"
              value={newTeamPlace}
              onChange={(e) => setNewTeamPlace(e.target.value)}
              placeholder="उदा. Mumbai / Pune"
              className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Club (Tournament Club ID)
            </label>
            {effectiveTournamentClubId ? (
              <div className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-amber-400/35 text-xs font-mono font-bold text-amber-300 truncate">
                {effectiveTournamentClubId}
              </div>
            ) : (
              <>
                <input
                  type="text"
                  list="tournament-team-clubs"
                  value={newTeamClub}
                  onChange={(e) => setNewTeamClub(e.target.value)}
                  placeholder="Club ID निवडा किंवा टाका"
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <datalist id="tournament-team-clubs">
                  {(clubs || []).map((c) => (
                    <option key={c.id || c.name} value={c.id || c.name}>
                      {c.name || c.id}
                    </option>
                  ))}
                </datalist>
              </>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1">
            Slogan / Tagline (पर्यायी)
          </label>
          <input
            type="text"
            value={newTeamSlogan}
            onChange={(e) => setNewTeamSlogan(e.target.value)}
            placeholder="उदा. खेळ जिद्दीचा • Play Bold"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
          />
        </div>

        <div className="bg-slate-950/80 p-3 rounded-2xl border border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {newTeamLogo ? (
              <img
                src={newTeamLogo}
                alt="Logo preview"
                className="w-12 h-12 rounded-full object-contain bg-black border border-slate-700 p-1 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-300 font-black text-xs shrink-0">
                {newShortName || "TM"}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-200 truncate">
                Team Logo (Round Preview)
              </div>
              <div className="text-[10px] text-slate-400">
                ऑटो कॉम्प्रेस होऊन अपलोड होईल
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-black cursor-pointer shrink-0">
            <ImageIcon className="w-3.5 h-3.5" />
            <span>
              {uploadingLogo
                ? "अपलोड..."
                : newTeamLogo
                ? "फोटो बदला"
                : "लोगो निवडा"}
            </span>
            <input
              type="file"
              accept="image/*"
              disabled={uploadingLogo}
              onChange={handleLogoUpload}
              className="hidden"
            />
          </label>
        </div>

        {activeTournament && (
          <label className="flex items-center gap-2 text-xs font-bold text-slate-200 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAddCreatedTeam}
              onChange={(e) => setAutoAddCreatedTeam(e.target.checked)}
              className="w-4 h-4 accent-amber-400"
            />
            <span className="truncate">
              लगेच &ldquo;{activeTournament.name}&rdquo; मध्ये जोडा
            </span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
          >
            रद्द करा
          </button>
          <button
            type="submit"
            disabled={uploadingLogo || savingTeam}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{savingTeam ? "सेव्ह होत आहे..." : "संघ सेव्ह करा"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
// src/components/scoring/CreatePlayerSubView.jsx
import React, { useState } from "react";
import { ArrowLeft, CheckCircle2, UserPlus } from "lucide-react";
import { createPlayer, addPlayerToTeam } from "../../services/scoringLocalEngine";
import {
  lookupJbscPlayerByMobile,
  upsertJbscMasterPlayer,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import { showSuccess, showError } from "../../utils/alert";

export default function CreatePlayerSubView({
  currentTeam = null,
  initialName = "",
  onBack,
  onPlayerCreated
}) {
  const [newPlayerCodeInput, setNewPlayerCodeInput] = useState("");
  const [newPlayerName, setNewPlayerName] = useState(initialName || "");
  const [newPlayerMobile, setNewPlayerMobile] = useState("");
  const [newPlayerRole, setNewPlayerRole] = useState("All-rounder");
  const [newPlayerLineStatus, setNewPlayerLineStatus] = useState("playing");
  const [savingPlayer, setSavingPlayer] = useState(false);

  const handleCreatePlayerSubmit = async (e) => {
    e.preventDefault();
    if (savingPlayer) return;

    const cleanName = newPlayerName.trim();
    const cleanMob = normalizeMobile10(newPlayerMobile);

    if (!cleanName) {
      showError("नाव आवश्यक", "कृपया खेळाडूचे पूर्ण नाव लिहा.");
      return;
    }

    if (cleanMob.length !== 10) {
      showError(
        "मोबाईल नंबर आवश्यक",
        "Master Player सोबत मॅप करण्यासाठी वैध १० अंकी मोबाईल नंबर टाका."
      );
      return;
    }

    setSavingPlayer(true);
    try {
      let masterProfile = null;
      try {
        masterProfile = await lookupJbscPlayerByMobile(cleanMob);
        if (!masterProfile) {
          await upsertJbscMasterPlayer({
            mobile: cleanMob,
            fullName: cleanName,
            role: newPlayerRole
          });
          masterProfile = await lookupJbscPlayerByMobile(cleanMob);
        }
      } catch (err) {
        console.error("[CreatePlayerSubView Master Sync Error]", err);
        showError(
          "Master Sync त्रुटी",
          err.message || "Master Player सोबत सेव्ह करता आले नाही."
        );
        return;
      }

      const resolvedCode =
        masterProfile?.playerId ||
        (newPlayerCodeInput.trim()
          ? normalizePlayerIdCode(newPlayerCodeInput)
          : "");
      const resolvedName =
        masterProfile?.fullName || masterProfile?.name || cleanName;
      const resolvedRole = masterProfile?.role || newPlayerRole;
      const resolvedPhoto = masterProfile?.photoUrl || "";

      const createdPlayer = createPlayer({
        playerCode: resolvedCode || undefined,
        name: resolvedName,
        mobile: cleanMob,
        role: resolvedRole,
        photoUrl: resolvedPhoto
      });

      if (currentTeam && createdPlayer) {
        addPlayerToTeam(currentTeam.id, createdPlayer.id, newPlayerLineStatus);
      }

      showSuccess(
        "खेळाडू मॅप झाला",
        `"${createdPlayer.name}" (${createdPlayer.playerCode}) Master शी जोडला गेला आहे.`
      );

      if (typeof onPlayerCreated === "function") {
        onPlayerCreated(createdPlayer);
      }
    } finally {
      setSavingPlayer(false);
    }
  };

  return (
    <div className="space-y-3.5 text-white">
      <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <UserPlus className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-black truncate">
            नवीन खेळाडू {currentTeam ? `(${currentTeam.name})` : ""}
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
        onSubmit={handleCreatePlayerSubmit}
        className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3.5"
      >
        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1">
            खेळाडूचे पूर्ण नाव *
          </label>
          <input
            type="text"
            value={newPlayerName}
            onChange={(e) => setNewPlayerName(e.target.value)}
            placeholder="उदा. Sameet Borde"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-amber-300 mb-1">
              मोबाईल नंबर (१० अंक) *
            </label>
            <input
              type="tel"
              maxLength={12}
              value={newPlayerMobile}
              onChange={(e) => setNewPlayerMobile(e.target.value)}
              placeholder="98XXXXXXXX"
              className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              Role
            </label>
            <select
              value={newPlayerRole}
              onChange={(e) => setNewPlayerRole(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="All-rounder">All-rounder</option>
              <option value="Batsman">Batsman</option>
              <option value="Bowler">Bowler</option>
              <option value="Wicket-keeper">Wicket-keeper</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1">
            सुरुवातीची स्थिती
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNewPlayerLineStatus("playing")}
              className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                newPlayerLineStatus === "playing"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-950 text-slate-300 border-slate-700"
              }`}
            >
              Playing
            </button>
            <button
              type="button"
              onClick={() => setNewPlayerLineStatus("bench")}
              className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                newPlayerLineStatus === "bench"
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-950 text-slate-300 border-slate-700"
              }`}
            >
              Bench
            </button>
          </div>
        </div>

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
            disabled={savingPlayer}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {savingPlayer ? "सेव्ह होत आहे..." : "Master मध्ये सेव्ह करा"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
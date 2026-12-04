// src/components/auction/AuctionTeamsTab.jsx
import React, { useState, useMemo } from "react";
import {
  Plus,
  KeyRound,
  Pencil,
  Trash2,
  Image as ImageIcon,
  Users,
  Check
} from "lucide-react";
import {
  addAuctionTeam,
  updateAuctionTeam,
  deleteAuctionTeam
} from "../../services/auctionService";
import { getClubTeams } from "../../services/teamMasterService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { showSuccess, showError } from "../../utils/alert";

export default function AuctionTeamsTab({
  auction,
  teams = [],
  searchQuery = "",
  onReload
}) {
  const mappedClubId = String(
    auction?.clubId || auction?.organizer || ""
  ).trim();

  const [showSingleForm, setShowSingleForm] = useState(false);
  const [showClubPicker, setShowClubPicker] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState(null);
  const [teamName, setTeamName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [teamPurse, setTeamPurse] = useState("");
  const [teamLogoUrl, setTeamLogoUrl] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [addingClubTeamId, setAddingClubTeamId] = useState("");

  const clubMasterTeams = useMemo(() => {
    const list = getClubTeams(mappedClubId, { includeAllClubs: !mappedClubId });
    const addedIds = new Set(
      (teams || []).map((t) => String(t.masterTeamId || t.id || "").trim())
    );
    const addedNames = new Set(
      (teams || []).map((t) => String(t.name || "").trim().toLowerCase())
    );

    return list.map((ct) => ({
      ...ct,
      alreadyInAuction:
        addedIds.has(String(ct.id || "").trim()) ||
        addedNames.has(String(ct.name || "").trim().toLowerCase())
    }));
  }, [mappedClubId, teams]);

  const filteredTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        (t.name || "").toLowerCase().includes(q) ||
        (t.ownerName || "").toLowerCase().includes(q) ||
        (t.accessPin || "").toLowerCase().includes(q)
    );
  }, [teams, searchQuery]);

  const resetForm = () => {
    setEditingTeamId(null);
    setTeamName("");
    setOwnerName("");
    setTeamPurse("");
    setTeamLogoUrl("");
    setShowSingleForm(false);
  };

  const startEdit = (team) => {
    setShowClubPicker(false);
    setShowSingleForm(true);
    setEditingTeamId(team.id);
    setTeamName(team.name || "");
    setOwnerName(team.ownerName || "");
    setTeamPurse(team.totalPurse ?? "");
    setTeamLogoUrl(team.logoUrl || "");
  };

  const handleLogoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const prefix = `${auction?.title || "AUCTION"}_TEAM_${
        teamName || "LOGO"
      }`;
      const url = await uploadToImgbb(file, {
        maxWidth: 400,
        quality: 0.78,
        namePrefix: prefix
      });
      setTeamLogoUrl(url);
      showSuccess("लोगो अपलोड", "टीम लोगो imgbb वर सेव्ह झाला.");
    } catch (err) {
      showError("अपलोड त्रुटी", err.message);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveTeam = async (e) => {
    e.preventDefault();
    if (!auction?.id || !teamName.trim()) return;

    const purseValue = Number(teamPurse || auction?.purseAmount || 100000);

    if (editingTeamId) {
      const existing = teams.find((t) => t.id === editingTeamId);
      const spentSoFar = Math.max(
        0,
        Number(existing?.totalPurse || 0) -
          Number(existing?.remainingPurse || 0)
      );
      await updateAuctionTeam(auction.id, editingTeamId, {
        name: teamName,
        ownerName,
        logoUrl: teamLogoUrl,
        totalPurse: purseValue,
        remainingPurse: Math.max(0, purseValue - spentSoFar)
      });
      showSuccess("अपडेट झाले", "संघाची माहिती अपडेट केली आहे.");
    } else {
      await addAuctionTeam(
        auction.id,
        {
          id: undefined,
          name: teamName,
          ownerName,
          logoUrl: teamLogoUrl,
          totalPurse: purseValue,
          clubId: mappedClubId,
          club: mappedClubId
        },
        auction?.purseAmount || 100000,
        mappedClubId
      );
      showSuccess(
        "संघ जोडला",
        "नवीन संघ क्लबच्या Team Master मध्ये सेव्ह होऊन ऑक्शनमध्ये जोडला आहे."
      );
    }

    resetForm();
    await onReload();
  };

  const handleAddFromClub = async (clubTeam) => {
    if (!auction?.id || !clubTeam) return;
    setAddingClubTeamId(clubTeam.id);
    try {
      await addAuctionTeam(
        auction.id,
        {
          id: clubTeam.id,
          name: clubTeam.name,
          shortName: clubTeam.shortName,
          logoUrl: clubTeam.logoUrl || "",
          ownerName: clubTeam.ownerName || "",
          totalPurse: auction?.purseAmount || 100000,
          clubId: mappedClubId || clubTeam.clubId || clubTeam.club || "",
          club: mappedClubId || clubTeam.clubId || clubTeam.club || ""
        },
        auction?.purseAmount || 100000,
        mappedClubId
      );
      showSuccess("जोडले गेले", `"${clubTeam.name}" संघ ऑक्शनमध्ये जोडला आहे.`);
      await onReload();
    } catch (err) {
      showError("त्रुटी", err.message || "संघ जोडता आला नाही.");
    } finally {
      setAddingClubTeamId("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (showSingleForm) {
                resetForm();
              } else {
                setShowClubPicker(false);
                setEditingTeamId(null);
                setShowSingleForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {showSingleForm ? "फॉर्म बंद करा" : "+ नवीन संघ तयार करा"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSingleForm(false);
              setShowClubPicker((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-amber-300 text-xs font-black cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              क्लबमधील संघ ({clubMasterTeams.length})
              {mappedClubId ? ` • ${mappedClubId}` : ""}
            </span>
          </button>
        </div>
      </div>

      {showClubPicker && (
        <div className="bg-slate-50 p-3.5 rounded-2xl border-2 border-slate-300 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800">
              Team Master मधून संघ निवडा ({mappedClubId || "सर्व क्लब"})
            </span>
            <button
              type="button"
              onClick={() => setShowClubPicker(false)}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              बंद करा
            </button>
          </div>

          {clubMasterTeams.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {clubMasterTeams.map((ct) => (
                <div
                  key={ct.id}
                  className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-200 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {ct.logoUrl ? (
                      <img
                        src={ct.logoUrl}
                        alt={ct.name}
                        className="w-9 h-9 rounded-lg object-contain bg-slate-900 p-0.5 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-orange-100 text-orange-700 font-black flex items-center justify-center shrink-0">
                        {ct.shortName || "TM"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-black text-slate-900 truncate">
                        {ct.name}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {ct.id}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={
                      ct.alreadyInAuction || addingClubTeamId === ct.id
                    }
                    onClick={() => handleAddFromClub(ct)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black shrink-0 ${
                      ct.alreadyInAuction
                        ? "bg-emerald-100 text-emerald-800 cursor-default"
                        : "bg-orange-600 hover:bg-orange-700 text-white cursor-pointer"
                    }`}
                  >
                    {ct.alreadyInAuction ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>जोडला</span>
                      </>
                    ) : (
                      <span>+ जोडा</span>
                    )}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-4 text-xs text-slate-500">
              या क्लबसाठी Team Master मध्ये संघ नाहीत. &ldquo;+ नवीन संघ तयार
              करा&rdquo; वापरून जोडा.
            </div>
          )}
        </div>
      )}

      {showSingleForm && (
        <form
          onSubmit={handleSaveTeam}
          className="space-y-3 bg-slate-50 p-4 rounded-2xl border-2 border-orange-200"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800">
              {editingTeamId
                ? "संघ माहिती एडिट करा"
                : `नवीन संघ तयार करा (${mappedClubId || "Club"})`}
            </span>
            <button
              type="button"
              onClick={resetForm}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              बंद करा
            </button>
          </div>

          <input
            type="text"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="संघाचे नाव *"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="प्रतिनिधीचे नाव"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            />
            <input
              type="number"
              value={teamPurse}
              onChange={(e) => setTeamPurse(e.target.value)}
              placeholder={`बजेट (डिफॉल्ट ₹${auction?.purseAmount || 100000})`}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              टीम लोगो (ऑटो कॉम्प्रेस + imgbb)
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100">
                <ImageIcon className="w-4 h-4 text-orange-600" />
                <span>
                  {uploadingLogo ? "अपलोड होत आहे..." : "फोटो निवडा"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFile}
                  className="hidden"
                />
              </label>

              <input
                type="text"
                value={teamLogoUrl}
                onChange={(e) => setTeamLogoUrl(e.target.value)}
                placeholder="किंवा Logo URL"
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
              />

              {teamLogoUrl && (
                <img
                  src={teamLogoUrl}
                  alt="Logo preview"
                  className="w-10 h-10 rounded-xl object-contain bg-slate-900 border border-slate-300 p-0.5"
                />
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={uploadingLogo}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-black cursor-pointer"
          >
            {editingTeamId
              ? "संघ अपडेट करा"
              : "+ संघ सेव्ह करा (Master + Auction)"}
          </button>
        </form>
      )}

      <div className="space-y-2">
        {filteredTeams.map((t) => (
          <div
            key={t.id}
            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white text-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              {t.logoUrl ? (
                <img
                  src={t.logoUrl}
                  alt={t.name}
                  className="w-11 h-11 rounded-xl object-contain bg-slate-900 border border-slate-200 p-1 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-orange-100 text-orange-700 font-black flex items-center justify-center shrink-0">
                  {t.shortName || "TM"}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-black text-slate-900 truncate">
                  {t.name}{" "}
                  <span className="font-mono text-[10px] text-slate-400">
                    ({t.id})
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  प्रतिनिधी: {t.ownerName || "-"} • बजेट: ₹
                  {Number(t.remainingPurse || 0).toLocaleString()}
                </div>
                <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[11px] font-bold">
                  <KeyRound className="w-3 h-3" />
                  PIN: {t.accessPin}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => startEdit(t)}
                className="p-1.5 text-slate-500 hover:text-orange-600 cursor-pointer"
                title="Edit संघ"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteAuctionTeam(auction.id, t.id);
                  await onReload();
                }}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                title="डिलीट संघ"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
        {filteredTeams.length === 0 && (
          <div className="text-center py-6 text-xs text-slate-400">
            कोणतेही संघ सापडले नाहीत.
          </div>
        )}
      </div>
    </div>
  );
}
// src/components/scoring/ManagementClub.jsx
import React, { useState, useMemo } from "react";
import {
  Edit3,
  Trash2,
  Save,
  X,
  Image as ImageIcon,
  UserPlus,
  Mail,
  Copy,
  Check
} from "lucide-react";
import {
  createClubBySuperAdmin,
  updateClubBySuperAdmin,
  deleteClubBySuperAdmin,
  readScoringRoleAssignments,
  assignClubUserByEmail,
  removeClubUserByEmail,
  normalizeClubId
} from "../../services/clubAccessService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { EntityCircleBadge } from "./TeamDetailSubView";
import { USER_ROLES } from "../../config/constants";
import { showSuccess, showError } from "../../utils/alert";

// #region SECTION 01: REGISTER, EDIT, CONFIRM DELETE & USER ASSIGNMENT STATES
// === SECTION 01: REGISTER, EDIT, CONFIRM DELETE & USER ASSIGNMENT STATES START ===
export default function ManagementClub({
  clubs = [],
  clubOptions = [],
  isSuperAdmin = false,
  isClubAdmin = false,
  assignedClubId = "",
  selectedClub = "ALL",
  showRegisterForm = false,
  onCloseRegisterForm = null,
  onSelectClub = null,
  onClubsChanged = null,
  onRequestCrop = null
}) {
  const [clubName, setClubName] = useState("");
  const [shortName, setShortName] = useState("");
  const [city, setCity] = useState("");
  const [estabYear, setEstabYear] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingClub, setSavingClub] = useState(false);

  const [editingId, setEditingId] = useState("");
  const [editName, setEditName] = useState("");
  const [editShortName, setEditShortName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editEstabYear, setEditEstabYear] = useState("");
  const [editLogoUrl, setEditLogoUrl] = useState("");
  const [uploadingEditLogo, setUploadingEditLogo] = useState(false);

  // कॉपी केलेल्या Club ID साठी तात्पुरता स्टेट
  const [copiedClubId, setCopiedClubId] = useState("");

  // ज्या Club वर Delete दाबला आहे त्याचा ID (होय / नाही कन्फर्मेशनसाठी)
  const [confirmDeleteClubId, setConfirmDeleteClubId] = useState("");
  const [deletingClubId, setDeletingClubId] = useState("");

  const [activeUserPanelClubId, setActiveUserPanelClubId] = useState("");
  const [userEmailInput, setUserEmailInput] = useState("");
  const [userRoleInput, setUserRoleInput] = useState(USER_ROLES.SCORER);
  const [roleAssignments, setRoleAssignments] = useState(() =>
    readScoringRoleAssignments()
  );
  // === SECTION 01: REGISTER, EDIT, CONFIRM DELETE & USER ASSIGNMENT STATES END ===
  // #endregion

  // #region SECTION 02: VISIBLE CLUBS DEDUPLICATION & FIELD NORMALIZATION
  // === SECTION 02: VISIBLE CLUBS DEDUPLICATION & FIELD NORMALIZATION START ===
  // नवीन Club तयार होताना दिसणारा सोपा ID प्रीव्ह्यू (उदा. JBSC-C101)
  const previewClubId = useMemo(() => {
    const cleanShort =
      String(shortName || clubName || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 6) || "CLB";
    const nextSeq = 101 + (Array.isArray(clubs) ? clubs.length : 0);
    return `${cleanShort}-C${nextSeq}`;
  }, [shortName, clubName, clubs]);

  // डुप्लिकेट नाव किंवा ID टाळून Clubs यादी तयार करतो व 'name' फील्डला योग्य प्राधान्य देतो
  const visibleClubs = useMemo(() => {
    const list = [];

    const findExistingIndex = (candidate) => {
      const candId = String(candidate?.id || "").trim().toLowerCase();
      const candName = String(candidate?.name || "").trim().toLowerCase();
      const candShort = String(candidate?.shortName || "").trim().toLowerCase();

      return list.findIndex((item) => {
        const itemId = String(item.id || "").trim().toLowerCase();
        const itemName = String(item.name || "").trim().toLowerCase();
        const itemShort = String(item.shortName || "").trim().toLowerCase();

        if (candId && itemId && candId === itemId) return true;
        if (candName && itemName && candName === itemName) return true;
        if (candShort && itemShort && candShort === itemShort) return true;
        if (candId && itemShort && candId === itemShort) return true;
        if (candShort && itemId && candShort === itemId) return true;
        return false;
      });
    };

    const mergeIntoList = (rawObj, isPrimaryClub = true) => {
      if (!rawObj) return;
      const id = String(rawObj.id || rawObj.clubId || "").trim();
      const explicitName = String(
        rawObj.name ||
          rawObj.clubName ||
          rawObj.organizationName ||
          rawObj.title ||
          ""
      ).trim();

      if (!id && !explicitName) return;

      const resolvedShort = String(
        rawObj.shortName ||
          rawObj.clubCode ||
          rawObj.code ||
          rawObj.shortCode ||
          ""
      )
        .trim()
        .toUpperCase();

      const resolvedCity = String(
        rawObj.city || rawObj.location || rawObj.place || ""
      ).trim();

      const resolvedYear = String(
        rawObj.estabYear || rawObj.establishedYear || rawObj.year || ""
      ).trim();

      const resolvedLogo = String(
        rawObj.logoUrl ||
          rawObj.photoUrl ||
          rawObj.logo ||
          rawObj.imageUrl ||
          ""
      ).trim();

      const item = {
        id: id || explicitName,
        name: explicitName || id,
        hasExplicitName: Boolean(explicitName),
        shortName: resolvedShort,
        city: resolvedCity,
        estabYear: resolvedYear,
        logoUrl: resolvedLogo,
        photoUrl: resolvedLogo
      };

      const existingIdx = findExistingIndex(item);
      if (existingIdx !== -1) {
        const prev = list[existingIdx];
        const prevHasName = Boolean(prev.hasExplicitName);
        const nextHasName = Boolean(item.hasExplicitName);

        const bestName = prevHasName
          ? prev.name
          : nextHasName
          ? item.name
          : prev.name || item.name;

        const bestId =
          prev.id && !prev.id.toUpperCase().endsWith("-C101") && isPrimaryClub
            ? item.id || prev.id
            : prev.id || item.id;

        list[existingIdx] = {
          ...prev,
          id: bestId,
          name: bestName,
          hasExplicitName: prevHasName || nextHasName,
          shortName: item.shortName || prev.shortName,
          city: item.city || prev.city,
          estabYear: item.estabYear || prev.estabYear,
          logoUrl: item.logoUrl || prev.logoUrl,
          photoUrl: item.photoUrl || prev.photoUrl
        };
      } else {
        list.push(item);
      }
    };

    // १. आधी 'clubs' (Firestore/Cache मधून आलेले नोंदणीकृत Clubs)
    const registeredClubs = Array.isArray(clubs) ? clubs : [];
    registeredClubs.forEach((c) => mergeIntoList(c, true));

    // २. 'clubs' मध्ये नोंदणीकृत क्लब्स असल्यासच clubOptions मधील नावे जोडा
    if (registeredClubs.length > 0) {
      (clubOptions || []).forEach((cName) => {
        const clean = String(cName || "").trim();
        if (!clean || clean === "ALL") return;
        mergeIntoList(
          {
            id: clean,
            name: "",
            shortName: "",
            city: "",
            estabYear: "",
            logoUrl: "",
            photoUrl: ""
          },
          false
        );
      });
    }

    if (isSuperAdmin) return list;

    const myClub = normalizeClubId(assignedClubId, "");
    if (!myClub) return list;
    return list.filter(
      (c) =>
        String(c.id || "").toLowerCase() === myClub.toLowerCase() ||
        String(c.name || "").toLowerCase() === myClub.toLowerCase() ||
        String(c.shortName || "").toLowerCase() === myClub.toLowerCase()
    );
  }, [clubs, clubOptions, isSuperAdmin, assignedClubId]);
  // === SECTION 02: VISIBLE CLUBS DEDUPLICATION & FIELD NORMALIZATION END ===
  // #endregion

  // #region SECTION 03: LOGO CROP/UPLOAD, CLIPBOARD COPY, CLUB CRUD & USER ASSIGN
  // === SECTION 03: LOGO CROP/UPLOAD, CLIPBOARD COPY, CLUB CRUD & USER ASSIGN START ===
  // Club ID क्लिपबोर्डवर कॉपी करतो
  const handleCopyClubId = async (clubId) => {
    const cleanId = String(clubId || "").trim();
    if (!cleanId) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanId);
      } else {
        const el = document.createElement("textarea");
        el.value = cleanId;
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopiedClubId(cleanId);
      setTimeout(() => {
        setCopiedClubId((prev) => (prev === cleanId ? "" : prev));
      }, 1500);
    } catch {
      showError("कॉपी त्रुटी", "Club ID कॉपी करता आला नाही.");
    }
  };

  // लोगो क्रॉप करून ImgBB वर अपलोड करतो
  const handleLogoUploadWithCrop = (file, setBusy, onDone) => {
    if (!file) return;
    if (typeof onRequestCrop === "function") {
      onRequestCrop(file, async (croppedFile) => {
        if (!croppedFile) return;
        setBusy(true);
        try {
          const url = await uploadToImgbb(croppedFile, {
            maxWidth: 400,
            quality: 0.82,
            namePrefix: `CLUB_${shortName || editShortName || "LOGO"}`
          });
          onDone(url);
          showSuccess("लोगो अपलोड", "Club लोगो ImgBB वर अपलोड झाला.");
        } catch (err) {
          showError("अपलोड त्रुटी", err.message || "लोगो अपलोड करता आला नाही.");
        } finally {
          setBusy(false);
        }
      });
    }
  };

  // नवीन Club नोंदणी करतो (फक्त SuperAdmin; ID उदा. JBSC-C101)
  const handleRegisterClub = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showError("परवानगी नाही", "नवीन Club नोंदणी फक्त SuperAdmin करू शकतो.");
      return;
    }
    if (!clubName.trim()) {
      showError("नाव आवश्यक", "Organization / Club Name टाका.");
      return;
    }

    const cleanShort =
      shortName.trim().toUpperCase() ||
      clubName
        .trim()
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 4)
        .toUpperCase();
    const cleanLogo = logoUrl.trim();

    setSavingClub(true);
    try {
      const res = await createClubBySuperAdmin(true, {
        name: clubName.trim(),
        shortName: cleanShort,
        city: city.trim(),
        estabYear: estabYear.trim(),
        logoUrl: cleanLogo,
        photoUrl: cleanLogo
      });

      if (!res?.ok) {
        showError("त्रुटी", "Club तयार करता आला नाही.");
        return;
      }

      setClubName("");
      setShortName("");
      setCity("");
      setEstabYear("");
      setLogoUrl("");
      if (typeof onCloseRegisterForm === "function") onCloseRegisterForm();
      if (typeof onClubsChanged === "function") onClubsChanged(res.clubs || []);
      showSuccess(
        "Club नोंदणी पूर्ण",
        `"${res.club.name}" (ID: ${res.club.id}) तयार झाला.`
      );
    } finally {
      setSavingClub(false);
    }
  };

  // Club एडिट फॉर्ममध्ये विद्यमान माहिती भरतो (नाव नेहमी c.name वरूनच)
  const beginEditClub = (c) => {
    setConfirmDeleteClubId("");
    setEditingId(c.id);
    setEditName(c.name || "");
    setEditShortName(c.shortName || "");
    setEditCity(c.city || "");
    setEditEstabYear(c.estabYear || "");
    setEditLogoUrl(c.logoUrl || c.photoUrl || "");
  };

  // संपादित Club माहिती सेव्ह करतो (ID जसाच्या तसा ठेवतो)
  const handleSaveClubEdit = async (clubId) => {
    if (!isSuperAdmin) return;
    if (!editName.trim()) {
      showError("नाव आवश्यक", "Club चे नाव टाका.");
      return;
    }

    const cleanLogo = editLogoUrl.trim();
    const res = await updateClubBySuperAdmin(true, clubId, {
      name: editName.trim(),
      shortName: editShortName.trim().toUpperCase(),
      city: editCity.trim(),
      estabYear: editEstabYear.trim(),
      logoUrl: cleanLogo,
      photoUrl: cleanLogo
    });

    if (res?.ok) {
      setEditingId("");
      if (typeof onClubsChanged === "function") onClubsChanged(res.clubs || []);
      showSuccess("अपडेट झाले", "Club माहिती व लोगो सेव्ह झाला.");
    }
  };

  // 'होय' दाबल्यावरच प्रत्यक्ष Club डिलीट करतो
  const handleConfirmDeleteClub = async (c) => {
    if (!isSuperAdmin || !c?.id) return;
    setDeletingClubId(c.id);
    try {
      const res = await deleteClubBySuperAdmin(true, c.id);
      if (res?.ok) {
        setConfirmDeleteClubId("");
        if (editingId === c.id) setEditingId("");
        if (typeof onClubsChanged === "function") {
          onClubsChanged(res.clubs || []);
        }
        showSuccess("हटवले गेले", `"${c.name}" काढून टाकला.`);
      }
    } finally {
      setDeletingClubId("");
    }
  };

  // Club साठी Gmail वरून Admin / Scorer नेमतो
  const handleAssignClubUser = (e, clubId) => {
    e.preventDefault();
    const effectiveRole = isSuperAdmin ? userRoleInput : USER_ROLES.SCORER;
    const res = assignClubUserByEmail({
      isSuperAdmin,
      isClubAdmin,
      actorClubId: assignedClubId,
      email: userEmailInput,
      role: effectiveRole,
      clubId
    });

    if (!res?.ok) {
      showError(
        "असाइनमेंट त्रुटी",
        res?.reason === "INVALID_EMAIL"
          ? "कृपया वैध Gmail / Email ID टाका."
          : "या भूमिकेसाठी परवानगी नाही."
      );
      return;
    }

    setRoleAssignments(res.assignments || []);
    setUserEmailInput("");
    showSuccess(
      "युझर जोडला",
      `${res.assignment.email} ला ${effectiveRole} (${clubId}) अधिकार दिला.`
    );
  };

  // Club वरील युझरचे अधिकार काढून टाकतो
  const handleRemoveClubUser = (email, clubId) => {
    const res = removeClubUserByEmail({
      isSuperAdmin,
      isClubAdmin,
      actorClubId: assignedClubId,
      email,
      clubId
    });
    if (res?.ok) {
      setRoleAssignments(res.assignments || []);
      showSuccess("काढून टाकले", `${email} चे अधिकार काढले.`);
    }
  };
  // === SECTION 03: LOGO CROP/UPLOAD, CLIPBOARD COPY, CLUB CRUD & USER ASSIGN END ===
  // #endregion

  return (
    <div className="space-y-2.5 text-xs">
      {/* #region SECTION 04: REGISTER CLUB FORM */}
      {/* === SECTION 04: REGISTER CLUB FORM START === */}
      {isSuperAdmin && showRegisterForm && (
        <form
          onSubmit={handleRegisterClub}
          className="bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-amber-400/40 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-amber-300">
              नवीन Club नोंदणी (Register Club)
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              ID: {previewClubId}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-300 mb-1">
                Organization / Club Name *
              </label>
              <input
                type="text"
                value={clubName}
                onChange={(e) => {
                  const val = e.target.value;
                  setClubName(val);
                  if (!shortName) {
                    setShortName(
                      val
                        .trim()
                        .replace(/[^a-zA-Z0-9]/g, "")
                        .slice(0, 4)
                        .toUpperCase()
                    );
                  }
                }}
                placeholder="Club चे नाव टाका"
                className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] text-slate-300 mb-1">
                City
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="उदा. Mumbai / Pune"
                className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-300 mb-1">
                Estab Year
              </label>
              <input
                type="text"
                value={estabYear}
                onChange={(e) => setEstabYear(e.target.value)}
                placeholder="उदा. 2010"
                className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] text-slate-300 mb-1">
                Short Code (ID साठी वापरला जातो: उदा. JBSC)
              </label>
              <input
                type="text"
                value={shortName}
                onChange={(e) => setShortName(e.target.value.toUpperCase())}
                placeholder="उदा. JBSC / JBSS"
                className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[10px] text-slate-300">
              Club Logo (ImgBB Crop & Upload / URL)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt="Club Logo Preview"
                  className="w-10 h-10 rounded-full object-cover border border-amber-400/60 shrink-0"
                />
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer shrink-0">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{uploadingLogo ? "Uploading..." : "Logo & Crop"}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingLogo}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    handleLogoUploadWithCrop(file, setUploadingLogo, (url) =>
                      setLogoUrl(url)
                    );
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>

              <input
                type="text"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="किंवा Logo URL..."
                className="flex-1 min-w-[180px] px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {typeof onCloseRegisterForm === "function" && (
              <button
                type="button"
                onClick={onCloseRegisterForm}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
              >
                रद्द करा
              </button>
            )}
            <button
              type="submit"
              disabled={savingClub}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingClub ? "सेव्ह होत आहे..." : "Club जतन करा"}</span>
            </button>
          </div>
        </form>
      )}
      {/* === SECTION 04: REGISTER CLUB FORM END === */}
      {/* #endregion */}

      {/* #region SECTION 05: CLUB CARDS LIST, CONFIRM DELETE, INLINE EDIT & USER ASSIGN */}
      {/* === SECTION 05: CLUB CARDS LIST, CONFIRM DELETE, INLINE EDIT & USER ASSIGN START === */}
      <div className="space-y-2.5">
        {visibleClubs.map((c) => {
          const isEditing = editingId === c.id;
          const isConfirmingDelete = confirmDeleteClubId === c.id;
          const isDeletingThis = deletingClubId === c.id;
          const isSelected =
            String(selectedClub || "").toLowerCase() ===
            String(c.id || "").toLowerCase();
          const isUserPanelOpen = activeUserPanelClubId === c.id;
          const isCopied = copiedClubId === c.id;
          const cardLogo = String(c.logoUrl || c.photoUrl || "").trim();

          const clubAssignedUsers = roleAssignments.filter(
            (a) =>
              normalizeClubId(a.clubId).toLowerCase() ===
              normalizeClubId(c.id).toLowerCase()
          );

          return (
            <div
              key={c.id}
              className="bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-800 space-y-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  {cardLogo ? (
                    <img
                      src={cardLogo}
                      alt={c.name}
                      className="w-11 h-11 sm:w-10 sm:h-10 rounded-full object-cover border border-amber-400/60 shrink-0 bg-slate-950"
                    />
                  ) : (
                    <EntityCircleBadge
                      obj={{ ...c, photoUrl: "" }}
                      label={c.name}
                      sizeClass="w-11 h-11 sm:w-10 sm:h-10"
                      ringClass="border-amber-400/40"
                    />
                  )}

                  <div className="min-w-0">
                    <div className="font-black text-sm sm:text-xs text-white truncate">
                      {c.name}
                      {c.shortName ? (
                        <span className="ml-1 text-[10px] font-mono text-amber-300">
                          ({c.shortName})
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 flex-wrap mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <span>ID:</span>
                        <span className="font-mono text-slate-200">{c.id}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyClubId(c.id)}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 cursor-pointer transition"
                          title="Copy Club ID"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-2.5 h-2.5 text-emerald-400" />
                              <span className="text-[9px] font-bold text-emerald-300">
                                Copied
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-2.5 h-2.5" />
                              <span className="text-[9px] font-bold"></span>
                            </>
                          )}
                        </button>
                      </span>
                      {c.city ? <span>• {c.city}</span> : null}
                      {c.estabYear ? <span>• Est. {c.estabYear}</span> : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {typeof onSelectClub === "function" && (
                    <button
                      type="button"
                      onClick={() => onSelectClub(c.id)}
                      className={`px-2.5 py-1.5 rounded-xl font-black cursor-pointer border ${
                        isSelected
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700"
                      }`}
                    >
                      {isSelected ? "निवडलेला" : "निवडा"}
                    </button>
                  )}

                  {(isSuperAdmin || isClubAdmin) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveUserPanelClubId(isUserPanelOpen ? "" : c.id);
                        setUserRoleInput(USER_ROLES.SCORER);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 font-black cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>({clubAssignedUsers.length})</span>
                    </button>
                  )}

                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingId("") : beginEditClub(c)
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
                            <span></span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingId("");
                          setConfirmDeleteClubId(
                            isConfirmingDelete ? "" : c.id
                          );
                        }}
                        className="p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                        title="Delete Club"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* होय / नाही Delete Confirmation Panel */}
              {isConfirmingDelete && isSuperAdmin && (
                <div className="bg-rose-950/40 rounded-xl p-3 border border-rose-500/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-rose-200 font-bold">
                    "{c.name}" ({c.id}) हा Club नक्की डिलीट करायचा आहे का?
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isDeletingThis}
                      onClick={() => handleConfirmDeleteClub(c)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer disabled:opacity-50"
                    >
                      {isDeletingThis ? "डिलीट होत आहे..." : "होय, Delete करा"}
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingThis}
                      onClick={() => setConfirmDeleteClubId("")}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                    >
                      नाही
                    </button>
                  </div>
                </div>
              )}

              {/* On-Screen Inline Edit Panel */}
              {isEditing && isSuperAdmin && (
                <div className="bg-slate-950 rounded-xl p-3 border border-amber-400/35 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        Organization / Club Name *
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        City
                      </label>
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        Short Code
                      </label>
                      <input
                        type="text"
                        value={editShortName}
                        onChange={(e) =>
                          setEditShortName(e.target.value.toUpperCase())
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        Estab Year
                      </label>
                      <input
                        type="text"
                        value={editEstabYear}
                        onChange={(e) => setEditEstabYear(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[10px] text-slate-400">
                      Club Logo (ImgBB Upload किंवा URL)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {editLogoUrl && (
                        <img
                          src={editLogoUrl}
                          alt="Edit Logo Preview"
                          className="w-10 h-10 rounded-full object-cover border border-amber-400/60 shrink-0"
                        />
                      )}
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer shrink-0">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>
                          {uploadingEditLogo ? "Uploading..." : "Logo & Crop"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingEditLogo}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            handleLogoUploadWithCrop(
                              file,
                              setUploadingEditLogo,
                              (url) => setEditLogoUrl(url)
                            );
                            e.target.value = "";
                          }}
                          className="hidden"
                        />
                      </label>

                      <input
                        type="text"
                        value={editLogoUrl}
                        onChange={(e) => setEditLogoUrl(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 min-w-[180px] px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSaveClubEdit(c.id)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Club</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Gmail-based Club Admin / Scorer Assignment Panel */}
              {isUserPanelOpen && (isSuperAdmin || isClubAdmin) && (
                <div className="bg-slate-950 rounded-xl p-3 border border-sky-500/30 space-y-2.5">
                  <div className="text-[11px] font-black text-sky-300">
                    {isSuperAdmin
                      ? `${c.name} साठी Gmail ID वरून Admin / Scorer नेमा`
                      : `${c.name} साठी Gmail ID वरून Scorer नेमा`}
                  </div>

                  <form
                    onSubmit={(e) => handleAssignClubUser(e, c.id)}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <div className="flex-1 flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="email"
                        required
                        value={userEmailInput}
                        onChange={(e) => setUserEmailInput(e.target.value)}
                        placeholder="user@gmail.com"
                        className="w-full bg-transparent text-white text-xs focus:outline-none"
                      />
                    </div>

                    {isSuperAdmin ? (
                      <select
                        value={userRoleInput}
                        onChange={(e) => setUserRoleInput(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-bold"
                      >
                        <option value={USER_ROLES.CLUB_ADMIN}>Club Admin</option>
                        <option value={USER_ROLES.SCORER}>Scorer</option>
                      </select>
                    ) : (
                      <span className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 font-bold flex items-center">
                        Scorer
                      </span>
                    )}

                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer shrink-0"
                    >
                      + Assign
                    </button>
                  </form>

                  {clubAssignedUsers.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {clubAssignedUsers.map((au) => (
                        <div
                          key={`${au.email}-${au.clubId}`}
                          className="flex items-center justify-between gap-2 bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-slate-800"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-white truncate">
                              {au.email}
                            </span>{" "}
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[9px] font-black uppercase">
                              {au.role}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveClubUser(au.email, c.id)}
                            className="text-rose-300 hover:text-rose-200 text-[10px] font-bold cursor-pointer shrink-0"
                          >
                            काढा
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {/* === SECTION 05: CLUB CARDS LIST, CONFIRM DELETE, INLINE EDIT & USER ASSIGN END === */}
      {/* #endregion */}
    </div>
  );
}

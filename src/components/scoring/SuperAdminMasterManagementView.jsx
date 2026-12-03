// src/components/scoring/SuperAdminMasterManagementView.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Search,
  Edit3,
  Save,
  X,
  Image as ImageIcon,
  UserCheck,
  Shield,
  Filter,
  Database,
  RefreshCw,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import {
  getTournaments,
  getTeams,
  getPlayers,
  deleteTeam,
  createPlayer
} from "../../services/scoringLocalEngine";
import {
  upsertJbscMasterPlayer,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import {
  getClubTeams,
  findDuplicateTeamInClub,
  upsertClubMasterTeam,
  hydrateMasterTeamsLocalFirst,
  normalizeClubId
} from "../../services/teamMasterService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { EntityCircleBadge } from "./TeamDetailSubView";
import FaceCropperModal from "./FaceCropperModal";
import {
  PAGE_SIZE,
  readMasterPlayersCache,
  writeMasterPlayersCache,
  updateLocalPlayerRecord,
  collectAvailableClubs,
  fetchAllMasterPlayersCollection,
  updateMasterPlayerDocDirect
} from "../../services/masterManagementHelpers";
import { showSuccess, showError } from "../../utils/alert";

export default function SuperAdminMasterManagementView({
  onBack = null,
  onOpenPlayerProfile = null
}) {
  // === SECTION 01: STATE & ZERO-READ CACHE HYDRATION START ===
  const [activeTab, setActiveTab] = useState("players"); // "players" | "teams"
  const [sourceFilter, setSourceFilter] = useState("MASTER_ONLY"); // "MASTER_ONLY" | "ALL" | "LOCAL_ONLY"
  const [quickChipFilter, setQuickChipFilter] = useState("ALL"); // "ALL" | "HAS_PHOTO" | "NO_PHOTO" | "HAS_EMAIL" | "NO_EMAIL"
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [selectedClub, setSelectedClub] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [localPlayers, setLocalPlayers] = useState([]);
  const [masterPlayers, setMasterPlayers] = useState(() => {
    const cached = readMasterPlayersCache();
    return cached?.list || [];
  });
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    const cached = readMasterPlayersCache();
    return cached?.syncedAt || 0;
  });
  const [loadingMaster, setLoadingMaster] = useState(false);

  // Player Edit State (including existing photo Zoom / X / Y)
  const [editingPlayerKey, setEditingPlayerKey] = useState("");
  const [pEditName, setPEditName] = useState("");
  const [pEditCode, setPEditCode] = useState("");
  const [pEditMobile, setPEditMobile] = useState("");
  const [pEditRole, setPEditRole] = useState("All-rounder");
  const [pEditEmail, setPEditEmail] = useState("");
  const [pEditClub, setPEditClub] = useState("JBSC");
  const [pEditPhotoUrl, setPEditPhotoUrl] = useState("");
  const [pEditPhotoZoom, setPEditPhotoZoom] = useState(1);
  const [pEditPhotoX, setPEditPhotoX] = useState(0);
  const [pEditPhotoY, setPEditPhotoY] = useState(0);
  const [uploadingPlayerPhoto, setUploadingPlayerPhoto] = useState(false);

  // Team Edit State
  const [editingTeamId, setEditingTeamId] = useState("");
  const [tEditName, setTEditName] = useState("");
  const [tEditShortName, setTEditShortName] = useState("");
  const [tEditPlace, setTEditPlace] = useState("");
  const [tEditClub, setTEditClub] = useState("JBSC");
  const [tEditSlogan, setTEditSlogan] = useState("");
  const [tEditLogoUrl, setTEditLogoUrl] = useState("");
  const [uploadingTeamLogo, setUploadingTeamLogo] = useState(false);

  const [cropperState, setCropperState] = useState(null);

  // Quick Add State
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [qName, setQName] = useState("");
  const [qShortOrRole, setQShortOrRole] = useState("All-rounder");
  const [qMobileOrPlace, setQMobileOrPlace] = useState("");
  const [qClub, setQClub] = useState("JBSC");

  // लोकल Tournaments, Players आणि Club Master Teams रीलोड करते
  const reloadLocalLists = () => {
    setTournaments(getTournaments());
    setTeams(getClubTeams("JBSC", { includeAllClubs: true }));
    setLocalPlayers(getPlayers());
  };

  // कॅश नसल्यास किंवा force=true असल्यावर Firestore मधून Master Players व Master Teams सिंक करते
  const syncMasterDataFromCloud = async (force = false) => {
    const cached = readMasterPlayersCache();
    if (!force && cached && cached.list.length > 0) {
      setMasterPlayers(cached.list);
      setLastSyncedAt(cached.syncedAt);
      await hydrateMasterTeamsLocalFirst("", { force: false });
      reloadLocalLists();
      return;
    }

    setLoadingMaster(true);
    try {
      const [list, teamSync] = await Promise.all([
        fetchAllMasterPlayersCollection(),
        hydrateMasterTeamsLocalFirst("", { force: true })
      ]);
      const cleanList = Array.isArray(list) ? list : [];
      setMasterPlayers(cleanList);
      writeMasterPlayersCache(cleanList);
      setLastSyncedAt(Date.now());
      reloadLocalLists();
      if (force) {
        showSuccess(
          "Master Sync पूर्ण",
          `${cleanList.length} Players व ${teamSync?.teams?.length || 0} Master Teams सिंक झाले.`
        );
      }
    } catch (err) {
      console.warn("[MASTER_MGMT_FETCH_MASTER]", err);
    } finally {
      setLoadingMaster(false);
    }
  };

  useEffect(() => {
    reloadLocalLists();
    syncMasterDataFromCloud(false);
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    sourceFilter,
    quickChipFilter,
    roleFilter,
    selectedClub,
    searchQuery
  ]);
  // === SECTION 01: STATE & ZERO-READ CACHE HYDRATION END ===

  // === SECTION 02: MERGED LISTS, CHIPS & PAGINATION MEMOS START ===
  const clubOptions = useMemo(
    () =>
      collectAvailableClubs(tournaments, teams, [
        ...localPlayers,
        ...masterPlayers
      ]),
    [tournaments, teams, localPlayers, masterPlayers]
  );

  const allNormalizedPlayers = useMemo(() => {
    const map = new Map();

    (masterPlayers || []).forEach((mp) => {
      const rawCode = mp.playerId || mp.playerCode || mp.code || mp.docId || "";
      const code = normalizePlayerIdCode(rawCode) || String(rawCode).trim();
      const mob = normalizeMobile10(mp.mobile || mp.phone || mp.whatsapp || "");
      const name = String(
        mp.fullName || mp.name || mp.playerName || ""
      ).trim();
      const key = mp.docId || code || mob || name.toLowerCase();
      if (!key) return;

      const localMatch = localPlayers.find((lp) => {
        const lCode = normalizePlayerIdCode(lp.playerCode || "");
        const lMob = normalizeMobile10(lp.mobile || "");
        return (
          (code && lCode && code === lCode) ||
          (mob && lMob && mob === lMob) ||
          (name &&
            String(lp.name || "").trim().toLowerCase() === name.toLowerCase())
        );
      });

      map.set(key, {
        rowKey: mp.docId || localMatch?.id || key,
        localId: localMatch?.id || "",
        masterDocId: mp.docId || "",
        playerCode: code || localMatch?.playerCode || "",
        name: name || localMatch?.name || "Unnamed Player",
        mobile: mob || localMatch?.mobile || "",
        role: mp.role || mp.playingRole || localMatch?.role || "All-rounder",
        email:
          mp.email ||
          mp.gmail ||
          mp.emailId ||
          localMatch?.email ||
          localMatch?.gmail ||
          "",
        club: mp.club || mp.clubId || mp.mandal || localMatch?.club || "JBSC",
        photoUrl:
          mp.photoUrl ||
          mp.photo ||
          mp.avatarUrl ||
          mp.imageUrl ||
          localMatch?.photoUrl ||
          "",
        photoZoom: Number(mp.photoZoom ?? localMatch?.photoZoom ?? 1),
        photoX: Number(mp.photoX ?? localMatch?.photoX ?? 0),
        photoY: Number(mp.photoY ?? localMatch?.photoY ?? 0),
        inMaster: true,
        inLocal: Boolean(localMatch)
      });
    });

    (localPlayers || []).forEach((lp) => {
      const code = normalizePlayerIdCode(lp.playerCode || "");
      const mob = normalizeMobile10(lp.mobile || "");
      const name = String(lp.name || "").trim();
      const alreadyExists = Array.from(map.values()).some(
        (existing) =>
          existing.localId === lp.id ||
          (code && existing.playerCode === code) ||
          (mob && existing.mobile === mob)
      );
      if (alreadyExists) return;

      const key = lp.id || code || mob || name.toLowerCase();
      if (!key) return;

      map.set(key, {
        rowKey: lp.id || key,
        localId: lp.id || "",
        masterDocId: "",
        playerCode: code,
        name: name || "Player",
        mobile: mob,
        role: lp.role || "All-rounder",
        email: lp.email || lp.gmail || "",
        club: lp.club || lp.clubId || "JBSC",
        photoUrl: lp.photoUrl || "",
        photoZoom: Number(lp.photoZoom ?? 1),
        photoX: Number(lp.photoX ?? 0),
        photoY: Number(lp.photoY ?? 0),
        inMaster: false,
        inLocal: true
      });
    });

    return Array.from(map.values()).sort((a, b) =>
      String(a.playerCode || a.name).localeCompare(
        String(b.playerCode || b.name),
        undefined,
        { numeric: true, sensitivity: "base" }
      )
    );
  }, [masterPlayers, localPlayers]);

  const filteredPlayersList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allNormalizedPlayers.filter((item) => {
      if (sourceFilter === "MASTER_ONLY" && !item.inMaster) return false;
      if (sourceFilter === "LOCAL_ONLY" && !item.inLocal) return false;

      const hasPhoto = Boolean(String(item.photoUrl || "").trim());
      const hasEmail = Boolean(String(item.email || "").trim());

      if (quickChipFilter === "HAS_PHOTO" && !hasPhoto) return false;
      if (quickChipFilter === "NO_PHOTO" && hasPhoto) return false;
      if (quickChipFilter === "HAS_EMAIL" && !hasEmail) return false;
      if (quickChipFilter === "NO_EMAIL" && hasEmail) return false;

      if (
        roleFilter !== "ALL" &&
        String(item.role || "").trim().toLowerCase() !== roleFilter.toLowerCase()
      ) {
        return false;
      }

      const clubMatch =
        selectedClub === "ALL" ||
        String(item.club || "JBSC").trim().toLowerCase() ===
          selectedClub.toLowerCase();
      if (!clubMatch) return false;

      if (!q) return true;
      const hay = `${item.name || ""} ${item.playerCode || ""} ${
        item.mobile || ""
      } ${item.role || ""} ${item.email || ""} ${
        item.club || ""
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [
    allNormalizedPlayers,
    sourceFilter,
    quickChipFilter,
    roleFilter,
    selectedClub,
    searchQuery
  ]);

  const filteredTeamsList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseTeams =
      selectedClub === "ALL"
        ? teams
        : getClubTeams(selectedClub, { includeAllClubs: false });

    return (baseTeams || []).filter((tm) => {
      const hasLogo = Boolean(String(tm.logoUrl || "").trim());
      if (quickChipFilter === "HAS_PHOTO" && !hasLogo) return false;
      if (quickChipFilter === "NO_PHOTO" && hasLogo) return false;

      if (!q) return true;
      const hay = `${tm.name || ""} ${tm.shortName || ""} ${
        tm.teamCode || ""
      } ${tm.place || ""} ${tm.club || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [teams, selectedClub, quickChipFilter, searchQuery]);

  const activeDatasetLength =
    activeTab === "players"
      ? filteredPlayersList.length
      : filteredTeamsList.length;
  const totalPages = Math.max(1, Math.ceil(activeDatasetLength / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;

  const paginatedPlayers = useMemo(
    () => filteredPlayersList.slice(startIndex, startIndex + PAGE_SIZE),
    [filteredPlayersList, startIndex]
  );

  const paginatedTeams = useMemo(
    () => filteredTeamsList.slice(startIndex, startIndex + PAGE_SIZE),
    [filteredTeamsList, startIndex]
  );
  // === SECTION 02: MERGED LISTS, CHIPS & PAGINATION MEMOS END ===

  // === SECTION 03: EDIT, CROPPER & CACHE-SAFE SAVE HANDLERS START ===
  // निवडलेल्या खेळाडूची माहिती एडिट फॉर्ममध्ये भरते
  const beginEditPlayer = (pl) => {
    setEditingPlayerKey(pl.rowKey);
    setPEditName(pl.name || "");
    setPEditCode(pl.playerCode || "");
    setPEditMobile(pl.mobile || "");
    setPEditRole(pl.role || "All-rounder");
    setPEditEmail(pl.email || "");
    setPEditClub(pl.club || "JBSC");
    setPEditPhotoUrl(pl.photoUrl || "");
    setPEditPhotoZoom(Number(pl.photoZoom ?? 1));
    setPEditPhotoX(Number(pl.photoX ?? 0));
    setPEditPhotoY(Number(pl.photoY ?? 0));
  };

  // क्रॉप केलेला खेळाडूचा फोटो किंवा संघाचा लोगो ImgBB वर अपलोड करतो
  const handleCroppedUpload = async (croppedFile) => {
    const target = cropperState?.target;
    setCropperState(null);
    if (!croppedFile) return;

    if (target === "player") {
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
    } else if (target === "team") {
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
    }
  };

  // खेळाडूचे बदल लोकल स्टोरेज, कॅश व Firestore 'master_players' मध्ये सेव्ह करतो
  const handleSavePlayerEdit = async (pl) => {
    const cleanName = pEditName.trim();
    if (!cleanName) {
      showError("नाव आवश्यक", "खेळाडूचे नाव लिहा.");
      return;
    }

    const cleanMob = normalizeMobile10(pEditMobile);
    const cleanCode = normalizePlayerIdCode(pEditCode) || pl.playerCode || "";
    const cleanEmail = String(pEditEmail || "").trim().toLowerCase();
    const cleanClub = normalizeClubId(pEditClub, "JBSC");
    const cleanPhoto = pEditPhotoUrl.trim();
    const photoMeta = {
      photoUrl: cleanPhoto,
      photoZoom: Number(pEditPhotoZoom || 1),
      photoX: Number(pEditPhotoX || 0),
      photoY: Number(pEditPhotoY || 0)
    };

    if (pl.localId) {
      updateLocalPlayerRecord(pl.localId, {
        name: cleanName,
        playerCode: cleanCode,
        mobile: cleanMob,
        role: pEditRole,
        email: cleanEmail,
        club: cleanClub,
        ...photoMeta
      });
    } else {
      const created = createPlayer({
        name: cleanName,
        playerCode: cleanCode,
        mobile: cleanMob,
        role: pEditRole,
        ...photoMeta
      });
      if (created?.id) {
        updateLocalPlayerRecord(created.id, {
          email: cleanEmail,
          club: cleanClub,
          ...photoMeta
        });
      }
    }

    if (pl.masterDocId) {
      const patchObj = {
        fullName: cleanName,
        name: cleanName,
        playerId: cleanCode,
        playerCode: cleanCode,
        mobile: cleanMob,
        role: pEditRole,
        email: cleanEmail,
        gmail: cleanEmail,
        club: cleanClub,
        ...photoMeta
      };
      await updateMasterPlayerDocDirect(pl.masterDocId, patchObj);

      const nextCache = masterPlayers.map((item) =>
        item.docId === pl.masterDocId ? { ...item, ...patchObj } : item
      );
      setMasterPlayers(nextCache);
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
          ...photoMeta
        });
      } catch (err) {
        console.warn("[MASTER_MGMT_UPSERT_PLAYER]", err);
      }
    }

    setEditingPlayerKey("");
    reloadLocalLists();
    showSuccess("अपडेट झाले", `${cleanName} ची माहिती व फोटो सेव्ह झाला.`);
  };

  // निवडलेल्या संघाची माहिती एडिट फॉर्ममध्ये भरते
  const beginEditTeam = (tm) => {
    setEditingTeamId(tm.id);
    setTEditName(tm.name || "");
    setTEditShortName(tm.shortName || "");
    setTEditPlace(tm.place || "");
    setTEditClub(normalizeClubId(tm.club || tm.clubId, "JBSC"));
    setTEditSlogan(tm.slogan || "");
    setTEditLogoUrl(tm.logoUrl || "");
  };

  // संघाचे बदल Club Master मध्ये सेव्ह करतो (त्याच क्लबमध्ये डुप्लिकेट नावासह)
  const handleSaveTeamEdit = async (teamId) => {
    const cleanName = tEditName.trim();
    if (!cleanName) {
      showError("नाव आवश्यक", "संघाचे नाव लिहा.");
      return;
    }

    const targetClub = normalizeClubId(tEditClub, "JBSC");
    const dup = findDuplicateTeamInClub(targetClub, cleanName, teamId);
    if (dup) {
      showError(
        "डुप्लिकेट संघ नाव",
        `"${targetClub}" क्लबमध्ये "${cleanName}" हा संघ आधीच अस्तित्वात आहे.`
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
    reloadLocalLists();
    showSuccess("संघ अपडेट झाला", `${cleanName} (${targetClub}) सेव्ह झाला.`);
  };

  // नवीन Player किंवा Club-wise Master Team तयार करतो
  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    const cleanName = qName.trim();
    if (!cleanName) {
      showError("नाव आवश्यक", "कृपया नाव लिहा.");
      return;
    }
    const clubVal = normalizeClubId(
      selectedClub !== "ALL" ? selectedClub : qClub,
      "JBSC"
    );

    if (activeTab === "players") {
      const mob = normalizeMobile10(qMobileOrPlace);
      const created = createPlayer({
        name: cleanName,
        mobile: mob,
        role: qShortOrRole || "All-rounder"
      });
      if (created?.id) {
        updateLocalPlayerRecord(created.id, { club: clubVal });
      }
      if (mob.length === 10) {
        try {
          await upsertJbscMasterPlayer({
            mobile: mob,
            fullName: cleanName,
            role: qShortOrRole || "All-rounder",
            club: clubVal
          });
        } catch {}
      }
      await syncMasterDataFromCloud(true);
      showSuccess("खेळाडू जोडला", `${cleanName} (${clubVal}) जोडला गेला.`);
    } else {
      const res = await upsertClubMasterTeam(
        clubVal,
        {
          name: cleanName,
          shortName: (qShortOrRole || cleanName.slice(0, 3)).toUpperCase(),
          place: qMobileOrPlace.trim(),
          club: clubVal,
          clubId: clubVal
        },
        {
          source: "master_quick_add",
          preventDuplicateInClub: true,
          syncFirestore: true
        }
      );

      if (!res?.ok && res?.reason === "DUPLICATE_IN_CLUB") {
        showError(
          "डुप्लिकेट संघ नाव",
          `"${clubVal}" क्लबमध्ये "${cleanName}" हा संघ आधीच आहे.`
        );
        return;
      }

      showSuccess("संघ जोडला", `${cleanName} (${clubVal}) Master मध्ये सेव्ह झाला.`);
    }

    setQName("");
    setQMobileOrPlace("");
    setShowQuickAdd(false);
    reloadLocalLists();
  };
  // === SECTION 03: EDIT, CROPPER & CACHE-SAFE SAVE HANDLERS END ===

  return (
    <div className="space-y-3 text-white text-xs">
      {/* === SECTION 04: HEADER, TABS, CHIPS & DROPDOWN FILTERS START === */}
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-sm text-amber-300 truncate">
                  Master Database
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/35 text-[10px] font-black shrink-0">
                  SUPERADMIN
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {lastSyncedAt
                  ? `Local Cache (0 Reads) • Synced: ${new Date(
                      lastSyncedAt
                    ).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit"
                    })}`
                  : "master_players व Club Master Teams व्यवस्थापन"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => syncMasterDataFromCloud(true)}
              disabled={loadingMaster}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 font-black cursor-pointer disabled:opacity-50"
              title="Cloud मधून नवीनतम Master Players व Master Teams आणा"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingMaster ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setQClub(selectedClub !== "ALL" ? selectedClub : "JBSC");
                setShowQuickAdd((v) => !v);
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
            >
              {showQuickAdd ? "बंद" : "+ नवीन"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setActiveTab("players");
              setEditingPlayerKey("");
              setEditingTeamId("");
            }}
            className={`py-2 rounded-lg font-black flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "players"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Players ({filteredPlayersList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("teams");
              setEditingPlayerKey("");
              setEditingTeamId("");
            }}
            className={`py-2 rounded-lg font-black flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "teams"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Teams ({filteredTeamsList.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {(activeTab === "players"
            ? [
                { id: "ALL", label: "सर्व (All)" },
                { id: "HAS_PHOTO", label: "Photo आहे" },
                { id: "NO_PHOTO", label: "Photo नाही" },
                { id: "HAS_EMAIL", label: "Gmail आहे" },
                { id: "NO_EMAIL", label: "Gmail नाही" }
              ]
            : [
                { id: "ALL", label: "सर्व Teams" },
                { id: "HAS_PHOTO", label: "Logo आहे" },
                { id: "NO_PHOTO", label: "Logo नाही" }
              ]
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setQuickChipFilter(chip.id)}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer transition ${
                quickChipFilter === chip.id
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {activeTab === "players" && (
            <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-2 rounded-xl border border-sky-500/35">
              <Database className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="w-full bg-transparent text-sky-200 font-bold text-xs focus:outline-none"
              >
                <option value="MASTER_ONLY" className="bg-slate-900">
                  Master Players ({masterPlayers.length})
                </option>
                <option value="ALL" className="bg-slate-900">
                  All Players (Master + Local)
                </option>
                <option value="LOCAL_ONLY" className="bg-slate-900">
                  Local Scoring ({localPlayers.length})
                </option>
              </select>
            </div>
          )}

          {activeTab === "players" && (
            <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-2 rounded-xl border border-slate-800">
              <UserCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="w-full bg-transparent text-white font-bold text-xs focus:outline-none"
              >
                <option value="ALL" className="bg-slate-900">
                  सर्व Roles (All Roles)
                </option>
                <option value="All-rounder" className="bg-slate-900">
                  All-rounder
                </option>
                <option value="Batsman" className="bg-slate-900">
                  Batsman
                </option>
                <option value="Bowler" className="bg-slate-900">
                  Bowler
                </option>
                <option value="Wicket-keeper" className="bg-slate-900">
                  Wicket-keeper
                </option>
                <option value="Management" className="bg-slate-900">
                  Management
                </option>
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-2 rounded-xl border border-slate-800">
            <Filter className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <select
              value={selectedClub}
              onChange={(e) => setSelectedClub(e.target.value)}
              className="w-full bg-transparent text-white font-bold text-xs focus:outline-none"
            >
              <option value="ALL" className="bg-slate-900">
                सर्व Clubs (All Clubs)
              </option>
              {clubOptions.map((c) => (
                <option key={c} value={c} className="bg-slate-900">
                  Club: {c}
                </option>
              ))}
            </select>
          </div>

          <div
            className={`${
              activeTab === "players" ? "" : "sm:col-span-3"
            } relative`}
          >
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === "players"
                  ? "नाव, ID, मोबाईल किंवा Gmail शोधा..."
                  : "Team नाव, Short Name किंवा ठिकाण..."
              }
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs"
            />
          </div>
        </div>

        {showQuickAdd && (
          <form
            onSubmit={handleQuickAddSubmit}
            className="bg-slate-950 rounded-xl p-3 border border-amber-400/35 space-y-2.5"
          >
            <div className="text-[11px] font-black text-amber-300">
              {activeTab === "players"
                ? "नवीन Master Player जोडा"
                : "नवीन Club Master Team तयार करा"}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={qName}
                onChange={(e) => setQName(e.target.value)}
                placeholder={
                  activeTab === "players" ? "खेळाडूचे नाव *" : "संघाचे नाव *"
                }
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
              <input
                type="text"
                value={qShortOrRole}
                onChange={(e) => setQShortOrRole(e.target.value)}
                placeholder={
                  activeTab === "players" ? "Role (All-rounder)" : "Short (LL)"
                }
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
              <input
                type="text"
                value={qMobileOrPlace}
                onChange={(e) => setQMobileOrPlace(e.target.value)}
                placeholder={
                  activeTab === "players" ? "मोबाईल (१० अंक)" : "ठिकाण (Place)"
                }
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={qClub}
                onChange={(e) => setQClub(e.target.value)}
                placeholder="Club (उदा. JBSC)"
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white w-36"
              />
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-black cursor-pointer"
              >
                सेव्ह करा
              </button>
            </div>
          </form>
        )}
      </div>
      {/* === SECTION 04: HEADER, TABS, CHIPS & DROPDOWN FILTERS END === */}

      {/* === SECTION 05: TAB 1 — PLAYERS LIST & INLINE EDITOR START === */}
      {activeTab === "players" && (
        <div className="space-y-2">
          {loadingMaster && (
            <div className="text-[11px] text-amber-300 px-1">
              Firestore master_players लोड होत आहेत...
            </div>
          )}

          {paginatedPlayers.length > 0 ? (
            paginatedPlayers.map((pl, idx) => {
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
                        onOpenPlayerProfile(
                          pl.localId || pl.playerCode || pl.name
                        )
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

                      {/* Existing Photo Zoom & Position Adjuster */}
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
                              <span>
                                Zoom: {Number(pEditPhotoZoom).toFixed(2)}x
                              </span>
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
                              onChange={(e) =>
                                setPEditPhotoZoom(Number(e.target.value))
                              }
                              className="w-full accent-amber-400 cursor-pointer"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="range"
                                min="-60"
                                max="60"
                                step="2"
                                value={pEditPhotoX}
                                onChange={(e) =>
                                  setPEditPhotoX(Number(e.target.value))
                                }
                                className="w-full accent-sky-400 cursor-pointer"
                              />
                              <input
                                type="range"
                                min="-60"
                                max="60"
                                step="2"
                                value={pEditPhotoY}
                                onChange={(e) =>
                                  setPEditPhotoY(Number(e.target.value))
                                }
                                className="w-full accent-emerald-400 cursor-pointer"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Mobile-Safe Photo URL + Crop Photo & Save Player Buttons */}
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
                              {uploadingPlayerPhoto
                                ? "Uploading..."
                                : "Photo & Crop"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingPlayerPhoto}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  setCropperState({ file, target: "player" });
                                }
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
            })
          ) : (
            <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-slate-400">
              निवडलेल्या Filter/Search साठी खेळाडू सापडले नाहीत.
            </div>
          )}
        </div>
      )}
      {/* === SECTION 05: TAB 1 — PLAYERS LIST & INLINE EDITOR END === */}

      {/* === SECTION 06: TAB 2 — TEAMS LIST & INLINE EDITOR START === */}
      {activeTab === "teams" && (
        <div className="space-y-2">
          {paginatedTeams.length > 0 ? (
            paginatedTeams.map((tm, idx) => {
              const isEditing = editingTeamId === tm.id;
              const serialNo = startIndex + idx + 1;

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
                        <div className="font-black text-white truncate">
                          {tm.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {tm.shortName || tm.teamCode}
                          {tm.place ? ` • ${tm.place}` : ""} •{" "}
                          {tm.club || "JBSC"}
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
                          reloadLocalLists();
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
                            Club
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
                              {uploadingTeamLogo
                                ? "Uploading..."
                                : "Logo & Crop"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingTeamLogo}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  setCropperState({ file, target: "team" });
                                }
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
            })
          ) : (
            <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 text-center text-slate-400">
              निवडलेल्या Filter/Search साठी संघ सापडले नाहीत.
            </div>
          )}
        </div>
      )}
      {/* === SECTION 06: TAB 2 — TEAMS LIST & INLINE EDITOR END === */}

      {/* === SECTION 07: PAGINATION CONTROLS BAR START === */}
      {activeDatasetLength > PAGE_SIZE && (
        <div className="bg-slate-900 rounded-2xl px-3.5 py-2.5 border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-black cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>

          <span className="font-bold text-slate-300">
            Page <strong className="text-amber-300">{safePage}</strong> of{" "}
            {totalPages} ({activeDatasetLength})
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-black cursor-pointer disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* === SECTION 07: PAGINATION CONTROLS BAR END === */}

      {/* === SECTION 08: FACE CROP / ZOOM / POSITION MODAL START === */}
      {cropperState && (
        <FaceCropperModal
          file={cropperState.file}
          title={
            cropperState.target === "player"
              ? "Player Face Crop & Zoom"
              : "Team Logo Crop & Zoom"
          }
          onCancel={() => setCropperState(null)}
          onConfirm={handleCroppedUpload}
        />
      )}
      {/* === SECTION 08: FACE CROP / ZOOM / POSITION MODAL END === */}
    </div>
  );
}

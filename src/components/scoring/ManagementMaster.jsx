// src/components/scoring/ManagementMaster.jsx
import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Search,
  UserCheck,
  Shield,
  Building2,
  Filter,
  Database,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon
} from "lucide-react";
import {
  getTournaments,
  getPlayers,
  createPlayer
} from "../../services/scoringLocalEngine";
import {
  upsertJbscMasterPlayer,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import {
  getClubTeams,
  upsertClubMasterTeam,
  hydrateMasterTeamsLocalFirst
} from "../../services/teamMasterService";
import {
  readClubsCache,
  hydrateClubsLocalFirst,
  fetchUserRoleFromUsersCollection,
  resolveScoringPermissions,
  normalizeClubId
} from "../../services/clubAccessService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { USER_ROLES } from "../../config/constants";
import FaceCropperModal from "./FaceCropperModal";
import ManagementClub from "./ManagementClub";
import ManagementTeams from "./ManagementTeams";
import ManagementPlayers from "./ManagementPlayers";
import {
  PAGE_SIZE,
  readMasterPlayersCache,
  writeMasterPlayersCache,
  updateLocalPlayerRecord,
  collectAvailableClubs,
  fetchAllMasterPlayersCollection
} from "../../services/masterManagementHelpers";
import { showSuccess, showError } from "../../utils/alert";

// सब-कॉम्पोनेंट्स बाहेरून थेट वापरता यावेत म्हणून re-export
export { ManagementClub, ManagementTeams, ManagementPlayers };

// Club ID (उदा. JBSC-C101), shortName (उदा. JBSC) आणि name साठी जुळणारी सर्व संभाव्य मूल्ये गोळा करतो
function expandClubIdentifiers(rawVal = "", clubsList = []) {
  const clean = String(rawVal || "").trim().toLowerCase();
  if (!clean) return new Set();

  const tokens = new Set([clean]);
  const prefixPart = clean.split(/[-_]/)[0]?.trim();
  if (prefixPart) tokens.add(prefixPart);

  (clubsList || []).forEach((c) => {
    const cId = String(c?.id || "").trim().toLowerCase();
    const cShort = String(c?.shortName || "").trim().toLowerCase();
    const cName = String(c?.name || "").trim().toLowerCase();
    const cPrefix = cId.split(/[-_]/)[0]?.trim();

    if (
      clean === cId ||
      (cShort && clean === cShort) ||
      (cName && clean === cName) ||
      (prefixPart &&
        (prefixPart === cShort ||
          prefixPart === cPrefix ||
          cId.startsWith(`${prefixPart}-`) ||
          cId.startsWith(`${prefixPart}_`)))
    ) {
      if (cId) tokens.add(cId);
      if (cShort) tokens.add(cShort);
      if (cName) tokens.add(cName);
    }
  });

  return tokens;
}

// रेकॉर्डमधील club/clubId निवडलेल्या Club स्कोपशी जुळतो का ते तपासतो
function isClubScopeMatch(recordClubs = [], scopeVal = "", clubsList = []) {
  const cleanScope = String(scopeVal || "").trim().toLowerCase();
  if (!cleanScope || cleanScope === "all") return true;

  const allowedTokens = expandClubIdentifiers(cleanScope, clubsList);
  const recList = (Array.isArray(recordClubs) ? recordClubs : [recordClubs])
    .map((x) => String(x || "").trim().toLowerCase())
    .filter(Boolean);

  if (recList.length === 0) return false;
  return recList.some((rVal) => allowedTokens.has(rVal));
}

// Club | Teams | Players एकत्र करणारी मुख्य ManagementMaster स्क्रीन
export default function ManagementMaster({
  isSuperAdmin = false,
  currentUser = null,
  onBack = null,
  onOpenPlayerProfile = null
}) {
  // #region SECTION 01: ROLE PERMISSIONS, STATE & CACHE HYDRATION
  // === SECTION 01: ROLE PERMISSIONS, STATE & CACHE HYDRATION START ===
  // Firestore 'users' कलेक्शनमधून आलेला रोल साठवण्यासाठी स्टेट
  const [resolvedRoleFromUsers, setResolvedRoleFromUsers] = useState("");

  // prop किंवा Firestore 'users' रोलनुसार अंतिम SuperAdmin स्थिती ठरवतो
  const effectiveIsSuperAdmin =
    Boolean(isSuperAdmin) || resolvedRoleFromUsers === USER_ROLES.SUPERADMIN;

  // सध्याच्या युझरच्या Scoring परवानग्या काढतो (डिफॉल्ट क्लब नाही)
  const perms = resolveScoringPermissions({
    isSuperAdmin: effectiveIsSuperAdmin,
    firestoreRole: resolvedRoleFromUsers,
    userEmail: currentUser?.email || "",
    activeClubId: ""
  });
  const isClubAdmin =
    !effectiveIsSuperAdmin && perms.role === USER_ROLES.CLUB_ADMIN;

  // ClubAdmin असल्यास फक्त त्याच्याच Club ID वर लॉक करतो
  const lockedClubId = isClubAdmin
    ? normalizeClubId(perms.assignedClubId, "")
    : "";

  // मुख्य टॅब ("club" | "teams" | "players") आणि फिल्टर/सर्च/पेजिनेशन स्टेट्स
  const [activeTab, setActiveTab] = useState("club");
  const [sourceFilter, setSourceFilter] = useState("MASTER_ONLY");
  const [quickChipFilter, setQuickChipFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [selectedClub, setSelectedClub] = useState(() =>
    isClubAdmin ? lockedClubId : "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  // Clubs, Tournaments, Teams आणि Players (Local + Master Cache) स्टेट्स
  const [clubs, setClubs] = useState(() => readClubsCache());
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

  // Cropper Modal स्टेट, Register Club फॉर्म टॉगल आणि Quick Add (+ नवीन) फॉर्म स्टेट्स
  const [cropperState, setCropperState] = useState(null);
  const [showClubRegisterForm, setShowClubRegisterForm] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  // Players Quick Add स्टेट्स
  const [qName, setQName] = useState("");
  const [qShortOrRole, setQShortOrRole] = useState("All-rounder");
  const [qMobileOrPlace, setQMobileOrPlace] = useState("");
  const [qClub, setQClub] = useState(() =>
    isClubAdmin ? lockedClubId : ""
  );

  // Common Team Entry Fields स्टेट्स (Management Teams साठी)
  const [qTeamName, setQTeamName] = useState("");
  const [qTeamShort, setQTeamShort] = useState("");
  const [qTeamPlace, setQTeamPlace] = useState("");
  const [qTeamSlogan, setQTeamSlogan] = useState("");
  const [qTeamLogoUrl, setQTeamLogoUrl] = useState("");
  const [uploadingQuickTeamLogo, setUploadingQuickTeamLogo] = useState(false);

  // लोकल स्टोरेज/कॅशमधील Clubs, Tournaments, Teams व Players ताजे करतो
  const reloadLocalLists = () => {
    const cachedClubs = readClubsCache();
    setClubs(cachedClubs);
    setTournaments(getTournaments());
    const firstClubId = cachedClubs[0]?.id || cachedClubs[0]?.name || "";
    setTeams(getClubTeams(firstClubId, { includeAllClubs: true }));
    setLocalPlayers(getPlayers());
  };

  // कॅश उपलब्ध असल्यास 0-Read ने लोड करतो; force=true दिल्यावरच Firestore मधून सिंक करतो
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
          `${cleanList.length} Players व ${teamSync?.teams?.length || 0} Teams सिंक झाले.`
        );
      }
    } catch (err) {
      console.warn("[MANAGEMENT_MASTER_SYNC]", err);
    } finally {
      setLoadingMaster(false);
    }
  };

  // ClubAdmin साठी निवडलेला Club आणि Quick Add Club आपोआप लॉक ठेवतो
  useEffect(() => {
    if (isClubAdmin && lockedClubId) {
      setSelectedClub(lockedClubId);
      setQClub(lockedClubId);
    }
  }, [isClubAdmin, lockedClubId]);

  // Firestore 'users' कलेक्शनमधून रोल व 'scoring_clubs' कॅश-फर्स्ट लोड करतो
  useEffect(() => {
    let active = true;
    (async () => {
      const userDoc = await fetchUserRoleFromUsersCollection(
        currentUser?.email || "",
        currentUser?.uid || ""
      );
      if (active && userDoc?.role) {
        setResolvedRoleFromUsers(String(userDoc.role).toLowerCase());
      }
      const clubRes = await hydrateClubsLocalFirst({ force: false });
      if (active && Array.isArray(clubRes?.clubs)) {
        setClubs(clubRes.clubs);
      }
    })();
    return () => {
      active = false;
    };
  }, [isSuperAdmin, currentUser?.email, currentUser?.uid]);

  // पहिल्या रेंडरवर लोकल व कॅश डेटा लोड करतो
  useEffect(() => {
    reloadLocalLists();
    syncMasterDataFromCloud(false);
  }, []);

  // टॅब, फिल्टर किंवा सर्च बदलल्यावर पहिल्या पानावर (Page 1) आणतो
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
  // === SECTION 01: ROLE PERMISSIONS, STATE & CACHE HYDRATION END ===
  // #endregion

  // #region SECTION 02: MERGED DATA & CLUB-WISE FILTER MEMOS
  // === SECTION 02: MERGED DATA & CLUB-WISE FILTER MEMOS START ===
  // प्रभावी Club स्कोप: ClubAdmin साठी स्वतःचा Club, SuperAdmin साठी निवडलेला Club किंवा ALL
  const effectiveClubScope = isClubAdmin ? lockedClubId : selectedClub;

  // उपलब्ध Clubs ची यादी तयार करतो (फक्त डेटाबेस/कॅश व रेकॉर्ड्समधील क्लब्स; कोणताही डिफॉल्ट नाही)
  const clubOptions = useMemo(() => {
    const collected = collectAvailableClubs(tournaments, teams, [
      ...localPlayers,
      ...masterPlayers
    ]);
    const fromClubs = (clubs || []).map((c) => c.id || c.name).filter(Boolean);
    const merged = Array.from(new Set([...fromClubs, ...collected]));
    if (isClubAdmin && lockedClubId) {
      return merged.filter((c) =>
        isClubScopeMatch([c], lockedClubId, clubs)
      );
    }
    return merged;
  }, [
    clubs,
    tournaments,
    teams,
    localPlayers,
    masterPlayers,
    isClubAdmin,
    lockedClubId
  ]);

  // Master Players आणि Local Players एकत्र करून एकसंध यादी तयार करतो
  const allNormalizedPlayers = useMemo(() => {
    const map = new Map();

    (masterPlayers || []).forEach((mp) => {
      const rawCode = mp.playerId || mp.playerCode || mp.code || mp.docId || "";
      const code = normalizePlayerIdCode(rawCode) || String(rawCode).trim();
      const mob = normalizeMobile10(mp.mobile || mp.phone || mp.whatsapp || "");
      const name = String(mp.fullName || mp.name || mp.playerName || "").trim();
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

      const playerClub = String(
        mp.club || mp.clubId || mp.mandal || localMatch?.club || ""
      ).trim();
      const playerClubIds = Array.from(
        new Set(
          [
            ...(Array.isArray(mp.clubIds) ? mp.clubIds : []),
            ...(Array.isArray(localMatch?.clubIds) ? localMatch.clubIds : []),
            playerClub
          ].filter(Boolean)
        )
      );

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
        club: playerClub,
        clubIds: playerClubIds,
        clubProfiles: mp.clubProfiles || localMatch?.clubProfiles || {},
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
      const pClub = String(lp.club || lp.clubId || "").trim();

      map.set(key, {
        rowKey: lp.id || key,
        localId: lp.id || "",
        masterDocId: "",
        playerCode: code,
        name: name || "Player",
        mobile: mob,
        role: lp.role || "All-rounder",
        email: lp.email || lp.gmail || "",
        club: pClub,
        clubIds: Array.from(
          new Set(
            [...(Array.isArray(lp.clubIds) ? lp.clubIds : []), pClub].filter(
              Boolean
            )
          )
        ),
        clubProfiles: lp.clubProfiles || {},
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

  // Source, Photo/Email Chip, Role, Club आणि Search नुसार Players फिल्टर करतो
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

      const itemClubs =
        Array.isArray(item.clubIds) && item.clubIds.length > 0
          ? item.clubIds
          : item.club
          ? [item.club]
          : [];
      if (!isClubScopeMatch(itemClubs, effectiveClubScope, clubs)) {
        return false;
      }

      if (!q) return true;
      const hay = `${item.name || ""} ${item.playerCode || ""} ${
        item.mobile || ""
      } ${item.role || ""} ${item.email || ""} ${item.club || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [
    allNormalizedPlayers,
    sourceFilter,
    quickChipFilter,
    roleFilter,
    effectiveClubScope,
    searchQuery,
    clubs
  ]);

  // Club, Logo Chip आणि Search नुसार Teams फिल्टर करतो
  const filteredTeamsList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseTeams =
      effectiveClubScope === "ALL"
        ? teams
        : (teams || []).filter((tm) =>
            isClubScopeMatch([tm?.club, tm?.clubId], effectiveClubScope, clubs)
          );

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
  }, [teams, effectiveClubScope, quickChipFilter, searchQuery, clubs]);
  // === SECTION 02: MERGED DATA & CLUB-WISE FILTER MEMOS END ===
  // #endregion

  // #region SECTION 03: QUICK ADD HANDLER & PAGINATION MEMOS
  // === SECTION 03: QUICK ADD HANDLER & PAGINATION MEMOS START ===
  // Quick Add मध्ये संघाचा लोगो क्रॉप व ImgBB वर अपलोड करतो
  const handleQuickTeamLogoCropUpload = (file) => {
    if (!file) return;
    if (typeof setCropperState === "function") {
      setCropperState({
        file,
        title: "Team Logo Crop & Zoom",
        onDone: async (croppedFile) => {
          if (!croppedFile) return;
          setUploadingQuickTeamLogo(true);
          try {
            const url = await uploadToImgbb(croppedFile, {
              maxWidth: 400,
              quality: 0.82,
              namePrefix: `LOGO_${qTeamShort || qTeamName || "TEAM"}`
            });
            setQTeamLogoUrl(url);
            showSuccess("लोगो अपलोड", "क्रॉप केलेला लोगो अपलोड झाला.");
          } catch (err) {
            showError("अपलोड त्रुटी", err.message || "लोगो अपलोड करता आला नाही.");
          } finally {
            setUploadingQuickTeamLogo(false);
          }
        }
      });
    }
  };

  // नवीन Player किंवा Club-wise Master Team झटपट तयार करतो (डिफॉल्ट क्लब नाही)
  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();

    const fallbackClub = clubs[0]?.id || clubs[0]?.name || "";
    const clubVal = normalizeClubId(
      isClubAdmin
        ? lockedClubId
        : effectiveClubScope !== "ALL"
        ? effectiveClubScope
        : qClub,
      fallbackClub
    );

    if (activeTab === "players") {
      const cleanName = qName.trim();
      if (!cleanName) {
        showError("नाव आवश्यक", "कृपया खेळाडूचे नाव लिहा.");
        return;
      }

      const mob = normalizeMobile10(qMobileOrPlace);
      const created = createPlayer({
        name: cleanName,
        mobile: mob,
        role: qShortOrRole || "All-rounder"
      });
      if (created?.id) {
        updateLocalPlayerRecord(created.id, {
          club: clubVal,
          clubIds: clubVal ? [clubVal] : []
        });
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
      showSuccess("खेळाडू जोडला", `${cleanName} जोडला गेला.`);
      setQName("");
      setQMobileOrPlace("");
    } else if (activeTab === "teams") {
      const cleanTeamName = qTeamName.trim();
      if (!cleanTeamName) {
        showError("नाव आवश्यक", "कृपया संघाचे नाव लिहा.");
        return;
      }

      const res = await upsertClubMasterTeam(
        clubVal,
        {
          name: cleanTeamName,
          shortName: (
            qTeamShort.trim() || cleanTeamName.slice(0, 3)
          ).toUpperCase(),
          place: qTeamPlace.trim(),
          slogan: qTeamSlogan.trim(),
          logoUrl: qTeamLogoUrl.trim(),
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
          `"${clubVal || "क्लब"}" मध्ये "${cleanTeamName}" हा संघ आधीच आहे.`
        );
        return;
      }

      showSuccess("संघ जोडला", `${cleanTeamName} Master मध्ये सेव्ह झाला.`);
      setQTeamName("");
      setQTeamShort("");
      setQTeamPlace("");
      setQTeamSlogan("");
      setQTeamLogoUrl("");
    }

    setShowQuickAdd(false);
    reloadLocalLists();
  };

  // Pagination मोजणी व सध्याच्या पानावरील रेकॉर्ड्स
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

  // Role बॅज मजकूर
  const roleBadgeLabel = effectiveIsSuperAdmin
    ? "SUPERADMIN"
    : isClubAdmin
    ? `CLUB ADMIN (${lockedClubId})`
    : "MASTER VIEW";
  // === SECTION 03: QUICK ADD HANDLER & PAGINATION MEMOS END ===
  // #endregion

  return (
    <div className="space-y-3 text-white text-xs">
      {/* #region SECTION 04: HEADER & 3-TAB BAR */}
      {/* === SECTION 04: HEADER & 3-TAB BAR START === */}
      <div className="bg-slate-900 rounded-2xl p-3.5 border border-slate-800 space-y-3">
        {/* Top Header: Back, Title, Role Badge, Refresh & Top Action Button */}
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
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-black text-sm text-amber-300 truncate">
                  Management Master
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[10px] font-black shrink-0">
                  {roleBadgeLabel}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {lastSyncedAt
                  ? `Local Cache • Synced: ${new Date(
                      lastSyncedAt
                    ).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit"
                    })}`
                  : "Club, Teams आणि Players व्यवस्थापन"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => syncMasterDataFromCloud(true)}
              disabled={loadingMaster}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 font-black cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingMaster ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {/* Club टॅबवर SuperAdmin साठी वरच Register Club बटण */}
            {activeTab === "club" && effectiveIsSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowClubRegisterForm((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                {showClubRegisterForm ? "बंद" : "+ Register Club"}
              </button>
            )}

            {/* Teams / Players टॅबवर + नवीन बटण */}
            {activeTab !== "club" && (
              <button
                type="button"
                onClick={() => {
                  const firstClub = clubs[0]?.id || clubs[0]?.name || "";
                  setQClub(
                    isClubAdmin
                      ? lockedClubId
                      : effectiveClubScope !== "ALL"
                      ? effectiveClubScope
                      : firstClub
                  );
                  setShowQuickAdd((v) => !v);
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
              >
                {showQuickAdd ? "बंद" : "+ नवीन"}
              </button>
            )}
          </div>
        </div>

        {/* 3 Main Tabs: Club | Teams | Players */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setActiveTab("club");
              setShowQuickAdd(false);
            }}
            className={`py-2 rounded-lg font-black flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "club"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Club</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("teams");
              setShowClubRegisterForm(false);
              setShowQuickAdd(false);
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

          <button
            type="button"
            onClick={() => {
              setActiveTab("players");
              setShowClubRegisterForm(false);
              setShowQuickAdd(false);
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
        </div>
        {/* === SECTION 04: HEADER & 3-TAB BAR END === */}
        {/* #endregion */}

        {/* #region SECTION 05: TEAMS & PLAYERS FILTERS + QUICK ADD */}
        {/* === SECTION 05: TEAMS & PLAYERS FILTERS + QUICK ADD START === */}
        {activeTab !== "club" && (
          <>
            {/* Quick Filter Chips (Photo / Logo / Gmail) */}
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

            {/* Source, Role, Club Filter & Search Input (मोबाईलवर २-२ ची मांडणी) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {activeTab === "players" && (
                <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-2 rounded-xl border border-sky-500/35 min-w-0">
                  <Database className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    className="w-full bg-transparent text-sky-200 font-bold text-[11px] sm:text-xs focus:outline-none truncate"
                  >
                    <option value="MASTER_ONLY" className="bg-slate-900">
                      Master ({masterPlayers.length})
                    </option>
                    <option value="ALL" className="bg-slate-900">
                      All (Master + Local)
                    </option>
                    <option value="LOCAL_ONLY" className="bg-slate-900">
                      Local ({localPlayers.length})
                    </option>
                  </select>
                </div>
              )}

              {activeTab === "players" && (
                <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-2 rounded-xl border border-slate-800 min-w-0">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="w-full bg-transparent text-white font-bold text-[11px] sm:text-xs focus:outline-none truncate"
                  >
                    <option value="ALL" className="bg-slate-900">
                      सर्व Roles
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

              {effectiveIsSuperAdmin ? (
                <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-2 rounded-xl border border-slate-800 min-w-0">
                  <Filter className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <select
                    value={selectedClub}
                    onChange={(e) => setSelectedClub(e.target.value)}
                    className="w-full bg-transparent text-white font-bold text-[11px] sm:text-xs focus:outline-none truncate"
                  >
                    <option value="ALL" className="bg-slate-900">
                      सर्व Clubs
                    </option>
                    {clubOptions.map((c) => (
                      <option key={c} value={c} className="bg-slate-900">
                        Club: {c}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-2 rounded-xl border border-amber-500/30 text-amber-200 font-bold truncate">
                  <span>Club: {lockedClubId}</span>
                </div>
              )}

              <div
                className={`${
                  activeTab === "players" ? "" : "lg:col-span-2"
                } relative min-w-0`}
              >
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === "players"
                      ? "नाव, ID, मोबाईल, Gmail..."
                      : "Team नाव, Short किंवा ठिकाण..."
                  }
                  className="w-full pl-8 pr-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-[11px] sm:text-xs"
                />
              </div>
            </div>

            {/* Quick Add Inline Form (+ नवीन): Teams साठी कॉमन Team Fields */}
            {showQuickAdd && activeTab === "teams" && (
              <form
                onSubmit={handleQuickAddSubmit}
                className="bg-slate-950 rounded-xl p-3 border border-amber-400/35 space-y-2.5"
              >
                <div className="font-black text-amber-300 text-[11px]">
                  नवीन संघ तयार करा (Master Team)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Team Name *
                    </label>
                    <input
                      type="text"
                      value={qTeamName}
                      onChange={(e) => setQTeamName(e.target.value)}
                      placeholder="उदा. Lohgad Lions"
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Short Name (उदा. LL)
                    </label>
                    <input
                      type="text"
                      value={qTeamShort}
                      onChange={(e) =>
                        setQTeamShort(e.target.value.toUpperCase())
                      }
                      placeholder="उदा. MI / LL"
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Place (ठिकाण)
                    </label>
                    <input
                      type="text"
                      value={qTeamPlace}
                      onChange={(e) => setQTeamPlace(e.target.value)}
                      placeholder="उदा. Mumbai / Pune"
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Club (उदा. JBSC-C101)
                    </label>
                    {effectiveIsSuperAdmin ? (
                      <input
                        type="text"
                        list="master-quick-team-clubs"
                        value={qClub}
                        onChange={(e) => setQClub(e.target.value)}
                        placeholder="Club ID निवडा किंवा टाका"
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      />
                    ) : (
                      <div className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-amber-300 font-bold">
                        {lockedClubId}
                      </div>
                    )}
                    <datalist id="master-quick-team-clubs">
                      {(clubs || []).map((c) => (
                        <option key={c.id || c.name} value={c.id || c.name}>
                          {c.name || c.id}
                        </option>
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    Slogan / Tagline (पर्यायी)
                  </label>
                  <input
                    type="text"
                    value={qTeamSlogan}
                    onChange={(e) => setQTeamSlogan(e.target.value)}
                    placeholder="उदा. खेळ जिद्दीचा • Play Bold"
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[10px] text-slate-400">
                    Team Logo (ImgBB Crop & Upload किंवा URL)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {qTeamLogoUrl && (
                      <img
                        src={qTeamLogoUrl}
                        alt="Team Logo Preview"
                        className="w-9 h-9 rounded-full object-cover border border-amber-400/60 shrink-0"
                      />
                    )}
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-black cursor-pointer shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>
                        {uploadingQuickTeamLogo
                          ? "Uploading..."
                          : "Logo & Crop"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingQuickTeamLogo}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          handleQuickTeamLogoCropUpload(file);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>

                    <input
                      type="text"
                      value={qTeamLogoUrl}
                      onChange={(e) => setQTeamLogoUrl(e.target.value)}
                      placeholder="किंवा Logo URL..."
                      className="flex-1 min-w-[160px] px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowQuickAdd(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                  >
                    रद्द करा
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
                  >
                    संघ सेव्ह करा
                  </button>
                </div>
              </form>
            )}

            {/* Quick Add Inline Form (+ नवीन): Players साठी */}
            {showQuickAdd && activeTab === "players" && (
              <form
                onSubmit={handleQuickAddSubmit}
                className="bg-slate-950 rounded-xl p-3 border border-amber-400/35 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={qName}
                    onChange={(e) => setQName(e.target.value)}
                    placeholder="खेळाडूचे नाव *"
                    className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="text"
                    value={qShortOrRole}
                    onChange={(e) => setQShortOrRole(e.target.value)}
                    placeholder="Role (All-rounder)"
                    className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="text"
                    value={qMobileOrPlace}
                    onChange={(e) => setQMobileOrPlace(e.target.value)}
                    placeholder="मोबाईल (१० अंक)"
                    className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  {effectiveIsSuperAdmin ? (
                    <input
                      type="text"
                      value={qClub}
                      onChange={(e) => setQClub(e.target.value)}
                      placeholder="Club ID (उदा. JBSC-C101)"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white w-44"
                    />
                  ) : (
                    <span className="text-amber-300 font-bold">
                      Club: {lockedClubId}
                    </span>
                  )}
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-black cursor-pointer"
                  >
                    सेव्ह करा
                  </button>
                </div>
              </form>
            )}
          </>
        )}
        {/* === SECTION 05: TEAMS & PLAYERS FILTERS + QUICK ADD END === */}
        {/* #endregion */}
      </div>

      {/* #region SECTION 06: ACTIVE TAB BODY (CLUB / TEAMS / PLAYERS) */}
      {/* === SECTION 06: ACTIVE TAB BODY (CLUB / TEAMS / PLAYERS) START === */}
      {activeTab === "club" && (
        <ManagementClub
          clubs={clubs}
          clubOptions={clubOptions}
          isSuperAdmin={effectiveIsSuperAdmin}
          isClubAdmin={isClubAdmin}
          assignedClubId={lockedClubId}
          selectedClub={effectiveClubScope}
          showRegisterForm={showClubRegisterForm}
          onCloseRegisterForm={() => setShowClubRegisterForm(false)}
          onSelectClub={(cid) => {
            if (!isClubAdmin) setSelectedClub(cid);
          }}
          onClubsChanged={() => reloadLocalLists()}
          onRequestCrop={(file, onDone) =>
            setCropperState({ file, title: "Club Logo Crop & Zoom", onDone })
          }
        />
      )}

      {activeTab === "teams" && (
        <ManagementTeams
          teams={paginatedTeams}
          startIndex={startIndex}
          defaultClub={lockedClubId || clubs[0]?.id || ""}
          onRequestCrop={(file, onDone) =>
            setCropperState({ file, title: "Team Logo Crop & Zoom", onDone })
          }
          onReload={reloadLocalLists}
        />
      )}

      {activeTab === "players" && (
        <ManagementPlayers
          players={paginatedPlayers}
          masterPlayers={masterPlayers}
          onUpdateMasterPlayersCache={setMasterPlayers}
          startIndex={startIndex}
          defaultClub={lockedClubId || clubs[0]?.id || ""}
          onOpenPlayerProfile={onOpenPlayerProfile}
          onRequestCrop={(file, onDone) =>
            setCropperState({ file, title: "Player Face Crop & Zoom", onDone })
          }
          onReload={reloadLocalLists}
        />
      )}
      {/* === SECTION 06: ACTIVE TAB BODY (CLUB / TEAMS / PLAYERS) END === */}
      {/* #endregion */}

      {/* #region SECTION 07: PAGINATION CONTROLS */}
      {/* === SECTION 07: PAGINATION CONTROLS START === */}
      {activeTab !== "club" && activeDatasetLength > PAGE_SIZE && (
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
      {/* === SECTION 07: PAGINATION CONTROLS END === */}
      {/* #endregion */}

      {/* #region SECTION 08: FACE / LOGO CROPPER MODAL */}
      {/* === SECTION 08: FACE / LOGO CROPPER MODAL START === */}
      {cropperState && (
        <FaceCropperModal
          file={cropperState.file}
          title={cropperState.title || "Crop & Zoom"}
          onCancel={() => setCropperState(null)}
          onConfirm={async (croppedFile) => {
            const doneFn = cropperState.onDone;
            setCropperState(null);
            if (typeof doneFn === "function") await doneFn(croppedFile);
          }}
        />
      )}
      {/* === SECTION 08: FACE / LOGO CROPPER MODAL END === */}
      {/* #endregion */}
    </div>
  );
}
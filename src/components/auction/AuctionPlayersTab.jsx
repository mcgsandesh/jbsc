// src/components/auction/AuctionPlayersTab.jsx
import React, { useState, useMemo } from "react";
import {
  Plus,
  DownloadCloud,
  Upload,
  Pencil,
  Trash2,
  Image as ImageIcon,
  AlertCircle,
  X,
  RefreshCw,
  GripVertical,
  FolderPlus,
  CheckSquare,
  Square
} from "lucide-react";
import {
  addAuctionPlayer,
  updateAuctionPlayer,
  deleteAuctionPlayer
} from "../../services/auctionService";
import {
  lookupJbscPlayerByMobile,
  normalizeMobile10,
  normalizePlayerIdCode
} from "../../services/playerMasterService";
import { uploadToImgbb } from "../../services/imageUploadService";
import { StagePlayerPhoto } from "./LiveAuctionStage";
import { showSuccess, showError } from "../../utils/alert";

// ============================================================================
// SECTION 01: CONSTANTS & GOOGLE SHEET ROW HELPERS
// ============================================================================
const PLAYER_BG_STYLES = {
  "studio-dark":
    "bg-gradient-to-b from-slate-800 via-slate-900 to-black border-slate-700",
  "warm-amber":
    "bg-gradient-to-b from-amber-900/70 via-orange-950 to-slate-950 border-amber-500/40",
  "clean-slate":
    "bg-gradient-to-b from-slate-200 via-slate-100 to-white border-slate-300"
};

function cleanPoolName(raw = "") {
  return String(raw || "")
    .trim()
    .replace(/^pool\s+/i, "")
    .trim();
}

function extractRowValue(row, keys) {
  if (!row || typeof row !== "object") return "";
  for (const k of keys) {
    if (
      row[k] !== undefined &&
      row[k] !== null &&
      String(row[k]).trim() !== ""
    ) {
      return String(row[k]).trim();
    }
  }
  const entries = Object.entries(row);
  for (const k of keys) {
    const target = k.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, "");
    const found = entries.find(
      ([rk, rv]) =>
        rk
          .toLowerCase()
          .replace(/[^a-z0-9\u0900-\u097f]/g, "")
          .includes(target) &&
        rv !== undefined &&
        rv !== null &&
        String(rv).trim() !== ""
    );
    if (found) return String(found[1]).trim();
  }
  return "";
}

function normalizeRoleForAuction(rawRole) {
  const low = String(rawRole || "").toLowerCase();
  if (
    low.includes("all") ||
    low.includes("round") ||
    low.includes("अष्टपैलू")
  ) {
    return "All-rounder";
  }
  if (low.includes("bat") || low.includes("फलंदाज")) return "Batsman";
  if (low.includes("bowl") || low.includes("गोलंदाज")) return "Bowler";
  if (
    low.includes("keep") ||
    low.includes("wk") ||
    low.includes("यष्टीरक्षक")
  ) {
    return "Wicket-keeper";
  }
  return rawRole?.trim() || "All-rounder";
}

// ============================================================================
// SECTION 02: AUCTION PLAYERS TAB COMPONENT
// ============================================================================
export default function AuctionPlayersTab({
  auction,
  events = [],
  players = [],
  searchQuery = "",
  onReload
}) {
  const base = import.meta.env.BASE_URL;
  const dummyPlayerPhoto = `${base}players/1.jpg`;

  // --- Top Panels & Filter State ---
  const [showAddForm, setShowAddForm] = useState(false);
  const [showEventImportBox, setShowEventImportBox] = useState(false);
  const [showBulkBox, setShowBulkBox] = useState(false);
  const [onlyMissingId, setOnlyMissingId] = useState(false);

  // --- Pools, Drag-and-Drop & Multi-Select State ---
  const [customPools, setCustomPools] = useState(["A", "B"]);
  const [newPoolInput, setNewPoolInput] = useState("");
  const [activePoolFilter, setActivePoolFilter] = useState("ALL");
  const [selectedPlayerIds, setSelectedPlayerIds] = useState([]);
  const [draggedPlayerId, setDraggedPlayerId] = useState("");
  const [dragOverPool, setDragOverPool] = useState("");
  const [movingPool, setMovingPool] = useState(false);

  // --- 1-Click Event Import & Master Sync State ---
  const [selectedImportEventTitle, setSelectedImportEventTitle] = useState(
    events[0]?.title || ""
  );
  const [importingFromEvent, setImportingFromEvent] = useState(false);
  const [syncingMaster, setSyncingMaster] = useState(false);

  // --- Inline Row Edit State ---
  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [playerName, setPlayerName] = useState("");
  const [playerCodeId, setPlayerCodeId] = useState("");
  const [playerRole, setPlayerRole] = useState("All-rounder");
  const [playerPool, setPlayerPool] = useState("A");
  const [playerBase, setPlayerBase] = useState("");
  const [playerMobile, setPlayerMobile] = useState("");
  const [playerPhotoUrl, setPlayerPhotoUrl] = useState("");
  const [photoBgTheme, setPhotoBgTheme] = useState("studio-dark");
  const [uploadingPlayerPhoto, setUploadingPlayerPhoto] = useState(false);
  const [savingRowId, setSavingRowId] = useState(null);

  // --- New Single Player Add State ---
  const [newName, setNewName] = useState("");
  const [newCodeId, setNewCodeId] = useState("");
  const [newRole, setNewRole] = useState("All-rounder");
  const [newPool, setNewPool] = useState("A");
  const [newBase, setNewBase] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const [newBgTheme, setNewBgTheme] = useState("studio-dark");
  const [uploadingNewPhoto, setUploadingNewPhoto] = useState(false);
  const [addingNew, setAddingNew] = useState(false);

  // --- Bulk CSV State ---
  const [csvText, setCsvText] = useState("");

  // --- Derived Pools & Counts ---
  const allPools = useMemo(() => {
    const set = new Set(["A", ...customPools]);
    players.forEach((p) => {
      const cleaned = cleanPoolName(p.pool || "A");
      if (cleaned) set.add(cleaned);
    });
    return Array.from(set);
  }, [players, customPools]);

  const poolCountsMap = useMemo(() => {
    const counts = {};
    allPools.forEach((pool) => {
      counts[pool] = 0;
    });
    players.forEach((p) => {
      const cleaned = cleanPoolName(p.pool || "A") || "A";
      counts[cleaned] = (counts[cleaned] || 0) + 1;
    });
    return counts;
  }, [players, allPools]);

  const missingIdCount = useMemo(
    () => players.filter((p) => !String(p.playerId || "").trim()).length,
    [players]
  );

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p) => {
      const pPool = cleanPoolName(p.pool || "A") || "A";
      if (activePoolFilter !== "ALL" && pPool !== activePoolFilter) return false;
      if (onlyMissingId && String(p.playerId || "").trim()) return false;
      if (!q) return true;
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.role || "").toLowerCase().includes(q) ||
        pPool.toLowerCase().includes(q) ||
        (p.playerId || "").toLowerCase().includes(q) ||
        (p.mobile || "").toLowerCase().includes(q)
      );
    });
  }, [players, searchQuery, onlyMissingId, activePoolFilter]);

  const handleCreatePool = (e) => {
    e?.preventDefault?.();
    const cleaned = cleanPoolName(newPoolInput);
    if (!cleaned) {
      showError("Pool नाव टाका", "उदा. B, C किंवा Icon असे Pool नाव लिहा.");
      return;
    }
    setCustomPools((prev) =>
      prev.includes(cleaned) ? prev : [...prev, cleaned]
    );
    setNewPoolInput("");
    setNewPool(cleaned);
    showSuccess("Pool तयार झाला", `Pool ${cleaned} उपलब्ध केला आहे.`);
  };

  const assignPlayersToPool = async (playerIds = [], targetPool = "") => {
    const cleanTarget = cleanPoolName(targetPool);
    const ids = Array.from(new Set((playerIds || []).filter(Boolean)));
    if (!auction?.id || !cleanTarget || ids.length === 0) return;

    setMovingPool(true);
    try {
      let changed = 0;
      for (const pid of ids) {
        const plObj = players.find((x) => x.id === pid);
        const currentP = cleanPoolName(plObj?.pool || "A") || "A";
        if (currentP === cleanTarget) continue;
        await updateAuctionPlayer(auction.id, pid, { pool: cleanTarget });
        changed++;
      }

      setSelectedPlayerIds([]);
      setDraggedPlayerId("");
      setDragOverPool("");
      await onReload();
      showSuccess(
        "Pool अपडेट झाला",
        `${changed > 0 ? changed : ids.length} खेळाडू Pool ${cleanTarget} मध्ये हलवले.`
      );
    } catch (err) {
      showError("Pool बदलता आला नाही", err.message || "त्रुटी आली.");
    } finally {
      setMovingPool(false);
    }
  };

  const toggleSelectPlayer = (pid) => {
    setSelectedPlayerIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredPlayers.map((p) => p.id);
    const allSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedPlayerIds.includes(id));
    if (allSelected) {
      setSelectedPlayerIds((prev) =>
        prev.filter((id) => !visibleIds.includes(id))
      );
    } else {
      setSelectedPlayerIds((prev) =>
        Array.from(new Set([...prev, ...visibleIds]))
      );
    }
  };

  const cancelRowEdit = () => {
    setEditingPlayerId(null);
    setPlayerName("");
    setPlayerCodeId("");
    setPlayerRole("All-rounder");
    setPlayerPool("A");
    setPlayerBase("");
    setPlayerMobile("");
    setPlayerPhotoUrl("");
  };

  const startRowEdit = (player) => {
    if (editingPlayerId === player.id) {
      cancelRowEdit();
      return;
    }
    setShowAddForm(false);
    setShowBulkBox(false);
    setShowEventImportBox(false);

    setEditingPlayerId(player.id);
    setPlayerName(player.name || "");
    setPlayerCodeId(player.playerId || "");
    setPlayerRole(player.role || "All-rounder");
    setPlayerPool(cleanPoolName(player.pool || "A") || "A");
    setPlayerBase(player.basePrice ?? "");
    setPlayerMobile(player.mobile || "");
    setPlayerPhotoUrl(player.photoUrl || "");
    setPhotoBgTheme(player.photoBgTheme || "studio-dark");
  };

  const handleEditPhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPlayerPhoto(true);
    try {
      const prefix = `${auction?.title || "AUCTION"}_PLAYER_${
        playerName || "PHOTO"
      }`;
      const url = await uploadToImgbb(file, {
        maxWidth: 500,
        quality: 0.8,
        namePrefix: prefix
      });
      setPlayerPhotoUrl(url);
      showSuccess("फोटो अपलोड", "खेळाडूचा फोटो imgbb वर सेव्ह झाला.");
    } catch (err) {
      showError("अपलोड त्रुटी", err.message);
    } finally {
      setUploadingPlayerPhoto(false);
    }
  };

  const handleSaveInlineEdit = async (e, player) => {
    e.preventDefault();
    if (!auction?.id || !player?.id || !playerName.trim()) return;

    setSavingRowId(player.id);
    try {
      const baseVal = Number(playerBase || auction?.basePrice || 2000);
      const finalPhoto = playerPhotoUrl.trim() || dummyPlayerPhoto;
      const cleanMob = normalizeMobile10(playerMobile);
      const cleanCodeId = normalizePlayerIdCode(playerCodeId);
      const cleanPool = cleanPoolName(playerPool) || "A";

      let masterCropRect = null;
      if (cleanMob.length === 10) {
        const masterDoc = await lookupJbscPlayerByMobile(cleanMob).catch(
          () => null
        );
        if (masterDoc?.cropRect) {
          masterCropRect = masterDoc.cropRect;
        }
      }

      await updateAuctionPlayer(auction.id, player.id, {
        name: playerName,
        playerId: cleanCodeId,
        role: playerRole,
        pool: cleanPool,
        basePrice: baseVal,
        mobile: cleanMob,
        photoUrl: finalPhoto,
        photoBgTheme,
        ...(masterCropRect && { cropRect: masterCropRect })
      });

      cancelRowEdit();
      await onReload();
      showSuccess("अपडेट झाले", `${playerName.trim()} ची माहिती अपडेट झाली आहे.`);
    } catch (err) {
      showError("त्रुटी", err.message || "अपडेट करता आले नाही.");
    } finally {
      setSavingRowId(null);
    }
  };

  const handleNewPhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingNewPhoto(true);
    try {
      const url = await uploadToImgbb(file, {
        maxWidth: 500,
        quality: 0.8,
        namePrefix: `${auction?.title || "AUCTION"}_PLAYER_${newName || "NEW"}`
      });
      setNewPhotoUrl(url);
      showSuccess("फोटो अपलोड", "खेळाडूचा फोटो imgbb वर सेव्ह झाला.");
    } catch (err) {
      showError("अपलोड त्रुटी", err.message);
    } finally {
      setUploadingNewPhoto(false);
    }
  };

  const handleAddSinglePlayer = async (e) => {
    e.preventDefault();
    if (!auction?.id || !newName.trim()) return;

    setAddingNew(true);
    try {
      const baseVal = Number(newBase || auction?.basePrice || 2000);
      const finalPhoto = newPhotoUrl.trim() || dummyPlayerPhoto;
      const cleanMob = normalizeMobile10(newMobile);
      const cleanCodeId = normalizePlayerIdCode(newCodeId);
      const cleanPool = cleanPoolName(newPool) || "A";

      let masterCropRect = null;
      if (cleanMob.length === 10) {
        const masterDoc = await lookupJbscPlayerByMobile(cleanMob).catch(
          () => null
        );
        if (masterDoc?.cropRect) {
          masterCropRect = masterDoc.cropRect;
        }
      }

      await addAuctionPlayer(
        auction.id,
        {
          name: newName,
          playerId: cleanCodeId,
          role: newRole,
          pool: cleanPool,
          basePrice: baseVal,
          mobile: cleanMob,
          photoUrl: finalPhoto,
          photoBgTheme: newBgTheme,
          ...(masterCropRect && { cropRect: masterCropRect })
        },
        auction?.basePrice || 2000
      );

      setNewName("");
      setNewCodeId("");
      setNewRole("All-rounder");
      setNewPool(cleanPool);
      setNewBase("");
      setNewMobile("");
      setNewPhotoUrl("");
      setShowAddForm(false);

      await onReload();
      showSuccess("खेळाडू जोडला", "खेळाडू लिलाव यादीत समाविष्ट झाला आहे.");
    } finally {
      setAddingNew(false);
    }
  };

  const handleBulkImport = async () => {
    if (!auction?.id || !csvText.trim()) return;
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let imported = 0;
    for (const line of lines) {
      const parts = line.split(",").map((p) => p.trim());
      if (!parts[0]) continue;
      if (parts[0].toLowerCase() === "name" || parts[0] === "नाव") continue;

      await addAuctionPlayer(
        auction.id,
        {
          name: parts[0],
          role: parts[1] || "All-rounder",
          pool: cleanPoolName(parts[2] || "A") || "A",
          basePrice: Number(parts[3]) || auction?.basePrice || 2000,
          photoUrl: parts[4] || dummyPlayerPhoto,
          mobile: normalizeMobile10(parts[5] || ""),
          playerId: normalizePlayerIdCode(parts[6] || ""),
          photoBgTheme: newBgTheme
        },
        auction?.basePrice || 2000
      );
      imported++;
    }

    setCsvText("");
    setShowBulkBox(false);
    await onReload();
    showSuccess("बल्क इम्पोर्ट पूर्ण", `${imported} खेळाडू जोडले गेले.`);
  };

  const handleSyncFromMaster = async () => {
    if (!auction?.id || !players.length) return;
    setSyncingMaster(true);
    try {
      let updatedCount = 0;

      for (const p of players) {
        const cleanMob = normalizeMobile10(p.mobile || "");
        if (cleanMob.length !== 10) continue;

        const masterDoc = await lookupJbscPlayerByMobile(cleanMob).catch(
          () => null
        );
        if (!masterDoc) continue;

        const patch = {};
        const masterPlayerId = normalizePlayerIdCode(masterDoc.playerId || "");
        if (!String(p.playerId || "").trim() && masterPlayerId) {
          patch.playerId = masterPlayerId;
        }
        if (masterDoc.cropRect) {
          patch.cropRect = masterDoc.cropRect;
        }
        if (
          (!p.photoUrl || p.photoUrl === dummyPlayerPhoto) &&
          masterDoc.photoUrl
        ) {
          patch.photoUrl = masterDoc.photoUrl;
        }

        if (Object.keys(patch).length > 0) {
          await updateAuctionPlayer(auction.id, p.id, patch);
          updatedCount++;
        }
      }

      await onReload();
      showSuccess(
        "Master Sync पूर्ण",
        `${updatedCount} खेळाडूंचा cropRect / Player ID सिंक झाला.`
      );
    } catch (err) {
      showError("Sync त्रुटी", err.message || "Master डेटा सिंक करता आला नाही.");
    } finally {
      setSyncingMaster(false);
    }
  };

  const handleOneClickEventImport = async () => {
    const targetEvent = selectedImportEventTitle || events[0]?.title || "";
    if (!auction?.id || !targetEvent) {
      showError(
        "इव्हेंट निवडा",
        "कृपया ज्या इव्हेंटमधून खेळाडू आणायचे आहेत तो निवडा."
      );
      return;
    }

    const scriptUrl = import.meta.env.VITE_GOOGLE_SHEET_API_URL;
    if (!scriptUrl) {
      showError(
        "API URL नाही",
        "VITE_GOOGLE_SHEET_API_URL कॉन्फिगर केलेले नाही."
      );
      return;
    }

    setImportingFromEvent(true);
    try {
      const res = await fetch(
        `${scriptUrl}?sheet=${encodeURIComponent(targetEvent)}`
      );
      const result = await res.json();

      if (
        !result ||
        result.status !== "success" ||
        !Array.isArray(result.data)
      ) {
        throw new Error("इव्हेंट नोंदणी शीटमधून डेटा मिळाला नाही.");
      }

      const existingMobiles = new Set(
        players.map((p) => normalizeMobile10(p.mobile)).filter(Boolean)
      );
      const existingPlayerIds = new Set(
        players
          .map((p) => String(p.playerId || "").trim().toUpperCase())
          .filter(Boolean)
      );
      const existingNames = new Set(
        players
          .map((p) => String(p.name || "").trim().toLowerCase())
          .filter(Boolean)
      );

      let addedCount = 0;
      let syncedExistingCount = 0;
      let skippedCount = 0;

      for (const row of result.data) {
        const rawName = extractRowValue(row, [
          "Full_Name",
          "fullName",
          "पूर्ण नाव (Full Name)",
          "पूर्ण नाव",
          "नाव"
        ]);
        if (!rawName) continue;

        const rawMobile = extractRowValue(row, [
          "Mobile",
          "mobile",
          "व्हॉट्सॲप नंबर (WhatsApp No)",
          "मोबाईल नंबर",
          "मोबाईल"
        ]);
        const cleanMob = normalizeMobile10(rawMobile);

        const rawRole = extractRowValue(row, [
          "Role",
          "role",
          "भूमिका",
          "मैदानावर तुमची ओळख काय"
        ]);

        if (String(rawRole).toLowerCase().includes("management")) {
          skippedCount++;
          continue;
        }

        let playerId = normalizePlayerIdCode(
          extractRowValue(row, ["JBSC_Player_ID", "playerId"])
        );
        let photoUrl = extractRowValue(row, ["Photo_URL", "photoUrl", "फोटो"]);
        let gmail = extractRowValue(row, ["Gmail", "gmail", "Email", "email"]);
        let cropRect = null;

        if (cleanMob.length === 10) {
          const masterDoc = await lookupJbscPlayerByMobile(cleanMob).catch(
            () => null
          );
          if (masterDoc) {
            if (!playerId && masterDoc.playerId) {
              playerId = normalizePlayerIdCode(masterDoc.playerId);
            }
            if (!photoUrl && masterDoc.photoUrl) photoUrl = masterDoc.photoUrl;
            if (!gmail && masterDoc.gmail) gmail = masterDoc.gmail;
            if (masterDoc.cropRect) cropRect = masterDoc.cropRect;
          }
        }

        const isDuplicate =
          (cleanMob.length === 10 && existingMobiles.has(cleanMob)) ||
          (playerId && existingPlayerIds.has(playerId.toUpperCase())) ||
          existingNames.has(rawName.toLowerCase());

        if (isDuplicate) {
          const matchedExisting = players.find(
            (ep) =>
              (cleanMob.length === 10 &&
                normalizeMobile10(ep.mobile) === cleanMob) ||
              (playerId &&
                String(ep.playerId || "").trim().toUpperCase() ===
                  playerId.toUpperCase()) ||
              String(ep.name || "").trim().toLowerCase() ===
                rawName.toLowerCase()
          );

          if (matchedExisting) {
            const syncPatch = {};
            if (!String(matchedExisting.playerId || "").trim() && playerId) {
              syncPatch.playerId = playerId;
            }
            if (cropRect) {
              syncPatch.cropRect = cropRect;
            }
            if (Object.keys(syncPatch).length > 0) {
              await updateAuctionPlayer(
                auction.id,
                matchedExisting.id,
                syncPatch
              );
              syncedExistingCount++;
            }
          }

          skippedCount++;
          continue;
        }

        await addAuctionPlayer(
          auction.id,
          {
            name: rawName,
            role: normalizeRoleForAuction(rawRole),
            pool: "A",
            basePrice: auction?.basePrice || 2000,
            mobile: cleanMob,
            gmail,
            playerId: playerId || "",
            photoUrl: photoUrl || dummyPlayerPhoto,
            photoBgTheme: newBgTheme,
            ...(cropRect && { cropRect })
          },
          auction?.basePrice || 2000
        );

        if (cleanMob.length === 10) existingMobiles.add(cleanMob);
        if (playerId) existingPlayerIds.add(playerId.toUpperCase());
        existingNames.add(rawName.toLowerCase());
        addedCount++;
      }

      await onReload();
      setShowEventImportBox(false);
      showSuccess(
        "1-Click Import पूर्ण!",
        `${addedCount} नवीन जोडले, ${syncedExistingCount} जुने खेळाडू Master Crop/ID सह सिंक झाले (${skippedCount} वगळलेले).`
      );
    } catch (err) {
      showError(
        "इम्पोर्ट त्रुटी",
        err.message || "इव्हेंटमधून खेळाडू आणता आले नाहीत."
      );
    } finally {
      setImportingFromEvent(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* ====================================================================
          SECTION 03: TOP ACTION BUTTONS, MASTER SYNC & MISSING ID FILTER
         ==================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              cancelRowEdit();
              setShowBulkBox(false);
              setShowEventImportBox(false);
              setShowAddForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? "फॉर्म बंद करा" : "Single खेळाडू"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              cancelRowEdit();
              setShowAddForm(false);
              setShowBulkBox(false);
              setShowEventImportBox((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>1-Click Event Import</span>
          </button>

          <button
            type="button"
            disabled={syncingMaster || importingFromEvent || !players.length}
            onClick={handleSyncFromMaster}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncingMaster ? "animate-spin" : ""}`}
            />
            <span>{syncingMaster ? "Syncing..." : "Sync Master Crop & ID"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              cancelRowEdit();
              setShowAddForm(false);
              setShowEventImportBox(false);
              setShowBulkBox((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{showBulkBox ? "Bulk बंद करा" : "Bulk CSV"}</span>
          </button>
        </div>

        {missingIdCount > 0 && (
          <button
            type="button"
            onClick={() => setOnlyMissingId((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black cursor-pointer ${
              onlyMissingId
                ? "bg-rose-600 text-white border-rose-600"
                : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>
              {onlyMissingId
                ? `सर्व दाखवा (${players.length})`
                : `ID नसलेले (${missingIdCount})`}
            </span>
          </button>
        )}
      </div>

      {/* ====================================================================
          SECTION 03B: EASY POOL CREATOR, DRAG-DROP ZONES & MULTI-SELECT BAR
         ==================================================================== */}
      <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActivePoolFilter("ALL")}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-black cursor-pointer border ${
                activePoolFilter === "ALL"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              All Pools ({players.length})
            </button>

            {allPools.map((pool) => {
              const isDropTarget = dragOverPool === pool;
              const isFilterActive = activePoolFilter === pool;
              return (
                <button
                  key={pool}
                  type="button"
                  onClick={() =>
                    setActivePoolFilter((prev) => (prev === pool ? "ALL" : pool))
                  }
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverPool !== pool) setDragOverPool(pool);
                  }}
                  onDragLeave={() => {
                    if (dragOverPool === pool) setDragOverPool("");
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const droppedId =
                      e.dataTransfer.getData("text/plain") || draggedPlayerId;
                    if (droppedId) {
                      assignPlayersToPool([droppedId], pool);
                    } else if (selectedPlayerIds.length > 0) {
                      assignPlayersToPool(selectedPlayerIds, pool);
                    }
                    setDragOverPool("");
                  }}
                  className={`px-3 py-1 rounded-xl text-[11px] font-black cursor-pointer border transition ${
                    isDropTarget
                      ? "bg-amber-400 text-slate-950 border-amber-500 scale-105 shadow-sm"
                      : isFilterActive
                      ? "bg-orange-600 text-white border-orange-600"
                      : "bg-white text-slate-800 border-dashed border-slate-300 hover:border-orange-400"
                  }`}
                  title={`खेळाडू ड्रॅग करून Pool ${pool} मध्ये टाका किंवा क्लिक करून फिल्टर करा`}
                >
                  Pool {pool} ({poolCountsMap[pool] || 0})
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleCreatePool}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={newPoolInput}
              onChange={(e) => setNewPoolInput(e.target.value)}
              placeholder="नवीन Pool (उदा. B / C)"
              className="w-32 sm:w-36 px-2.5 py-1 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
              <span>+ Pool</span>
            </button>
          </form>
        </div>

        {/* Multi-Select Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-xs">
          <button
            type="button"
            onClick={toggleSelectAllFiltered}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-slate-950 cursor-pointer"
          >
            {filteredPlayers.length > 0 &&
            filteredPlayers.every((p) => selectedPlayerIds.includes(p.id)) ? (
              <CheckSquare className="w-4 h-4 text-orange-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            <span>
              {selectedPlayerIds.length > 0
                ? `${selectedPlayerIds.length} खेळाडू निवडले`
                : "अनेक खेळाडू सिलेक्ट करा किंवा ड्रॅग करून Pool मध्ये टाका"}
            </span>
          </button>

          {selectedPlayerIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">
                Move to:
              </span>
              {allPools.map((pool) => (
                <button
                  key={pool}
                  type="button"
                  disabled={movingPool}
                  onClick={() => assignPlayersToPool(selectedPlayerIds, pool)}
                  className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-[11px] font-black cursor-pointer"
                >
                  Pool {pool}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedPlayerIds([])}
                className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ====================================================================
          SECTION 04: 1-CLICK EVENT IMPORT BOX
         ==================================================================== */}
      {showEventImportBox && (
        <div className="bg-emerald-50/70 p-4 rounded-2xl border-2 border-emerald-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-black text-slate-900">
              इव्हेंट नोंदणी शीटमधून 1-Click खेळाडू इम्पोर्ट
            </div>
            <button
              type="button"
              onClick={() => setShowEventImportBox(false)}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              बंद करा
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={selectedImportEventTitle || events[0]?.title || ""}
              onChange={(e) => setSelectedImportEventTitle(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.title}>
                  {ev.title} ({ev.year || 2026})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={importingFromEvent}
              onClick={handleOneClickEventImport}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer shrink-0"
            >
              <DownloadCloud className="w-4 h-4" />
              <span>
                {importingFromEvent ? "इम्पोर्ट होत आहे..." : "आता इम्पोर्ट करा"}
              </span>
            </button>
          </div>
          <p className="text-[11px] text-slate-600">
            Google Sheet मधील JBSC_Player_ID आणि Master Profile मधील फोटो, Crop व मोबाईल नंबर नवीन व जुन्या दोन्ही खेळाडूंसाठी सिंक होतील.
          </p>
        </div>
      )}

      {/* ====================================================================
          SECTION 05: ADD NEW SINGLE PLAYER FORM
         ==================================================================== */}
      {showAddForm && (
        <form
          onSubmit={handleAddSinglePlayer}
          className="space-y-3 bg-slate-50 p-4 rounded-2xl border-2 border-orange-200"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800">
              नवीन खेळाडू जोडा (फोटो नसल्यास &lsquo;1&rsquo; डमी फोटो येईल)
            </span>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              बंद करा
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="खेळाडूचे पूर्ण नाव *"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            />
            <input
              type="text"
              value={newCodeId}
              onChange={(e) => setNewCodeId(e.target.value)}
              placeholder="JBSC Player ID (उदा. JBSC-101)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-mono"
            />
            <input
              type="tel"
              value={newMobile}
              onChange={(e) => setNewMobile(e.target.value)}
              placeholder="मोबाईल नंबर (१० अंक)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            >
              <option value="All-rounder">All-rounder</option>
              <option value="Batsman">Batsman</option>
              <option value="Bowler">Bowler</option>
              <option value="Wicket-keeper">Wicket-keeper</option>
            </select>

            <input
              type="text"
              list="auction-pool-options"
              value={newPool}
              onChange={(e) => setNewPool(e.target.value)}
              placeholder="Pool (A/B/Icon)"
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            />
            <datalist id="auction-pool-options">
              {allPools.map((pl) => (
                <option key={pl} value={pl} />
              ))}
            </datalist>

            <input
              type="number"
              value={newBase}
              onChange={(e) => setNewBase(e.target.value)}
              placeholder={`बेस ₹${auction?.basePrice || 2000}`}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100">
              <ImageIcon className="w-4 h-4 text-orange-600" />
              <span>
                {uploadingNewPhoto ? "अपलोड होत आहे..." : "फोटो अपलोड करा"}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleNewPhotoFile}
                className="hidden"
              />
            </label>

            <input
              type="text"
              value={newPhotoUrl}
              onChange={(e) => setNewPhotoUrl(e.target.value)}
              placeholder="किंवा Photo URL"
              className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
            />

            <select
              value={newBgTheme}
              onChange={(e) => setNewBgTheme(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
            >
              <option value="studio-dark">BG: Studio Dark</option>
              <option value="warm-amber">BG: Warm Amber</option>
              <option value="clean-slate">BG: Clean Light</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={addingNew || uploadingNewPhoto}
            className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black cursor-pointer"
          >
            {addingNew ? "जोडले जात आहे..." : "+ खेळाडू जोडा"}
          </button>
        </form>
      )}

      {/* ====================================================================
          SECTION 06: BULK CSV IMPORT BOX
         ==================================================================== */}
      {showBulkBox && (
        <div className="bg-slate-50 p-4 rounded-2xl border-2 border-slate-300 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <Upload className="w-3.5 h-3.5 text-orange-600" />
              <span>
                बल्क खेळाडू (नाव,भूमिका,पूल,बेस_किंमत,फोटो_url,मोबाईल,JBSC_ID)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkBox(false)}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              बंद करा
            </button>
          </div>
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={
              "रोहन पाटील,All-rounder,A,3000,,9822334455,JBSC-101\nअमित शिंदे,Bowler,B,2000,,9765432109,"
            }
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
          />
          <button
            type="button"
            onClick={handleBulkImport}
            className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-black cursor-pointer"
          >
            यादी अपलोड करा
          </button>
        </div>
      )}

      {/* ====================================================================
          SECTION 07: PLAYERS LIST WITH DRAG-DROP, CHECKBOX & INLINE EDIT
         ==================================================================== */}
      <div className="space-y-2">
        {filteredPlayers.map((p) => {
          const isEditingThisRow = editingPlayerId === p.id;
          const isChecked = selectedPlayerIds.includes(p.id);
          const isDragging = draggedPlayerId === p.id;
          const currentPoolLabel = cleanPoolName(p.pool || "A") || "A";

          return (
            <div
              key={p.id}
              draggable={!isEditingThisRow}
              onDragStart={(e) => {
                setDraggedPlayerId(p.id);
                e.dataTransfer.setData("text/plain", p.id);
              }}
              onDragEnd={() => {
                setDraggedPlayerId("");
                setDragOverPool("");
              }}
              className={`rounded-2xl border transition ${
                isDragging
                  ? "opacity-60 border-amber-400 bg-amber-50"
                  : isEditingThisRow
                  ? "border-orange-400 bg-orange-50/40 shadow-sm"
                  : isChecked
                  ? "border-orange-300 bg-orange-50/25"
                  : "border-slate-200 bg-white"
              }`}
            >
              {/* Player Summary Row */}
              <div className="flex items-center justify-between gap-2.5 p-2.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleSelectPlayer(p.id)}
                    className="p-1 text-slate-500 hover:text-orange-600 cursor-pointer shrink-0"
                    title="निवडा"
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-orange-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  <span
                    className="text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing shrink-0"
                    title="ओढून वरच्या Pool वर सोडा"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>

                  <StagePlayerPhoto
                    player={p}
                    dummyPlayerPhoto={dummyPlayerPhoto}
                    base={base}
                    bgClass={
                      PLAYER_BG_STYLES[p.photoBgTheme || photoBgTheme] ||
                      PLAYER_BG_STYLES["studio-dark"]
                    }
                    className="w-11 h-11 rounded-xl"
                  />

                  <div className="min-w-0">
                    <div className="font-black text-slate-900 truncate flex items-center gap-1.5">
                      <span className="truncate">{p.name}</span>
                      {p.playerId ? (
                        <span className="font-mono text-[10px] text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-200 shrink-0">
                          {p.playerId}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200 shrink-0">
                          ID नाही
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>{p.role}</span>
                      <span>•</span>
                      <span className="font-bold text-slate-700">
                        Pool {currentPoolLabel}
                      </span>
                      <span>• ₹{Number(p.basePrice || 0).toLocaleString()}</span>
                      {p.mobile ? <span>• {p.mobile}</span> : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startRowEdit(p)}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      isEditingThisRow
                        ? "bg-orange-600 text-white"
                        : "text-slate-500 hover:text-orange-600 hover:bg-orange-50"
                    }`}
                    title={isEditingThisRow ? "एडिट बंद करा" : "तिथेच Edit करा"}
                  >
                    {isEditingThisRow ? (
                      <X className="w-4 h-4" />
                    ) : (
                      <Pencil className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteAuctionPlayer(auction.id, p.id);
                      await onReload();
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="डिलीट खेळाडू"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Inline Edit Box Right Under This Player */}
              {isEditingThisRow && (
                <form
                  onSubmit={(e) => handleSaveInlineEdit(e, p)}
                  className="px-3 pb-3 pt-2.5 border-t border-orange-200/80 space-y-2.5 bg-white/90 rounded-b-2xl"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="खेळाडूचे पूर्ण नाव *"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                    />
                    <input
                      type="text"
                      value={playerCodeId}
                      onChange={(e) => setPlayerCodeId(e.target.value)}
                      placeholder="JBSC Player ID (उदा. JBSC-101)"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-bold text-orange-700"
                    />
                    <input
                      type="tel"
                      value={playerMobile}
                      onChange={(e) => setPlayerMobile(e.target.value)}
                      placeholder="मोबाईल नंबर (१० अंक)"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={playerRole}
                      onChange={(e) => setPlayerRole(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                    >
                      <option value="All-rounder">All-rounder</option>
                      <option value="Batsman">Batsman</option>
                      <option value="Bowler">Bowler</option>
                      <option value="Wicket-keeper">Wicket-keeper</option>
                    </select>

                    <input
                      type="text"
                      list="auction-pool-options"
                      value={playerPool}
                      onChange={(e) => setPlayerPool(e.target.value)}
                      placeholder="Pool (A/B/Icon)"
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                    />

                    <input
                      type="number"
                      value={playerBase}
                      onChange={(e) => setPlayerBase(e.target.value)}
                      placeholder={`बेस ₹${auction?.basePrice || 2000}`}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                    />

                    <select
                      value={photoBgTheme}
                      onChange={(e) => setPhotoBgTheme(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                    >
                      <option value="studio-dark">BG: Studio Dark</option>
                      <option value="warm-amber">BG: Warm Amber</option>
                      <option value="clean-slate">BG: Clean Light</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-200 shrink-0">
                      <ImageIcon className="w-3.5 h-3.5 text-orange-600" />
                      <span>
                        {uploadingPlayerPhoto ? "अपलोड..." : "फोटो अपलोड"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleEditPhotoFile}
                        className="hidden"
                      />
                    </label>

                    <input
                      type="text"
                      value={playerPhotoUrl}
                      onChange={(e) => setPlayerPhotoUrl(e.target.value)}
                      placeholder="Photo URL"
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800"
                    />

                    <button
                      type="submit"
                      disabled={savingRowId === p.id || uploadingPlayerPhoto}
                      className="px-4 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer shrink-0"
                    >
                      {savingRowId === p.id ? "सेव्ह..." : "खेळाडू अपडेट करा"}
                    </button>

                    <button
                      type="button"
                      onClick={cancelRowEdit}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer shrink-0"
                    >
                      रद्द
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}

        {filteredPlayers.length === 0 && (
          <div className="text-center py-6 text-xs text-slate-400">
            कोणतेही खेळाडू सापडले नाहीत.
          </div>
        )}
      </div>
    </div>
  );
}
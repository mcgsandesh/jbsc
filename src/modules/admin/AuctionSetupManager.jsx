// src/modules/admin/AuctionSetupManager.jsx
import React, { useState, useEffect } from "react";
import { Plus, Gavel, X, Search } from "lucide-react";
import {
  createAuction,
  getAllAuctions,
  updateAuction,
  getAuctionTeams,
  getAuctionPlayers
} from "../../services/auctionService";
import { getAllEvents } from "../../services/eventService";
import { getClubTeams, normalizeClubId } from "../../services/teamMasterService";
import { showSuccess, showError } from "../../utils/alert";
import LiveAuctionStage from "../../components/auction/LiveAuctionStage";
import AuctionCreateForm from "../../components/auction/AuctionCreateForm";
import AuctionCardItem from "../../components/auction/AuctionCardItem";
import AuctionTeamsTab from "../../components/auction/AuctionTeamsTab";
import AuctionPlayersTab from "../../components/auction/AuctionPlayersTab";

function buildClubsList(auctionsList = []) {
  const map = new Map();

  const registerClub = (rawId, rawName = "") => {
    const cleanId = normalizeClubId(rawId);
    if (!cleanId) return;
    const key = cleanId.toLowerCase();
    const prev = map.get(key);
    map.set(key, {
      id: prev?.id || cleanId,
      name: (rawName || prev?.name || cleanId).trim()
    });
  };

  try {
    const masterTeams = getClubTeams("", { includeAllClubs: true }) || [];
    masterTeams.forEach((t) => {
      registerClub(t.clubId || t.club || "", t.clubName || t.club || "");
    });
  } catch (err) {
    console.warn("[AUCTION_CLUBS_LIST]", err);
  }

  (auctionsList || []).forEach((a) => {
    registerClub(a.clubId || a.club || "", a.organizer || "");
  });

  if (map.size === 0) {
    registerClub("JBSC", "JBSC");
  }

  return Array.from(map.values());
}

export default function AuctionSetupManager({ onSelectLiveAuction }) {
  const [auctions, setAuctions] = useState([]);
  const [events, setEvents] = useState([]);
  const [clubs, setClubs] = useState([]);
  const [countsByAuction, setCountsByAuction] = useState({});
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [liveStageAuctionId, setLiveStageAuctionId] = useState(null);

  const [activeModal, setActiveModal] = useState(null); // 'teams' | 'players' | null
  const [activeAuctionId, setActiveAuctionId] = useState("");
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");

  const loadAuctionsAndCounts = async () => {
    try {
      const [list, evList] = await Promise.all([
        getAllAuctions(),
        getAllEvents().catch(() => [])
      ]);
      setAuctions(list);
      setEvents(evList || []);
      setClubs(buildClubsList(list));

      const countEntries = await Promise.all(
        list.map(async (a) => {
          const [tList, pList] = await Promise.all([
            getAuctionTeams(a.id),
            getAuctionPlayers(a.id)
          ]);
          return [a.id, { teamsCount: tList.length, playersCount: pList.length }];
        })
      );
      setCountsByAuction(Object.fromEntries(countEntries));
    } catch (err) {
      console.error(err);
      showError("त्रुटी", "ऑक्शन्स लोड करताना अडचण आली.");
    }
  };

  const loadModalDetails = async (id) => {
    if (!id) return;
    const [tList, pList] = await Promise.all([
      getAuctionTeams(id),
      getAuctionPlayers(id)
    ]);
    setTeams(tList);
    setPlayers(pList);
  };

  useEffect(() => {
    loadAuctionsAndCounts();
  }, []);

  const openManageModal = async (auctionId, tab) => {
    setActiveAuctionId(auctionId);
    setActiveModal(tab);
    setSearchQuery("");
    await loadModalDetails(auctionId);
  };

  const closeManageModal = async () => {
    setSearchQuery("");
    setActiveModal(null);
    await loadAuctionsAndCounts();
  };

  const handleOpenLiveStage = (auctionId) => {
    setLiveStageAuctionId(auctionId);
    if (onSelectLiveAuction) {
      onSelectLiveAuction(auctionId);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCreateAuction = async (formPayload) => {
    try {
      const createdId = await createAuction(formPayload);
      setIsCreateOpen(false);
      await loadAuctionsAndCounts();
      showSuccess("तयार झाले!", `नवीन ऑक्शन (${createdId}) तयार झाले आहे.`);
    } catch (err) {
      console.error(err);
      showError("त्रुटी", "ऑक्शन तयार करताना अडचण आली.");
    }
  };

  const handleStatusChange = async (auctionId, newStatus) => {
    await updateAuction(auctionId, { status: newStatus });
    await loadAuctionsAndCounts();
    showSuccess("अपडेट झाले", `ऑक्शन स्टेटस: ${newStatus}`);
  };

  const handleTogglePursePrivacy = async (auctionItem) => {
    const nextHidden = !Boolean(auctionItem.hidePurseOnPublic);
    await updateAuction(auctionItem.id, { hidePurseOnPublic: nextHidden });
    await loadAuctionsAndCounts();
    showSuccess(
      "अपडेट झाले",
      nextHidden
        ? "पब्लिकवर बजेट लपवले आहे (फक्त Owner PIN वर दिसेल)."
        : "पब्लिकवर बजेट उघडले आहे (Open)."
    );
  };

  const selectedAuction =
    auctions.find((a) => a.id === activeAuctionId) || null;

  return (
    <div className="space-y-5">
      {liveStageAuctionId && (
        <div className="space-y-3">
          <div className="flex items-center justify-between bg-slate-900 text-white px-4 py-2.5 rounded-2xl border border-slate-800">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black">
              <Gavel className="w-4 h-4 text-orange-400" />
              <span>लाईव्ह ऑक्शन स्टेज सुरू आहे</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                setLiveStageAuctionId(null);
                await loadAuctionsAndCounts();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>बंद करा</span>
            </button>
          </div>

          <LiveAuctionStage
            auctionId={liveStageAuctionId}
            initialMode="control"
            allowControl={true}
          />
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-slate-900">
            क्रिकेट ऑक्शन मॅनेजर
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            स्पर्धा तयार करा, Club शी Team Master जोडा, Live/Close करा व खेळाडू व्यवस्थापित करा.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen((prev) => !prev)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-black shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isCreateOpen ? "फॉर्म बंद करा" : "नवीन ऑक्शन"}</span>
        </button>
      </div>

      {isCreateOpen && (
        <AuctionCreateForm
          clubs={clubs}
          onCancel={() => setIsCreateOpen(false)}
          onCreateAuction={handleCreateAuction}
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {auctions.map((a) => (
          <AuctionCardItem
            key={a.id}
            auction={a}
            counts={countsByAuction[a.id]}
            isStageOpen={liveStageAuctionId === a.id}
            onOpenModal={openManageModal}
            onStatusChange={handleStatusChange}
            onTogglePursePrivacy={handleTogglePursePrivacy}
            onOpenLiveStage={handleOpenLiveStage}
          />
        ))}
      </div>

      {activeModal && selectedAuction && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-orange-600">
                  {selectedAuction.title} ({selectedAuction.id})
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveModal("teams");
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer ${
                      activeModal === "teams"
                        ? "bg-orange-600 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    संघ व PIN ({teams.length}/{selectedAuction.totalTeams})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveModal("players");
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer ${
                      activeModal === "players"
                        ? "bg-orange-600 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    खेळाडू यादी ({players.length})
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={closeManageModal}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeModal === "teams"
                      ? "संघ, प्रतिनिधी किंवा PIN शोधा..."
                      : "खेळाडू, रोल, ID किंवा Pool शोधा..."
                  }
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto">
              {activeModal === "teams" ? (
                <AuctionTeamsTab
                  auction={selectedAuction}
                  teams={teams}
                  searchQuery={searchQuery}
                  onReload={() => loadModalDetails(selectedAuction.id)}
                />
              ) : (
                <AuctionPlayersTab
                  auction={selectedAuction}
                  events={events}
                  players={players}
                  searchQuery={searchQuery}
                  onReload={() => loadModalDetails(selectedAuction.id)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

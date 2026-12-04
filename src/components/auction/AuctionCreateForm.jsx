// src/components/auction/AuctionCreateForm.jsx
import React, { useState } from "react";
import { X } from "lucide-react";
import { DEFAULT_INCREMENT_SLABS } from "../../services/auctionService";
import { showError } from "../../utils/alert";

export default function AuctionCreateForm({
  clubs = [],
  onCancel,
  onCreateAuction
}) {
  const [title, setTitle] = useState("");
  const [selectedClubId, setSelectedClubId] = useState(clubs[0]?.id || "");
  const [organizer, setOrganizer] = useState(clubs[0]?.name || "JBSC");
  const [totalTeams, setTotalTeams] = useState(6);
  const [purseAmount, setPurseAmount] = useState(100000);
  const [basePrice, setBasePrice] = useState(2000);
  const [minPlayers, setMinPlayers] = useState(7);
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [hidePurseOnPublic, setHidePurseOnPublic] = useState(false);
  const [slabs, setSlabs] = useState(DEFAULT_INCREMENT_SLABS);
  const [submitting, setSubmitting] = useState(false);

  const handleClubSelect = (clubIdVal) => {
    setSelectedClubId(clubIdVal);
    const found = clubs.find((c) => String(c.id) === String(clubIdVal));
    if (found) {
      setOrganizer(found.name || found.id);
    }
  };

  const handleSlabChange = (index, field, value) => {
    const updated = slabs.map((s, idx) =>
      idx === index
        ? { ...s, [field]: value === "" ? null : Number(value) }
        : s
    );
    setSlabs(updated);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      showError("माहिती अपूर्ण", "कृपया ऑक्शन/स्पर्धेचे नाव लिहा.");
      return;
    }

    const mappedClubId = (selectedClubId || organizer || "").trim();
    setSubmitting(true);
    try {
      await onCreateAuction({
        title: title.trim(),
        organizer: (organizer || mappedClubId || "JBSC").trim(),
        clubId: mappedClubId,
        totalTeams: Number(totalTeams) || 6,
        purseAmount: Number(purseAmount) || 100000,
        basePrice: Number(basePrice) || 2000,
        minPlayers: Number(minPlayers) || 7,
        maxPlayers: Number(maxPlayers) || 12,
        hidePurseOnPublic,
        incrementSlabs: slabs
      });
      setTitle("");
      setHidePurseOnPublic(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-orange-200 shadow-md space-y-4"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <h2 className="text-sm sm:text-base font-black text-slate-900">
          नवीन क्रिकेट ऑक्शन सेटअप
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            ऑक्शनचे नाव *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="उदा. BOXT20 - 2026 लिलाव"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            क्लब निवडा (Team Master Link)
          </label>
          {clubs.length > 0 ? (
            <select
              value={selectedClubId}
              onChange={(e) => handleClubSelect(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-800"
            >
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.id} ({c.id})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={selectedClubId}
              onChange={(e) => {
                setSelectedClubId(e.target.value);
                setOrganizer(e.target.value);
              }}
              placeholder="Club ID (उदा. JBSC-C101)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            आयोजक / क्लब नाव
          </label>
          <input
            type="text"
            value={organizer}
            onChange={(e) => setOrganizer(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            एकूण संघ
          </label>
          <input
            type="number"
            min="2"
            value={totalTeams}
            onChange={(e) => setTotalTeams(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            प्रति संघ बजेट (₹)
          </label>
          <input
            type="number"
            min="1000"
            value={purseAmount}
            onChange={(e) => setPurseAmount(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            डिफॉल्ट बेस प्राईस (₹)
          </label>
          <input
            type="number"
            min="100"
            value={basePrice}
            onChange={(e) => setBasePrice(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              किमान खेळाडू
            </label>
            <input
              type="number"
              min="1"
              value={minPlayers}
              onChange={(e) => setMinPlayers(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              कमाल खेळाडू
            </label>
            <input
              type="number"
              min="1"
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>
      </div>

      <label className="flex items-center gap-2.5 bg-amber-50/70 p-3 rounded-xl border border-amber-200/80 cursor-pointer">
        <input
          type="checkbox"
          checked={hidePurseOnPublic}
          onChange={(e) => setHidePurseOnPublic(e.target.checked)}
          className="w-4 h-4 accent-orange-600"
        />
        <div>
          <div className="text-xs font-black text-slate-900">
            पब्लिक लिंकवर संघांचे बजेट लपवा (फक्त Team Owner PIN वर दिसेल)
          </div>
          <div className="text-[11px] text-slate-600">
            बंद ठेवल्यास पब्लिक/प्रोजेक्टरवर सर्वांना बजेट दिसेल; चालू केल्यास इतरांचे बजेट लपवले जाईल.
          </div>
        </div>
      </label>

      <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
        <div className="text-xs font-black text-slate-800">
          बोली वाढ नियम (Bid Slabs)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {slabs.map((slab, idx) => (
            <div
              key={idx}
              className="bg-white p-2 rounded-xl border border-slate-200 space-y-1.5"
            >
              <div className="text-[10px] font-bold text-slate-500">
                स्लॅब #{idx + 1}
              </div>
              <input
                type="number"
                value={slab.upTo ?? ""}
                onChange={(e) => handleSlabChange(idx, "upTo", e.target.value)}
                placeholder="मर्यादा पर्यंत (रिक्त = ∞)"
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="number"
                min="50"
                value={slab.step}
                onChange={(e) => handleSlabChange(idx, "step", e.target.value)}
                placeholder="वाढ (₹)"
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
        >
          रद्द करा
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black cursor-pointer"
        >
          {submitting ? "तयार होत आहे..." : "कार्ड तयार करा"}
        </button>
      </div>
    </form>
  );
}
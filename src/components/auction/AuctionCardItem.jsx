// src/components/auction/AuctionCardItem.jsx
import React from "react";
import { Users, UserPlus, Radio, Lock, EyeOff, Eye, Gavel } from "lucide-react";

export default function AuctionCardItem({
  auction,
  counts = { teamsCount: 0, playersCount: 0 },
  isStageOpen = false,
  onOpenModal,
  onStatusChange,
  onTogglePursePrivacy,
  onOpenLiveStage
}) {
  const isLive = auction.status === "live";
  const isClosed = auction.status === "completed";
  const isPurseHidden = Boolean(auction.hidePurseOnPublic);

  return (
    <div
      className={`bg-white rounded-2xl border shadow-xs hover:shadow-md transition flex flex-col justify-between overflow-hidden ${
        isStageOpen
          ? "border-orange-500 ring-2 ring-orange-200"
          : "border-slate-200/90"
      }`}
    >
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-4 py-3 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 shrink-0">
            {auction.id}
          </span>
          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 truncate">
            {auction.organizer}
          </span>
        </div>

        <span
          className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${
            isLive
              ? "bg-emerald-500 text-slate-950"
              : isClosed
              ? "bg-slate-600 text-white"
              : "bg-amber-400 text-slate-950"
          }`}
        >
          {(auction.status || "draft").toUpperCase()}
        </span>
      </div>

      <div className="p-4 space-y-3 flex-1">
        <div>
          <h3 className="text-base font-black text-slate-900 leading-snug line-clamp-1">
            {auction.title}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                isPurseHidden
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {isPurseHidden ? (
                <>
                  <EyeOff className="w-3 h-3" />
                  <span>Public Purse: Hidden (PIN)</span>
                </>
              ) : (
                <>
                  <Eye className="w-3 h-3" />
                  <span>Public Purse: Open</span>
                </>
              )}
            </span>

            {auction.clubId && (
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                Club: {auction.clubId}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center bg-slate-50 p-2 rounded-xl border border-slate-100">
          <div>
            <div className="text-[9px] font-bold text-slate-400 uppercase">
              बजेट
            </div>
            <div className="text-xs font-black text-slate-800">
              ₹{Number(auction.purseAmount || 0).toLocaleString()}
            </div>
          </div>
          <div className="border-x border-slate-200">
            <div className="text-[9px] font-bold text-slate-400 uppercase">
              बेस
            </div>
            <div className="text-xs font-black text-slate-800">
              ₹{Number(auction.basePrice || 0).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-bold text-slate-400 uppercase">
              स्लॉट्स
            </div>
            <div className="text-xs font-black text-slate-800">
              {auction.minPlayers}–{auction.maxPlayers}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenModal(auction.id, "teams")}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer transition"
          >
            <Users className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            <span className="truncate">
              संघ ({counts.teamsCount}/{auction.totalTeams})
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal(auction.id, "players")}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer transition"
          >
            <UserPlus className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            <span className="truncate">खेळाडू ({counts.playersCount})</span>
          </button>
        </div>
      </div>

      <div className="px-4 py-3 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onStatusChange(auction.id, "live")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
          >
            <Radio className="w-3 h-3" />
            <span>Live</span>
          </button>

          <button
            type="button"
            onClick={() => onStatusChange(auction.id, "completed")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer"
          >
            <Lock className="w-3 h-3" />
            <span>Close</span>
          </button>

          <button
            type="button"
            onClick={() => onTogglePursePrivacy(auction)}
            title="पब्लिक लिंकवर बजेट लपवा / उघडा"
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
              isPurseHidden
                ? "bg-amber-100 text-amber-900 border-amber-300"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
            }`}
          >
            {isPurseHidden ? (
              <EyeOff className="w-3 h-3" />
            ) : (
              <Eye className="w-3 h-3" />
            )}
            <span>{isPurseHidden ? "PIN" : "Open"}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onOpenLiveStage(auction.id)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-black cursor-pointer"
        >
          <Gavel className="w-3 h-3" />
          <span>{isStageOpen ? "सुरू आहे" : "लाईव्ह स्टेज"}</span>
        </button>
      </div>
    </div>
  );
}
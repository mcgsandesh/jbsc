// src/modules/public/components/PublicMatchCard.jsx
import React from "react";
import { CheckCircle2, Calendar, MapPin } from "lucide-react";
import { formatOversFromBalls } from "../../../services/scoringLocalEngine";
import PublicCircleMedia from "./PublicCircleMedia";

export default function PublicMatchCard({
  matchObj,
  teamMap,
  onSelectMatch,
  compactHorizontal = false
}) {
  const liveBatting = matchObj._liveSummary?.battingTeam;
  const liveBowling = matchObj._liveSummary?.bowlingTeam;

  const tA =
    teamMap[matchObj.teamAId] ||
    (liveBatting?.id === matchObj.teamAId ? liveBatting : null) ||
    (liveBowling?.id === matchObj.teamAId ? liveBowling : null) ||
    liveBatting ||
    null;

  const tB =
    teamMap[matchObj.teamBId] ||
    (liveBowling?.id === matchObj.teamBId ? liveBowling : null) ||
    (liveBatting?.id === matchObj.teamBId ? liveBatting : null) ||
    liveBowling ||
    null;

  const inn =
    matchObj.innings?.[matchObj.activeInningsIndex || 0] ||
    matchObj.innings?.[0];
  const isLive = matchObj.status === "live";
  const isCompleted = matchObj.status === "completed";

  const inn1Score = matchObj.innings?.[0]
    ? `${matchObj.innings[0].runs}/${matchObj.innings[0].wickets} (${formatOversFromBalls(
        matchObj.innings[0].legalBalls,
        matchObj.ballsPerOver
      )})`
    : matchObj._liveSummary?.score
    ? `${matchObj._liveSummary.score} (${matchObj._liveSummary.oversFormatted || "0.0"})`
    : "-";

  const inn2Score = matchObj.innings?.[1]
    ? `${matchObj.innings[1].runs}/${matchObj.innings[1].wickets} (${formatOversFromBalls(
        matchObj.innings[1].legalBalls,
        matchObj.ballsPerOver
      )})`
    : matchObj.status === "scheduled"
    ? "-"
    : "";

  return (
    <div
      onClick={() => onSelectMatch(matchObj.id)}
      className={`${
        compactHorizontal ? "w-72 sm:w-80 shrink-0 snap-start" : "w-full"
      } bg-slate-900 rounded-2xl p-3.5 border transition cursor-pointer space-y-2.5 ${
        isLive
          ? "border-rose-500/70 hover:border-rose-400 shadow-lg shadow-rose-950/20"
          : "border-slate-800 hover:border-amber-400/50"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300 truncate">
            {matchObj.tournamentName || matchObj.matchTitle}
          </span>
          {matchObj.groupName && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 shrink-0">
              {matchObj.groupName}
            </span>
          )}
        </div>

        {isLive ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-600 text-white shrink-0">
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
            <span>LIVE</span>
          </span>
        ) : isCompleted ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
            <CheckCircle2 className="w-2.5 h-2.5" />
            <span>FINISHED</span>
          </span>
        ) : (
          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300 shrink-0">
            UPCOMING
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PublicCircleMedia
            name={tA?.name || "Team A"}
            obj={tA}
            sizeClass="w-7 h-7"
            ringClass={isLive ? "border-rose-400/60" : "border-slate-700"}
          />
          <span className="text-xs sm:text-sm font-black text-white truncate">
            {tA?.name || "Team A"}
          </span>
        </div>
        <span className="text-xs font-black text-amber-300 shrink-0">
          {matchObj.status !== "scheduled" ? inn1Score : ""}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PublicCircleMedia
            name={tB?.name || "Team B"}
            obj={tB}
            sizeClass="w-7 h-7"
            ringClass={isLive ? "border-rose-400/60" : "border-slate-700"}
          />
          <span className="text-xs sm:text-sm font-black text-white truncate">
            {tB?.name || "Team B"}
          </span>
        </div>
        <span className="text-xs font-black text-slate-200 shrink-0">
          {inn2Score}
        </span>
      </div>

      {matchObj.resultText ? (
        <div className="text-[11px] font-black text-emerald-300 truncate pt-0.5">
          {matchObj.resultText}
        </div>
      ) : inn && isLive ? (
        <div className="text-[11px] font-bold text-rose-300 truncate pt-0.5">
          Batting:{" "}
          {teamMap[inn.battingTeamId]?.name || liveBatting?.name || "Team"} •{" "}
          {inn.runs}/{inn.wickets} (
          {formatOversFromBalls(inn.legalBalls, matchObj.ballsPerOver)})
        </div>
      ) : matchObj._liveSummary && isLive ? (
        <div className="text-[11px] font-bold text-rose-300 truncate pt-0.5">
          Batting: {liveBatting?.name || "Team"} • {matchObj._liveSummary.score}{" "}
          ({matchObj._liveSummary.oversFormatted || "0.0"})
        </div>
      ) : (
        <div className="text-[10px] text-slate-400 flex items-center gap-2 truncate pt-0.5">
          {matchObj.venue && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              {matchObj.venue}
            </span>
          )}
          {(matchObj.date || matchObj.time) && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {matchObj.date} {matchObj.time}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
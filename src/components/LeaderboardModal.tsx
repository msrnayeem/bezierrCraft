import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import type { LeaderboardEntry } from "../types";
import { fetchLeaderboardFromApi } from "../lib/api";
import { LEVELS } from "../lib/levels";

interface Props {
  open: boolean;
  currentPlayer: string;
  onClose: () => void;
}

export function LeaderboardModal({ open, currentPlayer, onClose }: Props) {
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLeaderboardFromApi();
      setRows(data);
    } catch {
      setError("Unable to reach the leaderboard server right now.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchLeaderboardFromApi()
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setError("Unable to reach the leaderboard server right now.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#131720] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <div>
            <h2 id="leaderboard-modal-title" className="text-lg font-semibold text-white">
              Studio Leaderboard
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Ranked by total points, levels cleared, and average curve accuracy
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadRows}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-auto px-4 py-4 sm:px-6">
          <table className="w-full min-w-[460px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs font-medium text-slate-400">
                <th className="py-2.5 pr-3">Rank</th>
                <th className="py-2.5 pr-3">Vectorist</th>
                <th className="py-2.5 pr-3 text-right">Cleared</th>
                <th className="py-2.5 pr-3 text-right">Avg Accuracy</th>
                <th className="py-2.5 text-right">Total Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 font-mono text-xs tabular-nums">
              {loading && rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center font-sans text-sm text-slate-400">
                    Loading leaderboard standings...
                  </td>
                </tr>
              )}
              {!loading && error && (
                <tr>
                  <td colSpan={5} className="py-8 text-center font-sans text-sm text-rose-300">
                    {error}
                  </td>
                </tr>
              )}
              {!loading && !error && rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center font-sans text-sm text-slate-400">
                    No completed runs yet. Clear Level 1 to claim the top spot.
                  </td>
                </tr>
              )}
              {rows.map((entry, index) => {
                const isMe = !entry.isSeed && entry.name === currentPlayer;
                return (
                  <tr
                    key={entry.name}
                    className={isMe ? "bg-sky-500/10 text-white" : "text-slate-300"}
                  >
                    <td className="py-3 pr-3 font-semibold text-slate-400">
                      #{index + 1}
                    </td>
                    <td className="py-3 pr-3 font-sans text-sm font-medium">
                      <span>{entry.name}</span>
                      {entry.isSeed ? (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          Studio
                        </span>
                      ) : isMe ? (
                        <span className="ml-2 text-xs font-normal text-sky-400">
                          You
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 text-right text-slate-300">
                      {entry.cleared} / {LEVELS.length}
                    </td>
                    <td className="py-3 pr-3 text-right text-emerald-400">
                      {Number(entry.avgAcc).toFixed(1)}%
                    </td>
                    <td className="py-3 text-right font-semibold text-white">
                      {Number(entry.totalScore).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

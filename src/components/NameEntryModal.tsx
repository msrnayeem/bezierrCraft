import { useState } from "react";
import { ArrowRight, X } from "lucide-react";

interface Props {
  open: boolean;
  canDismiss: boolean;
  recentPlayers: string[];
  onSelect: (name: string) => void;
  onClose: () => void;
}

export function NameEntryModal({
  open,
  canDismiss,
  recentPlayers,
  onSelect,
  onClose
}: Props) {
  const [name, setName] = useState("");
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-entry-title"
    >
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#131720] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-400">
              BezierCraft · 20 Vector Challenges
            </p>
            <h2
              id="studio-entry-title"
              className="mt-1 text-2xl font-semibold tracking-tight text-white"
            >
              {canDismiss ? "Switch Vectorist" : "Enter the Drafting Studio"}
            </h2>
          </div>
          {canDismiss && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-400">
          Master the Bezier pen tool with Adobe Illustrator controls, strict guide-corridor
          precision, and a live studio leaderboard.
        </p>

        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = name.trim();
            if (trimmed) {
              onSelect(trimmed);
              setName("");
            }
          }}
        >
          <label
            htmlFor="player-name-input"
            className="block text-xs font-medium text-slate-300"
          >
            Player Name
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="player-name-input"
              type="text"
              maxLength={24}
              placeholder="e.g. Elena K."
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
              className="flex-1 rounded-lg border border-white/10 bg-[#0B0E14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition-colors focus:border-sky-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              <span>Start</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        {recentPlayers.length > 0 && (
          <div className="mt-5 border-t border-white/8 pt-4">
            <p className="text-xs font-medium text-slate-400">Resume Local Profile</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {recentPlayers.map((player) => (
                <button
                  key={player}
                  type="button"
                  onClick={() => onSelect(player)}
                  className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-sky-500/10 hover:text-white whitespace-nowrap"
                >
                  {player}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

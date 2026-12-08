import { X } from "lucide-react";
import type { LevelBest } from "../types";
import { LEVELS } from "../lib/levels";
import { anchorsToSvgPath } from "../lib/bezierMath";

interface Props {
  open: boolean;
  currentLevelId: number;
  playerLevels: Record<number, LevelBest>;
  onSelectLevel: (index: number) => void;
  onClose: () => void;
}

export function LevelsModal({
  open,
  currentLevelId,
  playerLevels,
  onSelectLevel,
  onClose
}: Props) {
  if (!open) return null;

  const clearedTotal = Object.keys(playerLevels).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="levels-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#131720] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <div>
            <h2 id="levels-modal-title" className="text-lg font-semibold text-white">
              All {LEVELS.length} Challenges
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {clearedTotal} of {LEVELS.length} cleared · Select any shape to practice or improve your score
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close level selector"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-7">
          {([1, 2, 3, 4, 5] as const).map((tier) => {
            const items = LEVELS.filter((l) => l.tier === tier);
            return (
              <section key={tier}>
                <div className="mb-3 flex items-baseline justify-between border-b border-white/6 pb-2">
                  <h3 className="text-sm font-semibold text-slate-200">
                    Tier {tier} · {items[0].tierName}
                  </h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    Levels {items[0].id}–{items[items.length - 1].id}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                  {items.map((lvl) => {
                    const best = playerLevels[lvl.id];
                    const isCurrent = lvl.id === currentLevelId;
                    const d = anchorsToSvgPath(lvl.anchors, lvl.closed);

                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => {
                          onSelectLevel(lvl.id - 1);
                          onClose();
                        }}
                        className={`group flex flex-col rounded-lg border p-3 text-left transition-colors ${
                          isCurrent
                            ? "border-sky-500 bg-sky-500/10"
                            : best
                              ? "border-emerald-500/30 bg-[#0D1017] hover:border-emerald-400/60"
                              : "border-white/8 bg-[#0D1017] hover:border-white/25"
                        }`}
                      >
                        <div className="mb-2 flex aspect-[16/10] w-full items-center justify-center rounded bg-[#080A0E] p-1.5">
                          <svg viewBox="0 0 800 500" className="h-full w-full">
                            <path
                              d={d}
                              fill="none"
                              stroke={isCurrent ? "#38BDF8" : best ? "#34D399" : "#94A3B8"}
                              strokeWidth={22}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                          <span>#{String(lvl.id).padStart(2, "0")}</span>
                          <span>Par {lvl.parNodes}</span>
                        </div>

                        <div className="mt-1 truncate text-xs font-semibold text-slate-100 group-hover:text-white">
                          {lvl.name}
                        </div>

                        <div className="mt-1.5 font-mono text-[11px] tabular-nums">
                          {best ? (
                            <span className="text-amber-400">
                              {"★".repeat(best.stars)}
                              {"☆".repeat(3 - best.stars)}{" "}
                              <span className="text-emerald-400">{best.accuracy.toFixed(0)}%</span>
                            </span>
                          ) : (
                            <span className="text-slate-600">Not cleared</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

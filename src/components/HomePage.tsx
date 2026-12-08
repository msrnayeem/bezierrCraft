import { useState } from "react";
import { ArrowRight, Trophy } from "lucide-react";
import { LEVELS } from "../lib/levels";
import { anchorsToSvgPath } from "../lib/bezierMath";
import type { LevelBest } from "../types";

interface Props {
  currentPlayer: string;
  playerLevels: Record<number, LevelBest>;
  onEnterGame: (levelIndex?: number) => void;
  onOpenLeaderboard: () => void;
}

const SHOWCASE_IDS = [7, 17, 27, 30];

const TIER_META = [
  { tier: 1 as const, sampleId: 5, blurb: "Lines, corners, arches, and balanced circles." },
  { tier: 2 as const, sampleId: 7, blurb: "Cusp breaks, wave inflections, and symmetry." },
  { tier: 3 as const, sampleId: 11, blurb: "Sculpted shields, vessels, clouds, and darts." },
  { tier: 4 as const, sampleId: 17, blurb: "Rockets, crowns, wings, and tight hooks." },
  { tier: 5 as const, sampleId: 30, blurb: "10 hard 7–12 node grandmaster emblems." }
];

export function HomePage({
  currentPlayer,
  playerLevels,
  onEnterGame,
  onOpenLeaderboard
}: Props) {
  const [showcaseId, setShowcaseId] = useState<number>(SHOWCASE_IDS[0]);
  const showcaseLevel = LEVELS.find((l) => l.id === showcaseId) ?? LEVELS[6];
  const showcasePath = anchorsToSvgPath(showcaseLevel.anchors, showcaseLevel.closed);

  const clearedCount = Object.keys(playerLevels).length;
  const resumeIndex = Math.min(
    LEVELS.length - 1,
    LEVELS.findIndex((l) => !playerLevels[l.id]) === -1
      ? LEVELS.length - 1
      : LEVELS.findIndex((l) => !playerLevels[l.id])
  );

  return (
    <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:py-14">
      {/* Hero Section */}
      <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-6">
          <p className="font-mono text-xs text-slate-400 tabular-nums">
            Pen-Tool Drafting Studio · {LEVELS.length} Vector Challenges · 5 Tiers
          </p>

          <h1 className="mt-3 max-w-xl text-3xl font-bold tracking-tight text-white [text-wrap:balance] sm:text-5xl sm:leading-[1.08]">
            Master the Bezier Pen Tool
          </h1>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Trace thirty precision vector shapes using authentic Adobe Illustrator controls. Pull
            symmetric handles, break sharp cusps, stay inside the guide corridor, and clear every
            shape within its node limit.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onEnterGame(clearedCount > 0 ? resumeIndex : 0)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sky-500 px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
            >
              <span>
                {currentPlayer && clearedCount > 0
                  ? `Continue · Level ${String(resumeIndex + 1).padStart(2, "0")}`
                  : "Enter Game Room"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/[0.03] px-5 py-3 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.06] hover:text-white whitespace-nowrap"
            >
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>View Leaderboard</span>
            </button>
          </div>

          <div className="mt-8 grid max-w-md grid-cols-3 gap-4 border-t border-white/8 pt-6 font-mono tabular-nums">
            <div>
              <div className="text-lg font-semibold text-white sm:text-xl">{LEVELS.length}</div>
              <div className="mt-0.5 font-sans text-xs text-slate-500">Vector Shapes</div>
            </div>
            <div>
              <div className="text-lg font-semibold text-white sm:text-xl">5 Tiers</div>
              <div className="mt-0.5 font-sans text-xs text-slate-500">Up to Grandmaster</div>
            </div>
            <div>
              <div className="text-lg font-semibold text-emerald-400 sm:text-xl">85%+</div>
              <div className="mt-0.5 font-sans text-xs text-slate-500">Clear Accuracy</div>
            </div>
          </div>
        </div>

        {/* Interactive Vector Geometry Showcase */}
        <div className="lg:col-span-6">
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0A0C10]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#11141B] px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  {String(showcaseLevel.id).padStart(2, "0")}. {showcaseLevel.name}
                </div>
                <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                  Tier {showcaseLevel.tier} · {showcaseLevel.parNodes} nodes ·{" "}
                  {showcaseLevel.closed ? "Closed Loop" : "Open Path"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onEnterGame(showcaseLevel.id - 1)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/12 px-3 py-1.5 text-xs font-medium text-sky-300 transition-colors hover:bg-sky-500/20 hover:text-white whitespace-nowrap shrink-0"
              >
                <span>Play Shape</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="relative aspect-[16/10] w-full">
              <svg
                viewBox="0 0 800 500"
                className="h-full w-full"
                role="img"
                aria-label={`Vector geometry preview of ${showcaseLevel.name}`}
              >
                {/* Drafting Grid */}
                <g stroke="rgba(148,163,184,0.06)" strokeWidth="1">
                  {[80, 160, 240, 320, 400, 480, 560, 640, 720].map((x) => (
                    <line key={`vx-${x}`} x1={x} y1={0} x2={x} y2={500} />
                  ))}
                  {[80, 160, 240, 320, 400, 480].map((y) => (
                    <line key={`hy-${y}`} x1={0} y1={y} x2={800} y2={y} />
                  ))}
                </g>

                {/* Guide Corridor */}
                <path
                  d={showcasePath}
                  fill="none"
                  stroke="rgba(99, 102, 241, 0.16)"
                  strokeWidth="28"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={showcasePath}
                  fill="none"
                  stroke="rgba(165, 180, 252, 0.55)"
                  strokeWidth="1.6"
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Crisp Vector Stroke */}
                <path
                  d={showcasePath}
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Bezier Handles & Anchor Nodes */}
                {showcaseLevel.anchors.map((a, idx) => {
                  const hasIn = Math.hypot(a.inX - a.x, a.inY - a.y) > 3;
                  const hasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 3;
                  return (
                    <g key={idx}>
                      {hasIn && (
                        <>
                          <line
                            x1={a.x}
                            y1={a.y}
                            x2={a.inX}
                            y2={a.inY}
                            stroke="rgba(245, 158, 11, 0.6)"
                            strokeWidth="1.3"
                          />
                          <circle cx={a.inX} cy={a.inY} r="3.5" fill="#F59E0B" />
                        </>
                      )}
                      {hasOut && (
                        <>
                          <line
                            x1={a.x}
                            y1={a.y}
                            x2={a.outX}
                            y2={a.outY}
                            stroke="rgba(245, 158, 11, 0.6)"
                            strokeWidth="1.3"
                          />
                          <circle cx={a.outX} cy={a.outY} r="3.5" fill="#F59E0B" />
                        </>
                      )}
                      <circle
                        cx={a.x}
                        cy={a.y}
                        r="5.5"
                        fill={idx === 0 ? "#10B981" : "#F8FAFC"}
                        stroke={a.broken ? "#F59E0B" : "#0C0E12"}
                        strokeWidth="2"
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Interactive Preview Selector */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/8 bg-[#11141B] p-2.5">
              {SHOWCASE_IDS.map((id) => {
                const item = LEVELS.find((l) => l.id === id);
                if (!item) return null;
                const active = item.id === showcaseLevel.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setShowcaseId(item.id)}
                    className={`min-h-[36px] flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-white/10 text-white"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    }`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 5-Tier Progression Strip */}
      <section className="mt-14 border-t border-white/8 pt-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
              Five Tiers of Vector Mastery
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Pick any tier to jump straight into the game room—player name is asked when entering.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Levels 01–30
          </span>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {TIER_META.map(({ tier, sampleId, blurb }) => {
            const tierLevels = LEVELS.filter((l) => l.tier === tier);
            const sample = LEVELS.find((l) => l.id === sampleId) ?? tierLevels[0];
            const firstIdx = tierLevels[0].id - 1;
            const pathD = anchorsToSvgPath(sample.anchors, sample.closed);
            const tierCleared = tierLevels.filter((l) => Boolean(playerLevels[l.id])).length;

            return (
              <button
                key={tier}
                type="button"
                onClick={() => onEnterGame(firstIdx)}
                className="group flex flex-col rounded-xl border border-white/8 bg-[#131720] p-4 text-left transition-colors hover:border-sky-500/50 hover:bg-[#161B26]"
              >
                <div className="mb-3 flex aspect-[16/10] w-full items-center justify-center rounded-lg bg-[#0A0C10] p-2">
                  <svg viewBox="0 0 800 500" className="h-full w-full">
                    <path
                      d={pathD}
                      fill="none"
                      stroke={tier === 5 ? "#F59E0B" : "#38BDF8"}
                      strokeWidth={20}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                  <span>Tier {tier}</span>
                  <span>
                    #{String(tierLevels[0].id).padStart(2, "0")}–
                    {String(tierLevels[tierLevels.length - 1].id).padStart(2, "0")}
                  </span>
                </div>

                <h3 className="mt-1 text-sm font-semibold text-white group-hover:text-sky-300 transition-colors">
                  {tierLevels[0].tierName}
                </h3>

                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-400">
                  {blurb}
                </p>

                <div className="mt-3 flex items-center justify-between border-t border-white/6 pt-2.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>
                    {tierCleared}/{tierLevels.length} cleared
                  </span>
                  <span className="text-sky-400 group-hover:translate-x-0.5 transition-transform">
                    Play →
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* How It Works / Core Rules */}
      <section className="mt-14 border-t border-white/8 pt-10">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-white">01. Illustrator Pen Controls</h3>
            <p className="text-sm leading-relaxed text-slate-400">
              Click for sharp corners, Click + Drag for symmetric curves, Alt + Drag to break
              cusps, Hold Shift for 45° snapping, and Hold Space to reposition while placing.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-white">02. Strict Corridor & Node Limit</h3>
            <p className="text-sm leading-relaxed text-slate-400">
              Every node and Bezier curve must stay strictly inside the guide corridor within each
              level's par node count—out-of-bounds strokes highlight red and revert automatically.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-white">03. Guided Demo & Live Ranking</h3>
            <p className="text-sm leading-relaxed text-slate-400">
              Each level includes an optional one-time ghost pen tutorial that clears cleanly when
              finished. Hit 85%+ accuracy to auto-advance and climb the studio leaderboard.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

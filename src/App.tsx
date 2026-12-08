import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX
} from "lucide-react";
import type { Anchor, LevelBest } from "./types";
import { LEVELS } from "./lib/levels";
import {
  PASS_ACCURACY,
  calculateLevelScore,
  evaluatePathMatch,
  isPathInsideCorridor,
  samplePath
} from "./lib/bezierMath";
import {
  fetchPlayerFromApi,
  loadLocalStore,
  postScoreToApi,
  saveLocalStore
} from "./lib/api";
import { studioAudio } from "./lib/audio";
import { BezierCanvas } from "./components/BezierCanvas";
import { NameEntryModal } from "./components/NameEntryModal";
import { LevelsModal } from "./components/LevelsModal";
import { LeaderboardModal } from "./components/LeaderboardModal";

const TUTORIAL_ENABLED_KEY = "beziercraft_tutorial_enabled_v1";
const TUTORIAL_SEEN_KEY = "beziercraft_tutorial_seen_v1";

function loadTutorialEnabled(): boolean {
  try {
    const raw = localStorage.getItem(TUTORIAL_ENABLED_KEY);
    if (raw !== null) return raw === "true";
  } catch {
    // ignore storage errors
  }
  return true;
}

function loadSeenTutorials(): Set<number> {
  try {
    const raw = localStorage.getItem(TUTORIAL_SEEN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((n): n is number => typeof n === "number"));
      }
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function saveSeenTutorials(seen: Set<number>): void {
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  const [store, setStore] = useState(() => loadLocalStore());
  const [levelIdx, setLevelIdx] = useState(0);
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [closed, setClosed] = useState(false);
  const [, setHistory] = useState<{ anchors: Anchor[]; closed: boolean }[]>([]);
  const [showHints, setShowHints] = useState(false);
  const [showHandles, setShowHandles] = useState(true);
  const [tutorialEnabled, setTutorialEnabled] = useState<boolean>(() => loadTutorialEnabled());
  const [tutorialPlaying, setTutorialPlaying] = useState(false);
  const [tutorialRunId, setTutorialRunId] = useState(0);
  const seenTutorialsRef = useRef<Set<number>>(loadSeenTutorials());
  const [muted, setMuted] = useState(false);

  const [nameModalOpen, setNameModalOpen] = useState(() => !loadLocalStore().currentPlayer);
  const [levelsModalOpen, setLevelsModalOpen] = useState(false);
  const [leaderboardModalOpen, setLeaderboardModalOpen] = useState(false);

  const [banner, setBanner] = useState<{
    stars: number;
    accuracy: number;
    score: number;
  } | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [autoAdvancing, setAutoAdvancing] = useState(false);
  const [externalNotice, setExternalNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const level = LEVELS[levelIdx];

  const cancelAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setAutoAdvancing(false);
  }, []);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setExternalNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setExternalNotice(null), 2400);
  }, []);

  const selectPlayer = useCallback(async (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setStore((prev) => {
      const next = {
        currentPlayer: clean,
        players: {
          ...prev.players,
          [clean]: prev.players[clean] ?? { levels: {} }
        }
      };
      saveLocalStore(next);
      return next;
    });
    setNameModalOpen(false);

    try {
      const remoteLevels = await fetchPlayerFromApi(clean);
      if (remoteLevels) {
        setStore((prev) => {
          const existing = prev.players[clean]?.levels ?? {};
          const merged: Record<number, LevelBest> = { ...existing };
          for (const [lvlKey, remoteBest] of Object.entries(remoteLevels)) {
            const id = Number(lvlKey);
            const localBest = merged[id];
            if (!localBest || remoteBest.score >= localBest.score) {
              merged[id] = remoteBest;
            }
          }
          const next = {
            ...prev,
            players: { ...prev.players, [clean]: { levels: merged } }
          };
          saveLocalStore(next);
          return next;
        });
      }
    } catch {
      // Keep local cache if server is temporarily unavailable
    }
  }, []);

  useEffect(() => {
    const initial = loadLocalStore().currentPlayer;
    if (initial) {
      selectPlayer(initial);
    }
  }, [selectPlayer]);

  const loadLevel = useCallback(
    (idx: number) => {
      cancelAutoAdvance();
      setLevelIdx(Math.max(0, Math.min(LEVELS.length - 1, idx)));
      setAnchors([]);
      setClosed(false);
      setHistory([]);
      setBanner(null);
      setBannerDismissed(false);
      setExternalNotice(null);
      setTutorialPlaying(false);
    },
    [cancelAutoAdvance]
  );

  // Automatically play the tutorial animation once per level when enabled and ready
  useEffect(() => {
    if (!tutorialEnabled || nameModalOpen || levelsModalOpen || leaderboardModalOpen) {
      return;
    }
    if (anchors.length > 0 || closed) {
      return;
    }
    if (!seenTutorialsRef.current.has(level.id)) {
      seenTutorialsRef.current.add(level.id);
      saveSeenTutorials(seenTutorialsRef.current);
      setTutorialPlaying(true);
      setTutorialRunId((n) => n + 1);
    }
  }, [tutorialEnabled, level.id, nameModalOpen, levelsModalOpen, leaderboardModalOpen, anchors.length, closed]);

  const handleToggleTutorial = useCallback(() => {
    setTutorialEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(TUTORIAL_ENABLED_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      if (!next) {
        setTutorialPlaying(false);
      } else if (anchors.length === 0 && !closed && !seenTutorialsRef.current.has(level.id)) {
        seenTutorialsRef.current.add(level.id);
        saveSeenTutorials(seenTutorialsRef.current);
        setTutorialPlaying(true);
        setTutorialRunId((n) => n + 1);
      }
      return next;
    });
  }, [anchors.length, closed, level.id]);

  const handleReplayTutorial = useCallback(() => {
    cancelAutoAdvance();
    if (!tutorialEnabled) {
      setTutorialEnabled(true);
      try {
        localStorage.setItem(TUTORIAL_ENABLED_KEY, "true");
      } catch {
        // ignore storage errors
      }
    }
    setAnchors([]);
    setClosed(false);
    setHistory([]);
    setBanner(null);
    setBannerDismissed(false);
    setExternalNotice(null);
    seenTutorialsRef.current.add(level.id);
    saveSeenTutorials(seenTutorialsRef.current);
    setTutorialPlaying(true);
    setTutorialRunId((n) => n + 1);
  }, [cancelAutoAdvance, level.id, tutorialEnabled]);

  const handleTutorialFinish = useCallback((completedNaturally: boolean) => {
    setTutorialPlaying(false);
    if (completedNaturally) {
      setAnchors([]);
      setClosed(false);
      setHistory([]);
      setBanner(null);
      setBannerDismissed(false);
    }
  }, []);

  const undo = useCallback(() => {
    cancelAutoAdvance();
    setHistory((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setAnchors(last.anchors);
      setClosed(last.closed);
      setBannerDismissed(false);
      return prev.slice(0, -1);
    });
  }, [cancelAutoAdvance]);

  const clearCanvas = useCallback(() => {
    cancelAutoAdvance();
    if (!anchors.length && !closed) return;
    setHistory((prev) => [...prev.slice(-59), { anchors, closed }]);
    setAnchors([]);
    setClosed(false);
    setBanner(null);
    setBannerDismissed(false);
    setExternalNotice(null);
  }, [anchors, cancelAutoAdvance, closed]);

  const handleCanvasChange = useCallback(
    (nextAnchors: Anchor[], nextClosed: boolean, pushHist: boolean) => {
      if (pushHist) {
        setHistory((prev) => [...prev.slice(-59), { anchors, closed }]);
      }
      setAnchors(nextAnchors);
      setClosed(nextClosed);
      setBannerDismissed(false);
    },
    [anchors, closed]
  );

  const targetPolyline = useMemo(
    () => samplePath(level.anchors, level.closed, 44),
    [level]
  );

  const handleCanvasRevert = useCallback((prevAnchors: Anchor[], prevClosed: boolean) => {
    setHistory((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
    setAnchors(prevAnchors);
    setClosed(prevClosed);
  }, []);

  const checkCompletion = useCallback(
    async (
      manual: boolean,
      overrideAnchors?: Anchor[],
      overrideClosed?: boolean
    ) => {
      const activeAnchors = overrideAnchors ?? anchors;
      const activeClosed = overrideClosed ?? closed;

      const { accuracy, ready } = evaluatePathMatch(
        activeAnchors,
        activeClosed,
        level.anchors,
        level.closed
      );
      const withinLimit = activeAnchors.length <= level.parNodes;
      const insideCorridor = isPathInsideCorridor(activeAnchors, activeClosed, targetPolyline);

      if (ready && withinLimit && insideCorridor && accuracy >= PASS_ACCURACY) {
        const calc = calculateLevelScore(accuracy, activeAnchors.length, level.parNodes);
        const player = store.currentPlayer;

        setStore((prev) => {
          const rec = prev.players[player] ?? { levels: {} };
          const old = rec.levels[level.id];
          const updated: LevelBest = {
            score: Math.max(calc.score, old?.score ?? 0),
            accuracy: Math.max(accuracy, old?.accuracy ?? 0),
            stars: Math.max(calc.stars, old?.stars ?? 0),
            nodes: old && old.score > calc.score ? old.nodes : activeAnchors.length
          };
          const next = {
            ...prev,
            players: {
              ...prev.players,
              [player]: { levels: { ...rec.levels, [level.id]: updated } }
            }
          };
          saveLocalStore(next);
          return next;
        });

        if (manual || !bannerDismissed) {
          studioAudio.playClear();
          setBanner({ stars: calc.stars, accuracy, score: calc.score });
          if (levelIdx < LEVELS.length - 1) {
            cancelAutoAdvance();
            setAutoAdvancing(true);
            const nextIdx = levelIdx + 1;
            autoAdvanceTimerRef.current = window.setTimeout(() => {
              autoAdvanceTimerRef.current = null;
              loadLevel(nextIdx);
            }, 1500);
          }
        }

        if (player) {
          try {
            const best = await postScoreToApi(player, level.id, accuracy, activeAnchors.length);
            if (best) {
              setStore((prev) => {
                const rec = prev.players[player] ?? { levels: {} };
                const next = {
                  ...prev,
                  players: {
                    ...prev.players,
                    [player]: { levels: { ...rec.levels, [level.id]: best } }
                  }
                };
                saveLocalStore(next);
                return next;
              });
            }
          } catch {
            // Local progress remains preserved
          }
        }
      } else if (manual) {
        studioAudio.playReject();
        if (!withinLimit) {
          flashNotice(
            `Must complete within ${level.parNodes} nodes (currently ${activeAnchors.length})`
          );
        } else if (!insideCorridor) {
          flashNotice("Keep your entire drawn path inside the guide corridor");
        } else if (level.closed && !activeClosed) {
          flashNotice("Close the loop by clicking the emerald starting node");
        } else {
          flashNotice(
            `Current accuracy ${accuracy.toFixed(1)}% — reach ${PASS_ACCURACY.toFixed(0)}% to clear`
          );
        }
      }
    },
    [
      anchors,
      closed,
      level,
      levelIdx,
      targetPolyline,
      store.currentPlayer,
      bannerDismissed,
      flashNotice,
      cancelAutoAdvance,
      loadLevel
    ]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (nameModalOpen || levelsModalOpen || leaderboardModalOpen) return;
      if (e.code === "Space") e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if (e.key === "Escape") {
        clearCanvas();
      } else if (e.key.toLowerCase() === "h") {
        setShowHints((v) => !v);
      } else if (e.key.toLowerCase() === "v") {
        setShowHandles((v) => !v);
      } else if (e.key.toLowerCase() === "t") {
        handleToggleTutorial();
      } else if (e.key === "Enter") {
        checkCompletion(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    nameModalOpen,
    levelsModalOpen,
    leaderboardModalOpen,
    undo,
    clearCanvas,
    checkCompletion,
    handleToggleTutorial
  ]);

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      studioAudio.muted = next;
      return next;
    });
  };

  const { accuracy } = useMemo(
    () => evaluatePathMatch(anchors, closed, level.anchors, level.closed),
    [anchors, closed, level]
  );

  const playerLevels = store.players[store.currentPlayer]?.levels ?? {};
  const summary = useMemo(() => {
    const entries = Object.values(playerLevels);
    const cleared = entries.length;
    const totalScore = entries.reduce((s, e) => s + e.score, 0);
    const avgAcc = cleared ? entries.reduce((s, e) => s + e.accuracy, 0) / cleared : 0;
    return { cleared, totalScore, avgAcc };
  }, [playerLevels]);

  const bestThisLevel = playerLevels[level.id];

  return (
    <div className="flex min-h-screen flex-col bg-[#0C0E12] text-[#E8ECF4]">
      {/* Strict 3-Zone Top Bar */}
      <header className="border-b border-white/8 bg-[#11141B]">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-8 px-5 py-3.5">
          {/* Zone 1: Single wordmark */}
          <span className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            BezierCraft
          </span>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="flex items-center gap-6 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => {
                cancelAutoAdvance();
                setLevelsModalOpen(true);
              }}
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              All {LEVELS.length} Levels
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardModalOpen(true)}
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-white whitespace-nowrap shrink-0"
              aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span className="hidden sm:inline">{muted ? "Muted" : "Sound"}</span>
            </button>
          </nav>

          {/* Zone 3: Single primary action / profile switch */}
          <button
            type="button"
            onClick={() => setNameModalOpen(true)}
            className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-sky-500/10 hover:text-white whitespace-nowrap shrink-0"
          >
            {store.currentPlayer ? `${store.currentPlayer} · Switch` : "Sign In"}
          </button>
        </div>
      </header>

      {/* Main Drafting Workspace */}
      <main className="mx-auto grid w-full max-w-[1380px] flex-1 grid-cols-1 gap-6 px-5 py-6 lg:grid-cols-[1fr_308px]">
        <section className="flex flex-col gap-4">
          {/* Level Header & Live Tabular Metrics (Zero-Pill Metadata) */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/8 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                <span>Tier {level.tier}</span>
                <span aria-hidden="true">·</span>
                <span>{level.tierName}</span>
                <span aria-hidden="true">·</span>
                <span>{level.closed ? "Closed Loop" : "Open Path"}</span>
              </div>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">
                {String(level.id).padStart(2, "0")}. {level.name}
              </h1>
              <p className="mt-0.5 text-sm text-slate-400">{level.desc}</p>
            </div>

            <div className="flex items-center gap-6 font-mono tabular-nums">
              <div className="text-right">
                <div className="font-sans text-[11px] text-slate-500">Nodes / Limit</div>
                <div
                  className={`text-base font-semibold ${
                    anchors.length > level.parNodes
                      ? "text-rose-400"
                      : anchors.length === level.parNodes
                        ? "text-amber-400"
                        : "text-emerald-400"
                  }`}
                >
                  {anchors.length} / {level.parNodes}
                </div>
              </div>
              <div className="h-7 w-px bg-white/8" aria-hidden="true" />
              <div className="text-right">
                <div className="font-sans text-[11px] text-slate-500">Accuracy</div>
                <div
                  className={`text-base font-semibold ${
                    accuracy >= 92
                      ? "text-emerald-400"
                      : accuracy >= PASS_ACCURACY
                        ? "text-amber-400"
                        : "text-slate-200"
                  }`}
                >
                  {accuracy.toFixed(1)}%
                </div>
              </div>
              <div className="h-7 w-px bg-white/8" aria-hidden="true" />
              <div className="text-right">
                <div className="font-sans text-[11px] text-slate-500">Total Score</div>
                <div className="text-base font-semibold text-white">
                  {summary.totalScore.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Pen-Tool Drafting Stage */}
          <div className="relative">
            <BezierCanvas
              level={level}
              anchors={anchors}
              closed={closed}
              accuracy={accuracy}
              showHints={showHints}
              showHandles={showHandles}
              tutorialPlaying={tutorialPlaying}
              tutorialRunId={tutorialRunId}
              externalNotice={externalNotice}
              onTutorialFinish={handleTutorialFinish}
              onChange={handleCanvasChange}
              onRevert={handleCanvasRevert}
              onStrokeEnd={(finalAnchors, finalClosed) =>
                checkCompletion(false, finalAnchors, finalClosed)
              }
            />

            {banner && (
              <div className="absolute right-4 bottom-4 left-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-500/40 bg-[#10181F]/95 px-5 py-3.5 shadow-2xl backdrop-blur-md">
                <div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-base tracking-widest text-amber-400">
                      {"★".repeat(banner.stars)}
                      {"☆".repeat(3 - banner.stars)}
                    </span>
                    <strong className="text-sm font-semibold text-white">
                      {levelIdx === LEVELS.length - 1
                        ? `All ${LEVELS.length} Challenges Cleared`
                        : autoAdvancing
                          ? `Shape Cleared · Loading Level ${levelIdx + 2}...`
                          : "Shape Cleared"}
                    </strong>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-slate-300 tabular-nums">
                    {banner.accuracy.toFixed(1)}% accuracy · {anchors.length}/{level.parNodes} nodes · +
                    {banner.score} pts
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      cancelAutoAdvance();
                      setBannerDismissed(true);
                      setBanner(null);
                    }}
                    className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] whitespace-nowrap"
                  >
                    {autoAdvancing ? "Stay" : "Keep Refining"}
                  </button>
                  {levelIdx < LEVELS.length - 1 && (
                    <button
                      type="button"
                      onClick={() => loadLevel(levelIdx + 1)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
                    >
                      <span>Next Now</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Workspace Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => loadLevel(levelIdx - 1)}
                disabled={levelIdx === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white disabled:opacity-40 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => loadLevel(levelIdx + 1)}
                disabled={levelIdx === LEVELS.length - 1}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white disabled:opacity-40 whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              <div className="mx-1 hidden h-5 w-px bg-white/10 sm:block" aria-hidden="true" />

              <button
                type="button"
                onClick={undo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHints((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  showHints
                    ? "border-amber-500/60 bg-amber-500/12 text-amber-300"
                    : "border-white/10 bg-[#141820] text-slate-200 hover:border-white/20 hover:text-white"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Hints (H)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHandles((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  showHandles
                    ? "border-sky-500/60 bg-sky-500/12 text-sky-300"
                    : "border-white/10 bg-[#141820] text-slate-200 hover:border-white/20 hover:text-white"
                }`}
              >
                {showHandles ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>Handles (V)</span>
              </button>
              <button
                type="button"
                onClick={handleToggleTutorial}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  tutorialEnabled
                    ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-300"
                    : "border-white/10 bg-[#141820] text-slate-400 hover:border-white/20 hover:text-slate-200"
                }`}
              >
                <span>Tutorial: {tutorialEnabled ? "On" : "Off"}</span>
              </button>
              {tutorialEnabled && (
                <button
                  type="button"
                  onClick={handleReplayTutorial}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141820] px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white whitespace-nowrap"
                  title="Replay this level's tutorial animation"
                >
                  <Play className="h-3 w-3" />
                  <span>Replay</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => checkCompletion(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Check Shape</span>
            </button>
          </div>
        </section>

        {/* Right Reference Sidebar */}
        <aside className="flex flex-col gap-5">
          <div className="rounded-xl border border-white/8 bg-[#131720] p-5">
            <h2 className="text-sm font-semibold text-white">Studio Progress</h2>
            <div className="mt-3 flex items-baseline justify-between font-mono text-xs text-slate-300 tabular-nums">
              <span>
                {summary.cleared} / {LEVELS.length} Cleared
              </span>
              <span className="text-slate-400">Avg {summary.avgAcc.toFixed(1)}%</span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
              <div
                className="h-full rounded-full bg-sky-400 transition-transform duration-300"
                style={{ width: `${(summary.cleared / LEVELS.length) * 100}%` }}
              />
            </div>

            <div className="mt-4 border-t border-white/8 pt-3.5 text-xs text-slate-400">
              {bestThisLevel ? (
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="font-sans text-slate-400">Level Best</span>
                  <span className="text-slate-200">
                    <span className="text-amber-400">{"★".repeat(bestThisLevel.stars)}</span>{" "}
                    {bestThisLevel.accuracy.toFixed(1)}% · {bestThisLevel.score} pts
                  </span>
                </div>
              ) : (
                <span>Reach {PASS_ACCURACY.toFixed(0)}% accuracy to clear this level.</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-[#131720] p-5">
            <h2 className="text-sm font-semibold text-white">Illustrator Pen Controls</h2>
            <dl className="mt-3.5 space-y-2.5 text-xs">
              {[
                ["Sharp corner anchor", "Click"],
                ["Smooth symmetric handles", "Click + Drag"],
                ["Break cusp / convert node", "Alt + Drag"],
                ["Reset anchor to corner", "Alt + Click"],
                ["Snap 45° angle", "Hold Shift"],
                ["Reposition while placing", "Hold Space"],
                ["Retract outgoing handle", "Click Last Node"],
                ["Close loop", "Click 1st Node"],
                ["Delete anchor", "Right-Click"],
                ["Undo / Clear canvas", "Ctrl+Z / Esc"]
              ].map(([label, shortcut]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <dt className="text-slate-400">{label}</dt>
                  <dd className="font-mono text-[11px] font-medium text-sky-300 whitespace-nowrap">
                    {shortcut}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </main>

      <NameEntryModal
        open={nameModalOpen}
        canDismiss={Boolean(store.currentPlayer)}
        recentPlayers={Object.keys(store.players)}
        onSelect={selectPlayer}
        onClose={() => setNameModalOpen(false)}
      />

      <LevelsModal
        open={levelsModalOpen}
        currentLevelId={level.id}
        playerLevels={playerLevels}
        onSelectLevel={loadLevel}
        onClose={() => setLevelsModalOpen(false)}
      />

      <LeaderboardModal
        open={leaderboardModalOpen}
        currentPlayer={store.currentPlayer}
        onClose={() => setLeaderboardModalOpen(false)}
      />
    </div>
  );
}

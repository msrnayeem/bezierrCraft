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
import { HomePage } from "./components/HomePage";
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
  const [page, setPage] = useState<"home" | "game">("home");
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

  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameModalSwitching, setNameModalSwitching] = useState(false);
  const pendingLevelIdxRef = useRef<number | null>(null);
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

  const syncRemotePlayer = useCallback(async (clean: string) => {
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

  const selectPlayer = useCallback(
    async (name: string) => {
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
      setNameModalSwitching(false);

      if (pendingLevelIdxRef.current !== null) {
        const target = pendingLevelIdxRef.current;
        pendingLevelIdxRef.current = null;
        loadLevel(target);
        setPage("game");
      }

      await syncRemotePlayer(clean);
    },
    [loadLevel, syncRemotePlayer]
  );

  const requestEnterGame = useCallback(
    (targetLevelIdx?: number) => {
      cancelAutoAdvance();
      const targetIdx = targetLevelIdx !== undefined ? targetLevelIdx : levelIdx;
      if (!store.currentPlayer) {
        pendingLevelIdxRef.current = targetIdx;
        setNameModalSwitching(false);
        setNameModalOpen(true);
        return;
      }
      loadLevel(targetIdx);
      setPage("game");
    },
    [cancelAutoAdvance, levelIdx, loadLevel, store.currentPlayer]
  );

  useEffect(() => {
    const initial = loadLocalStore().currentPlayer;
    if (initial) {
      syncRemotePlayer(initial);
    }
  }, [syncRemotePlayer]);

  useEffect(() => {
    document.title =
      page === "home"
        ? "BezierCraft – Interactive Bezier Pen-Tool Game"
        : `${String(level.id).padStart(2, "0")}. ${level.name} — BezierCraft`;
  }, [page, level.id, level.name]);

  // Automatically play the tutorial animation once per level when inside the game room
  useEffect(() => {
    if (
      page !== "game" ||
      !tutorialEnabled ||
      nameModalOpen ||
      levelsModalOpen ||
      leaderboardModalOpen
    ) {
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
  }, [
    page,
    tutorialEnabled,
    level.id,
    nameModalOpen,
    levelsModalOpen,
    leaderboardModalOpen,
    anchors.length,
    closed
  ]);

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
      if (page !== "game" || nameModalOpen || levelsModalOpen || leaderboardModalOpen) return;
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
    page,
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
    <div
      className={`flex flex-col bg-[#0C0E12] text-[#E8ECF4] ${
        page === "game" ? "min-h-dvh lg:h-dvh lg:overflow-hidden" : "min-h-dvh"
      }`}
    >
      {/* Strict 3-Zone Responsive Top Bar */}
      <header className="shrink-0 border-b border-white/8 bg-[#11141B]">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-4 py-2.5 sm:gap-8 sm:px-6 sm:py-3">
          {/* Zone 1: Single wordmark link */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              cancelAutoAdvance();
              setTutorialPlaying(false);
              setPage("home");
            }}
            className="text-base font-bold tracking-tight text-white transition-colors hover:text-sky-300 whitespace-nowrap shrink-0"
          >
            BezierCraft
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="flex items-center gap-3.5 text-xs font-medium text-slate-400 sm:gap-6 sm:text-sm">
            <button
              type="button"
              onClick={() => {
                cancelAutoAdvance();
                setTutorialPlaying(false);
                setPage("home");
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                page === "home" ? "text-white" : "hover:text-white"
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                cancelAutoAdvance();
                setLevelsModalOpen(true);
              }}
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              <span className="sm:hidden">Levels</span>
              <span className="hidden sm:inline">All {LEVELS.length} Levels</span>
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardModalOpen(true)}
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              <span className="sm:hidden">Ranks</span>
              <span className="hidden sm:inline">Leaderboard</span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-white whitespace-nowrap shrink-0"
              aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span className="hidden md:inline">{muted ? "Muted" : "Sound"}</span>
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          {page === "home" ? (
            <button
              type="button"
              onClick={() => requestEnterGame()}
              className="min-h-[38px] rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0 sm:px-4"
            >
              Play Game
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                pendingLevelIdxRef.current = null;
                setNameModalSwitching(true);
                setNameModalOpen(true);
              }}
              className="max-w-[130px] truncate rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-sky-500/10 hover:text-white whitespace-nowrap shrink-0 sm:max-w-[190px] sm:px-3.5"
            >
              {store.currentPlayer ? `${store.currentPlayer} · Switch` : "Enter Name"}
            </button>
          )}
        </div>
      </header>

      {page === "home" ? (
        <HomePage
          currentPlayer={store.currentPlayer}
          playerLevels={playerLevels}
          onEnterGame={requestEnterGame}
          onOpenLeaderboard={() => setLeaderboardModalOpen(true)}
        />
      ) : (
        /* Main Viewport-Fit Responsive Game Drafting Workspace */
        <main className="mx-auto grid w-full max-w-[1380px] flex-1 grid-cols-1 gap-4 px-4 py-3 sm:px-6 sm:py-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_304px]">
          <section className="flex min-h-0 min-w-0 flex-col gap-3">
            {/* Level Header & Live Tabular Metrics */}
            <div className="flex shrink-0 flex-col justify-between gap-3 border-b border-white/8 pb-2.5 sm:flex-row sm:items-end">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-slate-400">
                  <span>Tier {level.tier}</span>
                  <span aria-hidden="true">·</span>
                  <span>{level.tierName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{level.closed ? "Closed Loop" : "Open Path"}</span>
                </div>
                <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-white sm:text-xl">
                  {String(level.id).padStart(2, "0")}. {level.name}
                </h1>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400 sm:text-sm">
                  {level.desc}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-white/6 pt-3 font-mono tabular-nums sm:justify-end sm:gap-6 sm:border-t-0 sm:pt-0 shrink-0">
                <div className="text-left sm:text-right">
                  <div className="font-sans text-[11px] text-slate-500">Nodes / Limit</div>
                  <div
                    className={`text-sm font-semibold sm:text-base ${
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
                <div className="text-center sm:text-right">
                  <div className="font-sans text-[11px] text-slate-500">Accuracy</div>
                  <div
                    className={`text-sm font-semibold sm:text-base ${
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
                  <div className="text-sm font-semibold text-white sm:text-base">
                    {summary.totalScore.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Pen-Tool Drafting Stage */}
            <div className="relative min-h-0 lg:flex-1">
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
                <div className="mt-3 flex flex-col justify-between gap-3 rounded-xl border border-emerald-500/40 bg-[#10181F]/95 px-4 py-3.5 shadow-2xl backdrop-blur-md sm:absolute sm:right-4 sm:bottom-4 sm:left-4 sm:mt-0 sm:flex-row sm:items-center sm:px-5">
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
                      {banner.accuracy.toFixed(1)}% accuracy · {anchors.length}/{level.parNodes}{" "}
                      nodes · +{banner.score} pts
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
                      className="min-h-[40px] flex-1 rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] whitespace-nowrap sm:flex-none"
                    >
                      {autoAdvancing ? "Stay" : "Keep Refining"}
                    </button>
                    {levelIdx < LEVELS.length - 1 && (
                      <button
                        type="button"
                        onClick={() => loadLevel(levelIdx + 1)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap sm:flex-none"
                      >
                        <span>Next Now</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Responsive Workspace Action Bar */}
            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadLevel(levelIdx - 1)}
                  disabled={levelIdx === 0}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white disabled:opacity-40 whitespace-nowrap"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  onClick={() => loadLevel(levelIdx + 1)}
                  disabled={levelIdx === LEVELS.length - 1}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white disabled:opacity-40 whitespace-nowrap"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>

                <div className="mx-1 hidden h-5 w-px bg-white/10 sm:block" aria-hidden="true" />

                <button
                  type="button"
                  onClick={undo}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHints((v) => !v)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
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
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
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
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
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
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/10 bg-[#141820] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white whitespace-nowrap"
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
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap sm:w-auto"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Check Shape</span>
              </button>
            </div>
          </section>

          {/* Responsive Reference Sidebar */}
          <aside className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:flex lg:min-h-0 lg:flex-col lg:overflow-y-auto">
            <div className="rounded-xl border border-white/8 bg-[#131720] p-4">
              <h2 className="text-sm font-semibold text-white">Studio Progress</h2>
              <div className="mt-2.5 flex items-baseline justify-between font-mono text-xs text-slate-300 tabular-nums">
                <span>
                  {summary.cleared} / {LEVELS.length} Cleared
                </span>
                <span className="text-slate-400">Avg {summary.avgAcc.toFixed(1)}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                <div
                  className="h-full rounded-full bg-sky-400 transition-transform duration-300"
                  style={{ width: `${(summary.cleared / LEVELS.length) * 100}%` }}
                />
              </div>

              <div className="mt-3 border-t border-white/8 pt-3 text-xs text-slate-400">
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

            <div className="rounded-xl border border-white/8 bg-[#131720] p-4">
              <h2 className="text-sm font-semibold text-white">Illustrator Pen Controls</h2>
              <dl className="mt-2.5 space-y-2 text-xs">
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
      )}

      {/* Persistent Creator Attribution Footer */}
      <footer className="mt-auto shrink-0 border-t border-white/8 bg-[#0E1118]">
        <div className="mx-auto flex max-w-[1380px] flex-col items-center justify-between gap-1.5 px-4 py-2.5 text-xs text-slate-400 sm:flex-row sm:px-6 sm:py-3">
          <span>BezierCraft · Precision Pen-Tool Studio</span>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-200">Msr Nayeem</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <a
              href="https://github.com/msrnayeem"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-sky-400 transition-colors hover:text-sky-300 hover:underline"
            >
              github/msrnayeem
            </a>
          </div>
        </div>
      </footer>

      <NameEntryModal
        open={nameModalOpen}
        canDismiss={page === "home" || Boolean(store.currentPlayer)}
        isSwitching={nameModalSwitching}
        initialName={nameModalSwitching ? "" : store.currentPlayer}
        recentPlayers={Object.keys(store.players)}
        onSelect={selectPlayer}
        onClose={() => {
          pendingLevelIdxRef.current = null;
          setNameModalOpen(false);
          setNameModalSwitching(false);
        }}
      />

      <LevelsModal
        open={levelsModalOpen}
        currentLevelId={level.id}
        playerLevels={playerLevels}
        onSelectLevel={(idx) => {
          if (page === "home") {
            requestEnterGame(idx);
          } else {
            loadLevel(idx);
          }
        }}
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

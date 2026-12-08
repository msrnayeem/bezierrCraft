import type { LeaderboardEntry, LevelBest, PlayerRecord } from "../types";

const LOCAL_CACHE_KEY = "beziercraft_studio_cache_v1";

export interface LocalStore {
  currentPlayer: string;
  players: Record<string, PlayerRecord>;
}

export function loadLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (raw) return JSON.parse(raw) as LocalStore;
  } catch {
    // ignore storage errors
  }
  return { currentPlayer: "", players: {} };
}

export function saveLocalStore(store: LocalStore): void {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

export async function fetchPlayerFromApi(
  name: string
): Promise<Record<number, LevelBest> | null> {
  const res = await fetch(`/api/player?name=${encodeURIComponent(name)}`);
  if (!res.ok) return null;
  const data = (await res.json()) as { levels?: Record<number, LevelBest> };
  return data.levels ?? {};
}

export async function postScoreToApi(
  playerName: string,
  levelId: number,
  accuracy: number,
  nodes: number
): Promise<LevelBest | null> {
  const res = await fetch("/api/score", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ playerName, levelId, accuracy, nodes })
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { best?: LevelBest };
  return data.best ?? null;
}

export async function fetchLeaderboardFromApi(): Promise<LeaderboardEntry[]> {
  const res = await fetch("/api/leaderboard");
  if (!res.ok) throw new Error("Unable to load leaderboard");
  const data = (await res.json()) as { leaderboard?: LeaderboardEntry[] };
  return data.leaderboard ?? [];
}

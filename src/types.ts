export interface Point {
  x: number;
  y: number;
}

export interface Anchor {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  broken: boolean;
}

export interface LevelDef {
  id: number;
  tier: 1 | 2 | 3 | 4 | 5;
  tierName: string;
  name: string;
  desc: string;
  closed: boolean;
  parNodes: number;
  anchors: Anchor[];
}

export interface LevelBest {
  score: number;
  accuracy: number;
  stars: number;
  nodes: number;
}

export interface PlayerRecord {
  levels: Record<number, LevelBest>;
}

export interface LeaderboardEntry {
  name: string;
  isSeed: number;
  cleared: number;
  avgAcc: number;
  totalScore: number;
}

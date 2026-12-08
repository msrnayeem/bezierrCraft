import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const PASS_ACCURACY = 85.0;

const PAR_NODES: Record<number, number> = {
  1: 2, 2: 3, 3: 6, 4: 3, 5: 4,
  6: 4, 7: 4, 8: 4, 9: 3, 10: 2,
  11: 6, 12: 6, 13: 6, 14: 6, 15: 4,
  16: 7, 17: 8, 18: 7, 19: 6, 20: 7,
  21: 7, 22: 10, 23: 7, 24: 8, 25: 8,
  26: 10, 27: 8, 28: 8, 29: 10, 30: 12
};

interface LevelScoreRow {
  score: number;
  accuracy: number;
  stars: number;
  nodes: number;
  updatedAt: number;
}

interface StoredPlayer {
  name: string;
  isSeed: number;
  createdAt: number;
  updatedAt: number;
  levels: Record<number, LevelScoreRow>;
}

interface DbFile {
  players: Record<string, StoredPlayer>;
}

const DATA_DIR = path.resolve(__dirname, "data");
const DATA_FILE = path.resolve(DATA_DIR, "leaderboard.json");

function createSeedData(): DbFile {
  const ts = 1700000000;
  return {
    players: {
      "Klara V.": {
        name: "Klara V.",
        isSeed: 1,
        createdAt: ts,
        updatedAt: ts,
        levels: {
          1: { score: 1300, accuracy: 100.0, stars: 3, nodes: 2, updatedAt: ts },
          2: { score: 1295, accuracy: 99.5, stars: 3, nodes: 3, updatedAt: ts },
          3: { score: 1280, accuracy: 98.0, stars: 3, nodes: 6, updatedAt: ts },
          4: { score: 1272, accuracy: 97.2, stars: 3, nodes: 3, updatedAt: ts },
          5: { score: 1288, accuracy: 98.8, stars: 3, nodes: 4, updatedAt: ts },
          6: { score: 1265, accuracy: 96.5, stars: 3, nodes: 4, updatedAt: ts }
        }
      },
      "Julian M.": {
        name: "Julian M.",
        isSeed: 1,
        createdAt: ts,
        updatedAt: ts,
        levels: {
          1: { score: 1290, accuracy: 99.0, stars: 3, nodes: 2, updatedAt: ts },
          2: { score: 1260, accuracy: 96.0, stars: 2, nodes: 3, updatedAt: ts },
          3: { score: 1245, accuracy: 94.5, stars: 2, nodes: 6, updatedAt: ts },
          4: { score: 1252, accuracy: 95.2, stars: 2, nodes: 3, updatedAt: ts }
        }
      },
      "Sora T.": {
        name: "Sora T.",
        isSeed: 1,
        createdAt: ts,
        updatedAt: ts,
        levels: {
          1: { score: 1275, accuracy: 97.5, stars: 3, nodes: 2, updatedAt: ts },
          2: { score: 1235, accuracy: 93.5, stars: 2, nodes: 3, updatedAt: ts },
          3: { score: 1218, accuracy: 91.8, stars: 2, nodes: 6, updatedAt: ts }
        }
      },
      "Devon R.": {
        name: "Devon R.",
        isSeed: 1,
        createdAt: ts,
        updatedAt: ts,
        levels: {
          1: { score: 1220, accuracy: 92.0, stars: 2, nodes: 2, updatedAt: ts },
          2: { score: 1185, accuracy: 88.5, stars: 1, nodes: 3, updatedAt: ts }
        }
      }
    }
  };
}

function loadDb(): DbFile {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf-8")) as DbFile;
      if (parsed && typeof parsed.players === "object") {
        return parsed;
      }
    }
  } catch {
    // Fall back to clean seed store if file is unreadable
  }
  const seeded = createSeedData();
  saveDb(seeded);
  return seeded;
}

function saveDb(db: DbFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), "utf-8");
  fs.renameSync(tempPath, DATA_FILE);
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 24);
}

function calculateLevelScore(accuracy: number, usedNodes: number, parNodes: number) {
  if (usedNodes > parNodes || accuracy < PASS_ACCURACY) {
    return { score: 0, stars: 0 };
  }
  const base = Math.round(accuracy * 10);
  const score = base + 300;
  let stars = 1;
  if (accuracy >= 96.5) stars = 3;
  else if (accuracy >= 91.5) stars = 2;
  return { score, stars };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "16kb" }));

  const db = loadDb();

  app.get("/api/leaderboard", (_req, res) => {
    const leaderboard = Object.values(db.players)
      .map((player) => {
        const rows = Object.values(player.levels);
        const cleared = rows.length;
        if (cleared === 0) return null;
        const totalScore = rows.reduce((sum, r) => sum + r.score, 0);
        const avgAcc =
          Math.round((rows.reduce((sum, r) => sum + r.accuracy, 0) / cleared) * 10) / 10;
        return {
          name: player.name,
          isSeed: player.isSeed,
          cleared,
          avgAcc,
          totalScore
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          b.cleared - a.cleared ||
          b.avgAcc - a.avgAcc
      )
      .slice(0, 100);

    res.setHeader("Cache-Control", "no-store");
    res.json({ leaderboard });
  });

  app.get("/api/player", (req, res) => {
    const name = sanitizeName(req.query.name);
    if (!name) {
      res.status(400).json({ error: "Player name is required" });
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    if (!db.players[name]) {
      db.players[name] = {
        name,
        isSeed: 0,
        createdAt: now,
        updatedAt: now,
        levels: {}
      };
      saveDb(db);
    }

    const levels: Record<
      number,
      { score: number; accuracy: number; stars: number; nodes: number }
    > = {};
    for (const [idStr, row] of Object.entries(db.players[name].levels)) {
      levels[Number(idStr)] = {
        score: row.score,
        accuracy: row.accuracy,
        stars: row.stars,
        nodes: row.nodes
      };
    }

    res.setHeader("Cache-Control", "no-store");
    res.json({ name, levels });
  });

  app.post("/api/score", (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object") {
      res.status(400).json({ error: "Invalid request body" });
      return;
    }

    const name = sanitizeName(body.playerName);
    const levelId = Number(body.levelId);
    const accuracy = Math.min(100, Math.max(0, Number(body.accuracy)));
    const nodes = Math.floor(Number(body.nodes));

    if (!name) {
      res.status(400).json({ error: "Invalid playerName" });
      return;
    }
    if (!Number.isInteger(levelId) || !PAR_NODES[levelId]) {
      res.status(400).json({ error: "Invalid levelId" });
      return;
    }
    if (!Number.isFinite(accuracy) || accuracy < PASS_ACCURACY) {
      res.status(400).json({ error: "Accuracy below pass threshold" });
      return;
    }
    const parNodes = PAR_NODES[levelId];
    if (!Number.isInteger(nodes) || nodes < 2 || nodes > parNodes) {
      res.status(400).json({ error: "Node count exceeds level limit" });
      return;
    }

    const { score, stars } = calculateLevelScore(accuracy, nodes, parNodes);
    const roundedAcc = Math.round(accuracy * 10) / 10;
    const now = Math.floor(Date.now() / 1000);

    if (!db.players[name]) {
      db.players[name] = {
        name,
        isSeed: 0,
        createdAt: now,
        updatedAt: now,
        levels: {}
      };
    } else {
      db.players[name].updatedAt = now;
    }

    const prev = db.players[name].levels[levelId];
    const bestScore = Math.max(score, prev?.score ?? 0);
    const bestAcc = Math.max(roundedAcc, prev?.accuracy ?? 0);
    const bestStars = Math.max(stars, prev?.stars ?? 0);
    const bestNodes = prev && prev.score > score ? prev.nodes : nodes;

    db.players[name].levels[levelId] = {
      score: bestScore,
      accuracy: bestAcc,
      stars: bestStars,
      nodes: bestNodes,
      updatedAt: now
    };
    saveDb(db);

    res.setHeader("Cache-Control", "no-store");
    res.json({
      saved: true,
      awarded: { score, stars, accuracy: roundedAcc },
      best: { score: bestScore, stars: bestStars, accuracy: bestAcc, nodes: bestNodes }
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`BezierCraft studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

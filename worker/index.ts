interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

const PASS_ACCURACY = 85.0;

const PAR_NODES: Record<number, number> = {
  1: 2, 2: 3, 3: 6, 4: 3, 5: 4,
  6: 4, 7: 4, 8: 4, 9: 3, 10: 2,
  11: 6, 12: 6, 13: 6, 14: 6, 15: 4,
  16: 7, 17: 8, 18: 7, 19: 6, 20: 7,
  21: 7, 22: 10, 23: 7, 24: 8, 25: 8,
  26: 10, 27: 8, 28: 8, 29: 10, 30: 12
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/leaderboard" && request.method === "GET") {
      try {
        const { results } = await env.DB.prepare(`
          SELECT
            p.name AS name,
            p.is_seed AS isSeed,
            COUNT(ls.level_id) AS cleared,
            ROUND(COALESCE(AVG(ls.accuracy), 0), 1) AS avgAcc,
            COALESCE(SUM(ls.score), 0) AS totalScore
          FROM players p
          INNER JOIN level_scores ls ON ls.player_name = p.name
          GROUP BY p.name
          ORDER BY totalScore DESC, cleared DESC, avgAcc DESC
          LIMIT 100
        `).all();
        return json({ leaderboard: results ?? [] });
      } catch {
        return json({ error: "Failed to load leaderboard" }, 500);
      }
    }

    if (url.pathname === "/api/player" && request.method === "GET") {
      const name = sanitizeName(url.searchParams.get("name") || "");
      if (!name) return json({ error: "Player name is required" }, 400);

      try {
        const now = Math.floor(Date.now() / 1000);
        const existing = await env.DB.prepare(
          "SELECT name FROM players WHERE name = ?"
        )
          .bind(name)
          .first();

        if (!existing) {
          await env.DB.prepare(
            "INSERT INTO players (name, is_seed, created_at, updated_at) VALUES (?, 0, ?, ?)"
          )
            .bind(name, now, now)
            .run();
        }

        const { results } = await env.DB.prepare(
          "SELECT level_id, score, accuracy, stars, nodes FROM level_scores WHERE player_name = ?"
        )
          .bind(name)
          .all<{
            level_id: number;
            score: number;
            accuracy: number;
            stars: number;
            nodes: number;
          }>();

        const levels: Record<
          number,
          { score: number; accuracy: number; stars: number; nodes: number }
        > = {};
        for (const row of results ?? []) {
          levels[row.level_id] = {
            score: row.score,
            accuracy: row.accuracy,
            stars: row.stars,
            nodes: row.nodes
          };
        }

        return json({ name, levels });
      } catch {
        return json({ error: "Failed to load player" }, 500);
      }
    }

    if (url.pathname === "/api/score" && request.method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "Invalid JSON body" }, 400);
      }

      const name = sanitizeName(body.playerName);
      const levelId = Number(body.levelId);
      const accuracy = Math.min(100, Math.max(0, Number(body.accuracy)));
      const nodes = Math.floor(Number(body.nodes));

      if (!name) return json({ error: "Invalid playerName" }, 400);
      if (!Number.isInteger(levelId) || !PAR_NODES[levelId]) {
        return json({ error: "Invalid levelId" }, 400);
      }
      if (!Number.isFinite(accuracy) || accuracy < PASS_ACCURACY) {
        return json({ error: "Accuracy below pass threshold" }, 400);
      }
      const parNodes = PAR_NODES[levelId];
      if (!Number.isInteger(nodes) || nodes < 2 || nodes > parNodes) {
        return json({ error: "Node count exceeds level limit" }, 400);
      }

      const { score, stars } = calculateLevelScore(accuracy, nodes, parNodes);
      const roundedAcc = Math.round(accuracy * 10) / 10;
      const now = Math.floor(Date.now() / 1000);

      try {
        await env.DB.prepare(`
          INSERT INTO players (name, is_seed, created_at, updated_at)
          VALUES (?, 0, ?, ?)
          ON CONFLICT(name) DO UPDATE SET updated_at = excluded.updated_at
        `)
          .bind(name, now, now)
          .run();

        const prev = await env.DB.prepare(
          "SELECT score, accuracy, stars, nodes FROM level_scores WHERE player_name = ? AND level_id = ?"
        )
          .bind(name, levelId)
          .first<{
            score: number;
            accuracy: number;
            stars: number;
            nodes: number;
          }>();

        const bestScore = Math.max(score, prev?.score ?? 0);
        const bestAcc = Math.max(roundedAcc, prev?.accuracy ?? 0);
        const bestStars = Math.max(stars, prev?.stars ?? 0);
        const bestNodes = prev && prev.score > score ? prev.nodes : nodes;

        await env.DB.prepare(`
          INSERT INTO level_scores (player_name, level_id, score, accuracy, stars, nodes, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(player_name, level_id) DO UPDATE SET
            score = excluded.score,
            accuracy = excluded.accuracy,
            stars = excluded.stars,
            nodes = excluded.nodes,
            updated_at = excluded.updated_at
        `)
          .bind(name, levelId, bestScore, bestAcc, bestStars, bestNodes, now)
          .run();

        return json({
          saved: true,
          awarded: { score, stars, accuracy: roundedAcc },
          best: { score: bestScore, stars: bestStars, accuracy: bestAcc, nodes: bestNodes }
        });
      } catch {
        return json({ error: "Failed to save score" }, 500);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not Found", { status: 404 });
  }
};

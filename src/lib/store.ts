// Persistence. Postgres (Neon) when DATABASE_URL is set; a local JSON file otherwise.
import { neon } from "@neondatabase/serverless";
import { promises as fs } from "fs";
import path from "path";
import type { Campaign } from "./types";

export type CampaignListItem = Pick<Campaign, "id" | "title" | "fileName" | "status" | "createdAt" | "speed" | "scripted"> & {
  counts: Record<string, number>;
  invitationCount: number;
};

/** Someone who asked not to be emailed again. Keyed by their exact address (lower-cased). */
export type OptOut = { email: string; at: number; campaign: string | null; inviteId: string | null; reply: string | null };

export interface Store {
  kind: "postgres" | "file";
  getCampaign(id: string): Promise<Campaign | null>;
  /** Saves with an optimistic version check. Returns false if someone else saved first. */
  saveCampaign(c: Campaign): Promise<boolean>;
  listCampaigns(limit?: number): Promise<CampaignListItem[]>;
  recentCampaigns(limit?: number): Promise<Campaign[]>;
  activeCampaigns(): Promise<Campaign[]>;
  isProcessed(messageId: string): Promise<boolean>;
  markProcessed(messageId: string): Promise<void>;
  getOptOuts(): Promise<Map<string, OptOut>>;
  /** Keeps the first request if the address is already on the list. */
  addOptOut(o: OptOut): Promise<void>;
  /** Removes every entry (used once, to rebuild the list from campaign history). */
  clearOptOuts(): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
  tryLock(name: string, ttlMs: number): Promise<string | null>;
  unlock(name: string, token: string): Promise<void>;
}

function listItem(c: Campaign): CampaignListItem {
  const counts: Record<string, number> = {};
  for (const i of c.invitations) counts[i.status] = (counts[i.status] ?? 0) + 1;
  return {
    id: c.id,
    title: c.title,
    fileName: c.fileName,
    status: c.status,
    createdAt: c.createdAt,
    speed: c.speed,
    scripted: c.scripted,
    counts,
    invitationCount: c.invitations.length,
  };
}

const token = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

// ---------------- Postgres ----------------

function pgStore(url: string): Store {
  const sql = neon(url);
  let ready: Promise<void> | null = null;
  const init = () =>
    (ready ??= (async () => {
      await sql`CREATE TABLE IF NOT EXISTS glowleaf_campaigns (
        id text PRIMARY KEY, data jsonb NOT NULL, version int NOT NULL,
        status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS glowleaf_processed (message_id text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS glowleaf_optouts (email text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`;
      // v2: exact addresses plus where the request came from. The old table stripped "+tags".
      await sql`CREATE TABLE IF NOT EXISTS glowleaf_dnc (email text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),
        campaign text, invite_id text, reply text)`;
      await sql`CREATE TABLE IF NOT EXISTS glowleaf_meta (key text PRIMARY KEY, value text NOT NULL)`;
      await sql`CREATE TABLE IF NOT EXISTS glowleaf_locks (name text PRIMARY KEY, token text NOT NULL, until timestamptz NOT NULL)`;
    })().catch((e) => {
      ready = null;
      throw e;
    }));

  return {
    kind: "postgres",
    async getCampaign(id) {
      await init();
      const rows = await sql`SELECT data FROM glowleaf_campaigns WHERE id = ${id}`;
      return (rows[0]?.data as Campaign) ?? null;
    },
    async saveCampaign(c) {
      await init();
      const prev = c.version;
      const next = { ...c, version: prev + 1 };
      if (prev === 0) {
        const rows = await sql`INSERT INTO glowleaf_campaigns (id, data, version, status)
          VALUES (${c.id}, ${JSON.stringify(next)}::jsonb, 1, ${c.status}) ON CONFLICT (id) DO NOTHING RETURNING id`;
        if (rows.length) c.version = 1;
        return rows.length > 0;
      }
      const rows = await sql`UPDATE glowleaf_campaigns SET data = ${JSON.stringify(next)}::jsonb, version = ${prev + 1}, status = ${c.status}
        WHERE id = ${c.id} AND version = ${prev} RETURNING id`;
      if (rows.length) c.version = prev + 1;
      return rows.length > 0;
    },
    async listCampaigns(limit = 20) {
      await init();
      const rows = await sql`SELECT data FROM glowleaf_campaigns ORDER BY created_at DESC LIMIT ${limit}`;
      return rows.map((r) => listItem(r.data as Campaign));
    },
    async recentCampaigns(limit = 30) {
      await init();
      const rows = await sql`SELECT data FROM glowleaf_campaigns ORDER BY created_at DESC LIMIT ${limit}`;
      return rows.map((r) => r.data as Campaign);
    },
    async activeCampaigns() {
      await init();
      const rows = await sql`SELECT data FROM glowleaf_campaigns WHERE status = 'ACTIVE' ORDER BY created_at DESC LIMIT 50`;
      return rows.map((r) => r.data as Campaign);
    },
    async isProcessed(id) {
      await init();
      return (await sql`SELECT 1 FROM glowleaf_processed WHERE message_id = ${id}`).length > 0;
    },
    async markProcessed(id) {
      await init();
      await sql`INSERT INTO glowleaf_processed (message_id) VALUES (${id}) ON CONFLICT DO NOTHING`;
    },
    async getOptOuts() {
      await init();
      const rows = await sql`SELECT email, at, campaign, invite_id, reply FROM glowleaf_dnc`;
      return new Map(
        rows.map((r) => [
          String(r.email),
          {
            email: String(r.email),
            at: new Date(r.at as string).getTime(),
            campaign: (r.campaign as string | null) ?? null,
            inviteId: (r.invite_id as string | null) ?? null,
            reply: (r.reply as string | null) ?? null,
          },
        ]),
      );
    },
    async addOptOut(o) {
      await init();
      await sql`INSERT INTO glowleaf_dnc (email, at, campaign, invite_id, reply)
        VALUES (${o.email.trim().toLowerCase()}, ${new Date(o.at).toISOString()}, ${o.campaign}, ${o.inviteId}, ${o.reply})
        ON CONFLICT (email) DO NOTHING`;
    },
    async clearOptOuts() {
      await init();
      await sql`DELETE FROM glowleaf_dnc`;
    },
    async getMeta(key) {
      await init();
      const rows = await sql`SELECT value FROM glowleaf_meta WHERE key = ${key}`;
      return rows[0] ? String(rows[0].value) : null;
    },
    async setMeta(key, value) {
      await init();
      await sql`INSERT INTO glowleaf_meta (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
    },
    async tryLock(name, ttlMs) {
      await init();
      const t = token();
      const secs = Math.ceil(ttlMs / 1000);
      const rows = await sql`INSERT INTO glowleaf_locks (name, token, until) VALUES (${name}, ${t}, now() + make_interval(secs => ${secs}))
        ON CONFLICT (name) DO UPDATE SET token = EXCLUDED.token, until = EXCLUDED.until
        WHERE glowleaf_locks.until < now() RETURNING token`;
      return rows.length ? t : null;
    },
    async unlock(name, t) {
      await init();
      await sql`UPDATE glowleaf_locks SET until = now() - interval '1 second' WHERE name = ${name} AND token = ${t}`;
    },
  };
}

// ---------------- JSON file (local development) ----------------

type FileDb = {
  campaigns: Record<string, Campaign>;
  processed: Record<string, number>;
  optOuts: string[];
  dnc?: OptOut[];
  meta: Record<string, string>;
  locks: Record<string, { token: string; until: number }>;
};

function fileStore(): Store {
  const file =
    process.env.GLOWLEAF_DATA_FILE || (process.env.VERCEL ? "/tmp/glowleaf-db.json" : path.join(process.cwd(), ".data", "db.json"));
  let chain: Promise<unknown> = Promise.resolve();

  async function load(): Promise<FileDb> {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch {
      return { campaigns: {}, processed: {}, optOuts: [], meta: {}, locks: {} };
    }
  }
  async function write(db: FileDb) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db));
    await fs.rename(tmp, file);
  }
  /** Serialises all file access inside this process. */
  function tx<T>(fn: (db: FileDb) => T | Promise<T>, mutate = false): Promise<T> {
    const run = chain.then(async () => {
      const db = await load();
      const result = await fn(db);
      if (mutate) await write(db);
      return result;
    });
    chain = run.catch(() => undefined);
    return run;
  }
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

  return {
    kind: "file",
    getCampaign: (id) => tx((db) => (db.campaigns[id] ? clone(db.campaigns[id]) : null)),
    saveCampaign: (c) =>
      tx((db) => {
        const existing = db.campaigns[c.id];
        if ((existing?.version ?? 0) !== c.version) return false;
        c.version += 1;
        db.campaigns[c.id] = clone(c);
        return true;
      }, true),
    listCampaigns: (limit = 20) =>
      tx((db) =>
        Object.values(db.campaigns)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, limit)
          .map(listItem),
      ),
    recentCampaigns: (limit = 30) =>
      tx((db) =>
        Object.values(db.campaigns)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, limit)
          .map(clone),
      ),
    activeCampaigns: () => tx((db) => Object.values(db.campaigns).filter((c) => c.status === "ACTIVE").map(clone)),
    isProcessed: (id) => tx((db) => Boolean(db.processed[id])),
    markProcessed: (id) =>
      tx((db) => {
        db.processed[id] = Date.now();
      }, true),
    getOptOuts: () => tx((db) => new Map((db.dnc ?? []).map((o) => [o.email, { ...o }]))),
    addOptOut: (o) =>
      tx((db) => {
        db.dnc ??= [];
        const email = o.email.trim().toLowerCase();
        if (!db.dnc.some((x) => x.email === email)) db.dnc.push({ ...o, email });
      }, true),
    clearOptOuts: () =>
      tx((db) => {
        db.dnc = [];
      }, true),
    getMeta: (key) => tx((db) => db.meta[key] ?? null),
    setMeta: (key, value) =>
      tx((db) => {
        db.meta[key] = value;
      }, true),
    tryLock: (name, ttlMs) =>
      tx((db) => {
        const l = db.locks[name];
        if (l && l.until > Date.now()) return null;
        const t = token();
        db.locks[name] = { token: t, until: Date.now() + ttlMs };
        return t;
      }, true),
    unlock: (name, t) =>
      tx((db) => {
        if (db.locks[name]?.token === t) delete db.locks[name];
      }, true),
  };
}

let instance: Store | null = null;
export function getStore(): Store {
  if (!instance) {
    const url = process.env.DATABASE_URL?.trim();
    instance = url ? pgStore(url) : fileStore();
  }
  return instance;
}

/** Runs fn while holding the engine lock, waiting up to waitMs for it. */
export async function withLock<T>(fn: () => Promise<T>, waitMs = 20_000): Promise<T> {
  const store = getStore();
  const start = Date.now();
  let t: string | null = null;
  while (!(t = await store.tryLock("engine", 60_000))) {
    if (Date.now() - start > waitMs) throw new LockBusyError();
    await new Promise((r) => setTimeout(r, 250 + Math.random() * 250));
  }
  try {
    return await fn();
  } finally {
    await store.unlock("engine", t).catch(() => undefined);
  }
}

export class LockBusyError extends Error {
  constructor() {
    super("The agent is busy processing another update. Please try again in a few seconds.");
  }
}

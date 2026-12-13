// 会（events 表）の Drizzle 実装
import { and, asc, desc, eq, gte } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { events } from "../db/schema.js";
import { realEvent } from "./demoFilter.js";
import type { EventRepository } from "../usecase/ports.js";

export function drizzleEventRepository(db: Db): EventRepository {
  return {
    async findById(id) {
      const [ev] = await db.select().from(events).where(eq(events.id, id));
      return ev ?? null;
    },
    async listByHostSince(host, since) {
      return db.select({ id: events.id, date: events.date, kind: events.kind, place: events.place, host: events.host })
        .from(events).where(and(eq(events.host, host), gte(events.date, since))).orderBy(desc(events.date), desc(events.id));
    },
    async kindsByHost(host) {
      const rows = await db.selectDistinct({ name: events.kind }).from(events).where(eq(events.host, host)).orderBy(asc(events.kind));
      return rows.map((r) => r.name);
    },
    async findByDateHostKind(date, host, kind) {
      const [ev] = await db.select().from(events).where(and(eq(events.date, date), eq(events.host, host), eq(events.kind, kind)));
      return ev ?? null;
    },
    async setNextDate(id, nextDate) {
      await db.update(events).set({ nextDate }).where(eq(events.id, id));
    },
    async create(input) {
      const [ev] = await db.insert(events).values(input).returning();
      return ev;
    },
    async list({ excludeDemo }) {
      return db.select().from(events).where(excludeDemo ? realEvent : undefined).orderBy(desc(events.date), desc(events.id));
    },
    async update(id, patch) {
      const [ev] = await db.update(events).set(patch).where(eq(events.id, id)).returning();
      return ev ?? null;
    },
  };
}

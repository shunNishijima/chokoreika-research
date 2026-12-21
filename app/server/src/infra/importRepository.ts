// 過去の記録の取り込み（imports 表と、取り込んだ記録の import_id）の Drizzle 実装。保存と取り消しは1つのトランザクションで行う
import { and, desc, eq, max, notInArray } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { attendances, events, imports, participants } from "../db/schema.js";
import type { ImportRef, ImportRepository } from "../usecase/ports.js";

// 出席はまとめて入れる（1回の insert の行数を抑える）
const ATTENDANCE_CHUNK = 200;

export function drizzleImportRepository(db: Db): ImportRepository {
  return {
    async save(input, makeCode) {
      return db.transaction(async (tx) => {
        const [imp] = await tx.insert(imports).values({ fileName: input.fileName, admin: input.admin }).returning();
        const evIds: number[] = [];
        for (const e of input.events) {
          const [row] = await tx.insert(events).values({ ...e, importId: imp.id }).returning({ id: events.id });
          evIds.push(row.id);
        }
        const [{ m }] = await tx.select({ m: max(participants.code) }).from(participants);
        let last = m ?? null;
        const pIds: number[] = [];
        for (const p of input.people) {
          last = makeCode(last);
          const [row] = await tx.insert(participants)
            .values({ code: last, externalId: p.externalId, consent: p.consent, ...p.attributes, importId: imp.id, createdAt: p.createdAt })
            .returning({ id: participants.id });
          pIds.push(row.id);
        }
        const resolve = (ref: ImportRef, created: number[]) => ("id" in ref ? ref.id : created[ref.newIndex]);
        const rows = input.attendances.map((a) => ({
          eventId: resolve(a.event, evIds), participantId: resolve(a.person, pIds),
          role: a.role, moodBefore: a.moodBefore, moodAfter: a.moodAfter, checkedInAt: a.checkedInAt, importId: imp.id,
        }));
        let inserted = 0;
        for (let i = 0; i < rows.length; i += ATTENDANCE_CHUNK) {
          // 既にある出席（同じ会・同じ人）は入れない
          inserted += (await tx.insert(attendances).values(rows.slice(i, i + ATTENDANCE_CHUNK)).onConflictDoNothing().returning({ id: attendances.id })).length;
        }
        const [saved] = await tx.update(imports).set({ events: evIds.length, participants: pIds.length, attendances: inserted })
          .where(eq(imports.id, imp.id)).returning();
        return { ...saved, alreadyThere: rows.length - inserted };
      });
    },
    async list() {
      return db.select().from(imports).orderBy(desc(imports.id));
    },
    async undo(id) {
      return db.transaction(async (tx) => {
        const [imp] = await tx.select({ id: imports.id }).from(imports).where(eq(imports.id, id));
        if (!imp) return false;
        await tx.delete(attendances).where(eq(attendances.importId, id));
        // その取り込みで作った会・参加者のうち、出席が残っていないもの（受付で増えた出席があれば残す）
        await tx.delete(events).where(and(eq(events.importId, id), notInArray(events.id, tx.select({ id: attendances.eventId }).from(attendances))));
        await tx.delete(participants).where(and(eq(participants.importId, id), notInArray(participants.id, tx.select({ id: attendances.participantId }).from(attendances))));
        await tx.delete(imports).where(eq(imports.id, id));
        return true;
      });
    },
  };
}

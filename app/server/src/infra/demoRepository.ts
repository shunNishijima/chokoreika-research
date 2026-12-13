// デモデータ（会・参加者・出席）の投入と削除の Drizzle 実装。どちらも1つのトランザクションで行う
import { eq, like, max } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { attendances, events, participants } from "../db/schema.js";
import { DEMO_NAME_PREFIX, DEMO_PLACE } from "../domain/demo.js";
import type { DemoRepository } from "../usecase/ports.js";

// 出席はまとめて入れる（1回の insert の行数を抑える）
const ATTENDANCE_CHUNK = 200;

export function drizzleDemoRepository(db: Db): DemoRepository {
  return {
    async exists() {
      const [ev] = await db.select({ id: events.id }).from(events).where(eq(events.place, DEMO_PLACE)).limit(1);
      return !!ev;
    },
    async insert(demo, makeCode) {
      await db.transaction(async (tx) => {
        const evIds: number[] = [];
        for (const e of demo.events) {
          const [row] = await tx.insert(events).values(e).returning({ id: events.id });
          evIds.push(row.id);
        }
        const [{ m }] = await tx.select({ m: max(participants.code) }).from(participants);
        let last = m ?? null;
        const pIds: number[] = [];
        for (const p of demo.people) {
          last = makeCode(last);
          const [row] = await tx.insert(participants).values({ code: last, consent: true, ...p }).returning({ id: participants.id });
          pIds.push(row.id);
        }
        const rows = demo.attendances.map((a) => ({ eventId: evIds[a.event], participantId: pIds[a.person], role: a.role, moodBefore: a.moodBefore, moodAfter: a.moodAfter, checkedOutAt: a.checkedOutAt }));
        for (let i = 0; i < rows.length; i += ATTENDANCE_CHUNK) await tx.insert(attendances).values(rows.slice(i, i + ATTENDANCE_CHUNK));
      });
    },
    async remove() {
      await db.transaction(async (tx) => {
        await tx.delete(events).where(eq(events.place, DEMO_PLACE)); // 出席は会と一緒に消える
        await tx.delete(participants).where(like(participants.name, `${DEMO_NAME_PREFIX}%`));
      });
    },
  };
}

// 老人会ごとの活動名（club_activities 表）の Drizzle 実装
import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { clubActivities } from "../db/schema.js";
import type { ClubActivityRepository } from "../usecase/ports.js";

export function drizzleClubActivityRepository(db: Db): ClubActivityRepository {
  return {
    async namesByClub(club) {
      const rows = await db.select({ name: clubActivities.name }).from(clubActivities).where(eq(clubActivities.club, club)).orderBy(asc(clubActivities.id));
      return rows.map((r) => r.name);
    },
    async add(club, name) {
      await db.insert(clubActivities).values({ club, name }).onConflictDoNothing();
    },
  };
}

// 管理の一覧の ?demo=0 で除く記録（デモデータの目印とテストの印）の SQL 条件
import { and, eq, isNull, ne, notLike, or } from "drizzle-orm";
import { events, participants } from "../db/schema.js";
import { DEMO_NAME_PREFIX, DEMO_PLACE } from "../domain/demo.js";

export const realEvent = and(ne(events.place, DEMO_PLACE), eq(events.isTest, false));
export const realPerson = and(or(isNull(participants.name), notLike(participants.name, `${DEMO_NAME_PREFIX}%`)), eq(participants.isTest, false));

// 過去の記録（Excel・CSV）の取り込みの API の結合テスト（/api/admin/import・/api/admin/imports）
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { createDb, type Db } from "../db/client.js";
import { participants } from "../db/schema.js";
import { createApp } from "../compose.js";

let db: Db;
let close: () => Promise<void>;
const app = () => createApp({ db, sessionSecret: "t".repeat(32), kioskOpen: true, authenticateAdmin: async (c) => (c.req.header("x-test-admin") === "ok" ? "admin@example.com" : null) });
const admin = { "x-test-admin": "ok", "content-type": "application/json" };
const req = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = admin) => {
  const res = await app().request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

before(async () => { ({ db, close } = await createDb({ memory: true })); });
after(async () => close());

const HEAD = ["日付", "会の種類", "主催の老人会", "会場", "参加者ID", "名前", "年代", "市町村", "役割", "来たときの気持ち", "帰るときの気持ち"];
const table = [
  HEAD,
  ["2025/4/5", "", "みゆき会", "集会所", "", "山田 花子", "75〜84歳", "豊中市", "", "3", "4"],
  ["2025/4/5", "", "みゆき会", "", "", "佐藤 一郎", "65〜74歳", "吹田市", "担当", "", ""],
  ["2025/4/19", "", "みゆき会", "集会所", "", "山田 花子", "", "", "", "2", "4"],
  ["2025/5/3", "映画会", "", "", "", "", "", "", "", "", ""],
];

test("given 管理者でない / when 取り込む・履歴・取り消し / then 401", async () => {
  const open = { "content-type": "application/json" };
  assert.equal((await req("/api/admin/import", "POST", { table }, open)).status, 401);
  assert.equal((await req("/api/admin/imports", "GET", undefined, open)).status, 401);
  assert.equal((await req("/api/admin/imports/1", "DELETE", undefined, open)).status, 401);
});

test("given 読めない入力・日付の列がない表・記録の行がない表 / when 確認する / then 400 で理由を返す", async () => {
  assert.equal((await req("/api/admin/import", "POST", { table: "x" })).status, 400);
  assert.equal((await req("/api/admin/import", "POST", { table: [] })).status, 400);
  const noDate = await req("/api/admin/import", "POST", { table: [["名前", "メモ"], ["a", "b"]] });
  assert.equal(noDate.status, 400);
  assert.match(noDate.body.error, /日付/);
  assert.deepEqual(noDate.body.unknownColumns, ["メモ"]);
  const noRows = await req("/api/admin/import", "POST", { table: [["日付"]] });
  assert.equal(noRows.status, 400);
  assert.match(noRows.body.error, /行がありません/);
});

test("given 直すところがある表 / when 確認・取り込む / then 確認は 200 で直すところを返し、取り込みは 400 で1件も入れない", async () => {
  const dry = await req("/api/admin/import", "POST", { table: [...table, ["2025/13/1"]] });
  assert.equal(dry.status, 200);
  assert.equal(dry.body.errorCount, 1);
  const r = await req("/api/admin/import", "POST", { table: [...table, ["2025/13/1"]], dryRun: false });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /取り込みませんでした/);
  assert.equal(r.body.errorCount, 1);
  assert.equal(r.body.errors[0].line, 6);
  assert.equal((await req("/api/admin/events")).body.length, 0);
  assert.equal((await req("/api/admin/imports")).body.length, 0);
});

test("given 正しい表 / when 確認 → 取り込む / then その日付の会として集計され、取り消すと元に戻る", async () => {
  const dry = await req("/api/admin/import", "POST", { table, fileName: "過去.xlsx" });
  assert.equal(dry.status, 200);
  assert.equal(dry.body.errorCount, 0);
  assert.equal(dry.body.events.length, 3);
  assert.equal(dry.body.newPeople, 3);
  assert.equal(dry.body.attendances, 4);
  assert.equal((await req("/api/admin/events")).body.length, 0); // 確認だけでは入らない

  const r = await req("/api/admin/import", "POST", { table, fileName: "過去.xlsx", dryRun: false });
  assert.equal(r.status, 201);
  assert.deepEqual({ ...r.body.imported, id: 0 }, { id: 0, events: 3, participants: 3, attendances: 4, alreadyThere: 0 });

  const evs = (await req("/api/admin/events")).body;
  assert.deepEqual(evs.map((e: any) => e.date).sort(), ["2025-04-05", "2025-04-19", "2025-05-03"]);
  const d = (await req("/api/admin/dashboard?from=2025-04-01&to=2025-04-30")).body;
  assert.equal(d.kpis.events, 2);
  assert.equal(d.kpis.visits, 3);
  assert.equal(d.kpis.uniques, 2);
  assert.equal(d.kpis.repeatRate, 0.5);
  assert.equal(d.kpis.helpers, 1);
  assert.equal(d.mood.pairs, 2);
  const [yamada] = await db.select().from(participants).where(eq(participants.name, "山田 花子"));
  assert.equal(yamada.town, "豊中市");
  assert.equal(yamada.importId, r.body.imported.id);
  assert.equal(yamada.createdAt.toISOString(), "2025-04-05T01:00:00.000Z");

  // 同じ表をもう一度入れても、同じ人・同じ会に重ならない（名前で既存の人にまとまる）
  const again = await req("/api/admin/import", "POST", { table, dryRun: false });
  assert.equal(again.status, 201);
  assert.equal(again.body.imported.events, 0);
  assert.equal(again.body.imported.participants, 1); // 名前なしの行は毎回新しい人になる
  assert.equal(again.body.imported.alreadyThere, 3);
  assert.equal((await req("/api/admin/dashboard?from=2025-04-01&to=2025-04-30")).body.kpis.visits, 3);

  const list = (await req("/api/admin/imports")).body;
  assert.equal(list.length, 2);
  assert.equal(list[1].fileName, "過去.xlsx");
  assert.equal(list[1].admin, "admin@example.com");
  assert.equal(list[1].attendances, 4);
  for (const imp of list) assert.equal((await req(`/api/admin/imports/${imp.id}`, "DELETE")).status, 200);
  assert.equal((await req("/api/admin/events")).body.length, 0);
  assert.equal((await req("/api/admin/participants")).body.length, 0);
  assert.equal((await req("/api/admin/imports")).body.length, 0);
  assert.equal((await req(`/api/admin/imports/${list[0].id}`, "DELETE")).status, 404);
});

test("given 取り込んだ人が後で受付に来た / when 取り込みを取り消す / then 受付の記録とその人は残る", async () => {
  const r = await req("/api/admin/import", "POST", { table: [["日付", "名前"], ["2025/4/5", "木村 茂"]], dryRun: false });
  const code = (await req("/api/admin/participants")).body[0].code;
  const ev = await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" });
  assert.equal((await req(`/api/kiosk/events/${ev.body.id}/checkin`, "POST", { code })).body.status, "ok");
  assert.equal((await req(`/api/admin/imports/${r.body.imported.id}`, "DELETE")).status, 200);
  const d = (await req("/api/admin/dashboard")).body;
  assert.equal(d.kpis.visits, 1);
  assert.equal((await req("/api/admin/participants")).body.length, 1);
  assert.equal((await req("/api/admin/events")).body.length, 1);
});

test("given 仮会員IDのある表 / when 同じ表をもう一度取り込む / then 新しい参加者はできず、参加者一覧と CSV に仮会員IDが出る", async () => {
  const t = [["日付", "仮会員ID", "名前", "性別"], ["2025/6/1", "S170", "大川 一", "男"], ["2025/6/8", "S170", "大川 はじめ", "不明"], ["2025/6/1", "S171", "", ""]];
  const r = await req("/api/admin/import", "POST", { table: t, dryRun: false });
  assert.equal(r.status, 201);
  assert.equal(r.body.imported.participants, 2);
  const again = await req("/api/admin/import", "POST", { table: t, dryRun: false });
  assert.equal(again.status, 201);
  assert.equal(again.body.linkedByExternalId, 2);
  assert.deepEqual([again.body.imported.participants, again.body.imported.attendances, again.body.imported.alreadyThere], [0, 0, 3]);
  const list = (await req("/api/admin/participants")).body.filter((p: any) => p.externalId);
  assert.deepEqual(list.map((p: any) => [p.externalId, p.gender]), [["S170", "男性"], ["S171", null]]);
  assert.ok(list.every((p: any) => !("name" in p)));
  const csv = await (await app().request("/api/admin/export/participants.csv", { headers: admin })).text();
  assert.ok(csv.includes(",S170,"));
  for (const imp of (await req("/api/admin/imports")).body) await req(`/api/admin/imports/${imp.id}`, "DELETE");
  assert.equal((await req("/api/admin/participants")).body.filter((p: any) => p.externalId).length, 0);
});

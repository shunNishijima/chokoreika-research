import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/client.js";
import { createApp } from "../compose.js";

test("custom activity names persist by club and are included in dashboard and reports", async () => {
  const { db, close } = await createDb({ memory: true });
  try {
    const app = (open = true) => createApp({ db, sessionSecret: "t".repeat(32), kioskOpen: open, authenticateAdmin: async () => "admin@example.com" });
    const post = (path: string, body: unknown, open = true) => app(open).request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const list = async (club: string, open = true) => app(open).request(`/api/kiosk/activities?club=${encodeURIComponent(club)}`);
    assert.equal((await list("A", false)).status, 401);
    assert.equal((await post("/api/kiosk/activities", { club: "A", name: "exercise" }, false)).status, 401);
    for (const body of [{ club: "", name: "exercise" }, { club: "A", name: "  " }, { club: "A", name: "x".repeat(41) }]) {
      assert.equal((await post("/api/kiosk/activities", body)).status, 400);
    }
    assert.equal((await post("/api/kiosk/events", { club: "A", kind: "legacy activity" })).status, 201);
    assert.deepEqual(await (await list("A")).json(), ["legacy activity"]);
    assert.equal((await post("/api/kiosk/activities", { club: " A ", name: " exercise " })).status, 201);
    assert.equal((await post("/api/kiosk/activities", { club: "A", name: "exercise" })).status, 201);
    assert.equal((await post("/api/kiosk/activities", { club: "B", name: "choir" })).status, 201);
    assert.deepEqual(await (await list("A")).json(), ["exercise", "legacy activity"]);
    assert.deepEqual(await (await list("B")).json(), ["choir"]);
    assert.deepEqual(await (await list("C")).json(), []);
    const savedOptions = await app().request("/api/admin/options", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ town: [], club: ["A"] }) });
    assert.equal(savedOptions.status, 200);
    assert.deepEqual(await (await list("A")).json(), ["exercise", "legacy activity"]);
    const eventResponse = await post("/api/kiosk/events", { club: "A", kind: "exercise" });
    assert.equal(eventResponse.status, 201);
    const event = await eventResponse.json() as { id: number };
    assert.equal((await post(`/api/kiosk/events/${event.id}/register`, { consent: true, name: "Taro" })).status, 201);
    const dashboard = await (await app().request("/api/admin/dashboard?host=A&kind=exercise")).json() as any;
    assert.equal(dashboard.kpis.visits, 1);
    assert.equal(dashboard.series[0].kind, "exercise");
    const report = await (await app().request("/api/admin/report?host=A&kind=exercise&suppress=0")).json() as any;
    assert.deepEqual(report.report.kinds.map((kind: any) => kind.label), ["exercise"]);
    assert.equal(report.report.kinds[0].visits, 1);
  } finally { await close(); }
});

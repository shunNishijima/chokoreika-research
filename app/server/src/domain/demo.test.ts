// デモデータ（domain/demo.ts）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_CLUBS, generateDemo } from "./demo.js";

test("given デモデータ / when 作る / then 老人会・主催・DEMO_CLUBS にさくら会が出ず、ほうなんが出る", () => {
  const d = generateDemo("2026-12-13");
  const clubs = new Set(d.people.map((p) => p.club));
  const hosts = new Set(d.events.map((e) => e.host));
  assert.equal(clubs.has("さくら会"), false);
  assert.equal(hosts.has("さくら会"), false);
  assert.equal((DEMO_CLUBS as readonly string[]).includes("さくら会"), false);
  assert.ok(clubs.has("ほうなん") && hosts.has("ほうなん") && (DEMO_CLUBS as readonly string[]).includes("ほうなん"));
});

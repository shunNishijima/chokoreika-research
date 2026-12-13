// 層の決まり（AGENTS.md の Clean Architecture）を import で確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const importsOf = (file: string) => [...readFileSync(path.join(src, file), "utf8").matchAll(/(?:^|\n)\s*(?:import|export)\b[^;]*?from\s+["']([^"']+)["']/g)].map((m) => m[1]);

test("given usecase のファイル / when import を調べる / then hono・drizzle・db・infra・http を import しない", () => {
  const files = readdirSync(path.join(src, "usecase")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  assert.ok(files.includes("kiosk.ts"));
  for (const f of files) {
    for (const spec of importsOf(`usecase/${f}`)) {
      assert.ok(!/^(hono|drizzle-orm)(\/|$)/.test(spec), `usecase/${f} が ${spec} を import している`);
      assert.ok(!/^\.\.\/(db|infra|http)\//.test(spec), `usecase/${f} が ${spec} を import している`);
    }
  }
});

test("given 受付ルート（http/kiosk.ts） / when import を調べる / then drizzle とスキーマ・infra を import しない", () => {
  const specs = importsOf("http/kiosk.ts");
  assert.ok(specs.includes("hono"));
  for (const spec of specs) {
    assert.ok(!/^drizzle-orm(\/|$)/.test(spec), `http/kiosk.ts が ${spec} を import している`);
    assert.ok(!/^\.\.\/(db|infra)\//.test(spec), `http/kiosk.ts が ${spec} を import している`);
  }
});

test("given 管理の登録系ルート（http/adminRecords.ts） / when import を調べる / then drizzle とスキーマ・infra・node:crypto を import しない", () => {
  const specs = importsOf("http/adminRecords.ts");
  assert.ok(specs.includes("hono"));
  for (const spec of specs) {
    assert.ok(!/^drizzle-orm(\/|$)/.test(spec), `http/adminRecords.ts が ${spec} を import している`);
    assert.ok(!/^\.\.\/(db|infra)\//.test(spec), `http/adminRecords.ts が ${spec} を import している`);
    assert.ok(!/^(node:)?crypto$/.test(spec), `http/adminRecords.ts が ${spec} を import している`);
  }
});

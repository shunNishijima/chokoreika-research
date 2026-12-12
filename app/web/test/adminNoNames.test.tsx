// 管理画面の参加者タブ・開催タブの出席一覧に、参加者の名前を出さない（#4）。
// 古いサーバーが name を返しても画面には出ないことを確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Participants } from "../src/admin/Participants";
import { Events } from "../src/admin/Events";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const NAME = "秘匿 花子";
const person = { id: 1, code: "0001", consent: true, name: NAME, ageGroup: "75歳以上", gender: "女性", town: "A町", club: "みゆき会", trigger: "チラシ", livingAlone: null, mobility: null, birthYear: 1945, createdAt: "2026-11-29T00:00:00Z", isTest: false };
const event = { id: 7, date: "2026-11-29", kind: "朝ご飯会", place: "集会所", host: "みゆき会", nextDate: null, kioskToken: "tok", attendanceCount: 1, isTest: false };
const attendance = { id: 3, role: "参加", checkedInAt: "2026-11-29T00:00:00Z", checkedOutAt: null, moodBefore: 4, moodAfter: null, code: "0001", name: NAME, ageGroup: "75歳以上", gender: "女性", town: "A町", club: "みゆき会" };

async function render(element: React.ReactElement, routes: Record<string, unknown>, run: (r: ReactTestRenderer) => Promise<void>) {
  const originalFetch = globalThis.fetch;
  const originalLocation = (globalThis as any).location;
  (globalThis as any).location = { origin: "http://localhost" };
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input), "http://localhost");
    if (!(url.pathname in routes)) throw new Error(`Unexpected URL ${url}`);
    return new Response(JSON.stringify(routes[url.pathname]));
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => { renderer = create(<QueryClientProvider client={client}>{element}</QueryClientProvider>); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    await run(renderer);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    client.clear();
    globalThis.fetch = originalFetch;
    (globalThis as any).location = originalLocation;
  }
}

type Node = ReactTestRenderer["root"];
const textOf = (n: Node | string): string => (typeof n === "string" ? n : n.children.map(textOf).join(""));
const text = (r: ReactTestRenderer) => textOf(r.root);
const headers = (r: ReactTestRenderer) => r.root.findAllByType("th").map(textOf);

test("participants tab shows no name column even if the API sent one", async () => {
  await render(<Participants />, { "/api/admin/participants": [person] }, async (r) => {
    assert.ok(text(r).includes("0001"), "the participant row is rendered");
    assert.ok(!headers(r).includes("名前"));
    assert.ok(!text(r).includes(NAME));
  });
});

test("event attendance list shows no name column even if the API sent one", async () => {
  await render(<Events />, {
    "/api/admin/events": [event],
    "/api/admin/options": { town: [], club: [] },
    "/api/admin/events/7": { event, attendances: [attendance] },
  }, async (r) => {
    const open = r.root.findAllByType("button").find((b) => textOf(b).includes("朝ご飯会"));
    assert.ok(open, "event button exists");
    await act(async () => { open.props.onClick(); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    assert.ok(text(r).includes("出席した人（1人）"), "attendance list is rendered");
    assert.ok(!headers(r).includes("名前"));
    assert.ok(!text(r).includes(NAME));
  });
});

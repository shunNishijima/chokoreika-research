// 受付の「運営の方へ」（会を始める手順）の判定と画面のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StartEvent } from "../src/kiosk/Kiosk";
import { jpDate } from "../src/lib/api";
import { START_STEPS, dateKind, digitsOnly, stepNumber, tokyoToday, typedDateMessage, typedEventDate } from "../src/kiosk/startEvent";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test("given 今日と日付 / when 日付の区分 / then 過去の会・これからの会・今日", () => {
  assert.equal(dateKind("2026-12-10", "2026-12-16"), "（過去の会）");
  assert.equal(dateKind("2026-12-17", "2026-12-16"), "（これからの会）");
  assert.equal(dateKind("2026-12-16", "2026-12-16"), "（今日）");
  assert.equal(dateKind("2025-12-31", "2026-01-01"), "（過去の会）");
});

test("given 日本時間の夜中 / when 今日の日付 / then 東京の日付", () => {
  // 2026-12-15T15:30Z は東京では 12月16日 0:30
  assert.equal(tokyoToday(new Date("2026-12-15T15:30:00Z")), "2026-12-16");
  assert.equal(tokyoToday(new Date("2026-12-15T14:59:00Z")), "2026-12-15");
});

test("given 手順 / when 番号 / then 老人会1・活動2・日付3、全体は3", () => {
  assert.equal(START_STEPS, 3);
  assert.equal(stepNumber("club"), 1);
  assert.equal(stepNumber("typing"), 1);
  assert.equal(stepNumber("kind"), 2);
  assert.equal(stepNumber("typingKind"), 2);
  assert.equal(stepNumber("date"), 3);
});

test("given 全角・半角の数字 / when 数字だけにする / then 半角の数字だけが残り、桁数で切る", () => {
  assert.equal(digitsOnly("１２", 2), "12");
  assert.equal(digitsOnly("2０26", 4), "2026");
  assert.equal(digitsOnly("1a月-", 2), "1");
  assert.equal(digitsOnly("123", 2), "12");
  assert.equal(digitsOnly("", 2), "");
});

test("given 年・月・日 / when 日付を作る / then YYYY-MM-DD", () => {
  assert.deepEqual(typedEventDate("2026", "10", "4", "2026-12-16"), { ok: true, date: "2026-10-04" });
  assert.deepEqual(typedEventDate("２０２６", "１", "０５", "2026-12-16"), { ok: true, date: "2026-01-05" });
  assert.deepEqual(typedEventDate("2024", "2", "29", "2026-12-16"), { ok: true, date: "2024-02-29" });
});

test("given 月か日が空 / when 日付を作る / then まだ（incomplete）", () => {
  assert.deepEqual(typedEventDate("2026", "", "", "2026-12-16"), { ok: false, error: "incomplete" });
  assert.deepEqual(typedEventDate("2026", "10", "", "2026-12-16"), { ok: false, error: "incomplete" });
  assert.deepEqual(typedEventDate("", "10", "4", "2026-12-16"), { ok: false, error: "incomplete" });
  assert.deepEqual(typedEventDate("202", "10", "4", "2026-12-16"), { ok: false, error: "incomplete" });
});

test("given 2月30日・13月・0日 / when 日付を作る / then その日付はない（not-a-date）", () => {
  for (const [m, d] of [["2", "30"], ["13", "1"], ["0", "10"], ["4", "31"], ["10", "0"]]) {
    assert.deepEqual(typedEventDate("2026", m, d, "2026-12-16"), { ok: false, error: "not-a-date" }, `${m}/${d}`);
  }
  assert.deepEqual(typedEventDate("2025", "2", "29", "2026-12-16"), { ok: false, error: "not-a-date" });
});

test("given 2000年より前・366日後 / when 日付を作る / then 範囲外（out-of-range）。365日後は使える", () => {
  assert.deepEqual(typedEventDate("1999", "12", "31", "2026-12-16"), { ok: false, error: "out-of-range" });
  assert.deepEqual(typedEventDate("2000", "1", "1", "2026-12-16"), { ok: true, date: "2000-01-01" });
  assert.deepEqual(typedEventDate("2027", "12", "16", "2026-12-16"), { ok: true, date: "2027-12-16" });
  assert.deepEqual(typedEventDate("2027", "12", "17", "2026-12-16"), { ok: false, error: "out-of-range" });
});

test("given エラーの種類 / when 知らせる言葉 / then その日付はありません・選べるのは…", () => {
  assert.equal(typedDateMessage("incomplete"), "");
  assert.equal(typedDateMessage("not-a-date"), "その日付はありません");
  assert.equal(typedDateMessage("out-of-range"), "選べるのは2000年1月1日から1年先までです");
});

// ---------- 画面: いつの会ですか？ ----------

// 受付の「運営の方へ」を描き、会を始める API に送った中身を記録する
async function renderStart({ fail = false } = {}) {
  const sent: Record<string, unknown>[] = [];
  const opened: number[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/api/kiosk/activities") return new Response(JSON.stringify(["体操"]));
    if (url.pathname === "/api/kiosk/events" && init?.method === "POST") {
      if (fail) return new Response(JSON.stringify({ error: "invalid" }), { status: 400 });
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: 42 }), { status: 201 });
    }
    throw new Error(`Unexpected URL ${url}`);
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(<QueryClientProvider client={client}><StartEvent clubs={["A"]} onOpen={(id) => opened.push(id)} /></QueryClientProvider>); });
  // ボタンは最初の文字で探す（「今日」は下に日付の行がある）
  const text = (node: ReactTestInstance | string): string => typeof node === "string" ? node : node.children.map(text).join("");
  const button = (label: string) => renderer.root.findAllByType("button").find((b) => text(b) === label || b.children[0] === label);
  const click = async (label: string) => {
    const b = button(label);
    assert.ok(b, `Button not found: ${label}`);
    await act(async () => { await b.props.onClick(); });
  };
  const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
  const screenText = () => text(renderer.root);
  const cleanup = async () => { await act(async () => renderer.unmount()); client.clear(); globalThis.fetch = originalFetch; };
  return { renderer, sent, opened, button, click, settle, screenText, cleanup };
}

test("given 活動を選んだ / when 今日 / then 今日の日付で会を始め、次回の日付の画面は出ない", async () => {
  const s = await renderStart();
  try {
    await s.click("A");
    await s.settle();
    assert.ok(s.screenText().includes("2 / 3"));
    await s.click("体操");
    assert.ok(s.screenText().includes("いつの会ですか？"));
    assert.ok(s.screenText().includes("3 / 3"));
    assert.ok(s.screenText().includes(jpDate(tokyoToday())));
    assert.ok(s.screenText().includes("A・体操"));
    assert.ok(!s.screenText().includes("次回"));
    await s.click("今日");
    assert.deepEqual(s.sent, [{ club: "A", kind: "体操", date: tokyoToday() }]);
    assert.deepEqual(s.opened, [42]);
  } finally { await s.cleanup(); }
});

test("given 別の日 / when 開く / then 年に今年が入り、月・日は空で、日付選び（type=date）は出ない", async () => {
  const s = await renderStart();
  try {
    await s.click("A");
    await s.click("朝ご飯会");
    await s.click("別の日");
    const field = (label: string) => s.renderer.root.findByProps({ "aria-label": label });
    assert.equal(field("年").props.value, tokyoToday().slice(0, 4));
    assert.equal(field("月").props.value, "");
    assert.equal(field("日").props.value, "");
    assert.equal(field("月").props.autoFocus, true);
    for (const label of ["年", "月", "日"]) {
      assert.equal(field(label).props.type, "text");
      assert.equal(field(label).props.inputMode, "numeric");
    }
    assert.equal(s.renderer.root.findAll((n) => n.type === "input" && n.props.type === "date").length, 0);
    assert.equal(s.button("この日付で受付を始める")?.props.disabled, true);
  } finally { await s.cleanup(); }
});

test("given 別の日 / when 全角で月・日を入れて始める / then その日付を（過去の会）付きで出し、その日付で会を始める", async () => {
  const s = await renderStart();
  try {
    await s.click("A");
    await s.click("朝ご飯会");
    await s.click("別の日");
    const type = async (label: string, value: string) => {
      await act(async () => s.renderer.root.findByProps({ "aria-label": label }).props.onChange({ target: { value } }));
    };
    await type("年", "２０２０");
    await type("月", "１０");
    await type("日", "4日");
    assert.equal(s.renderer.root.findByProps({ "aria-label": "月" }).props.value, "10");
    assert.equal(s.renderer.root.findByProps({ "aria-label": "日" }).props.value, "4");
    assert.ok(s.screenText().includes(`${jpDate("2020-10-04")}（過去の会）`));
    // 明日はこれからの会
    const [ty, tm, td] = tokyoToday().split("-").map(Number);
    const tomorrow = new Date(Date.UTC(ty, tm - 1, td + 1)).toISOString().slice(0, 10);
    const [y2, m2, d2] = tomorrow.split("-");
    await type("年", y2);
    await type("月", m2);
    await type("日", d2);
    assert.ok(s.screenText().includes(`${jpDate(tomorrow)}（これからの会）`));
    await type("年", "2020");
    await type("月", "10");
    await type("日", "4");
    await s.click("この日付で受付を始める");
    assert.deepEqual(s.sent, [{ club: "A", kind: "朝ご飯会", date: "2020-10-04" }]);
    assert.deepEqual(s.opened, [42]);
  } finally { await s.cleanup(); }
});

test("given ありえない日付・範囲外 / when 入れる / then 知らせて、始めるボタンは押せない", async () => {
  const s = await renderStart();
  try {
    await s.click("A");
    await s.click("朝ご飯会");
    await s.click("別の日");
    const type = async (label: string, value: string) => {
      await act(async () => s.renderer.root.findByProps({ "aria-label": label }).props.onChange({ target: { value } }));
    };
    await type("月", "2");
    assert.ok(!s.screenText().includes("その日付はありません"));
    await type("日", "30");
    assert.ok(s.screenText().includes("その日付はありません"));
    assert.equal(s.button("この日付で受付を始める")?.props.disabled, true);
    await type("年", "1999");
    await type("日", "1");
    assert.ok(s.screenText().includes("選べるのは2000年1月1日から1年先までです"));
    assert.equal(s.button("この日付で受付を始める")?.props.disabled, true);
    await type("年", "2000");
    assert.ok(!s.screenText().includes("選べるのは"));
    assert.equal(s.button("この日付で受付を始める")?.props.disabled, false);
    assert.deepEqual(s.sent, []);
  } finally { await s.cleanup(); }
});

test("given 始められない / when 今日 / then エラーを出し、もう一度押せる", async () => {
  const s = await renderStart({ fail: true });
  try {
    await s.click("A");
    await s.click("朝ご飯会");
    await s.click("今日");
    assert.ok(s.renderer.root.findByProps({ role: "alert" }));
    assert.deepEqual(s.opened, []);
    assert.equal(s.button("今日")?.props.disabled, false);
  } finally { await s.cleanup(); }
});

test("given 日付の画面 / when 戻る / then 活動の画面", async () => {
  const s = await renderStart();
  try {
    await s.click("A");
    await s.click("朝ご飯会");
    await s.click("← 戻る");
    assert.ok(s.screenText().includes("Aの、何の会ですか？"));
    assert.ok(s.button("＋ 活動名を入れる"));
  } finally { await s.cleanup(); }
});

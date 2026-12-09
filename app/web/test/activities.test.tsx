import { test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StartEvent } from "../src/kiosk/Kiosk";
import { Dashboard } from "../src/admin/Dashboard";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test("operators can add and later select an activity only for the chosen club", async () => {
  const originalFetch = globalThis.fetch;
  const saved = new Map<string, string[]>();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname !== "/api/kiosk/activities") throw new Error(`Unexpected URL ${url}`);
    if (init?.method === "POST") {
      const { club, name } = JSON.parse(String(init.body));
      saved.set(club, [...(saved.get(club) ?? []), name]);
      return new Response(JSON.stringify({ name }), { status: 201 });
    }
    return new Response(JSON.stringify(saved.get(url.searchParams.get("club") ?? "") ?? []));
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let renderer!: ReactTestRenderer;
  const button = (label: string) => renderer.root.findAllByType("button").find((item) => item.children.join("") === label);
  const click = async (label: string) => {
    const target = button(label);
    assert.ok(target, `Button not found: ${label}`);
    await act(async () => { await target.props.onClick(); });
  };
  const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); }); };
  try {
    await act(async () => { renderer = create(<QueryClientProvider client={client}><StartEvent clubs={["A", "B"]} onOpen={() => {}} /></QueryClientProvider>); });
    await click("A");
    await settle();
    assert.ok(button("朝ご飯会"));
    assert.ok(button("その他"));
    await click("＋ 活動名を入れる");
    const input = renderer.root.findByProps({ "aria-label": "活動名" });
    await act(async () => input.props.onChange({ target: { value: " exercise " } }));
    await click("次へ");
    assert.deepEqual(saved.get("A"), ["exercise"]);
    await click("← 戻る");
    await settle();
    assert.ok(button("exercise"));
    await click("← 戻る");
    await click("B");
    await settle();
    assert.equal(button("exercise"), undefined);
    await click("← 戻る");
    await click("A");
    await settle();
    assert.ok(button("exercise"));
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    client.clear();
    globalThis.fetch = originalFetch;
  }
});


test("dashboard offers recorded custom activities and filters them by SC", async () => {
  const originalFetch = globalThis.fetch;
  const requests: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input), "http://localhost");
    requests.push(url);
    if (url.pathname === "/api/admin/events") return new Response(JSON.stringify([{ host: "A", kind: "exercise" }, { host: "B", kind: "choir" }]));
    if (url.pathname === "/api/admin/dashboard") return new Response(JSON.stringify({ kpis: { visits: 0 } }));
    throw new Error(`Unexpected URL ${url}`);
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let renderer!: ReactTestRenderer;
  const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); }); };
  try {
    await act(async () => { renderer = create(<QueryClientProvider client={client}><Dashboard /></QueryClientProvider>); });
    await settle();
    const activitySelect = () => renderer.root.findAllByType("select")[0];
    const options = () => activitySelect().findAllByType("option").map((option) => option.props.value);
    assert.ok(options().includes("exercise"));
    assert.ok(options().includes("choir"));
    await act(async () => activitySelect().props.onChange({ target: { value: "exercise" } }));
    await settle();
    assert.ok(requests.some((url) => url.pathname === "/api/admin/dashboard" && url.searchParams.get("kind") === "exercise"));
    const hostSelect = renderer.root.findByProps({ "aria-label": "SC" });
    await act(async () => hostSelect.props.onChange({ target: { value: "B" } }));
    await settle();
    assert.ok(options().includes("choir"));
    assert.ok(!options().includes("exercise"));
    assert.equal(activitySelect().props.value, "");
    assert.ok(requests.some((url) => url.pathname === "/api/admin/dashboard" && url.searchParams.get("host") === "B" && url.searchParams.get("kind") === ""));
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    client.clear();
    globalThis.fetch = originalFetch;
  }
});


test("while saving an activity the operator cannot leave, and a failed save can be retried", async () => {
  const originalFetch = globalThis.fetch;
  let rejectSave!: (error: Error) => void;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "POST") return await new Promise<Response>((_resolve, reject) => { rejectSave = reject; });
    return new Response("[]");
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let renderer!: ReactTestRenderer;
  const button = (label: string) => renderer.root.findAllByType("button").find((item) => item.children.join("") === label)!;
  try {
    await act(async () => { renderer = create(<QueryClientProvider client={client}><StartEvent clubs={["A"]} onOpen={() => {}} /></QueryClientProvider>); });
    await act(async () => button("A").props.onClick());
    await act(async () => button("＋ 活動名を入れる").props.onClick());
    await act(async () => renderer.root.findByProps({ "aria-label": "活動名" }).props.onChange({ target: { value: "exercise" } }));
    let pending!: Promise<void>;
    await act(async () => { pending = button("次へ").props.onClick(); });
    assert.equal(button("← 戻る").props.disabled, true);
    assert.equal(button("次へ").props.disabled, true);
    await act(async () => { rejectSave(new Error("offline")); await pending; });
    assert.equal(button("← 戻る").props.disabled, false);
    assert.equal(button("次へ").props.disabled, false);
    assert.ok(renderer.root.findByProps({ role: "alert" }));
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    client.clear();
    globalThis.fetch = originalFetch;
  }
});

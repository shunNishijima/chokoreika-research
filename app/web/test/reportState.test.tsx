import { test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useReportState } from "../src/admin/reportState";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function setup() {
  const values = new Map<string, string>([["choko-report-comment", "all comment"]]);
  (globalThis as any).localStorage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  let state!: ReturnType<typeof useReportState>;
  function Harness({ hosts, ready }: { hosts: string[] | undefined; ready: boolean }) {
    state = useReportState(hosts, ready);
    return null;
  }
  let renderer!: ReactTestRenderer;
  const render = async (hosts: string[] | undefined, ready = true) => {
    await act(async () => {
      const element = <Harness hosts={hosts} ready={ready} />;
      if (renderer) renderer.update(element); else renderer = create(element);
    });
  };
  return { get state() { return state; }, render, values, close: async () => { await act(async () => renderer.unmount()); } };
}

test("comments are isolated by SC and survive switching and remounting", async () => {
  const h = setup();
  await h.render(["A", "B"]);
  assert.equal(h.state.comment, "all comment");
  await act(async () => h.state.setHost("A"));
  assert.equal(h.state.comment, "");
  await act(async () => h.state.setComment("A comment"));
  await act(async () => h.state.setHost("B"));
  assert.equal(h.state.comment, "");
  await act(async () => h.state.setComment("B comment"));
  await act(async () => h.state.setHost("A"));
  assert.equal(h.state.comment, "A comment");
  await act(async () => h.state.setHost(""));
  assert.equal(h.state.comment, "all comment");
  await h.close();
  // A new hook instance loads the SC-specific persisted comment.
  const saved = new Map(h.values);
  const next = setup();
  for (const [key, value] of saved) next.values.set(key, value);
  await next.render(["A", "B"]);
  await act(async () => next.state.setHost("B"));
  assert.equal(next.state.comment, "B comment");
  await next.close();
});

test("a removed SC resets to all after a successful list refresh", async () => {
  const h = setup();
  await h.render(["real", "demo"]);
  await act(async () => h.state.setHost("demo"));
  await act(async () => h.state.setComment("demo comment"));
  await h.render(["real"], false);
  assert.equal(h.state.host, "demo"); // Loading or a failed refresh must not clear the selection.
  await h.render(["real"], true);
  assert.equal(h.state.host, "");
  assert.equal(h.state.comment, "all comment");
  await h.render(["real", "demo"], true);
  assert.equal(h.state.host, "");
  await act(async () => h.state.setHost("demo"));
  assert.equal(h.state.comment, "demo comment");
  await h.close();
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDashboard, type Dataset } from "./metrics.js";
import { buildReport, type ReportData } from "./report.js";

const events = [
  { id: 1, date: "2026-09-01", kind: "movie", host: "B" },
  { id: 2, date: "2026-09-02", kind: "movie", host: "A" },
  { id: 3, date: "2026-10-01", kind: "breakfast", host: "A" },
  { id: 4, date: "2026-11-01", kind: "movie", host: "A" },
  { id: 5, date: "2026-11-02", kind: "movie", host: "B" },
];
const visits = [
  [1, 1], [2, 2], // Person 1 visited another SC; person 2 already visited A.
  [3, 1], [3, 2], [3, 3], // Person 1 is new to A; person 3 is new everywhere.
  [4, 1], [5, 3], // A return for person 1; other-SC return for person 3.
];
const people = [1, 2, 3].map((id) => ({ id, code: String(id), consent: true, ageGroup: null, birthYear: null, gender: null, town: null, club: null, trigger: null, livingAlone: null, mobility: null }));
const attendances = visits.map(([eventId, participantId]) => ({ eventId, participantId, role: "participant", checkedInAt: "2026-10-01T00:00:00Z", checkedOutAt: null }));
const dataset: Dataset & ReportData = { events, participants: people, attendances };
const period = { from: "2026-10-01", to: "2026-10-31" };

test("SC newcomers use that SC's full history across event kinds", () => {
  const range = { ...period, host: "A", kind: "breakfast" };
  const dashboard = buildDashboard(dataset, range);
  const report = buildReport(dataset, { ...range, asOf: "2026-12-01" });
  assert.equal(dashboard.kpis.newcomers, 2);
  assert.equal(dashboard.series[0].newcomers, 2);
  assert.equal(dashboard.townHeat.totals[0].newcomers, 2);
  assert.equal(report.monthly[0].newcomers, 2);
  assert.deepEqual(report.comeback, { newcomers: 2, returned: 1, rate: 0.5 });
});

test("all SCs retain global first-visit history including prior periods", () => {
  const dashboard = buildDashboard(dataset, period);
  const report = buildReport(dataset, { ...period, asOf: "2026-12-01" });
  assert.equal(dashboard.kpis.newcomers, 1);
  assert.equal(report.monthly[0].newcomers, 1);
  assert.deepEqual(report.comeback, { newcomers: 1, returned: 1, rate: 1 });
});

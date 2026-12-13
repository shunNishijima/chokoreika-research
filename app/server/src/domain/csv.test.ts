// CSV の組み立て（純粋関数）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, toCSV } from "./csv.js";

test("given 行と列 / when toCSV / then 先頭に BOM と列の見出しを付け、指定した列だけを指定した順で出す", () => {
  const csv = toCSV([{ a: 1, b: "x", name: "出さない" }, { a: 2, b: "y", name: "出さない" }], ["b", "a"]);
  assert.equal(csv, "﻿b,a\nx,1\ny,2");
  assert.ok(!csv.includes("出さない"));
});

test("given 行がない / when toCSV / then BOM と見出しだけ", () => {
  assert.equal(toCSV([], ["code", "value"]), "﻿code,value");
});

test("given null・undefined・真偽値・数 / when csvCell / then null と undefined は空、ほかは文字列にする", () => {
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
  assert.equal(csvCell(true), "true");
  assert.equal(csvCell(0), "0");
});

test("given カンマ・引用符・改行を含む値 / when csvCell / then 引用符で囲み、引用符は2つにする", () => {
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("1行目\n2行目"), '"1行目\n2行目"');
  assert.equal(csvCell("ふつう"), "ふつう");
});

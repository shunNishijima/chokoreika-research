// 紙アンケートの回答の取り込みの純粋関数のテスト（名前は架空のもの）
import { test } from "node:test";
import assert from "node:assert/strict";
import { ageGroupOf, nameUncertain, parseSurveyTable, planSurveyImport, resolveClub, reviewNoteUnresolved, SURVEY_HEADERS, type SurveyExisting } from "./surveyImport.js";

const TODAY = "2026-12-22";
const HEAD = [...SURVEY_HEADERS];
// 見出しの名前で1行を作る（書かない列は空欄）
const row = (v: Record<string, string>) => HEAD.map((h) => v[h] ?? "");
const R0 = { "実施日": "2026-12-16", "参加先SC": "しまだ", "活動名": "映画会" };

test("given アンケートの見出し / when 表を読む / then 見出しの名前で列を読み、知らない列を返し、空行は除く", () => {
  const t = [[...HEAD, "メモ"], [...row({ ...R0, "氏名（問1）": "架空　花子", "年齢（歳・問7）": "76", "原票参照": "しまだ 01" }), "x"], HEAD.map(() => "")];
  const r = parseSurveyTable(t, TODAY);
  assert.equal(r.missingDate, false);
  assert.deepEqual(r.unknownColumns, ["メモ"]);
  assert.equal(r.rows.length, 1);
  const x = r.rows[0];
  assert.equal(x.line, 2);
  assert.equal(x.surveyedOn, "2026-12-16");
  assert.equal(x.name, "架空 花子");
  assert.equal(x.sc, "しまだ");
  assert.equal(x.activity, "映画会");
  assert.equal(x.age, 76);
  assert.equal(x.sourceRef, "しまだ 01");
  assert.equal(x.reasons, null); // 問3 の9列がすべて空欄 = 未回答
  assert.equal(parseSurveyTable([["氏名（問1）"], ["a"]], TODAY).missingDate, true);
});

test("given 見出しの空白・括弧の違い / when 表を読む / then 同じ列として読む", () => {
  const r = parseSurveyTable([["実施日", "氏名(問1)", "年齢 （歳・問7）"], ["2026/12/16", "架空 一郎", "80"]], TODAY);
  assert.equal(r.rows[0].name, "架空 一郎");
  assert.equal(r.rows[0].age, 80);
});

test("given 実施日が空・読めない・今日より後・2000年より前 / when 表を読む / then 行番号つきの直すところ", () => {
  const r = parseSurveyTable([HEAD, row({ ...R0, "実施日": "" }), row({ ...R0, "実施日": "きのう" }), row({ ...R0, "実施日": "2026-12-23" }), row({ ...R0, "実施日": "1999-12-31" }), row(R0)], TODAY);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 3, 4, 5]);
  assert.equal(r.rows.length, 1);
});

test("given 問3 の 0/1 の列 / when 表を読む / then 選んだ理由の名前（「問3 」なし）の配列。全部0なら空の配列", () => {
  const r = parseSurveyTable([HEAD,
    row({ ...R0, "問3 チラシ・ポスター": "1", "問3 映画が好きだから": "1", "問3 人と交流したかった": "0", "問3 その他の記述": "孫に聞いた" }),
    row({ ...R0, "問3 チラシ・ポスター": "0", "問3 映画が好きだから": "0" }),
  ], TODAY);
  assert.deepEqual(r.rows[0].reasons, ["チラシ・ポスター", "映画が好きだから"]);
  assert.equal(r.rows[0].reasonOther, "孫に聞いた");
  assert.deepEqual(r.rows[1].reasons, []);
});

test("given 数で読めない時間・年齢 / when 表を読む / then 取り込みは止めず、空にしてメモを残す", () => {
  const r = parseSurveyTable([HEAD, row({ ...R0, "会場までの時間（分・問5）": "約10", "年齢（歳・問7）": "８５" })], TODAY);
  assert.equal(r.errors.length, 0);
  assert.equal(r.rows[0].minutes, null);
  assert.equal(r.rows[0].age, 85); // 全角の数字は読む
  assert.deepEqual(r.rows[0].notes, ["会場までの時間が数で読めない: 約10"]);
});

test("given 所属老人会の書き方 / when 確かめる / then 確認できた会（設定の一覧・会の主催・確認済みの書き方）だけ名前にし、ほかは null", () => {
  const known = ["さくら会", "しまだグループ"];
  assert.equal(resolveClub("みゆき", known), "みゆき会");
  assert.equal(resolveClub("みゆき会", known), "みゆき会");
  assert.equal(resolveClub("さくら会", known), "さくら会");
  assert.equal(resolveClub("如月", known), null);
  assert.equal(resolveClub(null, known), null);
});

test("given 運営が確認した書き方（#29） / when 所属老人会を確かめる / then 豊南はほうなん、島田栄寿会・のぞみ会はしまだグループ。喜楽会・如月はそろえない", () => {
  assert.equal(resolveClub("豊南", []), "ほうなん");
  assert.equal(resolveClub("島田栄寿会", []), "しまだグループ");
  assert.equal(resolveClub("のぞみ会", []), "しまだグループ");
  // 設定の一覧に同じ名前があっても、確認済みの書き方（SC の名前）を使う
  assert.equal(resolveClub("のぞみ会", ["のぞみ会"]), "しまだグループ");
  assert.equal(resolveClub("喜楽会", []), null);
  assert.equal(resolveClub("如月", []), null);
});

test("given 運営が確認した書き方（#31） / when 所属老人会を確かめる / then みゆき・幸はみゆき会、ことぶき会はしまだグループ、両方なら両方。1つでも確かめられなければ null", () => {
  for (const raw of ["みゆきクラブ", "S.C みゆきクラブ", "SC豊中みゆきクラブ", "幸自治会", "幸自治会・みゆきクラブ"]) assert.equal(resolveClub(raw, []), "みゆき会", raw);
  assert.equal(resolveClub("ことぶき会", []), "しまだグループ");
  assert.equal(resolveClub("みゆきクラブ・ことぶき会", []), "みゆき会・しまだグループ");
  assert.equal(resolveClub("みゆきクラブ、ことぶき会", []), "みゆき会・しまだグループ");
  assert.equal(resolveClub("喜楽会・みゆきクラブ", []), null);
  assert.equal(resolveClub("のぞみ会・ことぶき会", []), "しまだグループ");
});

test("given 年齢 / when 年代にする / then 受付の年代の区分", () => {
  assert.deepEqual([64, 65, 74, 75, 84, 85, 99].map(ageGroupOf), ["65歳未満", "65〜74歳", "65〜74歳", "75〜84歳", "75〜84歳", "85歳以上", "85歳以上"]);
  assert.equal(ageGroupOf(null), null);
});

const person = (id: number, name: string | null, extra: Partial<SurveyExisting["participants"][number]> = {}) =>
  ({ id, code: String(id).padStart(4, "0"), name, gender: null, ageGroup: null, livingAlone: null, mobility: null, club: null, birthYear: null, ...extra });
const existing = (e: Partial<SurveyExisting> = {}): SurveyExisting =>
  ({ events: [], participants: [], knownClubs: [], attendances: [], previous: [], ...e });
const plan = (rows: Record<string, string>[], e: Partial<SurveyExisting> = {}) =>
  planSurveyImport(parseSurveyTable([HEAD, ...rows.map((v) => row({ ...R0, ...v }))], TODAY).rows, existing(e));

test("given 無記名・同名が2人・名前が要確認で一致しない・1人と一致・一致しない / when 人を決める / then つなぎ方とメモ", () => {
  const p = plan([
    { "氏名（問1）": "" },
    { "氏名（問1）": "架空 二子" },
    { "氏名（問1）": "架空 三子", "確認事項": "氏名の漢字は要確認。" },
    { "氏名（問1）": "架空　一子" },
    { "氏名（問1）": "架空 四子", "確認事項": "氏名は名簿の表記に統一。" },
    { "氏名（問1）": "架空 一子", "確認事項": "氏名末字は要確認。" },
  ], { participants: [person(1, "架空一子"), person(2, "架空 二子"), person(3, "架空 二子")] });
  assert.deepEqual(p.responses.map((r) => r.link), ["anonymous", "unlinked", "unlinked", "existing", "new", "existing"]);
  assert.deepEqual(p.responses.map((r) => r.person), [null, null, null, { id: 1 }, { newIndex: 0 }, { id: 1 }]);
  assert.deepEqual(p.responses.map((r) => r.code), [null, null, null, "0001", null, "0001"]);
  assert.deepEqual(p.responses[1].issues, ["名前が登録済みの2人と一致するため、人とつなげていない"]);
  assert.deepEqual(p.responses[2].issues, ["名前の読み取りが要確認で、登録済みの人と一致しないため、人とつなげていない"]);
  assert.deepEqual(p.responses[0].issues, []);
  assert.equal(p.newPeople.length, 1);
  assert.equal(p.newPeople[0].name, "架空 四子");
});

test("given ファイルの中で同じ名前が2回 / when 人を決める / then 新しい人は1人で、2回目もその人", () => {
  const p = plan([{ "氏名（問1）": "架空 五子" }, { "氏名（問1）": "架空　五子", "実施日": "2026-12-19", "参加先SC": "みゆき" }]);
  assert.equal(p.newPeople.length, 1);
  assert.deepEqual(p.responses.map((r) => r.person), [{ newIndex: 0 }, { newIndex: 0 }]);
  assert.equal(p.attendances.length, 2);
});

test("given 参加先SC / when 会を決める / then 映画会×実施日×主催（しまだ→しまだグループ、みゆき→みゆき会）。同じ会があればそこに足す", () => {
  const p = plan([
    { "氏名（問1）": "架空 一子" },
    { "氏名（問1）": "", "実施日": "2026-12-19", "参加先SC": "みゆき" },
    { "氏名（問1）": "", "実施日": "2026-12-20", "参加先SC": "ほうなん", "活動名": "" },
  ], { events: [{ id: 50, date: "2026-12-19", kind: "映画会", host: "みゆき会" }] });
  assert.deepEqual(p.events.map((e) => [e.date, e.kind, e.host, e.existingId, e.responses]), [
    ["2026-12-16", "映画会", "しまだグループ", null, 1],
    ["2026-12-19", "映画会", "みゆき会", 50, 1],
    ["2026-12-20", "映画会", "ほうなん", null, 1],
  ]);
  assert.equal(p.responses[1].eventKey, "2026-12-19|映画会|みゆき会");
});

test("given 人につながった回答 / when 出席を決める / then その会の出席を足す。すでにある出席・無記名は足さない", () => {
  const p = plan([
    { "氏名（問1）": "架空 一子", "実施日": "2026-12-19", "参加先SC": "みゆき" },
    { "氏名（問1）": "架空 二子", "実施日": "2026-12-19", "参加先SC": "みゆき" },
    { "氏名（問1）": "" },
  ], { participants: [person(1, "架空 一子"), person(2, "架空 二子")], events: [{ id: 50, date: "2026-12-19", kind: "映画会", host: "みゆき会" }], attendances: [{ eventId: 50, participantId: 2 }] });
  assert.deepEqual(p.responses.map((r) => r.attendance), ["add", "already", "none"]);
  assert.deepEqual(p.attendances, [{ eventKey: "2026-12-19|映画会|みゆき会", person: { id: 1 }, date: "2026-12-19" }]);
});

test("given 登録済みの人の空欄 / when 埋め方を決める / then 空欄だけ埋めて記録し、違う値は上書きせずメモにする", () => {
  const p = plan([{
    "氏名（問1）": "架空 一子", "性別（問8）": "女性", "年齢（歳・問7）": "76", "暮らしの様子（問10）": "ひとり暮らし",
    "移動手段・当日（問6）": "自転車", "所属老人会（問11）": "みゆき", "居住町名（問9）": "架空町",
  }], { participants: [person(1, "架空 一子", { gender: "男性", livingAlone: null, ageGroup: null, mobility: "歩いて", club: null })] });
  const r = p.responses[0];
  assert.deepEqual(r.filled, { ageGroup: "75〜84歳", livingAlone: "はい", club: "みゆき会" });
  assert.deepEqual(r.issues, ["登録と違う: 性別 登録=男性 回答=女性"]); // 来かたは日によって変わるので食い違いにしない
});

test("given 登録済みの年代・生まれ年と合わない年齢、答えない / when 埋め方を決める / then 年代と生まれ年の食い違いをメモ。答えないは食い違いにしない", () => {
  const p = plan([
    { "氏名（問1）": "架空 一子", "年齢（歳・問7）": "76", "性別（問8）": "答えない" },
    { "氏名（問1）": "架空 二子", "年齢（歳・問7）": "77" },
  ], { participants: [person(1, "架空 一子", { ageGroup: "65〜74歳", birthYear: 1948, gender: "女性" }), person(2, "架空 二子", { birthYear: 1950 })] });
  assert.deepEqual(p.responses[0].issues, [
    "登録と違う: 年代 登録=65〜74歳 回答=76歳（75〜84歳）",
    "登録と違う: 生まれ年 登録=1948年（2026年に78歳） 回答=76歳", // 2026−1948=78 は 76 と2ずれる
  ]);
  assert.deepEqual(p.responses[0].filled, {});
  assert.deepEqual(p.responses[1].issues, []); // 2026−1950=76 と 77 の1ずれは食い違いにしない
  assert.deepEqual(p.responses[1].filled, { ageGroup: "75〜84歳" });
});

test("given 生まれ年と2歳以上ずれる年齢 / when 埋め方を決める / then 生まれ年の食い違いをメモ", () => {
  const p = plan([{ "氏名（問1）": "架空 一子", "年齢（歳・問7）": "70" }], { participants: [person(1, "架空 一子", { birthYear: 1948, ageGroup: "65〜74歳" })] });
  assert.deepEqual(p.responses[0].issues, ["登録と違う: 生まれ年 登録=1948年（2026年に78歳） 回答=70歳"]);
});

test("given 同じ人の回答が2つ / when 埋め方を決める / then 1つ目で埋めた値を2つ目は登録済みとして比べる", () => {
  const p = plan([
    { "氏名（問1）": "架空 一子", "暮らしの様子（問10）": "ひとり暮らし" },
    { "氏名（問1）": "架空 一子", "暮らしの様子（問10）": "家族などと一緒に暮らしている", "実施日": "2026-12-19", "参加先SC": "みゆき" },
  ], { participants: [person(1, "架空 一子")] });
  assert.deepEqual(p.responses[0].filled, { livingAlone: "はい" });
  assert.deepEqual(p.responses[1].filled, {});
  assert.deepEqual(p.responses[1].issues, ["登録と違う: 一人暮らし 登録=はい 回答=いいえ"]);
});

test("given 未確認の老人会の書き方 / when 取り込む / then 老人会は埋めず、書いたとおりを残してメモ", () => {
  const p = plan([{ "氏名（問1）": "架空 一子", "所属老人会（問11）": "喜楽会" }], { participants: [person(1, "架空 一子")] });
  const r = p.responses[0];
  assert.equal(r.row.clubRaw, "喜楽会");
  assert.equal(r.row.club, null);
  assert.deepEqual(r.filled, {});
  assert.deepEqual(r.issues, ["所属老人会の表記が未確認: 喜楽会"]);
});

test("given 2つの会に入っている回答（#31） / when 埋め方を決める / then 回答には両方を残し、参加者の老人会は埋めず、食い違いにもしない", () => {
  const p = plan([
    { "氏名（問1）": "架空 一子", "所属老人会（問11）": "みゆきクラブ・ことぶき会" },
    { "氏名（問1）": "架空 二子", "所属老人会（問11）": "みゆきクラブ・ことぶき会" },
    { "氏名（問1）": "架空 三子", "所属老人会（問11）": "みゆきクラブ・ことぶき会" },
  ], { participants: [person(1, "架空 一子"), person(2, "架空 二子", { club: "みゆき会" }), person(3, "架空 三子", { club: "ほうなん" })] });
  for (const r of p.responses) {
    assert.equal(r.row.club, "みゆき会・しまだグループ");
    assert.deepEqual(r.filled, {});
    assert.deepEqual(r.issues, []);
  }
  const q = plan([{ "氏名（問1）": "架空 七子", "所属老人会（問11）": "みゆきクラブ・ことぶき会" }]);
  assert.equal(q.newPeople[0].attrs.club, null);
});

test("given 非会員で所属の記入がない回答（#31） / when 埋め方を決める / then 老人会は入っていない。空欄だけ埋め、違う値は上書きせずメモ。会員・不明は埋めない", () => {
  const p = plan([
    { "氏名（問1）": "架空 一子", "会員区分（問11）": "非会員" },
    { "氏名（問1）": "架空 二子", "会員区分（問11）": "非会員" },
    { "氏名（問1）": "架空 三子", "会員区分（問11）": "不明" },
    { "氏名（問1）": "架空 四子", "会員区分（問11）": "非会員" },
  ], { participants: [person(1, "架空 一子"), person(2, "架空 二子", { club: "しまだグループ" }), person(3, "架空 三子"), person(4, "架空 四子", { club: "入っていない" })] });
  assert.deepEqual(p.responses.map((r) => r.row.club), ["入っていない", "入っていない", null, "入っていない"]);
  assert.deepEqual(p.responses.map((r) => r.filled), [{ club: "入っていない" }, {}, {}, {}]);
  assert.deepEqual(p.responses[1].issues, ["登録と違う: 老人会 登録=しまだグループ 回答=入っていない"]);
  assert.deepEqual(p.responses[0].issues, []);
  const q = plan([{ "氏名（問1）": "架空 八子", "会員区分（問11）": "非会員" }]);
  assert.equal(q.newPeople[0].attrs.club, "入っていない");
});

test("given 新しく登録する人 / when 属性を決める / then 回答から性別・年代・一人暮らし・来かた・確認できた老人会（市町村・生まれ年・きっかけは入れない）", () => {
  const p = plan([{ "氏名（問1）": "架空 六子", "性別（問8）": "男性", "年齢（歳・問7）": "88", "暮らしの様子（問10）": "家族などと一緒に暮らしている", "移動手段・当日（問6）": "徒歩", "所属老人会（問11）": "みゆき", "居住町名（問9）": "架空町" }]);
  assert.deepEqual(p.newPeople[0], { name: "架空 六子", firstDate: "2026-12-16", attrs: { gender: "男性", ageGroup: "85歳以上", livingAlone: "いいえ", mobility: "歩いて", club: "みゆき会" } });
  assert.deepEqual(p.responses[0].filled, {});
});

test("given 前に取り込んだ回答 / when 確かめる / then 同じ回答日・原票参照の回答の数を返す（止めない）", () => {
  const p = plan([{ "原票参照": "しまだ 01" }, { "原票参照": "しまだ 02" }, { "原票参照": "" }], { previous: [{ surveyedOn: "2026-12-16", sourceRef: "しまだ 01" }, { surveyedOn: "2026-12-19", sourceRef: "しまだ 02" }] });
  assert.equal(p.sameAsBefore, 1);
  assert.equal(p.responses.length, 3);
});

test("given 確認事項 / when 名前の読み取りが要確認か調べる / then 名前と未解決の言葉が同じ文にあるときだけ。名簿に統一・一致は解決済み", () => {
  for (const n of ["下の名前不明。老人会名も要確認。", "氏名の漢字は要確認。", "氏名が読めない。", "名前の判読が難しい。"]) assert.equal(nameUncertain(n), true, n);
  for (const n of [
    "精市と同一人物（名簿の精一に統一）。老人会名要確認。問2：初めて・4回目以上に印（訂正不明）。",
    "氏名はみゆき名簿の表記に統一。", "名前は名簿表記に統一（原票はチヨ子）。", "名前はほうなん名簿と一致。",
    "名前は名簿表記に統一。年齢の字形要確認。", "無記名。老人会名の字形要確認。", "", null,
  ]) assert.equal(nameUncertain(n), false, String(n));
});

test("given 確認事項 / when 要確認の印を付けるか調べる / then 未解決の言葉（要確認・不明・読め・判読・跡・推定）があるときだけ。説明だけなら付けない", () => {
  for (const n of [
    "老人会名の字形要確認。", "問2：初めてと4回目以上の両方に記入あり（訂正意図不明）。", "性別欄は未回答。年齢の字形要確認。",
    "問5：20と読めるが前に手書き文字あり。", "問2：初めての枠に薄い跡あり。明確な4回目以上を採用。", "所属の字形要確認（豊南と推定、ほうなん名簿に同名あり）。",
  ]) assert.equal(reviewNoteUnresolved(n), true, n);
  for (const n of ["氏名はみゆき名簿の表記に統一。", "名前は名簿表記に統一（原票はチヨ子）。", "性別は本人の回答「答えない」を保持。", "町名は未選択。丁目のみ記載。", "", null]) {
    assert.equal(reviewNoteUnresolved(n), false, String(n));
  }
});

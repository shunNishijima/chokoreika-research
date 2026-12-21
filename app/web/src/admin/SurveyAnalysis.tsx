// アンケート分析（紙アンケートの回答を、参加者と出席の記録につなげて見る）。受付の質問を編集する「アンケート」タブとは別。
// 取り込みの履歴・取り消しは「過去の記録」タブと同じ履歴（History）。名前は画面に出さない（API も返さない）。
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminUrl, api, ApiError } from "../lib/api";
import { History } from "./Import";
import { newestResult, readImportFile, type ImportHistoryRow, type ImportSheet } from "./importFile";
import {
  attendanceText, avgText, FILL_LABEL, keyAnswers, linkText, surveySheetIndex,
  type SurveyAnalysis as Analysis, type SurveyImportSummary, type SurveyResponseRow,
} from "./surveyView";

const card = "rounded-2xl bg-card border border-line p-5 min-w-0";
const tableCls = "w-full text-left text-sm [&_td]:py-1.5 [&_td]:pr-3 [&_th]:pr-3 [&_th]:py-1 [&_th]:whitespace-nowrap [&_td]:align-top";

export function SurveyAnalysis() {
  const responses = useQuery({ queryKey: ["survey-responses"], queryFn: () => api<SurveyResponseRow[]>("/api/admin/survey-responses") });
  const analysis = useQuery({ queryKey: ["survey-analysis"], queryFn: () => api<Analysis>("/api/admin/survey-analysis") });
  const history = useQuery({ queryKey: ["imports"], queryFn: () => api<ImportHistoryRow[]>("/api/admin/imports") });
  const a = analysis.data;
  return (
    <div className="space-y-6 max-w-6xl min-w-0">
      <h1 className="text-2xl font-bold">アンケート分析</h1>
      <p className="text-ink-soft">
        紙のアンケート（映画会アンケートなど）の回答を取り込み、<b>名前で登録済みの参加者とその出席の記録につなげて</b>見ます。
        「ひとり暮らしの人は何回来ているか」などを、回答の区分ごとに比べられます。名前は画面にも CSV にも出しません。
        受付（iPad）の質問を変えるときは「アンケート」タブを使います。
      </p>

      <SurveyImport />

      {!a ? <p className="text-ink-soft">{analysis.isError ? "読み込めませんでした" : "読み込み中…"}</p> : a.summary.responses === 0 ? (
        <p className={`${card} text-lg`}>まだ回答がありません。上でアンケートの Excel を取り込むと、ここに区分ごとの表が出ます。</p>
      ) : (
        <>
          <section className={card}>
            <h2 className="text-xl font-bold mb-3">まとめ</h2>
            <ul className="grid gap-2 grid-cols-2 lg:grid-cols-4">
              <Stat label="回答" value={`${a.summary.responses}件`} note={`記名 ${a.summary.named}・無記名 ${a.summary.anonymous}`} />
              <Stat label="人につながった回答" value={`${a.summary.linked}件`} note={`${a.summary.people}人`} />
              <Stat label="つながっていない回答" value={`${a.summary.responses - a.summary.linked}件`} note="無記名・同じ名前が複数・名前が要確認" />
              <Stat label="要確認" value={`${a.summary.needsReview}件`} note="確認事項に未解決の点・取り込みのメモ" />
            </ul>
            <a href={adminUrl("/api/admin/export/survey_responses.csv")} className="inline-block mt-4 rounded-xl border-2 border-line px-4 py-2 font-bold">回答の CSV をダウンロード（名前なし）</a>
          </section>

          <section className={card}>
            <h2 className="text-xl font-bold mb-1">区分ごとの参加</h2>
            <p className="text-ink-soft mb-4 text-sm">
              「参加回数（記録）」は、人につながった回答だけで数えた出席の件数の平均です（全期間と、回答日までの1年）。
              「自己申告」はアンケートの問2の答えの内訳です（{a.visitLabels.join("／")} の人数）。回答の数が少ないので、目安として見てください。
            </p>
            <div className="grid gap-6 xl:grid-cols-2">
              {a.dimensions.map((d) => (
                <div key={d.key} className="min-w-0">
                  <h3 className="font-bold mb-1">{d.title}</h3>
                  <div className="overflow-x-auto">
                    <table className={tableCls}>
                      <thead className="text-ink-soft"><tr><th>区分</th><th>回答</th><th>つながった</th><th>参加回数（記録）</th><th>うち1年</th><th>自己申告</th></tr></thead>
                      <tbody>{d.rows.map((r) => (
                        <tr key={r.label} className="border-t border-line">
                          <td className="font-bold min-w-28">{r.label}</td>
                          <td className="tabular-nums">{r.responses}</td>
                          <td className="tabular-nums">{r.linked}</td>
                          <td className="tabular-nums whitespace-nowrap">{avgText(r.avgTotal)}</td>
                          <td className="tabular-nums whitespace-nowrap">{avgText(r.avg365)}</td>
                          <td className="tabular-nums whitespace-nowrap">{r.selfReported.join("／")}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className={card}>
            <h2 className="text-xl font-bold mb-1">回答の一覧</h2>
            <p className="text-ink-soft mb-3 text-sm">名前は出しません。人につながった回答は参加者IDで示します。<span className="font-bold text-alert">要確認</span>は、確認事項に未解決の点があるか、取り込みでメモを足した回答です。</p>
            <div className="overflow-x-auto">
              <table className={tableCls}>
                <thead className="text-ink-soft"><tr><th>回答日</th><th>SC</th><th>原票</th><th>人</th><th>主な答え</th><th>参加回数（記録）</th><th>確認事項・メモ</th></tr></thead>
                <tbody>{(responses.data ?? []).map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="whitespace-nowrap">{r.surveyedOn}</td>
                    <td className="whitespace-nowrap">{r.sc ?? "—"}</td>
                    <td className="whitespace-nowrap">{r.sourceRef ?? "—"}</td>
                    <td className="whitespace-nowrap">{linkText(r)}</td>
                    <td className="min-w-48">{keyAnswers(r) || "—"}{r.visitCount && <span className="block text-xs text-ink-soft">問2: {r.visitCount}</span>}</td>
                    <td className="whitespace-nowrap tabular-nums">{attendanceText(r.attendance)}</td>
                    <td className="min-w-64">
                      {r.needsReview && <span className="inline-block rounded bg-alert-soft text-alert font-bold text-xs px-1.5 mr-1">要確認</span>}
                      {r.reviewNote && <span>{r.reviewNote}</span>}
                      {r.issues.map((x, i) => <span key={i} className="block text-xs text-ink-soft">・{x}</span>)}
                      {Object.keys(r.filled).length > 0 && <span className="block text-xs text-ink-soft">・空欄を埋めた: {Object.entries(r.filled).map(([k, v]) => `${FILL_LABEL[k] ?? k}=${v}`).join("、")}</span>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <History rows={history.data ?? []} />
    </div>
  );
}

function SurveyImport() {
  const qc = useQueryClient();
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<ImportSheet[]>([]);
  const [sheet, setSheet] = useState(0);
  const [readError, setReadError] = useState("");
  const table = sheets[sheet]?.table ?? null;

  const send = (dryRun: boolean) => api<SurveyImportSummary>("/api/admin/survey-import", { method: "POST", body: JSON.stringify({ fileName, table, dryRun }) })
    .catch((e) => {
      if (e instanceof ApiError) { try { const b = JSON.parse(e.message); if (typeof b.error === "string") return b as SurveyImportSummary; } catch { /* 下で投げる */ } }
      throw e;
    });
  const check = useMutation({ mutationFn: () => send(true) });
  const run = useMutation({ mutationFn: () => send(false), onSuccess: (r) => { if (r.imported) qc.invalidateQueries(); } });
  const sum = newestResult(check, run);

  const choose = async (file: File | undefined) => {
    setReadError(""); setSheets([]); setSheet(0); check.reset(); run.reset();
    if (!file) return;
    setFileName(file.name);
    try {
      const s = await readImportFile(file);
      if (!s.length) throw new Error("回答の行が見つかりませんでした。1行目が見出し、2行目から回答になっているか確かめてください。");
      setSheets(s); setSheet(surveySheetIndex(s));
    } catch (e) { setReadError(e instanceof Error ? e.message : "ファイルが読めませんでした"); }
  };

  return (
    <section className={card}>
      <h2 className="text-xl font-bold mb-2">アンケートを取り込む</h2>
      <p className="text-ink-soft mb-3 text-sm">
        アンケートの Excel（シート「回答データ」。1行が原票1枚）を選び、「中身を確かめる」→「取り込む」の順に進めます。
        名前が登録済みの1人と同じなら、その人の回答としてつなぎ、その会の出席も入れます。登録済みの人の情報は変えず、空欄だけを回答で埋めます（違うときは「要確認」に残します）。
        無記名の回答は人とつなげずに入れます。取り込みは下の「取り込んだ履歴」から取り消せます。
      </p>
      <div className="flex flex-wrap gap-3 items-center">
        <input type="file" accept=".xlsx,.csv" aria-label="アンケートのファイル" className="font-bold max-w-full min-w-0"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; choose(f); }} />
        {sheets.length > 1 && (
          <label className="flex items-center gap-2 font-bold">シート
            <select value={sheet} onChange={(e) => { setSheet(Number(e.target.value)); check.reset(); run.reset(); }} className="rounded-lg border-2 border-line px-2 py-1">{sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select>
          </label>
        )}
        <button onClick={() => { run.reset(); check.mutate(); }} disabled={!table || check.isPending} className="rounded-xl bg-navy text-white font-bold px-5 py-2 disabled:opacity-40">{check.isPending ? "確かめています…" : "中身を確かめる"}</button>
      </div>
      {readError && <p role="alert" className="mt-3 font-bold text-alert">{readError}</p>}
      {table && !sum && <p className="mt-3 text-ink-soft break-all">「{fileName}」に{table.length - 1}行あります。「中身を確かめる」を押してください（まだ取り込まれません）。</p>}
      {(check.isError || run.isError) && <p role="alert" className="mt-3 font-bold text-alert">うまくいきませんでした。もう一度お試しください。</p>}
      {sum && <SummaryView sum={sum} />}
      {sum && !sum.imported && !sum.error && sum.errorCount === 0 && (
        <div className="mt-4 rounded-xl border-2 border-navy p-4">
          <p className="mb-3">上の内容で取り込みます。あとで「取り込んだ履歴」から取り消せます。</p>
          <button onClick={() => run.mutate()} disabled={run.isPending} className="rounded-xl bg-navy text-white font-bold px-6 py-3">{run.isPending ? "取り込んでいます…" : `${sum.responses}件の回答を取り込む`}</button>
        </div>
      )}
      {sum?.imported && (
        <p role="status" className="mt-4 rounded-2xl bg-leaf-soft border-2 border-leaf p-4 font-bold">
          取り込みました: 回答 {sum.imported.responses}件、会 {sum.imported.events}件を新しく作成、参加者 {sum.imported.participants}人を新しく登録、出席 {sum.imported.attendances}件、空欄を埋めた項目 {sum.imported.filled}件
          {sum.imported.alreadyThere > 0 && `（出席 ${sum.imported.alreadyThere}件はすでに入っていました）`}
        </p>
      )}
    </section>
  );
}

function SummaryView({ sum }: { sum: SurveyImportSummary }) {
  return (
    <div className="mt-5 space-y-4">
      {sum.error && <p role="alert" className="font-bold text-alert">{sum.error}</p>}
      {sum.unknownColumns.length > 0 && <p className="text-ink-soft text-sm">読まなかった列: {sum.unknownColumns.join("、")}</p>}
      {sum.errorCount > 0 ? (
        <div className="rounded-xl bg-alert-soft p-4">
          <p className="font-bold text-alert mb-2">直すところが {sum.errorCount}件あります（実施日）。ファイルを直して、もう一度選んでください。</p>
          <ul className="text-sm space-y-1">{sum.errors.map((e, i) => <li key={i}><b>{e.line}行目</b>: {e.message}</li>)}</ul>
        </div>
      ) : (
        <>
          {sum.sameAsBefore > 0 && <p className="rounded-xl bg-alert-soft p-3 font-bold text-alert">同じ回答日・原票の回答がすでに {sum.sameAsBefore}件あります。同じファイルを2回取り込もうとしていないか確かめてください（取り込むと別の回答として増えます）。</p>}
          <ul className="grid gap-2 grid-cols-2 lg:grid-cols-4">
            <Stat label="回答" value={`${sum.responses}件`} note={`会 ${sum.events.length}回（新しく作る ${sum.events.filter((e) => !e.existing).length}）`} />
            <Stat label="人につながる" value={`${sum.linkedExisting + sum.newPeople}件`} note={`登録済みの人 ${sum.linkedExisting}・新しく登録 ${sum.newPeople}人`} />
            <Stat label="つなげない" value={`${sum.anonymous + sum.unlinked}件`} note={`無記名 ${sum.anonymous}・同名や名前が要確認 ${sum.unlinked}`} />
            <Stat label="出席を足す" value={`${sum.attendances}件`} note={sum.alreadyThere ? `すでにある ${sum.alreadyThere}件は足さない` : undefined} />
            <Stat label="空欄を埋める" value={`${sum.filled}項目`} note={`${sum.filledPeople}人`} />
            <Stat label="登録と違う" value={`${sum.conflicts}件`} note="上書きせず要確認に残す" />
            <Stat label="要確認" value={`${sum.needsReview}件`} />
          </ul>
          <details>
            <summary className="cursor-pointer font-bold">行ごとの結果を見る（名前は出しません）</summary>
            <div className="overflow-x-auto">
              <table className={`mt-2 ${tableCls}`}>
                <thead className="text-ink-soft"><tr><th>行</th><th>回答日</th><th>SC</th><th>人</th><th>出席</th><th>空欄を埋める</th><th>確認事項・メモ</th></tr></thead>
                <tbody>{sum.rowsDetail.map((d) => (
                  <tr key={d.line} className="border-t border-line">
                    <td className="tabular-nums">{d.line}</td><td className="whitespace-nowrap">{d.surveyedOn}</td><td className="whitespace-nowrap">{d.sc ?? "—"}</td>
                    <td className="whitespace-nowrap">{linkText(d)}</td>
                    <td className="whitespace-nowrap">{d.attendance === "add" ? "足す" : d.attendance === "already" ? "すでにある" : "—"}</td>
                    <td className="whitespace-nowrap">{d.filled.join("・") || "—"}</td>
                    <td className="min-w-64">{d.reviewNote}{d.issues.map((x, i) => <span key={i} className="block text-xs text-ink-soft">・{x}</span>)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return <li className="rounded-xl bg-paper p-3 min-w-0"><p className="text-sm text-ink-soft">{label}</p><p className="text-xl font-bold">{value}</p>{note && <p className="text-xs text-ink-soft">{note}</p>}</li>;
}

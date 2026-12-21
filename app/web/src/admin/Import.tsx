// 過去の記録の取り込み。Excel（.xlsx）か CSV を選ぶと、中身を確かめてから取り込める。取り込みごとに取り消せる。
// ファイルを表にする処理は importFile.ts。参加者の名前は画面に出さない（API も返さない）。
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import {
  IMPORT_COLUMNS, importSummaryFromError, newestResult, periodText, readImportFile, templateCsv, TEMPLATE_FILE_NAME,
  type ImportHistoryRow, type ImportSheet, type ImportSummary,
} from "./importFile";

function downloadTemplate() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([templateCsv()], { type: "text/csv;charset=utf-8" }));
  a.download = TEMPLATE_FILE_NAME;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Import() {
  const qc = useQueryClient();
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<ImportSheet[]>([]);
  const [sheet, setSheet] = useState(0);
  const [readError, setReadError] = useState("");
  const table = sheets[sheet]?.table ?? null;

  // 400 でも理由や直すところを画面に出す
  const send = (dryRun: boolean) => api<ImportSummary>("/api/admin/import", { method: "POST", body: JSON.stringify({ fileName, table, dryRun }) })
    .catch((e) => {
      const s = e instanceof ApiError ? importSummaryFromError(e.message) : null;
      if (s) return s;
      throw e;
    });
  const check = useMutation({ mutationFn: () => send(true) });
  const run = useMutation({ mutationFn: () => send(false), onSuccess: (r) => { if (r.imported) qc.invalidateQueries(); } });
  const history = useQuery({ queryKey: ["imports"], queryFn: () => api<ImportHistoryRow[]>("/api/admin/imports") });

  const choose = async (file: File | undefined) => {
    setReadError(""); setSheets([]); setSheet(0); check.reset(); run.reset();
    if (!file) return;
    setFileName(file.name);
    try {
      const s = await readImportFile(file);
      if (!s.length) throw new Error("記録の行が見つかりませんでした。1行目が見出し、2行目から記録になっているか確かめてください。");
      setSheets(s);
    } catch (e) { setReadError(e instanceof Error ? e.message : "ファイルが読めませんでした"); }
  };
  const pickSheet = (i: number) => { setSheet(i); check.reset(); run.reset(); };
  // 確かめ直したら、前の取り込みの結果ではなく新しい確認の結果を出す
  const sum = newestResult(check, run);
  const startCheck = () => { run.reset(); check.mutate(); };

  return (
    <div className="space-y-6 max-w-5xl min-w-0">
      <h1 className="text-2xl font-bold">過去の記録を取り込む</h1>
      <p className="text-ink-soft">受付を使う前の会の出席を、Excel（.xlsx）か CSV でまとめて入れられます。<b>1行が「1人が1回の会に来た」記録</b>です。入れた記録は、その行の日付の会として、ダッシュボードや報告書に出ます。</p>

      <section className="rounded-2xl bg-card border border-line p-5">
        <h2 className="text-xl font-bold mb-2">1. ひな形に記録を書く</h2>
        <p className="text-ink-soft mb-3">1行目の見出しはこのとおりにしてください（使わない列は消してもかまいません。必須は「日付」だけです）。</p>
        <button onClick={downloadTemplate} className="rounded-xl border-2 border-line px-4 py-2 font-bold mb-4">ひな形をダウンロード（CSV・Excel で開けます）</button>
        <details>
          <summary className="cursor-pointer font-bold">列の書き方</summary>
          <div className="overflow-x-auto">
            <table className="mt-2 text-left text-sm [&_td]:py-1 [&_td]:pr-4 [&_td]:align-top">
              <tbody>{IMPORT_COLUMNS.map(([h, n]) => <tr key={h} className="border-t border-line"><td className="font-bold whitespace-nowrap">{h}</td><td className="text-ink-soft">{n}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="rounded-2xl bg-card border border-line p-5">
        <h2 className="text-xl font-bold mb-3">2. ファイルを選んで中身を確かめる</h2>
        <div className="flex flex-wrap gap-3 items-center">
          <input type="file" accept=".xlsx,.csv" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // 同じファイルをもう一度選んでも読み直せるようにする
            choose(file);
          }} className="font-bold max-w-full min-w-0" aria-label="取り込むファイル" />
          {sheets.length > 1 && (
            <label className="flex items-center gap-2 font-bold">シート
              <select value={sheet} onChange={(e) => pickSheet(Number(e.target.value))} className="rounded-lg border-2 border-line px-2 py-1">{sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select>
            </label>
          )}
          <button onClick={startCheck} disabled={!table || check.isPending} className="rounded-xl bg-navy text-white font-bold px-5 py-2 disabled:opacity-40">{check.isPending ? "確かめています…" : "中身を確かめる"}</button>
        </div>
        {readError && <p role="alert" className="mt-3 font-bold text-alert">{readError}</p>}
        {table && !sum && <p className="mt-3 text-ink-soft break-all">「{fileName}」に{table.length - 1}行あります。「中身を確かめる」を押してください（まだ取り込まれません）。</p>}
        {check.isError && <p role="alert" className="mt-3 font-bold text-alert">確かめられませんでした。もう一度お試しください。</p>}
        {sum && <p className="mt-3 text-ink-soft break-all">ファイル: {fileName}</p>}
        {sum && <SummaryView sum={sum} />}
      </section>

      {sum && !sum.imported && sum.errorCount === 0 && !sum.error && (
        <section className="rounded-2xl bg-card border-2 border-navy p-5">
          <h2 className="text-xl font-bold mb-2">3. 取り込む</h2>
          <p className="mb-3">上の内容で取り込みます。あとで下の「取り込んだ履歴」から取り消せます。</p>
          <button onClick={() => run.mutate()} disabled={run.isPending} className="rounded-xl bg-navy text-white font-bold px-6 py-3">{run.isPending ? "取り込んでいます…" : `${sum.attendances}件の出席を取り込む`}</button>
          {run.isError && <p role="alert" className="mt-3 font-bold text-alert">取り込めませんでした。もう一度お試しください。</p>}
        </section>
      )}
      {sum?.imported && (
        <p role="status" className="rounded-2xl bg-leaf-soft border-2 border-leaf p-5 font-bold text-lg">
          取り込みました: 会 {sum.imported.events}件を新しく作成、参加者 {sum.imported.participants}人を新しく登録、出席 {sum.imported.attendances}件
          {sum.imported.alreadyThere > 0 && `（${sum.imported.alreadyThere}件はすでに入っていたので入れませんでした）`}
        </p>
      )}

      <History rows={history.data ?? []} />
    </div>
  );
}

function SummaryView({ sum }: { sum: ImportSummary }) {
  const newEv = sum.events.filter((e) => !e.existing).length;
  const linked = sum.linkedById + sum.linkedByExternalId + sum.linkedByName;
  return (
    <div className="mt-5 space-y-4">
      {sum.error && <p role="alert" className="font-bold text-alert">{sum.error}</p>}
      {sum.unknownColumns.length > 0 && <p className="text-ink-soft">読まなかった列: {sum.unknownColumns.join("、")}（見出しがひな形と違うときは、ひな形の名前に直してください）</p>}
      {sum.errorCount > 0 ? (
        <div className="rounded-xl bg-alert-soft p-4">
          <p className="font-bold text-alert mb-2">直すところが {sum.errorCount}件あります。ファイルを直して、もう一度選んでください（1件でもあると取り込みません）。</p>
          <ul className="text-sm space-y-1 max-h-72 overflow-y-auto">{sum.errors.map((e, i) => <li key={i}><b>{e.line}行目</b>: {e.message}</li>)}</ul>
          {sum.errorCount > sum.errors.length && <p className="text-sm mt-1">ほか {sum.errorCount - sum.errors.length}件</p>}
        </div>
      ) : sum.events.length > 0 && (
        <>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="記録の行" value={`${sum.rows}行`} />
            <Stat label="会" value={`${sum.events.length}回`} note={`新しく作る ${newEv}・すでにある ${sum.events.length - newEv}`} />
            <Stat label="出席" value={`${sum.attendances}件`} note={sum.duplicates ? `同じ人・同じ会の重なり ${sum.duplicates}行は1回に` : undefined} />
            <Stat label="参加者" value={`新しく ${sum.newPeople}人`} note={linked ? `登録済みの人 ${linked}人（IDで ${sum.linkedById}・仮会員IDで ${sum.linkedByExternalId}・名前で ${sum.linkedByName}）` : undefined} />
          </ul>
          <p className="text-ink-soft">期間: {periodText(sum.events)}</p>
          <details>
            <summary className="cursor-pointer font-bold">会ごとの人数を見る</summary>
            <div className="overflow-x-auto">
              <table className="mt-2 text-left text-sm [&_td]:py-1 [&_td]:pr-4 [&_th]:pr-4 [&_th]:whitespace-nowrap">
                <thead className="text-ink-soft"><tr><th>日付</th><th>種類</th><th>主催</th><th>会場</th><th>出席</th><th /></tr></thead>
                <tbody>{sum.events.map((e, i) => (
                  <tr key={i} className="border-t border-line"><td className="whitespace-nowrap">{e.date}</td><td>{e.kind}</td><td>{e.host || "—"}</td><td>{e.place || "—"}</td><td className="tabular-nums whitespace-nowrap">{e.attendances}人</td><td className="text-ink-soft whitespace-nowrap">{e.existing ? "すでにある会に追加" : "新しく作る"}</td></tr>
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
  return <li className="rounded-xl bg-paper p-3"><p className="text-sm text-ink-soft">{label}</p><p className="text-xl font-bold">{value}</p>{note && <p className="text-xs text-ink-soft">{note}</p>}</li>;
}

// 取り込みの履歴と取り消し（アンケート分析タブでも使う）
export function History({ rows }: { rows: ImportHistoryRow[] }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<number | null>(null);
  const undo = useMutation({ mutationFn: (id: number) => api(`/api/admin/imports/${id}`, { method: "DELETE" }), onSuccess: () => { setConfirm(null); qc.invalidateQueries(); } });
  return (
    <section className="rounded-2xl bg-card border border-line p-5">
      <h2 className="text-xl font-bold mb-1">取り込んだ履歴</h2>
      <p className="text-ink-soft mb-3">取り消すと、その取り込みで入れた出席を消します。取り込みで作った会や参加者は、ほかに記録がなければ一緒に消えます（受付で増えた記録は残ります）。アンケートの取り込みは、回答を消し、空欄に埋めた項目も空欄に戻します。</p>
      {undo.isError && <p role="alert" className="mb-3 font-bold text-alert">取り消せませんでした。もう一度お試しください。</p>}
      {rows.length === 0 ? <p className="text-ink-soft">まだありません</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left [&_td]:py-2 [&_td]:pr-4 [&_th]:pr-4 [&_th]:whitespace-nowrap">
            <thead className="text-sm text-ink-soft"><tr><th>取り込んだ日時</th><th>種類</th><th>ファイル</th><th>会</th><th>参加者</th><th>出席</th><th>回答</th><th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="whitespace-nowrap">{new Date(r.createdAt).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="whitespace-nowrap">{r.kind === "survey" ? "アンケート" : "出席の記録"}</td>
                <td className="min-w-40 break-all">{r.fileName || "—"}<span className="block text-xs text-ink-soft">{r.admin}</span></td>
                <td className="tabular-nums whitespace-nowrap">{r.events}</td><td className="tabular-nums whitespace-nowrap">{r.participants}</td><td className="tabular-nums whitespace-nowrap">{r.attendances}</td><td className="tabular-nums whitespace-nowrap">{r.responses ?? 0}</td>
                <td className="text-right whitespace-nowrap">
                  {confirm === r.id ? (
                    <span className="flex gap-1 justify-end"><button onClick={() => undo.mutate(r.id)} disabled={undo.isPending} className="rounded-lg bg-alert text-white px-3 py-1 font-bold">取り消す</button><button onClick={() => setConfirm(null)} className="rounded-lg border-2 border-line px-3 py-1">やめる</button></span>
                  ) : <button onClick={() => setConfirm(r.id)} className="text-sm text-ink-soft underline">この取り込みを取り消す</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

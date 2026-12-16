# GAP: 過去の記録（Excel・CSV）を管理画面から取り込めるようにする

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `23c2e6d`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 表の読み取り・検査・取り込み先の決め方 | なし（出席は受付 `app/server/src/usecase/kiosk.ts` からだけ入る） | 純粋関数 `app/server/src/domain/importer.ts`（`rowsFromTable`・`parseDate`・`cleanRows`・`planImport`） | このPR |
| 取り込みの履歴と記録の印 | `app/server/src/db/schema.ts:3-46` に `imports` 表・`import_id` 列がない | `imports` 表と `import_id`（events・participants・attendances）。migration `0006` | このPR |
| 取り込み・履歴・取り消しの処理 | なし | usecase `app/server/src/usecase/adminImport.ts`、port `ImportRepository`（`app/server/src/usecase/ports.ts`）、fake（`memory.fake.ts`）、Drizzle 実装 `app/server/src/infra/importRepository.ts` | このPR |
| 取り込みの API | `app/server/src/http/app.ts:46-48` に取り込みのルートがない | `app/server/src/http/adminImport.ts`（`POST /import`・`GET /imports`・`DELETE /imports/:id`）。`compose.ts` で組み立てる | このPR |
| 管理画面のタブ | `app/web/src/admin/Admin.tsx:69` に「過去の記録」がない | `/admin/import` と `app/web/src/admin/Import.tsx` | このPR |
| ファイルの読み取り | なし（Excel を読む依存がない `app/web/package.json:11-20`） | `read-excel-file`（遅延読み込み）、CSV の読み取り・ひな形・セルの変換は `app/web/src/admin/importFile.ts` | このPR |
| 設計ノート・使い方 | `index.html:226`（管理画面のタブ）・`index.html:229`（データ設計）・`index.html:300-305`（使い方のタブ）・`design/index.html:220-235`（管理 API）に取り込みがない | 「過去の記録」タブ・`imports` 表・API を書く | このPR |
| 仮会員ID（SC の名簿の番号）で同じ人にまとめる | `app/server/src/db/schema.ts` の participants に外部の番号の列がなく、`app/server/src/domain/importer.ts` は参加者ID と名前でしかまとめない | `participants.external_id`（一意・NULL 可、migration `0007`）。取り込みの列「仮会員ID」で、参加者ID → 仮会員ID → 名前 の順にまとめる | このPR |
| 性別の書き方の揺れ | `app/server/src/domain/importer.ts` の `cleanRows` は選択肢と完全に同じ値だけ読む | 男→男性、女→女性、不明・性別不明→空欄 | このPR |
| 仮会員IDを管理画面・CSV に出す | `app/server/src/domain/adminView.ts:4`・`app/server/src/usecase/adminReports.ts:15`・`app/web/src/admin/Participants.tsx` に仮会員IDがない | 参加者の一覧（API・画面）と participants.csv に `externalId` を足す | このPR |
| 取り込んだ記録を1行ずつ編集する | なし | Issue の範囲外 | 対応しない（Issue の範囲外。間違えたら取り消して入れ直す） |
| 追加した質問の回答・退出時刻の取り込み | なし | 必要になったら | 対応しない（Issue に要件がない） |

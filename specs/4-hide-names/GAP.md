# GAP: 管理画面と管理 API に参加者の名前を出さない（DB には保持）

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `4babceb`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 管理 API に出してよい参加者の項目 | 決まりがない。各ルートが `select()` の全列をそのまま返す | `domain/adminView.ts` に許可リストと、それで絞る純粋関数を置く | このPR |
| 参加者一覧 API | `app/server/src/http/app.ts:456` が `db.select().from(participants)` の全列（`name` を含む）を返す | 許可リストの項目だけを返す | このPR |
| 参加者のテスト印の更新 API | `app/server/src/http/app.ts:449-454` が更新後の行（`name` を含む）を返す | 許可リストの項目だけを返す | このPR |
| 開催の詳細 API（出席一覧） | `app/server/src/http/app.ts:326` の select に `name: participants.name` | `name` を select しない | このPR |
| ダッシュボード・報告書・CSV・その他の管理 API | `app/server/src/http/app.ts:473-526` は集計結果や名前を除いた列だけを返す（CSV は `app.test.ts:149` で確認済み） | 名前を返さないことをまとめてテストで確認する | このPR（テストのみ） |
| 受付 API の名前 | `app/server/src/http/app.ts:227,247,259,260` が本人の画面向けに `name` を返す | 変えない | 対応しない（本人の画面に必要） |
| デモ判定 | `app/server/src/http/app.ts:277-280,379` が `participants.name` の接頭辞で判定 | 変えない（内部処理。レスポンスに出さない） | 対応しない（内部処理） |
| 既存テストが管理 API の `name` に依存 | `app/server/src/http/app.test.ts:69-71,115-117`、`app/server/src/http/demo.test.ts:52,67,85-86,93` | 名前の保存は DB を直接読んで確認し、デモ判定は `code` で確認する | このPR |
| 参加者タブの名前列 | `app/web/src/admin/Participants.tsx:4,26,31` | 型・見出し・列から名前を除く | このPR |
| 参加者タブの説明文 | `app/web/src/admin/Participants.tsx:23`「名前はこの管理画面だけで表示します。…」 | 名前は記録しているが管理画面と CSV には出さない、と書く | このPR |
| 開催タブの出席一覧の名前列 | `app/web/src/admin/Events.tsx:8,105,109` | 型・見出し・列から名前を除く | このPR |
| 試用モードの注意書き | `app/web/src/admin/Admin.tsx:99`「名前などの参加者情報を見られます」 | 属性や出席の記録は見られるが名前は出さない、と書く | このPR |
| DB スキーマのコメント | `app/server/src/db/schema.ts:7`「名前は管理画面だけで表示する」 | 受付で本人に見せるだけで、管理画面・管理 API には出さない、と書く | このPR |
| 設計ノート（使い方・サービス設計） | `index.html:226,229,238,263,303,304` が管理画面に名前が出る前提 | 名前を出さない記述に直す | このPR |
| 設計ノート（API 一覧） | `design/index.html:228`「参加者の一覧（名前を含む）」 | 「名前は含めない」に直す | このPR |
| 使い方の画面写真 | `guide/img/a2_events.jpg`・`guide/img/a3_participants.jpg`（`index.html` の使い方タブで表示）に名前の列と旧い注意書きが写っている（架空のサンプル名） | 名前の列がない画面で撮り直す | 別Issue（画面写真の撮り直しは手作業で、写真はもともと生まれ年の列など他の変更にも追いついていないため、まとめて撮り直す） |
| 名前で ID を探せなくなる | 参加者タブで名前から ID を探せた | 別の手段は今回用意しない（`index.html:775` の「カードを忘れた人の扱いは TBD」のまま） | 対応しない（Issue の既知の影響として受け入れ済み） |

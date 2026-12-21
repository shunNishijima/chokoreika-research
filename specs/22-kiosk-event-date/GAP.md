# GAP: 受付で会の日付（今日／別の日）を選べるようにする

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `23c2e6d`

- 現状は `ファイル:行` で示す。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 会の日付の検証 | なし（`app/server/src/domain/dates.ts:2` は `tokyoDate` だけ） | domain の純粋関数で「ありえない日付・2000年より前・365日より先」を判定する | このPR |
| 会を始める usecase | `app/server/src/usecase/kiosk.ts:86` の `startEvent` は常に `tokyoDate(now())` を使う | `date` を受け取り、検証して、その日付の会を作る・開く。省略時は今日 | このPR |
| 会を始める API | `app/server/src/http/kiosk.ts:95` は `date` を受け取らない | `date`（`YYYY-MM-DD`、省略可）を受け取り、不正なら 400 | このPR |
| 受付の運営手順 | `app/web/src/kiosk/Kiosk.tsx:120` の手順は 老人会 → 活動 → 次回の日付（`:211` 「次回はいつですか？」） | 老人会 → 活動 → いつの会か（今日／別の日）。次回の日付の画面はなくす | このPR |
| 手順・日付の表示の判定 | 画面の中に直接書いている | `app/web/src/kiosk/startEvent.ts` の純粋関数にしてテストする | このPR |
| 設計ノート | `index.html:276`・`index.html:279`・`index.html:280`・`index.html:211`（3. 画面遷移の flow）・`design/index.html:212` が「次回の日付」「今日の会」と書いている | 「いつの会か（今日／別の日）」に直す | このPR |
| 「別の日」の日付の入れ方 | `app/web/src/kiosk/Kiosk.tsx` の日付の画面は `<input type="date">`（ブラウザのカレンダー。スマホでは日付が欠ける） | 年（今年が入っている）・月・日を数字で入れる欄。ありえない日付・範囲外はその場で知らせる | このPR |
| スマホでの日付の画面 | 文字・ボタンが iPad 向けの大きさのままで、390×844 では見出しが折り返し、開始ボタンが画面の外 | 768px 未満は小さく、`md:` 以上は今の大きさ | このPR |
| 老人会・活動の画面のスマホ対応 | `Kiosk.tsx` の club / kind の画面は iPad 向けの大きさ | スマホでも収まる | 別Issue（親エージェントが扱う） |
| 使い方の写真 | 3/3 の写真は「次回はいつですか？」の画面（旧 `k3_next.jpg`） | 「いつの会ですか？」の画面の写真 | このPR（`guide/img/k3_date.jpg` に差し替え、使わなくなった `k3_next.jpg` は消す） |
| ネコ受付の日付選択 | `app/web/src/neko/Neko.tsx` は日付を送らない | 変えない | 対応しない（範囲外。Issue で除外） |

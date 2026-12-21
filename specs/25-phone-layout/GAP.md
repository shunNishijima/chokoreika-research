# GAP: 受付の老人会・活動の画面と管理画面の一部をスマホの幅でも使えるようにする

[SSOT.md](./SSOT.md) と現状の差分。着手時点の `origin/main` のコミット: `8b4959f`

- 現状は `ファイル:行` で示す。390×844 で測った値は、変更前のスクリーンショット（手元のみ）による。
- 対応は次のどれか: `このPR` / `別Issue`（マージ前に Issue 化する）/ `対応しない`（理由を書く）。

| 項目 | 現状（`ファイル:行`） | あるべき姿 | 対応 |
|---|---|---|---|
| 受付の上の帯 | `app/web/src/kiosk/Kiosk.tsx:332` `px-8 text-xl`。会の名前が途中で折り返し、「読み上げ オフ」が2行になる | スマホでは日付と会の名前を2行に分け、読み上げのボタンは1行 | このPR |
| 「← 戻る」 | `app/web/src/kiosk/Kiosk.tsx:89` `text-3xl px-10 min-h-24`。「戻」「る」で折り返す | 折り返さない。スマホは高さ 64px | このPR |
| 運営の手順の見出し | `app/web/src/kiosk/Kiosk.tsx:170` `compact` は「いつの会ですか？」だけ | 全部の手順で `compact` | このPR |
| 老人会・活動のボタン | `app/web/src/kiosk/Kiosk.tsx:183`・`:203` `text-4xl`/`text-5xl`、活動は常に2列。「朝ご飯 会」「＋ 老人会の名前を入れる」が折り返す | スマホは1列・text-3xl・高さ 80px | このPR |
| 老人会の名前・活動名の入力 | `app/web/src/kiosk/Kiosk.tsx:193`・`:215` `text-5xl py-6` | スマホは text-3xl | このPR |
| ようこそ | `app/web/src/kiosk/Kiosk.tsx:396`〜`:414` `text-7xl`・`w-56`。「ようこ／そ！」と折り返し、はじめるボタンの文字も折り返す | 小さくして1画面に収める | このPR |
| 今の気持ち | `app/web/src/kiosk/Mood.tsx:670`〜`:679` 表情 120px・`w-44` が縦に5つ並び、縦 約1660px | スマホは縦1列（表情 64px の右に言葉）で 844px に収める | このPR |
| はじめて／2回目 | `app/web/src/kiosk/Kiosk.tsx:425`〜`:433` `text-5xl min-h-64 p-10` | スマホは小さく | このPR |
| はじめての方の質問の文字 | `app/web/src/kiosk/Kiosk.tsx:509`・`:510`・`:524` `style` の `clamp` の最小が 2.75rem など。選択肢5個以上は縦向きで2列になり「み／ゆ／き／会」と1文字ずつ折り返す | スマホは固定の大きさ（見出し text-3xl、選択肢 text-xl〜4xl）、6個までは1列 | このPR |
| はじめての方の質問の下のボタン | `app/web/src/kiosk/Kiosk.tsx:540`・`:541` 「← 戻る」「とばす →」が折り返す | 折り返さない | このPR |
| ID の入力 | `app/web/src/kiosk/Kiosk.tsx:569`〜`:580` 見出し `text-5xl`、キー `min-h-28` | スマホは小さく（キー 64px） | このPR |
| 受付できました・参加カード | `app/web/src/kiosk/Kiosk.tsx:604`〜`:617`、`app/web/src/kiosk/CardPreview.tsx:698`〜`:702` QR 160px・ID `text-8xl`・`px-10 gap-8` でカードが 536px になり ID が切れる | QR 80px・ID text-6xl で幅に収める | このPR |
| ありがとうございました | `app/web/src/kiosk/Kiosk.tsx:627`〜`:632` `text-6xl` など | スマホは小さく | このPR |
| 端末の登録・老人会を選ぶ・会を選ぶ（本番モード） | `app/web/src/kiosk/Kiosk.tsx:106`・`:263`〜`:297` `p-8 text-5xl` | スマホは小さく（同じ作り） | このPR |
| 管理画面のタブ | `app/web/src/admin/Admin.tsx:81`〜`:92` 1行 `h-16` に題名・タブ・デモデータのボタンが並び、タブは「ダッ」しか見えない | スマホはタブを2行目にして横スクロール | このPR |
| 期間の切り替え | `app/web/src/admin/Dashboard.tsx:266`〜`:268`、`app/web/src/admin/Report.tsx:93`〜`:95` 「直近3か／月」と折り返す | 折り返さない | このPR |
| アンケートの一覧 | `app/web/src/admin/Survey.tsx:89` 1列のときの列の幅が省略表示の題名（`truncate`）の長さで決まり、横 473px にはみ出す | 1列のときは画面の幅に収める | このPR |
| 設計ノート | `index.html:273` iPad での使い方だけ | スマホでも同じ手順で使えることを足す | このPR |
| ネコ受付 | `app/web/src/neko/` スマホ幅で問題なし | 変えない | 対応しない（問題がないため） |
| 管理画面のグラフ・表のスマホ向けの作り直し | ダッシュボード・報告書は横にはみ出さない | — | 対応しない（はみ出しがなく、範囲外） |

# TASKS: 受付の老人会・活動の画面と管理画面の一部をスマホの幅でも使えるようにする

[GAP.md](./GAP.md) の「このPR」から導いたタスク。実装順に並べ、上から進める。

- 見た目（class）だけの変更で、新しいロジックは足さないため、単体テストは足さない。既存のテスト（`activities.test.tsx`・`startEvent.test.tsx` など）が通ったままであることを確かめる。
- 画面の確認: 390×844・360×740 で横のはみ出しと折り返しを点検し（スクリーンショットを見る）、iPad（1180×820）・PC（1440×900）で変更前と同じに見えることを確かめる。
- 終わったらチェックを付けてコミットする。

- [x] **1. 受付の参加者の画面をスマホの幅に合わせる**
  - 先に書くテスト: なし（class だけの変更）
  - 実装: `app/web/src/kiosk/Kiosk.tsx`（上の帯・`BigBack`・`Center`・ようこそ・はじめて／2回目・はじめての方の質問・ID の入力・受付できました・ありがとうございました）、`app/web/src/kiosk/Mood.tsx`、`app/web/src/kiosk/CardPreview.tsx`。スマホの値を基本にして `md:` で今の値に戻す。`style` の `clamp` は `md:text-[length:clamp(...)]` に移す
  - 完了条件: 390×844・360×740 で横にはみ出さず、「← 戻る」「とばす →」「読み上げ オフ」が折り返さず、選択肢が横書きで読め、気持ちの5つの表情と参加カードが幅に収まる。`npm run typecheck`・`npm test -w web` が通る
- [x] **2. 受付の運営の手順をスマホの幅に合わせる**
  - 先に書くテスト: なし（class だけの変更）
  - 実装: `app/web/src/kiosk/Kiosk.tsx` の `StartEvent`（全部の手順で `compact`、老人会・活動のボタン、入力欄）、`DeviceSetup`・`ClubPicker`・`EventPicker`
  - 完了条件: 390×844 で老人会・活動のボタンの文字が折り返さず、横にはみ出さない。`npm test -w web` が通る
- [x] **3. 管理画面のタブと期間の切り替えをスマホの幅に合わせる**
  - 先に書くテスト: なし（class だけの変更）
  - 実装: `app/web/src/admin/Admin.tsx`（タブを2行目にして横スクロール）、`app/web/src/admin/Dashboard.tsx` の `Seg`、`app/web/src/admin/Report.tsx` の期間のボタン
  - 完了条件: 390×844 でタブが全部押せ、期間のボタンの文字が折り返さない
- [x] **4. アンケートの一覧をスマホの幅に収める**
  - 先に書くテスト: なし（class だけの変更）
  - 実装: `app/web/src/admin/Survey.tsx` の一覧と編集欄の grid を、スマホ（768px 未満）では `max-md:grid-cols-1` にする
  - 完了条件: 390×844 で `/admin/survey` が横にはみ出さない
- [x] **5. 設計ノートと全体の確認**
  - 先に書くテスト: なし
  - 実装: `index.html` の受付の使い方にスマホでも使えることを足す。`app/` で `npm run typecheck`・`npm test`・`npm run build`
  - 完了条件: すべて通り、iPad・PC の見た目が変更前と同じで、PR の `check` が通る

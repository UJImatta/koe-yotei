# 声の予定 仕様

ボタンを押して話すと、Googleカレンダーに予定が入る。使えるのは持ち主だけ。

## 構成

- `docs/`: 画面。GitHub Pages で配る静的ファイル。
- `gas/`: Apps Script。`Core.js` は Google のサービスを呼ばない純粋な関数だけ。`Main.js` は受け口。
- `test/gold.json`: 日時の正解50個。最初に固定し、変えない。

どの端末でも、録音した音声を Apps Script に送る。Gemini が文字起こしをし、別の呼び出しでその文字から予定を抜き出す。
1回で両方をさせると、日付の解釈と聞き取りがどちらも甘くなったため、分けている。
ブラウザの音声認識は使わない。iPhone のホーム画面のアプリで動かない報告があるため。

## 守ること

- 権限は `calendar.app.created` と `script.external_request` の2つだけ。前者は、このツールが作ったカレンダーとその中の予定にしか届かない。
- 予定を読む処理(list, get)を書かない。
- 鍵、話した内容、予定の中身を、ログにもリポジトリにも出さない。
- Apps Script の URL もリポジトリに書かない。

## 予定の形

`{title, start, end, allDay}`

- 時刻あり: `start` と `end` は `YYYY-MM-DDTHH:MM`(日本時間)。
- 終日: `start` と `end` は `YYYY-MM-DD`。`end` は最後の日を含む。

## 日時の決まり

- 週は月曜に始まる。「来週の日曜」は次の月曜から始まる週の日曜。曜日だけなら、次に来るその曜日。
- 終わりを言わなければ1時間。時刻を言わなければ終日。
- 午前・午後を言わない1時から6時は午後、7時から12時はそのまま。今日の予定でその時刻を過ぎていて、12時間後がまだ先なら12時間後。
- 「朝」「夕方」「夜」「今夜」などが付けば、それに合わせる。時刻の数字がなければ、朝は9時、昼は12時、夕方は17時、夜は19時。
- 日だけなら、次に来るその日。月日が過ぎていれば翌年。
- 言い直しは最後に言ったほうを使う。やめた予定は入れない。

## 通信

`POST <Apps Script の URL>`。`Content-Type: text/plain`、本文は JSON。

| action | 送るもの | 返るもの |
|---|---|---|
| `setup` | `key`, `gemini` | `{ok:true}`。Gemini の鍵を保存する |
| `add` | `key`, `requestId`(16進32文字), `audio:{mime,data}` か `text` | `{ok:true, transcript, events:[{id,title,start,end,allDay}]}` |
| `undo` | `key`, `id` | `{ok:true}`。もう無い予定でも `ok` |

失敗は `{ok:false, error}`。`error` は `auth`, `not_ready`, `bad_request`, `no_event`, `quota`, `upstream`, `calendar` のどれか。

- 予定の id は `koe` + requestId + 番号2桁。同じ requestId を送り直しても予定は増えない。
- `undo` はこの形の id しか受け付けない。

## 持ち主の確認

どの action も、`key` の SHA-256 が `gas/Owner.js` の `OWNER_KEY_HASH` と合わなければ `auth` で断る。
`gas/Owner.js` は `tools/owner.mjs` が作り、リポジトリには入れない。鍵そのものは Apps Script にも置かない。

## 端末の登録

登録リンクは `https://<Pages>/#<デプロイID>.<key>`。画面はこれを URL から消し、確認のボタンが押されたら端末に保存する。
iPhone のホーム画面のアプリは Safari と保存場所が別なので、同じリンクを貼り付ける欄も用意する。

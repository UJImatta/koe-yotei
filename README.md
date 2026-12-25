<img src="docs/icons/icon.svg" width="64" height="64" alt="">

# 声の予定

ボタンを押して話すと、Googleカレンダーに予定が入る自分専用ツールです。チラシや予約票の写真、ほかのアプリから共有した画像と文章からも入れられます。スマホでもPCでも同じ画面を使います。

画面: https://ujimatta.github.io/koe-yotei/ (登録リンクを持つ端末だけが使えます)

## 仕組み

1. 画面が声を録音し、持ち主の Apps Script に送ります。
2. Apps Script が Gemini に渡し、文字起こしと予定の抜き出しをします。
3. 専用のカレンダー「声の予定」に予定を入れます。

写真は、撮るか、保存済みの画像を選びます。

1. 画面が写真を縮めて描き直し、撮った場所などの情報を落としてから送ります。このツールは写真をどこにも保存しません。
2. Gemini が印刷の日付と時刻を写し、年や午前・午後はプログラムが決めます。
3. 読み取った予定を一覧に出します。読めなかったところは空のまま赤く出します。
4. 直したり外したりして「入れる」を押すと、まとめてカレンダーに入ります。押すまでは何も入りません。

Android では、ホーム画面に追加すると、ほかのアプリの「共有」から画像と文章を送れます。送ったものも、同じ一覧で確かめてから入れます。

Gemini は無料枠を使います。[無料枠の規約](https://ai.google.dev/gemini-api/terms)では、送った内容が Google の製品の改善に使われ、人が読むこともあります。氏名、番号、病気のことなどは、隠して撮ってください。

ツールの権限は、自分で作ったカレンダーにしか届きません。ほかの予定は読むことも変えることもできません。
日時の決まりと通信の形は [SPEC.md](SPEC.md) にあります。

## 試験

```
npm install
npm test                                  # 鍵なしで動く
node tools/eval.mjs gold                  # 50の例文を文字で解かせる(.env に GEMINI_API_KEY)
node tools/eval.mjs gold --audio <folder>  # <番号>.wav を音声で解かせる
node tools/photos/eval.mjs gold           # 架空の写真30枚を読ませる
node tools/photos/eval.mjs hidden         # 一部が隠れた8枚で、推測で埋めないかを見る
node tools/photos/eval.mjs share          # 共有される画面と文章18件を読ませる
node tools/photos/eval.mjs gold --shared  # 架空の写真30枚を、共有されたものとして読ませる
node tools/photos/make.mjs [番号...]      # 架空の紙から写真を作り直す(Chrome を使う)
```

同じ問いには、`test/.eval-cache/` に取ってある前の答えを使います。測り直すときは、このフォルダを空にしてください。

正解の `test/gold.json` は、読み取りを作る前の最初のコミットで固定しました。結果は `test/results-*.json` にあります。
写真の正解 `test/photos/gold.json` と `hidden.json`、共有の正解 `share.json` も、同じように先に固定しました。指示文の調整には `dev.json` と `share-dev.json` だけを使います。紙、画面、会話はすべて架空です。

## 用意のしかた

1. https://script.google.com/home/usersettings で Google Apps Script API をオンにし、`npx @google/clasp login` を実行する。
2. `node tools/owner.mjs key` で持ち主の鍵を作る。
3. `npx @google/clasp create-script --type standalone --title 声の予定 --rootDir gas` のあと `git checkout gas/appsscript.json`、`npx @google/clasp push --force`、`npx @google/clasp create-deployment`。
4. Apps Script のエディタで `authorize` を1回実行し、許可する。
5. `node tools/owner.mjs connect <デプロイID>` のあと、`private/register.html` から端末を登録する。

コードを直したら、`npx @google/clasp push --force` のあと `npx @google/clasp update-deployment <デプロイID>` を実行します。デプロイIDを変えなければ、登録済みの端末はそのまま使えます。画面より先に行います。

端末をなくしたら、2、`clasp push --force`、`clasp update-deployment <デプロイID>`、5 をやり直すと、前の鍵は使えなくなります。

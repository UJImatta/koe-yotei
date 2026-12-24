<img src="docs/icons/icon.svg" width="64" height="64" alt="">

# 声の予定

ボタンを押して話すと、Googleカレンダーに予定が入る自分専用ツールです。スマホでもPCでも同じ画面を使います。

画面: https://ujimatta.github.io/koe-yotei/ (登録リンクを持つ端末だけが使えます)

## 仕組み

1. 画面が声を録音し、持ち主の Apps Script に送ります。
2. Apps Script が Gemini に渡し、文字起こしと予定の抜き出しをします。
3. 専用のカレンダー「声の予定」に予定を入れます。

ツールの権限は、自分で作ったカレンダーにしか届きません。ほかの予定は読むことも変えることもできません。
日時の決まりと通信の形は [SPEC.md](SPEC.md) にあります。

## 試験

```
npm install
npm test                                  # 鍵なしで動く
node tools/eval.mjs gold                  # 50の例文を文字で解かせる(.env に GEMINI_API_KEY)
node tools/eval.mjs gold --audio <folder>  # <番号>.wav を音声で解かせる
```

正解の `test/gold.json` は、読み取りを作る前の最初のコミットで固定しました。結果は `test/results-*.json` にあります。

## 用意のしかた

1. https://script.google.com/home/usersettings で Google Apps Script API をオンにし、`npx @google/clasp login` を実行する。
2. `node tools/owner.mjs key` で持ち主の鍵を作る。
3. `npx @google/clasp create-script --type standalone --title 声の予定 --rootDir gas` のあと `git checkout gas/appsscript.json`、`npx @google/clasp push --force`、`npx @google/clasp create-deployment`。
4. Apps Script のエディタで `authorize` を1回実行し、許可する。
5. `node tools/owner.mjs connect <デプロイID>` のあと、`private/register.html` から端末を登録する。

端末をなくしたら、2、`clasp push --force`、`clasp update-deployment <デプロイID>`、5 をやり直すと、前の鍵は使えなくなります。

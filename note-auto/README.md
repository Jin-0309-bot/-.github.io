# note 記事の自動投稿

`articles/` の記事を番号の小さい順に、1日2本（朝7時台・夜20時台）note に投稿します。

## 最初の準備（1回だけ）
1. GitHub のリポジトリの Settings → Secrets and variables → Actions → **Secrets** に追加
   - `NOTE_EMAIL`：note のログインに使うメールアドレス
   - `NOTE_PASSWORD`：note のパスワード
2. Actions → 「note 記事の自動投稿」→ Run workflow を **mode = draft** で実行（お試し。公開の手前で止まり、noteの下書きに残ります）
3. うまくいったら、同じ画面の **Variables** に `NOTE_MODE` = `publish` を追加 → 毎日自動で投稿が始まります

止めたいときは `NOTE_MODE` を消すか `off` にします。

## 記事を足すとき
`articles/73.md` のように次の番号で追加します。書き方は今あるファイルと同じです。
- `price: 0` は無料、`price: 100` は有料
- 有料記事は、有料にしたい部分の直前に `<!-- ここから有料 -->` の行を入れる
- 見出しは `## 見出し`
- URLだけの行は、押せるリンクになります
- `hold: true` を付けた記事は投稿されません（56・63・64・67 は制度の内容を確認してから、74 は招待リンクと条件を入れてから外してください）

## 記録
投稿した記事は `posted.txt` に自動で書き込まれます。失敗したときは、Actions の実行結果の「note-shots」に途中の画面が保存されています（3日で消えます）。

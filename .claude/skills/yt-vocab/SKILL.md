---
name: yt-vocab
description: YouTube動画のURL（または貼り付けた字幕）から、覚えるべき英単語（動詞・形容詞・副詞、基本語と名詞を除く）を原型・イギリス英語で抽出し、カタカナ読み・日本語の意味つきの表とCSV、フラッシュカードを作る。「/yt-vocab <URL>」やYouTubeのURLを送って単語帳を作ってと言われたときに使う。
---

# YouTube 単語帳（yt-vocab）

入力: YouTube の URL（`$ARGUMENTS`）。字幕テキストが直接貼られた場合はそれを使う。
出力: `単語 / 読み / 品詞 / 日本語の意味` の CSV と表、フラッシュカード（Artifact）。説明ドキュメントは作らない。

`SKILL_DIR` = このファイルがあるディレクトリ。`OUT` = スクラッチパッド（なければ作業ディレクトリ）の `yt-vocab/<動画ID>/`。

## 手順

1. **準備**（未インストール時のみ）
   `pip install -q spacy yt-dlp && python3 -m spacy download en_core_web_sm`

2. **字幕取得**
   `bash $SKILL_DIR/scripts/fetch_subs.sh "<URL>" "$OUT"`
   - 失敗したら（ネットワーク拒否・ボット判定など）回避策は試さず、ユーザーに
     「YouTubeの概要欄 →『文字起こしを表示』で全文をコピーして貼ってください」と頼んで止まる。
   - 貼られた字幕は `$OUT/transcript.txt` に保存する。

3. **字幕の修正**（`$OUT/transcript.txt` を読み、直したものを `$OUT/transcript_fixed.txt` に保存）
   - 自動字幕の誤認識を文脈から正しい語に直す（地名・人名・商品名、同音の誤り break→brake など）。
     確信が持てない箇所は直さず、最後に報告する。
   - 字幕のランダムな大文字を普通の小文字に戻す。
   - アメリカ英語をイギリス英語にする：つづり（travelling, favourite, flavour, -ise など）と
     語彙（rental car→hire car, movie→film, sweater→jumper, backyard→back garden など）。

4. **原型化・候補抽出**
   `python3 $SKILL_DIR/scripts/lemmatize.py $OUT/transcript_fixed.txt $OUT/candidates.json`
   - 機能語・数詞・間投詞・固有名詞・`basic_words.txt` の基本語（中学レベル）は自動で除外される。

5. **選別と意味づけ**（`candidates.json` を見て Claude が判断し、`$OUT/vocab.json` を書く）
   - 名詞は除く。ただし動画内で動詞として使われている語（例: canyoning, suited up, tripping）は動詞として残す。
   - spaCy の誤った原型（glaci, multipli など）や誤品詞は直す。基本語が残っていたら除く。
     動画でしか使わない造語・商品名由来の語（photoshop など）も除く。
   - 品詞は 動 / 形 / 副（複数なら「副/接」のように）。
   - 意味は**動画での使われ方**に合わせた日本語。熟語・決まり文句は括弧で添える
     （例: `pass`→「通る（pass out＝意識を失う、寝落ちする）」）。
   - 読みは**イギリス英語寄りのだいたいのカタカナ**（例: either→アイザー、pass→パース、dive→ダイヴ）。
   - 形式: `[{"word":"lie","kana":"ライ","pos":"動","meaning":"横たわる（過去形 lay）"}, ...]`

6. **出力**
   `python3 $SKILL_DIR/scripts/build.py $OUT/vocab.json $OUT --title "<動画の内容を表す短い名前>単語カード" --key yt-vocab-<動画ID>`
   → `vocab_ja.csv`・`vocab_ja.md`・`cards.html`。
   - CSV をユーザーに送る（SendUserFile が使えればそれで）。チャットには表（`vocab_ja.md` の中身）を出す。
   - `cards.html` を Artifact ツールで公開する（quickstart・デザイン検討は不要。テンプレートは完成品）。
     初回は `icon: "cards"`、`description` は「<動画の内容>から抜き出した<N>語の英単語フラッシュカード（カタカナ読み・日本語の意味つき）。」
     Artifact ツールがない環境では `cards.html` をファイルとして渡す。

7. **報告**（短く）: 語数、カードのリンク、直した誤認識の一覧、直さなかった不明箇所、イギリス英語に変えた語。

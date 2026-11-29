"""Usage: python3 build.py <vocab.json> <out_dir> [--title "カード名"] [--key storage-key]
vocab.json: [{"word":"...","kana":"カタカナ","pos":"動","meaning":"..."}, ...]
Writes vocab_ja.csv (UTF-8 BOM), vocab_ja.md (table) and cards.html (flashcards)."""
import sys,json,csv,os,argparse
ap=argparse.ArgumentParser();ap.add_argument('vocab');ap.add_argument('out')
ap.add_argument('--title',default='単語カード');ap.add_argument('--key',default='yt-vocab-known')
a=ap.parse_args()
items=sorted(json.load(open(a.vocab,encoding='utf-8')),key=lambda x:x['word'].lower())
os.makedirs(a.out,exist_ok=True)
with open(os.path.join(a.out,'vocab_ja.csv'),'w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['単語','読み','品詞','日本語の意味'])
    for i in items: w.writerow([i['word'],i.get('kana',''),i['pos'],i['meaning']])
with open(os.path.join(a.out,'vocab_ja.md'),'w',encoding='utf-8') as f:
    f.write('| 単語 | 読み | 品詞 | 日本語の意味 |\n|---|---|---|---|\n')
    for i in items: f.write(f"| {i['word']} | {i.get('kana','')} | {i['pos']} | {i['meaning'].replace('|','／')} |\n")
esc=lambda s:s.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
tpl=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','cards_template.html'),encoding='utf-8').read()
data=json.dumps([[i['word'],i.get('kana',''),i['pos'],i['meaning']] for i in items],ensure_ascii=False).replace('</','<\\/')
html=(tpl.replace('__TITLE__',esc(a.title)).replace('__COUNT__',str(len(items)))
      .replace('__KEY__',''.join(c for c in a.key if c.isalnum() or c in '-_')).replace('__DATA__',data))
open(os.path.join(a.out,'cards.html'),'w',encoding='utf-8').write(html)
print(len(items),'words ->',a.out,'(vocab_ja.csv, vocab_ja.md, cards.html)')

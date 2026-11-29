"""Usage: python3 build.py <vocab.json> <out_dir>
vocab.json: [{"word":"...","pos":"動","meaning":"..."}, ...]
Writes <out_dir>/vocab_ja.csv (UTF-8 BOM, Excel-friendly) and vocab_ja.md (table)."""
import sys,json,csv,os
items=sorted(json.load(open(sys.argv[1],encoding='utf-8')),key=lambda x:x['word'].lower())
out=sys.argv[2]; os.makedirs(out,exist_ok=True)
with open(os.path.join(out,'vocab_ja.csv'),'w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['単語','品詞','日本語の意味'])
    for i in items: w.writerow([i['word'],i['pos'],i['meaning']])
with open(os.path.join(out,'vocab_ja.md'),'w',encoding='utf-8') as f:
    f.write('| 単語 | 品詞 | 日本語の意味 |\n|---|---|---|\n')
    for i in items: f.write(f"| {i['word']} | {i['pos']} | {i['meaning'].replace('|','／')} |\n")
print(len(items),'words ->',out)

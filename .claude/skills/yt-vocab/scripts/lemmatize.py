"""Usage: python3 lemmatize.py <transcript.txt> <candidates.json>
Strips timestamps/[Music], lemmatizes with spaCy, drops function words,
numbers, interjections, proper nouns and basic words (basic_words.txt),
and writes candidate lemmas with POS and one example each."""
import re,sys,json,os,collections,spacy
src,dst=sys.argv[1],sys.argv[2]
here=os.path.dirname(os.path.abspath(__file__))
basic={w.strip().lower() for w in open(os.path.join(here,'..','basic_words.txt')) for w in w.split() if w.strip()}
lines=[re.sub(r'\[[^\]]*\]','',re.sub(r'^\s*\d+:\d+(:\d+)?\s*','',l)).strip() for l in open(src,encoding='utf-8')]
text=' '.join(l for l in lines if l).lower()
nlp=spacy.load('en_core_web_sm'); doc=nlp(text)
SKIP={'DET','PRON','ADP','CCONJ','SCONJ','AUX','PART','NUM','INTJ','PUNCT','SYM','X','SPACE','PROPN'}
pos=collections.defaultdict(collections.Counter); forms=collections.defaultdict(set); ex={}
for t in doc:
    if not re.fullmatch(r"[a-z][a-z'\-]*",t.text) or t.pos_ in SKIP: continue
    lem=t.lemma_.lower()
    if lem in basic or len(lem)<3: continue
    pos[lem][t.pos_]+=1; forms[lem].add(t.text)
    if lem not in ex:
        s=doc[max(t.i-6,0):t.i+7].text; ex[lem]=s
out=[{'lemma':l,'pos':dict(pos[l]),'forms':sorted(forms[l]),'example':ex[l]} for l in sorted(pos)]
json.dump(out,open(dst,'w'),ensure_ascii=False,indent=1)
print(len(out),'candidates ->',dst)

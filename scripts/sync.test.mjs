import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changes, combine } from '../android/sync.js'
import { alignSubtitles, speechIntervals, adjacentCue } from '../android/subtitleSync.js'
import { cleanSubtitle, correctCaption, phrases } from '../android/japaneseCaption.js'
import { grammarExamples } from '../android/grammar.js'
import { listeningQueue, suggestions, termScanner } from '../android/studyQueue.js'
import { knowledge } from '../android/sentenceIndex.js'
import {originalMatches,profile,recommend} from '../android/immersion.js'

test('matches split speech in the right edition and rejects timing gaps',()=>{
  const cues=[{body:'海が',s:1,e:2},{body:'見える！',s:2,e:4},{body:'海が見える',s:12,e:14}]
  const ex={sentence:'海が見える。',pos:12}
  assert.deepEqual(originalMatches(cues,ex,true).map(m=>[m.first,m.last,m.exact]),[[2,2,true],[0,1,true]])
  assert.equal(originalMatches([cues[0],undefined,cues[1]],ex,false).length,0)
  assert.equal(originalMatches([cues[0],{...cues[1],s:7,e:9}],ex,true).length,0)
  assert.equal(originalMatches([{...cues[0],body:'星の光が今も見えるよ'}],{sentence:'星の光が今も見えるね',pos:0},true)[0].exact,false)
  assert.deepEqual(originalMatches([{...cues[0],body:'森が'}],{sentence:'海が',pos:0},true),[])
})

test('counts occurrences and distinct terms separately and accounts for subtitle density',()=>{
  const index=knowledge([{term:'猫',known:true},{term:'海',known:false}])
  const sample={total:12,readable:10,characters:100,timed:true,comic:false}
  const lines=['猫','猫','猫','海','海']
  const slow=profile(lines,{...sample,span:60},index)
  const fast=profile(lines,{...sample,span:20},index)
  assert.equal(slow.rate,.6)
  assert.deepEqual(slow.missing,[['海',2]])
  assert.equal(fast.density,300)
  assert.equal(slow.analyzed,5)
  assert.deepEqual(recommend([{profile:slow},{profile:fast}]),{})
  const enough=Array(10).fill(['猫','海','空']).flat()
  const full=span=>profile(enough,{...sample,span},index)
  const {now,next}=recommend([{id:1,profile:full(20)},{id:2,profile:full(60)},{id:3,profile:null}])
  assert.equal(now.id,2)
  assert.equal(next.id,1)
  assert.equal(recommend([{profile:slow},{profile:slow}]).next,undefined)
  assert.equal(profile(['。'],{...sample,span:0},index),null)
})
import { alreadyAttached, checkDictation, pauseLength, reinforcement } from '../android/practice.js'

test('ditado confere a ocorrência correta, aceita kana e preserva o restante da frase',()=>{
  const ex={sentence:'海です。',target:'海',offset16:0}
  const card={term:'海',reading:'うみ'}
  for(const text of ['海です','うみです','ｳﾐ　デス！'])
    assert.equal(checkDictation(ex,card,text).edits,0)
  const result=checkDictation(ex,card,'海す')
  assert.equal(result.edits,1)
  assert.deepEqual(result.parts.filter(p=>p.wrong),[{expected:'で',answer:'',wrong:true}])
  assert.equal(checkDictation(ex,card,'海でです').edits,1)
  assert.equal(checkDictation(ex,card,'海デシ').edits,1)
  assert.equal(checkDictation(ex,card,'。'),null)
  assert.equal(checkDictation(ex,card,'海'.repeat(401)),null)
  const pair={...ex,sentence:'海と海',offset16:2}
  assert.ok(checkDictation(pair,card,'うみと海').edits>0)
  assert.equal(checkDictation(pair,card,'海とうみ').edits,0)
})

test('pausa de repetição acompanha a duração efetiva e limita extremos',()=>{
  assert.equal(pauseLength(4,.8),5)
  assert.equal(pauseLength(600,1),30)
  assert.equal(pauseLength(.1,1),1)
  assert.equal(pauseLength(NaN,1),2)
})

test('reforço respeita sub-baralhos, suspensão, última nota e exemplos já salvos',()=>{
  const card={id:'1',kind:'term',term:'海',reading:'うみ',deck:'日本語::練習'}
  const cards=[card,{...card,id:'2'},{...card,id:'3',suspended:1},{...card,id:'4'}]
  const reviews=cards.map(c=>({card:c.id,grade:c.id==='2'?2:1,stamp:10}))
  reviews.unshift({card:'4',grade:3,stamp:11})
  assert.deepEqual(reinforcement(cards,reviews).map(r=>r.card.id),['1'])
  assert.deepEqual(reinforcement(cards,reviews,'日本語',true).map(r=>r.card.id),['1','2'])
  assert.deepEqual(reinforcement(cards,reviews,'日本',true),[])
  const ex={card:'1',sentence:'海です。',work:'a',pos:1}
  assert.equal(alreadyAttached([ex],'1','a',ex.sentence,1.00005),true)
  assert.equal(alreadyAttached([ex],'1','b',ex.sentence,1),false)
  assert.equal(alreadyAttached([ex],'2','a',ex.sentence,1),false)
})

test('o filtro de gramática considera variantes e ignora cartões excluídos e frases separadas',()=>{
  const items=[{term:'てしまう / 〜ちゃう',id:'done'},{term:'しか〜ない',id:'only'}]
  const examples=['寝ちゃった。','猫しか','いない。'].map(sentence=>({sentence,card:'ok'}))
  examples.push({sentence:'猫しかいない。',card:'trash'})
  const result=grammarExamples(items,examples,[{id:'ok'}])
  assert.equal(result.size,1)
  assert.equal(result.get('done')[0].surface,'ちゃった')
})

test('filtra a fila de escuta pela última resposta, pelo baralho e pela gravação da frase',()=>{
  const cards=['a','b','c'].map(id=>({id,deck:'日本語::例'}))
  const clips=cards.map(c=>({card:c.id,sentence:'空。',voice:c.id==='c'?'':'audio'}))
  const reviews=[{card:'a',grade:3,stamp:2},{card:'a',grade:1,stamp:1},{card:'b',grade:1,stamp:2}]
  assert.deepEqual(listeningQueue(cards,clips,reviews,'日本語',true).map(x=>x.card.id),['b'])
  assert.equal(listeningQueue(cards,clips,reviews,'日本').length,0)
})

test('sugere uma flexão na posição original sem incluir trechos posteriores ao progresso',()=>{
  const words=[{term:'歩く',reading:'あるく',level:'N5'}]
  const scan=termScanner(words), lines=['🌊歩きました。','歩いた。'], places=[]
  lines.forEach((s,line)=>scan(s,p=>places.push({...p,line})))
  const list=suggestions([{...words[0],kind:'term',state:'Sem cartão',places}],lines,0,'N5',knowledge(words))
  assert.equal(list[0].best.at,2)
  assert.equal(list[0].best.surface,'歩きました')
  assert.equal(list[0].count,1)
})

test('aligns subtitles with a second track or the detected speech and skips gaps',async()=>{
  const rows=Array.from({length:140},(_,i)=>{
    const start=8+i*6+(i*i%19)/6
    return [start,start+0.7+(i*13%23)/10]
  })
  const ref=rows.map(([s,e])=>[s*24/25-3,e*24/25-3])
  const mapped=await alignSubtitles(rows,ref)
  assert.equal(mapped.rate,24/25)
  assert.ok(Math.abs(mapped.offset+3)<0.05)
  const levels=Array(25*870).fill(10)
  for(const [s,e] of rows)levels.fill(65,Math.round((s+4)*25),Math.round((e+4)*25))
  assert.ok(Math.abs((await alignSubtitles(rows,speechIntervals(levels))).offset-4)<0.05)
  await assert.rejects(alignSubtitles(rows,[]))
  assert.equal(adjacentCue([{s:1,e:2},undefined,{s:5,e:6}],3,-1),0)
  assert.equal(adjacentCue([{s:1,e:2},undefined,{s:5,e:6}],3,1),2)
})
test('keeps the highlighted occurrence when repairing a Japanese sentence',()=>{
  const old='）𠮷田の機会と 機会を\n増やす。'
  const fix=correctCaption(old,'機会',old.lastIndexOf('機会'))
  assert.equal(fix.offset16,'𠮷田の機会と'.length)
  assert.equal(phrases(fix.sentence).join(''),'𠮷田の機会と機会を増やす。')
})

const blank = () => ({works:[], cards:[], examples:[], reviews:[], review_examples:[]})
const one = { id:'c', deck:'A', term:'本', reading:'ほん', definition:'livro', kind:'term', source:'A', suspended:0 }
const version = (body,clock) => ({body,clock})
const peer = (body,clock) => ({ cards:{c:version(body,clock)} })

test('An empty installation has no cards, examples or titles added for it', () => {
  const result = combine(blank(),blank(),[])
  assert.deepEqual(result, {cards:[], examples:[], reviews:[], suspended:new Set()})
  assert.deepEqual(changes(blank(),[]), {works:[], cards:[], examples:[], reviews:[]})
})
test('Publish only referenced titles and card data, without file paths or media', () => {
  const log = blank()
  log.cards.push({...one,word_audio:'private.mp3',exampleOrder:'["e"]'})
  log.examples.push({id:'e',card:'c',work:'w',sentence:'本',target:'本',offset16:0,pos:0,image:'private.jpg'})
  log.reviews.push({id:'r',card:'c',stamp:100,grade:3,duration:250})
  log.review_examples.push({review:'r',example:'e'})
  const doc = changes(log,[{id:'w',title:'A',kind:'Novel',path:'private.epub'},{id:'unused'}])
  assert.deepEqual(doc.works,[{id:'w',title:'A',kind:'Novel'}])
  assert.equal(doc.reviews[0].example,'e')
  assert.equal(doc.cards[0].exampleOrder,'["e"]')
  assert.equal(JSON.stringify(doc).includes('private'),false)
})
test('Newer desktop revisions win in either order without dropping local recordings', () => {
  const old = peer(one,{d:1})
  const recent = peer({...one,definition:'revisto',suspended:1,exampleOrder:'["e2","e"]'},{d:2})
  const db = blank()
  db.cards.push({...one,word_audio:'media/a.mp3'})
  for (const peers of [[old,recent],[recent,old],[recent,recent]]) {
    const result = combine(db,blank(),peers)
    assert.equal(result.cards.length,1)
    assert.equal(result.cards[0].definition,'revisto')
    assert.equal(result.cards[0].exampleOrder,'["e2","e"]')
    assert.equal(result.cards[0].word_audio,'media/a.mp3')
    assert.ok(result.suspended.has('c'))
  }
  assert.equal(db.cards[0].definition,one.definition)
})
test('Windows e Android preservam o vencimento, os anexos e os dois votos simultâneos',()=>{
  const db=blank(), log=blank()
  db.cards.push({...one,labels:'idiomas',word_audio:'media/本.mp3',last_review:1,reps:1,due:400})
  db.reviews.push({id:'old',stamp:1,card:'c',grade:2,due:400})
  const stamp=Date.parse('2026-01-20T23:59:59.123-03:00')
  const android={id:'b',card:'c',grade:1,stamp,policy:'android-fsrs6-v1',due:stamp+900000,
    stability:.5,difficulty:5.3,interval:0,fast:0}
  const windows={id:'a',card:'c',grade:4,stamp,policy:'windows-fsrs7-v1',due:stamp+86400000,
    stability:5,difficulty:2,fast:3}
  log.reviews=[android]
  const outgoing=changes(log,[])
  assert.equal(outgoing.reviews[0].policy,android.policy)
  const remote={reviews:[windows,...db.reviews]}
  for(const peers of [[remote,outgoing,remote],[outgoing,remote,outgoing]]){
    const {cards:[c],reviews}=combine(db,log,peers)
    assert.equal(c.reps,3)
    assert.equal(reviews.length,3)
    assert.equal(c.due,android.due)
    assert.equal(c.policy,android.policy)
    assert.equal(c.word_audio,'media/本.mp3')
    assert.equal(c.labels,'idiomas')
  }
  assert.equal(combine(db,blank(),[remote,remote,remote]).cards[0].due,windows.due)
})
test('Only later votes change the due date, malformed and unreferenced rows are ignored', () => {
  const db = blank()
  db.cards.push({...one,due:150,last_review:100})
  const log = blank()
  const doc = { examples:{e:version({id:'e',card:'other'}, {m:1})},
    reviews:[{card:'c',grade:1,stamp:99},{card:'c',grade:9,stamp:400}] }
  assert.equal(combine(db,log,[doc]).cards[0].due,150)
  doc.reviews.push({card:'c',grade:3,stamp:101})
  assert.equal(combine(db,log,[doc]).cards[0].due,101+172800000)
  log.reviews.push({card:'c',grade:1,stamp:105,due:60105})
  const result = combine(db,log,[doc])
  assert.equal(result.cards[0].due,60105)
  assert.equal(result.examples.length,0)
})

test('removes speaker labels, retains inner furigana and the selected offset',()=>{
  const src='（砂藤(さとう)） だー！動くな死ぬって！ （峰田（みねた）） やだもう！ （峰田） こいつ動く！'
  const clean=cleanSubtitle(src)
  assert.equal(clean.includes('峰田'),false)
  assert.equal(clean.includes('砂藤'),false)
  assert.equal(correctCaption(src,'動く',src.lastIndexOf('動く')).offset16,clean.lastIndexOf('動く'))
  assert.equal(cleanSubtitle('昨日は東京（とうきょう）へ行った。'),'昨日は東京（とうきょう）へ行った。')
})

import {occurrence} from '../android/sentenceIndex.js'
import {profileAsync} from '../android/immersion.js'
test('the full local vocabulary sample is position independent and recalculates mastery',async()=>{
  const k=knowledge([{term:'猫',known:true},{term:'犬',known:false}])
  const stats={characters:36000,readable:600,total:600}
  for(const line of ['猫。'.repeat(15)+'犬。'.repeat(15),'犬。'.repeat(15)+'猫。'.repeat(15)]){
    const lines=Array(600).fill(line)
    const p=profile(lines,stats,k)
    assert.equal(p.rate,.5)
    assert.equal(p.fraction,1)
    assert.equal(p.analyzed,36000)
    assert.equal(profile(lines,stats,knowledge([{term:'猫',known:true},{term:'犬',known:true}])).rate,1)
    assert.equal(await profileAsync(lines,stats,k,()=>false),null)
  }
  const large=profile(['猫。'.repeat(36000)+'犬。'.repeat(36000)],{...stats,characters:144000},k)
  assert.equal(large.rate,.5)
  assert.equal(large.fraction,.5)
  assert.equal(large.analyzed,72000)
  assert.equal(profile(['😸海'],{characters:2},k).analyzed,2)
})

test('shared lexemes keep original offsets and compound boundaries with or without ICU',()=>{
  const native=Intl.Segmenter
  try {
    for(const seg of [native,undefined]){
      Intl.Segmenter=seg
      const words=['私','明日','帰る','読む','食べる','先生','生','将来','夢'].map(term=>({term,known:true}))
      const k=knowledge(words)
      const out=[]
      k.scan('🌊私は明日帰ります。読めなかった。食べさせられた。先生。将来の夢。',x=>out.push(x))
      assert.deepEqual(out.map(x=>x.lemma),['私','明日','帰る','読む','食べる','先生','将来','夢'])
      assert.deepEqual([out[0].at,out[0].end],[2,3])
      assert.equal(occurrence('先生','生'),undefined)
      assert.deepEqual(occurrence('先生','生','kanji'),{surface:'生',at:1})
      assert.equal(occurrence('将来の夢','将来').at,0)
      assert.equal(occurrence('読めなかった','読む').surface,'読めなかった')
      assert.equal(occurrence('食べさせられた','食べる').surface,'食べさせられた')
    }
  } finally {Intl.Segmenter=native}
})

test('speech recovery flags meaning changes without discarding manual choices',()=>{
  const match=(sentence,body)=>originalMatches([{body,s:4,e:7}],{sentence,pos:4},true)[0]
  assert.match(match('明日の朝は駅の前で待ってください','明日の朝は駅の前で待たないでください').warning,/negação/)
  assert.match(match('待ってください','待たないでください').warning,/negação/)
  assert.match(match('今日の支払いは1.5万円になります','今日の支払いは15万円になります').warning,/número/)
  assert.match(match('明日の朝は田中さんと駅の前で待ってください','明日の朝は山田さんと駅の前で待ってください').warning,/nome/)
  assert.equal(match('海が見えた。','海が見えた！').type,'equivalent')
  assert.equal(match('海が見えた。','海が見えた。').type,'exact')
})
test('study picks use distributed visible occurrences and exclude spoilers',()=>{
  const k=knowledge([{term:'猫',known:true},{term:'犬'}])
  const rows=[...Array(16).fill('犬と空'),'猫と空',...Array(900).fill('犬と空'),'猫と空']
  const hit={term:'空',reading:'そら',level:'N5',kind:'term',state:'Sem cartão',
    places:rows.map((_,line)=>({line,at:2,surface:'空'}))}
  const pick=n=>suggestions([hit],rows,n,'N5',k)[0]
  assert.equal(pick(16).best.line,16)
  assert.equal(pick(15).best.plusOne,false)
  assert.equal(pick(15).places.length,16)
  assert.equal(pick(rows.length-1).best.line,rows.length-1)
  assert.ok(pick(16).best.reason)
})

import {draftAt, following, mergeBubbles, preferred, samples, bubbleIssue} from '../android/preparation.js'
const episode=(part,season=1,edition='BD')=>({kind:'Vídeo',id:season+'-'+part,title:'物語 第'+season+'期 第'+part+'話',edition,path:'local'})
test('same edition and season, no silent jump over a missing episode',()=>{
  const first=episode(2),part=episode(4)
  assert.equal(following(first,[episode(3,2),episode(3,1,'TV')]),null)
  const next=following(first,[episode(3,2),part])
  assert.equal(next.work.id,part.id)
  assert.match(next.gap,/parte 3/)
  assert.equal(following(first,[episode(3),{...episode(3),id:'other'}]).ambiguous,true)
})
test('a draft contains only the playback reference, timed range, track and subtitle',()=>{
  const lines=[{position:1,end:3,body:'話'},{s:4,e:6,body:'本'},{s:7,e:10,body:'次'}]
  const d=draftAt(episode(1),5,lines,.5,2,'external')
  assert.deepEqual([d.start,d.end,d.track,d.frame,d.text],[4.5,6.5,2,5,'本'])
  assert.equal(draftAt(episode(1),16,lines).start,9)
  assert.equal(draftAt(episode(1),0,[]),null)
  assert.deepEqual(samples(lines).map(x=>x.at),[1,4,7])
  assert.deepEqual(samples([]),[])
})
test('track indices can change between files',()=>{
  assert.equal(preferred([{language:'eng'},{language:'ja-JP'},{language:'ja',title:'main'}],{language:'jpn',title:'MAIN'}),2)
  assert.equal(preferred([{language:'eng'}],{language:'ja'}),-1)
})
test('manual OCR overrides survive new scans and blank regions remain reviewable',()=>{
  const right={box:[.6,.1,.9,.7],text:'手動',corrected:true},left={box:[.1,.1,.4,.7],text:'次'}
  assert.deepEqual(mergeBubbles([right],[{...right,text:'誤読'},left,{box:[0,.8,.5,.9],text:'...'}]),[right,left])
  assert.equal(bubbleIssue({text:''}),'Sem texto')
  assert.equal(bubbleIssue({...right,corrected:false},left),'Conferir ordem')
})

import {diagnose,arrange,reorder} from '../android/cardCare.js'
import {envelope,suggest,bestFrames,frameStats,soften,comparisonGain} from '../android/clipQuality.js'
test('diagnóstico não altera a coleção nem confunde homógrafos',()=>{
  const c={id:'c',term:'人気',reading:'にんき',kind:'term',definition:'popular',word_audio:'audio'}
  const e={id:'s',card:'c',sentence:'🌊人気',target:'人気',offset16:1,voice:'voz'}
  const log=[1,1,1,3].map((grade,i)=>({card:'c',grade,stamp:10-i}))
  const [r]=diagnose([c,{...c,id:'k',reading:'ひとけ'}],[e],log,[],['empty:s'])
  assert.deepEqual(r.issues,['lapses','empty','spelling'])
  assert.equal(r.fixes[0].to,2)
  assert.equal(e.offset16,1)
  assert.equal(diagnose([c],[{...e,sentence:'人気と人気'}],[],[])[0].fixes.length,0)
  assert.ok(diagnose([c,{...c,id:'d'}],[e],[],[])[0].issues.includes('duplicate'))
})
test('ordem estável com exemplos ausentes e novos',()=>{
  const a=[{id:'a'},{id:'b'},{id:'c'}]
  const order=reorder(a,2,0)
  assert.deepEqual(arrange(a,order),[a[2],a[0],a[1]])
  assert.deepEqual(arrange([a[0],{id:'x'},a[2]],order).map(e=>e.id),['c','a','x'])
  assert.equal(a[0].id,'a')
})
test('envelopes sintéticos com ruído, ataque e fim além da legenda',()=>{
  for(let i=0;i<60;i++){
    const x=Float32Array.from({length:3000},(_,j)=>(j%2?1:-1)*(.0001*(j%7)))
    const a=990-4*i,b=2010+5*i
    x.fill(.1+i*.005,a,b)
    const values=envelope(x,1000)
    const {start,end}=suggest(values,0,3,1,2)
    assert.ok(start<=a/1000&&end>=b/1000&&start>=0&&end<=3)
    assert.ok(comparisonGain(values)<=1)
  }
  assert.deepEqual(suggest(Array(200).fill(0),0,2,.6,1),{start:.6,end:1})
})
test('quadros sintéticos descartam preto, transição e priorizam contornos',()=>{
  function frame(time,base,k){
    const p=Uint8ClampedArray.from({length:32*32*4},(_,j)=>base+(Math.floor(j/4)%2?k:-k))
    return {time,...frameStats(p,32,32)}
  }
  const movies=[frame(0,0,0),frame(.25,90,6),frame(.5,90,55),frame(.75,90,20),frame(1,200,35)]
  assert.deepEqual(bestFrames(movies,.5).map(f=>f.time),[.5,.75,.25])
  assert.deepEqual(bestFrames([movies[0]],0),[])
})
test('redução de blocos mantém traço escuro atravessando dois blocos de processamento',()=>{
  const pixels=new Uint8ClampedArray(256*8*4).fill(245)
  pixels.fill(0,256*3*4,256*4*4)
  pixels[4*(256+127)]=235
  const result=soften(pixels.slice(),256,8,true,true)
  assert.equal(result[4*(256*3+128)],0)
  assert.ok(result[4*(256+127)]>235)
  assert.equal(pixels[4*(256+127)],235)
})

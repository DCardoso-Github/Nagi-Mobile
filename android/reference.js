import raw from './study-reference.txt'
import { syllabus } from './study.js'

export const grades = ['Todos', '1º ano', '2º ano', '3º ano', '4º ano', '5º ano', '6º ano', 'Secundário']
export const gradeName = grade => grades[grade === 8 ? 7 : grade]
const norm = s => s.normalize('NFKC').trim()
const variant = s => norm(s).replace(/[剥叱填頬]/gu, c=>({剥:'剝',叱:'𠮟',填:'塡',頬:'頰'})[c])
export const queryForm = s => variant(s).replace(/[ァ-ヶ]/g, c=>String.fromCharCode(c.charCodeAt(0)-96)).toLowerCase()
const tag = (term,reading) => norm(term)+'|'+queryForm(reading||term)
const pattern = term => {
  const t=norm(term).replace(/^[〜～~…]+/u,'')
  return /^しか[〜～~…]ない$/u.test(t) ? 'しか〜ない' : t.replace(/[〜～~…\s]/gu,'')
}
let reference
export function studyReference(){
  if(reference) return reference
  const data=JSON.parse(raw)
  const byKey=new Map(syllabus.map(x=>[x.kind==='grammar'?'g'+pattern(x.term):'v'+tag(x.term,x.reading),x]))
  const items=[], examples=new Map()
  for(const [level,term,reading,meaning] of data.words){
    const key='v'+tag(term,reading), lesson=byKey.get(key)
    items.push({id:lesson?.id||'v.'+term+'.'+reading,key,level,kind:'term',term,reading,
      definition:lesson?.definition||meaning,example:lesson?.example,source:lesson?'Nagi':'OpenJLPT'})
    for(const k of new Set(variant(term).match(/\p{Script=Han}/gu)||[])){
      const list=examples.get(k)||[]
      if(list.length<8&&!list.includes(term))list.push(term)
      examples.set(k,list)
    }
  }
  for(const [level,term,definition,example,id] of data.grammar){
    const key='g'+pattern(term), lesson=byKey.get(key)
    items.push({id:lesson?.id||'grammar.'+id,key,level,kind:'grammar',term,reading:term,
      definition:lesson?.definition||definition.replace('[意味]\n','').replace('[接続]','\nFormação').replace('[Uso]','\nUso'),
      example:lesson?.example||example,source:lesson?'Nagi':'OpenJLPT'})
  }
  for(const [level,term,grade,strokes,on,kun,meaning] of data.kanji){
    const definition=[(grade?'Jōyō · '+gradeName(grade)+' · ':'')+strokes+(strokes===1?' traço':' traços'),
      on&&'音読み　'+on,kun&&'訓読み　'+kun,meaning].filter(Boolean).join('\n')
    items.push({id:'k.'+term,key:'k'+term,kind:'kanji',term,level,grade,reading:'',definition,source:'KANJIDIC2 · OpenJLPT',words:examples.get(term)})
  }
  reference=items
  return reference
}

// 0 missing, 1 in a deck, 2 learning, 3 mastered. A kanji needs two distinct mastered spellings.
export function evidence(cards,manual,now=Date.now()){
  const ranks=new Map(), known=new Map()
  const update=(key,rank)=>ranks.set(key,Math.max(ranks.get(key)||0,rank))
  for(const card of cards){
    const grammar=card.kind==='grammar'
    const rank=card.mastery==='Dominado'?3:card.mastery==='Aprendendo'?2:card.mastery==='Novo'||!card.reps?1:
      card.stability>=21&&card.reps>=3&&card.due>now?3:2
    update(grammar?'g'+pattern(card.term):'v'+tag(card.term,card.reading),rank)
    if(grammar)continue
    for(const k of new Set(variant(card.term).match(/\p{Script=Han}/gu)||[])){
      const set=known.get(k)||new Set()
      if(rank===3)set.add(variant(card.term))
      known.set(k,set)
      update('k'+k,set.size>=2?3:Math.min(2,rank))
    }
  }
  return item => manual[item.id]?3:ranks.get(item.key)||0
}

let levels
export function levelLabel(card) {
  if(/^N[1-5]$/.test(card.level))return (card.levelEstimated?'≈':'')+card.level
  if(!card.term)return ''
  if(!levels)levels=new Map(studyReference().map(item=>[item.key,item.level]))
  const key=card.kind==='grammar'?'g'+pattern(card.term):card.kind==='kanji'?'k'+variant(card.term):'v'+tag(card.term,card.reading)
  const exact=levels.get(key)
  if(exact)return exact
  if(card.kind==='grammar'||card.term.length>24||card.source?.startsWith('JMnedict'))return ''
  const kanji=[...variant(card.term)].map(c=>levels.get('k'+c)).filter(v=>/^N[1-5]$/.test(v))
  if(kanji.length<2)return ''
  return '≈'+kanji.sort()[0]
}

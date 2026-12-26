import { knowledge, occurrence, rankSentences, readingAlias, searchStem } from './sentenceIndex.js'
import { evidence, studyReference } from './reference.js'
import { esc } from './ui.js'
import { suggestions, termScanner } from './studyQueue.js'

export function wordKnowledge(cards,manual) {
  const rank = evidence(cards, manual)
  const words = studyReference().filter(item => item.kind==='term')
    .map(item => ({term:item.term,reading:item.reading,known:rank(item)===3}))
  for (const card of cards) {
    if (card.kind !== 'term') continue
    const known = card.mastery ? card.mastery === 'Dominado' :
      card.reps >= 3 && card.stability >= 21 && card.due > Date.now()
    words.push({term:card.term,reading:card.reading,known})
  }
  return knowledge(words)
}

const group = items => {
  const result = new Map()
  for (const row of items || []) {
    if (!result.has(row.work)) result.set(row.work, [])
    result.get(row.work).push(row)
  }
  return result
}

export function examplePicker({panel,entry,works,db,cards,log,consumption,reader,asset,load,
  highlight,choose,fmt,notify,skip}) {
  panel.innerHTML = '<div class="example-filters"><button type="button" aria-pressed="false">Só i+1</button>'+
    '<label><input type="checkbox"> Incluir trechos além do meu progresso</label>'+
    (readingAlias(entry)?'<label><input type="checkbox"> Incluir escrita em hiragana</label>':'')+'</div>'+
    '<small>i+1 indica que só a palavra pesquisada parece nova, de acordo com o seu vocabulário.</small>'+
    '<div class="stack" role="status"></div>'
  const [future,kana] = panel.querySelectorAll('input'), filter = panel.querySelector('button')
  const output = panel.querySelector('[role=status]')
  const known = wordKnowledge(cards, log.mastery)
  const seen = new Set(consumption.filter(s => s.seconds>0).map(s => s.work))
  const passages = group(db.passages), pages = group(db.pages)
  const stem = searchStem(entry.term)
  let serial = 0, only = false, limit = 10, results = [], skipped = 0, capped = false
  function show() {
    const rows = only ? results.filter(r=>r.plusOne) : results
    filter.setAttribute('aria-pressed',String(only))
    output.innerHTML = '<small>'+rows.length+' exemplo(s)'+(capped?' · Amostra de 400 trechos da coleção':'')+
      (skipped?' · '+skipped+' obra(s) indisponíveis':'')+'</small>'
    if (!rows.length) {
      output.insertAdjacentHTML('beforeend','<p>'+(only?'Nenhum exemplo i+1. Desative o filtro para ver os demais.':
        'Nenhuma frase neste intervalo. Confira o progresso e os textos disponíveis no aparelho.')+'</p>')
    }
    for (const row of rows.slice(0,limit)) {
      const button = document.createElement('button')
      button.className = 'example-choice'
      const where = row.timed ? fmt(row.position) : (row.w.kind==='Mangá'?'Página ':'Trecho ')+(row.line+1)
      button.innerHTML = '<small>'+esc(row.w.title)+' · '+where+'</small>'+
        '<span lang="ja">'+highlight(row.body,row.surface,row.at)+'</span><small>'+
        (row.byReading ? 'Somente pela leitura · confira o sentido' : row.plusOne ? '<b>i+1 estimado</b>' : row.unknown.length ?
          'A conferir · '+esc(row.unknown.slice(0,5).join('、'))+(row.unknown.length>5?'…':'') :
          row.known?'Contexto conhecido':'Pouco contexto')+'</small>'
      button.onclick = () => choose(row)
      output.append(button)
    }
    if (rows.length > limit) {
      const more = document.createElement('button')
      more.textContent = 'Mais exemplos'
      more.onclick = () => {limit+=10;show()}
      output.append(more)
    }
  }
  async function search() {
    const id = ++serial, all = future.checked
    const alias = kana?.checked ? readingAlias(entry) : ''
    const aliasStem = searchStem(alias)
    filter.disabled = true
    output.textContent = 'Procurando no aparelho…'
    const matches = []
    let missing = 0, found = 0
    for (const w of works) {
      const current = reader?.w.id===w.id ? reader : null
      const progress = current?.position ?? w.position ?? 0
      const complete = w.status === 'Concluída'
      if (!asset(w.path) || (!all && !complete && !progress && !current && !seen.has(w.id))) continue
      if (!panel.isConnected || id!==serial) return
      try {
        // Only one local text is unpacked at a time. No video is opened while searching.
        const source = current || await load(w,passages.get(w.id)||[],pages.get(w.id)||[])
        if (!panel.isConnected || id!==serial) return
        const rows = source.cues || source.lines || source.pages || []
        for (let i=0;i<rows.length;i++) {
          if (i && i%300===0) {
            await new Promise(resolve=>setTimeout(resolve,0))
            if (!panel.isConnected || id!==serial) return
          }
          const item = rows[i], body = typeof item==='string'?item:item.body
          const line = source.pages ? item.number-source.first : i
          const position = source.cues ? item.position : line
          const visibleAt = source.cues ? position + (log.prefs.delay || 0) : position
          if (position<0 || !Number.isFinite(position) || (!all && !complete && visibleAt>progress)) continue
          if (!body || body.length>2000 || (!body.includes(stem) && !body.includes(entry.term) &&
            !(aliasStem && body.includes(aliasStem)))) continue
          const hit = occurrence(body,entry.term,entry.kind)
          if (!hit && !occurrence(body,alias)) continue
          if (skip?.(w,body,position)) continue
          const timing = source.cues ? {s:position,e:item.end||rows[i+1]?.position} : source.times?.[i]
          // Deterministic reservoir over eligible occurrences. Do not keep
          // every unpacked book in memory or stop after the first book.
          found++
          let mix=Math.imul(found ^ (found>>>16),0x45d9f3b)
          mix=Math.imul(mix ^ (mix>>>16),0x45d9f3b)
          const slot=found<=400?found-1:Math.floor(((mix ^ (mix>>>16))>>>0)/4294967296*found)
          if(slot<400)matches[slot]={w,line,position,body,hit,timed:!!source.cues,timing}
        }
      } catch { missing++ }
      await new Promise(resolve=>setTimeout(resolve,0))
    }
    if (!panel.isConnected || id!==serial) return
    skipped = missing
    capped = found>400
    results = rankSentences(matches.slice(0,400),entry,known,alias)
    limit = 10
    filter.disabled = false
    show()
  }
  filter.onclick = () => {only=!only;limit=10;show()}
  future.onchange = () => search().catch(e=>notify(e.message))
  if (kana) kana.onchange = future.onchange
  future.onchange()
}

export async function suggestForReader({panel,reader,cards,log,highlight,choose}) {
  const rows = reader.cues || reader.lines || reader.pages || []
  const sentences = rows.map(x=>typeof x==='string'?x:x.body||'')
  const positionAt = i=>reader.cues ? rows[i].position :
    reader.pages ? rows[i].number-reader.first : i
  const inRange = i=>reader.w.status==='Concluída' ||
    positionAt(i)+(reader.cues?log.prefs.delay||0:0)<=reader.position
  const known = wordKnowledge(cards,log.mastery)
  const rank = evidence(cards,log.mastery)
  const words = studyReference().filter(x=>x.kind==='term')
  const scan = termScanner(words)
  const candidates = new Map(words.filter(x=>!rank(x)).map(x=>[x.term,x]))
  panel.innerHTML='<div class="example-filters"><label><input type="checkbox"> Incluir trechos além do meu progresso</label></div>'+
    '<small>Até cinco palavras sem cartão. O indicador i+1 estima que apenas essa palavra é nova na frase.</small>'+
    '<div class="stack" role="status"></div>'
  const future=panel.querySelector('input'), output=panel.querySelector('[role=status]')
  future.parentElement.hidden=rows.every((_,i)=>inRange(i))
  let serial=0
  async function render() {
    const run=++serial, hits=new Map()
    output.textContent='Analisando a obra neste aparelho…'
    for (let i=0;i<rows.length;i++) {
      if (i%200===0) {
        await new Promise(resolve=>setTimeout(resolve,0))
        if (!panel.isConnected || serial!==run) return
      }
      if ((!future.checked && !inRange(i)) || sentences[i].length>2000) continue
      scan(sentences[i],p=>{
        const entry=candidates.get(p.term)
        if (!entry || !p.reading || entry.reading!==p.reading) return
        if (!hits.has(p.term)) hits.set(p.term,{...entry,state:'Sem cartão',places:[]})
        const places=hits.get(p.term).places
        places.push({line:i,at:p.at,surface:p.surface})
      })
    }
    const picks=suggestions(hits.values(),sentences,Infinity,log.prefs.level,known)
    output.textContent=picks.length?'':'Nenhuma palavra nova com leitura identificada neste intervalo.'
    for(const {hit,best,count,onTarget} of picks) {
      const button=document.createElement('button')
      button.className='example-choice'
      button.innerHTML='<b lang="ja">'+esc(hit.term+'　'+hit.reading)+'</b><span lang="ja">'+
        highlight(best.body,best.surface,best.at)+'</span><small>'+esc(hit.level)+(onTarget?' · Sua meta':'')+
        ' · '+count+(count===1?' trecho':' trechos')+(best.plusOne?' · i+1':'')+' · '+esc(best.reason)+'</small>'
      button.onclick=()=>{
        const i=best.line, position=positionAt(i), line=reader.pages?position:i
        const timing=reader.cues ? {s:position,e:rows[i].end||rows[i+1]?.position} : reader.times?.[line]
        choose(hit,{...best,w:reader.w,line,position,timed:!!reader.cues,timing})
      }
      output.append(button)
    }
  }
  future.onchange=()=>render().catch(()=>{output.textContent='Não foi possível analisar esta obra.'})
  await render()
}

import {alignSubtitles, mapTime, syncKey, syncSummary, speechIntervals, adjacentCue} from './subtitleSync.js'
import {esc,icon} from './ui.js'
import {cleanSubtitle} from './japaneseCaption.js'

export function parseText(text) {
  const seconds = s => s.trim().replace(',', '.').split(':').reduce((a,b)=>a*60+Number(b),0)
  const rows = []
  text = text.replace(/\r/g,'')
  if (/^Dialogue:/mi.test(text)) {
    for (const line of text.split('\n')) {
      if (!/^Dialogue:/i.test(line)) continue
      const parts = line.split(',')
      if (parts.length<10) continue
      rows.push({position:seconds(parts[1]),end:seconds(parts[2]),body:cleanSubtitle(parts.slice(9).join(','))})
    }
  } else for(const block of text.split(/\n\s*\n/)) {
    const m = block.match(/([\d:.,]+)\s*-->\s*([\d:.,]+).*\n([\s\S]+)/)
    if (m) rows.push({position:seconds(m[1]),end:seconds(m[2]),body:cleanSubtitle(m[3])})
  }
  return rows.filter(c=>c.body && c.position>=0 && c.end>c.position && Number.isFinite(c.end)).sort((a,b)=>a.position-b.position)
}

const spans = rows => rows.map((c,i)=>[c.position,c.end ?? Math.min(c.position+3, rows[i+1]?.position ?? Infinity)])
export function setTimings(r,rows,log) {
  r.original = rows
  r.syncKey = syncKey(r.w.id, r.w.subtitle || 'passages', spans(rows))
  const saved = log.subtitleTiming?.[r.w.id]
  const sync = saved?.key===r.syncKey ? saved.sync : null
  r.sync = sync
  r.cue = null
  r.cues = sync ? rows.map(c=>({...c,position:Math.max(0,mapTime(c.position,sync)),end:c.end==null?undefined:mapTime(c.end,sync)}))
    .filter(c=>c.end==null || c.end>c.position) : rows
  r.times = r.cues.map((c,i)=>({s:c.position,e:c.end??r.cues[i+1]?.position??c.position+9}))
}
export function seekSentence(r,player,dir,delay,shift,turn) {
  const rows=r.times
  if(shift||!rows?.length){
    player.currentTime=Math.max(0,player.currentTime+dir*5)
    return
  }
  const i=adjacentCue(rows,player.currentTime-delay,dir)
  if (i<0) return
  r.cue=null
  player.currentTime=Math.max(0,rows[i].s+delay)
  if(r.lines){ r.position=i; turn(0) }
}

let ticket=0, reply, external
export function cancelTiming(){
  if(reply) window.Nagi.cancelAnalysis?.()
  reply=external=null
  ticket++
}
window.subtitleReply=(id,data)=>{
  if (id!==ticket || !reply) return
  const callback=reply
  reply=null
  callback(data)
}
export function fileReference(id,text,message) {
  if(id===String(ticket) && external)external(text,message)
}

export function openTiming(r,log,sheet,store,close,notify) {
  const player=document.querySelector('#player')
  player.pause()
  sheet('Sincronizar legenda',
    '<div class="stack" id="alignment"><small>'+esc(r.w.title)+' · '+r.original.length+' falas</small>'+
    (r.sync?'<div class="hint">Ajuste atual · '+esc(syncSummary(r.sync))+'</div>':'')+
    '<label>Referência<select id="ref-choice"><option value="-1">Áudio do vídeo</option><option value="file">Outro arquivo de legenda…</option></select></label>'+
    '<small id="ref-help">Análise local do áudio. O vídeo original é preservado.</small>'+
    '<div role="status" id="ref-status"></div><button class="primary" id="ref-start">'+icon('refresh')+'Analisar sincronização</button>'+
    (r.sync?'<button class="sub" id="ref-reset">Restaurar tempos originais</button>':'')+'</div>')
  const root=document.querySelector('#alignment')
  const get=id=>root.querySelector('#ref-'+id)
  const choice=get('choice'),button=get('start'),status=get('status')
  let suggestion=null
  function busy(text='') {
    status.textContent=text
    button.disabled=choice.disabled=!!text
    if(get('reset'))get('reset').disabled=!!text
  }
  function fail(text){
    busy()
    status.textContent=text
  }
  function analyze(track,callback){
    reply=callback
    window.Nagi.subtitleAnalysis(r.w.path,track,++ticket)
  }
  function apply(sync){
    const entries=log.subtitleTiming??={}
    const previous=entries[r.w.id]
    if(sync)entries[r.w.id]={key:r.syncKey,sync}
    else delete entries[r.w.id]
    if(!store(false)){entries[r.w.id]=previous;return}
    setTimings(r,r.original,log)
    player.ontimeupdate()
    close()
    notify(sync?'Sincronização aplicada à legenda.':'Tempos originais restaurados.')
  }
  async function match(reference) {
    if (!root.isConnected) return
    busy('Comparando os intervalos das falas…')
    try {
      suggestion=await alignSubtitles(spans(r.original),reference,()=>!root.isConnected)
      busy()
      status.innerHTML='<b>'+esc(syncSummary(suggestion))+'</b><p class="hint">'+
        (suggestion.strong?'Boa correspondência.':'Correspondência parcial. Confira após aplicar.')+
        (log.prefs.delay?' Atraso manual adicional de '+esc(log.prefs.delay)+' s.':'')+'</p>'
      button.textContent='Aplicar ajuste'
    } catch(e){fail(e.message)}
  }
  if(get('reset'))get('reset').onclick=()=>apply(null)
  choice.onchange=()=>{
    suggestion=null
    button.textContent='Analisar sincronização'
    status.textContent=''
    get('help').textContent=choice.value==='-1'?'Análise local do áudio. O vídeo original é preservado.':
      'Escolha uma legenda já sincronizada em qualquer idioma. O texto atual será mantido.'
  }
  button.onclick=()=>{
    if(suggestion){apply(suggestion);return}
    if(choice.value==='file'){
      external=(text,error)=>error?fail(error):match(spans(parseText(text)))
      window.Nagi.selectFile('reference',String(++ticket))
      return
    }
    busy(choice.value==='-1'?'Analisando o áudio neste dispositivo…':'Lendo a legenda do vídeo…')
    analyze(+choice.value,data=>{
      if(data.error) return fail(data.error)
      match(data.levels?speechIntervals(data.levels):data.spans)
    })
  }
  busy('Procurando legendas no vídeo…')
  analyze(-2,data=>{
    busy()
    for(const t of data.tracks||[]){
      const name=({jpn:'Japonês',eng:'Inglês',por:'Português',spa:'Espanhol',und:''})[t.language]??t.language
      choice.add(new Option(['Faixa '+t.id,name,t.codec].filter(Boolean).join(' · '),String(t.id)),choice.options.length-1)
    }
  })
}

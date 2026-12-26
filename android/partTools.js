import {sequence, samples, preferred, draftAt, following} from './preparation.js'
import {parseText} from './subtitlePanel.js'
import {esc, btn} from './ui.js'

const $=q=>document.querySelector(q)
export const get=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}}
export const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
const series=w=>'nagi.series.'+sequence(w).key
export function seriesLook(w){
  return get(series(w)+'.look',{})
}
export function setLook(w,changes,reset){
  const current=seriesLook(w)
  for(const key in changes)if(reset)delete current[key];else current[key]=changes[key]
  return put(series(w)+'.look',current)
}
export function tracksFor(w,player,host){
  const tracks=Array.from(player.audioTracks||[])
  const names=tracks.map((t,i)=>({title:t.label||'',language:t.language||w.audioLanguages?.[i]}))
  const key='nagi.audio.'+w.id, group=series(w)+'.audio'
  const pinned=get(key,null)
  const pick=pinned?.path===w.path?pinned.index:preferred(names,get(group,{language:'ja'}))
  const use=i=>tracks.forEach((t,k)=>{t.enabled=i===k})
  if(tracks[pick])use(pick)
  const el=host.querySelector('[data-tracks]')
  if(!el)return
  if(tracks.length>1){
    el.innerHTML='<label>Faixa de áudio<select>'+names.map((t,i)=>'<option value="'+i+'" '+(tracks[i].enabled?'selected':'')+'>'+(i+1)+' · '+esc(t.language||'Áudio')+' '+esc(t.title)+'</option>').join('')+'</select></label>'
    el.querySelector('select').onchange=e=>{
      const index=Number(e.target.value);use(index)
      put(key,{path:w.path,index});put(group,names[index])
    }
  }else if(w.audioLanguages?.length>1){
    const source=w.audioLanguages
    const saved=pinned?.path===w.path?pinned.index:preferred(source.map(language=>({language})),get(group,{language:'ja'}))
    player._clipTrack=source[saved]?saved:0
    el.innerHTML='<label>Áudio dos recortes<select>'+source.map((lang,i)=>'<option value="'+i+'" '+(player._clipTrack===i?'selected':'')+'>'+(i+1)+' · '+esc(lang)+'</option>').join('')+
      '</select></label><small>A reprodução segue a faixa do aparelho. Confira o áudio do recorte ao criar o cartão.</small>'
    el.querySelector('select').onchange=e=>{
      const index=Number(e.target.value)
      player._clipTrack=index
      put(key,{path:w.path,index});put(group,{language:source[index]})
    }
  }
}
export function audioIndex(player){
  return player?._clipTrack ?? Math.max(0,Array.from(player?.audioTracks||[]).findIndex(t=>t.enabled))
}
export function partPanel(r,all,{sheet,fmt,notify,closeDialog,create,advance}){
  const w=r.w,next=following(w,all),player=$('#player')
  const panel=document.createElement('div')
  panel.className='stack'
  panel.innerHTML=(player?'<div class="filters"><button class="sub" data-save>Guardar fala</button><button class="link" data-lines>Falas guardadas</button></div><div data-tracks></div>':'')+
    (next?'<button class="sub" data-next>Próxima parte · '+esc(next.work.title)+'</button>':'')
  $('#reading-box').append(panel)
  const pause=()=>{player?.pause();$('#source audio')?.pause()}
  if(next)panel.querySelector('[data-next]').onclick=()=>{
    pause()
    const {work,gap,ambiguous}=next, need=Number(work.bytes||work.details?.bytes||0)
    const free=Nagi.freeBytes?.()
    sheet('Próxima parte','<h3 lang="ja">'+esc(work.title)+'</h3>'+
      (gap?'<p role="alert">'+esc(gap)+'</p>':'')+
      (ambiguous?'<p>Há mais de uma edição. Escolha a parte na Biblioteca.</p>'+btn('library','Ver obras','primary'):
       work.remote?'<p>Receba o arquivo do computador na rede local.</p><small>'+
       (need?Math.ceil(need/1048576)+' MB de mídia · ':'Tamanho disponível ao conectar · ')+
       (free?Math.floor(free/1048576)+' MB livres':'Confira o espaço no aparelho')+'</small>'+btn('sync-lan','Transferir pela rede local','primary'):
       '<button class="primary" id="next-part">'+(gap?'Avançar mesmo assim':'Abrir próxima parte')+'</button>'))
    const go=$('#next-part')
    if(go)go.onclick=()=>advance(work)
  }
  if(!player)return
  const configure=()=>tracksFor(w,player,panel)
  configure()
  player.addEventListener('loadedmetadata',configure,{once:true})
  const key='nagi.savedLines.'+w.id
  const lines=()=>get(key,[])
  const save=items=>put(key,items)||notify('Sem espaço para guardar as falas.')
  panel.querySelector('[data-save]').onclick=()=>{
    const d=draftAt(w,player.currentTime,r.cues.map((c,i)=>({...c,end:c.end??r.times[i]?.e})),r.prefs.delay,audioIndex(player),w.subtitle||'auto',player.duration)
    if(!d||!player.readyState)return notify('Reproduza o trecho antes de guardar.')
    const old=lines()
    if(old.some(x=>x.start===d.start&&x.end===d.end&&x.track===d.track&&x.revision===d.revision))return notify('Fala já guardada.')
    if(save([d,...old]))notify('Fala guardada · '+fmt(d.start))
  }
  function browse(){
    pause()
    const items=lines()
    sheet('Falas guardadas',items.length?items.map((d,i)=>'<section class="stack box"><b>'+fmt(d.start)+' – '+fmt(d.end)+' · Áudio '+(d.track+1)+'</b>'+
      '<textarea aria-label="Fala" lang="ja" placeholder="Digite a fala" data-t="'+i+'">'+esc(d.text)+'</textarea>'+
      (w.path!==d.revision?'<p>A mídia mudou. Confira a edição.</p>':'<div class="filters"><button class="sub" data-seek="'+i+'">Ir ao trecho</button><button class="primary" data-create="'+i+'">Criar cartão</button></div>')+
      '<button class="link" data-remove="'+i+'">Excluir rascunho</button></section>').join(''):'<p>Toque em Guardar fala durante a reprodução. Sem legenda, ficam os últimos sete segundos.</p>')
    const root=$('#popup .stack')
    root.oninput=e=>{const d=items[e.target.dataset.t];if(d){d.text=e.target.value;save(items)}}
    root.onclick=e=>{
      const {remove,seek,create:make}=e.target.dataset
      if(remove!=null){items.splice(Number(remove),1);save(items);return browse()}
      const d=items[seek??make]
      if(!d)return
      if(!player.readyState)return notify('Aguarde a abertura da mídia.')
      if(make!=null&&!d.text.trim())return notify('Digite o texto da fala para criar o cartão.')
      closeDialog()
      const tracks=Array.from(player.audioTracks||[])
      if(player._clipTrack!=null){
        player._clipTrack=d.track
        const el=panel.querySelector('[data-tracks] select')
        if(el)el.value=String(d.track)
      }
      if(tracks[d.track])tracks.forEach((t,i)=>{t.enabled=i===d.track})
      player.currentTime=make==null?d.start:d.frame
      if(make!=null)create(d)
    }
  }
  panel.querySelector('[data-lines]').onclick=browse
}

export async function compare(w,{sheet,fmt,asset,choose}){
  sheet('Conferir legendas','<h3 lang="ja">'+esc(w.title)+'</h3><small>'+
    [w.absolute?'Nº absoluto '+w.absolute:'',w.edition,w.duration?fmt(w.duration):'',w.audioLanguages?.length?'Áudio · '+w.audioLanguages.join(', '):''].filter(Boolean).map(esc).join(' · ')+
    '</small><div id="previews" class="stack"></div><button id="no-sub" class="link">Continuar sem legenda externa</button>')
  const root=$('#previews')
  $('#no-sub').onclick=()=>choose('')
  for(const c of w.alternatives){
    let rows=[]
    const path=asset(c.path)
    if(!path)continue
    try{const res=await fetch(path);if(res.ok)rows=parseText(await res.text())}catch{}
    if(!root.isConnected)return
    const b=document.createElement('button')
    b.className='stack box';b.style.textAlign='left'
    b.innerHTML='<b>'+esc(c.name)+'</b>'+(rows.length?samples(rows).map(s=>'<small lang="ja">'+fmt(s.at)+' · '+esc(s.body)+'</small>').join(''):'<small>Prévia indisponível</small>')+
      (w.duration&&rows.at(-1)?.end>w.duration+2?'<small>A última fala ultrapassa a duração da mídia.</small>':'')
    b.onclick=()=>choose(path)
    root.append(b)
  }
}

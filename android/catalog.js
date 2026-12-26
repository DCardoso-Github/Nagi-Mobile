import { esc } from './ui.js'

export function coverUrl(url) {
  return typeof url==='string' && /^https:\/\/(?:s4?\.anilist\.co|image\.tmdb\.org\/t\/p\/w500|static\.tvmaze\.com\/uploads\/images)\/[-a-zA-Z0-9._/]+\.(?:jpe?g|png|webp)$/.test(url)
    ? 'catalog-cover?src='+encodeURIComponent(url) : ''
}
export function displayTitle(title){
  return title.replace(/^(.*?)(\s*第\s*([0-9０-９]+)\s*期)(?=\s*(?:第\s*[0-9０-９]+\s*話|$))/u,
    (full,base,counter,season)=>{
      const n=Number(season.normalize('NFKC'))
      const match=base.trimEnd().match(/^(.*?[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])\s*([0-9０-９]+)$/u)
      return match && n>1 && +match[2].normalize('NFKC')===n ? match[1]+counter : full
    })
}
export function seriesName(title){
  return displayTitle(title).replace(/(?:\s*第\s*[0-9０-９]+\s*[期巻話章])+$/u,'').trim()||title
}
function split(w){
  const suffix=w.title.match(/(?:\s*第\d+[期巻話章])+$/u)?.[0].trim()
  const counters=suffix?' '+suffix:''
  return {suffix:counters,title:w.title.slice(0,suffix?w.title.lastIndexOf(suffix):w.title.length).trim()||w.title}
}
export function groupImports(rows){
  const groups=new Map()
  for(const row of rows){
    const {title,suffix}=split(row)
    const season=suffix.match(/第\d+期/u)?.[0]||''
    const axis=suffix.slice(-1)
    const key=JSON.stringify([row.kind,title,season,axis,row.edition||'',suffix?'':row.id])
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(row)
  }
  return [...groups.values()]
}
export function identified(w,selected,now){
  const {suffix,title}=split(w)
  const local={...w.details?.identity?.local,kind:w.kind,title}
  for(const [,n,u] of suffix.matchAll(/第(\d+)([期巻話章])/gu))local[({期:'season',巻:'volume',話:'episode',章:'chapter'})[u]]=Number(n)
  const result={...selected,total:selected.episodes||selected.volumes}
  const details={...w.details,identity:{state:'manual',local,result}}
  return {...w,details,detailsAt:now,changed:now,title:displayTitle(selected.title+suffix)}
}
export function identifyGroups(groups,{sheet,commit}){
  if(!groups.length)return
  const [rows,...rest]=groups
  const first=rows[0]
  const label=first.details?.identity?.result?'Atualizar metadados':'Identificar obra'
  const video=['Vídeo','Série','Anime','Filme'].includes(first.kind)
  const configured=video&&window.Nagi?.tmdbReady?.()
  sheet(label,
    (video?'<select id="catalog-provider" aria-label="Fonte de metadados"><option value="anilist">AniList · Anime</option><option value="tvmaze">TVmaze · Séries e IMDb</option><option value="tmdb" '+(configured?'':'disabled')+'>TMDB · '+(configured?'Filmes, séries e IMDb':'Conectar nos ajustes')+'</option></select>':'')+
    '<form class="filters" id="catalog-form"><input type="search" aria-label="Título no AniList" maxlength="120" required value="'+esc(split(first).title.slice(0,120))+'"><button type="submit" class="sub">Buscar</button></form>'+
    '<small>'+esc([first.kind,first.edition].filter(Boolean).join(' · '))+(rows.length>1?' · '+rows.length+' partes compatíveis':'')+'</small>'+
    (rows.length>1?'<details class="catalog-group"><summary>Conferir arquivos do lote</summary>'+rows.map(w=>'<div>'+esc([w.title,w.absolute?'Nº '+w.absolute:'',w.duration?Math.round(w.duration/60)+' min':'',w.audioLanguages?.join(' / ')].filter(Boolean).join(' · '))+(w.subtitle?' · Com legenda':'')+'</div>').join('')+'</details>':'')+
    '<div class="stack" id="catalog-items" aria-live="polite"></div>'+
    '<button id="catalog-confirm" class="primary" disabled>'+(rows.length>1?'Confirmar em '+rows.length+' partes':'Confirmar identificação')+'</button>'+
    '<button id="catalog-skip">Identificar depois</button>')
  const form=document.querySelector('#catalog-form')
  const input=form.querySelector('input'), box=document.querySelector('#catalog-items')
  const confirm=document.querySelector('#catalog-confirm')
  let choice, revision=0
  const next=()=>rest.length?identifyGroups(rest,{sheet,commit}):commit([])
  document.querySelector('#catalog-skip').onclick=next
  confirm.onclick=()=>{
    if(!choice)return
    const now=Date.now()
    if(commit(rows.map(w=>identified(w,choice,now))))next()
  }
  const clear=()=>{choice=null;confirm.disabled=true;revision++;box.replaceChildren()}
  input.oninput=clear
  const provider=document.querySelector('#catalog-provider')
  if(provider)provider.onchange=()=>{
    input.setAttribute('aria-label',provider.value==='anilist'?'Título no AniList':'Título ou link do IMDb')
    input.placeholder=provider.value==='anilist'?'Título no AniList':'Título ou link do IMDb'
    form.requestSubmit()
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    clear()
    const query=input.value.trim(), id=revision
    if(!query)return
    box.textContent='Consultando o catálogo…'
    try{
      const res=await fetch('catalog-search?'+new URLSearchParams({title:query,kind:first.kind,provider:provider?.value||'anilist'}))
      if(!res.ok)throw Error()
      const items=await res.json()
      if(revision!==id||!form.isConnected)return
      box.textContent=items.length?'':'Nenhum resultado. Tente outro título.'
      for(const item of items){
        const option=document.createElement('button'), url=coverUrl(item.cover)
        option.type='button'
        option.className='catalog-option'
        option.setAttribute('aria-pressed','false')
        option.innerHTML=(url?'<img alt="" src="'+esc(url)+'">':'')+
          '<span><b lang="ja">'+esc(item.title)+'</b><small>'+esc([item.alt,item.year,item.format].filter(Boolean).join(' · '))+'</small></span>'
        const poster=option.querySelector('img')
        if(poster)poster.onerror=()=>poster.remove()
        option.onclick=()=>{
          choice=item
          confirm.disabled=false
          for(const b of box.children)b.setAttribute('aria-pressed',String(b===option))
        }
        box.append(option)
      }
    }catch{if(revision===id)box.textContent='O catálogo não respondeu. Tente novamente ou identifique depois.'}
  }
  form.requestSubmit()
}

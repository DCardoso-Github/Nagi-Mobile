import {seriesLook,setLook,partPanel,audioIndex,compare} from './partTools.js'
import {mokuro,pageBody,editPage} from './panels.js'
import {prepareQueue,preparationView} from './prepareQueue.js'
import { activeChapter, chapterName, createChapterIndex } from './episodeChapters.js'
import {groupImports, identifyGroups, coverUrl, displayTitle, seriesName} from './catalog.js'
import {openTiming, cancelTiming, parseText, setTimings, seekSentence, fileReference} from './subtitlePanel.js'
import {phrases,cleanSubtitle,correctCaption} from './japaneseCaption.js'
import {activity} from './activity.js'
import {restoreStudy,recordStudy} from './studySync.js'
import * as drive from './account.js'
let launched=false, syncView='cloud'
let syncTimer
function scheduleDrive(){
  if(!drive.account())return
  clearTimeout(syncTimer)
  syncTimer=setTimeout(()=>{
    if(!drive.account())return
    if(locked||drive.running()){scheduleDrive();return}
    void runDrive('drive-auto')
  },5000)
}
async function runDrive(op,index){
  clearTimeout(syncTimer)
  return drive.run(op,index,{
    db,get log(){return log},get cards(){return cards},get examples(){return examples},save:()=>store(false),notify,pending,
    refresh(){
      if(!locked&&$('#shade').hidden&&['home','sync','library','review','dict'].includes(page)&&!$('#query')?.value&&!$('#q')?.value)go(page)
      else pending()
    }
  })
}
window.networkProgress=(sent,total)=>{
  const bar=$('#lan-progress')
  if(bar&&total>0){bar.hidden=false;bar.value=sent*100/total}
  const node=$('#status')
  if(node)node.textContent=(sent===total)?'Conferindo arquivos…':'Transferindo · '+Math.floor(100*sent/total)+'% de '+Math.ceil(total/1048576)+' MB'
}
import {mountStudio} from './clipStudio.js'
import {checks,diagnose,arrange,reorder} from './cardCare.js'
import { changes, combine } from './sync.js'
import { unzipSync, strFromU8 } from 'fflate'
const $ = (q) => document.querySelector(q)
import { grades, gradeName, evidence, studyReference, queryForm, levelLabel } from './reference.js'
import { examplePicker, suggestForReader, wordKnowledge } from './libraryExamples.js'
import { originalMatches, profileAsync, lengthOf, percent, paceLabel, scopeLabel, recommend } from './immersion.js'
import { listeningQueue } from './studyQueue.js'
import { reinforcement, alreadyAttached, pauseLength, canDictate, checkDictation } from './practice.js'
import { grammarExamples } from './grammar.js'
import { daily, defaults, groups, schedule, syllabus, preferences } from './study.js'
import { btn, esc, icon, tabs, tile, tool, title, sections, options, select, dailyView } from './ui.js'
const uid = () =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const num = (n) => Number(n).toLocaleString('pt-BR')
const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const asset = (s) => (/^media\/[\p{L}\p{M}\p{N}_-]+\.[a-zA-Z0-9]{1,6}$/u.test(s) ? s : '')
let allCards = [],
  shelf = [],
  consumption = [],
  reviews = [],
  stats,
  selectedDeck,
  editId,
  filter,
  activeLevel,
  area = 'term'
const chapterIndex = createChapterIndex(drive.native, localStorage)
let importedIdentities = new Map(), importedCatalog = new Map()
const localVideo = w => w.kind === 'Vídeo' && !!asset(w.path)
function chapterJob(w) {
  // Older LAN imports keep the catalog and identification as JSON strings.
  const identity = w.details?.identity || importedIdentities.get(w.id)
  const decode = value => {
    try { return typeof value === 'string' ? JSON.parse(value) : value } catch { return null }
  }
  const result = decode(identity?.result)
  const catalog = decode(w.details?.catalog?.metadata || importedCatalog.get(w.id))
  const mal = identity?.state==='manual' ? result?.mal : catalog?.mal ?? result?.mal
  const episode = decode(identity?.local)?.episode ?? w.title?.match(/第(\d+)話/u)?.[1] ?? w.part
  return {id:w.id, src:asset(w.path), file:w.path, online:Nagi.catalogue?.() !== false,
    anilist:Number((result?.alias||result?.key||catalog?.alias||catalog?.key||'').match(/^anilist:(\d+)$/)?.[1])||0,
    mal:Number(mal)||0, episode:Number(episode)||0}
}
const openShelf = () => shelf.filter((w) => !log.trash[w.id])
const byRecent = (a, b) => b.changed - a.changed
const getGroups = () => groups(cards, disabled, log, reviews)
const dueCount = () => getGroups().reduce((n, [, g]) => n + g.queue.length, 0)
const cover = (w) =>
  asset(w.cover) ||
  (Nagi.catalogue?.()!==false&&coverUrl(w.details?.identity?.result?.cover)) ||
  asset(db.identifications?.find((x) => x.work === w.id)?.cover) ||
  (w.kind === 'Mangá' && asset(w.path)
    ? /\.(png|webp|jpe?g)$/.test(w.path)
      ? w.path
      : 'page/0/' + w.path
    : '')
const prefs = (d) => preferences(log, d)
const art = (w) => (cover(w) ? '<img alt="" src="' + cover(w) + '">' : icon(w.kind))
const sheet = (heading, body) => {
  closeDialog()
  $('#shade').hidden = false
  $('#popup').setAttribute('aria-label', heading)
  $('#popup').innerHTML =
    '<div class="stack"><div class="row"><h2>' +
    esc(heading) +
    '</h2>' +
    tool('close', 'close', 'Fechar') +
    '</div>' +
    body +
    '</div>'
  $('#popup').scrollTop = 0
}
const addWork = () => btn('add-work', icon('add') + 'Adicionar obra', 'primary')
const create = () => btn('create', icon('add') + 'Criar cartão', 'primary')

function applyPrefs() {
  const p = log.prefs,
    root = document.documentElement
  root.dataset.theme = p.theme
  Nagi.systemBars?.(dark())
  root.classList.toggle('compact', !!p.compact)
  root.style.setProperty('--ja', p.font === 'Com serifa' ? 'serif' : 'sans-serif')
  root.style.setProperty('--dictionary-size', p.dictSize + 'px')
  $('#theme').innerHTML = icon(dark() ? 'sun' : 'moon')
  $('#settings').innerHTML = icon('settings')
}
const dark = () =>
  log.prefs.theme === 'Escuro' ||
  (log.prefs.theme === 'Sistema' && matchMedia('(prefers-color-scheme:dark)').matches)
const tables = ['cards', 'examples', 'reviews', 'review_examples', 'sessions', 'session_metrics', 'works']
let db = {},
  log = {},
  disabled = new Set(),
  cards = [],
  examples = [],
  works = [],
  sourceTitles = new Map(),
  page,
  typed = '',
  audio,
  queue = [],
  dayCount = 0,
  started,
  idx,
  ex,
  entryList = [],
  reader,
  locked = false,
  toastTimer
const prepare=prepareQueue({
  background:()=>locked||!!reader,
  async probe(w){
    const res=await fetch(asset(w.path),{headers:{Range:'bytes=0-0'}})
    if(!res.ok)throw Error('Arquivo indisponível. Confira a origem.')
    await res.body?.cancel()
  },
  async load(w){
    if(w.kind==='Mangá'){
      const pages=await mokuro(w,asset)
      return pages.length?pages.filter(x=>x.length).length:(db.pages||[]).filter(p=>p.work===w.id&&p.body).length
    }
    const source={w}
    if(w.kind==='Novel'&&w.bytes>24*1024*1024&&!w.subtitle&&!(db.passages||[]).some(p=>p.work===w.id))
      return -1
    await loadText(source,(db.passages||[]).filter(p=>p.work===w.id).sort((a,b)=>a.line-b.line))
    return source.lines?.length||source.cues?.length||0
  }
})
function notify(s) {
  clearTimeout(toastTimer)
  $('#toast').hidden = false
  $('#toast').textContent = s
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 4500)
}
function pending() {
  $('#pending').innerHTML =
    icon(Nagi.updateReady?.() ? 'download' : 'sync') +
    (Nagi.updateReady?.()
      ? 'Atualizar'
      : drive.running() ? 'Sincronizando' : drive.needsAttention() ? 'Verificar' : drive.account() ? 'Nuvem' : log.dirty
        ? 'Envio pendente'
        : Nagi.connected?.()
          ? 'Nuvem'
          : 'Local')
}
function store(dirty = true) {
  if (dirty) log.dirty = true
  const saved = Nagi.store(JSON.stringify(log))
  if(saved&&dirty)scheduleDrive()
  if (!saved) notify('Não foi possível gravar. Verifique o espaço no aparelho.')
  pending()
  return saved
}
function init() {
  log = JSON.parse(Nagi.journal())
  for (const k of tables) {
    db[k] ??= []
    log[k] ??= []
  }
  for (const key of [
    'decks',
    'edits',
    'schedule',
    'trash',
    'stars',
    'attach',
    'paused',
    'marks',
    'markedAt',
    'mastery',
    'priorities',
    'sampleEdits',
    'fragments',
    'rich',
  ])
    log[key] ??= {}
  log.prefs = { ...defaults, ...log.prefs }
  log.library ??= []
  log.hiddenDictionaries ??= JSON.parse(Nagi.defaultHiddenDictionaries?.()||'[]')
  applyPrefs()
  const cloud = [...JSON.parse(Nagi.cloudData?.() || '[]'), ...drive.drivePeers()]
  restoreStudy(log,db,cloud)
  const merged = combine(db, log, cloud)
  const lastOrders=new Map(cards.map(c=>[c.id,c.exampleOrder||'']))
  allCards = merged.cards.map((c) => ({ ...c, ...log.edits[c.id] }))
  for(const c of allCards){
    if(lastOrders.has(c.id)&&lastOrders.get(c.id)!==(c.exampleOrder||'')){
      log.priorOrder??={}
      log.priorOrder[c.id]=lastOrders.get(c.id)
    }
  }
  cards = allCards.filter((c) => !log.trash[c.id])
  examples = merged.examples.map((x) => ({ ...x, ...log.sampleEdits[x.id] }))
  disabled = merged.suspended
  for (const [id, paused] of Object.entries(log.paused))
    if (paused) disabled.add(id)
    else disabled.delete(id)
  const byReview = new Map([...db.review_examples,...cloud.flatMap(x=>x.review_examples||[]),
    ...log.review_examples].map(x=>[x.review,x.example]))
  reviews = merged.reviews
    .map(r=>r.example || !byReview.has(r.id) ? r : {...r,example:byReview.get(r.id)})
  const history=activity(db,{...log,trash:{}},cloud)
  consumption = history.sessions
  stats = daily({sessions:consumption,reviews})
  sourceTitles=new Map(history.works.map(w=>[w.id,displayTitle(w.title)]))
  const local=new Map([...db.works,...log.library].filter(w=>asset(w.path)).map(w=>[w.id,w]))
  shelf=history.works.filter(w=>w.kind!=='Estudo'&&(local.has(w.id)||cloud.some(p=>p.works?.some(a=>a.id===w.id)))).map(w=>{
    const file=local.get(w.id),attachments=log.attach[w.id]||{}
    if(w.marks&&w.marksAt>(log.markedAt[w.id]||0)){
      log.marks[w.id]=w.marks.map(({pos,label})=>({position:pos,label}))
      log.markedAt[w.id]=w.marksAt
    }
    return {...file,...attachments,...w,title:displayTitle(w.title),path:file?.path||'',subtitle:asset(attachments.subtitle)||asset(file?.subtitle),remote:!file}
  })
  works = openShelf().sort(byRecent)
  importedIdentities=new Map((db.identifications || []).map(row=>[row.work,row]))
  importedCatalog=new Map((db.catalog || []).map(row=>[row.work,row.metadata]))
  prepare.observe(works)
  if(!Nagi.conserving?.())chapterIndex.observe(works.filter(localVideo).map(chapterJob))
  pending()
}
async function boot() {
  joyo = false
  schoolGrade = grades[0]
  activeLevel = undefined
  try {
    db = await (await fetch('nagi.json', { cache: 'no-store' })).json()
    init()
    go('home')
    const pending=Nagi.pendingFiles?.()
    if(pending&&pending!=='[]')window.filesDone('library',pending,'Importação recuperada.')
    if(!launched&&drive.account()){launched=true;void runDrive('drive-auto')}
  } catch (e) {
    $('#app').textContent = 'Não foi possível abrir a coleção. ' + e.message
  }
}
function delta(selected = []) {
  const data = { format: 'nagi/1', delta: true }
  for (const k of tables) data[k] = []
  data.lanWorks=selected.map(w=>w.id)
  if(selected.length){
    const narration=new Map((db.narration||[]).map(t=>[t.work,t.path]))
    data.narration=selected.map(w=>({work:w.id,path:asset(w.narration)||asset(narration.get(w.id))})).filter(t=>t.path)
    data.works=selected.map(w=>({
      ...workRecord(w),path:asset(w.path),cover:asset(w.cover)||asset(db.identifications?.find(x=>x.work===w.id)?.cover),subtitle:asset(w.subtitle)
    }))
  }
  return JSON.stringify(data)
}
function screen(key, html) {
  stopAudio()
  page = key
  document.body.classList.toggle('focus', key === 'reading' || key === 'session')
  document.body.dataset.page = key
  $('#nav').innerHTML = Object.entries(tabs)
    .map(([k, v]) =>
      btn(
        k,
        icon(k) + v,
        (key === k ? 'active ' : '') +
          (k === 'more'
            ? 'mobile-nav'
            : ['home', 'library', 'review', 'cards'].includes(k)
              ? ''
              : 'tablet-nav'),
      ),
    )
    .join('')
  $('#app').innerHTML = '<div class="stack">' + html + '</div>'
  window.scrollTo(0, 0)
}
let audioRequest=0
// Only fetch a cloud recording on an explicit tap. Changing cards cancels playback.
async function listenTo(row,word){
  if(!row)return
  stopAudio()
  const request=audioRequest
  const local=()=>word?asset(row.word_audio)||asset(log.edits[row.id]?.word_audio):
    asset(row.voice)||asset(log.sampleEdits[row.id]?.voice)||log.fragments[row.id]
  const key=(word?'word:':'voice:')+row.id
  if(!local()&&drive.account()&&drive.catalog().some(a=>a.slot+':'+a.id===key)){
    if(drive.running())return notify('Aguarde a sincronização para baixar o áudio.')
    notify('Baixando áudio…')
    const result=await runDrive('drive-audio',key)
    if(request!==audioRequest||!result)return
    $('#toast').hidden=true
  }
  const voice=local()||(word&&recording(row))
  if(voice)speak([voice])
  else say(word?row.reading||row.term:row.sentence)
}
function stopAudio() {
  audioRequest++
  Nagi.silence?.()
  if (audio) {
    audio._clearGap?.()
    audio.onended = audio.onerror = null
    audio.pause()
    audio._disconnect?.()
    audio = null
  }
}
function speak(files, tail = '') {
  stopAudio()
  const [clip, ...rest] = files.filter(
    (f) => asset(f?.src) || asset(f) || (typeof f === 'string' && /^data:audio\/(ogg|mpeg);base64,/.test(f)),
  )
  const src = clip?.src || clip
  if (!src) return say(tail)
  const sound = (audio = new Audio(src))
  const next = () => {
    if (audio === sound) speak(rest, tail)
  }
  sound.volume = log.prefs.volume / 100
  sound.playbackRate = log.prefs.rate
  if (log.prefs.normalize) balance(sound)
  sound.onended = sound.onerror = next
  if (clip?.src) {
    sound.onloadedmetadata = () => {
      if (audio !== sound) return
      sound.currentTime = clip.start
      sound.play().catch(next)
    }
    sound.ontimeupdate = () => {
      if (sound.currentTime >= clip.end) next()
    }
  } else sound.play().catch(next)
}
function recording(c) {
  return asset(c.word_audio) || Nagi.pronunciation?.(c.term, c.reading || '')
}
window.updateStatus = () => {
  const message = $('#update-status')
  const ready = Nagi.updateReady?.()
  if (message) {
    message.textContent = Nagi.updateMessage?.() || 'Verifique se há uma versão nova.'
    $('#app [data-action="update"]').textContent = ready ? 'Instalar atualização' : 'Verificar atualizações'
  }
  if (ready) $('#pending').textContent = 'Atualização disponível'
}
function go(key) {
  if (locked) return
  closeDialog()
  finishSession()
  init()
  if (key === 'home') return home()
  if (key === 'cards') return explorer()
  if (key === 'settings') return settings()
  if (key === 'tools') return toolsPage()
  if (key === 'trash') return trashPage()
  if (key === 'progress') return progressPage()
  if (key === 'review') return decks()
  if (key === 'library') return library()
  if (key === 'dict') return dictionary()
  const onLan=syncView==='lan'
  const net=works.filter(w=>!w.remote&&asset(w.path))
  const section=(id,heading,caption)=>'<div class="sync-info">'+icon(id)+'<div><b>'+heading+'</b><small>'+caption+'</small></div></div>'
  const metrics=[['cards','Cartões',cards.length],['review','Revisões',reviews.length],['library','Obras',works.length]]
  screen(
    'sync',
    title('sync', 'Sincronização') +
    '<div class="sync-modes">'+btn('sync-cloud',icon('sync')+'Nuvem',onLan?'':'on')+btn('sync-lan',icon('wifi')+'Rede local',onLan?'on':'')+'</div>' +
    '<div class="sync-metrics">'+metrics.map(([id,label,n])=>'<div>'+icon(id)+'<strong>'+num(n)+'</strong><small>'+label+'</small></div>').join('')+'</div>'+
    '<div class="split stack"><div class="stack">'+
    (!onLan?'<section class="box stack sync-account">'+drive.panel()+'</section>':
      '<section class="box stack sync-account"><div class="eyebrow">Computador e Android</div><h2>Conectar pela rede local</h2><p class="hint">Na mesma rede Wi-Fi, abra Nuvem no computador e escolha Transferir obras. Cole a conexão ou digite os dois campos. Se houver interrupção, reconecte com um novo código e os mesmos arquivos.</p>'+
      (Nagi.freeBytes?'<small>'+Math.floor(Nagi.freeBytes()/1048576)+' MB livres neste aparelho</small>':'')+
      '<label>Endereço<input id="address" placeholder="192.168.1.12:52120" autocomplete="off"></label><label>Código de uso único<input id="code" placeholder="Cole aqui a conexão" autocomplete="off" autocapitalize="none" spellcheck="false"></label>'+
      btn('connect', 'Conectar', 'primary') +
      '<progress hidden id="lan-progress" max="100"></progress><p role="status" id="status" class="hint"></p></section>')+
      '</div><div class="stack">'+
      (!onLan?'<section class="box stack"><h2>Automático ao abrir</h2>'+
        section('cards','Estudo','Cartões, etiquetas, agendamento e histórico de revisões.')+
        section('library','Biblioteca','Metadados, posição, marcadores e tempo de imersão, mesmo sem o arquivo.')+
        section('dict','Dicionários','Todos os pacotes, inclusive os desativados, na mesma ordem de consulta.')+
        section('audio','Pronúncias e mídias','Banco de pronúncias, áudios de palavras e frases e imagens dos cartões.')+
        btn('sync-lan',icon('wifi')+'Transferir obras pela rede local'+icon('next'),'sub')+'</section>':
        '<section class="box stack"><h2>Enviar ao computador</h2><small>Marque as obras antes de conectar. O computador deve estar em Receber do Android.</small>'+
        (net.length?'<label class="lan-search"><input type="search" id="net-query" placeholder="Buscar obra" aria-label="Buscar obra para enviar"></label><div class="net-list">'+net.map((w,i)=>
          '<label><input type="checkbox" class="net-work" value="'+i+'"><span lang="ja">'+esc(w.title)+'<small>'+esc(w.kind)+(w.bytes?' · '+Math.ceil(w.bytes/1048576)+' MB':'')+'</small></span></label>').join('')+'</div><small id="net-count">Nenhuma obra selecionada</small>':'<p class="hint">Nenhum arquivo de obra neste aparelho.</p>')+
        '<small>Pela rede local seguem apenas as obras selecionadas e seus arquivos. Os estudos são sincronizados pela nuvem.</small>'+
      btn('file', 'Abrir arquivo .nagi', 'sub') +
      '</section>')+'<section class="box stack"><div class="eyebrow">Nagi Mobile ' +
      esc(Nagi.version?.()) +
      '</div><h2>Atualizações</h2><label class="auto"><input type="checkbox" id="auto-update" ' +
      (Nagi.automatic?.() ? 'checked' : '') +
      '>Baixar novas versões automaticamente</label><small role="status" id="update-status"></small>' +
      btn('update', 'Verificar atualizações', 'sub') +
      '</section></div></div>',
  )
  window.updateStatus()
  $('#auto-update').onchange = (e) => Nagi.toggleAutomatic(e.target.checked)
  if(!onLan)return
  $('#app')._network=net
  if($('#net-query')){
    $('#net-query').oninput=e=>{
      for(const label of document.querySelectorAll('.net-list label'))label.hidden=!label.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())
    }
    $('.net-list').onchange=()=>{$('#net-count').textContent=document.querySelectorAll('.net-work:checked').length+' de '+net.length+' selecionadas'}
  }
  $('#code').oninput = () => {
    const parts = $('#code').value.trim().split(/\s+/)
    if (parts.length === 2) {
      $('#address').value = parts[0]
      $('#code').value = parts[1]
    }
  }
}
window.failed = (s) => {
  locked = false
  syncView='lan'
  go('sync')
  $('#status').textContent = s || 'Confira a conexão e tente outra vez.'
}
window.complete = async (s) => {
  locked = false
  await boot()
  notify(s)
}
function connect() {
  if(drive.running())return notify('Aguarde a sincronização em andamento.')
  const code = $('#address').value.trim() + ' ' + $('#code').value.trim()
  if (!code.trim()) return notify('Informe a conexão mostrada no computador.')
  locked = true
  $('#status').textContent = 'Transferindo… Mantenha o aplicativo aberto.'
  document.querySelectorAll('button').forEach((b) => (b.disabled = true))
  Nagi.connect(code, delta([...document.querySelectorAll('.net-work:checked')].map(el=>$('#app')._network[Number(el.value)])))
}
function listeningPractice() {
  const active=cards.filter(c=>!disabled.has(c.id)).map(c=>({...c,suspended:0}))
  const clips=examples.map(ex=>{
    const fragment=log.fragments[ex.id]
    const voice=asset(ex.voice)||asset(fragment)||
      (typeof fragment==='string' && /^data:audio\/(ogg|mpeg);base64,/.test(fragment)?fragment:'')
    return {...ex,voice}
  })
  const names=[...new Set(active.map(c=>c.deck))].sort()
  sheet('Treinar escuta','<section id="ear" class="stack">'+
    '<div class="ear-mode" role="group" aria-label="Modo de treino">'+
    '<button data-mode="listen" aria-pressed="true">Escuta</button>'+
    '<button data-mode="shadow" aria-pressed="false">Ouvir e repetir</button>'+
    '<button data-mode="write" aria-pressed="false">Ditado</button></div>'+
    '<div class="ear-filters"><select aria-label="Baralho de escuta"><option value="">Todos os baralhos</option>'+
    names.map(d=>'<option value="'+esc(d)+'">'+esc(d.replaceAll('::',' › '))+'</option>').join('')+
    '</select><button aria-pressed="false">Só erros</button></div>'+
    '<div id="ear-clip" class="stack"></div>'+
    '<small>Os cartões com erro na última revisão aparecem primeiro. Este treino preserva os intervalos e o histórico de consumo.</small></section>')
  const deck=$('#ear select'), errors=$('.ear-filters button'), panel=$('#ear-clip')
  let list=[], index=0, repeat=false, continuous=false, speed=1, mode='listen'
  const tabs=document.querySelectorAll('#ear [data-mode]')
  for (const tab of tabs) tab.onclick=()=>{
    if (mode===tab.dataset.mode) return
    mode=tab.dataset.mode
    repeat=false
    continuous=mode==='shadow'
    for (const t of tabs) t.setAttribute('aria-pressed',String(t===tab))
    show(index)
  }
  function show(n,start=false) {
    stopAudio()
    index=n
    const item=list[n]
    if (!item) {
      panel.textContent=errors.getAttribute('aria-pressed')==='true' ? 'Nenhum erro recente com áudio nesta seleção.' :
        'Crie um cartão com áudio da frase ou sincronize as gravações para começar.'
      return
    }
    const {card,ex,missed}=item
    const writing=mode==='write', shadow=mode==='shadow'
    const prompt=writing ? (canDictate(ex.sentence) ?
      '<label for="ear-text">Escreva o que ouviu</label><textarea id="ear-text" lang="ja" rows="2" maxlength="800" spellcheck="false" autocomplete="off"></textarea>'+
      '<button id="ear-check" disabled>Conferir escrita</button>' :
      '<small>Escolha uma frase de até 400 caracteres para o ditado.</small>') :
      icon('Escuta')+'<b>'+(shadow?'Repita em voz alta durante a pausa':'Ouça a frase')+'</b>'
    panel.innerHTML='<small>Frase '+(n+1)+' de '+list.length+(missed?' · Errou na última revisão':'')+'</small>'+
      '<div class="ear-prompt"><div id="ear-hidden">'+prompt+'</div>'+
      '<div id="ear-correction" role="status" hidden></div>'+
      '<div id="ear-answer" hidden><div lang="ja" class="jp">'+highlight(ex.sentence,ex.target,ex.offset16)+
      '</div><p lang="ja">'+esc(card.term+'　'+(card.reading||''))+'</p><small>'+esc(sourceTitles.get(ex.work)||card.deck)+
      '</small></div><button id="ear-reveal" class="link">Revelar frase</button></div>'+
      '<div class="ear-controls"><button aria-label="Frase anterior" '+(n?'':'disabled')+'>'+icon('back')+'</button>'+
      '<button class="primary" aria-label="Ouvir frase">'+icon('play')+'</button>'+
      '<button aria-label="Próxima frase" '+(n+1<list.length?'':'disabled')+'>'+icon('arrow')+'</button></div>'+
      '<small id="ear-rest" role="status" hidden></small>'+
      '<small id="ear-error" role="alert" hidden>Áudio indisponível. Sincronize as mídias ou passe à próxima frase.</small>'+
      '<div class="ear-options"><button aria-pressed="'+repeat+'">Repetir</button>'+
      '<button aria-pressed="'+continuous+'" '+(writing?'hidden':'')+'>Avançar ao fim</button>'+
      '<select aria-label="Velocidade da escuta">'+[.75,.9,1,1.25,1.5].map(v=>'<option value="'+v+'">'+v+'×</option>').join('')+
      '</select></div>'
    const [prev,toggle,next]=panel.querySelectorAll('.ear-controls button')
    const [loop,advance]=panel.querySelectorAll('.ear-options button'), rate=panel.querySelector('select')
    // Keep playback above the keyboard even after expanding the comparison.
    if (writing) panel.querySelector('.ear-prompt').before(panel.querySelector('.ear-controls'))
    const sound=audio=new Audio()
    sound.volume=log.prefs.volume/100
    sound.loop=repeat && !shadow
    let gap
    const rest=$('#ear-rest')
    rate.value=String(speed)
    if(log.prefs.normalize) balance(sound)
    const status=()=>{
      toggle.setAttribute('aria-label',gap?'Interromper pausa':sound.paused?'Ouvir frase':'Pausar frase')
      toggle.innerHTML=icon(!gap && sound.paused?'play':'pause')
    }
    sound._clearGap=()=>{
      clearTimeout(gap)
      gap=undefined
      rest.hidden=true
      status()
    }
    function failed(){
      if(audio===sound && panel.isConnected) {
        $('#ear-error').hidden=false
        status()
      }
    }
    function play(){
      $('#ear-error').hidden=true
      if (sound.error) sound.load()
      sound.playbackRate=speed
      sound.play().catch(failed)
    }
    sound.onplay=sound.onpause=status
    sound.onerror=failed
    sound.onended=()=>{
      if (!panel.isConnected || sound!==audio) return
      function finish(){
        if (!panel.isConnected || sound!==audio) return
        sound._clearGap()
        if (repeat) play()
        else if (continuous && n+1<list.length) show(n+1,true)
      }
      if (!shadow) return finish()
      const seconds=pauseLength(sound.duration,speed)
      rest.textContent='Sua vez · '+seconds.toLocaleString('pt-BR',{maximumFractionDigits:1})+' s'
      rest.hidden=false
      gap=setTimeout(finish,seconds*1000)
      status()
    }
    sound.preload='metadata'
    sound.src=ex.voice
    toggle.onclick=()=>gap?sound._clearGap():sound.paused?play():sound.pause()
    prev.onclick=()=>show(n-1,!sound.paused)
    next.onclick=()=>show(n+1,!sound.paused)
    rate.onchange=()=>{sound.playbackRate=speed=+rate.value}
    function modes(looping,auto){
      repeat=looping
      sound.loop=repeat && !shadow
      continuous=auto
      loop.setAttribute('aria-pressed',String(repeat))
      advance.setAttribute('aria-pressed',String(continuous))
    }
    loop.onclick=()=>modes(!repeat,false)
    advance.onclick=()=>modes(false,!continuous)
    const input=$('#ear-text'), correction=$('#ear-correction')
    if(input){
      const check=$('#ear-check')
      input.oninput=()=>{
        correction.hidden=true
        check.disabled=!canDictate(input.value)
      }
      check.onclick=()=>{
        const result=checkDictation(ex,card,input.value)
        if (!result) return
        const line=key=>'<div lang="ja">'+result.parts.map(part=>
          part.wrong?'<mark>'+esc(part[key]||'＿')+'</mark>':esc(part[key])).join('')+'</div>'
        correction.innerHTML=result.edits?
          '<b>'+result.edits+(result.edits===1?' diferença':' diferenças')+'</b>'+
          '<small>Sua escrita</small>'+line('answer')+'<small>Referência</small>'+line('expected'):
          '<b>Escrita correta</b>'
        correction.innerHTML+='<small>Frase original</small><div lang="ja">'+esc(ex.sentence)+'</div>'
        correction.hidden=false
      }
    }
    $('#ear-reveal').onclick=e=>{
      const visible=$('#ear-answer').hidden
      correction.hidden=true
      $('#ear-answer').hidden=!visible
      $('#ear-hidden').hidden=visible
      e.currentTarget.textContent=visible?'Ocultar frase':'Revelar frase'
    }
    if(start)play()
  }
  function refresh(){
    list=listeningQueue(active,clips,reviews,deck.value,errors.getAttribute('aria-pressed')==='true')
    show(0)
  }
  deck.onchange=refresh
  errors.onclick=()=>{
    errors.setAttribute('aria-pressed',String(errors.getAttribute('aria-pressed')!=='true'))
    refresh()
  }
  refresh()
}
function reinforceVocabulary(filters={}) {
  const active=cards.filter(c=>!disabled.has(c.id)).map(c=>({...c,suspended:0}))
  const names=[...new Set(active.map(c=>c.deck))].sort()
  const counts=new Map()
  for(const ex of examples)counts.set(ex.card,(counts.get(ex.card)||0)+1)
  sheet('Reforçar vocabulário','<section id="reinforce" class="stack">'+
    '<select aria-label="Baralho para reforçar"><option value="">Todos os baralhos</option>'+
    names.map(d=>'<option value="'+esc(d)+'">'+esc(d.replaceAll('::',' › '))+'</option>').join('')+
    '</select><label class="auto"><input type="checkbox"> Incluir difíceis</label>'+
    '<small>Escolha um cartão para acrescentar outra frase da biblioteca. A lista considera a última resposta de cada cartão.</small>'+
    '<div class="stack" id="reinforce-list"></div></section>')
  const select=$('#reinforce select'), include=$('#reinforce input'), panel=$('#reinforce-list')
  if(names.includes(filters.deck))select.value=filters.deck
  include.checked=!!filters.hard
  function draw() {
    const items=reinforcement(active,reviews,select.value,include.checked)
    panel.textContent=items.length?'':'Nenhum cartão de vocabulário para reforçar nesta seleção.'
    const more=document.createElement('button')
    more.textContent='Mostrar mais'
    let index=0
    function append(){
      more.remove()
      for(const {card,grade,stamp} of items.slice(index,index+24)){
        const b=document.createElement('button'), count=counts.get(card.id)||0
        b.className='example-choice'
        b.innerHTML='<b lang="ja">'+esc(card.term+'　'+card.reading)+'</b><small>'+
          esc(card.deck.replaceAll('::',' › '))+' · '+count+(count===1?' exemplo':' exemplos')+'</small><small>'+
          (grade===1?'Errei':'Difícil')+' · '+new Date(stamp).toLocaleDateString('pt-BR')+'</small>'
        b.onclick=()=>findExamples(card,false,card,{deck:select.value,hard:include.checked})
        panel.append(b)
      }
      index+=24
      if(index<items.length)panel.append(more)
    }
    more.onclick=append
    append()
  }
  select.onchange=include.onchange=draw
  draw()
}
function decks() {
  const items = getGroups()
  const total = items.reduce((sum, [, g]) => sum + g.queue.length, 0)
  const list = items
    .map(
      ([name, g], i) =>
        '<article class="deckrow"><button class="deck" data-action="begin" data-i="' +
        i +
        '" ' +
        (!g.queue.length ? 'disabled' : '') +
        '><i>' +
        icon('cards') +
        '</i><span>' +
        esc(name.replaceAll('::', ' › ')) +
        '<small>' +
        num(g.total) +
        (g.total === 1 ? ' cartão' : ' cartões') +
        '</small></span><span class="num">' +
        num(g.queue.length) +
        '</span></button>' +
        tool('deck-options', 'options', 'Configurar ' + name, i) +
        '</article>',
    )
    .join('')
  screen(
    'review',
    title('review', 'Revisar', create()) +
      '<div class="box row summary"><div><small>Disponíveis agora</small><h2>' +
      num(total) +
      (total === 1 ? ' cartão' : ' cartões') +
      '</h2></div>' +
      (total
        ? btn('study-all', icon('play') + 'Revisar tudo', 'primary')
        : btn('progress', 'Estudar JLPT', 'sub')) +
      '</div>' +
      (cards.length?'<div class="practice-actions">'+btn('listening-practice',icon('Escuta')+'Treinar escuta','sub')+
        btn('reinforce',icon('study')+'Reforçar vocabulário','sub')+'</div>':'') +
      '<div class="row"><h2>Baralhos</h2>' +
      btn('new-deck', icon('add') + 'Novo baralho', 'link') +
      '</div><div class="decks">' +
      (list || '<p class="box hint">Crie seu primeiro cartão ou escolha um tópico de estudo no JLPT.</p>') +
      '</div>' +
      '<div class="shortcuts">' +
      tile('cards', 'cards', 'Explorar cartões') +
      tile('pref', 'options', 'Opções gerais', '', 2) +
      tile('batch', 'folder', 'Importar cartões') +
      tile('sync', 'sync', 'Transferir') +
      '</div>',
  )
  $('#app')._decks = items
}
function grade(grade) {
  if (!$('#rate') || !queue.length) return
  const c = queue[0],
    now = Date.now(),
    id = uid()
  const result = schedule(c, log.schedule[c.id], prefs(c.deck), grade, now)
  const prior = log.schedule[c.id]
  log.schedule[c.id] = result
  log.reviews.push({
    id,
    card: c.id,
    stamp: now,
    grade,
    duration: Math.max(0, Math.min(600000, now - started)),
    interval: result.scheduled_days,
    due: +result.due,
    stability: result.stability,
    difficulty: result.difficulty,
    fast: 0,
    policy: 'android-fsrs6-v1',
    newCard: !c.reps,
  })
  if (ex) log.review_examples.push({ review: id, example: ex.id })
  if (!store()) {
    log.reviews.pop()
    if (ex) log.review_examples.pop()
    log.schedule[c.id] = prior
    return
  }
  queue.shift()
  dayCount++
  question()
}
function playCard(c, sample) {
  const word = recording(c),
    voice = asset(sample?.voice) || log.fragments[sample?.id]
  if (word || voice) speak([word, voice], !voice && sample?.sentence !== c.term ? sample?.sentence : '')
  else say(sample?.sentence || c.term)
}
function say(text) {
  if (text && log.prefs.tts) Nagi.speak?.(text, log.prefs.rate)
  else if (text) notify('Ative a voz japonesa em Pronúncia e áudio.')
}
window.voiceUnavailable = () =>
  notify('Confira se há uma voz japonesa instalada nas configurações de fala do Android.')
function typeset(value){
  return phrases(value).map(part=>part.trim() && part.length<=9?'<span class="jp-phrase">'+esc(part)+'</span>':esc(part)).join('')
}
function highlight(sentence, target, offset) {
  if (!target) return typeset(sentence)
  const i = sentence.startsWith(target, offset) ? offset : sentence.indexOf(target)
  return i < 0
    ? typeset(sentence)
    : typeset(sentence.slice(0, i)) + '<mark'+(target.length<=9?' class="jp-phrase"':'')+'>' + esc(target) + '</mark>' + typeset(sentence.slice(i + target.length))
}
// Keep dictionary line breaks and examples while escaping all imported text.
function definition(text) {
  return String(text || '')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((raw) => {
      const line = raw.trim()
      const sense = line.match(/^([①-⑳])\s*(.+)$/u)
      if (sense)
        return (
          '<div class="sense"><span>' +
          (sense[1].codePointAt(0) - 0x245f) +
          '</span><div>' +
          esc(sense[2]) +
          '</div></div>'
        )
      if (/^「/.test(line)) return '<div class="usage">' + esc(line) + '</div>'
      if (/^［[^］]+］/.test(line) || /【.+】$/.test(line))
        return '<div class="reading">' + esc(line) + '</div>'
      return '<div>' + esc(line) + '</div>'
    })
    .join('')
}
function cleanRich(html) {
  // Keep text and formatting only, including after backup restoration.
  const doc = document.createElement('template')
  doc.innerHTML = html
  function render(n) {
    if (n.nodeType === 3) return esc(n.textContent)
    if (n.localName === 'br') return '<br>'
    const body = Array.from(n.childNodes, render).join('')
    if (['b', 'strong', 'u', 's', 'em', 'i', 'strike', 'li', 'ul', 'ol', 'p', 'mark'].includes(n.localName))
      return '<' + n.localName + '>' + body + '</' + n.localName + '>'
    if (n.localName === 'div' || n.localName === 'span') {
      const cls = ['sense', 'usage', 'reading'].find((c) => n.classList.contains(c))
      return '<' + n.localName + (cls ? ' class="' + cls + '"' : '') + '>' + body + '</' + n.localName + '>'
    }
    return body
  }
  return render(doc.content)
}
function displayDefinition(c) {
  const rich = log.rich[c.id]
  return rich && rich.plain === c.definition ? cleanRich(rich.html) : c.rich && cleanRich(c.rich).trim() || definition(c.definition)
}
function fillDefinition(text, card) {
  const el = $('#definition')
  el.innerHTML = card ? displayDefinition(card) : definition(text)
  el._original = text
  el._changed = false
  el.oninput = () => (el._changed = true)
  el.ondrop = (e) => e.preventDefault()
  el.onpaste = (e) => {
    e.preventDefault()
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
  }
}
const toolbar = () =>
  '<div class="editor"><div class="toolbar">' +
  [
    ['bold', '<b>G</b>', 'Negrito'],
    ['italic', '<em>I</em>', 'Itálico'],
    ['underline', '<u>S</u>', 'Sublinhado'],
    ['strikeThrough', '<s>S</s>', 'Tachado'],
    ['insertUnorderedList', '•', 'Lista'],
    ['insertOrderedList', '1.', 'Lista numerada'],
    ['removeFormat', 'Tx', 'Limpar formatação'],
  ]
    .map(
      ([command, text, label]) =>
        '<button aria-label="' + label + '" data-format="' + command + '">' + text + '</button>',
    )
    .join('') +
  '</div><div role="textbox" aria-label="Definição" class="meaning" contenteditable="true" spellcheck="false" id="definition"></div></div>'
document.addEventListener('pointerdown', (e) => {
  const button = e.target.closest('[data-format]')
  if (!button || !$('#definition')) return
  e.preventDefault()
  $('#definition').focus()
  document.execCommand(button.dataset.format, false)
})
function saveFormat(id, plain) {
  const field = $('#definition')
  if (field._changed) log.rich[id] = { plain, html: cleanRich(field.innerHTML) }
  else if (log.rich[id]?.plain !== plain) delete log.rich[id]
}
function question(answer = false, step = 0) {
  const c = queue[0]
  if (!c) {
    go('review')
    return notify(dayCount + (dayCount === 1 ? ' resposta registrada.' : ' respostas registradas.'))
  }
  if (!answer) {
    started = Date.now()
    typed = ''
    idx = 0
  }
  const samples = sampleList(c)
  idx = (idx + step + samples.length) % (samples.length || 1)
  ex = samples[idx]
  const sentence = ex ? highlight(ex.sentence, ex.target, ex.offset16) : ''
  const p = prefs(c.deck)
  if (answer && !step) typed = $('#typed')?.value.trim() || ''
  const grammar = c.kind === 'grammar'
  const more =
    answer && samples.length > 1
      ? '<div class="row">' +
        btn('prev', '←', 'sub') +
        '<small>' +
        (idx + 1) +
        ' / ' +
        samples.length +
        '</small>' +
        btn('next', '→', 'sub') +
        '</div>'
      : ''
  const translation = ex && db.anki_context?.find((x) => x.example === ex.id)?.translation
  const origin = ex && sourceTitles.get(ex.work)
  const image = answer && asset(ex?.image)
  const label =
    answer || !sentence || grammar || p.front !== 'Frase'
      ? '<div class="headword" lang="ja">' +
        (answer && c.reading && c.reading !== c.term ? '<b>' + esc(c.reading) + '</b>' : '') +
        '<div class="term">' +
        esc(!answer && p.front === 'Leitura' ? c.reading || c.term : c.term) +
        (answer ? tool('listen-card','sound','Ouvir palavra',cards.findIndex(x=>x.id===c.id)) : '') +
        '</div>' +
        '</div>'
      : ''
  const content =
    '<div class="context' +
    (image ? ' illustrated' : '') +
    '">' +
    label +
    (image ? '<img src="' + image + '" alt="Cena da obra">' : '') +
    '</div>' +
    (sentence && (answer || p.front === 'Frase') ? '<div lang="ja" class="jp">' + sentence + (answer ? tool('listen-example','sound','Ouvir frase', examples.indexOf(ex)) : '') + '</div>' : '') +
    (answer && translation ? '<small>' + esc(translation) + '</small>' : '') +
    (answer && origin ? '<small class="origin">' + esc(origin) + '</small>' : '') +
    more +
    (answer
      ? '<div class="line meaning">' +
        (c.source ? '<span class="dictionary">' + esc(c.source) + '</span>' : '') +
        '<div lang="ja">' +
        displayDefinition(c) +
        '</div></div>'
      : '')
  screen(
    'session',
    '<div class="row">' +
      btn('review', '← Baralhos') +
      '<small>' +
      num(queue.length) +
      (queue.length === 1 ? ' restante' : ' restantes') +
      '</small>' +
      btn('inspect', icon('dict') + ' Consultar') +
      '</div><section class="box card stack' +
      (answer ? ' revealed' : '') +
      '"><small>' +
      esc(c.deck.replaceAll('::', ' › ')) +
      '</small>' +
      content +
      (p.writing && !answer
        ? '<label>Sua resposta<input id="typed" autocomplete="off" lang="ja"></label>'
        : typed
          ? '<p lang="ja">Sua resposta · ' + esc(typed) + '</p>'
          : '') +
      '</section><div class="actions">' +
      (answer
        ? '<span id="rate" hidden></span>' +
          btn('again', 'Errei', 'again') +
          (p.grades === 'Quatro' ? btn('hard', 'Difícil', 'sub') : '') +
          btn('good', 'Bom', 'good') +
          (p.grades === 'Quatro' ? btn('easy', 'Fácil', 'sub') : '')
        : btn('answer', 'Mostrar resposta', 'primary')) +
      '</div>',
  )
  if (answer && p.auto && !step) playCard(c, ex)
}
function home() {
  const w = works.find((w) => !w.remote&&w.status === 'Em andamento') || works.find(w=>!w.remote)
  const active = works.filter((item) => !item.remote && item !== w && item.status === 'Em andamento').slice(0, 4)
  const heading = title('home', 'Início', addWork())
  const due = dueCount()
  const hero = w
    ? '<section class="hero">' +
      (cover(w) ? '<div class="backdrop" style="background-image:url(' + cover(w) + ')"></div>' : '') +
      '<div><span class="badge">' +
      icon(w.kind) +
      esc(w.kind) +
      '</span><h2 lang="ja">' +
      esc(w.title) +
      '</h2><p>' +
      esc(w.progress || w.status) +
      '</p>' +
      btn(
        'read',
        icon('play') + (w.position || w.progress ? 'Continuar' : 'Abrir'),
        'resume',
        works.indexOf(w),
      ) +
      '</div><div class="cover">' +
      art(w) +
      '</div></section>'
    : '<section class="hero welcome"><div><span class="badge">' +
      icon('library') +
      'Biblioteca</span><h2>Estude japonês no seu ritmo</h2><p>Abra um livro, um mangá ou uma gravação para começar.</p>' +
      btn('import', icon('folder') + 'Escolher arquivos', 'resume', 'library') +
      '</div>' +
      icon('Novel') +
      '</section>'
  screen(
    'home',
    heading +
      '<div class="dashboard">' +
      hero +
      dailyView(stats, log.prefs.goal, due) +
      '</div>' +
      (active.length
        ? '<div class="row"><h2>Em andamento</h2>' +
          btn('library', 'Ver biblioteca' + icon('next'), 'link') +
          '</div><div class="ongoing">' +
          active
            .map((item) =>
              btn(
                'read',
                '<div class="cover">' +
                  art(item) +
                  '</div><span><small>' +
                  icon(item.kind) +
                  esc(item.kind) +
                  '</small><b lang="ja">' +
                  esc(item.title) +
                  '</b><small>' +
                  esc(item.progress || item.status) +
                  '</small><em>Retomar ' +
                  icon('arrow') +
                  '</em></span>',
                'current',
                works.indexOf(item),
              ),
            )
            .join('') +
          '</div>'
        : '') +
      '<h2 class="section">Acesso rápido</h2><div class="shortcuts">' +
      tile('create', 'create', 'Criar cartão') +
      tile('dict', 'dict', 'Dicionário') +
      tile('review', 'review', 'Revisar', due ? due + ' na fila' : 'Baralhos') +
      tile('progress', 'study', 'Estudar JLPT', log.prefs.level) +
      '</div>',
  )
}
function localPassages(w) {
  return (db.passages||[]).filter(r=>r.work===w.id).sort((a,b)=>a.line-b.line)
}
async function studyProfile(w,index,active){
  const path=asset(w.path)
  if(!path)return null
  const comic=w.kind==='Mangá', src={w}
  let lines, total, span=0
  if(comic){
    const rows=(db.pages||[]).filter(p=>p.work===w.id)
    if(!rows.length)return null
    lines=rows.sort((a,b)=>a.number-b.number).map(p=>p.body)
    total=/\.(png|jpeg|jpg|webp)$/i.test(path)?1:Nagi.pages(path)
  }else{
    await loadText(src,localPassages(w))
    lines=src.cues?src.cues.map(c=>c.body):src.lines
    if(src.cues?.length>1)span=src.cues[src.cues.length-1].position-src.cues[0].position
  }
  const text=lines.filter(s=>s?.trim())
  if(!text.length)return null
  let characters=0
  for(let i=0;i<text.length;i++) {
    if(i%1000===0) {
      await new Promise(resolve=>setTimeout(resolve,0))
      if(!active())return null
    }
    characters+=lengthOf(text[i])
  }
  return profileAsync(text,{timed:!!src.cues,comic,span,characters,readable:text.length,
    total:Math.max(total||0,lines.length)},index,active)
}
async function workCoverage(i){
  const w=works[i]
  sheet('Vocabulário da obra','<div class="stack" id="work-profile"><strong lang="ja">'+esc(w.title)+
    '</strong><div class="stack" role="status">Analisando o vocabulário…</div></div>')
  const panel=$('#work-profile [role=status]')
  try{
    const p=await studyProfile(w,wordKnowledge(cards,log.mastery),()=>panel.isConnected)
    if(!panel.isConnected)return
    if(!p){
      panel.textContent='Sem texto japonês disponível. Confira o arquivo, as legendas ou o OCR desta obra.'
      return
    }
    panel.innerHTML='<div class="coverage-score"><b>'+percent(p.rate)+'</b> de cobertura pessoal'+
      '<progress aria-label="Cobertura pessoal" value="'+p.familiar+'" max="'+p.occurrences+'"></progress>'+
      '<span>'+num(p.familiar)+' de '+num(p.occurrences)+' ocorrências familiares</span></div>'+
      '<small>'+scopeLabel(p)+'</small>'+(p.density?'<small>'+paceLabel(p)+'</small>':'')+
      '<small>Estimativa pelo seu vocabulário dominado. Nomes e leituras incertas podem aparecer entre os termos a estudar.</small>'+
      '<b>'+num(p.missing.length)+' termos distintos a estudar</b>'
    if(!p.missing.length)return
    const list=document.createElement('div'), more=document.createElement('button')
    list.className='profile-words'
    panel.append(list,more)
    let offset=0
    function expand(){
      list.insertAdjacentHTML('beforeend',p.missing.slice(offset,offset+24).map(([term,n])=>
        '<span lang="ja">'+esc(term)+' <small>'+n+'×</small></span>').join(''))
      offset+=24
      if(offset>=p.missing.length)more.remove()
      more.textContent='Mostrar mais'
    }
    more.className='sub'
    more.textContent='Ver termos por frequência'
    more.onclick=expand
  }catch{panel.textContent='Não foi possível ler o texto local. Confira o arquivo da obra.'}
}
function library() {
  screen(
    'library',
    title('library', 'Biblioteca', addWork()) +
      (works.length
        ? '<div class="search">' +
          icon('search') +
          '<input id="query" type="search" placeholder="Buscar na biblioteca" aria-label="Buscar na biblioteca"></div><div class="filters library-order">' +
          select(
            'kind',
            [['', 'Todos os tipos'], ...[...new Set(works.map((w) => w.kind))].map((k) => [k, k])],
            '',
            'Formato',
          ) +
          select(
            'order',
            [
              ['recent', 'Recentes'],
              ['fit', 'Adequação ao meu nível'],
              ['title', 'Título'],
              ['star', 'Favoritos'],
              ['done', 'Concluídos'],
            ],
            '',
            'Ordenação',
          ) +
          '</div><div id="study-routes"></div><div class="grid" id="shelf"></div>'
        : '<div class="box stack"><h2>Monte sua biblioteca</h2><p class="hint">Escolha um ou mais arquivos no aparelho. Você pode associar uma capa, legenda ou narração depois.</p>' +
          tile('import', 'folder', 'Selecionar arquivos', 'EPUB, CBZ, PDF, vídeo e áudio', 'library') +
          tile('import','folder','Importar pasta de vídeos','Episódios e legendas da mesma pasta','libraryFolder') + folderActions() +
          '</div>'),
  )
  if (!works.length) return
  let serial=0, index
  const table=new Map()
  const routes=$('#study-routes')
  const draw = async () => {
    const ticket=++serial
    routes.replaceChildren()
    const mode = $('#order').value,
      q = $('#query').value.trim().toLowerCase()
    const list = works.filter(
      (w) =>
        w.title.toLowerCase().includes(q) &&
        (!$('#kind').value || w.kind === $('#kind').value) &&
        (mode !== 'star' || log.stars[w.id]) &&
        (mode !== 'done' || w.status === 'Concluída'),
    )
    if (mode === 'title') list.sort((a, b) => a.title.localeCompare(b.title, 'ja'))
    if(mode==='fit' && list.length) {
      index??=wordKnowledge(cards,log.mastery)
      for(const [j,w] of list.entries()){
        if(table.has(w.id))continue
        routes.textContent='Analisando o vocabulário local · '+(j+1)+' de '+list.length
        await new Promise(resolve=>setTimeout(resolve,0))
        if(ticket!==serial || !routes.isConnected)return
        try{
          const p=await studyProfile(w,index,()=>ticket===serial && routes.isConnected)
          if(ticket===serial)table.set(w.id,p)
        }catch{if(ticket===serial)table.set(w.id,null)}
        if(ticket!==serial || !routes.isConnected)return
      }
      const effort=w=>table.get(w.id)?.effort??Infinity
      list.sort((a,b)=>effort(a)-effort(b))
      const {now,next}=recommend(list.filter(w=>!w.remote).map(w=>({w,profile:table.get(w.id)})))
      routes.innerHTML=[now,next].map((row,j)=>row?btn('coverage',
        '<b>'+icon(j?'study':'library')+(j?'Para avançar':'Para acompanhar agora')+'</b>'+
        '<strong lang="ja">'+esc(row.w.title)+'</strong><small>'+percent(row.profile.rate)+' de cobertura · '+
        num(row.profile.missing.length)+' termos a estudar</small>'+
        (row.profile.density?'<small>'+paceLabel(row.profile)+'</small>':''),'route-choice',works.indexOf(row.w)):'').join('')+
        '<small>'+(now?'Ordem por cobertura pessoal e ritmo estimado. Toque na sugestão para ver o vocabulário.':
          'Sem texto suficiente para recomendar. Confira as legendas e os arquivos locais.')+'</small>'
    }
    $('#shelf').innerHTML =
      list
        .map((w) => {
          const i = works.indexOf(w)
          return (
            '<article>' +
            btn(
              'read',
              '<div class="cover">' + art(w) + '</div><span lang="ja">' + esc(w.title) + '</span>',
              'work',
              i,
            ) +
            '<div class="row"><small>' +
            (log.stars[w.id] ? '★ ' : '') +
            esc(w.kind) + (mode==='fit' && table.get(w.id)?' · '+percent(table.get(w.id).rate):'') +
            '</small>' +
            (w.remote?tool('sync-lan','wifi','Transferir pela rede local',i):tool('work', 'more', 'Gerenciar ' + w.title, i)) +
            '</div><small>' +
            esc([w.remote?'Sem arquivo local':'',w.status === 'Concluída' ? w.status : w.progress].filter(Boolean).join(' · ')) +
            '</small></article>'
          )
        })
        .join('') || '<p class="hint">Nenhum resultado.</p>'
  }
  $('#query').oninput = $('#order').onchange = $('#kind').onchange = draw
  draw()
}
function activitySummary(w) {
  const rows=consumption.filter(s=>s.work===w.id).sort((a,b)=>b.stamp-a.stamp)
  const sum=key=>rows.reduce((n,s)=>n+s[key],0)
  const duration=seconds=>seconds<60?seconds+' s':(seconds>=3600?Math.floor(seconds/3600)+' h ':'')+Math.floor(seconds/60%60)+' min'
  const local=w.details?.identity?.local||{}, result=w.details?.identity?.result||{}
  const tracking=w.details?.tracking
  const info=[w.kind,local.author||result.author,local.year||result.year,w.status,w.progress].filter(Boolean)
  const metrics=[['Sessões',num(rows.length)],['Imersão',duration(sum('seconds'))]]
  if(sum('listening'))metrics.push(['Escuta',duration(sum('listening'))])
  if(sum('pages'))metrics.push(['Páginas',num(sum('pages'))])
  if(sum('chars'))metrics.push(['Caracteres',num(sum('chars'))])
  if(w.marks?.length)metrics.push(['Marcadores',num(w.marks.length)])
  const synopsis=result.synopsis||result.description
  return '<section class="work-history"><strong lang="ja">'+esc(w.title)+'</strong><small>'+esc(info.join(' · '))+'</small>'+
    (tracking?.total?'<small>'+esc([tracking.units||0,'de',tracking.total,tracking.unit].join(' '))+'</small>':'')+
    '<div class="work-totals">'+metrics.map(([name,value])=>'<div><b>'+esc(value)+'</b><small>'+name+'</small></div>').join('')+'</div>'+
    (typeof synopsis==='string'&&synopsis?'<details><summary>Sinopse</summary><p>'+esc(synopsis)+'</p></details>':'')+
    (tracking?.notes?'<details><summary>Notas</summary><p>'+esc(tracking.notes)+'</p></details>':'')+
    (rows.length?'<details><summary>Histórico recente</summary>'+rows.slice(0,10).map(r=>
      '<div class="row"><small>'+esc(new Date(r.stamp).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}))+'</small><b>'+duration(r.seconds)+'</b></div>').join('')+'</details>':'')+
    '</section>'
}
function chapterStatus(w) {
  const report=chapterIndex.read(chapterJob(w))
  const labels=report?.sections?.map(m=>m.label+' · '+fmt(m.start)+' – '+fmt(m.end)) || []
  if(report?.issue)labels.push(report.issue==='file'?'Arquivo indisponível':'AniSkip indisponível')
  return labels.join(' • ') || (report?'Nenhuma marcação compatível':'Identificar capítulos do vídeo')
}
function chapterPanel(i) {
  const w=works[i]
  if(!localVideo(w))return
  const group=groupImports(works.filter(localVideo)).find(rows=>rows.some(row=>row.id===w.id)) || [w]
  const job=chapterJob(w)
  const info = !job.online ? 'A consulta online está desativada. Serão usados os capítulos do arquivo.'
    : !job.mal || !job.episode ? 'Para consultar o AniSkip, identifique a série e confira o número do episódio.'
    : 'O Nagi lê os capítulos do vídeo e consulta o AniSkip pelo ID da série, número do episódio e duração.'
  sheet('Capítulos do episódio','<strong lang="ja">'+esc(w.title)+'</strong>'+
      '<div id="episode-status" role="status">'+esc(chapterStatus(w))+'</div>'+
      '<p class="hint">'+info+'</p>'+
      '<button type="button" id="scan-one" class="primary">'+icon('refresh')+'Analisar episódio</button>'+
      (group.length>1?'<button type="button" id="scan-all">Analisar '+group.length+' vídeos</button>':''))
  const label=$('#episode-status'),one=$('#scan-one'),all=$('#scan-all')
  async function scan(list){
    one.disabled=true
    if(all)all.disabled=true
    let count=0,found=0,issues=0
    for(const item of list){
      label.textContent='Analisando vídeo '+(++count)+' de '+list.length+'…'
      const report=await chapterIndex.analyze(chapterJob(item),true)
      if(report.marks.length)found++
      if(report.issue)issues++
    }
    label.textContent=chapterStatus(w)+(list.length>1?' • '+found+' de '+list.length+' vídeos com marcações.'+
        (issues?' Análise incompleta em '+issues+'.':''):'')
    one.disabled=false
    if(all)all.disabled=false
  }
  one.onclick=()=>scan([w])
  if(all)all.onclick=()=>scan(group)
}

function manageWork(i) {
  const w = works[i]
  sheet(
    'Detalhes da obra',
    activitySummary(w) + preparationView(w,i) +
      (w.alternatives?.length?btn('compare-subs','Conferir legendas','primary',i):'') + '<label>Título<input id="work-title" value="' +
      esc(w.title) +
      '" maxlength="240"></label>' +
      select(
        'work-state',
        ['Em andamento', 'Concluída', 'Pausada'].map((v) => [v, v]),
        w.status,
        'Estado',
      ) +
      '<label class="auto"><input type="checkbox" id="favorite" ' +
      (log.stars[w.id] ? 'checked' : '') +
      '>Favorita</label>' +
      btn('save-work', 'Salvar alterações', 'primary', i) +
      '<div class="list">' +
      tile('coverage','study','Vocabulário da obra','Cobertura pessoal e termos por frequência',i) +
      tile('identify-work','search', w.details?.identity?.result?'Atualizar metadados':'Identificar obra', 'Pesquisar nos catálogos e escolher a capa',i) +
      (localVideo(w)?tile('chapters','Vídeo','Capítulos do episódio',chapterStatus(w),i):'') +
      tile('cover', 'library', w.cover ? 'Trocar capa' : 'Adicionar capa', 'JPG, PNG ou WebP', i) +
      (['Vídeo', 'Escuta', 'Novel'].includes(w.kind)
        ? tile('subtitle', 'text', w.subtitle ? 'Trocar legenda' : 'Vincular legenda', 'SRT, VTT ou ASS', i)
        : '') +
      (w.kind === 'Novel' ? tile('narration', 'audio', 'Vincular audiolivro', 'Narração local', i) : '') +
      '</div>' +
      btn('trash-work', icon('trash') + 'Mover para a lixeira', 'again', i),
  )
}
function workRecord(w) {
  const { id, title, kind, position, progress, status, changed } = w
  return { id, title, kind, position, progress, status, changed, path: '', cover: '', subtitle: '',
    ...(w.detailsAt && w.details ? {details:w.details,detailsAt:w.detailsAt} : {}) }
}
function identifyWorks(groups) {
  identifyGroups(groups,{sheet,commit(changes){
    if(!changes.length){
      go('library')
      if(drive.account())void runDrive('drive-auto')
      return true
    }
    const previous=log.works
    const affected=new Set(changes.map(w=>w.id))
    log.works=previous.filter(w=>!affected.has(w.id)).concat(changes.map(workRecord))
    if(!store(false)){log.works=previous;return false}
    return true
  }})
}
window.fileProgress = () => {
  locked = true
  notify('Processando arquivos…')
}
function compareImports(rows,done){
  const w=rows.find(w=>w.alternatives?.length)
  if(!w)return done()
  compare(w,{sheet,fmt,asset,choose(path){
    const file=log.library.find(f=>f.id===w.id)
    if(!file)return
    file.subtitle=path
    delete file.alternatives
    if(log.attach[w.id])delete log.attach[w.id].subtitle
    if(!store(false))return
    go('library')
    compareImports(rows.filter(x=>x.id!==w.id),done)
  }})
}
function folderActions(){
  if(!Nagi.checkFolder)return ''
  return Nagi.hasFolder()?tile('recheck','refresh','Conferir pasta acompanhada','Importar somente arquivos novos ou atualizados')+
    tile('forget-folder','close','Parar de acompanhar','Manter as obras já importadas'):
    tile('import','folder','Acompanhar uma pasta','Permitir novas conferências neste aparelho','watch')
}
window.filesDone = (kind, data, message) => {
  locked = false
  const rows = JSON.parse(data)
  if(kind==='reference')return fileReference(rows[0],rows[1],message)
  if (kind === 'library') {
    for (const row of rows) {
      const w = { ...row, position: 0, progress: '', status: 'Em andamento', cover: '', subtitle: asset(row.subtitle) }
      if(log.library.some(f=>f.id===row.id))continue
      log.library.push(w)
      log.works.push(workRecord(w))
    }
    if(!store(false))return
    Nagi.acceptedFiles?.()
    go('library')
    const ids=new Set(rows.map(w=>w.id))
    compareImports(works.filter(w=>ids.has(w.id)),()=>{
      if(Nagi.catalogue?.() && rows.length)identifyWorks(groupImports(works.filter(w=>ids.has(w.id))))
      else if(drive.account())void runDrive('drive-auto')
    })
  } else if (['subtitle', 'narration', 'cover'].includes(kind)) {
    for (const row of rows) (log.attach[row.work] ??= {})[kind] = row.path
    store(false)
    go('library')
  } else if (kind === 'dictionary') {go('dict');scheduleDrive()}
  notify(
    message ||
      (kind === 'library'
        ? rows.length + (rows.length === 1 ? ' obra adicionada.' : ' obras adicionadas.')
        : 'Arquivo vinculado.'),
  )
}
function settings() {
  screen(
    'settings',
    title('settings', 'Configurações') +
      '<div class="columns"><section class="list">' +
      sections
        .slice(0, 4)
        .map(([id, label, hint], i) => tile('pref', id, label, hint, i))
        .join('') +
      '</section><section class="list">' +
      sections
        .slice(4)
        .map(([id, label, hint], i) => tile('pref', id, label, hint, i + 4))
        .join('') +
      tile('dict', 'dict', 'Dicionários', 'Importação e fontes de consulta') +
      tile('providers','search','Identificação de obras','AniList, TVmaze, TMDB e códigos IMDb') +
      tile('tools', 'data', 'Dados e backup', 'Arquivos, restauração e lixeira') +
      tile('sync', 'sync', 'Sincronização e atualizações', 'Nagi Mobile ' + (Nagi.version?.() || '')) +
      tile('notices', 'info', 'Créditos e licenças') +
      '</section></div>',
  )
}
function batchImport() {
  const names = [...new Set([log.prefs.defaultDeck, ...Object.keys(log.decks), ...cards.map((c) => c.deck)])]
  sheet(
    'Importar cartões',
    '<p class="hint">Cole linhas de uma planilha com as colunas palavra, leitura, definição e frase. Separe as colunas com tabulação. A frase é opcional.</p>' +
      '<label>Baralho' +
      select(
        'batch-deck',
        names.map((v) => [v, v]),
        names[0],
        'Baralho',
      ) +
      '</label><label>Cartões<textarea id="batch" rows="8"></textarea></label>' +
      '<p id="batch-info" class="hint"></p>' +
      btn('batch-save', 'Importar cartões', 'primary'),
  )
  const input = $('#batch')
  const parse = () => {
    let skipped = 0
    const seen = new Set(cards.map((c) => JSON.stringify([c.term, c.reading, c.definition, c.deck])))
    const deck = $('#batch-deck').value
    const rows = []
    for (const row of input.value.split(/\r?\n/)) {
      const fields = row.split('\t').map((v) => v.trim())
      const [term, read, definition, sentence] = fields
      const reading = read || term,
        key = JSON.stringify([term, reading, definition, deck])
      if (!row.trim()) continue
      if (
        !term ||
        !definition ||
        fields.length > 4 ||
        term.length > 180 ||
        seen.has(key) ||
        (/^(palavra|termo)$/i.test(term) && /^leitura$/i.test(read))
      ) {
        skipped++
        continue
      }
      rows.push({ term, reading, definition, sentence: sentence || term, deck })
      seen.add(key)
    }
    $('#batch-info').textContent =
      rows.length > 2000
        ? 'Importe até 2.000 cartões por vez.'
        : rows.length + ' para importar · ' + skipped + ' inválidos ou repetidos'
    $('[data-action=batch-save]').disabled = !rows.length || rows.length > 2000
    input._rows = rows
  }
  input.oninput = $('#batch-deck').onchange = parse
  parse()
}
function importCards() {
  const rows = $('#batch')._rows,
    now = Date.now()
  if (!rows.length || rows.length > 2000) return
  if (!log.works.some((w) => w.id === mobileSource.id)) log.works.push({ ...mobileSource })
  for (const { term, reading, definition, sentence, deck } of rows) {
    const id = uid(),
      target = sentence.includes(term) ? term : sentence
    log.cards.push({
      id,
      term,
      reading,
      deck,
      definition,
      labels:'',
      sense: 'android:' + id,
      kind: 'term',
      mastery: '',
      created: now,
      word_audio: '',
      word_synth: 0,
      source: 'Importado',
      due: 0,
      reps: 0,
      last_review: 0,
      stability: null,
      difficulty: null,
      fast: null,
    })
    log.examples.push({
      id: uid(),
      card: id,
      work: mobileSource.id,
      sentence,
      target,
      offset16: sentence.indexOf(target),
      pos: 0,
      image: '',
      voice: '',
      synth: 0,
      created: now,
    })
  }
  if (!store()) {
    init()
    return
  }
  go('cards')
  notify('Importação concluída.')
}
function toolsPage() {
  screen(
    'tools',
    title('tools', 'Ferramentas') +
      '<div class="columns"><section class="stack"><h2>Importar</h2><div class="list">' +
      tile('batch', 'cards', 'Importar cartões', 'Colar de uma planilha') +
      tile('import', 'library', 'Adicionar obras', 'Arquivos do aparelho', 'library') +
      tile('import', 'dict', 'Instalar dicionário', 'Pacote Yomitan em ZIP', 'dictionary') +
      tile('file', 'download', 'Carregar pacote .nagi', 'Coleção, dicionários ou pronúncias') +
      tile(
        'library',
        'audio',
        'Vincular arquivos',
        'Abra o menu da obra para escolher uma capa, narração ou legenda.',
      ) +
      '</div></section><section class="stack"><h2>Minha coleção</h2><div class="list">' +
      tile('import', 'data', 'Criar backup', 'Cartões, mídias, dicionários e preferências', 'backup') +
      tile('restore', 'backup', 'Restaurar backup', 'Selecionar arquivo .nagibak') +
      tile('sync', 'sync', 'Transferir dados', 'Nuvem ou rede local') +
      tile('trash', 'trash', 'Lixeira', 'Recuperar cartões e obras') +
      '</div></section></div>',
  )
}
function trashPage() {
  const items = [...allCards, ...shelf].filter((c) => log.trash[c.id])
  screen(
    'trash',
    title('trash', 'Lixeira') +
      '<div class="list">' +
      (items
        .map((c, i) => tile('recover', 'backup', c.title || c.term, 'Restaurar · ' + (c.deck || c.kind), i))
        .join('') || '<p class="empty">A lixeira está vazia.</p>') +
      '</div>',
  )
  $('#app')._trash = items
}
function sampleList(c){
  return arrange(examples.filter(e=>e.card===c.id),c.exampleOrder)
}
function moveSample(c,order){
  log.priorOrder??={}
  log.priorOrder[c.id]=c.exampleOrder||''
  log.edits[c.id]={...log.edits[c.id],exampleOrder:order}
  const local=log.cards.find(x=>x.id===c.id)
  if(local)local.exampleOrder=order
  const ok=store()
  init()
  const i=cards.findIndex(x=>x.id===c.id)
  if(ok&&i>=0)cardDetails(i)
}
let lastFix
async function maintenance(selection){
  const ids=new Set(selection.map(c=>c.id))
  const refs=[]
  for(const c of selection)if(asset(c.word_audio))refs.push(['word:'+c.id,c.word_audio])
  for(const e of examples)if(ids.has(e.card)){
    for(const k of ['image','voice'])if(asset(e[k]))refs.push([k+':'+e.id,e[k],e.id])
  }
  sheet('Manutenção de cartões','<p id="inspect-wait">Conferindo arquivos…</p>')
  const wait=$('#inspect-wait'),broken=[]
  if(Nagi.mediaSizes)for(let i=0;i<refs.length;i+=128){
    if(!wait.isConnected)return
    const group=refs.slice(i,i+128)
    JSON.parse(Nagi.mediaSizes(JSON.stringify(group.map(x=>x[1])))).forEach((size,j)=>{
      if(size<44)broken.push(group[j][0])
      if(size>=0&&size<44&&group[j][2])broken.push('empty:'+group[j][2])
    })
    if(i%512===0)await new Promise(done=>setTimeout(done,0))
  }
  if(!wait.isConnected)return
  function change(r,revert=false){
    const e=examples.find(x=>x.id===r.id)
    if(!e||e.card!==r.card||e.sentence!==r.sentence||e.target!==r.target||e.offset16!==(revert?r.to:r.from)||log.trash[r.card]){
      notify('O cartão mudou. Confira novamente.')
      return
    }
    const offset16=revert?r.from:r.to
    log.sampleEdits[r.id]={...log.sampleEdits[r.id],offset16}
    const local=log.examples.find(x=>x.id===r.id)
    if(local)local.offset16=offset16
    if(store())lastFix=revert?undefined:r
    init()
    render()
  }
  let key='',index=0
  function render(){
    const scope=cards.filter(c=>ids.has(c.id))
    const report=diagnose(scope,examples,reviews,works,broken)
    const list=report.filter(r=>!key||r.issues.includes(key))
    index=Math.min(index,Math.max(0,list.length-1))
    const row=list[index]
    sheet('Manutenção de cartões','<div class="stack"><small>'+report.length+' de '+scope.length+' cartões para conferir</small>'+
      '<select aria-label="Filtrar diagnóstico" id="issue">'+['',...Object.keys(checks)].map(k=>'<option value="'+k+'" '+(k===key?'selected':'')+'>'+(checks[k]?.[0]||'Todos')+' · '+(k?report.filter(r=>r.issues.includes(k)).length:report.length)+'</option>').join('')+'</select>'+
      (row?'<div class="row"><button class="sub" id="care-back" '+(!index?'disabled':'')+'>Anterior</button><small>'+(index+1)+' / '+list.length+'</small><button class="sub" id="care-next" '+(index+1>=list.length?'disabled':'')+'>Próximo</button></div>'+
      '<h2 lang="ja">'+esc(row.card.term)+' · '+esc(row.card.reading)+'</h2>'+
      row.issues.map(k=>'<div class="line"><strong>'+checks[k][0]+'</strong><p>'+checks[k][1]+'</p></div>').join('')+
      row.fixes.map((r,i)=>'<div class="jp">'+highlight(r.sentence,r.target,r.to)+'</div><button class="primary" data-fix="'+i+'">Reposicionar destaque · '+(r.from+1)+' → '+(r.to+1)+'</button>').join('')+
      '<button class="sub" id="care-open">Abrir cartão</button>':'<p>Nenhuma pendência neste filtro.</p>')+
      (lastFix?'<button id="care-undo" class="sub">Desfazer último ajuste</button>':'')+'</div>')
    $('#issue').onchange=e=>{key=e.target.value;index=0;render()}
    if(lastFix)$('#care-undo').onclick=()=>change(lastFix,true)
    if(!row)return
    $('#care-back').onclick=()=>{index--;render()}
    $('#care-next').onclick=()=>{index++;render()}
    $('#care-open').onclick=()=>cardDetails(cards.indexOf(row.card))
    document.querySelectorAll('[data-fix]').forEach(el=>el.onclick=()=>change(row.fixes[+el.dataset.fix]))
  }
  render()
}
function explorer() {
  const remote=remoteVoices()
  const used = new Set(cards.map((c) => c.id))
  const folders = [...new Set(cards.map(c => c.deck))].sort()
  const workCards = new Map(), sources = new Map()
  const byId = new Map([...db.works,...log.works,...shelf].map(w=>[w.id,w]))
  for(const e of examples){
    const w=byId.get(e.work)
    if(!w || !used.has(e.card) || !sourceTitles.has(e.work) || e.work===mobileSource.id)continue
    const name=seriesName(w.title)
    const key=JSON.stringify([w.kind,name.normalize('NFKC')])
    if(!workCards.has(key)){
      workCards.set(key,new Set())
      sources.set(key,name)
    }
    workCards.get(key).add(e.card)
  }
  screen(
    'cards',
    title('cards', 'Cartões', create()) +
      '<div class="search">' +
      icon('search') +
      '<input type="search" id="query" aria-label="Buscar cartões" placeholder="Palavra, leitura ou definição"></div><div class="filters">' +
      select('folder', [['', 'Baralhos'], ...folders.map((k) => [k, k])], '', 'Baralho') +
      select(
        'status',
        ['Todos', 'Novos', 'A revisar', 'Suspensos'].map((k) => [k, k]),
        'Todos',
        'Situação',
      ) +
      (sources.size
        ? select(
            'work-filter',
            [['', 'Obras'], ...Array.from(sources).sort((a,b)=>a[1].localeCompare(b[1],'ja'))],
            '',
            'Obra',
          )
        : '') +
      '</div><button class="sub" id="check-cards">Manutenção de cartões</button><button id="recover-filtered" class="sub">'+icon('audio')+'Adicionar áudio</button><div id="results" class="stack"></div>',
  )
  const draw = (offset = 0) => {
    const q = $('#query').value.trim().toLowerCase(),
      deck = $('#folder').value,
      work = $('#work-filter')?.value,
      st = $('#status').selectedIndex
    const list = cards
      .filter(
        (c) =>
          (!work || workCards.get(work).has(c.id)) &&
          (!deck || deck === c.deck) &&
          (!st ||
            (st === 3
              ? disabled.has(c.id)
              : !disabled.has(c.id) && (st === 1 ? !c.reps : c.reps && c.due <= Date.now()))) &&
          (!q || [c.term, c.reading, c.definition].some((v) => v?.toLowerCase().includes(q))),
      )
      .sort((a, b) => b.created - a.created)
    const visible = list.slice(offset, offset + 36)
    const recover=$('#recover-filtered')
    const ids=new Set(list.map(c=>c.id))
    recover.hidden=!examples.some(e=>ids.has(e.card)&&!hasRecording(e,remote)&&e.sentence?.trim())
    $('#check-cards').onclick=()=>maintenance(list)
    recover.onclick=()=>recoverAudio(list)
    $('#results').innerHTML =
      pager(list.length, offset, 'cartão', 'cartões') +
      '<section class="list">' +
      (visible
        .map((c) =>
          tile(
            'view-card',
            c.kind === 'grammar' ? 'language' : 'cards',
            c.term + (c.term !== c.reading ? '  ·  ' + c.reading : ''),
            [c.deck,levelLabel(c)].filter(Boolean).join(' · ') +
              '  ·  ' +
              (disabled.has(c.id)
                ? 'Suspenso'
                : !c.reps
                  ? 'Novo'
                  : c.due <= Date.now()
                    ? 'A revisar'
                    : 'Em revisão'),
            cards.indexOf(c),
          ),
        )
        .join('') || '<p class="empty">Nenhum cartão encontrado.</p>') +
      '</section>'
  }
  filter = draw
  for (const el of document.querySelectorAll('#app input,#app select')) el.oninput = () => draw()
  draw()
}
function pager(total, offset, single, many) {
  return (
    '<div class="row"><small>' +
    (total > 36 ? offset + 1 + '–' + Math.min(offset + 36, total) + ' de ' : '') +
    num(total) +
    ' ' +
    (total === 1 ? single : many) +
    '</small><div class="row">' +
    (offset > 0 ? tool('page', 'back', 'Página anterior', offset - 36) : '') +
    (offset + 36 < total ? tool('page', 'arrow', 'Próxima página', offset + 36) : '') +
    '</div></div>'
  )
}
function remoteVoices(){
  return new Set(drive.catalog().filter(x=>x.slot==='voice').map(x=>x.id))
}
function hasRecording(ex,remote){
  return !!(ex.voice||log.fragments[ex.id]||log.sampleEdits[ex.id]?.voice ||
    (remote||remoteVoices()).has(ex.id))
}
function recoverAudio(list){
  const selected=new Map(list.map(c=>[c.id,c]))
  const remote=remoteVoices()
  const pending=examples.filter(ex=>selected.has(ex.card)&&ex.sentence?.trim()&&!hasRecording(ex,remote))
  sheet('Adicionar áudio','<div class="stack" id="recover">'+
    '<b>'+num(pending.length)+(pending.length===1?' frase':' frases')+' sem gravação</b>'+
    '<small>Procure nas legendas e na narração das obras originais. Confira o trecho antes de salvar. Os áudios existentes serão preservados.</small>'+
    '<button class="primary" id="recover-search">'+icon('search')+'Procurar na narração original</button>'+
    '<label class="auto"><input type="checkbox" id="recover-voice" '+(log.prefs.enhanceVoice?'checked':'')+'> Realçar voz no recorte</label>'+
    '<small role="status"></small><div class="stack" id="recover-items"></div></div>')
  const panel=$('#recover'), output=$('#recover-items'), status=$('#recover [role=status]')
  const search=$('#recover-search'), enhance=$('#recover-voice')
  const player=document.createElement('audio')
  panel.append(player)
  let saved=0, done=0, skipped=0, busy=false, preview
  function reset(){
    player.pause()
    if(preview)preview.disabled=true
    preview=null
  }
  enhance.onchange=reset
  const found=[]
  let shown=0
  const more=document.createElement('button')
  more.textContent='Mostrar mais'
  more.onclick=render
  function update(){
    status.textContent=done+' de '+pending.length+(pending.length===1?' verificada':' verificadas')+' · '+found.length+' com sugestão · '+saved+(saved===1?' salva':' salvas')+
      (skipped?' · '+skipped+' sem fonte local ou tempo disponível':'')
    if(done===pending.length && !found.length)status.textContent+=' · Confira os arquivos, as legendas e a sincronização da obra.'
  }
  function render(){
    more.remove()
    for(const {ex,w,src,hits} of found.slice(shown,shown+8)){
      shown++
      const c=selected.get(ex.card)
      const card=document.createElement('article')
      card.className='recover-card stack'
      card.innerHTML='<strong lang="ja">'+esc(c.term)+'</strong><small>'+esc(w.title)+'</small>'+
        '<div><small>Cartão</small><p lang="ja">'+esc(ex.sentence)+'</p></div>'
      for(const hit of hits){
        const group=document.createElement('section')
        const start=Math.max(0,hit.start-.12), end=hit.end+.16
        group.innerHTML='<small>'+esc(hit.label)+' · Faixa 1 · '+
          fmt(start)+' – '+fmt(end)+'</small><p lang="ja">'+esc(hit.body)+'</p>'+
          (hit.type==='different'?'<div class="speech-diff" role="note"><strong>'+esc(hit.warning||'Confira a diferença')+
          '</strong><span lang="ja">'+esc(hit.diff[0]||'∅')+' → '+esc(hit.diff[1]||'∅')+
          '</span><small>Ouça a fala e confirme se o sentido foi preservado.</small></div>':'')+
          (hit.before||hit.after?'<details><summary>Ver contexto</summary><p lang="ja">'+
            esc(hit.before)+' <b>'+esc(hit.body)+'</b> '+esc(hit.after)+'</p></details>':'')+
          '<div class="recover-actions"><button class="sub">'+icon('sound')+'Ouvir trecho</button>'+
          '<button class="primary" disabled>Usar este áudio</button></div><small role="alert"></small>'
        card.append(group)
        const [play,apply]=group.querySelectorAll('button'), error=group.querySelector('[role=alert]')
        async function process(confirm){
          if(busy || (confirm && preview!==apply))return
          const data={src,start,end,enhance:enhance.checked,
            title:c.term+'_'+c.reading+'_Frase_'+w.title,preview:!confirm}
          const valid=()=>{
            const current=examples.find(e=>e.id===ex.id)
            const origin=works.find(x=>x.id===w.id)
            if(!current || current.card!==c.id || log.trash[c.id] || current.work!==w.id ||
              current.sentence!==ex.sentence || hasRecording(current) || !origin ||
              origin.path!==w.path || origin.subtitle!==w.subtitle || drive.running() ||
              origin.fileRevision!==w.fileRevision || origin.processingRevision!==w.processingRevision ||
              (w.kind!=='Novel' && (log.prefs.delay||0)!==hit.delay) ||
              (w.kind==='Novel' && narrationPath(origin)!==src))throw Error('Confira a obra e o cartão após a sincronização.')
            return current
          }
          busy=true
          enhance.disabled=play.disabled=apply.disabled=true
          error.textContent=confirm?'Salvando…':'Preparando o áudio…'
          reset()
          try{
            valid()
            const file=await drive.native('clip',data)
            if(!panel.isConnected)return
            const current=valid()
            if(!confirm){
              if(!/^data:audio\/(mp4|wav);base64,/.test(file))throw Error('Prévia indisponível.')
              player.src=file
              player.volume=log.prefs.volume/100
              await player.play()
              if(!panel.isConnected){player.pause();return}
              preview=apply
              apply.disabled=false
              error.textContent=''
              return
            }
            if(!asset(file))throw Error('Não foi possível salvar o recorte.')
            const props={voice:file,synth:0}
            log.sampleEdits[ex.id]={...log.sampleEdits[ex.id],...props}
            const local=log.examples.find(e=>e.id===ex.id)
            if(local)Object.assign(local,props)
            if(!store()){init();return}
            Object.assign(current,props)
            card.textContent='Áudio adicionado · '+c.term
            saved++
            update()
            if($('#recover-filtered'))filter(0)
          }catch(e){error.textContent=e.message||'Confira os tempos e a faixa de áudio.'}
          finally{busy=false;enhance.disabled=play.disabled=false}
        }
        play.onclick=()=>process(false)
        apply.onclick=()=>process(true)
      }
      output.append(card)
    }
    if(shown<found.length)output.append(more)
  }
  search.disabled=!pending.length
  search.onclick=async()=>{
    search.hidden=true
    update()
    const groups=new Map()
    for(const ex of pending){
      if(!groups.has(ex.work))groups.set(ex.work,[])
      groups.get(ex.work).push(ex)
    }
    for(const [id,rows] of groups){
      if(!panel.isConnected)return
      const w=works.find(x=>x.id===id)
      try{
        if(!w || !asset(w.path) || !['Vídeo','Novel','Escuta'].includes(w.kind))throw Error()
        const timed=w.kind!=='Novel', src=timed?asset(w.path):narrationPath(w)
        if(!src)throw Error()
        const source={w}
        await loadText(source,localPassages(w))
        const shift=timed?(log.prefs.delay||0):0
        const lines=source.cues||source.narrationCues
        const cues=lines?lines.map((r,i)=>({s:r.position+shift,
          e:(r.end??lines[i+1]?.position)+shift,body:r.body})):
          (source.times||[]).map((t,i)=>i+1<source.lines.length?{...t,body:source.lines[i]}:undefined)
        if(!cues.length)throw Error()
        for(const [i,ex] of rows.entries()){
          if(!panel.isConnected)return
          const hits=originalMatches(cues,ex,timed)
          if(hits.length)found.push({ex:{...ex},w:{...w},src,hits:hits.map(hit=>({...hit,delay:shift}))})
          if(i%8===0)await new Promise(resolve=>setTimeout(resolve,0))
        }
      }catch{skipped+=rows.length}
      done+=rows.length
      update()
    }
    if(panel.isConnected)render()
  }
}
function cardDetails(i) {
  const c = cards[i],
    samples = sampleList(c)
  const image=asset(samples[0]?.image)
  const history=reviews.filter(r=>r.card===c.id).sort((a,b)=>b.stamp-a.stamp)
  sheet(
    'Prévia do cartão',
    '<div class="revealed stack card-preview"><small>'+esc([c.deck,levelLabel(c)].filter(Boolean).join(' · '))+'</small>'+
    '<div class="context'+(image?' illustrated':'')+'"><div class="headword" lang="ja"><b>'+
    esc(c.reading===c.term?'':c.reading)+'</b><div class="term">'+esc(c.term)+tool('listen-card','sound','Ouvir palavra',i)+
    '</div></div>'+(image?'<img alt="Cena da obra" src="'+image+'">':'')+'</div>'+
    samples.map((e,j)=>(j&&asset(e.image)?'<img class="preview" src="'+asset(e.image)+'" alt="Exemplo">':'')+
      '<div class="jp" lang="ja">'+highlight(e.sentence,e.target,e.offset16)+tool('listen-example','sound','Ouvir frase',examples.indexOf(e))+'</div>'+
      (e.work!==mobileSource.id?'<small class="origin">'+esc(sourceTitles.get(e.work)||'')+'</small>':'')+
      (samples.length>1?'<div class="filters"><button class="sub" data-place="'+j+'" data-to="0" '+(!j&&c.exampleOrder?'disabled':'')+'>'+(!j&&c.exampleOrder?'Principal':'Fixar como principal')+'</button>'+
      (j?'<button class="sub" aria-label="Mover para antes" data-place="'+j+'" data-to="'+(j-1)+'">↑</button>':'')+
      (j+1<samples.length?'<button class="sub" aria-label="Mover para depois" data-place="'+j+'" data-to="'+(j+1)+'">↓</button>':'')+'</div>':'')).join('')+
      (log.priorOrder?.[c.id]!=null?'<button class="sub" id="last-order">Restaurar ordem anterior</button>':'')+
    '<div class="meaning line"><span class="dictionary">'+esc(c.source||c.deck)+'</span><div lang="ja">'+displayDefinition(c)+'</div></div>'+
    (c.labels?'<small>'+esc(c.labels)+'</small>':'')+'</div>'+
    '<details class="history"><summary>Histórico · '+num(history.length)+'</summary>'+
    (c.due?'<p>Próxima revisão · '+new Date(c.due).toLocaleString('pt-BR')+'</p>':'')+
    history.map(r=>'<div class="row line"><small>'+new Date(r.stamp).toLocaleString('pt-BR')+'</small><b>'+esc(['','Errei','Difícil','Bom','Fácil'][r.grade])+'</b><small>'+num(Math.round(r.duration/100)/10)+' s</small></div>').join('')+
    '</details>'+
      btn('edit-card', icon('edit') + 'Editar cartão', 'primary', i) +
      (samples.some(ex=>!hasRecording(ex)&&ex.sentence?.trim())?btn('original-audio',icon('audio')+'Adicionar áudio','sub',i):'')+
      (c.kind==='term' && c.reading?btn('attach-example',icon('add')+'Adicionar exemplo da biblioteca','sub',i):'') +
      '<div class="filters">' +
      btn('suspend', disabled.has(c.id) ? 'Reativar' : 'Suspender', 'sub', i) +
      btn('trash-card', icon('trash') + 'Lixeira', 'again', i) +
      '</div>',
  )
  document.querySelectorAll('[data-place]').forEach(el=>el.onclick=()=>moveSample(c,reorder(samples,+el.dataset.place,+el.dataset.to)))
  if($('#last-order'))$('#last-order').onclick=()=>moveSample(c,log.priorOrder[c.id])
}
let topics = [], joyo = false, schoolGrade = grades[0], grammarMatches = new Map()
function progressPage() {
  const level = activeLevel || log.prefs.level
  const items = studyReference().filter(x=>joyo ? x.grade && (schoolGrade===grades[0]||gradeName(x.grade)===schoolGrade) :
    x.kind===area && x.level===level)
  const grammar=!joyo && area==='grammar'
  grammarMatches=grammar?grammarExamples(items,examples,cards):new Map()
  const rank = evidence(cards, log.mastery)
  const { week } = stats,
    n = week.reduce((sum, d) => sum + d.reviews, 0),
    ok = week.reduce((sum, d) => sum + d.correct, 0)
  const max = Math.max(1, ...week.map((d) => d.reviews))
  screen(
    'progress',
    title('progress', 'Progresso', tool('pref', 'options', 'Alterar meta', 1)) +
      '<div class="dashboard">' +
      dailyView(stats, log.prefs.goal, dueCount()) +
      '<div class="box stack"><div class="row"><h2>Revisões</h2><small>Últimos 7 dias</small></div><div class="chart">' +
      week
        .map(
          (d) =>
            '<div><small>' +
            d.reviews +
            '</small><b style="height:' +
            Math.max(3, (d.reviews / max) * 72) +
            'px"></b><small>' +
            d.label +
            '</small></div>',
        )
        .join('') +
      '</div><small>' +
      n +
      ' respostas · ' +
      (n ? Math.round((ok / n) * 100) + '% de acerto' : 'Sem respostas no período') +
      '</small></div></div>' +
      '<div class="segments study-path">' +
      btn('study-path', 'JLPT', joyo?'':'selected', 'jlpt') +
      btn('study-path', 'Jōyō Kanji', joyo?'selected':'', 'joyo') + '</div>' +
      '<div class="row"><h2>'+(joyo?'常用漢字':'Estudo para o JLPT')+'</h2>' +
      (joyo?select('level',grades.map(k=>[k,k ]),schoolGrade,'Etapa escolar'):
      select(
        'level',
        ['N5', 'N4', 'N3', 'N2', 'N1'].map((k) => [k, k]),
        level,
        'Nível JLPT',
      )) +
      '</div>' +
      (joyo?'':'<div class="segments">' +
      [
        ['term', 'Vocabulário'],
        ['kanji', 'Kanji'],
        ['grammar', 'Gramática'],
      ]
        .map(([k, v]) => btn('area', v, k === area ? 'selected' : '', k))
        .join('') +
      '</div>') +
      '<div id="study-total" class="box study-total"></div>' +
      '<div class="filters"><input type="search" id="query" placeholder="Buscar" aria-label="Buscar na lista de estudo">' +
      select(
        'scope',
        ['Todos', 'Prioridades', 'Faltam', 'No baralho', 'Aprendendo', 'Dominados',
          ...(grammar?['Nos exemplos · '+grammarMatches.size]:[])].map((k) => [k, k]),
        'Todos',
        'Filtrar',
      ) +
      '</div><div class="stack" id="topics"></div>',
  )
  const draw = (offset = 0) => {
    const q = queryForm($('#query').value), scope = $('#scope').selectedIndex
    const counts = [0,0,0,0]
    for(const item of items)counts[rank(item)]++
    $('#study-total').innerHTML='<div class="row"><b>'+num(counts[3])+' de '+num(items.length)+'</b><small>Domínio estimado</small></div>'+
      '<progress value="'+counts[3]+'" max="'+(items.length||1)+'" aria-label="Domínio"></progress>'+
      '<div class="steps">'+['Faltam','No baralho','Aprendendo','Dominados'].map((label,i)=>'<span><small>'+label+'</small><b>'+num(counts[i])+'</b></span>').join('')+'</div>'
    const list = items.filter(x=>
      (!q||queryForm([x.term,x.reading,x.definition,...(x.words||[])].join(' ')).includes(q))&&
      (!scope||(scope===1?log.priorities[x.id]:scope===6?grammarMatches.has(x.id):rank(x)===scope-2)))
    topics = list.slice(offset, offset + 36)
    $('#topics').innerHTML =
      pager(list.length, offset, 'item', 'itens') +
      '<div class="topics ' +
      (joyo?'kanji':area) +
      '">' +
      topics
        .map((x, i) =>
          btn(
            'topic',
            (log.priorities[x.id] ? icon('mark') : '') +
              '<b lang="ja">' +
              esc(x.term) +
              '</b>' +
              (x.reading && x.reading !== x.term ? '<small>' + esc(x.reading) + '</small>' : ''),
            rank(x)===3 ? 'good' : rank(x) ? 'sub' : '',
            i,
          ),
        )
        .join('') +
      '</div>'+(list.length?'':'<small>Nenhum item corresponde ao filtro.</small>')+
      '<details><summary>Sobre a lista e o domínio</summary><small>'+
      (joyo?'Tabela Jōyō de 2010 · distribuição escolar do MEXT. O domínio é compartilhado com o JLPT.':
       'Referência fixa de preparação. O JLPT não publica uma lista oficial fechada.')+
      ' O domínio de um kanji pode ser marcado ou estimado com duas palavras distintas dominadas. '+
      'Dados adaptados de OpenJLPT · Jonathan Waller · JMdict e KANJIDIC2 (EDRDG) · Tatoeba. '+
      'github.com/evanclan/OpenJLPT · CC BY-SA 4.0 · https://creativecommons.org/licenses/by-sa/4.0/</small></details>'
  }
  filter = draw
  $('#query').oninput = $('#scope').onchange = () => draw()
  $('#level').onchange = (e) => {
    if(joyo)schoolGrade=e.target.value
    else activeLevel = e.target.value
    progressPage()
    $('#level').scrollIntoView({ block: 'center' })
  }
  draw()
}
function topic(i) {
  const t = topics[i]
  const matches = lookup(t.term).filter((r) => r.term === t.term && r.definition !== t.definition)
  sheet(
    t.term,
    '<div class="row"><b>' +
      esc(t.level + (t.reading && t.reading !== t.term ? ' · ' + t.reading : '')) +
      '</b>' +
      tool('say-topic', 'sound', 'Ouvir', i) +
      '</div>' +
      (t.definition ? '<div class="meaning">' + definition(t.definition) + '</div>' : '') +
      (t.example ? '<p class="jp" lang="ja">' + highlight(t.example, t.term, 0) + '</p>' : '') +
      (grammarMatches.has(t.id)?'<small>Possíveis ocorrências nos seus cartões</small>'+
        grammarMatches.get(t.id).map(p=>'<p class="jp" lang="ja">'+highlight(p.body,p.surface,p.at)+'</p>').join(''):'') +
      (t.words
        ? '<p>Palavras com este kanji</p><b lang="ja">' + esc([...t.words].slice(0, 10).join('　')) + '</b>'
        : '') +
      '<div class="filters">' +
      btn(
        'prioritize',
        icon('mark') + (log.priorities[t.id] ? 'Prioritário' : 'Priorizar'),
        log.priorities[t.id] ? 'sub' : '',
        i,
      ) +
      btn(
        'master',
        icon('check') + (log.mastery[t.id] ? 'Dominado' : 'Dominar'),
        log.mastery[t.id] ? 'good' : '',
        i,
      ) +
      '</div>' +
      btn('study-topic', icon('add') + 'Criar cartão', 'primary', i) +
      matches
        .slice(0, 8)
        .map(
          (r) =>
            '<div class="meaning line"><span class="dictionary">' +
            esc(r.source) +
            '</span>' +
            definition(r.definition) +
            '</div>',
        )
        .join(''),
  )
}
function dictionary() {
  const dicts = JSON.parse(Nagi.dictionaries?.() || '[]')
  const removed = JSON.parse(Nagi.removedDictionaries?.()||'[]')
  screen(
    'dict',
    title('dict', 'Dicionário', tool('import', 'add', 'Instalar dicionário', 'dictionary')) +
      '<div class="box stack"><label>Palavra ou leitura<input id="q" placeholder="日本語" lang="ja"></label>' +
      btn('find', icon('search') + 'Consultar', 'primary') +
      '<div class="stack" id="entries"></div></div><h2>Fontes de consulta</h2><div class="list">' +
      tile('import', 'folder', 'Instalar dicionário', 'Yomitan · ZIP', 'dictionary') +
      tile(
        'file',
        'audio',
        'Pacote de recursos',
        Nagi.hasVoice?.() ? 'Pronúncias disponíveis' : 'Dicionários e pronúncias · .nagi',
      ) +
      dicts
        .map(
          ({ title, count }, i) =>
            '<div class="dict-preference"><label class="option"><span>' +
            esc(title) +
            '<small>' +
            num(count) +
            ' entradas</small></span><input type="checkbox" data-dict="' +
            i +
            '" ' +
            (log.hiddenDictionaries.includes(title) ? '' : 'checked') +
            '></label><div class="dict-moves">'+[-1,1].map(step=>
              '<button class="icon" aria-label="'+(step<0?'Subir ':'Descer ')+esc(title)+'" data-move="'+step+'" data-source="'+i+'" '+
              (dicts[i+step]?'':'disabled')+'>'+icon('next')+'</button>').join('')+
              '<button class="icon dict-delete" aria-label="Excluir '+esc(title)+'" data-delete="'+i+'">'+icon('trash')+'</button></div></div>',
        )
        .join('') +
      '</div>' +
      (removed.length?'<details class="box"><summary>Removidos deste aparelho · '+num(removed.length)+'</summary>'+
        removed.map((name,i)=>'<div class="row line"><span>'+esc(name)+'</span><button class="link" data-restore="'+i+'">Permitir download</button></div>').join('')+'</details>':'')+
      '<small>O catálogo de JLPT e Jōyō e os cartões salvos também ficam disponíveis offline.</small>',
  )
  $('#q').onkeydown = (e) => {
    if (e.key === 'Enter') search()
  }
  const manage=async (item,restore=false)=>{
    if(drive.running())return notify('Aguarde a sincronização em andamento.')
    const y=window.scrollY
    try{
      await drive.native('removeDictionary',{title:item.title,stamp:item.stamp,restore})
      if(page==='dict'){dictionary();window.scrollTo(0,y)}
      notify(restore?'Download permitido na próxima sincronização.':'Dicionário removido deste aparelho.')
      if(restore)scheduleDrive()
    }catch(e){notify(e.message)}
  }
  for(const button of document.querySelectorAll('[data-delete]')){
    button.onclick=()=>{
      const item=dicts[+button.dataset.delete]
      sheet('Excluir dicionário','<b>'+esc(item.title)+'</b><p>Remover deste aparelho e impedir o download automático? Seus cartões e as cópias em outros dispositivos serão preservados.</p>'+
        '<button class="again" id="confirm-delete">Excluir deste aparelho</button>'+btn('close','Cancelar','sub'))
      $('#confirm-delete').onclick=()=>{closeDialog();void manage(item)}
    }
  }
  for(const button of document.querySelectorAll('[data-restore]')){
    button.onclick=()=>manage({title:removed[+button.dataset.restore]},true)
  }
  for(const button of document.querySelectorAll('[data-move][data-source]')){
    button.onclick=()=>{
      if(drive.running())return notify('Aguarde a sincronização para alterar a ordem.')
      const from=Number(button.dataset.source),to=from+Number(button.dataset.move)
      const titles=dicts.map(d=>d.title)
      titles.splice(to,0,...titles.splice(from,1))
      if(!Nagi.saveDictionaryOrder?.(JSON.stringify(titles)))return notify('Não foi possível alterar a ordem.')
      const y=window.scrollY,q=$('#q').value
      dictionary()
      $('#q').value=q
      if(q)search()
      window.scrollTo(0,y)
      scheduleDrive()
    }
  }
  for (const node of document.querySelectorAll('[data-dict]'))
    node.onchange = () => {
      const name = dicts[+node.dataset.dict].title
      log.hiddenDictionaries = log.hiddenDictionaries.filter((d) => d !== name)
      if (!node.checked) log.hiddenDictionaries.push(name)
      if(store(false))scheduleDrive()
      search()
    }
}
function lookup(q) {
  const found = JSON.parse(Nagi.search(q, JSON.stringify(log.hiddenDictionaries)))
  const starter = syllabus
    .filter((r) => q.startsWith(r.term) || q === r.reading)
    .map((r) => ({ ...r, target: q === r.reading ? q : r.term }))
  return [...found, ...starter].sort((a,b) => (b.target || b.term).length - (a.target || a.term).length)
}
function search() {
  const q = $('#q').value.trim()
  const list = $('#entries')
  list.parentElement.querySelector('.lookup-spans')?.remove()
  if (!q) {
    list.replaceChildren()
    entryList = []
    return
  }
  entryList = lookup(q)
  if (!entryList.length) entryList = cards.filter((c) => c.term === q || c.reading === q).slice(0, 10)
  const sections = new Map()
  entryList.forEach((r,i) => {
    const surface = r.target || r.term
    if (!sections.has(surface)) sections.set(surface, [])
    sections.get(surface).push(i)
  })
  const spans = [...sections.keys()]
  const controls = document.createElement('div')
  if (spans.length > 1) {
    controls.className = 'lookup-spans'
    controls.setAttribute('role','group')
    controls.setAttribute('aria-label','Trecho da consulta')
    spans.forEach((surface, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.lang = 'ja'
      button.textContent = surface
      button.onclick = () => show(index, true)
      controls.append(button)
    })
    list.before(controls)
  }
  function show(index, choose) {
    const indices = sections.get(spans[index]) || []
    Array.from(controls.children).forEach((b,i) => b.setAttribute('aria-pressed', String(i === index)))
    list.innerHTML = indices.map((i) => {
        const r = entryList[i]
        return (
          '<div class="result">' +
          btn(
            'use',
            '<b>' +
              esc(r.term + ' ・ ' + r.reading) +
              '</b><small>' +
              esc([r.source,levelLabel(r)].filter(Boolean).join(' · ')) +
              '</small>' +
              '<div class="meaning" lang="ja">' +
              definition(r.definition) +
              '</div>',
            'entry',
            i,
          ) +
          (Nagi.hasVoice?.() || log.prefs.tts ? btn('pronounce', icon('sound') + ' Ouvir', 'sub', i) : '') +
          (page==='dict' && $('#shade').hidden && (!r.kind || r.kind==='term') ?
            btn('examples',icon('search')+'Na minha biblioteca','sub',i):'') +
          '</div>')
      })
      .join('') ||
    '<small>' +
      (Nagi.hasDictionary()
        ? 'Nenhum resultado.'
        : 'Instale um dicionário ou preencha o cartão manualmente.') +
      '</small>'
    list.scrollTop = 0
    if (indices.length && choose) useEntry(indices[0])
  }
  show(0, !editId)
}
function useEntry(i) {
  if (!$('#term')) return
  const r = entryList[i]
  if ($('#card-kind')) $('#card-kind').value = r.kind === 'grammar' ? 'grammar' : 'term'
  $('#term').value = r.term
  $('#reading').value = r.reading || r.term
  fillDefinition(r.definition)
  const sentence = $('#sentence')
  const target = r.target && sentence.value.includes(r.target) ? r.target : r.term
  $('#target').value = target
  const preview = $('#lookup-context')
  if (preview) {
    preview.innerHTML = highlight(sentence.value, target, Number(sentence.dataset.offset16))
    const mark = preview.querySelector('mark')
    if (mark) preview.scrollLeft = mark.offsetLeft - (preview.clientWidth - mark.offsetWidth) / 2
  }
}
function closeDialog() {
  resetMediaStudio()
  $('#recover audio')?.pause()
  cancelTiming()
  if (!$('#shade').hidden) stopAudio()
  editId = undefined
  $('#shade').hidden = true
  $('#popup').innerHTML = ''
}
const mobileSource = {
  id: 'nagi:mobile',
  title: 'Nagi Mobile',
  kind: 'Estudo',
  path: '',
  subtitle: '',
  cover: '',
  position: 0,
  changed: 0,
  progress: '',
  status: 'Em andamento',
}
function repairOptions(edit, samples) {
  const sentence=$('#sentence'), target=$('#target')
  const panel=document.createElement('section')
  panel.className='stack card-repair'
  sentence.closest('label').before(panel)
  const picker=document.createElement('select')
  picker.setAttribute('aria-label','Escolher exemplo do cartão')
  samples.forEach((e,i)=>picker.add(new Option('Exemplo '+(i+1)+' · '+e.sentence.slice(0,32),e.id)))
  const initial=()=>{
    const sample=samples[picker.selectedIndex]
    sentence.value=sample.sentence
    sentence.dataset.sample=sample.id
    sentence.dataset.offset16=String(sample.offset16??-1)
    target.value=sample.target||edit.term
    delete sentence.dataset.voice
    panel.replaceChildren()
    if(samples.length>1)panel.append(picker)
    const actions=document.createElement('div')
    actions.className='repair-row'
    panel.append(actions)
    function action(parent,label,handler) {
      const b=document.createElement('button')
      b.type='button'
      b.innerHTML=icon(label.startsWith('Ouvir')?'sound':label.startsWith('Restaurar')?'previous':label.startsWith('Corrigir')?'type':'audio')+esc(label)
      b.onclick=handler
      parent.append(b)
      return b
    }
    action(actions,'Corrigir formatação',()=>{
      const fix=correctCaption(sentence.value,target.value,Number(sentence.dataset.offset16))
      if(!fix)return notify('Confira o trecho destacado antes de corrigir.')
      sentence.value=fix.sentence
      target.value=fix.target
      sentence.dataset.offset16=String(fix.offset16)
      notify('Confira a frase antes de salvar.')
    })
    action(actions,'Restaurar texto',()=>{
      sentence.value=sample.sentence
      target.value=sample.target||edit.term
      sentence.dataset.offset16=String(sample.offset16??-1)
    })
    const current=asset(sample.voice)||asset(log.fragments[sample.id])
    if(!current||Number(sample.synth))return
    const controls=document.createElement('div')
    controls.className='repair-row'
    panel.append(controls)
    action(controls,'Ouvir atual',()=>speak([current]))
    const compare=action(controls,'Comparar voz e original',async()=>{
      compare.disabled=true
      compare.textContent='Preparando áudio…'
      try{
        const cache=log.voiceVariants??={}
        const pair=cache[sample.id]
        const restore=pair?.enhanced===current
        let other=restore?pair.original:pair?.original===current?pair.enhanced:''
        if(!other){
          other=await drive.native('clip',{src:current,whole:true,enhance:true,title:edit.term+'_Frase_Voz'})
          if(!asset(other))throw Error('Não foi possível realçar o áudio.')
          cache[sample.id]={original:current,enhanced:other}
          if(!store(false))return
        }
        if(!compare.isConnected)return
        compare.remove()
        action(controls,restore?'Ouvir original':'Ouvir realce',()=>speak([other]))
        const status=document.createElement('small')
        status.setAttribute('role','status')
        const use=action(controls,restore?'Restaurar original':'Usar voz realçada',()=>{
          if(sentence.dataset.voice)delete sentence.dataset.voice
          else sentence.dataset.voice=other
          use.setAttribute('aria-pressed',String(!!sentence.dataset.voice))
          use.textContent=sentence.dataset.voice?'Manter áudio atual':restore?'Restaurar original':'Usar voz realçada'
          status.textContent=sentence.dataset.voice?(restore?'Ao salvar, usar o original':'Ao salvar, usar a voz realçada'):'Ao salvar, manter o áudio atual'
        })
        use.className='repair-use'
        status.textContent='Ao salvar, manter o áudio atual'
        controls.append(status)
      } catch(err){
        notify(err.message||'Não foi possível preparar o áudio.')
        compare.disabled=false
        compare.textContent='Comparar voz e original'
      }
    })
  }
  picker.onchange=()=>{
    stopAudio()
    if(sentence.value!==samples.find(e=>e.id===sentence.dataset.sample)?.sentence||
        target.value!==(samples.find(e=>e.id===sentence.dataset.sample)?.target||edit.term)||sentence.dataset.voice){
      picker.value=sentence.dataset.sample
      return notify('Salve ou restaure este exemplo antes de trocar.')
    }
    initial()
  }
  initial()
}
function dialog(query = '', only = false, edit, lesson, scanAt, draft) {
  resetMediaStudio()
  editId = edit?.id
  stopAudio()
  const sample = edit && sampleList(edit)[0]
  const sentence = draft?.text || sample?.sentence || lesson?.example || reader?.text || ''
  const clip = draft ? {position:draft.start,end:draft.end} : reader?.cue
  const track = $('#source audio') || $('#player')
  const fragment =
    track?.readyState && Number.isFinite(track.duration)
      ? {
          start: draft?.start ?? Math.max(0, clip ? clip.position + reader.prefs.delay - 0.18 : track.currentTime - 5),
          end: draft?.end ?? Math.min(track.duration, clip ? clip.end + reader.prefs.delay + 0.25 : track.currentTime + 0.6),
        }
      : null
  const w = reader?.w || mobileSource
  entryList = []
  const folders = Array.from(
    new Set([
      edit?.deck || log.prefs.defaultDeck,
      'Imersão',
      ...Object.keys(log.decks),
      ...cards.map((c) => c.deck),
    ]),
  )
  $('#shade').hidden = false
  $('#popup').setAttribute('aria-label', only ? 'Consultar' : edit ? 'Editar cartão' : 'Criar cartão')
  $('#popup').innerHTML =
    '<div class="stack"><div class="row"><h2>' +
    (only ? 'Consultar' : edit ? 'Editar cartão' : 'Criar cartão') +
    '</h2>' +
    btn('close', 'Fechar') +
    '</div><label>Consultar palavra<input id="q" value="' +
    esc(query) +
    '" lang="ja"></label>' +
    btn('find', 'Consultar', 'sub') +
    (scanAt != null ? '<div id="lookup-context" class="jp" lang="ja"></div>' : '') +
    '<div id="entries" class="entries"></div>' +
    (only
      ? ''
      : '<small>' +
        esc(reader ? w.title : edit ? 'Selecione outra definição para substituí-la.' : '') +
        (reader && !edit ? '</small>'+btn('other-lines',icon('search')+'Outras frases desta obra','sub')+
          '<section hidden id="other-lines"></section><small>' : '') +
        '</small><label>Frase<textarea id="sentence">' +
        esc(sentence) +
        '</textarea></label><label>Trecho destacado<input id="target" value="' +
        esc(query) +
        '"></label><label>Palavra<input id="term" value="' +
        esc(query) +
        '"></label><label>Leitura<input id="reading"></label><div><small>Definição</small>' +
        toolbar() +
        '</div><label>Tipo<select id="card-kind"><option value="term">Vocabulário</option><option value="grammar">Gramática</option></select></label><label>Baralho<select id="deck">' +
        folders.map((d) => '<option>' + esc(d) + '</option>').join('') +
        '</select></label>' +
        '<label>Etiquetas<input id="card-tags" value="'+esc(edit?.labels||'')+'" placeholder="Separadas por espaço"></label>'+
        '<div class="stack" id="sample-media">'+
        (fragment && !edit
          ? '<label class="auto"><input type="checkbox" checked id="with-clip">Ouvir trecho da mídia na revisão</label><div class="filters"><label>Início (s)<input id="clip-start" type="number" min="0" step=".01" value="' +
            fragment.start.toFixed(2) +
            '"></label><label>Fim (s)<input id="clip-end" type="number" min="0" step=".01" value="' +
            fragment.end.toFixed(2) +
            '"></label>' +
            tool('try-clip', 'play', 'Ouvir recorte') +
            '</div><label class="auto"><input type="checkbox" id="clip-enhance" '+(log.prefs.enhanceVoice?'checked':'')+'>Realçar voz no cartão</label><small>Reduz o fundo ao salvar. Confira a faixa antes de salvar.</small>'
          : '') +
        (reader?.manga
          ? '<label>Arraste sobre a imagem para recortar o quadro.<canvas id="crop"></canvas></label>' +
            btn('clear-crop', 'Usar página inteira', 'link')
          : '') +
        '</div>'+btn('save', 'Salvar cartão', 'primary')) +
    '</div>'
  $('#q').onkeydown = (e) => {
    if (e.key === 'Enter') search()
  }
  $('#popup').scrollTop = 0
  if (scanAt != null) $('#sentence').dataset.offset16 = String(scanAt)
  if(draft&&$('#sample-media'))$('#sample-media')._draft=draft
  if ($('#crop')) setupCrop()
  else if(!edit&&fragment)attachStudio()
  if (!only) fillDefinition('')
  if (query) search()
  if (edit || lesson) {
    const r = edit || lesson
    $('#term').value = r.term
    $('#reading').value = r.reading || r.term
    $('#target').value = sample?.target || r.term
    fillDefinition(r.definition || entryList[0]?.definition || '', edit)
    $('#card-kind').value = r.kind === 'grammar' ? 'grammar' : 'term'
    if(sample)repairOptions(edit,sampleList(edit))
  }
}
function findExamples(entry, local=false, destination, filters) {
  if (!local) sheet('Na minha biblioteca','<b lang="ja">'+esc(entry.term+'　'+(entry.reading||''))+
    '</b><section id="other-lines"></section>')
  const panel = $('#other-lines')
  if (!panel.hidden && local) {
    panel.replaceChildren()
    panel.hidden = true
    return
  }
  panel.hidden = false
  const mount = document.createElement('div')
  panel.replaceChildren(mount)
  const existing=destination?examples.filter(x=>x.card===destination.id):[]
  examplePicker({panel:mount,entry,works:local?[reader.w]:openShelf(),db,cards,log,consumption,
    skip:destination?(w,text,pos)=>alreadyAttached(existing,destination.id,w.id,text,pos):null,
    reader,asset,highlight,fmt,notify,load:async(w,rows,pages)=>{
      if (w.kind==='Mangá') return {pages,first:pages.some(x=>x.number===0)?0:1}
      const source = {w}
      await loadText(source,rows.slice().sort((a,b)=>a.line-b.line))
      return source
    },
    choose(row) {
      if(destination)return confirmExample(destination,row,filters)
      if (!local) {
        closeDialog()
        decks()
        dialog(entry.term)
        const i = entryList.findIndex(x=>x.term===entry.term && x.reading===entry.reading &&
          x.source===entry.source && x.definition===entry.definition)
        if (i<0) entryList.push(entry)
        useEntry(i<0 ? entryList.length-1 : i)
      } else {
        panel.replaceChildren()
        panel.hidden = true
      }
      applyExample(row)
    },
  })
}
function confirmExample(card,row,filters) {
  sheet('Adicionar exemplo','<div class="stack" id="attachment">'+
    '<button class="link" id="other-options">'+icon('back')+'Outras frases</button>'+
    '<b lang="ja">'+esc(card.term+'　'+card.reading)+'</b><small>'+esc(card.deck.replaceAll('::',' › '))+'</small>'+
    '<div lang="ja" class="jp">'+highlight(row.body,row.surface,row.at)+'</div>'+
    '<div class="stack" id="sample-media"></div>'+
    '<small>A definição, os exemplos anteriores e as revisões serão mantidos.</small>'+
    btn('save',icon('add')+'Adicionar ao cartão','primary')+'</div>')
  $('#attachment')._target={card,row,filters}
  $('#other-options').onclick=()=>findExamples(card,false,card,filters)
  sampleMedia(row)
}
function applyExample(row) {
  const sentence = $('#sentence')
  sentence._example = row
  sentence.value = row.body
  sentence.dataset.offset16 = String(row.at)
  $('#target').value = row.surface
  if ($('#lookup-context')) $('#lookup-context').innerHTML = highlight(row.body,row.surface,row.at)
  sampleMedia(row)
  sentence.scrollIntoView({block:'center'})
}
function readerSuggestions() {
  sheet('Sugestões de estudo','<section id="study-picks" class="stack"></section>')
  const panel=$('#study-picks')
  suggestForReader({panel,reader,cards,log,highlight,choose(hit,row){
    closeDialog()
    dialog(hit.term,false,undefined,hit,row.at)
    const i=entryList.findIndex(e=>e.term===hit.term && e.reading===hit.reading)
    if(i>=0)useEntry(i)
    applyExample(row)
  }}).catch(()=>{panel.textContent='Não foi possível analisar esta obra.'})
}
const narrationPath = w => asset(w.narration) || asset((db.narration || []).find(x=>x.work===w.id)?.path)

// Same lines, numbering and subtitle adjustments for reading and mining.
async function loadText(r, rows) {
  const w = r.w, path = asset(w.path)
  if (!path) throw Error('Arquivo indisponível.')
  const subtitle = asset(w.subtitle)
  let parsed = []
  if (subtitle && /\.(srt|vtt|ass)$/i.test(subtitle)) {
    const res = await fetch(subtitle)
    if (res.ok) parsed = parseText(await res.text())
  }
  if (w.kind==='Vídeo' || w.kind==='Escuta') {
    setTimings(r,parsed.length?parsed:rows.map(c=>({...c,body:cleanSubtitle(c.body||'')})),log)
    return
  }
  r.lines = rows.map(row=>row.body)
  if (!rows.length) {
    const res = await fetch(path)
    if (!res.ok) throw Error('Texto indisponível.')
    r.lines = /\.epub$/i.test(path) ? epub(new Uint8Array(await res.arrayBuffer()), r)
      : (await res.text()).split(/\n/).map(s=>s.trim()).filter(Boolean)
  }
  if (!narrationPath(w)) return
  if (parsed.length) {
    r.narrationCues=parsed
    r.times=parsed.map(c=>({s:c.position,e:c.end}))
  }
  else if (rows.some((c,i)=>c.position!==i) && rows.every((c,i)=>c.position>=0 && (!i||c.position>=rows[i-1].position)))
    r.times=rows.map((c,i)=>({s:c.position,e:rows[i+1]?.position??c.position+9}))
}

function sampleMedia(row) {
  const panel=$('#sample-media'), w=row.w
  resetMediaStudio()
  if(panel)delete panel._draft
  panel.innerHTML='<small>'+esc(w.title)+' · '+(row.timed?fmt(row.position):
    (w.kind==='Mangá'?'Página ':'Trecho ')+(row.line+1))+'</small>'
  const path=asset(w.path)
  if (w.kind==='Mangá') {
    panel.insertAdjacentHTML('beforeend','<img hidden id="sample-page" alt="">'+
      '<label>Arraste para recortar o quadro.<canvas id="crop"></canvas></label>'+
      btn('clear-crop','Usar página inteira','link'))
    const image=$('#sample-page')
    image.onload=()=>{if(image.isConnected)setupCrop()}
    image.src=/\.(png|jpe?g|webp)$/i.test(path)?path:'page/'+row.line+'/'+path
    return
  }
  const src = row.timed ? path : narrationPath(w)
  const timing = row.timing
  if (!src || !timing || !(timing.e>timing.s)) {
    if(src)panel.insertAdjacentHTML('beforeend','<small>Sem tempo de áudio confirmado. O exemplo será salvo como texto.</small>')
    return
  }
  const delay = row.timed ? log.prefs.delay : 0
  const start=Math.max(0,timing.s+delay-.18), end=timing.e+delay+.25
  const player=document.createElement(w.kind==='Vídeo'?'video':'audio')
  player.id='sample-player'
  player.preload='auto'
  player.playsInline=true
  panel.append(player)
  panel.insertAdjacentHTML('beforeend','<label class="auto"><input type="checkbox" checked id="with-clip">Incluir áudio da frase</label>'+
    '<div class="filters"><label>Início (s)<input id="clip-start" type="number" min="0" step=".01" value="'+start.toFixed(2)+
    '"></label><label>Fim (s)<input id="clip-end" type="number" min="0" step=".01" value="'+end.toFixed(2)+'"></label>'+
    tool('try-clip','play','Ouvir recorte')+'</div><label class="auto"><input type="checkbox" id="clip-enhance" '+
    (log.prefs.enhanceVoice?'checked':'')+'>Realçar voz no cartão</label>')
  player.onloadedmetadata=()=>{
    if (!player.isConnected) return
    $('#clip-end').value=Math.min(end,player.duration).toFixed(2)
    player.currentTime=Math.min((start+end)/2,Math.max(0,player.duration-.05))
    attachStudio()
  }
  player.onerror=()=>{
    if(!player.isConnected)return
    $('#with-clip').checked=false
    notify('Mídia indisponível. Você pode salvar somente o texto.')
  }
  player.src=src
}
function getClip() {
  const player = $('#sample-player') || $('#source audio') || $('#player')
  const start = $('#clip-start').valueAsNumber,
    end = $('#clip-end').valueAsNumber
  if (!player || !(start >= 0 && end > start && end <= player.duration + 0.01 && end - start <= 120)) {
    notify('Confira o início e o fim do trecho. A duração máxima é de 2 minutos.')
    return null
  }
  return { src: player.getAttribute('src'), start, end, track: $('#sample-player') ? audioIndex(player) : ($('#sample-media')?._draft?.track ?? audioIndex(player)), enhance: $('#clip-enhance')?.checked ?? false }
}
function resetMediaStudio(){
  const host=$('#edit-media')
  if(host){
    host._dispose?.()
    host.remove()
  }
  if($('#sample-media'))delete $('#sample-media')._prepared
}
function attachStudio(){
  resetMediaStudio()
  const panel=$('#sample-media')
  if(!panel)return
  const crop=$('#crop')
  const player=$('#sample-player')||$('#source audio')||$('#player')
  const start=$('#clip-start')?.valueAsNumber||0,end=$('#clip-end')?.valueAsNumber||0
  const src=asset(player?.getAttribute('src'))
  const canPlay=src&&end>start&&end-start<=90&&Number.isFinite(player.duration)
  if(!canPlay&&!crop)return
  const host=document.createElement('div')
  host.id='edit-media'
  panel.append(host)
  const enhance=!!$('#clip-enhance')?.checked
  const track=()=>$('#sample-player')?audioIndex(player):panel._draft?.track??audioIndex(player)
  const video=canPlay&&player.tagName==='VIDEO'
  const draft=panel._draft
  host._dispose=mountStudio(host,{
    start,end,enhance,at:video?draft?.frame:undefined,duration:player?.duration,
    audio:canPlay?async(a,b,voice,analysis)=>{
      player.pause()
      const data=await drive.native('clip',{src,start:a,end:b,track:track(),enhance:voice,preview:true,analysis})
      if(typeof data!=='string'||!data.startsWith('data:audio/mp4;base64,'))throw Error('Prévia de áudio indisponível.')
      return data
    }:undefined,
    frame:video?time=>drive.native('frame',{src,time}):undefined,
    image:crop?()=>{
      const page=$('#sample-page')||$('.page.selected')||$('.page')
      if(!page?.naturalWidth)throw Error('Aguarde a página.')
      const [x,y,w,h]=crop._rect||[0,0,page.naturalWidth,page.naturalHeight]
      const scale=Math.min(1,2048/Math.max(w,h),Math.sqrt(2000000/(w*h)))
      const c=document.createElement('canvas')
      c.width=Math.round(w*scale);c.height=Math.round(h*scale)
      c.getContext('2d').drawImage(page,x,y,w,h,0,0,c.width,c.height)
      return c.toDataURL('image/png')
    }:undefined,
    commit:v=>{
      if(canPlay){
        $('#clip-start').value=(v?.start??start).toFixed(2)
        $('#clip-end').value=(v?.end??end).toFixed(2)
        $('#clip-enhance').checked=v?.enhance??enhance
      }
      panel._prepared=v?.image
    }
  })
  if(canPlay){
    for(const id of ['#clip-start','#clip-end','#clip-enhance'])$(id).onchange=()=>attachStudio()
  }
}

function setupCrop() {
  const canvas = $('#crop'),
    image = $('#sample-page') || $('.page.selected') || $('.page')
  if (!image?.naturalWidth) {
    canvas.hidden = true
    return
  }
  canvas.hidden = false
  const w = image.naturalWidth,
    h = image.naturalHeight,
    scale = Math.min(1, 960 / Math.max(w, h))
  const ctx = canvas.getContext('2d')
  canvas.width = w * scale
  canvas.height = h * scale
  canvas._rect = null
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const point = (e) => {
    const box = canvas.getBoundingClientRect()
    return [
      Math.min(w, Math.max(0, ((e.clientX - box.left) / box.width) * w)),
      Math.min(h, Math.max(0, ((e.clientY - box.top) / box.height) * h)),
    ]
  }
  let start
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    start = point(e)
  }
  canvas.onpointermove = (e) => {
    if (!start) return
    const [x, y] = point(e)
    const rect = [
      Math.min(x, start[0]),
      Math.min(y, start[1]),
      Math.abs(x - start[0]),
      Math.abs(y - start[1]),
    ]
    if (rect[2] < 10 || rect[3] < 10) return
    canvas._rect = rect
    ctx.fillStyle = '#17103588'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const scaled = rect.map((x) => x * scale)
    ctx.drawImage(image, ...rect, ...scaled)
    ctx.strokeStyle = '#ab8cff'
    ctx.lineWidth = 3
    ctx.strokeRect(...scaled)
  }
  canvas.onpointerup = canvas.onpointercancel = () => {
    start = null
    attachStudio()
  }
  attachStudio()
}
let saving=false
async function saveCard() {
  if(saving)return
  saving=true
  const button=$('#popup [data-action="save"]')
  button.disabled=true
  try {await persistCard()} catch(e){notify(e.message||'Não foi possível gravar o cartão.')} finally {saving=false;button.disabled=false}
}
async function persistCard() {
  const destination=$('#attachment')?._target
  if(destination) {
    const {card,row}=destination
    const current=cards.find(c=>c.id===card.id)
    if(!current || current.term!==card.term || current.reading!==card.reading || current.kind!==card.kind ||
       !row.body.startsWith(row.surface,row.at))return notify('O cartão mudou. Confira a seleção.')
    const clip=$('#with-clip')?.checked && getClip()
    if($('#with-clip')?.checked && !clip)return
    return saveExample({...current,w:row.w,picked:row,clip,sentence:row.body,target:row.surface,offset16:row.at},current,destination.filters)
  }
  const value = (id) => $('#' + id).value.trim()
  const term = value('term'),
    reading = value('reading') || term,
    deck = value('deck'),
    labels = value('card-tags'),
    definition = ($('#definition')._changed ? $('#definition').innerText : $('#definition')._original).trim(),
    kind = value('card-kind'),
    sentence = value('sentence') || term,
    target = value('sentence') ? value('target') || term : term
  const scanAt = Number($('#sentence').dataset.offset16)
  const offset16 = scanAt >= 0 && sentence.startsWith(target,scanAt) ? scanAt : sentence.indexOf(target)
  if (!term || !definition || !sentence.includes(target))
    return notify('Confira a palavra, a definição e o destaque na frase.')
  const picked = $('#sentence')._example
  const w = picked?.w || reader?.w || mobileSource,
    now = Date.now()
  const clip = $('#with-clip')?.checked && getClip()
  if ($('#with-clip')?.checked && !clip) return
  if (editId) {
    const c = cards.find((c) => c.id === editId),
      e = examples.find((e) => e.card === editId && e.id === $('#sentence').dataset.sample)
    const updates = {
      labels,
      term,
      reading,
      deck,
      kind,
      definition,
      source:
        entryList.find((r) => r.definition === definition)?.source ||
        (definition === c.definition ? c.source : 'Android'),
    }
    saveFormat(c.id, definition)
    updates.rich=log.rich[c.id]?.html || (c.definition===definition?c.rich:'') || ''
    log.edits[c.id] = {...log.edits[c.id],...updates}
    const local = log.cards.find((x) => x.id === c.id)
    if (local) Object.assign(local, updates)
    if (e) {
      const {voice}=$('#sentence').dataset
      const props = { sentence, target, offset16 }
      if(asset(voice))Object.assign(props,{voice,synth:0})
      log.sampleEdits[e.id] = {...log.sampleEdits[e.id],...props}
      const original = log.examples.find((x) => x.id === e.id)
      if (original) Object.assign(original, props)
    } else {
      if (!log.works.some((x) => x.id === w.id)) log.works.push({ ...w })
      log.examples.push({
        id: uid(),
        card: c.id,
        work: w.id,
        sentence,
        target,
        offset16,
        pos: 0,
        image: '',
        voice: '',
        synth: 0,
        created: now,
      })
    }
    if (store()) {
      go('cards')
      notify('Cartão atualizado.')
    }
    return
  }
  return saveExample({w,picked,clip,sentence,target,offset16,term,reading,definition,kind,deck,labels})
}
async function saveExample({w,picked,clip,sentence,target,offset16,term,reading,definition,kind,deck,labels},destination,filters) {
  const now=Date.now()
  const pos = picked?.position ?? $('#sample-media')?._draft?.start ?? ((reader?.position || 0) + ($('.page.second.selected') ? 1 : 0))
  const draft=$('#sample-media')?._draft
  const prepared=$('#sample-media')?._prepared
  if(draft&&$('#player')?.seeking)return notify('Aguarde a imagem da fala.')
  const frame = $('video#sample-player')
  if (picked && frame && !frame.error && (frame.seeking || frame.readyState<2))
    return notify('Aguarde a prévia da imagem antes de salvar.')
  if (picked && $('#sample-page') && !$('#sample-page').complete)
    return notify('Aguarde o carregamento da página.')
  let c=destination||cards.find(x=>x.deck===deck && x.term===term && x.reading===reading && x.definition===definition && x.kind===kind)
  if(c && alreadyAttached(examples,c.id,w.id,sentence,pos))
    return notify('Este exemplo já existe.')
  const mediaTitle=term+'_'+reading
  let voice=''
  if(clip){
    const panel=$('#popup #sample-media')
    voice=await drive.native('clip',{...clip,title:mediaTitle+'_Frase_'+w.title})
    if(!asset(voice))throw Error('Falha ao salvar o áudio. Confira o recorte.')
    if(!panel.isConnected)return
  }
  if (!reader && !picked && !log.works.some((x) => x.id === w.id)) log.works.push({ ...w })
  if (!c) {
    const id = uid()
    c = {
      id,
      term,
      reading,
      deck,
      definition,
      labels,
      sense: 'android:' + id,
      kind,
      mastery: '',
      created: now,
      word_audio: '',
      word_synth: 0,
      source: entryList.find((x) => x.definition === definition)?.source || 'Android',
      due: 0,
      reps: 0,
      last_review: 0,
      stability: null,
      difficulty: null,
      fast: null,
    }
    cards.push(c)
    log.cards.push(c)
  }
  let image = '', captureFailed=false
  try {
    const src = picked ? $('#sample-page') || $('video#sample-player') :
      $('video') || $('.page.selected') || $('.page')
    if(prepared){
      image=Nagi.snapshot(prepared.split(',')[1],mediaTitle+'_Imagem_'+w.title)
    }else if (src) {
      const canvas = document.createElement('canvas'),
        width = src.videoWidth || src.naturalWidth,
        height = src.videoHeight || src.naturalHeight
      const [x, y, cw, ch] = $('#crop')?._rect || [0, 0, width, height]
      const scale = Math.min(1, 1600 / Math.max(cw, ch))
      canvas.width = cw * scale
      canvas.height = ch * scale
      if (cw && ch) {
        const ctx=canvas.getContext('2d')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(src, x, y, cw, ch, 0, 0, canvas.width, canvas.height)
        for (const quality of [.91,.86,.8,.74]){
          const data=canvas.toDataURL('image/jpeg',quality).split(',')[1]
          if(data.length<=2500000){image=Nagi.snapshot(data,mediaTitle+'_Imagem_'+w.title);break}
        }
      }
    }
    captureFailed=!!src&&!image
  } catch {captureFailed=true}
  const sample = {
    id: uid(),
    card: c.id,
    work: w.id,
    sentence,
    target,
    offset16,
    pos,
    image,
    voice,
    synth: 0,
    created: now,
  }
  if (!destination) {
    saveFormat(c.id, definition)
    if(log.rich[c.id])c.rich=log.rich[c.id].html
  }
  examples.push(sample)
  log.examples.push(sample)
  if (!store()) {
    init()
    return
  }
  closeDialog()
  if (destination) {
    if (filters) reinforceVocabulary(filters)
    else cardDetails(cards.findIndex(x=>x.id===c.id))
    return notify(captureFailed?'Exemplo adicionado sem imagem.':'Exemplo adicionado ao cartão.')
  }
  if (!reader) go('cards')
  if(captureFailed)return notify('Cartão salvo sem imagem. Não foi possível capturar o quadro.')
  notify('Cartão salvo em ' + deck)
}
let audioEngine
function balance(player) {
  // A single playback graph per clip keeps quiet speech audible and limits peaks.
  try {
    audioEngine ??= new AudioContext()
    if (audioEngine.state === 'suspended') audioEngine.resume().catch(() => {})
    const limiter = audioEngine.createDynamicsCompressor(),
      gain = audioEngine.createGain()
    limiter.threshold.value = -18
    limiter.ratio.value = 6
    limiter.attack.value = 0.003
    gain.gain.value = 1.9
    const node = audioEngine.createMediaElementSource(player)
    node.connect(gain).connect(limiter).connect(audioEngine.destination)
    player._disconnect = () => {
      node.disconnect()
      gain.disconnect()
      limiter.disconnect()
    }
  } catch {}
}
function applyReader() {
  const p = reader.prefs,
    r = reader,
    el = $('#text'),
    player = $('#source audio') || $('#player')
  el.style.setProperty('--ja',p.font==='Com serifa'?'serif':'sans-serif')
  el.style.fontSize = (r.cues ? p.subtitleSize : p.size) + 'px'
  el.style.lineHeight = p.line
  el.classList.toggle('vertical', p.vertical && !!r.lines)
  const wrap = $('#reading-box')
  wrap.dataset.paper = p.paper
  if (player) {
    player.playbackRate = p.speed
    player.volume = p.volume / 100
  }
  if (r.manga) $('#source').dataset.paper = p.paper
  if (r.count) turn(0)
}
function bookmark() {
  const r = reader,
    id = r.w.id
  if (r.loading) return
  const saved = (log.marks[id] ??= [])
  log.markedAt[id]=Date.now()
  const index = saved.findIndex((x) => Math.floor(x.position) === Math.floor(r.position))
  if (index >= 0) saved.splice(index, 1)
  else saved.push({ position: r.position, label: $('#position').textContent + ' · ' + r.text.slice(0, 48) })
  store(false)
  notify(index >= 0 ? 'Marcador removido.' : 'Posição marcada.')
}
function jump(value) {
  const r = reader
  closeDialog()
  if (!Number.isFinite(value)) return
  if (r.count) {
    r.position = Math.floor(value)
    turn(0)
  } else if ($('#player')) $('#player').currentTime = value
}
function readerIndex() {
  const r = reader
  if (r.loading) return
  const saved = log.marks[r.w.id] || []
  const rows = r.cues || r.lines || (r.manga?Array.from({length:r.count},(_,i)=>pageBody(r,i)):[])
  $('#player')?.pause()
  sheet(
    r.cues?'Transcrição':'Navegar',
    '<label>Ir para ' +
      (r.count ? (r.manga ? 'a página' : 'o trecho') : 'a posição em segundos') +
      '<div class="filters"><input type="number" id="jump" min="' +
      (r.count ? 1 : 0) +
      '" value="' +
      Math.floor(r.position + (r.count ? 1 : 0)) +
      '">' +
      btn('seek', 'Ir', 'sub') +
      '</div></label>' +
      (saved.length
        ? '<h2>Marcadores</h2><div class="list">' +
          saved.map((x) => tile('jump', 'mark', x.label, '', x.position)).join('') +
          '</div>'
        : '') +
      (rows.length
        ? btn('study-picks',icon('study')+'Sugestões de estudo','sub')+'<label>' +
          (r.cues ? num(rows.length)+' falas' : 'Buscar na obra') +
          '<input id="find-line" type="search" placeholder="Procurar trecho"></label><div class="list" id="passages"></div>'
        : ''),
  )
  if (!rows.length) return
  const render = () => {
    const q = $('#find-line').value.trim().toLowerCase(),
      found = []
    for (let j = 0; j < rows.length && found.length < 80; j++) {
      const line = rows[j],
        text = (r.cues ? line.body : line) || '',
        pos = r.cues ? Math.max(0,line.position + reader.prefs.delay) : j
      if (!text || (!q && pos < r.position - (r.cues ? 12 : 2)) || !text.toLowerCase().includes(q)) continue
      if(r.cues){
        const active=r.position>=pos && r.position<(line.end||rows[j+1]?.position||line.position+9)+reader.prefs.delay
        found.push(btn('jump','<time>'+fmt(pos)+'</time><span lang="ja">'+esc(text)+'</span>','transcript-row'+(active?' current':''),pos))
      }else found.push(tile('jump','text',text.slice(0,84),String(j+1),pos))
    }
    $('#passages').innerHTML = found.join('') || '<p class="empty">Nenhum trecho encontrado.</p>'
  }
  $('#find-line').oninput = render
  render()
}
let swipe
document.addEventListener(
  'touchstart',
  (e) => {
    swipe =
      reader?.count &&
      $('#shade').hidden &&
      e.touches.length === 1 &&
      e.target.closest('#reading-box,#source')
        ? e.touches[0]
        : null
  },
  { passive: true },
)
document.addEventListener(
  'touchend',
  (e) => {
    if (!swipe || !reader?.count) return
    const t = e.changedTouches[0],
      dx = t.clientX - swipe.clientX,
      dy = t.clientY - swipe.clientY
    swipe = null
    if (
      Math.abs(dx) < 70 ||
      Math.abs(dx) < Math.abs(dy) * 2 ||
      String(getSelection()) ||
      $('.vertical') ||
      (reader.prefs.zoom > 100 && reader.manga)
    )
      return
    turn(Math.sign(dx) * (reader.manga && reader.prefs.rtl ? 1 : -1))
  },
  { passive: true },
)
function epub(bytes, r) {
  let total = 0
  r.ruby = []
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/\.(xml|opf|html?|xhtml)$/i.test(f.name)) return false
      if ((total += f.originalSize) > 40000000 || f.originalSize > 6000000)
        throw Error('O texto do EPUB ultrapassa o limite de leitura.')
      return true
    },
  })
  const xml = (path) => new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml')
  const path = xml('META-INF/container.xml').querySelector('rootfile').getAttribute('full-path')
  const opf = xml(path),
    lines = []
  const hrefs = new Map(
    Array.from(opf.querySelectorAll('manifest item'), (n) => [n.id, n.getAttribute('href')]),
  )
  for (const ref of opf.querySelectorAll('spine itemref')) {
    const key = decodeURIComponent(
      new URL(hrefs.get(ref.getAttribute('idref')), 'https://nagi.invalid/' + path).pathname.slice(1),
    )
    if (!files[key]) continue
    const doc = new DOMParser().parseFromString(strFromU8(files[key]), 'text/html')
    doc.querySelectorAll('rp,script,style').forEach((n) => n.remove())
    const paragraphs = Array.from(doc.querySelectorAll('p,h1,h2,h3,h4,li'))
    for (const n of paragraphs.length ? paragraphs : [doc.body]) {
      const fragment = (node) => {
        if (node.nodeType === 3) return esc(node.textContent)
        const html = Array.from(node.childNodes, fragment).join('')
        return node.localName === 'ruby'
          ? '<ruby>' + html + '</ruby>'
          : node.localName === 'rt'
            ? '<rt>' + html + '</rt>'
            : html
      }
      const rich = n.querySelector('ruby') ? fragment(n) : ''
      n.querySelectorAll('rt').forEach((el) => el.remove())
      if (n.textContent.trim()) {
        lines.push(n.textContent.trim())
        r.ruby.push(rich)
      }
    }
  }
  return lines
}
window.addEventListener('keydown',event=>{
  if(!reader || reader.loading || page!=='reading' || !$('#shade').hidden || event.isComposing ||
     event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey ||
     !['ArrowLeft','ArrowRight'].includes(event.key) ||
     event.target.closest?.('input,select,textarea,[contenteditable=true],[role=slider]'))return
  const player=$('#player')||$('#source audio')
  if(!player)return
  event.preventDefault()
  seekSentence(reader,player,event.key==='ArrowRight'?1:-1,reader.prefs.delay,event.shiftKey,turn)
},true)
function remember() {
  if (!reader || reader.loading || !$('#shade').hidden || document.hidden) return
  const r = reader,
    player = $('#player') || $('#source audio')
  if (player && !r.lines && (player.paused || player.readyState < 2)) return
  if ((!player || player.paused) && Date.now() - r.touch > 90000) return
  r.elapsed++
  if (player && !player.paused) r.listening++
  else if (!r.seen.has(r.position)) {
    r.seen.add(r.position)
    r.chars += Array.from((r.text || '').replace(/\s/g, '')).length
  }
  if (r.elapsed % 20 === 0) checkpoint()
}
setInterval(remember, 1000)
function checkpoint() {
  if (!reader || reader.loading || !$('#position')) return
  const r = reader,
    w = r.w,
    stamp = Date.now()
  const update = (key, record, id = 'id') => {
    const i = log[key].findIndex((x) => x[id] === record[id])
    if (i === -1) log[key].push(record)
    else log[key][i] = record
  }
  Object.assign(w, { changed: stamp, position: r.position, progress: $('#position').textContent })
  if (r.lines && $('#source audio')) (log.attach[w.id] ??= {}).time = $('#source audio').currentTime
  update('works', workRecord(w))
  if (!r.elapsed) {
    store(false)
    return
  }
  update('sessions', { id: r.id, work: w.id, stamp, seconds: r.elapsed, note: 'Android', manual: 0 })
  update(
    'session_metrics',
    { session: r.id, chars: r.chars, pages: r.manga ? r.seen.size : 0, listening: r.listening },
    'session',
  )
  store()
}
window.checkpoint = checkpoint
function finishSession() {
  reader?.stopChapters?.()
  if (!reader) return
  checkpoint()
  $('#player')?.pause()
  $('#source audio')?.pause()
  reader = undefined
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    checkpoint()
    $('#player')?.pause()
    $('#source audio')?.pause()
    Nagi.silence?.()
  }
})
async function read(w) {
  if(w.remote){
    sheet('Detalhes da obra',activitySummary(w)+
      '<p class="hint">O histórico está disponível. Para abrir a obra, receba o arquivo do computador pela rede local.</p>'+
      btn('sync-lan',icon('wifi')+'Transferir pela rede local','primary'))
    return
  }
  const path = asset(w.path),
    ext = path.split('.').pop()
  const r = (reader = {
    prefs:{...log.prefs,...seriesLook(w)},
    id: uid(),
    position: w.position || 0,
    w,
    manga: w.kind === 'Mangá',
    text: '',
    elapsed: 0,
    listening: 0,
    chars: 0,
    seen: new Set(),
    touch: Date.now(),
    loading: true,
  })
  screen(
    'reading',
    '<div class="row">' +
      tool('library', 'back', 'Voltar à biblioteca') +
      '<small id="position"></small>' +
      tool('index', 'search', 'Buscar e navegar') +
      tool('mark', 'mark', 'Marcar posição') +
      tool('pref', 'options', 'Ajustar leitor', r.manga ? 6 : w.kind === 'Novel' ? 4 : 5) +
      '</div><h2 lang="ja">' +
      esc(w.title) +
      '</h2><div id="source">Abrindo…</div><section id="reading-box" class="stack box"><div class="jp" id="text" lang="ja"></div><div class="row" id="turn"></div><div class="row">' +
      tool('say', 'sound', 'Ouvir trecho') +
      btn('mine', icon('add') + 'Criar cartão', 'primary') +
      '</div></section>',
  )
  function controls(){
    partPanel(r,works,{sheet,fmt,notify,closeDialog,
      create(d){
        dialog('',false,undefined,undefined,undefined,d)
        if($('#sample-media'))$('#sample-media')._draft=d
      },
      advance(next){
        closeDialog();finishSession()
        void read(next)
      }})
  }
  const rows = (db.passages || []).filter((x) => x.work === w.id).sort((a, b) => a.line - b.line)
  try {
    if (w.kind === 'Vídeo' || w.kind === 'Escuta') {
      const type = w.kind === 'Vídeo' ? 'video' : 'audio'
      $('#source').innerHTML =
        (type === 'audio' ? '<div class="poster"><div class="cover">' + art(w) + '</div></div>' : '') +
        '<' +
        type +
        ' id="player" playsinline controls preload="metadata" src="' +
        path +
        '"></' +
        type +
        '><small id="playback"></small>'
      const player = $('#player')
      if(type==='video'){
        const job=chapterJob(w)
        const stage=document.createElement('div')
        stage.className='episode-stage'
        player.replaceWith(stage)
        stage.append(player)
        const skip=document.createElement('button')
        skip.className='episode-skip'
        skip.type='button'
        skip.hidden=true
        stage.append(skip)
        let report=chapterIndex.read(job)
        const nav=document.createElement('div')
        nav.className='episode-nav'
        stage.after(nav)
        const seekSection=sec=>{r.cue=null;player.currentTime=sec;update()}
        const renderChapters=()=>{
          const sections=report?.sections||[]
          nav.hidden=!sections.length
          nav.replaceChildren()
          if(!sections.length)return
          for(const part of sections){
            const button=document.createElement('button')
            button.type='button'
            button.textContent=part.label.replace(/^Chapter\s+0*(\d+)$/i,'Capítulo $1')
            const times=document.createElement('small')
            times.textContent=fmt(part.start)+' – '+fmt(part.end)+(part.source==='estimate'?' · estimativa':'')
            button.title=times.textContent
            button.setAttribute('aria-label',button.textContent+' · '+times.textContent)
            button.dataset.kind=part.type
            button.onclick=()=>seekSection(part.start)
            nav.append(button)
          }
        }
        renderChapters()
        const current=()=>activeChapter(report?.marks||[],player.currentTime)
        const update=()=>{
          const mark=current()
          const active=report?.sections?.findIndex(p=>p.start<=player.currentTime && player.currentTime<p.end)??-1
          if(nav.dataset.active!==String(active)){
            nav.dataset.active=String(active)
            Array.from(nav.children).forEach((b,i)=>b.setAttribute('aria-current',String(i===active)))
            const target=nav.children[active]
            if(target)nav.scrollLeft=target.offsetLeft-12
          }
          skip.hidden=!mark
          if(mark && skip.dataset.type!==mark.type){
            skip.dataset.type=mark.type
            skip.innerHTML=icon('next')+'Pular '+chapterName(mark.type).toLowerCase()
          }
        }
        r.stopChapters=chapterIndex.subscribe(()=>{
          const latest=chapterIndex.read(job)
          if(latest===report || (latest && JSON.stringify(latest)===JSON.stringify(report)))return
          report=latest
          delete nav.dataset.active
          renderChapters()
          update()
        })
        if(!report)void chapterIndex.analyze(job)
        update()
        player.addEventListener('timeupdate',update)
        player.addEventListener('seeked',update)
        skip.onclick=()=>{
          const mark=current()
          if(mark){
            r.cue=null
            player.currentTime=mark.end
            update()
          }
        }
      }
      player.onloadedmetadata = () => {
        player.currentTime = r.position
      }
      player.onerror = () => {
        $('#playback').textContent =
          'Formato incompatível com o aparelho. Use uma versão MP4 (H.264/AAC) ou áudio compatível.'
      }
      await loadText(r,rows)
      if (r !== reader) return
      const cues=r.cues
      if(type==='video')$('#playback').insertAdjacentHTML('afterend',
        '<div class="row" id="video-alignment">'+(cues.length ?
          btn('align-sub',icon('refresh')+'Sincronizar legenda','sub') :
          btn('subtitle',icon('text')+'Vincular legenda','sub',works.findIndex(item=>item.id===w.id)))+'</div>')
      $('#turn').innerHTML =
        btn('skip', icon('previous') + '10 s', 'sub', -10) +
        btn('index', 'Transcrição', 'link') +
        btn('skip', icon('forward') + '10 s', 'sub', 10)
      applyReader()
      player.ontimeupdate = () => {
        if (r !== reader) return
        const cues = r.cues
        r.position = player.currentTime
        $('#position').textContent = fmt(r.position)
        const now = r.position - reader.prefs.delay
        if (r.cue && now >= r.cue.end && now - r.cue.end < 0.6) {
          const old = r.cue
          r.cue = null
          if (reader.prefs.repeat) {
            player.currentTime = Math.max(0, old.position + reader.prefs.delay)
            return
          }
          if (reader.prefs.pause) player.pause()
        }
        let lo = 0,
          hi = cues.length
        while (lo < hi) {
          const mid = (lo + hi) >> 1
          if (cues[mid].position <= now) lo = mid + 1
          else hi = mid
        }
        const cue = cues[lo - 1]
        r.cue = cue ? { ...cue, end: cue.end || cues[lo]?.position || cue.position + 9 } : null
        const value = cue && now < r.cue.end ? cue.body : ''
        if (!value) r.cue = null
        if (value !== r.text) {
          r.text = value
          $('#text').innerHTML = typeset(value)
        }
      }
      $('#position').textContent = fmt(r.position)
      r.loading = false
      controls()
      return
    }
    if (r.manga) {
      r.single = /^(png|jpg|jpeg|webp)$/.test(ext)
      r.count = r.single ? 1 : Nagi.pages(path)
      r.pages = (db.pages || []).filter((x) => x.work === w.id)
      r.mokuro=await mokuro(w,asset).catch(()=>{notify('Confira o arquivo Mokuro. A leitura por área continua disponível.');return []})
      if(r!==reader)return
      $('#reading-box').insertAdjacentHTML('afterbegin',btn('edit-page','Ler e editar balões','sub'))
      $('#source').innerHTML =
        '<div id="spread"><img class="page selected" alt="Página do mangá"><img class="page second" alt="Página seguinte" hidden></div>'
      $('#spread').onclick = (e) => {
        const box = $('#source').getBoundingClientRect(),
          edge = (e.clientX - box.left) / box.width
        if (reader.prefs.tap && reader.prefs.zoom <= 100 && (edge < 0.18 || edge > 0.82)) {
          turn((edge < 0.18 ? 1 : -1) * (reader.prefs.rtl ? 1 : -1))
          return
        }
        if (!e.target.classList.contains('page')) return
        document.querySelectorAll('.page').forEach((el) => el.classList.toggle('selected', el === e.target))
        const selected = r.position + (e.target.classList.contains('second') ? 1 : 0)
        r.text = pageBody(r,selected)
        $('#text').textContent = r.text
      }
    } else {
      await loadText(r,rows)
      if (r !== reader) return
      r.count = r.lines.length
      const track = narrationPath(w)
      $('#source').innerHTML = track
        ? '<audio controls src="' +
          track +
          '"></audio><div class="row">' +
          btn('skip', icon('previous') + '10 s', 'link', -10) +
          btn('skip', icon('forward') + '10 s', 'link', 10) +
          '</div>'
        : ''
      if (track) {
        const player = $('#source audio')
        player.onloadedmetadata = () => {
          if (r === reader) player.currentTime = log.attach[w.id]?.time || 0
        }
        if(player.readyState>=1)player.onloadedmetadata()
      }
    }
    if (!r.count) throw Error('Sem páginas disponíveis neste arquivo.')
    r.loading = false
    applyReader()
    controls()
  } catch (e) {
    if (r === reader) {
      $('#source').textContent = 'Não foi possível abrir esta obra. ' + e.message
    }
  }
}
function turn(n) {
  const r = reader
  if (!r?.count) return
  const pair = r.manga && reader.prefs.spread
  if (pair && n === 1 && r.position + 2 >= r.count) return
  r.position = Math.max(
    0,
    Math.min(r.count - 1, Math.floor(r.position) + n * (pair && Math.abs(n) === 1 ? 2 : 1)),
  )
  const i = r.position
  $('#position').textContent = (r.manga ? 'Página ' : 'Trecho ') + (i + 1) + ' / ' + r.count
  if (r.manga) {
    const p = r.prefs,
      spread = $('#spread'),
      both = pair && i + 1 < r.count
    spread.style.width = p.zoom + '%'
    spread.style.gap = p.gap + 'px'
    spread.style.flexDirection = p.rtl ? 'row-reverse' : 'row'
    spread.classList.toggle('fit', p.fit === 'Página inteira' && p.zoom === 100)
    spread.classList.toggle('double', both)
    spread.style.filter =
      'contrast(' +
      p.contrast +
      '%) brightness(' +
      p.bright +
      '%) grayscale(' +
      Number(p.gray) +
      ') invert(' +
      Number(p.invert) +
      ')'
    document.querySelectorAll('.page').forEach((img, j) => {
      img.hidden = !!j && !both
      img.classList.toggle('selected', !j)
      if (img.hidden) return
      img.onerror = () => notify('Não foi possível abrir esta página.')
      img.src = r.single ? r.w.path : 'page/' + (i + j) + '/' + r.w.path
    })
    r.first = r.pages.some((x) => x.number === 0) ? 0 : 1
    r.text = pageBody(r,i)
  } else r.text = r.lines[i] || ''
  if (reader.prefs.furigana && r.ruby?.[i]) $('#text').innerHTML = r.ruby[i]
  else $('#text').textContent = r.text
  $('#turn').innerHTML = btn('before', '← Anterior', 'sub') + btn('after', 'Próximo →', 'sub')
  $('[data-action=before]').disabled = !i
  $('[data-action=after]').disabled = i + (pair ? 2 : 1) >= r.count
  r.touch = Date.now()
  window.scrollTo(0, 0)
}
function mine(q, scanAt) {
  $('#player')?.pause()
  $('audio')?.pause()
  dialog(q || String(getSelection()).trim(), false, undefined, undefined, scanAt)
}
function openOptions(i, deck) {
  selectedDeck = deck
  const p = deck ? prefs(deck) : (reader?.prefs||log.prefs)
  sheet(
    deck || sections[i][1],
    (reader?'<small>Os ajustes de leitura serão lembrados para esta série e edição.</small>':'') + options(i, p) +
      '<div class="row">' +
      btn('reset-options', deck ? 'Herdar opções' : 'Restaurar padrão', 'link', i) +
      btn('save-options', icon('check') + 'Salvar', 'primary', i) +
      '</div>',
  )
}
function updateOptions(i, reset) {
  const changes = {}
  for (const k of sections[i][3]) {
    const el = $('#pref-' + k)
    if (!reset && !el.reportValidity()) return
    changes[k] = reset
      ? defaults[k]
      : el.type === 'checkbox'
        ? el.checked
        : el.type === 'number'
          ? el.valueAsNumber
          : el.value
  }
  if (selectedDeck) log.decks[selectedDeck] = reset ? {} : changes
  else if(reader&&[4,5,6].includes(i)){
    if(!setLook(reader.w,changes,reset))return notify('Sem espaço para salvar o estilo.')
    reader.prefs={...log.prefs,...seriesLook(reader.w)}
  }else Object.assign(log.prefs, changes)
  if(i===2){
    if(selectedDeck){
      for(const key of ['retention','retry','maximum','cooldown','grades']){
        if(!reset)log.prefs[key]=changes[key]
        delete log.decks[selectedDeck][key]
      }
      if(!reset)recordStudy(log,'')
    }
    recordStudy(log,selectedDeck,reset)
  }
  if (i === 1) activeLevel = log.prefs.level
  if (!store(i===2)) {
    init()
    return
  }
  closeDialog()
  applyPrefs()
  if (reader) applyReader()
  else go(page)
  notify('Preferências salvas.')
}
function providers() {
  const linked=Nagi.tmdbReady?.()
  sheet('Identificação de obras',
    '<label class="auto"><input type="checkbox" id="catalog-online" '+(Nagi.catalogue?.()===false?'':'checked')+'>Identificar obras online</label>'+
    '<p>Pesquise no AniList ou escolha TVmaze para séries. Para buscar pelo IMDb, cole o código ou o link no TVmaze ou no TMDB.</p>'+
    '<div class="stack box"><img alt="TMDB" width="104" src="tmdb.svg"><b>'+(linked?'TMDB conectado':'Filmes e séries')+'</b>'+
    '<p class="hint">O token de leitura fica protegido neste aparelho. Ele não acompanha os cartões na sincronização.</p>'+
    '<button id="tmdb-site" class="link">Obter token no TMDB</button>'+
    '<form id="tmdb-form" class="stack"><label>API Read Access Token<input id="tmdb-token" autocomplete="off" spellcheck="false" type="password" maxlength="8192" required></label>'+
    '<button class="primary" type="submit">Validar e salvar</button></form>'+
    (linked?'<button class="link" id="tmdb-unlink">Remover token</button>':'')+'<small id="tmdb-state" role="status"></small></div>'+
    '<small>This product uses the TMDB API but is not endorsed or certified by TMDB.</small>'+
    '<small>Dados adaptados do TVmaze (www.tvmaze.com), sob licença CC BY-SA.</small>')
  $('#catalog-online').onchange=e=>Nagi.setCatalogue(e.target.checked)
  $('#tmdb-site').onclick=()=>Nagi.tmdbSettings()
  const state=$('#tmdb-state')
  const submit=async remove=>{
    const input=$('#tmdb-token')
    const token=input.value
    input.value=''
    state.textContent=remove?'Removendo…':'Validando…'
    const buttons=$('#popup').querySelectorAll('#tmdb-form button,#tmdb-unlink')
    buttons.forEach(b=>b.disabled=true)
    try{
      if(!await drive.native(remove?'tmdbRemove':'tmdbSave',remove?{}:{token}))throw Error('Não foi possível salvar.')
      if(state.isConnected)providers()
      notify(remove?'Token removido.':'TMDB conectado.')
    }catch(e){state.textContent=e.message;buttons.forEach(b=>b.disabled=false)}
  }
  $('#tmdb-form').onsubmit=e=>{e.preventDefault();void submit(false)}
  if(linked)$('#tmdb-unlink').onclick=()=>submit(true)
}
function action(a, key, i) {
  switch (a) {
    case 'batch':
      batchImport()
      break
    case 'batch-save':
      importCards()
      break
    case 'theme':
      log.prefs.theme = dark() ? 'Claro' : 'Escuro'
      applyPrefs()
      store(false)
      break
    case 'recheck':closeDialog();Nagi.checkFolder();break
    case 'forget-folder':Nagi.forgetFolder();closeDialog();notify('Acesso à pasta removido.');break
    case 'compare-subs':compareImports([works[i]],()=>notify('Legenda atualizada.'));break
    case 'prep-toggle':prepare.toggle(works[i]);prepare.observe(works);manageWork(i);break
    case 'edit-page':{
      const r=reader
      editPage(r,{sheet,notify,refresh(index){
        if(r===reader){r.text=pageBody(r,index);$('#text').textContent=r.text}
      }})
      break
    }
    case 'add-work':
      return (
        sheet(
          'Adicionar obra',
          '<div class="list">' +
            tile('import', 'folder', 'Escolher arquivos', 'Vídeos, livros, mangás e áudio', 'library') +
            tile('import','folder','Importar pasta de vídeos','Episódios e legendas da mesma pasta','libraryFolder') + folderActions() +
            tile('file', 'download', 'Importar pacote .nagi', 'Coleção do Desktop') +
            '</div><label class="auto"><input id="catalogue" type="checkbox" '+(Nagi.catalogue?.()===false?'':'checked')+'>Identificar obras online</label><p class="hint">A consulta envia apenas o nome da série. Escolha uma capa e confirme para aplicar a ficha às partes compatíveis do lote.</p><p class="hint">Escolha uma pasta de vídeos ou selecione os episódios junto com suas legendas. O Nagi combina os nomes e prioriza as faixas em japonês.</p>',
        ) || true
      )
    case 'import':
      if($('#catalogue'))Nagi.setCatalogue?.($('#catalogue').checked)
      closeDialog()
      Nagi.selectFile(key, '')
      break
    case 'restore':
      sheet(
        'Restaurar backup',
        '<p>A cópia selecionada substituirá a coleção, os arquivos e os ajustes deste aparelho. Salve um backup da coleção atual antes de continuar.</p>' +
          btn('import', 'Escolher backup para restaurar', 'again', 'restore') +
          btn('close', 'Cancelar'),
      )
      break
    case 'providers':providers();break
    case 'notices':
      sheet('Créditos e licenças', '<div id="licenses">Carregando…</div>')
      fetch('notices.txt')
        .then((r) => r.text())
        .then((text) => {
          if ($('#licenses')) $('#licenses').textContent = text
        })
        .catch(() => notify('Não foi possível abrir as licenças.'))
      break
    case 'work':
      manageWork(i)
      break
    case 'chapters':
      chapterPanel(i)
      break
    case 'identify-work':
      if(Nagi.catalogue?.()===false){
        sheet('Identificar obra','<p>Permitir a consulta pelo título nos catálogos para selecionar os metadados e a capa?</p>'+btn('allow-identify','Ativar consultas','primary',i))
      }else identifyWorks([[works[i]]])
      break
    case 'allow-identify':
      Nagi.setCatalogue(true)
      identifyWorks([[works[i]]])
      break
    case 'save-work': {
      const w = works[i],
        name = $('#work-title').value.trim()
      if (!name) {
        notify('Informe o título.')
        break
      }
      log.stars[w.id] = $('#favorite').checked
      Object.assign(w,{title:name,status:$('#work-state').value,changed:Date.now()})
      log.works=log.works.filter(x=>x.id!==w.id).concat(workRecord(w))
      store(false)
      go('library')
      break
    }
    case 'cover':
    case 'subtitle':
    case 'narration':
      closeDialog()
      Nagi.selectFile(a, works[i].id)
      break
    case 'trash-work':
    case 'trash-card':
      log.trash[(a === 'trash-card' ? cards : works)[i].id] = Date.now()
      store(false)
      go(page)
      notify('Movido para a lixeira deste aparelho.')
      break
    case 'recover':
      delete log.trash[$('#app')._trash[i].id]
      store(false)
      go('trash')
      break
    case 'pref':
      openOptions(i)
      break
    case 'save-options':
    case 'reset-options':
      updateOptions(i, a === 'reset-options')
      break
    case 'new-deck':
      sheet(
        'Novo baralho',
        '<label>Nome<input id="new-deck" maxlength="100" placeholder="Nome do baralho"></label><label class="auto"><input type="checkbox" id="default-deck" checked>Usar para novos cartões</label>' +
          btn('save-deck', 'Criar baralho', 'primary'),
      )
      break
    case 'save-deck': {
      const name = $('#new-deck').value.trim()
      if (!name || name in log.decks || cards.some((c) => c.deck === name)) {
        notify('Escolha um nome disponível.')
        break
      }
      log.decks[name] = {}
      if ($('#default-deck').checked) log.prefs.defaultDeck = name
      store(false)
      go('review')
      break
    }
    case 'deck-options':
      openOptions(2, $('#app')._decks[i][0])
      break
    case 'study-all':
      queue = getGroups()
        .flatMap(([, g]) => g.queue)
        .slice(0, log.prefs.sessionMax || undefined)
      dayCount = 0
      question()
      break
    case 'page':
      filter(i)
      if (page === 'progress') $('#level').scrollIntoView({ block: 'center' })
      else scrollTo(0, 0)
      break
    case 'view-card':
      cardDetails(i)
      break
    case 'listen-card':
      void listenTo(cards[i],true)
      break
    case 'listen-example':
      void listenTo(examples[i],false)
      break
    case 'edit-card':
      dialog(cards[i].term, false, cards[i])
      break
    case 'suspend':
      log.paused[cards[i].id] = !disabled.has(cards[i].id)
      log.edits[cards[i].id]={...log.edits[cards[i].id], suspended:Number(log.paused[cards[i].id])}
      store()
      go('cards')
      break
    case 'study-path': {
      const top=scrollY
      joyo=key==='joyo'
      progressPage()
      scrollTo(0,top)
      break
    }
    case 'area': {
      const top = scrollY
      area = key
      progressPage()
      scrollTo(0, top)
      break
    }
    case 'topic':
      topic(i)
      break
    case 'say-topic':
      say(topics[i].term)
      break
    case 'study-topic':
      dialog(topics[i].term, false, undefined, topics[i])
      break
    case 'prioritize':
    case 'master': {
      const target = a === 'prioritize' ? log.priorities : log.mastery
      const id = topics[i].id
      target[id] = !target[id]
      store(false)
      closeDialog()
      filter(0)
      break
    }
    case 'mark':
      bookmark()
      break
    case 'index':
      readerIndex()
      break
    case 'align-sub':
      if(reader?.original?.length)openTiming(reader,log,sheet,store,closeDialog,notify)
      break
    case 'jump':
      jump(i)
      break
    case 'seek':
      jump(Math.max(0, Number($('#jump').value) - (reader.count ? 1 : 0)))
      break
    case 'try-clip': {
      const clip = getClip()
      if (clip?.track>0){
        const panel=$('#sample-media')
        drive.native('clip',{...clip,preview:true}).then(src=>{
          if(panel?.isConnected&&typeof src==='string'&&src.startsWith('data:audio/mp4;base64,')){
            stopAudio();audio=new Audio(src);audio.play().catch(()=>notify('Não foi possível ouvir esta faixa.'))
          }
        }).catch(()=>notify('Não foi possível preparar esta faixa.'))
      }else if (clip) speak([clip])
      break
    }
    case 'clear-crop':
      setupCrop()
      break
    case 'say':
      say(reader.text)
      break
    case 'skip': {
      const player = $('#source audio') || $('#player')
      if (player) player.currentTime = Math.max(0, player.currentTime + i)
      break
    }

    default:
      return false
  }
  return true
}
document.addEventListener('click', (e) => {
  if (locked) return
  if (reader) reader.touch = Date.now()
  if (e.target.id === 'shade' && !$('#term')) {
    closeDialog()
    return
  }
  if (e.target.closest('#text') && reader && reader.text) {
    const range = document.caretRangeFromPoint?.(e.clientX, e.clientY)
    if (range && $('#text').contains(range.startContainer)) {
      const before = document.createRange()
      before.selectNodeContents($('#text'))
      before.setEnd(range.startContainer, range.startOffset)
      const fragment = before.cloneContents()
      fragment.querySelectorAll('rt').forEach((n) => n.remove())
      let pos = fragment.textContent.trimStart().length
      // A caret after the midpoint of a glyph belongs to its trailing edge.
      // Resolve the glyph itself, including vertical lines and surrogate pairs.
      if (range.startContainer.nodeType === Node.TEXT_NODE && range.startOffset > 0) {
        const prev = Array.from(range.startContainer.data.slice(0, range.startOffset)).pop()
        const glyph = range.cloneRange()
        glyph.setStart(range.startContainer,range.startOffset - prev.length)
        const rect = glyph.getBoundingClientRect()
        if (rect.left <= e.clientX && e.clientX < rect.right && rect.top <= e.clientY && e.clientY < rect.bottom)
          pos = Math.max(0, pos - prev.length)
      }
      const target = Array.from(reader.text.slice(pos,pos+48)).slice(0,24).join('')
      if (!getSelection().toString() && target) mine(target,pos)
    }
    return
  }
  const b = e.target.closest('button[data-action]')
  if (!b) return
  const a = b.dataset.action,
    i = Number(b.dataset.i)
  if (a === 'more')
    return sheet(
      'Mais',
      '<div class="list">' +
        Object.entries(tabs)
          .slice(4, -1)
          .map(([k, label]) => tile(k, k, label))
          .join('') +
        '</div>',
    )
  if(a==='sync-cloud'||a==='sync-lan'){syncView=a==='sync-lan'?'lan':'cloud';return go('sync')}
  if(a.startsWith('drive-'))return void runDrive(a,i)
  if (tabs[a]) return go(a)
  if (a==='study-picks') return readerSuggestions()
  if (a==='original-audio' && cards[i])return recoverAudio([cards[i]])
  if (a==='coverage' && works[i])return workCoverage(i)
  if (a==='listening-practice') return listeningPractice()
  if (a==='reinforce') return reinforceVocabulary()
  if (a==='attach-example' && cards[i]) return findExamples(cards[i],false,cards[i])
  if (action(a, b.dataset.i, i)) return
  switch (a) {
    case 'begin':
      queue = $('#app')._decks[i][1].queue.slice()
      dayCount = 0
      question()
      break
    case 'answer':
      question(true)
      break
    case 'prev':
      question(true, -1)
      break
    case 'next':
      question(true, 1)
      break
    case 'audio':
      playCard(queue[0], ex)
      break
    case 'hard':
      grade(2)
      break
    case 'easy':
      grade(4)
      break
    case 'again':
      grade(1)
      break
    case 'good':
      grade(3)
      break
    case 'read':
      read(works[i])
      break
    case 'inspect':
      dialog(String(getSelection()).trim() || queue[0].term, true)
      break
    case 'before':
      turn(-1)
      break
    case 'after':
      turn(1)
      break
    case 'mine':
      mine()
      break
    case 'close':
      closeDialog()
      break
    case 'save':
      saveCard()
      break
    case 'find':
      search()
      break
    case 'create':
      dialog()
      break
    case 'pronounce': {
      const clip = recording(entryList[i])
      if (clip) speak([clip])
      else say(entryList[i].term)
      break
    }
    case 'examples':
      findExamples(entryList[i])
      break
    case 'other-lines':
      if (!$('#term').value.trim() || $('#card-kind').value!=='term') return notify('Escolha uma palavra primeiro.')
      findExamples({term:$('#term').value.trim(),reading:$('#reading').value.trim()},true)
      break
    case 'use':
      if (page === 'dict' && $('#shade').hidden) {
        const selected = entryList[i]
        decks()
        dialog(selected.term)
        const found = entryList.findIndex(
          (r) => r.definition === selected.definition && r.source === selected.source,
        )
        if (found >= 0) useEntry(found)
      } else useEntry(i)
      break
    case 'file':
      Nagi.pick()
      break
    case 'update':
      Nagi.checkUpdate(Nagi.updateReady())
      break
    case 'connect':
      connect()
      break
  }
})
window.addEventListener('online',()=>{
  if(!locked&&!drive.running()&&drive.account()&&page)void runDrive('drive-auto')
})
setInterval(()=>{
  if(!document.hidden&&!locked&&!drive.running()&&drive.account()&&page)void runDrive('drive-auto')
},15*60_000)
window.goBack = () => {
  if (locked) return true
  if (!$('#shade').hidden) {
    closeDialog()
    return true
  }
  if (page === 'reading') {
    go('library')
    return true
  }
  if (page === 'session') {
    go('review')
    return true
  }
  if (page !== 'home') {
    go('home')
    return true
  }
  return false
}
boot()

import { changes, combine } from './sync.js'
import { unzipSync, strFromU8 } from 'fflate'
const $ = (q) => document.querySelector(q)
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const uid = () =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const num = (n) => Number(n).toLocaleString('pt-BR')
const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const asset = (s) => (/^media\/[\w-]+\.[a-zA-Z0-9]{1,6}$/.test(s) ? s : '')
const btn = (a, name, cls = '', i = '') =>
  '<button class="' + cls + '" data-action="' + a + '" data-i="' + i + '">' + name + '</button>'
const paths = {
  review: 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  library: 'M3 4h7v16H3zM13 5l5-1 4 15-5 1z',
  dict: 'M12 6C9 4 6 4 2 4v15q5-1 10 1 5-2 10-1V4q-6 0-10 2v14',
  sync: 'M5 7h15l-4-4m3 14H4l4 4M20 7l-4 4M4 17l4-4',
  sound: 'M2 9h4l5-5v16l-5-5H2zM15 8q4 4 0 8M18 5q7 7 0 14',
}
const icon = (id) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[id] + '"/></svg>'
const tabs = { review: 'Revisar', library: 'Imersão', dict: 'Dicionário', sync: 'Transferir' }
const tables = [
  'cards',
  'examples',
  'reviews',
  'review_examples',
  'sessions',
  'session_metrics',
  'works',
]
let db = {},
  log = {},
  disabled = new Set(),
  cards = [],
  examples = [],
  works = [],
  sourceTitles = new Map(),
  page,
  backPage = 'review',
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
const ready = () => cards.length || works.length
function notify(s) {
  clearTimeout(toastTimer)
  $('#toast').hidden = false
  $('#toast').textContent = s
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 4500)
}
function pending() {
  $('#pending').textContent = Nagi.updateReady?.() ? 'Atualização disponível' : log.dirty ? 'Envio pendente ↑' : 'No aparelho'
}
function store() {
  log.dirty = true
  if (!Nagi.store(JSON.stringify(log)))
    notify('Não foi possível gravar. Verifique o espaço no aparelho.')
  pending()
}
function init() {
  log = JSON.parse(Nagi.journal())
  for (const k of tables) {
    db[k] ??= []
    log[k] ??= []
  }
  const cloud = JSON.parse(Nagi.cloudData?.() || '[]')
  const merged = combine(db, log, cloud)
  cards = merged.cards
  examples = merged.examples
  disabled = merged.suspended
  sourceTitles = new Map()
  for (const source of [...cloud.flatMap(peer => peer.works || []), ...log.works, ...db.works]) {
    if (typeof source?.title === 'string' && source.title.trim()) sourceTitles.set(source.id, source.title)
  }
  works = db.works.filter((w) => asset(w.path))
  for (const record of log.works) {
    const w = works.find((x) => x.id === record.id)
    if (w)
      Object.assign(w, { position: record.position, progress: record.progress, changed: record.changed })
  }
  pending()
}
async function boot() {
  try {
    db = await (await fetch('nagi.json', { cache: 'no-store' })).json()
    init()
    go(cards.length ? 'review' : works.length ? 'library' : 'sync')
  } catch (e) {
    $('#app').textContent = 'Não foi possível abrir a coleção. ' + e.message
  }
}
function delta() {
  const data = { format: 'nagi/1', delta: true }
  for (const k of tables) data[k] = log[k].filter((r) => !r._sent)
  return JSON.stringify(data)
}
function screen(key, html) {
  stopAudio()
  page = key
  document.body.classList.toggle('focus', !tabs[key])
  $('#nav').innerHTML = Object.entries(tabs)
    .map(([k, v]) => btn(k, icon(k) + v, key === k ? 'active' : ''))
    .join('')
  $('#app').innerHTML = '<div class="stack">' + html + '</div>'
  window.scrollTo(0, 0)
}
function stopAudio() {
  if (audio) {
    audio.onended = audio.onerror = null
    audio.pause()
    audio = null
  }
}
function speak(files) {
  stopAudio()
  const [src, ...rest] = files.filter(f => asset(f) || (typeof f === 'string' && /^data:audio\/(ogg|mpeg);base64,/.test(f)))
  if (!src) return
  const sound = (audio = new Audio(src))
  const next = () => {
    if (audio === sound) speak(rest)
  }
  sound.onended = sound.onerror = next
  sound.play().catch(next)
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
  if (key === 'review') return decks()
  if (key === 'library') return library()
  if (key === 'dict') return dictionary()
  screen(
    'sync',
    '<h1>Transferir</h1><div class="split stack"><div class="stack"><section class="box stack"><div class="eyebrow">Nuvem</div><h2>Cartões e revisões</h2>' +
      (Nagi.connected?.()
        ? '<p class="hint">Pasta Nagi-Sync conectada. Sincronize depois de estudar para compartilhar cartões, exemplos e respostas.</p>' +
          btn('cloud-sync', icon('sync') + ' Sincronizar agora', 'primary') + btn('cloud-off','Desconectar pasta')
        : '<p class="hint">Escolha a pasta privada Nagi-Sync criada no computador. Use uma pasta disponível para leitura e gravação no aparelho.</p>' +
          btn('cloud-pick','Conectar pasta', 'sub')) +
      '</section><div class="box stack"><div class="eyebrow">Computador e Android</div><h2>Conexão pela rede local</h2><p class="hint">No computador, abra Revisar → Transferir dados. Escolha enviar ou receber e use o código exibido.</p><label>Endereço<input id="address" placeholder="192.168.1.12:52120" autocomplete="off"></label><label>Código de uso único<input id="code" placeholder="Cole aqui a conexão" autocomplete="off" autocapitalize="none" spellcheck="false"></label>' +
      btn('connect', 'Conectar', 'primary') +
      '<p role="status" id="status" class="hint"></p></div></div><div class="stack"><div class="box stack"><h2>Minha coleção</h2><p>' +
      num(cards.length) +
      (cards.length === 1 ? ' cartão · ' : ' cartões · ') +
      works.length +
      (works.length === 1 ? ' obra' : ' obras') +
      '</p><small>' +
      (Nagi.hasDictionary() ? 'Dicionários disponíveis offline' : 'Nenhum dicionário transferido') +
      (Nagi.hasVoice?.() ? ' · Pronúncias disponíveis' : '') +
      '</small><p class="hint">' +
      (log.dirty
        ? 'Envie primeiro as alterações pela rede local para substituir a coleção. Você pode instalar um pacote de recursos a qualquer momento.'
        : 'Um novo pacote substitui a seleção deste aparelho. Os dicionários permanecem até você enviar outros.') +
      '</p>' +
      btn('file', 'Abrir arquivo .nagi', 'sub') +
      '</div><section class="box stack"><div class="eyebrow">Nagi Mobile ' + esc(Nagi.version?.()) +
      '</div><h2>Atualizações</h2><label class="auto"><input type="checkbox" id="auto-update" ' +
      (Nagi.automatic?.() ? 'checked' : '') +
      '>Baixar novas versões automaticamente</label><small role="status" id="update-status"></small>' +
      btn('update','Verificar atualizações','sub') + '</section></div></div>',
  )
  window.updateStatus()
  $('#auto-update').onchange = e => Nagi.toggleAutomatic(e.target.checked)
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
  go('sync')
  $('#status').textContent = s || 'Confira a conexão e tente outra vez.'
}
window.complete = async (s) => {
  locked = false
  await boot()
  notify(s)
}
function connect() {
  const code = $('#address').value.trim() + ' ' + $('#code').value.trim()
  if (!code.trim()) return notify('Informe a conexão mostrada no computador.')
  locked = true
  $('#status').textContent = 'Transferindo… Mantenha o aplicativo aberto.'
  document.querySelectorAll('button').forEach((b) => (b.disabled = true))
  Nagi.connect(code, delta())
}
function decks() {
  const now = Date.now()
  const groups = new Map()
  for (const c of cards) {
    if (!groups.has(c.deck)) groups.set(c.deck, { total: 0, queue: [] })
    const g = groups.get(c.deck)
    g.total++
    if (c.due <= now && !disabled.has(c.id)) g.queue.push(c)
  }
  const items = Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b))
  let total = 0
  const list = items
    .map(([name, g], i) => {
      total += g.queue.length
      return (
        '<button class="deck" data-action="begin" data-i="' +
        i +
        '" ' +
        (!g.queue.length ? 'disabled' : '') +
        '><span>' +
        esc(name.replaceAll('::', ' › ')) +
        '<small>' +
        num(g.total) +
        (g.total === 1 ? ' cartão' : ' cartões') +
        '</small></span><span class="num">' +
        num(g.queue.length) +
        '</span></button>'
      )
    })
    .join('')
  screen(
    'review',
    '<div class="row"><h1>Revisar</h1><small>' +
      num(total) +
      (total === 1 ? ' disponível' : ' disponíveis') +
      '</small></div><div class="decks">' +
      (list ||
        '<p>Crie seu primeiro cartão ou envie um baralho pelo computador.</p>' +
          btn('sync', 'Transferir dados', 'primary')) +
      '</div>' + btn('create','＋ Criar cartão','sub'),
  )
  $('#app')._decks = items
}
function grade(grade) {
  if (!$('#rate') || !queue.length) return
  const c = queue.shift(),
    now = Date.now(),
    id = uid()
  // Local estimate until the computer replays the votes with the desktop scheduler.
  const days = grade === 1 ? 0 : Math.max(1, Math.round((c.stability || 1) * 1.8))
  c.due = now + (days ? days * 86400000 : 60000)
  log.reviews.push({
    id,
    card: c.id,
    stamp: now,
    grade,
    duration: Math.min(600000, now - started),
    interval: days,
    due: c.due,
    stability: c.stability || 0,
    difficulty: c.difficulty || 0,
    fast: 0,
  })
  if (ex) log.review_examples.push({ review: id, example: ex.id })
  dayCount++
  store()
  question()
}
function highlight(sentence, target, offset) {
  if (!target) return esc(sentence)
  const i = sentence.startsWith(target, offset) ? offset : sentence.indexOf(target)
  return i < 0
    ? esc(sentence)
    : esc(sentence.slice(0, i)) +
        '<mark>' +
        esc(target) +
        '</mark>' +
        esc(sentence.slice(i + target.length))
}
// Keep dictionary line breaks and examples while escaping all imported text.
function definition(text) {
  return String(text || '').split(/\r?\n/).filter(line => line.trim()).map((raw) => {
    const line = raw.trim()
    const sense = line.match(/^([①-⑳])\s*(.+)$/u)
    if (sense) return '<div class="sense"><span>' + (sense[1].codePointAt(0) - 0x245f) + '</span><div>' + esc(sense[2]) + '</div></div>'
    if (/^「/.test(line)) return '<div class="usage">' + esc(line) + '</div>'
    if (/^［[^］]+］/.test(line) || /【.+】$/.test(line)) return '<div class="reading">' + esc(line) + '</div>'
    return '<div>' + esc(line) + '</div>'
  }).join('')
}
function question(answer = false, step = 0) {
  const c = queue[0]
  if (!c) {
    decks()
    return notify(dayCount + (dayCount === 1 ? ' resposta registrada.' : ' respostas registradas.'))
  }
  if (!answer) {
    started = Date.now()
    idx = 0
  }
  const samples = examples.filter((e) => e.card === c.id)
  idx = (idx + step + samples.length) % (samples.length || 1)
  ex = samples[idx]
  const sentence = ex ? highlight(ex.sentence, ex.target, ex.offset16) : ''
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
  const readingAudio = answer && !grammar && recording(c)
  const showAudio = answer && (readingAudio || asset(ex?.voice))
  const origin = ex && sourceTitles.get(ex.work)
  const image = answer && asset(ex?.image)
  const label = answer || !sentence || grammar
    ? '<div class="headword" lang="ja">' +
      (answer && c.reading && c.reading !== c.term ? '<b>' + esc(c.reading) + '</b>' : '') +
      '<div class="term">' + esc(c.term) + '</div>' +
      (showAudio ? btn('audio', icon('sound') + ' Ouvir', 'listen') : '') + '</div>'
    : ''
  const content =
    '<div class="context' + (image ? ' illustrated' : '') + '">' + label +
    (image ? '<img src="' + image + '" alt="Cena da obra">' : '') + '</div>' +
    (sentence ? '<div lang="ja" class="jp">' + sentence + '</div>' : '') +
    (answer && translation ? '<small>' + esc(translation) + '</small>' : '') +
    (answer && origin ? '<small class="origin">' + esc(origin) + '</small>' : '') +
    more +
    (answer ? '<div class="line meaning">' +
      (c.source ? '<span class="dictionary">' + esc(c.source) + '</span>' : '') +
      '<div lang="ja">' + definition(c.definition) + '</div></div>' : '')
  screen(
    'session',
    '<div class="row">' +
      btn('review', '← Baralhos') +
      '<small>' +
      num(queue.length) +
      (queue.length === 1 ? ' restante' : ' restantes') +
      '</small>' +
      btn('inspect', icon('dict') + ' Consultar') +
      '</div><section class="box card stack' + (answer ? ' revealed' : '') + '"><small>' +
      esc(c.deck.replaceAll('::', ' › ')) +
      '</small>' +
      content +
      '</section><div class="actions">' +
      (answer
        ? '<span id="rate" hidden></span>' + btn('again', 'Errei', 'again') + btn('good', 'Bom', 'good')
        : btn('answer', 'Mostrar resposta', 'primary')) +
      '</div>',
  )
  if (answer && !grammar && !step) speak([readingAudio, asset(ex?.voice)])
}
function library() {
  screen(
    'library',
    '<div class="row"><h1>Imersão</h1><small>' +
      works.length +
      (works.length === 1 ? ' obra' : ' obras') +
      '</small></div>' +
      (works.length
        ? '<div class="grid">' +
          works
            .map((w, i) => {
              const cover =
                asset(w.cover) || asset(db.identifications?.find((r) => r.work === w.id)?.cover)
              return btn(
                'read',
                '<div class="cover">' +
                  (cover ? '<img alt="" src="' + cover + '">' : icon('library')) +
                  '</div><span>' +
                  esc(w.title) +
                  '</span><small>' +
                  esc(w.kind + ' · ' + (w.progress || 'Abrir')) +
                  '</small>',
                'work',
                i,
              )
            })
            .join('') +
          '</div>'
        : '<div class="box stack">Selecione arquivos de obras ao enviar a coleção pelo computador.' +
          btn('sync', 'Transferir dados', 'primary') +
          '</div>'),
  )
}
function dictionary() {
  screen(
    'dict',
    '<h1>Dicionário</h1><div class="box stack"><label>Palavra ou leitura<input id="q" placeholder="日本語" lang="ja"></label>' +
      btn('find', 'Consultar', 'primary') +
      '<div class="stack" id="entries"></div></div>',
  )
  $('#q').onkeydown = (e) => {
    if (e.key === 'Enter') search()
  }
}
function search() {
  const q = $('#q').value.trim()
  if (!q) return
  entryList = JSON.parse(Nagi.search(q))
  if (!entryList.length) entryList = cards.filter((c) => c.term === q || c.reading === q).slice(0, 10)
  $('#entries').innerHTML =
    entryList
      .map((r, i) =>
        '<div class="result">' + btn(
          'use',
          '<b>' +
            esc(r.term + ' ・ ' + r.reading) +
            '</b><small>' +
            esc(r.source) +
            '</small>' +
            '<div class="meaning" lang="ja">' + definition(r.definition) + '</div>',
          'entry',
          i,
        ) + (Nagi.hasVoice?.() ? btn('pronounce',icon('sound') + ' Ouvir','sub',i) : '') + '</div>',
      )
      .join('') ||
    '<small>' +
      (Nagi.hasDictionary()
        ? 'Nenhum resultado.'
        : 'Envie os dicionários pelo computador ou preencha manualmente.') +
      '</small>'
  if (entryList.length) useEntry(0)
}
function useEntry(i) {
  if (!$('#term')) return
  const r = entryList[i]
  $('#term').value = r.term
  $('#reading').value = r.reading || r.term
  $('#definition').value = r.definition
  $('#target').value = $('#sentence').value.includes(r.target) ? r.target : r.term
}
function closeDialog() {
  $('#shade').hidden = true
  $('#popup').innerHTML = ''
}
const mobileSource = { id: 'nagi:mobile', title: 'Nagi Mobile', kind: 'Estudo', path:'', subtitle:'', cover:'', position:0, changed:0, progress:'', status:'Em andamento' }
function dialog(query = '', only = false) {
  stopAudio()
  const sentence = reader?.text || ''
  const w = reader?.w || mobileSource
  entryList = []
  const folders = Array.from(new Set(['Imersão', ...cards.map((c) => c.deck)]))
  $('#shade').hidden = false
  $('#popup').innerHTML =
    '<div class="stack"><div class="row"><h2>' +
    (only ? 'Consultar' : 'Criar cartão') +
    '</h2>' +
    btn('close', 'Fechar') +
    '</div><label>Consultar palavra<input id="q" value="' +
    esc(query) +
    '" lang="ja"></label>' +
    btn('find', 'Consultar', 'sub') +
    '<div id="entries" class="entries"></div>' +
    (only
      ? ''
      : '<small>' +
        esc(w.title) +
        '</small><label>Frase<textarea id="sentence">' +
        esc(sentence) +
        '</textarea></label><label>Trecho destacado<input id="target" value="' +
        esc(query) +
        '"></label><label>Palavra<input id="term" value="' +
        esc(query) +
        '"></label><label>Leitura<input id="reading"></label><label>Definição<textarea id="definition"></textarea></label><label>Baralho<select id="deck">' +
        folders.map((d) => '<option>' + esc(d) + '</option>').join('') +
        '</select></label>' +
        btn('save', 'Salvar cartão', 'primary')) +
    '</div>'
  $('#q').onkeydown = (e) => {
    if (e.key === 'Enter') search()
  }
  if (query) search()
}
function saveCard() {
  const value = (id) => $('#' + id).value.trim()
  const term = value('term'),
    reading = value('reading') || term,
    deck = value('deck'),
    definition = value('definition'),
    sentence = value('sentence'),
    target = value('target') || term
  if (!term || !definition || !sentence.includes(target))
    return notify('Confira a palavra, a definição e o destaque na frase.')
  const w = reader?.w || mobileSource,
    now = Date.now()
  if (!reader && !log.works.some(x => x.id === w.id)) log.works.push({...w})
  let c = cards.find(
    (x) =>
      x.deck === deck &&
      x.term === term &&
      x.reading === reading &&
      x.definition === definition &&
      x.kind === 'term',
  )
  if (!c) {
    const id = uid()
    c = {
      id,
      term,
      reading,
      deck,
      definition,
      sense: 'android:' + id,
      kind: 'term',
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
  const pos = reader?.position || 0
  if (
    examples.some((e) => e.card === c.id && e.sentence === sentence && e.work === w.id && e.pos === pos)
  )
    return notify('Este exemplo já existe.')
  let image = ''
  try {
    const src = $('video') || $('.page')
    if (src) {
      const canvas = document.createElement('canvas'),
        width = src.videoWidth || src.naturalWidth,
        height = src.videoHeight || src.naturalHeight
      const scale = Math.min(1, 850 / Math.max(width, height))
      canvas.width = width * scale
      canvas.height = height * scale
      if (width && height) {
        canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height)
        image = Nagi.snapshot(canvas.toDataURL('image/jpeg', 0.82).split(',')[1])
      }
    }
  } catch {}
  const sample = {
    id: uid(),
    card: c.id,
    work: w.id,
    sentence,
    target,
    offset16: sentence.indexOf(target),
    pos,
    image,
    voice: '',
    synth: 0,
    created: now,
  }
  examples.push(sample)
  log.examples.push(sample)
  store()
  closeDialog()
  if (!reader) decks()
  notify('Cartão salvo em ' + deck)
}
function epub(bytes) {
  const files = unzipSync(bytes, {
    filter: (f) => /\.(xml|opf|html?|xhtml)$/i.test(f.name) && f.originalSize < 6000000,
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
    doc.querySelectorAll('rt,rp,script,style').forEach((n) => n.remove())
    const paragraphs = Array.from(doc.querySelectorAll('p,h1,h2,h3,h4,li'))
    for (const n of paragraphs.length ? paragraphs : [doc.body])
      if (n.textContent.trim()) lines.push(n.textContent.trim())
  }
  return lines
}
function subs(text) {
  const time = (s) =>
    s
      .replace(',', '.')
      .split(':')
      .reduce((a, b) => a * 60 + Number(b), 0)
  return text
    .replaceAll('\r', '')
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const m = block.match(/([\d:.,]+)\s*-->\s*([\d:.,]+).*\n([\s\S]+)/)
      if (!m) return []
      return [{ position: time(m[1]), end: time(m[2]), body: m[3].replace(/<[^>]*>/g, '').trim() }]
    })
}
function remember() {
  if (!reader || reader.loading || !$('#shade').hidden || document.hidden) return
  const r = reader,
    player = $('#player')
  if (player && (player.paused || player.readyState < 2)) return
  if (!player && Date.now() - r.touch > 90000) return
  r.elapsed++
  if (player) r.listening++
  else if (!r.seen.has(r.position)) {
    r.seen.add(r.position)
    r.chars += Array.from((r.text || '').replace(/\s/g, '')).length
  }
  if (r.elapsed % 20 === 0) checkpoint()
}
setInterval(remember, 1000)
function checkpoint() {
  if (!reader || reader.loading || !reader.elapsed) return
  const r = reader,
    w = r.w,
    stamp = Date.now()
  const update = (key, record, id = 'id') => {
    const i = log[key].findIndex((x) => x[id] === record[id])
    if (i === -1) log[key].push(record)
    else log[key][i] = record
  }
  Object.assign(w, { changed: stamp, position: r.position, progress: $('#position').textContent })
  update('works', { ...w, cover: '', path: '', subtitle: '' })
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
  if (!reader) return
  checkpoint()
  $('#player')?.pause()
  reader = undefined
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    checkpoint()
    $('#player')?.pause()
  }
})
async function read(w) {
  const path = asset(w.path),
    ext = path.split('.').pop()
  const r = (reader = {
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
      btn('library', '← Imersão') +
      '<small id="position"></small></div><h2>' +
      esc(w.title) +
      '</h2><div id="source">Abrindo…</div><section class="stack box"><div class="jp" id="text" lang="ja"></div><div class="row" id="turn"></div><small>Toque em uma palavra para consultar ou selecione um trecho e toque em Criar cartão.</small>' +
      btn('mine', '＋ Criar cartão', 'primary') +
      '</section>',
  )
  const rows = (db.passages || []).filter((x) => x.work === w.id).sort((a, b) => a.line - b.line)
  try {
    if (w.kind === 'Vídeo' || w.kind === 'Escuta') {
      const type = w.kind === 'Vídeo' ? 'video' : 'audio'
      $('#source').innerHTML =
        '<' +
        type +
        ' id="player" playsinline controls preload="metadata" src="' +
        path +
        '"></' +
        type +
        '><small id="playback"></small>'
      const player = $('#player')
      player.onloadedmetadata = () => {
        player.currentTime = r.position
      }
      player.onerror = () => {
        $('#playback').textContent =
          'Formato incompatível com o aparelho. Use uma versão MP4 (H.264/AAC) ou áudio compatível.'
      }
      let cues = rows
      if (asset(w.subtitle) && /\.(srt|vtt)$/.test(w.subtitle)) {
        const parsed = subs(await (await fetch(w.subtitle)).text())
        if (r !== reader) return
        if (parsed.length) cues = parsed
      }
      player.ontimeupdate = () => {
        if (r !== reader) return
        r.position = player.currentTime
        $('#position').textContent = fmt(r.position)
        let lo = 0,
          hi = cues.length
        while (lo < hi) {
          const mid = (lo + hi) >> 1
          if (cues[mid].position <= r.position) lo = mid + 1
          else hi = mid
        }
        const cue = cues[lo - 1]
        const value = cue && r.position < (cue.end || cue.position + 9) ? cue.body : ''
        if (value !== r.text) {
          r.text = value
          $('#text').textContent = value
        }
      }
      $('#position').textContent = fmt(r.position)
      r.loading = false
      return
    }
    if (r.manga) {
      r.single = /^(png|jpg|jpeg|webp)$/.test(ext)
      r.count = r.single ? 1 : Nagi.pages(path)
      r.pages = (db.pages || []).filter((x) => x.work === w.id)
      $('#source').innerHTML = '<img class="page" alt="Página do mangá">'
    } else {
      let lines = rows.map((x) => x.body)
      if (!lines.length) {
        const res = await fetch(path)
        if (r !== reader) return
        lines =
          ext === 'epub'
            ? epub(new Uint8Array(await res.arrayBuffer()))
            : (await res.text())
                .split(/\n/)
                .map((s) => s.trim())
                .filter(Boolean)
      }
      if (r !== reader) return
      r.lines = lines
      r.count = lines.length
      const track = asset((db.narration || []).find((x) => x.work === w.id)?.path)
      $('#source').innerHTML = track ? '<audio controls src="' + track + '"></audio>' : ''
    }
    if (!r.count) throw Error('Sem páginas disponíveis neste arquivo.')
    r.loading = false
    turn(0)
  } catch (e) {
    if (r === reader) {
      $('#source').textContent = 'Não foi possível abrir esta obra. ' + e.message
    }
  }
}
function turn(n) {
  const r = reader
  r.position = Math.max(0, Math.min(r.count - 1, Math.floor(r.position) + n))
  const i = r.position
  $('#position').textContent = (r.manga ? 'Página ' : 'Trecho ') + (i + 1) + ' / ' + r.count
  if (r.manga) {
    $('.page').src = r.single ? r.w.path : 'page/' + i + '/' + r.w.path
    const first = r.pages.some((x) => x.number === 0) ? 0 : 1
    r.text = r.pages.find((x) => x.number === i + first)?.body || ''
  } else r.text = r.lines[i] || ''
  $('#text').textContent = r.text
  $('#turn').innerHTML = btn('before', '← Anterior', 'sub') + btn('after', 'Próximo →', 'sub')
  $('[data-action=before]').disabled = !i
  $('[data-action=after]').disabled = i === r.count - 1
  r.touch = Date.now()
  window.scrollTo(0, 0)
}
function mine(q) {
  $('#player')?.pause()
  $('audio')?.pause()
  dialog(q || String(getSelection()).trim())
}
document.addEventListener('click', (e) => {
  if (locked) return
  if (reader) reader.touch = Date.now()
  if (e.target.id === 'text' && reader && reader.text) {
    const range = document.caretRangeFromPoint?.(e.clientX, e.clientY)
    if (range && $('#text').contains(range.startContainer)) {
      const pos = range.startOffset
      const target = reader.text.slice(pos, pos + 24)
      if (!getSelection().toString() && target) mine(target)
    }
    return
  }
  const b = e.target.closest('button[data-action]')
  if (!b) return
  const a = b.dataset.action,
    i = Number(b.dataset.i)
  if (tabs[a]) return go(a)
  switch (a) {
    case 'begin':
      queue = $('#app')
        ._decks[i][1].queue.slice()
        .sort((a, b) => Number(!a.reps) - Number(!b.reps) || a.due - b.due)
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
      speak([recording(queue[0]), asset(ex?.voice)])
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
      else notify('Não há gravação para esta leitura.')
      break
    }
    case 'use':
      if (page === 'dict' && $('#shade').hidden) {
        const selected = entryList[i]
        decks()
        dialog(selected.term)
        const found = entryList.findIndex(r => r.definition === selected.definition && r.source === selected.source)
        if (found >= 0) useEntry(found)
      } else useEntry(i)
      break
    case 'file':
      Nagi.pick()
      break
    case 'cloud-pick':
      Nagi.pickCloud()
      break
    case 'cloud-off':
      Nagi.disconnect()
      init()
      go('sync')
      break
    case 'cloud-sync':
      locked = true
      $('#status').textContent = 'Sincronizando…'
      b.textContent = 'Sincronizando…'
      Nagi.sync(JSON.stringify(changes(log,[...db.works,...log.works])))
      break
    case 'update':
      Nagi.checkUpdate(Nagi.updateReady())
      break
    case 'connect':
      connect()
      break
  }
})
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
  return false
}
boot()
